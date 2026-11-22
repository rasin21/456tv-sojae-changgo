/*
 * 소스 검색 모듈 - Coverr (영상)
 * 문서: https://api.coverr.co/docs/
 *   검색   GET https://api.coverr.co/videos?query=&page=&page_size=&urls=true
 *   인증   api_key 쿼리 파라미터 (또는 Authorization: Bearer)
 *   응답   { page(0부터), pages, page_size, total, hits: [...] }
 *   한도   새로 만든 앱(Demo)은 시간당 50회 — 그래서 결과를 6시간 캐시한다
 *   라이선스  무료, 상업 이용 가능, 출처 표기 필요 없음 (https://coverr.co/license)
 */
(function (global) {
  'use strict';

  var SS = global.Sources = global.Sources || { adapters: {} };

  var URL_VIDEOS = 'https://api.coverr.co/videos';
  var TTL = 6 * 60 * 60 * 1000;

  function explain(res) {
    if (res.status === 401 || res.status === 403) return 'Coverr API 키가 맞지 않습니다. 설정 탭에서 확인해 주세요.';
    if (res.status === 429) return 'Coverr 요청 한도를 넘었습니다 (새 키는 시간당 50회). 잠시 뒤 다시 시도해 주세요.';
    if (res.status >= 500) return 'Coverr 서버 오류입니다 (' + res.status + '). 잠시 뒤 다시 시도해 주세요.';
    return 'Coverr 요청이 실패했습니다 (HTTP ' + res.status + ')';
  }

  /** Coverr 는 방향 검색이 없어서 받아온 결과에서 거른다 */
  function matchOrientation(v, o) {
    if (!o) return true;
    var ar = String(v.aspect_ratio || '');
    if (o === 'square') return ar === '1:1';
    if (o === 'portrait') return !!v.is_vertical;
    if (o === 'landscape') return !v.is_vertical && ar !== '1:1';
    return true;
  }

  function search(kind, p) {
    if (kind !== 'video') return Promise.resolve({ items: [], total: 0, hasMore: false });

    var params = TV456.net.qs({
      query: p.query,
      page: Math.max(0, (p.page || 1) - 1),
      page_size: p.perPage || 24,
      urls: 'true'
    });
    var ck = 'coverr:video:' + params;
    var hit = TV456.cache.get(ck, TTL);

    var got = hit ? Promise.resolve(hit) : TV456.net.getJson(URL_VIDEOS + '?' + params + '&api_key=' +
        encodeURIComponent(TV456.settings.key('coverr'))).then(function (res) {
      if (res.status < 200 || res.status >= 300) throw new Error(explain(res));
      var d = res.json || {};
      var out = {
        hits: d.hits || [],
        total: d.total || 0,
        hasMore: (d.page || 0) + 1 < (d.pages || 0)
      };
      TV456.cache.set(ck, out);
      return out;
    });

    return got.then(function (d) {
      return {
        items: d.hits.filter(function (v) { return matchOrientation(v, p.orientation); })
                     .map(normalize)
                     .filter(function (x) { return !!x; }),
        total: d.total,
        hasMore: d.hasMore
      };
    });
  }

  function normalize(v) {
    var u = v.urls || {};
    var url = u.mp4_download || u.mp4;
    if (!url) return null;
    var files = [{ label: '원본', url: url, width: v.max_width || 0, height: v.max_height || 0, ext: 'mp4' }];
    if (u.mp4 && u.mp4 !== url) files.push({ label: '원본(예비)', url: u.mp4, width: v.max_width || 0, height: v.max_height || 0, ext: 'mp4' });
    return {
      source: 'coverr',
      sourceName: 'Coverr',
      type: 'video',
      id: v.id,
      title: v.title || ('Coverr ' + v.id),
      pageUrl: 'https://coverr.co/videos/' + (v.slug || v.id),
      author: { name: v.title || '', url: '' },
      width: v.max_width || 0,
      height: v.max_height || 0,
      duration: v.duration || 0,
      thumb: v.thumbnail || v.poster,
      previewVideo: u.mp4_preview || u.mp4 || null,
      files: files,
      ext: 'mp4'
    };
  }

  // Coverr 는 파일이 하나(최대 화질)뿐이다
  function pickFile(item) { return (item.files || [])[0]; }

  SS.adapters.coverr = {
    id: 'coverr',
    name: 'Coverr',
    url: 'https://coverr.co',
    kinds: ['video'],
    supports: { orientation: { video: true }, size: false, color: false, fps: false },
    search: search,
    pickFile: pickFile,

    keyDef: {
      id: 'coverr',
      label: 'Coverr',
      desc: '영상',
      issueUrl: 'https://coverr.co/developers',
      test: function (key) {
        return TV456.net.getJson(URL_VIDEOS + '?' + TV456.net.qs({ query: 'sea', page_size: 1, api_key: key }))
          .then(function (res) {
            if (res.status >= 200 && res.status < 300) return { ok: true, message: '연결 성공' };
            return { ok: false, message: '실패: ' + explain(res) };
          });
      }
    }
  };

})(window);
