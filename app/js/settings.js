/*
 * 456tv - 설정 (TV456.settings)
 *
 * 저장 위치 (운영체제별, TV456.platform 이 정함)
 *   윈도 %APPDATA%\456tv\settings.json
 *   맥   ~/Library/Application Support/456tv/settings.json
 *
 * API 키가 들어 있으므로 이 컴퓨터에만 저장하고, 본인만 읽을 수 있게 둔다.
 */
(function (global) {
  'use strict';

  var fs   = (typeof require === 'function') ? require('fs') : null;
  var path = (typeof require === 'function') ? require('path') : null;

  var DEFAULTS = {
    keys: {},                  // 검색 소스들이 요구하는 API 키가 들어온다
    safeOnly: true,            // 안심 모드: 수익화 영상에 출처 표기 없이 써도 되는 것만 보여준다
    downloadDir: '',           // 아래에서 채움
    quality: 'fhd',            // 4k / fhd / hd
    prefetchOnHover: false,    // 마우스를 올리면 미리 받아두기
    sfxChips: null,            // null 이면 기본 세트 사용
    sfxAutoPlay: true,         // 효과음을 방향키 · Tab 으로 넘길 때 바로 들려주기
    sfxVolume: 80,             // 효과음 미리듣기 볼륨 (0~100)
    sfxNormalize: true,        // 효과음 볼륨을 목표 레벨로 맞춘 WAV 로 넘기기
    sfxTargetDb: -15,          // 목표 피크 레벨 (dB)
    sfxStopOnLeave: true,      // 탭을 옮기거나 창을 벗어나면 미리듣기 정지
    myFolder: null,            // 내 파일 탭에서 마지막으로 본 폴더
    myFolders: []              // 자주 쓰는 폴더 (최대 6개)
  };

  function settingsDir() {
    return TV456.platform.appSupportDir() || null;
  }

  function settingsFile() {
    var d = settingsDir();
    return d ? path.join(d, 'settings.json') : null;
  }

  function defaultDownloadDir() {
    return TV456.platform.defaultDownloadDir();
  }

  DEFAULTS.downloadDir = defaultDownloadDir();

  // ---------------- 파일 읽기 / 쓰기 ----------------
  function readFileJson() {
    var f = settingsFile();
    if (!fs || !f) return null;
    try { return JSON.parse(fs.readFileSync(f, 'utf8')); }
    catch (e) { return null; }
  }

  function writeFileJson(obj) {
    var f = settingsFile();
    if (!fs || !f) return false;
    try {
      fs.mkdirSync(settingsDir(), { recursive: true });
      var tmp = f + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), 'utf8');
      fs.renameSync(tmp, f);                 // 쓰다 말고 깨지는 일이 없게
      try { fs.chmodSync(f, 0o600); } catch (e) {}   // API 키가 들어 있으니 본인만 읽게
      return true;
    } catch (e) {
      console.warn('설정을 저장하지 못했습니다:', e.message);
      return false;
    }
  }

  /** 잘못 저장된 file:///… 경로를 정리한다 */
  function cleanPath(p) {
    return p ? TV456.platform.toLocalPath(p) : p;
  }

  // ---------------- 메모리 상태 ----------------
  var data = null;

  function load() {
    var s = JSON.parse(JSON.stringify(DEFAULTS));
    var file = readFileJson();
    if (file) {
      Object.keys(DEFAULTS).forEach(function (k) {
        if (file[k] !== undefined) s[k] = file[k];
      });
    }
    if (!s.keys) s.keys = {};
    if (!s.downloadDir) s.downloadDir = defaultDownloadDir();

    s.downloadDir = cleanPath(s.downloadDir);
    s.myFolder = s.myFolder ? cleanPath(s.myFolder) : s.myFolder;
    if (Array.isArray(s.myFolders)) s.myFolders = s.myFolders.map(cleanPath);
    return s;
  }

  function get() {
    if (!data) { data = load(); }
    return data;
  }

  function save() {
    var cur = get();
    var out = { version: 1 };
    Object.keys(DEFAULTS).forEach(function (k) { out[k] = cur[k]; });
    return writeFileJson(out);
  }

  function set(prop, value) {
    get()[prop] = value;
    save();
  }

  function key(id) { return (get().keys[id] || '').trim(); }

  function setKey(id, value) {
    get().keys[id] = (value || '').trim();
    save();
  }

  function reset() {
    var f = settingsFile();
    try { if (f) fs.unlinkSync(f); } catch (e) {}
    data = load();
  }

  function ensureDir(dir) {
    if (!fs) return false;
    try { fs.mkdirSync(dir || get().downloadDir, { recursive: true }); return true; }
    catch (e) { return false; }
  }

  /**
   * 검색 소스가 필요한 API 키를 등록한다.
   * def: { id, label, desc, issueUrl, test(key) -> Promise<{ok, message}> }
   */
  function registerKey(def) {
    for (var i = 0; i < TV456.keys.length; i++) {
      if (TV456.keys[i].id === def.id) { TV456.keys[i] = def; return; }
    }
    TV456.keys.push(def);
    if (get().keys[def.id] === undefined) get().keys[def.id] = '';
  }

  global.TV456.settings = {
    get: get,
    set: set,
    key: key,
    setKey: setKey,
    save: save,
    reset: reset,
    ensureDir: ensureDir,
    registerKey: registerKey,
    file: settingsFile,
    defaultDownloadDir: defaultDownloadDir
  };

})(window);
