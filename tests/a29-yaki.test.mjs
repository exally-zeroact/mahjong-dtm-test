/* a29-yaki.test.mjs — ★A29 やきとり（a29_yaki_sadame v1.2）の答えを手で数えた値で見る★（CI）
 *   §1 lib/hanchan-pt.mjs yakiPt（each／top＝トップは1人・同点は［上家］の順・割らない（v1.2））
 *   §2 消した鍵 yakitori_top_tie は古い行に在っても止めない・返す rules から落とす
 *   §1 lib/room-state.mjs hanchanView＝素点＋飛び賞＋やきとり（合計0）・開催の精算の ten に入る
 *   §4 古いチップ式の枚（extras の 'yaki'・seisan の yakis）は数えず 0 でなければ止める（yaki_old）
 * 使い方: node tests/a29-yaki.test.mjs            … 正解表
 *         node tests/a29-yaki.test.mjs --self-test … lib をわざと壊した写しで正解表が赤になるか（§6 の壊し）
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..');

if (process.argv.includes('--self-test')) {
  // ★壊し★：lib の写しの1か所を替え、この試験（正解表）が赤（exit 1）になるかを数える
  const MUT = [
    // （「each でやきとりの人にも払う」は Y どうしで打ち消し合い答えが同じ＝等しい壊しなので数えない）
    ['each で やきとりでない最初の1人にしか払わない', 'lib/hanchan-pt.mjs', 'for (const y of r) for (const s of N) {', 'for (const y of r) for (const s of N.slice(0, 1)) {'],
    ['同点で［上家］の順を見ない（席の若い人をトップに）', 'lib/hanchan-pt.mjs', 'T = order.filter((s) => T.includes(s));', 'T = T.slice();'],
    ['同点でトップを順の最後の人に', 'lib/hanchan-pt.mjs', 'const t = T[0];', 'const t = T[T.length - 1];'],
    ['同点の人で割る（v1.1 の形に戻す）', 'lib/hanchan-pt.mjs', 'for (const y of r) if (y !== t) { pt10[t] += p; pt10[y] -= p; }', 'for (const y of r) { const to = T.filter((s) => s !== y); if (!to.length) continue; const k = to.length, b0 = Math.floor(p / k), rem = p - b0 * k; to.forEach((s, i) => { const sh = b0 + (i < rem ? 1 : 0); pt10[s] += sh; pt10[y] -= sh; }); }'],
    ['消した鍵を知らない鍵にする（lib）', 'lib/rules.mjs', 'if (!BY.has(key) && !LEGACY.has(key))', 'if (!BY.has(key))'],
    ['消した鍵を返す rules に残す', 'lib/rules.mjs', '  return { ok: true, rules: out };', '  for (const k of LEGACY_KEYS) if (own(rules, k)) out[k] = rules[k];\n  return { ok: true, rules: out };'],
    ['消した鍵で部屋を newer にする（門）', 'lib/room-state.mjs', 'const RULE_SET = new Set([...RULE_KEYS.map((k) => k.key), ...LEGACY_KEYS]);', 'const RULE_SET = new Set(RULE_KEYS.map((k) => k.key));'],
    ['yakiUsed を見ない（やきとり false でも払う）', 'lib/hanchan-pt.mjs', 'if (!(R.yakitori === true && isInt(R.yakitori_pt) && R.yakitori_pt >= 1) || r.length === 0)', 'if (r.length === 0)'],
    // （「top で箱下なしの x を 0 で止めない」は一番高い席が 0 以下になれない＝等しい壊しなので数えない）
    ['半荘の pt にやきとりを足さない', 'lib/room-state.mjs', 'const pt10 = g.pt10.map((x, i) => x + tb.pt10[i] + yk.pt10[i]);', 'const pt10 = g.pt10.map((x, i) => x + tb.pt10[i]);'],
    ['印を読まない', 'lib/room-state.mjs', 'const yk = yakiPt(rules, h.cells, { r: yakiR(h), order });', 'const yk = yakiPt(rules, h.cells, { r: [], order });'],
    ['古い枚の止めを外す（表）', 'lib/room-state.mjs', '&& !yakiOld && ', '&& '],
    ['古い枚を数える（表）', 'lib/room-state.mjs', 'const used = { chip: R.chip_pt10 !== null, shugi: R.shugi_pt10 !== null, yaki: false, tobi: false };', 'const used = { chip: R.chip_pt10 !== null, shugi: R.shugi_pt10 !== null, yaki: yakiUsed(R), tobi: false };'],
    ['古い枚の止めを外す（精算）', 'lib/seisan.mjs', "if (isObj(t.yakis) && Object.values(t.yakis).some((v) => v !== 0)) return { ok: false, err: 'yaki_old', at: [ti] };", ''],
    ['新しい枚を書ける（kindOf）', 'lib/room-state.mjs', "if (kind === 'yaki') return null; // A29 §4", "if (kind === 'yaki') return yakiUsed(rules) ? 'sum0' : null;"],
  ];
  let red = 0;
  for (const [name, file, a, b] of MUT) {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'a29w-'));
    fs.cpSync(path.join(ROOT, 'lib'), path.join(tmp, 'lib'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'tests'));
    fs.copyFileSync(fileURLToPath(import.meta.url), path.join(tmp, 'tests', 'a29-yaki.test.mjs'));
    const fp = path.join(tmp, file);
    const src = fs.readFileSync(fp, 'utf8').replace(/\r\n/g, '\n');
    const n = src.split(a).length - 1;
    if (n !== 1) { console.log('  ✗ 壊し「' + name + '」の元の字が ' + n + ' か所（1 でない）＝壊しが当たらない'); fs.rmSync(tmp, { recursive: true, force: true }); continue; }
    fs.writeFileSync(fp, src.replace(a, () => b));
    const r = spawnSync(process.execPath, [path.join(tmp, 'tests', 'a29-yaki.test.mjs')], { encoding: 'utf8' });
    fs.rmSync(tmp, { recursive: true, force: true });
    if (r.status === 1) { red++; console.log('  ✓ 壊し「' + name + '」→ 赤'); } else console.log('  ✗ 壊し「' + name + '」→ 赤にならない（exit ' + r.status + '）');
  }
  console.log('自己確認: ' + red + '/' + MUT.length);
  process.exitCode = red === MUT.length ? 0 : 1;
} else {
  await main();
}

async function main() {
  const { yakiPt, hanchanPt } = await import('../lib/hanchan-pt.mjs');
  const { emptyState, applyOps, applyOp, hanchanView, tableView, sessionSeisan, kindOf, migrateState } = await import('../lib/room-state.mjs');
  const { seisan } = await import('../lib/seisan.mjs');
  const { defaultRules, rulesOk } = await import('../lib/rules.mjs');

  let p = 0, f = 0;
  const ok = (name, cond, why = '') => { if (cond) { p++; console.log('  ✓ ' + name); } else { f++; console.log('  ✗ ' + name + (why ? ' — ' + why : '')); } };
  const J = JSON.stringify;
  const Y4 = (o = {}) => ({ players: 4, round: 'gosha', yakitori: true, yakitori_pt: 10, ...o });
  const Y3 = (o = {}) => ({ players: 3, round: 'gosha', yakitori: true, yakitori_pt: 10, ...o });
  const eq = (name, R, cells, o, want) => { const g = yakiPt(R, cells, o); ok(name + ' → ' + J(want), g.ok && J(g.pt10) === J(want) && g.pt10.reduce((a, b) => a + b, 0) === 0, J(g)); };
  const C0 = [40000, 30000, 20000, 10000];

  console.log('■ §1 each（既定）：やきとりの各人が、やきとりでない各人に p ずつ（p＝10pt＝100）');
  eq('4人 Y={2}', Y4(), C0, { r: [2] }, [100, 100, -300, 100]);
  eq('4人 Y={1,2}', Y4(), C0, { r: [1, 2] }, [200, -200, -200, 200]);
  eq('4人 Y=全員＝0', Y4(), C0, { r: [0, 1, 2, 3] }, [0, 0, 0, 0]);
  eq('4人 Y=[]＝0（待たない）', Y4(), C0, { r: [] }, [0, 0, 0, 0]);
  eq('4人 r を渡さない＝0', Y4(), C0, {}, [0, 0, 0, 0]);
  eq('3人 Y={0}', Y3(), [45000, 35000, 25000], { r: [0] }, [-200, 100, 100]);
  eq('明示の each も同じ', Y4({ yakitori_to: 'each' }), C0, { r: [2] }, [100, 100, -300, 100]);
  eq('1pt（10）Y={3}', Y4({ yakitori_pt: 1 }), C0, { r: [3] }, [10, 10, 10, -30]);

  console.log('■ §1 top：素点が一番高い席（T）が受け取る');
  eq('top Y={3}・T={0}', Y4({ yakitori_to: 'top' }), C0, { r: [3] }, [100, 0, 0, -100]);
  eq('top Y={1,2}・T={0}（2人から同じ人へ）', Y4({ yakitori_to: 'top' }), C0, { r: [1, 2] }, [200, -100, -100, 0]);
  eq('top Y={0}（トップ自身）＝払わない', Y4({ yakitori_to: 'top' }), C0, { r: [0] }, [0, 0, 0, 0]);
  eq('top Y={0,3}・T={0}＝トップのやきとりも 3 から受け取る', Y4({ yakitori_to: 'top' }), C0, { r: [0, 3] }, [100, 0, 0, -100]);
  const TT = [35000, 35000, 20000, 10000];
  // v1.2（司さん 11-29 16時「なんで割ったりするんどぼけ」）＝同点でもトップは［上家］の順の上の1人・その1人に全額・割らない
  eq('top 同点 T={0,1}・順 0→1＝席0 に全額', Y4({ yakitori_to: 'top' }), TT, { r: [3], order: [0, 1, 2, 3] }, [100, 0, 0, -100]);
  eq('top 同点 T={0,1}・順 1→0＝席1 に全額', Y4({ yakitori_to: 'top' }), TT, { r: [3], order: [1, 0, 2, 3] }, [0, 100, 0, -100]);
  const T3 = [30000, 30000, 30000, 10000];
  eq('top 同点 3人・順 2→0→1＝席2 に全額（p 10）', Y4({ yakitori_to: 'top', yakitori_pt: 1 }), T3, { r: [3], order: [2, 0, 1, 3] }, [0, 0, 10, -10]);
  eq('top 同点 3人・順 1→2→0＝席1 に全額', Y4({ yakitori_to: 'top', yakitori_pt: 1 }), T3, { r: [3], order: [1, 2, 0, 3] }, [0, 10, 0, -10]);
  const TY = [35000, 20000, 10000, 35000];
  eq('top 同点 T={0,3}・y=3・順 0 が先＝席0 が 100', Y4({ yakitori_to: 'top' }), TY, { r: [3], order: [0, 1, 2, 3] }, [100, 0, 0, -100]);
  eq('top 同点 T={0,3}・y=3・順 3 が先＝トップ自身がやきとり＝0', Y4({ yakitori_to: 'top' }), TY, { r: [3], order: [3, 0, 1, 2] }, [0, 0, 0, 0]);
  eq('top 同点 3人・y=0 が順の先＝0（同点の他の人へも払わない）', Y4({ yakitori_to: 'top', yakitori_pt: 1 }), T3, { r: [0], order: [0, 1, 2, 3] }, [0, 0, 0, 0]);
  eq('top 同点 3人・y=0・順 1 が先＝席1 に全額', Y4({ yakitori_to: 'top', yakitori_pt: 1 }), T3, { r: [0], order: [1, 0, 2, 3] }, [-10, 10, 0, 0]);
  eq('top 同点 T={0,1}・Y={0,1,3}・順 1 が先＝席1 が 0 と 3 から', Y4({ yakitori_to: 'top' }), TT, { r: [0, 1, 3], order: [1, 0, 2, 3] }, [-100, 200, 0, -100]);
  eq('top 箱下なし：x は 0 で止める（一番高い席だけ）', Y4({ yakitori_to: 'top', hakoshita: false }), [60000, 30000, 20000, -10000], { r: [3] }, [100, 0, 0, -100]);
  eq('top 3人 Y={2}', Y3({ yakitori_to: 'top' }), [45000, 35000, 25000], { r: [2] }, [100, 0, -100]);
  {
    const g = yakiPt(Y4({ yakitori_to: 'top' }), TT, { r: [3] });
    ok('top 同点で order が無い＝err order（黙って席の順にしない）', !g.ok && g.err === 'order', J(g));
    const h = yakiPt(Y4({ yakitori_to: 'top' }), TT, { r: [3], order: [0, 0, 1, 2] });
    ok('top 同点で order の形が違う＝err order', !h.ok && h.err === 'order', J(h));
    const i = yakiPt(Y4({ yakitori_to: 'top' }), C0, { r: [3] });
    ok('同点でなければ order は要らない', i.ok, J(i));
  }

  console.log('■ §1 使わない時・形');
  eq('yakitori false（pt 10）＝印が在っても 0', Y4({ yakitori: false }), C0, { r: [2] }, [0, 0, 0, 0]);
  eq('yakitori_pt 0＝0', Y4({ yakitori_pt: 0 }), C0, { r: [2] }, [0, 0, 0, 0]);
  for (const [nm, r] of [['昇順でない', [1, 0]], ['重なり', [0, 0]], ['席の外', [4]], ['負', [-1]], ['字', ['0']], ['配列でない', 0], ['小数', [0.5]]]) {
    const g = yakiPt(Y4(), C0, { r });
    ok('r の形が違う（' + nm + '）＝err r', !g.ok && g.err === 'r', J(g));
  }
  ok('cells の形が違う＝err cells', yakiPt(Y4(), [1, 2, 3], { r: [0] }).err === 'cells');
  ok('rules が壊れている＝err rules', yakiPt({ players: 9 }, C0, { r: [0] }).err === 'rules');
  ok('§2 yakitori_to split は弾く', !rulesOk({ players: 4, yakitori_to: 'split' }).ok);
  for (const v of ['others', 'all', 'x', null]) {
    const g = rulesOk({ players: 4, yakitori_to: 'top', yakitori_top_tie: v });
    ok('§2 消した鍵 yakitori_top_tie ' + J(v) + ' が在っても通る・返す rules に無い', g.ok && !Object.prototype.hasOwnProperty.call(g.rules, 'yakitori_top_tie') && g.rules.yakitori_to === 'top', J(g));
  }
  eq('§2 古い行の yakitori_top_tie all でも割らない（落として数える）', Y4({ yakitori_to: 'top', yakitori_top_tie: 'all' }), TT, { r: [3], order: [1, 0, 2, 3] }, [0, 100, 0, -100]);

  console.log('■ §1 hanchanView・開催の精算（素点＋飛び賞＋やきとり・合計0）');
  const R = { ...defaultRules(4), rate: 100, chip_pt10: 20, shugi_pt10: 10, hakoshita: false, round: 'gosha', yakitori: true, yakitori_pt: 10 };
  const SEATS = ['m1', 'm2', 'm3', 'm4'];
  const base = (RR) => {
    const st = emptyState(); st.rules = RR;
    const r = applyOps(st, [
      { op: 'member_add', member_id: 'm1', name: '山田' }, { op: 'member_add', member_id: 'm2', name: '鈴木' },
      { op: 'member_add', member_id: 'm3', name: '佐藤' }, { op: 'member_add', member_id: 'm4', name: '高橋' },
      { op: 'session_add', session_id: 's1', date: '2026-11-20', rate: 100 },
      { op: 'table_add', table_id: 't1', session_id: 's1', label: '卓1' },
    ]);
    if (!r.ok) throw new Error('base：' + J(r.res));
    return r.state;
  };
  const hs = (id, cells, extra = {}) => ({ op: 'hanchan_start', hanchan_id: id, table_id: 't1', seats: SEATS, cells, ...extra });
  const CB = [55000, 30000, 20000, -5000];
  const st0 = applyOps(base(R), [hs('h1', CB)]).state;
  const st1 = applyOps(base(R), [hs('h1', CB, { yaki_r: [3], tobi_to: { r: [0] } })]).state;
  const h0 = hanchanView(R, st0.hanchans[0]), h1 = hanchanView(R, st1.hanchans[0]);
  ok('印なし＝yakiPt10 0・pt は素点＋飛び賞', h0.ok && J(h0.yakiPt10) === J([0, 0, 0, 0]) && J(h0.pt10) === J(hanchanPt(R, CB).pt10), J(h0));
  ok('Y={3}（each）＋飛び賞 席0＝yakiPt10 [100,100,100,−300]・tobiPt10 [100,0,0,−100]', h1.ok && J(h1.yakiPt10) === J([100, 100, 100, -300]) && J(h1.tobiPt10) === J([100, 0, 0, -100]), J(h1));
  ok('pt10＝素点＋飛び賞＋やきとり・合計0', h1.ok && J(h1.pt10) === J(h1.basePt10.map((x, i) => x + h1.tobiPt10[i] + h1.yakiPt10[i])) && h1.pt10.reduce((a, b) => a + b, 0) === 0 && J(h1.basePt10) === J(h0.basePt10));
  {
    const st2 = applyOps(base(R), [hs('h1', CB)]).state;
    const r = applyOp(st2, { op: 'yaki_set', hanchan_id: 'h1', yaki_r: [1, 3], base_version: 1 });
    const v = hanchanView(R, st2.hanchans[0]);
    ok('yaki_set [1,3] の後＝yakiPt10 [200,−200,200,−200]', r.ok && v.ok && J(v.yakiPt10) === J([200, -200, 200, -200]), J(v));
  }
  {
    const s0 = sessionSeisan(st0, 's1'), s1 = sessionSeisan(st1, 's1');
    const d = SEATS.map((m) => s1.ten[m] - s0.ten[m]);
    ok('開催の精算の ten の差＝(やきとり＋飛び賞)×10＝[2000,1000,1000,−4000]', s0.ok && s1.ok && J(d) === J([2000, 1000, 1000, -4000]), J(d));
    const t1 = tableView(st1, 't1');
    ok('表の窓：やきとりは半荘の pt（hanPt10）に入る・窓の yaki は 0', t1.windows.find((w) => w.member_id === 'm4').hanPt10 === h1.pt10[3] && t1.windows.every((w) => w.yaki === 0 && w.yakiPt10 === 0));
  }
  {
    const RT = { ...R, yakitori_to: 'top' };
    const TC = [35000, 35000, 20000, 10000];
    const st = applyOps(base(RT), [hs('h1', TC, { yaki_r: [3], ton_order: ['m2', 'm1', 'm3', 'm4'], seen_cells: TC })]).state;
    const v = hanchanView(RT, st.hanchans[0]);
    ok('top 同点（［上家］の順 m2→m1）＝m2 に全額・合計0', v.ok && J(v.yakiPt10) === J([0, 100, 0, -100]), J(v));
    const RT1 = { ...RT, yakitori_pt: 1 };
    const TC3 = [30000, 30000, 30000, 10000];
    const st3 = applyOps(base(RT1), [hs('h1', TC3, { yaki_r: [3], ton_order: ['m3', 'm1', 'm2', 'm4'], seen_cells: TC3 })]).state;
    const v3 = hanchanView(RT1, st3.hanchans[0]);
    ok('top 同点 3人・［上家］の順 m3→m1→m2＝m3 に全額（[0,0,10,−10]）', v3.ok && J(v3.yakiPt10) === J([0, 0, 10, -10]), J(v3));
    const RL = { ...RT, yakitori_top_tie: 'all' }; // 古い卓の rules に消した鍵が残っている
    const stL = applyOps(base(RL), [hs('h1', TC, { yaki_r: [3], ton_order: ['m2', 'm1', 'm3', 'm4'], seen_cells: TC })]);
    const vL = stL.ok && hanchanView(RL, stL.state.hanchans[0]);
    ok('古い卓の rules に yakitori_top_tie が在っても開ける・m2 に全額', stL.ok && vL.ok && J(vL.yakiPt10) === J([0, 100, 0, -100]), J([stL.ok, vL]));
    const mg = stL.ok && migrateState(JSON.parse(J(stL.state)), RL);
    ok('部屋の門：卓と部屋の rules に yakitori_top_tie が残っていても newer にしない（ok）・埋めた rules から落ちる', mg && mg.gate.mode === 'ok' && mg.st.tables.every((t) => !('yakitori_top_tie' in t.rules)), J(mg && mg.gate));
    const stN = applyOps(base(RT), [hs('h1', TC, { yaki_r: [3] })]).state;
    const vN = hanchanView(RT, stN.hanchans[0]);
    ok('同点で順が無い＝why order（額を出さない）', !vN.ok && vN.why === 'order', J(vN));
  }

  console.log('■ §4 古いチップ式の枚＝数えない・0 でなければ止める');
  {
    const X = (m, value) => ({ table_id: 't1', member_id: m, kind: 'yaki', value, version: 1 });
    const st = applyOps(base(R), [hs('h1', CB)]).state; st.extras.push(X('m1', 1), X('m4', -1));
    const v = tableView(st, 't1');
    ok('表：missing [yaki_old]・extrasOk false', !v.extrasOk && J(v.missing.filter((m) => m.what)) === J([{ what: 'yaki_old' }]), J(v.missing));
    ok('表：古い枚は窓に出さない（yaki 0・yakiPt10 0）・精算へ yakis を渡さない', v.windows.every((w) => w.yaki === 0 && w.yakiPt10 === 0) && v.tableForSeisan.yakis === undefined && v.tableForSeisan.yaki_pt10 === null, J(v.tableForSeisan));
    const z = applyOps(base(R), [hs('h1', CB)]).state; z.extras.push(X('m1', 0));
    ok('表：0 の行だけ＝止めない', tableView(z, 't1').extrasOk);
    ok('kindOf yaki＝null（新しい枚は書かない）', kindOf(R, 'yaki') === null);
    const g = seisan([{ rate: 100, yaki_pt10: 100, hanchans: [{ members: ['A', 'B'], pt10: [10, -10] }], yakis: { A: 1, B: -1 } }]);
    ok('精算：yakis に 0 でない枚＝err yaki_old', !g.ok && g.err === 'yaki_old', J(g));
    const g0 = seisan([{ rate: 100, yaki_pt10: 100, hanchans: [{ members: ['A', 'B'], pt10: [10, -10] }], yakis: { A: 0 } }]);
    ok('精算：0 の枚だけ＝足さずに通る', g0.ok && g0.pt10.A === 10, J(g0));
  }

  console.log(`\n${p} passed, ${f} failed`);
  process.exitCode = f ? 1 : 0;
}
