import { Config } from './config.js';
import { StorageCompat } from './environment.js';
import { Utils } from './utils.js';

export class StorageManager {
  static PHOTO_FORMATS = ['original', ...Object.keys(Config.photoMime)];
  static GIF_FORMATS = ['gif', 'mp4'];
  static INDEX_WIDTHS = [0, 2, 3, 4, 5, 6, 7, 8];
  static HISTORY_LIMIT_OPTIONS = [100, 500, 1000, 0];
  static TIMEOUT_OPTIONS = [30000, 45000, 90000];

  // One definition per stored key: field, default and valid options or predicate.
  static fields = {
    save_history: ['saveHistoryFlag', true],
    auto_bookmark: ['autoBookmarkFlag', false],
    filename: ['filenamePattern', Config.defaultFilename, v => typeof v === 'string' && v.trim()],
    photo_format: ['photoFormat', 'original', this.PHOTO_FORMATS],
    video_quality: ['videoQuality', 'best', ['best', 'strict', 'small']],
    gif_format: ['gifFormat', 'gif', this.GIF_FORMATS],
    index_width: ['indexWidth', 0, this.INDEX_WIDTHS],
    shortcut_enabled: ['shortcutEnabled', true],
    shortcut_key: ['shortcutKey', 'D', v => typeof v === 'string' && v.length === 1],
    tmd_theme: ['theme', 'auto', ['auto', 'light', 'dark']],
    tmd_lang: ['lang', 'auto', ['auto', 'zh', 'en']],
    tmd_fab_pos: ['fabPos', null, v => Number.isFinite(v?.x) && Number.isFinite(v?.y)],
    history_limit: ['historyLimit', Config.HISTORY_LIMIT, this.HISTORY_LIMIT_OPTIONS],
    download_timeout: ['downloadTimeoutMs', Config.DOWNLOAD_TIMEOUT_MS, this.TIMEOUT_OPTIONS],
    [Config.QUERY_ID_STORAGE_KEY]: ['queryId', Config.DEFAULT_QUERY_ID, v => typeof v === 'string' && /^[\w-]+$/.test(v)],
    [Config.FEATURES_STORAGE_KEY]: ['features', null, v => typeof v === 'string' && v.startsWith('{')]
  };

  constructor() {
    this.history = [];
    this.historyIds = new Set();
    this.pendingIds = new Set();
    for (const [field, initial] of Object.values(StorageManager.fields)) this[field] = initial;
    this.edits = [];
    this.serial = Promise.resolve();
    this._historyDirty = false;
  }

  formatIndex(index) {
    return String(index).padStart(this.indexWidth, '0');
  }

  static normalize(key, value) {
    const [, initial, valid] = this.fields[key];
    if (typeof initial === 'number' && typeof value === 'string' && value) value = Number(value);
    if (Array.isArray(valid)) return valid.includes(value) ? value : initial;
    return (valid ? valid(value) : typeof value === typeof initial) ? value : initial;
  }

  _syncHistoryIds() {
    this.historyIds = new Set();
    this.pendingIds.clear();
    for (const item of this.history) {
      if (item?.id) (item.submitted ? this.pendingIds : this.historyIds).add(item.id);
    }
  }

  async init() {
    const [rawHistory] = await Promise.all([
      StorageCompat.getVal('download_history', []),
      ...Object.entries(StorageManager.fields).map(async ([key, [field, initial]]) => {
        this[field] = StorageManager.normalize(key, await StorageCompat.getVal(key, initial));
      })
    ]);
    this.history = (Array.isArray(rawHistory) ? rawHistory : [])
      .map(item => typeof item === 'string' ? { id: item, time: null } : item)
      .filter(item => item?.id);
    this.trimHistory();
    this._syncHistoryIds();

    // 页面隐藏或卸载时确保防抖中的历史记录及时落盘
    const flush = () => this.flushHistory(true);
    window.addEventListener('pagehide', flush);
    window.addEventListener('storage', event => {
      if (event.key === StorageCompat.PREFIX + 'download_history') this.readLatest();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flush();
      else this.readLatest();
    });
  }

  applyLatest(items) {
    const old = new Map(this.history.map(item => [item.id, item]));
    let changed = this.history.length !== items.length;
    const next = items.map((item, i) => {
      const prev = old.get(item.id);
      const keep = prev && prev.time === item.time && !!prev.submitted === !!item.submitted;
      if (!keep || this.history[i] !== prev) changed = true;
      return keep ? prev : item;
    });
    if (!changed) return;
    this.history = next;
    this._syncHistoryIds();
    this.onHistoryChange?.();
  }

  async readLatest() {
    const current = this.serial;
    await current;
    if (this._historyDirty || current !== this.serial) return;
    try {
      const data = await StorageCompat.getVal('download_history', [], true);
      if (Array.isArray(data) && !this._historyDirty && this.serial === current) {
        this.applyLatest(data.slice(-this.historyLimit)
          .map(item => typeof item === 'string' ? { id: item, time: null } : item).filter(item => item?.id));
      }
    } catch { /* A failed refresh must not clear this tab's history. */ }
  }

  async setSetting(key, value) {
    if (!Object.hasOwn(StorageManager.fields, key)) return;
    const [field] = StorageManager.fields[key];
    const next = StorageManager.normalize(key, value);
    if (this[field] === next) return;
    this[field] = next;
    if (key === 'history_limit') this.trimHistory();
    await StorageCompat.setVal(key, next);
  }

  trimHistory() {
    if (!this.historyLimit || this.history.length <= this.historyLimit) return;
    this.history = this.history.slice(-this.historyLimit);
    this._syncHistoryIds();
    this._scheduleHistorySave();
  }

  _scheduleHistorySave() {
    this._historyDirty = true;
    clearTimeout(this._saveHistoryTimer);
    this._saveHistoryTimer = setTimeout(() => this.flushHistory(), 400);
  }

  async flushHistory(leaving = false) {
    if (!this._historyDirty) return this.serial;
    this._historyDirty = false;
    clearTimeout(this._saveHistoryTimer);
    const edits = this.edits.splice(0);
    const merge = raw => {
      const current = new Map();
      for (const item of Array.isArray(raw) ? raw : []) {
        const value = typeof item === 'string' ? { id: item, time: null } : item;
        if (value?.id) current.set(value.id, value);
      }
      for (const op of edits) {
        if (op.clear) current.clear();
        else if (op.remove) current.delete(op.remove);
        else {
          const prior = current.get(op.id);
          if (prior && !prior.submitted) continue;
          current.delete(op.id);
          current.set(op.id, op);
        }
      }
      return Array.from(current.values()).slice(-this.historyLimit);
    };
    // Page navigation cannot wait for an asynchronous lock. Flush the local fallback immediately.
    if (leaving && typeof GM_setValue !== 'function' && (typeof GM === 'undefined' || typeof GM.setValue !== 'function')) {
      const key = StorageCompat.PREFIX + 'download_history';
      try {
        const items = merge(JSON.parse(localStorage.getItem(key) || '[]'));
        localStorage.setItem(key, JSON.stringify(items));
        return;
      } catch { /* fall through to the normal storage adapter */ }
    }
    const persist = async () => {
      const items = merge(await StorageCompat.getVal('download_history', [], true));
      await StorageCompat.setVal('download_history', items, true);
      if (!this._historyDirty && this.serial === batch) this.applyLatest(items);
    };
    const batch = this.serial.then(async () => {
      if (!globalThis.navigator?.locks) return persist();
      try {
        await navigator.locks.request('txd-history-v1', persist);
      } catch (error) {
        if (error.name !== 'SecurityError') throw error;
        await persist();
      }
    }).catch(() => {
      // Keep unsaved edits; do not report a failed write as a successful save.
      this.edits.unshift(...edits);
      this._historyDirty = true;
      this.onHistoryError?.();
    });
    this.serial = batch;
    return batch;
  }

  static historyKey(statusId, index = null) {
    return index ? `${statusId}:${index}` : String(statusId);
  }

  static baseStatusId(historyId) {
    return String(historyId || '').split(':')[0];
  }

  isDownloaded(statusId, index = null) {
    if (!statusId) return false;
    // 若整推已下载，单张也视作已下载；单张已下载则不锁死整推
    if (this.historyIds.has(String(statusId))) return true;
    if (index != null) return this.historyIds.has(StorageManager.historyKey(statusId, index));
    return false;
  }

  addHistory(infoObj) {
    if (!infoObj.id || this.historyIds.has(infoObj.id)) return;
    if (this.pendingIds.delete(infoObj.id)) this.history = this.history.filter(item => item.id !== infoObj.id);
    const entry = {
      id: infoObj.id,
      submitted: !!infoObj.submitted,
      user: infoObj.user || '',
      handle: infoObj.handle || '',
      type: infoObj.type || 'photo',
      postTime: infoObj.postTime || null,
      time: Date.now(),
      thumb: Utils.compactThumb(infoObj.thumb || '')
    };
    this.history.push(entry);
    this.edits.push(entry);
    (entry.submitted ? this.pendingIds : this.historyIds).add(entry.id);
    this.trimHistory();
    this._scheduleHistorySave();
  }

  async clearHistory() {
    this.history = [];
    this.historyIds.clear();
    this.pendingIds.clear();
    this.edits = [{ clear: true }];
    this._historyDirty = true;
    await this.flushHistory();
  }

  async removeHistory(id) {
    this.history = this.history.filter(item => item.id !== id);
    this.historyIds.delete(id);
    this.pendingIds.delete(id);
    this.edits.push({ remove: id });
    this._historyDirty = true;
    await this.flushHistory();
  }
}
