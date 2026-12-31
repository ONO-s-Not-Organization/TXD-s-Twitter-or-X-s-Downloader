import { Utils } from '../core/utils.js';
import { Config } from '../core/config.js';
import { StorageManager } from '../core/storage.js';
import { TwitterAPI, TweetUnwrapper } from '../media/api.js';
import { icon_svg } from './icons.js';
import { language } from './language.js';

const el = Utils.$el;
const glyphs = {
  download: 'M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4',
  history: 'M3 11a9 9 0 1 1 2 7M3 5v6h6m3-4v6l4 2',
  tasks: 'M9 6h12M9 12h12M9 18h12M3 6h1M3 12h1M3 18h1',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0m-2 5 6 6',
  external: 'M14 4h6v6m0-6-10 10M9 5H5a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-4',
  picture: 'M5 4h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V6q0-2 2-2M3 16l5-5 4 4 3-3 6 6M15 8h.1',
  check: 'M5 12l5 5L20 7',
  edit: 'M4 16 16 4l4 4L8 20H4zM13 7l4 4',
  tune: 'M3 8h5m4 0h9M3 16h11m4 0h3M8 6h4v4H8zM14 14h4v4h-4z'
};

function icon(key) {
  return icon_svg[key] || '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="' + glyphs[key] + '"/></svg>';
}

function button(parent, cls, label, key, click) {
  const btn = el(parent, 'button', cls, null, key ? icon(key) : null);
  btn.type = 'button';
  if (!key) btn.textContent = label;
  btn.title = label;
  btn.setAttribute('aria-label', label);
  btn.onclick = click;
  return btn;
}

function select(parent, label, items, current, change) {
  const menu = el(parent, 'select', 'tx-select');
  menu.setAttribute('aria-label', label);
  for (const [val, text] of items) menu.add(new Option(text, val));
  menu.value = current;
  menu.onchange = () => change(menu.value);
  return menu;
}

function empty(parent, key, title, hint) {
  const box = el(parent, 'div', 'tx-empty');
  el(box, 'div', 'tx-art', null, icon(key));
  el(box, 'strong', '', title);
  el(box, 'p', '', hint);
}

function thumb(parent, url) {
  const slot = el(parent, 'div', 'tx-thumb', null, icon('picture'));
  if (!url) return;
  const img = el(slot, 'img');
  img.alt = '';
  img.loading = 'lazy';
  img.decoding = 'async';
  img.onerror = () => img.remove();
  img.src = url;
}

export class Panel {
  constructor(ui) {
    this.ui = ui;
    this.app = ui.app;
    this.storage = ui.app.storage;
    this.lang = ui.lang = ui.getLang();
    this.t = this.lang.panel;
    this.close = () => ui.closeModal(this.wrapper);
    const wrapper = this.wrapper = el(document.body, 'dialog', 'tmd-modal-wrapper');
    wrapper.opener = document.activeElement;
    wrapper.setAttribute('aria-label', 'TXD');
    const body = el(wrapper, 'div', 'tx-shell');
    el(body, 'div', 'tmd-sheet-handle');
    const head = el(body, 'header', 'tmd-modal-header');
    const brand = el(head, 'div', 'tx-brand');
    el(brand, 'i', '', null, icon('download'));
    el(brand, 'strong', '', 'TXD');
    button(head, 'tx-icon', this.lang.dialog.close, 'close', this.close);
    let backdrop = false;
    wrapper.onpointerdown = e => { backdrop = e.target === wrapper; };
    wrapper.onclick = e => { if (backdrop && e.target === wrapper) this.close(); };
    wrapper.oncancel = e => { e.preventDefault(); this.close(); };
    ui.bindSheetClose(body, this.close);
    this.nav = el(body, 'nav', 'tx-nav');
    this.content = el(body, 'div', 'tx-content');
    this.tabs = {};
    this.views = {};
    for (const key of ['tasks','history','settings']) {
      const tab = this.tabs[key] = button(this.nav, 'tx-tab', this.t[key], key, () => this.show(key));
      el(tab, 'span', '', this.t[key]);
      if (key === 'tasks') this.count = el(tab, 'b', 'tx-count');
    }
    if (typeof wrapper.showModal === 'function') wrapper.showModal();
    else wrapper.setAttribute('open', '');
  }

  show(key) {
    this.key = key;
    for (const [k, tab] of Object.entries(this.tabs)) tab.setAttribute('aria-pressed', String(k === key));
    for (const view of Object.values(this.views)) view.hidden = true;
    if (!this.views[key]) {
      const view = this.views[key] = el(this.content, 'section', 'tx-page');
      const bar = el(view, 'div', 'tx-bar');
      el(bar, 'h2', '', this.t[key + 'Title']);
      this[key](view, bar);
    }
    this.views[key].hidden = false;
    this.refresh();
  }

  refresh() {
    const n = this.app.jobs.size + this.app.failures.size;
    this.count.textContent = n || '';
    if (this.key === 'tasks') this.drawTasks();
    if (this.key === 'history') this.drawHistory();
  }

  history(page, bar) {
    const t = this.t;
    const total = el(bar, 'span', 'tx-total');
    const clear = button(bar, 'tx-link tx-danger', t.clear, null, async () => {
      if (await this.ui.confirmClearHistory()) this.drawHistory();
    });
    const filters = el(page, 'div', 'tx-filters');
    const search = el(filters, 'label', 'tx-search', null, icon('search'));
    const query = el(search, 'input');
    query.type = 'search';
    query.placeholder = t.search;
    query.setAttribute('aria-label', t.search);
    let limit = Config.PAGE_SIZE;
    const apply = () => { limit = Config.PAGE_SIZE; this.drawHistory(); };
    query.oninput = Utils.debounce(apply, 120);
    const type = select(filters, t.all, ['all','photo','video','gif','gallery','submitted','confirmed'].map(k => [k, t[k]]), 'all', apply);
    const list = el(page, 'div', 'tx-list');
    const sent = el(page, 'small', 'tx-legend', t.sentHint);
    const message = el(page, 'div');
    const more = button(page, 'tx-link tx-more', this.lang.load_more, null, () => {
      limit += Config.PAGE_SIZE;
      this.drawHistory();
    });
    const rows = new Map();
    this.drawHistory = () => {
      const raw = this.storage.history;
      const term = query.value.trim().toLowerCase().replace(/^@/, '');
      const matched = [];
      let found = 0;
      for (let i = raw.length - 1; i >= 0; i--) {
        const item = raw[i];
        const category = (item.type || 'photo').toLowerCase();
        const status = item.submitted ? 'submitted' : 'confirmed';
        if (!['all',category,status].includes(type.value)) continue;
        if (term && ![item.user,item.handle,item.id].some(v => String(v || '').toLowerCase().includes(term))) continue;
        if (++found <= limit) matched.push(item);
      }
      total.textContent = found === raw.length ? String(found) : found + ' / ' + raw.length;
      clear.hidden = !raw.length;
      sent.hidden = !matched.some(item => item.submitted);
      more.hidden = found <= limit;
      message.replaceChildren();
      if (!found) empty(message, raw.length ? 'search' : 'history', raw.length ? t.none : this.lang.empty,
        raw.length ? t.adjust : t.start);
      const keep = new Set(matched.map(item => item.id));
      for (const [id, row] of rows) if (!keep.has(id)) {
        row.remove();
        rows.delete(id);
      }
      let cursor = list.firstChild;
      for (const item of matched) {
        let row = rows.get(item.id);
        if (!row || row.record.time !== item.time || row.record.submitted !== item.submitted) {
          if (row === cursor) cursor = cursor.nextSibling;
          row?.remove();
          row = this.historyRow(item);
          row.record = item;
          rows.set(item.id, row);
        }
        if (row !== cursor) list.insertBefore(row, cursor);
        cursor = row.nextSibling;
      }
    };
  }

  historyRow(item) {
    const t = this.t;
    const row = el(null, 'div', 'tx-entry');
    const link = el(row, 'a', 'tx-go');
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.href = 'https://x.com/i/status/' + StorageManager.baseStatusId(item.id);
    link.title = this.lang.table.go + ' · ' + item.id;
    thumb(link, Utils.expandThumb(item.thumb));
    const body = el(link, 'div', 'tx-info');
    const type = t[(item.type || '').toLowerCase()] || item.type || t.photo;
    const author = item.user && item.user !== 'unknown' ? item.user : item.handle || item.id;
    const index = String(item.id).split(':')[1];
    el(body, 'strong', '', author + (index ? ' · #' + index : ''));
    el(body, 'small', '', type + ' · ' + this.ui.formatDt(item.time));
    if (item.postTime) el(body, 'small', 'tx-post', this.lang.table.postTime + ' · ' + this.ui.formatDt(item.postTime));
    const state = el(link, 'span', item.submitted ? 'tx-state' : 'tx-state tx-ok', item.submitted ? t.submitted : t.confirmed);
    state.title = item.submitted ? t.sentHint : this.lang.completed;
    el(link, 'span', 'tx-open', null, icon('external'));
    button(row, 'tx-icon tx-delete', this.lang.table.del, 'clear', async () => {
      if (!confirm(this.lang.dialog.del_confirm)) return;
      await this.storage.removeHistory(item.id);
      this.ui.refreshAllButtonsFromStorage();
      this.drawHistory();
    });
    return row;
  }

  tasks(page, bar) {
    const t = this.t;
    const dismiss = button(bar, 'tx-link', t.dismiss, null, () => {
      this.app.failures.clear();
      this.app.partial.clear();
      this.ui.updateTasks();
    });
    const list = el(page, 'div', 'tx-list');
    const note = el(page, 'div');
    this.drawTasks = () => {
      const { jobs, failures } = this.app;
      dismiss.hidden = !failures.size;
      list.replaceChildren();
      note.replaceChildren();
      for (const job of jobs.values()) {
        const row = el(list, 'div', 'tx-entry');
        thumb(row, job.thumb);
        const body = el(row, 'div', 'tx-info');
        el(body, 'strong', '', (job.user || job.statusId) + (job.index ? ' · #' + job.index : ''));
        const label = el(body, 'small');
        const progress = el(body, 'progress');
        progress.max = 100;
        const cancel = button(row, 'tx-pill', this.lang.cancel, null, () => {
          job.controller?.abort();
          cancel.disabled = true;
        });
        job.render = () => {
          const value = job.converting ? job.progress : job.total ? Math.round(100 * job.done / job.total) : null;
          const count = job.total ? ' · ' + job.done + '/' + job.total : '';
          label.textContent = job.converting ? this.lang.encoding + ' ' + value + '%' : t[job.stage] + count;
          cancel.disabled = !!job.controller?.signal.aborted;
          progress.setAttribute('aria-label', label.textContent);
          if (value !== null) progress.value = value;
          else progress.removeAttribute('value');
        };
        job.render();
      }
      for (const failure of failures.values()) {
        const row = el(list, 'div', 'tx-entry tx-failed');
        thumb(row, failure.thumb);
        const body = el(row, 'div', 'tx-info');
        el(body, 'strong', '', (failure.user || failure.statusId) + (failure.index ? ' · #' + failure.index : ''));
        el(body, 'small', 'tx-danger', this.ui.errorText(failure.error));
        if (failure.manual) {
          const a = el(body, 'a', 'tx-link', this.lang.openLink);
          a.href = failure.manual;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
        }
        button(row, 'tx-pill', t.retryOne, null, () => this.app.retryTask(failure));
      }
      if (!jobs.size && !failures.size) {
        empty(note, 'check', t.noJobs, t.finished);
        button(note, 'tx-pill tx-center', this.lang.history, null, () => this.show('history'));
      }
    };
  }

  settings(page, bar) {
    const t = this.t;
    el(bar, 'small', 'tx-saved', t.autosave);
    const group = (name, key, fold = false) => {
      const section = el(page, fold ? 'details' : 'div', 'tx-group');
      const heading = el(section, fold ? 'summary' : 'h3', 'tx-heading');
      el(heading, 'i', '', null, icon(key));
      el(heading, 'span', '', name);
      return el(section, 'div', 'tx-options');
    };
    const prefs = group(t.preferences,'download');
    const naming = group(t.naming,'edit');
    const appearance = group(t.interface,'settings');
    const advance = group(t.advanced,'tune',true);
    this.ui.bindSettings(this.lang.dialog, this.wrapper, { prefs, naming, appearance, advance });
  }

  async picker(statusId, article, rtName, rtId) {
    const t = this.t;
    this.nav.hidden = true;
    const page = el(this.content, 'section', 'tx-page');
    const bar = el(page, 'div', 'tx-bar');
    el(bar, 'h2', '', t.choose);
    const note = el(page, 'p', 'tx-note', t.reading);
    let media;
    try {
      media = TweetUnwrapper.getMedias(await TwitterAPI.fetchTweetJson(statusId, this.storage));
    } catch {
      media = TwitterAPI.fallbackExtractPhotosFromDOM(article, statusId);
    }
    if (!page.isConnected) return;
    if (!media.length) {
      note.textContent = this.ui.errorText('MEDIA_NOT_FOUND');
      return;
    }
    note.remove();
    const selected = new Set();
    const grid = el(page, 'div', 'tx-gallery');
    const items = media.map((m, i) => {
      const pos = m.position || i + 1;
      const cell = el(grid, 'label', 'tx-choice');
      const url = m.media_url_https || m.media_url;
      thumb(cell, url ? Utils.photoUrl(url, 'small') : '');
      const input = el(cell, 'input');
      input.type = 'checkbox';
      input.onchange = () => {
        if (input.checked) selected.add(pos);
        else selected.delete(pos);
        update();
      };
      el(cell, 'span', '', '#' + pos + ' · ' + (t[m.type?.replace('animated_', '')] || t.photo));
      return { input, pos };
    });
    const footer = el(page, 'div', 'tx-footer');
    const all = button(bar, 'tx-link', t.allPick, null, () => {
      const on = selected.size !== items.length;
      selected.clear();
      for (const { input, pos } of items) {
        input.checked = on;
        if (on) selected.add(pos);
      }
      update();
    });
    const get = button(footer, 'tx-primary', this.lang.download, null, () => {
      this.close();
      for (const pos of [...selected].sort((a, b) => a - b)) {
        this.app.startItem(statusId, pos, article, rtName, rtId);
      }
    });
    const update = () => {
      all.textContent = selected.size === items.length ? t.unpick : t.allPick;
      all.setAttribute('aria-label', all.textContent);
      get.disabled = !selected.size;
      get.textContent = this.lang.download + ' (' + selected.size + '/' + items.length + ')';
      get.setAttribute('aria-label', get.textContent);
    };
    update();
  }
}
