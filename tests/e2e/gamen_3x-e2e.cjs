// 3x 画面の自己確認（3x_sadame v2）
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

// 3x（3x_sadame v2 §Simulation）：名簿から消した人と同じ名前を打つ＝「同じ人ですか？」・［同じ人］は直に戻して入れる・［別の人］は X2。
// node gamen_3x-e2e.cjs <作業木> [--self] [--chromium]　形は gamen_a20-e2e.cjs の写し（偽の倉庫＝lib の applyOps）。S12（自分の名前の頁）は v7.1 から入口が無い＝回さない。S6 名前直しは room-state.test と write.live。
let mutate = null;
let LIB = null, RULES = null, RL = null;
const DB = new Map();
const LOG = [];
const FX = { drop: 0, err: null, hold: null }; // drop＝書いた後で返りを切る回数・err＝倉庫の弾きを返す・hold＝返りを待たせる Promise
const clone = (x) => JSON.parse(JSON.stringify(x));
const NOW = () => new Date().toISOString();
const sleep = (ms) => new Promise((s) => setTimeout(s, ms));
const X = 'D四郎';
const base = () => [
  { op: 'member_add', member_id: 'm1', name: '山田' }, { op: 'member_add', member_id: 'm2', name: '鈴木' },
  { op: 'member_add', member_id: 'm3', name: '佐藤' }, { op: 'member_add', member_id: 'm4', name: '高橋' },
  { op: 'member_add', member_id: 'm5', name: X },
  { op: 'session_add', session_id: 's1', date: '2026-12-02', rate: 100 }, { op: 'table_add', table_id: 't1', session_id: 's1', label: '卓1' },
  { op: 'hanchan_start', hanchan_id: 'h1', table_id: 't1', seats: ['m1', 'm2', 'm3', 'm5'], cells: [40000, 30000, 26500, 3500] },
  { op: 'member_active', member_id: 'm5', active: false },
];
const opt = (direct) => ({ roomRules: RULES, now: NOW(), direct, role: 'kan' });
function mkRoom(rid, ops) {
  let st = LIB.emptyState(); st.rules = RULES;
  for (const o of ops) { const r = LIB.applyOps(st, [o], opt(o.op.startsWith('member_') && o.op !== 'member_add' && o.op !== 'member_rename' ? true : false)); if (!r.ok) throw new Error('台の op が弾かれた ' + JSON.stringify(o) + ' ' + JSON.stringify(r.res)); st = r.state; }
  for (const x of [...st.tables, ...st.hanchans]) if (!x.created_at) x.created_at = '2026-12-02T00:00:00.000Z';
  DB.set(rid, { kind: 'shared', name: '会' + rid, rules: RULES, closed: false, read_ver: 1, st, results: new Map(), roles: {} });
}
const stOut = (st) => { const o = clone(st); delete o.rules; delete o.needs_upload; return o; };
function mjRead(uid, a) {
  const R = DB.get(a.p_room_id); if (!R) return { ok: false, err: 'gone' };
  const since = a.p_args && a.p_args.since;
  if (since === R.read_ver) return { ok: true, same: true, read_ver: R.read_ver };
  return { ok: true, read_ver: R.read_ver, room: { kind: R.kind, name: R.name, role: 'kan', owner: true, closed: R.closed, rules: R.rules }, st: stOut(R.st) };
}
function mjWrite(uid, a) {
  const R = DB.get(a.p_room_id); if (!R) return { ok: false, err: 'gone' };
  if (R.results.has(a.p_op_id)) return R.results.get(a.p_op_id);
  if (FX.err) return FX.err;
  const ops = a.p_ops;
  const r = LIB.applyOps(R.st, ops, { roomRules: R.rules, now: NOW(), direct: true, role: 'kan' });
  if (!r.ok) return r.res;
  R.st = r.state; R.st.rules = R.rules; R.read_ver++;
  const res = { ok: true, read_ver: R.read_ver }; R.results.set(a.p_op_id, res); return res;
}
const srv = http.createServer(async (q, r) => {
  let u = decodeURIComponent(q.url.split('?')[0]);
  if (u === '/__rpc') {
    let body = ''; try { for await (const c of q) body += c; } catch (_) { return; }
    const { fn, args, dev, uid } = JSON.parse(body);
    const send = (o) => { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify({ data: o, error: null, status: 200 })); };
    if (fn === 'mj_my_rules') { send({ ok: true, rules: {}, last: 4 }); return; }
    if (fn === 'mj_read') { LOG.push({ dev, fn }); send(mjRead(uid, args)); return; }
    if (fn === 'mj_write') {
      const e = { dev, fn, op_id: args.p_op_id, ops: clone(args.p_ops) }; LOG.push(e);
      if (FX.hold) await FX.hold;
      e.res = mjWrite(uid, args);
      if (FX.drop > 0) { FX.drop--; r.destroy(); return; } // 倉庫は書いた・返りだけ切れた
      send(e.res); return;
    }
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
  if (mutate && f.replace(/\\/g, '/').endsWith(mutate.file)) { if (!b.includes(mutate.from)) { console.log('✗ 壊しの字が無い ' + mutate.from); process.exit(2); } b = b.replace(mutate.from, mutate.to); }
  r.writeHead(200, { 'content-type': MT[ext] || 'text/plain' }); r.end(b);
});
async function run(br, port) {
  let pass = 0, fail = 0; const bad = [];
  const ok = (name, c, info) => { if (c) pass++; else { fail++; bad.push(name + (info !== undefined ? '  ' + JSON.stringify(info) : '')); } };
  DB.clear(); LOG.length = 0; FX.drop = 0; FX.err = null; FX.hold = null;
  const ctxs = [];
  const only = process.env.ONLY || '';
  const want = (k) => !only || only.split(',').includes(k);
  const device = async (dev, uid, seed) => {
    const ctx = await br.newContext({ viewport: { width: 390, height: 844 } }); ctxs.push(ctx);
    await ctx.addInitScript(([dev, uid, seed]) => {
      window.__dev = dev; window.__uid = uid;
      if (!localStorage.getItem('__seeded')) { for (const [k, v] of Object.entries(seed)) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)); localStorage.setItem('__seeded', '1'); }
    }, [dev, uid, seed]);
    const pg = await ctx.newPage(); pg.setDefaultTimeout(SELF ? 6000 : 30000);
    pg.on('pageerror', (e) => bad.push('頁の例外 ' + dev + ': ' + String(e.message || e).slice(0, 200)));
    return { pg, ctx };
  };
  const ctlRoom = (rid) => ({ room_id: rid, kind: 'shared', name: '会' + rid, role: 'kan', owner: true, rules: DB.get(rid).rules, at: 1 });
  const seedOf = (uid, rid) => ({ ['mj-rooms:' + uid]: [ctlRoom(rid)], ['mj-room:' + uid + ':' + rid]: clone(DB.get(rid).st), ['mj-synced:' + uid + ':' + rid]: '1' });
  const openR = async (pg, rid) => { await pg.goto('http://127.0.0.1:' + port + '/taikyoku.html?room=' + rid); await pg.waitForSelector('#vRoom .r-top', { timeout: 8000 }); await sleep(300); };
  const has = async (pg, s) => !!(await pg.$(s));
  const txt = (pg, s) => pg.evaluate((x) => { const e = document.querySelector(x); return e ? e.textContent : null; }, s);
  const writes = (dev) => LOG.filter((x) => x.dev === dev && x.fn === 'mj_write');
  const waitFor = async (fn, ms) => { const t0 = Date.now(); for (;;) { if (await fn()) return true; if (Date.now() - t0 > ms) return false; await sleep(100); } };
  const pressed = (pg) => pg.evaluate(() => [...document.querySelectorAll('#pBase [data-pick][aria-pressed="true"]')].map((b) => b.dataset.pick));
  const outLen = (pg, rid) => pg.evaluate((k) => JSON.parse(localStorage.getItem(k) || '[]').length, 'mj-outbox:u1:' + rid);
  const sameKeyRows = (rid) => DB.get(rid).st.members.filter((m) => m.name_key === DB.get(rid).st.members.find((x) => x.member_id === 'm5').name_key);
  const toPick = async (pg) => { await pg.click('#rAdd'); await pg.waitForSelector('#pGo, #ePeople'); if (!(await has(pg, '#pGo'))) await pg.click('#ePeople'); await pg.waitForSelector('#pNew'); };
  const room = async (rid, dev, ops = base()) => { mkRoom(rid, ops); const D = await device(dev, 'u1', seedOf('u1', rid)); await openR(D.pg, rid); return D; };
  try {
    if (want('S1')) { // S1・S9 消した人と同じ名（全角と空白の違いも）→ 箱 → 同じ人 → 1回の直送・戻って席に入る・行は1つのまま
      const { pg } = await room('s1', 'S1'); await toPick(pg);
      const before = await pressed(pg);
      await pg.fill('#pNew', ' Ｄ四郎 '); await pg.click('#pAdd'); await pg.waitForSelector('#pBack', { timeout: 8000 });
      ok('S9 全角・空白の違いでも同じ名＝「前に名簿から外した人です。同じ人ですか？」', /D四郎さんは前に名簿から消した人です。同じ人ですか？/.test(await txt(pg, '#pCand')) && !(await has(pg, '#pCand [data-new]')), await txt(pg, '#pCand'));
      await pg.click('#pBack');
      ok('S1 戻して席に入る', await waitFor(async () => (await pressed(pg)).includes('m5'), 8000), [before, await pressed(pg)]);
      const w = writes('S1');
      ok('S1 直送は1回・中身は member_active m5 true だけ・並びは空', w.length === 1 && JSON.stringify(w[0].ops) === JSON.stringify([{ op: 'member_active', member_id: 'm5', active: true }]) && (await outLen(pg, 's1')) === 0, w.map((x) => x.ops));
      ok('S1 倉庫の同じ名の行は1つ・戻った（新しい人を足さない）', sameKeyRows('s1').length === 1 && sameKeyRows('s1')[0].active === true, sameKeyRows('s1'));
    }
    if (want('S2')) { // S2 別の人 → X2
      const { pg } = await room('s2', 'S2'); await toPick(pg);
      await pg.fill('#pNew', X); await pg.click('#pAdd'); await pg.waitForSelector('#pOther', { timeout: 8000 });
      await pg.click('#pOther');
      ok('S2 別の人＝名前の欄が D四郎2・確かめの箱は消える（12-05 候補なし・［登録］で足す）', (await pg.inputValue('#pNew')) === X + '2' && (await waitFor(async () => !(await has(pg, '#pCand .r-red')), 4000)) && (await has(pg, '#pAdd')) && writes('S2').length === 0, await pg.inputValue('#pNew'));
    }
    if (want('S3')) { // S3 速い2度押し → 送りは1回・席に1回
      const { pg } = await room('s3', 'S3'); await toPick(pg);
      let rel; FX.hold = new Promise((s) => { rel = s; });
      await pg.fill('#pNew', X); await pg.click('#pAdd'); await pg.waitForSelector('#pBack', { timeout: 8000 });
      await pg.evaluate(() => { const b = document.querySelector('#pBack'); b.click(); b.click(); });
      await sleep(400);
      ok('S3 押し中は［同じ人］が押せない', await pg.evaluate(() => { const b = document.querySelector('#pBack'); return !b || b.disabled; }));
      FX.hold = null; rel();
      const s3in = await waitFor(async () => (await pressed(pg)).includes('m5'), 8000);
      await waitFor(() => writes('S3').length >= 2, 2500); // 3x 揺れ（12-09 麻雀 CI 47926925946）：2度目の押しは道が空くのを待ってから送る＝最初の返りの後で数えると間に合わない時がある＝落ち着くまで待ってから数える
      ok('S3 2度押しでも送りは1回・席に1回', s3in && writes('S3').length === 1 && (await pressed(pg)).filter((m) => m === 'm5').length === 1, [writes('S3').length, await pressed(pg)]);
    }
    if (want('S4')) { // S4 電波なし → 字・席に入らない・積まない
      const { pg, ctx } = await room('s4', 'S4'); await toPick(pg);
      await pg.fill('#pNew', X); await pg.click('#pAdd'); await pg.waitForSelector('#pBack', { timeout: 8000 });
      await ctx.setOffline(true); await sleep(200);
      await pg.click('#pBack'); await sleep(500);
      ok('S4 電波なし＝「電波がつながってから戻せます。」・席に入らない・送らない・並びに積まない', (await txt(pg, '#pBackErr')) === '電波がつながってから戻せます。' && !(await pressed(pg)).includes('m5') && writes('S4').length === 0 && (await outLen(pg, 's4')) === 0, [await txt(pg, '#pBackErr'), await pressed(pg)]);
      await ctx.setOffline(false);
    }
    if (want('S7')) { // S7b 倉庫が弾く（mj_role）→ 赤い字・席に入らない・新しい人を足さない
      const { pg } = await room('s7', 'S7'); await toPick(pg);
      FX.err = { ok: false, err: 'mj_role', need: 'kan', i: 0 };
      await pg.fill('#pNew', X); await pg.click('#pAdd'); await pg.waitForSelector('#pBack', { timeout: 8000 });
      await pg.click('#pBack'); await waitFor(() => has(pg, '#pBackErr'), 6000);
      ok('S7b 倉庫の弾き＝字が出る・席に入らない・member_add を送らない', !!(await txt(pg, '#pBackErr')) && !(await pressed(pg)).includes('m5') && writes('S7').every((w) => w.ops.every((o) => o.op !== 'member_add')), [await txt(pg, '#pBackErr'), writes('S7').map((w) => w.ops)]);
      FX.err = null;
    }
    if (want('S8')) { // S8 返りが切れた → 押し直しは同じ op_id（倉庫は2度当てない）
      const { pg } = await room('s8', 'S8'); await toPick(pg);
      FX.drop = 1;
      await pg.fill('#pNew', X); await pg.click('#pAdd'); await pg.waitForSelector('#pBack', { timeout: 8000 });
      await pg.click('#pBack'); await waitFor(() => has(pg, '#pBackErr'), 6000);
      const e1 = await txt(pg, '#pBackErr');
      await pg.click('#pBack');
      const ok8 = await waitFor(async () => (await pressed(pg)).includes('m5'), 8000);
      const w = writes('S8');
      ok('S8 返りが切れた＝字・押し直しは同じ op_id・倉庫の結果を使って席に入る', !!e1 && ok8 && w.length === 2 && w[0].op_id === w[1].op_id && sameKeyRows('s8').length === 1, [e1, w.map((x) => x.op_id)]);
    }
    if (want('S5')) { // S5 2台：A が戻した後、古い写しの B も［同じ人］→ ok・行は1つ
      mkRoom('s5', base());
      const A = await device('S5A', 'u1', seedOf('u1', 's5')); const B = await device('S5B', 'u1', seedOf('u1', 's5'));
      await openR(A.pg, 's5'); await openR(B.pg, 's5'); await toPick(A.pg); await toPick(B.pg);
      await A.pg.fill('#pNew', X); await A.pg.click('#pAdd'); await A.pg.waitForSelector('#pBack'); await A.pg.click('#pBack');
      await waitFor(async () => (await pressed(A.pg)).includes('m5'), 8000);
      await B.pg.fill('#pNew', X); await B.pg.click('#pAdd');
      const bBox = await waitFor(() => has(B.pg, '#pBack, #pDup'), 6000);
      if (await has(B.pg, '#pBack')) await B.pg.click('#pBack'); else if (await has(B.pg, '#pDup')) await B.pg.click('#pBase [data-pick="m5"]'); // 12-11 司さん：名簿にいる名前の［登録］は赤1行だけ＝名簿の釦を押して入れる
      ok('S5 2台目も同じ人で入る・倉庫の同じ名の行は1つ・member_add は0', bBox && (await waitFor(async () => (await pressed(B.pg)).includes('m5'), 8000)) && sameKeyRows('s5').length === 1 && LOG.filter((x) => x.fn === 'mj_write').every((w) => w.ops.every((o) => o.op !== 'member_add')), [await pressed(B.pg), sameKeyRows('s5').length]);
    }
    if (want('S10')) { // S10 古いデータ（今いる D四郎＋消した D四郎）→ 今いる人の赤1行（12-11 司さん「既に同じ名前がありますとか出す」）
      const ops = base(); ops.push({ op: 'member_add', member_id: 'm6', name: 'tmp' });
      mkRoom('s10', ops);
      const R = DB.get('s10'); const m6 = R.st.members.find((m) => m.member_id === 'm6'); const m5 = R.st.members.find((m) => m.member_id === 'm5'); m6.name = X; m6.name_key = m5.name_key; // 3x の前に足せた同じ名
      const { pg } = await device('S10', 'u1', seedOf('u1', 's10')); await openR(pg, 's10'); await toPick(pg);
      const n0 = await pg.locator('#pBase [data-pick]').count(), p0 = JSON.stringify(await pressed(pg)), w0 = LOG.length;
      await pg.fill('#pNew', X); await pg.click('#pAdd'); await waitFor(() => has(pg, '#pDup, #pBack'), 6000);
      await sleep(600); ok('S10 何も足さない・席も替えない（名簿の数・押した人・member_add 0）', (await pg.locator('#pBase [data-pick]').count()) === n0 && JSON.stringify(await pressed(pg)) === p0 && LOG.slice(w0).every((w) => w.fn !== 'mj_write' || w.ops.every((o) => o.op !== 'member_add')), [n0, p0]);
      ok('S10 今いる同じ名が居れば入力の下に「〇〇はもう名簿にあります」の赤1行だけ（戻すの箱でない・同じ人の箱も無い）', (await txt(pg, '#pCand')) === X + 'はもう名簿にあります' && !(await has(pg, '#pBack')) && !(await has(pg, '#pCand button')), await txt(pg, '#pCand'));
    }
    if (want('S11')) { // S11 対局前の得点の［＋名前］→ 箱 → 同じ人 → 戻って欄に出る
      const { pg } = await room('s11', 'S11');
      await pg.click('#rMochiTg'); await pg.click('#rMochiAdd'); await pg.fill('#rMochiNm', X); await pg.click('#rMochiNmGo');
      ok('S11 ［＋名前］で消した人の名＝同じ人か訊く', await waitFor(() => has(pg, '#mBack'), 6000) && /D四郎さんは前に名簿から消した人です。同じ人ですか？/.test(await txt(pg, '#rMochiBack')), await txt(pg, '#rMochi'));
      await pg.click('#mBack');
      ok('S11 戻すと欄に D四郎 が出る・直送1回・member_add なし', (await waitFor(() => has(pg, '[data-mo="m5"]'), 8000)) && writes('S11').length === 1 && writes('S11')[0].ops[0].op === 'member_active' && sameKeyRows('s11').length === 1, writes('S11').map((w) => w.ops));
      await pg.click('#rMochiAdd'); await pg.fill('#rMochiNm', '田中'); await pg.click('#rMochiNmGo'); await sleep(300);
      ok('S11 消した人でない名前は今のまま（箱なし）', !(await has(pg, '#mBack')));
    }
  } catch (e) { fail++; bad.push('例外 ' + String((e && e.stack) || e).slice(0, 300)); }
  for (const c of ctxs) await c.close().catch(() => {});
  return { pass, fail, bad };
}
const G = 'js/gamen-room.mjs';
const MUT = [
  { file: G, from: 'const gone = same ? null : sameKey(st, key, null);', to: 'const gone = null;', name: '選ぶ頁：消した人の名を見ない（S1）', only: 'S1' },
  { file: G, from: '    if (H.busy || dead) return false;', to: '    if (dead) return false;', name: '押し中の2度押しを止めない（S3）', only: 'S3' },
  { file: G, from: "    if (offline()) return say('電波がつながってから戻せます。');", to: '', name: '電波なしの門が無い（S4）', only: 'S4' },
  { file: G, from: '      if (!ok) return;\n      backH.key = null;', to: '      backH.key = null;', name: '倉庫が弾いても席に入れる（S7）', only: 'S7' },
  { file: G, from: '    if (!H.p || H.p.k !== k) H.p = { k, op_id: uuid() };', to: '    H.p = { k, op_id: uuid() };', name: '押し直しで op_id を作り直す（S8）', only: 'S8' },
  { file: G, from: "      if (gone) { mochiForm.back = gone.member_id;", to: "      if (false) { mochiForm.back = gone.member_id;", name: '対局前の得点：消した人の名を見ない（S11）', only: 'S11' },
  { file: G, from: "    } else if (same) { //", to: "    } else if (false) { //", name: 'DUPNAME 名簿にいる名前の［登録］に赤1行を出さない（S10）', only: 'S10' },
];

(async () => {
  LIB = await import(pathToFileURL(path.join(ROOT, 'lib/room-state.mjs')).href);
  RL = await import(pathToFileURL(path.join(ROOT, 'lib/rules.mjs')).href);
  RULES = RL.rulesOk({ ...RL.defaultRules(4), rate: 100 }).rules;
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
