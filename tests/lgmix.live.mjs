/* lgmix.live.mjs — ★LGMIX（lgmix_sadame v3）倉庫：1つのリーグで 4人／3人／4人3打ち を卓ごとに使う（rule_set_id_alt2）★を本物のテスト倉庫で叩く（手元・鍵が要る＝tests-no-ci.json）
 * 台：人1＝部屋の持ち主（リーグを作る＝L）。リーグ LX＝主 4人・alt 3人・alt2 4人3打ち。開催日 S1 に卓 TM（主）・TA（alt）・TB（alt2）・TC（主→途中で4人のウマ違い）・TD（主→途中で4人3打ち）。
 * 叩く：league_create の門（alt2 は players 4・主とも alt とも違う種）・session_add が alt2 を写す・table_add alt2 の門・
 *   alt2 だけの league_save＝締めていない日へ届く・4人3打ちの卓（TB と途中で 4y にした TD）だけ区切る・途中で替えた4人卓 TC は触らない（止め1/2）・
 *   主だけ／alt だけの save＝その種の卓だけ区切る・古い画面（rules_alt2 の鍵なし）で主を替える＝bad at rules_alt2（名前だけは通る・止め4）・
 *   何も変えない save＝made 0・alt2 を外す＝日の alt2 も null・卓は触らない・mj_read（room・league）が rules_alt2 を返す。
 * 全部を1つの塊の中で書いて戻す（倉庫に何も残さない・最後に残りを数える）。
 * --waza：倉庫の関数をわざと壊して、狙った行が赤になるか
 * 使い方: node tests/lgmix.live.mjs [--waza]
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { stripJsComments } from '../scripts/apply-schema.mjs';
import { rulesOk, defaultRules } from '../lib/rules.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = stripJsComments(fs.readFileSync(path.join(ROOT, 'js/supa-config.js'), 'utf8'));
const ref = /https:\/\/([a-z0-9]+)\.supabase\.co/.exec(/url:\s*'([^']+)'/.exec(src)[1])[1];
if (crypto.createHash('sha256').update(ref).digest('hex').slice(0, 16) !== '3f9e1d8e0f1061e2' || !/env:\s*'test'/.test(src)) {
  console.log('★中止★ 倉庫が khaw（test）でない（' + ref.slice(0, 4) + '…）＝1行も呼ばない'); process.exit(1);
}
const raw = fs.readFileSync(path.join(os.homedir(), '.supabase-token'), 'utf8').trim();
let token = raw; try { token = JSON.parse(raw).token; } catch (_) { /* 素の字 */ }
const WAZA = process.argv.includes('--waza');

async function mq(query) {
  const r = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ query }),
  });
  return { status: r.status, text: await r.text() };
}

const D = '$';
const q = (t) => D + t + D;
const lit = (s) => q('v') + s + q('v');
const J = (x) => String(JSON.stringify(x));
const U = () => crypto.randomUUID();
const MAIL = 'mj-lgmix.invalid';
const NB = 'lx' + crypto.randomBytes(3).toString('hex');
const PASS = '2741';
const EP = `floor(extract(epoch from now()))`;
const asWho = (i) => `perform set_config('request.jwt.claims', jsonb_build_object('sub', us[${i}], 'session_id', ss[${i}], 'role', 'authenticated', 'amr', jsonb_build_array(jsonb_build_object('method', 'password', 'timestamp', ${EP} - 5)))::text, true);`;
const RS = `delete from mahjong.limits where kind like 'write:%' or kind like 'read:%';`;
const jb = (x) => `${lit(J(x))}::jsonb`;
const T = (key, expr) => `begin r := ${expr}; exception when others then r := jsonb_build_object('raised', sqlerrm); end;
    res := res || jsonb_build_object('${key}', r);`;
const ROW = (key, sel) => `res := res || jsonb_build_object('${key}', (${sel}));`;
const undo = (key, body) => `
  begin
    ${body}
    raise exception 'MJUNDO';
  exception when others then
    if sqlerrm <> 'MJUNDO' then res := res || jsonb_build_object('${key}_err', sqlerrm); end if;
  end;`;
const W = (key, ops) => `${RS} ${T(key, `public.mj_write(ra, gen_random_uuid(), ${jb(ops)})`)}`;
const RD = (key, what, args) => `${RS} ${T(key, `public.mj_read(ra, '${what}', ${args})`)}`;

const full = (o) => { const x = rulesOk(o); if (!x.ok) throw new Error('ルール ' + J(x)); return x.rules; };
const R4 = full({ ...defaultRules(4), rate: 100 });
const R4b = full({ ...R4, uma: [30, 10, -10, -30] });
const R4c = full({ ...R4, uma: [50, 10, -10, -50] });
const R4t = full({ ...R4, uma: [40, 20, -20, -40] });          // TC を途中で替える（4人のまま）
const R3 = full({ ...defaultRules(3), rate: 100 });
const R3b = full({ ...R3, uma: [30, 0, -30] });
const R4y = full({ ...R4, yon3: true });
const R4yb = full({ ...R4y, uma: [30, 10, -10, -30] });
const R4yt = full({ ...R4y, uma: [40, 20, -20, -40] });       // TD を途中で 4人3打ちへ
const M = [U(), U(), U(), U()];
const NAMES = ['山田', '鈴木', '佐藤', '高橋'];
const LX = U(), LP = U(), LQ = U(), S1 = U(), S2 = U(), SP = U();
const TM = U(), TA = U(), TB = U(), TC = U(), TC2 = U(), TD = U(), TD2 = U(), TP = U();
const lc = (id, name, main, alt, alt2, extra = {}) => ({ op: 'league_create', league_id: id, name, date_from: null, date_to: null, rank_by: 'pt', min_games: 0,
  players_main: main.players, rules: main, rules_alt: alt, ...(alt2 === undefined ? {} : { rules_alt2: alt2 }), ...extra });
const ls = (v, f) => ({ op: 'league_save', league_id: LX, base_version: v, ...f });
const ta = (tid, sid, label, f = {}) => ({ op: 'table_add', table_id: tid, session_id: sid, label, ...f });
const seat = (tid, n) => ({ op: 'table_seats', table_id: tid, seats: M.slice(0, n) });
const BASE = [
  ...M.map((id, k) => ({ op: 'member_add', member_id: id, name: NAMES[k] })),
  lc(LX, 'リX', R4, R3, R4y),
  lc(LP, 'リP', R4, null),
  { op: 'session_add', session_id: S1, date: '2026-12-08', rate: null, league_id: LX },
  { op: 'session_add', session_id: SP, date: '2026-12-08', rate: null, league_id: LP },
  ta(TM, S1, '卓1'), ta(TA, S1, '卓2', { alt: true }), ta(TB, S1, '卓3', { alt2: true }), ta(TC, S1, '卓4'), ta(TD, S1, '卓5'), ta(TP, SP, '卓1'),
  seat(TM, 4), seat(TA, 3), seat(TB, 4), seat(TC, 4), seat(TD, 4),
  { op: 'table_rules', table_id: TC, new_table_id: TC2, rules: R4t },
  { op: 'table_rules', table_id: TD, new_table_id: TD2, rules: R4yt },
];
// 卓（鎖の最後）の中身・開催日・リーグ
const CL = (tid) => `(select x.id from mahjong.tables x where coalesce(x.chain_head, x.id) = '${tid}' and x.next_table_id is null)`;
const TT = (tid) => `select jsonb_build_object('last', (${CL(tid)}) = '${tid}'::uuid, 'n', (select count(*)::int from mahjong.tables y where coalesce(y.chain_head, y.id) = '${tid}'),
  'p', t.players, 'y3', coalesce((r.rules ->> 'yon3')::boolean, false), 'uma', r.rules -> 'uma')
  from mahjong.tables t join mahjong.rule_sets r on r.id = t.rule_set_id and r.version = t.rule_version where t.id = ${CL(tid)}`;
const ALL = () => [['tm', TM], ['ta', TA], ['tb', TB], ['tc', TC], ['td', TD]];
const TALL = (k) => ALL().map(([n, id]) => ROW(`${k}_${n}`, TT(id))).join(' ');
const SSQ = (sid) => `select jsonb_build_object('rv', s.rule_version, 'rva', s.rule_version_alt, 'a2', s.rule_set_id_alt2 is not null, 'rvb', s.rule_version_alt2,
  'b_uma', (select q.rules -> 'uma' from mahjong.rule_sets q where q.id = s.rule_set_id_alt2 and q.version = s.rule_version_alt2)) from mahjong.sessions s where s.id = '${sid}'`;
const LGQ = `select jsonb_build_object('v', g.version, 'rv', g.rule_version, 'rva', g.rule_version_alt, 'a2', g.rule_set_id_alt2 is not null, 'rvb', g.rule_version_alt2,
  'b', (select q.rules from mahjong.rule_sets q where q.id = g.rule_set_id_alt2 and q.version = g.rule_version_alt2)) from mahjong.leagues g where g.id = '${LX}'`;

const mkSql = (prefix = '') => `do ${q('lx')} declare res jsonb := '{}'; r jsonb; i int; ra uuid;
  us uuid[] := '{}'; ss uuid[] := '{}';
begin
  ${prefix}
  us := us || gen_random_uuid(); ss := ss || gen_random_uuid();
  insert into auth.users (id, email, aud, role, is_anonymous) select u, u::text || '@${MAIL}', 'authenticated', 'authenticated', false from unnest(us) u; insert into mahjong.accounts (user_id) select u from unnest(us) u on conflict (user_id) do nothing;
  insert into auth.sessions (id, user_id) values (ss[1], us[1]);
  ${undo('s', `delete from mahjong.limits where kind like 'create:%' or kind like 'join:%';
    ${asWho(1)}
    ${T('made', `public.mj_room_create(gen_random_uuid(), ${lit(NB)}, ${lit(PASS)}, ${jb(R4)}, jsonb_build_object('url_token_hash', md5(random()::text) || md5(random()::text)))`)}
    ra := (r->>'room_id')::uuid;
    ${W('b', BASE)}
    ${ROW('lg0', LGQ)} ${ROW('s1_0', SSQ(S1))} ${TALL('t0')}
    -- league_create の門
    ${W('cb_p3', [lc(U(), 'x', R4, R3, R3)])}
    ${W('cb_main', [lc(U(), 'x', R4, R3, R4b)])}
    ${W('cb_alt', [lc(U(), 'x', R3, R4y, R4yb)])}
    ${W('cb_y3main', [lc(U(), 'x', R4y, R3, R4yb)])}
    ${undo('cok', `${W('c_ok3', [lc(LQ, 'リQ', R3, R4y, R4)])} ${W('c_ok4y', [lc(U(), 'リY', R4y, R3, R4)])}`)}
    ${W('c_noalt', [lc(U(), 'リN', R4, null, R4y)])}
    -- table_add の門
    ${W('tb_both', [ta(U(), S1, 'x', { alt: true, alt2: true })])}
    ${W('tb_nol', [ta(U(), SP, 'x', { alt2: true })])}
    ${W('tb_str', [ta(U(), S1, 'x', { alt2: 'yes' })])}
    ${W('tb_null', [ta(U(), SP, 'x', { alt2: null })])}
    -- 1 alt2 だけ替える（新しい画面は rules と rules_alt も今のまま送る）
    ${W('e1', [ls(1, { rules: R4, rules_alt: R3, rules_alt2: R4yb })])} ${ROW('e1_lg', LGQ)} ${ROW('e1_s1', SSQ(S1))} ${TALL('e1')}
    ${undo('d2u', `update mahjong.sessions x set voided = true where x.id = '${S1}';
      ${W('d2', [{ op: 'session_add', session_id: S2, date: '2026-12-09', rate: null, league_id: LX }])} ${ROW('d2_s2', SSQ(S2))}`)}
    -- 2 主だけ
    ${W('e2', [ls(2, { rules: R4b, rules_alt: R3, rules_alt2: R4yb })])} ${ROW('e2_lg', LGQ)} ${TALL('e2')}
    -- 3 alt だけ
    ${W('e3', [ls(3, { rules: R4b, rules_alt: R3b, rules_alt2: R4yb })])} ${ROW('e3_lg', LGQ)} ${TALL('e3')}
    -- 4 古い画面（rules_alt2 の鍵なし）
    ${W('o_main', [ls(4, { rules: R4c, rules_alt: R3b })])}
    ${W('o_name', [ls(4, { name: 'リX2' })])} ${ROW('o_lg', LGQ)}
    -- 5 種の門（save）
    ${W('k_main', [ls(5, { rules_alt2: R4c })])} ${W('k_p3', [ls(5, { rules_alt2: R3b })])}
    ${W('k_mainy3', [ls(5, { rules: R4yb, rules_alt: R3b })])}
    -- 6 何も変えない
    ${W('e6', [ls(5, { rules: R4b, rules_alt: R3b, rules_alt2: R4yb })])} ${ROW('e6_lg', LGQ)}
    -- 読み
    ${RD('rd_room', 'room', 'null::jsonb')} ${RD('rd_lg', 'league', `jsonb_build_object('league_id', '${LX}')`)}
    -- 7 alt2 を外す
    ${W('e7', [ls(5, { rules_alt2: null })])} ${ROW('e7_lg', LGQ)} ${ROW('e7_s1', SSQ(S1))} ${TALL('e7')}
    ${W('e7_ta', [ta(U(), S1, 'x', { alt2: true })])}`)}
  raise exception 'MJRESULT%', res::text;
end ${q('lx')};`;

async function runA(prefix) {
  const { text } = await mq(mkSql(prefix));
  let msg = text; try { msg = JSON.parse(text).message || text; } catch (_) { /* 字 */ }
  const at = msg.indexOf('MJRESULT');
  if (at < 0) return { err: msg.slice(0, 800) };
  try { return { out: JSON.parse(msg.slice(at + 8).split(String.fromCharCode(10))[0]) }; } catch (e) { return { err: '結果が読めない ' + e.message }; }
}

const atOf = (x) => x?.at || x?.what;
const isBad = (x, at) => x?.ok === false && x?.err === 'bad' && atOf(x) === at;
const okW = (x) => x?.ok === true;
const lgOf = (x, id) => (Array.isArray(x?.leagues) ? x.leagues : x?.league ? [x.league] : []).find((l) => l?.league_id === id);
const same = (a, b) => J(a) === J(b);
// 卓の今（鎖の最後）が区切られていないか（last＝元の卓のまま・n 本）
const kept = (t, n) => t?.n === n;

function check(o) {
  const L = [];
  const ok = (n, c, info) => L.push([n, !!c, info]);
  const errs = Object.keys(o).filter((k) => k.endsWith('_err'));
  ok('塊の中で思わぬ例外が無い', errs.length === 0, errs.map((k) => k + '=' + o[k]).join(' / '));
  const raised = Object.keys(o).filter((k) => o[k] && typeof o[k] === 'object' && 'raised' in o[k]);
  ok('呼びが例外を投げていない', raised.length === 0, raised.map((k) => k + '=' + o[k].raised).join(' / '));
  ok('台：部屋・名簿・リーグ（主4・alt3・alt2 4人3打ち）・日・卓5（途中替え2）', o.made?.room_id && okW(o.b), J(o.b).slice(0, 600));
  ok('C1 作る＝リーグに alt2（版1・yon3）', o.lg0?.a2 === true && o.lg0?.rvb === 1 && o.lg0?.b?.yon3 === true && o.lg0?.b?.players === 4, J(o.lg0));
  ok('C2 session_add が alt2 の版を写す', o.s1_0?.a2 === true && o.s1_0?.rvb === 1, J(o.s1_0));
  ok('C3 卓：TB（alt2）＝4人・yon3／TA＝3人／TM＝4人・yon3 なし', o.t0_tb?.p === 4 && o.t0_tb?.y3 === true && o.t0_ta?.p === 3 && o.t0_tm?.p === 4 && o.t0_tm?.y3 === false, J([o.t0_tb, o.t0_ta, o.t0_tm]));
  ok('C3 途中替え：TC＝4人のウマ違い・TD＝4人3打ち（鎖2本）', o.t0_tc?.n === 2 && o.t0_tc?.y3 === false && o.t0_td?.n === 2 && o.t0_td?.y3 === true, J([o.t0_tc, o.t0_td]));
  ok('G1 作る：rules_alt2 が3人 → bad at rules_alt2', isBad(o.cb_p3, 'rules_alt2'), J(o.cb_p3));
  ok('G1 作る：rules_alt2 が主と同じ種（4人）→ bad at rules_alt2', isBad(o.cb_main, 'rules_alt2'), J(o.cb_main));
  ok('G1 作る：主3人・rules_alt2 が alt と同じ種（4人3打ち）→ bad at rules_alt2', isBad(o.cb_alt, 'rules_alt2'), J(o.cb_alt));
  ok('G1 作る：主 4人3打ち・rules_alt2 も 4人3打ち → bad at rules_alt2', isBad(o.cb_y3main, 'rules_alt2'), J(o.cb_y3main));
  ok('G2 作る：主3人＋alt 4人3打ち＋alt2 4人／主 4人3打ち＋alt 3人＋alt2 4人 → ok', okW(o.c_ok3) && okW(o.c_ok4y), J([o.c_ok3, o.c_ok4y]));
  ok('G2 作る：alt なしで alt2 だけ → ok', okW(o.c_noalt), J(o.c_noalt));
  ok('G3 table_add：alt と alt2 の両方 true → bad at alt2', isBad(o.tb_both, 'alt2'), J(o.tb_both));
  ok('G3 table_add：alt2 の無いリーグの日に alt2 true → bad at alt2', isBad(o.tb_nol, 'alt2'), J(o.tb_nol));
  ok('G3 table_add：alt2 が字 → bad at alt2／null は ok', isBad(o.tb_str, 'alt2') && okW(o.tb_null), J([o.tb_str, o.tb_null]));
  ok('E1 alt2 だけの save → ok・リーグ版2・alt2 版2・主と alt は版1', okW(o.e1) && o.e1?.results?.[0]?.v === 2 && o.e1_lg?.v === 2 && o.e1_lg?.rvb === 2 && o.e1_lg?.rv === 1 && o.e1_lg?.rva === 1, J([o.e1, o.e1_lg]));
  ok('E1 締めていない日 S1 に届く（alt2 版2・新しいウマ）', o.e1_s1?.rvb === 2 && same(o.e1_s1?.b_uma, R4yb.uma), J(o.e1_s1));
  ok('E1 4人3打ちの卓だけ区切る：TB（alt2）と途中で 4人3打ちにした TD＝新しいウマ', o.e1_tb?.n === 2 && same(o.e1_tb?.uma, R4yb.uma) && o.e1_td?.n === 3 && same(o.e1_td?.uma, R4yb.uma), J([o.e1_tb, o.e1_td]));
  ok('E1 4人の卓 TM・途中で替えた4人卓 TC・3人卓 TA は触らない（止め1）', kept(o.e1_tm, 1) && kept(o.e1_tc, 2) && same(o.e1_tc?.uma, R4t.uma) && kept(o.e1_ta, 1), J([o.e1_tm, o.e1_tc, o.e1_ta]));
  ok('D2 後の日の session_add は alt2 版2 を写す', o.d2_s2?.a2 === true && o.d2_s2?.rvb === 2, J(o.d2_s2));
  ok('E2 主だけ → 4人の卓（TM・TC）を区切る・TA・TB・TD は触らない', okW(o.e2) && o.e2_lg?.rv > o.e1_lg?.rv && o.e2_tm?.n === 2 && same(o.e2_tm?.uma, R4b.uma) && o.e2_tc?.n === 3 && same(o.e2_tc?.uma, R4b.uma)
    && kept(o.e2_ta, 1) && kept(o.e2_tb, 2) && kept(o.e2_td, 3), J([o.e2_tm, o.e2_tc, o.e2_ta, o.e2_tb, o.e2_td]));
  ok('E3 alt だけ → 3人卓 TA だけ区切る', okW(o.e3) && o.e3_lg?.rva === 2 && o.e3_ta?.n === 2 && same(o.e3_ta?.uma, R3b.uma) && kept(o.e3_tm, 2) && kept(o.e3_tb, 2) && kept(o.e3_tc, 3) && kept(o.e3_td, 3),
    J([o.e3, o.e3_lg, o.e3_ta, o.e3_tm, o.e3_tb]));
  ok('S4 古い画面（rules_alt2 の鍵なし）で主を替える → bad at rules_alt2', isBad(o.o_main, 'rules_alt2'), J(o.o_main));
  ok('S4 古い画面で名前だけ → ok・alt2 はそのまま', okW(o.o_name) && o.o_lg?.a2 === true && o.o_lg?.rvb === 2 && o.o_lg?.v === 5, J([o.o_name, o.o_lg]));
  ok('K1 save：rules_alt2 が主と同じ種 → bad／3人 → bad at rules_alt2', isBad(o.k_main, 'rules_alt2') && isBad(o.k_p3, 'rules_alt2'), J([o.k_main, o.k_p3]));
  ok('K1 save：主を 4人3打ちに替え alt2（4人3打ち）はそのまま（鍵なし）→ bad at rules_alt2', isBad(o.k_mainy3, 'rules_alt2'), J(o.k_mainy3));
  ok('E6 何も変えない save → ok・版5 のまま', okW(o.e6) && o.e6?.results?.[0]?.v === 5 && o.e6_lg?.v === 5, J([o.e6, o.e6_lg]));
  ok('R1 mj_read room のリーグに rules_alt2（4人3打ち）', lgOf(o.rd_room, LX)?.rules_alt2?.yon3 === true, J(lgOf(o.rd_room, LX) || o.rd_room).slice(0, 400));
  ok('R2 mj_read league に rules_alt2・日（S1）にも rules_alt2', lgOf(o.rd_lg, LX)?.rules_alt2?.yon3 === true
    && (o.rd_lg?.days || []).some((d) => d.session_id === S1 && d.rules_alt2?.yon3 === true), J([lgOf(o.rd_lg, LX)?.rules_alt2, o.rd_lg?.days]).slice(0, 500));
  ok('E7 alt2 を外す → リーグも締めていない日も alt2 null', okW(o.e7) && o.e7_lg?.a2 === false && o.e7_lg?.rvb === null && o.e7_s1?.a2 === false && o.e7_s1?.rvb === null, J([o.e7, o.e7_lg, o.e7_s1]));
  ok('E7 外しても卓は触らない（TB・TD はそのまま）', kept(o.e7_tb, 2) && kept(o.e7_td, 3) && kept(o.e7_tm, 2), J([o.e7_tb, o.e7_td]));
  ok('E7 外した後の table_add alt2 → bad at alt2', isBad(o.e7_ta, 'alt2'), J(o.e7_ta));
  return L;
}

/* ── --waza ── */
const SCHEMA = fs.readFileSync(path.join(ROOT, 'supabase/schema.sql'), 'utf8').replace(/\r\n/g, '\n');
const fnText = (name) => {
  const a = SCHEMA.indexOf(`create or replace function ${name}(`);
  const b = SCHEMA.indexOf('$fn$;', SCHEMA.indexOf('$fn$', a) + 4);
  if (a < 0 || b < 0) throw new Error('関数が見つからない: ' + name);
  return SCHEMA.slice(a, b + '$fn$;'.length);
};
const brk = (fn, pairs) => {
  let t = fnText(fn);
  for (const [from, to] of pairs) { if (!t.includes(from)) throw new Error(`壊す字が無い（${fn}）: ${from.slice(0, 80)}`); t = t.split(from).join(to); }
  return t;
};
const OP = 'mahjong_private.mj_w_op';
const WZ = [
  ['Z1 alt2 だけの変更で届けない（届けの門から alt2 を外す）', () => brk(OP, [["\n       or (v_idb, v_rvb) is distinct from (g.rule_set_id_alt2, g.rule_version_alt2) then", ' then']]), ['E1 締めていない日', 'E1 4人3打ちの卓だけ']],
  ['Z2 区切りの場所を人数で選ぶ（種で選ばない）', () => brk(OP, [["when v_j5 is not null and mahjong_private.mj_kind(r.rules) = mahjong_private.mj_kind(v_j5)", "when v_j5 is not null and r.rules ->> 'players' = v_j5 ->> 'players'"],
    ["case when mahjong_private.mj_kind(r.rules) = mahjong_private.mj_kind(v_rules) and", "case when r.rules ->> 'players' = v_rules ->> 'players' and"]]), ['E1 4人の卓 TM']],
  ['Z3 古い画面の止め4を外す', () => brk(OP, [["    if not v_alt2 and g.rule_set_id_alt2 is not null and v_rules is not null", "    if false and not v_alt2 and g.rule_set_id_alt2 is not null and v_rules is not null"]]), ['S4 古い画面（rules_alt2 の鍵なし）で主']],
  ['Z4 作る時の種の門を外す', () => brk(OP, [["         or mahjong_private.mj_kind(v_rb) = mahjong_private.mj_kind(v_rules)\n", '']]), ['G1 作る：rules_alt2 が主と同じ種', 'G1 作る：主 4人3打ち']],
  ['Z5 table_add の両方 true を通す', () => brk(OP, [['if v_b and (v_alt or s.league_id is null', 'if v_b and (s.league_id is null']]), ['G3 table_add：alt と alt2 の両方']],
  ['Z6 session_add で alt2 を写さない', () => brk(OP, [['s.rule_set_id_alt, s.rule_version_alt, s.rule_set_id_alt2, s.rule_version_alt2, pg_catalog.clock_timestamp()', 's.rule_set_id_alt, s.rule_version_alt, null, null, pg_catalog.clock_timestamp()']]), ['C2', 'D2']],
  ['Z7 何も変えない比べから alt2 を外す（alt2 だけの save が made 0）', () => brk(OP, [["              else pg_catalog.jsonb_build_object('rule_set_id_alt2', v_idb, 'rule_version_alt2', v_rvb) end;", "              else pg_catalog.jsonb_build_object('rule_set_id_alt2', g.rule_set_id_alt2, 'rule_version_alt2', g.rule_version_alt2) end;"]]), ['E1 alt2 だけの save']],
];

let pass = 0, fail = 0;
const say = (name, c, info) => { if (c) { pass++; console.log('  ✓ ' + name); } else { fail++; console.log('  ✗ ' + name + (info ? ' — ' + String(info).slice(0, 900) : '')); } };
const leftCheck = async () => {
  const { text } = await mq(`select (select count(*)::int from auth.users where email like '%@${MAIL}') as u, (select count(*)::int from mahjong.rooms where name like '${NB}%') as r`);
  let j = null; try { j = JSON.parse(text)[0]; } catch (_) { /* 字 */ }
  say('倉庫に試しの人・部屋が残っていない', j && j.u === 0 && j.r === 0, text.slice(0, 200));
};

const only = process.env.MJ_WAZA_ONLY;
if (!WAZA) {
  const r = await runA('');
  if (r.err) say('塊が回った', false, r.err);
  else for (const [n, c, info] of check(r.out)) say(n, c, info);
  await leftCheck();
  console.log(`\nlgmix: ${pass} passed, ${fail} failed`);
  process.exitCode = fail ? 1 : 0;
} else {
  const r0 = await runA('');
  const L0 = r0.err ? null : check(r0.out);
  if (!L0 || L0.some(([, c]) => !c)) {
    console.log('★中止★ 壊す前の素の回りが緑でない＝--waza は数えない: ' + (r0.err || L0.filter(([, c]) => !c).map(([n]) => n).join(' ／ ')));
    process.exitCode = 1;
  } else {
    console.log(`  素の回り：${L0.length} passed, 0 failed（緑）`);
    let red = 0, n = 0;
    for (const [name, mk, wants] of WZ) {
      if (only && !name.includes(only)) continue;
      n++;
      const rr = await runA(mk());
      const L = rr.err ? null : check(rr.out);
      const hit = L && L.filter(([nm, c]) => !c && wants.some((w) => nm.startsWith(w)));
      const good = !!hit && hit.length > 0;
      if (good) red++;
      console.log(`  ${good ? '✓' : '✗'} ${name} → ${rr.err ? '塊が落ちた ' + rr.err.slice(0, 200) : hit.length ? '赤：' + hit.map(([nm]) => nm).join(' ／ ') : '狙いが赤にならない（他の赤：' + L.filter(([, c]) => !c).map(([nm, , i]) => nm + ' ' + String(i).slice(0, 200)).join(' ／ ') + '）'}`);
    }
    await leftCheck();
    console.log(`\nlgmix --waza: ${red}/${n} 狙いが赤になった`);
    process.exitCode = red === n && fail === 0 ? 0 : 1;
  }
}
