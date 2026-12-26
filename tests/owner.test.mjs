/* owner.test.mjs — UNSENT-OWNER-A（mahjong_unsent_owner_sadame v9.1）の軽い期待値
 * 別のタブで別の人がログインした時、前の人の部屋の呼びを倉庫へ出さない＝js/gamen-core.mjs の包み ownerFetch・rpcRaw／rpc・otherHere。
 * それと、部屋の js（gamen-room／gamen-taikyoku）の rpc・rpcRaw・readRoom・readLeague の全部の呼びが持ち主（uid・me.id）を渡しているかを字で数える。
 * 画面（案内・戻り・2つのタブ）は tests/e2e/gamen_owner-e2e.cjs。
 * 使い方: node tests/owner.test.mjs  /  node tests/owner.test.mjs --self-test（わざと壊して赤になるか）
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CORE = path.join(ROOT, 'js', 'gamen-core.mjs');
const J = JSON.stringify;
const rd = (f) => fs.readFileSync(path.join(ROOT, 'js', f), 'utf8').replace(/\r\n/g, '\n');
const A = '0000000a-0000-4000-8000-00000000000a', B = '0000000b-0000-4000-8000-00000000000b';
const u64 = (s) => Buffer.from(s, 'utf8').toString('base64url');
/* 本物の形の券（header.payload.sig）。名は日本語（base64url に - や _ が出る字）＝sub だけ読めればよい */
const jwt = (sub) => 'Bearer ' + u64(J({ alg: 'HS256', typ: 'JWT' })) + '.' + u64(J({ sub, role: 'authenticated', name: '山田？？＞＞～～' })) + '.c2ln';

/* ── 偽の世界 ── */
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true, writable: true });
globalThis.SUPA = { url: 'http://fake.invalid', key: 'sb_publishable_k' };
let W = null;
/* 案内を出すのに要る分だけの document（字と釦の動きは e2e） */
class El { constructor(t) { this.tag = t; this.kids = []; this.inert = false; this.q = {}; } setAttribute() {} matches() { return false; } remove() { const i = W.body.kids.indexOf(this); if (i >= 0) W.body.kids.splice(i, 1); } querySelector(s) { return (this.q[s] = this.q[s] || new El(s)); } appendChild(x) { this.kids.push(x); } get children() { return this.kids; } }
globalThis.document = { createElement: (t) => new El(t), get body() { return W.body; }, activeElement: null };
const covers = () => W.body.kids.filter((x) => x.id === 'ownCover').length;
/* 偽の supabase：本物と同じく rpc() は setHeader を持つ「待てば走る物」で、渡された global.fetch を通す。W.tok＝今の端末の券・W.plan＝倉庫の返し */
function builder(gf, fn, args) {
  const h = { 'content-type': 'application/json', apikey: 'sb_publishable_k', authorization: W.tok };
  const b = { setHeader(k, v) { h[k] = v; return b; }, then(ok, ng) {
    return Promise.resolve().then(() => gf('http://fake.invalid/rest/v1/rpc/' + fn, { method: 'POST', headers: h, body: J(args) }))
      .then(async (r) => { const d = await r.json(); return r.ok ? { data: d, error: null, status: r.status } : { data: null, error: d, status: r.status }; }).then(ok, ng); } };
  if (W.noSet) delete b.setHeader;
  return b;
}
globalThis.supabase = { createClient: (_u, _k, o) => ({
  auth: { getSession: async () => ({ data: { session: null } }), onAuthStateChange() {},
    refreshSession: async () => { W.refresh++; const id = W.refreshTo; store.set('mj-auth', J({ access_token: 'x', refresh_token: 'r', user: { id } })); W.tok = jwt(id); return { data: { session: { user: { id } }, user: { id } }, error: null }; } },
  rpc: (fn, args) => builder((o && o.global && o.global.fetch) || globalThis.fetch, fn, args),
}) };
const login = (id) => { store.set('mj-auth', J({ access_token: 'x', refresh_token: 'r', user: { id } })); W.tok = jwt(id); };
const fresh = (over = {}) => {
  store.clear(); navigator.onLine = true;
  W = { sent: [], plan: [], refresh: 0, refreshTo: B, tok: null, noSet: false, body: new El('body'), ...over };
  W.body.kids.push(new El('main')); login(B);
  globalThis.fetch = async (input, init) => { // 網へ本当に出た呼び（ここに来た物だけが倉庫に届く）
    const h = {}; new Headers((init && init.headers) || {}).forEach((v, k) => { h[k] = v; });
    W.sent.push({ url: String(input), method: init && init.method, body: init && init.body, h, init });
    const p = W.plan.shift(); return p ? p() : new Response(J({ ok: true, n: 7 }), { status: 200 });
  };
};
const r401 = () => new Response(J({ code: 'PGRST301', message: 'JWT expired' }), { status: 401 });
let seq = 0;
const load = async (f) => import(pathToFileURL(f).href + '?o=' + (++seq));

/* ── 字で数える：fn( の対の ) までを取り、引数を一番上のカンマで割る ── */
function callsOf(src, name) {
  const out = [], re = new RegExp('(?<![\\w.$])' + name + '\\(', 'g');
  const code = src.split('\n').map((l) => (/^\s*(\/\/|\*|\/\*)/.test(l) ? '' : l.replace(/\s\/\/ .*$/, ''))).join('\n');
  for (let m; (m = re.exec(code));) {
    if (/function\s+$/.test(code.slice(Math.max(0, m.index - 12), m.index))) continue; // 定めの行
    let i = m.index + m[0].length, d = 1, q = null, a = [''];
    for (; i < code.length && d; i++) {
      const c = code[i];
      if (q) { if (c === '\\') { a[a.length - 1] += c + code[++i]; continue; } if (c === q) q = null; a[a.length - 1] += c; continue; }
      if (c === "'" || c === '"' || c === '`') q = c;
      if ('([{'.includes(c)) d++; if (')]}'.includes(c)) { d--; if (!d) break; }
      if (c === ',' && d === 1) { a.push(''); continue; }
      a[a.length - 1] += c;
    }
    out.push({ line: code.slice(0, m.index).split('\n').length, args: a.map((x) => x.trim()) });
  }
  return out;
}

async function run(core, quiet, room = rd('gamen-room.mjs'), taik = rd('gamen-taikyoku.mjs'), sen = rd('gamen-senseki.mjs'), nam = rd('gamen-namae.mjs'), home = rd('gamen-home.mjs')) {
  let p = 0, f = 0;
  const ok = (n, c, info) => { if (c) p++; else { f++; if (!quiet) console.log('  ✗ ' + n + (info !== undefined ? '  ' + J(info) : '')); } };
  const T = async (n, fn) => { try { await fn(); } catch (e) { ok(n + ' 例外', false, String((e && e.stack) || e).slice(0, 300)); } };
  const URLX = 'http://fake.invalid/rest/v1/rpc/mj_write', BODY = '{"p_op_id":"op1","x":"あ"}';
  const F = async (C, auth, as, over = {}) => C.ownerFetch(URLX, { method: 'POST', body: BODY, headers: { ...(auth ? { Authorization: auth } : {}), 'content-type': 'application/json', ...(as ? { 'X-MJ-As': as } : {}) }, keepalive: true, ...over });
  const same = (s) => s.url === URLX && s.method === 'POST' && s.body === BODY && s.init.keepalive === true && s.h['content-type'] === 'application/json';

  await T('F1', async () => { // 券の人が違う＝出さない・{ok:false, err:'mj_session', other:true}
    fresh(); const C = await load(core); const r = await F(C, jwt(A), B), d = await r.json();
    ok('F1 倉庫へ出ない', W.sent.length === 0, W.sent.length); ok('F1 返し', r.status === 200 && J(d) === J({ ok: false, err: 'mj_session', other: true }), d);
  });
  await T('F2', async () => { // 同じ人＝出す・目印だけ外す・中身と method はそのまま
    fresh(); const C = await load(core); const r = await F(C, jwt(B), B), d = await r.json();
    ok('F2 1本・中身と method が同じ', W.sent.length === 1 && same(W.sent[0]) && W.sent[0].h.authorization === jwt(B), W.sent);
    ok('F2 目印は外へ出ない', W.sent.length === 1 && !('x-mj-as' in W.sent[0].h)); ok('F2 倉庫の返しのまま', d.n === 7, d);
  });
  await T('F3', async () => { // sub が無い・読めない・publishable key・券なし＝今まで通り出す（目印は外す）
    for (const [n, au] of [['sub 無し', 'Bearer ' + u64('{}') + '.' + u64(J({ role: 'anon' })) + '.s'], ['payload が JSON でない', 'Bearer a.%%%.c'], ['publishable key', 'Bearer sb_publishable_k'], ['券なし', null]]) {
      fresh(); const C = await load(core); await F(C, au, B);
      ok('F3 ' + n + '＝出す・目印なし・中身そのまま', W.sent.length === 1 && same(W.sent[0]) && !('x-mj-as' in W.sent[0].h) && (W.sent[0].h.authorization || null) === au, W.sent);
    }
  });
  await T('F4', async () => { // 持ち主なし（部屋の外・ログインの呼び）＝素通し（渡した init をそのまま）
    fresh(); const C = await load(core); const init = { method: 'POST', body: BODY, headers: { authorization: jwt(A) } };
    await C.ownerFetch(URLX, init); ok('F4 as 無し＝A の券でもそのまま出す', W.sent.length === 1 && W.sent[0].init === init, W.sent.length);
    await C.ownerFetch(URLX); ok('F4 init 無しでも投げない', W.sent.length === 2);
    await C.ownerFetch(URLX, { method: 'POST', body: BODY, headers: new Headers({ authorization: jwt(B), 'x-mj-as': B }) });
    ok('F4 Headers で渡しても目印を外す', W.sent.length === 3 && !('x-mj-as' in W.sent[2].h) && W.sent[2].h.authorization === jwt(B), W.sent[2]);
  });
  await T('R1', async () => { // 端末が A に替わった後の B の部屋の呼び＝電波（net）・鍵を引き直さない・案内・案内中は出さない
    fresh(); const C = await load(core); C.ownerPage({ as: B, relogin() {}, back() {} }); login(A);
    const r = await C.rpcRaw('mj_write', { p_op_id: 'x' }, B);
    ok('R1 rpcRaw＝電波の形（data なし・error・status なし）', r.data === null && !!r.error && r.status === undefined && !/jwt|401/i.test(r.error.message), r);
    ok('R1 倉庫へ0・引き直し0・案内1', W.sent.length === 0 && W.refresh === 0 && covers() === 1, [W.sent.length, W.refresh, covers()]);
    login(B); // 端末が B に戻っても、案内を押すまでは出さない
    const r2 = await C.rpc('mj_read', {}, B); ok('R1 案内中は出さない（rpc＝net）', r2.err === 'net' && r2.ok === false && W.sent.length === 0, [r2, W.sent.length]);
    const r3 = await C.rpc('mj_my_name', {}); ok('R1 持ち主なしの呼びは案内中も今まで通り', r3.ok === true && W.sent.length === 1, r3);
    C.ownerPage(null); ok('R1 頁が替わる＝案内が外れ、下の頁も押せる', covers() === 0 && W.body.kids.every((x) => !x.inert));
    const r4 = await C.rpc('mj_read', {}, B); ok('R1 外れた後は出る', r4.ok === true && W.sent.length === 2, r4);
  });
  await T('R2', async () => { // 1回目は B の券で 401 → 引き直しの間に端末が A ＝やり直しも出さず net（mj_session にしない）
    fresh({ plan: [r401], refreshTo: A }); const C = await load(core); C.ownerPage({ as: B, relogin() {}, back() {} });
    const r = await C.rpc('mj_write', { p_op_id: 'x' }, B);
    ok('R2 net', r.ok === false && r.err === 'net', r); ok('R2 出たのは B の券の1本だけ・引き直し1回・案内', W.sent.length === 1 && W.sent[0].h.authorization === jwt(B) && W.refresh === 1 && covers() === 1, [W.sent.map((s) => s.h.authorization === jwt(B)), W.refresh, covers()]);
  });
  await T('R3', async () => { // 同じ人の 401 → 引き直して1回やり直す（今まで通り）・持ち主なしは A でも出る
    fresh({ plan: [r401] }); const C = await load(core); C.ownerPage({ as: B, relogin() {}, back() {} });
    const r = await C.rpc('mj_write', {}, B); ok('R3 ok・2本・案内なし', r.ok === true && W.sent.length === 2 && W.refresh === 1 && covers() === 0, [r, W.sent.length]);
    login(A); const r2 = await C.rpc('mj_my_rooms', {}); ok('R3 as 無し＝出る', r2.ok === true && W.sent.length === 3, r2);
  });
  await T('R4', async () => { // setHeader の無い偽の倉庫（画面の試験の差し替え）でも動く＝今まで通り出る
    fresh({ noSet: true }); const C = await load(core); const r = await C.rpc('mj_read', {}, B); ok('R4 ok', r.ok === true && W.sent.length === 1, r);
  });
  await T('O1', async () => { // otherHere：端末の人が違う＝true＋案内／同じ・だれも居ない・匿名＝false／違う頁の持ち主では案内を出さない
    fresh(); let C = await load(core); C.ownerPage({ as: B, relogin() {}, back() {} });
    ok('O1 同じ人＝false・案内なし', C.otherHere(B) === false && covers() === 0);
    store.delete('mj-auth'); ok('O1 だれも居ない＝false（今まで通り）', C.otherHere(B) === false && covers() === 0);
    store.set('mj-auth', '{'); ok('O1 読めない控え＝false', C.otherHere(B) === false && covers() === 0);
    store.set('mj-auth', J({ refresh_token: 'r', user: { id: A, is_anonymous: true } })); ok('O1 匿名＝false', C.otherHere(B) === false && covers() === 0);
    login(A); ok('O1 違う人＝true・案内1', C.otherHere(B) === true && covers() === 1 && W.sent.length === 0, covers());
    ok('O1 2回呼んでも案内は1枚', C.otherHere(B) === true && covers() === 1);
    login(B); ok('O1 案内中は端末が戻っても true', C.otherHere(B) === true);
    fresh(); C = await load(core); login(A); C.ownerPage({ as: A, relogin() {}, back() {} });
    ok('O1 今の頁が A＝古い B の呼びでは案内を出さない', C.otherHere(B) === true && covers() === 0, covers());
    const r = await C.rpc('mj_read', {}, B); ok('O1 古い B の呼びは出ず net・A の頁に案内なし', r.err === 'net' && covers() === 0 && W.sent.length === 0, r);
    const r2 = await C.rpc('mj_read', {}, A); ok('O1 A の頁の呼びは出る', r2.ok === true && W.sent.length === 1, r2);
  });
  /* 字：部屋の js の全部の呼びが持ち主を渡す（期待の数は 2026-12-27 に数えて手で書いた＝呼びが増減したら中を見てここを直す） */
  const at = { rpc: 2, rpcRaw: 2, readRoom: 2, readLeague: 3 };
  const chk = (src, nm, owner, want) => {
    const n = {};
    for (const [fn, i] of Object.entries(at)) {
      const cs = callsOf(src, fn); n[fn] = cs.length;
      for (const c of cs) ok('N ' + nm + ':' + c.line + ' ' + fn + ' が持ち主を渡す', owner(c, fn)(c.args[i]), c.args);
    }
    ok('N ' + nm + ' の呼びの数', J(n) === J(want), n);
  };
  chk(room, 'gamen-room', (c, fn) => (x) => x === 'uid' || (fn === 'rpcRaw' && x === 'as' && /^'mj_read'$/.test(c.args[0]) && c.line < 135), ROOM_N);
  // 対局の頁：部屋を開いた後の読み（readRules）だけが持ち主を渡す。rpc は下の B1
  { const n = {}; for (const [fn, i] of Object.entries({ readRoom: 2, readLeague: 3 })) { const cs = callsOf(taik, fn); n[fn] = cs.length; for (const c of cs) ok('N gamen-taikyoku:' + c.line + ' ' + fn + ' が me.id を渡す', c.args[i] === 'me.id', c.args); } ok('N gamen-taikyoku の数', J(n) === J({ readRoom: 1, readLeague: 1 }), n); }
  // UNSENT-OWNER-B1：対局の頁とリーグの頁の倉庫の呼びは全部、持ち主（uid か me.id）を渡す・案内の持ち主を置く
  const league = rd('gamen-league.mjs');
  for (const [nm, src, want] of [['gamen-taikyoku', taik, 9], ['gamen-league', league, 9]]) {
    const cs = callsOf(src, 'rpc');
    ok('B1 ' + nm + ' の rpc の数 ' + want, cs.length === want, cs.length);
    for (const c of cs) ok('B1 ' + nm + ':' + c.line + ' rpc が持ち主を渡す', c.args[2] === 'uid' || c.args[2] === 'me.id', c.args);
    ok('B1 ' + nm + ' は sb().rpc を直に呼ばない', !/sb\(\)\.rpc\(/.test(src));
  }
  ok('B1 部屋から同じ頁へ戻る所で案内の持ち主を置き直す', /leaveRoom\(\);[^\n]*\n  pageHost\(\);/.test(taik));
  // UNSENT-OWNER-B2：戦績は5本とも me.id・名前の画面は io.rpc の2本とも user.id（callsOf は「.」の付く呼びを拾わない＝io.rpc は別に数える）
  for (const [nm, src, own, want] of [['gamen-senseki', sen, 'me.id', 5], ['gamen-namae', nam.replace(/\bio\.rpc\(/g, 'rpc('), 'user.id', 2]]) {
    const cs = callsOf(src, 'rpc');
    ok('B2 ' + nm + ' の rpc の数 ' + want, cs.length === want, cs.length);
    for (const c of cs) ok('B2 ' + nm + ':' + c.line + ' rpc が持ち主（' + own + '）を渡す', c.args[2] === own, c.args);
    ok('B2 ' + nm + ' は sb().rpc・rpcRaw を直に呼ばない', !/sb\(\)\.rpc\(|\brpcRaw\(/.test(src));
  }
  { // 書く印（sending・busy）を置く前に見る：戦績の2か所と名前の画面
    const pre = (src, a, b, w) => { const i = src.indexOf(a), k = src.indexOf(b, i); return i >= 0 && k > i && src.slice(i, k).includes(w); };
    ok('B2 書く印は2か所だけ', sen.split('sending = true').length === 3, sen.split('sending = true').length - 1);
    ok('B2 まとめる・組の名の印の前に otherHere', pre(sen, 'async function send(op, done)', 'sending = true', 'if (otherHere(me.id)) return;'));
    ok('B2 自分の名の印の前に otherHere', pre(sen, 'if (!x.group_id && x.key === ME_KEY) {', 'sending = true', 'if (otherHere(me.id)) return;'));
    ok('B2 名前の画面の印の前に otherHere', pre(nam, 'const go = async () => {', 'busy = true', 'if (otherHere(user.id)) {'));
    ok('B2 me を替えるのは1か所（人の比べの後）', (sen.match(/(?<!let )\bme = /g) || []).length === 1 && pre(sen, 'function start(user) {', '  me = user;', 'if (me && me.id !== user.id) {'));
  }
  // UNSENT-OWNER-B3：ホームの rpc は4本（消す・出る・一覧・近く）とも uid・一覧の2つの読みは描く人（u.id）・押しの門と頁の読み直し
  { const cs = callsOf(home, 'rpc'), ra = callsOf(home, 'readAll');
    ok('B3 ホームの rpc は4本', J(cs.map((c) => c.args[0])) === J(["'mj_write'", "'mj_write'", "'mj_my_rooms'", "'mj_near'"]), cs.map((c) => c.args[0]));
    for (const c of cs) ok('B3 gamen-home:' + c.line + ' rpc が uid を渡す', c.args[2] === 'uid', c.args);
    ok('B3 一覧の読みは2つとも u.id', ra.length === 2 && ra.every((c) => c.args[0] === 'u.id' && c.args[1] === 'seq'), ra.map((c) => c.args));
    ok('B3 ホームは sb().rpc・rpcRaw を直に呼ばない', !/sb\(\)\.rpc\(|\brpcRaw\(/.test(home));
    const d = home.slice(home.indexOf('async function draw() {')), rl = d.indexOf('if (u && pageUid && u.id !== pageUid) { location.reload(); return; }');
    ok('B3 人の比べは、描いた人を替える前', rl > 0 && rl < d.indexOf('pageUid = u.id') && rl < d.indexOf('ownMsg(') && rl < d.indexOf('drawnId = ') && rl < d.indexOf('curUid = '), rl);
    const g = (/document\.addEventListener\('click', \(ev\) => \{\n  const el = ([^\n]*)\n  if \(([^\n]*)\) return;\n([\s\S]*?)\n\}, true\);/.exec(home) || []);
    ok('B3 門：釦とリンクの両方', /closest\('a\[href\], button'\)/.test(g[1] || ''), g[1]);
    ok('B3 門：続き・帯・近く・ログアウトの4か所で、描いた人と端末の人を比べる', g[2] === "!el || !curUid || !el.closest('#tsuzuki, #hLgOut, #hNear, #acct') || !otherHere(curUid)", g[2]);
    ok('B3 門：止めて読み直す', /ev\.preventDefault\(\); ev\.stopImmediatePropagation\(\);/.test(g[3] || '') && /location\.reload\(\);$/.test(g[3] || ''), g[3]);
  }
  ok('N 部屋は sb().rpc を直に呼ばない', !/sb\(\)\.rpc\(/.test(room));
  /* 印を置く前に見る3か所：送り（送った印の前）・終える（PCLOSE の前）・出る（PLEAVE の前） */
  const before = (a, b) => { const i = room.indexOf(a), k = room.indexOf(b, i); return i >= 0 && k > i && room.slice(i, k).includes('otherHere(uid)'); };
  ok('N 送った印の前に otherHere', before('async function sendOutbox()', 'sent_at: new Date()'));
  ok('N 終える印の前に otherHere', before('async function sendClose()', 'localStorage.setItem(PCLOSE'));
  ok('N 出る印の前に otherHere', before('async function goLeave()', 'localStorage.setItem(PLEAVE'));
  return { p, f };
}
const ROOM_N = { rpc: 6, rpcRaw: 11, readRoom: 2, readLeague: 2 };

if (!process.argv.includes('--self-test')) {
  console.log('■ UNSENT-OWNER-A（包み ownerFetch・rpcRaw・otherHere・部屋の呼びの持ち主）');
  const { p, f } = await run(CORE, false);
  console.log('\n' + p + ' passed, ' + f + ' failed');
  process.exit(f ? 1 : 0);
}
{
  const src = rd('gamen-core.mjs'), room = rd('gamen-room.mjs'), taik = rd('gamen-taikyoku.mjs'), sen = rd('gamen-senseki.mjs'), nam = rd('gamen-namae.mjs'), home = rd('gamen-home.mjs');
  const MUT = [
    ['券の人が違っても出す', 'c', 'if (sub && sub !== as) return Promise.resolve(', 'if (false) return Promise.resolve('],
    ['sub が読めない時も止める', 'c', 'if (sub && sub !== as)', 'if (sub !== as)'],
    ['目印を外さない', 'c', '  h.delete(OWNER_H);', '  //'],
    ['other の印を返さない', 'c', "err: 'mj_session', other: true })", "err: 'mj_session' })"],
    ['中身を落とす', 'c', 'return fetch(input, { ...init, headers: h });', 'return fetch(input, { method: init.method, headers: h });'],
    ['包みを部品に渡さない', 'c', '    global: { fetch: ownerFetch },\n', ''],
    ['呼びに持ち主を付けない', 'c', "typeof b.setHeader === 'function' ? b.setHeader(OWNER_H, as) : b", "typeof b.setHeader === 'function' ? b : b"],
    ['setHeader が無いと落ちる', 'c', "(as && b && typeof b.setHeader === 'function' ? b.setHeader(OWNER_H, as) : b)", '(as ? b.setHeader(OWNER_H, as) : b)'],
    ['別の人の返しで鍵を引き直す', 'c', 'if (!loginErr(r) || isOther(r)) return r;', 'if (!loginErr(r)) return r;'],
    ['別の人の返しを mj_session のまま返す', 'c', '  coverOn(as);\n  return NET_RES();', '  coverOn(as);\n  return r;'],
    ['案内を出さない', 'c', '  coverOn(as);\n  return NET_RES();', '  return NET_RES();'],
    ['案内中も出す', 'c', '  if (as && covered(as)) return NET_RES();\n', ''],
    ['古い頁の持ち主でも案内', 'c', 'if (cover || !ownerHost || ownerHost.as !== as || typeof', 'if (cover || !ownerHost || typeof'],
    ['otherHere が案内を出さない', 'c', '  coverOn(as);\n  return true;', '  return true;'],
    ['otherHere が案内中を見ない', 'c', '  if (covered(as)) return true;\n', ''],
    ['だれも居ない時も別の人にする', 'c', '  if (!u || u.id === as) return false;', '  if (u && u.id === as) return false;'],
    ['頁が替わっても案内を外さない', 'c', 'export function ownerPage(host) { coverOff(); ', 'export function ownerPage(host) { '],
    ['部屋の送りが持ち主を渡さない', 'r', 'p_op_id: head.op_id, p_ops: head.ops }, uid)', 'p_op_id: head.op_id, p_ops: head.ops })'],
    ['readRoom が中で持ち主を落とす', 'r', "p_what: 'room', p_args: args }, as)", "p_what: 'room', p_args: args })"],
    ['名簿を直すの読みが持ち主を渡さない', 'r', 'await readRoom(rid, null, uid)', 'await readRoom(rid, null)'],
    ['リーグの読みが持ち主を渡さない', 'r', 'readLeague(rid, l.league_id, null, uid)', 'readLeague(rid, l.league_id, null)'],
    ['紐付けが持ち主を渡さない', 'r', 'p_member: mid, p_none: false }, uid)', 'p_member: mid, p_none: false })'],
    ['ルールの読みが持ち主を渡さない', 't', 'readRoom(roomId, null, me.id)', 'readRoom(roomId, null)'],
    ['送った印の後に見る', 'r', 'if (offline() || otherHere(uid)) return; //', 'if (offline()) return; //'],
    ['終える印の前に見ない', 'r', '    if (otherHere(uid)) { closeUi.open = true;', '    if (false) { closeUi.open = true;'],
    ['出る印の前に見ない', 'r', "if (offline() || otherHere(uid)) return say(", 'if (offline()) return say('],
    ['B2 組の読みが持ち主を渡さない', 's', "rpc('mj_my_names', {}, me.id);\n  if (seq !== readSeq) return;", "rpc('mj_my_names', {});\n  if (seq !== readSeq) return;"],
    ['B2 戦績の読みが持ち主を渡さない', 's', '...(at ? { at } : {}) } }, me.id);', '...(at ? { at } : {}) } });'],
    ['B2 書いた後の読み直しが持ち主を渡さない', 's', "rpc('mj_my_names', {}, me.id);\n  if (seq !== readSeq) return null;", "rpc('mj_my_names', {});\n  if (seq !== readSeq) return null;"],
    ['B2 まとめるの書きが持ち主を渡さない', 's', 'p_op: op }, me.id)', 'p_op: op })'],
    ['B2 自分の名の書きが持ち主を渡さない', 's', "rpc('mj_my_name', { p_name: nm }, me.id)", "rpc('mj_my_name', { p_name: nm })"],
    ['B2 まとめるの印の前に見ない', 's', '  if (otherHere(me.id)) return; // UNSENT-OWNER-B2：', '  // UNSENT-OWNER-B2：'],
    ['B2 自分の名の印の前に見ない', 's', '      if (otherHere(me.id)) return; // UNSENT-OWNER-B2\n', ''],
    ['B2 入り直しで先に me を替える', 's', 'if (me && u.id === me.id) next(); else start(u);', 'const same = me && u.id === me.id; me = u; if (same) next(); else start(u);'],
    ['B2 名前の読みが持ち主を渡さない', 'n', '{ p_name: null }, user.id)', '{ p_name: null })'],
    ['B2 名前の書きが持ち主を渡さない', 'n', '{ p_name: c.name }, user.id)', '{ p_name: c.name })'],
    ['B2 名前の印の前に見ない', 'n', 'if (otherHere(user.id)) {', 'if (false) {'],
    ['B3 消すの書きが持ち主を渡さない', 'h', "[{ op: 'room_delete' }] }, uid)", "[{ op: 'room_delete' }] })"],
    ['B3 出るの書きが持ち主を渡さない', 'h', "[{ op: 'room_leave' }] }, uid)", "[{ op: 'room_leave' }] })"],
    ['B3 一覧の読みが持ち主を渡さない', 'h', '{ p_open: true }) }, uid)', '{ p_open: true }) })'],
    ['B3 近くの読みが持ち主を渡さない', 'h', 'p_lng: pos.lng }, uid)', 'p_lng: pos.lng })'],
    ['B3 消した一覧の持ち主が今の人（curUid）', 'h', 'readAll(u.id, seq, () => {}, true)', 'readAll(curUid, seq, () => {}, true)'],
    ['B3 続きの一覧の持ち主なし', 'h', 'readAll(u.id, seq, () => { clearTimeout', 'readAll(null, seq, () => { clearTimeout'],
    ['B3 人が替わっても読み直さない', 'h', 'if (u && pageUid && u.id !== pageUid) { location.reload(); return; }', ''],
    ['B3 描いた人を替えた後に比べる', 'h', '  if (u && pageUid && u.id !== pageUid) {', '  curUid = u ? u.id : null;\n  if (u && pageUid && u.id !== pageUid) {'],
    ['B3 門が端末の人を見ない', 'h', " || !otherHere(curUid)) return;", ') return;'],
    ['B3 門がリンクを見ない', 'h', "closest('a[href], button')", "closest('button')"],
    ['B3 門がログアウトを見ない', 'h', '#hNear, #acct', '#hNear'],
    ['B3 門が読み直さない', 'h', '字が出ないだけ */ }\n  location.reload();\n}, true);', '字が出ないだけ */ }\n}, true);'],
  ];
  let p = 0, f = 0;
  console.log('[owner --self-test] わざと壊して赤になるか');
  if ((await run(CORE, true)).f) { console.log('  ✗ 壊す前から赤'); process.exit(1); }
  for (const [n, w, from, to] of MUT) {
    const s = { c: src, r: room, t: taik, s: sen, n: nam, h: home }[w];
    if (s.split(from).length !== 2) { f++; console.log('  ✗ ' + n + ' — 壊す所が1か所でない'); continue; }
    const m = s.replace(from, () => to); let r;
    if (w === 'c') { const tmp = path.join(path.dirname(CORE), '.core.owner.' + process.pid + '.' + p + f + '.mjs'); fs.writeFileSync(tmp, m); try { r = await run(tmp, true); } finally { fs.unlinkSync(tmp); } }
    else r = await run(CORE, true, w === 'r' ? m : room, w === 't' ? m : taik, w === 's' ? m : sen, w === 'n' ? m : nam, w === 'h' ? m : home);
    if (r.f) { p++; console.log('  ✓ ' + n); } else { f++; console.log('  ✗ ' + n + ' — 赤にならなかった'); }
  }
  console.log('\n' + p + ' passed, ' + f + ' failed');
  console.log('自己確認: ' + p + '/' + (p + f));
  process.exit(f ? 1 : 0);
}
