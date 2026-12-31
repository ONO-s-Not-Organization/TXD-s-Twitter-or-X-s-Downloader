import { Config } from '../core/config.js';
import { Utils } from '../core/utils.js';
import { AnimatedGif } from './gif.js';

export class Downloader {
  constructor(env, storage) {
    this.env = env;
    this.storage = storage || null;
    this.timeout_ms = (storage && storage.downloadTimeoutMs) || Config.DOWNLOAD_TIMEOUT_MS;
  }

  async download(task) {
    this.timeout_ms = (this.storage && this.storage.downloadTimeoutMs) || Config.DOWNLOAD_TIMEOUT_MS;
    const isVideo = !!task.isVideo || /\.(mp4|m3u8)(\?|$)/i.test(task.url || '');
    // Only save a converted file after its bytes match the requested format.
    if (task.animatedGif || task.photoFormat) return this.viaBlob(task);
    if (this.env.hasGMDownload) {
      const gmResult = await this.viaGM(task);
      if (gmResult.ok || gmResult.submitted) return gmResult;
      if (Number(gmResult.error?.status) === 429) return { error: { code: 'RATE_LIMIT' } };
      // 移动端走 GM 后不再回退 blob/openUrl，防止 Via 等浏览器触发双下载
      if (this.env.isMobile) return gmResult;
    }
    task.signal?.throwIfAborted();
    if (this.env.isMobile && isVideo) return { manual: true };
    return this.viaBlob(task);
  }

  viaGM(task) {
    return new Promise(resolve => {
      const isMobile = this.env.isMobile;
      let settled = false;
      let abortFn = null;
      let timer = 0;
      const cancel = () => {
        // Without an abort handle, the external manager may already be saving.
        if (!abortFn) return finish(false, { submitted: true });
        finish(false, { code: 'CANCELLED' });
        try { abortFn(); } catch { /* already closed */ }
      };
      const finish = (ok, err) => {
        if (settled) return;
        settled = true;
        task.signal?.removeEventListener("abort", cancel);
        if (timer) clearTimeout(timer);
        resolve(ok ? { ok: true } : err?.submitted ? { submitted: true } : { ok: false, error: err });
      };

      try {
        const gmDl = typeof GM_download === 'function' ? GM_download : (GM && GM.download);
        const handle = gmDl({
          url: task.url,
          name: task.name,
          onload: () => finish(true),
          onerror: r => finish(false, r || { error: 'ERROR' }),
          ontimeout: r => {
            if (isMobile) finish(false, { submitted: true });
            else finish(false, r || { error: 'timeout', code: 'TIMEOUT' });
          }
        });
        if (handle && typeof handle.abort === 'function') abortFn = () => handle.abort();
        if (handle && typeof handle.then === 'function') {
          handle.then(() => finish(true)).catch(e => finish(false, e));
        }
        if (settled) return;
        if (task.signal?.aborted) return cancel();
        task.signal?.addEventListener('abort', cancel, { once: true });
        if (isMobile) {
          // Via may not report a final save; keep the outcome provisional.
          timer = setTimeout(() => finish(false, { submitted: true }), 800);
          return;
        }
        timer = setTimeout(() => {
          if (!abortFn) return finish(false, { submitted: true });
          try { abortFn(); } catch (e) { /* ignore */ }
          finish(false, { error: 'timeout', code: 'TIMEOUT' });
        }, this.timeout_ms);
      } catch (e) {
        finish(false, e);
      }
    });
  }

  async viaBlob(task) {
    task.signal?.throwIfAborted();
    const controller = new AbortController();
    const abort = () => controller.abort();
    task.signal?.addEventListener('abort', abort, { once: true });
    const timer = setTimeout(() => controller.abort(), this.timeout_ms);
    try {
      let blob;
      if (typeof GM_xmlhttpRequest === 'function') {
        blob = await new Promise((resolve, reject) => {
          const req = GM_xmlhttpRequest({
            method: 'GET',
            url: task.url,
            responseType: 'blob',
            onload: r => {
              if (r.status >= 200 && r.status < 300) resolve(r.response);
              else reject(new Error('HTTP_' + r.status));
            },
            onerror: () => reject(new Error('XHR_ERROR')),
            ontimeout: () => reject(new Error('TIMEOUT'))
          });
          controller.signal.addEventListener('abort', () => {
            try { req && req.abort && req.abort(); } catch (e) { /* ignore */ }
            reject(new Error('TIMEOUT'));
          }, { once: true });
        });
      } else {
        const res = await fetch(task.url, { signal: controller.signal, credentials: 'omit' });
        if (!res.ok) throw new Error('HTTP_' + res.status);
        blob = await res.blob();
      }
      clearTimeout(timer);
      try {
        if (task.animatedGif) blob = await AnimatedGif.fromBlob(blob, task);
        else if (task.photoFormat) blob = await Utils.convertPhoto(blob, task.photoFormat);
      } catch (error) {
        return { ok: false, error, conversionFailed: true };
      }
      task.signal?.throwIfAborted();
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objectUrl;
      a.download = task.name || 'download';
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        a.remove();
        URL.revokeObjectURL(objectUrl);
      }, 1500);
      return { submitted: true };
    } finally {
      task.signal?.removeEventListener('abort', abort);
      clearTimeout(timer);
    }
  }

}

export class DownloadQueue {
  constructor(env, downloader) {
    this.tasks = [];
    this.active = 0;
    this.maxThread = env.maxThread;
    this.isMobile = env.isMobile;
    this.downloader = downloader;
    this.pending = new Map();
    this.encoding = false;
    this.cooldown = new Map();
  }

  add(task) {
    if (task.signal?.aborted) return Promise.resolve({ error: 'CANCELLED' });
    const key = JSON.stringify([task.url, task.name]);
    let entry = this.pending.get(key);
    if (!entry) {
      const controller = new AbortController();
      const listeners = new Set();
      const emit = (name, ...args) => {
        for (const listener of listeners) listener[name]?.(...args);
      };
      entry = {
        controller, listeners, task: { ...task, signal: controller.signal,
          onStart: () => emit('onStart'), onProgress: value => emit('onProgress', value) }
      };
      entry.promise = new Promise(resolve => { entry.resolve = resolve; }).finally(() => {
        if (this.pending.get(key) === entry) this.pending.delete(key);
      });
      this.pending.set(key, entry);
      this.tasks.push(entry);
    }
    const listener = { onStart: task.onStart, onProgress: task.onProgress };
    entry.listeners.add(listener);
    const result = new Promise(resolve => {
      const cancel = () => {
        entry.listeners.delete(listener);
        if (entry.listeners.size) return resolve({ error: 'CANCELLED' });
        this.pending.delete(key);
        entry.controller.abort();
        const i = this.tasks.indexOf(entry);
        if (i >= 0) {
          this.tasks.splice(i, 1);
          entry.resolve({ error: 'CANCELLED' });
        }
      };
      task.signal?.addEventListener('abort', cancel, { once: true });
      entry.promise.then(outcome => {
        task.signal?.removeEventListener('abort', cancel);
        entry.listeners.delete(listener);
        resolve(outcome);
      });
    });
    this.pump();
    return result;
  }

  limited(host) {
    this.cooldown.set(host, Date.now() + 60000);
    return { error: 'RATE_LIMIT' };
  }

  pump() {
    while (this.active < this.maxThread) {
      const i = this.tasks.findIndex(({ task }) => !task.animatedGif || !this.encoding);
      if (i < 0) break;
      const [{ task, resolve }] = this.tasks.splice(i, 1);
      if (task.animatedGif) this.encoding = true;
      this.active++;
      this.run(task).catch(() => ({ error: 'ERROR' })).then(resolve).finally(() => {
        this.active--;
        if (task.animatedGif) this.encoding = false;
        this.pump();
      });
    }
  }

  async run(task) {
    task.onStart?.();
    let error = 'ERROR';
    for (const url of task.urls || [task.url]) {
      const host = new URL(url, 'https://x.com/').hostname;
      for (let attempt = 0; attempt < (this.isMobile ? 1 : 3); attempt++) {
        if (task.signal?.aborted) return { error: 'CANCELLED' };
        if (this.cooldown.get(host) > Date.now()) return { error: 'RATE_LIMIT' };
        try {
          const result = await this.downloader.download({ ...task, url });
          if (result.ok || result.submitted) return result;
          if (task.signal?.aborted) return { error: 'CANCELLED' };
          if (result.conversionFailed) return { error: 'CONVERSION' };
          if (result.manual) return { manual: url };
          if (result.error?.code === 'RATE_LIMIT') return this.limited(host);
          error = result.error?.code || 'ERROR';
        } catch (e) {
          if (task.signal?.aborted) return { error: 'CANCELLED' };
          if (e.message === 'HTTP_429') return this.limited(host);
          if (/HTTP_4(00|03|04|10)/.test(e.message || '')) break;
          error = e.name === 'AbortError' || e.message === 'TIMEOUT' ? 'TIMEOUT' : 'ERROR';
        }
        if (attempt < 2 && !this.isMobile) {
          await new Promise(resolve => {
            const finish = () => {
              clearTimeout(timer);
              task.signal?.removeEventListener('abort', finish);
              resolve();
            };
            const timer = setTimeout(finish, 250 * (attempt + 1));
            task.signal?.addEventListener('abort', finish, { once: true });
          });
        }
      }
    }
    return { error, manual: task.animatedGif || task.photoFormat ? null : task.url };
  }
}
