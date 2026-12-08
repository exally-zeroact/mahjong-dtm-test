/* onaji.mjs — 本番の木が「テスト線で CI が緑だった木」と同じかを決める（PRODLIGHT・定め tataki/prodlight_sadame・CLAUDE.md 規則11）
 * =============================================================================
 * ★なぜ★ 本番の木は js/supa-config.js（本番だけの名札）を除けばテスト線の木と同じ（hakobu で運ぶ）。
 *   同じ木の重い札（WebKit・e2e・自己確認）はテスト線の CI が既に回した＝本番でもう一度回さない。
 * ★考え★ 決めるのは light=true か false だけ。★分からない時・どこかで失敗した時は必ず false（重い方へ倒す）★。
 *   終わり値はいつも 0（この道具が落ちて重い札まで止まる事が無い様に）。--self-test だけ赤で 1。
 *
 * 使い方: node scripts/onaji.mjs              （CI の job onaji・GITHUB_OUTPUT に light=… を書く）
 *         node scripts/onaji.mjs --self-test  （網を呼ばない・決める関数を偽の run の表で回す＋壊して赤）
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

export const PROD_REPO = 'exally-zeroact/mahjong-dtm';
export const TEST_REPO = 'exally-zeroact/mahjong-dtm-test';
export const NAFUDA = 'js/supa-config.js';
export const WF_PATH = '.github/workflows/ci.yml';
const EVENTS = ['push', 'workflow_dispatch'];

/* ★決める関数★（網・git を持たない）。kowasu はわざと壊す所（self-test だけが渡す） */
export function kimeru({ repo, event, tree, runs, err, omoi }, kowasu = '') {
  const no = (why) => ({ light: false, why });
  if (kowasu !== 'omoi' && omoi) return no('手で回す時に omoi（重い札も全部）を選んだ＝全部走る');
  if (kowasu !== 'repo' && repo !== PROD_REPO) return no('本番の repo でない（' + repo + '）＝全部走る');
  if (kowasu !== 'event' && !EVENTS.includes(event)) return no('event が ' + event + '＝全部走る');
  if (kowasu !== 'err' && err) return no('引けなかった（' + err + '）＝全部走る');
  if (kowasu !== 'tree' && !/^[0-9a-f]{40}$/.test(String(tree || ''))) return no('木の名が無い＝全部走る');
  if (!Array.isArray(runs)) return no('run の表が無い＝全部走る');
  const hit = (runs || []).find((r) => r
    && (kowasu === 'kitree' || (r.head_commit && r.head_commit.tree_id === tree))
    && (kowasu === 'ketsu' || r.conclusion === 'success')
    && (kowasu === 'kiev' || EVENTS.includes(r.event))
    && (kowasu === 'wf' || (r.path === WF_PATH && r.repository && r.repository.full_name === TEST_REPO)));
  if (!hit) return no('同じ木で緑のテスト線の run が無い＝全部走る');
  return { light: true, why: 'テスト線 ' + String(hit.head_sha).slice(0, 7) + ' の CI run ' + hit.id + '（' + hit.event + '・success）と同じ木', run: hit };
}

/* ── 網と git（CI だけ） ── */
function git(args, env = {}) {
  const r = spawnSync('git', args, { encoding: 'utf8', env: { ...process.env, ...env } });
  if (r.status !== 0) throw new Error('git ' + args[0] + ' が失敗: ' + String(r.stderr || '').trim().slice(0, 200));
  return r.stdout.trim();
}

/* 今の HEAD の木の名札だけをテスト線 main の名札に替えた木（使い捨ての index・作業木は触らない） */
function kaetaKi() {
  git(['fetch', '-q', '--depth=1', 'https://github.com/' + TEST_REPO + '.git', 'main']);
  const blob = git(['rev-parse', 'FETCH_HEAD:' + NAFUDA]);
  const idx = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'onaji-')), 'index');
  const env = { GIT_INDEX_FILE: idx };
  git(['read-tree', 'HEAD'], env);
  git(['update-index', '--cacheinfo', '100644,' + blob + ',' + NAFUDA], env);
  return git(['write-tree'], env);
}

async function hikuRuns() {
  const url = 'https://api.github.com/repos/' + TEST_REPO + '/actions/workflows/ci.yml/runs?status=success&per_page=100';
  const h = { Accept: 'application/vnd.github+json', 'User-Agent': 'onaji-ci' };
  if (process.env.GITHUB_TOKEN) h.Authorization = 'Bearer ' + process.env.GITHUB_TOKEN;
  const r = await fetch(url, { headers: h, signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error('API ' + r.status);
  const j = await r.json();
  return j.workflow_runs;
}

async function main() {
  const repo = process.env.GITHUB_REPOSITORY || '';
  const event = process.env.GITHUB_EVENT_NAME || '';
  let tree = '', runs = null, err = '';
  if (repo === PROD_REPO && EVENTS.includes(event)) {
    try { tree = kaetaKi(); runs = await hikuRuns(); } catch (e) { err = String(e.message || e); }
  }
  const k = kimeru({ repo, event, tree, runs, err, omoi: process.env.OMOI === 'true' });
  const line = 'light=' + (k.light ? 'true' : 'false');
  console.log(line + '　' + k.why + (tree ? '（名札を替えた木 ' + tree.slice(0, 12) + '）' : ''));
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, line + '\n');
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, '### onaji\n' + line + '　' + k.why + '\n');
}

/* ── 自己確認 ── */
function selfTest() {
  const T = 'a'.repeat(40), U = 'b'.repeat(40);
  const run = (o = {}) => ({ id: 1, head_sha: 'c'.repeat(40), head_commit: { tree_id: T }, conclusion: 'success', event: 'push',
    path: WF_PATH, repository: { full_name: TEST_REPO }, ...o });
  const base = { repo: PROD_REPO, event: 'push', tree: T, runs: [run()], err: '' };
  const HYO = [
    ['合う（push）', {}, true],
    ['合う（workflow_dispatch の枝の run）', { runs: [run({ event: 'workflow_dispatch' })] }, true],
    ['本番の workflow_dispatch', { event: 'workflow_dispatch' }, true],
    ['木が違う', { runs: [run({ head_commit: { tree_id: U } })] }, false],
    ['failure', { runs: [run({ conclusion: 'failure' })] }, false],
    ['run の event が pull_request', { runs: [run({ event: 'pull_request' })] }, false],
    ['run が別の workflow', { runs: [run({ path: '.github/workflows/x.yml' })] }, false],
    ['run が別の repo', { runs: [run({ repository: { full_name: PROD_REPO } })] }, false],
    ['テスト線の repo（自分）', { repo: TEST_REPO }, false],
    ['本番の pull_request', { event: 'pull_request' }, false],
    ['API 失敗', { err: 'API 403', runs: [run()] }, false],
    ['run の表が無い', { runs: null }, false],
    ['空の表', { runs: [] }, false],
    ['omoi を選んだ', { omoi: true }, false],
    ['木の名が無い', { tree: '' , runs: [run({ head_commit: { tree_id: '' } })] }, false],
  ];
  const kaisu = (kowasu) => HYO.filter(([, o, want]) => kimeru({ ...base, ...o }, kowasu).light !== want).length;
  let bad = 0;
  for (const [name, o, want] of HYO) {
    const got = kimeru({ ...base, ...o }).light;
    console.log((got === want ? '✓ ' : '✗ ') + name + ' → light=' + got);
    if (got !== want) bad++;
  }
  const KOWASHI = ['omoi', 'repo', 'event', 'err', 'tree', 'kitree', 'ketsu', 'kiev', 'wf'];
  let red = 0;
  for (const kw of KOWASHI) { const n = kaisu(kw); console.log((n ? '✓ ' : '✗ ') + '壊し ' + kw + ' → 赤 ' + n); if (n) red++; }
  console.log('自己確認: ' + red + '/' + KOWASHI.length);
  if (bad || red !== KOWASHI.length) { console.log('✗ onaji の自己確認が赤'); process.exit(1); }
  console.log('✓ onaji の正解表 ' + HYO.length + ' 行・壊し ' + red + '/' + KOWASHI.length + ' 赤');
}

if (process.argv.includes('--self-test')) selfTest();
else main().catch((e) => { console.log('light=false　onaji が落ちた（' + e.message + '）＝全部走る'); if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, 'light=false\n'); });
