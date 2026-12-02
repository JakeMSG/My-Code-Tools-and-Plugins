'use strict';

const fs = require('fs');
const path = require('path');
const { PNG } = require('pngjs');
const jpeg = require('jpeg-js');

const JPEG_QUALITY = 95;
const MAX_BYTES = 250 * 1024 * 1024;

function writePngFile(filePath, png) {
  return new Promise((resolve, reject) => {
    const stream = fs.createWriteStream(filePath);
    stream.on('finish', resolve);
    stream.on('error', reject);
    png.pack().on('error', reject).pipe(stream);
  });
}

function flattenOnWhite(src, length) {
  const out = Buffer.alloc(length);
  for (let i = 0; i < length; i += 4) {
    const alpha = src[i + 3] / 255;
    out[i] = Math.round(src[i] * alpha + 255 * (1 - alpha));
    out[i + 1] = Math.round(src[i + 1] * alpha + 255 * (1 - alpha));
    out[i + 2] = Math.round(src[i + 2] * alpha + 255 * (1 - alpha));
    out[i + 3] = 255;
  }
  return out;
}

async function saveRgba(filePath, width, height, rgbaBytes) {
  const resolved = path.resolve(String(filePath || ''));
  const ext = path.extname(resolved).toLowerCase();
  const w = Number(width);
  const h = Number(height);
  const src = Buffer.isBuffer(rgbaBytes) ? rgbaBytes : Buffer.from(rgbaBytes);
  const expected = w * h * 4;
  if (!w || !h || src.length < expected) {
    throw new Error('Picture data is incomplete.');
  }
  await fs.promises.mkdir(path.dirname(resolved), { recursive: true });
  if (ext === '.png') {
    const png = new PNG({ width: w, height: h, colorType: 6 });
    src.copy(png.data, 0, 0, expected);
    await writePngFile(resolved, png);
    return resolved;
  }
  if (ext === '.webp') {
    const webp = require('./webp');
    await fs.promises.writeFile(resolved, await webp.encodeWebpRgba(w, h, src));
    return resolved;
  }
  if (ext === '.jpg' || ext === '.jpeg') {
    const flat = flattenOnWhite(src, expected);
    const encoded = jpeg.encode({ data: flat, width: w, height: h }, JPEG_QUALITY);
    if (!encoded || !encoded.data) throw new Error('Could not write the JPEG picture.');
    await fs.promises.writeFile(resolved, encoded.data);
    return resolved;
  }
  throw new Error('Save as PNG, WebP, or JPEG.');
}

function isPictureExt(ext) {
  const text = String(ext || '').toLowerCase();
  return text === '.png' || text === '.jpg' || text === '.jpeg' || text === '.webp';
}

function mimeForExt(ext) {
  const text = String(ext || '').toLowerCase();
  if (text === '.png') return 'image/png';
  if (text === '.webp') return 'image/webp';
  if (text === '.jpg' || text === '.jpeg') return 'image/jpeg';
  return 'application/octet-stream';
}

async function readPicture(filePath) {
  const resolved = path.resolve(String(filePath || ''));
  const ext = path.extname(resolved).toLowerCase();
  if (!isPictureExt(ext)) {
    throw new Error('Only PNG, JPG, JPEG, and WebP pictures can be opened.');
  }
  const stat = await fs.promises.stat(resolved);
  if (!stat.isFile()) throw new Error('Choose a picture file.');
  if (stat.size <= 0) throw new Error('That picture file is empty.');
  if (stat.size > MAX_BYTES) throw new Error('That picture file is too large.');
  const bytes = await fs.promises.readFile(resolved);
  return {
    path: resolved,
    name: path.basename(resolved),
    ext,
    mime: mimeForExt(ext),
    bytes
  };
}

module.exports = {
  JPEG_QUALITY,
  saveRgba,
  isPictureExt,
  readPicture
};
