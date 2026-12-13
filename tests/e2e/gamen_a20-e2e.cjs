// A20 途中で人数も替える（a20_sadame v4 §1-§4・§9 の画面の台）：ルールの頁で 3人⇔4人・打つ人を選び直す・follow:false・late の行。
// node gamen_a20-e2e.cjs <作業木> [--self] [--chromium]
// 形は gamen_c4-e2e.cjs の写し（偽の倉庫＝lib の applyOps・mj_my_rules は MEMO を返す・倉庫と同じく行に created_at を付ける）。
// 壊し（--self）は配る中身の字を1か所ずつ書き換える（作業木は触らない）・壊しごとに効く試しだけ回す（ONLY）。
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
export async function rpcRaw(fn, args) { return await sb().rpc(fn, args); } // 2b：部屋の mj_read・mj_write は rpcRaw を通る＝偽の sb へ
export function sb() { return { auth: { onAuthStateChange() {} }, rpc: call }; }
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
let LIB = null, RULES = null, RL = null;
const DB = new Map();   // rid → { kind, name, rules, closed, read_ver, st, results:Map, roles:{uid:role} }
const LOG = [];
const clone = (x) => JSON.parse(JSON.stringify(x));
const NOW = () => new Date().toISOString();
const T2 = '00000000-0000-4000-8000-000000000002';
const M4 = ['m1', 'm2', 'm3', 'm4'];
const base = () => [
  { op: 'member_add', member_id: 'm1', name: '山田' }, { op: 'member_add', member_id: 'm2', name: '鈴木' },
  { op: 'member_add', member_id: 'm3', name: '佐藤' }, { op: 'member_add', member_id: 'm4', name: '高橋' },
  { op: 'member_add', member_id: 'm5', name: '代打' },
  { op: 'session_add', session_id: 's1', date: '2026-11-22', rate: 100 }, { op: 'table_add', table_id: 't1', session_id: 's1', label: '卓1' },
  { op: 'table_seats', table_id: 't1', seats: M4 },
];
const H1 = { op: 'hanchan_start', hanchan_id: 'h1', table_id: 't1', seats: M4, cells: [40000, 30000, 20000, 10000] };
const H2 = { op: 'hanchan_start', hanchan_id: 'h2', table_id: 't1', seats: ['m1', 'm2', 'm3', 'm5'], cells: [35000, 30000, 25000, 10000] }; // m5＝前の卓の半荘にだけ座った代打ち
const umaR = (uma) => RL.rulesOk({ ...RULES, uma }).rules;            // 鍵が同じ区切り（ウマだけ）
const chipR = (pt10) => RL.rulesOk({ ...RULES, chip_pt10: pt10 }).rules; // 鍵が違う区切り（チップの単価）
const split = (rules, tid = 't1', nt = T2) => ({ op: 'table_rules', table_id: tid, new_table_id: nt, rules });
const opt = (direct) => ({ roomRules: RULES, now: NOW(), direct, role: 'kan' });
function mkRoom(rid, ops, { roles = {} } = {}) {
  let st = LIB.emptyState(); st.rules = RULES;
  for (const o of ops) { // 1つずつ（table_rules は direct）
    const r = LIB.applyOps(st, [o], opt(o.op === 'table_rules'));
    if (!r.ok) throw new Error('台の op が弾かれた ' + JSON.stringify(o) + ' ' + JSON.stringify(r.res));
    st = r.state;
  }
  DB.set(rid, { kind: 'shared', name: '会' + rid, rules: RULES, closed: false, read_ver: 1, st, results: new Map(), roles });
  return st;
}
function dbApply(rid, ops) { const R = DB.get(rid); const r = LIB.applyOps(R.st, ops, opt(ops.some((o) => o.op === 'table_rules'))); if (!r.ok) throw new Error('dbApply ' + JSON.stringify(r.res)); R.st = r.state; R.st.rules = RULES; R.read_ver++; }
const stOut = (st) => { const o = clone(st); delete o.rules; delete o.needs_upload; return o; };
const roleOf = (R, uid) => R.roles[uid] || 'kan';
function mjRead(uid, a) {
  const R = DB.get(a.p_room_id);
  if (!R) return { ok: false, err: 'gone' };
  const since = a.p_args && a.p_args.since;
  if (since === R.read_ver) return { ok: true, same: true, read_ver: R.read_ver };
  return { ok: true, read_ver: R.read_ver, room: { kind: R.kind, name: R.name, role: roleOf(R, uid), owner: true, closed: R.closed, rules: R.rules }, st: stOut(R.st) };
}
function mjWrite(uid, a) {
  const R = DB.get(a.p_room_id);
  if (!R) return { ok: false, err: 'gone' };
  if (R.results.has(a.p_op_id)) return R.results.get(a.p_op_id);
  const ops = a.p_ops;
  const r = LIB.applyOps(R.st, ops, { roomRules: R.rules, now: NOW(), direct: ops.some((o) => o.op === 'table_rules'), role: roleOf(R, uid) });
  if (!r.ok) return r.res;
  R.st = r.state; R.st.rules = R.rules; R.read_ver++; stamp(R.st);
  const res = { ok: true, read_ver: R.read_ver }; R.results.set(a.p_op_id, res); return res;
}
const sleep = (ms) => new Promise((s) => setTimeout(s, ms));
const srv = http.createServer(async (q, r) => {
  let u = decodeURIComponent(q.url.split('?')[0]);
  if (u === '/__rpc') {
    let body = ''; try { for await (const c of q) body += c; } catch (_) { return; } // 画面が閉じて問いが切れた（aborted・ECONNRESET）＝答えずに捨てる（握らないと試験の箱ごと落ちる・33c4f7f の a25r で1回）
    const { fn, args, dev, uid } = JSON.parse(body);
    const send = (o, status = 200) => { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify({ data: o, error: null, status })); };
    if (fn === 'mj_my_rules') { LOG.push({ dev, fn }); send(clone(MEMO)); return; }
    if (fn === 'mj_read') { LOG.push({ dev, fn }); send(mjRead(uid, args)); return; }
    if (fn === 'mj_write') { const e = { dev, fn, op_id: args.p_op_id, ops: clone(args.p_ops) }; LOG.push(e); e.res = mjWrite(uid, args); send(e.res); return; }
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
  // 壊しは1つの変異で何か所でも（also）＝守りが2つ在る所（P-d 後の full() と read() の keep）は両方外さないと赤にならない
  if (mutate) for (const mm of [mutate, ...(mutate.also || [])]) if (mm.file && f.replace(/\\/g, '/').endsWith(mm.file)) { if (!b.includes(mm.from)) { console.log('✗ 壊しの字が無い ' + mm.from); process.exit(2); } b = b.replace(mm.from, mm.to); }
  r.writeHead(200, { 'content-type': MT[ext] || 'text/plain' }); r.end(b);
});

const ptAbs = (pt10) => { const [i, d] = (Math.abs(pt10) / 10).toFixed(1).split('.'); return i.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + d; };
const fmtPt = (pt10) => (pt10 > 0 ? '+' : pt10 < 0 ? '−' : '') + ptAbs(pt10); // 画面の fmtPt と同じ（BIG8-YOMU で「,」）
// A8：ルールの箱は readonly＋inputmode none（アプリの数字鍵盤）＝fill できない。箱を押し ⌫ で空にして鍵で打つ（− は neg・. は dot）
async function kpPut(pg, sel, v) {
  const K = (k) => pg.click('.kp:not([hidden]) [data-kp="' + k + '"]');
  await pg.click(sel);
  for (let j = 0; j < 8; j++) await K('bs');
  for (const ch of String(v)) await K(ch === '-' || ch === '−' ? 'neg' : ch === '.' ? 'dot' : ch);
}
let MEMO = { ok: true, rules: {}, last: 4 }; // 偽の mj_my_rules の返し（試しごとに替える）
const R3 = () => RL.rulesOk({ ...RL.defaultRules(3), rate: 100, chip_pt10: 20 }).rules;
// 偽の倉庫の作った時刻（倉庫は行に created_at を付けて返す＝late の答えの元・A20 §9 任意3）
const stamp = (st, at) => { for (const x of [...st.tables, ...st.hanchans]) if (!x.created_at) x.created_at = at || NOW(); };
function mkRoomR(rid, ops, rules) {
  let st = LIB.emptyState(); st.rules = rules;
  for (const o of ops) {
    const r = LIB.applyOps(st, [o], { roomRules: rules, now: NOW(), direct: o.op === 'table_rules', role: 'kan' });
    if (!r.ok) throw new Error('台の op が弾かれた ' + JSON.stringify(o) + ' ' + JSON.stringify(r.res));
    st = r.state;
  }
  stamp(st, '2026-11-22T00:00:00.000Z');
  DB.set(rid, { kind: 'shared', name: '会' + rid, rules, closed: false, read_ver: 1, st, results: new Map(), roles: {} });
}
async function run(br, port) {
  let pass = 0, fail = 0; const bad = [];
  const ok = (name, c, info) => { if (c) pass++; else { fail++; bad.push(name + (info !== undefined ? '  ' + JSON.stringify(info) : '')); } };
  DB.clear(); LOG.length = 0;
  const ctxs = [];
  const device = async (dev, uid, seed) => {
    const ctx = await br.newContext({ viewport: { width: 390, height: 844 } }); ctxs.push(ctx);
    await ctx.addInitScript(([dev, uid, seed]) => {
      window.__dev = dev; window.__uid = uid;
      if (!localStorage.getItem('__seeded')) { for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)); localStorage.setItem('__seeded', '1'); }
    }, [dev, uid, seed]);
    const pg = await ctx.newPage(); pg.setDefaultTimeout(SELF ? 6000 : 30000);
    pg.on('pageerror', (e) => bad.push('頁の例外 ' + dev + ': ' + String(e.message || e).slice(0, 200)));
    pg.on('console', (m) => { if (m.type() === 'error') bad.push('頁の console ' + dev + ': ' + m.text().slice(0, 200)); });
    return { pg, ctx };
  };
  const ctlRoom = (rid) => ({ room_id: rid, kind: 'shared', name: '会' + rid, role: 'kan', owner: true, rules: DB.get(rid).rules, at: 1 });
  const seedOf = (uid, rid) => ({ ['mj-rooms:' + uid]: [ctlRoom(rid)], ['mj-room:' + uid + ':' + rid]: clone(DB.get(rid).st), ['mj-synced:' + uid + ':' + rid]: '1' });
  const openR = async (pg, rid) => { await pg.goto(`http://127.0.0.1:${port}/taikyoku.html?room=${rid}`); await pg.waitForSelector('#vRoom .r-top', { timeout: 8000 }); };
  const txt = (pg, s) => pg.evaluate((x) => { const e = document.querySelector(x); return e ? e.textContent : null; }, s);
  const rn = (pg) => pg.evaluate(() => { const e = document.querySelector('#pReN'); return e ? e.dataset.k + ':' + e.dataset.lab : null; }); // 選び直しの印（字は出さない）
  const noJi = (pg) => pg.evaluate(() => { const b = document.body.innerText; const e = document.querySelector('#pReN'); return !/今の回から|押すだけでこの半荘|東南西北/.test(b) && (!e || (e.hidden && !e.textContent)); }); // 12-02 司さん「全部いらん」
  const has = async (pg, s) => !!(await pg.$(s));
  const writes = (dev) => LOG.filter((x) => x.dev === dev && x.fn === 'mj_write');
  const opsOf = (dev, name) => writes(dev).flatMap((w) => w.ops).filter((o) => o.op === name);
  const waitFor = async (fn, ms, step = 100) => { const t0 = Date.now(); for (;;) { if (await fn()) return Date.now() - t0; if (Date.now() - t0 > ms) return -1; await sleep(step); } };
  const kpk = (pg, k) => pg.click('#eKp [data-kp="' + k + '"]');
  const put = async (pg, i, v) => { await pg.locator('[data-c="' + i + '"]').click(); for (let j = 0; j < 9; j++) await kpk(pg, 'bs'); for (const ch of String(v)) await kpk(pg, ch === '-' ? 'neg' : ch); };
  const vis = (pg) => pg.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  const vals = (pg) => pg.evaluate(() => [...document.querySelectorAll('[data-c]')].map((x) => x.value));
  const disabled = (pg, s) => pg.evaluate((x) => { const e = document.querySelector(x); return e ? e.disabled : null; }, s);
  const rulesGo = async (pg, n) => { await pg.click('#barR'); await pg.waitForSelector('#rRules [data-players="' + n + '"]', { timeout: 8000 }); await pg.click('#rRules [data-players="' + n + '"]'); await pg.click('#rRuleGo'); };
  const only = process.env.ONLY || '';
  const want = (k) => !only || only.split(',').includes(k);
  const M3 = ['m1', 'm2', 'm3'];
  const base = (rules) => [
    { op: 'member_add', member_id: 'm1', name: '山田' }, { op: 'member_add', member_id: 'm2', name: '鈴木' },
    { op: 'member_add', member_id: 'm3', name: '佐藤' }, { op: 'member_add', member_id: 'm4', name: '高橋' },
    { op: 'session_add', session_id: 's1', date: '2026-11-22', rate: 100 }, { op: 'table_add', table_id: 't1', session_id: 's1', label: '卓1' },
    { op: 'table_seats', table_id: 't1', seats: rules.players === 3 ? M3 : M4 },
  ];
  const H1 = { op: 'hanchan_start', hanchan_id: 'h1', table_id: 't1', seats: M4, cells: [40000, 30000, 20000, 10000] };
  try {
    // A 4→3 をルールの頁で押す：覚えの人数の鍵だけ替わり、他（レート・チップ）は卓のまま・table_rules に人数3・次の回は打つ人を選び直す・follow:false で新しい卓へ
    if (want('A')) {
      MEMO = { ok: true, rules: { 3: { ...RL.defaultRules(3), rate: 50, chip_pt10: null, uma: [20, 0, -20], start_pts: 30000, return_pts: 35000 } }, last: 4 };
      mkRoomR('a1', [...base(RULES), H1], RULES);
      const A = await device('A1', 'u1', seedOf('u1', 'a1'));
      await openR(A.pg, 'a1'); await sleep(300);
      await A.pg.click('#barR'); await A.pg.waitForSelector('#rRules');
      ok('A 覚えを読みに行く（mj_my_rules）', (await waitFor(() => LOG.some((x) => x.dev === 'A1' && x.fn === 'mj_my_rules'), 8000)) >= 0);
      await A.pg.waitForSelector('#rRules [data-players="3"]', { timeout: 8000 });
      await A.pg.click('#rRules [data-players="3"]'); await A.pg.click('#rRuleGo');
      await waitFor(() => opsOf('A1', 'table_rules').length >= 1, 8000);
      const tr = opsOf('A1', 'table_rules')[0], r = tr && tr.rules;
      ok('A table_rules に人数3', r && r.players === 3, r);
      ok('A 人数の鍵は覚えから（ウマ 20/0/-20・持ち点 30000・返し 35000・赤 2・北 nuki）', r && JSON.stringify(r.uma) === '[20,0,-20]' && r.start_pts === 30000 && r.return_pts === 35000 && r.aka === 2 && r.kita === 'nuki', r);
      ok('A 他の鍵は卓のまま（レート 100・チップ 2.0）', r && r.rate === 100 && r.chip_pt10 === 20, r);
      await A.pg.waitForSelector('#pGo'); // NINZUU-KAE §2：組を替えた直後に人を選ぶ頁（部屋の頁を通らない）
      ok('A 印（字は出さない）「今の回から3人です。打つ人を選んでください。」', (await rn(A.pg)) === 'new:3人', await rn(A.pg));
      const pk = await A.pg.evaluate(() => [...document.querySelectorAll('#pBase [data-pick][aria-pressed="true"]')].map((b) => b.dataset.pick));
      ok('A(4d) 開いた時に押されているのは3人（前の4人の席の順で先の3人）・［始める］が押せる', JSON.stringify(pk) === JSON.stringify(['m1', 'm2', 'm3']) && (await disabled(A.pg, '#pGo')) === false, pk);
      await A.pg.click('#pGo'); await A.pg.waitForSelector('#vRoom .r-top'); ok('A NINZUU-START ルール替えの後の［始める］は卓の頁（点の頁を開かない）', (await A.pg.locator('[data-c]').count()) === 0); await sleep(500); await A.pg.click('#rAdd'); await A.pg.waitForSelector('[data-c="0"]');
      ok('A 点の箱は3つ', (await A.pg.locator('[data-c]').count()) === 3);
      await put(A.pg, 0, '45000'); await put(A.pg, 1, '30000'); await put(A.pg, 2, '15000'); await kpk(A.pg, 'ok');
      await A.pg.click('#eOk'); await A.pg.waitForSelector('#vRoom .r-top');
      await waitFor(() => opsOf('A1', 'hanchan_start').length >= 1, 8000);
      const hs = opsOf('A1', 'hanchan_start')[0], nt = DB.get('a1').st.tables.find((t) => t.table_id === 't1').next_table_id;
      ok('A 保存は follow:false・新しい卓・3人', hs && hs.follow === false && hs.table_id === nt && JSON.stringify(hs.seats) === JSON.stringify(M3) && hs.cells.length === 3, [hs, nt]);
      ok('A 倉庫に入った（新しい卓に3人の回）', DB.get('a1').st.hanchans.some((h) => h.table_id === nt && h.seats.length === 3));
    }
    // B 入力中に他の端末が 4→3 に替えた＝読み直しで選び直しへ・打った点は人ごとに残る・外した人の点は見せて送らない
    if (want('B')) {
      MEMO = { ok: true, rules: {}, last: 4 };
      mkRoomR('b1', [...base(RULES), H1], RULES);
      const A = await device('A2', 'u1', seedOf('u1', 'b1'));
      await openR(A.pg, 'b1'); await sleep(300);
      await A.pg.click('#rAdd'); await A.pg.waitForSelector('[data-c="3"]');
      await put(A.pg, 0, '40000'); await put(A.pg, 1, '30000'); await put(A.pg, 2, '20000'); await put(A.pg, 3, '10000'); await kpk(A.pg, 'ok');
      const r3 = R3();
      dbApply('b1', [{ op: 'table_rules', table_id: 't1', new_table_id: T2, rules: r3 }]); stamp(DB.get('b1').st);
      await vis(A.pg);
      ok('B 読み直しで選び直しの頁へ', (await waitFor(() => has(A.pg, '#pReN'), 8000)) >= 0, await txt(A.pg, '#title'));
      ok('B 印（字は出さない）「今の回から3人打ちです…」', (await rn(A.pg)) === 'n:3人打ち', await rn(A.pg));
      await A.pg.click('#pBase [data-pick="m4"]');
      ok('B 外した人：高橋 10,000', (await txt(A.pg, '#pOut')) === '外した人：高橋 10,000', await txt(A.pg, '#pOut'));
      await A.pg.click('#pGo'); await A.pg.waitForSelector('[data-c="0"]');
      ok('B 3人の点は残っている', JSON.stringify(await vals(A.pg)) === JSON.stringify(['40,000', '30,000', '20,000']), await vals(A.pg));
      const S = r3.start_pts;
      await put(A.pg, 0, String(S + 15000)); await put(A.pg, 1, String(S)); await put(A.pg, 2, String(S - 15000)); await kpk(A.pg, 'ok');
      await A.pg.click('#eOk'); await A.pg.waitForSelector('#vRoom .r-top');
      await waitFor(() => opsOf('A2', 'hanchan_start').length >= 1, 8000);
      const hs = opsOf('A2', 'hanchan_start')[0];
      ok('B 保存は鎖の最後（T2）へ3人・外した人の点は送らない', hs && hs.table_id === T2 && hs.follow === false && JSON.stringify(hs.seats) === JSON.stringify(M3) && hs.cells.length === 3 && !hs.cells.includes(10000), hs);
    }
    // C 3→4：選び直した［始める］で、鎖に回が在っても続きの卓に回が無ければ table_seats を送る（4人目のチップ）
    if (want('C')) {
      MEMO = { ok: true, rules: {}, last: 3 };
      const r3 = R3(), S = r3.start_pts;
      mkRoomR('c1', [...base(r3), { op: 'hanchan_start', hanchan_id: 'h1', table_id: 't1', seats: M3, cells: [S + 10000, S, S - 10000] }], r3);
      const A = await device('A3', 'u1', seedOf('u1', 'c1'));
      await openR(A.pg, 'c1'); await sleep(300);
      await rulesGo(A.pg, 4);
      await waitFor(() => opsOf('A3', 'table_rules').length >= 1, 8000);
      const tr = opsOf('A3', 'table_rules')[0];
      ok('C table_rules に人数4（既定の人数の鍵）', tr && tr.rules.players === 4 && JSON.stringify(tr.rules.uma) === '[20,10,-10,-20]' && tr.rules.aka === 3 && tr.rules.kita === 'none', tr);
      await A.pg.waitForSelector('#pGo'); // NINZUU-KAE §2：組を替えた直後に人を選ぶ頁（部屋の頁を通らない）
      ok('C 印（字は出さない）「今の回から4人です。打つ人を選んでください。」', (await rn(A.pg)) === 'new:4人', await rn(A.pg));
      ok('C 3人のままでは押せない', (await disabled(A.pg, '#pGo')) === true);
      await A.pg.click('#pBase [data-pick="m4"]');
      await A.pg.click('#pGo'); await A.pg.waitForSelector('#vRoom .r-top'); ok('C NINZUU-START ルール替えの後の［始める］は卓の頁（点の頁を開かない）', (await A.pg.locator('[data-c]').count()) === 0); await sleep(500); await A.pg.click('#rAdd'); await A.pg.waitForSelector('[data-c="3"]');
      await waitFor(() => opsOf('A3', 'table_seats').length >= 1, 8000);
      const nt = DB.get('c1').st.tables.find((t) => t.table_id === 't1').next_table_id;
      const ts = opsOf('A3', 'table_seats');
      ok('C 続きの卓へ table_seats（4人）', ts.length === 1 && ts[0].table_id === nt && JSON.stringify(ts[0].seats) === JSON.stringify(M4), [ts, nt]);
      await put(A.pg, 0, '40000'); await put(A.pg, 1, '30000'); await put(A.pg, 2, '20000'); await put(A.pg, 3, '10000'); await kpk(A.pg, 'ok');
      await A.pg.click('#eOk'); await A.pg.waitForSelector('#vRoom .r-top');
      await waitFor(() => opsOf('A3', 'hanchan_start').length >= 1, 8000);
      const hs = opsOf('A3', 'hanchan_start')[0];
      ok('C 保存は新しい卓へ4人', hs && hs.table_id === nt && hs.seats.length === 4 && hs.follow === false, hs);
    }
    // D 押した時に見えていた卓へ（follow:false）：開いた後に他の端末が区切っても、読み直す前に押した回は前の卓へ・一覧に「ルールを変える前に保存した回」
    if (want('D')) {
      MEMO = { ok: true, rules: {}, last: 4 };
      mkRoomR('d1', [...base(RULES), H1], RULES);
      const A = await device('A4', 'u1', seedOf('u1', 'd1'));
      await openR(A.pg, 'd1'); await sleep(300);
      await A.pg.click('#rAdd'); await A.pg.waitForSelector('[data-c="3"]');
      await put(A.pg, 0, '35000'); await put(A.pg, 1, '30000'); await put(A.pg, 2, '20000'); await put(A.pg, 3, '15000'); await kpk(A.pg, 'ok');
      // 区切りは押す直前（10秒の読み直しより前＝この端末はまだ知らない）
      dbApply('d1', [{ op: 'table_rules', table_id: 't1', new_table_id: T2, rules: RL.rulesOk({ ...RULES, uma: [30, 10, -10, -30] }).rules }]); stamp(DB.get('d1').st);
      await sleep(20);
      await A.pg.click('#eOk'); await A.pg.waitForSelector('#vRoom .r-top');
      await waitFor(() => opsOf('A4', 'hanchan_start').length >= 1, 8000);
      const hs = opsOf('A4', 'hanchan_start')[0];
      ok('D 押した時の卓（t1）へ follow:false', hs && hs.table_id === 't1' && hs.follow === false, hs);
      ok('D 倉庫でも前の卓に入った', DB.get('d1').st.hanchans.some((h) => h.hanchan_id === hs.hanchan_id && h.table_id === 't1'));
      await vis(A.pg);
      ok('D 一覧に「ルールを変える前に保存した回」', (await waitFor(async () => (await txt(A.pg, '#vRoom .r-late td')) === 'ルールを変える前に保存した回', 8000)) >= 0, await txt(A.pg, '#vRoom .r-hyou'));
      ok('D 前からの回には出ない（1つだけ）', (await A.pg.locator('#vRoom .r-late').count()) === 1);
    }
    // F 12-02 本番の不具合：4人3打ちの部屋で［3人］［4人］を押すと yon3 が R から戻った（3人は「3人打ちでは4人3打ちを選べません」・4人は黙って4人3打ちのまま）／3人→4人3打ちは yon3 true
    if (want('F')) {
      MEMO = { ok: true, rules: {}, last: 4 };
      const R4y = RL.rulesOk({ ...RULES, yon3: true }).rules, r3 = R3(), S = r3.start_pts;
      const cases = [
        ['f1', R4y, '3', [...base(R4y), H1], (r) => r && r.players === 3 && !('yon3' in r), '4人3打ち→3人'],
        ['f2', R4y, '4', [...base(R4y), H1], (r) => r && r.players === 4 && !('yon3' in r), '4人3打ち→4人'],
        ['f3', r3, '"4y"', [...base(r3), { op: 'hanchan_start', hanchan_id: 'h1', table_id: 't1', seats: M3, cells: [S + 10000, S, S - 10000] }], (r) => r && r.players === 4 && r.yon3 === true, '3人→4人3打ち'],
      ];
      let i = 0;
      for (const [rid, rules, btn, ops, good, nm] of cases) {
        mkRoomR(rid, ops, rules);
        const A = await device('F' + (++i), 'u1', seedOf('u1', rid));
        await openR(A.pg, rid); await sleep(300);
        await A.pg.click('#barR'); await A.pg.waitForSelector("#rRules [data-players='" + btn + "']", { timeout: 8000 });
        await A.pg.click("#rRules [data-players='" + btn + "']"); await A.pg.click('#rRuleGo');
        await waitFor(() => opsOf('F' + i, 'table_rules').length >= 1, 8000);
        const tr = opsOf('F' + i, 'table_rules')[0];
        ok('F ' + nm + '：table_rules の人数と yon3', good(tr && tr.rules), tr);
        ok('F ' + nm + '：赤字なし', !(await txt(A.pg, '#rRuleErr')), await txt(A.pg, '#rRuleErr'));
      }
    }
    // N NINZUU-KAE v1.1（ninzuu_kae_sadame_v1.md §6）：組（4人・3人・4人3打ち）を替えたら点の前に人を選ぶ頁を必ず通す
    if (want('N')) {
      MEMO = { ok: true, rules: {}, last: 4 };
      const R4y = RL.rulesOk({ ...RULES, yon3: true }).rules, R4yU = RL.rulesOk({ ...RULES, yon3: true, uma: [30, 10, -10, -30] }).rules, r3 = R3(), S = r3.start_pts;
      const T3 = '00000000-0000-4000-8000-000000000003';
      const pressed = (pg) => pg.evaluate(() => [...document.querySelectorAll('#pBase [data-pick][aria-pressed="true"]')].map((b) => b.dataset.pick));
      const Y4 = "#rRules [data-players='\"4y\"']";
      const toY4 = async (pg) => { await pg.click('#barR'); await pg.waitForSelector(Y4, { timeout: 8000 }); await pg.click(Y4); await pg.click('#rRuleGo'); };
      const NEW = (lab) => 'new:' + lab;
      const KAE = (lab) => 'kae:' + lab;
      const H2y = { op: 'hanchan_start', hanchan_id: 'h2', table_id: T2, seats: M4, cells: [45000, 30000, 15000, 10000] };
      const room = async (rid, ops, rules, dev) => { mkRoomR(rid, ops, rules); const D = await device(dev, 'u1', seedOf('u1', rid)); await openR(D.pg, rid); await sleep(300); return D.pg; };
      // E1＋E6 4→4人3打ち：保存の直後に選ぶ頁・前の4人が押されている・［始める］で箱4つ・前の半荘は替わらない
      let pg = await room('n1', [...base(RULES), H1], RULES, 'N1');
      await toY4(pg);
      ok('N1 保存の直後に選ぶ頁', (await waitFor(() => has(pg, '#pReN'), 8000)) >= 0, await txt(pg, '#title'));
      ok('N1 印（字は出さない）「今の回から4人3打ちです。打つ人を選んでください。」', (await rn(pg)) === NEW('4人3打ち'), await rn(pg));
      ok('N1 帯・名簿の下・始めるの下の字が無い（全部いらん）', await noJi(pg));
      { // 12-02 コンサル：名前を打った時の候補の下・同じ名前の下にも説明の字を出さない（全部いらん・同じ頁の残り）
        const candJi = () => pg.evaluate(() => !/押すとその人|打った字の頭|2人目は足せない/.test(document.body.innerText));
        await pg.fill('#pNew', 'たなか'); await sleep(300);
        ok('N1 新しい名前を打つ：候補は出ない（12-05 司さん「候補も除けて登録で統一」）・説明の字が無い・［登録］は在る', (await candJi()) && (await txt(pg, '#pCand')) === '' && (await txt(pg, '#pAdd')) === '登録', await txt(pg, '#pCand'));
        const nm0 = await pg.evaluate(() => document.querySelector('#pBase [data-pick]').textContent);
        await pg.fill('#pNew', nm0); await pg.click('#pAdd'); await pg.waitForSelector('#pDup', { timeout: 8000 });
        ok('N1 名簿と同じ名前を打つ：説明の字が無い', await candJi(), await txt(pg, '#pCand'));
        await pg.fill('#pNew', ''); await pg.waitForSelector('#pCand:empty', { state: 'attached', timeout: 8000 });
      }
      ok('N1 前の4人が押されている', JSON.stringify(await pressed(pg)) === JSON.stringify(M4), await pressed(pg));
      const tr = opsOf('N1', 'table_rules')[0];
      ok('N1 table_rules は4人3打ち', tr && tr.rules.players === 4 && tr.rules.yon3 === true, tr);
      await pg.click('#pGo'); await pg.waitForSelector('#vRoom .r-top'); // NINZUU-START（12-11 司さん「入力画面から始まるバグ」）
      ok('N1 ［始める］で卓の頁（点の頁を開かない・半荘を送らない）', (await pg.locator('[data-c]').count()) === 0 && opsOf('N1', 'hanchan_start').length === 0);
      await sleep(500); await pg.click('#rAdd'); await pg.waitForSelector('[data-c="3"]'); // 2度押しの守り（400ms）の外＝人が押し直す間合い
      ok('N1 ［点を入れる］で選んだ人のまま点の頁（選ぶ頁を2度通さない）', !(await has(pg, '#pGo')));
      ok('N1 点の箱は4つ', (await pg.locator('[data-c]').count()) === 4);
      const h1 = DB.get('n1').st.hanchans.find((h) => h.hanchan_id === 'h1');
      ok('N1(E6) 前の半荘の点・席・卓は替わらない', h1 && h1.table_id === 't1' && JSON.stringify(h1.seats) === JSON.stringify(M4) && JSON.stringify(h1.cells) === JSON.stringify(H1.cells) && !DB.get('n1').st.tables.find((t) => t.table_id === 't1').rules.yon3, h1);
      { // NINZUU-START 2度押し：［始める］の同じ所をすぐもう一度押しても、卓の頁の釦（［点を入れる］等）を押さない＝点の頁を開かない
        const p2 = await room('n1t', [...base(RULES), H1], RULES, 'N1t');
        const p0 = await room('n1u', [...base(RULES), H1], RULES, 'N1u'); await toY4(p0); await p0.waitForSelector('#pGo', { timeout: 8000 }); await p0.click('#pGo'); await p0.waitForSelector('#vRoom .r-top'); await sleep(300);
        const rb = await p0.locator('#rAdd').boundingBox(), cx = rb.x + rb.width / 2, cy = rb.y + rb.height / 2; // 同じ形の部屋で［始める］の後の卓の頁の［点を入れる］の所を先に測る（12-11 ［名簿を直す］を頭へ移して［始める］の高さが変わった＝並びに頼らない）
        await toY4(p2); await p2.waitForSelector('#pGo', { timeout: 8000 });
        await p2.evaluate(([x, y]) => document.querySelector('#pGo').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1, clientX: x, clientY: y })), [cx, cy]); // 1つ目＝指が［始める］のその所に当たった押し
        await p2.waitForSelector('#vRoom .r-top'); await sleep(60);
        const hit = await p2.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); const b = e && e.closest('button, a'); return b ? (b.id || b.textContent.trim()) : ''; }, [cx, cy]);
        await p2.mouse.click(cx, cy); await sleep(800); // 2つ目＝同じ所（400ms の中）
        ok('N1t 2度押しの2つ目で点の頁を開かない（卓の頁のまま・半荘を送らない）', (await p2.locator('[data-c]').count()) === 0 && !!(await p2.$('#vRoom .r-top')) && opsOf('N1t', 'hanchan_start').length === 0, hit);
        ok('N1t 2つ目の押しの所に卓の頁の釦が在る（試しが効く形）', hit !== '', hit);
      }
      // E2 4人3打ち→3：3人そろうまで押せない
      pg = await room('n2', [...base(R4y), H1], R4y, 'N2');
      await rulesGo(pg, 3);
      ok('N2 保存の直後に選ぶ頁（印（字は出さない）「今の回から3人です。…」）', (await waitFor(() => has(pg, '#pReN'), 8000)) >= 0 && (await rn(pg)) === NEW('3人'), await rn(pg));
      ok('N2(4d) 開いた時に押されているのは3人（前の4人の席の順で先の3人）・［始める］が押せる', JSON.stringify(await pressed(pg)) === JSON.stringify(['m1', 'm2', 'm3']) && (await disabled(pg, '#pGo')) === false, await pressed(pg));
      await pg.click('#pBase [data-pick="m4"]');
      ok('N2(4d) 4人目は入らず字で知らせる', (await pressed(pg)).length === 3 && /もう3人です/.test(await txt(pg, '#pErr')), [await pressed(pg), await txt(pg, '#pErr')]);
      await pg.click('#pBase [data-pick="m3"]'); await pg.click('#pBase [data-pick="m4"]');
      ok('N2(4d) 1人外して入れ替えると押せる', JSON.stringify(await pressed(pg)) === JSON.stringify(['m1', 'm2', 'm4']) && (await disabled(pg, '#pGo')) === false, await pressed(pg));
      // 4d：他の端末が 4→3人に替えた後の［点を入れる］・戻って入り直す・読み直す＝どれも3人で開く
      pg = await room('n2b', [...base(RULES), H1, split(r3)], RULES, 'N2b');
      await sleep(450); await pg.click('#rAdd'); await pg.waitForSelector('#pGo');
      ok('N2b(4d) ［点を入れる］で3人だけ押されて開く', JSON.stringify(await pressed(pg)) === JSON.stringify(['m1', 'm2', 'm3']) && (await disabled(pg, '#pGo')) === false, await pressed(pg));
      await pg.click('#barBack'); await pg.waitForSelector('#vRoom .r-top');
      await sleep(500); await pg.click('#rAdd'); await pg.waitForSelector('#pGo');
      ok('N2b(4d) 戻って入り直しても3人', (await pressed(pg)).length === 3, await pressed(pg));
      await pg.reload(); await sleep(300); await pg.waitForSelector('#vRoom .r-top, #pGo', { timeout: 8000 });
      if (!(await has(pg, '#pGo'))) { await sleep(450); await pg.click('#rAdd'); await pg.waitForSelector('#pGo'); }
      ok('N2b(4d) 読み直しても3人', (await pressed(pg)).length === 3, await pressed(pg));
      await pg.click('#pGo'); await pg.waitForSelector('[data-c="2"]');
      ok('N2b(4d) ［始める］で点の箱は3つ', (await pg.locator('[data-c]').count()) === 3);
      // E3 3→4人3打ち：4人目を足す
      pg = await room('n3', [...base(r3), { op: 'hanchan_start', hanchan_id: 'h1', table_id: 't1', seats: M3, cells: [S + 10000, S, S - 10000] }], r3, 'N3');
      await toY4(pg);
      ok('N3 保存の直後に選ぶ頁（印（字は出さない）「今の回から4人3打ちです。…」）', (await waitFor(() => has(pg, '#pReN'), 8000)) >= 0 && (await rn(pg)) === NEW('4人3打ち'), await rn(pg));
      ok('N3 3人では押せない', (await disabled(pg, '#pGo')) === true);
      await pg.click('#pBase [data-pick="m4"]');
      await pg.click('#pGo'); await pg.waitForSelector('#vRoom .r-top'); // NINZUU-START：ルール替えの後の［始める］は卓の頁
      ok('N3 ［始める］で卓の頁（点の頁を開かない）', (await pg.locator('[data-c]').count()) === 0 && opsOf('N3', 'hanchan_start').length === 0);
      await sleep(500); await pg.click('#rAdd'); await pg.waitForSelector('[data-c="3"]');
      ok('N3 点の箱は4つ', (await pg.locator('[data-c]').count()) === 4);
      // E4 他の端末が替えた後の［点を入れる］＝席の数が合っていても選ぶ頁・戻ればまた選ぶ頁・［始める］の後は点の頁へ直に
      pg = await room('n4', [...base(RULES), H1, split(R4y)], RULES, 'N4');
      await sleep(450); await pg.click('#rAdd'); await pg.waitForSelector('#pGo');
      ok('N4 ［点を入れる］で選ぶ頁', (await rn(pg)) === NEW('4人3打ち'), await rn(pg));
      await pg.click('#barBack'); await pg.waitForSelector('#vRoom .r-top');
      await sleep(500); await pg.click('#rAdd'); await pg.waitForSelector('#pGo');
      ok('N4 選ばずに戻ったらまた選ぶ頁', await has(pg, '#pReN'));
      await pg.click('#pGo'); await pg.waitForSelector('[data-c="3"]');
      await pg.click('#barBack'); await pg.waitForSelector('#vRoom .r-top');
      await sleep(500); await pg.click('#rAdd'); await pg.waitForSelector('[data-c="3"]');
      ok('N4 ［始める］の後は点の頁へ直に', !(await has(pg, '#pGo')));
      { // 12-02 本番前 taiketsu 止め：4→4人3打ちで1人替えて［始める］→点を入れず戻る→［点を入れる］＝選んだ面子のまま（前の半荘の面子に黙って戻らない＝点が別の人に付く）
        const nm = (p) => p.evaluate(() => [...document.querySelectorAll('.r-er-n')].map((x) => x.textContent));
        pg = await room('n4b', [...base(RULES), { op: 'member_add', member_id: 'm5', name: '田中' }, H1, split(R4y)], RULES, 'N4b');
        await sleep(450); await pg.click('#rAdd'); await pg.waitForSelector('#pGo');
        await pg.click('#pBase [data-pick="m4"]'); await pg.click('#pBase [data-pick="m5"]');
        await pg.click('#pGo'); await pg.waitForSelector('[data-c="3"]');
        ok('N4b 選んだ面子（田中）で点の頁', JSON.stringify(await nm(pg)) === JSON.stringify(['山田', '鈴木', '佐藤', '田中']), await nm(pg));
        await pg.click('#barBack'); await pg.waitForSelector('#vRoom .r-top');
        await sleep(450); await pg.click('#rAdd'); await pg.waitForSelector('[data-c="3"], #pGo');
        ok('N4b 戻ってもう一度［点を入れる］＝選んだ面子のまま（高橋に戻らない）', JSON.stringify(await nm(pg)) === JSON.stringify(['山田', '鈴木', '佐藤', '田中']), await nm(pg));
        // 4／4 のまま新しい名前を足す＝5人目は入らず字で知らせる（黙って入らないにしない・5人を送らない）
        pg = await room('n4c', [...base(RULES), H1, split(R4y)], RULES, 'N4c');
        await sleep(450); await pg.click('#rAdd'); await pg.waitForSelector('#pGo');
        await pg.fill('#pNew', 'ごにんめ'); await pg.click('#pAdd'); await pg.waitForSelector('#pErr:not(:empty)');
        ok('N4c 4／4 で新しい人を足す＝押されたのは4人のまま・字で知らせる', (await pressed(pg)).length === 4 && /もう4人です/.test(await txt(pg, '#pErr')), [await pressed(pg), await txt(pg, '#pErr')]);
        // 12-02 総当たり2 P1：［始める］の前に ‹ で戻って入り直す＝選びかけ（田中）のまま（前の半荘の面子へ黙って戻らない）
        pg = await room('n4d', [...base(RULES), { op: 'member_add', member_id: 'm5', name: '田中' }, H1, split(R4y)], RULES, 'N4d');
        await sleep(450); await pg.click('#rAdd'); await pg.waitForSelector('#pGo');
        await pg.click('#pBase [data-pick="m4"]'); await pg.click('#pBase [data-pick="m5"]');
        await pg.click('#barBack'); await pg.waitForSelector('#vRoom .r-top');
        await sleep(450); await pg.click('#rAdd'); await pg.waitForSelector('#pGo');
        ok('N4d ［始める］の前に戻って入り直す＝選びかけ（田中）のまま', JSON.stringify((await pressed(pg)).sort()) === JSON.stringify(['m1', 'm2', 'm3', 'm5']), await pressed(pg));
        // 読み直し・他の端末：卓の席（［始める］で送った面子＝田中）が在れば、前の半荘の面子（高橋）より先に押した形で開く
        pg = await room('n4e', [...base(RULES), { op: 'member_add', member_id: 'm5', name: '田中' }, H1, split(R4y), { op: 'table_seats', table_id: T2, seats: ['m1', 'm2', 'm3', 'm5'] }], RULES, 'N4e');
        await sleep(450); await pg.click('#rAdd'); await pg.waitForSelector('#pGo');
        ok('N4e 卓の席（田中）が在る組替えの卓＝選ぶ頁は田中で開く（高橋に戻らない）', JSON.stringify((await pressed(pg)).sort()) === JSON.stringify(['m1', 'm2', 'm3', 'm5']), await pressed(pg));
        // 12-07 SIM R3：ふつうの部屋で［人を替える］→田中を選ぶ→［始める］→点を入れずに戻って入り直す＝田中のまま（高橋に黙って戻らない）
        const nms = (pg) => pg.evaluate(() => [...document.querySelectorAll('.r-er-n')].map((x) => x.textContent));
        pg = await room('n4f', [...base(RULES), { op: 'member_add', member_id: 'm5', name: '田中' }, H1], RULES, 'N4f');
        await sleep(450); await pg.click('#rAdd'); await pg.waitForSelector('#ePeople'); await pg.click('#ePeople'); await pg.waitForSelector('#pGo');
        await pg.click('#pBase [data-pick="m4"]'); await pg.click('#pBase [data-pick="m5"]');
        await pg.click('#pGo'); await pg.waitForSelector('[data-c="3"]');
        await pg.click('#barBack'); await pg.waitForSelector('#vRoom .r-top');
        await sleep(450); await pg.click('#rAdd'); await pg.waitForSelector('[data-c="3"]');
        ok('N4f ［人を替える］で田中→［始める］→点なしで戻って入り直す＝田中のまま', (await nms(pg)).includes('田中') && !(await nms(pg)).includes('高橋'), await nms(pg));
        // 12-07 本番前 taiketsu 止め：［人を替える］で田中を入れて保存→他の端末がその半荘を取り消して高橋で入れ直す＝この端末の次の［入れる］は高橋（取り消した田中を出さない）
        pg = await room('n4g', [...base(RULES), { op: 'member_add', member_id: 'm5', name: '田中' }, H1], RULES, 'N4g');
        await sleep(450); await pg.click('#rAdd'); await pg.waitForSelector('#ePeople'); await pg.click('#ePeople'); await pg.waitForSelector('#pGo');
        await pg.click('#pBase [data-pick="m4"]'); await pg.click('#pBase [data-pick="m5"]');
        await pg.click('#pGo'); await pg.waitForSelector('[data-c="3"]');
        for (let i = 0; i < 4; i++) await put(pg, i, [40000, 30000, 20000, 10000][i]); await kpk(pg, 'ok'); await pg.click('#eOk');
        await waitFor(() => opsOf('N4g', 'hanchan_start').length > 0, 6000);
        const h4g = opsOf('N4g', 'hanchan_start')[0];
        ok('N4g 田中で保存した', !!h4g && h4g.seats.includes('m5') && !h4g.seats.includes('m4'), h4g && h4g.seats);
        await waitFor(() => DB.get('n4g').st.hanchans.length === 2, 6000);
        dbApply('n4g', [{ op: 'hanchan_void', hanchan_id: h4g.hanchan_id }, { op: 'hanchan_start', hanchan_id: 'h4g2', table_id: 't1', seats: M4, cells: [40000, 30000, 20000, 10000] }]);
        await vis(pg); await waitFor(async () => pg.evaluate(() => document.body.textContent.includes('3回目')), 6000); await sleep(900);
        await sleep(450); await pg.click('#rAdd'); await pg.waitForSelector('[data-c="3"], #pGo');
        ok('N4g 他の端末が取り消して高橋で入れ直した後＝高橋で開く（取り消した田中を出さない）', (await nms(pg)).includes('高橋') && !(await nms(pg)).includes('田中'), await nms(pg));
        // 12-02 本番前 taiketsu 止め：途中で［人を替える］（高橋→田中）の後に組を替える＝卓の席は前の卓から写しただけ（高橋）＝前の半荘の面子（田中）で開く（点・お金が高橋へ行かない）
        pg = await room('n4f', [...base(RULES), { op: 'member_add', member_id: 'm5', name: '田中' }, H1, H2, split(R4y)], RULES, 'N4f');
        await sleep(450); await pg.click('#rAdd'); await pg.waitForSelector('#pGo');
        ok('N4f 人を替えた後の組替え＝写しただけの卓の席（高橋）でなく前の半荘の面子（田中）で開く', JSON.stringify((await pressed(pg)).sort()) === JSON.stringify(['m1', 'm2', 'm3', 'm5']), await pressed(pg));
      }
      // E9（止め1）4→4人3打ち→ウマだけ替える：P は半荘が入った卓（1つ前の卓ではない）＝まだ選ぶ頁
      pg = await room('n9', [...base(RULES), H1, split(R4y), split(R4yU, T2, T3)], RULES, 'N9');
      await sleep(450); await pg.click('#rAdd'); await pg.waitForSelector('#pGo, [data-c="3"]');
      ok('N9 ウマだけ替えた後も選ぶ頁', (await rn(pg)) === NEW('4人3打ち'), await txt(pg, '#title'));
      // E7 ウマだけ替えた（組は同じ）＝今まで通り点の頁
      pg = await room('n7', [...base(RULES), H1, split(umaR([30, 10, -10, -30]))], RULES, 'N7');
      await sleep(450); await pg.click('#rAdd'); await pg.waitForSelector('#pGo, [data-c="3"]');
      ok('N7 組が同じなら点の頁', !(await has(pg, '#pGo')) && (await pg.locator('[data-c]').count()) === 4, await txt(pg, '#title'));
      // E8 新しい卓に半荘が1本入った後は門が消える
      pg = await room('n8', [...base(RULES), H1, split(R4y), H2y], RULES, 'N8');
      await sleep(450); await pg.click('#rAdd'); await pg.waitForSelector('#pGo, [data-c="3"]');
      ok('N8 1本入った後は点の頁へ直に', !(await has(pg, '#pGo')), await txt(pg, '#title'));
      // E10（止め2）開いている回が在るまま 4→4人3打ち＝部屋の頁・［点を入れる］は開いている回を前のルールで開く
      pg = await room('n10', [...base(RULES), { op: 'hanchan_start', hanchan_id: 'h1', table_id: 't1', seats: M4, cells: [40000, null, null, null] }], RULES, 'N10');
      await toY4(pg);
      await waitFor(() => opsOf('N10', 'table_rules').length >= 1, 8000); await sleep(800);
      ok('N10 開いている回が在れば部屋の頁（選ぶ頁でない）', !(await has(pg, '#pGo')) && (await has(pg, '#vRoom .r-top')), await txt(pg, '#title'));
      await sleep(450); await pg.click('#rAdd'); await pg.waitForSelector('#pGo, [data-c="3"]');
      ok('N10 開いている回を開く（1回目の点を直す）', !(await has(pg, '#pGo')) && ((await txt(pg, '#title')) || '').startsWith('1回目'), await txt(pg, '#title'));
      const o10 = DB.get('n10').st.hanchans.find((h) => h.hanchan_id === 'h1');
      ok('N10 開いている回の卓と席は替わらない', o10 && o10.table_id === 't1' && JSON.stringify(o10.seats) === JSON.stringify(M4), o10);
      // E5 新しい回の点の頁を開いている間に他の端末が 4→4人3打ち＝選び直し・打った点が残る
      pg = await room('n5', [...base(RULES), H1], RULES, 'N5');
      await sleep(450); await pg.click('#rAdd'); await pg.waitForSelector('[data-c="3"]');
      await put(pg, 0, '40000'); await put(pg, 1, '30000'); await kpk(pg, 'ok');
      dbApply('n5', [split(R4y)]); stamp(DB.get('n5').st);
      await vis(pg);
      ok('N5 選び直し（印（字は出さない）「今の回から4人3打ちです。打つ人を選び直してください…」）', (await waitFor(() => has(pg, '#pReN'), 8000)) >= 0 && (await rn(pg)) === KAE('4人3打ち'), await rn(pg));
      await pg.click('#pGo'); await pg.waitForSelector('[data-c="3"]');
      ok('N5 打った点が残る', JSON.stringify((await vals(pg)).slice(0, 2)) === JSON.stringify(['40,000', '30,000']), await vals(pg));
      // E11（任意1）他の端末が替えて新しい卓に1本入れた後に読み直す＝それでも選び直し
      pg = await room('n11', [...base(RULES), H1], RULES, 'N11');
      await sleep(450); await pg.click('#rAdd'); await pg.waitForSelector('[data-c="3"]');
      await put(pg, 0, '40000'); await kpk(pg, 'ok');
      dbApply('n11', [split(R4y)]); dbApply('n11', [H2y]); stamp(DB.get('n11').st);
      await vis(pg);
      ok('N11 1本入った後に読み直しても選び直し', (await waitFor(() => has(pg, '#pReN'), 8000)) >= 0 && (await rn(pg)) === KAE('4人3打ち'), await txt(pg, '#title'));
    }
    // E 覚えが読めない時に人数を押す＝既定＋帯（黙らない）
    // W LGSWAP 2本目 本番前 taiketsu 止め2（お金）：ふつうの部屋の［人を替える］→1枚の頁で4人→3人＝覚えのルールが読めない間は table_rules を送らない（既定のウマ・持ち点へ黙って落とさない）・字が出る／読めたら覚えのルールで送る
    if (want('W')) {
      MEMO = { ok: false, err: 'net' };
      mkRoomR('w1', [...base(RULES), H1], RULES);
      const A = await device('W1', 'u1', seedOf('u1', 'w1'));
      await openR(A.pg, 'w1'); await A.pg.waitForSelector('#rLwSwapN', { timeout: 8000 }); await sleep(450);
      await A.pg.click('#rLwSwapN'); await A.pg.waitForSelector('#pLwGo', { timeout: 8000 }); await sleep(300);
      await A.pg.$eval('#pLwList [data-lwout="m4"]', (b) => b.click());
      const w0 = writes('W1').length;
      await A.pg.click('#pLwGo'); await sleep(600);
      ok('W 覚えが読めない：［対局を始める］で何も送らない・字「前のルールが読めません。電波を確かめてもう一度押してください。」・頁のまま', writes('W1').length === w0 && (await txt(A.pg, '#pErr')) === '前のルールが読めません。電波を確かめてもう一度押してください。' && (await has(A.pg, '#pLwGo')), { w: writes('W1').length - w0, e: await txt(A.pg, '#pErr') });
      const U3 = [25, 5, -30];
      MEMO = { ok: true, rules: { 3: { ...R3(), uma: U3, start_pts: 40000, return_pts: 40000 } }, last: 4 };
      await A.pg.click('#pLwGo'); await sleep(600); // 押した時に読み直し（まだ読み中なら字で止まる）
      if (!opsOf('W1', 'table_rules').length) { await sleep(600); await A.pg.click('#pLwGo'); }
      await waitFor(() => opsOf('W1', 'table_rules').length > 0, 5000);
      const tr = opsOf('W1', 'table_rules')[0];
      ok('W 読めた後：table_rules は3人・ウマと持ち点は覚えの値（既定でない）・1回だけ', !!tr && tr.rules.players === 3 && JSON.stringify(tr.rules.uma) === JSON.stringify(U3) && tr.rules.start_pts === 40000 && opsOf('W1', 'table_rules').length === 1, tr && tr.rules);
    }
    if (want('E')) {
      MEMO = { ok: false, err: 'net' };
      mkRoomR('e1', [...base(RULES), H1], RULES);
      const A = await device('A5', 'u1', seedOf('u1', 'e1'));
      await openR(A.pg, 'e1'); await sleep(300);
      await A.pg.click('#barR'); await A.pg.waitForSelector('#rRules [data-players="3"]', { timeout: 8000 });
      ok('E 押す前は帯なし', (await A.pg.locator('#rMemo:not([hidden])').count()) === 0);
      await A.pg.click('#rRules [data-players="3"]');
      ok('E 帯「前のルールが読めないので、いつものルールで出しています。」', (await A.pg.locator('#rMemo:not([hidden])').count()) === 1 && (await txt(A.pg, '#rMemo')) === '前のルールが読めないので、いつものルールで出しています。');
    }
  } catch (e) { if (process.env.DBG) for (const c of ctxs) for (const p of c.pages()) console.log('DBG', await p.evaluate(() => [document.title, (document.querySelector('#title') || {}).textContent, document.querySelector('#eKp') && document.querySelector('#eKp').hidden, (document.activeElement || {}).outerHTML, [...document.querySelectorAll('[data-c]')].map((x) => x.value)]).catch(() => null)); fail++; bad.push('止まった: ' + String(e.message || e).split('\n').slice(0, 6).join(' | ')); }
  for (const c of ctxs) await c.close().catch(() => {});
  return { pass, fail, bad };
}

const G = 'js/gamen-room.mjs', GR = 'js/gamen-rules.mjs';
const MUT = [
  { file: G, from: "lockPlayers: !memOk, midGame: true,", to: 'lockPlayers: !memOk,', name: '途中の人数替えで覚えを全部写す（A）', only: 'A' },
  { file: G, from: "      const rr = { ...ruleCtl.full(), ...ruleCtl.read() };", to: '      const rr = { ...R, ...ruleCtl.read(), players: R.players };', name: '人数を送らない（A・C）', only: 'A,C' },
  { file: G, from: "      const rr = { ...ruleCtl.full(), ...ruleCtl.read() };", to: '      const rr = { ...R, ...ruleCtl.read() };', also: [{ file: GR, from: "      for (const k of RULE_KEYS) if (Object.prototype.hasOwnProperty.call(r, k.key)) keep[k.key] = JSON.parse(JSON.stringify(r[k.key]));", to: '' }], name: '画面に出ない人数の鍵（赤・北）を前のまま送る（A・C）＝full() と P-d の read() の keep を両方外す', only: 'A,C' },
  { file: G, from: "  const needReN = () => { const t = eFollow(); return", to: '  const needReN = () => { return false; const t = eFollow(); return', name: '入力中に人数が替わっても選び直さない（B）', only: 'B' },
  { file: G, from: "    e.seats.forEach((m, i) => { if (String(e.cells[i]).trim() !== '') carry[m] = e.cells[i]; else delete carry[m]; });", to: '', name: '打った点を残さない（B）', only: 'B' },
  { file: G, from: "(out.length ? '<p class=\"r-hint\" id=\"pOut\">", to: "(false ? '<p class=\"r-hint\" id=\"pOut\">", name: '外した人の点を見せない（B）', only: 'B' },
  { file: G, from: "(none(ch) || (none([t.table_id]) && cn(t.seats || []) !== cn(seats)))", to: 'none(ch)', name: '続きの卓に table_seats を送らない（C）', only: 'C' },
  { file: G, from: "cells: e.num, lost: e.lostNum, follow: false, seen_n:", to: 'cells: e.num, lost: e.lostNum, follow: true, seen_n:', name: 'follow:true のまま（D）', only: 'D' },
  { file: G, from: "      if (r.late) h +=", to: '      if (false) h +=', name: 'late の行を出さない（D）', only: 'D' },
  { file: G, from: "    const onBad = () => { ruleMemo = true;", to: '    const onBad = () => { return; ruleMemo = true;', name: '読めない帯を出さない（E）', only: 'E' },
  { file: G, from: "      const rr = { ...ruleCtl.full(), ...ruleCtl.read() };", to: '      const rr = { ...R, ...ruleCtl.full(), ...ruleCtl.read() };', name: '12-02 本番の不具合：送る rules の下に R を敷く（4人3打ち→3人・4人で yon3 が戻る・F）', only: 'F' },
  { file: G, from: "/* 12-02 司さん「全部いらん」＝帯の字は出さない・選び直しの印だけ */", to: "+ '<p class=\"r-hint\">押すだけでこの半荘に入る。</p>'", name: '全部いらん：名簿の下の字を戻す（N1）', only: 'N' },
  { file: G, from: "if (!typed || key !== candKey) { box.innerHTML = ''; return; }", to: "if (!typed) { box.innerHTML = ''; return; } if (key !== candKey) { box.innerHTML = '<p class=\"sec\">候補</p>'; return; }", name: '12-05 候補を戻す（打っただけで箱に字が出る・N1）', only: 'N' },
  { file: G, from: ": dS || kSeats || ls || preSeats();", to: ': ls || kSeats || preSeats();', name: 'taiketsu 止め：印の後も前の半荘の席を先にする（N4b）', only: 'N' },
  { file: G, from: "renderPick(); if (full) el.querySelector('#pErr')", to: "renderPick(); if (false) el.querySelector('#pErr')", name: '5人目を足した時の字を出さない（N4c）', only: 'N' },
  { file: G, from: ": dS || kSeats || ls || preSeats();", to: ': kSeats || ls || preSeats();', name: 'SIM R3：［人を替える］で選んだ席を戻った後に使わない（N4f）', only: 'N' },
  { file: G, from: "seats: (d ? d.filter(actOf) : tOk ? tS : ls ||", to: 'seats: (tOk ? tS : ls ||', name: '総当たり2 P1：戻った時の選びかけを使わない（N4d）', only: 'N' },
  { file: G, from: "seats: (d ? d.filter(actOf) : tOk ? tS : ls ||", to: 'seats: (d ? d.filter(actOf) : ls ||', name: '読み直し・他の端末：卓の席より前の半荘の席を先にする（N4e）', only: 'N' },
  { file: G, from: "const tOk = !cp && Array.isArray(tS)", to: 'const tOk = Array.isArray(tS)', name: 'taiketsu 止め：写しただけの卓の席を［始める］で送った席として使う（N4f）', only: 'N' },
  { file: G, from: '    if (!lw && p.seats.length > n) p.seats = p.seats.slice(0, n);', to: '', name: '4d：n 人を超えて押した形で開く（N2・N2b）', only: 'N' },
  { file: G, from: "  function needPick(t) { if (!t ||", to: '  function needPick(t) { return false; if (!t ||', name: 'NINZUU：組が替わっても選ぶ頁を出さない（N）', only: 'N' },
  { file: G, from: "if (liveIn(ch[j])) return st.tables", to: 'return st.tables', name: 'NINZUU 止め1：P を1つ前の卓にする（N9）', only: 'N' },
  { file: G, from: " && needPick(table) && !chainOpen(table)) {", to: ' && needPick(table)) {', name: 'NINZUU 止め2：開いている回が在っても選ぶ頁へ（N10）', only: 'N' },
  { file: G, from: "!chainOpen(table)) { kumiPick(table, { fromRule: true }); return; }", to: '!chainOpen(table)) { }', name: 'NINZUU §2：保存の直後に選ぶ頁を出さない（N1）', only: 'N' },
  { file: G, from: "if (!lgT && needPick(table) && !pickedK.has(table.table_id)) { kumiPick(table); return; }", to: '', name: 'NINZUU §3：［点を入れる］の門が無い（N4・N9）', only: 'N' },
  { file: G, from: "quietTap(ev, '#ePeople, #vRoom button, #vRoom a');", to: "quietTap(ev, '#ePeople');", name: 'NINZUU-START：［始める］の2度押しの2つ目が卓の頁の釦を押す（N1t）', only: 'N' },
  { file: G, from: "if (only || fromRule) { toRoom(); return; }", to: 'if (only) { toRoom(); return; }', name: 'NINZUU-START：ルール替えの後の［始める］で点の頁を開く（N1・A・C）', only: 'N' },
  { file: G, from: "      pickedK.add(t.table_id);", to: '      ', name: 'NINZUU §3：［始める］の印を付けない（N4）', only: 'N' },
  { file: G, from: " || (entry.K && comboOf(t.rules) !== entry.K)", to: '', name: 'NINZUU §4：入力中に組が替わっても選び直さない（N5・N11）', only: 'N' },
  { file: GR, from: "if (midGame) { const x = swapPlayers(r, n, m);", to: 'if (midGame && false) { const x = swapPlayers(r, n, m);', name: 'mountRules が midGame を見ない（A）', only: 'A' },
  { file: G, from: "const memWait = lwMemWait(p); if (memWait) { err.textContent = memWait; return; }", to: 'const memWait = null;', name: 'LGSWAP2 止め2：覚えが読めなくても送る（W）', only: 'W' },
  { file: G, from: "if (ch.some((x) => ruleMem.memory[(p.lw[x.tid] || []).length === 3 ? '3' : '4'] === 'bad')) {", to: 'if (false) {', name: 'LGSWAP2 止め2：読めない覚えを見ない（W）', only: 'W' },
  { file: G, from: 'const chainHan = (tid) => seenN(tid);', to: 'const chainHan = (tid) => { const ch = tableChain(st, tid); return st.hanchans.filter((h) => ch.includes(h.table_id) && !h.voided).length; };', name: '本番前止め：取り消した半荘を数えない（他の端末の取り消し＋入れ直しで田中が戻る）（N4g）', only: 'N' },
];

(async () => {
  LIB = await import(pathToFileURL(path.join(ROOT, 'lib/room-state.mjs')).href);
  RL = await import(pathToFileURL(path.join(ROOT, 'lib/rules.mjs')).href);
  RULES = RL.rulesOk({ ...RL.defaultRules(4), rate: 100, chip_pt10: 20 }).rules;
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
    let red = 0; const M = MUT;
    for (const m of M) {
      mutate = m; process.env.ONLY = m.only || '';
      const r = await run(br, port);
      if (r.fail) red++;
      console.log((r.fail ? '赤 ' : '★緑（効いていない）') + m.name + '  ✗' + r.fail + (r.fail ? '  例: ' + r.bad[0].slice(0, 120) : ''));
    }
    mutate = null;
    console.log('壊し ' + red + '/' + M.length + ' 赤'); code = red === M.length ? 0 : 1;
  }
  await br.close(); srv.close(); process.exit(code);
})();
