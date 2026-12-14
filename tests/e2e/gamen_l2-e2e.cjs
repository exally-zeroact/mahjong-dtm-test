// L A23・A25・D3 リーグの対局の画面（l_sadame v1.3 §1・§3 の e2e）＋8b（a25r_sadame）。台は gamen_d2-e2e.cjs の写し（偽の倉庫）。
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
let LIB = null, RL = null, RULES = null, LR4 = null, LR3 = null, LRK = null;
const DB = new Map();   // rid → { kind, name, rules, closed, read_ver, channel_key, st, results, roles, owner, leagues: [], days: [] }
const LOG = [];
const CTL = {};         // dev → { forceWrite: [返し…], holdFirstLeagueAdd: ms }
const ctl = (dev) => (CTL[dev] = CTL[dev] || { forceWrite: [] });
const clone = (x) => JSON.parse(JSON.stringify(x));
const NOW = () => new Date().toISOString();
const sleep = (ms) => new Promise((s) => setTimeout(s, ms));
const pad = (n) => String(n).padStart(2, '0');
const TODAY = (() => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); })();
const MDT = Number(TODAY.slice(5, 7)) + '/' + Number(TODAY.slice(8, 10)); // WORDS §1：画面の日付（gamen-room の md と同じ）
const NAMES = ['山田', '鈴木', '佐藤', '高橋', '加藤', '中村', '渡辺', '松本'];
const M = NAMES.map((_, i) => 'm' + (i + 1));
const U = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0'); // 偽の倉庫の id（uuid の形）
const LID = U(900), LID_ALT = U(901), LID_TERM = U(902);

/* ── 偽の倉庫 ── */
const roleOf = (R, uid) => (uid === R.owner ? 'owner' : R.roles[uid] || null);
const lgOfSession = (R, sid) => { const s = R.st.sessions.find((x) => x.session_id === sid); return s && s.league_id ? R.leagues.find((l) => l.league_id === s.league_id) || null : null; };
const lgOfTable = (R, tid) => { const t = R.st.tables.find((x) => x.table_id === tid); return t ? lgOfSession(R, t.session_id) : null; };
const L_OPS = new Set(['session_add', 'session_edit', 'table_add', 'table_edit', 'table_seats', 'hanchan_seats', 'table_next']); // WHO_LEAGUE 'L'（d2 §0）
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
    // TBLGONE：本物の倉庫（schema.sql hanchan_start の mj_w_tfollow の後 t.voided＝mj_w_bad table_id）と同じ at を返す（lib は at を付けない）
    if (op.op === 'hanchan_start') { let t = st.tables.find((x) => x.table_id === op.table_id); while (t && t.next_table_id) t = st.tables.find((x) => x.table_id === t.next_table_id); if (t && t.voided === true) return { ok: false, err: 'bad', at: 'table_id' }; }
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
  const lg = { league_id: o.league_id, name: o.name || '金曜リーグ', date_from: o.date_from || null, date_to: o.date_to || null, rank_by: 'pt', min_games: 0, players_main: o.rules.players, rules: o.rules, rules_alt: o.rules_alt || null, version: 1, l_uid: o.l_uid || 'u1', voided: false };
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
const lgOut = (R, l, uid) => ({ league_id: l.league_id, name: l.name, date_from: l.date_from, date_to: l.date_to, rank_by: l.rank_by, min_games: l.min_games, players_main: l.players_main, rules: l.rules, rules_alt: l.rules_alt, version: l.version, voided: l.voided, l: l.l_uid === uid });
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
  return { ok: true, read_ver: R.read_ver, room, st: stPart(R.st, (s) => !s.league_id), leagues: R.leagues.map((l) => lgOut(R, l, uid)) };
}
async function mjWrite(dev, uid, a) {
  const R = DB.get(a.p_room_id);
  if (!R || !roleOf(R, uid)) return { ok: false, err: 'gone' };
  const c = ctl(dev);
  if (c.forceWrite.length) return c.forceWrite.shift();
  if (c.gate) { const g = c.gate; c.gate = null; await g; } // TBLGONE：届いた書きを止めている間に他の端末が書く（競り）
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
    if (fn === 'mj_read') { LOG.push({ dev, fn, what: args.p_what, args: clone(args.p_args || {}) }); const c = ctl(dev); if (c.forceRead && c.forceRead.length) { send(c.forceRead.shift()); return; } if (c.failLg && args.p_what === 'league' && (args.p_args || {}).league_id === c.failLg) { send({ ok: false, err: 'server' }); return; } send(mjRead(uid, args)); return; }
    if (fn === 'mj_write') { const e = { dev, fn, op_id: args.p_op_id, ops: clone(args.p_ops) }; LOG.push(e); e.res = await mjWrite(dev, uid, args); send(e.res); return; }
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
  if (mutate && mutate.file && f.replace(/\\/g, '/').endsWith(mutate.file)) { if (!b.includes(mutate.from)) { console.log('✗ 壊しの字が無い ' + mutate.from); process.exit(2); } b = b.replace(mutate.from, mutate.to); }
  r.writeHead(200, { 'content-type': MT[ext] || 'text/plain' }); r.end(b);
});

/* 台の種の形 */
const day = (sid, date = TODAY) => ({ op: 'session_add', session_id: sid, date, rate: LR4.rate, league_id: LID });
const tb = (tid, sid, label, alt) => ({ op: 'table_add', table_id: tid, session_id: sid, label, ...(alt ? { alt: true } : {}) });
const seats = (tid, s) => ({ op: 'table_seats', table_id: tid, seats: s });
const H = (hid, tid, s, cells) => ({ op: 'hanchan_start', hanchan_id: hid, table_id: tid, seats: s, cells });

async function run(br, port) {
  let pass = 0, fail = 0; const bad = []; const hold = [];
  const ok = (name, c, info) => { if (c) pass++; else { fail++; bad.push(name + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 300) : '')); } };
  DB.clear(); LOG.length = 0; for (const k of Object.keys(CTL)) delete CTL[k];
  const ctxs = [];
  const device = async (dev, uid, seedLs, { fakeOff = false } = {}) => {
    const ctx = await br.newContext({ viewport: { width: 390, height: 844 } }); ctxs.push(ctx);
    await ctx.addInitScript(([dev, uid, s, fakeOff]) => {
      window.__dev = dev; window.__uid = uid;
      if (fakeOff) Object.defineProperty(Navigator.prototype, 'onLine', { get: () => window.__on !== false, configurable: true }); // NEXTOFF：a11 の形（onLine だけ偽る）
      if (!localStorage.getItem('__seeded')) { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)); localStorage.setItem('__seeded', '1'); }
    }, [dev, uid, seedLs || {}, fakeOff]);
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
  const shot = async (pg, name) => { if (SHOT && !SELF) await pg.screenshot({ path: path.join(SHOT, 'l2_' + name + (CHROMIUM ? '_chromium' : '') + '.png'), fullPage: true }); };
  const only = process.env.ONLY || '';
  const want = (k) => !only || only.split(',').includes(k);
  const S1 = U(1), T = (i) => U(100 + i);
  let NM = '';
  const dbg = async (pg) => pg.evaluate(() => { const tk = document.querySelector('#rTaku'); const b = tk && tk.querySelector('[aria-pressed="true"]'); return tk && b ? { sl: tk.scrollLeft, cw: tk.clientWidth, sw: tk.scrollWidth, bl: b.getBoundingClientRect().left, br: b.getBoundingClientRect().right, tl: tk.getBoundingClientRect().left, tr: tk.getBoundingClientRect().right } : null; });
  try {
    const vtxt = (pg) => txt(pg, '#vRoom');
    const tapPick = (pg, m) => pg.$eval('#pBase [data-pick="' + m + '"]', (b) => b.click());
    const four = ['40000', '30000', '20000', '10000'];
    const groupOf = (dev) => writes(dev).find((w) => w.ops.some((o) => o.op === 'hanchan_start'));

    // L1 A23 次の半荘の人（リーグの日）：卓の席 t.seats が在れば前の半荘でなくそれ／他の卓の次の席と重なれば人を選ぶ
    if (want('L1')) try { NM = 'L1';
      mkRoom('l1'); mkLeague('l1', { league_id: LID, rules: LR4 });
      seed('l1', [day(S1), tb(T(1), S1, '卓1'), H(U(301), T(1), M.slice(4, 8), [40000, 30000, 20000, 10000]), seats(T(1), M.slice(0, 4))]);
      const A = await device('L1', 'u1', seedOf('u1', 'l1'));
      await openL(A.pg, 'l1'); await A.pg.click('#rAdd'); await A.pg.waitForSelector('[data-c="0"]');
      const t1 = await vtxt(A.pg);
      ok('L1 卓の席（山田…）で開く・前の半荘の人（加藤…）でない', t1.includes(NAMES[0]) && t1.includes(NAMES[3]) && !t1.includes(NAMES[4]), t1.slice(0, 200));
      mkRoom('l1b'); mkLeague('l1b', { league_id: LID, rules: LR4 });
      seed('l1b', [day(S1), tb(T(1), S1, '卓1'), tb(T(2), S1, '卓2'), H(U(302), T(1), M.slice(0, 4), [40000, 30000, 20000, 10000]), seats(T(2), M.slice(3, 7))]);
      const B = await device('L1b', 'u1', seedOf('u1', 'l1b'));
      await openL(B.pg, 'l1b'); await B.pg.click('#rAdd');
      await waitFor(async () => (await has(B.pg, '#pGo')) || (await has(B.pg, '[data-c="0"]')), 8000);
      ok('L1 前の半荘の人（m4）が卓2の席にもいる＝人を選ぶ頁（点の頁へ行かない）', (await has(B.pg, '#pGo')) && !(await has(B.pg, '[data-c="0"]')));
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }

    // L2 A23 L の［人を替える］＝保存の時に同じ組で table_seats（次の半荘も同じ人）
    if (want('L2')) try { NM = 'L2';
      mkRoom('l2'); mkLeague('l2', { league_id: LID, rules: LR4 });
      seed('l2', [day(S1), tb(T(1), S1, '卓1'), seats(T(1), M.slice(0, 4)), H(U(311), T(1), M.slice(0, 4), [40000, 30000, 20000, 10000])]);
      const A = await device('L2', 'u1', seedOf('u1', 'l2'));
      await openL(A.pg, 'l2'); await A.pg.click('#rAdd'); await A.pg.waitForSelector('#ePeople');
      await A.pg.click('#ePeople'); await A.pg.waitForSelector('#pGo');
      ok('L2 L には「この半荘だけ」を出さない', !(await has(A.pg, '#pOnly')));
      await tapPick(A.pg, 'm4'); await tapPick(A.pg, 'm5'); await A.pg.click('#pGo');
      await fill(A.pg, four); await A.pg.waitForSelector('#vRoom .r-top');
      await waitFor(() => !!groupOf('L2'), 8000);
      const g = groupOf('L2');
      const ts = g ? g.ops.filter((o) => o.op === 'table_seats') : [];
      ok('L2 hanchan_start と同じ組で table_seats（山田・鈴木・佐藤・加藤）', ts.length === 1 && ts[0].table_id === T(1) && JSON.stringify(ts[0].seats) === JSON.stringify(['m1', 'm2', 'm3', 'm5']), g && g.ops);
      await waitFor(() => JSON.stringify((DB.get('l2').st.tables.find((t) => t.table_id === T(1)) || {}).seats) === JSON.stringify(['m1', 'm2', 'm3', 'm5']), 5000);
      await A.pg.click('#rAdd'); await A.pg.waitForSelector('[data-c="0"]');
      const t2 = await vtxt(A.pg);
      ok('L2 次の半荘も替えた人（加藤 入り・高橋 無し）', t2.includes(NAMES[4]) && !t2.includes(NAMES[3]), t2.slice(0, 200));
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }

    // L11 4n（T9L）：L の［人を替える］の後、押す前に他の端末が同じ卓で次の回を始めた（手元の写しに在る）＝打ちかけを残して字・送らない
    if (want('L11')) try { NM = 'L11';
      mkRoom('l11'); mkLeague('l11', { league_id: LID, rules: LR4 });
      seed('l11', [day(S1), tb(T(1), S1, '卓1'), seats(T(1), M.slice(0, 4)), H(U(411), T(1), M.slice(0, 4), [40000, 30000, 20000, 10000])]);
      const A = await device('L11', 'u1', seedOf('u1', 'l11'));
      await openL(A.pg, 'l11'); await A.pg.click('#rAdd'); await A.pg.waitForSelector('#ePeople');
      await A.pg.click('#ePeople'); await A.pg.waitForSelector('#pGo');
      await tapPick(A.pg, 'm4'); await tapPick(A.pg, 'm5'); await A.pg.click('#pGo'); await A.pg.waitForSelector('[data-c="0"]');
      seed('l11', [H(U(412), T(1), M.slice(0, 4), [40000, null, null, null])]);
      await A.pg.evaluate(() => window.dispatchEvent(new Event('online')));
      const got = await waitFor(async () => A.pg.evaluate((h) => Object.keys(localStorage).some((k) => (localStorage.getItem(k) || '').includes(h)), U(412)), 8000);
      ok('L11 他の端末の回が手元の写しに入った（押す前）', got >= 0);
      await fill(A.pg, four);
      await waitFor(async () => ((await txt(A.pg, '#eErr')) || '').length > 0, 8000);
      ok('L11 字「他の端末が先に 2回目を始めました。人を替えた回は…」', (await txt(A.pg, '#eErr')) === '他の端末が先に 2回目を始めました。人を替えた回は合わせられないので、‹ で戻って開き直し、もう一度入れてください。', await txt(A.pg, '#eErr'));
      ok('L11 打ちかけが残る（点の頁・打った点）', (await has(A.pg, '[data-c="0"]')) && (await A.pg.inputValue('[data-c="3"]')).replace(/[,\s]/g, '') === '10000', await has(A.pg, '[data-c="0"]'));
      const t3 = await vtxt(A.pg);
      ok('L11 替えた人（加藤）が残る', t3.includes(NAMES[4]) && !t3.includes(NAMES[3]), (t3 || '').slice(0, 200));
      await sleep(500);
      ok('L11 送らない（hanchan_start も table_seats も）', !groupOf('L11') && !writes('L11').some((w) => w.ops.some((o) => o.op === 'table_seats')), writes('L11').map((w) => w.ops.map((o) => o.op)));
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }

    // L3 A23 L でない人の［人を替える］＝その半荘だけ（hint・table_seats を送らない）
    if (want('L3')) try { NM = 'L3';
      mkRoom('l3'); mkLeague('l3', { league_id: LID, rules: LR4 });
      seed('l3', [day(S1), tb(T(1), S1, '卓1'), seats(T(1), M.slice(0, 4)), H(U(321), T(1), M.slice(0, 4), [40000, 30000, 20000, 10000])]);
      const A = await device('L3', 'u2', seedOf('u2', 'l3'));
      await openL(A.pg, 'l3'); await A.pg.click('#rAdd'); await A.pg.waitForSelector('#ePeople');
      await A.pg.click('#ePeople'); await A.pg.waitForSelector('#pGo');
      ok('L3 L でない人には「この半荘だけ」', ((await txt(A.pg, '#pOnly')) || '') === 'この半荘だけ');
      await tapPick(A.pg, 'm4'); await tapPick(A.pg, 'm5'); await A.pg.click('#pGo');
      await fill(A.pg, four); await A.pg.waitForSelector('#vRoom .r-top');
      await waitFor(() => !!groupOf('L3'), 8000);
      const g = groupOf('L3');
      ok('L3 hanchan_start は替えた人・table_seats は送らない', g && g.res && g.res.ok === true && JSON.stringify(g.ops.find((o) => o.op === 'hanchan_start').seats) === JSON.stringify(['m1', 'm2', 'm3', 'm5']) && opsOf('L3', 'table_seats').length === 0, g && { ops: g.ops, res: g.res });
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }

    const settles = (dev) => opsOf(dev, 'settle_snap');
    const atHome = (pg) => { const u = new URL(pg.url()); return u.pathname === '/' || u.pathname === '/index.html'; };
    // L4 LGFIX v4 F1・F5：リーグの日の L の卓の頁＝［対局を中断］も「中断」の字も［精算を見る］も無い・頁の下は［リーグを終了］だけ・押すと［リーグを終了］の確かめ（締めない）
    if (want('L4')) try { NM = 'L4';
      mkRoom('l4'); mkLeague('l4', { league_id: LID, rules: LR4 });
      seed('l4', [day(S1), tb(T(1), S1, '卓1'), seats(T(1), M.slice(0, 4)), H(U(331), T(1), M.slice(0, 4), [40000, 30000, 20000, 10000])]);
      const A = await device('L4', 'u1', seedOf('u1', 'l4'));
      await openL(A.pg, 'l4'); await A.pg.waitForSelector('#rLgEnd'); await sleep(300);
      const v4 = (await vtxt(A.pg)) || '';
      ok('L4 L の卓の頁に［対局を中断］#rEnd・#rLgHint・［精算を見る］#rSeisan が無い（F1・F5）', !(await has(A.pg, '#rEnd')) && !(await has(A.pg, '#rLgHint')) && !(await has(A.pg, '#rSeisan')));
      ok('L4 「中断」「対局終了」「精算を見る」の字が0', !v4.includes('中断') && !v4.includes('対局終了') && !v4.includes('精算を見る'), v4.slice(0, 300));
      const pos4 = await A.pg.evaluate(() => { const xs = [...document.querySelectorAll('#vRoom button, #vRoom .r-mado')]; const i = xs.findIndex((x) => x.id === 'rLgEnd'), m = xs.findIndex((x) => x.classList.contains('r-mado')); return { prev: i > 0 ? xs[i - 1].id : null, i, m }; });
      ok('L4 LGENDPOS［リーグを終了］は［次の対局へ］（無い時は点を入れる釦）のすぐ下・人ごとの札の上', (pos4.prev === 'rNext' || pos4.prev === 'rAdd') && pos4.m > pos4.i && (await txt(A.pg, '#rLgEnd')) === 'リーグを終了', JSON.stringify(pos4));
      await shot(A.pg, 'l4_end');
      await A.pg.click('#rLgEnd'); await A.pg.waitForSelector('#rLgEndAsk'); await sleep(300);
      ok('L4［リーグを終了］＝リーグを終える確かめ（卓を締める確かめでない）・何も送らない', !(await has(A.pg, '#rLgAsk')) && settles('L4').length === 0 && writes('L4').every((w) => !w.ops.some((o) => o.op === 'league_end' || o.op === 'settle_snap')));
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }

    // L5 LGFIX v4 F1（卓2つ）：どの卓を開いても［対局を中断］も卓2つの確かめ（#rLgAsk）も無い・［リーグを終了］の確かめに点がまだの回の行
    if (want('L5')) try { NM = 'L5';
      mkRoom('l5'); mkLeague('l5', { league_id: LID, rules: LR4 });
      seed('l5', [day(S1), tb(T(1), S1, '卓1'), tb(T(2), S1, '卓2'), seats(T(1), M.slice(0, 4)), seats(T(2), M.slice(4, 8)),
        H(U(341), T(1), M.slice(0, 4), [40000, 30000, 20000, 10000]),
        H(U(342), T(2), M.slice(4, 8), [40000, 30000, 20000, 10000]), H(U(343), T(2), M.slice(4, 8), [40000, null, null, null])]);
      const A = await device('L5', 'u1', seedOf('u1', 'l5'));
      await openL(A.pg, 'l5'); await A.pg.waitForSelector('#rLgEnd');
      for (const tid of [T(1), T(2)]) {
        await tapTab(A.pg, tid); await waitFor(async () => (await onTab(A.pg)) === tid, 4000); await sleep(200);
        ok('L5 ' + (tid === T(1) ? '卓1' : '卓2') + '＝［対局を中断］・#rLgAsk・［精算を見る］・「中断」の字が無い', !(await has(A.pg, '#rEnd')) && !(await has(A.pg, '#rLgAsk')) && !(await has(A.pg, '#rLgGo')) && !(await has(A.pg, '#rSeisan')) && !((await vtxt(A.pg)) || '').includes('中断'));
      }
      await A.pg.click('#rLgEnd'); await A.pg.waitForSelector('#rLgEndAsk');
      const q = (await txt(A.pg, '#rLgEndAsk')) || '';
      ok('L5［リーグを終了］の確かめ＝「（日付） 卓2 の…点がまだです」の文と「このまま終えると、リーグの精算は出ません。」・か所の数なし（SETSUMEI v3 N1：卓ごとの「点がまだの回」の行は無い）・「全部の卓を締め」は無い・「日N」なし', q.includes(MDT + ' 卓2 の') && q.includes('点がまだです') && q.includes('このまま終えると、リーグの精算は出ません。') && !q.includes('か所') && !q.includes('点がまだの回が') && !/日d・/.test(q) && !q.includes('全部の卓を締め') && !q.includes('中断'), q);
      await shot(A.pg, 'l5_ask');
      await A.pg.click('#rLgEndNo'); await A.pg.waitForSelector('#rLgEnd'); await sleep(300);
      ok('L5［やめる］＝何も締めない・終えない', settles('L5').length === 0 && !writes('L5').some((w) => w.ops.some((o) => o.op === 'league_end')) && !atHome(A.pg));
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }

    // L6 L でない人：［リーグを終了］も［対局を中断］も［精算を見る］も無い（F5：L でない人もリーグの途中に円を出さない）
    if (want('L6')) try { NM = 'L6';
      mkRoom('l6'); mkLeague('l6', { league_id: LID, rules: LR4 });
      seed('l6', [day(S1), tb(T(1), S1, '卓1'), seats(T(1), M.slice(0, 4)), H(U(351), T(1), M.slice(0, 4), [40000, 30000, 20000, 10000])]);
      const A = await device('L6', 'u2', seedOf('u2', 'l6'));
      await openL(A.pg, 'l6'); await A.pg.waitForSelector('#rAdd'); await sleep(400);
      const v6 = (await vtxt(A.pg)) || '';
      ok('L6 L でない人の卓の頁＝［リーグを終了］・［対局を中断］・［精算を見る］・字が無い', !(await has(A.pg, '#rLgEnd')) && !(await has(A.pg, '#rEnd')) && !(await has(A.pg, '#rSeisan')) && !(await has(A.pg, '#rLgHint')) && !v6.includes('対局終了') && !v6.includes('中断') && !v6.includes('精算を見る'), v6.slice(0, 300));
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }

    // D3 の期待値＝偽の倉庫の st を lib（league-rank.test で期待値を確かめた物）に通した数。画面はその名・pt の並びをそのまま出す
    const fmt = (p) => (p > 0 ? '+' : p < 0 ? '−' : '') + (Math.abs(p) / 10).toFixed(1);
    const want3 = (rid, all) => { const st = clone(DB.get(rid).st); for (const t of st.tables) if (!t.rules) t.rules = LR4; const r = LRK.leagueRank(st, { rank_by: 'pt', complete: true, all: !!all }); return r.ok ? r.rows.map((x) => x.name + ' ' + fmt(all ? x.pt10 : x.han10) + ' ' + x.n) : ['lib ' + r.err]; }; // 直し2（司さん「並べなおせや」）：［合計］は合計の並び // CHIPUCHIWAKE v1.3：［ポイント］（初め）＝han10・［合計］＝pt10・並びはどちらも lib（ポイント）
    const allRows = (pg) => pg.evaluate(() => [...document.querySelectorAll('#tAll tr[data-m]')].map((tr) => { const td = tr.querySelectorAll('td'); return td[0].textContent.replace(/^\d+/, '') + ' ' + td[1].textContent + ' ' + td[2].textContent; }));
    const d3Seed = (rid) => { mkRoom(rid); mkLeague(rid, { league_id: LID, rules: LR4 });
      seed(rid, [day(S1), tb(T(1), S1, '卓1'), tb(T(2), S1, '卓2'), seats(T(1), M.slice(0, 4)), seats(T(2), M.slice(4, 8)),
        H(U(361), T(1), M.slice(0, 4), [40000, 30000, 20000, 10000]), H(U(362), T(1), M.slice(0, 4), [10000, 20000, 30000, 40000]),
        H(U(363), T(2), M.slice(4, 8), [45000, 25000, 20000, 10000])]); };
    /* 5w：倉庫が 5w を当て済み（卓に kai の鍵）の形を写す＝今の卓に kai:1（後の table_add は lib が kai:1 を付ける） */
    const kaiOn = (rid) => { const R = DB.get(rid); for (const t of R.st.tables) if (t.kai === undefined) t.kai = 1; R.read_ver++; };
    const NX = (tid, kai) => ({ op: 'table_next', table_id: tid, kai });
    const dbKai = (rid, tid) => (DB.get(rid).st.tables.find((t) => t.table_id === tid) || {}).kai;
    const hKai = (rid, hid) => { const h = DB.get(rid).st.hanchans.find((x) => x.hanchan_id === hid); return h ? (h.kai === undefined ? 1 : h.kai) : null; };
    const names = (ms) => ms.map((m) => NAMES[M.indexOf(m)]);
    const heads = (pg) => pg.evaluate(() => [...document.querySelectorAll('#vRoom .r-hyou thead th')].slice(1).map((e) => e.textContent));
    const nos = (pg) => pg.evaluate(() => [...document.querySelectorAll('#vRoom .r-hyou .r-no')].map((e) => e.textContent));
    const rkNos = (pg) => pg.evaluate(() => [...document.querySelectorAll('#rRirekiPg .r-rk-kai')].map((k) => k.dataset.kai + ':' + [...k.querySelectorAll('.r-rk-t')].map((t) => t.textContent + '=' + [...(t.nextElementSibling ? t.nextElementSibling.querySelectorAll('.r-no') : [])].map((b) => b.textContent).join(',')).join('|')));
    const tcNames = (pg) => pg.evaluate(() => [...document.querySelectorAll('#tTables .r-tc-t [data-tk]')].map((e) => e.textContent));
    const tcRows = (pg, i) => pg.evaluate((k) => { const tb = document.querySelectorAll('#tTables table')[k]; return tb ? [...tb.querySelectorAll('tr[data-m]')].map((e) => e.dataset.m) : null; }, i);
    // 計＝行の和（人ごと）：tbody の各行の人の列（td の中の数）と tfoot の計を比べる
    const keiCheck = (pg) => pg.evaluate(() => {
      const num = (s) => { const t = String(s || '').replace(/[−–]/g, '-').replace(/[^\d.\-]/g, ''); return t === '' || t === '-' ? null : Number(t); };
      const tb = document.querySelector('#vRoom .r-hyou'); if (!tb) return { ok: false, why: 'no table' };
      const rows = [...tb.querySelectorAll('tbody tr')].map((tr) => [...tr.querySelectorAll('td')].map((td) => num((td.querySelector('b') || td).textContent)));
      const kei = [...tb.querySelectorAll('tfoot td')].map((td) => num(td.textContent));
      const sum = kei.map((_, i) => Math.round(rows.reduce((a, r) => a + (r[r.length - kei.length + i] || 0), 0) * 10) / 10);
      return { ok: kei.length > 0 && rows.length > 0 && JSON.stringify(sum) === JSON.stringify(kei), sum, kei, rows };
    });
    const d3SeedK = (rid) => { mkRoom(rid); mkLeague(rid, { league_id: LID, rules: LR4 });
      seed(rid, [day(S1), tb(T(1), S1, '卓1'), tb(T(2), S1, '卓2'), seats(T(1), M.slice(0, 4)), seats(T(2), M.slice(4, 8))]); kaiOn(rid);
      seed(rid, [H(U(361), T(1), M.slice(0, 4), [40000, 30000, 20000, 10000]), NX(T(1), 2), H(U(362), T(1), M.slice(0, 4), [10000, 20000, 30000, 40000]),
        H(U(363), T(2), M.slice(4, 8), [45000, 25000, 20000, 10000])]); };
    // L7 D3［途中経過］：卓の頁の右上に釦・全体の順位（lib の数）→卓ごとの順位（今の日の卓1・卓2）・他の端末の書きで1秒未満に変わる
    //   5w §4：卓ごとに［N回戦 ▾］（その卓の回戦が2つ以上の時だけ・初めはその卓の今の回戦）・どの卓も出る（回戦＝倉庫の kai）
    if (want('L7')) try { NM = 'L7';
      d3SeedK('l7');
      const A = await device('L7', 'u2', seedOf('u2', 'l7'));
      await openL(A.pg, 'l7'); await A.pg.waitForSelector('#rTochu');
      await A.pg.click('#rTochu'); await A.pg.waitForSelector('#tAll');
      ok('L7 題は「途中経過」', (await title(A.pg)) === '途中経過');
      const w1 = want3('l7'), g1 = await allRows(A.pg);
      ok('L7 全体の順位＝lib の並び・pt・半荘の数（8人）', JSON.stringify(g1) === JSON.stringify(w1) && g1.length === 8, { g1, w1 });
      ok('L7 見出し（ポイント・3半荘）・列＝順位 ポイント 半荘・［ポイント］が押された形', ((await txt(A.pg, '#tAll .r-tc-h')) || '').includes('（ポイント・3半荘）') && JSON.stringify(await A.pg.evaluate(() => [...document.querySelectorAll('#tAll th')].map((e) => e.textContent))) === JSON.stringify(['順位', 'ポイント', '半荘']) && (await A.pg.$eval('#tRkv [data-rkv="han"]', (e) => e.getAttribute('aria-pressed'))) === 'true', await txt(A.pg, '#tAll .r-tc-h'));
      const tk = await tcNames(A.pg);
      ok('L7 5w §4 どの卓も出る（卓1・卓2）・卓1 は［回戦 ▾］初めは今の回戦（2）・回戦1つの卓2 は ▾ なし', JSON.stringify(tk) === JSON.stringify(['卓1', '卓2']) && (await A.pg.$eval('[data-tkai="' + T(1) + '"]', (e) => e.value)) === '2' && !(await has(A.pg, '[data-tkai="' + T(2) + '"]')), tk);
      const t1 = await A.pg.evaluate(() => { const tb = document.querySelectorAll('#tTables table')[0]; return tb ? [...tb.querySelectorAll('th')].map((e) => e.textContent) : null; });
      ok('L7 卓1 の表＝順位・pt だけ（チップ等の列は無い）', JSON.stringify(t1) === JSON.stringify(['順位', 'pt']), t1);
      ok('L7 卓1 の2回戦＝2回戦の半荘だけの順位（高橋が1位）', (await tcRows(A.pg, 0))[0] === M[3], await tcRows(A.pg, 0));
      await A.pg.selectOption('[data-tkai="' + T(1) + '"]', '1'); await sleep(200);
      ok('L7 卓1 で1回戦を選ぶ＝1回戦の順位（山田が1位）・卓2 はそのまま', (await tcRows(A.pg, 0))[0] === M[0] && JSON.stringify(await tcNames(A.pg)) === JSON.stringify(['卓1', '卓2']) && (await tcRows(A.pg, 1))[0] === M[4], [await tcRows(A.pg, 0), await tcRows(A.pg, 1)]);
      ok('L7 赤帯（入っていない物）を出さない', !((await vtxt(A.pg)) || '').includes('入っていない物'));
      ok('L7 YOMENAI 全部数えた日は下の1行を出さない', !(await has(A.pg, '#tSkip')) && !(await has(A.pg, '[data-tskip]')));
      await shot(A.pg, 'l7_tochu');
      seedAs('l7', 'u1', [H(U(364), T(2), M.slice(4, 8), [10000, 20000, 30000, 40000])]);
      const t0 = Date.now(); await aizu(A.pg, 'l7');
      const w2 = want3('l7');
      const ms = await waitFor(async () => JSON.stringify(await allRows(A.pg)) === JSON.stringify(w2), 3000, 50);
      ok('L7 他の端末の書き（合図）で途中経過が変わる・1秒未満', ms >= 0 && Date.now() - t0 < 1000 + 200 && JSON.stringify(w2) !== JSON.stringify(w1), { ms, w2 });
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }

    // L7U CHIPUCHIWAKE v1.2（12-14 司さん「順位はポイントだけで」）：合計の並びとポイントの並びが違う日＝画面の全体の順位はポイントの並び・3つの数は lib の期待値
    if (want('L7U')) try { NM = 'L7U';
      d3Seed('l7u');
      seed('l7u', [{ op: 'extra_add', table_id: T(2), member_id: M[7], kind: 'chip', add: 20 }, { op: 'extra_add', table_id: T(2), member_id: M[4], kind: 'chip', add: -20 }]); // 卓2 の最下位に +20枚（1枚 2pt＝+40pt）・1位に −20枚
      const A = await device('L7U', 'u2', seedOf('u2', 'l7u'));
      await openL(A.pg, 'l7u'); await A.pg.waitForSelector('#rTochu');
      await A.pg.click('#rTochu'); await A.pg.waitForSelector('#tAll');
      const st = clone(DB.get('l7u').st); for (const t of st.tables) if (!t.rules) t.rules = LR4;
      const r = LRK.leagueRank(st, { rank_by: 'pt', complete: true });
      const byPt = r.ok ? r.rows.slice().filter((x) => x.n > 0).sort((a, b) => b.pt10 - a.pt10).map((x) => x.member_id) : null, byHan = r.ok ? r.rows.filter((x) => x.n > 0).map((x) => x.member_id) : null;
      ok('L7U 種の形＝合計の並びとポイントの並びが違う（試験の前提）', r.ok && JSON.stringify(byPt) !== JSON.stringify(byHan) && r.rows.find((x) => x.member_id === M[7]).extra10 === 400, { byPt, byHan });
      const ids = () => A.pg.evaluate(() => [...document.querySelectorAll('#tAll tr[data-m]')].map((tr) => tr.dataset.m));
      const g = await allRows(A.pg), w = want3('l7u'), gm = await ids();
      ok('L7U 初めは［ポイント］＝ポイントの並び（合計の並びでない）・数はポイント＝lib', JSON.stringify(g) === JSON.stringify(w) && JSON.stringify(gm) === JSON.stringify(byHan), { g, w, gm, byHan });
      // CHIPUCHIWAKE 直し2（12-14 コンサル）：卓ごと＝［ポイント］は回戦の pt・［合計］は卓まるごと lib tableRank の pt10（チップ込み）・見出しは今見せている数の名
      const tcAll = () => A.pg.evaluate(() => [...document.querySelectorAll('#tTables .r-tc-t')].map((t) => { const tb = t.nextElementSibling.querySelector('table'); return { hd: t.querySelector('[data-tk]').dataset.tk, th: [...tb.querySelectorAll('th')].map((e) => e.textContent), sel: !!t.querySelector('select'), rows: [...tb.querySelectorAll('tr[data-m]')].map((tr) => tr.dataset.m + ' ' + tr.querySelectorAll('td')[1].textContent) }; }));
      const h1 = await txt(A.pg, '#tAll .r-tc-h'), tg1 = await tcAll();
      ok('L7U 直し2［ポイント］＝見出し（ポイント・3半荘）・卓ごとの列の頭 pt', (h1 || '').includes('（ポイント・3半荘）') && tg1.length === 2 && tg1.every((x) => JSON.stringify(x.th) === JSON.stringify(['順位', 'pt'])), { h1, tg1 });
      await shot(A.pg, 'l7u_tochu_pt');
      await A.pg.click('#tRkv [data-rkv="all"]'); await sleep(100);
      const g2 = await allRows(A.pg), w2 = want3('l7u', true), gm2 = await ids(), th2 = await A.pg.evaluate(() => [...document.querySelectorAll('#tAll th')].map((e) => e.textContent));
      ok('L7U［合計］＝合計で並べ直す（並びがポイントと違う＝byPt）・数は lib・列の頭「合計」・［合計］が押された形', JSON.stringify(g2) === JSON.stringify(w2) && JSON.stringify(g2) !== JSON.stringify(g) && JSON.stringify(gm2) === JSON.stringify(byPt) && JSON.stringify(gm2) !== JSON.stringify(gm) && JSON.stringify(th2) === JSON.stringify(['順位', '合計', '半荘']) && (await A.pg.$eval('#tRkv [data-rkv="all"]', (e) => e.getAttribute('aria-pressed'))) === 'true', { g2, w2, gm2, th2 });
      const h2 = await txt(A.pg, '#tAll .r-tc-h'), tg2 = await tcAll();
      const tw2 = tg2.map((x) => { const q = LRK.tableRank(st, x.hd, { all: true }); return q.ok ? q.rows.map((y) => y.member_id + ' ' + fmt(y.pt10)) : ['lib ' + q.err]; });
      ok('L7U 直し2［合計］＝見出し（合計・3半荘）・卓ごとの列の頭「合計」・数は lib tableRank の pt10・卓2 はポイントと違う（チップ込み）', (h2 || '').includes('（合計・3半荘）') && tg2.length === 2 && tg2.every((x, i) => JSON.stringify(x.th) === JSON.stringify(['順位', '合計']) && !x.sel && JSON.stringify(x.rows) === JSON.stringify(tw2[i])) && JSON.stringify(tg2.map((x) => x.rows)) !== JSON.stringify(tg1.map((x) => x.rows)), { h2, tg2, tw2 });
      await shot(A.pg, 'l7u_tochu_all');
      await A.pg.click('#tRkv [data-rkv="han"]'); await sleep(100);
      ok('L7U［ポイント］に戻す＝初めと同じ', JSON.stringify(await allRows(A.pg)) === JSON.stringify(g), await allRows(A.pg));
      ok('L7U 直し2［ポイント］に戻す＝見出しと卓ごとも初めと同じ', (await txt(A.pg, '#tAll .r-tc-h')) === h1 && JSON.stringify(await tcAll()) === JSON.stringify(tg1), await txt(A.pg, '#tAll .r-tc-h'));
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }

    // L7S YOMENAI（12-15 コンサルの止め）：リーグの全体の順位・卓ごとの順位も、数えなかった半荘・合わないチップを表の下に1行（表は出したまま）
    if (want('L7S')) try { NM = 'L7S';
      d3SeedK('l7s');
      seed('l7s', [H(U(365), T(2), M.slice(4, 8), [40000, 30000, 20000, 9000]), { op: 'extra_add', table_id: T(2), member_id: M[4], kind: 'chip', add: 10 }]); // 卓2 に素点の合計 99000 の半荘・チップ +10 だけ
      const A = await device('L7S', 'u2', seedOf('u2', 'l7s'));
      await openL(A.pg, 'l7s'); await A.pg.waitForSelector('#rTochu');
      await A.pg.click('#rTochu'); await A.pg.waitForSelector('#tAll');
      const st = clone(DB.get('l7s').st); for (const t of st.tables) if (!t.rules) t.rules = LR4;
      const r = LRK.leagueRank(st, { rank_by: 'pt', complete: true });
      ok('L7S 前提＝lib が卓2 の sum と extras を skipped に積む', r.ok && JSON.stringify(r.skipped.map((x) => x.table_id + ' ' + (x.what === 'hanchan' ? x.why : x.what))) === JSON.stringify([T(2) + ' sum', T(2) + ' extras']), r.skipped);
      const BAD = '1半荘が読めません・合計は確定していません', EX = 'チップ等の合計が合いません・合計は確定していません';
      const sk = () => A.pg.evaluate((t2) => ({ all: (document.querySelector('#tAll #tSkip') || {}).textContent || null, n: document.querySelectorAll('#tAll tr[data-m]').length, t: [...document.querySelectorAll('[data-tskip]')].map((e) => e.dataset.tskip + ' ' + e.textContent), t2 }), T(2));
      const k1 = await sk();
      ok('L7S［ポイント］＝全体の表は8人のまま・下に「1半荘が読めません・合計は確定していません」・卓ごとは卓2 の下だけ同じ1行（チップの行は無い）', k1.n === 8 && k1.all === BAD && JSON.stringify(k1.t) === JSON.stringify([T(2) + ' ' + BAD]), k1);
      await A.pg.click('#tRkv [data-rkv="all"]'); await sleep(150);
      const k2 = await sk();
      ok('L7S［合計］＝全体も卓2 もチップ等の行が足される', k2.all === BAD + EX && JSON.stringify(k2.t) === JSON.stringify([T(2) + ' ' + BAD + EX]), k2);
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }

    // L8 D3 読めない時（fail-closed）：数を1つも出さず「全部読めていません」＋［もう一度］→ since を付けずに読んで戻る
    if (want('L8')) try { NM = 'L8';
      d3Seed('l8');
      const A = await device('L8', 'u2', seedOf('u2', 'l8'));
      await openL(A.pg, 'l8'); await A.pg.click('#rTochu'); await A.pg.waitForSelector('#tAll');
      ctl('L8').forceRead = [{ ok: false, err: 'busy' }, { ok: false, err: 'busy' }, { ok: false, err: 'busy' }, { ok: false, err: 'busy' }, { ok: false, err: 'busy' }, { ok: false, err: 'busy' }];
      await aizu(A.pg, 'l8');
      const gone = await waitFor(async () => (await has(A.pg, '#tUnloaded')) && !(await has(A.pg, '#tAll')), 4000, 50);
      ok('L8 読めなかった＝数を出さず「リーグの記録を全部読めていません」', gone >= 0 && ((await txt(A.pg, '#tUnloaded')) || '').includes('リーグの記録を全部読めていません'));
      ctl('L8').forceRead = [];
      const n0 = LOG.filter((x) => x.dev === 'L8' && x.fn === 'mj_read').length;
      ok('L8［もう一度］が在る', await has(A.pg, '#tAgain'));
      await aizu(A.pg, 'l8'); // 次の合図の読み＝読めていない間は since を付けない（付けると same で戻らない）
      const back = await waitFor(async () => JSON.stringify(await allRows(A.pg)) === JSON.stringify(want3('l8')), 5000, 50);
      const after = LOG.filter((x) => x.dev === 'L8' && x.fn === 'mj_read').slice(n0);
      ok('L8 読めていない間の読みは since を付けず、数に戻る', back >= 0 && after.length > 0 && after.every((x) => x.args.since === undefined), { back, after: after.map((x) => x.args) });
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }

    // L9 5w §3（5w_sadame_v3 v3.6）：リーグの日の卓＝普通の対局と同じ（今の回戦の半荘を全部の行・計＝和・▾ なし）＋［次の対局へ］（L だけ）
    //   押す→人を選ぶ（他の卓の人に赤い1行・止めない）→［始める］で [table_next, table_seats（替えた時だけ）] を直送→新しい回戦の空の表・「2回戦 1回目の点を入れる」→入れると kai 2
    // L9b LGSEATMARK（12-11 司さん「1卓を選んだ人が分かるように・誰が残っとるか誰が何卓におるか分かりやすく」）：リーグの日の人を選ぶ頁で、他の卓（3人の卓も）に今座っている人の札に「卓n」・地の色が空いている人と違う・押せる。
    //   他の端末がその卓の人を替えた（合図）＝打ちかけの名前を消さずに札の印と赤い1行が1秒未満で替わる
    if (want('L9b')) try { NM = 'L9b';
      const P = M.slice(0, 4), K2 = [M[4], M[5], M[6]], K2b = [M[3], M[5], M[6]];
      mkRoom('l9b'); mkLeague('l9b', { league_id: LID, rules: LR4, rules_alt: LR3 });
      seed('l9b', [day(S1), tb(T(1), S1, '卓1'), tb(T(2), S1, '卓2', true), seats(T(1), P), seats(T(2), K2)]); kaiOn('l9b');
      seed('l9b', [H(U(395), T(1), P, [40000, 30000, 20000, 10000]), H(U(396), T(2), K2, [45000, 35000, 25000]), seats(T(2), K2b)]);
      const A = await device('L9b', 'u2', seedOf('u2', 'l9b')); // LGTAKUWAKE：L の人は1枚の頁＝卓ごとの頁の印は L でない人（卓の端末）で数える
      await openL(A.pg, 'l9b'); await A.pg.waitForSelector('#rAdd');
      await A.pg.click('#rAdd'); await A.pg.waitForSelector('#pGo'); // 卓1の席に卓2の高橋が重なる＝点の頁へ行かず人を選ぶ
      for (const m of P) await tapPick(A.pg, m); // 前の4人を押した形（前の［次の対局へ］の頁と同じ初め）
      const marks = () => A.pg.evaluate(() => Object.fromEntries([...document.querySelectorAll('#pBase [data-pick]')].map((b) => [b.dataset.pick, b.dataset.at || ''])));
      const look = () => A.pg.evaluate(() => [...document.querySelectorAll('#pBase [data-pick]')].map((b) => { const cs = getComputedStyle(b), be = getComputedStyle(b, '::before'); return { m: b.dataset.pick, bg: cs.backgroundColor, tag: be.content, h: b.getBoundingClientRect().height, name: b.textContent }; }));
      const m1 = await marks();
      ok('L9b 他の卓（3人の卓2）に座る3人の札に「卓2」・空いている人（加藤・松本）と卓1の人には無い', m1[M[3]] === '卓2' && m1[M[5]] === '卓2' && m1[M[6]] === '卓2' && m1[M[4]] === '' && m1[M[7]] === '' && m1[M[0]] === '' && m1[M[1]] === '' && m1[M[2]] === '', m1);
      const lk = await look(), by = (m) => lk.find((x) => x.m === m);
      ok('L9b 印の札は字「卓2」が見える・空いている人と地の色が違う・押した札（高橋）は紺のまま・名前の字は替わらない・高さ36以上', by(M[5]).tag === '"卓2"' && by(M[5]).bg !== by(M[4]).bg && by(M[3]).bg !== by(M[5]).bg && by(M[5]).name === NAMES[5] && lk.every((x) => x.h >= 36), lk);
      ok('L9b 赤い1行は今まで通り（押した高橋が卓2）', ((await txt(A.pg, '#pElse')) || '') === NAMES[3] + 'さんは卓2にいます', await txt(A.pg, '#pElse'));
      await A.pg.fill('#pNew', 'たなか');
      seedAs('l9b', 'u1', [seats(T(2), K2)]); // 他の端末が卓2を 加藤・中村・渡辺 に替えた（高橋が空く）
      const t0 = Date.now(); await aizu(A.pg, 'l9b');
      const ms = await waitFor(async () => { const m = await marks(); return m[M[3]] === '' && m[M[4]] === '卓2' && !(await has(A.pg, '#pElse')); }, 3000, 20);
      ok('L9b 他の端末の書き（合図）で札の印と赤い1行が替わる・1秒未満', ms >= 0 && Date.now() - t0 < 1000, { ms, all: Date.now() - t0, m: await marks() });
      ok('L9b 塗り直しで打ちかけの名前・押した人は消えない', (await A.pg.inputValue('#pNew')) === 'たなか' && (await A.pg.evaluate(() => [...document.querySelectorAll('#pBase [data-pick][aria-pressed="true"]')].length)) === 4);
      await A.pg.fill('#pNew', ''); await tapPick(A.pg, M[3]); await tapPick(A.pg, M[4]);
      ok('L9b 印の人（加藤・卓2）も押せる・赤い1行', ((await txt(A.pg, '#pElse')) || '') === NAMES[4] + 'さんは卓2にいます' && !(await A.pg.$eval('#pGo', (b) => b.disabled)), await txt(A.pg, '#pElse'));
      await shot(A.pg, 'l9b_seatmark');
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }
    if (want('L9')) try { NM = 'L9';
      const P = M.slice(0, 4), P2 = [M[0], M[1], M[2], M[4]], Q = [M[3], M[5], M[6], M[7]];
      mkRoom('l9'); mkLeague('l9', { league_id: LID, rules: LR4 });
      seed('l9', [day(S1), tb(T(1), S1, '卓1'), tb(T(2), S1, '卓2'), seats(T(1), P), seats(T(2), M.slice(4, 8))]); kaiOn('l9');
      seed('l9', [H(U(391), T(1), P, [40000, 30000, 20000, 10000]), H(U(392), T(1), P, [10000, 20000, 30000, 40000]), H(U(393), T(1), P, [30000, 40000, 10000, 20000]),
        H(U(394), T(2), M.slice(4, 8), [40000, 30000, 20000, 10000]), seats(T(2), Q)]);
      const C = await device('L9c', 'u2', seedOf('u2', 'l9'));
      await openL(C.pg, 'l9'); await C.pg.waitForSelector('#rAdd');
      ok('L9 L でない人：［次の対局へ］は無い・釦は「4回目の点を入れる」', !(await has(C.pg, '#rNext')) && (await txt(C.pg, '#rAdd')) === '4回目の点を入れる', await txt(C.pg, '#rAdd'));
      ok('L9 同じ4人で3半荘＝表に3行（1回・2回・3回）・頭は4人・▾ も回戦の見出しも無い', JSON.stringify(await nos(C.pg)) === JSON.stringify(['1回', '2回', '3回']) && JSON.stringify(await heads(C.pg)) === JSON.stringify(names(P)) && !(await has(C.pg, '#vRoom select')) && !(await has(C.pg, '.r-kai-h')), [await nos(C.pg), await heads(C.pg)]);
      const kc = await keiCheck(C.pg);
      ok('L9 計＝3行の和（人ごと）', kc.ok, kc);
      const A = await device('L9', 'u1', seedOf('u1', 'l9'));
      await openL(A.pg, 'l9'); await A.pg.waitForSelector('#rNext');
      ok('L9 L：［次の対局へ］が入れる釦の下・押せる・釦は「4回目の点を入れる」', (await txt(A.pg, '#rNext')) === '次の対局へ' && !(await A.pg.$eval('#rNext', (b) => b.disabled)) && (await A.pg.evaluate(() => { const a = document.querySelector('#rAdd'), b = document.querySelector('#rNext'); return !!a && !!b && !!(a.compareDocumentPosition(b) & 4); })) && (await txt(A.pg, '#rAdd')) === '4回目の点を入れる', await txt(A.pg, '#rAdd'));
      await shot(A.pg, 'l9_same4');
      const w0 = writes('L9').length;
      await A.pg.click('#rNext'); await A.pg.waitForSelector('#pLwGo');
      const lwRows = () => A.pg.evaluate(() => [...document.querySelectorAll('#pLwList li')].map((l) => [...l.querySelectorAll('[data-lwout]')].map((b) => b.dataset.lwout)));
      ok('L9 押す＝1枚の頁「2回戦の人を選ぶ」・卓1＝今の席の4人・卓2＝卓2の今の席・［対局を始める］が押せる・何も送らない', (await title(A.pg)) === '2回戦の人を選ぶ' && JSON.stringify(await lwRows()) === JSON.stringify([P, Q]) && !(await A.pg.$eval('#pLwGo', (b) => b.disabled)) && writes('L9').length === w0, [await title(A.pg), await lwRows()]);
      await A.pg.$eval('#pLwList [data-lwout="' + M[3] + '"][data-from="' + T(1) + '"]', (b) => b.click()); await tapPick(A.pg, M[4]);
      ok('L9 卓1の高橋を押す＝外れる・加藤を押す＝卓1へ・何も送らない', JSON.stringify((await lwRows())[0]) === JSON.stringify(P2) && writes('L9').length === w0, await lwRows());
      await A.pg.click('#pLwGo');
      await waitFor(() => opsOf('L9', 'table_next').length > 0, 5000);
      const g = writes('L9').find((w) => w.ops.some((o) => o.op === 'table_next'));
      ok('L9［対局を始める］＝1組 [table_next{卓1, kai 2}, table_seats{卓1, 替えた4人}, table_next{卓2, kai 2}]（卓2は人が同じ＝席は送らない）・ok', !!g && JSON.stringify(g.ops) === JSON.stringify([{ op: 'table_next', table_id: T(1), kai: 2 }, { op: 'table_seats', table_id: T(1), seats: P2 }, { op: 'table_next', table_id: T(2), kai: 2 }]) && g.res && g.res.ok === true && dbKai('l9', T(2)) === 2, g);
      await waitFor(async () => (await txt(A.pg, '#rAdd')) === '2回戦 1回目の点を入れる', 5000);
      ok('L9 卓の頁＝新しい回戦の空の表（頭＝選んだ人・行なし）・釦は「2回戦 1回目の点を入れる」・倉庫の kai 2', (await txt(A.pg, '#rAdd')) === '2回戦 1回目の点を入れる' && JSON.stringify(await heads(A.pg)) === JSON.stringify(names(P2)) && (await nos(A.pg)).length === 0 && dbKai('l9', T(1)) === 2, [await txt(A.pg, '#rAdd'), await heads(A.pg), await nos(A.pg), dbKai('l9', T(1))]);
      ok('L9 空の回戦は［次の対局へ］を押せない', await A.pg.$eval('#rNext', (b) => b.disabled));
      // RIREKI（12-13 司さん「［対局履歴］釦・1回戦に2卓あるならその履歴（何卓でも）を中で見れる」）：卓の頁は今の回戦だけ・前の回戦は［対局履歴］から見て直す
      ok('L9 RIREKI 卓の頁に前の回戦の表は出さない・［対局履歴］釦が日付の行の右', !(await A.pg.$('#rKaiMae')) && !!(await A.pg.$('.r-top #rRireki')) && (await txt(A.pg, '#rRireki')) === '対局履歴', await txt(A.pg, '#rRireki'));
      await A.pg.setViewportSize({ width: 280, height: 653 }); await A.pg.waitForTimeout(400); // RIREKI 直し：幅を変えずに開いた時も表の数と頭の名前を合わせる（hyouAll）
      await A.pg.click('#rRireki'); await A.pg.waitForSelector('#rRirekiPg');
      { const rkFit = () => A.pg.evaluate(() => [...document.querySelectorAll('#rRirekiPg table.r-hyou')].map((t) => (t.classList.contains('r-stk') ? 's' : 't') + [...t.querySelectorAll('thead .nm, td b, td small')].map((e) => getComputedStyle(e).fontSize).join()).join('|')); const f0 = await rkFit(); await A.pg.evaluate(() => window.dispatchEvent(new Event('resize'))); await A.pg.waitForTimeout(400); const f1 = await rkFit();
        ok('L9 RIREKI 280 で開いた時の表（縦の形・字の大きさ）＝幅が変わって合わせ直した後と同じ', !!f0 && f0 === f1, [f0, f1]); }
      await A.pg.setViewportSize({ width: 390, height: 844 }); await A.pg.waitForTimeout(400);
      ok('L9 RIREKI 押す＝頁「対局履歴」・1回戦に卓1（1回・2回・3回）と卓2の表・2回戦は半荘なし＝出さない', (await title(A.pg)) === '対局履歴' && JSON.stringify(await A.pg.evaluate(() => [...document.querySelectorAll('#rRirekiPg .r-kai-h')].map((e) => e.textContent))) === JSON.stringify(['1回戦']) && (await rkNos(A.pg))[0].startsWith('1:卓1=1回,2回,3回|卓2='), await rkNos(A.pg));
      await A.pg.click('#rRirekiPg .r-no[data-h="' + U(391) + '"]'); await A.pg.waitForSelector('[data-c="0"]');
      ok('L9 RIREKI 卓1の1回を押す＝直す頁・戻る釦は「対局履歴」', ((await title(A.pg)) || '').includes('直す') && ((await txt(A.pg, '#barBack')) || '').includes('対局履歴'), [await title(A.pg), await txt(A.pg, '#barBack')]);
      await put(A.pg, 0, 39000); await put(A.pg, 1, 31000); await kpk(A.pg, 'ok'); await A.pg.click('#eOk');
      await waitFor(() => opsOf('L9', 'cell_set').length >= 2, 5000);
      const kcs = opsOf('L9', 'cell_set');
      ok('L9 RIREKI［直す］＝その半荘へ cell_set 2つ（39000・31000）・ok', kcs.length === 2 && kcs.every((o) => o.hanchan_id === U(391)) && kcs.map((o) => o.value).join() === '39000,31000' && writes('L9').filter((w) => w.ops.some((o) => o.op === 'cell_set')).every((w) => w.res && w.res.ok === true), kcs);
      await A.pg.waitForSelector('#rRirekiPg');
      ok('L9 RIREKI 直した後は対局履歴へ戻る・直した点（39,000）', (await title(A.pg)) === '対局履歴' && (await A.pg.$eval('#rRirekiPg', (e) => e.textContent)).includes('39,000'), await title(A.pg));
      await A.pg.click('#barBack'); await A.pg.waitForSelector('#rAdd');
      ok('L9 RIREKI ‹ 対局＝卓の頁（今の回戦は空のまま）', (await txt(A.pg, '#rAdd')) === '2回戦 1回目の点を入れる' && (await nos(A.pg)).length === 0, await txt(A.pg, '#rAdd'));
      await shot(A.pg, 'l9_next');
      await A.pg.click('#rAdd'); await A.pg.waitForSelector('[data-c="0"]');
      ok('L9 点の頁の題＝「2回戦 1回目の点を入れる」', (await title(A.pg)) === '2回戦 1回目の点を入れる', await title(A.pg));
      await fill(A.pg, four);
      await waitFor(() => opsOf('L9', 'hanchan_start').length > 0, 5000);
      const hs = opsOf('L9', 'hanchan_start')[0];
      ok('L9 入れた半荘＝hanchan_start に kai 2・倉庫で2回戦', !!hs && hs.kai === 2 && hKai('l9', hs.hanchan_id) === 2, hs);
      await waitFor(async () => (await txt(A.pg, '#rAdd')) === '2回戦 2回目の点を入れる', 5000);
      ok('L9 表＝2回戦の1行だけ（1回）・釦は「2回戦 2回目の点を入れる」・［次の対局へ］がまた押せる', JSON.stringify(await nos(A.pg)) === JSON.stringify(['1回']) && (await txt(A.pg, '#rAdd')) === '2回戦 2回目の点を入れる' && !(await A.pg.$eval('#rNext', (b) => b.disabled)), [await nos(A.pg), await txt(A.pg, '#rAdd')]);
      await tapTab(A.pg, T(2)); await waitFor(async () => (await onTab(A.pg)) === T(2), 4000);
      ok('L9 卓2も一緒に2回戦＝「2回戦 1回目の点を入れる」・空の回戦は［次の対局へ］を押せない', (await txt(A.pg, '#rAdd')) === '2回戦 1回目の点を入れる' && (await has(A.pg, '#rNext')) && (await A.pg.$eval('#rNext', (b) => b.disabled)), await txt(A.pg, '#rAdd'));
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }

    // L10 A25 卓を消す・戻す：L だけ・卓が1つの日は出さない・点が在れば1回確かめ・［やめる］は送らない・消すと途中経過から外れ、頁の下の［戻す］で戻る
    if (want('L10')) try { NM = 'L10';
      mkRoom('l10a'); mkLeague('l10a', { league_id: LID, rules: LR4 });
      seed('l10a', [day(S1), tb(T(1), S1, '卓1'), seats(T(1), M.slice(0, 4)), H(U(401), T(1), M.slice(0, 4), [40000, 30000, 20000, 10000])]);
      const O = await device('L10o', 'u1', seedOf('u1', 'l10a'));
      await openL(O.pg, 'l10a'); await O.pg.waitForSelector('#rAdd');
      ok('L10 卓が1つの日は［この卓を消す］を出さない', !(await has(O.pg, '#rTkDel')));
      d3Seed('l10');
      const C = await device('L10c', 'u2', seedOf('u2', 'l10'));
      await openL(C.pg, 'l10'); await C.pg.waitForSelector('#rAdd');
      ok('L10 L でない人には［この卓を消す］を出さない', !(await has(C.pg, '#rTkDel')));
      const A = await device('L10', 'u1', seedOf('u1', 'l10'));
      await openL(A.pg, 'l10'); await A.pg.waitForSelector('#rTaku');
      await tapTab(A.pg, T(2)); await waitFor(async () => (await onTab(A.pg)) === T(2), 4000);
      await A.pg.waitForSelector('#rTkDel');
      ok('L10 LEAGUE-SHUURYOU §3［…］は無い・［この卓を消す］は［＋卓］のすぐ右に固定', !(await has(A.pg, '#rTkMore')) && (await A.pg.evaluate(() => { const b = document.querySelector('#rTkDel'); const p = b && b.previousElementSibling; return !!p && p.id === 'rTakuAdd' && !!b.parentElement && b.parentElement.classList.contains('r-tk-end') && !!b.parentElement.parentElement && b.parentElement.parentElement.id === 'rTaku'; })));
      await shot(A.pg, 'l10_menu');
      ok('L10 釦の字＝「消す」（TKDEL・12-06 KESU）', (await txt(A.pg, '#rTkDel')) === '消す', await txt(A.pg, '#rTkDel'));
      const w0 = writes('L10').length;
      await A.pg.click('#rTkDel'); await A.pg.waitForSelector('#rTkDelAsk');
      ok('L10 点が在る卓は確かめ（SETSUMEI W5：「卓2 を消しますか？」・1 回分）', ((await txt(A.pg, '#rTkDelAsk b')) || '') === '卓2 を消しますか？' && ((await txt(A.pg, '#rTkDelAsk span')) || '') === '1 回分の点が途中経過と精算から外れます。消した卓の［戻す］で戻せます。' && (await txt(A.pg, '#rTkDel2')) === '消す', await txt(A.pg, '#rTkDelAsk'));
      await A.pg.click('#rTkDelNo'); await A.pg.waitForSelector('#rTkDel'); await sleep(300);
      ok('L10［やめる］＝何も送らない', writes('L10').length === w0);
      await A.pg.click('#rTkDel'); await A.pg.waitForSelector('#rTkDel2'); await A.pg.click('#rTkDel2');
      await waitFor(() => opsOf('L10', 'table_edit').length > 0, 5000);
      const e1 = opsOf('L10', 'table_edit');
      ok('L10［消す］＝table_edit voided true（卓2）を1つ送る', e1.length === 1 && e1[0].table_id === T(2) && e1[0].voided === true, e1);
      await waitFor(async () => JSON.stringify((await tabs(A.pg)).map((x) => x.t)) === JSON.stringify(['卓1']), 4000);
      ok('L10 消した後の卓の札＝卓1 だけ・卓1 を開く', JSON.stringify((await tabs(A.pg)).map((x) => x.t)) === JSON.stringify(['卓1']) && (await onTab(A.pg)) === T(1), await tabs(A.pg));
      ok('L10 頁の下に「消した卓：卓2［戻す］」', ((await txt(A.pg, '#rTkGone')) || '') === '消した卓：卓2戻す' && (await has(A.pg, '[data-tkback="' + T(2) + '"]')), await txt(A.pg, '#rTkGone'));
      await shot(A.pg, 'l10_gone');
      await A.pg.click('#rTochu'); await A.pg.waitForSelector('#tAll');
      const tk1 = await A.pg.evaluate(() => [...document.querySelectorAll('#tTables .r-tc-t')].map((e) => e.textContent));
      ok('L10 消した卓は途中経過から外れる（卓1 だけ）', JSON.stringify(tk1) === JSON.stringify(['卓1']), tk1);
      await A.pg.click('#barBack');
      await A.pg.waitForSelector('[data-tkback="' + T(2) + '"]'); await A.pg.click('[data-tkback="' + T(2) + '"]');
      await waitFor(() => opsOf('L10', 'table_edit').length > 1, 5000);
      const e2 = opsOf('L10', 'table_edit').slice(1);
      ok('L10［戻す］＝table_edit voided false（卓2）', e2.length === 1 && e2[0].table_id === T(2) && e2[0].voided === false, e2);
      await waitFor(async () => (await tabs(A.pg)).length === 2, 4000);
      ok('L10 戻すと卓2 の札が戻り・卓2 を開く・消した卓の行が消える', JSON.stringify((await tabs(A.pg)).map((x) => x.t)) === JSON.stringify(['卓1', '卓2']) && (await onTab(A.pg)) === T(2) && !(await has(A.pg, '#rTkGone')), await tabs(A.pg));
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }

    // L12 5w §8：2台で同時に［次の対局へ］＝回戦は1つだけ増え、後の端末は conflict→since を付けずに読み直して字（#rNextNote）・点の書きは止まらない（hanchan_start kai 2）
    if (want('L12')) try { NM = 'L12';
      const P = M.slice(0, 4);
      mkRoom('l12'); mkLeague('l12', { league_id: LID, rules: LR4 });
      seed('l12', [day(S1), tb(T(1), S1, '卓1'), tb(T(2), S1, '卓2'), seats(T(1), P)]); kaiOn('l12'); // 卓2＝人も半荘も無い空の卓（設計前 taiketsu 止め3：空の卓で2回戦を止めない）
      seed('l12', [H(U(421), T(1), P, [40000, 30000, 20000, 10000])]);
      const A = await device('L12a', 'u1', seedOf('u1', 'l12')), B = await device('L12b', 'u1', seedOf('u1', 'l12'));
      await openL(A.pg, 'l12'); await openL(B.pg, 'l12');
      await A.pg.waitForSelector('#rNext'); await B.pg.waitForSelector('#rNext');
      await A.pg.click('#rNext'); await A.pg.waitForSelector('#pLwGo:not([disabled])', { timeout: 4000 }); await B.pg.click('#rNext'); await B.pg.waitForSelector('#pLwGo:not([disabled])', { timeout: 4000 });
      await A.pg.click('#pLwGo'); await waitFor(() => dbKai('l12', T(1)) === 2, 5000);
      const ga = writes('L12a').find((w) => w.ops.some((o) => o.op === 'table_next'));
      ok('L12 先の端末＝[table_next{kai 2}] だけ（人を替えていない＝table_seats なし）・ok', !!ga && JSON.stringify(ga.ops) === JSON.stringify([NX(T(1), 2)]) && ga.res && ga.res.ok === true, ga);
      const r0 = reads('L12b'), n0 = LOG.length;
      await B.pg.click('#pLwGo'); // 設計前 taiketsu 止め4：B の回戦の番号は開いた時（kai 2）＝ conflict（二重に進めない）
      await waitFor(() => has(B.pg, '#rNextNote'), 5000);
      const gb = writes('L12b').find((w) => w.ops.some((o) => o.op === 'table_next'));
      ok('L12 後の端末＝conflict（倉庫は kai 2 のまま＝回戦は1つだけ増える）', !!gb && gb.res && gb.res.err === 'conflict' && dbKai('l12', T(1)) === 2, gb && gb.res);
      ok('L12 後の端末に字「他の端末が先に次の対局へ進めました…」・卓の頁', ((await txt(B.pg, '#rNextNote')) || '').startsWith('他の端末が先に次の対局へ進めました') && (await has(B.pg, '#rAdd')), await txt(B.pg, '#rNextNote'));
      await waitFor(async () => (await txt(B.pg, '#rAdd')) === '2回戦 1回目の点を入れる', 5000);
      const rb = LOG.slice(n0).filter((x) => x.dev === 'L12b' && x.fn === 'mj_read');
      ok('L12 conflict の後は since を付けずに読み直す＝新しい回戦の空の表（2回戦 1回目）・［次の対局へ］は押せない・回らない', reads('L12b') > r0 && rb.some((x) => x.args.since === undefined || x.args.since === null) && (await txt(B.pg, '#rAdd')) === '2回戦 1回目の点を入れる' && (await B.pg.$eval('#rNext', (b) => b.disabled)) && opsOf('L12b', 'table_next').length === 1, { rb: rb.map((x) => x.args), add: await txt(B.pg, '#rAdd') });
      await shot(B.pg, 'l12_lost');
      await B.pg.click('#rAdd'); await fill(B.pg, four);
      await waitFor(() => opsOf('L12b', 'hanchan_start').length > 0, 5000);
      const hb = writes('L12b').find((w) => w.ops.some((o) => o.op === 'hanchan_start'));
      ok('L12 後の端末の点の書きは止まらない（hanchan_start kai 2・ok）', !!hb && hb.res && hb.res.ok === true && hb.ops.find((o) => o.op === 'hanchan_start').kai === 2, hb);
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }

    // L12o NEXTOFF（G3 行18）：電波なしで［次の対局へ］→［始める］＝送らず「電波がつながってから、もう一度［始める］を押してください。」（名簿の［戻す］の字ではない）
    //   (i) 並びが空 (ii) 電波なしで点を入れて並びに1つ残る＝「送っています」ではなく電波の字（偽るのは点を入れる前＝逆だと kick が送り終えて (i) と同じ）
    if (want('L12o')) try { NM = 'L12o';
      const OFFW = '電波がつながってから、もう一度［始める］を押してください。';
      for (const [k, rid, withScore] of [['i', 'l12o', false], ['ii', 'l12p', true]]) {
        const P = M.slice(0, 4);
        mkRoom(rid); mkLeague(rid, { league_id: LID, rules: LR4 });
        seed(rid, [day(S1), tb(T(1), S1, '卓1'), seats(T(1), P)]); kaiOn(rid);
        seed(rid, [H(U(k === 'i' ? 441 : 442), T(1), P, [40000, 30000, 20000, 10000])]);
        const dev = 'L12o' + k, A = await device(dev, 'u1', seedOf('u1', rid), { fakeOff: true });
        await openL(A.pg, rid); await A.pg.waitForSelector('#rNext:not([disabled])');
        await A.pg.evaluate(() => { window.__on = false; });
        if (withScore) { await A.pg.click('#rAdd'); await fill(A.pg, four); await A.pg.waitForSelector('#rNext:not([disabled])'); }
        await A.pg.click('#rNext'); await A.pg.waitForSelector('#pLwGo'); await A.pg.click('#pLwGo');
        await waitFor(async () => ((await txt(A.pg, '#pErr')) || '') !== '', 4000);
        const e = await txt(A.pg, '#pErr');
        ok('L12o(' + k + ') 電波なし＝#pErr が［始める］の字（「戻せます」「送っています」ではない）', e === OFFW, e);
        ok('L12o(' + k + ') table_next を送らない・選ぶ頁のまま' + (withScore ? '・点は並びに残る（hanchan_start も送らない）' : ''), opsOf(dev, 'table_next').length === 0 && (await has(A.pg, '#pLwGo')) && dbKai(rid, T(1)) !== 2 && (!withScore || opsOf(dev, 'hanchan_start').length === 0), { tn: opsOf(dev, 'table_next').length, hs: opsOf(dev, 'hanchan_start').length });
        await shot(A.pg, 'l12o_' + k);
        await A.pg.evaluate(() => { window.__on = true; });
      }
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }

    // L20 LGSWAP 本番前 taiketsu 止め1：リーグの日の1回戦の始め（席が未定）は今まで通り並びに積む＝電波なしでも［対局を始める］で卓の頁へ・つながったら table_seats が届く（直送は［人を替える］だけ）
    if (want('L20')) try { NM = 'L20';
      mkRoom('l20'); mkLeague('l20', { league_id: LID, rules: LR4 });
      seed('l20', [day(S1), tb(T(1), S1, '卓1')]);
      const A = await device('L20', 'u1', seedOf('u1', 'l20'), { fakeOff: true });
      await openL(A.pg, 'l20'); await A.pg.click('#rAdd'); await A.pg.waitForSelector('#pLwGo');
      await A.pg.evaluate(() => { window.__on = false; });
      for (const m of M.slice(0, 4)) await tapPick(A.pg, m);
      await A.pg.click('#pLwGo');
      const gone = await waitFor(async () => !(await has(A.pg, '#pLwGo')), 4000);
      const e = await txt(A.pg, '#pErr');
      ok('L20 電波なしで1回戦の［対局を始める］＝卓の頁へ（選ぶ頁に「電波…」「送っています」で止まらない）・まだ送らない', gone >= 0 && opsOf('L20', 'table_seats').length === 0 && opsOf('L20', 'table_rules').length === 0, { gone, e, w: writes('L20').map((w) => w.ops) });
      await A.pg.evaluate(() => { window.__on = true; window.dispatchEvent(new Event('online')); });
      await waitFor(() => opsOf('L20', 'table_seats').length > 0, 8000);
      const ts = opsOf('L20', 'table_seats');
      ok('L20 つながったら table_seats{卓1, 選んだ4人} が届く・table_rules は送らない', ts.length === 1 && ts[0].table_id === T(1) && JSON.stringify(ts[0].seats) === JSON.stringify(M.slice(0, 4)) && opsOf('L20', 'table_rules').length === 0, writes('L20').map((w) => w.ops));
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }

    // L21 STOPTAKU（STOPTAKU_sadame v4）：1枚の頁で卓2の人を0にした＝卓2 に印（table_edit stopped）だけを送る・卓1 は同じ席で送らない・卓2 の釦は残る・［次の対局へ］の頁は卓2 が空・同じ人を戻すと table_seats（同じ席でも）で印が外れる
    if (want('L21')) try { NM = 'L21';
      const P = M.slice(0, 4), Q = M.slice(4, 8);
      mkRoom('l21'); mkLeague('l21', { league_id: LID, rules: LR4 });
      seed('l21', [day(S1), tb(T(1), S1, '卓1'), tb(T(2), S1, '卓2'), seats(T(1), P), seats(T(2), Q)]); kaiOn('l21');
      seed('l21', [H(U(421), T(1), P, [40000, 30000, 20000, 10000]), H(U(422), T(2), Q, [40000, 30000, 20000, 10000])]);
      const dbT = (tid) => DB.get('l21').st.tables.find((t) => t.table_id === tid) || {};
      const A = await device('L21', 'u1', seedOf('u1', 'l21'));
      await openL(A.pg, 'l21'); await A.pg.waitForSelector('#rLwSwap');
      const lwRows = () => A.pg.evaluate(() => [...document.querySelectorAll('#pLwList li')].map((l) => [...l.querySelectorAll('[data-lwout]')].map((b) => b.dataset.lwout)));
      await A.pg.click('#rLwSwap'); await A.pg.waitForSelector('#pLwGo');
      ok('L21 ［人を替える］の頁＝卓1 と卓2 に今の席', JSON.stringify(await lwRows()) === JSON.stringify([P, Q]), await lwRows());
      for (const m of Q) await A.pg.$eval('#pLwList [data-lwout="' + m + '"][data-from="' + T(2) + '"]', (b) => b.click());
      const w0 = writes('L21').length;
      await A.pg.click('#pLwGo'); await A.pg.waitForSelector('#rAdd');
      await waitFor(() => writes('L21').length > w0, 5000);
      const g1 = writes('L21').slice(w0);
      ok('L21 卓2 を0人・卓1 は同じ席＝1組 [table_edit{卓2, stopped true}] だけ・ok・倉庫の卓2 に印', g1.length === 1 && JSON.stringify(g1[0].ops) === JSON.stringify([{ op: 'table_edit', table_id: T(2), stopped: true }]) && g1[0].res && g1[0].res.ok === true && dbT(T(2)).stopped === true && !dbT(T(1)).stopped, g1.map((w) => ({ ops: w.ops, res: w.res })));
      await waitFor(async () => (await tabs(A.pg)).length === 2, 3000);
      ok('L21 卓2 の釦は残る（卓は消さない）・半荘はそのまま', JSON.stringify((await tabs(A.pg)).map((x) => x.tid)) === JSON.stringify([T(1), T(2)]) && DB.get('l21').st.hanchans.filter((h) => !h.voided).length === 2, await tabs(A.pg));
      await A.pg.waitForSelector('#rNext'); await A.pg.click('#rNext'); await A.pg.waitForSelector('#pLwGo');
      ok('L21［次の対局へ］の頁＝卓1 は今の4人・やめた卓2 は空（古い席を入れない）・「卓2」の印の札なし', JSON.stringify(await lwRows()) === JSON.stringify([P, []]) && (await A.pg.evaluate(() => [...document.querySelectorAll('[data-at="卓2"]')].length)) === 0, await lwRows());
      await A.pg.click('#barBack'); await A.pg.waitForSelector('#rAdd');
      await tapTab(A.pg, T(2)); await waitFor(async () => (await onTab(A.pg)) === T(2), 4000);
      ok('L21 やめた卓2 の釦も押せる・点を入れる釦が在る', (await onTab(A.pg)) === T(2) && (await has(A.pg, '#rAdd')), await onTab(A.pg));
      const w1 = writes('L21').length;
      await A.pg.click('#rLwSwap'); await A.pg.waitForSelector('#pLwGo');
      ok('L21 もう一度［人を替える］＝やめた卓2 は空のまま', JSON.stringify((await lwRows())[1]) === '[]', await lwRows());
      await A.pg.$eval('#pLwList [data-ptk="' + T(2) + '"].r-tk', (b) => b.click());
      for (const m of Q) await tapPick(A.pg, m);
      ok('L21 卓2 に前と同じ4人', JSON.stringify((await lwRows())[1]) === JSON.stringify(Q), await lwRows());
      await A.pg.click('#pLwGo'); await A.pg.waitForSelector('#rAdd');
      await waitFor(() => writes('L21').length > w1, 5000);
      const g2 = writes('L21').slice(w1), o2 = g2.flatMap((w) => w.ops), ts2 = o2.filter((o) => o.op === 'table_seats');
      ok('L21 同じ席でも卓2 へ table_seats（倉庫が印を外す）・卓1 は送らない・印の op は無い・ok・倉庫の卓2 の印が消える', g2.length === 1 && g2[0].res && g2[0].res.ok === true && ts2.length === 1 && ts2[0].table_id === T(2) && JSON.stringify(ts2[0].seats) === JSON.stringify(Q) && !o2.some((o) => o.table_id === T(1)) && !o2.some((o) => o.op === 'table_edit') && !dbT(T(2)).stopped, g2.map((w) => ({ ops: w.ops, res: w.res })));
      await shot(A.pg, 'l21_stoptaku');
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }

    // L13 STALEPT（5w v3.6 止め1 を置き換え）：入れる人（L でない）が点の頁を開いている間に L が［次の対局へ］→ 保存＝前の回戦の点はどこにも入れず止めて知らせる
    //   卓1＝写しが古いまま保存→倉庫が kai_old→組ごと消えて部屋の帯に打った点（2回戦に開いた半荘が在っても入らない＝止め1）／
    //   卓2＝合図で読み直してから［人を替える］を挟んで保存→押す前に止まる・字・頁に残る・［対局に戻る］で帯・帯は開き直しても残り ✕ で閉じる
    if (want('L13')) try { NM = 'L13';
      const P = M.slice(0, 4), Q = M.slice(4, 8);
      mkRoom('l13'); mkLeague('l13', { league_id: LID, rules: LR4 });
      seed('l13', [day(S1), tb(T(1), S1, '卓1'), tb(T(2), S1, '卓2'), seats(T(1), P), seats(T(2), Q)]); kaiOn('l13');
      seed('l13', [H(U(431), T(1), P, [40000, 30000, 20000, 10000]), H(U(432), T(2), Q, [40000, 30000, 20000, 10000])]);
      const B = await device('L13b', 'u2', seedOf('u2', 'l13')), B2 = await device('L13c', 'u2', seedOf('u2', 'l13')), A = await device('L13', 'u1', seedOf('u1', 'l13'));
      await openL(B.pg, 'l13'); await B.pg.click('#rAdd'); await B.pg.waitForSelector('[data-c="0"]');
      ok('L13 開いた時の題＝「2回目の点を入れる」', (await title(B.pg)) === '2回目の点を入れる', await title(B.pg));
      await openL(B2.pg, 'l13'); await B2.pg.waitForSelector('#rTaku [data-tk="' + T(2) + '"]'); await tapTab(B2.pg, T(2)); await waitFor(async () => (await onTab(B2.pg)) === T(2), 4000);
      await B2.pg.click('#rAdd'); await B2.pg.waitForSelector('#ePeople');
      await openL(A.pg, 'l13'); await A.pg.waitForSelector('#rTaku [data-tk="' + T(2) + '"]');
      for (const tid of [T(1)]) { // LGTAKUWAKE：［対局を始める］1回で人の入った卓を全部次の回戦へ
        await A.pg.waitForSelector('#rTaku [data-tk="' + tid + '"]'); await tapTab(A.pg, tid); await waitFor(async () => (await onTab(A.pg)) === tid, 4000);
        await A.pg.waitForSelector('#rNext:not([disabled])'); await A.pg.$eval('#rNext', (b) => b.click()); await A.pg.waitForSelector('#pLwGo:not([disabled])'); await A.pg.$eval('#pLwGo', (b) => b.click()); // 人の押し（detail>0）は400ms の2度押しの守り（#vRoom の釦）に入る＝卓1 と卓2 の［始める］が同じ所で続くと2つ目が落ちる。ここは回戦の進みだけを数える
        await waitFor(() => dbKai('l13', T(1)) === 2 && dbKai('l13', T(2)) === 2, 5000);
      }
      ok('L13 L が卓1・卓2 とも［次の対局へ］（倉庫 kai 2）', dbKai('l13', T(1)) === 2 && dbKai('l13', T(2)) === 2);
      seed('l13', [{ ...H(U(433), T(1), P, [40000, null, null, null]), kai: 2 }]);   // 2回戦の卓1 に開いた半荘（止め1：前の回戦の始めがここへ回らない）
      await fill(B.pg, four);
      await waitFor(() => writes('L13b').some((w) => w.res && w.res.err === 'conflict'), 5000);
      const w1 = writes('L13b').find((w) => w.ops.some((o) => o.op === 'hanchan_start'));
      const h433 = DB.get('l13').st.hanchans.find((h) => h.hanchan_id === U(433));
      ok('L13 卓1：写しが古いまま保存＝倉庫は conflict kai_old{kai 1,cur 2}・倉庫に新しい半荘なし・2回戦の開いた半荘の点は変わらない', !!w1 && w1.res && w1.res.err === 'conflict' && JSON.stringify(w1.res.at) === JSON.stringify({ what: 'kai_old', kai: 1, cur_kai: 2 }) && DB.get('l13').st.hanchans.length === 3 && JSON.stringify(h433.cells) === JSON.stringify([40000, null, null, null]), w1 && w1.res);
      await waitFor(async () => /1回戦の点は入れていません/.test((await txt(B.pg, '[data-stale="0"]')) || ''), 5000);
      const n1 = await txt(B.pg, '[data-stale="0"]');
      ok('L13 卓1：部屋の帯に「1回戦の点は入れていません」と打った点・並びは空（止まらない）', /1回戦の点は入れていません（他の端末が［次の対局へ］を押しました）。打った点：.+40,000点/.test(n1 || '') && ((await ls(B.pg, 'mj-league-out:u2:' + LID)) || []).length === 0, n1);
      await aizu(B2.pg, 'l13'); await sleep(600);
      await B2.pg.click('#ePeople'); await B2.pg.waitForSelector('#pGo'); await B2.pg.click('#pGo'); await B2.pg.waitForSelector('[data-c="0"]');
      ok('L13 卓2：［人を替える］を挟んでも題は前の回戦（読み直した後なので「1回戦 2回目の点を入れる」）', (await title(B2.pg)) === '1回戦 2回目の点を入れる', await title(B2.pg));
      await fill(B2.pg, four);
      await waitFor(() => has(B2.pg, '#eKaiOld'), 5000);
      ok('L13 卓2：写しが新しい＝押す前に止まる・送らない・頁に残る・字', opsOf('L13c', 'hanchan_start').length === 0 && (await has(B2.pg, '[data-c="0"]')) && /他の端末が［次の対局へ］を押したので、1回戦の点はもう入れられません。この点は入れていません。/.test((await txt(B2.pg, '#eErr')) || ''), await txt(B2.pg, '#eErr'));
      await B2.pg.click('#eKaiOld'); await B2.pg.waitForSelector('#vRoom [data-stale="0"]');
      ok('L13 卓2：［対局に戻る］＝今の回戦（2回戦 1回目）・帯に打った点', (await txt(B2.pg, '#rAdd')) === '2回戦 1回目の点を入れる' && /1回戦の点は入れていません.*打った点：.+10,000点/.test((await txt(B2.pg, '[data-stale="0"]')) || ''), [await txt(B2.pg, '#rAdd'), await txt(B2.pg, '[data-stale="0"]')]);
      await openL(B2.pg, 'l13'); await B2.pg.waitForSelector('[data-stale="0"]', { timeout: 4000 }).catch(() => {});
      ok('L13 帯は開き直しても残る', await has(B2.pg, '[data-stale="0"]'));
      await B2.pg.click('[data-stx="0"]'); await sleep(200);
      ok('L13 ✕ で閉じる・開き直しても出ない', !(await has(B2.pg, '[data-stale]')) && ((await ls(B2.pg, 'mj-stale:mj-league-out:u2:' + LID)) || []).length === 0);
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }

    // L14 5w v3.4 止め1：kai の鍵の無い卓（5w を当てる前の倉庫）＝［次の対局へ］を出さない・hanchan_start に kai を付けない（付けると倉庫が bad で並びが止まる）
    if (want('L14')) try { NM = 'L14';
      const P = M.slice(0, 4);
      mkRoom('l14'); mkLeague('l14', { league_id: LID, rules: LR4 });
      seed('l14', [day(S1), tb(T(1), S1, '卓1'), seats(T(1), P), H(U(441), T(1), P, [40000, 30000, 20000, 10000])]);
      const A = await device('L14', 'u1', seedOf('u1', 'l14'));
      await openL(A.pg, 'l14'); await A.pg.waitForSelector('#rAdd');
      ok('L14 kai の無い倉庫＝［次の対局へ］なし・釦は「2回目の点を入れる」', !(await has(A.pg, '#rNext')) && (await txt(A.pg, '#rAdd')) === '2回目の点を入れる', await txt(A.pg, '#rAdd'));
      await A.pg.click('#rAdd'); await fill(A.pg, four);
      await waitFor(() => opsOf('L14', 'hanchan_start').length > 0, 5000);
      const w = writes('L14').find((x) => x.ops.some((o) => o.op === 'hanchan_start'));
      ok('L14 hanchan_start に kai の鍵なし・ok', !!w && !('kai' in w.ops.find((o) => o.op === 'hanchan_start')) && w.res && w.res.ok === true, w);
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }

    // L15 5w §4：見るだけ（view=1）＝全回戦を縦（見出し「N回戦」・回戦ごとの表）・入れる釦も［次の対局へ］も無い
    if (want('L15')) try { NM = 'L15';
      d3SeedK('l15');
      seed('l15', [H(U(365), T(1), M.slice(0, 4), [30000, 40000, 20000, 10000])]);
      const A = await device('L15', 'u1', seedOf('u1', 'l15'));
      await A.pg.goto(`http://127.0.0.1:${port}/taikyoku.html?room=l15&league=${LID}&view=1`); await A.pg.waitForSelector('#vRoom .r-top');
      await waitFor(() => has(A.pg, '.r-kai-h'), 5000);
      const hk = await A.pg.evaluate(() => [...document.querySelectorAll('#vRoom .r-kai-h')].map((e) => e.textContent));
      ok('L15 見出し＝1回戦・2回戦（縦）・表は回戦の卓ごと（TAKUSWIPE：1回戦 卓1・卓2／2回戦 卓1＝3つ）', JSON.stringify(hk) === JSON.stringify(['1回戦', '2回戦']) && (await A.pg.$$('#vRoom .r-hyou')).length === 3, hk);
      ok('L15 行＝1回戦 卓1 1回・卓2 1回／2回戦 卓1 1回・2回（回戦の中の番号）', JSON.stringify(await nos(A.pg)) === JSON.stringify(['1回', '1回', '1回', '2回']), await nos(A.pg));
      ok('L15 見るだけ＝入れる釦も［次の対局へ］も無い（L が開いても）・▾ なし', !(await has(A.pg, '#rAdd')) && !(await has(A.pg, '#rNext')) && !(await has(A.pg, '#vRoom select')));
      await shot(A.pg, 'l15_view');
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }
    // L15k KAISENTAKU（司さん 12-14「1回戦って書いてるところの横に1卓も2卓も（ある卓分）ボタンを作って並べて見せれるようにしろ」）：見るだけのリーグの日
    //   1回戦＝卓1・卓2 に半荘・2回戦＝卓1 だけ＝1回戦の横に［卓1］［卓2］・2回戦の横に［卓1］だけ／押す＝その回戦の表だけその卓に替わる・他の回戦はそのまま／対局履歴の釦は出さない
    if (want('L15k')) try { NM = 'L15k';
      mkRoom('l15k'); mkLeague('l15k', { league_id: LID, rules: LR4 });
      seed('l15k', [day(S1), tb(T(1), S1, '卓1'), tb(T(2), S1, '卓2'), seats(T(1), M.slice(0, 4)), seats(T(2), M.slice(4, 8))]); kaiOn('l15k');
      seed('l15k', [H(U(381), T(1), M.slice(0, 4), [41100, 30000, 20000, 8900]), H(U(382), T(2), M.slice(4, 8), [42200, 30000, 20000, 7800]), NX(T(1), 2), NX(T(2), 2), H(U(383), T(1), M.slice(0, 4), [43300, 30000, 20000, 6700])]);
      const A = await device('L15k', 'u1', seedOf('u1', 'l15k'));
      await A.pg.goto(`http://127.0.0.1:${port}/taikyoku.html?room=l15k&league=${LID}&view=1&tid=${T(1)}`); await A.pg.waitForSelector('#vRoom .r-top');
      await waitFor(() => has(A.pg, '.r-kt-sw'), 5000); await sleep(400);
      // TAKUSWIPE（司さん 12-14「N回戦のよこのボタンはその卓の数字が出るようにだけして、卓はスクロールで動かして」）：横は今見えている卓の名だけ・表は1卓ずつ左右に動かす
      const kt = () => A.pg.evaluate(() => [...document.querySelectorAll('#vRoom .r-kt-kai')].map((s) => { const sw = s.querySelector('.r-kt-sw'), a = sw.getBoundingClientRect(), pgs = [...sw.querySelectorAll(':scope > .r-kt-pg')]; const vis = pgs.filter((q) => { const r = q.getBoundingClientRect(); return r.left >= a.left - 2 && r.right <= a.right + 2; }); return { h: s.querySelector('.r-kai-h').textContent, nm: (s.querySelector('.r-kt-nm') || {}).textContent, n: pgs.length, v: vis.map((q) => q.dataset.nm), t: vis.map((q) => q.textContent).join('|'), w: pgs.map((q) => Math.round(q.getBoundingClientRect().width) - Math.round(sw.clientWidth)) }; }));
      const k0 = await kt();
      ok('L15k 1回戦の横は卓1（今見えている卓）・表は2卓分・2回戦は卓1 だけ・釦の列は無い', JSON.stringify(k0.map((x) => [x.h, x.nm, x.n, x.v])) === JSON.stringify([['1回戦', '卓1', 2, ['卓1']], ['2回戦', '卓1', 1, ['卓1']]]) && !(await has(A.pg, '#vRoom .r-kt')), k0.map((x) => [x.h, x.nm, x.n, x.v]));
      ok('L15k 1回戦は卓1 の点（41,100）・2回戦は 43,300・卓2 の点は見えない', k0.length === 2 && k0[0].t.includes('41,100') && !k0[0].t.includes('42,200') && k0[1].t.includes('43,300'), k0.map((x) => x.t.slice(0, 80)));
      ok('L15k 表は1卓が箱の幅いっぱい（1回動かすと1卓）', k0.every((x) => x.w.every((d) => Math.abs(d) <= 1)), k0.map((x) => x.w));
      ok('L15k 対局履歴の釦は出さない（同じ中身）・入れる釦なし', !(await has(A.pg, '#rRireki')) && !(await has(A.pg, '#rAdd')));
      await A.pg.evaluate(() => { const sw = document.querySelector('.r-kt-sw[data-kai="1"]'), p = sw.querySelectorAll(':scope > .r-kt-pg'); sw.scrollLeft = p[1].offsetLeft - p[0].offsetLeft; sw.dispatchEvent(new Event('scroll')); }); await sleep(600);
      const k1 = await kt();
      ok('L15k 1回戦を左へ動かす＝横の名が卓2・卓2 の点（42,200）・2回戦はそのまま 43,300', k1.length === 2 && k1[0].nm === '卓2' && JSON.stringify(k1[0].v) === JSON.stringify(['卓2']) && k1[0].t.includes('42,200') && !k1[0].t.includes('41,100') && k1[1].nm === '卓1' && k1[1].t.includes('43,300'), k1.map((x) => [x.nm, x.v, x.t.slice(0, 80)]));
      const onT = await A.pg.evaluate(() => { const b = document.querySelector('#rTaku [data-tk][aria-pressed="true"]'); return b ? b.dataset.tk : null; });
      ok('L15k 回戦の表を動かしても上の卓の札（開いた卓＝卓1）は替えない', onT === T(1), onT);
      ok('L15k 動かしても書かない', writes('L15k').length === 0, writes('L15k').length);
      const hx = await A.pg.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - innerWidth);
      ok('L15k 頁は横に動かない（はみ出し0）', hx <= 1, hx);
      await shot(A.pg, 'l15k_view');
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }
    // L15p TBLPPL 定め v1：見るだけ・1回戦 M0-3・2回戦 M0-3 で1半荘の後に席を M0-2＋M4 に替えた（M4 は半荘まだ）＝1回戦の表は4列「—」なし／2回戦（今の回戦）の表は M4 を足して5列「—」1
    if (want('L15p')) try { NM = 'L15p';
      const P1 = M.slice(0, 4), P2 = [M[0], M[1], M[2], M[4]]; // 2回戦は P1 で1半荘の後に席を P2 へ
      mkRoom('l15p'); mkLeague('l15p', { league_id: LID, rules: LR4 });
      seed('l15p', [day(S1), tb(T(1), S1, '卓1'), seats(T(1), P1)]); kaiOn('l15p');
      seed('l15p', [H(U(371), T(1), P1, [40000, 30000, 20000, 10000]), NX(T(1), 2), H(U(372), T(1), P1, [10000, 20000, 30000, 40000]), seats(T(1), P2)]);
      const A = await device('L15p', 'u1', seedOf('u1', 'l15p'));
      await A.pg.goto(`http://127.0.0.1:${port}/taikyoku.html?room=l15p&league=${LID}&view=1`); await A.pg.waitForSelector('#vRoom .r-top');
      await waitFor(async () => (await A.pg.$('#vRoom .r-hyou')).length === 2, 5000);
      const heads = await A.pg.evaluate(() => [...document.querySelectorAll('#vRoom .r-hyou')].map((t) => ({ th: t.querySelectorAll('thead th').length, dash: [...t.querySelectorAll('tfoot td')].filter((d) => d.textContent.trim() === '—').length })));
      ok('L15p 見るだけ 1回戦＝列4人・「—」なし（今の席の M4 を足さない）', heads.length === 2 && heads[0].th === 5 && heads[0].dash === 0, heads);
      ok('L15p 見るだけ 2回戦（今の回戦）＝M4 を足して列5人・計に「—」1', heads.length === 2 && heads[1].th === 6 && heads[1].dash === 1, heads);
      await shot(A.pg, 'l15p_view');
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }
    // L16 LGFIX v4 F2・F4：点が入ったリーグ＝一覧の行に左［途中経過］右［再開］／［途中経過］は見るだけ（日を作らない・書かない）・‹ は一覧／［再開］＝この端末が最後に開いた卓（卓2）・同じ日・点が打てる
    if (want('L16')) try { NM = 'L16';
      mkRoom('l16'); mkLeague('l16', { league_id: LID, rules: LR4 });
      seed('l16', [day(S1), tb(T(1), S1, '卓1'), tb(T(2), S1, '卓2'), seats(T(1), M.slice(0, 4)), seats(T(2), M.slice(4, 8)),
        H(U(461), T(1), M.slice(0, 4), [40000, 30000, 20000, 10000]), H(U(462), T(2), M.slice(4, 8), [40000, 30000, 20000, 10000])]);
      const A = await device('L16', 'u1', seedOf('u1', 'l16'));
      await openL(A.pg, 'l16'); await A.pg.waitForSelector('#rTaku [data-tk="' + T(2) + '"]');
      await tapTab(A.pg, T(2)); await waitFor(async () => (await onTab(A.pg)) === T(2), 4000); await sleep(300);
      const ns = DB.get('l16').st.sessions.length;
      await A.pg.goto(`http://127.0.0.1:${port}/league.html?room=l16`);
      await waitFor(() => has(A.pg, '[data-tochu]'), 8000);
      const row = await A.pg.evaluate(() => { const a = document.querySelector('[data-tochu]'); const p = a && a.parentElement; return p ? [...p.querySelectorAll('a')].map((x) => ({ t: x.textContent, href: x.getAttribute('href'), tochu: x.dataset.tochu || null, play: x.dataset.play || null })) : null; });
      ok('L16 点が入ったリーグ＝左［途中経過］（view=1&from=list）・右［再開］（今の釦と同じ先）', !!row && row.length === 2 && row[0].t === '途中経過' && row[0].tochu === LID && row[0].href === 'taikyoku.html?room=l16&league=' + LID + '&view=1&from=list' && row[1].t === '再開' && row[1].play === LID && row[1].href === 'taikyoku.html?room=l16&league=' + LID, row);
      const lt = (await txt(A.pg, '#vList')) || '';
      ok('L16 一覧に「このリーグで対局を始める」「対局に戻る」の字が無い', !lt.includes('このリーグで対局を始める') && !lt.includes('対局に戻る'), lt.slice(0, 300));
      await shot(A.pg, 'l16_list');
      const w0 = writes('L16').length;
      await A.pg.click('[data-tochu]'); await A.pg.waitForSelector('#tAll'); await sleep(800);
      ok('L16［途中経過］＝途中経過の頁で開く（入れる釦なし）', (await title(A.pg)) === '途中経過' && !(await has(A.pg, '#rAdd')), await title(A.pg));
      ok('L16［途中経過］は日を作らない・何も書かない（mj_write 0）', writes('L16').length === w0 && DB.get('l16').st.sessions.length === ns, [writes('L16').length - w0, DB.get('l16').st.sessions.length, ns]);
      ok('L16 途中経過の ‹ の字＝リーグの名', ((await txt(A.pg, '#barBack')) || '').includes('金曜リーグ'), await txt(A.pg, '#barBack'));
      await A.pg.click('#barBack');
      await waitFor(async () => A.pg.url().includes('/league.html?room=l16'), 5000);
      ok('L16 途中経過の ‹＝リーグ一覧（league.html?room=）', A.pg.url().includes('/league.html?room=l16'), A.pg.url());
      await waitFor(() => has(A.pg, '[data-play]'), 8000);
      await A.pg.click('[data-play]'); await A.pg.waitForSelector('#rTaku [data-tk]');
      await waitFor(async () => (await onTab(A.pg)) === T(2), 4000);
      ok('L16［再開］＝この端末が最後に開いた卓2・同じ日（session_add なし・日の数は同じ）', (await onTab(A.pg)) === T(2) && opsOf('L16', 'session_add').length === 0 && DB.get('l16').st.sessions.length === ns && !A.pg.url().includes('view=1'), [await onTab(A.pg), ns, DB.get('l16').st.sessions.length]);
      ok('L16［再開］の後も前の点が残る（卓2 に1回）', JSON.stringify(await nos(A.pg)) === JSON.stringify(['1回']), await nos(A.pg));
      await A.pg.click('#rAdd'); await fill(A.pg, four);
      await waitFor(() => opsOf('L16', 'hanchan_start').length > 0, 5000);
      const hs = opsOf('L16', 'hanchan_start');
      ok('L16［再開］の卓で点が打てる（hanchan_start は卓2・日は増えない）', hs.length === 1 && hs[0].table_id === T(2) && DB.get('l16').st.sessions.length === ns, hs);
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }

    // L17 LGFIX v4 F2：点の無いリーグ（日が無い／取り消した半荘だけ）と読めないリーグ＝今の［このリーグで対局を始める］のまま（［途中経過］なし）
    if (want('L17')) try { NM = 'L17';
      const P = M.slice(0, 4), SA = U(2), SB = U(3);
      mkRoom('l17'); mkLeague('l17', { league_id: LID, name: '空のリーグ', rules: LR4 });
      mkLeague('l17', { league_id: LID_ALT, name: '取り消しだけ', rules: LR4 }); mkLeague('l17', { league_id: LID_TERM, name: '読めない', rules: LR4 });
      seed('l17', [{ ...day(SA), league_id: LID_ALT }, tb(T(1), SA, '卓1'), seats(T(1), P), H(U(471), T(1), P, [40000, 30000, 20000, 10000]), { op: 'hanchan_void', hanchan_id: U(471) },
        { ...day(SB), league_id: LID_TERM }, tb(T(2), SB, '卓1'), seats(T(2), P), H(U(472), T(2), P, [40000, 30000, 20000, 10000])]);
      ctl('L17').failLg = LID_TERM;
      const A = await device('L17', 'u1', {});
      await A.pg.goto(`http://127.0.0.1:${port}/league.html?room=l17`);
      await waitFor(() => LOG.filter((x) => x.dev === 'L17' && x.fn === 'mj_read' && x.what === 'league').length >= 3, 8000); await sleep(800);
      const btn = await A.pg.evaluate((ids) => ids.map((id) => { const p = document.querySelector('[data-play="' + id + '"]'); return { t: p ? p.textContent : null, tochu: !!document.querySelector('[data-tochu="' + id + '"]') }; }), [LID, LID_ALT, LID_TERM]);
      ok('L17 日の無いリーグ＝［このリーグで対局を始める］だけ', btn[0].t === 'このリーグで対局を始める' && !btn[0].tochu, btn[0]);
      ok('L17 取り消した半荘だけのリーグ＝［このリーグで対局を始める］だけ', btn[1].t === 'このリーグで対局を始める' && !btn[1].tochu, btn[1]);
      ok('L17 読めないリーグ（点は在る）＝今の［このリーグで対局を始める］のまま', btn[2].t === 'このリーグで対局を始める' && !btn[2].tochu, btn[2]);
      ok('L17 一覧は何も書かない', writes('L17').length === 0);
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }

    // L18 TBLGONE v2：他の端末が卓を消した後、この端末の点が bad at table_id で止まる＝帯「卓Nは他の端末で消されました」・［卓を戻して送る］は1回確かめ・戻す組＋新しい op_id で送る
    const tgSetup = async (rid, dev, uid, extra) => {
      d3Seed(rid);
      const A = await device(dev, uid, seedOf(uid, rid));
      await openL(A.pg, rid); await A.pg.waitForSelector('#rTaku');
      await tapTab(A.pg, T(2)); await waitFor(async () => (await onTab(A.pg)) === T(2), 4000);
      await A.pg.waitForSelector('#rAdd');
      let rel; ctl(dev).gate = new Promise((r) => (rel = r));
      await A.pg.click('#rAdd'); await fill(A.pg, four);
      await waitFor(() => writes(dev).length > 0, 5000);
      seed(rid, [{ op: 'table_edit', table_id: T(2), voided: true }, ...(extra || [])]); rel(); // 送りが倉庫に着く前に他の端末が卓2 を消した（合図は来ない）
      await A.pg.waitForSelector('#rHeld[data-why="tblgone"]', { timeout: SELF ? 6000 : 10000 });
      return A;
    };
    const tgHead = '卓2は他の端末で消されました。この端末の点 1 件はまだ保存されていません。';
    if (want('L18')) try { NM = 'L18';
      const A = await tgSetup('l18', 'L18', 'u1');
      const bad0 = writes('L18').filter((w) => w.res && w.res.err === 'bad');
      ok('L18 倉庫は bad at table_id で断った（hanchan_start 卓2）', bad0.length === 1 && bad0[0].res.at === 'table_id' && bad0[0].ops.some((o) => o.op === 'hanchan_start' && o.table_id === T(2)), bad0.map((w) => w.res));
      ok('L18 帯の字＝「卓2は他の端末で消されました。この端末の点 1 件はまだ保存されていません。」', ((await txt(A.pg, '#rHeld b')) || '') === tgHead, await txt(A.pg, '#rHeld'));
      ok('L18 L の帯＝［卓を戻して送る］［捨てる］', (await txt(A.pg, '#rTgBack')) === '卓を戻して送る' && (await has(A.pg, '#rHeld #rDrop')));
      await shot(A.pg, 'l18_band');
      const w0 = writes('L18').length;
      await A.pg.click('#rTgBack'); await A.pg.waitForSelector('#rTgAsk');
      ok('L18 確かめの字（卓2 を戻しますか？・1 回分・2重）', ((await txt(A.pg, '#rTgAsk')) || '') === '卓2 を戻しますか？' && ((await txt(A.pg, '#rHeld span')) || '') === '1 回分の点が途中経過と精算に戻ります。別の卓に入れ直した時は［捨てる］（戻すと2重）' && (await txt(A.pg, '#rTgGo')) === '戻して送る', await txt(A.pg, '#rHeld'));
      await shot(A.pg, 'l18_ask');
      await A.pg.click('#rTgNo'); await A.pg.waitForSelector('#rTgBack'); await sleep(400);
      ok('L18［やめる］＝何も送らない・帯は残る', writes('L18').length === w0 && (await has(A.pg, '#rHeld[data-why="tblgone"]')));
      await A.pg.click('#rTgBack'); await A.pg.waitForSelector('#rTgGo'); await A.pg.click('#rTgGo');
      const R = DB.get('l18'), live2 = () => R.st.hanchans.filter((h) => h.table_id === T(2) && !h.voided).length;
      await waitFor(() => (R.st.tables.find((t) => t.table_id === T(2)) || {}).voided !== true && live2() === 2, 6000);
      const nw = writes('L18').slice(w0);
      ok('L18［戻して送る］＝先に table_edit voided false（卓2）だけの組', nw.length >= 2 && nw[0].ops.length === 1 && nw[0].ops[0].op === 'table_edit' && nw[0].ops[0].table_id === T(2) && nw[0].ops[0].voided === false && nw[0].res && nw[0].res.ok === true, nw.map((w) => [w.ops.map((o) => o.op), w.res]));
      const hs = nw.find((w) => w.ops.some((o) => o.op === 'hanchan_start'));
      ok('L18 止まっていた組は新しい op_id で送って通る', !!hs && hs.op_id !== bad0[0].op_id && hs.res && hs.res.ok === true, hs && [hs.op_id, bad0[0].op_id, hs.res]);
      ok('L18 卓2 が戻り・半荘は前の1回＋この端末の1回＝2回（2重でない）', (R.st.tables.find((t) => t.table_id === T(2)) || {}).voided !== true && live2() === 2, live2());
      await waitFor(async () => !(await has(A.pg, '#rHeld')), 5000);
      ok('L18 送った後は帯が消える', !(await has(A.pg, '#rHeld')), await txt(A.pg, '#rHeld'));
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }

    // L18b TBLGONE v2 S2：消した後にその日を締めた＝［卓を戻して送る］を出さない・「この日は締めたので送れません。」＋［捨てる］
    if (want('L18b')) try { NM = 'L18b';
      const A = await tgSetup('l18b', 'L18b', 'u1', [{ op: 'settle_snap', session_id: S1, rev: 1, content: { ten: {}, pay: [] }, used: {}, missing: [] }]);
      ok('L18b 帯の字は同じ', ((await txt(A.pg, '#rHeld b')) || '') === tgHead, await txt(A.pg, '#rHeld'));
      ok('L18b 締めた日＝［卓を戻して送る］なし・「この日は締めたので送れません。」＋［捨てる］', !(await has(A.pg, '#rTgBack')) && (await txt(A.pg, '#rTgNote')) === 'この日は締めたので送れません。' && (await has(A.pg, '#rHeld #rDrop')), await txt(A.pg, '#rHeld'));
      await shot(A.pg, 'l18b');
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }

    // L18c TBLGONE v2 §2：L でない人＝「消した人に［戻す］を押してもらうと保存されます。」＋［捨てる］（戻す釦なし）
    if (want('L18c')) try { NM = 'L18c';
      const A = await tgSetup('l18c', 'L18c', 'u2');
      ok('L18c 帯の字は同じ', ((await txt(A.pg, '#rHeld b')) || '') === tgHead, await txt(A.pg, '#rHeld'));
      ok('L18c L でない人＝［卓を戻して送る］なし・「消した人に［戻す］を押してもらうと保存されます。」＋［捨てる］', !(await has(A.pg, '#rTgBack')) && (await txt(A.pg, '#rTgNote')) === '消した人に［戻す］を押してもらうと保存されます。' && (await has(A.pg, '#rHeld #rDrop')), await txt(A.pg, '#rHeld'));
      const w0 = writes('L18c').length; await A.pg.click('#rDrop'); await waitFor(async () => !(await has(A.pg, '#rHeld')), 5000);
      ok('L18c［捨てる］＝帯が消え・何も送らない・卓2 は消えたまま', !(await has(A.pg, '#rHeld')) && writes('L18c').length === w0 && DB.get('l18c').st.tables.find((t) => t.table_id === T(2)).voided === true);
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }

    // L19 DBLTAP：［入れる］を2度押し＝2回目が同じ所の［n回目の点を入れる］に当たっても次の入力を開かない（離れた所の押し・0.7秒の後は開く）
    if (want('L19')) try { NM = 'L19';
      d3Seed('l19');
      const A = await device('L19', 'u1', seedOf('u1', 'l19'));
      await openL(A.pg, 'l19'); await A.pg.waitForSelector('#rAdd');
      const toEntry = async () => { for (let i = 0; i < 4; i++) await put(A.pg, i, four[i]); await kpk(A.pg, 'ok'); };
      // 押した所つきの押しを直に送る（画面の置き場・台のずれに頼らない＝見送りの道を作らない）。［入れる］は (x,y) で押し、描き直しの直後に［n回目の点を入れる］を (rx,ry) で押す
      const tap2 = (rx, ry) => A.pg.evaluate(([rx, ry]) => { const ev = (x, y) => new MouseEvent('click', { bubbles: true, cancelable: true, clientX: x, clientY: y }); document.querySelector('#eOk').dispatchEvent(ev(120, 300)); const b = document.querySelector('#rAdd'); if (b) b.dispatchEvent(ev(rx, ry)); return !!b; }, [rx, ry]);
      // 1) 同じ所の2度押し（±24px の内）＝次の入力を開かない
      await A.pg.click('#rAdd'); await A.pg.waitForSelector('[data-c="0"]'); await toEntry();
      const dt = await tap2(130, 310);
      await waitFor(() => opsOf('L19', 'hanchan_start').length > 0, 5000); await sleep(300);
      ok('L19 ［入れる］の直後に［n回目の点を入れる］が在る（台の確かめ）', dt);
      ok('L19 2度押し＝次の入力を開かない・半荘は1つ', !(await has(A.pg, '#eOk')) && (await has(A.pg, '#rAdd')) && opsOf('L19', 'hanchan_start').length === 1, [await has(A.pg, '#eOk'), opsOf('L19', 'hanchan_start').length]);
      await sleep(800); await A.pg.click('#rAdd');
      ok('L19 少し後に押せば開く', !!(await A.pg.waitForSelector('#eOk', { timeout: 4000 }).catch(() => null)));
      // 2) 0.7秒の内でも離れた所（24px より外）の押しは開く（人が狙って押した物・試験の速い押し）
      await toEntry(); await tap2(180, 300);
      ok('L19 0.7秒の内でも離れた所の押しは開く', !!(await A.pg.waitForSelector('#eOk', { timeout: 4000 }).catch(() => null)));
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }
    // L22 LGZENIN（lgzenin_sadame v1.1・司さん 12-14「リーグやのになんで全員の名前が下にでてきてないん？」）：リーグの卓の頁の下＝その日の全員・他の卓の人は日の額と家の卓の名だけ（± 無し）
    if (want('L22')) try { NM = 'L22';
      mkRoom('l22'); mkLeague('l22', { league_id: LID, rules: LR4 });
      seed('l22', [day(S1), tb(T(1), S1, '卓1'), tb(T(2), S1, '卓2'), seats(T(1), M.slice(0, 4)), seats(T(2), M.slice(4, 8)), H(U(321), T(1), M.slice(0, 4), [40000, 30000, 20000, 10000]), H(U(322), T(2), M.slice(4, 8), [40000, 30000, 20000, 10000])]);
      const A = await device('L22', 'u1', seedOf('u1', 'l22'));
      await openL(A.pg, 'l22'); await A.pg.waitForSelector('#vRoom .r-mado .r-w');
      const cs = await A.pg.$$eval('#vRoom .r-mado .r-w', (ws) => ws.map((w) => ({ n: (w.querySelector('.r-w-name') || {}).textContent, big: ((w.querySelector('.r-w-big') || {}).textContent || '').replace(/[^0-9,+\-−]/g, ''), o: w.classList.contains('r-w-other'), pm: w.querySelectorAll('.r-pm').length, k: w.querySelectorAll('.r-w-k').length, home: (w.querySelector('.r-w-home') || {}).textContent || null })));
      const num = (s) => Number(String(s).replace(/,/g, '').replace('−', '-'));
      const A4 = cs.filter((c) => !c.o), B4 = cs.filter((c) => c.o);
      ok('L22 札は日の8人・卓1 の4人が先・卓2 の4人が後', cs.length === 8 && A4.map((c) => c.n).join() === NAMES.slice(0, 4).join() && B4.map((c) => c.n).join() === NAMES.slice(4, 8).join(), JSON.stringify(cs));
      ok('L22 他の卓の人＝± の行も［−］［＋］も無い・家の卓「卓2」', B4.every((c) => c.pm === 0 && c.k === 0 && c.home === '卓2'), JSON.stringify(B4));
      ok('L22 この卓の人は ± が残る', A4.every((c) => c.pm > 0), JSON.stringify(A4));
      ok('L22 同じ点の卓2 の人の額＝卓1 の同じ席の人の額・全員の和0', B4.every((c, i) => c.big === A4[i].big && c.big !== '') && cs.reduce((a, c) => a + num(c.big), 0) === 0, JSON.stringify(cs.map((c) => c.big)));
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }

    // L22U CHIPUCHIWAKE v1.1（12-14 司さん「合計の下にポイントだけ・祝儀などだけ」）：札の合計の下に「ポイント」「祝儀など」の2行・ポイント＋祝儀など＝合計・他の卓の人の札にも
    if (want('L22U')) try { NM = 'L22U';
      mkRoom('l22u'); mkLeague('l22u', { league_id: LID, rules: LR4 });
      seed('l22u', [day(S1), tb(T(1), S1, '卓1'), tb(T(2), S1, '卓2'), seats(T(1), M.slice(0, 4)), seats(T(2), M.slice(4, 8)), H(U(331), T(1), M.slice(0, 4), [40000, 30000, 20000, 10000]), H(U(332), T(2), M.slice(4, 8), [40000, 30000, 20000, 10000]),
        { op: 'extra_add', table_id: T(1), member_id: M[0], kind: 'chip', add: 3 }, { op: 'extra_add', table_id: T(1), member_id: M[1], kind: 'chip', add: -3 }]);
      const A = await device('L22U', 'u1', seedOf('u1', 'l22u'));
      await openL(A.pg, 'l22u'); await A.pg.waitForSelector('#vRoom .r-mado .r-w');
      const num = (s) => { const t = String(s || '').replace(/[−–]/g, '-').replace(/[^\d\-]/g, ''); return t === '' || t === '-' ? null : Number(t); };
      const cs = await A.pg.$$eval('#vRoom .r-mado .r-w', (ws) => ws.map((w) => { const q = (s) => (w.querySelector(s) || {}).textContent || ''; return { n: q('.r-w-name'), big: q('.r-w-big'), hl: q('.r-w-han .r-w-sl'), han: q('.r-w-han .r-w-sv'), el: q('.r-w-ex .r-w-sl'), ex: q('.r-w-ex .r-w-sv'), o: w.classList.contains('r-w-other') }; }));
      const V = cs.map((c) => ({ ...c, B: num(c.big), H: num(c.han), X: num(c.ex) }));
      ok('L22U 8人の札すべてに「ポイント」「祝儀など」の2行（他の卓の人も）', V.length === 8 && V.every((c) => c.hl === 'ポイント' && c.el === '祝儀など' && c.H !== null && c.X !== null) && V.filter((c) => c.o).length === 4, JSON.stringify(cs));
      ok('L22U どの札も ポイント＋祝儀など＝合計・ポイントの和0', V.every((c) => c.H + c.X === c.B) && V.reduce((a, c) => a + c.H, 0) === 0, JSON.stringify(V.map((c) => [c.n, c.B, c.H, c.X])));
      // 1枚＝2pt（chip_pt10 20）・rate 50＝1枚 100 点：山田 +3枚＝+300・2人目 −3枚＝−300・他は 0／同じ点の卓2 の同じ席の人とポイントが同じ
      ok('L22U 祝儀など＝チップの額（+300・−300・他 0）・ポイントは同じ点の卓2 の人と同じ', V[0].X === 300 && V[1].X === -300 && V.slice(2).every((c) => c.X === 0) && [0, 1, 2, 3].every((i) => V[i].H === V[4 + i].H), JSON.stringify(V.map((c) => [c.n, c.B, c.H, c.X])));
      await shot(A.pg, 'l22u_uchiwake');
    } catch (e) { fail++; bad.push('止まった ' + NM + ': ' + String(e.message || e).split(String.fromCharCode(10)).slice(0, 3).join(' | ')); }
  } catch (e) { fail++; bad.push('止まった: ' + String(e.message || e).split('\n').slice(0, 6).join(' | ')); }
  for (const c of ctxs) await c.close().catch(() => {});
  return { pass, fail, bad, hold };
}

const G = 'js/gamen-room.mjs';
const MUT = [
  { file: G, from: "h += '</table></div>' + skipNote(r.skipped, 'tSkip') + '</div>';", to: "h += '</table></div></div>';", name: 'YOMENAI リーグの全体の順位で読めない半荘を黙って外す（L7S）', only: 'L7S' },
  { file: G, from: "h += '</table></div>' + skipNote(tr.skipped).replace(", to: "h += '</table></div>' + ''.replace(", name: 'YOMENAI 卓ごとの順位で読めない半荘を黙って外す（L7S）', only: 'L7S' },
  { file: G, from: "const exBig = addS(w.big, -w.hanBig), sub =", to: "const exBig = addS(w.big, 0), sub =", name: 'CHIPUCHIWAKE 祝儀などを合計から引かない（L22U）', only: 'L22U' },
  { file: G, from: "h += sub('r-w-han', 'ポイント', w.hanBig) + sub('r-w-ex', '祝儀など', exBig);", to: "h += sub('r-w-ex', '祝儀など', exBig);", name: 'CHIPUCHIWAKE ポイントの行が無い（L22U）', only: 'L22U' },
  { file: 'lib/room-state.mjs', from: '  dayT.forEach((t, i) => {', to: '  [].forEach((t, i) => {', name: 'LGZENIN 他の卓の窓の人を足さない（L22）', only: 'L22' },
  { file: G, from: "if (w.other) { h += (w.other.label", to: "if (false) { h += (w.other.label", name: 'LGZENIN 他の卓の人にも ± を出す（L22）', only: 'L22' },
  { file: G, from: 'const ops = lwStopOps(p); p.lwNid', to: 'const ops = []; p.lwNid', name: 'STOPTAKU 人を0にした卓に印を送らない（L21）', only: 'L21' },
  { file: G, from: 'cn(t.seats || []) === cn(ms) && !st0) continue;', to: 'cn(t.seats || []) === cn(ms)) continue;', name: 'STOPTAKU やめた卓に同じ席を入れても送らない（印が残る・L21）', only: 'L21' },
  { file: G, from: 'const b = stopT(lt) ? [] : baseSeats(st, t.table_id, k).seats;', to: 'const b = baseSeats(st, t.table_id, k).seats;', name: 'STOPTAKU ［次の対局へ］の下書きにやめた卓の古い席（L21）', only: 'L21' },
  { file: G, from: 'const s0 = stopT(t) ? [] : (baseSeats(st, t.table_id, t.rules.players).seats', to: 'const s0 = (baseSeats(st, t.table_id, t.rules.players).seats', name: 'STOPTAKU やめた卓から［人を替える］を開くと古い席（L21）', only: 'L21' },
  { file: G, from: "if (!p.lwSwap) { // 本番前 taiketsu 止め1", to: 'if (false) { //', name: 'LGSWAP 1回戦の始めも直送（電波なしで始められない・L20）', only: 'L20' },
  { file: G, from: " + (at ? ' data-at=\"' + esc(at) + '\"' : '') + ", to: ' + ', name: 'LGSEATMARK：札に卓の印を付けない（L9b）', only: 'L9b' },
  { file: G, from: "    else if (k === 'ok' && page === 'pick' && picking) paintElse();", to: '', name: 'LGSEATMARK：合図の読み直しで札を塗り直さない（L9b）', only: 'L9b' },
  { file: G, from: "if (b) for (const m of b) if (!mp.has(m)) mp.set(m,", to: 'if (b) for (const m of b.slice(0, 2)) if (!mp.has(m)) mp.set(m,', name: 'LGSEATMARK：3人の卓の3人目に印が無い（L9b）', only: 'L9b' },
  { file: 'css/gamen.css', from: ".chips button[data-at] { display: inline-flex; align-items: center; gap: 6px; background: var(--c-seg);", to: '.chips button[data-at] { display: inline-flex; align-items: center; gap: 6px; background: var(--c-men);', name: 'LGSEATMARK：印の札の地が空いている人と同じ（L9b）', only: 'L9b' },
  { file: G, from: "const seats = lgT ? nextSeats(st, table.table_id, n, { league: true }) || (ls && ls.length !== n ? ls : null) : dS || kSeats || ls || preSeats();", to: 'const seats = dS || kSeats || ls || preSeats();', name: 'リーグの日も前の半荘の人（L1）', only: 'L1' },
  { file: G, from: "const seats = lgT ? nextSeats(st, table.table_id, n, { league: true })", to: "const seats = lgT ? (ls && ls.length === n ? ls : null)", name: '他の卓と重なっても前の半荘で始める（L1）', only: 'L1' },
  { file: G, from: "if (ops.some((o) => o.op === 'table_seats')) {", to: 'if (false) {', name: '4n 人を替えた組も開き直して替えた人を落とす（L11）', only: 'L11' },
  { file: G, from: "const tSeats = lgDay(t) && isL() &&", to: 'const tSeats = false &&', name: 'L の［人を替える］で卓の席を送らない（L2）', only: 'L2' },
  { file: G, from: "if (e.tSeats && lgDay(tOf(e.tid)) && isL()) {", to: 'if (lgDay(tOf(e.tid))) {', name: 'L でない人の［人を替える］でも卓の席を送る（L3）', only: 'L3' },
  { file: G, from: "'<p class=\"r-hint\" id=\"pOnly\">この半荘だけ</p>'", to: "''", name: '「この半荘だけ」を出さない（L3）', only: 'L3' },
  { file: G, from: "(!p.only && nonL(tOf(p.tid)) ?", to: '(!p.only ?', name: 'L にも「この半荘だけ」（L2）', only: 'L2' },
  { file: G, from: "['room', 'seisan', 'rules', 'tochu', 'rireki'].includes(page)) render(); }", to: "['room', 'seisan', 'rules', 'rireki'].includes(page)) render(); }", name: '途中経過を読み直しで描き直さない（L7）', only: 'L7' },
  { file: G, from: "for (const x of r.rows) {", to: 'for (const x of r.rows.slice().reverse()) {', name: '全体の順位を逆に並べる（L7）', only: 'L7' },
  { file: 'lib/league-rank.mjs', from: "if (rank_by === 'pt') return (a, b) => b.han10 - a.han10;", to: "if (rank_by === 'pt') return (a, b) => b.pt10 - a.pt10;", name: 'CHIPUCHIWAKE 順位を合計で並べる（L7U）', only: 'L7U' },
  { file: G, from: "fmtPt(rkAll ? x.pt10 : x.han10) + '</td>'", to: "fmtPt(x.pt10) + '</td>'", name: 'CHIPUCHIWAKE［ポイント］でも合計を出す（L7U）', only: 'L7U' },
  { file: G, from: "const v = b.dataset.rkv === 'all'; if (v === rkAll) return; rkAll = v; render();", to: "const v = b.dataset.rkv === 'all'; if (v === rkAll) return; rkAll = v;", name: 'CHIPUCHIWAKE［合計］を押しても描き直さない（L7U）', only: 'L7U' },
  { file: G, from: "const rbH = rkAll && rb !== 'avg_rank'", to: "const rbH = false && rb !== 'avg_rank'", name: 'CHIPUCHIWAKE 直し2［合計］でも見出しはポイント（L7U）', only: 'L7U' },
  { file: G, from: 'const r = leagueRank(st, { rank_by: rb, complete: lgDone, all: rkAll });', to: 'const r = leagueRank(st, { rank_by: rb, complete: lgDone });', name: 'CHIPUCHIWAKE 直し2［合計］でも全体をポイントで並べる（L7U）', only: 'L7U' },
  { file: G, from: 'const tr = rkAll ? tableRank(st, hd, { all: true }) :', to: 'const tr = rkAll ? tableRank(st, hd) :', name: 'CHIPUCHIWAKE 直し2［合計］でも卓ごとをポイントで並べる（L7U）', only: 'L7U' },
  { file: G, from: 'const tr = rkAll ? tableRank(st, hd, { all: true }) :', to: 'const tr = false ? tableRank(st, hd, { all: true }) :', name: 'CHIPUCHIWAKE 直し2［合計］でも卓ごとは回戦の pt（L7U）', only: 'L7U' },
  { file: G, from: "<th>' + (rkAll ? '合計' : 'pt') + '</th></tr>'", to: "<th>pt</th></tr>'", name: 'CHIPUCHIWAKE 直し2 卓ごとの列の頭を替えない（L7U）', only: 'L7U' },
  { file: G, from: "const r = leagueRank(st, { rank_by: rb, complete: lgDone, all: rkAll });", to: 'const r = leagueRank(st, { rank_by: rb, complete: true, all: rkAll });', name: '読めなくても数を出す（L8）', only: 'L8' },
  { file: G, from: "|| ln !== loadNote || ld !== lgDone) rerender();", to: '|| ln !== loadNote) rerender();', name: '読めなかった時に途中経過を描き直さない（L8）', only: 'L8' },
  { file: G, from: "readLeague(rid, LG, lgDone ? sn : null)", to: 'readLeague(rid, LG, sn)', name: '読めていない間も since を付ける（L8）', only: 'L8' },
  { file: G, from: "lgEndSid(sid) && !st.settles.some((x) => x.session_id === sid) && dayHeads(sid).length > 1;", to: 'lgEndSid(sid) && !st.settles.some((x) => x.session_id === sid);', name: '卓が1つの日も［卓を消す］（L10）', only: 'L10' },
  { file: G, from: 'if (chainPts(hd)) { takuDel = hd; render(); return; }', to: '', name: '点が在っても確かめずに消す（L10）', only: 'L10' },
  { file: G, from: "b.onclick = () => takuVoid(b.dataset.tkback, false);", to: 'b.onclick = () => takuVoid(b.dataset.tkback, true);', name: '［戻す］で消す印を送る（L10）', only: 'L10' },
  { file: G, from: "const nx = v ? dayHeads(sid)[0] : st.tables.find((t) => t.table_id === hd);", to: 'const nx = null;', name: '消した・戻した後に卓を移らない（L10）', only: 'L10' },
  { file: G, from: "const takuCan = (sid) => !!LG && isL() &&", to: 'const takuCan = (sid) => !!LG &&', name: 'L でない人にも［この卓を消す］（L10）', only: 'L10' },
  { file: G, from: "    if (rs.length < 2) return v;", to: '    return v;', name: '卓の表を回戦で分けない（L9）', only: 'L9' },
  { file: G, from: "const say = p.seats.filter((m) => mp.has(m))", to: 'const say = p.seats.filter((m) => false && mp.has(m))', name: '他の卓の人に赤い1行を出さない（L9b）', only: 'L9b' },
  { file: G, from: "const r = rs.length ? rs.find((x) => x.no === want) || rs[rs.length - 1] : null;", to: 'const r = null;', name: '途中経過を回戦で分けない（L7）', only: 'L7' },
  { file: G, from: "const rs = rounds(st, hd), want = tKai && tKai.get(hd);", to: 'const rs = rounds(st, hd), want = null;', name: '途中経過で選んだ回戦を見ない（L7）', only: 'L7' },
  { file: G, from: "if (!table || !lgOn(table.table_id) || !isL() || VIEW", to: 'if (!table || !lgOn(table.table_id) || VIEW', name: 'L でない人にも［次の対局へ］（L9）', only: 'L9' },
  { file: G, from: "'<button class=\"btn btn-line\" id=\"rNext\"' + (c.ok ? '' : ' disabled')", to: "'<button class=\"btn btn-line\" id=\"rNext\"' + ''", name: '空の回戦でも［次の対局へ］を押せる（L9・L12）', only: 'L9,L12' },
  { file: G, from: "if (cn(t.seats || []) !== cn(seats)) ops.push(", to: 'if (false) ops.push(', name: '人を替えても table_seats を送らない（L9）', only: 'L9' },
  { file: G, from: "if (cn(t.seats || []) !== cn(seats)) ops.push(", to: 'ops.push(', name: '人を替えなくても table_seats を送る（L12）', only: 'L12' },
  { file: G, from: "if (hasKai(st, e.tid)) { const lk = tOf(e.tid).kai;", to: 'if (true) { const lk = tOf(e.tid).kai || 1;', name: 'kai の鍵の無い卓にも kai を送る（L14）', only: 'L14' },
  { file: G, from: "op.kai = Number.isInteger(e.kai0) && e.kai0 >= 1 && e.kai0 <= lk ? e.kai0 : lk;", to: 'op.kai = lk;', name: '開いた時の回戦でなく今の回戦へ入れる（L13）', only: 'L13' },
  { file: G, from: "if (at && typeof at === 'object' && at.what === 'kai_old' && Number.isInteger(at.kai)) return kaiOldDrop(head, at, so);", to: '', name: 'STALEPT 倉庫の kai_old で組を消さない（L13 卓1）', only: 'L13' },
  { file: G, from: "if (so && so.op === 'hanchan_start' && at && typeof at === 'object' && at.what === 'kai_old'", to: "if (false && so && so.op === 'hanchan_start' && at && typeof at === 'object' && at.what === 'kai_old'", name: 'STALEPT 押す前の kai_old で止めない（L13 卓2）', only: 'L13' },
  { file: G, from: "if (page === 'room') staleNotes.forEach(", to: "if (false) staleNotes.forEach(", name: 'STALEPT 帯を出さない（L13）', only: 'L13' },
  { file: G, from: "staleNotes = [...staleNotes, t].slice(-5); keep(STALEK, staleNotes);", to: 'staleNotes = [...staleNotes, t].slice(-5);', name: 'STALEPT 帯を端末に残さない（開き直しで消える・L13）', only: 'L13' },
  { file: G, from: "kai0 = Number.isInteger(picking.kai0) ? picking.kai0 : curKai(st, t.table_id);", to: 'kai0 = curKai(st, t.table_id);', name: '［人を替える］の後に開いた時の回戦を落とす（L13）', only: 'L13' },
  { file: G, from: "if (s.kind === 'conflict') { since = null; sync(); H.lost = true; return false; }", to: "if (s.kind === 'conflict') { H.lost = true; return false; }", name: 'conflict の後に読み直さない（L12）', only: 'L12' },
  { file: G, from: "offline: '電波がつながってから、もう一度［始める］を押してください。' }", to: "x: '' }", name: 'NEXTOFF ［次の対局へ］の電波の字を外す（L12o i・ii）', only: 'L12o' },
  { file: G, from: "if (outbox.length && offline() && H.words && H.words.offline) return say(H.words.offline);", to: '', name: 'NEXTOFF 止め1 並びが残る時の電波の字を外す（L12o ii）', only: 'L12o' },
  { file: G, from: "nextNote = '他の端末が先に次の対局へ進めました。", to: "nextNote = null && '", name: '先を越された字を出さない（L12）', only: 'L12' },
  { file: G, from: 'seatPeople: r.no === rs[rs.length - 1].no ? v.seatPeople : [] };', to: 'seatPeople: v.seatPeople };', name: 'TBLPPL 見るだけの過去の回戦にも今の席の人を足す（L15p）', only: 'L15p' },
  { file: G, from: '    if (VIEW && LG && table) h += kaiTakuHtml(v);', to: '    if (false) h += kaiTakuHtml(v);', name: '見るだけで回戦を縦に並べない（L15）', only: 'L15' },
  { file: G, from: 'if (nm && nm.textContent !== best.dataset.nm) nm.textContent = best.dataset.nm; ', to: '', name: 'TAKUSWIPE 動かしても横の卓の名が替わらない（L15k）', only: 'L15k' },
  { file: 'css/gamen.css', from: '.r-kt-pg { flex: 0 0 100%;', to: '.r-kt-pg { flex: 0 0 60%;', name: 'TAKUSWIPE 表が1卓の幅でない（L15k）', only: 'L15k' },
  { file: G, from: 'return r && r.liveIds.length && (', to: 'return r && (', name: 'KAISENTAKU 半荘の無い卓にも釦（L15k）', only: 'L15k' },
  { file: G, from: "rirekiOk() && !(VIEW && LG) ?", to: 'rirekiOk() ?', name: 'KAISENTAKU 見るだけのリーグにも対局履歴の釦（L15k）', only: 'L15k' },
  { file: G, from: "return (p.many ? k + '回戦 ' : '') + m + '回目';", to: "return m + '回目';", name: '次の半荘の名に回戦を付けない（L9）', only: 'L9' },
  { file: G, from: "(rirekiOk() && !(VIEW && LG) ? '<button type=\"button\" class=\"btn-s\" id=\"rRireki\">対局履歴</button>' : '')", to: "''", name: 'RIREKI［対局履歴］釦を出さない（L9）', only: 'L9' },
  { file: G, from: "if (!r || !r.liveIds.length) continue;", to: "if (!r || !r.liveIds.length || x !== d[0]) continue;", name: 'RIREKI 対局履歴に1つ目の卓だけ（L9）', only: 'L9' },
  { file: G, from: "bar({ back: rirekiBack ? '対局履歴' : '対局', onBack: toRoom,", to: "bar({ back: '対局', onBack: toRoom,", name: 'RIREKI 対局履歴から開いた直す頁の戻る釦を「対局」のまま（L9）', only: 'L9' },
  { file: G, from: "    hyouAll(el); // RIREKI 直し", to: '    // x', name: 'RIREKI 対局履歴を描いた時に表を合わせない（L9）', only: 'L9' },
  { file: G, from: "page = rirekiBack && page === 'edit' ? 'rireki' : 'room';", to: "page = 'room';", name: 'RIREKI 直した後に対局履歴へ戻らない（L9）', only: 'L9' },
  { file: G, from: '    // LGFIX v3 F1：リーグの日に［対局を中断］は出さない（中断は作らない・司さん 12-06）', to: "    if (table && lgEndSid(sid) && isL()) h += '<button class=\"btn btn-main\" id=\"rEnd\">対局を中断</button>';", name: 'F1 リーグの日の L に［対局を中断］を戻す（L4・L5）', only: 'L4,L5' },
  { file: G, from: "(endN || lgEndSid(sid) ? '' :", to: "(endN ? '' :", name: 'F5 リーグの日に［精算を見る］を出す（L4・L6）', only: 'L4,L6' },
  { file: G, from: "if (LG && isL() && !shut() && !lgGone()) h += lgEndHtml('r');", to: "if (LG && isL() && !shut() && !lgGone()) h += '<button class=\"btn btn-line\" id=\"rZ\">x</button>' + lgEndHtml('r');", name: 'LGENDPOS［次の対局へ］と［リーグを終了］の間に別の釦（L4）', only: 'L4' },
  { file: G, from: '    h += nextBtnHtml(v);', to: "    h += nextBtnHtml(v) + '<div class=\"r-mado\"></div>';", name: 'LGENDPOS 人ごとの札が［リーグを終了］より上（L4）', only: 'L4' },
  { file: 'js/gamen-league.mjs', from: 'if (x.played && x.played.get(l.league_id) === true) h +=', to: 'if (false) h +=', name: 'F2 点が入ったリーグにも［途中経過］［再開］を出さない（L16）', only: 'L16' },
  { file: 'js/gamen-league.mjs', from: '&amp;view=1&amp;from=list">途中経過</a>', to: '">途中経過</a>', name: 'F2［途中経過］が見るだけでない（日を開く）（L16）', only: 'L16' },
  { file: 'js/gamen-league.mjs', from: 'if (r && r.ok === true && r.st) m.set(l.league_id, leaguePlayed(r.st));', to: 'm.set(l.league_id, !(r && r.ok === true && r.st) || leaguePlayed(r.st));', name: 'F2 読めないリーグに［途中経過］（L17）', only: 'L17' },
  { file: 'lib/league-rank.mjs', from: '(st.hanchans || []).some((h) => h && !h.voided && ts.has(h.table_id)', to: '(st.hanchans || []).some((h) => h && ts.has(h.table_id)', name: 'F2 取り消した半荘も点が入ったと見る（L17）', only: 'L17' },
  { file: G, from: 'else if (FROM_LIST) bar({ back:', to: 'else if (false) bar({ back:', name: 'F2 途中経過の ‹ が一覧でない（L16）', only: 'L16' },
  { file: 'js/gamen-taikyoku.mjs', from: "fromList = viewQ && !!q.get('league') && q.get('from') === 'list';", to: 'fromList = false;', name: 'F2 from=list を読まない（途中経過で開かない）（L16）', only: 'L16' },
  { file: G, from: 'try { localStorage.setItem(LASTT, t.table_id); }', to: 'try { }', name: 'F4 最後に開いた卓を覚えない（［再開］が卓1）（L16）', only: 'L16' },
  { file: G, from: "else if (hi.why === 'bad' && tblGone()) h +=", to: 'else if (false) h +=', name: 'TBLGONE 消された卓の帯を出さない（L18）', only: 'L18,L18c' },
  { file: G, from: 'id="rTgBack">卓を戻して送る', to: 'id="rTgGo">卓を戻して送る', name: 'TBLGONE 確かめずに戻して送る（L18）', only: 'L18' },
  { file: G, from: 'lgEndSid(g.sid) && !st.settles.some((x) => x.session_id === g.sid);', to: 'lgEndSid(g.sid);', name: 'TBLGONE 締めた日にも［卓を戻して送る］（L18b）', only: 'L18b' },
  { file: G, from: 'const tgCan = (g) => isL() &&', to: 'const tgCan = (g) => true &&', name: 'TBLGONE L でない人にも［卓を戻して送る］（L18c）', only: 'L18c' },
  { file: G, from: "outbox = [{ op_id: uuid(), ops: tableChain(st, g.hd).map((tid) => ({ op: 'table_edit', table_id: tid, voided: false })) }, ", to: 'outbox = [', name: 'TBLGONE 戻す組を作らない（L18）', only: 'L18' },
  { file: G, from: '{ ...it, op_id: uuid() }', to: '{ ...it }', name: 'TBLGONE 止まっていた組を同じ op_id で送る（L18）', only: 'L18' },
  { file: G, from: "if (s.err === 'bad' && s.at === 'table_id') sync();", to: '', name: 'TBLGONE S3 bad at table_id で読み直さない（L18）', only: 'L18' },
  { file: G, from: "if (q('#rTgNo')) q('#rTgNo').onclick = () => { tgAsk = false; rerender(); };", to: "if (q('#rTgNo')) q('#rTgNo').onclick = () => { if (q('#rTgGo')) q('#rTgGo').click(); };", name: 'TBLGONE［やめる］で送る（L18）', only: 'L18' },
  { file: G, from: 'if (Date.now() - eOkAt < 700 && Math.abs(ev.clientX - eOkX) < 24 && Math.abs(ev.clientY - eOkY) < 24) return; ', to: '', name: 'DBLTAP［入れる］の直後の［n回目の点を入れる］を捨てない（L19）', only: 'L19' },
  { file: G, from: '{ eOkAt = Date.now(); eOkX = ev.clientX; eOkY = ev.clientY; entryNext(); }', to: '{ eOkX = ev.clientX; eOkY = ev.clientY; entryNext(); }', name: 'DBLTAP［入れる］の時刻を残さない（L19）', only: 'L19' },
  { file: G, from: ' && Math.abs(ev.clientX - eOkX) < 24 && Math.abs(ev.clientY - eOkY) < 24) return; ', to: ') return; ', name: 'DBLTAP 所を見ず0.7秒の内は全部捨てる（L19 離れた押し）', only: 'L19' },
];
(async () => {
  LIB = await import(pathToFileURL(path.join(ROOT, 'lib/room-state.mjs')).href);
  LRK = await import(pathToFileURL(path.join(ROOT, 'lib/league-rank.mjs')).href);
  RL = await import(pathToFileURL(path.join(ROOT, 'lib/rules.mjs')).href);
  RULES = RL.rulesOk({ ...RL.defaultRules(4), rate: 100, chip_pt10: 20 }).rules;      // 部屋のルール
  LR4 = RL.rulesOk({ ...RL.defaultRules(4), rate: 50, chip_pt10: 20 }).rules;         // リーグの主（rate は部屋と違う 50）
  LR3 = RL.rulesOk({ ...RL.defaultRules(3), rate: 50, chip_pt10: 20 }).rules;         // リーグのもう一方（3人）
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
