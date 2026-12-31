import styles from './style.css';
import { Config } from '../core/config.js';
import { language } from './language.js';
import { svgSymbols, svgUse, icon_svg } from './icons.js';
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

  themeIcon(pref) {
    if (pref === 'auto') return icon_svg.auto;
    return pref === 'dark' ? icon_svg.moon : icon_svg.sun;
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

  wireDownloadBtn(btn, { statusId, index = null, article = null, retweeterName = 'unknown', retweeterId = 'unknown' }) {
    btn.dataset.tmdBtnId = statusId;
    if (index != null) btn.dataset.tmdIdx = String(index);
    btn.onclick = e => {
      e.preventDefault();
      e.stopPropagation();
      if (article?.matches('article') && this.findPrimaryStatusId(article) !== statusId) {
        this.addButtonsToArticle(article);
        return;
      }
      this.app.handleDownloadClick(btn, statusId, index, retweeterName, retweeterId, article);
    };
  }

  attachImgOverlay(parent, statusId, index, article, retweeterName, retweeterId) {
    parent.style.position = 'relative';
    const { css, title } = this.downloadBtnState(statusId, index);
    const btn = this.createMediaDownloadBtn('tmd-img', css, title);
    parent.appendChild(btn);
    this.wireDownloadBtn(btn, { statusId, index, article, retweeterName, retweeterId });
  }

  async confirmClearHistory() {
    const msg = (this.lang.dialog && this.lang.dialog.clear_confirm) || 'Clear all?';
    if (!confirm(msg)) return false;
    await this.app.storage.clearHistory();
    this.refreshAllButtonsFromStorage();
    return true;
  }

  bindHistoryItemActions(goBtn, delBtn, item, rowEl, onDeleted) {
    const baseId = StorageManager.baseStatusId(item.id);
    if (goBtn) {
      goBtn.onclick = () => window.open(`https://x.com/i/status/${baseId}`, '_blank');
    }
    delBtn.onclick = async () => {
      const msg = (this.lang.dialog && this.lang.dialog.del_confirm) || 'Delete this record?';
      if (!confirm(msg)) return;
      await this.app.storage.removeHistory(item.id);
      if (rowEl && rowEl.parentNode) rowEl.remove();
      this.refreshAllButtonsFromStorage();
      onDeleted && onDeleted();
    };
  }

  setFabVisible(show) {
    if (this.historyBtn) this.historyBtn.classList.toggle('tmd-fab-hidden', !show);
  }

  closeModal(wrapper) {
    this.refreshJobs = null;
    for (const job of this.app.jobs.values()) job.row = null;
    this._fabQuietUntil = Date.now() + 400;
    this.setFabVisible(true);
    if (wrapper?.open) wrapper.close?.();
    this.historyBtn?.focus({ preventScroll: true });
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
    select.onchange = async () => {
      await this.app.storage.setSetting('tmd_lang', select.value);
      this.closeModal(wrapper);
      this.showModal(getView());
    };
    return select;
  }

  renderHistoryUI() {
    this.historyBtn = document.createElement('button');
    this.historyBtn.type = 'button';
    this.historyBtn.title = this.lang.history;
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

  showModal(startView = 'history') {
    this.lang = this.getLang();
    let currentView = startView;
    const dialogLang = this.lang.dialog || {};

    this.historyBtn?.blur();
    this.setFabVisible(false);
    this._prevOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';

    const shell = this.createModalShell(dialogLang, () => currentView);
    const { wrapper, titleEl, backBtn, settingsBtn, clearBtn, historyContainer, settingsContainer } = shell;

    const updateView = () => {
      if (currentView === 'history') {
        this.renderHistoryView(historyContainer, titleEl, backBtn, settingsBtn, clearBtn, settingsContainer, updateView);
      } else {
        if (!settingsContainer.firstElementChild) this.bindFilenamePatternUI(settingsContainer, dialogLang, wrapper);
        titleEl.textContent = dialogLang.title || 'Settings';
        backBtn.style.display = 'flex';
        settingsBtn.style.display = 'none';
        clearBtn.style.display = 'none';
        historyContainer.style.display = 'none';
        settingsContainer.style.display = 'block';
      }
    };

    this.refreshJobs = () => { if (currentView === 'history' && wrapper.isConnected) updateView(); };
    clearBtn.onclick = async () => {
      if (await this.confirmClearHistory()) updateView();
    };

    settingsBtn.onclick = () => { currentView = 'settings'; updateView(); };
    backBtn.onclick = () => { currentView = 'history'; updateView(); };
    updateView();
  }

  createModalShell(dialogLang, getView) {
    const isMobile = this.app.env.isMobile;
    const wrapper = Utils.$el(document.body, 'dialog', 'tmd-modal-wrapper');
    const close = () => this.closeModal(wrapper);
    let backdropPressed = false;
    wrapper.addEventListener('pointerdown', e => { backdropPressed = e.target === wrapper; });
    wrapper.addEventListener('click', e => { if (backdropPressed && e.target === wrapper) close(); });
    wrapper.addEventListener('cancel', e => { e.preventDefault(); close(); });
    wrapper.setAttribute('aria-labelledby', 'tmd-panel-title');
    if (typeof wrapper.showModal === 'function') wrapper.showModal();
    else wrapper.setAttribute('open', '');

    const dialog = Utils.$el(wrapper, 'div', 'tmd-modal-dialog');
    Utils.$el(dialog, 'div', 'tmd-sheet-handle');

    const header = Utils.$el(dialog, 'div', 'tmd-modal-header');
    const headerLeft = Utils.$el(header, 'div', 'tmd-modal-header-left');
    const backBtn = Utils.$el(headerLeft, 'button', 'tmd-icon-btn', null, icon_svg.back);
    backBtn.type = 'button';
    const titleEl = Utils.$el(headerLeft, 'h3', 'tmd-modal-title', '');
    titleEl.id = 'tmd-panel-title';
    backBtn.setAttribute('aria-label', this.lang.history);
    const headerActions = Utils.$el(header, 'div', 'tmd-modal-actions');

    if (!isMobile) {
      headerActions.appendChild(this.createLangSelect(wrapper, getView));

      const themeBtn = Utils.$el(headerActions, 'button', 'tmd-icon-btn', null, this.themeIcon(this.app.storage.theme));
      themeBtn.type = 'button';
      themeBtn.title = this.lang.toggle_theme || 'Theme';
      themeBtn.onclick = async () => {
        const order = { auto: 'light', light: 'dark', dark: 'auto' };
        const newTheme = order[this.app.storage.theme] || 'auto';
        await this.app.storage.setSetting('tmd_theme', newTheme);
        this.applyChromeTheme();
        themeBtn.innerHTML = this.themeIcon(newTheme);
      };
    }

    const settingsBtn = Utils.$el(headerActions, 'button', 'tmd-icon-btn', null, icon_svg.settings);
    settingsBtn.type = 'button';
    settingsBtn.title = this.lang.settings || 'Settings';

    const clearBtn = Utils.$el(headerActions, 'button', 'tmd-icon-btn danger', null, icon_svg.clear);
    clearBtn.type = 'button';
    clearBtn.title = dialogLang.clear_history || 'Clear History';

    const closeBtn = Utils.$el(headerActions, 'button', 'tmd-icon-btn', null, icon_svg.close);
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', dialogLang.close);
    closeBtn.onclick = close;

    const historyContainer = Utils.$el(dialog, 'div', 'tmd-modal-content');
    const settingsContainer = Utils.$el(dialog, 'div', 'tmd-modal-settings');

    this.bindSheetClose(dialog, close);
    return { wrapper, titleEl, backBtn, settingsBtn, clearBtn, historyContainer, settingsContainer };
  }

  mountPagedList(historyContainer, items, listParent, renderItem) {
    const moreBtn = Utils.$el(historyContainer, 'button', 'tmd-load-more', this.lang.load_more || 'Load more');
    moreBtn.type = 'button';
    let shown = 0;
    const append = () => {
      const next = Math.min(shown + Config.PAGE_SIZE, items.length);
      const frag = document.createDocumentFragment();
      for (let i = shown; i < next; i++) renderItem(frag, items[i]);
      listParent.appendChild(frag);
      shown = next;
      moreBtn.style.display = shown < items.length ? 'block' : 'none';
    };
    moreBtn.onclick = append;
    append();
  }

  createLazyThumb(parent, rawThumb) {
    const url = Utils.expandThumb(rawThumb);
    if (!url) return null;
    const img = Utils.$el(parent, 'img', 'tmd-thumb');
    img.loading = 'lazy';
    img.decoding = 'async';
    img.src = url;
    return img;
  }

  renderProgress(job) {
    const { label, cancel } = job.row;
    label.textContent = (job.converting ? this.lang.encoding + ' ' + job.progress + '%' : this.lang.inProgress)
      + ' · ' + job.statusId + (job.index ? ' #' + job.index : '');
    cancel.hidden = !job.converting;
  }

  renderHistoryView(historyContainer, titleEl, backBtn, settingsBtn, clearBtn, settingsContainer, updateView) {
    const updateTitle = () => {
      titleEl.textContent = `${this.lang.history || 'History'} (${this.app.storage.history.length})`;
    };
    updateTitle();
    backBtn.style.display = 'none';
    settingsBtn.style.display = 'flex';
    clearBtn.style.display = 'flex';
    historyContainer.style.display = 'block';
    settingsContainer.style.display = 'none';
    historyContainer.textContent = '';

    for (const job of this.app.jobs.values()) {
      const row = Utils.$el(historyContainer, 'div', 'tmd-options tmd-option-row');
      const label = Utils.$el(row, 'span');
      const cancel = Utils.$el(row, 'button', 'tmd-action-btn', this.lang.cancel);
      cancel.onclick = () => { job.controller.abort(); cancel.disabled = true; };
      job.row = { label, cancel };
      this.renderProgress(job);
    }
    if (this.app.storage.history.length === 0) {
      if (this.app.jobs.size) return;
      Utils.$el(historyContainer, 'p', 'tmd-empty-text', this.lang.empty || 'Empty');
      return;
    }

    const onDeleted = () => {
      updateTitle();
      if (this.app.storage.history.length === 0) updateView();
    };

    const tableLang = this.lang.table || {};
    const items = [...this.app.storage.history].reverse();
    const describe = item => (item.type || '-') + (item.submitted ? ' · ' + this.lang.started : '');

    if (this.app.env.isMobile) {
      const list = Utils.$el(historyContainer, 'div', 'tmd-card-list');
      this.mountPagedList(historyContainer, items, list, (frag, item) => {
        const card = Utils.$el(frag, 'div', 'tmd-card');
        this.createLazyThumb(card, item.thumb);
        const body = Utils.$el(card, 'div', 'tmd-card-body');
        Utils.$el(body, 'div', 'tmd-card-user', item.user || '-');
        Utils.$el(body, 'div', 'tmd-card-meta', `${describe(item)} · ${this.formatDt(item.time)}`);

        const actions = Utils.$el(card, 'div', 'tmd-card-actions');
        const delBtn = Utils.$el(actions, 'button', 'tmd-action-btn del', tableLang.del || 'Delete');
        delBtn.type = 'button';
        this.bindHistoryItemActions(null, delBtn, item, card, onDeleted);
        card.addEventListener('click', e => {
          if (e.target.closest('button')) return;
          window.open(`https://x.com/i/status/${StorageManager.baseStatusId(item.id)}`, '_blank');
        });
      });
    } else {
      const tableWrap = Utils.$el(historyContainer, 'div', 'tmd-table-wrapper');
      const table = Utils.$el(tableWrap, 'table', 'tmd-table');
      const trHead = Utils.$el(Utils.$el(table, 'thead'), 'tr');
      ['thumb', 'user', 'type', 'postTime', 'downTime', 'action'].forEach(k => {
        Utils.$el(trHead, 'th', '', tableLang[k] || k);
      });
      const tbody = Utils.$el(table, 'tbody');
      this.mountPagedList(historyContainer, items, tbody, (frag, item) => {
        const tr = Utils.$el(frag, 'tr');
        const tdThumb = Utils.$el(tr, 'td');
        if (!this.createLazyThumb(tdThumb, item.thumb)) tdThumb.textContent = '-';
        Utils.$el(tr, 'td', '', item.user || '-');
        Utils.$el(tr, 'td', '', describe(item));
        Utils.$el(tr, 'td', '', this.formatDt(item.postTime));
        Utils.$el(tr, 'td', '', this.formatDt(item.time));
        const tdAction = Utils.$el(tr, 'td');
        const goBtn = Utils.$el(tdAction, 'button', 'tmd-action-btn', tableLang.go || 'Go');
        const delBtn = Utils.$el(tdAction, 'button', 'tmd-action-btn del', tableLang.del || 'Delete');
        this.bindHistoryItemActions(goBtn, delBtn, item, tr, onDeleted);
      });
    }
  }

  bindFilenamePatternUI(settingsContainer, dialogLang, wrapper) {
    settingsContainer.textContent = '';
    const isMobile = this.app.env.isMobile;
    const group = title => {
      Utils.$el(settingsContainer, 'h4', 'tmd-section', title);
      return Utils.$el(settingsContainer, 'div', 'tmd-options');
    };
    const format = group(this.lang.formatGroup);
    const behavior = group(this.lang.behaviorGroup);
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
    option(format, 'gif_format', dialogLang.gif_format, v => v.toUpperCase(), preview);
    option(format, 'index_width', dialogLang.index_width,
      v => v ? '1'.padStart(v, '0') : dialogLang.no_padding, preview);

    const top = Utils.$el(behavior, 'div', 'tmd-settings-top');
    for (const key of ['save_history', 'auto_bookmark']) {
      const label = Utils.$el(top, 'label', 'tmd-checkbox-label');
      const input = Utils.$el(label, 'input');
      input.type = 'checkbox';
      input.checked = storage[StorageManager.fields[key][0]];
      Utils.$el(label, 'span', '', dialogLang[key]);
      input.onchange = () => storage.setSetting(key, input.checked);
    }
    if (!isMobile) {
      const label = Utils.$el(top, 'label', 'tmd-pattern-label tmd-shortcut-row', dialogLang.shortcut);
      const shortcut = Utils.$el(label, 'input', 'tmd-textarea tmd-shortcut-input');
      shortcut.maxLength = 1;
      shortcut.value = storage.shortcutKey;
      shortcut.oninput = () => { shortcut.value = shortcut.value.toUpperCase(); };
      shortcut.onchange = () => storage.setSetting('shortcut_key', shortcut.value || 'D');
    }
    option(behavior, 'history_limit', dialogLang.history_limit,
      v => v ? String(v) : dialogLang.history_unlimited);
    if (isMobile) {
      const appearance = group(this.lang.toggle_theme + ' · ' + this.lang.language);
      const row = Utils.$el(appearance, 'label', 'tmd-option-row');
      Utils.$el(row, 'span', 'tmd-pattern-label', this.lang.language);
      row.appendChild(this.createLangSelect(wrapper, () => 'settings', 'tmd-option-select'));
      option(appearance, 'tmd_theme', this.lang.toggle_theme,
        v => this.lang['theme_' + v], () => this.applyChromeTheme());
    } else {
      option(behavior, 'download_timeout', dialogLang.download_timeout,
        v => dialogLang['timeout_' + v / 1000 + 's']);
    }

    const naming = group(this.lang === language.zh ? '文件命名' : 'File naming');
    const patternHeader = Utils.$el(naming, 'div', 'tmd-pattern-header tmd-pattern-block');
    Utils.$el(patternHeader, 'label', 'tmd-pattern-label', dialogLang.pattern || 'File Pattern');
    const resetBtn = Utils.$el(patternHeader, 'button', 'tmd-btn-reset', dialogLang.reset || '(Reset)');

    const patternInput = Utils.$el(naming, 'textarea', 'tmd-textarea');
    patternInput.setAttribute('aria-label', dialogLang.pattern);
    let tagContainer;
    if (isMobile) {
      const details = Utils.$el(naming, 'details', 'tmd-tag-details');
      Utils.$el(details, 'summary', '', dialogLang.pattern_tags || 'Filename tags');
      tagContainer = Utils.$el(details, 'div', 'tmd-tag-container');
    } else {
      tagContainer = Utils.$el(naming, 'div', 'tmd-tag-container');
    }

    const tagsDict = dialogLang.tags || {};
    const persistPattern = () => {
      const val = patternInput.value.trim();
      if (!val) return;
      this.app.storage.setSetting('filename', val);
    };
    const debouncedPersist = Utils.debounce(persistPattern, 300);

    Object.keys(tagsDict).forEach(tagText => {
      const tagBtn = Utils.$el(tagContainer, 'button', 'tmd-available-tag', tagsDict[tagText]);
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

    Utils.$el(naming, 'div', 'tmd-pattern-hint', dialogLang.pattern_hint || '');
    Utils.$el(naming, 'div', 'tmd-pattern-label tmd-preview-label', dialogLang.preview || 'Preview:');
    const previewBox = Utils.$el(naming, 'div', 'tmd-preview-box');
    const previewError = Utils.$el(naming, 'div', 'tmd-preview-error', dialogLang.empty_pattern || 'Empty');
    const doneBtn = Utils.$el(settingsContainer, 'button', 'tmd-btn-save', dialogLang.close || 'Close');

    const updatePreview = () => {
      const val = patternInput.value.trim();
      if (!val) {
        previewError.style.display = 'block';
        previewBox.style.display = 'none';
        doneBtn.disabled = true;
        return;
      }
      previewError.style.display = 'none';
      previewBox.style.display = 'block';
      doneBtn.disabled = false;

      const mockInfo = {
        'status-id': '114514', 'user-name': '博麗神主', 'user-id': 'korindo',
        'rt-user-name': '芙兰朵露', 'rt-user-id': 'Flandre',
        'fav-count': '325', 'file-type': 'type', 'file-name': 'original_pic',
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

    doneBtn.onclick = () => {
      debouncedPersist.cancel();
      persistPattern();
      Utils.showToast(this.lang.saved || 'Saved');
      this.closeModal(wrapper);
    };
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
        const parent = img.parentNode;
        if (!parent || parent.querySelector('.tmd-img')) return;
        const index = this.extractMediaIndex(img.href);
        if (!index) return;
        this.attachImgOverlay(parent, statusId, index, article, retweeterName, retweeterId);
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
      dialog.querySelectorAll('article').forEach(a => this.addButtonsToArticle(a));
      const items = dialog.querySelectorAll(Config.MEDIA_TILE);
      if (items.length) this.addButtonsToMediaList(Array.from(items));
      dialog.querySelectorAll('a[href*="/status/"][href*="/photo/"], a[href*="/status/"][href*="/video/"]').forEach(a => {
        if (!a.parentNode || a.parentNode.querySelector('.tmd-img')) return;
        const statusId = this.extractStatusId(a.href);
        const index = this.extractMediaIndex(a.href);
        if (!statusId || !index) return;
        this.attachImgOverlay(a.parentNode, statusId, index, dialog);
      });
    });
  }

  addButtonsToMediaList(listitems) {
    listitems.forEach(li => {
      const existing = li.querySelector(':scope > .tmd-media');
      const link = li.querySelector('a[href*="/status/"]');
      const statusId = !li.closest('article') && !li.querySelector('article') && link
        ? this.extractStatusId(link.href) : null;
      if (statusId && existing?.dataset.tmdBtnId === statusId && existing.onclick) return;
      existing?.remove();
      if (!statusId) return;

      const { css, title } = this.downloadBtnState(statusId);
      const btnDown = this.createMediaDownloadBtn('tmd-media', css, title);
      li.appendChild(btnDown);
      this.wireDownloadBtn(btnDown, { statusId });
    });
  }
}
