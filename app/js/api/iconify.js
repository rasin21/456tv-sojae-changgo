/*
 * 소스 검색 모듈 - Iconify (아이콘 · 브랜드 로고 · 컬러 이모지)
 * 문서: https://iconify.design/docs/api/
 *   검색   GET https://api.iconify.design/search?query=&limit=&prefixes=
 *          → { icons: ['mdi:home', ...], total, collections: { mdi: { name, palette, license: { title, spdx } } } }
 *   그림   GET https://api.iconify.design/{prefix}.json?icons=a,b,c
 *          → { prefix, width, height, icons: { a: { body, width?, height?, left?, top? } }, aliases: {...} }
 *   인증   필요 없음
 *
 * 요청 수를 아끼는 이유
 *   Iconify 공개 API 는 짧은 시간에 요청이 몰리면 몇 분간 막는다(HTTP 429).
 *   아이콘마다 SVG 를 따로 받으면 검색 한 번에 100번 넘게 요청하게 되므로,
 *   아이콘 세트마다 한 번씩 묶어서 받고 미리보기 · PNG 는 받은 데이터로 직접 그린다.
 *
 * 캡컷은 SVG 를 못 넣으므로, 받을 때 원하는 색 · 크기의 투명 PNG 로 그려서 저장한다.
 * 비상업(NC) 라이선스 아이콘 세트는 항상 뺀다.
 * 안심 모드(기본)에서는 출처 표기 없이 쓸 수 있는 라이선스(FREE)만 남긴다.
 * 안심 모드를 끄면 CC BY 계열도 보이고, 카드에 "출처 표기" 를 붙여 둔다.
 */
(function (global) {
  'use strict';

  var SS = global.Sources = global.Sources || { adapters: {} };

  var API = 'https://api.iconify.design';
  var TTL = 24 * 60 * 60 * 1000;
  var LIMIT = 96;                 // 한 번에 보여줄 개수 (많을수록 요청이 커진다)

  // 모음 → 검색할 아이콘 세트
  var GROUPS = {
    all:   '',
    logo:  'logos,simple-icons,devicon,skill-icons',
    emoji: 'fluent-emoji-flat,fluent-emoji,noto,twemoji,openmoji',
    line:  'mdi,ph,tabler,lucide,ri,mingcute,iconoir,solar,material-symbols'
  };

  // 출처 표기 없이 영상에 넣어도 되는 라이선스
  var FREE = ['MIT', 'Apache-2.0', 'CC0-1.0', 'ISC', 'OFL-1.1', 'BSD-3-Clause', 'BSD-2-Clause', 'Unlicense', '0BSD'];

  // 받은 아이콘 데이터 (prefix:name → { body, left, top, width, height })
  var bodies = {};

  function explain(res) {
    if (res.status === 429) {
      var wait = parseInt((res.headers && res.headers['retry-after']) || '0', 10);
      return 'Iconify 사용량이 잠깐 많습니다.' + (wait ? ' 약 ' + Math.max(1, Math.ceil(wait / 60)) + '분 뒤에' : ' 잠시 뒤') + ' 다시 검색해 주세요.';
    }
    if (res.status >= 500) return 'Iconify 서버 오류입니다 (' + res.status + ').';
    return 'Iconify 요청이 실패했습니다 (HTTP ' + res.status + ')';
  }

  function licenseInfo(col) {
    var l = (col && col.license) || {};
    var spdx = String(l.spdx || l.title || '');
    return {
      title: l.title || spdx || '라이선스 확인 필요',
      nonCommercial: /NC/i.test(spdx) || /non.?commercial/i.test(l.title || ''),
      needsCredit: /^CC-BY/i.test(spdx) || /^CC BY/i.test(l.title || ''),
      free: FREE.indexOf(spdx) >= 0,
      url: l.url || ''
    };
  }

  /** p: { query, group } → { items, total, hidden } */
  function search(p) {
    var url = API + '/search?' + TV456.net.qs({
      query: p.query,
      limit: LIMIT,
      prefixes: GROUPS[p.group] || ''
    });
    var hit = TV456.cache.get('iconify:' + url, TTL);
    var got = hit ? Promise.resolve(hit) : TV456.net.getJson(url).then(function (res) {
      if (res.status < 200 || res.status >= 300) throw new Error(explain(res));
      var d = res.json || {};
      var out = { icons: d.icons || [], total: d.total || 0, collections: d.collections || {} };
      TV456.cache.set('iconify:' + url, out);
      return out;
    });

    return got.then(function (d) {
      var hidden = 0;
      var safe = !!TV456.settings.get().safeOnly;
      var items = [];
      d.icons.forEach(function (full) {
        var parts = String(full).split(':');
        if (parts.length !== 2) return;
        var col = d.collections[parts[0]] || {};
        var lic = licenseInfo(col);
        if (lic.nonCommercial || (safe && !lic.free)) { hidden++; return; }
        items.push({
          source: 'iconify',
          sourceName: col.name || parts[0],
          type: 'image',
          tile: 'sq',
          fit: 'contain',
          alpha: true,
          id: full,
          prefix: parts[0],
          name: parts[1],
          colored: !!col.palette,
          title: parts[1].replace(/-/g, ' '),
          pageUrl: 'https://icon-sets.iconify.design/' + parts[0] + '/' + parts[1] + '/',
          author: { name: parts[1], url: '' },
          sub: (col.name || parts[0]) + ' · ' + lic.title,
          badge: lic.needsCredit ? '출처 표기' : null,
          license: lic,
          ext: 'png'
        });
      });
      return { items: items, total: d.total, hidden: hidden };
    });
  }

  /** 세트 JSON 한 개에서 아이콘 하나의 모양 정보를 꺼낸다 (별칭이면 원본을 따라간다) */
  function pick(json, name, depth) {
    var icons = json.icons || {};
    var ic = icons[name];
    if (!ic && json.aliases && json.aliases[name] && (depth || 0) < 5) {
      var al = json.aliases[name];
      var base = pick(json, al.parent, (depth || 0) + 1);
      if (!base) return null;
      return {
        body: base.body,
        left: al.left !== undefined ? al.left : base.left,
        top: al.top !== undefined ? al.top : base.top,
        width: al.width || base.width,
        height: al.height || base.height
      };
    }
    if (!ic || !ic.body) return null;
    return {
      body: ic.body,
      left: ic.left !== undefined ? ic.left : (json.left || 0),
      top: ic.top !== undefined ? ic.top : (json.top || 0),
      width: ic.width || json.width || 16,
      height: ic.height || json.height || 16
    };
  }

  /**
   * 아직 모양 정보가 없는 아이콘들을 세트별로 한 번씩 묶어서 받는다.
   * → Promise<실패 메시지 또는 null>
   */
  function loadBodies(items) {
    var want = {};
    items.forEach(function (it) {
      if (bodies[it.id]) return;
      (want[it.prefix] = want[it.prefix] || []).push(it.name);
    });
    var prefixes = Object.keys(want);
    var firstError = null;

    // 한꺼번에 쏘지 않고 4개씩 나눠서 받는다 (서버를 덜 몰아붙이도록)
    var chunks = [];
    for (var i = 0; i < prefixes.length; i += 4) chunks.push(prefixes.slice(i, i + 4));

    return chunks.reduce(function (prev, chunk) {
      return prev.then(function () {
        if (firstError) return null;
        return Promise.all(chunk.map(function (prefix) {
          var url = API + '/' + encodeURIComponent(prefix) + '.json?icons=' + want[prefix].map(encodeURIComponent).join(',');
          return TV456.net.getJson(url).then(function (res) {
            if (res.status !== 200 || !res.json) { if (!firstError) firstError = explain(res); return; }
            want[prefix].forEach(function (name) {
              var b = pick(res.json, name);
              if (b) bodies[prefix + ':' + name] = b;
            });
          }).catch(function (e) { if (!firstError) firstError = e.message || String(e); });
        }));
      });
    }, Promise.resolve()).then(function () { return firstError; });
  }

  function hasBody(item) { return !!bodies[item.id]; }

  /** 아이콘 SVG 문자열. 세로를 height 에 맞추고, 단색 아이콘만 색을 입힌다 */
  function svgString(item, color, height) {
    var b = bodies[item.id];
    if (!b) return null;
    var h = height || 128;
    var w = Math.round(b.width * (h / b.height));
    var body = b.body;
    if (!item.colored && color) body = body.replace(/currentColor/g, color);
    return '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="' + w + '" height="' + h +
           '" viewBox="' + b.left + ' ' + b.top + ' ' + b.width + ' ' + b.height + '"' +
           (item.colored ? '' : ' color="' + (color || '#ffffff') + '"') + '>' + body + '</svg>';
  }

  /** 미리보기용 그림 주소 (네트워크 요청 없이 받아둔 데이터로 그린다) */
  function thumbUrl(item, color) {
    var s = svgString(item, color, 128);
    return s ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s) : '';
  }

  /**
   * SVG → 투명 PNG 파일.
   *   세로를 size 픽셀에 맞추고 가로는 비율대로 (가로로 긴 로고는 size×3 까지)
   * → Promise<저장 경로>
   */
  function renderPng(item, color, size) {
    var fs = require('fs');
    var path = require('path');
    var dir = TV456.download.dirFor('iconify');
    var tag = item.colored ? 'color' : String(color || '#ffffff').replace('#', '');
    var dest = path.join(dir, TV456.download.safeName(item.prefix + '_' + item.name) + '_' + tag + '_' + size + '.png');
    if (TV456.download.exists(dest)) return Promise.resolve(dest);

    var ready = hasBody(item) ? Promise.resolve(null) : loadBodies([item]);
    return ready.then(function (err) {
      var svg = svgString(item, color, size);
      if (!svg) throw new Error(err || '아이콘 모양을 받지 못했습니다.');
      return new Promise(function (resolve, reject) {
        var img = new Image();
        img.onload = function () {
          var h = size;
          var w = Math.round(img.naturalWidth * (size / (img.naturalHeight || size))) || size;
          if (w > size * 3) { h = Math.round(h * (size * 3) / w); w = size * 3; }
          var c = document.createElement('canvas');
          c.width = w; c.height = h;
          c.getContext('2d').drawImage(img, 0, 0, w, h);
          try {
            var buf = Buffer.from(c.toDataURL('image/png').split(',')[1], 'base64');
            fs.writeFileSync(dest + '.part', buf);
            fs.renameSync(dest + '.part', dest);
            resolve(dest);
          } catch (e) { reject(new Error('PNG 저장 실패: ' + e.message)); }
        };
        img.onerror = function () { reject(new Error('아이콘 그림을 읽지 못했습니다.')); };
        img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
      });
    });
  }

  SS.adapters.iconify = {
    id: 'iconify',
    name: 'Iconify',
    url: 'https://icon-sets.iconify.design',
    noKey: true,
    GROUPS: GROUPS,
    search: search,
    loadBodies: loadBodies,
    hasBody: hasBody,
    thumbUrl: thumbUrl,
    renderPng: renderPng
  };

})(window);
