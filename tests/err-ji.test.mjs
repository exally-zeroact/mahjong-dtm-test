/* err-ji.test.mjs — 4o（4o_sadame v5.1）：客に出る誤りの字に英字のコード・鍵を入れない／4o で変えた字は次の手（ください）を言う
 * (a) errText：倉庫と lib と画面が返す err の全部（lib/*.mjs・js/*.mjs の err: '..'・supabase/schema.sql の 'err', '..'・errText の case）× 道 9 つ
 * (b) ruleKeyErr：ルールの全部の鍵＋知らない鍵
 * (c) voided の字そのまま
 * (d) closeErrText：conflict・range・closing・知らない err
 * (e) gateText：rules_bad の全部の why（rate_mode・rate・voided・mochi_* ・(object)・ルールの鍵）
 * (f) 4o で足した・変えた字は「ください」を含む（変えていない道ごとの字は見ない）
 * 英字は pt・URL・QR だけ通す（L のような1字は通す）。 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { errText } from '../js/gamen-core.mjs';
import { ruleKeyErr, RULE_ERR } from '../js/gamen-rules.mjs';
import { closeErrText } from '../js/gamen-room.mjs';
import { gateText, NEWER_TEXT } from '../lib/room-state.mjs';
import { RULE_KEYS } from '../lib/rules.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let p = 0, f = 0;
const ok = (name, cond, why = '') => { if (cond) { p++; console.log('  ✓ ' + name); } else { f++; console.log('  ✗ ' + name + (why ? ' — ' + why : '')); } };
console.warn = () => {}; // 4o：コードは console.warn に出る（ここでは黙らせる）
const ascii = (s) => String(s).replace(/\b(pt|URL|QR)\b/g, '').match(/[A-Za-z_:]{2,}/);
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

// 全部の err
const codes = new Set();
for (const sub of ['lib', 'js']) for (const n of fs.readdirSync(path.join(ROOT, sub)).filter((x) => /\.(mjs|js)$/.test(x))) for (const m of read(sub + '/' + n).matchAll(/\berr: *'([A-Za-z_][\w:]*)'/g)) codes.add(m[1]);
for (const m of read('supabase/schema.sql').matchAll(/'err', *'([A-Za-z_]\w*)'/g)) codes.add(m[1]);
const core = read('js/gamen-core.mjs');
const eBody = core.slice(core.indexOf('export function errText'), core.indexOf('function warnCode'));
for (const m of eBody.matchAll(/case '([A-Za-z_][\w:]*)'/g)) codes.add(m[1]);
['newer', 'rules_bad', 'zz_new_code'].forEach((c) => codes.add(c));
console.log('err-ji（err ' + codes.size + ' 個）');
ok('err を 40 個以上 集めた', codes.size >= 40, String(codes.size));

const WAYS = [undefined, 'room', 'league', 'close', 'delete', 'name', 'url', 'create', 'write'];
const cases = [];
for (const c of codes) for (const w of WAYS) cases.push([{ err: c }, w]);
const extra = [{ err: 'range', key: 'zz_key' }, { err: 'range', key: 'uma' }, { err: 'bad', what: 'zz_what' }, { err: 'busy', what: 'write:zz' }, { err: 'server', detail: 'pg_error XX000' }, { err: 'bad', at: 'zz' }];
for (const r of extra) for (const w of WAYS) cases.push([r, w]);
const badA = [];
for (const [r, w] of cases) {
  const t = errText(r, w);
  const dupOk = w === 'league' && r.err === 'dup';
  if ((!t && !dupOk) || ascii(t)) badA.push(JSON.stringify(r) + '/' + w + ' → ' + JSON.stringify(t));
}
ok('(a) errText ' + cases.length + ' 通り：空でない・英字の語なし', badA.length === 0, badA.slice(0, 6).join(' | '));

const keys = [...RULE_KEYS.map((k) => k.key), '(unknown)', '(object)', 'players', 'zz_new'];
const badB = keys.filter((k) => !ruleKeyErr(k) || ascii(ruleKeyErr(k)));
ok('(b) ruleKeyErr ' + keys.length + ' 鍵：英字の語なし', badB.length === 0, badB.map((k) => k + '→' + ruleKeyErr(k)).join(' | '));

ok('(c) voided の字', errText({ err: 'voided' }) === 'この対局は取り消されています。ホームに戻って、別の対局を開いてください。', errText({ err: 'voided' }));

const CL = ['conflict', 'range', 'closing', 'zz_new', 'net', 'server'];
const badD = CL.filter((c) => !closeErrText({ err: c }) || ascii(closeErrText({ err: c })));
ok('(d) closeErrText：英字の語なし', badD.length === 0, badD.join(','));

const whys = new Set(['(object)', ...RULE_KEYS.map((k) => k.key)]);
for (const m of read('lib/room-state.mjs').matchAll(/mode: 'rules_bad', why: '([^']+)'/g)) whys.add(m[1]);
const badE = [...whys].filter((w) => { const t = gateText({ mode: 'rules_bad', why: w }); return !t || ascii(t) || t.includes(w); });
ok('(e) gateText rules_bad ' + whys.size + ' why：why も英字も出さない', badE.length === 0 && gateText({ mode: 'newer', why: 'x' }) === NEWER_TEXT, badE.join(','));

const changed = [
  ...['conflict', 'unloaded', 'newer', 'rules_bad', 'voided', 'held', 'server', 'closing', 'zz_new_code', 'timeout', 'direct'].map((e) => errText({ err: e })),
  errText({ err: 'bad', what: 'zz_what' }), errText({ err: 'busy', what: 'write:zz' }), errText({ err: 'range', key: 'uma' }), errText({ err: 'range', key: 'zz_key' }), errText({ err: 'range' }),
  ...keys.filter((k) => !Object.prototype.hasOwnProperty.call(RULE_ERR, k)).map((k) => ruleKeyErr(k)), // RULE_ERR の字（範囲を言う・4o で変えていない）は見ない ...CL.map((c) => closeErrText({ err: c })), gateText({ mode: 'rules_bad', why: 'rate' }),
];
const badF = changed.filter((t) => !t.includes('ください'));
ok('(f) 4o の字 ' + changed.length + ' 本：次の手（ください）を言う', badF.length === 0, badF.join(' | '));

// 壊し（毎回）：見張りが赤を出せるか
ok('壊し：英字の語を見つける', !!ascii('止まりました（conflict）') && !ascii('チップ1枚の pt・URL・QR'));
ok('壊し：知らない鍵がそのまま出たら (b) が見つける', !!ascii('ルールの「zz_new」が入れられません。'));
console.log(p + ' ok / ' + f + ' ng');
console.log('KEKKA ' + JSON.stringify({ passed: p, failed: f, mimiso: 0 }));   // ci-3tsu の約束の行（4o の段が「読めない」だった）
process.exitCode = f ? 1 : 0;
