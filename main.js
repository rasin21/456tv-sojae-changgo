/*
 * 456tv - 메인 프로세스
 *
 * 캡컷(CapCut)은 확장 패널을 붙일 수 있는 공개 API가 없다.
 * 그래서 이 앱은 캡컷 "옆에" 띄워 두는 작은 창으로 동작한다.
 *
 *   검색 → 카드 클릭(자동으로 받아둠) → 카드를 캡컷 타임라인/미디어 패널로 끌어놓기
 *
 * 끌어놓기는 탐색기에서 파일을 끄는 것과 똑같은 OS 기본 드래그(webContents.startDrag)라서
 * 캡컷이 별도 설정 없이 그대로 받아들인다.
 */
'use strict';

const { app, BrowserWindow, ipcMain, dialog, shell, nativeImage, screen } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { execFile, spawn } = require('child_process');

const ROOT = __dirname;
const DRAG_ICON = path.join(ROOT, 'build', 'drag.png');
const APP_ICON = path.join(ROOT, 'build', 'icon.png');

let win = null;

// ---------------- 창 위치 기억 ----------------
function stateFile() { return path.join(app.getPath('userData'), 'window.json'); }

function readState() {
  try { return JSON.parse(fs.readFileSync(stateFile(), 'utf8')); } catch (e) { return {}; }
}

function writeState(extra) {
  if (!win || win.isDestroyed()) return;
  const s = Object.assign(readState(), extra || {});
  if (!win.isMinimized() && !win.isMaximized()) s.bounds = win.getBounds();
  s.onTop = win.isAlwaysOnTop();
  try {
    fs.mkdirSync(path.dirname(stateFile()), { recursive: true });
    fs.writeFileSync(stateFile(), JSON.stringify(s), 'utf8');
  } catch (e) { /* 기억 못 해도 동작에는 지장 없다 */ }
}

/** 저장된 위치가 지금 연결된 모니터 안에 있는지 (모니터를 뺐을 때 창이 화면 밖에 뜨는 것 방지) */
function visible(b) {
  if (!b) return false;
  return screen.getAllDisplays().some(function (d) {
    const a = d.workArea;
    return b.x + 80 > a.x && b.x < a.x + a.width - 80 && b.y >= a.y - 10 && b.y < a.y + a.height - 80;
  });
}

function createWindow() {
  const st = readState();
  const work = screen.getPrimaryDisplay().workArea;
  const def = { width: 460, height: Math.min(900, work.height - 40) };
  // 기본 위치: 화면 오른쪽 끝 (캡컷을 왼쪽에 크게 두고 쓰기 좋게)
  def.x = work.x + work.width - def.width - 12;
  def.y = work.y + 20;
  const b = visible(st.bounds) ? st.bounds : def;

  win = new BrowserWindow({
    x: b.x, y: b.y, width: b.width, height: b.height,
    minWidth: 340, minHeight: 420,
    title: '456tv 소재창고',
    backgroundColor: '#1b1b1b',
    icon: fs.existsSync(APP_ICON) ? APP_ICON : undefined,
    autoHideMenuBar: true,
    alwaysOnTop: !!st.onTop,
    show: false,
    webPreferences: {
      // 화면 코드가 파일 받기 · 저장에 Node(fs, https)를 직접 쓴다.
      // 불러오는 스크립트는 전부 앱 안의 파일이고, 외부 스크립트는 읽지 않는다.
      nodeIntegration: true,
      contextIsolation: false,
      sandbox: false,
      spellcheck: false,
      backgroundThrottling: false
    }
  });
  win.setMenu(null);
  win.loadFile(path.join(ROOT, 'app', 'index.html'));
  win.once('ready-to-show', function () { win.show(); });

  // 새 창은 열지 않고 기본 브라우저로 넘긴다
  win.webContents.setWindowOpenHandler(function (d) {
    if (/^https?:\/\//i.test(d.url)) shell.openExternal(d.url);
    return { action: 'deny' };
  });
  // 파일을 창 안에 떨어뜨렸을 때 앱이 그 파일로 이동해 버리는 것 방지
  win.webContents.on('will-navigate', function (e, url) {
    if (!/^file:.*index\.html/i.test(url)) e.preventDefault();
  });

  let t = null;
  const save = function () { clearTimeout(t); t = setTimeout(function () { writeState(); }, 400); };
  win.on('move', save);
  win.on('resize', save);
  win.on('close', function () { writeState(); });
  win.on('closed', function () { win = null; });

  // 새로고침 / 개발자 도구 (F5, F12) — 문제가 생겼을 때 원인을 볼 수 있게 배포판에도 남겨 둔다
  win.webContents.on('before-input-event', function (e, input) {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F5') { win.webContents.reload(); e.preventDefault(); }
    if (input.key === 'F12') { win.webContents.toggleDevTools(); e.preventDefault(); }
  });
}

// ---------------- 캡컷 찾기 ----------------
function capcutCandidates() {
  const la = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const pf = process.env.ProgramFiles || 'C:\\Program Files';
  const pf86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  return [
    path.join(la, 'CapCut', 'Apps', 'CapCut.exe'),
    path.join(la, 'CapCut', 'CapCut.exe'),
    path.join(pf, 'CapCut', 'CapCut.exe'),
    path.join(pf86, 'CapCut', 'CapCut.exe'),
    '/Applications/CapCut.app'
  ];
}

function findCapCut() {
  const list = capcutCandidates();
  for (let i = 0; i < list.length; i++) {
    try { if (fs.existsSync(list[i])) return list[i]; } catch (e) {}
  }
  return null;
}

/** 캡컷 버전 (설치 폴더 안의 버전 이름 폴더 중 가장 새것) */
function capcutVersion(exe) {
  if (!exe || process.platform !== 'win32') return null;
  const dir = path.dirname(exe);
  try {
    const vs = fs.readdirSync(dir).filter(function (n) { return /^\d+(\.\d+){2,3}$/.test(n); });
    vs.sort(function (a, b) {
      const pa = a.split('.').map(Number), pb = b.split('.').map(Number);
      for (let i = 0; i < 4; i++) { if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0); }
      return 0;
    });
    return vs.length ? vs[vs.length - 1] : null;
  } catch (e) { return null; }
}

// ---------------- IPC ----------------
function dragIcon(thumb) {
  let img = null;
  if (thumb && fs.existsSync(thumb)) {
    try {
      img = nativeImage.createFromPath(thumb);
      if (!img.isEmpty()) img = img.resize({ width: 96 });
    } catch (e) { img = null; }
  }
  if (!img || img.isEmpty()) img = nativeImage.createFromPath(DRAG_ICON);
  return img;
}

/** 렌더러가 dragstart 에서 부른다 → OS 기본 파일 드래그 시작 */
ipcMain.on('start-drag', function (e, args) {
  const files = ((args && args.files) || []).filter(function (p) {
    try { return fs.statSync(p).isFile(); } catch (x) { return false; }
  });
  if (!files.length) return;
  const item = { file: files[0], icon: dragIcon(args.thumb) };
  if (files.length > 1) item.files = files;
  try { e.sender.startDrag(item); } catch (err) { console.error('startDrag 실패', err); }
});

ipcMain.handle('pick-folder', async function (e, args) {
  const r = await dialog.showOpenDialog(win, {
    title: (args && args.title) || '폴더 선택',
    defaultPath: (args && args.defaultPath) || undefined,
    properties: ['openDirectory', 'createDirectory']
  });
  return (r.canceled || !r.filePaths.length) ? null : r.filePaths[0];
});

ipcMain.handle('open-external', function (e, url) {
  if (/^(https?|mailto):/i.test(String(url))) return shell.openExternal(url).then(function () { return true; });
  return false;
});

ipcMain.handle('open-path', function (e, p) {
  return shell.openPath(String(p)).then(function (err) { return !err; });
});

ipcMain.handle('show-in-folder', function (e, p) {
  shell.showItemInFolder(String(p));
  return true;
});

/**
 * 파일을 클립보드에 "파일"로 복사 (탐색기에서 Ctrl+C 한 것과 같은 형태).
 * 윈도우는 PowerShell Set-Clipboard 가 CF_HDROP 형식으로 넣어준다.
 */
ipcMain.handle('copy-files', function (e, files) {
  files = (files || []).filter(function (p) { try { return fs.statSync(p).isFile(); } catch (x) { return false; } });
  if (!files.length) return Promise.resolve(false);
  if (process.platform !== 'win32') return Promise.resolve(false);
  const list = files.map(function (p) { return "'" + p.replace(/'/g, "''") + "'"; }).join(',');
  return new Promise(function (resolve) {
    execFile('powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', 'Set-Clipboard -LiteralPath ' + list],
      { windowsHide: true, timeout: 10000 },
      function (err) { resolve(!err); });
  });
});

ipcMain.handle('set-on-top', function (e, on) {
  if (!win) return false;
  win.setAlwaysOnTop(!!on, 'floating');
  writeState();
  return win.isAlwaysOnTop();
});

ipcMain.handle('get-on-top', function () { return !!(win && win.isAlwaysOnTop()); });

ipcMain.handle('capcut-info', function () {
  const exe = findCapCut();
  return { path: exe, version: capcutVersion(exe) };
});

ipcMain.handle('launch-capcut', function () {
  const exe = findCapCut();
  if (!exe) return false;
  try {
    if (/\.app$/.test(exe)) spawn('open', [exe], { detached: true, stdio: 'ignore' }).unref();
    else spawn(exe, [], { detached: true, stdio: 'ignore', cwd: path.dirname(exe) }).unref();
    return true;
  } catch (e) { return false; }
});

/** 사용설명서 열기 (설치 폴더 · 압축 푼 폴더 · 개발 폴더 순서로 찾는다) */
ipcMain.handle('open-guide', function () {
  const cands = [
    path.join(path.dirname(process.execPath), '사용설명서.html'),
    path.join(ROOT, '사용설명서.html')
  ];
  for (let i = 0; i < cands.length; i++) {
    if (fs.existsSync(cands[i])) return shell.openPath(cands[i]).then(function (err) { return !err; });
  }
  return false;
});

ipcMain.handle('app-info', function () {
  return {
    version: app.getVersion(),
    electron: process.versions.electron,
    userData: app.getPath('userData'),
    platform: process.platform
  };
});

// ---------------- 시작 ----------------
// 창 위치 · 최근 검색어 등은 %APPDATA%\456tv 에 둔다 (앱 이름이 바뀌어도 이어서 쓰도록 고정)
// 개발용: 쓰고 있는 456tv 를 끄지 않고 시험판을 따로 띄울 때는 456tv-dev 로 분리
app.setPath('userData', path.join(app.getPath('appData'), process.env.TV456_DEV_PROFILE ? '456tv-dev' : '456tv'));

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', function () {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });
  app.whenReady().then(createWindow);
  app.on('window-all-closed', function () { app.quit(); });
}
