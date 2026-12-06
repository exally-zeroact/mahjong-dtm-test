/* LEAGUE-SHUURYOU（定め v11.1 §5・v5 止め2・v5.1 止め4）：この端末に残ったリーグの送れていない点（mj-league-out:<uid>:<lid>）の帯
 *   ホーム（gamen-home）と league.html（gamen-league）が同じ物を使う（任意1＝作りを1つに）。
 *   scan(uid, ls)    … 並びが空でないリーグを全部拾う（ls＝localStorage の形：length・key(i)・getItem(k)）
 *   bandHtml(item, esc, ask) … 帯1枚の字と釦（ask＝確かめを開いている lid）
 *   drop(uid, lid, ls) … そのリーグの並びだけ消す（他のリーグ・部屋には触らない）
 * 守る事：続いているリーグ（終わっていない・取り消していない）で先頭が止まっていない並びは［捨てる］を出さない（送れば入る点を捨てさせない）。
 *   先頭に sent_at が在る＝倉庫に入ったか確かめられない＝「入りません」と言わない（v11 S1 と同じ字の決まり）。
 */
export const OUT_P = (uid) => 'mj-league-out:' + uid + ':';
export const INFO_K = (uid, lid) => 'mj-league-info:' + uid + ':' + lid;

function readJson(ls, k) {
  try { const s = ls.getItem(k); return s ? JSON.parse(s) : null; } catch { return null; }
}

export function scan(uid, ls) {
  if (!uid || !ls) return [];
  const p = OUT_P(uid), out = [];
  let keys = [];
  try { for (let i = 0; i < ls.length; i++) { const k = ls.key(i); if (k && k.startsWith(p) && k.length > p.length) keys.push(k); } } catch { return []; }
  keys = keys.sort();
  for (const k of keys) {
    const q = readJson(ls, k);
    if (!Array.isArray(q) || !q.length) continue;
    const lid = k.slice(p.length);
    const info = readJson(ls, INFO_K(uid, lid));
    const league = info && info.league && typeof info.league === 'object' ? info.league : null;
    const rid = info && typeof info.rid === 'string' && info.rid ? info.rid : null;
    const head = q[0] || {};
    const over = !!(league && (league.ended_at || league.voided));
    out.push({
      lid, n: q.length, rid,
      name: league && typeof league.name === 'string' && league.name.trim() ? league.name.trim() : 'リーグ',
      sent: !!head.sent_at,
      canOpen: !!rid,
      canDrop: over || !!head.held,
    });
  }
  return out;
}

export function confirmText(it) {
  return it.sent
    ? 'この端末のデータ ' + it.n + ' 件を捨てます。最初の1件は部屋に入ったか確かめられません'
    : 'この端末のデータ ' + it.n + ' 件を捨てます。部屋には入りません';
}

export function bandHtml(it, esc, ask) {
  let h = '<div class="obi obi-warn lg-out" data-lgout="' + esc(it.lid) + '"><span class="lg-out-t">' + esc('リーグ『' + it.name + '』に送られていないデータが ' + it.n + ' 件あります') + '</span>';
  if (!it.canOpen && !it.canDrop) h += '<span class="lg-out-s">この端末では確かめられません。部屋の頁を開くと確かめられます</span>';
  if (it.canOpen) h += '<a class="btn-s lg-mbtn" data-lgopen href="taikyoku.html?room=' + encodeURIComponent(it.rid) + '&league=' + encodeURIComponent(it.lid) + '">開く</a>';
  if (it.canDrop) {
    if (ask === it.lid) {
      h += '<span class="lg-out-s" data-lgaskt>' + esc(confirmText(it)) + '</span>' +
        '<button class="btn-s lg-mbtn" type="button" data-lgdrop2="' + esc(it.lid) + '">捨てる</button>' +
        '<button class="btn-s lg-mbtn" type="button" data-lgno>やめる</button>';
    } else h += '<button class="btn-s lg-mbtn" type="button" data-lgdrop="' + esc(it.lid) + '">この端末の分を捨てる</button>';
  }
  return h + '</div>';
}

export function drop(uid, lid, ls) {
  try { ls.removeItem(OUT_P(uid) + lid); return true; } catch { return false; }
}
