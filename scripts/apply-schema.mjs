/* apply-schema.mjs — ★設計図を倉庫に当てる（門番を必ず通ってから）★（麻雀〜do the math〜）
 * =============================================================================
 * 正本＝timeally-test scripts/apply-schema.mjs（形はそのまま・鍵の置き場と数える物だけ違う）
 * ★向き先は js/supa-config.js からしか読まない★＝このrepoが指している倉庫以外には当たらない。
 * ★env:'prod' のときは --yes-prod を付けないと止まる★（本番倉庫は司さんの一言が先）
 * 鍵: ~/.supabase-token（JSON の token・%TEMP% に置かない＝10-02 消えて半日止まった）★中身を出さない★
 * ★1つの取引で当てる★（begin … commit）＝途中で落ちたら1文字も残らない。
 * 当てた後に ★表・RLS・決まりの表・客の権限を数えて APPLY RESULT: OK/NG を出す★
 *
 * 使い方: node scripts/apply-schema.mjs           … supabase/schema.sql を当てる
 *         node scripts/apply-schema.mjs --probe   … 当てずに数えるだけ
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { check } from './sql-guard.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

/* ★今の設計図で在るべき数★（段を足したらここも直す＝数が合わなければ NG） */
export const EXPECT = { tables: 36, ops: 45, caps: 1, rule_keys: 44, common_pass: 0, public_funcs: 16, rt_recv: 1 };   // NEARBY：tables 35→36（room_near）public_funcs 13→16（mj_near・mj_near_set・mj_near_off）   // FIX2：public_funcs 12→13（mj_my_people）   // LEAGUE-SHUURYOU：ops 44→45（league_end）   // x5 v4：tables 33→35（chain_sum・chain_member）   // ID-TSUNAGU：tables 31→33（member_invites・room_link_done）ops 43→44（member_invite）public 10→12（mj_link_me・mj_my_name）／ MEIBO-merge：tables 29→31（account_name_groups・account_name_keys）・public_funcs 8→10（mj_my_names・mj_name_group）   // 5x：ops 42→43（league_delete）   // 5w：ops 41→42（table_next）   // 4k：ops 40→41（mochi_chip）   // mochi v4.7：ops 39→40（mochi_rate）   // yon3 v1.1：rule_keys 43→44（yon3）   // A29 v1.2：rule_keys 44→43（yakitori_top_tie）   // A29：ops 38→39（yaki_set）   // P-e：public.mj_rt_ok（合図の受けの門）＋ realtime.messages の select 決まり1本・insert 0本   // caps v1.1：caps 7→1（op_results だけ・司さん 11-27 上限いらん）   // P3：caps 8→7（rooms/all＝R をやめた）   // P9：tables 28→29（wwatch）   // C2-1 §1b：public_funcs 6→7（mj_account）   // C2-1：tables 27→28（room_leaves）   // A14：tables 26→27（account_rules）・public_funcs 5→6（mj_my_rules）   // 段C：ops 35→37（room_share・room_close）・public_funcs 3→4（mj_my_rooms）・2d：4→5（mj_read）・C4：ops 37→38（table_rules）・P2：tables 25→26（room_ns）

/** ★コメントを落としてから読む★（説明文の env:'prod' を拾って誤読しない） */
export function stripJsComments(src) {
  return String(src).replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^[ \t]*\/\/[^\n]*/gm, ' ');
}

function readConfig() {
  const src = stripJsComments(fs.readFileSync(path.join(ROOT, 'js/supa-config.js'), 'utf8'));
  const url = /url:\s*'([^']+)'/.exec(src);
  const env = /env:\s*'([^']+)'/.exec(src);
  if (!url) throw new Error('js/supa-config.js から url を読めません');
  const ref = /https:\/\/([a-z0-9]+)\.supabase\.co/.exec(url[1]);
  if (!ref) throw new Error('url の形が想定と違います');
  return { ref: ref[1], env: env ? env[1] : '' };
}

function readToken() {
  const p = path.join(os.homedir(), '.supabase-token');
  if (!fs.existsSync(p)) throw new Error('鍵が見つかりません（~/.supabase-token）');
  const raw = fs.readFileSync(p, 'utf8').trim();
  let t = raw;
  try { t = JSON.parse(raw).token; } catch (_) { /* 素の字ならそのまま */ }
  if (!t) throw new Error('鍵の中身が読めません（~/.supabase-token）');
  return t;
}

async function query(ref, token, sql) {
  const r = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: sql }),
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`HTTP ${r.status}: ${text.slice(0, 600)}`);
  try { return JSON.parse(text); } catch (_) { return text; }
}

/* ★客（anon・authenticated）が実際に触れるかを has_*_privilege で聞く★
   （grant の字を数えると PUBLIC 経由・既定の権限を見落とす＝timeally 08-22 の教訓） */
const COUNT_SQL = `
with n as (select oid, nspname from pg_namespace where nspname in ('mahjong','mahjong_private'))
select
 (select count(*) from pg_class c join n on n.oid=c.relnamespace where n.nspname='mahjong' and c.relkind='r') as tables,
 (select count(*) from pg_class c join n on n.oid=c.relnamespace where n.nspname='mahjong' and c.relkind='r' and c.relrowsecurity) as rls_on,
 (select count(*) from pg_policies where schemaname in ('mahjong','mahjong_private')) as policies,
 (select count(*) from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname='public' and p.proname like 'mj\\_%') as public_funcs,
 (select count(*) from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname='public' and p.proname like 'mj\\_%'
    and p.prosecdef and p.proconfig @> array['search_path=""']
    and not has_function_privilege('anon', p.oid, 'EXECUTE') and has_function_privilege('authenticated', p.oid, 'EXECUTE')
    and not exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) x where x.grantee = 0)) as public_funcs_ok,
 (select count(*) from pg_policies where schemaname='realtime' and tablename='messages' and policyname='mj_rt_recv' and cmd='SELECT') as rt_recv,
 (select count(*) from pg_policies where schemaname='realtime' and tablename='messages' and cmd in ('INSERT','ALL','UPDATE')) as rt_send,
 (select count(*) from n where has_schema_privilege('anon', n.oid, 'USAGE') or has_schema_privilege('authenticated', n.oid, 'USAGE')) as client_usage,
 (select count(*) from pg_class c join n on n.oid=c.relnamespace where c.relkind in ('r','v','S')
    and (has_table_privilege('anon', c.oid, 'SELECT,INSERT,UPDATE,DELETE') or has_table_privilege('authenticated', c.oid, 'SELECT,INSERT,UPDATE,DELETE'))) as client_table_priv,
 (select count(*) from pg_proc p join n on n.oid=p.pronamespace
    where has_function_privilege('anon', p.oid, 'EXECUTE') or has_function_privilege('authenticated', p.oid, 'EXECUTE')) as client_private_funcs,
 (select count(*) from pg_proc p join n on n.oid=p.pronamespace where p.prosrc like '%human_at%') as human_col,
 (select count(*) from pg_proc p join n on n.oid=p.pronamespace where p.proname like 'mj\\_human\\_%') as human_funcs
`;   // P10b：Turnstile の印 human_at を読む書く関数・mj_human_ok/mark は外した＝どちらも0（欄そのものは残す＝列は落とさない）
const SEED_SQL = `select (select count(*) from mahjong.mj_ops) as ops, (select count(*) from mahjong.mj_caps) as caps,
 (select count(*) from mahjong.totals) as totals_rows, (select count(*) from mahjong.mj_rule_keys) as rule_keys,
 (select count(*) from mahjong.mj_common_pass) as common_pass`;

async function main() {
  const cfg = readConfig();
  const probe = process.argv.includes('--probe');
  const yesProd = process.argv.includes('--yes-prod');
  console.log(`倉庫: ${cfg.ref.slice(0, 4)}…（env: ${cfg.env || '不明'}）`);
  if (cfg.env !== 'test' && !yesProd) {
    console.log('★中止★ env が test ではありません。本番に当てるには --yes-prod が要ります（司さんの一言が先）');
    process.exit(1);
  }

  const file = 'supabase/schema.sql';
  const sql = fs.readFileSync(path.join(ROOT, file), 'utf8');
  if (!probe) {
    const bad = check(sql);
    if (bad.length) {
      console.log(`★中止★ 門番に落ちました（1文字も当てません）: ${file}`);
      bad.forEach((b) => console.log('   - ' + b));
      process.exit(1);
    }
  }

  const token = readToken();
  console.log('鍵: ~/.supabase-token（中身は出しません）');

  const before = await query(cfg.ref, token, COUNT_SQL);
  console.log('当てる前:', JSON.stringify(before[0] || before));

  if (!probe) {
    await query(cfg.ref, token, 'begin;\n' + sql + '\ncommit;');
    console.log(`当てました: ${file}`);
  }

  const a = (await query(cfg.ref, token, COUNT_SQL))[0] || {};
  const s = Number(a.tables) > 0 ? ((await query(cfg.ref, token, SEED_SQL))[0] || {}) : {};
  console.log('当てた後:', JSON.stringify({ ...a, ...s }));

  const clientOk = Number(a.client_usage) === 0 && Number(a.client_table_priv) === 0 && Number(a.client_private_funcs) === 0;
  const ok = Number(a.tables) === EXPECT.tables && Number(a.rls_on) === EXPECT.tables && Number(a.policies) === 0
    && Number(s.ops) === EXPECT.ops && Number(s.caps) === EXPECT.caps && Number(s.rule_keys) === EXPECT.rule_keys && Number(s.totals_rows) === 1
    && Number(s.common_pass) === EXPECT.common_pass
    && Number(a.public_funcs) === EXPECT.public_funcs && Number(a.public_funcs_ok) === EXPECT.public_funcs && clientOk
    && Number(a.rt_recv) === EXPECT.rt_recv && Number(a.rt_send) === 0
    && Number(a.human_col) === 0 && Number(a.human_funcs) === 0;
  console.log(`\nAPPLY RESULT: ${ok ? 'OK' : 'NG'}`
    + `  表=${a.tables}/${EXPECT.tables} RLS=${a.rls_on} 決まり書き=${a.policies} 操作=${s.ops}/${EXPECT.ops}`
    + ` 上限=${s.caps}/${EXPECT.caps} ルールの鍵=${s.rule_keys}/${EXPECT.rule_keys} よくあるパス=${s.common_pass}/${EXPECT.common_pass}`
    + ` public.mj_*=${a.public_funcs}/${EXPECT.public_funcs}（definer・search_path 空・authenticated だけに EXECUTE〔anon に無い〕・PUBLIC 無し=${a.public_funcs_ok}）`);
  console.log(`  客（anon・authenticated）… 部屋の USAGE=${a.client_usage} 表の権限=${a.client_table_priv} 部屋の関数=${a.client_private_funcs}`
    + `（★全部0★）${clientOk ? '' : ' ← ★ここが NG★'}`);
  console.log(`  合図（P-e）… 受けの決まり mj_rt_recv=${a.rt_recv}/${EXPECT.rt_recv} 送れる決まり（insert・all・update）=${a.rt_send}（★0★）`);
  console.log(`  P10b … human_at を触る関数=${a.human_col} mj_human_*=${a.human_funcs}（★0★）`);
  process.exit(ok ? 0 : 1);
}

/* ★import しただけで倉庫に当たらないようにする門★（timeally 08-15 実際に踏んだ） */
const DIRECT = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (DIRECT) main().catch((e) => { console.error('★失敗★ ' + e.message); process.exit(1); });
