/* share-pass.mjs — 人に見せない部屋のパスと自動の部屋名（1本だけ）
 * SHARE v2.1 §2-4（部屋なしの［共有］）と LGNOROOM（12-12・リーグごとの隠れた部屋）が同じ物を使う。
 * パス＝sha256(token + ':p') の先頭8字を数にして 10000 で割った余りを4桁＝同じ token なら送り直しで同じパス（人には見せない・URL で入る）。
 * ブラウザと node（>=20）の両方で動く（globalThis.crypto.subtle）。
 */
export async function sha256Hex(s) {
  const b = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
export async function sharePass(token) { const h = await sha256Hex(token + ':p'); return String(parseInt(h.slice(0, 8), 16) % 10000).padStart(4, '0'); }
export const shareName = (d) => '対局 ' + d.getFullYear() + '/' + (d.getMonth() + 1) + '/' + d.getDate() + ' ' + d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0');
