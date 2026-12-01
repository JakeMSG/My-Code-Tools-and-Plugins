'use strict';

const fs = require('fs');
const path = require('path');
const { PNG } = require('pngjs');

function parsePngBuffer(buffer) {
  return new Promise((resolve, reject) => {
    const png = new PNG();
    png.parse(buffer, (err) => {
      if (err) {
        reject(err);
        return;
      }
      resolve(png);
    });
  });
}

function sanitizeBaseName(name) {
  const trimmed = String(name || 'Doll').trim() || 'Doll';
  const withoutExt = trimmed.replace(/\.(png|webp)$/i, '');
  return withoutExt.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_');
}

function imageExt(ext) {
  return String(ext || '').toLowerCase() === '.webp' ? '.webp' : '.png';
}

function toBuffer(rgbaBytes) {
  if (Buffer.isBuffer(rgbaBytes)) return rgbaBytes;
  if (rgbaBytes instanceof Uint8Array) return Buffer.from(rgbaBytes);
  if (rgbaBytes && rgbaBytes.type === 'Buffer' && Array.isArray(rgbaBytes.data)) {
    return Buffer.from(rgbaBytes.data);
  }
  if (Array.isArray(rgbaBytes)) return Buffer.from(rgbaBytes);
  throw new Error('Picture pixels were not received.');
}

function writePngFile(filePath, png) {
  return new Promise((resolve, reject) => {
    const stream = fs.createWriteStream(filePath);
    stream.on('finish', resolve);
    stream.on('error', reject);
    png.pack().on('error', reject).pipe(stream);
  });
}

function pngFromRgba(width, height, rgbaBytes) {
  const png = new PNG({
    width: Number(width),
    height: Number(height),
    colorType: 6
  });
  const src = toBuffer(rgbaBytes);
  const expected = png.width * png.height * 4;
  if (src.length < expected) {
    throw new Error('PNG pixel data is too small.');
  }
  src.copy(png.data, 0, 0, expected);
  return png;
}

async function saveRgbaPng(filePath, width, height, rgbaBytes) {
  const resolved = path.resolve(String(filePath || ''));
  if (path.extname(resolved).toLowerCase() !== '.png') {
    throw new Error('Pictures are saved as .png or .webp files.');
  }
  await fs.promises.mkdir(path.dirname(resolved), { recursive: true });
  await writePngFile(resolved, pngFromRgba(width, height, rgbaBytes));
  return resolved;
}

async function saveRgbaImage(filePath, width, height, rgbaBytes) {
  const resolved = path.resolve(String(filePath || ''));
  const ext = path.extname(resolved).toLowerCase();
  if (ext === '.webp') {
    const webp = require('./webp');
    await fs.promises.mkdir(path.dirname(resolved), { recursive: true });
    await fs.promises.writeFile(resolved, await webp.encodeWebpRgba(width, height, toBuffer(rgbaBytes)));
    return resolved;
  }
  return saveRgbaPng(resolved, width, height, rgbaBytes);
}

module.exports = {
  parsePngBuffer,
  sanitizeBaseName,
  imageExt,
  toBuffer,
  saveRgbaPng,
  saveRgbaImage
};
