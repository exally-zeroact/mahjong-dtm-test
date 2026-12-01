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

  if (!quiet) console.log('[rounds]（NEXT2 §0：1半荘＝1回戦）');
  const ids = (rs) => rs.map((r) => [r.no, r.hanchanIds, r.members]);
  eq('半荘無し → []', L.rounds(mk(), 't1'), []);
  eq('卓が無い → []', L.rounds(mk(), 'zz'), []);
  { // 替わる・替わらない（同じ顔ぶれでも1半荘ごとに回戦）
    const st = mk([hs('h1', 't1', A4), hs('h2', 't1', A4), hs('h3', 't1', ['m1', 'm2', 'm3', 'm5'])]);
    eq('3半荘 → 3回戦・席の順', ids(L.rounds(st, 't1')), [[1, ['h1'], A4], [2, ['h2'], A4], [3, ['h3'], ['m1', 'm2', 'm3', 'm5']]]);
    eq('別の卓の半荘は入らない', L.rounds(mk([hs('h1', 't1', A4), hs('h9', 't2', B4)]), 't2').map((r) => r.hanchanIds), [['h9']]);
  }
  { // 取り消しが間・頭・終わり
    const st = mk([hs('h1', 't1', A4), hs('h2', 't1', B4), hs('h3', 't1', A4), hs('h4', 't1', B4)]);
    st.hanchans.find((h) => h.hanchan_id === 'h2').voided = true;
    eq('間の取り消し → 直前の回戦へ・数えない', ids(L.rounds(st, 't1')), [[1, ['h1', 'h2'], A4], [2, ['h3'], A4], [3, ['h4'], B4]]);
    st.hanchans.find((h) => h.hanchan_id === 'h1').voided = true;
    eq('頭の取り消し → 1回戦へ', ids(L.rounds(st, 't1')), [[1, ['h1', 'h2', 'h3'], A4], [2, ['h4'], B4]]);
    st.hanchans.find((h) => h.hanchan_id === 'h4').voided = true;
    eq('終わりの取り消し → 前の回戦へ', ids(L.rounds(st, 't1')), [[1, ['h1', 'h2', 'h3', 'h4'], A4]]);
    st.hanchans.find((h) => h.hanchan_id === 'h3').voided = true;
    eq('全部取り消し → []', L.rounds(st, 't1'), []);
  }
  { // 打ち途中（点がまだ）も1回戦
    const st = mk([hs('h1', 't1', A4), hs('h2', 't1', B4, [30000, null, null, 20000])]);
    eq('点がまだの半荘も回戦', ids(L.rounds(st, 't1')), [[1, ['h1'], A4], [2, ['h2'], B4]]);
  }
  { // 3人の席の卓（顔ぶれの数は席の数）
    const st = mk([hs('h1', 't1', A4)], (x) => { x.hanchans.push({ hanchan_id: 'h2', table_id: 't2', seats: ['m5', 'm6', 'm7'], cells: [50000, 30000, 25000] }); });
    eq('4人の卓', L.rounds(st, 't1').map((r) => r.members.length), [4]);
    eq('3人の卓', L.rounds(st, 't2').map((r) => r.members), [['m5', 'm6', 'm7']]);
  }
  { // 鎖（t3→t4）＝鎖の順・通しで数える・頭でも最後でも同じ
    const st = mk([hs('h3', 't3', A4)], link, [hs('h4', 't4', ['m1', 'm2', 'm3', 'm5'])]);
    eq('鎖を通して2回戦', ids(L.rounds(st, 't3')), [[1, ['h3'], A4], [2, ['h4'], ['m1', 'm2', 'm3', 'm5']]]);
    eq('鎖の最後の卓から引いても同じ', J(L.rounds(st, 't4')) === J(L.rounds(st, 't3')), true);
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
    ['取り消しも回戦に数える', 'if (r.voided) { if (list.length)', 'if (false) { if (list.length)'],
    ['先頭の取り消しを捨てる', 'hanchanIds: [...lead, r.hanchan_id]', 'hanchanIds: [r.hanchan_id]'],
    ['取り消しを次の回戦へ', 'list[list.length - 1].hanchanIds.push(r.hanchan_id); else lead.push(r.hanchan_id); continue;', 'lead.push(r.hanchan_id); continue;'],
    ['顔ぶれを空にする', 'members: h && isArr(h.seats) ? h.seats.slice() : []', 'members: []'],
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
