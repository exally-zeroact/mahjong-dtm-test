// TBLPPL（12-07 司さん）：3人→4人3打ちで4人目を足すと、対局の頁の表だけ3列のままだった＝表の列に席の人を足す・足した列と計は「—」（NaN を出さない）。node gamen_tblppl-e2e.cjs <作業木> [--self] [--chromium]
const http = require('http'), fs = require('fs'), path = require('path');
const pw = require('playwright');
const ROOT = path.resolve(process.argv[2]);
const SELF = process.argv.includes('--self');
const MT = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
const H = `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/css/app.css"><link rel="stylesheet" href="/css/gamen.css"><div id="app"></div>
<script type="module">
import { mountRoom } from '/js/gamen-room.mjs';
import { emptyState, applyOps } from '/lib/room-state.mjs';
import { defaultRules, rulesOk } from '/lib/rules.mjs';
const c = new URLSearchParams(location.search).get('c');
const R3 = rulesOk({ ...defaultRules(3), rate: 50, chip_pt10: null, shugi_pt10: null, tobi: false }).rules;
const R4 = rulesOk({ ...defaultRules(4), rate: 50, chip_pt10: null, shugi_pt10: null, tobi: false }).rules;
const R4y = rulesOk({ ...R4, yon3: true }).rules;
const R = c === 'B' || c === 'C' ? R4 : R3;
const T2 = '00000000-0000-4000-8000-000000000002';
let st = emptyState(); st.rules = R;
const ops = [
  { op: 'member_add', member_id: 'm1', name: '山田' }, { op: 'member_add', member_id: 'm2', name: '鈴木' },
  { op: 'member_add', member_id: 'm3', name: '佐藤' }, { op: 'member_add', member_id: 'm4', name: 'ひびき' },
  { op: 'session_add', session_id: 's1', date: '2026-12-07', rate: 50 },
  { op: 'table_add', table_id: 't1', session_id: 's1', label: '卓1' },
];
const S3 = R3.start_pts, S4 = R4.start_pts;
if (c === 'A') ops.push({ op: 'table_seats', table_id: 't1', seats: ['m1', 'm2', 'm3'] }, { op: 'hanchan_start', hanchan_id: 'h1', table_id: 't1', seats: ['m1', 'm2', 'm3'], cells: [S3 + 10000, S3, S3 - 10000] });
else ops.push({ op: 'table_seats', table_id: 't1', seats: ['m1', 'm2', 'm3', 'm4'] }, { op: 'hanchan_start', hanchan_id: 'h1', table_id: 't1', seats: ['m1', 'm2', 'm3', 'm4'], cells: [S4 + 20000, S4 + 10000, S4 - 10000, S4 - 20000] });
let r = applyOps(st, ops, { roomRules: R, now: '2026-12-07T00:00:00Z' });
if (!r.ok) document.body.dataset.err = 'a ' + JSON.stringify(r.res || r);
if (c === 'A' || c === 'B') {
  const nr = c === 'A' ? R4y : R3, ns = c === 'A' ? ['m1', 'm2', 'm3', 'm4'] : ['m1', 'm2', 'm3'];
  const r2 = applyOps(r.state, [{ op: 'table_rules', table_id: 't1', new_table_id: T2, rules: nr }], { roomRules: R, now: '2026-12-07T01:00:00Z', direct: true });
  if (!r2.ok) document.body.dataset.err = 'b ' + JSON.stringify(r2.res || r2);
  r = applyOps(r2.state, [{ op: 'table_seats', table_id: T2, seats: ns }], { roomRules: R, now: '2026-12-07T01:00:01Z' });
  if (!r.ok) document.body.dataset.err = 'c ' + JSON.stringify(r.res || r);
}
localStorage.setItem('mj-room:u1:r1', JSON.stringify(r.state));
localStorage.setItem('mj-outbox:u1:r1', '[]');
localStorage.setItem('mj-synced:u1:r1', '1');
mountRoom(document.getElementById('app'), { me: { id: 'u1' }, room: { room_id: 'r1', rules: R }, showShare() {}, bar() {}, page: 'room' });
document.body.dataset.ready = '1';
</script>`;
let mutate = null;
const mk = (root) => http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]);
  if (u === '/__h.html') { r.writeHead(200, { 'content-type': MT['.html'] }); r.end(H); return; }
  const f = path.join(root, u.replace(/^\/+/, ''));
  if (!f.startsWith(root) || !fs.existsSync(f)) { r.writeHead(404); r.end(); return; }
  let b = fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
  if (mutate && f.endsWith(mutate.file)) { if (!b.includes(mutate.from)) { console.log('✗ 壊しの字が無い ' + mutate.from); process.exit(2); } b = b.replace(mutate.from, mutate.to); }
  r.writeHead(200, { 'content-type': MT[path.extname(f)] || 'text/plain' }); r.end(b);
});
const srv = mk(ROOT);
async function run(br, port) {
  let pass = 0, fail = 0; const bad = [];
  const ok = (name, c, info) => { if (c) pass++; else { fail++; bad.push(name + (info !== undefined ? '  ' + JSON.stringify(info) : '')); } };
  const open = async (c) => { const ctx = await br.newContext({ viewport: { width: 390, height: 844 } }); const pg = await ctx.newPage(); pg.setDefaultTimeout(SELF ? 4000 : 30000); await pg.goto(`http://127.0.0.1:${port}/__h.html?c=${c}`); await pg.waitForSelector('body[data-ready="1"]', { state: 'attached' }); await pg.waitForSelector('.r-hyou', { state: 'attached' }); return { pg, ctx }; };
  const hyou = (pg) => pg.evaluate(() => {
    const T = document.querySelector('.r-hyou'); const tx = (e) => e.textContent.trim();
    return { head: [...T.querySelectorAll('thead th')].slice(1).map(tx), row1: [...T.querySelectorAll('tbody tr:not(.r-late):not(.r-why):not(.r-mochi)')][0] ? [...[...T.querySelectorAll('tbody tr:not(.r-late):not(.r-why):not(.r-mochi)')][0].querySelectorAll('td')].map((e) => tx(e.querySelector('b') || e)) : [], kei: [...T.querySelectorAll('tfoot td')].map(tx), all: T.textContent, wins: [...document.querySelectorAll('.r-w-name')].map(tx) };
  });
  try {
    // A 3人 1本 → 4人3打ち → ひびきを足す＝表も4列・ひびきの列と計は「—」・NaN なし・窓と同じ人
    { const { pg, ctx } = await open('A'); const err = await pg.evaluate(() => document.body.dataset.err);
      ok('A 門を通る', !err, err); const x = await hyou(pg);
      ok('A 表の名前が4列（山田・鈴木・佐藤・ひびき）', x.head.join('|') === '山田|鈴木|佐藤|ひびき', x.head);
      ok('A 1回目のひびきは「—」', x.row1.length === 4 && x.row1[3] === '—' && x.row1[0].startsWith('+'), x.row1);
      ok('A 計のひびきは「—」・他3人はそのまま', x.kei.length === 4 && x.kei[3] === '—' && x.kei.slice(0, 3).join('|') === x.row1.slice(0, 3).join('|'), x.kei);
      ok('A 表に NaN なし', !/NaN|undefined/.test(x.all), x.all);
      ok('A 窓の人と表の人が同じ', x.wins.slice().sort().join() === x.head.slice().sort().join(), [x.wins, x.head]);
      await ctx.close(); }
    // B 4人 1本 → 3人（ひびきを外す）＝前の点のあるひびきの列は残る
    { const { pg, ctx } = await open('B'); const err = await pg.evaluate(() => document.body.dataset.err);
      ok('B 門を通る', !err, err); const x = await hyou(pg);
      ok('B 表の名前が4列のまま', x.head.join('|') === '山田|鈴木|佐藤|ひびき', x.head);
      ok('B ひびきの計は前の点のまま', x.kei[3] && x.kei[3] !== '—' && /^−/.test(x.kei[3]), x.kei);
      ok('B 表に NaN なし', !/NaN|undefined/.test(x.all), x.all);
      await ctx.close(); }
    // C 区切りなし 4人 1本＝今まで通り4列・計は数
    { const { pg, ctx } = await open('C'); const x = await hyou(pg);
      ok('C 4列・計は全部数', x.head.length === 4 && x.kei.every((k) => /^[+−]?\d+\.\d$/.test(k)), [x.head, x.kei]);
      await ctx.close(); }
  } catch (e) { fail++; bad.push('例外 ' + String(e.message).split('\n')[0]); }
  return { pass, fail, bad };
}
(async () => {
  await new Promise((s) => srv.listen(0, '127.0.0.1', s));
  const port = srv.address().port;
  const br = await (process.argv.includes('--chromium') ? pw.chromium : pw.webkit).launch();
  if (!SELF) {
    const r = await run(br, port);
    if (r.bad.length) console.log(r.bad.map((b) => '✗ ' + b).join('\n'));
    console.log(`tblppl-e2e: ${r.pass} passed, ${r.fail} failed`);
    await br.close(); srv.close(); process.exit(r.fail ? 1 : 0);
  }
  const G = 'js/gamen-room.mjs';
  const W = [
    ['表の列を半荘の人だけに戻す', G, 'return colOrder(v, v.people.concat(v.seatPeople.filter((p) => !inP.has(p.member_id))));', 'return v.people;'],
    ['計の「—」をやめる', G, "(k === undefined ? '<b class=\"zero\">—</b>' : ", '(false ? 0 : '],
    ['足した人に 0 を足す', G, 'const t = v.total10[m] === undefined && mo && mo[m] ? 0 : v.total10[m];', 'const t = v.total10[m] ?? 0;'],
  ];
  let red = 0;
  for (const [nm, file, from, to] of W) {
    mutate = { file: file.replace(/\//g, path.sep), from, to };
    const r = await run(br, port);
    console.log((r.fail ? '✓ 赤 ' : '✗ 緑のまま ') + nm + '（' + r.fail + '）');
    if (r.fail) red++;
  }
  console.log(`tblppl-e2e self: ${red}/${W.length} 赤`);
  await br.close(); srv.close(); process.exit(red === W.length ? 0 : 1);
})();
