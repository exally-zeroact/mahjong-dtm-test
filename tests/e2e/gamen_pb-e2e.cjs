// P-b「同じ名前の人（dup）で止まった時に打った点を捨てない」の画面の台（memory/mahjong_tataki_2026-11-20/pb_sadame.md v5.1 §3）。
// 形は gamen_pa-e2e.cjs の写し（偽の倉庫 /__rpc・本物の taikyoku.html・倉庫へは行かない）。偽の倉庫の member_add の dup は倉庫と同じ at 'name'・i を付けて返す（schema.sql の member_add）。
// 段：T1 送りの dup（a）→名前を変えて送る／T2 読みが先の dup（b・member_add 2つ＝c で変わらない組）／T3 印の間は送らない・点もチップも打てない
//     T4 前の組が残る間はボタンなし→送れた後にボタン／T5 前から保存の held dup（c）／T6 先頭が held（stale・busy）の時は今の帯＋1行
//     T7 新しい名前も同名（写しで止め・倉庫で dup→また印）／T8 ［捨てる］は印の組だけ外す
// node gamen_pb-e2e.cjs <作業木> [--self] [--chromium]（既定 WebKit）・ONLY=T1,T3 で段を選ぶ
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
    if (fn === 'mj_read') { LOG.push({ dev, fn, t: Date.now() }); if (c.readHold) await c.readHold; send(mjRead(uid, args)); if (c.afterRead) { const f = c.afterRead; c.afterRead = null; f(); } return; }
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
  // A27 §4：消した部屋の行＝taikyoku.html（部屋を作る・入る）の一番下 #tModosu
  const modosuNow = (pg) => pg.evaluate(() => { const d = document.getElementById('tModosu'); const sec = d ? d.querySelector('.sec') : null; return { shown: !!d && !d.hidden, sec: sec ? sec.textContent : null, bands: d && !d.hidden ? [...d.querySelectorAll('.h-del')].map((x) => ({ rid: x.dataset.rid, t: (x.querySelector('.h-del-t') || {}).textContent, e: (x.querySelector('.h-del-e') || {}).textContent || null })) : [] }; });
  const modosu = async (pg) => { await pg.goto(`http://127.0.0.1:${port}/taikyoku.html`); await pg.waitForFunction(() => { const v = document.getElementById('vChoose'); return v && !v.hidden; }); await sleep(500); return modosuNow(pg); };
  const onModosu = (pg) => path_(pg) === '/taikyoku.html' && !new URL(pg.url()).searchParams.get('room');
  const rulesPage = async (pg) => { await pg.waitForFunction(() => { const r = document.getElementById('barR'); return r && !r.hidden && r.textContent === 'ルール'; }); await pg.click('#barR'); await pg.waitForSelector('#rRules'); await sleep(200); };
  const goHomePage = async (pg) => { await pg.goto(`http://127.0.0.1:${port}/index.html`); return home(pg); };
  const roomReady = async (pg) => { await pg.waitForSelector('#vRoom .r-top'); await sleep(400); };
  const delNow = async (pg) => { if (!(await has(pg, '#rRules'))) await rulesPage(pg); await pg.click('#rDelRoom'); await pg.waitForSelector('#rDelGo'); await pg.click('#rDelGo'); };
  const undoAt = async (pg, rid) => { if (!onModosu(pg)) await modosu(pg); await pg.click('#tModosu [data-undo="' + rid + '"]'); await sleep(400); return modosuNow(pg); };
  const PM = (m, a = 1) => '#vRoom .r-pm[data-m="' + m + '"][data-k="chip"][data-a="' + a + '"]';
  const only = process.env.ONLY || '';
  const want = (k) => !only || only.split(',').includes(k);
  const step = async (k, f) => { if (!want(k)) return; DB.clear(); LW = 1; for (const x of Object.keys(CTL)) delete CTL[x]; try { await f(); } catch (e) { fail++; let pv = ''; if (process.env.DBG && lastPg) pv = '  頁=' + (await lastPg.evaluate(() => location.pathname + ' ' + document.body.innerText.slice(0, 400)).catch(() => '?')); bad.push('止まった(' + k + '): ' + String(e.message || e).split('\n')[0].slice(0, 300) + pv); } };
  try {
    // P-b（pb_sadame v5.1 §3）。部屋なし（solo）。印＝並びの組の namedup
    const HG = '止まっている点を先に片付けてください';
    const mw = (dev) => LOG.filter((x) => x.dev === dev && x.fn === 'mj_write');
    const madd = (dev) => mw(dev).filter((x) => x.ops.includes('member_add'));
    const mem = (rid, mid) => DB.get(rid).st.members.find((m) => m.member_id === mid) || null;
    const dbChip = (rid, m) => { const e = DB.get(rid).st.extras.find((x) => x.table_id === 't1' && x.member_id === m && x.kind === 'chip'); return e ? e.value : 0; };
    const seen = (pg, sel, ms = 6000) => pg.waitForSelector(sel, { timeout: ms }).then(() => true).catch(() => false);
    const gone = async (pg, ms = 8000) => (await waitFor(async () => { const o = await ls(pg, OUT('u1', pg.__rid)); return Array.isArray(o) && o.length === 0; }, ms)) >= 0;
    const addOp = (mid, name) => ({ op: 'member_add', member_id: mid, name });
    const chipOp = (mid, add = 1) => ({ op: 'extra_add', table_id: 't1', member_id: mid, kind: 'chip', add, follow: true });
    const rename = async (pg, nm) => { await pg.fill('#rNdName', nm); await pg.click('#rNdSend'); };
    const open = async (rid, dev, out, { yamada = true, pre } = {}) => {
      mkRoom(rid, { yamada });
      if (pre) pre();
      const A = await device(dev, 'u1', seedOf('u1', [rowOf(rid, 'u1', 9)], out ? { [OUT('u1', rid)]: out } : {}));
      A.pg.__rid = rid;
      await openR(A.pg, rid); await roomReady(A.pg);
      return A;
    };
    await step('T1', async () => {
      // 開いた時は倉庫に山田がいない（読みは通る）→読んだ後に他の端末が山田（M1）を足す→送りの返しが dup at name＝(a)
      const out = [{ op_id: 't1-g1', ops: [addOp(MA, '山田'), addOp(MC, '田中')] }, { op_id: 't1-g2', ops: [{ op: 'table_seats', table_id: 't1', seats: [MA, M3, M4, M5] }] }, { op_id: 't1-g3', ops: [chipOp(MA, 2)] }];
      const A = await open('t1r', 'PB1', out, { yamada: false, pre: () => { ctl('PB1').afterRead = () => dbAdd('t1r', M1, '山田'); } });
      ok('T1 送りの dup→印の帯と2つのボタン', (await seen(A.pg, '#rNdSend')) && (await has(A.pg, '#rNdDrop')) && (await has(A.pg, '#rNdName')), await txt(A.pg, '#app'));
      const t = await txt(A.pg, '#rNameDup');
      ok('T1 帯の字（他の端末で先に・点は消えていない・別の名前の人として残る）', !!t && t.includes('山田さんは他の端末で先に入っています。打った点は消えていません。') && t.includes('別の名前の人として残ります（1人にはまとめられません）') && t.includes('捨てる（山田さんの点は入りません）'), t);
      const o1 = await ls(A.pg, OUT('u1', 't1r'));
      ok('T1 印は先頭の組・held も sent_at も無い・3組とも残る', Array.isArray(o1) && o1.length === 3 && o1[0].namedup && o1[0].namedup.member_id === MA && !o1[0].held && !o1[0].sent_at, o1);
      await rename(A.pg, '山田2');
      ok('T1 送った後に並びが空', await gone(A.pg));
      const m = mem('t1r', MA), t1 = DB.get('t1r').st.tables.find((x) => x.table_id === 't1');
      ok('T1 倉庫に 山田2 が mA の番号で入る', !!m && m.name === '山田2', DB.get('t1r').st.members);
      ok('T1 卓の席に mA・チップ＋2 が mA', t1 && t1.seats.includes(MA) && dbChip('t1r', MA) === 2, [t1 && t1.seats, dbChip('t1r', MA)]);
      const ws = madd('PB1');
      ok('T1 名前を変えた組は新しい op_id（2回目の op_id は t1-g1 でない・名前は 山田2）', ws.length >= 2 && ws[ws.length - 1].op_id !== 't1-g1' && ws[ws.length - 1].raw[0].name === '山田2' && ws[ws.length - 1].raw[0].member_id === MA && ws[ws.length - 1].raw[1].name === '田中', ws.map((w) => [w.op_id, w.raw]));
      ok('T1 倉庫の山田（M1）はそのまま', mem('t1r', M1) && mem('t1r', M1).name === '山田');
    });
    await step('T2', async () => {
      // 開いた時の読みが先（倉庫に山田がいる）＝当て直しの member_add が dup＝(b)。member_add 2つ＝(c) では変わらない組
      const out = [{ op_id: 't2-g1', ops: [addOp(MC, '田中'), addOp(MA, '山田')] }, { op_id: 't2-g2', ops: [chipOp(M2, 1)] }];
      const A = await open('t2r', 'PB2', out);
      ok('T2 読みの dup→印の帯とボタン', await seen(A.pg, '#rNdSend', 4000), await txt(A.pg, '#app'));
      const o1 = await ls(A.pg, OUT('u1', 't2r'));
      ok('T2 印は op[1] の mA・点の組は並びに残る（消えない）', Array.isArray(o1) && o1.length === 2 && o1[0].namedup && o1[0].namedup.member_id === MA && !o1[0].held && o1[1].op_id === 't2-g2', o1);
      ok('T2 送っていない', mw('PB2').length === 0, mw('PB2').map((w) => w.ops));
      await rename(A.pg, '山田2');
      ok('T2 送った後に並びが空', await gone(A.pg));
      ok('T2 倉庫に 山田2（mA）と 田中（mC）・チップ m2＝1', mem('t2r', MA) && mem('t2r', MA).name === '山田2' && mem('t2r', MC) && dbChip('t2r', M2) === 1, DB.get('t2r').st.members);
    });
    await step('T3', async () => {
      const out = [{ op_id: 't3-g1', ops: [addOp(MA, '山田')] }];
      const A = await open('t3r', 'PB3', out);
      ok('T3 印の帯', await seen(A.pg, '#rNdSend', 4000));
      for (let i = 0; i < 2; i++) { await A.pg.reload(); await roomReady(A.pg); }
      await sleep(1500);
      ok('T3 何度読んでも帯が残る', await has(A.pg, '#rNdSend'), await txt(A.pg, '#app'));
      ok('T3 印の間は送らない（偽の倉庫の受け 0）', mw('PB3').length === 0, mw('PB3').map((w) => [w.op_id, w.ops]));
      await A.pg.click(PM(M2, 1));
      await sleep(800);
      ok('T3 ± は門で止まる（字）', (await txt(A.pg, '#rPmErr')) === HG, await txt(A.pg, '#rPmErr'));
      const o2 = await ls(A.pg, OUT('u1', 't3r'));
      ok('T3 ± を押しても並びは印の組だけ', Array.isArray(o2) && o2.length === 1 && o2[0].op_id === 't3-g1', o2);
      // 点を入れる（commit の門）
      await A.pg.click('#rAdd');
      await A.pg.waitForSelector('[data-c="0"]'); // #eKp は枡を押すまで hidden（a11/a20 と同じ待ち）
      const kpk = (k) => A.pg.click('#eKp [data-kp="' + k + '"]');
      const put = async (i, v) => { await A.pg.locator('[data-c="' + i + '"]').click(); for (let j = 0; j < 8; j++) await kpk('bs'); for (const ch of v) await kpk(ch); await kpk('ok'); };
      await put(0, '40000'); await put(1, '30000'); await put(2, '20000'); await put(3, '10000');
      await A.pg.click('#eOk');
      await sleep(500);
      ok('T3 点を入れる時も門で止まる（字）', (await txt(A.pg, '#eErr')) === HG, await txt(A.pg, '#eErr'));
      const o3 = await ls(A.pg, OUT('u1', 't3r'));
      ok('T3 点を入れても並びは印の組だけ', Array.isArray(o3) && o3.length === 1, o3);
      await sleep(1000);
      ok('T3 最後まで送らない', mw('PB3').length === 0, mw('PB3').map((w) => [w.op_id, w.ops]));
    });
    await step('T4', async () => {
      // 並び［チップの組, 山田の組, 後ろの組］・読みで2つ目が dup（先頭でない組の印）。先頭の送りは 3秒かかる＝その間はボタンなし
      const out = [{ op_id: 't4-g0', ops: [chipOp(M2, 1)] }, { op_id: 't4-g1', ops: [addOp(MA, '山田'), addOp(MC, '田中')] }, { op_id: 't4-g2', ops: [chipOp(M3, 1)] }];
      const A = await open('t4r', 'PB4', out, { pre: () => { ctl('PB4').delayOp = { op: 'extra_add', ms: 3000 }; } });
      await sleep(300);
      ok('T4 前の組が送れていない間は1行だけ（ボタンなし）', (await has(A.pg, '#rNameDup[data-wait]')) && !(await has(A.pg, '#rNdSend')), await txt(A.pg, '#app'));
      ok('T4 その1行の字', ((await txt(A.pg, '#rNameDup')) || '').includes('前の点を送ってから選べます'), await txt(A.pg, '#rNameDup'));
      ok('T4 チップの組が送れた後に印が先頭＝ボタン', await seen(A.pg, '#rNdSend', 8000), await txt(A.pg, '#app'));
      ok('T4 チップの組は倉庫に入った（m2＝1）・後ろは送らない', dbChip('t4r', M2) === 1 && dbChip('t4r', M3) === 0, mw('PB4').map((w) => [w.op_id, w.ops]));
      const o1 = await ls(A.pg, OUT('u1', 't4r'));
      ok('T4 並びは［印の組, 後ろの組］', Array.isArray(o1) && o1.length === 2 && o1[0].op_id === 't4-g1' && o1[0].namedup && o1[1].op_id === 't4-g2', o1);
      ctl('PB4').delayOp = null;
      await rename(A.pg, '山田2');
      ok('T4 送った後に並びが空・m3＝1・山田2', (await gone(A.pg, 10000)) && dbChip('t4r', M3) === 1 && mem('t4r', MA) && mem('t4r', MA).name === '山田2', DB.get('t4r').st.members);
    });
    await step('T5', async () => {
      // 前の版で保存した held dup（member_add 1つ）＝開いた時に印
      const out = [{ op_id: 't5-g1', ops: [addOp(MA, '山田')], held: { err: 'dup' } }, { op_id: 't5-g2', ops: [chipOp(M2, 1)] }];
      const A = await open('t5r', 'PB5', out);
      ok('T5 開くと印の帯とボタン', await seen(A.pg, '#rNdSend', 4000), await txt(A.pg, '#app'));
      ok('T5 今の held の帯は出ない', !(await has(A.pg, '#rHeld')), await txt(A.pg, '#rHeld'));
      const o1 = await ls(A.pg, OUT('u1', 't5r'));
      ok('T5 保存した並びも印（held は消えた）', Array.isArray(o1) && o1.length === 2 && o1[0].namedup && o1[0].namedup.member_id === MA && !o1[0].held, o1);
    });
    await step('T6', async () => {
      // ［G0 held stale, G1 印］＝今の held の帯（［捨てる］付き）＋印の1行
      const nd = { op_id: 't6-g1', ops: [addOp(MA, '山田')], namedup: { member_id: MA, name: '山田' } };
      const out = [{ op_id: 't6-g0', ops: [chipOp(M2, 1)], sent_at: '2026-11-01T00:00:00Z', held: { err: 'stale' } }, nd];
      const A = await open('t6r', 'PB6', out);
      ok('T6 今の held の帯（捨てる付き）が出る', (await seen(A.pg, '#rHeld', 4000)) && (await has(A.pg, '#rDrop')), await txt(A.pg, '#app'));
      ok('T6 印は1行だけ（ボタンなし）', (await has(A.pg, '#rNameDup[data-wait]')) && !(await has(A.pg, '#rNdSend')), await txt(A.pg, '#rNameDup'));
      await A.pg.click('#rDrop');
      ok('T6 G0 を捨てた後の読みの後に印の帯とボタン', await seen(A.pg, '#rNdSend', 8000), await txt(A.pg, '#app'));
      const o1 = await ls(A.pg, OUT('u1', 't6r'));
      ok('T6 並びは印の組だけ', Array.isArray(o1) && o1.length === 1 && o1[0].op_id === 't6-g1' && o1[0].namedup, o1);
      // ［G0 busy, G1 印］＝［もう一度送る］で G0 が入り、印の帯（詰まない）
      const out2 = [{ op_id: 't6b-g0', ops: [chipOp(M2, 1)], held: { err: 'busy' } }, { ...nd, op_id: 't6b-g1' }];
      const B = await open('t6s', 'PB6B', out2);
      ok('T6 busy の帯（もう一度送る）・印は1行', (await seen(B.pg, '#rResend', 4000)) && (await has(B.pg, '#rNameDup[data-wait]')) && !(await has(B.pg, '#rNdSend')), await txt(B.pg, '#app'));
      await B.pg.click('#rResend');
      ok('T6 もう一度送る→印の帯とボタン', await seen(B.pg, '#rNdSend', 8000), await txt(B.pg, '#app'));
      ok('T6 G0 は倉庫に入った（m2＝1）', dbChip('t6s', M2) === 1, mw('PB6B').map((w) => [w.op_id, w.ops]));
    });
    await step('T7', async () => {
      const out = [{ op_id: 't7-g1', ops: [addOp(MA, '山田')] }, { op_id: 't7-g2', ops: [chipOp(M2, 1)] }];
      const A = await open('t7r', 'PB7', out);
      ok('T7 印の帯', await seen(A.pg, '#rNdSend', 4000));
      await rename(A.pg, '鈴木');
      await sleep(400);
      ok('T7 写しに在る名前＝字で止める・送らない', ((await txt(A.pg, '#rNdErr')) || '').includes('同じ名前の人がもういます') && mw('PB7').length === 0, [await txt(A.pg, '#rNdErr'), mw('PB7').length]);
      dbAdd('t7r', M9, '山田2'); // 他の端末が「山田2」を先に足した（この端末は読んでいない）
      await rename(A.pg, '山田2');
      await waitFor(async () => madd('PB7').length >= 1 && !!madd('PB7')[0].res, 6000);
      await sleep(600);
      ok('T7 倉庫で dup→また印の帯', await seen(A.pg, '#rNdSend', 4000), await txt(A.pg, '#app'));
      const o1 = await ls(A.pg, OUT('u1', 't7r'));
      ok('T7 また印（名前は 山田2・op_id は新しい）・点の組は残る', Array.isArray(o1) && o1.length === 2 && o1[0].namedup && o1[0].namedup.name === '山田2' && o1[0].namedup.member_id === MA && o1[0].op_id !== 't7-g1' && o1[1].op_id === 't7-g2', o1);
      ok('T7 倉庫に mA は無い・チップも入っていない', !mem('t7r', MA) && dbChip('t7r', M2) === 0);
    });
    await step('T8', async () => {
      const out = [{ op_id: 't8-g1', ops: [addOp(MA, '山田')] }, { op_id: 't8-g2', ops: [chipOp(M2, 1)] }];
      const A = await open('t8r', 'PB8', out);
      ok('T8 印の帯', await seen(A.pg, '#rNdDrop', 4000));
      await A.pg.click('#rNdDrop');
      ok('T8 捨てた後に後ろの組は送られる（並びが空）', await gone(A.pg, 10000));
      ok('T8 印の組だけ外れた（mA なし・m2＝1）', !mem('t8r', MA) && dbChip('t8r', M2) === 1, mw('PB8').map((w) => [w.op_id, w.ops]));
      ok('T8 帯は消えた', !(await has(A.pg, '#rNameDup')));
    });
  } catch (e) { fail++; bad.push('止まった: ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 4).join(' | ')); }
  for (const c of ctxs) await c.close().catch(() => {});
  return { pass, fail, bad };
}

const GR = 'js/gamen-room.mjs';
const MUT = [
  { file: GR, from: "if (o) { outbox = [ndMark(outbox[0], o), ...outbox.slice(1)];", to: "if (false) { outbox = [ndMark(outbox[0], o), ...outbox.slice(1)];", name: '(a) 送りの dup に印を付けない', only: 'T1' },
  { file: GR, from: "if (o && o.member_id !== r.res.member_id) { nb.push(ndMark(it, o)); stop = true; continue; }", to: "if (false) { nb.push(ndMark(it, o)); stop = true; continue; }", name: '(b) 読みの dup に印を付けない', only: 'T2' },
  { file: GR, from: "if (o && o.member_id !== r.res.member_id) { nb.push(ndMark(it, o)); stop = true; continue; }", to: "if (o && o.member_id !== r.res.member_id && !nb.length) { nb.push(ndMark(it, o)); stop = true; continue; }", name: '(b) 先頭でない組に印を付けない', only: 'T4' },
  { file: GR, from: "function ndFix(list) {\n  let ch = false;", to: "function ndFix(list) {\n  return list; let ch = false;", name: '(c) 保存した held dup を印にしない', only: 'T5' },
  { file: GR, from: "    if (outbox[0].namedup) { homeOff(); return; }", to: "    if (false) { homeOff(); return; }", name: '印の間に送る', only: 'T3' },
  { file: GR, from: "if (heldAny(outbox) || ndAt() >= 0) return { ok: false, err: 'held', msg: HELD_GATE };", to: "if (heldAny(outbox)) return { ok: false, err: 'held', msg: HELD_GATE };", name: '書きの門（commit）を開ける', only: 'T3' },
  { file: GR, from: "if (heldAny(outbox) || ndAt() >= 0) { pmErr = HELD_GATE; render(); return; }", to: "if (heldAny(outbox)) { pmErr = HELD_GATE; render(); return; }", name: '± の門を開ける', only: 'T3' },
  { file: GR, from: "if (ni === 0 && !hi) h +=", to: "if (!hi) h +=", name: '印が先頭でない時にボタンを出す', only: 'T4' },
  { file: GR, from: "outbox = [{ ...rest, op_id: uuid(), ops:", to: "outbox = [{ ...rest, op_id: g.op_id, ops:", name: '名前を変えた時に op_id を替えない', only: 'T1' },
  { file: GR, from: "if (hi && !heldClosed(outbox)) {", to: "if (hi && !heldClosed(outbox) && ndAt() < 0) {", name: '先頭が held の時に印の帯で上書きする', only: 'T6' },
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
