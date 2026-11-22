/*
 * 456tv - 시작 정보
 * 버전 · 운영체제 정보를 TvBoot 에 담아 둔다.
 */
(function (global) {
  'use strict';
  var pkg = {};
  try { pkg = require('../package.json'); } catch (e) {
    try { pkg = require(require('path').join(__dirname, '..', 'package.json')); } catch (e2) {}
  }
  var isWin = /^win/i.test(require('os').platform());

  global.TvBoot = {
    meta: { id: '456tv-capcut', name: '456tv 소재창고', version: pkg.version || '1.0.0' },
    isWin: isWin,
    host: 'capcut'
  };
})(window);
