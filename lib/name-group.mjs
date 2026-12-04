/* name-group.mjs — ★戦績の名前まとめ（MEIBO-merge）の画面の下ごしらえ★（定め memory/mahjong_tataki_2026-11-20/meibo_merge_sadame_v1.md v2.2 §2・§4）
 * =============================================================================
 * 画面と node 試験が同じ物を使う純関数。数えは lib/my-stats.mjs（myNameStats の groups・mergeBlocks）。
 * shownName(s)      → trim の後 1〜20字（member の名前と同じ決まり＝倉庫の c_trim の5字・符号点で数える）の字／だめは null
 * keyOk(k)          → name_key の形（lib/name-key と同じ手順を通しても変わらない・1〜40字）
 * namesRes(res)     → mj_my_names の返し { ok: true, rev, groups } の形を確かめて { rev, groups } ／ 形が違う＝null
 * sameAsPressed(groups, op) → stale・group_gone で読み直した形が、押した操作の結果と同じか（同じ＝2度押し・送り直し＝何も出さない）
 */
import { nameKey, btrim } from './name-key.mjs';
import { groupIndex } from './my-stats.mjs';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
export const NAME_MAX = 20;

export function shownName(s) {
  if (typeof s !== 'string') return null;
  const t = btrim(s);
  const n = [...t].length;
  return n >= 1 && n <= NAME_MAX ? t : null;
}
export function keyOk(k) {
  return typeof k === 'string' && k.length > 0 && [...k].length <= 40 && nameKey(k) === k;
}
export function namesRes(res) {
  if (!isObj(res) || res.ok !== true || !Number.isSafeInteger(res.rev) || res.rev < 0 || !Array.isArray(res.groups)) return null;
  if (!res.groups.every((g) => isObj(g) && Array.isArray(g.keys) && g.keys.every(keyOk) && shownName(g.shown_name) === g.shown_name)) return null;
  if (!groupIndex(res.groups)) return null;
  return { rev: res.rev, groups: res.groups.map((g) => ({ group_id: g.group_id, shown_name: g.shown_name, keys: [...g.keys] })) };
}
export function sameAsPressed(groups, op) {
  if (!Array.isArray(groups) || !isObj(op)) return false;
  const nm = shownName(op.shown_name);
  if (op.op === 'merge') {
    const ks = Array.isArray(op.keys) ? op.keys : [];
    return groups.some((g) => g.shown_name === nm && ks.every((k) => g.keys.includes(k)));
  }
  if (op.op === 'rename') {
    const g = op.group_id ? groups.find((x) => x.group_id === op.group_id) : groups.find((x) => x.keys.includes(op.key));
    return !!g && g.shown_name === nm;
  }
  if (op.op === 'split') return !groups.some((g) => g.group_id === op.group_id);
  return false;
}
