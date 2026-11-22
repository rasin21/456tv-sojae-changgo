/*
 * 456tv - 단축키 (TV456.shortcuts)
 *
 * 이 앱은 캡컷과 따로 떠 있는 창이라 캡컷 단축키와 겹치지 않는다.
 * 방향키 · Enter · Space 를 모두 그대로 쓴다.
 */
(function (global) {
  'use strict';

  var HELP = [
    { key: '클릭',        what: '고르기 + 미리 받아두기 (효과음은 바로 듣기)' },
    { key: '끌어놓기',    what: '카드를 캡컷 타임라인 · 미디어 패널에 놓으면 들어갑니다' },
    { key: 'Ctrl+클릭',   what: '여러 개 고르기 → 고른 것 중 하나를 끌면 한꺼번에 들어갑니다' },
    { key: '← ↑ → ↓ / Tab', what: '결과 이동 (Shift+Tab 이전)' },
    { key: 'Space',       what: '미리보기 / 미리듣기' },
    { key: 'Enter',       what: '받아두기 (끌어놓을 준비)' },
    { key: '더블클릭',     what: '기본 프로그램으로 크게 열어 보기' },
    { key: 'Ctrl+C',      what: '파일 복사 (탐색기에 붙여넣기)' },
    { key: 'Ctrl+E',      what: '탐색기에서 파일 위치 열기' }
  ];

  function apply() {
    return { ok: true, registered: 0, message: '독립 창이라 캡컷 단축키와 겹치지 않습니다' };
  }

  global.TV456.shortcuts = {
    apply: apply,
    status: apply,
    HELP: HELP
  };

})(window);
