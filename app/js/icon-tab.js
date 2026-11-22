/*
 * 456tv - 아이콘 탭 (Iconify)
 * 아이콘 · 브랜드 로고 · 컬러 이모지를 찾아, 고른 색 · 크기의 투명 PNG 로 받아 캡컷에 넣는다.
 * API 키가 필요 없다.
 */
(function (global) {
  'use strict';

  var SS = global.Sources = global.Sources || { adapters: {} };

  var GROUPS = [
    { v: 'all',   ko: '전체' },
    { v: 'logo',  ko: '브랜드 로고' },
    { v: 'emoji', ko: '컬러 이모지' },
    { v: 'line',  ko: '기본 아이콘' }
  ];

  var COLORS = [
    { v: '#ffffff', ko: '흰색' },
    { v: '#000000', ko: '검정' },
    { v: '#03c75a', ko: '네이버 그린' },
    { v: '#ff2e9a', ko: '456 핑크' },
    { v: '#ffd400', ko: '노랑' }
  ];

  var SIZES = [
    { v: 512,  ko: '512px' },
    { v: 1024, ko: '1024px (추천)' },
    { v: 2048, ko: '2048px' }
  ];

  // 자주 쓰는 검색어 (한글 라벨 → 영어 검색어)
  var QUICK = [
    { ko: '유튜브', en: 'youtube' },   { ko: '챗GPT', en: 'openai' },   { ko: '구글', en: 'google' },
    { ko: '화살표', en: 'arrow' },     { ko: '체크', en: 'check' },      { ko: '경고', en: 'warning' },
    { ko: '돈', en: 'money' },         { ko: '사람', en: 'user' },       { ko: '로봇', en: 'robot' },
    { ko: '폰', en: 'smartphone' },    { ko: '하트', en: 'heart' },      { ko: '불', en: 'fire' }
  ];

  function IconTab() {
    this.query = '';
    this.timer = null;
    this.group = localStorage.getItem('tv456.icon.group') || 'all';
    this.color = localStorage.getItem('tv456.icon.color') || '#ffffff';
    this.size = parseInt(localStorage.getItem('tv456.icon.size') || '1024', 10);
    this.recentKey = 'tv456.icon.recent';
  }

  IconTab.prototype.mount = function (view) {
    var self = this;
    var ui = TV456.ui;
    var el = ui.el;

    view.classList.add('media-view');
    view.innerHTML = '';
    var bar = el('div', 'searchbar');

    // --- 모음 ---
    var pills = el('div', 'pills');
    GROUPS.forEach(function (g) {
      var b = el('button', 'pill' + (self.group === g.v ? ' active' : ''), g.ko);
      b.addEventListener('click', function () {
        pills.querySelectorAll('.pill').forEach(function (x) { x.classList.remove('active'); });
        b.classList.add('active');
        self.group = g.v;
        localStorage.setItem('tv456.icon.group', g.v);
        self.search();
      });
      pills.appendChild(b);
    });
    bar.appendChild(pills);

    // --- 검색창 ---
    var row = el('div', 'row');
    this.input = el('input', 'grow');
    this.input.type = 'text';
    this.input.spellcheck = false;
    this.input.placeholder = '아이콘 검색 — 영어로 (예: youtube, arrow, money)';
    this.input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { clearTimeout(self.timer); self.search(); }
    });
    this.input.addEventListener('input', function () {
      clearTimeout(self.timer);
      self.timer = setTimeout(function () { self.search(); }, 500);
    });
    row.appendChild(this.input);
    row.appendChild(ui.button('btn primary', '검색', function () { clearTimeout(self.timer); self.search(); }));
    bar.appendChild(row);

    this.recentBox = el('div', 'chips recent');
    bar.appendChild(this.recentBox);

    var quick = el('div', 'chips');
    QUICK.forEach(function (q) {
      var c = el('button', 'chip', q.ko);
      c.title = '"' + q.en + '" 로 검색합니다';
      c.addEventListener('click', function () { self.input.value = q.en; self.search(); });
      quick.appendChild(c);
    });
    bar.appendChild(quick);

    // --- 색 · 크기 ---
    var f = el('div', 'filters');
    var cSel = ui.select('', COLORS.concat([{ v: 'custom', ko: '직접 고르기…' }]), function () {
      if (cSel.value === 'custom') { picker.click(); return; }
      self.setColor(cSel.value);
    });
    var picker = el('input', 'color-pick');
    picker.type = 'color';
    picker.value = this.color;
    picker.addEventListener('input', function () { self.setColor(picker.value); });
    this.colorSel = cSel;
    this.picker = picker;
    var sSel = ui.select('', SIZES, function () {
      self.size = parseInt(sSel.value, 10);
      localStorage.setItem('tv456.icon.size', sSel.value);
    });
    sSel.value = String(this.size);
    f.appendChild(cSel);
    f.appendChild(picker);
    f.appendChild(sSel);
    bar.appendChild(f);
    this.syncColorSelect();

    bar.appendChild(el('p', 'hint howto',
      '<b>클릭</b> = 고른 색 · 크기의 <b>투명 PNG</b> 로 받아둠 → 카드를 <b>캡컷으로 끌어놓기</b> · ' +
      '색은 단색 아이콘에만 입혀지고, 로고 · 컬러 이모지는 원래 색 그대로입니다. ' +
      (TV456.settings.get().safeOnly
        ? '안심 모드라 <b>출처 표기 없이 쓸 수 있는 아이콘만</b> 보입니다. '
        : '<b>출처 표기</b> 표시가 있는 세트(CC BY)는 영상 설명란에 세트 이름을 적어 주세요. ') +
      '브랜드 로고는 상표입니다. 그 서비스를 소개 · 설명할 때만 쓰고 광고 · 제휴처럼 보이게 쓰지 마세요.'));

    view.appendChild(bar);

    var results = el('div');
    view.appendChild(results);
    this.grid = new TV456.Grid(results, {
      thumbSize: 96,
      onSelect: function (item) { TV456.capcut.preload({ item: item, file: self.fileFor(item), grid: self.grid }); },
      onActivate: function (item) { self.place(item, 'open'); },
      onPlace: function (item, mode) { self.place(item, mode); },
      onDragged: function (item) { TV456.capcut.afterDrop(item); },
      onDragPrepare: function (item, silent) {
        if (!silent) TV456.ui.toast('PNG 로 만드는 중이에요 — 곧 끌어놓을 수 있어요');
        TV456.capcut.fetchOnly({ item: item, file: self.fileFor(item), grid: self.grid, silent: silent }).catch(function () {});
      }
    });
    this.grid.root.classList.add('icon-grid');
    this.grid.defineGroup('iconify', { name: 'Iconify', url: 'https://icon-sets.iconify.design' });

    this.renderRecent();
    this.grid.message('검색어를 입력하거나 위 칩을 눌러보세요.<br><span class="dim">API 키 없이 바로 쓸 수 있어요 · 영어 검색어가 결과가 많습니다</span>');
  };

  IconTab.prototype.syncColorSelect = function () {
    var known = COLORS.some(function (c) { return c.v === this.color; }, this);
    this.colorSel.value = known ? this.color : 'custom';
    this.picker.value = this.color;
  };

  IconTab.prototype.setColor = function (c) {
    this.color = c;
    localStorage.setItem('tv456.icon.color', c);
    this.syncColorSelect();
    // 색이 바뀌면 미리보기와 받아둔 파일이 달라지므로 다시 그린다
    if (this.lastItems) this.show(this.lastItems);
  };

  /** 받을 "파일" — 주소 대신 PNG 를 그려주는 함수를 넘긴다 */
  IconTab.prototype.fileFor = function (item) {
    var color = this.color, size = this.size;
    return {
      ext: 'png',
      render: function () { return SS.adapters.iconify.renderPng(item, color, size); }
    };
  };

  IconTab.prototype.place = function (item, mode) {
    TV456.capcut.run({ item: item, file: this.fileFor(item), mode: mode, grid: this.grid });
  };

  // ---------------- 최근 검색어 ----------------
  IconTab.prototype.recent = function () {
    try { return JSON.parse(localStorage.getItem(this.recentKey) || '[]'); } catch (e) { return []; }
  };
  IconTab.prototype.pushRecent = function (q) {
    var list = this.recent().filter(function (x) { return x !== q; });
    list.unshift(q);
    localStorage.setItem(this.recentKey, JSON.stringify(list.slice(0, 5)));
    this.renderRecent();
  };
  IconTab.prototype.renderRecent = function () {
    var self = this, el = TV456.ui.el;
    this.recentBox.innerHTML = '';
    this.recent().forEach(function (q) {
      var c = el('button', 'chip', q);
      c.addEventListener('click', function () { self.input.value = q; self.search(); });
      self.recentBox.appendChild(c);
    });
  };

  // ---------------- 검색 ----------------
  IconTab.prototype.search = function () {
    var self = this;
    var q = this.input.value.trim();
    if (!q) { this.grid.message('검색어를 입력해 보세요.'); return; }
    this.query = q;
    this.pushRecent(q);
    this.grid.clear();
    this.grid.group('iconify');
    this.grid.setCount('iconify', '찾는 중…');
    TV456.ui.status('아이콘 검색 중… "' + q + '"');

    var ad = SS.adapters.iconify;
    var found = null;
    ad.search({ query: q, group: this.group }).then(function (res) {
      if (self.query !== q) return null;            // 그사이 다른 검색어를 쳤다
      found = res;
      self.grid.setCount('iconify', '아이콘 모양 받는 중…');
      return ad.loadBodies(res.items);              // 세트마다 한 번씩 묶어서 받는다
    }).then(function (err) {
      if (!found || self.query !== q) return;
      var items = found.items.filter(function (it) { return ad.hasBody(it); });
      if (!items.length && err) throw new Error(err);
      self.lastItems = items;
      self.lastHidden = found.hidden;
      self.show(items);
      if (err) self.grid.setNote('iconify', err + ' (받은 것만 보여드려요)', 'warn');
    }).catch(function (e) {
      self.grid.setNote('iconify', e.message || String(e), 'err');
      self.grid.setCount('iconify', '');
      TV456.ui.status(e.message || String(e), 'err');
    });
  };

  IconTab.prototype.show = function (items) {
    var self = this;
    var ad = SS.adapters.iconify;
    this.grid.clear();
    if (!items.length) {
      this.grid.message('결과가 없습니다.<br><span class="dim">영어로 검색해 보세요 (예: 돈 → money)</span>');
      TV456.ui.status('결과 없음', 'err');
      return;
    }
    // 색이 바뀌면 다른 파일이 되므로 받아둔 경로를 비운다
    items.forEach(function (it) {
      it.thumb = ad.thumbUrl(it, self.color);
      it.__path = null;
    });
    this.grid.group('iconify');
    this.grid.add('iconify', items, false);
    this.grid.setCount('iconify', items.length + '개');
    var why = TV456.settings.get().safeOnly ? '출처 표기가 필요하거나 비상업용인' : '비상업(NC) 라이선스';
    this.grid.setNote('iconify', this.lastHidden ? why + ' 아이콘 ' + this.lastHidden + '개는 뺐습니다.' : '', 'warn');
    this.grid.select(0);
    TV456.ui.status('아이콘 ' + items.length + '개', 'ok');
  };

  // ---------------- 키보드 ----------------
  IconTab.prototype.focusResults = function () { if (this.grid) this.grid.focus(); };

  IconTab.prototype.handleKey = function (e, name) {
    var g = this.grid;
    if (!g) return;
    if (name === 'tab')   { g.step(e.shiftKey ? -1 : 1); e.preventDefault(); return; }
    if (name === 'left' || name === 'right' || name === 'up' || name === 'down') { g.move(name); e.preventDefault(); return; }
    var item = g.selectedItem();
    if (!item) return;
    if (name === 'enter' || name === 'comma') { this.place(item, 'get');    e.preventDefault(); }
    else if (name === 'copy')                 { this.place(item, 'copy');   e.preventDefault(); }
    else if (name === 'reveal')               { this.place(item, 'reveal'); e.preventDefault(); }
  };

  SS.IconTab = IconTab;

})(window);
