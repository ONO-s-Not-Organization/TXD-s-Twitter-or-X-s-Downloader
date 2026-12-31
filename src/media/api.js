import { Config } from '../core/config.js';
import { Utils } from '../core/utils.js';

const PAGE_WIN = (typeof unsafeWindow !== 'undefined' && unsafeWindow) || window;

export class TweetUnwrapper {
  static unwrap(result) {
    if (!result) return null;
    let node = result;
    if (node.__typename === 'TweetWithVisibilityResults' && node.tweet) {
      node = node.tweet;
    }
    if (node.tweet) node = node.tweet;

    const rt = node.legacy?.retweeted_status_result?.result
      || node.retweeted_status_result?.result;
    if (rt) {
      const unwrappedRt = TweetUnwrapper.unwrap(rt);
      if (unwrappedRt) return unwrappedRt;
    }
    return node;
  }

  static getFullText(tweet) {
    const note = tweet?.note_tweet?.note_tweet_results?.result?.text
      || tweet?.note_tweet?.note_tweet_results?.result?.richtext?.text;
    if (note) return note;
    return tweet?.legacy?.full_text || tweet?.full_text || '';
  }

  static getMedias(tweet) {
    const legacy = tweet?.legacy || {};
    const medias = legacy.extended_entities?.media || legacy.entities?.media || [];
    if (medias.length) return medias;

    const quoted = tweet?.quoted_status_result?.result;
    if (quoted) {
      const q = TweetUnwrapper.unwrap(quoted);
      const ql = q?.legacy || {};
      return ql.extended_entities?.media || ql.entities?.media || [];
    }
    return [];
  }

  static pickMediaUrl(media, quality = 'best') {
    if (!media) return null;
    if (media.type === 'photo') {
      const base = media.media_url_https || media.media_url;
      if (!base) return null;
      const [primary, ...fallbacks] = new Set([Utils.photoUrl(base, 'orig'), Utils.photoUrl(base, 'large'), base]);
      return { primary, fallbacks };
    }

    const variants = media.video_info?.variants || [];
    const mp4 = variants.filter(n => n.content_type === 'video/mp4' && n.url);
    if (mp4.length) {
      const lowest = quality === 'small' && media.type === 'video';
      const known = mp4.filter(v => v.bitrate > 0);
      const ordered = known.sort((a, b) => lowest ? a.bitrate - b.bitrate : b.bitrate - a.bitrate);
      const [primary, ...fallbacks] = new Set((ordered.length ? ordered : mp4).map(item => item.url));
      const allowFallback = media.type === 'video' && quality === 'best';
      return { primary, fallbacks: allowFallback ? fallbacks : [], isVideo: true };
    }
    const any = variants.find(n => n.url);
    if (any) return { primary: any.url, fallbacks: [], isVideo: true, maybeHls: /m3u8/i.test(any.url) };
    return null;
  }
}

// 轻量 LRU 推文被动缓存：从页面自身 GraphQL 响应中零成本收集数据，避免重复请求
export class TweetCache {
  static map = new Map();

  static set(id, tweetObj) {
    if (!id || !tweetObj || !tweetObj.legacy) return;
    const key = String(id);
    if (TweetCache.map.has(key)) TweetCache.map.delete(key);
    TweetCache.map.set(key, tweetObj);
    if (TweetCache.map.size > Config.CACHE_MAX_SIZE) {
      const oldest = TweetCache.map.keys().next().value;
      TweetCache.map.delete(oldest);
    }
  }

  static get(id) {
    const key = String(id);
    const val = TweetCache.map.get(key);
    if (!val) return null;
    // LRU 刷新
    TweetCache.map.delete(key);
    TweetCache.map.set(key, val);
    return val;
  }

  static harvest(root) {
    if (!root || typeof root !== 'object') return;
    const stack = [root];
    let visited = 0;
    while (stack.length > 0 && visited < 4000) {
      const node = stack.pop();
      visited++;
      if (!node || typeof node !== 'object') continue;

      if (Array.isArray(node)) {
        for (let i = 0; i < node.length; i++) {
          const child = node[i];
          if (child && typeof child === 'object') stack.push(child);
        }
        continue;
      }

      // 识别 Tweet 节点（兼容 TweetWithVisibilityResults 等包装）
      if (node.rest_id && node.legacy && (node.__typename === 'Tweet' ||
        (!node.__typename && (node.legacy.full_text != null || node.legacy.extended_entities?.media)))) {
        TweetCache.set(node.rest_id, node);
      } else if (node.__typename === 'TweetWithVisibilityResults' && node.tweet?.rest_id && node.tweet?.legacy) {
        TweetCache.set(node.tweet.rest_id, node.tweet);
      }

      const keys = Object.keys(node);
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        if (k === 'legacy' || k === 'note_tweet' || k === 'video_info' || k === 'sizes') continue;
        const child = node[k];
        if (child && typeof child === 'object') stack.push(child);
      }
    }
  }
}

export class QueryIdResolver {
  static interceptedId = null;
  static interceptedBearer = null;
  static interceptedFeatures = null;
  static hookInstalled = false;

  static matchTweetResultQueryId(url) {
    const m = String(url || '').match(Config.GRAPHQL_QID_RE);
    return m ? m[1] : null;
  }

  static captureFeaturesFromUrl(url) {
    try {
      const idx = String(url || '').indexOf('features=');
      if (idx < 0) return;
      const parsed = new URL(url, location.origin);
      const raw = parsed.searchParams.get('features');
      if (raw && raw.startsWith('{') && raw.length > 20) {
        QueryIdResolver.interceptedFeatures = raw;
      }
    } catch (e) {
      /* ignore */
    }
  }

  static isTarget(url) {
    if (!url || !Config.GRAPHQL_ANY_RE.test(String(url))) return false;
    try {
      const parsed = new URL(url, location.origin);
      return parsed.origin === location.origin && parsed.pathname.startsWith('/i/api/graphql/');
    } catch { return false; }
  }

  static captureRequest(url, headers) {
    if (!this.isTarget(url)) return false;
    const id = this.matchTweetResultQueryId(url);
    if (id) {
      this.interceptedId = id;
      this.captureFeaturesFromUrl(url);
    }
    try {
      const auth = headers && new Headers(headers).get('authorization');
      if (auth && /^Bearer\s+/i.test(auth)) this.interceptedBearer = auth;
    } catch { /* Ignore unsupported header shapes. */ }
    return true;
  }

  static installNetworkHook() {
    if (QueryIdResolver.hookInstalled) return;
    QueryIdResolver.hookInstalled = true;

    // 拦截 fetch：修复原版漏调 capture 的 Bug，同时被动缓存响应 JSON
    try {
      const origFetch = PAGE_WIN.fetch;
      if (typeof origFetch === 'function') {
        // Our own detail response is harvested below, without cloning it in the page hook.
        if (PAGE_WIN === window) this.directFetch = origFetch.bind(window);
        PAGE_WIN.fetch = function (input, init) {
          const url = typeof input === 'string' ? input : input?.url || input?.href;
          const headers = (init && init.headers) || (input && input.headers);
          const observed = QueryIdResolver.captureRequest(url, headers);
          const promise = origFetch.apply(this, arguments);
          if (observed) {
            promise.then(res => {
              if (!res || !res.ok || typeof res.clone !== 'function') return;
              res.clone().json().then(data => TweetCache.harvest(data)).catch(() => {});
            }).catch(() => {});
          }
          return promise;
        };
      }
    } catch (e) {
      /* ignore */
    }

    // 拦截 XMLHttpRequest
    try {
      const OrigXHR = PAGE_WIN.XMLHttpRequest;
      if (OrigXHR && OrigXHR.prototype) {
        const origOpen = OrigXHR.prototype.open;
        const origSetHeader = OrigXHR.prototype.setRequestHeader;
        const origSend = OrigXHR.prototype.send;

        OrigXHR.prototype.open = function (method, url) {
          this._tmdUrl = QueryIdResolver.isTarget(url) ? url : null;
          return origOpen.apply(this, arguments);
        };
        OrigXHR.prototype.setRequestHeader = function (name, value) {
          if (this._tmdUrl && String(name).toLowerCase() === 'authorization' && /^Bearer\s+/i.test(value)) {
            QueryIdResolver.interceptedBearer = value;
          }
          return origSetHeader.apply(this, arguments);
        };
        OrigXHR.prototype.send = function () {
          const url = this._tmdUrl;
          if (url) {
            QueryIdResolver.captureRequest(url, null);
            if (Config.GRAPHQL_ANY_RE.test(String(url))) {
              this.addEventListener('load', () => {
                try {
                  if (this.status >= 200 && this.status < 300) {
                    if (this.responseType === 'json') TweetCache.harvest(this.response);
                    else if (!this.responseType || this.responseType === 'text') TweetCache.harvest(JSON.parse(this.responseText));
                  }
                } catch (e) {
                  /* ignore */
                }
              }, { once: true });
            }
          }
          return origSend.apply(this, arguments);
        };
      }
    } catch (e) {
      /* ignore */
    }
  }

  static fromPerformance() {
    try {
      const entries = performance.getEntriesByType('resource') || [];
      for (let i = entries.length - 1; i >= 0; i--) {
        const name = entries[i].name || '';
        const id = QueryIdResolver.matchTweetResultQueryId(name);
        if (id) {
          QueryIdResolver.captureFeaturesFromUrl(name);
          return id;
        }
      }
    } catch (e) {
      /* ignore */
    }
    return null;
  }

  static async fromMainBundle() {
    try {
      const scripts = Array.from(document.querySelectorAll('script[src*="responsive-web"]'));
      const candidates = scripts
        .map(s => s.src)
        .filter(src => /main\.[^/]+\.js/.test(src) || /main\.js/.test(src));
      for (const src of candidates.slice(0, 3)) {
        try {
          const { ok, body: text } = await Utils.fetchText(src);
          if (!ok) continue;
          const re = /queryId:"([A-Za-z0-9_-]+)",operationName:"TweetResultByRestId"|operationName:"TweetResultByRestId"[^}]*queryId:"([A-Za-z0-9_-]+)"/g;
          const match = re.exec(text);
          if (match) return match[1] || match[2];
          const alt = text.match(/TweetResultByRestId.{0,80}?([A-Za-z0-9_-]{20,22})/);
          if (alt) return alt[1];
        } catch (e) {
          /* next */
        }
      }
    } catch (e) {
      /* ignore */
    }
    return null;
  }

  static async resolve(storage, forceRefresh = false) {
    if (!forceRefresh) {
      if (QueryIdResolver.interceptedId) return QueryIdResolver.interceptedId;
      const perf = QueryIdResolver.fromPerformance();
      if (perf) {
        QueryIdResolver.interceptedId = perf;
        if (storage) await storage.setSetting(Config.QUERY_ID_STORAGE_KEY, perf);
        return perf;
      }
      if (storage && storage.queryId) return storage.queryId;
    }

    this.refreshing ??= this.fromMainBundle().finally(() => { this.refreshing = null; });
    const fromBundle = await this.refreshing;
    if (fromBundle) {
      QueryIdResolver.interceptedId = fromBundle;
      if (storage) await storage.setSetting(Config.QUERY_ID_STORAGE_KEY, fromBundle);
      return fromBundle;
    }

    return QueryIdResolver.interceptedId || (storage && storage.queryId) || Config.DEFAULT_QUERY_ID;
  }

  static resolveBearer() {
    return this.interceptedBearer || Config.AUTH_TOKEN;
  }

  static resolveFeatures(storage) {
    return QueryIdResolver.interceptedFeatures
      || (storage && storage.features)
      || TwitterAPI.DEFAULT_FEATURES_QS;
  }
}

export class TwitterAPI {
  static DEFAULT_FEATURES_QS = JSON.stringify(Config.DEFAULT_FEATURES);

  static pending = new Map();
  static retryAt = 0;

  static fetchTweetJson(id, storage) {
    if (!this.pending.has(id)) {
      this.pending.set(id, this.loadTweet(id, storage).finally(() => this.pending.delete(id)));
    }
    return this.pending.get(id);
  }

  static async loadTweet(status_id, storage, forceRefresh = false) {
    // 优先命中被动缓存：0 毫秒、0 额外请求
    if (!forceRefresh) {
      const cached = TweetCache.get(status_id);
      if (cached) {
        const unwrapped = TweetUnwrapper.unwrap(cached);
        if (unwrapped?.legacy && TweetUnwrapper.getMedias(unwrapped).length) return unwrapped;
      }
    }

    if (Date.now() < this.retryAt) throw Object.assign(new Error('RATE_LIMIT'), { code: 'RATE_LIMIT' });
    const cookies = Utils.getCookie();
    const queryId = await QueryIdResolver.resolve(storage, forceRefresh);
    const bearer = QueryIdResolver.resolveBearer();
    const featuresQs = QueryIdResolver.resolveFeatures(storage);

    if (storage && QueryIdResolver.interceptedFeatures) {
      await storage.setSetting(Config.FEATURES_STORAGE_KEY, QueryIdResolver.interceptedFeatures);
    }

    const params = new URLSearchParams({
      variables: JSON.stringify({
        tweetId: status_id,
        with_rux_injections: false,
        includePromotedContent: true,
        withCommunity: true,
        withQuickPromoteEligibilityTweetFields: true,
        withBirdwatchNotes: true,
        withVoice: true,
        withV2Timeline: true
      }),
      features: featuresQs
    });
    const url = `https://${location.hostname}/i/api/graphql/${queryId}/TweetResultByRestId?${params.toString()}`;

    const headers = {
      authorization: bearer,
      'x-twitter-active-user': 'yes',
      'x-twitter-client-language': cookies.lang || 'en'
    };
    if (cookies.ct0) headers['x-csrf-token'] = cookies.ct0;
    if (cookies.gt) headers['x-guest-token'] = cookies.gt;

    const retryIfQueryIdChanged = async () => {
      const refreshed = await QueryIdResolver.resolve(storage, true);
      if (refreshed && refreshed !== queryId) {
        return TwitterAPI.loadTweet(status_id, storage, true);
      }
      return null;
    };

    const res = await Utils.fetchText(url, { headers, credentials: 'include' }, true, QueryIdResolver.directFetch);
    if (!res.ok) {
      if (!forceRefresh && (res.status === 400 || res.status === 404)) {
        const retried = await retryIfQueryIdChanged();
        if (retried) return retried;
      }
      if (res.status === 429) this.retryAt = Date.now() + 60000;
      const err = new Error('API_ERROR');
      err.code = res.status === 429 ? 'RATE_LIMIT' : 'API_ERROR';
      err.status = res.status;
      throw err;
    }

    const tweetDetail = res.body;
    const raw = tweetDetail.data?.tweetResult?.result;
    if (raw) TweetCache.harvest(raw);
    const tweet = TweetUnwrapper.unwrap(raw);
    if (!tweet || !tweet.legacy) {
      if (!forceRefresh) {
        const retried = await retryIfQueryIdChanged();
        if (retried) return retried;
      }
      const err = new Error('API_EXPIRED');
      err.code = 'API_EXPIRED';
      throw err;
    }

    // storage.setSetting 内置脏检查，仅在值变化时才落盘
    if (storage && queryId) {
      await storage.setSetting(Config.QUERY_ID_STORAGE_KEY, queryId);
    }
    return tweet;
  }

  // 纯图片 DOM 直取兜底：当 GraphQL 全部失败时，直接从页面 <img> 提取原图 URL
  static fallbackExtractPhotosFromDOM(container, statusId, index = null) {
    if (!container) return [];
    const seen = new Set();
    const photos = [];
    for (const img of container.querySelectorAll('img[src*="pbs.twimg.com/media/"]')) {
      const href = img.closest('a[href*="/status/"]')?.href || '';
      const match = href.match(/\/status\/(\d+)\/photo\/(\d+)/);
      if (!match || match[1] !== String(statusId) || (index && +index !== +match[2])) continue;
      const src = Utils.photoUrl(img.src, 'orig');
      if (seen.has(src)) continue;
      seen.add(src);
      photos.push({ type: 'photo', media_url_https: src, position: +match[2] });
    }
    return photos.sort((a, b) => a.position - b.position);
  }
}
