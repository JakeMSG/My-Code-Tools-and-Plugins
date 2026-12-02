'use strict';

(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.NcaeCuts = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  function finite(value) {
    return typeof value === 'number' && Number.isFinite(value);
  }

  function rectPixelBounds(cut) {
    if (!cut || !finite(cut.x) || !finite(cut.y) || !finite(cut.w) || !finite(cut.h)) return null;
    const expand = finite(cut.expand) ? cut.expand : 0;
    if (cut.w === 0 || cut.h === 0) return null;
    const x0 = Math.floor(cut.x - expand);
    const y0 = Math.floor(cut.y - expand);
    const x1 = Math.ceil(cut.x + cut.w + expand);
    const y1 = Math.ceil(cut.y + cut.h + expand);
    if (x1 <= x0 || y1 <= y0) return null;
    return { x0, y0, x1, y1 };
  }

  function ovalModel(cut, expandOverride) {
    if (!cut || !finite(cut.x) || !finite(cut.y) || !finite(cut.w) || !finite(cut.h)) return null;
    const expand = expandOverride === undefined
      ? (finite(cut.expand) ? cut.expand : 0)
      : expandOverride;
    return {
      cx: cut.x + cut.w / 2,
      cy: cut.y + cut.h / 2,
      rx: Math.abs(cut.w) / 2 + expand,
      ry: Math.abs(cut.h) / 2 + expand
    };
  }

  function ovalCovers(model, px, py) {
    if (!model || model.rx <= 0 || model.ry <= 0) return false;
    const dx = (px + 0.5 - model.cx) / model.rx;
    const dy = (py + 0.5 - model.cy) / model.ry;
    return dx * dx + dy * dy <= 1;
  }

  function clipRange(start, end, limit) {
    const a = start < 0 ? 0 : start;
    const b = end > limit ? limit : end;
    return b > a ? { a, b } : null;
  }

  function blitRect(out, cut, width, height) {
    const bounds = rectPixelBounds(cut);
    if (!bounds) return;
    const xRange = clipRange(bounds.x0, bounds.x1, width);
    const yRange = clipRange(bounds.y0, bounds.y1, height);
    if (!xRange || !yRange) return;
    for (let y = yRange.a; y < yRange.b; y += 1) {
      const row = y * width;
      for (let x = xRange.a; x < xRange.b; x += 1) out[row + x] = 1;
    }
  }

  function blitOval(out, cut, width, height) {
    const model = ovalModel(cut);
    if (!model || model.rx <= 0 || model.ry <= 0) return;
    const xRange = clipRange(Math.floor(model.cx - model.rx), Math.ceil(model.cx + model.rx), width);
    const yRange = clipRange(Math.floor(model.cy - model.ry), Math.ceil(model.cy + model.ry), height);
    if (!xRange || !yRange) return;
    for (let y = yRange.a; y < yRange.b; y += 1) {
      const row = y * width;
      for (let x = xRange.a; x < xRange.b; x += 1) {
        if (ovalCovers(model, x, y)) out[row + x] = 1;
      }
    }
  }

  function dilateSquare(src, width, height, radius) {
    const amount = radius | 0;
    if (!amount) return src;
    const abs = Math.abs(amount);
    const tmp = new Uint8Array(width * height);
    const dest = new Uint8Array(width * height);
    const prefix = new Int32Array(width + 1);
    const grow = amount > 0;
    for (let y = 0; y < height; y += 1) {
      const row = y * width;
      prefix[0] = 0;
      for (let x = 0; x < width; x += 1) prefix[x + 1] = prefix[x] + (src[row + x] ? 1 : 0);
      for (let x = 0; x < width; x += 1) {
        const left = x - abs;
        const right = x + abs;
        if (!grow && (left < 0 || right >= width)) continue;
        const a = left < 0 ? 0 : left;
        const b = right >= width ? width - 1 : right;
        const sum = prefix[b + 1] - prefix[a];
        tmp[row + x] = grow ? (sum > 0 ? 1 : 0) : (sum === (b - a + 1) ? 1 : 0);
      }
    }
    const prefixY = new Int32Array(height + 1);
    for (let x = 0; x < width; x += 1) {
      prefixY[0] = 0;
      for (let y = 0; y < height; y += 1) prefixY[y + 1] = prefixY[y] + tmp[y * width + x];
      for (let y = 0; y < height; y += 1) {
        const top = y - abs;
        const bottom = y + abs;
        if (!grow && (top < 0 || bottom >= height)) continue;
        const a = top < 0 ? 0 : top;
        const b = bottom >= height ? height - 1 : bottom;
        const sum = prefixY[b + 1] - prefixY[a];
        dest[y * width + x] = grow ? (sum > 0 ? 1 : 0) : (sum === (b - a + 1) ? 1 : 0);
      }
    }
    return dest;
  }

  function shiftMask(src, width, height, dx, dy, bounds) {
    const dest = new Uint8Array(src.length);
    const box = bounds && bounds.x1 > bounds.x0 ? bounds : { x0: 0, y0: 0, x1: width, y1: height };
    const xRange = clipRange(box.x0 + dx, box.x1 + dx, width);
    const yRange = clipRange(box.y0 + dy, box.y1 + dy, height);
    if (!xRange || !yRange) return dest;
    for (let y = yRange.a; y < yRange.b; y += 1) {
      const srcRow = (y - dy) * width;
      const dstRow = y * width;
      for (let x = xRange.a; x < xRange.b; x += 1) {
        if (src[srcRow + (x - dx)]) dest[dstRow + x] = 1;
      }
    }
    return dest;
  }

  function blitBrush(out, cut, width, height) {
    const src = cut && cut.mask;
    if (!src || src.length !== out.length) return;
    const dx = cut.dx | 0;
    const dy = cut.dy | 0;
    const expand = cut.expand | 0;
    const bounds = cut.bounds && cut.bounds.x1 > cut.bounds.x0 ? cut.bounds : null;
    if (!bounds) return;
    if (!dx && !dy && !expand) {
      const xRange = clipRange(bounds.x0, bounds.x1, width);
      const yRange = clipRange(bounds.y0, bounds.y1, height);
      if (!xRange || !yRange) return;
      for (let y = yRange.a; y < yRange.b; y += 1) {
        const row = y * width;
        for (let x = xRange.a; x < xRange.b; x += 1) {
          if (src[row + x]) out[row + x] = 1;
        }
      }
      return;
    }
    const shaped = (!dx && !dy) ? src : shiftMask(src, width, height, dx, dy, bounds);
    const applied = expand ? dilateSquare(shaped, width, height, expand) : shaped;
    const margin = expand > 0 ? expand : 0;
    const xRange = clipRange(bounds.x0 + dx - margin, bounds.x1 + dx + margin, width);
    const yRange = clipRange(bounds.y0 + dy - margin, bounds.y1 + dy + margin, height);
    if (!xRange || !yRange) return;
    for (let y = yRange.a; y < yRange.b; y += 1) {
      const row = y * width;
      for (let x = xRange.a; x < xRange.b; x += 1) {
        if (applied[row + x]) out[row + x] = 1;
      }
    }
  }

  function buildMask(width, height, cuts) {
    const w = width | 0;
    const h = height | 0;
    if (w <= 0 || h <= 0) throw new Error('Picture size is invalid.');
    const out = new Uint8Array(w * h);
    const list = Array.isArray(cuts) ? cuts : [];
    for (let i = 0; i < list.length; i += 1) {
      const cut = list[i];
      if (!cut) continue;
      if (cut.type === 'rect') blitRect(out, cut, w, h);
      else if (cut.type === 'oval') blitOval(out, cut, w, h);
      else if (cut.type === 'brush') blitBrush(out, cut, w, h);
    }
    return out;
  }

  function coversPixel(cut, px, py, width, height) {
    if (!cut || px < 0 || py < 0 || px >= width || py >= height) return false;
    if (cut.type === 'rect') {
      const bounds = rectPixelBounds(cut);
      return !!bounds && px >= bounds.x0 && px < bounds.x1 && py >= bounds.y0 && py < bounds.y1;
    }
    if (cut.type === 'oval') return ovalCovers(ovalModel(cut), px, py);
    if (cut.type !== 'brush' || !cut.mask) return false;
    const expand = cut.expand | 0;
    const sx = px - (cut.dx | 0);
    const sy = py - (cut.dy | 0);
    if (!expand) {
      return sx >= 0 && sy >= 0 && sx < width && sy < height && !!cut.mask[sy * width + sx];
    }
    if (expand > 0) {
      const x0 = sx - expand;
      const x1 = sx + expand;
      const y0 = sy - expand;
      const y1 = sy + expand;
      for (let y = y0; y <= y1; y += 1) {
        if (y < 0 || y >= height) continue;
        const row = y * width;
        for (let x = x0; x <= x1; x += 1) {
          if (x < 0 || x >= width) continue;
          if (cut.mask[row + x]) return true;
        }
      }
      return false;
    }
    const abs = -expand;
    const x0 = sx - abs;
    const x1 = sx + abs;
    const y0 = sy - abs;
    const y1 = sy + abs;
    if (x0 < 0 || y0 < 0 || x1 >= width || y1 >= height) return false;
    for (let y = y0; y <= y1; y += 1) {
      const row = y * width;
      for (let x = x0; x <= x1; x += 1) {
        if (!cut.mask[row + x]) return false;
      }
    }
    return true;
  }

  function countMask(mask) {
    let count = 0;
    for (let i = 0; i < mask.length; i += 1) if (mask[i]) count += 1;
    return count;
  }

  function cutPixels(src, mask) {
    if (src.length !== mask.length * 4) throw new Error('Picture sizes do not match.');
    const out = new Uint8Array(src.length);
    for (let i = 0, p = 0; i < mask.length; i += 1, p += 4) {
      if (mask[i]) continue;
      out[p] = src[p];
      out[p + 1] = src[p + 1];
      out[p + 2] = src[p + 2];
      out[p + 3] = src[p + 3];
    }
    return out;
  }

  function partsPixels(src, mask) {
    if (src.length !== mask.length * 4) throw new Error('Picture sizes do not match.');
    const out = new Uint8Array(src.length);
    for (let i = 0, p = 0; i < mask.length; i += 1, p += 4) {
      if (!mask[i]) continue;
      out[p] = src[p];
      out[p + 1] = src[p + 1];
      out[p + 2] = src[p + 2];
      out[p + 3] = src[p + 3];
    }
    return out;
  }

  function restorePixels(edited, original, mask) {
    if (edited.length !== original.length || original.length !== mask.length * 4) {
      throw new Error('Picture sizes do not match.');
    }
    const out = new Uint8Array(edited);
    for (let i = 0, p = 0; i < mask.length; i += 1, p += 4) {
      if (!mask[i]) continue;
      out[p] = original[p];
      out[p + 1] = original[p + 1];
      out[p + 2] = original[p + 2];
      out[p + 3] = original[p + 3];
    }
    return out;
  }

  function restoreFromParts(edited, parts) {
    if (edited.length !== parts.length) throw new Error('Picture sizes do not match.');
    const out = new Uint8Array(edited);
    for (let p = 0; p < parts.length; p += 4) {
      if (parts[p + 3] <= 0) continue;
      out[p] = parts[p];
      out[p + 1] = parts[p + 1];
      out[p + 2] = parts[p + 2];
      out[p + 3] = parts[p + 3];
    }
    return out;
  }

  function unionBounds(current, next) {
    if (!next) return current || null;
    if (!current || current.x1 <= current.x0 || current.y1 <= current.y0) {
      return { x0: next.x0, y0: next.y0, x1: next.x1, y1: next.y1 };
    }
    return {
      x0: Math.min(current.x0, next.x0),
      y0: Math.min(current.y0, next.y0),
      x1: Math.max(current.x1, next.x1),
      y1: Math.max(current.y1, next.y1)
    };
  }

  function stampCircle(mask, width, height, x, y, radius, value) {
    const r = Math.max(0, radius);
    const xRange = clipRange(Math.floor(x - r), Math.ceil(x + r), width);
    const yRange = clipRange(Math.floor(y - r), Math.ceil(y + r), height);
    if (!xRange || !yRange) return { changed: false, bounds: null };
    const limit = r * r;
    const paint = value ? 1 : 0;
    let changed = false;
    let x0 = width;
    let y0 = height;
    let x1 = 0;
    let y1 = 0;
    for (let py = yRange.a; py < yRange.b; py += 1) {
      const row = py * width;
      for (let px = xRange.a; px < xRange.b; px += 1) {
        const dx = px + 0.5 - x;
        const dy = py + 0.5 - y;
        if (dx * dx + dy * dy > limit) continue;
        const index = row + px;
        if (mask[index] !== paint) {
          mask[index] = paint;
          changed = true;
        }
        if (paint) {
          if (px < x0) x0 = px;
          if (py < y0) y0 = py;
          if (px + 1 > x1) x1 = px + 1;
          if (py + 1 > y1) y1 = py + 1;
        }
      }
    }
    return {
      changed,
      bounds: x1 > x0 && y1 > y0 ? { x0, y0, x1, y1 } : null
    };
  }

  function stampSegment(mask, width, height, x0, y0, x1, y1, radius, value) {
    const distance = Math.hypot(x1 - x0, y1 - y0);
    const step = Math.max(0.75, radius * 0.35);
    const steps = Math.max(1, Math.ceil(distance / step));
    let changed = false;
    let bounds = null;
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      const hit = stampCircle(
        mask,
        width,
        height,
        x0 + (x1 - x0) * t,
        y0 + (y1 - y0) * t,
        radius,
        value
      );
      if (hit.changed) changed = true;
      if (value && hit.bounds) bounds = unionBounds(bounds, hit.bounds);
    }
    return { changed, bounds };
  }

  function boundsOf(mask, width, height) {
    let x0 = width;
    let y0 = height;
    let x1 = 0;
    let y1 = 0;
    for (let y = 0; y < height; y += 1) {
      const row = y * width;
      for (let x = 0; x < width; x += 1) {
        if (!mask[row + x]) continue;
        if (x < x0) x0 = x;
        if (y < y0) y0 = y;
        if (x + 1 > x1) x1 = x + 1;
        if (y + 1 > y1) y1 = y + 1;
      }
    }
    if (x1 <= x0 || y1 <= y0) return { x0: 0, y0: 0, x1: 0, y1: 0 };
    return { x0, y0, x1, y1 };
  }

  function emptyBounds() {
    return { x0: 0, y0: 0, x1: 0, y1: 0 };
  }

  return {
    rectPixelBounds,
    ovalModel,
    ovalCovers,
    dilateSquare,
    buildMask,
    coversPixel,
    countMask,
    cutPixels,
    partsPixels,
    restorePixels,
    restoreFromParts,
    unionBounds,
    stampCircle,
    stampSegment,
    boundsOf,
    emptyBounds
  };
});
