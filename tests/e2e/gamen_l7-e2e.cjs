// LEAGUE-SHUURYOU（リーグを終える・定め v11.1 §1・§2・§5・§8 の L7 の画面の段）の e2e。台は gamen_l2-e2e.cjs の写し（偽の倉庫）。
// node gamen_l7-e2e.cjs <作業木> [--self] [--chromium] [--shot=<dir>]
// 本物の taikyoku.html・league.html に、ログインと sb()／rpc() だけ差し替えた gamen-core を噛ませる（倉庫へは行かない）。
// 偽の倉庫の足し（定め §4 の写し）：リーグに ended_at。op league_end＝無い・消したリーグ＝bad at league／L でない＝mj_role／終えた後＝ok で何も変えない／他＝ended_at・版+1。
//   終えたリーグへの他の op（日・卓・半荘・点・締め）は全部 bad at league。
// 台の操り（CTL）：forceWrite＝返しを差し替える（当てない）／lose＝当ててから返しを落とす（afterLose＝落とす前に台で何かする）／net＝当てずに返しを落とす／forceRead＝読みの返しを差し替える。
// ここで作らない段（理由は報告に書いた）：戦績の数（倉庫の my_stats）・D を読めていない（リーグの読みは loaded を返さない）・
//   rules_bad・big の日（読み全体が止まる／±20億の上限で届かない）・対局前の得点（リーグの日に出ない）・精算［直す］の打ちかけ・始めのぶつかり（prefill）・needs_upload。
// 壊し（--self）は配る中身の字を1か所ずつ書き換える（作業木は触らない）・壊しごとに効く試しだけ回す（ONLY）。also＝同じ壊しで一緒に替える字。
const http = require('http'), fs = require('fs'), path = require('path'), { pathToFileURL } = require('url');
const pw = require('playwright');
const ROOT = path.resolve(process.argv[2]);
const SELF = process.argv.includes('--self');
const CHROMIUM = process.argv.includes('--chromium');
const SHOT = (process.argv.find((a) => a.startsWith('--shot=')) || '').slice(7) || null;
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
window.__aizu = (key) => { for (const f of window.__chans[key] || []) f({ payload: { v: 999999 } }); };
export async function rpcRaw(fn, args) { return await sb().rpc(fn, args); }
export function sb() { return { auth: { onAuthStateChange() {} }, rpc: call,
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
let LIB = null, RL = null, RULES = null, LR4 = null;
const DB = new Map();   // rid → { kind, name, rules, closed, read_ver, channel_key, st, results, roles, owner, leagues: [], days: [] }
const LOG = [];
const CTL = {};         // dev → { forceWrite: [返し…], forceRead: [返し…], lose: n, afterLose: fn, net: bool, slowRead: ms（league_end を送った後の mj_read を遅らせる・LGFLASH） }
const ctl = (dev) => (CTL[dev] = CTL[dev] || { forceWrite: [] });
const clone = (x) => JSON.parse(JSON.stringify(x));
const NOW = () => new Date().toISOString();
const sleep = (ms) => new Promise((s) => setTimeout(s, ms));
const pad = (n) => String(n).padStart(2, '0');
const TODAY = (() => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); })();
const NAMES = ['山田', '鈴木', '佐藤', '高橋', '加藤', '中村', '渡辺', '松本'];
const M = NAMES.map((_, i) => 'm' + (i + 1));
const U = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const LID = U(900), LID_ALT = U(901);

/* ── 偽の倉庫 ── */
const roleOf = (R, uid) => (uid === R.owner ? 'owner' : R.roles[uid] || null);
const L_OPS = new Set(['session_add', 'session_edit', 'table_add', 'table_edit', 'table_seats', 'hanchan_seats', 'table_next']);
// op が触るリーグ（session_add は league_id・他は日／卓／半荘から辿る）
function lgOfOp(R, st, op) {
  if (op.op === 'session_add') return op.league_id ? R.leagues.find((l) => l.league_id === op.league_id) || null : null;
  let sid = op.session_id || null;
  if (!sid && op.table_id) sid = (st.tables.find((t) => t.table_id === op.table_id) || {}).session_id || null;
  if (!sid && op.hanchan_id) { const h = st.hanchans.find((x) => x.hanchan_id === op.hanchan_id); if (h) sid = (st.tables.find((t) => t.table_id === h.table_id) || {}).session_id || null; }
  const s = sid ? st.sessions.find((x) => x.session_id === sid) : null;
  return s && s.league_id ? R.leagues.find((l) => l.league_id === s.league_id) || null : null;
}
function fakeApply(R, ops, uid) {
  let st = clone(R.st); st.rules = R.rules;
  const days = clone(R.days), ends = [];
  for (const op0 of ops) {
    const op = clone(op0);
    if (op.op === 'league_end') { // 定め §4：行を見る→消した・無い＝bad at league→L だけ→終えた後は ok（何も変えない）
      const l = R.leagues.find((x) => x.league_id === op.league_id);
      if (!l || l.voided) return { ok: false, err: 'bad', at: 'league' };
      if (l.l_uid !== uid) return { ok: false, err: 'mj_role', need: 'L' };
      if (!l.ended_at && !ends.includes(l)) ends.push(l);
      continue;
    }
    const lo = lgOfOp(R, st, op);
    if (lo && lo.ended_at) return { ok: false, err: 'bad', at: 'league' }; // 定め §4：終えたリーグへの書きは全部 bad at league
    let lg = null;
    if (op.op === 'session_add' && op.league_id) {
      lg = lo;
      if (!lg || lg.voided) return { ok: false, err: 'bad', what: 'league_id' };
      if (lg.l_uid !== uid) return { ok: false, err: 'mj_role', need: 'L' };
      const mine = st.sessions.filter((s) => s.league_id === lg.league_id && !s.voided);
      const last = mine[mine.length - 1];
      if (last && !(st.settles || []).some((x) => x.session_id === last.session_id)) return { ok: false, err: 'dup', what: 'session', session_id: last.session_id };
      if (op.rate !== undefined && op.rate !== (lg.rules.rate ?? null)) return { ok: false, err: 'bad', what: 'rate' };
      delete op.league_id;
    } else if (L_OPS.has(op.op)) {
      if (lo && lo.l_uid !== uid) return { ok: false, err: 'mj_role', need: 'L' };
    }
    const r = LIB.applyOps(st, [op], { roomRules: R.rules, now: NOW(), direct: op.op === 'table_rules', role: roleOf(R, uid) || 'nyu' });
    if (!r.ok) return r.res;
    st = r.state; st.rules = R.rules;
    if (op0.op === 'session_add' && op0.league_id) {
      const s = st.sessions.find((x) => x.session_id === op.session_id);
      s.league_id = lg.league_id;
      days.push({ session_id: s.session_id, rules: clone(lg.rules), rules_alt: null });
    }
    if (op.op === 'table_add') {
      const t = st.tables.find((x) => x.table_id === op.table_id);
      const d = days.find((x) => x.session_id === op.session_id);
      if (d) t.rules = clone(d.rules);
    }
  }
  return { ok: true, st, days, ends, changed: ops.some((o) => o.op !== 'league_end') || ends.length > 0 };
}
function mkRoom(rid) {
  let st = LIB.emptyState(); st.rules = RULES;
  const r = LIB.applyOps(st, M.map((m, i) => ({ op: 'member_add', member_id: m, name: NAMES[i] })), { roomRules: RULES, now: NOW(), role: 'kan' });
  st = r.state;
  DB.set(rid, { kind: 'shared', name: '会' + rid, rules: RULES, closed: false, read_ver: 1, channel_key: 'ch-' + rid, st, results: new Map(), roles: { u1: 'kan', u2: 'nyu' }, owner: 'u1', leagues: [], days: [] });
}
function mkLeague(rid, o) {
  const R = DB.get(rid);
  const lg = { league_id: o.league_id, name: o.name || '金曜リーグ', date_from: null, date_to: null, rank_by: 'pt', min_games: 0, players_main: o.rules.players, rules: o.rules, rules_alt: null, version: 1, l_uid: 'u1', voided: false, ended_at: null };
  R.leagues.push(lg); return lg;
}
const lgRow = (rid, lid = LID) => DB.get(rid).leagues.find((l) => l.league_id === lid);
function endDb(rid, lid = LID) { const R = DB.get(rid), l = lgRow(rid, lid); l.ended_at = NOW(); l.version++; R.read_ver++; } // 他の L の端末が終えた（倉庫に直に）
function voidDb(rid, lid = LID) { const R = DB.get(rid), l = lgRow(rid, lid); l.voided = true; l.version++; R.read_ver++; }
function seed(rid, ops) { const R = DB.get(rid); const a = fakeApply(R, ops, 'u1'); if (!a.ok) throw new Error('台の種が弾かれた ' + JSON.stringify(a)); R.st = a.st; R.days = a.days; R.read_ver++; }
function seedAs(rid, uid, ops) { const R = DB.get(rid); const a = fakeApply(R, ops, uid); if (!a.ok) throw new Error('台の種が弾かれた ' + JSON.stringify(a)); R.st = a.st; R.days = a.days; R.read_ver++; }
const stOut = (st) => { const o = clone(st); delete o.rules; delete o.needs_upload; return o; };
function stPart(st, keep) {
  const o = stOut(st);
  const sids = new Set(o.sessions.filter(keep).map((s) => s.session_id));
  const tids = new Set(o.tables.filter((t) => sids.has(t.session_id)).map((t) => t.table_id));
  o.sessions = o.sessions.filter((s) => sids.has(s.session_id)); o.tables = o.tables.filter((t) => tids.has(t.table_id));
  o.hanchans = o.hanchans.filter((h) => tids.has(h.table_id)); o.extras = o.extras.filter((x) => tids.has(x.table_id)); o.settles = (o.settles || []).filter((x) => sids.has(x.session_id));
  return o;
}
const lgOut = (R, l, uid) => ({ league_id: l.league_id, name: l.name, date_from: l.date_from, date_to: l.date_to, rank_by: l.rank_by, min_games: l.min_games, players_main: l.players_main, rules: l.rules, rules_alt: l.rules_alt, version: l.version, voided: l.voided, ended_at: l.ended_at, l: l.l_uid === uid });
function mjRead(uid, a) {
  const R = DB.get(a.p_room_id);
  if (!R || !roleOf(R, uid)) return { ok: false, err: 'gone' };
  const args = a.p_args || {};
  const room = { kind: R.kind, name: R.name, role: roleOf(R, uid), owner: roleOf(R, uid) === 'owner', closed: R.closed, rules: R.rules, channel_key: R.channel_key };
  if (a.p_what === 'league') {
    const l = R.leagues.find((x) => x.league_id === args.league_id);
    if (!l) return { ok: false, err: 'bad', what: 'league_id' };
    if (args.since === R.read_ver) return { ok: true, same: true, read_ver: R.read_ver };
    const days = R.days.filter((d) => (R.st.sessions.find((s) => s.session_id === d.session_id) || {}).league_id === l.league_id);
    return { ok: true, read_ver: R.read_ver, room, league: lgOut(R, l, uid), days: clone(days), st: (() => { const p = stPart(R.st, (s) => s.league_id === l.league_id); p.sessions = p.sessions.map((s) => { const c = { ...s }; delete c.league_id; return c; }); return p; })() };
  }
  if (args.since === R.read_ver) return { ok: true, same: true, read_ver: R.read_ver };
  return { ok: true, read_ver: R.read_ver, room, st: stPart(R.st, (s) => !s.league_id), leagues: R.leagues.map((l) => lgOut(R, l, uid)) };
}
async function mjWrite(dev, uid, a) {
  const R = DB.get(a.p_room_id);
  if (!R || !roleOf(R, uid)) return { ok: false, err: 'gone' };
  const c = ctl(dev);
  if (c.forceWrite.length) return c.forceWrite.shift();
  if (R.results.has(a.p_op_id)) return R.results.get(a.p_op_id);
  if (R.closed) return { ok: false, err: 'bad', at: 'closed' };
  const r = fakeApply(R, a.p_ops, uid);
  if (!r.ok) { R.results.set(a.p_op_id, r); return r; }
  for (const l of r.ends) { l.ended_at = NOW(); l.version++; }
  R.st = r.st; R.days = r.days; if (r.changed) R.read_ver++;
  const res = { ok: true, read_ver: R.read_ver }; R.results.set(a.p_op_id, res); return res;
}
function myRooms(uid) {
  return { ok: true, rooms: [...DB.entries()].filter(([, R]) => roleOf(R, uid)).map(([rid, R], i) => ({ room_id: rid, kind: R.kind, name: R.name, role: roleOf(R, uid), closed: R.closed, created_at: new Date(Date.UTC(2026, 0, 1) + i * 1000).toISOString(), last_write_at: null })) };
}
const srv = http.createServer(async (q, r) => {
  let u = decodeURIComponent(q.url.split('?')[0]);
  if (u === '/__rpc') {
    let body = ''; try { for await (const c of q) body += c; } catch (_) { return; }
    const { fn, args, dev, uid } = JSON.parse(body);
    const raw = (o) => { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify(o)); };
    const send = (o) => raw({ data: o, error: null, status: 200 });
    const lost = () => raw({ data: null, error: { message: 'lost' } }); // 返しが届かない（rpcRaw は error＝retry・rpc は net）
    if (fn === 'mj_read') { const c0 = ctl(dev); if (c0.slowRead && LOG.some((x) => x.dev === dev && x.fn === 'mj_write' && (x.ops || []).some((o) => o.op === 'league_end'))) await sleep(c0.slowRead); LOG.push({ dev, fn, what: args.p_what, args: clone(args.p_args || {}) }); const c = ctl(dev); if (c.forceRead && c.forceRead.length) { send(c.forceRead.shift()); return; } send(mjRead(uid, args)); return; }
    if (fn === 'mj_write') {
      const e = { dev, fn, op_id: args.p_op_id, ops: clone(args.p_ops) }; LOG.push(e);
      const c = ctl(dev);
      if (c.net) { e.res = { net: true }; lost(); return; } // 当てずに落とす
      e.res = await mjWrite(dev, uid, args);
      if (c.lose > 0) { c.lose--; e.lost = true; if (c.afterLose) { const f = c.afterLose; c.afterLose = null; f(); } lost(); return; } // 当ててから落とす
      send(e.res); return;
    }
    if (fn === 'mj_my_rooms') { send(myRooms(uid)); return; }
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
  if (mutate) for (const x of [mutate, ...(mutate.also || [])]) {
    const xf = x.file || mutate.file;
    if (!f.replace(/\\/g, '/').endsWith(xf)) continue;
    if (!b.includes(x.from)) { console.log('✗ 壊しの字が無い ' + x.from); process.exit(2); }
    b = b.replace(x.from, x.to);
  }
  r.writeHead(200, { 'content-type': MT[ext] || 'text/plain' }); r.end(b);
});

/* 台の種の形 */
const day = (sid, date = TODAY) => ({ op: 'session_add', session_id: sid, date, rate: LR4.rate, league_id: LID });
const tb = (tid, sid, label) => ({ op: 'table_add', table_id: tid, session_id: sid, label });
const seats = (tid, s) => ({ op: 'table_seats', table_id: tid, seats: s });
const H = (hid, tid, s, cells) => ({ op: 'hanchan_start', hanchan_id: hid, table_id: tid, seats: s, cells });
const snap = (sid, sig = 'old', missing = []) => ({ op: 'settle_snap', session_id: sid, rev: 1, content: { ten: {}, pt10: {}, pt10NoRate: {}, pay: [], sig }, used: {}, missing }); // 中断の控え（中身は終えたリーグでは見ない）
const FULL = [40000, 30000, 20000, 10000];

async function run(br, port) {
  let pass = 0, fail = 0; const bad = []; const hold = [];
  const PERR = {};
  const ok = (name, c, info) => { if (c) pass++; else { fail++; bad.push(name + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 300) : '')); } };
  DB.clear(); LOG.length = 0; for (const k of Object.keys(CTL)) delete CTL[k];
  const ctxs = [];
  const device = async (dev, uid, seedLs) => {
    const ctx = await br.newContext({ viewport: { width: 390, height: 844 } }); ctxs.push(ctx);
    await ctx.addInitScript(([dev, uid, s]) => {
      window.__dev = dev; window.__uid = uid;
      if (!localStorage.getItem('__seeded')) { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)); localStorage.setItem('__seeded', '1'); }
    }, [dev, uid, seedLs || {}]);
    const pg = await ctx.newPage(); pg.setDefaultTimeout(SELF ? 6000 : 20000);
    PERR[dev] = [];
    pg.on('pageerror', (e) => { PERR[dev].push(String(e.message || e)); bad.push('頁の例外 ' + dev + ': ' + String(e.message || e).slice(0, 200)); });
    pg.on('console', (m) => { if (m.type() === 'error') bad.push('頁の console ' + dev + ': ' + m.text().slice(0, 200)); });
    return { pg, ctx };
  };
  const ctlRoom = (rid, uid) => ({ room_id: rid, kind: 'shared', name: '会' + rid, role: uid === 'u1' ? 'kan' : 'nyu', owner: uid === 'u1', rules: RULES, channel_key: 'ch-' + rid, at: 1 });
  const seedOf = (uid, rid, more) => ({ ['mj-rooms:' + uid]: [ctlRoom(rid, uid)], ...(more || {}) });
  const openL = async (pg, rid, lid = LID) => { await pg.goto(`http://127.0.0.1:${port}/taikyoku.html?room=${rid}&league=${lid}`); try { await pg.waitForSelector('#vRoom:not([hidden]) .r-top', { state: 'attached', timeout: SELF ? 6000 : 10000 }); } /* 終えたリーグの結果は .r-top が空（高さ0）＝見えるかでなく在るかを待つ */ catch (e) { console.log((await pg.content()).slice(0, 2000)); throw e; } };
  const txt = (pg, s) => pg.evaluate((x) => { const e = document.querySelector(x); return e ? e.textContent : null; }, s);
  const has = async (pg, s) => !!(await pg.$(s));
  const ls = (pg, k) => pg.evaluate((x) => JSON.parse(localStorage.getItem(x) || 'null'), k);
  const writes = (dev) => LOG.filter((x) => x.dev === dev && x.fn === 'mj_write');
  const opsOf = (dev, name) => writes(dev).flatMap((w) => w.ops).filter((o) => o.op === name);
  const endW = (dev) => writes(dev).filter((w) => w.ops.some((o) => o.op === 'league_end'));
  const waitFor = async (fn, ms, step = 100) => { const t0 = Date.now(); for (;;) { if (await fn()) return Date.now() - t0; if (Date.now() - t0 > ms) return -1; await sleep(step); } };
  const kpk = (pg, k) => pg.click('#eKp [data-kp="' + k + '"]');
  const put = async (pg, i, v) => { await pg.locator('[data-c="' + i + '"]').click(); for (let j = 0; j < 9; j++) await kpk(pg, 'bs'); for (const ch of String(v)) await kpk(pg, ch === '-' ? 'neg' : ch); };
  const fill = async (pg, cells) => { await pg.waitForSelector('[data-c="0"]'); for (let i = 0; i < cells.length; i++) await put(pg, i, cells[i]); await kpk(pg, 'ok'); await pg.click('#eOk'); };
  const title = (pg) => txt(pg, '#title');
  const vtxt = (pg) => txt(pg, '#vRoom');
  const aizu = (pg, rid) => pg.evaluate((k) => window.__aizu(k), 'ch-' + rid);
  const shot = async (pg, name) => { if (SHOT && !SELF) await pg.screenshot({ path: path.join(SHOT, 'l7_' + name + (CHROMIUM ? '_chromium' : '') + '.png'), fullPage: true }); };
  const only = process.env.ONLY || '';
  const want = (k) => !only || only.split(',').includes(k);
  const S1 = U(1), T = (i) => U(100 + i);
  const D1 = '日1 の精算';
  const isResult = async (pg) => (await title(pg)) === D1 && (await has(pg, '#tAll')) && (await has(pg, '#sHome'));
  // 終えた直後は ok で先に結果の体を描き、ended_at はその後の読みで入る（lgEnded の元は読み1つ・v7.1）＝赤の箱・白い1行は読みが届いてから。CI の遅い読みで先に見て赤（47493658703）＝その印まで待つ
  const isResultBy = (pg, s) => async () => (await isResult(pg)) && (await has(pg, s));
  const rankN = (pg) => pg.evaluate(() => [...document.querySelectorAll('#tAll tr[data-m]')].map((tr) => tr.dataset.m + ':' + tr.querySelectorAll('td')[2].textContent));
  const busy6 = () => Array.from({ length: 6 }, () => ({ ok: false, err: 'busy' }));
  const OUTK = (uid, lid = LID) => 'mj-league-out:' + uid + ':' + lid;
  const stop = (NM, e) => { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); };
  // 1日目・卓1・4人・半荘1つ（全部入った）
  const base = (rid, more) => { mkRoom(rid); mkLeague(rid, { league_id: LID, rules: LR4 }); seed(rid, [day(S1), tb(T(1), S1, '卓1'), seats(T(1), M.slice(0, 4)), H(U(301), T(1), M.slice(0, 4), FULL), ...(more || [])]); };
  let NM = '';
  try {
    // E1 §1・§2(a)(b)・L7(1)(15)：リーグの日＝［対局を中断］の下に［リーグを終了］→中断は締めて結果に残る（終えない）→その結果の画面の［リーグを終了］で終える
    if (want('E1')) try { NM = 'E1';
      base('e1');
      const A = await device('E1', 'u1', seedOf('u1', 'e1'));
      await openL(A.pg, 'e1'); await A.pg.waitForSelector('#rLgEnd');
      ok('E1 頁の下＝［対局を中断］その下に［リーグを終了］', (await txt(A.pg, '#rEnd')) === '対局を中断' && (await txt(A.pg, '#rLgEnd')) === 'リーグを終了' && (await A.pg.evaluate(() => !!(document.querySelector('#rEnd').compareDocumentPosition(document.querySelector('#rLgEnd')) & 4))));
      await shot(A.pg, 'e1_room');
      await A.pg.click('#rEnd');
      await waitFor(() => opsOf('E1', 'settle_snap').length > 0, 8000); await A.pg.waitForSelector('#sCont');
      ok('E1 中断＝その日を締める（settle_snap 1）・league_end は送らない・結果に残る（続ける・ホーム）', opsOf('E1', 'settle_snap').length === 1 && endW('E1').length === 0 && (await has(A.pg, '#sHome')) && !lgRow('e1').ended_at);
      ok('E1 中断の後の結果の画面にも［リーグを終了］（§2(b)）', (await txt(A.pg, '#sLgEnd')) === 'リーグを終了');
      await A.pg.click('#sLgEnd'); await A.pg.waitForSelector('#sLgEndGo');
      ok('E1 確かめ＝字と［リーグを終える］（入っていない物なし）', ((await txt(A.pg, '#sLgEndAsk')) || '').startsWith('リーグを終えます。リーグの一覧から消え、点は入れられなくなります。順位と戦績は残ります。') && (await txt(A.pg, '#sLgEndGo')) === 'リーグを終える', await txt(A.pg, '#sLgEndAsk'));
      ok('E1 確かめの間は何も送らない', endW('E1').length === 0);
      await A.pg.click('#sLgEndGo');
      await waitFor(() => endW('E1').length > 0, 8000);
      await waitFor(() => isResult(A.pg), 8000);
      ok('E1 終えた＝倉庫に ended_at・結果の画面（日1 の精算・全体の順位・途中経過・ホーム）・続ける／終了の釦は無い', !!lgRow('e1').ended_at && (await isResult(A.pg)) && (await has(A.pg, '#sTochu')) && !(await has(A.pg, '#sCont')) && !(await has(A.pg, '#sLgEnd')) && !(await has(A.pg, '#rLgEnd')), await title(A.pg));
      await shot(A.pg, 'e1_result');
    } catch (e) { stop(NM, e); }

    // E1b L7(1b)(10)(17)：半荘の無い日（開いた時に作る空の日）でも［リーグを終了］・送るのは [league_end] だけ・「まだ半荘がありません」・開き直しても結果（日を作らない）
    if (want('E1b')) try { NM = 'E1b';
      mkRoom('e1b'); mkLeague('e1b', { league_id: LID, rules: LR4 });
      const A = await device('E1b', 'u1', seedOf('u1', 'e1b'));
      await openL(A.pg, 'e1b'); await waitFor(() => opsOf('E1b', 'session_add').length > 0, 8000); await A.pg.waitForSelector('#rLgEnd'); await sleep(300);
      ok('E1b 空の日（L が開いて作った）＝［対局を中断］は無く［リーグを終了］だけ', opsOf('E1b', 'session_add').length === 1 && !(await has(A.pg, '#rEnd')) && (await txt(A.pg, '#rLgEnd')) === 'リーグを終了');
      await A.pg.click('#rLgEnd'); await A.pg.waitForSelector('#rLgEndGo');
      ok('E1b 確かめ＝［リーグを終える］［やめる］・赤の箱なし', (await txt(A.pg, '#rLgEndGo')) === 'リーグを終える' && (await has(A.pg, '#rLgEndNo')) && !(await has(A.pg, '#rLgEndBox')));
      await A.pg.click('#rLgEndGo');
      await waitFor(() => endW('E1b').length > 0, 8000);
      const w = endW('E1b');
      ok('E1b 送り＝1組 [{op:league_end, league_id}] だけ・settle_snap なし', w.length === 1 && JSON.stringify(w[0].ops) === JSON.stringify([{ op: 'league_end', league_id: LID }]) && opsOf('E1b', 'settle_snap').length === 0, w.map((x) => x.ops));
      await waitFor(() => has(A.pg, '#sNoHan'), 8000);
      ok('E1b 結果＝「まだ半荘がありません」＋［ホームへ戻る］', (await txt(A.pg, '#sNoHan')) === 'まだ半荘がありません' && (await has(A.pg, '#sHome')) && !!lgRow('e1b').ended_at);
      await openL(A.pg, 'e1b'); await waitFor(() => has(A.pg, '#sNoHan'), 8000); await sleep(1000);
      ok('E1b 開き直し＝結果の画面のまま・日を作らない（session_add は前の1つだけ）', (await has(A.pg, '#sNoHan')) && opsOf('E1b', 'session_add').length === 1 && !(await has(A.pg, '#rAdd')));
    } catch (e) { stop(NM, e); }

    // E2 L7(2)(11)・v4.1：卓2 に点がまだの回＝確かめに行・入っていない物の箱・［戻って入れる］→n件のまま終える→結果は額を出さない→league.html から消える
    if (want('E2')) try { NM = 'E2';
      mkRoom('e2'); mkLeague('e2', { league_id: LID, rules: LR4 }); mkLeague('e2', { league_id: LID_ALT, name: '土曜リーグ', rules: LR4 });
      seed('e2', [day(S1), tb(T(1), S1, '卓1'), tb(T(2), S1, '卓2'), seats(T(1), M.slice(0, 4)), seats(T(2), M.slice(4, 8)),
        H(U(311), T(1), M.slice(0, 4), FULL), H(U(312), T(2), M.slice(4, 8), [40000, null, null, null])]);
      const A = await device('E2', 'u1', seedOf('u1', 'e2'));
      await openL(A.pg, 'e2'); await A.pg.waitForSelector('#rLgEnd');
      await A.pg.click('#rLgEnd'); await A.pg.waitForSelector('#rLgEndGo');
      const q = (await txt(A.pg, '#rLgEndAsk')) || '';
      ok('E2 確かめ＝「日1・卓2 は点がまだの回が 1 つあります（終えると入れられません）」・ほかの端末の字', q.includes('日1・卓2 は点がまだの回が 1 つあります（終えると入れられません）') && q.includes('ほかの端末でまだ送れていない点は、終えると入りません'), q);
      const lines = await A.pg.evaluate(() => [...document.querySelectorAll('#rLgEndAsk .r-lg-m')].map((e) => e.textContent));
      const box = (await txt(A.pg, '#rLgEndBox')) || '', n = Number((box.match(/入っていない物 (\d+)件のまま終えます/) || [])[1]);
      ok('E2 入っていない物＝日1・の行・赤の箱「n件のまま終えます。その日の額は出しません。終えた後は直せません」・［n件のまま終える］・今の日なので［戻って入れる］', n >= 1 && lines.length === n && lines.every((x) => x.startsWith('・日1・')) && box.includes('件のまま終えます。その日の額は出しません。終えた後は直せません') && (await txt(A.pg, '#rLgEndGo')) === n + '件のまま終える' && (await has(A.pg, '#rLgEndBack')), { lines, box });
      await shot(A.pg, 'e2_ask');
      await A.pg.click('#rLgEndNo'); await A.pg.waitForSelector('#rLgEnd'); await sleep(300);
      ok('E2［やめる］＝何も送らない', endW('E2').length === 0 && !(await has(A.pg, '#rLgEndAsk')));
      await A.pg.click('#rLgEnd'); await A.pg.waitForSelector('#rLgEndGo'); await A.pg.click('#rLgEndGo');
      await waitFor(() => endW('E2').length > 0, 8000);
      ok('E2 送り＝league_end の組1つだけ・settle_snap なし', endW('E2').length === 1 && endW('E2')[0].ops.length === 1 && opsOf('E2', 'settle_snap').length === 0 && !!lgRow('e2').ended_at);
      await waitFor(isResultBy(A.pg, '#sMiss'), 8000);
      const mi = (await txt(A.pg, '#sMiss')) || '';
      ok('E2 結果＝額を出さない（誰が誰に・1人ずつ無し）・赤「入っていない物 n件・額は出しません」・［入っていない物］へ飛ぶ釦は無い', (await isResult(A.pg)) && mi.startsWith('入っていない物 ' + n + '件・額は出しません') && !(await has(A.pg, '#vRoom .r-pay')) && !(await has(A.pg, '#vRoom .r-card')) && !(await has(A.pg, '#sGo')) && !(await has(A.pg, '#sCont')) && !(await has(A.pg, '#sClose')), mi);
      await shot(A.pg, 'e2_result');
      await A.pg.goto(`http://127.0.0.1:${port}/league.html`);
      await A.pg.waitForSelector('[data-lg="' + LID_ALT + '"]', { timeout: 10000 });
      ok('E2 league.html＝終えたリーグは一覧に無い・続いているリーグは在る', !(await has(A.pg, '[data-lg="' + LID + '"]')) && (await has(A.pg, '[data-lg="' + LID_ALT + '"]')));
    } catch (e) { stop(NM, e); }

    // E3 L7(3)：L でない人には［リーグを終了］を出さない（部屋の頁・精算の頁）
    if (want('E3')) try { NM = 'E3';
      base('e3');
      const B = await device('E3', 'u2', seedOf('u2', 'e3'));
      await openL(B.pg, 'e3'); await B.pg.waitForSelector('#rSeisan'); await sleep(300);
      ok('E3 L でない人の部屋の頁＝［リーグを終了］も［対局を中断］も無い', !(await has(B.pg, '#rLgEnd')) && !(await has(B.pg, '#rEnd')));
      await B.pg.click('#rSeisan'); await B.pg.waitForSelector('#vRoom .r-top'); await sleep(300);
      ok('E3 L でない人の精算の頁＝［リーグを終了］が無い', !(await has(B.pg, '#sLgEnd')));
    } catch (e) { stop(NM, e); }

    // E3a v4.1 L7(3)・stop2：前の日（中断）に合計違い・今の日は空＝M は「日1・…（前の日・ここからは直せません）」・［戻って入れる］なし・［n件のまま終える］で終える
    if (want('E3a')) try { NM = 'E3a';
      mkRoom('e3a'); mkLeague('e3a', { league_id: LID, rules: LR4 });
      seed('e3a', [day(S1), tb(T(1), S1, '卓1'), seats(T(1), M.slice(0, 4)), H(U(321), T(1), M.slice(0, 4), [40000, 30000, 20000, 5000]), snap(S1)]);
      const A = await device('E3a', 'u1', seedOf('u1', 'e3a'));
      await openL(A.pg, 'e3a'); await waitFor(() => opsOf('E3a', 'session_add').length > 0, 8000); await A.pg.waitForSelector('#rLgEnd');
      ok('E3a 中断の後に開く＝新しい日を作る（session_add）', opsOf('E3a', 'session_add').length === 1);
      await A.pg.click('#rLgEnd'); await A.pg.waitForSelector('#rLgEndGo');
      const lines = await A.pg.evaluate(() => [...document.querySelectorAll('#rLgEndAsk .r-lg-m')].map((e) => e.textContent));
      ok('E3a M＝日1 の行に「（前の日・ここからは直せません）」・［戻って入れる］なし・［n件のまま終える］', lines.length >= 1 && lines.every((x) => x.startsWith('・日1・') && x.endsWith('（前の日・ここからは直せません）')) && !(await has(A.pg, '#rLgEndBack')) && (await txt(A.pg, '#rLgEndGo')) === lines.length + '件のまま終える', lines);
      await A.pg.click('#rLgEndGo');
      await waitFor(() => endW('E3a').length > 0, 8000); await waitFor(isResultBy(A.pg, '#sMiss'), 8000);
      ok('E3a 終えた＝結果（日1 の精算・空の日2 ではない）・赤の n件', (await isResult(A.pg)) && (await has(A.pg, '#sMiss')) && !!lgRow('e3a').ended_at, { t: await title(A.pg), all: await has(A.pg, '#tAll'), home: await has(A.pg, '#sHome'), miss: await has(A.pg, '#sMiss'), end: !!lgRow('e3a').ended_at, v: ((await vtxt(A.pg)) || '').slice(0, 200) });
    } catch (e) { stop(NM, e); }

    // E3b v5 L7(3b)：全部読めていない（lgDone 偽）＝［リーグを終える］は押せない・帯と［もう一度］→読めたら押せる
    if (want('E3b')) try { NM = 'E3b';
      base('e3b');
      const A = await device('E3b', 'u1', seedOf('u1', 'e3b'));
      await openL(A.pg, 'e3b'); await A.pg.waitForSelector('#rLgEnd');
      await A.pg.click('#rLgEnd'); await A.pg.waitForSelector('#rLgEndGo');
      ok('E3b 読めている＝［リーグを終える］が押せる', !(await A.pg.$eval('#rLgEndGo', (b) => b.disabled)));
      ctl('E3b').forceRead = busy6(); await aizu(A.pg, 'e3b');
      const t = await waitFor(() => has(A.pg, '#rLgEndUnl'), 5000);
      ok('E3b 読めなかった＝帯「リーグの記録を全部読めていません」・［リーグを終える］は押せない', t >= 0 && ((await txt(A.pg, '#rLgEndUnl')) || '').includes('リーグの記録を全部読めていません') && (await A.pg.$eval('#rLgEndGo', (b) => b.disabled)));
      ctl('E3b').forceRead = [];
      await A.pg.click('#rLgEndAgain');
      const t2 = await waitFor(async () => !(await has(A.pg, '#rLgEndUnl')) && (await has(A.pg, '#rLgEndGo')) && !(await A.pg.$eval('#rLgEndGo', (b) => b.disabled)), 6000);
      ok('E3b［もう一度］で読めた＝押せる・何も送っていない', t2 >= 0 && endW('E3b').length === 0);
    } catch (e) { stop(NM, e); }

    // E4 §5・L7(4)(23)：終えたリーグの古い URL＝結果の画面・帯「このリーグは終わりました」・日を作らない（L の古い控え・控え無しの人とも）
    if (want('E4')) try { NM = 'E4';
      base('e4', [snap(S1)]);
      const R = DB.get('e4');
      const info = { league: lgOut(R, lgRow('e4'), 'u1'), days: clone(R.days), rid: 'e4' }; // 終える前の控え（ended_at なし・L）
      endDb('e4');
      const B = await device('E4b', 'u1', seedOf('u1', 'e4', { ['mj-league-info:u1:' + LID]: info }));
      const C = await device('E4c', 'u2', seedOf('u2', 'e4'));
      await openL(B.pg, 'e4'); await openL(C.pg, 'e4');
      await waitFor(() => isResult(B.pg), 8000); await waitFor(() => isResult(C.pg), 8000); await sleep(1500);
      for (const [nm, X] of [['L・古い控え', B], ['L でない・控え無し', C]]) {
        ok('E4 ' + nm + '＝結果の画面・帯「このリーグは終わりました」・入れる釦なし', (await isResult(X.pg)) && (await txt(X.pg, '#rLgEnded')) === 'このリーグは終わりました' && !(await has(X.pg, '#rAdd')) && !(await has(X.pg, '#rLgEnd')), await title(X.pg));
      }
      ok('E4 どちらも日を作らない（session_add なし・何も書かない）', writes('E4b').length === 0 && writes('E4c').length === 0, [writes('E4b').map((w) => w.ops), writes('E4c').map((w) => w.ops)]);
      ok('E4 中断の控えと今が違う＝白い1行「中断の後に変わりました。今の数が最後の精算です」', (await txt(C.pg, '#sAfterStop')) === '中断の後に変わりました。今の数が最後の精算です');
    } catch (e) { stop(NM, e); }

    // E6 v4.1 L7(6)(7)(16)(20)：中断の日に入っていない物1つ→他の端末が埋める→開き直す（空の日2）→終える＝日1 の額を全部・白い1行・控えの比べは出さない
    // LGFLASH v4：league_end の ok の後、ended_at を運ぶ読みが遅い（6秒）間も結果の画面は終えた形＝#sMiss（押せない）・#sGo 無し・入力の頁でない・途中経過の戻るは［結果］
    if (want('E3s')) try { NM = 'E3s';
      mkRoom('e3s'); mkLeague('e3s', { league_id: LID, rules: LR4 });
      seed('e3s', [day(S1), tb(T(1), S1, '卓1'), seats(T(1), M.slice(0, 4)), H(U(341), T(1), M.slice(0, 4), [40000, 30000, 20000, 5000]), snap(S1)]);
      const A = await device('E3s', 'u1', seedOf('u1', 'e3s'));
      await openL(A.pg, 'e3s'); await waitFor(() => opsOf('E3s', 'session_add').length > 0, 8000); await A.pg.waitForSelector('#rLgEnd');
      await A.pg.click('#rLgEnd'); await A.pg.waitForSelector('#rLgEndGo');
      ctl('E3s').slowRead = 6000; const t0 = Date.now();
      await A.pg.click('#rLgEndGo');
      await waitFor(() => endW('E3s').length > 0, 8000); await waitFor(() => isResult(A.pg), 3000);
      ok('E3s 読みの前＝結果の画面・赤の n件（押せない #sMiss）・［入っていない物］へ飛ぶ釦は無い・入力の頁でない', Date.now() - t0 < 5000 && (await isResult(A.pg)) && (await has(A.pg, '#sMiss')) && !(await has(A.pg, '#sGo')) && !(await has(A.pg, '#eKp')), { ms: Date.now() - t0, t: await title(A.pg), miss: await has(A.pg, '#sMiss'), go: await has(A.pg, '#sGo') });
      await A.pg.click('#sTochu'); await waitFor(async () => (await title(A.pg)) === '途中経過', 3000);
      ok('E3s 読みの前の途中経過＝戻りの字は「結果」', Date.now() - t0 < 5800 && ((await txt(A.pg, '#barBack')) || '').includes('結果'), [Date.now() - t0, await title(A.pg), await txt(A.pg, '#barBack')]);
      await A.pg.click('#barBack'); await waitFor(() => isResult(A.pg), 3000);
      ok('E3s 戻る＝結果の画面（部屋・入力でない）', (await isResult(A.pg)) && !(await has(A.pg, '#eKp')) && !(await has(A.pg, '#rLgEnd')), await title(A.pg));
      ctl('E3s').slowRead = 0;
      await waitFor(isResultBy(A.pg, '#sMiss'), 10000); await sleep(300);
      ok('E3s 読みの後も同じ＝#sMiss・#sGo 無し', (await isResult(A.pg)) && (await has(A.pg, '#sMiss')) && !(await has(A.pg, '#sGo')), await title(A.pg));
    } catch (e) { stop(NM, e); }

    if (want('E6')) try { NM = 'E6';
      base('e6', [H(U(331), T(1), M.slice(0, 4), [40000, 30000, 20000, null])]);
      const A = await device('E6', 'u1', seedOf('u1', 'e6'));
      await openL(A.pg, 'e6'); await A.pg.waitForSelector('#rEnd'); await A.pg.click('#rEnd');
      await A.pg.waitForSelector('#sClose2'); await A.pg.click('#sClose2');
      await waitFor(() => opsOf('E6', 'settle_snap').length > 0, 8000); await sleep(800);
      const sn = opsOf('E6', 'settle_snap')[0];
      ok('E6 1件のまま中断（settle_snap の missing 1）', !!sn && sn.missing.length === 1, sn && sn.missing);
      seedAs('e6', 'u2', [{ op: 'cell_set', hanchan_id: U(331), seat: 3, value: 10000, base_version: 0 }]);
      await openL(A.pg, 'e6'); await waitFor(() => opsOf('E6', 'session_add').length > 0, 8000); await A.pg.waitForSelector('#rLgEnd');
      await A.pg.click('#rLgEnd'); await A.pg.waitForSelector('#rLgEndGo');
      ok('E6 確かめ＝「日1 は中断の後に変わりました」・入っていない物なし＝［リーグを終える］', ((await txt(A.pg, '#rLgEndAsk')) || '').includes('日1 は中断の後に変わりました') && (await txt(A.pg, '#rLgEndGo')) === 'リーグを終える', await txt(A.pg, '#rLgEndAsk'));
      await A.pg.click('#rLgEndGo');
      await waitFor(() => endW('E6').length > 0, 8000); await waitFor(isResultBy(A.pg, '#sAfterStop'), 8000);
      const v = (await vtxt(A.pg)) || '';
      ok('E6 結果＝日1（空の日2 でない）・額を全部（1人ずつ）・白い1行', (await isResult(A.pg)) && (await has(A.pg, '#vRoom .r-card')) && !(await has(A.pg, '#sMiss')) && (await txt(A.pg, '#sAfterStop')) === '中断の後に変わりました。今の数が最後の精算です', { t: await title(A.pg), all: await has(A.pg, '#tAll'), home: await has(A.pg, '#sHome'), card: await has(A.pg, '#vRoom .r-card'), miss: await has(A.pg, '#sMiss'), after: await txt(A.pg, '#sAfterStop'), v: v.slice(0, 200) });
      ok('E6 控えの比べは出さない（終えた時→今・［終えた時のまま見る］・中断の赤い行・し直す釦）', !(await has(A.pg, '#sSnap')) && !v.includes('終えた時 → 今') && !v.includes('終えた後に変わりました') && !v.includes('件のまま・額は出しません') && !v.includes('し直す'), v.slice(0, 300));
      await shot(A.pg, 'e6_result');
      const C = await device('E6c', 'u2', seedOf('u2', 'e6'));
      await openL(C.pg, 'e6'); await waitFor(() => isResult(C.pg), 8000);
      ok('E6 L でない人が後から開く＝同じ結果の画面（日1 の額）', (await isResult(C.pg)) && (await has(C.pg, '#vRoom .r-card')) && writes('E6c').length === 0, await title(C.pg));
    } catch (e) { stop(NM, e); }

    // E6q §2・L7(6)：この端末に送れていない点が在る＝［リーグを終了］は押せない・字
    if (want('E6q')) try { NM = 'E6q';
      base('e6q');
      const q0 = [{ op_id: U(960), ops: [{ op: 'cell_set', hanchan_id: U(301), seat: 0, value: 50000, base_version: 1 }], held: { err: 'bad' } }];
      const A = await device('E6q', 'u1', seedOf('u1', 'e6q', { [OUTK('u1')]: q0 }));
      await openL(A.pg, 'e6q'); await A.pg.waitForSelector('#rLgEnd');
      ok('E6q 並びが在る＝［リーグを終了］は押せない・「この端末の点を送り終えてから押してください」', (await A.pg.$eval('#rLgEnd', (b) => b.disabled)) && (await txt(A.pg, '#rLgEndQ')) === 'この端末の点を送り終えてから押してください');
      await A.pg.$eval('#rLgEnd', (b) => b.click()); await sleep(400);
      ok('E6q 押しても確かめも送りも無い', !(await has(A.pg, '#rLgEndAsk')) && endW('E6q').length === 0);
    } catch (e) { stop(NM, e); }

    // E7 §2 答え・L7(7)：先に終わっていた＝ok→結果／消された＝bad league→読み直して「このリーグは消されました。」（「もう消えています」でない）／mj_role の字／返らない押し＝同じ op_id
    if (want('E7')) try { NM = 'E7';
      const ready = async (dev, rid) => { base(rid); const A = await device(dev, 'u1', seedOf('u1', rid)); await openL(A.pg, rid); await A.pg.waitForSelector('#rLgEnd'); await A.pg.click('#rLgEnd'); await A.pg.waitForSelector('#rLgEndGo'); return A; };
      const A = await ready('E7a', 'e7a');
      endDb('e7a'); const v0 = lgRow('e7a').version, e0 = lgRow('e7a').ended_at;
      await A.pg.click('#rLgEndGo'); await waitFor(() => endW('E7a').length > 0 && endW('E7a')[0].res, 8000);
      await waitFor(() => isResult(A.pg), 8000);
      ok('E7 他の端末が先に終えた＝ok（倉庫は変えない）→結果の画面・「もう消えています」を出さない', endW('E7a')[0].res.ok === true && lgRow('e7a').version === v0 && lgRow('e7a').ended_at === e0 && (await isResult(A.pg)) && !((await vtxt(A.pg)) || '').includes('もう消えています'), endW('E7a')[0].res);
      const B = await ready('E7b', 'e7b');
      voidDb('e7b');
      await B.pg.click('#rLgEndGo');
      const tb2 = await waitFor(() => has(B.pg, '#rLgGone'), 5000);
      ok('E7 消されていた＝bad league→読み直して帯「このリーグは消されました。」・結果の画面でない', tb2 >= 0 && endW('E7b')[0].res.err === 'bad' && ((await txt(B.pg, '#rLgGone')) || '').startsWith('このリーグは消されました。') && !((await vtxt(B.pg)) || '').includes('もう消えています') && !(await has(B.pg, '#tAll')));
      const C = await ready('E7c', 'e7c');
      ctl('E7c').forceWrite = [{ ok: false, err: 'mj_role', need: 'L' }];
      await C.pg.click('#rLgEndGo'); await waitFor(() => has(C.pg, '#rLgEndMsg'), 5000);
      ok('E7 mj_role＝「リーグを終えられるのは作った人だけです。」・押せるまま', (await txt(C.pg, '#rLgEndMsg')) === 'リーグを終えられるのは作った人だけです。' && !(await C.pg.$eval('#rLgEndGo', (b) => b.disabled)) && !lgRow('e7c').ended_at, await txt(C.pg, '#rLgEndMsg'));
      const D = await ready('E7d', 'e7d');
      ctl('E7d').lose = 1;
      await D.pg.click('#rLgEndGo'); await waitFor(() => has(D.pg, '#rLgEndMsg'), 5000);
      ok('E7 返しが届かない＝字・押せるまま（倉庫には入った）', (await has(D.pg, '#rLgEndMsg')) && !(await D.pg.$eval('#rLgEndGo', (b) => b.disabled)) && !!lgRow('e7d').ended_at);
      await D.pg.click('#rLgEndGo'); await waitFor(() => endW('E7d').length > 1, 8000); await waitFor(() => isResult(D.pg), 8000);
      const w = endW('E7d');
      ok('E7 もう1回押す＝同じ op_id で送り直す→結果の画面', w.length === 2 && w[0].op_id === w[1].op_id && (await isResult(D.pg)), w.map((x) => x.op_id));
    } catch (e) { stop(NM, e); }

    // E9 v6・L7(9)：［終えた時のまま見る］を見ている間に L が終えた＝読み直しで描ける（例外なし）・控えの表を出さない
    if (want('E9')) try { NM = 'E9';
      base('e9');
      // L でない人は中断の後に開くと「L を待っています」（日を作らない・D2 §3）＝中断の前から卓に居る人が読み直しで精算へ行く筋
      const V = await device('E9', 'u2', seedOf('u2', 'e9'));
      await openL(V.pg, 'e9'); await V.pg.waitForSelector('#rSeisan');
      const A = await device('E9a', 'u1', seedOf('u1', 'e9'));
      await openL(A.pg, 'e9'); await A.pg.waitForSelector('#rEnd'); await A.pg.click('#rEnd');
      await waitFor(() => opsOf('E9a', 'settle_snap').length > 0, 8000); await sleep(800);
      seed('e9', [H(U(341), T(1), M.slice(0, 4), [10000, 20000, 30000, 40000])]); await aizu(V.pg, 'e9'); await sleep(600);
      await V.pg.waitForSelector('#rSeisan'); await V.pg.click('#rSeisan');
      await V.pg.waitForSelector('#sSnap'); await V.pg.click('#sSnap'); await V.pg.waitForSelector('#sNow');
      ok('E9 終える前＝［終えた時のまま見る］を開いている', await has(V.pg, '#sNow'));
      endDb('e9'); await aizu(V.pg, 'e9');
      await waitFor(async () => !(await has(V.pg, '#sNow')), 6000); await sleep(400);
      const v = (await vtxt(V.pg)) || '';
      ok('E9 読み直し＝今の数で描く（例外なし・控えの表なし・［今の数に戻る］なし）', PERR.E9.length === 0 && !(await has(V.pg, '#sNow')) && !(await has(V.pg, '#sSnap')) && !v.includes('終えた時 → 今') && (await has(V.pg, '#vRoom .r-card')), { e: PERR.E9, v: v.slice(0, 200) });
    } catch (e) { stop(NM, e); }

    // E12 v7・L7(12)(18)：結果の画面で読めなくなった＝読みの帯と［もう一度］（「まだ半荘がありません」も額も出さない）→読めたら日1 の精算
    if (want('E12')) try { NM = 'E12';
      base('e12'); endDb('e12');
      const C = await device('E12', 'u2', seedOf('u2', 'e12'));
      await openL(C.pg, 'e12'); await waitFor(() => has(C.pg, '#vRoom .r-card'), 8000);
      ok('E12 終えたリーグを開く＝日1 の精算（額あり）', (await isResult(C.pg)) && (await has(C.pg, '#vRoom .r-card')));
      ctl('E12').forceRead = busy6(); await aizu(C.pg, 'e12');
      const t = await waitFor(() => has(C.pg, '#tUnloaded'), 5000);
      ok('E12 読めない＝帯「全部読めていません」・［もう一度］・「まだ半荘がありません」も額も無い・［ホームへ戻る］', t >= 0 && (await has(C.pg, '#tAgain')) && !(await has(C.pg, '#sNoHan')) && !(await has(C.pg, '#vRoom .r-card')) && (await has(C.pg, '#sHome')));
      ctl('E12').forceRead = [];
      await C.pg.click('#tAgain');
      const t2 = await waitFor(() => has(C.pg, '#vRoom .r-card'), 6000);
      ok('E12［もう一度］で読めた＝日1 の精算に戻る', t2 >= 0 && (await isResult(C.pg)));
    } catch (e) { stop(NM, e); }

    // E21 v9・L7(21)：結果→［途中経過］→‹ 結果 で結果の画面へ戻る（空の日の部屋の頁でない）
    if (want('E21')) try { NM = 'E21';
      base('e21'); endDb('e21');
      const C = await device('E21', 'u2', seedOf('u2', 'e21'));
      await openL(C.pg, 'e21'); await waitFor(() => isResult(C.pg), 8000);
      await C.pg.click('#sTochu');
      const t = await waitFor(async () => (await title(C.pg)) === '途中経過', 5000);
      ok('E21［途中経過］＝途中経過の頁（全体の順位・卓ごと）・戻りの字は「結果」', t >= 0 && (await has(C.pg, '#tAll')) && (await has(C.pg, '#tTables')) && ((await txt(C.pg, '#barBack')) || '').includes('結果'), [await title(C.pg), await txt(C.pg, '#barBack')]);
      await C.pg.click('#barBack');
      const t2 = await waitFor(() => isResult(C.pg), 5000);
      ok('E21 ‹ 結果＝結果の画面に戻る', t2 >= 0 && !(await has(C.pg, '#rAdd')));
    } catch (e) { stop(NM, e); }

    // E22 v10・L7(22)：部屋の頁に居る人＝L が終えた後の次の読みで結果の画面へ
    if (want('E22')) try { NM = 'E22';
      base('e22');
      const B = await device('E22', 'u2', seedOf('u2', 'e22'));
      await openL(B.pg, 'e22'); await B.pg.waitForSelector('#rAdd');
      endDb('e22'); await aizu(B.pg, 'e22');
      const t = await waitFor(() => isResult(B.pg), 6000);
      ok('E22 部屋の頁→結果の画面（入れる釦なし）', t >= 0 && !(await has(B.pg, '#rAdd')), await title(B.pg));
    } catch (e) { stop(NM, e); }

    // E24 L7(24)：戦績の［内容］（view=1）は終えたリーグでも見るだけの頁（日・全部の半荘の表）＝結果の画面へ移さない
    if (want('E24')) try { NM = 'E24';
      base('e24'); endDb('e24');
      const A = await device('E24', 'u1', seedOf('u1', 'e24'));
      await A.pg.goto(`http://127.0.0.1:${port}/taikyoku.html?room=e24&league=${LID}&view=1`); await A.pg.waitForSelector('#vRoom .r-top');
      const t = await waitFor(() => has(A.pg, '#vRoom .r-hyou'), 5000);
      ok('E24 見るだけ＝表が在る・結果の画面でない（全体の順位・ホームの釦なし）', t >= 0 && !(await has(A.pg, '#tAll')) && !(await has(A.pg, '#sHome')) && (await title(A.pg)) !== D1, await title(A.pg));
    } catch (e) { stop(NM, e); }

    // E28 v11 S1・L7(13)(19)(26)(28)(8)：先頭を送ったが返しが落ちた・その間に L が終えた・後ろに1組
    //   ＝帯1枚「最初の1件は…確かめられません」（額・順位なし）→同じ op_id の送り直しが ok＝入っていた→「1 件は入りませんでした」→捨てる→順位と額（1回だけ数える）・他のリーグの並びは残る
    if (want('E28')) try { NM = 'E28';
      base('e28');
      const alt = [{ op_id: U(970), ops: [{ op: 'cell_set', hanchan_id: U(971), seat: 0, value: 100, base_version: 0 }] }];
      const B = await device('E28', 'u2', seedOf('u2', 'e28', { [OUTK('u2', LID_ALT)]: alt }));
      await openL(B.pg, 'e28'); await B.pg.waitForSelector('#rAdd');
      ctl('E28').lose = 1; ctl('E28').afterLose = () => endDb('e28');
      await B.pg.click('#rAdd'); await fill(B.pg, FULL);
      await waitFor(() => DB.get('e28').st.hanchans.length === 2, 8000);
      ctl('E28').net = true;
      ok('E28 1組目は倉庫に入り・返しは落ち・リーグは終わった', DB.get('e28').st.hanchans.length === 2 && !!lgRow('e28').ended_at && (writes('E28').find((w) => w.ops.some((o) => o.op === 'hanchan_start')) || {}).lost === true);
      await B.pg.waitForSelector('#rAdd'); await B.pg.click('#rAdd'); await fill(B.pg, [10000, 20000, 30000, 40000]);
      await waitFor(async () => ((await ls(B.pg, OUTK('u2'))) || []).length === 2, 6000);
      await aizu(B.pg, 'e28');
      await waitFor(() => has(B.pg, '#rClosed'), 6000);
      const b1 = (await txt(B.pg, '#rClosed')) || '';
      const hl = await B.pg.evaluate(() => [...document.querySelectorAll('#rClosed .r-held-line')].map((e) => e.textContent));
      ok('E28 帯＝「この端末の点 2 件のうち、最初の1件は部屋に入ったか確かめられません」・1件目（確かめられません）2件目（入りませんでした）', b1.includes('この端末の点 2 件のうち、最初の1件は部屋に入ったか確かめられません') && hl.length === 2 && hl[0].endsWith('（入ったか確かめられません）') && hl[1].endsWith('（入りませんでした）') && hl[0].includes(NAMES[0]), { b1, hl });
      ok('E28 帯の間は帯だけ（題は「結果」・順位の塊（読めない帯も）・額・途中経過・日の精算の赤なし）・［ホームへ戻る］・［この端末の分を捨てる］', (await title(B.pg)) === '結果' && !(await has(B.pg, '#sClosedNo')) && !(await has(B.pg, '#tAll, #tAgain, #tUnloaded, #tRankBy, #sNoHan')) && !(await has(B.pg, '#vRoom .r-card')) && !(await has(B.pg, '#sTochu')) && (await has(B.pg, '#sHome')) && (await has(B.pg, '#rLgDrop')), { t: await title(B.pg), cn: await has(B.pg, '#sClosedNo'), all: await has(B.pg, '#tAll, #tAgain, #tUnloaded, #tRankBy, #sNoHan') });
      await shot(B.pg, 'e28_unknown');
      ctl('E28').net = false; await B.pg.evaluate(() => window.dispatchEvent(new Event('online')));
      const t = await waitFor(async () => ((await txt(B.pg, '#rClosed')) || '').includes('このリーグは終わったので、この端末の点 1 件は入りませんでした'), 20000, 200);
      const sent = writes('E28').filter((w) => w.ops.some((o) => o.op === 'hanchan_start'));
      ok('E28 同じ op_id の送り直しが ok＝入っていた→先頭を外す・残り「1 件は入りませんでした」・倉庫に2回入らない', t >= 0 && DB.get('e28').st.hanchans.length === 2 && sent.length >= 2 && sent.slice(1).some((w) => w.op_id === sent[0].op_id && w.res && w.res.ok === true), { t, ops: sent.map((w) => [w.op_id.slice(-4), w.res]) });
      await B.pg.click('#rLgDrop'); await B.pg.waitForSelector('#rLgDrop2');
      ok('E28 捨てる確かめ＝「この端末の点 1 件を捨てます。部屋には入りません」', (await txt(B.pg, '#rLgDropT')) === 'この端末の点 1 件を捨てます。部屋には入りません', await txt(B.pg, '#rLgDropT'));
      await B.pg.click('#rLgDrop2');
      const t2 = await waitFor(async () => (await has(B.pg, '#tAll')) && (await has(B.pg, '#vRoom .r-card')), 8000);
      const rn = await rankN(B.pg);
      ok('E28 捨てた後＝順位と日1 の額・入っていた半荘は1回だけ（4人とも 2半荘）', t2 >= 0 && !(await has(B.pg, '#rClosed')) && JSON.stringify(rn.filter((x) => M.slice(0, 4).some((m) => x.startsWith(m + ':'))).sort()) === JSON.stringify(M.slice(0, 4).map((m) => m + ':2').sort()), rn);
      ok('E28 このリーグの並びだけ空・他のリーグの並びは残る', JSON.stringify(await ls(B.pg, OUTK('u2'))) === '[]' && ((await ls(B.pg, OUTK('u2', LID_ALT))) || []).length === 1);
    } catch (e) { stop(NM, e); }

    // E31 v11 S1(c)・L7(31)：終えた後に送った（知らずに）＝倉庫の bad league→読み直し→帯「1 件は入りませんでした」（確かめられませんと言わない）
    if (want('E31')) try { NM = 'E31';
      base('e31');
      const B = await device('E31', 'u2', seedOf('u2', 'e31'));
      await openL(B.pg, 'e31'); await B.pg.waitForSelector('#rAdd');
      endDb('e31');
      await B.pg.click('#rAdd'); await fill(B.pg, FULL);
      const t = await waitFor(async () => ((await txt(B.pg, '#rClosed')) || '').includes('このリーグは終わったので、この端末の点 1 件は入りませんでした'), 8000);
      const w = writes('E31').find((x) => x.ops.some((o) => o.op === 'hanchan_start'));
      const b1 = (await txt(B.pg, '#rClosed')) || '';
      ok('E31 bad league の返し→帯「この端末の点 1 件は入りませんでした」・確かめられませんと言わない・点の行（卓1・山田）', t >= 0 && !!w && w.res.err === 'bad' && w.res.at === 'league' && !b1.includes('確かめられません') && b1.includes('卓1') && b1.includes(NAMES[0]), { b1, res: w && w.res });
      ok('E31 倉庫に入っていない', DB.get('e31').st.hanchans.length === 1);
    } catch (e) { stop(NM, e); }

    // E32 v11.1 S2・L7(25)(27)(32)：点の頁で打っている最中に L が終えた＝次の読みで結果の画面・「打ちかけの点は入りませんでした」・後の描き直しでも残る
    if (want('E32')) try { NM = 'E32';
      base('e32');
      const B = await device('E32', 'u2', seedOf('u2', 'e32'));
      await openL(B.pg, 'e32'); await B.pg.click('#rAdd'); await B.pg.waitForSelector('[data-c="0"]');
      await put(B.pg, 0, '40000'); await put(B.pg, 1, '30000');
      endDb('e32'); await aizu(B.pg, 'e32');
      const t = await waitFor(() => has(B.pg, '#rLost'), 6000);
      const l1 = (await txt(B.pg, '#rLost')) || '';
      ok('E32 点の頁→結果の画面・赤「打ちかけの点は入りませんでした：…山田 40,000…」', t >= 0 && (await isResult(B.pg)) && l1.startsWith('打ちかけの点は入りませんでした：') && l1.includes(NAMES[0] + ' 40') && writes('E32').length === 0, l1);
      await aizu(B.pg, 'e32'); await sleep(800);
      ok('E32 次の読み・描き直しでも行は残る', ((await txt(B.pg, '#rLost')) || '') === l1);
    } catch (e) { stop(NM, e); }

    // E33 v11.1 S2(A)(i)・L7(33)：前の回を開いただけ（変えていない）で終わった＝打ちかけの行を出さない
    if (want('E33')) try { NM = 'E33';
      base('e33');
      const B = await device('E33', 'u2', seedOf('u2', 'e33'));
      await openL(B.pg, 'e33'); await B.pg.waitForSelector('.r-no[data-h="' + U(301) + '"]');
      await B.pg.click('.r-no[data-h="' + U(301) + '"]'); await B.pg.waitForSelector('[data-c="0"]');
      endDb('e33'); await aizu(B.pg, 'e33');
      const t = await waitFor(() => isResult(B.pg), 6000); await sleep(300);
      ok('E33 変えていない直しの頁→結果の画面・打ちかけの行なし', t >= 0 && !(await has(B.pg, '#rLost')));
    } catch (e) { stop(NM, e); }
    // E34 §5（v5 stop2 の rGone 行）：部屋が消えた・入れなくなった時に並びが残る＝#rGone に［この端末の分を捨てる］→空になる
    if (want('E34')) try { NM = 'E34';
      base('e34');
      const q34 = [{ op_id: U(980), ops: [{ op: 'cell_set', hanchan_id: U(981), seat: 0, value: 100, base_version: 0 }] }];
      const B = await device('E34', 'u2', seedOf('u2', 'e34', { [OUTK('u2')]: q34 }));
      await openL(B.pg, 'e34'); // 入っている間に入れなくなった筋（役を消してから開くと部屋の前の読みで止まる＝rReadErr）
      delete DB.get('e34').roles.u2; await aizu(B.pg, 'e34');
      const t = await waitFor(() => has(B.pg, '#rGone #rLgDrop'), 8000);
      ok('E34 消えた部屋の帯に［この端末の分を捨てる］・id は1つだけ', t >= 0 && (await B.pg.evaluate(() => document.querySelectorAll('#rLgDrop').length)) === 1, await txt(B.pg, '#rGone'));
      await B.pg.click('#rLgDrop'); await B.pg.waitForSelector('#rLgDrop2');
      ok('E34 捨てる確かめ＝「この端末の点 1 件を捨てます。部屋には入りません」', (await txt(B.pg, '#rLgDropT')) === 'この端末の点 1 件を捨てます。部屋には入りません', await txt(B.pg, '#rLgDropT'));
      await B.pg.click('#rLgDrop2');
      const t2 = await waitFor(async () => JSON.stringify(await ls(B.pg, OUTK('u2'))) === '[]' && !(await has(B.pg, '#rLgDrop')), 6000);
      ok('E34 捨てた後＝並びが空・釦が消える', t2 >= 0);
    } catch (e) { stop(NM, e); }
    // E4h／E5h／E8h §5（v5 止め2・v5.1 止め4）・L7(4)(5)(8)：ホームの「送れていない点」の帯（lib/league-out.mjs を league.html と同じに使う）
    const INFK = (uid, lid = LID) => 'mj-league-info:' + uid + ':' + lid;
    const lgInf = (rid, o = {}) => ({ league: { league_id: LID, name: '金曜リーグ', ended_at: null, voided: false, ...o }, days: [], rid });
    const q1 = (n) => [{ op_id: U(n), ops: [{ op: 'cell_set', hanchan_id: U(n + 1), seat: 0, value: 100, base_version: 0 }] }];
    const openHome = async (pg) => { await pg.goto(`http://127.0.0.1:${port}/`); await pg.waitForSelector('#hLgOut .lg-out', { timeout: SELF ? 6000 : 10000 }); };
    if (want('E4h')) try { NM = 'E4h';
      base('e4h'); endDb('e4h');
      const B = await device('E4h', 'u2', seedOf('u2', 'e4h', { [OUTK('u2')]: q1(990), [INFK('u2')]: lgInf('e4h', { ended_at: '2026-12-05T00:00:00Z' }) }));
      await openHome(B.pg);
      const b1 = (await txt(B.pg, '#hLgOut .lg-out-t')) || '';
      const href = await B.pg.evaluate(() => { const a = document.querySelector('#hLgOut [data-lgopen]'); return a ? a.getAttribute('href') : null; });
      ok('E4h ホームに赤い帯「リーグ『金曜リーグ』に送れていない点が 1 件あります」・［開く］・［この端末の分を捨てる］', b1 === 'リーグ『金曜リーグ』に送れていない点が 1 件あります' && href === 'taikyoku.html?room=e4h&league=' + LID && (await has(B.pg, '#hLgOut [data-lgdrop]')), [b1, href]);
      await shot(B.pg, 'e4h_home');
      await B.pg.click('#hLgOut [data-lgopen]');
      const t = await waitFor(() => has(B.pg, '#rClosed #rLgDrop'), 8000);
      ok('E4h ［開く］→部屋の頁で帯（点の行）＋［この端末の分を捨てる］', t >= 0 && (await has(B.pg, '#rClosed .r-held-line')));
    } catch (e) { stop(NM, e); }
    if (want('E5h')) try { NM = 'E5h';
      base('e5h');
      const B = await device('E5h', 'u2', seedOf('u2', 'e5h', { [OUTK('u2')]: q1(992), [INFK('u2')]: { league: { league_id: LID, name: '金曜リーグ', voided: true }, days: [] }, [OUTK('u2', LID_ALT)]: q1(994) }));
      await openHome(B.pg);
      const n0 = await B.pg.evaluate(() => document.querySelectorAll('#hLgOut .lg-out').length);
      const mine = '#hLgOut [data-lgout="' + LID + '"]';
      ok('E5h 取り消したリーグ＝rid が無いので［開く］なし・［この端末の分を捨てる］あり／他のリーグの帯も出る', n0 === 2 && !(await has(B.pg, mine + ' [data-lgopen]')) && (await has(B.pg, mine + ' [data-lgdrop]')), n0);
      await B.pg.click(mine + ' [data-lgdrop]'); await B.pg.waitForSelector(mine + ' [data-lgdrop2]');
      ok('E5h 確かめ＝「この端末の点 1 件を捨てます。部屋には入りません」', (await txt(B.pg, mine + ' [data-lgaskt]')) === 'この端末の点 1 件を捨てます。部屋には入りません', await txt(B.pg, mine + ' [data-lgaskt]'));
      await B.pg.click(mine + ' [data-lgdrop2]');
      const t = await waitFor(async () => !(await has(B.pg, mine)), 4000);
      ok('E5h ［捨てる］＝そのリーグの帯と並びだけ消える・他のリーグの並びは残る', t >= 0 && (await ls(B.pg, OUTK('u2'))) === null && ((await ls(B.pg, OUTK('u2', LID_ALT))) || []).length === 1 && (await has(B.pg, '#hLgOut .lg-out')));
    } catch (e) { stop(NM, e); }
    if (want('E8h')) try { NM = 'E8h';
      base('e8h');
      const B = await device('E8h', 'u2', seedOf('u2', 'e8h', { [OUTK('u2')]: q1(996), [INFK('u2')]: lgInf('e8h') }));
      await openHome(B.pg);
      ok('E8h 続いているリーグで止まっていない並び＝［開く］だけ（捨てる釦なし）', (await has(B.pg, '#hLgOut [data-lgopen]')) && !(await has(B.pg, '#hLgOut [data-lgdrop]')));
    } catch (e) { stop(NM, e); }
  } catch (e) { fail++; bad.push('止まった: ' + String(e.message || e).split('\n').slice(0, 6).join(' | ')); }
  for (const c of ctxs) await c.close().catch(() => {});
  return { pass, fail, bad, hold };
}

const G = 'js/gamen-room.mjs', GC = 'js/gamen-core.mjs', GH = 'js/gamen-home.mjs', LO = 'lib/league-out.mjs';
const MUT = [
  { file: GH, from: '  paintOut(u.id); // LEAGUE-SHUURYOU §5', to: '', name: 'ホームに帯を出さない（E4h・E5h・E8h）', only: 'E4h,E5h,E8h' },
  { file: GH, from: '{ LgOut.drop(uid, b.dataset.lgdrop2, localStorage); outAsk = null;', to: '{ outAsk = null;', name: 'ホームの［捨てる］で並びを消さない（E5h）', only: 'E5h' },
  { file: LO, from: 'canDrop: over || !!head.held,', to: 'canDrop: true,', name: '続いているリーグにも［捨てる］（E8h）', only: 'E8h' },
  { file: LO, from: 'canOpen: !!rid,', to: 'canOpen: true,', name: 'rid が無くても［開く］（E5h）', only: 'E5h' },
  { file: G, from: ' + (outbox.length && !lgGone() ? lgDropHtml() : \'\') + ', to: ' + ', name: '消えた部屋の帯に捨てる釦が無い（E34）', only: 'E34' },
  { file: G, from: "ended = lgEnded() || R_;", to: "ended = lgEnded();", name: '読みの前の結果の画面を終えていない形で描く（E3s）', only: 'E3s' },
  { file: G, from: "if (lgEnded() || result) bar({ back: '結果'", to: "if (lgEnded()) bar({ back: '結果'", name: '読みの前の途中経過の戻るを対局にする（E3s）', only: 'E3s' },
  { file: G, from: '    if (R_) wireResult(); // L7 E21', to: '    // L7 E21', name: '満額の道で結果の釦を配線しない（E21）', only: 'E21' },
  { file: G, from: "if (LG && isL() && !shut() && !lgGone()) h += lgEndHtml('r');", to: '', name: '部屋の頁に［リーグを終了］を出さない（E1b）', only: 'E1b' },
  { file: G, from: "if (LG && isL() && !shut() && !lgGone()) h += lgEndHtml('r');", to: "if (LG && !shut() && !lgGone()) h += lgEndHtml('r');", name: 'L でない人にも［リーグを終了］（E3）', only: 'E3' },
  { file: G, from: "(lgEndSid(d.sid) && isL() && !shut() && !lgGone() ? lgEndHtml('s') : '')", to: "''", name: '中断の結果の画面に［リーグを終了］を出さない（E1）', only: 'E1' },
  { file: G, from: "if (page === 'seisan') { if (result) return renderSeisan(dOf(), 'result');", to: "if (page === 'seisan') { if (false) return renderSeisan(dOf(), 'result');", name: '結果の印を見ない（E1b）', only: 'E1b' },
  { file: G, from: "if (!M.length) return h + '<button class=\"btn btn-aka\" id=\"' + pre + 'LgEndGo\"'", to: "if (true) return h + '<button class=\"btn btn-aka\" id=\"' + pre + 'LgEndGo\"'", name: '入っていない物があっても箱なしで終える（E2）', only: 'E2' },
  { file: G, from: '(M.some((m) => m.sid === cur) ?', to: '(false ?', name: '今の日でも［戻って入れる］を出さない（E2）', only: 'E2' },
  { file: G, from: '(M.some((m) => m.sid === cur) ?', to: '(true ?', name: '前の日にも［戻って入れる］（E3a）', only: 'E3a' },
  { file: G, from: "if (nOpen) h += '<span>' + esc('日'", to: "if (false) h += '<span>' + esc('日'", name: '点がまだの回の行を出さない（E2）', only: 'E2' },
  { file: G, from: "pre + missingText(m, many, sid) + (sid !== cur ? '（前の日・ここからは直せません）' : '')", to: 'pre + missingText(m, many, sid)', name: '前の日の印を付けない（E3a）', only: 'E3a' },
  { file: G, from: "if (!lgDone) return h + '</div><div class=\"r-red\" id=\"' + pre + 'LgEndUnl\">", to: "if (false) return h + '</div><div class=\"r-red\" id=\"' + pre + 'LgEndUnl\">", name: '全部読めていなくても終えられる（E3b）', only: 'E3b' },
  { file: G, from: "if (outbox.length || st.needs_upload) return '<button class=\"btn btn-aka-line\" id=\"' + pre + 'LgEnd\" disabled>", to: "if (false) return '<button class=\"btn btn-aka-line\" id=\"' + pre + 'LgEnd\" disabled>", name: '並びが在っても［リーグを終了］を押せる（E6q）', only: 'E6q' },
  { file: G, from: 'p_op_id: q.op_id, p_ops:', to: 'p_op_id: uuid(), p_ops:', name: '送り直しで op_id を変える（E7）', only: 'E7' },
  { file: G, from: "if (d && d.ok === false && d.err === 'bad' && (d.at ? d.at : d.what) === 'league') { lgEndQ = null; since = null; render(); sync(); return; }", to: '', name: 'bad league で読み直さない（E7）', only: 'E7' },
  { file: GC, from: "if (e === 'mj_role') return 'リーグを終えられるのは作った人だけです。';", to: '', name: 'mj_role の字が無い（E7）', only: 'E7' },
  { file: G, from: 'if (ended && snap && snap.content && snap.content.sig !== sessionSig(st, d.sid)) h +=', to: 'if (false) h +=', name: '中断の後に変わった白い1行を出さない（E6・E4）', only: 'E6,E4' },
  { file: G, from: 'const last = ended || R_ ? null : snap;', to: 'const last = snap;', name: '終えたリーグでも中断の控えで描く（E6）', only: 'E6' },
  { file: G, from: '.filter((o) => !o.x.voided && hanOf(o.x.session_id).length > 0)', to: '.filter((o) => !o.x.voided)', name: '半荘の無い日も D にする（E6）', only: 'E6' },
  { file: G, from: 'const partial = lastMissing.length > 0 || s.missing.length > 0;', to: 'const partial = lastMissing.length > 0;', name: '入っていない物が在っても額を出す（E2）', only: 'E2' },
  { file: G, from: 'const goBtn = s.missing.length && ended ?', to: 'const goBtn = false ?', name: '終えたリーグでも［入っていない物］へ飛ぶ釦（E2）', only: 'E2' },
  { file: G, from: 'const shut = () => !!room.closed || VIEW || lgEnded();', to: 'const shut = () => !!room.closed || VIEW;', also: [{ file: G, from: "lgEnded() ? 'ended' : ", to: '' }], name: '終えたリーグでも日を作る（E4）', only: 'E4' },
  { file: G, from: "else if (lgEnded() && !closedHold()) h += '<div class=\"r-white\" id=\"rLgEnded\">", to: "else if (false) h += '<div class=\"r-white\" id=\"rLgEnded\">", name: '「このリーグは終わりました」を出さない（E4）', only: 'E4' },
  { file: G, from: 'if (ended) viewSnap = false;', to: '', name: '終えた後も控えを見るまま（E9）', only: 'E9' },
  { file: G, from: "(lgDone ? '<p class=\"setsumei\" id=\"sNoHan\">", to: "(true ? '<p class=\"setsumei\" id=\"sNoHan\">", name: '読めていない間も「まだ半荘がありません」（E12）', only: 'E12' },
  { file: G, from: 'const dOf = () => { if (!lgDone) return null;', to: 'const dOf = () => {', name: '読めていない間も D の額を出す（E12）', only: 'E12' },
  { file: G, from: "if (lgEnded() || result) bar({ back: '結果',", to: "if (false) bar({ back: '結果',", name: '途中経過の戻りが「結果」でない（E21）', only: 'E21' },
  { file: G, from: "if (!['seisan', 'tochu'].includes(page) || (closedHold() && page === 'tochu')) { page = 'seisan'; result = true;", to: "if (false) { page = 'seisan'; result = true;", name: '終えた時に結果の画面へ移さない（E22・E32）', only: 'E22,E32' },
  { file: G, from: 'if (!VIEW && lgEnded()) { // LEAGUE-SHUURYOU v11.1 S2', to: 'if (lgEnded()) { // LEAGUE-SHUURYOU v11.1 S2', name: '見るだけも結果の画面へ移す（E24）', only: 'E24' },
  { file: G, from: 'const headUnknown = () => lgEnded() && outbox.length > 0 && !!outbox[0].sent_at', to: 'const headUnknown = () => lgEnded() && outbox.length > 0 && false', name: '送った印を見ずに「入りませんでした」（E28）', only: 'E28' },
  { file: G, from: "&& !(outbox[0].held && outbox[0].held.at === 'league');", to: '&& true;', name: '倉庫の bad league の後も「確かめられません」（E31）', only: 'E31' },
  { file: G, from: 'if (closedHold() && !headUnknown()) { homeOff(); return; }', to: 'if (closedHold()) { homeOff(); return; }', name: '終えた後に先頭を送り直して確かめない（E28）', only: 'E28' },
  { file: G, from: 'const closedHold = () => (!!room.closed || lgEnded()) &&', to: 'const closedHold = () => (!!room.closed) &&', name: '終えたリーグで送れていない点が在っても額を出す（E28・E31）', only: 'E28,E31' },
  { file: G, from: "if (closedHold()) { bar({ back: 'ホーム', title: '結果' });", to: "if (false) { bar({ back: 'ホーム', title: '結果' });", name: '帯の間も結果の画面に順位を出す（E28）', only: 'E28' },
  { file: G, from: 'clearTimeout(retryTimer); outbox = []; keep(OUTR, outbox);', to: 'clearTimeout(retryTimer);', name: '［捨てる］で並びを空にしない（E28）', only: 'E28' },
  { file: G, from: 'if (!we && lgEnded()) render();', to: 'if (false) render();', name: '点の頁に居ると終えても描き直さない（E32）', only: 'E32' },
  { file: G, from: 'const g = grabDrafts(); if (g.length) lost = (lost || []).concat(g);', to: 'const g = grabDrafts();', name: '打ちかけを黙って捨てる（E32）', only: 'E32' },
  { file: G, from: 'if (x && Array.isArray(x.cells) && x.cells[i] !== null && x.cells[i] !== undefined && v === boxNum(Number(x.cells[i]))) return;', to: '', name: '変えていない直しも打ちかけの行にする（E33）', only: 'E33' },
];
(async () => {
  LIB = await import(pathToFileURL(path.join(ROOT, 'lib/room-state.mjs')).href);
  RL = await import(pathToFileURL(path.join(ROOT, 'lib/rules.mjs')).href);
  RULES = RL.rulesOk({ ...RL.defaultRules(4), rate: 100, chip_pt10: 20 }).rules;      // 部屋のルール
  LR4 = RL.rulesOk({ ...RL.defaultRules(4), rate: 50, chip_pt10: 20 }).rules;         // リーグの主（rate は部屋と違う 50）
  if (SHOT) fs.mkdirSync(SHOT, { recursive: true });
  await new Promise((s) => srv.listen(0, '127.0.0.1', s));
  const port = srv.address().port;
  const br = await (CHROMIUM ? pw.chromium : pw.webkit).launch();
  const nm = CHROMIUM ? 'Chromium' : 'WebKit';
  let code = 0;
  if (!SELF) {
    const r = await run(br, port);
    console.log(nm + ' ' + r.pass + '/' + (r.pass + r.fail));
    for (const b of r.bad) console.log('  ✗ ' + b);
    for (const h of r.hold) console.log('  保留: ' + h);
    code = r.fail ? 1 : 0;
  } else {
    let red = 0;
    for (const m of MUT) {
      mutate = m; process.env.ONLY = m.only || '';
      const r = await run(br, port);
      if (r.fail) red++;
      console.log((r.fail ? '赤 ' : '★緑（効いていない）') + m.name + '  ✗' + r.fail + (r.fail ? '  例: ' + r.bad[0].slice(0, 140) : ''));
    }
    mutate = null;
    console.log(nm + ' 壊し ' + red + '/' + MUT.length + ' 赤'); code = red === MUT.length ? 0 : 1;
  }
  await br.close(); srv.close(); process.exit(code);
})();
