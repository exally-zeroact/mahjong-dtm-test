/*
 * A14g（tataki/a14g_sadame_v1.md §3）覚えたルールの取り込み（js/rules-memory.mjs）＝期待値。
 */
import { fromMemory, pickStart, HIDDEN } from '../js/rules-memory.mjs';
import { defaultRules } from '../lib/rules.mjs';
import { swapPlayers, PLAYERS_KEYS } from '../js/gamen-rules.mjs';
import { comboOf, playersLabel, comboPlayers } from '../lib/players-label.mjs';

let p = 0, f = 0;
const ok = (name, cond, why = '') => { if (cond) { p++; console.log('  ✓ ' + name); } else { f++; console.log('  ✗ ' + name + (why ? ' — ' + why : '')); } };
const J = JSON.stringify;
const M4 = { ...defaultRules(4), start_pts: 30000, return_pts: 30000, uma: [20, 10, -10, -20], rate: 50, tobi_pt: 20, chip_pt10: 25 };
const M3 = { ...defaultRules(3), start_pts: 40000, return_pts: 45000, uma: [15, 0, -15], rate: 200 };

console.log('■ fromMemory');
ok('null → null（覚え無し）', fromMemory(null, 4) === null);
ok('undefined → null', fromMemory(undefined, 3) === null);
ok('配列 → bad', fromMemory([], 4) === 'bad');
ok('字 → bad', fromMemory('x', 4) === 'bad');
ok('人数違い（3人の覚えを4人で）→ bad', fromMemory(M3, 4) === 'bad');
ok('持ち点が字 → bad', fromMemory({ ...M4, start_pts: '30000' }, 4) === 'bad');
ok('知らない鍵 → bad', fromMemory({ ...M4, zzz: 1 }, 4) === 'bad');
ok('ウマの合計が0でない → bad', fromMemory({ ...M4, uma: [20, 10, -10, -10] }, 4) === 'bad');
const g = fromMemory(M4, 4);
ok('持ち点 30000・返し 30000・ウマ 20/10/−10/−20・レート 50・飛び賞 20・チップ 2.5 はそのまま', g && g.start_pts === 30000 && g.return_pts === 30000 && J(g.uma) === J([20, 10, -10, -20]) && g.rate === 50 && g.tobi_pt === 20 && g.chip_pt10 === 25, J(g));
const old = fromMemory({ ...M4, round: 'gosha', tie: 'split', tobi_from: 'all', kyotaku_end: 'kieru' }, 4);
ok('古い覚え gosha/split/all/kieru → none/kamicha/busted/top', old && old.round === 'none' && old.tie === 'kamicha' && old.tobi_from === 'busted' && old.kyotaku_end === 'top', J(old && HIDDEN.map((k) => old[k])));
ok('レート null（なし）は null のまま', fromMemory({ ...M4, rate: null }, 4).rate === null);
ok('箱下 なし・0点ちょうど 飛びでない は残す', (() => { const r = fromMemory({ ...M4, hakoshita: false, tobi_zero: false }, 4); return r.hakoshita === false && r.tobi_zero === false; })());
ok('元の obj を書き換えない', (() => { const o = { ...M4, round: 'gosha' }; fromMemory(o, 4); return o.round === 'gosha'; })());

console.log('■ pickStart');
let s = pickStart({ ok: false, err: 'net' });
ok('読めない → unread・4人・覚え無し', s.unread === true && s.players === 4 && s.memory[3] === null && s.memory[4] === null);
s = pickStart({ ok: true });
ok('rules が無い返し → unread', s.unread === true);
s = pickStart(null);
ok('null の返し → unread', s.unread === true);
s = pickStart({ ok: true, rules: { 3: null, 4: null }, last: null });
ok('覚え無し → 帯なし・4人', s.unread === false && s.bad.length === 0 && s.players === 4);
s = pickStart({ ok: true, rules: { 3: M3, 4: M4 }, last: 3 });
ok('last 3 → 3人で開く・両方使える', s.players === 3 && s.memory[3].start_pts === 40000 && s.memory[4].start_pts === 30000);
s = pickStart({ ok: true, rules: { 3: M3, 4: M4 }, last: 4 });
ok('last 4 → 4人', s.players === 4);
s = pickStart({ ok: true, rules: { 3: M3, 4: null } });
ok('last 無し（古い倉庫）で3人だけ覚え → 3人', s.players === 3);
s = pickStart({ ok: true, rules: { 3: M3, 4: { bad: 1 } }, last: 4 });
ok('4人が崩れ・last 4 → 4人で開き bad=[4]・3人は使える', s.players === 4 && J(s.bad) === '[4]' && s.memory[4] === null && s.memory[3].start_pts === 40000);
s = pickStart({ ok: true, rules: { 3: M3, 4: M4 }, last: 7 });
ok('last が変な値 → 4人', s.players === 4);

console.log('■ A20 §1-7 途中で人数を押す（swapPlayers）');
{
  // 今の卓：4人・レート 50・チップ 2.5・ウマ 30/10・持ち点 30000／返し 30000・赤 3
  const cur = { ...defaultRules(4), rate: 50, chip_pt10: 25, uma: [30, 10, -10, -30], start_pts: 30000, return_pts: 30000 };
  const keep = JSON.stringify(cur);
  ok('人数で既定が違う鍵は aka・kita・return_pts・start_pts・uma の5つ', J([...PLAYERS_KEYS].sort()) === J(['aka', 'kita', 'return_pts', 'start_pts', 'uma']), J(PLAYERS_KEYS));
  const a = swapPlayers(cur, 3, { ...M3, aka: 1, kita: 'none' });
  ok('覚え在り→3人：持ち点 40000・返し 45000・ウマ 15/0/−15・赤 1・北 none は覚えから', a.players === 3 && a.start_pts === 40000 && a.return_pts === 45000 && J(a.uma) === J([15, 0, -15]) && a.aka === 1 && a.kita === 'none', J(a));
  ok('覚え在り→3人：レート 50・チップ 2.5 は今の卓のまま（覚えのレート 200 を持ち込まない）', a.rate === 50 && a.chip_pt10 === 25);
  const b = swapPlayers(cur, 3, null);
  ok('覚え無し→3人：35000／40000・15/0/−15・赤 2・北 nuki（既定）・レート 50 のまま', b.start_pts === 35000 && b.return_pts === 40000 && J(b.uma) === J([15, 0, -15]) && b.aka === 2 && b.kita === 'nuki' && b.rate === 50, J(b));
  const c = swapPlayers(cur, 3, 'bad');
  ok('覚えが読めない→3人：既定（覚え無しと同じ値）', J(c) === J(b));
  const tn = [{ id: 'x1', name: 'リーチ代', pt10: 10, sum0: true }], t3 = swapPlayers({ ...cur, tane_custom: tn }, 3, { ...M3, tane_custom: [] }), t4 = swapPlayers(t3, 4, null);
  ok('CUSTOM-A2［人を替える］で 4→3→4人にしても自由な項目は今の卓のまま（覚えの項目に替わらない）', J(t3.tane_custom) === J(tn) && J(t4.tane_custom) === J(tn), J([t3.tane_custom, t4.tane_custom]));
  ok('今の卓の rules は変えない', JSON.stringify(cur) === keep);
  const d = swapPlayers(b, 4, null);
  ok('3→4（覚え無し）：25000／30000・20/10/−10/−20・赤 3・北 none・レート 50', d.players === 4 && d.start_pts === 25000 && d.return_pts === 30000 && J(d.uma) === J([20, 10, -10, -20]) && d.aka === 3 && d.kita === 'none' && d.rate === 50, J(d));
}

console.log('■ yon3 v1.1 §4（4人3打ち＝組 4y・覚えは別・last は字）');
{
  const M4y = { ...M4, start_pts: 45000, return_pts: 45000, yon3: true };
  ok('comboOf：4人 4・3人 3・4人3打ち 4y・形違い null', comboOf(M4) === '4' && comboOf(M3) === '3' && comboOf(M4y) === '4y' && comboOf({ ...M4, yon3: false }) === '4' && comboOf(null) === null && comboOf({ players: 5 }) === null);
  ok('playersLabel：4人／3人／4人3打ち', playersLabel(M4) === '4人' && playersLabel(M3) === '3人' && playersLabel(M4y) === '4人3打ち' && comboPlayers('4y') === 4);
  const y = fromMemory(M4y, '4y');
  ok('4y の覚えを 4y で → 45000・yon3 true', y && y.start_pts === 45000 && y.yon3 === true, J(y));
  ok('4人打ちの覚えを 4y で → bad・4y の覚えを 4 で → bad', fromMemory(M4, '4y') === 'bad' && fromMemory(M4y, 4) === 'bad');
  ok('3人で yon3 true → bad', fromMemory({ ...M3, yon3: true }, 3) === 'bad');
  let t = pickStart({ ok: true, rules: { 3: M3, 4: M4, '4y': M4y }, last: '4y' });
  ok("last '4y' → 4y で開く（players 4）・4 と 4y は別の覚え", t.combo === '4y' && t.players === 4 && t.memory['4y'].start_pts === 45000 && t.memory[4].start_pts === 30000 && !('yon3' in t.memory[4]), J(t));
  t = pickStart({ ok: true, rules: { 3: M3, 4: { ...M4, start_pts: 45000, return_pts: 45000 }, '4y': null }, last: '4' });
  ok("止め5：'4y' 無し・'4' 在り → '4y' は '4' の 45000＋yon3 true", t.memory['4y'] && t.memory['4y'].start_pts === 45000 && t.memory['4y'].yon3 === true && !('yon3' in t.memory[4]) && t.combo === '4', J(t.memory['4y']));
  t = pickStart({ ok: true, rules: { 3: M3, 4: null, '4y': null }, last: '4y' });
  ok("'4' も '4y' も無し・last '4y' → 3人の覚えで開く（覚えの無い組で開かない）", t.memory['4y'] === null && t.combo === '3');
  t = pickStart({ ok: true, rules: { 3: M3, 4: M4, '4y': { bad: 1 } }, last: '4y' });
  ok("'4y' が崩れ → bad に '4y'・'4' から作らない・4y で開く", J(t.bad) === J(['4y']) && t.memory['4y'] === null && t.combo === '4y');
  ok("last の字 '3'・'4' も古い数 3・4 も受ける", pickStart({ ok: true, rules: { 3: M3, 4: M4 }, last: '3' }).combo === '3' && pickStart({ ok: true, rules: { 3: M3, 4: M4 }, last: 4 }).combo === '4' && pickStart({ ok: true, rules: { 3: M3, 4: M4 }, last: 3 }).players === 3);
  ok('4人打ちの覚えだけの古い返し（4y 鍵が無い）→ 4y は 4 から作る', (() => { const u = pickStart({ ok: true, rules: { 3: null, 4: M4 }, last: 4 }); return u.memory['4y'] && u.memory['4y'].yon3 === true && u.memory['4y'].start_pts === 30000; })());
}

console.log(`rules-memory ${p}/${p + f}`);
console.log('KEKKA ' + JSON.stringify({ passed: p, failed: f, mimiso: 0 }));   // ci-3tsu（tools/_bunrui.mjs）が読む約束の行
if (f) process.exit(1);
