// D2 リーグの対局（卓1・卓2…を何卓でも）＝画面の分（d2_sadame.md v1.1 §3・§4 の gamen_d2-e2e）の自己確認。
// node gamen_d2-e2e.cjs <作業木> [--self] [--chromium] [--shot=<dir>]
// 形は gamen_c4-e2e.cjs・gamen_d1-e2e.cjs の写し：本物の taikyoku.html・league.html に、ログインと sb()／rpc() だけ差し替えた gamen-core を噛ませる（倉庫へは行かない）。
// mj_read（'room'・'league'）・mj_write・mj_my_rooms は★この台の中の偽の倉庫★＝node 側で lib/room-state.mjs の applyOps を当て、
//   d2_sadame §1 の門（L だけの op＝mj_role need L・リーグの日の重なり＝dup what session・期間＝bad what date・alt＝bad what alt・rate＝リーグの主の値）を写した物。
//   ★今の lib は scope（§2）を持たない＝リーグの session_add は偽の倉庫で league_id を外して当て、日と卓のルールは台が後から付ける★。
// ★倉庫と lib が入ってから走らせる段★（今は「保留」と出して数えない）：
//   W1 本物の倉庫（mj_read 'league'・テスト版）で同じ段を回す＝tests/*.live.mjs の側（麻雀の席）／ここでは偽の倉庫だけ
//   W2 ［＋卓］で「もう一方の卓」（alt:true）を写しに当てて送る＝lib の table_add に alt が入ってから（KEYS_OF('table_add') に alt が在れば走る）
//   W3 L でない人の［＋卓］相当の op を写しで弾く（mj_role need L・held を作らない）＝lib の scope.isL が入ってから（applyOps が scope を見れば走る）
// 壊し（--self）は配る中身の字を1か所ずつ書き換える（作業木は触らない）・壊しごとに効く試しだけ回す（ONLY）。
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
export async function rpcRaw(fn, args) { return await sb().rpc(fn, args); } // 2b：部屋の mj_read・mj_write は rpcRaw を通る＝偽の sb へ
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
let LIB = null, RL = null, RULES = null, LR4 = null, LR3 = null, LR4Y = null;
const DB = new Map();   // rid → { kind, name, rules, closed, read_ver, channel_key, st, results, roles, owner, leagues: [], days: [] }
const LOG = [];
const CTL = {};         // dev → { forceWrite: [返し…], holdFirstLeagueAdd: ms }
const ctl = (dev) => (CTL[dev] = CTL[dev] || { forceWrite: [] });
const clone = (x) => JSON.parse(JSON.stringify(x));
const NOW = () => new Date().toISOString();
const sleep = (ms) => new Promise((s) => setTimeout(s, ms));
const canon = (v) => JSON.stringify(v ?? null);
const pad = (n) => String(n).padStart(2, '0');
const TODAY = (() => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); })();
const NAMES = ['山田', '鈴木', '佐藤', '高橋', '加藤', '中村', '渡辺', '松本'];
const M = NAMES.map((_, i) => 'm' + (i + 1));
const U = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0'); // 偽の倉庫の id（uuid の形）
const LID = U(900), LID_ALT = U(901), LID_TERM = U(902);

/* ── 偽の倉庫 ── */
const roleOf = (R, uid) => (uid === R.owner ? 'owner' : R.roles[uid] || null);
const lgOfSession = (R, sid) => { const s = R.st.sessions.find((x) => x.session_id === sid); return s && s.league_id ? R.leagues.find((l) => l.league_id === s.league_id) || null : null; };
const lgOfTable = (R, tid) => { const t = R.st.tables.find((x) => x.table_id === tid); return t ? lgOfSession(R, t.session_id) : null; };
const L_OPS = new Set(['session_add', 'session_edit', 'table_add', 'table_edit', 'table_seats', 'hanchan_seats', 'table_rules']); // WHO_LEAGUE 'L'（d2 §0・A35 §2-1 table_rules）
/* ops を1つずつ当てる（門→lib→台が日・卓のルールを付ける）。返し＝{ ok, st } か 返し */
function fakeApply(R, ops, uid) {
  let st = clone(R.st); st.rules = R.rules;
  const days = clone(R.days);
  for (const op0 of ops) {
    const op = clone(op0);
    let lg = null, alt = false, alt2 = false;
    if (op.op === 'session_add' && op.league_id) {
      lg = R.leagues.find((l) => l.league_id === op.league_id);
      if (!lg || lg.voided) return { ok: false, err: 'bad', what: 'league_id' };
      if (lg.l_uid !== uid) return { ok: false, err: 'mj_role', need: 'L' };
      const mine = st.sessions.filter((s) => s.league_id === lg.league_id && !s.voided);
      const last = mine[mine.length - 1];
      if (last && !(st.settles || []).some((x) => x.session_id === last.session_id)) return { ok: false, err: 'dup', what: 'session', session_id: last.session_id };
      // 5x §9：倉庫 session_add の期間の門は外した（列 date_from/date_to は読まない）
      if (op.rate !== undefined && op.rate !== (lg.rules.rate ?? null)) return { ok: false, err: 'bad', what: 'rate' };
      delete op.league_id;
    } else if (L_OPS.has(op.op)) {
      const sid = op.session_id || (st.tables.find((t) => t.table_id === op.table_id) || {}).session_id || (st.hanchans.find((h) => h.hanchan_id === op.hanchan_id) ? (st.tables.find((t) => t.table_id === st.hanchans.find((h) => h.hanchan_id === op.hanchan_id).table_id) || {}).session_id : null);
      const s = st.sessions.find((x) => x.session_id === sid);
      lg = s && s.league_id ? R.leagues.find((l) => l.league_id === s.league_id) : null;
      if (lg && lg.l_uid !== uid) return { ok: false, err: 'mj_role', need: 'L' };
      if (op.op === 'table_add' && op.alt !== undefined) {
        alt = op.alt === true;
        const d = days.find((x) => x.session_id === op.session_id);
        if (alt && !(lg && d && d.rules_alt)) return { ok: false, err: 'bad', what: 'alt' };
        delete op.alt;
      }
      if (op.op === 'table_add' && op.alt2 !== undefined) { // LGMIX：alt2＝その日の rules_alt2 の卓（倉庫と同じ門）
        alt2 = op.alt2 === true;
        const d = days.find((x) => x.session_id === op.session_id);
        if (alt2 && (alt || !(lg && d && d.rules_alt2))) return { ok: false, err: 'bad', what: 'alt2' };
        delete op.alt2;
      }
    }
    const r = LIB.applyOps(st, [op], { roomRules: R.rules, now: NOW(), direct: op.op === 'table_rules', role: roleOf(R, uid) || 'nyu' });
    if (!r.ok) return r.res;
    st = r.state; st.rules = R.rules;
    if (op0.op === 'session_add' && op0.league_id) {
      const s = st.sessions.find((x) => x.session_id === op.session_id);
      s.league_id = lg.league_id;
      days.push({ session_id: s.session_id, rules: clone(lg.rules), rules_alt: lg.rules_alt ? clone(lg.rules_alt) : null, rules_alt2: lg.rules_alt2 ? clone(lg.rules_alt2) : null });
    }
    if (op.op === 'table_add') {
      const t = st.tables.find((x) => x.table_id === op.table_id);
      const d = days.find((x) => x.session_id === op.session_id);
      if (d) t.rules = clone(alt2 ? d.rules_alt2 : alt ? d.rules_alt : d.rules); // 卓のルールは開催日の版（主か alt か alt2）
    }
  }
  return { ok: true, st, days };
}
function mkRoom(rid, { roles = {}, closed = false } = {}) {
  let st = LIB.emptyState(); st.rules = RULES;
  const r = LIB.applyOps(st, M.map((m, i) => ({ op: 'member_add', member_id: m, name: NAMES[i] })), { roomRules: RULES, now: NOW(), role: 'kan' });
  st = r.state;
  DB.set(rid, { kind: 'shared', name: '会' + rid, rules: RULES, closed, read_ver: 1, channel_key: 'ch-' + rid, st, results: new Map(), roles: { u1: 'kan', u2: 'nyu', ...roles }, owner: 'u1', leagues: [], days: [] });
}
function mkLeague(rid, o) {
  const R = DB.get(rid);
  const lg = { league_id: o.league_id, name: o.name || '金曜リーグ', date_from: o.date_from || null, date_to: o.date_to || null, rank_by: 'pt', min_games: 0, players_main: o.rules.players, rules: o.rules, rules_alt: o.rules_alt || null, rules_alt2: o.rules_alt2 || null, version: 1, l_uid: o.l_uid || 'u1', voided: false };
  R.leagues.push(lg); return lg;
}
/* 台の種＝L（u1）が書いた形で当てる（門を通す） */
function seed(rid, ops) { const R = DB.get(rid); const a = fakeApply(R, ops, R.leagues.length ? R.leagues[0].l_uid : 'u1'); if (!a.ok) throw new Error('台の種が弾かれた ' + JSON.stringify(a)); R.st = a.st; R.days = a.days; R.read_ver++; }
function seedAs(rid, uid, ops) { const R = DB.get(rid); const a = fakeApply(R, ops, uid); if (!a.ok) throw new Error('台の種が弾かれた ' + JSON.stringify(a)); R.st = a.st; R.days = a.days; R.read_ver++; }
const stOut = (st) => { const o = clone(st); delete o.rules; delete o.needs_upload; return o; };
function stPart(st, keep) { // keep(session)＝出す開催
  const o = stOut(st);
  const sids = new Set(o.sessions.filter(keep).map((s) => s.session_id));
  const tids = new Set(o.tables.filter((t) => sids.has(t.session_id)).map((t) => t.table_id));
  o.sessions = o.sessions.filter((s) => sids.has(s.session_id)); o.tables = o.tables.filter((t) => tids.has(t.table_id));
  o.hanchans = o.hanchans.filter((h) => tids.has(h.table_id)); o.extras = o.extras.filter((x) => tids.has(x.table_id)); o.settles = (o.settles || []).filter((x) => sids.has(x.session_id));
  return o;
}
const lgOut = (R, l, uid) => ({ league_id: l.league_id, name: l.name, date_from: l.date_from, date_to: l.date_to, rank_by: l.rank_by, min_games: l.min_games, players_main: l.players_main, rules: l.rules, rules_alt: l.rules_alt, rules_alt2: l.rules_alt2, version: l.version, voided: l.voided, l: l.l_uid === uid });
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
    return { ok: true, read_ver: R.read_ver, room, league: lgOut(R, l, uid), days: clone(days), st: (() => { const p = stPart(R.st, (s) => s.league_id === l.league_id); p.sessions = p.sessions.map((s) => { const c = { ...s }; delete c.league_id; return c; }); return p; })() }; // 本物（schema.sql の st.sessions）と同じ＝日に league_id を付けない
  }
  if (args.since === R.read_ver) return { ok: true, same: true, read_ver: R.read_ver };
  if (R.lim3 && args.v === 3) { // HISTVIEW T16：本物の 'room' v3 と同じく最後の3開催＋頼んだ開催だけ（loaded・absent）
    const nl = R.st.sessions.filter((s) => !s.league_id), ask = Array.isArray(args.sessions) ? args.sessions : [];
    const keep = new Set([...nl.slice(-3).map((s) => s.session_id), ...ask.filter((x) => nl.some((s) => s.session_id === x))]);
    const o = stPart(R.st, (s) => !s.league_id && keep.has(s.session_id)); o.loaded = [...keep]; o.absent = ask.filter((x) => !keep.has(x));
    return { ok: true, read_ver: R.read_ver, room, st: o, leagues: R.leagues.map((l) => lgOut(R, l, uid)) };
  }
  return { ok: true, read_ver: R.read_ver, room, st: stPart(R.st, (s) => !s.league_id), leagues: R.leagues.map((l) => lgOut(R, l, uid)) };
}
async function mjWrite(dev, uid, a) {
  const R = DB.get(a.p_room_id);
  if (!R || !roleOf(R, uid)) return { ok: false, err: 'gone' };
  const c = ctl(dev);
  if (c.forceWrite.length) return c.forceWrite.shift();
  if (R.results.has(a.p_op_id)) return R.results.get(a.p_op_id);
  if (R.closed) return { ok: false, err: 'bad', at: 'closed' };
  if (c.holdLeagueAdd && a.p_ops.some((o) => o.op === 'session_add' && o.league_id)) { const ms = c.holdLeagueAdd; c.holdLeagueAdd = 0; await sleep(ms); }
  const r = fakeApply(R, a.p_ops, uid);
  if (!r.ok) { R.results.set(a.p_op_id, r); return r; }
  R.st = r.st; R.days = r.days; R.read_ver++;
  const res = { ok: true, read_ver: R.read_ver }; R.results.set(a.p_op_id, res); return res;
}
function myRooms(uid) {
  return { ok: true, rooms: [...DB.entries()].filter(([, R]) => roleOf(R, uid)).map(([rid, R], i) => ({ room_id: rid, kind: R.kind, name: R.name, role: roleOf(R, uid), closed: R.closed, created_at: new Date(Date.UTC(2026, 0, 1) + i * 1000).toISOString(), last_write_at: null })) };
}
const srv = http.createServer(async (q, r) => {
  let u = decodeURIComponent(q.url.split('?')[0]);
  if (u === '/__rpc') {
    let body = ''; try { for await (const c of q) body += c; } catch (_) { return; } // 画面が閉じて問いが切れた（aborted・ECONNRESET）＝答えずに捨てる（握らないと試験の箱ごと落ちる・33c4f7f の a25r で1回）
    const { fn, args, dev, uid } = JSON.parse(body);
    const send = (o) => { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify({ data: o, error: null, status: 200 })); };
    if (fn === 'mj_read') { LOG.push({ dev, fn, what: args.p_what, args: clone(args.p_args || {}) }); send(mjRead(uid, args)); return; }
    if (fn === 'mj_write') { const e = { dev, fn, op_id: args.p_op_id, ops: clone(args.p_ops) }; LOG.push(e); e.res = await mjWrite(dev, uid, args); send(e.res); return; }
    if (fn === 'mj_my_rooms') { send(myRooms(uid)); return; }
    LOG.push({ dev, fn }); send({ ok: false, err: 'stub' }); return; // T12：覚え（mj_my_rules）を読んだかを数える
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
  if (mutate && mutate.file && f.replace(/\\/g, '/').endsWith(mutate.file)) { if (!b.includes(mutate.from)) { console.log('✗ 壊しの字が無い ' + mutate.from); process.exit(2); } b = b.replace(mutate.from, mutate.to); }
  r.writeHead(200, { 'content-type': MT[ext] || 'text/plain' }); r.end(b);
});

/* 台の種の形 */
const day = (sid, date = TODAY) => ({ op: 'session_add', session_id: sid, date, rate: LR4.rate, league_id: LID });
const tb = (tid, sid, label, alt) => ({ op: 'table_add', table_id: tid, session_id: sid, label, ...(alt === 'alt2' ? { alt2: true } : alt ? { alt: true } : {}) });
const seats = (tid, s) => ({ op: 'table_seats', table_id: tid, seats: s });
const H = (hid, tid, s, cells) => ({ op: 'hanchan_start', hanchan_id: hid, table_id: tid, seats: s, cells });

async function run(br, port) {
  let pass = 0, fail = 0; const bad = []; const hold = [];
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
    pg.on('pageerror', (e) => bad.push('頁の例外 ' + dev + ': ' + String(e.message || e).slice(0, 200)));
    pg.on('console', (m) => { if (m.type() === 'error') bad.push('頁の console ' + dev + ': ' + m.text().slice(0, 200)); });
    return { pg, ctx };
  };
  const ctlRoom = (rid, uid) => ({ room_id: rid, kind: 'shared', name: '会' + rid, role: uid === 'u1' ? 'kan' : 'nyu', owner: uid === 'u1', rules: RULES, channel_key: 'ch-' + rid, at: 1 });
  const seedOf = (uid, rid) => ({ ['mj-rooms:' + uid]: [ctlRoom(rid, uid)] });
  const openL = async (pg, rid, lid = LID) => { await pg.goto(`http://127.0.0.1:${port}/taikyoku.html?room=${rid}&league=${lid}`); try { await pg.waitForSelector('#vRoom .r-top', { timeout: SELF ? 6000 : 10000 }); } catch (e) { console.log((await pg.content()).slice(0, 2000)); throw e; } };
  const txt = (pg, s) => pg.evaluate((x) => { const e = document.querySelector(x); return e ? e.textContent : null; }, s);
  const has = async (pg, s) => !!(await pg.$(s));
  const ls = (pg, k) => pg.evaluate((x) => JSON.parse(localStorage.getItem(x) || 'null'), k);
  const writes = (dev) => LOG.filter((x) => x.dev === dev && x.fn === 'mj_write');
  const opsOf = (dev, name) => writes(dev).flatMap((w) => w.ops).filter((o) => o.op === name);
  const reads = (dev) => LOG.filter((x) => x.dev === dev && x.fn === 'mj_read').length;
  const waitFor = async (fn, ms, step = 100) => { const t0 = Date.now(); for (;;) { if (await fn()) return Date.now() - t0; if (Date.now() - t0 > ms) return -1; await sleep(step); } };
  const kpPut = async (pg, sel, v) => { const K = (k) => pg.click('.kp:not([hidden]) [data-kp="' + k + '"]'); await pg.click(sel); for (let j = 0; j < 8; j++) await K('bs'); for (const ch of String(v)) await K(ch === '-' || ch === '−' ? 'neg' : ch === '.' ? 'dot' : ch); };
  const kpk = (pg, k) => pg.click('#eKp [data-kp="' + k + '"]');
  const put = async (pg, i, v) => { await pg.locator('[data-c="' + i + '"]').click(); for (let j = 0; j < 9; j++) await kpk(pg, 'bs'); for (const ch of String(v)) await kpk(pg, ch === '-' ? 'neg' : ch); };
  const fill = async (pg, cells) => { await pg.waitForSelector('[data-c="0"]'); for (let i = 0; i < cells.length; i++) await put(pg, i, cells[i]); await kpk(pg, 'ok'); await pg.click('#eOk'); };
  const tabs = (pg) => pg.evaluate(() => [...document.querySelectorAll('#rTaku [data-tk]')].map((b) => ({ tid: b.dataset.tk, t: b.textContent, on: b.getAttribute('aria-pressed') === 'true' })));
  const onTab = async (pg) => ((await tabs(pg)).find((x) => x.on) || {}).tid || null;
  const tapTab = (pg, tid) => pg.$eval('#rTaku [data-tk="' + tid + '"]', (b) => b.click()); // 横へ流さずに押す（見える所へ送るのは頁の仕事）
  const tabVisible = (pg) => pg.evaluate(() => { const tk = document.querySelector('#rTaku'); const b = tk && tk.querySelector('[aria-pressed="true"]'); if (!b) return false; const a = tk.getBoundingClientRect(), c = b.getBoundingClientRect(); return c.left >= a.left - 1 && c.right <= a.right + 1; });
  const title = (pg) => txt(pg, '#title');
  const PM = (m, k = 'chip') => '#vRoom .r-pm[data-m="' + m + '"][data-k="' + k + '"][data-a="1"]';
  const aizu = (pg, rid) => pg.evaluate((k) => window.__aizu(k), 'ch-' + rid);
  const shot = async (pg, name) => { if (SHOT && !SELF) await pg.screenshot({ path: path.join(SHOT, 'd2_' + name + (CHROMIUM ? '_chromium' : '') + '.png'), fullPage: true }); };
  const only = process.env.ONLY || '';
  const want = (k) => !only || only.split(',').includes(k);
  const S1 = U(1), T = (i) => U(100 + i);
  let NM = '';
  const dbg = async (pg) => pg.evaluate(() => { const tk = document.querySelector('#rTaku'); const b = tk && tk.querySelector('[aria-pressed="true"]'); return tk && b ? { sl: tk.scrollLeft, cw: tk.clientWidth, sw: tk.scrollWidth, bl: b.getBoundingClientRect().left, br: b.getBoundingClientRect().right, tl: tk.getBoundingClientRect().left, tr: tk.getBoundingClientRect().right } : null; });
  try {
    // T1 卓 12 本で全部の［卓n］に届く・今の卓が見える所へ送る・高さは字に合わせる（14px→36）・［＋卓］で13本目（名は卓13・送る・見える所へ）
    if (want('T1')) try { NM = 'T1';
      mkRoom('r1'); mkLeague('r1', { league_id: LID, rules: LR4 });
      seed('r1', [day(S1), ...Array.from({ length: 12 }, (_, i) => tb(T(i + 1), S1, '卓' + (i + 1)))]);
      const A = await device('A1', 'u1', seedOf('u1', 'r1'));
      await openL(A.pg, 'r1'); await A.pg.waitForSelector('#rTaku [data-tk]');
      const tl = await tabs(A.pg);
      ok('T1 卓が12本並ぶ（卓1〜卓12）', tl.length === 12 && tl.every((x, i) => x.t === '卓' + (i + 1)), tl.map((x) => x.t));
      ok('T1 開いた時は卓1', tl[0] && tl[0].on);
      ok('T1 題は「日付 卓1」・‹ リーグの名前', (await title(A.pg)) === Number(TODAY.slice(5, 7)) + '/' + Number(TODAY.slice(8, 10)) + ' 卓1' && ((await txt(A.pg, '#barBack')) || '').includes('金曜リーグ'), [await title(A.pg), await txt(A.pg, '#barBack')]);
      const hs = await A.pg.evaluate(() => [...document.querySelectorAll('#rTaku .r-tk, #rTaku #rTkDel')].map((b) => Math.round(b.getBoundingClientRect().height)));
      ok('T1 卓のボタンは高さ36（14px 字・卓12＋今の卓の［…］＋［＋卓］＋［消す］＝14・TKDEL：［消す］は .btn-s になった＝#rTkDel で数える）', hs.length === 14 && hs.every((h) => h === 36), hs);
      let reach = 0;
      for (let i = 12; i >= 1; i--) { await tapTab(A.pg, T(i)); if ((await onTab(A.pg)) === T(i) && (await title(A.pg)).endsWith(' 卓' + i) && (await tabVisible(A.pg))) reach++; }
      ok('T1 12本の全部に届く（押すとその卓・題・見える所）', reach === 12, reach);
      await A.pg.click('#rTakuAdd');
      await waitFor(async () => (await tabs(A.pg)).length === 13, 5000);
      const t13 = (await tabs(A.pg))[12];
      ok('T1 ［＋卓］で卓13が足されて開く', t13 && t13.t === '卓13' && t13.on, await tabs(A.pg));
      await sleep(300);
      ok('T1 13本目が見える所へ送られる', await tabVisible(A.pg), await dbg(A.pg));
      await waitFor(() => opsOf('A1', 'table_add').length >= 1, 8000);
      const ta = opsOf('A1', 'table_add');
      ok('T1 送った table_add は卓13・その日・alt 無し', ta.length === 1 && ta[0].label === '卓13' && ta[0].session_id === S1 && ta[0].alt === undefined, ta);
      ok('T1 倉庫に13本', (await waitFor(() => DB.get('r1').st.tables.filter((t) => t.session_id === S1).length === 13, 5000)) >= 0);
      await shot(A.pg, 'taku13');
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }

    // T2 卓2で入力中に別の端末の合図（読み直し）→ 保存が卓2に入る・頁は卓2のまま
    if (want('T2')) try { NM = 'T2';
      mkRoom('r2'); mkLeague('r2', { league_id: LID, rules: LR4 });
      seed('r2', [day(S1), tb(T(1), S1, '卓1'), tb(T(2), S1, '卓2'), seats(T(1), M.slice(0, 4)), seats(T(2), M.slice(4, 8)), H(U(201), T(1), M.slice(0, 4), [40000, 30000, 20000, 10000])]);
      const A = await device('A2', 'u1', seedOf('u1', 'r2'));
      await openL(A.pg, 'r2'); await A.pg.waitForSelector('#rTaku [data-tk]');
      await tapTab(A.pg, T(2));
      await A.pg.click('#rAdd'); await A.pg.waitForSelector('[data-c="0"]');
      const r0 = reads('A2');
      seedAs('r2', 'u1', [H(U(202), T(1), M.slice(0, 4), [35000, 30000, 25000, 10000])]); // 別の端末が卓1に入れた
      await aizu(A.pg, 'r2');
      await waitFor(() => reads('A2') > r0, 5000); await sleep(400);
      await fill(A.pg, ['40000', '30000', '20000', '10000']);
      await A.pg.waitForSelector('#vRoom .r-top');
      await waitFor(() => opsOf('A2', 'hanchan_start').length >= 1, 8000);
      const hs = opsOf('A2', 'hanchan_start');
      ok('T2 保存は卓2へ（hanchan_start の table_id）', hs.length === 1 && hs[0].table_id === T(2), hs.map((h) => h.table_id));
      ok('T2 倉庫の卓2に1本', (await waitFor(() => DB.get('r2').st.hanchans.filter((h) => h.table_id === T(2)).length === 1, 5000)) >= 0);
      ok('T2 読み直しの後も頁は卓2のまま', (await onTab(A.pg)) === T(2), await tabs(A.pg));
      ok('T2 卓2が取り消されていないので帯は無い', !(await has(A.pg, '#rTakuNote')));
      await shot(A.pg, 'taku2');
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }

    // T3 チップ±の直後に卓を替えても前の卓に入る（まとめの鍵に卓）
    if (want('T3')) try { NM = 'T3';
      mkRoom('r3'); mkLeague('r3', { league_id: LID, rules: LR4 });
      seed('r3', [day(S1), tb(T(1), S1, '卓1'), tb(T(2), S1, '卓2'), seats(T(1), M.slice(0, 4)), seats(T(2), M.slice(4, 8))]);
      const A = await device('A3', 'u1', seedOf('u1', 'r3'));
      await openL(A.pg, 'r3'); await A.pg.waitForSelector(PM('m1'));
      await A.pg.click(PM('m1'));
      await tapTab(A.pg, T(2)); // 0.3秒のまとめより前に替える
      await A.pg.waitForSelector(PM('m5'));
      await A.pg.click(PM('m5'));
      await waitFor(() => opsOf('A3', 'extra_add').length >= 2, 8000);
      const xa = opsOf('A3', 'extra_add');
      ok('T3 卓1で押したチップは卓1へ', xa.some((o) => o.member_id === 'm1' && o.table_id === T(1)) && !xa.some((o) => o.member_id === 'm1' && o.table_id !== T(1)), xa);
      ok('T3 卓2で押したチップは卓2へ', xa.some((o) => o.member_id === 'm5' && o.table_id === T(2)), xa);
      await waitFor(() => DB.get('r3').st.extras.length >= 2, 5000);
      const ex = DB.get('r3').st.extras;
      ok('T3 倉庫にも卓ごとに入った（held 無し）', ex.some((e) => e.table_id === T(1) && e.member_id === 'm1' && e.value === 1) && ex.some((e) => e.table_id === T(2) && e.member_id === 'm5' && e.value === 1), ex);
      ok('T3 並びが空（止まっていない）', (await waitFor(async () => ((await ls(A.pg, 'mj-league-out:u1:' + LID)) || []).length === 0, 5000)) >= 0 && !(await has(A.pg, '#rHeld')));
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }

    // T4 L でない人の1回目（半荘0本の卓）＝table_seats を送らず hanchan_start の seats だけ・部屋に入る（held にならない）・L は今のまま table_seats を送る
    if (want('T4')) try { NM = 'T4';
      mkRoom('r4'); mkLeague('r4', { league_id: LID, rules: LR4 });
      seed('r4', [day(S1), tb(T(1), S1, '卓1'), tb(T(2), S1, '卓2')]);
      const B = await device('B4', 'u2', seedOf('u2', 'r4'));
      await openL(B.pg, 'r4'); await B.pg.waitForSelector('#rAdd');
      await B.pg.click('#rAdd'); await B.pg.waitForSelector('#pGo');
      for (const m of M.slice(0, 4)) await B.pg.click('#pBase [data-pick="' + m + '"]');
      await B.pg.click('#pGo');
      await fill(B.pg, ['40000', '30000', '20000', '10000']);
      await B.pg.waitForSelector('#vRoom .r-top');
      await waitFor(() => opsOf('B4', 'hanchan_start').length >= 1 && DB.get('r4').st.hanchans.length === 1, 8000);
      ok('T4 L でない人は table_seats を送らない', opsOf('B4', 'table_seats').length === 0, opsOf('B4', 'table_seats'));
      ok('T4 1回目の点が部屋に入る', DB.get('r4').st.hanchans.length === 1 && DB.get('r4').st.hanchans[0].table_id === T(1));
      ok('T4 held にならない（並びが空・止まった帯が無い）', ((await ls(B.pg, 'mj-league-out:u2:' + LID)) || []).length === 0 && !(await has(B.pg, '#rHeld')));
      // 名前の列から（L でない人は決めるだけにしない＝点を入れる所へ）
      await tapTab(B.pg, T(2));
      await B.pg.click('#vRoom [data-seats]'); await B.pg.waitForSelector('#pGo');
      ok('T4 L でない人の名前の列は「この4人で始める」', ((await txt(B.pg, '#pGo')) || '').includes('始める'), await txt(B.pg, '#pGo'));
      // L は今のまま（半荘0本の卓で table_seats）
      const A = await device('A4', 'u1', seedOf('u1', 'r4'));
      await openL(A.pg, 'r4'); await A.pg.waitForSelector('#rTaku [data-tk]');
      await tapTab(A.pg, T(2));
      await A.pg.click('#vRoom [data-seats]'); await A.pg.waitForSelector('#pGo');
      for (const m of M.slice(4, 8)) await A.pg.click('#pBase [data-pick="' + m + '"]');
      await A.pg.click('#pGo');
      await waitFor(() => opsOf('A4', 'table_seats').length >= 1, 8000);
      const ts = opsOf('A4', 'table_seats');
      ok('T4 L は半荘0本の卓で table_seats を送る（卓2）', ts.length === 1 && ts[0].table_id === T(2), ts);
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }

    // T5 2台で同じ日（dup の後に1つの日）＝L の2台が同時に開く
    if (want('T5')) try { NM = 'T5';
      mkRoom('r5'); mkLeague('r5', { league_id: LID, rules: LR4 });
      const A = await device('A5', 'u1', seedOf('u1', 'r5')), B = await device('B5', 'u1', seedOf('u1', 'r5'));
      ctl('A5').holdLeagueAdd = 1500; // A の session_add は倉庫で待たされる＝B が先に日を作り、A は dup
      const pa = openL(A.pg, 'r5');
      await sleep(300);
      await openL(B.pg, 'r5'); await pa;
      await waitFor(async () => (await onTab(A.pg)) && (await onTab(B.pg)), 10000);
      const ss = DB.get('r5').st.sessions.filter((s) => s.league_id === LID);
      ok('T5 倉庫のリーグの日は1つ', ss.length === 1, ss.length);
      const t1 = DB.get('r5').st.tables.filter((t) => ss[0] && t.session_id === ss[0].session_id);
      ok('T5 両方の端末が同じ日の卓1を開く', t1.length === 1 && (await onTab(A.pg)) === t1[0].table_id && (await onTab(B.pg)) === t1[0].table_id, [await onTab(A.pg), await onTab(B.pg), t1.map((t) => t.table_id)]);
      const sa = [...opsOf('A5', 'session_add'), ...opsOf('B5', 'session_add')];
      ok('T5 session_add は league_id とリーグの主の rate（50）', sa.length >= 1 && sa.every((o) => o.league_id === LID && o.rate === LR4.rate), sa);
      ok('T5 dup の字は出さない', !(await has(A.pg, '#rStartMsg')) && !(await has(B.pg, '#rStartMsg')), [await txt(A.pg, '#rStartMsg'), await txt(B.pg, '#rStartMsg')]);
      ok('T5 開いている日がある時は新しく作らない（もう一度開く）', await (async () => { const n0 = opsOf('B5', 'session_add').length; await openL(B.pg, 'r5'); await waitFor(async () => !!(await onTab(B.pg)), 5000); await sleep(500); return opsOf('B5', 'session_add').length === n0; })());
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }

    // T6 L でない人に［＋卓］が無い・L にはある／T6b L でない入で開いている日が無い＝待つ帯・作らない
    if (want('T6')) try { NM = 'T6';
      mkRoom('r6'); mkLeague('r6', { league_id: LID, rules: LR4 });
      const B = await device('B6', 'u2', seedOf('u2', 'r6'));
      await openL(B.pg, 'r6'); await sleep(800);
      ok('T6 L でない入・日が無い＝「L が対局を始めるのを待っています」', ((await txt(B.pg, '#rLWait')) || '') === 'L が対局を始めるのを待っています', await txt(B.pg, '#rLWait'));
      ok('T6 L でない入は日を作らない・［n回目の点を入れる］も出さない', opsOf('B6', 'session_add').length === 0 && !(await has(B.pg, '#rAdd')));
      await shot(B.pg, 'matsu');
      seed('r6', [day(S1), tb(T(1), S1, '卓1')]);
      await aizu(B.pg, 'r6');
      await B.pg.waitForSelector('#rTaku [data-tk]');
      ok('T6 L が始めたら L でない入も開く（待つ帯が消える）', !(await has(B.pg, '#rLWait')) && (await has(B.pg, '#rAdd')));
      ok('T6 L でない人に［＋卓］が無い', !(await has(B.pg, '#rTakuAdd')));
      const A = await device('A6', 'u1', seedOf('u1', 'r6'));
      await openL(A.pg, 'r6'); await A.pg.waitForSelector('#rTaku [data-tk]');
      ok('T6 L には［＋卓］がある', await has(A.pg, '#rTakuAdd'));
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }

    // T7 もう一方の卓の帯・卓の名に（3人）・LGMIX §4（12-08）rules_alt／rules_alt2 の在る日の［＋卓］は［4人の卓］［3人の卓］［4人3打ちの卓］から選ぶ・途中の人数替えも rules_alt2 から
    if (want('T7')) try { NM = 'T7';
      mkRoom('r7'); mkLeague('r7', { league_id: LID, rules: LR4, rules_alt: LR3, rules_alt2: LR4Y });
      seed('r7', [day(S1), tb(T(1), S1, '卓1'), tb(T(2), S1, '卓2'), tb(T(3), S1, '卓3', true)]);
      const A = await device('A7', 'u1', seedOf('u1', 'r7'));
      await openL(A.pg, 'r7'); await A.pg.waitForSelector('#rTaku [data-tk]');
      const tl = await tabs(A.pg);
      ok('T7 卓3 は「卓3（3人）」・卓1・卓2 は人数を付けない', tl.length === 3 && tl[2].t === '卓3（3人）' && tl[0].t === '卓1' && tl[1].t === '卓2', tl.map((x) => x.t));
      ok('T7 主の卓には帯が無い', !(await has(A.pg, '#rAltObi')));
      await tapTab(A.pg, T(3));
      ok('T7 もう一方の卓の帯「3人の卓（リーグのもう一方のルール）」', (await txt(A.pg, '#rAltObi')) === '3人の卓（リーグのもう一方のルール）', await txt(A.pg, '#rAltObi'));
      ok('T7 卓3 の名前の列は3つ', (await A.pg.$$('#vRoom .r-hyou thead [data-seats]')).length === 3);
      await shot(A.pg, 'alt');
      const chips = () => A.pg.evaluate(() => [...document.querySelectorAll('#rTakuPick button')].map((b) => b.id + ':' + b.textContent));
      await A.pg.click('#rTakuAdd'); await A.pg.waitForSelector('#rTakuPick');
      await sleep(300);
      ok('LGMIX T7［＋卓］で選び［4人の卓］［3人の卓］［4人3打ちの卓］が出る・まだ足さない', JSON.stringify(await chips()) === JSON.stringify(['rTakuMain:4人の卓', 'rTakuAlt:3人の卓', 'rTakuAlt2:4人3打ちの卓']) && opsOf('A7', 'table_add').length === 0, [await chips(), opsOf('A7', 'table_add')]);
      ok('LGMIX T7［＋卓］は開いている印 aria-expanded=true', (await A.pg.getAttribute('#rTakuAdd', 'aria-expanded')) === 'true');
      await shot(A.pg, 'lgmix-pick');
      await A.pg.click('#rTakuAlt2');
      await waitFor(() => opsOf('A7', 'table_add').length >= 1, 8000);
      let ta = opsOf('A7', 'table_add');
      ok('LGMIX T7［4人3打ちの卓］で table_add alt2:true（alt 無し・卓4）が1つ', ta.length === 1 && ta[0].alt2 === true && ta[0].alt === undefined && ta[0].label === '卓4', ta);
      await waitFor(() => DB.get('r7').st.tables.length === 4, 5000);
      const r4 = (DB.get('r7').st.tables.find((t) => t.table_id === ta[0].table_id) || { rules: {} }).rules;
      ok('LGMIX T7 倉庫の卓4は 4人3打ち（players 4・yon3・持ち点 35000）', r4.players === 4 && r4.yon3 === true && r4.start_pts === 35000, r4);
      ok('LGMIX T7 足した後は選びが閉じる', !(await has(A.pg, '#rTakuPick')));
      await waitFor(async () => (await tabs(A.pg)).length === 4, 5000);
      const t4 = (await tabs(A.pg))[3];
      ok('LGMIX T7 卓4 は「卓4（4人3打ち）」で開く（主と同じ4人でも組で見分ける）', t4 && t4.t === '卓4（4人3打ち）' && t4.on, await tabs(A.pg));
      ok('LGMIX T7 卓4 の帯「4人3打ちの卓（リーグのもう一方のルール）」', (await txt(A.pg, '#rAltObi')) === '4人3打ちの卓（リーグのもう一方のルール）', await txt(A.pg, '#rAltObi'));
      await A.pg.click('#rTakuAdd'); await A.pg.waitForSelector('#rTakuMain'); await A.pg.click('#rTakuMain');
      await waitFor(() => opsOf('A7', 'table_add').length >= 2, 8000);
      await A.pg.click('#rTakuAdd'); await A.pg.waitForSelector('#rTakuAlt'); await A.pg.click('#rTakuAlt');
      await waitFor(() => opsOf('A7', 'table_add').length >= 3, 8000);
      ta = opsOf('A7', 'table_add');
      ok('LGMIX T7［4人の卓］は alt も alt2 も無し（卓5）・［3人の卓］は alt:true（卓6）', ta[1].alt === undefined && ta[1].alt2 === undefined && ta[1].label === '卓5' && ta[2].alt === true && ta[2].alt2 === undefined && ta[2].label === '卓6', ta);
      await waitFor(() => DB.get('r7').st.tables.length === 6, 5000);
      const rr = (i) => (DB.get('r7').st.tables.find((t) => t.table_id === ta[i].table_id) || { rules: {} }).rules;
      ok('LGMIX T7 倉庫の卓5は 4人（yon3 無し）・卓6は 3人', rr(1).players === 4 && !rr(1).yon3 && rr(2).players === 3, [rr(1), rr(2)]);
      // 途中の人数替え（A35 §3-2）：主の卓1で［4人3打ち］を押すと始まりは rules_alt2（持ち点 35000）
      await A.pg.waitForFunction(() => document.querySelectorAll('#rTaku [data-tk]').length === 6, null, { timeout: 8000 }).catch(() => {}); // 卓4〜6 を足した知らせが画面に届いてから（届く前に開くと、後の描き直しでルールの欄が閉じる＝CI の WebKit で値 ""・57c7c11 CI 49261164414）
      await tapTab(A.pg, T(1));
      await A.pg.click('#barR'); await A.pg.waitForSelector('#rRules');
      await A.pg.click('#rRules [data-players=\'"4y"\']');
      await A.pg.click('#rRules [data-open="ps"]'); await A.pg.waitForSelector('#rStart');
      await A.pg.waitForFunction(() => ((document.getElementById('rStart') || {}).value || '') !== '', null, { timeout: 5000 }).catch(() => {}); // CI の WebKit で欄が出た直後に読むと値が "" の時がある（57c7c11 CI 49261164414）＝入るまで待つ（入らなければ下の ok が赤）
      const sp = await A.pg.evaluate(() => (document.getElementById('rStart') || {}).value || '');
      ok('LGMIX T7 リーグの日に途中で4人3打ちへ替えると持ち点はその日の rules_alt2（35,000）', sp.replace(/[^0-9]/g, '') === '35000', sp);
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }

    // T7b NINZUU-START（12-11 コンサル）：リーグの日の卓で途中に人数の組を替えても、点の頁も選ぶ頁も自分では開かない（卓の頁のまま）・点の頁は［点を入れる］を押した時だけ
    if (want('T7b')) try { NM = 'T7b';
      mkRoom('r7b'); mkLeague('r7b', { league_id: LID, rules: LR4, rules_alt: LR3, rules_alt2: LR4Y });
      seed('r7b', [day(S1), tb(T(1), S1, '卓1'), seats(T(1), M.slice(0, 4)), H(U(1701), T(1), M.slice(0, 4), [40000, 30000, 20000, 10000])]);
      const A = await device('A7b', 'u1', seedOf('u1', 'r7b'));
      await openL(A.pg, 'r7b'); await A.pg.waitForSelector('#rTaku [data-tk]');
      await A.pg.click('#barR'); await A.pg.waitForSelector('#rRules');
      await A.pg.click('#rRules [data-players=\'"4y"\']'); await A.pg.click('#rRuleGo');
      await waitFor(() => opsOf('A7b', 'table_rules').length >= 1, 8000);
      const tr = opsOf('A7b', 'table_rules')[0];
      ok('T7b table_rules は4人3打ち', !!tr && tr.rules.players === 4 && tr.rules.yon3 === true, tr);
      await A.pg.waitForSelector('#vRoom .r-top', { timeout: 8000 }); await sleep(600);
      ok('T7b 組を替えた後は卓の頁（点の頁も選ぶ頁も開かない・半荘を送らない）', (await A.pg.locator('[data-c]').count()) === 0 && !(await has(A.pg, '#pGo')) && opsOf('A7b', 'hanchan_start').length === 0);
      await A.pg.click('#rAdd'); await A.pg.waitForSelector('[data-c], #pGo', { timeout: 8000 });
      ok('T7b ［点を入れる］で初めて点の頁か選ぶ頁', (await A.pg.locator('[data-c]').count()) > 0 || (await has(A.pg, '#pGo')));
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }

    // T8 選んだ卓が取り消された／消えた時だけ1つ目へ・帯（止め2）
    if (want('T8')) try { NM = 'T8';
      mkRoom('r8'); mkLeague('r8', { league_id: LID, rules: LR4 });
      seed('r8', [day(S1), tb(T(1), S1, '卓1'), tb(T(2), S1, '卓2'), tb(T(3), S1, '卓3'), seats(T(1), M.slice(0, 4)), seats(T(2), M.slice(4, 8))]);
      const A = await device('A8', 'u1', seedOf('u1', 'r8'));
      await openL(A.pg, 'r8'); await A.pg.waitForSelector('#rTaku [data-tk]');
      await tapTab(A.pg, T(2));
      await A.pg.click('#rAdd'); await A.pg.waitForSelector('[data-c="0"]'); // 卓2で入力を開いたまま
      const r0 = reads('A8');
      seedAs('r8', 'u1', [{ op: 'table_edit', table_id: T(2), voided: true }]); // 別の端末が卓2を取り消した
      await aizu(A.pg, 'r8'); await waitFor(() => reads('A8') > r0, 5000); await sleep(400);
      await fill(A.pg, ['40000', '30000', '20000', '10000']);
      await sleep(600);
      ok('T8 入力を開いた卓2が取り消されても卓1へは入れない（取り違えない）', DB.get('r8').st.hanchans.filter((h) => h.table_id === T(1)).length === 0 && !opsOf('A8', 'hanchan_start').some((o) => o.table_id === T(1)), opsOf('A8', 'hanchan_start'));
      if (await has(A.pg, '#eOk')) await A.pg.click('#barBack');
      await A.pg.waitForSelector('#vRoom .r-top');
      ok('T8 取り消された卓2から1つ目（卓1）へ移る', (await onTab(A.pg)) === T(1), await tabs(A.pg));
      ok('T8 帯が出る', !!(await txt(A.pg, '#rTakuNote')), await txt(A.pg, '#rTakuNote'));
      ok('T8 取り消した卓2は並びから消える', !(await tabs(A.pg)).some((x) => x.tid === T(2)), await tabs(A.pg));
      await tapTab(A.pg, T(3));
      ok('T8 卓を選んだら帯は消える', !(await has(A.pg, '#rTakuNote')));
      const r1 = reads('A8');
      seedAs('r8', 'u1', [H(U(801), T(1), M.slice(0, 4), [40000, 30000, 20000, 10000])]);
      await aizu(A.pg, 'r8'); await waitFor(() => reads('A8') > r1, 5000); await sleep(400);
      ok('T8 取り消していない卓3は読み直しの後も残る（帯なし）', (await onTab(A.pg)) === T(3) && !(await has(A.pg, '#rTakuNote')), await tabs(A.pg));
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }

    // T9 L：5x 期間の門は外した＝期間の過ぎたリーグでも L は今日の日を作る（帯 term は出ない）・消したリーグは帯で作らない（5x §6）・倉庫の bad rate／mj_role need L の字（errText way 'league'）
    if (want('T9')) try { NM = 'T9';
      mkRoom('r9'); mkLeague('r9', { league_id: LID_TERM, rules: LR4, date_from: '2020-01-01', date_to: '2020-12-31' });
      const A = await device('A9', 'u1', seedOf('u1', 'r9'));
      await openL(A.pg, 'r9', LID_TERM);
      await waitFor(() => opsOf('A9', 'session_add').length >= 1, 8000);
      await A.pg.waitForSelector('#rTaku [data-tk]', { timeout: SELF ? 6000 : 10000 }).catch(() => {}); await sleep(400);
      const sa = opsOf('A9', 'session_add');
      ok('T9 期間の過ぎたリーグでも L は今日の日を作る（session_add 1つ・今日）', sa.length === 1 && sa[0].date === TODAY && sa[0].league_id === LID_TERM, sa);
      ok('T9 倉庫に日が1つ・卓が開く', DB.get('r9').st.sessions.filter((s) => !s.voided).length === 1 && (await tabs(A.pg)).length >= 1, [DB.get('r9').st.sessions.length, await tabs(A.pg)]);
      ok('T9 帯「期間の外」は出ない', !(await has(A.pg, '#rStartMsg')), await txt(A.pg, '#rStartMsg'));
      await shot(A.pg, 'kikan');
      mkRoom('r9g'); const lgG = mkLeague('r9g', { league_id: LID_ALT, rules: LR4 }); lgG.voided = true;
      const G9 = await device('A9g', 'u1', seedOf('u1', 'r9g'));
      await openL(G9.pg, 'r9g', LID_ALT); await waitFor(() => has(G9.pg, '#rLgGone'), 5000); await sleep(800);
      ok('T9 消したリーグ＝帯「このリーグは消されました。」', (await txt(G9.pg, '#rLgGone')) === 'このリーグは消されました。', await txt(G9.pg, '#rLgGone'));
      ok('T9 消したリーグは L でも session_add を送らない', opsOf('A9g', 'session_add').length === 0, opsOf('A9g', 'session_add'));
      await shot(G9.pg, 'kieta');
      mkRoom('r9b'); mkLeague('r9b', { league_id: LID, rules: LR4 });
      ctl('A9b').forceWrite.push({ ok: false, err: 'bad', what: 'rate' });
      const A2 = await device('A9b', 'u1', seedOf('u1', 'r9b'));
      await openL(A2.pg, 'r9b'); await waitFor(async () => (await has(A2.pg, '#rStartMsg')) && !/読み込み中/.test((await txt(A2.pg, '#rStartMsg')) || ''), 8000); // 先に「読み込み中です。」が出てから倉庫の字に替わる（遅い機械で読み込みの字を読んでいた）
      ok('T9 倉庫の bad rate の字', (await txt(A2.pg, '#rStartMsg')) === '保存できませんでした。もう一度押しても同じです。', await txt(A2.pg, '#rStartMsg'));
      const et = await A2.pg.evaluate(async () => { const m = await import('/js/gamen-core.mjs'); const f = (r) => m.errText(r, 'league'); return [f({ ok: false, err: 'bad', what: 'date' }), f({ ok: false, err: 'bad', what: 'alt' }), f({ ok: false, err: 'bad', what: 'rate' }), f({ ok: false, err: 'mj_role', need: 'L' }), f({ ok: false, err: 'dup', what: 'session', session_id: 'x' }), f({ ok: false, err: 'mj_role' })]; });
      ok('T9 errText way league の5つの字（dup は空）', JSON.stringify(et.slice(0, 5)) === JSON.stringify(['今日はこのリーグの期間の外です', 'この日はもう一方の卓を作れません', '保存できませんでした。もう一度押しても同じです。', '卓と日を足せるのはリーグの L だけです', '']), et);
      ok('T9 need の無い mj_role は D1 の字のまま', et[5] === 'この操作は部屋の持ち主だけです（リーグの設定はリーグを作った人だけ）。', et[5]);
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }

    // T10（LGFIX v4 F2：点の無いリーグは今の釦のまま）league.html の［このリーグで対局を始める］→ taikyoku.html?room=&league=（控えに部屋が無い端末でも開く）・終えた部屋には出さない
    if (want('T10')) try { NM = 'T10';
      DB.clear(); // 一覧は u1 の入っている部屋の全部＝前の段の部屋を出さない
      mkRoom('ra'); mkLeague('ra', { league_id: LID, rules: LR4 });
      mkRoom('rb', { closed: true }); mkLeague('rb', { league_id: LID_ALT, rules: LR4, name: '終わったリーグ' });
      seed('ra', [day(S1), tb(T(1), S1, '卓1')]);
      const A = await device('A10', 'u1', {});
      await A.pg.goto(`http://127.0.0.1:${port}/league.html`); await A.pg.waitForSelector('#vList .lg-room');
      const links = await A.pg.evaluate(() => [...document.querySelectorAll('[data-play]')].map((a) => ({ lid: a.dataset.play, href: a.getAttribute('href'), t: a.textContent })));
      ok('T10 終えていない部屋のリーグに［このリーグで対局を始める］', links.length === 1 && links[0].lid === LID && links[0].t === 'このリーグで対局を始める', links);
      ok('T10 行き先は taikyoku.html?room=<id>&league=<league_id>', links[0] && links[0].href === 'taikyoku.html?room=ra&league=' + LID, links[0]);
      const bh = await A.pg.evaluate(() => { const a = document.querySelector('[data-play]'); return a ? Math.round(a.getBoundingClientRect().height) : 0; });
      ok('T10 ボタンの高さ36（14px 字）', bh === 36, bh);
      await shot(A.pg, 'league_list');
      await A.pg.click('[data-play]');
      await A.pg.waitForSelector('#rTaku [data-tk]');
      ok('T10 押すとそのリーグの日の卓1が開く（控えに部屋が無くても）', (await onTab(A.pg)) === T(1) && (await title(A.pg)).endsWith(' 卓1'));
      ok('T10 読みは mj_read league（league_id）', LOG.some((x) => x.dev === 'A10' && x.fn === 'mj_read' && x.what === 'league' && x.args.league_id === LID));
      ok('T10 写しは mj-league:<uid>:<league_id>（部屋の写しと別）', !!(await ls(A.pg, 'mj-league:u1:' + LID)) && !(await ls(A.pg, 'mj-room:u1:ra')));
      ok('T10 控えの部屋の一覧に足さない', !((await ls(A.pg, 'mj-rooms:u1')) || []).some((r) => r.room_id === 'ra'));
      await A.pg.click('#barBack'); await A.pg.waitForSelector('#vList');
      ok('T10 ‹ リーグの名前 でリーグの頁へ戻る', A.pg.url().includes('/league.html?room=ra'), A.pg.url());
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }

    // T11 ふつうの部屋（リーグでない）＝卓の並びは出さない・部屋の st にリーグの日は出ない（読みは 'room'）
    if (want('T11')) try { NM = 'T11';
      mkRoom('rc'); mkLeague('rc', { league_id: LID, rules: LR4 });
      seed('rc', [{ op: 'session_add', session_id: U(2), date: TODAY, rate: 100 }, tb(T(9), U(2), '卓1'), seats(T(9), M.slice(0, 4)), day(S1), tb(T(1), S1, '卓1')]); // ふつうの開催（卓1）とリーグの日
      const A = await device('A11', 'u1', { ...seedOf('u1', 'rc'), ['mj-synced:u1:rc']: '1' });
      await A.pg.goto(`http://127.0.0.1:${port}/taikyoku.html?room=rc`); await A.pg.waitForSelector('#vRoom .r-top'); await sleep(600);
      ok('T11 ふつうの部屋はふつうの開催の卓を開く（窓が出る）', await has(A.pg, PM('m1')));
      ok('T11 ふつうの部屋に卓の並びが無い', !(await has(A.pg, '#rTaku')));
      ok('T11 ふつうの部屋の読みは room だけ', LOG.filter((x) => x.dev === 'A11' && x.fn === 'mj_read').every((x) => x.what === 'room'));
      ok('T11 ‹ ホーム・題は対局のまま', ((await txt(A.pg, '#barBack')) || '').includes('ホーム') && (await title(A.pg)) === '対局');
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }
    // T12（A35 §3-1／§3-2・3p）リーグの日の卓の［ルール］＝L だけ・締めていない日だけ・覚え（mj_my_rules）は読まない・変えると卓が区切られチップは前の卓に残る（鍵違い）
    if (want('T12')) try { NM = 'T12';
      const SN = U(12);
      mkRoom('r12'); mkLeague('r12', { league_id: LID, rules: LR4, l_uid: 'u2' }); // L は部屋では入（nyu）の u2＝役 kan でなくても L は変えられる
      seed('r12', [day(S1), tb(T(1), S1, '卓1'), seats(T(1), M.slice(0, 4)), H(U(1201), T(1), M.slice(0, 4), [40000, 30000, 20000, 10000]),
        { op: 'extra_add', table_id: T(1), member_id: 'm1', kind: 'chip', add: 2 }, { op: 'extra_add', table_id: T(1), member_id: 'm2', kind: 'chip', add: -2 }]);
      const A = await device('A12', 'u2', seedOf('u2', 'r12'));
      await openL(A.pg, 'r12'); await A.pg.waitForSelector('#rTaku [data-tk]');
      await A.pg.click('#barR'); await A.pg.waitForSelector('#rRules');
      ok('T12 L にはリーグの日の卓で［このルールにする］', (await txt(A.pg, '#rRuleGo')) === 'このルールにする');
      await sleep(300);
      ok('T12 リーグの日は覚え（mj_my_rules）を読まない', !LOG.some((x) => x.dev === 'A12' && x.fn === 'mj_my_rules'), LOG.filter((x) => x.dev === 'A12').map((x) => x.fn));
      await A.pg.click('#rRules [data-open="uma"]'); await A.pg.waitForSelector('[data-uma="0"]');
      for (const [i, v] of [[0, '30'], [1, '10'], [2, '−10'], [3, '−30']]) await kpPut(A.pg, '[data-uma="' + i + '"]', v);
      await kpPut(A.pg, '#rChip', '3.0');
      await A.pg.click('#rRuleGo');
      await waitFor(() => opsOf('A12', 'table_rules').length >= 1, 8000);
      const tr = opsOf('A12', 'table_rules');
      ok('T12 table_rules が1つ（卓1・ウマ 30-10・チップ 3.0・4人）', tr.length === 1 && tr[0].table_id === T(1) && JSON.stringify(tr[0].rules.uma) === '[30,10,-10,-30]' && tr[0].rules.chip_pt10 === 30 && tr[0].rules.players === 4, tr);
      await waitFor(() => writes('A12').some((x) => x.res && x.ops.some((o) => o.op === 'table_rules')), 5000);
      const w = writes('A12').find((x) => x.ops.some((o) => o.op === 'table_rules'));
      ok('T12 倉庫が通した', !!w && !!w.res && w.res.ok === true, w && w.res);
      const R12 = DB.get('r12'), t1 = R12.st.tables.find((t) => t.table_id === T(1)), nt = t1 && R12.st.tables.find((t) => t.table_id === t1.next_table_id);
      ok('T12 卓が区切られ続きの卓は新しいルール', !!nt && JSON.stringify(nt.rules.uma) === '[30,10,-10,-30]' && nt.rules.chip_pt10 === 30 && nt.session_id === S1, nt);
      const ch = (tid) => R12.st.extras.filter((x) => x.table_id === tid && x.kind === 'chip').map((x) => x.member_id + ':' + x.value).sort().join(',');
      ok('T12 チップは前の卓に残る（m1 +2・m2 −2）・続きの卓には無い', ch(T(1)) === 'm1:2,m2:-2' && !!nt && ch(nt.table_id) === '', [ch(T(1)), nt && ch(nt.table_id), R12.st.extras]);
      ok('T12 画面は区切った後の帯', (await waitFor(() => has(A.pg, '#rRuleNote'), 5000)) >= 0, await txt(A.pg, '#rRuleMsg'));
      ok('T12 間違いの字は出ない', !(await has(A.pg, '#rRuleMsg')), await txt(A.pg, '#rRuleMsg'));
      await shot(A.pg, 'lg_rule');
      // L でない人（部屋の持ち主 u1）＝読むだけ
      const B = await device('B12', 'u1', seedOf('u1', 'r12'));
      await openL(B.pg, 'r12'); await B.pg.click('#barR'); await B.pg.waitForSelector('#rRules');
      ok('T12 L でない人（部屋の持ち主でも）には［このルールにする］が無い', !(await has(B.pg, '#rRuleGo')));
      // 締めた日：開いている間に締められた→押すと倉庫が settled＝字
      mkRoom('r12s'); mkLeague('r12s', { league_id: LID, rules: LR4, l_uid: 'u2' });
      seed('r12s', [day(SN), tb(T(2), SN, '卓1'), seats(T(2), M.slice(0, 4))]);
      const C = await device('C12', 'u2', seedOf('u2', 'r12s'));
      await openL(C.pg, 'r12s'); await C.pg.click('#barR'); await C.pg.waitForSelector('#rRuleGo');
      seedAs('r12s', 'u2', [{ op: 'settle_snap', session_id: SN, rev: 1, content: { ten: {}, pay: [] }, used: {}, missing: [] }]);
      await C.pg.click('#rRules [data-open="uma"]'); await C.pg.waitForSelector('[data-uma="0"]');
      for (const [i, v] of [[0, '30'], [1, '10'], [2, '−10'], [3, '−30']]) await kpPut(C.pg, '[data-uma="' + i + '"]', v);
      await C.pg.click('#rRuleGo');
      await waitFor(async () => !!(await txt(C.pg, '#rRuleMsg')), 8000);
      ok('T12 締めた日は「この日は終わっています。ルールは変えられません」', (await txt(C.pg, '#rRuleMsg')) === 'この日は終わっています。ルールは変えられません', await txt(C.pg, '#rRuleMsg'));
      ok('T12 締めた日の卓は区切られない', !DB.get('r12s').st.tables.find((t) => t.table_id === T(2)).next_table_id);
      const D = await device('D12', 'u2', seedOf('u2', 'r12s'));
      await openL(D.pg, 'r12s'); await D.pg.waitForSelector('#rTaku [data-tk]');
      ok('T12 締めた日の後に L が開くと新しい日が作られ、締めた日の卓は開かない（締めた日のルールは画面から変えられない）', (await waitFor(() => DB.get('r12s').st.sessions.filter((x) => !x.voided).length === 2, 8000)) >= 0 && (await onTab(D.pg)) !== T(2), [DB.get('r12s').st.sessions.length, await onTab(D.pg)]);
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }

    // T13（3r）［＋卓］の名＝頭の卓の名に無い一番小さい卓n：卓1 をルール変更で区切り（続きの行は数えない）・卓3 を取り消し（取り消した頭の名は使わない）→ 卓4（前の「行の数+1」は卓5）
    if (want('T13')) try { NM = 'T13';
      mkRoom('r13'); mkLeague('r13', { league_id: LID, rules: LR4 });
      const R2 = RL.rulesOk({ ...LR4, chip_pt10: 30 }).rules;
      seed('r13', [day(S1), tb(T(1), S1, '卓1'), { op: 'table_rules', table_id: T(1), new_table_id: U(1301), rules: R2 }, tb(T(2), S1, '卓2'), tb(T(3), S1, '卓3'), { op: 'table_edit', table_id: T(3), voided: true }]);
      ok('T13 種＝その日の行は4本（卓1 の続きが1本・卓3 は取り消し）', DB.get('r13').st.tables.filter((t) => t.session_id === S1).length === 4 && DB.get('r13').st.tables.find((t) => t.table_id === T(3)).voided === true, DB.get('r13').st.tables.map((t) => [t.label, t.voided, t.next_table_id]));
      const A = await device('A13', 'u1', seedOf('u1', 'r13'));
      await openL(A.pg, 'r13'); await A.pg.waitForSelector('#rTaku [data-tk]');
      await A.pg.click('#rTakuAdd');
      await waitFor(() => opsOf('A13', 'table_add').length >= 1, 8000);
      const ta = opsOf('A13', 'table_add');
      ok('T13 ［＋卓］の table_add は卓4（続きの行・取り消した卓3 を飛ばさず数えない）', ta.length === 1 && ta[0].label === '卓4' && ta[0].session_id === S1, ta);
      await waitFor(async () => (await tabs(A.pg)).some((x) => x.t === '卓4' && x.on), 5000);
      ok('T13 足した卓4が開く', (await tabs(A.pg)).some((x) => x.t === '卓4' && x.on), await tabs(A.pg));
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }
    // T14（4j・総当たり2 N3-08）リーグの名前が長い（19字）＝‹戻る の字は題の左で … に切れ重ならない・題は全部・戻るの全部の名は title で読める
    if (want('T14')) try { NM = 'T14';
      const LONG = 'kz2g5N3リーグ-59139ながい';
      mkRoom('r14'); mkLeague('r14', { league_id: LID, rules: LR4, name: LONG });
      seed('r14', [day(S1), tb(T(1), S1, '卓1')]);
      const A = await device('A14', 'u1', seedOf('u1', 'r14'));
      await openL(A.pg, 'r14'); await A.pg.waitForSelector('#rTaku [data-tk]');
      await waitFor(async () => ((await txt(A.pg, '#barBack')) || '').includes(LONG), 5000);
      const g = await A.pg.evaluate(() => { const bk = document.getElementById('barBack'), t = document.getElementById('title'), s = bk.querySelector('.back-t') || bk; const a = s.getBoundingClientRect(), c = t.getBoundingClientRect(); return { br: a.right, tl: c.left, tr: c.right, vw: window.innerWidth, tt: t.textContent, tsw: t.scrollWidth, tcw: t.clientWidth, bt: bk.title }; });
      ok('T14 ‹戻る の字が題に重ならない（右端 < 題の左端）', g.br <= g.tl - 4, g);
      ok('T14 題は全部見える（切れていない）', g.tsw <= g.tcw + 1 && g.tl >= 0 && g.tr <= g.vw, g);
      ok('T14 戻るの全部の名は title で読める', g.bt === LONG, g);
      await shot(A.pg, 'nagai-league');
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }
    // T15（5v・5v_sadame_v2 §2〜§4）戦績の［内容］＝view=1 でリーグの対局を見るだけ：入れる釦なし・L が開いても日も卓も増えない・mj_write 0・
    //   写し（mj-league）と並び（mj-league-out）を端末に保存しない（S2）・止めた組の帯に釦なし（S1）・日が2つ＝#rDay で替わる・‹ 戦績
    if (want('T15')) try { NM = 'T15';
      const S15a = U(1510), S15b = U(1511);
      mkRoom('r15'); mkLeague('r15', { league_id: LID, rules: LR4 });
      seed('r15', [day(S15a, '2026-11-20'), tb(T(51), S15a, '卓1'), seats(T(51), M.slice(0, 4)), H(U(1501), T(51), M.slice(0, 4), [40000, 30000, 20000, 10000]),
        { op: 'settle_snap', session_id: S15a, rev: 1, content: { ten: {}, pay: [] }, used: {}, missing: [] },
        day(S15b), tb(T(52), S15b, '卓1'), tb(T(53), S15b, '卓2'), seats(T(52), M.slice(0, 4)), H(U(1502), T(52), M.slice(0, 4), [35000, 30000, 25000, 10000])]);
      const n0 = () => { const s = DB.get('r15').st; return s.sessions.length + '/' + s.tables.length + '/' + s.hanchans.length + '/' + s.extras.length; };
      const before = n0();
      const OUTK = 'mj-league-out:u1:' + LID, KEYK = 'mj-league:u1:' + LID;
      const held = [{ op_id: U(1599), ops: [{ op: 'extra_add', table_id: T(52), member_id: 'm1', kind: 'chip', n: 1 }], held: { err: 'stale' } }];
      const A = await device('A15', 'u1', { ...seedOf('u1', 'r15'), [OUTK]: held });
      await A.pg.goto(`http://127.0.0.1:${port}/taikyoku.html?room=r15&league=${LID}&view=1`);
      await A.pg.waitForSelector('#rTaku [data-tk]');
      await waitFor(() => reads('A15') >= 1, 5000); await sleep(800);
      ok('T15 開くと一番新しい日の卓1', (await onTab(A.pg)) === T(52), await tabs(A.pg));
      const none = [];
      for (const s of ['#rAdd', '#rTakuAdd', '#rEnd', '#rHistGo', '.r-pm', '#rTkMore', '#rTkDel']) if (await has(A.pg, s)) none.push(s);
      ok('T15 入れる釦が無い（点・±・＋卓・対局終了・変更履歴・卓の…）', none.length === 0, none);
      ok('T15 止めた組の帯は字だけ（釦なし・S1）', (await has(A.pg, '#rHeld')) && (await A.pg.evaluate(() => document.querySelectorAll('#rHeld button').length)) === 0, await txt(A.pg, '#rHeld'));
      ok('T15 ‹ 戦績', ((await txt(A.pg, '#barBack')) || '').includes('戦績'), await txt(A.pg, '#barBack'));
      const ops = await A.pg.evaluate(() => [...document.querySelectorAll('#rDay option')].map((o) => o.value));
      ok('T15 日を選ぶ＝2つ・新しい順', ops.length === 2 && ops[0] === S15b && ops[1] === S15a, ops);
      await A.pg.selectOption('#rDay', S15a);
      ok('T15 前の日を選ぶ＝その日の卓1', (await waitFor(async () => (await onTab(A.pg)) === T(51), 5000)) >= 0, await tabs(A.pg));
      await sleep(500);
      ok('T15 倉庫の日・卓・半荘・チップの数は前と同じ', n0() === before, [before, n0()]);
      ok('T15 mj_write は1本も飛ばない', writes('A15').length === 0, writes('A15').length);
      ok('T15 写しを端末に保存しない（S2）', (await ls(A.pg, KEYK)) === null, !!(await ls(A.pg, KEYK)));
      ok('T15 並びは開く前のまま（S2）', canon(await ls(A.pg, OUTK)) === canon(held), await ls(A.pg, OUTK));
      ok('T15 控えの部屋の一覧に足さない', !((await ls(A.pg, 'mj-rooms:u1')) || []).some((r) => r.room_id === 'r15' && r.league));
      await shot(A.pg, 'view');
      // 止めていない並びも送らない（S2・sendOutbox の頭）
      const B = await device('B15', 'u1', { ...seedOf('u1', 'r15'), [OUTK]: [{ op_id: U(1598), ops: [{ op: 'extra_add', table_id: T(52), member_id: 'm1', kind: 'chip', add: 1 }] }] });
      await B.pg.goto(`http://127.0.0.1:${port}/taikyoku.html?room=r15&league=${LID}&view=1`);
      await B.pg.waitForSelector('#rTaku [data-tk]');
      await waitFor(() => reads('B15') >= 1, 5000); await sleep(1500);
      ok('T15 止めていない並びも見るだけでは送らない', writes('B15').length === 0 && n0() === before, [writes('B15').length, n0()]);
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }
    // T16（HISTVIEW v2.1）戦績の［対局の履歴］の行から＝view=1&sid&tid&from=hist&sk：リーグでない部屋・solo・リーグを見るだけで開く
    //   控えに無い部屋（新しい端末）＝控え・写し・印（mj-synced）に何も残さない・mj_write 0・‹ 戦績＝/senseki.html?sk=・読み直し／［点数］から戻っても見るだけ・
    //   'room' v3 は最後の3開催だけ（偽の倉庫も同じ）＝開催4つの一番古い sid の点が出る・PCLOSE／PLEAVE が在ってもルールの頁に［終える］［出る］の窓なし・消えた部屋＝今の字
    if (want('T16')) try { NM = 'T16';
      const SS = [U(1601), U(1602), U(1603), U(1604)], TT = [T(61), T(62), T(63), T(64)];
      mkRoom('r16'); DB.get('r16').lim3 = true;
      const ops = [];
      SS.forEach((s, i) => { ops.push({ op: 'session_add', session_id: s, date: '2026-11-0' + (i + 1), rate: RULES.rate }, tb(TT[i], s, '卓1'), seats(TT[i], M.slice(0, 4)), H(U(1610 + i), TT[i], M.slice(0, 4), [41000 + i * 100, 30000, 20000, 9000 - i * 100])); });
      seed('r16', ops);
      const n0 = () => { const s = DB.get('r16').st; return s.sessions.length + '/' + s.tables.length + '/' + s.hanchans.length + '/' + s.extras.length; };
      const before = n0();
      const SK = 'm ';
      const url = (rid, sid, tid, lg) => `http://127.0.0.1:${port}/taikyoku.html?room=${rid}${lg ? '&league=' + lg : ''}&view=1&sid=${sid}&tid=${tid}&from=hist&sk=${encodeURIComponent(SK)}`;
      const A = await device('A16', 'u1', { ['mj-pending-close:u1:r16']: U(1699), ['mj-pending-leave:u1:r16']: '1' });
      await A.pg.goto(url('r16', SS[0], TT[0]));
      await A.pg.waitForSelector('#vRoom .r-top');
      await waitFor(async () => ((await txt(A.pg, '#vRoom')) || '').includes('41,000'), 6000); await sleep(600);
      const body = (await txt(A.pg, '#vRoom')) || '';
      ok('T16 リーグでない部屋の開催4つの一番古い sid＝その卓の点（41,000）が出る・新しい開催の点（41,300）は出ない', body.includes('41,000') && !body.includes('41,300'), body.slice(0, 300));
      ok('T16 読みは room で sid を頼む', LOG.some((x) => x.dev === 'A16' && x.fn === 'mj_read' && x.what === 'room' && Array.isArray(x.args.sessions) && x.args.sessions.includes(SS[0])), LOG.filter((x) => x.dev === 'A16').map((x) => x.args));
      const none = [];
      for (const s of ['#rAdd', '#rTakuAdd', '#rEnd', '#rHistGo', '.r-pm', '#rShareTop', '#rDay']) if (await has(A.pg, s)) none.push(s);
      ok('T16 入れる釦・共有・日を選ぶが無い', none.length === 0, none);
      ok('T16 ‹ 戦績', ((await txt(A.pg, '#barBack')) || '').includes('戦績'), await txt(A.pg, '#barBack'));
      const u0 = new URL(A.pg.url());
      ok('T16 URL に view・sid・tid・from・sk が残る（止め1）', u0.searchParams.get('view') === '1' && u0.searchParams.get('sid') === SS[0] && u0.searchParams.get('tid') === TT[0] && u0.searchParams.get('from') === 'hist' && u0.searchParams.get('sk') === SK, A.pg.url());
      await A.pg.click('#barR'); await sleep(400);
      ok('T16 PCLOSE・PLEAVE が在っても見るだけのルールの頁に［終える］［出る］の窓なし・［部屋名と URL］なし（止め4・任意4）', !(await has(A.pg, '#rCloseBox')) && !(await has(A.pg, '#rLeaveBox')) && !(await has(A.pg, '#rShare')), [await has(A.pg, '#rCloseBox'), await has(A.pg, '#rLeaveBox'), await has(A.pg, '#rShare')]);
      await A.pg.reload(); await A.pg.waitForSelector('#vRoom .r-top');
      await waitFor(async () => ((await txt(A.pg, '#vRoom')) || '').includes('41,000'), 6000); await sleep(400);
      ok('T16 読み直しても見るだけ・同じ卓', !(await has(A.pg, '#rAdd')) && ((await txt(A.pg, '#vRoom')) || '').includes('41,000'), (await txt(A.pg, '#vRoom') || '').slice(0, 200));
      await sleep(500);
      ok('T16 mj_write 0・倉庫の数は同じ', writes('A16').length === 0 && n0() === before, [writes('A16').length, n0()]);
      ok('T16 控え（mj-rooms）に足さない・写し（mj-room）と印（mj-synced）を書かない（§4）', !((await ls(A.pg, 'mj-rooms:u1')) || []).some((r) => r.room_id === 'r16') && (await ls(A.pg, 'mj-room:u1:r16')) === null && (await ls(A.pg, 'mj-synced:u1:r16')) === null, [await ls(A.pg, 'mj-rooms:u1'), !!(await ls(A.pg, 'mj-room:u1:r16')), await ls(A.pg, 'mj-synced:u1:r16')]);
      const ten = await A.pg.evaluate(() => { const a = document.getElementById('barTen'); return a && !a.hidden ? a.getAttribute('href') : null; });
      if (ten) {
        await A.pg.goto(`http://127.0.0.1:${port}` + ten); await A.pg.waitForSelector('#back');
        await A.pg.click('#back'); await A.pg.waitForSelector('#vRoom .r-top'); await sleep(600);
        ok('T16［点数］→‹＝見るだけの卓へ戻る', A.pg.url().includes('view=1') && A.pg.url().includes('from=hist') && !(await has(A.pg, '#rAdd')), A.pg.url());
      }
      await A.pg.click('#barBack'); await waitFor(async () => A.pg.url().includes('/senseki.html'), 5000);
      ok('T16 ‹＝/senseki.html?sk=その人（history.back でない）', new URL(A.pg.url()).pathname === '/senseki.html' && new URL(A.pg.url()).searchParams.get('sk') === SK, A.pg.url());
      // HOMEHIST-B §3：ホームの［対局履歴］から（rk=1&m=）＝‹ 対局履歴・同じ月へ戻る。読み直し・［点数］の後も残る／m の形が違う＝月を付けない
      const RKD = await device('RK16', 'u1', {});
      await RKD.pg.goto(url('r16', SS[0], TT[0]) + '&rk=1&m=2026-11'); await RKD.pg.waitForSelector('#vRoom .r-top'); await sleep(600);
      const bk = async () => ((await txt(RKD.pg, '#barBack')) || '').trim();
      const b1 = await bk(); await RKD.pg.reload(); await RKD.pg.waitForSelector('#vRoom .r-top'); await sleep(600);
      ok('T16 HOMEHIST-B ‹ 対局履歴・読み直しても rk と月が残る', b1.includes('対局履歴') && (await bk()).includes('対局履歴') && RKD.pg.url().includes('&rk=1&m=2026-11'), [b1, await bk(), RKD.pg.url()]);
      const tenB = await RKD.pg.evaluate(() => { const a = document.getElementById('barTen'); return a && !a.hidden ? a.getAttribute('href') : null; });
      if (tenB) { await RKD.pg.goto(`http://127.0.0.1:${port}` + tenB); await RKD.pg.waitForSelector('#back'); await RKD.pg.click('#back'); await RKD.pg.waitForSelector('#vRoom .r-top'); await sleep(600); }
      await RKD.pg.click('#barBack'); await waitFor(async () => RKD.pg.url().includes('/senseki.html'), 5000);
      ok('T16 HOMEHIST-B ‹（［点数］の後でも）＝同じ月の対局履歴', new URL(RKD.pg.url()).searchParams.get('rireki') === '1' && new URL(RKD.pg.url()).searchParams.get('m') === '2026-11', RKD.pg.url());
      await RKD.pg.goto(url('r16', SS[0], TT[0]) + '&rk=1&m=zz'); await RKD.pg.waitForSelector('#vRoom .r-top'); await sleep(600);
      await RKD.pg.click('#barBack'); await waitFor(async () => RKD.pg.url().includes('/senseki.html'), 5000);
      ok('T16 HOMEHIST-B 形の違う月は運ばない', new URL(RKD.pg.url()).searchParams.get('rireki') === '1' && new URL(RKD.pg.url()).searchParams.get('m') !== 'zz', RKD.pg.url());
      // solo の部屋（控えに無い）
      mkRoom('r16s'); DB.get('r16s').kind = 'solo';
      seed('r16s', [{ op: 'session_add', session_id: U(1621), date: '2026-11-05', rate: RULES.rate }, tb(T(66), U(1621), '卓1'), seats(T(66), M.slice(0, 4)), H(U(1622), T(66), M.slice(0, 4), [52000, 28000, 20000, 0])]);
      const B = await device('B16', 'u1', {});
      await B.pg.goto(url('r16s', U(1621), T(66)));
      await B.pg.waitForSelector('#vRoom .r-top');
      await waitFor(async () => ((await txt(B.pg, '#vRoom')) || '').includes('52,000'), 6000); await sleep(400);
      ok('T16 solo も見るだけで開く（点が出る・入れる釦なし・控えに足さない）', ((await txt(B.pg, '#vRoom')) || '').includes('52,000') && !(await has(B.pg, '#rAdd')) && !((await ls(B.pg, 'mj-rooms:u1')) || []).some((r) => r.room_id === 'r16s') && writes('B16').length === 0, [(await txt(B.pg, '#vRoom') || '').slice(0, 120), await ls(B.pg, 'mj-rooms:u1')]);
      // 消えた（入れない）部屋
      const C = await device('C16', 'u3', {});
      await C.pg.goto(url('r16', SS[0], TT[0]));
      await waitFor(async () => ((await txt(C.pg, '#rReadErr')) || '').length > 0, 6000);
      ok('T16 入れない部屋＝今の字・‹ 戦績', (await txt(C.pg, '#rReadErr')) === 'この部屋は消されているか、入れなくなりました。' && ((await txt(C.pg, '#barBack')) || '').includes('戦績'), [await txt(C.pg, '#rReadErr'), await txt(C.pg, '#barBack')]);
      // リーグ（from=hist）＝sid の日・tid の卓・日を選べる・‹ 戦績?sk
      const LS = [U(1631), U(1632)];
      mkRoom('r16l'); mkLeague('r16l', { league_id: LID, rules: LR4 });
      seed('r16l', [day(LS[0], '2026-11-20'), tb(T(71), LS[0], '卓1'), tb(T(72), LS[0], '卓2'), seats(T(72), M.slice(0, 4)), H(U(1633), T(72), M.slice(0, 4), [43000, 30000, 20000, 7000]), { op: 'settle_snap', session_id: LS[0], rev: 1, content: { ten: {}, pay: [] }, used: {}, missing: [] }, day(LS[1]), tb(T(73), LS[1], '卓1')]);
      const L = await device('L16', 'u1', {});
      await L.pg.goto(url('r16l', LS[0], T(72), LID));
      await L.pg.waitForSelector('#rTaku [data-tk]'); await sleep(600);
      ok('T16 リーグ＝sid の日の tid の卓（卓2）を開く・日を選べる', (await onTab(L.pg)) === T(72) && (await has(L.pg, '#rDay')), await tabs(L.pg));
      await L.pg.click('#barBack'); await waitFor(async () => L.pg.url().includes('/senseki.html'), 5000);
      ok('T16 リーグの ‹ も /senseki.html?sk=', new URL(L.pg.url()).pathname === '/senseki.html' && new URL(L.pg.url()).searchParams.get('sk') === SK, L.pg.url());
      // HISTMINE（司さん 12-14「つかさから入った対局の履歴ならおれの対局だけを見せるようにしろ」）：hs＝戦績の行で数えたその人の半荘＝その半荘だけ・座っていない卓の札も回戦の釦も日を選ぶも対局履歴の釦も出さない
      const MS = [U(1641), U(1642)];
      mkRoom('r16m'); mkLeague('r16m', { league_id: LID, rules: LR4 });
      seed('r16m', [day(MS[0], '2026-11-21'), tb(T(81), MS[0], '卓1'), tb(T(82), MS[0], '卓2'), seats(T(81), M.slice(0, 4)), seats(T(82), M.slice(4, 8)),
        H(U(1643), T(81), M.slice(0, 4), [44100, 30000, 20000, 5900]), H(U(1644), T(82), M.slice(4, 8), [46200, 30000, 20000, 3800]), H(U(1645), T(81), M.slice(1, 5), [44300, 30000, 20000, 5700]), { op: 'settle_snap', session_id: MS[0], rev: 1, content: { ten: {}, pay: [] }, used: {}, missing: [] }, day(MS[1]), tb(T(83), MS[1], '卓1')]);
      const urlM = (hs) => url('r16m', MS[0], T(81), LID) + (hs ? '&hs=' + encodeURIComponent(hs) : '');
      const P = await device('P16', 'u1', {});
      await P.pg.goto(urlM(U(1643)));
      await P.pg.waitForSelector('#rTaku [data-tk]'); await waitFor(async () => ((await txt(P.pg, '#vRoom')) || '').includes('44,100'), 6000); await sleep(600);
      const bodyM = (await txt(P.pg, '#vRoom')) || '';
      const ktM = await P.pg.evaluate(() => [...document.querySelectorAll('#vRoom .r-kt-pg')].map((b) => b.dataset.nm)); // TAKUSWIPE：回戦の表の卓（左右に動かす頁）
      ok('T16 HISTMINE hs＝その人の半荘だけ（44,100 は出る・座っていない半荘 44,300 と卓2 の 46,200 は出ない）', bodyM.includes('44,100') && !bodyM.includes('44,300') && !bodyM.includes('46,200'), bodyM.slice(0, 300));
      ok('T16 HISTMINE 座っていない卓（卓2）の札も回戦の表（左右の頁）も出さない', JSON.stringify((await tabs(P.pg)).map((x) => x.tid)) === JSON.stringify([T(81)]) && JSON.stringify(ktM) === JSON.stringify(['卓1']), [await tabs(P.pg), ktM]);
      ok('T16 HISTMINE 日を選ぶ・対局履歴の釦を出さない', !(await has(P.pg, '#rDay')) && !(await has(P.pg, '#rRireki')), [await has(P.pg, '#rDay'), await has(P.pg, '#rRireki')]);
      ok('T16 HISTMINE 表の列＝その半荘に座った4人・計＝その半荘の点', (await P.pg.$$eval('#vRoom .r-hyou thead th', (a) => a.length)) === 5, await P.pg.$$eval('#vRoom .r-hyou thead th', (a) => a.map((x) => x.textContent)));
      const madoM = await P.pg.$$eval('#vRoom .r-mado .r-w-name', (a) => a.length), bigM = (await P.pg.$$eval('#vRoom .r-mado .r-w-big', (a) => a.map((x) => x.textContent.replace(/[\s+]/g, '').replace(/−/g, '-')))).sort().join(' '); // この卓だけ・レート50（手計算・札の並びは最後の半荘に座った人が先＝並びは問わない）：m1 54.1＝2,705・m2 10.0+54.3＝3,215・m3 −20.0+10.0＝−500・m4 −44.1−20.0＝−3,205
      // HOMEHIST-A（12-26 司さん「消すなやそこに合計点がでるような作りやろが」）：札は出す・人はその半荘に座った4人だけ
      ok('T16 HOMEHIST-A リーグ：札が在る・座っていない人は出さない（4人）・✓合計0 と［精算を見る］は出さない・この卓だけの字と4人の額', madoM === 4 && bigM === ['2,705', '3,215', '-500', '-3,205'].sort().join(' ') && !(await has(P.pg, '#vRoom .r-check.ok')) && !(await has(P.pg, '#rSeisan')) && (await txt(P.pg, '#rMineLg')) === 'この卓だけの合計です' && (await has(P.pg, '#rMineBu')), [madoM, bigM, await txt(P.pg, '#rMineLg'), await has(P.pg, '#rMineBu')]);
      await P.pg.reload(); await P.pg.waitForSelector('#rTaku [data-tk]'); await waitFor(async () => ((await txt(P.pg, '#vRoom')) || '').includes('44,100'), 6000); await sleep(400);
      ok('T16 HISTMINE 読み直しても hs が URL に残り同じ中身', new URL(P.pg.url()).searchParams.get('hs') === U(1643) && !((await txt(P.pg, '#vRoom')) || '').includes('44,300'), P.pg.url());
      const Q = await device('Q16', 'u1', {});
      await Q.pg.goto(urlM(''));
      await Q.pg.waitForSelector('#rTaku [data-tk]'); await waitFor(async () => ((await txt(Q.pg, '#vRoom')) || '').includes('44,300'), 6000); await sleep(400);
      ok('T16 HISTMINE hs が無い（古い URL）＝今まで通り卓の全部・卓2 の札・日を選ぶが在る', ((await txt(Q.pg, '#vRoom')) || '').includes('44,100') && (await tabs(Q.pg)).length === 2 && (await has(Q.pg, '#rDay')) && (await has(Q.pg, '#vRoom .r-mado')), [await tabs(Q.pg), await has(Q.pg, '#rDay')]);
      const R = await device('R16', 'u1', {});
      await R.pg.goto(`http://127.0.0.1:${port}/taikyoku.html?room=r16m&league=${LID}&view=1&sid=${MS[0]}&tid=${T(81)}&hs=${U(1643)}`);
      await R.pg.waitForSelector('#rTaku [data-tk]'); await waitFor(async () => ((await txt(R.pg, '#vRoom')) || '').includes('44,300'), 6000); await sleep(400);
      ok('T16 HISTMINE from=hist でない（リーグの内容）は hs を見ない＝卓の全部', ((await txt(R.pg, '#vRoom')) || '').includes('44,100') && (await tabs(R.pg)).length === 2, await tabs(R.pg));
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }
    // T18 HOMEHIST-A（homehist_a_sadame §4）：戦績・対局履歴から開いた対局の札＝合計・ポイント・祝儀など。期待値は手計算（45,000＝15+20+20＝+55.0・35,000＝+45.0・1pt=100）
    if (want('T18')) try { NM = 'T18';
      const RA = RL.rulesOk({ ...RULES, rate: 100, chip_pt10: null, shugi_pt10: 50 }).rules;
      const c1 = [45000, 30000, 15000, 10000], c2 = [35000, 30000, 20000, 15000], P4 = M.slice(0, 4);
      const ex = (tid, a, b) => [[0, a], [1, b]].map(([i, x]) => ({ op: 'extra_set', table_id: tid, member_id: M[i], kind: 'shugi', value: x, base_version: 0 }));
      const card = async (key, n, r0, r2, e1, e2, hsN, o2 = {}) => { // o2＝後の部：empty 半荘なし・void 取り消しだけ・mochi 対局前の得点（m1 +10.0pt・m2 −10.0pt・レート100）
        const rid = 'r18' + key, sid = U(1800 + n), t1 = U(1810 + n), t2 = U(1820 + n), h1 = U(1830 + n), h2 = U(1840 + n);
        mkRoom(rid); DB.get(rid).rules = r0;
        seed(rid, [{ op: 'session_add', session_id: sid, date: '2026-11-21', rate: r0.rate }, tb(t1, sid, '卓1'), seats(t1, P4), H(h1, t1, P4, c1), ...e1.length ? ex(t1, ...e1) : []]);
        if (r2) seed(rid, [{ op: 'table_rules', table_id: t1, new_table_id: t2, rules: r2 }, seats(t2, P4), ...o2.empty ? [] : [H(h2, t2, P4, c2)], ...o2.void ? [{ op: 'hanchan_void', hanchan_id: h2 }] : [], ...e2.length ? ex(t2, ...e2) : [],
          ...o2.mochi ? [[0, 100], [1, -100]].map(([i, x]) => ({ op: 'extra_set', table_id: t2, member_id: M[i], kind: 'mochi', value: x, base_version: 0 })).concat([{ op: 'mochi_rate', table_id: t2, rate: 100, base_version: 1 }]) : []]);
        const D = await device('D18' + key, 'u1', {});
        await D.pg.goto(`http://127.0.0.1:${port}/taikyoku.html?room=${rid}&view=1&sid=${sid}&tid=${t1}&from=hist&sk=x&hs=${encodeURIComponent([h1, ...(r2 && hsN !== 1 ? [h2] : [])].join(','))}`);
        await waitFor(async () => ((await txt(D.pg, '#vRoom')) || '').includes('45,000'), 8000); await sleep(400);
        return D.pg.evaluate(() => { const q = (r, c) => { const e = r.querySelector(c); return e ? e.textContent.replace(/\s+/g, '').replace(/−/g, '-') : null; }; const v = document.querySelector('#vRoom'); const w = v.querySelector('.r-mado .r-w');
          return { kei: q(v, 'tfoot td'), n: v.querySelectorAll('.r-mado .r-w').length, big: w && q(w, '.r-w-big'), han: w && q(w, '.r-w-han .r-w-sv'), ex: w && q(w, '.r-w-ex .r-w-sv'), cnt: w && q(w, '.r-cnt'), k: w && q(w, '.r-w-k'), split: w && q(w, '.r-w-split'), bu: !!v.querySelector('#rMineBu'), lg: !!v.querySelector('#rMineLg'), bad: q(v, '.r-check.bad'), pm: v.querySelectorAll('.r-pm').length, okc: !!v.querySelector('.r-check.ok') }; });
      };
      const is = (o, w) => Object.entries(w).every(([k, x]) => (typeof x === 'string' ? (o[k] || '').replace('+', '') === x : o[k] === x));
      const a = await card('a', 1, RA, null, [5, -5], []);
      ok('T18 祝儀+5枚（5pt）＝合計8,000・ポイント5,500・祝儀など2,500・5枚・1枚＝500・± と ✓ は無い', is(a, { n: 4, big: '8,000', han: '5,500', ex: '2,500', cnt: '5', k: '祝儀1枚＝500', split: null, bu: false, lg: false, bad: null, pm: 0, okc: false }), a);
      const b = await card('b', 2, RL.rulesOk({ ...RA, shugi_pt10: null }).rules, null, [], []);
      ok('T18 祝儀を使わない対局でも札は消えない＝合計5,500・ポイント5,500・祝儀など0', is(b, { n: 4, big: '5,500', han: '5,500', ex: '0', cnt: null, bad: null }), b);
      const c = await card('c', 3, RA, RL.rulesOk({ ...RA, shugi_pt10: 100 }).rules, [5, -5], [3, -3]);
      ok('T18 途中で祝儀5pt→10pt＝合計15,500・祝儀など5,500・8枚（最後の部の3枚でない）・1枚＝は出さない', is(c, { big: '15,500', han: '10,000', ex: '5,500', cnt: '8', k: '祝儀', split: null, bu: false }), c);
      const d = await card('d', 4, RA, RL.rulesOk({ ...RA, shugi_pt10: null }).rules, [5, -5], []);
      ok('T18 途中で祝儀なしへ＝合計12,500・祝儀など2,500・5枚の行が残る', is(d, { big: '12,500', han: '10,000', ex: '2,500', cnt: '5', k: '祝儀' }), d);
      const e = await card('e', 5, RA, RL.rulesOk({ ...RA, rate: null }).rules, [5, -5], [3, -3]);
      ok('T18 途中でレートなしへ＝合計140.0pt・レートあり8,000／なし60.0pt', is(e, { big: '140.0pt', cnt: '8', k: '祝儀' }) && (e.split || '').replace(/\+/g, '') === 'レートありの回8,000・レートなしの回60.0pt', e);
      const g = await card('g', 6, RL.rulesOk({ ...RA, rate: null }).rules, RA, [5, -5], [3, -3]);
      ok('T18 レートなしから100へ＝合計6,000・レートあり6,000／なし80.0pt', is(g, { big: '6,000', cnt: '8', k: '祝儀' }) && (g.split || '').replace(/\+/g, '') === 'レートありの回6,000・レートなしの回80.0pt', g);
      const i = await card('i', 8, RA, RL.rulesOk({ ...RA, rate: 50 }).rules, [5, -5], [3, -3]); // 5,500＋45.0×50＝7,750・5枚×500＋3枚×250＝3,250
      ok('T18 途中でレート100→50（祝儀の pt は同じ）＝合計11,000・祝儀など3,250・8枚・1枚＝は出さない', is(i, { big: '11,000', han: '7,750', ex: '3,250', cnt: '8', k: '祝儀', split: null }), i);
      const h = await card('h', 7, RA, RL.rulesOk({ ...RA, shugi_pt10: 100 }).rules, [5, -5], [3, -2], 1);
      ok('T18 一部の回だけ＝注が出る・祝儀が1枚合わない＝訳の字が出る（✓ は無い）', h.bu === true && (h.bad || '').includes('祝儀の合計が') && h.okc === false, h);
      // v7 S1・S2：最後の部が空・取り消しだけでも内訳の行を出す（出さないと「合計 0」だけになる）・対局前の得点は回の和に混ぜず別に書く
      const RN = RL.rulesOk({ ...RA, rate: null }).rules, sp = (o) => (o.split || '').replace(/\+/g, '');
      const j = await card('j', 9, RN, RA, [5, -5], [], 1, { empty: true });
      ok('T18 レートなしから100へ・後の部が空＝合計0・レートなしの回80.0pt の行が出る・計55.0', is(j, { kei: '55.0', big: '0' }) && sp(j) === 'レートありの回0・レートなしの回80.0pt', j);
      const k = await card('k', 10, RN, RA, [5, -5], [], 1, { void: true });
      ok('T18 レートなしから100へ・後の部が取り消しだけ＝同じ', is(k, { kei: '55.0', big: '0' }) && sp(k) === 'レートありの回0・レートなしの回80.0pt', k);
      const l = await card('l', 11, RA, RN, [5, -5], [], 1, { empty: true });
      ok('T18 100からレートなしへ・後の部が空＝合計80.0pt・レートありの回8,000', is(l, { kei: '55.0', big: '80.0pt' }) && sp(l) === 'レートありの回8,000・レートなしの回0.0pt', l);
      const m = await card('m', 12, RN, RA, [5, -5], [3, -3], 2, { mochi: true });
      ok('T18 混ざり＋対局前の得点10.0pt×100＝合計7,000・レートありの回6,000・対局前の得点1,000 は別', is(m, { big: '7,000' }) && sp(m) === 'レートありの回6,000・レートなしの回80.0pt・対局前の得点1,000', m);
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }
    // T17 LGSHARE（12-13 司さん「リーグの共有が別の部屋みたいに見える」）：リーグの卓の［共有］＝見出し「リーグ名」・リーグの名・パスの行なし・URL に ?league=（隠れた部屋もふつうの部屋も）
    if (want('T17')) try { NM = 'T17';
      const TK = 'ab12c' + '0'.repeat(27);
      for (const [rid, nm] of [['r17', '金曜リーグ ab12c'], ['r17b', '近藤']]) {
        mkRoom(rid); DB.get(rid).name = nm; mkLeague(rid, { league_id: LID, rules: LR4 });
        seed(rid, [day(S1), tb(T(171), S1, '卓1')]);
        const A = await device('A17' + rid, 'u1', { ['mj-rooms:u1']: [{ ...ctlRoom(rid, 'u1'), name: nm, token: TK }] });
        await openL(A.pg, rid); await A.pg.waitForSelector('#rShareTop');
        await A.pg.click('#rShareTop'); await A.pg.waitForSelector('#vMade:not([hidden])');
        const v = await A.pg.evaluate(() => ({ lb: document.getElementById('mLabel').textContent, nm: document.getElementById('mName').textContent, ph: document.getElementById('mPass').hidden, url: document.getElementById('mUrl').textContent, txt: document.getElementById('vMade').textContent }));
        ok('T17 ' + nm + '：見出しは「リーグ名」・名はリーグの名・パスの行なし・部屋の名を出さない・URL にリーグ', v.lb === 'リーグ名' && v.nm === '金曜リーグ' && v.ph === true && v.url.includes('?league=' + LID) && !v.txt.replace(v.url, '').includes(nm), v);
      }
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }
  } catch (e) { fail++; bad.push('止まった: ' + String(e.message || e).split('\n').slice(0, 6).join(' | ')); }
  for (const c of ctxs) await c.close().catch(() => {});
  return { pass, fail, bad, hold };
}

const G = 'js/gamen-room.mjs';
const MUT = [
  { file: 'js/gamen-taikyoku.mjs', from: " + vq('rk') + vq('m') :", to: " :", name: 'HOMEHIST-B replaceState で rk・月を落とす（T16）', only: 'T16' },
  { file: G, from: "FROM_HIST ? HB.back : VIEW ? '戦績'", to: "VIEW ? '戦績'", name: 'HOMEHIST-B ‹ の字が戦績のまま（T16）', only: 'T16' },
  { file: 'js/gamen-taikyoku.mjs', from: "$('mLabel').textContent = lgN ? 'リーグ名' : '部屋名';", to: "$('mLabel').textContent = '部屋名';", name: 'LGSHARE 見出しを「部屋名」のまま（T17）', only: 'T17' },
  { file: 'js/gamen-taikyoku.mjs', from: "const shown = lgN || room.name || '';", to: "const shown = room.name || '';", name: 'LGSHARE 部屋の名を出す（T17）', only: 'T17' },
  { file: 'js/gamen-taikyoku.mjs', from: "$('mPass').hidden = room.from_share === true || !!lgN;", to: "$('mPass').hidden = room.from_share === true;", name: 'LGSHARE パスの行を出す（T17）', only: 'T17' },
  { file: G, from: '  const keep = (k, v) => { if (!VIEW && !gave()) save(k, v); };', to: '  const keep = (k, v) => { if (!gave()) save(k, v); };', name: '5v S2 見るだけでも写し・並びを保存する（T15）', only: 'T15' },
  { file: G, from: '    if (VIEW) return; // 5v S2', to: '    if (false) return; //', name: '5v S2 見るだけでも並びを送る（T15）', only: 'T15' },
  { file: G, from: "return VIEW ? h.replace(/<button\\b[^>]*>[\\s\\S]*?<\\/button>/g, '') : h;", to: 'return h;', name: '5v S1 見るだけでも帯に釦（T15）', only: 'T15' },
  { file: G, from: 'const shut = () => !!room.closed || VIEW || lgEnded();', to: 'const shut = () => !!room.closed || lgEnded();', name: '5v 見るだけでも入れる釦（T15）', only: 'T15' },
  { file: G, from: "    if (ss.length < 2) return '';", to: "    return '';", name: '5v 日を選ぶ欄を出さない（T15）', only: 'T15' },
  { file: G, from: ": VIEW ? '戦績' : LG ? lgName : 'ホーム'", to: ": false ? '戦績' : LG ? lgName : 'ホーム'", name: '5v ‹ 戦績 にしない（T15）', only: 'T15' },
  { file: 'js/gamen-taikyoku.mjs', from: '  fitBar(); // 4j\n}', to: '}', name: '‹戻る の幅を題に合わせない（T14）', only: 'T14' },
  { file: G, from: "      if (cur && cur.session_id === sid && !cur.voided) { setTable(cur); return; }\n", to: '', name: '読み直しで選んだ卓を残さない（T2・T8）', only: 'T2,T8' },
  { file: G, from: "table_id: e.tid, seats: e.seats,", to: 'table_id: table.table_id, seats: e.seats,', name: '保存を開いた時の卓でなく今の卓へ（T8）', only: 'T8' },
  { file: G, from: "outbox = outbox.map((g) => (g && g.open ? closeOpen(g) : g));", to: "outbox = outbox.map((g) => (g && g.open ? { ...closeOpen(g), ops: g.ops.map((o) => (o.op === 'extra_add' ? { ...o, table_id: table.table_id } : o)) } : g));", name: '± を流す時に今の卓へ（T3）', only: 'T3' },
  { file: G, from: "      if (!nonL(t) && (none(ch) ||", to: '      if ((none(ch) ||', name: 'L でない人の1回目にも table_seats（T4）', only: 'T4' },
  { file: G, from: "picking = pickOf({ seats: preSeats() || [], only: !nonL(table), lwOk: true });", to: 'picking = pickOf({ seats: preSeats() || [], only: true, lwOk: true });', name: 'L でない人の名前の列を「決める」だけにする（T4）', only: 'T4' },
  { file: G, from: "    const canAdd = isL() && !shut()", to: '    const canAdd = !room.closed', name: 'L でない人にも［＋卓］（T6）', only: 'T6' },
  { file: G, from: "(lgGone() ? 'gone' : lgEnded() ? 'ended' : isL() ? null : 'wait')", to: "(lgGone() ? 'gone' : lgEnded() ? 'ended' : true ? null : 'wait')", name: 'L でない入も日を作る（T6）', only: 'T6' },
  { file: G, from: "    if (isAlt(table)) h +=", to: '    if (false) h +=', name: 'もう一方の卓の帯を出さない（T7）', only: 'T7' },
  { file: G, from: "(alt ? '<small>（' + esc(playersLabel(chainLast(t).rules)) + '）</small>' : '')", to: "''", name: '卓の名に（3人）を付けない（T7）', only: 'T7' },
  { file: G, from: "if (d && d.rules_alt2 && typeof d.rules_alt2 === 'object'", to: "if (false && d.rules_alt2 && typeof d.rules_alt2 === 'object'", name: 'LGMIX［4人3打ちの卓］を出さない（T7）', only: 'T7' },
  { file: G, from: "else if (k === 'alt2') op.alt2 = true;", to: "else if (k === 'alt2') op.alt = true;", name: 'LGMIX alt2 の選びで alt を送る（T7）', only: 'T7' },
  { file: G, from: "comboOf(t.rules) !== comboOf(m)", to: 't.rules.players !== m.players', name: 'LGMIX もう一方の卓を人数で判じる（4人3打ちに印が付かない・T7）', only: 'T7' },
  { file: G, from: "d && d.rules_alt2, lg && lg.rules, lg && lg.rules_alt, lg && lg.rules_alt2]", to: 'lg && lg.rules, lg && lg.rules_alt]', name: 'LGMIX 途中の人数替えで rules_alt2 を見ない（T7）', only: 'T7' },
  { file: G, from: "    takuPick = false;\n    const r = commit([op]);", to: '    const r = commit([op]);', name: 'LGMIX 足した後も選びを開いたまま（T7）', only: 'T7' },
  { file: G, from: "if (altsOf(table.session_id).length) { takuPick", to: 'if (true) { takuPick', name: 'LGMIX もう一方の無い日も選びを開く（すぐ足さない・T1）', only: 'T1' },
  { file: G, from: "label: nextTakuLabel(sid) };", to: "label: '卓' };", name: '［＋卓］の名を卓n にしない（T1）', only: 'T1' },
  { file: G, from: "label: nextTakuLabel(sid) };", to: "label: '卓' + (st.tables.filter((t) => t.session_id === sid).length + 1) };", name: '［＋卓］の名を行の数+1 にする（ルール変更の続き・取り消しで番号が飛ぶ＝T13）', only: 'T13' },
  { file: G, from: "t.session_id === sid && !st.tables.some((x) => x.next_table_id === t.table_id)).map((t) => t.label));", to: "t.session_id === sid && !t.voided && !st.tables.some((x) => x.next_table_id === t.table_id)).map((t) => t.label));", name: '取り消した頭の名を使い直す（［戻す］で同じ名が2つ＝T13）', only: 'T13' },
  { file: G, from: "      if (table && table.session_id === sid && t) takuNote =", to: '      if (false) takuNote =', name: '卓が取り消された時に帯を出さない（T8）', only: 'T8' },
  { file: G, from: "st.tables.filter((t) => t.session_id === sid && !t.voided && !st.tables.some(", to: 'st.tables.filter((t) => t.session_id === sid && !st.tables.some(', name: '取り消した卓も並べる（T8）', only: 'T8' },
  { file: G, from: "rate: sc && sc.rules && sc.rules.rate !== undefined ? sc.rules.rate : null, league_id: LG }", to: 'rate: room.rules.rate, league_id: LG }', name: 'リーグの日の rate を部屋の値にする（T5）', only: 'T5' },
  { file: G, from: "if (d && d.ok === false && d.err === 'dup' && d.what === 'session') {", to: 'if (false) {', name: 'dup で読み直して開かない（T5）', only: 'T5' },
  { file: G, from: "(lgGone() ? 'gone' : lgEnded() ? 'ended' : isL() ? null : 'wait')", to: "(lgGone() ? 'gone' : lgEnded() ? 'ended' : isL() ? ((lgInfo.league.date_to && today() > lgInfo.league.date_to) ? 'term' : null) : 'wait')", name: '5x 期間の門を戻す（T9）', only: 'T9' },
  { file: G, from: "(lgGone() ? 'gone' : lgEnded()", to: "(false ? 'gone' : lgEnded()", name: '5x 消したリーグでも日を作る（T9）', only: 'T9' },
  { file: G, from: "if (lgGone()) h += '<div class=\"r-red\" id=\"rLgGone\">", to: "if (false) h += '<div class=\"r-red\" id=\"rLgGone\">", name: '5x 消したリーグの帯を出さない（T9）', only: 'T9' },
  { file: G, from: "p_what: 'league', p_args:", to: "p_what: 'room', p_args:", name: 'リーグの対局を room で読む（T10・T2）', only: 'T10,T2' },
  { file: G, from: "  const KEYR = LG ? 'mj-league:' + uid + ':' + LG : KEY(uid, rid);", to: '  const KEYR = KEY(uid, rid);', name: 'リーグの写しを部屋の鍵に置く（T10）', only: 'T10' },
  { file: G, from: "    if (!LG || !table) return '';", to: "    if (!table) return '';", name: 'ふつうの部屋にも卓の並び（T11）', only: 'T11' },
  { file: 'js/gamen-league.mjs', from: "else h += '<div class=\"li li-sub lg-play\"><a class=\"btn-s\" data-play=", to: "else h += '<div class=\"li li-sub lg-play\"><a class=\"btn-s\" data-playx=", name: 'リーグに［このリーグで対局を始める］を出さない（T10・点の無いリーグ＝LGFIX v4 F2）', only: 'T10' },
  { file: 'js/gamen-core.mjs', from: "if (at === 'alt') return 'この日はもう一方の卓を作れません';", to: "if (at === 'alt') return 'x';", name: 'bad alt の字を変える（T9）', only: 'T9' },
  { file: 'js/gamen-core.mjs', from: "if (e === 'dup' && at === 'session') return '';", to: '', name: 'リーグの日の dup に字を出す（T9）', only: 'T9' },
  { file: 'js/gamen-taikyoku.mjs', from: "if (!room && lid && room0) { // 控えに無い部屋", to: "if (false) { // 控えに無い部屋", name: '控えに無い部屋のリーグを今だけの形で開かない（T10＝控えに足すか開けない）', only: 'T10' },
  { file: G, from: "    if (lgSess(s)) return !!LG && isL() &&", to: "    if (lgSess(s)) return false && !!LG && isL() &&", name: "リーグの日の卓に［ルール］を出さない（T12）", only: 'T12' },
  { file: G, from: "return !!LG && isL() && !st.settles.some(", to: "return !!LG && !st.settles.some(", name: "L でない人にもリーグの日の［ルール］（T12）", only: 'T12' },
  { file: G, from: "(r && r.err === 'settled' ?", to: "(false ?", name: "締めた日の字を出さない（T12）", only: 'T12' },
  { file: G, from: "if (edit && !lgR && ruleMem === null) loadRuleMem();", to: "if (edit && ruleMem === null) loadRuleMem();", name: "リーグの日にも覚えを読む（T12）", only: 'T12' },
  { file: 'css/gamen.css', from: ".r-tk { position: relative; flex: none; display: inline-flex; align-items: center; height: 36px;", to: '.r-tk { position: relative; flex: none; display: inline-flex; align-items: center; height: 30px;', name: '卓のボタンの高さを字に合わせない（T1）', only: 'T1' },
  { file: G, from: '  const VIEW = view === true; //', to: '  const VIEW = view === true && !!LG; //', name: 'HISTVIEW 見るだけを LG 付きに戻す（T16）', only: 'T16' },
  { file: G, from: "  let viewSid = VIEW && typeof vSid === 'string' && vSid ? vSid : null;", to: '  let viewSid = null;', name: 'HISTVIEW sid を使わない（T16）', only: 'T16' },
  { file: G, from: '  if (VIEW && viewSid) want.add(viewSid);', to: '', name: 'HISTVIEW want に sid を足さない（T16）', only: 'T16' },
  { file: G, from: '    if (!LG && !VIEW) markSynced(uid, rid);', to: '    if (!LG) markSynced(uid, rid);', name: 'HISTVIEW 見るだけでも mj-synced を書く（T16）', only: 'T16' },
  { file: G, from: '  const canClose = () => shared && !LG && !VIEW &&', to: '  const canClose = () => shared && !LG &&', name: 'HISTVIEW canClose の !VIEW を外す（T16）', only: 'T16' },
  { file: G, from: '  const canLeave = () => shared && !LG && !VIEW &&', to: '  const canLeave = () => shared && !LG &&', name: 'HISTVIEW canLeave の !VIEW を外す（T16）', only: 'T16' },
  { file: G, from: 'onBack: FROM_LIST ? toList : FROM_HIST ? toHist :', to: 'onBack: FROM_LIST ? toList :', name: 'HISTVIEW ‹ を ?sk に戻さない（T16）', only: 'T16' },
  { file: 'js/gamen-room.mjs', from: "if (table.table_id !== was && !lgDay(table) && needPick(table)", to: 'if (table.table_id !== was && needPick(table)', name: 'NINZUU-START：リーグの日も組替えの直後に選ぶ頁を開く（T7b）', only: 'T7b' },
  { file: 'js/gamen-taikyoku.mjs', from: '      if (!room && room0 && room0.fromDb && viewQ) {', to: '      if (false) {', name: 'HISTVIEW 見るだけでも控えに足す（rememberRoom・T16）', only: 'T16' },
  { file: 'js/gamen-taikyoku.mjs', from: "(viewQ ? '&view=1' + (fromList", to: "(viewQ && lid ? '&view=1' + (fromList", name: 'HISTVIEW replaceState で view を落とす（T16）', only: 'T16' },
  { file: 'js/gamen-taikyoku.mjs', from: "  bar(fromHist ? { back: histBack(viewArg).back, onBack: toHist, title: '対局' } : { back: 'ホーム', title: '対局' });", to: "  bar({ back: 'ホーム', title: '対局' });", name: 'HISTVIEW 読む間・gone の ‹ をホームに（T16）', only: 'T16' },
  { file: G, from: '  const MINE = VIEW && fromHist === true &&', to: '  const MINE = false &&', name: 'HISTMINE hs を見ない（T16）', only: 'T16' },
  { file: G, from: '    const rows = v.rows.filter((x) => MINE.has(x.hanchan_id));', to: '    const rows = v.rows;', name: 'HISTMINE 行を絞らない（T16）', only: 'T16' },
  { file: G, from: '{ if (!MINE) return true; const ids', to: '{ return true; const ids', name: 'HISTMINE 座っていない卓の札も出す（T16）', only: 'T16' },
  { file: G, from: "    if (!VIEW || !LG || MINE) return '';", to: "    if (!VIEW || !LG) return '';", name: 'HISTMINE 日を選ぶを出す（T16）', only: 'T16' },
  { file: G, from: "(!MINE || r.liveIds.some((id) => MINE.has(id)))", to: 'true', name: 'HISTMINE 回戦の横に座っていない卓の釦も出す（T16）', only: 'T16' },
  { file: G, from: '    if (MINE && v.windows.length) h += mineMadoHtml(v);', to: '', name: 'HOMEHIST-A 開いた対局の札を消す（T18）', only: 'T18' },
  { file: G, from: 'v.windows.filter((w) => on.has(w.member_id)).map', to: 'v.windows.map', name: 'HOMEHIST-A 座っていない人の札も出す（T16）', only: 'T16' },
  { file: G, from: 'o[kind] = ws.reduce((a, [, x]) => addS(a, x[kind] || 0), 0);', to: 'o[kind] = w[kind];', name: 'HOMEHIST-A 枚数を最後の部だけにする（T18）', only: 'T18' },
  { file: G, from: 'const perHide = parts.length > 1;', to: 'const perHide = false;', name: 'HOMEHIST-A ルールを変えた対局に「1枚＝」を出す（T18）', only: 'T18' },
  { file: G, from: 'live.some((p) => (p.rate === null) !== (v.rate === null));', to: 'live.some((p) => p.rate !== null) && live.some((p) => p.rate === null);', name: 'HOMEHIST-A 混ざりを最後の部と比べない（T18）', only: 'T18' },
  { file: G, from: 'addS(a.ten, addS(x.big, -moIn(p, x)))', to: 'addS(a.ten, x.big)', name: 'HOMEHIST-A 対局前の得点を回の和に混ぜる（T18）', only: 'T18' },
  { file: G, from: 'if (!MINE && table && lgDay(table)) { const d = leagueDayWindows', to: 'if (table && lgDay(table)) { const d = leagueDayWindows', name: 'HOMEHIST-A 日の全卓の和にする（T16）', only: 'T16' },
  { file: G, from: 'if (mix) o.split =', to: 'if (false) o.split =', name: 'HOMEHIST-A「レートありの回」の行を落とす（T18）', only: 'T18' },
  { file: G, from: "(chk.includes('r-check bad') ? chk : '')", to: "''", name: 'HOMEHIST-A 合わない訳を出さない（T18）', only: 'T18' },
  { file: 'js/gamen-taikyoku.mjs', from: " + vq('sk') + vq('hs') +", to: " + vq('sk') +", name: 'HISTMINE replaceState で hs を落とす（T16）', only: 'T16' },
];
(async () => {
  LIB = await import(pathToFileURL(path.join(ROOT, 'lib/room-state.mjs')).href);
  RL = await import(pathToFileURL(path.join(ROOT, 'lib/rules.mjs')).href);
  RULES = RL.rulesOk({ ...RL.defaultRules(4), rate: 100, chip_pt10: 20 }).rules;      // 部屋のルール
  LR4 = RL.rulesOk({ ...RL.defaultRules(4), rate: 50, chip_pt10: 20 }).rules;         // リーグの主（rate は部屋と違う 50）
  LR3 = RL.rulesOk({ ...RL.defaultRules(3), rate: 50, chip_pt10: 20 }).rules;         // リーグのもう一方（3人）
  LR4Y = RL.rulesOk({ ...RL.defaultRules(4), yon3: true, start_pts: 35000, return_pts: 40000, rate: 50, chip_pt10: 20 }).rules; // LGMIX：2つ目のもう一方（4人3打ち・持ち点 35000 で見分ける）
  if (!LR4Y) throw new Error('LR4Y が rulesOk を通らない');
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
    for (const h of r.hold) console.log('  保留（倉庫と lib が入ってから）: ' + h);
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
