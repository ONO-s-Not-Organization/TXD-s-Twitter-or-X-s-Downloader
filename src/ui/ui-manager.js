import { Panel } from './panel.js';
import styles from './style.css';
import { Config } from '../core/config.js';
import { language } from './language.js';
import { svgSymbols, svgUse } from './icons.js';
import { Utils } from '../core/utils.js';
import { StorageManager } from '../core/storage.js';

export class UIManager {
  constructor(app) {
    this.app = app;
    this.lang = this.getLang();
    this.historyBtn = null;
    this.bookmarkedIds = new Set();
    this._fabQuietUntil = 0;
    this._prevOverflow = '';
    this.watchedDialogs = new WeakSet();
  }

  injectCSS() {
    const modeClass = this.app.env.isMobile ? 'tmd-mobile' : 'tmd-desktop';
    document.documentElement.classList.add(modeClass);
    this.applyChromeTheme();
    window.matchMedia?.('(prefers-color-scheme: dark)')?.addEventListener?.('change', () => {
      if (this.app.storage.theme === 'auto') this.applyChromeTheme();
    });
    Utils.injectStyle(styles);
    if (!document.getElementById('tmd-svg-defs') && document.body) {
      document.body.insertAdjacentHTML('beforeend', svgSymbols);
    }
  }

  resolvedTheme() {
    const pref = this.app.storage.theme;
    if (pref === 'light' || pref === 'dark') return pref;
    try {
      if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) return 'dark';
    } catch (e) { /* ignore */ }
    try {
      const bg = getComputedStyle(document.documentElement).backgroundColor;
      const m = bg && bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
      if (!/rgba\([^)]*,\s*0\s*\)/.test(bg) && m && (+m[1] + +m[2] + +m[3]) / 3 < 80) return 'dark';
    } catch (e) { /* ignore */ }
    return 'light';
  }

  applyChromeTheme() {
    const dark = this.resolvedTheme() === 'dark';
    document.documentElement.classList.toggle('tmd-theme-dark', dark);
    document.documentElement.classList.toggle('tmd-theme-light', !dark);
  }

  setButtonStatus(btn, css, title) {
    if (css) {
      btn.classList.remove('download', 'completed', 'exist', 'loading', 'failed');
      btn.classList.add(css);
      btn.setAttribute('aria-busy', String(css === 'loading'));
    }
    if (title) {
      btn.title = title;
      btn.setAttribute('aria-label', title);
    }
  }

  // 同步页面上所有匹配同一推文（或单张索引）的下载按钮状态
  syncButtonsByStatus(statusId, index = null, css = 'completed', title = null) {
    const selector = index
      ? `.tmd-down[data-tmd-btn-id="${statusId}"][data-tmd-idx="${index}"]`
      : `.tmd-down[data-tmd-btn-id="${statusId}"]`;
    document.querySelectorAll(selector).forEach(el => {
      if (el.classList.contains('loading')) return;
      this.setButtonStatus(el, css, title || this.lang.completed);
    });
  }

  refreshAllButtonsFromStorage() {
    document.querySelectorAll('.tmd-down[data-tmd-btn-id]').forEach(el => {
      if (el.classList.contains('loading')) return;
      const statusId = el.dataset.tmdBtnId;
      const idx = el.dataset.tmdIdx || null;
      const { css, title } = this.downloadBtnState(statusId, idx);
      this.setButtonStatus(el, css, title);
    });
  }

  errorText(code) {
    const map = this.lang.errors || {};
    return map[code] || code || (map.ERROR || 'ERROR');
  }

  getLang() {
    const pref = this.app.storage.lang;
    if (pref !== 'auto' && language[pref]) return language[pref];
    const code = Utils.resolveLangCode(document.documentElement?.lang);
    return language[code] || language.en;
  }

  tryClickBookmark(article, status_id) {
    if (!this.app.storage.autoBookmarkFlag || !article?.isConnected ||
      !article.matches('article') || this.findPrimaryStatusId(article) !== status_id) return;
    if (status_id && this.bookmarkedIds.has(status_id)) return;
    const bookmarkBtn = article.querySelector('button[data-testid="bookmark"]');
    if (bookmarkBtn) {
      bookmarkBtn.click();
      if (status_id) this.bookmarkedIds.add(status_id);
    }
  }

  downloadBtnState(statusId, index = null) {
    const exist = this.app.storage.isDownloaded(statusId, index);
    return {
      css: exist ? 'exist' : 'download',
      title: exist ? this.lang.completed : this.lang.download
    };
  }

  createMediaDownloadBtn(extraClass, statusCss, title) {
    const btnDown = document.createElement('button');
    btnDown.type = 'button';
    btnDown.innerHTML = `<div><div><svg viewBox="0 0 24 24" style="width: 18px; height: 18px;">${svgUse}</svg></div></div>`;
    btnDown.classList.add('tmd-down', extraClass);
    this.setButtonStatus(btnDown, statusCss, title);
    return btnDown;
  }

  wireDownloadBtn(btn, { statusId, index = null, link = null, article = null, retweeterName = 'unknown', retweeterId = 'unknown' }) {
    btn.dataset.tmdBtnId = statusId;
    if (index != null) btn.dataset.tmdIdx = String(index);
    // X can reuse the same element for a different post or media position.
    const current = () => {
      if (!btn.isConnected) return false;
      if (link) {
        if (!link.isConnected || !btn.parentElement?.contains(link)) return false;
        if (this.extractStatusId(link.href) !== statusId) return false;
        if (index != null) return link.parentElement === btn.parentElement && this.extractMediaIndex(link.href) === index;
        return btn.parentElement.querySelector('a[href*="/status/"]') === link;
      }
      return !article?.matches('article') || this.findPrimaryStatusId(article) === statusId;
    };
    let suppressClick = false;
    if (index == null) {
      const choose = () => {
        if (!current()) return;
        this.showModal(null, [statusId, article, retweeterName, retweeterId]);
      };
      let timer;
      const stop = () => clearTimeout(timer);
      btn.oncontextmenu = e => {
        e.preventDefault();
        e.stopPropagation();
        stop();
        choose();
      };
      btn.onpointerdown = e => {
        stop();
        suppressClick = false;
        if (e.pointerType !== 'touch') return;
        timer = setTimeout(() => { suppressClick = true; choose(); }, 520);
      };
      btn.onpointerup = btn.onpointercancel = btn.onpointerleave = stop;
      btn.onkeydown = e => {
        if (e.key === 'Enter' && e.shiftKey) {
          e.preventDefault();
          choose();
        }
      };
    }
    btn.onclick = e => {
      e.preventDefault();
      e.stopPropagation();
      if (suppressClick) { suppressClick = false; return; }
      if (!current()) {
        const host = btn.parentElement;
        btn.remove();
        if (article?.matches('article')) this.addButtonsToArticle(article);
        else if (article) this.addLightboxButtons(article);
        else if (host) this.addButtonsToMediaList([host]);
        return;
      }
      this.app.handleDownloadClick(btn, statusId, index, retweeterName, retweeterId, article);
    };
  }

  attachImgOverlay(link, article, retweeterName, retweeterId) {
    const parent = link.parentElement;
    const statusId = this.extractStatusId(link.href);
    const index = this.extractMediaIndex(link.href);
    if (!parent || !statusId || !index) return;
    const old = parent.querySelector(':scope > .tmd-img');
    if (old) {
      if (old._tmdLink === link && old.dataset.tmdBtnId === statusId && old.dataset.tmdIdx === index) return;
      if (old._tmdLink !== link && old._tmdLink?.parentElement === parent) return;
      old.remove();
    }
    parent.style.position = 'relative';
    const { css, title } = this.downloadBtnState(statusId, index);
    const btn = this.createMediaDownloadBtn('tmd-img', css, title);
    parent.appendChild(btn);
    btn._tmdLink = link;
    this.wireDownloadBtn(btn, { statusId, index, link, article, retweeterName, retweeterId });
  }

  cleanOverlays(root) {
    for (const btn of root.querySelectorAll('.tmd-img')) {
      const link = btn._tmdLink;
      if (!link || link.parentElement !== btn.parentElement ||
          this.extractStatusId(link.href) !== btn.dataset.tmdBtnId ||
          this.extractMediaIndex(link.href) !== btn.dataset.tmdIdx) btn.remove();
    }
  }

  async confirmClearHistory() {
    const msg = (this.lang.dialog && this.lang.dialog.clear_confirm) || 'Clear all?';
    if (!confirm(msg)) return false;
    await this.app.storage.clearHistory();
    this.refreshAllButtonsFromStorage();
    return true;
  }

  setFabVisible(show) {
    if (this.historyBtn) this.historyBtn.classList.toggle('tmd-fab-hidden', !show);
  }

  closeModal(wrapper) {
    this.panel = null;
    for (const job of this.app.jobs.values()) job.render = null;
    this._fabQuietUntil = Date.now() + 120;
    this.setFabVisible(true);
    if (wrapper?.open) wrapper.close?.();
    (wrapper?.opener?.isConnected ? wrapper.opener : this.historyBtn)?.focus({ preventScroll: true });
    document.documentElement.style.overflow = this._prevOverflow;
    if (wrapper && wrapper.parentNode) wrapper.remove();
  }

  fabIsQuiet() {
    return Date.now() < this._fabQuietUntil;
  }

  clampFabPos(x, y) {
    const size = 48;
    const maxX = Math.max(0, window.innerWidth - size);
    const maxY = Math.max(0, window.innerHeight - size);
    return {
      x: Math.min(maxX, Math.max(0, x)),
      y: Math.min(maxY, Math.max(0, y))
    };
  }

  applyFabPosition() {
    const btn = this.historyBtn;
    if (!btn || !this.app.env.isMobile) return;
    const pos = this.app.storage.fabPos;
    if (!pos) return;
    const { x, y } = this.clampFabPos(pos.x, pos.y);
    btn.style.left = x + 'px';
    btn.style.top = y + 'px';
    btn.style.right = 'auto';
    btn.style.bottom = 'auto';
  }

  bindFabDrag(btn) {
    if (!this.app.env.isMobile) {
      btn.onclick = () => { if (!this.fabIsQuiet()) this.showModal(); };
      return;
    }
    let startX = 0, startY = 0, origX = 0, origY = 0, dragged = false;
    btn.onclick = () => {
      if (!dragged && !this.fabIsQuiet()) this.showModal();
      dragged = false;
    };
    const threshold = 8;
    btn.addEventListener('pointerdown', e => {
      if (e.button != null && e.button !== 0) return;
      const rect = btn.getBoundingClientRect();
      startX = e.clientX; startY = e.clientY;
      origX = rect.left; origY = rect.top;
      dragged = false;
      try { btn.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      const move = ev => {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        if (!dragged && (dx * dx + dy * dy) < threshold * threshold) return;
        dragged = true;
        const { x, y } = this.clampFabPos(origX + dx, origY + dy);
        btn.style.left = x + 'px';
        btn.style.top = y + 'px';
        btn.style.right = 'auto';
        btn.style.bottom = 'auto';
      };
      const up = () => {
        btn.removeEventListener('pointermove', move);
        btn.removeEventListener('pointerup', up);
        btn.removeEventListener('pointercancel', up);
        if (dragged) {
          this.app.storage.setSetting('tmd_fab_pos', {
            x: parseFloat(btn.style.left),
            y: parseFloat(btn.style.top)
          });
        }
      };
      btn.addEventListener('pointermove', move);
      btn.addEventListener('pointerup', up);
      btn.addEventListener('pointercancel', up);
    });
  }

  bindSheetClose(dialog, close) {
    if (!this.app.env.isMobile) return;
    const targets = [dialog.querySelector('.tmd-sheet-handle'), dialog.querySelector('.tmd-modal-header')];
    targets.forEach(el => {
      if (!el) return;
      el.addEventListener('pointerdown', e => {
        if (e.target.closest('button,select,input,a')) return;
        const y0 = e.clientY;
        try { el.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
        const move = ev => {
          if (ev.clientY - y0 > 80) {
            cleanup();
            close();
          }
        };
        const cleanup = () => {
          el.removeEventListener('pointermove', move);
          el.removeEventListener('pointerup', cleanup);
          el.removeEventListener('pointercancel', cleanup);
        };
        el.addEventListener('pointermove', move);
        el.addEventListener('pointerup', cleanup);
        el.addEventListener('pointercancel', cleanup);
      });
    });
  }

  fillSelect(select, items, current) {
    items.forEach(({ val, txt }) => {
      const opt = Utils.$el(select, 'option', '', txt);
      opt.value = String(val);
      if (current === val || String(current) === String(val)) opt.selected = true;
    });
  }

  createLangSelect(wrapper, getView, extraClass = '') {
    const select = document.createElement('select');
    select.className = `tmd-lang-select ${extraClass}`.trim();
    this.fillSelect(select, [
      { val: 'auto', txt: 'Auto' },
      { val: 'en', txt: 'English' },
      { val: 'zh', txt: '简体中文' }
    ], this.app.storage.lang);
    select.setAttribute('aria-label', this.lang.language);
    select.onchange = async () => {
      await this.app.storage.setSetting('tmd_lang', select.value);
      this.closeModal(wrapper);
      this.showModal(getView());
      this.historyBtn.title = this.lang.panel.center;
      this.historyBtn.setAttribute('aria-label', this.historyBtn.title);
    };
    return select;
  }

  renderHistoryUI() {
    this.historyBtn = document.createElement('button');
    this.historyBtn.type = 'button';
    this.historyBtn.title = this.lang.panel.center;
    this.historyBtn.setAttribute('aria-label', this.historyBtn.title);
    this.historyBtn.classList.add('tmd-history-btn');
    Utils.$el(this.historyBtn, 'span', 'tmd-fab-icon');
    document.body.appendChild(this.historyBtn);
    this.applyFabPosition();
    this.bindFabDrag(this.historyBtn);
  }

  formatDt(ts) {
    if (!ts) return this.lang.unknown_date || 'Unknown Date';
    return Utils.formatDate(ts, 'YYYY/MM/DD hh:mm', true);
  }

  updateTasks() {
    const total = this.app.jobs.size + this.app.failures.size;
    if (total) this.historyBtn.dataset.count = total;
    else delete this.historyBtn.dataset.count;
    this.panel?.refresh();
  }

  showModal(startView, choice) {
    if (this.panel) return;
    this.setFabVisible(false);
    this._prevOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    const panel = this.panel = new Panel(this);
    if (choice) panel.picker(...choice);
    else panel.show(startView || (this.app.jobs.size || this.app.failures.size ? 'tasks' : 'history'));
  }

  bindSettings(dialogLang, wrapper, { prefs: format, naming, appearance, advance }) {
    const isMobile = this.app.env.isMobile;
    const t = this.lang.panel;
    const storage = this.app.storage;
    const option = (parent, key, label, text, changed) => {
      const [field, , choices] = StorageManager.fields[key];
      const row = Utils.$el(parent, 'label', 'tmd-option-row');
      Utils.$el(row, 'span', 'tmd-pattern-label', label);
      const select = Utils.$el(row, 'select', 'tmd-option-select');
      select.name = key;
      this.fillSelect(select, choices.map(val => ({ val, txt: text(val) })), storage[field]);
      select.onchange = () => {
        storage.setSetting(key, select.value);
        changed?.();
      };
    };
    const preview = () => updatePreview();
    option(format, 'photo_format', dialogLang.photo_format,
      v => v === 'original' ? dialogLang.original : v.toUpperCase(), preview);
    option(format, 'video_quality', t.quality, v => t[v]);
    option(format, 'gif_format', dialogLang.gif_format, v => v.toUpperCase(), preview);
    option(naming, 'index_width', dialogLang.index_width,
      v => v ? '1'.padStart(v, '0') : dialogLang.no_padding, preview);

    const top = Utils.$el(format, 'div', 'tmd-settings-top');
    for (const key of ['save_history', 'auto_bookmark']) {
      const label = Utils.$el(top, 'label', 'tmd-checkbox-label');
      const input = Utils.$el(label, 'input');
      input.type = 'checkbox';
      input.checked = storage[StorageManager.fields[key][0]];
      Utils.$el(label, 'span', '', dialogLang[key]);
      input.onchange = () => storage.setSetting(key, input.checked);
    }
    const langRow = Utils.$el(appearance, 'label', 'tmd-option-row');
    Utils.$el(langRow, 'span', '', this.lang.language);
    langRow.appendChild(this.createLangSelect(wrapper, () => 'settings', 'tmd-option-select'));
    option(appearance, 'tmd_theme', this.lang.toggle_theme, v => this.lang['theme_' + v], () => this.applyChromeTheme());
    if (!isMobile) {
      const label = Utils.$el(appearance, 'label', 'tmd-option-row');
      Utils.$el(label, 'span', '', dialogLang.shortcut);
      const enabled = Utils.$el(label, 'input');
      enabled.type = 'checkbox';
      enabled.checked = storage.shortcutEnabled;
      const row = Utils.$el(appearance, 'label', 'tmd-option-row');
      Utils.$el(row, 'span', '', t.key);
      const shortcut = Utils.$el(row, 'input', 'tmd-shortcut-input');
      shortcut.maxLength = 1;
      shortcut.value = storage.shortcutKey;
      row.hidden = !enabled.checked;
      enabled.onchange = () => {
        row.hidden = !enabled.checked;
        storage.setSetting('shortcut_enabled', enabled.checked);
      };
      shortcut.oninput = () => { shortcut.value = shortcut.value.toUpperCase(); };
      shortcut.onchange = () => {
        shortcut.value = shortcut.value.trim() || 'D';
        storage.setSetting('shortcut_key', shortcut.value);
      };
    }
    option(advance, 'history_limit', dialogLang.history_limit, v => v ? String(v) : dialogLang.history_unlimited,
      () => this.refreshAllButtonsFromStorage());
    if (!isMobile) option(advance, 'download_timeout', dialogLang.download_timeout, v => dialogLang['timeout_' + v / 1000 + 's']);

    const presets = [
      [t.defaultName, Config.defaultFilename],
      [t.byDate, '{date-time-local:YYYY-MM-DD}_{user-id}_{status-id}'],
      [t.byAuthor, '@{user-id}_{status-id}_{index}'],
      [t.originalName, '{file-name}']
    ];
    const presetRow = Utils.$el(naming, 'label', 'tmd-option-row');
    Utils.$el(presetRow, 'span', '', t.presets);
    const presetsBox = Utils.$el(presetRow, 'select', 'tmd-option-select');
    presetsBox.name = 'presets';
    for (const [text, value] of [...presets, [t.custom,'']]) presetsBox.add(new Option(text, value));
    presetsBox.onchange = () => {
      if (presetsBox.value) {
        patternInput.value = presetsBox.value;
        persistPattern();
        updatePreview();
      } else patternInput.focus();
    };
    const editor = Utils.$el(naming, 'div', 'tx-editor');
    const patternHeader = Utils.$el(editor, 'div', 'tmd-pattern-header tmd-pattern-block');
    Utils.$el(patternHeader, 'label', 'tmd-pattern-label', dialogLang.pattern || 'File Pattern');
    const resetBtn = Utils.$el(patternHeader, 'button', 'tmd-btn-reset', dialogLang.reset || '(Reset)');

    const patternInput = Utils.$el(editor, 'textarea', 'tmd-textarea');
    patternInput.setAttribute('aria-label', dialogLang.pattern);
    const tagContainer = Utils.$el(editor, 'div', 'tmd-tag-container');
    const details = Utils.$el(editor, 'details', 'tmd-tag-details');
    Utils.$el(details, 'summary', '', t.moreTags);
    const other = Utils.$el(details, 'div', 'tmd-tag-container');

    const tagsDict = dialogLang.tags || {};
    const persistPattern = () => {
      const val = patternInput.value.trim();
      if (!val) return;
      this.app.storage.setSetting('filename', val);
    };
    const debouncedPersist = Utils.debounce(persistPattern, 300);

    Object.keys(tagsDict).forEach(tagText => {
      const common = ['{user-id}', '{status-id}', '{date-time-local}', '{index}'].includes(tagText);
      const tagBtn = Utils.$el(common ? tagContainer : other, 'button', 'tmd-available-tag', tagsDict[tagText]);
      tagBtn.onclick = () => {
        const start = patternInput.selectionStart || 0;
        const end = patternInput.selectionEnd || 0;
        const val = patternInput.value || '';
        patternInput.value = val.substring(0, start) + tagText + val.substring(end);
        patternInput.selectionStart = patternInput.selectionEnd = start + tagText.length;
        patternInput.focus();
        updatePreview();
        debouncedPersist();
      };
    });

    Utils.$el(details, 'div', 'tmd-pattern-hint', dialogLang.pattern_hint || '');
    Utils.$el(editor, 'div', 'tmd-pattern-label tmd-preview-label', dialogLang.preview || 'Preview:');
    const previewBox = Utils.$el(editor, 'div', 'tmd-preview-box');
    const previewError = Utils.$el(editor, 'div', 'tmd-preview-error', dialogLang.empty_pattern || 'Empty');
    previewBox.setAttribute('aria-live', 'polite');

    const updatePreview = () => {
      const val = patternInput.value.trim();
      if (!val) {
        previewError.style.display = 'block';
        previewBox.style.display = 'none';
        presetsBox.value = '';
        return;
      }
      previewError.style.display = 'none';
      previewBox.style.display = 'block';
      presetsBox.value = presets.some(([, value]) => val === value) ? val : '';

      const mockInfo = {
        'status-id': '123456', 'user-name': 'Lin', 'user-id': 'lin',
        'rt-user-name': 'Kai', 'rt-user-id': 'kai',
        'fav-count': '325', 'file-type': 'photo', 'file-name': 'original_pic',
        'media-count': '7', 'index': storage.formatIndex(1)
      };

      const { out, datetime, textLength, usedTags } = Utils.resolvePatternMeta(val);
      mockInfo['date-time'] = Utils.formatDate(Date.now(), datetime);
      mockInfo['date-time-local'] = Utils.formatDate(Date.now(), datetime, true);
      mockInfo['full-text'] = 'Full Text'.substring(0, textLength);

      const literalExt = storage.photoFormat === 'original' ? 'jpg' : storage.photoFormat;
      previewBox.textContent = Utils.outputName({ out, usedTags }, { ...mockInfo, 'file-ext': literalExt }, 1, true, storage);
    };

    resetBtn.onclick = () => {
      patternInput.value = Config.defaultFilename;
      updatePreview();
      persistPattern();
    };

    patternInput.addEventListener('input', () => {
      updatePreview();
      debouncedPersist();
    });
    patternInput.addEventListener('blur', () => {
      debouncedPersist.cancel();
      persistPattern();
    });

    patternInput.value = this.app.storage.filenamePattern || Config.defaultFilename;
    updatePreview();

  }

  extractStatusId(href) {
    if (!href) return null;
    return href.match(/\/status\/(\d+)(?:[/?#]|$)/)?.[1] || null;
  }

  extractMediaIndex(href) {
    const m = (href || '').match(Config.STATUS_MEDIA_INDEX_RE);
    return m ? m[1] : null;
  }

  findPrimaryStatusId(article) {
    // 优先取时间戳所在的推文链接，避免误抓引用推或正文里的 /status/ 链接
    const timeLink = article.querySelector('time')?.closest('a[href*="/status/"]');
    if (timeLink) return this.extractStatusId(timeLink.href);
    const anyLink = article.querySelector('a[href*="/status/"]');
    return anyLink ? this.extractStatusId(anyLink.href) : null;
  }

  addButtonsToArticle(article) {
    if (!article) return;

    const statusId = this.findPrimaryStatusId(article);
    const boundId = article.dataset.tmdStatus;
    if (boundId && boundId !== statusId) {
      article.querySelectorAll('.tmd-down').forEach(el => el.remove());
      delete article.dataset.tmdStatus;
    }
    this.cleanOverlays(article);
    if (!statusId) return;

    let retweeterName = '';
    let retweeterId = '';

    // 移除易误判投票/加载条的 div[role="progressbar"]，补上 a[href*="/video/"]
    const media = article.querySelector(
      'a[href*="/photo/1"],a[href*="/video/"],button[data-testid="playButton"],a[href="/settings/content_you_see"],div.media-image-container,div.media-preview-container,div[data-testid="videoPlayer"]'
    );
    if (media) {
      const socialContext = article.querySelector('[data-testid="socialContext"]');
      if (socialContext) {
        const rawText = socialContext.textContent.trim();
        const lastSpaceIndex = rawText.lastIndexOf(' ');
        retweeterName = lastSpaceIndex !== -1 ? rawText.substring(0, lastSpaceIndex).trim() : rawText;
        const href = socialContext.closest('a')?.getAttribute('href');
        retweeterId = href ? href.split(/[?#]/)[0].replace(/^\/+/, '') : '';
      }

      const hasToolbar = article.querySelector('.tmd-down:not(.tmd-img):not(.tmd-media)');
      const group = article.querySelector('div[role="group"]:last-of-type, ul.tweet-actions, ul.tweet-detail-actions');
      if (!hasToolbar && group) {
        const slot = group.querySelector(':scope > div:last-child') || group.lastElementChild;
        if (slot) {
          const { css, title } = this.downloadBtnState(statusId);
          const btnDown = this.createMediaDownloadBtn('tmd-inline', css, title);
          group.appendChild(btnDown);
          this.wireDownloadBtn(btnDown, {
            statusId, article, retweeterName, retweeterId
          });
          article.dataset.tmdStatus = statusId;
        }
      }
    }

    const imgs = article.querySelectorAll('a[href*="/photo/"], a[href*="/video/"]');
    if (imgs.length > 1) {
      imgs.forEach(img => {
        this.attachImgOverlay(img, article, retweeterName, retweeterId);
        article.dataset.tmdStatus = statusId;
      });
    }
  }

  isDialogish(node) {
    if (!node || node.nodeType !== 1) return false;
    if (node.classList && (node.classList.contains('tmd-modal-wrapper') || node.classList.contains('tmd-toast'))) return false;
    if (node.getAttribute && node.getAttribute('role') === 'dialog') return true;
    if (node.closest && node.closest('[role="dialog"]')) return true;
    return !!(node.querySelector && node.querySelector('[role="dialog"]'));
  }

  addLightboxButtons(root) {
    if (!root || !root.querySelectorAll) return;
    const dialogs = new Set();
    if (root.getAttribute && root.getAttribute('role') === 'dialog') dialogs.add(root);
    if (root.closest) {
      const d = root.closest('[role="dialog"]');
      if (d) dialogs.add(d);
    }
    root.querySelectorAll('[role="dialog"]').forEach(d => dialogs.add(d));
    dialogs.forEach(dialog => {
      this.cleanOverlays(dialog);
      if (!this.watchedDialogs.has(dialog)) {
        this.watchedDialogs.add(dialog);
        // Lightboxes may live outside the observed timeline root.
        const observer = new MutationObserver(records => {
          for (const { target } of records) {
            if (!target.matches('a') || !target.parentElement) continue;
            this.cleanOverlays(target.parentElement);
            this.attachImgOverlay(target, dialog);
          }
        });
        observer.observe(dialog, { attributes: true, attributeFilter: ['href'], subtree: true });
      }
      dialog.querySelectorAll('article').forEach(a => this.addButtonsToArticle(a));
      const items = dialog.querySelectorAll(Config.MEDIA_TILE);
      if (items.length) this.addButtonsToMediaList(Array.from(items));
      dialog.querySelectorAll('a[href*="/status/"][href*="/photo/"], a[href*="/status/"][href*="/video/"]').forEach(a => {
        this.attachImgOverlay(a, dialog);
      });
    });
  }

  addButtonsToMediaList(listitems) {
    listitems.forEach(li => {
      const existing = li.querySelector(':scope > .tmd-media');
      const link = li.querySelector('a[href*="/status/"]');
      const statusId = !li.closest('article') && !li.querySelector('article') && link
        ? this.extractStatusId(link.href) : null;
      if (statusId && existing?.dataset.tmdBtnId === statusId && existing._tmdLink === link && existing.onclick) return;
      existing?.remove();
      if (!statusId) return;

      const { css, title } = this.downloadBtnState(statusId);
      const btnDown = this.createMediaDownloadBtn('tmd-media', css, title);
      li.appendChild(btnDown);
      btnDown._tmdLink = link;
      this.wireDownloadBtn(btnDown, { statusId, link });
    });
  }
}
