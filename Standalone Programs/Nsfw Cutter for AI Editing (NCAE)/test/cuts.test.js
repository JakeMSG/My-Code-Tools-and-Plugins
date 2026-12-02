'use strict';

const assert = require('assert');
const Cuts = require('../public/cuts.js');

function maskAt(mask, width, x, y) {
  return mask[y * width + x];
}

function naiveDilate(src, width, height, radius) {
  const dest = new Uint8Array(src.length);
  const amount = radius | 0;
  const abs = Math.abs(amount);
  if (!amount) return src;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (amount > 0) {
        let on = 0;
        for (let yy = y - abs; yy <= y + abs && !on; yy += 1) {
          if (yy < 0 || yy >= height) continue;
          for (let xx = x - abs; xx <= x + abs; xx += 1) {
            if (xx < 0 || xx >= width) continue;
            if (src[yy * width + xx]) {
              on = 1;
              break;
            }
          }
        }
        dest[y * width + x] = on;
      } else {
        let ok = 1;
        for (let yy = y - abs; yy <= y + abs && ok; yy += 1) {
          for (let xx = x - abs; xx <= x + abs; xx += 1) {
            if (yy < 0 || xx < 0 || yy >= height || xx >= width || !src[yy * width + xx]) ok = 0;
          }
        }
        dest[y * width + x] = ok;
      }
    }
  }
  return dest;
}

function same(a, b) {
  assert.strictEqual(a.length, b.length);
  for (let i = 0; i < a.length; i += 1) assert.strictEqual(a[i], b[i], 'index ' + i);
}

{
  const mask = Cuts.buildMask(10, 8, [{ type: 'rect', x: 2, y: 3, w: 4, h: 2, expand: 0 }]);
  assert.strictEqual(maskAt(mask, 10, 2, 3), 1);
  assert.strictEqual(maskAt(mask, 10, 5, 4), 1);
  assert.strictEqual(maskAt(mask, 10, 6, 3), 0);
  assert.strictEqual(maskAt(mask, 10, 2, 5), 0);
  assert.strictEqual(Cuts.countMask(mask), 8);
}

{
  const mask = Cuts.buildMask(10, 8, [{ type: 'rect', x: 2, y: 3, w: 4, h: 2, expand: 1 }]);
  assert.strictEqual(maskAt(mask, 10, 1, 2), 1);
  assert.strictEqual(maskAt(mask, 10, 6, 5), 1);
  assert.strictEqual(maskAt(mask, 10, 0, 2), 0);
  assert.strictEqual(Cuts.countMask(mask), 6 * 4);
}

{
  const shrunk = Cuts.buildMask(12, 12, [{ type: 'rect', x: 2, y: 2, w: 6, h: 5, expand: -1 }]);
  assert.strictEqual(maskAt(shrunk, 12, 3, 3), 1);
  assert.strictEqual(maskAt(shrunk, 12, 6, 5), 1);
  assert.strictEqual(maskAt(shrunk, 12, 2, 3), 0);
  assert.strictEqual(maskAt(shrunk, 12, 3, 2), 0);
  assert.strictEqual(Cuts.countMask(shrunk), 12);
  const gone = Cuts.buildMask(10, 8, [{ type: 'rect', x: 2, y: 3, w: 4, h: 2, expand: -1 }]);
  assert.strictEqual(Cuts.countMask(gone), 0);
}

{
  const mask = Cuts.buildMask(6, 6, [{ type: 'rect', x: -2, y: -2, w: 4, h: 4, expand: 0 }]);
  assert.strictEqual(maskAt(mask, 6, 0, 0), 1);
  assert.strictEqual(maskAt(mask, 6, 1, 1), 1);
  assert.strictEqual(maskAt(mask, 6, 2, 2), 0);
}

{
  const cut = { type: 'oval', x: 0, y: 0, w: 10, h: 10, expand: 0 };
  const mask = Cuts.buildMask(10, 10, [cut]);
  assert.strictEqual(maskAt(mask, 10, 5, 5), 1);
  assert.strictEqual(maskAt(mask, 10, 0, 0), 0);
  assert.strictEqual(maskAt(mask, 10, 5, 0), 1);
  for (let y = 0; y < 10; y += 1) {
    for (let x = 0; x < 10; x += 1) {
      assert.strictEqual(maskAt(mask, 10, x, y), Cuts.coversPixel(cut, x, y, 10, 10) ? 1 : 0);
    }
  }
  const grown = { type: 'oval', x: 2, y: 2, w: 4, h: 4, expand: 1 };
  const grownMask = Cuts.buildMask(10, 10, [grown]);
  for (let y = 0; y < 10; y += 1) {
    for (let x = 0; x < 10; x += 1) {
      assert.strictEqual(maskAt(grownMask, 10, x, y), Cuts.coversPixel(grown, x, y, 10, 10) ? 1 : 0);
    }
  }
  assert.strictEqual(Cuts.countMask(Cuts.buildMask(8, 8, [{ type: 'oval', x: 2, y: 2, w: 4, h: 4, expand: -3 }])), 0);
}

{
  const mask = Cuts.buildMask(5, 5, [
    { type: 'rect', x: 0, y: 0, w: 2, h: 2, expand: 0 },
    { type: 'rect', x: 1, y: 1, w: 2, h: 2, expand: 0 }
  ]);
  assert.strictEqual(Cuts.countMask(mask), 7);
}

{
  const width = 12;
  const height = 10;
  const pattern = new Uint8Array(width * height);
  const points = [[1, 1], [2, 1], [3, 1], [3, 2], [6, 4], [6, 5], [7, 5], [9, 8]];
  points.forEach(([x, y]) => {
    pattern[y * width + x] = 1;
  });
  [0, 1, 2, -1, -2].forEach((radius) => {
    same(Cuts.dilateSquare(pattern, width, height, radius), naiveDilate(pattern, width, height, radius));
  });
  const solid = new Uint8Array(25);
  solid.fill(1);
  const eroded = Cuts.dilateSquare(solid, 5, 5, -1);
  assert.strictEqual(Cuts.countMask(eroded), 9);
  assert.strictEqual(eroded[0], 0);
  assert.strictEqual(eroded[6], 1);
}

{
  const width = 14;
  const height = 11;
  const mask = new Uint8Array(width * height);
  const stamped = Cuts.stampSegment(mask, width, height, 2.2, 3.4, 8.8, 7.1, 1.5, 1);
  assert.strictEqual(stamped.changed, true);
  const cut = {
    type: 'brush',
    mask,
    bounds: Cuts.boundsOf(mask, width, height),
    dx: 2,
    dy: -1,
    expand: 2
  };
  const built = Cuts.buildMask(width, height, [cut]);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      assert.strictEqual(maskAt(built, width, x, y), Cuts.coversPixel(cut, x, y, width, height) ? 1 : 0);
    }
  }
  const erased = new Uint8Array(mask);
  Cuts.stampCircle(erased, width, height, 4, 4, 3, 0);
  assert.ok(Cuts.countMask(erased) < Cuts.countMask(mask));
  const dot = new Uint8Array(width * height);
  Cuts.stampCircle(dot, width, height, 5.5, 5.5, 0.5, 1);
  assert.strictEqual(Cuts.countMask(dot), 1);
  assert.strictEqual(dot[5 * width + 5], 1);
}

{
  const src = new Uint8Array([
    1, 2, 3, 255,
    4, 5, 6, 255,
    7, 8, 9, 255,
    10, 11, 12, 128
  ]);
  const mask = new Uint8Array([1, 0, 1, 0]);
  const cut = Cuts.cutPixels(src, mask);
  assert.deepStrictEqual(Array.from(cut.slice(0, 4)), [0, 0, 0, 0]);
  assert.deepStrictEqual(Array.from(cut.slice(4, 8)), [4, 5, 6, 255]);
  assert.deepStrictEqual(Array.from(cut.slice(8, 12)), [0, 0, 0, 0]);
  assert.deepStrictEqual(Array.from(cut.slice(12, 16)), [10, 11, 12, 128]);
  const parts = Cuts.partsPixels(src, mask);
  assert.deepStrictEqual(Array.from(parts.slice(0, 4)), [1, 2, 3, 255]);
  assert.deepStrictEqual(Array.from(parts.slice(4, 8)), [0, 0, 0, 0]);
  const edited = new Uint8Array([
    9, 9, 9, 255,
    8, 8, 8, 255,
    7, 7, 7, 255,
    6, 6, 6, 255
  ]);
  const restored = Cuts.restorePixels(edited, src, mask);
  assert.deepStrictEqual(Array.from(restored.slice(0, 4)), [1, 2, 3, 255]);
  assert.deepStrictEqual(Array.from(restored.slice(4, 8)), [8, 8, 8, 255]);
  assert.deepStrictEqual(Array.from(restored.slice(8, 12)), [7, 8, 9, 255]);
  assert.deepStrictEqual(Array.from(restored.slice(12, 16)), [6, 6, 6, 255]);
  same(Cuts.restoreFromParts(edited, parts), restored);
  assert.throws(() => Cuts.restorePixels(edited, src.slice(0, 8), mask), /do not match/);
}

console.log('cuts.test.js ok');
