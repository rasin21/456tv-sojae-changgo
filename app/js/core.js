/*
 * 456tv - 전역 객체
 * 모든 파일이 이 TV456 안에 자기 기능을 붙인다.
 * 버전은 package.json 한 곳에서만 관리한다 (boot.js 가 읽어서 TvBoot.meta 로 넘겨준다).
 */
window.TV456 = window.TV456 || {
  version: (window.TvBoot && window.TvBoot.meta && window.TvBoot.meta.version) || '0.0.0',
  name: '456tv 소재창고',
  keys: [],                          // 설정 탭에 표시할 API 키 정의
  tabs: []                           // 탭 정의
};
