/* k2s.live.mjs — ★K-2 small：履歴の読み（mj_read 'history'）と hanchan_void の untouched_after の守り★（手元・鍵が要る＝tests-no-ci.json）
 * 定め memory/mahjong_tataki_2026-11-20/k2s_sadame_v3.md §2・§2b・§5（設計前 taiketsu r2 止め0）。
 *   A＝持ち主（M0 につなぐ）・B＝入（つながない）・C＝部屋の人でない・D＝入（M3 につないで抜ける）。
 *   組：g1 台（member_add・session・table・seats・hanchan_start H1）／g2 A の member_link（W の外だけ＝読みに出ない）／g3 B の cell_set H1／
 *       g4 B の extra_add ±3／g5 A の member_rename／g6 A の hanchan_start H2（後に触らない）／g7 A の hanchan_start H3（点なし）／g8 hanchan_seats H3（席だけ）／
 *       g9 D の link と抜け（W の外）
 *   hx（K-2 k2scr_sadame v3.1 §2a hidden・塊で戻す）：H4（tobi_to 古い形 {"1":0}）／ht B の cell_set 席1 -5000（飛んだ＝tobi_auto）／hs cell_set＋tobi_set／
 *       hi 持ち主のアカウントを消して B の cell_set（owner_inherit が同じ組）→ 読み hx_r
 *   hk（K-2 v7.1 k2_sadame_v7 §3・§4：飛び賞・供託も戻す）：T3・H5（tobi_to 古い形 {"3":0}・ルールは供託 kieru）を台に、
 *       (a) 点＋tobi_set＋kyotaku_set (b) tobi_set だけ (c) kyotaku_set だけ (d) 点で飛んで倉庫が tobi_auto を書いた組 を1つずつ書き、
 *       履歴に hidden 0 で出る・lib の revertPlan が出す op＝送った逆の op・送ると点・tobi_to・供託・半荘の pt10 が前と同じ、を数える
 * 全部を1つの塊の中で書いて戻す（倉庫に何も残さない・最後に残りを数える）。
 * --waza：倉庫の関数をわざと壊して、狙った行が赤になるか（壊した関数は塊の初めに当てる＝塊ごと戻る）
 * 使い方: node tests/k2s.live.mjs [--waza]
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { stripJsComments } from '../scripts/apply-schema.mjs';
import { rulesOk, defaultRules } from '../lib/rules.mjs';
import { revertPlan } from '../lib/revert.mjs';
import { hanchanView, canon } from '../lib/room-state.mjs';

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
const MAIL = 'mj-k2s.invalid';
const NB = 'k2s' + crypto.randomBytes(3).toString('hex');
const PASS = '5093';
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
const RD = (key, args) => `${RS} ${T(key, `public.mj_read(ra, 'history', ${args})`)}`;
const HMAX = (key) => ROW(key, `select max(h.id) from mahjong.history h where h.room_id = ra`);
const VOID = (key, hid, extra) => W(key, [{ op: 'hanchan_void', hanchan_id: hid, ...extra }]);
const VOIDX = (key, hid, expr) => `${RS} ${T(key, `public.mj_write(ra, gen_random_uuid(), jsonb_build_array(jsonb_build_object('op', 'hanchan_void', 'hanchan_id', '${hid}', 'untouched_after', ${expr})))`)}`;
const vrow = (key, hid) => ROW(key, `select h.voided from mahjong.hanchans h where h.id = '${hid}'`);

const R4 = (() => { const x = rulesOk({ ...defaultRules(4), rate: 100, chip_pt10: 20, kyotaku_end: 'kieru' }); /* kieru＝hk の kyotaku_set が通る（他の半荘は供託 0 のまま） */ if (!x.ok) throw new Error('ルール ' + J(x)); return x.rules; })();
const NAMES = ['山田', '鈴木', '佐藤', '高橋'];
const M = NAMES.map(() => U());
const S1 = U(), T1 = U(), H1 = U(), H2 = U(), H3 = U(), H4 = U(), T2 = U(), T3 = U(), H5 = U();
/* hk（v7.1）：H5 は全部の版 1 から＝書いた後の版は 2。逆の op＝revertPlan が出す並び（点は新しい行から・飛び賞と供託は後ろ） */
const C5 = [40000, 30000, 20000, 10000], TB0 = { 3: 0 };
const HK = {
  a: { ops: [{ op: 'cell_set', hanchan_id: H5, seat: 3, value: -5000, base_version: 1 }, { op: 'cell_set', hanchan_id: H5, seat: 0, value: 54000, base_version: 1 },
    { op: 'tobi_set', hanchan_id: H5, tobi_to: { r: [0] }, base_version: 1 }, { op: 'kyotaku_set', hanchan_id: H5, value: 1000, base_version: 1 }],
    kinds: ['cell_set', 'cell_set', 'tobi_set', 'kyotaku_set'],
    inv: [{ op: 'cell_set', hanchan_id: H5, seat: 0, value: 40000, base_version: 2 }, { op: 'cell_set', hanchan_id: H5, seat: 3, value: 10000, base_version: 2 },
      { op: 'kyotaku_set', hanchan_id: H5, value: 0, base_version: 2 }, { op: 'tobi_set', hanchan_id: H5, tobi_to: TB0, base_version: 2 }] },
  b: { ops: [{ op: 'tobi_set', hanchan_id: H5, tobi_to: { r: [2] }, base_version: 1 }], kinds: ['tobi_set'], inv: [{ op: 'tobi_set', hanchan_id: H5, tobi_to: TB0, base_version: 2 }] },
  c: { ops: [{ op: 'kyotaku_set', hanchan_id: H5, value: 2000, base_version: 1 }], kinds: ['kyotaku_set'], inv: [{ op: 'kyotaku_set', hanchan_id: H5, value: 0, base_version: 2 }] },
  d: { ops: [{ op: 'cell_set', hanchan_id: H5, seat: 3, value: -5000, base_version: 1 }, { op: 'cell_set', hanchan_id: H5, seat: 0, value: 55000, base_version: 1 }],
    kinds: ['cell_set', 'cell_set', 'tobi_auto'],
    inv: [{ op: 'cell_set', hanchan_id: H5, seat: 0, value: 40000, base_version: 2 }, { op: 'cell_set', hanchan_id: H5, seat: 3, value: 10000, base_version: 2 }, { op: 'tobi_set', hanchan_id: H5, tobi_to: TB0, base_version: 2 }] },
};
const ROOM = (key) => `${RS} ${T(key, `public.mj_read(ra, 'room', '{}'::jsonb)`)}`;
const BASE = [
  ...M.map((id, i) => ({ op: 'member_add', member_id: id, name: NAMES[i] })),
  { op: 'session_add', session_id: S1, date: '2026-11-29', rate: 100 },
  { op: 'table_add', table_id: T1, session_id: S1, label: '卓1' }, { op: 'table_seats', table_id: T1, seats: M },
  { op: 'hanchan_start', hanchan_id: H1, table_id: T1, seats: M, cells: [40000, 30000, 20000, 10000] },
];

const mkSql = (prefix = '') => `do ${q('k2s')} declare res jsonb := '{}'; r jsonb; i int; ra uuid;
  us uuid[] := '{}'; ss uuid[] := '{}';
begin
  ${prefix}
  for i in 1..4 loop us := us || gen_random_uuid(); ss := ss || gen_random_uuid(); end loop;
  insert into auth.users (id, email, aud, role, is_anonymous) select u, u::text || '@${MAIL}', 'authenticated', 'authenticated', false from unnest(us) u; insert into mahjong.accounts (user_id) select u from unnest(us) u on conflict (user_id) do nothing;
  insert into auth.sessions (id, user_id) select ss[k], us[k] from generate_series(1, 4) k;
  ${undo('s', `delete from mahjong.limits where kind like 'create:%' or kind like 'join:%';
    ${ROW('us', 'to_jsonb(us)')}
    ${asWho(1)}
    ${T('made', `public.mj_room_create(gen_random_uuid(), ${lit(NB)}, ${lit(PASS)}, ${jb(R4)}, jsonb_build_object('url_token_hash', md5(random()::text) || md5(random()::text)))`)}
    ra := (r->>'room_id')::uuid;
    insert into mahjong.room_accounts (room_id, user_id, role, joined_via) values (ra, us[2], 'nyu', 'name'), (ra, us[4], 'nyu', 'name');
    ${W('g1', BASE)}
    ${W('g2', [{ op: 'member_link', member_id: M[0] }])}
    ${asWho(2)} ${W('g3', [{ op: 'cell_set', hanchan_id: H1, seat: 0, value: 41000, base_version: 1 }])}
    ${W('g4', [{ op: 'extra_add', table_id: T1, member_id: M[1], kind: 'chip', add: 3 }, { op: 'extra_add', table_id: T1, member_id: M[2], kind: 'chip', add: -3 }])}
    ${asWho(1)} ${W('g5', [{ op: 'member_rename', member_id: M[2], name: '佐藤2' }])}
    ${W('g6', [{ op: 'hanchan_start', hanchan_id: H2, table_id: T1, seats: M, cells: [35000, 30000, 25000, 10000] }])} ${HMAX('g6max')}
    ${W('g7', [{ op: 'hanchan_start', hanchan_id: H3, table_id: T1, seats: M, cells: [30000, null, null, null] }])} ${HMAX('g7max')}
    ${W('g8', [{ op: 'hanchan_seats', hanchan_id: H3, seats: [M[1], M[0], M[2], M[3]] }])}
    ${asWho(4)} ${W('g9a', [{ op: 'member_link', member_id: M[3] }])} ${W('g9b', [{ op: 'room_leave' }])}
    ${HMAX('allmax')}
    ${asWho(2)}
    ${RD('r1', `'{}'::jsonb`)}
    ${RD('rnull', 'null')}
    ${RD('p1', `'{"limit": 2}'::jsonb`)}
    ${RD('p2', `jsonb_build_object('limit', 2, 'before_id', res->'p1'->'next_before')`)}
    ${RD('b0', `'{"limit": 0}'::jsonb`)} ${RD('b51', `'{"limit": 51}'::jsonb`)} ${RD('bs', `'{"before_id": "9"}'::jsonb`)} ${RD('bf', `'{"before_id": 1.5}'::jsonb`)}
    ${asWho(3)} ${RD('rc', `'{}'::jsonb`)}
    ${asWho(4)} ${RD('rd', `'{}'::jsonb`)}
    ${asWho(1)} ${RD('ra', `'{}'::jsonb`)}
    ${VOIDX('v1', H3, `(res->>'g7max')::bigint`)} ${vrow('v1_h', H3)}
    ${undo('v2', `${VOIDX('v2', H2, `(res->>'g6max')::bigint`)} ${vrow('v2_h', H2)}`)}
    ${undo('v3', `${VOID('v3', H1, {})} ${vrow('v3_h', H1)}`)}
    ${undo('v5', `${VOIDX('v5', H1, `(res->>'allmax')::bigint`)} ${vrow('v5_h', H1)}`)}
    ${VOIDX('v4s', H2, `'x'::text`)} ${VOIDX('v4n', H2, '-1')} ${vrow('v4_h', H2)}
    ${undo('v6', `${W('v6', [{ op: 'hanchan_unvoid', hanchan_id: H2, untouched_after: 1 }])}`)}
    ${undo('i1', `${W('i1', [{ op: 'cell_set', hanchan_id: H1, seat: 0, value: 40000, base_version: 2 }])}
      ${ROW('i1_c', `select jsonb_build_object('v', c.value, 'ver', c.version) from mahjong.cells c where c.hanchan_id = '${H1}' and c.seat = 0`)}`)}
    ${undo('hx', `${asWho(1)} ${W('h4', [{ op: 'table_add', table_id: T2, session_id: S1, label: '卓2' }, { op: 'table_seats', table_id: T2, seats: M }, { op: 'hanchan_start', hanchan_id: H4, table_id: T2, seats: M, cells: [40000, 30000, 20000, 10000], tobi_to: { 1: 0 } }])}
      ${asWho(2)} ${W('ht', [{ op: 'cell_set', hanchan_id: H4, seat: 1, value: -5000, base_version: 1 }])}
      ${ROW('ht_auto', `select count(*)::int from mahjong.history h where h.room_id = ra and h.op = 'tobi_auto'`)}
      ${RS} ${T('hs', `public.mj_write(ra, gen_random_uuid(), jsonb_build_array(jsonb_build_object('op', 'cell_set', 'hanchan_id', '${H4}', 'seat', 0, 'value', 41000, 'base_version', 1),
        jsonb_build_object('op', 'tobi_set', 'hanchan_id', '${H4}', 'tobi_to', '{"r": [1]}'::jsonb, 'base_version', (select x.tobi_version from mahjong.hanchans x where x.id = '${H4}'))))`)}
      delete from auth.users where id = us[1];
      ${W('hi', [{ op: 'cell_set', hanchan_id: H4, seat: 2, value: 21000, base_version: 1 }])}
      ${ROW('hi_inh', `select count(*)::int from mahjong.history h where h.room_id = ra and h.op = 'owner_inherit'`)}
      ${RD('hx_r', `'{}'::jsonb`)}`)}
    ${undo('hk', `${asWho(1)} ${W('k0', [{ op: 'table_add', table_id: T3, session_id: S1, label: '卓3' }, { op: 'table_seats', table_id: T3, seats: M }, { op: 'hanchan_start', hanchan_id: H5, table_id: T3, seats: M, cells: C5, tobi_to: TB0 }])}
      ${asWho(2)} ${ROOM('k_st0')}
      ${Object.entries(HK).map(([x, c]) => undo('k' + x, `${W('k' + x + '_w', c.ops)} ${RD('k' + x + '_r', `'{"limit": 1}'::jsonb`)} ${ROOM('k' + x + '_st')} ${W('k' + x + '_u', c.inv)} ${ROOM('k' + x + '_st2')}`)).join('\n      ')}`)}
    `)}
  raise exception 'MJRESULT%', res::text;
end ${q('k2s')};`;

async function runA(prefix) {
  const { text } = await mq(mkSql(prefix));
  let msg = text; try { msg = JSON.parse(text).message || text; } catch (_) { /* 字 */ }
  const at = msg.indexOf('MJRESULT');
  if (at < 0) return { err: msg.slice(0, 800) };
  try { return { out: JSON.parse(msg.slice(at + 8).split(String.fromCharCode(10))[0]) }; } catch (e) { return { err: '結果が読めない ' + e.message }; }
}

const isErr = (x, err, what) => x?.ok === false && x?.err === err && (what == null || x?.what === what || x?.at === what || x?.at?.what === what);
const groupsOf = (x) => (Array.isArray(x?.groups) ? x.groups : []);
const hasOp = (g, op) => (g.rows || []).some((w) => w.op === op);
const find = (x, pred) => groupsOf(x).find(pred);
function check(o) {
  const L = [];
  const ok = (n, c, info) => L.push([n, !!c, info]);
  const errs = Object.keys(o).filter((k) => k.endsWith('_err'));
  ok('塊の中で思わぬ例外が無い', errs.length === 0, errs.map((k) => k + '=' + o[k]).join(' / '));
  const G0 = groupsOf(o.r1);
  const raised = Object.keys(o).filter((k) => o[k] && typeof o[k] === 'object' && 'raised' in o[k]);
  ok('呼びが例外を投げていない', raised.length === 0, raised.map((k) => k + '=' + o[k].raised).join(' / '));
  const HX = groupsOf(o.hx_r);
  const onH4 = (g, v) => (g.rows || []).some((w) => w.op === 'cell_set' && w.row_key?.hanchan_id === H4 && w.after_value === v);
  const hS4 = HX.find((g) => g.rows.some((w) => w.op === 'hanchan_start' && w.tbl === 'hanchans' && w.row_key?.id === H4));
  const hT = HX.find((g) => onH4(g, -5000)), hS = HX.find((g) => onH4(g, 41000)), hI = HX.find((g) => onH4(g, 21000));
  ok('§2a 台：H4・ht・hs・hi が ok・tobi_auto の行が1・owner_inherit の行が在る', ['h4', 'ht', 'hs', 'hi'].every((k) => o[k]?.ok === true) && o.ht_auto === 1 && o.hi_inh > 0 && o.hx_r?.ok === true,
    J(['h4', 'ht', 'hs', 'hi', 'ht_auto', 'hi_inh'].map((k) => [k, o[k]])));
  ok('§2a hidden 全部の組に整数で在る（r1・hx_r）', [...groupsOf(o.r1), ...HX].every((g) => Number.isInteger(g.hidden) && g.hidden >= 0), J([...groupsOf(o.r1), ...HX].map((g) => g.hidden)));
  ok('§2a hidden tobi_auto：点で飛んで古い形の鍵が消えた組＝0・tobi_auto の行が出る（v7.1 で W）', hT?.hidden === 0 && hasOp(hT, 'tobi_auto'), J(hT && [hT.hidden, hT.rows.map((w) => w.op)]));
  ok('§2a hidden tobi_set：cell_set＋tobi_set の組＝0・tobi_set の行が出る（v7.1 で W）', hS?.hidden === 0 && hasOp(hS, 'tobi_set'), J(hS && [hS.hidden, hS.rows.map((w) => w.op)]));
  ok('§2a hidden 継ぎ：owner_inherit が同じ組でも 0（cell_set だけ数えない）', hI?.hidden === 0 && !hasOp(hI, 'owner_inherit'), J(hI && [hI.hidden, hI.rows.map((w) => w.op)]));
  ok('§2a hidden W だけの組＝0（g3〜g7）／W の外の行の数＝g1 7（member_add 4・session・table・seats）・H4 の組 2（table_add・table_seats）', hS4?.hidden === 2 && G0.filter((g) => g.max_id !== G0[G0.length - 1].max_id).every((g) => g.hidden === 0) && G0[G0.length - 1].hidden === 7,
    J([hS4?.hidden, G0.map((g) => g.hidden)]));
  ok('台：部屋・書き g1〜g9 が全部 ok', o.made?.room_id && ['g1', 'g2', 'g3', 'g4', 'g5', 'g6', 'g7', 'g8', 'g9a', 'g9b'].every((k) => o[k]?.ok === true),
    J(['g1', 'g2', 'g3', 'g4', 'g5', 'g6', 'g7', 'g8', 'g9a', 'g9b'].map((k) => [k, o[k]])));
  const G = groupsOf(o.r1);
  const W7 = ['hanchan_start', 'hanchan_void', 'hanchan_unvoid', 'cell_set', 'extra_set', 'extra_add', 'member_rename', 'tobi_set', 'tobi_auto', 'kyotaku_set'];
  ok('§2 入の人が読める（ok・組6＝g1 g3 g4 g5 g6 g7・g2 g8（席替え＝W の外）g9 は出ない・more false）', o.r1?.ok === true && G.length === 6 && o.r1.more === false && o.r1.next_before == null, J(o.r1).slice(0, 600));
  ok('§2 新しい組から（max_id が減る順）・組の中は id の順', G.every((g, k) => k === 0 || G[k - 1].max_id > g.max_id) && G.every((g) => g.rows.every((w, k) => k === 0 || g.rows[k - 1].id < w.id)), J(G.map((g) => g.max_id)));
  ok('§2 S1 W の op の行だけ（member_add・session・table・link・leave の行は op の名も出ない）', G.every((g) => g.rows.every((w) => W7.includes(w.op))), J(G.flatMap((g) => g.rows.map((w) => w.op))));
  const us = Array.isArray(o.us) ? o.us : [];
  const txt = J(o.r1) + J(o.p1) + J(o.p2) + J(o.ra) + J(o.hx_r);
  ok('§2 S1 読みの出しにアカウントの番号（auth.users の4人）が1つも無い・actor_user_id の欄も無い', us.length === 4 && us.every((u) => !txt.includes(u)) && !txt.includes('actor_user_id'), J(us));
  const gStart1 = find(o.r1, (g) => g.rows.some((w) => w.op === 'hanchan_start' && w.row_key?.id === H1 && w.tbl === 'hanchans'));
  const gCell = find(o.r1, (g) => hasOp(g, 'cell_set'));
  const gEx = find(o.r1, (g) => hasOp(g, 'extra_add'));
  const gRn = find(o.r1, (g) => hasOp(g, 'member_rename'));
  const gH2 = find(o.r1, (g) => g.rows.some((w) => w.tbl === 'hanchans' && w.row_key?.id === H2));
  const gH3 = find(o.r1, (g) => g.rows.some((w) => w.op === 'hanchan_start' && w.tbl === 'hanchans' && w.row_key?.id === H3));
  ok('§2 押した人：A の組＝M0 の名（つないだ）・役 owner／B の組＝名 null・役 nyu', gStart1?.actor_name === '山田' && gStart1?.actor_role === 'owner' && gCell?.actor_name == null && gCell?.actor_role === 'nyu' && gRn?.actor_name === '山田',
    J([gStart1 && [gStart1.actor_name, gStart1.actor_role], gCell && [gCell.actor_name, gCell.actor_role], gRn?.actor_name]));
  ok('§2 g1 は hanchan_start の行と点4つの行（cells）が出る・before null', gStart1 && gStart1.rows.filter((w) => w.tbl === 'cells' && w.row_key?.hanchan_id === H1).length === 4 && gStart1.rows.every((w) => w.before_value == null), J(gStart1?.rows).slice(0, 400));
  ok('§2 cell_set の行＝before 40000 after 41000 after_version 2', gCell && gCell.rows.length === 1 && gCell.rows[0].before_value === 40000 && gCell.rows[0].after_value === 41000 && gCell.rows[0].after_version === 2, J(gCell));
  ok('§2 extra_add の行（新しい行＝before null・after ±3・version 1）', gEx && gEx.rows.length === 2 && gEx.rows.every((w) => w.before_value == null && w.after_version === 1 && Math.abs(w.after_value) === 3), J(gEx));
  ok('§2 member_rename の行＝before 佐藤 after 佐藤2', gRn && gRn.rows[0].before_value === '佐藤' && gRn.rows[0].after_value === '佐藤2', J(gRn));
  ok('§2 touched：H1 は後の cell_set で true・H2 は後に誰も触らず false・H3 は席替えだけで true（S3）',
    gStart1?.touched?.[H1] === true && gH2?.touched?.[H2] === false && gH3?.touched?.[H3] === true, J([gStart1?.touched, gH2?.touched, gH3?.touched]));
  ok('§2 hanchan_start の無い組の touched は {}', gCell && J(gCell.touched) === '{}' && J(gRn?.touched) === '{}', J([gCell?.touched, gRn?.touched]));
  ok('§2 args null も読める（同じ6組）', o.rnull?.ok === true && groupsOf(o.rnull).length === 6, J(o.rnull).slice(0, 200));
  const P1 = groupsOf(o.p1), P2 = groupsOf(o.p2);
  ok('§2 頁：limit 2＝新しい2組・more true・next_before＝2組目の min_id', P1.length === 2 && o.p1.more === true && o.p1.next_before === P1[1].min_id && P1[0].group_id === G[0].group_id && P1[1].group_id === G[1].group_id, J([o.p1?.more, o.p1?.next_before, P1.map((g) => g.min_id)]));
  ok('§2 頁：before_id で次の2組（重ならない・続き）・組は割れない（行の数が全部の読みと同じ）', P2.length === 2 && P2[0].group_id === G[2].group_id && P2[1].group_id === G[3].group_id && J(P2.map((g) => g.rows.length)) === J([G[2].rows.length, G[3].rows.length]), J(P2.map((g) => g.group_id)));
  ok('§2 形の誤り：limit 0・51＝bad limit／before_id 字・1.5＝bad before_id', isErr(o.b0, 'bad', 'limit') && isErr(o.b51, 'bad', 'limit') && isErr(o.bs, 'bad', 'before_id') && isErr(o.bf, 'bad', 'before_id'), J([o.b0, o.b51, o.bs, o.bf]));
  ok('§2 部屋の人でない C・抜けた D は gone（中身なし）', isErr(o.rc, 'gone') && isErr(o.rd, 'gone') && !('groups' in (o.rc || {})) && !('groups' in (o.rd || {})), J([o.rc, o.rd]));
  ok('§2 持ち主も読める（同じ6組）', o.ra?.ok === true && groupsOf(o.ra).length === 6, J(o.ra).slice(0, 200));
  ok('§2b 守り：席替えだけの後の H3 を untouched_after＝g7 の後で消す → conflict changed（hanchan_id）・H3 は消えない', o.v1?.ok === false && o.v1?.err === 'conflict' && o.v1?.at?.what === 'changed' && o.v1?.at?.hanchan_id === H3 && o.v1_h === false, J([o.v1, o.v1_h]));
  ok('§2b 守り：誰も触っていない H2 を untouched_after＝g6 の後で消す → ok・消えた', o.v2?.ok === true && o.v2_h === true, J([o.v2, o.v2_h]));
  ok('§2b 鍵が無い＝今まで通り（後に触った H1 でも消せる）', o.v3?.ok === true && o.v3_h === true, J([o.v3, o.v3_h]));
  ok('§2b 鍵が今の最後の後なら H1 も消せる', o.v5?.ok === true && o.v5_h === true, J([o.v5, o.v5_h]));
  ok('§2b 形の誤り：字・負＝bad what untouched_after・H2 はそのまま', isErr(o.v4s, 'bad', 'untouched_after') && isErr(o.v4n, 'bad', 'untouched_after') && o.v4_h === false, J([o.v4s, o.v4n, o.v4_h]));
  ok('§2b unvoid は untouched_after を受けない（bad）', o.v6?.ok === false && o.v6?.err === 'bad', J(o.v6));
  ok('§1 逆の書き（ふつうの cell_set before に・base_version＝after_version）→ ok・40000・版 3', o.i1?.ok === true && o.i1_c?.v === 40000 && o.i1_c?.ver === 3, J([o.i1, o.i1_c]));
  // K-2 v7.1（hk）
  const H5of = (x) => (x?.ok === true && Array.isArray(x.st?.hanchans) ? x.st.hanchans.find((h) => h.hanchan_id === H5) : null);
  const T5of = (x) => (x?.ok === true && Array.isArray(x.st?.tables) ? x.st.tables.find((t) => t.table_id === T3) : null);
  const pt = (x) => { const h = H5of(x), t = T5of(x); if (!h || !t) return null; const v = hanchanView(t.rules, h); return J([v.ok, v.pt10, v.tobiPt10, v.why]); };
  const h0 = H5of(o.k_st0);
  ok('K-2 v7.1 台：H5 が書けて読める（古い形 {3:0}・供託 0・版 1）', o.k0?.ok === true && h0 && canon(h0.tobi_to) === canon(TB0) && h0.lost === 0 && h0.version === 1 && h0.tobi_version === 1, J([o.k0, h0]));
  for (const [x, c] of Object.entries(HK)) {
    const g = groupsOf(o['k' + x + '_r'])[0];
    const ops = g ? g.rows.map((w) => w.op) : null;
    ok(`K-2 v7.1 (${x}) 書けた・履歴に hidden 0 で全部の行が出る`, o['k' + x + '_w']?.ok === true && g?.hidden === 0 && J([...ops].sort()) === J([...c.kinds].sort()), J([o['k' + x + '_w'], g && g.hidden, ops]));
    const pl = g && o['k' + x + '_st']?.ok ? revertPlan(g, o['k' + x + '_st'].st) : null;
    ok(`K-2 v7.1 (${x}) revertPlan の op＝送った逆の op`, pl?.ok === true && J(pl.ops) === J(c.inv), J(pl));
    const h2 = H5of(o['k' + x + '_st2']);
    ok(`K-2 v7.1 (${x}) 逆を送ると点・tobi_to・供託・pt10 が前と同じ`, o['k' + x + '_u']?.ok === true && h0 && h2 && J(h2.cells) === J(h0.cells) && canon(h2.tobi_to) === canon(h0.tobi_to) && h2.lost === h0.lost && pt(o['k' + x + '_st2']) === pt(o.k_st0) && pt(o['k' + x + '_st']) !== pt(o.k_st0) || (x === 'b' && o['k' + x + '_u']?.ok === true && h2 && canon(h2.tobi_to) === canon(h0.tobi_to) && pt(o['k' + x + '_st2']) === pt(o.k_st0)),
      J([o['k' + x + '_u'], h2 && [h2.cells, h2.tobi_to, h2.lost], pt(o['k' + x + '_st']), pt(o['k' + x + '_st2']), pt(o.k_st0)]));
  }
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
const brkFn = (name, sig, pairs) => {
  let t = fnText(name);
  for (const [from, to] of pairs) { if (!t.includes(from)) throw new Error(`壊す字が無い: ${from.slice(0, 80)}`); t = t.split(from).join(to); }
  return t + `\nrevoke all on function ${name}(${sig}) from public, anon, authenticated;` + (name.startsWith('public.') ? `\ngrant execute on function ${name}(${sig}) to authenticated;` : '');
};
const RDF = ['public.mj_read', 'uuid, text, jsonb'];
const OPF = ['mahjong_private.mj_w_op', 'uuid, uuid, text, uuid, int, jsonb'];
const WZ = [
  ['Z1 W の絞りを外す（全部の行を返す）', () => brkFn(...RDF, [["h.kind = 'row' and h.op = any(c_w) and", "h.kind = 'row' and"], ["w.kind = 'row' and w.op = any(c_w)),", "w.kind = 'row'),"]]),
    ['§2 S1 W の op の行だけ', '§2 S1 読みの出しにアカウント']],
  ['Z2 touched をいつも false', () => brkFn(...RDF, [["exists (select 1 from mahjong.history z\n                              where", "false and exists (select 1 from mahjong.history z\n                              where"]]), ['§2 touched']],
  ['Z3 守りを外す', () => brkFn(...OPF, [["if v_op = 'hanchan_void' and p_o ? 'untouched_after' then\n      v_x", "if false then\n      v_x"]]), ['§2b 守り：席替えだけ']],
  ['Z4 守りが cells だけ見る（席の行を見ない）', () => brkFn(...OPF, [["and ((z.tbl = 'hanchans' and z.row_key ->> 'id' = h.id::text) or (z.tbl = 'cells'", "and ((false) or (z.tbl = 'cells'"]]), ['§2b 守り：席替えだけ']],
  ['Z5 頁の境で組を割る（行の id で切る）', () => brkFn(...RDF, [["'next_before', case when v_hmore then (v_hist -> (pg_catalog.jsonb_array_length(v_hist) - 1) -> 'min_id') end", "'next_before', case when v_hmore then (v_hist -> (pg_catalog.jsonb_array_length(v_hist) - 1) -> 'max_id') end"]]), ['§2 頁']],
  ['Z6 hidden をいつも 0', () => brkFn(...RDF, [["'hidden', (select pg_catalog.count(*)::int", "'hidden', 0 * (select pg_catalog.count(*)::int"]]), ['§2a hidden W だけ']],
  ['Z7 c_w を v7.1 の前（7つ）に戻す', () => brkFn(...RDF, [["'member_rename', 'tobi_set', 'tobi_auto', 'kyotaku_set'];", "'member_rename'];"]]), ['K-2 v7.1', '§2a hidden tobi']],
  ['Z8 hidden が継ぎも数える', () => brkFn(...RDF, [["c_w || array['owner_inherit', 'league_inherit']", "c_w"]]), ['§2a hidden 継ぎ']],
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
  const a = await runA('');
  if (a.err) say('塊が回った', false, a.err);
  else for (const [n, c, info] of check(a.out)) say(n, c, info);
  await leftCheck();
  console.log(`\nk2s: ${pass} passed, ${fail} failed`);
  process.exitCode = fail ? 1 : 0;
} else {
  const base0 = await runA('');
  const b0 = base0.err ? null : check(base0.out);
  if (!b0 || b0.some(([, c]) => !c)) {
    console.log('★中止★ 壊す前の素の回りが緑でない＝--waza は数えない: ' + (base0.err || b0.filter(([, c]) => !c).map(([n]) => n).join(' ／ ')));
    process.exitCode = 1;
  } else {
    console.log(`  素の回り：${b0.length} passed, 0 failed（緑）`);
    let red = 0, n = 0;
    for (const [name, mk, wants] of WZ) {
      if (only && !name.includes(only)) continue;
      n++;
      const r = await runA(mk());
      const L = r.err ? null : check(r.out);
      const hit = L && L.filter(([nm, c]) => !c && wants.some((w) => nm.startsWith(w)));
      const good = !!hit && hit.length > 0;
      if (good) red++;
      console.log(`  ${good ? '✓' : '✗'} ${name} → ${r.err ? '塊が落ちた ' + r.err.slice(0, 200) : hit.length ? '赤：' + hit.map(([nm]) => nm).join(' ／ ') : '狙いが赤にならない'}`);
    }
    await leftCheck();
    console.log(`\nk2s --waza: ${red}/${n} 狙いが赤になった`);
    process.exitCode = red === n && fail === 0 ? 0 : 1;
  }
}
