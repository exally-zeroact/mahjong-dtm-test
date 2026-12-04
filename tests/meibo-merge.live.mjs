/* meibo-merge.live.mjs — ★MEIBO-merge：戦績の名前まとめ（mahjong.account_name_groups・account_name_keys・accounts.names_rev・public.mj_my_names・mj_name_group）を本物のテスト倉庫で叩く★
 * =============================================================================
 * 定め＝memory/mahjong_tataki_2026-11-20/meibo_merge_sadame_v1.md v2.2 §2・§5。手元・鍵が要る（tests-no-ci.json）。倉庫は khaw だけ（ref の指紋で照らす）。
 * 1つの取引の塊（最後にわざと例外を投げて全部戻す＝倉庫に何も残さない）＝my-rules.live.mjs と同じ形：
 *  ① まとめる・読む（rev と組・keys は字の順）・同じ rev は1回だけ効く（2度押し・送り直し＝stale と今の rev・何も変えない）
 *  ② 名前を変える（group_id／組の無い key＝1名の組／組の中の key＝組の名・key は抜かない）・組をまとめ直す（古い組は消える）・分ける（元に戻る）
 *  ③ 形：21字・空の名前・1つの名前のまとめ・そろえていない key＝bad／範囲の外の key＝key_unknown／無い組＝group_gone
 *  ④ 他の人の行は読めない・書けない（他の人の key は key_unknown・他の人の組は group_gone・持ち主の組は変わらない）
 *  ⑤ 掃き：部屋を出た（範囲の外）key は読みに出ず、次の書きで行が消え、keys が0の組も消える・rename を何度押しても行は名前の数まで
 *  ⑥ 回数の止め（write:u1m）＝busy・session 無しは mj_session・人を消すと行が消える（cascade）
 *  ⑦ 権限：2本とも definer・search_path 空・anon と PUBLIC に EXECUTE 無し・authenticated だけ／表2つは RLS 入・客の表の権限0
 * --with-schema：作業木の supabase/schema.sql を同じ取引の頭で当ててから回す（塊ごと戻る＝khaw に残らない。当てる前に確かめる時）
 * --waza：壊して狙った試験が赤になるか（壊した関数を塊の初めに当てる＝塊ごと戻る）。
 * 使い方: node tests/meibo-merge.live.mjs [--with-schema] [--waza]
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { stripJsComments } from '../scripts/apply-schema.mjs';
import { rulesOk } from '../lib/rules.mjs';
import { nameKey } from '../lib/name-key.mjs';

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
const MAIL = 'mj-meibo.invalid';
const NB = 'mm' + crypto.randomBytes(3).toString('hex');
const PASS = '2741';
const EP = `floor(extract(epoch from now()))`;
const asWho = (i) => `perform set_config('request.jwt.claims', jsonb_build_object('sub', us[${i}], 'session_id', ss[${i}], 'role', 'authenticated', 'amr', jsonb_build_array(jsonb_build_object('method', 'password', 'timestamp', ${EP} - 5)))::text, true);`;
const RS = `delete from mahjong.limits where kind like 'write:%' or kind like 'create:%' or kind like 'join:%';`;
const T = (key, expr) => `begin r := ${expr}; exception when others then r := jsonb_build_object('raised', sqlerrm); end;
    res := res || jsonb_build_object('${key}', r);`;
const ROW = (key, sql) => `res := res || jsonb_build_object('${key}', (${sql}));`;
const NAMES = (key) => T(key, 'public.mj_my_names()');
/* 書く＝p_rev は「今の rev」か数 */
const OPJ = (op) => (/^__G\d__$/.test(op.group_id || '') ? `jsonb_set(${jb({ ...op, group_id: 'x' })}, '{group_id}', to_jsonb(${op.group_id === '__G1__' ? 'g1' : 'g3'}::text))` : jb(op)); // __G1__／__G3__＝塊の中の変数 g1／g3
const G = (key, rev, op) => `${RS} ${T(key, `public.mj_name_group(${rev}, ${OPJ(op)})`)}`;
const REV = (i) => `(select a.names_rev from mahjong.accounts a where a.user_id = us[${i}])`;
const CNT = (i) => `jsonb_build_object('g', (select count(*)::int from mahjong.account_name_groups x where x.user_id = us[${i}]), 'k', (select count(*)::int from mahjong.account_name_keys x where x.user_id = us[${i}]))`;

/* 部屋 A（人1 が持ち主）：甲・乙・ヤノ・丙（ヤノの key は「やの」）／部屋 B（人2 が持ち主・人1 も入る）：丁・戊／部屋 C（人2 だけ）：己 */
const R4 = (() => { const x = rulesOk({ players: 4, rate: 100 }); if (!x.ok) throw new Error('ルール'); return x.rules; })();
const K = { ko: nameKey('甲'), otsu: nameKey('乙'), yano: nameKey('ヤノ'), hei: nameKey('丙'), tei: nameKey('丁'), bo: nameKey('戊'), ki: nameKey('己') };
const MA = [['甲', U()], ['乙', U()], ['ヤノ', U()], ['丙', U()]], MB = [['丁', U()], ['戊', U()]], MC = [['己', U()]];
const W = (key, room, ops) => `${RS} ${T(key, `public.mj_write(${room}, gen_random_uuid(), ${jb(ops)})`)}`;
const CR = (name) => `public.mj_room_create(gen_random_uuid(), ${lit(name)}, ${lit(PASS)}, ${jb(R4)}, jsonb_build_object('url_token_hash', md5(random()::text) || md5(random()::text)))`;
const ADD = (ms) => ms.map(([name, id]) => ({ op: 'member_add', member_id: id, name }));
const N21 = 'あいうえおかきくけこさしすせそたちつてとな'; // 21字
const N20 = N21.slice(0, 20);

const mkSql = (prefix = '') => `${HEAD}do ${q('mm')} declare res jsonb := '{}'; r jsonb; i int; ra uuid; rb uuid; rc uuid; g1 uuid; g2 uuid; g3 uuid;
  us uuid[] := '{}'; ss uuid[] := '{}';
begin
  ${prefix}
  for i in 1..3 loop us := us || gen_random_uuid(); ss := ss || gen_random_uuid(); end loop;
  insert into auth.users (id, email, aud, role, is_anonymous) select u, u::text || '@${MAIL}', 'authenticated', 'authenticated', false from unnest(us) u; insert into mahjong.accounts (user_id) select u from unnest(us) u on conflict (user_id) do nothing;
  insert into auth.sessions (id, user_id) select ss[k], us[k] from generate_series(1, 3) k;

  /* 台：部屋 A（人1）・B（人2・人1 も nyu）・C（人2） */
  ${asWho(1)} ${RS}
  ${T('mk_a', CR(NB + 'a'))} ra := (r ->> 'room_id')::uuid;
  ${W('add_a', 'ra', ADD(MA))}
  ${asWho(2)} ${RS}
  ${T('mk_b', CR(NB + 'b'))} rb := (r ->> 'room_id')::uuid;
  ${W('add_b', 'rb', ADD(MB))}
  ${RS} ${T('mk_c', CR(NB + 'c'))} rc := (r ->> 'room_id')::uuid;
  ${W('add_c', 'rc', ADD(MC))}
  insert into mahjong.room_accounts (room_id, user_id, role, joined_via) values (rb, us[1], 'nyu', 'pass');

  /* ① 人1：初め＝rev 0・組なし → まとめる（甲＋ヤノ・名「つかさ」） */
  ${asWho(1)}
  ${NAMES('n0')}
  ${G('m1', 0, { op: 'merge', keys: [K.yano, K.ko], shown_name: '　つかさ ' })}
  g1 := (r ->> 'group_id')::uuid;
  ${NAMES('n1')}
  /* 同じ rev（0）でもう一度＝2度押し・送り直し → stale・今の rev 1・何も変えない */
  ${G('m1b', 0, { op: 'merge', keys: [K.ko, K.otsu], shown_name: '別' })}
  ${ROW('c1b', CNT(1))}
  ${NAMES('n1b')}
  /* ② 名前を変える（group_id）→ rev 2 */
  ${G('rn1', 1, { op: 'rename', group_id: '__G1__', shown_name: 'ツカサ' })}
  ${NAMES('n2')}
  /* 組の無い key（乙）の名前を変える＝1名の組を作る → rev 3 */
  ${G('rn2', 2, { op: 'rename', key: K.otsu, shown_name: 'おつ' })}
  g2 := (r ->> 'group_id')::uuid;
  ${NAMES('n3')}
  /* 組の中の key（ヤノ）を指す＝その組の名を変える・key は抜かない → rev 4 */
  ${G('rn3', 3, { op: 'rename', key: K.yano, shown_name: 'つかさ' })}
  ${NAMES('n4')}
  /* まとめ直す：組1（甲・やの）と組2（乙）と B の丁 → 1つの新しい組・古い組は消える → rev 5 */
  ${G('m2', 4, { op: 'merge', keys: [K.ko, K.otsu, K.tei], shown_name: '司' })}
  g3 := (r ->> 'group_id')::uuid;
  ${NAMES('n5')}
  ${ROW('old_gone', `(select count(*)::int from mahjong.account_name_groups x where x.group_id in (g1, g2))`)}

  /* ③ 形・範囲 */
  ${G('b21', 5, { op: 'rename', group_id: '__G3__', shown_name: N21 })}
  ${G('b0', 5, { op: 'rename', group_id: '__G3__', shown_name: ' 　' })}
  ${G('b1n', 5, { op: 'merge', keys: [K.hei, K.hei], shown_name: '丙' })}
  ${G('bkf', 5, { op: 'merge', keys: ['ヤノ', K.hei], shown_name: '丙' })}
  ${G('bx', 5, { op: 'split', group_id: '__G3__', extra: 1 })}
  ${G('brev', -1, { op: 'split', group_id: '__G3__' })}
  ${G('bop', 5, { op: 'drop' })}
  ${G('bku', 5, { op: 'merge', keys: [K.hei, K.ki], shown_name: '丙' })}
  ${G('bgg', 5, { op: 'rename', group_id: '00000000-0000-4000-8000-000000000000', shown_name: 'x' })}
  ${ROW('rev_b', REV(1))}
  ${G('ok20', 5, { op: 'rename', group_id: '__G3__', shown_name: N20 })}
  ${NAMES('n6')}

  /* ④ 他の人：人2 は人1 の組が読めない・人1 の組を書けない */
  ${asWho(2)}
  ${NAMES('u2n')}
  ${G('u2gg', 0, { op: 'split', group_id: '__G3__' })}
  ${G('u2ku', 0, { op: 'merge', keys: [K.ko, K.tei], shown_name: 'x' })}
  ${G('u2ok', 0, { op: 'merge', keys: [K.tei, K.ki], shown_name: 'てい' })}
  ${ROW('u2c', CNT(2))}
  ${asWho(1)}
  ${NAMES('n7')}

  /* ⑤ 掃き：人1 が部屋 B を出る → 丁は範囲の外＝読みに出ない（行はまだ在る）→ 次の書きで行が消える */
  delete from mahjong.room_accounts a where a.room_id = rb and a.user_id = us[1];
  ${NAMES('n8')}
  ${ROW('c8', CNT(1))}
  ${G('m3', 6, { op: 'merge', keys: [K.hei, K.ko], shown_name: '司' })}
  ${ROW('c9', CNT(1))}
  ${ROW('tei_row', `(select count(*)::int from mahjong.account_name_keys x where x.user_id = us[1] and x.name_key = ${lit(K.tei)})`)}
  ${NAMES('n9')}
  /* rename を 40回（rev を進めながら）→ 行は名前の数まで（keys ≦ 範囲の名前 4・groups ≦ keys） */
  for i in 1..40 loop
    ${RS} r := public.mj_name_group(${REV(1)}, jsonb_build_object('op', 'rename', 'key', case when i % 2 = 0 then ${lit(K.otsu)} else ${lit(K.yano)} end, 'shown_name', 'n' || i));
    if (r ->> 'ok') is distinct from 'true' then res := res || jsonb_build_object('loop_bad', r); exit; end if;
  end loop;
  ${ROW('c10', CNT(1))}
  ${ROW('range1', `(select cardinality(mahjong_private.mj_name_range(us[1])))`)}
  /* split → 元に戻る（組が消え keys も cascade） */
  ${NAMES('n10')}
  ${RS} r := public.mj_name_group(${REV(1)}, jsonb_build_object('op', 'split', 'group_id', (select x.group_id from mahjong.account_name_keys x where x.user_id = us[1] and x.name_key = ${lit(K.ko)})));
  res := res || jsonb_build_object('sp', r);
  ${NAMES('n11')}
  ${ROW('c11', CNT(1))}
  /* 部屋が消える（範囲の外）→ 読みに出ない・次の書きで keys が0の組も消える（丙の1名の組を作ってから部屋 A を消す） */
  ${RS} r := public.mj_name_group(${REV(1)}, jsonb_build_object('op', 'rename', 'key', ${lit(K.hei)}, 'shown_name', 'へい'));
  res := res || jsonb_build_object('mk_h', r);
  ${ROW('c11b', CNT(1))}
  update mahjong.rooms x set deleted_at = now() where x.id = ra;
  ${NAMES('n12')}
  ${RS} r := public.mj_name_group(${REV(1)}, jsonb_build_object('op', 'split', 'group_id', '00000000-0000-4000-8000-000000000000'));
  res := res || jsonb_build_object('gone_after_sweep', r);
  ${ROW('c12', CNT(1))}

  /* ⑥ 回数の止め・session 無し・cascade */
  ${asWho(2)}
  ${RS} insert into mahjong.limits (kind, key, window_start, count) values ('write:u1m', us[2]::text, date_trunc('minute', now()), 300);
  ${T('busy', `public.mj_name_group(${REV(2)}, ${jb({ op: 'merge', keys: [K.tei, K.bo], shown_name: 'x' })})`)}
  ${ROW('busy_c', CNT(2))}
  perform set_config('request.jwt.claims', '', true);
  ${NAMES('nose')}
  ${T('nose_w', `public.mj_name_group(0, ${jb({ op: 'split', group_id: '00000000-0000-4000-8000-000000000000' })})`)}
  ${ROW('u2_before', CNT(2))}
  begin delete from auth.users where id = us[2]; exception when others then res := res || jsonb_build_object('del_err', sqlerrm); end;
  ${ROW('u2_after', CNT(2))}

  /* ⑦ 権限 */
  ${ROW('acl', `jsonb_build_object(
    'anon', has_function_privilege('anon', 'public.mj_my_names()', 'execute') or has_function_privilege('anon', 'public.mj_name_group(bigint, jsonb)', 'execute'),
    'auth', has_function_privilege('authenticated', 'public.mj_my_names()', 'execute') and has_function_privilege('authenticated', 'public.mj_name_group(bigint, jsonb)', 'execute'),
    'pub', exists (select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) x
                   where p.oid in ('public.mj_my_names()'::regprocedure, 'public.mj_name_group(bigint, jsonb)'::regprocedure) and x.grantee = 0),
    'definer', (select bool_and(p.prosecdef and p.proconfig @> array['search_path=""']) from pg_proc p
                 where p.oid in ('public.mj_my_names()'::regprocedure, 'public.mj_name_group(bigint, jsonb)'::regprocedure)),
    'rls', (select bool_and(c.relrowsecurity) from pg_class c where c.oid in ('mahjong.account_name_groups'::regclass, 'mahjong.account_name_keys'::regclass)),
    'tpriv', has_table_privilege('anon', 'mahjong.account_name_groups', 'SELECT,INSERT,UPDATE,DELETE')
          or has_table_privilege('authenticated', 'mahjong.account_name_groups', 'SELECT,INSERT,UPDATE,DELETE')
          or has_table_privilege('anon', 'mahjong.account_name_keys', 'SELECT,INSERT,UPDATE,DELETE')
          or has_table_privilege('authenticated', 'mahjong.account_name_keys', 'SELECT,INSERT,UPDATE,DELETE'))`)}
  raise exception 'MJRESULT%', res::text;
end ${q('mm')};`;

async function runA(prefix) {
  const { text } = await mq(mkSql(prefix));
  let msg = text; try { msg = JSON.parse(text).message || text; } catch (_) { /* 字 */ }
  const at = msg.indexOf('MJRESULT');
  if (at < 0) return { err: msg.slice(0, 800) };
  try { return { out: JSON.parse(msg.slice(at + 8).split(String.fromCharCode(10))[0]) }; } catch (e) { return { err: '結果が読めない ' + e.message }; }
}

const isOk = (r) => r && r.ok === true;
const errOf = (r) => (r && r.ok === false ? r.err + (r.at ? ':' + r.at : '') : J(r));
const gs = (n) => (isOk(n) && Array.isArray(n.groups) ? n.groups.map((g) => g.shown_name + '=' + g.keys.join('+')).sort() : null);

function check(o) {
  const L = [];
  const ok = (n, c, info) => L.push([n, !!c, info]);
  const raised = Object.keys(o).filter((k) => o[k] && typeof o[k] === 'object' && 'raised' in o[k]);
  ok('呼びが例外を投げていない', raised.length === 0, raised.map((k) => k + '=' + o[k].raised).join(' / '));
  ok('台：部屋3つと名前が倉庫に当たった', ['mk_a', 'add_a', 'mk_b', 'add_b', 'mk_c', 'add_c'].every((k) => isOk(o[k])), J(['mk_a', 'add_a', 'mk_b', 'add_b', 'mk_c', 'add_c'].map((k) => o[k])).slice(0, 400));
  /* ① */
  ok('① 初め＝rev 0・組なし', isOk(o.n0) && o.n0.rev === 0 && J(o.n0.groups) === '[]', J(o.n0));
  ok('① まとめる＝ok・rev 1・組1つ・名は trim（つかさ）・keys は字の順（甲・やの）', isOk(o.m1) && o.m1.rev === 1 && J(gs(o.n1)) === J(['つかさ=' + [K.ko, K.yano].sort().join('+')]) && o.n1.rev === 1, J([o.m1, o.n1]));
  ok('① 同じ rev は1回だけ効く＝2回目は stale・今の rev 1・何も変えない（組1・keys 2）', o.m1b?.ok === false && o.m1b.err === 'stale' && o.m1b.rev === 1
    && o.c1b?.g === 1 && o.c1b?.k === 2 && J(gs(o.n1b)) === J(gs(o.n1)), J([o.m1b, o.c1b]));
  /* ② */
  ok('② 名前を変える（group_id）＝rev 2・同じ組の名だけ変わる', isOk(o.rn1) && o.rn1.rev === 2 && o.rn1.group_id === o.m1?.group_id && J(gs(o.n2)) === J(['ツカサ=' + [K.ko, K.yano].sort().join('+')]), J([o.rn1, o.n2]));
  ok('② 組の無い key の名前を変える＝1名の組を作る（乙→おつ）', isOk(o.rn2) && o.rn2.rev === 3 && J(gs(o.n3)) === J(['おつ=' + K.otsu, 'ツカサ=' + [K.ko, K.yano].sort().join('+')].sort()), J([o.rn2, o.n3]));
  ok('② 組の中の key を指す＝その組の名を変える・key は抜かない', isOk(o.rn3) && o.rn3.group_id === o.m1?.group_id && J(gs(o.n4)) === J(['おつ=' + K.otsu, 'つかさ=' + [K.ko, K.yano].sort().join('+')].sort()), J([o.rn3, o.n4]));
  ok('② まとめ直す＝組1・組2・丁が1つの新しい組（甲・乙・やの・丁）・古い組は消える', isOk(o.m2) && o.m2.rev === 5 && J(gs(o.n5)) === J(['司=' + [K.ko, K.otsu, K.yano, K.tei].sort().join('+')]) && o.old_gone === 0, J([o.m2, o.n5, o.old_gone]));
  /* ③ */
  ok('③ 21字の名前は止める（bad shown_name）', errOf(o.b21) === 'bad:shown_name', J(o.b21));
  ok('③ 空の名前（空白だけ）は止める', errOf(o.b0) === 'bad:shown_name', J(o.b0));
  ok('③ 1つの名前だけでまとめる（同じ key 2つ）は止める', errOf(o.b1n) === 'bad:keys', J(o.b1n));
  ok('③ そろえていない key（ヤノ）は止める', errOf(o.bkf) === 'bad:keys', J(o.bkf));
  ok('③ 知らない欄・負の rev・知らない op は bad', errOf(o.bx) === 'bad:extra' && errOf(o.brev) === 'bad:rev' && errOf(o.bop) === 'bad:op', J([o.bx, o.brev, o.bop]));
  ok('③ 範囲の外の key（人2 だけの部屋の己）は key_unknown', o.bku?.err === 'key_unknown' && o.bku.key === K.ki, J(o.bku));
  ok('③ 無い組は group_gone', o.bgg?.err === 'group_gone', J(o.bgg));
  ok('③ 止めた書きは rev を進めない（5 のまま）', o.rev_b === 5, J(o.rev_b));
  ok('③ 20字は通る', isOk(o.ok20) && o.ok20.rev === 6 && (o.n6?.groups || []).some((g) => g.shown_name === N20), J([o.ok20]));
  /* ④ */
  ok('④ 人2 は人1 の組を読めない（rev 0・組なし）', isOk(o.u2n) && o.u2n.rev === 0 && J(o.u2n.groups) === '[]', J(o.u2n));
  ok('④ 人2 は人1 の組を消せない（group_gone）・人1 だけの key は key_unknown', o.u2gg?.err === 'group_gone' && o.u2ku?.err === 'key_unknown' && o.u2ku.key === K.ko, J([o.u2gg, o.u2ku]));
  ok('④ 人2 の自分のまとめは人2 に付く（組1・keys 2）', isOk(o.u2ok) && o.u2c?.g === 1 && o.u2c?.k === 2, J([o.u2ok, o.u2c]));
  ok('④ 人1 の組は変わらない（20字の名・keys 4）', J(gs(o.n7)) === J([N20 + '=' + [K.ko, K.otsu, K.yano, K.tei].sort().join('+')]), J(o.n7));
  /* ⑤ */
  ok('⑤ 部屋を出た key（丁）は読みに出ない・行はまだ在る（掃くのは書く時）', J(gs(o.n8)) === J([N20 + '=' + [K.ko, K.otsu, K.yano].sort().join('+')]) && o.c8?.k === 4, J([o.n8, o.c8]));
  ok('⑤ 次の書きで範囲の外の行が消える（丁 0・keys 4＝甲 乙 やの 丙）', isOk(o.m3) && o.tei_row === 0 && o.c9?.k === 4 && o.c9?.g === 1, J([o.m3, o.tei_row, o.c9]));
  ok('⑤ rename を40回押しても行は名前の数まで（keys ≦ 範囲 4・groups ≦ keys）', !o.loop_bad && o.range1 === 4 && o.c10?.k <= 4 && o.c10?.g <= o.c10?.k, J([o.loop_bad, o.range1, o.c10]));
  ok('⑤ split の後は元に戻る（組0・keys 0・読みも組なし）', isOk(o.sp) && o.c11?.g === 0 && o.c11?.k === 0 && isOk(o.n11) && J(o.n11.groups) === '[]', J([o.sp, o.c11, o.n11]));
  ok('⑤ 部屋が消える（範囲の外）＝読みに出ない・次の書きで keys が0の組も消える', isOk(o.mk_h) && o.c11b?.g === 1 && o.c11b?.k === 1 && isOk(o.n12) && J(o.n12.groups) === '[]'
    && o.gone_after_sweep?.err === 'group_gone' && o.c12?.g === 0 && o.c12?.k === 0, J([o.mk_h, o.c11b, o.n12, o.gone_after_sweep, o.c12]));
  /* ⑥ */
  ok('⑥ 回数の止め＝busy write:u1m・何も書かない', o.busy?.err === 'busy' && o.busy.what === 'write:u1m' && o.busy_c?.g === 1, J([o.busy, o.busy_c]));
  ok('⑥ session 無しは mj_session（読み・書き）', o.nose?.err === 'mj_session' && o.nose_w?.err === 'mj_session', J([o.nose, o.nose_w]));
  ok('⑥ 人を消すと行が消える（cascade）', o.u2_before?.g === 1 && o.u2_before?.k === 2 && o.u2_after?.g === 0 && o.u2_after?.k === 0 && !o.del_err, J([o.u2_before, o.u2_after, o.del_err]));
  /* ⑦ */
  const a = o.acl || {};
  ok('⑦ 2本とも definer・search_path 空・anon と PUBLIC に EXECUTE 無し・authenticated だけ', a.anon === false && a.auth === true && a.pub === false && a.definer === true, J(a));
  ok('⑦ 表2つは RLS 入・客（anon・authenticated）の表の権限0', a.rls === true && a.tpriv === false, J(a));
  return L;
}

/* --waza：関数の字を置き換えて塊の初めに当てる */
const brk = (fn, from, to) => `fd := pg_get_functiondef('${fn}'::regprocedure); fd2 := replace(fd, ${q('a')}${from}${q('a')}, ${q('b')}${to}${q('b')});
  if fd2 = fd then raise exception 'waza の字が見つからない'; end if; execute fd2;`;
const FR = 'public.mj_my_names()', FW = 'public.mj_name_group(bigint, jsonb)';
const WZ = [
  ['Z1 読みで人を絞らない', brk(FR, 'where g.user_id = v_me and k.name_key in', 'where k.name_key in') + brk(FR, 'k.group_id = g.group_id and k.user_id = v_me', 'k.group_id = g.group_id'),   // つなぎの k.user_id も外す（片方だけでは他の人の組は出ない＝壊しにならない）
  ['④ 人2 は人1 の組を読めない']],
  ['Z2 rev を見ない（stale にしない）', brk(FW, "if p_rev <> v_rev then", 'if false then'), ['① 同じ rev は1回だけ効く']],
  ['Z3 掃かない', brk(FW, 'delete from mahjong.account_name_keys k where k.user_id = v_me and not (k.name_key = any (v_rng));', ''), ['⑤ 次の書きで範囲の外の行が消える']],
  ['Z4 範囲を見ない（key_unknown にしない）', brk(FW, 'where not (k = any (v_rng)) order by', 'where false order by'), ['③ 範囲の外の key']],
  ['Z5 読みで範囲の外の key も返す', brk(FR, 'and k.name_key in (select r.k from rng r)', ''), ['⑤ 部屋を出た key（丁）は読みに出ない']],
  ['Z6 書きで他の人の組も消せる', brk(FW, 'delete from mahjong.account_name_groups g where g.group_id = v_gid and g.user_id = v_me;', 'delete from mahjong.account_name_groups g where g.group_id = v_gid;'), ['④ 人2 は人1 の組を消せない']],
  ['Z7 まとめ直しで古い組を寄せない', brk(FW, "where k.user_id = v_me and k.group_id in (select y.group_id", "where false and k.group_id in (select y.group_id"), ['② まとめ直す']],
  ['Z8 21字も通す', brk(FW, 'char_length(v_nm) not between 1 and 20', 'char_length(v_nm) not between 1 and 30'), ['③ 21字の名前は止める']],
  ['Z9 回数を見ない', brk(FW, 'if v_k is not null then return', 'if false then return'), ['⑥ 回数の止め']],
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
  console.log(`\nmeibo-merge: ${pass} passed, ${fail} failed`);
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
  console.log(`\nmeibo-merge --waza: ${red}/${WZ.length} 狙いが赤になった`);
  process.exitCode = red === WZ.length && !exit ? 0 : 1;
}
