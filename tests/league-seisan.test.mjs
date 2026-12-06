/*
 * league-seisan（LGFIX v4 F5・F2）：リーグの通しの精算 leagueSeisan / leagueBreakdown と、点が入ったか leaguePlayed の期待値（手で出した数）。
 * 使い方: node tests/league-seisan.test.mjs
 */
import { emptyState, applyOps, sessionSeisan, leagueSeisan, leagueBreakdown } from '../lib/room-state.mjs';
import { leaguePlayed } from '../lib/league-rank.mjs';
import { defaultRules } from '../lib/rules.mjs';

let p = 0, f = 0;
const ok = (name, cond, why = '') => { if (cond) { p++; console.log('  ✓ ' + name); } else { f++; console.log('  ✗ ' + name + (why ? ' — ' + why : '')); } };
const J = JSON.stringify;
const clone = (x) => JSON.parse(J(x));
const byOf = (o) => Object.fromEntries(Object.entries(o || {}).filter(([, x]) => x !== 0).sort());
// 返し＝持ち点・ウマ0・rate 100＝円＝(素点−25000)/100×100
const R4 = { ...defaultRules(4), start_pts: 25000, return_pts: 25000, uma: [0, 0, 0, 0], rate: 100, tobi: false };
const DIRECT = { direct: true, role: 'kan' };
function must(st, ops) { const r = applyOps(st, ops, DIRECT); if (!r.ok) throw new Error('当たらない：' + J(r.res) + ' ' + J(ops)); return r.state; }
const S = ['m1', 'm2', 'm3', 'm4'];
let st = emptyState(); st.rules = R4;
st = must(st, [
  ...S.map((m, i) => ({ op: 'member_add', member_id: m, name: ['山田', '鈴木', '佐藤', '高橋'][i] })),
  { op: 'session_add', session_id: 's1', date: '2026-12-01', rate: 100 },
  { op: 'table_add', table_id: 't1', session_id: 's1', label: '卓1' },
]);
ok('(P0) 半荘なし＝点は入っていない', leaguePlayed(st) === false);
st = must(st, [{ op: 'hanchan_start', hanchan_id: 'h1', table_id: 't1', seats: S, cells: [45000, 30000, 15000, 10000] }]); // 日1：A+2000 B+500 C−1000 D−1500
ok('(P1) 半荘1つ＝点が入った', leaguePlayed(st) === true);
st = must(st, [
  { op: 'session_add', session_id: 's2', date: '2026-12-03', rate: 100 },
  { op: 'table_add', table_id: 't2', session_id: 's2', label: '卓1' },
  { op: 'hanchan_start', hanchan_id: 'h2', table_id: 't2', seats: S, cells: [10000, 15000, 30000, 45000] }, // 日2：A−1500 B−1000 C+500 D+2000
  { op: 'table_add', table_id: 't3', session_id: 's2', label: '卓2' },
  { op: 'hanchan_start', hanchan_id: 'h3', table_id: 't3', seats: S, cells: [20000, 30000, 35000, 15000] }, // 日2 卓2：A−500 B+500 C+1000 D−1000
]);
const d1 = sessionSeisan(st, 's1'), d2 = sessionSeisan(st, 's2');
ok('(D1) 日1 の精算＝A+2000 B+500 C−1000 D−1500', d1.ok && J(byOf(d1.ten)) === J({ m1: 2000, m2: 500, m3: -1000, m4: -1500 }), J(d1.ten));
ok('(D2) 日2 の精算（2卓）＝A−2000 B−500 C+1500 D+1000', d2.ok && J(byOf(d2.ten)) === J({ m1: -2000, m2: -500, m3: 1500, m4: 1000 }), J(d2.ten));
const L = leagueSeisan(st, ['s1', 's2']);
ok('(L1) 通し＝A0 B0 C+500 D−500（2日を足した額・二重に数えない）・missing 0', L.ok && J(byOf(L.ten)) === J({ m3: 500, m4: -500 }) && L.missing.length === 0, J(L));
ok('(L2) 通しの払いは1本＝D→C 500', L.ok && J(L.pay) === J([{ from: 'm4', to: 'm3', ten: 500 }]), J(L.pay));
const B = leagueBreakdown(st, ['s1', 's2']);
ok('(B1) 1人ずつ：半荘 n＝A 3・卓3・期間 12-01〜12-03', B.by && B.by.m1.n === 3 && B.tables === 3 && B.date === '2026-12-01' && B.dateTo === '2026-12-03', J({ n: B.by && B.by.m1.n, t: B.tables, d: B.date, d2: B.dateTo }));
ok('(B2) 1人ずつ：kei[100] の和＝日ごとの和（A 0・C +5.0pt＝50・D −50）', B.by && (B.by.m1.kei[100] || 0) === 0 && B.by.m3.kei[100] === 50 && B.by.m4.kei[100] === -50, J(B.by && [B.by.m1.kei, B.by.m3.kei, B.by.m4.kei]));
// 取り消した卓・日は数えない
const sv = clone(st); sv.tables.find((t) => t.table_id === 't3').voided = true;
const Lv = leagueSeisan(sv, ['s1', 's2']);
ok('(V1) 日2 卓2 を取り消す＝A+500 B−500 C−500 D+500', Lv.ok && J(byOf(Lv.ten)) === J({ m1: 500, m2: -500, m3: -500, m4: 500 }), J(Lv.ten));
const sh = clone(st); for (const h of sh.hanchans) h.voided = true;
ok('(P2) 半荘を全部取り消す＝点は入っていない', leaguePlayed(sh) === false);
const ss = clone(st); ss.sessions.find((s) => s.session_id === 's1').voided = true; ss.hanchans = ss.hanchans.filter((h) => h.table_id === 't1');
ok('(P3) 取り消した日にだけ点＝点は入っていない', leaguePlayed(ss) === false);
// 入っていない物（日1 に入れかけの半荘）＝ missing に出る（画面は円を出さない）
const sm = must(st, [{ op: 'hanchan_start', hanchan_id: 'h4', table_id: 't1', seats: S, cells: [30000, null, null, null] }]);
const Lm = leagueSeisan(sm, ['s1', 's2']);
ok('(M1) 日1 に入っていない半荘＝missing に sid s1 で出る', Array.isArray(Lm.missing) && Lm.missing.some((m) => m.sid === 's1'), J(Lm.missing));
ok('(M2) 入れかけの1人分の点だけでも点が入った', leaguePlayed(must(emptyLeague(), [{ op: 'hanchan_start', hanchan_id: 'hx', table_id: 'tx', seats: S, cells: [30000, null, null, null] }])) === true);
const Lu = leagueSeisan(st, ['s1', 'nai']);
ok('(U1) 無い日を渡す＝ok:false（円を出さない）', Lu.ok === false, J(Lu));
function emptyLeague() {
  let e = emptyState(); e.rules = R4;
  return must(e, [...S.map((m) => ({ op: 'member_add', member_id: m, name: m })), { op: 'session_add', session_id: 'sx', date: '2026-12-05', rate: 100 }, { op: 'table_add', table_id: 'tx', session_id: 'sx', label: '卓1' }]);
}
console.log('\n' + p + ' passed, ' + f + ' failed');
process.exit(f ? 1 : 0);
