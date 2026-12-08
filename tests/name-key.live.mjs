/* name-key.live.mjs — ★倉庫の mj_name_key と lib/name-key.mjs が1字も違わないか★（設計図 v15.8 N1）
 * =============================================================================
 * 本物のテスト倉庫に当てる（鍵 ~/.supabase-token が要る＝CI では走らない・tests-no-ci.json）。読むだけ（行を作らない）。
 * 同じ字の表を両方に通して、答えが全部同じかを見る。表＝カタカナの区画 U+30A0〜30FF 全部・ひらがな・半角カナ U+FF61〜FF9F 全部・
 * A〜Z a〜z 全角英字・消す空白13字＋NFKC で空白になる字・名前らしい字の組。
 * 使い方: node tests/name-key.live.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { stripJsComments } from '../scripts/apply-schema.mjs';
import { nameKey, SPACES } from '../lib/name-key.mjs';
import { ALLOW_R, COMPOK_R } from '../lib/name-key-tables.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = stripJsComments(fs.readFileSync(path.join(ROOT, 'js/supa-config.js'), 'utf8'));
const ref = /https:\/\/([a-z0-9]+)\.supabase\.co/.exec(src)[1];
/* ★倉庫の門（設計 I-6）★ env の字だけでなく ref を直に見る（字は supa-config.js だけが持つ＝ここは sha256 の頭16字の指紋で照らす）＝khaw（全アプリ共有のテスト倉庫）でなければ1行も呼ばずに止める（本番 auth に試しのアカウントを作らない） */
if ((await import('node:crypto')).createHash('sha256').update(ref).digest('hex').slice(0, 16) !== '3f9e1d8e0f1061e2') { console.log('★中止★ 倉庫が khaw でない（' + ref.slice(0, 4) + '…）＝1行も呼ばない'); process.exit(1); }
if (!/env:\s*'test'/.test(src)) { console.log('★中止★ test の倉庫でない'); process.exit(1); }
const raw = fs.readFileSync(path.join(os.homedir(), '.supabase-token'), 'utf8').trim();
let token = raw; try { token = JSON.parse(raw).token; } catch (_) { /* 素の字 */ }

const T = [];
const range = (a, b) => { for (let c = a; c <= b; c++) T.push(String.fromCodePoint(c)); };
range(0x30a0, 0x30ff);           // カタカナの区画 全部（寄せる字も寄せない字も）
range(0x3041, 0x3096);           // ひらがな
range(0xff61, 0xff9f);           // 半角カナ 全部
range(0x41, 0x5a); range(0x61, 0x7a); range(0xff21, 0xff3a); range(0xff41, 0xff5a);
for (const c of SPACES) T.push('甲' + String.fromCodePoint(c) + '乙');
for (const c of [0x3000, 0xa0, 0x2002, 0x2003, 0x2009, 0x202f, 0x205f]) T.push('甲' + String.fromCodePoint(c) + '乙');
T.push('Ａ' + String.fromCodePoint(0x1ccf0) + 'ア', 'が' + String.fromCodePoint(0x1ccf0), String.fromCodePoint(0x16d63, 0x16d67), String.fromCodePoint(0x16d69), '한글ｶﾞ①');
T.push('ｶﾞｷﾞｸﾞ', 'ﾊﾟﾋﾟ', 'ｳﾞ', 'コーヒー', 'ツー　Ａ', ' 甲 ', '甲①②', '㍻', 'ÄİZ', 'Straße', 'ﬁ', '髙橋', '𠮷野', 'つー(仮)', '');

/* 字の表は jsonb で1本に渡す（引用は使い捨ての札つきの $…$） */
const tag = 'mjnk' + Math.random().toString(36).slice(2, 8);
const quote = '$' + tag + '$';
const sql = 'select jsonb_agg(mahjong_private.mj_name_key(x) order by i) as k from jsonb_array_elements_text('
  + quote + JSON.stringify(T) + quote + '::jsonb) with ordinality t(x, i)';
const r = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
  method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ query: sql }),
});
const body = await r.text();
/* ★process.exit は使わない★（fetch の後に呼ぶと Windows の node が UV_HANDLE_CLOSING で落ちて exit 127） */
const got = r.ok ? JSON.parse(body)[0].k : null;
if (!r.ok) console.log(`★失敗★ HTTP ${r.status}: ${body.slice(0, 300)}`);
else if (!Array.isArray(got) || got.length !== T.length) console.log(`★失敗★ 倉庫の答えが ${got?.length} 件（送った ${T.length} 件）`);
const whole = Array.isArray(got) && got.length === T.length;
let p = 0, f = 0;
if (whole) T.forEach((s, i) => {
  const js = nameKey(s);
  if (js === got[i]) p++;
  else { f++; console.log(`  ✗ ${JSON.stringify(s)}（U+${[...s].map((c) => c.codePointAt(0).toString(16)).join(' ')}）倉庫 ${JSON.stringify(got[i])}／lib ${JSON.stringify(js)}`); }
});
console.log(`  表 ${T.length} 件を倉庫と lib に通した`);

/* ── 見張り（onebad_n23_sadame v7 §3(b)(g)）：lib/name-key-tables.mjs の2つの表が、今の node と倉庫で測り直した答えと同じか ──
 *   ALLOW＝node の NFKC が変える字のうち倉庫も同じ答えの字／COMPOK＝node の NFC が作る合成字のうち倉庫も同じに合成する字。
 *   割れたら赤＝node か倉庫の版が変わった合図（--write で表を書き直し、画面と一緒に出す）。 */
let tblOk = false;
if (whole) {
  const K = [], C = [];
  for (let c = 0; c <= 0x10ffff; c++) {
    if (c >= 0xd800 && c <= 0xdfff) continue;
    const ch = String.fromCodePoint(c);
    if (ch.normalize('NFKC') !== ch) K.push(c);
    const d = ch.normalize('NFD'); if (d !== ch && d.normalize('NFC') === ch) C.push(c);
  }
  const agg = async (arr, form) => {
    const rr = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
      method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: `select jsonb_agg(normalize(x, ${form}) order by i) as k from jsonb_array_elements_text(${quote}${JSON.stringify(arr)}${quote}::jsonb) with ordinality t(x, i)` }),
    });
    const bt = await rr.text(); if (!rr.ok) throw new Error('HTTP ' + rr.status + ' ' + bt.slice(0, 200));
    return JSON.parse(bt)[0].k;
  };
  try {
    const a = await agg(K.map((c) => String.fromCodePoint(c)), 'NFKC');
    const b = await agg(C.map((c) => String.fromCodePoint(c).normalize('NFD')), 'NFC');
    const allow = K.filter((c, i) => a[i] === String.fromCodePoint(c).normalize('NFKC'));
    const comp = C.filter((c, i) => b[i] === String.fromCodePoint(c));
    const rng = (xs) => { const o = []; for (const x of xs) { const l = o[o.length - 1]; if (l && l[1] === x - 1) l[1] = x; else o.push([x, x]); } return o; };
    const aR = rng(allow), cR = rng(comp);
    if (process.argv.includes('--write')) {
      const NL = '\n';
      const fmt = (R) => '[' + NL + R.map(([x, y]) => `[0x${x.toString(16)},0x${y.toString(16)}]`).reduce((o, x, i) => { if (i % 8 === 0) o.push([]); o[o.length - 1].push(x); return o; }, []).map((r) => '  ' + r.join(',')).join(',' + NL) + ',' + NL + ']';
      const file = path.join(ROOT, 'lib/name-key-tables.mjs');
      const head = [
        '/* name-key-tables.mjs — ★倉庫の NFKC／NFC と同じ答えだと測った字の表★（onebad_n23_sadame v7 §3(a)(g)・機械で書いた＝手で直さない）',
        ' * 書き直し: node tests/name-key.live.mjs --write（テスト倉庫に当てて測る・読むだけ）。見張り＝同じ台本を --write なしで回すと、表と倉庫が割れたら赤。',
        ` * 測った時: node ${process.versions.node}（Unicode ${process.versions.unicode}）・テスト倉庫。`,
        ` *   ALLOW_R  ＝node の NFKC が変える字 ${K.length} のうち、倉庫の normalize(…, NFKC) が同じ答えの ${allow.length} 字（範囲 ${aR.length}）`,
        ` *   COMPOK_R ＝node の NFC が作る合成字 ${C.length} のうち、倉庫の normalize(分解, NFC) も同じ字に合成する ${comp.length} 字（範囲 ${cR.length}）`,
        ' */', ''].join(NL);
      fs.writeFileSync(file, head + 'export const ALLOW_R = ' + fmt(aR) + ';' + NL + 'export const COMPOK_R = ' + fmt(cR) + ';' + NL);
      console.log('  書き直した lib/name-key-tables.mjs');
    }
    tblOk = JSON.stringify(aR) === JSON.stringify(ALLOW_R) && JSON.stringify(cR) === JSON.stringify(COMPOK_R);
    if (tblOk) console.log(`  ✓ 表が今の node（Unicode ${process.versions.unicode}）と倉庫の答えと同じ（ALLOW ${allow.length}／${K.length}・COMPOK ${comp.length}／${C.length}）`);
    else console.log(`  ✗ 表が割れた（測り直し ALLOW ${allow.length}・COMPOK ${comp.length}）＝node か倉庫の版が変わった。--write で書き直す`);
  } catch (e) { console.log('  ✗ 表の見張りが測れなかった ' + e.message); }
}
if (tblOk) p++; else f++;
console.log(`\n${p} passed, ${f} failed`);
process.exitCode = f || !whole ? 1 : 0;
