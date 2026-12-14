// P-a「チップ等の ± を押した時に並び（保存）へ」の画面の台（memory/mahjong_tataki_2026-11-20/pa_sadame.md v1.2 §3）。
// 形は gamen_a6-e2e.cjs の写し（偽の倉庫 /__rpc・本物の taikyoku.html・倉庫へは行かない）。mj_write の LOG に raw（送った ops）を足した。
// 段：P1 押して 0.3秒より前に殺す（保存を止めて読み直す）→1回だけ送る／P2 3回押す＝1組・閉じた後は別の組／P3 ＋→−＝送らない
//     P4 送りの最中に押す＝後ろに open・閉じた組に足さない・二重にならない／P5 出た後の古い頁の pagehide が並びを上書きしない／P6 開いた時に open の組を送る
// node gamen_pa-e2e.cjs <作業木> [--self] [--chromium]（既定 WebKit）・ONLY=P1,P3 で段を選ぶ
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
const NAMES = ['山田', '鈴木', '佐藤', '高橋'];
const M = ['m1', 'm2', 'm3', 'm4'];

function stOf(extra = []) {
  let st = LIB.emptyState(); st.rules = RULES;
  const ops = M.map((m, i) => ({ op: 'member_add', member_id: m, name: NAMES[i] }));
  ops.push({ op: 'session_add', session_id: 's1', date: '2026-11-21', rate: 100 }, { op: 'table_add', table_id: 't1', session_id: 's1', label: '卓1' },
    { op: 'table_seats', table_id: 't1', seats: M }, { op: 'hanchan_start', hanchan_id: 'h1', table_id: 't1', seats: M, cells: [40000, 30000, 20000, 10000] }, ...extra);
  const r = LIB.applyOps(st, ops, { roomRules: RULES, now: '2026-11-21T00:00:00Z', role: 'kan' });
  if (!r.ok) throw new Error('台の op が弾かれた ' + JSON.stringify(r.res));
  return r.state;
}
function mkRoom(rid, { kind = 'solo', closed = false, owner = 'u1', name } = {}) {
  DB.set(rid, { users: new Set([owner]), lw: LW++, settled: false, kind, name: name || (kind === 'solo' ? '対局' : '会' + rid), rules: RULES, closed, owner, deleted_at: null, read_ver: 1, channel_key: 'ch-' + rid, st: stOf(), results: new Map() });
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
  if (!r.ok) { R.results.set(a.p_op_id, r.res); return r.res; }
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
    if (fn === 'mj_read') { LOG.push({ dev, fn, t: Date.now() }); if (c.readHold) await c.readHold; send(mjRead(uid, args)); return; }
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
    pg.on('pageerror', (e) => { if (dev === 'PA1' && /access control checks/.test(String(e.message || e))) return; bad.push('頁の例外 ' + dev + ': ' + String(e.message || e).slice(0, 200)); }); // P1 はわざと送りの最中に読み直す＝WebKit が切れた送りを例外にする（試験の作り）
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
  const PM = (m, a = 1) => '#vRoom .r-pm[data-m="' + m + '"][data-k="chip"][data-a="' + a + '"]';
  const only = process.env.ONLY || '';
  const want = (k) => !only || only.split(',').includes(k);
  const step = async (k, f) => { if (!want(k)) return; DB.clear(); LW = 1; for (const x of Object.keys(CTL)) delete CTL[x]; try { await f(); } catch (e) { fail++; let pv = ''; if (process.env.DBG && lastPg) pv = '  頁=' + (await lastPg.evaluate(() => location.pathname + ' ' + document.body.innerText.slice(0, 400)).catch(() => '?')); bad.push('止まった(' + k + '): ' + String(e.message || e).split('\n')[0].slice(0, 300) + pv); } };
  try {
    // P-a（pa_sadame v1.2 §3）。部屋なし（solo）＝ルールの頁の closeGate は通らない＝組は 0.3秒で閉じる
    const xw = (dev) => LOG.filter((x) => x.dev === dev && x.fn === 'mj_write' && x.ops.includes('extra_add'));
    const sumAdd = (ws, m) => ws.reduce((a, w) => a + w.raw.filter((o) => o.op === 'extra_add' && o.member_id === m).reduce((b, o) => b + o.add, 0), 0);
    const dbChip = (rid, m) => { const e = DB.get(rid).st.extras.find((x) => x.table_id === 't1' && x.member_id === m && x.kind === 'chip'); return e ? e.value : 0; };
    const uniq = (ws) => new Set(ws.map((w) => w.op_id)).size;
    await step('P1', async () => {
      mkRoom('p1');
      const A = await device('PA1', 'u1', seedOf('u1', [rowOf('p1', 'u1', 9)]));
      await openR(A.pg, 'p1'); await roomReady(A.pg);
      // 押した直後（click の handler の後）に保存を止めて読み直す＝0.3秒の間に頁が殺された（pagehide でも保存できない）
      await A.pg.evaluate(() => document.addEventListener('click', () => setTimeout(() => { Storage.prototype.setItem = function () {}; window.__frozen = 1; location.reload(); }, 0), true));
      await A.pg.click(PM('m1', 1));
      await A.pg.waitForFunction(() => !window.__frozen).catch(() => {});
      await roomReady(A.pg);
      await sleep(1500);
      const ws = xw('PA1');
      ok('P1 0.3秒の間に殺されても ± は1回だけ送られる（add の合計 1）', sumAdd(ws, 'm1') === 1, ws.map((w) => [w.op_id, w.raw]));
      ok('P1 倉庫のチップ 1', dbChip('p1', 'm1') === 1, dbChip('p1', 'm1'));
      const o = await ls(A.pg, OUT('u1', 'p1'));
      ok('P1 送った後の並びは空・open の印は残らない', Array.isArray(o) && o.length === 0, o);
    });
    // P7 TOCHU-FUTSUU v1（mahjong_tochufutsuu_sadame）：普通の対局にも［途中経過］・この対局の順位＝lib tableRank（［ポイント］han10・［合計］pt10）・並びはポイントのまま・戻るは対局へ
    await step('P7', async () => {
      mkRoom('p7');
      DB.get('p7').st = stOf([{ op: 'hanchan_start', hanchan_id: 'h2', table_id: 't1', seats: M, cells: [35000, 25000, 30000, 10000] },
        { op: 'extra_add', table_id: 't1', member_id: 'm4', kind: 'chip', add: 60 }, { op: 'extra_add', table_id: 't1', member_id: 'm1', kind: 'chip', add: -60 }]); // 20 枚（±40.0）では m4 −80→−40 で順が変わらなかった（CI 49309575852）＝60 枚（±120.0）で m4 +40.0 が1位・m1 −25.0 が4位
      const st = clone(DB.get('p7').st); for (const t of st.tables) if (!t.rules) t.rules = RULES;
      const LRK = await import(pathToFileURL(path.join(ROOT, 'lib/league-rank.mjs')).href);
      const tr = LRK.tableRank(st, 't1'), trA = LRK.tableRank(st, 't1', { all: true });
      const fmt = (p) => (p > 0 ? '+' : p < 0 ? '−' : '') + (Math.abs(p) / 10).toFixed(1);
      const wantR = (all) => ((all ? trA : tr).ok ? (all ? trA : tr).rows.map((x) => x.name + ' ' + fmt(all ? x.pt10 : x.han10) + ' ' + x.n) : ['lib ' + tr.err]);
      const rows = (pg) => pg.evaluate(() => [...document.querySelectorAll('#tAll tr[data-m]')].map((r) => { const td = r.querySelectorAll('td'); return td[0].textContent.replace(/^\d+/, '') + ' ' + td[1].textContent + ' ' + td[2].textContent; }));
      const A = await device('PA7', 'u1', seedOf('u1', [rowOf('p7', 'u1', 9)]));
      await openR(A.pg, 'p7'); await roomReady(A.pg);
      ok('P7 普通の対局にも［途中経過］', (await txt(A.pg, '#rTochu')) === '途中経過');
      await A.pg.click('#rTochu'); await A.pg.waitForSelector('#tAll');
      const g = await rows(A.pg), h1 = await txt(A.pg, '#tAll .r-tc-h');
      ok('P7 前提＝lib の順位が出せる・m4 のチップで合計の並びとポイントの並びが違う', tr.ok && trA.ok && JSON.stringify(tr.rows.map((x) => x.member_id)) !== JSON.stringify(trA.rows.map((x) => x.member_id)), [tr, trA]);
      ok('P7［ポイント］＝この対局の順位（ポイント・2半荘）・数と並びは lib', h1 === 'この対局の順位（ポイント・2半荘）' && JSON.stringify(g) === JSON.stringify(wantR(false)) && !(await has(A.pg, '#tTables')), { h1, g, w: wantR(false) });
      await A.pg.click('#tRkv [data-rkv="all"]'); await sleep(150);
      const g2 = await rows(A.pg), h2 = await txt(A.pg, '#tAll .r-tc-h');
      ok('P7［合計］＝見出し（合計・2半荘）・数は lib の合計（チップ込み）・合計で並べ直す', h2 === 'この対局の順位（合計・2半荘）' && JSON.stringify(g2) === JSON.stringify(wantR(true)) && (await A.pg.$eval('#tRkv [data-rkv="all"]', (e) => e.getAttribute('aria-pressed'))) === 'true', { h2, g2, w: wantR(true) });
      ok('P7 YOMENAI 全部数えた対局は下の1行を出さない', !(await has(A.pg, '#tSkip')));
      await A.pg.click('#barBack'); await roomReady(A.pg);
      ok('P7 戻る＝対局の頁', await has(A.pg, '#rTochu'));
    });
    // P8 YOMENAI（12-15 コンサルの止め＝読めない半荘・合わないチップを黙って外さない）：順位の表は出したまま、表の下に1行（点がまだ／読めません・合計は確定していません／チップ等は［合計］だけ）
    await step('P8', async () => {
      mkRoom('p8');
      DB.get('p8').st = stOf([{ op: 'hanchan_start', hanchan_id: 'h2', table_id: 't1', seats: M, cells: [35000, 25000, 30000, 9000] }, { op: 'hanchan_start', hanchan_id: 'h3', table_id: 't1', seats: M, cells: [40000, null, null, null] },
        { op: 'extra_add', table_id: 't1', member_id: 'm4', kind: 'chip', add: 10 }]); // h1 だけ数える・h2＝素点の合計 99000・h3＝点がまだ・チップ +10 だけ（合計が合わない）
      const st = clone(DB.get('p8').st); for (const t of st.tables) if (!t.rules) t.rules = RULES;
      const LRK = await import(pathToFileURL(path.join(ROOT, 'lib/league-rank.mjs')).href);
      const tr = LRK.tableRank(st, 't1');
      ok('P8 前提＝lib が h2（sum）・h3（cells）・チップ（extras）を skipped に積む', tr.ok && JSON.stringify(tr.skipped.map((x) => x.what === 'hanchan' ? x.why : x.what)) === JSON.stringify(['sum', 'cells', 'extras']), tr.skipped);
      const A = await device('PA8', 'u1', seedOf('u1', [rowOf('p8', 'u1', 9)]));
      await openR(A.pg, 'p8'); await roomReady(A.pg);
      await A.pg.click('#rTochu'); await A.pg.waitForSelector('#tAll');
      const n1 = await A.pg.evaluate(() => document.querySelectorAll('#tAll tr[data-m]').length), s1 = await txt(A.pg, '#tAll #tSkip');
      ok('P8［ポイント］＝表は出したまま（4人・1半荘）・下に「1半荘は点がまだです（順位に入れていません）」「1半荘が読めません・合計は確定していません」・チップの行は無い', n1 === 4 && (await txt(A.pg, '#tAll .r-tc-h')) === 'この対局の順位（ポイント・1半荘）' && s1 === '1半荘は点がまだです（順位に入れていません）1半荘が読めません・合計は確定していません', { n1, s1 });
      await A.pg.click('#tRkv [data-rkv="all"]'); await sleep(150);
      const s2 = await txt(A.pg, '#tAll #tSkip');
      ok('P8［合計］＝チップ等の合計が合いません・合計は確定していません も出る', s2 === s1 + 'チップ等の合計が合いません・合計は確定していません', s2);
    });
    await step('P2', async () => {
      mkRoom('p2');
      const A = await device('PA2', 'u1', seedOf('u1', [rowOf('p2', 'u1', 9)]));
      await openR(A.pg, 'p2'); await roomReady(A.pg);
      await A.pg.click(PM('m1', 1));
      const o0 = await ls(A.pg, OUT('u1', 'p2'));
      ok('P2 押した時に並びに open の組（add 1）', Array.isArray(o0) && o0.length === 1 && o0[0].open === true && o0[0].ops.length === 1 && o0[0].ops[0].add === 1, o0);
      await A.pg.evaluate(() => window.dispatchEvent(new Event('online'))); // 押している最中に送り（kick）が来ても open の組は送らない（sendOutbox の open の守り）
      await A.pg.click(PM('m1', 1)); await A.pg.click(PM('m1', 1));
      await sleep(1200);
      let ws = xw('PA2');
      ok('P2 0.3秒の間に3回押す＝1組（op_id 1つ）で add 3', ws.length === 1 && sumAdd(ws, 'm1') === 3 && ws[0].raw.length === 1, ws.map((w) => [w.op_id, w.raw]));
      ok('P2 送る op に open の印は無い（倉庫へは ops だけ）', ws.every((w) => w.raw.every((x) => !('open' in x))));
      await A.pg.click(PM('m1', 1));
      await sleep(1200);
      ws = xw('PA2');
      ok('P2 閉じた後の押し＝別の組', ws.length === 2 && uniq(ws) === 2 && sumAdd(ws, 'm1') === 4 && dbChip('p2', 'm1') === 4, ws.map((w) => [w.op_id, w.raw]));
    });
    await step('P3', async () => {
      mkRoom('p3');
      const A = await device('PA3', 'u1', seedOf('u1', [rowOf('p3', 'u1', 9)]));
      await openR(A.pg, 'p3'); await roomReady(A.pg);
      await A.pg.click(PM('m1', 1)); await A.pg.click(PM('m1', -1));
      const o0 = await ls(A.pg, OUT('u1', 'p3'));
      ok('P3 ＋→−（足して 0）＝並びに組が無い', Array.isArray(o0) && o0.length === 0, o0);
      await sleep(1200);
      ok('P3 何も送らない', xw('PA3').length === 0 && dbChip('p3', 'm1') === 0, xw('PA3').map((w) => w.raw));
    });
    await step('P4', async () => {
      mkRoom('p4');
      const A = await device('PA4', 'u1', seedOf('u1', [rowOf('p4', 'u1', 9)]));
      await openR(A.pg, 'p4'); await roomReady(A.pg);
      ctl('PA4').delayOp = { op: 'extra_add', ms: 2000 };
      await A.pg.click(PM('m1', 1));
      await sleep(600); // 1組目は閉じて送りの最中（返しは 2秒後）
      await A.pg.click(PM('m2', 1));
      const o1 = await ls(A.pg, OUT('u1', 'p4'));
      ok('P4 送りの最中に押す＝後ろに open の組', Array.isArray(o1) && o1.length === 2 && !!o1[0].sent_at && !o1[0].open && o1[1].open === true, o1);
      await sleep(600); // 2組目も閉じた（送りの返し待ち）
      await A.pg.click(PM('m3', 1)); // 閉じた組には足さない＝3組目
      await sleep(8000);
      const ws = xw('PA4');
      ok('P4 3組（op_id 3つ）・二重にならない（倉庫は m1 1・m2 1・m3 1）', uniq(ws) === 3 && dbChip('p4', 'm1') === 1 && dbChip('p4', 'm2') === 1 && dbChip('p4', 'm3') === 1, ws.map((w) => [w.op_id, w.raw]));
      ok('P4 先頭の返しの後に後ろを送る（順）', ws.length >= 2 && ws[1].t >= (ws[0].done || 0), ws.map((w) => [w.t, w.done]));
    });
    await step('P5', async () => {
      mkRoom('p5');
      const A = await device('PA5', 'u1', seedOf('u1', [rowOf('p5', 'u1', 9)]));
      await openR(A.pg, 'p5'); await roomReady(A.pg);
      await A.pg.click(PM('m1', 1));
      // 部屋を出る（leaveRoom＝開き直しの前と同じ unmountPrev）→ open の組は閉じて並びに残る
      const o1 = await A.pg.evaluate(async (k) => { const m = await import('/js/gamen-room.mjs'); m.leaveRoom(); return JSON.parse(localStorage.getItem(k) || 'null'); }, OUT('u1', 'p5'));
      ok('P5 出た時に open の組は閉じて並びに残る（add 1）', Array.isArray(o1) && o1.length === 1 && !o1[0].open && o1[0].ops[0].add === 1, o1);
      // 新しい頁が並びを書いた後に、古い頁の pagehide（2191 と 108 の flushNow）が来る＝古い配列で上書きしない
      const mark = [{ op_id: 'new-1', ops: [{ op: 'extra_add', table_id: 't1', member_id: 'm2', kind: 'chip', add: 1, follow: true }] }];
      const o2 = await A.pg.evaluate((a) => { localStorage.setItem(a[0], JSON.stringify(a[1])); window.dispatchEvent(new Event('pagehide')); document.dispatchEvent(new Event('visibilitychange')); return JSON.parse(localStorage.getItem(a[0]) || 'null'); }, [OUT('u1', 'p5'), mark]);
      ok('P5 古い頁の pagehide が新しい並びを上書きしない', JSON.stringify(o2) === JSON.stringify(mark), o2);
    });
    await step('P6', async () => {
      // 前の頁が 0.3秒の間に落ちた＝保存した並びに open の組→開いた時に閉じて送る
      mkRoom('p6');
      const out = [{ op_id: 'p6-open', ops: [{ op: 'extra_add', table_id: 't1', member_id: 'm1', kind: 'chip', add: 2, follow: true }], open: true }];
      const A = await device('PA6', 'u1', seedOf('u1', [rowOf('p6', 'u1', 9)], { [OUT('u1', 'p6')]: out }));
      await openR(A.pg, 'p6'); await roomReady(A.pg);
      await sleep(1500);
      const ws = xw('PA6');
      ok('P6 開いた時に open の組を送る（同じ op_id・add 2）', ws.length === 1 && ws[0].op_id === 'p6-open' && dbChip('p6', 'm1') === 2, ws.map((w) => [w.op_id, w.raw]));
    });
  } catch (e) { fail++; bad.push('止まった: ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 4).join(' | ')); }
  for (const c of ctxs) await c.close().catch(() => {});
  return { pass, fail, bad };
}

const GR = 'js/gamen-room.mjs';
const MUT = [
  { file: GR, from: "const topB = (table && (LG || !MINE) ? '<button type=\"button\" class=\"btn-s\" id=\"rTochu\">", to: "const topB = (LG && table ? '<button type=\"button\" class=\"btn-s\" id=\"rTochu\">", name: 'TOCHU-FUTSUU［途中経過］はリーグだけ', only: 'P7' },
  { file: GR, from: "この対局の順位<span class=\"r-nw\">（' + (rkAll ? '合計' : 'ポイント')", to: "この対局の順位<span class=\"r-nw\">（' + ('ポイント')", name: 'TOCHU-FUTSUU［合計］でも見出しはポイント', only: 'P7' },
  { file: GR, from: "fmtPt(rkAll ? x.pt10 : x.han10) + '</td><td>' + x.n", to: "fmtPt(x.pt10) + '</td><td>' + x.n", name: 'TOCHU-FUTSUU［ポイント］でも合計を出す', only: 'P7' },
  { file: GR, from: 'const tr = head ? tableRank(st, head.table_id, { all: rkAll }) : { ok: false };', to: 'const tr = head ? tableRank({ ...st, extras: [] }, head.table_id, { all: rkAll }) : { ok: false };', name: 'TOCHU-FUTSUU 合計にチップを入れない', only: 'P7' },
  { file: GR, from: 'const tr = head ? tableRank(st, head.table_id, { all: rkAll }) : { ok: false };', to: 'const tr = head ? tableRank(st, head.table_id) : { ok: false };', name: 'TOCHU-FUTSUU［合計］でもポイントで並べる', only: 'P7' },
  { file: GR, from: "el.innerHTML = h + '</table></div>' + skipNote(tr.skipped, 'tSkip') + '</div>'; wireTochu(); // YOMENAI", to: "el.innerHTML = h + '</table></div></div>'; wireTochu();", name: 'YOMENAI 普通の対局で読めない半荘を黙って外す', only: 'P8' },
  { file: GR, from: "cells = hs.filter((x) => x.why === 'cells').length", to: "cells = hs.filter((x) => x.why === 'cellsX').length", name: 'YOMENAI 点がまだの半荘も読めないと言う', only: 'P8' },
  { file: GR, from: "if (rkAll && list.some((x) => x.what === 'extras'))", to: "if (list.some((x) => x.what === 'extras'))", name: 'YOMENAI［ポイント］でもチップの行を出す', only: 'P8' },
  { file: GR, from: "if (bad) t.push(bad + '半荘が読めません・合計は確定していません');", to: "", name: 'YOMENAI 読めない半荘の行が無い', only: 'P8' },
  { file: GR, from: "if (!st.needs_upload) { addOpen(table.table_id, mid, kind, add); keep(OUTR, outbox); }", to: "if (!st.needs_upload) { addOpen(table.table_id, mid, kind, add); }", name: '押した時に並びを保存しない（記憶だけ＝今の形）', only: 'P1,P2' },
  { file: GR, from: "    if (outbox[0].open) return; // P-a", to: "    // P-a", name: 'open の組でも送る', only: 'P2' },
  { file: GR, from: "if (!(last && last.open && !last.sent_at && !last.held))", to: "if (!(last && !last.sent_at && !last.held))", name: '閉じた組に足す', only: 'P4' },
  { file: GR, from: "if (Array.isArray(o0) && o0.some((g) => g && g.open))", to: "if (false)", name: '開いた時に open を残す', only: 'P1,P6' },
  { file: GR, from: "    if (dead) return; // ★（止め1）", to: "    // ★（止め1）", also: [["    if (!outbox.some((g) => g && g.open)) return;", "    //"], ["    window.removeEventListener('pagehide', onHide); // P-a 止め1", "    // P-a 止め1"], ["    if (flushNow === myFlush) flushNow = null; // P-a", "    // P-a"]], name: '古い頁の flushMerge が dead でも保存する（open の守り・pagehide 外し・flushNow 外しも外す）', only: 'P5' },
  { file: GR, from: "if (j >= 0) { const a = ops[j].add + add; if (a) ops[j] = { ...ops[j], add: a }; else ops.splice(j, 1); }", to: "if (j >= 0) { ops[j] = { ...ops[j], add: ops[j].add + add }; }", name: '足して 0 の op を外さない', only: 'P3' },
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
