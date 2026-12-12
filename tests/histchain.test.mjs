/* histchain.test.mjs — HISTCHAIN（定め memory/mahjong_tataki_2026-11-20/histchain_sadame_v1.md・12-12 司さん「同じなら分けるなや」）
 * 途中でルールを替えた卓（next_table_id の鎖）は、戦績の履歴で1行（n＝鎖の全半荘・v＝和）。afterLeave の卓・mergeBlocks の卓も鎖で1つ。
 * node tests/histchain.test.mjs ／ --self-test（lib をわざと壊して赤になるか）
 * 期待（R4＝持ち点・返し 25000・ウマ0・pt10＝(点−25000)/100・チップ1枚 20）：自分＝m1（v2 は名「つかさ」）
 *   s1 12-01：t1 卓1 h1 +100・h2 −50 → 鎖 → t2 卓1（ルール替え chip 10）h3 +30・h4 −80・h5 −40 ＝1行 5回 −40／t3 卓2 h6 +50＝別の行
 *   s2 12-07：t4→t5→t6 卓1 各1回 +100・−50・+30 ＝1行 3回 +80
 *   s3 12-11：t7（取り消した卓・h10）→ t8 h11 +100 ＝1行 1回 +100・行の卓＝t8（取り消していない卓）
 *   s4 12-12：t9 チップだけ m1 +2 → t10 h12 +100 ＝pt：1行 1回 +100／extras：1行 1回 +140・枚 40
 *   s5 12-13：t11（4人）h13 +100 → t12（3人 R3）h14 +100 ＝4人の組と3人の組で各1行・2つの組を並べると1行 2回 +200
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { emptyState, applyOps, tableChain } from '../lib/room-state.mjs';
import { defaultRules } from '../lib/rules.mjs';
import { nameKey } from '../lib/name-key.mjs';

const J = JSON.stringify;
const HERE = path.dirname(fileURLToPath(import.meta.url));
const LIB = path.join(HERE, '..', 'lib', 'my-stats.mjs');
const R4 = { ...defaultRules(4), start_pts: 25000, return_pts: 25000, uma: [0, 0, 0, 0], rate: 100, chip_pt10: 20, tobi: false };
const R4b = { ...R4, chip_pt10: 10 };
const R3 = { ...defaultRules(3), start_pts: 35000, return_pts: 35000, uma: [0, 0, 0], rate: 100, chip_pt10: 20, tobi: false };
function apply(st, ops) { const r = applyOps(st, ops); if (!r.ok) throw new Error('当たらない：' + J(r.res) + ' ' + J(ops[r.res.i] || null)); return r.state; }
const hs = (id, t, seats, cells) => ({ op: 'hanchan_start', hanchan_id: id, table_id: t, seats, cells });
const chip = (t, m, add) => ({ op: 'extra_add', table_id: t, member_id: m, kind: 'chip', add });
const P4 = ['m1', 'm2', 'm3', 'm4'];
function build() {
  let st = emptyState(); st.rules = R4;
  const ses = (id, date) => ({ op: 'session_add', session_id: id, date, rate: 100, place: '雀荘' });
  const tb = (id, s, label) => ({ op: 'table_add', table_id: id, session_id: s, label });
  st = apply(st, [
    ...[['m1', 'つかさ'], ['m2', '森川'], ['m3', 'C'], ['m4', 'D'], ['m5', 'E']].map(([member_id, name]) => ({ op: 'member_add', member_id, name })),
    ses('s1', '2026-12-01'), tb('t1', 's1', '卓1'), tb('t2', 's1', '卓1'), tb('t3', 's1', '卓2'),
    ses('s2', '2026-12-07'), tb('t4', 's2', '卓1'), tb('t5', 's2', '卓1'), tb('t6', 's2', '卓1'),
    ses('s3', '2026-12-11'), tb('t7', 's3', '卓1'), tb('t8', 's3', '卓1'),
    ses('s4', '2026-12-12'), tb('t9', 's4', '卓1'), tb('t10', 's4', '卓1'),
    ses('s5', '2026-12-13'), tb('t11', 's5', '卓1'), tb('t12', 's5', '卓1'),
  ]);
  st.tables.find((t) => t.table_id === 't2').rules = R4b;
  st.tables.find((t) => t.table_id === 't12').rules = R3;
  st = apply(st, [
    hs('h1', 't1', P4, [35000, 27000, 23000, 15000]), hs('h2', 't1', P4, [20000, 32000, 26000, 22000]),
    hs('h3', 't2', P4, [28000, 26000, 24000, 22000]), hs('h4', 't2', P4, [17000, 33000, 27000, 23000]), hs('h5', 't2', P4, [21000, 33000, 27000, 19000]),
    hs('h6', 't3', ['m1', 'm2', 'm3', 'm5'], [30000, 32000, 21000, 17000]),
    hs('h7', 't4', P4, [35000, 27000, 23000, 15000]), hs('h8', 't5', P4, [20000, 32000, 26000, 22000]), hs('h9', 't6', P4, [28000, 26000, 24000, 22000]),
    hs('h10', 't7', P4, [60000, 20000, 12000, 8000]), hs('h11', 't8', P4, [35000, 27000, 23000, 15000]),
    { op: 'table_seats', table_id: 't9', seats: P4 }, chip('t9', 'm1', 2), chip('t9', 'm2', -2), hs('h12', 't10', P4, [35000, 27000, 23000, 15000]),
    hs('h13', 't11', P4, [35000, 27000, 23000, 15000]), hs('h14', 't12', ['m1', 'm2', 'm3'], [45000, 32000, 28000]),
  ]);
  const link = (a, b) => { st.tables.find((t) => t.table_id === a).next_table_id = b; };
  link('t1', 't2'); link('t4', 't5'); link('t5', 't6'); link('t7', 't8'); link('t9', 't10'); link('t11', 't12');
  st = apply(st, [{ op: 'table_edit', table_id: 't7', voided: true }]);
  const { settles, ...rest } = st; void settles;
  return rest;
}
/* 壊れた鎖（倉庫の形では起きない・lib の守り）：s6 12-14 tA→tX・tB→tX（前が2つ＝部屋の画面 tableChain は後に並ぶ tB を前にする）／s7 12-15 tR1→tR2→tR3→tR1（輪）
 *   各卓 1回 +100（35000）。期待：12/14＝tA 1回 +100・tB＋tX 2回 +200（@tB）／12/15＝輪は1行 3回 +300（@tR1） */
function build2() {
  let st = emptyState(); st.rules = R4;
  const T = ['tA', 'tB', 'tX', 'tR1', 'tR2', 'tR3'];
  st = apply(st, [
    ...[['m1', 'つかさ'], ['m2', '森川'], ['m3', 'C'], ['m4', 'D']].map(([member_id, name]) => ({ op: 'member_add', member_id, name })),
    { op: 'session_add', session_id: 's6', date: '2026-12-14', rate: 100, place: '雀荘' }, { op: 'session_add', session_id: 's7', date: '2026-12-15', rate: 100, place: '雀荘' },
    ...T.map((id) => ({ op: 'table_add', table_id: id, session_id: id[1] === 'R' ? 's7' : 's6', label: '卓1' })),
    ...T.map((id) => hs('h' + id, id, P4, [35000, 27000, 23000, 15000])),
  ]);
  const link = (a, b) => { st.tables.find((t) => t.table_id === a).next_table_id = b; };
  link('tA', 'tX'); link('tB', 'tX'); link('tR1', 'tR2'); link('tR2', 'tR3'); link('tR3', 'tR1');
  const { settles, ...rest } = st; void settles;
  return rest;
}
function anon(st, me) {
  const map = new Map();
  const to = (m) => (m === null || m === undefined || me.includes(m) ? m : (map.has(m) ? map.get(m) : (map.set(m, 'o' + (map.size + 1)), map.get(m))));
  const x = JSON.parse(J(st));
  delete x.members;
  for (const h of x.hanchans) h.seats = h.seats.map(to);
  for (const t of x.tables) if (Array.isArray(t.seats)) t.seats = t.seats.map(to);
  for (const e of x.extras) e.member_id = to(e.member_id);
  return x;
}
const v1p = (rows) => [{ after: null, data: { ok: true, rows, more: false, next_after: null, at: 'T0', unlinked: { room: 1 } } }];
const v2p = (rows) => [{ after: null, data: { ok: true, v: 2, rows, more: false, next_after: null, at: 'T0' } }];
const inRow = (st) => ({ room_id: 'r1', kind: 'room', name: '金曜会', side: 'in', me: ['m1'], st });
const KT = nameKey('つかさ'), KY = nameKey('森川');
const sig = (rows) => rows.map((r) => r.date + ' ' + r.label + ' ' + r.n + '回 ' + r.v + (r.ex ? ' 枚' + r.ex : '') + ' @' + r.table_id);

async function run(L, quiet) {
  let p = 0, f = 0;
  const ok = (name, cond, why = '') => { if (cond) { p++; if (!quiet) console.log('  ✓ ' + name); } else { f++; if (!quiet) console.log('  ✗ ' + name + (why ? ' — ' + why : '')); } };
  const st = build();
  const pt = L.myStats(v1p([inRow(st)]), { mode: 'pt' });
  const g4 = pt.groups?.[4], g3 = pt.groups?.[3];
  const rows = g4 ? L.histTables([g4], '4') : [];
  const want = ['2026-12-13 卓1 1回 100 @t11', '2026-12-12 卓1 1回 100 @t10', '2026-12-11 卓1 1回 100 @t8', '2026-12-07 卓1 3回 80 @t4', '2026-12-01 卓1 5回 -40 @t1', '2026-12-01 卓2 1回 50 @t3'];
  ok('pt 4人：鎖は1行（12/01 卓1＝5回 −40・12/07＝3回 +80・取り消した頭は t8 で開く）', J(sig(rows)) === J(want), J(sig(rows)));
  ok('pt 4人：行の和＝g.v（合計は変わらない＝390）', g4 && rows.reduce((a, r) => a + r.v, 0) === g4.v && g4.v === 390, J(g4?.v));
  ok('pt 4人：半荘の数の和＝g.n（12）', g4 && rows.reduce((a, r) => a + r.n, 0) === g4.n && g4.n === 12, J(g4?.n));
  const c1 = rows.find((r) => r.date === '2026-12-01' && r.label === '卓1');
  ok('12/01 卓1 の行の半荘＝h1〜h5（2つの卓の全部）', c1 && J(c1.games.map((x) => x.hanchan_id).sort()) === J(['h1', 'h2', 'h3', 'h4', 'h5']), J(c1?.games.map((x) => x.hanchan_id)));
  const kk = rows.map((r) => r.k);
  ok('行の鍵は重ならない', new Set(kk).size === kk.length, J(kk));
  const ex = L.myStats(v1p([inRow(st)]), { mode: 'extras' }).groups?.[4];
  const re = ex ? L.histTables([ex], '4') : [];
  const s4 = re.filter((r) => r.date === '2026-12-12');
  ok('extras：枚だけの頭（t9）と次の卓（t10）は1行 1回 +140・枚 40', s4.length === 1 && s4[0].n === 1 && s4[0].v === 140 && s4[0].ex === 40, J(sig(s4)));
  ok('extras：行の和＝g.v', ex && re.reduce((a, r) => a + r.v, 0) === ex.v, J([ex?.v, sig(re)]));
  const r3 = g3 ? L.histTables([g3], '3') : [];
  ok('人数を替えた鎖：3人の組の中は1行（12/13 1回 +100）', J(sig(r3)) === J(['2026-12-13 卓1 1回 100 @t12']), J(sig(r3)));
  const rb = g4 && g3 ? L.histTables([g4, g3], 'all') : [];
  const s5 = rb.filter((r) => r.date === '2026-12-13');
  ok('人数を替えた鎖：2つの組を並べると1行 2回 +200', s5.length === 1 && s5[0].n === 2 && s5[0].v === 200, J(sig(s5)));
  const tn = L.myStats(v1p([inRow(st)]), { mode: 'ten' }).groups?.[4];
  const rt = tn ? L.histTables([tn], '4') : [];
  const stm = apply(st, [{ op: 'table_edit', table_id: 't5', voided: true }]); // taiketsu 任意 a：鎖の途中（t5）を取り消しても t4→t6 は1行
  const gm = L.myStats(v1p([inRow(stm)]), { mode: 'pt' }).groups?.[4];
  const rm = gm ? L.histTables([gm], '4').filter((r) => r.date === '2026-12-07') : [];
  ok('鎖の途中を取り消しても1行（12/07 2回 +130）', J(sig(rm)) === J(['2026-12-07 卓1 2回 130 @t4']), J(sig(rm)));
  ok('ten：12/01 卓1 は1行・額の和＝(100−50+30−80−40)×10＝−400', rt.filter((r) => r.date === '2026-12-01' && r.label === '卓1').map((r) => r.v).join() === '-400', J(sig(rt)));

  if (!quiet) console.log('■ 名前の戦績（v2・人の頁の形）');
  const v2 = L.myNameStats(v2p([{ room_id: 'r1', kind: 'shared', name: '金曜会', side: 'in', st }]), { mode: 'pt' });
  const T = v2.ok && v2.names.find((x) => x.key === KT);
  const rv = T ? L.histTables([T.groups[4]], KT) : [];
  ok('v2 つかさ：12/01 卓1＝1行 5回 −40', J(sig(rv.filter((r) => r.date === '2026-12-01'))) === J(['2026-12-01 卓1 5回 -40 @t1', '2026-12-01 卓2 1回 50 @t3']), J(sig(rv)));

  if (!quiet) console.log('■ 出た後の卓（afterLeave.tables）');
  const out = { room_id: 'r2', kind: 'room', name: '出た部屋', side: 'out', me: ['m1'], st: anon(st, ['m1']), al: { t: ['t1', 't2', 't3'], h: [] } };
  const al = L.myStats(v1p([inRow(st), out]), { mode: 'pt' });
  const at = al.ok ? (al.afterLeave.find((a) => a.room_id === 'r2')?.tables || []) : null;
  ok('出た後の卓：鎖 t1→t2 は1つ（12/01 卓1・12/01 卓2 の2つ）', J(at) === J([{ date: '2026-12-01', label: '卓1' }, { date: '2026-12-01', label: '卓2' }]), J(at));

  if (!quiet) console.log('■ 名前を統一の止めの卓（mergeBlocks）');
  const mb = L.mergeBlocks(v2p([{ room_id: 'r1', kind: 'shared', name: '金曜会', side: 'in', st }]), [[KT], [KY]]);
  const bs = mb.ok ? mb.blocks.map((b) => b.date + ' ' + b.label + ' @' + b.table_id) : null;
  ok('止めの卓：鎖は1つ（12/01 卓1 は1回だけ・12/07 も1回）', bs && bs.filter((x) => x.startsWith('2026-12-01 卓1')).length === 1 && bs.filter((x) => x.startsWith('2026-12-07')).length === 1 && bs.filter((x) => x.startsWith('2026-12-01 卓2')).length === 1, J(bs));

  if (!quiet) console.log('■ 壊れた鎖（前が2つ・輪）');
  const st2 = build2();
  const g2 = L.myStats(v1p([inRow(st2)]), { mode: 'pt' }).groups?.[4];
  const r2 = g2 ? L.histTables([g2], '4') : [];
  ok('前が2つ：部屋の画面と同じ組（12/14 tB＋tX＝1行 2回 +200・tA は別の1行）', J(sig(r2.filter((r) => r.date === '2026-12-14')).sort()) === J(['2026-12-14 卓1 1回 100 @tA', '2026-12-14 卓1 2回 200 @tB']), J(sig(r2)));
  const hx = r2.find((r) => r.games.some((x) => x.hanchan_id === 'htX'));
  ok('前が2つ：tX の行の鎖の頭＝部屋の画面の頭（tableChain の先頭）', hx && hx.games.every((x) => x.chain_id === tableChain(st2, 'tX')[0]), J([hx?.games.map((x) => x.chain_id), tableChain(st2, 'tX')[0]]));
  ok('輪：1行 3回 +300（12/15・@tR1）', J(sig(r2.filter((r) => r.date === '2026-12-15'))) === J(['2026-12-15 卓1 3回 300 @tR1']), J(sig(r2)));
  ok('壊れた鎖：行の和＝g.v（600）', g2 && r2.reduce((a, r) => a + r.v, 0) === g2.v && g2.v === 600, J([g2?.v, sig(r2)]));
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
    ['履歴の鍵を卓に戻す', "x.session_id + '|' + (x.chain_id ?? x.table_id)", "x.session_id + '|' + x.table_id"],
    ['鎖の頭を自分にする', 'chainHead.get(t.table_id) ?? t.table_id', 't.table_id'],
    ['出た後の卓を鎖でまとめない', 'if (seenT.has(hd)) continue;', ''],
    ['止めの卓を鎖でまとめない', 'if (seenB.has(bk)) return;', ''],
    ['半荘に鎖の頭を付けない', 'at: { ...at, chain_id: hd }', 'at'],
    ['前が2つで先の方を前にする（部屋の画面と違う）', 'if (t.next_table_id != null) prev.set(', 'if (t.next_table_id != null && !prev.has(t.next_table_id)) prev.set('],
    ['輪をまとめない（止まった所を頭）', 'if (ring) h = up.reduce(', 'if (false) h = up.reduce('],
  ];
  let p = 0, f = 0;
  console.log('[histchain --self-test] lib をわざと壊して赤になるか');
  if ((await run(L0, true)).f) { console.log('  ✗ 壊す前から赤'); process.exit(1); }
  for (const [n, from, to] of W) {
    if (!src.includes(from)) { f++; console.log('  ✗ ' + n + ' — 壊す所が lib に無い'); continue; }
    const tmp = path.join(path.dirname(LIB), '.histchain.waza.' + p + f + '.mjs');
    fs.writeFileSync(tmp, src.replace(from, to));
    try {
      const M = await import(pathToFileURL(tmp).href);
      if ((await run(M, true)).f) { p++; console.log('  ✓ ' + n); } else { f++; console.log('  ✗ ' + n + ' — 赤にならなかった'); }
    } catch (e) { p++; console.log('  ✓ ' + n + '（投げた：' + String(e.message).slice(0, 60) + '）'); } finally { fs.unlinkSync(tmp); }
  }
  console.log('self-test ' + p + '/' + W.length);
  console.log(p + ' passed, ' + f + ' failed');
  process.exit(f ? 1 : 0);
}
