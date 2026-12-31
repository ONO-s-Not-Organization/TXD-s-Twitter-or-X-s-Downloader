import { Config } from './core/config.js';
import { EnvDetect } from './core/environment.js';
import { Utils } from './core/utils.js';
import { StorageManager } from './core/storage.js';
import { TweetUnwrapper, QueryIdResolver, TwitterAPI } from './media/api.js';
import { Downloader, DownloadQueue } from './media/download.js';
import { UIManager } from './ui/ui-manager.js';

export class TwitterMediaDownloaderApp {
  constructor() {
    this.env = EnvDetect.detect();
    this.storage = new StorageManager();
    this.downloader = new Downloader(this.env, this.storage);
    this.queue = new DownloadQueue(this.env, this.downloader);
    this.ui = new UIManager(this);
    this.failures = new Map();
    this.jobs = new Map();
    this.partial = new Map();
    this._pendingNodes = new Set();
    this._flushScheduled = false;
  }

  async init() {
    // document-start 阶段第一时间挂载网络 Hook，不错过首屏请求
    QueryIdResolver.installNetworkHook();
    await this.storage.init();

    const bootUI = () => {
      this.ui.lang = this.ui.getLang();
      this.ui.injectCSS();
      this.ui.renderHistoryUI();
      this.storage.onHistoryChange = () => {
        this.ui.refreshAllButtonsFromStorage();
        this.ui.panel?.refresh();
      };
      this.storage.onHistoryError = () => Utils.showToast(this.ui.lang.errors.STORAGE);
      this.bindDesktopHotkeys();
      this.startObserver();
    };

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', bootUI, { once: true });
    } else {
      bootUI();
    }
  }

  bindDesktopHotkeys() {
    if (this.env.isMobile) return;
    document.addEventListener('keydown', e => {
      // 排除 Ctrl/Meta/Alt 组合键与输入法组合态，避免劫持 Ctrl+D / Alt+D
      if (!this.storage.shortcutEnabled || e.repeat || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const target = e.target;
      if (target && (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable)) return;
      if (document.querySelector('.tmd-modal-wrapper')) return;
      if (!this.storage.shortcutKey || !e.key || e.key.toUpperCase() !== this.storage.shortcutKey.toUpperCase()) return;

      const container = document.querySelector('article:hover') || target?.closest?.('article');
      const dialog = document.querySelector('[role="dialog"]:hover');
      const btn = document.querySelector('.tmd-img:hover, .tmd-media:hover') ||
        container?.querySelector('.tmd-inline') ||
        (dialog?.querySelectorAll('.tmd-img').length === 1 ? dialog.querySelector('.tmd-img') : null);
      if (btn && !btn.classList.contains('loading')) {
        e.preventDefault();
        e.stopPropagation();
        if (typeof btn.onclick === 'function') btn.onclick(e);
        else btn.click();
      }
    });
  }

  findObserveRoot() {
    return document.querySelector('[data-testid="primaryColumn"]')
      || document.querySelector('main[role="main"]')
      || document.body;
  }

  startObserver() {
    const isOwnNode = (node) => node.classList && (
      node.classList.contains('tmd-down')
      || node.classList.contains('tmd-toast')
      || node.classList.contains('tmd-modal-wrapper')
      || node.classList.contains('tmd-history-btn')
    );

    const flush = () => {
      this._flushScheduled = false;
      const articles = new Set(), tiles = new Set(), dialogs = new Set();
      for (const node of this._pendingNodes) {
        if (!node.isConnected || node.closest('.tmd-down,.tmd-modal-wrapper,.tmd-toast')) continue;
        const dialog = node.closest('[role="dialog"]');
        if (dialog) { dialogs.add(dialog); continue; }
        const article = node.closest('article');
        const tile = node.closest(Config.MEDIA_TILE);
        if (article) articles.add(article);
        if (tile) tiles.add(tile);
        if (article || tile || !node.childElementCount) continue;
        for (const item of node.querySelectorAll('article, [role="dialog"], ' + Config.MEDIA_TILE)) {
          if (item.matches('article')) articles.add(item);
          else if (item.matches('[role="dialog"]')) dialogs.add(item);
          else tiles.add(item);
        }
      }
      this._pendingNodes.clear();
      articles.forEach(a => this.ui.addButtonsToArticle(a));
      if (tiles.size) this.ui.addButtonsToMediaList(tiles);
      dialogs.forEach(d => this.ui.addLightboxButtons(d));
    };

    const schedule = (node) => {
      if (!node || node.nodeType !== 1 || isOwnNode(node)) return;
      this._pendingNodes.add(node);
      if (!this._flushScheduled) {
        this._flushScheduled = true;
        requestAnimationFrame(flush);
      }
    };

    // Observe only the post column once it appears, even on a document-start boot.
    let rootObserver = null;
    const attach = (root) => {
      if (rootObserver) rootObserver.disconnect();
      rootObserver = new MutationObserver(ms => {
        for (let i = 0; i < ms.length; i++) {
          const record = ms[i];
          if (record.type === 'attributes') {
            if (record.attributeName !== 'id' || record.target.id.startsWith('urt:photos:')) schedule(record.target);
            continue;
          }
          if (record.removedNodes.length && record.target.closest('article,' + Config.MEDIA_TILE)) schedule(record.target);
          const added = ms[i].addedNodes;
          for (let j = 0; j < added.length; j++) schedule(added[j]);
        }
      });
      rootObserver.observe(root, {
        childList: true, subtree: true, attributes: true, attributeFilter: ['href', 'role', 'id']
      });
      this.ui.addButtonsToMediaList(root.querySelectorAll(Config.MEDIA_TILE));
      root.querySelectorAll && root.querySelectorAll('article:not([data-tmd-status])').forEach(a => this.ui.addButtonsToArticle(a));
    };

    let root = this.findObserveRoot();
    attach(root);

    // Keep watching portals; move off body when a late primary column appears.
    {
      new MutationObserver(ms => {
        if (!root.isConnected || root === document.body) {
          const next = this.findObserveRoot();
          if (next && next !== root) {
            root = next;
            attach(root);
          }
        }
        if (root === document.body) return;
        for (let i = 0; i < ms.length; i++) {
          const added = ms[i].addedNodes;
          for (let j = 0; j < added.length; j++) {
            const node = added[j];
            if (node.nodeType === 1 && !root.contains(node) && !isOwnNode(node) && this.ui.isDialogish(node)) schedule(node);
          }
        }
      }).observe(document.body, { childList: true, subtree: true });
    }

    document.querySelectorAll('[role="dialog"]').forEach(d => this.ui.addLightboxButtons(d));
  }

  startItem(statusId, index, article, rtName, rtId) {
    // Detached task buttons never trigger a click on a recycled post.
    const proxy = document.createElement('button');
    return this.handleDownloadClick(proxy, statusId, index, rtName, rtId, article);
  }

  retryTask(item) {
    return this.startItem(item.statusId, item.index, null, item.rtName, item.rtId);
  }

  rememberFailure(job, error, index = job.index, manual = null, thumb = job.thumb) {
    const { statusId, user, rtName, rtId } = job;
    const key = StorageManager.historyKey(statusId, index);
    this.failures.set(key, { statusId, index, error, manual, thumb, user, rtName, rtId });
    if (this.failures.size > 50) this.failures.delete(this.failures.keys().next().value);
  }

  async handleDownloadClick(btn, statusId, index, retweeterName = 'unknown', retweeterId = 'unknown', article = null) {
    const key = StorageManager.historyKey(statusId, index);
    if (this.jobs.has(key)) {
      this.ui.showModal('tasks');
      return;
    }
    if (btn.classList.contains('loading')) return;
    // 已在历史中的按钮支持用户确认后重新下载，不再永久死锁
    if (btn.classList.contains('exist') || btn.classList.contains('completed')) {
      const msg = this.ui.lang.redownload_confirm || 'Download again?';
      if (!confirm(msg)) return;
    }
    const job = {
      controller: new AbortController(), converting: false, statusId, index,
      stage: 'reading', done: 0, rtName: retweeterName, rtId: retweeterId
    };
    job.previous = this.partial.get(key) || new Map();
    this.failures.delete(key);
    this.jobs.set(key, job);
    this.ui.updateTasks();
    this.ui.setButtonStatus(btn, 'loading', this.ui.lang.inProgress);
    try {
      await this.downloadPost(job, btn, statusId, index, retweeterName, retweeterId, article);
    } catch (e) {
      this.rememberFailure(job, 'ERROR');
      console.warn('[TXD] Download failed', e?.name);
      this.ui.setButtonStatus(btn, 'failed', this.ui.errorText('ERROR'));
      Utils.showToast(this.ui.errorText('ERROR'));
    } finally {
      delete btn.dataset.progress;
      this.jobs.delete(key);
      this.ui.updateTasks();
      if (btn.classList.contains('loading')) this.ui.setButtonStatus(btn, 'download', this.ui.lang.download);
    }
  }

  async downloadPost(job, btn, statusId, index, retweeterName, retweeterId, article) {

    const fail = (code, save = true) => {
      if (code === 'CANCELLED') {
        this.ui.setButtonStatus(btn, 'download', this.ui.lang.download);
        Utils.showToast(this.ui.errorText(code));
        return;
      }
      if (save) this.rememberFailure(job, code);
      const msg = this.ui.errorText(code);
      this.ui.setButtonStatus(btn, 'failed', msg);
      Utils.showToast(msg);
    };

    const { out, datetime, textLength, usedTags } = Utils.resolvePatternMeta(
      this.storage.filenamePattern || Config.defaultFilename
    );

    let tweet = null;
    let medias = [];
    let fromDomFallback = false;

    try {
      // Cancel this subscriber without aborting a shared lookup for another file.
      const signal = job.controller.signal;
      tweet = await new Promise((resolve, reject) => {
        const cancel = () => reject(signal.reason);
        signal.addEventListener('abort', cancel, { once: true });
        TwitterAPI.fetchTweetJson(statusId, this.storage)
          .finally(() => signal.removeEventListener('abort', cancel)).then(resolve, reject);
      });
      if (job.controller.signal.aborted) return fail('CANCELLED', false);
      medias = TweetUnwrapper.getMedias(tweet);
    } catch (e) {
      if (job.controller.signal.aborted) return fail('CANCELLED', false);
      // GraphQL 失败时，尝试纯图片 DOM 直取兜底
      medias = TwitterAPI.fallbackExtractPhotosFromDOM(article, statusId, index);
      if (!medias.length) {
        fail((e && e.code) || 'API_ERROR');
        return;
      }
      fromDomFallback = true;
    }

    const totalMediaCount = medias.length;
    if (!fromDomFallback && index) {
      const idx = parseInt(index, 10) - 1;
      medias = medias[idx] ? [medias[idx]] : [];
    }

    if (medias.length === 0) {
      fail('MEDIA_NOT_FOUND');
      return;
    }

    const userResult = tweet?.core?.user_results?.result || {};
    const rawUser = userResult.legacy || userResult.core || userResult;
    const userScreenName = rawUser.screen_name || rawUser.username || 'unknown';
    const userDisplayName = rawUser.name || 'unknown';

    // 按需计算标签：只对模板里实际用到的字段执行正则清洗与日期格式化
    const info = {
      'status-id': statusId,
      'user-id': userScreenName,
      'user-name': usedTags.has('user-name') ? Utils.sanitizeFilenamePart(userDisplayName) : userDisplayName,
      'fav-count': tweet?.legacy?.favorite_count || 0,
      'media-count': totalMediaCount,
      'rt-user-id': retweeterId || 'unknown'
    };
    if (usedTags.has('rt-user-name')) {
      info['rt-user-name'] = Utils.sanitizeFilenamePart(retweeterName);
    }
    if (tweet?.legacy?.created_at) {
      if (usedTags.has('date-time')) info['date-time'] = Utils.formatDate(tweet.legacy.created_at, datetime);
      if (usedTags.has('date-time-local')) info['date-time-local'] = Utils.formatDate(tweet.legacy.created_at, datetime, true);
    }
    if (usedTags.has('full-text') && tweet) {
      const fullTextRaw = TweetUnwrapper.getFullText(tweet);
      info['full-text'] = Utils.sanitizeFilenamePart(
        fullTextRaw.replace(Config.TCO_RE, '').replace(/\n+/g, '\n')
      ).substring(0, textLength);
    }

    job.total = medias.length;
    job.user = userDisplayName;
    job.stage = 'queued';
    if (medias[0]?.media_url_https) job.thumb = Utils.photoUrl(medias[0].media_url_https, 'small');
    this.ui.updateTasks();
    const results = await Promise.all(medias.map(async (media, i) => {
      const position = media.position || Number(index) || i + 1;
      const picked = TweetUnwrapper.pickMediaUrl(media, this.storage.videoQuality);
      if (!picked?.primary || picked.maybeHls) return { position, error: picked?.maybeHls ? 'HLS_NOT_SUPPORTED' : 'MEDIA_NOT_FOUND' };
      const { file, fileName, fileExt } = Utils.splitFileAndExt(picked.primary, media.type === 'photo' ? 'jpg' : 'mp4');
      const animatedGif = media.type === 'animated_gif' && this.storage.gifFormat === 'gif';
      const photoFormat = media.type === 'photo' && this.storage.photoFormat !== 'original' ? this.storage.photoFormat : null;
      const name = Utils.outputName({ out, usedTags }, {
        ...info, file, 'file-name': fileName, 'file-ext': animatedGif ? 'gif' : photoFormat || fileExt,
        'file-type': (media.type || 'photo').replace('animated_', '')
      }, position, medias.length > 1 || !!index || fromDomFallback, this.storage);
      const identity = JSON.stringify([position, media.media_key || media.id_str || picked.primary.split('?')[0], name]);
      if (job.previous.has(identity)) return { ...job.previous.get(identity), media, position, identity };
      const controller = job.controller;
      const result = await this.queue.add({
        url: picked.primary, urls: [picked.primary, ...picked.fallbacks], name, animatedGif, photoFormat,
        isVideo: picked.isVideo, signal: controller?.signal,
        onStart: () => { job.stage = 'working'; job.render?.(); },
        onProgress: percent => {
          job.converting = percent < 100;
          job.progress = percent;
          job.render?.();
          btn.dataset.progress = percent + '%';
          btn.title = this.ui.lang.encoding + ' ' + percent + '%';
          btn.setAttribute('aria-label', btn.title);
        }
      });
      if (animatedGif) {
        job.converting = false;
        delete btn.dataset.progress;
      }
      return { ...result, position, media, identity };
    }).map(promise => promise.finally(() => {
      job.done++;
      job.render?.();
    })));

    for (const r of results) {
      const id = StorageManager.historyKey(statusId, r.position);
      if (r.ok || r.submitted) this.failures.delete(id);
      else if (r.error !== 'CANCELLED') {
        const src = r.media?.media_url_https;
        this.rememberFailure(job, r.error || 'ERROR', r.position, r.manual, src && Utils.photoUrl(src, 'small'));
      }
    }
    const complete = results.filter(r => r.ok);
    const failed = results.filter(r => !r.ok && !r.submitted);
    const allConfirmed = complete.length === results.length && (!fromDomFallback || !!index);
    if (allConfirmed) {
      this.persistHistoryAfterDownload(statusId, index, userDisplayName, medias, tweet);
      this.ui.tryClickBookmark(article, statusId);
    } else {
      for (const item of complete) {
        this.persistHistoryAfterDownload(statusId, item.position, userDisplayName, [item.media], tweet);
        this.ui.syncButtonsByStatus(statusId, item.position, 'completed', this.ui.lang.completed);
      }
    }
    for (const item of results.filter(r => r.submitted)) {
      const single = !index && !fromDomFallback && results.length === 1;
      this.persistHistoryAfterDownload(statusId, single ? null : item.position, userDisplayName, [item.media], tweet, true);
    }
    const key = StorageManager.historyKey(statusId, index);
    this.partial.delete(key);
    if (failed.some(item => item.error !== 'CANCELLED') && failed.length < results.length) {
      this.partial.set(key, new Map(results.filter(r => r.ok || r.submitted)
        .map(r => [r.identity, { ok: r.ok, submitted: r.submitted }])));
      if (this.partial.size > 50) this.partial.delete(this.partial.keys().next().value);
    }
    if (index && !failed.length && this.partial.has(statusId)) {
      this.partial.get(statusId).set(results[0].identity, { ok: results[0].ok, submitted: results[0].submitted });
      if (![...this.failures.values()].some(f => f.statusId === statusId)) this.partial.delete(statusId);
    }
    const manual = failed.find(r => r.manual);
    if (failed.length) {
      const reason = failed.every(item => item.error === 'CANCELLED') ? 'CANCELLED'
        : failed.length < results.length ? 'PARTIAL' : failed[0].error || 'ERROR';
      fail(reason, false);
      if (this.partial.has(key)) this.ui.setButtonStatus(btn, 'failed', this.ui.lang.retry);
      if (manual) Utils.showToast(this.ui.errorText(reason), 10000, manual.manual, this.ui.lang.openLink);
      return;
    }
    const title = complete.length === results.length ? this.ui.lang.completed : this.ui.lang.started;
    const state = allConfirmed ? 'completed' : 'download';
    this.ui.setButtonStatus(btn, state, title);
    if (allConfirmed) this.ui.syncButtonsByStatus(statusId, index, state, title);
    else Utils.showToast(title);
  }

  persistHistoryAfterDownload(statusId, index, userName, medias, tweet, submitted = false) {
    if (!this.storage.saveHistoryFlag) return;
    const rawThumb = medias[0]?.media_url_https || '';
    const thumbUrl = rawThumb ? Utils.photoUrl(rawThumb, 'small') : '';
    this.storage.addHistory({
      id: StorageManager.historyKey(statusId, index),
      user: userName || '',
      handle: tweet?.core?.user_results?.result?.legacy?.screen_name ||
        tweet?.core?.user_results?.result?.core?.screen_name || '',
      type: medias.length > 1 ? 'Gallery' : (medias[0]?.type || 'photo').replace('animated_', ''),
      postTime: tweet?.legacy?.created_at ? new Date(tweet.legacy.created_at).getTime() : null,
      submitted, thumb: thumbUrl
    });
  }
}

new TwitterMediaDownloaderApp().init();
