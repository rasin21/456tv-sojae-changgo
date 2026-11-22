/*
 * 456tv - 메인
 * 탭 만들기 · 설정 화면 · 단축키 · 시작.
 */
(function (global) {
  'use strict';

  var ui, $, el;
  var current = null;          // 지금 보이는 탭

  // 탭 목록 (검색 소스가 늘어나면 여기에 추가)
  var TABS = [
    { id: 'video',   label: '영상',   make: function () { return new Sources.MediaTab('video'); } },
    { id: 'image',   label: '이미지', make: function () { return new Sources.MediaTab('image'); } },
    { id: 'gif',     label: 'GIF',    make: function () { return new Sources.GiphyTab('gif'); } },
    { id: 'sticker', label: '스티커', make: function () { return new Sources.GiphyTab('sticker'); } },
    { id: 'icon',    label: '아이콘', make: function () { return new Sources.IconTab(); } },
    { id: 'sfx',     label: '효과음', make: function () { return new Sources.SfxTab(); } },
    { id: 'files',   label: '내 파일', make: function () { return new Sources.FilesTab(); } }
  ];

  // ==================================================================
  // 탭
  // ==================================================================
  /**
   * 안심 모드에서 숨기는 탭.
   * GIPHY · KLIPY 는 약관에서 상업적 이용(수익화 영상 포함)을 막고 있고,
   * 짤 속 영화 · 방송 장면의 권리는 원래 권리자에게 있어서 가져다 쓸 수 없다.
   */
  var UNSAFE_TABS = ['gif', 'sticker'];

  function visibleTabs() {
    if (!TV456.settings.get().safeOnly) return TABS;
    return TABS.filter(function (t) { return UNSAFE_TABS.indexOf(t.id) < 0; });
  }

  function buildTabs() {
    var bar = $('#tabbar');
    var views = $('#views');
    bar.innerHTML = '';
    views.innerHTML = '';

    TV456.tabs = visibleTabs().map(function (def) {
      var btn = el('button', 'tab', def.label);
      btn.dataset.key = def.id;
      btn.addEventListener('click', function () { show(def.id); });
      bar.appendChild(btn);

      var view = el('section', 'view');
      view.id = 'view-' + def.id;
      view.dataset.key = def.id;
      views.appendChild(view);

      return { id: def.id, label: def.label, make: def.make, view: view, tab: null };
    });

    // 설정 탭은 항상 마지막
    var sBtn = el('button', 'tab settings', '⚙');
    sBtn.title = '설정 (API 키 · 저장 폴더 · 효과음 레벨)';
    sBtn.dataset.key = 'settings';
    sBtn.addEventListener('click', function () { show('settings'); });
    bar.appendChild(sBtn);

    var sView = el('section', 'view');
    sView.id = 'view-settings';
    sView.dataset.key = 'settings';
    views.appendChild(sView);
    buildSettings(sView);

    // 오른쪽 끝: 창을 캡컷 위에 고정 / 캡컷 열기
    var tools = el('div', 'tab-tools');
    var pin = el('button', 'tool pin', '📌');
    pin.title = '이 창을 항상 위에 두기 (캡컷을 크게 띄워도 가려지지 않게)';
    pin.addEventListener('click', function () {
      TV456.host.setOnTop(!pin.classList.contains('on')).then(function (on) {
        pin.classList.toggle('on', on);
        ui.toast(on ? '항상 위에 둡니다 — 캡컷 위로 바로 끌어놓을 수 있어요' : '항상 위에 두기를 껐습니다');
      });
    });
    TV456.host.getOnTop().then(function (on) { pin.classList.toggle('on', on); });
    tools.appendChild(pin);
    var cc = el('button', 'tool', '캡컷');
    cc.title = '캡컷 실행';
    cc.addEventListener('click', function () {
      TV456.host.launchCapCut().then(function (ok) {
        ui.toast(ok ? '캡컷을 여는 중…' : '캡컷을 찾지 못했습니다. 설정 탭 › 진단을 확인해 주세요.');
      });
    });
    tools.appendChild(cc);
    bar.appendChild(tools);

    var last = localStorage.getItem('tv456.lastTab');
    var keys = visibleTabs().map(function (t) { return t.id; }).concat(['settings']);
    show(keys.indexOf(last) >= 0 ? last : 'video');
  }

  function show(key) {
    ui.$$('.tab').forEach(function (t) { t.classList.toggle('active', t.dataset.key === key); });
    ui.$$('.view').forEach(function (v) { v.classList.toggle('active', v.dataset.key === key); });
    localStorage.setItem('tv456.lastTab', key);

    // 탭을 벗어날 때 정리할 게 있으면 (효과음 미리듣기 정지 등)
    if (current && current.tab && current.tab.onHide) {
      try { current.tab.onHide(); } catch (e) {}
    }

    current = null;
    TV456.tabs.forEach(function (entry) {
      if (entry.id !== key) return;
      current = entry;
      if (!entry.tab) {
        try {
          entry.tab = entry.make();
          entry.tab.mount(entry.view);
        } catch (e) {
          console.error(e);
          entry.view.innerHTML = '<div class="grid-msg"><span class="err-msg">이 탭을 여는 중 오류가 났습니다: ' +
                                 (e.message || e) + '</span></div>';
        }
      }
    });
  }

  // ==================================================================
  // 설정 화면
  // ==================================================================
  function buildSettings(root) {
    root.innerHTML = '';

    // ---- API 키 ----
    var sec = el('div', 'section');
    sec.appendChild(el('h2', null, 'API 키'));
    sec.appendChild(el('p', 'hint',
      '키는 이 컴퓨터에만 저장됩니다. 입력하면 바로 저장돼요. 모두 무료로 발급됩니다.<br>' +
      '쓰는 탭의 키만 넣으면 됩니다. Openverse(이미지) · Iconify(아이콘)는 키가 필요 없어요.'));
    TV456.keys.forEach(function (def) { sec.appendChild(keyCard(def)); });
    root.appendChild(sec);

    // ---- 다운로드 ----
    sec = el('div', 'section');
    sec.appendChild(el('h2', null, '다운로드'));

    var f = el('div', 'field');
    f.appendChild(el('label', null, '<span class="name">저장 폴더</span>'));
    var row = el('div', 'row');
    var dirInput = el('input', 'grow');
    dirInput.type = 'text';
    dirInput.spellcheck = false;
    dirInput.value = TV456.settings.get().downloadDir;
    dirInput.addEventListener('change', function () {
      TV456.settings.set('downloadDir', dirInput.value.trim());
      TV456.settings.ensureDir();
    });
    row.appendChild(dirInput);
    row.appendChild(ui.button('btn', '선택', function () {
      TV456.host.pickFolder('다운로드 폴더 선택', TV456.settings.get().downloadDir).then(function (picked) {
        if (!picked) return;
        TV456.settings.set('downloadDir', picked);
        dirInput.value = picked;
        TV456.settings.ensureDir();
        ui.toast('저장 폴더를 바꿨습니다.');
      });
    }));
    row.appendChild(ui.button('btn', '열기', function () { openFolder(TV456.settings.get().downloadDir); }));
    f.appendChild(row);
    f.appendChild(el('p', 'hint', '소스별 하위 폴더(Pexels, Pixabay, GIPHY, Freesound)가 자동으로 만들어집니다.<br>' +
      '⚠ 캡컷은 넣은 파일을 <b>원래 자리에서 읽습니다.</b> 편집이 끝날 때까지 이 폴더의 파일을 지우거나 옮기지 마세요.'));
    sec.appendChild(f);

    var cacheRow = el('div', 'row');
    cacheRow.appendChild(ui.button('btn small', '검색 결과 캐시 비우기', function () {
      TV456.cache.clear();
      ui.toast('검색 캐시를 비웠습니다.');
    }));
    cacheRow.appendChild(ui.button('btn small', '썸네일 캐시 비우기', function () {
      ui.toast(TV456.download.clearThumbs() + '개를 지웠습니다.');
    }));
    sec.appendChild(cacheRow);
    root.appendChild(sec);

    // ---- 캡컷에 넣는 법 ----
    root.appendChild(howtoSection());

    // ---- 기본 동작 ----
    sec = el('div', 'section');
    sec.appendChild(el('h2', null, '기본 동작'));

    sec.appendChild(checkField('안심 모드 — 수익화 영상에 그대로 써도 되는 것만 보기', 'safeOnly',
      '켜 두면 <b>상업적 이용 가능 · 출처 표기 필요 없음</b> 소재만 검색됩니다.<br>' +
      '· <b>GIF · 스티커 탭을 숨깁니다.</b> GIPHY · KLIPY 는 약관에서 상업적 이용을 막고 있고, ' +
      '짤 속 영화 · 방송 장면은 원래 권리자 것이라 수익화 영상에 쓸 수 없습니다.<br>' +
      '· 아이콘은 출처 표기가 필요한 세트(CC BY 등)와 GPL 세트를 뺍니다.<br>' +
      '끄면 GIF · 스티커 탭이 다시 보입니다 (비수익 · 개인 영상용). 바꾸면 앱이 새로고침됩니다.',
      function () { setTimeout(function () { location.reload(); }, 300); }));

    sec.appendChild(selectField('영상 기본 화질', 'quality', [
      { v: '4k',  ko: '4K (가능하면 최대 화질)' },
      { v: 'fhd', ko: 'FHD 1080p' },
      { v: 'hd',  ko: 'HD 720p' }
    ]));

    sec.appendChild(checkField('마우스를 올리면 파일을 미리 받아두기', 'prefetchOnHover',
      '켜면 클릭하지 않아도 바로 끌어놓을 수 있습니다. 대신 구경만 한 파일도 저장 폴더에 쌓입니다.'));

    sec.appendChild(checkField('효과음은 방향키 · Tab 으로 넘길 때 바로 들려주기', 'sfxAutoPlay'));

    sec.appendChild(checkField('다른 탭이나 캡컷 창으로 가면 미리듣기 멈추기', 'sfxStopOnLeave',
      '효과음 탭을 벗어나거나 캡컷 창을 클릭하면 듣고 있던 소리를 멈춥니다.'));

    sec.appendChild(checkField('효과음 넣을 때 소리 크기 자동 맞추기', 'sfxNormalize',
      '받은 파일의 가장 큰 소리를 재서, 목표 레벨로 맞춘 <b>WAV 사본</b>을 만들어 그 파일을 캡컷에 넘깁니다.<br>' +
      '캡컷에서 볼륨을 따로 만지지 않아도 효과음마다 크기가 고르게 들어가요. (원본 MP3 는 그대로 남습니다)'));

    sec.appendChild(sliderField('효과음 목표 레벨', 'sfxTargetDb', {
      min: -30, max: 0, step: 0.5, unit: ' dB', reset: -15,
      marks: ['-30', '-20', '-15', '-10', '0'],
      hint: '효과음의 가장 큰 소리가 이 값이 되도록 맞춥니다. 보통 -15 dB 면 무난해요. 바꾸면 그다음에 받는 소리부터 적용됩니다.'
    }));

    var help = el('div', 'shortcut-help');
    TV456.shortcuts.HELP.forEach(function (h) {
      var r = el('div', 'sc-row');
      r.appendChild(el('kbd', null, h.key));
      r.appendChild(el('span', null, h.what));
      help.appendChild(r);
    });
    sec.appendChild(help);

    root.appendChild(sec);

    // ---- 효과음 태그 칩 ----
    sec = el('div', 'section');
    sec.appendChild(el('h2', null, '효과음 태그 칩'));
    sec.appendChild(el('p', 'hint', '효과음 탭에서 한 번에 누를 수 있는 태그입니다. 한글 라벨과 영어 태그를 짝지어 넣으세요.'));
    var chipList = el('div', 'chipedit');
    sec.appendChild(chipList);

    function refreshChipList() {
      chipList.innerHTML = '';
      var list = SfxDictionary.chips();
      list.forEach(function (c, i) {
        var r = el('div', 'chipedit-row');
        r.appendChild(el('span', 'ce-ko', '')).textContent = c.ko;
        r.appendChild(el('span', 'ce-en', '')).textContent = c.en;
        r.appendChild(ui.button('btn small', '삭제', function () {
          var next = SfxDictionary.chips();
          next.splice(i, 1);
          SfxDictionary.saveChips(next);
          refreshChipList();
          refreshSfxTab();
        }));
        chipList.appendChild(r);
      });
    }

    var addRow = el('div', 'row');
    var koIn = el('input', 'grow'); koIn.type = 'text'; koIn.placeholder = '한글 라벨 (예: 휘릭)';
    var enIn = el('input', 'grow'); enIn.type = 'text'; enIn.placeholder = '영어 태그 (예: whoosh)'; enIn.spellcheck = false;
    addRow.appendChild(koIn);
    addRow.appendChild(enIn);
    addRow.appendChild(ui.button('btn', '추가', function () {
      var ko = koIn.value.trim(), en = enIn.value.trim();
      if (!ko || !en) { ui.toast('한글 라벨과 영어 태그를 모두 넣어주세요.'); return; }
      var next = SfxDictionary.chips();
      next.push({ ko: ko, en: en });
      SfxDictionary.saveChips(next);
      koIn.value = ''; enIn.value = '';
      refreshChipList();
      refreshSfxTab();
    }));
    sec.appendChild(addRow);

    sec.appendChild(ui.button('btn small', '기본값으로 되돌리기', function () {
      SfxDictionary.resetChips();
      refreshChipList();
      refreshSfxTab();
      ui.toast('기본 태그로 되돌렸습니다.');
    }));
    refreshChipList();
    root.appendChild(sec);

    // ---- 만든 곳 ----
    root.appendChild(aboutSection());

    // ---- 진단 ----
    sec = el('div', 'section');
    sec.appendChild(el('h2', null, '진단'));
    var drow = el('div', 'row');
    var dstat = el('div', 'status');
    drow.appendChild(ui.button('btn', '캡컷 · 환경 확인', function () { diagnose(dstat); }));
    drow.appendChild(ui.button('btn', '설정 파일 열기', function () { openFolder(settingsFolder()); }));
    drow.appendChild(ui.button('btn', '설정 초기화', function () {
      if (!confirm('설정을 모두 초기화할까요? (API 키도 지워집니다)')) return;
      TV456.settings.reset();
      ui.toast('초기화했습니다. 앱을 다시 열어주세요.');
    }));
    sec.appendChild(drow);
    sec.appendChild(dstat);
    sec.appendChild(el('p', 'hint',
      '설정 파일: <code>' + (TV456.settings.file() || '-') + '</code>'));
    root.appendChild(sec);
  }

  /** 효과음 탭이 열려 있으면 칩을 다시 그린다 */
  function refreshSfxTab() {
    TV456.tabs.forEach(function (e) {
      if (e.id === 'sfx' && e.tab && e.tab.renderChips) e.tab.renderChips();
    });
  }

  function settingsFolder() {
    var f = TV456.settings.file() || '';
    return f ? require('path').dirname(f) : '';
  }

  function openFolder(p) {
    if (!p) return;
    if (!TV456.platform.openFolder(p)) TV456.host.openUrl(TV456.platform.fileUrl(p));
  }

  function selectField(label, prop, options) {
    var f = el('div', 'field');
    f.appendChild(el('label', null, '<span class="name">' + label + '</span>'));
    var numeric = options.length && typeof options[0].v === 'number';
    var s = ui.select('', options, function () {
      TV456.settings.set(prop, numeric ? parseFloat(s.value) : s.value);
    });
    s.value = TV456.settings.get()[prop];
    f.appendChild(s);
    return f;
  }

  /** 페이더(슬라이더)로 숫자 값을 조절하는 설정 */
  function sliderField(label, prop, opt) {
    var f = el('div', 'field');

    var head = el('label');
    head.innerHTML = '<span class="name">' + label + '</span>';
    var val = el('span', 'fader-val');
    head.appendChild(val);
    f.appendChild(head);

    var row = el('div', 'row fader-row');
    var sl = el('input', 'grow');
    sl.type = 'range';
    sl.min = opt.min; sl.max = opt.max; sl.step = opt.step;
    sl.value = TV456.settings.get()[prop];

    function paint() {
      var v = parseFloat(sl.value);
      val.textContent = (v > 0 ? '+' : '') + v + (opt.unit || '');
    }
    sl.addEventListener('input', function () {
      TV456.settings.set(prop, parseFloat(sl.value));
      paint();
    });

    row.appendChild(sl);
    if (opt.reset !== undefined) {
      row.appendChild(ui.button('btn small', '기본값', function () {
        sl.value = opt.reset;
        TV456.settings.set(prop, opt.reset);
        paint();
      }));
    }
    f.appendChild(row);

    if (opt.marks) {
      var m = el('div', 'fader-marks');
      opt.marks.forEach(function (t) { m.appendChild(el('span', null, t)); });
      f.appendChild(m);
    }
    if (opt.hint) f.appendChild(el('p', 'hint', opt.hint));

    paint();
    return f;
  }

  // ==================================================================
  // 캡컷에 넣는 법
  // ==================================================================
  function howtoSection() {
    var sec = el('div', 'section');
    sec.appendChild(el('h2', null, '캡컷에 넣는 법'));
    var ol = el('ol', 'howto-list');
    [
      '캡컷에서 프로젝트를 열고, 이 창을 캡컷 오른쪽에 둡니다. (탭 줄 오른쪽 <b>📌</b> 를 누르면 캡컷 위에 떠 있어요)',
      '검색하고 카드를 <b>클릭</b>하면 자동으로 받아둡니다. 카드 모서리 <b>⠿</b> 가 청록색이 되면 준비 끝.',
      '카드를 잡고 캡컷의 <b>타임라인</b>에 놓으면 그 자리에 바로 들어가고, <b>미디어</b> 패널에 놓으면 가져오기만 됩니다.',
      '<b>Ctrl+클릭</b>으로 여러 개를 고른 뒤 그중 하나를 끌면 한꺼번에 들어갑니다.',
      '효과음은 볼륨이 이미 맞춰진 WAV 로 들어갑니다. 캡컷 오디오 트랙에 그대로 놓으세요.'
    ].forEach(function (t) { ol.appendChild(el('li', null, t)); });
    sec.appendChild(ol);
    sec.appendChild(el('p', 'hint',
      '캡컷은 외부 프로그램이 타임라인을 직접 건드리는 기능(API)을 열어두지 않아, 끌어놓기로 넣습니다. ' +
      '캡컷 무료 · 유료 모두 똑같이 됩니다.'));
    return sec;
  }

  // ==================================================================
  // 만든 곳
  // ==================================================================
  function aboutSection() {
    var sec = el('div', 'section');
    sec.appendChild(el('h2', null, '정보'));
    sec.appendChild(el('p', 'hint',
      '<b>456tv 소재창고</b> v' + TV456.version + ' — 캡컷(CapCut)용 무료 소재 검색 · 끌어놓기 도구<br>' +
      '소재 저작권: Pexels · Pixabay 는 각 사이트 라이선스를 따르고, 효과음은 출처 표기가 필요 없는 CC0 만 검색됩니다. ' +
      'GIPHY 짤 중 방송 · 영화 장면은 저작권이 있을 수 있으니 수익화 영상에서는 주의하세요.'));
    var row = el('div', 'row');
    row.appendChild(ui.button('btn primary', '사용설명서 열기', function () {
      TV456.host.openGuide().then(function (ok) {
        if (!ok) ui.toast('사용설명서 파일을 찾지 못했습니다.');
      });
    }));
    sec.appendChild(row);
    return sec;
  }

  function checkField(label, prop, hint, onChange) {
    var f = el('div', 'field');
    var lab = el('label', 'check');
    var cb = el('input');
    cb.type = 'checkbox';
    cb.checked = !!TV456.settings.get()[prop];
    cb.addEventListener('change', function () {
      TV456.settings.set(prop, cb.checked);
      if (onChange) onChange(cb.checked);
    });
    lab.appendChild(cb);
    lab.appendChild(el('span', 'name', label));
    f.appendChild(lab);
    if (hint) f.appendChild(el('p', 'hint', hint));
    return f;
  }

  function keyCard(def) {
    var card = el('div', 'keycard');

    var head = el('div', 'head');
    head.appendChild(el('span', 'title',
      def.label + ' <span style="color:var(--text-faint);font-weight:400">· ' + (def.desc || '') + '</span>'));
    if (def.issueUrl) {
      var a = ui.link('키 발급받기 ↗', def.issueUrl);
      a.className = 'issue';
      head.appendChild(a);
    }
    card.appendChild(head);

    var row = el('div', 'row');
    var input = el('input', 'grow');
    input.type = 'password';
    input.placeholder = 'API 키를 붙여넣으세요';
    input.spellcheck = false;
    input.value = TV456.settings.key(def.id);

    var stat = el('div', 'status');

    input.addEventListener('input', function () {
      TV456.settings.setKey(def.id, input.value);
      stat.textContent = '';
      stat.className = 'status';
    });

    row.appendChild(input);
    row.appendChild(ui.button('btn small', '보기', function (e) {
      var showing = input.type === 'password';
      input.type = showing ? 'text' : 'password';
      e.target.textContent = showing ? '숨기기' : '보기';
    }));
    row.appendChild(ui.button('btn small', '연결 테스트', function () {
      var k = TV456.settings.key(def.id);
      if (!k) { stat.textContent = '먼저 API 키를 입력해 주세요.'; stat.className = 'status err'; return; }
      if (!def.test) { stat.textContent = '이 소스는 연결 테스트를 제공하지 않습니다.'; stat.className = 'status'; return; }
      stat.textContent = '확인하는 중…';
      stat.className = 'status busy';
      def.test(k).then(function (r) {
        stat.textContent = r.message || (r.ok ? '연결 성공' : '실패');
        stat.className = 'status ' + (r.ok ? 'ok' : 'err');
      }).catch(function (e) {
        stat.textContent = '실패: ' + (e.message || e);
        stat.className = 'status err';
      });
    }));
    card.appendChild(row);
    card.appendChild(stat);
    return card;
  }

  function diagnose(out) {
    out.className = 'status busy';
    out.textContent = '확인하는 중…';
    Promise.all([TV456.capcut.ping(), TV456.host.appInfo()]).then(function (r) {
      var d = r[0], a = r[1];
      var lines = [];
      lines.push(d.path ? ('캡컷 ' + (d.version ? 'v' + d.version + ' ' : '') + '설치됨 — ' + d.path)
                        : '캡컷을 찾지 못했습니다 ⚠ (끌어놓기는 캡컷을 직접 열어 두면 그대로 됩니다)');
      lines.push('앱: 456tv v' + TV456.version + ' · Electron ' + a.electron);
      lines.push('저장 폴더: ' + (TV456.settings.ensureDir() ? '준비됨' : '만들 수 없음 ⚠') + ' — ' + TV456.settings.get().downloadDir);
      lines.push('설정 파일: ' + (TV456.settings.save() ? '쓰기 가능' : '쓸 수 없음 ⚠'));
      var missing = TV456.keys.filter(function (k) { return !TV456.settings.key(k.id); })
                              .map(function (k) { return k.label; });
      lines.push('API 키: ' + (missing.length ? missing.join(' · ') + ' 없음 (그 소스만 못 씀)' : '모두 입력됨'));
      out.className = 'status ok';
      out.innerHTML = lines.map(function (t) { return String(t).replace(/</g, '&lt;'); }).join('<br>');
    }).catch(function (e) {
      out.className = 'status err';
      out.textContent = '실패: ' + e.message;
    });
  }

  // ==================================================================
  // 단축키 → 지금 보이는 탭에 넘겨준다
  // ==================================================================
  /**
   * 버튼을 눌러도 포커스가 버튼으로 옮겨가지 않게 한다.
   * (그래야 버튼을 누른 뒤에도 방향키 · Space 가 결과 목록에 먹는다)
   */
  function initButtonFocus() {
    document.addEventListener('mousedown', function (e) {
      var t = e.target;
      if (t && t.tagName === 'BUTTON') e.preventDefault();
    }, true);
  }

  function initKeyboard() {
    document.addEventListener('keydown', function (e) {
      var t = e.target;
      var typing = !!(t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT'));
      var name = '';

      if (e.ctrlKey || e.metaKey) {
        if (typing) return;                                   // 입력칸의 복사 · 붙여넣기는 그대로
        var k = (e.key || '').toLowerCase();
        if (k === 'c') name = 'copy';
        else if (k === 'e') name = 'reveal';
        else return;
      } else if (e.altKey) {
        return;
      } else {
        name = ui.keyName(e);
        if (!name) return;
        // 검색창에 글을 쓰는 중이어도 ↑ ↓ 는 결과 고르기로 쓴다
        if (typing && name !== 'down' && name !== 'up') return;
      }

      if (!current || !current.tab || !current.tab.handleKey) return;
      if (typing && current.tab.focusResults) current.tab.focusResults();
      current.tab.handleKey(e, name);
    });

    // 창 안에 파일을 떨어뜨려도 아무 일도 없게 (앱이 그 파일로 넘어가 버리는 것 방지)
    ['dragover', 'drop'].forEach(function (ev) {
      document.addEventListener(ev, function (e) { e.preventDefault(); });
    });
  }

  // ==================================================================
  // 첫 화면 안내 (닫으면 다시 안 뜬다)
  // ==================================================================
  function initGuide() {
    var box = $('#guide');
    if (!box) return;
    var closed = false;
    try { closed = localStorage.getItem('tv456.guideClosed') === '1'; } catch (e) {}
    if (closed) return;
    box.innerHTML =
      '<b>캡컷에 넣는 법</b> — 검색 → 카드 <b>클릭</b>(자동으로 받아둠) → 카드를 잡고 <b>캡컷 타임라인에 끌어놓기</b>' +
      '<span class="g-sub">📌 를 누르면 이 창이 캡컷 위에 떠 있어요 · 처음이면 <a href="#" data-go="settings">설정(⚙)</a>에서 API 키를 넣어주세요</span>';
    var x = el('button', 'g-close', '✕');
    x.title = '안내 닫기';
    x.addEventListener('click', function () {
      box.innerHTML = '';
      box.style.display = 'none';
      try { localStorage.setItem('tv456.guideClosed', '1'); } catch (e) {}
    });
    box.appendChild(x);
    box.style.display = 'block';
    var go = box.querySelector('[data-go]');
    if (go) go.addEventListener('click', function (e) { e.preventDefault(); show('settings'); });
  }

  // ==================================================================
  // 시작
  // ==================================================================
  function boot() {
    ui = TV456.ui;
    $ = ui.$;
    el = ui.el;

    // 검색 소스들이 요구하는 API 키를 설정 탭에 등록
    ['pexels', 'pixabay', 'coverr', 'giphy', 'klipy', 'freesound'].forEach(function (id) {
      var a = Sources.adapters[id];
      if (a && a.keyDef) TV456.settings.registerKey(a.keyDef);
    });

    TV456.settings.ensureDir();
    buildTabs();
    initGuide();
    initButtonFocus();
    initKeyboard();
    ui.startFocusGuard();      // 포커스가 body 로 빠지면 결과 목록으로 되돌린다

    $('#status-ver').innerHTML = '456tv<small>v' + TV456.version + '</small>';

    var noKeys = TV456.keys.every(function (k) { return !TV456.settings.key(k.id); });

    TV456.capcut.ping().then(function (d) {
      if (noKeys) { ui.status('설정 탭에서 API 키를 먼저 넣어주세요', 'err'); return; }
      ui.status(d.path ? ('캡컷' + (d.version ? ' v' + d.version : '') + ' 확인됨 · 카드를 캡컷으로 끌어놓으세요')
                       : '캡컷을 찾지 못했어요 — 캡컷을 열어 두면 끌어놓기는 그대로 됩니다', d.path ? 'ok' : '');
    }).catch(function () {
      ui.status(noKeys ? '설정 탭에서 API 키를 먼저 넣어주세요' : '준비됨', noKeys ? 'err' : 'ok');
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

})(window);
