/* tsunagi.mjs — ★人はアドレスで持つ（ID-TSUNAGU）の画面の部品★（定め memory/mahjong_tataki_2026-11-20/id_tsunagu_sadame_v1.md v4.1）
 * =============================================================================
 * 画面と node 試験が同じ物を使う純関数（DOM・倉庫に触らない）。
 * - 名前の字の確かめ（§1）：nameOk(s) → { ok: true, name } ／ { ok: false }（倉庫 mj_my_name と同じ＝c_trim の5字を前後から落として 1〜20字・そろえた字が空でない）
 * - 名前ごとの招待の URL（§3）：/r/#i=<token>（部屋の token を入れない・ハッシュ＝サーバのログに出ない）。token＝base64url 43字。
 * - mj_link_me の返しを画面の形へ（§2b）：linkView(res) → { kind: 'line', name, member_id } ／ { kind: 'ask', names, taken, stamp } ／ null
 *   （ID-JIDOU-NASHI §2-4b：stamp＝名簿の判子 32字の16進だけ通す・形が違えば null＝画面は［ありません］を送らず開き直す）
 * - 名を決めた後の1行（§2b）：pastLine(linked) → 「過去の n 部屋の「○○」をあなたにつなぎました」｜null
 * - 名簿の行の釦（§3・§4）：rosterActs(m, kan) → { invite, unlink }（持ち主と管だけ・つながっていない active の名に［招待］・つながっている名に［つながりを外す］）
 */
import { btrim, nameKey } from './name-key.mjs';

export const INVITE_TOKEN = /^[A-Za-z0-9_-]{43}$/;
export function inviteFromHash(hash) {
  const m = /^#i=([A-Za-z0-9_-]{43})$/.exec(typeof hash === 'string' ? hash : '');
  return m ? m[1] : null;
}
export function inviteUrl(origin, token) {
  if (typeof origin !== 'string' || !INVITE_TOKEN.test(token || '')) return null;
  return origin.replace(/\/+$/, '') + '/r/#i=' + token;
}

export function nameOk(s) {
  if (typeof s !== 'string') return { ok: false };
  const name = btrim(s);
  const n = [...name].length;
  const k = nameKey(name);
  if (n < 1 || n > 20 || !k || [...k].length > 40) return { ok: false };
  return { ok: true, name };
}

const isStr = (x) => typeof x === 'string' && x.length > 0;
const namesOf = (a) => (Array.isArray(a) ? a.filter((x) => x && isStr(x.member_id) && isStr(x.name)).map((x) => ({ member_id: x.member_id, name: x.name })) : []);
export const STAMP = /^[0-9a-f]{32}$/;
export function linkView(res) {
  if (!res || res.ok !== true) return null;
  if (res.r === 'linked' && isStr(res.name) && isStr(res.member_id)) return { kind: 'line', name: res.name, member_id: res.member_id };
  if (res.r === 'ask' || res.r === 'taken') {
    const names = namesOf(res.names);
    const stamp = typeof res.stamp === 'string' && STAMP.test(res.stamp) ? res.stamp : null;
    return names.length ? { kind: 'ask', names, taken: res.r === 'taken', stamp } : null;
  }
  return null;
}

export function pastLine(linked) {
  const xs = Array.isArray(linked) ? linked.filter((x) => x && isStr(x.room_id) && isStr(x.member_id) && isStr(x.name)) : [];
  if (!xs.length) return null;
  const nm = [...new Set(xs.map((x) => x.name))].join('」「');
  return '過去の ' + xs.length + ' 部屋の「' + nm + '」をあなたにつなぎました';
}

export function rosterActs(m, kan) {
  if (!kan || !m || m.active === false) return { invite: false, unlink: false };
  const tied = m.me === true || m.taken === true || m.left === true;
  return { invite: !tied, unlink: tied };
}
