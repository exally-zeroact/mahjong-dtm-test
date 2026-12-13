// SHARE v2.1 部屋なしの対局でも［共有］→QR・URL（share_sadame v2.1 §2・§4 e2e・WebKit）。台は gamen_id-e2e.cjs の写し（本物の taikyoku.html に、ログインと sb()／rpc() だけ差し替えた gamen-core）。
// node gamen_share-e2e.cjs <作業木> [--self] [--chromium]・ONLY=S1,S2・MUTONLY=<壊しの名の一部>
// 偽の倉庫：mj_read（room.kind・name・url_token（役のある人・開いた部屋だけ）・from_share）・mj_write（room_share＝形と hash を確かめる・ctl で返しを差し替え）。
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
const DB = new Map();   // rid → { kind, name, closed, read_ver, channel_key, st, results, roles, owner, url_token, from_share }
const LOG = [];
const CTL = {};         // dev → { share: [返し…]（room_share の差し替え・'net'＝返事なし）, writeDelay: ms }
const ctl = (dev) => (CTL[dev] = CTL[dev] || { share: [], writeDelay: 0 });
const clone = (x) => JSON.parse(JSON.stringify(x));
const NOW = () => new Date().toISOString();
const sleep = (ms) => new Promise((s) => setTimeout(s, ms));
const J = (x) => JSON.stringify(x);
const HEX = (s) => crypto.createHash('md5').update(s).digest('hex');   // 決まった hex 32（試しの token）
const SHA = (s) => crypto.createHash('sha256').update(s).digest('hex');
const roleOf = (R, uid) => (uid === R.owner ? 'owner' : R.roles[uid] || null);
const TODAY = (() => { const d = new Date(), p = (n) => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); })();
function mkRoom(rid, { kind = 'shared', closed = false, url_token = null, from_share = false, name, table = false, leagues = [] } = {}) {
  let st = LIB.emptyState(); st.rules = RULES;
  if (table) { const x = LIB.applyOps(st, [{ op: 'session_add', session_id: 's-' + rid, date: TODAY, rate: 100 }, { op: 'table_add', table_id: 't-' + rid, session_id: 's-' + rid, label: '卓1' }], { roomRules: RULES, now: NOW(), role: 'kan' }); if (!x.ok) throw new Error('mkRoom の卓が入らない ' + JSON.stringify(x.res)); st = x.state; st.rules = RULES; }   // 終えた・見るだけの頁は卓が無いと #rEmpty で早く返る＝［共有］の行まで来させる
  DB.set(rid, { kind, name: name || (kind === 'solo' ? '対局' : '会' + rid), closed, read_ver: 1, channel_key: 'ch-' + rid, st, results: new Map(), roles: { u2: 'nyu' }, owner: 'u1', url_token, from_share, leagues });
}
function mjRead(uid, a) {
  const R = DB.get(a.p_room_id);
  if (!R || !roleOf(R, uid)) return { ok: false, err: 'gone' };
  const args = a.p_args || {};
  if (args.since === R.read_ver) return { ok: true, same: true, read_ver: R.read_ver };
  const o = clone(R.st); delete o.rules; delete o.needs_upload;
  const role = roleOf(R, uid);
  const room = { kind: R.kind, role, owner: role === 'owner', closed: R.closed, rules: RULES, channel_key: R.channel_key,
    url_token: !R.closed && ['owner', 'kan', 'nyu'].includes(role) ? R.url_token : null, from_share: R.from_share, ...(R.kind === 'shared' ? { name: R.name } : {}) };
  if (a.p_what === 'league') return { ok: true, read_ver: R.read_ver, room, st: o, days: [], league: { league_id: args.league_id, name: 'リーグ', date_from: TODAY, date_to: TODAY, rank_by: 'pt', min_games: 0, players_main: 4, rules: RULES, rules_alt: null, version: 1, voided: false, l: false } };
  return { ok: true, read_ver: R.read_ver, room, st: o, leagues: clone(R.leagues || []) }; // LGNOLID：部屋のリーグ（mkRoom の leagues）
}
function shareShape(op) {   // 倉庫の門と同じ（§1-2）：鍵・字の形・hash
  const keys = Object.keys(op).sort().join(',');
  if (keys !== 'name,op,pass,url_token,url_token_hash') return 'keys ' + keys;
  if (typeof op.name !== 'string' || !op.name) return 'name';
  if (!/^[0-9]{4}$/.test(op.pass)) return 'pass';
  if (!/^[0-9a-f]{32}$/.test(op.url_token)) return 'url_token';
  if (op.url_token_hash !== SHA(op.url_token)) return 'hash';
  return null;
}
function mjWrite(uid, a, c) {
  const R = DB.get(a.p_room_id);
  if (!R || !roleOf(R, uid)) return { ok: false, err: 'gone' };
  if (R.results.has(a.p_op_id)) return clone(R.results.get(a.p_op_id));
  const op = a.p_ops[0] || {};
  if (!a.p_ops.some((x) => x.op === 'room_share')) {   // 開いた時の session_add・table_add など＝lib で当てる（倉庫と同じく ok）
    try { R.st = LIB.applyOps(R.st, a.p_ops, { roomRules: RULES, now: NOW(), role: roleOf(R, uid) === 'owner' ? 'kan' : roleOf(R, uid) }).state; } catch (e) { return { ok: false, err: 'bad', at: 'lib:' + String(e && e.message || e) }; }
    R.read_ver++; const res = { ok: true, read_ver: R.read_ver, results: a.p_ops.map(() => ({})) }; R.results.set(a.p_op_id, res); return res;
  }
  if (a.p_ops.length !== 1) return { ok: false, err: 'stub', op: 'room_share+' };
  const bad = shareShape(op);
  if (bad) return { ok: false, err: 'bad', i: 0, at: 'shape:' + bad };
  if (c.share.length) { const x = c.share.shift(); if (x !== 'pass') return x; }
  if (R.kind !== 'solo') return { ok: false, err: 'bad', i: 0, at: 'kind' };
  Object.assign(R, { kind: 'shared', name: op.name, url_token: op.url_token, from_share: true, channel_key: HEX('ch2' + a.p_room_id) });
  R.read_ver++;
  const res = { ok: true, read_ver: R.read_ver, results: [{ i: 0, channel_key: R.channel_key }] }; R.results.set(a.p_op_id, res); return res;
}
const srv = http.createServer(async (q, r) => {
  let u = decodeURIComponent(q.url.split('?')[0]);
  if (u === '/__rpc') {
    let body = ''; try { for await (const ch of q) body += ch; } catch (_) { return; }
    const { fn, args, dev, uid } = JSON.parse(body);
    const c = ctl(dev);
    const send = (o) => { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify({ data: o, error: null, status: 200 })); };
    const e = { dev, fn, args: clone(args || {}) }; LOG.push(e);
    if (fn === 'mj_my_name') { send({ ok: true, name: '名あり' }); return; }
    if (fn === 'mj_link_me') { send({ ok: true, r: 'none' }); return; }
    if (fn === 'mj_read') { send(mjRead(uid, args)); return; }
    if (fn === 'mj_write') {
      if (c.writeDelay) await sleep(c.writeDelay);
      if (c.share[0] === 'net' && ((args || {}).p_ops || []).some((o) => o.op === 'room_share')) { c.share.shift(); e.res = 'net'; r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify({ data: null, error: { message: 'Failed to fetch' }, status: 0 })); return; }
      e.res = mjWrite(uid, args, c); send(e.res); return;
    }
    if (fn === 'mj_room_join') { const R = [...DB.entries()].find(([, x]) => args.p_way === 'url' && x.url_token === args.p_key); if (!R) { send({ ok: false, err: 'gone' }); return; } R[1].roles[uid] = 'nyu'; send({ ok: true, room_id: R[0], name: R[1].name, role: 'nyu', channel_key: R[1].channel_key }); return; } // SHARELG S12
    if (fn === 'mj_my_rooms') { send({ ok: true, rooms: [] }); return; }
    if (fn === 'mj_my_rules') { send({ ok: true, rules: [] }); return; }
    send({ ok: false, err: 'stub' }); return;
  }
  if (u === '/js/gamen-core.mjs') { r.writeHead(200, { 'content-type': MT['.mjs'] }); r.end(STUB); return; }
  if (u === '/js/__core_real.mjs') u = '/js/gamen-core.mjs';
  if (u === '/js/sw-reg.js') { r.writeHead(200, { 'content-type': MT['.js'] }); r.end(''); return; }
  if (u === '/') u = '/index.html';
  if (u.startsWith('/r/') && u.length === 35) u = '/taikyoku.html'; // vercel.json の /r/:token（S12）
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
  DB.clear(); LOG.length = 0; for (const k of Object.keys(CTL)) delete CTL[k];
  const ctxs = [];
  /* 控えの行（ls）は試しごとに決める（kind・owner・token・closed）。extra＝他の localStorage（端末だけの写しなど） */
  const device = async (dev, uid, rid, row, { extra = {}, url } = {}) => {
    const ctx = await br.newContext({ viewport: { width: 390, height: 844 } }); ctxs.push(ctx);
    const seedLs = { ['mj-rooms:' + uid]: [{ room_id: rid, kind: 'shared', name: '会' + rid, role: 'kan', owner: false, rules: RULES, channel_key: 'ch-' + rid, at: 1, ...row }], ...extra };
    await ctx.addInitScript(([dev, uid, s]) => {
      window.__dev = dev; window.__uid = uid;
      if (!localStorage.getItem('__seeded')) { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)); localStorage.setItem('__seeded', '1'); }
      try { Object.defineProperty(navigator, 'share', { value: undefined, configurable: true }); } catch (_) { /* 写す道 */ }
    }, [dev, uid, seedLs]);
    const pg = await ctx.newPage(); pg.setDefaultTimeout(SELF ? 6000 : 15000);
    pg.on('pageerror', (e) => bad.push('頁の例外 ' + dev + ': ' + String(e.message || e).slice(0, 200)));
    pg.__url = url || `http://127.0.0.1:${port}/taikyoku.html?room=${rid}`;
    return { pg, ctx };
  };
  const txt = (pg, s) => pg.evaluate((x) => { const e = document.querySelector(x); return e ? e.textContent : null; }, s);
  const has = async (pg, s) => !!(await pg.$(s));
  const shown = (pg, s) => pg.evaluate((x) => { const e = document.querySelector(x); return !!e && !e.closest('[hidden]') && !e.hidden && e.getBoundingClientRect().height > 0; }, s);
  const calls = (dev, fn) => LOG.filter((x) => x.dev === dev && x.fn === fn);
  const waitFor = async (fn, ms, step = 50) => { const t0 = Date.now(); for (;;) { if (await fn()) return Date.now() - t0; if (Date.now() - t0 > ms) return -1; await sleep(step); } };
  const box = (pg, s) => pg.evaluate((x) => { const e = document.querySelector(x); if (!e) return null; const b = e.getBoundingClientRect(); return { h: Math.round(b.height), f: getComputedStyle(e).fontSize }; }, s);
  const ls = (pg, k) => pg.evaluate((x) => { try { return JSON.parse(localStorage.getItem(x)); } catch { return null; } }, k);
  const lsRow = async (pg, uid, rid) => ((await ls(pg, 'mj-rooms:' + uid)) || []).find((x) => x.room_id === rid) || null;
  const open = async (pg, sel) => { await pg.goto(pg.__url); await pg.waitForSelector(sel); await sleep(300); };
  const writes = (dev) => calls(dev, 'mj_write').filter((x) => (x.args.p_ops || []).some((o) => o.op === 'room_share'));
  const only = process.env.ONLY || '';
  const want = (k) => !only || only.split(',').includes(k);
  const step = async (k, f) => { if (!want(k)) return; try { await f(); } catch (e) { fail++; bad.push('止まった(' + k + ') ' + String(e && e.message || e).split('\n')[0].slice(0, 300)); } finally { for (const c of ctxs.splice(0)) await c.close().catch(() => {}); } };
  const SOLO = { kind: 'solo', name: '対局', owner: true, role: 'kan', channel_key: null };
  const URLOK = (s, tok) => typeof s === 'string' && s === `http://127.0.0.1:${port}/r/` + tok;
  try {
    // S1 出す・出さない（§2-1）：部屋なしの持ち主・開いた shared＝出す（14px・高さ36）／終えた・端末だけの写し・持ち主でない部屋なし・見るだけ＝出さない
    await step('S1', async () => {
      mkRoom('a1', { kind: 'solo' });
      const A = await device('S1a', 'u1', 'a1', SOLO);
      await open(A.pg, '#rShareTop');
      const b = await box(A.pg, '#rShareTop');
      ok('S1 部屋なしの持ち主に［共有］（字「共有」・14px・高さ36）', (await txt(A.pg, '#rShareTop')) === '共有' && b && b.h === 36 && b.f === '14px', b);
      { const p = await A.pg.evaluate(() => { const t = document.querySelector('.r-tochu-top'), bt = document.getElementById('rShareTop').getBoundingClientRect(), v = document.getElementById('vRoom').getBoundingClientRect(); return { right: Math.round(v.right - bt.right), flex: t && getComputedStyle(t).justifyContent }; }); ok('S1 ［共有］は右寄せ', p.flex === 'flex-end', p); }
      mkRoom('a2');
      const B = await device('S1b', 'u2', 'a2', { role: 'nyu' });
      await open(B.pg, '#rShareTop');
      ok('S1 開いた shared（入）にも［共有］', await has(B.pg, '#rShareTop'));
      mkRoom('a3', { closed: true, table: true });
      const C = await device('S1c', 'u2', 'a3', { role: 'nyu', closed: true });
      await open(C.pg, '#vRoom .r-top, #rEmpty');
      ok('S1 終えた部屋に［共有］を出さない（表まで出ている）', (await has(C.pg, '#vRoom .r-top')) && !(await has(C.pg, '#rShareTop')), await has(C.pg, '#rEmpty'));
      mkRoom('a4', { kind: 'solo' });
      const st = LIB.applyOps(LIB.emptyState(), [{ op: 'member_add', member_id: 'mx', name: '山田' }], { roomRules: RULES, now: NOW(), role: 'kan' }).state;
      const D0 = await device('S1d', 'u1', 'a4', SOLO, { extra: { 'mj-room:u1:a4': st } });
      await open(D0.pg, '#vRoom .r-top');
      ok('S1 端末だけの写し（needs_upload）の部屋なしに［共有］を出さない', !(await has(D0.pg, '#rShareTop')));
      mkRoom('a5', { kind: 'solo' }); DB.get('a5').roles.u3 = 'kan';
      const E = await device('S1e', 'u3', 'a5', { ...SOLO, owner: false });
      await open(E.pg, '#vRoom .r-top');
      ok('S1 持ち主でない部屋なしに［共有］を出さない', !(await has(E.pg, '#rShareTop')));
      mkRoom('a6', { table: true });
      const F = await device('S1f', 'u2', 'a6', { role: 'nyu' }, { url: `http://127.0.0.1:${port}/taikyoku.html?room=a6&league=L1&view=1` });
      await open(F.pg, '#vRoom .r-top, #rEmpty');
      ok('S1 見るだけ（view=1）に［共有］を出さない（表まで出ている）', (await has(F.pg, '#vRoom .r-top')) && !(await has(F.pg, '#rShareTop')), await has(F.pg, '#rEmpty'));
    });
    // S2 押す（§2-4）：mj_write 1回・room_share の形（name「対局 Y/M/D H:MM」・pass 数字4つ・url_token hex 32・hash）・2度押しも1回
    await step('S2', async () => {
      mkRoom('b1', { kind: 'solo' });
      const A = await device('S2', 'u1', 'b1', SOLO);
      ctl('S2').writeDelay = 500;
      await open(A.pg, '#rShareTop');
      await A.pg.evaluate(() => { const b = document.getElementById('rShareTop'); b.click(); b.click(); });
      await sleep(100);
      await A.pg.evaluate(() => { const b = document.getElementById('rShareTop'); if (b) b.click(); });
      await A.pg.waitForSelector('#vMade:not([hidden])');
      const w = writes('S2');
      const op = w[0] && w[0].args.p_ops[0];
      ok('S2 2度押し・押している間の押しでも mj_write は1回', w.length === 1, w.map((x) => x.args));
      ok('S2 room_share の形（鍵5つ・pass 数字4つ・url_token hex 32・hash）', op && shareShape(op) === null, op);
      ok('S2 名＝「対局 YYYY/M/D H:MM」', op && /^対局 \d{4}\/\d{1,2}\/\d{1,2} \d{1,2}:\d{2}$/.test(op.name), op && op.name);
    });
    // S3 ok（§2-4）：共有の画面（題「共有」・部屋名・URL・QR・パスの行なし）→［対局に戻る］→ mj_read・控えは shared・token・from_share・PSHARE 消し・次の［共有］は書かない
    await step('S3', async () => {
      mkRoom('c1', { kind: 'solo' });
      const A = await device('S3', 'u1', 'c1', SOLO);
      await open(A.pg, '#rShareTop');
      await A.pg.click('#rShareTop');
      await A.pg.waitForSelector('#vMade:not([hidden])');
      const op = writes('S3')[0].args.p_ops[0];
      ok('S3 題「共有」・部屋名＝送った名', (await txt(A.pg, '#title')) === '共有' && (await txt(A.pg, '#mName')) === op.name, [await txt(A.pg, '#title'), await txt(A.pg, '#mName')]);
      ok('S3 URL＝/r/<送った token>・QR が初めから出る・［URL を送る］だけ（［QR を見せる］なし・v2.2）', URLOK(await txt(A.pg, '#mUrl'), op.url_token) && (await shown(A.pg, '#mQr svg')) && (await shown(A.pg, '#btnCopy')) && !(await A.pg.$('#btnQr')), await txt(A.pg, '#mUrl'));
      const mid = await A.pg.evaluate(() => { const k = document.querySelector('.h-kyk'), b = document.querySelector('#btnCopy'); if (!k || !b) return null; const a = k.getBoundingClientRect(), c = b.getBoundingClientRect(); return { l: c.left - a.left, r: a.right - c.right }; });
      ok('S3 ［URL を送る］は真ん中（左右の余白が同じ・v2.2）', !!mid && Math.abs(mid.l - mid.r) <= 1 && mid.l > 8, mid);
      // G1 COPYDBL：［URL を送る］を2度押し＝共有は1回だけ（共有の窓が開いている間の2回目は捨てる）・閉じたら押せる
      await A.pg.evaluate(() => { window.__sh = 0; window.__shDone = null; Object.defineProperty(navigator, 'share', { configurable: true, writable: true, value: () => { window.__sh++; return new Promise((ok) => { window.__shDone = ok; }); } }); });
      await A.pg.click('#btnCopy'); await A.pg.click('#btnCopy', { force: true }).catch(() => {});
      ok('S3 2度押しで共有は1回（COPYDBL）', (await A.pg.evaluate(() => window.__sh)) === 1, await A.pg.evaluate(() => window.__sh));
      await A.pg.evaluate(() => window.__shDone && window.__shDone());
      await waitFor(async () => !(await A.pg.evaluate(() => document.querySelector('#btnCopy').disabled)), 4000);
      await A.pg.click('#btnCopy');
      ok('S3 共有を閉じた後はまた押せる（COPYDBL）', (await A.pg.evaluate(() => window.__sh)) === 2, await A.pg.evaluate(() => window.__sh));
      await A.pg.evaluate(() => window.__shDone && window.__shDone());
      ok('S3 パスの行を出さない（［共有］で作った部屋）', !(await shown(A.pg, '#mPass')));
      ok('S3 戻りの釦＝［対局に戻る］', (await txt(A.pg, '#btnToRoom')) === '対局に戻る');
      const row = await lsRow(A.pg, 'u1', 'c1');
      ok('S3 控え＝kind shared・名・token・from_share・新しい channel_key', row && row.kind === 'shared' && row.name === op.name && row.token === op.url_token && row.from_share === true && row.channel_key === HEX('ch2c1'), row);
      ok('S3 控え PSHARE を消す', (await ls(A.pg, 'mj-pshare:u1:c1')) === null);
      const r0 = calls('S3', 'mj_read').length;
      await A.pg.click('#btnToRoom');
      await A.pg.waitForSelector('#rShareTop');
      await waitFor(async () => calls('S3', 'mj_read').length > r0, 4000);
      ok('S3 ［対局に戻る］で部屋を開き直す（mj_read）', calls('S3', 'mj_read').length > r0);
      await A.pg.click('#rShareTop');
      await A.pg.waitForSelector('#vMade:not([hidden])');
      ok('S3 shared になった後の［共有］は書かずに同じ URL を出す', writes('S3').length === 1 && URLOK(await txt(A.pg, '#mUrl'), op.url_token), writes('S3').length);
    });
    // S4 返事なし（§2-4）：字「つながりませんでした。もう一度押してください」・PSHARE を残す・押し直しは同じ op_id と token
    await step('S4', async () => {
      mkRoom('d1', { kind: 'solo' });
      const A = await device('S4', 'u1', 'd1', SOLO);
      ctl('S4').share = ['net'];
      await open(A.pg, '#rShareTop');
      await A.pg.click('#rShareTop');
      await A.pg.waitForSelector('#rShareMsg');
      ok('S4 返事なし＝字「つながりませんでした。もう一度押してください」・部屋の頁のまま', (await txt(A.pg, '#rShareMsg')) === 'つながりませんでした。もう一度押してください' && !(await shown(A.pg, '#vMade')), await txt(A.pg, '#rShareMsg'));
      const p = await ls(A.pg, 'mj-pshare:u1:d1');
      ok('S4 控え PSHARE を残す', p && p.op_id === writes('S4')[0].args.p_op_id && p.token === writes('S4')[0].args.p_ops[0].url_token, p);
      await A.pg.click('#rShareTop');
      await A.pg.waitForSelector('#vMade:not([hidden])');
      const w = writes('S4');
      ok('S4 押し直し＝同じ op_id・同じ token・同じ名', w.length === 2 && w[1].args.p_op_id === w[0].args.p_op_id && w[1].args.p_ops[0].url_token === w[0].args.p_ops[0].url_token && w[1].args.p_ops[0].name === w[0].args.p_ops[0].name, w.map((x) => [x.args.p_op_id, x.args.p_ops[0].url_token]));
    });
    // S5 dup・bad same（§2-4）：新しい op_id・token で1回だけ自動で送り直す／2回目もだめ＝字を出して止める・PSHARE を消す
    await step('S5', async () => {
      mkRoom('e1', { kind: 'solo' });
      const A = await device('S5', 'u1', 'e1', SOLO);
      ctl('S5').share = [{ ok: false, err: 'dup', i: 0, at: 'name_pass' }];
      await open(A.pg, '#rShareTop');
      await A.pg.click('#rShareTop');
      await A.pg.waitForSelector('#vMade:not([hidden])');
      const w = writes('S5');
      ok('S5 dup＝新しい op_id・新しい token で1回だけ送り直して ok', w.length === 2 && w[1].args.p_op_id !== w[0].args.p_op_id && w[1].args.p_ops[0].url_token !== w[0].args.p_ops[0].url_token && URLOK(await txt(A.pg, '#mUrl'), w[1].args.p_ops[0].url_token), w.map((x) => x.args.p_op_id));
      mkRoom('e2', { kind: 'solo' });
      const B = await device('S5b', 'u1', 'e2', SOLO);
      ctl('S5b').share = [{ ok: false, err: 'bad', i: 0, at: 'url_token_hash', reason: 'same' }, { ok: false, err: 'dup', i: 0, at: 'name_pass' }];
      await open(B.pg, '#rShareTop');
      await B.pg.click('#rShareTop');
      await B.pg.waitForSelector('#rShareMsg');
      ok('S5 bad same→送り直しも dup＝2回で止め・字を出す・部屋の頁のまま', writes('S5b').length === 2 && !!(await txt(B.pg, '#rShareMsg')) && !(await shown(B.pg, '#vMade')), [writes('S5b').length, await txt(B.pg, '#rShareMsg')]);
      ok('S5 止めた時は PSHARE を消す（次は新しい組）', (await ls(B.pg, 'mj-pshare:u1:e2')) === null);
    });
    // S6 bad kind（§2-4・§2-5）：他の端末で先に共有＝読み直して shared の形・URL は倉庫の字
    await step('S6', async () => {
      mkRoom('f1', { kind: 'solo' });
      const A = await device('S6', 'u1', 'f1', SOLO);
      await open(A.pg, '#rShareTop');
      const TK = HEX('f1-other');
      Object.assign(DB.get('f1'), { kind: 'shared', name: '対局 他の端末', url_token: TK, from_share: true }); DB.get('f1').read_ver++;
      await A.pg.click('#rShareTop');
      await waitFor(async () => ((await lsRow(A.pg, 'u1', 'f1')) || {}).kind === 'shared', 5000);
      const row = await lsRow(A.pg, 'u1', 'f1');
      ok('S6 bad kind＝読み直して控えは shared・名と token は倉庫の物', row && row.kind === 'shared' && row.name === '対局 他の端末' && row.token === TK && row.from_share === true, row);
      await A.pg.waitForSelector('#rShareTop');
      await A.pg.click('#rShareTop');
      await A.pg.waitForSelector('#vMade:not([hidden])');
      ok('S6 その後の［共有］＝倉庫の URL・書かない', URLOK(await txt(A.pg, '#mUrl'), TK) && writes('S6').length === 1, [await txt(A.pg, '#mUrl'), writes('S6').length]);
    });
    // S7 古い shared（倉庫の url_token null・控えに token なし）＝URL と QR の代わりに1行
    await step('S7', async () => {
      mkRoom('g1');
      const A = await device('S7', 'u2', 'g1', { role: 'nyu' });
      await open(A.pg, '#rShareTop');
      await A.pg.click('#rShareTop');
      await A.pg.waitForSelector('#vMade:not([hidden])');
      ok('S7 URL の元が無い＝1行「URL と QR は部屋を作った端末で出せます」・QR と釦を出さない', (await txt(A.pg, '#mUrl')) === 'URL と QR は部屋を作った端末で出せます' && !(await shown(A.pg, '#mQr')) && !(await shown(A.pg, '#btnCopy')), await txt(A.pg, '#mUrl'));
      ok('S7 作る道の部屋はパスの行を出す', await shown(A.pg, '#mPass'));
    });
    // S7b 作った端末の古い部屋（倉庫 url_token null）＝読んだ後も控えの token が残り URL が出る
    await step('S7b', async () => {
      mkRoom('g2');
      const TL = HEX('g2-local');
      const A = await device('S7b', 'u1', 'g2', { owner: true, token: TL });
      await open(A.pg, '#rShareTop');
      await waitFor(async () => calls('S7b', 'mj_read').length >= 1, 4000); await sleep(200);
      ok('S7b 倉庫の url_token null の読みの後も控えの token が残る', ((await lsRow(A.pg, 'u1', 'g2')) || {}).token === TL, await lsRow(A.pg, 'u1', 'g2'));
      await A.pg.click('#rShareTop');
      await A.pg.waitForSelector('#vMade:not([hidden])');
      ok('S7b ［共有］＝控えの token の URL', URLOK(await txt(A.pg, '#mUrl'), TL), await txt(A.pg, '#mUrl'));
    });
    // S8 控え solo・倉庫 shared（別の端末で共有）＝kind・名・url_token を写して1回だけ開き直す・購読する
    await step('S8', async () => {
      const TK = HEX('h1-db');
      mkRoom('h1', { kind: 'shared', name: '対局 12/5', url_token: TK, from_share: true });
      const A = await device('S8', 'u1', 'h1', SOLO);
      await open(A.pg, '#vRoom .r-top');
      await waitFor(async () => ((await lsRow(A.pg, 'u1', 'h1')) || {}).kind === 'shared', 5000);
      await sleep(1500);
      const row = await lsRow(A.pg, 'u1', 'h1');
      ok('S8 控えが shared・名・token・from_share に替わる', row && row.kind === 'shared' && row.name === '対局 12/5' && row.token === TK && row.from_share === true, row);
      const ch = await A.pg.evaluate(() => Object.keys(window.__chans));
      ok('S8 開き直して shared の購読（channel_key）に入る', ch.includes('ch-h1'), ch);
      const n = calls('S8', 'mj_read').length;
      ok('S8 開き直しは1回だけ（読みが回り続けない）', n >= 2 && n <= 4, n);
      await A.pg.click('#rShareTop');
      await A.pg.waitForSelector('#vMade:not([hidden])');
      ok('S8 ［共有］＝倉庫の URL・パスの行なし・書かない', URLOK(await txt(A.pg, '#mUrl'), TK) && !(await shown(A.pg, '#mPass')) && writes('S8').length === 0, await txt(A.pg, '#mUrl'));
    });
    // S9 倉庫の url_token が端末の控えより先
    await step('S9', async () => {
      const TD = HEX('i1-db'), TL = HEX('i1-local');
      mkRoom('i1', { url_token: TD });
      const A = await device('S9', 'u1', 'i1', { owner: true, token: TL });
      await open(A.pg, '#rShareTop');
      await waitFor(async () => ((await lsRow(A.pg, 'u1', 'i1')) || {}).token === TD, 4000);
      await A.pg.click('#rShareTop');
      await A.pg.waitForSelector('#vMade:not([hidden])');
      ok('S9 倉庫の url_token が控えの token を上書きし URL に出る', ((await lsRow(A.pg, 'u1', 'i1')) || {}).token === TD && URLOK(await txt(A.pg, '#mUrl'), TD), await txt(A.pg, '#mUrl'));
    });
    // S10 リーグの卓の頁（見るだけでない）＝owner も nyu も［共有］・URL は倉庫の url_token（§3・S1f の見るだけと対）
    await step('S10', async () => {
      const TD = HEX('k1-db');
      mkRoom('k1', { table: true, url_token: TD });
      for (const [dev, uid, row] of [['S10o', 'u1', { owner: true, role: 'owner' }], ['S10n', 'u2', { role: 'nyu' }]]) {
        const A = await device(dev, uid, 'k1', row, { url: `http://127.0.0.1:${port}/taikyoku.html?room=k1&league=L1` });
        await open(A.pg, '#rShareTop');
        ok('S10 リーグの卓の頁（' + dev + '）に［共有］', (await txt(A.pg, '#rShareTop')) === '共有');
        await waitFor(async () => ((await lsRow(A.pg, uid, 'k1')) || {}).token === TD, 4000);
        await A.pg.click('#rShareTop');
        await A.pg.waitForSelector('#vMade:not([hidden])');
        ok('S10 リーグの［共有］（' + dev + '）＝倉庫の url_token の URL＋?league=（SHARELG）・書かない', URLOK(await txt(A.pg, '#mUrl'), TD + '?league=L1') && writes(dev).length === 0, await txt(A.pg, '#mUrl'));
        // SHARELID（12-13 司さん「送ったら何も入ってない部屋になった」）：共有の画面から戻ってもリーグの卓（owner＝［対局に戻る］・nyu＝‹ 対局）
        const way = dev === 'S10o' ? '#btnToRoom' : '#barBack';
        const n0 = calls(dev, 'mj_read').length;
        await A.pg.click(way); await A.pg.waitForSelector('#vRoom:not([hidden])');
        const lr = await waitFor(async () => calls(dev, 'mj_read').slice(n0).some((x) => x.args.p_what === 'league' && (x.args.p_args || {}).league_id === 'L1'), 4000);
        const u = await A.pg.evaluate(() => location.pathname + location.search);
        ok('S10 共有から戻る（' + way + '）＝リーグの卓のまま（URL に league・リーグを読む）', u === '/taikyoku.html?room=k1&league=L1' && lr >= 0, { u, lr });
      }
    });
    // S11 SHARETITLE（SIM-ZEN G2 NG5）：在る部屋の［部屋名と URL］＝題「共有」（「部屋ができた」と出さない）
    await step('S11', async () => {
      mkRoom('m1');
      const A = await device('S11', 'u1', 'm1');
      await open(A.pg, '#vRoom .r-top'); await A.pg.click('#barR'); await A.pg.waitForSelector('#rShare');
      await A.pg.click('#rShare'); await A.pg.waitForSelector('#vMade:not([hidden])');
      ok('S11［部屋名と URL］の題＝「共有」', (await txt(A.pg, '#title')) === '共有', await txt(A.pg, '#title'));
    });
    // S12 SHARELG：リーグの卓の URL（/r/<token>?league=）で入った人＝リーグの卓の頁（URL は ?room=&league=・リーグを読む）／?league の無い URL はリーグにしない
    await step('S12', async () => {
      const TD = HEX('k2-db'), TE = HEX('k3-db');
      mkRoom('k2', { table: true, url_token: TD }); mkRoom('k3', { table: true, url_token: TE });
      const A = await device('S12', 'u3', 'zz', {}, { url: `http://127.0.0.1:${port}/r/${TD}?league=L1` });
      await open(A.pg, '#vRoom .r-top');
      const w = await waitFor(async () => calls('S12', 'mj_read').some((x) => x.args.p_room_id === 'k2' && x.args.p_what === 'league' && (x.args.p_args || {}).league_id === 'L1'), 4000);
      const u = await A.pg.evaluate(() => location.pathname + location.search);
      ok('S12 リーグの URL で入る＝入って（url）リーグを読む・URL は ?room=k2&league=L1', calls('S12', 'mj_room_join').length === 1 && w >= 0 && u === '/taikyoku.html?room=k2&league=L1', { u, w });
      const B = await device('S12b', 'u3', 'zz', {}, { url: `http://127.0.0.1:${port}/r/${TE}` });
      await open(B.pg, '#vRoom .r-top');
      const ub = await B.pg.evaluate(() => location.pathname + location.search);
      ok('S12b リーグの無い部屋の ?league の無い URL＝リーグにしない（URL は ?room=k3 だけ・リーグを読まない）', ub === '/taikyoku.html?room=k3' && !calls('S12b', 'mj_read').some((x) => x.args.p_what === 'league'), ub);
    });
    // S12c〜e LGNOLID（12-13）：リーグの部屋を ?league 無しで開いた（招待の URL・?room= だけ＝ホームの札）＝リーグの表で開き直す／リーグでない日の方が新しい部屋はふつうのまま
    await step('S12c', async () => {
      const TF = HEX('k4-db'), TG = HEX('k5-db'), U0 = '00000000-0000-4000-8000-0000000000a0', U1 = '00000000-0000-4000-8000-0000000000a1'; // 倉庫の league_id は uuid（lib は形の悪い id を見ない）
      const L = (id, d, x = {}) => ({ league_id: id, name: 'Kリーグ', created_at: d + 'T03:00:00Z', version: 1, l: false, ...x });
      mkRoom('k4', { url_token: TF, name: '近藤', leagues: [L(U0, '2019-12-01', { ended_at: '2019-12-31T03:00:00Z' }), L(U1, '2020-01-01')] });
      mkRoom('k5', { table: true, url_token: TG, name: '近藤2', leagues: [L(U1, '2020-01-01')] });
      const C = await device('S12c', 'u3', 'zz', {}, { url: `http://127.0.0.1:${port}/r/${TF}` });
      await open(C.pg, '#vRoom .r-top');
      const wc = await waitFor(async () => calls('S12c', 'mj_read').some((x) => x.args.p_room_id === 'k4' && x.args.p_what === 'league' && (x.args.p_args || {}).league_id === U1), 6000); await sleep(500);
      const uc = await C.pg.evaluate(() => location.pathname + location.search);
      ok('S12c リーグの部屋の ?league の無い招待 URL＝続いているリーグ（U1）の表で開く（URL は ?room=k4&league=U1）', calls('S12c', 'mj_room_join').length === 1 && wc >= 0 && uc === '/taikyoku.html?room=k4&league=' + U1, { uc, wc });
      const E = await device('S12e', 'u2', 'zz', {}, { url: `http://127.0.0.1:${port}/taikyoku.html?room=k4` });
      await open(E.pg, '#vRoom .r-top');
      const we = await waitFor(async () => calls('S12e', 'mj_read').some((x) => x.args.p_room_id === 'k4' && x.args.p_what === 'league' && (x.args.p_args || {}).league_id === U1), 6000); await sleep(500);
      const ue = await E.pg.evaluate(() => location.pathname + location.search);
      ok('S12e ?room= だけ（ホームの札）でもリーグの表で開く（URL は ?room=k4&league=U1）', we >= 0 && ue === '/taikyoku.html?room=k4&league=' + U1, { ue, we });
      const D = await device('S12d', 'u2', 'zz', {}, { url: `http://127.0.0.1:${port}/taikyoku.html?room=k5` });
      await open(D.pg, '#vRoom .r-top');
      await waitFor(async () => calls('S12d', 'mj_read').filter((x) => x.args.p_room_id === 'k5' && x.args.p_what === 'room').length >= 1, 4000); await sleep(800);
      const ud = await D.pg.evaluate(() => location.pathname + location.search);
      ok('S12d リーグでない日（今日）の方が新しい部屋＝ふつうのまま（URL は ?room=k5・リーグを読まない）', ud === '/taikyoku.html?room=k5' && !calls('S12d', 'mj_read').some((x) => x.args.p_what === 'league'), ud);
    });
  } catch (e) { fail++; bad.push('止まった: ' + String(e.message || e).split('\n').slice(0, 6).join(' | ')); }
  for (const c of ctxs) await c.close().catch(() => {});
  return { pass, fail, bad };
}

const GR = 'js/gamen-room.mjs', GT = 'js/gamen-taikyoku.mjs';
const MUT = [
  { file: GT, from: "const share = !viewQ && room.kind !== 'solo' && !room.fromDb ? () => showMade(room, null, '共有', lid) : null;", to: "const share = !viewQ && room.kind !== 'solo' && !room.fromDb ? () => showMade(room, null, undefined, lid) : null;", name: '在る部屋の［部屋名と URL］を「部屋ができた」（S11）', only: 'S11' },
  { file: GR, from: "const shareOk = !!onShare && !shut() && ", to: "const shareOk = !!onShare && ", name: '終えた部屋・見るだけにも［共有］', only: 'S1' },
  { file: GR, from: "(room.owner !== true || st.needs_upload)", to: "(room.owner !== true)", name: '端末だけの写しにも［共有］', only: 'S1' },
  { file: 'css/gamen.css', from: '.r-tochu-top { display: flex; justify-content: flex-end; gap: 8px;', to: '.r-tochu-top { display: flex; gap: 8px;', name: '［共有］を右に寄せない', only: 'S1' },
  { file: GR, from: '      if (shareWait) return;\n', to: '', also: [{ from: "(shareWait ? ' disabled' : '')", to: "''" }], name: '押している間も送る（2度押しで2回）', only: 'S2' },
  { file: GT, from: '    if (sharing) return;\n', to: '', also: [{ from: "sharing = true; busy($('btnCopy'), true);", to: 'sharing = true;' }], name: '［URL を送る］の2度押しで共有が2回（COPYDBL）', only: 'S3' },
  { file: GT, from: "} finally { sharing = false; busy($('btnCopy'), false); }", to: '} finally { }', name: '共有を閉じても押せない（COPYDBL）', only: 'S3' },
  { file: 'lib/share-pass.mjs', from: "export const shareName = (d) => '対局 ' + d.getFullYear() + '/'", to: "export const shareName = (d) => '対局 ' + d.getFullYear() + '-'", name: '名の形を変える', only: 'S2' },
  { file: GT, from: "url_token: p.token, url_token_hash:", to: "url_token_hash:", name: 'url_token を送らない', only: 'S2,S3' },
  { file: GT, from: "showMade(patchRoom(me.id, rid, patch) || room, null, '共有');", to: "showMade(patchRoom(me.id, rid, patch) || room, null);", name: '共有の画面の題を変えない', only: 'S3' },
  { file: GT, from: "  $('mPass').hidden = room.from_share === true || !!lgN;", to: "  $('mPass').hidden = !!lgN;", name: '共有の部屋にパスの行を出す', only: 'S3,S8' },
  { file: GT, from: "    localStorage.removeItem(PSHARE(rid));\n    const r0", to: "    const r0", name: 'ok で PSHARE を消さない', only: 'S3' },
  { file: GT, from: "  if (e === 'net' || e === 'offline' || e === 'server' || !e) return", to: "  if (e === 'net' || e === 'offline' || e === 'server' || !e) localStorage.removeItem(PSHARE(rid)); if (e === 'net' || e === 'offline' || e === 'server' || !e) return", name: '返事なしで PSHARE を消す', only: 'S4' },
  { file: GT, from: "return doShare(room, true); // 新しい", to: "return errText(res); // 新しい", name: 'dup で送り直さない', only: 'S5' },
  { file: GT, from: "if (!again && (e === 'dup'", to: "if ((e === 'dup'", name: 'dup の送り直しが止まらない', only: 'S5' },
  { file: GT, from: "if (e === 'bad' && at === 'kind') { openRoom(rid); return ''; }", to: "", name: 'bad kind で読み直さない', only: 'S6' },
  { file: 'taikyoku.html', from: 'id="btnCopy">URL を送る</button></div>', to: 'id="btnCopy">URL を送る</button><button class="btn btn-line" type="button" id="btnQr">QR を見せる</button></div>', name: '［QR を見せる］を戻す（v2.2）', only: 'S3' },
  { file: 'css/gamen.css', from: '.h-kyk { display: flex; justify-content: center;', to: '.h-kyk { display: flex; justify-content: flex-start;', name: '［URL を送る］を左に寄せる（v2.2）', only: 'S3' },
  { file: GT, from: "  $('mUrl').textContent = url || 'URL と QR は部屋を作った端末で出せます';", to: "  $('mUrl').textContent = url;", name: 'URL の元が無い時の1行を出さない', only: 'S7' },
  { file: GR, from: "if (typeof r.url_token === 'string' && /^[0-9a-f]{32}$/.test(r.url_token) && r.url_token !== room.token) patch.token = r.url_token;", to: "if (r.url_token !== room.token) patch.token = r.url_token;", name: '倉庫の null で控えの token を消す', only: 'S7b' },
  { file: GR, from: "if (flip && reopen && !SHARE_REOPENED.has(uid + ':' + rid)) { SHARE_REOPENED.add(uid + ':' + rid); reopen(); return; }", to: "", name: 'solo→shared で開き直さない', only: 'S8' },
  { file: GR, from: "    if (flip) patch.kind = 'shared';\n", to: '', name: 'solo→shared の kind を写さない', only: 'S8,S6' },
  { file: GR, from: "const shareOk = !!onShare && !shut() && ", to: "const shareOk = !!onShare && !LG && !shut() && ", name: 'リーグの卓の頁に［共有］を出さない', only: 'S10' },
  { file: GT, from: "roomUrl(room.token) + (lid ? '?league=' + encodeURIComponent(lid) : '')", to: "roomUrl(room.token)", name: 'リーグの［共有］の URL にリーグを付けない（SHARELG）', only: 'S10' },
  { file: GT, from: ": share ? () => showMade(room, null, '共有', lid) : null; // SHARE v2.1 §2-1", to: ": share ? () => showMade(room, null, '共有') : null; // SHARE v2.1 §2-1", name: '頁の上の［共有］にリーグを渡さない（SHARELG）', only: 'S10' },
  { file: GT, from: "urlJoin(ent.token, new URLSearchParams(location.search).get('league') || undefined)", to: "urlJoin(ent.token)", name: 'URL のリーグを読まない（SHARELG）', only: 'S12' },
  { file: GT, from: "  openRoom(res.room_id, undefined, lid);\n}", to: "  openRoom(res.room_id);\n}", name: '入った後にリーグで開かない（SHARELG）', only: 'S12' },
  { file: GR, from: "      if (lid) { LG_SWITCHED.add(uid + ':' + rid); toLeague(lid); return 'gone'; }", to: "", name: '?league 無しのリーグの部屋をリーグで開き直さない（LGNOLID）', only: 'S12c' },
  { file: GT, from: "toLeague: lid ? undefined : (l) => openRoom(rid, undefined, l) }; // LGNOLID", to: "}; // LGNOLID", name: '開き直しの口を渡さない（LGNOLID）', only: 'S12c' },
  { file: GR, from: "sessions: d.st && Array.isArray(d.st.sessions) ? d.st.sessions : [],", to: "sessions: [],", name: 'リーグでない日を見ない（LGNOLID）', only: 'S12c' },
  { file: GT, from: "$('btnToRoom').onclick = () => openRoom(room.room_id, undefined, lid);", to: "$('btnToRoom').onclick = () => openRoom(room.room_id);", name: '［対局に戻る］でリーグを落とす（SHARELID）', only: 'S10' },
  { file: GT, from: "onBack: () => openRoom(room.room_id, undefined, lid), title: title", to: "onBack: () => openRoom(room.room_id), title: title", name: '‹ 対局でリーグを落とす（SHARELID）', only: 'S10' },
  { file: GR, from: "&& r.url_token !== room.token) patch.token = r.url_token;", to: "&& !room.token) patch.token = r.url_token;", name: '控えの token を倉庫の字より先にする', only: 'S9' },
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
