'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const root = path.resolve(__dirname, '..');
require(path.join(root, 'public', 'model.js'));
const M = globalThis.DlModel;

function assert(cond, message) {
  if (!cond) throw new Error(message);
}

function placement(item, category) {
  return M.placementOf(item, category);
}

function testModel() {
  const base = { kind: 'base', x: 0, y: 0, scale: 100, rotation: 0, width: 8, height: 4 };
  const frame = M.outputFrame(base);
  assert(frame.x === 0 && frame.y === 0 && frame.w === 8 && frame.h === 4, 'frame follows the base file');

  const part = { kind: 'part', x: 10, y: 4, scale: 200, rotation: 0, width: 10, height: 6 };
  const cat = { useOffset: true, x: 5, y: 1, scale: 50, rotation: 15 };
  const on = placement(part, cat);
  assert(on.x === 15 && on.y === 5, 'category position is added');
  assert(Math.abs(on.scale - 1) < 1e-9, 'category size multiplies the part size');
  assert(on.rotation === 15, 'category rotation is added to the part');
  assert(on.cx === 20 && on.cy === 8, 'center uses the unscaled midpoint');
  const off = placement(part, { useOffset: false, x: 5, y: 1, scale: 50, rotation: 40 });
  assert(off.x === 10 && off.y === 4 && Math.abs(off.scale - 2) < 1e-9, 'offset stays off until enabled');
  assert(off.rotation === 0, 'category rotation waits until the offset is on');

  const square = placement({ kind: 'part', x: 0, y: 0, scale: 100, rotation: 90, width: 20, height: 10 }, null);
  assert(M.hitTest({ x: 10, y: -4 }, square), 'rotated rect keeps the near point');
  assert(!M.hitTest({ x: 0, y: 5 }, square), 'rotated rect drops the old side');

  const order = M.takeLayerSlot(['base', 'smile', 'sword'], 'smile', 'blink');
  assert(order.join(',') === 'base,blink,smile,sword', 'a new expression takes the previous slot');
  const visible = order.filter((id) => id !== 'smile');
  assert(visible.join(',') === 'base,blink,sword', 'the hidden expression leaves the visible stack');

  const parts = [
    { id: 'a', categoryId: 'face', shown: true },
    { id: 'b', categoryId: 'face', shown: true },
    { id: 'c', categoryId: 'hand', shown: true }
  ];
  M.reconcileInPlace(parts, [{ id: 'face', exclusive: true }]);
  assert(parts[0].shown && !parts[1].shown && parts[2].shown, 'exclusive keeps the first shown part');
  assert(M.shownAfterAssign(true, { exclusive: true }, [{ shown: true }]) === false, 'a busy exclusive category hides the newcomer');
  assert(M.shownAfterAssign(true, { exclusive: false }, [{ shown: true }]) === true, 'a normal category can show more than one');

  const setup = M.normalizeSetup({
    format: 'dlim-setup',
    version: 1,
    base: { path: 'E:\\art\\Stand.png', x: 1, y: 2, scale: 100, rotation: 0, opacity: 40, applyOpacity: true },
    categories: [
      { id: 'face', name: 'Facial Expressions', exclusive: true, useOffset: true, rotation: 190 },
      { id: 'cat-default', name: 'Loose', isDefault: true, exclusive: false }
    ],
    parts: [
      { id: 'p1', path: 'E:\\art\\Smile.png', name: 'Smile.png', categoryId: 'face', shown: true, opacity: 0, applyOpacity: false },
      { id: 'p2', path: 'E:\\art\\Angry.png', name: 'Angry.png', categoryId: 'face', shown: true },
      { id: 'p3', path: 'E:\\art\\Hat.png', name: 'Hat.png', categoryId: 'missing' }
    ],
    layerOrder: ['p1', 'base']
  });
  assert(setup.categories[0].isDefault && setup.categories[0].name === 'Loose', 'default category stays first');
  assert(setup.categories[1].rotation === -170, 'category rotation is kept and wrapped');
  assert(setup.base.opacity === 40 && setup.base.applyOpacity === true, 'base opacity is kept');
  assert(setup.parts[0].opacity === 0 && setup.parts[0].applyOpacity === false, 'part opacity can be fully clear');
  assert(setup.parts[1].opacity === 100 && setup.parts[1].applyOpacity === false, 'missing opacity stays at 100 and off');
  assert(setup.parts[2].categoryId === 'cat-default', 'unknown categories fall back to default');
  assert(setup.layerOrder[0] === 'p1' && setup.layerOrder.indexOf('base') >= 0, 'layer order keeps known ids');
  assert(M.suggestDollStem('Stand_C01.png', setup.categories, setup.parts) === 'Stand_C01_Doll_Smile', 'suggested name uses the shown exclusive part');

  let threw = false;
  try { M.normalizeSetup({ format: 'other', base: { path: 'a.png' } }); } catch (_error) { threw = true; }
  assert(threw, 'other files are rejected');
}

function testFiles() {
  const html = fs.readFileSync(path.join(root, 'public', 'index.html'), 'utf8');
  const app = fs.readFileSync(path.join(root, 'public', 'app.js'), 'utf8');
  const ids = new Set();
  const re = /getElementById\('([^']+)'\)/g;
  let match = re.exec(app);
  while (match) {
    ids.add(match[1]);
    match = re.exec(app);
  }
  ids.forEach((id) => {
    assert(html.includes('id="' + id + '"'), 'Missing id ' + id);
  });

  const lines = fs.readFileSync(path.join(root, 'HowToUse.txt'), 'utf8').split(/\r?\n/);
  lines.forEach((line, index) => {
    assert(line.length <= 78, 'HowToUse line ' + (index + 1) + ' is ' + line.length + ' chars: ' + line);
  });
}

function writePng(filePath, width, height, paint) {
  const { PNG } = require('pngjs');
  const png = new PNG({ width: width, height: height, colorType: 6 });
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const px = paint(x, y);
      const i = (y * width + x) * 4;
      png.data[i] = px[0];
      png.data[i + 1] = px[1];
      png.data[i + 2] = px[2];
      png.data[i + 3] = px[3];
    }
  }
  fs.writeFileSync(filePath, PNG.sync.write(png));
}

function pixel(png, x, y) {
  const i = (y * png.width + x) * 4;
  return [png.data[i], png.data[i + 1], png.data[i + 2], png.data[i + 3]];
}

function same(a, b) {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

async function testPngRoundTrip() {
  const pngio = require(path.join(root, 'src', 'pngio'));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dlim-png-'));
  const filePath = path.join(dir, 'tiny.png');
  const rgba = Buffer.from([
    255, 0, 0, 255, 0, 0, 0, 0,
    0, 0, 255, 128, 0, 255, 0, 255
  ]);
  await pngio.saveRgbaPng(filePath, 2, 2, rgba);
  const parsed = await pngio.parsePngBuffer(fs.readFileSync(filePath));
  assert(parsed.width === 2 && parsed.height === 2, 'png size');
  assert(Buffer.compare(parsed.data.subarray(0, 16), rgba) === 0, 'png pixels round-trip');
}

function runElectron(scriptPath) {
  const electron = require('electron');
  return new Promise((resolve, reject) => {
    const child = spawn(electron, ['.'], {
      cwd: root,
      env: Object.assign({}, process.env, {
        DLIM_SELFTEST: '1',
        DLIM_UI_SCRIPT: scriptPath
      }),
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true
    });
    let out = '';
    let err = '';
    child.stdout.on('data', (chunk) => { out += chunk.toString(); });
    child.stderr.on('data', (chunk) => { err += chunk.toString(); });
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error('Electron check timed out.\n' + out + '\n' + err));
    }, 60000);
    child.on('exit', (code) => {
      clearTimeout(timer);
      if (code === 0 && out.includes('DLIM_READY')) resolve(out);
      else reject(new Error('Electron check failed (' + code + ').\n' + out + '\n' + err));
    });
  });
}

async function testApp() {
  const { PNG } = require('pngjs');
  const webp = require(path.join(root, 'src', 'webp'));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dlim-ui-'));
  const basePath = path.join(dir, 'Stand_C01.png');
  const partPath = path.join(dir, 'Smile.png');
  const partTwoPath = path.join(dir, 'Angry.png');
  const outPng = path.join(dir, 'out.png');
  const outWebp = path.join(dir, 'out.webp');
  const setupPath = path.join(dir, 'Stand_C01_Doll.dlim');
  const fallbackSetup = path.join(dir, 'fallback.dlim');
  writePng(basePath, 8, 4, () => [255, 0, 0, 255]);
  writePng(partPath, 8, 4, (x, y) => (x === 0 && y === 0 ? [0, 0, 255, 255] : [0, 0, 0, 0]));
  writePng(partTwoPath, 8, 4, () => [0, 255, 0, 255]);
  fs.writeFileSync(fallbackSetup, JSON.stringify({
    format: 'dlim-setup',
    version: 1,
    base: { path: 'Z:\\missing\\Stand_C01.png' },
    categories: [{ id: 'cat-default', name: 'Default', isDefault: true }],
    parts: [],
    layerOrder: ['base']
  }));

  const scriptPath = path.join(dir, 'ui-check.js');
  const script = `
    await window.dlimTest.setBaseFromPath(${JSON.stringify(basePath)});
    await window.dlimTest.addPartsFromPaths(${JSON.stringify([partPath, partTwoPath])});
    let st = window.dlimTest.getState();
    if (!st.base || st.base.width !== 8 || st.base.height !== 4) throw new Error('base was not loaded');
    if (st.parts[0].opacity !== 100 || st.parts[0].applyOpacity) throw new Error('part opacity did not start at 100');
    if (st.base.opacity !== 100 || st.base.applyOpacity) throw new Error('base opacity did not start at 100');
    if (document.querySelector('#btnNext').disabled) throw new Error('Next stayed disabled');
    window.dlimTest.goTo('build');
    if (!document.querySelector('#stepBuild').classList.contains('active')) throw new Error('Build did not open');
    if (document.querySelector('#frameReadout').textContent !== '8 x 4') throw new Error('frame readout ' + document.querySelector('#frameReadout').textContent);
    const face = st.categories[0];
    window.dlimTest.setCategoryExclusive(face, true);
    st = window.dlimTest.getState();
    if (!st.parts[0].shown || st.parts[1].shown) throw new Error('exclusive did not keep one part');
    st.parts[0].x = 2;
    st.parts[0].y = 1;
    let image = window.dlimTest.renderExport();
    const at = (x, y) => {
      const i = (y * image.width + x) * 4;
      return [image.data[i], image.data[i + 1], image.data[i + 2], image.data[i + 3]].join(',');
    };
    if (at(0, 0) !== '255,0,0,255') throw new Error('base pixel changed ' + at(0, 0));
    if (at(2, 1) !== '0,0,255,255') throw new Error('part pixel ' + at(2, 1));
    window.dlimTest.setUseOffset(face, true);
    face.x = 1;
    image = window.dlimTest.renderExport();
    if (at(3, 1) !== '0,0,255,255') throw new Error('category offset pixel ' + at(3, 1));
    st.base.opacity = 0;
    st.base.applyOpacity = true;
    st.parts[0].opacity = 50;
    st.parts[0].applyOpacity = false;
    image = window.dlimTest.renderExport();
    if (at(0, 0) !== '0,0,0,0') throw new Error('applied base opacity was not written ' + at(0, 0));
    if (at(3, 1) !== '0,0,255,255') throw new Error('unchecked part opacity was written ' + at(3, 1));
    st.parts[0].applyOpacity = true;
    image = window.dlimTest.renderExport();
    const faded = at(3, 1).split(',').map(Number);
    const straight = faded[0] === 0 && faded[1] === 0 && Math.abs(faded[2] - 255) <= 1 && Math.abs(faded[3] - 128) <= 1;
    const premul = faded[0] === 0 && faded[1] === 0 && Math.abs(faded[2] - 128) <= 2 && Math.abs(faded[3] - 128) <= 2;
    if (!straight && !premul) throw new Error('checked part opacity ' + at(3, 1));
    st.base.opacity = 100;
    st.base.applyOpacity = false;
    st.parts[0].opacity = 100;
    st.parts[0].applyOpacity = false;
    image = window.dlimTest.renderExport();
    if (at(3, 1) !== '0,0,255,255') throw new Error('opacity restore ' + at(3, 1));
    const saved = await window.dlim.saveImage({
      filePath: ${JSON.stringify(outPng)},
      width: image.width,
      height: image.height,
      rgba: new Uint8Array(image.data),
      overwrite: true
    });
    if (!saved.ok) throw new Error('png save failed');
    const web = await window.dlim.saveImage({
      filePath: ${JSON.stringify(outWebp)},
      width: image.width,
      height: image.height,
      rgba: new Uint8Array(image.data),
      overwrite: true
    });
    if (!web.ok) throw new Error('webp save failed');
    const setup = window.dlimTest.buildSetupObject();
    st.parts[0].x = 9;
    const written = await window.dlim.saveSetup({
      filePath: ${JSON.stringify(setupPath)},
      setup: setup,
      overwrite: true
    });
    if (!written.ok) throw new Error('setup save failed');
    const loaded = await window.dlim.readSetup(${JSON.stringify(setupPath)});
    await window.dlimTest.applySetupPayload(loaded);
    st = window.dlimTest.getState();
    if (st.parts[0].x !== 2 || st.parts[0].y !== 1) throw new Error('loaded offset ' + st.parts[0].x + ',' + st.parts[0].y);
    if (st.parts[0].opacity !== 100 || st.parts[0].applyOpacity) throw new Error('loaded part opacity');
    if (st.base.opacity !== 100 || st.base.applyOpacity) throw new Error('loaded base opacity');
    if (!st.categories[0].useOffset || st.categories[0].x !== 1) throw new Error('loaded category offset');
    const fallback = await window.dlim.readSetup(${JSON.stringify(fallbackSetup)});
    if (!fallback.resolved.base.path || !fallback.resolved.base.path.toLowerCase().endsWith('stand_c01.png')) {
      throw new Error('fallback path ' + (fallback.resolved.base && fallback.resolved.base.path));
    }
  `;
  fs.writeFileSync(scriptPath, script);
  await runElectron(scriptPath);

  const parsed = PNG.sync.read(fs.readFileSync(outPng));
  assert(parsed.width === 8 && parsed.height === 4, 'saved png size');
  assert(same(pixel(parsed, 3, 1), [0, 0, 255, 255]), 'saved png kept the shifted part');
  assert(same(pixel(parsed, 0, 0), [255, 0, 0, 255]), 'saved png kept the base');
  const size = webp.readWebpSize(fs.readFileSync(outWebp));
  assert(size.width === 8 && size.height === 4, 'saved webp size');
  const setup = JSON.parse(fs.readFileSync(setupPath, 'utf8'));
  assert(setup.format === 'dlim-setup' && setup.base.path === basePath, 'setup file names the base');
}

async function main() {
  testModel();
  testFiles();
  await testPngRoundTrip();
  await testApp();
  console.log('DlIM checks passed.');
}

main().catch((error) => {
  console.error(error && error.stack ? error.stack : error);
  process.exit(1);
});
