/*
 * LGMIX（memory/mahjong_tataki_2026-11-20/lgmix_sadame.md v3 §3・§5）リーグの「ほかの打ち方」（lib/league-alt.mjs）＝期待値
 *   §3 欄（rules_alt／rules_alt2）・送る鍵（作る＝alt2 は入の時だけ・直す＝在るか入の時）・主の写し＋組の人数／yon3／持ち点／返し／ウマ
 *   §5 4人＋3人＋4人3打ちの卓が1つのリーグに在っても途中経過は1つの表（lib/league-rank の leagueRank）・pt は手で足した値
 * 使い方: node tests/league-alt.test.mjs  /  node tests/league-alt.test.mjs --self-test（lib をわざと壊して赤になるか）
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { emptyState, applyOps } from '../lib/room-state.mjs';
import { rulesOk, defaultRules } from '../lib/rules.mjs';
import { comboOf } from '../lib/players-label.mjs';
import { leagueRank } from '../lib/league-rank.mjs';

const J = JSON.stringify;
const HERE = path.dirname(fileURLToPath(import.meta.url));
const LIB = path.join(HERE, '..', 'lib', 'league-alt.mjs');
const self = process.argv.includes('--self-test');

const main4 = rulesOk({ ...defaultRules(4), rate: 50 }).rules;
const main4y = rulesOk({ ...defaultRules(4), rate: 50, yon3: true }).rules;
const main3 = rulesOk({ ...defaultRules(3), rate: 50 }).rules;
const off = () => ({ on: false, start_pts: 0, return_pts: 0, uma: [] });
const row = (start, ret, uma) => ({ on: true, start_pts: start, return_pts: ret, uma });
const O = (x) => ({ 4: off(), 3: off(), '4y': off(), ...x });
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

async function run(L, quiet) {
  let p = 0, f = 0;
  const ok = (name, cond, why = '') => { if (cond) { p++; if (!quiet) console.log('  ✓ ' + name); } else { f++; if (!quiet) console.log('  ✗ ' + name + (why ? ' — ' + why : '')); } };

  if (!quiet) console.log('■ othersFrom（在る alt／alt2 を組で拾う・無い組は既定で切）');
  const a3 = rulesOk({ ...main4, players: 3, start_pts: 35000, return_pts: 40000, uma: [15, 0, -15] }).rules;
  const a4y = rulesOk({ ...main4, yon3: true, start_pts: 30000, return_pts: 30000, uma: [30, 10, -10, -30] }).rules;
  const of = L.othersFrom({ rules: main4, rules_alt: a3, rules_alt2: a4y });
  ok('3人＝rules_alt の値で入・4人3打ち＝rules_alt2 の値で入', of['3'].on === true && of['3'].start_pts === 35000 && of['3'].return_pts === 40000 && J(of['3'].uma) === J([15, 0, -15])
    && of['4y'].on === true && of['4y'].start_pts === 30000 && J(of['4y'].uma) === J([30, 10, -10, -30]), J(of));
  const d4 = defaultRules(4);
  ok('無い組（4人）は既定の値で切', of['4'].on === false && of['4'].start_pts === d4.start_pts && J(of['4'].uma) === J(d4.uma), J(of['4']));
  const of2 = L.othersFrom({ rules: main3, rules_alt: a4y, rules_alt2: null });
  ok('主3人で alt が4人3打ち → 4y が入・4 は切・既定3人の行も切', of2['4y'].on === true && of2['4'].on === false && of2['3'].on === false);
  ok('otherKinds：主を除いて 4,3,4y の並び', J(L.otherKinds('4')) === J(['3', '4y']) && J(L.otherKinds('3')) === J(['4', '4y']) && J(L.otherKinds('4y')) === J(['4', '3']));

  if (!quiet) console.log('■ 作る（lg＝null）');
  const c0 = L.buildAlts({ main: main4, others: O({ 3: { ...off(), start_pts: 35000, return_pts: 40000, uma: [15, 0, -15] } }), lg: null });
  ok('全部切 → rules_alt null・rules_alt2 の鍵なし（stop3）', J(c0) === J({ rules_alt: null }), J(c0));
  const c1 = L.buildAlts({ main: main4, others: O({ 3: row(35000, 40000, [15, 0, -15]), '4y': row(30000, 30000, [30, 10, -10, -30]) }), lg: null });
  ok('主4人＋3人入＋4人3打ち入 → alt＝3人・alt2＝4人3打ち', !c1.err && comboOf(c1.rules_alt) === '3' && comboOf(c1.rules_alt2) === '4y', J(c1));
  ok('alt は主の写し（rate 50）＋その組の持ち点・返し・ウマ', !c1.err && c1.rules_alt.rate === 50 && c1.rules_alt.start_pts === 35000 && c1.rules_alt.return_pts === 40000 && J(c1.rules_alt.uma) === J([15, 0, -15]));
  ok('alt2 は yon3 true・players 4・ウマ4つ', !c1.err && c1.rules_alt2.yon3 === true && c1.rules_alt2.players === 4 && J(c1.rules_alt2.uma) === J([30, 10, -10, -30]) && c1.rules_alt2.rate === 50);
  const c2 = L.buildAlts({ main: main4y, others: O({ 4: row(25000, 30000, [20, 10, -10, -20]) }), lg: null });
  ok('主4人3打ち＋4人入 → alt null・alt2＝4人（yon3 なし）', !c2.err && c2.rules_alt === null && comboOf(c2.rules_alt2) === '4' && !has(c2.rules_alt2, 'yon3'), J(c2));
  const c3 = L.buildAlts({ main: main4y, others: O({ 3: row(35000, 40000, [15, 0, -15]) }), lg: null });
  ok('主4人3打ち＋3人入 → alt は3人で yon3 を写さない・alt2 の鍵なし', !c3.err && comboOf(c3.rules_alt) === '3' && !has(c3.rules_alt, 'yon3') && !has(c3, 'rules_alt2'), J(c3));
  const c4 = L.buildAlts({ main: main3, others: O({ '4y': row(25000, 30000, [20, 10, -10, -20]) }), lg: null });
  ok('主3人＋4人3打ちだけ入 → 空いた欄 alt へ・alt2 の鍵なし', !c4.err && comboOf(c4.rules_alt) === '4y' && !has(c4, 'rules_alt2'), J(c4));
  const c5 = L.buildAlts({ main: main3, others: O({ 4: row(25000, 30000, [20, 10, -10, -20]), '4y': row(25000, 30000, [20, 10, -10, -20]) }), lg: null });
  ok('主3人＋両方入 → alt＝4人・alt2＝4人3打ち', !c5.err && comboOf(c5.rules_alt) === '4' && comboOf(c5.rules_alt2) === '4y', J(c5));
  const cb = L.buildAlts({ main: main4, others: O({ 3: row(35000, 40000, [15, 0, -10]) }), lg: null });
  ok('ウマの合計が0でない → err（rulesOk の鍵・clash でない）', typeof cb.err === 'string' && cb.err !== 'clash' && !has(cb, 'rules_alt'), J(cb));

  if (!quiet) console.log('■ 直す（lg あり）');
  const lg3 = { rules: main3, rules_alt: rulesOk({ ...main3, players: 4, yon3: true, uma: [20, 10, -10, -20] }).rules, rules_alt2: null };
  const e1 = L.buildAlts({ main: main3, others: O({ 4: row(25000, 30000, [20, 10, -10, -20]), '4y': row(25000, 30000, [20, 10, -10, -20]) }), lg: lg3 });
  ok('主3人・alt＝4人3打ちのリーグで4人も入 → 4人3打ちは alt のまま・新しい4人は alt2', !e1.err && comboOf(e1.rules_alt) === '4y' && comboOf(e1.rules_alt2) === '4', J(e1));
  const lg3b = { rules: main3, rules_alt: rulesOk({ ...main3, players: 4, uma: [20, 10, -10, -20] }).rules, rules_alt2: rulesOk({ ...main3, players: 4, yon3: true, uma: [20, 10, -10, -20] }).rules };
  const e2 = L.buildAlts({ main: main3, others: O({ '4y': row(25000, 30000, [20, 10, -10, -20]) }), lg: lg3b });
  ok('主3人・alt 4人＋alt2 4人3打ちで4人を切 → alt null・alt2 は 4人3打ちのまま（欄を動かさない）', !e2.err && e2.rules_alt === null && comboOf(e2.rules_alt2) === '4y', J(e2));
  const lg4 = { rules: main4, rules_alt: null, rules_alt2: a4y };
  const e3 = L.buildAlts({ main: main4, others: O(), lg: lg4 });
  ok('alt2 の在るリーグで切 → rules_alt null・rules_alt2 null の鍵を送る', J(e3) === J({ rules_alt: null, rules_alt2: null }), J(e3));
  const e4 = L.buildAlts({ main: main4, others: O(), lg: { rules: main4, rules_alt: null, rules_alt2: null } });
  ok('alt2 の無いリーグで切のまま → rules_alt2 の鍵なし・rules_alt は null で送る', J(e4) === J({ rules_alt: null }), J(e4));
  const main4b = rulesOk({ ...main4, rate: 200 }).rules;
  const e5 = L.buildAlts({ main: main4b, others: O({ '4y': row(30000, 30000, [30, 10, -10, -30]) }), lg: lg4 });
  ok('主を変えた → alt2 も新しい主の写し（rate 200）', !e5.err && e5.rules_alt2.rate === 200 && e5.rules_alt2.yon3 === true, J(e5));
  ok('CLASH_TEXT の字', L.CLASH_TEXT === 'ほかの打ち方と同じ打ち方は選べません。');

  if (!quiet) console.log('■ §5 4人＋3人＋4人3打ちの卓が1つのリーグ → 途中経過は1つの表');
  const R4 = rulesOk({ ...defaultRules(4), start_pts: 25000, return_pts: 25000, uma: [0, 0, 0, 0], rate: 100, tobi: false }).rules;
  const R3 = rulesOk({ ...defaultRules(3), start_pts: 35000, return_pts: 35000, uma: [0, 0, 0], rate: 100, tobi: false }).rules;
  const R4y = rulesOk({ ...R4, yon3: true }).rules;
  let st = emptyState(); st.rules = R4;
  const NAMES = { m1: '山田', m2: '鈴木', m3: '佐藤', m4: '高橋', m5: '伊藤', m6: '渡辺' };
  const sc = { league_id: '0b9d2f1e-5c4a-4e8b-9f3d-2a1c7e6b5d40', isL: true, rules: R4, rules_alt: R3, rules_alt2: R4y, days: [] };
  let r = applyOps(st, Object.entries(NAMES).map(([id, name]) => ({ op: 'member_add', member_id: id, name })));
  st = r.state;
  r = applyOps(st, [{ op: 'session_add', session_id: 's1', date: '2026-12-08', rate: 100, league_id: '0b9d2f1e-5c4a-4e8b-9f3d-2a1c7e6b5d40' },
    { op: 'table_add', table_id: 't1', session_id: 's1', label: '卓1' },
    { op: 'table_add', table_id: 't2', session_id: 's1', label: '卓2', alt: true },
    { op: 'table_add', table_id: 't3', session_id: 's1', label: '卓3', alt2: true }], { scope: sc });
  ok('1日に 4人・3人・4人3打ちの卓を作れる', r.ok && J(['t1', 't2', 't3'].map((id) => comboOf(r.state.tables.find((t) => t.table_id === id).rules))) === J(['4', '3', '4y']), J(r.res || null));
  if (r.ok) st = r.state;
  // t1 4人 h1 40000/30000/20000/10000 → 150/50/−50/−150・t2 3人 h2 50000/35000/20000 → 150/0/−150・t3 4人3打ち h3 35000/30000/20000/15000 → 100/50/−50/−100
  r = applyOps(st, [
    { op: 'hanchan_start', hanchan_id: 'h1', table_id: 't1', seats: ['m1', 'm2', 'm3', 'm4'], cells: [40000, 30000, 20000, 10000] },
    { op: 'hanchan_start', hanchan_id: 'h2', table_id: 't2', seats: ['m1', 'm5', 'm6'], cells: [50000, 35000, 20000] },
    { op: 'hanchan_start', hanchan_id: 'h3', table_id: 't3', seats: ['m2', 'm5', 'm3', 'm6'], cells: [35000, 30000, 20000, 15000] },
  ]);
  ok('3つの卓に半荘が入る', r.ok, J(r.res || null));
  if (r.ok) st = r.state;
  const k = leagueRank(st, { rank_by: 'pt', complete: true });
  const by = k.ok ? Object.fromEntries(k.rows.map((x) => [x.member_id, x])) : {};
  // m1 150+150＝300・m2 50+100＝150・m3 −50−50＝−100・m4 −150・m5 0+50＝50・m6 −150−100＝−250
  const want = { m1: 300, m2: 150, m3: -100, m4: -150, m5: 50, m6: -250 };
  ok('pt10 が3つの組を足した値（m1 300・m2 150・m3 −100・m4 −150・m5 50・m6 −250）', k.ok && Object.entries(want).every(([m, v]) => by[m] && by[m].pt10 === v), J(k.ok && k.rows.map((x) => [x.member_id, x.pt10])));
  ok('1つの表に6人・並び m1 m2 m5 m3 m4 m6・順位 1〜6・count 3', k.ok && J(k.rows.map((x) => x.member_id)) === J(['m1', 'm2', 'm5', 'm3', 'm4', 'm6']) && J(k.rows.map((x) => x.rank)) === J([1, 2, 3, 4, 5, 6]) && k.count === 3, J(k));
  const ar = leagueRank(st, { rank_by: 'avg_rank', complete: true });
  // 順位の和：m1 1+1・m2 2+1・m3 3+3・m4 4・m5 2+2・m6 3+4（3人卓の順位は1〜3・4人3打ちは1〜4のまま混ぜる＝定め §5 で受けた）
  ok('avg_rank の rankSum（m1 2・m2 3・m3 6・m4 4・m5 4・m6 7）・n（m4 1・他 2）・並び m1 m2 m5 m3 m6 m4（平均 1・1.5・2・3・3.5・4）', ar.ok && J(Object.fromEntries(ar.rows.map((x) => [x.member_id, [x.rankSum, x.n]]))) === J({ m1: [2, 2], m2: [3, 2], m5: [4, 2], m3: [6, 2], m6: [7, 2], m4: [4, 1] }), J(ar.ok && ar.rows.map((x) => [x.member_id, x.rankSum, x.n])));
  return { p, f };
}

const L0 = await import(pathToFileURL(LIB).href);
if (!self) {
  const { p, f } = await run(L0, false);
  console.log('\n' + p + ' passed, ' + f + ' failed');
  process.exit(f ? 1 : 0);
} else {
  const src = fs.readFileSync(LIB, 'utf8');
  const W = [
    ['主の yon3 を3人の alt に写す', "if (k === '4y') o.yon3 = true; else delete o.yon3;", "if (k === '4y') o.yon3 = true;"],
    ['作る時も alt2 の鍵をいつも送る', 'if (lg ? (lg.rules_alt2 != null || alt2) : alt2)', 'if (true)'],
    ['直す時に切った alt2 の鍵を送らない', 'if (lg ? (lg.rules_alt2 != null || alt2) : alt2)', 'if (alt2)'],
    ['主3人で在る組の欄を守らない', 'if (k === ka) alt = built[k]; else if (k === kb) alt2 = built[k]; else fresh.push(k);', 'fresh.push(k);'],
    ['主4人3打ちの alt2 を4人3打ちで探す', "alt2 = built[mainK === '4' ? '4y' : '4'] || null;", "alt2 = built['4y'] || null;"],
    ['切の行も作る', 'if (!a || !a.on) continue;', 'if (!a) continue;'],
    ['othersFrom で全部入にする', 'on: isObj(src)', 'on: true'],
    ['新しい組を alt2 から埋める', 'if (!alt) alt = built[k]; else if (!alt2) alt2 = built[k];', 'if (!alt2) alt2 = built[k]; else if (!alt) alt = built[k];'],
  ];
  let p = 0, f = 0;
  console.log('[league-alt --self-test] lib をわざと壊して赤になるか');
  if ((await run(L0, true)).f) { console.log('  ✗ 壊す前から赤'); process.exit(1); }
  for (const [n, from, to] of W) {
    if (!src.includes(from)) { f++; console.log('  ✗ ' + n + ' — 壊す所が lib に無い'); continue; }
    const tmp = path.join(path.dirname(LIB), '.league-alt.waza.' + p + f + '.mjs');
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
