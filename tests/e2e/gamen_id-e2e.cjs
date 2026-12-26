// ID-TSUNAGU 人はアドレスで持つ（id_tsunagu_sadame v4.1 §1・§2b・§3・§4 の e2e・WebKit）。台は gamen_a25r-e2e.cjs の写し（本物の taikyoku.html に、ログインと sb()／rpc() だけ差し替えた gamen-core）。
// node gamen_id-e2e.cjs <作業木> [--self] [--chromium]・ONLY=I1,I2・MUTONLY=<壊しの名の一部>
// ★needLogin は本物の afterLogin（名前の門）を通す★＝名前の画面・決めた後の1行が本物の道で出る。
// 偽の倉庫：mj_my_name（名＝dev ごと）・mj_link_me（返しの並び）・mj_room_join（invite）・mj_read・mj_write（member_unlink・member_invite＝token を返す）。
// 壊し（--self）は配る中身の字を1か所ずつ書き換える（作業木は触らない）・壊す前から赤の物は数えない。
const http = require('http'), fs = require('fs'), path = require('path'), { pathToFileURL } = require('url');
const pw = require('playwright');
const ROOT = path.resolve(process.argv[2]);
const SELF = process.argv.includes('--self');
const CHROMIUM = process.argv.includes('--chromium');
const MT = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const STUB = `export * from '/js/__core_real.mjs';
import { afterLogin } from '/js/__core_real.mjs';
export async function needLogin(cb) { const u = { id: window.__uid }; await afterLogin(u); cb(u); }
export async function currentUser() { return { id: window.__uid, email: 'u@example.invalid' }; }
async function call(fn, args) {
  try {
    const r = await fetch('/__rpc', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ fn, args, dev: window.__dev, uid: window.__uid }) });
    return await r.json();
  } catch (e) { return { data: null, error: { message: String((e && e.message) || e) } }; }
}
window.__chans = {};
export function sb() { return { auth: { onAuthStateChange() {} }, rpc: call,
  channel(key) { const c = { on(t, ev, cb) { (window.__chans[key] = window.__chans[key] || []).push(cb); return c; }, subscribe(cb) { if (cb) cb('SUBSCRIBED'); return c; }, send() { return Promise.resolve('ok'); } }; return c; },
  removeChannel() { return Promise.resolve(); } }; }
export async function rpcRaw(fn, args) { return await sb().rpc(fn, args); }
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
const DB = new Map();   // rid → { kind, name, closed, read_ver, channel_key, st, results, roles, owner, links: {mid: uid} }
const LOG = [];
const CTL = {};         // dev → { name: null|字（mj_my_name の読み）, linked: [..]（名を決めた返し）, link: [返し…]（mj_link_me の並び）, join: 返し（mj_room_join）, nameDelay: ms }
const ctl = (dev) => (CTL[dev] = CTL[dev] || { name: '名あり', linked: [], link: [], join: null, nameDelay: 0, linkDelay: 0 });
const clone = (x) => JSON.parse(JSON.stringify(x));
const NOW = () => new Date().toISOString();
const sleep = (ms) => new Promise((s) => setTimeout(s, ms));
const J = (x) => JSON.stringify(x);
const NAMES = ['山田', '鈴木', '佐藤', '高橋'];
const M = NAMES.map((_, i) => 'm' + (i + 1));
const TOK = 'Abcdefghijklmnopqrstuvwxyz0123456789_-ABCDE'; // 43字（base64url）
const roleOf = (R, uid) => (uid === R.owner ? 'owner' : R.roles[uid] || null);
const TODAY = (() => { const d = new Date(), p = (n) => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); })();
function mkRoom(rid, { closed = false, links = {}, day = false } = {}) {
  let st = LIB.emptyState(); st.rules = RULES;
  st = LIB.applyOps(st, NAMES.map((nm, i) => ({ op: 'member_add', member_id: M[i], name: nm })), { roomRules: RULES, now: NOW(), role: 'kan' }).state;
  if (day) st = LIB.applyOps(st, [{ op: 'session_add', session_id: 's1', date: TODAY, rate: 100 }, { op: 'table_add', table_id: 't1', session_id: 's1', label: '卓1' }], { roomRules: RULES, now: NOW(), role: 'kan' }).state; // 今日の卓が在る部屋（偽の倉庫の mj_write は卓を作る op を持たない＝［点を入れる］で作りに行かせない）
  DB.set(rid, { kind: 'shared', name: '会' + rid, closed, read_ver: 1, channel_key: 'ch-' + rid, st, results: new Map(), roles: { u1: 'kan', u2: 'nyu' }, owner: 'u1', links: { ...links } });
}
function mjRead(uid, a) {
  const R = DB.get(a.p_room_id);
  if (!R || !roleOf(R, uid)) return { ok: false, err: 'gone' };
  const args = a.p_args || {};
  if (args.since === R.read_ver) return { ok: true, same: true, read_ver: R.read_ver };
  const o = clone(R.st); delete o.rules; delete o.needs_upload;
  o.members = o.members.map((m) => { const u = R.links[m.member_id]; return u === uid ? { ...m, me: true } : u ? { ...m, taken: true } : m; });
  const room = { kind: R.kind, name: R.name, role: roleOf(R, uid), owner: roleOf(R, uid) === 'owner', closed: R.closed, rules: RULES, channel_key: R.channel_key };
  if (a.p_what === 'league') return { ok: true, read_ver: R.read_ver, room, st: o, days: [], league: { league_id: args.league_id, name: 'リーグ', date_from: TODAY, date_to: TODAY, rank_by: 'pt', min_games: 0, players_main: 4, rules: RULES, rules_alt: null, version: 1, voided: false, l: false } }; // view=1（見るだけ）を開くための最小の形
  return { ok: true, read_ver: R.read_ver, room, st: o, leagues: [] };
}
function mjWrite(uid, a) {
  const R = DB.get(a.p_room_id);
  if (!R || !roleOf(R, uid)) return { ok: false, err: 'gone' };
  if (R.results.has(a.p_op_id)) { const x = clone(R.results.get(a.p_op_id)); if (x.results) x.results = x.results.map((y) => { const c = { ...y }; delete c.token; return c; }); return x; } // 送り直し＝token を外す（倉庫と同じ）
  const ops = a.p_ops, kan = ['owner', 'kan'].includes(roleOf(R, uid));
  if (R.closed && !(ops.length === 1 && ['member_unlink', 'member_invite'].includes(ops[0].op))) return { ok: false, err: 'bad', at: 'closed' };
  const results = [];
  for (const op of ops) {
    if (op.op === 'member_unlink') { const cur = R.links[op.member_id]; if (cur && cur !== uid && !kan) return { ok: false, err: 'mj_role', need: 'kan' }; delete R.links[op.member_id]; results.push({}); continue; }
    if (op.op === 'member_add') { R.st = LIB.applyOps(R.st, [op], { roomRules: RULES, now: NOW(), role: 'kan' }).state; results.push({}); continue; }
    if (op.op === 'member_link') { if (R.links[op.member_id] && R.links[op.member_id] !== uid) return { ok: false, err: 'taken', i: 0, member_id: op.member_id }; R.links[op.member_id] = uid; results.push({}); continue; }
    if (op.op === 'member_invite') { if (!kan) return { ok: false, err: 'mj_role', need: 'kan' }; if (R.links[op.member_id]) return { ok: false, err: 'taken', i: 0, member_id: op.member_id }; results.push({ i: 0, invite: true, token: TOK }); continue; }
    return { ok: false, err: 'stub', op: op.op };
  }
  R.read_ver++;
  const res = { ok: true, read_ver: R.read_ver, results }; R.results.set(a.p_op_id, res); return res;
}
const srv = http.createServer(async (q, r) => {
  let u = decodeURIComponent(q.url.split('?')[0]);
  if (u === '/__rpc') {
    let body = ''; try { for await (const c of q) body += c; } catch (_) { return; }
    const { fn, args, dev, uid } = JSON.parse(body);
    const c = ctl(dev);
    const send = (o) => { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify({ data: o, error: null, status: 200 })); };
    const e = { dev, fn, args: clone(args || {}) }; LOG.push(e);
    if (fn === 'mj_my_name') {
      if (args.p_name === null) { send({ ok: true, name: c.name }); return; }
      if (c.nameDelay) await sleep(c.nameDelay);
      c.name = args.p_name; send({ ok: true, name: args.p_name, linked: c.linked }); return;
    }
    if (fn === 'mj_link_me') { if (c.linkDelay) await sleep(c.linkDelay); const x = c.link.length ? c.link.shift() : { ok: true, r: 'none' }; if (x.r === 'linked' && DB.get(args.p_room)) { DB.get(args.p_room).links[x.member_id] = uid; DB.get(args.p_room).read_ver++; } send(x); return; }
    if (fn === 'mj_room_join') { send(c.join || { ok: false, err: 'invite_gone' }); return; }
    if (fn === 'mj_read') { send(mjRead(uid, args)); return; }
    if (fn === 'mj_write') { e.res = mjWrite(uid, args); send(e.res); return; }
    if (fn === 'mj_my_rooms') { send({ ok: true, rooms: [] }); return; }
    if (fn === 'mj_my_rules') { send({ ok: true, rules: [] }); return; }
    send({ ok: false, err: 'stub' }); return;
  }
  if (u === '/js/gamen-core.mjs') { r.writeHead(200, { 'content-type': MT['.mjs'] }); r.end(STUB); return; }
  if (u === '/js/__core_real.mjs') u = '/js/gamen-core.mjs';
  if (u === '/js/sw-reg.js') { r.writeHead(200, { 'content-type': MT['.js'] }); r.end(''); return; }
  if (u === '/') u = '/index.html';
  if (u === '/r/' || u === '/r') u = '/taikyoku.html'; // vercel.json の rewrite と同じ
  const f = path.join(ROOT, u.replace(/^\/+/, ''));
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; }
  const ext = path.extname(f);
  if (ext === '.png') { r.writeHead(200, { 'content-type': MT[ext] }); r.end(fs.readFileSync(f)); return; }
  let b = fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
  if (mutate && mutate.file && f.replace(/\\/g, '/').endsWith(mutate.file)) {
    for (const x of [mutate, ...(mutate.also || [])]) { // also＝同じ紙の2か所目（帯の shut() の守りが2重の所）
      if (!b.includes(x.from)) { console.log('✗ 壊しの字が無い ' + x.from); process.exit(2); }
      b = b.replace(x.from, () => x.to);
    }
  }
  r.writeHead(200, { 'content-type': MT[ext] || 'text/plain' }); r.end(b);
});

async function run(br, port) {
  let pass = 0, fail = 0; const bad = [];
  const ok = (name, c, info) => { if (c) pass++; else { fail++; bad.push(name + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 300) : '')); } };
  DB.clear(); LOG.length = 0; for (const k of Object.keys(CTL)) delete CTL[k];
  const ctxs = [];
  const device = async (dev, uid, rid, url, { seedOpen = false } = {}) => {
    const ctx = await br.newContext({ viewport: { width: 390, height: 844 } }); ctxs.push(ctx);
    const R = rid ? DB.get(rid) : null, role = R ? roleOf(R, uid) : null;
    const seedLs = R ? { ['mj-rooms:' + uid]: [{ room_id: rid, kind: 'shared', name: '会' + rid, role: role === 'owner' ? 'kan' : role, owner: role === 'owner', rules: RULES, channel_key: 'ch-' + rid, at: 1, ...(R.closed && !seedOpen ? { closed: true } : {}) }] } : {}; // seedOpen＝控えは closed:false のまま（古い URL で開いた・S1）
    await ctx.addInitScript(([dev, uid, s]) => {
      window.__dev = dev; window.__uid = uid;
      if (!localStorage.getItem('__seeded')) { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)); localStorage.setItem('__seeded', '1'); }
    }, [dev, uid, seedLs]);
    const pg = await ctx.newPage(); pg.setDefaultTimeout(SELF ? 6000 : 15000);
    pg.on('pageerror', (e) => bad.push('頁の例外 ' + dev + ': ' + String(e.message || e).slice(0, 200)));
    pg.__url = url || `http://127.0.0.1:${port}/taikyoku.html?room=${rid}`;
    return { pg, ctx };
  };
  const txt = (pg, s) => pg.evaluate((x) => { const e = document.querySelector(x); return e ? e.textContent : null; }, s);
  const has = async (pg, s) => !!(await pg.$(s));
  const calls = (dev, fn) => LOG.filter((x) => x.dev === dev && x.fn === fn);
  const waitFor = async (fn, ms, step = 50) => { const t0 = Date.now(); for (;;) { if (await fn()) return Date.now() - t0; if (Date.now() - t0 > ms) return -1; await sleep(step); } };
  const box = (pg, s) => pg.evaluate((x) => { const e = document.querySelector(x); if (!e) return null; const b = e.getBoundingClientRect(); return { h: Math.round(b.height), f: getComputedStyle(e).fontSize }; }, s);
  const open = async (pg, sel) => { await pg.goto(pg.__url); await pg.waitForSelector(sel); await sleep(250); };
  const only = process.env.ONLY || '';
  const want = (k) => !only || only.split(',').includes(k);
  const step = async (k, f) => { if (!want(k)) return; try { await f(); } catch (e) { fail++; bad.push('止まった(' + k + ') ' + String(e && e.message || e).split('\n')[0].slice(0, 300)); } finally { for (const c of ctxs.splice(0)) await c.close().catch(() => {}); } };
  try {
    // I1 名前の画面（§1）：名が無い＝部屋を出さずに「あなたの名前」・飛ばせない・空は字・2度押しは1回・決めたら部屋・次からは読まない
    await step('I1', async () => {
      mkRoom('r1');
      const A = await device('I1', 'u2', 'r1');
      ctl('I1').name = null; ctl('I1').nameDelay = 400;
      await open(A.pg, '#nmGate');
      ok('I1 名が無い＝名前の画面（題と欄と［登録］だけ）・部屋は出ない', (await txt(A.pg, '#nmTitle')) === 'あなたの名前' && (await has(A.pg, '#nmIn')) && (await txt(A.pg, '#nmGo')) === '登録' && !(await has(A.pg, '#rAdd')) && !(await has(A.pg, '#nmGate .r-hint, #nmGate .setsumei')));
      const b = await box(A.pg, '#nmGo'), bi = await box(A.pg, '#nmIn');
      ok('I1 ［登録］と欄＝16px・高さ44', b && b.h === 44 && b.f === '16px' && bi && bi.h === 44 && bi.f === '16px', [b, bi]);
      await A.pg.click('#nmGo');
      ok('I1 空で押す＝字「名前は1〜20字です」・倉庫へ書かない', (await txt(A.pg, '#nmErr')) === '名前は1〜20字です' && !calls('I1', 'mj_my_name').some((x) => x.args.p_name !== null));
      await A.pg.keyboard.press('Escape'); await sleep(200);
      ok('I1 Esc でも名前の画面のまま（飛ばせない）', (await has(A.pg, '#nmGate')) && !(await has(A.pg, '#rAdd')));
      await A.pg.fill('#nmIn', '　つかさ ');
      await A.pg.evaluate(() => { const b = document.getElementById('nmGo'), i = document.getElementById('nmIn'), E = () => i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); b.click(); E(); E(); }); // 押した後の Enter は disabled に止められない＝busy の守りだけが効く
      await A.pg.waitForSelector('#rAdd');
      const w = calls('I1', 'mj_my_name').filter((x) => x.args.p_name !== null);
      ok('I1 2度押しは1回だけ書く・字は前後の空白を落とす', w.length === 1 && w[0].args.p_name === 'つかさ', w.map((x) => x.args));
      ok('I1 決めたら名前の画面が消えて部屋が開く', !(await has(A.pg, '#nmGate')) && (await has(A.pg, '#rAdd')));
      const n0 = calls('I1', 'mj_my_name').length;
      await open(A.pg, '#rAdd');
      ok('I1 次からは名前を読まない（端末の印）', calls('I1', 'mj_my_name').length === n0 && !(await has(A.pg, '#nmGate')));
    });
    // I2 名前が在る人は画面を出さない・読めない（電波）時は通す
    await step('I2', async () => {
      mkRoom('r2');
      const A = await device('I2', 'u2', 'r2');
      await open(A.pg, '#rAdd');
      ok('I2 名が在る＝名前の画面を出さない', !(await has(A.pg, '#nmGate')) && calls('I2', 'mj_my_name').length === 1);
    });
    // I3 決めた後（12-05 司さん「いっかい繋いだならそれでええ」）：過去の部屋につないでも1行［違う］は出さない・外す書き込みもしない
    await step('I3', async () => {
      mkRoom('r3'); mkRoom('r3b', { closed: true }); mkRoom('r3c', { closed: true });
      const A = await device('I3', 'u2', 'r3');
      ctl('I3').name = null; ctl('I3').linked = [{ room_id: 'r3b', member_id: 'm2', name: 'つかさ' }, { room_id: 'r3c', member_id: 'm3', name: 'つかさ' }];
      DB.get('r3b').roles.u2 = 'nyu'; DB.get('r3c').roles.u2 = 'nyu'; DB.get('r3b').links.m2 = 'u2'; DB.get('r3c').links.m3 = 'u2';
      await open(A.pg, '#nmGate');
      await A.pg.fill('#nmIn', 'つかさ'); await A.pg.click('#nmGo');
      await waitFor(async () => !(await has(A.pg, '#nmGate')), 5000);
      await open(A.pg, '#rAdd');
      ok('I3 決めたら門が閉じ・「つなぎました」の1行も［違う］も出ない', !(await has(A.pg, '#nmGate, #nmPast, #rLinked')) && !(await A.pg.evaluate(() => /つなぎました|違う/.test(document.body.innerText))), await A.pg.evaluate(() => document.body.innerText.slice(0, 200)));
      ok('I3 外す書き込みをしない', calls('I3', 'mj_write').length === 0, calls('I3', 'mj_write').map((x) => x.args));
    });
    // I4 開いた時のつなぎ（§2b・12-05）：linked＝黙ってつなぐ（「○○としてつなぎました［違う］」は出さない）
    await step('I4', async () => {
      mkRoom('r4');
      const A = await device('I4', 'u2', 'r4');
      ctl('I4').link = [{ ok: true, r: 'linked', member_id: 'm2', name: '鈴木' }];
      await open(A.pg, '#rAdd');
      await waitFor(async () => calls('I4', 'mj_link_me').length >= 1, 5000);
      ok('I4 開いた時に mj_link_me を1回（p_room だけ）', calls('I4', 'mj_link_me').length === 1 && J(calls('I4', 'mj_link_me')[0].args) === J({ p_room: 'r4', p_member: null, p_none: false }), calls('I4', 'mj_link_me').map((x) => x.args));
      await sleep(300);
      ok('I4 つないでも1行と［違う］を出さない', !(await has(A.pg, '#rLinked, #rLinkNo, #rAsk')) && !(await A.pg.evaluate(() => /つなぎました/.test(document.body.innerText))));
      ok('I4 書き込みをしない', calls('I4', 'mj_write').length === 0);
    });
    // I5 (a) ask（§2-2）：名を押す→「「○○」はあなたですか？」［はい］［戻る］・［戻る］は送らない・［はい］で p_member を1回・taken＝出し直し
    await step('I5', async () => {
      mkRoom('r5');
      const A = await device('I5', 'u2', 'r5');
      const names = [{ member_id: 'm2', name: '鈴木' }, { member_id: 'm3', name: '佐藤' }];
      ctl('I5').link = [{ ok: true, r: 'ask', names }, { ok: true, r: 'taken', names: [names[1]] }];
      await open(A.pg, '#rAsk');
      ok('I5 ask＝「この中にあなたはいますか？」名＋最初から欄と［登録］（12-05［いない］は除けた）', (await txt(A.pg, '#rAsk .r-tg-head > span')) === 'この中にあなたはいますか？' && J(await A.pg.$$eval('#rAskList [data-ask]', (b) => b.map((x) => x.textContent))) === J(['鈴木', '佐藤']) && !(await has(A.pg, '#rAskNone')) && (await has(A.pg, '#rAskName')) && (await txt(A.pg, '#rAskAdd')) === '登録');
      { const g = await A.pg.evaluate(() => { const L0 = document.getElementById('rAskList').getBoundingClientRect(), bs = [...document.querySelectorAll('#rAskList [data-ask]')].map((x) => x.getBoundingClientRect()); return [Math.round(bs[0].left - L0.left), Math.round(L0.right - bs[bs.length - 1].right)]; }); ok('I5 名の行の左右の余白が揃う（12-05 司さん 赤丸）', Math.abs(g[0] - g[1]) <= 1, g); }
      await A.pg.click('[data-ask="m2"]');
      await A.pg.waitForSelector('#rAskYes');
      ok('I5 名を押す＝「「鈴木」はあなたですか？」［はい］［戻る］・まだ送らない', (await txt(A.pg, '#rAskQ')) === '「鈴木」はあなたですか？' && (await txt(A.pg, '#rAskYes')) === 'はい' && (await txt(A.pg, '#rAskBack')) === '戻る' && calls('I5', 'mj_link_me').length === 1);
      const row = (s) => A.pg.$$eval(s, (b) => b.map((x) => Math.round(x.getBoundingClientRect().top)));
      { const t = await row('#rAskYes, #rAskBack'); ok('I5 ［はい］［戻る］は横並び（12-05 司さん「縦で高さ取りすぎ」）', t.length === 2 && t[0] === t[1], t); }
      await A.pg.click('#rAskBack');
      await A.pg.waitForSelector('#rAskList');
      ok('I5 ［戻る］＝一覧に戻る・送らない', calls('I5', 'mj_link_me').length === 1);
      await A.pg.click('[data-ask="m2"]');
      await A.pg.waitForSelector('#rAskYes');
      await A.pg.click('#rAskYes');
      await A.pg.waitForSelector('#rAskMsg');
      ok('I5 ［はい］で1回送る（p_member）・先に取られた＝字と一覧の出し直し（佐藤だけ）', (await txt(A.pg, '#rAskMsg')) === '先に他の人がつながりました' && J(await A.pg.$$eval('#rAskList [data-ask]', (b) => b.map((x) => x.textContent))) === J(['佐藤']) && calls('I5', 'mj_link_me').length === 2 && J(calls('I5', 'mj_link_me')[1].args) === J({ p_room: 'r5', p_member: 'm2', p_none: false }), calls('I5', 'mj_link_me').map((x) => x.args));
    });
    // I5b (b)(c)（§2-3・§2-5・§2-6b）：［いない］＝名の一覧は残し［いない］の所が「名前」の欄＋［登録］・［ありません］は無い・p_none を送らない
    //   同じ字＝送らず帯に字・打った字は描き直しで消えない・足す＝mj_write 1回で member_add＋member_link（同じ id・unlink なし）・足したら帯が消える
    // I5w 名が多くて折り返す時も各行の左右の余白が揃う（12-05 司さん 赤丸・2名では箱が字の幅に縮み壊しが効かない＝CI 47463273718）
    await step('I5w', async () => {
      mkRoom('r5w');
      const A = await device('I5w', 'u2', 'r5w');
      const names = ['山田太郎', '鈴木一郎', '佐藤花子', '高橋次郎', '田中三郎', '伊藤四郎', '渡辺五郎'].map((n, i) => ({ member_id: 'w' + i, name: n }));
      ctl('I5w').link = [{ ok: true, r: 'ask', names }];
      await open(A.pg, '#rAsk');
      const rows = await A.pg.evaluate(() => { const L0 = document.getElementById('rAskList').getBoundingClientRect(), by = {}; for (const x of document.querySelectorAll('#rAskList [data-ask]')) { const b = x.getBoundingClientRect(), t = Math.round(b.top); (by[t] = by[t] || []).push(b); } return Object.values(by).map((r) => [Math.round(r[0].left - L0.left), Math.round(L0.right - r[r.length - 1].right)]); });
      ok('I5w 名が折り返す（2行以上）', rows.length >= 2, rows);
      ok('I5w 折り返した各行の左右の余白が揃う（12-05 司さん 赤丸）', rows.length >= 2 && rows.every((g) => Math.abs(g[0] - g[1]) <= 1), rows);
    });
    await step('I5b', async () => {
      mkRoom('r5b');
      const A = await device('I5b', 'u2', 'r5b');
      ctl('I5b').link = [{ ok: true, r: 'ask', names: [{ member_id: 'm2', name: '鈴木' }, { member_id: 'm3', name: '佐藤' }] }];
      await open(A.pg, '#rAsk');
      await A.pg.waitForSelector('#rAskName');
      ok('I5b ［いない］＝名の一覧は残り・欄と［登録］・［いない］［ありません］の確かめは無い・欄は空', J(await A.pg.$$eval('#rAskList [data-ask]', (b) => b.map((x) => x.textContent))) === J(['鈴木', '佐藤']) && !(await has(A.pg, '#rAskNone, #rAskYes')) && (await txt(A.pg, '#rAskAdd')) === '登録' && (await A.pg.$eval('#rAskName', (i) => i.value)) === '' && !(await A.pg.evaluate(() => /ありません/.test(document.getElementById('rAsk').innerText))), await txt(A.pg, '#rAsk'));
      const b = await box(A.pg, '#rAskAdd');
      ok('I5b ［登録］＝16px・高さ44', b && b.h === 44 && b.f === '16px', b);
      await A.pg.fill('#rAskName', '鈴木'); await A.pg.click('#rAskAdd'); await sleep(300);
      ok('I5b (c) 同じ字＝送らない・「同じ名前が名簿にいます。上の名前を押してください」が帯に出る', calls('I5b', 'mj_write').length === 0 && (await txt(A.pg, '#rAskMsg')) === '同じ名前が名簿にいます。上の名前を押してください', await txt(A.pg, '#rAskMsg'));
      await A.pg.fill('#rAskName', 'つかさ');
      const r0 = calls('I5b', 'mj_read').length;
      DB.get('r5b').read_ver++;
      await A.pg.evaluate(() => { for (const cb of (window.__chans['ch-r5b'] || [])) cb({ payload: { v: 999 } }); });
      await waitFor(async () => calls('I5b', 'mj_read').length > r0, 3000); await sleep(300);
      ok('I5b 打った字は合図の描き直しで消えない', calls('I5b', 'mj_read').length > r0 && (await A.pg.$eval('#rAskName', (i) => i.value)) === 'つかさ', [calls('I5b', 'mj_read').length - r0, await A.pg.$eval('#rAskName', (i) => i.value).catch(() => null)]);
      await A.pg.click('#rAskAdd');
      await waitFor(async () => calls('I5b', 'mj_write').length >= 1 && !(await has(A.pg, '#rAsk')), 5000);
      const w = calls('I5b', 'mj_write');
      const ops = w.length ? w[0].args.p_ops : [];
      ok('I5b (b) 足す＝mj_write 1回・ops は member_add＋member_link（同じ id・名はつかさ）だけ', w.length === 1 && J(ops.map((o) => o.op)) === J(['member_add', 'member_link']) && ops[0].member_id === ops[1].member_id && ops[0].name === 'つかさ', w.map((x) => x.args.p_ops));
      ok('I5b mj_link_me の p_none は0回', calls('I5b', 'mj_link_me').every((x) => x.args.p_none === false), calls('I5b', 'mj_link_me').map((x) => x.args));
      ok('I5b 足したら帯が消える', !(await has(A.pg, '#rAsk, #rAskMsg, #rAskErr')));
    });
    // I5c (d) 終えた部屋・見るだけ（view=1）では mj_link_me を呼ばない・帯を出さない（§2-1）
    await step('I5c', async () => {
      mkRoom('r5c', { closed: true });
      const A = await device('I5c', 'u2', 'r5c');
      ctl('I5c').link = [{ ok: true, r: 'ask', names: [{ member_id: 'm2', name: '鈴木' }] }];
      await open(A.pg, '#vRoom .r-top, #rEmpty'); await sleep(500);
      ok('I5c 終えた部屋＝mj_link_me 0回・#rAsk 無し', calls('I5c', 'mj_link_me').length === 0 && !(await has(A.pg, '#rAsk')), calls('I5c', 'mj_link_me').map((x) => x.args));
      mkRoom('r5v');
      const V = await device('I5v', 'u2', 'r5v', `http://127.0.0.1:${port}/taikyoku.html?room=r5v&league=L1&view=1`);
      ctl('I5v').link = [{ ok: true, r: 'ask', names: [{ member_id: 'm2', name: '鈴木' }] }];
      await open(V.pg, '#vRoom .r-top, #rEmpty'); await sleep(500);
      ok('I5c 見るだけ（view=1）＝mj_link_me 0回・#rAsk 無し', calls('I5v', 'mj_link_me').length === 0 && !(await has(V.pg, '#rAsk')), calls('I5v', 'mj_link_me').map((x) => x.args));
    });
    // I5d (d2) S1：控えは closed:false・mj_read が closed を返す・mj_link_me は ask を遅れて返す＝帯を出さない
    await step('I5d', async () => {
      mkRoom('r5d', { closed: true });
      const A = await device('I5d', 'u2', 'r5d', null, { seedOpen: true });
      ctl('I5d').link = [{ ok: true, r: 'ask', names: [{ member_id: 'm2', name: '鈴木' }] }]; ctl('I5d').linkDelay = 1200;
      await open(A.pg, '#vRoom .r-top, #rEmpty');
      await waitFor(async () => calls('I5d', 'mj_link_me').length >= 1 && calls('I5d', 'mj_read').length >= 1, 5000);
      await sleep(1800);
      ok('I5d 古い控えで開いた終えた部屋＝link の返りが後でも #rAsk が出ない', calls('I5d', 'mj_read').length >= 1 && !(await has(A.pg, '#rAsk')), [calls('I5d', 'mj_link_me').length, calls('I5d', 'mj_read').length]);
    });
    // I5e (b2) S2：もうつながっている（myMember 在り）＝帯を描かない・足しを押せない
    await step('I5e', async () => {
      mkRoom('r5e', { links: { m1: 'u2' } });
      const A = await device('I5e', 'u2', 'r5e');
      ctl('I5e').link = [{ ok: true, r: 'ask', names: [{ member_id: 'm2', name: '鈴木' }] }];
      await open(A.pg, '#rAdd');
      await waitFor(async () => calls('I5e', 'mj_link_me').length >= 1 && calls('I5e', 'mj_read').length >= 1, 5000); await sleep(500);
      ok('I5e つながっている人には帯（名・［いない］・欄）を出さない・書かない', !(await has(A.pg, '#rAsk, #rAskNone, #rAskAdd')) && calls('I5e', 'mj_write').length === 0);
    });
    // I5f (e) 開いている間に終えた合図＝帯が消える（roomInfo の closed）
    await step('I5f', async () => {
      mkRoom('r5f');
      const A = await device('I5f', 'u2', 'r5f');
      ctl('I5f').link = [{ ok: true, r: 'ask', names: [{ member_id: 'm2', name: '鈴木' }] }];
      await open(A.pg, '#rAsk');
      DB.get('r5f').closed = true; DB.get('r5f').read_ver++;
      await A.pg.evaluate(() => { for (const cb of (window.__chans['ch-r5f'] || [])) cb({ payload: { v: 999 } }); });
      const t = await waitFor(async () => !(await has(A.pg, '#rAsk')), 4000);
      ok('I5f 終えた合図で帯が消える', t >= 0);
    });
    // I6 名簿（12-05 司さん「ごちゃごちゃ・対局の名簿から招待を出すな」）：持ち主でも行は［名前を直す］［消す］だけ・つながった名も［消す］（押すと unlink＋active false）・［招待］［つながりを外す］は無い
    // I5n（RASKNAME）：帯を開いた後に他の端末で名を変えた・消した＝合図の読み直しで帯の名を今の名簿に当て直す（変えた＝今の名・消した＝出さない・確かめの段で消された＝一覧へ戻す）
    await step('I5n', async () => {
      mkRoom('r5n');
      const A = await device('I5n', 'u2', 'r5n');
      ctl('I5n').link = [{ ok: true, r: 'ask', names: [{ member_id: 'm2', name: '鈴木' }, { member_id: 'm3', name: '佐藤' }] }];
      await open(A.pg, '#rAsk');
      const bump = async (ops) => {
        const R = DB.get('r5n'), r0 = calls('I5n', 'mj_read').length;
        R.st = LIB.applyOps(R.st, ops, { roomRules: RULES, now: NOW(), role: 'kan' }).state; R.read_ver++;
        await A.pg.evaluate(() => { for (const cb of (window.__chans['ch-r5n'] || [])) cb({ payload: { v: 999 } }); });
        await waitFor(async () => calls('I5n', 'mj_read').length > r0, 3000); await sleep(400);
      };
      const list = async () => J(await A.pg.$$eval('#rAskList [data-ask]', (b) => b.map((x) => x.textContent)));
      await bump([{ op: 'member_rename', member_id: 'm2', name: '鈴木花子' }]);
      ok('I5n 他の端末で名を変えた＝帯の一覧は今の名（鈴木花子）', (await list()) === J(['鈴木花子', '佐藤']), await list());
      await A.pg.click('[data-ask="m2"]'); await A.pg.waitForSelector('#rAskQ');
      ok('I5n 押した確かめも今の名', (await txt(A.pg, '#rAskQ')) === '「鈴木花子」はあなたですか？', await txt(A.pg, '#rAskQ'));
      await bump([{ op: 'member_active', member_id: 'm2', active: false }]);
      ok('I5n 確かめの段で他の端末が消した＝一覧へ戻り消した名は出さない・何も送らない', !(await has(A.pg, '#rAskYes')) && (await list()) === J(['佐藤']) && calls('I5n', 'mj_link_me').length === 1, [await list(), calls('I5n', 'mj_link_me').length]);
    });
    // I5x（id_jidou_nashi v5.0 V3・V5 (f)(g)(h)(i)）：帯の右の［×］＝p_none を1回・ok で帯が消える・電波で落ちたら帯が残り字・2度押し1回・確かめの段では出さない／始めた本人（倉庫が none）には帯なし
    await step('I5x', async () => {
      mkRoom('r5x');
      const O = await device('I5o', 'u1', 'r5x');
      await open(O.pg, '#rAdd');
      await waitFor(async () => calls('I5o', 'mj_link_me').length >= 1, 5000); await sleep(300);
      ok('I5x (f) 始めた本人（倉庫が none）＝#rAsk 無し', calls('I5o', 'mj_link_me').length === 1 && !(await has(O.pg, '#rAsk')));
      const A = await device('I5x', 'u2', 'r5x');
      ctl('I5x').link = [{ ok: true, r: 'ask', names: [{ member_id: 'm2', name: '鈴木' }] }, { ok: false, err: 'net' }, { ok: true, r: 'none' }];
      await open(A.pg, '#rAsk');
      ok('I5x 帯の頭の右に［×］（この中にいない）', (await txt(A.pg, '#rAskX')) === '×' && (await A.pg.getAttribute('#rAskX', 'aria-label')) === 'この中にいない');
      await A.pg.click('[data-ask="m2"]'); await A.pg.waitForSelector('#rAskYes');
      ok('I5x (i) 確かめの段では［×］を出さない', !(await has(A.pg, '#rAskX')));
      await A.pg.click('#rAskBack'); await A.pg.waitForSelector('#rAskX');
      await A.pg.click('#rAskX');
      await waitFor(async () => (await txt(A.pg, '#rAskMsg')) !== null, 4000);
      ok('I5x (h) 電波で落ちた＝帯が残り「つながりませんでした。もう一度押してください」', (await has(A.pg, '#rAsk')) && (await txt(A.pg, '#rAskMsg')) === 'つながりませんでした。もう一度押してください', await txt(A.pg, '#rAskMsg'));
      ctl('I5x').linkDelay = 600;
      await A.pg.evaluate(() => { const b = document.getElementById('rAskX'); b.click(); b.click(); });
      const t = await waitFor(async () => !(await has(A.pg, '#rAsk')), 5000); await sleep(700);
      const xs = calls('I5x', 'mj_link_me').filter((c) => c.args.p_none === true);
      ok('I5x (g) ［×］＝p_none を送る（2度押しでも1回・落ちた分と合わせて2回）・ok で帯が消える', t >= 0 && xs.length === 2 && J(xs[1].args) === J({ p_room: 'r5x', p_member: null, p_none: true, p_stamp: null }), calls('I5x', 'mj_link_me').map((x) => x.args));
    });
    await step('I6', async () => {
      mkRoom('r6', { links: { m2: 'u9' }, day: true });
      const A = await device('I6', 'u1', 'r6');
      await open(A.pg, '#rAdd');
      await A.pg.click('#rAdd'); await A.pg.waitForSelector('#pGo, #ePeople'); if (!(await has(A.pg, '#pGo'))) await A.pg.click('#ePeople');
      await A.pg.waitForSelector('#mbGo'); await A.pg.click('#mbGo'); await A.pg.waitForSelector('#mbBox');
      const btns = await A.pg.$$eval('#mbBox [data-mb="m2"] button', (b) => b.map((x) => x.textContent));
      ok('I6 つながった名の行＝［名前を直す］［消す］の2つだけ', J(btns) === J(['名前を直す', '消す']), btns);
      ok('I6 名簿に［招待］［つながりを外す］が無い', !(await has(A.pg, '[data-tginv], [data-tgun], #tgUrl')) && !(await A.pg.$$eval('#mbBox button', (b) => b.some((x) => /招待|つながりを外/.test(x.textContent)))));
      await A.pg.click('[data-mboff="m2"]'); await A.pg.waitForSelector('#mbOffOk:not([disabled])');
      await A.pg.click('#mbOffOk');
      await waitFor(async () => calls('I6', 'mj_write').some((c) => (c.args.p_ops || []).some((o) => o.op === 'member_active')), 5000);
      const w = calls('I6', 'mj_write').filter((c) => (c.args.p_ops || []).some((o) => o.op === 'member_active')).at(-1);
      ok('I6 つながった名の［消す］＝[member_unlink, member_active false]', !!w && J(w.args.p_ops.map((o) => o.op)) === J(['member_unlink', 'member_active']), w && w.args.p_ops);
    });
    // I7 終えた部屋：持ち主にも名簿の［招待］［つながりを外す］を出さない（卓の無い・在る の2つの道）
    await step('I7', async () => {
      mkRoom('r7', { closed: true, links: { m3: 'u9' } });
      const A = await device('I7', 'u1', 'r7');
      await open(A.pg, '#vRoom .r-top, #rEmpty');
      ok('I7 卓の無い終えた部屋に名簿の釦が無い', !(await has(A.pg, '#tgBox, [data-tginv], [data-tgun]')));
      mkRoom('r7d', { closed: true, day: true, links: { m3: 'u9' } });
      const C = await device('I7c', 'u1', 'r7d');
      await open(C.pg, '#vRoom .r-top');
      ok('I7 卓の在る終えた部屋に名簿の釦が無い', !(await has(C.pg, '#tgBox, [data-tginv], [data-tgun]')));
    });
    // I8 招待の URL で入る（§3）：/r/#i=<token>＝mj_room_join invite・入れたら部屋（URL は ?room=）・つないでも1行は出さない（12-05）・切れた招待＝字
    await step('I8', async () => {
      mkRoom('r8');
      DB.get('r8').roles.u3 = 'nyu';
      const A = await device('I8', 'u3', null, `http://127.0.0.1:${port}/r/#i=` + TOK);
      ctl('I8').join = { ok: true, room_id: 'r8', room_no: '12345678', name: '会r8', channel_key: 'ch-r8', role: 'nyu', again: false, link: { r: 'linked', member_id: 'm4', name: '高橋' } };
      DB.get('r8').links.m4 = 'u3';
      await open(A.pg, '#rAdd');
      const j = calls('I8', 'mj_room_join');
      ok('I8 招待で入る＝mj_room_join の p_way invite・p_key＝token・他は null', j.length === 1 && J(j[0].args) === J({ p_way: 'invite', p_room_no: null, p_key: TOK, p_pass: null, p_name: null }), j.map((x) => x.args));
      ok('I8 入れたら部屋・URL は ?room=・「つなぎました」は出さない', (await A.pg.evaluate(() => location.pathname + location.search + location.hash)) === '/taikyoku.html?room=r8' && !(await has(A.pg, '#rLinked')) && !(await A.pg.evaluate(() => /つなぎました/.test(document.body.innerText))), await A.pg.evaluate(() => location.href));
      const B = await device('I8b', 'u3', null, `http://127.0.0.1:${port}/r/#i=` + TOK);
      ctl('I8b').join = { ok: false, err: 'invite_gone' };
      await open(B.pg, '#uErr:not(:empty)');
      ok('I8 切れた・使い済みの招待＝「この招待は使えません。部屋の人に新しい招待を頼んでください」', (await txt(B.pg, '#uErr')) === 'この招待は使えません。部屋の人に新しい招待を頼んでください', await txt(B.pg, '#uErr'));
    });
  } catch (e) { fail++; bad.push('止まった: ' + String(e.message || e).split('\n').slice(0, 6).join(' | ')); }
  for (const c of ctxs) await c.close().catch(() => {});
  return { pass, fail, bad };
}

const GR = 'js/gamen-room.mjs', GN = 'js/gamen-namae.mjs';
const MUT = [
  { file: GR, from: "try { r = await rpc('mj_link_me', { p_room: rid, p_member: null, p_none: true,", to: "try { r = await rpc('mj_link_me', { p_room: rid, p_member: null, p_none: false,", name: '［×］で p_none を送らない（v5.0）', only: 'I5x' },
  { file: GR, from: '    if (r && r.ok === true) { tgOff(); tg.msg = null; }', to: '    if (r && r.ok === true) { tg.msg = null; }', name: '［×］の ok で帯を消さない（v5.0）', only: 'I5x' },
  { file: GR, from: '    if (tg.busy || meBusy || dead || shut() || !tg.ask || tg.conf) return;', to: '    if (dead || shut() || !tg.ask || tg.conf) return;', name: '［×］の2度押しの止めを外す（v5.0）', only: 'I5x' },
  { file: GR, from: "data-mboff=\"' + mid + '\">消す</button>';", to: "data-mboff=\"' + mid + '\">' + (mbTie(m) ? 'つながりを外して消す' : '消す') + '</button>' + '<button class=\"btn-s\" data-tgun=\"' + mid + '\">つながりを外す</button>';", name: 'つながった名の行に釦を足す', only: 'I6' },
  { file: GR, from: "(mbTie(m) ? [{ op: 'member_unlink', member_id: mid }] : []).concat", to: '[].concat', name: 'つながった名の［消す］で unlink を送らない', only: 'I6' },
  { file: 'js/gamen-core.mjs', from: 'try { await nameGate(user); }', to: 'try { void nameGate; }', name: '名前の門を通さない', only: 'I1' },
  { file: GN, from: 'if (busy) return; // 2度押しは1回だけ送る', to: '// 2度押し', name: '2度押しで2回書く', only: 'I1' },
  { file: GN, from: 'if (named(user.id)) return;', to: '', name: '名が在っても毎回読む', only: 'I1' },
  { file: GR, from: '  tgOpen(); // ID-TSUNAGU', to: '  // ID-TSUNAGU', name: '開いた時につながない', only: 'I4,I5' },
  { file: GR, from: "b.onclick = () => { const m = tgNames().find((x) => x.member_id === b.dataset.ask); if (!m || tg.busy) return; tg.conf = { mid: m.member_id, name: m.name }; tg.msg = null; rerender(); };", to: "b.onclick = () => tgPick(b.dataset.ask);", name: '名を押したら確かめずに送る', only: 'I5' },
  { file: GR, from: "if (VIEW || dead || shut() || gave()) return; // §2-1", to: "if (VIEW || dead || gave()) return; // §2-1", name: '終えた部屋で tgOpen を呼ぶ', only: 'I5c' },
  { file: GR, from: "    if (shut()) { tgOff(); return; } // S1", to: "    // S1", also: [{ from: "    if (VIEW || shut() || page !== 'room') return '';", to: "    if (VIEW || page !== 'room') return '';" }], name: 'await の後の shut() の見直しを外す（帯の shut() の守りも外す）', only: 'I5d' },
  { file: GR, from: "sendMe([{ op: 'member_add', member_id: id, name: nm }", to: "sendMe([{ op: 'member_unlink', member_id: id }, { op: 'member_add', member_id: id, name: nm }", name: '帯の足しに member_unlink を混ぜる', only: 'I5b' },
  { file: 'css/gamen.css', from: '.r-tg .chips { justify-content: center; }', to: '.r-tg .chips { }', name: '名の行の左右の余白を揃えない', only: 'I5w' },
  { file: GR, from: ", { op: 'member_link', member_id: id }], { mid: id, name: nm, addKey: key, add: true, tg: true });", to: "], { mid: id, name: nm, addKey: key, add: true, tg: true });", name: '足す時 member_link を落とす', only: 'I5b' },
  { file: GR, from: "if (st.members.some((m) => m.active && m.name_key === key)) { tg.msg = '同じ名前が名簿にいます。上の名前を押してください'; rerender(); return; }", to: "", name: '同じ字の止めを外す', only: 'I5b' },
  { file: GR, from: "はあなたですか？</span><div class=\"chips\">'", to: "はあなたですか？</span><div class=\"r-cand\">'", name: '［はい］［戻る］を縦に戻す', only: 'I5' },
  { file: GR, from: "if (tg.ask && !myMember()) {", to: "if (tg.ask) {", name: 'つながっていても帯を描く', only: 'I5e' },
  { file: GR, from: "if (patch.closed) { tgOff(); ", to: "if (patch.closed) { ", also: [{ from: "    if (VIEW || shut() || page !== 'room') return '';", to: "    if (VIEW || page !== 'room') return '';" }], name: '終えた合図で帯を消さない（帯の shut() の守りも外す）', only: 'I5f' },
  { file: GR, from: "ip.oninput = () => { tg.typed = ip.value; };", to: "ip.oninput = () => {};", name: '帯の欄の字を描き直しで消す', only: 'I5b' },
  { file: GR, from: '          + tgNames().map((m) =>', to: '          + tg.ask.names.map((m) =>', name: '帯の一覧を開いた時の写しのまま描く（RASKNAME）', only: 'I5n' },
  { file: GR, from: "if (c) tg.conf.name = c.name; else tg.conf = null; }", to: "}", name: '確かめの名を当て直さない（RASKNAME）', only: 'I5n' },
  { file: 'js/gamen-taikyoku.mjs', from: "  if (ent.kind === 'invite') { inviteJoin(ent.token); return; }", to: '', name: '招待の URL で入らない', only: 'I8' },
  { file: 'js/gamen-core.mjs', from: "case 'invite_gone': return", to: "case 'invite_gone_x': return", name: '切れた招待の字を出さない', only: 'I8' },
];

(async () => {
  LIB = await import(pathToFileURL(path.join(ROOT, 'lib/room-state.mjs')).href);
  const RL = await import(pathToFileURL(path.join(ROOT, 'lib/rules.mjs')).href);
  RULES = RL.rulesOk({ ...RL.defaultRules(4), rate: 100, chip_pt10: 20 }).rules;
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
    const list = MUT.filter((x) => !process.env.MUTONLY || x.name.includes(process.env.MUTONLY));
    for (const m of list) {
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
    console.log(nm + ' 壊し ' + red + '/' + list.length + ' 赤'); code = red === list.length ? 0 : 1;
  }
  await br.close(); srv.close(); process.exit(code);
})();
