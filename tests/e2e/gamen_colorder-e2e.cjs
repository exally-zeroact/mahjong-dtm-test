// COLORDER（colorder_sadame v1・12-11 司さん「抜けたやつが右端で入った人は（残ってる人の右）左詰めにできるん？」）：点の表の列と窓＝最後の半荘の人が左・抜けた人は右端。node gamen_colorder-e2e.cjs <作業木> [--self] [--chromium]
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
const R = rulesOk({ ...defaultRules(4), rate: 100, chip_pt10: null, shugi_pt10: null, tobi: false }).rules;
const S = R.start_pts;
let st = emptyState(); st.rules = R;
const NM = ['つかさ', 'たかし', 'たかお', 'りゅうき', 'こっちゃん'];
const ops = [
  ...NM.map((n, i) => ({ op: 'member_add', member_id: 'm' + (i + 1), name: n })),
  { op: 'session_add', session_id: 's1', date: '2026-12-11', rate: 100 },
  { op: 'table_add', table_id: 't1', session_id: 's1', label: '卓1' },
  { op: 'table_seats', table_id: 't1', seats: ['m1', 'm2', 'm3', 'm4'] },
  { op: 'hanchan_start', hanchan_id: 'h1', table_id: 't1', seats: ['m1', 'm2', 'm3', 'm4'], cells: [S + 20000, S + 10000, S - 10000, S - 20000] },
];
// A：2回目に りゅうき(m4) が抜け こっちゃん(m5) が入る（席の順は こっちゃん が先＝窓の古い並びは席の順）
if (c === 'A') ops.push({ op: 'table_seats', table_id: 't1', seats: ['m5', 'm1', 'm2', 'm3'] }, { op: 'hanchan_start', hanchan_id: 'h2', table_id: 't1', seats: ['m5', 'm1', 'm2', 'm3'], cells: [S + 15000, S + 5000, S - 5000, S - 15000] });
const r = applyOps(st, ops, { roomRules: R, now: '2026-12-11T00:00:00Z' });
if (!r.ok) document.body.dataset.err = 'a ' + JSON.stringify(r.res || r);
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
  const open = async (c) => { const ctx = await br.newContext({ viewport: { width: 390, height: 844 } }); const pg = await ctx.newPage(); pg.setDefaultTimeout(SELF ? 4000 : 30000); await pg.goto(`http://127.0.0.1:${port}/__h.html?c=${c}`); await pg.waitForSelector('body[data-ready="1"]'); await pg.waitForSelector('.r-hyou'); return { pg, ctx }; };
  const look = (pg) => pg.evaluate(() => {
    const tx = (e) => e.textContent.trim();
    const T = document.querySelector('.r-hyou');
    const kei = T.querySelector('tfoot tr');
    return { head: [...T.querySelectorAll('thead th')].slice(1).map(tx), kei: [...kei.querySelectorAll('td')].map(tx), wins: [...document.querySelectorAll('.r-w-name')].map(tx), big: [...document.querySelectorAll('.r-w')].map((w) => [tx(w.querySelector('.r-w-name')), w.querySelector('.r-w-big') ? tx(w.querySelector('.r-w-big')) : '']) };
  });
  try {
    { const { pg, ctx } = await open('A'); const err = await pg.evaluate(() => document.body.dataset.err);
      ok('A 門を通る', !err, err); const x = await look(pg);
      ok('A 表の列＝つかさ・たかし・たかお・こっちゃん・りゅうき（抜けた りゅうき が右端）', x.head.join('|') === 'つかさ|たかし|たかお|こっちゃん|りゅうき', x.head);
      ok('A 窓も同じ順', x.wins.join('|') === x.head.join('|'), [x.wins, x.head]);
      ok('A 値は人について行く（lib chainView の big：つかさ +6,500・こっちゃん +5,000・りゅうき −4,500）', JSON.stringify(x.big) === JSON.stringify([['つかさ', '+6,500'], ['たかし', '−500'], ['たかお', '−6,500'], ['こっちゃん', '+5,000'], ['りゅうき', '−4,500']]), x.big);
      ok('A 計の行の右端は りゅうき の −45.0', x.kei[x.kei.length - 1] === '−45.0', x.kei);
      await ctx.close(); }
    { const { pg, ctx } = await open('B'); const x = await look(pg);
      ok('B 1回だけ＝今まで通り 席の順', x.head.join('|') === 'つかさ|たかし|たかお|りゅうき' && x.wins.join('|') === x.head.join('|'), [x.head, x.wins]);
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
    console.log(`colorder-e2e: ${r.pass} passed, ${r.fail} failed`);
    await br.close(); srv.close(); process.exit(r.fail ? 1 : 0);
  }
  const G = 'js/gamen-room.mjs', L = 'lib/room-state.mjs';
  const W = [
    ['列を初めて出た順に戻す', G, 'return colOrder(v, v.people.concat(v.seatPeople.filter((p) => !inP.has(p.member_id))));', 'return v.people.concat(v.seatPeople.filter((p) => !inP.has(p.member_id)));'],
    ['窓を席の順に戻す', G, 'return colOrder(v, out);', 'return out;'],
    ['最後の半荘の人を左にしない', L, 'if (last) { const inL', 'if (false) { const inL'],
  ];
  let red = 0;
  for (const [nm, file, from, to] of W) {
    mutate = { file: file.replace(/\//g, path.sep), from, to };
    const r = await run(br, port);
    console.log((r.fail ? '✓ 赤 ' : '✗ 緑のまま ') + nm + '（' + r.fail + '）');
    if (r.fail) red++;
  }
  console.log(`colorder-e2e self: ${red}/${W.length} 赤`);
  await br.close(); srv.close(); process.exit(red === W.length ? 0 : 1);
})();
