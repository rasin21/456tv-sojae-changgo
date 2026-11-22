/*
 * 소스 검색 모듈 - Openverse (이미지)
 * 문서: https://api.openverse.org/v1/
 *   검색   GET https://api.openverse.org/v1/images/?q=&license=cc0&page=&page_size=
 *   인증   필요 없음 (익명 요청은 한 번에 20개, 앞쪽 240개까지만 볼 수 있다)
 *   출처   Flickr · 위키미디어 · 박물관 등 공개 소장품을 한데 모은 검색
 *
 * 출처 표기 없이 쓸 수 있도록 CC0 만 검색한다 (끌 수 없음).
 * 퍼블릭 도메인 마크(PDM)는 "저작권이 없어 보인다" 는 표시일 뿐 법적 효력이 없어서 뺐다.
 * 효과음은 넣지 않았다 — Openverse 오디오는 대부분 Freesound(이미 효과음 탭에 있음)이고,
 * 나머지는 위키미디어의 단어 발음 녹음이라 효과음으로 쓸 게 거의 없다.
 */
(function (global) {
  'use strict';

  var SS = global.Sources = global.Sources || { adapters: {} };

  var URL_IMAGES = 'https://api.openverse.org/v1/images/';
  var TTL = 24 * 60 * 60 * 1000;
  var PAGE_SIZE = 20;

  var ASPECT = { landscape: 'wide', portrait: 'tall', square: 'square' };

  function explain(res) {
    var d = res.json && res.json.detail;
    if (res.status === 429) return 'Openverse 요청이 너무 많습니다. 1분쯤 뒤에 다시 시도해 주세요.';
    if (res.status === 400) return 'Openverse 가 요청을 거절했습니다' + (d ? ' (' + d + ')' : '') + '. 앞쪽 240개까지만 볼 수 있어요.';
    if (res.status >= 500) return 'Openverse 서버 오류입니다 (' + res.status + '). 잠시 뒤 다시 시도해 주세요.';
    return 'Openverse 요청이 실패했습니다 (HTTP ' + res.status + ')';
  }

  function search(kind, p) {
    if (kind !== 'image') return Promise.resolve({ items: [], total: 0, hasMore: false });

    var url = URL_IMAGES + '?' + TV456.net.qs({
      q: p.query,
      license: 'cc0',
      page: p.page || 1,
      page_size: PAGE_SIZE,
      aspect_ratio: ASPECT[p.orientation] || '',
      size: p.size || '',
      mature: 'false'
    });
    var hit = TV456.cache.get('openverse:' + url, TTL);
    if (hit) return Promise.resolve(hit);

    return TV456.net.getJson(url).then(function (res) {
      if (res.status < 200 || res.status >= 300) throw new Error(explain(res));
      var d = res.json || {};
      var out = {
        items: (d.results || []).map(normalize).filter(function (x) { return !!x; }),
        total: d.result_count || 0,
        hasMore: (d.page || 1) < (d.page_count || 0)
      };
      TV456.cache.set('openverse:' + url, out);
      return out;
    });
  }

  function normalize(r) {
    if (!r.url) return null;
    var ext = r.filetype || (TV456.download ? TV456.download.extFromUrl(r.url, 'jpg') : 'jpg');
    if (ext === 'jpeg') ext = 'jpg';
    if (!/^(jpg|png|gif|webp)$/i.test(ext)) return null;     // 캡컷이 못 넣는 SVG · TIFF 등은 뺀다
    if (r.license !== 'cc0') return null;                   // 서버 필터가 새더라도 한 번 더 거른다
    var lic = 'CC0';
    return {
      source: 'openverse',
      sourceName: 'Openverse',
      type: 'image',
      id: r.id,
      title: r.title || 'Openverse',
      pageUrl: r.foreign_landing_url || r.detail_url,
      author: { name: r.creator || r.source || '', url: r.creator_url || '' },
      sub: lic + ' · ' + (r.source || r.provider || ''),
      width: r.width || 0,
      height: r.height || 0,
      badge: lic,
      thumb: r.thumbnail || r.url,
      files: [{ label: '원본', url: r.url, width: r.width, height: r.height, ext: ext }],
      ext: ext
    };
  }

  function pickFile(item) { return (item.files || [])[0]; }

  SS.adapters.openverse = {
    id: 'openverse',
    name: 'Openverse',
    url: 'https://openverse.org',
    kinds: ['image'],
    noKey: true,
    supports: { orientation: { image: true, square: true }, size: true, color: false, fps: false },
    search: search,
    pickFile: pickFile
  };

})(window);
