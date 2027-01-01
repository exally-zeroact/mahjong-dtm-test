// CUSTOM-B1a 画面：場代など外へ払う項目の「払う額」（精算・レートなし・終えた控え）。期待値は全部手計算（レート100・1枚5.0pt）。node gamen_b1a-e2e.cjs <作業木> [--chromium|--self]
// 止め（not_yet）は CUSTOM-B1b で外した＝本物の lib をそのまま見る
'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
const pw = require(require.resolve('playwright', { paths: ['C:/Users/zeroa/Exally-test'] }));
const ROOT = path.resolve(process.argv[2]);
const SELF = process.argv.includes('--self'), CR = process.argv.includes('--chromium');
const MT = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
// c＝plain（場代0）／a（山田2枚・鈴木1枚）／mix（レートありの卓に山田1枚・レートなしの卓に山田2枚）／nohan（半荘なし・山田1枚）。snap＝1：控え在り・old：out の無い古い控え。add＝控えの後に足す山田の枚・chip＝控えの後のチップ（山田+3・鈴木−3）
const NM = '<b>"場&代';
const H = `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/css/app.css"><link rel="stylesheet" href="/css/gamen.css"><div id="bar"></div><div id="app"></div>
<script type="module">
import { mountRoom } from '/js/gamen-room.mjs';
import { emptyState, applyOps, sessionSeisan, sessionSig } from '/lib/room-state.mjs';
import { defaultRules } from '/lib/rules.mjs';
const p = new URLSearchParams(location.search), c = p.get('c');
const R = { ...defaultRules(4), rate: 100, chip_pt10: 10, shugi_pt10: null, tane_custom: [{ id: 'ba', name: '<b>"場&代', pt10: 50, sum0: false }] };
const st = emptyState(); st.rules = R;
const seats = ['m1', 'm2', 'm3', 'm4'], cells = [40000, 30000, 20000, 10000];
const ba = (table_id, member_id, add) => ({ op: 'extra_add', table_id, member_id, kind: 'c:ba', add });
const ops = [...['山田', '鈴木', '佐藤', '高橋'].map((name, i) => ({ op: 'member_add', member_id: seats[i], name })),
  { op: 'session_add', session_id: 's1', date: '2026-11-28', rate: 100 }, { op: 'table_add', table_id: 't1', session_id: 's1', label: '卓1' }, { op: 'table_seats', table_id: 't1', seats }];
if (c !== 'nohan') ops.push({ op: 'hanchan_start', hanchan_id: 'h0', table_id: 't1', seats, cells });
if (c === 'a') ops.push(ba('t1', 'm1', 2), ba('t1', 'm2', 1));
if (c === 'nohan') ops.push(ba('t1', 'm1', 1));
if (c === 'mix') ops.push({ op: 'table_add', table_id: 't2', session_id: 's1', label: '卓2' }, { op: 'table_edit', table_id: 't2', rate_mode: 'none', rate: null }, { op: 'hanchan_start', hanchan_id: 'h1', table_id: 't2', seats, cells }, ba('t1', 'm1', 1), ba('t2', 'm1', 2));
let r = applyOps(st, ops, { roomRules: R, now: '2026-11-28T00:00:00Z' });
const die = (x) => { document.body.dataset.err = JSON.stringify(x); };
if (!r.ok) die(r.res);
else if (p.get('snap')) {
  const s = sessionSeisan(r.state, 's1'), content = { ten: s.ten, pt10: s.pt10, pt10NoRate: s.pt10NoRate, out: s.out, outPt10NoRate: s.outPt10NoRate, pay: s.pay, sig: sessionSig(r.state, 's1') };
  if (p.get('snap') === 'old') { delete content.out; delete content.outPt10NoRate; }
  r = applyOps(r.state, [{ op: 'settle_snap', session_id: 's1', rev: 1, content, used: { session: { session_id: 's1', date: '2026-11-28', rate: 100, version: 1 }, tables: [], hanchans: [] }, missing: p.get('snap') === 'wait' ? [{ table: 1, what: 'c:ba', name: '<b>"場&代', why: 'not_yet' }] : s.missing }], { roomRules: R, now: '2026-11-28T03:00:00Z' });
  const after = [];
  if (p.get('add')) after.push(ba('t1', 'm1', Number(p.get('add'))));
  if (p.get('chip')) after.push({ op: 'extra_add', table_id: 't1', member_id: 'm1', kind: 'chip', add: 3 }, { op: 'extra_add', table_id: 't1', member_id: 'm2', kind: 'chip', add: -3 });
  if (r.ok && after.length) r = applyOps(r.state, after, { roomRules: R });
  if (!r.ok) die(r.res);
}
localStorage.clear();
if (r.ok) { for (const t of r.state.tables) t.seats = seats.slice(); localStorage.setItem('mj-room:u1:r1', JSON.stringify(r.state)); localStorage.setItem('mj-synced:u1:r1', '1'); }
mountRoom(document.getElementById('app'), { me: { id: 'u1' }, room: { room_id: 'r1', rules: R, closed: p.get('open') !== '1' }, showShare() {}, bar(b) { document.getElementById('bar').textContent = b.title; }, page: 'room' });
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
  const J = JSON.stringify, same = (name, a, b) => ok(name, J(a) === J(b), a);
  const open = async (qs) => {
    await pg.goto(`http://127.0.0.1:${port}/__h.html?${qs}`); await pg.waitForSelector('body[data-ready="1"]');
    const e = await pg.getAttribute('body', 'data-err'); if (e) throw new Error('台の op が弾かれた ' + e);
    if (/open=1/.test(qs)) { await pg.click('#rEnd'); return; } // 終えていない部屋に［精算を見る］は無い（12-04 司さん）＝［対局終了］が精算へ移してそのまま終える
    await pg.click('#rSeisan'); await pg.waitForFunction(() => [...document.querySelectorAll('.r-top span')].some((x) => /半荘\d+回/.test(x.textContent)));
  };
  const rows = (id) => pg.$$eval('#' + id + ' .li', (xs) => xs.map((x) => [...x.children].map((y) => y.textContent)));
  const texts = (sel) => pg.$$eval(sel, (xs) => xs.map((x) => x.textContent));
  try {
    await open('c=plain'); const pay0 = await texts('.r-pay'), card0 = await texts('.r-card');
    ok('場代0＝払う額の節は無い', pay0.length > 0 && card0.length === 4 && !(await pg.$('#sOut')) && !(await pg.$('#sOutNoRate')), [pay0, card0]);
    await open('c=a');
    same('山田2枚・鈴木1枚＝1,000・500・合計 1,500（項目の名は字のまま）', await rows('sOut'), [['山田', '1,000', NM + ' 2枚'], ['鈴木', '500', NM + ' 1枚'], ['合計', '1,500']]);
    ok('同：誰が誰に・1人ずつの札は場代の無い時と1字も変わらない', J(await texts('.r-pay')) === J(pay0) && J(await texts('.r-card')) === J(card0), [await texts('.r-pay'), await texts('.r-card')]);
    await open('c=mix');
    same('レートあり1枚＝点の節 500', await rows('sOut'), [['山田', '500', NM + ' 1枚'], ['合計', '500']]);
    same('レートなし2枚＝pt の節 10.0pt', await rows('sOutNoRate'), [['山田', '10.0pt', NM + ' 2枚'], ['合計', '10.0pt']]);
    await open('c=nohan');
    same('半荘なしで1枚だけ＝払う額だけ出る', [await rows('sOut'), (await texts('.r-pay')).length], [[['山田', '500', NM + ' 1枚'], ['合計', '500']], 0]);
    await open('c=a&snap=1&add=1');
    const red = (await texts('.r-red')).join('|'), secs = await texts('.sec');
    ok('終えた後に 2→3枚＝変わりました（1人）山田', red.includes('終えた後に変わりました（1人）山田'), red);
    same('同：見出しは払う額だけ（空の種は見出しごと出さない）', secs, ['払う額（場の外へ）（終えた時 → 今）']);
    same('同：山田 1,000 → 1,500', await texts('.list .li'), ['山田1,000 →1,500']);
    await pg.click('#sSnap'); await pg.waitForSelector('#sOut');
    same('終えた時のまま見る＝控えの額と合計だけ・枚は出さない', await rows('sOut'), [['山田', '1,000'], ['鈴木', '500'], ['合計', '1,500']]);
    await open('c=a&snap=1&add=1&chip=1');
    const r2 = (await texts('.r-red')).join('|'); ok('点と払う額の両方が変わった人は1人と数える（2人）', r2.includes('終えた後に変わりました（2人）'), r2);
    await open('c=plain&snap=old');
    ok('out の無い古い控え・場代0＝変わった帯は出ない', !(await texts('.r-red')).join('|').includes('変わりました') && (await texts('.r-card')).length === 4, await texts('.r-red'));
    await open('c=a&snap=wait'); // CUSTOM-B1b：止めの在った版が終えた控え（帯は終えた部屋で見る＝終えていない部屋は［対局終了］がそのまま終え直す）
    ok('前の版の控え（not_yet）＝全部入りましたの帯・「undefined」を出さない', !!(await pg.$('#sAllIn')) && !(await pg.textContent('body')).includes('undefined'), await texts('.r-red'));
    await open('c=a&snap=wait&open=1'); await pg.waitForFunction(() => !document.querySelector('#sAllIn') && document.querySelector('#sOut'), null, { timeout: SELF ? 4000 : 15000 }).catch(() => {});
    same('終え直す＝払う額 1,000・500・合計 1,500', [!!(await pg.$('#sAllIn')), (await rows('sOut')).map((x) => x.slice(0, 2))], [false, [['山田', '1,000'], ['鈴木', '500'], ['合計', '1,500']]]);
    await open('c=a&open=1');
    const kept = await pg.waitForFunction(() => Object.values(localStorage).some((v) => /"out":\{"m1":1000,"m2":500\}/.test(v)), null, { timeout: SELF ? 4000 : 15000 }).then(() => true, () => false);
    ok('［対局終了］の控えに払う額が残る', kept);
  } catch (e) { ok('途中で落ちた', false, String(e.message).split('\n')[0]); } finally { await ctx.close(); }
  return { pass, fail, bad };
}
(async () => {
  await new Promise((s) => srv.listen(0, '127.0.0.1', s));
  const port = srv.address().port;
  const br = await (CR ? pw.chromium : pw.webkit).launch();
  if (!SELF) {
    const r = await run(br, port);
    console.log(r.bad.map((b) => '✗ ' + b).join('\n'));
    console.log(`b1a-e2e ${CR ? 'Chromium' : 'WebKit'}: ${r.pass} passed, ${r.fail} failed`);
    await br.close(); srv.close(); process.exit(r.fail ? 1 : 0);
  }
  const W = [
    ['場代を計に足す', 'lib/room-state.mjs', 'addK(b.kei, v.rate, k);', 'addK(b.kei, v.rate, k + w.out10);'],
    ['点が空だと払う額を出さない', 'js/gamen-room.mjs', "h += outSec('sOut',", "if (pay.length) h += outSec('sOut',"],
    ['レートなしの枚を点の節に混ぜる', 'lib/room-state.mjs', "outParts[v.rate === null ? 'noRate' : 'rated']", "outParts['rated']"],
    ['終えた時のまま見る間に今の枚を出す', 'js/gamen-room.mjs', 'src.out, viewSnap ? [] : outList(', 'src.out, outList('],
    ['終えた時のまま見る間に今の額を出す', 'js/gamen-room.mjs', 'const src = viewSnap ? last.content : s;', 'const src = s;'],
    ['変わったの比べから外す', 'js/gamen-room.mjs', '...ptCh, ...outCh, ...outPtCh', '...ptCh'],
    ['人を重ねて数える', 'js/gamen-room.mjs', '[...new Set([...tenCh, ...ptCh, ...outCh, ...outPtCh])]', '[...tenCh, ...ptCh, ...outCh, ...outPtCh]'],
    ['項目の名を esc しない', 'js/gamen-room.mjs', "bits.map((x) => '<span>' + esc(x) + '</span>')", "bits.map((x) => '<span>' + x + '</span>')"],
    ['控えに払う額を残さない', 'js/gamen-room.mjs', 'out: s.out, outPt10NoRate: s.outPt10NoRate, pay', 'pay'],
    ['空の種の見出しを出す', 'js/gamen-room.mjs', "if (tenCh.length) h += '<p class=\"sec\">終えた時", "h += '<p class=\"sec\">終えた時"],
  ];
  let red = 0;
  for (const [nm, file, from, to] of W) {
    mutate = { file: file.replace(/\//g, path.sep), from, to };
    const r = await run(br, port);
    console.log((r.fail ? '✓ 赤 ' : '✗ 緑のまま ') + nm + '（' + r.fail + '）' + (r.fail ? '  例: ' + r.bad[0] : ''));
    if (r.fail) red++;
  }
  console.log(`b1a-e2e self: ${red}/${W.length} 赤`);
  await br.close(); srv.close(); process.exit(red === W.length && W.length ? 0 : 1);
})();
