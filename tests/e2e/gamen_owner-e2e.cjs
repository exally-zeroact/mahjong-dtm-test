// UNSENT-OWNER-A の画面の試験（memory/mahjong_unsent_owner_sadame_2026-12-27.md v9.1）＝同じ端末の別のタブで A がログインした時、B の部屋の未送信が A の券で出ない。
// 本物の js/gamen-*.mjs・本物の vendor/supabase-js・本物の js/exally-login.js を使い、倉庫の向き先（supa-config）だけを自分の http の偽の auth/rest へ向ける（本物の倉庫には1本も届かない・外へ出る呼びは止めて数える）。
// 偽の倉庫は来た呼びごとに券（Bearer の JWT）の sub・関数・部屋・op_id・来た頁（Referer）を LOG に残す。同じ context の2つの頁＝localStorage（mj-auth）を分け合う2つのタブ。
// ★期待値は手で書いた行（だれの券で・何が・何本・倉庫に何行）★＝画面の計算から作らない。
// node gamen_owner-e2e.cjs <作業木> [--self] [--chromium]（既定 WebKit）・ONLY=O1,O3 で段を選ぶ・OWN_SHOTS=<置き場> で絵を残す
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), { pathToFileURL } = require('url');
const pw = require(require.resolve('playwright', { paths: ['C:/Users/zeroa/Exally-test', process.cwd()] }));
const ROOT = path.resolve(process.argv[2]);
const SELF = process.argv.includes('--self') || process.argv.includes('--self-test'), CR = process.argv.includes('--chromium'), TAB2 = process.argv.includes('--tab2'); // --tab2＝同じ人が同じ部屋を2つのタブで開く段（W…）だけ（UNSENT-2TAB）
const SHOTS = process.env.OWN_SHOTS || '';
const MT = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const clone = (x) => JSON.parse(JSON.stringify(x));
const DAY = 24 * 3600e3;

/* ── 人と偽の券 ── */
const A = '00000000-0000-4000-8000-00000000000a', B = '00000000-0000-4000-8000-00000000000b';
const MAIL = { [A]: 'a-own@example.invalid', [B]: 'b-own@example.invalid' };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
let jti = 0;
const RT = new Map(); // refresh_token → 人
function session(uid) {
  const exp = Math.floor(Date.now() / 1000) + 60 * 24 * 3600, n = ++jti; // 60日＝時計を7日進めても券は切れない（切れの試しは 2b が持つ）
  const at = b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ sub: uid, exp, role: 'authenticated', aud: 'authenticated', jti: 'j' + n, session_id: 's' + n, name: 'あ' }) + '.c2ln';
  RT.set('rt' + n, uid);
  return { access_token: at, token_type: 'bearer', expires_in: 60 * 24 * 3600, expires_at: exp, refresh_token: 'rt' + n, user: { id: uid, aud: 'authenticated', role: 'authenticated', email: MAIL[uid], is_anonymous: false, app_metadata: {}, user_metadata: {} } };
}
const subOf = (h) => { const m = /^Bearer [^.]+\.([^.]+)\./.exec(h || ''); if (!m) return null; try { return JSON.parse(Buffer.from(m[1], 'base64url').toString('utf8')).sub; } catch { return null; } };

/* ── 偽の倉庫（1段ごとに作り直す） ── */
let LIB = null, RULES = null, STATS = null, mutate = null, PORT = 0;
let ENVN = 'test'; // supa-config の env（'prod'＝客の見た目＝テストの帯なし・向き先はどちらも自分の http）
let R = null, LOG = [], EXT = [], REFRESH = 0, CTL = {}, OUTN = 0; // OUTN＝ログアウトの呼びの数
const NM = ['山田', '鈴木', '佐藤', '高橋'], M = ['m1', 'm2', 'm3', 'm4'];
function mkRoom(o = {}) {
  let st = LIB.emptyState(); st.rules = RULES;
  const r = LIB.applyOps(st, [...M.map((m, i) => ({ op: 'member_add', member_id: m, name: NM[i] })),
    { op: 'session_add', session_id: 's1', date: '2026-12-27', rate: 100 }, { op: 'table_add', table_id: 't1', session_id: 's1', label: '卓1' },
    ...(o.noSeat ? [] : [{ op: 'table_seats', table_id: 't1', seats: M }, { op: 'hanchan_start', hanchan_id: 'h1', table_id: 't1', seats: M, cells: [40000, 30000, 20000, 10000] }])],
  { roomRules: RULES, now: '2026-12-27T00:00:00Z', role: 'kan' });
  if (!r.ok) throw new Error('台の op が弾かれた ' + JSON.stringify(r.res));
  R = { st: r.state, ver: 1, closed: false, users: new Set(o.users || [B]), results: new Map(), rows: [], ask: !!o.ask, league: !!o.league };
  R.solo = !!o.solo; R.lgs = o.lg ? [{ league_id: 'L1', name: '金曜', l: true, version: 1, voided: false, ended_at: null, rank_by: 'pt', min_games: 0, players_main: 4, rules: RULES, rules_alt: null, rules_alt2: null, ...o.lg }] : null; // UNSENT-OWNER-B1
  R.names = { [A]: 'エー', [B]: 'ビー', ...(o.names || {}) }; R.grp = { [A]: { rev: 0, groups: [] }, [B]: { rev: 0, groups: clone(o.groups || []) } }; // UNSENT-OWNER-B2：人ごとの名と、戦績の名前の組
  R.st.rules = RULES; LOG = []; EXT = []; REFRESH = 0; CTL = {}; OUTN = 0;
}
const roomOut = () => ({ ...(R.solo ? { near: false } : {}), kind: R.solo ? 'solo' : 'shared', name: '卓', role: 'kan', owner: true, closed: R.closed, rules: RULES });
/* UNSENT-OWNER-B2：戦績の頁（my_stats v:2・人ごとに2部屋）。1半荘ずつ・返し25000・ウマ0・レート100＝手で：40000→+1,500／30000→+500／20000→−500／10000→−1,500 */
function buildStats(RL) {
  const R4 = { ...RL.defaultRules(4), start_pts: 25000, return_pts: 25000, uma: [0, 0, 0, 0], rate: 100, chip_pt10: 20, tobi: false };
  const room = (rid, rname, date, own, seats) => { // seats＝1位から順の名
    const ap = (st, ops) => { const r = LIB.applyOps(st, ops); if (!r.ok) throw new Error('戦績の台の op が弾かれた ' + JSON.stringify(r.res)); return r.state; };
    let st = LIB.emptyState(); st.rules = R4;
    st = ap(st, [...seats.map((name, i) => ({ op: 'member_add', member_id: rid + 'm' + i, name })), { op: 'session_add', session_id: rid + 's', date, rate: 100 }, { op: 'table_add', table_id: rid + 't', session_id: rid + 's', label: '卓1' }]);
    st = ap(st, [{ op: 'hanchan_start', hanchan_id: rid + 'h', table_id: rid + 't', seats: seats.map((_, i) => rid + 'm' + i), cells: [40000, 30000, 20000, 10000] }]);
    const { settles, ...rest } = clone(st); void settles;
    for (const m of rest.members) if (m.name === own) m.me = true; // 自分につながる名
    return { room_id: rid, kind: 'shared', name: rname, side: 'in', st: rest };
  };
  STATS = {
    [B]: [room('b1', '金曜会', '2026-11-20', 'ビー', ['ビー', '鈴木', '佐藤', '高橋']), room('b2', '土曜会', '2026-12-10', 'ビー', ['鈴木', 'ビー', '田中', '高橋'])],
    [A]: [room('a1', '月曜会', '2026-11-15', 'エー', ['エー', '伊藤', '渡辺', '中村']), room('a2', '火曜会', '2026-12-05', 'エー', ['伊藤', 'エー', '渡辺', '中村'])],
  };
}
function nameGroup(D, rev, op) { // mj_name_group の写し（gamen_mm-e2e と同じ形・merge と rename だけ）
  if (rev !== D.rev) return { ok: false, err: 'stale', rev: D.rev };
  let g;
  if (op.op === 'merge') { D.groups = D.groups.filter((x) => !x.keys.some((k) => op.keys.includes(k))); g = { group_id: 'gm' + (D.rev + 1), shown_name: op.shown_name, keys: [...op.keys].sort() }; D.groups.push(g); }
  else if (op.op === 'rename' && op.group_id) { g = D.groups.find((x) => x.group_id === op.group_id); if (!g) return { ok: false, err: 'group_gone' }; g.shown_name = op.shown_name; }
  else if (op.op === 'rename') { g = { group_id: 'gn' + (D.rev + 1), shown_name: op.shown_name, keys: [op.key] }; D.groups.push(g); }
  else return { ok: false, err: 'bad', at: 'op' };
  return { ok: true, group_id: g.group_id, rev: ++D.rev };
}
function rpcOf(uid, fn, a) {
  if (fn === 'mj_my_name') { if (a.p_name != null) R.names[uid] = a.p_name; return { ok: true, name: R.names[uid], ...(a.p_name != null ? { linked: [] } : {}) }; }
  if (fn === 'mj_my_names') return { ok: true, rev: R.grp[uid].rev, groups: clone(R.grp[uid].groups) };
  if (fn === 'mj_name_group') return nameGroup(R.grp[uid], a.p_rev, a.p_op);
  if (fn === 'mj_account' && a.p_what === 'my_stats') return { ok: true, v: 2, me_name: R.names[uid], rows: clone(STATS[uid]), more: false, next_after: null, at: '2026-12-27T00:00:00Z' };
  if (fn === 'mj_my_rooms' && R.mine) { const l = a.p_deleted ? [] : R.mine[uid], i = a.p_before_id ? l.findIndex((x) => x.room_id === a.p_before_id) + 1 : 0; return { ok: true, rooms: clone(l.slice(i, i + a.p_limit)) }; } // UNSENT-OWNER-B3：人ごとの一覧
  if (fn === 'mj_near') return { ok: true, rooms: [{ room_no: uid === A ? '222222' : '111111', name: uid === A ? 'エーの近く' : '近い卓', owner_name: null }] };
  if (fn === 'mj_my_rooms') return { ok: true, rooms: R.lgs && R.users.has(uid) ? [{ room_id: 'r1', kind: 'shared', name: '卓', role: 'kan', owner: true }] : [] };
  if (fn === 'mj_my_rules') return { ok: true, rules: uid === B ? { 4: { players: 4, rate: 50 } } : {} };
  if (fn === 'mj_room_create') return { ok: true, kind: a.p_name ? 'shared' : 'solo', room_id: 'r2' };
  if (fn === 'mj_room_join') { R.users.add(uid); return { ok: true, room_id: 'r1', name: '卓', role: 'nyu' }; }
  if (fn === 'mj_my_people') return { ok: true, people: [] };
  if (!R.users.has(uid)) return { ok: false, err: 'gone' };
  if (fn === 'mj_link_me') return R.ask ? { ok: true, r: 'ask', names: M.map((m, i) => ({ member_id: m, name: NM[i] })), stamp: '0123456789abcdef0123456789abcdef' } : { ok: true, r: 'none' };
  if (fn === 'mj_read') {
    const g = a.p_args || {};
    if (a.p_what === 'history') return { ok: true, groups: [], more: false, next_before: null };
    if (g.since !== undefined && g.since !== null && g.since === R.ver) return { ok: true, same: true, read_ver: R.ver };
    const o = clone(R.st); for (const k of ['rules', 'needs_upload', 'loaded', 'absent']) delete o[k];
    const st = { ...o, v: 3, members: o.members.map((m) => ({ ...m, n: 0, last: null })), loaded: o.sessions.map((s) => s.session_id), absent: [] };
    if (a.p_what === 'league') return { ok: true, read_ver: R.ver, room: roomOut(), league: { league_id: 'L1', name: 'リーグ', l: true, rules: RULES, ...(R.lgEnd ? { ended_at: '2026-12-27T00:00:00Z' } : {}) }, days: [], st };
    return { ok: true, read_ver: R.ver, room: roomOut(), leagues: R.lgs || [], st };
  }
  if (fn === 'mj_write') {
    const old = R.results.get(a.p_op_id);
    if (old) return old.uid === uid ? old.res : { ok: false, err: 'mj_op_other_user' };
    const put = (res) => { R.results.set(a.p_op_id, { uid, res }); return res; };
    const kinds = a.p_ops.map((o) => o.op);
    const row = () => R.rows.push({ who: uid === A ? 'A' : uid === B ? 'B' : '?', op_id: a.p_op_id, kinds: kinds.join('+') });
    if (R.mine && R.mine[uid] && /^room_(leave|delete)$/.test(kinds[0])) R.mine[uid] = R.mine[uid].filter((x) => x.room_id !== a.p_room_id);
    if (kinds.includes('room_delete')) { row(); return put({ ok: true, read_ver: ++R.ver }); }
    if (kinds.includes('room_leave')) { R.users.delete(uid); row(); return put({ ok: true, read_ver: ++R.ver }); }
    if (R.closed) return { ok: false, err: 'bad', at: 'closed', i: 0 };
    if (kinds.includes('room_close')) { R.closed = true; row(); return put({ ok: true, read_ver: ++R.ver }); }
    if (['room_share', 'league_create', 'league_save', 'league_owner_set', 'league_delete'].includes(kinds[0])) { // 本物は倉庫の中の op（lib は 'direct' で断る）
      if (kinds[0] === 'room_share') R.solo = false; if (kinds[0] === 'league_delete') R.lgs = [];
      row(); return put({ ok: true, read_ver: ++R.ver, results: [{ i: 0 }] });
    }
    const r = LIB.applyOps(R.st, a.p_ops, { roomRules: RULES, now: new Date().toISOString(), role: 'kan', direct: kinds.includes('table_rules') });
    if (!r.ok) return put(r.res);
    R.st = r.state; R.st.rules = RULES; R.ver++; row(); return put({ ok: true, read_ver: R.ver });
  }
  return { ok: true };
}
const e0nm = (fn, a) => (fn === 'mj_my_name' ? a.p_name ?? null : null); // 名を書く呼びだけ字が入る（読み＝null）
async function sbApi(q, r, u, body) {
  const send = (st, o) => { if (r.destroyed) return; r.writeHead(st, { 'content-type': 'application/json' }); r.end(o === undefined ? '' : JSON.stringify(o)); };
  if (u.pathname === '/auth/v1/token') {
    const g = u.searchParams.get('grant_type'), b = JSON.parse(body || '{}');
    if (g === 'refresh_token') { REFRESH++; const uid = RT.get(b.refresh_token); return uid ? send(200, session(uid)) : send(400, { code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token: Refresh Token Not Found' }); }
    const uid = Object.keys(MAIL).find((k) => MAIL[k] === b.email);
    return uid && b.password === 'pass-own-1' ? send(200, session(uid)) : send(400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' });
  }
  if (u.pathname === '/auth/v1/logout') OUTN++;
  const m = /^\/rest\/v1\/rpc\/([a-z_]+)$/.exec(u.pathname);
  if (!m) return send(u.pathname === '/auth/v1/logout' ? 204 : 404, u.pathname === '/auth/v1/logout' ? undefined : { message: 'no fake ' + u.pathname });
  const a = JSON.parse(body || '{}'), sub = subOf(q.headers.authorization);
  const e = { fn: m[1], sub, who: sub === A ? 'A' : sub === B ? 'B' : String(sub), what: a.p_what, open: a.p_open === true, room: a.p_room_id || a.p_room || null, op_id: a.p_op_id || null, ops: a.p_ops ? clone(a.p_ops) : null, ref: String(q.headers.referer || ''), xas: 'x-mj-as' in q.headers, member: a.p_member, none: a.p_none, nm: e0nm(m[1], a), gop: a.p_op ? clone(a.p_op) : null, t: Date.now() };
  LOG.push(e);
  const h = CTL[e.what === 'history' ? 'history' : e.fn]; // 1回だけ：{ hold: Promise, before（適用しないで返す）/after（適用した後にこの返し） }
  if (h && (!h.if || h.if(e))) {
    delete CTL[e.what === 'history' ? 'history' : e.fn];
    e.ctl = true; if (h.got) h.got();
    if (h.reply && !h.after) { if (h.hold) await h.hold; e.st = h.reply.st || 200; return send(e.st, h.reply.body); }
    const res = rpcOf(sub, e.fn, a); if (h.hold) await h.hold;
    e.st = h.reply ? h.reply.st : 200; return send(e.st, h.reply ? h.reply.body : res);
  }
  if (!sub) { e.st = 401; return send(401, { code: 'PGRST301', message: 'JWT expired' }); }
  e.st = 200; return send(200, rpcOf(sub, e.fn, a));
}
const srv = http.createServer(async (q, r) => {
  let body = ''; try { for await (const c of q) body += c; } catch { return; }
  const u = new URL(q.url, 'http://x'), p = decodeURIComponent(u.pathname);
  if (p.startsWith('/auth/v1/') || p.startsWith('/rest/v1/')) return sbApi(q, r, u, body);
  if (p === '/__seed.html') { r.writeHead(200, { 'content-type': MT['.html'] }); r.end('<!doctype html><title>seed</title>'); return; }
  if (p === '/js/supa-config.js') { r.writeHead(200, { 'content-type': MT['.js'] }); r.end(`window.SUPA = { url: 'http://127.0.0.1:${PORT}', key: 'sb_publishable_fake_own', env: '${ENVN}' };`); return; }
  if (p === '/js/sw-reg.js') { r.writeHead(200, { 'content-type': MT['.js'] }); r.end('/* 試験では端末の控えを使わない */'); return; }
  const f = path.join(ROOT, (p === '/' ? '/index.html' : /^\/r(\/[^/]*)?$/.test(p) ? '/taikyoku.html' : p).replace(/^\/+/, '')); // /r・/r/・/r/<token>＝vercel.json の rewrite と同じ
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; }
  const ext = path.extname(f); let b = fs.readFileSync(f);
  if (['.html', '.js', '.mjs', '.css'].includes(ext)) {
    b = b.toString('utf8').replace(/\r\n/g, '\n');
    for (const x of mutate ? mutate.at : []) if (f.replace(/\\/g, '/').endsWith(x[0])) { if (b.split(x[1]).length !== 2) { console.log('✗ 壊しの字が1か所でない ' + x[1]); process.exit(2); } b = b.replace(x[1], x[2]); }
  }
  r.writeHead(200, { 'content-type': MT[ext] || 'application/octet-stream' }); r.end(b);
});

/* 頁に入れる見張り：ログインの窓・部屋の赤い帯・案内を一度でも出したか／見えているか（__hid＝隠れているタブ＝10秒ごとの読みを止める） */
const SEEN = `(() => { const w = window; w.__seen = { ov: 0, rl: 0, cov: 0, inv: 0 }; w.__hid = false; let was = false;
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (w.__hid ? 'hidden' : 'visible') });
  const chk = () => { const o = document.getElementById('loginOv'), on = !!(o && o.classList.contains('open')); if (on && !was) w.__seen.ov++; was = on; if (document.getElementById('rLogin')) w.__seen.rl++; if (document.getElementById('ownCover')) w.__seen.cov++; };
  new MutationObserver(chk).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] }); })();`;
const KEYR = 'mj-room:' + B + ':r1', OUTR = 'mj-outbox:' + B + ':r1', PCLOSE = 'mj-pending-close:' + B + ':r1', PLEAVE = 'mj-pending-leave:' + B + ':r1';
const TTL = '別の人でログインしています', TXT = 'まだ送っていない点は、この端末に残っています。打ちかけの点は、元の人で続けると残り、ホームへ行くと消えます。';
const NEW4 = [35000, 30000, 20000, 15000];

async function run(br, only) {
  let pass = 0, fail = 0; const bad = [];
  const ok = (name, c, info) => { if (c) pass++; else { fail++; bad.push(name + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 500) : '')); if (SELF) throw new Error('赤 ' + name); } };
  const base = `http://127.0.0.1:${PORT}`;
  let ctx = null, last = null;
  const waitFor = async (fn, ms = 8000, step = 60) => { const t0 = Date.now(); for (;;) { if (await fn()) return true; if (Date.now() - t0 > ms) return false; await sleep(step); } };
  const page = async () => { const pg = await ctx.newPage(); pg.setDefaultTimeout(SELF ? 8000 : 20000); pg.on('pageerror', (e) => { if (/access control checks|Load failed|due to/.test(String(e.message || e))) return; fail++; bad.push('頁の例外 ' + String(e.message || e).slice(0, 200)); }); return pg; };
  /* ログインが替わった形だけを置く（本物のログインの窓は O1・O5・O15 等）。
   * ★開いているタブ全部がその人を見るまで待つ★＝別のタブの localStorage は WebKit では少し遅れて届き得る（届く前に押すと、守りを外した壊しも緑になる） */
  const auth = async (pg, uid) => {
    await pg.evaluate((s) => localStorage.setItem('mj-auth', s), JSON.stringify(session(uid)));
    const sees = (p) => p.evaluate((id) => { const a = JSON.parse(localStorage.getItem('mj-auth') || 'null'); return !!(a && a.user && a.user.id === id); }, uid).catch(() => false);
    for (const p of pg.context().pages()) if (!(await waitFor(() => sees(p), 5000))) throw new Error('別のタブに替わったログインが届かない');
  };
  /* 2つのタブ：tab2 はログインの窓を開いたまま・端末は B がログイン・B の部屋の控えが在る */
  async function start(o = {}) {
    mkRoom(o);
    ctx = await br.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    await ctx.route('**/*', (rt) => { if (new URL(rt.request().url()).hostname === '127.0.0.1') return rt.continue(); EXT.push(rt.request().url()); return rt.abort(); });
    await ctx.addInitScript(SEEN);
    if (o.clock) await ctx.clock.install();
    ENVN = o.env || 'test';
    const t2 = await page();
    await t2.goto(base + '/taikyoku.html'); await t2.waitForSelector('#loginOv.open #loginEmail');
    await t2.evaluate(([b, st, rules, ls, noRules]) => {
      localStorage.setItem('mj-named:' + b, '1'); localStorage.setItem('mj-synced:' + b + ':r1', '1');
      localStorage.setItem('mj-rooms:' + b, JSON.stringify([{ room_id: 'r1', kind: 'shared', name: '卓', role: 'kan', owner: true, ...(noRules ? {} : { rules }), at: 1 }]));
      localStorage.setItem('mj-room:' + b + ':r1', JSON.stringify(st));
      for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, v);
    }, [B, R.st, RULES, o.ls || {}, !!o.noRules]);
    await auth(t2, B);
    const t1 = await page(); last = t1;
    if (!o.noOpen) await openRoom(t1, o.q);
    return { t1, t2 };
  }
  const ready = async (pg) => { await pg.waitForSelector('#vRoom .r-top'); const n = LOG.length; await waitFor(() => LOG.some((e) => e.fn === 'mj_read' && e.st), 4000); await sleep(350); return n; };
  const openRoom = async (pg, q = '') => { await pg.goto(base + '/taikyoku.html?room=r1' + q); await ready(pg); };
  const hid = (pg, on = true) => pg.evaluate((v) => { window.__hid = v; }, on);
  const has = async (pg, s) => !!(await pg.$(s));
  const txt = (pg, s) => pg.evaluate((x) => { const e = document.querySelector(x); return e ? e.textContent : null; }, s);
  const lsRaw = (pg, k) => pg.evaluate((x) => localStorage.getItem(x), k);
  const out = async (pg) => JSON.parse((await lsRaw(pg, OUTR)) || '[]');
  const seen = (pg) => pg.evaluate(() => window.__seen);
  const online = (pg) => pg.evaluate(() => window.dispatchEvent(new Event('online')));
  const login = async (pg, uid) => { await pg.fill('#loginEmail', MAIL[uid]); await pg.fill('#loginPass', 'pass-own-1'); await pg.click('#btnLogin'); };
  const loginA2 = async (t2) => { await login(t2, A); await t2.waitForSelector('#vChoose:not([hidden])'); await waitFor(async () => ((await lsRaw(t2, 'mj-auth')) || '').includes(A)); };
  const covered = (pg, ms = 6000) => waitFor(() => has(pg, '#ownCover'), ms);
  const uncovered = (pg, ms = 6000) => waitFor(async () => !(await has(pg, '#ownCover')), ms);
  const kp = (pg, k) => pg.click('#eKp [data-kp="' + k + '"]');
  const put = async (pg, i, v) => { await pg.locator('[data-c="' + i + '"]').click(); for (let j = 0; j < 6; j++) await kp(pg, 'bs'); for (const ch of String(v)) await kp(pg, ch); };
  const typeNew = async (pg, vals) => { await pg.click('#rAdd'); await pg.waitForSelector('[data-c="0"]'); for (let i = 0; i < vals.length; i++) await put(pg, i, vals[i]); };
  const cells = (pg) => pg.evaluate(() => [0, 1, 2, 3].map((i) => { const e = document.querySelector('[data-c="' + i + '"]'); return e ? e.value.replace(/,/g, '') : null; }));
  const PM = (m, a = 1) => '#vRoom .r-pm[data-m="' + m + '"][data-k="chip"][data-a="' + a + '"]';
  const chip = (m) => { const e = R.st.extras.find((x) => x.table_id === 't1' && x.member_id === m && x.kind === 'chip'); return e ? e.value : 0; };
  const news = () => R.st.hanchans.filter((h) => h.hanchan_id !== 'h1' && JSON.stringify(h.cells) === JSON.stringify(NEW4)).length;
  const rowsOf = (k) => R.rows.filter((x) => x.kinds.includes(k)).map((x) => x.who);
  /* B の部屋への A の券の呼び（部屋の番号が在る物と、B の部屋を開いた頁から来た物） */
  const leaks = (from = 0) => LOG.slice(from).filter((e) => e.who !== 'B' && (e.room === 'r1' || e.ref.includes('room=r1'))).map((e) => e.who + ':' + e.fn + ':' + (e.what || (e.ops || []).map((o) => o.op).join('+')));
  const noLeak = (t) => { ok(t + ' B の部屋への A の券の呼び 0件', leaks().length === 0, leaks()); ok(t + ' 目印の頭（x-mj-as）は倉庫へ出ない', LOG.every((e) => !e.xas) && LOG.length > 0, LOG.filter((e) => e.xas).length); };
  const goLogin = async (pg, uid = B) => { await pg.click('#ownGo'); await pg.waitForSelector('#loginOv.open #loginEmail'); await login(pg, uid); };
  const rulesPage = async (pg) => { await pg.click('#barR'); await pg.waitForSelector('#rRules'); await waitFor(() => LOG.some((e) => e.fn === 'mj_my_rules' && e.st)); await sleep(200); };
  /* A に替わる瞬間に押す＝同じ1つの仕事の中で置いて押す（10秒ごとの読みが先に案内を出す隙が無い） */
  const pressAsA = (pg, sel) => pg.evaluate(([s, q]) => { localStorage.setItem('mj-auth', s); document.querySelector(q).click(); }, [JSON.stringify(session(A)), sel]);
  const held = () => { let go, got; const hold = new Promise((s) => { go = s; }), came = new Promise((s) => { got = s; }); return { hold, go, came, got }; };
  const fitOf = (pg, sel) => pg.evaluate((s) => { const W = innerWidth, H = innerHeight; const out = []; if (document.documentElement.scrollWidth > W) out.push('横 ' + document.documentElement.scrollWidth); for (const e of document.querySelectorAll(s)) { const r = e.getBoundingClientRect(); if (r.left < 0 || r.right > W + 0.5 || r.top < 0 || r.bottom > H + 0.5 || r.width < 1 || e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1) out.push((e.id || e.className) + ' ' + [r.left, r.top, r.right, r.bottom, e.scrollWidth, e.clientWidth, e.scrollHeight, e.clientHeight].map(Math.round)); } return out; }, sel);
  const want = (k) => (only ? only.includes(k) : !process.env.ONLY || process.env.ONLY.split(',').includes(k));
  const step = async (k, f) => {
    if (!want(k) || (SELF && fail) || /^W/.test(k) !== TAB2) return;
    try { await f(); ok(k + ' 外へ出た呼び 0', EXT.length === 0, EXT.slice(0, 3)); } catch (e) {
      if (!String(e.message).startsWith('赤 ')) { fail++; let pv = ''; if (process.env.DBG && last) pv = '  頁=' + (await last.evaluate(() => location.pathname + location.search + ' ' + document.body.innerText.replace(/\\s+/g, ' ').slice(0, 400)).catch(() => '?')); bad.push('止まった(' + k + '): ' + String(e.message || e).split('\n')[0].slice(0, 300) + pv); }
    }
    if (ctx) await ctx.close().catch(() => {}); ctx = null;
    if (process.env.DBG) console.log('  ' + k + ' 済み ' + pass + '/' + fail);
  };

  // O1 本物のログインで A に替わった直後の1手目が点の保存（A は部屋の人でない）→ 送らず・送った印なし・案内 → 本物の窓で B が入る → 1回だけ
  // O1m A も部屋の人（同じ動き＝A の名前で入らない）
  for (const [k, users] of [['O1', [B]], ['O1m', [A, B]]]) await step(k, async () => {
    const { t1, t2 } = await start({ users });
    await hid(t1); await typeNew(t1, NEW4);
    await loginA2(t2);
    await t1.click('#eOk');
    ok(k + ' 案内が出た', await covered(t1));
    ok(k + ' 案内の字と釦', (await txt(t1, '#ownTitle')) === TTL && (await txt(t1, '.own-txt')) === TXT && (await txt(t1, '#ownGo')) === '元の人で続ける' && (await txt(t1, '#ownHome')) === 'ホームへ', await txt(t1, '#ownCover'));
    const o = await out(t1);
    ok(k + ' 並びに1組・先頭に sent_at が無い', o.length === 1 && !('sent_at' in o[0]), o);
    await online(t1); await sleep(700);
    ok(k + ' 案内の間は部屋の頁から1本も出ない（A の券でも）', LOG.filter((e) => e.fn === 'mj_write').length === 0 && R.rows.length === 0, LOG.map((e) => e.who + e.fn));
    ok(k + ' 鍵を引き直さない（案内はログイン切れでない）', REFRESH === 0 && (await seen(t1)).rl === 0, REFRESH);
    noLeak(k);
    await goLogin(t1);
    ok(k + ' 元の人で入ると案内が外れる', await uncovered(t1));
    ok(k + ' 5秒の内に点が1回だけ・B の券で入る', (await waitFor(() => news() >= 1, 5000)) && (await sleep(1200), news()) === 1 && JSON.stringify(rowsOf('hanchan_start')) === '["B"]', R.rows);
    ok(k + ' 並びは空・op_id は並びの物', (await out(t1)).length === 0 && R.rows.some((x) => x.op_id === o[0].op_id), await out(t1));
    noLeak(k);
  });
  // O2 そのまま閉じて7日後（倉庫の op_results は掃除済み）に B が開く＝1回だけ入る（送った印が付いていれば「確かめられない」で止まる）
  await step('O2', async () => {
    const { t1, t2 } = await start({ clock: true });
    await hid(t1); await typeNew(t1, NEW4); await loginA2(t2); await t1.click('#eOk');
    ok('O2 案内', await covered(t1));
    const o = await out(t1); ok('O2 先頭に sent_at が無い', o.length === 1 && !o[0].sent_at, o);
    await t1.close();
    R.results.clear(); await ctx.clock.setSystemTime(Date.now() + 7 * DAY + 60e3);
    await auth(t2, B);
    const t3 = last = await page(); await openRoom(t3);
    ok('O2 頁の時計は7日後', (await t3.evaluate(() => Date.now())) > Date.now() + 7 * DAY);
    ok('O2 7日後に B が開くと1回だけ入る', (await waitFor(() => news() >= 1)) && (await sleep(1200), news()) === 1 && R.rows.filter((x) => x.op_id === o[0].op_id).length === 1, [R.rows, await out(t3)]);
    ok('O2 並びは空・止めた帯なし', (await out(t3)).length === 0 && !(await has(t3, '#rDrop')), await out(t3));
    noLeak('O2');
  });
  // O3 同じ +1 を2回（別々の組・電波なしの間）→ 案内 → 戻ると 2枚／O4 案内の間に別のタブが並びの控えを消しても同じ
  for (const [k, wipe] of [['O3', false], ['O4', true]]) await step(k, async () => {
    const { t1, t2 } = await start();
    await hid(t1); await ctx.setOffline(true);
    await t1.click(PM('m1')); await sleep(600); await t1.click(PM('m1')); await sleep(600);
    const o = await out(t1);
    ok(k + ' 前提＝+1 の組が2つ', o.length === 2 && o.every((g) => g.ops.length === 1 && g.ops[0].op === 'extra_add' && g.ops[0].add === 1), o);
    await auth(t2, A); await ctx.setOffline(false); await online(t1);
    ok(k + ' 案内が出て倉庫のチップは 0', (await covered(t1)) && chip('m1') === 0, chip('m1'));
    if (wipe) await t2.evaluate((x) => localStorage.removeItem(x), OUTR);
    await goLogin(t1); await uncovered(t1);
    ok(k + ' 戻った後 2枚（倉庫）・B の券で2組', (await waitFor(() => chip('m1') >= 2, 6000)) && (await sleep(1200), chip('m1')) === 2 && JSON.stringify(rowsOf('extra_add')) === '["B","B"]', [chip('m1'), R.rows]);
    ok(k + ' 画面のチップも 2', await t1.evaluate((s) => { const w = document.querySelector(s).closest('.r-w'); return !!w && /(^|[^\d.])\+?2(?![\d.,])/.test((w.querySelector('.r-cnt') || w).textContent); }, PM('m1')), await t1.evaluate((s) => (document.querySelector(s).closest('.r-w') || document.querySelector(s).parentElement).textContent, PM('m1')));
    noLeak(k);
  });
  // O5 点の欄を打ちかけ→案内→［元の人で続ける］→［戻る］でログインの窓だけ閉じる→もう一度→本物のログイン→打ちかけが残り、続きを打って1回だけ入る
  await step('O5', async () => {
    const { t1, t2 } = await start();
    await hid(t1); await typeNew(t1, NEW4.slice(0, 3));
    const c0 = await cells(t1); ok('O5 前提＝3つ打った', JSON.stringify(c0.slice(0, 3)) === '["35000","30000","20000"]', c0);
    await loginA2(t2); await online(t1);
    ok('O5 点の頁で案内が出る', await covered(t1));
    ok('O5 鍵盤も下の頁も押せない（案内が一番上・下は inert）', await t1.evaluate(() => { const b = document.querySelector('[data-c="1"]').getBoundingClientRect(), e = document.elementFromPoint(b.x + b.width / 2, Math.min(b.y + b.height / 2, innerHeight - 5)); return !!e && !!e.closest('#ownCover') && document.querySelector('main').inert === true && document.querySelector('.appbar').inert === true && !document.getElementById('ownCover').inert && !(document.activeElement && document.activeElement.matches('input')); }));
    await t1.click('#ownGo'); await t1.waitForSelector('#loginOv.open'); await t1.waitForSelector('#ownBack');
    ok('O5 ログインの窓の上に［戻る］', (await txt(t1, '#ownBack')) === '戻る' && await t1.evaluate(() => { const r = document.getElementById('ownBack').getBoundingClientRect(), e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !!e && e.id === 'ownBack'; }));
    await t1.click('#ownBack');
    ok('O5［戻る］＝窓だけ閉じ・案内は残り・釦が押せる・［戻る］は消える', !(await has(t1, '#loginOv.open')) && (await has(t1, '#ownCover')) && !(await has(t1, '#ownBack')) && await t1.evaluate(() => !document.getElementById('ownGo').disabled && !document.getElementById('ownHome').disabled));
    ok('O5［戻る］の後も打ちかけが残る', JSON.stringify(await cells(t1)) === JSON.stringify(c0), await cells(t1));
    await goLogin(t1);
    ok('O5 元の人で入ると案内と［戻る］が外れる', (await uncovered(t1)) && !(await has(t1, '#ownBack')) && !(await has(t1, '#loginOv.open')));
    await sleep(800);
    ok('O5 戻った後も打ちかけが残る', JSON.stringify(await cells(t1)) === JSON.stringify(c0), await cells(t1));
    ok('O5 下の頁がまた押せる（inert が外れる）', await t1.evaluate(() => ![...document.body.children].some((n) => n.inert)));
    await put(t1, 3, 15000); await t1.click('#eOk');
    ok('O5 続きを打って1回だけ入る', (await waitFor(() => news() >= 1)) && (await sleep(1000), news()) === 1, R.rows);
    noLeak('O5');
  });
  // O6 別のタブで B がまた入った後に［元の人で続ける］＝ログインの窓を出さずに続く・押すまでは1本も出ない
  await step('O6', async () => {
    const { t1, t2 } = await start();
    await hid(t1); await typeNew(t1, NEW4); await auth(t2, A); await t1.click('#eOk'); await covered(t1);
    await auth(t2, B); const n = LOG.length;
    for (let i = 0; i < 3; i++) { await online(t1); await sleep(500); } // 1回だけだと読みの最中に当たって飛ばされ得る
    ok('O6 端末が B に戻っても、案内の間は1本も出ない', LOG.length === n && (await has(t1, '#ownCover')), LOG.slice(n).map((e) => e.fn));
    await t1.click('#ownGo');
    ok('O6 窓を出さずに案内が外れる', (await uncovered(t1)) && (await seen(t1)).ov === 0, await seen(t1));
    ok('O6 1回だけ入る', (await waitFor(() => news() >= 1, 5000)) && (await sleep(1000), news()) === 1, R.rows);
    noLeak('O6');
  });
  // O7 B の券で出た送りの答えを待っている間に案内（O7＝答えが来る／O7x＝答えが切れる）→ 戻って1回だけ
  for (const [k, lost] of [['O7', false], ['O7x', true]]) await step(k, async () => {
    const { t1 } = await start(); await hid(t1);
    const h = held(); CTL.mj_write = { hold: h.hold, got: h.got, ...(lost ? { after: true, reply: { st: 503, body: { message: 'upstream' } } } : {}) };
    await t1.click(PM('m2')); await h.came; await rulesPage(t1);
    await pressAsA(t1, '#rHistGo');
    ok(k + ' 答えを待つ間に案内', await covered(t1));
    h.go(); await sleep(500);
    ok(k + (lost ? ' 答えが切れた＝並びに残る（送った印つき）' : ' B の券で出た送りの答えは今まで通り受け取る（並びが空）'), lost ? (await out(t1)).length === 1 && !!(await out(t1))[0].sent_at : (await out(t1)).length === 0, await out(t1));
    await goLogin(t1); await uncovered(t1); await waitFor(async () => (await out(t1)).length === 0); await sleep(600);
    ok(k + ' チップは 1 のまま・B の1組', chip('m2') === 1 && JSON.stringify(rowsOf('extra_add')) === '["B"]' && (await out(t1)).length === 0, [chip('m2'), R.rows]);
    noLeak(k);
  });
  // O8 案内の間に別のタブで B がこの部屋を開いて先に送る → 戻っても1回だけ
  await step('O8', async () => {
    const { t1, t2 } = await start();
    await hid(t1); await typeNew(t1, NEW4); await auth(t2, A); await t1.click('#eOk'); await covered(t1);
    const id = (await out(t1))[0].op_id;
    await auth(t2, B); await openRoom(t2); await waitFor(() => news() >= 1);
    ok('O8 先に開いた B のタブが送った', news() === 1, R.rows);
    await t1.click('#ownGo'); await waitFor(async () => (await txt(t1, '#ownTitle')) === '別のタブでこの部屋を開きました'); await sleep(1200); // UNSENT-2TAB：部屋は後のタブが持っている＝戻ったタブは送らずに案内
    ok('O8 戻ったタブは送らない＝倉庫は1行', news() === 1 && R.rows.filter((x) => x.op_id === id).length === 1 && LOG.filter((e) => e.fn === 'mj_write').every((e) => e.op_id === id), [R.rows, LOG.filter((e) => e.fn === 'mj_write').map((e) => e.op_id)]);
    ok('O8 並びは空', (await out(t1)).length === 0, await out(t1));
    noLeak('O8');
  });
  // O9 止まった先頭（倉庫が断った）→案内→戻る→［捨てる］→ 残りが1回だけ送られる
  await step('O9', async () => {
    const { t1, t2 } = await start(); await hid(t1);
    CTL.mj_write = { reply: { body: { ok: false, err: 'bad', at: 'value', i: 0 } } };
    await ctx.setOffline(true); await t1.click(PM('m3')); await sleep(600); await t1.click(PM('m2')); await sleep(600);
    await ctx.setOffline(false); await online(t1); await t1.waitForSelector('#rDrop');
    let o = await out(t1); ok('O9 前提＝止まった先頭＋残り1組', o.length === 2 && !!o[0].held && !o[1].held, o);
    await auth(t2, A); await hid(t1, false); await online(t1);
    ok('O9 案内', await covered(t1));
    await goLogin(t1); await uncovered(t1); await sleep(600);
    o = await out(t1); ok('O9 戻っても先頭は止まったまま・残りも在る', o.length === 2 && !!o[0].held, o);
    await t1.click('#rDrop');
    ok('O9 捨てた後 残りだけが1回入る', (await waitFor(() => chip('m2') === 1)) && (await sleep(800), chip('m2')) === 1 && chip('m3') === 0 && (await out(t1)).length === 0, [chip('m2'), chip('m3'), await out(t1)]);
    noLeak('O9');
  });
  // O10 ± を押した直後（0.3秒のまとめの間）に案内 → 戻ると1回
  await step('O10', async () => {
    const { t1 } = await start(); await hid(t1);
    await pressAsA(t1, PM('m4')); await online(t1);
    ok('O10 案内', await covered(t1)); await sleep(600);
    const o = await out(t1); ok('O10 押した1枚は並びに在り送った印なし', o.length === 1 && o[0].ops[0].add === 1 && !o[0].sent_at, o);
    await goLogin(t1); await uncovered(t1);
    ok('O10 戻ると1回だけ', (await waitFor(() => chip('m4') === 1)) && (await sleep(800), chip('m4')) === 1 && rowsOf('extra_add').length === 1, R.rows);
    noLeak('O10');
  });
  // O11 案内のまま読み直す＝A の頁（A は部屋の人でない）・B の並びは1字も変わらない → B が開くと1回
  await step('O11', async () => {
    const { t1, t2 } = await start();
    await hid(t1); await typeNew(t1, NEW4); await auth(t2, A); await t1.click('#eOk'); await covered(t1);
    const o0 = await lsRaw(t1, OUTR); noLeak('O11');
    await t1.reload(); await waitFor(async () => /この部屋は消されているか/.test((await txt(t1, '#vRoom')) || '')); await sleep(500);
    ok('O11 読み直し＝A の頁・案内なし・B の並びは同じ字', !(await has(t1, '#ownCover')) && (await lsRaw(t1, OUTR)) === o0, await txt(t1, '#vRoom'));
    await auth(t2, B); await openRoom(t1);
    ok('O11 B が開くと1回だけ', (await waitFor(() => news() >= 1)) && (await sleep(800), news()) === 1, R.rows);
  });
  // O12 退出：窓が開いている端末（印は倉庫の答えで外れた後）で A に替わる瞬間に［出る］＝実行されず印なし → 戻って押すと出る
  await step('O12', async () => {
    const { t1 } = await start({ ls: { [PLEAVE]: '1' } }); await hid(t1); await rulesPage(t1);
    CTL.mj_write = { reply: { body: { ok: false, err: 'bad', i: 0, at: 'op', reason: 'alone' } } };
    await t1.click('#rLeaveGo'); await t1.waitForSelector('#rLeaveMsg'); await waitFor(async () => (await lsRaw(t1, PLEAVE)) === null);
    ok('O12 前提＝窓は開いたまま・印なし', (await has(t1, '#rLeaveGo')) && (await lsRaw(t1, PLEAVE)) === null, await lsRaw(t1, PLEAVE));
    const n = LOG.length; await pressAsA(t1, '#rLeaveGo');
    ok('O12 案内', await covered(t1)); await sleep(500);
    ok('O12 退出は出ない・印も残らない・B は部屋に居る', !LOG.slice(n).some((e) => e.fn === 'mj_write') && (await lsRaw(t1, PLEAVE)) === null && R.users.has(B), [LOG.slice(n).map((e) => e.fn), await lsRaw(t1, PLEAVE)]);
    ok('O12 押した釦の下にも電波の字', /電波がつながってから出られます。/.test((await txt(t1, '#rLeaveMsg')) || ''), await txt(t1, '#rLeaveMsg'));
    noLeak('O12');
    await goLogin(t1); await uncovered(t1); await sleep(500);
    ok('O12 戻っただけでは出ない', R.users.has(B) && !R.rows.length, R.rows);
    await t1.waitForSelector('#rLeaveGo'); await waitFor(async () => { if (!R.users.has(B)) return true; const b = await t1.$('#rLeaveGo:not([disabled])'); if (b) await b.click().catch(() => {}); return false; }, 8000, 400);
    ok('O12 もう一度押すと B が1回だけ出る', JSON.stringify(rowsOf('room_leave')) === '["B"]', R.rows);
  });
  // O13 ［終える］：同じ（印は手で外す＝窓だけ開いた形）
  await step('O13', async () => {
    const { t1 } = await start({ ls: { [PCLOSE]: 'old-close' } }); await hid(t1); await rulesPage(t1); await t1.waitForSelector('#rCloseGo');
    await t1.evaluate((k) => localStorage.removeItem(k), PCLOSE);
    const n = LOG.length; await pressAsA(t1, '#rCloseGo');
    ok('O13 案内', await covered(t1)); await sleep(500);
    ok('O13 終えるは出ない・印も残らない・部屋は開いたまま', !LOG.slice(n).some((e) => e.fn === 'mj_write') && (await lsRaw(t1, PCLOSE)) === null && !R.closed, [LOG.slice(n).map((e) => e.fn), await lsRaw(t1, PCLOSE)]);
    noLeak('O13');
    await goLogin(t1); await uncovered(t1); await sleep(500);
    ok('O13 戻っただけでは終わらない', !R.closed && !R.rows.length, R.rows);
    await t1.click('#rCloseGo');
    ok('O13 もう一度押すと B が1回だけ終える', (await waitFor(() => R.closed)) && JSON.stringify(rowsOf('room_close')) === '["B"]', R.rows);
  });
  // O14 ログインが切れて止まった部屋（赤い帯）＋案内 ⇒ ログインは1回だけ・赤い帯も消えて送りが続く
  await step('O14', async () => {
    const { t1 } = await start({ ask: true }); await hid(t1); await t1.waitForSelector('#rAskX');
    CTL.mj_write = { reply: { body: { ok: false, err: 'mj_reauth', within_min: 10 } } };
    await t1.click(PM('m1')); await t1.waitForSelector('#rLogin');
    await pressAsA(t1, '#rAskX');
    ok('O14 赤い帯の上に案内', await covered(t1));
    await goLogin(t1); await uncovered(t1);
    ok('O14 赤い帯も消える', await waitFor(async () => !(await has(t1, '#rLogin')), 3000));
    ok('O14 止まっていた1枚が入る・ログインの窓は1回だけ', (await waitFor(() => chip('m1') === 1, 5000)) && (await sleep(800), chip('m1')) === 1 && (await seen(t1)).ov === 1, [chip('m1'), await seen(t1)]);
    noLeak('O14');
  });
  // O15 案内で A がそのままログイン＝A の頁・B の並びは1字も変わらない・B の頁の遅い返し（401→やり直しが A の券）で案内が出ない（O15m＝A も部屋の人）
  for (const [k, users] of [['O15', [B]], ['O15m', [A, B]]]) await step(k, async () => {
    const { t1 } = await start({ users }); await hid(t1);
    await rulesPage(t1);
    const h = held(); CTL.history = { hold: h.hold, got: h.got, reply: { st: 401, body: { code: 'PGRST301', message: 'JWT expired' } } };
    await t1.click('#rHistGo'); await h.came;
    await t1.click('#barBack'); await t1.waitForSelector('#rRules'); await sleep(900); await t1.click('#barBack'); await t1.waitForSelector(PM('m1'));
    await pressAsA(t1, PM('m1')); // 履歴の1本目（B の券）を待たせたまま、送っていない1組を作る＝案内
    ok(k + ' 案内', await covered(t1)); noLeak(k);
    const o0 = await lsRaw(t1, OUTR), a0 = LOG.length; ok(k + ' 前提＝B の並びに1組', JSON.parse(o0).length === 1, o0);
    await goLogin(t1, A);
    ok(k + ' 案内と［戻る］が外れて A の頁', (await uncovered(t1)) && !(await has(t1, '#ownBack')) && (await waitFor(async () => (users.includes(A) ? await has(t1, '#vRoom .r-top') : /この部屋は消されているか/.test((await txt(t1, '#vRoom')) || '')))), await txt(t1, '#vRoom'));
    const c0 = (await seen(t1)).cov; h.go(); await sleep(1500);
    ok(k + ' 古い頁の遅い返しで案内が出ない', !(await has(t1, '#ownCover')) && (await seen(t1)).cov === c0, await seen(t1));
    ok(k + ' B の並びは1字も変わらない・B の点は A で入らない', (await lsRaw(t1, OUTR)) === o0 && R.rows.length === 0 && !LOG.slice(a0).some((e) => e.fn === 'mj_write' && e.op_id === JSON.parse(o0)[0].op_id), R.rows);
  });
  // O16 案内が6日を越えた ⇒ 戻る時に頁を読み直し、端末の並びから1回だけ（送った印つきで7日＝掃除された物は自動で送らない＝今まで通り）
  await step('O16', async () => {
    const { t1, t2 } = await start({ clock: true });
    await hid(t1); await typeNew(t1, NEW4); await auth(t2, A); await t1.click('#eOk'); await covered(t1);
    await t1.evaluate(() => { window.__mae = 1; });
    await ctx.clock.setSystemTime(Date.now() + 6 * DAY + 60e3);
    await goLogin(t1).catch((e) => { throw e; });
    ok('O16 頁を読み直す', await waitFor(() => t1.evaluate(() => window.__mae === undefined && !!document.querySelector('#vRoom .r-top')).catch(() => false), 10000));
    ok('O16 1回だけ入る', (await waitFor(() => news() >= 1)) && (await sleep(800), news()) === 1, [R.rows, await out(t1)]);
    noLeak('O16');
  });
  await step('O16b', async () => { // 5日＝読み直さない（打ちかけを消さない）
    const { t1, t2 } = await start({ clock: true });
    await hid(t1); await typeNew(t1, NEW4.slice(0, 2)); await auth(t2, A); await online(t1); await covered(t1);
    await t1.evaluate(() => { window.__mae = 1; });
    await ctx.clock.setSystemTime(Date.now() + 5 * DAY);
    await goLogin(t1); await uncovered(t1); await sleep(800);
    ok('O16b 5日では読み直さず打ちかけが残る', (await t1.evaluate(() => window.__mae)) === 1 && JSON.stringify((await cells(t1)).slice(0, 2)) === '["35000","30000"]', await cells(t1));
    noLeak('O16b');
  });
  // O17 部屋を組む前（ルールの読み中）に案内 → 戻ると開く
  await step('O17', async () => {
    const { t1 } = await start({ noRules: true, noOpen: true });
    CTL.mj_read = { reply: { st: 503, body: { message: 'upstream' } } };
    await t1.goto(base + '/taikyoku.html?room=r1'); await t1.waitForSelector('#rReadAgain'); await waitFor(async () => !!(await txt(t1, '#rReadErr')));
    await pressAsA(t1, '#rReadAgain');
    ok('O17 ルールの読み中に案内', await covered(t1)); noLeak('O17');
    await goLogin(t1); await uncovered(t1);
    ok('O17 戻ると5秒の内に部屋が開く', await waitFor(() => has(t1, '#vRoom .r-top'), 5000), await txt(t1, '#vRoom'));
    await sleep(500); noLeak('O17');
  });
  // O18 部屋の中の釦を、A に替わる瞬間に1つずつ押す＝どれも A の券で出ず案内（戻りは別のタブで B が入り直した形）
  await step('O18', async () => {
    const { t1, t2 } = await start({ ask: true }); await hid(t1);
    const press = async (nm, sel, prep) => {
      if (prep) await prep();
      await t1.waitForSelector(sel); const n = LOG.length;
      await pressAsA(t1, sel);
      ok('O18 ' + nm + ' 案内が出る', await covered(t1)); await sleep(300);
      ok('O18 ' + nm + ' 1本も出ない', LOG.slice(n).filter((e) => e.ref.includes('room=r1')).length === 0, LOG.slice(n).map((e) => e.who + ':' + e.fn));
      await auth(t2, B); await t1.click('#ownGo'); await uncovered(t1); await sleep(900);
    };
    await press('［×］（この中にいない）', '#rAskX');
    await press('候補の［はい］（紐付け）', '#rAskYes', async () => { await t1.click('[data-ask="m2"]'); });
    await press('［登録］（名前を足してつなぐ）', '#rAskAdd', async () => { await t1.click('#rAskBack'); await t1.fill('#rAskName', '田中'); });
    ok('O18 名簿は4人のまま・書きは0', R.st.members.length === 4 && R.rows.length === 0, R.rows);
    await press('［ルール］（覚えの読み）', '#barR');
    await press('［変更履歴］', '#rHistGo');
    await press('［このルールにする］', '#rRuleGo', async () => { await t1.click('#barBack'); await t1.waitForSelector('#rRuleGo:not([disabled])'); });
    ok('O18 ルールの書きは0', !R.rows.some((x) => x.kinds.includes('table_rules')), R.rows);
    ok('O18 鍵を引き直さない（A の鍵を B の頁が回さない）・赤い帯なし', REFRESH === 0 && (await seen(t1)).rl === 0, [REFRESH, await seen(t1)]);
    noLeak('O18');
  });
  // O18L リーグの対局：読み・人を選ぶ頁の候補（mj_my_people）も A の券で出ない
  await step('O18L', async () => {
    const { t1, t2 } = await start({ league: true, noSeat: true, q: '&league=L1' }); await hid(t1);
    const n = LOG.length; await pressAsA(t1, '#vRoom [data-seats], #rAdd');
    ok('O18L 候補の読みで案内', await covered(t1)); await sleep(400);
    ok('O18L 1本も出ない', LOG.length === n, LOG.slice(n).map((e) => e.who + ':' + e.fn));
    await auth(t2, B); await t1.click('#ownGo'); await uncovered(t1); await sleep(900);
    await auth(t2, A); await online(t1); ok('O18L リーグの読みで案内', await covered(t1));
    noLeak('O18L');
  });
  // O19 幅 280・320・375・440：案内の字と釦が見切れない・横にはみ出さない。部屋・ルール・点の頁の上に出る
  await step('O19', async () => {
    const { t1, t2 } = await start(); await hid(t1);
    const fit = (sel) => fitOf(t1, sel);
    for (const pgn of ['部屋', 'ルール', '点の頁']) {
      if (pgn === 'ルール') await rulesPage(t1);
      if (pgn === '点の頁') { await t1.click('#barBack'); await t1.waitForSelector('#rAdd'); await typeNew(t1, NEW4.slice(0, 1)); }
      await auth(t2, A); await online(t1); ok('O19 ' + pgn + 'で案内', await covered(t1));
      for (const [w, hh] of [[280, 653], [320, 568], [375, 667], [440, 956], [667, 375]]) {
        await t1.setViewportSize({ width: w, height: hh }); await sleep(120);
        const f = await fit('.own-card, .own-ttl, .own-txt, #ownGo, #ownHome'); ok('O19 ' + pgn + ' ' + w + ' 見切れ・はみ出し 0', f.length === 0, f);
        ok('O19 ' + pgn + ' ' + w + ' 全面をおおう（四隅が案内）', await t1.evaluate(() => [[2, 2], [innerWidth - 3, 2], [2, innerHeight - 3], [innerWidth - 3, innerHeight - 3]].every(([x, y]) => { const e = document.elementFromPoint(x, y); return !!e && !!e.closest('#ownCover'); })));
        if (SHOTS && pgn === '部屋' && w < 600) await t1.screenshot({ path: path.join(SHOTS, 'own-cover-' + w + '.png') });
      }
      await t1.setViewportSize({ width: 390, height: 844 });
      await auth(t2, B); await t1.click('#ownGo'); await uncovered(t1); await sleep(300);
    }
    noLeak('O19');
    await auth(t2, A); await online(t1); await covered(t1); await t1.click('#ownHome');
    ok('O19［ホームへ］＝ホーム', await waitFor(() => ['/', '/index.html'].includes(new URL(t1.url()).pathname)), t1.url());
  });
  // O20 ログインの窓の上の［戻る］：見切れない・ログインの箱の字や欄に重ならない・テストの帯に隠れない（客の見た目＝prod／テスト線の見た目＝test）
  for (const env of ['prod', 'test']) await step('O20' + env, async () => {
    const { t1 } = await start({ env }); await hid(t1); await auth(t1, A); await online(t1); await covered(t1);
    await t1.click('#ownGo'); await t1.waitForSelector('#ownBack');
    for (const [w, hh] of [[280, 653], [320, 568], [375, 667], [440, 956]]) {
      await t1.setViewportSize({ width: w, height: hh }); await sleep(150);
      if (SHOTS) await t1.screenshot({ path: path.join(SHOTS, 'own-login-' + env + '-' + w + '.png') });
      const f = await fitOf(t1, '#ownBack'); ok('O20 ' + env + ' ' + w + ' ［戻る］の見切れ 0', f.length === 0, f);
      const lap = await t1.evaluate(() => {
        const a = document.getElementById('ownBack').getBoundingClientRect(), ov = document.getElementById('loginOv'), vb = ov.getBoundingClientRect().bottom, out = []; // vb＝窓の見えている下の端（窓の中で送られて見えない字は数えない）
        const hit = (q) => q.width > 0.5 && q.height > 0.5 && q.left < a.right && q.right > a.left && q.top < a.bottom && Math.min(q.bottom, vb) > a.top;
        const hitBar = (q) => q.top < a.bottom && q.bottom > a.top;
        const tw = document.createTreeWalker(document.querySelector('#loginOv'), NodeFilter.SHOW_TEXT);
        for (let n; (n = tw.nextNode());) { if (!n.textContent.trim()) continue; const g = document.createRange(); g.selectNodeContents(n); if ([...g.getClientRects()].some(hit)) out.push('字:' + n.textContent.trim().slice(0, 14)); }
        for (const e of document.querySelectorAll('#loginOv input, #loginOv button')) if (hit(e.getBoundingClientRect())) out.push('欄:' + e.id);
        const bar = document.getElementById('mj-envbar'); if (bar && hitBar(bar.getBoundingClientRect())) out.push('テストの帯の下に ' + Math.round(bar.getBoundingClientRect().bottom - a.top) + '/' + Math.round(a.height) + 'px 隠れる');
        // 一番上まで・一番下まで送れば、箱の端が全部見える（どちらかが切れたままにならない）
        const card = ov.querySelector('.login-card'); ov.scrollTop = 0; if (card.getBoundingClientRect().top < -0.5) out.push('箱の上が切れる');
        ov.scrollTop = 1e6; if (card.getBoundingClientRect().bottom > a.top + 0.5) out.push('箱の下が［戻る］に隠れる'); ov.scrollTop = 0;
        return out;
      });
      ok('O20 ' + env + ' ' + w + ' ［戻る］が字・欄・帯に重ならない', lap.length === 0, lap);
    }
    noLeak('O20');
  });
  /* ── UNSENT-OWNER-B1（mahjong_unsent_owner_b1_sadame v2）：対局の頁（部屋の外）とリーグの頁 ── */
  const TXT2 = 'この画面は、前にログインしていた人の画面です。元の人で続けると、入れた内容はそのまま残ります。ホームへ行くと消えます。';
  const calls = (fn, op) => LOG.filter((e) => e.fn === fn && (!op || (e.ops || []).some((x) => x.op === op))).map((e) => e.who);
  const keys = (pg) => pg.evaluate(() => Object.keys(localStorage).filter((k) => k !== 'mj-auth').sort().join('\n'));
  const val = (pg, s) => pg.evaluate((x) => { const e = document.querySelector(x); return e ? e.value : null; }, s);
  const J1 = (x) => JSON.stringify(x);
  /* A がログイン中に押す → 案内・倉庫へ0本・印0・釦は押せるまま → B で戻る */
  const refuse = async (k, t1, t2, sel, txt2 = TXT2) => {
    const k0 = await keys(t1), n0 = LOG.length;
    await pressAsA(t1, sel);
    ok(k + ' 案内が出た', await covered(t1)); await sleep(500);
    ok(k + ' 案内の文', (await txt(t1, '.own-txt')) === txt2, await txt(t1, '.own-txt'));
    ok(k + ' 押しても倉庫へ書きが出ない', LOG.slice(n0).filter((e) => !/^mj_(read|my_)/.test(e.fn)).length === 0, LOG.slice(n0).map((e) => e.who + e.fn));
    ok(k + ' 端末に新しい印を書かない', (await keys(t1)) === k0, await keys(t1));
    await auth(t2, B); await t1.click('#ownGo'); ok(k + ' 元の人で戻れる', await uncovered(t1)); await sleep(400);
    ok(k + ' 釦は押せる', await waitFor(() => t1.evaluate((q) => { const e = document.querySelector(q); return !!e && !e.disabled; }, sel), 4000));
  };
  const onlyB = (k) => ok(k + ' A の券の呼び 0件', LOG.length > 0 && LOG.every((e) => e.who === 'B' && !e.xas), LOG.filter((e) => e.who !== 'B').map((e) => e.who + e.fn));
  const once = async (k, fn, op, ms = 6000) => ok(k + ' B の券で1回だけ', (await waitFor(() => calls(fn, op).length >= 1, ms)) && (await sleep(600), J1(calls(fn, op))) === '["B"]', calls(fn, op));
  const taikPage = async (o = {}) => { const s = await start({ noOpen: true, ...o }); await s.t1.goto(base + '/taikyoku.html'); await s.t1.waitForSelector('#vChoose:not([hidden])'); return s; };
  const lgPage = async (lg = {}, o = {}) => { const s = await start({ noOpen: true, lg, ...o }); await s.t1.goto(base + '/league.html'); await s.t1.waitForSelector('#vList [data-lg="L1"]'); await sleep(300); return s; };

  // P1 部屋を作る：ルールへ・作る の2か所
  await step('P1', async () => {
    const { t1, t2 } = await taikPage();
    await t1.click('#cNear'); await t1.fill('#cName', '土曜の会'); await t1.fill('#cPass', '5678');
    await refuse('P1a', t1, t2, '#goRules');
    ok('P1a 打った名とパスが残る', (await val(t1, '#cName')) === '土曜の会' && (await val(t1, '#cPass')) === '5678');
    await t1.click('#goRules'); await t1.waitForSelector('#vRules:not([hidden]) #rRate');
    ok('P1 B の覚えたレート', (await val(t1, '#rRate')) === '50', await val(t1, '#rRate'));
    await refuse('P1b', t1, t2, '#btnCreate');
    ok('P1b ルールの頁のまま・レートも同じ', (await val(t1, '#rRate')) === '50' && !(await t1.evaluate(() => document.getElementById('vRules').hidden)));
    await t1.click('#btnCreate'); await t1.waitForSelector('#vMade:not([hidden])');
    await once('P1', 'mj_room_create'); onlyB('P1');
    ok('P1 作った部屋は B の控えに', ((await lsRaw(t1, 'mj-rooms:' + B)) || '').includes('"r2"') && (await lsRaw(t1, 'mj-rooms:' + A)) === null);
  });
  // P2 ルールを読んでいる途中で A に替わる（1本目が 401→やり直しは A の券＝出さない）⇒ 既定の 100 で組まず、戻ったら B の覚えを読む
  await step('P2', async () => {
    const { t1, t2 } = await taikPage();
    await t1.click('#cNear'); await t1.fill('#cName', '土曜の会'); await t1.fill('#cPass', '5678');
    const h = held(); CTL.mj_my_rules = { hold: h.hold, got: h.got, reply: { st: 401, body: { code: 'PGRST301', message: 'JWT expired' } } };
    await t1.click('#goRules'); await h.came; await auth(t2, A); h.go();
    ok('P2 案内', await covered(t1)); await sleep(500);
    await auth(t2, B); await t1.click('#ownGo'); await uncovered(t1);
    ok('P2 戻ると B の覚えたレート（既定の 100 でない）', await waitFor(async () => (await val(t1, '#rRate')) === '50', 6000), await val(t1, '#rRate'));
    onlyB('P2');
  });
  // P3 部屋名とパスで入る
  await step('P3', async () => {
    const { t1, t2 } = await taikPage();
    await t1.click('#chSeg [data-p="pJoin"]'); await t1.fill('#jName', '卓'); await t1.fill('#jPass', '1234');
    await refuse('P3', t1, t2, '#btnJoin');
    ok('P3 打った物が残る', (await val(t1, '#jName')) === '卓' && (await val(t1, '#jPass')) === '1234');
    await t1.click('#btnJoin'); await t1.waitForSelector('#vRoom .r-top');
    await once('P3', 'mj_room_join'); onlyB('P3');
  });
  // P4 招待の URL（自動で入る）の途中で A に替わる ⇒ 案内の下は［もう一度］・戻って押すと B で入る
  await step('P4', async () => {
    const { t1, t2 } = await start({ noOpen: true });
    const h = held(); CTL.mj_room_join = { hold: h.hold, got: h.got, reply: { st: 401, body: { code: 'PGRST301', message: 'JWT expired' } } };
    await t1.goto(base + '/taikyoku.html#i=' + 'A'.repeat(43)); await h.came; await auth(t2, A); h.go();
    ok('P4 案内', await covered(t1)); await sleep(400);
    ok('P4 案内の下は［もう一度］（白い頁でない）', await t1.evaluate(() => !document.getElementById('vUrlJoin').hidden && !document.getElementById('btnUrlRetry').hidden));
    await auth(t2, B); await t1.click('#ownGo'); await uncovered(t1);
    await t1.click('#btnUrlRetry'); await t1.waitForSelector('#vRoom .r-top');
    ok('P4 入る呼びは B の券だけ（断られた1本＋やり直し1本）', J1(calls('mj_room_join')) === '["B","B"]', calls('mj_room_join')); onlyB('P4');
  });
  // P5 部屋なしの部屋の［共有］・［近くの人に出す］。P5b は共有が通った直後に A に替わる
  const SOLO = () => ({ solo: true, ls: { ['mj-rooms:' + B]: JSON.stringify([{ room_id: 'r1', kind: 'solo', name: '対局', role: 'kan', owner: true, rules: RULES, at: 1 }]) } });
  const geo = (pg) => pg.evaluate(() => { Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition: (f) => setTimeout(() => f({ coords: { latitude: 35.1, longitude: 139.1, accuracy: 20 } }), 20) } }); Object.defineProperty(navigator, 'permissions', { configurable: true, value: { query: async () => ({ state: 'granted' }) } }); });
  await step('P5', async () => {
    const { t1, t2 } = await start(SOLO()); await hid(t1); await t1.waitForSelector('#rShareTop');
    await refuse('P5', t1, t2, '#rShareTop', TXT);
    await t1.click('#rShareTop'); await t1.waitForSelector('#vMade:not([hidden])');
    await once('P5', 'mj_write', 'room_share'); onlyB('P5');
  });
  await step('P5b', async () => {
    const { t1, t2 } = await start(SOLO()); await hid(t1); await geo(t1); await t1.waitForSelector('#rNearOn');
    const h = held(); CTL.mj_write = { hold: h.hold, got: h.got };
    await t1.click('#rNearOn'); await h.came; await auth(t2, A); h.go();
    ok('P5b 案内', await covered(t1)); await sleep(500);
    ok('P5b 近くへ出す呼びは出ない', calls('mj_near_set').length === 0, calls('mj_near_set'));
    await auth(t2, B); await t1.click('#ownGo'); await uncovered(t1);
    ok('P5b 部屋の頁が在る', await waitFor(() => has(t1, '#vRoom .r-top'))); onlyB('P5b');
  });
  // P6 リーグの一覧：名簿の名前直し・消す・自分を L にする
  await step('P6', async () => {
    const { t1, t2 } = await lgPage();
    await t1.click('[data-roster="r1"]'); await t1.click('[data-rn="m1"]'); await t1.fill('#rnIn', '山田太郎');
    await refuse('P6', t1, t2, '[data-rnok="m1"]');
    ok('P6 打った名前が残る', (await val(t1, '#rnIn')) === '山田太郎', await val(t1, '#rnIn'));
    await t1.click('[data-rnok="m1"]'); await once('P6', 'mj_write', 'member_rename'); onlyB('P6');
  });
  await step('P7', async () => {
    const { t1, t2 } = await lgPage();
    await t1.click('[data-ldel="L1"]'); await t1.waitForSelector('#lDelGo');
    await refuse('P7', t1, t2, '#lDelGo');
    await t1.click('#lDelGo'); await once('P7', 'mj_write', 'league_delete'); onlyB('P7');
  });
  await step('P8', async () => {
    const { t1, t2 } = await lgPage({ l: false });
    await refuse('P8', t1, t2, '[data-own="L1"]');
    await t1.click('[data-own="L1"]'); await once('P8', 'mj_write', 'league_owner_set'); onlyB('P8');
  });
  // P9 リーグを作る・設定を変える
  await step('P9', async () => {
    const { t1, t2 } = await lgPage();
    await t1.click('#lAdd'); await t1.waitForSelector('#vForm:not([hidden]) #fGo'); await t1.fill('#fName', '日曜リーグ');
    await refuse('P9', t1, t2, '#fGo');
    ok('P9 打った名前が残る', (await val(t1, '#fName')) === '日曜リーグ', await val(t1, '#fName'));
    await t1.click('#fGo'); await once('P9', 'mj_room_create'); await once('P9', 'mj_write', 'league_create'); onlyB('P9');
  });
  await step('P9b', async () => { // 部屋を作る返しを待つ間に A に替わる ⇒ 部屋は B の物・リーグの書きは戻ってから・同じ部屋に1つ
    const { t1, t2 } = await lgPage();
    await t1.click('#lAdd'); await t1.waitForSelector('#vForm:not([hidden]) #fGo'); await t1.fill('#fName', '日曜リーグ');
    const h = held(); CTL.mj_room_create = { hold: h.hold, got: h.got };
    await t1.click('#fGo'); await h.came; await auth(t2, A); h.go();
    ok('P9b 案内', await covered(t1)); await sleep(500);
    ok('P9b リーグの書きは出ない', calls('mj_write').length === 0, calls('mj_write'));
    await auth(t2, B); await t1.click('#ownGo'); await uncovered(t1);
    ok('P9b 釦は押せる', !(await t1.evaluate(() => document.getElementById('fGo').disabled)));
    await t1.click('#fGo'); await once('P9b', 'mj_write', 'league_create'); await once('P9b', 'mj_room_create'); onlyB('P9b');
  });
  await step('P10', async () => {
    const { t1, t2 } = await lgPage();
    await t1.click('[data-edit="L1"]'); await t1.waitForSelector('#vForm:not([hidden]) #fGo'); await t1.fill('#fName', '金曜の会');
    await refuse('P10', t1, t2, '#fGo');
    ok('P10 打った名前が残る', (await val(t1, '#fName')) === '金曜の会', await val(t1, '#fName'));
    await t1.click('#fGo'); await once('P10', 'mj_write', 'league_save'); onlyB('P10');
  });
  // P11 一覧を読んでいる途中で A に替わる ⇒ 戻ると一覧が出る
  await step('P11', async () => {
    const { t1, t2 } = await start({ noOpen: true, lg: {} });
    const h = held(); CTL.mj_my_rooms = { hold: h.hold, got: h.got, reply: { st: 401, body: { code: 'PGRST301', message: 'JWT expired' } } };
    await t1.goto(base + '/league.html'); await h.came; await auth(t2, A); h.go();
    ok('P11 案内', await covered(t1));
    await auth(t2, B); await t1.click('#ownGo'); await uncovered(t1);
    ok('P11 戻ると一覧が出る', await waitFor(() => has(t1, '#vList [data-lg="L1"]'))); onlyB('P11');
  });
  /* ── UNSENT-OWNER-B2（mahjong_unsent_owner_b2_sadame v3）：戦績と「あなたの名前」の画面 ──
   * 手で：B＝11/20 ビー1位・鈴木2・佐藤3・高橋4／12/10 鈴木1・ビー2・田中3・高橋4。A＝11/15 エー1・伊藤2・渡辺3・中村4／12/05 伊藤1・エー2・渡辺3・中村4 */
  const E401 = { st: 401, body: { code: 'PGRST301', message: 'JWT expired' } };
  const ROWS_B = ['ビー|+2,000|2', '鈴木|+2,000|2', '佐藤|−500|1', '田中|−500|1', '高橋|−3,000|2'], ROWS_B11 = ['ビー|+1,500|1', '鈴木|+500|1', '佐藤|−500|1', '高橋|−1,500|1'];
  const ROWS_A = ['エー|+2,000|2', '伊藤|+2,000|2', '渡辺|−1,000|2', '中村|−3,000|2'];
  const sRows = (pg) => pg.evaluate(() => [...document.querySelectorAll('#sRank tbody tr')].map((tr) => tr.children[1].firstChild.textContent.trim() + '|' + tr.children[2].textContent + '|' + tr.children[4].textContent));
  const rowsAre = async (k, pg, want0) => ok(k, await waitFor(async () => J1(await sRows(pg)) === J1(want0), 6000), await sRows(pg));
  const sPage = async (o = {}) => { const s = await start({ noOpen: true, ...o }); await s.t1.goto(base + '/senseki.html'); await s.t1.waitForSelector('#sRank'); return s; };
  const toPerson = async (pg, key) => { await pg.click('#sRank tr[data-person="' + key + '"]'); await pg.waitForSelector('.s-grp'); };
  const renameWin = async (pg, key, nm) => { await toPerson(pg, key); await pg.click('#sRnOpen'); await pg.waitForSelector('#sRnIn'); await pg.fill('#sRnIn', nm); };
  const mergeWin = async (pg, nm) => {
    await pg.click('#sMgOpen'); await pg.waitForSelector('#sMg');
    for (const n of ['佐藤', '田中']) { await pg.click('#sMg label.s-ck:has([data-mgk="' + n + '"])'); await pg.waitForFunction((x) => { const e = document.querySelector('[data-mgk="' + x + '"]'); return !!e && e.checked; }, n); }
    await pg.fill('#sMgIn', nm);
  };
  const picked = (pg) => pg.evaluate(() => [...document.querySelectorAll('[data-mgk]')].filter((e) => e.checked).map((e) => e.dataset.mgk).sort());
  const h1 = (pg) => txt(pg, '.appbar h1');
  const urlOf = (pg) => { const u = new URL(pg.url()); return u.pathname + u.search + u.hash; };
  const loadsOf = (pg) => { const c = { n: 0 }; pg.on('load', () => { c.n++; }); return c; };
  const once1 = async (k, c) => { ok(k + ' 頁を1回だけ始め直す', await waitFor(() => c.n >= 1), c.n); await sleep(1500); ok(k + ' 読み込みが回り続けない（1回のまま）', c.n === 1, c.n); };
  const names0 = (k) => ok(k + ' A の名と組は変わらない', R.names[A] === 'エー' && R.grp[A].rev === 0 && R.grp[A].groups.length === 0, [R.names[A], R.grp[A]]);
  const nameW = () => LOG.filter((e) => e.fn === 'mj_my_name' && e.nm !== null).map((e) => e.who + ':' + e.nm);
  const gopOf = () => LOG.filter((e) => e.fn === 'mj_name_group').map((e) => e.gop);
  const backB = async (k, t1, t2) => { await auth(t2, B); await t1.click('#ownGo'); ok(k + ' 元の人で戻れる', await uncovered(t1)); };

  // Q1 名前をまとめる：選びと打った名が残る・B の券で1回だけ
  await step('Q1', async () => {
    const { t1, t2 } = await sPage(); await rowsAre('Q1 初め＝B の5行', t1, ROWS_B);
    await mergeWin(t1, 'まとめ名');
    ok('Q1 替わる前に窓と選びが出ている', J1(await picked(t1)) === J1(['佐藤', '田中']) && (await val(t1, '#sMgIn')) === 'まとめ名', await picked(t1));
    await refuse('Q1', t1, t2, '#sMgGo');
    ok('Q1 選びと打った名が残る', J1(await picked(t1)) === J1(['佐藤', '田中']) && (await val(t1, '#sMgIn')) === 'まとめ名', [await picked(t1), await val(t1, '#sMgIn')]);
    ok('Q1 戻っただけでは書かない', calls('mj_name_group').length === 0, calls('mj_name_group'));
    await t1.click('#sMgGo'); await once('Q1', 'mj_name_group'); onlyB('Q1'); names0('Q1');
    const g = gopOf()[0]; ok('Q1 送った中身', !!g && g.op === 'merge' && g.shown_name === 'まとめ名' && J1([...g.keys].sort()) === J1(['佐藤', '田中']), g);
    await rowsAre('Q1 まとめた後の一覧', t1, ['ビー|+2,000|2', '鈴木|+2,000|2', 'まとめ名|−1,000|2', '高橋|−3,000|2']);
  });
  // Q2 組の名前を直す
  await step('Q2', async () => {
    const { t1, t2 } = await sPage({ groups: [{ group_id: 'g1', shown_name: 'すず', keys: ['鈴木'] }] });
    await renameWin(t1, 'g g1', 'すずきん');
    ok('Q2 替わる前に組の人の頁と窓が出ている', (await h1(t1)) === 'すず' && (await val(t1, '#sRnIn')) === 'すずきん', await h1(t1));
    await refuse('Q2', t1, t2, '#sRnGo');
    ok('Q2 人の頁のまま・打った字が残る', (await h1(t1)) === 'すず' && (await val(t1, '#sRnIn')) === 'すずきん', [await h1(t1), await val(t1, '#sRnIn')]);
    await t1.click('#sRnGo'); await once('Q2', 'mj_name_group'); onlyB('Q2'); names0('Q2');
    ok('Q2 送った中身', J1(gopOf()) === J1([{ op: 'rename', group_id: 'g1', shown_name: 'すずきん' }]), gopOf());
    ok('Q2 題が新しい名', await waitFor(async () => (await h1(t1)) === 'すずきん'), await h1(t1));
  });
  // Q3 自分の名（mj_my_name）：打った字が残り、誤りの字は出ない
  await step('Q3', async () => {
    const { t1, t2 } = await sPage(); await renameWin(t1, 'm ', 'ビー二世');
    ok('Q3 替わる前に自分の頁と窓が出ている', (await h1(t1)) === 'ビー' && (await val(t1, '#sRnIn')) === 'ビー二世', await h1(t1));
    await refuse('Q3', t1, t2, '#sRnGo');
    ok('Q3 打った字が残る・誤りの字なし', (await val(t1, '#sRnIn')) === 'ビー二世' && !(await has(t1, '#sPnlErr')), [await val(t1, '#sRnIn'), await txt(t1, '#sPnlErr')]);
    ok('Q3 戻っただけでは書かない', nameW().length === 0, nameW());
    await t1.click('#sRnGo'); ok('Q3 B の券で1回だけ', (await waitFor(() => nameW().length >= 1)) && (await sleep(600), J1(nameW())) === J1(['B:ビー二世']), nameW());
    onlyB('Q3'); names0('Q3');
    ok('Q3 題が新しい名', await waitFor(async () => (await h1(t1)) === 'ビー二世'), await h1(t1));
  });
  // Q4 案内から A でログイン：新しい頁＝A の行だけ・期間・並べ替え・開いた人・窓は初め
  await step('Q4', async () => {
    const { t1 } = await sPage();
    await t1.selectOption('#sPer', '2026-11'); await rowsAre('Q4 替わる前＝11月に絞れている', t1, ROWS_B11);
    await t1.click('#sRank [data-sort="name"]'); ok('Q4 替わる前＝名前で並べ替え', await t1.evaluate(() => document.querySelector('#sRank [data-sort="name"]').getAttribute('aria-sort') === 'ascending'));
    await renameWin(t1, '佐藤', 'さとう'); ok('Q4 替わる前＝佐藤の頁', (await h1(t1)) === '佐藤', await h1(t1));
    await pressAsA(t1, '#sRnGo'); ok('Q4 案内', await covered(t1));
    const n = LOG.length, c = loadsOf(t1); await goLogin(t1, A); await once1('Q4', c);
    await rowsAre('Q4 A の行だけ（全期間・合計の順）', t1, ROWS_A);
    ok('Q4 絞りは初め・題は戦績・窓なし・案内なし', (await val(t1, '#sPer')) === '' && (await h1(t1)) === '戦績' && !(await has(t1, '.s-pnl')) && !(await has(t1, '#ownCover')) && (await t1.evaluate(() => document.querySelector('#sRank [data-sort="v"]').getAttribute('aria-sort'))) === 'descending', [await val(t1, '#sPer'), await h1(t1)]);
    ok('Q4 URL は /senseki.html だけ', urlOf(t1) === '/senseki.html', urlOf(t1));
    ok('Q4 替わった後の戦績の読みは A の券で1回ずつ・B の券は0', J1(LOG.slice(n).filter((e) => /^mj_(my_names|account)$/.test(e.fn)).map((e) => e.who + e.fn)) === J1(['Amj_my_names', 'Amj_account']) && LOG.slice(n).every((e) => e.who === 'A'), LOG.slice(n).map((e) => e.who + e.fn));
    ok('Q4 書きは0', gopOf().length === 0 && nameW().length === 0, [gopOf(), nameW()]); names0('Q4');
  });
  /* 読んでいる途中で A に替わる（1本目が 401→やり直しは A の券＝出さない）：fn＝止める読み */
  const readAsA = async (k, t1, t2, url, fn) => {
    const h = held(); CTL[fn] = { hold: h.hold, got: h.got, reply: E401 };
    await t1.goto(base + url); await h.came; await auth(t2, A); h.go();
    ok(k + ' 案内', await covered(t1)); await sleep(400);
    ok(k + ' 止めた読みは B の券だけ', LOG.length > 0 && LOG.every((e) => e.who === 'B'), LOG.map((e) => e.who + e.fn));
  };
  // Q4s 卓の見るだけの ‹ から来た URL（?sk=）の読みの途中で替わる：A の頁に B の sk を持ち越さない（'m '＝だれにとっても自分の行＝残っていれば A の人の頁が開く）
  await step('Q4s', async () => {
    const { t1, t2 } = await start({ noOpen: true });
    await t1.goto(base + '/senseki.html?sk=m%20'); await t1.waitForSelector('.s-grp'); ok('Q4s ふだんは sk の人の頁が開く', (await h1(t1)) === 'ビー', await h1(t1));
    await readAsA('Q4s', t1, t2, '/senseki.html?sk=m%20', 'mj_my_names');
    ok('Q4s 替わる前の URL に sk が在る', urlOf(t1) === '/senseki.html?sk=m%20', urlOf(t1));
    const c = loadsOf(t1); await goLogin(t1, A); await once1('Q4s', c);
    await rowsAre('Q4s A の一覧（人の頁でない）', t1, ROWS_A);
    ok('Q4s 題は戦績・URL に sk なし', (await h1(t1)) === '戦績' && urlOf(t1) === '/senseki.html', [await h1(t1), urlOf(t1)]); names0('Q4s');
  });
  // Q4r 対局履歴（?rireki=1&m=2026-11）：A は一番新しい月から
  await step('Q4r', async () => {
    const rk = (pg) => pg.evaluate(() => [...document.querySelectorAll('#sRk tr[data-hist]')].map((tr) => [...tr.children].map((x) => x.textContent.replace(/\s+/g, ' ').trim()).join('|')));
    const { t1, t2 } = await start({ noOpen: true }), U = '/senseki.html?rireki=1&m=2026-11';
    await t1.goto(base + U); await t1.waitForSelector('#sRk');
    ok('Q4r ふだんは B の11月', J1(await rk(t1)) === J1(['11/20 金曜会・卓1|1回|+1,500 ›']) && (await val(t1, '#sRkM')) === '2026-11', await rk(t1));
    await readAsA('Q4r', t1, t2, U, 'mj_account');
    const c = loadsOf(t1); await goLogin(t1, A); await once1('Q4r', c); await t1.waitForSelector('#sRk');
    ok('Q4r A の一番新しい月（12月）', J1(await rk(t1)) === J1(['12/05 火曜会・卓1|1回|+500 ›']) && (await val(t1, '#sRkM')) === '2026-12', [await rk(t1), await val(t1, '#sRkM')]);
    ok('Q4r 題は対局履歴・URL に B の月なし', (await h1(t1)) === '対局履歴' && urlOf(t1) === '/senseki.html?rireki=1&m=2026-12', [await h1(t1), urlOf(t1)]);
  });
  // Q7 押す前は B・走っている間に A に替わる（押した時の見では止まらない＝呼びの持ち主だけが守る）。n＝組の読み・s＝戦績の読み
  for (const [k, fn] of [['Q7n', 'mj_my_names'], ['Q7s', 'mj_account']]) await step(k, async () => {
    const { t1, t2 } = await start({ noOpen: true });
    await readAsA(k, t1, t2, '/senseki.html', fn); await backB(k, t1, t2);
    await rowsAre(k + ' 戻ると B の一覧', t1, ROWS_B); onlyB(k);
  });
  // g＝まとめるの書き・r＝書けた後の組の読み直し・m＝自分の名の書き
  await step('Q7g', async () => {
    const { t1, t2 } = await sPage(); await mergeWin(t1, 'まとめ名');
    const h = held(); CTL.mj_name_group = { hold: h.hold, got: h.got, reply: E401 };
    await t1.click('#sMgGo'); await h.came; await auth(t2, A); h.go();
    ok('Q7g 案内', await covered(t1)); await sleep(400); names0('Q7g');
    await backB('Q7g', t1, t2); await rowsAre('Q7g 戻ると B の一覧（まとまっていない）', t1, ROWS_B);
    ok('Q7g 書きは断られた B の1本だけ', J1(calls('mj_name_group')) === '["B"]', calls('mj_name_group')); onlyB('Q7g');
  });
  await step('Q7r', async () => {
    const { t1, t2 } = await sPage(); await mergeWin(t1, 'まとめ名');
    const h = held(); CTL.mj_my_names = { hold: h.hold, got: h.got, reply: E401 };
    await t1.click('#sMgGo'); await h.came; await auth(t2, A); h.go();
    ok('Q7r 案内', await covered(t1)); await sleep(400);
    await backB('Q7r', t1, t2); await rowsAre('Q7r 戻ると まとめた一覧', t1, ['ビー|+2,000|2', '鈴木|+2,000|2', 'まとめ名|−1,000|2', '高橋|−3,000|2']);
    ok('Q7r 書きは B の1本だけ', J1(calls('mj_name_group')) === '["B"]', calls('mj_name_group')); onlyB('Q7r');
  });
  await step('Q7m', async () => {
    const { t1, t2 } = await sPage(); await renameWin(t1, 'm ', 'ビー二世');
    const h = held(); CTL.mj_my_name = { if: (e) => e.nm !== null, hold: h.hold, got: h.got, reply: E401 };
    await t1.click('#sRnGo'); await h.came; await auth(t2, A); h.go();
    ok('Q7m 案内', await covered(t1)); await sleep(400); names0('Q7m');
    await backB('Q7m', t1, t2);
    ok('Q7m 書きは断られた B の1本だけ・B の名も前のまま', J1(nameW()) === J1(['B:ビー二世']) && R.names[B] === 'ビー', [nameW(), R.names[B]]); onlyB('Q7m');
  });
  /* 名前の画面：B はまだ名が無い（倉庫 null・端末の印なし）。押すと頁が移るので、押す助けの返しは待たない（結果は下の行で見る） */
  const nameless = async (url, before) => { const s = await start({ noOpen: true, names: { [B]: null } }); await s.t2.evaluate((k) => localStorage.removeItem(k), 'mj-named:' + B); if (before) before(); await s.t1.goto(base + url); return s; };
  const gateUp = async (k, pg, nm) => { await pg.waitForSelector('#nmGate #nmIn'); await pg.fill('#nmIn', nm); ok(k + ' 替わる前に名前の画面が出ている', (await val(pg, '#nmIn')) === nm); };
  const pressNav = (pg, sel) => pressAsA(pg, sel).catch(() => {});
  // Q5 普通の URL：A に替わって［登録］＝A の名は変わらず、今の人（A）で頁を始め直す
  await step('Q5', async () => {
    const { t1 } = await nameless('/taikyoku.html'); await gateUp('Q5', t1, '乗っ取り');
    const c = loadsOf(t1); await pressNav(t1, '#nmGo'); await once1('Q5', c);
    ok('Q5 名の書きは0', nameW().length === 0, nameW()); names0('Q5');
    ok('Q5 A の対局の頁（名前の画面なし）', (await waitFor(() => has(t1, '#vChoose:not([hidden])'))) && !(await has(t1, '#nmGate')) && urlOf(t1) === '/taikyoku.html', urlOf(t1));
    ok('Q5 B に「名が在る」の印を付けない', (await lsRaw(t1, 'mj-named:' + B)) === null);
  });
  await step('Q5b', async () => { // 書きが走っている間に替わる
    const { t1, t2 } = await nameless('/taikyoku.html'); await gateUp('Q5b', t1, 'ビー改');
    const h = held(); CTL.mj_my_name = { if: (e) => e.nm !== null, hold: h.hold, got: h.got, reply: E401 };
    await t1.click('#nmGo'); await h.came; await auth(t2, A); h.go();
    ok('Q5b 電波の字が出る', await waitFor(async () => (await txt(t1, '#nmErr')) === 'つながりませんでした。電波を確かめてもう一度押してください。'), await txt(t1, '#nmErr'));
    names0('Q5b'); ok('Q5b 打った名が残る・印なし', (await val(t1, '#nmIn')) === 'ビー改' && (await lsRaw(t1, 'mj-named:' + B)) === null);
    await auth(t2, B); await t1.click('#nmGo'); ok('Q5b 戻って押すと登録', await waitFor(async () => !(await has(t1, '#nmGate'))));
    ok('Q5b 書きは B の券だけ（断られた1本＋1本）', J1(nameW()) === J1(['B:ビー改', 'B:ビー改']) && R.names[B] === 'ビー改', nameW()); onlyB('Q5b');
  });
  await step('Q5c', async () => { // 名の読みが走っている間に替わる：A の名を読んで B に印を付けない
    const h = held();
    const { t1, t2 } = await nameless('/taikyoku.html', () => { CTL.mj_my_name = { hold: h.hold, got: h.got, reply: E401 }; });
    await h.came; await auth(t2, A); h.go();
    ok('Q5c 読めない＝通す（今まで通り）', await waitFor(() => has(t1, '#vChoose:not([hidden])'))); await sleep(400);
    ok('Q5c B に「名が在る」の印を付けない', (await lsRaw(t1, 'mj-named:' + B)) === null, await lsRaw(t1, 'mj-named:' + B)); onlyB('Q5c');
  });
  // Q6 部屋の URL（t＝/r/<token>・i＝/r/#i=<招待>）：読み直すと A が B の部屋に入ってしまう＝ホームへ
  for (const [k, url] of [['Q6t', '/r/' + 'a'.repeat(32)], ['Q6i', '/r/#i=' + 'A'.repeat(43)]]) await step(k, async () => {
    const { t1 } = await nameless(url); await gateUp(k, t1, '乗っ取り');
    ok(k + ' 名前の画面の間は入っていない', calls('mj_room_join').length === 0 && urlOf(t1) === url, urlOf(t1));
    const c = loadsOf(t1); await pressNav(t1, '#nmGo'); await once1(k, c);
    ok(k + ' ホームへ移る', urlOf(t1) === '/', urlOf(t1));
    ok(k + ' 部屋に入る呼びは0・A は部屋の人でない', calls('mj_room_join').length === 0 && !R.users.has(A), calls('mj_room_join'));
    ok(k + ' 名の書きは0', nameW().length === 0, nameW()); names0(k);
    await t1.goto(base + url); ok(k + ' この URL は開けば本当に入る（空振りでない）', await waitFor(() => J1(calls('mj_room_join')) === '["A"]'), calls('mj_room_join'));
  });
  /* ── UNSENT-OWNER-B3（mahjong_unsent_owner_b3_sadame v4）：ホーム ──
   * 頁は1人の物：別の人になったら頁ごと読み直す・それまでの押しは描いた人（B）と端末の人（A）を比べて断る。
   * 手で：B の続き＝r1 卓（持ち主＝［消す］）・r3 借りた卓（入＝［出る］）／A の続き＝ra エーの卓。近く＝B に「近い卓」・A に「エーの近く」 */
  const OWN_T = '別の人でログインしています。今の操作はしていません。', NETJ = 'つながりませんでした。電波を確かめてもう一度押してください。';
  const mine = (room_id, name, owner) => ({ room_id, kind: 'shared', name, role: owner ? 'kan' : 'nyu', owner, last_write_at: '2026-12-26T00:00:00Z' });
  const GEO = (perm) => `(() => { const w = window, geo = { getCurrentPosition(f) { w.__geoN = (w.__geoN || 0) + 1; const go = () => f({ coords: { latitude: 35.681236, longitude: 139.767125, accuracy: 20 } }); if (w.__geoHold) w.__geoGo = go; else setTimeout(go, 30); } };
    Object.defineProperty(navigator, 'geolocation', { value: geo, configurable: true }); Object.defineProperty(navigator, 'permissions', { value: { query: async () => ({ state: '${perm}' }) }, configurable: true }); })();`;
  /* 字が出たその場（400ms の内）で1回押す＝2度押しの2つ目の代わり。押した後も字が残っているかを __q に置く */
  const QTAP = `new MutationObserver(() => { const p = document.getElementById('hOwn'); if (p && !p.hidden && window.__q === undefined) { window.__q = '押した'; document.body.click(); window.__q = p.hidden ? '消えた' : '残った'; } }).observe(document, { subtree: true, attributes: true, attributeFilter: ['hidden'] });`;
  const cards = (pg) => pg.evaluate(() => [...document.querySelectorAll('#tsuzuki .h-card')].map((c) => c.dataset.rid).join(',')).catch(() => '?');
  const cardsAre = async (k, pg, w) => ok(k, await waitFor(async () => (await cards(pg)) === w, 6000), await cards(pg));
  const own = (pg) => pg.evaluate(() => { const p = document.getElementById('hOwn'); return !p.hidden && p.getBoundingClientRect().height > 0 ? p.textContent : null; });
  const keysOf = (pg, uid) => pg.evaluate((u) => JSON.stringify(Object.keys(localStorage).filter((x) => x.includes(u)).sort().map((x) => [x, localStorage.getItem(x)])), uid);
  const goHome = async (pg) => { await pg.goto(base + '/'); await pg.waitForSelector('#btnOut'); };
  const hPage = async (o = {}) => {
    const s = await start({ noOpen: true, ...o });
    R.mine = { [B]: [mine('r1', '卓', true), mine('r3', '借りた卓', false)], [A]: [mine('ra', 'エーの卓', true)] };
    await ctx.addInitScript(GEO(o.perm || 'denied')); if (o.qtap) await ctx.addInitScript(QTAP);
    await goHome(s.t1); await cardsAre('前提＝B のカードが2枚', s.t1, 'r1,r3');
    await waitFor(() => LOG.filter((e) => e.fn === 'mj_my_rooms' && e.st).length >= 2); await sleep(250);
    return s;
  };
  const CF = { r3: ['lask', 'lgo', 'room_leave'], r1: ['ask', 'go', 'room_delete'] };
  const xb = (x, rid) => '#tsuzuki [data-x="' + x + '"][data-rid="' + rid + '"]';
  const openCf = async (pg, rid) => { await pg.click(xb(CF[rid][0], rid)); await pg.waitForSelector(xb(CF[rid][1], rid)); };
  /* 替わると同時に n 回押す（同じ1つの仕事の中）。back＝押した後すぐ B に戻る。頁が読み直されるので返しは待たない */
  const pressH = (pg, sel, n = 1, back = false) => pg.evaluate(([s, q, m, b]) => { localStorage.setItem('mj-auth', s); for (let i = 0; i < m; i++) { const e = document.querySelector(q); if (e) e.click(); } if (b) localStorage.setItem('mj-auth', b); }, [JSON.stringify(session(A)), sel, n, back ? JSON.stringify(session(B)) : null]).catch(() => {});
  /* 先に押す（門は通る）→ すぐ A に替える（券を取るのは後）＝呼びの持ち主（as）だけが守る */
  const thenA = (pg, sel) => pg.evaluate(([s, q]) => { document.querySelector(q).click(); localStorage.setItem('mj-auth', s); }, [JSON.stringify(session(A)), sel]);
  const holdA = () => { const h = held(); let came = false; h.came.then(() => { came = true; }); CTL.mj_my_rooms = { if: (e) => e.who === 'A' && e.open, hold: h.hold, got: h.got }; return { go: h.go, came: () => waitFor(() => came) }; };
  /* 断られて A のホームになった形（h＝A の一覧を止めている時は、放す前に B のカードが1枚も無い事も見る） */
  const refusedA = async (k, t1, k0, c, h) => {
    await once1(k, c);
    if (h) { ok(k + ' A の一覧を待つ間も B のカード・確かめは0', (await h.came()) && (await cards(t1)) === '' && !(await has(t1, '.h-xq')), await cards(t1)); h.go(); }
    await cardsAre(k + ' A のホーム', t1, 'ra');
    ok(k + ' 頁は移らない（ホームのまま）', urlOf(t1) === '/', urlOf(t1));
    ok(k + ' 断った字が見える', (await own(t1)) === OWN_T, await own(t1));
    ok(k + ' 倉庫への書きは0', calls('mj_write').length === 0, calls('mj_write'));
    ok(k + ' B の鍵は字まで同じ', (await keysOf(t1, B)) === k0, [k0, await keysOf(t1, B)]);
    const ka = JSON.parse(await keysOf(t1, A));
    ok(k + ' A の送りの印0・A の覚えに B の部屋なし', !ka.some(([x]) => /^mj-(pending-|outbox:|room:)/.test(x)) && !ka.some(([x, v]) => x.startsWith('mj-rooms:') && /"r[13]"/.test(v)), ka);
  };

  // H1 ［出る］・H2 ［消す］：確かめを開いた B のホームで A に替わって押す（w＝続けて2回）→ B に戻って押すとちょうど1回
  for (const [k, rid, n] of [['H1', 'r3', 1], ['H1w', 'r3', 2], ['H2', 'r1', 1], ['H2w', 'r1', 2]]) await step(k, async () => {
    const { t1, t2 } = await hPage({ qtap: k === 'H1' });
    await openCf(t1, rid); const k0 = await keysOf(t1, B), h = holdA(), c = loadsOf(t1);
    await pressH(t1, xb(CF[rid][1], rid), n); await refusedA(k, t1, k0, c, h);
    if (k === 'H1') {
      for (const [w, hh] of [[280, 653], [844, 390]]) { await t1.setViewportSize({ width: w, height: hh }); await sleep(150); const f = await fitOf(t1, '#hOwn'); ok('H1 字が ' + w + 'px で見切れない', f.length === 0, f); }
      await t1.setViewportSize({ width: 390, height: 844 });
      ok('H1 出てすぐ（400ms の内）の押しでは消えない', (await t1.evaluate(() => window.__q)) === '残った', await t1.evaluate(() => window.__q));
      await t1.click('.h-n1'); ok('H1 次の押しで消える', (await own(t1)) === null, await own(t1));
      await goHome(t1); await cardsAre('H1 読み直しても A のホーム', t1, 'ra'); ok('H1 読み直した後は字が出ない（1回だけ）', (await own(t1)) === null, await own(t1));
    }
    await auth(t2, B); await goHome(t1); await cardsAre(k + ' B に戻ると B のカード', t1, 'r1,r3'); ok(k + ' B には字を出さない', (await own(t1)) === null, await own(t1));
    await openCf(t1, rid); await t1.click(xb(CF[rid][1], rid)); await once(k, 'mj_write', CF[rid][2]);
    await cardsAre(k + ' そのカードだけ無くなる', t1, rid === 'r3' ? 'r1' : 'r3');
  });
  // H3 カードのリンク：A の名で B の部屋の頁へ移らない
  await step('H3', async () => {
    const { t1 } = await hPage({ users: [A, B] }), k0 = await keysOf(t1, B), c = loadsOf(t1);
    await pressH(t1, '#tsuzuki .h-card[data-rid="r1"] a.h-cont'); await refusedA('H3', t1, k0, c);
  });
  /* リーグの帯：L1＝続いている（［開く］だけ）・L2＝終えた（［捨てる］が在る） */
  const BAND = { ['mj-league-out:' + B + ':L1']: '[{"op_id":"o1","ops":[]}]', ['mj-league-info:' + B + ':L1']: '{"rid":"r1","league":{"name":"金曜"}}', ['mj-league-out:' + B + ':L2']: '[{"op_id":"o2","ops":[]}]', ['mj-league-info:' + B + ':L2']: '{"rid":"r1","league":{"name":"土曜","ended_at":"2026-12-20T00:00:00Z"}}' };
  const bandsOf = (pg) => pg.evaluate(() => [...document.querySelectorAll('#hLgOut [data-lgout]')].map((e) => e.dataset.lgout).join(','));
  // H4 帯の［開く］：A がそのリーグの L で今日の日が無くても、A の名で日と卓を作らない
  await step('H4', async () => {
    const { t1 } = await hPage({ users: [A, B], lg: {}, ls: BAND }); ok('H4 替わる前に B の帯が2枚', (await bandsOf(t1)) === 'L1,L2', await bandsOf(t1));
    const k0 = await keysOf(t1, B), c = loadsOf(t1);
    await pressH(t1, '#hLgOut [data-lgout="L1"] a[data-lgopen]'); await refusedA('H4', t1, k0, c);
    ok('H4 A のホームに B の帯は出ない', (await bandsOf(t1)) === '', await bandsOf(t1));
  });
  // H5 帯の［捨てる］：B の控えが残る → B に戻ると捨てられる
  await step('H5', async () => {
    const { t1, t2 } = await hPage({ ls: BAND }), D = '#hLgOut [data-lgdrop2="L2"]';
    await t1.click('#hLgOut [data-lgdrop="L2"]'); await t1.waitForSelector(D);
    const k0 = await keysOf(t1, B), c = loadsOf(t1); await pressH(t1, D); await refusedA('H5', t1, k0, c);
    await auth(t2, B); await goHome(t1); await t1.click('#hLgOut [data-lgdrop="L2"]'); await t1.click(D);
    ok('H5 B に戻ると L2 だけ捨てられる', (await bandsOf(t1)) === 'L1' && (await lsRaw(t1, 'mj-league-out:' + B + ':L2')) === null, await bandsOf(t1));
  });
  // H6 ［ログアウト］：A をログアウトさせない
  await step('H6', async () => {
    const { t1 } = await hPage(), k0 = await keysOf(t1, B), c = loadsOf(t1);
    await pressH(t1, '#btnOut'); await refusedA('H6', t1, k0, c);
    ok('H6 ログアウトの呼びは0・端末は A のまま', OUTN === 0 && ((await lsRaw(t1, 'mj-auth')) || '').includes(A), OUTN);
  });
  // H7 近くの［入る］・H8 ［近くの対局］
  await step('H7', async () => {
    const { t1 } = await hPage({ perm: 'granted' }); await t1.waitForSelector('#hNear a.h-cont');
    ok('H7 替わる前に B の近くの行', (await txt(t1, '#hNear .h-r')) === '近い卓', await txt(t1, '#hNear .h-r'));
    const k0 = await keysOf(t1, B), c = loadsOf(t1); await pressH(t1, '#hNear a.h-cont'); await refusedA('H7', t1, k0, c);
    ok('H7 近くは A の物', await waitFor(async () => (await txt(t1, '#hNear .h-r')) === 'エーの近く'), await txt(t1, '#hNear .h-r'));
  });
  await step('H8', async () => {
    const { t1 } = await hPage({ perm: 'prompt' }); await t1.waitForSelector('#hNearAsk');
    const k0 = await keysOf(t1, B), c = loadsOf(t1); await pressH(t1, '#hNearAsk'); await refusedA('H8', t1, k0, c);
    ok('H8 近くの呼びは0・場所も訊かない', calls('mj_near').length === 0 && !(await t1.evaluate(() => window.__geoN)), calls('mj_near'));
  });
  // H9 押さずに知らせだけ：頁ごと読み直す（字は出さない・B のカードと確かめは残さない）
  await step('H9', async () => {
    const { t1, t2 } = await hPage(); await openCf(t1, 'r3'); const k0 = await keysOf(t1, B), h = holdA(), c = loadsOf(t1);
    await loginA2(t2);
    if (!(await waitFor(() => c.n >= 1, 2500))) await t1.evaluate(() => window.dispatchEvent(new Event('visibilitychange'))).catch(() => {}); // 別のタブの知らせが来ない所＝タブを前に出した時の知らせ
    ok('H9 A の一覧を読み始めた', await h.came()); await sleep(500);
    ok('H9 その間 B のカード・確かめは0', (await cards(t1)) === '' && !(await has(t1, '.h-xq')), await cards(t1));
    await once1('H9', c); h.go(); await cardsAre('H9 A のホーム', t1, 'ra');
    ok('H9 押していない＝字は出ない', (await own(t1)) === null, await own(t1));
    ok('H9 書きは0・B の鍵は字まで同じ', calls('mj_write').length === 0 && (await keysOf(t1, B)) === k0, calls('mj_write'));
  });
  // H10 同じタブで B がログアウト→A＝1回だけ読み直す・H10b 同じ B＝読み直さない
  for (const [k, who] of [['H10', A], ['H10b', B]]) await step(k, async () => {
    const { t1 } = await hPage(), c = loadsOf(t1);
    await t1.click('#btnOut'); await t1.waitForSelector('#btnIn');
    ok(k + ' B は自分でログアウトできる・カードは消える・読み直さない', (await waitFor(() => OUTN === 1)) && (await cards(t1)) === '' && c.n === 0, [OUTN, c.n]);
    await t1.click('#btnIn'); await t1.waitForSelector('#loginOv.open #loginEmail'); await login(t1, who);
    if (who === A) { await once1(k, c); await cardsAre(k + ' A のホーム', t1, 'ra'); } else { await cardsAre(k + ' B のホーム', t1, 'r1,r3'); await sleep(1500); ok(k + ' 読み直さない', c.n === 0, c.n); }
    ok(k + ' 字は出ない・書きは0', (await own(t1)) === null && calls('mj_write').length === 0, await own(t1));
  });
  // H11 呼びの持ち主（as）：押した時は B・券を取る時は A。d＝消す・l＝出る・r＝一覧の2頁目・n＝近く
  await step('H11d', async () => {
    const { t1, t2 } = await hPage(), K = 'mj-pending-delete:' + B + ':r1'; await openCf(t1, 'r1');
    await thenA(t1, xb('go', 'r1')); await sleep(1000);
    const op = await lsRaw(t1, K);
    ok('H11d 倉庫への書きは0・B の消す印は残る', calls('mj_write').length === 0 && !!op, [calls('mj_write'), op]); await cardsAre('H11d カードは出さないまま', t1, 'r3');
    await auth(t2, B); await online(t1); await once('H11d', 'mj_write', 'room_delete');
    ok('H11d 同じ op_id・印は外れる', LOG.find((e) => e.fn === 'mj_write').op_id === op && (await waitFor(async () => (await lsRaw(t1, K)) === null)), op); onlyB('H11d');
  });
  await step('H11l', async () => {
    const { t1, t2 } = await hPage(); await openCf(t1, 'r3');
    await thenA(t1, xb('lgo', 'r3'));
    ok('H11l 電波の字', await waitFor(async () => (await txt(t1, '#tsuzuki .h-xq-e')) === NETJ), await txt(t1, '#tsuzuki .h-xq-e')); await sleep(400);
    ok('H11l 倉庫への書きは0・B の印は残る', calls('mj_write').length === 0 && (await lsRaw(t1, 'mj-pending-leave:' + B + ':r3')) === '1', calls('mj_write'));
    await auth(t2, B); await t1.click(xb('lgo', 'r3')); await once('H11l', 'mj_write', 'room_leave'); await cardsAre('H11l カードが無くなる', t1, 'r1'); onlyB('H11l');
  });
  await step('H11r', async () => {
    const { t1, t2 } = await start({ noOpen: true }); await ctx.addInitScript(GEO('denied'));
    R.mine = { [B]: [mine('r1', '卓', true), ...Array.from({ length: 50 }, (_, i) => mine('x' + i, '卓' + i, true))], [A]: [mine('ra', 'エーの卓', true)] }; // 51部屋＝50＋1の2頁
    const h = held(); CTL.mj_my_rooms = { if: (e) => e.open, hold: h.hold, got: h.got };
    await t1.goto(base + '/'); await h.came; await auth(t2, A); h.go(); // 1頁目を待つ間に替わる＝2頁目は A の券になる
    ok('H11r 読めなかった帯（端末の覚え）', await waitFor(() => has(t1, '#hBand:not([hidden])'))); await sleep(400); onlyB('H11r');
    await cardsAre('H11r 覚えの1部屋', t1, 'r1');
    await auth(t2, B); await t1.click('#hBandAgain');
    ok('H11r B に戻って［もう一度］＝51部屋・帯なし', await waitFor(async () => (await cards(t1)).split(',').length === 51 && !(await has(t1, '#hBand:not([hidden])'))), (await cards(t1)).split(',').length); onlyB('H11r 戻った後');
  });
  await step('H11n', async () => {
    const { t1, t2 } = await hPage({ perm: 'prompt' }); await t1.waitForSelector('#hNearAsk'); await t1.evaluate(() => { window.__geoHold = true; });
    await t1.click('#hNearAsk'); ok('H11n 場所の返しを待っている', await waitFor(() => t1.evaluate(() => !!window.__geoGo)));
    await auth(t2, A); await t1.evaluate(() => { window.__geoHold = false; window.__geoGo(); });
    ok('H11n 電波の字', await waitFor(async () => (await txt(t1, '#hNear .h-near-e')) === NETJ), await txt(t1, '#hNear .h-near-e')); await sleep(400);
    ok('H11n 近くの呼びは0', calls('mj_near').length === 0, calls('mj_near'));
    await auth(t2, B); await t1.click('#hNearAsk'); await once('H11n', 'mj_near'); ok('H11n B の近くの行', (await txt(t1, '#hNear .h-r')) === '近い卓', await txt(t1, '#hNear .h-r')); onlyB('H11n');
  });
  // H12 断った直後に B へ戻っていた＝読み直した頁は B の物：同じ人には字を出さない
  await step('H12', async () => {
    const { t1 } = await hPage(); await openCf(t1, 'r3'); const k0 = await keysOf(t1, B), c = loadsOf(t1);
    await pressH(t1, xb('lgo', 'r3'), 1, true); await once1('H12', c); await cardsAre('H12 B のホーム', t1, 'r1,r3');
    ok('H12 字は出ない・印も残らない', (await own(t1)) === null && (await t1.evaluate(() => sessionStorage.getItem('mj-own-msg'))) === null, await own(t1));
    ok('H12 書きは0・B の鍵は字まで同じ', calls('mj_write').length === 0 && (await keysOf(t1, B)) === k0, calls('mj_write')); onlyB('H12');
  });
  // H13 替わっていない時は今まで通り押せる
  await step('H13', async () => {
    const { t1 } = await hPage({ perm: 'granted', ls: BAND }), c = loadsOf(t1);
    for (const [rid, no] of [['r1', 'no'], ['r3', 'lno']]) { await openCf(t1, rid); await t1.click(xb(no, rid)); ok('H13 ' + rid + ' やめるで閉じる', await waitFor(async () => !(await has(t1, '.h-xq')))); }
    await t1.click('#hLgOut [data-lgdrop="L2"]'); await t1.click('#hLgOut [data-lgno]'); ok('H13 帯のやめるで閉じる', (await has(t1, '#hLgOut [data-lgdrop="L2"]')) && (await bandsOf(t1)) === 'L1,L2', await bandsOf(t1));
    await sleep(500); ok('H13 読み直さない・字なし・書き0', c.n === 0 && (await own(t1)) === null && calls('mj_write').length === 0, c.n);
    for (const [nm, sel, url] of [['カード', '#tsuzuki .h-card[data-rid="r1"] a.h-cont', /^\/taikyoku\.html\?room=r1/], ['帯の開く', '#hLgOut [data-lgout="L1"] a[data-lgopen]', /^\/taikyoku\.html\?room=r1/], ['近くの入る', '#hNear a.h-cont', /^\/taikyoku\.html/]]) {
      await goHome(t1); await t1.waitForSelector(sel); await t1.click(sel); ok('H13 ' + nm + 'で対局の頁へ移る', await waitFor(() => url.test(urlOf(t1))), urlOf(t1));
    }
  });

  /* ── UNSENT-2TAB：同じ人 B が同じ部屋を2つのタブで開く（t1＝先・t2＝後）。正解は手書き ── */
  const TABK = 'mj-room-tab:' + OUTR, TABTTL = '別のタブでこの部屋を開きました', NOW = '今の操作はしていません。';
  const writes = (n = 0) => LOG.slice(n).filter((e) => e.fn === 'mj_write').length;
  const second = async (t2, q = '') => { const n = LOG.length; await t2.goto(base + '/taikyoku.html?room=r1' + q); await t2.waitForSelector('#vRoom .r-top'); await waitFor(() => LOG.slice(n).some((e) => e.fn === 'mj_read' && e.st)); await sleep(350); };
  const cov = async (k, pg, pressed) => { await covered(pg); const t = await txt(pg, '#ownCover'); ok(k + ' 案内', (await txt(pg, '#ownTitle')) === TABTTL && t.includes('前に入れた点は、この端末に残っています。') && t.includes(NOW) === pressed, t); };
  // W1 A の未送信 ± を後のタブが引き継いで送り、A は送らない。どちらの点も1回ずつ
  await step('W1', async () => {
    const { t1, t2 } = await start(); await hid(t1);
    CTL.mj_write = { reply: { st: 503, body: { message: 'upstream' } } };
    await t1.click(PM('m1')); await waitFor(() => writes() >= 1); ok('W1 A の並びに1組', (await out(t1)).length === 1, await out(t1));
    await second(t2); await hid(t2); await t2.click(PM('m2')); await waitFor(async () => (await out(t2)).length === 0, 9000); await sleep(1500);
    ok('W1 倉庫に1回ずつ', chip('m1') === 1 && chip('m2') === 1 && rowsOf('extra_add').length === 2, [chip('m1'), chip('m2'), R.rows]);
    await online(t1); await sleep(800); ok('W1 A は足さない・端末の並びも戻さない', chip('m1') === 1 && (await out(t1)).length === 0, [R.rows, await out(t1)]);
  });
  // W2 並びが空の A で ± を押す＝案内・呼び0・端末に書かない
  await step('W2', async () => {
    const { t1, t2 } = await start(); await hid(t1); await second(t2); await hid(t2); await sleep(300);
    ok('W2 見ているだけは案内なし', !(await has(t1, '#ownCover')));
    const n = LOG.length, k0 = await lsRaw(t1, KEYR); await t1.click(PM('m1')); await cov('W2', t1, true); await sleep(700);
    ok('W2 呼び0・書き0', writes(n) === 0 && (await out(t1)).length === 0 && (await lsRaw(t1, KEYR)) === k0 && chip('m1') === 0, LOG.slice(n).map((e) => e.fn));
    const fit = await fitOf(t1, '#ownCover .own-card,#ownCover button'); ok('W2 案内が収まる', fit.length === 0, fit);
  });
  // W3 ［ここで続ける］で A が持ち主に戻り、書ける。t2 は押すと案内
  await step('W3', async () => {
    const { t1, t2 } = await start(); await hid(t1); await second(t2); await hid(t2);
    await t1.click(PM('m1')); await covered(t1); const own = await lsRaw(t1, TABK);
    await Promise.all([t1.waitForNavigation(), t1.click('#ownGo')]); await t1.waitForSelector('#vRoom .r-top'); await sleep(700);
    ok('W3 A が持ち主', (await lsRaw(t1, TABK)) !== own && !(await has(t1, '#ownCover')));
    await t1.click(PM('m1')); await waitFor(() => chip('m1') === 1); await t2.click(PM('m2')); await cov('W3 後', t2, true); await sleep(600);
    ok('W3 点は A の1つだけ', chip('m1') === 1 && chip('m2') === 0, R.rows);
  });
  // W4 送りの返りが飛んでいる間に後のタブが開く＝返りは使わない・倉庫は1行
  await step('W4', async () => {
    const { t1, t2 } = await start(); await hid(t1);
    const h = held(); CTL.mj_write = { hold: h.hold, got: h.got }; await t1.click(PM('m1')); await h.came;
    await second(t2); await hid(t2); await waitFor(async () => (await out(t2)).length === 0, 9000);
    await t2.evaluate((k) => { window.__k = localStorage.getItem(k); }, OUTR); h.go(); await sleep(900);
    ok('W4 倉庫は1行・端末の並びは t2 の物のまま', chip('m1') === 1 && rowsOf('extra_add').length === 1 && (await t2.evaluate((k) => window.__k === localStorage.getItem(k), OUTR)), R.rows);
  });
  // W5 打ちかけの点が案内に出る
  await step('W5', async () => {
    const { t1, t2 } = await start(); await hid(t1); await typeNew(t1, NEW4); await second(t2); await hid(t2);
    const n = LOG.length; await t1.click('#eOk'); await cov('W5', t1, true); const d = await txt(t1, '#ownDrafts');
    ok('W5 打った数が4つとも出る', !!d && d.startsWith('次の数字はまだ入っていません。') && NEW4.every((v) => d.replace(/,/g, '').includes(String(v))) && writes(n) === 0 && news() === 0, d);
  });
  // W6 A に未送信が在る時は、見えた時に案内（押していない＝「今の操作」は出さない）
  await step('W6', async () => {
    const { t1, t2 } = await start(); await hid(t1); CTL.mj_write = { reply: { st: 503, body: { message: 'upstream' } } };
    await t1.click(PM('m1')); await waitFor(() => writes() >= 1); await second(t2); await cov('W6', t1, false);
  });
  // W7 見るだけのタブは取らない／1つのタブの読み込み直しは案内なし
  await step('W7', async () => {
    const { t1, t2 } = await start(); await hid(t1); const own = await lsRaw(t1, TABK);
    await t2.goto(base + '/taikyoku.html?room=r1&view=1'); await t2.waitForSelector('#vRoom'); await sleep(900);
    ok('W7 見るだけは取らない', !!own && (await lsRaw(t1, TABK)) === own, [own, await lsRaw(t1, TABK)]);
    await t2.close(); await t1.reload(); await t1.waitForSelector('#vRoom .r-top'); await sleep(500); await t1.click(PM('m1')); await waitFor(() => chip('m1') === 1);
    ok('W7 1つのタブは今まで通り', !(await has(t1, '#ownCover')) && chip('m1') === 1);
  });
  // W8 読みを止める → A でルールを押す → 後のタブ → 読みを流す＝預かりの押しも案内で言う
  await step('W8', async () => {
    const { t1, t2 } = await start(); await rulesPage(t1); await waitFor(() => has(t1, '#rRuleGo'));
    const h = held(); CTL.mj_read = { hold: h.hold, got: h.got }; await t1.evaluate(() => window.dispatchEvent(new Event('online'))); await h.came;
    await t1.evaluate(() => document.querySelector('#rRuleGo').click()); const n = LOG.length;
    await second(t2); await hid(t2); h.go(); await cov('W8', t1, true); ok('W8 ルールの書き0', writes(n) === 0, LOG.slice(n).map((e) => e.fn));
  });
  // W9 卓の無い部屋：A で［点を入れる］＝案内・呼び0
  await step('W9', async () => {
    for (const solo of [false, true]) {
      const { t1, t2 } = await start({ noSeat: true, solo }); await hid(t1); await second(t2); await hid(t2);
      const n = LOG.length; await t1.click('#rAdd'); await cov('W9 ' + solo, t1, true); ok('W9 書き0 ' + solo, writes(n) === 0);
      if (!solo) { await ctx.close(); ctx = null; }
    }
  });
  // W10 番号だけ消えた端末：案内から［ここで続ける］で取れる
  await step('W10', async () => {
    const { t1 } = await start(); await hid(t1);
    await t1.evaluate((k) => { localStorage.removeItem('mj-tab-seq'); localStorage.setItem(k, '999999.bbbbbbbb-1'); }, TABK);
    await t1.click(PM('m1')); await cov('W10', t1, true);
    await Promise.all([t1.waitForNavigation(), t1.click('#ownGo')]); await t1.waitForSelector('#vRoom .r-top'); await sleep(700);
    await t1.click(PM('m1')); await waitFor(() => chip('m1') === 1); ok('W10 書ける', chip('m1') === 1 && !(await has(t1, '#ownCover')));
  });
  const look = async (pg) => { await hid(pg, false); await pg.evaluate(() => { window.dispatchEvent(new Event('focus')); document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('online')); }); await sleep(900); };
  const shown = (pg) => pg.evaluate((s) => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: s })), true);
  // W11 A で［出る］＝案内・呼び0・出たかもの印を置かない・B は部屋に居る
  await step('W11', async () => {
    // RULEKESU：出るの窓は印 PLEAVE が在る時だけ開く（［この部屋を出る］は普段出ない）＝O12 と同じ入り方で、窓は開いたまま印だけ外す
    const { t1, t2 } = await start({ ls: { [PLEAVE]: '1' } }); await hid(t1); await rulesPage(t1);
    CTL.mj_write = { reply: { body: { ok: false, err: 'bad', i: 0, at: 'op', reason: 'alone' } } };
    await t1.click('#rLeaveGo'); await t1.waitForSelector('#rLeaveMsg'); await waitFor(async () => (await lsRaw(t1, PLEAVE)) === null);
    ok('W11 前提＝窓は開いたまま・印なし', (await has(t1, '#rLeaveGo')) && (await lsRaw(t1, PLEAVE)) === null, await lsRaw(t1, PLEAVE));
    await second(t2); await hid(t2); const n = LOG.length; await t1.click('#rLeaveGo'); await cov('W11', t1, true); await sleep(500);
    ok('W11 退出は出ない・印なし・部屋に居る', writes(n) === 0 && (await lsRaw(t1, PLEAVE)) === null && R.users.has(B), [LOG.slice(n).map((e) => e.fn), await lsRaw(t1, PLEAVE)]);
  });
  // W12 リーグの対局：A で［終える］＝案内・呼び0
  await step('W12', async () => {
    const q = '&league=L1', { t1, t2 } = await start({ league: true, q }); await hid(t1); await t1.click('#rLgEnd'); await t1.waitForSelector('#rLgEndGo');
    await second(t2, q); await hid(t2); const n = LOG.length; await t1.click('#rLgEndGo'); await cov('W12', t1, true); await sleep(500);
    ok('W12 リーグの終了は出ない', writes(n) === 0, LOG.slice(n).map((e) => e.fn));
  });
  // W13 終えた部屋・終えたリーグ・卓の無いリーグの日：後のタブが在っても見るだけなら案内なし・頁は描けたまま
  await step('W13', async () => {
    for (const [nm, o, q] of [['終えた部屋', {}, ''], ['終えたリーグ', { league: true, end: true }, '&league=L1'], ['卓の無いリーグの日', { league: true, noSeat: true }, '&league=L1']]) {
      const { t1, t2 } = await start({ ...o, noOpen: true }); R.closed = nm === '終えた部屋'; R.lgEnd = !!o.end;
      await openRoom(t1, q); await hid(t1); await second(t2, q); await hid(t2); const n = LOG.length; await look(t1);
      ok('W13 ' + nm + ' 案内なし・書き0', !(await has(t1, '#ownCover')) && (await has(t1, '#vRoom .r-top')) && writes(n) === 0, LOG.slice(n).map((e) => e.fn));
      await ctx.close(); ctx = null;
    }
  });
  // W14 A が［共有］→ 後のタブ → A が［対局に戻る］＝案内なし・部屋は後のタブの物のまま（A の開き直しでは取り返さない）
  await step('W14', async () => {
    const { t1, t2 } = await start(); await hid(t1); await t1.waitForSelector('#rShareTop'); await t1.click('#rShareTop'); await t1.waitForSelector('#vMade:not([hidden])');
    await second(t2); await hid(t2); const own = await lsRaw(t2, TABK); await look(t1); ok('W14 共有の頁に案内なし', !(await has(t1, '#ownCover')));
    await t1.click('#btnToRoom'); await t1.waitForSelector('#vRoom .r-top'); await sleep(700);
    ok('W14 戻っても案内なし・持ち主は後のタブ', !!own && !(await has(t1, '#ownCover')) && (await lsRaw(t1, TABK)) === own, [own, await lsRaw(t1, TABK)]);
    const n = LOG.length; await t1.click(PM('m1')); await cov('W14', t1, true); ok('W14 書き0', writes(n) === 0 && chip('m1') === 0);
    await t2.click(PM('m2')); ok('W14 後のタブは書ける', await waitFor(() => chip('m2') === 1), R.rows);
  });
  // W15 ［戻る］で前の頁がそのまま出た時：打ちかけなし＝読み直して続く／打ちかけあり＝案内に数字／1つのタブ＝何もしない
  await step('W15', async () => {
    const { t1, t2 } = await start(); await hid(t1); await second(t2); await hid(t2); const own = await lsRaw(t1, TABK);
    await Promise.all([t1.waitForNavigation(), shown(t1)]); await t1.waitForSelector('#vRoom .r-top'); await sleep(700);
    ok('W15 読み直して A が持つ', !(await has(t1, '#ownCover')) && (await lsRaw(t1, TABK)) !== own, own);
    await t1.click(PM('m1')); ok('W15 書ける', await waitFor(() => chip('m1') === 1), R.rows);
    await t1.evaluate(() => { window.__same = 1; }); await shown(t1); await sleep(700); ok('W15 渡していない頁は読み直さない', (await t1.evaluate(() => window.__same)) === 1 && !(await has(t1, '#ownCover')));
    await hid(t1); await typeNew(t1, NEW4); await second(t2); await hid(t2); await shown(t1); await cov('W15 打ちかけ', t1, false);
    const d = (await txt(t1, '#ownDrafts')) || ''; ok('W15 数字が4つとも出る', NEW4.every((v) => d.replace(/,/g, '').includes(String(v))), d);
  });
  // W16 番号を端末に置けない＝今まで通り（案内なし・書ける）
  await step('W16', async () => {
    const { t1 } = await start({ noOpen: true, ls: { [TABK]: '999999.bbbbbbbb-1' } });
    await t1.addInitScript(() => { const f = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === 'mj-tab-seq') throw new Error('QuotaExceededError'); return f.call(this, k, v); }; });
    await openRoom(t1); await t1.click(PM('m1')); ok('W16 書ける・案内なし', (await waitFor(() => chip('m1') === 1)) && !(await has(t1, '#ownCover')), R.rows);
  });
  // W17 卓の無い部屋：A で［＋名前］＝案内・呼び0
  await step('W17', async () => {
    for (const solo of [false, true]) {
      const { t1, t2 } = await start({ noSeat: true, solo }); await hid(t1); await second(t2); await hid(t2);
      const n = LOG.length; await t1.click('#vRoom [data-seats]'); await cov('W17 ' + solo, t1, true); ok('W17 書き0 ' + solo, writes(n) === 0);
      if (!solo) { await ctx.close(); ctx = null; }
    }
  });
  return { pass, fail, bad };
}

const GC = 'js/gamen-core.mjs', GR = 'js/gamen-room.mjs', GT = 'js/gamen-taikyoku.mjs';
/* 壊し：[名, 段, [[file, from, to], …]]（項目＝定めの Done means 1〜6） */
const GL = 'js/gamen-league.mjs', GS = 'js/gamen-senseki.mjs', GN = 'js/gamen-namae.mjs', GH = 'js/gamen-home.mjs';
const B1N = (h) => h + '\n  const uid = me.id;\n', B1H = (h) => B1N(h) + '  if (otherHere(uid)) return; // UNSENT-OWNER-B1：別の人がログインしている間は、印も釦も動かさず案内だけ\n';
const MUT = [
  ['1 券の人が違っても倉庫へ出す', ['O1', 'O18'], [[GC, 'if (sub && sub !== as) return Promise.resolve(', 'if (false) return Promise.resolve(']]],
  ['1 目印の頭を外さずに出す', ['O1'], [[GC, '  h.delete(OWNER_H); // 倉庫へは出さない', '  // 倉庫へは出さない']]],
  ['2 別の人の返しで鍵を引き直す', ['O18'], [[GC, 'if (!loginErr(r) || isOther(r)) return r;', 'if (!loginErr(r)) return r;']]],
  ['2 別の人の返しをそのまま返す（ログイン切れになる）', ['O5', 'O18'], [[GC, '  coverOn(as);\n  return NET_RES(); // 倉庫へは出ていない', '  return r; // 倉庫へは出ていない']]],
  ['2 案内の間も送る', ['O6'], [[GC, '  if (as && covered(as)) return NET_RES();\n', ''], [GC, '  if (covered(as)) return true;\n', '']]],
  ['3 送りの前に端末の人を見ない（送った印が付く）', ['O2'], [[GR, 'if (offline() || otherHere(uid)) return; //', 'if (offline()) return; //']]],
  ['3 退出の印の前に端末の人を見ない', ['O12'], [[GR, "if (offline() || otherHere(uid)) return say('電波が", "if (offline()) return say('電波が"]]],
  ['3 終えるの印の前に端末の人を見ない', ['O13'], [[GR, '    if (otherHere(uid)) { closeUi.open = true;', '    if (false) { closeUi.open = true;']]],
  ['4 案内の下を押せるまま（inert なし）', ['O5'], [[GC, '  for (const n of under) n.inert = true;\n', '']]],
  ['4 外した後も下が押せない（inert を戻さない）', ['O5'], [[GC, '  for (const n of c.inert) n.inert = false;\n', '']]],
  ['4 ［戻る］がログインの窓を閉じない', ['O5'], [[GC, 'm.onclick = () => { loginNext = null; if (loginUi) loginUi.hide(); modoruOff(); };', 'm.onclick = () => { loginNext = null; modoruOff(); };']]],
  ['4 ［戻る］の後 釦が押せないまま', ['O5'], [[GC, "classList.remove('own-login'); } wait(false); };", "classList.remove('own-login'); } };"]]],
  ['4 部屋の案内の持ち主を見ない（古い頁の遅い返しで A の頁に案内）', ['O15m'], [[GC, 'if (cover || !ownerHost || ownerHost.as !== as || typeof', 'if (cover || !ownerHost || typeof']]],
  ['4 A がログインしても案内を外さない', ['O15'], [[GC, 'export function ownerPage(host) { coverOff(); ownerHost', 'export function ownerPage(host) { ownerHost']]],
  ['4 案内が狭い幅で見切れる', ['O19'], [['css/gamen.css', '.own-card { width: 100%;', '.own-card { min-width: 340px;']]],
  ['5 部屋の読みに持ち主を渡さない', ['O5'], [[GR, 'readLeague(rid, LG, lgDone ? sn : null, uid) : readRoom(rid, roomArgs(sn), uid)', 'readLeague(rid, LG, lgDone ? sn : null, uid) : readRoom(rid, roomArgs(sn))']]],
  ['5 リーグの読みに持ち主を渡さない', ['O18L'], [[GR, 'readLeague(rid, LG, lgDone ? sn : null, uid) : readRoom(rid, roomArgs(sn), uid)', 'readLeague(rid, LG, lgDone ? sn : null) : readRoom(rid, roomArgs(sn), uid)']]],
  ['5 ルールの読み（部屋を組む前）に持ち主を渡さない', ['O17'], [[GT, 'await readRoom(roomId, null, me.id)', 'await readRoom(roomId, null)']]],
  ['5 変更履歴の読みに持ち主を渡さない', ['O18'], [[GR, "p_what: 'history', p_args: args }, uid)", "p_what: 'history', p_args: args })"]]],
  ['5 候補の読みに持ち主を渡さない', ['O18L'], [[GR, "rpc('mj_my_people', {}, uid)", "rpc('mj_my_people', {})"]]],
  ['6 戻った時に止まり（ログイン切れ）を外さない', ['O14'], [[GR, "back: () => { if (dead) return; if (stopped === 'login') { stopped = null; loginErr = null; }", 'back: () => { if (dead) return;']]],
  ['6 戻った時に送りも読みも始めない', ['O1'], [[GR, 'retryN = 0; rerender(); tabSee(); kick(); sync(); } });', 'retryN = 0; rerender(); tabSee(); } });']]],
  ['6 6日を越えても読み直さない', ['O16'], [[GC, 'if (old) { location.reload(); return; }', '']]],
  ['6 戻るたびに読み直す（打ちかけが消える）', ['O16b'], [[GC, 'old = Date.now() - me.at > OWNER_MAX_MS;', 'old = true;']]],
  ['6 部屋を組む前の案内に続きが無い', ['O17'], [[GT, '  ownerPage({ as: me.id, relogin, back: () => once() });', '  ownerPage({ as: me.id, relogin, back: () => {} });'], [GT, '}, 10000);\n  once();', '}, 60000);\n  once();']]],
  ['B1 作るの頭で見ない', ['P1'], [[GT, B1H('async function doCreate() {'), B1N('async function doCreate() {')]]],
  ['B1 ルールの読みに持ち主を渡さない', ['P2'], [[GT, "rpc('mj_my_rules', {}, uid)", "rpc('mj_my_rules', {})"]]],
  ['B1 断られた読みから既定のルールを組む', ['P2'], [[GT, '  if (otherHere(uid)) { rulesCtl = null; return; }', '']]],
  ['B1 戻った時にルールを読み直さない', ['P2'], [[GT, '&& !rulesCtl) goRules(makeKind);', '&& !rulesCtl) {}']]],
  ['B1 対局の頁に案内の持ち主を置かない', ['P1'], [[GT, '  pageHost(); // 前の人の案内はここで外れる\n', '']]],
  ['B1 入るの頭で見ない・持ち主も渡さない', ['P3'], [[GT, B1H('async function doJoin() {'), 'async function doJoin() {\n  const uid = null;\n']]],
  ['B1 招待で入る呼びに持ち主を渡さない', ['P4'], [[GT, "{ p_way: 'invite', p_room_no: null, p_key: token, p_pass: null, p_name: null }, me.id)", "{ p_way: 'invite', p_room_no: null, p_key: token, p_pass: null, p_name: null })"]]],
  ['B1 近くへ出すが返しを返さない（呼び元が落ちる）', ['P5b'], [[GT, "async function nearPut(rid, pos, uid = me.id) {\n  if (otherHere(uid)) return nearFail({ ok: false, err: 'net' });", 'async function nearPut(rid, pos, uid = me.id) {\n  if (otherHere(uid)) return;']]],
  ['B1 リーグに戻ると必ず一覧を作り直す（打った名前が消える）', ['P6'], [[GL, '!(ldel && rooms.has(ldel.rid))) { loadAll(); return; }', 'true) { loadAll(); return; }'], [GL, 'if (![...rooms.values()].some((x) => x.redit) && ', 'if (']]],
  ['B1 リーグに戻ると作る頁も閉じる', ['P9'], [[GL, "async function pageBack() {\n  if (!$('vForm').hidden) return;\n", 'async function pageBack() {\n']]],
  ['B1 リーグの保存の頭で見ない', ['P10'], [[GL, B1H('async function submit() {'), B1N('async function submit() {')]]],
  ['B1 リーグ消すの持ち主なし', ['P7'], [[GL, B1H('async function sendDel() {'), 'async function sendDel() {\n  const uid = null;\n']]],
  ['B1 部屋ができた後 釦が押せないまま', ['P9b'], [[GL, '    renderFormMsg(); // 続きが案内で止まっても釦は押せる形に戻す\n', '']]],
  ['B1 一覧の読みに持ち主を渡さない', ['P11'], [[GL, 'p_limit: 50 }, me.id)', 'p_limit: 50 })']]],
  // B2：押した時の見（otherHere）と呼びの持ち主（me.id）は別々に赤にする＝見を外すと打った物が消える（Q1・Q3）・持ち主を外すと走っている間の替わりで漏れる（Q7）
  ['B2 組の読みに持ち主を渡さない', ['Q7n'], [[GS, "rpc('mj_my_names', {}, me.id);\n  if (seq !== readSeq) return;", "rpc('mj_my_names', {});\n  if (seq !== readSeq) return;"]]],
  ['B2 戦績の読みに持ち主を渡さない', ['Q7s'], [[GS, '...(at ? { at } : {}) } }, me.id);', '...(at ? { at } : {}) } });']]],
  ['B2 まとめるの書きに持ち主を渡さない', ['Q7g'], [[GS, 'p_op: op }, me.id)', 'p_op: op })']]],
  ['B2 書いた後の読み直しに持ち主を渡さない', ['Q7r'], [[GS, "rpc('mj_my_names', {}, me.id);\n  if (seq !== readSeq) return null;", "rpc('mj_my_names', {});\n  if (seq !== readSeq) return null;"]]],
  ['B2 自分の名の書きに持ち主を渡さない', ['Q7m'], [[GS, "rpc('mj_my_name', { p_name: nm }, me.id)", "rpc('mj_my_name', { p_name: nm })"]]],
  ['B2 書く頭で見ない（選びが消える）', ['Q1'], [[GS, '  if (otherHere(me.id)) return; // UNSENT-OWNER-B2：別の人でログイン中＝送らず案内', '  // 送らず案内']]],
  ['B2 自分の名の頭で見ない（誤りの字が出る）', ['Q3'], [[GS, '      if (otherHere(me.id)) return; // UNSENT-OWNER-B2\n', '']]],
  ['B2 別の人でも同じ頁で続ける（人の比べなし）', ['Q4'], [[GS, "  if (me && me.id !== user.id) { location.replace(RK ? '/senseki.html?rireki=1' : '/senseki.html'); return; }\n", '']]],
  ['B2 入り直しで先に me を替える', ['Q4r'], [[GS, 'if (me && u.id === me.id) next(); else start(u); });', 'const same = me && u.id === me.id; me = u; if (same) next(); else start(u); });']]],
  ['B2 別の人で読み直すだけ（sk が残る）', ['Q4s'], [[GS, "location.replace(RK ? '/senseki.html?rireki=1' : '/senseki.html'); return;", 'location.reload(); return;']]],
  ['B2 別の人で読み直すだけ（月が残る）', ['Q4r'], [[GS, "location.replace(RK ? '/senseki.html?rireki=1' : '/senseki.html'); return;", 'location.reload(); return;']]],
  ['B2 戦績に案内の持ち主を置かない', ['Q2'], [[GS, '  ownerPage({ as: me.id, relogin, txt: OWNER_TXT, back: () => loadAll() });\n', '']]],
  ['B2 戻った時に戦績を読み直さない', ['Q7n'], [[GS, 'txt: OWNER_TXT, back: () => loadAll() });', 'txt: OWNER_TXT, back: () => {} });']]],
  ['B2 名前の画面で見ない', ['Q5'], [[GN, "      if (otherHere(user.id)) { if (inRoomUrl()) location.replace('/'); else location.reload(); return; }\n", '']]],
  ['B2 名前の書きに持ち主を渡さない', ['Q5b'], [[GN, '{ p_name: c.name }, user.id)', '{ p_name: c.name })']]],
  ['B2 名前の読みに持ち主を渡さない', ['Q5c'], [[GN, '{ p_name: null }, user.id)', '{ p_name: null })']]],
  ['B2 部屋の URL でも読み直す（token）', ['Q6t'], [[GN, "if (inRoomUrl()) location.replace('/'); else location.reload();", 'location.reload();']]],
  ['B2 部屋の URL でも読み直す（招待）', ['Q6i'], [[GN, "if (inRoomUrl()) location.replace('/'); else location.reload();", 'location.reload();']]],
  // B3：押した時の門（H1〜H8）と呼びの持ち主（H11）は別々に赤にする＝門を外しても呼びは出ないが B の印が書かれる・持ち主を外すと押した直後の替わりで漏れる
  ['B3 人が替わっても頁を読み直さない', ['H9'], [[GH, 'if (u && pageUid && u.id !== pageUid) { location.reload(); return; }', '']]],
  ['B3 押した時の門なし', ['H1'], [[GH, '  if (!el || !curUid || !el.closest(', '  if (el || !curUid || !el.closest(']]],
  ['B3 断った後に読み直さない', ['H1w'], [[GH, '字が出ないだけ */ }\n  location.reload();\n}, true);', '字が出ないだけ */ }\n}, true);']]],
  ['B3 門がリンクを見ない', ['H3'], [[GH, "closest('a[href], button')", "closest('button')"]]],
  ['B3 門が続きの部屋を見ない', ['H2'], [[GH, "'#tsuzuki, #hLgOut, #hNear, #acct'", "'#hLgOut, #hNear, #acct'"]]],
  ['B3 門がリーグの帯を見ない', ['H5'], [[GH, "'#tsuzuki, #hLgOut, #hNear, #acct'", "'#tsuzuki, #hNear, #acct'"]]],
  ['B3 門が近くを見ない', ['H7'], [[GH, "'#tsuzuki, #hLgOut, #hNear, #acct'", "'#tsuzuki, #hLgOut, #acct'"]]],
  ['B3 門がログアウトを見ない', ['H6'], [[GH, "'#tsuzuki, #hLgOut, #hNear, #acct'", "'#tsuzuki, #hLgOut, #hNear'"]]],
  ['B3 同じ人の押しも断る', ['H13'], [[GH, "#acct') || !otherHere(curUid)) return;", "#acct')) return;"]]],
  ['B3 断った印を置かない', ['H8'], [[GH, 'sessionStorage.setItem(OWN_MSG, curUid);', '']]],
  ['B3 断った印を消さない', ['H1'], [[GH, ' sessionStorage.removeItem(OWN_MSG);', '']]],
  ['B3 同じ人にも字を出す', ['H12'], [[GH, 'if (!was || !uid || was === uid) return;', 'if (!was || !uid) return;']]],
  ['B3 2度押しの2つ目で字が消える', ['H1'], [[GH, 'if (performance.now() - t0 < 400) return; ', '']]],
  ['B3 消すの書きに持ち主を渡さない', ['H11d'], [[GH, "[{ op: 'room_delete' }] }, uid)", "[{ op: 'room_delete' }] })"]]],
  ['B3 出るの書きに持ち主を渡さない', ['H11l'], [[GH, "[{ op: 'room_leave' }] }, uid)", "[{ op: 'room_leave' }] })"]]],
  ['B3 一覧の読みに持ち主を渡さない', ['H11r'], [[GH, '{ p_open: true }) }, uid)', '{ p_open: true }) })']]],
  ['B3 近くの読みに持ち主を渡さない', ['H11n'], [[GH, 'p_lng: pos.lng }, uid)', 'p_lng: pos.lng })']]],
];
/* --tab2 の壊し（UNSENT-2TAB） */
const MUT2 = [
  ['W 後のタブが取らない', ['W2'], [['lib/tab-room.mjs', 'return p.n < me.n || (p.n === me.n && p.u < me.u);', 'return false;']]],
  ['W 続けるの印を見ない', ['W10'], [['lib/tab-room.mjs', 'if (!p || force) return true;', 'if (!p) return true;']]],
  ['W ± を止めない', ['W2'], [[GR, "  function plusMinus(mid, kind, add) {\n    if (tabStop()) return { ok: false, err: 'tab' };\n", '  function plusMinus(mid, kind, add) {\n']]],
  ['W commit を止めない', ['W5'], [[GR, "  function commit(ops) {\n    if (tabStop()) return { ok: false, err: 'tab' };\n", '  function commit(ops) {\n']]],
  ['W 今の操作を言わない', ['W2'], [[GC, '今の操作はしていません。', '']]],
  ['W 押していないのに言う', ['W6'], [[GR, 'if (parked || outbox.length) tabCover(uid, parked);', 'if (parked || outbox.length) tabCover(uid, true);']]],
  ['W 見ただけで案内', ['W2'], [[GR, 'if (parked || outbox.length) tabCover(uid, parked);', 'tabCover(uid, parked);'], [GR, "if (ev.type !== 'storage' || ev.key === TABK) tabSee();", 'tabSee();']]],
  ['W 見るだけが取る', ['W7'], [[GR, '  if (!VIEW && PAGE) {', '  if (PAGE) {']]],
  ['W 打ちかけを出さない', ['W5'], [[GR, 'tab: () => grabDrafts(true)', 'tab: () => []']]],
  ['W 預かりの押しを黙って捨てる', ['W8'], [[GR, 'const parked = !!pendingRule || ', 'const parked = ']]],
  ['W 点を入れるを黙る', ['W9'], [[GR, 'if (tabStop()) return; if (!writeBlocked()) needTable(() => startEntry(null));', 'if (gave()) return; if (!writeBlocked()) needTable(() => startEntry(null));']]],
  ['W 出るの前に見ない', ['W11'], [[GC, 'if (tabGave(as)) { tabCover(as, true); return true; }', '']]],
  ['W 前の頁の書きを通す', ['W12'], [[GC, 'if (as && !READS.has(fn) && tabGave(as)) {', 'if (false) {']]],
  ['W 開き直しで取り返す', ['W14'], [['lib/tab-room.mjs', 'return p.n < me.n || (p.n === me.n && p.u < me.u);', 'return true;']]],
  ['W そのまま出た頁を見ない', ['W15'], [[GR, " window.addEventListener('pageshow', onShow);", '']]],
  ['W 置けない時も番号を持つ', ['W16'], [[GR, "PAGE = n + '.' + uuid(); } catch { PAGE = null; }", "PAGE = n + '.' + uuid(); } catch { PAGE = '1.aaaaaaaa-1'; }"]]],
  ['W ＋名前を黙る', ['W17'], [[GR, "b.onclick = () => { if (tabStop()) return; if (!shut()) needTable(() => { picking = pickOf({ seats: preSeats()", "b.onclick = () => { if (gave()) return; if (!shut()) needTable(() => { picking = pickOf({ seats: preSeats()"]]],
];
(async () => {
  const st = await import(pathToFileURL(path.join(ROOT, 'lib/room-state.mjs')).href);
  LIB = { emptyState: st.emptyState, applyOps: st.applyOps };
  const RL = await import(pathToFileURL(path.join(ROOT, 'lib/rules.mjs')).href);
  RULES = RL.defaultRules(4); buildStats(RL);
  RULES = { ...RULES, chip_pt10: 20 };
  await new Promise((s) => srv.listen(0, '127.0.0.1', s)); PORT = srv.address().port;
  const br = await (CR ? pw.chromium : pw.webkit).launch();
  if (!SELF) {
    const r = await run(br, null);
    console.log(r.bad.map((b) => '✗ ' + b).join('\n'));
    console.log(`owner-e2e ${CR ? 'Chromium' : 'WebKit'}: ${r.pass} passed, ${r.fail} failed`);
    await br.close(); srv.close(); process.exit(r.fail ? 1 : 0);
  }
  const ALLM = TAB2 ? MUT2 : MUT, L = process.env.MUT ? ALLM.filter((m) => m[0].includes(process.env.MUT)) : ALLM;
  let red = 0;
  for (const [nm, segs, at] of L) {
    mutate = { at }; const r = await run(br, segs);
    if (r.fail) red++;
    console.log((r.fail ? '✓ 赤 ' : '✗ 緑のまま ') + nm + '（' + segs.join(',') + '）' + (r.bad[0] ? '  例: ' + r.bad[0].slice(0, 200) : ''));
  }
  console.log(`owner-e2e self: ${red}/${L.length} 赤`);
  await br.close(); srv.close(); process.exit(red === L.length && L.length ? 0 : 1);
})();
