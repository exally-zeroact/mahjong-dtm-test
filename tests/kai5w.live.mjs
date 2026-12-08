/* kai5w.live.mjs — ★5w 回戦 kai（5w_sadame v3.6 §1・§1b・§6・§8）を本物のテスト倉庫（khaw）で叩く★（手元・鍵が要る＝tests-no-ci.json）
 *   A 書き：table_next の ok／2台同時（2回目は conflict・cur＝今の kai・組の table_seats は当てない）／kai 飛ばし・形違い＝bad at kai／
 *     空の回戦＝bad at kai／開いている半荘＝bad at kai／L でない＝mj_role need L／リーグでない日＝bad at table_id／締めた日＝settled／
 *     取り消した卓＝bad at table_id／鎖の最後でない＝conflict what:next／今の回戦の半荘が前の卓だけでも空と数えない／
 *     hanchan_start の kai（無い・null＝鎖の今の kai／≤今＝その kai／大きい・0・字＝bad at kai）／table_rules・league_save で区切っても kai が続く／
 *     day_ver＝新しい read_ver／読み3か所（mj_read room・league v2・league v3・mj_account）で卓は kai をいつも・半荘は kai>1 だけ
 *   C 写し（lib/room-state）：A と同じ歩を写しでも回し、歩ごとの答え（err・at・cur）と kai の値が倉庫と同じ（L でない人の歩と league_save は写しが決めない＝外す）
 *   B §1b：今の形の行を積み、kai の列を落としてから schema.sql の一度きりの区画を当てて kai を期待値で数える・もう一度当てても変わらない・
 *     当てる前の read_ver を since にした mj_read（league v2・v3）が 'same' でなく kai を返す
 * 全部を1つの塊の中で書いて戻す（倉庫に何も残さない・最後に残りを数える）。★khaw だけ★（ref の指紋と env:'test' を見てから1行目を呼ぶ）
 * 使い方: node tests/kai5w.live.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { stripJsComments } from '../scripts/apply-schema.mjs';
import { rulesOk, defaultRules } from '../lib/rules.mjs';
import { emptyState, applyOps, canon } from '../lib/room-state.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = stripJsComments(fs.readFileSync(path.join(ROOT, 'js/supa-config.js'), 'utf8'));
const ref = /https:\/\/([a-z0-9]+)\.supabase\.co/.exec(/url:\s*'([^']+)'/.exec(src)[1])[1];
if (crypto.createHash('sha256').update(ref).digest('hex').slice(0, 16) !== '3f9e1d8e0f1061e2' || !/env:\s*'test'/.test(src)) {
  console.log('★中止★ 倉庫が khaw（test）でない（' + ref.slice(0, 4) + '…）＝1行も呼ばない'); process.exit(1);
}
const raw = fs.readFileSync(path.join(os.homedir(), '.supabase-token'), 'utf8').trim();
let token = raw; try { token = JSON.parse(raw).token; } catch (_) { /* 素の字 */ }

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
const MAIL = 'mj-kai5w.invalid';
const NB = 'k5w' + crypto.randomBytes(3).toString('hex');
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
// mj_write は1組30まで＝25ずつに分けて順に送る（鍵は key0・key1…）
const WC = (key, ops) => { const out = []; for (let k = 0; k * 25 < ops.length; k++) out.push(W(key + k, ops.slice(k * 25, k * 25 + 25))); return out.join(' '); };
const chunkKeys = (o, key) => Object.keys(o).filter((k) => k.startsWith(key) && /^[0-9]+$/.test(k.slice(key.length)));
const okAll = (o, key) => chunkKeys(o, key).length > 0 && chunkKeys(o, key).every((k) => o[k]?.ok === true);
const RD = (key, what, args) => `${RS} ${T(key, `public.mj_read(ra, '${what}', ${args})`)}`;

const full = (o) => { const x = rulesOk(o); if (!x.ok) throw new Error('ルール ' + J(x)); return x.rules; };
const R4 = full({ ...defaultRules(4), rate: 100 });
const R2 = full({ ...R4, uma: [40, 20, -20, -40] });
const R5 = full({ ...R4, uma: [50, 10, -10, -50] });
const CELLS = [40000, 30000, 20000, 10000];

/* 一度きりの区画（schema.sql の字そのまま） */
const SCHEMA = fs.readFileSync(path.join(ROOT, 'supabase/schema.sql'), 'utf8').replace(/\r\n/g, '\n');
const KAI_DO = (() => {
  const a = SCHEMA.indexOf('do $kai5w$');
  const e = 'end $kai5w$;';
  const b = SCHEMA.indexOf(e, a);
  if (a < 0 || b < 0) throw new Error('schema.sql に 5w の一度きりの区画が無い');
  return SCHEMA.slice(a, b + e.length - 1);   // 終わりの ; は外す（execute に渡す）
})();
const KAI_CK = ['tables_kai_ok', 'hanchans_kai_ok'].map((n) => {
  const m = new RegExp(`alter table mahjong\\.(\\w+) add constraint ${n} check \\(kai >= 1\\);`).exec(SCHEMA);
  if (!m) throw new Error('schema.sql に ' + n + ' が無い');
  return m[0].slice(0, -1);
});
if (KAI_DO.includes(q('v'))) throw new Error('区画に $v$ が在る＝字で渡せない');

/* ── A 書き ── 人：1＝持ち主（＝リーグを作った L）／2＝入（nyu・L でない） */
const M = [U(), U(), U(), U(), U(), U()];
const F1 = M.slice(0, 4), F2 = [M[0], M[1], M[2], M[4]];
const L1 = U(), S1 = U(), SP = U(), SS = U();
const T1 = U(), T2 = U(), TP = U(), TS = U(), TV = U();
const H = Array.from({ length: 12 }, U);
const HX = Array.from({ length: 4 }, U);   // STALEPT §1(A)(B)：前の回戦の始め・開いた回・戻し
const SHORT = [40000, null, null, null];
const hs = (hid, tid, seats, extra = {}) => ({ op: 'hanchan_start', hanchan_id: hid, table_id: tid, seats, cells: CELLS, ...extra });
const nx = (tid, kai) => ({ op: 'table_next', table_id: tid, ...(kai === undefined ? {} : { kai }) });
const BASE_A = [
  ...M.map((id, i) => ({ op: 'member_add', member_id: id, name: '甲乙丙丁戊己'[i] + '人' })),
  { op: 'league_create', league_id: L1, name: 'L 回', date_from: '2026-11-01', date_to: null, players_main: 4, rules: R4 },
  { op: 'session_add', session_id: SS, date: '2026-11-19', rate: null, league_id: L1 },
  { op: 'table_add', table_id: TS, session_id: SS, label: '卓締' },
  { op: 'table_seats', table_id: TS, seats: F1 },
  hs(H[9], TS, F1),
  { op: 'settle_snap', session_id: SS, rev: 1, content: { ten: {}, pay: [] }, used: {}, missing: [] },
  { op: 'session_add', session_id: S1, date: '2026-11-20', rate: null, league_id: L1 },
  { op: 'table_add', table_id: T1, session_id: S1, label: '卓1' },
  { op: 'table_seats', table_id: T1, seats: F1 },
  { op: 'table_add', table_id: TV, session_id: S1, label: '卓消' },
  { op: 'table_seats', table_id: TV, seats: F1 },
  hs(H[10], TV, F1),
  { op: 'session_add', session_id: SP, date: '2026-11-21', rate: 100 },
  { op: 'table_add', table_id: TP, session_id: SP, label: '卓P' },
  { op: 'table_seats', table_id: TP, seats: F1 },
  hs(H[11], TP, F1),
];
const TK = (tid) => `select jsonb_build_object('kai', t.kai, 'seats', t.seats, 'next', t.next_table_id) from mahjong.tables t where t.id = '${tid}'`;
const VH = (hid) => `select jsonb_build_object('voided', h.voided, 'kai', h.kai) from mahjong.hanchans h where h.id = '${hid}'`;
const HK = (hid) => `select jsonb_build_object('kai', h.kai, 'table_id', h.table_id) from mahjong.hanchans h where h.id = '${hid}'`;
const CL = (tid) => `select x.id from mahjong.tables x where coalesce(x.chain_head, x.id) = '${tid}' and x.next_table_id is null`;
const VER = (sid) => `select jsonb_build_object('rv', x.read_ver, 'dv', (select s.day_ver from mahjong.sessions s where s.id = '${sid}')) from mahjong.rooms x where x.id = ra`;
const NXH = `select jsonb_agg(jsonb_build_object('col', h.col, 'b', h.before_value, 'a', h.after_value, 'tbl', h.tbl, 'key', h.row_key ->> 'id') order by h.id) from mahjong.history h where h.room_id = ra and h.op = 'table_next'`;

const blockA = `
    ${asWho(1)}
    ${T('made', `public.mj_room_create(gen_random_uuid(), ${lit(NB)}, ${lit(PASS)}, ${jb(R4)}, jsonb_build_object('url_token_hash', md5(random()::text) || md5(random()::text)))`)}
    ra := (r->>'room_id')::uuid;
    insert into mahjong.room_accounts (room_id, user_id, role, joined_via) values (ra, us[2], 'nyu', 'name');
    ${W('b', BASE_A)}
    ${W('bv', [{ op: 'table_edit', table_id: TV, voided: true }])}
    ${ROW('t0', TK(T1))}
    ${W('e_empty', [nx(T1, 2)])}
    ${W('h1', [hs(H[0], T1, F1)])} ${ROW('h1k', HK(H[0]))}
    ${W('h2', [{ ...hs(H[1], T1, F1), cells: [40000, null, null, null] }])}
    ${W('e_open', [nx(T1, 2)])}
    ${W('h2v', [{ op: 'hanchan_void', hanchan_id: H[1] }])}
    ${asWho(2)} ${W('e_role', [nx(T1, 2)])} ${asWho(1)}
    ${W('f_str', [nx(T1, '2')])} ${W('f_0', [nx(T1, 0)])} ${W('f_skip', [nx(T1, 3)])} ${W('f_none', [nx(T1)])} ${W('f_frac', [nx(T1, 1.5)])} ${W('f_key', [{ ...nx(T1, 2), seats: F2 }])}
    ${ROW('v0', VER(S1))}
    ${W('ok1', [nx(T1, 2)])} ${ROW('ok1_t', TK(T1))} ${ROW('ok1_v', VER(S1))} ${ROW('ok1_h', NXH)}
    ${W('c_same', [nx(T1, 2)])}
    ${W('c_low', [nx(T1, 1)])}
    ${W('c_grp', [nx(T1, 2), { op: 'table_seats', table_id: T1, seats: F2 }])} ${ROW('c_grp_t', TK(T1))}
    ${W('e_empty2', [nx(T1, 3)])}
    ${W('k_none', [hs(H[2], T1, F1)])} ${ROW('k_none_h', HK(H[2]))}
    ${W('k_1', [hs(H[3], T1, F1, { kai: 1 })])} ${ROW('k_1_h', HK(H[3]))}
    ${W('k_3', [hs(H[4], T1, F1, { kai: 3 })])} ${ROW('k_3_h', HK(H[4]))}
    ${W('k_0', [hs(H[4], T1, F1, { kai: 0 })])}
    ${W('k_s', [hs(H[4], T1, F1, { kai: 'a' })])}
    ${W('k_null', [hs(H[5], T1, F1, { kai: null })])} ${ROW('k_null_h', HK(H[5]))}
    ${W('sp', [{ op: 'table_rules', table_id: T1, new_table_id: T2, rules: R2 }])} ${ROW('sp_t1', TK(T1))} ${ROW('sp_t2', TK(T2))}
    ${W('c_next', [nx(T1, 3)])}
    ${W('ok2', [nx(T2, 3)])} ${ROW('ok2_t1', TK(T1))} ${ROW('ok2_t2', TK(T2))}
    ${W('k_f', [hs(H[6], T1, F1, { follow: true })])} ${ROW('k_f_h', HK(H[6]))}
    ${W('k_late', [hs(H[7], T1, F1, { follow: false, kai: 2 })])} ${ROW('k_late_h', HK(H[7]))}
    ${ROW('sp_v0', VER(S1))}
    ${W('so_full', [hs(HX[0], T1, F1, { follow: false, kai: 1 })])} ${ROW('so_full_h', HK(HX[0]))}
    ${W('so_short', [hs(HX[0], T2, F1, { kai: 2, cells: SHORT })])} ${ROW('so_short_h', HK(HX[0]))}
    ${ROW('sp_v1', VER(S1))}
    ${W('so_open0', [hs(HX[1], T2, F1, { cells: SHORT })])} ${ROW('so_open0_h', HK(HX[1]))}
    ${W('so_open', [hs(HX[2], T2, F1, { kai: 2, cells: SHORT })])} ${ROW('so_open_h', HK(HX[2]))}
    ${W('so_new', [hs(HX[3], T2, F1, { kai: 2 })])} ${ROW('so_new_h', HK(HX[3]))}
    ${W('so_v1', [{ op: 'hanchan_void', hanchan_id: HX[1] }])}
    ${W('su_short', [{ op: 'hanchan_unvoid', hanchan_id: H[1] }])} ${ROW('su_short_h', VH(H[1]))}
    ${W('su_cur', [{ op: 'hanchan_unvoid', hanchan_id: HX[1] }])} ${ROW('su_cur_h', VH(HX[1]))}
    ${W('so_v2', [{ op: 'hanchan_void', hanchan_id: HX[1] }])}
    ${W('su_fv', [{ op: 'hanchan_void', hanchan_id: H[2] }])}
    ${W('su_full', [{ op: 'hanchan_unvoid', hanchan_id: H[2] }])} ${ROW('su_full_h', VH(H[2]))}
    ${RS} ${T('ls', `public.mj_write(ra, gen_random_uuid(), jsonb_build_array(jsonb_build_object('op', 'league_save', 'league_id', '${L1}', 'base_version', (select g.version from mahjong.leagues g where g.id = '${L1}'), 'rules', ${jb(R5)})))`)}
    ${ROW('ls_cl', `select jsonb_build_object('id', z.id, 'kai', z.kai) from mahjong.tables z where z.id = (${CL(T1)})`)}
    ${ROW('ls_t2', TK(T2))}
    ${W('e_plain', [nx(TP, 2)])}
    ${W('e_settled', [nx(TS, 2)])}
    ${W('e_void', [nx(TV, 2)])}
    ${RD('rd_room', 'room', `'{}'::jsonb`)}
    ${RD('rd_l2', 'league', `jsonb_build_object('league_id', '${L1}')`)}
    ${RD('rd_l3', 'league', `jsonb_build_object('league_id', '${L1}', 'v', 3)`)}
    ${RS} ${T('rd_acc', `public.mj_account('my_stats', jsonb_build_object('v', 2, 'at', to_char((clock_timestamp() + interval '1 hour') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')))`)}`;

/* ── B §1b ── 1つのリーグの日に鎖を並べる（各鎖の期待値は下の EXP）。tables の id・半荘の id は名前で引く */
const N = [U(), U(), U(), U(), U(), U(), U(), U()];
const G1 = N.slice(0, 4), G2 = [N[0], N[1], N[2], N[4]], G3 = [N[0], N[1], N[5], N[4]];
const L2 = U(), B1 = U(), BC = U(), BP = U();
const tid = {}; const hid = {};
const tb = (name) => (tid[name] ||= U());
const hb = (name) => (hid[name] ||= U());
const opsB = [];
const sql2 = [];   // 時刻の書き換え（積んだ後）
const addT = (name, sid) => { opsB.push({ op: 'table_add', table_id: tb(name), session_id: sid, label: name.slice(0, 20) }); };
const addH = (name, t, seats, extra = {}) => { opsB.push(hs(hb(name), tb(t), seats, extra)); };
opsB.push(...N.map((id, i) => ({ op: 'member_add', member_id: id, name: '子丑寅卯辰巳午未'[i] + '人' })));
opsB.push({ op: 'league_create', league_id: L2, name: 'L 埋', date_from: '2026-11-01', date_to: null, players_main: 4, rules: R4 });
// 締めた日（c13）を先に作る（リーグの日は前の日を締めないと次の日を作れない＝dup what session）
opsB.push({ op: 'session_add', session_id: BC, date: '2026-11-21', rate: null, league_id: L2 });
// c13 締めた日・席替えあり・未打ち＝＋1 しない
addT('c13', BC); addH('c13a', 'c13', G1); opsB.push({ op: 'table_seats', table_id: tb('c13'), seats: G2 });
opsB.push({ op: 'settle_snap', session_id: BC, rev: 1, content: { ten: {}, pay: [] }, used: {}, missing: [] });
opsB.push({ op: 'session_add', session_id: B1, date: '2026-11-22', rate: null, league_id: L2 });
opsB.push({ op: 'session_add', session_id: BP, date: '2026-11-24', rate: 100 });
// c1 同じ4人3半荘
addT('c1', B1); addH('c1a', 'c1', G1); addH('c1b', 'c1', G1); addH('c1c', 'c1', G1);
// c2 2半荘のあと替わる
addT('c2', B1); addH('c2a', 'c2', G1); addH('c2b', 'c2', G1); addH('c2c', 'c2', G2);
// c3 A→B→A
addT('c3', B1); addH('c3a', 'c3', G1); addH('c3b', 'c3', G2); addH('c3c', 'c3', G1);
// c4 取り消し 頭／間／終わり
addT('c4', B1); addH('c4a', 'c4', G2); addH('c4b', 'c4', G1); addH('c4c', 'c4', G3); addH('c4d', 'c4', G2); addH('c4e', 'c4', G1);
opsB.push(...['c4a', 'c4c', 'c4e'].map((n) => ({ op: 'hanchan_void', hanchan_id: hb(n) })));
// c6 席の鍵の並びだけ違う同じ4人
addT('c6', B1); addH('c6a', 'c6', G1); addH('c6b', 'c6', [...G1].reverse());
// c7 席を替えて未打ち（最後の半荘の後に table_seats・人が違う）＝＋1
addT('c7', B1); addH('c7a', 'c7', G1); addH('c7b', 'c7', G1); opsB.push({ op: 'table_seats', table_id: tb('c7'), seats: G2 });
// c8 L でない人が入れて t.seats は古いまま（table_seats は半荘より前）＝＋1 しない
addT('c8', B1); opsB.push({ op: 'table_seats', table_id: tb('c8'), seats: G1 }); addH('c8a', 'c8', G2);
// c9 履歴が在っても人が同じ（並びだけ違う・大文字を混ぜる）＝＋1 しない
addT('c9', B1); addH('c9a', 'c9', G1); opsB.push({ op: 'table_seats', table_id: tb('c9'), seats: [G1[1], G1[0], G1[3], G1[2]] });
// c10 履歴が半荘より前・人が違う＝＋1 しない
addT('c10', B1); opsB.push({ op: 'table_seats', table_id: tb('c10'), seats: G2 }); addH('c10a', 'c10', G1);
// c11 同じ組の [hanchan_start, table_seats]（at＝取引の始め＜created_at）＝＋1 しない
addT('c11', B1); addH('c11a', 'c11', G1);   // 組は下で別に送る
// c12 at と created_at が等しい＝＋1 しない
addT('c12', B1); addH('c12a', 'c12', G1); opsB.push({ op: 'table_seats', table_id: tb('c12'), seats: G2 });
// c14 L が hanchan_seats で人を直した（table_seats の履歴なし）＝＋1 しない
addT('c14', B1); addH('c14a', 'c14', G1); opsB.push({ op: 'hanchan_seats', hanchan_id: hb('c14a'), seats: G2 });
// c16 半荘0の鎖（席替えの履歴だけ）＝1
addT('c16', B1); opsB.push({ op: 'table_seats', table_id: tb('c16'), seats: G2 });
// c15 リーグでない日＝全部 1
addT('c15', BP); addH('c15a', 'c15', G1); addH('c15b', 'c15', G2); opsB.push({ op: 'table_seats', table_id: tb('c15'), seats: G3 });
// c5 鎖をまたぐ＋late：卓 c5 に G1 → 区切り c5n → c5n に G1・G2 → c5 に follow:false で G1（late＝続きの卓の後に作った前の卓の半荘）
addT('c5', B1); addH('c5a', 'c5', G1);
const C5N = U();
const opsB2 = [
  { op: 'table_rules', table_id: tb('c5'), new_table_id: C5N, rules: R2 },
  hs(hb('c5b'), C5N, G1), hs(hb('c5c'), C5N, G2),
  hs(hb('c5late'), tb('c5'), G1, { follow: false }),
  hs(hb('c11b'), tb('c11'), G1), { op: 'table_seats', table_id: tb('c11'), seats: G2 },   // c11 の同じ組
];
tid.c5n = C5N;
// 時刻：半荘を作った順に now()+n 分（取引の中は now() が1つ＝履歴の at は全部 now()）。＋1 の (a) に要る履歴だけ後へ
const TS_SEAT = (t, sel) => `update mahjong.history y set at = (${sel}) where y.room_id = ra and y.op = 'table_seats' and y.row_key ->> 'id' = '${tb(t)}';`;
sql2.push(`update mahjong.hanchans h set created_at = now() + z.n * interval '1 minute' from (select x.id, row_number() over (order by x.created_at, x.id) n from mahjong.hanchans x where x.room_id = ra) z where h.id = z.id;`);
sql2.push(TS_SEAT('c7', `select h.created_at + interval '30 second' from mahjong.hanchans h where h.id = '${hb('c7b')}'`));
sql2.push(TS_SEAT('c9', `select h.created_at + interval '30 second' from mahjong.hanchans h where h.id = '${hb('c9a')}'`));
sql2.push(TS_SEAT('c12', `select h.created_at from mahjong.hanchans h where h.id = '${hb('c12a')}'`));
sql2.push(TS_SEAT('c13', `select h.created_at + interval '30 second' from mahjong.hanchans h where h.id = '${hb('c13a')}'`));
sql2.push(TS_SEAT('c15', `select h.created_at + interval '30 second' from mahjong.hanchans h where h.id = '${hb('c15b')}'`));
// c9 の t.seats を大文字に（倉庫の書きは小文字に揃える＝昔の行・手で入った行の守り）
sql2.push(`update mahjong.tables t set seats = (select jsonb_agg(upper(e.value) order by e.o) from jsonb_array_elements_text(t.seats) with ordinality e(value, o)) where t.id = '${tb('c9')}';`);

/* 期待値（5w_sadame §1b） */
const EXP_H = {
  c1a: 1, c1b: 1, c1c: 1, c2a: 1, c2b: 1, c2c: 2, c3a: 1, c3b: 2, c3c: 3,
  c4a: 1, c4b: 1, c4c: 1, c4d: 2, c4e: 2, c6a: 1, c6b: 1, c7a: 1, c7b: 1, c8a: 1, c9a: 1, c10a: 1,
  c11a: 1, c11b: 1, c12a: 1, c14a: 1, c13a: 1, c15a: 1, c15b: 1,
  c5a: 1, c5late: 1, c5b: 1, c5c: 2,
};
const EXP_T = { c1: 1, c2: 2, c3: 3, c4: 2, c6: 1, c7: 2, c8: 1, c9: 1, c10: 1, c11: 1, c12: 1, c14: 1, c16: 1, c13: 1, c15: 1, c5: 2, c5n: 2 };
const SNAP = `select jsonb_build_object('t', (select jsonb_object_agg(x.id::text, x.kai) from mahjong.tables x where x.room_id = ra),
  'h', (select jsonb_object_agg(x.id::text, x.kai) from mahjong.hanchans x where x.room_id = ra))`;
const VERB = `select jsonb_build_object('rv', x.read_ver, 'd1', (select s.day_ver from mahjong.sessions s where s.id = '${B1}'), 'dc', (select s.day_ver from mahjong.sessions s where s.id = '${BC}'),
  'dp', (select s.day_ver from mahjong.sessions s where s.id = '${BP}')) from mahjong.rooms x where x.id = ra`;
const COLS = `select count(*)::int from information_schema.columns where table_schema = 'mahjong' and table_name in ('tables', 'hanchans') and column_name = 'kai'`;

const blockB = `
    ${asWho(1)}
    ${T('mb', `public.mj_room_create(gen_random_uuid(), ${lit(NB + 'b')}, ${lit(PASS)}, ${jb(R4)}, jsonb_build_object('url_token_hash', md5(random()::text) || md5(random()::text)))`)}
    ra := (r->>'room_id')::uuid;
    ${WC('bb', opsB)}
    ${W('bb2', opsB2)}
    ${sql2.join('\n    ')}
    ${ROW('vb0', VERB)}
    rv0 := (select x.read_ver from mahjong.rooms x where x.id = ra);
    -- 今の形（列なし）に戻す＝列を落とす（塊の中だけ・最後に戻る）
    alter table mahjong.hanchans drop column kai;
    alter table mahjong.tables drop column kai;
    ${ROW('cols0', COLS)}
    execute ${lit(KAI_DO)};
    ${KAI_CK.map((s) => `execute ${lit(s)};`).join(' ')}
    ${ROW('cols1', COLS)}
    ${ROW('s1', SNAP)} ${ROW('vb1', VERB)}
    execute ${lit(KAI_DO)};
    ${ROW('s2', SNAP)} ${ROW('vb2', VERB)}
    ${RD('rb_l2', 'league', `jsonb_build_object('league_id', '${L2}', 'since', rv0)`)}
    ${RD('rb_l3', 'league', `jsonb_build_object('league_id', '${L2}', 'v', 3, 'since', rv0)`)}`;

const mkSql = (which) => `do ${q('k5w')} declare res jsonb := '{}'; r jsonb; i int; ra uuid; rv0 bigint;
  us uuid[] := '{}'; ss uuid[] := '{}';
begin
  for i in 1..2 loop us := us || gen_random_uuid(); ss := ss || gen_random_uuid(); end loop;
  insert into auth.users (id, email, aud, role, is_anonymous) select u, u::text || '@${MAIL}', 'authenticated', 'authenticated', false from unnest(us) u; insert into mahjong.accounts (user_id) select u from unnest(us) u on conflict (user_id) do nothing;
  insert into auth.sessions (id, user_id) select ss[k], us[k] from generate_series(1, 2) k;
  delete from mahjong.limits where kind like 'create:%' or kind like 'join:%';
  ${undo('s' + which, which === 'A' ? blockA : blockB)}
  raise exception 'MJRESULT%', res::text;
end ${q('k5w')};`;

async function run(which) {
  const { text } = await mq(mkSql(which));
  let msg = text; try { msg = JSON.parse(text).message || text; } catch (_) { /* 字 */ }
  const at = msg.indexOf('MJRESULT');
  if (at < 0) return { err: msg.slice(0, 800) };
  try { return { out: JSON.parse(msg.slice(at + 8).split(String.fromCharCode(10))[0]) }; } catch (e) { return { err: '結果が読めない ' + e.message }; }
}

/* 読みの中の卓・半荘を拾う（形の深さに寄らない） */
function walk(x, f) { if (Array.isArray(x)) x.forEach((y) => walk(y, f)); else if (x && typeof x === 'object') { f(x); Object.values(x).forEach((y) => walk(y, f)); } }
const pick = (rd) => { const t = {}, h = {}; walk(rd, (o) => { if (typeof o.hanchan_id === 'string' && 'cells' in o) h[o.hanchan_id] = o; else if (typeof o.table_id === 'string' && 'label' in o && 'rules' in o) t[o.table_id] = o; }); return { t, h }; };
const isBad = (x, at) => x?.ok === false && x?.err === 'bad' && x?.at === at;
const okW = (x) => x?.ok === true;

/* C 写しの歩（blockA の W と同じ ops・同じ順） */
const LIB_STEPS = [
  ['b', BASE_A], ['bv', [{ op: 'table_edit', table_id: TV, voided: true }]], ['e_empty', [nx(T1, 2)]], ['h1', [hs(H[0], T1, F1)]],
  ['h2', [{ ...hs(H[1], T1, F1), cells: [40000, null, null, null] }]], ['e_open', [nx(T1, 2)]], ['h2v', [{ op: 'hanchan_void', hanchan_id: H[1] }]],
  ['f_str', [nx(T1, '2')]], ['f_0', [nx(T1, 0)]], ['f_skip', [nx(T1, 3)]], ['f_none', [nx(T1)]], ['f_frac', [nx(T1, 1.5)]], ['f_key', [{ ...nx(T1, 2), seats: F2 }]],
  ['ok1', [nx(T1, 2)]], ['c_same', [nx(T1, 2)]], ['c_low', [nx(T1, 1)]], ['c_grp', [nx(T1, 2), { op: 'table_seats', table_id: T1, seats: F2 }]], ['e_empty2', [nx(T1, 3)]],
  ['k_none', [hs(H[2], T1, F1)]], ['k_1', [hs(H[3], T1, F1, { kai: 1 })]], ['k_3', [hs(H[4], T1, F1, { kai: 3 })]], ['k_0', [hs(H[4], T1, F1, { kai: 0 })]], ['k_s', [hs(H[4], T1, F1, { kai: 'a' })]],
  ['k_null', [hs(H[5], T1, F1, { kai: null })]], ['sp', [{ op: 'table_rules', table_id: T1, new_table_id: T2, rules: R2 }]], ['c_next', [nx(T1, 3)]], ['ok2', [nx(T2, 3)]],
  ['k_f', [hs(H[6], T1, F1, { follow: true })]], ['k_late', [hs(H[7], T1, F1, { follow: false, kai: 2 })]],
  ['so_full', [hs(HX[0], T1, F1, { follow: false, kai: 1 })]], ['so_short', [hs(HX[0], T2, F1, { kai: 2, cells: SHORT })]],
  ['so_open0', [hs(HX[1], T2, F1, { cells: SHORT })]], ['so_open', [hs(HX[2], T2, F1, { kai: 2, cells: SHORT })]], ['so_new', [hs(HX[3], T2, F1, { kai: 2 })]],
  ['so_v1', [{ op: 'hanchan_void', hanchan_id: HX[1] }]], ['su_short', [{ op: 'hanchan_unvoid', hanchan_id: H[1] }]], ['su_cur', [{ op: 'hanchan_unvoid', hanchan_id: HX[1] }]],
  ['so_v2', [{ op: 'hanchan_void', hanchan_id: HX[1] }]], ['su_fv', [{ op: 'hanchan_void', hanchan_id: H[2] }]], ['su_full', [{ op: 'hanchan_unvoid', hanchan_id: H[2] }]],
  ['e_plain', [nx(TP, 2)]], ['e_settled', [nx(TS, 2)]], ['e_void', [nx(TV, 2)]],
];
const LIBOPT = { direct: true, role: 'owner', now: '2026-11-20T12:00:00+09:00' };
const libRun = (() => {
  let st = emptyState(); st.rules = R4; const res = {}, kt = {}, kh = {};
  for (const [k, ops0] of LIB_STEPS) {
    // 台：リーグの日の卓は scope の無い写しでは作れない＝league_create を外し、日は league_id 無しで作ってから league_id を付ける（倉庫を読んだ後の写しと同じ形）
    const ops = k === 'b' ? ops0.filter((o) => o.op !== 'league_create').map((o) => (o.op === 'session_add' && o.league_id ? (({ league_id, ...x }) => x)(o) : o)) : ops0;
    const r = applyOps(st, ops, LIBOPT);
    res[k] = r.ok ? { ok: true } : r.res;
    if (r.ok) st = r.state;
    if (k === 'ok1') kt.ok1_t = st.tables.find((t) => t.table_id === T1)?.kai;
    if (k === 'b' && r.ok) { for (const t of st.tables) t.kai ??= 1; for (const x of st.sessions) if (x.session_id === S1 || x.session_id === SS) x.league_id = L1; }   // 倉庫は卓に kai をいつも出す＝写しは mj_read を読んだ後と同じ形にする（ops だけで作った写しには鍵が無い）
  }
  for (const [n, id] of [['k_none_h', H[2]], ['k_1_h', H[3]], ['k_null_h', H[5]], ['k_f_h', H[6]], ['k_late_h', H[7]], ['h1k', H[0]], ['so_full_h', HX[0]], ['so_open_h', HX[2]], ['so_new_h', HX[3]]]) { const h = st.hanchans.find((x) => x.hanchan_id === id); kh[n] = h ? { kai: h.kai ?? 1, table_id: h.table_id } : null; }
  kt.ok2_t1 = st.tables.find((t) => t.table_id === T1)?.kai; kt.ok2_t2 = st.tables.find((t) => t.table_id === T2)?.kai;
  return { res, kt, kh };
})();
const ansKey = (r) => (!r ? null : r.ok === true ? 'ok' : canon({ err: r.err, at: r.at ?? null, cur: r.cur ?? null, need: r.need ?? null }));

function checkC(o) {
  const L = []; const ok = (n, c, info) => L.push([n, !!c, info]);
  for (const [k] of LIB_STEPS) ok('C 写しと倉庫が同じ答え：' + k, ansKey(o[k]) === ansKey(libRun.res[k]), '写し ' + J(libRun.res[k]).slice(0, 200) + ' 倉庫 ' + J(o[k]).slice(0, 200));
  ok('C 卓の kai（ok1 後の T1・ok2 後の T1/T2）が倉庫と同じ', libRun.kt.ok1_t === o.ok1_t?.kai && libRun.kt.ok2_t1 === o.ok2_t1?.kai && libRun.kt.ok2_t2 === o.ok2_t2?.kai, J([libRun.kt, o.ok1_t, o.ok2_t1, o.ok2_t2]));
  for (const n of Object.keys(libRun.kh)) ok('C 半荘の kai と卓が倉庫と同じ：' + n, J(libRun.kh[n]) === J(o[n] ? { kai: o[n].kai, table_id: o[n].table_id } : null), J([libRun.kh[n], o[n]]));
  return L;
}

function checkA(o) {
  const L = []; const ok = (n, c, info) => L.push([n, !!c, info]);
  const errs = Object.keys(o).filter((k) => k.endsWith('_err'));
  ok('A 塊の中で思わぬ例外が無い', errs.length === 0, errs.map((k) => k + '=' + o[k]).join(' / '));
  const raised = Object.keys(o).filter((k) => o[k] && typeof o[k] === 'object' && 'raised' in o[k]);
  ok('A 呼びが例外を投げていない', raised.length === 0, raised.map((k) => k + '=' + o[k].raised).join(' / '));
  ok('A 台（部屋・リーグの日・ふつうの日・締めた日・取り消した卓）', o.made?.room_id && okW(o.b) && okW(o.bv), J([o.made, o.b, o.bv]).slice(0, 400));
  ok('A 新しい卓の kai は 1', o.t0?.kai === 1, J(o.t0));
  ok('A 空の回戦で table_next＝bad at kai', isBad(o.e_empty, 'kai'), J(o.e_empty));
  ok('A kai の無い hanchan_start＝卓の kai（1）', okW(o.h1) && o.h1k?.kai === 1, J([o.h1, o.h1k]));
  ok('A 開いている半荘が在る＝bad at kai', okW(o.h2) && isBad(o.e_open, 'kai'), J([o.h2, o.e_open]));
  ok('A L でない入＝mj_role need L', okW(o.h2v) && o.e_role?.ok === false && o.e_role?.err === 'mj_role' && o.e_role?.need === 'L', J(o.e_role));
  ok('A kai の形違い（字・0・飛ばし・無い・小数）＝bad at kai', ['f_str', 'f_0', 'f_skip', 'f_none', 'f_frac'].every((k) => isBad(o[k], 'kai')), J(['f_str', 'f_0', 'f_skip', 'f_none', 'f_frac'].map((k) => o[k])));
  ok('A 知らない鍵＝bad at その鍵', isBad(o.f_key, 'seats'), J(o.f_key));
  ok('A table_next ok＝t.kai 2・r.v 2', okW(o.ok1) && o.ok1?.results?.[0]?.v === 2 && o.ok1_t?.kai === 2, J([o.ok1, o.ok1_t]));
  ok('A 履歴に table_next（tables・kai 1→2）を1行残す', Array.isArray(o.ok1_h) && o.ok1_h.length === 1 && o.ok1_h[0].tbl === 'tables' && o.ok1_h[0].col === 'kai' && o.ok1_h[0].b === 1 && o.ok1_h[0].a === 2 && o.ok1_h[0].key === T1, J(o.ok1_h));
  ok('A 読みの版：read_ver が上がり・その日の day_ver＝新しい read_ver', o.ok1_v?.rv > o.v0?.rv && o.ok1_v?.dv === o.ok1_v?.rv, J([o.v0, o.ok1_v]));
  const isK = (x, kai) => x?.ok === false && x?.err === 'conflict' && x?.i === 0 && x?.at?.table_id === T1 && x?.at?.what === 'kai' && x?.cur?.value === kai && x?.cur?.version === kai;
  ok('A 2台同時（同じ kai をもう一度）＝conflict what kai・cur＝今の kai 2', isK(o.c_same, 2), J(o.c_same));
  ok('A 古い kai（1）＝conflict・cur 2', isK(o.c_low, 2), J(o.c_low));
  ok('A 組 [table_next, table_seats] が conflict＝組の table_seats は当てない（席は F1 のまま）', isK(o.c_grp, 2) && J(o.c_grp_t?.seats) === J(F1.map((x) => x.toLowerCase())) && o.c_grp_t?.kai === 2, J([o.c_grp, o.c_grp_t]));
  ok('A 今の回戦（2）に半荘0＝bad at kai', isBad(o.e_empty2, 'kai'), J(o.e_empty2));
  ok('A hanchan_start：kai 無し＝今の kai 2', okW(o.k_none) && o.k_none_h?.kai === 2, J([o.k_none, o.k_none_h]));
  const isOld = (x, kai, cur, hid) => x?.ok === false && x?.err === 'conflict' && x?.i === 0 && x?.at?.what === 'kai_old' && x?.at?.kai === kai && x?.at?.cur_kai === cur && (hid === undefined ? !('hanchan_id' in x.at) : x?.at?.hanchan_id === hid);
  ok('A hanchan_start：kai 1（< 今の 2）＝STALEPT conflict kai_old・半荘を作らない', isOld(o.k_1, 1, 2) && o.k_1_h == null, J([o.k_1, o.k_1_h]));
  ok('A hanchan_start：kai 3（今より大）＝bad at kai・半荘を作らない', isBad(o.k_3, 'kai') && o.k_3_h == null, J([o.k_3, o.k_3_h]));
  ok('A hanchan_start：kai 0・字＝bad at kai', isBad(o.k_0, 'kai') && isBad(o.k_s, 'kai'), J([o.k_0, o.k_s]));
  ok('A hanchan_start：kai null＝無いと同じ（今の kai 2）', okW(o.k_null) && o.k_null_h?.kai === 2, J([o.k_null, o.k_null_h]));
  ok('A table_rules で区切った続きの卓は kai を運ぶ（2）', okW(o.sp) && o.sp_t1?.next === T2 && o.sp_t2?.kai === 2 && o.sp_t1?.kai === 2, J([o.sp, o.sp_t1, o.sp_t2]));
  ok('A 鎖の最後でない卓へ table_next＝conflict what next', o.c_next?.ok === false && o.c_next?.err === 'conflict' && o.c_next?.at?.what === 'next' && o.c_next?.cur?.next_table_id === T2, J(o.c_next));
  ok('A 今の回戦の半荘が前の卓だけに在っても空と数えない＝ok（最後の卓だけ 3）', okW(o.ok2) && o.ok2_t2?.kai === 3 && o.ok2_t1?.kai === 2, J([o.ok2, o.ok2_t1, o.ok2_t2]));
  ok('A follow の hanchan_start は最後の卓へ・kai 3', okW(o.k_f) && o.k_f_h?.table_id === T2 && o.k_f_h?.kai === 3, J([o.k_f, o.k_f_h]));
  ok('A follow:false の前の卓の半荘に kai 2（< 鎖の今の kai 3）＝STALEPT conflict kai_old・半荘を作らない', isOld(o.k_late, 2, 3) && o.k_late_h == null, J([o.k_late, o.k_late_h]));
  ok('A STALEPT 点が揃った前の回戦の始め（kai 1 < 3）＝kai_old・半荘を作らない', isOld(o.so_full, 1, 3) && o.so_full_h == null, J([o.so_full, o.so_full_h]));
  ok('A STALEPT 点が足りない前の回戦の始め（kai 2 < 3）＝kai_old・半荘を作らない', isOld(o.so_short, 2, 3) && o.so_short_h == null, J([o.so_short, o.so_short_h]));
  ok('A STALEPT 前の回戦の始めは何も書かない（read_ver が上がらない）', o.sp_v0?.rv != null && o.sp_v1?.rv === o.sp_v0?.rv && o.sp_v1?.dv === o.sp_v0?.dv, J([o.sp_v0, o.sp_v1]));
  ok('A STALEPT 今の回戦で開いた回（kai 3）は今まで通り作れる', okW(o.so_open0) && o.so_open0_h?.kai === 3 && o.so_open0_h?.table_id === T2, J([o.so_open0, o.so_open0_h]));
  ok('A STALEPT 開いた回が在っても前の回戦の始め（足りない・揃った）は open/new の門より先に kai_old・作らない', isOld(o.so_open, 2, 3) && o.so_open_h == null && isOld(o.so_new, 2, 3) && o.so_new_h == null, J([o.so_open, o.so_new]));
  ok('A STALEPT 前の回戦の点が足りない半荘の戻し＝kai_old（hanchan_id・kai 1・cur 3）・取り消したまま', okW(o.so_v1) && isOld(o.su_short, 1, 3, H[1]) && o.su_short_h?.voided === true, J([o.su_short, o.su_short_h]));
  ok('A STALEPT 今の回戦の点が足りない半荘の戻し＝今まで通り ok', okW(o.su_cur) && o.su_cur_h?.voided === false && okW(o.so_v2), J([o.su_cur, o.su_cur_h, o.so_v2]));
  ok('A STALEPT 前の回戦の点が揃った半荘の戻し＝今まで通り ok（kai 2 のまま）', okW(o.su_fv) && okW(o.su_full) && o.su_full_h?.voided === false && o.su_full_h?.kai === 2, J([o.su_fv, o.su_full, o.su_full_h]));
  ok('A league_save で区切った後も鎖の最後の卓の kai が続く（3）', okW(o.ls) && o.ls_t2?.next != null && o.ls_cl?.id !== T2 && o.ls_cl?.kai === 3, J([o.ls, o.ls_t2, o.ls_cl]));
  ok('A リーグでない日＝bad at table_id', isBad(o.e_plain, 'table_id'), J(o.e_plain));
  ok('A 締めた日＝settled', o.e_settled?.ok === false && o.e_settled?.err === 'settled' && o.e_settled?.table_id === TS, J(o.e_settled));
  ok('A 取り消した卓＝bad at table_id', isBad(o.e_void, 'table_id'), J(o.e_void));
  // 読み：卓は kai をいつも・半荘は kai>1 だけ
  const rd = (k) => pick(o[k]);
  const room = rd('rd_room'), l2 = rd('rd_l2'), l3 = rd('rd_l3'), acc = rd('rd_acc');
  ok('A 読み room（v2）：卓に kai 1・kai 1 の半荘に kai の鍵なし', room.t[TP]?.kai === 1 && room.h[H[11]] && !('kai' in room.h[H[11]]), J([room.t[TP], room.h[H[11]]]).slice(0, 600));
  const lgOk = (x) => x.t[T1]?.kai === 2 && x.t[T2]?.kai === 3 && x.h[H[0]] && !('kai' in x.h[H[0]]) && !x.h[H[3]] && x.h[H[2]]?.kai === 2 && x.h[H[6]]?.kai === 3;
  ok('A 読み league（v2）：卓の kai・kai 1 の半荘は鍵なし・2 と 3 は鍵', lgOk(l2), J([l2.t[T1]?.kai, l2.t[T2]?.kai, l2.h[H[0]], l2.h[H[2]]]).slice(0, 800));
  ok('A 読み league（v3 頁）：同じ', lgOk(l3), J([l3.t[T1]?.kai, l3.t[T2]?.kai, l3.h[H[0]], l3.h[H[2]]]).slice(0, 800));
  // mj_account は at（1頁目の読み始め）より前に作った行だけ＝塊の中は now() が取引の始め→ 1時間後の at を渡す
  ok('A 読み mj_account：卓に kai・kai 1 の半荘は鍵なし・kai 2 は鍵', acc.t[T1]?.kai === 2 && acc.h[H[0]] && !('kai' in acc.h[H[0]]) && acc.h[H[2]]?.kai === 2, J([acc.t[T1], acc.h[H[0]], acc.h[H[2]], Object.keys(acc.h).length, o.rd_acc]).slice(0, 800));
  return L;
}

function checkB(o) {
  const L = []; const ok = (n, c, info) => L.push([n, !!c, info]);
  const errs = Object.keys(o).filter((k) => k.endsWith('_err'));
  ok('B 塊の中で思わぬ例外が無い', errs.length === 0, errs.map((k) => k + '=' + o[k]).join(' / '));
  const raised = Object.keys(o).filter((k) => o[k] && typeof o[k] === 'object' && 'raised' in o[k]);
  ok('B 呼びが例外を投げていない', raised.length === 0, raised.map((k) => k + '=' + o[k].raised).join(' / '));
  ok('B 台（今の形の行を mj_write で積んだ）', o.mb?.room_id && okAll(o, 'bb') && okW(o.bb2), J(Object.keys(o).filter((k) => /^bb/.test(k)).map((k) => [k, o[k]])).slice(0, 800));
  ok('B 列を落としてから当てた（0→2）', o.cols0 === 0 && o.cols1 === 2, J([o.cols0, o.cols1]));
  const s = o.s1 || {};
  const badH = Object.entries(EXP_H).filter(([n, k]) => s.h?.[hid[n]] !== k).map(([n, k]) => `${n}:${s.h?.[hid[n]]}≠${k}`);
  const badT = Object.entries(EXP_T).filter(([n, k]) => s.t?.[tid[n]] !== k).map(([n, k]) => `${n}:${s.t?.[tid[n]]}≠${k}`);
  const base = (n) => n.replace(/(late|n|[a-e])$/, '');   // c5late・c5n・c10a → c5・c5・c10
  const has = (pre) => !badH.some((x) => base(x.split(':')[0]) === pre) && !badT.some((x) => base(x.split(':')[0]) === pre);
  ok('B 同じ4人3半荘＝1・1・1／卓 1', has('c1'), J([badH, badT]));
  ok('B 2半荘のあと替わる＝1・1・2／卓 2', has('c2'), J([badH, badT]));
  ok('B A→B→A＝1・2・3／卓 3', has('c3'), J([badH, badT]));
  ok('B 取り消し 頭・間・終わり＝直前の kai（頭は1）／卓 2', has('c4'), J([badH, badT]));
  ok('B 鎖をまたぐ＋late＝chainView の順（late は前の卓の中）＝1・1・1・2／鎖の卓は全部 2', has('c5') && s.t?.[tid.c5n] === 2, J([badH, badT]));
  ok('B 席の鍵の並びだけ違う同じ4人＝同じ回戦', has('c6'), J([badH, badT]));
  ok('B 最後の半荘の後に table_seats・人が違う＝卓は＋1（2）・半荘は 1', has('c7'), J([badH, badT]));
  ok('B L でない人が入れて t.seats が古い（席替えは半荘より前）＝＋1 しない', has('c8'), J([badH, badT]));
  ok('B 履歴が在っても人が同じ（並び違い・大文字混じり）＝＋1 しない', has('c9'), J([badH, badT]));
  ok('B 席替えの履歴が半荘より前＝＋1 しない', has('c10'), J([badH, badT]));
  ok('B 同じ組の [hanchan_start, table_seats]（at＜created_at）＝＋1 しない', has('c11'), J([badH, badT]));
  ok('B at と created_at が等しい＝＋1 しない', has('c12'), J([badH, badT]));
  ok('B 締めた日・席替えあり・未打ち＝＋1 しない', has('c13'), J([badH, badT]));
  ok('B hanchan_seats で人を直した（table_seats の履歴なし）＝＋1 しない', has('c14'), J([badH, badT]));
  ok('B リーグでない日＝全部 1（席替えの履歴が後でも）', has('c15'), J([badH, badT]));
  ok('B 半荘0の鎖＝1', has('c16'), J([badH, badT]));
  ok('B 期待値の全部（半荘 ' + Object.keys(EXP_H).length + '・卓 ' + Object.keys(EXP_T).length + '）', badH.length === 0 && badT.length === 0, J([badH, badT]));
  ok('B もう一度当てても変わらない', o.s2 && J(o.s2) === J(o.s1) && J(o.vb2) === J(o.vb1), J([o.vb1, o.vb2]));
  ok('B read_ver +1・リーグの日（開いた日も締めた日も）の day_ver＝新しい read_ver・ふつうの日は変えない', o.vb1?.rv === o.vb0?.rv + 1 && o.vb1?.d1 === o.vb1?.rv && o.vb1?.dc === o.vb1?.rv && o.vb1?.dp === o.vb0?.dp, J([o.vb0, o.vb1]));
  const l2 = pick(o.rb_l2), l3 = pick(o.rb_l3);
  const kaiIn = (x) => x.t[tid.c2]?.kai === 2 && x.h[hid.c2c]?.kai === 2 && x.h[hid.c2a] && !('kai' in x.h[hid.c2a]) && x.h[hid.c3c]?.kai === 3;
  ok('B 当てる前の read_ver を since にした mj_read league（v2）＝same でなく kai が入って返る', o.rb_l2?.ok !== false && o.rb_l2?.same !== true && kaiIn(l2), J([o.rb_l2?.ok, o.rb_l2?.same, l2.t[tid.c2], l2.h[hid.c2c]]).slice(0, 600));
  ok('B 同じく mj_read league（v3 頁）', o.rb_l3?.ok !== false && o.rb_l3?.same !== true && kaiIn(l3), J([o.rb_l3?.ok, o.rb_l3?.same, l3.t[tid.c2], l3.h[hid.c2c]]).slice(0, 600));
  return L;
}

let pass = 0, fail = 0;
const say = (name, c, info) => { if (c) { pass++; console.log('  ✓ ' + name); } else { fail++; console.log('  ✗ ' + name + (info ? ' — ' + String(info).slice(0, 900) : '')); } };
for (const [w, ck] of [['A', checkA], ['B', checkB]]) {
  const x = await run(w);
  if (x.err) say(w + ' 塊が回った', false, x.err); else { for (const [n, c, info] of ck(x.out)) say(n, c, info); if (w === 'A') for (const [n, c, info] of checkC(x.out)) say(n, c, info); }
}
{
  const { text } = await mq(`select (select count(*)::int from auth.users where email like '%@${MAIL}') as u, (select count(*)::int from mahjong.rooms where name like '${NB}%') as r,
    (select count(*)::int from information_schema.columns where table_schema = 'mahjong' and table_name in ('tables', 'hanchans') and column_name = 'kai') as c`);
  let j = null; try { j = JSON.parse(text)[0]; } catch (_) { /* 字 */ }
  say('倉庫に試しの人・部屋が残っていない・kai の列は2つとも在る（落としたのは塊の中だけ）', j && j.u === 0 && j.r === 0 && j.c === 2, text.slice(0, 200));
}
console.log(`
kai5w: ${pass} passed, ${fail} failed`);
process.exitCode = fail ? 1 : 0;
