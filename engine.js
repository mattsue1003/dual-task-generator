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
  for (const k of ['踏', '側', '膝', '坐踏', '坐伸']) { const i = IMG[k]; if (!i) continue; const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = i.naturalWidth; c.height = i.naturalHeight; x.translate(c.width, 0); x.scale(-1, 1); x.drawImage(i, 0, 0); IMG[k + '~'] = c; }   // 左右腳輪流：鏡射就是另一腳
}
/* ---------- 動作：每個動作由兩格圖輪流，跟著節拍換 ---------- */
const MOVES = {
  march:{ n:{ sit:'坐著踏步', stand:'原地踏步' }, s:'踏步', sit:['坐踏', '坐踏~'], stand:['踏', '踏~'] },
  clap:{ n:'拍手', s:'拍手', sit:['坐開', '坐拍'], stand:['開', '拍'] },
  up:{ n:'雙手舉高', s:'舉手', sit:['坐肩', '坐舉'], stand:['肩', '舉'] },
  open:{ n:'摸肩再打開', s:'打開雙手', sit:['坐肩', '坐開'], stand:['肩', '開'] },
  leg:{ n:{ sit:'輪流伸腿', stand:'輪流側點腳' }, s:{ sit:'伸腿', stand:'側點腳' }, sit:['坐伸', '坐伸~'], stand:['側', '側~'] },
  knee:{ n:'抬膝摸膝蓋', s:'摸膝蓋', stand:['膝', '膝~'] }
};
const STOP = { sit:'坐停', stand:'停' };
const by = (v, c) => typeof v === 'object' ? v[c.pose] : v, mvN = (k, c) => by(MOVES[k].n, c), mvS = (k, c) => by(MOVES[k].s, c), mvF = (k, c) => MOVES[k][c.pose] || MOVES.march[c.pose];
const movesFor = pose => Object.keys(MOVES).filter(k => MOVES[k][pose]);
const val = (v, c) => typeof v === 'function' ? v(c) : v;

const T = (id, text, x, y, w, h, size, o = {}) => ({ id, type:'text', text, x, y, w, h, size, ...o });
const P = (id, key, x, y, w, h, o = {}) => ({ id, type:'img', key, x, y, w, h, idle:1, ...o });
const M = (id, frames, x, y, w, h, c, o = {}) => ({ id, type:'img', key:frames[0], frames, beat:c.tempo, x, y, w, h, ...o });

const FLY = ['蝴蝶', '蜜蜂', '瓢蟲'], LEGS = ['大象', '馬', '牛', '獅子', '老虎', '豬', '狗', '貓', '兔子', '長頸鹿'], FRUIT = ['香蕉', '蘋果', '草莓', '番茄', '櫻桃', '檸檬', '葡萄', '柳丁'].filter(f => f !== '番茄');
const shuffle = (r, a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const some = (r, a, n) => shuffle(r, a).slice(0, n), int = (r, a, b) => a + Math.floor(r() * (b - a + 1));
/* 一排圖片，下面可以加編號 */
function rowImgs(b, keys, o = {}){ const n = keys.length, lab = o.lab ? b.h * .2 : 0, w = b.w / n, z = Math.min(w * .92, b.h - lab), y0 = (b.h - lab - z) / 2;
  return keys.flatMap((k, i) => [P(`圖${i + 1}`, k, i * w + (w - z) / 2, y0, z, z, { anim:'pop', from:i * .12, ...o.el }), ...(o.lab ? [T(`編號${i + 1}`, String(i + 1), i * w, y0 + z, w, lab, lab * .82, { color:'@accent', anim:'fade', ...o.el })] : [])]); }

/* ---------- 12 種玩法 ----------
   k:'go'  動作一直做，同時回答問題；k:'sig' 看訊號換動作（legend 是對照表）
   make(r, box, cfg) → { els, answer, sig, show?, hit? }；show＝先看幾秒再作答，hit＝對照表第幾列是答案 */
const TOPICS = { 水果:'芭樂、鳳梨、西瓜', 蔬菜:'高麗菜、空心菜、蘿蔔', 會飛的動物:'麻雀、蝴蝶、蜻蜓', 廚房裡的東西:'鍋子、菜刀、碗', 交通工具:'公車、火車、機車', 台灣小吃:'蚵仔煎、肉圓、碗粿', 紅色的東西:'蘋果、消防車、辣椒', 圓形的東西:'時鐘、盤子、輪胎', 冬天會用到的東西:'棉被、圍巾、暖暖包', 出門要帶的東西:'鑰匙、錢包、手機', 台灣的縣市:'宜蘭、嘉義、花蓮', 運動項目:'游泳、桌球、健走', 早餐吃的東西:'豆漿、飯糰、蛋餅', 浴室裡的東西:'毛巾、牙刷、肥皂', 會叫的動物:'公雞、小狗、青蛙', 家人的稱呼:'阿公、姑姑、表哥' };
const TYPES = {
  calc:{ k:'go', name:'邊動邊算', cue:'動作不要停，算出答案', rule:'身體一直動，嘴巴說出答案', say:'說出答案', tip:'算不出來沒關係，先把動作做穩。可以請會的人先小聲說。',
    make(r, b, c){ let q, a; if (c.lv === 0) { const x = int(r, 1, 5), y = int(r, 1, 5); q = `${x} + ${y}`; a = x + y; } else if (c.lv === 1) { const x = int(r, 11, 39), y = int(r, 2, 9); if (r() < .5) { q = `${x} + ${y}`; a = x + y; } else { q = `${x} − ${y}`; a = x - y; } } else { const x = int(r, 21, 69), y = int(r, 11, 29), z = int(r, 3, 9); q = `${x} + ${y} − ${z}`; a = x + y - z; }
      return { els:[T('算式', q, 0, 0, b.w, b.h, b.h * .62, { one:true, color:'@ink', anim:'pop' })], answer:String(a), sig:q }; } },
  count:{ k:'go', name:'邊動邊數', cue:'動作不要停，數一數', rule:'身體一直動，數出有幾個', say:'說出有幾個', tip:'數的時候不要用手指，改用眼睛數，手腳繼續動。',
    make(r, b, c){ const kinds = some(r, FRUIT, c.lv + 1 > 2 ? 3 : 2), n = [6, 10, 14][c.lv], hi = [4, 6, 6][c.lv], k = int(r, 2, hi), rest = kinds.slice(1), list = shuffle(r, [...Array(k).fill(kinds[0]), ...Array.from({ length:n - k }, (_, i) => rest[i % rest.length])]);
      const qh = b.h * .24, cols = n / 2, z = Math.min(b.w / cols, (b.h - qh) / 2) * .94, cw = Math.min(b.w / cols, z * 1.25);
      return { els:[T('問題', `${kinds[0]}有幾個？`, 0, 0, b.w, qh * .9, qh * .72, { color:'@accent', anim:'down' }), ...list.map((f, i) => P('水果' + (i + 1), f, b.w / 2 + (i % cols - cols / 2) * cw + (cw - z) / 2, qh + Math.floor(i / cols) * (b.h - qh) / 2, z, z, { anim:'pop', from:i * .04 }))], answer:`${k} 個`, sig:kinds[0] + k }; } },
  odd:{ k:'go', name:'找不一樣', cue:'動作不要停，找出不同類的', rule:'身體一直動，說出哪個不同類', say:'說出不同類的', tip:'答完可以追問：為什麼它不一樣？說得出道理就算對。',
    make(r, b, c){ let G, why; if (c.lv < 2) { G = r() < .5 ? [LEGS, FRUIT, '只有它是水果'] : [FRUIT, LEGS, '只有它是動物']; } else G = r() < .5 ? [LEGS, FLY, '只有它會飛'] : [FLY, LEGS, '只有它不會飛'];
      why = G[2]; const n = c.lv ? 4 : 3, o = pick(r, G[1]), keys = shuffle(r, [...some(r, G[0], n - 1), o]), cols = n === 4 ? 2 : 3, rows = n === 4 ? 2 : 1, z = Math.min(b.w / cols, b.h / rows) * .94, i0 = keys.indexOf(o), pos = i => [b.w / 2 + (i % cols - cols / 2) * Math.min(b.w / cols, z * 1.5) + (Math.min(b.w / cols, z * 1.5) - z) / 2, Math.floor(i / cols) * b.h / rows + (b.h / rows - z) / 2], [rx, ry] = pos(i0);
      return { els:[...keys.map((k, i) => P('圖' + (i + 1), k, ...pos(i), z, z, { anim:'pop', from:i * .1 })), { id:'圈選', type:'rect', x:rx - 8, y:ry - 4, w:z + 16, h:z + 8, r:36, stroke:'@accent', sw:12, ans:true, anim:'pop' }], answer:`${o}，${why}`, sig:keys.join('') }; } },
  memory:{ k:'go', name:'邊動邊記', cue:c => '先記住順序，再回答', rule:'身體一直動，記住圖片的順序', say:'說出記得的圖', tip:'圖片消失以後才問問題。可以教大家邊看邊小聲唸。',
    make(r, b, c){ const own = c.pics || [], n = c.lv === 2 ? 4 : 3, base = [...LEGS.slice(0, 8), ...FRUIT], pool = own.length >= n ? own.map(p => p.name) : [...own.map(p => p.name), ...base], keys = some(r, [...new Set(pool)], n), i = int(r, 0, n - 1), show = [6, 5, 5][c.lv];
      return { show, els:[...rowImgs(b, keys.map(k => own.find(p => p.name === k)?.key || k), { lab:true, el:{ to:show } }), T('問題', `第 ${i + 1} 個\n是什麼？`, 0, 0, b.w, b.h, b.h * .3, { color:'@ink', anim:'pop', from:show })], answer:keys[i], sig:keys.join('') + i }; } },
  back:{ k:'go', name:'數字倒著唸', cue:c => c.lv === 2 ? '記住數字，倒著唸' : '動作不要停，倒著唸', rule:'身體一直動，把數字倒過來唸', say:'倒著唸出來', tip:'從兩個數字開始最剛好。全班一起唸，節奏更穩。',
    make(r, b, c){ const n = [3, 4, 5][c.lv], d = some(r, [1, 2, 3, 4, 5, 6, 7, 8, 9], n), hide = c.lv === 2 ? 4 : null;
      return { show:hide || 0, els:[T('數字', d.join(' '), 0, 0, b.w, b.h, b.h * .6, { one:true, color:'@ink', anim:'pop', ...(hide ? { to:hide } : {}) }), ...(hide ? [T('問題', '倒著唸', 0, 0, b.w, b.h, b.h * .4, { color:'@accent', anim:'pop', from:hide })] : [])], answer:[...d].reverse().join(' '), sig:d.join('') }; } },
  seq:{ k:'go', name:'下一個數字', cue:'動作不要停，說出下一個數字', rule:'身體一直動，找出規律往下數', say:'說出下一個數字', tip:'答對以後，可以請大家照規律再往下數三個。',
    make(r, b, c){ const st = pick(r, [[1, 2, 5, 10], [3, 4, -1, -2], [-3, -4, 6, 7]][c.lv]), a = st < 0 ? int(r, [0, 20, 40][c.lv], [0, 40, 80][c.lv]) : c.lv === 0 ? st * int(r, 1, 4) : int(r, 2, 20), L = [0, 1, 2, 3].map(i => a + st * i), w = b.w / 4, z = Math.min(w * .9, b.h * .62);
      return { els:[...L.slice(0, 3).map((v, i) => T('數字' + (i + 1), String(v), i * w + (w - z) / 2, (b.h - z) / 2, z, z, z * .56, { fill:'@bg', stroke:'@line', sw:4, r:z * .18, pad:8, color:'@ink', anim:'pop', from:i * .3 })), T('空格', '？', 3 * w + (w - z) / 2, (b.h - z) / 2, z, z, z * .66, { fill:'@accent', color:'#ffffff', r:z * .18, pad:8, anim:'pop', from:.9 })], answer:String(L[3]), sig:L.join() }; } },
  fluent:{ k:'go', name:'邊動邊說', cue:'動作不要停，說出來', rule:'身體一直動，說出同一類的東西', say:'說出同一類的', tip:'沒有標準答案，說得通就算對。可以一人說一個接下去。',
    make(r, b, c){ const t = pick(r, Object.keys(TOPICS)), n = [2, 3, 5][c.lv];
      return { els:[T('數量', `說出 ${n} 種`, 0, 0, b.w, b.h * .34, b.h * .22, { color:'@accent', anim:'down' }), T('題目', t, 0, b.h * .32, b.w, b.h * .62, b.h * .42, { color:'@ink', anim:'pop', from:.2 })], answer:'例如：' + TOPICS[t], sig:t }; } },
  light:{ k:'sig', name:'紅綠燈', cue:c => c.lv === 2 ? '紅燈動、綠燈停' : '綠燈動、紅燈停', rule:c => c.lv === 2 ? '反過來：看到紅燈才動，綠燈要停' : '看到綠燈就動，看到紅燈就停', say:'換動作', tip:'停的時候要站穩或坐穩。熟練後選「挑戰」，規則會反過來。',
    legend:c => c.lv === 2 ? [['紅燈', null], ['綠燈', 'stop']] : [['綠燈', null], ['紅燈', 'stop']],
    make(r, b, c){ const g = r() < .5, z = b.h, go = g !== (c.lv === 2); return { els:[P('燈號', g ? '綠燈' : '紅燈', (b.w - z) / 2, 0, z, z, { anim:'pop' })], answer:go ? `繼續${mvS(c.move, c)}` : '停住不動', hit:go ? 0 : 1, sig:'' + g }; } },
  sort:{ k:'sig', name:'看圖換動作', cue:'看到什麼，就做什麼動作', rule:c => c.lv === 2 ? '先分三類，再做對應的動作' : '看到動物和水果，做不同的動作', say:'做對應的動作', tip:'先把對照表一起做兩次再開始。做錯了笑一笑，下一題再來。',
    legend:c => c.lv === 2 ? [['會飛的', 'open'], ['四隻腳', 'clap'], ['水果', 'up']] : [['動物', 'clap'], ['水果', 'up']],
    make(r, b, c){ const G = c.lv === 2 ? [FLY, LEGS, FRUIT] : [LEGS, FRUIT], i = int(r, 0, G.length - 1), k = pick(r, G[i]), z = Math.min(b.h, b.w); return { els:[P('圖片', k, (b.w - z) / 2, (b.h - z) / 2, z, z, { anim:'pop' })], answer:mvS(this.legend(c)[i][1], c), hit:i, sig:k }; } },
  code:{ k:'sig', name:'數字變動作', cue:'看數字，照順序做動作', rule:'每個數字是一個動作，照順序做', say:'照順序做', tip:'每個數字做一下就好。先慢慢做，再慢慢加快。',
    legend:() => [['1', 'clap'], ['2', 'up'], ['3', 'march']],
    make(r, b, c){ const n = [2, 3, 4][c.lv], d = []; while (d.length < n) { const v = int(r, 1, 3); if (d.at(-1) !== v) d.push(v); } const w = b.w / n, z = Math.min(w * .9, b.h * .7);
      return { els:d.map((v, i) => T('數字' + (i + 1), String(v), i * w + (w - z) / 2, (b.h - z) / 2, z, z, z * .74, { fill:'@accent', color:'#ffffff', r:z * .2, pad:8, anim:'pop', from:i * .25 })), answer:d.map(v => mvS(this.legend()[v - 1][1], c)).join('、'), sig:d.join('') }; } },
  three:{ k:'sig', name:'逢三拍手', cue:c => c.lv === 2 ? '3 的倍數或有 3，就拍手' : '3 的倍數，就拍手', rule:c => c.lv === 2 ? '看到 3 的倍數，或有 3 的數字就拍手' : '看到 3 的倍數就拍手，其他照常踏步', say:'拍手或踏步', tip:'開始前先一起唸：3、6、9、12。也可以大家輪流報數來玩。',
    legend:c => [[c.lv === 2 ? '倍數或有 3' : '3 的倍數', 'clap'], ['其他數字', 'march']],
    make(r, b, c){ const hi = [12, 30, 60][c.lv], y = v => v % 3 === 0 || c.lv === 2 && String(v).includes('3'), all = Array.from({ length:hi }, (_, i) => i + 1), w = r() < .5, n = pick(r, all.filter(v => y(v) === w)); return { els:[T('數字', String(n), 0, 0, b.w, b.h, b.h * .9, { color:'@ink', anim:'pop' })], answer:w ? '拍手' : '踏步', hit:w ? 0 : 1, sig:'' + n }; } },
  order:{ k:'sig', name:'記住動作順序', cue:'先看，再照順序做一次', rule:'先看完動作，再照順序做一次', say:'照順序做', tip:'可以邊看邊小聲說動作名稱，比較好記。',
    legend:() => [],
    make(r, b, c){ const n = [2, 3, 4][c.lv], K = ['march', 'clap', 'up', 'open', 'leg'], d = some(r, K, n), s = 2.2, show = n * s + .3, w = b.w / n;
      return { show, els:[...d.flatMap((k, i) => [M('動作' + (i + 1), mvF(k, c), (b.w - b.h * .8) / 2, 0, b.h * .8, b.h * .82, c, { from:i * s, to:(i + 1) * s, anim:'pop' }), T('名稱' + (i + 1), `${i + 1}. ${mvS(k, c)}`, 0, b.h * .83, b.w, b.h * .17, b.h * .14, { color:'@accent', from:i * s, to:(i + 1) * s, anim:'fade' })]), T('換你', '換你做一次', 0, 0, b.w, b.h, b.h * .28, { color:'@ink', from:show, anim:'pop', when:'q' }),
        ...d.map((k, i) => M('答案圖' + (i + 1), mvF(k, c), i * w, (b.h - Math.min(b.h, w * 1.28)) / 2, w, Math.min(b.h, w * 1.28), c, { ans:true, anim:'pop', from:i * .25 }))], answer:d.map(k => mvS(k, c)).join('、'), sig:d.join('') }; } }
};

/* ---------- 組頁面 ---------- */
function whoAt(cfg, i){ if (cfg.who === 'teams') return cfg.teams[i % cfg.teams.length]; if (cfg.who === 'names' && cfg.names.length) return cfg.names[i % cfg.names.length]; return ''; }
const moveOf = (cfg, i) => cfg.move !== 'mix' ? cfg.move : movesFor(cfg.pose)[i % movesFor(cfg.pose).length];
/* 左邊：一直示範的動作，或「看到什麼做什麼」對照表 */
function sidePanel(D, cfg, mv, B, hit, tag = ''){
  const els = [{ id:tag + '動作底', type:'rect', x:B.x, y:B.y, w:B.w, h:B.h, r:36, fill:'@panel', anim:'none' }], L = D.legend ? D.legend(cfg) : null;
  if (!L || !L.length) { const f = L ? [cfg.pose === 'sit' ? '坐' : '想'] : mvF(mv, cfg), lh = B.h * .13; els.push(M(tag + '示範動作', f, B.x + 16, B.y + 20, B.w - 32, B.h - lh - 32, cfg, { anim:'none' }), T(tag + '動作名稱', L ? '看清楚，記下來' : '一直' + mvN(mv, cfg), B.x + 16, B.y + B.h - lh - 8, B.w - 32, lh, lh * .56, { color:'@accent', anim:'none' })); return els; }
  const h = B.h / L.length; L.forEach(([k, m], i) => { const y = B.y + i * h, iw = Math.min(B.w * .5, h * .8), pic = IMG[k], f = m === 'stop' ? [STOP[cfg.pose]] : mvF(m || mv, cfg), tx = B.x + iw + 14, tw = B.w - iw - 34;
    if (i) els.push({ id:`${tag}分隔${i}`, type:'rect', x:B.x + 30, y:y - 2, w:B.w - 60, h:4, fill:'@line', anim:'none' });
    els.push(M(`${tag}對照動作${i + 1}`, f, B.x + 14, y + 14, iw, h - 28, cfg, { anim:'none' }));
    if (pic) els.push(P(`${tag}對照圖${i + 1}`, k, tx, y + h * .12, tw, h * .46, { anim:'none', idle:0 })); else els.push(T(`${tag}對照字${i + 1}`, k, tx, y + h * .14, tw, h * .42, Math.min(h * .3, k.length < 2 ? 130 : 76), { one:true, color:'@ink', anim:'none' }));
    els.push(T(`${tag}對照名${i + 1}`, m === 'stop' ? '停住' : mvS(m || mv, cfg), tx, y + h * .58, tw, h * .28, Math.min(h * .2, 58), { color:'@accent', anim:'none' }));
    if (hit === i) els.push({ id:tag + '對照圈', type:'rect', x:B.x + 6, y:y + 6, w:B.w - 12, h:h - 12, r:32, stroke:'@accent', sw:12, when:'a', anim:'pop' }); });
  return els;
}
function buildDeck(cfg){
  const pages = [], add = p => (pages.push(p), p), ty = cfg.types[0], D = TYPES[ty], used = [];
  const gen = (tag, box, c = cfg) => { let q; for (let k = 0; k < 20; k++) { q = D.make(rng(`${cfg.seed}/${ty}/${cfg.lv}/${tag}/${k}`), box, c); if (!used.slice(ty === 'light' ? -99 : -5).includes(q.sig) || ty === 'light') break; } used.push(q.sig); return q; };
  const base = `${cfg.seed}/${ty}/${cfg.pose}/${cfg.move}/${cfg.lv}`;
  if (cfg.cover) add({ key:'cover/' + ty, kind:'cover', name:'封面', dur:5, els:coverEls(cfg) });
  if (cfg.info) add(infoPage(cfg));
  if (cfg.rules) add(rulePage(ty, D, cfg, gen));
  for (let i = 0; i < cfg.count; i++) {
    const mv = moveOf(cfg, i), c = { ...cfg, move:mv }, box = { w:1080, h:620 }, q = gen('q' + i, box, c), who = whoAt(cfg, i), think = cfg.sec + (q.show || 0), els = [
      T('玩法', val(D.cue, cfg), 90, 40, 1240, 104, 66, { align:'left', color:'@ink', anim:'none' }), T('題號', `${i + 1} / ${cfg.count}`, 1640, 46, 190, 92, 46, { align:'right', color:'@sub', anim:'none', bold:false }),
      ...sidePanel(D, c, mv, { x:90, y:170, w:620, h:836 }, q.hit)];
    for (const e of q.els) els.push({ ...e, x:e.x + 750, y:e.y + 180, ...(e.ans ? { when:'a', ans:undefined } : e.when ? {} : ty === 'order' ? { when:'q' } : {}) });
    if (who) els.push(T('輪到誰', who, 1340, 48, 290, 88, 48, { fill:'@accent', color:'#ffffff', r:44, anim:'pop' }));
    els.push(T('答案框', D.k === 'go' ? '邊動邊想' : ty === 'order' ? '記住順序' : '動起來', 750, 836, 1080, 160, 64, { when:'q', fill:'@soft', color:'@sub', bold:false, r:30, anim:'none' }), T('答案', q.answer, 750, 836, 1080, 160, 104, { one:true, when:'a', fill:'@accent', color:'#ffffff', r:30, anim:'pop' }),
      { id:'倒數條底', type:'rect', x:90, y:1036, w:1740, h:18, r:9, fill:'@line', when:'q', anim:'none' }, { id:'倒數條', type:'bar', x:90, y:1036, w:1740, h:18, r:9, fill:'@accent', when:'q', anim:'none' });
    add({ key:`${base}/q${i}`, kind:'q', ty, name:`${D.name} ${i + 1}`, think, ans:cfg.ans, dur:think + cfg.ans, beat:cfg.metro ? cfg.tempo : 0, els, note:`規則：${val(D.rule, cfg)}\n${D.k === 'go' ? '動作：' + mvN(mv, cfg) + '\n' : ''}答案：${q.answer}\n帶領提示：${D.tip}` });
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
    ...(MUSIC[cfg.music] ? [T('音樂出處', `音樂：${MUSIC[cfg.music][1]}，Kevin MacLeod（incompetech.com），CC BY 4.0`, 860, 985, 1000, 50, 28, { align:'left', color:'@sub', bold:false, anim:'fade', from:1.2, vid:true })] : [])];
}
function rulePage(ty, D, cfg, gen){
  const mv = moveOf(cfg, 0), c = { ...cfg, move:mv }, q = gen('demo', { w:1040, h:400 }, c), rule = val(D.rule, cfg);
  const els = [T('玩法名稱', D.name, 90, 40, 1740, 140, 108, { align:'left', color:'@ink', anim:'left' }), ...sidePanel(D, c, mv, { x:90, y:200, w:620, h:700 }, null, '示範'), { id:'示範底', type:'rect', x:750, y:200, w:1080, h:430, r:36, stroke:'@line', sw:4, anim:'fade' }];
  for (const e of q.els) if (!e.ans) els.push({ ...e, id:'示範' + e.id, x:e.x + 770, y:e.y + 215, from:(e.from || 0) + .5, ...(e.to != null ? { to:e.to + .5 } : {}), when:undefined });
  const d = q.show || 0;
  els.push(T('規則', rule, 750, 655, 1080, 110, 64, { align:'left', color:'@ink', anim:'up', from:.9 }), T('正確示範', q.answer, 750, 775, 1080, 125, 76, { color:'#ffffff', fill:'@accent', r:26, anim:'right', from:d + 4 }),
    T('提醒', cfg.pose === 'sit' ? '椅子坐穩、腳踩地。跟不上就先停，再加入' : '站在椅背或牆邊，方便扶。站不穩就改成坐著做', 90, 940, 1740, 90, 50, { align:'left', color:'@sub', anim:'fade', from:1.4 }));
  return { key:`rule/${ty}/${cfg.pose}/${cfg.move}/${cfg.lv}`, kind:'rule', ty, name:D.name + '　規則', dur:d + 9, els, note:`規則：${rule}\n帶領提示：${D.tip}\n安全：椅子要穩、不要有輪子。頭暈、胸悶或疼痛就停下來。` };
}
/* 開場一頁：好處＋玩法 */
function infoPage(cfg){
  const D = TYPES[cfg.types[0]], mv = moveOf(cfg, 0), go = D.k === 'go', list = [[mvF(go || cfg.types[0] === 'light' ? mv : 'march', cfg), '動身體', go ? mvN(mv, cfg) : cfg.types[0] === 'order' ? '看清楚示範' : '看清楚對照表'], [['想'], '動動腦', D.say], [mvF('clap', cfg), '一起笑', '做錯沒關係']];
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
/* t＝這一頁經過的秒數；still＝不跑動畫（縮圖、編輯用），值為 'q' 或 'a' */
function drawPage(x, p, t, theme, still){
  const th = THEMES[theme]; FT = still ? 0 : Math.max(0, t); x.fillStyle = th.bg; x.fillRect(0, 0, VW, VH);
  const inA = still ? still === 'a' : p.kind === 'q' && t >= p.think;
  for (const e of p.els) {
    if (e.when === 'a' && !inA || e.when === 'q' && inA) continue;
    if (still) { if (e.to != null && e.from > 0) continue; drawEl(x, e, th, 1, 1); continue; }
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
function pageSounds(p){ const s = []; if (p.kind === 'q') { s.push([.05, 'pop']); if (p.beat) for (let i = 1; i * p.beat < p.dur - .01; i++) s.push([i * p.beat, i * p.beat < p.think ? 'beat' : 'soft2']); else for (let i = 3; i >= 1; i--) if (p.think - i > .6) s.push([p.think - i, 'tick']); s.push([p.think, 'ding']); } else s.push([.05, 'soft']); return s.filter(v => v[1] !== 'soft2'); }
/* ---------- 背景音樂（Kevin MacLeod，CC BY 4.0；檔案在 music/，要用時才載入） ---------- */
const MUSIC = { funk:['活潑放克', 'Funkorama'], warm:['溫暖輕快', 'Wholesome'], chill:['輕鬆自在', 'Chill Wave'] };
const musicCredit = k => `Music: "${MUSIC[k][1]}" by Kevin MacLeod (incompetech.com), licensed under CC BY 4.0 https://creativecommons.org/licenses/by/4.0/ (edited to loop)`;
const bgmVol = c => c.mvol / 100 * .8;
async function bgmBuffer(ac, k){
  if (!window.BGM?.[k]) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = `music/${k}.js`; s.onload = ok; s.onerror = () => { s.remove(); no(new Error('音樂沒有載入')); }; document.head.append(s); });
  const b = atob(BGM[k].split(',')[1]), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return ac.decodeAudioData(u.buffer);
}
const duck = (g, v, at) => { g.setTargetAtTime(v * .35, at, .04); g.setTargetAtTime(v, at + .9, .25); };   // 公布答案時音樂先變小聲
function sfx(ac, out, kind, at){
  const note = (f, d, len, v, ty = 'sine') => { const o = ac.createOscillator(), g = ac.createGain(); o.type = ty; o.frequency.value = f; g.gain.setValueAtTime(0, at + d); g.gain.linearRampToValueAtTime(v, at + d + .008); g.gain.exponentialRampToValueAtTime(.0008, at + d + len); o.connect(g).connect(out); o.start(at + d); o.stop(at + d + len + .02); };
  ({ pop:() => { note(520, 0, .12, .16, 'triangle'); note(780, .05, .12, .12, 'triangle'); }, beat:() => { note(880, 0, .09, .22, 'triangle'); }, tick:() => note(1150, 0, .05, .13, 'triangle'), ding:() => { note(784, 0, .5, .18); note(1175, .1, .7, .18); }, soft:() => { note(392, 0, .5, .1); note(587, .08, .6, .08); } })[kind]();
}
