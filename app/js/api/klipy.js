/*
 * 소스 검색 모듈 - KLIPY (GIF · 스티커)
 * 문서: https://docs.klipy.com
 *   GIF    GET https://api.klipy.com/api/v1/{app_key}/gifs/search
 *   스티커 GET https://api.klipy.com/api/v1/{app_key}/stickers/search
 *   파라미터 q, page, per_page, customer_id, locale, content_filter(off/low/medium/high), format_filter
 *   응답   { result, data: { data: [...], current_page, per_page, has_next } }
 *          항목의 file = { hd|md|sm|xs: { gif|webp|mp4|jpg|webm: { url, width, height, size } } }
 *   한도   테스트 키 시간당 100회 (정식 키는 무제한, 무료)
 *
 * GIPHY 결과와는 같은 그리드에 섞지 않는다 (GIPHY 약관). 탭 안에서 소스를 바꿔 본다.
 */
(function (global) {
  'use strict';

  var SS = global.Sources = global.Sources || { adapters: {} };

  var BASE = 'https://api.klipy.com/api/v1/';
  var TTL = 6 * 60 * 60 * 1000;

  // GIPHY 등급 → KLIPY 안전 필터
  var FILTER = { g: 'high', pg: 'medium', 'pg-13': 'low', r: 'off' };

  function explain(res) {
    var msg = res.json && (res.json.message || (res.json.errors && JSON.stringify(res.json.errors)));
    if (res.status === 401 || res.status === 403 || res.status === 404) return 'KLIPY API 키가 맞지 않습니다. 설정 탭에서 확인해 주세요.';
    if (res.status === 429) return 'KLIPY 요청 한도를 넘었습니다 (테스트 키는 시간당 100회). 잠시 뒤 다시 시도해 주세요.';
    if (res.status >= 500) return 'KLIPY 서버 오류입니다 (' + res.status + '). 잠시 뒤 다시 시도해 주세요.';
    return 'KLIPY 요청이 실패했습니다 (HTTP ' + res.status + (msg ? ' · ' + msg : '') + ')';
  }

  /** 사용자마다 고정된 익명 ID (KLIPY 가 추천 품질용으로 권장) */
  function customerId() {
    var k = 'tv456.klipy.customer';
    var v = null;
    try { v = localStorage.getItem(k); } catch (e) {}
    if (!v) {
      v = 'tv456-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
      try { localStorage.setItem(k, v); } catch (e) {}
    }
    return v;
  }

  function endpoint(kind, key) {
    return BASE + encodeURIComponent(key) + (kind === 'sticker' ? '/stickers/search' : '/gifs/search');
  }

  /**
   * kind: 'gif' | 'sticker'
   * p: { query, page, limit, rating }
   */
  function search(kind, p) {
    var isSticker = (kind === 'sticker');
    var page = p.page || 1;
    var params = TV456.net.qs({
      q: p.query,
      page: page,
      per_page: Math.min(50, p.limit || 30),
      customer_id: customerId(),
      locale: 'kr',
      content_filter: FILTER[p.rating || 'g'] || 'high'
    });
    var ck = 'klipy:' + kind + ':' + params.replace(/customer_id=[^&]*&?/, '');
    var cached = TV456.cache.get(ck, TTL);
    if (cached) return Promise.resolve(cached);

    return TV456.net.getJson(endpoint(kind, TV456.settings.key('klipy')) + '?' + params).then(function (res) {
      if (res.status < 200 || res.status >= 300 || (res.json && res.json.result === false)) throw new Error(explain(res));
      var d = (res.json && res.json.data) || {};
      var list = Array.isArray(d) ? d : (d.data || []);
      var out = {
        items: list.filter(function (g) { return g && g.type !== 'ad'; })
                   .map(function (g) { return normalize(g, isSticker); })
                   .filter(function (x) { return !!x; }),
        total: 0,
        hasMore: !!d.has_next,
        nextPage: (d.current_page || page) + 1
      };
      TV456.cache.set(ck, out);
      return out;
    });
  }

  /** 크기 순서대로 뒤져서 원하는 형식의 첫 파일 */
  function find(file, sizes, fmts) {
    for (var i = 0; i < sizes.length; i++) {
      var s = file[sizes[i]];
      if (!s) continue;
      for (var j = 0; j < fmts.length; j++) {
        var f = s[fmts[j]];
        if (f && f.url) return { url: f.url, width: f.width || 0, height: f.height || 0, ext: fmts[j], size: f.size };
      }
    }
    return null;
  }

  function normalize(g, isSticker) {
    var file = g.file || {};
    var preview = find(file, ['sm', 'xs', 'md', 'hd'], ['webp', 'gif', 'jpg']);
    if (!preview) return null;

    // 받을 파일
    //  - GIF   : mp4 가 캡컷에서 훨씬 가볍다
    //  - 스티커: 투명 배경이 필요하므로 GIF
    var dl = isSticker
      ? find(file, ['hd', 'md'], ['gif', 'webp'])
      : (find(file, ['hd', 'md'], ['mp4']) || find(file, ['hd', 'md'], ['gif']));
    if (!dl) return null;
    var big = find(file, ['hd', 'md'], ['gif', 'mp4', 'webp']) || dl;

    return {
      source: 'klipy',
      sourceName: 'KLIPY',
      type: isSticker ? 'sticker' : 'gif',
      tile: isSticker ? 'sq' : 'wide',
      fit: isSticker ? 'contain' : 'cover',
      alpha: isSticker,
      id: g.slug || g.id,
      title: g.title || (isSticker ? '스티커' : 'GIF'),
      pageUrl: 'https://klipy.com/' + (isSticker ? 'stickers/' : 'gifs/') + (g.slug || g.id),
      author: { name: g.title || '', url: 'https://klipy.com' },
      width: big.width,
      height: big.height,
      badge: dl.ext.toUpperCase(),
      thumb: preview.url,
      animated: true,
      files: [dl],
      ext: dl.ext
    };
  }

  function pickFile(item) { return (item.files || [])[0]; }

  SS.adapters.klipy = {
    id: 'klipy',
    name: 'KLIPY',
    url: 'https://klipy.com',
    search: search,
    pickFile: pickFile,

    keyDef: {
      id: 'klipy',
      label: 'KLIPY',
      desc: 'GIF · 스티커',
      issueUrl: 'https://klipy.com/developers',
      test: function (key) {
        return TV456.net.getJson(endpoint('gif', key) + '?' + TV456.net.qs({ q: 'hi', per_page: 1, customer_id: customerId() }))
          .then(function (res) {
            if (res.status >= 200 && res.status < 300 && !(res.json && res.json.result === false)) return { ok: true, message: '연결 성공' };
            return { ok: false, message: '실패: ' + explain(res) };
          });
      }
    }
  };

})(window);
