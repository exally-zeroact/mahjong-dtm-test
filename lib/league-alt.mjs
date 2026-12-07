/* league-alt.mjs — LGMIX（memory/mahjong_tataki_2026-11-20/lgmix_sadame.md v3 §3）リーグの「ほかの打ち方」＝主の打ち方の他に 4人／3人／4人3打ち の卓も使う
 * 画面（js/gamen-league.mjs）は行を描くだけ・どの欄（rules_alt／rules_alt2）へ入れるか・送る鍵はここで決める（node の試験＝tests/league-alt.test.mjs）
 *   othersFrom(val)                   → { '4': row, '3': row, '4y': row }（row＝{ on, start_pts, return_pts, uma }・在る alt／alt2 は組で拾う・無い組は既定）
 *   otherKinds(mainK)                 → 主の組を除いた組（並び '4','3','4y'）
 *   buildAlts({ main, others, lg })   → { err } | { rules_alt, rules_alt2 }（rules_alt2 が undefined＝鍵を送らない）
 *     main＝rulesOk を通した主のルール・lg＝直すリーグ（作る時は null）
 *     欄：主が 4／4y → 3人は rules_alt・もう一方の4人の組は rules_alt2。主が 3 → 在る alt／alt2 の組はその欄のまま・新しい組は空いた欄（alt が先）
 *     鍵：作る＝rules_alt は いつも（物か null）・rules_alt2 は入の時だけ（stop3）。直す＝rules_alt は いつも・rules_alt2 はリーグに在るか入の時（物か null）
 *     err＝rulesOk の誤りの鍵（ruleKeyErr へ）か 'clash'（同じ組が2つ＝「ほかの打ち方と同じ打ち方は選べません。」）
 */
import { rulesOk, defaultRules } from './rules.mjs';
import { comboOf, comboPlayers, COMBOS } from './players-label.mjs';

export const CLASH_TEXT = 'ほかの打ち方と同じ打ち方は選べません。';
export const otherKinds = (mainK) => COMBOS.filter((k) => k !== mainK);
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);

function rowOf(k, src) {
  const d = isObj(src) ? src : defaultRules(comboPlayers(k));
  return { on: isObj(src), start_pts: d.start_pts, return_pts: d.return_pts, uma: Array.isArray(d.uma) ? d.uma.slice() : [] };
}
export function othersFrom(val) {
  const v = val || {}, out = {};
  for (const k of COMBOS) out[k] = rowOf(k, [v.rules_alt, v.rules_alt2].find((r) => isObj(r) && comboOf(r) === k) || null);
  return out;
}
export function buildAlts({ main, others, lg }) {
  const mainK = comboOf(main);
  if (!mainK) return { err: 'players' };
  const built = {};
  for (const k of otherKinds(mainK)) {
    const a = others && others[k];
    if (!a || !a.on) continue;
    const o = { ...main, players: comboPlayers(k), start_pts: a.start_pts, return_pts: a.return_pts, uma: Array.isArray(a.uma) ? a.uma.slice() : a.uma };
    if (k === '4y') o.yon3 = true; else delete o.yon3; // 主の yon3 を写さず組で必ず書き直す（yon3 §4 止め2）
    const c = rulesOk(o);
    if (!c.ok) return { err: c.err };
    built[k] = c.rules;
  }
  let alt = null, alt2 = null;
  if (mainK !== '3') {
    alt = built['3'] || null;
    alt2 = built[mainK === '4' ? '4y' : '4'] || null;
  } else {
    const ka = lg && isObj(lg.rules_alt) ? comboOf(lg.rules_alt) : null, kb = lg && isObj(lg.rules_alt2) ? comboOf(lg.rules_alt2) : null;
    const fresh = [];
    for (const k of ['4', '4y']) {
      if (!built[k]) continue;
      if (k === ka) alt = built[k]; else if (k === kb) alt2 = built[k]; else fresh.push(k);
    }
    for (const k of fresh) { if (!alt) alt = built[k]; else if (!alt2) alt2 = built[k]; else return { err: 'clash' }; }
  }
  const ks = [mainK, comboOf(alt), comboOf(alt2)].filter(Boolean);
  if (new Set(ks).size !== ks.length) return { err: 'clash' };
  const out = { rules_alt: alt };
  if (lg ? (lg.rules_alt2 != null || alt2) : alt2) out.rules_alt2 = alt2;
  return out;
}
