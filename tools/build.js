import { build, transform } from 'esbuild';
import { readdirSync, readFileSync, writeFileSync, renameSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { Script } from 'node:vm';
import { execFileSync } from 'node:child_process';

export const root = fileURLToPath(new URL('../', import.meta.url));
export const read = file => readFileSync(resolve(root, file), 'utf8');
export const scriptName = 'TXD.user.js';
export const versionRE = /^(\/\/ @version[ \t]+)(\d{2}\.\d{2}\.\d{2}(?:\.\d+)?)(?=\s*$)/gm;
const docRE = /^(当前脚本版本：\*\*)(\d{2}\.\d{2}\.\d{2}(?:\.\d+)?)(?=\*\*[ \t]*\r?$)/gm;

export function versionOf(text, pattern = versionRE) {
  const matches = Array.from(text.matchAll(pattern));
  if (matches.length !== 1) throw Error('版本标记缺失或不唯一');
  return matches[0][2];
}

function writeChanged(name, value) {
  const path = resolve(root, name);
  try {
    if (read(name) === value) return;
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
  const tmp = path + '.' + process.pid + '.tmp';
  try {
    writeFileSync(tmp, value);
    renameSync(tmp, path);
  } finally {
    rmSync(tmp, { force: true });
  }
}

const target = 'chrome110';
const inlineStyle = {
  name: 'inline-css',
  setup(ctx) {
    ctx.onLoad({ filter: /\.css$/ }, async ({ path }) => {
      const { code, warnings } = await transform(read(path), { loader: 'css', target, minify: true });
      return { contents: code.trim(), loader: 'text', warnings };
    });
  }
};

export async function compile() {
  const header = read('src/header.txt').replaceAll('\r\n', '\n').trimEnd();
  const version = versionOf(header);
  if (versionOf(read('README.md'), docRE) !== version) {
    throw Error('README 版本和 src/header.txt 不一致');
  }
  const result = await build({
    absWorkingDir: root, entryPoints: ['src/main.js'], bundle: true, write: false,
    minify: true, target, format: 'iife', charset: 'utf8', legalComments: 'none',
    // Limit shortening to our static constants. Error maps and saved preferences use dynamic keys.
    mangleProps: /^(?:AUTH_TOKEN|CACHE_MAX_SIZE|DEFAULT_\w+|DOWNLOAD_TIMEOUT_MS|HISTORY_LIMIT|MEDIA_TILE|PAGE_SIZE|THUMB_PREFIX|[A-Z_]+_(?:RE|OPTIONS|FORMATS|WIDTHS|STORAGE_KEY))$/,
    plugins: [inlineStyle], logLevel: 'silent'
  });
  if (result.warnings.length) throw Error(result.warnings.map(w => w.text).join('; '));
  const code = header + '\n\n' + result.outputFiles[0].text;
  if (!code.startsWith('// ==UserScript==\n') || !code.includes('// ==/UserScript==\n') ||
      versionOf(code) !== version || !code.includes('Copyright (c) 2026 ShanksSU')) {
    throw Error('用户脚本元数据或许可校验失败');
  }
  new Script(code, { filename: scriptName });
  return { version, code };
}

export async function generate({ check = false } = {}) {
  const output = await compile();
  if (check) {
    if (read(scriptName) !== output.code) throw Error('发布产物与源码不一致，请运行 npm run build');
  } else {
    writeChanged(scriptName, output.code);
  }
  console.log('TXD ' + output.version + ' · ' + Buffer.byteLength(output.code) + ' bytes');
  return output.version;
}

function testFiles(dir) {
  return readdirSync(resolve(root, dir), { withFileTypes: true }).flatMap(entry => {
    if (entry.name.startsWith('.') || entry.name === 'node_modules') return [];
    const path = dir + '/' + entry.name;
    if (entry.isDirectory()) return testFiles(path);
    return entry.isFile() && /\.(test|spec)\.[cm]?js$/i.test(entry.name) ? [path] : [];
  });
}

export function test() {
  const files = testFiles('tests').sort();
  if (!files.length) throw Error('tests/ 下未找到测试文件');
  execFileSync(process.execPath, ['--test', ...files], { cwd: root, stdio: 'inherit' });
}

if (resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes('--check');
  const testOnly = process.argv.includes('--test');
  if (!testOnly) await generate({ check });
  if (check || testOnly) test();
}
