/*
 * A23（l_sadame v1.3）リーグの次の半荘の人＋NEXT2（league_hyouji_sadame v1.1 §0）回戦（lib/league-round.mjs）＝期待値。
 * 使い方: node tests/league-round.test.mjs  /  node tests/league-round.test.mjs --self-test（lib をわざと壊して赤になるか）
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { emptyState, applyOps } from '../lib/room-state.mjs';
import { defaultRules } from '../lib/rules.mjs';

const J = JSON.stringify;
const HERE = path.dirname(fileURLToPath(import.meta.url));
const LIB = path.join(HERE, '..', 'lib', 'league-round.mjs');

const R = { ...defaultRules(4), start_pts: 25000, return_pts: 25000, uma: [0, 0, 0, 0], rate: 100, tobi: false };
const MS = ['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 'm8', 'm9'];
const NAMES = ['山田', '鈴木', '佐藤', '高橋', '伊藤', '渡辺', '中村', '小林', '加藤'];
const C = [40000, 30000, 20000, 10000];
function apply(st, ops) { const r = applyOps(st, ops); if (!r.ok) throw new Error('当たらない：' + J(r.res) + ' ' + J(ops[r.res.i] || null)); return r.state; }
const hs = (id, t, seats, cells = C) => ({ op: 'hanchan_start', hanchan_id: id, table_id: t, seats, cells });
const seat = (t, seats) => ({ op: 'table_seats', table_id: t, seats });
const off = (m) => ({ op: 'member_active', member_id: m, active: false });

/* その日 s1・卓 t1 t2（4人）＋ 別の日 s2・鎖 t3→t4（A20 の区切り） */
function base() {
  let st = emptyState(); st.rules = R;
  st = apply(st, [
    ...MS.map((id, i) => ({ op: 'member_add', member_id: id, name: NAMES[i] })),
    { op: 'session_add', session_id: 's1', date: '2026-11-27', rate: 100 },
    { op: 'table_add', table_id: 't1', session_id: 's1', label: '卓1' },
    { op: 'table_add', table_id: 't2', session_id: 's1', label: '卓2' },
    { op: 'session_add', session_id: 's2', date: '2026-11-28', rate: 100 },
    { op: 'table_add', table_id: 't3', session_id: 's2', label: '卓1' },
    { op: 'table_add', table_id: 't4', session_id: 's2', label: '卓1' },
  ]);
  return st;
}
// 関数の段＝写しを直に触る（鎖 t3→t4 は半荘を置いてから繋ぐ＝倉庫の区切りと同じ順）
const mk = (...steps) => steps.reduce((st, x) => (typeof x === 'function' ? (x(st), st) : apply(st, x)), base());
const link = (st) => { st.tables.find((t) => t.table_id === 't3').next_table_id = 't4'; };
const A4 = ['m1', 'm2', 'm3', 'm4'], B4 = ['m5', 'm6', 'm7', 'm8'];

async function run(L, quiet) {
  let p = 0, f = 0;
  const ok = (name, cond, got) => { if (cond) { p++; if (!quiet) console.log('  ✓ ' + name); } else { f++; if (!quiet) console.log('  ✗ ' + name + (got === undefined ? '' : '  got=' + J(got))); } };
  const eq = (name, got, want) => ok(name, J(got) === J(want), got);
  const lg = { league: true };

  if (!quiet) console.log('[nextSeats / baseSeats]');
  { // t.seats が正しい＝それ（前の半荘と違っても）
    const st = mk([hs('h1', 't1', A4)], [seat('t1', ['m1', 'm2', 'm3', 'm9'])]);
    eq('t.seats が正しい → t.seats', L.nextSeats(st, 't1', 4, lg), ['m1', 'm2', 'm3', 'm9']);
    eq('baseSeats from table', L.baseSeats(st, 't1', 4), { seats: ['m1', 'm2', 'm3', 'm9'], from: 'table' });
  }
  { // t.seats に外した人 → null（前の半荘 [m1..m4] は全員 active でも戻らない・v1.2 止め1）
    const st = mk([hs('h1', 't1', A4)], [seat('t1', ['m1', 'm2', 'm3', 'm9'])], [off('m9')]);
    eq('t.seats に inactive → null（前の半荘へ戻らない）', L.nextSeats(st, 't1', 4, lg), null);
    eq('baseSeats も null', L.baseSeats(st, 't1', 4), { seats: null, from: null });
  }
  { // 人数違い（3人の n で見る）・重なり（写しに直に置く）→ null
    const st = mk([hs('h1', 't1', A4)], [seat('t1', A4)]);
    eq('t.seats の人数違い → null', L.nextSeats(st, 't1', 3, lg), null);
    st.tables.find((t) => t.table_id === 't1').seats = ['m1', 'm1', 'm2', 'm3'];
    eq('t.seats の重なり → null', L.nextSeats(st, 't1', 4, lg), null);
  }
  { // t.seats が空 → 前の半荘（全員 active）
    const st = mk([hs('h1', 't1', A4, [25000, 25000, 25000, 25000]), hs('h1b', 't1', ['m1', 'm2', 'm3', 'm5'])]);
    eq('t.seats 空 → 最後の半荘の人', L.nextSeats(st, 't1', 4, lg), ['m1', 'm2', 'm3', 'm5']);
    eq('baseSeats from hanchan', L.baseSeats(st, 't1', 4).from, 'hanchan');
  }
  { // 取り消した半荘は見ない
    const st = mk([hs('h1', 't1', A4), hs('h1b', 't1', ['m1', 'm2', 'm3', 'm5'])]);
    st.hanchans.find((h) => h.hanchan_id === 'h1b').voided = true;
    eq('取り消した最後の半荘は飛ばす', L.nextSeats(st, 't1', 4, lg), A4);
  }
  { // t.seats 空・前の半荘に外した人 → null
    const st = mk([hs('h1', 't1', A4)], [off('m4')]);
    eq('前の半荘に inactive → null', L.nextSeats(st, 't1', 4, lg), null);
  }
  { // 半荘も t.seats も無い → null
    const st = mk();
    eq('何も無い卓 → null', L.nextSeats(st, 't1', 4, lg), null);
    eq('無い卓 → null', L.nextSeats(st, 'tx', 4, lg), null);
  }
  { // 次の対局で卓1 の X(m4) を卓2 へ移し卓1 に Z(m9)→Z を外す＝卓1 は null（前の半荘 [..m4] に戻らない）
    const st = mk([hs('h1', 't1', A4), hs('h2', 't2', B4)], [seat('t1', ['m1', 'm2', 'm3', 'm9']), seat('t2', ['m4', 'm6', 'm7', 'm8'])], [off('m9')]);
    eq('X を卓2 へ・Z を外す → 卓1 null', L.nextSeats(st, 't1', 4, lg), null);
    eq('卓2 はそのまま', L.nextSeats(st, 't2', 4, lg), ['m4', 'm6', 'm7', 'm8']);
  }
  { // t.seats 空の卓の前の半荘が他の卓の次の席と重なる → null（両方とも）
    const st = mk([hs('h2', 't2', ['m4', 'm5', 'm6', 'm7'])], [seat('t1', A4)]);
    eq('卓2（前の半荘）が卓1 の t.seats と重なる → null', L.nextSeats(st, 't2', 4, lg), null);
    eq('卓1 も卓2 の土台と重なる → null', L.nextSeats(st, 't1', 4, lg), null);
    eq('baseSeats は重なりを見ない', L.baseSeats(st, 't2', 4).seats, ['m4', 'm5', 'm6', 'm7']);
  }
  { // 他の卓が null（土台なし）なら重なりは見ない・重ならない2卓は両方そのまま
    const st = mk([hs('h1', 't1', A4), hs('h2', 't2', B4)]);
    eq('重ならない2卓 → 卓1', L.nextSeats(st, 't1', 4, lg), A4);
    eq('重ならない2卓 → 卓2', L.nextSeats(st, 't2', 4, lg), B4);
  }
  { // league:false＝前の半荘のまま（t.seats も他の卓も見ない・外した人も見ない）
    const st = mk([hs('h1', 't1', A4), hs('h2', 't2', ['m4', 'm5', 'm6', 'm7'])], [seat('t1', ['m1', 'm2', 'm3', 'm9'])], [off('m4')]);
    eq('league:false → 前の半荘', L.nextSeats(st, 't1', 4, { league: false }), A4);
    eq('opts 無し → 前の半荘', L.nextSeats(st, 't1', 4), A4);
    eq('league:false で半荘無し → null', L.nextSeats(mk(), 't1', 4, { league: false }), null);
  }
  { // 鎖（t3→t4）＝最後の卓の t.seats・鎖の半荘を見る
    const st = mk([hs('h3', 't3', A4)], link, [seat('t4', ['m1', 'm2', 'm3', 'm5'])]);
    eq('鎖の最後の卓の t.seats', L.nextSeats(st, 't3', 4, lg), ['m1', 'm2', 'm3', 'm5']);
    const st2 = mk([hs('h3', 't3', A4)], link);
    eq('鎖の最後の卓が空 → 鎖の前の半荘', L.nextSeats(st2, 't4', 4, lg), A4);
  }

  if (!quiet) console.log('[rounds / hanPos / newPos / hasKai]（5w v3.6 §2：回戦＝倉庫の kai）');
  const ids = (rs) => rs.map((r) => [r.no, r.hanchanIds, r.members]);
  const K = (st, map) => { for (const [hid, k] of Object.entries(map)) st.hanchans.find((h) => h.hanchan_id === hid).kai = k; return st; };
  const TK = (st, tid, k) => { st.tables.find((t) => t.table_id === tid).kai = k; return st; };
  eq('半荘無し → 空の1回戦', ids(L.rounds(mk(), 't1')), [[1, [], []]]);
  eq('卓が無い → []', L.rounds(mk(), 'zz'), []);
  { // 同じ4人で3半荘＝1回戦に3行（1半荘＝1回戦 にしない）
    const st = mk([hs('h1', 't1', A4), hs('h2', 't1', A4), hs('h3', 't1', A4)]);
    eq('kai が無い3半荘 → 1回戦に3行', ids(L.rounds(st, 't1')), [[1, ['h1', 'h2', 'h3'], A4]]);
    eq('newPos＝1回戦 4回目・many なし', L.newPos(st, 't1'), { kai: 1, m: 4, many: false });
    eq('hanPos h2', L.hanPos(st, 't1', 'h2'), { kai: 1, m: 2, many: false });
    eq('別の卓の半荘は入らない', L.rounds(mk([hs('h1', 't1', A4), hs('h9', 't2', B4)]), 't2').map((r) => r.hanchanIds), [['h9']]);
  }
  { // 顔ぶれが替わっても kai が同じなら同じ回戦（機械が区切らない）
    const st = mk([hs('h1', 't1', A4), hs('h2', 't1', B4)]);
    eq('顔ぶれ違い・kai 同じ → 1回戦', ids(L.rounds(st, 't1')), [[1, ['h1', 'h2'], A4]]);
  }
  { // ［次の対局へ］の後＝卓の kai 2・半荘0 → 空の2回戦（顔ぶれ＝t.seats）
    const st = TK(mk([hs('h1', 't1', A4), hs('h2', 't1', A4)], [seat('t1', B4)]), 't1', 2);
    eq('次の対局への後 → 空の2回戦・t.seats', ids(L.rounds(st, 't1')), [[1, ['h1', 'h2'], A4], [2, [], B4]]);
    eq('newPos＝2回戦 1回目・many', L.newPos(st, 't1'), { kai: 2, m: 1, many: true });
    eq('hanPos h2＝1回戦 2回目・many', L.hanPos(st, 't1', 'h2'), { kai: 1, m: 2, many: true });
    eq('hasKai（卓に kai の鍵）', L.hasKai(st, 't1'), true);
    eq('hasKai（鍵なし＝今の倉庫）', L.hasKai(mk([hs('h1', 't1', A4)]), 't1'), false);
  }
  { // 取り消しは自分の kai・回戦の数は卓の kai
    const st = TK(K(mk([hs('h1', 't1', A4), hs('h2', 't1', A4), hs('h3', 't1', ['m1', 'm6', 'm7', 'm8']), hs('h4', 't1', B4)]), { h3: 2, h4: 2 }), 't1', 2);
    st.hanchans.find((h) => h.hanchan_id === 'h3').voided = true;
    eq('取り消しも自分の回戦・顔ぶれは取り消していない半荘', ids(L.rounds(st, 't1')), [[1, ['h1', 'h2'], A4], [2, ['h3', 'h4'], B4]]);
    eq('hanPos 取り消した回は数えない（DUPVOID §2）', L.hanPos(st, 't1', 'h4'), { kai: 2, m: 1, many: true });
    eq('hanPos 取り消した回自身＝その前の生きた数＋1', L.hanPos(st, 't1', 'h3'), { kai: 2, m: 1, many: true });
    eq('newPos 取り消した回は数えない', L.newPos(st, 't1'), { kai: 2, m: 2, many: true });
  }
  { // 写しが古い（卓の kai より半荘の kai が大きい）＝大きい方
    const st = K(mk([hs('h1', 't1', A4), hs('h2', 't1', B4)]), { h2: 2 });
    eq('半荘の kai が卓より大 → 2回戦まで', ids(L.rounds(st, 't1')), [[1, ['h1'], A4], [2, ['h2'], B4]]);
  }
  { // 3人の席の卓
    const st = mk([hs('h1', 't1', A4)], (x) => { x.hanchans.push({ hanchan_id: 'h2', table_id: 't2', seats: ['m5', 'm6', 'm7'], cells: [50000, 30000, 25000] }); });
    eq('4人の卓', L.rounds(st, 't1').map((r) => r.members.length), [4]);
    eq('3人の卓', L.rounds(st, 't2').map((r) => r.members), [['m5', 'm6', 'm7']]);
  }
  { // 鎖（t3→t4）＝回戦は鎖をまたいで続く・頭でも最後でも同じ
    const st = TK(TK(K(mk([hs('h3', 't3', A4)], link, [hs('h4', 't4', A4), hs('h5', 't4', ['m1', 'm2', 'm3', 'm5'])]), { h5: 2 }), 't3', 1), 't4', 2);
    eq('鎖をまたいで1回戦に2行・2回戦', ids(L.rounds(st, 't3')), [[1, ['h3', 'h4'], A4], [2, ['h5'], ['m1', 'm2', 'm3', 'm5']]]);
    eq('鎖の最後の卓から引いても同じ', J(L.rounds(st, 't4')) === J(L.rounds(st, 't3')), true);
    eq('hasKai は鎖の最後の卓で見る', L.hasKai(st, 't3'), true);
  }
  return { p, f };
}

const self = process.argv.includes('--self-test');
const L0 = await import(pathToFileURL(LIB).href);
if (!self) {
  const { p, f } = await run(L0, false);
  console.log('\n' + p + ' passed, ' + f + ' failed');
  process.exit(f ? 1 : 0);
} else {
  const src = fs.readFileSync(LIB, 'utf8');
  const W = [
    ['t.seats が正しくない時に前の半荘へ戻る', "? { seats: t.seats.slice(), from: 'table' } : { seats: null, from: null };",
      "? { seats: t.seats.slice(), from: 'table' } : ((hs) => { const l = hs[hs.length - 1]; return l && okSeats(st, l.seats, n) ? { seats: l.seats.slice(), from: 'hanchan' } : { seats: null, from: null }; })(chainHanchans(st, tableId));"],
    ['他の卓との重なりを見ない', 'if (o && o.some((m) => b.includes(m))) return null;', 'if (false) return null;'],
    ['league:false でも t.seats を使う', 'if (!opts || opts.league !== true) {', 'if (false) {'],
    ['前の半荘の inactive を通す', 'return !!x && x.active !== false;', 'return !!x;'],
    ['取り消した半荘も見る', '.filter((h) => ch.has(h.table_id) && !h.voided)', '.filter((h) => ch.has(h.table_id))'],
    ['kai を見ず全部1回戦', 'const kaiOf = (o) => (o && Number.isInteger(o.kai) && o.kai >= 1 ? o.kai : 1);', 'const kaiOf = (o) => 1;'],
    ['空の今の回戦を出さない', 'const n = curKai(st, tableId);', 'const n = Math.max(1, ...cv.rows.map((r) => kaiOf((st.hanchans || []).find((x) => x.hanchan_id === r.hanchan_id))));'],
    ['今の回戦の顔ぶれに t.seats を使わない', 'if (last && !last.members.length && t && isArr(t.seats)) last.members = t.seats.slice();', ''],
    ['取り消しの顔ぶれを使う', 'if (!e.members.length && !r.voided && h && isArr(h.seats))', 'if (!e.members.length && h && isArr(h.seats))'],
    ['newPos の m を回戦でなく鎖で数える', 'return { kai: r.no, m: r.hanchanIds.length + 1, many: rs.length >= 2 };', 'return { kai: r.no, m: rs.reduce((a, x) => a + x.hanchanIds.length, 0) + 1, many: rs.length >= 2 };'],
    ['hasKai が鍵を見ない', "Object.prototype.hasOwnProperty.call(t, 'kai') && Number.isInteger(t.kai) && t.kai >= 1", 'true'],
  ];
  let p = 0, f = 0;
  console.log('[league-round --self-test] lib をわざと壊して赤になるか');
  if ((await run(L0, true)).f) { console.log('  ✗ 壊す前から赤'); process.exit(1); }
  for (const [n, from, to] of W) {
    if (!src.includes(from)) { f++; console.log('  ✗ ' + n + ' — 壊す所が lib に無い'); continue; }
    const tmp = path.join(path.dirname(LIB), '.league-round.waza.' + p + f + '.mjs');
    fs.writeFileSync(tmp, src.replace(from, to));
    try {
      const M = await import(pathToFileURL(tmp).href);
      if ((await run(M, true)).f) { p++; console.log('  ✓ ' + n); } else { f++; console.log('  ✗ ' + n + ' — 赤にならなかった'); }
    } finally { fs.unlinkSync(tmp); }
  }
  console.log('\n' + p + ' passed, ' + f + ' failed');
  console.log('自己確認: ' + p + '/' + (p + f));
  process.exit(f ? 1 : 0);
}
