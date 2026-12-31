import test from 'node:test';
import assert from 'node:assert/strict';
import { Utils } from '../src/core/utils.js';
import { StorageManager } from '../src/core/storage.js';
import { StorageCompat } from '../src/core/environment.js';
import { DownloadQueue, Downloader } from '../src/media/download.js';
import { AnimatedGif } from '../src/media/gif.js';

test('12 小时制与文件名边界', () => {
  assert.equal(Utils.formatDate('2026-01-01T00:00:00Z', 'h2 ap'), '12 AM');
  assert.equal(Utils.formatDate('2026-01-01T12:00:00Z', 'h2 ap'), '12 PM');
  const info = { 'status-id': '4321', index: '002', 'file-ext': 'jpg' };
  const name = text => Utils.buildFilename(text, info);
  assert.equal(name('{missing}'), '4321.jpg');
  assert.equal(name('CON'), '_CON.jpg');
  assert.equal(name('foo.{file-ext}'), 'foo.jpg');
  const long = name('猫🌙'.repeat(100));
  assert.ok(Buffer.byteLength(long) <= 240);
  assert.ok(long.endsWith('_4321-002.jpg'));
  assert.ok(!long.includes('�'));
});

test('并发标签页只合并本次修改，清空和删除不会被旧快照恢复', async t => {
  let disk = [];
  t.mock.method(StorageCompat, 'getVal', async () => structuredClone(disk));
  t.mock.method(StorageCompat, 'setVal', async (_, value) => { disk = structuredClone(value); });
  const a = new StorageManager(), b = new StorageManager();
  a.addHistory({ id: '1' });
  b.addHistory({ id: '2' });
  await a.flushHistory();
  await b.flushHistory();
  assert.deepEqual(disk.map(x => x.id), ['1','2']);
  await a.removeHistory('1');
  b.addHistory({ id: '3' });
  await b.flushHistory();
  assert.deepEqual(disk.map(x => x.id), ['2','3']);
  await a.clearHistory();
  b.addHistory({ id: '4' });
  await b.flushHistory();
  assert.deepEqual(disk.map(x => x.id), ['4']);
});

test('写入失败后保留未保存的操作，下一次刷新可重试', async t => {
  let reported = 0, saved;
  const a = new StorageManager();
  a.onHistoryError = () => reported++;
  t.mock.method(StorageCompat, 'getVal', async () => []);
  t.mock.method(StorageCompat, 'setVal', async (_, value) => {
    if (!reported) throw Error('quota');
    saved = value;
  });
  a.addHistory({ id: '123' });
  await a.flushHistory();
  assert.equal(reported, 1);
  await a.flushHistory();
  assert.equal(saved[0].id, '123');
});

test('429 不走其他画质或尺寸，同一主机暂停，另一主机不受影响', async () => {
  const env = { maxThread: 1, hasGMDownload: true };
  const d = new Downloader(env);
  let gm = 0, blob = 0;
  d.viaGM = async () => { gm++; return { ok: false }; };
  d.viaBlob = async ({ url }) => {
    blob++;
    if (url.startsWith('https://pbs.')) throw Error('HTTP_429');
    return { ok: true };
  };
  const q = new DownloadQueue(env, d);
  assert.equal((await q.add({ url: 'https://pbs.twimg.com/x', urls: ['https://pbs.twimg.com/x','https://pbs.twimg.com/y'] })).error, 'RATE_LIMIT');
  assert.equal((await q.add({ url: 'https://pbs.twimg.com/z' })).error, 'RATE_LIMIT');
  assert.deepEqual([gm, blob], [1,1]);
  assert.ok((await q.add({url: 'https://video.twimg.com/sample.mp4'})).ok);
});

test('取消等待项和共享任务中的一个调用，不打断另一调用', async () => {
  const a = new AbortController(), b = new AbortController();
  let release, requests = 0;
  const q = new DownloadQueue({ maxThread: 1 }, { download: () => {
    requests++;
    return new Promise(resolve => { release = resolve; });
  }});
  const x = q.add({ url: 'a', signal: a.signal });
  const y = q.add({ url: 'a' });
  const z = q.add({ url: 'b', signal: b.signal });
  b.abort();
  a.abort();
  assert.equal((await x).error, 'CANCELLED');
  assert.equal((await z).error, 'CANCELLED');
  release({ ok: true });
  assert.ok((await y).ok);
  assert.equal(requests, 1);
});

test('等待视频解码时取消会立即结束', async () => {
  const c = new AbortController();
  const request = AnimatedGif.waitForVideo(new EventTarget(), 'seeked', () => {}, c.signal);
  c.abort();
  await assert.rejects(request, /stopped/);
});

test('视频默认按码率回退，严格模式与省流量模式固定画质', async () => {
  globalThis.window = {};
  const { TweetUnwrapper } = await import('../src/media/api.js');
  delete globalThis.window;
  const video = { type:'video', video_info: { variants: [3,5,1,1].map(bitrate =>
    ({ bitrate, url: 'https://video.twimg.com/' + bitrate, content_type: 'video/mp4' })) } };
  const pick = quality => TweetUnwrapper.pickMediaUrl(video, quality);
  assert.deepEqual(pick('best').fallbacks, ['https://video.twimg.com/3','https://video.twimg.com/1']);
  assert.deepEqual(pick('strict').fallbacks, []);
  assert.equal(pick('small').primary, 'https://video.twimg.com/1');
});
