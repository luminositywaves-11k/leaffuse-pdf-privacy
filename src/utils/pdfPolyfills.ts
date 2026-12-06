/**
 * Global ECMAScript polyfills for modern features required by pdfjs-dist v6.5+.
 * Also provides a shared PDFDocumentProxy bridge so PdfViewer and documentEngine
 * reuse the exact same open PDFDocumentProxy without re-parsing large 200+ page PDFs.
 */

const hadNativeFeatures =
  typeof globalThis !== 'undefined' &&
  (globalThis as any).__LF_NEEDS_WORKER_POLYFILL__ !== true &&
  typeof (globalThis as any).Iterator === 'function' &&
  typeof (globalThis as any).Iterator?.prototype?.join === 'function' &&
  typeof (globalThis as any).Iterator?.prototype?.filter === 'function' &&
  typeof (globalThis as any).Iterator?.prototype?.toArray === 'function' &&
  typeof (Promise as any).try === 'function' &&
  typeof (Promise as any).withResolvers === 'function' &&
  typeof (Math as any).sumPrecise === 'function' &&
  typeof (URL as any).parse === 'function' &&
  typeof (Uint8Array.prototype as any).toHex === 'function' &&
  typeof (Uint8Array as any).fromHex === 'function' &&
  typeof (Uint8Array as any).fromBase64 === 'function' &&
  typeof (Uint8Array.prototype as any).toBase64 === 'function' &&
  typeof (Map.prototype as any).getOrInsertComputed === 'function' &&
  typeof (Map.prototype as any).getOrInsert === 'function' &&
  typeof (WeakMap.prototype as any).getOrInsertComputed === 'function' &&
  typeof (WeakMap.prototype as any).getOrInsert === 'function' &&
  typeof (Set.prototype as any).union === 'function';

export const PDF_POLYFILL_SOURCE = `
(function(g) {
  if (!g) return;
  try {
    var iterProto = null;
    try {
      iterProto = Object.getPrototypeOf(Object.getPrototypeOf([][Symbol.iterator]()));
    } catch (e) {}
    if (!iterProto || iterProto === Object.prototype) {
      iterProto = {};
    }
    if (typeof g.Iterator === 'undefined') {
      var IterCtor = function Iterator() {};
      IterCtor.prototype = iterProto;
      try {
        Object.defineProperty(iterProto, 'constructor', {
          value: IterCtor,
          writable: true,
          configurable: true
        });
      } catch (e) {}
      g.Iterator = IterCtor;
    } else if (!g.Iterator.prototype) {
      g.Iterator.prototype = iterProto;
    }
    var P = g.Iterator.prototype || iterProto;
    var wrapIter = function(nextFn) {
      var it = Object.create(P);
      it.next = nextFn;
      it[Symbol.iterator] = function() { return this; };
      return it;
    };
    if (typeof g.Iterator.from !== 'function') {
      g.Iterator.from = function(O) {
        if (O == null) throw new TypeError('Iterator.from called on null or undefined');
        if (typeof O[Symbol.iterator] === 'function') {
          var got = O[Symbol.iterator]();
          if (got && typeof got.next === 'function') return got;
        }
        if (typeof O.next === 'function') {
          return wrapIter(function() { return O.next(); });
        }
        throw new TypeError('Object is not iterable');
      };
    }
    if (typeof P[Symbol.iterator] !== 'function') {
      P[Symbol.iterator] = function() { return this; };
    }
    if (typeof P.map !== 'function') {
      P.map = function(mapper) {
        var self = this, counter = 0;
        return wrapIter(function() {
          var step = self.next();
          if (step.done) return { value: undefined, done: true };
          return { value: mapper(step.value, counter++), done: false };
        });
      };
    }
    if (typeof P.filter !== 'function') {
      P.filter = function(predicate) {
        var self = this, counter = 0;
        return wrapIter(function() {
          while (true) {
            var step = self.next();
            if (step.done) return { value: undefined, done: true };
            if (predicate(step.value, counter++)) return { value: step.value, done: false };
          }
        });
      };
    }
    if (typeof P.take !== 'function') {
      P.take = function(limit) {
        var self = this, remaining = Math.max(0, Math.trunc(Number(limit) || 0));
        return wrapIter(function() {
          if (remaining <= 0) {
            if (typeof self.return === 'function') try { self.return(); } catch (e) {}
            return { value: undefined, done: true };
          }
          remaining--;
          return self.next();
        });
      };
    }
    if (typeof P.drop !== 'function') {
      P.drop = function(limit) {
        var self = this, toDrop = Math.max(0, Math.trunc(Number(limit) || 0)), dropped = false;
        return wrapIter(function() {
          if (!dropped) {
            dropped = true;
            while (toDrop > 0) {
              var s = self.next();
              if (s.done) return { value: undefined, done: true };
              toDrop--;
            }
          }
          return self.next();
        });
      };
    }
    if (typeof P.flatMap !== 'function') {
      P.flatMap = function(mapper) {
        var self = this, counter = 0, inner = null;
        return wrapIter(function() {
          while (true) {
            if (inner) {
              var innerStep = inner.next();
              if (!innerStep.done) return innerStep;
              inner = null;
            }
            var step = self.next();
            if (step.done) return { value: undefined, done: true };
            inner = g.Iterator.from(mapper(step.value, counter++));
          }
        });
      };
    }
    if (typeof P.reduce !== 'function') {
      P.reduce = function(reducer) {
        var hasAcc = arguments.length > 1, acc = arguments[1], counter = 0, step;
        while (!(step = this.next()).done) {
          if (!hasAcc) { acc = step.value; hasAcc = true; }
          else { acc = reducer(acc, step.value, counter); }
          counter++;
        }
        if (!hasAcc) throw new TypeError('Reduce of empty iterator with no initial value');
        return acc;
      };
    }
    if (typeof P.toArray !== 'function') {
      P.toArray = function() {
        var out = [], step;
        while (!(step = this.next()).done) out.push(step.value);
        return out;
      };
    }
    if (typeof P.forEach !== 'function') {
      P.forEach = function(fn) {
        var counter = 0, step;
        while (!(step = this.next()).done) fn(step.value, counter++);
      };
    }
    if (typeof P.some !== 'function') {
      P.some = function(predicate) {
        var counter = 0, step;
        while (!(step = this.next()).done) {
          if (predicate(step.value, counter++)) {
            if (typeof this.return === 'function') try { this.return(); } catch (e) {}
            return true;
          }
        }
        return false;
      };
    }
    if (typeof P.every !== 'function') {
      P.every = function(predicate) {
        var counter = 0, step;
        while (!(step = this.next()).done) {
          if (!predicate(step.value, counter++)) {
            if (typeof this.return === 'function') try { this.return(); } catch (e) {}
            return false;
          }
        }
        return true;
      };
    }
    if (typeof P.find !== 'function') {
      P.find = function(predicate) {
        var counter = 0, step;
        while (!(step = this.next()).done) {
          if (predicate(step.value, counter++)) {
            if (typeof this.return === 'function') try { this.return(); } catch (e) {}
            return step.value;
          }
        }
        return undefined;
      };
    }
    if (typeof P.join !== 'function') {
      P.join = function(sep) {
        var out = [], step;
        while (!(step = this.next()).done) out.push(step.value);
        return out.join(sep === undefined ? ',' : sep);
      };
    }
  } catch (e) {}
  if (typeof Object.hasOwn !== 'function') {
    Object.hasOwn = function(o, p) {
      return Object.prototype.hasOwnProperty.call(Object(o), p);
    };
  }
  if (typeof Promise.try !== 'function') {
    Promise.try = function(fn) {
      var args = Array.prototype.slice.call(arguments, 1);
      return new Promise(function(resolve) { resolve(fn.apply(undefined, args)); });
    };
  }
  if (typeof Promise.withResolvers !== 'function') {
    Promise.withResolvers = function() {
      var resolve, reject;
      var promise = new Promise(function(res, rej) { resolve = res; reject = rej; });
      return { promise: promise, resolve: resolve, reject: reject };
    };
  }
  if (typeof Math.sumPrecise !== 'function') {
    Math.sumPrecise = function(iterable) {
      var sum = 0, comp = 0, count = 0;
      var iter = iterable && iterable[Symbol.iterator] ? iterable[Symbol.iterator]() : null;
      if (!iter) throw new TypeError('Math.sumPrecise requires an iterable');
      var step;
      while (!(step = iter.next()).done) {
        var val = step.value;
        if (typeof val !== 'number') throw new TypeError('Math.sumPrecise elements must be numbers');
        if (Number.isNaN(val)) return NaN;
        if (!Number.isFinite(val)) {
          if (count > 0 && !Number.isFinite(sum) && sum !== val) return NaN;
          sum += val;
          count++;
          continue;
        }
        var t = sum + val;
        if (Math.abs(sum) >= Math.abs(val)) {
          comp += (sum - t) + val;
        } else {
          comp += (val - t) + sum;
        }
        sum = t;
        count++;
      }
      return count === 0 ? -0 : sum + comp;
    };
  }
  if (typeof URL !== 'undefined' && typeof URL.parse !== 'function') {
    URL.parse = function(url, base) {
      try {
        return base !== undefined ? new URL(url, base) : new URL(url);
      } catch (e) {
        return null;
      }
    };
  }
  if (typeof RegExp.escape !== 'function') {
    RegExp.escape = function(str) {
      return String(str).replace(/[.*+?^\${}()|[\\]\\\\]/g, '\\\\$&');
    };
  }
  if (typeof Uint8Array !== 'undefined') {
    if (typeof Uint8Array.prototype.toHex !== 'function') {
      Uint8Array.prototype.toHex = function() {
        var hex = '';
        for (var i = 0; i < this.length; i++) {
          hex += this[i].toString(16).padStart(2, '0');
        }
        return hex;
      };
    }
    if (typeof Uint8Array.prototype.setFromHex !== 'function') {
      Uint8Array.prototype.setFromHex = function(hex) {
        var bytes = (String(hex).match(/.{1,2}/g) || []).map(function(b) { return parseInt(b, 16); });
        this.set(bytes);
        return { read: bytes.length * 2, written: bytes.length };
      };
    }
    if (typeof Uint8Array.fromHex !== 'function') {
      Uint8Array.fromHex = function(hex) {
        var clean = String(hex);
        var out = new Uint8Array(Math.floor(clean.length / 2));
        for (var i = 0; i < out.length; i++) {
          out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
        }
        return out;
      };
    }
    if (typeof Uint8Array.prototype.toBase64 !== 'function') {
      Uint8Array.prototype.toBase64 = function(opts) {
        var alphabet = (opts && opts.alphabet === 'base64url')
          ? 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
          : 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
        var omitPad = !!(opts && opts.omitPadding);
        var out = '', len = this.length, i = 0;
        while (i + 2 < len) {
          var n = (this[i] << 16) | (this[i + 1] << 8) | this[i + 2];
          out += alphabet[(n >> 18) & 63] + alphabet[(n >> 12) & 63] + alphabet[(n >> 6) & 63] + alphabet[n & 63];
          i += 3;
        }
        var rem = len - i;
        if (rem === 1) {
          var n1 = this[i] << 16;
          out += alphabet[(n1 >> 18) & 63] + alphabet[(n1 >> 12) & 63] + (omitPad ? '' : '==');
        } else if (rem === 2) {
          var n2 = (this[i] << 16) | (this[i + 1] << 8);
          out += alphabet[(n2 >> 18) & 63] + alphabet[(n2 >> 12) & 63] + alphabet[(n2 >> 6) & 63] + (omitPad ? '' : '=');
        }
        return out;
      };
    }
    if (typeof Uint8Array.fromBase64 !== 'function') {
      Uint8Array.fromBase64 = function(str) {
        var clean = String(str || '').replace(/[\\r\\n\\t ]+/g, '').replace(/-/g, '+').replace(/_/g, '/');
        while (clean.length % 4 !== 0) clean += '=';
        if (typeof atob === 'function') {
          var bin = atob(clean);
          var out = new Uint8Array(bin.length);
          for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
          return out;
        }
        var chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
        var bytes = [];
        for (var j = 0; j < clean.length; j += 4) {
          var c0 = chars.indexOf(clean[j]), c1 = chars.indexOf(clean[j + 1]);
          var c2 = clean[j + 2] === '=' ? -1 : chars.indexOf(clean[j + 2]);
          var c3 = clean[j + 3] === '=' ? -1 : chars.indexOf(clean[j + 3]);
          if (c0 < 0 || c1 < 0) break;
          bytes.push((c0 << 2) | (c1 >> 4));
          if (c2 >= 0) bytes.push(((c1 & 15) << 4) | (c2 >> 2));
          if (c3 >= 0) bytes.push(((c2 & 3) << 6) | c3);
        }
        return new Uint8Array(bytes);
      };
    }
    if (typeof Uint8Array.prototype.setFromBase64 !== 'function') {
      Uint8Array.prototype.setFromBase64 = function(str) {
        var decoded = Uint8Array.fromBase64(str);
        var written = Math.min(this.length, decoded.length);
        for (var i = 0; i < written; i++) this[i] = decoded[i];
        return { read: String(str || '').length, written: written };
      };
    }
  }
  if (typeof Response !== 'undefined' && Response.prototype && typeof Response.prototype.bytes !== 'function') {
    Response.prototype.bytes = function() {
      return this.arrayBuffer().then(function(buf) { return new Uint8Array(buf); });
    };
  }
  if (typeof Blob !== 'undefined' && Blob.prototype && typeof Blob.prototype.bytes !== 'function') {
    Blob.prototype.bytes = function() {
      return this.arrayBuffer().then(function(buf) { return new Uint8Array(buf); });
    };
  }
  if (typeof ReadableStream !== 'undefined' && ReadableStream.prototype && typeof ReadableStream.prototype[Symbol.asyncIterator] !== 'function') {
    ReadableStream.prototype[Symbol.asyncIterator] = function() {
      var reader = this.getReader();
      return {
        next: function() { return reader.read(); },
        return: function() {
          reader.releaseLock();
          return Promise.resolve({ value: undefined, done: true });
        },
        [Symbol.asyncIterator]: function() { return this; }
      };
    };
  }
  if (typeof Map.prototype.getOrInsertComputed !== 'function') {
    Map.prototype.getOrInsertComputed = function(key, callback) {
      if (this.has(key)) return this.get(key);
      var value = callback(key);
      this.set(key, value);
      return value;
    };
  }
  if (typeof Map.prototype.getOrInsert !== 'function') {
    Map.prototype.getOrInsert = function(key, defaultValue) {
      if (this.has(key)) return this.get(key);
      this.set(key, defaultValue);
      return defaultValue;
    };
  }
  if (typeof WeakMap !== 'undefined') {
    if (typeof WeakMap.prototype.getOrInsertComputed !== 'function') {
      WeakMap.prototype.getOrInsertComputed = function(key, callback) {
        if (this.has(key)) return this.get(key);
        var value = callback(key);
        this.set(key, value);
        return value;
      };
    }
    if (typeof WeakMap.prototype.getOrInsert !== 'function') {
      WeakMap.prototype.getOrInsert = function(key, defaultValue) {
        if (this.has(key)) return this.get(key);
        this.set(key, defaultValue);
        return defaultValue;
      };
    }
  }
  if (typeof Set !== 'undefined' && Set.prototype) {
    if (typeof Set.prototype.union !== 'function') {
      Set.prototype.union = function(other) {
        var out = new Set(this);
        if (other && typeof other.forEach === 'function') other.forEach(function(v) { out.add(v); });
        return out;
      };
    }
    if (typeof Set.prototype.intersection !== 'function') {
      Set.prototype.intersection = function(other) {
        var out = new Set();
        this.forEach(function(v) { if (other && other.has && other.has(v)) out.add(v); });
        return out;
      };
    }
    if (typeof Set.prototype.difference !== 'function') {
      Set.prototype.difference = function(other) {
        var out = new Set();
        this.forEach(function(v) { if (!other || !other.has || !other.has(v)) out.add(v); });
        return out;
      };
    }
  }
})(typeof globalThis !== 'undefined' ? globalThis : self);
`;

// Execute PDF_POLYFILL_SOURCE immediately in the main thread as well
try {
  new Function(PDF_POLYFILL_SOURCE)();
} catch {}

let cachedWorkerBlobUrl: string | null = null;

/**
 * Only spawns a polyfilled module Worker when the host browser natively lacks ES2025 APIs
 * required by pdf.worker.min.mjs. Buffers any initial messages sent while the worker module
 * is finishing async import so opening a PDF in the first seconds never drops handshake messages.
 */
export function createPolyfilledPdfWorker(rawWorkerUrl: string): Worker | null {
  if (hadNativeFeatures) return null;
  if (typeof window === 'undefined' || typeof Worker === 'undefined') return null;
  try {
    if (!cachedWorkerBlobUrl) {
      const absWorkerUrl = new URL(rawWorkerUrl, window.location.href).href;
      const bootstrapCode = `${PDF_POLYFILL_SOURCE}
var __lfPendingMessages = [];
var __lfBufferHandler = function(ev) {
  __lfPendingMessages.push(ev);
};
self.addEventListener('message', __lfBufferHandler);
import(${JSON.stringify(absWorkerUrl)})
  .then(function() {
    self.removeEventListener('message', __lfBufferHandler);
    var queued = __lfPendingMessages.splice(0, __lfPendingMessages.length);
    for (var i = 0; i < queued.length; i++) {
      var orig = queued[i];
      if (typeof self.onmessage === 'function') {
        self.onmessage.call(self, orig);
      } else {
        self.dispatchEvent(new MessageEvent('message', { data: orig.data, ports: orig.ports }));
      }
    }
  })
  .catch(function(e) {
    self.removeEventListener('message', __lfBufferHandler);
    console.warn('Polyfilled worker import failed:', e);
  });
`;
      const blob = new Blob([bootstrapCode], { type: 'text/javascript' });
      cachedWorkerBlobUrl = URL.createObjectURL(blob);
    }
    return new Worker(cachedWorkerBlobUrl, { type: 'module' });
  } catch {
    return null;
  }
}

// Shared open PDFDocumentProxy registry keyed by Blob (plus size/type fallback) so text extraction
// and OCR reuse the exact live PDF handle already opened by PdfViewer without re-parsing large PDFs.
const sharedPdfProxyByBlob = new WeakMap<Blob, any>();
const sharedPdfProxyBySignature = new Map<string, any>();

export function registerSharedPdfProxy(blob: Blob | undefined | null, pdfProxy: any): void {
  if (!blob || !pdfProxy) return;
  try {
    sharedPdfProxyByBlob.set(blob, pdfProxy);
    if (blob.size > 0) {
      const sig = `${blob.size}::${blob.type || 'application/pdf'}`;
      if (sharedPdfProxyBySignature.has(sig)) {
        sharedPdfProxyBySignature.delete(sig);
      }
      sharedPdfProxyBySignature.set(sig, pdfProxy);
      while (sharedPdfProxyBySignature.size > 4) {
        const oldestKey = sharedPdfProxyBySignature.keys().next().value;
        if (!oldestKey) break;
        sharedPdfProxyBySignature.delete(oldestKey);
      }
    }
  } catch {}
}

function isPdfProxyAlive(proxy: any): boolean {
  if (!proxy) return false;
  if (proxy.destroyed) return false;
  if (proxy._transport && proxy._transport.destroyed) return false;
  return true;
}

export function getSharedPdfProxy(blob: Blob | undefined | null): any | null {
  if (!blob) return null;
  try {
    const proxy = sharedPdfProxyByBlob.get(blob);
    if (isPdfProxyAlive(proxy)) return proxy;
    if (blob.size > 0) {
      const sig = `${blob.size}::${blob.type || 'application/pdf'}`;
      const sigProxy = sharedPdfProxyBySignature.get(sig);
      if (isPdfProxyAlive(sigProxy)) return sigProxy;
    }
  } catch {}
  return null;
}

export {};
