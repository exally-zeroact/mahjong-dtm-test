/* rules-memory.mjs — A14g（tataki/a14g_sadame_v1.md）覚えたルール（倉庫 mj_my_rules の rules["3"|"4"|"4y"]）を新しい対局に出す形へ取り込む
 * fromMemory(obj, c)：c＝組 '3'|'4'|'4y'（数 3|4 も受ける）。null／undefined→null（覚え無し）／object でない・組違い・rulesOk を通らない→'bad'（画面は既定＋帯＝黙らない）
 *   通れば rulesOk で埋めた形に、隠した鍵（HIDDEN）を defaultRules(n) の値で上書きする（新しい対局は新しいルール＝古い覚えの gosha 等を隠れたまま持ち越さない）
 * pickStart(res)：mj_my_rules の返し → { memory:{3,4,4y}, players, combo, bad:[組…], unread }（unread＝倉庫が読めない・返しが崩れている）
 *   yon3 v1.1 §4 止め5：'4y' の覚えが無く '4' の覚えが在れば、'4'＋yon3 true を '4y' に出す（司さんの今までの4人3打ちは4人打ちの覚え）
 *   last＝'3'|'4'|'4y'（古い倉庫の数 3|4 も受ける）
 */
import { rulesOk, defaultRules } from '../lib/rules.mjs';
import { comboOf, comboPlayers } from '../lib/players-label.mjs';

export const HIDDEN = ['round', 'tie', 'tobi_from', 'kyotaku_end']; // gamen-rules.mjs DETAIL の hide:true と同じ（A9・A13・B2）

const toCombo = (c) => (c === 3 || c === '3' ? '3' : c === 4 || c === '4' ? '4' : c === '4y' ? '4y' : null);

export function fromMemory(obj, c0) {
  const c = toCombo(c0);
  if (obj === null || obj === undefined) return null;
  if (c === null || typeof obj !== 'object' || Array.isArray(obj)) return 'bad';
  const chk = rulesOk(obj);
  if (!chk.ok || comboOf(chk.rules) !== c) return 'bad';
  const d = defaultRules(comboPlayers(c));
  const r = { ...chk.rules };
  for (const k of HIDDEN) r[k] = d[k];
  return r;
}

export function pickStart(res) {
  const memory = { 3: null, 4: null, '4y': null };
  const bad = [];
  if (!res || res.ok !== true || !res.rules || typeof res.rules !== 'object') return { memory, players: 4, combo: '4', bad, unread: true };
  for (const c of ['3', '4', '4y']) {
    const m = fromMemory(res.rules[c], c);
    if (m === 'bad') bad.push(c === '4y' ? c : Number(c)); else memory[c] = m;
  }
  if (memory['4y'] === null && !bad.includes('4y') && memory[4]) memory['4y'] = { ...memory[4], yon3: true };
  const has = (c) => !!memory[c] || bad.includes(c === '4y' ? c : Number(c));
  const last = toCombo(res.last);
  const combo = last && has(last) ? last : has('4') ? '4' : memory[3] ? '3' : '4';
  return { memory, players: comboPlayers(combo), combo, bad, unread: false };
}
