/*
 * 456tv - 오디오 레벨 맞추기 (TV456.audioLevel)
 *
 * 받아온 효과음 파일을 열어 가장 큰 소리(피크)가 몇 dB인지 재고,
 * 목표치(-15dB 기본)에 맞추려면 클립 볼륨을 얼마나 올리거나 내려야 하는지 계산한다.
 *
 * 캡컷은 밖에서 클립 볼륨을 바꿀 수 없으므로
 * 계산한 만큼 소리 자체를 키우거나 줄인 WAV 사본을 만든다 (normalizeToFile).
 */
(function (global) {
  'use strict';

  var fs = (typeof require === 'function') ? require('fs') : null;
  var pathMod = (typeof require === 'function') ? require('path') : null;

  var ctx = null;
  var cache = {};              // 파일경로 → 피크 dB (같은 파일을 두 번 재지 않게)
  var MAX_SECONDS = 120;       // 너무 긴 파일은 앞부분만 본다

  function audioCtx() {
    if (ctx) return ctx;
    var C = global.AudioContext || global.webkitAudioContext;
    if (!C) return null;
    ctx = new C();
    return ctx;
  }

  function toArrayBuffer(buf) {
    return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  }

  /** 파일의 피크를 dBFS 로 잰다 → Promise<number> (소리가 없으면 -Infinity) */
  function peakDb(path) {
    if (cache[path] !== undefined) return Promise.resolve(cache[path]);

    return new Promise(function (resolve, reject) {
      if (!fs) { reject(new Error('Node.js 를 쓸 수 없습니다.')); return; }
      var C = audioCtx();
      if (!C) { reject(new Error('이 환경에서는 소리를 분석할 수 없습니다.')); return; }

      var raw;
      try { raw = toArrayBuffer(fs.readFileSync(path)); }
      catch (e) { reject(new Error('파일을 읽지 못했습니다: ' + e.message)); return; }

      var done = false;
      var timer = setTimeout(function () {
        if (!done) { done = true; reject(new Error('소리 분석이 너무 오래 걸립니다.')); }
      }, 20000);

      C.decodeAudioData(raw, function (buf) {
        if (done) return;
        done = true;
        clearTimeout(timer);

        var limit = Math.min(buf.length, Math.floor(buf.sampleRate * MAX_SECONDS));
        var peak = 0;

        for (var ch = 0; ch < buf.numberOfChannels; ch++) {
          var data = buf.getChannelData(ch);
          for (var i = 0; i < limit; i++) {
            var v = data[i];
            if (v < 0) v = -v;
            if (v > peak) peak = v;
          }
        }

        var db = (peak > 0) ? (20 * Math.log(peak) * Math.LOG10E) : -Infinity;
        cache[path] = db;
        resolve(db);

      }, function () {
        if (done) return;
        done = true;
        clearTimeout(timer);
        reject(new Error('소리 형식을 읽지 못했습니다.'));
      });
    });
  }

  /**
   * 목표 dB 에 맞추기 위해 클립 볼륨을 몇 dB 로 둘지 계산한다.
   * → Promise<{ gainDb, peakDb }>
   *   gainDb : 클립 볼륨에 넣을 값 (+올리기 / -내리기)
   */
  function gainFor(path, targetDb) {
    var target = (targetDb === undefined || targetDb === null) ? -15 : targetDb;

    return peakDb(path).then(function (peak) {
      if (!isFinite(peak)) return { gainDb: 0, peakDb: peak, silent: true };

      var gain = target - peak;

      // 조용한 소리를 너무 크게 키우면 잡음까지 커진다. 올리는 건 +30dB 까지만.
      if (gain > 30) gain = 30;
      if (gain < -60) gain = -60;

      return { gainDb: Math.round(gain * 10) / 10, peakDb: Math.round(peak * 10) / 10, silent: false };
    });
  }

  /** 파일 전체를 디코딩 → AudioBuffer */
  function decodeFile(path) {
    return new Promise(function (resolve, reject) {
      var C = audioCtx();
      if (!C) { reject(new Error('이 환경에서는 소리를 분석할 수 없습니다.')); return; }
      var raw;
      try { raw = toArrayBuffer(fs.readFileSync(path)); }
      catch (e) { reject(new Error('파일을 읽지 못했습니다: ' + e.message)); return; }
      C.decodeAudioData(raw, resolve, function () { reject(new Error('소리 형식을 읽지 못했습니다.')); });
    });
  }

  /** AudioBuffer × 배율 → 16비트 PCM WAV 버퍼 */
  function encodeWav(buf, mul) {
    var ch = buf.numberOfChannels, len = buf.length, rate = buf.sampleRate;
    var dataLen = len * ch * 2;
    var out = Buffer.alloc(44 + dataLen);
    out.write('RIFF', 0); out.writeUInt32LE(36 + dataLen, 4); out.write('WAVE', 8);
    out.write('fmt ', 12); out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20);
    out.writeUInt16LE(ch, 22); out.writeUInt32LE(rate, 24); out.writeUInt32LE(rate * ch * 2, 28);
    out.writeUInt16LE(ch * 2, 32); out.writeUInt16LE(16, 34);
    out.write('data', 36); out.writeUInt32LE(dataLen, 40);
    var chans = [];
    for (var c = 0; c < ch; c++) chans.push(buf.getChannelData(c));
    var o = 44;
    for (var i = 0; i < len; i++) {
      for (c = 0; c < ch; c++) {
        var v = chans[c][i] * mul;
        if (v > 1) v = 1; else if (v < -1) v = -1;       // 목표가 0dB 이하라 거의 없지만 혹시 모를 넘침 방지
        out.writeInt16LE(v < 0 ? Math.round(v * 32768) : Math.round(v * 32767), o);
        o += 2;
      }
    }
    return out;
  }

  /**
   * 목표 피크 레벨로 맞춘 WAV 사본을 만든다. 원본은 건드리지 않는다.
   *   저장 위치: 원본 폴더 / 레벨맞춤 / 원본이름_-15dB.wav
   * → Promise<{ path, gainDb, peakDb, targetDb, kept, silent }>
   *   kept   : 이미 목표치(±0.3dB)라 원본을 그대로 쓴다
   */
  function normalizeToFile(src, targetDb) {
    var target = (targetDb === undefined || targetDb === null) ? -15 : targetDb;
    return gainFor(src, target).then(function (g) {
      var info = { path: src, gainDb: g.gainDb, peakDb: g.peakDb, targetDb: target, kept: false, silent: !!g.silent };
      if (g.silent) return info;
      if (Math.abs(g.gainDb) < 0.3) { info.kept = true; return info; }

      var dir = pathMod.join(pathMod.dirname(src), '레벨맞춤');
      var base = pathMod.basename(src, pathMod.extname(src));
      var dest = pathMod.join(dir, base + '_' + (target > 0 ? '+' : '') + target + 'dB.wav');
      info.path = dest;
      try { if (fs.statSync(dest).size > 44) return info; } catch (e) {}   // 이미 만들어 둠

      return decodeFile(src).then(function (buf) {
        var wav = encodeWav(buf, Math.pow(10, g.gainDb / 20));
        fs.mkdirSync(dir, { recursive: true });
        var tmp = dest + '.part';
        fs.writeFileSync(tmp, wav);
        fs.renameSync(tmp, dest);
        return info;
      });
    });
  }

  global.TV456.audioLevel = {
    peakDb: peakDb,
    gainFor: gainFor,
    normalizeToFile: normalizeToFile
  };

})(window);
