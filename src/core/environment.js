export class EnvDetect {
  static detect() {
    const ua = (navigator.userAgent || '').toLowerCase();
    const coarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
    const isMobile = coarse || /android|iphone|ipad|ipod|mobile|via/.test(ua);
    const hasGMDownload = typeof GM_download === 'function' || (typeof GM !== 'undefined' && typeof GM.download === 'function');
    return { isMobile, hasGMDownload, maxThread: isMobile ? 1 : 2 };
  }
}

export class StorageCompat {
  static PREFIX = 'tmd_ls_';

  static async getVal(key, defaultValue, strict = false) {
    try {
      if (typeof GM !== 'undefined' && typeof GM.getValue === 'function') {
        return await GM.getValue(key, defaultValue);
      }
      if (typeof GM_getValue === 'function') {
        const v = GM_getValue(key, defaultValue);
        return v && typeof v.then === 'function' ? await v : v;
      }
    } catch (e) {
      if (strict) throw e;
    }
    try {
      const raw = localStorage.getItem(StorageCompat.PREFIX + key);
      return raw == null ? defaultValue : JSON.parse(raw);
    } catch (e) {
      if (strict) throw e;
      return defaultValue;
    }
  }

  static async setVal(key, value, strict = false) {
    try {
      if (typeof GM !== 'undefined' && typeof GM.setValue === 'function') {
        await GM.setValue(key, value);
        return;
      }
      if (typeof GM_setValue === 'function') {
        const r = GM_setValue(key, value);
        if (r && typeof r.then === 'function') await r;
        return;
      }
    } catch (e) {
      if (strict) throw e;
    }
    try {
      localStorage.setItem(StorageCompat.PREFIX + key, JSON.stringify(value));
    } catch (e) {
      if (strict) throw e;
    }
  }
}
