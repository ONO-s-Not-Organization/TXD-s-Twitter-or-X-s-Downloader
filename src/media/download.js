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
      // 移动端走 GM 后不再回退 blob/openUrl，防止 Via 等浏览器触发双下载
      if (this.env.isMobile) return gmResult;
    }
    if (this.env.isMobile && isVideo) return { manual: true };
    return this.viaBlob(task);
  }

  viaGM(task) {
    return new Promise(resolve => {
      const isMobile = this.env.isMobile;
      let settled = false;
      let abortFn = null;
      let timer = 0;
      const finish = (ok, err) => {
        if (settled) return;
        settled = true;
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
        if (isMobile) {
          // Via may not report a final save; keep the outcome provisional.
          timer = setTimeout(() => finish(false, { submitted: true }), 800);
          return;
        }
        timer = setTimeout(() => {
          try { abortFn && abortFn(); } catch (e) { /* ignore */ }
          finish(false, { error: 'timeout', code: 'TIMEOUT' });
        }, this.timeout_ms);
      } catch (e) {
        finish(false, e);
      }
    });
  }

  async viaBlob(task) {
    const controller = new AbortController();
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
  }

  add(task) {
    const key = JSON.stringify([task.url, task.name]);
    if (this.pending.has(key)) return this.pending.get(key);
    const result = new Promise(resolve => this.tasks.push({ task, resolve }))
      .finally(() => this.pending.delete(key));
    this.pending.set(key, result);
    this.pump();
    return result;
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
      for (let attempt = 0; attempt < (this.isMobile ? 1 : 3); attempt++) {
        if (task.signal?.aborted) return { error: 'CANCELLED' };
        try {
          const result = await this.downloader.download({ ...task, url });
          if (result.ok || result.submitted) return result;
          if (result.conversionFailed) return { error: task.signal?.aborted ? 'CANCELLED' : 'CONVERSION' };
          if (result.manual) return { manual: url };
          error = result.error?.code || 'ERROR';
        } catch (e) {
          if (/HTTP_4(00|03|04|10)/.test(e.message)) break;
          error = e.name === 'AbortError' || e.message === 'TIMEOUT' ? 'TIMEOUT' : 'ERROR';
        }
        if (attempt < 2 && !this.isMobile) await new Promise(r => setTimeout(r, 250 * (attempt + 1)));
      }
    }
    return { error, manual: task.animatedGif || task.photoFormat ? null : task.url };
  }
}
