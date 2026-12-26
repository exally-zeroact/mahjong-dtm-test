/* my-stats.mjs — ★C2 自分の戦績（部屋をまたいで・出た部屋も）★（定め memory/mahjong_tataki_2026-11-20/c2_sadame.md v9.4 §2・試験 c2_shiken.md）
 * =============================================================================
 * 画面と node 試験が同じ物を使う純関数。★自分で式を持たない★＝数は room-state の tableView（D3 leagueRank の addTable と同じ）だけから取る。
 *
 * pages＝[{ after, data }]（after＝その頁を読んだ時に渡した印・1頁目は null／data＝mj_account('my_stats') の返し）
 * myComplete(pages) → { ok: true } ／ { ok: false, err: 'unloaded' | 'bad' }
 *   unloaded＝頁が無い・ok でない（busy も）・more が最後の頁だけ false でない・after が前の頁の next_after と違う・at が違う・同じ部屋の side が頁で違う
 *   bad＝形が違う（rows・room_id・side・me・st・out の al・1頁目の unlinked）
 * myStats(pages, { filter, mode, players }) →
 *   { ok: true, groups, skipped, unlinked, afterLeave, noRate, outRooms } ／ { ok: false, err: 'unloaded' | 'bad' | 'newer' | 'mode' | 'players' | 'filter' }
 *   mode＝'pt'（半荘の pt10・飛び賞込み）／'extras'（＋卓の枚＝windows の pt10−hanPt10・extrasOk の卓だけ・外へ払う種は入らない）／
 *         'ten'（卓のレートで換えた点＝pt10×rate/10・rate null の卓は入れず noRate に数える）／
 *         'rate'（RATEMONEY 12-11：半荘ごとに pt10×rate/10・枚と紙の得点は入れない・rate null の半荘は数えて v=0・noRate に数える）
 *   G.rated＝卓のレートが在る半荘の数（全 mode・RATEMONEY v1.2：点か pt かを判じる材料）
 *   ★数える単位（定め §2 UNIT）★＝n・順位・pt は半荘ごと／枚（extras）と点（ten）の枚の分は卓ごと（卓の最後に数えた半荘へ付ける）
 *   players＝'all' | 4 | 3 | '4y'（groups は 4人・3人・4人3打ちを別に数える＝ラス＝4位／3位／4位・分けは卓の rules の comboOf＝yon3 v1.1 §6）
 *   filter＝{ league?: id|null, rate?: 数|null, from?: 'YYYY-MM-DD', to?: 'YYYY-MM-DD', place?: 字|null }（undefined＝絞らない・null＝「無し」の組）
 *   groups＝{ 4?: G, 3?: G, '4y'?: G }・G＝{ key（'4'|'3'|'4y'）, players, n, v（mode の単位の合計）, pt10, rankCounts, rankSum, top, last, rentai, tobi,
 *     scoreSum, scoreMax, scoreMin, extras: { chip, shugi, yaki, extra10, tables }, trend: [{ date, v, sum }], months, places, games, vs, rough }
 *   skipped＝取り消していない ok でない自分の半荘 { what: 'hanchan', room_id, room, side, date, label, no, why }＋
 *     数えなかった卓の枚 { what: 'extras', room_id, room, side, date, label, why: 'sum' | 'not_yet' | 'big' }（取り消しは出さない）
 *   afterLeave＝[{ room_id, n, rows: [{ date, label, no }], tables: [{ date, label }] }]＝n・rows は al.h のうち★この呼びで groups に足した半荘だけ★
 *   ★出た部屋（out）の他の人は仮の id のまま・頁を跨いで突き合わせない★・相性（vs）は in の部屋だけ。
 */
import { migrateState, viewIndex, tableView, tableRate, bustedSeats, yakiUsed, tobiUsed } from './room-state.mjs';
import { mulS, addS } from './safe-int.mjs';
import { comboOf, comboPlayers } from './players-label.mjs';

export const MODES = Object.freeze(['pt', 'extras', 'ten', 'rate']);
export const PLAYERS = Object.freeze(['all', 4, 3, '4y']); // yon3 v1.1 §6：4＝4人打ちだけ（4人3打ちは '4y'）
export const ROUGH_N = 10; // n<10＝「半荘数が少ないので目安」（設計図 §8）
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isStr = (v) => typeof v === 'string' && v.length > 0;
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const canon = (v) => JSON.stringify(v, (k, x) => (isObj(x) ? Object.fromEntries(Object.keys(x).sort().map((y) => [y, x[y]])) : x));
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const ARR = ['members', 'sessions', 'tables', 'hanchans', 'extras'];

function rowOk(r, side, v2) {
  if (!isObj(r) || !isStr(r.room_id) || (r.side !== 'in' && r.side !== 'out')) return false;
  if (side && side !== r.side) return false;
  if (v2) { if (r.side !== 'in' || r.me !== undefined) return false; } // v7.1 §2：v2＝入っている部屋だけ・自分の名は無い
  else if (!Array.isArray(r.me) || !r.me.length || !r.me.every(isStr)) return false;
  if (!isObj(r.st)) return false;
  for (const k of ARR) if (k !== 'members' && !Array.isArray(r.st[k])) return false;
  if (r.side === 'in' && !Array.isArray(r.st.members)) return false;
  if (r.side === 'out') {
    if (!isObj(r.al) || !Array.isArray(r.al.t) || !Array.isArray(r.al.h) || !r.al.t.every(isStr) || !r.al.h.every(isStr)) return false;
  }
  return true;
}

export function myComplete(pages) {
  if (!Array.isArray(pages) || !pages.length) return { ok: false, err: 'unloaded' };
  const sideOf = new Map();
  let at;
  const v2 = isObj(pages[0]) && isObj(pages[0].data) && pages[0].data.v === 2; // v7.1 §2：頁の v が混ざったら bad
  for (let i = 0; i < pages.length; i++) {
    const pg = pages[i];
    if (!isObj(pg) || !isObj(pg.data) || pg.data.ok !== true) return { ok: false, err: 'unloaded' };
    const d = pg.data;
    const last = i === pages.length - 1;
    if (d.more !== !last) return { ok: false, err: 'unloaded' };
    if (i === 0 ? pg.after != null : canon(pg.after) !== canon(pages[i - 1].data.next_after)) return { ok: false, err: 'unloaded' };
    if (i === 0) at = d.at; else if (canon(d.at) !== canon(at)) return { ok: false, err: 'unloaded' };
    if (!Array.isArray(d.rows)) return { ok: false, err: 'bad' };
    if ((d.v === 2) !== v2 || (d.v !== undefined && d.v !== 2)) return { ok: false, err: 'bad' };
    if (i === 0 && !v2 && !(isObj(d.unlinked) && Object.values(d.unlinked).every((n) => Number.isInteger(n) && n >= 0))) return { ok: false, err: 'bad' };
    for (const r of d.rows) {
      if (!rowOk(r, undefined, v2)) return { ok: false, err: 'bad' };
      const s = sideOf.get(r.room_id);
      if (s !== undefined && s !== r.side) return { ok: false, err: 'unloaded' };
      sideOf.set(r.room_id, r.side);
    }
  }
  return { ok: true, v: v2 ? 2 : 1 };
}

function filterOk(f) {
  if (f === undefined || f === 'all') return true;
  if (!isObj(f)) return false;
  for (const k of Object.keys(f)) if (!['league', 'leagues', 'inLeague', 'rate', 'from', 'to', 'place'].includes(k)) return false;
  if (f.league !== undefined && f.league !== null && !isStr(f.league)) return false;
  if (f.leagues !== undefined && !(Array.isArray(f.leagues) && f.leagues.length > 0 && f.leagues.every(isStr))) return false; // L2（12-04 司さん 同じ名前のまとめ）＝league_id の並び（1つ以上・字だけ）
  if (f.inLeague !== undefined && f.inLeague !== true) return false; // 5s：リーグ全体＝どれかのリーグの開催だけ（true だけ受ける）
  if (f.rate !== undefined && f.rate !== null && !Number.isInteger(f.rate)) return false;
  for (const k of ['from', 'to']) if (f[k] !== undefined && !(typeof f[k] === 'string' && DAY.test(f[k]))) return false;
  if (f.place !== undefined && f.place !== null && typeof f.place !== 'string') return false;
  return true;
}
function passes(f, s, rate) {
  if (f === undefined || f === 'all') return true;
  if (f.league !== undefined && (s.league_id ?? null) !== f.league) return false;
  if (f.leagues !== undefined && !f.leagues.includes(s.league_id)) return false; // L2：並びのどれかのリーグの開催だけ
  if (f.inLeague === true && !isStr(s.league_id)) return false;
  if (f.rate !== undefined && rate !== f.rate) return false;
  if (f.from !== undefined && !(typeof s.date === 'string' && s.date >= f.from)) return false;
  if (f.to !== undefined && !(typeof s.date === 'string' && s.date <= f.to)) return false;
  if (f.place !== undefined && (s.place ?? null) !== f.place) return false;
  return true;
}

function newGroup(key) {
  const players = comboPlayers(key);
  return {
    key, players, n: 0, rated: 0, v: 0, pt10: 0, rankCounts: Array(players).fill(0), rankSum: 0, top: 0, last: 0, rentai: 0, tobi: 0,
    scoreSum: 0, scoreMax: null, scoreMin: null, extras: { chip: 0, shugi: 0, yaki: 0, extra10: 0, tables: 0 },
    trend: [], months: {}, places: {}, games: [], vs: {}, rough: true,
    on: { shugi: false, chip: false, yaki: false, tobi: false }, // 5t §3：その組で打った卓に項目のルールが入っていたか（数の項目を出す出さない）
  };
}
/* 5t §3：卓のルールで項目の印を立てる（ルールの変更は新しい卓＝卓のルール＝その半荘のルール） */
const isIntV = (v) => Number.isInteger(v);
//   祝儀・チップは枚の合計が合う卓（extrasOk）だけ＝読めない卓の枚を「0」と見せない（taiketsu 12-04 止め2）。やきとり（半荘の印）・飛び（半荘の点）は半荘で数えるのでいつも
function markOn(g, rules, exOk) {
  if (!isObj(rules)) return;
  if (exOk && isIntV(rules.shugi_pt10)) g.on.shugi = true;
  if (exOk && isIntV(rules.chip_pt10)) g.on.chip = true;
  if (yakiUsed(rules)) g.on.yaki = true;
  if (tobiUsed(rules)) g.on.tobi = true;
}
const bump = (o, k, n, v, rank) => { const x = o[k] || (o[k] = { n: 0, v: 0, rankSum: 0 }); x.n += n; x.v = addS(x.v, v); x.rankSum += rank; };

// ★卓1つを「me の名の組」で数える★＝v1（myStats・自分につないだ名）と v2（myNameStats・名前ごと v7.1 §2）が同じ式を使う。
//   K＝{ groups, skipped, counted, noRate, last }（数える先）。同じ key の席が1半荘に2つ在れば★席ごとに両方★数える（v7.1 止め1・pt と枚が同じ席の組から出る）。
/* VSKEY §1：相手の行の名＝一番新しい日の字（同じ日は後に来た方）。lastDate＝その行の一番新しい s.date の字（null は ''）
 * NEWNAME（T1208）：同じ日は卓の created_at（倉庫の作った時刻・ISO の字）の新しい方。created_at が無い（古い写し・試験の台）は '' ＝今まで通り後に来た方。lastAt＝その卓の created_at */
const tAt = (t) => (t && typeof t.created_at === 'string' ? t.created_at : '');
const newer = (date, at, lastDate, lastAt) => date > lastDate || (date === lastDate && at >= (lastAt ?? ''));
function vsName(x, name, date, at = '') {
  if (newer(date, at, x.lastDate, x.lastAt)) { x.name = name; x.lastDate = date; x.lastAt = at; }
}
function countTable(K, me, ctx) {
  const { row, at, ix, s, t, v, key, n, mode, seqRef } = ctx;
  if (!v.people.some((p) => me.has(p.member_id))) return; // その名が座るか枚を持つ卓だけ
  const G = (k) => K.groups[k] || (K.groups[k] = newGroup(k));
  const where = { ...at, date: s.date ?? null, label: t.label ?? null };
  // mochi v4.7 §1-9【4.2】：対局前の得点（紙の pt と紙のレートの点）＝卓のレートとは別の項
  const myMo = v.windows.filter((w) => me.has(w.member_id) && w.mochiPt10 !== 0);
  const moPt10 = myMo.reduce((a, w) => a + w.mochiPt10, 0);
  if (mode === 'ten' && v.rate === null) {
    K.noRate++; // 半荘は今の通り数えない（レートなし）
    if (!myMo.length || v.mochiRate === null) return; // 紙のレートなし＝0 点
    if (v.bigNg) { K.skipped.push({ what: 'extras', ...where, why: 'big' }); return; } // §6-5：紙の入りより前に門
    if (!v.extrasOk) { K.skipped.push({ what: 'extras', ...where, why: 'sum' }); return; }
    const moYen = myMo.reduce((a, w) => addS(a, w.mochiYen), 0);
    if (moYen === 0) return;
    const g0 = G(key), mk0 = typeof s.date === 'string' ? s.date.slice(0, 7) : '';
    g0.v = addS(g0.v, moYen);
    bump(g0.months, mk0, 0, moYen, 0); bump(g0.places, s.place ?? '', 0, moYen, 0);
    g0.games.push({ ...at, session_id: s.session_id, league_id: isStr(s.league_id) ? s.league_id : null, date: s.date ?? null, place: s.place ?? null, table_id: t.table_id, label: t.label ?? null, hanchan_id: null, no: null, v: 0, ex: moYen, seq: seqRef.n++ });
    return;
  }
  if (mode === 'ten' && v.bigNg) { K.skipped.push({ what: 'extras', ...where, why: 'big' }); return; }
  const useEx = mode !== 'pt' && mode !== 'rate'; // RATEMONEY：'rate' は半荘の pt×レートだけ（12-04 合計は pt だけ・枚は数で）
  if (mode === 'rate' && v.rate === null) K.noRate++;
  if (useEx && !v.extrasOk) K.skipped.push({ what: 'extras', ...where, why: 'sum' });
  else if (mode === 'ten' && v.custWait) K.skipped.push({ what: 'extras', ...where, why: 'not_yet' });
  const conv = (pt10) => (mode === 'ten' ? mulS(pt10, v.rate / 10) : mode === 'rate' ? (v.rate === null ? 0 : mulS(pt10, v.rate / 10)) : pt10);
  const g = G(key);
  let lastGame = null;
  let liveNo = 0; // DUPVOID §2：明細の番号は卓の中の取り消していない回の順
  for (const r of v.rows) {
    if (r.voided) continue;
    const no = ++liveNo;
    const mine = Object.keys(r.by).filter((k) => me.has(k));
    if (!mine.length) continue;
    if (!r.ok) { K.skipped.push({ what: 'hanchan', ...where, no, why: r.why }); continue; }
    const cells = Object.values(r.by).sort((x, y) => x.seat - y.seat).map((x) => x.cell);
    const bust = bustedSeats(v.rules, cells);
    for (const m of mine) {
      const b = r.by[m];
      const busted = bust.includes(b.seat);
      const val = conv(b.pt10);
      g.n++; if (v.rate !== null) g.rated++; g.v = addS(g.v, val); g.pt10 += b.pt10; markOn(g, v.rules, v.extrasOk);
      g.rankCounts[b.rank]++; g.rankSum += b.rank + 1;
      if (b.rank === 0) g.top++;
      if (b.rank === n - 1) g.last++;
      if (b.rank <= 1) g.rentai++;
      if (busted) g.tobi++;
      if (b.yaki) g.extras.yaki++; // 5s：半荘のやきとり（yaki_r）も回に数える（古い倉庫の種 'yaki' の枚は下の窓で足す）
      g.scoreSum += b.cell;
      g.scoreMax = g.scoreMax === null ? b.cell : Math.max(g.scoreMax, b.cell);
      g.scoreMin = g.scoreMin === null ? b.cell : Math.min(g.scoreMin, b.cell);
      const game = { ...at, session_id: s.session_id, league_id: isStr(s.league_id) ? s.league_id : null, date: s.date ?? null, place: s.place ?? null, table_id: t.table_id, label: t.label ?? null,
        hanchan_id: r.hanchan_id, no, rank: b.rank, cell: b.cell, pt10: b.pt10, busted, v: val, ex: 0, seq: seqRef.n++ };
      g.games.push(game); lastGame = game;
      K.counted.push(game);
      if (K.last && ix.m.get(m) && (K.last.date === null || newer(String(s.date ?? ''), tAt(t), K.last.date, K.last.at))) K.last = { date: String(s.date ?? ''), at: tAt(t), name: ix.m.get(m).name };
      bump(g.months, typeof s.date === 'string' ? s.date.slice(0, 7) : '', 1, val, b.rank + 1);
      bump(g.places, s.place ?? '', 1, 0, b.rank + 1);
      g.places[s.place ?? ''].v = addS(g.places[s.place ?? ''].v, val);
      if (row.side === 'in') {
        for (const o of Object.keys(r.by)) {
          if (me.has(o)) continue; // 同じ名（同じ key の席）は相手に入れない
          const gm = ctx.vsMap ? ctx.vsMap(o) : null; // MEIBO-merge §3：相手も組の写しを通す（その卓で組を使う時だけ）＝同じ組は1行
          const k = gm ? gm.k : row.room_id + '\u0000' + o;
          // VSKEY §1：相手の鍵も自分の側と同じ personKey（組の行／key の行／鍵の無い古い名だけ部屋×member）。名の字は一番新しい日の字（同じ日は後に来た方）
          const nm = gm ? gm.name : ix.m.get(o)?.name ?? '?';
          const x = g.vs[k] || (g.vs[k] = gm ? { room_id: null, member_id: null, group_id: gm.group_id || null, key: gm.group_id ? null : gm.key, name: nm, lastDate: '', n: 0, rankSum: 0, myPt10: 0, theirPt10: 0, myV: 0 }
            : { room_id: row.room_id, member_id: o, group_id: null, key: null, name: nm, lastDate: '', n: 0, rankSum: 0, myPt10: 0, theirPt10: 0, myV: 0 });
          vsName(x, nm, String(s.date ?? ''), tAt(t));
          x.n++; x.rankSum += b.rank + 1; x.myPt10 += b.pt10; x.myV = addS(x.myV, val); x.theirPt10 += r.by[o].pt10;
        }
      }
    }
  }
  // 枚＝卓ごと（卓の最後に数えた半荘へ付ける）。extrasOk の卓だけ・外へ払う種（out10）は windows の pt10 に入らない
  if (v.extrasOk) {
    const ws = v.windows.filter((w) => me.has(w.member_id));
    const ex10 = ws.reduce((a, w) => a + (w.pt10 - w.hanPt10), 0);
    if (ws.length) {
      markOn(g, v.rules, true);
      g.extras.chip += ws.reduce((a, w) => a + w.chip, 0); g.extras.shugi += ws.reduce((a, w) => a + w.shugi, 0);
      g.extras.yaki += ws.reduce((a, w) => a + w.yaki, 0); g.extras.extra10 += ex10; g.extras.tables++;
    }
    // mochi §1-9：ten＝紙のレートの点（mochiYen・卓のレートで換えない）／extras＝紙の pt（mochiPt10）
    const moEx = mode === 'ten' ? myMo.reduce((a, w) => addS(a, w.mochiYen), 0) : moPt10;
    if (useEx && (ex10 !== 0 || moEx !== 0)) {
      const exv = addS(conv(ex10), moEx);
      g.v = addS(g.v, exv);
      const mk = typeof s.date === 'string' ? s.date.slice(0, 7) : '';
      bump(g.months, mk, 0, exv, 0); bump(g.places, s.place ?? '', 0, exv, 0);
      if (lastGame) lastGame.ex = exv;
      else g.games.push({ ...at, session_id: s.session_id, league_id: isStr(s.league_id) ? s.league_id : null, date: s.date ?? null, place: s.place ?? null, table_id: t.table_id, label: t.label ?? null, hanchan_id: null, no: null, v: 0, ex: exv, seq: seqRef.n++ });
    }
  }
}

/* HISTCHAIN（12-12 司さん「同じなら分けるなや」）：卓 → 鎖（next_table_id）の頭。取り消し・絞りの前の★全部の卓★から作る（途中が落ちても鎖は1つ）。
 *   頭の決め方は部屋の画面の鎖（room-state tableChain の頭）と同じ＝前が2つある卓は★後に並ぶ方★を前にする（戦績と部屋で組み方を違えない）。
 *   輪になった壊れた鎖（倉庫の形では起きない）は、輪の卓の全部を1つにして st.tables で一番先に並ぶ卓を頭にする（上へ辿って戻った時＝辿った卓が輪の全部） */
function chainHeads(tables) {
  const prev = new Map(), ord = new Map(), out = new Map();
  tables.forEach((t, i) => { if (!isObj(t)) return; if (!ord.has(t.table_id)) ord.set(t.table_id, i); if (t.next_table_id != null) prev.set(t.next_table_id, t.table_id); });
  for (const t of tables) {
    if (!isObj(t) || !isStr(t.table_id)) continue;
    let h = t.table_id, ring = false; const up = [h], seen = new Set(up);
    while (prev.has(h)) { const p = prev.get(h); if (seen.has(p)) { ring = true; break; } seen.add(p); up.push(p); h = p; }
    if (ring) h = up.reduce((a, b) => (ord.get(b) < ord.get(a) ? b : a));
    out.set(t.table_id, h);
  }
  return out;
}
// 頁をなめて、卓ごとに each({ st, ix, row, at, s, t, v, key, n, hd }) を呼ぶ（取り消し・人数・絞りはここで落とす）・at.chain_id＝hd＝鎖の頭（HISTCHAIN）
function walk(pages, filter, players, each) {
  for (const pg of pages) {
    for (const row of pg.data.rows) {
      const st0 = row.side === 'out' ? { ...row.st, members: [] } : row.st; // out＝名簿は返らない＝members=[] で viewIndex を通す
      const mig = migrateState(st0);
      if (mig.gate.mode === 'newer') return 'newer';
      if (mig.gate.mode !== 'ok') return 'bad';
      const st = mig.st, ix = viewIndex(st);
      const at = { room_id: row.room_id, room: row.name ?? null, side: row.side };
      const chainHead = chainHeads(st.tables);
      for (const s of st.sessions) {
        if (s.voided) continue;
        for (const t of st.tables) {
          if (t.session_id !== s.session_id || t.voided) continue;
          const v = tableView(st, t.table_id, ix);
          if (!v || !isObj(v.rules)) continue;
          const key = comboOf(v.rules);
          if (key === null) continue;
          if (players !== 'all' && key !== String(players)) continue;
          if (!passes(filter, s, v.rate)) continue;
          const hd = chainHead.get(t.table_id) ?? t.table_id;
          each({ st, ix, row, at: { ...at, chain_id: hd }, s, t, v, key, n: comboPlayers(key), hd });
        }
      }
      if (each.rowEnd) each.rowEnd(row, ix, chainHead);
    }
  }
  return null;
}

function finish(groups) {
  for (const g of Object.values(groups)) {
    g.rough = g.n < ROUGH_N;
    g.games.sort((a, b) => (String(a.date) < String(b.date) ? -1 : String(a.date) > String(b.date) ? 1 : a.seq - b.seq));
    let sum = 0;
    g.trend = g.games.map((x) => { sum = addS(sum, addS(x.v, x.ex)); return { date: x.date, v: addS(x.v, x.ex), sum }; });
    g.exOnly = g.games.filter((x) => x.hanchan_id === null); // 総当たり2 4h：半荘の無い卓の枚（チップ・祝儀・紙の得点）＝履歴にも出す（g.v・trend には入っている）
    g.games = g.games.filter((x) => x.hanchan_id !== null);
    g.vs = Object.values(g.vs);
  }
  return groups;
}
/* 5t §1：全体＝名の組（4人・3人・4人3打ち）を足した1つの G（finish の後の形）。順位は混ぜたまま（3人の3位も 3）・分布は位置ごと・ラスは各組のラスの和・on は OR */
export function mergeGroups(groups) {
  const gs = Object.values(groups || {}).filter(Boolean);
  if (gs.length === 1) return gs[0];
  const P = gs.reduce((a, g) => Math.max(a, g.players), 0) || 4;
  const mg = { key: 'all', players: P, n: 0, rated: 0, v: 0, pt10: 0, rankCounts: Array(P).fill(0), rankSum: 0, top: 0, last: 0, rentai: 0, tobi: 0,
    scoreSum: 0, scoreMax: null, scoreMin: null, extras: { chip: 0, shugi: 0, yaki: 0, extra10: 0, tables: 0 },
    trend: [], months: {}, places: {}, games: [], exOnly: [], vs: [], rough: true, on: { shugi: false, chip: false, yaki: false, tobi: false } };
  const sumKey = (dst, src) => { for (const [k, x] of Object.entries(src)) { const d = dst[k] || (dst[k] = { n: 0, v: 0, rankSum: 0 }); d.n += x.n; d.v = addS(d.v, x.v); d.rankSum += x.rankSum; } };
  const vs = new Map();
  for (const g of gs) {
    mg.n += g.n; mg.rated += g.rated || 0; mg.v = addS(mg.v, g.v); mg.pt10 += g.pt10; mg.rankSum += g.rankSum; mg.top += g.top; mg.last += g.last; mg.rentai += g.rentai; mg.tobi += g.tobi;
    g.rankCounts.forEach((c, i) => { mg.rankCounts[i] += c; });
    mg.scoreSum += g.scoreSum;
    if (g.scoreMax !== null) mg.scoreMax = mg.scoreMax === null ? g.scoreMax : Math.max(mg.scoreMax, g.scoreMax);
    if (g.scoreMin !== null) mg.scoreMin = mg.scoreMin === null ? g.scoreMin : Math.min(mg.scoreMin, g.scoreMin);
    for (const k of Object.keys(mg.extras)) mg.extras[k] += g.extras[k] || 0;
    for (const k of Object.keys(mg.on)) if (g.on && g.on[k]) mg.on[k] = true;
    sumKey(mg.months, g.months); sumKey(mg.places, g.places);
    mg.games.push(...g.games); mg.exOnly.push(...(g.exOnly || []));
    for (const x of g.vs) { // VSKEY §1：鍵＝組 'g|'・人の鍵 'k|'・それ以外 部屋|member（アカウントの相手が null|null に潰れない）
      const k = x.group_id ? 'g|' + x.group_id : x.key ? 'k|' + x.key : x.room_id + '|' + x.member_id; const y = vs.get(k);
      if (y) { y.n += x.n; y.rankSum += x.rankSum; y.myPt10 += x.myPt10; y.myV = addS(y.myV ?? 0, x.myV ?? 0); y.theirPt10 += x.theirPt10; vsName(y, x.name, x.lastDate ?? '', x.lastAt ?? ''); } else vs.set(k, { ...x });
    }
  }
  const byDate = (a, b) => (String(a.date) < String(b.date) ? -1 : String(a.date) > String(b.date) ? 1 : a.seq - b.seq);
  mg.games.sort(byDate); mg.exOnly.sort(byDate);
  let sum = 0;
  mg.trend = [...mg.games, ...mg.exOnly].sort(byDate).map((x) => { sum = addS(sum, addS(x.v, x.ex)); return { date: x.date, v: addS(x.v, x.ex), sum }; });
  mg.vs = [...vs.values()];
  mg.rough = mg.n < ROUGH_N;
  return mg;
}
// 総当たり2 4h：履歴の卓ごとの行。v＝その卓の計（半荘の pt＋枚）・ex＝枚（チップ・祝儀・紙の得点）・n＝半荘の数（枚だけの卓は 0）・games＝半荘だけ
//   行の和＝g.v（半荘の行は x.v だけ・枚は1行にまとめる）。並び＝日付の新しい順（同じ日は出てきた順）
export function histTables(gs, key) {
  const by = new Map();
  const add = (x, hanchan) => {
    const k = key + '|' + x.room_id + '|' + x.session_id + '|' + (x.chain_id ?? x.table_id); // HISTCHAIN：鎖は1行（行の table_id＝鎖で最初に数えた卓＝取り消していない卓） // 字の鍵（属性に NUL を入れると HTML が U+FFFD に替える）
    const r = by.get(k) || { k, date: x.date, room: x.room, label: x.label, room_id: x.room_id, session_id: x.session_id, table_id: x.table_id, league_id: x.league_id ?? null, n: 0, v: 0, ex: 0, games: [] }; // HISTVIEW §3：行から卓を見るだけで開く
    if (hanchan) { r.n++; r.games.push(x); }
    r.v = addS(r.v, addS(x.v, x.ex)); r.ex = addS(r.ex, x.ex);
    by.set(k, r);
  };
  for (const g of gs) { for (const x of g.games) add(x, true); for (const x of g.exOnly || []) add(x, false); }
  return [...by.values()].sort((a, b) => (String(a.date) < String(b.date) ? 1 : String(a.date) > String(b.date) ? -1 : 0));
}
function optsErr(c, mode, players, filter) {
  if (!c.ok) return c;
  if (!MODES.includes(mode)) return { ok: false, err: 'mode' };
  if (!PLAYERS.includes(players)) return { ok: false, err: 'players' };
  if (!filterOk(filter)) return { ok: false, err: 'filter' };
  return null;
}

export function myStats(pages, opts = {}) {
  const { filter, mode, players = 'all' } = opts;
  const c = myComplete(pages);
  const e = optsErr(c, mode, players, filter);
  if (e) return e;
  if (c.v === 2) return { ok: false, err: 'bad' }; // v2 は myNameStats（自分の名は無い）
  const K = { groups: {}, skipped: [], counted: [], noRate: 0, last: null };
  const afterBy = new Map(), outRooms = new Set(), seqRef = { n: 0 };
  let rowStart = 0;
  const each = (x) => { countTable(K, new Set(x.row.me), { ...x, mode, seqRef }); };
  each.rowEnd = (row, ix, chainHead) => {
    const counted = K.counted.slice(rowStart); rowStart = K.counted.length;
    if (row.side !== 'out') return;
    outRooms.add(row.room_id);
    const alH = new Set(row.al.h);
    const a = afterBy.get(row.room_id) || { room_id: row.room_id, n: 0, rows: [], tables: [] };
    for (const gm of counted) if (alH.has(gm.hanchan_id)) { a.n++; a.rows.push({ date: gm.date, label: gm.label, no: gm.no }); }
    const seenT = new Set(); // HISTCHAIN：鎖は1つ
    for (const id of row.al.t) {
      const t = ix.t.get(id);
      if (!t) continue;
      const hd = chainHead.get(id) ?? id;
      if (seenT.has(hd)) continue;
      seenT.add(hd);
      a.tables.push({ date: ix.s.get(t.session_id)?.date ?? null, label: t.label ?? null });
    }
    afterBy.set(row.room_id, a);
  };
  const w = walk(pages, filter, players, each);
  if (w) return { ok: false, err: w };
  return {
    ok: true, groups: finish(K.groups), skipped: K.skipped, unlinked: { ...pages[0].data.unlinked }, noRate: K.noRate, outRooms: outRooms.size,
    afterLeave: [...afterBy.values()].filter((a) => a.n > 0 || a.tables.length > 0),
  };
}

/* ★MEIBO-merge §3（memory/mahjong_tataki_2026-11-20/meibo_merge_sadame_v1.md v2.2）★ 組＝mj_my_names の groups＝[{ group_id, shown_name, keys: [name_key…] }]
 *   groupIndex(groups) → Map(name_key → 組)・undefined/null＝組なし（空の Map）・形が違う／同じ key が2つの組／同じ group_id が2つ＝null */
export const GROUP_KEY = 'g '; // 組の行の鍵の頭（name_key は空白を持たない＝name-key の SPACES を消す＝ぶつからない）
/* ★ID-TSUNAGU §5（id_tsunagu_sadame v4.1）★ 人の鍵＝自分につながる名（members の me:true）は ME_KEY・他のアカウント（u＝見る人ごとの印）は ACC_KEY＋u・つながっていない名（ゲスト）は name_key。
 *   倉庫の mahjong_private.mj_person_key と同じ字（まとめの keys もこの字で持つ）。 */
export const ME_KEY = 'm ';
export const ACC_KEY = 'a ';
export function personKey(m) {
  if (!m) return null;
  if (m.me === true) return ME_KEY;
  if (typeof m.u === 'string' && /^[0-9a-f]{16}$/.test(m.u)) return ACC_KEY + m.u;
  return isStr(m.name_key) ? m.name_key : null;
}
export function groupIndex(groups) {
  const ix = new Map();
  if (groups === undefined || groups === null) return ix;
  if (!Array.isArray(groups)) return null;
  const ids = new Set();
  for (const g of groups) {
    if (!isObj(g) || !isStr(g.group_id) || !isStr(g.shown_name) || !Array.isArray(g.keys) || !g.keys.length || !g.keys.every(isStr)) return null;
    if (ids.has(g.group_id)) return null;
    ids.add(g.group_id);
    for (const k of g.keys) { if (ix.has(k)) return null; ix.set(k, g); }
  }
  return ix;
}
/* ★DUPSELF（memory/mahjong_tataki_2026-11-20/dupself_sadame.md v1・司さん 12-05「同じ主の部屋の同じ名前＝同じ人」）★
 *   倉庫は v2 の行に own（部屋の主の人の鍵＝mj_person_key(owner, 見る人)）を返す。同じ own の部屋で name_key k がアカウント A（'m '／'a '+u）に
 *   ちょうど1つだけつながっていれば、つながっていない k（ゲスト）を A へ寄せて数える（倉庫につなぎは作らない）。2つ以上・own 無し／形違い＝寄せない。
 *   行の nf（その部屋で外されたアカウント）へは寄せない。own の形が違う行は F にも入れない。
 *   F は絞らない全部の頁から作る（絞りで寄せ方が変わらない）。数えの単位は卓：A が既に座る卓・同じ A へ寄る別の k が座る卓では寄せない。 */
const OWN_RE = /^(m |a [0-9a-f]{16})$/;
// nf＝その部屋で本人か管が［違う］で外したアカウントの鍵（room_link_done unlink）＝そこのゲストはその人へ寄せない（12-05「本人が選んだ時だけ」）。形が違う＝その行は寄せない
const nfOf = (row) => (row.nf === undefined ? new Set() : Array.isArray(row.nf) && row.nf.every((k) => typeof k === 'string' && OWN_RE.test(k)) ? new Set(row.nf) : null);
const ownOf = (row) => (typeof row.own === 'string' && OWN_RE.test(row.own) && nfOf(row) ? row.own : null);
const isGuest = (m) => !!m && m.me !== true && !(typeof m.u === 'string' && /^[0-9a-f]{16}$/.test(m.u)) && isStr(m.name_key);
function foldMap(pages) {
  const F = new Map();
  for (const pg of pages) for (const row of pg.data.rows) {
    const o = ownOf(row);
    if (!o || !Array.isArray(row.st.members)) continue;
    for (const m of row.st.members) {
      if (!isObj(m) || isGuest(m) || !isStr(m.name_key)) continue;
      const pk = personKey(m);
      if (!pk) continue;
      const fk = o + '\u0000' + m.name_key;
      (F.get(fk) || F.set(fk, new Set()).get(fk)).add(pk);
    }
  }
  return F;
}
/* 卓1つの人の鍵：{ keys（v.people の寄せた後の鍵）, key(m)（その部屋の member の寄せた後の鍵）, orig（寄せた鍵 A → 元の k） } */
function tableKeys(x, F) {
  const raw = new Set(), want = new Map(), o = F ? ownOf(x.row) : null, nf = o ? nfOf(x.row) : null;
  // S2（本番前 taiketsu 12-08）：その部屋で既に名につながっているアカウント（別の名でも）へは、その部屋のゲストを寄せない（1人は1部屋に1つの名・［違う］の後に別の名へつなぎ直すと nf が消える形も塞ぐ）
  const linked = new Set(o && Array.isArray(x.row.st.members) ? x.row.st.members.filter((m) => isObj(m) && !isGuest(m)).map(personKey).filter(Boolean) : []);
  for (const p of x.v.people) {
    const m = x.ix.m.get(p.member_id); const k = personKey(m);
    if (!k) continue;
    raw.add(k);
    if (o && isGuest(m)) { const t = F.get(o + '\u0000' + k); if (t && t.size === 1 && !nf.has([...t][0]) && !linked.has([...t][0])) want.set(k, [...t][0]); }
  }
  const byA = new Map();
  for (const a of want.values()) byA.set(a, (byA.get(a) || 0) + 1);
  const fold = new Map(), orig = new Map();
  for (const [k, a] of want) if (!raw.has(a) && byA.get(a) === 1) { fold.set(k, a); orig.set(a, k); }
  const key = (m) => { const k = personKey(m); return k && isGuest(m) && fold.has(k) ? fold.get(k) : k; };
  const keys = new Set([...raw].map((k) => fold.get(k) || k));
  return { keys, key, orig };
}
/* DUPSELF ①（12-08 司さん「これから違う名前でも新規でもならんようにしとけよ」）：アカウントの鍵 A に組が無い時、A が同じ主の部屋でただ1人つながる名（F[(own,nk)]={A}）の
 *   name_key が組に入っていれば、その組を A の組にする（組が2つ以上に割れる時は使わない）＝まとめた後にその名がつながっても行が増えない */
function aliasGroups(gi, F) {
  const by = new Map();
  if (!F) return new Map();
  for (const [fk, t] of F) {
    if (t.size !== 1) continue;
    const g = gi.get(fk.slice(fk.indexOf('\u0000') + 1));
    if (!g) continue;
    const a = [...t][0];
    (by.get(a) || by.set(a, new Set()).get(a)).add(g);
  }
  const gA = new Map(); // S1（本番前 taiketsu 12-08）：1つの組へ寄る A が2人以上（別の主の部屋の同じ字の別人）＝その組は誰にも使わない
  for (const [a, gs] of by) for (const g of gs) (gA.get(g) || gA.set(g, new Set()).get(g)).add(a);
  const out = new Map();
  for (const [a, gs] of by) { const g = [...gs][0]; if (gs.size === 1 && gA.get(g).size === 1) out.set(a, g); }
  return out;
}
/* その卓で使う組（同じ組の★異なる key が2つ以上★座る卓ではその組だけ使わない＝null）・DUPSELF：鍵 → アカウントの名の組（ag）→ 寄せた元の k の順で組を引く */
function tableUse(keys, gi, orig = new Map(), ag = new Map()) {
  const gOf = (k) => gi.get(k) || ag.get(k) || (orig.has(k) ? gi.get(orig.get(k)) : undefined);
  const cnt = new Map();
  for (const k of keys) { const g = gOf(k); if (g) cnt.set(g, (cnt.get(g) || 0) + 1); }
  return (k) => { const g = gOf(k); return g && cnt.get(g) === 1 ? g : null; };
}

/* ★名前ごと（v7.1 §2）★ myNameStats(pages, { filter, mode, players, groups }) →
 *   { ok: true, names: [{ key, name, n, groups, skipped, noRate, group_id, keys }] } ／ { ok: false, err }（err は myStats と同じ・v1 の頁は bad・組の形が違う＝groups）
 *   頁を1回だけなめ、卓ごとに座る名の name_key で振り分ける（名前の数だけなめ直さない）。部屋をまたいで同じ key は同じ名。
 *   name＝その key で一番新しい日の半荘に座った名の字。n＝groups の n の和。n=0 の名は出さない。並び＝n の多い順・同じなら字の順。
 *   MEIBO-merge §3：groups を渡すと key を組へ写す（行の key＝GROUP_KEY＋group_id・name＝shown_name・keys＝組の keys）。
 *     数えの単位は卓：同じ組の異なる key が2つ以上の卓は、その組だけ使わず元の key の行に数える（他の組はそのまま）。相手（vs）も同じ写し。
 *     同じ key の2人は今まで通り両方数える（組も使う）。組の無い行は group_id null・keys [key]。 */
export function myNameStats(pages, opts = {}) {
  const { filter, mode, players = 'all', groups, onGame } = opts; // onGame＝HOMEHIST-B：数えた半荘を1つずつ渡す（数は変えない）
  const c = myComplete(pages);
  const e = optsErr(c, mode, players, filter);
  if (e) return e;
  if (c.v !== 2) return { ok: false, err: 'bad' };
  const gi = groupIndex(groups);
  if (!gi) return { ok: false, err: 'groups' };
  const byKey = new Map(), seqRef = { n: 0 }, F = foldMap(pages), ag = aliasGroups(gi, F);
  const meName = isStr(pages[0].data.me_name) ? pages[0].data.me_name : null; // §5：自分の行の名＝display_name（VSKEY：相手の 'm ' の行も）
  const each = (x) => {
    const { keys, key, orig } = tableKeys(x, F);
    const use = tableUse(keys, gi, orig, ag);
    const vsMap = (o) => { // MEIBO-merge §3：相手も組の写し・ID-TSUNAGU §5：他のアカウントは部屋をまたいで1行（ACC_KEY＋u）・DUPSELF：相手も寄せる
      const m = x.ix.m.get(o); const pk = key(m); const g = pk ? use(pk) : null;
      if (g) return { k: GROUP_KEY + g.group_id, group_id: g.group_id, name: g.shown_name };
      if (!pk) return null; // VSKEY §1：鍵の無い古い名だけ今まで通り部屋×member
      return { k: pk, group_id: null, key: pk, name: (pk === ME_KEY && meName) || m.name };
    };
    for (const k of keys) {
      const me = new Set();
      for (const m of x.st.members) if (key(m) === k) me.add(m.member_id); // その部屋の同じ鍵の名を全部（inactive も・DUPSELF：寄せた後の鍵）
      const g = use(k);
      const bk = g ? GROUP_KEY + g.group_id : k;
      let K = byKey.get(bk);
      if (!K) { K = { groups: {}, skipped: [], counted: [], noRate: 0, last: { date: null, name: null }, grp: g, key: k }; byKey.set(bk, K); }
      const from = K.counted.length;
      countTable(K, me, { ...x, mode, seqRef, vsMap });
      if (onGame) for (const game of K.counted.slice(from)) onGame({ bk, grp: g, k, game, rate: x.v.rate, chain: x.hd });
    }
  };
  const w = walk(pages, filter, players, each);
  if (w) return { ok: false, err: w };
  const names = [];
  for (const [key, K] of byKey) {
    const gs = finish(K.groups);
    const n = Object.values(gs).reduce((a, g) => a + g.n, 0);
    if (n === 0) continue;
    names.push({ key, name: K.grp ? K.grp.shown_name : (key === ME_KEY && meName) || (K.last.name ?? key), n, groups: gs, skipped: K.skipped, noRate: K.noRate,
      group_id: K.grp ? K.grp.group_id : null, keys: K.grp ? [...K.grp.keys] : [K.key] });
  }
  names.sort((a, b) => b.n - a.n || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  return { ok: true, names };
}

/* HOMEHIST-B（homehist_b_sadame v4 §2）★ホームの［対局履歴］★ myRireki(pages, { groups }) → { ok: true, rows, months } ／ { ok: false, err }（err は myNameStats と同じ）
 *   自分の行＝自分の席（ME_KEY）を1回でも数えた行（組の行か 'm ' の行）。印は★絞りなし・全期間★で付ける＝自分の席が無い月も、同じ組のゲスト名の半荘が消えない。
 *   他のアカウントの席（'a '＋u）は、その鍵が組の keys に在る時だけ入れる（名のつながりで寄っただけの席は入れない）。
 *   同じ半荘が2つの行に在る時は1つ＝自分の席（ME_KEY）の在る行の額。1つの行の中の同じ鍵の2席は戦績と同じく2件のまま。
 *   rows＝開催の中の鎖で1行 { date, room, label, room_id, session_id, table_id, league_id, n, unit, v, games }・日付の新しい順。
 *     unit：全部の半荘がレート付き＝'rate'（点）／1つでも無しが在れば 'pt'。v＝半荘だけの和（枚は入れない・数えられない時は null）。months＝行の在る月（新しい順） */
/* RIREKI-OWN（12-27 司さん「今までの記録があるのにこの状態はおかしくないか」）：自分が作った部屋（own＝'m '）で自分の席がまだどこにも繋がっていない時、自分の名（me_name）と同じ字のゲストの席＝自分の対局として★見せるだけ★。
 *   繋ぎは作らない（12-05「同じ名前で自動でつなぐな」）。他の人の部屋の同じ名は入れない。その部屋で外した人（nf）・自分の席が別に在る部屋も入れない。返し＝Set「room_id|name_key」 */
function ownSeats(pages) {
  const out = new Set(), nm = pages[0].data.me_name;
  if (!isStr(nm)) return out;
  for (const pg of pages) for (const row of pg.data.rows) {
    if (ownOf(row) !== ME_KEY || nfOf(row).has(ME_KEY)) continue;
    const ms = row.st.members;
    if (ms.some((m) => m.me === true)) continue;
    for (const m of ms) if (isGuest(m) && m.name === nm) out.add(row.room_id + '|' + m.name_key);
  }
  return out;
}
export function myRireki(pages, { groups } = {}) {
  const by = new Map();
  const r = myNameStats(pages, { mode: 'rate', players: 'all', groups, onGame: (o) => { (by.get(o.bk) || by.set(o.bk, []).get(o.bk)).push(o); } });
  if (!r.ok) return r;
  const pick = new Map(); // 部屋＋半荘 → その半荘を数えた物（1つの行の分だけ）
  const mineSeat = ownSeats(pages);
  for (const all of by.values()) {
    const list = all.some((o) => o.k === ME_KEY) ? all : all.filter((o) => mineSeat.has(o.game.room_id + '|' + o.k)); // 自分の席が無い行＝自分の部屋の自分の名の席だけ
    if (!list.length) continue;
    const own = new Map();
    for (const o of list) {
      if (o.k.startsWith(ACC_KEY) && !(o.grp && o.grp.keys.includes(o.k))) continue;
      const id = o.game.room_id + '|' + o.game.hanchan_id;
      (own.get(id) || own.set(id, []).get(id)).push(o);
    }
    for (const [id, os] of own) {
      const cur = pick.get(id);
      if (!cur || (!cur.some((o) => o.k === ME_KEY) && os.some((o) => o.k === ME_KEY))) pick.set(id, os);
    }
  }
  const rows = new Map();
  for (const o of [...pick.values()].flat().sort((a, b) => a.game.seq - b.game.seq)) {
    const x = o.game, k = x.room_id + '|' + x.session_id + '|' + o.chain;
    const w = rows.get(k) || { date: x.date, room: x.room, label: x.label, room_id: x.room_id, session_id: x.session_id, table_id: x.table_id, league_id: x.league_id ?? null, n: 0, unit: 'rate', v: 0, games: [] };
    w.n++; w.games.push(x);
    if (o.rate === null) w.unit = 'pt';
    rows.set(k, w);
  }
  const out = [...rows.values()];
  for (const w of out) w.v = w.games.reduce((a, x) => addS(a, w.unit === 'pt' ? x.pt10 : x.v), 0);
  out.sort((a, b) => (String(a.date) < String(b.date) ? 1 : String(a.date) > String(b.date) ? -1 : 0));
  const months = [...new Set(out.filter((w) => typeof w.date === 'string').map((w) => w.date.slice(0, 7)))].sort().reverse();
  return { ok: true, rows: out, months };
}

/* ★まとめる前の止め（MEIBO-merge §3）★ mergeBlocks(pages, parts) → { ok: true, blocks: [{ room_id, room, date, label, table_id }] } ／ { ok: false, err }
 *   parts＝まとめる行ごとの key の並び（[[k1], [k2, k3]]＝今の組はその keys を1つの行として渡す）。絞らない全部の頁（取り消しを除く全部の卓・人数も全部）を見て、
 *   ★2つ以上の行の key が座る卓★を出す（同じ行の中の key どうし＝もう在る組の卓は今の数え方のまま＝止めない）。並び＝日付の古い順・同じ日は頁の順。 */
export function mergeBlocks(pages, parts) {
  const c = myComplete(pages);
  if (!c.ok) return c;
  if (c.v !== 2) return { ok: false, err: 'bad' };
  if (!Array.isArray(parts) || parts.length < 2 || !parts.every((p) => Array.isArray(p) && p.length > 0 && p.every(isStr))) return { ok: false, err: 'parts' };
  const partOf = new Map();
  for (let i = 0; i < parts.length; i++) for (const k of parts[i]) { if (partOf.has(k) && partOf.get(k) !== i) return { ok: false, err: 'parts' }; partOf.set(k, i); }
  const blocks = [], F = foldMap(pages), seenB = new Set();
  const w = walk(pages, undefined, 'all', (x) => {
    const hit = new Set();
    for (const k of tableKeys(x, F).keys) if (partOf.has(k)) hit.add(partOf.get(k));
    if (hit.size < 2) return; // 判じは卓ごと（taiketsu 任意 b）・出す行だけ鎖で1つ（HISTCHAIN）
    const bk = x.row.room_id + '|' + x.hd;
    if (seenB.has(bk)) return;
    seenB.add(bk);
    blocks.push({ room_id: x.row.room_id, room: x.row.name ?? null, date: x.s.date ?? null, label: x.t.label ?? null, table_id: x.t.table_id });
  });
  if (w) return { ok: false, err: w };
  blocks.sort((a, b) => (String(a.date) < String(b.date) ? -1 : String(a.date) > String(b.date) ? 1 : 0));
  return { ok: true, blocks };
}
