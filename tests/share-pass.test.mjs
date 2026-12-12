/* share-pass.test.mjs — LGNOROOM（12-12）：lib/share-pass.mjs（部屋なしの［共有］とリーグの隠れた部屋で同じ物）
 * 期待値は node の crypto で別に計算して固定した（sha256(token+':p') の先頭8字 % 10000 を4桁）。
 * node tests/share-pass.test.mjs
 */
import { sha256Hex, sharePass, shareName } from '../lib/share-pass.mjs';
let ok = 0, ng = 0;
const eq = (name, got, want) => { if (got === want) ok++; else { ng++; console.log('赤', name, JSON.stringify(got), '期待', JSON.stringify(want)); } };
eq('sha256Hex abc:p 先頭8', (await sha256Hex('abc:p')).slice(0, 8), '3470c0ab');
eq('sharePass abc', await sharePass('abc'), '4587');
eq('sharePass tok-XYZ_123', await sharePass('tok-XYZ_123'), '4267');
eq('sharePass 空', await sharePass(''), '3336');
eq('sharePass t65（頭を0で埋める）', await sharePass('t65'), '0003');
eq('同じ token は送り直しで同じパス', await sharePass('abc'), await sharePass('abc'));
for (let i = 0; i < 50; i++) { const p = await sharePass('r' + i); if (!/^\d{4}$/.test(p)) eq('4桁 r' + i, p, '数4つ'); else ok++; }
eq('shareName 形（前と同じ）', shareName(new Date(2026, 11, 2, 9, 5)), '対局 2026/12/2 9:05');
eq('shareName 2桁の時', shareName(new Date(2026, 0, 31, 23, 59)), '対局 2026/1/31 23:59');
console.log(`share-pass ${ok}/${ng}`);
process.exit(ng ? 1 : 0);
