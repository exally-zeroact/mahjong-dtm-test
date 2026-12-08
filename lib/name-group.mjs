/* name-group.mjs — ★戦績の名前まとめ（MEIBO-merge）の画面の下ごしらえ★（定め memory/mahjong_tataki_2026-11-20/meibo_merge_sadame_v1.md v2.2 §2・§4）
 * =============================================================================
 * 画面と node 試験が同じ物を使う純関数。数えは lib/my-stats.mjs（myNameStats の groups・mergeBlocks）。
 * shownName(s)      → trim の後 1〜20字（member の名前と同じ決まり＝倉庫の c_trim の5字・符号点で数える）の字／だめは null
 * keyOk(k)          → 人の鍵の形＝name_key（lib/name-key と同じ手順を通しても変わらない・1〜40字）か、ID-TSUNAGU §5 の ME_KEY（'m '）・ACC_KEY＋16桁の印（'a 0123…'）
 *                     （KEYOK 12-07 本番：アカウントの行をまとめた組の鍵 'a …' を弾き、戦績の頁ごと「全部読めていません」になっていた）
 * namesRes(res)     → mj_my_names の返し { ok: true, rev, groups } の形を確かめて { rev, groups, droppedKeys } ／ 返し自体の形が違う＝null
 *                     ONEBAD（onebad_sadame v2 §1・12-08 司さん「他の人のデータは関係ない」）：形の合わない組・先の組とぶつかる組（同じ group_id／同じ key）は
 *                     その組だけ外す（返った順で先を残す）＝外した組の key は名前ごとの行で出る。droppedKeys＝外した組の keys（倉庫ではまだ組の中）
 * canAct(keys, droppedKeys) → その行（keys）で［名前を統一］［名前を変える］を出してよいか＝外した組の key を1つも含まない（悪い組を吸う・見えない組を変える道を塞ぐ）
 * sameAsPressed(groups, op) → stale・group_gone で読み直した形が、押した操作の結果と同じか（同じ＝2度押し・送り直し＝何も出さない）
 */
import { nameKey, btrim } from './name-key.mjs';
import { groupIndex, ME_KEY, ACC_KEY } from './my-stats.mjs';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
export const NAME_MAX = 20;

export function shownName(s) {
  if (typeof s !== 'string') return null;
  const t = btrim(s);
  const n = [...t].length;
  return n >= 1 && n <= NAME_MAX ? t : null;
}
const ACC_RE = new RegExp('^' + ACC_KEY + '[0-9a-f]{16}$'); // personKey の u と同じ形
export function keyOk(k) {
  if (k === ME_KEY || (typeof k === 'string' && ACC_RE.test(k))) return true;
  return typeof k === 'string' && k.length > 0 && [...k].length <= 40 && nameKey(k) === k;
}
export function namesRes(res) {
  if (!isObj(res) || res.ok !== true || !Number.isSafeInteger(res.rev) || res.rev < 0 || !Array.isArray(res.groups)) return null;
  const groups = [], dropped = new Set(), ids = new Set(), used = new Set();
  for (const g of res.groups) {
    const shapeOk = isObj(g) && typeof g.group_id === 'string' && g.group_id.length > 0 && Array.isArray(g.keys) && g.keys.length > 0
      && g.keys.every(keyOk) && new Set(g.keys).size === g.keys.length && shownName(g.shown_name) === g.shown_name;
    if (!shapeOk || ids.has(g.group_id) || g.keys.some((k) => used.has(k))) {
      if (isObj(g) && Array.isArray(g.keys)) for (const k of g.keys) if (typeof k === 'string') dropped.add(k);
      continue;
    }
    ids.add(g.group_id);
    for (const k of g.keys) used.add(k);
    groups.push({ group_id: g.group_id, shown_name: g.shown_name, keys: [...g.keys] });
  }
  if (!groupIndex(groups)) return null; // 守り（上で外した後は通る）
  return { rev: res.rev, groups, droppedKeys: [...dropped] };
}
export function canAct(keys, droppedKeys) {
  if (!Array.isArray(keys)) return false;
  const d = new Set(Array.isArray(droppedKeys) ? droppedKeys : []);
  return !keys.some((k) => d.has(k));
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
