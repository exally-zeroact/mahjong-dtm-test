/* url-token.test.mjs — ★lib/url-token.mjs の token の形と hash の式★（CI）
 * ① newToken は小文字 hex 32字・1000本で重なり0 ② tokenHash は node:crypto の sha256(UTF8 の字) と同じ・小文字 hex 64字
 * ③ 決めた字の答え（式が変わったら赤）④ 形の違い（31字・33字・大文字・数・null）は投げる
 * 使い方: node tests/url-token.test.mjs
 */
import crypto from 'node:crypto';
import { newToken, tokenHash, TOKEN_RE, HASH_RE, urlEntry } from '../lib/url-token.mjs';

let p = 0, f = 0;
const ok = (name, cond, why = '') => { if (cond) p++; else { f++; console.log('  ✗ ' + name + (why ? ' — ' + why : '')); } };

const many = Array.from({ length: 1000 }, newToken);
ok('① newToken は小文字 hex 32字', many.every((t) => TOKEN_RE.test(t)), many.find((t) => !TOKEN_RE.test(t)));
ok('① 1000本で重なり0', new Set(many).size === 1000);
for (const t of many.slice(0, 20)) {
  const h = await tokenHash(t);
  ok('② tokenHash＝node の sha256(UTF8)', h === crypto.createHash('sha256').update(t, 'utf8').digest('hex') && HASH_RE.test(h), t);
}
const FIX = '00112233445566778899aabbccddeeff';
ok('③ 決めた字の答え', (await tokenHash(FIX)) === crypto.createHash('sha256').update(FIX).digest('hex'));
ok('③ 決めた字の答え（字で固定）', (await tokenHash(FIX)) === '5947d7c33d783f94b3b4c1a96ebc8991ed28f1b069b71e03376cba8caa98a720');
for (const [name, bad] of [['31字', FIX.slice(1)], ['33字', FIX + '0'], ['大文字', FIX.toUpperCase()], ['数', 1], ['null', null], ['64字の hash', 'a'.repeat(64)]]) {
  let threw = false; try { await tokenHash(bad); } catch (_) { threw = true; }
  ok('④ 形の違いは投げる：' + name, threw);
}
// ⑤ URLBROKEN（定め mahjong_urlbroken_sadame v1.1）：urlEntry(pathname, hash, search) の答え
const T = '0123456789abcdef'.repeat(2), I43 = 'Ab-_' + 'x'.repeat(39);
const E = (p, h = '', q = '') => JSON.stringify(urlEntry(p, h, q));
for (const [name, got, want] of [
  ['小文字 token', E('/r/' + T), { kind: 'token', token: T }],
  ['大文字→小文字', E('/r/' + T.toUpperCase()), { kind: 'token', token: T }],
  ['末尾 /', E('/r/' + T + '/'), { kind: 'token', token: T }],
  ['31字→broken', E('/r/' + T.slice(1)), { kind: 'broken' }],
  ['33字→broken', E('/r/' + T + 'a'), { kind: 'broken' }],
  ['/r/ だけ→broken', E('/r/'), { kind: 'broken' }],
  ['/r→broken', E('/r'), { kind: 'broken' }],
  ['/r/#i=43字→invite', E('/r/', '#i=' + I43), { kind: 'invite', token: I43 }],
  ['#i=42字→broken', E('/r/', '#i=' + I43.slice(1)), { kind: 'broken' }],
  ['#i=43字の後ろに字→broken', E('/r/', '#i=' + I43 + 'z'), { kind: 'broken' }],
  ['token と #i= の両方→invite', E('/r/' + T, '#i=' + I43), { kind: 'invite', token: I43 }],
  ['/taikyoku.html#i=43字→invite', E('/taikyoku.html', '#i=' + I43), { kind: 'invite', token: I43 }],
  ['/taikyoku.html→none', E('/taikyoku.html'), { kind: 'none' }],
  ['/taikyoku.html?room=→none', E('/taikyoku.html', '', '?room=abc'), { kind: 'none' }],
  ['/rx→none', E('/rx'), { kind: 'none' }],
  ['/robots.txt→none', E('/robots.txt'), { kind: 'none' }],
  ['/R/<token>→none', E('/R/' + T), { kind: 'none' }],
  ['/r/?pwreset=1→none（再設定の戻り）', E('/r/', '', '?pwreset=1'), { kind: 'none' }],
  ['/r/#type=recovery→none', E('/r/', '#access_token=x&type=recovery'), { kind: 'none' }],
  ['/r/?pwreset=10→broken', E('/r/', '', '?pwreset=10'), { kind: 'broken' }],
]) ok('⑤ urlEntry ' + name, got === JSON.stringify(want), got);
ok('⑤ 招待の字は lib/tsunagi.mjs inviteFromHash と同じ', (await import('../lib/tsunagi.mjs')).inviteFromHash('#i=' + I43) === I43 && (await import('../lib/tsunagi.mjs')).inviteFromHash('#i=' + I43.slice(1)) === null);
console.log(`\nurl-token: ${p} passed, ${f} failed`);
process.exitCode = f ? 1 : 0;
