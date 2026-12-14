/*
 * LGMOVEPT（lgmovept_sadame v1.4・司さん 12-11「卓移動したやつはなんでポイントゼロ」）：リーグの頁の卓の窓 leagueDayWindows の期待値（手で出した数）。
 *   窓の額＝その日（同じ session_id）の取り消していない全卓の和・家の卓でだけ額・他は away（± は残す）
 * 使い方: node tests/lgmovept.test.mjs ／ node tests/lgmovept.test.mjs --self-test（lib の写しを壊して赤になるか）
 */
import { readFileSync, writeFileSync, mkdtempSync, rmSync, copyFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';

const here = dirname(fileURLToPath(import.meta.url));
const LIB = process.env.LGMOVEPT_LIB ? pathToFileURL(process.env.LGMOVEPT_LIB).href : '../lib/room-state.mjs';
const { emptyState, applyOps, chainView, sessionBreakdown, leagueDayWindows } = await import(LIB);
const { defaultRules } = await import('../lib/rules.mjs');

if (process.argv.includes('--self-test')) selfTest();
else run();

function run() {
  let p = 0, f = 0;
  const ok = (name, cond, why = '') => { if (cond) { p++; console.log('  ✓ ' + name); } else { f++; console.log('  ✗ ' + name + (why ? ' — ' + why : '')); } };
  const J = JSON.stringify;
  const clone = (x) => JSON.parse(J(x));
  // 返し＝持ち点・ウマ0・rate 100＝円＝(素点−25000)/10（league-seisan と同じ）・チップ 1枚＝1.0pt（=100円）
  const R4 = { ...defaultRules(4), start_pts: 25000, return_pts: 25000, uma: [0, 0, 0, 0], rate: 100, tobi: false, chip_pt10: 10 };
  const DIRECT = { direct: true, role: 'kan' };
  const must = (st, ops) => { const r = applyOps(st, ops, DIRECT); if (!r.ok) throw new Error('当たらない：' + J(r.res) + ' ' + J(ops)); return r.state; };
  const T1B = '00000000-0000-4000-8000-0000000000b1';
  const LGID = '11111111-2222-4333-8444-555555555555';
  const NM = { a: 'つかさ', b: 'たかし', c: 'りゅうき', d: 'たかお', e: 'こっちゃん', f: 'けん', g: 'まさ', h: 'じゅん' };
  let st = emptyState(); st.rules = R4;
  st = must(st, [
    ...Object.entries(NM).map(([m, name]) => ({ op: 'member_add', member_id: m, name })),
    { op: 'session_add', session_id: 's1', date: '2026-12-11', rate: 100 },
    { op: 'table_add', table_id: 't1', session_id: 's1', label: '卓1' },
    { op: 'table_add', table_id: 't2', session_id: 's1', label: '卓2' },
  ]);
  for (const t of st.tables) t.kai = 1; // 5w の倉庫の写し（kai を持つ）
  st.sessions[0].league_id = LGID; // op を当てる間だけリーグの日（tests/room-state の 5w と同じ置き方）・窓を見る時は real() で外す
  st = must(st, [
    { op: 'table_seats', table_id: 't1', seats: ['a', 'b', 'c', 'd'] },
    { op: 'table_seats', table_id: 't2', seats: ['e', 'f', 'g', 'h'] },
    // 1回戦 卓1：たかし +4,600（a −1,600 c −1,450 d −1,550）・同点を作らない（同点は上家の順が要る）
    { op: 'hanchan_start', hanchan_id: 'h1', table_id: 't1', seats: ['a', 'b', 'c', 'd'], cells: [9000, 71000, 10500, 9500] },
    // 1回戦 卓2：こっちゃん +6,000 と +6,500＝+12,500
    { op: 'hanchan_start', hanchan_id: 'h2', table_id: 't2', seats: ['e', 'f', 'g', 'h'], cells: [85000, 6000, 5000, 4000] },
    { op: 'hanchan_start', hanchan_id: 'h3', table_id: 't2', seats: ['e', 'f', 'g', 'h'], cells: [90000, 4000, 3500, 2500] },
  ]);
  const real = (x) => { const y = clone(x); for (const s of y.sessions) delete s.league_id; return y; }; // 'league' の読みの形＝日に league_id が無い（S1）
  const win = (d, m) => d && d.windows.find((w) => w.member_id === m);
  const big = (d, m) => { const w = win(d, m); return w ? w.big : undefined; };
  const kb = (x, sid, m) => { const b = sessionBreakdown(x, sid).by[m]; return b ? Object.values(b.keiBig).reduce((a, y) => a + y, 0) : 0; };

  // (A) 席替えの前：自分の卓に自分の額（移っていない日は chainView と同じ数）
  {
    const x = real(st);
    const d1 = leagueDayWindows(x, 't1'), d2 = leagueDayWindows(x, 't2');
    ok('(A1) 卓1：たかし +4,600・away なし', big(d1, 'b') === 4600 && !win(d1, 'b').away, J(win(d1, 'b')));
    ok('(A2) 卓2：こっちゃん +12,500', big(d2, 'e') === 12500 && !win(d2, 'e').away, J(win(d2, 'e')));
    const cv = chainView(x, 't1');
    ok('(A3) 移っていない日＝chainView の big・pt10 と同じ（卓1 の4人）', ['a', 'b', 'c', 'd'].every((m) => big(d1, m) === cv.windows.find((w) => w.member_id === m).big && win(d1, m).pt10 === cv.windows.find((w) => w.member_id === m).pt10));
    // LGZENIN v1.1：卓1 の頁にも卓2 の人を後ろに出す（other・額は日の和）
    ok('(A4) 卓1 の窓＝卓1 の4人→卓2 の4人（other は卓2 の人だけ）', J(d1.windows.map((w) => w.member_id)) === J(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']) && d1.windows.every((w) => !!w.other === ['e', 'f', 'g', 'h'].includes(w.member_id)), J(d1.windows.map((w) => [w.member_id, w.other])));
  }

  // (B) 片方の卓だけ次の回へ（卓1 が先・こっちゃんを入れ たかしを外す）＝止め1（v1.3）
  const sB = must(st, [{ op: 'table_next', table_id: 't1', kai: 2 }, { op: 'table_seats', table_id: 't1', seats: ['a', 'e', 'c', 'd'] }]);
  {
    const x = real(sB);
    const d1 = leagueDayWindows(x, 't1'), d2 = leagueDayWindows(x, 't2');
    ok('(B1) 卓1（kai2）：こっちゃん +12,500 を卓1 で出す（卓2 kai1 の席にも居るが kai の大きい卓）', big(d1, 'e') === 12500 && !win(d1, 'e').away, J(win(d1, 'e')));
    ok('(B2) 卓2：こっちゃんは「卓1で表示」', win(d2, 'e') && win(d2, 'e').away && win(d2, 'e').away.label === '卓1', J(win(d2, 'e')));
    ok('(B3) たかしはどの今の席にも無い＝最後に打った卓1 で +4,600', big(d1, 'b') === 4600 && !win(d1, 'b').away, J(win(d1, 'b')));
  }
  // (B') 卓2 が先に進んだ順（たかしを卓2 へ・こっちゃんを外す）
  {
    const x = real(must(st, [{ op: 'table_next', table_id: 't2', kai: 2 }, { op: 'table_seats', table_id: 't2', seats: ['b', 'f', 'g', 'h'] }]));
    const d1 = leagueDayWindows(x, 't1'), d2 = leagueDayWindows(x, 't2');
    ok('(B4) 卓2（kai2）：たかし +4,600（卓1 kai1 の席にも居るが kai の大きい卓）', big(d2, 'b') === 4600 && !win(d2, 'b').away && win(d1, 'b').away.label === '卓2', J([win(d1, 'b'), win(d2, 'b')]));
    ok('(B5) こっちゃんはどの席にも無い＝最後に打った卓2 で +12,500', big(d2, 'e') === 12500 && !win(d2, 'e').away, J(win(d2, 'e')));
  }

  // (C) 両方の卓が席替えを送った後＝コンサルの期待（§4b）
  const sC = must(sB, [{ op: 'table_next', table_id: 't2', kai: 2 }, { op: 'table_seats', table_id: 't2', seats: ['b', 'f', 'g', 'h'] }]);
  {
    const x = real(sC);
    const d1 = leagueDayWindows(x, 't1'), d2 = leagueDayWindows(x, 't2');
    ok('(C1) 卓1：こっちゃん +12,500', big(d1, 'e') === 12500 && !win(d1, 'e').away, J(win(d1, 'e')));
    ok('(C2) 卓2：たかし +4,600', big(d2, 'b') === 4600 && !win(d2, 'b').away, J(win(d2, 'b')));
    ok('(C3) 卓1：たかしは窓が在り「卓2で表示」（S2＝± を直せる）', win(d1, 'b') && win(d1, 'b').away && win(d1, 'b').away.label === '卓2', J(win(d1, 'b')));
    ok('(C4) 卓2：こっちゃんは「卓1で表示」', win(d2, 'e') && win(d2, 'e').away.label === '卓1', J(win(d2, 'e')));
    ok('(C5) 卓1 の並び＝今の席（つかさ・こっちゃん・りゅうき・たかお）→鎖に出た たかし', J(d1.windows.map((w) => w.member_id)) === J(['a', 'e', 'c', 'd', 'b', 'f', 'g', 'h']) && d1.windows.filter((w) => w.other).map((w) => w.member_id).join() === 'f,g,h', J(d1.windows.map((w) => w.member_id))); // LGZENIN：鎖に居ない f・g・h（卓2）は後ろ
    const allOk = Object.keys(NM).every((m) => { const home = [d1, d2].map((d) => win(d, m)).find((w) => w && !w.away); return home && home.big === kb(x, 's1', m); });
    ok('(C6) 全員の家の窓の額＝sessionBreakdown の Σ keiBig（その日の精算で払う額）', allOk, J(Object.keys(NM).map((m) => [m, kb(x, 's1', m)])));
    const homes = Object.keys(NM).map((m) => [d1, d2].filter((d) => { const w = win(d, m); return w && !w.away; }).length);
    ok('(C7) 額を出すのは1人1卓だけ（2卓に同じ額を出さない）', homes.every((n) => n === 1), J(homes));
    ok('(C8) st に league_id を置かない形で動く（S1）', x.sessions.every((s) => !('league_id' in s)));
    // 2回戦 卓1 に1半荘（こっちゃん +1,000）＝日の和に足される
    const y = real(must(sC, [{ op: 'hanchan_start', hanchan_id: 'h4', table_id: 't1', seats: ['a', 'e', 'c', 'd'], cells: [21000, 35000, 25000, 19000] }]));
    ok('(C9) 2回戦の卓1 の半荘も足す＝こっちゃん +13,500・Σ keiBig と同じ', big(leagueDayWindows(y, 't1'), 'e') === 13500 && kb(y, 's1', 'e') === 13500, J(win(leagueDayWindows(y, 't1'), 'e')));
  }

  // (S2) 席替えの後、卓1 に残った たかしのチップを ± で直す（窓の ± は卓1 の枚・額は卓2）
  {
    const x = real(must(sC, [{ op: 'extra_add', table_id: 't1', member_id: 'b', kind: 'chip', add: 2 }, { op: 'extra_add', table_id: 't1', member_id: 'a', kind: 'chip', add: -2 }]));
    const d1 = leagueDayWindows(x, 't1'), d2 = leagueDayWindows(x, 't2');
    ok('(S2a) 卓1 の たかしの窓＝チップ 2枚（± の行）・away 卓2', win(d1, 'b').chip === 2 && win(d1, 'b').away.label === '卓2', J(win(d1, 'b')));
    ok('(S2b) 卓2 の たかしの額＝+4,600＋チップ 2枚（+200）＝+4,800＝Σ keiBig', big(d2, 'b') === 4800 && kb(x, 's1', 'b') === 4800, J(win(d2, 'b')));
  }

  // (S3) 抜け番：卓1 の2回戦で たかお を外し、どこにも座らない＝最後に打った卓1 だけで額
  {
    const z0 = must(st, [{ op: 'member_add', member_id: 'i', name: 'よし' }, { op: 'table_next', table_id: 't1', kai: 2 }, { op: 'table_seats', table_id: 't1', seats: ['a', 'b', 'c', 'i'] }]);
    const x = real(z0);
    const d1 = leagueDayWindows(x, 't1');
    ok('(S3) 抜け番のたかお＝卓1 で −1,550・away なし', big(d1, 'd') === -1550 && !win(d1, 'd').away, J(win(d1, 'd')));
  }

  // (D) 別の日の卓は足さない・取り消した卓は足さない
  {
    const x = real(must(sC, [
      { op: 'session_add', session_id: 's2', date: '2026-12-12', rate: 100 },
      { op: 'table_add', table_id: 't9', session_id: 's2', label: '卓1' },
      { op: 'hanchan_start', hanchan_id: 'h9', table_id: 't9', seats: ['e', 'b', 'c', 'd'], cells: [40000, 25000, 20000, 15000] },
    ]));
    ok('(D1) 別の日（s2）の卓のこっちゃん +1,500 は 12/11 の卓1 に入らない', big(leagueDayWindows(x, 't1'), 'e') === 12500, J(win(leagueDayWindows(x, 't1'), 'e')));
    const v = clone(x); v.tables.find((t) => t.table_id === 't2').voided = true;
    ok('(D2) 卓2 を取り消す＝卓1 のこっちゃんは 0（取り消した卓は足さない）', big(leagueDayWindows(v, 't1'), 'e') === 0, J(win(leagueDayWindows(v, 't1'), 'e')));
    ok('(D3) 取り消した卓・無い卓は null', leagueDayWindows(v, 't2') === null && leagueDayWindows(x, 'nai') === null);
    const u = clone(x); u.loaded = ['s2'];
    ok('(D4) 読めていない日は null（額を推さない）', leagueDayWindows(u, 't1') === null);
  }

  // (E) 卓を区切った（table_rules）日：鎖の和を二重に足さない・前の卓に残った席で家の卓が決まらない
  {
    const R4b = { ...R4, start_pts: 30000, return_pts: 30000 };
    const x0 = must(sC, [{ op: 'table_rules', table_id: 't1', new_table_id: T1B, rules: R4b }]);
    const x = real(must(x0, [{ op: 'hanchan_start', hanchan_id: 'h5', table_id: T1B, seats: ['a', 'e', 'c', 'd'], cells: [30000, 50000, 25000, 15000] }])); // 持ち点・返し30000（合計120000）：e +2,000
    const d = leagueDayWindows(x, T1B), dOld = leagueDayWindows(x, 't1');
    ok('(E1) 区切った後の卓1：こっちゃん +14,500（二重に足さない）＝Σ keiBig', big(d, 'e') === 14500 && kb(x, 's1', 'e') === 14500, J([win(d, 'e'), kb(x, 's1', 'e')]));
    ok('(E2) 前の卓 t1 で開いても同じ窓', J(d.windows) === J(dOld.windows));
    // 区切った後の卓1 だけで席を替え（こっちゃん→よし）＝前の卓 t1 の席にはこっちゃんが残る。家の卓は鎖の最後の席だけで決める＝どこにも座っていない→最後に打った卓2
    const y = real(must(x0, [{ op: 'member_add', member_id: 'i', name: 'よし' }, { op: 'table_seats', table_id: T1B, seats: ['a', 'i', 'c', 'd'] }]));
    ok('(E4) 前の卓に残った席で家の卓を決めない＝こっちゃんは卓2 で +12,500・卓1 では「卓2で表示」', big(leagueDayWindows(y, 't2'), 'e') === 12500 && !win(leagueDayWindows(y, 't2'), 'e').away && win(leagueDayWindows(y, T1B), 'e').away.label === '卓2', J([win(leagueDayWindows(y, 't2'), 'e'), win(leagueDayWindows(y, T1B), 'e')]));
    ok('(E3) たかしは卓1 で「卓2で表示」・卓2 で +4,600', win(d, 'b').away.label === '卓2' && big(leagueDayWindows(x, 't2'), 'b') === 4600);
  }

  // (Z) LGZENIN v1.1（司さん 12-14「リーグやのになんで全員の名前が下にでてきてないん？」）：その日の全員・B は ± 無し・合計0
  {
    const x = real(st);
    const d1 = leagueDayWindows(x, 't1');
    const B = d1.windows.filter((w) => w.other);
    // 卓2（返し25000・rate 100）：h2 e +6,000 f −1,900 g −2,000 h −2,100／h3 e +6,500 f −2,100 g −2,150 h −2,250
    ok('(Z1) 卓1 の頁の B＝卓2 の4人・額は手で出した日の和', J(B.map((w) => [w.member_id, w.big])) === J([['e', 12500], ['f', -4000], ['g', -4150], ['h', -4350]]), J(B.map((w) => [w.member_id, w.big])));
    ok('(Z2) B の札＝家の卓の名「卓2」・± の枚は全部0', B.every((w) => w.other.label === '卓2' && w.chip === 0 && w.shugi === 0 && w.yaki === 0 && w.tobi === 0), J(B));
    ok('(Z3) 全員の札の額の和＝0', d1.windows.reduce((a, w) => a + w.big, 0) === 0, J(d1.windows.map((w) => w.big)));
    ok('(Z4) 卓2 の頁からも同じ8人・卓1 の4人が B', J(leagueDayWindows(x, 't2').windows.filter((w) => w.other).map((w) => w.member_id)) === J(['a', 'b', 'c', 'd']));
    // 止め1（taiketsu 12-14）：卓2 で座った半荘が取り消しだけでチップの行が残る人（よし）＝額に入る人は必ず札に出る
    const y0 = must(must(st, [
      { op: 'member_add', member_id: 'k', name: 'よし' },
      { op: 'table_seats', table_id: 't2', seats: ['e', 'f', 'g', 'k'] },
      { op: 'hanchan_start', hanchan_id: 'hk', table_id: 't2', seats: ['e', 'f', 'g', 'k'], cells: [40000, 25000, 20000, 15000] },
      { op: 'extra_add', table_id: 't2', member_id: 'k', kind: 'chip', add: 1 },
      { op: 'extra_add', table_id: 't2', member_id: 'e', kind: 'chip', add: -1 },
    ]), [{ op: 'table_seats', table_id: 't2', seats: ['e', 'f', 'g', 'h'] }, { op: 'hanchan_void', hanchan_id: 'hk' }]); // 席から外し、座った半荘も取り消す＝チップの行だけ残る
    const y = real(y0), e1 = leagueDayWindows(y, 't1');
    const wk = win(e1, 'k');
    ok('(Z5) 取り消した半荘だけ＋チップ1枚の よし＝卓1 の頁に B で +100（チップ1枚＝100）', wk && wk.other && wk.big === 100, J(wk));
    ok('(Z6) その時も全員の和＝0・こっちゃん +12,400', e1.windows.reduce((a, w) => a + w.big, 0) === 0 && big(e1, 'e') === 12400, J(e1.windows.map((w) => [w.member_id, w.big])));
  }

  console.log('\n' + p + ' passed, ' + f + ' failed');
  process.exit(f ? 1 : 0);
}

// 壊し試験：lib の写しを壊して、この試験が赤になるか
function selfTest() {
  const src = readFileSync(join(here, '../lib/room-state.mjs'), 'utf8');
  const BREAKS = [
    ['日の和を鎖の和に戻す（同じ session_id の全卓→この鎖だけ）', 'const dayT = st.tables.filter((t) => t.session_id === sid && !t.voided);', 'const dayT = st.tables.filter((t) => t.session_id === sid && !t.voided && tableChain(st, tableId).includes(t.table_id));'],
    ['家の卓の外しを抜く（away を付けない）', 'if (home !== null && home !== myEnd) {', 'if (false) {'],
    ['kai を見ない（半荘の新しさだけで家の卓）', 'if (kt !== kb) { if (kt > kb) best = t; continue; }', ''],
    ['別の日の卓も足す', 'const dayT = st.tables.filter((t) => t.session_id === sid && !t.voided);', 'const dayT = st.tables.filter((t) => !t.voided);'],
    ['区切った前の卓に残った席も見る', 'const ends = dayT.filter((t) => t.next_table_id == null);', 'const ends = dayT;'],
    ['LGZENIN：日の他の卓の人を足さない', "  dayT.forEach((t, i) => {\r\n    for (const w of (dayV[i] ? dayV[i].windows : [])) if (!ids.includes(w.member_id)) ids.push(w.member_id);", "  dayT.forEach((t, i) => {\r\n    for (const w of []) if (!ids.includes(w.member_id)) ids.push(w.member_id); if (1) return;"],
    ['LGZENIN：B を席だけから集める（額に入る人が漏れる＝止め1）', 'for (const w of (dayV[i] ? dayV[i].windows : [])) if (!ids.includes(w.member_id))', 'for (const w of []) if (!ids.includes(w.member_id))'],
    ['LGZENIN：B に other を付けない', 'if (ii >= nA) {', 'if (false) {'],
  ];
  let red = 0;
  const dir = mkdtempSync(join(tmpdir(), 'lgmovept-'));
  try {
    for (const f of readdirSync(join(here, '../lib'))) if (f.endsWith('.mjs')) copyFileSync(join(here, '../lib', f), join(dir, f));
    for (const [name, a, b] of BREAKS) {
      if (src.split(a).length !== 2) { console.log('  ✗ 壊しの目当てが lib に1つでない：' + name); continue; }
      writeFileSync(join(dir, 'room-state.mjs'), src.replace(a, b));
      const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url)], { env: { ...process.env, LGMOVEPT_LIB: join(dir, 'room-state.mjs') }, encoding: 'utf8' });
      if (r.status !== 0) { red++; console.log('  ✓ 赤になった：' + name); } else console.log('  ✗ 緑のまま：' + name);
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
  console.log('\nself-test ' + red + '/' + BREAKS.length);
  console.log(red + ' passed, ' + (BREAKS.length - red) + ' failed'); // kensan の段の数え（ci-3tsu）が読む形
  process.exit(red === BREAKS.length ? 0 : 1);
}
