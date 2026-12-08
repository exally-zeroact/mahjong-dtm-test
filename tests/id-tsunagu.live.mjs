/* id-tsunagu.live.mjs — ★人はアドレスで持つ（ID-TSUNAGU）を本物のテスト倉庫で叩く★
 * =============================================================================
 * 定め＝memory/mahjong_tataki_2026-11-20/id_tsunagu_sadame_v1.md v4.1 §1〜§5・§7 の live。手元・鍵が要る（tests-no-ci.json）。倉庫は khaw だけ（ref の指紋で照らす）。
 * 1つの取引の塊（最後にわざと例外を投げて全部戻す＝倉庫に何も残さない）＝meibo-merge.live.mjs と同じ形：
 *  ① 名前：名の無い人は need_name（mj_link_me・招待）・mj_my_name の読み／書き（trim・21字は bad）
 *  ② 開いた部屋の選び方（ID-JIDOU-NASHI＝★同じ字でつながない★）：同じ字が1つでも ask→名を選ぶとつながる（claims の行も消える）・⓪もうつながっている＝none
 *     ［いない］（［×］）＝ask の済み→次は none・★v5.0：名を足す／直しても none（1対局1回）・古い判子でも書く★・始めた本人（owner）が開く＝none（名が無くても・何も書かない）
 *     ②名簿に空きが無い＝自分の名で足してつなぐ・済みの行が在る人は足さない（名0の部屋の判子は md5('')）
 *  ③ 門：部屋の外の人・追い出された人は not_member で何も書かれない
 *  ④ 招待：作る（token は返しだけ・送り直しの返しに token が無い）・つながっている名は taken・入っていない人が使う（joined_via invite・used_at）
 *     入り直す人（つながったまま）が使う＝link none・used_at が付いて残る→他の人の2回目は invite_gone
 *     使い済み・切れた（7日）・消した名・他の道でつながった名の招待は invite_gone（入室もしない）・入っている人が使う→つながる
 *  ⑤ 外す：持ち主の member_unlink→unlink の済み→開いても ask も足しも無い・招待でつながると済みが消える
 *  ⑥ 終えた部屋：名を決めてもつながらない（linked []）・開くと ask・名を選ぶとつながる（名簿と点は変わらない）・追い出された人はつながらない・外すと招待は1つだけの組で通る・混ぜた組は closed
 *  ⑦ room_secret で部屋の招待が消える・my_stats の印 u は見る人ごとに違う（uuid を出さない）
 *  ⑧ 権限：新しい関数は definer・search_path 空・anon と PUBLIC に EXECUTE 無し／表2つは RLS 入・客の表の権限0
 * --with-schema：作業木の supabase/schema.sql を同じ取引の頭で当ててから回す（塊ごと戻る＝khaw に残らない。当てる前に確かめる時）
 * --waza：壊して狙った試験が赤になるか（壊した関数を塊の初めに当てる＝塊ごと戻る）。
 * 使い方: node tests/id-tsunagu.live.mjs [--with-schema] [--waza]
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
const HEAD = process.argv.includes('--with-schema') ? 'begin;\n' + fs.readFileSync(path.join(ROOT, 'supabase/schema.sql'), 'utf8') + '\n' : '';

async function mq(query) {
  const r = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ query }),
  });
  return { status: r.status, text: await r.text() };
}
async function rows(query) {
  const { status, text } = await mq(query);
  let j = null; try { j = JSON.parse(text); } catch (_) { /* 字 */ }
  if (status >= 300 || !Array.isArray(j)) throw new Error(`倉庫 ${status}: ${text.slice(0, 400)}`);
  return j;
}

const D = '$';
const q = (t) => D + t + D;
const lit = (s) => q('v') + s + q('v');
const J = (x) => String(JSON.stringify(x));
const U = () => crypto.randomUUID();
const jb = (x) => `${lit(J(x))}::jsonb`;
const MAIL = 'mj-idt.invalid';
const NB = 'it' + crypto.randomBytes(3).toString('hex');
const PASS = '2741';
const NU = 7; // 人1 持ち主・人2 庚・人3 森川・人4 よそ（招待で入る）・人5 部屋の外・人6 出された人・人7 名の無い人
const EP = `floor(extract(epoch from now()))`;
const asWho = (i) => `perform set_config('request.jwt.claims', jsonb_build_object('sub', us[${i}], 'session_id', ss[${i}], 'role', 'authenticated', 'amr', jsonb_build_array(jsonb_build_object('method', 'password', 'timestamp', ${EP} - 5)))::text, true);`;
const RS = `delete from mahjong.limits where kind like 'write:%' or kind like 'create:%' or kind like 'join:%';`;
const T = (key, expr) => `begin r := ${expr}; exception when others then r := jsonb_build_object('raised', sqlerrm); end;
    res := res || jsonb_build_object('${key}', r);`;
const ROW = (key, sql) => `res := res || jsonb_build_object('${key}', (${sql}));`;
const R4 = (() => { const x = rulesOk({ players: 4, rate: 100 }); if (!x.ok) throw new Error('ルール'); return x.rules; })();
const CR = (name) => `public.mj_room_create(gen_random_uuid(), ${lit(name)}, ${lit(PASS)}, ${jb(R4)}, jsonb_build_object('url_token_hash', md5(random()::text) || md5(random()::text)))`;
const W = (key, room, ops, opId = 'gen_random_uuid()') => `${RS} ${T(key, `public.mj_write(${room}, ${opId}, ${jb(ops)})`)}`;
const LM = (key, room, member = 'null', none = 'false', stamp = 'null') => `${RS} ${T(key, `public.mj_link_me(${room}, ${member}, ${none}, (${stamp})::text)`)}`;
const SP = (key) => `(res -> '${key}' ->> 'stamp')`; // 前の返しの判子
const DST = (room, i) => `(select d.stamp from mahjong.room_link_done d where d.room_id = ${room} and d.user_id = us[${i}])`;
const NM = (key, name) => `${RS} ${T(key, `public.mj_my_name(${name === null ? 'null' : lit(name)})`)}`;
const JOIN = (key, tok) => `${RS} ${T(key, `public.mj_room_join('invite', null, ${tok}, null, null)`)}`;
const MU = (room, mid) => `(select m.user_id from mahjong.members m where m.room_id = ${room} and m.id = '${mid}'::uuid)`;
const ME = (i) => `us[${i}]`;
const INV = (room, mid) => `(select jsonb_build_object('n', count(*)::int, 'used', count(i.used_at)::int) from mahjong.member_invites i where i.room_id = ${room} and i.member_id = '${mid}'::uuid)`;
const DONE = (room, i) => `(select d.why from mahjong.room_link_done d where d.room_id = ${room} and d.user_id = us[${i}])`;
const TOK = (key) => `((res -> '${key}' -> 'results' -> 0) ->> 'token')`;

/* 部屋 A（開いた・人1）：ヤノ・ケン・甲・乙・丙／部屋 B（終えた・人1）：森川・やの・丁（半荘1）／部屋 C（開いた・人1）：名簿は人1 が後で ② */
const MA = { yano: U(), ken: U(), ko: U(), otsu: U(), hei: U(), mori2: U(), c1: U() };
const MB = { mori: U(), yano: U(), tei: U(), x4: U() };
const ADD = (o, names) => Object.entries(names).map(([k, name]) => ({ op: 'member_add', member_id: o[k], name }));

const mkSql = (prefix = '') => `${HEAD}do ${q('it')} declare res jsonb := '{}'; r jsonb; i int; ra uuid; rb uuid; rc uuid; oi uuid := gen_random_uuid(); tk text; tk2 text; tk3 text; tk4 text; tk5 text; n0 jsonb;
  us uuid[] := '{}'; ss uuid[] := '{}';
begin
  ${prefix}
  for i in 1..${NU} loop us := us || gen_random_uuid(); ss := ss || gen_random_uuid(); end loop;
  insert into auth.users (id, email, aud, role, is_anonymous) select u, u::text || '@${MAIL}', 'authenticated', 'authenticated', false from unnest(us) u; insert into mahjong.accounts (user_id) select u from unnest(us) u on conflict (user_id) do nothing;
  insert into auth.sessions (id, user_id) select ss[k], us[k] from generate_series(1, ${NU}) k;

  /* 台：部屋 A（開いた）・部屋 B（終えた・半荘1）・部屋 C（開いた・名簿は空） */
  ${asWho(1)} ${RS}
  ${T('mk_a', CR(NB + 'a'))} ra := (r ->> 'room_id')::uuid;
  ${W('add_a', 'ra', ADD(MA, { yano: '庚', ken: 'ケン', ko: '甲', otsu: '乙', hei: '丙' }))}
  ${RS} ${T('mk_b', CR(NB + 'b'))} rb := (r ->> 'room_id')::uuid;
  ${W('add_b', 'rb', ADD(MB, { mori: '森川', yano: 'やの', tei: '丁', x4: '戊' }))}
  ${W('pt_b', 'rb', [{ op: 'session_add', session_id: '11111111-1111-4111-8111-111111111111', date: '2026-11-20', rate: 100 }, { op: 'table_add', table_id: '22222222-2222-4222-8222-222222222222', session_id: '11111111-1111-4111-8111-111111111111', label: '卓1' },
    { op: 'hanchan_start', hanchan_id: '33333333-3333-4333-8333-333333333333', table_id: '22222222-2222-4222-8222-222222222222', seats: [MB.mori, MB.yano, MB.tei, MB.x4], cells: [40000, 30000, 20000, 10000] }])}
  ${RS} ${T('mk_c', CR(NB + 'c'))} rc := (r ->> 'room_id')::uuid;
  insert into mahjong.room_accounts (room_id, user_id, role, joined_via) values (ra, us[2], 'nyu', 'pass'), (ra, us[3], 'nyu', 'pass'), (ra, us[6], 'nyu', 'pass'), (ra, us[7], 'nyu', 'pass'),
    (rb, us[3], 'nyu', 'pass'), (rb, us[6], 'nyu', 'pass'), (rc, us[2], 'nyu', 'pass'), (rc, us[3], 'nyu', 'pass');
  /* 人2 は前に［これは私］でヤノを名乗っていた（claims の行） */
  insert into mahjong.member_claims (room_id, member_id, user_id) values (ra, '${MA.yano}'::uuid, us[2]);
  /* 部屋 B を終える・人6 を部屋 A と B から出す */
  update mahjong.rooms x set closed_at = now(), name_key = null where x.id = rb;
  insert into mahjong.room_bans (room_id, user_id) values (ra, us[6]), (rb, us[6]);
  ${ROW('b_before', `(select jsonb_build_object('m', count(*)::int, 'h', (select count(*)::int from mahjong.hanchans h where h.room_id = rb)) from mahjong.members m where m.room_id = rb)`)}

  /* ① 名前 */
  ${asWho(7)}
  ${NM('n7_read', null)}
  ${LM('n7_link', 'ra')}
  ${asWho(1)}
  ${NM('n1_bad', 'あいうえおかきくけこさしすせそたちつてとな')}
  ${LM('o1_noname', 'ra')}
  ${ROW('o1_noname_done', DONE('ra', 1) + ' is null')}
  ${NM('n1', '　司 ')}
  ${NM('n1_read', null)}
  ${asWho(2)} ${NM('n2', '庚')}
  ${asWho(3)} ${NM('n3', '森川')}
  ${asWho(4)} ${NM('n4', 'よそ')}
  ${asWho(5)} ${NM('n5', 'そと')}
  ${asWho(6)} ${NM('n6', 'やの')}

  /* ② 開いた部屋の選び方 */
  ${asWho(2)}
  ${LM('l2', 'ra')}
  ${ROW('l2_u0', MU('ra', MA.yano) + ' is null')}
  ${LM('l2_pick', 'ra', `'${MA.yano}'::uuid`)}
  ${ROW('l2_u', MU('ra', MA.yano) + ' = us[2]')}
  ${ROW('l2_claims', `(select count(*)::int from mahjong.member_claims c where c.room_id = ra)`)}
  ${LM('l2_again', 'ra')}
  ${asWho(3)}
  ${LM('l3_ask', 'ra')}
  ${LM('l3_none', 'ra', 'null', 'true', SP('l3_ask'))}
  ${ROW('l3_done', DONE('ra', 3))}
  ${ROW('l3_st', DST('ra', 3) + ' = ' + SP('l3_ask'))}
  ${LM('l3_after', 'ra')}
  /* ［いない］の後に同じ字（森川）を手で足す→ 開くと（判子が変わった）ask・つながらない */
  ${asWho(1)} ${W('add_mori', 'ra', [{ op: 'member_add', member_id: MA.mori2, name: '森川' }])}
  ${asWho(3)} ${LM('l3_late', 'ra')}
  ${ROW('l3_late_u', MU('ra', MA.mori2) + ' is null')}
  /* 古い判子（足す前）のまま［ありません］＝書かずに ask（今の名簿・判子は前のまま） */
  ${LM('l3_stale', 'ra', 'null', 'true', SP('l3_ask'))}
  ${ROW('l3_stale_st', DST('ra', 3) + ' = ' + SP('l3_ask'))}
  /* 名を直す（甲→甲2）→ 前の判子の［ありません］は ask・新しい判子なら書く */
  ${asWho(1)} ${W('rn_ko', 'ra', [{ op: 'member_rename', member_id: MA.ko, name: '甲2' }])}
  ${asWho(3)} ${LM('l3_rn_open', 'ra')}
  ${LM('l3_rn', 'ra', 'null', 'true', SP('l3_stale'))}
  ${LM('l3_fin', 'ra', 'null', 'true', SP('l3_rn'))}
  ${ROW('l3_fin_st', DST('ra', 3) + ' = mahjong_private.mj_link_stamp(ra)')}
  ${LM('l3_after2', 'ra')}
  /* 人2 は部屋 C（名簿が空）で ② 自分の名で足してつなぐ */
  ${asWho(2)} ${LM('l2c', 'rc')}
  ${ROW('l2c_m', `(select jsonb_build_object('n', count(*)::int, 'name', min(m.name), 'u', bool_and(m.user_id = us[2])) from mahjong.members m where m.room_id = rc)`)}
  /* 部屋 C（つながっていない名 0）：古い済みの行（判子 null）が在る人3＝② で足さない・none／判子は空でも32字（md5('')）／名を足すと ask */
  ${ROW('c_st0', `mahjong_private.mj_link_stamp(rc)`)}
  insert into mahjong.room_link_done (room_id, user_id, why) values (rc, us[3], 'ask');
  ${asWho(3)} ${LM('c3_open', 'rc')}
  ${ROW('c3_m', `(select count(*)::int from mahjong.members m where m.room_id = rc)`)}
  ${LM('c3_none', 'rc', 'null', 'true', `md5('')`)}
  ${ROW('c3_st', DST('rc', 3))}
  ${LM('c3_again', 'rc')}
  ${asWho(1)} ${W('c_add', 'rc', [{ op: 'member_add', member_id: MA.c1, name: '辛' }])}
  ${asWho(3)} ${LM('c3_ask', 'rc')}

  /* ③ 門 */
  ${asWho(5)} ${LM('g5', 'ra')}
  ${asWho(6)} ${LM('g6', 'ra')}
  ${ROW('g_users', `(select count(*)::int from mahjong.members m where m.room_id = ra and m.user_id in (us[5], us[6]))`)}

  /* ④ 招待 */
  ${asWho(1)}
  ${W('inv1', 'ra', [{ op: 'member_invite', member_id: MA.ken }], 'oi')}
  tk := ${TOK('inv1')};
  ${W('inv1_again', 'ra', [{ op: 'member_invite', member_id: MA.ken }], 'oi')}
  ${ROW('inv1_rows', INV('ra', MA.ken))}
  ${ROW('inv1_hash', `(select i.token_hash = encode(sha256(convert_to(tk, 'UTF8')), 'hex') from mahjong.member_invites i where i.member_id = '${MA.ken}'::uuid)`)}
  ${W('inv_taken', 'ra', [{ op: 'member_invite', member_id: MA.yano }])}
  ${asWho(2)} ${W('inv_nyu', 'ra', [{ op: 'member_invite', member_id: MA.ken }])}
  ${asWho(4)}
  ${JOIN('j4', 'tk')}
  ${ROW('j4_via', `(select a.joined_via from mahjong.room_accounts a where a.room_id = ra and a.user_id = us[4])`)}
  ${ROW('j4_u', MU('ra', MA.ken) + ' = us[4]')}
  ${ROW('j4_inv', INV('ra', MA.ken))}
  ${asWho(5)} ${JOIN('j5_used', 'tk')}
  ${ROW('j5_in', `(select count(*)::int from mahjong.room_accounts a where a.room_id = ra and a.user_id = us[5])`)}
  /* 切れた（7日）・消した名・他の道でつながった名 */
  ${asWho(1)}
  ${W('inv_otsu', 'ra', [{ op: 'member_invite', member_id: MA.otsu }])} tk2 := ${TOK('inv_otsu')};
  update mahjong.member_invites i set created_at = now() - interval '8 days' where i.member_id = '${MA.otsu}'::uuid;
  ${W('inv_hei', 'ra', [{ op: 'member_invite', member_id: MA.hei }])} tk3 := ${TOK('inv_hei')};
  ${W('off_hei', 'ra', [{ op: 'member_active', member_id: MA.hei, active: false }])}
  ${W('inv_ko', 'ra', [{ op: 'member_invite', member_id: MA.ko }])} tk4 := ${TOK('inv_ko')};
  /* 古い画面（p_stamp なし）の［いない］＝今の判子で書く */
  ${LM('o1_open', 'ra')}
  ${ROW('o1_open_done', DONE('ra', 1) + ' is null')}
  ${LM('l1_null', 'ra', 'null', 'true')}
  ${ROW('l1_null_st', DST('ra', 1) + ' = mahjong_private.mj_link_stamp(ra)')}
  ${asWho(5)}
  ${JOIN('j5_old', 'tk2')}
  ${JOIN('j5_off', 'tk3')}
  ${ROW('j5_in2', `(select count(*)::int from mahjong.room_accounts a where a.room_id = ra and a.user_id = us[5])`)}
  ${asWho(1)}
  ${LM('l1_ko', 'ra', `'${MA.ko}'::uuid`)}
  ${asWho(5)}
  ${JOIN('j5_ko', 'tk4')}
  ${JOIN('j5_bad', lit('abc'))}
  /* 入り直す人（抜けてもヤノにつながったまま）が使う＝入室はするが link は none → 招待は消えず used_at が付く → 他の人の2回目は invite_gone */
  ${asWho(2)} ${W('lv2', 'ra', [{ op: 'room_leave' }])}
  ${asWho(1)} ${W('inv_otsu2', 'ra', [{ op: 'member_invite', member_id: MA.otsu }])} tk5 := ${TOK('inv_otsu2')};
  ${asWho(2)} ${JOIN('j2_back', 'tk5')}
  ${ROW('j2_inv', INV('ra', MA.otsu))}
  ${asWho(5)} ${JOIN('j5_reuse', 'tk5')}
  ${ROW('j5_in3', `(select count(*)::int from mahjong.room_accounts a where a.room_id = ra and a.user_id = us[5])`)}
  ${ROW('otsu_u', `(select count(*)::int from mahjong.members m where m.id = '${MA.otsu}'::uuid and m.user_id is not null)`)}

  /* ⑤ 外す（持ち主）→ unlink の済み → 開いても ask も足しも無い → 新しい招待でつながり直す（済みが消える） */
  ${asWho(1)}
  ${W('un_ken', 'ra', [{ op: 'member_unlink', member_id: MA.ken }])}
  ${ROW('un_done', DONE('ra', 4))}
  ${ROW('un_m', `(select count(*)::int from mahjong.members m where m.room_id = ra)`)}
  ${asWho(4)} ${LM('l4_after', 'ra')}
  ${ROW('l4_m', `(select count(*)::int from mahjong.members m where m.room_id = ra)`)}
  ${LM('l4_none', 'ra', 'null', 'true')}
  ${ROW('l4_none_done', DONE('ra', 4))}
  ${asWho(1)} ${W('inv_ken2', 'ra', [{ op: 'member_invite', member_id: MA.ken }])} tk := ${TOK('inv_ken2')};
  ${asWho(4)} ${JOIN('j4_again', 'tk')}
  ${ROW('j4_again_u', MU('ra', MA.ken) + ' = us[4]')}
  ${ROW('j4_again_done', DONE('ra', 4))}
  ${ROW('j4_again_inv', INV('ra', MA.ken))}

  /* ⑥ 終えた部屋：人3（森川）が名を決めても B の森川（同じ字1つ・room_accounts に行・済みなし）につながらない（n3）→ 開くと ask・選ぶとつながる。人6（出された）はつながらない */
  ${ROW('b_u0', MU('rb', MB.mori) + ' is null')}
  ${asWho(3)} ${LM('b3_open', 'rb')}
  ${LM('b3_pick', 'rb', `'${MB.mori}'::uuid`)}
  ${ROW('b_u', MU('rb', MB.mori) + ' = us[3]')}
  ${ROW('b_after', `(select jsonb_build_object('m', count(*)::int, 'h', (select count(*)::int from mahjong.hanchans h where h.room_id = rb)) from mahjong.members m where m.room_id = rb)`)}
  ${asWho(6)} ${NM('n6b', 'やの')}
  ${ROW('b6_u', `(select count(*)::int from mahjong.members m where m.room_id = rb and m.user_id = us[6])`)}
  ${asWho(1)}
  ${W('b_un', 'rb', [{ op: 'member_unlink', member_id: MB.mori }])}
  ${ROW('b_un_done', DONE('rb', 3))}
  ${W('b_inv', 'rb', [{ op: 'member_invite', member_id: MB.tei }])}
  ${W('b_mix', 'rb', [{ op: 'member_unlink', member_id: MB.yano }, { op: 'member_rename', member_id: MB.tei, name: '丁2' }])}
  ${W('b_rn', 'rb', [{ op: 'member_rename', member_id: MB.tei, name: '丁2' }])}
  tk := ${TOK('b_inv')};
  ${asWho(5)} ${JOIN('jb5', 'tk')}
  ${ROW('jb5_via', `(select a.joined_via from mahjong.room_accounts a where a.room_id = rb and a.user_id = us[5])`)}
  ${ROW('jb5_u', MU('rb', MB.tei) + ' = us[5]')}

  /* ⑦ room_secret で部屋の招待が消える・my_stats の印 */
  ${asWho(1)}
  ${W('inv_c', 'ra', [{ op: 'member_invite', member_id: MA.otsu }])}
  ${ROW('sec_before', `(select count(*)::int from mahjong.member_invites i where i.room_id = ra)`)}
  ${W('sec', 'ra', [{ op: 'room_secret', pass: '9182', url_token_hash: 'ab'.repeat(32) }])}
  ${ROW('sec_after', `(select count(*)::int from mahjong.member_invites i where i.room_id = ra)`)}
  ${ROW('mark', `jsonb_build_object('me', mahjong_private.mj_person_mark(us[1], us[1]), 'a', mahjong_private.mj_person_mark(us[2], us[1]), 'b', mahjong_private.mj_person_mark(us[2], us[3]),
     'nul', mahjong_private.mj_person_mark(null, us[1]), 'uu', us[2]::text)`)}
  ${ROW('own1', `(select jsonb_object_agg(e ->> 'room_id', e -> 'own') from jsonb_array_elements(public.mj_account('my_stats', '{"v": 2}') -> 'rows') e)`)}
  ${ROW('nf1', `(select jsonb_object_agg(e ->> 'room_id', e -> 'nf') from jsonb_array_elements(public.mj_account('my_stats', '{"v": 2}') -> 'rows') e)`)}
  ${ROW('nf1x', `(select jsonb_object_agg(x.id, coalesce((select jsonb_agg(distinct mahjong_private.mj_person_key(d.user_id, us[1], null)) from mahjong.room_link_done d where d.room_id = x.id and d.why = 'unlink'), '[]'::jsonb)) from mahjong.rooms x where x.id in (ra, rb, rc))`)}
  ${ROW('own1v1', `(select count(*)::int from jsonb_array_elements(coalesce(public.mj_account('my_stats', '{"v": 1}') -> 'rows', '[]')) e where e ? 'own')`)}
  ${ROW('own_ids', `jsonb_build_object('ra', ra, 'rb', rb, 'rc', rc, 'x', 'a ' || (mahjong_private.mj_person_mark(us[1], us[2]) ->> 'u'))`)}
  ${asWho(2)}
  ${ROW('own2', `(select jsonb_object_agg(e ->> 'room_id', e -> 'own') from jsonb_array_elements(public.mj_account('my_stats', '{"v": 2}') -> 'rows') e)`)}
  ${asWho(1)}

  /* ⑧ 権限 */
  ${ROW('acl', `jsonb_build_object(
    'anon', has_function_privilege('anon', 'public.mj_link_me(uuid, uuid, boolean, text)', 'execute') or has_function_privilege('anon', 'public.mj_my_name(text)', 'execute'),
    'auth', has_function_privilege('authenticated', 'public.mj_link_me(uuid, uuid, boolean, text)', 'execute') and has_function_privilege('authenticated', 'public.mj_my_name(text)', 'execute'),
    'priv', has_function_privilege('authenticated', 'mahjong_private.mj_link_core(uuid, uuid, uuid, text)', 'execute') or has_function_privilege('authenticated', 'mahjong_private.mj_join_invite(uuid, text, text, text, text)', 'execute'),
    'pub', exists (select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) x
                   where p.oid in ('public.mj_link_me(uuid, uuid, boolean, text)'::regprocedure, 'public.mj_my_name(text)'::regprocedure) and x.grantee = 0),
    'definer', (select bool_and(p.prosecdef and p.proconfig @> array['search_path=""']) from pg_proc p
                 where p.oid in ('public.mj_link_me(uuid, uuid, boolean, text)'::regprocedure, 'public.mj_my_name(text)'::regprocedure)),
    'rls', (select bool_and(c.relrowsecurity) from pg_class c where c.oid in ('mahjong.room_link_done'::regclass, 'mahjong.member_invites'::regclass)),
    'tpriv', has_table_privilege('anon', 'mahjong.room_link_done', 'SELECT,INSERT,UPDATE,DELETE')
          or has_table_privilege('authenticated', 'mahjong.room_link_done', 'SELECT,INSERT,UPDATE,DELETE')
          or has_table_privilege('anon', 'mahjong.member_invites', 'SELECT,INSERT,UPDATE,DELETE')
          or has_table_privilege('authenticated', 'mahjong.member_invites', 'SELECT,INSERT,UPDATE,DELETE'))`)}
  raise exception 'MJRESULT%', res::text;
end ${q('it')};`;

async function runA(prefix) {
  const { text } = await mq(mkSql(prefix));
  let msg = text; try { msg = JSON.parse(text).message || text; } catch (_) { /* 字 */ }
  const at = msg.indexOf('MJRESULT');
  if (at < 0) return { err: msg.slice(0, 800) };
  try { return { out: JSON.parse(msg.slice(at + 8).split(String.fromCharCode(10))[0]) }; } catch (e) { return { err: '結果が読めない ' + e.message }; }
}

const isOk = (r) => r && r.ok === true;
const errOf = (r) => (r && r.ok === false ? r.err + (r.at ? ':' + r.at : '') : J(r));

function check(o) {
  const L = [];
  const ok = (n, c, info) => L.push([n, !!c, info]);
  const raised = Object.keys(o).filter((k) => o[k] && typeof o[k] === 'object' && 'raised' in o[k]);
  ok('呼びが例外を投げていない', raised.length === 0, raised.map((k) => k + '=' + o[k].raised).join(' / '));
  ok('台：部屋3つと名前・点が倉庫に当たった', ['mk_a', 'add_a', 'mk_b', 'add_b', 'pt_b', 'mk_c'].every((k) => isOk(o[k])), J(['mk_a', 'add_a', 'mk_b', 'add_b', 'pt_b', 'mk_c'].map((k) => o[k])).slice(0, 400));
  /* ① */
  ok('① 名の無い人：読み＝name null・mj_link_me は need_name', isOk(o.n7_read) && o.n7_read.name === null && errOf(o.n7_link) === 'need_name', J([o.n7_read, o.n7_link]));
  ok('① 21字は bad・前後の空白は落とす（司）・読みは同じ名', errOf(o.n1_bad) === 'bad' && isOk(o.n1) && o.n1.name === '司' && isOk(o.n1_read) && o.n1_read.name === '司', J([o.n1_bad, o.n1, o.n1_read]));
  /* ② */
  const S32 = (x) => typeof x === 'string' && /^[0-9a-f]{32}$/.test(x);
  ok('② 同じ字が1つでも自動でつながらない＝ask（庚→ヤノは名の一覧に在る）', o.l2?.r === 'ask' && (o.l2.names || []).some((x) => x.member_id === MA.yano) && S32(o.l2.stamp) && o.l2_u0 === true, J([o.l2, o.l2_u0]));
  ok('② ask で名を選ぶとつながる（庚→ヤノ）・名乗りの claims の行も消える', o.l2_pick?.r === 'linked' && o.l2_u === true && o.l2_claims === 0, J([o.l2_pick, o.l2_u, o.l2_claims]));
  ok('② ⓪もうつながっている＝none', o.l2_again?.r === 'none', J(o.l2_again));
  ok('② ③ask＝つながっていない名の一覧（ヤノは出ない）・判子32字', o.l3_ask?.r === 'ask' && Array.isArray(o.l3_ask.names) && !o.l3_ask.names.some((x) => x.member_id === MA.yano) && o.l3_ask.names.some((x) => x.member_id === MA.ken) && S32(o.l3_ask.stamp), J(o.l3_ask));
  ok('② ［いない］＝帯の判子で ask の済み・次は none', o.l3_none?.r === 'none' && o.l3_done === 'ask' && o.l3_st === true && o.l3_after?.r === 'none', J([o.l3_none, o.l3_done, o.l3_st, o.l3_after]));
  ok('② v5.0［×］の後に同じ字を手で足しても none（1対局1回）・つながらない', isOk(o.add_mori) && o.l3_late?.r === 'none' && o.l3_late_u === true, J([o.l3_late, o.l3_late_u]));
  ok('② v5.0 古い判子の［×］も書いて none（判子は比べない）', o.l3_stale?.r === 'none' && o.l3_stale_st === false, J([o.l3_stale, o.l3_stale_st]));
  ok('② v5.0 名を直しても［×］は none・書いた判子は今の判子・次も none', isOk(o.rn_ko) && o.l3_rn_open?.r === 'none' && o.l3_rn?.r === 'none' && o.l3_fin?.r === 'none' && o.l3_fin_st === true && o.l3_after2?.r === 'none', J([o.l3_rn_open, o.l3_rn, o.l3_fin, o.l3_fin_st, o.l3_after2]));
  ok('② v5.0 始めた本人（owner）が開く＝none・何も書かない（名が無い時も need_name でなく none）', o.o1_noname?.ok === true && o.o1_noname.r === 'none' && o.o1_noname_done === true && o.o1_open?.r === 'none' && o.o1_open_done === true, J([o.o1_noname, o.o1_noname_done, o.o1_open, o.o1_open_done]));
  ok('② 古い画面（p_stamp なし）の［いない］＝今の判子で書く', o.l1_null?.r === 'none' && o.l1_null_st === true, J([o.l1_null, o.l1_null_st]));
  ok('② 済みの行（判子 null）が在る人は名0の部屋でも足さない＝none・名簿は変わらない', o.c3_open?.r === 'none' && o.c3_m === 1, J([o.c3_open, o.c3_m]));
  ok('② 名0の部屋の判子は md5(\'\')（32字）・それで書くと none・名を足すと ask（判子が違う）', o.c_st0 === 'd41d8cd98f00b204e9800998ecf8427e' && o.c3_none?.r === 'none' && o.c3_st === o.c_st0 && o.c3_again?.r === 'none' && isOk(o.c_add) && o.c3_ask?.r === 'none', J([o.c_st0, o.c3_none, o.c3_st, o.c3_again, o.c3_ask]));
  ok('② 名簿に空きが無い部屋＝自分の名（庚）で足してつなぐ', o.l2c?.r === 'linked' && o.l2c_m?.n === 1 && o.l2c_m?.name === '庚' && o.l2c_m?.u === true, J([o.l2c, o.l2c_m]));
  /* ③ */
  ok('③ 部屋の外の人・出された人は not_member で何も書かれない', errOf(o.g5) === 'not_member' && errOf(o.g6) === 'not_member' && o.g_users === 0, J([o.g5, o.g6, o.g_users]));
  /* ④ */
  ok('④ 招待を作る＝token 43字・倉庫は sha256 だけ・1名に1つ', isOk(o.inv1) && /^[A-Za-z0-9_-]{43}$/.test(o.inv1.results?.[0]?.token || '') && o.inv1_hash === true && o.inv1_rows?.n === 1, J([o.inv1, o.inv1_rows]));
  ok('④ 同じ op_id の送り直しの返しに token が無い', isOk(o.inv1_again) && !o.inv1_again.results?.[0]?.token, J(o.inv1_again));
  ok('④ つながっている名の招待は taken・入（nyu）は作れない', errOf(o.inv_taken).startsWith('taken') && errOf(o.inv_nyu).startsWith('mj_role'), J([o.inv_taken, o.inv_nyu]));
  ok('④ 入っていない人が使う＝入室 joined_via invite・つながる・招待はつないだので消えた（§2 の6）', isOk(o.j4) && o.j4.link?.r === 'linked' && o.j4_via === 'invite' && o.j4_u === true && o.j4_inv?.n === 0, J([o.j4, o.j4_via, o.j4_inv]));
  ok('④ 使い済みの招待は invite_gone・入室もしない', errOf(o.j5_used) === 'invite_gone' && o.j5_in === 0, J([o.j5_used, o.j5_in]));
  ok('④ 切れた（7日）・消した名の招待は invite_gone・入室もしない', errOf(o.j5_old) === 'invite_gone' && errOf(o.j5_off) === 'invite_gone' && o.j5_in2 === 0, J([o.j5_old, o.j5_off, o.j5_in2]));
  ok('④ 他の道（ask で名を選ぶ）でつながった名の招待は invite_gone', o.l1_ko?.r === 'linked' && errOf(o.j5_ko) === 'invite_gone', J([o.l1_ko, o.j5_ko]));
  ok('④ 入り直す人がつながらずに使った招待は used_at が付いて残り・他の人の2回目は invite_gone（入室もつなぎもしない）', isOk(o.lv2) && isOk(o.j2_back) && o.j2_back.again === false && o.j2_back.link?.r === 'none' && o.j2_inv?.n === 1 && o.j2_inv?.used === 1 && errOf(o.j5_reuse) === 'invite_gone' && o.j5_in3 === 0 && o.otsu_u === 0, J([o.lv2, o.j2_back, o.j2_inv, o.j5_reuse, o.j5_in3, o.otsu_u]));
  ok('④ 形の違う token は bad key', errOf(o.j5_bad) === 'bad' && o.j5_bad.what === 'key', J(o.j5_bad));
  /* ⑤ */
  ok('⑤ 持ち主の［つながりを外す］＝unlink の済み・名簿は変わらない', isOk(o.un_ken) && o.un_done === 'unlink' && o.un_m === 6, J([o.un_ken, o.un_done, o.un_m]));
  ok('⑤ 外された人が開いても none（ask も足しも無い）', o.l4_after?.r === 'none' && o.l4_m === 6, J([o.l4_after, o.l4_m]));
  ok('⑤ unlink の行は［いない］で上書きされない', o.l4_none?.r === 'none' && o.l4_none_done === 'unlink', J([o.l4_none, o.l4_none_done]));
  ok('⑤ 入っている人が新しい招待を使う＝つながる・済みが消える・招待は消えた', isOk(o.j4_again) && o.j4_again.again === true && o.j4_again.link?.r === 'linked' && o.j4_again_u === true && o.j4_again_done === null && o.j4_again_inv?.n === 0, J([o.j4_again, o.j4_again_done, o.j4_again_inv]));
  /* ⑥ */
  ok('⑥ 終えた部屋：名を決めても同じ字でつながらない（linked []・B の森川は空のまま）', isOk(o.n3) && Array.isArray(o.n3.linked) && o.n3.linked.length === 0 && o.b_u0 === true, J([o.n3, o.b_u0]));
  ok('⑥ 終えた部屋：開くと ask・名を選ぶとつながる', o.b3_open?.r === 'ask' && (o.b3_open.names || []).some((x) => x.member_id === MB.mori) && o.b3_pick?.r === 'linked' && o.b_u === true, J([o.b3_open, o.b3_pick, o.b_u]));
  ok('⑥ 終えた部屋の link で名簿と点は変わらない', o.b_after?.m === o.b_before?.m && o.b_after?.h === o.b_before?.h && o.b_after?.h === 1, J([o.b_before, o.b_after]));
  ok('⑥ 出された人は名を決めても終えた部屋につながらない', isOk(o.n6b) && o.b6_u === 0 && !(o.n6b.linked || []).length, J([o.n6b, o.b6_u]));
  ok('⑥ 終えた部屋でも外す・招待は1つだけの組で通る・混ぜた組と他の op は closed', isOk(o.b_un) && o.b_un_done === 'unlink' && isOk(o.b_inv) && errOf(o.b_mix) === 'bad:closed' && errOf(o.b_rn) === 'bad:closed', J([o.b_un, o.b_inv, o.b_mix, o.b_rn]));
  ok('⑥ 終えた部屋に招待で入る＝joined_via invite・closed:true・つながる', isOk(o.jb5) && o.jb5.closed === true && o.jb5_via === 'invite' && o.jb5_u === true, J([o.jb5, o.jb5_via]));
  /* ⑦ */
  ok('⑦ room_secret で部屋の招待が全部消える', isOk(o.inv_c) && o.sec_before >= 1 && isOk(o.sec) && o.sec_after === 0, J([o.sec_before, o.sec, o.sec_after]));
  const m = o.mark || {};
  ok('⑦ my_stats の印：自分＝me・他の人の u は16字で見る人ごとに違う・uuid を出さない・つながっていない＝空', m.me?.me === true && /^[0-9a-f]{16}$/.test(m.a?.u || '') && /^[0-9a-f]{16}$/.test(m.b?.u || '') && m.a.u !== m.b.u
    && !J(m.a).includes(m.uu) && J(m.nul) === '{}', J(m));
  const oi = o.own_ids || {}, o1 = o.own1 || {}, o2 = o.own2 || {};
  ok('⑦ DUPSELF my_stats v2 の行の own＝主の人の鍵：持ち主が見る＝m（ra・rb・rc）・入った人（庚）が見る rc＝a＋その人から見た持ち主の印・uuid を出さない・v1 には無い',
    o1[oi.ra] === 'm ' && o1[oi.rb] === 'm ' && o1[oi.rc] === 'm ' && /^a [0-9a-f]{16}$/.test(oi.x || '') && o2[oi.rc] === oi.x && Object.values(o2).every((v) => v === oi.x) && !J(o2).includes(m.uu || '-') && o.own1v1 === 0,
    J({ oi, o1, o2, v1: o.own1v1 }));
  const nf1 = o.nf1 || {}, nfx = o.nf1x || {}, srt = (a) => J([...(a || [])].sort());
  ok('⑦ DUPSELF my_stats v2 の行の nf＝その部屋で［違う］と外された人の鍵（room_link_done unlink と同じ・1つ以上は在る）・uuid を出さない',
    [oi.ra, oi.rb, oi.rc].every((id) => srt(nf1[id]) === srt(nfx[id])) && Object.values(nf1).some((a) => a.length > 0) && Object.values(nf1).flat().every((k) => /^(m |a [0-9a-f]{16})$/.test(k)),
    J({ nf1, nfx }));
  /* ⑧ */
  const a = o.acl || {};
  ok('⑧ 新しい関数は definer・search_path 空・anon と PUBLIC に EXECUTE 無し・authenticated だけ・内側の関数は客から呼べない', a.anon === false && a.auth === true && a.pub === false && a.definer === true && a.priv === false, J(a));
  ok('⑧ 表2つは RLS 入・客（anon・authenticated）の表の権限0', a.rls === true && a.tpriv === false, J(a));
  return L;
}

/* --waza：関数の字を置き換えて塊の初めに当てる */
const brk = (fn, from, to) => `fd := pg_get_functiondef('${fn}'::regprocedure); fd2 := replace(fd, ${q('a')}${from}${q('a')}, ${q('b')}${to}${q('b')});
  if fd2 = fd then raise exception 'waza の字が見つからない'; end if; execute fd2;`;
const FR = 'mahjong_private.mj_link_role(uuid, uuid)', FI = 'mahjong_private.mj_join_invite(uuid, text, text, text, text)';
const FK = 'mahjong_private.mj_link_pick(uuid, uuid, text, boolean)', FM = 'public.mj_link_me(uuid, uuid, boolean, text)';
const ONE = `if (select count(*) from mahjong.members m where m.room_id = p_room and m.name_key = v_nk and m.active) = 1 and not exists (select 1 from mahjong.members m where m.room_id = p_room and m.name_key = v_nk and not m.active) then select m.id into v_id from mahjong.members m where m.room_id = p_room and m.name_key = v_nk and m.active and m.user_id is null; if v_id is not null then return mahjong_private.mj_link_core(p_room, p_me, v_id, 'auto') || '{"how": "auto"}'::jsonb; end if; end if;
  -- ⓐ（names と判子は1つの文＝mj_link_ask）`;
const WZ = [
  ['Z1 出された人の門を見ない', brk(FR, 'b.user_id = p_me) then null', 'b.user_id = p_me) then (select a.role from mahjong.room_accounts a where a.room_id = x.id and a.user_id = p_me)'), ['③ 部屋の外の人']],
  ['Z2 招待の used_at を見ない', brk(FI, 'v_alive := found and v_used is null and', 'v_alive := found and'), ['④ 入り直す人がつながらずに']],
  ['Z3 招待の7日を見ない', brk(FI, "and v_cr > pg_catalog.now() - interval '7 days'", ''), ['④ 切れた（7日）']],
  ['Z4 同じ字が1つならつなぐ（① を戻す）', brk(FK, '  -- ⓐ（names と判子は1つの文＝mj_link_ask）', ONE), ['② 同じ字が1つでも自動でつながらない', '⑥ 終えた部屋：開くと ask']],
  ['Z5 始めた本人にも帯（v5.0）', brk(FM, "if v_role = 'owner' and p_member is null and not p_none then", 'if false then'), ['② v5.0 始めた本人']],
  ['Z5b 済みでも判子が違えば出す（v5.0 を戻す）', brk(FK, '  if found then return', "  if found and v_d.stamp is not distinct from (v_x ->> 'stamp') then return"), ['② v5.0［×］の後に同じ字', '② v5.0 名を直しても']],
  ['Z6 済みの行が在っても ② で足す（v5.0 の先の none と ② の守りを両方外す＝片方だけは同じ中身）', brk(FK, '  if found then return', '  if false then return') + brk(FK, 'if v_d.room_id is null and not p_closed', 'if not p_closed'), ['② 済みの行（判子 null）が在る人']],
];

let pass = 0, fail = 0, exit = 0;
const say = (name, c, info) => { if (c) { pass++; console.log('  ✓ ' + name); } else { fail++; console.log('  ✗ ' + name + (info ? ' — ' + String(info).slice(0, 600) : '')); } };
const leftCheck = async () => {
  const lf = (await rows(`select (select count(*)::int from auth.users where email like '%@${MAIL}') as u,
    (select count(*)::int from mahjong.rooms where name like '${NB}%') as r`))[0];
  say('倉庫に試しの人・部屋が残っていない', lf.u === 0 && lf.r === 0, J(lf));
};
const withFd = (body) => body.replace('declare res jsonb', 'declare fd text; fd2 text; res jsonb');

if (HEAD) console.log('  （--with-schema：作業木の schema.sql を同じ取引の頭で当てて回す＝塊ごと戻る）');
if (!WAZA) {
  const a = await runA('');
  if (a.err) say('塊が回った', false, a.err);
  else for (const [n, c, info] of check(a.out)) say(n, c, info);
  await leftCheck();
  console.log(`\nid-tsunagu: ${pass} passed, ${fail} failed`);
  process.exitCode = fail ? 1 : 0;
} else {
  let red = 0;
  const base = await runA('');
  const b0 = base.err ? null : check(base.out);
  if (!b0 || b0.some(([, c]) => !c)) {
    console.log('★中止★ 壊す前の素の回りが緑でない: ' + (base.err || b0.filter(([, c]) => !c).map(([n]) => n).join(' ／ ')));
    exit = 1;
  } else {
    console.log(`  素の回り：${b0.length} passed, 0 failed（緑）`);
    for (const [name, pre, wants] of WZ) {
      for (const w of wants) if (!b0.some(([n]) => n.startsWith(w))) { console.log(`  ✗ ${name}：狙った試験「${w}」が素の回りに無い`); exit = 1; }
      const { text } = await mq(withFd(mkSql(pre)));
      let msg = text; try { msg = JSON.parse(text).message || text; } catch (_) { /* 字 */ }
      const at = msg.indexOf('MJRESULT');
      if (at < 0) { console.log(`  ✗ ${name}：塊が回らなかった ${msg.slice(0, 300)}`); exit = 1; continue; }
      const L = check(JSON.parse(msg.slice(at + 8).split(String.fromCharCode(10))[0]));
      const hit = wants.map((w) => L.find(([n, c]) => n.startsWith(w) && !c));
      if (hit.every(Boolean)) { red++; console.log(`  ✓ ${name} → 狙いが赤・赤は全部で ${L.filter(([, c]) => !c).length}`); }
      else { console.log(`  ✗ ${name} → 狙いが赤にならない`); exit = 1; }
    }
  }
  await leftCheck();
  console.log(`\nid-tsunagu --waza: ${red}/${WZ.length} 狙いが赤になった`);
  process.exitCode = red === WZ.length && !exit ? 0 : 1;
}
