// C2-3（c2_sadame v9.4 §3）戦績の画面＝senseki.html＋js/gamen-senseki.mjs。
// node gamen_c23-e2e.cjs <作業木> [--self] [--chromium]（既定 WebKit）・ONLY=T1,T2・MUTONLY=<壊しの名の一部>
// 台は（引退した）gamen_c20-e2e.cjs の写し（本物の senseki.html に、ログインと sb()／rpc() だけ差し替えた gamen-core を噛ませる）。
// ★v7.1 §3（12-02・jidou_link_sadame_v7.md）＝戦績は名前ごと★：読みは v:2。偽の倉庫は tests/fixtures/my-stats-live.json（khaw の本物の返し・v1）を
//   v2 の形に直して配る（V2＝v:2・unlinked なし・入っている部屋の行だけ・行の me／al なし）。after／at の鎖は倉庫と同じに確かめる。
// ★見せ方 v1（12-02・senseki_misekata_sadame_v1.md）＝本画面は絞りの1行＋順位表1枚・名前を押すと人の頁（見出しは閉じて出す）・絞りは下からの欄★
// 期待値は手で書いた数（lib の答えを写して比べない・数は 72681cb の名前ごとの段と同じ）：山田（もとの自分の名＝name_key 山田）＝4人 n6・pt 1800（+180.0）・枚込 1760・点 17600・順位 1位3 2位3／
//   順位表＝ra は5人（6半荘×4席＝24＝6+6+6+3+3・pt を足すと0・平均順位×半荘を足すと 6×(1+2+3+4)＝60）・合計の大きい順＝山田 +180.0・鈴木 +150.0・佐藤 −30.0・伊藤 −120.0・高橋 −180.0／C（rc）＝行なし＝まだ戦績はありません。
// 警告の帯・説明の字は出さない（司さん 11-27 v158「警告文いらん」）＝その字が無いことも数える。
// ★5s 戦績 v2（12-04・5s_senseki_v2_sadame.md）★＝上の1行＝［全期間 ▼］（左）…［リーグ］（右端）・★12-04 夜 司さん「絞り込みいらん」＝［絞り込み］・欄・#sFlText・チップ祝儀込／点の切り替え・場所の絞りは無い（合計は pt だけ）★・
//   組の札 #sPl は2組以上の時だけ・全レートの表＋レートごとの表（2つ以上）・名の下に数（祝儀/チップ/やきとり/飛び）・［リーグ］＝リーグ全体＋リーグごと・右上 #sLgPick。
//   数の手の数え（ra の st.extras）＝チップ 山田 −2・鈴木 +2・佐藤 +1+1＝+2・高橋 −1−1＝−2・伊藤 0（足すと0）／卓6（レート50の台）＝佐藤 +1・高橋 −1。
const http = require('http'), fs = require('fs'), path = require('path');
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

const FX0 = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/fixtures/my-stats-live.json'), 'utf8'));
const clone = (x) => JSON.parse(JSON.stringify(x));
/* v1 の頁 → v2 の頁（倉庫の my_stats v:2 の形＝v7.1 §2） */
const V2 = (d) => { const x = clone(d); x.v = 2; delete x.unlinked; x.rows = x.rows.filter((r) => r.side === 'in').map((r) => { delete r.me; delete r.al; return r; }); return x; };
const FX = { ra: V2(FX0.ra), rc: V2(FX0.rc), pages: FX0.pages.map((p) => ({ after: p.after, data: V2(p.data) })) };
const MEK = FX0.ra.rows[0].st.members.find((m) => m.member_id === FX0.ra.rows[0].me[0]).me === true ? 'm ' : null; // 自分の行の鍵＝ID-TSUNAGU §5 の ME_KEY（lib/my-stats.mjs personKey：me:true の名＝'m '・名の字ではない）
const ROWM = '#sRank tr[data-person="' + MEK + '"]';
// 順位表の行（手で数えた：卓ごとの点の順＝山田 順位の和9・鈴木 3・佐藤 15・伊藤 12・高橋 21＝60）
// RATEMONEY（12-11 司さん「ポイント×レートにせないかん」）：ra の卓は全部 1pt＝100＝合計は pt×100 の点（手で ×100）。RANK_PT0＝レート無しだけの時の pt（12-04 の形）
const RANK_PT0 = ['1|山田|+180.0|1.50|6', '2|鈴木|+150.0|1.00|3', '3|佐藤|−30.0|2.50|6', '4|伊藤|−120.0|4.00|3', '5|高橋|−180.0|3.50|6'];
const RANK_PT = ['1|山田|+18,000|1.50|6', '2|鈴木|+15,000|1.00|3', '3|佐藤|−3,000|2.50|6', '4|伊藤|−12,000|4.00|3', '5|高橋|−18,000|3.50|6'];
const RANK_AVG = ['1鈴木', '2山田', '3佐藤', '4高橋', '5伊藤'];
const sleep = (ms) => new Promise((s) => setTimeout(s, ms));
const canon = (v) => JSON.stringify(v ?? null);
let mutate = null;
let fixLib = null; // T17d：試験の場の写し（lib の点を null に）＝壊し（mutate）と重ねて使う
const LOG = [];
const CTL = {};   // dev → { pages: [data…], force: { [呼びの番]: 返し } }
const ctl = (dev) => (CTL[dev] = CTL[dev] || { pages: [], force: {} });

/* 偽の倉庫＝after と at の鎖を倉庫と同じに（at の無い after は bad・after が前の頁の next_after でない＝bad） */
function myStatsPage(c, a) {
  if (!a || a.v !== 2) return { ok: false, err: 'bad', what: 'v' };
  const P = c.pages;
  if (a.after == null) { if (a.at != null) return { ok: false, err: 'bad', what: 'at' }; return clone(P[0]); }
  if (a.at == null) return { ok: false, err: 'bad', what: 'after' };
  for (let i = 1; i < P.length; i++) if (canon(P[i - 1].next_after) === canon(a.after)) return canon(P[0].at) === canon(a.at) ? clone(P[i]) : { ok: false, err: 'bad', what: 'at' };
  return { ok: false, err: 'bad', what: 'after' };
}
const srv = http.createServer(async (q, r) => {
  let u = decodeURIComponent(q.url.split('?')[0]);
  if (u === '/__rpc') {
    let body = ''; try { for await (const ch of q) body += ch; } catch (_) { return; } // 画面が閉じて問いが切れた（aborted・ECONNRESET）＝答えずに捨てる（握らないと試験の箱ごと落ちる・33c4f7f の a25r で1回）
    const { fn, args, dev } = JSON.parse(body);
    const c = ctl(dev);
    const send = (o) => { r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify({ data: o, error: null, status: 200 })); };
    if (fn === 'mj_account') {
      const e = { dev, fn, what: args.p_what, args: clone(args.p_args || {}) }; LOG.push(e);
      const k = LOG.filter((x) => x.dev === dev && x.fn === 'mj_account').length;
      if (c.force[k]) { e.res = c.force[k]; send(e.res); return; }
      e.res = args.p_what === 'my_stats' ? myStatsPage(c, args.p_args) : { ok: false, err: 'bad', what: 'what' };
      send(e.res); return;
    }
    if (fn === 'mj_my_names') { send({ ok: true, rev: 0, groups: [] }); return; } // MEIBO-merge：戦績は組も読む（組なし）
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
  for (const m of [mutate, fixLib]) if (m && m.file && f.replace(/\\/g, '/').endsWith(m.file)) {
    if (!b.includes(m.from)) { console.log('✗ 壊しの字が無い ' + m.from); process.exit(2); }
    b = b.replace(m.from, m.to);
  }
  r.writeHead(200, { 'content-type': MT[ext] || 'text/plain' }); r.end(b);
});

/* 2つのレートの台（ra の 卓5・卓6 を卓のレート 50 に）＝レート別の表の期待値：100＝4半荘 +160.0／50＝2半荘 +20.0 */
function twoRates() {
  const d = clone(FX.ra);
  for (const row of d.rows) for (const t of row.st.tables) if (t.label === '卓5' || t.label === '卓6') { t.rate_mode = 'num'; t.rate = 50; }
  return [d];
}
const BAND_WORDS = ['入っていない', '部屋を出た後に', '間違いなら', '数には入っています'];

async function run(br, port) {
  let pass = 0, fail = 0; const bad = [];
  const ok = (name, c, info) => { if (c) pass++; else { fail++; bad.push(name + (info !== undefined ? '  ' + JSON.stringify(info).slice(0, 300) : '')); } };
  LOG.length = 0; for (const k of Object.keys(CTL)) delete CTL[k];
  const ctxs = [];
  const open = async (dev, pages, force, at) => {
    const c = ctl(dev); c.pages = pages; c.force = force || {};
    const ctx = await br.newContext({ viewport: { width: 390, height: 844 } }); ctxs.push(ctx);
    await ctx.addInitScript(([d]) => { window.__dev = d; window.__uid = 'u-' + d; }, [dev]);
    const pg = await ctx.newPage(); pg.setDefaultTimeout(SELF ? 6000 : 15000);
    if (process.env.DBG) pg.on('console', (m) => console.log('C', dev, m.text().slice(0, 200)));
    pg.on('pageerror', (e) => bad.push('頁の例外 ' + dev + ': ' + String(e.message || e).slice(0, 200)));
    await pg.goto(`http://127.0.0.1:${port}` + (at || '/senseki.html'));
    await pg.waitForFunction(() => { const v = document.getElementById('vStats'); return (v && !v.hidden && !document.getElementById('sLoading')) || window.__login; });
    return pg;
  };
  const txt = (pg, s) => pg.evaluate((x) => { const e = document.querySelector(x); return e ? e.textContent.replace(/\s+/g, ' ').trim() : null; }, s);
  const all = (pg) => txt(pg, '#vStats');
  const has = async (pg, s) => !!(await pg.$(s));
  const tdTxt = "(td) => { const c = td.cloneNode(true); for (const e of c.querySelectorAll('.s-cnt')) e.remove(); return c.textContent.trim(); }"; // 5s：名の下の数（.s-cnt）は別に数える
  const cells = (pg, s) => pg.evaluate(([x, f]) => { const t = eval(f); return [...document.querySelectorAll(x + ' tr')].map((tr) => [...tr.children].map(t).join('|')); }, [s, tdTxt]);
  const cnts = (pg, s) => pg.evaluate((x) => [...document.querySelectorAll(x + ' tbody tr')].map((tr) => { const n = tr.children[1]; const c = n.querySelector('.s-cnt'); return n.firstChild.textContent.trim() + '=' + (c ? c.textContent : ''); }), s);
  const big = (pg) => pg.evaluate(() => [...document.querySelectorAll('.s-grp[data-pl="4"] .s-big b, .s-grp[data-pl="4"] .s-rate2 b')].map((b) => b.textContent));
  const myRow = (pg) => pg.evaluate(([s, f]) => { const t = eval(f); const tr = document.querySelector(s); return tr ? [...tr.children].map(t) : null; }, [ROWM, tdTxt]);
  const ctlNow = (pg) => pg.evaluate(() => { const p = document.getElementById('sPer'); return p ? [p.options[p.selectedIndex].textContent, document.getElementById('sLg').getAttribute('aria-pressed')] : null; }); // [期間の字, リーグの押し]
  const cards = (pg) => pg.evaluate(() => [...document.querySelectorAll('.card.s-rank')].map((c) => (c.querySelector('.s-ttl select') ? c.querySelector('.s-ttl select').selectedOptions[0].textContent + '▾' : (c.querySelector('.s-ttl > span') || c.querySelector('.s-ttl') || {}).textContent) + (c.dataset.rate !== undefined ? '@' + c.dataset.rate : '') + (c.dataset.lg !== undefined ? '#' + c.dataset.lg.slice(-4) : '')));
  const rowOf = (pg, sel) => pg.evaluate(([s, f, k]) => { const t = eval(f); const tr = document.querySelector(s + ' tr[data-person="' + k + '"]'); return tr ? [...tr.children].map(t) : null; }, [sel, tdTxt, MEK]);
  const sumV = (pg, sel) => pg.evaluate(([s, f]) => { const t = eval(f); return Math.round([...document.querySelectorAll(s + ' tbody tr')].reduce((a, tr) => a + Number(t(tr.children[2]).replace('−', '-').replace(/,/g, '')), 0) * 10); }, [sel, tdTxt]);
  const units = (pg) => pg.evaluate(() => [...document.querySelectorAll('.card.s-rank')].map((c) => c.dataset.unit));
  const rateOpts = (pg) => pg.evaluate(() => [...document.querySelectorAll('#sRate option')].map((o) => o.textContent + (o.selected ? '*' : '')));
  const pickRate = async (pg, v) => { await pg.selectOption('#sRate', v); await pg.waitForFunction((x) => { const c = document.querySelector('.card.s-rank'); return !!c && (x === '' ? c.dataset.rate === undefined : c.dataset.rate === x); }, v); };
  const trendT = (pg) => txt(pg, '.s-trend[data-pl="4"] .sec-h');
  const rankNames = (pg) => pg.evaluate(() => [...document.querySelectorAll('#sRank tbody tr')].map((tr) => tr.children[0].textContent + tr.children[1].firstChild.textContent));
  const toPerson = async (pg, key) => { await pg.click('#sRank tr[data-person="' + (key || MEK) + '"]'); await pg.waitForSelector('.s-grp, #sEmpty'); };
  const noSheet = async (pg) => !(await has(pg, '#sFlOpen')) && !(await has(pg, '#sSheet')) && !(await has(pg, '#sFlText')) && !(await pg.evaluate(() => document.body.innerText.includes('絞り込み'))); // 12-04 夜：絞り込みは無い
  const lgRight = (pg) => pg.evaluate(() => { const g = (id) => document.getElementById(id).getBoundingClientRect(); const f = g('sFl'), l = g('sLg'), p = g('sPer'); return f.right - l.right <= 6 && p.left - f.left <= 6 && p.right < l.left; }); // ［全期間▾］左・［リーグ］右端
  const CNT_RA = ['山田=チップ −2・飛び 0', '鈴木=チップ +2・飛び 0', '佐藤=チップ +2・飛び 0', '伊藤=チップ 0・飛び 0', '高橋=チップ −2・飛び 0']; // 合計の大きい順（RANK_PT の順）
  const accs = (pg) => pg.evaluate(() => [...document.querySelectorAll('details[data-acc]')].map((d) => d.dataset.acc + ':' + (d.open ? 'open' : 'closed')));
  const bar = (pg) => pg.evaluate(() => [document.querySelector('.appbar .back').textContent, document.querySelector('.appbar h1').textContent]);
  const calls = (dev) => LOG.filter((x) => x.dev === dev && x.fn === 'mj_account');
  const noBand = async (pg, name) => { const t = await all(pg); ok(name + ' 警告・説明の字なし', !BAND_WORDS.some((w) => t.includes(w)), t.slice(0, 200)); };
  const only = (k) => !process.env.ONLY || process.env.ONLY.split(',').includes(k);
  const step = async (k, fn) => { if (!only(k)) return; try { await fn(); } catch (e) { ok(k + ' 例外', false, String(e.message || e).slice(0, 300)); } };

  try {
    // T1 見せ方 v1：本画面＝絞りの1行＋順位表1枚だけ／名前を押す＝人の頁（数3つ・トップ率／ラス率・分布・線・閉じた見出し3つ）
    await step('T1', async () => {
      const pg = await open('T1', [FX.ra]);
      ok('T1 上の1行＝［全期間］・［リーグ］押していない・［絞り込み］も欄も字の行も無い（12-04 夜）', canon(await ctlNow(pg)) === canon(['全期間', 'false']) && (await noSheet(pg)), await ctlNow(pg));
      ok('T1 ［全期間▾］は左端・［リーグ］は右端（12-04 夜 司さん）', await lgRight(pg));
      const rk = await cells(pg, '#sRank');
      ok('T1 順位表の見出し＝順位｜名前｜合計 ▼｜平均順位｜半荘（RATEMONEY：点は字なし）', rk[0] === '順位|名前|合計 ▼|平均順位|半荘', rk[0]);
      ok('T1 順位表＝合計の大きい順・数は 72681cb の名前ごとの段の pt×100（+18,000＝3桁区切り）', canon(rk.slice(1)) === canon(RANK_PT), rk.slice(1));
      ok('T1 名の下の数＝ルールの在る項目（チップ・飛び賞）だけ＝祝儀・やきとりは出さない（5t §3）・0の人も 0 と出す・手で数えた ±', canon(await cnts(pg, '#sRank')) === canon(CNT_RA), await cnts(pg, '#sRank'));
      ok('T1 全レートの表の題＝全レート・レート1つ＝▾は出さない・単位は点（data-unit rate）', canon(await cards(pg)) === canon(['全レート']) && !(await has(pg, '#sRate')) && canon(await units(pg)) === canon(['rate']), [await cards(pg), await units(pg)]);
      const s60 = rk.slice(1).reduce((a, r) => { const c = r.split('|'); return a + Math.round(Number(c[3]) * Number(c[4])); }, 0);
      ok('T1 平均順位×半荘を足すと 6×(1+2+3+4)＝60', s60 === 60, s60);
      const kids = await pg.evaluate(() => [...document.getElementById('vStats').children].map((e) => e.id || e.className));
      ok('T1 本画面は上の1行と順位表だけ（組の札は1組なので出さない・名前ごとの段・人の数・見出しは出さない）', canon(kids) === canon(['sFl', 'card s-rank']) && !(await has(pg, '.s-grp')) && !(await has(pg, 'details')), kids);
      const ht = await pg.evaluate(() => document.documentElement.scrollHeight);
      ok('T1 5人の本画面は2画面（844×2）まで', ht <= 1688, ht);
      ok('T1 上の帯＝‹ ホーム・戦績', canon(await bar(pg)) === canon(['‹ ホーム', '戦績']), await bar(pg));
      ok('T1 組が1つ（ra は4人だけ）＝組の札を出さない', !(await has(pg, '#sPl')) && !(await has(pg, '.s-grp[data-pl="3"]')));
      await toPerson(pg);
      ok('T1 人の頁の帯＝‹ 戦績・山田', canon(await bar(pg)) === canon(['‹ 戦績', '山田']), await bar(pg));
      ok('T1 人の頁に順位表は出さない（2段目＝その人だけ）', !(await has(pg, '#sRank')));
      ok('T1 人の頁も上の1行は同じ（期間・リーグ・絞り込みは無い）', canon(await ctlNow(pg)) === canon(['全期間', 'false']) && (await noSheet(pg)) && (await lgRight(pg)), await ctlNow(pg));
      ok('T1 人の頁の数の行＝チップ −2・飛び 0（5t §3：ルールの在る項目は 0 も出す）', (await txt(pg, '.s-cnt2')) === 'チップ −2・飛び 0', await txt(pg, '.s-cnt2'));
      ok('T1 数3つ＋トップ率・ラス率＝+18,000・1.50・6・50%・0%・見出し 合計', canon(await big(pg)) === canon(['+18,000', '1.50', '6', '50%', '0%']) && (await txt(pg, '.s-grp[data-pl="4"] .s-big small')) === '合計', [await big(pg), await txt(pg, '.s-grp[data-pl="4"] .s-big small')]);
      ok('T1 移り変わりの題＝合計の移り変わり', (await trendT(pg)) === '合計の移り変わり', await trendT(pg));
      ok('T1 順位の分布＝1位 3・2位 3', canon(await pg.evaluate(() => [...document.querySelectorAll('.s-dist span')].map((s) => s.textContent))) === canon(['1位 3', '2位 3']));
      ok('T1 移り変わりの線', await has(pg, '.s-trend[data-pl="4"] polyline'));
      ok('T1 見出し3つは開いた時に全部閉じている', canon(await accs(pg)) === canon(['rate:closed', 'vs:closed', 'hist:closed']), await accs(pg));
      ok('T1 レート別＝1pt＝100 6 +18,000', canon(await cells(pg, '.s-rate[data-pl="4"]')) === canon(['レート|半荘|合計|平均順位|トップ', '1pt＝100|6|+18,000|1.50|50%']), await cells(pg, '.s-rate[data-pl="4"]'));
      const vs = await cells(pg, '.s-vs');
      ok('T1 相手ごと＝見出し 合計・佐藤 6 1.50 +18,000／鈴木 3 2.00 +3,000／伊藤 3 1.00 +15,000', vs[0] === '相手|一緒の半荘|平均順位|合計' && vs.includes('佐藤|6|1.50|+18,000') && vs.includes('鈴木|3|2.00|+3,000') && vs.includes('伊藤|3|1.00|+15,000'), vs);
      const h = await cells(pg, '.s-hist');
      ok('T1 対局の履歴＝卓ごと5行（11/20 c22e41362・卓1 2回 +6,000）', h.length === 5 && h.includes('11/20 c22e41362・卓1|2回|+6,000 ›'), h);
      for (const k of ['rate', 'vs', 'hist']) {
        await pg.click('details[data-acc="' + k + '"] summary');
        const vis = await pg.evaluate((x) => { const d = document.querySelector('details[data-acc="' + x + '"]'); const t = d && d.querySelector('table'); return !!(d && d.open && t && t.getBoundingClientRect().height > 0); }, k);
        ok('T1 見出し「' + k + '」を押すと開いて表が見える', vis);
      }
      ok('T1 目安の字を出さない（司さん 11-27「警告文いらん」）', !(await has(pg, '#sRough')) && !(await pg.evaluate(() => document.body.innerText.includes('目安'))));
      await noBand(pg, 'T1');
      await pg.click('.appbar .back');
      await pg.waitForSelector('#sRank');
      ok('T1 ‹ 戦績 で順位表へ戻る・帯も戻る', canon(await bar(pg)) === canon(['‹ ホーム', '戦績']) && !(await has(pg, '.s-grp')), await bar(pg));
      ok('T1 読みは1回（1頁・人の頁と戻りで読み直さない）', calls('T1').length === 1 && calls('T1')[0].what === 'my_stats' && canon(calls('T1')[0].args) === canon({ v: 2 }), calls('T1').map((x) => x.args));
    });
    await step('T2', async () => {
      const pg = await open('T2', [FX.ra]);
      ok('T2 順位表の合計は pt×レートだけ（チップ −2枚を足さない＝山田 +18,000）・名の下はチップ −2', ((await myRow(pg)) || [])[2] === '+18,000' && (await cnts(pg, '#sRank')).includes('山田=チップ −2・飛び 0'), [await myRow(pg), await cnts(pg, '#sRank')]);
      await toPerson(pg);
      ok('T2 人の頁の上にも期間とリーグの1行（絞り込みは無い）', canon(await ctlNow(pg)) === canon(['全期間', 'false']) && (await noSheet(pg)), await ctlNow(pg));
      ok('T2 人の頁の合計は pt×レートだけ＝+18,000・合計・チップは数の行', (await big(pg))[0] === '+18,000' && (await txt(pg, '.s-grp[data-pl="4"] .s-big small')) === '合計' && (await txt(pg, '.s-cnt2')) === 'チップ −2・飛び 0', [await big(pg), await txt(pg, '.s-grp[data-pl="4"] .s-big small')]);
      ok('T2 チップ祝儀込・点の字は出さない', !(await pg.evaluate(() => /チップ祝儀込|合計点|pt だけ/.test(document.body.innerText))));
      ok('T2 読みは1回', calls('T2').length === 1, calls('T2').length);
    });
    // T3 並べ替え＝見出しを押す（1回目は決まった向き・もう1回で逆）・同じ数は名の字の順・同じ数は同じ順位・本人を決めない
    await step('T3', async () => {
      const pg = await open('T3', [FX.ra]);
      await pg.click('[data-sort="n"]');
      ok('T3 半荘で並べる＝多い順・同じ数は名の字の順・同じ順位', canon(await rankNames(pg)) === canon(['1佐藤', '1山田', '1高橋', '4伊藤', '4鈴木']) && (await txt(pg, '[data-sort="n"]')) === '半荘 ▼', await rankNames(pg));
      await pg.click('[data-sort="n"]');
      ok('T3 もう1回＝少ない順 ▲', canon(await rankNames(pg)) === canon(['1伊藤', '1鈴木', '3佐藤', '3山田', '3高橋']) && (await txt(pg, '[data-sort="n"]')) === '半荘 ▲', await rankNames(pg));
      await pg.click('[data-sort="avg"]');
      ok('T3 平均順位で並べる＝小さい順', canon(await rankNames(pg)) === canon(RANK_AVG), await rankNames(pg));
      await pg.click('[data-sort="name"]');
      ok('T3 名前で並べる＝字の順', canon((await rankNames(pg)).map((s) => s.replace(/^\d+/, ''))) === canon(['伊藤', '佐藤', '山田', '鈴木', '高橋']), await rankNames(pg));
      ok('T3 ［あなたの名前を選ぶ］・出た部屋・「あなた」の字なし', !(await has(pg, '#sPickMe')) && !(await has(pg, '.s-out')) && !(await all(pg)).includes('あなた'), (await all(pg)).slice(0, 200));
      await noBand(pg, 'T3');
    });
    await step('T4', async () => {
      const pg = await open('T4', [FX.rc]);
      ok('T4 行なし＝順位表も［あなたの名前を選ぶ］も出さない', !(await has(pg, '#sPickMe')) && !(await has(pg, '#sRank')));
      ok('T4 字はほかに出さない（上の1行と まだ戦績はありません だけ）', (await all(pg)).replace(/全期間|リーグ/g, '').trim() === 'まだ戦績はありません', await all(pg));
      await noBand(pg, 'T4');
    });
    await step('T5', async () => {
      const pg = await open('T5', FX.pages.map((p) => p.data));
      ok('T5 4頁を読み切って同じ数＝+18,000', ((await myRow(pg)) || [])[2] === '+18,000', await myRow(pg));
      const cs = calls('T5');
      ok('T5 呼び4回・2回目から after＝前の next_after・at＝1頁目の at', cs.length === 4 && cs.slice(1).every((x, i) => canon(x.args.after) === canon(FX.pages[i].data.next_after) && x.args.at === FX.pages[0].data.at) && cs[0].args.after === undefined, cs.map((x) => x.args));
    });
    await step('T6', async () => {
      const pg = await open('T6', FX.pages.map((p) => p.data), { 2: { ok: false, err: 'busy', what: 'read' } });
      ok('T6 途中の頁が busy＝戦績を全部読めていません＋［もう一度］・数は出さない', (await txt(pg, '#sFail b')) === '戦績を全部読めていません' && (await has(pg, '#sRetry')) && !(await has(pg, '#sRank')), await all(pg));
      await pg.click('#sRetry');
      await pg.waitForSelector('#sRank');
      const cs = calls('T6');
      ok('T6 ［もう一度］は1頁目から＝+18,000', ((await myRow(pg)) || [])[2] === '+18,000' && cs.length === 6 && cs[2].args.after === undefined, cs.map((x) => x.args));
    });
    await step('T7', async () => {
      const P = FX.pages.map((p) => clone(p.data)); P[2].at = '2026-11-27T09:00:00.000000Z';
      const pg = await open('T7', P);
      ok('T7 頁の at が違う＝読めていない', (await txt(pg, '#sFail b')) === '戦績を全部読めていません' && !(await has(pg, '#sRank')), await all(pg));
    });
    await step('T8', async () => {
      const pg = await open('T8', [FX.ra], { 1: { ok: false, err: 'mj_session' } });
      ok('T8 mj_session＝ログインを出す', (await pg.evaluate(() => window.__login)) === 1);
      await pg.evaluate(() => window.__loginCb({ id: window.__uid })); // UNSENT-OWNER-B2：本物の showLogin と同じく、入った人を渡す（同じ人＝続き）
      await pg.waitForSelector('#sRank');
      ok('T8 入った後に読む＝+18,000', ((await myRow(pg)) || [])[2] === '+18,000', await myRow(pg));
    });
    // T9（5s→RATEMONEY 12-11）2つのレート＝表は1つ・題［全レート ▾］で選ぶ（下にレートごとの表は並べない）・全レート＝半荘ごとの pt×レートの和・人の頁のレート別・［全期間 ▼］で月を選ぶ
    // 手で：100＝山田 4半荘 +160.0×100＝+16,000／50＝2半荘 +20.0×50＝+1,000／全レート＝+17,000
    await step('T9', async () => {
      const pg = await open('T9', twoRates());
      ok('T9 表は1つ＝題が［全レート ▾］', canon(await cards(pg)) === canon(['全レート▾']), await cards(pg));
      ok('T9 ▾の候補＝全レート・1pt＝100・1pt＝50（大きい順）', canon(await rateOpts(pg)) === canon(['全レート*', '1pt＝100', '1pt＝50']), await rateOpts(pg));
      ok('T9 全レートの山田＝6 +17,000（100×+160.0＋50×+20.0）', ((await myRow(pg)) || [])[2] === '+17,000' && ((await myRow(pg)) || [])[4] === '6', await myRow(pg));
      ok('T9 全レートの表も点を足すと0', (await sumV(pg, '#sRank')) === 0, await sumV(pg, '#sRank'));
      await pickRate(pg, '100');
      ok('T9 1pt＝100 を選ぶ＝表は1つ・山田 4 +16,000', canon(await cards(pg)) === canon(['1pt＝100▾@100']) && ((await myRow(pg)) || [])[2] === '+16,000' && ((await myRow(pg)) || [])[4] === '4', [await cards(pg), await myRow(pg)]);
      ok('T9 1pt＝100 の表も点を足すと0', (await sumV(pg, '#sRank')) === 0, await sumV(pg, '#sRank'));
      const c100 = await cnts(pg, '#sRank');
      ok('T9 レート100の表の数＝卓2のチップ（山田 −2・鈴木 +2・佐藤 +1・高橋 −1）', ['山田=チップ −2', '鈴木=チップ +2', '佐藤=チップ +1', '高橋=チップ −1'].every((x) => c100.includes(x + '・飛び 0')), c100);
      await pickRate(pg, '50');
      ok('T9 1pt＝50 を選ぶ＝山田 2 +1,000', canon(await cards(pg)) === canon(['1pt＝50▾@50']) && ((await myRow(pg)) || [])[2] === '+1,000' && ((await myRow(pg)) || [])[4] === '2', [await cards(pg), await myRow(pg)]);
      ok('T9 1pt＝50 の表も点を足すと0', (await sumV(pg, '#sRank')) === 0, await sumV(pg, '#sRank'));
      const c50 = await cnts(pg, '#sRank');
      ok('T9 レート50の表の数＝卓6のチップだけ（佐藤 +1・高橋 −1・ほかは 0）', c50.includes('佐藤=チップ +1・飛び 0') && c50.includes('高橋=チップ −1・飛び 0') && c50.filter((x) => x.endsWith('チップ 0・飛び 0')).length === c50.length - 2, c50);
      await toPerson(pg);
      ok('T9 1pt＝50 から来た人の頁＝そのレートだけ（+1,000・レート別は出さない）', (await big(pg))[0] === '+1,000' && !(await has(pg, '.s-rate')), [await big(pg), await has(pg, '.s-rate')]);
      await pg.click('.appbar .back');
      await pg.waitForSelector('#sRank');
      ok('T9 戻っても 1pt＝50 のまま', canon(await cards(pg)) === canon(['1pt＝50▾@50']), await cards(pg));
      await pickRate(pg, '');
      ok('T9 全レートに戻す＝+17,000', ((await myRow(pg)) || [])[2] === '+17,000' && canon(await rateOpts(pg)) === canon(['全レート*', '1pt＝100', '1pt＝50']), [await myRow(pg), await rateOpts(pg)]);
      ok('T9 期間の候補＝全期間・2026年11月', canon(await pg.evaluate(() => [...document.querySelectorAll('#sPer option')].map((o) => o.textContent))) === canon(['全期間', '2026年11月']));
      await pg.selectOption('#sPer', '2026-11');
      await pg.waitForFunction(() => document.getElementById('sPer').value === '2026-11');
      ok('T9 2026年11月を選ぶ＝+17,000 のまま・選んだ字が残る', ((await myRow(pg)) || [])[2] === '+17,000' && canon(await ctlNow(pg)) === canon(['2026年11月', 'false']), [await myRow(pg), await ctlNow(pg)]);
      await toPerson(pg);
      ok('T9 人の頁へ月を引き継ぐ', canon(await ctlNow(pg)) === canon(['2026年11月', 'false']), await ctlNow(pg));
      const rt = await cells(pg, '.s-rate[data-pl="4"]');
      ok('T9 人の頁のレート別＝100：4 +16,000／50：2 +1,000', canon(rt) === canon(['レート|半荘|合計|平均順位|トップ', '1pt＝100|4|+16,000|1.25|75%', '1pt＝50|2|+1,000|2.00|0%']), rt);
      await pg.selectOption('#sPer', '');
      await pg.waitForFunction(() => document.getElementById('sPer').value === '');
      ok('T9 人の頁で全期間に戻す＝+17,000', (await big(pg))[0] === '+17,000', await big(pg));
    });
    // T14（5s）組が2つ（卓5・卓6 を 4人3打ち）＝組の札・開いた時は半荘の多い組（4人 n4）・押すと替わる・組は混ぜない
    await step('T14', async () => {
      const d = clone(FX.ra);
      for (const row of d.rows) for (const t of row.st.tables) if (t.label === '卓5' || t.label === '卓6') t.rules = { ...t.rules, yon3: true };
      const pg = await open('T14', [d]);
      const segs = () => pg.evaluate(() => [...document.querySelectorAll('#sPl button')].map((b) => b.textContent + (b.getAttribute('aria-pressed') === 'true' ? '*' : '')));
      ok('T14 組の札＝全体（一番左・押した）・4人打ち・4人3打ち（5t §1）', canon(await segs()) === canon(['全体*', '4人打ち', '4人3打ち']), await segs());
      ok('T14 全体の山田＝6 +18,000（4人 4 +16,000＋4人3打ち 2 +2,000）', ((await myRow(pg)) || [])[2] === '+18,000' && ((await myRow(pg)) || [])[4] === '6', await myRow(pg));
      await pg.click('#sPl button:has-text("4人打ち")');
      await pg.waitForFunction(() => (document.querySelector('#sPl [aria-pressed="true"]') || {}).textContent === '4人打ち');
      ok('T14 4人の組の山田＝4 +16,000（卓5・卓6 を混ぜない）', ((await myRow(pg)) || [])[2] === '+16,000' && ((await myRow(pg)) || [])[4] === '4', await myRow(pg));
      await pg.click('#sPl button:has-text("4人3打ち")');
      await pg.waitForFunction(() => (document.querySelector('#sPl [aria-pressed="true"]') || {}).textContent === '4人3打ち');
      ok('T14 4人3打ちを押す＝山田 2 +2,000・4人だけ（伊藤は出ない）', ((await myRow(pg)) || [])[2] === '+2,000' && ((await myRow(pg)) || [])[4] === '2' && (await rankNames(pg)).length === 4, [await myRow(pg), await rankNames(pg)]);
      ok('T14 4人3打ちの表も pt を足すと0', (await sumV(pg, '#sRank')) === 0, await sumV(pg, '#sRank'));
    });
    // T16（5t §3・12-04 司さん「チップややきとりなどは選んで対局したら出す」）ルールで出す出さない
    await step('T16', async () => {
      const off = clone(FX.ra);
      for (const row of off.rows) { row.st.extras = []; for (const t of row.st.tables) t.rules = { ...t.rules, chip_pt10: null, shugi_pt10: null, yakitori: false, tobi: false }; }
      const pg = await open('T16', [off]);
      ok('T16 どの卓もルールなし＝名の下の数の行を出さない（名前だけ）', (await pg.evaluate(() => document.querySelectorAll('#sRank .s-cnt').length)) === 0 && (await rankNames(pg)).length === 5, await cnts(pg, '#sRank'));
      await pg.click('#sRank tbody tr');
      await pg.waitForSelector('.s-grp');
      ok('T16 人の頁もルールなし＝数の行なし', !(await has(pg, '.s-cnt2')));
      const on = clone(off);
      const t0 = on.rows[0].st.tables[0]; t0.rules = { ...t0.rules, yakitori: true, yakitori_pt: 10 };
      const pg2 = await open('T16b', [on]);
      const c = await cnts(pg2, '#sRank');
      ok('T16 1つの卓だけやきとりのルール＝表の全部の行に「やきとり 0」だけ（回が0でも出す）', c.length === 5 && c.every((x) => x.endsWith('=やきとり 0')), c);
    });
    // T10（HISTVIEW §3・§7・12-08 司さん「対局画面みたいなんを見せるんやなかったん？」）履歴の行＝その卓を見るだけで開く URL（リーグ・リーグでない部屋・1人で入力）・行のどこを押しても行く・開いて1行は出さない
    await step('T10', async () => {
      const row0 = FX.ra.rows[0], t1 = row0.st.tables.find((t) => t.label === '卓1');
      const LA = '00000000-0000-4000-8000-00000000a001';
      const HS1 = FX0.ra.rows[0].st.hanchans.filter((h) => h.table_id === t1.table_id && !h.voided && (h.seats || []).includes(FX0.ra.rows[0].me[0]) && h.cells.reduce((x, y) => x + y, 0) === 100000).map((h) => h.hanchan_id); // HISTMINE：その行で数えたその人の半荘（卓1・座った・取り消していない・合計が合う＝戦績で数える物。1回目は 101,000 で数えない）
      const want = (lg) => '/taikyoku.html?room=' + row0.room_id + (lg ? '&league=' + lg : '') + '&view=1&sid=' + t1.session_id + '&tid=' + t1.table_id + '&from=hist&sk=m%20'; // 手で組んだ形（MEK＝'m '）
      const okUrl = (u, lg) => { const i = (u || '').indexOf('&hs='); if (i < 0) return false; const h = decodeURIComponent(u.slice(i + 4)); return u.slice(0, i) === want(lg) && h.split(',').sort().join() === [...HS1].sort().join() && HS1.length > 0; }; // HISTMINE：hs＝その人の半荘（並びは問わない）
      const goOf = (pg) => pg.evaluate(() => { const tr = [...document.querySelectorAll('.s-hist [data-hist]')].find((x) => x.textContent.includes('卓1')); return tr ? [tr.dataset.go, tr.querySelector('a').getAttribute('href'), tr.querySelector('a').textContent] : null; });
      const solo = clone(FX.ra); solo.rows[0].name = null; solo.rows[0].kind = 'solo'; // 1人で入力の部屋＝名なし
      const lg = clone(FX.ra), lrow = lg.rows[0];
      lrow.name = '金曜会'; for (const s of lrow.st.sessions) if (s.session_id === t1.session_id) s.league_id = LA;
      lrow.leagues = [{ league_id: LA, name: '金曜リーグ', date_from: null, date_to: null, created_at: '2026-11-20T01:05:00Z' }];
      for (const [nm, d, lgId, word] of [['1人で入力', solo, null, '1人で入力'], ['リーグでない部屋', FX.ra, null, row0.name], ['リーグ', lg, LA, '金曜リーグ']]) { // LGHIST：リーグの卓は部屋名でなくリーグ名
        const pg = await open('T10' + word, [d]);
        await toPerson(pg);
        await pg.click('details[data-acc="hist"] summary');
        const g = await goOf(pg);
        ok('T10 ' + nm + '＝行と字の <a> が卓を見るだけの URL', !!g && okUrl(g[0], lgId) && okUrl(g[1], lgId) && g[2].includes(word) && g[2].includes('卓1'), [g, want(lgId)]);
        ok('T10 ' + nm + '＝押して開く1行（.s-open）は無い', !(await has(pg, '.s-hist .s-open')));
        const tag = await pg.evaluate(() => { const tr = [...document.querySelectorAll('.s-hist [data-hist]')].find((x) => x.textContent.includes('卓1')); const t = tr && tr.querySelector('a .s-lgtag'); return t ? t.textContent : null; });
        ok('T10 ' + nm + '＝LGHIST（12-12 司さん「リーグって分かるように」）：' + (lgId ? '［リーグ］の札＋リーグ名・部屋名は出さない' : '札は無い'), lgId ? tag === 'リーグ' && g[2].includes('リーグ金曜リーグ・卓1') && !g[2].includes('金曜会') : tag === null, [tag, g && g[2]]);
        if (nm === 'リーグ') continue;
        await pg.route('**/taikyoku.html*', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<p>t</p>' }));
        await pg.click('.s-hist [data-hist]:has-text("卓1") td:nth-child(2)'); // 字の <a> でない所を押す
        await pg.waitForURL('**/taikyoku.html*', { timeout: 5000 }).catch(() => {});
        const u = await pg.evaluate(() => location.pathname + location.search);
        ok('T10 ' + nm + '＝行の <a> でない所を押しても卓を見るだけで開く', okUrl(u, null), u);
      }
    });
    // T10b（HISTVIEW §5）卓の ‹ から /senseki.html?sk=<人の鍵>＝その人の頁・URL は /senseki.html・‹（戻る）で一覧／居ない鍵＝一覧
    await step('T10b', async () => {
      const pg = await open('T10b', [FX.ra], null, '/senseki.html?sk=m%20');
      await pg.waitForSelector('.s-grp, #sEmpty');
      ok('T10b ?sk= で開く＝その人の頁（‹ 戦績・山田）', canon(await bar(pg)) === canon(['‹ 戦績', '山田']), await bar(pg));
      ok('T10b URL は /senseki.html に戻る', (await pg.evaluate(() => location.pathname + location.search)) === '/senseki.html', await pg.evaluate(() => location.href));
      await pg.goBack();
      await pg.waitForSelector('#sRank').catch(() => {});
      ok('T10b 戻る＝一覧（‹ ホーム・戦績）', canon(await bar(pg)) === canon(['‹ ホーム', '戦績']) && (await has(pg, '#sRank')), await bar(pg));
      const pg2 = await open('T10c', [FX.ra], null, '/senseki.html?sk=zz');
      ok('T10b 居ない鍵＝一覧・URL は /senseki.html', canon(await bar(pg2)) === canon(['‹ ホーム', '戦績']) && (await has(pg2, '#sRank')) && (await pg2.evaluate(() => location.pathname + location.search)) === '/senseki.html', [await bar(pg2), await pg2.evaluate(() => location.href)]);
    });
    // T20（HOMEHIST-B・homehist_b_sadame v4）ホームの［対局履歴］＝自分の対局を月ごとに。ra＝2026-11-20 レート100（卓1 2回 +60.0pt＝+6,000）・rb＝同じ点の別の部屋を 2026-10-05 レート無しにした物（pt で出す）
    await step('T20', async () => {
      const b = clone(FX.ra), r = b.rows[0]; r.room_id = '00000000-0000-4000-8000-0000000000bb'; r.name = '十月の部屋';
      for (const s of r.st.sessions) { s.date = '2026-10-05'; s.rate = null; }
      for (const t of r.st.tables) { if (t.rules) t.rules.rate = null; t.rate = null; t.rate_mode = 'none'; }
      const two = clone(FX.ra); two.rows.push(r);
      const U0 = '/senseki.html?rireki=1';
      const at = (pg) => pg.evaluate(() => location.pathname + location.search);
      const sel = (pg) => pg.evaluate(() => { const e = document.getElementById('sRkM'); return e ? [e.value, [...e.options].map((o) => o.textContent)] : null; });
      const rows = (pg) => pg.evaluate(() => [...document.querySelectorAll('#sRk tr[data-hist]')].map((tr) => [...tr.querySelectorAll('td')].slice(1).map((td) => td.textContent.trim()).join('|')));
      const go0 = (pg) => pg.evaluate(() => { const tr = document.querySelector('#sRk tr[data-hist]'); return [tr.dataset.go, tr.querySelector('a').getAttribute('href')]; });
      const R11 = ['2回|+6,000 ›', '1回|+5,000 ›', '1回|+5,000 ›', '1回|+1,000 ›', '1回|+1,000 ›'], R10 = ['2回|+60.0pt ›', '1回|+50.0pt ›', '1回|+50.0pt ›', '1回|+10.0pt ›', '1回|+10.0pt ›'];
      const pg = await open('T20', [two], null, U0); await pg.waitForSelector('#sRk');
      ok('T20 題［対局履歴］・‹ ホーム', canon(await bar(pg)) === canon(['‹ ホーム', '対局履歴']), await bar(pg));
      ok('T20 月の候補＝対局の在る月だけ・新しい順＋全期間・既定は一番新しい月', canon(await sel(pg)) === canon(['2026-11', ['2026年11月', '2026年10月', '全期間']]), await sel(pg));
      ok('T20 11月の行（点）', canon(await rows(pg)) === canon(R11), await rows(pg));
      const thK = await pg.evaluate(() => [...document.querySelectorAll('#sRk thead th')].map((x) => x.textContent)); // 行の額＝祝儀抜き。開いた札の「ポイント」と同じ字を列の頭に出す（合計と取り違えない）
      ok('T20 列の頭＝対局・ポイント', canon(thK) === canon(['対局', '', 'ポイント']), thK);
      ok('T20 URL に月', (await at(pg)) === U0 + '&m=2026-11', await at(pg));
      await pg.selectOption('#sRkM', '2026-10');
      ok('T20 10月＝レート無しの対局は pt の字', canon(await rows(pg)) === canon(R10), await rows(pg));
      const g = await go0(pg);
      ok('T20 行＝卓を見るだけの URL に rk=1 と選んだ月', g[0] === g[1] && g[0].startsWith('/taikyoku.html?room=' + r.room_id + '&view=1&sid=') && g[0].includes('&from=hist') && g[0].includes('&hs=') && g[0].endsWith('&rk=1&m=2026-10'), g);
      await pg.reload(); await pg.waitForSelector('#sRk');
      ok('T20 読み直しても10月のまま', (await sel(pg))[0] === '2026-10' && (await at(pg)) === U0 + '&m=2026-10', [await sel(pg), await at(pg)]);
      await pg.selectOption('#sRkM', 'all');
      ok('T20 全期間＝11月の後に10月', canon(await rows(pg)) === canon([...R11, ...R10]) && (await at(pg)) === U0 + '&m=all', await rows(pg));
      for (const m of ['2026-09', 'x']) {
        const p2 = await open('T20' + m, [two], null, U0 + '&m=' + m); await p2.waitForSelector('#sRk');
        ok('T20 m=' + m + '（候補に無い・形違い）＝一番新しい月', (await sel(p2))[0] === '2026-11', await sel(p2));
      }
      const none = clone(FX.ra); none.rows = [];
      const p0 = await open('T20z', [none], null, U0);
      ok('T20 0件の字', (await txt(p0, '#sEmpty')) === '点の入った対局はまだありません', await all(p0));
      const pf = await open('T20f', [two], { 1: { ok: false, err: 'server' } }, U0);
      const f1 = [await has(pf, '#sFail'), await has(pf, '#sEmpty'), await has(pf, '#sRk')];
      await pf.click('#sRetry'); await pf.waitForSelector('#sRk');
      ok('T20 読めない＝［もう一度］（0件と言わない）・押すと出る', canon(f1) === canon([true, false, false]) && canon(await rows(pf)) === canon(R11), f1);
      fixLib = { file: 'lib/my-stats.mjs', from: "(v.rate === null ? 0 : mulS(pt10, v.rate / 10))", to: "(v.rate === null ? 0 : null)" };
      try {
        const pn = await open('T20n', [two], null, U0); await pn.waitForSelector('#sRk');
        ok('T20 額が数えられない＝「数えられません」（0 と書かない）', (await rows(pn)).length === 5 && (await rows(pn)).every((x) => x.endsWith('|数えられません ›')), await rows(pn));
      } finally { fixLib = null; }
    });
    // T12（3s・12-01 司さん「日付と時間で管理できるやろ」）同じ名のリーグ2つ＝札は名＋作った日時（端末の時刻 M/D H:MM）で別・絞りは league_id ごと（2つの半荘を足すと全部の6）・作った日時が無い／読めない時は名だけ
    await step('T12', async () => {
      const d = clone(FX.ra), row = d.rows[0], [sa, sb] = row.st.sessions;
      const LA = '00000000-0000-4000-8000-00000000a001', LB = '00000000-0000-4000-8000-00000000a002';
      sa.league_id = LA; sb.league_id = LB;
      // 偽の倉庫の sb は消した日（voided）＝数に入らない＝消していない日 sc（LB）を足し、sa の卓2つを移す＝LA 4・LB 2（足すと全部の6）
      const sc = { date: '2026-11-21', rate: 100, session_id: '00000000-0000-4000-8000-00000000c012', league_id: LB };
      row.st.sessions.push(sc);
      for (const t of row.st.tables) if (/^(aa1fed|d7c82c)/.test(t.table_id)) t.session_id = sc.session_id;
      row.leagues = [{ league_id: LA, name: '金曜リーグ', date_from: null, date_to: null, created_at: '2026-11-20T01:05:00Z' }, { league_id: LB, name: '金曜リーグ', date_from: null, date_to: null, created_at: '2026-11-21T12:30:00Z' },
        { league_id: '00000000-0000-4000-8000-00000000a003', name: '古い倉庫', date_from: null, date_to: null }, { league_id: '00000000-0000-4000-8000-00000000a004', name: '読めない', date_from: null, date_to: null, created_at: 'x' }];
      const pg = await open('T12', [d]);
      const loc = (iso) => pg.evaluate((s) => { const t = new Date(s); return (t.getMonth() + 1) + '/' + t.getDate() + ' ' + t.getHours() + ':' + String(t.getMinutes()).padStart(2, '0'); }, iso);
      const wa = '金曜リーグ（作った ' + (await loc('2026-11-20T01:05:00Z')) + '）', wb = '金曜リーグ（作った ' + (await loc('2026-11-21T12:30:00Z')) + '）';
      ok('T12 ［リーグ］を押す前はリーグを選ぶ欄は出さない', !(await has(pg, '#sLgPick')));
      await pg.click('#sLg');
      await pg.waitForSelector('#sLgPick');
      const lbs = await pg.evaluate(() => [...document.querySelectorAll('#sLgPick option')].map((o) => o.textContent));
      ok('T12 リーグの札＝同じ名の2つは作った日時で別・無い／読めない時は名だけ・先頭は全部のリーグ', lbs[0] === '全部のリーグ' && lbs.includes(wa) && lbs.includes(wb) && wa !== wb && lbs.includes('古い倉庫') && lbs.includes('読めない'), [lbs, wa, wb]);
      ok('T12 札は新しく作った順（11/21 の方が先）', lbs.indexOf(wb) < lbs.indexOf(wa) && lbs.indexOf(wb) > 0, lbs);
      ok('T12 ［リーグ］を押した印', canon(await ctlNow(pg)) === canon(['全期間', 'true']), await ctlNow(pg));
      ok('T12 RATEMONEY［リーグ］の時は［全レート ▾］を出さない（12-04 リーグはレートで分けない）', !(await has(pg, '#sRate')));
      ok('T12 全部のリーグ＝リーグ全体＋半荘の在るリーグごと（新しい順）', canon(await cards(pg)) === canon(['リーグ全体', wb + '#a002', wa + '#a001']), await cards(pg));
      const nai = await pg.evaluate(() => [...document.querySelectorAll('.card.s-rank')].map((c) => { const a = c.querySelector('.s-naiyou'); return a ? a.getAttribute('href') : null; }));
      ok('T12 5v［内容］＝リーグごとの表の題の右だけ（リーグ全体には無い）・行き先＝その部屋のそのリーグを view=1 で', nai[0] === null && nai.length === 3 && nai.slice(1).every((h) => /^taikyoku\.html\?room=[^&]+&league=[^&]+&view=1$/.test(h || '')) && nai[1].includes('league=' + encodeURIComponent(LB)) && nai[2].includes('league=' + encodeURIComponent(LA)), nai);
      ok('T12 5v［リーグ］の時は人数の札を出さない', !(await has(pg, '#sPl')));
      const nOf = async () => { const r = await myRow(pg); return r ? Number(r[4]) : -1; };
      ok('T12 リーグ全体の山田＝6（2つのリーグを足した数）', (await nOf()) === 6, await myRow(pg));
      await pg.selectOption('#sLgPick', LA);
      await pg.waitForFunction((v) => document.getElementById('sLgPick').value === v, LA);
      const na = await nOf();
      ok('T12 1つ目を選ぶ＝そのリーグの表1つだけ（題＝リーグの名・レートで分けない 5t §2）', canon(await cards(pg)) === canon([wa + '#a001']) && na > 0, [await cards(pg), na]);
      await pg.selectOption('#sLgPick', LB);
      await pg.waitForFunction((v) => document.getElementById('sLgPick').value === v, LB);
      const nb = await nOf();
      ok('T12 2つ目を選ぶ＝半荘は1つ目と別（足すと全部の6）', na > 0 && nb > 0 && na + nb === 6, [na, nb]);
      // L2（12-04 司さん「同じ名前ならバラで見れたりまとめて見れたり」）：同じ名が2つ以上の時だけ「名（まとめ）」の行・その名の一番新しい行のすぐ上
      const mg = '金曜リーグ（まとめ）';
      ok('T12 L2 同じ名が2つの金曜リーグだけ（まとめ）の行が1つ・新しい方のすぐ上・1つだけの名（古い倉庫・読めない）には無い', lbs.filter((x) => x.endsWith('（まとめ）')).length === 1 && lbs.indexOf(mg) === lbs.indexOf(wb) - 1, lbs);
      const mv = await pg.evaluate((t) => [...document.querySelectorAll('#sLgPick option')].find((o) => o.textContent === t)?.value, mg);
      await pg.selectOption('#sLgPick', mv);
      await pg.waitForFunction((v) => document.getElementById('sLgPick').value === v, mv);
      ok('T12 L2 まとめを選ぶ＝まとめの表＋その名の各リーグを新しい順', canon(await cards(pg)) === canon([mg, wb + '#a002', wa + '#a001']), await cards(pg));
      ok('T12 L2 まとめの山田＝ばら2つの和（' + na + '＋' + nb + '）', (await nOf()) === na + nb && na + nb === 6, await myRow(pg));
      ok('T12 L2 まとめの表の pt を足すと0', (await sumV(pg, '#sRank')) === 0, await sumV(pg, '#sRank'));
      const nm = await pg.evaluate(() => [...document.querySelectorAll('.card.s-rank')].map((c) => { const a = c.querySelector('.s-naiyou'); return a ? a.getAttribute('href') : null; }));
      ok('T12 L2 まとめの表に［内容］は無い・各リーグの表に［内容］（新しい順に LB・LA）', nm.length === 3 && nm[0] === null && (nm[1] || '').includes('league=' + encodeURIComponent(LB)) && (nm[2] || '').includes('league=' + encodeURIComponent(LA)), nm);
      // L2：まとめを選んだまま人の頁＝その名の全リーグの数（baseF→pickF の leagues・まとめの表と同じ数）
      const pm = await open('T12m', [d]);
      await pm.click('#sLg'); await pm.waitForSelector('#sLgPick');
      await pm.selectOption('#sLgPick', mv);
      await pm.waitForFunction((v) => document.getElementById('sLgPick').value === v, mv);
      await toPerson(pm);
      const pmn = await pm.evaluate(() => [...document.querySelectorAll('.s-grp .s-big b')].map((b) => b.textContent));
      ok('T12 L2 まとめで開いた人の頁＝その名の全リーグの半荘（' + (na + nb) + '）', pmn[2] === String(na + nb), pmn);
      await pg.click('#sLg');
      await pg.waitForFunction(() => !document.getElementById('sLgPick'));
      ok('T12 ［リーグ］をもう1回＝全部の対局に戻る（山田 6）', (await nOf()) === 6 && canon(await ctlNow(pg)) === canon(['全期間', 'false']), [await myRow(pg), await ctlNow(pg)]);
      await pg.click('#sLg');
      await pg.waitForSelector('#sLgPick');
      ok('T12 また［リーグ］＝選んだリーグは忘れて全部のリーグから', (await pg.evaluate(() => document.getElementById('sLgPick').value)) === '' && (await cards(pg))[0] === 'リーグ全体', await cards(pg));
    });
    // T15（5s）リーグ全体＝リーグの対局だけ（inLeague）：sa はリーグ無し・sc だけリーグ＝リーグ全体の山田は sc の2だけ／リーグが1つも無い＝リーグの対局はまだありません
    await step('T15', async () => {
      const d = clone(FX.ra), row = d.rows[0], [sa] = row.st.sessions;
      const LB = '00000000-0000-4000-8000-00000000a002';
      const sc = { date: '2026-11-21', rate: 100, session_id: '00000000-0000-4000-8000-00000000c012', league_id: LB };
      row.st.sessions.push(sc);
      for (const t of row.st.tables) if (/^(aa1fed|d7c82c)/.test(t.table_id)) t.session_id = sc.session_id;
      row.leagues = [{ league_id: LB, name: '土曜リーグ', date_from: null, date_to: null, created_at: '2026-11-21T12:30:00Z' }];
      for (const t of row.st.tables) if (t.session_id === sa.session_id && (t.label === '卓5' || t.label === '卓6')) t.rules = { ...t.rules, yon3: true }; // リーグ無しの日だけに 4人3打ち
      const pg = await open('T15', [d]);
      ok('T15 本画面＝組の札（全体＋2組）・全体の山田 6', (await has(pg, '#sPl')) && ((await myRow(pg)) || [])[4] === '6', await myRow(pg));
      await pg.click('#sPl button:has-text("4人打ち")');
      await pg.waitForFunction(() => (document.querySelector('#sPl [aria-pressed="true"]') || {}).textContent === '4人打ち');
      ok('T15 4人打ちの山田 4（卓1・卓2・卓3 の4半荘）', ((await myRow(pg)) || [])[4] === '4', await myRow(pg));
      await pg.click('#sLg');
      await pg.waitForSelector('#sLgPick');
      const r = await myRow(pg);
      ok('T15 リーグ全体＝リーグの対局だけ＝山田 2（リーグ無しの日は入れない）', r && r[4] === '2', r);
      ok('T15 リーグの中は4人だけ＝組の札を出さない', !(await has(pg, '#sPl')));
      await toPerson(pg); // 5v：リーグを見ている時の人の頁もリーグ全体の絞り（baseF）＝リーグの対局だけ
      const pn = await pg.evaluate(() => [...document.querySelectorAll('.s-grp .s-big b')].map((b) => b.textContent));
      ok('T15 リーグで開いた人の頁＝リーグの対局だけ＝山田 半荘 2', pn[2] === '2', pn);
      const pg2 = await open('T15b', [FX.ra]);
      await pg2.click('#sLg');
      await pg2.waitForSelector('#sEmpty');
      ok('T15 リーグが無い＝リーグの対局はまだありません・選ぶ欄なし', (await txt(pg2, '#sEmpty')) === 'リーグの対局はまだありません' && !(await has(pg2, '#sLgPick')), await all(pg2));
    });
    await step('T11', async () => {
      const d = clone(FX.ra); for (const row of d.rows) row.st.v = 99;
      const pg = await open('T11', [d]);
      ok('T11 新しい版の記録＝アプリを新しくして', ((await txt(pg, '#sFail b')) || '').includes('アプリを新しくしてください') && !(await has(pg, '#sRetry')), await all(pg));
    });
    // T13 人の頁から戻る＝同じ絞りのまま順位表（絞りは人の頁へも引き継ぐ）
    await step('T13', async () => {
      const pg = await open('T13', [FX.ra]);
      await pg.selectOption('#sPer', '2026-11');
      await toPerson(pg);
      ok('T13 人の頁へ月の絞りを引き継ぐ＝2026年11月・+18,000', canon(await ctlNow(pg)) === canon(['2026年11月', 'false']) && (await big(pg))[0] === '+18,000', [await ctlNow(pg), await big(pg)]);
      await pg.click('.appbar .back');
      await pg.waitForSelector('#sRank');
      ok('T13 戻っても同じ絞り＝2026年11月・順位表の山田 +18,000', canon(await ctlNow(pg)) === canon(['2026年11月', 'false']) && ((await myRow(pg)) || [])[2] === '+18,000' && !(await has(pg, '.s-grp')), [await ctlNow(pg), await myRow(pg)]);
    });
    // T17（RATEMONEY 12-11 定め v1.2 §2）レート無しだけ＝pt（12-04 の形のまま）・▾は出さない
    await step('T17', async () => {
      const d = clone(FX.ra); for (const row of d.rows) for (const t of row.st.tables) t.rate_mode = 'none';
      const pg = await open('T17', [d]);
      const rk = await cells(pg, '#sRank');
      ok('T17 レート無しだけ＝合計は pt・見出し 合計pt ▼・数は 72681cb のまま', rk[0] === '順位|名前|合計pt ▼|平均順位|半荘' && canon(rk.slice(1)) === canon(RANK_PT0), rk);
      ok('T17 単位 pt・▾は出さない（候補がレート無し1つ）', canon(await units(pg)) === canon(['pt']) && !(await has(pg, '#sRate')), await units(pg));
      await toPerson(pg);
      ok('T17 人の頁＝+180.0・合計pt・pt の移り変わり', (await big(pg))[0] === '+180.0' && (await txt(pg, '.s-grp[data-pl="4"] .s-big small')) === '合計pt' && (await trendT(pg)) === 'pt の移り変わり', [await big(pg), await trendT(pg)]);
      ok('T17 人の頁のレート別＝レート無し 6 +180.0pt', canon(await cells(pg, '.s-rate[data-pl="4"]')) === canon(['レート|半荘|合計|平均順位|トップ', 'レート無し|6|+180.0pt|1.50|50%']), await cells(pg, '.s-rate[data-pl="4"]'));
      const vs = await cells(pg, '.s-vs');
      ok('T17 相手ごとも pt＝佐藤 +180.0', vs[0] === '相手|一緒の半荘|平均順位|pt' && vs.includes('佐藤|6|1.50|+180.0'), vs);
    });
    // T17b 混ざり（卓5・卓6 がレート無し）＝全レートの点はレート在りだけ（レート無しは 0）・半荘は全部数える／▾で レート無し＝pt
    // 手で：山田 100＝4半荘 +160.0×100＝+16,000・レート無し＝2半荘 +20.0
    await step('T17b', async () => {
      const d = clone(FX.ra); for (const row of d.rows) for (const t of row.st.tables) if (t.label === '卓5' || t.label === '卓6') t.rate_mode = 'none';
      const pg = await open('T17b', [d]);
      ok('T17b ▾の候補＝全レート・1pt＝100・レート無し（最後）', canon(await rateOpts(pg)) === canon(['全レート*', '1pt＝100', 'レート無し']), await rateOpts(pg));
      ok('T17b 全レートの山田＝6 +16,000（レート無しの2半荘は数えて 0）・単位は点', ((await myRow(pg)) || [])[2] === '+16,000' && ((await myRow(pg)) || [])[4] === '6' && canon(await units(pg)) === canon(['rate']), [await myRow(pg), await units(pg)]);
      ok('T17b 全レートの表も点を足すと0', (await sumV(pg, '#sRank')) === 0, await sumV(pg, '#sRank'));
      await toPerson(pg);
      ok('T17b 人の頁＝+16,000・合計', (await big(pg))[0] === '+16,000' && (await txt(pg, '.s-grp[data-pl="4"] .s-big small')) === '合計', await big(pg));
      ok('T17b 人の頁のレート別＝1pt＝100 4 +16,000／レート無し 2 +20.0pt', canon(await cells(pg, '.s-rate[data-pl="4"]')) === canon(['レート|半荘|合計|平均順位|トップ', '1pt＝100|4|+16,000|1.25|75%', 'レート無し|2|+20.0pt|2.00|0%']), await cells(pg, '.s-rate[data-pl="4"]'));
      await pg.click('.appbar .back');
      await pg.waitForSelector('#sRank');
      await pickRate(pg, 'none');
      const rk = await cells(pg, '#sRank');
      ok('T17b レート無しを選ぶ＝pt・山田 2 +20.0・見出し 合計pt ▼', rk[0] === '順位|名前|合計pt ▼|平均順位|半荘' && ((await myRow(pg)) || [])[2] === '+20.0' && ((await myRow(pg)) || [])[4] === '2' && canon(await units(pg)) === canon(['pt']), [rk[0], await myRow(pg), await units(pg)]);
    });
    // T17c リーグ＝［全レート ▾］で選んだ物は効かない（12-04 リーグはレートで分けない）：リーグ無しの日の卓5・卓6 がレート無し・リーグの日は 1pt＝100
    await step('T17c', async () => {
      const d = clone(FX.ra), row = d.rows[0], [sa] = row.st.sessions;
      const LB = '00000000-0000-4000-8000-00000000a002';
      const sc = { date: '2026-11-21', rate: 100, session_id: '00000000-0000-4000-8000-00000000c012', league_id: LB };
      row.st.sessions.push(sc);
      for (const t of row.st.tables) if (/^(aa1fed|d7c82c)/.test(t.table_id)) t.session_id = sc.session_id;
      row.leagues = [{ league_id: LB, name: '土曜リーグ', date_from: null, date_to: null, created_at: '2026-11-21T12:30:00Z' }];
      for (const t of row.st.tables) if (t.session_id === sa.session_id && (t.label === '卓5' || t.label === '卓6')) t.rate_mode = 'none';
      const pg = await open('T17c', [d]);
      await pickRate(pg, 'none');
      ok('T17c レート無しを選ぶ＝山田 2 +20.0', ((await myRow(pg)) || [])[2] === '+20.0' && ((await myRow(pg)) || [])[4] === '2', await myRow(pg));
      await pg.click('#sLg');
      await pg.waitForSelector('#sLgPick');
      const r = await myRow(pg);
      ok('T17c ［リーグ］＝選んだレートは効かない（リーグの対局 山田 2・点）・▾は無い', r && r[4] === '2' && (await units(pg)).length >= 1 && (await units(pg)).every((u) => u === 'rate') && !(await has(pg, '#sRate')), [r, await units(pg)]);
    });
    // T21（RKAVG 2027-01-01）：リーグの「順位の決め方」＝平均pt／平均順位なら、そのリーグの表の初めの並びもそれで。期待値＝手計算（6半荘・山田 +180.0÷6／鈴木 +150.0÷3／佐藤 −30.0÷6／伊藤 −120.0÷3／高橋 −180.0÷6）
    await step('T21', async () => {
      const LA = '00000000-0000-4000-8000-00000000a001', LB = '00000000-0000-4000-8000-00000000a002';
      const one = (rb) => { const d = clone(FX.ra), row = d.rows[0]; row.st.sessions[0].league_id = LA; row.leagues = [{ league_id: LA, name: '金曜リーグ', date_from: null, date_to: null, created_at: '2026-11-20T01:05:00Z', ...(rb === undefined ? {} : { rank_by: rb }) }]; return d; };
      const go = async (d, lg) => { const pg = await open('T21', [d]); await pg.click('#sLg'); await pg.waitForSelector('#sLgPick'); if (lg) { await pg.selectOption('#sLgPick', lg); await pg.waitForFunction((v) => document.getElementById('sLgPick').value === v, lg); } return pg; };
      const col = (pg, i) => pg.evaluate((k) => [...document.querySelectorAll('#sRank tbody tr')].map((tr) => tr.children[k].textContent), i);
      const head = async (pg) => (await cells(pg, '#sRank'))[0];
      const H_V = '順位|名前|合計 ▼|平均順位|半荘', N_V = ['1山田', '2鈴木', '3佐藤', '4伊藤', '5高橋'];
      const H_P = '順位|名前|合計|平均pt ▼|半荘', N_P = ['1鈴木', '2山田', '3佐藤', '4高橋', '5伊藤'];
      let pg = await go(one('avg_pt'), LA);
      ok('T21 平均pt のリーグ＝［平均順位］の列が［平均pt ▼］', (await head(pg)) === H_P, await head(pg));
      ok('T21 平均pt の大きい順（合計の順とは違う）', canon(await rankNames(pg)) === canon(N_P), await rankNames(pg));
      ok('T21 平均pt の数＝小数2桁・符号', canon(await col(pg, 3)) === canon(['+50.00', '+30.00', '−5.00', '−30.00', '−40.00']), await col(pg, 3));
      const LR = await import(require('url').pathToFileURL(path.join(ROOT, 'lib/league-rank.mjs')).href);
      const st = one('avg_pt').rows[0].st, lr = LR.leagueRank(st, { rank_by: 'avg_pt', complete: true });
      const nmOf = (id) => (st.members.find((m) => m.member_id === id) || {}).name;
      ok('T21 途中経過の並び（leagueRank）と同じ', canon((lr.rows || []).filter((r) => r.n > 0).map((r) => r.rank + nmOf(r.member_id))) === canon(N_P), lr);
      await pg.click('#sRank [data-sort="ap"]');
      ok('T21 ［平均pt］を1回押す＝小さい順 ▲', canon(await rankNames(pg)) === canon(['1伊藤', '2高橋', '3佐藤', '4山田', '5鈴木']) && (await head(pg)) === '順位|名前|合計|平均pt ▲|半荘', [await rankNames(pg), await head(pg)]);
      await pg.click('#sRank [data-sort="v"]');
      ok('T21 ［合計］を押す＝合計の大きい順・列は平均pt のまま', canon(await rankNames(pg)) === canon(N_V) && (await head(pg)) === '順位|名前|合計 ▼|平均pt|半荘', [await rankNames(pg), await head(pg)]);
      pg = await go(one('avg_pt'));
      ok('T21 リーグ全体＝合計の順のまま', (await head(pg)) === H_V && canon(await rankNames(pg)) === canon(N_V), [await head(pg), await rankNames(pg)]);
      await pg.click('#sRank [data-sort="v"]');
      ok('T21 リーグ全体の［合計］を1回押す＝小さい順 ▲（初めの並びの列は向きを返す）', (await head(pg)) === '順位|名前|合計 ▲|平均順位|半荘', await head(pg));
      pg = await go(one('avg_rank'), LA);
      ok('T21 平均順位のリーグ＝列はそのまま・平均順位の小さい順', (await head(pg)) === '順位|名前|合計|平均順位 ▲|半荘' && canon(await rankNames(pg)) === canon(['1鈴木', '2山田', '3佐藤', '4高橋', '5伊藤']), [await head(pg), await rankNames(pg)]);
      for (const rb of ['pt', undefined, 'x']) { pg = await go(one(rb), LA); ok('T21 ' + (rb || '鍵なし') + '＝今と同じ合計の順', (await head(pg)) === H_V && canon(await rankNames(pg)) === canon(N_V), [await head(pg), await rankNames(pg)]); }
      // 同じ名のまとめ：LB＝卓2・卓3（2026-11-21）・残りは LA。両方 平均pt の時だけ平均pt
      const two = (b) => { const d = one('avg_pt'), row = d.rows[0]; const sc = { date: '2026-11-21', rate: 100, session_id: '00000000-0000-4000-8000-00000000c012', league_id: LB }; row.st.sessions.push(sc); for (const t of row.st.tables) if (/^(aa1fed|d7c82c)/.test(t.table_id)) t.session_id = sc.session_id; row.leagues.push({ ...row.leagues[0], league_id: LB, created_at: '2026-11-21T12:30:00Z', rank_by: b }); return d; };
      const mgv = async (pg) => { const v = await pg.evaluate(() => [...document.querySelectorAll('#sLgPick option')].find((o) => o.textContent.endsWith('（まとめ）')).value); await pg.selectOption('#sLgPick', v); await pg.waitForFunction((x) => document.getElementById('sLgPick').value === x, v); };
      pg = await go(two('avg_pt')); await mgv(pg);
      ok('T21 まとめ（両方 平均pt）＝平均pt の順', (await head(pg)) === H_P && canon(await rankNames(pg)) === canon(N_P), [await head(pg), await rankNames(pg)]);
      pg = await go(two('pt')); await mgv(pg);
      ok('T21 まとめ（決め方が混ざる）＝合計の順のまま', (await head(pg)) === H_V && canon(await rankNames(pg)) === canon(N_V), [await head(pg), await rankNames(pg)]);
      const mx = two('avg_pt'); mx.rows[0].leagues[0].rank_by = 'pt'; pg = await go(mx); await mgv(pg);
      ok('T21 まとめ（新しい方だけ平均pt）＝合計の順のまま', (await head(pg)) === H_V && canon(await rankNames(pg)) === canon(N_V), [await head(pg), await rankNames(pg)]);
      // 同率：卓5 の山田と伊藤を入れ替え、リーグ＝卓2・卓3・卓5 → 山田 +100.0÷2＝鈴木 +50.0÷1・佐藤 0÷3・伊藤 −70.0÷3・高橋 −80.0÷3
      const d = two('avg_pt'), s = d.rows[0].st, id = (n) => s.members.find((m) => m.name === n).member_id, t5 = s.tables.find((t) => t.label === '卓5');
      t5.session_id = '00000000-0000-4000-8000-00000000c012';
      const sw = (o) => JSON.parse(JSON.stringify(o).split(id('山田')).join('#Y#').split(id('伊藤')).join(id('山田')).split('#Y#').join(id('伊藤')));
      s.tables = s.tables.map((t) => (t.table_id === t5.table_id ? sw(t) : t)); s.hanchans = s.hanchans.map((h) => (h.table_id === t5.table_id ? sw(h) : h));
      pg = await go(d, LB);
      ok('T21 同率＝同じ順位・0 は符号なし・割り切れない数は四捨五入', canon([...(await rankNames(pg))].sort()) === canon(['1山田', '1鈴木', '3佐藤', '4伊藤', '5高橋']) && canon(await col(pg, 3)) === canon(['+50.00', '+50.00', '0.00', '−23.33', '−26.67']), [await rankNames(pg), await col(pg, 3)]);
    });
    // T17d 数が大きすぎる（lib の点を null にして写す）＝表も人の頁も数を出さず赤の箱（精算 A18 と同じ字）
    await step('T17d', async () => {
      fixLib = { file: 'lib/my-stats.mjs', from: "(v.rate === null ? 0 : mulS(pt10, v.rate / 10))", to: "(v.rate === null ? 0 : null)" };
      try {
        const pg = await open('T17d', [FX.ra]);
        ok('T17d 本画面＝赤の箱「数が大きすぎて計算できません」・順位表は出さない', (await txt(pg, '.card.s-rank #sBig b')) === '数が大きすぎて計算できません' && !(await has(pg, '#sRank')), await all(pg));
        const pg2 = await open('T17e', [FX.ra], null, '/senseki.html?sk=m%20');
        await pg2.waitForSelector('.s-grp, #sEmpty');
        ok('T17d 人の頁＝赤の箱・大きい数は出さない', (await txt(pg2, '.s-grp #sBig b')) === '数が大きすぎて計算できません' && !(await has(pg2, '.s-big')), await all(pg2));
      } finally { fixLib = null; }
    });
  } finally { for (const c of ctxs) await c.close(); }
  return { pass, fail, bad };
}

const GS = 'js/gamen-senseki.mjs';
const MUT = [
  { file: GS, from: '<th>ポイント</th></tr></thead>', to: '<th></th></tr></thead>', name: 'HOMEHIST-B 何の額かを列の頭に書かない（T20）', only: 'T20' },
  { file: GS, from: "+ '&rk=1&m=' + rkM);", to: "+ '&rk=1');", name: 'HOMEHIST-B 行の URL に月を運ばない（T20）', only: 'T20' },
  { file: GS, from: "history.replaceState(null, '', '/senseki.html?rireki=1&m=' + rkM);", to: "", name: 'HOMEHIST-B 選んだ月を URL に残さない（T20）', only: 'T20' },
  { file: GS, from: "if (rkM !== 'all' && String(w.date).slice(0, 7) !== rkM) continue;", to: "", name: 'HOMEHIST-B 月で絞らない（T20）', only: 'T20' },
  { file: GS, from: "w.unit === 'pt' ? fmtV(w.v) + 'pt' : fmtMoney(w.v)", to: "fmtMoney(w.v)", name: 'HOMEHIST-B レート無しの額を点で書く（T20）', only: 'T20' },
  { file: GS, from: "leagues.set(l.league_id, { label: leagueLabel(l),", to: "leagues.set(l.league_id, { label: l.name || '?',", name: 'リーグの札に作った日時を付けない（3s）', only: 'T12' },
  { file: GS, from: "return at ? nm + '（作った ' + at + '）' : nm;", to: "return nm + '（作った ' + at + '）';", name: '作った日時が無い／読めない時も（作った ）を付ける（3s）', only: 'T12' },
  { file: GS, from: "return (v > 0 ? '+' : minus) + s;", to: "return (v > 0 ? '' : minus) + s;", name: '＋の印を落とす（pt）', only: 'T17' },
  { file: GS, from: "h += '<span class=\"s-sp\"></span><button", to: "h += '<button", name: '［リーグ］を右端に寄せない（12-04 夜）', only: 'T1' },
  { file: GS, from: "const res = view(mainF());", to: "const res = view({ ...mainF(), rate: -1 });", name: '人の頁で絞りが崩れる（12-04 夜）', only: 'T13' },
  { file: GS, from: "const onOf = (g, k) => !!(g.on && g.on[k]) || cntOf(g, k) !== 0;", to: "const onOf = (g, k) => cntOf(g, k) !== 0;", name: 'ルールでなく数で決める（5t §3）', only: 'T16' },
  { file: GS, from: "players = b.dataset.v === 'all' || b.dataset.v === '4y' ? b.dataset.v : Number(b.dataset.v); draw({});", to: "draw({});", name: '組の札を押しても替わらない（5s）', only: 'T14' },
  { file: GS, from: "const gOf = (groups) => (players === 'all' ? mergeGroups(groups) : groups[players]);", to: "const gOf = (groups) => groups[players === 'all' ? 4 : players];", name: '全体で組を足さない（5t §1）', only: 'T14' },
  { file: GS, from: "{ league: lgPick }, 'sRank', lgPick) || emptyP();", to: "{ league: lgPick }, 'sRank', lgPick) + ch.rate.map(([r, lb]) => lgCard(lb, { league: lgPick, rate: r }, null, lgPick)).join('') || emptyP();", name: 'リーグを選んだ時にレートで分ける（5t §2）', only: 'T12' },
  { file: GS, from: "let h = ctlHtml(ch);", to: "let h = person === null ? ctlHtml(ch) : '';", name: '人の頁に上の1行を出さない（5s）', only: 'T2' },
  { file: GS, from: "if (!res.more) break;", to: 'break;', name: '1頁目で止める', only: 'T5' },
  { file: GS, from: "...(at ? { at } : {})", to: '', name: 'at を渡さない', only: 'T5' },
  { file: GS, from: "$('sRetry').onclick = () => loadAll();", to: "$('sRetry').onclick = () => {};", name: '［もう一度］が読み直さない', only: 'T6' },
  { file: GS, from: 'filterObj({ ...baseF(), rate: r })', to: 'filterObj(baseF())', name: '人の頁のレート別でレートを絞らない', only: 'T9' },
  { file: GS, from: "ratePick = v === '' ? undefined : v === 'none' ? null : Number(v);", to: "void v;", name: 'RATEMONEY ▾で選んでも効かない', only: 'T9' },
  { file: GS, from: "{ ...baseF(), rate: ratePick }", to: "baseF()", name: 'RATEMONEY 選んだレートで絞らない', only: 'T9' },
  { file: GS, from: "cs.length >= 2 ?", to: "cs.length >= 9 ?", name: 'RATEMONEY ▾を出さない', only: 'T9' },
  { file: GS, from: "if (lgView || ratePick !== undefined || !ch.rate.length) return '';", to: "if (lgView || !ch.rate.length) return '';", name: 'RATEMONEY 1つのレートから来た人の頁にもレート別', only: 'T9' },
  { file: GS, from: "if (rows.reduce((a, y) => a + (y.g.rated || 0), 0) === 0) {", to: "if (true) {", name: 'RATEMONEY いつも pt で見せる', only: 'T1' },
  { file: GS, from: "if (rows.reduce((a, y) => a + (y.g.rated || 0), 0) === 0) {", to: "if (false) {", name: 'RATEMONEY レート無しだけでも点で見せる', only: 'T17' },
  { file: GS, from: "export const fmtMoney = (v) => (v > 0 ? '+'", to: "export const fmtMoney = (v) => (v > 0 ? ''", name: 'RATEMONEY 点の＋を落とす', only: 'T1' },
  { file: GS, from: "Math.abs(v).toLocaleString('ja-JP')", to: "String(Math.abs(v))", name: 'RATEMONEY 点に3桁区切りを付けない', only: 'T1' },
  { file: GS, from: "fmtU(x.myV, mode)", to: "fmtU(x.myPt10, mode)", name: 'RATEMONEY 相手ごとに pt を点の字で出す', only: 'T1' },
  { file: GS, from: "fmtU(r.v, mode) + ' ›</td>", to: "fmtV(r.v) + ' ›</td>", name: 'RATEMONEY 履歴を pt の字で出す', only: 'T1' },
  { file: GS, from: "fmtU(g.v, mode) + '</b>", to: "fmtV(g.v) + '</b>", name: 'RATEMONEY 人の頁の大きい数を pt の字で出す', only: 'T1' },
  { file: GS, from: "const unit = mode === 'rate' ? '合計' : 'pt ';", to: "const unit = 'pt ';", name: 'RATEMONEY 移り変わりの題を pt のまま', only: 'T1' },
  { file: GS, from: "(r === null ? 'pt' : '')", to: "''", name: 'RATEMONEY レート別のレート無しの行に pt を付けない', only: 'T17b' },
  { file: GS, from: "const md0 = r === null ? 'pt' : 'rate';", to: "const md0 = 'rate';", name: 'RATEMONEY レート別のレート無しの行を点で数える', only: 'T17b' },
  { file: GS, from: "const big = rows.some((y) => y.g.v === null);", to: "const big = false;", name: 'RATEMONEY 大きすぎでも表を出す', only: 'T17d' },
  { file: GS, from: "if (g.v === null || g.trend.some((t) => t.sum === null) || g.vs.some((v) => v.myV === null) || hl.some((r) => r.v === null) || rate === null) return", to: "if (false) return", name: 'RATEMONEY 人の頁で大きすぎでも数を出す', only: 'T17d' },
  { file: GS, from: "r.rows.some((y) => y.x.key === k)", to: "false", name: 'RATEMONEY ?sk= の人を view で探さない', only: 'T10b' },
  { file: GS, from: "filt.period = e.target.value === '' ? undefined : e.target.value;", to: 'void 0;', name: '月を選んでも効かない（5s）', only: 'T9' },
  { file: GS, from: "lgView = !lgView; lgPick = undefined;", to: "lgView = !lgView;", name: '［リーグ］を戻しても選んだリーグを覚えている（5s）', only: 'T12' },
  { file: GS, from: "lgPick = e.target.value === '' ? undefined : e.target.value;", to: "lgPick = undefined;", name: 'リーグを選んでも効かない（5s）', only: 'T12' },
  { file: GS, from: "lgCard('リーグ全体', { inLeague: true }, 'sRank')", to: "lgCard('リーグ全体', {}, 'sRank')", name: 'リーグ全体にリーグ無しの対局も入れる（5s）', only: 'T15' },
  { file: GS, from: "(lgPick === undefined ? { inLeague: true } : pickF(lgPick))", to: "(lgPick === undefined ? {} : pickF(lgPick))", name: '組の数でリーグ全体を絞らない（5s）', only: 'T15' },
  { file: GS, from: "(keys.length ? '<small class=\"s-cnt\">' + cntText(y.g, keys) + '</small>' : '')", to: "''", name: '名の下の数を出さない（5s）', only: 'T1' },
  { file: GS, from: "rows.some((y) => onOf(y.g, k))", to: "rows.every((y) => cntOf(y.g, k) !== 0)", name: '0の人がいると数の項目を落とす（5s）', only: 'T1' },
  { file: GS, from: "const sgn = (n) => (n > 0 ? '+' : n < 0 ? minus : '') + Math.abs(n);", to: "const sgn = (n) => String(Math.abs(n));", name: '枚の±を落とす（5s）', only: 'T1' },
  { file: GS, from: "f.from = filt.period + '-01';", to: "f.from = '2099-01-01';", name: '期間の始めを違える', only: 'T9' },
  { file: GS, from: "'&view=1&sid=' + e(r.session_id) + '&tid='", to: "'&view=1&tid='", name: 'HISTVIEW 履歴の URL に sid を入れない', only: 'T10' },
  { file: GS, from: "(r.league_id ? '&league=' + e(r.league_id) : '')", to: "''", name: 'HISTVIEW リーグの行に league を付けない', only: 'T10' },
  { file: GS, from: "location.href = tr.dataset.go; }; // HISTVIEW §3", to: "}; // HISTVIEW §3", name: 'HISTVIEW 行を押しても行かない', only: 'T10' },
  { file: GS, from: "+ (hs ? '&hs=' + e(hs) : '');", to: ";", name: 'HISTMINE 履歴の URL に hs（その人の半荘）を付けない', only: 'T10' },
  { file: GS, from: "(r.games || []).map((x) => x.hanchan_id)", to: "(r.games || []).slice(1).map((x) => x.hanchan_id)", name: 'HISTMINE hs の半荘が1つ欠ける', only: 'T10' },
  { file: GS, from: "if (SK0 !== null) {", to: "if (false) {", name: 'HISTVIEW ?sk= を読まない', only: 'T10b' },
  { file: GS, from: "failHtml(res.err === 'newer')", to: 'failHtml(false)', name: 'newer を読めないと同じに', only: 'T11' },
  { file: GS, from: "if (res && res.err === 'mj_session') { relogin(() => loadAll()); return; }", to: '', name: 'mj_session でログインを出さない', only: 'T8' },
  { file: GS, from: "(val(a, sort.col) - val(b, sort.col)) * sort.dir", to: "(val(b, sort.col) - val(a, sort.col)) * sort.dir", name: '順位表を逆の向きに並べる（見せ方 v1）', only: 'T1' },
  { file: GS, from: "const list = rows.slice().sort(", to: "const list = rows.slice(0, 1).sort(", name: '順位表に1人だけ出す（見せ方 v1）', only: 'T1' },
  { file: GS, from: "data-person=\"' + esc(y.x.key) + '\"", to: "data-person=\"' + esc(y.x.key) + 'x\"", name: '行の鍵を名の key にしない（見せ方 v1）', only: 'T1' },
  { file: GS, from: "(openAcc.has(k) ? ' open' : '')", to: "' open'", name: '見出しを開いたまま出す（見せ方 v1）', only: 'T1' },
  { file: GS, from: "else h += personHtml(P.x, P.g, mode, ch);", to: "else h += section(ch, res) + personHtml(P.x, P.g, mode, ch);", name: '人の頁にも順位表を出す（見せ方 v1）', only: 'T1' },
  { file: GS, from: "if (i === 0 || k !== prev) rk = i + 1;", to: "rk = i + 1;", name: '同じ数でも順位を分ける（見せ方 v1）', only: 'T3' },
  { file: GS, from: "sort = now !== 'none' ? { col: c, dir: now === 'descending' ? 1 : -1 } : { col: c, dir: SORT_DIR[c] };", to: 'void 0;', name: '見出しを押しても並べ替えない（見せ方 v1）', only: 'T3' },
  { file: GS, from: "person = null; draw({});", to: "draw({});", name: '戻っても人の頁のまま（見せ方 v1）', only: 'T13' },
  { file: GS, from: "if (!g.vs.length) return '';", to: "return '';", name: '相性を出さない', only: 'T1' },
  { file: GS, from: "if (ids.length >= 2 && !done.has(x.name))", to: "if (false)", name: 'L2 まとめの行を出さない', only: 'T12' },
  { file: GS, from: "{ leagues: (curLg.find(([id]) => id === v) || [0, 0, []])[2] }", to: "{ leagues: [(curLg.find(([id]) => id === v) || [0, 0, []])[2][0]] }", name: 'L2 まとめを一番新しい1つだけで数える', only: 'T12' },
  { file: GS, from: "for (const id of g[2]) h += lgCard", to: "for (const id of []) h += lgCard", name: 'L2 まとめで各リーグの表を出さない', only: 'T12' },
  { file: GS, from: "let h = lgCard(g[1], { leagues: g[2] }, 'sRank');", to: "let h = lgCard(g[1], { leagues: g[2] }, 'sRank', g[2][0]);", name: 'L2 まとめの表に［内容］を付ける', only: 'T12' },
  { file: GS, from: " lgBy.set(l.league_id, l.rank_by);", to: "", name: 'RKAVG 順位の決め方を読まない（T21）', only: 'T21' },
  { file: GS, from: "const colsOf = (by) => (by === 'avg_pt' ? COLS_AP : COLS);", to: "const colsOf = (by) => COLS;", name: 'RKAVG 列を平均pt に替えない（T21）', only: 'T21' },
  { file: GS, from: "a.length && a.every((id) => lgBy.get(id) === b) ? b : undefined", to: "b", name: 'RKAVG まとめで決め方が混ざっても平均pt（T21）', only: 'T21' },
  { file: GS, from: "c === 'ap' ? y.g.pt10 / y.g.n :", to: "c === 'ap' ? y.g.pt10 :", name: 'RKAVG 平均でなく合計で並べる（T21）', only: 'T21' },
  { file: GS, from: "by === 'avg_rank' ? { col: 'avg', dir: 1 } : ", to: "", name: 'RKAVG 平均順位のリーグを合計で並べる（T21）', only: 'T21' },
];

(async () => {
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
