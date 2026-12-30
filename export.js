/* 匯出：可編輯 PPT（原生文字框、形狀、圖片＋動畫）與 MP4 影片 */
'use strict';
const PPTFONT = 'Microsoft JhengHei';
const inch = v => v / 144, hex = c => c.replace('#', '').toUpperCase();
const yieldUI = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = () => r(); c.port2.postMessage(0); });
const pngCache = new Map();
function pngOf(key){
  if (pngCache.has(key)) return pngCache.get(key);
  const i = IMG[key], [w, h] = imgSize(i), s = Math.min(1, 700 / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.round(w * s); c.height = Math.round(h * s);
  c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); const u = c.toDataURL('image/png'); pngCache.set(key, u); return u;
}
/* 動作示範在 PPT 裡是會動的 GIF（PowerPoint、Keynote、Google 簡報都會播）。邊緣先混上底色，看起來才不會有鋸齒 */
const underOf = (slide, e) => [...slide._els].slice(0, slide._els.indexOf(e)).reverse().find(b => b.type === 'rect' && b.fill && b.x <= e.x + e.w / 2 && b.x + b.w >= e.x + e.w / 2 && b.y <= e.y + e.h / 2 && b.y + b.h >= e.y + e.h / 2)?.fill || '@bg';
const gifCache = new Map();
function gifOf(e, bg){
  const id = e.frames.join() + bg + e.beat; if (gifCache.has(id)) return gifCache.get(id);
  const [w0, h0] = imgSize(IMG[e.frames[0]]), H = 520, W = Math.round(w0 * H / h0), n = [1, 3, 5].map(i => parseInt(bg.slice(i, i + 2), 16));
  const F = e.frames.map(k => { const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d', { willReadFrequently:true }); x.imageSmoothingQuality = 'high'; x.drawImage(IMG[k], 0, 0, W, H); const d = x.getImageData(0, 0, W, H).data; for (let i = 0; i < d.length; i += 4) { const a = d[i + 3] / 255; for (let j = 0; j < 3; j++) d[i + j] = d[i + j] * a + n[j] * (1 - a); } return d; });
  /* 中位切割取 255 色，第 0 色留給透明 */
  const hist = new Map(); for (const d of F) for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 20) { const k = d[i] >> 2 << 12 | d[i + 1] >> 2 << 6 | d[i + 2] >> 2; hist.set(k, (hist.get(k) || 0) + 1); }
  const pts = [...hist].map(([k, c]) => [k >> 12, k >> 6 & 63, k & 63, c, k]), boxOf = p => { let ax = 0, sp = -1; for (let j = 0; j < 3; j++) { let a = 64, b = 0; for (const v of p) { if (v[j] < a) a = v[j]; if (v[j] > b) b = v[j]; } if (b - a > sp) { sp = b - a; ax = j; } } return { p, ax, sc:sp * Math.sqrt(p.reduce((s, v) => s + v[3], 0)) }; };
  let B = [boxOf(pts)]; while (B.length < 255) { let m = 0; B.forEach((b, i) => { if (b.p.length > 1 && (B[m].p.length < 2 || b.sc > B[m].sc)) m = i; }); const b = B[m]; if (b.p.length < 2) break; b.p.sort((u, v) => u[b.ax] - v[b.ax]); const half = b.p.reduce((s, v) => s + v[3], 0) / 2; let s = 0, i = 0; while (i < b.p.length - 2 && (s += b.p[i][3]) < half) i++; B.splice(m, 1, boxOf(b.p.slice(0, i + 1)), boxOf(b.p.slice(i + 1))); }
  const pal = new Uint8Array(768), map = new Map(); B.forEach((b, i) => { const t = b.p.reduce((s, v) => s + v[3], 0); for (let j = 0; j < 3; j++) pal[(i + 1) * 3 + j] = Math.round(b.p.reduce((s, v) => s + v[j] * v[3], 0) / t * 255 / 63); });
  for (const v of pts) { let m = 0, bd = 1e9; const r = v[0] * 255 / 63, g = v[1] * 255 / 63, l = v[2] * 255 / 63; for (let i = 1; i <= B.length; i++) { const d = (pal[i * 3] - r) ** 2 + (pal[i * 3 + 1] - g) ** 2 + (pal[i * 3 + 2] - l) ** 2; if (d < bd) { bd = d; m = i; } } map.set(v[4], m); }   // 取最接近的顏色，避免雜點
  const o = [], u16 = v => o.push(v & 255, v >> 8); for (const c of 'GIF89a') o.push(c.charCodeAt(0)); u16(W); u16(H); o.push(0xF7, 0, 0, ...pal, 0x21, 0xFF, 11, ...[...'NETSCAPE2.0'].map(c => c.charCodeAt(0)), 3, 1, 0, 0, 0);
  for (const d of F) { o.push(0x21, 0xF9, 4, 2 << 2 | 1); u16(Math.round(e.beat * 100)); o.push(0, 0, 0x2C); u16(0); u16(0); u16(W); u16(H); o.push(0, 8);
    const out = []; let acc = 0, nb = 0, size = 9, next = 258, dict = new Map(); const put = c => { acc |= c << nb; nb += size; while (nb >= 8) { out.push(acc & 255); acc >>>= 8; nb -= 8; } }; put(256); let cur = -1;
    for (let i = 0; i < d.length; i += 4) { const v = d[i + 3] > 20 ? map.get(d[i] >> 2 << 12 | d[i + 1] >> 2 << 6 | d[i + 2] >> 2) : 0; if (cur < 0) { cur = v; continue; } const k = cur << 8 | v, h = dict.get(k); if (h !== undefined) { cur = h; continue; } put(cur); if (next < 4096) { dict.set(k, next++); if (next - 1 === 1 << size && size < 12) size++; } else { put(256); dict = new Map(); next = 258; size = 9; } cur = v; }
    put(cur); put(257); if (nb) out.push(acc & 255); for (let i = 0; i < out.length; i += 255) { const s = out.slice(i, i + 255); o.push(s.length, ...s); } o.push(0); }
  o.push(0x3B); let s = ''; for (let i = 0; i < o.length; i += 8192) s += String.fromCharCode(...o.slice(i, i + 8192)); const u = 'data:image/gif;base64,' + btoa(s); gifCache.set(id, u); return u;
}
function addEl(slide, e, th, S){
  const o = { x:inch(e.x), y:inch(e.y), w:inch(e.w), h:inch(e.h), objectName:e.id };
  const fill = e.fill ? { color:hex(col(e.fill, th)) } : undefined, line = e.stroke ? { color:hex(col(e.stroke, th)), width:e.sw / 2 } : undefined;
  const rad = e.r ? Math.min(e.r, e.w / 2, e.h / 2) / 144 : 0;
  if (e.type === 'text') {
    const f = fitText(e), pad = e.pad ?? (e.fill ? 24 : 0), box = !!(fill || line);
    slide.addText(String(e.text).split('\n').map((t, i, a) => ({ text:t, options:{ breakLine:i < a.length - 1 } })), { ...o, shape:box ? S.roundRect : S.rect, ...(box ? { fill, line, rectRadius:rad } : {}),
      fontFace:PPTFONT, fontSize:Math.max(8, Math.round(f.size / 2 * 10) / 10), bold:e.bold !== false, color:hex(inkOn(e, th)), align:e.align || 'center', valign:'middle', margin:[pad / 2, pad / 2, 0, 0], wrap:f.lines.length > 1, lineSpacingMultiple:f.lines.length > 1 ? 1.0 : undefined });
  } else if (e.type === 'rect' || e.type === 'bar') slide.addShape(rad ? S.roundRect : S.rect, { ...o, ...(fill ? { fill } : {}), ...(line ? { line } : {}), ...(rad ? { rectRadius:rad } : {}) });
  else if (e.type === 'img') { FT = 0; const c = contain(e); if (c) slide.addImage({ data:e.frames && e.frames.length > 1 ? gifOf(e, col(underOf(slide, e), th)) : pngOf(e.frames ? e.frames[0] : e.key), x:inch(c.x), y:inch(c.y), w:inch(c.w), h:inch(c.h), objectName:e.id, altText:e.id }); }
}
/* PowerPoint 動畫 XML */
function timingXML(list){
  let id = 3; const n = () => ++id;
  const tgt = s => `<p:tgtEl><p:spTgt spid="${s}"/></p:tgtEl>`, cond = d => `<p:stCondLst><p:cond delay="${Math.round(d * 1000)}"/></p:stCondLst>`;
  const vis = (s, v, d = 0) => `<p:set><p:cBhvr><p:cTn id="${n()}" dur="1" fill="hold">${cond(d)}</p:cTn>${tgt(s)}<p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr><p:to><p:strVal val="${v}"/></p:to></p:set>`;
  const mv = (s, attr, a, b, d) => `<p:anim calcmode="lin" valueType="num"><p:cBhvr additive="base"><p:cTn id="${n()}" dur="${d}" fill="hold"/>${tgt(s)}<p:attrNameLst><p:attrName>${attr}</p:attrName></p:attrNameLst></p:cBhvr><p:tavLst><p:tav tm="0"><p:val>${a}</p:val></p:tav><p:tav tm="100000"><p:val>${b}</p:val></p:tav></p:tavLst></p:anim>`;
  const st = v => `<p:strVal val="${v}"/>`, fl = v => `<p:fltVal val="${v}"/>`;
  const eff = (s, tr, f, d) => `<p:animEffect transition="${tr}" filter="${f}"><p:cBhvr><p:cTn id="${n()}" dur="${d}"/>${tgt(s)}</p:cBhvr></p:animEffect>`;
  const wrap = (cls, pid, sub, delay, inner) => `<p:par><p:cTn id="${n()}" presetID="${pid}" presetClass="${cls}" presetSubtype="${sub}" fill="hold" nodeType="withEffect">${cond(delay)}<p:childTnLst>${inner}</p:childTnLst></p:cTn></p:par>`;
  const parts = list.map(({ spid:s, e, bar }) => {
    if (bar) return wrap('exit', 22, 2, 0, eff(s, 'out', 'wipe(right)', Math.round(bar * 1000)) + vis(s, 'hidden', bar - .001));
    const d = e.from || 0; let r;
    if (e.to != null) r = wrap('entr', 1, 0, d, vis(s, 'visible')) + wrap('exit', 1, 0, e.to, vis(s, 'hidden'));
    else if (e.anim === 'pop') r = wrap('entr', 53, 16, d, vis(s, 'visible') + mv(s, 'ppt_w', fl(0), st('#ppt_w'), 450) + mv(s, 'ppt_h', fl(0), st('#ppt_h'), 450) + eff(s, 'in', 'fade', 450));
    else if (['left', 'right', 'up', 'down'].includes(e.anim)) { const X = { left:'0-#ppt_w/2', right:'1+#ppt_w/2' }[e.anim] || '#ppt_x', Y = { up:'1+#ppt_h/2', down:'0-#ppt_h/2' }[e.anim] || '#ppt_y';
      r = wrap('entr', 2, { left:8, right:2, up:4, down:1 }[e.anim], d, vis(s, 'visible') + mv(s, 'ppt_x', st(X), st('#ppt_x'), 450) + mv(s, 'ppt_y', st(Y), st('#ppt_y'), 450)); }
    else r = wrap('entr', 10, 0, d, vis(s, 'visible') + eff(s, 'in', 'fade', 450));
    return r; }).join('');
  if (!parts) return '';
  return `<p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst><p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst><p:par><p:cTn id="3" fill="hold"><p:stCondLst><p:cond delay="indefinite"/><p:cond evt="onBegin" delay="0"><p:tn val="2"/></p:cond></p:stCondLst><p:childTnLst><p:par><p:cTn id="${n()}" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>${parts}</p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn></p:par></p:childTnLst></p:cTn><p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst><p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst></p:seq></p:childTnLst></p:cTn></p:par></p:tnLst></p:timing>`;
}
async function makePPTX(deck, cfg, prog){
  deck = deck.map(p => ({ ...p, els:p.els.filter(e => !e.vid) }));   // PPT 沒有配樂，不放音樂出處
  const px = new PptxGenJS(), S = px.ShapeType, th = THEMES[cfg.theme]; px.layout = 'LAYOUT_WIDE'; px.title = cfg.title; px.author = cfg.org || '雙重任務動畫教案生成器'; px.theme = { headFontFace:PPTFONT, bodyFontFace:PPTFONT };
  const meta = [];
  for (const [i, p] of deck.entries()) {
    for (const ph of p.kind === 'q' ? ['q', 'a'] : ['q']) {
      const els = p.els.filter(e => (!e.when || e.when === ph) && !(ph === 'a' && e.to != null && e.when !== 'a')), s = px.addSlide(); s.background = { color:hex(th.bg) };
      s._els = els; els.forEach(e => addEl(s, e, th, S)); delete s._els; s.addNotes(ph === 'a' ? '這一頁是答案。\n' + p.note : p.note || p.name);
      meta.push({ els, ph, q:p.kind === 'q', dur:p.kind === 'q' ? (ph === 'q' ? p.think : p.ans) : p.dur });
    }
    if (i % 10 === 9) { prog(.6 * i / deck.length, '正在排版簡報'); await yieldUI(); }
  }
  prog(.65, '正在打包簡報'); await yieldUI();
  const zip = await JSZip.loadAsync(await px.write({ outputType:'arraybuffer' }));
  for (const [i, m] of meta.entries()) {
    const f = `ppt/slides/slide${i + 1}.xml`; let x = await zip.file(f).async('string');
    const ids = {}; for (const k of x.matchAll(/<p:cNvPr id="(\d+)" name="([^"]*)"/g)) ids[k[2]] = k[1];
    const list = [];
    for (const e of m.els) { const spid = ids[e.id]; if (!spid) continue; if (e.type === 'bar') { list.push({ spid, bar:m.dur }); continue; }
      if (e.to != null) list.push({ spid, e }); else if (e.anim === 'none') continue; else if (m.ph === 'a' && e.when !== 'a') continue; else list.push({ spid, e }); }
    const tr = `<p:transition spd="med" advClick="1"${cfg.pptAuto ? ` advTm="${Math.round(m.dur * 1000)}"` : ''}>${m.ph === 'q' ? '<p:fade/>' : ''}</p:transition>`;
    zip.file(f, x.replace('</p:sld>', tr + timingXML(list) + '</p:sld>'));
    if (i % 20 === 19) { prog(.65 + .25 * i / meta.length, '正在加入動畫'); await yieldUI(); }
  }
  prog(.93, '正在存檔');
  /* 同一張圖只存一份，檔案小很多 */
  const seen = new Map(), dup = new Map();
  for (const n of Object.keys(zip.files).filter(n => /^ppt\/media\/.+\.(png|gif|jpe?g)$/.test(n))){
    const b = await zip.file(n).async('base64'); if (seen.has(b)){ dup.set(n.slice(4), seen.get(b).slice(4)); zip.remove(n); } else seen.set(b, n);
  }
  for (const n of Object.keys(zip.files).filter(n => /^ppt\/slides\/_rels\/.+\.rels$/.test(n))) zip.file(n, (await zip.file(n).async('string')).replace(/\.\.\/(media\/[^"]+)/g, (m, f) => '../' + (dup.get(f) || f)));
  return zip.generateAsync({ type:'blob', compression:'DEFLATE', mimeType:'application/vnd.openxmlformats-officedocument.presentationml.presentation' });
}

/* ---------- MP4（H.264＋AAC，可直接上傳 YouTube） ---------- */
async function makeMP4(deck, cfg, prog, ctl){
  if (!window.VideoEncoder || !window.VideoFrame) throw new Error('這個瀏覽器不能製作影片，請改用電腦版 Chrome 或 Edge');
  const H = cfg.vh, W = H * 16 / 9, FPS = 30, GOP = 90, total = deck.reduce((a, p) => a + p.dur, 0);
  let vc = null; for (const codec of ['avc1.640028', 'avc1.4d0028', 'avc1.42e028', 'avc1.42001f']) { const c = { codec, width:W, height:H, bitrate:H > 800 ? 4e6 : 2e6, framerate:FPS }; try { if ((await VideoEncoder.isConfigSupported(c)).supported) { vc = c; break; } } catch (_) {} }
  if (!vc) throw new Error('這個瀏覽器不支援 H.264 影片，請改用電腦版 Chrome 或 Edge');
  let ac = null, noAudio = false; const mus = MUSIC[cfg.music] ? cfg.music : null; if (cfg.sound || mus) { if (window.AudioEncoder) for (const sampleRate of [48000, 44100]) { const c = { codec:'mp4a.40.2', sampleRate, numberOfChannels:2, bitrate:160000 }; try { if ((await AudioEncoder.isConfigSupported(c)).supported) { ac = c; break; } } catch (_) {} } noAudio = !ac; }
  let pcm = null; if (ac) { prog(.01, '正在製作配樂和音效'); const oc = new OfflineAudioContext(2, Math.ceil(total * ac.sampleRate), ac.sampleRate); let bg = null; const v = bgmVol(cfg);
    if (mus) { const s = oc.createBufferSource(), f = oc.createGain(); bg = oc.createGain(); s.buffer = await bgmBuffer(oc, mus); s.loop = true; bg.gain.setValueAtTime(v, 0); f.gain.setValueAtTime(0, 0); f.gain.linearRampToValueAtTime(1, .8); f.gain.setValueAtTime(1, Math.max(.8, total - 2.5)); f.gain.linearRampToValueAtTime(0, total); s.connect(bg).connect(f).connect(oc.destination); s.start(); }
    let t0 = 0; for (const p of deck) { for (const [t, k] of pageSounds(p)) { if (cfg.sound) sfx(oc, oc.destination, k, t0 + t); if (bg && k === 'ding') duck(bg.gain, v, t0 + t); } t0 += p.dur; } const r = await oc.startRendering(); pcm = [r.getChannelData(0), r.getChannelData(1)]; }
  const mux = new Mp4Muxer.Muxer({ target:new Mp4Muxer.ArrayBufferTarget(), video:{ codec:'avc', width:W, height:H }, ...(ac ? { audio:{ codec:'aac', sampleRate:ac.sampleRate, numberOfChannels:2 } } : {}), fastStart:'in-memory', firstTimestampBehavior:'offset' });
  let err = null; const ve = new VideoEncoder({ output:(c, m) => mux.addVideoChunk(c, m), error:e => err = e }); ve.configure(vc);
  const ae = ac && new AudioEncoder({ output:(c, m) => mux.addAudioChunk(c, m), error:e => err = e }); if (ae) ae.configure(ac);
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const x = cv.getContext('2d', { alpha:false }); x.scale(W / VW, H / VH);
  let ap = 0; const audioTo = async sec => { while (ae && ap < pcm[0].length && ap / ac.sampleRate < sec) { const n = Math.min(ac.sampleRate, pcm[0].length - ap), d = new Float32Array(n * 2); d.set(pcm[0].subarray(ap, ap + n)); d.set(pcm[1].subarray(ap, ap + n), n); const a = new AudioData({ format:'f32-planar', sampleRate:ac.sampleRate, numberOfFrames:n, numberOfChannels:2, timestamp:Math.round(ap / ac.sampleRate * 1e6), data:d }); ae.encode(a); a.close(); ap += n; while (ae.encodeQueueSize > 10) await yieldUI(); } };
  const N = Math.round(total * FPS), began = performance.now(); let pi = 0, t0 = 0;
  try {
    for (let f = 0; f < N; f++) {
      if (err) throw err; if (ctl.cancel) throw new Error('cancel');
      const t = f / FPS; while (pi < deck.length - 1 && t >= t0 + deck[pi].dur - 1e-6) { t0 += deck[pi].dur; pi++; }
      drawPage(x, deck[pi], t - t0, cfg.theme);
      const vf = new VideoFrame(cv, { timestamp:Math.round(f * 1e6 / FPS), duration:Math.round(1e6 / FPS) }); ve.encode(vf, { keyFrame:f % GOP === 0 }); vf.close();
      while (ve.encodeQueueSize > 8) await yieldUI();
      if (f % 15 === 0) { await audioTo(t + 1); const left = (performance.now() - began) / (f + 1) * (N - f) / 1000; prog(.02 + .95 * f / N, f > 60 ? `正在製作影片，約剩 ${left > 60 ? Math.ceil(left / 60) + ' 分鐘' : Math.ceil(left) + ' 秒'}` : '正在製作影片'); await yieldUI(); }
    }
    await audioTo(Infinity); await ve.flush(); if (ae) await ae.flush(); if (err) throw err;
  } finally { if (ve.state !== 'closed') ve.close(); if (ae && ae.state !== 'closed') ae.close(); }
  mux.finalize(); const blob = new Blob([mux.target.buffer], { type:'video/mp4' }); blob.noAudio = noAudio; return blob;
}
