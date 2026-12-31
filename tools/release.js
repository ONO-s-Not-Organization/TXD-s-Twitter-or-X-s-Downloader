import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline/promises';
import { generate, root, scriptName, test, versionOf } from './build.js';

const origin = 'https://github.com/ONO-s-Not-Organization/TXD-s-Twitter-or-X-s-Downloader.git';
const inputs = ['src/*.js', 'src/ui/style.css', 'src/header.txt',
  'tools/build.js', 'tools/release.js', 'tools/upstream.js', 'tools/windows/*.cmd',
  'tests/release.test.js', 'package.json', 'package-lock.json', '.gitignore',
  '.gitattributes', 'README.md', 'docs/*.md', scriptName];
const git = (...args) => execFileSync('git', args, {
  cwd: root, encoding: 'utf8', stdio: ['inherit', 'pipe', 'inherit']
}).trim();

export function nextVersion(previous, date = new Date()) {
  const today = [date.getFullYear() % 100, date.getMonth() + 1, date.getDate()]
    .map(n => String(n).padStart(2, '0')).join('.');
  if (today < previous.slice(0, 8)) throw Error('系统日期早于远端版本 ' + previous);
  return today === previous.slice(0, 8)
    ? today + '.' + (Number(previous.split('.')[3] || 1) + 1) : today;
}

async function ensureIdentity() {
  const config = git('config', '--name-only', '--list').split(/\r?\n/);
  if (config.includes('user.name') && config.includes('user.email')) return;
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const login = (await rl.question('首次提交，请输入 GitHub 用户名（不含 @）：')).trim();
    if (!/^[a-zA-Z0-9][a-zA-Z0-9-]{0,38}$/.test(login)) throw Error('用户名格式不正确');
    git('config', '--local', 'user.name', login);
    git('config', '--local', 'user.email', login + '@users.noreply.github.com');
  } finally { rl.close(); }
}

async function release() {
  if (git('branch', '--show-current') !== 'main' || git('remote', 'get-url', 'origin') !== origin ||
      git('remote', 'get-url', '--push', '--all', 'origin') !== origin) {
    throw Error('请检查当前分支与 GitHub 远端地址。');
  }
  for (const flag of ['MERGE_HEAD', 'rebase-merge', 'rebase-apply', 'CHERRY_PICK_HEAD', 'REVERT_HEAD']) {
    if (existsSync(resolve(root, git('rev-parse', '--git-path', flag)))) throw Error('请先完成正在进行的 Git 操作。');
  }
  console.log('检查远端 main …');
  git('fetch', 'origin', 'main');
  if (git('rev-list', '--count', 'HEAD..origin/main') !== '0') {
    throw Error('远端有新提交，请先同步再发布。');
  }
  const outside = git('log', '--oneline', 'origin/main..HEAD', '--', '.', ...inputs.map(f => ':(exclude)' + f));
  if (outside) throw Error('本地有涉及其他文件的提交，请手动检查。');
  const dirty = () => git('-c', 'core.quotePath=false', 'status', '--porcelain', '--untracked-files=all', '--', ...inputs);
  const pending = git('rev-parse', 'HEAD') !== git('rev-parse', 'origin/main');
  const changes = dirty();
  if (!changes && !pending) {
    console.log('已是最新版本，没有需要推送的改动。');
    return;
  }
  if (changes && !git('status', '--porcelain', '--untracked-files=all', '--', ...inputs.slice(0, -1))) {
    throw Error('只有生成文件被修改。请先把改动移入 src/，或运行 npm run build 重新生成。');
  }
  const previous = versionOf(git('show', 'origin/main:' + scriptName));
  const version = await generate({ version: nextVersion(previous) });
  test();
  if (dirty()) {
    await ensureIdentity();
    console.log(dirty());
    git('add', '--', ...inputs);
    console.log(git('commit', '--only', '-m', 'Update TXD ' + version, '--', ...inputs));
  }
  if (git('rev-parse', 'HEAD') !== git('rev-parse', 'origin/main')) {
    git('push', 'origin', 'HEAD:refs/heads/main');
    console.log('已发布 TXD ' + version);
  } else {
    console.log('没有需要推送的改动。');
  }
}

if (resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  release().catch(e => { console.error(e.message); process.exitCode = 1; });
}
