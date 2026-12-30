/* 雙重任務動畫引擎：一份「頁面＋元件」資料，同時給畫布播放、MP4 與 PPT 使用。
   座標一律 1920×1080。元件 el：{id,type,x,y,w,h,...,from,to,when,anim} */
'use strict';
const VW = 1920, VH = 1080;
const FONT = '"Noto Sans TC","Microsoft JhengHei","PingFang TC",sans-serif';
const COLORS = { 紅:'#e0262d', 黃:'#f2b600', 藍:'#1f5fd0', 綠:'#1c9a4b', 紫:'#8439b5', 橘:'#f0761b' };
const THEMES = {
  white:{ name:'白紙', bg:'#ffffff', panel:'#deeefa', ink:'#1c1d26', soft:'#f1f1ee', line:'#d6d5cf', sub:'#5d5e69' },
  paper:{ name:'米白', bg:'#faf5e9', panel:'#efe2ca', ink:'#26211c', soft:'#fffdf7', line:'#dccfb6', sub:'#6d6253' },
  mist:{ name:'淡藍', bg:'#e9f0f8', panel:'#cfe0f1', ink:'#17233d', soft:'#ffffff', line:'#bfcfe2', sub:'#4d5f7d' },
  board:{ name:'黑板', bg:'#20262f', panel:'#38424f', ink:'#f7f5ee', soft:'#2d3541', line:'#505b6b', sub:'#c0c8d3' }
};
const ACCENT = '#b02a56';

/* ---------- 亂數（同一組種子每次結果相同） ---------- */
function rng(seed){ let h = 1779033703 ^ String(seed).length; for (const c of String(seed)) { h = Math.imul(h ^ c.codePointAt(0), 3432918353); h = h << 13 | h >>> 19; }
  h = Math.imul(h ^ h >>> 16, 2246822507); h = Math.imul(h ^ h >>> 13, 3266489909); h ^= h >>> 16;
  return () => { h = h + 0x6D2B79F5 | 0; let t = Math.imul(h ^ h >>> 15, 1 | h); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const pick = (r, a) => a[Math.floor(r() * a.length)];
const other = (r, a, ...no) => pick(r, a.filter(v => !no.includes(v)));

/* ---------- 圖片 ---------- */
const IMG = {};           // key → HTMLImageElement 或 canvas
const loadImg = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('圖片讀不到')); i.src = src; });

async function loadAssets(){
  await Promise.all(Object.entries(window.ART).map(async ([k, s]) => { IMG[k] = await loadImg(s); }));
}
/* ---------- 動作：每個動作由兩格或四格圖輪流（左右腳各有自己的圖，不用翻轉），跟著節拍換 ---------- */
const MOVES = {
  clapstep:{ both:1, n:'踏步拍手', s:'踏步拍手', sit:['坐踏拍左', '坐平', '坐踏拍右', '坐平'], stand:['踏拍左', '站平', '踏拍右', '站平'] },
  upstep:{ both:1, n:'踏步舉雙手', s:'踏步舉手', sit:['坐踏舉左', '坐肩', '坐踏舉右', '坐肩'], stand:['踏舉左', '肩', '踏舉右', '肩'] },
  push:{ both:1, n:'踢腳推掌', s:'踢腳推掌', sit:['坐踢推左', '坐肩', '坐踢推右', '坐肩'], stand:['踢推左', '肩', '踢推右', '肩'] },
  side:{ both:1, n:'側伸腿開雙手', s:'側伸開手', sit:['坐側開左', '坐肩小', '坐側開右', '坐肩小'], stand:['側開左', '肩小', '側開右', '肩小'] },
  cross:{ both:1, n:'抬膝舉對側手', s:'對側舉手', sit:['坐對舉左', '坐平', '坐對舉右', '坐平'], stand:['對舉左', '站平', '對舉右', '站平'] },
  march:{ n:{ sit:'坐著踏步', stand:'原地踏步' }, s:'踏步', sit:['坐踏左', '坐平', '坐踏右', '坐平'], stand:['踏左', '站平', '踏右', '站平'] },
  clap:{ n:'拍手', s:'拍手', sit:['坐開', '坐拍'], stand:['開', '拍'] },
  up:{ n:'雙手舉高', s:'舉手', sit:['坐肩', '坐舉'], stand:['肩', '舉'] },
  open:{ n:'摸肩再打開', s:'打開雙手', sit:['坐肩', '坐開'], stand:['肩', '開'] },
  leg:{ n:{ sit:'輪流伸腿', stand:'輪流側點腳' }, s:{ sit:'伸腿', stand:'側點腳' }, sit:['坐伸左', '坐扶', '坐伸右', '坐扶'], stand:['側左', '站插', '側右', '站插'] },
  knee:{ n:'抬膝摸膝蓋', s:'摸膝蓋', stand:['膝左', '站平', '膝右', '站平'] }
};
const STOP = { sit:'坐停', stand:'停' };
const by = (v, c) => typeof v === 'object' ? v[c.pose] : v, mvN = (k, c) => by(MOVES[k].n, c), mvS = (k, c) => by(MOVES[k].s, c), mvF = (k, c) => MOVES[k][c.pose] || MOVES.march[c.pose];
const movesFor = pose => Object.keys(MOVES).filter(k => MOVES[k][pose]);
const BOTH = Object.keys(MOVES).filter(k => MOVES[k].both), CYCLE = { both:() => BOTH, mix:pose => ['clapstep', 'up', 'push', 'march', 'cross', 'clap', 'side', 'leg', 'upstep', 'open', 'knee'].filter(k => MOVES[k][pose]) };
const okMove = (k, pose) => !!CYCLE[k] || !!MOVES[k]?.[pose];
const val = (v, c) => typeof v === 'function' ? v(c) : v;

const T = (id, text, x, y, w, h, size, o = {}) => ({ id, type:'text', text, x, y, w, h, size, ...o });
const P = (id, key, x, y, w, h, o = {}) => ({ id, type:'img', key, x, y, w, h, idle:1, ...o });
const M = (id, frames, x, y, w, h, c, o = {}) => ({ id, type:'img', key:frames[0], frames, beat:frames.length > 2 ? c.tempo / 2 : c.tempo, x, y, w, h, ...o });

const FLY = ['蝴蝶', '蜜蜂', '瓢蟲'], LEGS = ['大象', '馬', '牛', '獅子', '老虎', '豬', '狗', '貓', '兔子', '長頸鹿'], FRUIT = ['香蕉', '蘋果', '草莓', '番茄', '櫻桃', '檸檬', '葡萄', '柳丁'].filter(f => f !== '番茄');
const shuffle = (r, a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const some = (r, a, n) => shuffle(r, a).slice(0, n), int = (r, a, b) => a + Math.floor(r() * (b - a + 1));
/* 一排圖片，下面可以加編號 */
function rowImgs(b, keys, o = {}){ const n = keys.length, lab = o.lab ? b.h * .2 : 0, w = b.w / n, z = Math.min(w * .92, b.h - lab), y0 = (b.h - lab - z) / 2;
  return keys.flatMap((k, i) => [P(`圖${i + 1}`, k, i * w + (w - z) / 2, y0, z, z, { anim:'pop', from:i * .12, ...o.el }), ...(o.lab ? [T(`編號${i + 1}`, String(i + 1), i * w, y0 + z, w, lab, lab * .82, { color:'@accent', anim:'fade', ...o.el })] : [])]); }

/* 數字變變變的規則庫：list＝可能出現的數字，at＝屬於第幾列，-1 不用 */
const span = (a, z) => Array.from({ length:z - a + 1 }, (_, i) => a + i), top2 = [9, 30, 99], tens = v => Math.floor(v / 10);
const RULES = [
  { id:'單雙', lv:[0, 1, 2], of:l => ({ q:'單數還是雙數？', rows:['單數', '雙數'], list:span(1, top2[l]), at:v => v % 2 ? 0 : 1 }) },
  { id:'大小', lv:[0, 1, 2], of:l => { const k = [10, 20, 50][l]; return { q:`比 ${k} 大還是小？`, rows:[`比 ${k} 大`, `比 ${k} 小`], list:span(1, k * 2), at:v => v === k ? -1 : v > k ? 0 : 1 }; } },
  { id:'有三', lv:[0, 1, 2], of:l => ({ q:'裡面有沒有 3？', rows:['有 3', '沒有 3'], list:span(1, [39, 59, 99][l]), at:v => String(v).includes('3') ? 0 : 1 }) },
  { id:'有八', lv:[0, 1], of:() => ({ q:'裡面有沒有 8？', rows:['有 8', '沒有 8'], list:span(1, 89), at:v => String(v).includes('8') ? 0 : 1 }) },
  { id:'雙胞胎', lv:[0, 1, 2], of:() => ({ q:'兩個數字一樣嗎？', rows:['一樣', '不一樣'], list:span(11, 99), at:v => tens(v) === v % 10 ? 0 : 1 }) },
  { id:'尾巴', lv:[0, 1], of:() => ({ q:'尾巴是 0 還是 5？', rows:['尾巴 0', '尾巴 5'], list:span(1, 19).map(v => v * 5), at:v => v % 10 ? 1 : 0 }) },
  { id:'位數', lv:[0], of:() => ({ q:'一位數還是兩位數？', rows:['一位數', '兩位數'], list:span(1, 30), at:v => v < 10 ? 0 : 1 }) },
  { id:'三倍', lv:[1, 2], of:l => ({ q:'是不是 3 的倍數？', rows:['3 的倍數', '不是'], list:span(1, [0, 30, 60][l]), at:v => v % 3 ? 1 : 0 }) },
  { id:'前後', lv:[1, 2], of:l => ({ q:'前面大還是後面大？', rows:['前面大', '後面大', ...(l === 2 ? ['一樣大'] : [])], list:span(11, 99), at:v => tens(v) > v % 10 ? 0 : tens(v) < v % 10 ? 1 : l === 2 ? 2 : -1 }) },
  { id:'加法', lv:[1, 2], of:l => ({ sum:true, q:'加起來比 10 大嗎？', rows:['比 10 大', '比 10 小'], list:span(1, 9).flatMap(a => span(1, 9).map(z => `${a}+${z}`)), at:v => { const t = +v[0] + +v[2]; return t === 10 || l === 2 && Math.abs(t - 10) > 4 ? -1 : t > 10 ? 0 : 1; } }) },
  { id:'三段', lv:[2], of:() => ({ q:'小、中、大，哪一段？', rows:['1 到 20', '21 到 40', '41 以上'], list:span(1, 60), at:v => v <= 20 ? 0 : v <= 40 ? 1 : 2 }) },
  { id:'尾巴三', lv:[2], of:() => ({ q:'看尾巴是多少？', rows:['尾巴 0', '尾巴 5', '其他'], list:span(1, 99), at:v => v % 10 === 0 ? 0 : v % 10 === 5 ? 1 : 2 }) },
];
/* 找不一樣的題型庫：長得像、相似字、落單、不同國、被換掉、算錯 */
const TWINS = [['蘋果', '番茄'], ['橘子', '柳丁'], ['檸檬', '柚子'], ['牛', '馬'], ['老虎', '貓'], ['獅子', '老虎'], ['松鼠', '兔子'], ['老鼠', '兔子'], ['蜜蜂', '螞蟻']];
const GLYPH = [[['大', '太'], ['日', '目'], ['人', '入'], ['木', '本'], ['6', '9'], ['王', '玉']], [['大', '犬'], ['牛', '午'], ['石', '右'], ['田', '由'], ['天', '夫'], ['白', '自'], ['土', '士'], ['3', '8'], ['問', '間'], ['6', '9']], [['未', '末'], ['鳥', '烏'], ['己', '已'], ['晴', '睛'], ['千', '干'], ['土', '士'], ['人', '入'], ['問', '間'], ['69', '96'], ['38', '83']]];
const NATION = [
  { lv:[0], g:LEGS, o:FRUIT, why:'只有它是水果' }, { lv:[0], g:FRUIT, o:LEGS, why:'只有它是動物' }, { lv:[0], g:LEGS, o:['公雞'], why:'只有它是兩隻腳' },
  { lv:[1, 2], g:['老鼠', '牛', '老虎', '兔子', '馬', '豬', '狗', '公雞'], o:['貓', '大象', '獅子', '長頸鹿', '犀牛', '松鼠', '青蛙'], why:'只有它不是生肖' },
  { lv:[1, 2], g:['大象', '長頸鹿', '犀牛', '馬', '牛', '兔子'], o:['獅子', '老虎'], why:'只有它吃肉' },
  { lv:[1, 2], g:['蘋果', '草莓', '番茄', '櫻桃'], o:['香蕉', '柚子', '橘子'], why:'只有它要剝皮' },
  { lv:[1, 2], g:['蝴蝶', '蜜蜂', '瓢蟲', '螞蟻'], o:['青蛙', '老鼠', '公雞', '松鼠'], why:'只有它不是昆蟲' },
  { lv:[1, 2], g:['牛', '馬', '豬', '公雞', '狗'], o:['獅子', '老虎', '犀牛', '長頸鹿'], why:'只有它不住農場' },
  { lv:[1, 2], g:['獅子', '老虎', '大象', '長頸鹿', '犀牛'], o:['牛', '豬', '公雞'], why:'只有它住農場' } ];
const ODD_LV = [['look', 'glyph', 'pair', 'nation'], ['look', 'glyph', 'pair', 'nation', 'swap', 'math'], ['look', 'glyph', 'pair', 'nation', 'swap', 'math']];
/* 每輪把題型洗牌，相鄰兩題不會是同一種 */
const oddKind = c => { const L = ODD_LV[c.lv], n = L.length, bag = k => shuffle(rng(`${c.seed}/找/${c.lv}/${k}`), L); let prev = null, B = null; for (let k = 0; k <= Math.floor(c.idx / n); k++) { B = bag(k); if (B[0] === prev) B.push(B.shift()); prev = B[n - 1]; } return B[c.idx % n]; };
/* 格子：最後一排不滿時置中 */
const cells = (b, n, cols, top = 0) => { const rows = Math.ceil(n / cols), w = b.w / cols, h = (b.h - top) / rows; return Array.from({ length:n }, (_, i) => { const R = Math.floor(i / cols), m = Math.min(cols, n - R * cols); return { x:(b.w - m * w) / 2 + (i % cols) * w, y:top + R * h, w, h }; }); };
const inCell = (q, k = .92) => { const z = Math.min(q.w, q.h) * k; return [q.x + (q.w - z) / 2, q.y + (q.h - z) / 2, z, z]; };
const circled = (x, y, w, h) => ({ id:'圈選', type:'rect', x:x - 2, y:y - 2, w:w + 4, h:h + 4, r:Math.min(32, w * .2), stroke:'@accent', sw:10, ans:true, anim:'pop' });
const whereIs = (i, cols) => `第 ${Math.floor(i / cols) + 1} 排第 ${i % cols + 1} 個`;
const ODD = {
  /* 標準以上混進兩三種圖，要一個一個核對才找得到只出現一次的 */
  look(r, b, c){ const easy = c.demo || c.lv === 0, [n, cols] = easy ? [8, 4] : c.lv === 1 ? [15, 5] : [24, 6], T2 = shuffle(r, TWINS).map(t => shuffle(r, t)), [A, B] = T2[0], mix = [A];
    if (!easy) for (const v of [...(T2.find(t => t.includes(A) && !t.includes(B)) || []), ...T2.slice(1).flat()]) if (mix.length < c.lv + 1 && v !== B && !mix.includes(v)) mix.push(v);
    const L = shuffle(r, [B, ...Array.from({ length:n - 1 }, (_, i) => mix[i % mix.length])]), o = L.indexOf(B), Q = cells(b, n, cols).map(q => inCell(q, .9));
    return { cue:easy ? '只有一個不一樣，在哪裡？' : '哪一種只出現一次？', els:[...L.map((k, i) => P('圖' + (i + 1), k, ...Q[i], { anim:'fade', idle:0 })), circled(...Q[o])], answer:`${B}，${whereIs(o, cols)}`, sig:'像' + A + B }; },
  glyph(r, b, c){ const [n, cols] = [[10, 5], [18, 6], [28, 7]][c.lv], [A, B] = shuffle(r, pick(r, GLYPH[c.lv])), o = int(r, 0, n - 1), Q = cells(b, n, cols).map(q => inCell(q, .9));
    return { cue:`只有一個${/\d/.test(A) ? '數' : ''}字不一樣，在哪裡？`, els:[...Q.map((q, i) => T('字' + (i + 1), i === o ? B : A, ...q, q[3] * (A.length > 1 ? .7 : .86), { one:true, pad:0, color:'@ink', anim:'fade' })), circled(...Q[o])], answer:`${B}，${whereIs(o, cols)}`, sig:'字' + A + B }; },
  pair(r, b, c){ const [p, cols] = [[2, 3], [4, 5], [7, 5]][c.lv], K = [], pool = [...FRUIT, '番茄', '橘子', '柚子', ...LEGS, '公雞', '青蛙', '松鼠', '老鼠', '螞蟻', ...FLY];
    /* 標準以上盡量放進長得像的一對，增加干擾 */
    for (const t of shuffle(r, TWINS)) if (K.length + 2 <= p + 1 && !t.some(v => K.includes(v)) && c.lv) K.push(...t); for (const v of shuffle(r, pool)) if (K.length < p + 1 && !K.includes(v)) K.push(v);
    const [o, ...rest] = shuffle(r, K), L = shuffle(r, [o, ...rest, ...rest]), Q = cells(b, L.length, cols).map(q => inCell(q)), i0 = L.indexOf(o);
    return { cue:'大家都成雙成對，誰落單了？', els:[...L.map((k, i) => P('圖' + (i + 1), k, ...Q[i], { anim:'pop', from:i * .05, idle:0 })), circled(...Q[i0])], answer:`${o}落單了`, sig:'單' + L.join('') }; },
  nation(r, b, c){ const N = pick(r, NATION.filter(v => v.lv.includes(c.lv))), n = Math.min([4, 5, 6][c.lv], N.g.length + 1), o = pick(r, N.o), L = shuffle(r, [...some(r, N.g, n - 1), o]), Q = cells(b, n, n === 4 ? 2 : 3).map(q => inCell(q)), i0 = L.indexOf(o);
    return { cue:'誰跟大家不是同一國？', els:[...L.map((k, i) => P('圖' + (i + 1), k, ...Q[i], { anim:'pop', from:i * .1 })), circled(...Q[i0])], answer:`${o}，${N.why}`, sig:'國' + N.why + o }; },
  swap(r, b, c){ const [n, cols, show] = c.lv === 2 ? [8, 4, 6] : [6, 3, 5], [A, B] = shuffle(r, pick(r, TWINS)), pool = [...FRUIT, ...LEGS, '公雞', '青蛙', '松鼠', ...FLY].filter(v => v !== A && v !== B), L = shuffle(r, [A, ...some(r, pool, n - 1)]), i0 = L.indexOf(A), Q = cells(b, n, cols).map(q => inCell(q)), t = show + 1.2;
    return { show:t, cues:[[t, 'alert']], cue:'先記住，等一下有一個會被換掉', els:[...L.map((k, i) => P('圖' + (i + 1), k, ...Q[i], { anim:'pop', from:i * .08, to:show, idle:0 })), T('問題', '哪一個被換掉了？', 0, 0, b.w, b.h, b.h * .2, { one:true, color:'@accent', anim:'pop', from:show, to:t }), ...L.map((k, i) => P('換後' + (i + 1), i === i0 ? B : k, ...Q[i], { anim:'fade', from:t, idle:0 })), circled(...Q[i0])], answer:`${A}換成${B}了`, sig:'換' + A + B }; },
  math(r, b, c){ const n = c.lv === 2 ? 6 : 4, hi = c.lv === 2 ? 40 : 9, L = [], seen = new Set(); while (L.length < n) { const m = r() < .4, x = int(r, 2, hi), y = int(r, 2, hi), a = m ? x + y : x, k = m ? `${a}-${y}` : `${x}+${y}`; if (seen.has(k)) continue; seen.add(k); L.push([k, m ? x : x + y]); }
    const o = int(r, 0, n - 1), v = L[o][1], d = pick(r, (c.lv === 2 ? [1, -1, 10, -10] : [1, -1, 2]).filter(z => v + z > 0)), g = 22, Q = cells(b, n, 2).map(q => [q.x + g / 2, q.y + g / 2, q.w - g, q.h - g]);
    return { cue:'有一題算錯了，是哪一題？', els:[...L.map(([k, a], i) => T('算式' + (i + 1), `${k}=${i === o ? a + d : a}`, ...Q[i], Math.min(Q[i][3] * .5, 116), { one:true, fill:'@soft', color:'@ink', r:28, pad:10, anim:'pop', from:i * .12 })), circled(...Q[o])], answer:`${L[o][0]}=${v}，不是 ${v + d}`, sig:'算' + L.map(q => q[0]).join() }; }
};

/* ---------- 12 種玩法 ----------
   k:'go'  動作一直做，同時回答問題；k:'sig' 看訊號換動作（legend 是對照表）
   make(r, box, cfg) → { els, answer, sig, show?, hit? }；show＝先看幾秒再作答，hit＝對照表第幾列是答案 */
const TOPICS = { 水果:'芭樂、鳳梨、西瓜', 蔬菜:'高麗菜、空心菜、蘿蔔', 會飛的動物:'麻雀、蝴蝶、蜻蜓', 廚房裡的東西:'鍋子、菜刀、碗', 交通工具:'公車、火車、機車', 台灣小吃:'蚵仔煎、肉圓、碗粿', 紅色的東西:'蘋果、消防車、辣椒', 圓形的東西:'時鐘、盤子、輪胎', 冬天會用到的東西:'棉被、圍巾、暖暖包', 出門要帶的東西:'鑰匙、錢包、手機', 台灣的縣市:'宜蘭、嘉義、花蓮', 運動項目:'游泳、桌球、健走', 早餐吃的東西:'豆漿、飯糰、蛋餅', 浴室裡的東西:'毛巾、牙刷、肥皂', 會叫的動物:'公雞、小狗、青蛙', 家人的稱呼:'阿公、姑姑、表哥' };
/* 最容易想到的那一個，不能說 */
const TABOO = { 水果:'蘋果', 蔬菜:'菠菜', 會飛的動物:'鳥', 廚房裡的東西:'冰箱', 交通工具:'汽車', 台灣小吃:'臭豆腐', 紅色的東西:'番茄', 圓形的東西:'太陽', 冬天會用到的東西:'外套', 出門要帶的東西:'雨傘', 台灣的縣市:'台北', 運動項目:'跑步', 早餐吃的東西:'麵包', 浴室裡的東西:'馬桶', 會叫的動物:'貓', 家人的稱呼:'媽媽' };
const TAG = { fill:'#ffe08a', color:'#1d1d27' };
/* 六格一組：前五格是線索，最後一格問號 */
function six(b, cell, q){ const g = 18, w = (b.w - g * 2) / 3, h = (b.h - g) / 2, at = i => [(i % 3) * (w + g), Math.floor(i / 3) * (h + g)];
  return [...[0, 1, 2, 3, 4].flatMap(i => { const [x, y] = at(i); return [{ id:'格' + (i + 1), type:'rect', x, y, w, h, r:28, fill:'@soft', anim:'fade', from:i * .35 }, ...cell(i, x, y, w, h, i * .35)]; }), T('空格', '？', ...at(5), w, h, h * .66, { fill:'@accent', color:'#ffffff', r:28, anim:'pop', from:1.75 })]; }
/* 連續快攻：題目一個接一個，左邊對照表隨後提示，最後一起回顧 */
/* pause：{ 第幾個之前:[秒數, 文字, 是否醒目] } */
function stream(b, c, items, durs, pause = {}, spot){
  const n = items.length, base = c.demo ? 2.6 : Math.max(1.5, c.sec / [3, 3.5, 4.5][c.lv] * (c.fast || 1)), sum = (durs || items).reduce((a, d) => a + (durs ? d : 1), 0), D = items.map((_, i) => base * n * (durs ? durs[i] : 1) / sum), els = [], hits = [], cues = []; let t = 0;
  items.forEach((it, i) => { const pz = pause[i]; if (pz) { els.push(T('停頓' + (i + 1), pz[1], b.w * .08, b.h * .2, b.w * .84, b.h * .6, b.h * .26, { ...(pz[2] ? TAG : { color:'@accent' }), r:36, anim:'pop', ...(t ? { from:t } : {}), to:t + pz[0] })); if (pz[3]) { const e = els.at(-1), z = b.h * .42; Object.assign(e, { x:b.w * .06, w:b.w * .88, size:b.h * .2, fill:pz[2] ? TAG.fill : '#ffffff', color:TAG.color, align:'left', pad:b.w * .05, one:true }); els.push(P('停頓圖' + (i + 1), pz[3], b.w * .94 - z - 24, (b.h - z) / 2, z, z, { idle:0, anim:'pop', from:t, to:t + pz[0] })); }
      if (pz[2]) cues.push([t, 'alert']); t += pz[0]; }
    if (t) cues.push([t + .02, 'pop']); const z = Math.min(b.w, b.h), o = { from:t, to:t + D[i], anim:'pop' }; els.push(it.pic ? P('第' + (i + 1) + '個', it.pic, ...(spot ? spot(it) : [(b.w - z) / 2, 0, z, z]), o) : T('第' + (i + 1) + '個', it.text, 0, 0, b.w, b.h, b.h * .9, { one:true, color:'@ink', ...o })); hits.push([it.hit, t + D[i] * .5, t + D[i]]); t += D[i]; });
  const cols = n > 4 ? Math.ceil(n / 2) : n, rows = n > 4 ? 2 : 1, w = b.w / cols, h = Math.min(b.h / rows, w * 1.45), y0 = (b.h - h * rows) / 2;
  items.forEach((it, i) => { const x = (i % cols) * w, y = y0 + Math.floor(i / cols) * h, z = Math.min(w * .92, h * .7), o = { ans:true, anim:'pop', from:i * .15 };
    els.push(it.pic ? P('回顧' + (i + 1), it.pic, x + (w - z) / 2, y, z, z, { ...o, idle:0 }) : T('回顧' + (i + 1), it.text, x + 6, y, w - 12, h * .7, h * .5, { one:true, color:'@ink', ...o }), T('回顧動作' + (i + 1), it.act, x + 4, y + h * .7, w - 8, h * .26, Math.min(h * .2, 64), { one:true, color:(spot ? it.act === '停住' : it.hit) ? '@ink' : '@accent', ...o })); });
  const cnt = {}; items.forEach(it => cnt[it.act] = (cnt[it.act] || 0) + 1);
  return { els, hits, think:t, stream:true, cues, answer:Object.entries(cnt).map(([k, v], _, L) => `${k} ${v}${L.length > 2 ? '' : ' 次'}`).join('，'), sig:items.map(i => i.pic || i.text).join() };
}
const TYPES = {
  calc:{ k:'go', name:'市場算錢', cue:'動作不要停，算出多少錢', rule:'身體一直動，嘴巴說出多少錢', say:'算出多少錢', tip:'算不出來沒關係，先把動作做穩。可以追問：這個價錢算貴還是便宜？',
    make(r, b, c){ const [f, g] = some(r, FRUIT, 2), m = c.lv === 1 && r() < .5; let x, y, a, q; if (c.lv === 0) { x = 5 * int(r, 1, 4); y = 5 * int(r, 1, 4); } else if (c.lv === 1) { x = 5 * int(r, 2, 9); y = m ? x : 5 * int(r, 2, 9); } else { x = int(r, 12, 45); y = int(r, 12, 45); }
      a = c.lv === 2 ? 100 - x - y : x + y; q = c.lv === 2 ? '付 100 元，找多少？' : m ? '買 2 份，多少錢？' : '一共多少錢？';
      const qh = b.h * .24, th = b.h * .17, z = Math.min(b.w * .42, b.h - qh - th - 8), cell = (k, p, x0, i) => [P('商品' + i, k, x0 + (b.w / 2 - z) / 2, 0, z, z, { anim:'pop', from:i * .3 - .3 }), T('價錢' + i, `${p} 元`, x0 + b.w * .1, z + 4, b.w * .3, th, th * .72, { ...TAG, one:true, r:20, pad:10, anim:'pop', from:i * .3 - .1 })];
      return { els:[...cell(f, x, 0, 1), ...cell(m ? f : g, y, b.w / 2, 2), T('問題', q, 0, b.h - qh, b.w, qh, qh * .66, { one:true, color:'@accent', anim:'up', from:.7 })], answer:`${a} 元`, sig:f + x + g + y }; } },
  count:{ most(r, b, c){ const [A, B, C3] = some(r, FRUIT, 3), N = c.lv === 2 ? [6, 5, 3] : [5, 3, 2], n = N[0] + N[1] + N[2], list = shuffle(r, [A, B, C3].flatMap((k, i) => Array(N[i]).fill(k))), qh = b.h * .24, cols = n / 2, z = Math.min(b.w / cols, (b.h - qh) / 2) * .94, cw = Math.min(b.w / cols, z * 1.25);
      return { els:[T('問題', '哪一種最多？', 0, 0, b.w, qh * .9, qh * .72, { color:'@accent', anim:'down' }), ...list.map((f, i) => P('水果' + (i + 1), f, b.w / 2 + (i % cols - cols / 2) * cw + (cw - z) / 2, qh + Math.floor(i / cols) * (b.h - qh) / 2, z, z, { anim:'pop', from:i * .04 }))], answer:`${A}，${N[0]} 個`, sig:'多' + A + B }; },
    k:'go', name:'邊動邊數', cue:'動作不要停，數一數', rule:'身體一直動，數出有幾個', say:'說出有幾個', tip:'數的時候不要用手指，改用眼睛數，手腳繼續動。',
    make(r, b, c){ const most = c.lv > 0 && r() < .5; if (most) return this.most(r, b, c); const kinds = some(r, FRUIT, c.lv + 1 > 2 ? 3 : 2), n = [6, 10, 14][c.lv], hi = [4, 6, 6][c.lv], k = int(r, 2, hi), rest = kinds.slice(1), list = shuffle(r, [...Array(k).fill(kinds[0]), ...Array.from({ length:n - k }, (_, i) => rest[i % rest.length])]);
      const qh = b.h * .24, cols = n / 2, z = Math.min(b.w / cols, (b.h - qh) / 2) * .94, cw = Math.min(b.w / cols, z * 1.25);
      return { els:[T('問題', `${kinds[0]}有幾個？`, 0, 0, b.w, qh * .9, qh * .72, { color:'@accent', anim:'down' }), ...list.map((f, i) => P('水果' + (i + 1), f, b.w / 2 + (i % cols - cols / 2) * cw + (cw - z) / 2, qh + Math.floor(i / cols) * (b.h - qh) / 2, z, z, { anim:'pop', from:i * .04 }))], answer:`${k} 個`, sig:kinds[0] + k }; } },
  odd:{ k:'go', name:'找不一樣', cue:'每一題找法都不一樣', rule:c => c.lv ? '身體一直動，每題找法都不同' : '身體一直動，把不一樣的找出來', say:'仔細找，說出答案', tip:'每一題的找法不同，先唸一遍上面的問題再開始找。用眼睛找，手腳不要停。「誰不是同一國」如果說得出別的道理，也算對。',
    make(r, b, c){ return ODD[c.demo ? 'look' : c.idx == null ? pick(r, ODD_LV[c.lv]) : oddKind(c)](r, b, c); } },
  memory:{ k:'go', name:'邊動邊記', cue:'動作不要停，把圖記住', rule:'身體一直動，把圖片和順序記住', say:'記住圖片', tip:'圖片消失以後才問問題，有時問順序，有時問哪一個不見了。可以教大家邊看邊小聲唸。',
    make(r, b, c){ const own = c.pics || [], n = c.lv === 2 ? 4 : 3, base = [...LEGS.slice(0, 8), ...FRUIT], pool = own.length >= n ? own.map(p => p.name) : [...own.map(p => p.name), ...base], keys = some(r, [...new Set(pool)], n), i = int(r, 0, n - 1), show = [6, 5, 5][c.lv];
      if (r() < .5) { const pk = k => own.find(p => p.name === k)?.key || k, left = keys.filter((_, j) => j !== i), qh = b.h * .24; return { show, els:[...rowImgs(b, keys.map(pk), { el:{ to:show } }), T('問題', '哪一個不見了？', 0, 0, b.w, qh, qh * .7, { one:true, color:'@accent', anim:'down', from:show }), ...rowImgs({ w:b.w, h:b.h - qh }, shuffle(r, left).map(pk)).map((e, j) => ({ ...e, id:'剩下' + (j + 1), y:e.y + qh, from:show + .2 + j * .12 }))], answer:keys[i], sig:keys.join('') + '缺' + i }; }
      return { show, els:[...rowImgs(b, keys.map(k => own.find(p => p.name === k)?.key || k), { lab:true, el:{ to:show } }), T('問題', `第 ${i + 1} 個\n是什麼？`, 0, 0, b.w, b.h, b.h * .3, { color:'@ink', anim:'pop', from:show })], answer:keys[i], sig:keys.join('') + i }; } },
  back:{ k:'go', name:'密碼倒著說', cue:'密碼出現了，倒過來說', rule:'身體一直動，記住密碼，再倒過來說', say:'倒著說密碼', tip:'數字會一個一個跳出來。暖身難度會一直留在畫面上，其他難度會消失。',
    make(r, b, c){ const n = [3, 4, 5][c.lv], d = some(r, [1, 2, 3, 4, 5, 6, 7, 8, 9], n), g = 18, w = (b.w - g * (n - 1)) / n, h = Math.min(b.h, w * 1.5), y = (b.h - h) / 2, show = n * .9 + 1.4, hide = c.lv > 0;
      return { show, cues:d.slice(1).map((_, i) => [(i + 1) * .9, 'pop']), els:[...d.map((v, i) => T('密碼' + (i + 1), String(v), i * (w + g), y, w, h, Math.min(w, h) * .86, { fill:'@soft', color:'@ink', r:28, pad:6, anim:'pop', from:i * .9, ...(hide ? { to:show } : {}) })),
        ...(hide ? [T('問題', '倒過來說', 0, 0, b.w, b.h, b.h * .36, { one:true, color:'@accent', anim:'pop', from:show, when:'q' }), ...d.map((v, i) => T('倒著' + (i + 1), String(d[n - 1 - i]), i * (w + g), y, w, h, Math.min(w, h) * .86, { fill:'@soft', color:'@ink', r:28, pad:6, ans:true, anim:'pop', from:i * .25 }))] : [])], answer:[...d].reverse().join(' '), sig:d.join('') }; } },
  seq:{ k:'go', name:'接下來是什麼', cue:'動作不要停，猜接下來是什麼', rule:'身體一直動，找出規律，猜最後一格', say:'猜出最後一格', tip:'有時是圖片，有時是動作，有時是數字。猜到動作時，全班一起做出來。',
    make(r, b, c){ const kind = pick(r, [['pic', 'move'], ['pic', 'move', 'num'], ['move', 'num', 'grow']][c.lv]);
      if (kind === 'num' || kind === 'grow') { let L; if (kind === 'grow') { const a = int(r, 1, 9), k = int(r, 1, 3); L = [0, 1, 2, 3, 4, 5].map(i => a + k * i * (i + 1) / 2); } else { const st = pick(r, c.lv === 2 ? [3, 4, 6, 7, -3, -4] : [2, 5, 10, -1, -2]), a = st < 0 ? int(r, 24, 50) : int(r, 1, 20); L = [0, 1, 2, 3, 4, 5].map(i => a + st * i); }
        return { els:six(b, (i, x, y, w, h, f) => [T('數字' + (i + 1), String(L[i]), x, y, w, h, h * .6, { one:true, color:'@ink', anim:'pop', from:f })]), answer:String(L[5]), sig:L.join() }; }
      const pat = pick(r, [['ABABAB'], ['AABAAB', 'ABBABB', 'ABCABC'], ['AABBAA', 'ABCABC', 'ABBABB']][c.lv]), pool = kind === 'pic' ? some(r, [...FRUIT, ...LEGS.slice(0, 8)], 3) : some(r, c.lv ? ['clapstep', 'upstep', 'push', 'cross', 'clap'] : ['clap', 'up', 'open', 'leg'], 3), L = [...pat].map(k => pool['ABC'.indexOf(k)]);
      return kind === 'pic' ? { els:six(b, (i, x, y, w, h, f) => [P('圖' + (i + 1), L[i], x + 10, y + 10, w - 20, h - 20, { anim:'pop', from:f })]), answer:L[5], sig:L.join() }
        : { els:six(b, (i, x, y, w, h, f) => [M('動作' + (i + 1), [mvF(L[i], c)[mvF(L[i], c).length > 2 ? 0 : 1]], x + 10, y + 8, w - 20, h * .74, c, { anim:'pop', from:f }), T('名稱' + (i + 1), mvS(L[i], c), x, y + h * .77, w, h * .2, h * .17, { one:true, color:'@accent', anim:'fade', from:f })]), answer:mvS(L[5], c) + '，一起做！', sig:L.join() }; } },
  fluent:{ k:'go', name:'接力說', cue:'動作不要停，一人說一個', rule:c => c.lv ? '一人說一個，不能說禁語' : '身體一直動，一人說一個', say:'接力說答案', tip:'圓圈亮一個，就換下一個人說。說到禁語的人，帶大家做一次動作。沒有標準答案，說得通就算對。',
    make(r, b, c){ const t = pick(r, Object.keys(TOPICS)), n = [3, 4, 5][c.lv], S = c.demo ? 6 : c.sec, step = (S - .8) / n, z = Math.min(b.h * .26, b.w / n * .7), gap = (b.w - z * n) / n;
      return { cues:Array.from({ length:n }, (_, i) => [.4 + i * step, 'pop']), els:[T('題目', t, 0, 0, b.w, b.h * .44, b.h * .36, { color:'@ink', anim:'pop' }), ...(c.lv ? [T('禁語', `不能說「${TABOO[t]}」`, b.w * .14, b.h * .46, b.w * .72, b.h * .18, b.h * .115, { ...TAG, one:true, r:24, anim:'pop', from:.5 })] : []),
        ...Array.from({ length:n }, (_, i) => [T('圈' + (i + 1), String(i + 1), gap / 2 + i * (z + gap), b.h * .71, z, z, z * .5, { fill:'@soft', color:'@sub', r:z / 2, pad:4, anim:'none' }), T('亮' + (i + 1), String(i + 1), gap / 2 + i * (z + gap), b.h * .71, z, z, z * .5, { fill:'@accent', color:'#ffffff', r:z / 2, pad:4, anim:'pop', from:.4 + i * step })]).flat()], answer:'例如：' + TOPICS[t], sig:t }; } },
  light:{ k:'sig', name:'果園採水果', cue:'水果在哪裡，就往哪裡採', rule:c => c.lv ? '蜜蜂和「不採」的水果，要停住不動' : '看水果在哪裡採，蜜蜂來了要停住', say:'數一數採到幾個', ask:'心裡數，採到幾個？', tip:'先看左邊，知道今天不採哪一種水果。採的時候在心裡數，最後一起說出採到幾個。中途會改成不採另一種，原本不採的就可以採了。可以追問：您小時候採過什麼水果？',
    legend:c => [['高的', c.lv ? 'upstep' : 'up'], ['兩邊的', c.lv ? 'side' : 'open'], ...(c.lv === 2 ? [['地上的', 'clapstep']] : []), [c.lv ? ['立體檸檬', '立體蜜蜂'] : '立體蜜蜂', 'stop']],
    make(r, b, c){ const L = this.legend(c), stop = L.length - 1, n = c.demo ? 3 : [4, 6, 8][c.lv], half = n / 2, F = ['立體蘋果', '立體橘子', '立體檸檬', '立體桃子', ...(c.lv === 2 ? ['立體芒果'] : [])], BEE = '立體蜜蜂';
      const [no, no2] = c.demo ? ['立體檸檬'] : some(r, F, 2), swap = !c.demo && c.lv > 0 && c.twist !== false, ban = i => !c.lv ? null : swap && i >= half ? no2 : no;
      /* 每半場先放好關鍵的幾個，其餘補一般水果；換規則後，原本不採的變成可以採 */
      const some1 = p => r() < p ? BEE : 'fruit', part = h => { const must = !c.lv ? (h ? ['fruit', some1(.4)] : [BEE, 'fruit']) : h && swap ? [no, no2, some1(.35)] : [no, 'fruit', some1(.6)]; while (must.length < half) must.push(some1(.25)); return shuffle(r, must); };
      let kind = ['fruit', BEE, 'fruit']; if (!c.demo) do kind = [...part(0), ...part(1)]; while (kind.some((k, i) => k !== 'fruit' && k === kind[i - 1]) || !kind.includes(BEE) || kind.filter(k => k === BEE).length > 3);
      const where = []; while (where.length < n) where.push(...shuffle(r, L.slice(0, stop).map((_, i) => i)));
      let last = null; const it = kind.map((k, i) => { const pic = k === 'fruit' ? pick(r, F.filter(f => f !== ban(i) && f !== last && f !== kind[i + 1])) : k; last = pic; const hit = pic === BEE || pic === ban(i) ? stop : where[i]; return { pic, at:where[i], side:r() < .5, hit, act:hit === stop ? '停住' : mvS(L[where[i]][1], c) }; });
      const sw = Math.min(b.w, b.h * 1080 / 620), sh = sw * 620 / 1080, sx = (b.w - sw) / 2, sy = (b.h - sh) / 2, z = sh * .37, spot = v => { const [px, py] = v.at === 0 ? [v.side ? .38 : .62, .2] : v.at === 1 ? [v.side ? .13 : .87, .47] : [v.side ? .2 : .66, .81]; return [sx + sw * px - z / 2, sy + sh * py - z / 2, z, z]; };
      const q = stream(b, c, it, c.demo ? null : it.map(() => .9 + r() * .3), { ...(c.lv && !c.demo ? { 0:[3.2, '今天不採', false, no] } : {}), ...(swap ? { [half]:[2.8, '改成不採', true, no2] } : {}) }, spot), k = it.filter(v => v.hit !== stop).length, st = q.els.find(e => e.id === '停頓' + (half + 1));
      const D = { ...P('果園', '果園', sx, sy, sw, sh, { idle:0, anim:'fade', to:q.think }) }, K = P('籃子', '立體籃子', sx + sw * .8, sy + sh * .66, sh * .32, sh * .32, { idle:0, anim:'pop', from:.1, to:q.think });
      return { ...q, els:[D, K, ...q.els], legend:c.lv ? [...L.slice(0, stop), [[no, BEE], 'stop', null, swap ? [no2, BEE] : null]] : null, swapAt:swap && st ? st.from : 0, answer:`採到 ${k} 個水果`, sig:it.map(v => v.pic + v.at).join() }; } },
  sort:{ k:'sig', name:'看圖換動作', cue:'看到什麼，就做什麼動作', rule:c => c.lv === 2 ? '先分三類，再做對應的動作' : '看到動物和水果，做不同的動作', say:'做對應的動作', tip:'圖片會一張接一張。先把對照表一起做兩次再開始，做錯了笑一笑，跟上下一張。',
    legend:c => c.lv === 2 ? [['會飛的', 'side'], ['四隻腳', 'clapstep'], ['水果', 'upstep']] : c.lv ? [['動物', 'clapstep'], ['水果', 'push']] : [['動物', 'clap'], ['水果', 'up']],
    make(r, b, c){ const G = c.lv === 2 ? [FLY, LEGS, FRUIT] : [LEGS, FRUIT], n = c.demo ? 3 : [4, 5, 6][c.lv], it = []; while (it.length < n) { const i = it.length < G.length ? it.length : int(r, 0, G.length - 1), pic = pick(r, G[i]); if (it.some(v => v.pic === pic)) continue; it.push({ pic, hit:i, act:mvS(this.legend(c)[i][1], c) }); } return stream(b, c, c.demo ? it : shuffle(r, it)); } },
  code:{ k:'sig', name:'數字舞步', cue:'框框走到哪，就做哪個動作', rule:'每個數字是一個動作，跟著框框做', say:'跟著框框做動作', tip:'先看三秒鐘，框框開始走就跟著做。熟了以後，可以關掉左邊的對照表。',
    legend:c => c.lv ? [['1', 'clapstep'], ['2', 'upstep'], ['3', 'push']] : [['1', 'clap'], ['2', 'up'], ['3', 'march']],
    make(r, b, c){ const n = c.demo ? 3 : [4, 6, 8][c.lv], d = []; while (d.length < n) { const v = int(r, 1, 3); if (d.at(-1) !== v) d.push(v); }
      const step = c.demo ? 1.4 : Math.max(.9, c.sec / [5, 6, 6.5][c.lv] * (c.fast || 1)), t0 = c.demo ? 1 : 3, cols = n > 4 ? n / 2 : n, rows = n > 4 ? 2 : 1, g = 20, w = (b.w - g * (cols - 1)) / cols, h = Math.min((b.h - g * (rows - 1)) / rows, w * 1.3), y0 = (b.h - h * rows - g * (rows - 1)) / 2, at = i => [(i % cols) * (w + g), y0 + Math.floor(i / cols) * (h + g)];
      return { stream:true, think:t0 + n * step + .3, hits:d.map((v, i) => [v - 1, t0 + i * step, t0 + (i + 1) * step]), cues:d.map((_, i) => [t0 + i * step, 'beat']), els:[...d.map((v, i) => T('數字' + (i + 1), String(v), ...at(i), w, h, Math.min(w, h) * .74, { fill:'@soft', color:'@ink', r:28, pad:8, anim:'pop', from:i * .12 })), ...d.map((v, i) => T('走到' + (i + 1), String(v), ...at(i), w, h, Math.min(w, h) * .74, { fill:'@accent', color:'#ffffff', r:28, pad:8, anim:'pop', from:t0 + i * step, to:t0 + (i + 1) * step }))], answer:'跳完了，給自己拍拍手', sig:d.join('') }; } },
  three:{ k:'sig', name:'數字變變變', cue:'每一題規則都不一樣', rule:c => c.lv && c.twist ? '每題換規則，動作還會突然對調' : '每一題都換規則，先看左邊再動', say:'看規則換動作', tip:'每一題的規則都不同，先一起把左邊唸一遍再開始。聽到「對調」時，兩個動作互換。遇到地雷數字要停住不動。做錯最好笑，跟上下一個就好。',
    legend:c => c.lv ? [['單數', 'clapstep'], ['雙數', 'push']] : [['單數', 'clap'], ['雙數', 'up']],
    make(r, b, c){ const U = c.demo ? RULES[0] : pick(r, RULES.filter(u => u.lv.includes(c.lv))), R = U.of(c.lv), rows = R.rows.length, n = c.demo ? 3 : [4, 6, 8][c.lv], half = n / 2, val0 = R.list.map(v => [v, R.at(v)]).filter(v => v[1] >= 0);
      const swap = !c.demo && c.lv > 0 && c.twist !== false && (c.lv === 2 || rows > 2 || R.sum || r() < .5), mine = !c.demo && c.lv > 0 && rows === 2 && !R.sum && (c.lv === 2 || !swap) ? pick(r, val0)[0] : null, seen = new Set([mine]);
      const mk1 = m => { const L = Array.from({ length:rows }, (_, i) => i); while (L.length < half) L.push(int(r, 0, rows - 1)); if (m) L[L.length - 1] = 'x'; return shuffle(r, L); }, mh = mine == null ? -1 : int(r, 0, 1), order = c.demo ? [0, 1, 0] : [...mk1(mh === 0), ...mk1(mh === 1)];
      const mv = c.demo ? this.legend(c).map(v => v[1]) : some(r, c.lv ? BOTH : ['clap', 'up', 'open', 'march'], rows), mv2 = [mv[1], mv[0], ...mv.slice(2)];
      const it = order.map((k, i) => { if (k === 'x') return { text:String(mine), hit:rows, act:'停住' }; const p = val0.filter(v => v[1] === k && !seen.has(v[0])), v = pick(r, p.length ? p : val0.filter(v => v[1] === k && v[0] !== mine))[0]; seen.add(v); return { text:String(v), hit:k, act:mvS((swap && i >= half ? mv2 : mv)[k], c) }; });
      const lead = c.demo ? 0 : 3.2, q = stream(b, c, it, c.demo ? null : it.map(() => c.lv ? .85 + r() * .4 : 1), { ...(lead ? { 0:[lead, '先看左邊\n這題的規則'] } : {}), ...(swap ? { [half]:[2, '動作對調！', true] } : {}) }), sw = swap && q.els.find(e => e.id === '停頓' + (half + 1));
      return { ...q, legend:[...R.rows.map((k, i) => [k, mv[i], mv2[i]]), ...(mine == null ? [] : [['地雷 ' + mine, 'stop']])], swapAt:sw ? sw.from : 0, cue:c.demo ? null : R.q, sig:U.id }; } },
  order:{ k:'sig', name:'記住動作順序', cue:'先看，再照順序做一次', rule:'先看完動作，再照順序做一次', say:'照順序做', tip:'可以邊看邊小聲說動作名稱，比較好記。',
    legend:() => [],
    make(r, b, c){ const n = [2, 3, 4][c.lv], d = c.lv ? shuffle(r, [...some(r, BOTH, n - 1), pick(r, ['march', 'clap', 'up', 'open', 'leg'])]) : some(r, ['march', 'clap', 'up', 'open', 'leg'], n), s = 2.2, show = n * s + .3, w = b.w / n;
      return { show, els:[...d.flatMap((k, i) => [M('動作' + (i + 1), mvF(k, c), (b.w - b.h * .8) / 2, 0, b.h * .8, b.h * .82, c, { from:i * s, to:(i + 1) * s, anim:'pop' }), T('名稱' + (i + 1), `${i + 1}. ${mvS(k, c)}`, 0, b.h * .83, b.w, b.h * .17, b.h * .14, { color:'@accent', from:i * s, to:(i + 1) * s, anim:'fade' })]), T('換你', '換你做一次', 0, 0, b.w, b.h, b.h * .28, { color:'@ink', from:show, anim:'pop', when:'q' }),
        ...d.map((k, i) => M('答案圖' + (i + 1), mvF(k, c), i * w, (b.h - Math.min(b.h, w * 1.28)) / 2, w, Math.min(b.h, w * 1.28), c, { ans:true, anim:'pop', from:i * .25 }))], answer:d.map(k => mvS(k, c)).join('、'), sig:d.join('') }; } }
};

/* ---------- 組頁面 ---------- */
function whoAt(cfg, i){ if (cfg.who === 'teams') return cfg.teams[i % cfg.teams.length]; if (cfg.who === 'names' && cfg.names.length) return cfg.names[i % cfg.names.length]; return ''; }
const moveOf = (cfg, i) => { const L = CYCLE[cfg.move]?.(cfg.pose); return L ? L[i % L.length] : cfg.move; };
/* 左邊：一直示範的動作，或「看到什麼做什麼」對照表 */
const ringEl = (L, B, i, id, o) => { const h = B.h / L; return { id, type:'rect', x:B.x + 6, y:B.y + i * h + 6, w:B.w - 12, h:h - 12, r:32, stroke:'@accent', sw:12, anim:'pop', ...o }; };
/* seq：動作中途改變時的分段 [{ from, to, f, beat, label }] */
function sidePanel(D, cfg, mv, B, hit, tag = '', seq){
  const els = [{ id:tag + '動作底', type:'rect', x:B.x, y:B.y, w:B.w, h:B.h, r:36, fill:'@panel', anim:'none' }], L = D.legend ? D.legend(cfg) : null, sw = D.swapAt;
  if (!L || !L.length) { const f = L ? [cfg.pose === 'sit' ? '坐平' : '想'] : mvF(mv, cfg), lh = B.h * .13; (seq || [{ f, label:L ? '看清楚，記下來' : '一直' + mvN(mv, cfg) }]).forEach((g, k) => { const n = k ? k + 1 : '', o = { anim:k ? 'pop' : 'none', ...(g.from ? { from:g.from } : {}), ...(g.to ? { to:g.to } : {}) }; els.push(M(tag + '示範動作' + n, g.f, B.x + 16, B.y + 20, B.w - 32, B.h - lh - 32, g.tempo ? { ...cfg, tempo:g.tempo } : cfg, o), T(tag + '動作名稱' + n, g.label, B.x + 16, B.y + B.h - lh - 8, B.w - 32, lh, lh * .56, { color:'@accent', ...o })); }); return els; }
  const h = B.h / L.length; L.forEach(([k, m], i) => { const y = B.y + i * h, iw = Math.min(B.w * .5, h * .8), k2 = L[i][3], pic = Array.isArray(k) || IMG[k], f = m === 'stop' ? [STOP[cfg.pose]] : mvF(m || mv, cfg), tx = B.x + iw + 14, tw = B.w - iw - 34;
    if (i) els.push({ id:`${tag}分隔${i}`, type:'rect', x:B.x + 30, y:y - 2, w:B.w - 60, h:4, fill:'@line', anim:'none' });
    const m2 = sw && L[i][2] && L[i][2] !== m ? L[i][2] : null, o1 = { anim:'none', ...(m2 ? { to:sw } : {}) }, o2 = { anim:'pop', from:sw };
    els.push(M(`${tag}對照動作${i + 1}`, f, B.x + 14, y + 14, iw, h - 28, cfg, o1)); if (m2) els.push(M(`${tag}對調動作${i + 1}`, mvF(m2, cfg), B.x + 14, y + 14, iw, h - 28, cfg, o2));
    if (Array.isArray(k)) k.forEach((v, j) => { const g = tw / k.length, ch = sw && k2 && k2[j] !== v; els.push(P(`${tag}對照圖${i + 1}${j ? '乙' : ''}`, v, tx + j * g, y + h * .1, g, h * .48, { anim:'none', idle:0, ...(ch ? { to:sw } : {}) })); if (ch) els.push(P(`${tag}對調圖${i + 1}`, k2[j], tx + j * g, y + h * .1, g, h * .48, { anim:'pop', idle:0, from:sw })); });
    else if (pic) els.push(P(`${tag}對照圖${i + 1}`, k, tx, y + h * .12, tw, h * .46, { anim:'none', idle:0 })); else els.push(T(`${tag}對照字${i + 1}`, k, tx, y + h * .14, tw, h * .42, Math.min(h * .3, k.length < 2 ? 130 : 76), { one:true, color:'@ink', anim:'none' }));
    els.push(T(`${tag}對照名${i + 1}`, m === 'stop' ? '停住' : mvS(m || mv, cfg), tx, y + h * .58, tw, h * .28, Math.min(h * .2, 58), { color:'@accent', ...o1 })); if (m2) els.push(T(`${tag}對調名${i + 1}`, mvS(m2, cfg), tx, y + h * .58, tw, h * .28, Math.min(h * .2, 58), { color:'@accent', ...o2 }));
  });
  (hit || []).forEach(([i, from, to], k) => els.push(ringEl(L.length, B, i, `${tag}對照圈${k + 1}`, { from, to })));
  return els;
}
/* 中途驚喜：換動作、突然喊停、加速。暖身難度不出現 */
function twist(cfg, D, c, mv, i, q){
  if (!cfg.twist || cfg.lv === 0 || D.k !== 'go' || cfg.sec < 6) return null;
  const K = shuffle(rng(cfg.seed + '/驚喜/' + Math.floor(i / 3)), ['swap', 'stop', 'fast'])[i % 3], a = (q.show || 0) + cfg.sec * .3, A = { f:mvF(mv, c), label:'一直' + mvN(mv, c) }, end = 1.9;
  if (K === 'swap') { const m2 = pick(rng(cfg.seed + '/換/' + i), movesFor(cfg.pose).filter(k => k !== mv)); return { seq:[{ ...A, to:a }, { from:a, f:mvF(m2, c), label:'改成' + mvN(m2, c) }], say:[[a, a + end, `換！${mvN(m2, c)}`]] }; }
  if (K === 'stop') { const z = a + 2.2; return { seq:[{ ...A, to:a }, { from:a, to:z, f:[STOP[cfg.pose]], label:'停住不動' }, { from:z, ...A }], say:[[a, z, '停！木頭人'], [z, z + 1.2, '繼續動！']], quiet:[a, z] }; }
  return { seq:[{ ...A, to:a }, { from:a, f:A.f, label:A.label, tempo:c.tempo * .62 }], say:[[a, a + end, '加速！']] };
}
const nameOf = k => [].concat(k).map(v => v.replace('立體', '')).join('和');
function buildDeck(cfg){
  const pages = [], add = p => (pages.push(p), p), ty = cfg.types[0], D = TYPES[ty], used = [];
  const gen = (tag, box, c = cfg) => { let q; for (let k = 0; k < 20; k++) { q = D.make(rng(`${cfg.seed}/${ty}/${cfg.lv}/${tag}/${k}`), box, c); if (!used.slice(-5).includes(q.sig)) break; } used.push(q.sig); return q; };
  const base = `${cfg.seed}/${ty}/${cfg.pose}/${cfg.move}/${cfg.lv}/${ty === 'odd' || ty === 'light' ? 3 : 2}`;
  if (cfg.cover) add({ key:'cover/' + ty, kind:'cover', name:'封面', dur:5, els:coverEls(cfg) });
  if (cfg.info) add(infoPage(cfg));
  if (cfg.rules) add(rulePage(ty, D, cfg, gen));
  for (let i = 0; i < cfg.count; i++) {
    const lastQ = cfg.count > 2 && i === cfg.count - 1, up = cfg.ramp && cfg.lv > 0 && cfg.count > 1 ? i / (cfg.count - 1) : 0, mv = moveOf(cfg, i), c = { ...cfg, idx:i, move:mv, fast:1 - .35 * up, tempo:cfg.tempo * [1, .88, .76][Math.min(2, Math.floor(up * 3))] }, box = { w:1080, h:620 }, q = gen('q' + i, box, c), who = whoAt(cfg, i), think = q.think || cfg.sec + (q.show || 0), tw = twist(cfg, D, c, mv, i, q), els = [
      T('玩法', q.cue || val(D.cue, cfg), 90, 40, 1200, 104, 66, { align:'left', color:'@ink', anim:'none' }), T('題號', lastQ ? '最後一關' : `${i + 1} / ${cfg.count}`, 1600, 46, 230, 92, 46, { one:true, align:'right', color:lastQ ? '@accent' : '@sub', anim:'none', bold:lastQ }),
      ...sidePanel(q.legend ? { ...D, legend:() => q.legend, swapAt:q.swapAt } : D, c, mv, { x:90, y:170, w:620, h:836 }, q.hits, '', tw && tw.seq)];
    for (const e of q.els) els.push({ ...e, x:e.x + 750, y:e.y + 180, ...(e.ans ? { when:'a', ans:undefined } : e.when ? {} : ty === 'order' ? { when:'q' } : {}) });
    if (who) els.push(T('輪到誰', who, 1300, 48, 290, 88, 48, { fill:'@accent', color:'#ffffff', r:44, anim:'pop' }));
    els.push(T('答案框', D.k === 'go' ? '邊動邊想' : ty === 'order' ? '記住順序' : D.ask || '跟上節奏', 750, 836, 1080, 160, 64, { when:'q', fill:'@soft', color:'@sub', bold:false, r:30, anim:'none' }), ...(tw ? tw.say.map(([a, z, text], k) => T('驚喜' + (k + 1), text, 750, 836, 1080, 160, 104, { ...TAG, one:true, r:30, anim:'pop', from:a, to:z })) : []), T('答案', q.answer, 750, 836, 1080, 160, 104, { one:true, when:'a', fill:'@accent', color:'#ffffff', r:30, anim:'pop' }),
      { id:'倒數條底', type:'rect', x:90, y:1036, w:1740, h:18, r:9, fill:'@line', when:'q', anim:'none' }, { id:'倒數條', type:'bar', x:90, y:1036, w:1740, h:18, r:9, fill:'@accent', when:'q', anim:'none' });
    add({ key:`${base}/q${i}`, kind:'q', ty, name:`${D.name} ${i + 1}`, think, ans:cfg.ans, dur:think + cfg.ans, beat:cfg.metro ? c.tempo : 0, quiet:tw && tw.quiet, last:lastQ, cues:[...(q.cues || []), ...(tw ? tw.say.map(v => [v[0], 'alert']) : [])], els, note:`規則：${val(D.rule, cfg)}\n${q.legend ? '這一題：' + q.legend.map(([k, m, m2, k2]) => `${nameOf(k)}＝${m === 'stop' ? '停住' : mvS(m, cfg)}${q.swapAt && m2 && m2 !== m ? `，對調後${mvS(m2, cfg)}` : ''}${q.swapAt && k2 ? `，中途改成${nameOf(k2)}停住` : ''}`).join('；') + '\n' : ''}${D.k === 'go' ? '動作：' + mvN(mv, cfg) + '\n' : ''}${tw ? '中途驚喜：' + tw.say.map(v => v[2]).join('、') + '\n' : ''}答案：${q.answer}\n帶領提示：${D.tip}` });
  }
  if (cfg.end) add({ key:'end', kind:'end', name:'結尾', dur:6, els:endEls(cfg) });
  for (const p of pages) applyEdits(p, cfg.edits);
  return pages;
}
function applyEdits(p, edits){ const E = edits && edits[p.key]; if (!E) return; p.els = p.els.filter(e => !(E.del || []).includes(e.id)).map(e => E.set && E.set[e.id] ? { ...e, ...E.set[e.id] } : e).concat((E.add || []).map(e => ({ ...e }))); }

function coverEls(cfg){
  const D = TYPES[cfg.types[0]], L = D.legend ? D.legend(cfg) : [], mv = L[0]?.[1] && L[0][1] !== 'stop' ? L[0][1] : moveOf(cfg, 0);
  return [{ id:'封面底', type:'rect', x:0, y:0, w:790, h:1080, fill:'@panel', anim:'none' }, M('封面人物', mvF(mv, cfg), 45, 70, 700, 940, cfg, { anim:'left' }),
    T('標題', cfg.title, 860, 170, 970, 330, 150, { align:'left', color:'@ink', anim:'up', from:.3 }), T('玩法名稱', D.name, 860, 525, 970, 140, 92, { align:'left', color:'@accent', anim:'up', from:.6 }),
    T('副標題', cfg.sub, 860, 680, 970, 90, 50, { align:'left', color:'@sub', bold:false, anim:'fade', from:.9 }), T('單位', cfg.org, 860, 880, 970, 80, 44, { align:'left', color:'@sub', bold:false, anim:'fade', from:1.1 })];
}
function endEls(cfg){
  return [{ id:'結尾底', type:'rect', x:0, y:0, w:790, h:1080, fill:'@panel', anim:'none' }, M('結尾人物', mvF('clap', cfg), 45, 70, 700, 940, cfg, { anim:'left' }),
    T('結尾標題', '今天動得真好', 860, 130, 970, 200, 140, { align:'left', color:'@ink', anim:'pop' }),
    T('結尾提問', '哪一題讓你停下腳步？\n生活中，什麼時候會\n一次做兩件事？', 860, 380, 970, 380, 78, { align:'left', color:'@accent', anim:'up', from:.5 }),
    T('結尾單位', cfg.org, 860, 850, 970, 80, 44, { align:'left', color:'@sub', bold:false, anim:'fade', from:.9 }),
    ...(MUSIC[cfg.music] ? [T('音樂出處', MUSIC[cfg.music][2] ? musicCredit(cfg.music) : `音樂：${MUSIC[cfg.music][1]}，Kevin MacLeod（incompetech.com），CC BY 4.0`, 860, 985, 1000, 50, 28, { align:'left', color:'@sub', bold:false, anim:'fade', from:1.2, vid:true })] : [])];
}
function rulePage(ty, D, cfg, gen){
  const mv = moveOf(cfg, 0), c = { ...cfg, move:mv, demo:true }, q = gen('demo', { w:1040, h:400 }, c), rule = val(D.rule, cfg);
  const els = [T('玩法名稱', D.name, 90, 40, 1740, 140, 108, { align:'left', color:'@ink', anim:'left' }), ...sidePanel(q.legend ? { ...D, legend:() => q.legend } : D, c, mv, { x:90, y:200, w:620, h:700 }, (q.hits || []).map(([i, a, z]) => [i, a + .5, z + .5]), '示範'), { id:'示範底', type:'rect', x:750, y:200, w:1080, h:430, r:36, stroke:'@line', sw:4, anim:'fade' }];
  for (const e of q.els) if (!e.ans) els.push({ ...e, id:'示範' + e.id, x:e.x + 770, y:e.y + 215, from:(e.from || 0) + .5, ...(e.to != null ? { to:e.to + .5 } : {}), when:undefined });
  if (q.stream) for (const e of q.els) if (e.ans) els.push({ ...e, id:'示範' + e.id, ans:undefined, x:e.x + 770, y:e.y + 215, from:q.think + .6 + (e.from || 0) });
  const d = q.stream ? q.think - 3.2 : q.show || 0;
  els.push(T('規則', rule, 750, 655, 1080, 110, 64, { align:'left', color:'@ink', anim:'up', from:.9 }), T('正確示範', q.answer, 750, 775, 1080, 125, 76, { color:'#ffffff', fill:'@accent', r:26, anim:'right', from:d + 4 }),
    T('提醒', cfg.pose === 'sit' ? '椅子坐穩、腳踩地。跟不上就先停，再加入' : els.some(e => e.frames && BOTH.some(k => MOVES[k].stand[0] === e.frames[0])) ? '雙手沒有扶，旁邊要有人。站不穩就改成坐著做' : '站在椅背或牆邊，方便扶。站不穩就改成坐著做', 90, 940, 1740, 90, 50, { align:'left', color:'@sub', anim:'fade', from:1.4 }));
  return { key:`rule${ty === 'light' ? 3 : ''}/${ty}/${cfg.pose}/${cfg.move}/${cfg.lv}`, kind:'rule', ty, name:D.name + '　規則', dur:d + 9, els, note:`規則：${rule}\n帶領提示：${D.tip}\n安全：椅子要穩、不要有輪子。頭暈、胸悶或疼痛就停下來。` };
}
/* 開場一頁：好處＋玩法 */
function infoPage(cfg){
  const D = TYPES[cfg.types[0]], mv = moveOf(cfg, 0), go = D.k === 'go', list = [[mvF(go ? mv : D.legend(cfg)[0]?.[1] || 'clapstep', cfg), '動身體', go ? mvN(mv, cfg) : cfg.types[0] === 'order' ? '看清楚示範' : '看清楚對照表'], [['想'], '動動腦', D.say], [mvF('clap', cfg), '一起笑', cfg.twist && cfg.lv && go ? '小心突然換動作' : '做錯沒關係']];
  return { key:`intro/${cfg.types[0]}/${cfg.pose}/${cfg.move}`, kind:'info', name:'練什麼、怎麼玩', dur:9, note:'走路時聊天、過馬路時看車，都是一次做兩件事。這是團體活動，不是診斷或治療，不要承諾療效。', els:[
    T('標題', '練習一次做兩件事', 110, 40, 1700, 150, 112, { color:'@ink', anim:'down' }),
    ...list.flatMap(([f, big, small], i) => { const x = 95 + i * 580, d = .4 + i * 1.3; return [{ id:'圖底' + (i + 1), type:'rect', x:x + 15, y:205, w:540, h:450, r:36, fill:'@panel', anim:'fade', from:d }, M('插圖' + (i + 1), f, x + 35, 215, 500, 430, cfg, { anim:'pop', from:d }),
      T('步驟' + (i + 1), big, x, 665, 570, 120, 88, { color:'@accent', anim:'up', from:d + .2 }), T('玩法' + (i + 1), small, x, 785, 570, 80, 50, { color:'@ink', bold:false, anim:'up', from:d + .3 })]; }),
    T('好處', '邊走邊聊天、過馬路看車，都用得到', 110, 910, 1700, 115, 62, { fill:'@soft', color:'@ink', r:24, anim:'fade', from:4.4 })] };
}

/* ---------- 繪圖 ---------- */
const mcv = document.createElement('canvas').getContext('2d');
const fnt = (s, b) => `${b === false ? 500 : 900} ${s}px ${FONT}`;
const cache = new Map();
/* 自動斷行並縮到放得下，PPT 也用同一個字級 */
function fitText(e){
  const k = [e.text, e.w, e.h, e.size, e.bold, e.pad, e.one].join('|'); if (cache.has(k)) return cache.get(k);
  const pad = e.pad ?? (e.fill ? 24 : 0), mw = e.w - pad * 2, out = { size:e.size, lines:[] }, LH = 1.25;
  for (let s = e.size; ; s *= .94) {
    mcv.font = fnt(s, e.bold); const L = []; let wide = false;
    for (const para of String(e.text).split('\n')) { let cur = '';
      for (const w of para.match(/[A-Za-z0-9.,'’–-]+|\s|[^\s]/gu) || ['']) {
        if (cur && mcv.measureText(cur + w).width > mw && !/^[，。、；：？！」）]$/.test(w)) { L.push(cur.trimEnd()); cur = w.trim(); } else cur += w;
        if (mcv.measureText(w).width > mw) wide = true; }
      L.push(cur); }
    if (((!wide && !(e.one && L.length > String(e.text).split('\n').length)) && (L.length === 1 ? s * 1.0 : L.length * s * LH) <= e.h * 1.06) || s < 16) { out.size = s; out.lines = L; break; }
  }
  if (cache.size > 3000) cache.clear(); cache.set(k, out); return out;
}
const LIT = { '#e0262d':'#ff6a6a', '#1f5fd0':'#5ea2ff', '#1c9a4b':'#43cf7c', '#8439b5':'#c58bf2', '#c21f26':'#ff8585', '#f0761b':'#ff9147' };   // 黑板底用較亮的顏色
const col = (v, th) => { if (!v) return v; if (v[0] !== '@') return th === THEMES.board && LIT[v] || v; return v === '@accent' ? (th === THEMES.board ? '#ff9dbb' : ACCENT) : th[v.slice(1)]; };
const inkOn = (e, th) => th === THEMES.board && e.fill === '@accent' ? '#33101c' : col(e.color || '@ink', th);
const ease = t => 1 - Math.pow(1 - t, 3), back = t => 1 + 2.4 * Math.pow(t - 1, 3) + 1.4 * Math.pow(t - 1, 2);
function rr(x, e){ x.beginPath(); x.roundRect(e.x, e.y, e.w, e.h, Math.min(e.r || 0, e.w / 2, e.h / 2)); }
function imgSize(i){ return [i.naturalWidth || i.width, i.naturalHeight || i.height]; }
let FT = 0;   // 這一頁的時間，決定動作做到第幾格
function contain(e){ const i = IMG[e.frames ? e.frames[Math.floor(FT / e.beat) % e.frames.length] : e.key]; if (!i) return null; const [w, h] = imgSize(i), s = Math.min(e.w / w, e.h / h); return { i, x:e.x + (e.w - w * s) / 2, y:e.y + (e.h - h * s) / 2, w:w * s, h:h * s }; }

function drawEl(x, e, th, prog, frac){
  if (e.type === 'text') {
    if (e.fill || e.stroke) { rr(x, e); if (e.fill) { x.fillStyle = col(e.fill, th); x.fill(); } if (e.stroke) { x.lineWidth = e.sw; x.strokeStyle = col(e.stroke, th); x.stroke(); } }
    const f = fitText(e), pad = e.pad ?? (e.fill ? 24 : 0), lh = f.size * 1.25; x.font = fnt(f.size, e.bold); x.fillStyle = inkOn(e, th); x.textBaseline = 'alphabetic'; x.textAlign = e.align || 'center';
    const tx = e.align === 'left' ? e.x + pad : e.align === 'right' ? e.x + e.w - pad : e.x + e.w / 2, y0 = e.y + e.h / 2 - (f.lines.length - 1) * lh / 2 + f.size * .37;
    f.lines.forEach((l, i) => x.fillText(l, tx, y0 + i * lh));
  } else if (e.type === 'rect') { rr(x, e); if (e.fill) { x.fillStyle = col(e.fill, th); x.fill(); } if (e.stroke) { x.lineWidth = e.sw; x.strokeStyle = col(e.stroke, th); x.stroke(); }
  } else if (e.type === 'bar') { if (frac > 0) { rr(x, { ...e, w:Math.max(e.h, e.w * frac) }); x.fillStyle = frac < .25 ? '#e0262d' : col(e.fill, th); x.fill(); }
  } else if (e.type === 'img') { const c = contain(e); if (c) { const q = e.frames && e.frames.length > 1 ? .035 * Math.max(0, 1 - FT / e.beat % 1 * 3.5) : 0; x.drawImage(c.i, c.x - c.w * q / 2, c.y + c.h * q, c.w * (1 + q), c.h * (1 - q)); } else { x.strokeStyle = th.line; x.lineWidth = 4; x.strokeRect(e.x, e.y, e.w, e.h); } }
}
/* 一頁裡會換內容的時間點：編輯與縮圖用。沒有換內容就只有一段 */
function stages(p){ const end = p.kind === 'q' ? p.think : 1e6, L = [...new Set(p.els.filter(e => e.to != null && e.when !== 'a').map(e => e.to))].sort((a, b) => a - b).filter(v => v < end - .05), o = []; for (const v of L) if (!o.length || v - o.at(-1) > .3) o.push(v); return [...o, end].map(v => v - .02); }
const visAt = (p, e, T) => { const inA = p.kind === 'q' && T >= p.think; return !(e.when === 'a' && !inA || e.when === 'q' && inA || e.to != null && T >= e.to || e.when !== 'a' && (e.from || 0) > T); };
const stillT = (p, s) => s === 'a' ? p.think + 99 : typeof s === 'number' ? s : stages(p)[0];
/* t＝這一頁經過的秒數；still＝不跑動畫（縮圖、編輯用），值為 'q' 或 'a' */
function drawPage(x, p, t, theme, still){
  const th = THEMES[theme]; FT = still ? 0 : Math.max(0, t); x.fillStyle = th.bg; x.fillRect(0, 0, VW, VH);
  const inA = still ? false : p.kind === 'q' && t >= p.think;
  if (still) { const T = stillT(p, still); for (const e of p.els) if (visAt(p, e, T)) drawEl(x, e, th, 1, 1); return; }
  for (const e of p.els) {
    if (e.when === 'a' && !inA || e.when === 'q' && inA) continue;
    const lt = (e.when === 'a' ? t - p.think : t) - (e.from || 0); if (lt < 0 || (e.to != null && t >= e.to)) continue;
    const an = e.anim || 'fade', d = an === 'none' ? 0 : .5, k = d ? Math.min(1, lt / d) : 1, z = ease(k); x.save();
    if (k < 1) { x.globalAlpha = Math.min(1, k * 2.2); const cx = e.x + e.w / 2, cy = e.y + e.h / 2;
      if (an === 'pop') { const s = Math.max(.01, back(k)); x.translate(cx, cy); x.scale(s, s); x.translate(-cx, -cy); }
      else if (an === 'up') x.translate(0, (1 - z) * 90); else if (an === 'down') x.translate(0, (z - 1) * 140);
      else if (an === 'left') x.translate((z - 1) * 220, 0); else if (an === 'right') x.translate((1 - z) * 220, 0);
    } else if (e.idle) { const a = Math.min(1, lt - d), cx = e.x + e.w / 2, cy = e.y + e.h; x.translate(cx, cy + Math.sin(lt * 2.6) * 5 * a); x.rotate(Math.sin(lt * 1.9) * .018 * a); x.translate(-cx, -cy); }
    drawEl(x, e, th, k, p.kind === 'q' ? Math.max(0, 1 - t / p.think) : 1); x.restore();
  }
}
/* ---------- 音效：播放與 MP4 共用 ---------- */
function pageSounds(p){ const s = []; if (p.kind === 'q') { s.push([.05, 'pop']); if (p.beat) for (let i = 1; i * p.beat < p.dur - .01; i++) s.push([i * p.beat, i * p.beat < p.think && !(p.quiet && i * p.beat >= p.quiet[0] && i * p.beat < p.quiet[1]) ? 'beat' : 'soft2']); else for (let i = 3; i >= 1; i--) if (p.think - i > .6) s.push([p.think - i, 'tick']); s.push(...(p.cues || []), [p.think, 'ding']); } else s.push([.05, 'soft']); return s.filter(v => v[1] !== 'soft2'); }
/* ---------- 背景音樂（檔案在 music/，要用時才載入；其餘為 Kevin MacLeod，CC BY 4.0） ---------- */
/* 第三欄有值＝本站自己編曲演奏的老歌（曲：鄧雨賢，1944 年過世；不含歌詞、不用現成錄音） */
const MUSIC = { four:['四季紅', '四季紅', 1], moon:['月夜愁', '月夜愁', 1], wang:['望春風', '望春風', 1], rain:['雨夜花', '雨夜花', 1], funk:['活潑放克', 'Funkorama'], warm:['溫暖輕快', 'Wholesome'], chill:['輕鬆自在', 'Chill Wave'], care:['無憂無慮', 'Carefree'], riley:['快樂散步', 'Life of Riley'] };
const musicCredit = k => MUSIC[k][2] ? `音樂：〈${MUSIC[k][1]}〉，鄧雨賢作曲，雙重任務動畫教案生成器重新編曲（純演奏，無歌詞）` : `Music: "${MUSIC[k][1]}" by Kevin MacLeod (incompetech.com), licensed under CC BY 4.0 https://creativecommons.org/licenses/by/4.0/ (edited to loop)`;
const bgmVol = c => c.mvol / 100 * .8;
async function bgmBuffer(ac, k){
  if (!window.BGM?.[k]) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = `music/${k}.js`; s.onload = ok; s.onerror = () => { s.remove(); no(new Error('音樂沒有載入')); }; document.head.append(s); });
  const b = atob(BGM[k].split(',')[1]), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return ac.decodeAudioData(u.buffer);
}
const duck = (g, v, at) => { g.setTargetAtTime(v * .35, at, .04); g.setTargetAtTime(v, at + .9, .25); };   // 公布答案時音樂先變小聲
function sfx(ac, out, kind, at){
  const note = (f, d, len, v, ty = 'sine') => { const o = ac.createOscillator(), g = ac.createGain(); o.type = ty; o.frequency.value = f; g.gain.setValueAtTime(0, at + d); g.gain.linearRampToValueAtTime(v, at + d + .008); g.gain.exponentialRampToValueAtTime(.0008, at + d + len); o.connect(g).connect(out); o.start(at + d); o.stop(at + d + len + .02); };
  ({ alert:() => { note(660, 0, .14, .2, 'triangle'); note(990, .12, .14, .2, 'triangle'); note(1320, .24, .3, .2, 'triangle'); }, pop:() => { note(520, 0, .12, .16, 'triangle'); note(780, .05, .12, .12, 'triangle'); }, beat:() => { note(880, 0, .09, .22, 'triangle'); }, tick:() => note(1150, 0, .05, .13, 'triangle'), ding:() => { note(784, 0, .5, .18); note(1175, .1, .7, .18); }, soft:() => { note(392, 0, .5, .1); note(587, .08, .6, .08); } })[kind]();
}
