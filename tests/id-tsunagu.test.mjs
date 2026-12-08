/* id-tsunagu.test.mjs — 人はアドレスで持つ（定め memory/mahjong_tataki_2026-11-20/id_tsunagu_sadame_v1.md v4.1 §5・§7 の lib の分＋画面の部品 lib/tsunagi.mjs）
 * node tests/id-tsunagu.test.mjs ／ --self-test（lib をわざと壊して赤になるかを見る）
 * 台（R4＝持ち点・返し 25000・ウマ0・pt10＝(点−25000)/100・各部屋 1 半荘 40000/30000/20000/10000）：
 *   r1：つかさ(me) X(u=aa…) ケン(u=b1…) ゲスト(u=c1…)
 *   r2：庚(me) エックス(u=aa…) ケン(u=b2…) P
 *   r3：森川(me) ゲスト（つながっていない＝ゲスト→後で u=c1…） Q R
 * 期待：
 *   自分の3つの字（つかさ／庚／森川）＝1行（鍵 'm '・名＝me_name）n3 pt +450
 *   X とエックス（同じ u）＝1行 n2（名＝一番新しく座った名＝エックス）・同じ字ケンの別人（b1・b2）＝2行
 *   ゲスト：つながる前＝r1 の分はアカウントの行・r3 の分はゲストの行／r3 でつながった後＝アカウントの1行 n2
 *   相手（自分の行の vs）も他のアカウントは部屋をまたいで1行（X＝n2）
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { emptyState, applyOps } from '../lib/room-state.mjs';
import { defaultRules } from '../lib/rules.mjs';

const J = JSON.stringify;
const HERE = path.dirname(fileURLToPath(import.meta.url));
const LIB = path.join(HERE, '..', 'lib', 'my-stats.mjs');
const TLIB = path.join(HERE, '..', 'lib', 'tsunagi.mjs');
const R4 = { ...defaultRules(4), start_pts: 25000, return_pts: 25000, uma: [0, 0, 0, 0], rate: 100, chip_pt10: 20, tobi: false };
const UA = 'aaaaaaaaaaaaaaaa', UB1 = 'b1b1b1b1b1b1b1b1', UB2 = 'b2b2b2b2b2b2b2b2', UC = 'c1c1c1c1c1c1c1c1';
function apply(st, ops) { const r = applyOps(st, ops); if (!r.ok) throw new Error('当たらない：' + J(r.res)); return r.state; }
function room(sess, date, people) { // people＝[[member_id, name, mark]]（mark＝'me'｜u｜null）
  let st = emptyState(); st.rules = R4;
  st = apply(st, [
    ...people.map(([id, name]) => ({ op: 'member_add', member_id: id, name })),
    { op: 'session_add', session_id: sess, date, rate: 100, place: '雀荘' },
    { op: 'table_add', table_id: sess + 't', session_id: sess, label: '卓1' },
    { op: 'hanchan_start', hanchan_id: sess + 'h', table_id: sess + 't', seats: people.map((p) => p[0]), cells: [40000, 30000, 20000, 10000] },
  ]);
  const { settles, ...rest } = st; void settles;
  const mk = new Map(people.map((p) => [p[0], p[2]]));
  rest.members = rest.members.map((m) => { const k = mk.get(m.member_id); return k === 'me' ? { ...m, me: true } : k ? { ...m, u: k } : m; }); // my_stats v2 の印（倉庫 mj_person_mark）
  return rest;
}
const row = (st, id, name) => ({ room_id: id, kind: 'shared', name, side: 'in', st });
const pages = (rows, meName) => [{ after: null, data: { ok: true, v: 2, rows, more: false, next_after: null, at: 'T0', me_name: meName } }];
function build(guestLinked) {
  const r1 = room('s1', '2026-11-20', [['a1', 'つかさ', 'me'], ['a2', 'X', UA], ['a3', 'ケン', UB1], ['a4', 'ゲスト', UC]]);
  const r2 = room('s2', '2026-11-25', [['b1', '庚', 'me'], ['b2', 'エックス', UA], ['b3', 'ケン', UB2], ['b4', 'P', null]]);
  const r3 = room('s3', '2026-11-22', [['c1', '森川', 'me'], ['c2', 'ゲスト', guestLinked ? UC : null], ['c3', 'Q', null], ['c4', 'R', null]]);
  return [row(r1, 'r1', '金曜会'), row(r2, 'r2', '土曜会'), row(r3, 'r3', '日曜会')];
}

async function run(L, T, quiet) {
  let p = 0, f = 0;
  const ok = (name, cond, why = '') => { if (cond) { p++; if (!quiet) console.log('  ✓ ' + name); } else { f++; if (!quiet) console.log('  ✗ ' + name + (why ? ' — ' + why : '')); } };
  const res = L.myNameStats(pages(build(false), 'つかさ'), { mode: 'pt' });
  const by = (r, k) => r.ok && r.names.find((x) => x.key === k);
  if (!quiet) console.log('■ §5 人の鍵（personKey）');
  ok('personKey：me→"m "・u→"a "+u・ゲスト→name_key・u の形が違えば name_key', L.personKey({ me: true, name_key: 'x' }) === 'm ' && L.personKey({ u: UA, name_key: 'x' }) === 'a ' + UA && L.personKey({ name_key: 'けん' }) === 'けん' && L.personKey({ u: 'ZZ', name_key: 'けん' }) === 'けん');
  if (!quiet) console.log('■ §7 lib：3つの字・同じ字の別人・ゲストが後でつながる');
  const me = by(res, 'm ');
  ok('自分の3つの字（つかさ／庚／森川）が3部屋で1行・n3・pt +450', me && me.n === 3 && me.groups[4].v === 450, J(me && { n: me.n, v: me.groups[4].v }));
  ok('自分の行の名＝me_name（display_name）', me && me.name === 'つかさ', J(me && me.name));
  ok('自分の3つの字の行（つかさ・庚・森川）は別に出ない', res.ok && !res.names.some((x) => ['つかさ', '庚', '森川'].includes(x.name) && x.key !== 'm '));
  const xa = by(res, 'a ' + UA);
  ok('同じアカウント（X とエックス）は部屋をまたいで1行・n2・名は一番新しく座った名', xa && xa.n === 2 && xa.name === 'エックス', J(xa && { n: xa.n, name: xa.name }));
  const k1 = by(res, 'a ' + UB1), k2 = by(res, 'a ' + UB2);
  ok('同じ字「ケン」の別人は別の行（b1・b2）', k1 && k2 && k1.n === 1 && k2.n === 1 && k1.name === 'ケン' && k2.name === 'ケン' && !res.names.some((x) => x.key === 'けん'), J(res.ok && res.names.map((x) => x.key)));
  const gA = by(res, 'a ' + UC), gG = by(res, 'げすと');
  ok('つながる前：r1 のゲストはアカウントの行 n1・r3 のゲストは字の行 n1', gA && gA.n === 1 && gG && gG.n === 1, J({ a: gA && gA.n, g: gG && gG.n }));
  const res2 = L.myNameStats(pages(build(true), 'つかさ'), { mode: 'pt' });
  const gA2 = by(res2, 'a ' + UC);
  ok('ゲストが r3 で後でつながった→その部屋の分がアカウントの行へ（n2・字の行は消える）', gA2 && gA2.n === 2 && !by(res2, 'げすと'), J({ a: gA2 && gA2.n, keys: res2.ok && res2.names.map((x) => x.key) }));
  const vsX = me && me.groups[4].vs.find((v) => v.name === 'X' || v.name === 'エックス');
  ok('自分の行の相手：他のアカウントは部屋をまたいで1行（X＝n2）・member_id を出さない', vsX && vsX.n === 2 && vsX.member_id === null, J(me && me.groups[4].vs.map((v) => [v.name, v.n])));
  const vsK = me && me.groups[4].vs.filter((v) => v.name === 'ケン');
  ok('自分の行の相手：同じ字ケンの別人は2行', vsK && vsK.length === 2 && vsK.every((v) => v.n === 1), J(vsK));
  const res3 = L.myNameStats(pages(build(false), null), { mode: 'pt' });
  ok('me_name が無い時の自分の行の名＝最後に座った名の字（落ちない）', by(res3, 'm ') && typeof by(res3, 'm ').name === 'string' && by(res3, 'm ').name !== 'm ', J(by(res3, 'm ') && by(res3, 'm ').name));

  if (!quiet) console.log('■ VSKEY 相手ごとも人の鍵で1行（定め vskey_sadame_v1.md v1.1 §3）');
  const vsOf = (n) => (n ? n.groups[4].vs : []);
  const vsM = vsOf(xa).filter((v) => v.key === 'm ');
  ok('X の相手の自分（つかさ r1・庚 r2）は1行 n2・名＝me_name・member_id を出さない', vsM.length === 1 && vsM[0].n === 2 && vsM[0].name === 'つかさ' && vsM[0].member_id === null, J(vsOf(xa).map((v) => [v.name, v.key, v.n])));
  const vsM3 = vsOf(by(res3, 'a ' + UA)).filter((v) => v.key === 'm ');
  ok('me_name が無い時の相手の自分の行＝1行・名は一番新しい日に座った字（庚 11-25）', vsM3.length === 1 && vsM3[0].n === 2 && vsM3[0].name === '庚', J(vsM3));
  const gq = (d, own) => room('g' + d.slice(-2), d, [['m' + d.slice(-2), own, 'me'], ['k' + d.slice(-2), 'こっちゃん', null], ['q' + d.slice(-2), 'Q' + d.slice(-2), null], ['x' + d.slice(-2), d === '2026-11-29' ? 'X新' : 'X古', UA]]);
  const resG = L.myNameStats(pages([row(gq('2026-11-28', 'つかさ'), 'g1', '月曜会'), row(gq('2026-11-21', '庚'), 'g2', '火曜会'), row(gq('2026-11-29', '森川'), 'g3', '水曜会')], 'つかさ'), { mode: 'pt' });
  const kG = vsOf(by(resG, 'm ')).filter((v) => v.key === 'こっちゃん');
  ok('ゲスト「こっちゃん」が3部屋で相手→1行 n3・myPt10＝和（150×3）・theirPt10＝和（50×3）', kG.length === 1 && kG[0].n === 3 && kG[0].myPt10 === 450 && kG[0].theirPt10 === 150, J(vsOf(by(resG, 'm ')).map((v) => [v.name, v.key, v.n, v.myPt10, v.theirPt10])));
  const xG = vsOf(by(resG, 'm ')).filter((v) => v.key === 'a ' + UA);
  ok('アカウントの相手の名＝一番新しい日の字（頁の並びが日付順でなくても X新 11-29）', xG.length === 1 && xG[0].n === 3 && xG[0].name === 'X新', J(xG));
  const kM = vsOf(by(resG, 'こっちゃん')).filter((v) => v.key === 'm ');
  ok('ゲストの行の相手の自分（字が3つ）＝1行 n3・名＝me_name', kM.length === 1 && kM[0].n === 3 && kM[0].name === 'つかさ', J(vsOf(by(resG, 'こっちゃん')).map((v) => [v.name, v.key, v.n])));
  const sd = (id, nm) => room(id, '2026-11-30', [['m' + id, 'つかさ', 'me'], ['x' + id, nm, UA], ['p' + id, 'P' + id, null], ['q' + id, 'Q' + id, null]]);
  const resD = L.myNameStats(pages([row(sd('d1', '前の字'), 'd1', '会1'), row(sd('d2', '後の字'), 'd2', '会2')], 'つかさ'), { mode: 'pt' });
  const xD = vsOf(by(resD, 'm ')).filter((v) => v.key === 'a ' + UA);
  ok('同じ日は後に来た方の字（後の字）', xD.length === 1 && xD[0].n === 2 && xD[0].name === '後の字', J(xD));
  const base = (by(res, 'm ') || res.names[0]).groups[4]; // 壊した時（me を鍵にしない）も落ちずに赤を数える
  const vrow = (key, name, lastDate, n) => ({ room_id: null, member_id: null, group_id: null, key, name, lastDate, n, rankSum: n, myPt10: 10 * n, theirPt10: -10 * n });
  const g4 = { ...JSON.parse(J(base)), vs: [vrow('a ' + UA, '新しい字', '2026-11-26', 2), vrow('a ' + UB1, 'ケン', '2026-11-20', 2)] };
  const g3 = { ...JSON.parse(J(base)), players: 3, rankCounts: [0, 0, 0], vs: [vrow('a ' + UA, '古い字', '2026-11-21', 3), vrow('a ' + UB2, 'ケン', '2026-11-22', 3)] };
  const mgv = L.mergeGroups({ 4: g4, 3: g3 }).vs.map((v) => v.name + ':' + v.key + ':' + v.n).sort();
  ok('mergeGroups：組をまたいで同じアカウント＝1行 n5・名＝新しい日の字／別のアカウント2人（ケン b1・b2）は2行のまま（null|null に潰れない）',
    J(mgv) === J(['ケン:a ' + UB1 + ':2', 'ケン:a ' + UB2 + ':3', '新しい字:a ' + UA + ':5']), J(mgv));
  // NEWNAME（T1208）：同じ日は卓の created_at の新しい方（頁の並び＝uuid 順に左右されない）。名の行（K.last）・相手の行（vsName）・mergeGroups
  const sdAt = (id, nm, at) => { const st = sd(id, nm); return { ...st, tables: st.tables.map((t) => ({ ...t, created_at: at })) }; };
  const AT_NEW = '2026-11-30T03:36:00.000Z', AT_OLD = '2026-11-30T03:30:00.000Z';
  const mkD = { d1: () => row(sdAt('d1', '新しい名', AT_NEW), 'd1', '会1'), d2: () => row(sdAt('d2', '古い名', AT_OLD), 'd2', '会2') };
  for (const [lbl, order] of [['頁の前が新しい', ['d1', 'd2']], ['頁の後が新しい', ['d2', 'd1']]]) {
    const rN = L.myNameStats(pages(order.map((k) => mkD[k]()), 'つかさ'), { mode: 'pt' });
    const xN = vsOf(by(rN, 'm ')).filter((v) => v.key === 'a ' + UA);
    ok('NEWNAME 同じ日は卓の作った時刻の新しい方（' + lbl + '）：相手の行の名', xN.length === 1 && xN[0].n === 2 && xN[0].name === '新しい名', J(xN));
    const nN = by(rN, 'a ' + UA);
    ok('NEWNAME 同じ日は卓の作った時刻の新しい方（' + lbl + '）：名の行の名', nN && nN.n === 2 && nN.name === '新しい名', J(nN && nN.name));
  }
  const vAt = (name, at) => ({ ...vrow('a ' + UA, name, '2026-11-30', 1), lastAt: at });
  const mgAt = (a, b) => L.mergeGroups({ 4: { ...JSON.parse(J(base)), vs: [a] }, 3: { ...JSON.parse(J(base)), players: 3, rankCounts: [0, 0, 0], vs: [b] } }).vs.filter((v) => v.key === 'a ' + UA);
  const mA = mgAt(vAt('新しい名', AT_NEW), vAt('古い名', AT_OLD)), mB = mgAt(vAt('古い名', AT_OLD), vAt('新しい名', AT_NEW));
  ok('NEWNAME mergeGroups も同じ日は作った時刻の新しい方（どちらの組が先でも）', [mA, mB].every((v) => v.length === 1 && v[0].n === 2 && v[0].name === '新しい名'), J([mA, mB]));

  if (!quiet) console.log('■ 画面の部品（lib/tsunagi.mjs）');
  ok('nameOk：前後の空白を落とす・1〜20字・空白だけは×・21字は×', T.nameOk('　つかさ ').ok && T.nameOk('　つかさ ').name === 'つかさ' && !T.nameOk('   ').ok && !T.nameOk('あ'.repeat(21)).ok && T.nameOk('あ'.repeat(20)).ok && !T.nameOk(null).ok);
  const tok = 'A'.repeat(42) + '_';
  ok('inviteFromHash：#i=<43字> だけ・42字・44字・ほかの字は null', T.inviteFromHash('#i=' + tok) === tok && T.inviteFromHash('#i=' + tok.slice(1)) === null && T.inviteFromHash('#i=' + tok + 'A') === null && T.inviteFromHash('#x=' + tok) === null && T.inviteFromHash('#i=' + 'A'.repeat(42) + '+') === null);
  ok('inviteUrl：/r/#i=<token>（部屋の token を入れない）・token が違えば null', T.inviteUrl('https://x.example/', tok) === 'https://x.example/r/#i=' + tok && T.inviteUrl('https://x.example', 'abc') === null);
  ok('linkView：linked→1行・ask→名の一覧・taken→一覧＋taken・none と ok:false→null',
    J(T.linkView({ ok: true, r: 'linked', member_id: 'm1', name: 'A' })) === J({ kind: 'line', name: 'A', member_id: 'm1' })
    && J(T.linkView({ ok: true, r: 'ask', names: [{ member_id: 'm2', name: 'B', x: 1 }] })) === J({ kind: 'ask', names: [{ member_id: 'm2', name: 'B' }], taken: false, stamp: null })
    && T.linkView({ ok: true, r: 'taken', names: [{ member_id: 'm2', name: 'B' }] }).taken === true
    && T.linkView({ ok: true, r: 'none' }) === null && T.linkView({ ok: false, err: 'not_member' }) === null && T.linkView({ ok: true, r: 'ask', names: [] }) === null);
  const st32 = '0123456789abcdef'.repeat(2);
  ok('JIDOU-NASHI linkView：stamp は32字の16進だけ通す（大文字・31字・33字・数・無しは null）',
    T.linkView({ ok: true, r: 'ask', names: [{ member_id: 'm2', name: 'B' }], stamp: st32 }).stamp === st32
    && T.linkView({ ok: true, r: 'taken', names: [{ member_id: 'm2', name: 'B' }], stamp: st32 }).stamp === st32
    && [st32.toUpperCase(), st32.slice(1), st32 + '0', 5, undefined, null, ''].every((x) => T.linkView({ ok: true, r: 'ask', names: [{ member_id: 'm2', name: 'B' }], stamp: x }).stamp === null));
  ok('pastLine：n 部屋と名・空は null', T.pastLine([{ room_id: 'r1', member_id: 'm', name: 'つかさ' }, { room_id: 'r2', member_id: 'n', name: 'つかさ' }]) === '過去の 2 部屋の「つかさ」をあなたにつなぎました' && T.pastLine([]) === null && T.pastLine(null) === null);
  ok('rosterActs：管だけ・つながっていない active に招待・つながっている名に外す・消した名は何も無い',
    J(T.rosterActs({ active: true }, true)) === J({ invite: true, unlink: false }) && J(T.rosterActs({ active: true, taken: true }, true)) === J({ invite: false, unlink: true })
    && J(T.rosterActs({ active: true, me: true }, true)) === J({ invite: false, unlink: true }) && J(T.rosterActs({ active: true }, false)) === J({ invite: false, unlink: false })
    && J(T.rosterActs({ active: false }, true)) === J({ invite: false, unlink: false }));
  return { p, f };
}

const self = process.argv.includes('--self-test');
if (!self) {
  const L = await import(pathToFileURL(LIB).href), T = await import(pathToFileURL(TLIB).href);
  const { p, f } = await run(L, T, false);
  console.log(`\n${p} passed, ${f} failed`);
  process.exit(f ? 1 : 0);
} else {
  const breaks = [
    [LIB, 'me を鍵にしない', "  if (m.me === true) return ME_KEY;\n", ''],
    [LIB, 'u を鍵にしない', "  if (typeof m.u === 'string' && /^[0-9a-f]{16}$/.test(m.u)) return ACC_KEY + m.u;\n", ''],
    [LIB, 'u の形を見ない', "/^[0-9a-f]{16}$/.test(m.u)", 'm.u.length > 0'],
    [LIB, '自分の行の名に me_name を使わない', '(key === ME_KEY && meName) || ', ''],
    [LIB, '相手のアカウントを部屋ごとに分ける', "if (!pk) return null; // VSKEY", "if (!pk || pk.startsWith(ACC_KEY)) return null; //"],
    [LIB, 'VSKEY 相手のゲスト・自分を部屋ごとに分ける', "if (!pk) return null; // VSKEY", "if (!pk || !pk.startsWith(ACC_KEY)) return null; //"],
    [LIB, 'VSKEY 相手の自分の名に me_name を使わない', "name: (pk === ME_KEY && meName) || m.name", "name: m.name"],
    [LIB, 'VSKEY mergeGroups の人の鍵（k|）を外す', " : x.key ? 'k|' + x.key : ", ' : '],
    [LIB, 'VSKEY 名の差し替えで同じ日を後に来た方にしない', "(date === lastDate && at >= (lastAt ?? ''))", "(date === lastDate && at > (lastAt ?? ''))"],
    [LIB, 'VSKEY mergeGroups で名を差し替えない', " vsName(y, x.name, x.lastDate ?? '', x.lastAt ?? '');", ''],
    [LIB, 'NEWNAME 同じ日に作った時刻を見ない', "(date === lastDate && at >= (lastAt ?? ''))", '(date === lastDate)'],
    [LIB, 'NEWNAME 相手の行に卓の時刻を渡さない', "vsName(x, nm, String(s.date ?? ''), tAt(t));", "vsName(x, nm, String(s.date ?? ''));"],
    [LIB, 'NEWNAME 名の行に卓の時刻を渡さない', "newer(String(s.date ?? ''), tAt(t), K.last.date, K.last.at)", "newer(String(s.date ?? ''), '', K.last.date, K.last.at)"],
    [LIB, 'NEWNAME mergeGroups で時刻を渡さない', " vsName(y, x.name, x.lastDate ?? '', x.lastAt ?? '');", " vsName(y, x.name, x.lastDate ?? '');"],
    [LIB, 'NEWNAME 卓の時刻を読まない', "typeof t.created_at === 'string' ? t.created_at : ''", "false ? t.created_at : ''"],
    [LIB, '卓の鍵を name_key のまま', "const m = x.ix.m.get(p.member_id); const k = personKey(m);", "const m = x.ix.m.get(p.member_id); const k = (m || {}).name_key;"],
    [TLIB, '名前の字数を見ない', 'n < 1 || n > 20 ||', 'n < 1 ||'],
    [TLIB, '招待の字の長さを見ない', "/^#i=([A-Za-z0-9_-]{43})$/", "/^#i=([A-Za-z0-9_+-]+)$/"],
    [TLIB, '招待を管でない人にも出す', 'if (!kan || !m || m.active === false)', 'if (!m || m.active === false)'],
    [TLIB, 'taken を ask と分けない', "taken: res.r === 'taken'", 'taken: false'],
    [TLIB, '過去の数を名の数で数える', "'過去の ' + xs.length", "'過去の ' + new Set(xs.map((x) => x.name)).size"],
  ];
  let red = 0;
  for (const [file, name, a, b] of breaks) {
    const src = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n'); // CI は LF・手元は CRLF＝改行を揃えてから壊す
    if (!src.includes(a)) { console.log('✗ 壊す所が無い: ' + name); continue; }
    const tmp = path.join(path.dirname(file), `.${path.basename(file, '.mjs')}.self.${process.pid}.mjs`);
    fs.writeFileSync(tmp, src.replace(a, b));
    try {
      const L = file === LIB ? await import(pathToFileURL(tmp).href + '?' + name) : await import(pathToFileURL(LIB).href);
      const T = file === TLIB ? await import(pathToFileURL(tmp).href + '?' + name) : await import(pathToFileURL(TLIB).href);
      const { f } = await run(L, T, true);
      if (f > 0) { red++; console.log('✓ 壊すと赤: ' + name + '（' + f + '）'); } else console.log('✗ 壊しても緑: ' + name);
    } finally { fs.unlinkSync(tmp); }
  }
  console.log(`自己確認: ${red}/${breaks.length}`);
  process.exit(red === breaks.length ? 0 : 1);
}
