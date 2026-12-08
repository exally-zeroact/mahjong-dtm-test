/* meibo-merge.test.mjs — 戦績の名前まとめ（MEIBO-merge・定め memory/mahjong_tataki_2026-11-20/meibo_merge_sadame_v1.md v2.2 §3・§5）の lib の分を期待値で
 * node tests/meibo-merge.test.mjs ／ --self-test（lib をわざと壊して赤になるかを見る）
 * 期待（R4＝持ち点・返し 25000・ウマ0・pt10＝(点−25000)/100・チップ 1枚 20）：
 *   r1 金曜会 11-20：つかさ t1・A a1・B b1・C c1 → h1 40000/30000/20000/10000＝つかさ +150・A +50・B −50・C −150
 *   r2 土曜会 11-25：森川 y2・A a2・B b2・D d2 → h2 30000/40000/20000/10000＝森川 +50・A +150・B −50・D −150
 *   r3 日曜会 11-28（まとめた後に出た卓）：つかさ t3・森川 y3・E e3・F f3 → h3 40000/30000/20000/10000＝つかさ +150・森川 +50・チップ t3 +1 y3 −1
 *   組 G1「司」＝つかさ＋森川／G2「エー」＝A（1名の組＝名前を変えただけ）／G4「ビー」＝B
 *   → 司＝r1＋r2＝n2・pt +200・順位の和 1+2＝3／r3 は同じ組の異なる key が2つ＝組を使わず つかさ n1 +150・森川 n1 +50（チップもそれぞれ）
 *   → 司の相手＝エー（r1 の a1 と r2 の a2 が1行・n2・相手の pt 50+150）・ビー（n2）・C・D（元の名前のまま）
 *   r4 月曜会 11-29：同じ key「つかさ」の2人（t4a・t4b）・G・H → h4 40000/30000/20000/10000＝同じ key の2人は今まで通り両方数え、組も使う（司 +150+50）
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { emptyState, applyOps, OPS_MAX } from '../lib/room-state.mjs';
import { defaultRules } from '../lib/rules.mjs';
import { nameKey } from '../lib/name-key.mjs';

const J = JSON.stringify;
const HERE = path.dirname(fileURLToPath(import.meta.url));
const LIB = path.join(HERE, '..', 'lib', 'my-stats.mjs');
const LIBG = path.join(HERE, '..', 'lib', 'name-group.mjs');
const R4 = { ...defaultRules(4), start_pts: 25000, return_pts: 25000, uma: [0, 0, 0, 0], rate: 100, chip_pt10: 20, tobi: false };
function apply(st, ops) { if (ops.length > OPS_MAX) { for (let i = 0; i < ops.length; i += OPS_MAX) st = apply(st, ops.slice(i, i + OPS_MAX)); return st; } const r = applyOps(st, ops); if (!r.ok) throw new Error('当たらない：' + J(r.res) + ' ' + J(ops[r.res.i] || null)); return r.state; }
const hs = (id, t, seats, cells) => ({ op: 'hanchan_start', hanchan_id: id, table_id: t, seats, cells });
const chip = (t, m, add) => ({ op: 'extra_add', table_id: t, member_id: m, kind: 'chip', add });
const strip = (st) => { const { settles, ...rest } = st; void settles; return rest; };
const C4 = [40000, 30000, 20000, 10000];
function room(names, sess, date) {
  let st = emptyState(); st.rules = R4;
  return apply(st, [
    ...Object.entries(names).map(([id, name]) => ({ op: 'member_add', member_id: id, name })),
    { op: 'session_add', session_id: sess, date, rate: 100, place: '雀荘' },
    { op: 'table_add', table_id: sess + 't', session_id: sess, label: '卓1' },
  ]);
}
function build() {
  let r1 = room({ t1: 'つかさ', a1: 'A', b1: 'B', c1: 'C' }, 's1', '2026-11-20');
  r1 = apply(r1, [hs('h1', 's1t', ['t1', 'a1', 'b1', 'c1'], C4)]);
  let r2 = room({ y2: '森川', a2: 'A', b2: 'B', d2: 'D' }, 's2', '2026-11-25');
  r2 = apply(r2, [hs('h2', 's2t', ['a2', 'y2', 'b2', 'd2'], C4)]);
  let r3 = room({ t3: 'つかさ', y3: '森川', e3: 'E', f3: 'F' }, 's3', '2026-11-28');
  r3 = apply(r3, [hs('h3', 's3t', ['t3', 'y3', 'e3', 'f3'], C4), chip('s3t', 't3', 1), chip('s3t', 'y3', -1)]);
  let r4 = room({ u4: 'つかさ', w4: '佐々木', g4: 'G', k4: 'H' }, 's4', '2026-11-29');
  r4 = apply(r4, [hs('h4', 's4t', ['u4', 'w4', 'g4', 'k4'], C4)]);
  r4 = apply(r4, [{ op: 'member_active', member_id: 'u4', active: false }]);
  { const a = r4.members.find((m) => m.member_id === 'u4'), b = r4.members.find((m) => m.member_id === 'w4'); b.name = a.name; b.name_key = a.name_key; } // 同じ key の2人（3x の前の古いデータ＝写しを直に書く）
  return { r1: strip(r1), r2: strip(r2), r3: strip(r3), r4: strip(r4) };
}
const row = (st, id, name) => ({ room_id: id, kind: 'shared', name, side: 'in', st });
const v2p = (rows) => [{ after: null, data: { ok: true, v: 2, rows, more: false, next_after: null, at: 'T0' } }];
const KT = nameKey('つかさ'), KY = nameKey('森川'), KA = nameKey('A'), KB = nameKey('B'), KD = nameKey('D');
const G1 = { group_id: 'G1', shown_name: '司', keys: [KT, KY] };
const G2 = { group_id: 'G2', shown_name: 'エー', keys: [KA] };
const G4 = { group_id: 'G4', shown_name: 'ビー', keys: [KB] };

async function run(L, LG, quiet) {
  let p = 0, f = 0;
  const ok = (name, cond, why = '') => { if (cond) { p++; if (!quiet) console.log('  ✓ ' + name); } else { f++; if (!quiet) console.log('  ✗ ' + name + (why ? ' — ' + why : '')); } };
  const { r1, r2, r3, r4 } = build();
  const P = v2p([row(r1, 'r1', '金曜会'), row(r2, 'r2', '土曜会'), row(r3, 'r3', '日曜会')]);
  const by = (res, k) => res.ok && res.names.find((x) => x.key === k);
  const sum0 = (res) => res.ok && res.names.reduce((a, x) => a + x.groups[4].v, 0) === 0;

  if (!quiet) console.log('■ 組なし（分けた後＝元に戻る）');
  const r0 = L.myNameStats(P, { mode: 'pt' });
  const r0e = L.myNameStats(P, { mode: 'pt', groups: [] });
  ok('分ける＝組なし：つかさ n2 +300・森川 n2 +100（元の名前ごと）', by(r0, KT)?.n === 2 && by(r0, KT).groups[4].v === 300 && by(r0, KY)?.n === 2 && by(r0, KY).groups[4].v === 100,
    J(r0.ok && r0.names.map((x) => x.name + x.n + ':' + x.groups[4].v)));
  ok('組 [] と組なしは同じ答え・行は group_id null・keys [key]', J(r0) === J(r0e) && by(r0, KT).group_id === null && J(by(r0, KT).keys) === J([KT]));

  if (!quiet) console.log('■ まとめる（司＝つかさ＋森川）・後から出た同じ卓の2人は別に数える');
  const r1s = L.myNameStats(P, { mode: 'pt', groups: [G1, G2, G4] });
  const S = by(r1s, L.GROUP_KEY + 'G1'), T = by(r1s, KT), Y = by(r1s, KY);
  ok('司＝r1＋r2＝n2・pt +200・順位の和 3・名は shown_name・keys は組の keys', S && S.n === 2 && S.groups[4].v === 200 && S.groups[4].rankSum === 3 && S.name === '司' && S.group_id === 'G1' && J(S.keys) === J([KT, KY]),
    J(S && { n: S.n, v: S.groups[4].v, rs: S.groups[4].rankSum, name: S.name }));
  ok('同じ卓に異なる key が2つ（r3）＝組を使わず元の名前の行：つかさ n1 +150・森川 n1 +50', T && T.n === 1 && T.groups[4].v === 150 && T.name === 'つかさ' && Y && Y.n === 1 && Y.groups[4].v === 50 && Y.name === '森川',
    J([T && { n: T.n, v: T.groups[4].v }, Y && { n: Y.n, v: Y.groups[4].v }]));
  ok('まとめても pt の合計は0・半荘の席の数は 3×4＝12', sum0(r1s) && r1s.names.reduce((a, x) => a + x.n, 0) === 12, J(r1s.ok && r1s.names.map((x) => x.name + x.n)));
  ok('1名の組（エー）＝名前を変えただけ：A は r1＋r2 で n2 +200 が1行', by(r1s, L.GROUP_KEY + 'G2')?.n === 2 && by(r1s, L.GROUP_KEY + 'G2').groups[4].v === 200 && !by(r1s, KA));
  const vsS = S ? S.groups[4].vs.map((x) => x.name + ':' + x.n + ':' + x.theirPt10).sort() : [];
  ok('相手（vs）も組の写し：司の相手＝エー（a1・a2 が1行 n2 相手 50+150）・ビー（n2）・C・D', J(vsS) === J(['C:1:-150', 'D:1:-150', 'エー:2:200', 'ビー:2:-100']), J(vsS));
  const vsT = T ? T.groups[4].vs.map((x) => x.name + ':' + (x.group_id || x.key)).sort() : [];
  ok('組を使わない卓（r3）の相手は元の名前の鍵のまま（つかさの相手に森川＝KY・VSKEY：相手も人の鍵）', J(vsT) === J(['E:' + nameKey('E'), 'F:' + nameKey('F'), '森川:' + KY]), J(vsT));
  const vsA = by(r1s, L.GROUP_KEY + 'G2')?.groups[4].vs.map((x) => x.name + ':' + x.n).sort();
  ok('エーの相手の司は1行（r1 の t1・r2 の y2）', J(vsA) === J(['C:1', 'D:1', 'ビー:2', '司:2']), J(vsA));
  const rx = L.myNameStats(P, { mode: 'extras', groups: [G1] });
  ok('枚（チップ）も卓の単位：つかさ +1・森川 −1（r3）・司 0', by(rx, KT)?.groups[4].extras.chip === 1 && by(rx, KY)?.groups[4].extras.chip === -1 && by(rx, L.GROUP_KEY + 'G1')?.groups[4].extras.chip === 0,
    J(rx.ok && rx.names.map((x) => x.name + ':' + x.groups[4].extras.chip)));
  const mg = L.mergeGroups({ 4: S.groups[4], '4y': JSON.parse(J(S.groups[4])) });
  const mgv = mg.vs.map((x) => x.name + ':' + x.n).sort();
  ok('組を足す（全体＝mergeGroups）でも相手は組ごとに1行（エー・ビーが混ざらない）', J(mgv) === J(['C:2', 'D:2', 'エー:4', 'ビー:4']), J(mgv));
  const rl = L.myNameStats(P, { mode: 'pt', groups: [G1], filter: { from: '2026-11-21' } });
  ok('絞り（11-21 から）：司＝r2 の森川だけ n1 +50・つかさ n1（r3）', by(rl, L.GROUP_KEY + 'G1')?.n === 1 && by(rl, L.GROUP_KEY + 'G1').groups[4].v === 50 && by(rl, KT)?.n === 1);

  if (!quiet) console.log('■ 名前を変える（1名の組）・同じ key の2人');
  const rn = L.myNameStats(P, { mode: 'pt', groups: [{ group_id: 'G3', shown_name: 'ツカサ改', keys: [KT] }] });
  ok('名前を変える：つかさ→ツカサ改・n2 +300（h1・h3）・元の名前の行は無い', by(rn, L.GROUP_KEY + 'G3')?.name === 'ツカサ改' && by(rn, L.GROUP_KEY + 'G3').n === 2 && by(rn, L.GROUP_KEY + 'G3').groups[4].v === 300 && !by(rn, KT));
  const P4 = v2p([row(r1, 'r1', '金曜会'), row(r2, 'r2', '土曜会'), row(r4, 'r4', '月曜会')]);
  const r4s = L.myNameStats(P4, { mode: 'pt', groups: [G1] });
  const S4 = by(r4s, L.GROUP_KEY + 'G1');
  ok('同じ key の2人（r4）＝今まで通り両方数え、組も使う：司 n4・+400・順位の和 3+1+2＝6', S4 && S4.n === 4 && S4.groups[4].v === 400 && S4.groups[4].rankSum === 6 && !by(r4s, KT),
    J(S4 && { n: S4.n, v: S4.groups[4].v, rs: S4.groups[4].rankSum }));

  if (!quiet) console.log('■ 組の形');
  ok('同じ key が2つの組＝groups', L.myNameStats(P, { mode: 'pt', groups: [G1, { group_id: 'G9', shown_name: 'x', keys: [KT] }] }).err === 'groups');
  ok('同じ group_id が2つ・keys が空・配列でない＝groups', L.myNameStats(P, { mode: 'pt', groups: [G2, { ...G4, group_id: 'G2' }] }).err === 'groups'
    && L.myNameStats(P, { mode: 'pt', groups: [{ ...G1, keys: [] }] }).err === 'groups' && L.myNameStats(P, { mode: 'pt', groups: {} }).err === 'groups');

  if (!quiet) console.log('■ まとめる前の止め（mergeBlocks・絞らない全部の頁）');
  const b1 = L.mergeBlocks(P, [[KT], [KY]]);
  ok('つかさ＋森川：r3 の卓（11-28 日曜会 卓1）で止める', b1.ok && J(b1.blocks.map((x) => x.date + ' ' + x.room + ' ' + x.label)) === J(['2026-11-28 日曜会 卓1']), J(b1));
  const b2 = L.mergeBlocks(P, [[KT, KY], [KD]]);
  ok('今の組（つかさ・森川）＋D：r2 の卓（森川と D）で止める・組の中どうしの r3 は止めない', b2.ok && J(b2.blocks.map((x) => x.room)) === J(['土曜会']), J(b2));
  const b3 = L.mergeBlocks(P, [[KT], [nameKey('E')]]);
  const b4 = L.mergeBlocks(P, [[KD], [nameKey('E')]]);
  ok('同じ卓に座らない2つは止めない（D と E）・座った2つは止める（つかさと E）', b4.ok && b4.blocks.length === 0 && b3.ok && b3.blocks.length === 1, J([b3, b4]));
  ok('1つだけ・空・同じ key が2つの行＝parts', L.mergeBlocks(P, [[KT]]).err === 'parts' && L.mergeBlocks(P, [[KT], []]).err === 'parts' && L.mergeBlocks(P, [[KT], [KT, KY]]).err === 'parts');

  if (!quiet) console.log('■ 画面の下ごしらえ（name-group）');
  ok('出す名前＝前後の空白（全角も）を落として 1〜20字', LG.shownName('　つかさ ') === 'つかさ' && LG.shownName(' 　') === null && LG.shownName('あ'.repeat(20)) === 'あ'.repeat(20) && LG.shownName('あ'.repeat(21)) === null && LG.shownName(3) === null);
  ok('key の形＝そろえた字だけ（ヤノ✗・やの✓）', LG.keyOk('やの') && !LG.keyOk('ヤノ') && !LG.keyOk('') && !LG.keyOk('a b'));
  // KEYOK（12-07 本番）：アカウントの行（ACC_KEY＋16桁）・自分の行（ME_KEY）をまとめた組を読みで弾き、戦績の頁ごと「全部読めていません」になっていた
  ok('key の形＝自分の鍵 m・アカウントの鍵 a＋16桁も通す（桁違い・大文字・前後の字は✗）', LG.keyOk('m ') && LG.keyOk('a 0123456789abcdec')
    && !LG.keyOk('a 0123456789abcde') && !LG.keyOk('a 0123456789ABCDEF') && !LG.keyOk('a 0123456789abcdecd') && !LG.keyOk(' a 0123456789abcdec') && !LG.keyOk('m  ') && LG.keyOk('m'));
  ok('読みの形：アカウントの鍵と名前の鍵の組（本番 12-07 の形）を読める', J(LG.namesRes({ ok: true, rev: 1, groups: [{ keys: ['a 0123456789abcdec', 'たかお'], group_id: '00000000-0000-4000-8000-0000000000a1', shown_name: 'たかお' }] })?.groups.map((g) => g.keys)) === J([['a 0123456789abcdec', 'たかお']])
    && LG.namesRes({ ok: true, rev: 1, groups: [{ keys: ['m ', 'つかさ'], group_id: 'g1', shown_name: 'つかさ' }] }) !== null);
  const nr = LG.namesRes({ ok: true, rev: 3, groups: [G1] });
  ok('読みの形：rev と組を返す・形が違えば null', nr && nr.rev === 3 && J(nr.groups) === J([G1]) && LG.namesRes({ ok: true, rev: -1, groups: [] }) === null
    && LG.namesRes({ ok: false, err: 'busy' }) === null && J(nr.droppedKeys) === J([]));
  // ONEBAD（onebad_sadame v2 §1）：形の悪い組・先の組とぶつかる組はその組だけ外す（頁ごと null にしない）
  ok('読みの形：形の悪い組（ヤノ）は外して残りを返す・ぶつかる組は先を残す', J(LG.namesRes({ ok: true, rev: 1, groups: [{ ...G1, keys: ['ヤノ'] }, G2] })) === J({ rev: 1, groups: [G2], droppedKeys: ['ヤノ'] })
    && J(LG.namesRes({ ok: true, rev: 1, groups: [G1, { ...G2, keys: [KT] }] })) === J({ rev: 1, groups: [G1], droppedKeys: [KT] }));
  ok('押した結果と同じ（2度押し・送り直し）＝true／違う＝false',
    LG.sameAsPressed([G1], { op: 'merge', keys: [KT, KY], shown_name: ' 司' }) && !LG.sameAsPressed([G1], { op: 'merge', keys: [KT, KD], shown_name: '司' })
    && LG.sameAsPressed([G1], { op: 'rename', group_id: 'G1', shown_name: '司' }) && LG.sameAsPressed([G1], { op: 'rename', key: KY, shown_name: '司' })
    && !LG.sameAsPressed([G1], { op: 'rename', key: KD, shown_name: '司' }) && LG.sameAsPressed([G2], { op: 'split', group_id: 'G1' }) && !LG.sameAsPressed([G1], { op: 'split', group_id: 'G1' }));
  return { p, f };
}

const self = process.argv.includes('--self-test');
if (!self) {
  const L = await import(pathToFileURL(LIB).href);
  const LG = await import(pathToFileURL(LIBG).href);
  const { p, f } = await run(L, LG, false);
  console.log(`\n${p} passed, ${f} failed`);
  process.exit(f ? 1 : 0);
} else {
  const srcS = fs.readFileSync(LIB, 'utf8').replace(/\r\n/g, '\n');
  const srcG = fs.readFileSync(LIBG, 'utf8').replace(/\r\n/g, '\n');
  const breaks = [
    ['S', '卓の2つの key でも組を使う', 'return g && cnt.get(g) === 1 ? g : null;', 'return g || null;'],
    ['S', '相手に組の写しを通さない', 'countTable(K, me, { ...x, mode, seqRef, vsMap });', 'countTable(K, me, { ...x, mode, seqRef });'],
    ['S', '組を足す時に相手の組を分けない', "const k = x.group_id ? 'g|' + x.group_id : x.key ? 'k|' + x.key : x.room_id + '|' + x.member_id;", "const k = x.key ? 'k|' + x.key : x.room_id + '|' + x.member_id;"],
    ['S', '組の名に shown_name を使わない', 'name: K.grp ? K.grp.shown_name : (key === ME_KEY && meName) || (K.last.name ?? key)', 'name: (key === ME_KEY && meName) || (K.last.name ?? key)'],   // ID-TSUNAGU §5：自分の行の名を足した後の字
    ['S', '同じ key が2つの組を通す', 'for (const k of g.keys) { if (ix.has(k)) return null; ix.set(k, g); }', 'for (const k of g.keys) ix.set(k, g);'],
    ['S', '止めで2つの行を見ない（3つ以上だけ）', 'if (hit.size >= 2) blocks.push', 'if (hit.size >= 3) blocks.push'],
    ['S', '止めで今の組の中どうしも止める', 'if (partOf.has(k)) hit.add(partOf.get(k));', 'if (partOf.has(k)) hit.add(k);'],
    ['G', '分けたかを逆に見る', "if (op.op === 'split') return !groups.some(", "if (op.op === 'split') return groups.some("],
    ['G', '名前の字数を見ない', 'return n >= 1 && n <= NAME_MAX ? t : null;', 'return n >= 1 ? t : null;'],
  ];
  let red = 0;
  for (const [i, [which, name, a, b]] of breaks.entries()) {
    const src = which === 'S' ? srcS : srcG;
    if (!src.includes(a)) { console.log('✗ 壊す所が無い: ' + name); continue; }
    const tmpS = path.join(HERE, '..', 'lib', `.my-stats.mm.${process.pid}.${i}.mjs`);
    const tmpG = path.join(HERE, '..', 'lib', `.name-group.mm.${process.pid}.${i}.mjs`);
    fs.writeFileSync(tmpS, which === 'S' ? srcS.replace(a, b) : srcS);
    fs.writeFileSync(tmpG, (which === 'G' ? srcG.replace(a, b) : srcG).replace("from './my-stats.mjs'", `from './.my-stats.mm.${process.pid}.${i}.mjs'`));
    try {
      const L = await import(pathToFileURL(tmpS).href + '?' + name);
      const LG = await import(pathToFileURL(tmpG).href + '?' + name);
      const { f } = await run(L, LG, true);
      if (f > 0) { red++; console.log('✓ 壊すと赤: ' + name + '（' + f + '）'); } else console.log('✗ 壊しても緑: ' + name);
    } finally { fs.unlinkSync(tmpS); fs.unlinkSync(tmpG); }
  }
  console.log(`自己確認: ${red}/${breaks.length}`);
  process.exit(red === breaks.length ? 0 : 1);
}
