// A28「ホームの続きの部屋のカードに［消す］（持ち主だけ）→そのカードの中で確かめ→ mj_write room_delete（部屋の頁と同じ印 mj-pending-delete・送り直しは同じ op_id）」の画面の台
// （a28_sadame.md v1.1 §2・§2.1・§2.2・§4）＋ A32（a32_sadame v1.1・司さん 11-29「消す押したらすぐ消せやぼけ」＝確かめの［消す］でその場でカードを出さない・送りは裏・黙って送り直す）。
// 形は gamen_a6-e2e.cjs の写し：本物の index.html・taikyoku.html に、ログインと sb()／rpc() だけ差し替えた gamen-core を噛ませる（倉庫へは行かない）。
// 偽の倉庫 /__rpc：mj_read・mj_write（room_delete＝持ち主だけ）・mj_my_rooms（p_open／p_deleted・どの行にも owner＝持ち主か（a28 §1））。
// 端末ごとの ctl：force＝次の mj_write の返しを順に差し替える（{__http} は HTTP の失敗）。delHold／ptHold＝room_delete／それ以外の mj_write の返しをその Promise まで止める（A32）。
//   by['mj_my_rooms:open#2'|'mj_my_rooms:deleted#1'|'mj_my_rooms:open:1'|'mj_my_rooms:open'] = { force:[…], delayMs, hold:Promise }＝何回目の読み（#n）・何頁目（:n）だけ切る・遅らせる。
// 段：H1 持ち主のカードに［消す］・持ち主でないカードに無い（倉庫の行の owner・控えのカードは owner:true かつ not_owner でない時だけ）
//     H2 ［消す］→そのカードだけに確かめ（字そのまま）＋並びの n組・［やめる］で元のカード
//     H3 確かめの［消す］→返しを止めている間にカードが無い（A32 §1）・印は在り並び・閉じる印はまだ在る→通ったら印・並び・閉じる印が消え控えに deleted_at・帯も字も無い
//     H4 mj_reauth→カードは出ないまま・ログインも字も［もう一度］も出さない・印は残る→開き直し＝同じ op_id で mj_session も黙る→もう一度開き直し＝同じ op_id で通る
//     H5 網の失敗→黙る・印は残る→'online'＝同じ op_id で送り直し→通る
//     H6 mj_role→カードが戻り［消す］が消え・控えに not_owner・カードに字・印が無い
//     H7 開いた時に印が在る→カードを出さない（倉庫が読めても・読めず控えでも）・印の op_id で自動で送る→通る
//     H8 部屋なし（solo・置き名 do the math）＝カードの名と確かめの名が do the math・ルールの頁に［部屋を消す］は無い（RULEKESU）
//     H9 開いた時に印が在り返しが gone（前の返りが切れた）＝通ったと見る
//     H10 本当に断られた（bad）→カードが戻り短い字・印が無い・並びは残る・倉庫は消えていない
//     H11 部屋の頁を開いた時に印が在る→部屋の頁は送らずホームへ・ホームが印の op_id で送る
//     R1 v1.1 止め2（RULEKESU で形替え）：消すの印が在る部屋の頁を開く→点を送らずホームへ・並びを空にしない→ホームで断られても並びに点が残る
//     T1 §2.1：消した後の読み（p_open・p_deleted）を遅らせて古い一覧を返す・後の描き直しも古い一覧→カードは戻らない・控えの deleted_at は残る
//     T2 §2.1：ホームの読みの最中に同じ端末の別の頁で消す（印は読みより新しい）→遅れて返った古い一覧でカードを戻さない・印も外さない
//     S1 §2.2：印を書けない（localStorage.setItem が投げる）→「この端末に書けないため消せません」・mj_write を送らない
//     どの段も「消す途中」の字・［もう一度］（data-x="again"・#rDelRetry）を出さない（A32 §6）
// node gamen_a28-e2e.cjs <作業木> [--self] [--chromium] [--dry]（既定 WebKit・--dry＝画面を開かず壊しの字が配る中身に1つずつ在るかだけ）・ONLY=H1,H3 で段を選ぶ
// 壊し（--self）は配る中身の字を1か所ずつ書き換える（作業木は触らない）・壊しごとに効く段だけ回す（only）。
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
window.__chans = {};
export async function rpcRaw(fn, args) { return await sb().rpc(fn, args); }
export function sb() { return { auth: { onAuthStateChange() {}, signOut() { return Promise.resolve(); } }, rpc: call,
  channel(key) { const c = { on(t, ev, cb) { (window.__chans[key] = window.__chans[key] || []).push(cb); return c; }, subscribe(cb) { if (cb) cb('SUBSCRIBED'); return c; }, send() { return Promise.resolve('ok'); } }; return c; },
  removeChannel() { return Promise.resolve(); } }; }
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
let LIB = null, RULES = null;
const DB = new Map();
const LOG = [];
const CTL = {};
const ctl = (dev) => (CTL[dev] = CTL[dev] || { force: [], by: {}, page: {}, n: {} });
let LW = 1;
let NAVHOLD = null; // R1：ホーム（/・/index.html）の返しをこの Promise まで止める（部屋の頁から移る途中を作る）
const clone = (x) => JSON.parse(JSON.stringify(x));
const NOW = () => new Date().toISOString();
const sleep = (ms) => new Promise((s) => setTimeout(s, ms));
const NAMES = ['山田', '鈴木', '佐藤', '高橋'];
const M = ['m1', 'm2', 'm3', 'm4'];

function stOf() {
  const st = LIB.emptyState(); st.rules = RULES;
  const ops = M.map((m, i) => ({ op: 'member_add', member_id: m, name: NAMES[i] }));
  ops.push({ op: 'session_add', session_id: 's1', date: '2026-11-21', rate: 100 }, { op: 'table_add', table_id: 't1', session_id: 's1', label: '卓1' },
    { op: 'table_seats', table_id: 't1', seats: M }, { op: 'hanchan_start', hanchan_id: 'h1', table_id: 't1', seats: M, cells: [40000, 30000, 20000, 10000] });
  const r = LIB.applyOps(st, ops, { roomRules: RULES, now: '2026-11-21T00:00:00Z', role: 'kan' });
  if (!r.ok) throw new Error('台の op が弾かれた ' + JSON.stringify(r.res));
  return r.state;
}
function mkRoom(rid, { kind = 'shared', closed = false, owner = 'u1', name, users = [] } = {}) {
  DB.set(rid, { users: new Set([owner, ...users]), lw: LW++, settled: false, kind, name: name || (kind === 'solo' ? '対局' : '会' + rid), rules: RULES, closed, owner, deleted_at: null, read_ver: 1, channel_key: 'ch-' + rid, st: stOf(), results: new Map() });
}
const stOut = (st) => { const o = clone(st); delete o.rules; delete o.needs_upload; delete o.loaded; delete o.absent; return o; };
function mjRead(uid, a) {
  const R = DB.get(a.p_room_id);
  if (!R || R.deleted_at) return { ok: false, err: 'gone' };
  R.users.add(uid);
  const args = a.p_args && typeof a.p_args === 'object' ? a.p_args : {};
  const room = { kind: R.kind, name: R.kind === 'shared' ? R.name : undefined, role: 'kan', owner: R.owner === uid, closed: R.closed, rules: R.rules, channel_key: R.kind === 'shared' ? R.channel_key : undefined };
  if (a.p_what !== 'room') return { ok: false, err: 'bad', what: 'what' };
  if (args.since !== undefined && args.since !== null && args.since === R.read_ver) return { ok: true, same: true, read_ver: R.read_ver };
  const o = stOut(R.st);
  const st = { ...o, v: 3, members: o.members.map((m) => ({ ...m, n: 0, last: null })), loaded: o.sessions.map((s) => s.session_id), absent: [] };
  return { ok: true, read_ver: R.read_ver, room, st, leagues: [] };
}
function mjWrite(uid, a) {
  const R = DB.get(a.p_room_id);
  if (!R) return { ok: false, err: 'gone' };
  if (R.results.has(a.p_op_id)) return R.results.get(a.p_op_id);
  const ops = a.p_ops.map((o) => o.op);
  if (R.deleted_at) return { ok: false, err: 'gone' };
  if (ops.includes('room_delete')) {
    if (R.owner !== uid) return { ok: false, err: 'mj_role' };
    R.deleted_at = NOW(); R.read_ver++; const res = { ok: true, read_ver: R.read_ver }; R.results.set(a.p_op_id, res); return res;
  }
  if (R.closed) return { ok: false, err: 'bad', at: 'closed', i: 0 };
  const r = LIB.applyOps(R.st, a.p_ops, { roomRules: R.rules, now: NOW(), role: 'kan' });
  if (!r.ok) { R.results.set(a.p_op_id, r.res); return r.res; }
  R.st = r.state; R.st.rules = R.rules; R.read_ver++; R.lw = LW++;
  const res = { ok: true, read_ver: R.read_ver }; R.results.set(a.p_op_id, res); return res;
}
/* mj_my_rooms の偽（a15_sadame §1・a6db_sadame §1・a28_sadame §1＝どの行にも owner） */
const DAY = 24 * 3600e3;
function myRoomsOf(uid, a, list) {
  const lim = Math.max(1, Math.min(50, a.p_limit || 50));
  let rows;
  if (list === 'deleted') {
    rows = [...DB.entries()].filter(([, R]) => R.owner === uid && R.deleted_at && Date.now() - Date.parse(R.deleted_at) <= 7 * DAY)
      .map(([rid, R]) => ({ room_id: rid, kind: R.kind, name: R.kind === 'shared' ? R.name : null, role: 'owner', closed: R.closed, created_at: '2026-11-21T00:00:00Z', last_write_at: null, last_date: '2026-11-21', hanchan_n: 1, member_n: 4, owner: true, deleted_at: R.deleted_at, undo_until: new Date(Date.parse(R.deleted_at) + 7 * DAY).toISOString() }))
      .sort((x, y) => (x.deleted_at < y.deleted_at ? 1 : x.deleted_at > y.deleted_at ? -1 : x.room_id < y.room_id ? 1 : -1));
    if (a.p_before_at) rows = rows.filter((r) => r.deleted_at < a.p_before_at || (r.deleted_at === a.p_before_at && r.room_id < a.p_before_id));
  } else {
    rows = [...DB.entries()].filter(([, R]) => R.users.has(uid) && !R.deleted_at && !R.closed && !R.settled)
      .sort(([ia, x], [ib, y]) => y.lw - x.lw || (ia < ib ? 1 : -1))
      .map(([rid, R]) => ({ room_id: rid, kind: R.kind, name: R.kind === 'shared' ? R.name : null, role: 'kan', closed: false, created_at: '2026-11-21T00:00:00Z', last_write_at: new Date(Date.UTC(2026, 10, 21) + R.lw * 1000).toISOString(), last_date: '2026-11-21', hanchan_n: 1, member_n: 4, owner: R.owner === uid }));
    if (a.p_before_at) { const i = rows.findIndex((r) => r.room_id === a.p_before_id); rows = i < 0 ? [] : rows.slice(i + 1); }
  }
  return { ok: true, rooms: rows.slice(0, lim) };
}
const srv = http.createServer(async (q, r) => {
  let u = decodeURIComponent(q.url.split('?')[0]);
  if (u === '/__rpc') {
    let body = ''; try { for await (const c of q) body += c; } catch (_) { return; }
    const { fn, args, dev, uid } = JSON.parse(body);
    const c = ctl(dev);
    const send = (o, status = 200) => { if (r.destroyed) return; r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify(o.error ? { ...o, status } : { data: o, error: null, status })); };
    if (fn === 'mj_my_rooms') {
      const list = args.p_deleted === true ? 'deleted' : 'open';
      if (args.p_deleted === true && args.p_open === true) { send({ ok: false, err: 'bad', what: 'deleted' }); return; }
      c.page[list] = args.p_before_id ? (c.page[list] || 0) + 1 : 1;
      if (c.page[list] === 1) c.n[list] = (c.n[list] || 0) + 1; // 何回目の読みか
      const key = 'mj_my_rooms:' + list + ':' + c.page[list], nkey = 'mj_my_rooms:' + list + '#' + c.n[list];
      LOG.push({ dev, fn, list, page: c.page[list], n: c.n[list], key, t: Date.now() });
      const k = c.by[nkey] || c.by[key] || c.by['mj_my_rooms:' + list] || {};
      if (k.hold) await k.hold;
      if (k.delayMs) await sleep(k.delayMs);
      if (k.force && k.force.length) { const x = k.force.shift(); if (x && x.__http !== undefined) { send({ data: null, error: { message: 'upstream' } }, x.__http); return; } send(x); return; }
      send(myRoomsOf(uid, args, list)); return;
    }
    if (fn === 'mj_read') { LOG.push({ dev, fn, t: Date.now() }); send(mjRead(uid, args)); return; }
    if (fn === 'mj_write') {
      const e = { dev, fn, op_id: args.p_op_id, ops: args.p_ops.map((o) => o.op), t: Date.now() }; LOG.push(e);
      const hd = e.ops.includes('room_delete') ? c.delHold : c.ptHold; if (hd) await hd; // A32：返しをその時まで止める
      if (c.force.length) { const x = c.force.shift(); e.res = x; if (x.__http !== undefined) { send({ data: null, error: { message: 'upstream' } }, x.__http); return; } send(x); return; }
      e.res = mjWrite(uid, args);
      send(e.res); return;
    }
    send({ ok: false, err: 'stub' }); return;
  }
  if (u === '/js/gamen-core.mjs') { r.writeHead(200, { 'content-type': MT['.mjs'] }); r.end(STUB); return; }
  if (u === '/js/__core_real.mjs') u = '/js/gamen-core.mjs';
  if (u === '/js/sw-reg.js') { r.writeHead(200, { 'content-type': MT['.js'] }); r.end(''); return; }
  if ((u === '/' || u === '/index.html') && NAVHOLD) await NAVHOLD;
  if (u === '/') u = '/index.html';
  const f = path.join(ROOT, u.replace(/^\/+/, ''));
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; }
  const ext = path.extname(f);
  if (ext === '.png') { r.writeHead(200, { 'content-type': MT[ext] }); r.end(fs.readFileSync(f)); return; }
  let b = fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
  if (mutate && mutate.file && f.replace(/\\/g, '/').endsWith(mutate.file)) { if (!b.includes(mutate.from)) { console.log('✗ 壊しの字が無い ' + mutate.from); process.exit(2); } b = b.replace(mutate.from, mutate.to); if (mutate.also) { for (const [x, y] of (Array.isArray(mutate.also[0]) ? mutate.also : [mutate.also])) { if (!b.includes(x)) { console.log('✗ 壊しの字が無い ' + x); process.exit(2); } b = b.replace(x, y); } } }
  r.writeHead(200, { 'content-type': MT[ext] || 'text/plain' }); r.end(b);
});

async function run(br, port) {
  let pass = 0, fail = 0; const bad = [];
  const ok = (name, c, info) => { if (c) pass++; else { fail++; bad.push(name + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 400) : '')); } };
  DB.clear(); LOG.length = 0; LW = 1; for (const k of Object.keys(CTL)) delete CTL[k];
  const ctxs = []; let lastPg = null;
  const device = async (dev, uid, seedLs, initFn) => {
    const ctx = await br.newContext({ viewport: { width: 390, height: 844 } }); ctxs.push(ctx);
    await ctx.addInitScript(([dev, uid, s]) => {
      window.__dev = dev; window.__uid = uid;
      if (!localStorage.getItem('__seeded')) { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)); localStorage.setItem('__seeded', '1'); }
    }, [dev, uid, seedLs || {}]);
    if (initFn) await ctx.addInitScript(initFn);
    const pg = await ctx.newPage(); pg.setDefaultTimeout(SELF ? 6000 : 15000); lastPg = pg;
    pg.on('pageerror', (e) => bad.push('頁の例外 ' + dev + ': ' + String(e.message || e).slice(0, 200)));
    return { pg, ctx };
  };
  const rowOf = (rid, uid, at, extra = {}) => { const R = DB.get(rid); return { room_id: rid, kind: R.kind, name: R.name, role: 'kan', ...(R.owner === uid ? { owner: true } : {}), rules: RULES, ...(R.kind === 'shared' ? { channel_key: R.channel_key } : {}), at, ...extra }; };
  const KEY = (uid, rid) => 'mj-room:' + uid + ':' + rid, OUT = (uid, rid) => 'mj-outbox:' + uid + ':' + rid, PDEL = (uid, rid) => 'mj-pending-delete:' + uid + ':' + rid, PCL = (uid, rid) => 'mj-pending-close:' + uid + ':' + rid;
  const seedOf = (uid, rows, more = {}) => { const o = { ['mj-rooms:' + uid]: rows, ...more }; for (const x of rows) { o['mj-synced:' + uid + ':' + x.room_id] = '1'; if (!(KEY(uid, x.room_id) in o)) o[KEY(uid, x.room_id)] = clone(DB.get(x.room_id).st); } return o; };
  const has = async (pg, s) => !!(await pg.$(s));
  const lsRaw = (pg, k) => pg.evaluate((x) => localStorage.getItem(x), k);
  const ls = (pg, k) => pg.evaluate((x) => JSON.parse(localStorage.getItem(x) || 'null'), k);
  const rowL = async (pg, rid, uid = 'u1') => ((await ls(pg, 'mj-rooms:' + uid)) || []).find((x) => x.room_id === rid) || null;
  const delW = (dev) => LOG.filter((x) => x.dev === dev && x.fn === 'mj_write' && x.ops.includes('room_delete'));
  const waitFor = async (fn, ms, st = 50) => { const t0 = Date.now(); for (;;) { if (await fn()) return Date.now() - t0; if (Date.now() - t0 > ms) return -1; await sleep(st); } };
  // ホームの今の形：カードごとに［消す］・確かめ・字・釦。band＝帯（#hBand）が見えるか・homeBand＝消した帯の形（A27-2 で無いが正）
  const view = (pg) => pg.evaluate(() => {
    const b = document.getElementById('tsuzuki');
    const t = (c, s) => { const e = c.querySelector(s); return e ? e.textContent : null; };
    const cards = [...b.querySelectorAll('.h-card')].map((c) => ({ rid: c.dataset.rid, name: t(c, '.h-r'), x: !!c.querySelector('.h-x[data-x="ask"]'), lv: !!c.querySelector('[data-x="lask"]'), q: t(c, '.h-xq-t'), n: t(c, '.h-xq-n'), p: t(c, '.h-xq-p'), e: t(c, '.h-xq-e'), xq: !!c.querySelector('.h-xq'),
      go: !!c.querySelector('[data-x="go"]'), no: !!c.querySelector('[data-x="no"]'), again: !!c.querySelector('[data-x="again"]') }));
    return { hidden: b.hidden || !cards.length, cards, ids: cards.map((c) => c.rid), band: !document.getElementById('hBand').hidden,
      homeBand: !!document.querySelector('#hDel, .h-del, .h-dels, [data-undo]') || /消しました|元に戻す/.test(document.body.innerText) };
  });
  const cardOf = (v, rid) => v.cards.find((c) => c.rid === rid) || null;
  const goHome = async (pg) => { await pg.goto(`http://127.0.0.1:${port}/index.html`); await pg.waitForSelector('#btnOut'); await sleep(500); return view(pg); };
  const tap = (pg, rid, x) => pg.click('#tsuzuki .h-card[data-rid="' + rid + '"] ' + (x === 'ask' ? '.h-x' : '[data-x="' + x + '"]'));
  const Q = (name) => '「' + name + '」を消しますか？ 全員が開けなくなり、戻せません。この部屋の半荘は全員の戦績から消えます。'; // SETSUMEI v2 W4
  const rulesPage = async (pg) => { await pg.waitForFunction(() => { const r = document.getElementById('barR'); return r && !r.hidden && r.textContent === 'ルール'; }); await pg.click('#barR'); await pg.waitForSelector('#rRules'); await sleep(200); };
  const roomReady = async (pg) => { await pg.waitForSelector('#vRoom .r-top'); await sleep(400); };
  const gone = async (pg, rid) => (await waitFor(async () => !(await view(pg)).ids.includes(rid), 4000)) >= 0;
  const only = process.env.ONLY || '';
  const want = (k) => !only || only.split(',').includes(k);
  const step = async (k, f) => { if (!want(k)) return; DB.clear(); LW = 1; for (const x of Object.keys(CTL)) delete CTL[x]; try { await f(); } catch (e) { fail++; let pv = ''; if (process.env.DBG && lastPg) pv = '  頁=' + (await lastPg.evaluate(() => location.pathname + ' ' + document.body.innerText.slice(0, 400)).catch(() => '?')); bad.push('止まった(' + k + '): ' + String(e.message || e).split('\n')[0].slice(0, 300) + pv); } };
  const holdP = () => { let go; const p = new Promise((s) => { go = s; }); return [p, go]; };
  // A32 §6：「消す途中」の字・［もう一度］（消すの）・カードの字が無い
  const quiet = (pg) => pg.evaluate(() => !/消す途中/.test(document.body.innerText) && !document.querySelector('[data-x="again"], #rDelRetry, .h-xq-p, .h-xq-e'));
  const loginN = (pg) => pg.evaluate(() => window.__login || 0);
  const settled = async (dev, n) => { const t = await waitFor(async () => delW(dev).filter((x) => x.res !== undefined).length >= n, 4000); await sleep(400); return t >= 0; };
  try {
    await step('H1', async () => {
      mkRoom('h1a'); mkRoom('h1b', { owner: 'u9', users: ['u1'] });
      const A = await device('H1A', 'u1', seedOf('u1', [rowOf('h1a', 'u1', 9), { ...rowOf('h1b', 'u1', 8), owner: true }]));
      const v = await goHome(A.pg);
      const a = cardOf(v, 'h1a'), b = cardOf(v, 'h1b');
      ok('H1 倉庫の行 owner:true のカードに［消す］', !!a && a.x === true && !a.xq, v);
      ok('H1 倉庫の行 owner:false のカードに［消す］が無い（控えの owner:true は見ない）', !!b && b.x === false && !b.xq, v);
      // 控えのカード（倉庫が読めない＝控えで出す）
      mkRoom('h1c'); mkRoom('h1d'); mkRoom('h1e', { owner: 'u9', users: ['u1'] });
      const B = await device('H1B', 'u1', seedOf('u1', [rowOf('h1c', 'u1', 9), { ...rowOf('h1d', 'u1', 8), not_owner: true }, rowOf('h1e', 'u1', 7)]));
      ctl('H1B').by['mj_my_rooms:open'] = { force: [{ __http: 0 }] };
      const w = await goHome(B.pg);
      const c = cardOf(w, 'h1c'), d = cardOf(w, 'h1d'), e = cardOf(w, 'h1e');
      ok('H1 控えのカード：owner:true＝［消す］', w.band === true && !!c && c.x === true, w);
      ok('H1 控えのカード：owner:true でも not_owner＝無い・owner 無し＝無い', !!d && d.x === false && !!e && e.x === false, w);
    });

    await step('H2', async () => {
      mkRoom('h2a', { name: '水曜会' }); mkRoom('h2b', { name: '金曜会' });
      const out = [{ op_id: 'o1', ops: [{ op: 'extra_add', table_id: 't1', member_id: 'm1', kind: 'chip', add: 1, follow: true }] }, { op_id: 'o2', ops: [{ op: 'extra_add', table_id: 't1', member_id: 'm2', kind: 'chip', add: 1, follow: true }] }];
      const A = await device('H2A', 'u1', seedOf('u1', [rowOf('h2a', 'u1', 9), rowOf('h2b', 'u1', 8)], { [OUT('u1', 'h2a')]: out }));
      await goHome(A.pg);
      await tap(A.pg, 'h2b', 'ask'); await sleep(150);
      const v0 = await view(A.pg); const b0 = cardOf(v0, 'h2b'), a0 = cardOf(v0, 'h2a');
      ok('H2 押したカードだけ確かめ（字そのまま）・並び無し＝n の字無し・［消す］［やめる］', !!b0 && b0.q === Q('金曜会') && b0.n === null && b0.go && b0.no && !b0.x, v0);
      ok('H2 他のカードはそのまま（確かめ無し・［消す］在る）', !!a0 && !a0.xq && a0.x === true, v0);
      await tap(A.pg, 'h2b', 'no'); await sleep(150);
      const v1 = await view(A.pg); const b1 = cardOf(v1, 'h2b');
      ok('H2 ［やめる］で元のカード（確かめ無し・［消す］在る）・送らない', !!b1 && !b1.xq && b1.x === true && delW('H2A').length === 0, v1);
      await tap(A.pg, 'h2a', 'ask'); await sleep(150);
      const v2 = await view(A.pg); const a2 = cardOf(v2, 'h2a');
      ok('H2 並び2組の部屋＝「この端末で入れて、まだ保存されていない点も消えます。」（SETSUMEI v3 N3・数は出さない）', !!a2 && a2.q === Q('水曜会') && a2.n === 'この端末で入れて、まだ保存されていない点も消えます。', v2);
      ok('H2 他のカードに確かめが出ない', !cardOf(v2, 'h2b').xq, v2);
    });

    await step('H3', async () => {
      mkRoom('h3a', { name: '消す会' }); mkRoom('h3b', { name: '残る会' });
      const out = [{ op_id: 'o1', ops: [{ op: 'extra_add', table_id: 't1', member_id: 'm1', kind: 'chip', add: 1, follow: true }] }];
      const A = await device('H3A', 'u1', seedOf('u1', [rowOf('h3a', 'u1', 9), rowOf('h3b', 'u1', 8)], { [OUT('u1', 'h3a')]: out, [PCL('u1', 'h3a')]: 'pc-1' }));
      const [dh, rel] = holdP(); ctl('H3A').delHold = dh;
      await goHome(A.pg);
      await tap(A.pg, 'h3a', 'ask'); await sleep(100); await tap(A.pg, 'h3a', 'go');
      const t = await waitFor(async () => !(await view(A.pg)).ids.includes('h3a'), 1500);
      await waitFor(async () => delW('H3A').length >= 1, 2000);
      const v0 = await view(A.pg);
      ok('H3 確かめの［消す］で返しを待たずにカードが無い（倉庫はまだ消えていない）', t >= 0 && delW('H3A').length === 1 && !DB.get('h3a').deleted_at, [t, v0.ids]);
      ok('H3 待ちの間：他のカードは残る・帯も字も［もう一度］も無い', v0.ids.includes('h3b') && v0.band === false && v0.cards.every((c) => !c.xq) && (await quiet(A.pg)), v0);
      ok('H3 待ちの間：印は在る・並びと閉じる印はまだ消さない', !!(await lsRaw(A.pg, PDEL('u1', 'h3a'))) && (await lsRaw(A.pg, OUT('u1', 'h3a'))) !== null && (await lsRaw(A.pg, PCL('u1', 'h3a'))) === 'pc-1');
      rel();
      await waitFor(async () => !!DB.get('h3a').deleted_at && (await lsRaw(A.pg, PDEL('u1', 'h3a'))) === null, 4000); await sleep(400);
      const v = await view(A.pg);
      ok('H3 通った後もカードが無い・他のカードは残る', !v.ids.includes('h3a') && v.ids.includes('h3b'), v);
      ok('H3 帯も字も無い（#hBand・消した帯・確かめ・字）', v.band === false && v.homeBand === false && v.cards.every((c) => !c.xq) && (await quiet(A.pg)), v);
      ok('H3 倉庫の deleted_at・mj_write は1回', !!DB.get('h3a').deleted_at && delW('H3A').length === 1, delW('H3A'));
      ok('H3 印（PDEL）が無い', (await lsRaw(A.pg, PDEL('u1', 'h3a'))) === null);
      ok('H3 並びの鍵が無い', (await lsRaw(A.pg, OUT('u1', 'h3a'))) === null);
      ok('H3 閉じる印が無い', (await lsRaw(A.pg, PCL('u1', 'h3a'))) === null);
      const r = await rowL(A.pg, 'h3a');
      ok('H3 控えに deleted_at（gone は false）', !!r && typeof r.deleted_at === 'string' && r.gone !== true, r);
      const v2 = await goHome(A.pg);
      ok('H3 開き直してもカードは無い・帯も無い・送り直さない', !v2.ids.includes('h3a') && v2.ids.includes('h3b') && v2.homeBand === false && delW('H3A').length === 1, v2);
    });

    await step('H4', async () => {
      mkRoom('h4');
      const A = await device('H4A', 'u1', seedOf('u1', [rowOf('h4', 'u1', 9)]));
      await goHome(A.pg);
      ctl('H4A').force = [{ ok: false, err: 'mj_reauth', within_min: 10 }, { ok: false, err: 'mj_session' }];
      await tap(A.pg, 'h4', 'ask'); await sleep(100); await tap(A.pg, 'h4', 'go');
      const s1 = await settled('H4A', 1);
      const v = await view(A.pg); const op1 = await lsRaw(A.pg, PDEL('u1', 'h4'));
      ok('H4 mj_reauth→カードは出ないまま・ログインを出さない・字も［もう一度］も無い', s1 && !v.ids.includes('h4') && (await loginN(A.pg)) === 0 && (await quiet(A.pg)), v);
      ok('H4 印が残る（送った op_id）', !!op1 && delW('H4A')[0].op_id === op1, [op1, delW('H4A').map((x) => x.op_id)]);
      const v2 = await goHome(A.pg); const s2 = await settled('H4A', 2);
      const w2 = delW('H4A');
      ok('H4 開き直し＝同じ op_id で送り直し→mj_session も黙る（カード無し・ログイン無し・印は残る）', s2 && w2.length === 2 && w2[1].op_id === op1 && !v2.ids.includes('h4') && !(await view(A.pg)).ids.includes('h4') && (await loginN(A.pg)) === 0 && (await lsRaw(A.pg, PDEL('u1', 'h4'))) === op1 && (await quiet(A.pg)), [w2.map((x) => x.op_id), v2.ids]);
      await goHome(A.pg);
      await waitFor(async () => !!DB.get('h4').deleted_at && (await lsRaw(A.pg, PDEL('u1', 'h4'))) === null, 4000);
      const w = delW('H4A'); const r = await rowL(A.pg, 'h4');
      ok('H4 もう一度開き直し＝同じ op_id で通る→印が消え控えに deleted_at・カード無し', w.length === 3 && w.every((x) => x.op_id === op1) && !!DB.get('h4').deleted_at && !!r && typeof r.deleted_at === 'string' && !(await view(A.pg)).ids.includes('h4'), w.map((x) => x.op_id));
    });

    await step('H5', async () => {
      mkRoom('h5');
      const A = await device('H5A', 'u1', seedOf('u1', [rowOf('h5', 'u1', 9)]));
      await goHome(A.pg);
      ctl('H5A').force = [{ __http: 0 }];
      await tap(A.pg, 'h5', 'ask'); await sleep(100); await tap(A.pg, 'h5', 'go');
      const s1 = await settled('H5A', 1);
      const v = await view(A.pg);
      ok('H5 網の失敗→カードは出ないまま・字も［もう一度］も無い・印が残る', s1 && !v.ids.includes('h5') && (await quiet(A.pg)) && !!(await lsRaw(A.pg, PDEL('u1', 'h5'))), v);
      await A.pg.evaluate(() => window.dispatchEvent(new Event('online')));
      await waitFor(async () => !!DB.get('h5').deleted_at && (await lsRaw(A.pg, PDEL('u1', 'h5'))) === null, 4000);
      const w = delW('H5A');
      ok('H5 online＝同じ op_id で送り直し→通る・カード無し', w.length === 2 && w[0].op_id === w[1].op_id && !!DB.get('h5').deleted_at && !(await view(A.pg)).ids.includes('h5'), w.map((x) => x.op_id));
    });

    await step('H6', async () => {
      mkRoom('h6');
      const A = await device('H6A', 'u1', seedOf('u1', [rowOf('h6', 'u1', 9)]));
      await goHome(A.pg);
      ctl('H6A').force = [{ ok: false, err: 'mj_role' }];
      await tap(A.pg, 'h6', 'ask'); await sleep(100); await tap(A.pg, 'h6', 'go');
      await waitFor(async () => { const c = cardOf(await view(A.pg), 'h6'); return c && !!c.e; }, 4000);
      const v = await view(A.pg); const c = cardOf(v, 'h6');
      ok('H6 mj_role→カードが戻り［消す］が消え・字', !!c && c.x === false && !c.go && c.e === '部屋を消せるのは部屋の持ち主だけです。', v);
      const r = await rowL(A.pg, 'h6');
      ok('H6 控えに not_owner・印が無い', !!r && r.not_owner === true && (await lsRaw(A.pg, PDEL('u1', 'h6'))) === null, r);
      const v2 = await goHome(A.pg); const c2 = cardOf(v2, 'h6');
      ok('H6 開き直しても［消す］が無い（倉庫の行は owner:true のまま）・送り直さない', !!c2 && c2.x === false && delW('H6A').length === 1, v2);
    });

    await step('H7', async () => {
      mkRoom('h7'); mkRoom('h7b');
      const A = await device('H7A', 'u1', seedOf('u1', [rowOf('h7', 'u1', 9), rowOf('h7b', 'u1', 8)], { [PDEL('u1', 'h7')]: 'op-h7-seed' }));
      const [dh, rel] = holdP(); ctl('H7A').delHold = dh;
      const v = await goHome(A.pg);
      await waitFor(async () => delW('H7A').length >= 1, 3000);
      ok('H7 印が在る＝開いた時からカードを出さない（倉庫が返していても）・他は残る・字も［もう一度］も無い', !v.ids.includes('h7') && v.ids.includes('h7b') && (await quiet(A.pg)), v);
      ok('H7 開いた時に印の op_id で自動で送る（返し待ち）', delW('H7A').length === 1 && delW('H7A')[0].op_id === 'op-h7-seed' && !DB.get('h7').deleted_at, delW('H7A').map((x) => x.op_id));
      rel();
      await waitFor(async () => !!DB.get('h7').deleted_at && (await lsRaw(A.pg, PDEL('u1', 'h7'))) === null, 4000); await sleep(300);
      ok('H7 通った＝印が消える・カード無し', !!DB.get('h7').deleted_at && !(await view(A.pg)).ids.includes('h7'));
      // 倉庫が読めない（控えで出す道）でも印の部屋は出さない
      mkRoom('h7c'); mkRoom('h7d');
      const B = await device('H7B', 'u1', seedOf('u1', [rowOf('h7c', 'u1', 9), rowOf('h7d', 'u1', 8)], { [PDEL('u1', 'h7c')]: 'op-h7c' }));
      ctl('H7B').by['mj_my_rooms:open'] = { force: [{ __http: 0 }, { __http: 0 }] };
      const [dh2] = holdP(); ctl('H7B').delHold = dh2;
      const w = await goHome(B.pg);
      ok('H7 控えで出す時も印の部屋は出さない・他は出す', w.band === true && !w.ids.includes('h7c') && w.ids.includes('h7d'), w);
    });

    await step('H8', async () => {
      mkRoom('h8', { kind: 'solo' });
      const A = await device('H8A', 'u1', seedOf('u1', [rowOf('h8', 'u1', 9)]));
      await goHome(A.pg);
      await tap(A.pg, 'h8', 'ask'); await sleep(150);
      const v = await view(A.pg); const c = cardOf(v, 'h8');
      ok('H8 部屋なし＝カードの名と確かめの名が do the math・［消す］', !!c && c.name === 'do the math' && c.q === Q('do the math'), v);
      await A.pg.goto(`http://127.0.0.1:${port}/taikyoku.html?room=h8`); await roomReady(A.pg); await rulesPage(A.pg);
      ok('H8 部屋なしの対局のルールの頁に［部屋を消す］は無い（RULEKESU＝消すはホームのカードだけ）', !(await has(A.pg, '#rRules #rDelRoom')) && !(await has(A.pg, '#rDelRoom')) && (await has(A.pg, '#rRules')));
    });

    await step('H9', async () => {
      mkRoom('h9');
      const A = await device('H9A', 'u1', seedOf('u1', [rowOf('h9', 'u1', 9)], { [PDEL('u1', 'h9')]: 'op-h9' }));
      ctl('H9A').force = [{ ok: false, err: 'gone' }];
      await goHome(A.pg);
      await waitFor(async () => (await lsRaw(A.pg, PDEL('u1', 'h9'))) === null, 4000); await sleep(300);
      const v = await view(A.pg); const r = await rowL(A.pg, 'h9');
      ok('H9 開いた時の送りの返しが gone＝通ったと見る（カード無し・印無し・控えに deleted_at）', !v.ids.includes('h9') && delW('H9A').length === 1 && delW('H9A')[0].op_id === 'op-h9' && (await lsRaw(A.pg, PDEL('u1', 'h9'))) === null && !!r && typeof r.deleted_at === 'string', [r, delW('H9A').length]);
    });

    await step('H10', async () => {
      mkRoom('h10');
      const out = [{ op_id: 'o1', ops: [{ op: 'extra_add', table_id: 't1', member_id: 'm1', kind: 'chip', add: 1, follow: true }] }];
      const A = await device('H10A', 'u1', seedOf('u1', [rowOf('h10', 'u1', 9)], { [OUT('u1', 'h10')]: out }));
      await goHome(A.pg);
      ctl('H10A').force = [{ ok: false, err: 'bad', at: 'x' }];
      await tap(A.pg, 'h10', 'ask'); await sleep(100); await tap(A.pg, 'h10', 'go');
      await waitFor(async () => { const c = cardOf(await view(A.pg), 'h10'); return c && !!c.e; }, 4000);
      const v = await view(A.pg); const c = cardOf(v, 'h10');
      ok('H10 本当に断られた（bad）→カードが戻り短い字・［消す］在る', !!c && !!c.e && c.x === true, v);
      const o = await ls(A.pg, OUT('u1', 'h10'));
      ok('H10 印が無い・並びは残る・倉庫は消えていない', (await lsRaw(A.pg, PDEL('u1', 'h10'))) === null && Array.isArray(o) && o.length === 1 && !DB.get('h10').deleted_at, o);
    });

    await step('H11', async () => {
      mkRoom('h11');
      const A = await device('H11A', 'u1', seedOf('u1', [rowOf('h11', 'u1', 9)], { [PDEL('u1', 'h11')]: 'op-h11' }));
      const [dh, rel] = holdP(); ctl('H11A').delHold = dh;
      await A.pg.goto(`http://127.0.0.1:${port}/taikyoku.html?room=h11`);
      const t = await waitFor(async () => { const p = new URL(A.pg.url()).pathname; return p === '/' || p === '/index.html'; }, 5000);
      ok('H11 部屋の頁を開いた時に印が在る＝ホームへ', t >= 0, A.pg.url());
      await waitFor(async () => delW('H11A').length >= 1, 4000);
      const w = delW('H11A');
      ok('H11 ホームが印の op_id で送る（1回だけ・点の送りも無い）', w.length === 1 && w[0].op_id === 'op-h11' && LOG.filter((x) => x.dev === 'H11A' && x.fn === 'mj_write' && !x.ops.includes('room_delete')).length === 0, w.map((x) => x.op_id));
      rel();
      await waitFor(async () => !!DB.get('h11').deleted_at && (await lsRaw(A.pg, PDEL('u1', 'h11'))) === null, 4000);
      ok('H11 通った＝印が消えカード無し', !!DB.get('h11').deleted_at && !(await view(A.pg)).ids.includes('h11'));
    });

    await step('R1', async () => { NAVHOLD = null;
      // RULEKESU：ルールの頁の［部屋を消す］は外した＝部屋の頁が消すの印を見るのは開いた時だけ（A32 §4 delLeave）。その道で並びを空にしない
      mkRoom('r1');
      const g = (id, m) => ({ op_id: id, ops: [{ op: 'extra_add', table_id: 't1', member_id: m, kind: 'chip', add: 1, follow: true }] });
      const A = await device('R1A', 'u1', seedOf('u1', [rowOf('r1', 'u1', 9)], { [OUT('u1', 'r1')]: [g('r1g1', 'm1'), g('r1g2', 'm2')], [PDEL('u1', 'r1')]: 'op-r1' }));
      ctl('R1A').force = [{ ok: false, err: 'bad', at: 'x' }];
      await A.pg.goto(`http://127.0.0.1:${port}/taikyoku.html?room=r1`);
      await A.pg.waitForURL((u) => ['/', '/index.html'].includes(u.pathname), { timeout: 10000 }).catch(() => {});
      await waitFor(async () => delW('R1A').length >= 1 && delW('R1A')[0].res !== undefined, 5000);
      await A.pg.waitForSelector('#btnOut'); await sleep(600);
      ok('R1 印が在る部屋の頁＝点も消すも送らずホームへ（送りはホーム）', LOG.filter((x) => x.dev === 'R1A' && x.fn === 'mj_write' && !x.ops.includes('room_delete')).length === 0 && delW('R1A').length === 1 && delW('R1A')[0].op_id === 'op-r1', LOG.filter((x) => x.dev === 'R1A').map((x) => x.fn + ':' + (x.op_id || '')));
      const o2 = await ls(A.pg, OUT('u1', 'r1')); const c = cardOf(await view(A.pg), 'r1');
      ok('R1 ホームで断られた＝カードが戻り字・並びに2組とも残る・倉庫は消えていない', !!c && !!c.e && Array.isArray(o2) && o2.length === 2 && o2[0].op_id === 'r1g1' && o2[1].op_id === 'r1g2' && !DB.get('r1').deleted_at && (await lsRaw(A.pg, PDEL('u1', 'r1'))) === null, [o2, c]);
    });

    await step('T1', async () => {
      mkRoom('t1'); mkRoom('t1b');
      const A = await device('T1A', 'u1', seedOf('u1', [rowOf('t1', 'u1', 9), rowOf('t1b', 'u1', 8)]));
      await goHome(A.pg);
      const oldOpen = myRoomsOf('u1', { p_limit: 50 }, 'open'), oldDel = myRoomsOf('u1', { p_limit: 50 }, 'deleted');
      ctl('T1A').by['mj_my_rooms:open#2'] = { delayMs: 800, force: [clone(oldOpen)] };
      ctl('T1A').by['mj_my_rooms:deleted#2'] = { delayMs: 800, force: [clone(oldDel)] };
      ctl('T1A').by['mj_my_rooms:open#3'] = { force: [clone(oldOpen)] };
      ctl('T1A').by['mj_my_rooms:deleted#3'] = { force: [clone(oldDel)] };
      await tap(A.pg, 't1', 'ask'); await sleep(100); await tap(A.pg, 't1', 'go');
      await waitFor(async () => !!DB.get('t1').deleted_at && (await lsRaw(A.pg, PDEL('u1', 't1'))) === null, 4000); await sleep(200);
      await A.pg.evaluate(() => document.getElementById('hBandAgain').click()); // 消した後の読み直し（古い一覧を遅れて返す）
      await waitFor(async () => LOG.filter((x) => x.dev === 'T1A' && x.fn === 'mj_my_rooms' && x.n === 2).length >= 2, 4000);
      await sleep(1400);
      const v = await view(A.pg); const r = await rowL(A.pg, 't1');
      ok('T1 消した後の読みが古い一覧を遅れて返す→カードは戻らない・他は残る', !v.ids.includes('t1') && v.ids.includes('t1b') && !!DB.get('t1').deleted_at, v);
      ok('T1 控えの deleted_at が残る', !!r && typeof r.deleted_at === 'string', r);
      await A.pg.evaluate(() => document.getElementById('hBandAgain').click()); // 描き直し（読み直し）
      await waitFor(async () => LOG.filter((x) => x.dev === 'T1A' && x.fn === 'mj_my_rooms' && x.n === 3).length >= 2, 4000);
      await sleep(600);
      const v2 = await view(A.pg); const r2 = await rowL(A.pg, 't1');
      ok('T1 後の描き直しも古い一覧→カードは戻らない・控えの deleted_at が残る（doneNow）', !v2.ids.includes('t1') && v2.ids.includes('t1b') && !!r2 && typeof r2.deleted_at === 'string', [v2.ids, r2]);
    });

    // 3z（12-02 触り）：他の端末で作った部屋（この端末の控えに行が無い・倉庫の行だけでカード）を消す→消す前の古い一覧が遅れて返ってもカードは戻らない
    await step('T3', async () => {
      mkRoom('t3'); mkRoom('t3b');
      const A = await device('T3A', 'u1', seedOf('u1', [rowOf('t3b', 'u1', 8)]));
      await goHome(A.pg);
      const pre = await view(A.pg); const r0 = await rowL(A.pg, 't3');
      ok('T3 前提：t3 は控えに行が無く倉庫の行でカードが出る', pre.ids.includes('t3') && r0 === null, [pre.ids, r0]);
      const oldOpen = myRoomsOf('u1', { p_limit: 50 }, 'open'), oldDel = myRoomsOf('u1', { p_limit: 50 }, 'deleted');
      ctl('T3A').by['mj_my_rooms:open#2'] = { delayMs: 800, force: [clone(oldOpen)] };
      ctl('T3A').by['mj_my_rooms:deleted#2'] = { delayMs: 800, force: [clone(oldDel)] };
      await tap(A.pg, 't3', 'ask'); await sleep(100); await tap(A.pg, 't3', 'go');
      await waitFor(async () => !!DB.get('t3').deleted_at && (await lsRaw(A.pg, PDEL('u1', 't3'))) === null, 4000); await sleep(200);
      await A.pg.evaluate(() => document.getElementById('hBandAgain').click()); // 消した後の読み直し（消す前の一覧を遅れて返す）
      await waitFor(async () => LOG.filter((x) => x.dev === 'T3A' && x.fn === 'mj_my_rooms' && x.n === 2).length >= 2, 4000);
      await sleep(1400);
      const v = await view(A.pg);
      ok('T3 送りが通って印を外した後に古い一覧が来てもカードは戻らない・他は残る', !v.ids.includes('t3') && v.ids.includes('t3b') && !!DB.get('t3').deleted_at, v.ids);
    });

    await step('T2', async () => {
      mkRoom('t2'); mkRoom('t2b');
      const A = await device('T2H', 'u1', seedOf('u1', [rowOf('t2', 'u1', 9), rowOf('t2b', 'u1', 8)]));
      const oldOpen = myRoomsOf('u1', { p_limit: 50 }, 'open'), oldDel = myRoomsOf('u1', { p_limit: 50 }, 'deleted');
      let go; const hold = new Promise((s) => { go = s; });
      ctl('T2H').by['mj_my_rooms:open#1'] = { hold, force: [clone(oldOpen)] };
      ctl('T2H').by['mj_my_rooms:deleted#1'] = { hold, force: [clone(oldDel)] };
      await A.pg.goto(`http://127.0.0.1:${port}/index.html`); await A.pg.waitForSelector('#btnOut');
      await waitFor(async () => LOG.filter((x) => x.dev === 'T2H' && x.fn === 'mj_my_rooms').length >= 2, 3000);
      // 同じ端末（同じ localStorage）の別の頁で部屋の頁から消す＝印はホームの読みより新しい（A32：部屋の頁はホームへ移り、そのホームが送る）
      const R = await A.ctx.newPage(); R.setDefaultTimeout(SELF ? 6000 : 15000);
      await R.addInitScript(() => { window.__dev = 'T2R'; });
      await R.goto(`http://127.0.0.1:${port}/index.html`); await R.waitForSelector('#tsuzuki .h-card[data-rid="t2"] .h-x'); await sleep(450); // RULEKESU：消すは別の頁のホームのカードから（印は読みより新しい）
      await R.click('#tsuzuki .h-card[data-rid="t2"] .h-x'); await R.waitForSelector('[data-x="go"][data-rid="t2"]'); await R.click('[data-x="go"][data-rid="t2"]');
      await waitFor(async () => !!DB.get('t2').deleted_at && typeof ((await rowL(A.pg, 't2')) || {}).deleted_at === 'string', 5000);
      const r0 = await rowL(A.pg, 't2');
      go(); await sleep(900);
      const v = await view(A.pg); const r = await rowL(A.pg, 't2');
      ok('T2 前提：別の頁で消して控えに deleted_at（送りは移った先のホーム）', !!DB.get('t2').deleted_at && !!r0 && typeof r0.deleted_at === 'string' && delW('T2R').length === 1, [r0, delW('T2R').length]);
      ok('T2 読みより新しい印＝遅れた古い一覧でカードを戻さない・他は残る', !v.ids.includes('t2') && v.ids.includes('t2b'), v);
      ok('T2 印（deleted_at）を外さない', !!r && typeof r.deleted_at === 'string', r);
      await R.close().catch(() => {});
    });

    await step('S1', async () => {
      mkRoom('s1');
      const A = await device('S1A', 'u1', seedOf('u1', [rowOf('s1', 'u1', 9)]), () => {
        const f = Storage.prototype.setItem;
        Storage.prototype.setItem = function (k, v) { if (String(k).startsWith('mj-pending-delete:')) throw new Error('QuotaExceededError'); return f.call(this, k, v); };
      });
      await goHome(A.pg);
      await tap(A.pg, 's1', 'ask'); await sleep(100); await tap(A.pg, 's1', 'go'); await sleep(600);
      const v = await view(A.pg); const c = cardOf(v, 's1');
      ok('S1 印を書けない＝カードは残り「この端末に書けないため消せません」', !!c && c.e === 'この端末に書けないため消せません', v);
      ok('S1 mj_write を送らない・倉庫は消えていない', delW('S1A').length === 0 && !DB.get('s1').deleted_at, delW('S1A'));
    });

    // 3y（12-02 触り P3）：確かめを開いた・カードを消した直後の2度目の押しが隣のカードのリンクや［消す］に当たらない。間が空けば押せる
    await step('H12', async () => {
      mkRoom('h12a', { name: '一の会' }); mkRoom('h12b', { name: '二の会' });
      const A = await device('H12A', 'u1', seedOf('u1', [rowOf('h12a', 'u1', 9), rowOf('h12b', 'u1', 8)]));
      await goHome(A.pg);
      const here = () => A.pg.evaluate(() => location.pathname);
      await tap(A.pg, 'h12a', 'ask');
      await A.pg.click('#tsuzuki .h-card[data-rid="h12a"] a.h-cont', { noWaitAfter: true }); await sleep(300);
      const v0 = await view(A.pg);
      ok('H12 確かめを開いてすぐの2度目（そのカードのリンク）で部屋へ行かない・確かめは開いたまま', (await here()) === '/index.html' && !!cardOf(v0, 'h12a') && cardOf(v0, 'h12a').go, v0);
      await sleep(100); await tap(A.pg, 'h12a', 'go');
      await A.pg.click('#tsuzuki .h-card[data-rid="h12b"] a.h-cont', { noWaitAfter: true });
      await tap(A.pg, 'h12b', 'ask'); await sleep(300);
      const v1 = await view(A.pg); const b1 = cardOf(v1, 'h12b');
      ok('H12 消した直後の2度目（隣のリンク・隣の［消す］）で部屋へ行かない・隣の確かめも開かない', (await here()) === '/index.html' && !cardOf(v1, 'h12a') && !!b1 && !b1.xq && b1.x === true, v1);
      await sleep(300); await tap(A.pg, 'h12b', 'ask'); await sleep(150);
      const v2 = await view(A.pg); const b2 = cardOf(v2, 'h12b');
      ok('H12 間が空けば隣の［消す］で確かめが開く（送りは1本だけ）', !!b2 && b2.go && delW('H12A').length === 1, v2);
    });
    // HOMEDBL（SIM-ZEN G1）：［消す］を決めた直後・［ほか n 部屋］の直後の2度目が一覧の外のタイル・出てきたカードのリンクに当たっても頁を移らない
    await step('H13', async () => {
      mkRoom('h13a', { name: '十三の会' });
      const A = await device('H13A', 'u1', seedOf('u1', [rowOf('h13a', 'u1', 9)]));
      await goHome(A.pg);
      const ht = await A.pg.evaluate(() => { const a = document.getElementById('hRireki'); return [a && a.getAttribute('href'), a && a.textContent, document.querySelector('.h-grid').textContent.includes('待ち読み')]; });
      ok('H13 HOMEHIST-B ホームに［対局履歴］（/senseki.html?rireki=1）・［待ち読み］は無い', ht[0] === '/senseki.html?rireki=1' && (ht[1] || '').includes('対局履歴') && ht[2] === false, ht);
      const here = () => A.pg.evaluate(() => location.pathname);
      await tap(A.pg, 'h13a', 'ask'); await sleep(500);
      await tap(A.pg, 'h13a', 'go');
      await A.pg.click('.h-grid a.h-tile[href="senseki.html"]', { noWaitAfter: true }); await sleep(300);
      ok('H13 消した直後の2度目（下の［戦績］）で頁を移らない・消す送りは1本', (await here()) === '/index.html' && delW('H13A').length === 1, [await here(), delW('H13A').length]);
      await sleep(300);
      await A.pg.click('.h-grid a.h-tile[href="senseki.html"]'); await A.pg.waitForURL(/senseki/, { timeout: 8000 }).catch(() => {});
      ok('H13 間が空けば［戦績］へ行ける', (await here()) === '/senseki.html', await here());
    });
    await step('H14', async () => {
      for (const r of ['h14a', 'h14b', 'h14c', 'h14d']) mkRoom(r, { name: '会' + r });
      const A = await device('H14A', 'u1', seedOf('u1', [rowOf('h14a', 'u1', 9), rowOf('h14b', 'u1', 8), rowOf('h14c', 'u1', 7), rowOf('h14d', 'u1', 6)]));
      await goHome(A.pg);
      const here = () => A.pg.evaluate(() => location.pathname);
      await A.pg.click('#tsuzuki button[data-more]');
      await A.pg.click('#tsuzuki .h-card[data-rid="h14d"] a.h-cont', { noWaitAfter: true }); await sleep(300);
      const n = await A.pg.evaluate(() => document.querySelectorAll('#tsuzuki .h-card:not([hidden])').length);
      ok('H14 ［ほか n 部屋］の直後の2度目（出てきたカード）で部屋へ行かない・4部屋が出る', (await here()) === '/index.html' && n === 4, [await here(), n]);
    });
    // HOMEDBL 本番前 止め1：確かめが2つ開いている時、A の［消す］の2度目（指の下へ来た B の［消す］）で B を消さない。間が空けば B も消せる
    await step('H15', async () => {
      mkRoom('h15a', { name: '甲の会' }); mkRoom('h15b', { name: '乙の会' });
      const A = await device('H15A', 'u1', seedOf('u1', [rowOf('h15a', 'u1', 9), rowOf('h15b', 'u1', 8)]));
      await goHome(A.pg);
      await tap(A.pg, 'h15a', 'ask'); await sleep(500); await tap(A.pg, 'h15b', 'ask'); await sleep(500);
      const v0 = await view(A.pg);
      ok('H15 確かめが2つ開く', !!cardOf(v0, 'h15a') && !!cardOf(v0, 'h15a').go && !!cardOf(v0, 'h15b') && !!cardOf(v0, 'h15b').go, v0);
      await tap(A.pg, 'h15a', 'go');
      await tap(A.pg, 'h15b', 'go'); await sleep(300);
      const v1 = await view(A.pg); const b1 = cardOf(v1, 'h15b');
      ok('H15 A を消した直後の2度目（B の［消す］）で B は消えない・確かめは開いたまま・消す送りは A の1本だけ', !cardOf(v1, 'h15a') && !!b1 && !!b1.go && delW('H15A').length === 1 && !DB.get('h15b').deleted_at, [v1, delW('H15A').length]);
      await sleep(300); await tap(A.pg, 'h15b', 'go');
      ok('H15 間が空けば B の［消す］で B も消える（送りは2本）', (await gone(A.pg, 'h15b')) && (await waitFor(async () => delW('H15A').length === 2, 4000)) >= 0, delW('H15A').length);
    });
  } catch (e) { fail++; bad.push('止まった: ' + String(e.message || e).split('\n').slice(0, 4).join(' | ')); }
  for (const c of ctxs) await c.close().catch(() => {});
  return { pass, fail, bad };
}

const GH = 'js/gamen-home.mjs', HM = 'js/heya-modosu.mjs', GR = 'js/gamen-room.mjs';
const MUT = [
  { file: GH, from: "  if (k === 'go' || k === 'lgo') { quietOut = performance.now() + QUIET; quietRid = rid; } // HOMEDBL\n", to: '', name: '消した直後の2度目で一覧の外へ移る（HOMEDBL）', only: 'H13' },
  { file: GH, from: "showAll = true; repaint(); quietOut = performance.now() + QUIET; quietRid = ''; return; }", to: 'showAll = true; repaint(); return; }', name: '［ほか n 部屋］の2度目で部屋へ行く（HOMEDBL）', only: 'H14' },
  { file: GH, from: '(ev.target.closest(KEEP_X) || {}).dataset?.rid !== quietRid)', to: '!ev.target.closest(KEEP_X))', also: ["  if (performance.now() < quietOut && rid !== quietRid) return; // HOMEDBL 止め1：決めた直後は他の部屋の釦を動かさない\n", ''], name: '確かめが2つ開いている時 A の［消す］の2度目が B の［消す］に当たって B も消す（HOMEDBL 止め1）', only: 'H15' },
  // 持ち主だけ（§2）
  { file: GH, from: "null, r.owner === true && !(lx && lx.not_owner), lv); // A28", to: "null, true); // A28", name: '倉庫の行の owner を見ない（誰のカードにも［消す］）', only: 'H1' },
  { file: GH, from: "lt && lt.gate, r.owner === true && !r.not_owner, lv);", to: "lt && lt.gate, true);", name: '控えのカードの owner を見ない', only: 'H1' },
  { file: GH, from: "null, r.owner === true && !(lx && lx.not_owner), lv); // A28", to: "null, r.owner === true); // A28", name: 'not_owner を見ない（mj_role の後も［消す］）', only: 'H6' },
  { file: GH, from: "if (e === 'mj_role') patchRoom(uid, rid, { not_owner: true });", to: "if (e === 'mj_role') { /* 壊し */ }", name: 'mj_role で not_owner を書かない', only: 'H6' },
  // 確かめ（§2）
  { file: GH, from: "  const s = ui.get(rid) || {};", to: "  const s = ui.get(rid) || [...ui.values()][0] || {};", name: '確かめが他のカードにも出る', only: 'H2' },
  { file: GH, from: "(n || (cp && cp.st && cp.st.needs_upload) ? '<p class=\"setsumei h-xq-n\">", to: "(false ? '<p class=\"setsumei h-xq-n\">", name: '未送信の n組を出さない', only: 'H2' },
  { file: GH, from: "else if (k === 'no') { ui.delete(rid); repaint(); }", to: "else if (k === 'no') { /* 壊し */ }", name: '［やめる］で元に戻らない', only: 'H2' },
  // 通った時（§2）
  { file: GH, from: "localStorage.removeItem(OUTB(uid, rid)); localStorage.removeItem('mj-pending-close:'", to: "localStorage.removeItem('mj-pending-close:'", name: '通っても並びの鍵を残す', only: 'H3' },
  { file: GH, from: "localStorage.removeItem('mj-pending-close:' + uid + ':' + rid); } catch", to: "} catch", name: '通っても閉じる印を残す', only: 'H3' },
  { file: GH, from: "    drop();\n    try { localStorage.removeItem(OUTB", to: "    try { localStorage.removeItem(OUTB", name: '通っても PDEL を残す', only: 'H3,H9' },
  { file: GH, from: "    patchRoom(uid, rid, { deleted_at: new Date().toISOString(), gone: false });\n", to: '', name: '控えに deleted_at を書かない', only: 'H3,H9,T1' },
  { file: GH, from: "    if (mine) { doneNow.add(rid); ui.delete(rid); repaint(); }", to: "    if (mine) { doneNow.add(rid); ui.delete(rid); repaint(); document.body.insertAdjacentHTML('afterbegin', '<div class=\"obi h-del\">「x」を消しました<button data-undo=\"x\">元に戻す</button></div>'); }", name: '通った時に帯と字を出す（A27-2 の前の形）', only: 'H3' },
  { file: GH, from: "if (res.ok === true || e === 'gone') { // gone", to: "if (res.ok === true) { // gone", name: '返しの gone を通ったと見ない', only: 'H9' },
  // 送り直し（A32 §2・§3）
  { file: GH, from: "  const op = pdelOf(uid, rid);\n", to: "  const op = pdelOf(uid, rid) && uuid();\n", name: '送り直しで op_id を替える', only: 'H4,H5,H7' },
  { file: GH, from: "|| KEEP_DEL.has(e)) return;", to: ") return;", name: '網の失敗・ログイン切れで印を捨ててカードを戻す', only: 'H4,H5' },
  { file: GH, from: "  resendAll(u.id); // A32 §3", to: "  // 壊し", name: '開いた時に送り直さない', only: 'H4,H7,H9' },
  { file: GH, from: "window.addEventListener('online', () => resendAll(curUid));", to: "// 壊し", name: 'online で送り直さない', only: 'H5' },
  // A32 §1：その場でカードを出さない
  { file: GH, from: "!late.has(r.room_id) && !hideDel(uid, r.room_id)); // A32", to: "!late.has(r.room_id)); // A32", name: '倉庫の行は印が在っても出す（返しを待ってから消える）', only: 'H3,H7' },
  { file: GH, from: "!doneNow.has(x.room_id) && !hideDel(uid, x.room_id)); // A32", to: "!doneNow.has(x.room_id)); // A32", name: '控えのカードは印が在っても出す', only: 'H7' },
  // 本当に断られた（§2）
  { file: GH, from: "  drop();\n  if (e === 'mj_role')", to: "  if (e === 'mj_role')", name: '断られても印を残す（カードが戻らない）', only: 'H6,H10' },
  { file: GH, from: "  if (mine) { ui.set(rid, { open: false, msg: errText(res, 'delete') }); repaint(); }", to: "  // 壊し", name: '断られた時に字を出さず描き直さない', only: 'H6,H10' },
  // §2.1
  { file: GH, from: "typeof x.deleted_at === 'string' && Date.parse(x.deleted_at) >= t0).map((x) => x.room_id)]);", to: "false).map((x) => x.room_id)]);", name: 'カードの読みの t0 の守りを外す', only: 'T2' },
  { file: GH, from: 'new Set([...doneNow, ...all.filter(', to: 'new Set([...all.filter((x) => doneNow.has(x.room_id)).map((x) => x.room_id), ...all.filter(', name: '3z doneNow を控えの中だけで拾う（他の端末の部屋が戻る）', only: 'T3' },
  { file: HM, from: "    if (typeof t0 === 'number' && Date.parse(x.deleted_at) >= t0) continue;", to: '', name: '消した一覧の読みの t0 の守りを外す', only: 'T2' },
  { file: GH, from: "    if (mine) { doneNow.add(rid); ui.delete(rid); repaint(); }", to: "    if (mine) { ui.delete(rid); repaint(); }", name: 'doneNow を足さない', only: 'T1' },
  // §2.2（A32 §1.1）
  { file: GH, from: "if (!pdelOf(uid, rid)) { ui.set(rid, { open: false, msg: 'この端末に書けないため消せません' }); repaint(); return; }", to: "if (false) { /* 壊し */ }", name: '印を書けない時に字を出さない', only: 'S1' },
  // 3y：消した・開いた直後の2度目の押し
  { file: GH, from: "  if (quietSel && performance.now() < quietTo && ev.target.closest(quietSel)) { ev.preventDefault(); return; } // 3y\n", to: '', name: '2度目の押しを捨てない（隣のリンクで部屋へ行く）', only: 'H12' },
  { file: GH, from: "{ goDel(curUid, rid); quietTo = performance.now() + QUIET; quietSel = 'a.h-cont, .h-x'; }", to: "quietSel = 'a.h-cont'; }", name: '消した直後に隣の［消す］を捨てない', only: 'H12' },
  { file: GH, from: "ui.set(rid, { open: true }); repaint(); quietTo = performance.now() + QUIET; quietSel = 'a.h-cont'; }", to: "repaint(); }", name: '確かめを開いた直後のリンクを捨てない', only: 'H12' },
  // 部屋の頁（A32 §4）
  { file: GR, from: ">変更履歴</button>' : '') + close); // RULEKESU", to: ">変更履歴</button>' : '') + close + '<div class=\"r-close\" id=\"rDelBox\"><button class=\"btn btn-aka-line\" id=\"rDelRoom\">部屋を消す</button></div>'); // 壊し RULEKESU", name: 'ルールの頁に［部屋を消す］を出す（RULEKESU の前の形）', only: 'H8' },
  { file: GR, from: "if (delOn()) { stopped = 'deleted'; setTimeout(() => { if (!dead) delLeave(); }, 0); }", to: "if (false) { /* 壊し */ }", name: '部屋の頁を開いた時に印が在ってもホームへ移らない', only: 'H11' },
  { file: GR, from: "    clearTimeout(mergeTimer); clearTimeout(retryTimer);\n    leaveChan();\n    location.assign('/');", to: "    outbox = []; clearTimeout(mergeTimer); clearTimeout(retryTimer);\n    leaveChan();\n    location.assign('/');", name: 'ホームへ移る時に並びを空にする（v1.1 止め2）', only: 'R1', engine: 'chromium' }, // WebKit は送り中の返りを切る＝この壊しは WebKit では起こり得ない（返りが並びを書かない）・Chromium だけで赤を測る
];
// --dry：画面を開かず、壊しの字（from と also）が配る中身（改行は LF に揃えた物）にちょうど1つずつ在るかだけ数える
function dryCheck() {
  const cache = {}; let bad = 0, n = 0;
  for (const m of MUT) {
    if (!(m.file in cache)) cache[m.file] = fs.readFileSync(path.join(ROOT, m.file), 'utf8').replace(/\r\n/g, '\n');
    const b = cache[m.file];
    const xs = [m.from, ...(m.also ? (Array.isArray(m.also[0]) ? m.also : [m.also]).map((p) => p[0]) : [])];
    for (const x of xs) { n++; const c = b.split(x).length - 1; if (c !== 1) { bad++; console.log('✗ ' + m.file + ' に ' + c + ' 個（1つでない）: ' + m.name + '  ' + JSON.stringify(x).slice(0, 120)); } }
  }
  console.log('dry: 壊し ' + MUT.length + '・字 ' + n + '・1つでない ' + bad);
  console.log('KEKKA ' + JSON.stringify({ passed: n - bad, failed: bad, mimiso: 0 }));
  return bad;
}
(async () => {
  if (DRY) process.exit(dryCheck() ? 1 : 0);
  LIB = await import(pathToFileURL(path.join(ROOT, 'lib/room-state.mjs')).href);
  const RLm = await import(pathToFileURL(path.join(ROOT, 'lib/rules.mjs')).href);
  RULES = RLm.rulesOk({ ...RLm.defaultRules(4), rate: 100, chip_pt10: 20 }).rules;
  await new Promise((s) => srv.listen(0, '127.0.0.1', s));
  const port = srv.address().port;
  const br = await (CHROMIUM ? pw.chromium : pw.webkit).launch();
  const nm = CHROMIUM ? 'Chromium' : 'WebKit';
  let code = 0;
  if (!SELF) {
    const r = await run(br, port);
    console.log(nm + ' ' + r.pass + '/' + (r.pass + r.fail));
    for (const b of r.bad) console.log('  ✗ ' + b);
    console.log('KEKKA ' + JSON.stringify({ passed: r.pass, failed: r.fail, mimiso: 0 }));
    code = r.fail ? 1 : 0;
  } else {
    let red = 0;
    const base = process.env.ONLY;
    const MU = MUT.filter((m) => !m.engine || m.engine === (CHROMIUM ? 'chromium' : 'webkit')); // この機械に当たる壊しだけ
    if (MU.length !== MUT.length) console.log('この機械に当たらない壊し ' + (MUT.length - MU.length) + '（外した）');
    for (const m of MU) {
      const key = (b) => b.split('  ')[0];
      mutate = null; process.env.ONLY = m.only || '';
      const base0 = new Set((await run(br, port)).bad.map(key));
      mutate = m;
      const r = await run(br, port);
      const nb = r.bad.filter((b) => !base0.has(key(b)));
      if (nb.length) red++;
      console.log((nb.length ? '赤 ' : '★緑（効いていない）') + m.name + '  新しい赤 ' + nb.length + '（壊す前から赤 ' + base0.size + '）' + (nb.length ? '  例: ' + nb[0].slice(0, 160) : ''));
    }
    mutate = null; process.env.ONLY = base || '';
    console.log(nm + ' 壊し ' + red + '/' + MU.length + ' 赤');
    console.log('KEKKA ' + JSON.stringify({ passed: red, failed: MU.length - red, mimiso: 0 }));
    code = red === MU.length ? 0 : 1;
  }
  await br.close(); srv.close(); process.exit(code);
})();
