// A29（a29_yaki_sadame v1.1 §5・絵 yakitori_e_v4・司さん 11-29「やきとりのやつに押す方が自然ならそうしろ」）
// 点の行の［焼鳥］＝やきとりの人の行で押す（何人でも・もう1回で外す）の画面の自己確認。node gamen_a29-e2e.cjs <作業木> [--self] [--chromium] [--dry]
// 形は gamen_e2-e2e.cjs の写し：本物の taikyoku.html に sb()／rpc() だけ差し替えた gamen-core を噛ませる（倉庫へは行かない）。
// mj_read・mj_write は★この台の中の偽の倉庫★＝lib の applyOps＋倉庫の門（open・new）。お金は「印なしの回」と「印ありの回」の一覧の pt の差を手で数えた値と比べる。
// 壊し（--self）は配る中身の字を1か所ずつ書き換える（作業木は触らない）・壊しごとに効く試しだけ回す（ONLY）。
const http = require('http'), fs = require('fs'), path = require('path'), { pathToFileURL } = require('url');
const ROOT = path.resolve(process.argv[2]);
const SELF = process.argv.includes('--self');
const DRY = process.argv.includes('--dry');
const CHROMIUM = process.argv.includes('--chromium');
const pw = DRY ? null : require(require.resolve('playwright', { paths: ['C:/Users/zeroa/Exally-test'] }));
const MT = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const STUB = `export * from '/js/__core_real.mjs';
export async function needLogin(cb) { cb({ id: window.__uid }); }
export async function currentUser() { return { id: window.__uid, email: 'u@example.invalid' }; }
async function call(fn, args) {
  try {
    const r = await fetch('/__rpc', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ fn, args, dev: window.__dev, uid: window.__uid }) });
    return await r.json();
  } catch (e) { return { data: null, error: { message: String((e && e.message) || e) } }; }
}
export async function rpcRaw(fn, args) { return await sb().rpc(fn, args); }
export function sb() { return { auth: { onAuthStateChange() {} }, rpc: call }; }
export async function rpc(fn, args) {
  if (navigator.onLine === false) return { ok: false, err: 'offline' };
  const r = await call(fn, args);
  if (r.error) { const st = r.status || 0; if (st === 401 || st === 403) return { ok: false, err: 'mj_session' }; if (!st) return { ok: false, err: 'net' }; return { ok: false, err: 'server', detail: r.error.message, status: st }; }
  const d = r.data;
  if (!d || typeof d !== 'object') return { ok: false, err: 'server', detail: '返しが object でない' };
  return d;
}
export function showLogin(cb) { window.__login = (window.__login || 0) + 1; window.__loginCb = cb; }
`;

let mutate = null;
let LIB = null, RL = null;
const RS = {};          // 名 → rules（yk＝やきとり＋飛び賞・ykt＝やきとりだけ・off＝やきとりなし）
const DB = new Map();   // rid → { kind, name, rules, closed, read_ver, st, results, frozen, offOnWrite }
const LOG = [];
const clone = (x) => JSON.parse(JSON.stringify(x));
const NOW = () => new Date().toISOString();
const M4 = ['m1', 'm2', 'm3', 'm4'];
const base = () => [
  { op: 'member_add', member_id: 'm1', name: '山田' }, { op: 'member_add', member_id: 'm2', name: '鈴木' },
  { op: 'member_add', member_id: 'm3', name: '佐藤' }, { op: 'member_add', member_id: 'm4', name: '高橋' }, { op: 'member_add', member_id: 'm5', name: '伊藤' },
  { op: 'session_add', session_id: 's1', date: '2026-11-29', rate: 100 }, { op: 'table_add', table_id: 't1', session_id: 's1', label: '卓1' },
  { op: 'table_seats', table_id: 't1', seats: M4 },
];
const HS = (id, cells, yr) => ({ op: 'hanchan_start', hanchan_id: id, table_id: 't1', seats: M4, cells, ...(yr ? { yaki_r: yr } : {}) });
const opt = (rules) => ({ roomRules: rules, now: NOW(), role: 'kan' });
function mkRoom(rid, ops, rn = 'yk', after) {
  const rules = RS[rn];
  let st = LIB.emptyState(); st.rules = rules;
  for (const o of ops) { const r = LIB.applyOps(st, [o], opt(rules)); if (!r.ok) throw new Error('台の op が弾かれた ' + JSON.stringify(o) + ' ' + JSON.stringify(r.res)); st = r.state; }
  if (after) after(st);
  DB.set(rid, { kind: 'shared', name: '会' + rid, rules, closed: false, read_ver: 1, st, results: new Map(), frozen: null, offOnWrite: null });
  return st;
}
function dbApply(rid, ops) { const R = DB.get(rid); const r = LIB.applyOps(R.st, ops, opt(R.rules)); if (!r.ok) throw new Error('dbApply ' + JSON.stringify(r.res)); R.st = r.state; R.st.rules = R.rules; R.read_ver++; }
function freeze(rid) { const R = DB.get(rid); R.frozen = { st: clone(R.st), read_ver: R.read_ver }; }
const stOut = (st) => { const o = clone(st); delete o.rules; delete o.needs_upload; return o; };
function mjRead(uid, a) {
  const R = DB.get(a.p_room_id);
  if (!R) return { ok: false, err: 'gone' };
  const v = R.frozen || { st: R.st, read_ver: R.read_ver };
  const since = a.p_args && a.p_args.since;
  if (since === v.read_ver) return { ok: true, same: true, read_ver: v.read_ver };
  return { ok: true, read_ver: v.read_ver, room: { kind: R.kind, name: R.name, role: 'kan', owner: true, closed: R.closed, rules: R.rules }, st: stOut(v.st) };
}
function guard(R, ops) {
  for (const o of ops) {
    if (o.op !== 'hanchan_start') continue;
    const ch = LIB.tableChain(R.st, o.table_id);
    const hs = R.st.hanchans.filter((h) => ch.includes(h.table_id));
    const open = hs.find((h) => !h.voided && h.cells.some((v) => v === null));
    if (open) return { ok: false, err: 'conflict', at: { what: 'open', hanchan_id: open.hanchan_id } };
    if (o.seen_n !== undefined && hs.length > o.seen_n) return { ok: false, err: 'conflict', at: { what: 'new', hanchan_id: hs[hs.length - 1].hanchan_id } };
  }
  return null;
}
function mjWrite(uid, a) {
  const R = DB.get(a.p_room_id);
  if (!R) return { ok: false, err: 'gone' };
  R.frozen = null;
  if (R.offOnWrite) { dbApply(a.p_room_id, R.offOnWrite); R.offOnWrite = null; } // 書く直前に別の端末が人を消した（写しは古い＝倉庫が bad seats）
  if (R.results.has(a.p_op_id)) return R.results.get(a.p_op_id);
  const g = guard(R, a.p_ops);
  if (g) return g;
  const r = LIB.applyOps(R.st, a.p_ops, opt(R.rules));
  if (!r.ok) return r.res;
  R.st = r.state; R.st.rules = R.rules; R.read_ver++;
  const res = { ok: true, read_ver: R.read_ver }; R.results.set(a.p_op_id, res); return res;
}
const sleep = (ms) => new Promise((s) => setTimeout(s, ms));
const srv = DRY ? null : http.createServer(async (q, r) => {
  let u = decodeURIComponent(q.url.split('?')[0]);
  if (u === '/__rpc') {
    let body = ''; try { for await (const c of q) body += c; } catch (_) { return; }
    const { fn, args, dev, uid } = JSON.parse(body);
    const send = (o, status = 200) => { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify({ data: o, error: null, status })); };
    if (fn === 'mj_read') { LOG.push({ dev, fn }); send(mjRead(uid, args)); return; }
    if (fn === 'mj_write') { const e = { dev, fn, op_id: args.p_op_id, ops: clone(args.p_ops) }; LOG.push(e); e.res = mjWrite(uid, args); send(e.res); return; }
    send({ ok: false, err: 'stub' }); return;
  }
  if (u === '/js/gamen-core.mjs') { r.writeHead(200, { 'content-type': MT['.mjs'] }); r.end(STUB); return; }
  if (u === '/js/__core_real.mjs') u = '/js/gamen-core.mjs';
  if (u === '/js/sw-reg.js') { r.writeHead(200, { 'content-type': MT['.js'] }); r.end(''); return; }
  if (u === '/') u = '/index.html';
  const f = path.join(ROOT, u.replace(/^\/+/, ''));
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; }
  const ext = path.extname(f);
  if (ext === '.png') { r.writeHead(200, { 'content-type': MT[ext] }); r.end(fs.readFileSync(f)); return; }
  let b = fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
  if (mutate && f.replace(/\\/g, '/').endsWith(mutate.file)) { if (!b.includes(mutate.from)) { console.log('✗ 壊しの字が無い ' + mutate.from); process.exit(2); } b = b.replace(mutate.from, mutate.to); }
  r.writeHead(200, { 'content-type': MT[ext] || 'text/plain' }); r.end(b);
});
async function run(br, port) {
  let pass = 0, fail = 0; const bad = [];
  const ok = (name, c, info) => { if (c) pass++; else { fail++; bad.push(name + (info !== undefined ? '  ' + JSON.stringify(info) : '')); } };
  DB.clear(); LOG.length = 0;
  const ctxs = [];
  const device = async (dev, uid, seed) => {
    const ctx = await br.newContext({ viewport: { width: 390, height: 844 } }); ctxs.push(ctx);
    await ctx.addInitScript(([dev, uid, seed]) => {
      window.__dev = dev; window.__uid = uid;
      if (!localStorage.getItem('__seeded')) { for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)); localStorage.setItem('__seeded', '1'); }
    }, [dev, uid, seed]);
    const pg = await ctx.newPage(); pg.setDefaultTimeout(SELF ? 6000 : 30000);
    pg.on('pageerror', (e) => bad.push('頁の例外 ' + dev + ': ' + String(e.message || e).slice(0, 200)));
    pg.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_INTERNET_DISCONNECTED/.test(m.text())) bad.push('頁の console ' + dev + ': ' + m.text().slice(0, 200)); });
    return { pg, ctx };
  };
  const ctlRoom = (rid) => ({ room_id: rid, kind: 'shared', name: '会' + rid, role: 'kan', owner: true, rules: DB.get(rid).rules, at: 1 });
  const seedOf = (uid, rid) => ({ ['mj-rooms:' + uid]: [ctlRoom(rid)], ['mj-room:' + uid + ':' + rid]: clone(DB.get(rid).st), ['mj-synced:' + uid + ':' + rid]: '1' });
  const dev = async (name, rid) => { const A = await device(name, 'u1', seedOf('u1', rid)); await A.pg.goto(`http://127.0.0.1:${port}/taikyoku.html?room=${rid}`); await A.pg.waitForSelector('#vRoom .r-top', { timeout: 8000 }); return A; };
  const txt = (pg, s) => pg.evaluate((x) => { const e = document.querySelector(x); return e ? e.textContent : null; }, s);
  const has = async (pg, s) => !!(await pg.$(s));
  const writes = (d) => LOG.filter((x) => x.dev === d && x.fn === 'mj_write');
  const opsOf = (d, name) => writes(d).flatMap((w) => w.ops).filter((o) => o.op === name);
  const waitFor = async (fn, ms, step = 100) => { const t0 = Date.now(); for (;;) { if (await fn()) return Date.now() - t0; if (Date.now() - t0 > ms) return -1; await sleep(step); } };
  const kpk = (pg, k) => pg.click('#eKp [data-kp="' + k + '"]');
  const put = async (pg, i, v) => { await pg.locator('[data-c="' + i + '"]').click(); for (let j = 0; j < 9; j++) await kpk(pg, 'bs'); for (const ch of String(v)) await kpk(pg, ch === '-' ? 'neg' : ch); };
  const fill = async (pg, map) => { for (const [i, v] of Object.entries(map)) await put(pg, Number(i), v); await kpk(pg, 'ok'); };
  const yk = (pg) => pg.evaluate(() => [...document.querySelectorAll('[data-yaki]')].map((b) => b.getAttribute('aria-pressed') === 'true'));
  const press = async (pg, list) => { for (const i of list) await pg.click('[data-yaki="' + i + '"]'); };
  const shape = (pg) => pg.evaluate(() => [...document.querySelectorAll('.r-er')].map((r) => [...r.children].map((c) => (c.dataset.yaki !== undefined ? 'Y' : c.dataset.tobi !== undefined ? 'T' : c.dataset.kam !== undefined ? 'K' : c.dataset.c !== undefined ? 'V' : c.classList.contains('r-er-n') ? 'N' : '?')).join('')));
  const toNum = (s) => Math.round(Number(String(s).replace('−', '-').replace(/[+,]/g, '')) * 10);
  const lastPt = (pg) => pg.evaluate(() => {
    const heads = [...document.querySelectorAll('#vRoom table.r-hyou thead th')].slice(1).map((x) => x.textContent);
    const rows = [...document.querySelectorAll('#vRoom table.r-hyou tbody tr')].filter((x) => x.querySelector('.r-no'));
    const tr = rows[rows.length - 1]; if (!tr) return null;
    const tds = [...tr.querySelectorAll('td')];
    return ['山田', '鈴木', '佐藤', '高橋'].map((nm) => { const td = tds[heads.indexOf(nm)]; const b = td && td.querySelector('b'); return b ? b.textContent : null; });
  });
  const only = process.env.ONLY || '';
  const want = (k) => !only || only.split(',').includes(k);
  try {
    // Y1 やきとり＋飛び賞の卓：行＝名前・焼鳥・飛賞・上家・点（絵 v4 の大きさ）・押す／外す・始めに yaki_r（並べて）・倉庫は版2
    if (want('Y1')) {
      mkRoom('y1', base());
      const A = await dev('Y1', 'y1');
      await A.pg.click('#rAdd'); await A.pg.waitForSelector('[data-c="0"]');
      const sh = await shape(A.pg);
      ok('Y1 4行とも 名前・焼鳥・飛賞・上家・点', sh.length === 4 && sh.every((s) => s === 'NYTKV'), sh);
      const t = await A.pg.evaluate(() => { const b = document.querySelector('[data-yaki="1"]'), tb = document.querySelector('[data-tobi="1"]'), v = document.querySelector('[data-c="1"]'), n = document.querySelector('.r-er-n'); const r = b.getBoundingClientRect(); return { txt: b.textContent, tt: tb.textContent, lab: b.getAttribute('aria-label'), pr: b.getAttribute('aria-pressed'), w: Math.round(r.width), h: Math.round(r.height), fs: getComputedStyle(b).fontSize, vw: Math.round(v.getBoundingClientRect().width), vfs: getComputedStyle(v).fontSize, nfs: getComputedStyle(n).fontSize }; });
      ok('Y1 釦「焼鳥」・隣は「飛賞」・aria-label・押していない', t.txt === '焼鳥' && t.tt === '飛賞' && t.lab === '鈴木がやきとり' && t.pr === 'false', t);
      ok('Y1 絵 v4 の大きさ（釦 30×28・字10・点の箱 74・字17・名前15）', t.w === 30 && t.h === 28 && t.fs === '10px' && t.vw === 74 && t.vfs === '17px' && t.nfs === '15px', t);
      const w = await A.pg.evaluate(() => Math.max(...[...document.querySelectorAll('.r-er')].map((r) => r.scrollWidth - r.clientWidth)));
      ok('Y1 390幅で行がはみ出さない', w <= 0, w);
      ok('Y1 字「焼鳥＝やきとり・飛賞＝飛び賞。押したら色が変わる（もう1回で外す・何人でも）。」', (await txt(A.pg, '#eHint')) === '焼鳥＝やきとり・飛賞＝飛び賞。押したら色が変わる（もう1回で外す・何人でも）。', await txt(A.pg, '#eHint'));
      await press(A.pg, [0]);
      ok('Y1 押すと aria-pressed true', JSON.stringify(await yk(A.pg)) === '[true,false,false,false]', await yk(A.pg));
      await press(A.pg, [0]);
      ok('Y1 もう1回で外す', JSON.stringify(await yk(A.pg)) === '[false,false,false,false]', await yk(A.pg));
      await fill(A.pg, { 0: 40000, 1: 30000, 2: 20000, 3: 10000 });
      await press(A.pg, [3, 1]);
      ok('Y1 2人押せる（鍵盤の後でも）', JSON.stringify(await yk(A.pg)) === '[false,true,false,true]', await yk(A.pg));
      await A.pg.click('#eOk'); await A.pg.waitForSelector('#vRoom .r-top');
      await waitFor(async () => DB.get('y1').st.hanchans.length === 1, 5000);
      const hs = opsOf('Y1', 'hanchan_start');
      ok('Y1 hanchan_start に yaki_r [1,3]（小さい順）', hs.length === 1 && JSON.stringify(hs[0].yaki_r) === '[1,3]', hs[0] && hs[0].yaki_r);
      const h = DB.get('y1').st.hanchans[0];
      ok('Y1 倉庫の回 yaki_r [1,3]・版2', h && JSON.stringify(h.yaki_r) === '[1,3]' && h.yaki_version === 2, h && [h.yaki_r, h.yaki_version]);
      ok('Y1 部屋の窓にやきとりの ± が無い', !(await has(A.pg, '.r-pm[data-k="yaki"]')));
    }
    // Y2 誰も押さない＝yaki_r を付けない
    if (want('Y2')) {
      mkRoom('y2', base());
      const A = await dev('Y2', 'y2');
      await A.pg.click('#rAdd'); await A.pg.waitForSelector('[data-c="0"]');
      await fill(A.pg, { 0: 40000, 1: 30000, 2: 20000, 3: 10000 }); await A.pg.click('#eOk'); await A.pg.waitForSelector('#vRoom .r-top');
      await waitFor(async () => DB.get('y2').st.hanchans.length === 1, 5000);
      const hs = opsOf('Y2', 'hanchan_start');
      ok('Y2 押さない：yaki_r を付けない', hs.length === 1 && !Object.prototype.hasOwnProperty.call(hs[0], 'yaki_r'), hs[0]);
    }
    // Y3 やきとりを使わない卓＝［焼鳥］が無い・飛び賞は今まで通り「飛び賞」・字も今まで通り
    if (want('Y3')) {
      mkRoom('y3', base(), 'off');
      const A = await dev('Y3', 'y3');
      await A.pg.click('#rAdd'); await A.pg.waitForSelector('[data-c="0"]');
      ok('Y3 やきとりなし：［焼鳥］が無い・行は 名前・飛び賞・上家・点', (await shape(A.pg)).every((s) => s === 'NTKV') && !(await has(A.pg, '.r-ent-yk')), await shape(A.pg));
      ok('Y3 飛び賞の字は「飛び賞」・下の字は今まで通り', (await txt(A.pg, '[data-tobi="0"]')) === '飛び賞' && (await txt(A.pg, '#eHint')) === 'pt と順位は点から自動で出す。', [await txt(A.pg, '[data-tobi="0"]'), await txt(A.pg, '#eHint')]);
    }
    // Y11（3m）同じ点で止まった後に［上家］を押す＝赤い字は消えても場所は残る（下の［入れる］［人を替える］が跳ねない）
    if (want('Y11')) {
      mkRoom('y11', base(), 'off');
      const A = await dev('Y11', 'y11');
      await A.pg.click('#rAdd'); await A.pg.waitForSelector('[data-c="0"]');
      await fill(A.pg, { 0: 30000, 1: 30000, 2: 25000, 3: 15000 }); await A.pg.click('#eOk'); await sleep(200);
      const top = () => A.pg.evaluate(() => ['#eOk', '#ePeople'].map((s) => Math.round(document.querySelector(s).getBoundingClientRect().top)));
      const e0 = await txt(A.pg, '#eErr'), t0 = await top();
      await A.pg.click('[data-kam="0"]'); await sleep(200);
      const t1 = await top(), vis = await A.pg.evaluate(() => getComputedStyle(document.querySelector('#eErr')).visibility);
      ok('Y11 止まった字＝同じ点の人の［上家］を押してください。', e0 === '同じ点の人の［上家］を押してください。', e0);
      ok('Y11 ［上家］の後＝字は見えない・［入れる］［人を替える］の高さは同じ', vis === 'hidden' && JSON.stringify(t0) === JSON.stringify(t1), [vis, t0, t1]);
    }
    // Y4 やきとりだけ（飛び賞なし）＝名前・焼鳥・上家・点・行がはみ出さない
    if (want('Y4')) {
      mkRoom('y4', base(), 'ykt');
      const A = await dev('Y4', 'y4');
      await A.pg.click('#rAdd'); await A.pg.waitForSelector('[data-c="0"]');
      ok('Y4 やきとりだけ：名前・焼鳥・上家・点', (await shape(A.pg)).every((s) => s === 'NYKV'), await shape(A.pg));
      const g = await A.pg.evaluate(() => { const r = document.querySelector('.r-er'); const k = r.querySelector('[data-kam]').getBoundingClientRect(), v = r.querySelector('[data-c]').getBoundingClientRect(); return { kw: Math.round(k.width), vw: Math.round(v.width), over: r.scrollWidth - r.clientWidth }; });
      ok('Y4 上家 30・点の箱 74・はみ出さない', g.kw === 30 && g.vw === 74 && g.over <= 0, g);
      ok('Y4 字「焼鳥＝やきとり。押したら色が変わる（もう1回で外す・何人でも）。」', (await txt(A.pg, '#eHint')) === '焼鳥＝やきとり。押したら色が変わる（もう1回で外す・何人でも）。', await txt(A.pg, '#eHint'));
    }
    // Y5 直す：押した人を戻す・点だけ直すなら yaki_set を送らない・変えたら yaki_set（版＝開いた時の版）
    if (want('Y5')) {
      mkRoom('y5', [...base(), HS('h1', [40000, 30000, 20000, 10000], [2])]);
      const A = await dev('Y5', 'y5');
      await A.pg.click('.r-no[data-h="h1"]'); await A.pg.waitForSelector('[data-yaki="2"]');
      ok('Y5 直す頁は押した人を戻す', JSON.stringify(await yk(A.pg)) === '[false,false,true,false]', await yk(A.pg));
      await fill(A.pg, { 0: 41000, 1: 29000 }); await A.pg.click('#eOk'); await A.pg.waitForSelector('#vRoom .r-top');
      await waitFor(async () => DB.get('y5').st.hanchans[0].cells[0] === 41000, 5000);
      ok('Y5 点だけ直す：yaki_set を送らない・倉庫は [2] 版2', opsOf('Y5', 'yaki_set').length === 0 && JSON.stringify(DB.get('y5').st.hanchans[0].yaki_r) === '[2]' && DB.get('y5').st.hanchans[0].yaki_version === 2, [opsOf('Y5', 'yaki_set'), DB.get('y5').st.hanchans[0].yaki_r]);
      await A.pg.click('.r-no[data-h="h1"]'); await A.pg.waitForSelector('[data-yaki="0"]');
      await press(A.pg, [0]); await A.pg.click('#eOk'); await A.pg.waitForSelector('#vRoom .r-top');
      await waitFor(async () => DB.get('y5').st.hanchans[0].yaki_version === 3, 5000);
      const ys = opsOf('Y5', 'yaki_set');
      ok('Y5 足す：yaki_set {yaki_r [0,2]・base_version 2} の1つ', ys.length === 1 && JSON.stringify(ys[0].yaki_r) === '[0,2]' && ys[0].base_version === 2 && ys[0].hanchan_id === 'h1', ys);
      ok('Y5 倉庫 [0,2] 版3', JSON.stringify(DB.get('y5').st.hanchans[0].yaki_r) === '[0,2]' && DB.get('y5').st.hanchans[0].yaki_version === 3, DB.get('y5').st.hanchans[0]);
      await A.pg.click('.r-no[data-h="h1"]'); await A.pg.waitForSelector('[data-yaki="0"]');
      await press(A.pg, [0, 2]); await A.pg.click('#eOk'); await A.pg.waitForSelector('#vRoom .r-top');
      await waitFor(async () => DB.get('y5').st.hanchans[0].yaki_version === 4, 5000);
      const y2 = opsOf('Y5', 'yaki_set');
      ok('Y5 全部外す：yaki_set {yaki_r []・base_version 3}', y2.length === 2 && JSON.stringify(y2[1].yaki_r) === '[]' && y2[1].base_version === 3, y2);
    }
    // Y6 始めがぶつかる（open）＝他の端末の回を開き、その回に印が無ければ打った印を入れる → 入れると yaki_set 版1
    if (want('Y6')) {
      mkRoom('y6', base());
      const A = await dev('Y6', 'y6');
      freeze('y6'); dbApply('y6', [HS('h1', [40000, 25000, null, null])]);
      await A.pg.click('#rAdd'); await A.pg.waitForSelector('[data-c="0"]'); await fill(A.pg, { 2: 20000 }); await press(A.pg, [1]); await A.pg.click('#eOk');
      const t = await waitFor(async () => has(A.pg, '#eNote'), 8000);
      ok('Y6 h1 の直す頁が開く', t >= 0);
      ok('Y6 打った印が残る（鈴木）', JSON.stringify(await yk(A.pg)) === '[false,true,false,false]', await yk(A.pg));
      await A.pg.click('#eOk'); await A.pg.waitForSelector('#vRoom .r-top');
      await waitFor(async () => DB.get('y6').st.hanchans[0].yaki_version === 2, 5000);
      const ys = opsOf('Y6', 'yaki_set');
      ok('Y6 入れる＝yaki_set {yaki_r [1]・base_version 1}', ys.length === 1 && JSON.stringify(ys[0].yaki_r) === '[1]' && ys[0].base_version === 1, ys);
      ok('Y6 倉庫の h1 yaki_r [1]', JSON.stringify(DB.get('y6').st.hanchans[0].yaki_r) === '[1]', DB.get('y6').st.hanchans[0]);
    }
    // Y6b open で他の端末がもう印を付けていた＝その印のまま（打った印で上書きしない）
    if (want('Y6b')) {
      mkRoom('y6b', base());
      const A = await dev('Y6b', 'y6b');
      freeze('y6b'); dbApply('y6b', [HS('h1', [40000, 25000, null, null], [3])]);
      await A.pg.click('#rAdd'); await A.pg.waitForSelector('[data-c="0"]'); await fill(A.pg, { 2: 20000 }); await press(A.pg, [1]); await A.pg.click('#eOk');
      await waitFor(async () => has(A.pg, '#eNote'), 8000);
      ok('Y6b 他の端末の印（高橋）のまま', JSON.stringify(await yk(A.pg)) === '[false,false,false,true]', await yk(A.pg));
    }
    // Y7 始めがぶつかる（点が違う＝DUPVOID §1 (b)）→［別の回として入れる］＝新しい回として打った印を残す → 入れ直しの hanchan_start に yaki_r
    if (want('Y7')) {
      mkRoom('y7', base());
      const A = await dev('Y7', 'y7');
      freeze('y7'); dbApply('y7', [HS('h1', [40000, 30000, 20000, 10000])]);
      await A.pg.click('#rAdd'); await A.pg.waitForSelector('[data-c="0"]'); await fill(A.pg, { 0: 35000, 1: 30000, 2: 25000, 3: 10000 }); await press(A.pg, [3]); await A.pg.click('#eOk');
      const t = await waitFor(async () => has(A.pg, '#eNote'), 8000);
      // DUPVOID §1 (b)：点が違う＝先に入った回（1回目）の直す頁＋［別の回として入れる］→ 押した時だけ新しい回の頁（打った印つき）
      ok('Y7 先に入った回の直す頁が開く', t >= 0 && ((await txt(A.pg, '#title')) || '').startsWith('1回目') && (await has(A.pg, '#eAlt')), await txt(A.pg, '#title'));
      if (await has(A.pg, '#eAlt')) await A.pg.click('#eAlt');
      const t2 = await waitFor(async () => ((await txt(A.pg, '#title')) || '').startsWith('2回目'), 8000);
      ok('Y7 新しい回の頁が開く', t2 >= 0, await txt(A.pg, '#title'));
      ok('Y7 打った印が残る（高橋）', JSON.stringify(await yk(A.pg)) === '[false,false,false,true]', await yk(A.pg));
      await A.pg.click('#eOk'); await A.pg.waitForSelector('#vRoom .r-top');
      await waitFor(async () => DB.get('y7').st.hanchans.length === 2, 5000);
      const hs = opsOf('Y7', 'hanchan_start');
      ok('Y7 入れ直しの hanchan_start に yaki_r [3]', hs.length === 2 && JSON.stringify(hs[1].yaki_r) === '[3]', hs.map((o) => o.yaki_r));
    }
    // Y8 消された人で弾かれた（bad seats）→［選び直す］＝印は人に付いて残る（高橋を外して伊藤）
    if (want('Y8')) {
      mkRoom('y8', base());
      const A = await dev('Y8', 'y8');
      await A.pg.click('#rAdd'); await A.pg.waitForSelector('[data-c="0"]');
      DB.get('y8').offOnWrite = [{ op: 'member_active', member_id: 'm4', active: false }];
      await fill(A.pg, { 0: 40000, 1: 30000, 2: 20000, 3: 10000 }); await press(A.pg, [1, 3]); await A.pg.click('#eOk');
      await A.pg.waitForSelector('#rRePick');
      await A.pg.click('#rRePick'); await A.pg.waitForSelector('#pGo');
      await A.pg.click('#pBase [data-pick="m5"]'); await A.pg.click('#pGo'); await A.pg.waitForSelector('[data-c="0"]');
      const names = await A.pg.evaluate(() => [...document.querySelectorAll('.r-er-n')].map((e) => e.textContent));
      const on = await yk(A.pg);
      ok('Y8 選び直した後も鈴木の印は残る・外した高橋の印は無い', on.filter(Boolean).length === 1 && on[names.indexOf('鈴木')] === true, [names, on]);
    }
    // Y9 ［人を替える］で同じ人を選び直す＝印は人に付いて残る
    if (want('Y9')) {
      mkRoom('y9', base());
      const A = await dev('Y9', 'y9');
      await A.pg.click('#rAdd'); await A.pg.waitForSelector('[data-c="0"]');
      await press(A.pg, [2]); await A.pg.click('#ePeople'); await A.pg.waitForSelector('#pGo'); await A.pg.click('#pGo'); await A.pg.waitForSelector('[data-c="0"]');
      const names = await A.pg.evaluate(() => [...document.querySelectorAll('.r-er-n')].map((e) => e.textContent));
      const on = await yk(A.pg);
      ok('Y9 人を替えても佐藤の印は残る', on.filter(Boolean).length === 1 && on[names.indexOf('佐藤')] === true, [names, on]);
    }
    // Y10 前の形のやきとり（チップと同じ枚数の行）が0でない卓＝止めて字（黙って0円にしない）
    if (want('Y10')) {
      mkRoom('y10', [...base(), HS('h1', [40000, 30000, 20000, 10000])], 'yk', (st) => { st.extras.push({ table_id: 't1', member_id: 'm1', kind: 'yaki', value: 1, version: 1 }, { table_id: 't1', member_id: 'm2', kind: 'yaki', value: -1, version: 1 }); });
      const A = await dev('Y10', 'y10');
      const Y10T = '前の形のやきとりの枚数が残っているので、やきとりを数えられません';
      const ck = await txt(A.pg, '#vRoom .r-check');
      ok('Y10 部屋の確かめは bad で字（緑の ✓ を出さない）', ck === Y10T && (await has(A.pg, '#vRoom .r-check.bad')), ck);
      await A.pg.click('#rEnd'); await A.pg.waitForSelector('#sGo'); // 12-04：卓の頁の［精算を見る］は無い＝［対局終了］で精算（結果）の頁へ
      const sg = await txt(A.pg, '#sGo');
      ok('Y10 精算は止めて「まだ精算できない所」に字', !!sg && sg.includes(Y10T), sg);
    }
    // M お金（手で数えた値）：4人 [40000,30000,20000,10000]・1枚 10pt・それぞれ。佐藤だけ押す → 差 [+10,+10,−30,+10]pt
    if (want('M')) {
      const diff = async (rid, marks) => {
        mkRoom(rid, base());
        const A = await dev('M' + rid, rid);
        await A.pg.click('#rAdd'); await A.pg.waitForSelector('[data-c="0"]');
        await fill(A.pg, { 0: 40000, 1: 30000, 2: 20000, 3: 10000 }); await press(A.pg, marks); await A.pg.click('#eOk'); await A.pg.waitForSelector('#vRoom table.r-hyou');
        await waitFor(async () => { const p = await lastPt(A.pg); return p && p.every((v) => v && v !== '—'); }, 5000);
        return lastPt(A.pg);
      };
      const p0 = await diff('m0', []), p1 = await diff('m1', [2]), p2 = await diff('m2', [1, 2]);
      const n = (a) => (a && a.every((v) => v && v !== '—') ? a.map(toNum) : null);
      const d = (a, b) => (n(a) && n(b) ? n(b).map((x, i) => x - n(a)[i]) : null);
      ok('M 佐藤だけ：差 [+100,+100,−300,+100]（pt10）', JSON.stringify(d(p0, p1)) === '[100,100,-300,100]', [p0, p1]);
      ok('M 鈴木・佐藤：差 [+200,−200,−200,+200]（pt10）', JSON.stringify(d(p0, p2)) === '[200,-200,-200,200]', [p0, p2]);
    }
  } catch (e) { fail++; bad.push('例外 ' + String(e.message).split('\n')[0]); }
  for (const c of ctxs) await c.close().catch(() => {});
  return { pass, fail, bad };
}
const G = 'js/gamen-room.mjs';
const MUT = [
  { file: G, from: "if (er && er.textContent) er.style.visibility = 'hidden';", to: "if (er) er.textContent = '';", name: '3m ［上家］で字を消して場所も詰める（Y11）', only: 'Y11' },
  { file: G, from: 'function yakiBtnOn() { return yakiUsed(eRules().R); }', to: 'function yakiBtnOn() { return false; }', name: '［焼鳥］を出さない（Y1・Y4）', only: 'Y1,Y4' },
  { file: G, from: 'function yakiBtnOn() { return yakiUsed(eRules().R); }', to: 'function yakiBtnOn() { return true; }', name: 'やきとりなしの卓にも出す（Y3）', only: 'Y3' },
  { file: G, from: 'entry.yakiR = entry.yakiR.includes(i) ? entry.yakiR.filter((x) => x !== i) : [...entry.yakiR, i];', to: 'entry.yakiR = [...new Set([...entry.yakiR, i])];', name: 'もう1回で外さない（Y1）', only: 'Y1' },
  { file: G, from: 'if (yakiBtnOn() && e.yakiR.length) op.yaki_r = tobiRSorted(e.yakiR);', to: '', name: '始めに yaki_r を付けない（Y1・Y7）', only: 'Y1,Y7' },
  { file: G, from: 'if (yakiBtnOn() && e.yakiR.length) op.yaki_r = tobiRSorted(e.yakiR);', to: 'if (yakiBtnOn()) op.yaki_r = tobiRSorted(e.yakiR);', name: '押さなくても yaki_r [] を付ける（Y2）', only: 'Y2' },
  { file: G, from: 'if (yakiBtnOn() && e.yakiR.length) op.yaki_r = tobiRSorted(e.yakiR);', to: 'if (yakiBtnOn() && e.yakiR.length) op.yaki_r = e.yakiR.slice();', name: '並べずに送る（Y1）', only: 'Y1' },
  { file: G, from: "if (yakiBtnOn() && canon(tobiRSorted(e.yakiR)) !== canon(tobiRSorted(h.yakiR))) ops.push(", to: 'if (false) ops.push(', name: '直す時に yaki_set を送らない（Y5・Y6）', only: 'Y5,Y6' },
  { file: G, from: "if (yakiBtnOn() && canon(tobiRSorted(e.yakiR)) !== canon(tobiRSorted(h.yakiR))) ops.push(", to: 'if (yakiBtnOn()) ops.push(', name: '変えなくても yaki_set を送る（Y5）', only: 'Y5' },
  { file: G, from: "yaki_r: tobiRSorted(e.yakiR), base_version: h.yaki_version });", to: "yaki_r: tobiRSorted(e.yakiR), base_version: 1 });", name: '版を開いた時の版にしない（Y5）', only: 'Y5' },
  { file: G, from: 'voided: x.voided, tobiR: tobiROf(x.tobi_to), yakiR: yakiR(x).slice(), //', to: 'voided: x.voided, tobiR: tobiROf(x.tobi_to), yakiR: [], //', name: '直す頁で押した人を戻さない（Y5）', only: 'Y5' },
  { file: G, from: 'let yakiL = Array.isArray(so.yaki_r) ? so.yaki_r.slice() : [];', to: 'let yakiL = [];', name: 'ぶつかった始めの印を拾わない（Y6・Y7）', only: 'Y6,Y7' },
  { file: G, from: 'if (!entry.yakiR.length && p.yakiR.length) entry.yakiR = yakiMove(p.yakiR, p.seats, entry.seats);', to: '', name: 'open で打った印を入れない（Y6）', only: 'Y6' },
  { file: G, from: 'if (!entry.yakiR.length && p.yakiR.length) entry.yakiR = yakiMove(p.yakiR, p.seats, entry.seats);', to: 'if (p.yakiR.length) entry.yakiR = yakiMove(p.yakiR, p.seats, entry.seats);', name: 'open で他の端末の印を上書き（Y6b）', only: 'Y6b' },
  { file: G, from: 'entry.yakiR = yakiMove(p.yakiR, p.seats, entry.seats); entry.note', to: 'entry.note', name: 'new で打った印を残さない（Y7）', only: 'Y7' },
  { file: G, from: 'yakiM: (Array.isArray(hs.yaki_r) ? hs.yaki_r : []).map((i) => hs.seats[i]).filter(actOf), offB', to: 'yakiM: [], offB', name: '［選び直す］で印を落とす（Y8）', only: 'Y8' },
  { file: G, from: 'yakiM: e.yakiR.map((i) => e.seats[i]), reN: true', to: 'yakiM: [], reN: true', name: '［人を替える］で印を落とす（Y9）', only: 'Y9' },
  { file: G, from: 'yakiR: seats.map((m, i) => (yakiM.includes(m) ? i : -1)).filter((i) => i >= 0), carry, seen0, kai0 };', to: 'yakiR: [], carry, seen0, kai0 };', name: '人を選んだ後に印を戻さない（Y8・Y9）', only: 'Y8,Y9' },
  { file: G, from: "if (m.what === 'yaki_old') return pre + '前の形のやきとりの枚数が残っているので、やきとりを数えられません';", to: '', name: 'yaki_old の字を出さない（Y10）', only: 'Y10' },
  { file: G, from: "bad.push('前の形のやきとりの枚数が残っているので、やきとりを数えられません');", to: '', name: '部屋の確かめで yaki_old でも緑の ✓（Y10）', only: 'Y10' },
  { file: G, from: "+ (yk ? '飛賞' : '飛び賞') +", to: "+ '飛び賞' +", name: 'やきとりの卓でも「飛び賞」のまま（Y1）', only: 'Y1' },
  { file: 'css/gamen.css', from: '.r-ent-yk .r-kam { min-width: 0; width: 30px; height: 28px;', to: '.r-ent-yk .r-kam { min-width: 0;', name: '釦を絵の大きさにしない（Y1）', only: 'Y1' },
  { file: 'css/gamen.css', from: '.r-ent-yk1 .r-er { grid-template-columns: minmax(0, 1fr) 30px 30px 74px; }', to: '', name: 'やきとりだけの卓の列を5列のまま（Y4）', only: 'Y4' },
];
function dryCheck() {
  const cache = {}; let bad = 0, n = 0;
  for (const m of MUT) {
    if (!(m.file in cache)) cache[m.file] = fs.readFileSync(path.join(ROOT, m.file), 'utf8').replace(/\r\n/g, '\n');
    n++; const c = cache[m.file].split(m.from).length - 1;
    if (c !== 1) { bad++; console.log('✗ ' + m.file + ' に ' + c + ' 個（1つでない）: ' + m.name); }
  }
  console.log('dry: 壊し ' + MUT.length + '・1つでない ' + bad);
  console.log('KEKKA ' + JSON.stringify({ passed: n - bad, failed: bad, mimiso: 0 }));
  return bad;
}
(async () => {
  if (DRY) process.exit(dryCheck() ? 1 : 0);
  LIB = await import(pathToFileURL(path.join(ROOT, 'lib/room-state.mjs')).href);
  RL = await import(pathToFileURL(path.join(ROOT, 'lib/rules.mjs')).href);
  const mk = (x) => { const r = RL.rulesOk({ ...RL.defaultRules(4), rate: 100, ...x }); if (!r.ok) throw new Error('rules ' + JSON.stringify(r)); return r.rules; };
  RS.yk = mk({ yakitori: true, yakitori_pt: 10, tobi: true, tobi_pt: 10, tobi_from: 'busted' });
  RS.ykt = mk({ yakitori: true, yakitori_pt: 10, tobi: false });
  RS.off = mk({ yakitori: false, tobi: true, tobi_pt: 10, tobi_from: 'busted' });
  await new Promise((s) => srv.listen(0, '127.0.0.1', s));
  const port = srv.address().port;
  const br = await (CHROMIUM ? pw.chromium : pw.webkit).launch();
  const nm = CHROMIUM ? 'Chromium' : 'WebKit';
  let code = 0;
  if (!SELF) {
    const r = await run(br, port);
    console.log(nm + ' ' + r.pass + '/' + (r.pass + r.fail));
    for (const b of r.bad) console.log('  ✗ ' + b);
    code = r.fail ? 1 : 0;
  } else {
    let red = 0;
    for (const m of MUT) {
      mutate = m; process.env.ONLY = m.only || '';
      const r = await run(br, port);
      if (r.fail) red++;
      console.log((r.fail ? '赤 ' : '★緑（効いていない）') + m.name + '  ✗' + r.fail + (r.fail ? '  例: ' + r.bad[0].slice(0, 120) : ''));
    }
    mutate = null;
    console.log('壊し ' + red + '/' + MUT.length + ' 赤'); code = red === MUT.length ? 0 : 1;
  }
  await br.close(); srv.close(); process.exit(code);
})();
