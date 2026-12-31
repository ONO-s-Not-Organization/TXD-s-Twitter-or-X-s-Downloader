import test from 'node:test';
import assert from 'node:assert/strict';
import { StorageManager } from '../src/core/storage.js';
import { Utils } from '../src/core/utils.js';

test('既有用户默认保留快捷键和最高画质，新设置可恢复', () => {
  const s = new StorageManager();
  assert.equal(s.shortcutEnabled, true);
  assert.equal(s.videoQuality, 'best');
  assert.equal(StorageManager.normalize('shortcut_enabled', false), false);
  assert.equal(StorageManager.normalize('video_quality', 'small'), 'small');
  assert.equal(StorageManager.normalize('video_quality', 'invalid'), 'best');
});

test('节省流量只改变普通视频，跳过无有效码率的候选项', async () => {
  globalThis.window = {};
  const { TweetUnwrapper } = await import('../src/media/api.js');
  delete globalThis.window;
  const media = { type: 'video', video_info: { variants: [0, 300, 800, 600].map(bitrate =>
    ({ content_type: 'video/mp4', bitrate, url: 'https://video.twimg.com/' + bitrate + '.mp4' })) } };
  const select = quality => TweetUnwrapper.pickMediaUrl(media, quality).primary;
  assert.match(select(), /800\.mp4$/);
  assert.match(select('small'), /300\.mp4$/);
  media.type = 'animated_gif';
  assert.match(select('small'), /800\.mp4$/);
});

test('选择第 2 和第 4 项时保留原序号，不按选择顺序重新编号', () => {
  const s = new StorageManager();
  s.indexWidth = 3;
  const meta = Utils.resolvePatternMeta('{status-id}_{index}');
  const names = [2, 4].map(i => Utils.outputName(meta, { 'status-id': '123', 'file-ext': 'jpg' }, i, true, s));
  assert.deepEqual(names, ['123_002.jpg', '123_004.jpg']);
});
