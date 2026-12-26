// MEIBO-merge（memory/mahjong_tataki_2026-11-20/meibo_merge_sadame_v1.md v2.3 §4・§5）戦績の名前まとめの画面＝senseki.html＋js/gamen-senseki.mjs。
// node gamen_mm-e2e.cjs <作業木> [--self] [--chromium] [--dry]（既定 WebKit・--dry＝画面を開かず壊しの字が配る中身に1つずつ在るかだけ）・ONLY=M1,M2・MUTONLY=<壊しの名の一部>
// 台は gamen_c23-e2e.cjs と同じ（本物の senseki.html に、ログインと sb()／rpc() だけ差し替えた gamen-core を噛ませる）。偽の倉庫は my_stats v:2（lib の room-state で作った部屋）と
//   mj_my_names／mj_name_group（定め §2 の rev・stale・key_unknown・group_gone・merge／rename／split を人ごとに持つ）。2台＝同じ人の2つの端末（倉庫の組を分け合う）。
// 期待値は手で数えた（R4＝持ち点・返し 25000・ウマ0）：
//   r1 金曜会 11-20：つかさ +1,500・A +500・B −500・C −1,500／r2 土曜会 11-25：A +1,500・森川 +1,000・B −1,000・D −1,500
//   ＝一覧 6行（A +2,000・つかさ +1,500・森川 +1,000・B −1,500・C −1,500・D −1,500）→ 一覧の［名前を統一］で つかさ＋森川をまとめる＝5行・つかさ +2,500 n2（「n つの名前」は出さない）
//   r3 日曜会 11-28（同じ卓につかさと森川）＝まとめの止め（11/28 日曜会・卓1）・まとめた後に出た卓は元の名前の行に数える
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const { pathToFileURL } = require('url');
const ROOT = path.resolve(process.argv[2] || '.');
const SELF = process.argv.includes('--self');
const DRY = process.argv.includes('--dry');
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
export async function rpcRaw(fn, args) { return await sb().rpc(fn, args); }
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
const clone = (x) => JSON.parse(JSON.stringify(x));
const canon = (v) => JSON.stringify(v ?? null);
const sleep = (ms) => new Promise((s) => setTimeout(s, ms));
const BAND_WORDS = ['入っていない', '部屋を出た後に', '間違いなら', '数には入っています', '目安'];
let mutate = null;
const LOG = [];
const DEV = {};   // dev → { user, pages, forceS: {n: 返し}, forceN: {n: 返し} }
const DB = {};    // user → { rev, groups, forceW: {n: 'lost' | 返し}, nW }
let NK = null, PAGES = null;

/* ── 部屋（lib の room-state で作る＝本物の st） ── */
async function buildPages() {
  const RS = await import(pathToFileURL(path.join(ROOT, 'lib/room-state.mjs')).href);
  const RL = await import(pathToFileURL(path.join(ROOT, 'lib/rules.mjs')).href);
  NK = (await import(pathToFileURL(path.join(ROOT, 'lib/name-key.mjs')).href)).nameKey;
  const R4 = { ...RL.defaultRules(4), start_pts: 25000, return_pts: 25000, uma: [0, 0, 0, 0], rate: 100, chip_pt10: 20, tobi: false };
  const apply = (st, ops) => { const r = RS.applyOps(st, ops); if (!r.ok) throw new Error('当たらない ' + JSON.stringify(r.res)); return r.state; };
  const room = (names, sess, date, seats, cells) => {
    let st = RS.emptyState(); st.rules = R4;
    st = apply(st, [...Object.entries(names).map(([id, name]) => ({ op: 'member_add', member_id: id, name })),
      { op: 'session_add', session_id: sess, date, rate: 100 }, { op: 'table_add', table_id: sess + 't', session_id: sess, label: '卓1' }]);
    st = apply(st, [{ op: 'hanchan_start', hanchan_id: sess + 'h', table_id: sess + 't', seats, cells }]);
    const { settles, ...rest } = st; void settles; return rest;
  };
  const r1 = room({ t1: 'つかさ', a1: 'A', b1: 'B', c1: 'C' }, 's1', '2026-11-20', ['t1', 'a1', 'b1', 'c1'], [40000, 30000, 20000, 10000]);
  const r2 = room({ y2: '森川', a2: 'A', b2: 'B', d2: 'D' }, 's2', '2026-11-25', ['a2', 'y2', 'b2', 'd2'], [40000, 35000, 15000, 10000]);
  const r3 = room({ t3: 'つかさ', y3: '森川', e3: 'E', f3: 'F' }, 's3', '2026-11-28', ['t3', 'y3', 'e3', 'f3'], [40000, 30000, 20000, 10000]);
  const row = (st, id, name) => ({ room_id: id, kind: 'shared', name, side: 'in', st });
  const pg = (rows) => ({ ok: true, v: 2, rows, more: false, next_after: null, at: '2026-12-04T00:00:00Z' });
  PAGES = { base: pg([row(r1, 'r1', '金曜会'), row(r2, 'r2', '土曜会')]), three: pg([row(r1, 'r1', '金曜会'), row(r2, 'r2', '土曜会'), row(r3, 'r3', '日曜会')]) };
}

/* ── 偽の倉庫：mj_name_group（定め §2）＝rev が違えば stale・範囲＝頁の members の key・merge／rename／split ── */
const db = (u) => (DB[u] = DB[u] || { rev: 0, groups: [], forceW: {}, nW: 0, forceN: {}, nN: 0 });
const rangeOf = (dev) => new Set(DEV[dev].pages.rows.flatMap((r) => r.st.members.map((m) => m.name_key)));
const trim = (s) => (typeof s === 'string' ? s.replace(/^[ \t\n\r　]+|[ \t\n\r　]+$/g, '') : null);
function applyOp(D, rng, op) {
  const nm = trim(op.shown_name);
  if (op.op !== 'split' && (!nm || [...nm].length > 20)) return { ok: false, err: 'bad', at: 'shown_name' };
  if (op.op === 'merge') {
    const ks = [...new Set(op.keys || [])];
    if (ks.length < 2) return { ok: false, err: 'bad', at: 'keys' };
    const u = ks.find((k) => !rng.has(k)); if (u) return { ok: false, err: 'key_unknown', key: u };
    const gid = crypto.randomUUID();
    const old = D.groups.filter((g) => g.keys.some((k) => ks.includes(k)));
    const keys = [...new Set([...old.flatMap((g) => g.keys), ...ks])].sort();
    D.groups = D.groups.filter((g) => !old.includes(g)).concat([{ group_id: gid, shown_name: nm, keys }]);
    return { ok: true, group_id: gid };
  }
  if (op.op === 'rename') {
    let g;
    if (op.key) { if (!rng.has(op.key)) return { ok: false, err: 'key_unknown', key: op.key }; g = D.groups.find((x) => x.keys.includes(op.key)); if (!g) { g = { group_id: crypto.randomUUID(), shown_name: nm, keys: [op.key] }; D.groups.push(g); } }
    else { g = D.groups.find((x) => x.group_id === op.group_id); if (!g) return { ok: false, err: 'group_gone' }; }
    g.shown_name = nm; return { ok: true, group_id: g.group_id };
  }
  if (op.op === 'split') { const n = D.groups.length; D.groups = D.groups.filter((g) => g.group_id !== op.group_id); return n === D.groups.length ? { ok: false, err: 'group_gone' } : { ok: true, group_id: null }; }
  return { ok: false, err: 'bad', at: 'op' };
}
function nameGroup(dev, rev, op) {
  const D = db(DEV[dev].user);
  const n = ++D.nW, f = D.forceW[n];
  if (f && f !== 'lost') return f;
  if (rev !== D.rev) return { ok: false, err: 'stale', rev: D.rev };
  const r = applyOp(D, rangeOf(dev), op);
  if (!r.ok) return r;
  D.rev++;
  if (f === 'lost') return { ok: false, err: 'stale', rev: D.rev }; // 送り直し＝1回目は着いて書けた・返しが落ちて2回目が古い rev で着いた形
  return { ...r, rev: D.rev };
}
const myNames = (dev) => {
  const D = db(DEV[dev].user), rng = rangeOf(dev);
  const n = ++D.nN; if (D.forceN[n]) return D.forceN[n];
  return { ok: true, rev: D.rev, groups: clone(D.groups.map((g) => ({ ...g, keys: g.keys.filter((k) => rng.has(k)) })).filter((g) => g.keys.length)) };
};

const srv = http.createServer(async (q, r) => {
  let u = decodeURIComponent(q.url.split('?')[0]);
  if (u === '/__rpc') {
    let body = ''; try { for await (const ch of q) body += ch; } catch (_) { return; }
    const { fn, args, dev } = JSON.parse(body);
    const send = (o) => { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify({ data: o, error: null, status: 200 })); };
    const e = { dev, fn, args: clone(args || {}) }; LOG.push(e);
    if (fn === 'mj_account') { e.res = args.p_what === 'my_stats' && args.p_args && args.p_args.v === 2 ? clone(DEV[dev].pages) : { ok: false, err: 'bad' }; send(e.res); return; }
    if (fn === 'mj_my_names') { e.res = myNames(dev); send(e.res); return; }
    if (fn === 'mj_name_group') { e.res = nameGroup(dev, args.p_rev, args.p_op); if (e.res.__status) { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify({ data: null, error: { message: 'jwt' }, status: e.res.__status })); return; } send(e.res); return; }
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
  if (mutate) for (const [mf, from, to] of muts(mutate)) {
    if (!f.replace(/\\/g, '/').endsWith(mf)) continue;
    if (!b.includes(from)) { console.log('✗ 壊しの字が無い ' + from); process.exit(2); }
    b = b.replace(from, to);
  }
  r.writeHead(200, { 'content-type': MT[ext] || 'text/plain' }); r.end(b);
});
const muts = (m) => [[m.file, m.from, m.to], ...(m.also || []).map(([from, to, file]) => [file || m.file, from, to])];

async function run(br, port) {
  let pass = 0, fail = 0; const bad = [];
  const ok = (name, c, info) => { if (c) pass++; else { fail++; bad.push(name + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 300) : '')); } };
  LOG.length = 0; for (const k of Object.keys(DEV)) delete DEV[k]; for (const k of Object.keys(DB)) delete DB[k];
  const ctxs = [];
  const open = async (dev, pages, user) => {
    DEV[dev] = { user: user || dev, pages: clone(pages) };
    const ctx = await br.newContext({ viewport: { width: 390, height: 844 } }); ctxs.push(ctx);
    await ctx.addInitScript(([d, uu]) => { window.__dev = d; window.__uid = 'u-' + uu; }, [dev, user || dev]);
    const pg = await ctx.newPage(); pg.setDefaultTimeout(SELF ? 6000 : 15000);
    pg.__ctx = ctx;
    if (process.env.DBG) pg.on('console', (m) => console.log('C', dev, m.text().slice(0, 200)));
    pg.on('pageerror', (e) => bad.push('頁の例外 ' + dev + ': ' + String(e.message || e).slice(0, 200)));
    await pg.goto(`http://127.0.0.1:${port}/senseki.html`);
    await pg.waitForFunction(() => { const v = document.getElementById('vStats'); return (v && !v.hidden && !document.getElementById('sLoading')) || window.__login; });
    return pg;
  };
  const txt = (pg, s) => pg.evaluate((x) => { const e = document.querySelector(x); return e ? e.textContent.replace(/\s+/g, ' ').trim() : null; }, s);
  const has = async (pg, s) => !!(await pg.$(s));
  /* 順位表の行＝「名前|合計|半荘」（v2.3：「n つの名前」は出さない） */
  const rows = (pg) => pg.evaluate(() => [...document.querySelectorAll('#sRank tbody tr')].map((tr) => { const n = tr.children[1]; return n.firstChild.textContent.trim() + '|' + tr.children[2].textContent + '|' + tr.children[4].textContent; }));
  const keyOf = (pg, name) => pg.evaluate((nm) => { const tr = [...document.querySelectorAll('#sRank tbody tr')].find((x) => x.children[1].firstChild.textContent.trim() === nm); return tr ? tr.dataset.person : null; }, name);
  const toPerson = async (pg, name) => { const k = await keyOf(pg, name); await pg.click('#sRank tr[data-person="' + k + '"]'); await pg.waitForSelector('.s-grp'); };
  const title = (pg) => txt(pg, '.appbar h1');
  const big = (pg) => pg.evaluate(() => [...document.querySelectorAll('.s-grp .s-big b')].map((b) => b.textContent));
  const writes = (dev) => LOG.filter((x) => x.dev === dev && x.fn === 'mj_name_group');
  const reads = (dev, fn) => LOG.filter((x) => x.dev === dev && x.fn === fn).length;
  /* 窓の名前に印を付ける（描き直しの後に印が付いているまで待つ） */
  const pick = async (pg, name) => {
    await pg.click('#sMg label.s-ck:has(input[data-mgk]):has-text("' + name + '")');
    await pg.waitForFunction((nm) => [...document.querySelectorAll('#sMg label.s-ck')].some((l) => l.textContent.trim() === nm && l.querySelector('input[data-mgk]')?.checked), name);
  };
  const backList = async (pg) => { await pg.click('.appbar .back'); await pg.waitForSelector('#sRank'); };
  const noBand = async (pg, name) => { const t = (await txt(pg, '#vStats')) || ''; ok(name + ' 警告・説明の字なし', !BAND_WORDS.some((w) => t.includes(w)), t.slice(0, 200)); };
  const until = async (f, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await f()) return true; await sleep(100); } return false; };
  const only = (k) => !process.env.ONLY || process.env.ONLY.split(',').includes(k);
  const step = async (k, fn) => { if (!only(k)) return; try { await fn(); } catch (e) { ok(k + ' 例外', false, String(e.message || e).slice(0, 300)); } };
  const BASE6 = ['A|+2,000|2', 'つかさ|+1,500|1', '森川|+1,000|1', 'B|−1,500|2', 'C|−1,500|1', 'D|−1,500|1'];
  const sortedKeys = (op) => op && Array.isArray(op.keys) ? { ...op, keys: op.keys.slice().sort() } : op;
  /* まとめる（v2.3：一覧の［名前を統一］から）＝a と b に印・出す名前は既定（初めに選んだ名）か own（自分で打つ） */
  const merge = async (pg, a, b, own) => {
    await pg.click('#sMgOpen'); await pg.waitForSelector('#sMg');
    await pick(pg, a); await pick(pg, b);
    if (own !== undefined) await pg.fill('#sMgIn', own);
    await pg.click('#sMgGo');
  };
  const merged = async (pg) => { await pg.waitForFunction(() => !document.getElementById('sMg') && document.getElementById('sRank')); };

  try {
    // M1 一覧の［名前を統一］→窓で2つ選ぶ→［まとめる］＝一覧のまま1行になる・倉庫へは merge 1回・「n つの名前」は出さない
    await step('M1', async () => {
      const pg = await open('M1', PAGES.base);
      ok('M1 初め＝6行（A・つかさ・森川・B・C・D）', canon(await rows(pg)) === canon(BASE6), await rows(pg));
      ok('M1 全レートの表の題の右に［名前を統一］', (await txt(pg, '.s-rank .s-ttl #sMgOpen')) === '名前を変更・統一' && (await pg.evaluate(() => document.getElementById('sMgOpen').closest('.s-rank').querySelector('#sRank') !== null)), await txt(pg, '.s-rank .s-ttl'));
      await toPerson(pg, 'つかさ');
      const acts = await pg.evaluate(() => [...document.querySelectorAll('#sAct button')].map((b) => b.textContent));
      ok('M1 人の頁＝［名前を変える］だけ（［同じ人をまとめる］は無い・まとめていない名に［元の名前に分ける］は無い）', canon(acts) === canon(['名前を変える']) && !(await has(pg, '#sMgOpen')), acts);
      await backList(pg);
      await pg.click('#sMgOpen'); await pg.waitForSelector('#sMg');
      const cands = await pg.evaluate(() => [...document.querySelectorAll('#sMg [data-mgk]')].map((c) => c.closest('label').textContent.trim()));
      ok('M1 候補＝一覧の6つの名前・［まとめる］は選ぶまで押せない', canon(cands.sort()) === canon(['A', 'B', 'C', 'D', 'つかさ', '森川'].sort()) && (await pg.$eval('#sMgGo', (b) => b.disabled)), cands);
      ok('M1 窓の名前の行は高さ44（.s-ck の CSS が効いている＝注の閉じ忘れで消えない）', await pg.evaluate(() => [...document.querySelectorAll('#sMg label.s-ck')].every((l) => l.getBoundingClientRect().height >= 44)));
      await pick(pg, 'つかさ');
      ok('M1 1つだけ選ぶ＝［まとめる］は押せない・出す名前はまだ出ない', (await pg.$eval('#sMgGo', (b) => b.disabled)) && !(await has(pg, '#sMgNms')));
      await pick(pg, '森川');
      const nms = await pg.evaluate(() => [...document.querySelectorAll('input[name="sMgNm"]')].map((r) => r.value + (r.checked ? '*' : '')));
      ok('M1 2つ選ぶ＝出す名前の候補＝選んだ名前の字（初めに選んだ つかさ が選ばれている）・自分で打つ欄・［まとめる］が押せる', canon(nms) === canon(['つかさ*', '森川']) && (await has(pg, '#sMgIn')) && !(await pg.$eval('#sMgGo', (b) => b.disabled)), nms);
      await pg.click('#sMgGo');
      await merged(pg);
      const w = writes('M1');
      ok('M1 倉庫へ merge 1回（keys＝つかさ・森川・名＝つかさ・rev 0）', w.length === 1 && canon({ ...w[0].args, p_op: sortedKeys(w[0].args.p_op) }) === canon({ p_rev: 0, p_op: { op: 'merge', keys: [NK('つかさ'), NK('森川')].sort(), shown_name: 'つかさ' } }), w.map((x) => x.args));
      ok('M1 まとめた後も一覧のまま（題＝戦績・人の頁へ行かない）', (await title(pg)) === '戦績' && !(await has(pg, '.s-grp')), await title(pg));
      ok('M1 一覧が1行になる＝5行（つかさ +2,500 n2）', canon(await rows(pg)) === canon(['つかさ|+2,500|2', 'A|+2,000|2', 'B|−1,500|2', 'C|−1,500|1', 'D|−1,500|1']), await rows(pg));
      ok('M1「n つの名前」はどこにも出ない', !((await txt(pg, '#vStats')) || '').includes('つの名前') && !(await has(pg, '.s-nn')));
      await toPerson(pg, 'つかさ');
      ok('M1 まとめた人の頁＝つかさ・+2,500・半荘 2・［元の名前に分ける］が出る', (await title(pg)) === 'つかさ' && canon((await big(pg)).slice(0, 3)) === canon(['+2,500', '1.50', '2']) && (await has(pg, '#sSpOpen')), [await title(pg), await big(pg)]);
      ok('M1 人の頁にも「n つの名前」は出ない', !((await txt(pg, '#vStats')) || '').includes('つの名前'));
      await backList(pg);
      await toPerson(pg, 'A');
      await pg.click('details[data-acc="vs"] summary');
      const vs = await pg.evaluate(() => [...document.querySelectorAll('.s-vs tr')].slice(1).map((tr) => tr.children[0].textContent + ':' + tr.children[1].textContent).sort());
      ok('M1 相手ごとも組の写し＝A の相手のつかさ（r1）と森川（r2）が「つかさ」1行 2（組に入れていない B も VSKEY で同じ鍵＝部屋をまたいで1行 2）', canon(vs) === canon(['B:2', 'C:1', 'D:1', 'つかさ:2']), vs);
      await noBand(pg, 'M1');
    });
    // M2 名前を変える（組）→ 題と一覧が変わる・1名の組（名前を変えただけ）に［元の名前に分ける］は出ない
    await step('M2', async () => {
      const pg = await open('M2', PAGES.base);
      await merge(pg, 'つかさ', '森川'); await merged(pg);
      await toPerson(pg, 'つかさ');
      await pg.waitForSelector('#sSpOpen');
      await pg.click('#sRnOpen'); await pg.waitForSelector('#sRnIn');
      ok('M2 名前の欄は今の名前（つかさ）', (await pg.$eval('#sRnIn', (i) => i.value)) === 'つかさ');
      await pg.fill('#sRnIn', ' 司 ');
      await pg.click('#sRnGo');
      await pg.waitForFunction(() => !document.getElementById('sRn'));
      const w = writes('M2');
      ok('M2 倉庫へ rename（group_id・rev 1）・題＝司', w.length === 2 && w[1].args.p_rev === 1 && w[1].args.p_op.op === 'rename' && w[1].args.p_op.group_id === DB.M2.groups[0]?.group_id && w[1].args.p_op.shown_name === '司' && (await title(pg)) === '司', [w.map((x) => x.args), await title(pg)]);
      await backList(pg);
      ok('M2 一覧の行も 司', (await rows(pg))[0] === '司|+2,500|2', await rows(pg));
      await toPerson(pg, 'B');
      await pg.click('#sRnOpen'); await pg.fill('#sRnIn', 'ビー'); await pg.click('#sRnGo');
      await pg.waitForFunction(() => document.querySelector('.appbar h1').textContent === 'ビー');
      ok('M2 組の無い名の名前を変える＝key で送る・1名の組＝［元の名前に分ける］は出ない', canon(writes('M2')[2]?.args.p_op) === canon({ op: 'rename', key: NK('B'), shown_name: 'ビー' }) && !(await has(pg, '#sSpOpen')), writes('M2').map((x) => x.args));
      await backList(pg);
      ok('M2 名前を変えた1名の組の行＝ビー', (await rows(pg)).includes('ビー|−1,500|2'), await rows(pg));
    });
    // M3 分ける→2行に戻る（確かめの字→［分ける］→一覧へ戻る）
    await step('M3', async () => {
      const pg = await open('M3', PAGES.base);
      await merge(pg, 'つかさ', '森川'); await merged(pg);
      await toPerson(pg, 'つかさ');
      await pg.waitForSelector('#sSpOpen');
      await pg.click('#sSpOpen'); await pg.waitForSelector('#sSp');
      ok('M3 確かめの字＝元の名前に分けますか・［やめる］［分ける］', (await txt(pg, '#sSp .s-q')) === '元の名前に分けますか' && (await has(pg, '#sSpGo')) && (await has(pg, '#sSp #sPnlNo')));
      await pg.click('#sSp #sPnlNo');
      ok('M3 ［やめる］＝何も送らない・窓が閉じる', writes('M3').length === 1 && !(await has(pg, '#sSp')));
      await pg.click('#sSpOpen'); await pg.click('#sSpGo');
      await pg.waitForSelector('#sRank');
      ok('M3 分けたら一覧へ戻る・2行に戻る（6行）', !(await has(pg, '.s-grp')) && canon(await rows(pg)) === canon(BASE6) && (await title(pg)) === '戦績', await rows(pg));
      ok('M3 倉庫へ split（group_id・rev 1）', canon(writes('M3')[1]?.args.p_op) === canon({ op: 'split', group_id: writes('M3')[0].res.group_id }) && writes('M3')[1].args.p_rev === 1, writes('M3').map((x) => x.args));
    });
    // M4 同じ卓に2人とも座っている＝止める（日と卓を出す）・倉庫へは送らない／まとめた後に出た同じ卓は元の名前の行
    await step('M4', async () => {
      const pg = await open('M4', PAGES.three);
      await merge(pg, 'つかさ', '森川');
      await pg.waitForSelector('#sMgBlock');
      ok('M4 止めの字＝同じ卓に2人とも座っているのでまとめられません・11/28 日曜会・卓1', (await txt(pg, '#sMgBlock')) === '同じ卓に2人とも座っているのでまとめられません11/28 日曜会・卓1' && writes('M4').length === 0, await txt(pg, '#sMgBlock'));
      DB.M4b = { rev: 3, groups: [{ group_id: '11111111-1111-4111-8111-111111111111', shown_name: '司', keys: [NK('つかさ'), NK('森川')].sort() }], forceW: {}, nW: 0, forceN: {}, nN: 0 };
      const p2 = await open('M4b', PAGES.three);
      const rs = await rows(p2);
      ok('M4 まとめた後に出た同じ卓（r3）は元の名前の行＝司 +2,500 n2・つかさ +1,500 n1・森川 +500 n1', rs.includes('司|+2,500|2') && rs.includes('つかさ|+1,500|1') && rs.includes('森川|+500|1'), rs);
    });
    // M5 2度押し・送り直し（1回目は着いて書けた・返しが落ち2回目が古い rev で stale）＝読み直して押した結果と同じ＝何も出さない
    await step('M5', async () => {
      const pg = await open('M5', PAGES.base);
      db('M5').forceW[1] = 'lost';
      await merge(pg, 'つかさ', '森川');
      await merged(pg);
      ok('M5 stale でも押した結果と同じ＝「別の端末で変わりました」を出さない・一覧のまま', !(await has(pg, '#sMsg')) && (await title(pg)) === '戦績', await txt(pg, '#vStats'));
      ok('M5 書きは1回・組を読み直した', writes('M5').length === 1 && reads('M5', 'mj_my_names') >= 2);
      ok('M5 一覧は5行（まとめが1つ）', (await rows(pg)).length === 5, await rows(pg));
    });
    // M6 2台で開いた時＝別の端末でまとめた後の古い rev の書きは stale＝読み直して「別の端末で変わりました」
    await step('M6', async () => {
      const a = await open('M6a', PAGES.base, 'M6');
      const b = await open('M6b', PAGES.base, 'M6');
      await merge(a, 'つかさ', '森川'); await merged(a);
      await toPerson(b, 'C');
      await b.click('#sRnOpen'); await b.fill('#sRnIn', 'シー'); await b.click('#sRnGo');
      await b.waitForSelector('#sMsg');
      ok('M6 古い端末の書き＝stale→読み直し→別の端末で変わりました・名前は変わらない', (await txt(b, '#sMsg')) === '別の端末で変わりました' && writes('M6b')[0]?.res?.err === 'stale' && (await title(b)) === 'C', [await txt(b, '#sMsg'), writes('M6b').map((x) => x.res)]);
      await backList(b);
      ok('M6 戻ると読み直した組で一覧（つかさ +2,500 n2）・帯は消える', (await rows(b))[0] === 'つかさ|+2,500|2' && !(await has(b, '#sMsg')), await rows(b));
    });
    // M7 group_gone（別の端末でまとめ直した）＝別の端末で変わりました＋読み直し
    await step('M7', async () => {
      const pg = await open('M7', PAGES.base);
      await merge(pg, 'つかさ', '森川'); await merged(pg);
      await toPerson(pg, 'つかさ');
      await pg.waitForSelector('#sSpOpen');
      db('M7').forceW[2] = { ok: false, err: 'group_gone' };
      const n0 = reads('M7', 'mj_my_names');
      await pg.click('#sSpOpen'); await pg.click('#sSpGo');
      await pg.waitForSelector('#sMsg');
      ok('M7 group_gone＝別の端末で変わりました・組を読み直す', (await txt(pg, '#sMsg')) === '別の端末で変わりました' && reads('M7', 'mj_my_names') === n0 + 1);
    });
    // M8 失敗：回数の止め＝戦績を全部読めていません＋［もう一度］／組が読めない＝一覧も出さない／電波が切れる／mj_session＝ログインの窓／key_unknown＝全部読み直す
    await step('M8', async () => {
      const pg = await open('M8', PAGES.base);
      db('M8').forceW[1] = { ok: false, err: 'busy', what: 'write:u1m' };
      await merge(pg, 'つかさ', '森川');
      await pg.waitForSelector('#sFail');
      ok('M8 回数の止め＝戦績を全部読めていません＋［もう一度］', (await txt(pg, '#sFail b')) === '戦績を全部読めていません' && (await has(pg, '#sRetry')));
      await pg.click('#sRetry'); await pg.waitForSelector('#sRank');
      ok('M8 ［もう一度］＝読み直して押す前の一覧（まとめは入っていない＝6行・窓は閉じている）', canon(await rows(pg)) === canon(BASE6) && !(await has(pg, '#sMg')) && (await title(pg)) === '戦績', await rows(pg));
      DB.M8n = { rev: 0, groups: [], forceW: {}, nW: 0, forceN: { 1: { ok: false, err: 'busy', what: 'read' } }, nN: 0 };
      const p2 = await open('M8n', PAGES.base);
      ok('M8 組が読めない＝一覧を出さない（戦績を全部読めていません）', (await has(p2, '#sFail')) && !(await has(p2, '#sRank')), await txt(p2, '#vStats'));
      const p3 = await open('M8o', PAGES.base);
      await p3.click('#sMgOpen'); await pick(p3, 'つかさ'); await pick(p3, '森川');
      await p3.__ctx.setOffline(true);
      await p3.click('#sMgGo'); await p3.waitForSelector('#sFail');
      ok('M8 電波が切れる＝戦績を全部読めていません・倉庫へは届かない', writes('M8o').length === 0 && (await txt(p3, '#sFail b')) === '戦績を全部読めていません');
      await p3.__ctx.setOffline(false);
      await p3.click('#sRetry'); await p3.waitForSelector('#sRank');
      ok('M8 電波が戻って［もう一度］＝一覧は6行のまま', (await rows(p3)).length === 6);
      const p4 = await open('M8s', PAGES.base);
      db('M8s').forceW[1] = { __status: 401 };
      await merge(p4, 'つかさ', '森川');
      ok('M8 mj_session＝ログインの窓', await until(() => p4.evaluate(() => (window.__login || 0) >= 1)));
      const p5 = await open('M8k', PAGES.base);
      db('M8k').forceW[1] = { ok: false, err: 'key_unknown', key: NK('森川') };
      const s0 = reads('M8k', 'mj_account');
      await merge(p5, 'つかさ', '森川');
      ok('M8 key_unknown＝戦績も組も全部読み直して一覧', await until(async () => reads('M8k', 'mj_account') === s0 + 1 && (await has(p5, '#sRank')) && !(await has(p5, '#sFail'))), [reads('M8k', 'mj_account'), s0]);
    });
    // M9 いらない操作：まとめる途中で行を押して戻る・［やめる］・空の名前・21字・2度押し（押せない）
    await step('M9', async () => {
      const pg = await open('M9', PAGES.base);
      await pg.click('#sMgOpen'); await pick(pg, 'つかさ'); await pick(pg, '森川');
      await toPerson(pg, 'A');
      await pg.goBack(); await pg.waitForSelector('#sRank');
      ok('M9 まとめる途中で行を押して戻る＝一覧・窓は閉じている・何も送らない', writes('M9').length === 0 && canon(await rows(pg)) === canon(BASE6) && !(await has(pg, '#sMg')));
      await pg.click('#sMgOpen'); await pick(pg, 'つかさ');
      await pg.click('#sPnlNo');
      ok('M9 ［やめる］＝窓が閉じる・何も送らない', !(await has(pg, '#sMg')) && writes('M9').length === 0);
      await pg.click('#sMgOpen'); await pick(pg, 'つかさ');
      await pg.click('#sLg'); await pg.waitForFunction(() => document.getElementById('sLg').getAttribute('aria-pressed') === 'true');
      await pg.click('#sLg'); await pg.waitForSelector('#sRank');
      ok('M9 ［リーグ］へ移って戻る＝窓は閉じている', !(await has(pg, '#sMg')));
      await pg.click('#sMgOpen');
      ok('M9 もう一度開く＝印は消えている', await pg.evaluate(() => [...document.querySelectorAll('#sMg input[data-mgk]')].every((c) => !c.checked)));
      await pick(pg, 'つかさ'); await pick(pg, '森川');
      await pg.fill('#sMgIn', 'あ'.repeat(21)); await pg.click('#sMgGo'); await pg.waitForSelector('#sPnlErr');
      ok('M9 21字＝名前は1〜20字です・送らない', (await txt(pg, '#sPnlErr')) === '名前は1〜20字です' && writes('M9').length === 0);
      await pg.click('#sPnlNo');
      await toPerson(pg, 'つかさ');
      await pg.click('#sRnOpen'); await pg.fill('#sRnIn', ' 　'); await pg.click('#sRnGo'); await pg.waitForSelector('#sPnlErr');
      ok('M9 空の名前＝名前は1〜20字です・送らない', (await txt(pg, '#sPnlErr')) === '名前は1〜20字です' && writes('M9').length === 0);
      await pg.click('#sPnlNo');
      await backList(pg);
      await pg.click('#sMgOpen'); await pick(pg, 'つかさ'); await pick(pg, '森川');
      await pg.evaluate(() => { const b = document.getElementById('sMgGo'); b.click(); b.click(); });
      await merged(pg);
      await sleep(300);
      ok('M9 2度押し＝倉庫へは1回', writes('M9').length === 1, writes('M9').length);
    });
    // M10 ボタンの高さ（14px の字→36・押す所44は ::after／16px の字→44）・欄の字は 16px
    await step('M10', async () => {
      const pg = await open('M10', PAGES.base);
      const meas = (ids) => pg.evaluate((xs) => xs.map((id) => { const e = document.getElementById(id); const s = getComputedStyle(e), a = getComputedStyle(e, '::after'); return id + ':' + Math.round(e.getBoundingClientRect().height) + ':' + s.fontSize + ':' + (a.content !== 'none' ? Math.round(e.getBoundingClientRect().height - parseFloat(a.top) - parseFloat(a.bottom)) : '-'); }), ids);
      const m0 = await meas(['sMgOpen']);
      await merge(pg, 'つかさ', '森川'); await merged(pg);
      await toPerson(pg, 'つかさ');
      await pg.waitForSelector('#sSpOpen');
      await pg.click('#sRnOpen'); await pg.waitForSelector('#sRnIn');
      const m = [...m0, ...(await meas(['sRnOpen', 'sSpOpen', 'sRnGo', 'sPnlNo', 'sRnIn']))];
      ok('M10 一覧の［名前を統一］と人の頁の2つ＝14px・高さ36・押す所44／窓の［変える］［やめる］と欄＝16px・44', canon(m) === canon(['sMgOpen:36:14px:44', 'sRnOpen:36:14px:44', 'sSpOpen:36:14px:44', 'sRnGo:44:16px:-', 'sPnlNo:44:16px:-', 'sRnIn:44:16px:-']), m);
    });
  } finally { for (const c of ctxs) await c.close(); }
  return { pass, fail, bad };
}

const GS = 'js/gamen-senseki.mjs', LS = 'lib/my-stats.mjs', LG = 'lib/name-group.mjs';
const MUT = [
  { file: GS, from: 'const mgOn = mg && mgCands().length >= 2;', to: 'const mgOn = false;', name: '［名前を統一］を出さない', only: 'M1' },
  { file: GS, from: "go + '</p>' + (mgOn ? mgHtml() : '')", to: "go + '</p>' + (mgOn ? mgHtml() + '<small class=\"s-nn\">2つの名前</small>' : '')", name: '「n つの名前」を出す', only: 'M1' },
  { file: GS, from: '  if (pk.length >= 2) {', to: '  if (pk.length >= 1) {', name: '1つ選んだだけで出す名前を出す', only: 'M1' },
  { file: GS, from: "(pk.length >= 2 ? '' : ' disabled')", to: "(pk.length >= 1 ? '' : ' disabled')", name: '1つで［まとめる］を押せる', only: 'M1' },
  { file: GS, from: 'if (!ns.includes(pnl.nm)) pnl.nm = ns[0] ?? null;', to: '', name: '出す名前を初めから選ばない', only: 'M1' },
  { file: GS, from: '}, () => draw({})); // v2.3：まとめた後は一覧のまま', to: '}, goGroupOf(cs[0].keys[0]));', name: 'まとめた後に人の頁へ行く', only: 'M1,M5' },
  { file: GS, from: "lgView = !lgView; lgPick = undefined; pnl = null; draw({});", to: "lgView = !lgView; lgPick = undefined; draw({});", name: 'リーグへ移って戻っても窓を閉じない', only: 'M9' },
  { file: GS, from: 'const canSplit = !!x.group_id && x.keys.length >= 2;', to: 'const canSplit = true;', name: '［元の名前に分ける］をまとめていない名にも出す', only: 'M1,M2' },
  { file: GS, from: "await send({ op: 'split', group_id: x.group_id }, () => history.back());", to: "await send({ op: 'split', group_id: x.group_id }, () => draw({}));", name: '分けた後に一覧へ戻らない', only: 'M3' },
  { file: GS, from: 'if (b.blocks.length) { pnl.blocks = b.blocks;', to: 'if (false) { pnl.blocks = b.blocks;', name: '同じ卓の2人でも止めない', only: 'M4' },
  { file: LS, from: 'return g && cnt.get(g) === 1 ? g : null;', to: 'return g || null;', name: '同じ卓の異なる key でも組を使う（lib）', only: 'M4' },
  { file: GS, from: "if (res.err === 'stale' && sameAsPressed(names.groups, op)) { done(); return; }", to: '', name: '送り直しの stale でも「別の端末で変わりました」', only: 'M5' },
  { file: GS, from: 'msg = CHANGED; draw({}); return;', to: 'draw({}); return;', name: '別の端末の変更を知らせない', only: 'M6,M7' },
  { file: GS, from: "if (res && (res.err === 'stale' || res.err === 'group_gone')) {", to: "if (res && res.err === 'stale') {", name: 'group_gone を読み直さない', only: 'M7' },
  { file: GS, from: "if (!nm) { draw({ fail: true }); return; } // 組が読めなければ一覧も出さない", to: 'if (false) { return; } //', also: [['pages = got; names = nm;', 'pages = got; names = nm || { rev: 0, groups: [] };']], name: '組が読めなくても一覧を出す', only: 'M8' },
  { file: GS, from: "if (await reNames()) done(); return; }\n  if (res && res.err === 'mj_session') { pnl = null; draw({}); relogin(() => loadAll()); return; }", to: 'if (await reNames()) done(); return; }', name: '書きの mj_session でログインを出さない', only: 'M8' },
  { file: GS, from: "if (res && res.err === 'key_unknown') { pnl = null; loadAll(); return; }", to: '', name: 'key_unknown で読み直さない', only: 'M8' },
  { file: GS, from: "if (sending || !names) return;", to: 'if (!names) return;', also: [["for (const b of document.querySelectorAll('.s-pnl button')) { b.disabled = true; b.setAttribute('aria-busy', 'true'); }", '']], name: '送っている間の2度押しを止めない', only: 'M9' },
  { file: GS, from: "pnl = null; msg = ''; person = null; draw({});", to: "msg = ''; person = null; draw({});", also: [["openAcc.clear(); pnl = null; msg = '';", "openAcc.clear(); msg = '';"]], name: '戻っても窓を閉じない', only: 'M9' },
  { file: LG, from: 'return n >= 1 && n <= NAME_MAX ? t : null;', to: 'return n >= 1 ? t : null;', name: '21字を止めない（lib）', only: 'M9' },
  { file: LS, from: 'countTable(K, me, { ...x, mode, seqRef, vsMap });', to: 'countTable(K, me, { ...x, mode, seqRef });', name: '相手に組の写しを通さない（lib）', only: 'M1' },
  { file: GS, from: "keys: [...new Set(cs.flatMap((y) => y.keys))]", to: 'keys: [...cs[0].keys]', name: 'まとめに選んだ名前の key を送らない', only: 'M1' },
  { file: GS, from: "<button type=\"button\" class=\"btn-s\" id=\"sRnOpen\"", to: "<button type=\"button\" class=\"btn\" id=\"sRnOpen\"", name: '［名前を変える］を 16px・44 の釦にする（字に合わせない）', only: 'M10' },
  { file: 'css/gamen.css', from: '.s-in { min-height: 44px; margin-top: 4px; padding: 0 12px; font: inherit; font-size: 16px;', to: '.s-in { min-height: 44px; margin-top: 4px; padding: 0 12px; font: inherit; font-size: 15px;', name: '欄の字を 15px に', only: 'M10' },
];

// --dry：画面を開かず、壊しの字（from と also）が配る中身（改行は LF に揃えた物）にちょうど1つずつ在るかだけ数える
function dryCheck() {
  const cache = {}; let bad = 0, n = 0;
  for (const m of MUT) {
    for (const [file, x] of muts(m).map(([f, from]) => [f, from])) {
      if (!(file in cache)) cache[file] = fs.readFileSync(path.join(ROOT, file), 'utf8').replace(/\r\n/g, '\n');
      n++; const c = cache[file].split(x).length - 1;
      if (c !== 1) { bad++; console.log('✗ ' + file + ' に ' + c + ' 個（1つでない）: ' + m.name + '  ' + JSON.stringify(x).slice(0, 120)); }
    }
  }
  console.log('dry: 壊し ' + MUT.length + '・字 ' + n + '・1つでない ' + bad);
  return bad;
}

(async () => {
  if (DRY) process.exit(dryCheck() ? 1 : 0);
  const pw = require('playwright');
  await buildPages();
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
