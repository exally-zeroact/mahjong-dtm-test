/* gamen-rules.mjs — ★ルール設定の画面★（絵 mahjong_home_v154 ③）
 * =============================================================================
 * mountRules(el, { rules, readOnly, lockPlayers, labels, onPlayers, sp }) → { read() }（sp＝鍵盤の下の空き・ボタンより下に置いた .kp-sp）
 *   labels＝{ sec, players }（リーグを作る頁＝「打ち方とレート」「主の打ち方」・絵 mahjong_league_v157 ①）・onPlayers(n)＝人数を替えた時（リーグの頁は主の組を覚えて、主になった組の「ほかの打ち方」の行を切る・LGMIX）
 *   lockPlayers＝人数は見せるだけ（リーグの日など）
 *   midGame＝対局の途中で変える時（A20 a20_sadame v4 §1-7）＝人数を押すと「人数で既定が違う鍵」（PLAYERS_KEYS）だけ替える・他の鍵は今の卓のまま
 *   部屋を作る時（打てる）と、対局の右上［ルール］から見る時（readOnly＝見るだけ）の両方で使う。
 *   並び＝人数とレート（人数 4人/3人・1pt＝[ ]点・なし/50/100/200/500）→ 点（持ち点／返し・ウマ・オカ・飛び賞＝行の右に値 ›）
 *        → チップ・祝儀（1枚＝[ ]pt＋入切）（A9＝詳しいルールの節は無い・箱下と0点ちょうどは飛び賞の下）
 *   A29（a29_yaki_sadame v1.1 §5・司さん 11-29）＝やきとりは「点」の節の 0点ちょうどの下：［あり］［なし］・あり＝pt の箱（1〜999）・
 *        払い方［それぞれ］［トップ］（v1.2＝トップは1人・同点は［上家］の順・割らない＝同点の行は無い）。チップ・祝儀からは外した
 *   対局にリーグ戦の入切は置かない（司さん 11-20「ごちゃごちゃになる」）。
 */
import { defaultRules, RULE_KEYS } from '../lib/rules.mjs';
import { btrim } from '../lib/name-key.mjs';
import { comboOf, comboPlayers, playersLabel } from '../lib/players-label.mjs';

/* A20 §1-7：人数で既定が違う鍵（players を除く）＝rules.mjs の def3≠def4 から作る（手で並べない） */
export const PLAYERS_KEYS = Object.freeze(RULE_KEYS.filter((k) => k.key !== 'players' && JSON.stringify(k.def3) !== JSON.stringify(k.def4)).map((k) => k.key));
/* 途中の人数替え：m＝その人数の覚え（object）／'bad'（読めない）／null（無し）→ 覚えか defaultRules(n) から PLAYERS_KEYS だけ写す。返しは新しい rules（r は変えない） */
export function swapPlayers(r, n, m) {
  const src = m && typeof m === 'object' ? m : defaultRules(n);
  const out = JSON.parse(JSON.stringify(r));
  out.players = n;
  for (const k of PLAYERS_KEYS) out[k] = JSON.parse(JSON.stringify(src[k]));
  return out;
}
import { keypadHtml, wireKeypad } from './kenban.mjs';
import { esc, ruleLabel } from './gamen-core.mjs';

const RATES = [null, 50, 100, 200, 500];
// 人数の釦の data の値＝4｜3｜"4y"（前からの data-players="4"・"3" を変えない）
const btnOf = (c) => (c === '3' ? 3 : c === '4' ? 4 : c);
// ルールの門（rulesOk）の err の字（部屋を作る所と対局の［ルール］の両方）
export const RULE_ERR = {
  rate: 'レートは10以上の10の倍数か「なし」です。', // A18：上限を外した（機械の線 ±20億だけ）
  start_pts: '持ち点は 1,000以上の100の倍数です。', // A18
  return_pts: '返しは持ち点以上・100の倍数です。',
  uma: 'ウマは人数分の整数で、上から大きい順・合計0にしてください。',
  tobi_pt: '飛び賞は 0〜999 の整数です。',
  chip_pt10: 'チップ1枚の pt は 0.1〜999.9 です（0.1 単位）。',
  shugi_pt10: '祝儀1枚の pt は 0.1〜999.9 です（0.1 単位）。',
  yon3: '3人打ちでは4人3打ちを選べません。', // yon3 v1.1 §4 止め3
  players: '人数は3人か4人です。', // 4o
};
// 4o（4o_sadame v5.1）：rulesOk の err（ルールの鍵）の字＝英字の鍵を出さない・次の手を言う
export function ruleKeyErr(k) {
  if (Object.prototype.hasOwnProperty.call(RULE_ERR, k)) return RULE_ERR[k];
  const lb = ruleLabel(k);
  return lb ? 'ルールの「' + lb + '」が入れられません。ルールを開いて「' + lb + '」を入れ直してください。' : 'ルールの中に入れられない値があります。ルールを開き直して入れ直してください。';
}
// A9（11-23 司さん・絵に赤線）＝［詳しいルール］の節を消す。箱下と0点ちょうどは飛び賞のすぐ下に並べる（この並びの順）。
// 端数と終局の供託は選びを隠す（新しいルールは lib の既定＝丸めない・トップ）。鍵は残す＝保存は下の out で今の値をそのまま写す（古い部屋のルールも読める）
const DETAIL = [
  { key: 'round', label: '端数', vals: [['gosha', '五捨六入'], ['shisha', '四捨五入'], ['kirisute', '切り捨て'], ['none', '丸めない']], hide: true },
  { key: 'hakoshita', label: '箱下', vals: [[true, 'あり'], [false, 'なし']] },
  // A13（11-23 司さん「ルールの上家取りを消す」）＝同じ点はいつも点を入れる画面の［上家］の印の順。選びは隠す。鍵は残す＝保存は下の out で今の値をそのまま写す
  { key: 'tie', label: '同じ点', vals: [['kamicha', '上家取り'], ['split', '分ける']], hide: true },
  { key: 'tobi_zero', label: '0点ちょうど', vals: [[true, '飛び'], [false, '飛びでない']] },
  // 飛び賞を払う先は隠す（B2 tobi_chip_v3.md＝飛び賞は卓で人ごとに ±・払う先を選ばない）。鍵は残す＝保存は下の out で今の値をそのまま写す
  { key: 'tobi_from', label: '飛び賞を払う先', vals: [['busted', '飛ばした人'], ['all', '全員']], hide: true },
  { key: 'kyotaku_end', label: '終局の供託', vals: [['top', 'トップ'], ['kieru', '消える']], hide: true },
];
// A29 §5：やきとりの払い方（split＝等分は 11-29 司さんが外した・トップ同点の割り方も 16時に外した＝v1.2）
const YAKI_TO = [['each', 'それぞれ'], ['top', 'トップ']];
const toInt = (s) => { const t = String(s).replace(/[,，\s]/g, '').replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).replace(/^[−ー－]/, '-'); return /^-?\d+$/.test(t) ? Number(t) : NaN; };
const toPt10 = (s) => { const t = String(s).trim().replace(/[０-９．]/g, (c) => (c === '．' ? '.' : String.fromCharCode(c.charCodeAt(0) - 0xFEE0))); if (!/^\d+(\.\d)?$/.test(t)) return NaN; return Math.round(Number(t) * 10); };
// 整数でない値（空・崩れ＝NaN）は表示に NaN を出さない：行の字は「—」・打つ箱は空（司さん 11-21「NaN」）
const okInt = (v) => Number.isInteger(v);
const n0 = (v) => (okInt(v) ? v.toLocaleString('ja-JP') : '—');
const sgn = (v) => (v < 0 ? '−' + -v : String(v)); // 画面の − は全角に揃える（読む側 toInt は − も読む）
const bv = (v) => (okInt(v) ? sgn(v) : '');
const pt1 = (pt10) => (pt10 / 10).toFixed(1);

export function umaText(uma) {
  if (uma.length === 4 && uma.every(okInt) && uma[0] === -uma[3] && uma[1] === -uma[2]) return uma[1] + ' − ' + uma[0];
  return uma.map((u) => (okInt(u) ? sgn(u) : '—')).join('／');
}

// memory＝A14g（tataki/a14g_sadame_v1_1.md）新しい対局だけ：{3,4}＝rules-memory.mjs の fromMemory の返し（覚えの形／null＝無し／'bad'＝崩れ）。
//   人数を押した時、覚えが在ればそれを全部出す・'bad' は既定（rate 100）＋onBad(n)・null（その人数の覚え無し）は既定＋rate 100（3q_sadame_v1.1＝その人数で開いた時と同じ・前の人数の覚え／打ちかけを持ち越さない）。リーグは渡さない（渡さない時は P-d＝人数で違う鍵だけ既定・他は今のまま）
//   途中の変え（midGame・A20 §1-7）も渡す＝その人数の覚えから PLAYERS_KEYS だけ写す（swapPlayers）。full()＝画面に出ない鍵も入れた今の rules の写し（aka・kita など＝read() に無い鍵を前の人数のまま送らない）
export function mountRules(el, { rules, readOnly, lockPlayers, labels, onPlayers, memory, onBad, midGame, sp, custEdit = false }) { // custEdit（CUSTOM-A2）：自由な項目を足す・直す・消せる＝部屋とリーグを★作る★画面だけが true を渡す（司さん 11-20「部屋を作る時だけ」・渡し忘れたら見るだけ）
  const LB = { sec: '人数とレート', players: '人数', ...(labels || {}) };
  const r = JSON.parse(JSON.stringify(rules || defaultRules(4)));
  const items = () => (Array.isArray(r.tane_custom) ? r.tane_custom : []);
  let itemBase = JSON.stringify(items()); // この組の初めの項目＝違えば「手を触れた」（人数の釦で持ち越す）
  const newId = () => { for (;;) { const s = [...crypto.getRandomValues(new Uint8Array(8))].map((b) => 'abcdefghijklmnopqrstuvwxyz012345'[b % 32]).join(''); if (!items().some((x) => x.id === s)) return s; } };
  const open = new Set(); // 開いている行（ps＝持ち点／返し・uma・tobi）

  function li(label, right, opts = {}) {
    const tag = opts.key && !readOnly ? 'button type="button" data-open="' + opts.key + '"' : 'div';
    const end = opts.key && !readOnly ? '</button>' : '</div>';
    return '<' + tag + ' class="li' + (opts.sub ? ' li-sub' : '') + '"><span>' + label + '</span><span class="li-v">' + (opts.key ? '<span data-sum="' + opts.key + '">' + right + '</span>' : right) + (opts.key && !readOnly ? '<span class="li-ya" aria-hidden="true">›</span>' : '') + '</span>' + end;
  }
  function mini(name, vals, cur) {
    if (readOnly) return esc((vals.find(([v]) => v === cur) || [, ''])[1]);
    return '<span class="mini">' + vals.map(([v, t]) => '<button type="button" data-' + name + '="' + esc(JSON.stringify(v)) + '" aria-pressed="' + (v === cur) + '">' + esc(t) + '</button>').join('') + '</span>';
  }
  function box(id, val, mode) {
    if (readOnly) return '<b>' + esc(val) + '</b>';
    return '<input class="box" id="' + id + '" readonly inputmode="none"' + (mode === 'decimal' ? ' data-kpdec' : '') + ' value="' + esc(val) + '" autocomplete="off">';
  }
  function sw(id, on) {
    if (readOnly) return '';
    return '<button type="button" class="tg" role="switch" id="' + id + '" aria-checked="' + on + '" aria-label="入切"></button>';
  }

  // 3l F1：開いた行の頭の字（持ち点／返し・ウマ・飛び賞）。鍵盤で打つたびに描き直す（前は他の釦を押すまで古い字が残った）
  function sumText(k) {
    if (k === 'ps') return n0(r.start_pts) + ' ／ ' + n0(r.return_pts);
    if (k === 'uma') return esc(umaText(r.uma));
    return !okInt(r.tobi_pt) ? '—' : r.tobi_pt ? r.tobi_pt + 'pt' : 'なし';
  }
  function render() {
    const n = r.players;
    let h = '<h3 class="sec">' + esc(LB.sec) + '</h3><div class="list">';
    h += li(esc(LB.players), lockPlayers ? esc(playersLabel(r)) : mini('players', [[4, '4人'], [3, '3人'], ['4y', '4人3打ち']], btnOf(comboOf(r))));
    h += li('レート', '1pt ＝ ' + (r.rate === null && readOnly ? '' : box('rRate', r.rate === null ? '' : String(r.rate))) + (r.rate === null && readOnly ? 'なし' : ' 点'));
    if (!readOnly) h += '<div class="li li-sub"><span class="mini">' + RATES.map((v) => '<button type="button" data-rate="' + (v === null ? '' : v) + '" aria-pressed="' + (r.rate === v) + '">' + (v === null ? 'なし' : v) + '</button>').join('') + '</span></div>';
    h += '</div><h3 class="sec">点</h3><div class="list">';
    h += li('持ち点／返し', sumText('ps'), { key: 'ps' });
    if (open.has('ps')) h += '<div class="li li-sub"><span>持ち点</span>' + box('rStart', bv(r.start_pts)) + '</div><div class="li li-sub"><span>返し</span>' + box('rReturn', bv(r.return_pts)) + '</div>';
    h += li('ウマ', sumText('uma'), { key: 'uma' });
    if (open.has('uma')) h += '<div class="li li-sub"><span class="uma-row">' + r.uma.map((u, i) => '<label><small>' + (i + 1) + '位</small><input class="box" data-uma="' + i + '" readonly inputmode="none" value="' + bv(u) + '" autocomplete="off"></label>').join('') + '</span></div>';
    h += li('オカ', 'トップ取り');
    h += li('飛び賞', sumText('tobi'), { key: 'tobi' });
    if (open.has('tobi')) h += '<div class="li li-sub"><span>飛び賞</span><span class="li-v">' + box('rTobi', bv(r.tobi_pt)) + ' pt</span></div>';
    for (const d of DETAIL) if (!d.hide) h += '<div class="li"><span>' + d.label + '</span><span class="li-v">' + mini('d-' + d.key, d.vals, r[d.key]) + '</span></div>';
    // A29 §5：やきとり（半荘ごとの印・式は lib yakiPt）。true で pt が 1〜999 でない部屋は「数えません」と見せる（黙って「あり」にしない）
    {
      const on = r.yakitori === true, p = r.yakitori_pt, okP = Number.isInteger(p) && p >= 1 && p <= 999;
      if (readOnly) {
        const to = YAKI_TO.find(([v]) => v === r.yakitori_to);
        h += li('やきとり', !on ? 'なし' : !okP ? 'あり・0 pt＝数えません' : '<b>' + p + '</b> pt・' + esc(to ? to[1] : '—'));
      } else {
        h += '<div class="li"><span>やきとり</span><span class="li-v">' + mini('yk', [[true, 'あり'], [false, 'なし']], on) + '</span></div>';
        if (on) {
          h += '<div class="li li-sub"><span>やきとり</span><span class="li-v">' + box('rYaki', okP ? String(p) : '', 'numeric') + ' pt</span></div>';
          h += '<div class="li li-sub"><span>払い方</span><span class="li-v">' + mini('yto', YAKI_TO, r.yakitori_to) + '</span></div>';
        }
      }
    }
    h += '</div><h3 class="sec">チップ・祝儀</h3><div class="list">';
    for (const [k, label, id] of [['chip_pt10', 'チップ', 'rChip'], ['shugi_pt10', '祝儀', 'rShugi']]) {
      const on = r[k] !== null;
      const v = on ? pt1(r[k]) : (k === 'chip_pt10' ? '2.0' : '1.0');
      if (readOnly) h += li(label, on ? '1枚 ＝ <b>' + v + '</b> pt' : 'なし');
      else h += '<div class="li"><span>' + label + '</span><span class="li-v">1枚 ＝ ' + box(id, v, 'decimal') + ' pt ' + sw(id + 'On', on) + '</span></div>';
    }
    // CUSTOM-A2：自由な項目（合計0の物だけ・外へ払う種は出さずそのまま写す）。名前の箱は普通の字の入力＝class box を付けない（付くと鍵盤が readonly にする）
    items().forEach((x, i) => {
      if (x.sum0 === false) return;
      const pt = Number.isInteger(x.pt10) ? pt1(x.pt10) : '';
      if (readOnly || !custEdit) { h += li(esc(x.name), '1枚 ＝ <b>' + pt + '</b> pt'); return; }
      h += '<div class="li r-tane"><input class="h-in r-tane-n" data-tn="' + i + '" value="' + esc(x.name) + '" placeholder="項目の名前" aria-label="項目の名前" autocomplete="off">' +
        '<span class="li-v">1枚 ＝ <input class="box" data-tp="' + i + '" data-kpdec readonly inputmode="none" autocomplete="off" value="' + pt + '" aria-label="' + esc(x.name) + ' 1枚の pt"> pt</span>' +
        '<button type="button" class="btn-s" data-tdel="' + i + '" aria-label="' + esc(x.name) + 'を消す">消す</button></div>';
    });
    if (!readOnly && custEdit && items().length < 5) h += '<button type="button" class="li r-tane-add" data-tadd="1">＋ 項目を足す</button>';
    h += '</div>';
    if (!readOnly) h += keypadHtml({ sp: !sp });
    el.innerHTML = h;
    if (!readOnly) wire();
  }

  function readBoxes() {
    const v = (id) => { const x = el.querySelector('#' + id); return x ? x.value : null; };
    if (v('rRate') !== null) { const s = v('rRate').trim(); r.rate = s === '' ? null : toInt(s); }
    if (v('rStart') !== null) r.start_pts = toInt(v('rStart'));
    if (v('rReturn') !== null) r.return_pts = toInt(v('rReturn'));
    if (v('rTobi') !== null) r.tobi_pt = toInt(v('rTobi'));
    for (const x of el.querySelectorAll('[data-uma]')) r.uma[Number(x.dataset.uma)] = toInt(x.value);
    for (const [k, id] of [['chip_pt10', 'rChip'], ['shugi_pt10', 'rShugi']]) {
      const on = el.querySelector('#' + id + 'On');
      if (on) r[k] = on.getAttribute('aria-checked') === 'true' ? toPt10(v(id)) : null;
    }
    for (const x of el.querySelectorAll('[data-tn]')) items()[Number(x.dataset.tn)].name = btrim(x.value);
    for (const x of el.querySelectorAll('[data-tp]')) { const q = toPt10(x.value); items()[Number(x.dataset.tp)].pt10 = Number.isNaN(q) ? null : q; } // 空・崩れ＝null（0.0 や NaN を出さない・作る時の門で止める）
    // やきとり（A29）：あり＝箱の字のまま（空・崩れは NaN＝作る時の門で止める）。なし＝箱は無い＝r の値（正しい数ならそれ・他は 0・NaN を残さない）
    if (r.yakitori === true && v('rYaki') !== null) r.yakitori_pt = toInt(v('rYaki'));
    else if (r.yakitori !== true && !(Number.isInteger(r.yakitori_pt) && r.yakitori_pt >= 1 && r.yakitori_pt <= 999)) r.yakitori_pt = 0;
  }
  // A8（a8_sadame_v1）＝箱は全部アプリの数字鍵盤。− を打てるのはウマだけ・チップ／祝儀は小数1桁（「.」）
  // P-c（11-28・11-26 司さん「勝手に点数の上限決めるな」）＝レート・持ち点・返しは10桁＝lib の機械の線 2,000,000,000 まで打てる（その外は作る時に RULE_ERR）
  const KP_MAX = { rRate: 10, rStart: 10, rReturn: 10, rTobi: 3, rChip: 3, rShugi: 3, rYaki: 3 };
  const kpSpec = (x) => (x.dataset.uma !== undefined ? { neg: true, dec: false, max: 3 } : { neg: false, dec: x.dataset.kpdec !== undefined, max: x.dataset.tp !== undefined ? 3 : KP_MAX[x.id] || 6 });
  function wire() {
    wireKeypad(el, { boxes: () => [...el.querySelectorAll('input.box')], spec: kpSpec, sp, onChange: () => { readBoxes(); for (const s of el.querySelectorAll('[data-sum]')) s.innerHTML = sumText(s.dataset.sum); } });
    el.onclick = (e) => {
      const b = e.target.closest('button'); if (!b || b.closest('.kp')) return; // 鍵盤の鍵は render しない（箱の focus と字を落とさない）
      readBoxes();
      let focusNew = false;
      if (b.dataset.tdel !== undefined) r.tane_custom = items().filter((_, i) => i !== Number(b.dataset.tdel));
      else if (b.dataset.tadd !== undefined) { if (items().length < 5) { r.tane_custom = [...items(), { id: newId(), name: '', pt10: 10, sum0: true }]; focusNew = true; } }
      else if (b.dataset.open) { open.has(b.dataset.open) ? open.delete(b.dataset.open) : open.add(b.dataset.open); }
      else if (b.dataset.players !== undefined) {
        // yon3 v1.1 §4 止め3：釦は組（'4'｜'3'｜'4y'）で判じ、組が替わる時に覚えを入れ替える・どの釦も yon3 を必ず書く（'4y' は true・他は鍵を消す）
        const v = JSON.parse(b.dataset.players), c = v === 3 ? '3' : v === 4 ? '4' : '4y', n = comboPlayers(c);
        if (c !== comboOf(r)) {
          const mine = JSON.stringify(items()), touched = custEdit && mine !== itemBase; // CUSTOM-A2 の6：手で足した・直した項目は人数を替えても消さない（触っていなければその組の覚え）
          const m = memory ? memory[c] : null;
          if (midGame) { const x = swapPlayers(r, n, m); for (const k of Object.keys(r)) delete r[k]; Object.assign(r, x); if (m === 'bad' && onBad) onBad(n); }
          else if (m && typeof m === 'object') { for (const k of Object.keys(r)) delete r[k]; Object.assign(r, JSON.parse(JSON.stringify(m))); }
          else if (m === 'bad') { for (const k of Object.keys(r)) delete r[k]; Object.assign(r, { ...defaultRules(n), rate: 100 }); if (onBad) onBad(n); }
          // 3q（3q_sadame_v1・A14 定め §0「前回が無ければ今の既定」）＝新しい対局（覚えを読んだ画面＝memory が在る）でその人数の覚えが無い＝その人数で開いた時と同じ既定＋レート100（gamen-taikyoku.mjs の始めの値と同じ式）。前の人数の覚え・打ちかけを持ち越さない
          else if (memory && typeof memory === 'object') { for (const k of Object.keys(r)) delete r[k]; Object.assign(r, { ...defaultRules(n), rate: 100 }); }
          // P-d：覚えが無い時は人数で既定が違う鍵（PLAYERS_KEYS＝aka・kita も）を新しい人数の既定へ＋飛び賞。他の鍵（画面に出ない物も）は今のまま
          else { const d = defaultRules(n); const x = swapPlayers(r, n, null); for (const k of Object.keys(r)) delete r[k]; Object.assign(r, x, { tobi_pt: d.tobi_pt }); }
          if (touched) r.tane_custom = JSON.parse(mine); else itemBase = JSON.stringify(items());
          if (c === '4y') r.yon3 = true; else delete r.yon3;
          if (onPlayers) onPlayers(n, c);
        }
      } else if (b.dataset.rate !== undefined) r.rate = b.dataset.rate === '' ? null : Number(b.dataset.rate);
      else if (b.dataset.yk !== undefined) {
        r.yakitori = JSON.parse(b.dataset.yk) === true;
        // あり にした時 pt が正しい数でなければ 5（前の入切の既定と同じ・空の箱を出さない）
        if (r.yakitori && !(Number.isInteger(r.yakitori_pt) && r.yakitori_pt >= 1 && r.yakitori_pt <= 999)) r.yakitori_pt = 5;
        if (!YAKI_TO.some(([x]) => x === r.yakitori_to)) r.yakitori_to = 'each';
      } else if (b.dataset.yto !== undefined) r.yakitori_to = JSON.parse(b.dataset.yto);
      else if (b.classList.contains('tg')) {
        const on = b.getAttribute('aria-checked') !== 'true';
        b.setAttribute('aria-checked', String(on));
        readBoxes();
      } else {
        for (const d of DETAIL) if (b.dataset['d-' + d.key] !== undefined || b.getAttribute('data-d-' + d.key) !== null) r[d.key] = JSON.parse(b.getAttribute('data-d-' + d.key));
      }
      render();
      if (focusNew) { const a = el.querySelectorAll('[data-tn]'); if (a.length) a[a.length - 1].focus(); }
    };
  }
  render();
  return {
    read() {
      readBoxes();
      // P-d（yc-v1-⑤）＝画面に出ない鍵（覚え・前のルールに在る aka・tenpai_ryo・tane_custom など）を黙って既定に戻さない＝持っている鍵は全部写し、画面の鍵で上書き
      const keep = {};
      for (const k of RULE_KEYS) if (Object.prototype.hasOwnProperty.call(r, k.key)) keep[k.key] = JSON.parse(JSON.stringify(r[k.key]));
      const out = { ...keep, players: r.players, rate: r.rate, start_pts: r.start_pts, return_pts: r.return_pts, uma: r.uma.slice(), tobi_pt: r.tobi_pt, chip_pt10: r.chip_pt10, shugi_pt10: r.shugi_pt10,
        yakitori: r.yakitori === true, yakitori_pt: r.yakitori_pt === undefined ? 0 : r.yakitori_pt,
        yakitori_to: r.yakitori_to === undefined ? 'each' : r.yakitori_to };
      for (const d of DETAIL) out[d.key] = r[d.key];
      return out;
    },
    full() { readBoxes(); return JSON.parse(JSON.stringify(r)); },
  };
}
