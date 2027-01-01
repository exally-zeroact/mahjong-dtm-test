// L リーグの直し（l_sadame v1.3 §1 A22・A16・A24・A25 名簿）＝league.html の画面の分の自己確認（計算の席の持ち物・js/gamen-league.mjs）。
// node gamen_l-e2e.cjs <作業木> [--self] [--chromium] [--shot=<dir>]
// 台は gamen_d2-e2e.cjs の写し（本物の league.html に、ログインと sb()／rpc() だけ差し替えた gamen-core・偽の倉庫は lib/room-state.mjs の applyOps）。
//   足し＝league_create を偽の倉庫で受ける（本物と同じく同じ名の止めは無い＝11-27 A24）。名簿の member_rename／member_active は lib の門のまま。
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
let LIB = null, RL = null, RULES = null, LR4 = null, LR3 = null, LR3X = null, LR4YX = null;
const DB = new Map();   // rid → { kind, name, rules, closed, read_ver, channel_key, st, results, roles, owner, leagues: [], days: [] }
const LOG = [];
const CTL = {};         // dev → { forceWrite: [返し…], holdFirstLeagueAdd: ms }
const ctl = (dev) => (CTL[dev] = CTL[dev] || { forceWrite: [] });
const clone = (x) => JSON.parse(JSON.stringify(x));
const READFAIL = new Set(); // LGNOROOM L8k：この部屋の mj_read を net で落とす
const ROOMOPS = new Map(); let RSEQ = 0; // LGNOROOM L8：mj_room_create の op_id → 返し（倉庫の送り直しと同じく同じ op_id は同じ部屋）
function roomCreate(dev, uid, a) { // schema の mj_room_create を写す（秘密の鍵は url_token_hash・url_token だけ・名 1〜40字・パス数4つ）
  const c = ctl(dev);
  if (c.forceRoom && c.forceRoom.length) return c.forceRoom.shift();
  if (ROOMOPS.has(a.p_op_id)) return ROOMOPS.get(a.p_op_id);
  const sec = a.p_secrets || {};
  if (Object.keys(sec).some((k) => k !== 'url_token_hash' && k !== 'url_token')) return { ok: false, err: 'bad', at: 'secrets' };
  if (typeof a.p_name !== 'string' || [...a.p_name].length < 1 || [...a.p_name].length > 40) return { ok: false, err: 'bad', at: 'name' };
  if (!/^\d{4}$/.test(String(a.p_pass))) return { ok: false, err: 'bad', at: 'pass' };
  const rid = U(800 + (++RSEQ));
  const st = LIB.emptyState(); st.rules = a.p_rules;
  DB.set(rid, { kind: 'shared', name: a.p_name, rules: a.p_rules, closed: false, read_ver: 1, channel_key: 'ch-' + rid, st, results: new Map(), roles: {}, owner: uid, leagues: [], days: [], made: true });
  const r = { ok: true, room_id: rid, channel_key: 'ch-' + rid }; ROOMOPS.set(a.p_op_id, r); return r;
}
const NOW = () => new Date().toISOString();
const sleep = (ms) => new Promise((s) => setTimeout(s, ms));
let SPLIT_N = null; // L5s：部屋の読みを分けた読み（v3）にする＝st.loaded と members[].n（倉庫が league の無い全開催で数えた数）
let LINK = null; // L5t：member_id → つないだ uid（読みの members に me・taken を付ける＝本物の mj_read と同じ印）
let LG_HOLD = null; // L5：リーグを読む答えを止めておく（読む前の［外す］が押せないかを見る）
const mkHold = () => { let f; const p = new Promise((s) => { f = s; }); return { p, go: f }; };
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
const L_OPS = new Set(['session_add', 'session_edit', 'table_add', 'table_edit', 'table_seats', 'hanchan_seats']); // WHO_LEAGUE 'L'（d2 §0）
/* ops を1つずつ当てる（門→lib→台が日・卓のルールを付ける）。返し＝{ ok, st } か 返し */
function fakeApply(R, ops, uid) {
  let st = clone(R.st); st.rules = R.rules;
  const days = clone(R.days);
  for (const op0 of ops) {
    const op = clone(op0);
    let lg = null, alt = false;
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
    }
    const r = LIB.applyOps(st, [op], { roomRules: R.rules, now: NOW(), direct: op.op === 'table_rules', role: roleOf(R, uid) || 'nyu' });
    if (!r.ok) return r.res;
    st = r.state; st.rules = R.rules;
    if (op0.op === 'session_add' && op0.league_id) {
      const s = st.sessions.find((x) => x.session_id === op.session_id);
      s.league_id = lg.league_id;
      days.push({ session_id: s.session_id, rules: clone(lg.rules), rules_alt: lg.rules_alt ? clone(lg.rules_alt) : null });
    }
    if (op.op === 'table_add') {
      const t = st.tables.find((x) => x.table_id === op.table_id);
      const d = days.find((x) => x.session_id === op.session_id);
      if (d) t.rules = clone(alt ? d.rules_alt : d.rules); // 卓のルールは開催日の版（主か alt）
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
const lgOut = (R, l, uid) => ({ league_id: l.league_id, name: l.name, date_from: l.date_from, date_to: l.date_to, rank_by: l.rank_by, min_games: l.min_games, players_main: l.players_main, rules: l.rules, rules_alt: l.rules_alt, rules_alt2: l.rules_alt2 ?? null, version: l.version, voided: l.voided, ...(l.created_at ? { created_at: l.created_at } : {}), l: l.l_uid === uid });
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
  const rst = stPart(R.st, (s) => !s.league_id);
  if (LINK) rst.members = rst.members.map((m) => (LINK[m.member_id] === uid ? { ...m, me: true } : LINK[m.member_id] ? { ...m, taken: true } : m));
  if (SPLIT_N) { rst.loaded = []; rst.members = rst.members.map((m) => ({ ...m, n: SPLIT_N[m.member_id] || 0, last: null })); }
  return { ok: true, read_ver: R.read_ver, room, st: rst, leagues: R.leagues.map((l) => lgOut(R, l, uid)) };
}
let mjWrite = async function (dev, uid, a) {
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
  return { ok: true, rooms: [...DB.entries()].filter(([, R]) => roleOf(R, uid)).map(([rid, R], i) => ({ room_id: rid, kind: R.kind, name: R.name, role: roleOf(R, uid), closed: R.closed, created_at: new Date(Date.UTC(2026, 0, 1) + i * 1000).toISOString(), last_write_at: null, ...('lg_name' in R ? { lg_name: R.lg_name } : {}) })) };   // LGSHARE-DB：倉庫が lg_name を返す形（R に鍵が在る時だけ＝鍵の無い古い倉庫も試せる）
}
const srv = http.createServer(async (q, r) => {
  let u = decodeURIComponent(q.url.split('?')[0]);
  if (u === '/__rpc') {
    let body = ''; try { for await (const c of q) body += c; } catch (_) { return; } // 画面が閉じて問いが切れた（aborted・ECONNRESET）＝答えずに捨てる（握らないと試験の箱ごと落ちる・33c4f7f の a25r で1回）
    const { fn, args, dev, uid } = JSON.parse(body);
    const send = (o) => { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify({ data: o, error: null, status: 200 })); };
    if (fn === 'mj_read' && READFAIL.has(args.p_room_id)) { send({ ok: false, err: 'net' }); return; }
    if (fn === 'mj_read') { LOG.push({ dev, fn, what: args.p_what, args: clone(args.p_args || {}) }); if (args.p_what === 'league' && LG_HOLD) await LG_HOLD.p; send(mjRead(uid, args)); return; }
    if (fn === 'mj_write') { const e = { dev, fn, op_id: args.p_op_id, ops: clone(args.p_ops) }; LOG.push(e); e.res = await mjWrite(dev, uid, args); send(e.res); return; }
    if (fn === 'mj_my_rooms') { const c = ctl(dev); if (c.failMyRooms) { c.failMyRooms--; send({ ok: false, err: 'net' }); return; } send(myRooms(uid)); return; }
    if (fn === 'mj_room_create') { const e = { dev, fn, args: clone(args) }; LOG.push(e); e.res = roomCreate(dev, uid, args); send(e.res); return; }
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
  if (mutate && mutate.file && f.replace(/\\/g, '/').endsWith(mutate.file)) { if (!b.includes(mutate.from)) { console.log('✗ 壊しの字が無い ' + mutate.from); process.exit(2); } b = b.replace(mutate.from, mutate.to); }
  r.writeHead(200, { 'content-type': MT[ext] || 'text/plain' }); r.end(b);
});

/* 台の種の形 */
const day = (sid, date = TODAY) => ({ op: 'session_add', session_id: sid, date, rate: LR4.rate, league_id: LID });
const tb = (tid, sid, label, alt) => ({ op: 'table_add', table_id: tid, session_id: sid, label, ...(alt ? { alt: true } : {}) });
const seats = (tid, s) => ({ op: 'table_seats', table_id: tid, seats: s });
const H = (hid, tid, s, cells) => ({ op: 'hanchan_start', hanchan_id: hid, table_id: tid, seats: s, cells });

/* ── L の偽の倉庫の足し（league_create・名簿の op は lib のまま） ── */
const mjWriteD2 = mjWrite;
mjWrite = async function (dev, uid, a) {
  const R = DB.get(a.p_room_id);
  const c = ctl(dev);
  if (c.holdRename && a.p_ops.some((o) => o.op === 'member_rename')) { c.holdRename = false; await new Promise((f) => { c.release = f; }); }
  if (R && !c.forceWrite.length && a.p_ops.length === 1 && a.p_ops[0].op === 'league_create') {
    if (R.results.has(a.p_op_id)) return R.results.get(a.p_op_id);
    const o = a.p_ops[0];
    R.leagues.push({ league_id: o.league_id, name: o.name, date_from: o.date_from, date_to: o.date_to, rank_by: o.rank_by, min_games: o.min_games, players_main: o.players_main, rules: o.rules, rules_alt: o.rules_alt, rules_alt2: o.rules_alt2 ?? null, version: 1, l_uid: uid, voided: false, created_at: '2026-11-27T23:00:00+09:00' });
    R.read_ver++;
    const r = { ok: true, read_ver: R.read_ver }; R.results.set(a.p_op_id, r); return r;
  }
  // L1alt league_save（schema 4406 の枝を写す＝在る鍵だけ替える・rules_alt の鍵が無い＝前のまま・null＝消す・alt の人数は 7−主・版の比べ）
  if (R && !c.forceWrite.length && a.p_ops.length === 1 && a.p_ops[0].op === 'league_save') {
    if (R.results.has(a.p_op_id)) return R.results.get(a.p_op_id);
    const o = a.p_ops[0], lg = R.leagues.find((l) => l.league_id === o.league_id);
    let r;
    if (!lg) r = { ok: false, err: 'bad', at: 'league_id' };
    else if (lg.l_uid !== uid) r = { ok: false, err: 'mj_role', need: 'L' };
    else if ('rules' in o && o.rules.players !== lg.players_main) r = { ok: false, err: 'bad', at: 'rules' };
    else if ('rules_alt' in o && o.rules_alt !== null && o.rules_alt.players !== 7 - lg.players_main) r = { ok: false, err: 'bad', at: 'rules_alt' };
    // LGMIX：rules_alt2 は players 4 だけ・stop4＝alt2 の在るリーグで主を変えて鍵が無い → bad at rules_alt2
    else if ('rules_alt2' in o && o.rules_alt2 !== null && o.rules_alt2.players !== 4) r = { ok: false, err: 'bad', at: 'rules_alt2' };
    else if (!('rules_alt2' in o) && lg.rules_alt2 && 'rules' in o && JSON.stringify(o.rules) !== JSON.stringify(lg.rules)) r = { ok: false, err: 'bad', at: 'rules_alt2' };
    else if (o.base_version !== lg.version) r = { ok: false, err: 'conflict', at: { league_id: lg.league_id, what: 'league' }, cur: { version: lg.version } };
    else {
      for (const k of ['name', 'rank_by', 'min_games', 'rules', 'rules_alt', 'rules_alt2', 'date_from', 'date_to']) if (k in o) lg[k] = o[k];
      lg.version++; R.read_ver++; r = { ok: true, read_ver: R.read_ver };
    }
    R.results.set(a.p_op_id, r); return r;
  }
  // 5x league_delete（schema の枝を写す＝無い→bad at league_id・L でない→mj_role need L・消し済み→bad at league・閉じた部屋でも league_delete だけの組は通す）
  if (R && !c.forceWrite.length && a.p_ops.length === 1 && a.p_ops[0].op === 'league_delete') {
    if (R.results.has(a.p_op_id)) return R.results.get(a.p_op_id);
    const lg = R.leagues.find((l) => l.league_id === a.p_ops[0].league_id);
    let r;
    if (!lg) r = { ok: false, err: 'bad', at: 'league_id' };
    else if (lg.l_uid !== uid) r = { ok: false, err: 'mj_role', need: 'L' };
    else if (lg.voided) r = { ok: false, err: 'bad', at: 'league' };
    else { lg.voided = true; lg.version++; R.read_ver++; r = { ok: true, read_ver: R.read_ver }; }
    R.results.set(a.p_op_id, r); return r;
  }
  return mjWriteD2(dev, uid, a);
};

async function run(br, port) {
  let pass = 0, fail = 0; const bad = []; const hold = [];
  const ok = (name, c, info) => { if (c) pass++; else { fail++; bad.push(name + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 300) : '')); } };
  DB.clear(); LOG.length = 0; for (const k of Object.keys(CTL)) delete CTL[k]; READFAIL.clear(); ROOMOPS.clear();
  const ctxs = [];
  const device = async (dev, uid) => {
    const ctx = await br.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Asia/Tokyo' }); ctxs.push(ctx);   // 作った日時は端末の時刻で出す＝CI（UTC）でも日本の端末と同じに
    await ctx.addInitScript(([dev, uid]) => { window.__dev = dev; window.__uid = uid; }, [dev, uid]);
    const pg = await ctx.newPage(); pg.setDefaultTimeout(SELF ? 6000 : 20000);
    pg.on('pageerror', (e) => bad.push('頁の例外 ' + dev + ': ' + String(e.message || e).slice(0, 200)));
    pg.on('console', (m) => { if (m.type() === 'error') bad.push('頁の console ' + dev + ': ' + m.text().slice(0, 200)); });
    return { pg, ctx };
  };
  const txt = (pg, s) => pg.evaluate((x) => { const e = document.querySelector(x); return e ? e.textContent : null; }, s);
  const has = async (pg, s) => !!(await pg.$(s));
  const writes = (dev) => LOG.filter((x) => x.dev === dev && x.fn === 'mj_write');
  const opsOf = (dev, name) => writes(dev).flatMap((w) => w.ops).filter((o) => o.op === name);
  const waitFor = async (fn, ms, step = 100) => { const t0 = Date.now(); for (;;) { if (await fn()) return Date.now() - t0; if (Date.now() - t0 > ms) return -1; await sleep(step); } };
  const shot = async (pg, name) => { if (SHOT && !SELF) await pg.screenshot({ path: path.join(SHOT, 'l_' + name + (CHROMIUM ? '_chromium' : '') + '.png'), fullPage: true }); };
  const only = process.env.ONLY || '';
  const want = (k) => !only || only.split(',').includes(k);
  const openList = async (pg, rid = 'ra') => { await pg.goto(`http://127.0.0.1:${port}/league.html?room=${rid}`); await pg.waitForSelector('#vList #lAdd'); };
  const openForm = async (pg) => { await pg.click('#lAdd'); if (await pg.isVisible('#vPick')) await pg.click('#vPick [data-pick="ra"]'); await pg.waitForSelector('#vForm:not([hidden]) #fGo'); };
  let NM = '';
  try {
    // L1 A22 規定の半荘数が無い・min_games 0／LGMIX（12-08 司さん「リーグで3人打ちと4人3打ちを復活」・lgmix_sadame v3 §3）ほかの打ち方＝主でない組ごとに1行／A24② 作れたらそのリーグの対局の頁へ
    if (want('L1')) try { NM = 'L1';
      DB.clear(); mkRoom('ra');
      const A = await device('A1', 'u1');
      await openList(A.pg); await openForm(A.pg);
      const fv = async (pg) => (await txt(pg, '#vForm')) || '';
      ok('L1 規定の半荘数の欄が無い', !(await has(A.pg, '#fMin')) && !(await fv(A.pg)).includes('規定の半荘'));
      ok('LGMIX 主4人＝ほかの打ち方は「3人の卓も使う」「4人3打ちの卓も使う」の2行・注の字は無い', (await fv(A.pg)).includes('ほかの打ち方') && (await has(A.pg, '#fAlt [data-aon="3"]')) && (await has(A.pg, '#fAlt [data-aon="4y"]')) && !(await has(A.pg, '#fAlt [data-aon="4"]')) && ((await txt(A.pg, '#fAlt')) || '').includes('4人3打ちの卓も使う') && !(await fv(A.pg)).includes('もう一方'), await txt(A.pg, '#fAlt'));
      ok('L1 主の打ち方の選びは残る', (await fv(A.pg)).includes('主の打ち方'));
      await A.pg.click('#fAlt [data-aon="3"]'); await A.pg.click('#fAlt [data-aon="4y"]');
      ok('LGMIX 入にした行に持ち点／返し・ウマの行が出る', ((await txt(A.pg, '#fAlt')) || '').includes('3人の持ち点／返し') && ((await txt(A.pg, '#fAlt')) || '').includes('4人3打ちのウマ'));
      // 主を3人にする → 3人の行は消え 4人・4人3打ちの行／主を4人に戻す → 3人の行は切（主になった組の行は切る）
      await A.pg.click('#fRules [data-players="3"]');
      ok('LGMIX 主3人＝行は 4人・4人3打ち', (await has(A.pg, '#fAlt [data-aon="4"]')) && (await has(A.pg, '#fAlt [data-aon="4y"]')) && !(await has(A.pg, '#fAlt [data-aon="3"]')));
      await A.pg.click('#fRules [data-players="4"]');
      ok('LGMIX 主に一度なった組（3人）の行は切に戻る・4人3打ちは入のまま', (await A.pg.getAttribute('#fAlt [data-aon="3"]', 'aria-checked')) === 'false' && (await A.pg.getAttribute('#fAlt [data-aon="4y"]', 'aria-checked')) === 'true');
      await A.pg.fill('#fName', '火曜リーグ');
      await shot(A.pg, 'form');
      await A.pg.click('#fGo');
      await A.pg.waitForURL(/taikyoku\.html/, { timeout: SELF ? 6000 : 15000 }).catch(() => {});
      const cr = opsOf('A1', 'league_create')[0];
      ok('L1 送る min_games は 0', cr && cr.min_games === 0, cr && cr.min_games);
      ok('L1 5x 期間は null で送る・期間の欄は無い', cr && cr.date_from === null && cr.date_to === null && !(await has(A.pg, '#fFrom')) && !(await has(A.pg, '#fTo')), cr && [cr.date_from, cr.date_to]);
      ok('LGMIX 作る＝rules_alt は null（3人は切）', !!cr && 'rules_alt' in cr && cr.rules_alt === null, cr && cr.rules_alt);
      ok('LGMIX 作る＝rules_alt2 は4人3打ち（players 4・yon3・主の写し rate 100）', !!cr && cr.rules_alt2 && cr.rules_alt2.players === 4 && cr.rules_alt2.yon3 === true && cr.rules_alt2.rate === cr.rules.rate, cr && cr.rules_alt2);
      const u = new URL(A.pg.url());
      const nr1 = [...DB.entries()].filter(([, R]) => R.made);
      ok('L1 v5 部屋の画面から作っても今の部屋に入れずリーグ専用の新しい部屋に作る', nr1.length === 1 && nr1[0][1].leagues.length === 1 && DB.get('ra').leagues.length === 0, [nr1.length, DB.get('ra').leagues.length]);
      ok('L1 作れたらそのリーグの対局の頁へ', u.pathname.endsWith('/taikyoku.html') && !!nr1[0] && u.searchParams.get('room') === nr1[0][0] && !!cr && u.searchParams.get('league') === cr.league_id, A.pg.url());
      // 全部切で作る → rules_alt2 の鍵を送らない（stop3）
      DB.clear(); mkRoom('ra');
      const C = await device('A1c', 'u1');
      await openList(C.pg); await openForm(C.pg);
      await C.pg.fill('#fName', '水曜リーグ'); await C.pg.click('#fGo');
      await waitFor(() => opsOf('A1c', 'league_create').length >= 1, 5000);
      const cc = opsOf('A1c', 'league_create')[0];
      ok('LGMIX 全部切で作る＝rules_alt null・rules_alt2 の鍵なし', !!cc && cc.rules_alt === null && !('rules_alt2' in cc), cc && Object.keys(cc));
      // (i) alt も alt2 も無いリーグを名前だけ直す → rules_alt null・rules_alt2 の鍵なし
      DB.clear(); mkRoom('ra'); mkLeague('ra', { league_id: LID, name: '金曜リーグ', rules: LR4 });
      mkLeague('ra', { league_id: LID_ALT, name: '土曜リーグ', rules: LR4, rules_alt: LR3X, rules_alt2: LR4YX });
      const B = await device('A1b', 'u1');
      await openList(B.pg);
      await B.pg.click('[data-edit="' + LID + '"]'); await B.pg.waitForSelector('#vForm:not([hidden]) #fGo');
      await B.pg.fill('#fName', '金曜リーグ2');
      await B.pg.click('#fGo'); await waitFor(() => opsOf('A1b', 'league_save').length >= 1, 5000);
      const s1 = opsOf('A1b', 'league_save')[0];
      ok('LGMIX (i) ほかの無いリーグの直す＝rules_alt null・rules_alt2 の鍵なし', !!s1 && 'rules_alt' in s1 && s1.rules_alt === null && !('rules_alt2' in s1) && s1.name === '金曜リーグ2', s1 && Object.keys(s1));
      ok('LGMIX (i) 倉庫の alt・alt2 は無いまま', DB.get('ra').leagues.find((l) => l.league_id === LID).rules_alt === null && DB.get('ra').leagues.find((l) => l.league_id === LID).rules_alt2 === null);
      // (ii) alt（3人）＋alt2（4人3打ち）のリーグ＝2行とも入で開く・主のチップと4人3打ちの持ち点を替えて保存
      await B.pg.waitForSelector('#vList [data-edit="' + LID_ALT + '"]');
      ok('LGMIX 一覧の行の下の字は 3人・4人3打ち も見せる', ((await txt(B.pg, '[data-lg="' + LID_ALT + '"] .row-sub')) || '').includes('3人') && ((await txt(B.pg, '[data-lg="' + LID_ALT + '"] .row-sub')) || '').includes('4人3打ち'), await txt(B.pg, '[data-lg="' + LID_ALT + '"] .row-sub'));
      await B.pg.click('[data-edit="' + LID_ALT + '"]'); await B.pg.waitForSelector('#vForm:not([hidden]) #fGo');
      ok('LGMIX (ii) 在る alt・alt2 は入で開く・持ち点は在る値', (await B.pg.getAttribute('#fAlt [data-aon="3"]', 'aria-checked')) === 'true' && (await B.pg.getAttribute('#fAlt [data-aon="4y"]', 'aria-checked')) === 'true' && ((await txt(B.pg, '#fAlt')) || '').includes('35,000'), await txt(B.pg, '#fAlt'));
      await B.pg.click('#fAlt [data-aopen="4y:ps"]');
      await B.pg.evaluate(() => { document.querySelector('#rChip').value = '3.0'; document.querySelector('#fAlt input[data-ak="4y"][data-af="start_pts"]').value = '27000'; });
      await shot(B.pg, 'form_alt2');
      await B.pg.click('#fGo'); await waitFor(() => opsOf('A1b', 'league_save').length >= 2, 5000);
      const s2 = opsOf('A1b', 'league_save')[1], ra = s2 && s2.rules_alt, rb = s2 && s2.rules_alt2;
      ok('LGMIX (ii) 主のチップは新しい値', !!s2 && s2.rules && s2.rules.chip_pt10 === 30, s2 && s2.rules && s2.rules.chip_pt10);
      ok('LGMIX (ii) rules_alt は主の写し（チップ 30）＋3人の持ち点・返し・ウマは前のまま', !!ra && ra.chip_pt10 === 30 && ra.players === 3 && ra.start_pts === LR3X.start_pts && ra.return_pts === LR3X.return_pts && JSON.stringify(ra.uma) === JSON.stringify(LR3X.uma) && ra.yon3 === undefined, ra);
      ok('LGMIX (ii) rules_alt2 は主の写し（チップ 30）＋yon3・持ち点は替えた 27000・返し・ウマは前のまま', !!rb && rb.chip_pt10 === 30 && rb.players === 4 && rb.yon3 === true && rb.start_pts === 27000 && rb.return_pts === LR4YX.return_pts && JSON.stringify(rb.uma) === JSON.stringify(LR4YX.uma), rb);
      const g2 = DB.get('ra').leagues.find((l) => l.league_id === LID_ALT);
      ok('LGMIX (ii) 偽の倉庫で alt・alt2 が残る', !!g2.rules_alt && g2.rules_alt.chip_pt10 === 30 && !!g2.rules_alt2 && g2.rules_alt2.start_pts === 27000, [g2.rules_alt, g2.rules_alt2]);
      // (iii) 4人3打ちを切って保存 → rules_alt2 null を送る（鍵は在る）
      await B.pg.waitForSelector('#vList [data-edit="' + LID_ALT + '"]');
      await B.pg.click('[data-edit="' + LID_ALT + '"]'); await B.pg.waitForSelector('#vForm:not([hidden]) #fGo');
      await B.pg.click('#fAlt [data-aon="4y"]');
      ok('LGMIX (iii) 切にした行は持ち点の行が消える', !((await txt(B.pg, '#fAlt')) || '').includes('4人3打ちの持ち点'));
      await B.pg.click('#fGo'); await waitFor(() => opsOf('A1b', 'league_save').length >= 3, 5000);
      const s3 = opsOf('A1b', 'league_save')[2];
      ok('LGMIX (iii) 切った alt2 は rules_alt2 null で送る・alt は残す', !!s3 && 'rules_alt2' in s3 && s3.rules_alt2 === null && !!s3.rules_alt && s3.rules_alt.players === 3, s3 && [s3.rules_alt, s3.rules_alt2]);
      ok('LGMIX (iii) 偽の倉庫の alt2 が消える', DB.get('ra').leagues.find((l) => l.league_id === LID_ALT).rules_alt2 === null);
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }

    // L1b DBLBACK（G3 12-07）：直すの画面で ‹ リーグ を2度押し（間 50ms）＝一覧に留まる（2度目でホームへ飛ばない）
    if (want('L1b')) try { NM = 'L1b';
      DB.clear(); mkRoom('ra'); mkLeague('ra', { league_id: LID, name: '金曜リーグ', rules: LR4 });
      const A = await device('A1d', 'u1');
      await openList(A.pg);
      await A.pg.click('[data-edit="' + LID + '"]'); await A.pg.waitForSelector('#vForm:not([hidden]) #fGo');
      const bb = await A.pg.locator('#barBack').boundingBox();
      const x = bb.x + bb.width / 2, y = bb.y + bb.height / 2;
      await A.pg.mouse.click(x, y); await sleep(50); await A.pg.mouse.click(x, y);
      await sleep(800);
      const u = new URL(A.pg.url());
      ok('L1b ‹ リーグ を2度押しても league.html の一覧に居る', u.pathname.endsWith('/league.html') && (await A.pg.isVisible('#vList #lAdd')), A.pg.url());
      await sleep(500); await A.pg.mouse.click(x, y); await A.pg.waitForURL(/index.html/, { timeout: 5000 }).catch(() => {});
      ok('L1b 間を空けた次の ‹ ホーム はホームへ行く', new URL(A.pg.url()).pathname.endsWith('/index.html'), A.pg.url());
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }

    // L2 A24（11-27 23時 司さん）同じ名前のリーグも作れる（送る）・一覧で同じ名が並ぶ時は作った日時で見分ける・違う名には日時を出さない
    if (want('L2')) try { NM = 'L2';
      DB.clear(); mkRoom('ra'); const lg1 = mkLeague('ra', { league_id: LID, name: '金曜リーグ', rules: LR4 }); lg1.created_at = '2026-11-20T10:05:00+09:00';
      const other = mkLeague('ra', { league_id: LID_ALT, name: '土曜リーグ', rules: LR4 }); other.created_at = '2026-11-21T10:00:00+09:00';
      const A = await device('A2', 'u1');
      await openList(A.pg); await openForm(A.pg);
      await A.pg.fill('#fName', ' 金曜リーグ ');
      await A.pg.click('#fGo');
      await A.pg.waitForURL(/taikyoku\.html/, { timeout: SELF ? 6000 : 15000 }).catch(() => {});
      ok('L2 同じ名でも league_create を送る', opsOf('A2', 'league_create').length === 1 && opsOf('A2', 'league_create')[0].name === '金曜リーグ', opsOf('A2', 'league_create'));
      const allLg = () => [...DB.values()].flatMap((R) => R.leagues || []);
      ok('L2 同じ名のリーグが2つになる', allLg().filter((l) => l.name === '金曜リーグ' && !l.voided).length === 2, allLg().map((l) => l.name));
      allLg().find((l) => l.league_id !== LID && l.name === '金曜リーグ').created_at = '2026-11-27T23:10:00+09:00';
      await A.pg.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});   // 対局の頁の読みが走り中に移ると WebKit が打ち切りを頁の例外で出す（客の害は無い）
      await A.pg.goto(`http://127.0.0.1:${port}/league.html`); await A.pg.waitForSelector('#vList #lAdd'); // v5：2つ目はリーグ専用の新しい部屋＝全部の部屋の一覧で見る
      const subs = await A.pg.evaluate(() => [...document.querySelectorAll('.lg-row')].map((r) => r.querySelector('.row-name').textContent + '|' + r.querySelector('.row-sub').textContent));
      ok('L2 同じ名の2つは作った日時で分かる', subs.some((t) => t.startsWith('金曜リーグ|') && t.includes('作った 11/20 10:05')) && subs.some((t) => t.startsWith('金曜リーグ|') && t.includes('作った 11/27 23:10')), subs);
      ok('L2 違う名には作った日時を出さない', subs.some((t) => t.startsWith('土曜リーグ|') && !t.includes('作った')), subs);
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }

    // L3 LGSHARE（12-13 司さん「リーグから入ったら部屋は関係ない」）：一覧に「部屋 ○○」の見出しを出さない・隠れた部屋はリーグの名を控える（ホームの続きの部屋に使う）
    if (want('L3')) try { NM = 'L3';
      DB.clear(); mkRoom('ra'); mkLeague('ra', { league_id: LID, name: '金曜リーグ', rules: LR4 });
      const A = await device('A3', 'u1');
      await openList(A.pg);
      const hd = await A.pg.evaluate(() => ({ heya: document.querySelectorAll('[data-heya], .lg-heya, #vList h3').length, txt: document.querySelector('#vList').textContent, row: !!document.querySelector('.lg-row .row-name') }));
      ok('L3 見出し（部屋の名）を出さない', hd.heya === 0 && hd.row && !hd.txt.includes('会ra'), hd);
      await shot(A.pg, 'list');
      ok('L3 ふつうの部屋はリーグの名を控えない', await A.pg.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('mj-lgroom:')).length) === 0);
      DB.get('ra').name = '金曜リーグ ebdb1'; DB.get('ra').read_ver++;
      await openList(A.pg);
      const lg = await A.pg.evaluate(() => ({ v: localStorage.getItem('mj-lgroom:u1:ra'), txt: document.querySelector('#vList').textContent }));
      ok('L3 隠れた部屋はリーグの名を控え、部屋の名は出さない', lg.v === '金曜リーグ' && !lg.txt.includes('ebdb1'), lg);
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }

    // L3b LGSHARE-DB（lgshare_db_sadame v1.1 §3 S1・§4）：ホームのカードは倉庫の lg_name を正に＝控えの空い端末でもリーグの名・倉庫が null なら控えの古い名へ落ちない
    if (want('L3b')) try { NM = 'L3b';
      const card = async (pg) => { await pg.goto(`http://127.0.0.1:${port}/index.html`); await pg.waitForSelector('.h-card[data-rid="ra"] .h-r'); return txt(pg, '.h-card[data-rid="ra"] .h-r'); };
      DB.clear(); mkRoom('ra'); Object.assign(DB.get('ra'), { name: '金曜リーグ ebdb1', lg_name: '金曜リーグ' });
      const A = await device('A3b', 'u1');
      const t1 = await card(A.pg);
      ok('L3b ① 控えの空い端末でも倉庫の lg_name（リーグの名）', t1 === '金曜リーグ', t1);
      DB.get('ra').lg_name = null;
      await A.pg.evaluate(() => localStorage.setItem('mj-lgroom:u1:ra', '古いリーグ'));
      const t2 = await card(A.pg);
      ok('L3b ② 倉庫が lg_name null なら控えの古い名でなく部屋の名', t2 === '金曜リーグ ebdb1', t2);
      delete DB.get('ra').lg_name;
      const t3 = await card(A.pg);
      ok('L3b ③ 鍵の無い古い倉庫は控え（一覧が置いた名）', t3 === '古いリーグ', t3);
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }

    // L4 A25 名前を直す（member_rename・同じ名は dup の字・点は人に付いたまま）
    if (want('L4')) try { NM = 'L4';
      DB.clear(); mkRoom('ra'); mkLeague('ra', { league_id: LID, name: '金曜リーグ', rules: LR4 });
      const A = await device('A4', 'u1');
      await openList(A.pg);
      const old1 = DB.get('ra').st.members.find((m) => m.member_id === 'm1').name;
      await A.pg.evaluate((o) => localStorage.setItem('mj-names:u1', JSON.stringify(['けんいち', o, 'たろう'])), old1); // A33：この端末で前に使った名前
      await A.pg.click('[data-roster="ra"]');
      await A.pg.waitForSelector('[data-rn="m1"]');
      await A.pg.click('[data-rn="m1"]');
      await A.pg.fill('#rnIn', '山田太郎');
      await A.pg.click('[data-rnok="m1"]');
      await waitFor(async () => ((await txt(A.pg, '[data-mem="m1"] .row-name')) || '') === '山田太郎', 5000);
      const nh = await A.pg.evaluate(() => localStorage.getItem('mj-names:u1'));
      ok('L4 A33 直すと端末の前に使った名前も同じ枠で新しい名（古い名は残らない）', nh === JSON.stringify(['けんいち', '山田太郎', 'たろう']), [old1, nh]);
      const rn = opsOf('A4', 'member_rename');
      ok('L4 member_rename を1つ送る', rn.length === 1 && rn[0].member_id === 'm1' && rn[0].name === '山田太郎', rn);
      ok('L4 名簿に新しい名', (await txt(A.pg, '[data-mem="m1"] .row-name')) === '山田太郎');
      ok('L4 倉庫の名も替わった', DB.get('ra').st.members.find((m) => m.member_id === 'm1').name === '山田太郎');
      await A.pg.click('[data-rn="m2"]');
      await A.pg.fill('#rnIn', '山田太郎');
      await A.pg.click('[data-rnok="m2"]');
      await waitFor(async () => !!(await A.pg.$('[data-redmsg]')), 5000);
      ok('L4 同じ名は「同じ名前の人がもういます」', ((await txt(A.pg, '[data-redmsg]')) || '').includes('同じ名前の人がもういます'), await txt(A.pg, '[data-redmsg]'));
      ctl('A4').forceWrite.push({ ok: false, err: 'mj_role', need: 'owner_or_sole_L' });
      await A.pg.fill('#rnIn', '鈴木一郎');
      await A.pg.click('[data-rnok="m2"]');
      await waitFor(async () => ((await txt(A.pg, '[data-redmsg]')) || '').includes('持ち主'), 5000);
      ok('L4 役の門は「部屋の持ち主だけが直せます」', ((await txt(A.pg, '[data-redmsg]')) || '').includes('この人はほかのリーグにも出ているので、部屋の持ち主だけが直せます'), await txt(A.pg, '[data-redmsg]'));
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }

    // L5 A25 外す（確かめ：点の回数・今 卓n の席）→ 外した人［戻す］
    // L5r ROSTDBL（G3 12-07）：［名簿を見る］を2度押し（間 50ms）＝開いたまま（開いてすぐ閉じない）
    if (want('L5r')) try { NM = 'L5r';
      DB.clear(); mkRoom('ra'); mkLeague('ra', { league_id: LID, name: '金曜リーグ', rules: LR4 });
      const A = await device('A5r', 'u1');
      await openList(A.pg);
      const bb = await A.pg.locator('[data-roster="ra"]').boundingBox();
      const x = bb.x + bb.width / 2, y = bb.y + bb.height / 2;
      await A.pg.mouse.click(x, y); await sleep(50); await A.pg.mouse.click(x, y); await sleep(600);
      ok('L5r 2度押しでも名簿は開いたまま', (await A.pg.getAttribute('[data-roster="ra"]', 'aria-expanded')) === 'true', await A.pg.getAttribute('[data-roster="ra"]', 'aria-expanded'));
      await A.pg.click('[data-roster="ra"]'); await sleep(300);
      ok('L5r 間を空けた次の押しで閉じる', (await A.pg.getAttribute('[data-roster="ra"]', 'aria-expanded')) === 'false', await A.pg.getAttribute('[data-roster="ra"]', 'aria-expanded'));
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }

    // L5f LGFORM-KEEP：一覧の裏の読み（点が入ったか）が遅れて届いても、開いた「リーグを作る」「リーグの設定」は閉じない
    if (want('L5f')) try { NM = 'L5f';
      DB.clear(); mkRoom('ra'); mkLeague('ra', { league_id: LID, name: '金曜リーグ', rules: LR4 });
      const A = await device('A5f', 'u1'), lr = () => LOG.filter((x) => x.dev === 'A5f' && x.fn === 'mj_read' && x.what === 'league').length;
      LG_HOLD = mkHold(); await openList(A.pg);
      ok('L5f 前提＝裏の読みが答え待ち', (await waitFor(() => lr() >= 1, 5000)) >= 0, lr());
      await openForm(A.pg); await A.pg.fill('#fName', '打ちかけ');
      LG_HOLD.go(); LG_HOLD = null; await sleep(800);
      ok('L5f 作る画面は開いたまま・打った字も残る', (await A.pg.isVisible('#vForm')) && !(await A.pg.isVisible('#vList')) && (await A.pg.inputValue('#fName')) === '打ちかけ');
      await A.pg.click('#barBack'); await A.pg.waitForSelector('#vList:not([hidden]) #lAdd');
      ok('L5f 戻ると一覧にリーグが出る', ((await txt(A.pg, '#vList')) || '').includes('金曜リーグ'), await txt(A.pg, '#vList'));
      const n = lr(); LG_HOLD = mkHold(); await openList(A.pg);
      ok('L5f 前提2＝裏の読みが答え待ち', (await waitFor(() => lr() > n, 5000)) >= 0, lr() - n);
      await A.pg.click('[data-edit="' + LID + '"]'); await A.pg.waitForSelector('#vForm:not([hidden]) #fGo'); await A.pg.fill('#fName', '直しかけ');
      LG_HOLD.go(); LG_HOLD = null; await sleep(800);
      ok('L5f 設定の画面は開いたまま・打った字も残る', (await A.pg.isVisible('#vForm')) && !(await A.pg.isVisible('#vList')) && (await A.pg.inputValue('#fName')) === '直しかけ');
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); } finally { if (LG_HOLD) { LG_HOLD.go(); LG_HOLD = null; } }

    // L4b LGNAME-2OPEN：2つのリーグの名簿で同時に名前を直す（自分の欄の字だけを自分の人へ・打ちかけは残る・触っていない欄は読んだ名）
    if (want('L4b')) try { NM = 'L4b';
      DB.clear();
      mkRoom('ra'); mkLeague('ra', { league_id: LID, name: '金曜リーグ', rules: LR4 });
      mkRoom('rb'); mkLeague('rb', { league_id: LID.slice(0, -2) + 'b9', name: '土曜リーグ', rules: LR4 });
      const A = await device('A4b', 'u1'), pg = A.pg;
      await pg.goto(`http://127.0.0.1:${port}/league.html`);
      await pg.waitForSelector('[data-roster="ra"]'); await pg.waitForSelector('[data-roster="rb"]');
      await pg.click('[data-roster="ra"]'); await pg.click('[data-roster="rb"]');
      await pg.waitForSelector('[data-names="ra"] [data-off="m2"]:not([disabled])'); await pg.waitForSelector('[data-names="rb"] [data-off="m2"]:not([disabled])');
      await sleep(600); // 読みの描き直しが済んでから押す
      const [up, lo] = await pg.$$eval('[data-names]', (a) => a.map((b) => b.dataset.names));
      const nm = (rid, m = 'm1') => DB.get(rid).st.members.find((x) => x.member_id === m).name;
      const box = (rid) => `[data-names="${rid}"] [data-ed="rename"] input`;
      const v = (rid) => pg.$$eval(box(rid), (a) => (a.length ? a[0].value : null)); // 在るかと字を1手で読む（2手だと、保存で欄が閉じる間に挟まって20秒待って止まった）
      const old = { up: nm(up), lo: nm(lo), up2: nm(up, 'm2') };
      await pg.click(`[data-names="${up}"] [data-rn="m1"]`);
      await pg.fill(box(up), '上の甲');
      await pg.click(`[data-names="${lo}"] [data-rn="m1"]`);
      const foc = await pg.evaluate(() => { const b = document.activeElement && document.activeElement.closest('[data-names]'); return b ? b.dataset.names : null; });
      ok('L4b 下の［名前を直す］を押すと下の欄に打てる', foc === lo, [foc, lo]);
      ok('L4b 下の欄を開いても上に打った名前が残る', (await v(up)) === '上の甲', await v(up));
      await pg.fill(box(lo), '下の乙');
      await pg.click(`[data-names="${lo}"] [data-rnok="m1"]`);
      await waitFor(async () => (await v(lo)) === null, 5000);
      ok('L4b 下の［保存］は下に打った名前で下の人を直す', nm(lo) === '下の乙' && nm(up) === old.up, [nm(lo), nm(up)]);
      ok('L4b 下を保存しても上の欄はそのまま', (await v(up)) === '上の甲', await v(up));
      await pg.click(`[data-names="${up}"] [data-rnok="m1"]`);
      await waitFor(async () => nm(up) === '上の甲' && (await v(up)) === null, 5000);
      ok('L4b 上の［保存］は上に打った名前で上の人を直す', nm(up) === '上の甲' && nm(lo) === '下の乙', [nm(up), nm(lo)]);
      await sleep(600);
      await pg.click(`[data-names="${up}"] [data-rn="m1"]`); await pg.fill(box(up), '打ちかけ');
      await pg.click(`[data-names="${up}"] [data-rn="m2"]`);
      ok('L4b 別の人の欄には、その人の今の名前が出る', (await v(up)) === old.up2, [await v(up), old.up2]);
      // 触っていない欄：他の人が直した名前に替わる
      const R = DB.get(up); R.st.members.find((x) => x.member_id === 'm2').name = '他の人が直した'; R.read_ver++;
      await pg.evaluate((k) => window.__aizu(k), 'ch-' + up);
      await waitFor(async () => (await v(up)) === '他の人が直した', 5000);
      ok('L4b 触っていない欄は読んだ新しい名前になる', (await v(up)) === '他の人が直した', await v(up));
      // 送っている間：同じ名簿のほかの釦は押せず、断りの字はその人の下に出る
      await pg.fill(box(up), '送る丙'); ctl('A4b').holdRename = true;
      await pg.click(`[data-names="${up}"] [data-rnok="m2"]`);
      await waitFor(async () => !!ctl('A4b').release, 5000);
      ok('L4b 送っている間は同じ名簿の［名前を直す］［やめる］を押せない', (await pg.isDisabled(`[data-names="${up}"] [data-rn="m1"]`)) && (await pg.isDisabled(`[data-names="${up}"] [data-edno]`)));
      ctl('A4b').forceWrite.push({ ok: false, err: 'mj_role', need: 'owner_or_sole_L' }); ctl('A4b').release();
      await waitFor(async () => !!(await pg.$(`[data-names="${up}"] [data-redmsg]`)), 5000);
      ok('L4b 断られたら字が出て、打った名前が残る', !!(await pg.$(`[data-names="${up}"] [data-redmsg]`)) && (await v(up)) === '送る丙', await v(up));
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }

    if (want('L5')) try { NM = 'L5';
      DB.clear(); mkRoom('ra'); mkLeague('ra', { league_id: LID, name: '金曜リーグ', rules: LR4 });
      const S1 = U(1), T1 = U(101);
      seed('ra', [day(S1), tb(T1, S1, '卓1'), H(U(201), T1, ['m1', 'm2', 'm3', 'm4'], [40000, 30000, 20000, 10000]), seats(T1, ['m1', 'm2', 'm3', 'm4'])]);
      const A = await device('A5', 'u1');
      await openList(A.pg);
      LG_HOLD = mkHold();
      await A.pg.click('[data-roster="ra"]');
      await A.pg.waitForSelector('[data-off="m3"]');
      ok('L5 リーグを読む前は［消す］が押せない（AU2：釦の字は［消す］）', await A.pg.evaluate(() => { const b = document.querySelector('[data-off="m3"]'); return b.disabled === true && b.textContent === '消す'; }));
      LG_HOLD.go(); LG_HOLD = null;
      await A.pg.waitForSelector('[data-off="m3"]:not([disabled])');
      ok('L5 リーグを読んでから［外す］が押せる', LOG.some((x) => x.dev === 'A5' && x.fn === 'mj_read' && x.what === 'league' && x.args.league_id === LID));
      await A.pg.click('[data-off="m3"]');
      const t = (await txt(A.pg, '[data-offt]')) || '';
      ok('L5 確かめに点の回数（AU2：［消す］に揃えた字・下の［戻す］で戻せます）', t.includes('佐藤さんは半荘 1 回の点があります。消しても点はリーグの順位に残ります') && t.includes('下の［戻す］で戻せます。'), t);
      ok('L5 確かめに今の席の卓', t.includes('今 卓1 の席にいます。その卓の次の半荘は人を選び直します'), t);
      await A.pg.click('[data-edno="ra"]');
      ok('L5 やめるで何も送らない', opsOf('A5', 'member_active').length === 0 && !(await has(A.pg, '[data-offt]')));
      await A.pg.click('[data-off="m5"]');
      const t5 = (await txt(A.pg, '[data-offt]')) || '';
      ok('L5 点の無い人は点と席の字を出さない', !t5.includes('点があります') && !t5.includes('席にいます'), t5);
      await A.pg.click('[data-edno="ra"]');
      await A.pg.click('[data-off="m3"]');
      await A.pg.click('[data-offok="m3"]');
      await A.pg.waitForSelector('[data-gone="m3"]');
      const oa = opsOf('A5', 'member_active');
      ok('L5 member_active false を送る', oa.length === 1 && oa[0].member_id === 'm3' && oa[0].active === false, oa);
      ok('L5 消した人の段に出て名簿の数が減る', (await txt(A.pg, '.lg-gone')) === '消した人' && !(await has(A.pg, '[data-mem="m3"]')) && (await txt(A.pg, '[data-nmem]')) === '7');
      await shot(A.pg, 'roster');
      await A.pg.click('[data-on="m3"]');
      await A.pg.waitForSelector('[data-mem="m3"]');
      const ob = opsOf('A5', 'member_active');
      ok('L5 戻す＝member_active true', ob.length === 2 && ob[1].active === true, ob);
      ok('L5 戻すと外した人の段が消える', !(await has(A.pg, '[data-gone]')) && !(await has(A.pg, '.lg-gone')));
    } catch (e) { if (LG_HOLD) { LG_HOLD.go(); LG_HOLD = null; } fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }

    // L5s 分けた読み（v3・st.loaded）では部屋の分を倉庫の members[].n で数える（写しは最後の数開催だけ＝少なく数えない・a25r 11-28 画面の頼み）
    if (want('L5s')) try { NM = 'L5s';
      DB.clear(); mkRoom('ra'); mkLeague('ra', { league_id: LID, name: '金曜リーグ', rules: LR4 });
      const S1 = U(1), T1 = U(101);
      seed('ra', [day(S1), tb(T1, S1, '卓1'), H(U(201), T1, ['m1', 'm2', 'm3', 'm4'], [40000, 30000, 20000, 10000]), seats(T1, ['m1', 'm2', 'm3', 'm4'])]);
      SPLIT_N = { m3: 6 };
      const A = await device('A5s', 'u1');
      await openList(A.pg);
      await A.pg.click('[data-roster="ra"]');
      await A.pg.waitForSelector('[data-off="m3"]:not([disabled])');
      await A.pg.click('[data-off="m3"]');
      const t = (await txt(A.pg, '[data-offt]')) || '';
      ok('L5s 分けた読み＝部屋の n 6 ＋リーグ 1 ＝ 7 回', t.includes('佐藤さんは半荘 7 回の点があります。'), t);
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }
    SPLIT_N = null;

    // L5t a25r §1-8：自分につないだ行に［外す］が無い・他の人がつないだ行は倉庫が tsunagi で断る＝字を出して部屋と名簿を読み直す
    if (want('L5t')) try { NM = 'L5t';
      DB.clear(); mkRoom('ra'); mkLeague('ra', { league_id: LID, name: '金曜リーグ', rules: LR4 });
      LINK = { m1: 'u1', m2: 'u2' };
      const A = await device('A5t', 'u1');
      await openList(A.pg);
      await A.pg.click('[data-roster="ra"]');
      await A.pg.waitForSelector('[data-off="m2"]:not([disabled])');
      ok('L5t 自分につないだ行に［外す］が無い（［名前を直す］は在る）', !(await has(A.pg, '[data-off="m1"]')) && (await has(A.pg, '[data-rn="m1"]')));
      ok('L5t つないでいない行には［外す］', await has(A.pg, '[data-off="m3"]'));
      const rr = () => LOG.filter((x) => x.dev === 'A5t' && x.fn === 'mj_read' && x.what === 'room').length;
      const r0 = rr();
      await A.pg.click('[data-off="m2"]');
      ctl('A5t').forceWrite.push({ ok: false, err: 'tsunagi', member_id: 'm2' });
      await A.pg.click('[data-offok="m2"]');
      await A.pg.waitForSelector('[data-redmsg]');
      ok('L5t tsunagi は「アカウントにつながっている人です。部屋の画面の［名簿を直す］の［消す］から消してください」', ((await txt(A.pg, '[data-redmsg]')) || '') === 'アカウントにつながっている人です。部屋の画面の［名簿を直す］の［消す］から消してください', await txt(A.pg, '[data-redmsg]'));
      for (let i = 0; i < 40 && rr() <= r0; i++) await sleep(100);
      await sleep(200);
      ok('L5t 断られたら部屋を読み直す', rr() > r0, { r0, r: rr() });
      ok('L5t 読み直した後も字が残り・確かめは閉じ・行は名簿に残る', ((await txt(A.pg, '[data-redmsg]')) || '') === 'アカウントにつながっている人です。部屋の画面の［名簿を直す］の［消す］から消してください' && !(await has(A.pg, '[data-offt]')) && (await has(A.pg, '[data-mem="m2"]')));
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }
    LINK = null;

    // L6 5x（12-04 司さん「消すとこないし期間とかあるしのけろ」）：一覧に期間を出さない・L は［設定を変える］の頁の下で消す（確かめ→やめる／作った人だけの字・同じ op_id で送り直し）→一覧から消える・L でない人は［設定を変える］が押せない・直すは日付の鍵を送らない・終えた部屋は行の［リーグを消す］
    if (want('L6')) try { NM = 'L6';
      DB.clear(); mkRoom('ra'); mkLeague('ra', { league_id: LID, name: '金曜リーグ', rules: LR4, date_from: '2026-11-01', date_to: '2026-11-30' });
      mkLeague('ra', { league_id: LID_ALT, name: '土曜リーグ', rules: LR4, l_uid: 'u2' });
      mkRoom('rc', { closed: true }); mkLeague('rc', { league_id: LID_TERM, name: '終わったリーグ', rules: LR4 }); mkLeague('rc', { league_id: U(903), name: '人のリーグ', rules: LR4, l_uid: 'u2' });
      const A = await device('A6', 'u1');
      const rowsOf = (pg) => pg.evaluate(() => [...document.querySelectorAll('.lg-row')].map((r) => r.dataset.lg + '|' + r.querySelector('.row-sub').textContent));
      await openList(A.pg);
      const rs = await rowsOf(A.pg);
      ok('L6 一覧に期間（〜・日付）を出さない', rs.length === 2 && rs.every((t) => !t.includes('〜') && !/11\/1|11\/30|2026/.test(t)), rs);
      ok('L6 L でないリーグの［設定を変える］は押せない', await A.pg.$eval('[data-edit="' + LID_ALT + '"]', (b) => b.disabled), null);
      ok('L6 開いている部屋も L の行にだけ右端の［削除］（12-04 夜）', (await A.pg.$$eval('[data-ldel]', (bs) => bs.map((b) => b.dataset.ldel + ':' + b.textContent))).join() === LID + ':消す', await A.pg.$$eval('[data-ldel]', (bs) => bs.map((b) => b.dataset.ldel)));
      const pos = await A.pg.evaluate((id) => { const r = document.querySelector('[data-lg="' + id + '"]'); const g = (e) => e.getBoundingClientRect(), cs = getComputedStyle(r), row = g(r), ed = g(r.querySelector('[data-edit]')), dl = g(r.querySelector('[data-ldel]')), end = row.right - parseFloat(cs.paddingRight), nm = g(r.querySelector('.lg-l .row-name')); return { adj: Math.abs(dl.left - ed.right - 8) <= 1, delEnd: Math.abs(end - dl.right) <= 2, dTop: Math.round(Math.abs(dl.top - ed.top)), ichidan: ed.top < nm.bottom, h: Math.round(dl.height) }; }, LID);
      ok('L6［設定を変える］と［削除］は2つ並べて右端（間 8・［削除］の右端＝行の右端）・上端が同じ・1段・高さ 36（12-04 夜 司さん 絵5 赤丸）', pos.adj && pos.delEnd && pos.dTop <= 1 && pos.ichidan && pos.h === 36, pos);
      const ichi = await A.pg.evaluate((id) => { const r = document.querySelector('[data-lg="' + id + '"]'), sb = r.querySelector('.lg-l .row-sub'), was = sb.innerHTML; sb.innerHTML = '<span class="lg-sb">4人</span><span class="lg-sep"> ・ </span><span class="lg-sb">作った 12/4 19:37</span>'; const g = (e) => e.getBoundingClientRect(), cs = getComputedStyle(r), row = g(r), ed = g(r.querySelector('[data-edit]')), dl = g(r.querySelector('[data-ldel]')), end = row.right - parseFloat(cs.paddingRight), nm = g(r.querySelector('.lg-l .row-name')); const out = { adj: Math.abs(dl.left - ed.right - 8) <= 1, delEnd: Math.abs(end - dl.right) <= 2, dTop: Math.round(Math.abs(dl.top - ed.top)), ichidan: ed.top < nm.bottom, h: Math.round(dl.height), stack: (() => { const p = sb.querySelectorAll('.lg-sb'); const sc = getComputedStyle(sb), inner = sb.clientWidth - parseFloat(sc.paddingLeft) - parseFloat(sc.paddingRight); return p.length === 2 && p[1].getBoundingClientRect().top - p[0].getBoundingClientRect().bottom >= -1 && p[0].getBoundingClientRect().width >= inner - 1; })() }; sb.innerHTML = was; return out; }, LID);
      ok('L6 下の字が「4人・作った 12/4 19:37」でも2つの釦は右端に隣り合い1段・下の字は名前の欄で2行（390 幅・12-04 夜 司さん 絵5）', ichi.adj && ichi.delEnd && ichi.dTop <= 1 && ichi.ichidan && ichi.stack, ichi);
      // 直す＝日付の鍵を送らない
      await A.pg.click('[data-edit="' + LID + '"]'); await A.pg.waitForSelector('#vForm:not([hidden]) #fGo');
      ok('L6 直す頁に期間の欄が無い', !(await has(A.pg, '#fFrom')) && !(await has(A.pg, '#fTo')));
      ctl('A6').forceWrite.push({ ok: true, read_ver: 50 });
      await A.pg.click('#fGo'); await waitFor(() => opsOf('A6', 'league_save').length >= 1, 5000);
      const sv = opsOf('A6', 'league_save')[0];
      ok('L6 league_save は date_from・date_to の鍵を送らない', !!sv && !('date_from' in sv) && !('date_to' in sv), sv && Object.keys(sv));
      await A.pg.waitForSelector('#vList [data-edit="' + LID + '"]');
      // 消す：設定の頁に消す口は置かない（一覧の［削除］と二重にしない）→ 一覧の［削除］→ 確かめ→やめる
      await A.pg.click('[data-edit="' + LID + '"]'); await A.pg.waitForSelector('#vForm:not([hidden]) #fGo');
      ok('L6 設定の頁に消す口は無い（12-04 夜）', !(await has(A.pg, '#fDelOpen')) && !(await has(A.pg, '#fDel')) && !(await has(A.pg, '#vForm #lDelGo')));
      await A.pg.click('#barBack'); await A.pg.waitForSelector('#vList [data-ldel="' + LID + '"]');
      const btnPos = (id) => A.pg.evaluate((id) => { const r = document.querySelector('[data-lg="' + id + '"]'); const g = (e) => e ? e.getBoundingClientRect() : null; const ed = g(r.querySelector('[data-edit]')), dl = g(r.querySelector('[data-ldel]')); return { ed: ed && [Math.round(ed.left), Math.round(ed.top)], dl: dl && [Math.round(dl.left), Math.round(dl.top), Math.round(dl.width), Math.round(dl.height)] }; }, id);
      const posMae = await btnPos(LID);
      await A.pg.click('[data-ldel="' + LID + '"]'); await A.pg.waitForSelector('#lDelBox #lDelQ');
      const posAto = await btnPos(LID), prs = await A.pg.$eval('[data-ldel="' + LID + '"]', (b) => b.getAttribute('aria-pressed'));
      ok('L6 確かめ中も［設定を変える］と［削除］は押す前と同じ位置・［削除］は押された印（12-04 夜 コンサル）', !!posMae.dl && JSON.stringify(posMae) === JSON.stringify(posAto) && prs === 'true', { posMae, posAto, prs });
      const edEnd = (id) => A.pg.evaluate((id) => { const r = document.querySelector('[data-lg="' + id + '"]'), g = (e) => e.getBoundingClientRect(), cs = getComputedStyle(r), row = g(r), ed = g(r.querySelector('[data-edit]')), dl = r.querySelector('[data-ldel]'); return Math.round((dl ? g(dl).left - 8 : row.right - parseFloat(cs.paddingRight)) - ed.right); }, id);
      const gD = await edEnd(LID), gA = await edEnd(LID_ALT);
      ok('L6 確かめを開いても［設定を変える］は［削除］のすぐ左・L でない行は［設定を変える］が右端（12-04 夜 司さん）', Math.abs(gD) <= 1 && Math.abs(gA) <= 2, { gD, gA });
      ok('L6 確かめの字', (await txt(A.pg, '#lDelQ')) === 'リーグを消すと、入っていた人も誰も開けなくなります。消したリーグは戻せません。このリーグの半荘は全員の戦績から消えます。', await txt(A.pg, '#lDelQ'));
      await shot(A.pg, 'del_q');
      await A.pg.click('[data-ldel="' + LID + '"]'); await waitFor(async () => !(await has(A.pg, '#lDelBox')), 5000);
      ok('L6 押された［削除］をもう一度押す＝閉じる・送らない・印が消える', !(await has(A.pg, '#lDelBox')) && opsOf('A6', 'league_delete').length === 0 && (await A.pg.$eval('[data-ldel="' + LID + '"]', (b) => b.getAttribute('aria-pressed'))) === 'false');
      await A.pg.click('[data-ldel="' + LID + '"]'); await A.pg.waitForSelector('#lDelBox #lDelQ');
      await A.pg.click('#lDelNo');
      ok('L6［やめる］＝送らず［削除］に戻る', (await has(A.pg, '[data-ldel="' + LID + '"]')) && !(await has(A.pg, '#lDelBox')) && opsOf('A6', 'league_delete').length === 0);
      // 作った人だけの字（mj_role）→ 確かめに残る → もう一度押すと同じ op_id で送る
      await A.pg.click('[data-ldel="' + LID + '"]'); await A.pg.waitForSelector('#lDelGo');
      ctl('A6').forceWrite.push({ ok: false, err: 'mj_role', need: 'L' });
      await A.pg.click('#lDelGo'); await waitFor(() => has(A.pg, '#lDelMsg'), 5000);
      ok('L6 mj_role＝「リーグを消せるのは作った人だけです。」・確かめに残る', (await txt(A.pg, '#lDelMsg')) === 'リーグを消せるのは作った人だけです。' && (await has(A.pg, '#lDelGo')), await txt(A.pg, '#lDelMsg'));
      await A.pg.click('#lDelGo');
      await A.pg.waitForSelector('#vList #lAdd'); await waitFor(async () => !(await A.pg.$('[data-lg="' + LID + '"]')), 5000);
      const dl = writes('A6').filter((w) => w.ops.some((o) => o.op === 'league_delete'));
      ok('L6 送り直しは同じ op_id・league_delete 1つの組', dl.length === 2 && dl[0].op_id === dl[1].op_id && dl.every((w) => w.ops.length === 1 && w.ops[0].league_id === LID), dl.map((w) => w.op_id));
      ok('L6 倉庫で消えた（voided）', DB.get('ra').leagues.find((l) => l.league_id === LID).voided === true);
      ok('L6 消した後の一覧＝金曜リーグが消え土曜リーグは残る・畳みも出さない', (await rowsOf(A.pg)).map((t) => t.split("|")[0]).join() === LID_ALT && !(await has(A.pg, '[data-dead]')), await rowsOf(A.pg));
      await shot(A.pg, 'del_after');
      // 終えた部屋：L の行にだけ［リーグを消す］→ 確かめ → 消える
      await openList(A.pg, 'rc');
      ok('L6 終えた部屋＝L の行にだけ［削除］', (await A.pg.$$eval('[data-ldel]', (bs) => bs.map((b) => b.dataset.ldel))).join() === LID_TERM, await A.pg.$$eval('[data-ldel]', (bs) => bs.map((b) => b.dataset.ldel)));
      await A.pg.click('[data-ldel="' + LID_TERM + '"]'); await A.pg.waitForSelector('#lDelBox #lDelQ');
      await A.pg.click('#lDelGo'); await waitFor(async () => !(await A.pg.$('[data-lg="' + LID_TERM + '"]')), 5000);
      ok('L6 終えた部屋でも消える（行が無くなる・人のリーグは残る）', DB.get('rc').leagues.find((l) => l.league_id === LID_TERM).voided === true && !(await has(A.pg, '[data-lg="' + LID_TERM + '"]')) && (await has(A.pg, '[data-lg="' + U(903) + '"]')));
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }
    // L7 LOSTUPD §2（SIM-ZEN G3 行7）：同じ人の2台で同じリーグの設定を開く→B が名前を変えて保存→A は合図で部屋を読み直した後に保存＝開いた時の版で送る→conflict の字・開き直した欄は B の名・倉庫の名は B のまま（A が黙って上書きしない）
    if (want('L7')) try { NM = 'L7';
      DB.clear(); mkRoom('ra'); mkLeague('ra', { league_id: LID, name: '金曜リーグ', rules: LR4 });
      const A = await device('A7', 'u1'), B = await device('B7', 'u1');
      for (const X of [A, B]) { await openList(X.pg); await X.pg.click('[data-edit="' + LID + '"]'); await X.pg.waitForSelector('#vForm:not([hidden]) #fGo'); }
      await B.pg.fill('#fName', '金曜リーグB');
      await B.pg.click('#fGo');
      ok('L7 B の保存が倉庫に入る', (await waitFor(() => DB.get('ra').leagues[0].name === '金曜リーグB', 5000)) >= 0, DB.get('ra').leagues[0].name);
      const rd = () => LOG.filter((x) => x.dev === 'A7' && x.fn === 'mj_read' && x.what === 'room').length;
      const n0 = rd();
      await A.pg.evaluate(() => window.__aizu('ch-ra'));
      ok('L7 A は合図で部屋を読み直した（開いた後の版を知っている）', (await waitFor(() => rd() > n0, 5000)) >= 0, rd());
      await sleep(300);
      await A.pg.fill('#fName', '金曜リーグA');
      await A.pg.click('#fGo'); await waitFor(() => opsOf('A7', 'league_save').length >= 1, 5000);
      const sa = opsOf('A7', 'league_save')[0];
      ok('L7 A は開いた時の版 1 で送る（読み直した版 2 を使わない）', !!sa && sa.base_version === 1, sa && sa.base_version);
      await waitFor(async () => ((await txt(A.pg, '#fMsg')) || '').includes('他の人が先に変えました'), 5000);
      ok('L7 A に「他の人が先に変えました」の字', ((await txt(A.pg, '#fMsg')) || '').includes('他の人が先に変えました'), await txt(A.pg, '#fMsg'));
      ok('L7 開き直した欄は B の名', (await A.pg.inputValue('#fName')) === '金曜リーグB', await A.pg.inputValue('#fName'));
      ok('L7 倉庫の名は B のまま（上書きしない）', DB.get('ra').leagues[0].name === '金曜リーグB' && DB.get('ra').leagues[0].version === 2, DB.get('ra').leagues[0]);
      await shot(A.pg, 'L7_conflict');
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }
    // L8 LGNOROOM（12-12 司さん「大至急 リーグ押してもリーグ戦が作れん」・定め lgnoroom v3）：ホームの［＋ リーグ］は部屋が無くても作れる＝リーグごとに隠れた共有の部屋を1つ／2度押し・落ちて読み直し・重なりでも部屋1つリーグ1つ／?room=X は X にだけ（作れない部屋は字で止める）
    if (want('L8')) try { NM = 'L8';
      const rc = (dev) => LOG.filter((x) => x.dev === dev && x.fn === 'mj_room_create');
      const made = () => [...DB.entries()].filter(([, R]) => R.made);
      const nrN = (pg) => pg.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('mj-league-newroom:')).length);
      const goHome = async (pg) => { await pg.goto(`http://127.0.0.1:${port}/league.html`); await pg.waitForSelector('#vList #lAdd'); };
      const make = async (pg, name) => { await pg.click('#lAdd'); await pg.waitForSelector('#vForm:not([hidden]) #fGo'); await pg.fill('#fName', name); };
      const toT = (pg) => pg.waitForURL(/taikyoku\.html/, { timeout: SELF ? 6000 : 15000 }).catch(() => {});
      const fmsg = async (pg) => (await txt(pg, '#fMsg')) || '';
      // (a) 部屋が1つも無い人
      DB.clear(); ROOMOPS.clear();
      const A = await device('A8', 'u9');
      await goHome(A.pg);
      await make(A.pg, '火曜リーグ'); await shot(A.pg, 'L8a_form');
      ok('L8a 部屋の無い人に「先に部屋」の字が出ない・作る頁が開く', !((await txt(A.pg, 'body')) || '').includes('先に部屋'));
      await A.pg.click('#fGo'); await toT(A.pg);
      const ra = rc('A8'), ma = made(), lgA = ma[0] ? ma[0][1].leagues : null, a0 = ra[0] ? ra[0].args : null;
      ok('L8a 部屋を作るは1回・部屋は1つ・持ち主は本人・共有', ra.length === 1 && ma.length === 1 && ma[0][1].owner === 'u9' && ma[0][1].kind === 'shared', [ra.length, ma.length]);
      ok('L8a リーグは1つ・名前', !!lgA && lgA.length === 1 && lgA[0].name === '火曜リーグ', lgA);
      ok('L8a 秘密は url_token_hash と url_token の2つ', !!a0 && JSON.stringify(Object.keys(a0.p_secrets).sort()) === '["url_token","url_token_hash"]' && typeof a0.p_secrets.url_token === 'string', a0 && a0.p_secrets);
      ok('L8a 部屋名＝リーグ名＋空白＋token の先5字・パスは数4つ', !!a0 && a0.p_name === '火曜リーグ ' + a0.p_secrets.url_token.slice(0, 5) && /^\d{4}$/.test(a0.p_pass), a0 && [a0.p_name, a0.p_pass]);
      const ua = new URL(A.pg.url());
      ok('L8a 作れたらその部屋とリーグの対局の頁へ', ua.pathname.endsWith('/taikyoku.html') && !!ma[0] && ua.searchParams.get('room') === ma[0][0] && !!lgA && !!lgA[0] && ua.searchParams.get('league') === lgA[0].league_id, A.pg.url());
      ok('L8a 印 NR は消えた', (await nrN(A.pg)) === 0);
      // (b) 部屋なし（solo）だけの人
      DB.clear(); ROOMOPS.clear();
      mkRoom('rs'); Object.assign(DB.get('rs'), { kind: 'solo', owner: 'u8', roles: {} });
      const B = await device('A8b', 'u8');
      await goHome(B.pg); await make(B.pg, '水曜リーグ'); await B.pg.click('#fGo'); await toT(B.pg);
      ok('L8b 部屋なしだけの人も作れる＝新しい共有の部屋に1つ（部屋なしには入れない）', made().length === 1 && made()[0][1].leagues.length === 1 && DB.get('rs').leagues.length === 0, made().length);
      // (c) 2度押し
      DB.clear(); ROOMOPS.clear();
      const C = await device('A8c', 'u9');
      await goHome(C.pg); await make(C.pg, '木曜リーグ');
      await C.pg.evaluate(() => { const b = document.querySelector('#fGo'); b.click(); b.click(); });
      await toT(C.pg);
      ok('L8c 2度押し＝部屋を作るは1回・部屋1つ・リーグ1つ', rc('A8c').length === 1 && made().length === 1 && made()[0][1].leagues.length === 1, [rc('A8c').length, made().length]);
      // (d) 部屋はできてリーグの送りが落ちた → 読み直して押し直す
      DB.clear(); ROOMOPS.clear();
      const D = await device('A8d', 'u9');
      ctl('A8d').forceWrite.push({ ok: false, err: 'net' });
      await goHome(D.pg); await make(D.pg, '金曜リーグ'); await D.pg.click('#fGo');
      await waitFor(async () => (await fmsg(D.pg)).length > 0, 5000);
      ok('L8d リーグの送りが落ちた＝部屋1つ・リーグ0・字が出る', made().length === 1 && made()[0][1].leagues.length === 0 && (await fmsg(D.pg)).length > 0, await fmsg(D.pg));
      await D.pg.reload(); await D.pg.waitForSelector('#vList #lAdd');
      await D.pg.click('#lAdd'); await D.pg.waitForSelector('#vForm:not([hidden]) #fGo');
      ok('L8d 読み直した後の欄は同じ名', (await D.pg.inputValue('#fName')) === '金曜リーグ', await D.pg.inputValue('#fName'));
      await D.pg.click('#fGo'); await toT(D.pg);
      ok('L8d 押し直し＝部屋は1つのまま・リーグ1つ・部屋を作るは1回', made().length === 1 && made()[0][1].leagues.length === 1 && rc('A8d').length === 1, [made().length, rc('A8d').length]);
      // (d2) CUSTOM-A2 の9：送りが切れた後は、送り直す中身（印）をルールの欄に見るだけで出す → はっきり断られたら打てる形に戻る
      DB.clear(); ROOMOPS.clear();
      const DR = await device('A8r', 'u9');
      const fr = async () => ({ box: await DR.pg.$$eval('#fRules [data-tn], #fRules [data-tadd], #fRules input.box', (a) => a.length), t: ((await txt(DR.pg, '#fRules')) || '').replace(/\s+/g, '') });
      const lc = () => LOG.filter((x) => x.dev === 'A8r' && x.fn === 'mj_write' && x.ops.length === 1 && x.ops[0].op === 'league_create');
      ctl('A8r').forceWrite.push({ ok: false, err: 'net' });
      await goHome(DR.pg); await make(DR.pg, '項目リーグ'); await DR.pg.click('#fRules [data-tadd]'); await DR.pg.click('#fGo');
      await waitFor(async () => (await fmsg(DR.pg)).length > 0, 5000);
      ok('L8r 項目の名前が空＝どの行かを言って送らない', (await fmsg(DR.pg)) === '1つ目の項目の名前を入れてください。' && lc().length === 0 && rc('A8r').length === 0, [await fmsg(DR.pg), lc().length, rc('A8r').length]);
      await DR.pg.fill('#fRules [data-tn="0"]', 'リーチ代'); await DR.pg.click('#fGo');
      await waitFor(async () => lc().length === 1 && (await fr()).box === 0, 5000);
      const r1 = await fr();
      ok('L8r 送りが切れた＝ルールの欄は見るだけ・送る中身のリーチ代 1.0pt が見える', r1.box === 0 && r1.t.includes('リーチ代1枚＝1.0pt') && lc().length === 1, [r1, lc().length]);
      await DR.pg.reload(); await DR.pg.waitForSelector('#vList #lAdd'); await DR.pg.click('#lAdd'); await DR.pg.waitForSelector('#vForm:not([hidden]) #fGo');
      const r2 = await fr();
      ok('L8r 開き直しても見るだけ・同じ中身', r2.box === 0 && r2.t.includes('リーチ代1枚＝1.0pt'), r2);
      ctl('A8r').forceWrite.push({ ok: false, err: 'mj_role', need: 'owner_or_sole_L' });
      await DR.pg.click('#fGo'); await waitFor(async () => lc().length === 2 && (await fr()).box > 0, 5000);
      const two = lc(), nm2 = await DR.pg.$$eval('#fRules [data-tn]', (a) => a.map((x) => x.value));
      ok('L8r 送り直しは1回目と同じ中身', two.length === 2 && JSON.stringify(two[0].ops) === JSON.stringify(two[1].ops) && two[0].ops[0].rules.tane_custom.length === 1 && two[0].ops[0].rules.tane_custom[0].name === 'リーチ代', two.map((x) => x.ops[0].rules && x.ops[0].rules.tane_custom));
      ok('L8r 断られたら同じ中身のまま打てる形に戻る', JSON.stringify(nm2) === '["リーチ代"]', nm2);
      // (e) 名＋パスの重なり＝新しい token で1回だけ作り直す／(f) URL の重なり＝作り直さない
      DB.clear(); ROOMOPS.clear();
      const E = await device('A8e', 'u9');
      ctl('A8e').forceRoom = [{ ok: false, err: 'dup', what: 'name_pass' }];
      await goHome(E.pg); await make(E.pg, '日曜リーグ'); await E.pg.click('#fGo'); await toT(E.pg);
      const re = rc('A8e');
      ok('L8e 名＋パスの重なり＝新しい op_id と token で1回作り直して作れる', re.length === 2 && re[0].args.p_op_id !== re[1].args.p_op_id && re[0].args.p_secrets.url_token !== re[1].args.p_secrets.url_token && made().length === 1 && made()[0][1].leagues.length === 1, re.length);
      DB.clear(); ROOMOPS.clear();
      const F = await device('A8f', 'u9');
      ctl('A8f').forceRoom = [{ ok: false, err: 'dup', what: 'url_token_hash' }];
      await goHome(F.pg); await make(F.pg, '日曜リーグ'); await F.pg.click('#fGo');
      await waitFor(async () => (await fmsg(F.pg)).length > 0, 5000); await sleep(400);
      ok('L8f URL の重なり＝作り直さない・部屋0・字が出る・印は消える', rc('A8f').length === 1 && made().length === 0 && (await fmsg(F.pg)).length > 0 && (await nrN(F.pg)) === 0, [rc('A8f').length, await fmsg(F.pg)]);
      // (j) v5（12-12 司さん「持ってる部屋とか関係なかろが」）：作れる部屋が1つ／2つ在る人も、今の部屋を使わずリーグの新しい部屋に作る（選ぶ一覧・先に部屋 の字なし）
      DB.clear(); ROOMOPS.clear(); READFAIL.clear();
      mkRoom('ra');
      const J = await device('A8j', 'u1');
      await goHome(J.pg); await make(J.pg, '月曜リーグ'); await J.pg.click('#fGo'); await toT(J.pg);
      ok('L8j 作れる部屋が1つ＝その部屋を使わず新しい部屋に作る', rc('A8j').length === 1 && made().length === 1 && made()[0][1].leagues.length === 1 && DB.get('ra').leagues.length === 0 && new URL(J.pg.url()).searchParams.get('room') === made()[0][0], [rc('A8j').length, made().length, DB.get('ra').leagues.length, J.pg.url()]);
      DB.clear(); ROOMOPS.clear();
      mkRoom('ra'); mkRoom('rb');
      const J2 = await device('A8j2', 'u1');
      await goHome(J2.pg); await J2.pg.click('#lAdd'); await sleep(400);
      ok('L8j 作れる部屋が2つ＝選ぶ一覧を出さず作る頁が開く', (await J2.pg.isVisible('#vForm #fGo')) && !(await J2.pg.$('[data-pick]')) && !(((await txt(J2.pg, 'body')) || '').includes('先に部屋')));
      await J2.pg.fill('#fName', '水曜リーグ'); await J2.pg.click('#fGo'); await toT(J2.pg);
      ok('L8j 作れる部屋が2つ＝どちらにも入れず新しい部屋に1つ', rc('A8j2').length === 1 && made().length === 1 && DB.get('ra').leagues.length === 0 && DB.get('rb').leagues.length === 0, [rc('A8j2').length, made().length]);
      // (k) v5：部屋の一覧が読めなくても［＋ リーグ］は部屋を見ないので作れる
      DB.clear(); ROOMOPS.clear();
      mkRoom('ra');
      const K = await device('A8k', 'u1');
      ctl('A8k').failMyRooms = 1;
      await goHome(K.pg); await K.pg.click('#lAdd'); await sleep(400);
      ok('L8k 一覧が読めなくても作る頁が開く（部屋を見ない）', await K.pg.isVisible('#vForm #fGo'));
      READFAIL.clear();
      // (g)(h) v5（12-12 司さん「リーグから入ったらリーグ専用やろが」）：?room=X（部屋の画面から）でも X に入れずリーグ専用の新しい部屋に作る・止めの字は出さない
      DB.clear(); ROOMOPS.clear();
      mkRoom('ra'); mkRoom('rb');
      const tryRoom = async (pg, rid) => { await pg.goto(`http://127.0.0.1:${port}/league.html?room=${rid}`); await pg.waitForSelector('#vList #lAdd'); await pg.click('#lAdd'); await sleep(400); };
      const G8 = await device('A8g', 'u1');
      await tryRoom(G8.pg, 'ra');
      ok('L8g ?room 管の部屋からでも作る頁が開く', await G8.pg.isVisible('#vForm #fGo'));
      await G8.pg.fill('#fName', '日曜リーグ'); await G8.pg.click('#fGo'); await toT(G8.pg);
      ok('L8g ?room の部屋には入れず新しい部屋に1つ', rc('A8g').length === 1 && made().length === 1 && made()[0][1].leagues.length === 1 && DB.get('ra').leagues.length === 0 && new URL(G8.pg.url()).searchParams.get('room') === made()[0][0], [rc('A8g').length, made().length, DB.get('ra').leagues.length, G8.pg.url()]);
      const H8 = await device('A8h', 'u2'); // u2 は rb の nyu＝前は「持ち主と管理の人だけ」で止めた
      await tryRoom(H8.pg, 'rb');
      ok('L8h ?room 入の部屋からでも作る頁が開く・止めの字なし', (await H8.pg.isVisible('#vForm #fGo')) && !(((await txt(H8.pg, 'body')) || '').includes('持ち主と管理の人だけ')));
      await shot(H8.pg, 'L8h_form');
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }
  } catch (e) { fail++; bad.push('止まった: ' + String(e.message || e).split('\n').slice(0, 6).join(' | ')); }
  for (const c of ctxs) await c.close().catch(() => {});
  return { pass, fail, bad, hold };
}

const G = 'js/gamen-league.mjs';
const MUT = [
  { file: G, from: "function lateList() { if (!$('vList').hidden) renderList(); }", to: 'function lateList() { renderList(); }', name: 'LGFORM 遅れた答えで一覧を出す（L5f）', only: 'L5f' },
  { file: G, from: "const ed = b.closest('.lg-ed'), i = ed && ed.querySelector('[data-rnin]');", to: "const i = $('rnIn');", name: 'LGNAME ［保存］が頁の先頭の欄を読む（L4b）', only: 'L4b' },
  { file: G, from: "i = box && box.querySelector('[data-rnin]');\n    if (i) i.focus();", to: "i = $('rnIn');\n    if (i) i.focus();", name: 'LGNAME 頁の先頭の欄に焦点（L4b）', only: 'L4b' },
  { file: G, from: "  keepNames(); // LGNAME-2OPEN", to: "  // LGNAME-2OPEN", name: 'LGNAME 描き直しで打ちかけを捨てる（L4b）', only: 'L4b' },
  { file: G, from: " && x.redit.mid === i.dataset.rnin && i.value", to: " && i.value", name: 'LGNAME 別の人の欄へ字を持ち込む（L4b）', only: 'L4b' },
  { file: G, from: " && i.value !== i.defaultValue) x.redit.val", to: ") x.redit.val", name: 'LGNAME 触っていない欄の古い名を持つ（L4b）', only: 'L4b' },
  { file: G, from: "'\" data-r=\"' + R + '\"' + (busy ? ' disabled' : '') + '>名前を直す", to: "'\" data-r=\"' + R + '\">名前を直す", name: 'LGNAME 送っている間も［名前を直す］を押せる（L4b）', only: 'L4b' },
  { file: G, from: ", url_token: nr.token } }, uid);", to: " } });", name: 'LGNOROOM 隠れた部屋に url_token を送らない（L8）', only: 'L8' },
  { file: G, from: "if (!again && e === 'dup' && (res.what || res.at) === 'name_pass')", to: "if (!again && e === 'dup')", name: 'LGNOROOM URL の重なりでも作り直す（L8）', only: 'L8' },
  { file: G, from: "  f.busy = true; f.msg = null; renderFormMsg();\n  const lop", to: "  f.msg = null; renderFormMsg();\n  const lop", name: 'LGNOROOM 2度押しで部屋を2回送る（L8）', only: 'L8' },
  { file: G, from: "mountFormRules(op ? op.rules : form.ctl.full(), !!op);", to: "void op;", name: 'CUSTOM-A2 送りが切れた後もルールを打てるまま（L8r）', only: 'L8' },
  { file: G, from: "mountFormRules(v.rules, !!pendingCreate());", to: "mountFormRules(defaultRules(4), !!pendingCreate());", name: 'CUSTOM-A2 開き直した欄に送る中身を出さない（L8r）', only: 'L8' },
  { file: G, from: "  if (te) return { err: te };", to: "", name: 'CUSTOM-A2 リーグ作りの項目の字を外す（L8r）', only: 'L8' },
  { file: G, from: "  openCreate(null);\n}\n\n/* ── 作る頁", to: "  openCreate(order[0] || null);\n}\n\n/* ── 作る頁", name: 'LGNOROOM v5 ホームの［＋ リーグ］で今の部屋を使う（L8j）', only: 'L8' },
  { file: G, from: "  openCreate(null);\n}\n\n/* ── 作る頁", to: "  openCreate(only || null);\n}\n\n/* ── 作る頁", name: 'LGNOROOM v5 部屋の画面からの［＋ リーグ］でその部屋を使う（L8g）', only: 'L8' },
  { file: G, from: "  if (nr) { openCreate(nr.rid || null); return; }", to: "  if (nr) { openCreate(null); return; }", name: 'LGNOROOM 読み直した後にできた部屋を使わない（L8）', only: 'L8' },
  { file: G, from: "const hiddenName = (n, tk) => [...n].slice(0, 34).join('').trim() + ' ' + tk.slice(0, 5);", to: "const hiddenName = (n, tk) => n;", name: 'LGNOROOM 部屋名に token を付けない（L8）', only: 'L8' },
  { file: G, from: "    if (kind === 'create') dropNRof(rid);\n    if (made)", to: "    if (made)", name: 'LGNOROOM リーグができても印を消さない（L8）', only: 'L8' },
  { file: G, from: "' disabled') + '>消す</button>') + '</span>';", to: "' disabled') + '>外す</button>') + '</span>';", name: 'AU2 名簿の釦を［外す］に戻す（L5）', only: 'L5' },
  { file: G, from: 'if (performance.now() < (x.rosterTo || 0)) return;', to: '', name: '［名簿を見る］の2度押しを捨てない（L5r）', only: 'L5r' },
  { file: 'js/appbar.mjs', from: 'if (performance.now() < backQuietTo) {', to: 'if (false) {', name: '‹戻る の2度押しを捨てない（L1b）', only: 'L1b' },
  { file: G, from: "    const live = leaguesShown(x.read.leagues).filter((l) => !l.voided && !l.ended_at); // ONEBAD N4：形の悪いリーグは一覧に出さない・LEAGUE-SHUURYOU §5：終えたリーグは一覧から消す（戦績には残る）\n    liveAll", to: "    const live = x.read.leagues;\n    liveAll", name: '5x 消したリーグも一覧に出す（L6）', only: 'L6' },
  { file: G, from: "const subH = [playersText(l), made]", to: "const subH = [(l.date_from || '') + '〜' + (l.date_to || ''), playersText(l), made]", name: '5x 一覧に期間を出す（L6）', only: 'L6' },
  { file: G, from: "op: 'league_save', league_id: f.lid, base_version: f.baseVersion, name: v.name,", to: "op: 'league_save', league_id: f.lid, base_version: f.baseVersion, name: v.name, date_from: null, date_to: null,", name: '5x 直すで日付の鍵を送る（L6）', only: 'L6' },
  { file: G, from: "op: 'league_save', league_id: f.lid, base_version: f.baseVersion, name: v.name,", to: "op: 'league_save', league_id: f.lid, base_version: lg.version, name: v.name,", name: 'LOSTUPD 今の読みの版で送る＝先の変更を黙って上書き（L7）', only: 'L7' },
  { file: G, from: "if (l.l === true) h += '<button class=\"btn-s lg-del-s\"", to: "if (true) h += '<button class=\"btn-s lg-del-s\"", name: '5x L でない行にも［削除］（L6）', only: 'L6' },
  { file: G, from: "if (l.l === true) h += '<button class=\"btn-s lg-del-s\"", to: "if (l.l === true && !delHere) h += '<button class=\"btn-s lg-del-s\"", name: '12-04 夜 確かめ中に［削除］が消える（L6）', only: 'L6' },
  { file: G, from: "if (b.getAttribute('aria-pressed') === 'true') {", to: "if (false) {", name: '12-04 夜 押された［削除］をもう一度押すと開き直す（L6）', only: 'L6' },
  { file: 'css/gamen.css', from: ".lg-row > .lg-btns { justify-content: flex-end; margin-left: auto; }", to: ".lg-row > .lg-btns { justify-content: flex-start; margin-left: 0; }", name: '12-04 夜 司さん［設定を変える］を右端の［削除］に寄せない（L6）', only: 'L6' },
  { file: 'css/gamen.css', from: ".lg-l .lg-sb { display: block;", to: ".lg-l .lg-sb { display: inline;", name: '12-04 夜 下の字を1つの行で折り返す＝箱が字より広い（L6）', only: 'L6' },
  { file: G, from: "  if (go) go.onclick = () => sendDel();", to: "  if (go) go.onclick = () => { ldel.op_id = uuid(); sendDel(); };", name: '5x 送り直しで op_id を変える（L6）', only: 'L6' },
  { file: G, from: "  d.msg = errText(res, 'league_delete');", to: "  d.msg = errText(res, 'league');", name: '5x 消すの誤りをリーグの字で出す（L6）', only: 'L6' },
  { file: G, from: "このリーグの半荘は全員の戦績から消えます。';", to: "';", name: '5x 確かめに戦績から消える字が無い（L6）', only: 'L6' },
  { file: G, from: "  if (no) no.onclick = () => { if (ldel && ldel.busy) return; ldel = null; delRender(); };", to: "  if (no) no.onclick = () => sendDel();", name: '5x［やめる］で送る（L6）', only: 'L6' },
  { file: 'league.html', from: '<div class="list">\n    <div class="li"><span>並べる数</span>', to: '<input class="box" id="fMin" value="10"><div class="list">\n    <div class="li"><span>並べる数</span>', name: '規定の半荘数の欄を戻す（L1）', only: 'L1' },
  { file: G, from: 'min_games: 0, players_main: chk.rules.players', to: 'min_games: 10, players_main: chk.rules.players', name: 'min_games を 10 で送る（L1）', only: 'L1' },
  { file: 'league.html', from: '  <h3 class="sec">ほかの打ち方</h3>\n  <div class="list" id="fAlt"></div>\n', to: '  <div class="list" id="fAlt" hidden></div>\n', name: 'LGMIX ほかの打ち方の節を出さない（L1）', only: 'L1' },
  { file: G, from: "    if (v.rules_alt2 !== undefined) op.rules_alt2 = v.rules_alt2;\n", to: "    op.rules_alt2 = v.rules_alt2 ?? null;\n", name: 'LGMIX 作るで切でも rules_alt2 の鍵を送る（L1・v5＝作るは submitNew）', only: 'L1' },
  { file: G, from: "      p.op.rules_alt = v.rules_alt; // LGMIX §3", to: "      if (v.rules_alt) p.op.rules_alt = v.rules_alt; // LGMIX §3", name: 'LGMIX 直すで rules_alt null の鍵を送らない（L1）', only: 'L1' },
  { file: G, from: "if (v.rules_alt2 !== undefined) p.op.rules_alt2 = v.rules_alt2; // LGMIX stop4", to: "if (v.rules_alt2) p.op.rules_alt2 = v.rules_alt2; // LGMIX stop4", name: 'LGMIX 直すで切った alt2 を送らない（L1）', only: 'L1' },
  { file: G, from: "if (a) a.on = !a.on;", to: "if (a) a.on = true;", name: 'LGMIX 入切が切に戻らない（L1）', only: 'L1' },
  { file: G, from: "if (form.others[form.mainK]) form.others[form.mainK].on = false;", to: "", name: 'LGMIX 主になった組の行を切らない（L1）', only: 'L1' },
  { file: G, from: "  readOthers();\n  const al = buildAlts", to: "  const al = buildAlts", name: 'LGMIX 保存の前に箱を読まない（L1）', only: 'L1' },
  { file: G, from: " + (lg.rules_alt2 && typeof lg.rules_alt2 === 'object' ? '・' + playersLabel(lg.rules_alt2) : '')", to: "", name: 'LGMIX 一覧の字に alt2 を出さない（L1）', only: 'L1' },
  { file: 'lib/league-alt.mjs', from: "if (k === '4y') o.yon3 = true; else delete o.yon3;", to: "delete o.yon3;", name: 'LGMIX 4人3打ちの行に yon3 を付けない（L1）', only: 'L1' },
  { file: G, from: "    if (made) { form = null; location.href =", to: "    if (false) { form = null; location.href =", name: '作れたら一覧に戻す（L1）', only: 'L1' },
  { file: G, from: "const twin = (nameN.get(nk(l)) || 0) > 1;", to: 'const twin = false;', name: '同じ名に作った日時を出さない（L2）', only: 'L2' },
  { file: G, from: "const twin = (nameN.get(nk(l)) || 0) > 1;", to: 'const twin = true;', name: '違う名にも作った日時を出す（L2）', only: 'L2' },
  { file: G, from: "  return { val: { name, rank_by: form.rank,", to: "  if (rooms.get(form.rid).read.leagues.some((l) => !l.voided && String(l.name).trim() === name)) return { err: 'x' }; return { val: { name, rank_by: form.rank,", name: '同じ名の止めを戻す（L2）', only: 'L2' },
  { file: G, from: "h += '<section class=\"lg-room\" data-room=\"' + esc(rid) + '\"><div class=\"list\">';", to: "h += '<section class=\"lg-room\" data-room=\"' + esc(rid) + '\"><h3 class=\"sec lg-heya\" data-heya>部屋 ' + esc(roomName(x)) + '</h3><div class=\"list\">';", name: 'LGSHARE 見出し「部屋 ○○」を戻す（L3）', only: 'L3' },
  { file: G, from: "if (me && allL.length === 1 && isHiddenName(roomName(x))) rememberLgRoom(me.id, rid, allL[0].name);", to: '', name: 'LGSHARE 隠れた部屋のリーグの名を控えない（L3）', only: 'L3' },
  { file: G, from: "if (me && allL.length === 1 && isHiddenName(roomName(x)))", to: "if (me && allL.length === 1)", name: 'LGSHARE ふつうの部屋もリーグの名で控える（L3）', only: 'L3' },
  { file: 'js/gamen-home.mjs', from: "return card(r.room_id, dbName(uid, r, lx),", to: "return card(r.room_id, cardName(uid, r, lx),", name: 'LGSHARE-DB 倉庫の lg_name を見ない（L3b）', only: 'L3b' },
  { file: 'js/gamen-home.mjs', from: "r.lg_name.trim() : nameOf(r)) : cardName(uid, r, lx));", to: "r.lg_name.trim() : cardName(uid, r, lx)) : cardName(uid, r, lx));", name: 'LGSHARE-DB 倉庫が null の時に控えへ落ちる（L3b）', only: 'L3b' },
  { file: G, from: "rosterSend(b.dataset.r, b.dataset.rnok, 'rename', memberOp.rename(b.dataset.rnok, c.name));", to: '', name: '名前を直すを送らない（L4）', only: 'L4' },
  { file: G, from: "if (kind === 'rename' && typeof ed.old === 'string' && op && op.op === 'member_rename') namesRename(me.id, ed.old, op.name);", to: '', name: 'A33 直しても前に使った名前を替えない（L4）', only: 'L4' },
  { file: 'lib/meibo.mjs', from: "  if (e === 'dup') return MEIBO_ERR.dup;\n", to: '', name: '名の dup に字を出さない（L4）', only: 'L4' },
  { file: 'lib/meibo.mjs', from: "  if (e === 'mj_role') return MEIBO_ERR.role;\n", to: '', name: '役の門の字を出さない（L4）', only: 'L4' },
  { file: 'lib/meibo.mjs', from: "    if (!st) continue;\n    count(st);\n", to: "    if (!st) continue;\n", name: 'リーグの半荘を点の回数に数えない（L5）', only: 'L5' },
  { file: 'lib/meibo.mjs', from: '    if (mm && Number.isInteger(mm.n)) n += mm.n;\n    else count(roomSt);', to: '    count(roomSt);', name: '分けた読みでも写しを数える（L5s）', only: 'L5s' },
  { file: 'lib/meibo.mjs', from: "        if (b && b.includes(mid)) at.push(t.label);", to: '', name: '今の席の卓を出さない（L5）', only: 'L5' },
  { file: G, from: "(x.mm && x.mm.sts && !busy ? '' : ' disabled')", to: "''", name: 'リーグを読む前から［外す］を押せる（L5）', only: 'L5' },
  { file: 'lib/meibo.mjs', from: "  if (e === 'tsunagi') return MEIBO_ERR.tsunagi;\n", to: '', name: 'tsunagi の字を出さない（L5t）', only: 'L5t' },
  { file: G, from: "(m.me === true ? '' :", to: "(false ? '' :", name: '自分につないだ行にも［外す］（L5t）', only: 'L5t' },
  { file: G, from: "    const k = await readOne(rid);\n    if (rooms.get(rid) !== x) return;\n", to: "    const k = 'ok';\n    if (rooms.get(rid) !== x) return;\n", name: 'tsunagi の後に読み直さない（L5t）', only: 'L5t' },
  { file: G, from: "const mem = all.filter((m) => m.active !== false), gone = all.filter((m) => m.active === false);", to: 'const mem = all, gone = [];', name: '外した人を名簿に並べたまま（L5）', only: 'L5' },
  { file: G, from: "memberOp.on(b.dataset.on)", to: "memberOp.off(b.dataset.on)", name: '戻すで active true を送らない（L5）', only: 'L5' },
];
(async () => {
  LIB = await import(pathToFileURL(path.join(ROOT, 'lib/room-state.mjs')).href);
  RL = await import(pathToFileURL(path.join(ROOT, 'lib/rules.mjs')).href);
  RULES = RL.rulesOk({ ...RL.defaultRules(4), rate: 100, chip_pt10: 20 }).rules;
  LR4 = RL.rulesOk({ ...RL.defaultRules(4), rate: 50, chip_pt10: 20 }).rules;
  LR3 = RL.rulesOk({ ...RL.defaultRules(3), rate: 50, chip_pt10: 20 }).rules;
  LR3X = RL.rulesOk({ ...LR4, players: 3, start_pts: 35000, return_pts: 40000, uma: [20, 0, -20] }).rules; // L1alt：主（LR4）の写し＋alt だけの持ち点・返し・ウマ
  if (!LR3X) throw new Error('LR3X が rulesOk を通らない');
  LR4YX = RL.rulesOk({ ...LR4, yon3: true, start_pts: 30000, return_pts: 30000, uma: [30, 10, -10, -30] }).rules; // LGMIX：主（LR4）の写し＋4人3打ちだけの持ち点・返し・ウマ
  if (!LR4YX) throw new Error('LR4YX が rulesOk を通らない');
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
  await Promise.race([br.close().catch(() => {}), sleep(15000)]); srv.close(); process.exit(code); // WebKit の close が戻らず札を135分持った（11-27）＝15秒で見切って抜ける
})();
