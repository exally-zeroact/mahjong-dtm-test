/* my-name-stats.test.mjs — 戦績 名前ごと（定め memory/mahjong_tataki_2026-11-20/jidou_link_sadame_v7.md v7.1 §2・試験 1〜13 の lib の分）
 * node tests/my-name-stats.test.mjs ／ --self-test（lib をわざと壊して赤になるかを見る）
 * 期待（R4＝持ち点・返し 25000・ウマ0・pt10＝(点−25000)/100）：
 *   部屋 r1 金曜会：A,B,C,D（a1..a4）・h1 h2 とも 40000/30000/20000/10000 → A +150×2＝300・B +50×2・C −50×2・D −150×2。h3 は取り消し（数えない）
 *   部屋 r2 土曜会：A（b1・別の部屋の同じ字）・h4 25500/25100/24900/24500（rate 50）→ A は 3 半荘 305
 *   部屋 r3 日曜会：田中（c1）と佐々木（c2）が h5 に座る 40000/30000/20000/10000・チップ c1 +2 c2 −2 → c1 を外し（inactive）c2 を「田中」に直す
 *     → 田中＝1半荘に2席＝n2・pt 150+50＝200・順位の和 1+2＝3・チップ 2−2＝0・相手に c1/c2 は入らない（c3 c4 だけ）
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { emptyState, applyOps, OPS_MAX } from '../lib/room-state.mjs';
import { defaultRules } from '../lib/rules.mjs';

const J = JSON.stringify;
const HERE = path.dirname(fileURLToPath(import.meta.url));
const LIB = path.join(HERE, '..', 'lib', 'my-stats.mjs');
const R4 = { ...defaultRules(4), start_pts: 25000, return_pts: 25000, uma: [0, 0, 0, 0], rate: 100, chip_pt10: 20, tobi: false };
function apply(st, ops) { if (ops.length > OPS_MAX) { for (let i = 0; i < ops.length; i += OPS_MAX) st = apply(st, ops.slice(i, i + OPS_MAX)); return st; } const r = applyOps(st, ops); if (!r.ok) throw new Error('当たらない：' + J(r.res) + ' ' + J(ops[r.res.i] || null)); return r.state; }
const hs = (id, t, seats, cells) => ({ op: 'hanchan_start', hanchan_id: id, table_id: t, seats, cells });
const chip = (t, m, add) => ({ op: 'extra_add', table_id: t, member_id: m, kind: 'chip', add });
const strip = (st) => { const { settles, ...rest } = st; void settles; return rest; };
function room(names, sess, rate = 100) {
  let st = emptyState(); st.rules = R4;
  return apply(st, [
    ...Object.entries(names).map(([id, name]) => ({ op: 'member_add', member_id: id, name })),
    { op: 'session_add', session_id: sess, date: '2026-11-20', rate, place: '雀荘' },
    { op: 'table_add', table_id: sess + 't', session_id: sess, label: '卓1' },
  ]);
}
function build() {
  let r1 = room({ a1: 'A', a2: 'B', a3: 'C', a4: 'D' }, 's1');
  r1 = apply(r1, [hs('h1', 's1t', ['a1', 'a2', 'a3', 'a4'], [40000, 30000, 20000, 10000]), hs('h2', 's1t', ['a1', 'a2', 'a3', 'a4'], [40000, 30000, 20000, 10000]),
    hs('h3', 's1t', ['a1', 'a2', 'a3', 'a4'], [60000, 20000, 10000, 10000])]);
  r1 = apply(r1, [{ op: 'hanchan_void', hanchan_id: 'h3' }]);
  let r2 = room({ b1: 'A', b2: 'X', b3: 'Y', b4: 'Z' }, 's2', 50);
  r2.sessions[0].date = '2026-11-25';
  r2 = apply(r2, [hs('h4', 's2t', ['b1', 'b2', 'b3', 'b4'], [25500, 25100, 24900, 24500])]);
  let r3 = room({ c1: '田中', c2: '佐々木', c3: 'P', c4: 'Q' }, 's3');
  r3 = apply(r3, [hs('h5', 's3t', ['c1', 'c2', 'c3', 'c4'], [40000, 30000, 20000, 10000]), chip('s3t', 'c1', 2), chip('s3t', 'c2', -2)]);
  r3 = apply(r3, [{ op: 'member_active', member_id: 'c1', active: false }]);
  { const c1 = r3.members.find((m) => m.member_id === 'c1'), c2 = r3.members.find((m) => m.member_id === 'c2'); c2.name = c1.name; c2.name_key = c1.name_key; } // 3x の前の古いデータ（消した人の名へ直せた）＝今は op で作れないので写しを直に書く
  return { r1: strip(r1), r2: strip(r2), r3: strip(r3) };
}
const row = (st, id, name) => ({ room_id: id, kind: 'shared', name, side: 'in', st });
const v2p = (rows) => [{ after: null, data: { ok: true, v: 2, rows, more: false, next_after: null, at: 'T0' } }];

function bigPages(nNames, nHan) {
  const names = {}; for (let i = 0; i < nNames; i++) names['m' + i] = '人' + i;
  let st = room(names, 'sb');
  const ops = [];
  for (let h = 0; h < nHan; h++) {
    const seats = [0, 1, 2, 3].map((k) => 'm' + ((h * 3 + k * 7) % nNames));
    if (new Set(seats).size < 4) { seats[3] = 'm' + ((h * 3 + 29) % nNames); if (new Set(seats).size < 4) continue; }
    ops.push(hs('hb' + h, 'sbt', seats, [40000, 30000, 20000, 10000]));
  }
  for (let i = 0; i < ops.length; i += OPS_MAX) st = apply(st, ops.slice(i, i + OPS_MAX));
  const pg = v2p([row(strip(st), 'rb', '大きい部屋')]);
  pg.nHan = ops.length;
  return pg;
}

async function run(L, quiet) {
  let p = 0, f = 0;
  const ok = (name, cond, why = '') => { if (cond) { p++; if (!quiet) console.log('  ✓ ' + name); } else { f++; if (!quiet) console.log('  ✗ ' + name + (why ? ' — ' + why : '')); } };
  const { r1, r2, r3 } = build();
  const P = v2p([row(r1, 'r1', '金曜会'), row(r2, 'r2', '土曜会'), row(r3, 'r3', '日曜会')]);
  const res = L.myNameStats(P, { mode: 'pt' });
  const by = (k) => res.ok && res.names.find((x) => x.key === k);
  const A = by('a'), B = by('b'), D = by('d'), T = by(res.ok && res.names.find((x) => x.name === '田中')?.key);
  if (!quiet) console.log('■ 名前ごとの数（試験 1・2・5・6・9・10）');
  ok('1 A：部屋をまたいで 3 半荘・pt 305（r1 の 300＋r2 の 5）・取り消した h3 は入らない', A && A.n === 3 && A.groups[4].v === 305, J(A && { n: A.n, v: A.groups[4].v }));
  ok('1 B：2 半荘 +100・平均順位 2.00', B && B.n === 2 && B.groups[4].v === 100 && B.groups[4].rankSum === 4, J(B && { n: B.n, v: B.groups[4].v, rs: B.groups[4].rankSum }));
  ok('1 D：2 半荘 −300・ラス 2', D && D.n === 2 && D.groups[4].v === -300 && D.groups[4].last === 2, J(D && { n: D.n, v: D.groups[4].v }));
  ok('10 田中（同じ key が1半荘に2席）：n2・pt 200・順位の和 3', T && T.n === 2 && T.groups[4].v === 200 && T.groups[4].rankSum === 3, J(T && { n: T.n, v: T.groups[4].v, rs: T.groups[4].rankSum }));
  const Tx = L.myNameStats(P, { mode: 'extras' });
  const Tex = Tx.ok && Tx.names.find((x) => x.name === '田中');
  ok('10 田中 extras：チップ 2−2＝0（pt と枚が同じ2席から）・卓 1・値 200', Tex && Tex.groups[4].extras.chip === 0 && Tex.groups[4].extras.tables === 1 && Tex.groups[4].v === 200, J(Tex && Tex.groups[4].extras));
  ok('10 田中の相手に同じ key の席（c1・c2）は入らない＝P と Q だけ（VSKEY：相手の行は人の鍵・member_id は出さない）', T && T.groups[4].vs.map((x) => x.name + ':' + !!x.key + ':' + x.member_id).sort().join() === 'P:true:null,Q:true:null', J(T && T.groups[4].vs.map((x) => [x.name, x.key, x.member_id])));
  ok('6 inactive の c1（田中）の半荘も入る（上の n2 が証）・9 rename した c2 の前の半荘も新しい key で入る', T && T.groups[4].games.length === 2);
  ok('並び＝n の多い順（先頭は A の 3）', res.ok && res.names[0].key === 'a', J(res.ok && res.names.map((x) => x.name + x.n)));
  ok('半荘0の名は出ない（佐々木は今の名に無い・X Y Z は1半荘で出る）', res.ok && !res.names.some((x) => x.name === '佐々木') && res.names.some((x) => x.name === 'X'));
  if (!quiet) console.log('■ 絞り（試験 7）');
  const rr = L.myNameStats(P, { mode: 'pt', filter: { rate: 100 } });
  const A100 = rr.ok && rr.names.find((x) => x.key === 'a');
  ok('7 レート 100 で絞る→A は r1 の 2 半荘 300 だけ・X は出ない', A100 && A100.n === 2 && A100.groups[4].v === 300 && !rr.names.some((x) => x.name === 'X'), J(A100 && { n: A100.n }));
  const ten = L.myNameStats(P, { mode: 'ten' });
  const Aten = ten.ok && ten.names.find((x) => x.key === 'a');
  ok('点：A＝300×10＋5×5＝3025', Aten && Aten.groups[4].v === 3025, J(Aten && Aten.groups[4].v));
  if (!quiet) console.log('■ L2 同じ名前のリーグのまとめ（leagues）');
  { const q = build(); q.r1.sessions[0].league_id = 'L1'; q.r2.sessions[0].league_id = 'L2'; q.r3.sessions[0].league_id = 'L3';
    const Q = v2p([row(q.r1, 'r1', '金曜会'), row(q.r2, 'r2', '土曜会'), row(q.r3, 'r3', '日曜会')]);
    const ns = (f) => L.myNameStats(Q, { mode: 'pt', filter: f });
    const m = ns({ leagues: ['L1', 'L2'] }), a1 = ns({ league: 'L1' }), a2 = ns({ league: 'L2' });
    const vOf = (x, k) => { const y = x.ok && x.names.find((z) => z.key === k); return y ? y.groups[4].v : 0; };
    const nOf = (x, k) => { const y = x.ok && x.names.find((z) => z.key === k); return y ? y.n : 0; };
    const Am = m.ok && m.names.find((z) => z.key === 'a');
    ok('L2 まとめ L1+L2：A は 3 半荘 305（L1 の 300＋L2 の 5）・順位の和 1+1+1＝3', Am && Am.n === 3 && Am.groups[4].v === 305 && Am.groups[4].rankSum === 3, J(Am && { n: Am.n, v: Am.groups[4].v, rs: Am.groups[4].rankSum }));
    const keys = new Set([...(a1.ok ? a1.names : []), ...(a2.ok ? a2.names : [])].map((z) => z.key));
    ok('L2 まとめ＝ばら2つの和（名ごとに v も n も）・まとめの名の数＝ばらの名の和集合', m.ok && keys.size === 7 && m.names.length === keys.size && [...keys].every((k) => vOf(m, k) === vOf(a1, k) + vOf(a2, k) && nOf(m, k) === nOf(a1, k) + nOf(a2, k)), J(m.ok && m.names.map((z) => z.name + z.n + ':' + z.groups[4].v)));
    ok('L2 まとめの pt の合計＝0', m.ok && m.names.length > 0 && m.names.reduce((t, z) => t + z.groups[4].v, 0) === 0);
    ok('L2 まとめに入れないリーグ（L3 の田中）は出ない', m.ok && !m.names.some((z) => z.name === '田中'));
    ok('L2 leagues [L1] ＝ league L1 と同じ', J(ns({ leagues: ['L1'] }).names.map((z) => z.key + z.groups[4].v)) === J(a1.names.map((z) => z.key + z.groups[4].v)));
    ok('L2 leagues は1つ以上の字だけ（[]・字でない・配列でない→filter）', ns({ leagues: [] }).err === 'filter' && ns({ leagues: [1] }).err === 'filter' && ns({ leagues: 'L1' }).err === 'filter', J([ns({ leagues: [] }).err, ns({ leagues: [1] }).err]));
  }
  if (!quiet) console.log('■ 門（試験 8・11）');
  const v1p = [{ after: null, data: { ok: true, rows: [{ ...row(r1, 'r1', '金曜会'), me: ['a1'] }], more: false, next_after: null, at: 'T0', unlinked: {} } }];
  ok('8 v1 の頁は myStats で今まで通り（A の 2 半荘 300）', (() => { const x = L.myStats(v1p, { mode: 'pt' }); return x.ok && x.groups[4].n === 2 && x.groups[4].v === 300; })());
  ok('v1 の頁を myNameStats に渡す→bad', L.myNameStats(v1p, { mode: 'pt' }).err === 'bad');
  ok('v2 の頁を myStats に渡す→bad', L.myStats(P, { mode: 'pt' }).err === 'bad');
  const mix = [
    { after: null, data: { ok: true, v: 2, rows: [row(r1, 'r1', '金曜会')], more: true, next_after: { room_id: 'r1' }, at: 'T0' } },
    { after: { room_id: 'r1' }, data: { ok: true, rows: [row(r2, 'r2', '土曜会')], more: false, next_after: null, at: 'T0' } },
  ];
  ok('11 v2 と v1 の頁が混ざる→bad', L.myNameStats(mix, { mode: 'pt' }).err === 'bad');
  ok('v2 の行に me が在る→bad', L.myNameStats(v2p([{ ...row(r1, 'r1', 'x'), me: ['a1'] }]), { mode: 'pt' }).err === 'bad');
  ok('v2 の行が side out→bad', L.myNameStats(v2p([{ ...row(r1, 'r1', 'x'), side: 'out', al: { t: [], h: [] } }]), { mode: 'pt' }).err === 'bad');
  ok('v2 は unlinked が無くても読める', res.ok);
  {
    if (!quiet) console.log('■ DUPSELF（dupself_sadame v1：同じ主の部屋の同じ名前は、その名がつながるアカウントの行へ寄せる・倉庫につながない）');
    const U1 = '1111111111111111', U2 = '2222222222222222', U3 = '3333333333333333', OTH = 'a 9999999999999999';
    const mk = (names, sess, rate, cells, link = {}) => {
      let st = room(names, sess, rate);
      st = apply(st, [hs(sess + 'h', sess + 't', Object.keys(names).slice(0, 4), cells)]);
      st = strip(st);
      for (const [id, l] of Object.entries(link)) Object.assign(st.members.find((m) => m.member_id === id), l);
      return st;
    };
    const W = [40000, 30000, 20000, 10000], Lz = [10000, 20000, 30000, 40000];
    const sh = mk({ s1: 'たかお', s2: 'P1', s3: 'P2', s4: 'P3' }, 'ss', 100, W, { s1: { u: U1 } });                 // 共有：たかおは U1 につながる・+150
    const so = mk({ o1: 'たかお', o2: 'Q1', o3: 'Q2', o4: 'Q3' }, 'so', 50, Lz);                                     // 同じ主の1人：ゲストのたかお・−150
    const ot = mk({ x1: 'たかお', x2: 'R1', x3: 'R2', x4: 'R3' }, 'sx', 100, W);                                     // 別の主：ゲストのたかお・+150
    const cf = mk({ c1: 'たかお', c2: 'タカちゃん', c3: 'S1', c4: 'S2' }, 'sc', 100, W, { c2: { u: U1 } });           // 同じ卓に U1（別の字）とゲストのたかお
    const d1 = mk({ d1: 'さとし', d2: 'T1', d3: 'T2', d4: 'T3' }, 'sd1', 100, W, { d1: { u: U2 } });
    const d2 = mk({ e1: 'さとし', e2: 'T4', e3: 'T5', e4: 'T6' }, 'sd2', 100, W, { e1: { u: U3 } });
    const d3 = mk({ f1: 'さとし', f2: 'T7', f3: 'T8', f4: 'T9' }, 'sd3', 100, W);                                     // さとしは2人につながる＝寄せない
    const me1 = mk({ g1: 'つかさ', g2: 'V1', g3: 'V2', g4: 'V3' }, 'sg1', 100, W, { g1: { me: true } });
    const me2 = mk({ h1: 'つかさ', h2: 'V4', h3: 'V5', h4: 'V6' }, 'sg2', 100, Lz);                                   // 自分の名のゲスト＝'m ' へ
    const R = (st, id, own) => ({ ...row(st, id, id), ...(own === undefined ? {} : { own }) });
    const rowsBase = [R(sh, 'rS', 'm '), R(so, 'rA', 'm '), R(ot, 'rB', OTH), R(d1, 'rD1', 'm '), R(d2, 'rD2', 'm '), R(d3, 'rD3', 'm '), R(me1, 'rG1', 'm '), R(me2, 'rG2', 'm ')];
    const D = L.myNameStats(v2p(rowsBase), { mode: 'pt' });
    const nm = (r, k) => r.ok && r.names.find((x) => x.key === k);
    const ta = nm(D, 'a ' + U1), tg = nm(D, 'たかお');
    ok('DS1 同じ主の共有（U1）と1人（ゲスト）のたかお＝1行（a U1）・n2・pt 0', ta && ta.n === 2 && ta.groups[4].v === 0 && J(ta.keys) === J(['a ' + U1]), J(ta && { n: ta.n, v: ta.groups[4].v, keys: ta.keys }));
    ok('DS2 別の主の部屋のたかお（ゲスト）は寄せない＝たかおの行 n1 +150', tg && tg.n === 1 && tg.groups[4].v === 150, J(tg && { n: tg.n, v: tg.groups[4].v }));
    const sa = D.ok && D.names.filter((x) => x.name === 'さとし');
    ok('DS3 2つのアカウントにつながる名（さとし）はゲストを寄せない＝3行', sa && sa.length === 3 && sa.some((x) => x.key === 'さとし' && x.n === 1), J(sa && sa.map((x) => x.key + ':' + x.n)));
    const me = nm(D, 'm ');
    ok('DS4 自分の名のゲスト（つかさ）は自分の行へ＝n2・pt 0・ゲストの行は無い', me && me.n === 2 && me.groups[4].v === 0 && !nm(D, 'つかさ'), J(me && { n: me.n, v: me.groups[4].v }));
    const q1 = nm(D, 'q1');
    ok('DS5 相手も寄せる：Q1 の相手のたかおは a U1 の鍵', q1 && q1.groups[4].vs.some((v) => v.key === 'a ' + U1) && !q1.groups[4].vs.some((v) => v.key === 'たかお'), J(q1 && q1.groups[4].vs.map((v) => v.key)));
    const F50 = L.myNameStats(v2p(rowsBase), { mode: 'pt', filter: { rate: 50 } });
    const f50 = nm(F50, 'a ' + U1);
    ok('DS6 絞り（rate 50＝共有の卓が外れる）でも寄せは変わらない＝a U1 の行 n1 −150', f50 && f50.n === 1 && f50.groups[4].v === -150 && !nm(F50, 'たかお'), J(F50.ok && F50.names.map((x) => x.key + ':' + x.n)));
    const C = L.myNameStats(v2p([R(sh, 'rS', 'm '), R(cf, 'rC', 'm ')]), { mode: 'pt' });
    const cg = nm(C, 'たかお'), ca = nm(C, 'a ' + U1);
    ok('DS7 同じ卓に寄せ先 U1 とゲストのたかおが座る卓は寄せない（たかお n1 +150・U1 n2）', cg && cg.n === 1 && cg.groups[4].v === 150 && ca && ca.n === 2, J(C.ok && C.names.map((x) => x.key + ':' + x.n)));
    const N = L.myNameStats(v2p([R(sh, 'rS'), R(so, 'rA')]), { mode: 'pt' });
    ok('DS8 own が無い（古い倉庫）＝寄せない＝今まで通り2行', nm(N, 'a ' + U1)?.n === 1 && nm(N, 'たかお')?.n === 1, J(N.ok && N.names.map((x) => x.key + ':' + x.n)));
    const B = L.myNameStats(v2p([R(sh, 'rS', 'm '), R(so, 'rA', 'x')]), { mode: 'pt' });
    ok('DS9 own の形が違う行はその行だけ寄せない（頁は読める）', B.ok && nm(B, 'たかお')?.n === 1 && nm(B, 'a ' + U1)?.n === 1, J(B));
    const OW = L.myNameStats(v2p([R(sh, 'rS', OTH), R(so, 'rA', 'm ')]), { mode: 'pt' });
    ok('DS10 U1 につながる部屋が別の主＝寄せない', nm(OW, 'たかお')?.n === 1 && nm(OW, 'a ' + U1)?.n === 1, J(OW.ok && OW.names.map((x) => x.key + ':' + x.n)));
    const G = L.myNameStats(v2p(rowsBase), { mode: 'pt', groups: [{ group_id: 'g1', shown_name: 'たかちゃん', keys: ['たかお', 'p1'] }] });
    const gg = G.ok && G.names.find((x) => x.group_id === 'g1');
    ok('DS11 組が元の鍵（たかお）を持つ時は寄せた卓も組で数える（rA の卓）', gg && gg.n >= 2, J(G.ok && G.names.map((x) => x.key + ':' + x.n)));
    const NF = L.myNameStats(v2p([R(sh, 'rS', 'm '), { ...R(so, 'rA', 'm '), nf: ['a ' + U1] }]), { mode: 'pt' });
    ok('DS13 その部屋で［違う］と外された人（nf）へは寄せない＝たかおの行が残る', nm(NF, 'たかお')?.n === 1 && nm(NF, 'a ' + U1)?.n === 1, J(NF.ok && NF.names.map((x) => x.key + ':' + x.n)));
    const NF2 = L.myNameStats(v2p([R(sh, 'rS', 'm '), { ...R(so, 'rA', 'm '), nf: ['a ' + U2] }]), { mode: 'pt' });
    ok('DS14 別の人の nf は寄せを止めない', nm(NF2, 'a ' + U1)?.n === 2 && !nm(NF2, 'たかお'), J(NF2.ok && NF2.names.map((x) => x.key + ':' + x.n)));
    const NF3 = L.myNameStats(v2p([R(sh, 'rS', 'm '), { ...R(so, 'rA', 'm '), nf: 'x' }]), { mode: 'pt' });
    ok('DS15 nf の形が違う行は寄せない（頁は読める）', NF3.ok && nm(NF3, 'たかお')?.n === 1, J(NF3));
    const G2 = L.myNameStats(v2p([R(sh, 'rS', 'm '), R(so, 'rA', 'm ')]), { mode: 'pt', groups: [{ group_id: 'g2', shown_name: 'たかちゃん', keys: ['たかお', 'z9'] }] });
    const g2 = G2.ok && G2.names.find((x) => x.group_id === 'g2'), g2a = nm(G2, 'a ' + U1);
    ok('DS16 ①まとめた名（たかお＋たかちゃん）の後にたかおが U1 につながっても1行＝組 n2 pt 0・U1 の行もたかおの行も無い', g2 && g2.n === 2 && g2.groups[4].v === 0 && !g2a && !nm(G2, 'たかお'), J(G2.ok && G2.names.map((x) => x.key + ':' + x.n)));
    const tc = mk({ t1: 'たかちゃん', t2: 'W1', t3: 'W2', t4: 'W3' }, 'st', 100, W);
    const G3 = L.myNameStats(v2p([R(sh, 'rS', 'm '), R(so, 'rA', 'm '), R(tc, 'rT', 'm ')]), { mode: 'pt', groups: [{ group_id: 'g3', shown_name: 'たかお', keys: ['たかお', 'たかちゃん'] }] });
    const g3 = G3.ok && G3.names.find((x) => x.group_id === 'g3');
    ok('DS17 ①まとめた字の違う名（たかちゃん）を新しい部屋で打っても、つながった後の組の1行に入る＝n3 +150', g3 && g3.n === 3 && g3.groups[4].v === 150 && G3.names.filter((x) => /たか/.test(x.name)).length === 1, J(G3.ok && G3.names.map((x) => x.key + ':' + x.n)));
    const so2 = mk({ p1: 'たかお', p2: 'Y1', p3: 'Y2', p4: 'Y3' }, 'sp', 100, W);
    const Bef = L.myNameStats(v2p([R(so, 'rA', 'm '), R(so2, 'rP', 'm ')]), { mode: 'pt' });
    const Aft = L.myNameStats(v2p([R(sh, 'rS', 'm '), R(so, 'rA', 'm '), R(so2, 'rP', 'm ')]), { mode: 'pt' });
    const cnt = (r) => r.ok && r.names.filter((x) => x.name === 'たかお' || x.key === 'a ' + U1).length;
    ok('DS18 ②③つなぐ前（名前だけ2部屋）＝1行 n2 → つないだ後（共有の部屋で U1）＝1行 n3（分かれない・増えない）', cnt(Bef) === 1 && nm(Bef, 'たかお')?.n === 2 && cnt(Aft) === 1 && nm(Aft, 'a ' + U1)?.n === 3, J([Bef.ok && Bef.names.map((x) => x.key + ':' + x.n), Aft.ok && Aft.names.map((x) => x.key + ':' + x.n)]));
    const ot2 = mk({ y1: 'たかお', y2: 'Z1', y3: 'Z2', y4: 'Z3' }, 'sy', 100, W, { y1: { u: U2 } });
    const G4 = L.myNameStats(v2p([R(sh, 'rS', 'm '), R(ot2, 'rY', OTH)]), { mode: 'pt', groups: [{ group_id: 'g4', shown_name: 'たかお', keys: ['たかお', 'z9'] }] });
    ok('DS19 S1 別の主の部屋で同じ字のたかおが別の人（U2）につながる時、組 {たかお} は誰にも使わない＝U1 と U2 は別の行 n1 ずつ・組の行に足されない', nm(G4, 'a ' + U1)?.n === 1 && nm(G4, 'a ' + U2)?.n === 1 && !(G4.ok && G4.names.some((x) => x.group_id === 'g4' && x.n > 0)), J(G4.ok && G4.names.map((x) => x.key + ':' + x.n)));
    const rl = mk({ o1: 'たかお', o2: 'Q1', o3: 'Q2', o4: 'Q3', o5: 'たか2' }, 'sl', 100, W, { o5: { u: U1 } });
    const RL = L.myNameStats(v2p([R(sh, 'rS', 'm '), R(rl, 'rL', 'm ')]), { mode: 'pt' });
    ok('DS20 S2 その部屋で U1 が別の名（たか2）につながっていれば、その部屋のゲストのたかおは U1 へ寄せない（［違う］の後に別の名へつなぎ直して nf が消えた形）＝U1 n1・たかお n1', nm(RL, 'a ' + U1)?.n === 1 && nm(RL, 'たかお')?.n === 1, J(RL.ok && RL.names.map((x) => x.key + ':' + x.n)));
    const MB = L.mergeBlocks(v2p(rowsBase), [['a ' + U1], ['q1']]);
    ok('DS12 mergeBlocks も寄せた鍵で止める（U1 と Q1 が rA の卓で同席）', MB.ok && MB.blocks.some((b) => b.room_id === 'rA'), J(MB));
  }
  if (!quiet) console.log('■ 速さ（試験 12）');
  const BP = bigPages(40, 2000);
  L.myNameStats(BP, { mode: 'pt' });
  const t0 = performance.now();
  const big = L.myNameStats(BP, { mode: 'pt' });
  const ms = performance.now() - t0;
  const nSum = big.ok ? big.names.reduce((a, x) => a + x.n, 0) : -1;
  ok('12 40名×2000半荘を1回なめ 300ms 以下（' + ms.toFixed(0) + 'ms）・席の数＝半荘×4', big.ok && ms <= 300 && nSum === BP.nHan * 4 && BP.nHan >= 1900, J({ ms: Math.round(ms), nSum, nHan: BP.nHan }));
  return { p, f };
}

const self = process.argv.includes('--self-test');
if (!self) {
  const L = await import(pathToFileURL(LIB).href);
  const { p, f } = await run(L, false);
  console.log(`\n${p} passed, ${f} failed`);
  process.exit(f ? 1 : 0);
} else {
  // わざと壊す：①first-match に戻す（同じ key 2席が1席になる）②名前ごとに部屋を区切る（部屋をまたがない）③v の門を外す
  const src = fs.readFileSync(LIB, 'utf8').replace(/\r\n/g, '\n'); // CI は LF・手元は CRLF＝改行を揃えてから壊す
  const breaks = [
    ['first-match', "const mine = Object.keys(r.by).filter((k) => me.has(k));", "const mine = Object.keys(r.by).filter((k) => me.has(k)).slice(0, 1);"],
    ['部屋ごとの key', 'let K = byKey.get(bk);', 'let K = byKey.get(x.row.room_id + bk);'],
    ['L2 leagues を見ない', "  if (f.leagues !== undefined && !f.leagues.includes(s.league_id)) return false;", ''],
    ['L2 leagues の形を見ない', "if (f.leagues !== undefined && !(Array.isArray(f.leagues) && f.leagues.length > 0 && f.leagues.every(isStr))) return false;", ''],
    ['L2 leagues を最初の1つだけ見る', '!f.leagues.includes(s.league_id)', 'f.leagues[0] !== s.league_id'],
    ['S1 組へ寄る A の数を見ない', 'if (gs.size === 1 && gA.get(g).size === 1) out.set(a, g);', 'if (gs.size === 1) out.set(a, g);'],
    ['S2 部屋でつながる人へも寄せる', ' && !linked.has([...t][0])) want.set', ') want.set'],
    ['DUPSELF 寄せない', "const { keys, key, orig } = tableKeys(x, F);", "const { keys, key, orig } = tableKeys(x, null);"],
    ['DUPSELF 2人でも寄せる', "if (t && t.size === 1 && ", "if (t && t.size >= 1 && "],
    ['DUPSELF 主を見ない', "const fk = o + '\\u0000' + m.name_key;", "const fk = 'm \\u0000' + m.name_key;"],
    ['DUPSELF nf を見ない', "&& !nf.has([...t][0])", ""],
    ['DUPSELF ① アカウントの名の組を引かない', "const gOf = (k) => gi.get(k) || ag.get(k) || ", "const gOf = (k) => gi.get(k) || "],
    ['v の門なし', "if (c.v !== 2) return { ok: false, err: 'bad' };", ''],
    ['遅い（名前ごとになめ直す）', 'const w = walk(pages, filter, players, each);\n  if (w) return { ok: false, err: w };\n  const names = [];', 'for (let z = 0; z < 40; z++) walk(pages, filter, players, () => {}); const w = walk(pages, filter, players, each);\n  if (w) return { ok: false, err: w };\n  const names = [];'],
  ];
  let red = 0;
  for (const [name, a, b] of breaks) {
    if (!src.includes(a)) { console.log('✗ 壊す所が無い: ' + name); continue; }
    const tmp = path.join(HERE, '..', 'lib', `.my-stats.self.${process.pid}.mjs`);
    fs.writeFileSync(tmp, src.replace(a, b));
    try {
      const L = await import(pathToFileURL(tmp).href + '?' + name);
      const { f } = await run(L, true);
      if (f > 0) { red++; console.log('✓ 壊すと赤: ' + name + '（' + f + '）'); } else console.log('✗ 壊しても緑: ' + name);
    } finally { fs.unlinkSync(tmp); }
  }
  console.log(`自己確認: ${red}/${breaks.length}`);
  process.exit(red === breaks.length ? 0 : 1);
}
