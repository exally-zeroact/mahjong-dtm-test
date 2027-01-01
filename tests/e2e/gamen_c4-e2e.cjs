// C4 途中でルールを変える（c4_sadame.md v3.3 §3・§3b・§5a・§6 の画面の台）＋［ルール］で変える形（table_rules を送る口）の自己確認。
// node gamen_c4-e2e.cjs <作業木> [--self] [--chromium]
// 形は gamen_b3b-e2e.cjs の写し：本物の taikyoku.html・index.html に、ログインと sb()／rpc() だけ差し替えた gamen-core を噛ませる（倉庫へは行かない）。
// mj_read・mj_write は★この台の中の偽の倉庫★（node 側で lib/room-state.mjs の applyOps を当てる＝follow・鎖・split_same・正味の門は lib の答え＝倉庫と同じ答えの試験は tests の lib 試験）。
// 区切りは偽の倉庫に table_rules を直に当てて作る（他の端末が［ルール］で変えた真似）か、画面の［このルールにする］（A20 で「次の回から」を消した）から。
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
  if (a.p_what === 'history') return { ok: true, groups: clone(R.hist || []), more: false, next_before: null };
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
  R.st = r.state; R.st.rules = R.rules; R.read_ver++;
  const res = { ok: true, read_ver: R.read_ver }; R.results.set(a.p_op_id, res); return res;
}
const sleep = (ms) => new Promise((s) => setTimeout(s, ms));
const srv = http.createServer(async (q, r) => {
  let u = decodeURIComponent(q.url.split('?')[0]);
  if (u === '/__rpc') {
    let body = ''; try { for await (const c of q) body += c; } catch (_) { return; } // 画面が閉じて問いが切れた（aborted・ECONNRESET）＝答えずに捨てる（握らないと試験の箱ごと落ちる・33c4f7f の a25r で1回）
    const { fn, args, dev, uid } = JSON.parse(body);
    const send = (o, status = 200) => { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify({ data: o, error: null, status })); };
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
  if (mutate && mutate.file && f.replace(/\\/g, '/').endsWith(mutate.file)) { if (!b.includes(mutate.from)) { console.log('✗ 壊しの字が無い ' + mutate.from); process.exit(2); } b = b.replace(mutate.from, mutate.to); }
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
  const ctlRoom = (rid, extra = {}) => ({ room_id: rid, kind: 'shared', name: '会' + rid, role: 'kan', owner: true, rules: RULES, at: 1, ...extra });
  const seedOf = (uid, rid, room, more = {}) => ({ ['mj-rooms:' + uid]: [room || ctlRoom(rid)], ['mj-room:' + uid + ':' + rid]: clone(DB.get(rid).st), ['mj-synced:' + uid + ':' + rid]: '1', ...more });
  const openR = async (pg, rid) => { await pg.goto(`http://127.0.0.1:${port}/taikyoku.html?room=${rid}`); try { await pg.waitForSelector('#vRoom .r-top', { timeout: 8000 }); } catch (e) { console.log((await pg.content()).slice(0, 3000)); throw e; } };
  const txt = (pg, s) => pg.evaluate((x) => { const e = document.querySelector(x); return e ? e.textContent : null; }, s);
  const has = async (pg, s) => !!(await pg.$(s));
  const ls = (pg, k) => pg.evaluate((x) => JSON.parse(localStorage.getItem(x) || 'null'), k);
  const writes = (dev) => LOG.filter((x) => x.dev === dev && x.fn === 'mj_write');
  const opsOf = (dev, name) => writes(dev).flatMap((w) => w.ops).filter((o) => o.op === name);
  const reads = (dev) => LOG.filter((x) => x.dev === dev && x.fn === 'mj_read').length;
  const waitFor = async (fn, ms, step = 100) => { const t0 = Date.now(); for (;;) { if (await fn()) return Date.now() - t0; if (Date.now() - t0 > ms) return -1; await sleep(step); } };
  const kpk = (pg, k) => pg.click('#eKp [data-kp="' + k + '"]');
  const put = async (pg, i, v) => { await pg.locator('[data-c="' + i + '"]').click(); for (let j = 0; j < 9; j++) await kpk(pg, 'bs'); for (const ch of String(v)) await kpk(pg, ch === '-' ? 'neg' : ch); };
  const PM = (m, k = 'chip') => '#vRoom .r-pm[data-m="' + m + '"][data-k="' + k + '"][data-a="1"]';
  const rowNos = (pg) => pg.evaluate(() => [...document.querySelectorAll('#vRoom .r-hyou tbody .r-no')].map((b) => b.textContent));
  const cellBig = (pg, i, col) => pg.evaluate(([i, col]) => { const tr = document.querySelectorAll('#vRoom .r-hyou tbody tr:not(.r-why)')[i]; const td = tr && tr.querySelectorAll('td')[col]; const b = td && td.querySelector('b'); return b ? b.textContent : null; }, [i, col]);
  const vis = (pg) => pg.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  const outLen = async (pg, uid, rid) => ((await ls(pg, 'mj-outbox:' + uid + ':' + rid)) || []).length;
  const enterNew = async (pg, cells) => { await pg.click('#rAdd'); await pg.waitForSelector('[data-c="0"]'); for (let i = 0; i < 4; i++) await put(pg, i, cells[i]); await kpk(pg, 'ok'); await pg.click('#eOk'); await pg.waitForSelector('#vRoom .r-top'); };
  const only = process.env.ONLY || '';
  const want = (k) => !only || only.split(',').includes(k);
  // 回の pt（卓のルールで）＝lib の hanchanView（画面は同じ物を出す）
  const ptOf = (rules, cells, seat) => LIB.hanchanView(rules, { cells, lost: 0, ton_order: null, seats: M4 }).pt10[seat];
  try {
    // C1 送る extra_add（± のまとめ）に follow:true・hanchan_start は A20 §1-1 から follow:false（押した時に見えていた卓）
    if (want('C1')) {
      mkRoom('a1', [...base(), H1]);
      const A = await device('A1', 'u1', seedOf('u1', 'a1'));
      await openR(A.pg, 'a1'); await A.pg.waitForSelector(PM('m1')); await sleep(300);
      await A.pg.click(PM('m1'));
      await waitFor(() => opsOf('A1', 'extra_add').length >= 1, 8000);
      await enterNew(A.pg, ['35000', '30000', '20000', '15000']);
      await waitFor(() => opsOf('A1', 'hanchan_start').length >= 1, 8000);
      const xa = opsOf('A1', 'extra_add'), hs = opsOf('A1', 'hanchan_start');
      ok('C1 extra_add に follow:true', xa.length >= 1 && xa.every((o) => o.follow === true), xa);
      ok('C1 hanchan_start に follow:false（A20）', hs.length === 1 && hs[0].follow === false, hs);
      ok('C1 倉庫に入った（2回目・チップ +1）', DB.get('a1').st.hanchans.length === 2 && DB.get('a1').st.extras.some((x) => x.member_id === 'm1' && x.value === 1));
    }

    // C2 鍵が同じ区切りの後の対局の頁：前の回が通し番号で残る・数えは回の卓のルール・前の回の直しは前の卓へ cell_set・代打ちに窓が出て鎖の最後へ extra_add（follow:true）・新しい回は鎖の最後へ
    if (want('C2')) {
      const newR = RL.rulesOk({ ...RULES, uma: [30, 10, -10, -30], kyotaku_end: 'kieru' }).rules; // 鍵が同じ区切り（ウマと供託の終わり＝どちらも SPLIT_KEYS の外）。E1 で直す頁の pt の字を消した＝直す頁で回の卓のルールが見えるのは［消えた供託］の欄
      mkRoom('b1', [...base(), H1, H2, split(newR)]);
      const A = await device('A2', 'u1', seedOf('u1', 'b1'));
      await openR(A.pg, 'b1'); await A.pg.waitForSelector(PM('m5')); await sleep(300);
      ok('C2 前の回が通し番号で残る（1回・2回）', JSON.stringify(await rowNos(A.pg)) === JSON.stringify(['1回', '2回']), await rowNos(A.pg));
      ok('C2 次は3回目（nextNo＝鎖の回の数＋1）', ((await txt(A.pg, '#rAdd')) || '').startsWith('3回目'), await txt(A.pg, '#rAdd'));
      const old0 = fmtPt(ptOf(RULES, H1.cells, 0)), new0 = fmtPt(ptOf(newR, H1.cells, 0));
      ok('C2 1回目は前のルールで数えたまま（台の確かめ：前と後で違う）', old0 !== new0 && (await cellBig(A.pg, 0, 0)) === old0, [await cellBig(A.pg, 0, 0), old0, new0]);
      ok('C2 前の卓だけに座った代打ち（m5）に±の窓が出る', await has(A.pg, PM('m5')));
      await A.pg.click(PM('m5'));
      await waitFor(() => DB.get('b1').st.extras.some((x) => x.member_id === 'm5'), 8000);
      const xa = opsOf('A2', 'extra_add');
      ok('C2 代打ちの ± は鎖の最後の卓へ follow:true で入る', xa.length === 1 && xa[0].table_id === T2 && xa[0].follow === true && DB.get('b1').st.extras.some((x) => x.member_id === 'm5' && x.table_id === T2 && x.value === 1), [xa, DB.get('b1').st.extras]);
      // 前の回（1回目）を直す＝前の卓のまま cell_set・見せる pt は前のルール
      await A.pg.click('#vRoom .r-no[data-h="h1"]'); await A.pg.waitForSelector('[data-c="0"]');
      ok('C2 直す頁の題は通し番号', ((await txt(A.pg, '#title')) || '').startsWith('1回目'), await txt(A.pg, '#title'));
      ok('C2 直す頁は前の卓のルール（前の卓は供託が消えない＝［消えた供託］の欄が無い）', (await A.pg.locator('#eLost').count()) === 0);
      await put(A.pg, 0, '41000'); await put(A.pg, 1, '29000'); await kpk(A.pg, 'ok');
      await A.pg.click('#eOk'); await A.pg.waitForSelector('#vRoom .r-top');
      // E1：直す頁の pt の字は消した＝保存した後の一覧の h1 の行で、4人の pt が前の卓のルールの数か
      { const C1 = [41000, 29000, 20000, 10000]; const pv = await A.pg.evaluate(() => { const b = document.querySelector('#vRoom .r-no[data-h="h1"]'); const tr = b && b.closest('tr'); return tr ? [...tr.querySelectorAll('td b')].map((x) => x.textContent).sort() : null; });
        const want = [0, 1, 2, 3].map((s) => fmtPt(ptOf(RULES, C1, s))).sort(), other = [0, 1, 2, 3].map((s) => fmtPt(ptOf(newR, C1, s))).sort();
        ok('C2 直した回の pt は前の卓のルール（一覧の h1）', JSON.stringify(pv) === JSON.stringify(want) && JSON.stringify(want) !== JSON.stringify(other), [pv, want, other]); }
      await waitFor(() => opsOf('A2', 'cell_set').length >= 2, 8000);
      const h1 = DB.get('b1').st.hanchans.find((h) => h.hanchan_id === 'h1');
      ok('C2 前の回の直しは前の卓のまま（cell_set・h1 は t1）', opsOf('A2', 'cell_set').length === 2 && h1.table_id === 't1' && h1.cells[0] === 41000, h1);
      await enterNew(A.pg, ['35000', '30000', '20000', '15000']);
      await waitFor(() => DB.get('b1').st.hanchans.length === 3, 8000);
      const h3 = DB.get('b1').st.hanchans.find((h) => !['h1', 'h2'].includes(h.hanchan_id));
      ok('C2 新しい回は鎖の最後の卓（A20：follow:false で鎖の最後を指す）', h3 && h3.table_id === T2 && opsOf('A2', 'hanchan_start')[0].table_id === T2 && opsOf('A2', 'hanchan_start')[0].follow === false, h3);
      await waitFor(async () => (await rowNos(A.pg)).length === 3, 4000);
      ok('C2 新しい回は通し番号3', JSON.stringify(await rowNos(A.pg)) === JSON.stringify(['1回', '2回', '3回']), await rowNos(A.pg));
      // ホームの「n回目まで」も鎖で数える
      await A.pg.goto(`http://127.0.0.1:${port}/index.html`); await A.pg.waitForSelector('#tsuzuki:not([hidden])');
      ok('C2 ホームの「半荘3回目まで」（鎖で数える）', ((await txt(A.pg, '#tsuzuki .h-m')) || '').includes('半荘3回目まで'), await txt(A.pg, '#tsuzuki .h-m'));
    }

    // C3 鍵が違う区切りの後：精算の内訳の前の卓の欄に［直す］→ extra_set が前の卓へ・内訳の値が変わる／鍵が同じ区切りでは［直す］が出ない
    if (want('C3')) {
      mkRoom('c1', [...base(), H1, { op: 'extra_add', table_id: 't1', member_id: 'm1', kind: 'chip', add: 2 }, { op: 'extra_add', table_id: 't1', member_id: 'm2', kind: 'chip', add: -2 }, split(chipR(30))]);
      ok('C3 台：鍵が違う区切り＝枚は前の卓に残る', DB.get('c1').st.extras.every((x) => x.table_id === 't1') && DB.get('c1').st.tables.find((t) => t.table_id === 't1').split_same === false);
      const A = await device('A3', 'u1', seedOf('u1', 'c1'));
      await openR(A.pg, 'c1'); await sleep(300);
      await A.pg.click('#rEnd'); await A.pg.waitForSelector('[data-fix]');
      const F = '[data-fixrow="t1|m1|chip"]';
      ok('C3 前の卓の m1 チップの欄に今の値 +2 と［直す］', (await txt(A.pg, F + ' .r-fixv')) === '+2' && await has(A.pg, F + ' [data-fix]'), await txt(A.pg, F));
      ok('C3 新しい卓の欄には［直す］が無い', !(await has(A.pg, '[data-fix^="' + T2 + '|"]')));
      await A.pg.click(F + ' [data-fix]'); await A.pg.waitForSelector('#sFixV');
      await A.pg.fill('#sFixV', '3'); await A.pg.click('#sFixGo');
      await waitFor(() => opsOf('A3', 'extra_set').length >= 1 && DB.get('c1').st.extras.some((x) => x.member_id === 'm1' && x.value === 3), 8000);
      const xs = opsOf('A3', 'extra_set');
      ok('C3 extra_set は前の卓（t1）・base_version＝写しの行の版', xs.length === 1 && xs[0].table_id === 't1' && xs[0].value === 3 && xs[0].base_version === 1, xs);
      ok('C3 倉庫の前の卓の行が直った（鎖の最後へ行かない）', DB.get('c1').st.extras.some((x) => x.table_id === 't1' && x.member_id === 'm1' && x.value === 3) && !DB.get('c1').st.extras.some((x) => x.table_id === T2));
      await waitFor(async () => /まだ精算できない所が変わりました/.test((await txt(A.pg, '#vRoom')) || ''), 4000);
      ok('C3 終えた後に直した＝結果の画面に「まだ精算できない所が変わりました」（12-04 ［対局終了］で締めてから［直す］）', /まだ精算できない所が変わりました/.test((await txt(A.pg, '#vRoom')) || ''), await txt(A.pg, '#vRoom'));
      ok('C3 前の卓の合計が0でない＝精算は止めて警告（まだ精算できない所）', ((await txt(A.pg, '#sGo')) || '').includes('チップ'), await txt(A.pg, '#sGo'));
      // 鍵が同じ区切り
      mkRoom('c2', [...base(), H1, { op: 'extra_add', table_id: 't1', member_id: 'm1', kind: 'chip', add: 2 }, { op: 'extra_add', table_id: 't1', member_id: 'm2', kind: 'chip', add: -2 }, split(umaR([30, 10, -10, -30])),
        { op: 'extra_set', table_id: 't1', member_id: 'm3', kind: 'chip', value: 1, base_version: 0 }]); // 鍵が同じ区切りの後に前の卓に行が在っても（倉庫の extra_set は前の卓を直せる）口は出さない
      ok('C3 台：鍵が同じ区切り＋前の卓に行', DB.get('c2').st.tables.find((t) => t.table_id === 't1').split_same === true && DB.get('c2').st.extras.some((x) => x.table_id === 't1'));
      const B = await device('B3', 'u1', seedOf('u1', 'c2'));
      await openR(B.pg, 'c2'); await sleep(300);
      await B.pg.click('#rEnd'); await B.pg.waitForSelector('[data-part="1"]');
      ok('C3 鍵が同じ区切りは［直す］を出さない（内訳は区切りごとに出る）', !(await has(B.pg, '[data-fix]')) && (await txt(B.pg, '[data-part="0"]')) === '1回目' && (await txt(B.pg, '[data-part="1"]')) === '2回目から', [await txt(B.pg, '[data-part="0"]'), await txt(B.pg, '[data-part="1"]')]);
    }

    // C3b 鍵が違う区切りでも前の卓に枚の行が無ければ［直す］を出さない
    if (want('C3')) {
      mkRoom('c3', [...base(), H1, split(chipR(30))]);
      const C = await device('C3b', 'u1', seedOf('u1', 'c3'));
      await openR(C.pg, 'c3'); await sleep(300);
      await C.pg.click('#rEnd'); await C.pg.waitForSelector('[data-part="1"]');
      ok('C3b 鍵が違う区切り・前の卓に行が無い＝［直す］なし', DB.get('c3').st.tables.find((t) => t.table_id === 't1').split_same === false && !(await has(C.pg, '[data-fix]')));
    }

    // C5（A11-v2-1）［対局終了］の送りが offline で待つ間＝［直す］は押せない・online で送ってホームへ／［直す］を開いて打っている間に送りが通っても飛ばず・打った枚が残る
    if (want('C5')) {
      const ex = [{ op: 'extra_add', table_id: 't1', member_id: 'm1', kind: 'chip', add: 2 }, { op: 'extra_add', table_id: 't1', member_id: 'm2', kind: 'chip', add: -2 }];
      const F = '[data-fixrow="t1|m1|chip"]';
      const home = (pg) => ['/', '/index.html'].includes(new URL(pg.url()).pathname);
      mkRoom('c5', [...base(), H1, ...ex, split(chipR(30))]);
      const A = await device('A5', 'u1', seedOf('u1', 'c5'));
      await openR(A.pg, 'c5'); await sleep(300);
      await A.ctx.setOffline(true); await sleep(200); // 12-04：卓の頁の［対局終了］＝その場で締める＝offline にしてから押す
      await A.pg.click('#rEnd'); await A.pg.waitForSelector(F + ' [data-fix]'); await sleep(1200);
      ok('C5 offline で［対局終了］＝精算に残る・［直す］は押せない', !home(A.pg) && (await A.pg.$eval(F + ' [data-fix]', (b) => b.disabled).catch(() => 'none')) === true, [A.pg.url(), await A.pg.$eval(F + ' [data-fix]', (b) => b.disabled).catch(() => 'none')]);
      await A.ctx.setOffline(false);
      await waitFor(() => DB.get('c5').st.settles.length === 1, SELF ? 6000 : 10000); await sleep(800);
      ok('C5 online で送って結果の画面に残る（12-04 ホームへ飛ばない）', !home(A.pg) && DB.get('c5').st.settles.length === 1 && (await has(A.pg, '#sHome')), [A.pg.url(), DB.get('c5').st.settles.length]);
      mkRoom('c6', [...base(), H1, ...ex, split(chipR(30))]);
      const B = await device('B5', 'u1', seedOf('u1', 'c6'));
      await openR(B.pg, 'c6'); await sleep(300);
      await B.pg.click('#rEnd'); await B.pg.waitForSelector(F + ' [data-fix]');
      await B.pg.click(F + ' [data-fix]'); await B.pg.waitForSelector('#sFixV');
      await B.ctx.setOffline(true); await sleep(200);
      if (await has(B.pg, '#sClose')) await B.pg.click('#sClose'); await sleep(300); if (await has(B.pg, '#sClose2')) await B.pg.click('#sClose2'); await sleep(800);
      await B.pg.fill('#sFixV', '7');
      await B.ctx.setOffline(false);
      await waitFor(() => DB.get('c6').st.settles.length === 1, 8000); await sleep(1500);
      ok('C5 打っている間に送りが通っても精算に残る（ホームへ飛ばない）', !home(B.pg) && DB.get('c6').st.settles.length === 1, [B.pg.url(), DB.get('c6').st.settles.length]);
      ok('C5 打った枚が残る（描き直さない）', (await B.pg.$eval('#sFixV', (i) => i.value).catch(() => 'none')) === '7', await B.pg.$eval('#sFixV', (i) => i.value).catch(() => 'none'));
      if (!home(B.pg) && await has(B.pg, '#sFixGo')) { await B.pg.click('#sFixGo'); await waitFor(() => DB.get('c6').st.extras.some((x) => x.member_id === 'm1' && x.value === 7), 8000); }
      ok('C5 ［入れる］で打った枚が倉庫へ（前の卓 t1）', DB.get('c6').st.extras.some((x) => x.table_id === 't1' && x.member_id === 'm1' && x.value === 7), DB.get('c6').st.extras);
    }

    // C4 開いていた卓が他の端末の区切りで読み直しに区切られた＝鎖の最後へ移り帯「ルールが変わりました（n回目まで前のルール）」
    if (want('C4')) {
      mkRoom('d1', [...base(), H1]);
      const A = await device('A4', 'u1', seedOf('u1', 'd1'));
      await openR(A.pg, 'd1'); await A.pg.waitForSelector(PM('m1')); await waitFor(() => reads('A4') >= 1, 4000); await sleep(300);
      ok('C4 区切る前は帯なし・次は2回目', !(await has(A.pg, '#rRuleNote')) && ((await txt(A.pg, '#rAdd')) || '').startsWith('2回目'));
      dbApply('d1', [split(umaR([30, 10, -10, -30]))]);
      const r0 = reads('A4'); await vis(A.pg); await waitFor(() => reads('A4') > r0, 4000, 50);
      await waitFor(() => has(A.pg, '#rRuleNote'), 4000);
      ok('C4 帯「ルールが変わりました（1回目まで前のルール）」', (await txt(A.pg, '#rRuleNote')) === 'ルールが変わりました（1回目まで前のルール）', await txt(A.pg, '#rRuleNote'));
      // 総当たり2 3v：リーグでない部屋でもルールを変えた後の［点数］の ?r= は鎖の最後の卓のルール（作った時のウマ 20-10 でなく 30-10）
      const tenUma = await A.pg.evaluate(() => { const a = document.getElementById('barTen'); try { return JSON.parse(new URL(a.href).searchParams.get('r')).uma; } catch (e) { return null; } });
      ok('C4 3v ［点数］に渡すルールは変えた後（ウマ 30-10）', JSON.stringify(tenUma) === '[30,10,-10,-30]', tenUma);
      await A.pg.click(PM('m2'));
      await waitFor(() => DB.get('d1').st.extras.some((x) => x.member_id === 'm2'), 8000);
      ok('C4 移った後の ± は鎖の最後の卓', opsOf('A4', 'extra_add').every((o) => o.table_id === T2), opsOf('A4', 'extra_add'));
      // A10（司さん「ずっと出る」）：帯は変わった直後だけ＝次に書いたら消す
      await waitFor(async () => !(await has(A.pg, '#rRuleNote')), 4000);
      ok('C4 書いた後は帯「ルールが変わりました」が消える（A10）', !(await has(A.pg, '#rRuleNote')), await txt(A.pg, '#rRuleNote'));
    }

    // C5 follow の無い書き（古い版の並び）が区切った卓（鍵が違う）を指す＝倉庫が bad at table_id → 帯が出て止まる（消えて見えない・二重に入れない）
    if (want('C5')) {
      const st0 = mkRoom('e1', [...base(), H1]);
      dbApply('e1', [split(chipR(30))]);
      const ob = [{ op_id: '11111111-1111-4111-8111-111111111111', ops: [{ op: 'extra_add', table_id: 't1', member_id: 'm1', kind: 'chip', add: 1 }] }];
      const A = await device('A5', 'u1', { ['mj-rooms:u1']: [ctlRoom('e1')], ['mj-room:u1:e1']: clone(st0), ['mj-synced:u1:e1']: '1', ['mj-outbox:u1:e1']: ob });
      await A.pg.goto(`http://127.0.0.1:${port}/taikyoku.html?room=e1`); await A.pg.waitForSelector('#vRoom .r-top');
      await waitFor(() => has(A.pg, '#rHeld'), 8000);
      ok('C5 帯「ルールが変わりました。チップ等を入れ直してください」', ((await txt(A.pg, '#rHeld')) || '').startsWith('ルールが変わりました。チップ等を入れ直してください'), await txt(A.pg, '#rHeld'));
      ok('C5 並びに残る（黙って捨てない）・倉庫に入らない', (await outLen(A.pg, 'u1', 'e1')) === 1 && !DB.get('e1').st.extras.length);
      // 倉庫そのものも follow の無い書きを bad at table_id で弾く（偽の倉庫＝lib）
      const res = mjWrite('u1', { p_room_id: 'e1', p_op_id: 'x5', p_ops: ob[0].ops });
      ok('C5 倉庫の答え bad at table_id', res.err === 'bad' && res.at === 'table_id', res);
    }

    // C6 ［ルール］で変える（kan）＝A20 から人数も押せる（覚えを読んだ後）・table_rules が送られる・次の回は新しい卓・前の回は前のルールで数えたまま・帯
    if (want('C6')) {
      mkRoom('f1', [...base(), H1]);
      const A = await device('A6', 'u1', seedOf('u1', 'f1'));
      await openR(A.pg, 'f1'); await A.pg.waitForSelector(PM('m1')); await sleep(300);
      const pt0 = await cellBig(A.pg, 0, 0);
      await A.pg.click('#barR'); await A.pg.waitForSelector('#rRules');
      ok('C6 kan には［このルールにする］（主ボタン）', (await txt(A.pg, '#rRuleGo')) === 'このルールにする' && ((await A.pg.getAttribute('#rRuleGo', 'class')) || '').includes('btn-main'));
      ok('C6 人数を押せる（A20・覚えを読んだ後に 4人/3人の押しボタン）', (await waitFor(() => has(A.pg, '#rRules [data-players]'), 8000)) >= 0);
      await A.pg.click('#rRules [data-open="uma"]'); await A.pg.waitForSelector('[data-uma="0"]');
      const sum0 = await txt(A.pg, '#rRules [data-sum="uma"]');
      for (const [i, v] of [[0, '30'], [1, '10'], [2, '−10'], [3, '−30']]) await kpPut(A.pg, '[data-uma="' + i + '"]', v);
      const sum1 = await txt(A.pg, '#rRules [data-sum="uma"]');
      ok('C6 3l F1 鍵盤で打つとすぐ行の頭のウマの字が変わる（他の釦を押す前）', sum0 === '10 − 20' && sum1 === '10 − 30', [sum0, sum1]);
      await A.pg.click('#rRuleGo');
      await waitFor(() => opsOf('A6', 'table_rules').length >= 1, 8000);
      const tr = opsOf('A6', 'table_rules');
      ok('C6 table_rules が1つ送られる（直送・新しい卓の uuid・ウマ 30-10）', tr.length === 1 && tr[0].table_id === 't1' && /^[0-9a-f-]{36}$/.test(tr[0].new_table_id) && JSON.stringify(tr[0].rules.uma) === '[30,10,-10,-30]' && tr[0].rules.players === 4, tr);
      await A.pg.waitForSelector('#rRuleNote');
      ok('C6 帯「ルールが変わりました（1回目まで前のルール）」', (await txt(A.pg, '#rRuleNote')) === 'ルールが変わりました（1回目まで前のルール）', await txt(A.pg, '#rRuleNote'));
      ok('C6 前の回は前のルールで数えたまま', (await cellBig(A.pg, 0, 0)) === pt0 && pt0 === fmtPt(ptOf(RULES, H1.cells, 0)), [await cellBig(A.pg, 0, 0), pt0]);
      const nt = DB.get('f1').st.tables.find((t) => t.table_id === 't1').next_table_id;
      await enterNew(A.pg, ['40000', '30000', '20000', '10000']);
      await waitFor(() => DB.get('f1').st.hanchans.length === 2, 8000);
      const h2 = DB.get('f1').st.hanchans.find((h) => h.hanchan_id !== 'h1');
      ok('C6 次の回は新しい卓へ', !!nt && h2 && h2.table_id === nt, [nt, h2]);
      await waitFor(async () => (await rowNos(A.pg)).length === 2, 4000);
      ok('C6 次の回は新しいルールで数える', (await cellBig(A.pg, 1, 0)) === fmtPt(ptOf(umaR([30, 10, -10, -30]), [40000, 30000, 20000, 10000], 0)) && (await cellBig(A.pg, 0, 0)) === pt0, [await cellBig(A.pg, 1, 0), await cellBig(A.pg, 0, 0)]);
    }

    // C7（A35 §7）鍵が違う変え方で前の卓のチップの合計が0でなくても止めない＝区切る・枚は前の卓に残る・帯の止めの字は無い
    if (want('C7')) {
      mkRoom('g1', [...base(), H1, { op: 'extra_add', table_id: 't1', member_id: 'm1', kind: 'chip', add: 1 }]);
      const A = await device('A7', 'u1', seedOf('u1', 'g1'));
      await openR(A.pg, 'g1'); await sleep(300);
      await A.pg.click('#barR'); await A.pg.waitForSelector('#rRuleGo');
      await kpPut(A.pg, '#rChip', '3.0'); await A.pg.click('#rRuleGo');
      await waitFor(() => DB.get('g1').st.tables.length === 2, 8000);
      const g1 = DB.get('g1').st, nt7 = (g1.tables.find((t) => t.table_id === 't1') || {}).next_table_id;
      ok('C7 区切った（table_rules 1つ・新しい卓）', g1.tables.length === 2 && opsOf('A7', 'table_rules').length === 1 && !!nt7, g1.tables.length);
      ok('C7 枚は前の卓に残る（m1 チップ +1）・新しい卓は0行', g1.extras.some((x) => x.table_id === 't1' && x.member_id === 'm1' && x.kind === 'chip' && x.value === 1) && !g1.extras.some((x) => x.table_id === nt7), g1.extras);
      ok('C7 止めの帯は出ない', !(await has(A.pg, '#rRuleMsg')), await txt(A.pg, '#rRuleMsg'));
    }

    // C3d（3n）半荘0のまま鍵が違う区切り・前の卓にチップ +1＝内訳は「ルールを変える前（半荘なし）」・止めの字は「ルールを変える前のチップの合計が…」（「0回目」「回なし」と言わない）
    if (want('C3')) {
      mkRoom('c3d', [...base(), { op: 'extra_add', table_id: 't1', member_id: 'm1', kind: 'chip', add: 1 }, split(chipR(30))]);
      const E = await device('C3d', 'u1', seedOf('u1', 'c3d'));
      await openR(E.pg, 'c3d'); await sleep(300);
      await waitFor(() => has(E.pg, '.r-check.bad'), 8000);
      const ck = (await E.pg.evaluate(() => [...document.querySelectorAll('.r-check.bad')].map((x) => x.textContent).join('|'))) || '';
      ok('C3d 止めの字「ルールを変える前のチップの合計が +1 合いません」・0回目と言わない', ck.includes('ルールを変える前のチップの合計が +1 合いません') && !ck.includes('0回目'), ck);
      await E.pg.click('#rEnd'); await E.pg.waitForSelector('[data-part="1"]');
      ok('C3d 内訳の前の部分は「ルールを変える前（半荘なし）」・次は「1回目から」', (await txt(E.pg, '[data-part="0"]')) === 'ルールを変える前（半荘なし）' && (await txt(E.pg, '[data-part="1"]')) === '1回目から', [await txt(E.pg, '[data-part="0"]'), await txt(E.pg, '[data-part="1"]')]);
    }

    // C3e（3o）半荘0のまま2度区切る（t1→T2→T3）・どちらの部分にもチップ＝名が重ならない（「ルールを変える前」「1度目のルール変更の後」）
    if (want('C3')) {
      const T3e = '00000000-0000-4000-8000-000000000003';
      mkRoom('c3e', [...base(), { op: 'extra_add', table_id: 't1', member_id: 'm1', kind: 'chip', add: 1 }, split(chipR(30)),
        { op: 'extra_add', table_id: T2, member_id: 'm1', kind: 'chip', add: 2 }, split(chipR(40), T2, T3e)]);
      const H = await device('C3e', 'u1', seedOf('u1', 'c3e'));
      await openR(H.pg, 'c3e'); await sleep(300);
      await waitFor(() => has(H.pg, '.r-check.bad'), 8000);
      const ck = (await H.pg.evaluate(() => [...document.querySelectorAll('.r-check.bad')].map((x) => x.textContent).join('|'))) || '';
      ok('C3e 止めの字は部分ごとに別の名（前＝+1・1度目の後＝+2）', ck.includes('ルールを変える前のチップの合計が +1 合いません') && ck.includes('1度目のルール変更の後のチップの合計が +2 合いません'), ck);
      await H.pg.click('#rEnd'); await H.pg.waitForSelector('[data-part="2"]');
      const pn = [await txt(H.pg, '[data-part="0"]'), await txt(H.pg, '[data-part="1"]'), await txt(H.pg, '[data-part="2"]')];
      ok('C3e 内訳の3つの名が別々（前・1度目の後・1回目から）', JSON.stringify(pn) === JSON.stringify(['ルールを変える前（半荘なし）', '1度目のルール変更の後（半荘なし）', '1回目から']), pn);
    }

    // C3c（A35 §7-4b）合計0の自由な項目（c:*）が片側だけの前の卓＝［直す］が出る・直すと合計0＝前の卓の止めが消える
    if (want('C13')) { // CUSTOM-A1：自由に作れる項目の行（定め v4・正解は手計算：5.0pt×3＋10.0pt×1＝25.0pt）。前の部 ko（5.0pt）を消して同じ名で ne（10.0pt）を作り直した台
      const NM = '<b>"花&', T3 = '00000000-0000-4000-8000-000000000003', C4 = [40000, 30000, 20000, 10000];
      const rA = RL.rulesOk({ ...RULES, tane_custom: [{ id: 'ko', name: NM, pt10: 50, sum0: true }] }).rules;
      const rB = RL.rulesOk({ ...RULES, tane_custom: [{ id: 'ne', name: NM, pt10: 100, sum0: true }, { id: 'ya', name: '役満', pt10: 30, sum0: true }] }).rules;
      const dai = (rid) => mkRoom(rid, [...base(), split(rA), { op: 'hanchan_start', hanchan_id: 'h1', table_id: T2, seats: M4, cells: C4 },
        { op: 'extra_add', table_id: T2, member_id: 'm1', kind: 'c:ko', add: 3 }, { op: 'extra_add', table_id: T2, member_id: 'm2', kind: 'c:ko', add: -3 }, split(rB, T2, T3)]);
      const gyou = (pg, m) => pg.evaluate((m) => { // その人の札の項目の行＝[名と「1枚＝」の字, 枚の字]
        const b = document.querySelector('#vRoom .r-mado .r-pm[data-m="' + m + '"]'), w = b ? b.closest('.r-w') : document.querySelector('#vRoom .r-mado .r-w');
        return w ? [...w.querySelectorAll('.r-w-k')].map((k) => [k.textContent, ((k.nextElementSibling && k.nextElementSibling.querySelector('.r-cnt')) || {}).textContent]).filter((x) => !/^(チップ|祝儀|対局前)/.test(x[0])) : null;
      }, m);
      const osu = (pg, m, a) => pg.evaluate(([m, a]) => { const b = [...document.querySelectorAll('#vRoom .r-pm[data-m="' + m + '"][data-a="' + a + '"]')].find((x) => x.dataset.k.startsWith('c:')); if (b) b.click(); return !!b; }, [m, a]);
      dai('k1');
      DB.get('k1').hist = [{ group_id: 'g1', min_id: 1, max_id: 1, at: '2026-11-29T03:04:00Z', actor_role: 'kan', actor_name: '鈴木', rows: [{ id: 1, col: 'value', op: 'extra_add', tbl: 'extras', row_key: { table_id: T2, member_id: 'm1', kind: 'c:ko' }, before_value: null, after_value: 3 }], touched: {}, hidden: 0 }];
      const A = await device('C13', 'u1', seedOf('u1', 'k1'));
      await openR(A.pg, 'k1'); await sleep(300);
      const g0 = await gyou(A.pg, 'm1');
      ok('C13 札＝同じ名は1行で前の部の +3（単価が違う＝「1枚＝」なし）・0枚の項目も「1枚＝300」で出る・名は字のまま', JSON.stringify(g0) === JSON.stringify([[NM, '+3'], ['役満1枚＝300', '0']]), g0);
      ok('C13 ＋ と − が押せる', (await osu(A.pg, 'm1', 1)) && (await osu(A.pg, 'm2', -1)));
      await waitFor(() => opsOf('C13', 'extra_add').length >= 2, 8000);
      const xa = opsOf('C13', 'extra_add').map((o) => [o.table_id, o.member_id, o.kind, o.add]).sort((a, b) => (a[1] < b[1] ? -1 : 1));
      ok('C13 送り＝今の卓・今の id（c:ne）・±1', JSON.stringify(xa) === JSON.stringify([[T3, 'm1', 'c:ne', 1], [T3, 'm2', 'c:ne', -1]]), xa);
      await waitFor(async () => ((await gyou(A.pg, 'm1')) || [[]])[0][1] === '+4', 4000);
      ok('C13 押した後の札 +4', ((await gyou(A.pg, 'm1')) || [[]])[0][1] === '+4', await gyou(A.pg, 'm1'));
      await A.pg.click('#barR'); await waitFor(() => has(A.pg, '#rHistGo'), 6000);
      await A.pg.click('#rHistGo'); await waitFor(() => has(A.pg, '#rHist .r-hist-row'), 6000);
      const hi = (await txt(A.pg, '#rHist .r-hist-row')) || '';
      ok('C13 変更履歴＝項目の名と +3（c: の id を出さない）', hi.includes(NM) && hi.includes('+3') && !hi.includes('c:ko'), hi);
      await openR(A.pg, 'k1'); await sleep(300);
      await A.pg.click('#rEnd'); await waitFor(() => has(A.pg, '.r-card .r-card-sub'), 8000);
      const sub = await A.pg.evaluate(() => [...document.querySelectorAll('.r-card .r-card-sub')].map((e) => e.textContent));
      ok('C13 精算の1人ずつの内訳＝+4枚 +25.0／−4枚 −25.0・0枚の項目は出ない', sub.filter((x) => x.includes(NM + ' +4枚 +25.0')).length === 1 && sub.filter((x) => x.includes(NM + ' −4枚 −25.0')).length === 1 && !sub.some((x) => x.includes('役満')), sub);
      dai('k2'); DB.get('k2').closed = true;
      const B = await device('C13b', 'u1', seedOf('u1', 'k2', ctlRoom('k2', { closed: true })));
      await openR(B.pg, 'k2'); await sleep(300);
      const cl = await B.pg.evaluate(() => [document.querySelectorAll('#vRoom .r-pm').length, [...document.querySelectorAll('#vRoom .r-mado .r-cnt')].map((e) => e.textContent)]);
      ok('C13 終えた部屋＝±は無い・枚は残る', cl[0] === 0 && cl[1].includes('+3') && cl[1].includes('−3'), cl);
    }
    if (want('C14')) { // CUSTOM-B1b：場代など外へ払う項目の札（定め v3・正解は手計算：レート100・1枚5.0pt＝500点）
      const NM = '<b>"場&', T3 = '00000000-0000-4000-8000-000000000003', C4 = [40000, 30000, 20000, 10000];
      const ba = (add, t = T2, m = 'm1') => ({ op: 'extra_add', table_id: t, member_id: m, kind: 'c:ba', add });
      const rA = RL.rulesOk({ ...RULES, tane_custom: [{ id: 'ba', name: NM, pt10: 50, sum0: false }, { id: 'ko', name: 'リーチ代', pt10: 50, sum0: true }] }).rules;
      const rB = RL.rulesOk({ ...rA, chip_pt10: 30 }).rules; // 鍵が違う区切り＝前の部に［直す］
      const dai = (rid, n, more = []) => mkRoom(rid, [...base(), split(rA), { op: 'hanchan_start', hanchan_id: 'h1', table_id: T2, seats: M4, cells: C4 }, ...(n ? [ba(n)] : []), ...more]);
      const K = (m, a) => '#vRoom .r-pm[data-m="' + m + '"][data-k="c:ba"][data-a="' + a + '"]';
      const row = (pg, m) => pg.evaluate((s) => { const b = document.querySelector(s); if (!b) return null; const r = b.closest('.r-w-row'); return [r.previousElementSibling.textContent, r.querySelector('.r-cnt').textContent, r.querySelector('[data-a="-1"]').disabled, r.closest('.r-w').querySelector('.r-w-big').textContent]; }, K(m, -1));
      const val = (rid, t = T2, m = 'm1') => { const x = DB.get(rid).st.extras.find((e) => e.table_id === t && e.member_id === m && e.kind === 'c:ba'); return x ? x.value : 0; };
      const osu = (pg, a, n = 1, m = 'm1') => pg.evaluate(([s, n]) => { for (let i = 0; i < n; i++) { const b = document.querySelector(s); if (b) b.click(); } }, [K(m, a), n]); // 描き直しで釦が替わる＝毎回引き直す
      const WARN = 'ほかの端末で先に減らされています。捨ててから、今の枚数を見て入れ直してください。';
      // 1 札：0枚＝［−］は押せない → ［＋］2回＝2・大きい数は同じ・並びはリーチ代の下・精算の払う額 1,000
      dai('o1', 0);
      const A = await device('C14', 'u1', seedOf('u1', 'o1'));
      await openR(A.pg, 'o1'); await waitFor(() => has(A.pg, K('m1', 1)), 8000);
      const g0 = await row(A.pg, 'm1');
      ok('C14 0枚＝名は字のまま・1枚＝500・符号なしの 0・［−］は押せない', !!g0 && JSON.stringify(g0.slice(0, 3)) === JSON.stringify([NM + '1枚＝500', '0', true]), g0);
      const ks = await A.pg.evaluate(() => [...document.querySelector('#vRoom .r-mado .r-w').querySelectorAll('.r-w-k')].map((k) => k.textContent));
      ok('C14 場代の行は自由な項目（リーチ代）の下', ks.findIndex((x) => x.startsWith('リーチ代')) >= 0 && ks.findIndex((x) => x.startsWith(NM)) > ks.findIndex((x) => x.startsWith('リーチ代')), ks);
      await osu(A.pg, 1, 2); await waitFor(() => val('o1') === 2, 8000); await waitFor(async () => ((await row(A.pg, 'm1')) || [])[1] === '2', 4000);
      const g1 = await row(A.pg, 'm1');
      ok('C14 ［＋］2回＝2（＋の字なし）・［−］が押せる・大きい数は変わらない・! なし', !!g1 && g1[1] === '2' && g1[2] === false && g1[3] === g0[3] && !g1[3].includes('!'), [g0, g1]);
      await A.pg.click('#rEnd'); await waitFor(() => has(A.pg, '#sOut'), 8000);
      const so = (await txt(A.pg, '#sOut')) || '';
      ok('C14 精算の払う額＝山田 1,000', so.includes('山田') && so.includes('1,000') && so.includes(NM + ' 2枚'), so);
      // 2 前の部2枚・今の部0枚＝札 2・［−］は押せない。精算の［直す］＝符号なし・［±］なし・負は通さない・3 は入る
      dai('o2', 2, [split(rB, T2, T3)]);
      const B = await device('C14b', 'u1', seedOf('u1', 'o2'));
      await openR(B.pg, 'o2'); await waitFor(() => has(B.pg, K('m1', 1)), 8000);
      const g2 = await row(B.pg, 'm1');
      ok('C14 前の部2枚・今の部0枚＝2・［−］は押せない', !!g2 && g2[1] === '2' && g2[2] === true, g2);
      await B.pg.click('#rEnd'); const F = '[data-fixrow="' + T2 + '|m1|c:ba"]'; await waitFor(() => has(B.pg, F + ' [data-fix]'), 8000);
      ok('C14 前の部の欄＝2（＋の字なし）', (await txt(B.pg, F + ' .r-fixv')) === '2', await txt(B.pg, F));
      await B.pg.click(F + ' [data-fix]'); await B.pg.waitForSelector('#sFixV');
      ok('C14 ［直す］の箱＝2・［±］は無い', (await B.pg.inputValue('#sFixV')) === '2' && !(await has(B.pg, '#sFixNeg')));
      await B.pg.fill('#sFixV', '-1'); await B.pg.click('#sFixGo');
      ok('C14 −1 は入れない（0〜999 の字）', ((await txt(B.pg, '#sFixErr')) || '') === '枚は 0〜999 の整数です。' && opsOf('C14b', 'extra_set').length === 0, await txt(B.pg, '#sFixErr'));
      await B.pg.fill('#sFixV', '3'); await B.pg.click('#sFixGo'); await waitFor(() => val('o2') === 3, 8000);
      ok('C14 3 は前の部へ入る', val('o2') === 3 && val('o2', T3) === 0, [val('o2'), val('o2', T3)]);
      // 3 2台の［−］：送った後に倉庫が断る道／送る前の読み直しで断る道 × −1／−2。捨てると倉庫の枚
      for (const [rid, n, other, a, left] of [['o3', 1, -1, 1, '0'], ['o4', 2, -1, 2, '1']]) {
        dai(rid, n); const D = await device('C14' + rid, 'u1', seedOf('u1', rid));
        await openR(D.pg, rid); await waitFor(() => has(D.pg, K('m1', -1)), 8000);
        dbApply(rid, [ba(other)]); await osu(D.pg, -1, a);
        await waitFor(() => has(D.pg, '#rHeld'), 8000); const t = (await txt(D.pg, '#rHeld')) || '';
        ok('C14 送った後に断る −' + a + '＝先に減らされていますの字', t.startsWith(WARN), t);
        await D.pg.click('#rDrop'); await waitFor(async () => !(await has(D.pg, '#rHeld')) && ((await row(D.pg, 'm1')) || [])[1] === left, 8000);
        ok('C14 送った後 −' + a + '：捨てると ' + left + ' 枚', !(await has(D.pg, '#rHeld')) && ((await row(D.pg, 'm1')) || [])[1] === left && val(rid) === Number(left), [await row(D.pg, 'm1'), val(rid)]);
      }
      for (const [rid, n, other, a, left] of [['o5', 1, -1, 1, '0'], ['o6', 2, -1, 2, '1']]) {
        dai(rid, n); const sd = seedOf('u1', rid, null, { ['mj-outbox:u1:' + rid]: [{ op_id: '11111111-1111-4111-8111-1111111111' + rid.replace('o', '0'), ops: [{ ...ba(-a), follow: true }] }] });
        dbApply(rid, [ba(other)]); const D = await device('C14' + rid, 'u1', sd);
        await openR(D.pg, rid); await waitFor(() => has(D.pg, '#rHeld'), 8000); const t = (await txt(D.pg, '#rHeld')) || '';
        ok('C14 送る前に残っていた −' + a + '＝先に減らされていますの字', t.startsWith(WARN), t);
        await D.pg.click('#rDrop'); await waitFor(async () => !(await has(D.pg, '#rHeld')) && ((await row(D.pg, 'm1')) || [])[1] === left, 8000);
        ok('C14 送る前 −' + a + '：捨てると ' + left + ' 枚', !(await has(D.pg, '#rHeld')) && ((await row(D.pg, 'm1')) || [])[1] === left && val(rid) === Number(left), [await row(D.pg, 'm1'), val(rid)]);
      }
      // 4 終えた部屋＝± なし・枚は残る
      dai('o7', 2); DB.get('o7').closed = true;
      const E = await device('C14e', 'u1', seedOf('u1', 'o7', ctlRoom('o7', { closed: true })));
      await openR(E.pg, 'o7'); await sleep(300);
      const cl = await E.pg.evaluate(() => [document.querySelectorAll('#vRoom .r-pm').length, [...document.querySelectorAll('#vRoom .r-mado .r-cnt')].map((e) => e.textContent)]);
      ok('C14 終えた部屋＝± は無い・2 が残る', cl[0] === 0 && cl[1].includes('2'), cl);
    }
    if (want('C3')) {
      const TC = [{ id: 'ab12', name: '花', pt10: 10, sum0: true }];
      const cuR = RL.rulesOk({ ...RULES, tane_custom: TC }).rules, cuR2 = RL.rulesOk({ ...RULES, chip_pt10: 30, tane_custom: TC }).rules;
      const T3 = '00000000-0000-4000-8000-000000000003';
      mkRoom('c3c', [...base(), split(cuR), { op: 'hanchan_start', hanchan_id: 'h1', table_id: T2, seats: M4, cells: [40000, 30000, 20000, 10000] },
        { op: 'extra_add', table_id: T2, member_id: 'm1', kind: 'c:ab12', add: 1 }, split(cuR2, T2, T3)]);
      ok('C3c 台：c:ab12 +1 片側のまま鍵が違う区切りが通る・枚は前の卓', DB.get('c3c').st.tables.find((t) => t.table_id === T2).next_table_id === T3 && DB.get('c3c').st.extras.every((x) => x.table_id === T2));
      const D = await device('C3c', 'u1', seedOf('u1', 'c3c'));
      await openR(D.pg, 'c3c'); await sleep(300);
      await D.pg.click('#rEnd'); await D.pg.waitForSelector('[data-fix]');
      const F1 = '[data-fixrow="' + T2 + '|m1|c:ab12"]', F2 = '[data-fixrow="' + T2 + '|m2|c:ab12"]';
      ok('C3c 前の卓の m1 花の欄に +1 と［直す］・名は 花', (await txt(D.pg, F1 + ' .r-fixv')) === '+1' && await has(D.pg, F1 + ' [data-fix]') && ((await txt(D.pg, F1)) || '').startsWith('花'), await txt(D.pg, F1));
      ok('C3c 前の卓の m2 花の欄は 0 と［直す］', (await txt(D.pg, F2 + ' .r-fixv')) === '0' && await has(D.pg, F2 + ' [data-fix]'), await txt(D.pg, F2));
      ok('C3c 直す前は前の卓の合計が合わない（lib extrasOk false）', LIB.chainView(DB.get('c3c').st, T3).parts.find((p) => p.table_id === T2).extrasOk === false);
      await D.pg.click(F2 + ' [data-fix]'); await D.pg.waitForSelector('#sFixV');
      await D.pg.fill('#sFixV', '-1'); await D.pg.click('#sFixGo');
      await waitFor(() => DB.get('c3c').st.extras.some((x) => x.table_id === T2 && x.member_id === 'm2' && x.kind === 'c:ab12' && x.value === -1), 8000);
      const xs3 = opsOf('C3c', 'extra_set');
      ok('C3c extra_set は前の卓・kind c:ab12・-1・行が無い＝base_version 0', xs3.length === 1 && xs3[0].table_id === T2 && xs3[0].kind === 'c:ab12' && xs3[0].value === -1 && xs3[0].base_version === 0, xs3);
      ok('C3c 直すと前の卓の合計0（lib extrasOk true）', LIB.chainView(DB.get('c3c').st, T3).parts.find((p) => p.table_id === T2).extrasOk === true);
      await waitFor(async () => (await txt(D.pg, F2 + ' .r-fixv')) === '−1', 4000);
      ok('C3c 内訳の値が変わる（−1）・花の合わないの字が無い', (await txt(D.pg, F2 + ' .r-fixv')) === '−1' && !((await D.pg.evaluate(() => document.body.innerText)) || '').includes('花の合計'), await txt(D.pg, F2));
    }

    // C8 KENGEN v4（kengen_sadame_v1）：入った人（nyu）にも［このルールにする］と打つ箱が出る（table_rules の役 kan→nyu）
    if (want('C8')) {
      mkRoom('h8', [...base(), H1], { roles: { u2: 'nyu' } });
      const A = await device('A8', 'u2', seedOf('u2', 'h8', ctlRoom('h8', { role: 'nyu', owner: undefined })));
      await openR(A.pg, 'h8'); await sleep(300);
      await A.pg.click('#barR'); await A.pg.waitForSelector('#rRules');
      ok('C8 nyu にも［このルールにする］と打つ箱が出る', (await has(A.pg, '#rRuleGo')) && (await has(A.pg, '#rRules .box')));
    }

    // LOSTUPD §3a（12-08）：対局前の得点は混ぜない＝開いた後に他の端末が1行でも変えたら送らず字・欄は今の値（触っていない人の値を黙って戻さない）
    const mkp = async (pg, sel, v) => { await pg.click(sel); for (let j = 0; j < 10; j++) await pg.click('#mKp [data-kp="bs"]'); for (const ch of String(v)) await pg.click('#mKp [data-kp="' + (ch === '-' ? 'neg' : ch === '.' ? 'dot' : ch) + '"]'); };
    const reread = async (pg, dev) => { const n0 = reads(dev); await vis(pg); await waitFor(() => reads(dev) > n0, 8000); await sleep(700); };
    if (want('C9')) {
      mkRoom('g1', [...base(), H1]);
      const A = await device('A9', 'u1', seedOf('u1', 'g1'));
      await openR(A.pg, 'g1'); await sleep(300);
      await A.pg.click('#rMochiTg'); await A.pg.waitForSelector('[data-mo="m2"]');
      dbApply('g1', [{ op: 'extra_set', table_id: 't1', member_id: 'm1', kind: 'mochi', value: 1000, base_version: 0 }]); // B が山田を 100.0
      await reread(A.pg, 'A9');
      await mkp(A.pg, '[data-mo="m2"]', '-100'); await A.pg.click('#rMochiGo'); await sleep(800);
      ok('C9 他の端末が変えた後の［入れる］＝送らない', opsOf('A9', 'extra_set').length === 0, opsOf('A9', 'extra_set'));
      ok('C9 字「他の人が先に直しました…」', ((await txt(A.pg, '#rMochiErr')) || '').startsWith('他の人が先に直しました'), await txt(A.pg, '#rMochiErr'));
      ok('C9 開き直した欄の山田＝100.0（今の値）', (await A.pg.inputValue('[data-mo="m1"]').catch(() => null)) === '100.0', await A.pg.inputValue('[data-mo="m1"]').catch(() => null));
      ok('C9 倉庫の山田は 100.0 のまま・鈴木は入っていない', DB.get('g1').st.extras.some((x) => x.member_id === 'm1' && x.kind === 'mochi' && x.value === 1000) && !DB.get('g1').st.extras.some((x) => x.member_id === 'm2' && x.kind === 'mochi'));
      await mkp(A.pg, '[data-mo="m2"]', '-100'); await A.pg.click('#rMochiGo');
      await waitFor(() => DB.get('g1').st.extras.some((x) => x.member_id === 'm2' && x.kind === 'mochi' && x.value === -1000), 8000);
      ok('C9 開き直した後は入る（鈴木 −100.0・山田 100.0 は残る）', DB.get('g1').st.extras.some((x) => x.member_id === 'm2' && x.kind === 'mochi' && x.value === -1000) && DB.get('g1').st.extras.some((x) => x.member_id === 'm1' && x.kind === 'mochi' && x.value === 1000));
    }
    // LOSTUPD §3a：卓が替わった（他の端末のルール変更）＝打ちかけが在れば字・無ければ黙って今の値
    if (want('C11')) {
      mkRoom('g2', [...base(), H1]);
      const A = await device('A11', 'u1', seedOf('u1', 'g2'));
      await openR(A.pg, 'g2'); await sleep(300);
      await A.pg.click('#rMochiTg'); await A.pg.waitForSelector('[data-mo="m1"]');
      await mkp(A.pg, '[data-mo="m1"]', '50');
      dbApply('g2', [split(chipR(30))]);
      await reread(A.pg, 'A11');
      if (!(await has(A.pg, '#rMochiErr')) && (await has(A.pg, '#rMochiGo'))) { await A.pg.click('#rMochiGo'); await sleep(500); }
      ok('C11 打ちかけ在り＋卓が替わった＝字「ルールが変わって卓が替わりました…」', ((await txt(A.pg, '#rMochiErr')) || '').startsWith('ルールが変わって卓が替わりました'), await txt(A.pg, '#rMochiErr'));
      ok('C11 送っていない', opsOf('A11', 'extra_set').length === 0, opsOf('A11', 'extra_set'));
      mkRoom('g3', [...base(), H1]);
      const B = await device('B11', 'u1', seedOf('u1', 'g3'));
      await openR(B.pg, 'g3'); await sleep(300);
      await B.pg.click('#rMochiTg'); await B.pg.waitForSelector('[data-mo="m1"]');
      dbApply('g3', [split(chipR(30))]);
      await reread(B.pg, 'B11');
      ok('C11b 打ちかけ無し＋卓が替わった＝字なし（黙って今の値）', !(await has(B.pg, '#rMochiErr')) && (await has(B.pg, '[data-mo="m1"]')), await txt(B.pg, '#rMochiErr'));
    }
    // LOSTUPD §3b：精算の［直す］は押した時の版を送る。(a) B が枚を変えた＝終えた後に変わった頁（B の枚を見せる・A の枚は送らない）。(b) B が変えて元に戻した（版だけ上がった）＝端末の中の conflict＝今の枚に握り直して字・次は通る
    // C12 CHIPPART：途中で1枚の額を変えた対局の札＝枚数は「祝儀など」の額と同じ部を足す（チップ 2枚×2pt＋3枚×3pt＝13pt）。最後の部でチップを使わない時は枚数だけ残り ± は出ない
    if (want('C12')) {
      const X = (t, m, add) => ({ op: 'extra_add', table_id: t, member_id: m, kind: 'chip', add });
      const H2 = { ...H1, hanchan_id: 'h2', table_id: T2 };
      const card = (pg) => pg.evaluate(() => { const b = document.querySelector('.r-pm[data-m="m1"][data-k="chip"]'); const w = b ? b.closest('.r-w') : [...document.querySelectorAll('.r-mado .r-w')].find((x) => x.querySelector('.r-cnt') && !/^[-−]/.test(x.querySelector('.r-cnt').textContent) && !/^0$/.test(x.querySelector('.r-cnt').textContent)); if (!w) return null; const t = (q) => { const e = w.querySelector(q); return e ? e.textContent.replace(/[+＋]/g, '').trim() : null; }; return { cnt: t('.r-cnt'), k: t('.r-w-k'), ex: t('.r-w-ex .r-w-sv'), pm: w.querySelectorAll('.r-pm').length }; });
      const yen = (pt10) => (pt10 * RULES.rate / 10).toLocaleString('ja-JP');
      mkRoom('cp1', [...base(), H1, X('t1', 'm1', 2), X('t1', 'm2', -2), split(chipR(30)), H2, X(T2, 'm1', 3), X(T2, 'm2', -3)]);
      const A = await device('A12', 'u1', seedOf('u1', 'cp1'));
      await openR(A.pg, 'cp1'); await A.pg.waitForSelector(PM('m1')); await sleep(300);
      const a = await card(A.pg);
      ok('C12 1枚2pt で2枚・3pt に変えて3枚＝札は5枚・祝儀などは両方の部の和・「1枚＝」は出さない', !!a && a.cnt === '5' && a.k === 'チップ' && a.ex === yen(2 * RULES.chip_pt10 + 3 * 30) && a.pm === 2, a);
      await A.pg.click(PM('m1')); await waitFor(async () => ((await card(A.pg)) || {}).cnt === '6', 4000);
      await A.pg.click('#vRoom .r-pm[data-m="m2"][data-k="chip"][data-a="-1"]'); await waitFor(async () => ((await card(A.pg)) || {}).ex === yen(2 * RULES.chip_pt10 + 4 * 30), 4000); // 合計0の卓だけが額に入る＝相手の［−］も押す
      const b = await card(A.pg);
      ok('C12 ［＋］1回＝6枚・足した1枚は今の額（3pt）', !!b && b.cnt === '6' && b.ex === yen(2 * RULES.chip_pt10 + 4 * 30), b);
      await waitFor(() => DB.get('cp1').st.extras.some((x) => x.table_id === T2 && x.member_id === 'm1' && x.value === 4), 8000);
      ok('C12 倉庫は最後の卓だけ 3→4・前の卓は2のまま', ['t1', T2].map((t) => (DB.get('cp1').st.extras.find((x) => x.table_id === t && x.member_id === 'm1' && x.kind === 'chip') || {}).value).join() === '2,4', DB.get('cp1').st.extras);
      mkRoom('cp2', [...base(), H1, X('t1', 'm1', 2), X('t1', 'm2', -2), split(chipR(null)), H2]);
      const B = await device('B12', 'u1', seedOf('u1', 'cp2'));
      await openR(B.pg, 'cp2'); await B.pg.waitForSelector('.r-mado .r-w'); await sleep(500);
      const c = await card(B.pg);
      ok('C12 途中でチップなしへ＝2枚の行が残る・祝儀などは前の部の額・± は無い', !!c && c.cnt === '2' && c.k === 'チップ' && c.ex === yen(2 * RULES.chip_pt10) && c.pm === 0, c);
    }
    if (want('C10')) {
      const xOf = () => DB.get('g4').st.extras.find((x) => x.table_id === 't1' && x.member_id === 'm1' && x.kind === 'chip');
      const F = '[data-fixrow="t1|m1|chip"]';
      mkRoom('g4', [...base(), H1, { op: 'extra_add', table_id: 't1', member_id: 'm1', kind: 'chip', add: 2 }, { op: 'extra_add', table_id: 't1', member_id: 'm2', kind: 'chip', add: -2 }, split(chipR(30))]);
      const A = await device('A10', 'u1', seedOf('u1', 'g4'));
      await openR(A.pg, 'g4'); await sleep(300);
      await A.pg.click('#rEnd'); await A.pg.waitForSelector('[data-fix]');
      await A.pg.click(F + ' [data-fix]'); await A.pg.waitForSelector('#sFixV');
      dbApply('g4', [{ op: 'extra_set', table_id: 't1', member_id: 'm1', kind: 'chip', value: 5, base_version: 1 }, { op: 'extra_set', table_id: 't1', member_id: 'm2', kind: 'chip', value: -5, base_version: 1 }]); // B が +5／−5 に
      await reread(A.pg, 'A10');
      await A.pg.fill('#sFixV', '3'); await A.pg.click('#sFixGo'); await sleep(800);
      ok('C10 (a) 他の端末が変えた後＝送らない・倉庫は +5 のまま', opsOf('A10', 'extra_set').length === 0 && xOf().value === 5, opsOf('A10', 'extra_set'));
      ok('C10 (a) 終えた後に変わった頁で B の変更が見える', (await A.pg.evaluate(() => document.body.textContent)).includes('終えた後に変わりました'), null);
      // (b) 元に戻った（版 3・枚は終えた時の +2）
      mkRoom('g5', [...base(), H1, { op: 'extra_add', table_id: 't1', member_id: 'm1', kind: 'chip', add: 2 }, { op: 'extra_add', table_id: 't1', member_id: 'm2', kind: 'chip', add: -2 }, split(chipR(30))]);
      const yOf = () => DB.get('g5').st.extras.find((x) => x.table_id === 't1' && x.member_id === 'm1' && x.kind === 'chip');
      const B = await device('B10', 'u1', seedOf('u1', 'g5'));
      await openR(B.pg, 'g5'); await sleep(300);
      await B.pg.click('#rEnd'); await B.pg.waitForSelector('[data-fix]');
      await B.pg.click(F + ' [data-fix]'); await B.pg.waitForSelector('#sFixV');
      dbApply('g5', [{ op: 'extra_set', table_id: 't1', member_id: 'm1', kind: 'chip', value: 5, base_version: 1 }]);
      dbApply('g5', [{ op: 'extra_set', table_id: 't1', member_id: 'm1', kind: 'chip', value: 2, base_version: 2 }]); // 別の端末が変えて戻した＝版 3
      await reread(B.pg, 'B10');
      await B.pg.fill('#sFixV', '3'); await B.pg.click('#sFixGo'); await sleep(800);
      ok('C10 (b) 版が上がった後＝送らない・倉庫は +2 版 3', opsOf('B10', 'extra_set').length === 0 && yOf().value === 2 && yOf().version === 3, opsOf('B10', 'extra_set'));
      ok('C10 (b) 欄の下に字「他の人が先に直しました…」・欄は今の +2', ((await txt(B.pg, '#sFixErr')) || '').startsWith('他の人が先に直しました') && (await B.pg.inputValue('#sFixV').catch(() => null)) === '+2', [await txt(B.pg, '#sFixErr'), await B.pg.inputValue('#sFixV').catch(() => null)]);
      await B.pg.fill('#sFixV', '3'); await B.pg.click('#sFixGo');
      await waitFor(() => yOf().value === 3, 8000);
      ok('C10 (b) 握り直した後の［入れる］は通る（+3・版は今の版 3）', yOf().value === 3 && opsOf('B10', 'extra_set').some((o) => o.base_version === 3), opsOf('B10', 'extra_set'));
    }
  } catch (e) { fail++; bad.push('止まった: ' + String(e.message || e).split('\n').slice(0, 6).join(' | ')); }
  for (const c of ctxs) await c.close().catch(() => {});
  return { pass, fail, bad };
}

const G = 'js/gamen-room.mjs', L = 'lib/room-state.mjs';
const MUT = [
  { file: G, from: "cells: e.num, lost: e.lostNum, follow: false, seen_n:", to: 'cells: e.num, lost: e.lostNum, follow: true, seen_n:', name: 'hanchan_start を follow:true のまま（C1・C2）', only: 'C1,C2' },
  { file: G, from: "const op0 = { op: 'extra_add', table_id: tid, member_id: mid, kind, add, follow: true };", to: "const op0 = { op: 'extra_add', table_id: tid, member_id: mid, kind, add };", name: '± のまとめに follow を付けない（C1）', only: 'C1' },
  { file: L, from: "rows.push({ ...r, no, vno: r.voided ? live + 1 : no, tno: r.no, table_id: p.table_id, late: at > cut });", to: 'rows.push({ ...r, vno: r.voided ? live + 1 : no, tno: r.no, table_id: p.table_id, late: at > cut });', name: '通し番号をやめる（卓の中の no）（C2）', only: 'C2' },
  { file: G, from: "const v = table ? chainView(st, table.table_id) :", to: 'const v = table ? tableView(st, table.table_id) :', name: '対局の頁を鎖でなく自分の卓だけ（C2）', only: 'C2' },
  { file: G, from: "const fix = i < v.splits.length && !v.splits[i].same &&", to: 'const fix = i < v.splits.length &&', name: '鍵が同じ区切りでも［直す］を出す（C3）', only: 'C3' },
  { file: G, from: " && st.extras.some((e) => e.table_id === p.table_id);", to: ';', name: '前の卓に行が無くても［直す］を出す（C3b）', only: 'C3' },
  { file: G, from: "base_version: fixing.bv }", to: 'base_version: 0 }', name: '［直す］の base_version を写しの版にしない（C3）', only: 'C3' },
  { file: G, from: "(closingOn() || goHome ? ' disabled' : '') + '>直す</button>'", to: "(closingOn() ? ' disabled' : '') + '>直す</button>'", name: 'A11-v2-1 送りの間も［直す］を押せる（C5）', only: 'C5' },
  { file: G, from: "if (!dead && page === 'seisan' && fixing && el.querySelector('#sFixV')) return;", to: '', name: 'A11-v2-1 打っている間も描き直す（C5）', only: 'C5' },
  { file: G, from: "    table = chainLast(t); R = table ? table.rules : baseRules();", to: '    table = t || null; R = table ? table.rules : baseRules();', name: '卓を鎖の最後にしない（C2・C4）', only: 'C2,C4' },
  { file: G, from: "    if (was && table && table.table_id !== was && tableChain(st, table.table_id).includes(was)) ruleNote", to: '    if (false) ruleNote', name: '区切られた時に帯を出さない（C4）', only: 'C4' },
  { file: G, from: "const ten = '/tensu.html?r=' + encodeURIComponent(JSON.stringify(R))", to: "const ten = '/tensu.html?r=' + encodeURIComponent(JSON.stringify(LG ? R : room.rules))", name: '3v ［点数］に作った時のルールを渡す（C4）', only: 'C4' },
  { file: G, from: '    pmErr = null; ruleNote = null; takuNote = null;', to: '    pmErr = null; takuNote = null;', name: '± を入れても帯「ルールが変わりました」を消さない（A10）', only: 'C4' },
  { file: G, from: "      else if (hi.why === 'bad' && outbox[0].held.at === 'table_id' && outbox[0].ops.some((o) => o.op === 'extra_add')) h +=", to: '      else if (false) h +=', name: 'bad at table_id の帯を出さない（C5）', only: 'C5' },
  { file: L, from: "table_rules: 'nyu'", to: "table_rules: 'kan'", name: 'KENGEN を戻す＝nyu に打てる形を出さない（C8）', only: 'C8' },
  { file: G, from: "{ rules: draft, readOnly: !edit, lockPlayers: !memOk,", to: '{ rules: draft, readOnly: !edit, lockPlayers: true,', name: '人数を押せない（C6）', only: 'C6' },
  { file: G, from: "i === 0 ? 'ルールを変える前' : i + '度目のルール変更の後'", to: "'ルールを変える前'", name: '3o 半荘0の部分が2つで名が重なる（C3e）', only: 'C3' },
  { file: G, from: "upto < from ? partName(i, from, upto) + '（半荘なし）'", to: "upto < from ? '回なし'", name: '3n 半荘0の部分を「回なし」にする（C3d）', only: 'C3' },
  { file: G, from: "pf = (partName(i, i === 0 ? 1 : v.splits[i - 1].upto + 1, v.splits[i].upto) || ", to: 'pf = (', name: '3n 半荘0の部分を「0回目までの」にする（C3d）', only: 'C3' },
  { file: G, from: "flatMap((z) => (p.cust || []).filter(", to: 'flatMap((z) => [].filter(', name: 'A35 §7-4b 前の卓の［直す］に自由な項目を出さない（C3c）', only: 'C3' },
  { file: G, from: "const R1 = (t && t.rules) || (entry && entry.R) || R;", to: 'const R1 = R;', name: '前の回を鎖の最後の卓のルールで数える（C2）', only: 'C2' },
  { file: L, from: "const ch = tableChain(st, head.table_id), inChain = new Set(ch);", to: "const ch = [head.table_id], inChain = new Set(ch);", name: 'ホームを鎖で数えない（C2）', only: 'C2' },
  { file: 'js/gamen-rules.mjs', from: ", sp, onChange: () => { readBoxes(); for (const s of el.querySelectorAll('[data-sum]')) s.innerHTML = sumText(s.dataset.sum); } });", to: ', sp });', name: '3l F1 打っても行の頭の字を描き直さない（C6）', only: 'C6' },
  { file: G, from: "    ruleNote = table.table_id !== was ? ruleChangedText(chainView(st, table.table_id)) : null;", to: '    ruleNote = null;', name: '［ルール］で変えた後に帯を出さない（C6）', only: 'C6' },
  { file: G, from: "if (mochiStale(lt)) { mochiForm = null; mochiMsg = MOCHI_CONFLICT; render(); return; }", to: '', name: 'LOSTUPD 対局前の得点を混ぜて送る（開いた後の変更を見ない）（C9）', only: 'C9' },
  { file: G, from: "if (lt.mochi_rate !== S.rate0 || lt.mochi_version !== S.mv || lt.mochi_chip_pt10 !== S.cpt0 || lt.mochi_chip_version !== S.cpv) return true;\n    const ps = mochiPeople(lt);\n    if (ps.length !== Object.keys(S.ppl).length) return true;", to: "const ps = mochiPeople(lt); return false;", name: 'LOSTUPD 写しと今を比べない（C9）', only: 'C9' },
  { file: G, from: "if (d) mochiMsg = MOCHI_TBLCHG;", to: '', name: 'LOSTUPD 卓が替わっても字を出さない（C11）', only: 'C11' },
  { file: G, from: "if (!F || !F.snap) return false;", to: 'return true;', name: 'LOSTUPD 打ちかけが無くても字を出す（C11b）', only: 'C11' },
  { file: G, from: "base_version: fixing.bv }", to: "base_version: (st.extras.find((e) => e.table_id === fixing.t && e.member_id === fixing.m && e.kind === fixing.kind) || { version: 0 }).version }", name: 'LOSTUPD ［直す］が押した時の今の版を送る（C10）', only: 'C10' },
  { file: G, from: 'if (!MINE) v = partKinds(v);', to: '', name: 'CHIPPART 札の枚数を最後の部だけにする（C12）', only: 'C12' },
  { file: G, from: 'perMix[kind] = !last.used[kind] ||', to: 'perMix[kind] = false &&', name: 'CHIPPART 1枚の額が違うのに「1枚＝」を出す（C12）', only: 'C12' },
  { file: G, from: 'pmNo[kind] = !last.used[kind];', to: 'pmNo[kind] = false;', name: 'CHIPPART 使わない種に ± を出す（C12）', only: 'C12' },
  { file: G, from: "bv: row ? row.version : 0, err:", to: 'bv: fixing.bv, err:', name: 'LOSTUPD conflict の後も古い版のまま＝次も通らない（C10）', only: 'C10' },
  { file: G, from: 'for (const c of items) kindRow(w, c.key,', to: 'for (const c of []) kindRow(w, c.key,', name: 'CUSTOM-A1 札に項目の行が無い（C13）', only: 'C13' },
  { file: G, from: 'for (const c of items) kindRow(w, c.key,', to: "for (const c of items) kindRow(w, 'c:ko',", name: 'CUSTOM-A1 ± が古い id へ行く（C13）', only: 'C13' },
  { file: G, from: 'for (const c of items) kindRow(w, c.key, esc(c.name),', to: 'for (const c of items) kindRow(w, c.key, c.name,', name: 'CUSTOM-A1 項目の名を esc しない（C13）', only: 'C13' },
  { file: G, from: 'for (const c of d.cust) { const x = c.by[m];', to: 'for (const c of []) { const x = c.by[m];', name: 'CUSTOM-A1 精算の内訳に項目の行が無い（C13）', only: 'C13' },
  { file: G, from: 'custName(k.table_id, k.kind)', to: 'k.kind', name: 'CUSTOM-A1 変更履歴に生の c: の id（C13）', only: 'C13' },
  { file: G, from: 'const noPm = shut() || pmNo;', to: 'const noPm = pmNo;', name: 'CUSTOM-A1 終えた部屋でも ± が出る（C13）', only: 'C13' },
  { file: G, from: "for (const c of outs) kindRow(", to: "for (const c of []) kindRow(", name: 'CUSTOM-B1b 札に場代の行が無い（C14）', only: 'C14' },
  { file: G, from: "for (const c of outs) kindRow(w, c.key, esc(c.name)", to: "for (const c of outs) kindRow(w, c.key, c.name", name: 'CUSTOM-B1b 場代の名を esc しない（C14）', only: 'C14' },
  { file: G, from: "lastN(c.key, w.member_id) <= 0);", to: "false);", name: 'CUSTOM-B1b ［−］の止めを外す（C14）', only: 'C14' },
  { file: G, from: "lastN(c.key, w.member_id) <= 0);", to: "(c.by[w.member_id] || { n: 0 }).n <= 0);", name: 'CUSTOM-B1b ［−］を全部の部の枚で判じる（C14）', only: 'C14' },
  { file: G, from: "(out ? String(n) : fmtCnt(n))", to: "fmtCnt(n)", name: 'CUSTOM-B1b 場代の数に＋が付く（C14）', only: 'C14' },
  { file: G, from: "!(o.add < 0)) return false;", to: "o.add !== -1) return false;", name: 'CUSTOM-B1b 2台の字を −1 だけで見る（C14）', only: 'C14' },
  { file: G, from: "outbox[0].ops.some(outMinus)", to: "false", name: 'CUSTOM-B1b 2台の字が出ない（C14）', only: 'C14' },
  { file: G, from: "(out ? '' : '<button type=\"button\" class=\"btn-s\" id=\"sFixNeg\"", to: "(false ? '' : '<button type=\"button\" class=\"btn-s\" id=\"sFixNeg\"", name: 'CUSTOM-B1b ［直す］に±を出す（C14）', only: 'C14' },
  { file: G, from: "if (fixing.out && !(x >= 0 && x <= 999))", to: "if (false)", name: 'CUSTOM-B1b ［直す］で負を止めない（C14）', only: 'C14' },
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
