// NEARBY v3.6 近くの対局（mahjong_nearby_sadame v3.6 §1・§2・§5 画面）の画面の台。形は gamen_share-e2e.cjs の写し（本物の index.html・taikyoku.html に、ログインと sb()／rpc() だけ差し替えた gamen-core）。
// node gamen_nearby-e2e.cjs <作業木> [--self] [--chromium]・ONLY=H1,R1・MUTONLY=<壊しの名の一部>
// 場所は偽装：navigator.geolocation と navigator.permissions を localStorage の __geo（{perm, code, lat, lng, acc}）で返す。訊いた回数は /__geo に送って数える（頁を移っても残る）。
// 偽の倉庫：mj_read（room.near）・mj_near／mj_near_set／mj_near_off（ctl で返しを差し替え）・mj_room_join（way 'pass'＝番号とパス）・mj_room_create・mj_write（room_share＝部屋なし→shared）。
// 段：H1 granted＝開いた時に1回引いて行（部屋名・持ち主の名・無い名は出さない・［入る］の行き先）／H2 denied＝何も出さず訊かない／H3 prompt＝［近くの対局］だけ・押すまで訊かない→押すと行
//     H4 押して取れない（時間切れ・精度 >100m）・許可なし・上限＝字／H5 一覧が0件＝何も出さない
//     J1 ［入る］→パスだけの画面（題に部屋名）→way 'pass'（番号・パス・部屋名は送らない）→部屋の頁／J2 空・パス違い・止め（HH:MM）・もう出ていない
//     C1 作る（切り替え 既定は入）→作れた画面→場所を置く（小数4桁）／C2 切り替え 切＝訊かない・置かない／C3 部屋なしで作る＝訊かない／C4 置けなかった字は部屋の頁で1回
//     R1 shared の持ち主：出ていない行→［近くの人に出す］→出ている行→［出さない］→出ていない行／R2 出さないの失敗＝消せませんでした（出ている行のまま）
//     R3 出すの失敗（リーグの名・上限・許可なし＝置きに行かない）／R4 入（nyu）＝出ている行だけ・釦なし・出ていない時は行なし／R5 from_share のパスの行＝sharePass／R6 開き直しで倉庫の near を読む
//     S1 部屋なしの持ち主：場所→［共有］（名は秒まで）→置く・部屋の頁に留まる・パスの行／S2 場所が取れない＝共有しない
// 壊し（--self）は配る中身の字を1か所ずつ書き換える（作業木は触らない）・壊す前から赤の物は数えない。
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto'), { pathToFileURL } = require('url');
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
export function sb() { return { auth: { onAuthStateChange() {}, signOut() { return Promise.resolve(); } }, rpc: call,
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
const DB = new Map();   // rid → { kind, name, closed, read_ver, channel_key, st, results, roles, owner, url_token, from_share, near, room_no, pass }
const LOG = [];
const CTL = {};         // dev → { near: [返し…], set: [返し…], off: [返し…], join: [返し…], rooms: [一覧] }
const ctl = (dev) => (CTL[dev] = CTL[dev] || { near: [], set: [], off: [], join: [], rooms: [] });
const clone = (x) => JSON.parse(JSON.stringify(x));
const NOW = () => new Date().toISOString();
const sleep = (ms) => new Promise((s) => setTimeout(s, ms));
const HEX = (s) => crypto.createHash('md5').update(s).digest('hex');
const SHA = (s) => crypto.createHash('sha256').update(s).digest('hex');
const SPASS = (tok) => String(parseInt(SHA(tok + ':p').slice(0, 8), 16) % 10000).padStart(4, '0'); // lib/share-pass.mjs sharePass と同じ式を node で別に
const roleOf = (R, uid) => (uid === R.owner ? 'owner' : R.roles[uid] || null);
let createN = 0;
function mkRoom(rid, { kind = 'shared', closed = false, url_token = null, from_share = false, name, near = false, room_no = null, pass = '1234', roles = { u2: 'nyu' } } = {}) {
  const st = LIB.emptyState(); st.rules = RULES;
  DB.set(rid, { kind, name: name || (kind === 'solo' ? '対局' : '会' + rid), closed, read_ver: 1, channel_key: 'ch-' + rid, st, results: new Map(), roles: { ...roles }, owner: 'u1', url_token, from_share, near, room_no, pass });
}
function mjRead(uid, a) {
  const R = DB.get(a.p_room_id);
  if (!R || !roleOf(R, uid)) return { ok: false, err: 'gone' };
  const args = a.p_args || {};
  if (args.since === R.read_ver) return { ok: true, same: true, read_ver: R.read_ver };
  const o = clone(R.st); delete o.rules; delete o.needs_upload;
  const role = roleOf(R, uid);
  const room = { kind: R.kind, role, owner: role === 'owner', closed: R.closed, rules: RULES, channel_key: R.channel_key,
    url_token: !R.closed && ['owner', 'kan', 'nyu'].includes(role) ? R.url_token : null, from_share: R.from_share, ...(R.kind === 'shared' ? { name: R.name, near: R.near } : {}) };
  return { ok: true, read_ver: R.read_ver, room, st: o, leagues: [] };
}
function mjWrite(uid, a) {
  const R = DB.get(a.p_room_id);
  if (!R || !roleOf(R, uid)) return { ok: false, err: 'gone' };
  if (R.results.has(a.p_op_id)) return clone(R.results.get(a.p_op_id));
  const op = a.p_ops[0] || {};
  if (!a.p_ops.some((x) => x.op === 'room_share')) {
    try { R.st = LIB.applyOps(R.st, a.p_ops, { roomRules: RULES, now: NOW(), role: roleOf(R, uid) === 'owner' ? 'kan' : roleOf(R, uid) }).state; } catch (e) { return { ok: false, err: 'bad', at: 'lib:' + String(e && e.message || e) }; }
    R.read_ver++; const res = { ok: true, read_ver: R.read_ver, results: a.p_ops.map(() => ({})) }; R.results.set(a.p_op_id, res); return res;
  }
  if (R.kind !== 'solo') return { ok: false, err: 'bad', i: 0, at: 'kind' };
  if (!/^[0-9a-f]{32}$/.test(op.url_token || '') || op.url_token_hash !== SHA(op.url_token)) return { ok: false, err: 'bad', i: 0, at: 'shape' };
  Object.assign(R, { kind: 'shared', name: op.name, url_token: op.url_token, from_share: true, channel_key: HEX('ch2' + a.p_room_id), pass: op.pass });
  R.read_ver++;
  const res = { ok: true, read_ver: R.read_ver, results: [{ i: 0, channel_key: R.channel_key }] }; R.results.set(a.p_op_id, res); return res;
}
function rpcOf(uid, fn, args, c) {
  if (fn === 'mj_my_name') return { ok: true, name: '名あり' };
  if (fn === 'mj_link_me') return { ok: true, r: 'none' };
  if (fn === 'mj_my_rooms') return { ok: true, rooms: [] };
  if (fn === 'mj_my_rules') return { ok: true, rules: [] };
  if (fn === 'mj_read') return mjRead(uid, args);
  if (fn === 'mj_write') return mjWrite(uid, args);
  if (fn === 'mj_near') { if (c.near.length) return c.near.shift(); return { ok: true, rooms: clone(c.rooms) }; }
  if (fn === 'mj_near_set' || fn === 'mj_near_off') {
    const q = fn === 'mj_near_set' ? c.set : c.off;
    if (q.length) return q.shift();
    const R = DB.get(args.p_room);
    if (!R || !['owner', 'kan'].includes(roleOf(R, uid))) return { ok: false, err: 'mj_role', need: 'kan' };
    if (R.kind !== 'shared') return { ok: false, err: 'bad', what: 'kind' };
    R.near = fn === 'mj_near_set'; R.read_ver++; return { ok: true, v: R.read_ver };
  }
  if (fn === 'mj_room_join') {
    if (c.join.length) return c.join.shift();
    if (args.p_way !== 'pass') return { ok: false, err: 'stub', what: 'way' };
    if (!/^[0-9]{8}$/.test(args.p_room_no || '') || args.p_key !== null || args.p_name !== null) return { ok: false, err: 'bad', what: 'room_no' };
    const E = [...DB.entries()].find(([, x]) => x.room_no === args.p_room_no && x.near && !x.closed);
    if (!E) return { ok: false, err: 'gone' };
    if (E[1].pass !== args.p_pass) return { ok: false, err: 'wrong' };
    E[1].roles[uid] = 'nyu';
    return { ok: true, room_id: E[0], name: E[1].name, role: 'nyu', channel_key: E[1].channel_key };
  }
  if (fn === 'mj_room_create') {
    const rid = 'cr' + (++createN), solo = !args.p_name;
    mkRoom(rid, { kind: solo ? 'solo' : 'shared', name: args.p_name || '対局', pass: args.p_pass, roles: {} });
    DB.get(rid).owner = uid;
    return { ok: true, room_id: rid, kind: solo ? 'solo' : 'shared', channel_key: 'ch-' + rid };
  }
  return { ok: false, err: 'stub' };
}
const srv = http.createServer(async (q, r) => {
  let u = decodeURIComponent(q.url.split('?')[0]);
  if (u === '/__geo') { const dev = new URL(q.url, 'http://x').searchParams.get('dev'); LOG.push({ dev, fn: 'geo', t: Date.now() }); r.writeHead(204); r.end(); return; }
  if (u === '/__rpc') {
    let body = ''; try { for await (const ch of q) body += ch; } catch (_) { return; }
    const { fn, args, dev, uid } = JSON.parse(body);
    const e = { dev, fn, args: clone(args || {}), t: Date.now() }; LOG.push(e);
    e.res = rpcOf(uid, fn, args || {}, ctl(dev));
    r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify({ data: e.res, error: null, status: 200 })); return;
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
    for (const x of [mutate, ...(mutate.also || [])]) {
      if (!b.includes(x.from)) { console.log('✗ 壊しの字が無い ' + x.from); process.exit(2); }
      b = b.replace(x.from, () => x.to);
    }
  }
  r.writeHead(200, { 'content-type': MT[ext] || 'text/plain' }); r.end(b);
});

async function run(br, port) {
  let pass = 0, fail = 0; const bad = [];
  const ok = (name, c, info) => { if (c) pass++; else { fail++; bad.push(name + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 300) : '')); } };
  DB.clear(); LOG.length = 0; createN = 0; for (const k of Object.keys(CTL)) delete CTL[k];
  const ctxs = [];
  const G_OK = { perm: 'granted', lat: 35.681236, lng: 139.767125, acc: 20 };
  /* geo＝偽の場所（localStorage の __geo・試しの中で setGeo で替える）。rows＝控えの行（無ければ空） */
  const device = async (dev, uid, { geo = G_OK, rows = [], url } = {}) => {
    const ctx = await br.newContext({ viewport: { width: 390, height: 844 } }); ctxs.push(ctx);
    const seedLs = { ['mj-rooms:' + uid]: rows, __geo: geo };
    await ctx.addInitScript(([dev, uid, s]) => {
      window.__dev = dev; window.__uid = uid;
      if (!localStorage.getItem('__seeded')) { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)); localStorage.setItem('__seeded', '1'); }
      const G = () => { try { return JSON.parse(localStorage.getItem('__geo')) || {}; } catch { return {}; } };
      const geo = { getCurrentPosition(okf, errf) {
        fetch('/__geo?dev=' + encodeURIComponent(dev)).catch(() => {});
        const g = G();
        setTimeout(() => { if (g.code) errf({ code: g.code }); else okf({ coords: { latitude: g.lat, longitude: g.lng, accuracy: g.acc } }); }, 30);
      } };
      try { Object.defineProperty(navigator, 'geolocation', { value: geo, configurable: true }); } catch (_) { /* 無い */ }
      try { Object.defineProperty(navigator, 'permissions', { value: { query: async (x) => ({ state: x && x.name === 'geolocation' ? (G().perm || 'prompt') : 'denied' }) }, configurable: true }); } catch (_) { /* 無い */ }
      try { Object.defineProperty(navigator, 'share', { value: undefined, configurable: true }); } catch (_) { /* 写す道 */ }
    }, [dev, uid, seedLs]);
    const pg = await ctx.newPage(); pg.setDefaultTimeout(SELF ? 6000 : 15000);
    pg.on('pageerror', (e) => bad.push('頁の例外 ' + dev + ': ' + String(e.message || e).slice(0, 200)));
    pg.__url = url || `http://127.0.0.1:${port}/index.html`;
    return { pg, ctx };
  };
  const setGeo = (pg, g) => pg.evaluate((x) => localStorage.setItem('__geo', JSON.stringify(x)), g);
  const txt = (pg, s) => pg.evaluate((x) => { const e = document.querySelector(x); return e ? e.textContent : null; }, s);
  const has = async (pg, s) => !!(await pg.$(s));
  const shown = (pg, s) => pg.evaluate((x) => { const e = document.querySelector(x); return !!e && !e.closest('[hidden]') && !e.hidden && e.getBoundingClientRect().height > 0; }, s);
  const calls = (dev, fn) => LOG.filter((x) => x.dev === dev && x.fn === fn);
  const geoN = (dev) => calls(dev, 'geo').length;
  const waitFor = async (fn, ms, step = 50) => { const t0 = Date.now(); for (;;) { if (await fn()) return Date.now() - t0; if (Date.now() - t0 > ms) return -1; await sleep(step); } };
  const box = (pg, s) => pg.evaluate((x) => { const e = document.querySelector(x); if (!e) return null; const b = e.getBoundingClientRect(); return { h: Math.round(b.height), f: getComputedStyle(e).fontSize }; }, s);
  const goHome = async (pg) => { await pg.goto(`http://127.0.0.1:${port}/index.html`); await pg.waitForSelector('#btnOut'); await sleep(600); };
  const open = async (pg, url, sel) => { await pg.goto(url); await pg.waitForSelector(sel); await sleep(400); };
  const roomUrl = (rid) => `http://127.0.0.1:${port}/taikyoku.html?room=${rid}`;
  const shares = (dev) => calls(dev, 'mj_write').filter((x) => (x.args.p_ops || []).some((o) => o.op === 'room_share'));
  const only = process.env.ONLY || '';
  const want = (k) => !only || only.split(',').includes(k);
  const step = async (k, f) => { if (!want(k)) return; try { await f(); } catch (e) { fail++; bad.push('止まった(' + k + ') ' + String(e && e.message || e).split('\n')[0].slice(0, 300)); } finally { for (const c of ctxs.splice(0)) await c.close().catch(() => {}); } };
  const ROWS = [{ room_no: '12345678', name: '金曜の会', owner_name: '山田' }, { room_no: '00000042', name: '<b>x</b>', owner_name: null }];
  const SH = (rid, x = {}) => ({ room_id: rid, kind: 'shared', name: '会' + rid, role: 'kan', owner: true, rules: RULES, channel_key: 'ch-' + rid, at: 1, ...x });
  const SOLO = (rid) => ({ room_id: rid, kind: 'solo', name: '対局', role: 'kan', owner: true, rules: RULES, channel_key: null, at: 1 });
  try {
    await step('H1', async () => {
      const A = await device('H1', 'u1'); ctl('H1').rooms = ROWS;
      await goHome(A.pg);
      await waitFor(async () => (await has(A.pg, '#hNear .h-card')), 4000);
      ok('H1 granted＝開いた時に場所を1回・mj_near を1回（小数4桁）', geoN('H1') === 1 && calls('H1', 'mj_near').length === 1 && calls('H1', 'mj_near')[0].args.p_lat === 35.6812 && calls('H1', 'mj_near')[0].args.p_lng === 139.7671, calls('H1', 'mj_near').map((x) => x.args));
      const rows = await A.pg.evaluate(() => [...document.querySelectorAll('#hNear .h-card')].map((c) => ({ r: c.querySelector('.h-r') && c.querySelector('.h-r').textContent, m: c.querySelector('.h-m') && c.querySelector('.h-m').textContent, go: c.querySelector('.h-go') && c.querySelector('.h-go').textContent, href: c.querySelector('a').getAttribute('href') })));
      ok('H1 題「近くの対局」', (await txt(A.pg, '#hNear .h-conts-t')) === '近くの対局');
      ok('H1 行＝部屋名・持ち主の名・［入る］', rows[0] && rows[0].r === '金曜の会' && rows[0].m === '山田' && rows[0].go === '入る', rows);
      ok('H1 持ち主の名が無い行は名を出さない・部屋名は字のまま（HTML にしない）', rows[1] && rows[1].r === '<b>x</b>' && rows[1].m === null, rows[1]);
      ok('H1 ［入る］の行き先＝番号と部屋名', rows[0] && rows[0].href === '/taikyoku.html?near=12345678&nn=' + encodeURIComponent('金曜の会'), rows[0] && rows[0].href);
      const p = await A.pg.evaluate(() => { const n = document.getElementById('hNear'), c = n && n.nextElementSibling; return n && c ? { order: !!(n.compareDocumentPosition(document.getElementById('hConts') || c) & 4) } : null; });
      ok('H1 続きの部屋の上に出す', p && p.order, p);
    });
    await step('H2', async () => {
      const A = await device('H2', 'u1', { geo: { ...G_OK, perm: 'denied' } }); ctl('H2').rooms = ROWS;
      await goHome(A.pg); await sleep(500);
      ok('H2 denied＝訊かない・引かない・何も出さない', geoN('H2') === 0 && calls('H2', 'mj_near').length === 0 && !(await shown(A.pg, '#hNear')), [geoN('H2'), await txt(A.pg, '#hNear')]);
    });
    await step('H3', async () => {
      const A = await device('H3', 'u1', { geo: { ...G_OK, perm: 'prompt' } }); ctl('H3').rooms = ROWS;
      await goHome(A.pg); await sleep(500);
      ok('H3 prompt＝［近くの対局］だけ・自動で訊かない', geoN('H3') === 0 && calls('H3', 'mj_near').length === 0 && (await txt(A.pg, '#hNearAsk')) === '近くの対局' && !(await has(A.pg, '#hNear .h-card')), [geoN('H3'), await txt(A.pg, '#hNear')]);
      await A.pg.click('#hNearAsk');
      await waitFor(async () => (await has(A.pg, '#hNear .h-card')), 4000);
      ok('H3 押すと訊いて引く→行・釦は消える', geoN('H3') === 1 && calls('H3', 'mj_near').length === 1 && (await A.pg.$$('#hNear .h-card')).length === 2 && !(await has(A.pg, '#hNearAsk')), geoN('H3'));
    });
    await step('H4', async () => {
      const A = await device('H4', 'u1', { geo: { perm: 'prompt', code: 3 } });
      await goHome(A.pg);
      await A.pg.click('#hNearAsk'); await A.pg.waitForSelector('.h-near-e');
      ok('H4 時間切れ＝「場所が取れませんでした。もう一度押してください。」・引かない・釦は残る', (await txt(A.pg, '.h-near-e')) === '場所が取れませんでした。もう一度押してください。' && calls('H4', 'mj_near').length === 0 && (await has(A.pg, '#hNearAsk')), await txt(A.pg, '.h-near-e'));
      await setGeo(A.pg, { ...G_OK, perm: 'prompt', acc: 150 });
      await A.pg.click('#hNearAsk'); await sleep(500);
      ok('H4 精度 150m＝送らない・同じ字', calls('H4', 'mj_near').length === 0 && (await txt(A.pg, '.h-near-e')) === '場所が取れませんでした。もう一度押してください。', await txt(A.pg, '.h-near-e'));
      await setGeo(A.pg, { perm: 'prompt', code: 1 });
      await A.pg.click('#hNearAsk'); await sleep(500);
      ok('H4 許可なし＝「位置の使用が許可されていません。」・釦を下げる', (await txt(A.pg, '.h-near-e')) === '位置の使用が許可されていません。' && !(await has(A.pg, '#hNearAsk')), await txt(A.pg, '#hNear'));
      const B = await device('H4b', 'u1', { geo: { ...G_OK, perm: 'prompt' } }); ctl('H4b').near = [{ ok: false, err: 'busy', what: 'user' }];
      await goHome(B.pg);
      await B.pg.click('#hNearAsk'); await B.pg.waitForSelector('.h-near-e');
      ok('H4 上限（busy）＝「少し待ってから押してください。」', (await txt(B.pg, '.h-near-e')) === '少し待ってから押してください。', await txt(B.pg, '.h-near-e'));
      const C = await device('H4c', 'u1'); ctl('H4c').near = [{ ok: false, err: 'busy', what: 'user' }];
      await goHome(C.pg); await waitFor(async () => calls('H4c', 'mj_near').length > 0, 3000); await sleep(400);
      ok('H4 自分で引いた（granted）時の失敗は字を出さない', !(await has(C.pg, '.h-near-e')), await txt(C.pg, '#hNear'));
    });
    await step('H5', async () => {
      const A = await device('H5', 'u1');
      await goHome(A.pg); await waitFor(async () => calls('H5', 'mj_near').length > 0, 3000); await sleep(400);
      ok('H5 一覧0件＝何も出さない', !(await shown(A.pg, '#hNear')), await txt(A.pg, '#hNear'));
    });
    await step('J1', async () => {
      mkRoom('j1', { near: true, room_no: '12345678', name: '金曜の会', pass: '4321' });
      const A = await device('J1', 'u3'); ctl('J1').rooms = [ROWS[0]];
      await goHome(A.pg); await A.pg.waitForSelector('#hNear .h-card a');
      await A.pg.click('#hNear .h-card a');
      await A.pg.waitForSelector('#vNearJoin:not([hidden])');
      ok('J1 ［入る］→パスだけの画面・題に部屋名・部屋名の欄なし', (await txt(A.pg, '#title')) === '金曜の会' && (await shown(A.pg, '#nPass')) && !(await shown(A.pg, '#jName')) && !(await shown(A.pg, '#cName')), await txt(A.pg, '#title'));
      const bx = await box(A.pg, '#nPass');
      ok('J1 パスの欄は 16px 以上（iPhone の拡大）', bx && parseFloat(bx.f) >= 16, bx);
      await A.pg.fill('#nPass', '４３２１'); await A.pg.click('#btnNearJoin');
      await A.pg.waitForSelector('#vRoom:not([hidden])');
      const j = calls('J1', 'mj_room_join');
      ok('J1 way pass・番号・パス（全角も数字に）・部屋名と鍵は送らない・1回', j.length === 1 && j[0].args.p_way === 'pass' && j[0].args.p_room_no === '12345678' && j[0].args.p_pass === '4321' && j[0].args.p_key === null && j[0].args.p_name === null, j.map((x) => x.args));
      const u = await A.pg.evaluate(() => location.search);
      ok('J1 入った後は部屋の頁（?room=j1）', u.includes('room=j1'), u);
    });
    await step('J2', async () => {
      mkRoom('j2', { near: true, room_no: '22222222', name: '会J2', pass: '1111' });
      const A = await device('J2', 'u3', { url: `http://127.0.0.1:${port}/taikyoku.html?near=22222222&nn=${encodeURIComponent('会J2')}` });
      await open(A.pg, A.pg.__url, '#vNearJoin:not([hidden])');
      await A.pg.click('#btnNearJoin');
      ok('J2 空＝「パスを入れてください。」・送らない', (await txt(A.pg, '#nErr')) === 'パスを入れてください。' && calls('J2', 'mj_room_join').length === 0, await txt(A.pg, '#nErr'));
      await A.pg.fill('#nPass', '9999'); await A.pg.click('#btnNearJoin'); await waitFor(async () => (await txt(A.pg, '#nErr')) !== '', 3000);
      ok('J2 パス違い＝「パスが違います。」・画面のまま', (await txt(A.pg, '#nErr')) === 'パスが違います。' && (await shown(A.pg, '#vNearJoin')), await txt(A.pg, '#nErr'));
      const until = new Date(2026, 0, 1, 9, 5).toISOString();
      ctl('J2').join = [{ ok: false, err: 'locked', until }];
      await A.pg.click('#btnNearJoin'); await sleep(400);
      ok('J2 止め＝「しばらく入れません。09:05 から入れます。」', (await txt(A.pg, '#nErr')) === 'しばらく入れません。09:05 から入れます。', await txt(A.pg, '#nErr'));
      ctl('J2').join = [{ ok: false, err: 'gone' }];
      await A.pg.click('#btnNearJoin'); await sleep(400);
      ok('J2 もう出ていない＝「この部屋はもう近くに出ていません。ホームに戻ってください。」', (await txt(A.pg, '#nErr')) === 'この部屋はもう近くに出ていません。ホームに戻ってください。', await txt(A.pg, '#nErr'));
      const B = await device('J2b', 'u3', { url: `http://127.0.0.1:${port}/taikyoku.html?near=1234&nn=x` });
      await B.pg.goto(B.pg.__url); await sleep(800);
      ok('J2 番号が8桁でない＝パスの画面を出さない', !(await shown(B.pg, '#vNearJoin')));
    });
    const toCreate = async (pg, kind) => {
      await open(pg, `http://127.0.0.1:${port}/taikyoku.html`, '#vChoose:not([hidden])');
      if (kind === 'solo') { await pg.click('#btnStart'); } else { await pg.fill('#cName', '土曜の会'); await pg.fill('#cPass', '5678'); await pg.click('#goRules'); }
      await pg.waitForSelector('#vRules:not([hidden])');
    };
    await step('C1', async () => {
      const A = await device('C1', 'u1');
      await toCreate(A.pg, 'shared');
      ok('C1 切り替え［近くの人に出す］は既定で入', (await A.pg.getAttribute('#cNear', 'aria-checked')) === 'true');
      ok('C1 ルールの頁までは場所を訊かない', geoN('C1') === 0, geoN('C1'));
      await A.pg.click('#btnCreate');
      await A.pg.waitForSelector('#vMade:not([hidden])');
      await waitFor(async () => calls('C1', 'mj_near_set').length > 0, 4000);
      const s = calls('C1', 'mj_near_set');
      ok('C1 作った部屋に場所を置く（小数4桁・1回）', s.length === 1 && s[0].args.p_room === 'cr1' && s[0].args.p_lat === 35.6812 && s[0].args.p_lng === 139.7671 && geoN('C1') === 1, s.map((x) => x.args));
      ok('C1 作れた画面を先に出す（場所を待たない）', (await shown(A.pg, '#vMade')));
      await A.pg.click('#btnToRoom'); await A.pg.waitForSelector('#rNear');
      ok('C1 部屋の頁＝「近くの人に出ています」＋［出さない］', ((await txt(A.pg, '#rNear')) || '').startsWith('近くの人に出ています') && (await has(A.pg, '#rNearOff')), await txt(A.pg, '#rNear'));
    });
    await step('C2', async () => {
      const A = await device('C2', 'u1');
      await open(A.pg, `http://127.0.0.1:${port}/taikyoku.html`, '#vChoose:not([hidden])');
      await A.pg.click('#cNear');
      ok('C2 切り替えを押すと切', (await A.pg.getAttribute('#cNear', 'aria-checked')) === 'false');
      await A.pg.fill('#cName', '日曜の会'); await A.pg.fill('#cPass', '5678'); await A.pg.click('#goRules');
      await A.pg.waitForSelector('#vRules:not([hidden])');
      await A.pg.click('#btnCreate'); await A.pg.waitForSelector('#vMade:not([hidden])'); await sleep(500);
      ok('C2 切＝場所を訊かない・置かない', geoN('C2') === 0 && calls('C2', 'mj_near_set').length === 0, [geoN('C2'), calls('C2', 'mj_near_set').length]);
    });
    await step('C3', async () => {
      const A = await device('C3', 'u1');
      await toCreate(A.pg, 'solo');
      await A.pg.click('#btnCreate'); await A.pg.waitForSelector('#vRoom:not([hidden])'); await sleep(500);
      ok('C3 部屋なしで作る＝場所を訊かない・置かない', calls('C3', 'mj_room_create').length === 1 && geoN('C3') === 0 && calls('C3', 'mj_near_set').length === 0, [geoN('C3'), calls('C3', 'mj_near_set').length]);
    });
    await step('C4', async () => {
      const A = await device('C4', 'u1', { geo: { perm: 'prompt', code: 1 } });
      await toCreate(A.pg, 'shared');
      await A.pg.click('#btnCreate'); await A.pg.waitForSelector('#vMade:not([hidden])'); await sleep(400);
      await A.pg.click('#btnToRoom'); await A.pg.waitForSelector('#rNear');
      ok('C4 許可なし＝置かない・部屋の頁に出ていない行＋字を1回', calls('C4', 'mj_near_set').length === 0 && (await has(A.pg, '#rNearOn')) && ((await A.pg.evaluate(() => document.body.innerText)) || '').includes('位置の使用が許可されていません。'), await txt(A.pg, '#rNear'));
    });
    await step('R1', async () => {
      mkRoom('r1');
      const A = await device('R1', 'u1', { rows: [SH('r1')] });
      await open(A.pg, roomUrl('r1'), '#rNear');
      const b = await box(A.pg, '#rNearOn');
      ok('R1 出ていない行＝「近くの人には出ていません」＋［近くの人に出す］（14px・高さ36）', ((await txt(A.pg, '#rNear')) || '').startsWith('近くの人には出ていません') && (await txt(A.pg, '#rNearOn')) === '近くの人に出す' && b && b.h === 36 && b.f === '14px', [await txt(A.pg, '#rNear'), b]);
      await A.pg.evaluate(() => { const x = document.getElementById('rNearOn'); x.click(); x.click(); });
      await A.pg.waitForSelector('#rNearOff');
      ok('R1 押す→場所を置く（2度押しでも1回）→「近くの人に出ています」＋［出さない］', calls('R1', 'mj_near_set').length === 1 && calls('R1', 'mj_near_set')[0].args.p_room === 'r1' && ((await txt(A.pg, '#rNear')) || '').startsWith('近くの人に出ています') && DB.get('r1').near === true, calls('R1', 'mj_near_set').length);
      await A.pg.click('#rNearOff'); await A.pg.waitForSelector('#rNearOn');
      ok('R1 ［出さない］→mj_near_off→出ていない行', calls('R1', 'mj_near_off').length === 1 && DB.get('r1').near === false && !(await has(A.pg, '#rNearMsg')), await txt(A.pg, '#rNear'));
    });
    await step('R2', async () => {
      mkRoom('r2', { near: true });
      const A = await device('R2', 'u1', { rows: [SH('r2')] });
      await open(A.pg, roomUrl('r2'), '#rNearOff');
      ctl('R2').off = [{ ok: false, err: 'server' }];
      await A.pg.click('#rNearOff'); await A.pg.waitForSelector('#rNearMsg');
      ok('R2 出さないの失敗＝「消せませんでした。もう一度押してください。」・出ている行のまま', (await txt(A.pg, '#rNearMsg')) === '消せませんでした。もう一度押してください。' && (await has(A.pg, '#rNearOff')), [await txt(A.pg, '#rNear'), await txt(A.pg, '#rNearMsg')]);
    });
    await step('R3', async () => {
      mkRoom('r3');
      const A = await device('R3', 'u1', { rows: [SH('r3')] });
      await open(A.pg, roomUrl('r3'), '#rNearOn');
      ctl('R3').set = [{ ok: false, err: 'bad', what: 'league' }, { ok: false, err: 'busy', what: 'user' }];
      await A.pg.click('#rNearOn'); await A.pg.waitForSelector('#rNearMsg');
      ok('R3 リーグの名＝「この部屋は近くの人に出せません（部屋名を変えると出せます）。」・出ていない行', (await txt(A.pg, '#rNearMsg')) === 'この部屋は近くの人に出せません（部屋名を変えると出せます）。' && (await has(A.pg, '#rNearOn')), await txt(A.pg, '#rNearMsg'));
      await A.pg.click('#rNearOn'); await waitFor(async () => (await txt(A.pg, '#rNearMsg')) === '少し待ってから押してください。', 3000);
      ok('R3 上限＝「少し待ってから押してください。」', (await txt(A.pg, '#rNearMsg')) === '少し待ってから押してください。', await txt(A.pg, '#rNearMsg'));
      await setGeo(A.pg, { perm: 'granted', code: 1 });
      const n0 = calls('R3', 'mj_near_set').length;
      await A.pg.click('#rNearOn'); await waitFor(async () => (await txt(A.pg, '#rNearMsg')) === '位置の使用が許可されていません。', 3000);
      ok('R3 許可なし＝置きに行かない・字', calls('R3', 'mj_near_set').length === n0 && (await txt(A.pg, '#rNearMsg')) === '位置の使用が許可されていません。', await txt(A.pg, '#rNearMsg'));
    });
    await step('R4', async () => {
      mkRoom('r4', { near: true }); mkRoom('r4b');
      const A = await device('R4', 'u2', { rows: [SH('r4', { role: 'nyu', owner: false }), SH('r4b', { role: 'nyu', owner: false })] });
      await open(A.pg, roomUrl('r4'), '#rNear');
      ok('R4 入（nyu）＝「近くの人に出ています」だけ・釦なし', (await txt(A.pg, '#rNear')) === '近くの人に出ています' && !(await has(A.pg, '#rNear button')), await A.pg.evaluate(() => document.getElementById('rNear').innerHTML));
      await open(A.pg, roomUrl('r4b'), '#vRoom .r-top');
      ok('R4 入で出ていない＝行なし', !(await has(A.pg, '#rNear')));
    });
    await step('R5', async () => {
      const tok = HEX('r5tok');
      mkRoom('r5', { near: true, from_share: true, url_token: tok });
      const A = await device('R5', 'u1', { rows: [SH('r5', { token: tok, from_share: true })] });
      await open(A.pg, roomUrl('r5'), '#rNearOff');
      await waitFor(async () => ((await txt(A.pg, '#rNear')) || '').includes('パス'), 3000);
      ok('R5 ［共有］の部屋＝「近くの人に出ています　パス NNNN」（sharePass と同じ）', ((await txt(A.pg, '#rNear')) || '').startsWith('近くの人に出ています　パス ' + SPASS(tok)), [await txt(A.pg, '#rNear'), SPASS(tok)]);
      mkRoom('r5b', { near: true });
      const B = await device('R5b', 'u1', { rows: [SH('r5b', { token: HEX('r5b') })] });
      await open(B.pg, roomUrl('r5b'), '#rNearOff');
      ok('R5 名前とパスを決めた部屋＝パスを出さない', !((await txt(B.pg, '#rNear')) || '').includes('パス'), await txt(B.pg, '#rNear'));
    });
    await step('R6', async () => {
      mkRoom('r6');
      const A = await device('R6', 'u1', { rows: [SH('r6')] });
      await open(A.pg, roomUrl('r6'), '#rNearOn');
      DB.get('r6').near = true; DB.get('r6').read_ver++;
      await open(A.pg, roomUrl('r6'), '#rNearOff');
      ok('R6 開き直し＝倉庫の near を読む（他の端末が出した）', ((await txt(A.pg, '#rNear')) || '').startsWith('近くの人に出ています'), await txt(A.pg, '#rNear'));
    });
    await step('S1', async () => {
      mkRoom('s1', { kind: 'solo' });
      const A = await device('S1', 'u1', { rows: [SOLO('s1')] });
      await open(A.pg, roomUrl('s1'), '#rNearOn');
      ok('S1 部屋なしの持ち主＝「近くの人には出ていません」＋［近くの人に出す］', ((await txt(A.pg, '#rNear')) || '').startsWith('近くの人には出ていません'), await txt(A.pg, '#rNear'));
      await A.pg.click('#rNearOn');
      await waitFor(async () => ((await txt(A.pg, '#rNear')) || '').includes('パス'), 6000);
      const w = shares('S1'), op = w[0] && w[0].args.p_ops[0], g = calls('S1', 'geo')[0], st = calls('S1', 'mj_near_set');
      ok('S1 場所→［共有］の順（共有は1回）', w.length === 1 && g && g.t <= w[0].t, [w.length, g && g.t, w[0] && w[0].t]);
      ok('S1 共有の名は秒まで「対局 Y/M/D H:MM:SS」', op && /^対局 \d{4}\/\d{1,2}\/\d{1,2} \d{1,2}:\d{2}:\d{2}$/.test(op.name), op && op.name);
      ok('S1 共有の後に場所を置く（1回）', st.length === 1 && st[0].args.p_room === 's1' && st[0].t >= w[0].t, st.map((x) => x.args));
      ok('S1 部屋の頁に留まる（「部屋ができた」へ飛ばない）・パスの行＝sharePass', !(await shown(A.pg, '#vMade')) && op && ((await txt(A.pg, '#rNear')) || '').startsWith('近くの人に出ています　パス ' + SPASS(op.url_token)), await txt(A.pg, '#rNear'));
    });
    await step('S2', async () => {
      mkRoom('s2', { kind: 'solo' });
      const A = await device('S2', 'u1', { rows: [SOLO('s2')], geo: { perm: 'prompt', code: 3 } });
      await open(A.pg, roomUrl('s2'), '#rNearOn');
      await A.pg.click('#rNearOn'); await A.pg.waitForSelector('#rNearMsg');
      ok('S2 場所が取れない＝共有しない・置かない・字・部屋なしのまま', shares('S2').length === 0 && calls('S2', 'mj_near_set').length === 0 && (await txt(A.pg, '#rNearMsg')) === '場所が取れませんでした。もう一度押してください。' && DB.get('s2').kind === 'solo', await txt(A.pg, '#rNearMsg'));
    });
  } catch (e) { fail++; bad.push('止まった: ' + String(e.message || e).split('\n').slice(0, 6).join(' | ')); }
  for (const c of ctxs) await c.close().catch(() => {});
  return { pass, fail, bad };
}

const GH = 'js/gamen-home.mjs', GR = 'js/gamen-room.mjs', GT = 'js/gamen-taikyoku.mjs', NL = 'lib/near.mjs';
const MUT = [
  { file: GH, from: "  if (st === 'denied') { nearRows = null; nearAsk = false; nearPaint(); return; }", to: '', name: 'denied でも引く', only: 'H2' },
  { file: GH, from: "  nearAsk = true; nearPaint(); // prompt・不明＝自動で訊かない", to: "  nearPull(uid, false);", name: 'prompt で自動で訊く', only: 'H3' },
  { file: GH, from: "(r.owner_name ? '<span class=\"h-m nm5\" title=\"' + esc(r.owner_name) + '\">' + esc(r.owner_name) + '</span>' : '')", to: "('<span class=\"h-m\">' + r.owner_name + '</span>')", name: '持ち主の名が無くても出す', only: 'H1' },
  { file: GH, from: "<span class=\"h-r\">' + esc(r.name) + '</span>'", to: "<span class=\"h-r\">' + r.name + '</span>'", name: '部屋名を HTML にする', only: 'H1' },
  { file: GH, from: "nearMsg = ask ? nearErr(pos) : '';", to: "nearMsg = nearErr(pos);", also: [{ from: "nearMsg = ask ? (nearErr(res) || errText(res)) : '';", to: "nearMsg = nearErr(res) || errText(res);" }], name: '自分で引いた時も字を出す', only: 'H4' },
  { file: GH, from: "nearAsk = pos.err !== 'denied';", to: 'nearAsk = true;', name: '許可なしでも釦を残す', only: 'H4' },
  { file: GH, from: "const rows = nearUid && Array.isArray(nearRows) ? nearRows : [];", to: "const rows = nearUid && Array.isArray(nearRows) ? nearRows : [];\n  if (!rows.length && !nearAsk && !nearMsg) { box.innerHTML = '<p class=\"h-conts-t\">近くの対局</p>'; box.hidden = false; return; }", name: '0件でも題を出す', only: 'H5' },
  { file: NL, from: 'c.accuracy > ACC_MAX', to: 'c.accuracy > 1000', name: '精度 150m を送る', only: 'H4' },
  { file: GT, from: "p_way: 'pass', p_room_no: nearQ.no, p_key: null, p_pass: pass, p_name: null", to: "p_way: 'pass', p_room_no: nearQ.no, p_key: null, p_pass: pass, p_name: nearQ.name", name: '部屋名も送る', only: 'J1' },
  { file: GT, from: "const pass = $('nPass').value.normalize('NFKC').trim();", to: "const pass = $('nPass').value.trim();", name: '全角のパスを数字にしない', only: 'J1' },
  { file: GT, from: "  if (res.err === 'wrong') return 'パスが違います。';\n", to: '', name: 'パス違いの字を出さない', only: 'J2' },
  { file: GT, from: "String(new Date(res.until).getHours()).padStart(2, '0')", to: "String(new Date(res.until).getHours())", name: '止めの時を0で埋めない', only: 'J2' },
  { file: GT, from: "if (/^[0-9]{8}$/.test(q.get('near') || ''))", to: "if (q.get('near'))", name: '8桁でない番号でもパスの画面', only: 'J2' },
  { file: 'taikyoku.html', from: 'id="cNear" aria-checked="true"', to: 'id="cNear" aria-checked="false"', name: '切り替えの既定を切', only: 'C1' },
  { file: GT, from: "const posP = makeKind === 'shared' && $('cNear').getAttribute('aria-checked') === 'true' ? getPos() : null;", to: "const posP = getPos();", name: '切でも部屋なしでも場所を訊く', only: 'C2,C3' },
  { file: GT, from: "if (!note && nearAfter && nearAfter.rid === roomId) { note = nearAfter.msg; nearAfter = null; }", to: '', name: '置けなかった字を部屋の頁に出さない', only: 'C4' },
  { file: GR, from: "if (nearWait || !nearCtl) return;", to: 'if (!nearCtl) return;', name: '押している間も送る（2度押しで2回）', only: 'R1' },
  { file: GR, from: "    if (r && r.ok) nearNow = k !== 'off';\n", to: '', name: '通った後に行を替えない', only: 'R1' },
  { file: GT, from: "  return { ok: false, msg: '消せませんでした。もう一度押してください。' };", to: "  return { ok: true };", name: '消せない時も消えたと見せる', only: 'R2' },
  { file: GT, from: "if (res.err === 'bad' && (res.what === 'league' || res.at === 'league')) return", to: "if (false) return", name: 'リーグの名の字を出さない', only: 'R3' },
  { file: GT, from: "  if (!pos.ok) return { ok: false, msg: nearErr(pos) };\n  if (room.kind !== 'solo')", to: "  if (room.kind !== 'solo')", name: '場所が取れなくても置く・共有する', only: 'R3,S2' },
  { file: GR, from: "line = '<span>近くの人に出ています' + (room.from_share === true && nearPass ? '　パス ' + esc(nearPass) : '') + '</span>' + (nearMine() ? b('rNearOff', '出さない') : '');", to: "line = '<span>近くの人に出ています' + (room.from_share === true && nearPass ? '　パス ' + esc(nearPass) : '') + '</span>' + b('rNearOff', '出さない');", name: '入（nyu）にも［出さない］', only: 'R4' },
  { file: GR, from: "else if (nearNow === false && nearMine())", to: 'else if (nearNow === false)', name: '入（nyu）にも［近くの人に出す］', only: 'R4' },
  { file: GR, from: "(room.from_share === true && nearPass ? '　パス '", to: "(nearPass ? '　パス '", also: [{ from: "if (room.from_share === true && typeof room.token === 'string'", to: "if (typeof room.token === 'string'" }], name: '名前とパスを決めた部屋にもパスを出す', only: 'R5' },
  { file: GR, from: "if (typeof r.near === 'boolean' && r.near !== nearNow) { nearNow = r.near; nearPaint(); }", to: "if (typeof r.near === 'boolean' && nearNow === null) { nearNow = false; nearPaint(); }", name: '倉庫の near を読まない', only: 'R6,R4,R2' },
  { file: GT, from: 'name: near ? shareNameSec(new Date()) : shareName(new Date())', to: 'name: shareName(new Date())', name: '近くに出す共有の名を分までにする', only: 'S1' },
  { file: GT, from: '    if (near) return true;\n', to: '', name: '共有の後に「部屋ができた」へ飛ぶ', only: 'S1' },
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
