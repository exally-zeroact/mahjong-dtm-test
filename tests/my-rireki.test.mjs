/* HOMEHIST-B ホームの［対局履歴］（lib/my-stats.mjs myRireki・homehist_b_sadame v4 §2）＝期待値（手計算：25,000持ち25,000返し・順位点なし＝40,000 は +15.0pt・1pt=100 で +1,500）
 * node tests/my-rireki.test.mjs ／ --self-test（lib をわざと壊して赤になるかを見る） */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { emptyState, applyOps } from '../lib/room-state.mjs';
import { defaultRules } from '../lib/rules.mjs';

const J = JSON.stringify, HERE = path.dirname(fileURLToPath(import.meta.url)), LIB = path.join(HERE, '..', 'lib', 'my-stats.mjs');
const R4 = { ...defaultRules(4), start_pts: 25000, return_pts: 25000, uma: [0, 0, 0, 0], rate: 100, chip_pt10: 20, tobi: false };
const W = [40000, 30000, 20000, 10000]; // 1人目 +15.0・2人目 +5.0
const U1 = '1111111111111111', U2 = '2222222222222222', X = 'a 8888888888888888', Y = 'a 7777777777777777', Z = 'a 9999999999999999';
function app(st, ops, o) { const r = applyOps(st, ops, o); if (!r.ok) throw new Error('当たらない ' + J(r.res)); return r.state; }
/* names＝{ id: 名 }・play＝[[卓の id, 座る id, 素点]]・link＝{ id: { me } か { u } }・rule2＝2つ目の卓はルール変更で繋ぐ（レート） */
function mk(rid, date, names, play, { own, link = {}, rate = 100, rate2, chip } = {}) {
  let st = emptyState(); st.rules = { ...R4, rate };
  st = app(st, [...Object.entries(names).map(([id, name]) => ({ op: 'member_add', member_id: id, name })), { op: 'session_add', session_id: rid + 's', date, rate }, { op: 'table_add', table_id: rid + 't1', session_id: rid + 's', label: '卓1' }]);
  const T2 = '00000000-0000-4000-8000-0000000' + [...rid].map((c) => String(c.charCodeAt(0)).padStart(3, '0')).join('').slice(-5); // 新しい卓の id は uuid の形だけ通る
  play.forEach(([t, seats, cells], i) => {
    const tid = t === 't2' ? T2 : rid + 't1';
    if (t === 't2' && !st.tables.some((x) => x.table_id === T2)) st = app(st, [{ op: 'table_rules', table_id: rid + 't1', new_table_id: T2, rules: { ...R4, rate: rate2 } }], { direct: true, roomRules: st.rules });
    st = app(st, [{ op: 'hanchan_start', hanchan_id: rid + 'h' + (i + 1), table_id: tid, seats, cells }]);
  });
  if (chip) st = app(st, chip.map(([m, add]) => ({ op: 'extra_add', table_id: rid + 't1', member_id: m, kind: 'chip', add })));
  const { settles, ...rest } = st; void settles;
  for (const [id, l] of Object.entries(link)) Object.assign(rest.members.find((m) => m.member_id === id), l);
  return { room_id: rid, kind: 'shared', name: '部屋' + rid, side: 'in', st: rest, ...(own ? { own } : {}) };
}
const pages = (rows) => [{ after: null, data: { ok: true, v: 2, rows, more: false, next_after: null, at: 'T0' } }];
const N = (a, b = '甲', c = '乙', d = '丙') => ({ a, b, c, d }), S = ['a', 'b', 'c', 'd'];
const G = (keys) => [{ group_id: 'g1', shown_name: 'つかさ', keys }];
const line = (r) => (r.ok ? r.rows.map((w) => [w.room_id, w.date, w.n, w.unit, w.v, w.games.map((x) => x.hanchan_id.replace(w.room_id, '')).join('+')].join(' ')) : r);

function run(L, quiet) {
  let pass = 0, fail = 0;
  const eq = (name, a, b) => { if (J(a) === J(b)) pass++; else { fail++; if (!quiet) console.log('  ✗ ' + name + '\n    出た ' + J(a) + '\n    期待 ' + J(b)); } };
  const key = (n) => mk('k', '2026-01-01', N(n), []).st.members.find((m) => m.member_id === 'a').name_key;
  const TU = key('つー');
  const me = { a: { me: true } };
  // 1 自分だけ・月と順・他の人の対局は出ない・枚は行の額に入れない
  const r1 = mk('r1', '2026-11-20', N('つかさ'), [['t1', S, W], ['t1', S, [30000, 40000, 20000, 10000]]], { link: me, chip: [['a', 3], ['b', -3]] });
  const r2 = mk('r2', '2026-12-01', N('つかさ'), [['t1', ['d', 'b', 'c', 'a'], W]], { link: me });
  const r3 = mk('r3', '2026-12-05', N('他人'), [['t1', S, W]]);
  let r = L.myRireki(pages([r1, r2, r3]), { groups: [] });
  eq('月をまたぐ2つの対局＝新しい順・額は半荘だけ（+1,500+500＝+2,000・−1,500）・座っていない対局は出ない', line(r), ['r2 2026-12-01 1 rate -1500 h1', 'r1 2026-11-20 2 rate 2000 h1+h2']);
  eq('月の候補＝行の在る月だけ・新しい順', r.months, ['2026-12', '2026-11']);
  // 2 同じ組のゲスト名の半荘＝自分の席が無い月も出る・まとめていなければ出ない
  const g1 = mk('g1', '2026-10-05', N('つー'), [['t1', S, W]]);
  r = L.myRireki(pages([r1, g1]), { groups: G(['m ', TU]) });
  eq('組の中のゲスト名だけの月（10月）も出る', [line(r), r.months], [['r1 2026-11-20 2 rate 2000 h1+h2', 'g1 2026-10-05 1 rate 1500 h1'], ['2026-11', '2026-10']]);
  eq('半荘の数＝戦績の自分の行の n', r.rows.reduce((a, w) => a + w.n, 0), L.myNameStats(pages([r1, g1]), { mode: 'rate', groups: G(['m ', TU]) }).names.find((x) => x.group_id === 'g1').n);
  eq('まとめていないゲスト名は出ない', line(L.myRireki(pages([r1, g1]), { groups: [] })), ['r1 2026-11-20 2 rate 2000 h1+h2']);
  // 3 組の keys に自分の鍵が無い（ゲスト名だけの組）：f1＝同じ主の部屋で「つー」が自分・f2＝その主の部屋のゲスト「つー」が自分へ寄って組の行に入る。別の主 Y の部屋で「つー」は U2＝組は誰の名とも決まらない
  const f1 = mk('f1', '2026-09-01', N('つー'), [['t1', S, W]], { own: X, link: me });
  const f2 = mk('f2', '2026-09-02', N('つー'), [['t1', S, W]], { own: X });
  const f3 = mk('f3', '2026-09-03', N('つー'), [], { own: Y, link: { a: { u: U2 } } });
  // d1＝自分（別の字）+500 と、まとめたゲスト「つー」+1,500 が同じ卓。d2＝鎖の1つ目は自分・2つ目（レート50）はゲスト「つー」
  const d1 = mk('d1', '2026-09-04', { a: 'つー', b: 'ほんにん', c: '乙', d: '丙' }, [['t1', S, W]], { own: Z, link: { b: { me: true } } });
  const d2 = mk('d2', '2026-09-05', { a: 'つー', b: 'ほんにん', c: '乙', d: '丙', e: '丁' }, [['t1', ['b', 'c', 'd', 'e'], W], ['t2', ['a', 'c', 'd', 'e'], W]], { own: Z, link: { b: { me: true } }, rate2: 50 });
  for (const [nm, pg] of [['', [f1, f2, f3, d1, d2]], ['（頁の順が逆）', [d2, d1, f3, f2, f1]], ['（重なる卓が先＝組の行が先に数えられる）', [d1, d2, f1, f2, f3]]]) {
    r = L.myRireki(pages(pg), { groups: G([TU]) });
    eq('重なり＝自分の席の額（+500・+1,500 でない）・割れた鎖は1行で両方の半荘（+1,500+750）' + nm, line(r), ['d2 2026-09-05 2 rate 2250 h1+h2', 'd1 2026-09-04 1 rate 500 h1', 'f2 2026-09-02 1 rate 1500 h1', 'f1 2026-09-01 1 rate 1500 h1']);
  }
  // 4 友達のアカウント U1 が「つー」につながった部屋＝組へ寄っても、keys に U1 の鍵が無ければ出さない・在れば出す
  const u1 = mk('u1', '2026-08-01', N('つー'), [['t1', S, W]], { own: Y, link: { a: { u: U1 } } });
  eq('友達のアカウントの席は、名のつながりで組に入っても出さない', line(L.myRireki(pages([r2, u1]), { groups: G(['m ', TU]) })), ['r2 2026-12-01 1 rate -1500 h1']);
  eq('組の keys に在るアカウントの席は出す', line(L.myRireki(pages([r2, u1]), { groups: G(['m ', 'a ' + U1]) })), ['r2 2026-12-01 1 rate -1500 h1', 'u1 2026-08-01 1 rate 1500 h1']);
  // 5 単位：レート有り→無し＝pt・無しだけ＝pt
  const p1 = mk('p1', '2026-07-01', N('つかさ'), [['t1', S, W], ['t2', S, W]], { link: me, rate2: null });
  const p2 = mk('p2', '2026-07-02', N('つかさ'), [['t1', S, W]], { link: me, rate: null });
  eq('レート有り無し混ぜ＝pt（15.0+15.0＝30.0）・無しだけ＝pt', line(L.myRireki(pages([p1, p2]), { groups: [] })), ['p2 2026-07-02 1 pt 150 h1', 'p1 2026-07-01 2 pt 300 h1+h2']);
  // 6 数えられない額＝null（0 にしない）
  const b1 = mk('b1', '2026-06-01', N('つかさ'), [0, 1, 2].map(() => ['t1', S, [1999999900, -1899999900, -49949900, -49950100]]), { link: me, rate: 2000000000 });
  { const x = L.myRireki(pages([b1]), { groups: [] }); eq('数が大きすぎる額＝null', x.ok ? x.rows.map((w) => [w.n, w.v]) : x, [[3, null]]); }
  // 7 0件・読めない頁
  eq('0件', L.myRireki(pages([r3]), { groups: [] }), { ok: true, rows: [], months: [] });
  eq('頁が読み切れていない＝ok でない', L.myRireki([{ after: null, data: { ok: true, v: 2, rows: [], more: true, next_after: 'x', at: 'T0' } }], { groups: [] }).ok, false);
  // RIREKI-OWN（12-27）：自分が作った部屋・席がどこにも繋がっていない・同じ字の名
  const nmP = (rows, me_name = 'つかさ') => { const p = pages(rows); p[0].data.me_name = me_name; return p; };
  const C = [40000, 30000, 20000, 10000], own1 = (o = {}) => mk('o1', '2026-12-26', N('つかさ'), [['t1', S, C]], { own: 'm ', ...o });
  const ids = (r) => (r.ok ? r.rows.map((w) => w.room_id + ':' + w.n) : r);
  eq('自分の部屋の自分の名（繋がり無し）＝出る', ids(L.myRireki(nmP([own1()]), { groups: [] })), ['o1:1']);
  eq('月も出る', L.myRireki(nmP([own1()]), { groups: [] }).months, ['2026-12']);
  eq('額は繋がっている時と同じ', L.myRireki(nmP([own1()]), { groups: [] }).rows.map((w) => w.v), L.myRireki(nmP([own1({ link: { a: { me: true } } })]), { groups: [] }).rows.map((w) => w.v));
  const oth = mk('o2', '2026-12-25', N('つかさ'), [['t1', S, C]], { own: 'a 0123456789abcdef' });
  eq('他の人の部屋の同じ名＝出ない（自分の部屋だけ残る）', ids(L.myRireki(nmP([own1(), oth]), { groups: [] })), ['o1:1']);
  eq('主の印の無い部屋＝出ない', ids(L.myRireki(nmP([own1({ own: undefined })]), { groups: [] })), []);
  eq('名が違う＝出ない', ids(L.myRireki(nmP([own1()], '別の名'), { groups: [] })), []);
  eq('その部屋で自分を外した（nf）＝出ない', ids(L.myRireki(nmP([{ ...own1(), nf: ['m '] }]), { groups: [] })), []);
  eq('自分の席が別に在る部屋＝同じ名のゲストは入れない', ids(L.myRireki(nmP([mk('o1', '2026-12-26', N('つかさ', '俺'), [['t1', S, C]], { own: 'm ', link: { b: { me: true } } })]), { groups: [] })), ['o1:1']);
  eq('同じ名の席が別の人（u）に繋がっている＝出ない', ids(L.myRireki(nmP([own1({ link: { a: { u: '0123456789abcdef' } } })]), { groups: [] })), []);
  return { pass, fail };
}
const load = async (f) => import(pathToFileURL(f).href);
if (!process.argv.includes('--self-test')) {
  const r = run(await load(LIB), false);
  console.log(`対局履歴（lib myRireki） ${r.pass}/${r.pass + r.fail}`);
  process.exit(r.fail ? 1 : 0);
}
const src = fs.readFileSync(LIB, 'utf8').replace(/\r\n/g, '\n');
const MUT = [
  ['自分の印を見ない', "all.some((o) => o.k === ME_KEY) ? all : all.filter((o) => mineSeat.has(o.game.room_id + '|' + o.k));", 'all;'],
  ['自分の部屋の自分の名を入れない', "all.filter((o) => mineSeat.has(o.game.room_id + '|' + o.k));", '[];'],
  ['他の人の部屋の同じ名を入れる', "ownOf(row) !== ME_KEY || ", ''],
  ['外した部屋でも入れる', " || nfOf(row).has(ME_KEY)) continue;", ') continue;'],
  ['名を比べない', ' && m.name === nm)', ')'],
  ['組のゲスト名を落とす', "      if (o.k.startsWith(ACC_KEY) && !(o.grp && o.grp.keys.includes(o.k))) continue;", "      if (o.k !== ME_KEY) continue;"],
  ['友達のアカウントの席も入れる', "      if (o.k.startsWith(ACC_KEY) && !(o.grp && o.grp.keys.includes(o.k))) continue;\n", ''],
  ['重なりで先の行を取る', "if (!cur || (!cur.some((o) => o.k === ME_KEY) && os.some((o) => o.k === ME_KEY))) pick", "if (!cur) pick"],
  ['重なりで後の行を取る', "if (!cur || (!cur.some((o) => o.k === ME_KEY) && os.some((o) => o.k === ME_KEY))) pick", "pick"],
  ['割れた鎖を分ける', "'|' + o.chain;", "'|' + o.chain + o.k;"],
  ['混ざりを点のまま足す', "if (o.rate === null) w.unit = 'pt';", ''],
  ['月の順が逆', "slice(0, 7)))].sort().reverse();\n  return { ok: true, rows: out", "slice(0, 7)))].sort();\n  return { ok: true, rows: out"],
];
let red = 0;
for (const [i, [name, a, b]] of MUT.entries()) {
  if (src.split(a).length !== 2) { console.log('★当たらない ' + name); continue; }
  const tmp = path.join(HERE, '..', 'lib', `.my-rireki.self.${process.pid}.${i}.mjs`);
  fs.writeFileSync(tmp, src.replace(a, () => b));
  let r; try { r = run(await load(tmp), true); } catch (e) { r = { fail: 0 }; console.log('  （投げた＝赤に数えない ' + String(e.message).slice(0, 80) + '）'); } finally { fs.rmSync(tmp, { force: true }); }
  if (r.fail) red++;
  console.log((r.fail ? '赤 ' : '★緑（効いていない） ') + name);
}
console.log(`自己確認: ${red}/${MUT.length}`);
process.exit(red === MUT.length ? 0 : 1);
