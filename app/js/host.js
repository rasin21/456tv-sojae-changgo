/*
 * 456tv - 앱 다리 (TV456.host)
 *
 * 캡컷에는 외부 프로그램용 통로(API)가 없으므로, 이 앱은 Electron 메인 프로세스와만 이야기한다.
 *   - 브라우저 열기, 폴더 열기, 폴더 선택 창
 *   - OS 기본 파일 드래그 시작 (캡컷으로 끌어놓기)
 *   - 파일을 클립보드에 복사
 *   - 창을 항상 위에 두기, 캡컷 실행
 */
(function (global) {
  'use strict';

  var ipc = require('electron').ipcRenderer;

  global.TV456.host = {
    ipc: ipc,

    openUrl: function (url) { return ipc.invoke('open-external', url); },
    openPath: function (p) { return ipc.invoke('open-path', p); },
    showInFolder: function (p) { return ipc.invoke('show-in-folder', p); },
    pickFolder: function (title, defaultPath) {
      return ipc.invoke('pick-folder', { title: title, defaultPath: defaultPath });
    },

    /** dragstart 안에서 불러야 한다 (e.preventDefault() 다음에) */
    startDrag: function (files, thumb) {
      ipc.send('start-drag', { files: files, thumb: thumb || null });
    },

    copyFiles: function (files) { return ipc.invoke('copy-files', files); },

    setOnTop: function (on) { return ipc.invoke('set-on-top', !!on); },
    getOnTop: function () { return ipc.invoke('get-on-top'); },

    capcutInfo: function () { return ipc.invoke('capcut-info'); },
    launchCapCut: function () { return ipc.invoke('launch-capcut'); },
    appInfo: function () { return ipc.invoke('app-info'); },
    openGuide: function () { return ipc.invoke('open-guide'); },

    // 창 다시 활성화 (독립 창이라 할 일이 없다)
    activatePanel: function () { return true; }
  };

})(window);
