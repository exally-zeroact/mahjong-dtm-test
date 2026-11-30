// K-2「変更履歴から取り消す」の画面の台（memory/mahjong_tataki_2026-11-20/k2scr_sadame_v3.md v3.1 §5）。
// 形は gamen_pb-e2e.cjs の写し（偽の倉庫 /__rpc・本物の taikyoku.html・倉庫へは行かない）。偽の倉庫の mj_read 'history' は R.hist（組）を新しい順に limit 組・before_id（min_id より小さい組）で返す（schema.sql の history の形）。
// 段：K1 一覧と［もっと見る］（上限なし）／K2 点の直しの取り消しが1回・2度目は出ない／K3 開始の取り消し＝hanchan_void untouched_after＝max_id
//     K4 touched・hidden>0 は釦なし／K5 止まっている並びの門で止まる／K6 一覧の中に説明の字なし・読み直しで釦が消える
//     K8（3l F5）この画面の写しに無い半荘（リーグの日・古い日）の組は「?回目」でなく「ほかの対局の半荘」
// node gamen_k2-e2e.cjs <作業木> [--self] [--chromium]（既定 WebKit）・ONLY=K1,K3 で段を選ぶ
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), { pathToFileURL } = require('url');
const pw = require(require.resolve('playwright', { paths: ['C:/Users/zeroa/Exally-test'] }));
const ROOT = path.resolve(process.argv[2]);
const SELF = process.argv.includes('--self');
const CHROMIUM = process.argv.includes('--chromium');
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
export async function rpcRaw(fn, args) { return await sb().rpc(fn, args); } // 2b：部屋の mj_read・mj_write は rpcRaw を通る＝偽の sb へ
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
const ctl = (dev) => (CTL[dev] = CTL[dev] || { force: [], by: {}, page: {} });
let LW = 1; // 書いた順（p_open の並び）
const clone = (x) => JSON.parse(JSON.stringify(x));
const NOW = () => new Date().toISOString();
const sleep = (ms) => new Promise((s) => setTimeout(s, ms));
const U = (c) => c.repeat(8) + '-' + c.repeat(4) + '-4' + c.repeat(3) + '-8' + c.repeat(3) + '-' + c.repeat(12);
const M1 = U('1'), M2 = U('2'), M3 = U('3'), M4 = U('4'), M5 = U('5'), MA = U('a'), MC = U('c'), M9 = U('9');
const SEATS = [M2, M3, M4, M5];
// yamada＝倉庫に先に入った「山田」（mB＝M1・他の端末が足した・席にはいない）
function stOf(yamada = true) {
  let st = LIB.emptyState(); st.rules = RULES;
  const ops = [...(yamada ? [{ op: 'member_add', member_id: M1, name: '山田' }] : []), { op: 'member_add', member_id: M2, name: '鈴木' }, { op: 'member_add', member_id: M3, name: '佐藤' }, { op: 'member_add', member_id: M4, name: '高橋' }, { op: 'member_add', member_id: M5, name: '伊藤' }];
  ops.push({ op: 'session_add', session_id: 's1', date: '2026-11-21', rate: 100 }, { op: 'table_add', table_id: 't1', session_id: 's1', label: '卓1' },
    { op: 'table_seats', table_id: 't1', seats: SEATS }, { op: 'hanchan_start', hanchan_id: 'h1', table_id: 't1', seats: SEATS, cells: [40000, 30000, 20000, 10000] });
  const r = LIB.applyOps(st, ops, { roomRules: RULES, now: '2026-11-21T00:00:00Z', role: 'kan' });
  if (!r.ok) throw new Error('台の op が弾かれた ' + JSON.stringify(r.res));
  return r.state;
}
function mkRoom(rid, { kind = 'solo', closed = false, owner = 'u1', name, yamada = true } = {}) {
  DB.set(rid, { users: new Set([owner]), lw: LW++, settled: false, kind, name: name || (kind === 'solo' ? '対局' : '会' + rid), rules: RULES, closed, owner, deleted_at: null, read_ver: 1, channel_key: 'ch-' + rid, st: stOf(yamada), results: new Map() });
}
// 他の端末が倉庫に人を足した（この端末はまだ読んでいない）
function dbAdd(rid, mid, name) {
  const R = DB.get(rid);
  const r = LIB.applyOps(R.st, [{ op: 'member_add', member_id: mid, name }], { roomRules: R.rules, now: NOW(), role: 'kan' });
  if (!r.ok) throw new Error('dbAdd ' + JSON.stringify(r.res));
  R.st = r.state; R.st.rules = R.rules; R.read_ver++; R.lw = LW++;
}
const stOut = (st) => { const o = clone(st); delete o.rules; delete o.needs_upload; delete o.loaded; delete o.absent; return o; };
function mjRead(uid, a) {
  const R = DB.get(a.p_room_id);
  if (!R || R.deleted_at) return { ok: false, err: 'gone' };
  R.users.add(uid);
  const args = a.p_args && typeof a.p_args === 'object' ? a.p_args : {};
  const room = { kind: R.kind, name: R.kind === 'shared' ? R.name : undefined, role: 'kan', owner: R.owner === uid, closed: R.closed, rules: R.rules, channel_key: R.kind === 'shared' ? R.channel_key : undefined };
  if (a.p_what === 'league') {
    const o = stOut(R.st);
    return { ok: true, read_ver: R.read_ver, room, league: { league_id: args.league_id, name: 'リーグ', l: true, rules: R.rules }, days: [], st: { ...o, v: 3, members: o.members.map((m) => ({ ...m, n: 0, last: null })), loaded: o.sessions.map((s) => s.session_id), absent: [] } };
  }
  if (a.p_what === 'history') {
    const lim = Number.isInteger(args.limit) ? args.limit : 50;
    if (lim < 1 || lim > 50) return { ok: false, err: 'bad', what: 'limit' };
    const all = (R.hist || []).filter((g) => args.before_id === undefined || args.before_id === null || g.max_id < args.before_id).sort((x, y) => y.max_id - x.max_id);
    const groups = clone(all.slice(0, lim)), more = all.length > lim;
    return { ok: true, groups, more, next_before: more ? groups[groups.length - 1].min_id : null };
  }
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
  if (ops.includes('room_undelete')) {
    if (R.owner !== uid) return { ok: false, err: 'mj_role' };
    R.deleted_at = null; R.read_ver++; const res = { ok: true, read_ver: R.read_ver }; R.results.set(a.p_op_id, res); return res;
  }
  if (R.deleted_at) return { ok: false, err: 'gone' };
  if (ops.includes('room_delete')) {
    if (R.owner !== uid) return { ok: false, err: 'mj_role' };
    R.deleted_at = NOW(); R.read_ver++; const res = { ok: true, read_ver: R.read_ver }; R.results.set(a.p_op_id, res); return res;
  }
  if (R.closed) return { ok: false, err: 'bad', at: 'closed', i: 0 };
  const r = LIB.applyOps(R.st, a.p_ops, { roomRules: R.rules, now: NOW(), role: 'kan' });
  if (!r.ok) { let res = r.res; if (res.err === 'dup' && a.p_ops[res.i] && a.p_ops[res.i].op === 'member_add') res = { ...res, at: 'name' }; R.results.set(a.p_op_id, res); return res; }
  R.st = r.state; R.st.rules = R.rules; R.read_ver++; R.lw = LW++;
  const res = { ok: true, read_ver: R.read_ver }; R.results.set(a.p_op_id, res); return res;
}
/* mj_my_rooms の偽（a15_sadame §1・a6db_sadame §1 の形だけ） */
const DAY = 24 * 3600e3;
function myRoomsOf(uid, a, list) {
  const lim = Math.max(1, Math.min(50, a.p_limit || 50));
  let rows;
  if (list === 'deleted') {
    rows = [...DB.entries()].filter(([, R]) => R.owner === uid && R.deleted_at && Date.now() - Date.parse(R.deleted_at) <= 7 * DAY)
      .map(([rid, R]) => ({ room_id: rid, kind: R.kind, name: R.kind === 'shared' ? R.name : null, role: 'owner', closed: R.closed, created_at: '2026-11-21T00:00:00Z', last_write_at: null, last_date: '2026-11-21', hanchan_n: 1, member_n: 4, deleted_at: R.deleted_at, undo_until: new Date(Date.parse(R.deleted_at) + 7 * DAY).toISOString() }))
      .sort((x, y) => (x.deleted_at < y.deleted_at ? 1 : x.deleted_at > y.deleted_at ? -1 : x.room_id < y.room_id ? 1 : -1));
    if (a.p_before_at) rows = rows.filter((r) => r.deleted_at < a.p_before_at || (r.deleted_at === a.p_before_at && r.room_id < a.p_before_id));
  } else {
    rows = [...DB.entries()].filter(([, R]) => R.users.has(uid) && !R.deleted_at && !R.closed && !R.settled)
      .sort(([ia, x], [ib, y]) => y.lw - x.lw || (ia < ib ? 1 : -1))
      .map(([rid, R]) => ({ room_id: rid, kind: R.kind, name: R.kind === 'shared' ? R.name : null, role: 'kan', closed: false, created_at: '2026-11-21T00:00:00Z', last_write_at: new Date(Date.UTC(2026, 10, 21) + R.lw * 1000).toISOString(), last_date: '2026-11-21', hanchan_n: 1, member_n: 4 }));
    if (a.p_before_at) { const i = rows.findIndex((r) => r.room_id === a.p_before_id); rows = i < 0 ? [] : rows.slice(i + 1); }
  }
  return { ok: true, rooms: rows.slice(0, lim) };
}
const srv = http.createServer(async (q, r) => {
  let u = decodeURIComponent(q.url.split('?')[0]);
  if (u === '/__rpc') {
    let body = ''; try { for await (const c of q) body += c; } catch (_) { return; } // 画面が閉じて問いが切れた（aborted・ECONNRESET）＝答えずに捨てる（握らないと試験の箱ごと落ちる・33c4f7f の a25r で1回）
    const { fn, args, dev, uid } = JSON.parse(body);
    const c = ctl(dev);
    const send = (o, status = 200) => { if (r.destroyed) return; r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify(o.error ? { ...o, status } : { data: o, error: null, status })); };
    if (fn === 'mj_my_rooms') {
      const list = args.p_deleted === true ? 'deleted' : 'open';
      if (args.p_deleted === true && args.p_open === true) { send({ ok: false, err: 'bad', what: 'deleted' }); return; }
      c.page[list] = args.p_before_id ? (c.page[list] || 0) + 1 : 1;
      const key = 'mj_my_rooms:' + list + ':' + c.page[list];
      LOG.push({ dev, fn, list, page: c.page[list], key, t: Date.now() });
      const k = c.by[key] || c.by['mj_my_rooms:' + list] || {};
      if (k.hold) await k.hold;
      if (k.delayMs) await sleep(k.delayMs);
      if (k.force && k.force.length) { const x = k.force.shift(); if (x && x.__http !== undefined) { send({ data: null, error: { message: 'upstream' } }, x.__http); return; } send(x); return; }
      send(myRoomsOf(uid, args, list)); return;
    }
    if (fn === 'mj_read') { LOG.push({ dev, fn, what: args.p_what, args: clone(args.p_args || {}), t: Date.now() }); if (c.readHold) await c.readHold; send(mjRead(uid, args)); if (c.afterRead) { const f = c.afterRead; c.afterRead = null; f(); } return; }
    if (fn === 'mj_write') {
      const e = { dev, fn, op_id: args.p_op_id, ops: args.p_ops.map((o) => o.op), raw: clone(args.p_ops), t: Date.now() }; LOG.push(e);
      if (c.delayOp && e.ops.includes(c.delayOp.op)) await sleep(c.delayOp.ms);
      if (c.force.length) { const x = c.force.shift(); e.res = x; if (x.__http) { send({ data: null, error: { message: 'upstream' } }, x.__http); return; } send(x); e.done = Date.now(); return; }
      e.res = mjWrite(uid, args);
      if (c.lose && e.ops.includes('room_delete')) { c.lose = false; send({ data: null, error: { message: 'lost' } }, 500); return; }
      send(e.res); e.done = Date.now(); return;
    }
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
  if (mutate && mutate.file && f.replace(/\\/g, '/').endsWith(mutate.file)) { if (!b.includes(mutate.from)) { console.log('✗ 壊しの字が無い ' + mutate.from); process.exit(2); } b = b.replace(mutate.from, mutate.to); if (mutate.also) { for (const [x, y] of (Array.isArray(mutate.also[0]) ? mutate.also : [mutate.also])) { if (!b.includes(x)) { console.log('✗ 壊しの字が無い ' + x); process.exit(2); } b = b.replace(x, y); } } }
  r.writeHead(200, { 'content-type': MT[ext] || 'text/plain' }); r.end(b);
});

async function run(br, port) {
  let pass = 0, fail = 0; const bad = [];
  const ok = (name, c, info) => { if (c) pass++; else { fail++; bad.push(name + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 400) : '')); } };
  DB.clear(); LOG.length = 0; LW = 1; for (const k of Object.keys(CTL)) delete CTL[k];
  const ctxs = []; let lastPg = null;
  const device = async (dev, uid, seedLs) => {
    const ctx = await br.newContext({ viewport: { width: 390, height: 844 } }); ctxs.push(ctx);
    await ctx.addInitScript(([dev, uid, s]) => {
      window.__dev = dev; window.__uid = uid;
      if (!localStorage.getItem('__seeded')) { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)); localStorage.setItem('__seeded', '1'); }
    }, [dev, uid, seedLs || {}]);
    const pg = await ctx.newPage(); pg.setDefaultTimeout(SELF ? 6000 : 15000); lastPg = pg;
    pg.on('pageerror', (e) => bad.push('頁の例外 ' + dev + ': ' + String(e.message || e).slice(0, 200)));
    return { pg, ctx };
  };
  const rowOf = (rid, uid, at, extra = {}) => { const R = DB.get(rid); return { room_id: rid, kind: R.kind, name: R.name, role: 'kan', ...(R.owner === uid ? { owner: true } : {}), rules: RULES, ...(R.kind === 'shared' ? { channel_key: R.channel_key } : {}), at, ...extra }; };
  const KEY = (uid, rid) => 'mj-room:' + uid + ':' + rid, OUT = (uid, rid) => 'mj-outbox:' + uid + ':' + rid, PDEL = (uid, rid) => 'mj-pending-delete:' + uid + ':' + rid;
  const seedOf = (uid, rows, more = {}) => { const o = { ['mj-rooms:' + uid]: rows, ...more }; for (const x of rows) { o['mj-synced:' + uid + ':' + x.room_id] = '1'; if (!(KEY(uid, x.room_id) in o)) o[KEY(uid, x.room_id)] = clone(DB.get(x.room_id).st); } return o; };
  const openR = async (pg, rid, q = '') => { await pg.goto(`http://127.0.0.1:${port}/taikyoku.html?room=${rid}${q}`); };
  const txt = (pg, s) => pg.evaluate((x) => { const e = document.querySelector(x); return e ? e.textContent : null; }, s);
  const has = async (pg, s) => !!(await pg.$(s));
  const lsRaw = (pg, k) => pg.evaluate((x) => localStorage.getItem(x), k);
  const ls = (pg, k) => pg.evaluate((x) => JSON.parse(localStorage.getItem(x) || 'null'), k);
  const delW = (dev) => LOG.filter((x) => x.dev === dev && x.fn === 'mj_write' && x.ops.includes('room_delete'));
  const waitFor = async (fn, ms, step = 50) => { const t0 = Date.now(); for (;;) { if (await fn()) return Date.now() - t0; if (Date.now() - t0 > ms) return -1; await sleep(step); } };
  const path_ = (pg) => new URL(pg.url()).pathname;
  const atHome = (pg) => ['/', '/index.html'].includes(path_(pg));
  const waitHome = (pg) => pg.waitForURL((u) => ['/', '/index.html'].includes(u.pathname), { timeout: SELF ? 5000 : 10000 }).catch(() => {});
  const home = async (pg) => { await pg.waitForSelector('#btnOut'); await sleep(400); return pg.evaluate(() => { const b = document.getElementById('tsuzuki'); const cs = [...b.querySelectorAll('.h-cont')]; return { hidden: b.hidden || !cs.length, cards: cs.map((c) => c.dataset.rid), href: cs[0] ? cs[0].getAttribute('href') : null, name: cs[0] ? (cs[0].querySelector('.h-r') || {}).textContent : null, fb: !document.getElementById('hBand').hidden, homeBand: !!document.querySelector('#hDel, .h-del, [data-undo]') }; }); };
  const rulesPage = async (pg) => { await pg.waitForFunction(() => { const r = document.getElementById('barR'); return r && !r.hidden && r.textContent === 'ルール'; }); await pg.click('#barR'); await pg.waitForSelector('#rRules'); await sleep(200); };
  const goHomePage = async (pg) => { await pg.goto(`http://127.0.0.1:${port}/index.html`); return home(pg); };
  const roomReady = async (pg) => { await pg.waitForSelector('#vRoom .r-top'); await sleep(400); };
  const delNow = async (pg) => { if (!(await has(pg, '#rRules'))) await rulesPage(pg); await pg.click('#rDelRoom'); await pg.waitForSelector('#rDelGo'); await pg.click('#rDelGo'); };
  const PM = (m, a = 1) => '#vRoom .r-pm[data-m="' + m + '"][data-k="chip"][data-a="' + a + '"]';
  const only = process.env.ONLY || '';
  const want = (k) => !only || only.split(',').includes(k);
  const step = async (k, f) => { if (!want(k)) return; DB.clear(); LW = 1; for (const x of Object.keys(CTL)) delete CTL[x]; try { await f(); } catch (e) { fail++; let pv = ''; if (process.env.DBG && lastPg) pv = '  頁=' + (await lastPg.evaluate(() => location.pathname + ' ' + document.body.innerText.slice(0, 400)).catch(() => '?')); bad.push('止まった(' + k + '): ' + String(e.message || e).split('\n')[0].slice(0, 300) + pv); } };
  try {
    // K-2（k2scr_sadame v3.1 §5）。部屋は shared（履歴は倉庫に在る部屋だけ）。偽の倉庫の履歴＝R.hist（組の配列・新しい順に返す）
    const HG = '止まっている点を先に片付けてください', NG = '変わったので取り消せません';
    const mw = (dev) => LOG.filter((x) => x.dev === dev && x.fn === 'mj_write');
    const hreads = (dev) => LOG.filter((x) => x.dev === dev && x.fn === 'mj_read' && x.what === 'history');
    const seen = (pg, sel, ms = 6000) => pg.waitForSelector(sel, { timeout: ms }).then(() => true).catch(() => false);
    let HID = 1000;
    // 組を作る（id は続き番・hidden は倉庫が数えた数の偽）
    const grp = (R, rows, more = {}) => { const ids = rows.map(() => ++HID); const g = { group_id: 'g' + ids[0], min_id: ids[0], max_id: ids[ids.length - 1], at: '2026-11-29T03:04:00Z', actor_role: 'kan', actor_name: '鈴木', rows: rows.map((r, i) => ({ id: ids[i], col: null, ...r })), touched: {}, hidden: 0, ...more }; R.hist.push(g); return g; };
    // 倉庫で op を通し（他の端末の書き）、その行の形を返す
    const dbDo = (rid, ops) => { const R = DB.get(rid); const r = LIB.applyOps(R.st, ops, { roomRules: R.rules, now: NOW(), role: 'kan' }); if (!r.ok) throw new Error('dbDo ' + JSON.stringify(r.res)); R.st = r.state; R.st.rules = R.rules; R.read_ver++; R.lw = LW++; return R.st; };
    const seatNm = (rid, H, s) => { const R = DB.get(rid), h = R.st.hanchans.find((x) => x.hanchan_id === H); return (R.st.members.find((m) => m.member_id === h.seats[s]) || {}).name; }; // 3m F8：点の行は席の人の名前
    const cellRow = (rid, H, seat, before) => { const h = DB.get(rid).st.hanchans.find((x) => x.hanchan_id === H); return { op: 'cell_set', tbl: 'cells', row_key: { hanchan_id: H, seat }, before_value: before, after_value: h.cells[seat], after_version: h.cell_ver[seat] }; };
    const open = async (rid, dev, { out, pre } = {}) => {
      mkRoom(rid, { kind: 'shared' });
      DB.get(rid).hist = [];
      if (pre) pre(DB.get(rid));
      const A = await device(dev, 'u1', seedOf('u1', [rowOf(rid, 'u1', 9)], out ? { [OUT('u1', rid)]: out } : {}));
      A.pg.__rid = rid;
      await openR(A.pg, rid); await roomReady(A.pg);
      return A;
    };
    const histPage = async (pg) => { await rulesPage(pg); await pg.click('#rHistGo'); await pg.waitForSelector('#rHist'); await sleep(300); };
    const rowsNow = (pg) => pg.evaluate(() => [...document.querySelectorAll('#rHist .r-hist-row')].map((r) => ({ t: r.textContent, rv: !!r.querySelector('[data-rv]'), dis: !!(r.querySelector('[data-rv]') || {}).disabled })));
    await step('K1', async () => {
      // 60組（名前の直し・今の名前と違う＝取り消せない）→1頁目50・［もっと見る］で60・それ以上は無い
      const A = await open('k1r', 'K1', { pre: (R) => { for (let i = 0; i < 60; i++) grp(R, [{ op: 'member_rename', tbl: 'members', row_key: { id: M2 }, col: 'name', before_value: 'a' + i, after_value: 'b' + i }]); } });
      ok('K1 ルールの頁に［変更履歴］（［部屋を消す］の上）', await A.pg.evaluate(() => true) && (await (async () => { await rulesPage(A.pg); return A.pg.evaluate(() => { const h = document.getElementById('rHistGo'), d = document.getElementById('rDelRoom'); return !!h && (!d || !!(h.compareDocumentPosition(d) & 4)); }); })()));
      const hb = await A.pg.evaluate(() => { const b = document.getElementById('rHistGo'); const cs = getComputedStyle(b); return { h: b.getBoundingClientRect().height, f: cs.fontSize }; });
      ok('K1 釦の高さは字に合わせる（14px→36）', hb.f === '14px' && Math.round(hb.h) === 36, hb);
      await A.pg.click('#rHistGo'); await A.pg.waitForSelector('#rHist .r-hist-row'); await sleep(300);
      let r = await rowsNow(A.pg);
      ok('K1 1頁目は50組・新しい組が上', r.length === 50 && r[0].t.includes('b59') && r[49].t.includes('b10'), r.length);
      ok('K1 1行＝時刻・人・何を', /\d\d\/\d\d \d\d:\d\d/.test(r[0].t) && r[0].t.includes('鈴木') && r[0].t.includes('名前 a59→b59'), r[0]);
      ok('K1 取り消せない組に［取り消す］は無い', r.every((x) => !x.rv));
      ok('K1［もっと見る］が在る', await has(A.pg, '#rHistMore'));
      await A.pg.click('#rHistMore'); await waitFor(async () => (await rowsNow(A.pg)).length === 60, 6000);
      r = await rowsNow(A.pg);
      const hr = hreads('K1');
      ok('K1 足して60組・もう［もっと見る］は無い', r.length === 60 && !(await has(A.pg, '#rHistMore')), r.length);
      ok('K1 2回目の読みは before_id＝1頁目の最後の組の min_id・limit 50', hr.length >= 2 && hr[1].args.before_id === DB.get('k1r').hist[10].min_id && hr[1].args.limit === 50, hr.map((x) => x.args));
    });
    await step('K2', async () => {
      // 他の端末が h1 の席2を 30000→25000（この端末は直した後の写し）→［取り消す］＝cell_set 30000（base_version＝直した後の版）が1回
      let g;
      const A = await open('k2r', 'K2', { pre: (R) => { const v = R.st.hanchans[0].cell_ver[1]; dbDo('k2r', [{ op: 'cell_set', hanchan_id: 'h1', seat: 1, value: 25000, base_version: v }]); g = grp(R, [cellRow('k2r', 'h1', 1, 30000)]); } });
      await histPage(A.pg);
      let r = await rowsNow(A.pg);
      ok('K2 行の字（1回目 席2の人の名前 30,000→25,000＝3m F8）・［取り消す］が在る', r.length === 1 && r[0].t.includes('1回目 ' + seatNm('k2r', 'h1', 1) + ' 30,000→25,000') && !r[0].t.includes('席2') && r[0].rv, r);
      const hb = await A.pg.evaluate(() => { const b = document.querySelector('[data-rv]'); return { h: b.getBoundingClientRect().height, f: getComputedStyle(b).fontSize }; });
      ok('K2［取り消す］は 14px→36', hb.f === '14px' && Math.round(hb.h) === 36, hb);
      await A.pg.click('[data-rv="0"]');
      await waitFor(async () => DB.get('k2r').st.hanchans[0].cells[1] === 30000, 8000);
      const ws = mw('K2').filter((w) => w.ops.includes('cell_set'));
      ok('K2 倉庫の点が 30000 に戻る・送りは1回', DB.get('k2r').st.hanchans[0].cells[1] === 30000 && ws.length === 1, ws.map((w) => w.raw));
      ok('K2 送った op＝cell_set 席1 30000 base_version＝直した後の版', ws.length === 1 && ws[0].raw.length === 1 && ws[0].raw[0].value === 30000 && ws[0].raw[0].seat === 1 && ws[0].raw[0].base_version === g.rows[0].after_version, ws.map((w) => w.raw));
      await waitFor(async () => !(await rowsNow(A.pg)).some((x) => x.rv), 6000);
      ok('K2 送った後は同じ組に［取り消す］が無い', !(await rowsNow(A.pg)).some((x) => x.rv));
      // 頁を出し直しても（写しは戻った後＝今の点が after と違う）出ない＝2度目は changed
      await A.pg.click('#barBack'); await A.pg.waitForSelector('#rRules'); await A.pg.click('#rHistGo'); await A.pg.waitForSelector('#rHist .r-hist-row'); await sleep(400);
      ok('K2 出し直しても［取り消す］は無い（今の点が変わった）', !(await rowsNow(A.pg)).some((x) => x.rv), await rowsNow(A.pg));
      ok('K2 2回目は送らない', mw('K2').filter((w) => w.ops.includes('cell_set')).length === 1);
    });
    await step('K3', async () => {
      // 他の端末が2回目を始めた（後に行なし touched false）→［取り消す］＝hanchan_void h2 untouched_after＝組の max_id
      let g;
      const A = await open('k3r', 'K3', { pre: (R) => { dbDo('k3r', [{ op: 'hanchan_start', hanchan_id: 'h2', table_id: 't1', seats: SEATS, cells: [25000, 25000, 25000, 25000] }]); g = grp(R, [{ op: 'hanchan_start', tbl: 'hanchans', row_key: { id: 'h2' }, before_value: null, after_value: null, after_version: 1 }, ...[0, 1, 2, 3].map((i) => ({ op: 'hanchan_start', tbl: 'cells', row_key: { hanchan_id: 'h2', seat: i }, before_value: null, after_value: 25000, after_version: 1 }))], { touched: { h2: false } }); } });
      await histPage(A.pg);
      const r = await rowsNow(A.pg);
      ok('K3 行の字（2回目 開始・点の行は含める）・［取り消す］', r.length === 1 && r[0].t.includes('2回目 開始') && !r[0].t.includes('ほか') && r[0].rv, r);
      await A.pg.click('[data-rv="0"]');
      await waitFor(async () => !!(DB.get('k3r').st.hanchans.find((h) => h.hanchan_id === 'h2') || {}).voided, 8000);
      const ws = mw('K3').filter((w) => w.ops.includes('hanchan_void'));
      ok('K3 送った op＝hanchan_void h2 untouched_after＝max_id（1回）', ws.length === 1 && ws[0].raw.length === 1 && ws[0].raw[0].hanchan_id === 'h2' && ws[0].raw[0].untouched_after === g.max_id, ws.map((w) => w.raw));
      ok('K3 倉庫の h2 が取り消し', !!(DB.get('k3r').st.hanchans.find((h) => h.hanchan_id === 'h2') || {}).voided);
    });
    await step('K4', async () => {
      // touched true（後で誰かが触った）の開始・hidden>0 の点の直し＝どちらも［取り消す］無し
      const A = await open('k4r', 'K4', { pre: (R) => {
        dbDo('k4r', [{ op: 'hanchan_start', hanchan_id: 'h2', table_id: 't1', seats: SEATS, cells: [25000, 25000, 25000, 25000] }]);
        grp(R, [{ op: 'hanchan_start', tbl: 'hanchans', row_key: { id: 'h2' }, before_value: null, after_value: null, after_version: 1 }], { touched: { h2: true } });
        const v = R.st.hanchans[0].cell_ver[0]; dbDo('k4r', [{ op: 'cell_set', hanchan_id: 'h1', seat: 0, value: 45000, base_version: v }]);
        grp(R, [cellRow('k4r', 'h1', 0, 40000)], { hidden: 1 });
      } });
      await histPage(A.pg);
      const r = await rowsNow(A.pg);
      ok('K4 2組とも出る', r.length === 2, r);
      ok('K4 hidden 1 の点の直し（上）に［取り消す］は無い', r.length === 2 && r[0].t.includes(seatNm('k4r', 'h1', 0)) && !r[0].rv, r);
      ok('K4 touched の開始（下）に［取り消す］は無い', r.length === 2 && r[1].t.includes('2回目 開始') && !r[1].rv, r);
    });
    await step('K5', async () => {
      // 並びの先頭が止まっている（held）＝［取り消す］を押しても commit の門で止まり、帯は門の字・送らない
      const out = [{ op_id: 'k5-g', ops: [{ op: 'extra_add', table_id: 't1', member_id: M2, kind: 'chip', add: 1, follow: true }], held: { err: 'conflict' }, sent_at: new Date().toISOString() }];
      const A = await open('k5r', 'K5', { out, pre: (R) => { const v = R.st.hanchans[0].cell_ver[1]; dbDo('k5r', [{ op: 'cell_set', hanchan_id: 'h1', seat: 1, value: 25000, base_version: v }]); grp(R, [cellRow('k5r', 'h1', 1, 30000)]); } });
      await histPage(A.pg);
      const r = await rowsNow(A.pg);
      ok('K5［取り消す］は在る', r.length === 1 && r[0].rv, r);
      await A.pg.click('[data-rv="0"]'); await sleep(800);
      ok('K5 帯は門の字（#rHistMsg）', (await txt(A.pg, '#rHistMsg')) === HG, await txt(A.pg, '#app'));
      ok('K5 cell_set は送らない・並びは1組のまま', !mw('K5').some((w) => w.ops.includes('cell_set')) && ((await ls(A.pg, OUT('u1', 'k5r'))) || []).length === 1, mw('K5').map((w) => w.ops));
    });
    await step('K6', async () => {
      // 一覧の中に説明の字は無い（行・釦の外の字が0）・取り消せない時の字は帯（#rHist の外）
      const A = await open('k6r', 'K6', { pre: (R) => { const v = R.st.hanchans[0].cell_ver[1]; dbDo('k6r', [{ op: 'cell_set', hanchan_id: 'h1', seat: 1, value: 25000, base_version: v }]); grp(R, [cellRow('k6r', 'h1', 1, 30000)]); grp(R, [{ op: 'member_rename', tbl: 'members', row_key: { id: M2 }, col: 'name', before_value: 'x', after_value: 'y' }]); } });
      await histPage(A.pg);
      const stray = () => A.pg.evaluate(() => { const box = document.getElementById('rHist'); const w = document.createTreeWalker(box, NodeFilter.SHOW_TEXT); const o = []; let n; while ((n = w.nextNode())) { if (!n.textContent.trim()) continue; if (!n.parentElement.closest('.r-hist-row, button')) o.push(n.textContent); } return o; });
      ok('K6 #rHist に行・釦の外の字が無い', (await stray()).length === 0, await stray());
      // 一覧を出した後に他の端末が同じ席をまた直す→写しが読み直される前に押す＝押した時の写しで作り直す…写しを手で替えて確かめる
      dbDo('k6r', [{ op: 'cell_set', hanchan_id: 'h1', seat: 1, value: 20000, base_version: DB.get('k6r').st.hanchans[0].cell_ver[1] }]);
      await waitFor(async () => !(await rowsNow(A.pg)).some((x) => x.rv), 15000, 200);
      ok('K6 読み直しで今の点が変わると［取り消す］が消える', !(await rowsNow(A.pg)).some((x) => x.rv), await rowsNow(A.pg));
      ok('K6 送っていない', !mw('K6').some((w) => w.ops.includes('cell_set')));
      ok('K6 字は増えていない', (await stray()).length === 0, await stray());
    });
    await step('K7', async () => {
      // K-2 v7.1 §5：飛び賞だけ・供託だけの組も字で出す（op の名前を出さない）。tobi_auto も tbl と col で同じ字・r の無い前の形は「飛び賞 変更」
      const A = await open('k7r', 'K7', { pre: (R) => {
        grp(R, [{ op: 'tobi_set', tbl: 'hanchans', row_key: { id: 'h1' }, col: 'tobi_to', before_value: { r: [] }, after_value: { r: [0] }, after_version: 2 }]);
        grp(R, [{ op: 'tobi_auto', tbl: 'hanchans', row_key: { id: 'h1' }, col: 'tobi_to', before_value: { r: [0] }, after_value: { r: [0, 2] }, after_version: 3 }]);
        grp(R, [{ op: 'tobi_set', tbl: 'hanchans', row_key: { id: 'h1' }, col: 'tobi_to', before_value: { 1: 0 }, after_value: {}, after_version: 4 }]);
        grp(R, [{ op: 'kyotaku_set', tbl: 'hanchans', row_key: { id: 'h1' }, col: 'lost_kyotaku', before_value: 0, after_value: 1000, after_version: 5 }]);
      } });
      const R = DB.get('k7r'), h = R.st.hanchans.find((x) => x.hanchan_id === 'h1');
      const nm = (s) => (R.st.members.find((m) => m.member_id === h.seats[s]) || {}).name;
      await histPage(A.pg); await waitFor(async () => (await rowsNow(A.pg)).length === 4, 6000);
      const r = await rowsNow(A.pg), all = await A.pg.evaluate(() => document.getElementById('rHist').textContent);
      ok('K7 飛び賞だけの組＝回目 飛び賞 なし→受ける人', r[3] && r[3].t.includes('回目 飛び賞 なし→' + nm(0)), r.map((x) => x.t));
      ok('K7 tobi_auto も同じ字（2人は・でつなぐ）', r[2] && r[2].t.includes('回目 飛び賞 ' + nm(0) + '→' + nm(0) + '・' + nm(2)), r[2]);
      ok('K7 r の無い前の形＝飛び賞 変更', r[1] && r[1].t.includes('回目 飛び賞 変更'), r[1]);
      ok('K7 供託だけの組＝回目 供託 0→1,000', r[0] && r[0].t.includes('回目 供託 0→1,000'), r[0]);
      ok('K7 一覧のどこにも op の名前（tobi_set・tobi_auto・kyotaku_set）が無い', !/tobi_set|tobi_auto|kyotaku_set/.test(all), all.slice(0, 200));
    });
    await step('K8', async () => {
      // 3l F5：mj_read history は部屋の全部＝写しに無い半荘 'hx'（開始・点・飛び賞）。回目は分からない＝「ほかの対局の半荘」・飛び賞の人は分からない＝「変更」
      const A = await open('k8r', 'K8', { pre: (R) => {
        grp(R, [{ op: 'hanchan_start', tbl: 'hanchans', row_key: { id: 'hx' }, before_value: null, after_value: null, after_version: 1 }, ...[0, 1, 2, 3].map((i) => ({ op: 'hanchan_start', tbl: 'cells', row_key: { hanchan_id: 'hx', seat: i }, before_value: null, after_value: 25000, after_version: 1 }))]);
        grp(R, [{ op: 'cell_set', tbl: 'cells', row_key: { hanchan_id: 'hx', seat: 1 }, before_value: 25000, after_value: 30000, after_version: 2 }], { actor_name: null });
        grp(R, [{ op: 'tobi_set', tbl: 'hanchans', row_key: { id: 'hx' }, col: 'tobi_to', before_value: { r: [] }, after_value: { r: [0] }, after_version: 3 }]);
      } });
      await histPage(A.pg); await waitFor(async () => (await rowsNow(A.pg)).length === 3, 6000);
      const r = await rowsNow(A.pg), all = await A.pg.evaluate(() => document.getElementById('rHist').textContent);
      ok('K8 開始＝ほかの対局の半荘 開始', r[2] && r[2].t.includes('ほかの対局の半荘 開始'), r.map((x) => x.t));
      ok('K8 点＝ほかの対局の半荘 席2 25,000→30,000', r[1] && r[1].t.includes('ほかの対局の半荘 席2 25,000→30,000'), r[1]);
      ok('K8 飛び賞＝ほかの対局の半荘 飛び賞 変更（人は分からない）', r[0] && r[0].t.includes('ほかの対局の半荘 飛び賞 変更'), r[0]);
      ok('K8 名前を選ぶ前の人が直した組の「誰」＝名前なし（3m F8）', r[1] && r[1].t.includes('名前なし'), r[1]);
      ok('K8 一覧に ? も null も無い', !/[?？]|null|undefined/.test(all), all.slice(0, 200));
    });
    await step('K8b', async () => {
      // 3l F5 再触り：写しに在っても開いている日と違う日の半荘は「ほかの対局の半荘」・開いている日の半荘は n回目（2日目に1日目の半荘が「1回目」と出た）
      const A = await open('k8b', 'K8b', { pre: (R) => {
        const x = LIB.applyOps(R.st, [{ op: 'session_add', session_id: 's2', date: '2026-11-22', rate: 100 }, { op: 'table_add', table_id: 't2', session_id: 's2', label: '卓1' }, { op: 'table_seats', table_id: 't2', seats: SEATS }, { op: 'hanchan_start', hanchan_id: 'h2', table_id: 't2', seats: SEATS, cells: [40000, 30000, 20000, 10000] }], { roomRules: R.rules, now: '2026-11-22T00:00:00Z', role: 'kan' });
        if (!x.ok) throw new Error('K8b op ' + JSON.stringify(x.res));
        R.st = x.state; R.st.rules = R.rules;
        grp(R, [{ op: 'hanchan_start', tbl: 'hanchans', row_key: { id: 'h1' }, before_value: null, after_value: null, after_version: 1 }]);
        grp(R, [{ op: 'hanchan_start', tbl: 'hanchans', row_key: { id: 'h2' }, before_value: null, after_value: null, after_version: 1 }]);
      } });
      await histPage(A.pg); await waitFor(async () => (await rowsNow(A.pg)).length === 2, 6000);
      const t = (await rowsNow(A.pg)).map((x) => x.t);
      ok('K8b 違う日の半荘＝ほかの対局の半荘 開始・開いている日＝1回目 開始（1つずつ）', t.length === 2 && t.filter((s) => s.includes('ほかの対局の半荘 開始')).length === 1 && t.filter((s) => s.includes('1回目 開始')).length === 1, t);
    });
  } catch (e) { fail++; bad.push('止まった: ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 4).join(' | ')); }
  for (const c of ctxs) await c.close().catch(() => {});
  return { pass, fail, bad };
}

const GR = 'js/gamen-room.mjs', RV = 'lib/revert.mjs';
const MUT = [
  { file: RV, from: "if (group.hidden > 0) return no('no_revert');", to: "", name: 'hidden を見ない', only: 'K4' },
  { file: GR, from: "&& revertPlan(g, st).ok === true; }", to: "&& true; }", name: '今の写しで確かめない（釦を出し続ける）', only: 'K2' },
  { file: RV, from: "untouched_after: group.max_id }", to: "}", name: 'untouched_after を付けない', only: 'K3' },
  { file: GR, from: "if (heldAny(outbox) || ndAt() >= 0) return { ok: false, err: 'held', msg: HELD_GATE };", to: "", name: '書きの門を開ける', only: 'K5' },
  { file: GR, from: "hist.more = d.more === true &&", to: "hist.more = false &&", name: '50組で止める（［もっと見る］なし）', only: 'K1' },
  { file: GR, from: "else if (r.tbl === 'hanchans' && r.col === 'tobi_to') {", to: "else if (false) {", name: '飛び賞の枝を外す（op の名前が出る）', only: 'K7' },
  { file: GR, from: "else if (r.col === 'lost_kyotaku') out.push(", to: "else if (false) out.push(", name: '供託の枝を外す', only: 'K7' },
  { file: GR, from: "if (!v.r.length) return 'なし';", to: "", name: '空の r を なし にしない', only: 'K7' },
  { file: GR, from: 'if (table && ht && ht.session_id !== table.session_id) return null;', to: '', name: '違う日の半荘も n回目（3l F5 再触り）', only: 'K8b' },
  { file: GR, from: "const histHan = (H) => { const n = histNo(H); return n === null ? 'ほかの対局の半荘' : n + '回目'; };", to: "const histHan = (H) => histNo(H) + '回目';", name: '写しに無い半荘も n回目（?回目・null回目）', only: 'K8' },
  { file: GR, from: "if (!h) return null;\n    return v.r.map(", to: "return v.r.map(", name: '写しに無い半荘の飛び賞の人を ? で出す', only: 'K8' },
  { file: GR, from: "return h && Number.isInteger(s) && h.seats[s] ? nameOf(h.seats[s]) : '席'", to: "return '席'", name: '3m F8 点の行を席の番号で出す', only: 'K2' },
  { file: GR, from: "g.actor_name : '名前なし')", to: "g.actor_name : '—')", name: '3m F8 誰が無い組を — で出す', only: 'K8' },
  { file: GR, from: `'<div id="rHist">' + rows`, to: `'<div id="rHist"><p>押すと取り消します</p>' + rows`, name: '(台の確かめ) 説明の字を #rHist に足す', only: 'K6' },
];
(async () => {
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
    code = r.fail ? 1 : 0;
  } else {
    let red = 0;
    const base = process.env.ONLY;
    for (const m of MUT) {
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
    console.log(nm + ' 壊し ' + red + '/' + MUT.length + ' 赤'); code = red === MUT.length ? 0 : 1;
  }
  await br.close(); srv.close(); process.exit(code);
})();
