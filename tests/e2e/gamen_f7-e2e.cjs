// F7（f7_sadame v4）［この部屋を出る］＋部屋の頁の名前の帯（L3）の e2e・WebKit。
// node gamen_f7-e2e.cjs <作業木> [--self] [--chromium]（既定 WebKit）・ONLY=T1,T2・MUTONLY=<壊しの名の一部>
// 台は gamen_c20-e2e.cjs の写し（本物の taikyoku.html に、ログインと sb()／rpc() だけ差し替えた gamen-core）。
// 偽の倉庫の room_leave＝倉庫と同じ順（入っていなければ gone → op_id の送り直し → 持ち主で他に人が居なければ bad alone → 外す・持ち主は継ぐ）。
// CTL.cutLeave＝出るを当てた後に返りを切る（503）・CTL.failRead＝読みを n 回落とす。
const http = require('http'), fs = require('fs'), path = require('path'), { pathToFileURL } = require('url');
const pw = require('playwright');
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
let LIB = null, RL = null, RULES = null, LR4 = null;
const DB = new Map();   // rid → { kind, name, rules, closed, read_ver, channel_key, st, results, roles, owner, leagues, days, links: {mid: uid}, claims: [] }
const LOG = [];
const CTL = {};         // dev → { forceWrite: [返し…], delayWrite: ms, holdWrite: bool, holdRead: bool }
const ctl = (dev) => (CTL[dev] = CTL[dev] || { forceWrite: [] });
const clone = (x) => JSON.parse(JSON.stringify(x));
const NOW = () => new Date().toISOString();
const sleep = (ms) => new Promise((s) => setTimeout(s, ms));
const pad = (n) => String(n).padStart(2, '0');
const TODAY = (() => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); })();
const NAMES = ['山田', '鈴木', '佐藤', '高橋', '加藤'];
const M = NAMES.map((_, i) => 'm' + (i + 1));
const U = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const LID = U(900);

/* ── 偽の倉庫（c20_sadame §1 の形）── */
const roleOf = (R, uid) => (uid === R.owner ? 'owner' : R.roles[uid] || null);
function fakeApply(R, ops, uid) {
  let st = clone(R.st); st.rules = R.rules;
  const days = clone(R.days);
  for (const op0 of ops) {
    const op = clone(op0);
    let lg = null;
    if (op.op === 'session_add' && op.league_id) { lg = R.leagues.find((l) => l.league_id === op.league_id); if (!lg) return { ok: false, err: 'bad', what: 'league_id' }; delete op.league_id; }
    const r = LIB.applyOps(st, [op], { roomRules: R.rules, now: NOW(), direct: op.op === 'table_rules' || LIB.PERSON_OPS.includes(op.op), role: roleOf(R, uid) || 'nyu' });
    if (!r.ok) return r.res;
    st = r.state; st.rules = R.rules;
    if (lg) { const s = st.sessions.find((x) => x.session_id === op.session_id); s.league_id = lg.league_id; days.push({ session_id: s.session_id, rules: clone(lg.rules), rules_alt: null }); }
    if (op.op === 'table_add') { const t = st.tables.find((x) => x.table_id === op.table_id); const d = days.find((x) => x.session_id === op.session_id); if (d) t.rules = clone(d.rules); }
  }
  return { ok: true, st, days };
}
/* 人の op の倉庫の決まり（§1d・mj_w_op の member_link／member_unlink）＝links の写しに順に当てる。返し＝{ ok, links, claims, results } か err */
function personOps(R, ops, uid) {
  const links = { ...R.links }; const claims = []; const results = []; let freed = false;
  for (let i = 0; i < ops.length; i++) {
    const op = ops[i];
    if (op.op === 'member_unlink') { if (links[op.member_id] === uid) { delete links[op.member_id]; freed = true; } results.push({}); continue; }
    if (op.op === 'member_link') {
      const cur = links[op.member_id];
      if (cur === uid) { results.push({}); continue; }
      const mine = Object.keys(links).find((k) => links[k] === uid);
      if (mine) return { ok: false, err: 'linked', i, member_id: mine };
      if (cur) { if (freed) return { ok: false, err: 'taken', i, member_id: op.member_id }; claims.push({ member_id: op.member_id, user_id: uid }); results.push({ claimed: true }); continue; }
      links[op.member_id] = uid; results.push({}); continue;
    }
    results.push({});
  }
  return { ok: true, links, claims, results };
}
function mkRoom(rid, { closed = false, names = NAMES, links = {} } = {}) {
  let st = LIB.emptyState(); st.rules = RULES;
  if (names.length) st = LIB.applyOps(st, names.map((nm, i) => ({ op: 'member_add', member_id: M[i], name: nm })), { roomRules: RULES, now: NOW(), role: 'kan' }).state;
  DB.set(rid, { kind: 'shared', name: '会' + rid, rules: RULES, closed, read_ver: 1, channel_key: 'ch-' + rid, st, results: new Map(), roles: { u1: 'kan', u2: 'nyu' }, owner: 'u1', leagues: [], days: [], links: { ...links }, claims: [] });
}
function seed(rid, ops) { const R = DB.get(rid); const a = fakeApply(R, ops, 'u1'); if (!a.ok) throw new Error('台の種が弾かれた ' + JSON.stringify(a)); R.st = a.st; R.days = a.days; R.read_ver++; }
/* 部屋＝今日の開催 s1・卓 t1（席なし・半荘なし）＝［＋名前］で人を選ぶ頁が開く */
const day0 = () => [{ op: 'session_add', session_id: 's1', date: TODAY, rate: 100 }, { op: 'table_add', table_id: 't1', session_id: 's1', label: '卓1' }];
function mkRoomT(rid, o = {}) { mkRoom(rid, o); seed(rid, day0()); }
const stOut = (st) => { const o = clone(st); delete o.rules; delete o.needs_upload; return o; };
function stPart(R, keep, uid) {
  const o = stOut(R.st);
  const sids = new Set(o.sessions.filter(keep).map((s) => s.session_id));
  const tids = new Set(o.tables.filter((t) => sids.has(t.session_id)).map((t) => t.table_id));
  o.sessions = o.sessions.filter((s) => sids.has(s.session_id)); o.tables = o.tables.filter((t) => tids.has(t.table_id));
  o.hanchans = o.hanchans.filter((h) => tids.has(h.table_id)); o.extras = o.extras.filter((x) => tids.has(x.table_id)); o.settles = (o.settles || []).filter((x) => sids.has(x.session_id));
  // §1a：me＝呼んだ人につながっている・taken＝ほかの人につながっている（user_id は出さない・無い鍵＝false）
  o.members = o.members.map((m) => { const u = R.links[m.member_id]; return u === uid ? { ...m, me: true } : u ? { ...m, taken: true } : m; });
  return o;
}
const lgOut = (l, uid) => ({ league_id: l.league_id, name: l.name, date_from: null, date_to: null, rank_by: 'pt', min_games: 0, players_main: l.rules.players, rules: l.rules, rules_alt: null, version: 1, voided: false, l: l.l_uid === uid });
function mjRead(uid, a) {
  const R = DB.get(a.p_room_id);
  if (!R || !roleOf(R, uid)) return { ok: false, err: 'gone' };
  const args = a.p_args || {};
  const room = { kind: R.kind, name: R.name, role: roleOf(R, uid), owner: roleOf(R, uid) === 'owner', closed: R.closed, rules: R.rules, channel_key: R.channel_key };
  if (args.since === R.read_ver) return { ok: true, same: true, read_ver: R.read_ver };
  if (a.p_what === 'league') {
    const l = R.leagues.find((x) => x.league_id === args.league_id);
    if (!l) return { ok: false, err: 'bad', what: 'league_id' };
    const days = R.days.filter((d) => (R.st.sessions.find((s) => s.session_id === d.session_id) || {}).league_id === l.league_id);
    const p = stPart(R, (s) => s.league_id === l.league_id, uid); p.sessions = p.sessions.map((s) => { const c = { ...s }; delete c.league_id; return c; });
    return { ok: true, read_ver: R.read_ver, room, league: lgOut(l, uid), days: clone(days), st: p };
  }
  return { ok: true, read_ver: R.read_ver, room, st: stPart(R, (s) => !s.league_id, uid), leagues: R.leagues.map((l) => lgOut(l, uid)) };
}
async function mjWrite(dev, uid, a) {
  const R = DB.get(a.p_room_id);
  if (!R || !roleOf(R, uid)) return { ok: false, err: 'gone' };
  if (R.results.has(a.p_op_id)) return R.results.get(a.p_op_id);
  if (a.p_ops.length === 1 && a.p_ops[0].op === 'room_leave') { // 終えた部屋でも出られる（倉庫の閉じた門より前）
    if (uid === R.owner) { const heir = Object.keys(R.roles).find((u) => u !== uid && R.roles[u]); if (!heir) return { ok: false, err: 'bad', i: 0, at: 'op', reason: 'alone' }; R.owner = heir; R.roles[heir] = 'kan'; }
    delete R.roles[uid];
    const res = { ok: true, read_ver: R.read_ver, results: [{}] }; R.results.set(a.p_op_id, res); return res;
  }
  if (R.closed) return { ok: false, err: 'bad', at: 'closed' };
  const p = personOps(R, a.p_ops, uid);
  if (!p.ok) { R.results.set(a.p_op_id, p); return p; }
  const r = fakeApply(R, a.p_ops, uid);
  if (!r.ok) { R.results.set(a.p_op_id, r); return r; }
  R.st = r.st; R.days = r.days; R.links = p.links; R.claims.push(...p.claims); R.read_ver++;
  const res = { ok: true, read_ver: R.read_ver, results: p.results }; R.results.set(a.p_op_id, res); return res;
}
const srv = http.createServer(async (q, r) => {
  let u = decodeURIComponent(q.url.split('?')[0]);
  if (u === '/__rpc') {
    let body = ''; try { for await (const c of q) body += c; } catch (_) { return; } // 画面が閉じて問いが切れた（aborted・ECONNRESET）＝答えずに捨てる（握らないと試験の箱ごと落ちる・33c4f7f の a25r で1回）
    const { fn, args, dev, uid } = JSON.parse(body);
    const c = ctl(dev);
    const send = (o, status = 200) => { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify(o && o.__http ? { data: null, error: { message: 'upstream' }, status: o.__http } : { data: o, error: null, status })); };
    if (fn === 'mj_read') { const e = { dev, fn, what: args.p_what, args: clone(args.p_args || {}) }; LOG.push(e); while (c.holdRead) await sleep(50); if (c.failRead) { c.failRead--; send({ __http: 503 }); return; } send(mjRead(uid, args)); return; }
    if (fn === 'mj_write') {
      const e = { dev, fn, op_id: args.p_op_id, ops: clone(args.p_ops) }; LOG.push(e);
      while (c.holdWrite) await sleep(50);
      if (c.delayWrite) await sleep(c.delayWrite);
      if (c.forceWrite.length && args.p_ops.some((o) => /^member_/.test(o.op))) { e.res = c.forceWrite.shift(); send(e.res); return; }
      e.res = await mjWrite(dev, uid, args); if (c.cutLeave && args.p_ops.some((o) => o.op === 'room_leave')) { c.cutLeave--; e.cut = true; send({ __http: 503 }); return; } send(e.res); return;
    }
    if (fn === 'mj_my_rooms') { send({ ok: true, rooms: [] }); return; }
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
  if (mutate && mutate.file && f.replace(/\\/g, '/').endsWith(mutate.file)) {
    for (const [from, to] of [[mutate.from, mutate.to], ...(mutate.also ? [mutate.also] : [])]) { if (!b.includes(from)) { console.log('✗ 壊しの字が無い ' + from); process.exit(2); } if (b.split(from).length !== 2) { console.log('✗ 壊しの字が2か所以上 ' + from); process.exit(2); } b = b.replace(from, to); }
  }
  r.writeHead(200, { 'content-type': MT[ext] || 'text/plain' }); r.end(b);
});

async function run(br, port) {
  let pass = 0, fail = 0; const bad = [];
  const ok = (name, c, info) => { if (c) pass++; else { fail++; bad.push(name + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 300) : '')); } };
  DB.clear(); LOG.length = 0; for (const k of Object.keys(CTL)) delete CTL[k];
  const ctxs = [];
  const device = async (dev, uid, seedLs) => {
    const ctx = await br.newContext({ viewport: { width: 390, height: 844 } }); ctxs.push(ctx);
    await ctx.addInitScript(([dev, uid, s]) => {
      window.__dev = dev; window.__uid = uid;
      if (!localStorage.getItem('__seeded')) { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)); localStorage.setItem('__seeded', '1'); }
    }, [dev, uid, seedLs || {}]);
    const pg = await ctx.newPage(); pg.setDefaultTimeout(SELF ? 6000 : 15000);
    if (process.env.DBG) pg.on('console', (m) => console.log('C', dev, m.text().slice(0, 200)));
    pg.on('pageerror', (e) => bad.push('頁の例外 ' + dev + ': ' + String(e.message || e).slice(0, 200)));
    return { pg, ctx };
  };
  const ctlRoom = (rid) => ({ room_id: rid, kind: 'shared', name: '会' + rid, role: 'kan', owner: true, rules: RULES, channel_key: 'ch-' + rid, at: 1 });
  const seedOf = (rid, more = {}) => ({ 'mj-rooms:u1': [ctlRoom(rid)], ...more });
  const txt = (pg, s) => pg.evaluate((x) => { const e = document.querySelector(x); return e ? e.textContent : null; }, s);
  const has = async (pg, s) => !!(await pg.$(s));
  const body = (pg) => pg.evaluate(() => document.getElementById('vRoom').textContent);
  const mw = (dev) => LOG.filter((x) => x.dev === dev && x.fn === 'mj_write' && x.ops.some((o) => /^member_(link|unlink)$/.test(o.op)));
  const candRows = (pg, nm) => pg.evaluate((n) => [...document.querySelectorAll('#pCand button')].filter((b) => { const s = b.querySelector('span'); return s && s.textContent === n; }).length, nm);
  const shape = (w) => w.ops.map((o) => o.op + ':' + o.member_id);
  const reads = (dev) => LOG.filter((x) => x.dev === dev && x.fn === 'mj_read').length;
  const waitFor = async (fn, ms, step = 50) => { const t0 = Date.now(); for (;;) { if (await fn()) return Date.now() - t0; if (Date.now() - t0 > ms) return -1; await sleep(step); } };
  const tags = (pg) => pg.evaluate(() => [...document.querySelectorAll('#pBase [data-pick]')].filter((b) => b.querySelector('.r-me-tag')).map((b) => b.dataset.pick));
  const openPick = async (pg, rid, lid) => {
    await pg.goto(`http://127.0.0.1:${port}/taikyoku.html?room=${rid}` + (lid ? '&league=' + lid : ''));
    await pg.waitForSelector('#vRoom [data-seats]'); await sleep(250);
    await pg.click('#vRoom [data-seats]'); await pg.waitForSelector('#pGo');
  };
  const openMe = async (pg, rid, lid) => { await openPick(pg, rid, lid); await pg.click('#pMeGo'); await pg.waitForSelector('#meNewGo'); };
  const meTxt = async (pg) => ((await txt(pg, '#meErr')) || '') + ((await txt(pg, '#pMeErr')) || '');
  const waitMsg = (pg, re, ms = 5000) => waitFor(async () => re.test(await meTxt(pg)), ms);
  const only = process.env.ONLY || '';
  const want = (k) => !only || only.split(',').includes(k);
  const step = async (k, f) => { if (!want(k)) return; try { await f(); } catch (e) { fail++; bad.push('止まった(' + k + ') ' + String(e && e.message || e).slice(0, 300)); } finally { for (const c of ctxs.splice(0)) await c.close().catch(() => {}); } };
  const PL = (u, rid) => 'mj-pending-leave:' + u + ':' + rid;
  const lsGet = (pg, k) => pg.evaluate((x) => localStorage.getItem(x), k).catch(() => '?');
  const roomsOf = async (pg, u) => { const s = await lsGet(pg, 'mj-rooms:' + u); try { return (JSON.parse(s || '[]') || []).map((x) => x.room_id); } catch { return ['?']; } };
  const memo = (rid, o = {}) => ({ room_id: rid, kind: 'shared', name: '会' + rid, role: 'nyu', owner: false, rules: RULES, channel_key: 'ch-' + rid, at: 1, ...o });
  const seedU = (u, rows) => ({ ['mj-rooms:' + u]: rows });
  const roomReady = async (pg) => { await pg.waitForSelector('#vRoom .r-top'); await sleep(400); };
  const openRoom = async (pg, rid) => { await pg.goto(`http://127.0.0.1:${port}/taikyoku.html?room=${rid}`); await roomReady(pg); };
  const rulesPage = async (pg) => { await pg.waitForFunction(() => { const r = document.getElementById('barR'); return r && !r.hidden && r.textContent === 'ルール'; }); await pg.click('#barR'); await pg.waitForSelector('#rRules'); await sleep(200); };
  const leaveW = (dev) => LOG.filter((x) => x.dev === dev && x.fn === 'mj_write' && x.ops.some((o) => o.op === 'room_leave'));
  const atHome = (pg) => waitFor(async () => { try { const p = await pg.evaluate(() => location.pathname); return p === '/' || p === '/index.html'; } catch { return false; } }, 6000);
  const lmsg = async (pg) => (await txt(pg, '#rLeaveMsg')) || '';
  const pressLeave = async (pg) => { if (!(await has(pg, '#rLeaveGo'))) { await pg.click('#rLeave'); await pg.waitForSelector('#rLeaveGo'); } await pg.click('#rLeaveGo'); };
  const LQ = '出ると、この部屋はホームから消えます。あなたの戦績は残ります。';
  const LOWN = 'あなたは部屋の持ち主（管）ではなくなります。入り直しても戻りません。';
  try {
    await step('T1', async () => {
      mkRoomT('r1');
      const A = await device('T1', 'u1', seedOf('r1'));
      await openRoom(A.pg, 'r1');
      ok('T1 部屋の頁には［この部屋を出る］が無い', !(await has(A.pg, '#rLeave')));
      await rulesPage(A.pg);
      ok('T1 ルールの頁に［この部屋を出る］', (await txt(A.pg, '#rLeave')) === 'この部屋を出る');
      await A.pg.click('#rLeave'); await A.pg.waitForSelector('#rLeaveQ');
      ok('T1 1回目＝確かめの字と［出る］［やめる］（ダイアログなし）', (await txt(A.pg, '#rLeaveQ')) === LQ && (await txt(A.pg, '#rLeaveGo')) === '出る' && (await txt(A.pg, '#rLeaveNo')) === 'やめる', await txt(A.pg, '#rLeaveBox'));
      ok('T1 持ち主＝持ち主でなくなる字', (await txt(A.pg, '#rLeaveOwn')) === LOWN, await txt(A.pg, '#rLeaveBox'));
      ok('T1 1回目では送らない', leaveW('T1').length === 0);
      await A.pg.click('#rLeaveNo'); await sleep(150);
      ok('T1 ［やめる］で戻る', (await has(A.pg, '#rLeave')) && !(await has(A.pg, '#rLeaveQ')));
      mkRoomT('r1n');
      const B = await device('T1n', 'u2', seedU('u2', [memo('r1n')]));
      await openRoom(B.pg, 'r1n'); await rulesPage(B.pg);
      await B.pg.click('#rLeave'); await B.pg.waitForSelector('#rLeaveQ');
      ok('T1 入（持ち主でない）＝持ち主の字は出さない', !(await has(B.pg, '#rLeaveOwn')));
    });
    await step('T2', async () => {
      mkRoomT('r2');
      const A = await device('T2', 'u2', seedU('u2', [memo('r2'), memo('rX')]));
      await openRoom(A.pg, 'r2'); await rulesPage(A.pg);
      const had = await lsGet(A.pg, 'mj-room:u2:r2');
      await pressLeave(A.pg);
      const home = await atHome(A.pg);
      const w = leaveW('T2');
      ok('T2 送りは1回・op は room_leave 1つだけ', w.length === 1 && JSON.stringify(w[0].ops) === JSON.stringify([{ op: 'room_leave' }]), w.map((x) => x.ops));
      ok('T2 倉庫で出た', !DB.get('r2').roles.u2);
      ok('T2 ok＝ホームへ', home >= 0);
      await sleep(300);
      ok('T2 写しの鍵（mj-room）を消した', had !== null && (await lsGet(A.pg, 'mj-room:u2:r2')) === null, had === null ? 'had null' : '');
      ok('T2 出るの印を消した', (await lsGet(A.pg, PL('u2', 'r2'))) === null);
      const rs = await roomsOf(A.pg, 'u2');
      ok('T2 端末の部屋の覚えから消した（他の部屋は残す）', !rs.includes('r2') && rs.includes('rX'), rs);
    });
    await step('T3', async () => {
      mkRoomT('r3'); DB.get('r3').roles = { u1: 'kan' };
      const A = await device('T3', 'u1', seedOf('r3'));
      await openRoom(A.pg, 'r3'); await rulesPage(A.pg);
      await pressLeave(A.pg);
      await waitFor(async () => /ほかに入っている人がいない/.test(await lmsg(A.pg)), 5000);
      ok('T3 1人だけの持ち主＝［部屋を消す］へ案内', (await lmsg(A.pg)) === 'ほかに入っている人がいないので出られません。［部屋を消す］を使ってください。', await lmsg(A.pg));
      ok('T3 出られない答え＝出るの印を消す', (await lsGet(A.pg, PL('u1', 'r3'))) === null);
      ok('T3 部屋に居る', (await A.pg.evaluate(() => location.pathname)) === '/taikyoku.html' && DB.get('r3').roles.u1 === 'kan');
    });
    await step('T4', async () => {
      mkRoomT('r4');
      const A = await device('T4', 'u2', seedU('u2', [memo('r4')]));
      await openRoom(A.pg, 'r4'); await rulesPage(A.pg);
      ctl('T4').cutLeave = 1;
      await pressLeave(A.pg);
      await waitFor(async () => /つながりませんでした/.test(await lmsg(A.pg)), 5000);
      ok('T4 返りが切れた＝もう一度の字・印は残す', /つながりませんでした/.test(await lmsg(A.pg)) && (await lsGet(A.pg, PL('u2', 'r4'))) === '1' && !DB.get('r4').roles.u2, [await lmsg(A.pg), await lsGet(A.pg, PL('u2', 'r4'))]);
      await pressLeave(A.pg);
      const home = await atHome(A.pg);
      const w = leaveW('T4');
      ok('T4 2回目は gone＝出られた＝ホームへ', home >= 0 && w.length === 2 && w[1].res && w[1].res.err === 'gone', w.map((x) => x.res));
      await sleep(300);
      ok('T4 鍵と覚えを消した', (await lsGet(A.pg, 'mj-room:u2:r4')) === null && (await lsGet(A.pg, PL('u2', 'r4'))) === null && !(await roomsOf(A.pg, 'u2')).includes('r4'));
    });
    await step('T5', async () => {
      mkRoomT('r5');
      const A = await device('T5', 'u2', seedU('u2', [memo('r5')]));
      await openRoom(A.pg, 'r5'); await rulesPage(A.pg);
      ctl('T5').cutLeave = 1;
      await pressLeave(A.pg);
      await waitFor(async () => /つながりませんでした/.test(await lmsg(A.pg)), 5000);
      // 押し直さずに入り直した（倉庫）＋開いた最初の読みが落ちる
      DB.get('r5').roles.u2 = 'nyu';
      ctl('T5').failRead = 1;
      await A.pg.goto(`http://127.0.0.1:${port}/taikyoku.html?room=r5`); await roomReady(A.pg); await sleep(300);
      await rulesPage(A.pg);
      await pressLeave(A.pg);
      await atHome(A.pg);
      const w = leaveW('T5');
      ok('T5 入り直した後の出る＝新しい op_id', w.length === 2 && w[0].op_id !== w[1].op_id, w.map((x) => x.op_id));
      ok('T5 倉庫で本当に出た', !DB.get('r5').roles.u2, DB.get('r5').roles);
    });
    await step('T6', async () => {
      mkRoomT('r6');
      const A = await device('T6', 'u2', seedU('u2', [memo('r6')]));
      await openRoom(A.pg, 'r6'); await rulesPage(A.pg);
      await A.ctx.setOffline(true);
      await pressLeave(A.pg); await sleep(300);
      ok('T6 電波なし＝送らず字', leaveW('T6').length === 0 && (await lmsg(A.pg)) === '電波がつながってから出られます。', await lmsg(A.pg));
      ok('T6 電波なし＝印を置かない', (await lsGet(A.pg, PL('u2', 'r6'))) === null);
      await A.ctx.setOffline(false);
    });
    await step('T7', async () => {
      mkRoomT('r7'); DB.get('r7').roles.u2 = 'kan';
      const A = await device('T7', 'u2', seedU('u2', [memo('r7', { role: 'nyu' })]));
      await openRoom(A.pg, 'r7'); await sleep(300); await rulesPage(A.pg);
      await A.pg.click('#rLeave'); await A.pg.waitForSelector('#rLeaveQ');
      ok('T7 後から管になった（控え nyu・読み kan）＝持ち主の字', (await txt(A.pg, '#rLeaveOwn')) === LOWN, await txt(A.pg, '#rLeaveBox'));
      const rows = JSON.parse((await lsGet(A.pg, 'mj-rooms:u2')) || '[]');
      ok('T7 控えの役を書き換えた', (rows.find((x) => x.room_id === 'r7') || {}).role === 'kan', rows);
    });
    await step('T8', async () => {
      mkRoomT('r8', { links: { m1: 'u1', m2: 'u1x', m3: 'u3', m4: 'u4', m5: 'u5' } });
      const A = await device('T8', 'u2', seedU('u2', [memo('r8')]));
      await openRoom(A.pg, 'r8');
      ok('T8 全員つながっている部屋でも自分の名前が無い＝部屋の頁に帯', (await has(A.pg, '#vRoom #pMeBand')) && (await txt(A.pg, '#vRoom #pMeGo')) === 'あなたの名前を選ぶ', (await body(A.pg)).slice(0, 200));
      await A.pg.click('#vRoom #pMeGo'); await A.pg.waitForSelector('#meNewGo', { timeout: 4000 }).catch(() => {});
      ok('T8 帯の釦＝あなたの名前の頁（新しい名前を足せる）', await has(A.pg, '#meNewGo'));
      mkRoomT('r8b', { links: { m2: 'u2' } });
      const B = await device('T8b', 'u2', seedU('u2', [memo('r8b')]));
      await openRoom(B.pg, 'r8b');
      ok('T8 つながった後＝部屋の頁に帯は出さない', !(await has(B.pg, '#vRoom #pMeBand')));
    });
  } finally { for (const c of ctxs) await c.close().catch(() => {}); }
  return { pass, fail, bad };
}
const GR = 'js/gamen-room.mjs';
const MUT = [
  { file: GR, from: "(room.owner === true || room.role === 'kan' ? '<p", to: "(false ? '<p", name: '持ち主の字を出さない', only: 'T1' },
  { file: GR, from: "if (typeof r.role === 'string' && r.role && r.role !== room.role) patch.role = r.role;", to: '', name: '読みで役を書き換えない', only: 'T7' },
  { file: GR, from: "p_op_id: uuid(), p_ops: [{ op: 'room_leave' }]", to: "p_op_id: '00000000-0000-4000-8000-00000000f7f7', p_ops: [{ op: 'room_leave' }]", name: '出るの op_id を使い回す', only: 'T5' },
  { file: GR, from: 'if (leaveOn()) { leaveDone(); return; }', to: '', name: '印の在る gone を出られたと見ない', only: 'T4' },
  { file: GR, from: 'try { forgetRoom(uid, rid); }', to: 'try { void 0; }', name: '端末の部屋の覚えを消さない', only: 'T2' },
  { file: GR, from: 'for (const k of [KEY(uid, rid), OUT(uid, rid),', to: 'for (const k of [OUT(uid, rid),', name: '写しの鍵を消さない', only: 'T2' },
  { file: GR, from: "if (s.err === 'bad' && d && d.reason === 'alone') return say(LEAVE_ALONE);", to: '', name: '1人の持ち主の字を出さない', only: 'T3' },
  { file: GR, from: 'dropLeave(); // 答えが決まった', to: '// 答えが決まった', name: '出られない答えで印を残す', only: 'T3' },
  { file: GR, from: "if (offline()) return say('電波がつながってから出られます。');", to: '', name: '出るの電波の門を抜く', only: 'T6' },
  { file: GR, from: 'const meBandOk = () => shared && !LG && meOk() && !myMember();', to: 'const meBandOk = () => false;', name: '部屋の頁に名前の帯を出さない', only: 'T8' },
  { file: GR, from: "if (s.kind === 'retry') return say(s.err === 'busy' ? '混んでいます。1分待ってもう一度押してください。' : 'つながりませんでした。電波を確かめてもう一度押してください。'); // 印は残す", to: "if (s.kind === 'retry') { dropLeave(); return say('つながりませんでした。電波を確かめてもう一度押してください。'); } // 印は残す", name: '返りが切れた時に印を消す', only: 'T4' },
];

(async () => {
  LIB = await import(pathToFileURL(path.join(ROOT, 'lib/room-state.mjs')).href);
  RL = await import(pathToFileURL(path.join(ROOT, 'lib/rules.mjs')).href);
  RULES = RL.rulesOk({ ...RL.defaultRules(4), rate: 100, chip_pt10: 20 }).rules;
  LR4 = RL.rulesOk({ ...RL.defaultRules(4), rate: 50, chip_pt10: 20 }).rules;
  await new Promise((s) => srv.listen(0, '127.0.0.1', s));
  const port = srv.address().port;
  const br = await (CHROMIUM ? pw.chromium : pw.webkit).launch();
  const nm = CHROMIUM ? 'Chromium' : 'WebKit';
  let code = 0;
  if (!SELF) {
    if (process.env.MUTAPPLY) mutate = MUT.find((x) => x.name.includes(process.env.MUTAPPLY));
    const r = await run(br, port);
    console.log(nm + ' ' + r.pass + '/' + (r.pass + r.fail));
    for (const b of r.bad) console.log('  ✗ ' + b);
    code = r.fail ? 1 : 0;
  } else {
    let red = 0;
    const base = process.env.ONLY;
    for (const m of MUT.filter((x) => !process.env.MUTONLY || x.name.includes(process.env.MUTONLY))) {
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

