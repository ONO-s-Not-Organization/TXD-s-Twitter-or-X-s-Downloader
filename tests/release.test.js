import test from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { compile, read, scriptName, versionOf } from '../tools/build.js';
import { nextVersion } from '../tools/release.js';
import { StorageManager } from '../src/core/storage.js';
import { Utils } from '../src/core/utils.js';
import { DownloadQueue } from '../src/media/download.js';

test('发布文件与源码一致，安装头和许可完整，可在页面初始化前启动', async () => {
  const text = read(scriptName);
  const { code, version } = await compile();
  assert.equal(text === code, true, '请重新运行 npm run build');
  assert.equal(versionOf(text), version);
  assert.ok(text.startsWith(read('src/header.txt').replaceAll('\r\n', '\n').trimEnd()));
  assert.equal(text.match(/^\/\/ @match /gm)?.length, 4);
  assert.ok(!text.includes('// @require'));
  const events = [];
  const window = { addEventListener() {}, fetch: async () => ({ ok: false }) };
  const document = {
    readyState: 'loading', documentElement: null,
    addEventListener: name => events.push(name)
  };
  runInNewContext(text, {
    window, document, navigator: { userAgent: 'Android' },
    GM_getValue: (key, fallback) => key === 'download_history' ? ['123'] : fallback,
    URL, setTimeout, clearTimeout, console
  }, { timeout: 3000 });
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(events.includes('DOMContentLoaded'));
});

test('同日多次发布、跨年、系统日期回退', () => {
  const day = new Date(2026, 11, 31);
  assert.equal(nextVersion('26.12.30.8', day), '26.12.31');
  assert.equal(nextVersion('26.12.31', day), '26.12.31.2');
  assert.equal(nextVersion('26.12.31.9', day), '26.12.31.10');
  assert.equal(nextVersion('26.12.31.2', new Date(2027, 0, 1)), '27.01.01');
  assert.throws(() => nextVersion('27.01.01', day));
});

test('原图地址、后缀、显式与隐式序号', () => {
  const src = Utils.photoUrl('https://pbs.twimg.com/media/item?format=png', 'orig');
  assert.equal(src, 'https://pbs.twimg.com/media/item?format=png&name=orig');
  assert.equal(Utils.splitFileAndExt(src, 'jpg').fileExt, 'png');
  const settings = new StorageManager();
  settings.indexWidth = 3;
  const name = template => Utils.outputName(Utils.resolvePatternMeta(template),
    { 'status-id': '123', 'file-ext': 'webp' }, 2, true, settings);
  assert.equal(name('{status-id}'), '123-002.webp');
  assert.equal(name('{index}_{status-id}.{file-ext}'), '002_123.webp');
});

test('并行请求合并，首选地址失效后才回退，已提交不重复下载', async () => {
  const seen = [];
  const q = new DownloadQueue({ maxThread: 2 }, {
    async download({ url }) {
      seen.push(url);
      if (url === 'bad') throw Error('HTTP_404');
      return { submitted: true };
    }
  });
  const task = { url: 'bad', urls: ['bad','alt'], name: 'photo.jpg' };
  const results = await Promise.all([q.add(task), q.add(task)]);
  assert.ok(results.every(result => result.submitted && !result.ok));
  assert.deepEqual(seen, ['bad','alt']);
});

test('已交给浏览器的记录只在确认成功后才标记完成', () => {
  const s = new StorageManager();
  s.addHistory({ id: '123:2', submitted: true });
  assert.equal(s.isDownloaded('123', 2), false);
  s.addHistory({ id: '123:2' });
  assert.equal(s.isDownloaded('123', 2), true);
  assert.equal(s.isDownloaded('123'), false);
  assert.equal(s.history.length, 1);
  clearTimeout(s._saveHistoryTimer);
});
