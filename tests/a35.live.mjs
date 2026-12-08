/* a35.live.mjs — ★A35（a35_sadame v1.1 §1）リーグの日の途中でルールを変える（table_rules）を本物のテスト倉庫で叩く★（手元・鍵が要る＝tests-no-ci.json）
 *   リーグの日＝役は L（mj_w_t の mj_w_role）・持ち主でも管でも L でなければ mj_role need L・取り消したリーグは bad at league
 *   締めた日（settle_snap）＝err settled（送り直しは ok）・終わった半荘の rules_snapshot とリーグの今の版は変わらない・リーグの日は account_rules に覚えない
 *   ふつうの部屋の日（KENGEN v4）＝nyu も kan も ok で覚える
 * 全部を1つの塊の中で書いて戻す（倉庫に何も残さない・最後に残りを数える）。
 * --waza：倉庫の関数をわざと壊して、狙った行が赤になるか（壊した物は塊の初めに当てる＝塊ごと戻る）
 * 使い方: node tests/a35.live.mjs [--waza]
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
const MAIL = 'mj-a35.invalid';
const NB = 'a35' + crypto.randomBytes(3).toString('hex');
const PASS = '2741';
const EP = `floor(extract(epoch from now()))`;
const asWho = (i) => `perform set_config('request.jwt.claims', jsonb_build_object('sub', us[${i}], 'session_id', ss[${i}], 'role', 'authenticated', 'amr', jsonb_build_array(jsonb_build_object('method', 'password', 'timestamp', ${EP} - 5)))::text, true);`;
const RS = `delete from mahjong.limits where kind like 'write:%';`;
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

const full = (o) => { const x = rulesOk(o); if (!x.ok) throw new Error('ルール ' + J(x)); return x.rules; };
const R4 = full({ ...defaultRules(4), rate: 100 });
const R2 = full({ ...R4, uma: [40, 20, -20, -40] });
const R3 = full({ ...defaultRules(3), rate: 100 });
const R4b = full({ ...R4, uma: [50, 10, -10, -50] });
const M = [U(), U(), U(), U()];
const L1 = U(), S1 = U(), S2 = U(), T1 = U(), T2 = U(), T3 = U(), T4 = U(), T5 = U(), T6 = U(), H1 = U();
const BASE = [
  ...M.map((id, i) => ({ op: 'member_add', member_id: id, name: '山田鈴木佐藤高橋'.slice(i * 2, i * 2 + 2) })),
  { op: 'league_create', league_id: L1, name: 'L 本', date_from: '2026-11-01', date_to: null, players_main: 4, rules: { players: 4, rate: 100 } },
  { op: 'session_add', session_id: S1, date: '2026-11-20', rate: null, league_id: L1 },
  { op: 'table_add', table_id: T1, session_id: S1, label: '卓1' },
  { op: 'table_seats', table_id: T1, seats: M },
  { op: 'hanchan_start', hanchan_id: H1, table_id: T1, seats: M, cells: [40000, 30000, 20000, 10000] },
  { op: 'session_add', session_id: S2, date: '2026-11-21', rate: 100 },
  { op: 'table_add', table_id: T3, session_id: S2, label: '卓1' },
  { op: 'table_seats', table_id: T3, seats: M },
];
const tr = (tid, nid, rules) => ({ op: 'table_rules', table_id: tid, new_table_id: nid, rules });
const SNAP = { op: 'settle_snap', session_id: S1, rev: 1, content: { ten: {}, pay: [] }, used: {}, missing: [] };
const AR = (i) => `select count(*)::int from mahjong.account_rules a where a.user_id = us[${i}]`;
const TB = (tid) => `select jsonb_build_object('next', t.next_table_id, 'players', t.players, 'seats', t.seats, 'uma', r.rules -> 'uma') from mahjong.tables t join mahjong.rule_sets r on r.id = t.rule_set_id and r.version = t.rule_version where t.id = '${tid}'`;
const LV = `select g.rule_version from mahjong.leagues g where g.id = '${L1}'`;
const H1U = `select h.rules_snapshot -> 'uma' from mahjong.hanchans h where h.id = '${H1}'`;

/* ── §6（a35_sadame v1.5）league_save が開いている開催日に届く ── 別の部屋・人1人（持ち主＝管＝L）
 *   S4＝取り消した日（T11）／S5＝締めた日（T10）／S6＝開いている日（T7＝4人・主・H2 終わった半荘／T8＝3人・alt・H3）
 *   重み：L3 の日に卓を SQL で n 本（各卓 chip ±1・shugi ±1 を2人）＝side＝1＋2n（v1.7：枚の履歴なし）・ur1m＝1＋least(100, ceil(side/10)) */
const M6 = [U(), U(), U(), U()];
const L2 = U(), L3 = U(), S4 = U(), S5 = U(), S6 = U(), S8 = U(), T7 = U(), T8 = U(), T10 = U(), T11 = U(), H2 = U(), H3 = U(), G6 = U();
// §6 の主はチップを使う（chip_pt10 10）＝extra_add の chip が通る
const R6 = full({ ...R4, chip_pt10: 10 });
const R6b = full({ ...R6, uma: [50, 10, -10, -50] });
const R4c = full({ ...R6b, rate: 50 });
const R4d = full({ ...R4c, chip_pt10: 20 });
const lsv6 = (v, f) => ({ op: 'league_save', league_id: L2, base_version: v, ...f });
// ⑨ v1.9（a35_sadame 6-11・6-14・6-15）：枚はその場で移す・table_rules だけ枚の履歴・FK の代わりの trigger 3つ
const R4e = full({ ...R4c, uma: [30, 10, -10, -30] });
const R4f = full({ ...R4c, uma: [20, 10, -10, -20] });
const Z1 = U(), GZ1 = U(), GZ2 = U();
// 履歴の group_id は mj_write の中の乱数（op_id でない）＝枚の行は op と row_key の table_id（前の卓・続きの卓）で数える
const XH = (op, aSql, bSql) => `select count(*)::int from mahjong.history h where h.room_id = ra and h.tbl = 'extras' and h.op = '${op}' and (h.row_key ->> 'table_id')::uuid in ((${aSql}), (${bSql}))`;
const XV = (idSql) => `select jsonb_build_object('n', count(*)::int, 'v1', (count(*) filter (where e.version = 1))::int, 'sum', coalesce(sum(e.value), 0)::int) from mahjong.extras e where e.table_id = (${idSql})`;
const Z7SQL = "select jsonb_build_object('fk', (select count(*)::int from pg_catalog.pg_constraint c where c.contype = 'f' and c.conrelid = 'mahjong.extras'::regclass and c.confrelid = 'mahjong.tables'::regclass),"
  + " 'trg', (select count(*)::int from pg_catalog.pg_trigger g where (g.tgname::text, g.tgrelid, g.tgtype, g.tgfoid, coalesce(g.tgnewtable::text, ''), coalesce(g.tgoldtable::text, '')) in ("
  + " ('mj_x_tbl_ins', 'mahjong.extras'::regclass, 4::smallint, 'mahjong_private.mj_x_tbl_chk'::regproc::oid, 'nt', ''),"
  + " ('mj_x_tbl_upd', 'mahjong.extras'::regclass, 16::smallint, 'mahjong_private.mj_x_tbl_chk'::regproc::oid, 'nt', ''),"
  + " ('mj_t_del_x', 'mahjong.tables'::regclass, 8::smallint, 'mahjong_private.mj_t_del_x'::regproc::oid, '', 'ot'))),"
  + " 'ks', pg_catalog.pg_get_functiondef('mahjong_private.mj_x_tbl_chk'::regproc) ~* 'for[[:space:]]+key[[:space:]]+share',"
  + " 'notin', pg_catalog.pg_get_functiondef('mahjong_private.mj_x_tbl_chk'::regproc) ~* 'not[[:space:]]+in[[:space:]]*[(]')";
const TRY = (key, stmt) => `begin ${stmt} res := res || jsonb_build_object('${key}', 'accepted'); exception when others then res := res || jsonb_build_object('${key}', sqlstate || ' ' || sqlerrm); end;`;
const C6A = [
  ...M6.map((id, i) => ({ op: 'member_add', member_id: id, name: '東南西北'.slice(i, i + 1) + '人' })),
  { op: 'league_create', league_id: L2, name: 'L 六', date_from: '2026-11-01', date_to: null, players_main: 4, rules: R6, rules_alt: R3 },
  { op: 'session_add', session_id: S4, date: '2026-11-18', rate: null, league_id: L2 },
  { op: 'table_add', table_id: T11, session_id: S4, label: '卓消' },
];
const C6B = [
  { op: 'session_add', session_id: S5, date: '2026-11-19', rate: null, league_id: L2 },
  { op: 'table_add', table_id: T10, session_id: S5, label: '卓締' },
  { op: 'settle_snap', session_id: S5, rev: 1, content: { ten: {}, pay: [] }, used: {}, missing: [] },
];
const C6C = [
  { op: 'session_add', session_id: S6, date: '2026-11-20', rate: null, league_id: L2 },
  { op: 'table_add', table_id: T7, session_id: S6, label: '卓4' },
  { op: 'table_seats', table_id: T7, seats: M6 },
  { op: 'hanchan_start', hanchan_id: H2, table_id: T7, seats: M6, cells: [40000, 30000, 20000, 10000] },
  { op: 'table_add', table_id: T8, session_id: S6, label: '卓3', alt: true },
  { op: 'table_seats', table_id: T8, seats: M6.slice(0, 3) },
  { op: 'hanchan_start', hanchan_id: H3, table_id: T8, seats: M6.slice(0, 3), cells: [45000, 35000, 25000] },
];
// 卓の中身（鎖の最後は CL）・開催日・ur1m
const TT = (idSql) => `select jsonb_build_object('id', t.id, 'next', t.next_table_id, 'same', t.split_same, 'mode', t.rate_mode, 'rate', t.rate, 'p', t.players,
  'eff', case t.rate_mode when 'num' then t.rate when 'none' then null else s.rate end, 'uma', r.rules -> 'uma', 'chip', r.rules -> 'chip_pt10',
  'nx', (select count(*)::int from mahjong.extras e where e.table_id = t.id)) from mahjong.tables t join mahjong.sessions s on s.id = t.session_id
  join mahjong.rule_sets r on r.id = t.rule_set_id and r.version = t.rule_version where t.id = (${idSql})`;
const ID = (tid) => `'${tid}'::uuid`;
const CL = (tid) => `select x.id from mahjong.tables x where coalesce(x.chain_head, x.id) = '${tid}' and x.next_table_id is null`;
const SS6 = (sid) => `select jsonb_build_object('rv', s.rule_version, 'rate', s.rate, 'alt', s.rule_set_id_alt is not null, 'rva', s.rule_version_alt,
  'lv', g.rule_version, 'lva', g.rule_version_alt, 'gv', g.version) from mahjong.sessions s join mahjong.leagues g on g.id = s.league_id where s.id = '${sid}'`;
const NT = (sid) => `select count(*)::int from mahjong.tables where session_id = '${sid}'`;
const UR = `select coalesce(sum(l.count), 0)::int from mahjong.limits l where l.kind = 'write:ur1m' and l.key = ra::text || ':' || us[1]::text`;
const HU = (hid) => `select h.rules_snapshot from mahjong.hanchans h where h.id = '${hid}'`;
// 鎖の最後の卓（res に取った id）へ extra_add＝JS では id が分からない
const XA = (key, idKey, adds) => `${RS} ${T(key, `public.mj_write(ra, gen_random_uuid(), jsonb_build_array(${adds.map(([m, a]) => `jsonb_build_object('op', 'extra_add', 'table_id', res ->> '${idKey}', 'member_id', '${m}', 'kind', 'chip', 'add', ${a})`).join(', ')}))`)}`;
const WG = (key, gid, ops) => `${RS} ${T(key, `public.mj_write(ra, '${gid}', ${jb(ops)})`)}`;
// L3 の日に n 卓（SQL）＋各卓 chip・shugi を ±1 で2人 → league_save（主の uma だけ）＝ok・ur1m・かかった ms
const big = (key, n) => undo(key, `${W(key + 'a', [{ op: 'league_create', league_id: L3, name: 'L 重', date_from: '2026-11-01', date_to: null, players_main: 4, rules: R4 },
    { op: 'session_add', session_id: S8, date: '2026-11-20', rate: null, league_id: L3 }])}
    insert into mahjong.tables (room_id, session_id, label, players, rule_set_id, rule_version)
      select ra, '${S8}', 'x' || k, 4, s.rule_set_id, s.rule_version from mahjong.sessions s, generate_series(1, ${n}) k where s.id = '${S8}';
    insert into mahjong.extras (table_id, member_id, kind, value) select t.id, m.id, q.kind, m.v from mahjong.tables t
      cross join (values ('${M6[0]}'::uuid, 1), ('${M6[1]}'::uuid, -1)) m(id, v) cross join (values ('chip'), ('shugi')) q(kind) where t.session_id = '${S8}';
    t0 := clock_timestamp();
    ${W(key, [{ op: 'league_save', league_id: L3, base_version: 1, rules: R4b }])}
    ${ROW(key + '_ms', `(extract(epoch from clock_timestamp() - t0) * 1000)::int`)}
    ${ROW(key + '_ur', UR)} ${ROW(key + '_n', `select count(*)::int from mahjong.tables where session_id = '${S8}' and next_table_id is null and chain_no = 1 and rule_version = (select rule_version from mahjong.sessions where id = '${S8}')`)}`);
const mk6Sql = (prefix = '', bigs = true) => `do ${q('a36')} declare res jsonb := '{}'; r jsonb; i int; ra uuid; t0 timestamptz;
  us uuid[] := '{}'; ss uuid[] := '{}';
begin
  ${prefix}
  us := us || gen_random_uuid(); ss := ss || gen_random_uuid();
  insert into auth.users (id, email, aud, role, is_anonymous) select u, u::text || '@${MAIL}', 'authenticated', 'authenticated', false from unnest(us) u; insert into mahjong.accounts (user_id) select u from unnest(us) u on conflict (user_id) do nothing;
  insert into auth.sessions (id, user_id) values (ss[1], us[1]);
  ${undo('s6', `delete from mahjong.limits where kind like 'create:%' or kind like 'join:%';
    ${asWho(1)}
    ${T('m6', `public.mj_room_create(gen_random_uuid(), ${lit(NB + 'b')}, ${lit(PASS)}, ${jb(R4)}, jsonb_build_object('url_token_hash', md5(random()::text) || md5(random()::text)))`)}
    ra := (r->>'room_id')::uuid;
    ${W('c6a', C6A)}
    update mahjong.sessions x set voided = true where x.id = '${S4}';
    ${W('c6b', C6B)} ${W('c6c', C6C)}
    ${ROW('h2_0', HU(H2))} ${ROW('h3_0', HU(H3))} ${ROW('t10_0', TT(ID(T10)))} ${ROW('ss5_0', SS6(S5))} ${ROW('ss4_0', SS6(S4))}
    -- ふつうの組（side なし）＝重みは今のまま（行5＝5）
    ${W('pg', [1, 2, 3, 4, 5].map((k) => ({ op: 'member_add', member_id: U(), name: '重' + k })))} ${ROW('pg_ur', UR)}
    -- e1 名前だけ＝開催日は変えない
    ${W('e1', [lsv6(1, { name: 'L 六b' })])} ${ROW('e1_nt', NT(S6))} ${ROW('e1_ss', SS6(S6))} ${ROW('e1_ur', UR)}
    -- e2 主のウマだけ＝4人の卓を区切る・3人は触らない・送り直しは2回区切らない
    ${WG('e2', G6, [lsv6(2, { rules: R6b })])} ${ROW('e2_ur', UR)}
    ${ROW('e2_t7', TT(ID(T7)))} ${ROW('e2_cl', TT(CL(T7)))} ${ROW('e2_t8', TT(ID(T8)))} ${ROW('e2_ss', SS6(S6))} ${ROW('e2_nt', NT(S6))}
    ${ROW('e2_h2', HU(H2))} ${ROW('e2_h3', HU(H3))} ${ROW('e2_t10', TT(ID(T10)))} ${ROW('e2_t11', TT(ID(T11)))} ${ROW('e2_ss5', SS6(S5))} ${ROW('e2_ss4', SS6(S4))}
    ${WG('e2r', G6, [lsv6(2, { rules: R6b })])} ${ROW('e2r_nt', NT(S6))}
    -- チップ（合計0）を鎖の最後へ
    ${ROW('x_id', CL(T7))} ${XA('x1', 'x_id', [[M6[0], 2], [M6[1], -2]])} ${ROW('x1_cl', TT(CL(T7)))}
    -- e3 レート 100→50（7つの鍵は同じ）＝前の卓は 100 に留める・区切りは split_same 偽でチップは前の卓
    ${W('e3', [lsv6(3, { rules: R4c })])}
    ${ROW('e3_t7', TT(ID(T7)))} ${ROW('e3_x', TT(`(res ->> 'x_id')::uuid`))} ${ROW('e3_cl', TT(CL(T7)))} ${ROW('e3_t8', TT(ID(T8)))} ${ROW('e3_ss', SS6(S6))}
    ${ROW('e3_t10', TT(ID(T10)))} ${ROW('e3_ss5', SS6(S5))} ${ROW('e3_h2', HU(H2))}
    -- e4 alt を外す＝3人の卓は触らない
    ${W('e4', [lsv6(4, { rules_alt: null })])} ${ROW('e4_t8', TT(ID(T8)))} ${ROW('e4_ss', SS6(S6))}
    -- e5（§7 v2.1）合計0でないチップ＋チップの鍵を替える＝止めない・枚は前の卓に残る（移さない・履歴0）・前の卓は extra_set で直せる（undo＝後の段は前の状態のまま）
    ${ROW('y_id', CL(T7))} ${XA('x2', 'y_id', [[M6[2], 1]])} ${ROW('e5_nt0', NT(S6))}
    ${undo('e5u', `${ROW('e5_x0', XV("(res ->> 'y_id')::uuid"))}
      ${W('e5', [lsv6(5, { rules: R4d })])} ${ROW('e5_nt', NT(S6))} ${ROW('e5_t', TT("(res ->> 'y_id')::uuid"))} ${ROW('e5_old', XV("(res ->> 'y_id')::uuid"))} ${ROW('e5_new', XV(CL(T7)))}
      ${ROW('e5_h', XH('league_save', "(res ->> 'y_id')::uuid", CL(T7)))}
      ${RS} ${T('e5f', `public.mj_write(ra, gen_random_uuid(), jsonb_build_array(jsonb_build_object('op', 'extra_set', 'table_id', res ->> 'y_id', 'member_id', '${M6[2]}', 'kind', 'chip', 'value', 0,
        'base_version', (select e.version from mahjong.extras e where e.table_id = (res ->> 'y_id')::uuid and e.member_id = '${M6[2]}' and e.kind = 'chip'))))`)} ${ROW('e5f_old', XV("(res ->> 'y_id')::uuid"))}`)}
    ${ROW('e5_nt9', NT(S6))}
    -- ⑨ v1.9：table_rules（鍵同じ）＝枚をその場で移す・版1・枚の履歴あり／league_save（鍵同じ）＝移す・枚の履歴なし／trigger
    ${undo('v19', `${ROW('z_id', CL(T7))} ${XA('z1', 'z_id', [[M6[2], 1], [M6[3], -2]])} ${ROW('z0', XV("(res ->> 'z_id')::uuid"))}
      ${RS} ${T('z2', `public.mj_write(ra, '${GZ1}', jsonb_build_array(jsonb_build_object('op', 'table_rules', 'table_id', res ->> 'z_id', 'new_table_id', '${Z1}', 'rules', ${jb(R4e)})))`)}
      ${ROW('z2_h', XH('table_rules', "(res ->> 'z_id')::uuid", ID(Z1)))} ${ROW('z2_old', XV("(res ->> 'z_id')::uuid"))} ${ROW('z2_new', XV(ID(Z1)))} ${ROW('z2_t', TT(ID(Z1)))}
      ${WG('z3', GZ2, [lsv6(5, { rules: R4f })])} ${ROW('z3_h', XH('league_save', ID(Z1), CL(T7)))} ${ROW('z3_old', XV(ID(Z1)))} ${ROW('z3_cl', TT(CL(T7)))} ${ROW('z3_new', XV(CL(T7)))}
      ${TRY('z4', `insert into mahjong.extras (table_id, member_id, kind, value) values (gen_random_uuid(), '${M6[0]}', 'chip', 1);`)}
      ${TRY('z5', `update mahjong.extras e set table_id = gen_random_uuid() where e.table_id = (${CL(T7)});`)}
      ${ROW('z6_id', CL(T7))} delete from mahjong.tables x where x.id = (res ->> 'z6_id')::uuid; ${ROW('z6', XV("(res ->> 'z6_id')::uuid"))}
      ${ROW('z7', Z7SQL)}`)}
    -- 重み：12卓／150卓（各卓 chip・shugi）・時間：1000卓
    ${big('k12', 12)} ${big('k150', 150)} ${bigs ? big('k1000', 1000) : ''}`)}
  raise exception 'MJRESULT%', res::text;
end ${q('a36')};`;

// 人：1＝持ち主（台を作る・後で L でなくなる）／2＝nyu で L／3＝kan（L でない）／4＝nyu（L でない）
const mkSql = (prefix = '') => `do ${q('a35')} declare res jsonb := '{}'; r jsonb; i int; ra uuid;
  us uuid[] := '{}'; ss uuid[] := '{}';
begin
  ${prefix}
  for i in 1..4 loop us := us || gen_random_uuid(); ss := ss || gen_random_uuid(); end loop;
  insert into auth.users (id, email, aud, role, is_anonymous) select u, u::text || '@${MAIL}', 'authenticated', 'authenticated', false from unnest(us) u; insert into mahjong.accounts (user_id) select u from unnest(us) u on conflict (user_id) do nothing;
  insert into auth.sessions (id, user_id) select ss[k], us[k] from generate_series(1, 4) k;
  ${undo('s', `delete from mahjong.limits where kind like 'create:%' or kind like 'join:%';
    ${asWho(1)}
    ${T('made', `public.mj_room_create(gen_random_uuid(), ${lit(NB)}, ${lit(PASS)}, ${jb(R4)}, jsonb_build_object('url_token_hash', md5(random()::text) || md5(random()::text)))`)}
    ra := (r->>'room_id')::uuid;
    insert into mahjong.room_accounts (room_id, user_id, role, joined_via) values (ra, us[2], 'nyu', 'name'), (ra, us[3], 'kan', 'name'), (ra, us[4], 'nyu', 'name');
    ${W('b', BASE)}
    update mahjong.leagues g set owner_user_id = us[2] where g.id = '${L1}';
    ${ROW('lv0', LV)} ${ROW('h1_0', H1U)}
    delete from mahjong.account_rules a where a.user_id = any (us);
    -- ① リーグの日
    ${asWho(2)} ${W('a1', [tr(T1, T2, R2)])} ${ROW('a1_t1', TB(T1))} ${ROW('a1_t2', TB(T2))} ${ROW('a1_ar', AR(2))}
    ${ROW('a1_lv', LV)} ${ROW('a1_h1', H1U)}
    ${W('a2', [tr(T1, T2, R2)])}
    ${asWho(3)} ${W('a3', [tr(T2, T4, R4b)])}
    ${asWho(4)} ${W('a4', [tr(T2, T4, R4b)])}
    ${asWho(1)} ${W('a5', [tr(T2, T4, R4b)])}
    ${asWho(2)} ${W('a6', [tr(T2, T4, R3)])} ${ROW('a6_t4', TB(T4))} ${ROW('a6_ar', AR(2))}
    ${undo('vl', `update mahjong.leagues g set voided = true where g.id = '${L1}'; ${asWho(2)} ${W('v1', [tr(T4, T6, R4b)])}`)}
    -- ② ふつうの部屋の日（KENGEN v4＝nyu も ok・p2 と同じ卓なので undo で分ける）
    ${undo('p1u', `${asWho(4)} ${W('p1', [tr(T3, T5, R2)])} ${ROW('p1_ar', AR(4))}`)}
    ${asWho(3)} ${W('p2', [tr(T3, T5, R2)])} ${ROW('p2_ar', AR(3))}
    -- ③ 締めた後
    ${asWho(2)} ${W('sn', [SNAP])}
    ${W('s1', [tr(T4, T6, R4b)])} ${ROW('s1_t4', TB(T4))}
    ${W('s2', [tr(T2, T4, R3)])}`)}
  raise exception 'MJRESULT%', res::text;
end ${q('a35')};`;

async function runA(prefix, mk = mkSql) {
  const { text } = await mq(mk(prefix));
  let msg = text; try { msg = JSON.parse(text).message || text; } catch (_) { /* 字 */ }
  const at = msg.indexOf('MJRESULT');
  if (at < 0) return { err: msg.slice(0, 800) };
  try { return { out: JSON.parse(msg.slice(at + 8).split(String.fromCharCode(10))[0]) }; } catch (e) { return { err: '結果が読めない ' + e.message }; }
}

const isRole = (x, need) => x?.ok === false && x?.err === 'mj_role' && x?.need === need && x?.i === 0;
function check(o) {
  const L = [];
  const ok = (n, c, info) => L.push([n, !!c, info]);
  const errs = Object.keys(o).filter((k) => k.endsWith('_err'));
  ok('塊の中で思わぬ例外が無い', errs.length === 0, errs.map((k) => k + '=' + o[k]).join(' / '));
  const raised = Object.keys(o).filter((k) => o[k] && typeof o[k] === 'object' && 'raised' in o[k]);
  ok('呼びが例外を投げていない', raised.length === 0, raised.map((k) => k + '=' + o[k].raised).join(' / '));
  ok('台：部屋・人・リーグ（卓1・終わった半荘1）・ふつうの日（卓1）', o.made?.room_id && o.b?.ok === true, J([o.made, o.b]).slice(0, 400));
  ok('①リーグの日：L（nyu）がルールを変えられる＝続きの卓 T2（ウマが新しい）', o.a1?.ok === true && o.a1_t1?.next === T2 && J(o.a1_t2?.uma) === J(R2.uma), J([o.a1, o.a1_t1, o.a1_t2]).slice(0, 400));
  ok('①終わった半荘の rules_snapshot は変わらない・リーグの今の版も変わらない', o.h1_0 != null && J(o.a1_h1) === J(o.h1_0) && o.lv0 != null && o.a1_lv === o.lv0, J([o.h1_0, o.a1_h1, o.lv0, o.a1_lv]));
  ok('①リーグの日は account_rules に覚えない', o.a1_ar === 0 && o.a6_ar === 0, J([o.a1_ar, o.a6_ar]));
  ok('①同じ new_table_id の送り直しは ok', o.a2?.ok === true, J(o.a2));
  ok('①リーグの日：管でも L でなければ mj_role need L', isRole(o.a3, 'L'), J(o.a3));
  ok('①リーグの日：nyu で L でない＝mj_role need L', isRole(o.a4, 'L'), J(o.a4));
  ok('①リーグの日：持ち主でも L でなければ mj_role need L', isRole(o.a5, 'L'), J(o.a5));
  ok('①リーグの日：4人→3人も変えられる（席は []）', o.a6?.ok === true && o.a6_t4?.players === 3 && J(o.a6_t4?.seats) === '[]', J([o.a6, o.a6_t4]));
  ok('①取り消したリーグの日＝bad at league', o.v1?.ok === false && o.v1?.err === 'bad' && o.v1?.at === 'league', J(o.v1));
  ok('②ふつうの日：nyu も ok で本人に覚える（KENGEN v4）', o.p1?.ok === true && o.p1_ar === 1, J([o.p1, o.p1_ar]));
  ok('②ふつうの日：kan は ok で本人に覚える（今のまま）', o.p2?.ok === true && o.p2_ar === 1, J([o.p2, o.p2_ar]));
  ok('③締めた日：err settled（table_id・session_id）・続きの卓は作らない', o.sn?.ok === true && o.s1?.ok === false && o.s1?.err === 'settled' && o.s1?.i === 0 && o.s1?.table_id === T4 && o.s1?.session_id === S1 && o.s1_t4?.next == null, J([o.sn, o.s1, o.s1_t4]));
  ok('③締めた後でも送り直しは ok', o.s2?.ok === true, J(o.s2));
  return L;
}

const okW = (x) => x?.ok === true;
function check6(o, bigs = true) {
  const L = [];
  const ok = (n, c, info) => L.push([n, !!c, info]);
  const errs = Object.keys(o).filter((k) => k.endsWith('_err'));
  ok('⑥塊の中で思わぬ例外が無い', errs.length === 0, errs.map((k) => k + '=' + o[k]).join(' / '));
  const raised = Object.keys(o).filter((k) => o[k] && typeof o[k] === 'object' && 'raised' in o[k]);
  ok('⑥呼びが例外を投げていない', raised.length === 0, raised.map((k) => k + '=' + o[k].raised).join(' / '));
  ok('⑥台：取り消した日・締めた日・開いている日（4人の卓＋3人の alt の卓・終わった半荘）', o.m6?.room_id && okW(o.c6a) && okW(o.c6b) && okW(o.c6c), J([o.c6a, o.c6b, o.c6c]).slice(0, 600));
  ok('⑥ 重み：ふつうの組（履歴5行）は ur1m 5（今のまま）', o.pg_ur === 5, J([o.pg, o.pg_ur]));
  ok('⑥ 名前だけの league_save＝開催日も卓も変えない・ur1m 1', okW(o.e1) && o.e1_nt === 2 && o.e1_ss?.rv === 1 && o.e1_ss?.lv === 1 && o.e1_ur === 1, J([o.e1, o.e1_nt, o.e1_ss, o.e1_ur]));
  ok('⑥ 主のルールを替える＝開いている日の4人の卓を新しいルールへ区切る（split_same 真）・開催日の版も新しい', okW(o.e2) && o.e2_t7?.next != null && o.e2_t7?.same === true
    && J(o.e2_cl?.uma) === J(R6b.uma) && o.e2_cl?.p === 4 && o.e2_cl?.mode === 'session' && o.e2_ss?.rv === o.e2_ss?.lv && o.e2_ss?.rv > 1 && o.e2_nt === 3, J([o.e2, o.e2_t7, o.e2_cl, o.e2_ss, o.e2_nt]));
  ok('⑥ 主だけ替えた時 3人の alt の卓は触らない', o.e2_t8?.next == null && J(o.e2_t8?.uma) === J(R3.uma), J(o.e2_t8));
  ok('⑥ 終わった半荘の rules_snapshot は変わらない（4人・3人）', o.h2_0 != null && J(o.e2_h2) === J(o.h2_0) && J(o.e3_h2) === J(o.h2_0) && o.h3_0 != null && J(o.e2_h3) === J(o.h3_0), J([o.h2_0, o.e2_h2, o.e3_h2]).slice(0, 300));
  ok('⑥ 締めた日・取り消した日は触らない（卓も開催日の版も）', o.e2_t10?.next == null && J(o.e2_t10?.uma) === J(R6.uma) && o.e2_t11?.next == null
    && o.e2_ss5?.rv === o.ss5_0?.rv && o.e2_ss4?.rv === o.ss4_0?.rv && o.e3_ss5?.rate === o.ss5_0?.rate && o.e3_t10?.mode === o.t10_0?.mode && o.e3_t10?.eff === o.t10_0?.eff,
    J([o.e2_t10, o.e2_t11, o.ss5_0, o.e2_ss5, o.ss4_0, o.e2_ss4, o.e3_ss5, o.t10_0, o.e3_t10]).slice(0, 900));
  ok('⑥ 重み：区切り1卓の league_save は ur1m 1＋ceil(side 3/10)＝2', o.e2_ur === 2, J([o.e2_ur]));
  ok('⑥ 同じ op_id の送り直しは2回区切らない', okW(o.e2r) && o.e2r_nt === 3, J([o.e2r, o.e2r_nt]));
  ok('⑥ レートを替える＝前の卓は前のレート 100 に留める（終わった半荘のお金は同じ）・開催日は 50', okW(o.e3) && o.e3_t7?.mode === 'num' && o.e3_t7?.eff === 100
    && o.e3_x?.eff === 100 && o.e3_ss?.rate === 50 && o.e3_cl?.mode === 'session' && o.e3_cl?.eff === 50, J([o.e3, o.e3_t7, o.e3_x, o.e3_cl, o.e3_ss]));
  ok('⑥ レートを替える＝3人の卓（alt は同じ）も 100 に留める・区切らない', o.e3_t8?.mode === 'num' && o.e3_t8?.rate === 100 && o.e3_t8?.next == null, J(o.e3_t8));
  ok('⑥ レートだけ替えて7つの鍵が同じ＋チップ合計0＝区切りは split_same 偽・チップは前の卓に残る', okW(o.x1) && o.x1_cl?.nx === 2 && o.e3_x?.next != null && o.e3_x?.same === false
    && o.e3_x?.nx === 2 && o.e3_cl?.nx === 0 && o.e3_cl?.id !== o.x_id, J([o.x1, o.x1_cl, o.e3_x, o.e3_cl]));
  ok('⑥ alt を外す＝3人の卓は触らない・開催日の alt も外れる', okW(o.e4) && o.e4_t8?.next == null && o.e4_ss?.alt === false && o.e4_ss?.rva == null, J([o.e4, o.e4_t8, o.e4_ss]));
  ok('⑥ 合計0でないチップ＋チップの鍵を替える＝止めない（§7）・枚は前の卓に残る（行・合計そのまま）・新しい卓は0行・枚の履歴0・前の卓は extra_set で直せる', okW(o.x2) && okW(o.e5) && o.e5u_err === undefined
    && o.e5_nt > o.e5_nt0 && o.e5_t?.next != null && o.e5_t?.same === false && o.e5_old?.n === o.e5_x0?.n && o.e5_old?.sum === o.e5_x0?.sum && o.e5_x0?.sum !== 0
    && o.e5_new?.n === 0 && o.e5_h === 0 && okW(o.e5f) && o.e5f_old?.sum === o.e5_x0?.sum - 1 && o.e5_nt9 === o.e5_nt0,
    J([o.x2, o.e5, o.e5u_err, o.e5_nt0, o.e5_nt, o.e5_nt9, o.e5_t, o.e5_x0, o.e5_old, o.e5_new, o.e5_h, o.e5f, o.e5f_old]));
  ok('⑥ 重み：12卓（chip・shugi）の日＝全部区切る・league_save は枚の履歴を書かない（v1.7 6-11b）＝side 1＋2×12＝25・ur1m 1＋ceil(25/10)＝4', okW(o.k12) && o.k12_n === 12 && o.k12_ur === 4, J([o.k12, o.k12_n, o.k12_ur, o.k12_ms]));
  ok('⑥ 重み：150卓の日＝ok（busy にならない）・side 1＋2×150＝301・ur1m 1＋ceil(301/10)＝32', okW(o.k150) && o.k150_n === 150 && o.k150_ur === 32, J([o.k150, o.k150_n, o.k150_ur, o.k150_ms]));
  if (bigs) ok('⑥ 時間：1000卓（chip・shugi）の日の league_save＜3秒', okW(o.k1000) && o.k1000_n === 1000 && o.k1000_ms < 3000, J([o.k1000, o.k1000_n, o.k1000_ur, o.k1000_ms]));
  if (bigs) ok('⑥ 重み：1000卓の日＝side 1＋2×1000＝2001・ur1m 1＋least(100, 201)＝101（busy にならない）', okW(o.k1000) && o.k1000_ur === 101, J([o.k1000, o.k1000_ur]));
  ok('⑨ 台：枚2行（版2と版1）を鎖の最後へ', okW(o.z1) && o.z0?.n >= 2 && o.z0?.v1 < o.z0?.n && !o.v19_err, J([o.z1, o.z0, o.v19_err]));
  ok('⑨ table_rules の区切り（鍵同じ）は枚の履歴を書く（行×2）', okW(o.z2) && o.z2_h === 2 * o.z0?.n, J([o.z2, o.z2_h, o.z0]));
  ok('⑨ 移した枚の版は1・前の卓に枚は残らない・値の合計は同じ', o.z2_new?.n === o.z0?.n && o.z2_new?.v1 === o.z0?.n && o.z2_new?.sum === o.z0?.sum && o.z2_old?.n === 0, J([o.z0, o.z2_new, o.z2_old]));
  ok('⑨ league_save は枚の履歴を書かない（卓の2行で分かる）・枚は続きの卓へ移る', okW(o.z3) && o.z3_h === 0 && o.z3_old?.n === 0 && o.z3_new?.n === o.z0?.n && o.z3_new?.v1 === o.z0?.n && o.z3_new?.sum === o.z0?.sum && o.z3_cl?.id !== Z1, J([o.z3, o.z3_h, o.z3_old, o.z3_new, o.z3_cl?.id]));
  ok('⑨ 卓の無い枚を入れる＝23503 extras.table_id', /^23503 extras\.table_id/.test(o.z4 || ''), J(o.z4));
  ok('⑨ 卓の無い枚へ直す＝23503 extras.table_id', /^23503 extras\.table_id/.test(o.z5 || ''), J(o.z5));
  ok('⑨ 卓を消すと枚も消える（FK の cascade の代わり）', o.z6?.n === 0 && o.z3_new?.n > 0, J([o.z6, o.z3_new]));
  ok('⑨ 倉庫の形：FK(extras→tables) 0・trigger 3つ（事象・関数・遷移表）・検査は for key share・not in 無し', o.z7?.fk === 0 && o.z7?.trg === 3 && o.z7?.ks === true && o.z7?.notin === false, J(o.z7));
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
const OP = 'mahjong_private.mj_w_op';
const brk = (pairs) => {
  let t = fnText(OP);
  for (const [from, to] of pairs) { if (!t.includes(from)) throw new Error('壊す字が無い: ' + from.slice(0, 80)); t = t.split(from).join(to); }
  return t + '\nrevoke all on function ' + OP + '(uuid, uuid, text, uuid, int, jsonb) from public, anon, authenticated;';
};
const brkF = (name, pairs) => {
  let t = fnText(name);
  for (const [from, to] of pairs) { if (!t.includes(from)) throw new Error('壊す字が無い: ' + from.slice(0, 80)); t = t.split(from).join(to); }
  return t;   // create or replace は前の権限を残す
};
const G_TV ="if t.voided or v_ss.voided then perform mahjong_private.mj_w_bad(p_i, 'table_id'); end if;\n    if v_ss.league_id is not null and exists";
const WZ = [
  ['Z1 リーグの日の門を戻す', () => brk([[G_TV, G_TV.replace('if t.voided or v_ss.voided then', 'if t.voided or v_ss.voided or v_ss.league_id is not null then')]]), ['①リーグの日：L（nyu）がルールを変えられる']],
  ['Z2 締めの門を外す', () => brk([[G_TV, G_TV.replace('if v_ss.league_id is not null and exists', 'if false and exists')]]), ['③締めた日']],
  ['Z3 役を same（kan）に戻す', () => "update mahjong.mj_ops set who_league = 'same' where name = 'table_rules';", ['①リーグの日：L（nyu）がルールを変えられる', '①リーグの日：管でも L でなければ']],
  ['Z4 リーグの日も覚える', () => brk([['if v_ss.league_id is null then\n      insert into mahjong.account_rules', 'if true then\n      insert into mahjong.account_rules']]), ['①リーグの日は account_rules に覚えない']],
  // ── §6（a35_sadame v1.5 §6-7・6-8）── 4つ目＝'6'＝§6 の塊だけで数える
  ['Z5 6-2a レートを留めない', () => brk([['if v_ss.rate is distinct from v_nr then', 'if false then']]), ['⑥ レートを替える＝前の卓'], '6'],
  ['Z6 6-2c 卓を区切らない', () => brk([['where x.session_id = v_ss.id and not x.voided and x.next_table_id is null', 'where false and x.session_id = v_ss.id and not x.voided and x.next_table_id is null']]), ['⑥ 主のルールを替える'], '6'],
  ['Z7 区切りに前のレートを渡す', () => brk([['p_i, v_ao, v_an, v_ar, v_av, v_nr, false)', 'p_i, v_ao, v_an, v_ar, v_av, v_ss.rate, false)']]), ['⑥ レートを替える＝前の卓'], '6'],
  ['Z12 続きの卓が前のルールの版を指す', () => brk([["case w0.k when 'm' then v_rv when 'a' then v_rva end", "case w0.k when 'm' then g.rule_version when 'a' then v_rva end"]]), ['⑥ 主のルールを替える'], '6'],
  ['Z8 side の coalesce を外す', () => brkF('public.mj_write', [["coalesce((v_x ->> 'side')::int, 0)", "(v_x ->> 'side')::int"]]), ['⑥ 重み：ふつうの組'], '6'],
  ['Z9 least(100) を外す', () => brkF('public.mj_write', [['least(100, pg_catalog.ceil(v_side / 10.0)::int)', 'pg_catalog.ceil(v_side / 10.0)::int']]), ['⑥ 重み：1000卓'], '6', true],
  ['Z10 重みを素の v_n に戻す', () => brkF('public.mj_write', [['greatest(0, v_n - v_side) + least(100, pg_catalog.ceil(v_side / 10.0)::int)', 'v_n']]), ['⑥ 重み：12卓', '⑥ 重み：区切り1卓'], '6'],
  ['Z11 区切りの extras の門を戻す（§7 の前の形）', () => brkF('mahjong_private.mj_w_split', [["  insert into mahjong.tables (id, room_id, session_id, label, players, rule_set_id, rule_version, rate_mode", "  if exists (select 1 from rows from (pg_catalog.unnest(p_old), pg_catalog.unnest(v_b)) u(id, b) join mahjong.extras e on e.table_id = u.id where not u.b group by e.table_id, e.kind having pg_catalog.sum(e.value) <> 0) then\n    perform mahjong_private.mj_w_err(pg_catalog.jsonb_build_object('ok', false, 'err', 'bad', 'i', p_i, 'at', 'extras'));\n  end if;\n  insert into mahjong.tables (id, room_id, session_id, label, players, rule_set_id, rule_version, rate_mode"]]), ['⑥ 合計0でないチップ'], '6'],
  ['Z13 league_save も枚の履歴を書く（p_xh true）', () => brk([['v_ao, v_an, v_ar, v_av, v_nr, false);', 'v_ao, v_an, v_ar, v_av, v_nr, true);']]), ['⑥ 重み：12卓', '⑨ league_save は枚の履歴'], '6'],
  ['Z14 table_rules が枚の履歴を書かない（p_xh false）', () => brk([['array[v_rv], v_ss.rate, true);', 'array[v_rv], v_ss.rate, false);']]), ['⑨ table_rules の区切り'], '6'],
  ['Z15 移す時に版を1にしない', () => brkF('mahjong_private.mj_w_split', [['set table_id = u.nid, version = 1,', 'set table_id = u.nid,']]), ['⑨ 移した枚の版は1'], '6'],
  ['Z16 入れる時の trigger を外す', () => 'drop trigger mj_x_tbl_ins on mahjong.extras;', ['⑨ 卓の無い枚を入れる', '⑨ 倉庫の形'], '6'],
  ['Z17 直す時の trigger を外す', () => 'drop trigger mj_x_tbl_upd on mahjong.extras;', ['⑨ 卓の無い枚へ直す', '⑨ 倉庫の形'], '6'],
  ['Z18 卓を消す時の trigger を外す', () => 'drop trigger mj_t_del_x on mahjong.tables;', ['⑨ 卓を消すと枚も消える', '⑨ 倉庫の形'], '6'],
  ['Z19 検査を not in に戻す', () => brkF('mahjong_private.mj_x_tbl_chk', [['not exists (select 1 from mahjong.tables t where t.id = nt.table_id for key share)', 'nt.table_id not in (select t.id from mahjong.tables t)']]), ['⑨ 倉庫の形'], '6'],
  ['Z20 検査で卓の行を押さえない（for key share を外す）', () => [[' for key share)', ')']], ['⑩ 競り R1', '⑩ 競り R2'], 'r'],
];

let pass = 0, fail = 0;
const say = (name, c, info) => { if (c) { pass++; console.log('  ✓ ' + name); } else { fail++; console.log('  ✗ ' + name + (info ? ' — ' + String(info).slice(0, 900) : '')); } };
const leftCheck = async () => {
  const { text } = await mq(`select (select count(*)::int from auth.users where email like '%@${MAIL}') as u, (select count(*)::int from mahjong.rooms where name like '${NB}%') as r`);
  let j = null; try { j = JSON.parse(text)[0]; } catch (_) { /* 字 */ }
  say('倉庫に試しの人・部屋が残っていない', j && j.u === 0 && j.r === 0, text.slice(0, 200));
};

/* ⑩ 2つの席の競り（a35_sadame 6-15）：schema.sql の検査の関数の字を使い捨ての部屋 zz_* に写して、本当に2本の問い合わせを並べる
 *   R1＝枚を入れて4秒待つ間に卓を消す／R2＝卓を消して4秒待つ間に枚を入れる＝どちらも宙に浮いた枚 0（押さえないと 1） */
const race = async (pairs = []) => {
  const Z = 'zz_' + NB;
  let chk = fnText('mahjong_private.mj_x_tbl_chk'), del = fnText('mahjong_private.mj_t_del_x');
  for (const [from, to] of pairs) { if (!chk.includes(from)) throw new Error('壊す字が無い: ' + from); chk = chk.split(from).join(to); }
  const mv = (t) => t.split('mahjong_private.mj_x_tbl_chk').join(Z + '.chk').split('mahjong_private.mj_t_del_x').join(Z + '.tdel').split('mahjong.tables').join(Z + '.tables').split('mahjong.extras').join(Z + '.extras');
  const T0 = "'00000000-0000-0000-0000-000000000001'";
  const setup = `drop schema if exists ${Z} cascade; create schema ${Z};
    create table ${Z}.tables (id uuid primary key); create table ${Z}.extras (table_id uuid not null, k int not null, primary key (table_id, k));
    create table ${Z}.log (tag text, err text); ${mv(chk)} ${mv(del)}
    create trigger xi after insert on ${Z}.extras referencing new table as nt for each statement execute function ${Z}.chk();
    create trigger xu after update on ${Z}.extras referencing new table as nt for each statement execute function ${Z}.chk();
    create trigger td after delete on ${Z}.tables referencing old table as ot for each statement execute function ${Z}.tdel();
    insert into ${Z}.tables values (${T0});`;
  const job = (tag, body) => `do ${q('j')} begin ${body} insert into ${Z}.log values ('${tag}', null);
    exception when others then insert into ${Z}.log values ('${tag}', sqlstate); end ${q('j')};`;
  const sl = (ms) => new Promise((r) => setTimeout(r, ms));
  const one = async (first, second) => {
    const a = await mq(setup); if (a.status >= 300) return { err: a.text.slice(0, 200) };
    const p = mq(first); await sl(1500); const p2 = mq(second); await Promise.all([p, p2]);
    const { text } = await mq(`select (select count(*)::int from ${Z}.extras e where not exists (select 1 from ${Z}.tables t where t.id = e.table_id)) o, (select json_agg(l.err) from ${Z}.log l) e`);
    try { return JSON.parse(text)[0]; } catch (_) { return { err: text.slice(0, 200) }; }
  };
  const L = [];
  try {
    const r1 = await one(job('a', `insert into ${Z}.extras values (${T0}, 1); perform pg_sleep(4);`), job('b', `delete from ${Z}.tables where id = ${T0};`));
    L.push(['⑩ 競り R1：枚を入れている間に卓を消す＝宙に浮いた枚 0', r1 && r1.o === 0, J(r1)]);
    const r2 = await one(job('a', `delete from ${Z}.tables where id = ${T0}; perform pg_sleep(4);`), job('b', `insert into ${Z}.extras values (${T0}, 2);`));
    L.push(['⑩ 競り R2：卓を消している間に枚を入れる＝宙に浮いた枚 0（後の方は 23503）', r2 && r2.o === 0 && J(r2.e).includes('23503'), J(r2)]);
  } finally { await mq(`drop schema if exists ${Z} cascade`); }
  return L;
};

const runAll = async (prefix, which = 'a6r', bigs = true) => {
  const L = [];
  if (which.includes('r')) L.push(...await race(Array.isArray(prefix) ? prefix : []));
  if (Array.isArray(prefix)) return L;
  if (which.includes('a')) { const a = await runA(prefix); if (a.err) L.push(['塊が回った', false, a.err]); else L.push(...check(a.out)); }
  if (which.includes('6')) { const b = await runA(prefix, (x) => mk6Sql(x, bigs)); if (b.err) L.push(['⑥塊が回った', false, b.err]); else L.push(...check6(b.out, bigs)); }
  return L;
};
if (!WAZA) {
  for (const [n, c, info] of await runAll('')) say(n, c, info);
  await leftCheck();
  console.log(`
a35: ${pass} passed, ${fail} failed`);
  process.exitCode = fail ? 1 : 0;
} else {
  const b0 = await runAll('', 'a6r', false);
  if (b0.some(([, c]) => !c)) {
    console.log('★中止★ 壊す前の素の回りが緑でない＝--waza は数えない: ' + b0.filter(([, c]) => !c).map(([n, , x]) => n + ' ' + String(x).slice(0, 300)).join(' ／ '));
    process.exitCode = 1;
  } else {
    console.log(`  素の回り：${b0.length} passed, 0 failed（緑）`);
    let red = 0;
    for (const [name, mk, wants, blk = 'a', bg = false] of WZ) {
      const L = await runAll(mk(), blk, bg);
      const hit = L.filter(([nm, c]) => !c && wants.some((w) => nm.startsWith(w)));
      const fell = L.find(([nm, c]) => !c && nm.endsWith('塊が回った'));
      const good = !fell && hit.length > 0;
      if (good) red++;
      console.log(`  ${good ? '✓' : '✗'} ${name} → ${fell ? '塊が落ちた ' + String(fell[2]).slice(0, 200) : hit.length ? '赤：' + hit.map(([nm]) => nm).join(' ／ ') : '狙いが赤にならない'}`);
    }
    await leftCheck();
    console.log(`
a35 --waza: ${red}/${WZ.length} 狙いが赤になった`);
    process.exitCode = red === WZ.length && fail === 0 ? 0 : 1;
  }
}
