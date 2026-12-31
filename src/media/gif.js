export class AnimatedGif {
  // Return a local color table and one palette index per pixel.
  static indexFrame(rgba) {
    // RGB555 gives 32,768 possible bins. Keep first-seen order for stable palette ties.
    const histogram = new Array(32768);
    const colors = [];
    const pixels = new Uint8Array(rgba.length / 4);
    const bins = new Uint16Array(pixels.length);
    for (let p = 0; p < pixels.length; p++) {
      const i = p * 4;
      const r = rgba[i], g = rgba[i + 1], b = rgba[i + 2];
      const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
      bins[p] = key;
      let bin = histogram[key];
      if (!bin) {
        bin = { key, rgb: [0, 0, 0], count: 0 };
        histogram[key] = bin;
        colors.push(bin);
      }
      bin.rgb[0] += r;
      bin.rgb[1] += g;
      bin.rgb[2] += b;
      bin.count++;
    }
    for (const color of colors) color.rgb = color.rgb.map(sum => sum / color.count);
    const palette = new Uint8Array(256 * 3);
    const lookup = new Uint8Array(32768);
    let entries = 0;
    function partition(group, depth) {
      if (group.length === 1 || depth === 8) {
        const sums = [0, 0, 0];
        let count = 0;
        for (const color of group) {
          lookup[color.key] = entries;
          count += color.count;
          for (let c = 0; c < 3; c++) sums[c] += color.rgb[c] * color.count;
        }
        palette.set(sums.map(sum => Math.round(sum / count)), entries++ * 3);
        return;
      }
      const low = [255, 255, 255], high = [0, 0, 0];
      for (const { rgb } of group) {
        for (let c = 0; c < 3; c++) {
          low[c] = Math.min(low[c], rgb[c]);
          high[c] = Math.max(high[c], rgb[c]);
        }
      }
      const ranges = high.map((value, c) => value - low[c]);
      const channel = ranges.indexOf(Math.max(...ranges));
      group.sort((a, b) => a.rgb[channel] - b.rgb[channel]);
      const mid = group.length >> 1;
      partition(group.slice(0, mid), depth + 1);
      partition(group.slice(mid), depth + 1);
    }
    partition(colors, 0);
    for (let p = 0; p < pixels.length; p++) pixels[p] = lookup[bins[p]];
    return { palette, pixels };
  }

  static compress(pixels) {
    const clear = 256, end = 257;
    // Fewer than 4096 codes per GIF dictionary. Zero means an unused slot.
    const keys = new Int32Array(8192);
    const codes = new Uint16Array(8192);
    let next = 258, width = 9;
    const packed = new Uint8Array(pixels.length * 2 + 8);
    let length = 0, buffer = 0, bits = 0;
    function emit(code) {
      buffer |= code << bits;
      bits += width;
      while (bits >= 8) {
        packed[length++] = buffer & 255;
        buffer >>>= 8;
        bits -= 8;
      }
    }
    emit(clear);
    let prefix = pixels[0];
    for (let i = 1; i < pixels.length; i++) {
      const symbol = pixels[i];
      const key = prefix * 256 + symbol;
      let slot = Math.imul(key, 0x9e3779b1) >>> 19;
      while (codes[slot] && keys[slot] !== key) slot = (slot + 1) & 8191;
      const match = codes[slot];
      if (match) {
        prefix = match;
        continue;
      }
      emit(prefix);
      if (next < 4096) {
        keys[slot] = key;
        codes[slot] = next++;
        if (next > (1 << width) && width < 12) width++;
      } else {
        emit(clear);
        codes.fill(0);
        next = 258;
        width = 9;
      }
      prefix = symbol;
    }
    emit(prefix);
    if (next === (1 << width) && width < 12) width++;
    emit(end);
    if (bits) packed[length++] = buffer & 255;
    // GIF image data uses length-prefixed blocks of up to 255 bytes.
    const blocks = new Uint8Array(2 + length + Math.ceil(length / 255));
    blocks[0] = 8;
    let offset = 1;
    for (let start = 0; start < length; start += 255) {
      const chunk = packed.subarray(start, Math.min(start + 255, length));
      blocks[offset++] = chunk.length;
      blocks.set(chunk, offset);
      offset += chunk.length;
    }
    return blocks;
  }

  static waitForVideo(video, event, update, signal) {
    return new Promise((resolve, reject) => {
      const cancel = () => finish(new Error('Encoding stopped'));
      const finish = error => {
        signal?.removeEventListener('abort', cancel);
        clearTimeout(timer);
        video.removeEventListener(event, ready);
        video.removeEventListener('error', failed);
        if (error) reject(error);
        else resolve();
      };
      const ready = () => finish();
      const failed = () => finish(new Error('GIF video decoding failed'));
      const timer = setTimeout(() => finish(new Error('GIF video decoding timed out')), 30000);
      if (signal?.aborted) return cancel();
      signal?.addEventListener('abort', cancel, { once: true });
      video.addEventListener(event, ready);
      video.addEventListener('error', failed);
      try { update(); } catch (error) { finish(error); }
    });
  }

  // Keep one frame in flight. Restricted WebViews can run the same codec locally.
  static encoder() {
    let worker;
    const stop = () => { worker?.terminate(); worker = null; };
    try {
      const source = `const codec = { ${this.indexFrame.toString()}, ${this.compress.toString()} };
        onmessage = ({ data }) => {
          const { palette, pixels } = codec.indexFrame(data);
          const blocks = codec.compress(pixels);
          postMessage({ palette, blocks }, [palette.buffer, blocks.buffer]);
        };`;
      const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
      try { worker = new Worker(url); } finally { URL.revokeObjectURL(url); }
    } catch { stop(); }
    return {
      stop,
      async frame(ctx, w, h, signal) {
        if (worker) {
          const data = ctx.getImageData(0, 0, w, h).data;
          try {
            signal?.throwIfAborted();
            return await new Promise((resolve, reject) => {
              const abort = () => done(reject)(new Error('Encoding stopped'));
              const timer = setTimeout(abort, 20000);
              const done = fn => value => {
                clearTimeout(timer);
                signal?.removeEventListener('abort', abort);
                fn(value);
              };
              worker.onmessage = done(e => resolve(e.data));
              worker.onerror = done(reject);
              signal?.addEventListener('abort', abort, { once: true });
              try { worker.postMessage(data, [data.buffer]); } catch (e) { done(reject)(e); }
            });
          } catch { stop(); }
        }
        signal?.throwIfAborted();
        await new Promise(resolve => setTimeout(resolve, 0));
        const { palette, pixels } = AnimatedGif.indexFrame(ctx.getImageData(0, 0, w, h).data);
        return { palette, blocks: AnimatedGif.compress(pixels) };
      }
    };
  }

  static async fromBlob(source, { signal, onProgress } = {}) {
    if (/^GIF8[79]a$/.test(await source.slice(0, 6).text())) return source.slice(0, source.size, 'image/gif');
    const codec = this.encoder();
    const video = document.createElement('video');
    const url = URL.createObjectURL(source);
    try {
      video.preload = 'auto';
      video.muted = true;
      await this.waitForVideo(video, 'loadeddata', () => { video.src = url; }, signal);
      const { videoWidth: w, videoHeight: h, duration } = video;
      if (!w || !h || w > 65535 || h > 65535 || !Number.isFinite(duration) || duration <= 0)
        throw new Error('Invalid GIF source dimensions or duration');
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      const size = [w & 255, w >> 8, h & 255, h >> 8];
      const parts = ['GIF89a', Uint8Array.from([...size, 0x70, 0, 0, 0x21, 0xff, 11]),
               'NETSCAPE2.0', Uint8Array.of(3, 1, 0, 0, 0)];
      const frames = Math.max(1, Math.round(duration * 15));
      let percent = -1;
      for (let i = 0; i < frames; i++) {
        signal?.throwIfAborted();
        const next = Math.floor(i * 100 / frames);
        if (percent !== next) onProgress?.(percent = next);
        const time = i * duration / frames;
        if (i) await this.waitForVideo(video, 'seeked', () => { video.currentTime = time + duration / (2 * frames); }, signal);
        ctx.drawImage(video, 0, 0);
        const { palette, blocks } = await codec.frame(ctx, w, h, signal);
        const delay = Math.max(1, Math.round((i + 1) * duration * 100 / frames) - Math.round(time * 100));
        parts.push(Uint8Array.from([0x21, 0xf9, 4, 4, delay & 255, delay >> 8, 0, 0,
                      0x2c, 0, 0, 0, 0, ...size, 0x87]), palette, blocks);
      }
      signal?.throwIfAborted();
      onProgress?.(100);
      parts.push(Uint8Array.of(0x3b));
      return new Blob(parts, { type: 'image/gif' });
    } finally {
      codec.stop();
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(url);
    }
  }
}
