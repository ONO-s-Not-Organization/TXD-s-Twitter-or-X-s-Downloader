import { Config } from './config.js';

export class Utils {
  static async convertPhoto(source, format) {
    const mime = Config.photoMime[format];
    const bytes = new Uint8Array(await source.slice(0, 12).arrayBuffer());
    const header = String.fromCharCode(...bytes);
    const sameFormat = (format === 'jpg' && header.startsWith('\xff\xd8\xff'))
    || (format === 'png' && header.startsWith('\x89PNG\r\n\x1a\n'))
    || (format === 'webp' && header.startsWith('RIFF') && header.slice(8) === 'WEBP');
    if (sameFormat) return source.slice(0, source.size, mime);

    const bitmap = await createImageBitmap(source);
    const canvas = document.createElement('canvas');
    try {
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext('2d');
      if (format === 'jpg') {
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      ctx.drawImage(bitmap, 0, 0);
      const result = await new Promise(resolve => canvas.toBlob(resolve, mime, 0.92));
      if (result?.type !== mime) throw new Error('Unable to encode ' + format.toUpperCase());
      return result;
    } finally {
      bitmap.close();
      canvas.width = canvas.height = 0;
    }
  }
  static getCookie() {
    const cookies = {};
    const raw = document.cookie || '';
    for (const n of raw.split(';')) {
      const i = n.indexOf('=');
      if (i < 0) continue;
      const key = n.slice(0, i).trim();
      if (key === 'ct0' || key === 'gt' || key === 'lang') {
        cookies[key] = n.slice(i + 1).trim();
      }
    }
    return cookies;
  }

  static formatDate(i, o, tz) {
    const d = new Date(i);
    if (Number.isNaN(d.getTime())) return '';
    if (tz) d.setTime(d.getTime() - d.getTimezoneOffset() * 60000);
    const year = String(d.getUTCFullYear());
    const v = {
      YYYY: year, YY: year.slice(-2),
      MM: d.getUTCMonth() + 1, MMM: Config.MONTHS[d.getUTCMonth()], DD: d.getUTCDate(),
      hh: d.getUTCHours(), mm: d.getUTCMinutes(), ss: d.getUTCSeconds(),
      h2: d.getUTCHours() % 12 || 12, ap: d.getUTCHours() < 12 ? 'AM' : 'PM'
    };
    return o.replace(Config.DATE_TOKEN_RE, n => ('0' + v[n]).slice(-n.length));
  }

  static resolveLangCode(raw) {
    if (!raw) return 'en';
    const lang = String(raw).toLowerCase().replace('_', '-');
    return (lang === 'zh' || lang.startsWith('zh-')) ? 'zh' : 'en';
  }

  static sanitizeFilenamePart(text) {
    return String(text || '').replace(Config.INVALID_CHARS_RE, v => {
      const rep = Config.INVALID_CHARS[v];
      return rep !== undefined ? rep : '';
    });
  }

  static resolvePatternMeta(pattern) {
    const out = String(pattern || '').split('\n').join('');
    const dtMatch = out.match(/{date-time(?:-local)?:([^{}]+)}/);
    const datetime = dtMatch
      ? dtMatch[1].replace(Config.INVALID_DATE_CHARS_RE, v => Config.INVALID_CHARS[v] || '')
      : 'YYYYMMDD-hhmmss';
    const textMatch = out.match(/{full-text:(\d+)}/);
    const textLength = textMatch ? parseInt(textMatch[1], 10) : 999;

    const usedTags = new Set();
    out.replace(Config.TAG_RE, (_, name) => {
      usedTags.add(name);
      return '';
    });

    return { out, datetime, textLength, usedTags };
  }

  static buildFilename(pattern, info, { indexSuffix = '' } = {}) {
    const raw = pattern.replace(/\.?{file-ext}/g, '').replace(Config.TAG_RE, (_, key) =>
      Object.hasOwn(info, key) ? info[key] ?? '' : '');
    const base = Utils.sanitizeFilenamePart(raw).replace(/[\x00-\x1f]/g, '').trim().replace(/[. ]+$/, '');
    const fallback = String(info['status-id'] || 'media');
    let stem = base || fallback;
    if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(stem)) stem = '_' + stem;
    const ext = '.' + info['file-ext'];
    let tail = indexSuffix + ext;
    const enc = new TextEncoder();
    if (enc.encode(stem + tail).length > 240) {
      tail = '_' + fallback + (info.index ? '-' + info.index : '') + ext;
      let room = 240 - enc.encode(tail).length;
      let prefix = '';
      for (const char of stem) {
        room -= enc.encode(char).length;
        if (room < 0) break;
        prefix += char;
      }
      stem = prefix.trimEnd();
    }
    return stem + tail;
  }

  static compactThumb(url) {
    if (!url) return '';
    const s = String(url);
    if (s.startsWith(Config.THUMB_PREFIX)) {
      return s.slice(Config.THUMB_PREFIX.length);
    }
    return s;
  }

  static expandThumb(raw) {
    if (!raw) return '';
    if (/^https?:\/\//i.test(raw)) return raw;
    return Config.THUMB_PREFIX + raw;
  }

  static photoUrl(src, size) {
    const url = new URL(src);
    url.pathname = url.pathname.replace(Config.MEDIA_SIZE_RE, '');
    if (url.search) url.searchParams.set('name', size);
    else url.pathname += ':' + size;
    return url.href;
  }

  static splitFileAndExt(mediaUrl, fallbackExt) {
    const url = new URL(mediaUrl);
    const file = url.pathname.split('/').pop().replace(Config.MEDIA_SIZE_RE, '');
    const dot = file.lastIndexOf('.');
    const ext = url.searchParams.get('format') || (dot > 0 ? file.slice(dot + 1) : '');
    return { file, fileName: dot > 0 ? file.slice(0, dot) : file || 'media',
      fileExt: /^[a-z0-9]{2,5}$/i.test(ext) ? ext.toLowerCase() : fallbackExt };
  }

  static outputName({ out, usedTags }, info, number, includeIndex, storage) {
    const index = storage.formatIndex(number);
    const indexSuffix = includeIndex && !usedTags.has('index') && !usedTags.has('file-name') ? '-' + index : '';
    return Utils.buildFilename(out, { ...info, index }, { indexSuffix });
  }

  static async fetchText(url, options = {}, json = false, request = fetch) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 18000);
    try {
      const res = await request(url, { ...options, signal: controller.signal });
      return { ok: res.ok, status: res.status, body: res.ok ? await (json ? res.json() : res.text()) : null };
    } finally { clearTimeout(timer); }
  }

  static $el(parent, tag, className, text, html) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (html != null) el.innerHTML = html;
    else if (text != null) el.textContent = text;
    if (parent) parent.appendChild(el);
    return el;
  }

  static injectStyle(css) {
    if (typeof GM_addStyle === 'function') {
      GM_addStyle(css);
    } else {
      const style = document.createElement('style');
      style.textContent = css;
      (document.head || document.documentElement).appendChild(style);
    }
  }

  static showToast(msg, ms = 2800, url, label) {
    if (!document.body) return;
    let toast = document.querySelector('.tmd-toast');
    if (!toast) toast = Utils.$el(document.body, 'div', 'tmd-toast');
    toast.setAttribute('role', 'status');
    toast.textContent = msg;
    toast.style.pointerEvents = url ? 'auto' : 'none';
    if (url) {
      const link = Utils.$el(toast, 'a', '', label);
      link.href = url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.style.cssText = 'color:inherit;text-decoration:underline;margin-inline-start:12px;';
    }
    toast.classList.add('show');
    clearTimeout(toast._tmdTimer);
    toast._tmdTimer = setTimeout(() => { toast.classList.remove('show'); toast.style.pointerEvents = 'none'; toast.textContent = ''; }, ms);
  }

  static debounce(fn, delay = 300) {
    let timer = 0;
    const debounced = (...args) => {
      clearTimeout(timer);
      timer = setTimeout(() => fn(...args), delay);
    };
    debounced.cancel = () => clearTimeout(timer);
    return debounced;
  }
}
