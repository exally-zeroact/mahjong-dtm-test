/* mochichip.live.mjs — ★対局前のチップ・祝儀（mochi_chip の枚＋卓の mochi_chip_pt10）の倉庫を本物のテスト倉庫で叩く★（手元・鍵が要る＝tests-no-ci.json）
 * 定め mahjong_tataki_2026-11-20/sw2_4k_mochichip_sadame.md：§1-1〜5・§2(A)〜(F)・v2 S1 S2・赤の一覧。形は mochi.live.mjs の写し。
 * 倉庫だけを叩く（lib・画面は計算の席の分・写しとの突き合わせはその押しで足す）。場面ごとに塊の中で書いて戻す（倉庫に何も残さない）。
 * --waza：倉庫の関数をわざと壊して、狙った歩が赤になるか
 * 使い方: node tests/mochichip.live.mjs [--waza]
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { stripJsComments } from '../scripts/apply-schema.mjs';
import { rulesOk } from '../lib/rules.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = stripJsComments(fs.readFileSync(path.join(ROOT, 'js/supa-config.js'), 'utf8'));
const ref = /https:\/\/([a-z0-9]+)\.supabase\.co/.exec(/url:\s*'([^']+)'/.exec(src)[1])[1];
if (crypto.createHash('sha256').update(ref).digest('hex').slice(0, 16) !== '3f9e1d8e0f1061e2' || !/env:\s*'test'/.test(src)) {
  console.log('★中止★ 倉庫が khaw（test）でない（' + ref.slice(0, 4) + '…）＝1行も呼ばない'); process.exit(1);
}
const raw = fs.readFileSync(path.join(os.homedir(), '.supabase-token'), 'utf8').trim();
let token = raw; try { token = JSON.parse(raw).token; } catch (_) { /* 素の字 */ }
const WAZA = process.argv.includes('--waza');
const SCHEMA = fs.readFileSync(path.join(ROOT, 'supabase/schema.sql'), 'utf8').replace(/\r\n/g, '\n');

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
const MAIL = 'mj-mochichip.invalid';
const NB = 'mc' + crypto.randomBytes(3).toString('hex');
const PASS = '2741';
const EP = `floor(extract(epoch from now()))`;
const asWho = (i) => `perform set_config('request.jwt.claims', jsonb_build_object('sub', us[${i}], 'session_id', ss[${i}], 'role', 'authenticated', 'amr', jsonb_build_array(jsonb_build_object('method', 'password', 'timestamp', ${EP} - 5)))::text, true);`;
const RS = `delete from mahjong.limits where kind like 'write:%';`;
const jb = (x) => `${lit(J(x))}::jsonb`;
const T = (key, expr) => `begin r := ${expr}; exception when others then r := jsonb_build_object('raised', sqlerrm); end;
    res := res || jsonb_build_object('${key}', r);`;
// 文を流して sqlstate を残す（制約の確かめ用・raised に数えない）
const TRY = (key, stmt) => `begin ${stmt}; res := res || jsonb_build_object('${key}', 'ok'); exception when others then res := res || jsonb_build_object('${key}', jsonb_build_object('st', sqlstate, 'msg', sqlerrm)); end;`;
const undo = (key, body) => `
  begin
    ${body}
    raise exception 'MJUNDO';
  exception when others then
    if sqlerrm <> 'MJUNDO' then res := res || jsonb_build_object('${key}_err', sqlerrm); end if;
  end;`;


/* ── 台 ── */
const full = (r) => { const x = rulesOk(r); if (!x.ok) throw new Error('ルールが読めない ' + J(x)); return x.rules; };
const R3 = full({ players: 3, rate: 100 });
const R4 = full({ players: 4, rate: 100 });
const R4Y50 = full({ players: 4, rate: 50, yon3: true });   // 4人3打ち・レート 50（区切り＝鍵違い）
const M = [U(), U(), U(), U(), U()];                          // A B C D E（A B C が卓 T1 の席・D は名簿だけ・E は消した人）
const [A, B, C, Dm, E] = M;
const S1 = U(), T1 = U(), T2 = U(), T9 = U(), L1 = U(), SL = U(), TL = U();
const BASE_OPS = [
  ...M.map((id, i) => ({ op: 'member_add', member_id: id, name: 'ABCDE'[i] + '人' })),
  { op: 'member_active', member_id: E, active: false },
  { op: 'session_add', session_id: S1, date: '2026-12-01', rate: 100 },
  { op: 'table_add', table_id: T1, session_id: S1, label: '卓1' },
  { op: 'table_seats', table_id: T1, seats: [A, B, C] },
  { op: 'table_add', table_id: T9, session_id: S1, label: '卓9' },
  { op: 'league_create', league_id: L1, name: 'mochichip リーグ', date_from: '2026-11-01', date_to: null, players_main: 4, rules: R4 },
  { op: 'session_add', session_id: SL, date: '2026-12-01', rate: null, league_id: L1 },
  { op: 'table_add', table_id: TL, session_id: SL, label: 'L卓' },
];
const es = (t, m, value, bv = 0) => ({ op: 'extra_set', table_id: t, member_id: m, kind: 'mochi', value, base_version: bv });
const ec = (t, m, value, bv = 0) => ({ op: 'extra_set', table_id: t, member_id: m, kind: 'mochi_chip', value, base_version: bv });
const mc = (t, pt10, bv) => ({ op: 'mochi_chip', table_id: t, pt10, base_version: bv });
const mr = (t, rate, bv) => ({ op: 'mochi_rate', table_id: t, rate, base_version: bv });
const tr = (rules, id = T2, tid = T1) => ({ op: 'table_rules', table_id: tid, new_table_id: id, rules });
const PAPER = [es(T1, A, 305), es(T1, B, -102), es(T1, C, -203)];   // A+30.5 B−10.2 C−20.3（§2(A)）
const CHIPS = [ec(T1, A, 3), ec(T1, B, -1), ec(T1, C, -2)];         // A+3 B−1 C−2（§2(A)）

/* 覗き（塊の中の jsonb） */
const P = {
  t: (id) => `(select jsonb_build_object('cv', x.mochi_chip_pt10, 'ver', x.mochi_chip_version, 'state', x.extra_state, 'reason', x.extra_reason) from mahjong.tables x where x.id = '${id}')`,
  ex: (id) => `(select coalesce(jsonb_object_agg(e.member_id::text, e.value), '{}'::jsonb) from mahjong.extras e where e.table_id = '${id}' and e.kind = 'mochi_chip')`,
  hr: (id) => `(select coalesce(jsonb_agg(jsonb_build_object('op', h.op, 'b', h.before_value, 'a', h.after_value, 'v', h.after_version) order by h.id), '[]'::jsonb) from mahjong.history h where h.room_id = ra and h.tbl = 'tables' and h.col = 'mochi_chip_pt10' and h.row_key ->> 'id' = '${id}')`,
};
const tOf = (o, id) => (o.st?.tables || []).find((x) => x.table_id === id);

/* 場面＝[名, 歩]・歩＝['w', 名, ops, 期待] か ['p'|'r', 名, 覗きの式, (値)=>真偽] か ['s', 名, 文, 期待 'ok' か sqlstate] */
const SCENES = [
  ['C1 §2(A) 入れる・3つの読み', [
    ['p', '入れる前 T1 は mochi_chip_pt10 null・版 1', P.t(T1), (v) => v.cv === null && v.ver === 1],
    ['w', '得点3人＋チップ3人＋mochi_chip 20＋mochi_rate 50 を1つの組で', [...PAPER, ...CHIPS, mc(T1, 20, 1), mr(T1, 50, 1)], 'ok'],
    ['p', 'T1 mochi_chip_pt10 20・版 2・extra_state ok', P.t(T1), (v) => v.cv === 20 && v.ver === 2 && v.state === 'ok'],
    ['p', 'T1 の mochi_chip＝A 3 B −1 C −2', P.ex(T1), (v) => v[A] === 3 && v[B] === -1 && v[C] === -2],
    ['p', '履歴に mochi_chip_pt10 の行が1つ（null→20・after_version 2）', P.hr(T1), (v) => v.length === 1 && v[0].op === 'mochi_chip' && v[0].b === null && v[0].a === 20 && v[0].v === 2],
    ['r', 'mj_read room：T1 に mochi_chip_pt10 20・版 2', `public.mj_read(ra, 'room', '{}'::jsonb)`, (o) => { const t = tOf(o, T1); return t && t.mochi_chip_pt10 === 20 && t.mochi_chip_version === 2; }],
    ['r', 'v2 S1 mj_read room：null の卓 T9 にも鍵が在る', `public.mj_read(ra, 'room', '{}'::jsonb)`, (o) => { const t = tOf(o, T9); return t && 'mochi_chip_pt10' in t && t.mochi_chip_pt10 === null && t.mochi_chip_version === 1; }],
    ['r', 'v2 S1 mj_read league v3：リーグの卓にも鍵が在る（null）', `public.mj_read(ra, 'league', jsonb_build_object('league_id', '${L1}', 'v', 3))`, (o) => { const s = J(o); return s.includes('"mochi_chip_pt10":null') && s.includes('"mochi_chip_version":1'); }],
    ['r', 'mj_read history に op mochi_chip の行が出る', `public.mj_read(ra, 'history', '{}'::jsonb)`, (o) => J(o).includes('mochi_chip')],
    ['w', '同じ値の mochi_chip は書かずに ok（版が古くても）', [mc(T1, 20, 1)], 'ok'],
    ['p', '同じ値で版は 2 のまま', P.t(T1), (v) => v.ver === 2],
    ['w', '版違いの mochi_chip＝conflict', [mc(T1, 30, 1)], 'conflict'],
  ]],
  ['C2 §2(B)(C) 止め', [
    ['w', 'チップ A+3 B−2（合計 +1）＋1枚 20', [ec(T1, A, 3), ec(T1, B, -2), mc(T1, 20, 1)], 'ok'],
    ['p', '§1-5 合計0でない＝extra_state ng・reason mochi_chip', P.t(T1), (v) => v.state === 'ng' && v.reason === 'mochi_chip'],
    ['w', 'B を −3 にして合計0', [ec(T1, B, -3, 1)], 'ok'],
    ['p', '合計0で ok', P.t(T1), (v) => v.state === 'ok'],
    ['w', '§2(C) 1枚の pt を null に戻す（枚は残る）', [mc(T1, null, 2)], 'ok'],
    ['p', '§1-5 枚が在るのに1枚の pt が無い＝ng・reason mochi_chip_val', P.t(T1), (v) => v.state === 'ng' && v.reason === 'mochi_chip_val'],
  ]],
  ['C3 §2(D) 4人3打ちへ区切る＝枚が移り・1枚の pt を写す', [
    ['w', '得点＋チップ＋1枚 20', [...PAPER, ...CHIPS, mc(T1, 20, 1)], 'ok'],
    ['w', '4人3打ち・レート 50 へ区切る＝ok', [tr(R4Y50)], 'ok'],
    ['p', '新しい卓 T2：mochi_chip_pt10 20・版 1', P.t(T2), (v) => v.cv === 20 && v.ver === 1],
    ['p', '新しい卓 T2 に mochi_chip 3人', P.ex(T2), (v) => v[A] === 3 && v[B] === -1 && v[C] === -2],
    ['p', '前の卓 T1 に mochi_chip は0行', P.ex(T1), (v) => Object.keys(v).length === 0],
    ['p', '前の卓 T1 の mochi_chip_pt10 は変えない（20）', P.t(T1), (v) => v.cv === 20],
    ['p', 'T2 に写した mochi_chip_pt10 の行が1つ（null→20・after_version 1）', P.hr(T2), (v) => v.length === 1 && v[0].b === null && v[0].a === 20 && v[0].v === 1],
    ['w', '前の卓への mochi_chip の枚＝bad table_id', [ec(T1, A, 1, 1)], 'bad@table_id'],
    ['w', '前の卓への mochi_chip＝bad table_id', [mc(T1, 30, 2)], 'bad@table_id'],
  ]],
  ['C4 門と範囲', [
    ['w', 'v2 opt2 §2(F) 席の無い D（名簿）にチップだけ +2・A −2＝ok', [ec(T1, Dm, 2), ec(T1, A, -2), mc(T1, 20, 1)], 'ok'],
    ['p', 'D と A の枚', P.ex(T1), (v) => v[Dm] === 2 && v[A] === -2],
    ['w', '名簿から消した E に初めて入れる＝bad member_id', [ec(T1, E, 1)], 'bad@member_id'],
    ['w', '±2,000,000,000 は通る', [ec(T1, B, 2000000000)], 'ok'],
    ['w', '2,000,000,001＝bad value', [ec(T1, C, 2000000001)], 'bad@value'],
    ['w', 'extra_add の mochi_chip＝bad kind', [{ op: 'extra_add', table_id: T1, member_id: A, kind: 'mochi_chip', add: 1 }], 'bad@kind'],
    ['w', 'リーグの日の卓へ mochi_chip の枚＝bad kind', [ec(TL, A, 1)], 'bad@kind'],
    ['w', 'リーグの日の卓へ mochi_chip＝bad table_id', [mc(TL, 20, 1)], 'bad@table_id'],
    ['w', 'pt10 0＝bad pt10', [mc(T1, 0, 2)], 'bad@pt10'],
    ['w', 'pt10 10000＝bad pt10', [mc(T1, 10000, 2)], 'bad@pt10'],
    ['w', 'pt10 字＝bad pt10', [mc(T1, 'x', 2)], 'bad@pt10'],
    ['w', '卓9 を取り消す', [{ op: 'table_edit', table_id: T9, voided: true }], 'ok'],
    ['w', '取り消した卓へ mochi_chip の枚＝bad table_id', [ec(T9, A, 1)], 'bad@table_id'],
    ['w', '取り消した卓へ mochi_chip＝bad table_id', [mc(T9, 20, 1)], 'bad@table_id'],
    ['s', '倉庫の check：mochi_chip_pt10 0 は弾く', `update mahjong.tables set mochi_chip_pt10 = 0 where id = '${T1}'`, '23514'],
    ['s', '倉庫の check：mochi_chip_pt10 10000 は弾く', `update mahjong.tables set mochi_chip_pt10 = 10000 where id = '${T1}'`, '23514'],
    ['s', '倉庫の check：mochi_chip_version 0 は弾く', `update mahjong.tables set mochi_chip_version = 0 where id = '${T1}'`, '23514'],
    ['s', '倉庫の check：mochi_chip 1,000 は入る', `insert into mahjong.extras (table_id, member_id, kind, value) values ('${T1}', '${C}', 'mochi_chip', 1000)`, 'ok'],
  ]],
];


const fmt = (r) => (!r ? '無し' : r.ok === true ? 'ok' : r.err === 'conflict' ? 'conflict' : r.err + '@' + (typeof r.at === 'object' ? J(r.at) : r.at));
const mkSql = (prefix = '') => `do ${q('mc')} declare res jsonb := '{}'; r jsonb; i int; ra uuid;
  us uuid[] := '{}'; ss uuid[] := '{}';
begin
  ${prefix}
  delete from mahjong.limits where kind like 'create:%' or kind like 'join:%';
  for i in 1..1 loop us := us || gen_random_uuid(); ss := ss || gen_random_uuid(); end loop;
  insert into auth.users (id, email, aud, role, is_anonymous) select u, u::text || '@${MAIL}', 'authenticated', 'authenticated', false from unnest(us) u; insert into mahjong.accounts (user_id) select u from unnest(us) u on conflict (user_id) do nothing;
  insert into auth.sessions (id, user_id) select ss[k], us[k] from generate_series(1, 1) k;
  ${asWho(1)}
  ${T('made', `public.mj_room_create(gen_random_uuid(), ${lit(NB)}, ${lit(PASS)}, ${jb(R3)}, jsonb_build_object('url_token_hash', md5(random()::text) || md5(random()::text)))`)}
  ra := (r->>'room_id')::uuid;
  ${RS} ${T('base', `public.mj_write(ra, gen_random_uuid(), ${jb(BASE_OPS)})`)}
  ${SCENES.map(([, steps], a) => undo('s' + a, steps.map(([k, , x], b) => {
    const key = `k${a}_${b}`;
    if (k === 'w') return `${RS} ${T(key, `public.mj_write(ra, gen_random_uuid(), ${jb(x)})`)}`;
    if (k === 's') return TRY(key, x);
    return T(key, x);
  }).join('\n    '))).join('\n  ')}
  raise exception 'MJRESULT%', res::text;
end ${q('mc')};`;

async function runA(prefix) {
  const { text } = await mq(mkSql(prefix));
  let msg = text; try { msg = JSON.parse(text).message || text; } catch (_) { /* 字 */ }
  const at = msg.indexOf('MJRESULT');
  if (at < 0) return { err: msg.slice(0, 800) };
  try { return { out: JSON.parse(msg.slice(at + 8).split(String.fromCharCode(10))[0]) }; } catch (e) { return { err: '結果が読めない ' + e.message }; }
}

function check(o) {
  const L = [];
  const ok = (n, c, info) => L.push([n, !!c, info]);
  const errs = Object.keys(o).filter((k) => k.endsWith('_err'));
  ok('塊の中で思わぬ例外が無い', errs.length === 0, errs.map((k) => k + '=' + o[k]).join(' / '));
  const raised = Object.keys(o).filter((k) => o[k] && typeof o[k] === 'object' && 'raised' in o[k]);
  ok('呼びが例外を投げていない', raised.length === 0, raised.map((k) => k + '=' + o[k].raised).join(' / '));
  ok('台が倉庫に当たった', o.base && o.base.ok === true, J(o.base).slice(0, 300));
  SCENES.forEach(([sn, steps], a) => steps.forEach(([k, name, , want], b) => {
    const v = o[`k${a}_${b}`];
    if (k === 'w') ok(`${sn} ${name}：${fmt(v)}`, want.endsWith('@') ? fmt(v).startsWith(want) : fmt(v) === want, J(v).slice(0, 300));
    else if (k === 's') ok(`${sn} ${name}`, want === 'ok' ? v === 'ok' : v && v.st === want, J(v).slice(0, 300));
    else { let c = false; try { c = v != null && !('raised' in Object(v)) && want(v); } catch (_) { c = false; } ok(`${sn} ${name}`, c, J(v).slice(0, 300)); }
  }))  // 卓を並べる3つの読み（league3・mj_read・mj_account）が鍵をいつも出す（v2 S1・字で 1＋2）
  const n1 = SCHEMA.split(`pg_catalog.jsonb_build_object('mochi_chip_pt10', t.mochi_chip_pt10, 'mochi_chip_version', t.mochi_chip_version)`).length - 1;
  const n2 = SCHEMA.split(`pg_catalog.jsonb_build_object('mochi_chip_pt10', tt.mochi_chip_pt10, 'mochi_chip_version', tt.mochi_chip_version)`).length - 1;
  ok('v2 S1 卓を並べる3つの読みが鍵をいつも出す（字で 1＋2）', n1 === 1 && n2 === 2, `t=${n1} tt=${n2}`);
  return L;
}

const brk = (fn, pairs) => {
  const nm = fn.replace(/^public\./, '').replace(/^mahjong_private\./, '');
  const at = SCHEMA.indexOf(`create or replace function ${fn}(`);
  if (at < 0) throw new Error('関数が無い ' + fn);
  const end = SCHEMA.indexOf('end $fn$;', at) + 'end $fn$;'.length;
  let body = SCHEMA.slice(at, end);
  for (const [a, b] of pairs) { if (!body.includes(a)) throw new Error(nm + ' に無い字 ' + a.slice(0, 60)); body = body.split(a).join(b); }
  return body;
};
const WZ = [
  ['Z1 mochi_chip の範囲を ±999 に', () => brk('mahjong_private.mj_w_op', [["(v_kd = 'mochi' and v_x not between -2000000000 and 2000000000) or (v_kd <> 'mochi' and v_x not between -999 and 999)", 'v_x not between -999 and 999']]),
    ['C4 門と範囲 ±2,000,000,000 は通る']],
  ['Z2 mochi_chip の版を見ない', () => brk('mahjong_private.mj_w_op', [['    if t.mochi_chip_version <> v_bv then', '    if false then']]),
    ['C1 §2(A) 入れる・3つの読み 版違いの mochi_chip']],
  ['Z3 区切りで mochi_chip の枚を移さない', () => brk('mahjong_private.mj_w_split', [["(u.b or e.kind in ('mochi', 'mochi_chip'))", "(u.b or e.kind = 'mochi')"]]),
    ['C3 §2(D) 4人3打ちへ区切る＝枚が移り・1枚の pt を写す 新しい卓 T2 に mochi_chip']],
  ['Z4 区切りで mochi_chip_pt10 を写さない', () => brk('mahjong_private.mj_w_split', [['t.mochi_rate, t.mochi_chip_pt10', 't.mochi_rate, null']]),
    ['C3 §2(D) 4人3打ちへ区切る＝枚が移り・1枚の pt を写す 新しい卓 T2：mochi_chip_pt10 20']],
  ['Z5 mj_w_tstate が mochi_chip を数えない', () => brk('mahjong_private.mj_w_tstate', [[" || array['mochi', 'mochi_chip'];", " || array['mochi'];"]]),
    ['C2 §2(B)(C) 止め §1-5 合計0でない']],
  ['Z6 1枚の pt 無しを止めない', () => brk('mahjong_private.mj_w_tstate', [["    v_why := 'mochi_chip_val';", '    v_why := null;']]),
    ['C2 §2(B)(C) 止め §1-5 枚が在るのに']],
  ['Z7 mochi_chip の履歴を書かない', () => brk('mahjong_private.mj_w_op', [["perform mahjong_private.mj_w_hist(p_room, p_gid, v_op, p_me, p_role, 'tables', pg_catalog.jsonb_build_object('id', t.id), 'mochi_chip_pt10',", "perform pg_catalog.jsonb_build_object(p_room, p_gid, v_op, p_me, p_role, 'tables', pg_catalog.jsonb_build_object('id', t.id), 'mochi_chip_pt10',"]]),
    ['C1 §2(A) 入れる・3つの読み 履歴']],
  ['Z8 pt10 の幅を見ない', () => brk('mahjong_private.mj_w_op', [["      if v_rate not between 1 and 9999 then perform mahjong_private.mj_w_bad(p_i, 'pt10'); end if;", '']]),
    ['C4 門と範囲 pt10 0', 'C4 門と範囲 pt10 10000']],
];

let pass = 0, fail = 0;
const say = (name, c, info) => { if (c) { pass++; console.log('  ✓ ' + name); } else { fail++; console.log('  ✗ ' + name + (info ? ' — ' + String(info).slice(0, 900) : '')); } };
const leftCheck = async () => {
  const { text } = await mq(`select (select count(*)::int from auth.users where email like '%@${MAIL}') as u, (select count(*)::int from mahjong.rooms where name like '${NB}%') as r`);
  let j = null; try { j = JSON.parse(text)[0]; } catch (_) { /* 字 */ }
  say('倉庫に試しの人・部屋が残っていない', j && j.u === 0 && j.r === 0, text.slice(0, 200));
};

if (process.env.MOCHICHIP_DBG) {
  const a = await runA(brk('public.mj_write', [["v_ret := pg_catalog.jsonb_build_object('ok', false, 'err', 'internal');", "v_ret := pg_catalog.jsonb_build_object('ok', false, 'err', 'internal', 'why', sqlstate || ' ' || sqlerrm);"]]));
  console.log(a.err || J(a.out).slice(0, 4000));
} else if (!WAZA) {
  const a = await runA('');
  if (a.err) say('塊が回った', false, a.err);
  else for (const [n, c, info] of check(a.out)) say(n, c, info);
  await leftCheck();
  console.log(`\nmochichip: ${pass} passed, ${fail} failed`);
  process.exitCode = fail ? 1 : 0;
} else {
  const base = await runA('');
  const b0 = base.err ? null : check(base.out);
  if (!b0 || b0.some(([, c]) => !c)) {
    console.log('★中止★ 壊す前の素の回りが緑でない＝--waza は数えない: ' + (base.err || b0.filter(([, c]) => !c).map(([n]) => n).join(' ／ ')));
    process.exitCode = 1;
  } else {
    console.log(`  素の回り：${b0.length} passed, 0 failed（緑）`);
    let red = 0;
    for (const [name, mk, wants] of WZ) {
      const r = await runA(mk());
      const L = r.err ? null : check(r.out);
      const hit = L && L.filter(([n, c]) => !c && wants.some((w) => n.startsWith(w)));
      const good = !!hit && hit.length > 0;
      if (good) red++;
      console.log(`  ${good ? '✓' : '✗'} ${name} → ${r.err ? '塊が落ちた ' + r.err.slice(0, 200) : hit.length ? '赤：' + hit.map(([n]) => n).join(' ／ ') : '狙いが赤にならない'}`);
    }
    await leftCheck();
    console.log(`\nmochichip --waza: ${red}/${WZ.length} 狙いが赤になった`);
    process.exitCode = red === WZ.length && fail === 0 ? 0 : 1;
  }
}
