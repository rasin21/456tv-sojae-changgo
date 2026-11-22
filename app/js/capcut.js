/*
 * 456tv - 캡컷으로 넣기 흐름 (TV456.capcut)
 *
 * 캡컷은 밖에서 타임라인을 건드릴 방법(API)이 없으므로 이렇게 넣는다.
 *
 *   받기 → (효과음이면 볼륨을 파일 자체에 맞춰 새 WAV 로 저장) → 캡컷으로 끌어놓기
 *
 * 효과음은 "목표 레벨로 맞춘 사본" 을 넘기므로
 * 캡컷에 넣자마자 볼륨이 맞춰져 있고, 캡컷에서 따로 만질 필요가 없다.
 */
(function (global) {
  'use strict';

  var fs = require('fs');

  var ui = null;
  function UI() { return ui || (ui = TV456.ui); }

  function kindOf(item) { return (item.type === 'audio') ? 'audio' : 'video'; }

  function targetDb() {
    var t = TV456.settings.get().sfxTargetDb;
    return (t === undefined || t === null) ? -15 : t;
  }

  function ready(p) { return !!(p && TV456.download.exists(p)); }

  /**
   * 효과음 볼륨 맞추기.
   *   원본을 그대로 두고 레벨을 맞춘 WAV 사본을 만든다 → 사본 경로
   *   (꺼져 있거나, 이미 목표에 가깝거나, 분석에 실패하면 원본 경로)
   */
  function leveled(item, srcPath) {
    var s = TV456.settings.get();
    if (kindOf(item) !== 'audio' || !s.sfxNormalize || item.noNormalize) {
      return Promise.resolve({ path: srcPath, level: null });
    }
    return TV456.audioLevel.normalizeToFile(srcPath, targetDb())
      .then(function (r) { return { path: r.path, level: r }; })
      .catch(function (e) {
        console.warn('레벨 맞추기 실패', e);
        return { path: srcPath, level: null, failed: true };
      });
  }

  /**
   * 파일을 받아두고 (효과음은 레벨까지 맞춰서) 끌어놓을 수 있게 준비한다.
   * opts: { item, file, query, grid, silent }
   * → Promise<끌어놓을 경로>
   */
  function fetchOnly(opts) {
    var item = opts.item;
    var file = opts.file;
    var grid = opts.grid;

    if (ready(item.__path)) return Promise.resolve(item.__path);
    if (item.__fetching) return item.__fetching;
    if (!file || (!file.url && !file.localPath && !file.render)) return Promise.reject(new Error('받을 수 있는 파일이 없습니다.'));

    // 주소 대신 파일을 직접 만드는 소스 (아이콘: SVG → 투명 PNG)
    if (file.render) {
      grid && grid.progress(item, 0.6, 'PNG 만드는 중…');
      item.__fetching = file.render().then(function (p) {
        item.__fetching = null;
        item.__path = p;
        grid && grid.progressDone(item);
        grid && grid.markDraggable(item);
        return p;
      }).catch(function (e) {
        item.__fetching = null;
        var msg = e.message || String(e);
        grid && grid.progressError(item, msg, function () { fetchOnly(opts); });
        if (!opts.silent) UI().toast(msg);
        throw e;
      });
      return item.__fetching;
    }

    // 내 컴퓨터 파일은 받을 게 없다 (그대로 끌어놓는다)
    if (file.localPath) {
      item.__path = file.localPath;
      grid && grid.markDraggable(item);
      return Promise.resolve(file.localPath);
    }

    grid && grid.progress(item, 0, '받는 중…');

    item.__fetching = TV456.download.download({
      url: file.url,
      source: item.source,
      id: item.id,
      query: opts.query,
      ext: file.ext || item.ext,
      suffix: file.width ? (file.width + 'p') : null,
      headers: file.headers || item.downloadHeaders || null,
      onProgress: function (got, total) {
        if (!grid) return;
        if (total) grid.progress(item, got / total, UI().fmtMB(got) + ' / ' + UI().fmtMB(total));
        else grid.progress(item, 0.5, UI().fmtMB(got));
      }
    }).then(function (res) {
      item.__orig = res.path;
      if (kindOf(item) === 'audio' && TV456.settings.get().sfxNormalize) {
        grid && grid.progress(item, 1, '소리 크기 맞추는 중…');
      }
      return leveled(item, res.path);
    }).then(function (r) {
      item.__fetching = null;
      item.__path = r.path;
      item.__level = r.level;
      grid && grid.progressDone(item);
      grid && grid.markDraggable(item);
      return r.path;
    }).catch(function (e) {
      item.__fetching = null;
      var msg = e.message || String(e);
      grid && grid.progressError(item, msg, function () { fetchOnly(opts); });
      if (!opts.silent) UI().toast(msg);
      throw e;
    });

    return item.__fetching;
  }

  /** 레벨 결과를 한 줄로 */
  function levelText(level) {
    if (!level) return '';
    if (level.silent) return ' · 소리가 없는 파일';
    if (level.kept) return ' · 레벨 그대로 (피크 ' + level.peakDb + 'dB)';
    return ' · 레벨 ' + (level.gainDb > 0 ? '+' : '') + level.gainDb + 'dB (피크 ' + level.peakDb + '→' + level.targetDb + 'dB)';
  }

  /**
   * 카드 버튼 · 단축키에서 부른다.
   * opts: { item, file, query, mode, grid }
   *   mode 'get'    → 받아두기 (끌어놓을 준비)
   *   mode 'open'   → 받은 뒤 기본 프로그램으로 열어 보기
   *   mode 'reveal' → 받은 뒤 탐색기에서 위치 보기
   *   mode 'copy'   → 받은 뒤 파일을 클립보드에 복사
   */
  function run(opts) {
    var item = opts.item;
    var mode = opts.mode || 'get';

    return fetchOnly(opts).then(function (p) {
      var name = require('path').basename(p);
      if (mode === 'open') {
        TV456.host.openPath(p);
        UI().status('열었어요: ' + name, 'ok');
      } else if (mode === 'reveal') {
        TV456.host.showInFolder(p);
        UI().status('탐색기에서 보기: ' + name, 'ok');
      } else if (mode === 'copy') {
        return TV456.host.copyFiles([p]).then(function (ok) {
          var m = ok ? '파일을 복사했어요 — 탐색기나 캡컷에 Ctrl+V' : '복사하지 못했어요. 끌어놓기를 써 주세요.';
          UI().toast(m);
          UI().status(m, ok ? 'ok' : 'err');
        });
      } else {
        var msg = '준비 완료 · ' + name + levelText(item.__level);
        UI().toast('준비 완료 — 카드를 캡컷 타임라인으로 끌어놓으세요');
        UI().status(msg, 'ok');
      }
      return p;
    }).catch(function () { /* 카드에 오류와 [다시 시도] 가 이미 떠 있다 */ });
  }

  /** 드래그가 시작됐을 때 상태 표시 (실제 드래그는 grid 가 TV456.host.startDrag 로 한다) */
  function afterDrop(item) {
    var n = item && item.__dragCount;
    UI().status((n > 1 ? n + '개 ' : '') + '끌어놓는 중 — 캡컷 타임라인이나 미디어 패널에 놓으세요' +
                (item ? levelText(item.__level) : ''));
  }

  global.TV456.capcut = {
    run: run,
    fetchOnly: fetchOnly,
    // 클릭하면 미리 받아둔다 → 곧바로 끌어놓을 수 있다
    preload: function (opts) {
      return fetchOnly(Object.assign({}, opts, { silent: true })).catch(function () { return null; });
    },
    afterDrop: afterDrop,
    levelText: levelText,
    info: null,
    ping: function () {
      return TV456.host.capcutInfo().then(function (d) {
        TV456.capcut.info = d;
        return d;
      });
    }
  };

})(window);
