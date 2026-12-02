// mochi 画面の自己確認（mochi_sadame v4.7 §4・§6・§9-1＝対局前の得点の［▾］・欄・入れた後の3か所）。node gamen_mochi-e2e.cjs <作業木> [--self] [--chromium]
'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
const pw = require('playwright');
const ROOT = path.resolve(process.argv[2]);
const SELF = process.argv.includes('--self'), CR = process.argv.includes('--chromium');
const MT = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
// rate＝卓のレート（数か null）・closed＝終えた部屋
const H = `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/css/app.css"><link rel="stylesheet" href="/css/gamen.css"><div id="app"></div>
<script type="module">
import { mountRoom } from '/js/gamen-room.mjs';
import { emptyState, applyOps } from '/lib/room-state.mjs';
import { defaultRules } from '/lib/rules.mjs';
const p = new URLSearchParams(location.search);
const rate = p.get('rate') === 'null' ? null : Number(p.get('rate'));
const R = { ...defaultRules(4), rate, chip_pt10: null, shugi_pt10: null, tobi: false };
const st = emptyState(); st.rules = R;
const ops = [
  { op: 'member_add', member_id: 'm1', name: '山田' }, { op: 'member_add', member_id: 'm2', name: '鈴木' },
  { op: 'member_add', member_id: 'm3', name: '佐藤' }, { op: 'member_add', member_id: 'm4', name: '高橋' },
  { op: 'session_add', session_id: 's1', date: '2026-12-01', rate },
  { op: 'table_add', table_id: 't1', session_id: 's1', label: '卓1' },
];
// 4c：pre=1＝半荘0の卓に 佐藤→山田 の順で対局前の得点（行の順が席の順と違う）
if (p.get('pre') === '1') ops.push({ op: 'extra_set', table_id: 't1', member_id: 'm3', kind: 'mochi', value: 50, base_version: 0 }, { op: 'extra_set', table_id: 't1', member_id: 'm1', kind: 'mochi', value: -50, base_version: 0 });
const r = applyOps(st, ops, { roomRules: R, now: '2026-12-01T00:00:00Z' });
if (!r.ok) document.body.dataset.err = JSON.stringify(r.res || r);
localStorage.clear();
if (r.ok) {
  r.state.tables[0].seats = ['m1', 'm2', 'm3', 'm4'];
  localStorage.setItem('mj-room:u1:r1', JSON.stringify(r.state));
  localStorage.setItem('mj-outbox:u1:r1', '[]');
  localStorage.setItem('mj-synced:u1:r1', '1');
}
mountRoom(document.getElementById('app'), { me: { id: 'u1' }, room: { room_id: 'r1', rules: R, closed: p.get('closed') === '1' }, showShare() {}, bar() {}, page: 'room' });
document.body.dataset.ready = '1';
</script>`;
let mutate = null;
const srv = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]);
  if (u === '/__h.html') { r.writeHead(200, { 'content-type': MT['.html'] }); r.end(H); return; }
  const f = path.join(ROOT, u.replace(/^\/+/, ''));
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { r.writeHead(404); r.end(); return; }
  let b = fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
  if (mutate && f.endsWith(mutate.file)) { if (!b.includes(mutate.from)) { console.log('✗ 壊しの字が無い ' + mutate.from); process.exit(2); } b = b.replace(mutate.from, mutate.to); }
  r.writeHead(200, { 'content-type': MT[path.extname(f)] || 'text/plain' }); r.end(b);
});
async function run(br, port) {
  let pass = 0, fail = 0; const bad = [];
  const ok = (name, c, info) => { if (c) pass++; else { fail++; bad.push(name + (info !== undefined ? '  ' + JSON.stringify(info) : '')); } };
  const ctx = await br.newContext({ viewport: { width: 390, height: 844 } });
  const pg = await ctx.newPage(); pg.setDefaultTimeout(SELF ? 4000 : 30000);
  const open = async (qs) => {
    await pg.goto(`http://127.0.0.1:${port}/__h.html?${qs}`); await pg.waitForSelector('body[data-ready="1"]');
    const e = await pg.getAttribute('body', 'data-err'); if (e) throw new Error('台の op が弾かれた ' + e);
  };
  const txt = (s) => pg.textContent(s).catch(() => null);
  const val = (s) => pg.inputValue(s).catch(() => null);
  // 鍵盤で打つ（箱を押して鍵を順に）
  const type = async (sel, keys) => { await pg.click(sel); for (const k of keys) await pg.click('#mKp [data-kp="' + k + '"]'); };
  const big = (nm) => pg.$$eval('.r-w', (ws, n) => { const w = ws.find((x) => x.querySelector('.r-w-name')?.textContent === n); return w ? w.querySelector('.r-w-big')?.textContent : null; }, nm);
  const sepLine = (nm) => pg.$$eval('.r-w', (ws, n) => { const w = ws.find((x) => x.querySelector('.r-w-name')?.textContent === n); const l = w && w.querySelector('.r-w-mochi'); return l ? l.textContent : null; }, nm);
  const rowCell = (i) => pg.$$eval('#rMochiRow td b', (bs, j) => (bs[j] ? bs[j].textContent : null), i);
  const keiCell = (i) => pg.$$eval('.r-hyou tfoot td b', (bs, j) => (bs[j] ? bs[j].textContent : null), i);
  const outOps = () => pg.evaluate(() => JSON.parse(localStorage.getItem('mj-outbox:u1:r1') || '[]').flatMap((g) => g.ops));
  const fill3 = async () => { // 山田 +30.5・鈴木 −10.2・佐藤 −20.3（高橋 0）
    await type('[data-mo="m1"]', ['3', '0', 'dot', '5']);
    await type('[data-mo="m2"]', ['neg', '1', '0', 'dot', '2']);
    await type('[data-mo="m3"]', ['neg', '2', '0', 'dot', '3']);
  };
  try {
    // M1 普段＝小さい［対局前の得点 ▾］だけ・欄も表の行も無い
    await open('rate=50');
    ok('M1 ▾ の字', (await txt('#rMochiTg')) === '対局前の得点 ▾', await txt('#rMochiTg'));
    ok('M1 閉じている（欄なし）', (await pg.$('#rMochi')) === null);
    ok('M1 対局前の得点の行なし', (await pg.$('#rMochiRow')) === null);
    // M2 開く＝名簿の4人の欄・レートの既定＝今の卓のレート 50（§9-1）・✓ 合計 0
    await pg.click('#rMochiTg');
    ok('M2 名簿の4人の欄', (await pg.$$('#rMochi [data-mo]')).length === 4);
    ok('M2 レートの既定＝卓のレート 50', (await val('#mRate')) === '50', await val('#mRate'));
    ok('M2 ✓ 合計 0', (await txt('#mSum')) === '✓ 合計 0', await txt('#mSum'));
    ok('M2 4b 窓に説明の行（.r-hint）なし（OK の絵 e7）', (await pg.$('#rMochi .r-hint')) === null, await pg.$$eval('#rMochi .r-hint', (ps) => ps.map((p) => p.textContent)));
    // M3 打つ→［入れる］＝閉じる・表の一番上の行・計・窓の大きい数（30.5pt×50＝1,525）・組に extra_set 3つ＋mochi_rate 50
    await fill3();
    ok('M3 打った後も ✓ 合計 0', (await txt('#mSum')) === '✓ 合計 0', await txt('#mSum'));
    await pg.click('#rMochiGo');
    ok('M3 入れたら閉じる', (await pg.$('#rMochi')) === null);
    ok('M3 表の一番上の行 山田 +30.5', (await rowCell(0)) === '+30.5', await rowCell(0));
    ok('M3 計 山田 +30.5・鈴木 −10.2', (await keiCell(0)) === '+30.5' && (await keiCell(1)) === '−10.2', [await keiCell(0), await keiCell(1)]);
    ok('M3 窓の大きい数 山田 +1,525', (await big('山田')) === '+1,525', await big('山田'));
    ok('M3 ✓ の行に「対局前の得点の合計 0」', ((await txt('.r-check')) || '').includes('対局前の得点の合計 0'), await txt('.r-check'));
    const o3 = await outOps();
    ok('M3 送る組＝extra_set mochi 3つ＋mochi_rate 50', o3.filter((o) => o.op === 'extra_set' && o.kind === 'mochi').length === 3 && o3.some((o) => o.op === 'mochi_rate' && o.rate === 50 && o.base_version === 1), o3);
    // M4 開き直す＝今の値・合わない数で入れる＝止めの字（入れられる）
    await pg.click('#rMochiTg');
    ok('M4 開き直すと今の値 30.5', (await val('[data-mo="m1"]')) === '30.5', await val('[data-mo="m1"]'));
    await type('[data-mo="m1"]', ['4', '0']);
    ok('M4 欄の合計違い +9.5', (await txt('#mSum')) === '合計が +9.5 pt 合いません', await txt('#mSum'));
    await pg.click('#rMochiGo');
    ok('M4 ✓ の行が止めの字', ((await txt('.r-check.bad')) || '').includes('対局前の得点の合計が +9.5 pt 合いません'), await txt('.r-check'));
    // M5 卓のレートなし＝窓の大きい数に足さず別の行（pt）・レートの既定は空
    await open('rate=null');
    await pg.click('#rMochiTg');
    ok('M5 レートの既定＝空（卓が null）', (await val('#mRate')) === '', await val('#mRate'));
    await fill3();
    await pg.click('#rMochiGo');
    ok('M5 窓の別の行 山田 +30.5pt', ((await sepLine('山田')) || '').includes('+30.5pt'), await sepLine('山田'));
    ok('M5 窓の大きい数は半荘の pt だけ（0）', ((await big('山田')) || '').startsWith('0'), await big('山田'));
    ok('M5 mochi_rate は書かない（null のまま）', !(await outOps()).some((o) => o.op === 'mochi_rate'), await outOps());
    // M6 ［＋名前］＝名簿に足して欄が出る・打ちかけの値は残る
    await open('rate=50');
    await pg.click('#rMochiTg');
    await type('[data-mo="m1"]', ['7']);
    await pg.click('#rMochiAdd');
    await pg.fill('#rMochiNm', '伊藤');
    await pg.click('#rMochiNmGo');
    ok('M6 足した人の欄（5人）', (await pg.$$('#rMochi [data-mo]')).length === 5);
    ok('M6 打ちかけの値が残る', (await val('[data-mo="m1"]')) === '7', await val('[data-mo="m1"]'));
    // M8（4c）半荘0の卓で対局前の得点の行が 佐藤→山田 の順でも、表の列は窓と同じ卓の席の順（山田・佐藤）
    await open('rate=50&pre=1');
    const th8 = await pg.$$eval('.r-hyou thead th', (ts) => ts.slice(1).map((t) => t.textContent));
    const w8 = await pg.$$eval('.r-w .r-w-name', (ns) => ns.map((n) => n.textContent));
    ok('M8 表の列＝窓の順（山田・佐藤）', JSON.stringify(th8) === JSON.stringify(['山田', '佐藤']) && JSON.stringify(w8.filter((n) => th8.includes(n))) === JSON.stringify(th8), { th8, w8 });
    // M7 終えた部屋＝開くだけ・［入れる］なし・欄は押せない
    await open('rate=50&closed=1');
    await pg.click('#rMochiTg');
    ok('M7 終えた部屋に［入れる］なし', (await pg.$('#rMochiGo')) === null);
    ok('M7 欄は押せない', await pg.$eval('[data-mo="m1"]', (x) => x.disabled).catch(() => false));
  } catch (e) { fail++; bad.push('例外 ' + String(e.message).split('\n')[0]); }
  await ctx.close();
  return { pass, fail, bad };
}
(async () => {
  await new Promise((s) => srv.listen(0, '127.0.0.1', s));
  const port = srv.address().port;
  const br = await (CR ? pw.chromium : pw.webkit).launch();
  if (!SELF) {
    const r = await run(br, port);
    console.log(r.bad.map((b) => '✗ ' + b).join('\n'));
    console.log(`mochi-e2e ${CR ? 'Chromium' : 'WebKit'}: ${r.pass} passed, ${r.fail} failed`);
    await br.close(); srv.close(); process.exit(r.fail ? 1 : 0);
  }
  const F = 'js/gamen-room.mjs';
  const W = [
    ['半荘0の卓の表の列を行の順のまま（4c）', F, 'const ppl = tablePpl(v);', 'const ppl = v.people;'],
    ['▾ を出さない', F, "    if (!lt) return '';\n    const bar =", "    if (true) return '';\n    const bar ="],
    ['計に対局前の得点を足さない', F, 't + (mo[m] || 0) : t;', 't : t;'],
    ['レートを書かない', F, 'if (rate !== lt.mochi_rate) ops.push', 'if (false) ops.push'],
    ['合計違いを ✓ の行に出さない', F, 'v.mochiSum !== 0) bad.push', 'v.mochiSum !== 0 && false) bad.push'],
    ['窓の別の行を出さない', F, 'if (w.mochiSep) h +=', 'if (false) h +='],
    ['レートの既定を卓から取らない', F, 'const r0 = any ? lt.mochi_rate : tableView(st, lt.table_id).rate;', 'const r0 = null;'],
    ['終えた部屋でも入れられる', F, 'const mochiCan = (lt) => !writeBlocked() && mochiKeys(lt);', 'const mochiCan = (lt) => mochiKeys(lt);'],
    ['名前を足すと打ちかけを捨てる', F, 'mochiForm.adding = null; mochiMsg = null; render();', 'mochiForm = null; mochiMsg = null; render();'],
    ['4b 窓に説明の行を戻す', F, '    h += mochiSumText(); // 総当たり2 4b', "    h += '<p class=\"r-hint\">レートの欄が空＝レートなし（pt だけ）</p>'; h += mochiSumText(); // 総当たり2 4b"],
  ];
  let red = 0;
  for (const [nm, file, from, to] of W) {
    mutate = { file: file.replace(/\//g, path.sep), from, to };
    const r = await run(br, port);
    console.log((r.fail ? '✓ 赤 ' : '✗ 緑のまま ') + nm + '（' + r.fail + '）' + (r.fail ? '  例: ' + r.bad[0] : ''));
    if (r.fail) red++;
  }
  console.log(`mochi-e2e self: ${red}/${W.length} 赤`);
  await br.close(); srv.close(); process.exit(red === W.length && W.length ? 0 : 1);
})();
