import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const url = 'https://github.com/ShanksSU/twitter-media-downloader.git';
const baseline = '74f9b06de88c27c64d1763b8c80d1e175ba4eb82';
const last = 'refs/txd/last-check';
const remote = 'refs/txd/upstream';
const report = join(root, 'reports', '上游最近更新.diff');

// Use the existing local Git cache, even in a linked worktree. ZIP users get a private cache.
function cachePath() {
  if (!existsSync(join(root, '.git'))) return join(root, '.cache', 'txd-upstream.git');
  const path = execFileSync('git', ['rev-parse', '--git-path', 'txd-upstream.git'],
    { cwd: root, encoding: 'utf8' }).trim();
  return resolve(root, path);
}

function check(repo) {
  function git(...args) {
    return execFileSync('git', ['--git-dir', repo, ...args], {
      cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'],
      maxBuffer: 32 * 1024 * 1024, windowsHide: true,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }
    }).trimEnd();
  }
  function version(ref) {
    return git('show', ref + ':script.js').match(/^\/\/\s*@version\s+(\S+)/m)?.[1] || '未知';
  }

  console.log('正在检查 ShanksSU/twitter-media-downloader · main');
  if (!existsSync(join(repo, 'HEAD'))) git('init', '--bare', '-q');
  const fetch = ['fetch', '--quiet', '--no-tags', url, '+refs/heads/main:' + remote];
  try {
    git(...fetch);
  } catch (err) {
    if (process.platform !== 'win32') throw err;
    const proxy = execFileSync('powershell.exe', ['-NoProfile', '-Command',
      "$p=Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'; if ($p.ProxyEnable) { $p.ProxyServer }"],
      { encoding: 'utf8', windowsHide: true }).trim();
    if (!/^127\.0\.0\.1:\d+$/.test(proxy)) throw err;
    console.log('尝试使用本机已启用的系统代理…');
    git('-c', 'http.proxy=http://' + proxy, ...fetch);
  }
  const head = git('rev-parse', remote);
  const prev = git('for-each-ref', '--format=%(objectname)', last) || baseline;
  console.log('上游版本：' + version(head) + ' · ' + git('log', '-1', '--format=%cs %h %s', head));
  if (prev === head) {
    console.log('与上次检查或移植基线一致，没有新提交。');
  } else {
    const summary = [
      '上游检查：' + version(prev) + ' → ' + version(head),
      'https://github.com/ShanksSU/twitter-media-downloader/compare/' + prev + '...' + head,
      git('log', '--format=%cs %h %s%n%b', prev + '..' + head),
      git('diff', '--stat', prev, head)
    ].join('\n');
    const patch = git('diff', '--no-ext-diff', '--no-color', prev, head);
    mkdirSync(join(root, 'reports'), { recursive: true });
    writeFileSync(report, summary + '\n\n' + patch + '\n');
    console.log(summary);
  }
  git('update-ref', last, head);
  if (existsSync(report)) console.log('上次有变化时的详细对比：' + report);
  console.log('仅检查上游，未合并或推送。');
}

try {
  check(cachePath());
} catch (err) {
  console.error('上游检查失败，未更新检查记录。', err.message);
  process.exitCode = 1;
}
