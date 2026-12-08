/* name-key.mjs — ★名前のそろえた字★（設計図 v15.8 N1）
 * =============================================================================
 * 倉庫の mahjong_private.mj_name_key(name) と ★1字も違わない手順★（試験＝tests/name-key.live.mjs が
 * 同じ字の表を両方に通して答えが同じかを見る）。画面は「同じ名前の人がいます」を先に出すために使う。
 * ★倉庫が出す key が正★（端末の字は信じない）。ここは画面の先回りだけ。
 *
 * 手順（版 NAME_KEY_VER＝1）：
 *   ① NFKC（全角英数→半角・半角カナ→全角・合字や丸数字もほどく）＝★倉庫と同じ答えだと測った字だけ★（onebad_n23_sadame v7 §3(a)(g)）：
 *      端末の NFKC が変えるのに ALLOW_R に無い字（倉庫の版が知らない新しい字）は変えずに置き、その前後で区切って区ごとに NFKC。
 *      区の答えに COMPOK_R に無い合成字（倉庫が合成しない新しい組）が出たら、その区は1字ずつ NFKC（合成しない）。
 *      ＝端末の Unicode が倉庫より新しくても答えは倉庫と同じか「まとめない」側だけ（端末だけで名前が重ならない）。
 *   ② カタカナ（ァ U+30A1〜ヶ U+30F6・ヽ ヾ）をひらがなに（−0x60）
 *   ③ 空白の字（SPACES の13字）を消す（NFKC の後は全角の空白・U+2000 台も半角の空白になる）
 *   ④ 英字 A〜Z だけを小文字に（★toLowerCase は使わない★＝倉庫の lower() は場所の設定で変わる）
 * 手順を変える日は NAME_KEY_VER を上げ、倉庫の関数と一緒に変える（設計図 N1 の寄せ直しの手順）。
 */
export const NAME_KEY_VER = 1;
import { ALLOW_R, COMPOK_R } from './name-key-tables.mjs';
const inR = (R, c) => { let lo = 0, hi = R.length - 1; while (lo <= hi) { const m = (lo + hi) >> 1; if (c < R[m][0]) hi = m - 1; else if (c > R[m][1]) lo = m + 1; else return true; } return false; };
/* 倉庫と同じ NFKC（表を差し替えられる形＝試験が表から1字抜いて確かめる） */
export function makeNfkc(allowR, compR) {
  const newComp = (r) => { for (const ch of r) if (ch.normalize('NFD') !== ch && !inR(compR, ch.codePointAt(0))) return true; return false; };
  return (str) => {
    let out = '', seg = '';
    const flush = () => {
      if (!seg) return;
      let r = seg.normalize('NFKC');
      if (newComp(r)) r = [...seg].map((ch) => ch.normalize('NFKC')).join('');
      out += r; seg = '';
    };
    for (const ch of str) {
      if (ch.normalize('NFKC') !== ch && !inR(allowR, ch.codePointAt(0))) { flush(); out += ch; } else seg += ch;
    }
    flush();
    return out;
  };
}
export const nfkcLikeDb = makeNfkc(ALLOW_R, COMPOK_R);
/* 消す空白の字（倉庫の関数と同じ13字・\s は JS と倉庫で範囲が違うので使わない） */
export const SPACES = new Set([0x9, 0xa, 0xb, 0xc, 0xd, 0x20, 0x85, 0x1680, 0x180e, 0x200b, 0x2028, 0x2029, 0xfeff]);
/* 倉庫の c_trim（schema.sql:983 他）と同じ5字だけを前後から削る（JS の trim は削る字が多い＝倉庫と割れる）＝room-state と rules が共有 */
export const TRIM = new Set([' ', '\t', '\n', '\r', '　']);
export const btrim = (x) => { const a = [...x]; let i = 0, j = a.length; while (i < j && TRIM.has(a[i])) i++; while (j > i && TRIM.has(a[j - 1])) j--; return a.slice(i, j).join(''); };

export function nameKey(name, nfkc = nfkcLikeDb) {
  let s = (typeof nfkc === 'function' ? nfkc : nfkcLikeDb)(String(name ?? ''));
  let out = '';
  for (const ch of s) {
    const c = ch.codePointAt(0);
    if ((c >= 0x30a1 && c <= 0x30f6) || c === 0x30fd || c === 0x30fe) out += String.fromCodePoint(c - 0x60);
    else if (c >= 0x41 && c <= 0x5a) out += String.fromCodePoint(c + 0x20);
    else if (SPACES.has(c)) continue;
    else out += ch;
  }
  return out;
}
