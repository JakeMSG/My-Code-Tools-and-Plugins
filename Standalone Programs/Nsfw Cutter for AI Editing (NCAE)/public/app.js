'use strict';

const APP_NAME = 'Nsfw Cutter for AI Editing - v1.0';
const DEFAULT_CATCH = 2;
const Cuts = window.NcaeCuts;
const STEPS = ['choose', 'cut', 'savecut', 'readd', 'final'];
const STEP_LABELS = {
  choose: 'Choose',
  cut: 'Cut NSFW',
  savecut: 'Save cut',
  readd: 'Re-add',
  final: 'Save final'
};
const NEXT_LABELS = {
  cut: 'Cut NSFW',
  savecut: 'Save cut image',
  readd: 'Re-add',
  final: 'Save final image'
};
const HANDLE_CURSOR = {
  nw: 'nwse-resize',
  se: 'nwse-resize',
  ne: 'nesw-resize',
  sw: 'nesw-resize',
  n: 'ns-resize',
  s: 'ns-resize',
  e: 'ew-resize',
  w: 'ew-resize'
};

const state = {
  step: 'choose',
  image: null,
  edited: null,
  partsOverride: null,
  cuts: [],
  cutSeq: 1,
  selectedId: '',
  tool: 'rect',
  brushMode: 'add',
  brushSize: 48,
  previewOpacity: 0.4,
  preview: null,
  mask: null,
  maskCount: 0,
  maskDirty: true,
  maskCanvas: null,
  maskImage: null,
  cutBufferDirty: true,
  finalBufferDirty: true,
  cutRevision: 0,
  savedRevision: 0,
  cutPath: '',
  partsPath: '',
  finalPath: '',
  undo: [],
  redo: [],
  listDirty: true,
  hover: null,
  edgeKey: '',
  edgeCanvas: null,
  viewFitted: { cut: false, savecut: false, readd: false, final: false },
  cameras: {
    cut: { zoom: 1, panX: 0, panY: 0 },
    savecut: { zoom: 1, panX: 0, panY: 0 },
    readd: { zoom: 1, panX: 0, panY: 0 },
    final: { zoom: 1, panX: 0, panY: 0 }
  },
  buffers: {
    cut: null,
    final: null
  },
  space: false
};

const drag = {
  kind: '',
  pointerId: -1,
  canvas: null,
  camera: 'cut',
  pushedUndo: false,
  changed: false,
  moved: false,
  erase: false,
  cutId: '',
  handle: '',
  shape: '',
  anchorX: 0,
  anchorY: 0,
  worldX: 0,
  worldY: 0,
  clientX: 0,
  clientY: 0,
  panX: 0,
  panY: 0,
  lastX: 0,
  lastY: 0,
  startDx: 0,
  startDy: 0,
  startGeom: null
};

const dropState = { depth: 0 };
let frame = 0;
let uidN = 0;
let catchArmed = false;
let catchBefore = 0;
let catchUndoDepth = 0;

const els = {
  stepper: document.getElementById('stepper'),
  btnStartOver: document.getElementById('btnStartOver'),
  btnBack: document.getElementById('btnBack'),
  btnNext: document.getElementById('btnNext'),
  statusText: document.getElementById('statusText'),
  toasts: document.getElementById('toasts'),
  loading: document.getElementById('loading'),
  loadingText: document.getElementById('loadingText'),
  dropOverlay: document.getElementById('dropOverlay'),
  dropOverlayTitle: document.getElementById('dropOverlayTitle'),
  dropOverlayText: document.getElementById('dropOverlayText'),
  btnPick: document.getElementById('btnPick'),
  sourceMeta: document.getElementById('sourceMeta'),
  sourceCard: document.getElementById('sourceCard'),
  cutCanvas: document.getElementById('cutCanvas'),
  saveCanvas: document.getElementById('saveCanvas'),
  readdCanvas: document.getElementById('readdCanvas'),
  finalCanvas: document.getElementById('finalCanvas'),
  btnCutFit: document.getElementById('btnCutFit'),
  btnSaveFit: document.getElementById('btnSaveFit'),
  btnReaddFit: document.getElementById('btnReaddFit'),
  btnFinalFit: document.getElementById('btnFinalFit'),
  zoomLabel: document.getElementById('zoomLabel'),
  saveZoom: document.getElementById('saveZoom'),
  readdZoom: document.getElementById('readdZoom'),
  finalZoom: document.getElementById('finalZoom'),
  brushControls: document.getElementById('brushControls'),
  btnBrushDown: document.getElementById('btnBrushDown'),
  btnBrushUp: document.getElementById('btnBrushUp'),
  brushInput: document.getElementById('brushInput'),
  opacityRange: document.getElementById('opacityRange'),
  cutReadout: document.getElementById('cutReadout'),
  brushBanner: document.getElementById('brushBanner'),
  brushBannerText: document.getElementById('brushBannerText'),
  btnFinishBrush: document.getElementById('btnFinishBrush'),
  btnUndo: document.getElementById('btnUndo'),
  btnRedo: document.getElementById('btnRedo'),
  btnClearCuts: document.getElementById('btnClearCuts'),
  cutList: document.getElementById('cutList'),
  cutStats: document.getElementById('cutStats'),
  inspectorEmpty: document.getElementById('inspectorEmpty'),
  inspectorBody: document.getElementById('inspectorBody'),
  inspectorTitle: document.getElementById('inspectorTitle'),
  inspectorMeta: document.getElementById('inspectorMeta'),
  boxFields: document.getElementById('boxFields'),
  brushFields: document.getElementById('brushFields'),
  fieldX: document.getElementById('fieldX'),
  fieldY: document.getElementById('fieldY'),
  fieldW: document.getElementById('fieldW'),
  fieldH: document.getElementById('fieldH'),
  fieldDx: document.getElementById('fieldDx'),
  fieldDy: document.getElementById('fieldDy'),
  fieldCatch: document.getElementById('fieldCatch'),
  catchRange: document.getElementById('catchRange'),
  btnCatchDown: document.getElementById('btnCatchDown'),
  btnCatchUp: document.getElementById('btnCatchUp'),
  btnBrushAdd: document.getElementById('btnBrushAdd'),
  btnBrushErase: document.getElementById('btnBrushErase'),
  btnDeleteCut: document.getElementById('btnDeleteCut'),
  saveStats: document.getElementById('saveStats'),
  saveCutName: document.getElementById('saveCutName'),
  savePartsName: document.getElementById('savePartsName'),
  saveNote: document.getElementById('saveNote'),
  btnSaveCut: document.getElementById('btnSaveCut'),
  btnPickEdited: document.getElementById('btnPickEdited'),
  editedName: document.getElementById('editedName'),
  readdMeta: document.getElementById('readdMeta'),
  btnPickParts: document.getElementById('btnPickParts'),
  btnUseDrawn: document.getElementById('btnUseDrawn'),
  partsName: document.getElementById('partsName'),
  readdNote: document.getElementById('readdNote'),
  showRestored: document.getElementById('showRestored'),
  finalName: document.getElementById('finalName'),
  finalNote: document.getElementById('finalNote'),
  btnSaveFinal: document.getElementById('btnSaveFinal')
};

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function uid() {
  uidN += 1;
  return 'c' + uidN.toString(36) + Date.now().toString(36);
}

function typingTarget(event) {
  const tag = event.target && event.target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

function toast(message, type) {
  const node = document.createElement('div');
  node.className = 'toast ' + (type || 'ok');
  node.textContent = message;
  els.toasts.appendChild(node);
  setTimeout(() => node.remove(), 5200);
}

function setLoading(on, message) {
  els.loading.classList.toggle('hidden', !on);
  if (on) els.loadingText.textContent = message || 'Working…';
}

function nextFrame() {
  return new Promise((resolve) => {
    requestAnimationFrame(() => resolve());
  });
}

function ask(message, detail, okLabel) {
  return window.ncae.confirm({
    type: 'question',
    title: APP_NAME,
    message: message,
    detail: detail || '',
    buttons: ['Cancel', okLabel || 'OK'],
    defaultId: 0,
    cancelId: 0
  }).then((answer) => answer === 1);
}

function toUint8(bytes) {
  if (bytes instanceof Uint8Array) return bytes;
  if (bytes && bytes.buffer instanceof ArrayBuffer) {
    return new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }
  if (bytes && Array.isArray(bytes.data)) return Uint8Array.from(bytes.data);
  return new Uint8Array(bytes || []);
}

function stripExt(name) {
  return String(name || 'Image').replace(/\.(png|jpe?g|webp)$/i, '');
}

function dirName(filePath) {
  const text = String(filePath || '');
  const index = Math.max(text.lastIndexOf('\\'), text.lastIndexOf('/'));
  return index >= 0 ? text.slice(0, index) : '';
}

function baseName(filePath) {
  const text = String(filePath || '');
  const index = Math.max(text.lastIndexOf('\\'), text.lastIndexOf('/'));
  return index >= 0 ? text.slice(index + 1) : text;
}

function joinPath(folder, name) {
  if (!folder) return name;
  if (folder.endsWith('\\') || folder.endsWith('/')) return folder + name;
  const sep = folder.indexOf('\\') >= 0 ? '\\' : '/';
  return folder + sep + name;
}

function defaultCutName(imageName) {
  const ext = /\.webp$/i.test(imageName) ? '.webp' : '.png';
  return stripExt(imageName) + '_Cut' + ext;
}

function defaultFinalName(imageName) {
  const match = String(imageName || '').match(/\.(png|jpe?g|webp)$/i);
  let ext = '.png';
  if (match) {
    ext = match[0].toLowerCase();
    if (ext === '.jpeg') ext = '.jpg';
  }
  return stripExt(imageName) + '_Final' + ext;
}

function partsNameFor(fileName) {
  const base = stripExt(baseName(fileName));
  if (/_Cut$/i.test(base)) return base.replace(/_Cut$/i, '_CutParts') + '.png';
  return base + '_CutParts.png';
}

function isPictureName(name) {
  return /\.(png|jpe?g|webp)$/i.test(String(name || ''));
}

function cutById(id) {
  return state.cuts.find((cut) => cut.id === id) || null;
}

function selectedCut() {
  return cutById(state.selectedId);
}

function openBrush() {
  return state.cuts.find((cut) => cut.open && cut.type === 'brush') || null;
}

function cloneCut(cut) {
  return {
    id: cut.id,
    name: cut.name,
    type: cut.type,
    x: cut.x || 0,
    y: cut.y || 0,
    w: cut.w || 0,
    h: cut.h || 0,
    dx: cut.dx || 0,
    dy: cut.dy || 0,
    expand: cut.expand || 0,
    open: !!cut.open,
    rev: cut.rev || 0,
    bounds: cut.bounds ? {
      x0: cut.bounds.x0,
      y0: cut.bounds.y0,
      x1: cut.bounds.x1,
      y1: cut.bounds.y1
    } : null,
    mask: cut.mask ? new Uint8Array(cut.mask) : null
  };
}

function snapshot() {
  return {
    cuts: state.cuts.map(cloneCut),
    cutSeq: state.cutSeq,
    selectedId: state.selectedId,
    brushMode: state.brushMode,
    cutRevision: state.cutRevision
  };
}

function updateHistoryButtons() {
  els.btnUndo.disabled = state.undo.length === 0;
  els.btnRedo.disabled = state.redo.length === 0;
}

function pushUndo() {
  state.undo.push(snapshot());
  if (state.undo.length > 20) state.undo.shift();
  state.redo = [];
  updateHistoryButtons();
}

function restoreSnapshot(snap) {
  state.cuts = snap.cuts.map(cloneCut);
  state.cutSeq = snap.cutSeq;
  state.selectedId = snap.selectedId || '';
  state.brushMode = snap.brushMode || 'add';
  state.cutRevision = snap.cutRevision || 0;
  if (state.selectedId && !cutById(state.selectedId)) state.selectedId = '';
  state.preview = null;
  state.listDirty = true;
  state.maskDirty = true;
  state.cutBufferDirty = true;
  state.finalBufferDirty = true;
  updateHistoryButtons();
  renderAll();
}

function undo() {
  if (drag.kind) return;
  const snap = state.undo.pop();
  if (!snap) return;
  state.redo.push(snapshot());
  restoreSnapshot(snap);
}

function redo() {
  if (drag.kind) return;
  const snap = state.redo.pop();
  if (!snap) return;
  state.undo.push(snapshot());
  restoreSnapshot(snap);
}

function markCutsDirty() {
  state.cutRevision += 1;
  state.maskDirty = true;
  state.cutBufferDirty = true;
  state.finalBufferDirty = true;
  syncInspector();
  syncSelectedListMeta();
  requestRender();
}

function canvasFor(step) {
  if (step === 'cut') return els.cutCanvas;
  if (step === 'savecut') return els.saveCanvas;
  if (step === 'readd') return els.readdCanvas;
  if (step === 'final') return els.finalCanvas;
  return null;
}

function requestRender() {
  if (frame) return;
  frame = requestAnimationFrame(() => {
    frame = 0;
    paintActive();
  });
}

function bufferFor(name) {
  if (!state.buffers[name]) state.buffers[name] = document.createElement('canvas');
  return state.buffers[name];
}

function sizeCanvas(canvas) {
  const rect = canvas.parentElement.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  const cssW = Math.max(1, Math.floor(rect.width));
  const cssH = Math.max(1, Math.floor(rect.height));
  const pxW = Math.max(1, Math.floor(cssW * dpr));
  const pxH = Math.max(1, Math.floor(cssH * dpr));
  if (canvas.width !== pxW || canvas.height !== pxH) {
    canvas.width = pxW;
    canvas.height = pxH;
  }
  return { cssW, cssH, dpr };
}

function worldFromEvent(camera, canvas, event) {
  const rect = canvas.getBoundingClientRect();
  const sx = event.clientX - rect.left;
  const sy = event.clientY - rect.top;
  return {
    x: (sx - camera.panX) / camera.zoom,
    y: (sy - camera.panY) / camera.zoom
  };
}

function fitCamera(camera, canvas, width, height) {
  const rect = canvas.getBoundingClientRect();
  const pad = 36;
  const zoom = clamp(
    Math.min((rect.width - pad * 2) / Math.max(1, width), (rect.height - pad * 2) / Math.max(1, height)),
    0.05,
    32
  );
  camera.zoom = zoom || 1;
  camera.panX = (rect.width - width * camera.zoom) / 2;
  camera.panY = (rect.height - height * camera.zoom) / 2;
}

function zoomAt(camera, canvas, event) {
  const rect = canvas.getBoundingClientRect();
  const sx = event.clientX - rect.left;
  const sy = event.clientY - rect.top;
  const worldX = (sx - camera.panX) / camera.zoom;
  const worldY = (sy - camera.panY) / camera.zoom;
  const factor = event.deltaY < 0 ? 1.1 : 1 / 1.1;
  camera.zoom = clamp(camera.zoom * factor, 0.05, 32);
  camera.panX = sx - worldX * camera.zoom;
  camera.panY = sy - worldY * camera.zoom;
}

function ensureMask() {
  if (!state.image) return null;
  if (state.maskDirty || !state.mask) rebuildMask();
  return state.mask;
}

function rebuildMask() {
  const width = state.image.width;
  const height = state.image.height;
  const cuts = state.cuts.slice();
  if (state.preview) cuts.push(state.preview);
  state.mask = Cuts.buildMask(width, height, cuts);
  state.maskCount = Cuts.countMask(state.mask);
  blitMaskCanvas(state.mask, width, height);
  state.maskDirty = false;
  state.cutBufferDirty = true;
  state.finalBufferDirty = true;
  const pct = (100 * state.maskCount) / (width * height);
  els.cutStats.textContent = state.maskCount.toLocaleString() + ' px (' + pct.toFixed(1) + '%)';
}

function blitMaskCanvas(mask, width, height) {
  if (!state.maskCanvas) state.maskCanvas = document.createElement('canvas');
  const canvas = state.maskCanvas;
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
    state.maskImage = null;
  }
  const ctx = canvas.getContext('2d');
  if (!state.maskImage || state.maskImage.width !== width || state.maskImage.height !== height) {
    state.maskImage = ctx.createImageData(width, height);
  }
  const data = state.maskImage.data;
  data.fill(0);
  for (let i = 0; i < mask.length; i += 1) {
    if (mask[i]) data[(i << 2) + 3] = 255;
  }
  ctx.putImageData(state.maskImage, 0, 0);
}

function blitRgba(canvas, rgba, width, height) {
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const ctx = canvas.getContext('2d');
  const image = new ImageData(new Uint8ClampedArray(rgba), width, height);
  ctx.putImageData(image, 0, 0);
}

function ensureCutBuffer() {
  ensureMask();
  const canvas = bufferFor('cut');
  if (!state.cutBufferDirty && canvas.width === state.image.width && canvas.height === state.image.height) return;
  blitRgba(canvas, Cuts.cutPixels(state.image.pixels, state.mask), state.image.width, state.image.height);
  state.cutBufferDirty = false;
}

function composeFinal() {
  if (!state.edited || !state.image) return null;
  if (state.partsOverride) return Cuts.restoreFromParts(state.edited.pixels, state.partsOverride.pixels);
  const mask = ensureMask();
  if (!mask || !state.maskCount) return null;
  return Cuts.restorePixels(state.edited.pixels, state.image.pixels, mask);
}

function ensureFinalBuffer() {
  const canvas = bufferFor('final');
  if (!state.finalBufferDirty) {
    if (canvas.width === state.image.width && canvas.height === state.image.height) return;
    if (canvas.width === 0) return;
  }
  const rgba = composeFinal();
  state.finalBufferDirty = false;
  if (!rgba) {
    canvas.width = 0;
    canvas.height = 0;
    return;
  }
  blitRgba(canvas, rgba, state.image.width, state.image.height);
}

function zoomNode(canvas) {
  if (canvas === els.cutCanvas) return els.zoomLabel;
  if (canvas === els.saveCanvas) return els.saveZoom;
  if (canvas === els.readdCanvas) return els.readdZoom;
  if (canvas === els.finalCanvas) return els.finalZoom;
  return null;
}

function drawCanvas(view, camera, source) {
  const sized = sizeCanvas(view);
  const ctx = view.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, view.width, view.height);
  if (!source || !source.width) return;
  ctx.setTransform(sized.dpr * camera.zoom, 0, 0, sized.dpr * camera.zoom, sized.dpr * camera.panX, sized.dpr * camera.panY);
  ctx.imageSmoothingEnabled = camera.zoom < 1;
  ctx.drawImage(source, 0, 0);
  const label = zoomNode(view);
  if (label) label.textContent = Math.round(camera.zoom * 100) + '%';
}

function brushWorldBounds(cut) {
  const bounds = cut.bounds;
  if (!bounds || bounds.x1 <= bounds.x0 || bounds.y1 <= bounds.y0) return null;
  const grow = Math.max(0, cut.expand | 0);
  const x = bounds.x0 + (cut.dx | 0) - grow;
  const y = bounds.y0 + (cut.dy | 0) - grow;
  const w = (bounds.x1 - bounds.x0) + grow * 2;
  const h = (bounds.y1 - bounds.y0) + grow * 2;
  if (w <= 0 || h <= 0) return null;
  return { x, y, w, h };
}

function ensureBrushEdge(cut) {
  if (!state.image || cut.type !== 'brush' || !cut.mask) return null;
  const key = [cut.id, cut.rev, cut.dx | 0, cut.dy | 0, cut.expand | 0].join(':');
  if (state.edgeKey === key && state.edgeCanvas) return state.edgeCanvas;
  const width = state.image.width;
  const height = state.image.height;
  const one = Cuts.buildMask(width, height, [cut]);
  if (!state.edgeCanvas) state.edgeCanvas = document.createElement('canvas');
  const canvas = state.edgeCanvas;
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, width, height);
  const bounds = cut.bounds;
  const grow = Math.max(0, cut.expand | 0);
  if (!bounds || bounds.x1 <= bounds.x0) {
    state.edgeKey = key;
    return canvas;
  }
  const x0 = Math.max(0, bounds.x0 + (cut.dx | 0) - grow);
  const y0 = Math.max(0, bounds.y0 + (cut.dy | 0) - grow);
  const x1 = Math.min(width, bounds.x1 + (cut.dx | 0) + grow);
  const y1 = Math.min(height, bounds.y1 + (cut.dy | 0) + grow);
  const rw = x1 - x0;
  const rh = y1 - y0;
  if (rw > 0 && rh > 0) {
    const image = ctx.createImageData(rw, rh);
    const data = image.data;
    for (let y = y0; y < y1; y += 1) {
      for (let x = x0; x < x1; x += 1) {
        const index = y * width + x;
        if (!one[index]) continue;
        const edge = x === 0 || y === 0 || x === width - 1 || y === height - 1
          || !one[index - 1] || !one[index + 1] || !one[index - width] || !one[index + width];
        if (!edge) continue;
        const local = ((y - y0) * rw + (x - x0)) * 4;
        data[local] = 255;
        data[local + 1] = 177;
        data[local + 2] = 94;
        data[local + 3] = 255;
      }
    }
    ctx.putImageData(image, x0, y0);
  }
  state.edgeKey = key;
  return canvas;
}

function strokeRectBounds(ctx, bounds) {
  if (!bounds) return;
  ctx.strokeRect(bounds.x0, bounds.y0, bounds.x1 - bounds.x0, bounds.y1 - bounds.y0);
}

function strokeOvalModel(ctx, model) {
  if (!model || model.rx <= 0 || model.ry <= 0) return;
  ctx.beginPath();
  ctx.ellipse(model.cx, model.cy, model.rx, model.ry, 0, 0, Math.PI * 2);
  ctx.stroke();
}

function drawShapeOutline(ctx, cut, selected, zoom) {
  ctx.lineWidth = (selected ? 1.8 : 1.25) / zoom;
  if (cut.type === 'brush') {
    if (selected && !drag.kind) {
      const edge = ensureBrushEdge(cut);
      if (edge) ctx.drawImage(edge, 0, 0);
      return;
    }
    const box = brushWorldBounds(cut);
    if (!box) return;
    ctx.setLineDash([5 / zoom, 4 / zoom]);
    ctx.strokeStyle = selected ? '#ffb15e' : 'rgba(126, 184, 232, 0.9)';
    ctx.strokeRect(box.x, box.y, box.w, box.h);
    ctx.setLineDash([]);
    return;
  }
  const baseRect = Cuts.rectPixelBounds({ x: cut.x, y: cut.y, w: cut.w, h: cut.h, expand: 0 });
  const realRect = Cuts.rectPixelBounds(cut);
  const baseOval = Cuts.ovalModel(cut, 0);
  const realOval = Cuts.ovalModel(cut);
  ctx.setLineDash([]);
  ctx.strokeStyle = selected ? '#ffb15e' : 'rgba(126, 184, 232, 0.95)';
  if (cut.type === 'oval') strokeOvalModel(ctx, selected ? baseOval : realOval);
  else strokeRectBounds(ctx, selected ? baseRect : realRect);
  if (selected && cut.expand) {
    ctx.setLineDash([6 / zoom, 4 / zoom]);
    ctx.strokeStyle = '#7ec8ff';
    if (cut.type === 'oval') strokeOvalModel(ctx, realOval);
    else strokeRectBounds(ctx, realRect);
    ctx.setLineDash([]);
  }
}

function handlePoints(cut) {
  const right = cut.x + cut.w;
  const bottom = cut.y + cut.h;
  return [
    { id: 'nw', x: cut.x, y: cut.y },
    { id: 'n', x: cut.x + cut.w / 2, y: cut.y },
    { id: 'ne', x: right, y: cut.y },
    { id: 'e', x: right, y: cut.y + cut.h / 2 },
    { id: 'se', x: right, y: bottom },
    { id: 's', x: cut.x + cut.w / 2, y: bottom },
    { id: 'sw', x: cut.x, y: bottom },
    { id: 'w', x: cut.x, y: cut.y + cut.h / 2 }
  ];
}

function drawHandles(ctx, cut, zoom) {
  const size = 8 / zoom;
  ctx.lineWidth = 1.5 / zoom;
  handlePoints(cut).forEach((handle) => {
    ctx.fillStyle = '#fffdf7';
    ctx.strokeStyle = '#e97c34';
    ctx.fillRect(handle.x - size / 2, handle.y - size / 2, size, size);
    ctx.strokeRect(handle.x - size / 2, handle.y - size / 2, size, size);
  });
}

function updateReadout() {
  if (!state.image || !state.hover || !els.cutReadout) return;
  const x = Math.floor(state.hover.x);
  const y = Math.floor(state.hover.y);
  if (x < 0 || y < 0 || x >= state.image.width || y >= state.image.height) {
    els.cutReadout.textContent = 'Outside the picture';
    return;
  }
  const on = state.mask && state.mask[y * state.image.width + x];
  els.cutReadout.textContent = 'x ' + x + ', y ' + y + ' · ' + (on ? 'cut' : 'keep');
}

function paintEditor() {
  ensureMask();
  const canvas = els.cutCanvas;
  const camera = state.cameras.cut;
  const sized = sizeCanvas(canvas);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(sized.dpr * camera.zoom, 0, 0, sized.dpr * camera.zoom, sized.dpr * camera.panX, sized.dpr * camera.panY);
  ctx.imageSmoothingEnabled = camera.zoom < 1;
  ctx.drawImage(state.image.canvas, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.globalCompositeOperation = 'destination-out';
  ctx.globalAlpha = 1 - state.previewOpacity;
  if (state.maskCanvas) ctx.drawImage(state.maskCanvas, 0, 0);
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  state.cuts.forEach((cut) => {
    drawShapeOutline(ctx, cut, cut.id === state.selectedId, camera.zoom);
  });
  if (state.preview) drawShapeOutline(ctx, state.preview, true, camera.zoom);
  const selected = selectedCut();
  if (selected && handlesVisible(selected) && drag.kind !== 'create') drawHandles(ctx, selected, camera.zoom);
  els.zoomLabel.textContent = Math.round(camera.zoom * 100) + '%';
  updateReadout();
}

function paintReadd() {
  const canvas = els.readdCanvas;
  const camera = state.cameras.readd;
  const show = els.showRestored.checked;
  if (state.edited && show) {
    ensureFinalBuffer();
    const finalCanvas = bufferFor('final');
    if (finalCanvas.width === state.image.width) {
      drawCanvas(canvas, camera, finalCanvas);
      return;
    }
  }
  if (state.edited) {
    drawCanvas(canvas, camera, state.edited.canvas);
    return;
  }
  ensureCutBuffer();
  drawCanvas(canvas, camera, bufferFor('cut'));
}

function paintActive() {
  if (!state.image) return;
  const step = state.step;
  const canvas = canvasFor(step);
  if (!canvas) return;
  if (!state.viewFitted[step]) {
    const rect = canvas.getBoundingClientRect();
    if (rect.width >= 20 && rect.height >= 20) {
      fitCamera(state.cameras[step], canvas, state.image.width, state.image.height);
      state.viewFitted[step] = true;
    }
  }
  if (step === 'cut') paintEditor();
  else if (step === 'savecut') {
    ensureCutBuffer();
    drawCanvas(canvas, state.cameras.savecut, bufferFor('cut'));
  } else if (step === 'readd') paintReadd();
  else if (step === 'final') {
    ensureFinalBuffer();
    drawCanvas(canvas, state.cameras.final, bufferFor('final'));
  }
}

function cutMeta(cut) {
  const catchText = cut.expand ? ' · catch ' + (cut.expand > 0 ? '+' : '') + cut.expand : '';
  if (cut.type === 'brush') return 'Brush' + catchText + (cut.open ? ' · drawing' : '');
  const label = cut.type === 'oval' ? 'Oval' : 'Rectangle';
  const empty = cut.type === 'oval'
    ? (() => {
      const model = Cuts.ovalModel(cut);
      return !model || model.rx <= 0 || model.ry <= 0;
    })()
    : !Cuts.rectPixelBounds(cut);
  return label + ' · ' + Math.round(cut.w) + '×' + Math.round(cut.h) + catchText + (empty ? ' · catches nothing' : '');
}

function syncSelectedListMeta() {
  const cut = selectedCut();
  if (!cut) return;
  const meta = els.cutList.querySelector('[data-cut-id="' + cut.id + '"] .cut-meta');
  if (meta) meta.textContent = cutMeta(cut);
}

function renderCutList() {
  els.cutList.replaceChildren();
  if (!state.cuts.length) {
    const empty = document.createElement('li');
    empty.className = 'muted tiny';
    empty.textContent = 'No cuts yet. Draw a rectangle, an oval, or a brush cut.';
    els.cutList.appendChild(empty);
    return;
  }
  state.cuts.forEach((cut) => {
    const item = document.createElement('li');
    item.className = 'cut-item' + (cut.id === state.selectedId ? ' selected' : '');
    item.dataset.cutId = cut.id;
    const text = document.createElement('div');
    const name = document.createElement('strong');
    name.textContent = cut.name;
    const meta = document.createElement('div');
    meta.className = 'cut-meta muted tiny';
    meta.textContent = cutMeta(cut);
    text.append(name, meta);
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = 'Delete';
    remove.addEventListener('click', (event) => {
      event.stopPropagation();
      deleteCut(cut.id);
    });
    item.addEventListener('click', () => selectCut(cut.id, !cut.open));
    item.append(text, remove);
    els.cutList.appendChild(item);
  });
}

function writeNumber(input, value) {
  if (document.activeElement === input) return;
  const text = String(value);
  if (input.value !== text) input.value = text;
}

function syncInspector() {
  const cut = selectedCut();
  els.inspectorEmpty.classList.toggle('hidden', !!cut);
  els.inspectorBody.classList.toggle('hidden', !cut);
  if (!cut) return;
  els.inspectorTitle.textContent = cut.name + (cut.open ? ' (drawing)' : '');
  els.inspectorMeta.textContent = cutMeta(cut);
  const box = cut.type === 'rect' || cut.type === 'oval';
  els.boxFields.classList.toggle('hidden', !box);
  els.brushFields.classList.toggle('hidden', cut.type !== 'brush');
  if (box) {
    writeNumber(els.fieldX, Math.round(cut.x));
    writeNumber(els.fieldY, Math.round(cut.y));
    writeNumber(els.fieldW, Math.round(cut.w));
    writeNumber(els.fieldH, Math.round(cut.h));
  }
  if (cut.type === 'brush') {
    writeNumber(els.fieldDx, cut.dx | 0);
    writeNumber(els.fieldDy, cut.dy | 0);
    els.btnBrushAdd.classList.toggle('active', !!(cut.open && state.brushMode !== 'erase'));
    els.btnBrushErase.classList.toggle('active', !!(cut.open && state.brushMode === 'erase'));
  }
  writeNumber(els.fieldCatch, cut.expand || 0);
  if (document.activeElement !== els.catchRange) {
    const shown = String(clamp(cut.expand || 0, -256, 256));
    if (els.catchRange.value !== shown) els.catchRange.value = shown;
  }
}

function syncCanvasToolClass() {
  const canvas = els.cutCanvas;
  canvas.classList.remove('tool-edit', 'tool-rect', 'tool-oval', 'tool-brush', 'tool-pan');
  if (!state.space) canvas.classList.add('tool-' + state.tool);
  else canvas.classList.add('tool-pan');
}

function syncBrushControls() {
  const selected = selectedCut();
  const show = state.tool === 'brush' || (selected && selected.type === 'brush');
  els.brushControls.classList.toggle('hidden', !show);
}

function syncBanner() {
  const open = openBrush();
  els.brushBanner.classList.toggle('hidden', !open);
  if (!open) return;
  const verb = state.brushMode === 'erase' ? 'Erasing from' : 'Painting';
  els.brushBannerText.textContent = verb + ' ' + open.name + '. Draw every stroke you want, then finish it.';
}

function renderCutChrome() {
  document.querySelectorAll('[data-tool]').forEach((button) => {
    button.classList.toggle('active', button.dataset.tool === state.tool);
  });
  syncCanvasToolClass();
  syncBrushControls();
  syncBanner();
  updateHistoryButtons();
  els.btnClearCuts.disabled = state.cuts.length === 0;
  if (state.listDirty) {
    renderCutList();
    state.listDirty = false;
  } else {
    syncSelectedListMeta();
  }
  syncInspector();
}

function setNote(node, text, kind) {
  node.textContent = text;
  node.className = 'note' + (kind ? ' ' + kind : '');
}

function renderSaveChrome() {
  if (!state.image) return;
  if (state.step === 'savecut') ensureMask();
  const suggestedCut = defaultCutName(state.image.name);
  els.saveCutName.textContent = state.cutPath ? baseName(state.cutPath) : suggestedCut;
  els.savePartsName.textContent = state.partsPath ? baseName(state.partsPath) : partsNameFor(suggestedCut);
  els.saveStats.textContent = state.maskCount
    ? state.maskCount.toLocaleString() + ' pixels removed'
    : 'Nothing is marked for cutting';
  els.btnSaveCut.disabled = !state.maskCount;
  if (!state.maskCount) setNote(els.saveNote, 'Draw a cut on the previous step first.', 'warn');
  else if (state.savedRevision && state.savedRevision !== state.cutRevision) {
    setNote(els.saveNote, 'Cuts changed after the last save. Save again so the file matches what you send.', 'warn');
  } else if (state.savedRevision) setNote(els.saveNote, 'Saved. Upload the cut image only. The parts file stays beside it.', 'ok');
  else setNote(els.saveNote, 'The original file is not changed.', '');
}

function renderReaddChrome() {
  if (!state.image) return;
  els.editedName.textContent = state.edited ? state.edited.name : 'None loaded';
  if (!state.edited) els.readdMeta.textContent = 'Original is ' + state.image.width + ' × ' + state.image.height + '.';
  else els.readdMeta.textContent = 'Both pictures are ' + state.image.width + ' × ' + state.image.height + '.';
  if (state.partsOverride) els.partsName.textContent = state.partsOverride.name;
  else if (state.cuts.length) els.partsName.textContent = 'Using cuts from this session';
  else els.partsName.textContent = 'No cuts yet';
  els.btnUseDrawn.disabled = !state.partsOverride;
  if (state.partsOverride) {
    setNote(els.readdNote, 'Restoring from the loaded cut-parts file, not the cuts drawn in this session.', 'warn');
  } else if (!state.savedRevision && state.cuts.length) {
    setNote(els.readdNote, 'The cut image has not been saved from this session yet. The parts put back are the cuts drawn here.', '');
  } else if (state.savedRevision && state.savedRevision !== state.cutRevision) {
    setNote(els.readdNote, 'Cuts changed after the cut image was saved. Save the cut image again if the holes should match this drawing.', 'warn');
  } else if (state.edited) setNote(els.readdNote, 'The original cut pixels sit on top of the edited picture.', 'ok');
  else setNote(els.readdNote, 'Choose the edited picture, or drop it on this step.', '');
}

function renderFinalChrome() {
  if (!state.image) return;
  els.finalName.textContent = state.finalPath ? baseName(state.finalPath) : defaultFinalName(state.image.name);
  const suggested = defaultFinalName(state.image.name);
  if (state.savedRevision && state.savedRevision !== state.cutRevision && !state.partsOverride) {
    setNote(els.finalNote, 'Cuts changed after the cut image was saved. The pixels put back follow the drawing in this session.', 'warn');
  } else if (/\.jpe?g$/i.test(suggested)) {
    setNote(els.finalNote, 'JPEG cannot keep a transparent pixel, so an empty pixel is filled with white. PNG keeps the pixels exact.', '');
  } else setNote(els.finalNote, 'PNG and WebP saved here are lossless.', 'ok');
}

function renderChoose() {
  if (!state.image) {
    els.sourceMeta.textContent = 'None';
    els.sourceCard.className = 'source-empty';
    els.sourceCard.replaceChildren();
    els.sourceCard.textContent = 'No picture yet.';
    return;
  }
  const image = state.image;
  els.sourceMeta.textContent = image.width + ' × ' + image.height;
  els.sourceCard.className = '';
  els.sourceCard.replaceChildren();
  const row = document.createElement('div');
  row.className = 'file-item';
  const img = document.createElement('img');
  img.src = image.thumb;
  img.alt = '';
  const text = document.createElement('div');
  const name = document.createElement('strong');
  name.textContent = image.name;
  const path = document.createElement('div');
  path.className = 'file-path';
  path.textContent = image.path;
  text.append(name, path);
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.textContent = 'Remove';
  remove.addEventListener('click', () => {
    clearOriginal();
  });
  row.append(img, text, remove);
  els.sourceCard.appendChild(row);
}

function hasRestoreSource() {
  if (state.partsOverride) return true;
  if (!state.image || !state.cuts.length) return false;
  ensureMask();
  return state.maskCount > 0;
}

function canEnter(step) {
  if (step === 'choose') return true;
  if (!state.image) return false;
  if (step === 'final') return !!state.edited && hasRestoreSource();
  return true;
}

function nextStepId() {
  const index = STEPS.indexOf(state.step);
  return index >= 0 && index < STEPS.length - 1 ? STEPS[index + 1] : '';
}

function prevStepId() {
  const index = STEPS.indexOf(state.step);
  return index > 0 ? STEPS[index - 1] : '';
}

function nextBlockReason() {
  const next = nextStepId();
  if (!next || canEnter(next)) return '';
  if (!state.image) return 'Choose a picture first.';
  if (next === 'final' && !state.edited) return 'Load the edited picture first.';
  if (next === 'final') return 'Draw a cut, or load the cut-parts file, before saving the final picture.';
  return '';
}

function statusForStep() {
  if (state.step === 'choose') {
    return state.image
      ? state.image.name + ' · ' + state.image.width + ' × ' + state.image.height
      : 'Choose a PNG, JPG, JPEG, or WebP picture to begin.';
  }
  if (state.step === 'cut') {
    if (openBrush()) return 'Painting a brush cut. Finish it when the shape is right.';
    return 'Rectangle, Oval, or Brush makes a cut. Edit moves it. Catch grows or shrinks it.';
  }
  if (state.step === 'savecut') return 'Checkerboard pixels are removed from the file. Upload the cut image, not the parts file.';
  if (state.step === 'readd') {
    return state.edited
      ? 'The original cut pixels are placed on top of the edited picture.'
      : 'Load the edited picture. It must match the original pixel size.';
  }
  return 'Save the edited picture with the original cut pixels put back.';
}

function renderStepper() {
  els.stepper.replaceChildren();
  const currentIndex = STEPS.indexOf(state.step);
  STEPS.forEach((id, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'step-btn';
    if (id === state.step) button.classList.add('active');
    if (index < currentIndex) button.classList.add('done');
    button.disabled = !canEnter(id);
    const num = document.createElement('span');
    num.className = 'step-num';
    num.textContent = String(index + 1);
    const label = document.createElement('span');
    label.className = 'step-label';
    label.textContent = STEP_LABELS[id];
    button.append(num, label);
    button.addEventListener('click', () => goTo(id));
    els.stepper.appendChild(button);
  });
}

function renderPanels() {
  document.querySelectorAll('.step-panel').forEach((panel) => {
    panel.classList.toggle('active', panel.dataset.step === state.step);
  });
  const next = nextStepId();
  els.btnBack.disabled = !prevStepId();
  els.btnNext.disabled = !next || !canEnter(next);
  els.btnNext.textContent = NEXT_LABELS[next] || 'Next';
  els.btnNext.title = nextBlockReason();
  els.statusText.textContent = statusForStep();
}

function renderAll() {
  renderStepper();
  renderPanels();
  renderChoose();
  renderCutChrome();
  renderSaveChrome();
  renderReaddChrome();
  renderFinalChrome();
  requestRender();
}

function goTo(step) {
  if (!step || step === state.step) return;
  if (drag.kind) endDrag();
  if (state.step === 'cut' && step !== 'cut') finishOpenBrush();
  state.preview = null;
  state.maskDirty = true;
  if (!canEnter(step)) {
    renderAll();
    return;
  }
  state.step = step;
  renderAll();
}

function hasWork() {
  return state.cuts.length > 0 || !!state.edited || !!state.partsOverride || state.cutRevision > 0;
}

function clearWork() {
  state.cuts = [];
  state.cutSeq = 1;
  state.selectedId = '';
  state.preview = null;
  state.tool = 'rect';
  state.brushMode = 'add';
  state.undo = [];
  state.redo = [];
  state.cutRevision = 0;
  state.savedRevision = 0;
  state.cutPath = '';
  state.partsPath = '';
  state.finalPath = '';
  state.edited = null;
  state.partsOverride = null;
  state.mask = null;
  state.maskCount = 0;
  state.maskDirty = true;
  state.cutBufferDirty = true;
  state.finalBufferDirty = true;
  state.listDirty = true;
  state.edgeKey = '';
  state.viewFitted = { cut: false, savecut: false, readd: false, final: false };
}

function makeThumb(canvas) {
  const max = 96;
  const scale = Math.min(max / canvas.width, max / canvas.height, 1);
  const thumb = document.createElement('canvas');
  thumb.width = Math.max(1, Math.round(canvas.width * scale));
  thumb.height = Math.max(1, Math.round(canvas.height * scale));
  thumb.getContext('2d').drawImage(canvas, 0, 0, thumb.width, thumb.height);
  return thumb.toDataURL('image/png');
}

function decodeToCanvas(bytes, mime) {
  const copy = toUint8(bytes);
  const blob = new Blob([copy], { type: mime || 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        if (!canvas.width || !canvas.height) throw new Error('That picture has no pixels.');
        if (canvas.width * canvas.height > 100000000) throw new Error('That picture is too large.');
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0);
        const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);
        resolve({
          canvas,
          width: canvas.width,
          height: canvas.height,
          pixels: new Uint8Array(image.data)
        });
      } catch (err) {
        URL.revokeObjectURL(url);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not read that picture.'));
    };
    img.src = url;
  });
}

async function loadOriginal(filePath) {
  if (state.image && hasWork()) {
    const ok = await ask(
      'Replace the current picture?',
      'Cuts and the edited picture in this session will be cleared. Saved files already on disk stay as they are.',
      'Replace'
    );
    if (!ok) return;
  }
  setLoading(true, 'Opening picture…');
  await nextFrame();
  try {
    const file = await window.ncae.readImage(filePath);
    const decoded = await decodeToCanvas(file.bytes, file.mime);
    clearWork();
    state.image = {
      path: file.path,
      name: file.name,
      width: decoded.width,
      height: decoded.height,
      canvas: decoded.canvas,
      pixels: decoded.pixels,
      thumb: makeThumb(decoded.canvas)
    };
    state.step = 'choose';
    toast('Loaded ' + file.name);
    renderAll();
  } catch (err) {
    toast(err.message || String(err), 'danger');
  } finally {
    setLoading(false);
  }
}

async function clearOriginal() {
  if (!state.image) return;
  if (hasWork()) {
    const ok = await ask(
      'Remove this picture?',
      'Cuts, the edited picture, and the restore setup in this session will be cleared.',
      'Remove'
    );
    if (!ok) return;
  }
  if (drag.kind) endDrag();
  state.image = null;
  clearWork();
  state.step = 'choose';
  renderAll();
}

async function loadEdited(filePath) {
  if (!state.image) {
    toast('Choose the original picture first.', 'warn');
    return;
  }
  if (/CutParts/i.test(baseName(filePath))) {
    toast('That looks like the cut-parts file. Use Load cut parts for it.', 'warn');
    return;
  }
  setLoading(true, 'Opening the edited picture…');
  await nextFrame();
  try {
    const file = await window.ncae.readImage(filePath);
    const decoded = await decodeToCanvas(file.bytes, file.mime);
    if (decoded.width !== state.image.width || decoded.height !== state.image.height) {
      toast(
        'The edited picture is ' + decoded.width + '×' + decoded.height
          + '. The original is ' + state.image.width + '×' + state.image.height + '. They have to match.',
        'danger'
      );
      return;
    }
    state.edited = {
      path: file.path,
      name: file.name,
      width: decoded.width,
      height: decoded.height,
      canvas: decoded.canvas,
      pixels: decoded.pixels
    };
    state.finalBufferDirty = true;
    state.viewFitted.readd = false;
    state.viewFitted.final = false;
    toast('Loaded ' + file.name);
    renderAll();
  } catch (err) {
    toast(err.message || String(err), 'danger');
  } finally {
    setLoading(false);
  }
}

async function loadParts(filePath) {
  if (!state.image) {
    toast('Choose the original picture first.', 'warn');
    return;
  }
  if (!/CutParts/i.test(baseName(filePath))) {
    const ok = await ask(
      'This file does not look like a cut-parts picture.',
      'The parts file ends in _CutParts.png. It holds the removed pixels. Loading the cut image here would cover the edited picture.',
      'Load anyway'
    );
    if (!ok) return;
  }
  if (state.cuts.length) {
    const ok = await ask(
      'Use this file instead of the cuts drawn in this session?',
      'You can switch back with Use drawn cuts.',
      'Use file'
    );
    if (!ok) return;
  }
  setLoading(true, 'Opening cut parts…');
  await nextFrame();
  try {
    const file = await window.ncae.readImage(filePath);
    const decoded = await decodeToCanvas(file.bytes, file.mime);
    if (decoded.width !== state.image.width || decoded.height !== state.image.height) {
      toast(
        'The parts picture is ' + decoded.width + '×' + decoded.height
          + '. The original is ' + state.image.width + '×' + state.image.height + '. They have to match.',
        'danger'
      );
      return;
    }
    state.partsOverride = {
      path: file.path,
      name: file.name,
      width: decoded.width,
      height: decoded.height,
      pixels: decoded.pixels
    };
    state.finalBufferDirty = true;
    toast('Loaded cut parts from ' + file.name);
    renderAll();
  } catch (err) {
    toast(err.message || String(err), 'danger');
  } finally {
    setLoading(false);
  }
}

async function saveCutImage() {
  if (!state.image) return;
  if (drag.kind) endDrag();
  finishOpenBrush();
  state.preview = null;
  state.maskDirty = true;
  ensureMask();
  renderAll();
  if (!state.maskCount) {
    toast('Nothing is cut yet. Draw at least one cut first.', 'warn');
    return;
  }
  const suggested = joinPath(dirName(state.image.path), defaultCutName(state.image.name));
  let filePath = '';
  try {
    filePath = await window.ncae.pickSave({
      title: 'Save cut image',
      defaultPath: suggested,
      kind: 'cut'
    });
  } catch (err) {
    toast(err.message || String(err), 'danger');
    return;
  }
  if (!filePath) return;
  const partsPath = joinPath(dirName(filePath), partsNameFor(filePath));
  setLoading(true, 'Saving the cut image…');
  await nextFrame();
  try {
    ensureMask();
    const revisionAtSave = state.cutRevision;
    const width = state.image.width;
    const height = state.image.height;
    const files = [
      { filePath, width, height, rgba: Cuts.cutPixels(state.image.pixels, state.mask), kind: 'cut' },
      { filePath: partsPath, width, height, rgba: Cuts.partsPixels(state.image.pixels, state.mask), kind: 'parts' }
    ];
    let result = await window.ncae.saveImages({ files, overwrite: false });
    if (result && result.code === 'exists') {
      const ok = await ask('Replace the existing file?', (result.paths || []).join('\n'), 'Replace');
      if (!ok) return;
      result = await window.ncae.saveImages({ files, overwrite: true });
    }
    if (!result || !result.ok) throw new Error('The cut image was not saved.');
    state.savedRevision = revisionAtSave;
    state.cutPath = result.paths[0];
    state.partsPath = result.paths[1] || partsPath;
    state.partsOverride = null;
    state.finalBufferDirty = true;
    toast('Saved the cut image. Upload that file, not the parts file.');
    renderAll();
    try {
      await window.ncae.showItemInFolder(state.cutPath);
    } catch (_err) {
      // The file is saved even if Explorer could not select it.
    }
  } catch (err) {
    toast(err.message || String(err), 'danger');
  } finally {
    setLoading(false);
  }
}

async function saveFinalImage() {
  if (!state.image || !state.edited) return;
  if (!hasRestoreSource()) {
    toast('There are no cut parts to put back.', 'warn');
    return;
  }
  const suggested = joinPath(dirName(state.image.path), defaultFinalName(state.image.name));
  let filePath = '';
  try {
    filePath = await window.ncae.pickSave({
      title: 'Save final image',
      defaultPath: suggested,
      kind: 'final'
    });
  } catch (err) {
    toast(err.message || String(err), 'danger');
    return;
  }
  if (!filePath) return;
  setLoading(true, 'Saving the final image…');
  await nextFrame();
  try {
    const rgba = composeFinal();
    if (!rgba) throw new Error('There are no cut parts to put back.');
    const files = [{
      filePath,
      width: state.image.width,
      height: state.image.height,
      rgba,
      kind: 'final'
    }];
    let result = await window.ncae.saveImages({ files, overwrite: false });
    if (result && result.code === 'exists') {
      const ok = await ask('Replace the existing file?', (result.paths || []).join('\n'), 'Replace');
      if (!ok) return;
      result = await window.ncae.saveImages({ files, overwrite: true });
    }
    if (!result || !result.ok) throw new Error('The final image was not saved.');
    state.finalPath = result.paths[0];
    toast('Saved the final image.');
    renderAll();
    try {
      await window.ncae.showItemInFolder(state.finalPath);
    } catch (_err) {
      // The file is saved even if Explorer could not select it.
    }
  } catch (err) {
    const hint = /\.jpe?g$/i.test(filePath) ? ' Try PNG instead.' : '';
    toast((err.message || String(err)) + hint, 'danger');
  } finally {
    setLoading(false);
  }
}

function finishOpenBrush() {
  const cut = openBrush();
  if (!cut) return false;
  const pixels = cut.mask ? Cuts.countMask(cut.mask) : 0;
  if (!pixels) {
    pushUndo();
    state.cuts = state.cuts.filter((item) => item.id !== cut.id);
    if (state.selectedId === cut.id) state.selectedId = '';
    state.brushMode = 'add';
    state.listDirty = true;
    markCutsDirty();
    renderAll();
    toast('Empty brush cut discarded.');
    return true;
  }
  cut.open = false;
  state.brushMode = 'add';
  state.listDirty = true;
  renderCutChrome();
  renderPanels();
  return true;
}

function selectCut(id, editTool) {
  if (drag.kind) return;
  if (!id) {
    state.selectedId = '';
    state.listDirty = true;
    renderCutChrome();
    return;
  }
  if (state.selectedId !== id) {
    const open = state.cuts.find((cut) => cut.open && cut.id !== id);
    if (open) finishOpenBrush();
  }
  if (!cutById(id)) return;
  state.selectedId = id;
  if (editTool) state.tool = 'edit';
  state.listDirty = true;
  renderCutChrome();
}

function deleteCut(id) {
  if (!cutById(id)) return;
  if (drag.kind) endDrag();
  pushUndo();
  state.cuts = state.cuts.filter((cut) => cut.id !== id);
  if (state.selectedId === id) state.selectedId = '';
  state.listDirty = true;
  markCutsDirty();
  renderCutChrome();
}

async function clearCuts() {
  if (!state.cuts.length) return;
  if (drag.kind) endDrag();
  const ok = await ask('Clear every cut?', 'The picture stays loaded.', 'Clear');
  if (!ok) return;
  pushUndo();
  state.cuts = [];
  state.selectedId = '';
  state.preview = null;
  state.brushMode = 'add';
  state.listDirty = true;
  markCutsDirty();
  renderCutChrome();
}

function setTool(tool) {
  if (tool === 'brush') state.brushMode = 'add';
  state.tool = tool;
  renderCutChrome();
}

function setBrushSize(value) {
  state.brushSize = clamp(Math.round(Number(value) || 1), 1, 512);
  els.brushInput.value = String(state.brushSize);
}

function setCatch(value, record) {
  const cut = selectedCut();
  if (!cut) return;
  const next = clamp(Math.round(Number(value) || 0), -256, 256);
  if ((cut.expand || 0) === next) {
    syncInspector();
    return;
  }
  if (record) pushUndo();
  cut.expand = next;
  cut.rev += 1;
  markCutsDirty();
}

function openBrushEdit(mode) {
  const cut = selectedCut();
  if (!cut || cut.type !== 'brush') {
    toast('Select a brush cut first.', 'warn');
    return;
  }
  const other = state.cuts.find((item) => item.open && item.id !== cut.id);
  if (other) finishOpenBrush();
  const again = cutById(cut.id);
  if (!again) return;
  again.open = true;
  state.brushMode = mode === 'erase' ? 'erase' : 'add';
  state.tool = 'brush';
  state.selectedId = again.id;
  state.listDirty = true;
  renderCutChrome();
  els.cutCanvas.focus();
}

function commitBoxFields() {
  const cut = selectedCut();
  if (!cut || (cut.type !== 'rect' && cut.type !== 'oval')) return;
  const x = Math.round(Number(els.fieldX.value));
  const y = Math.round(Number(els.fieldY.value));
  const w = Math.round(Number(els.fieldW.value));
  const h = Math.round(Number(els.fieldH.value));
  if (![x, y, w, h].every(Number.isFinite)) return;
  const nextW = Math.max(1, w);
  const nextH = Math.max(1, h);
  if (cut.x === x && cut.y === y && cut.w === nextW && cut.h === nextH) return;
  pushUndo();
  cut.x = x;
  cut.y = y;
  cut.w = nextW;
  cut.h = nextH;
  cut.rev += 1;
  state.listDirty = true;
  markCutsDirty();
  renderCutChrome();
}

function commitBrushOffset() {
  const cut = selectedCut();
  if (!cut || cut.type !== 'brush') return;
  const dx = Math.round(Number(els.fieldDx.value));
  const dy = Math.round(Number(els.fieldDy.value));
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
  if ((cut.dx | 0) === dx && (cut.dy | 0) === dy) return;
  pushUndo();
  cut.dx = dx;
  cut.dy = dy;
  cut.rev += 1;
  markCutsDirty();
}

function createBrushCut() {
  pushUndo();
  const cut = {
    id: uid(),
    name: 'Cut ' + state.cutSeq,
    type: 'brush',
    mask: new Uint8Array(state.image.width * state.image.height),
    bounds: Cuts.emptyBounds(),
    dx: 0,
    dy: 0,
    expand: DEFAULT_CATCH,
    open: true,
    rev: 1,
    x: 0,
    y: 0,
    w: 0,
    h: 0
  };
  state.cutSeq += 1;
  state.cuts.push(cut);
  state.selectedId = cut.id;
  state.brushMode = 'add';
  state.listDirty = true;
  renderCutChrome();
  return cut;
}

function boxFromPoints(x0, y0, x1, y1, square) {
  let dx = x1 - x0;
  let dy = y1 - y0;
  if (square) {
    const size = Math.max(Math.abs(dx), Math.abs(dy));
    dx = (dx < 0 ? -1 : 1) * size;
    dy = (dy < 0 ? -1 : 1) * size;
  }
  return {
    x: Math.round(Math.min(x0, x0 + dx)),
    y: Math.round(Math.min(y0, y0 + dy)),
    w: Math.max(0, Math.round(Math.abs(dx))),
    h: Math.max(0, Math.round(Math.abs(dy)))
  };
}

function resizeFromStart(start, handle, x, y, square) {
  const left = start.x;
  const top = start.y;
  const right = start.x + start.w;
  const bottom = start.y + start.h;
  let x0 = left;
  let y0 = top;
  let x1 = right;
  let y1 = bottom;
  if (handle.indexOf('w') >= 0) x0 = x;
  if (handle.indexOf('e') >= 0) x1 = x;
  if (handle.indexOf('n') >= 0) y0 = y;
  if (handle.indexOf('s') >= 0) y1 = y;
  if (square && handle.length === 2) {
    const anchorX = handle.indexOf('w') >= 0 ? right : left;
    const anchorY = handle.indexOf('n') >= 0 ? bottom : top;
    let dx = x - anchorX;
    let dy = y - anchorY;
    const size = Math.max(Math.abs(dx), Math.abs(dy));
    dx = (dx < 0 ? -1 : 1) * size;
    dy = (dy < 0 ? -1 : 1) * size;
    x0 = Math.min(anchorX, anchorX + dx);
    x1 = Math.max(anchorX, anchorX + dx);
    y0 = Math.min(anchorY, anchorY + dy);
    y1 = Math.max(anchorY, anchorY + dy);
  }
  return {
    x: Math.round(Math.min(x0, x1)),
    y: Math.round(Math.min(y0, y1)),
    w: Math.max(1, Math.round(Math.abs(x1 - x0))),
    h: Math.max(1, Math.round(Math.abs(y1 - y0)))
  };
}

function handlesVisible(cut) {
  if (!cut || cut.id !== state.selectedId) return false;
  if (cut.type !== 'rect' && cut.type !== 'oval') return false;
  if (state.tool === 'edit') return true;
  if (state.tool === 'rect' && cut.type === 'rect') return true;
  if (state.tool === 'oval' && cut.type === 'oval') return true;
  return false;
}

function handleAt(cut, world, zoom) {
  if (!cut || (cut.type !== 'rect' && cut.type !== 'oval')) return '';
  const limit = 10 / Math.max(zoom, 0.05);
  let best = '';
  let bestDist = limit;
  handlePoints(cut).forEach((handle) => {
    const dist = Math.hypot(handle.x - world.x, handle.y - world.y);
    if (dist <= bestDist) {
      best = handle.id;
      bestDist = dist;
    }
  });
  return best;
}

function topCutAt(world) {
  if (!state.image) return null;
  const x = Math.floor(world.x);
  const y = Math.floor(world.y);
  for (let i = state.cuts.length - 1; i >= 0; i -= 1) {
    if (Cuts.coversPixel(state.cuts[i], x, y, state.image.width, state.image.height)) return state.cuts[i];
  }
  return null;
}

function releasePointer() {
  if (!drag.canvas || drag.pointerId < 0) return;
  try {
    if (drag.canvas.hasPointerCapture(drag.pointerId)) drag.canvas.releasePointerCapture(drag.pointerId);
  } catch (_err) {
    // already released
  }
}

function clearDrag() {
  drag.kind = '';
  drag.pointerId = -1;
  drag.canvas = null;
  drag.pushedUndo = false;
  drag.changed = false;
  drag.moved = false;
  drag.erase = false;
  drag.cutId = '';
  drag.handle = '';
  drag.shape = '';
  drag.startGeom = null;
}

function armPointer(kind, event, canvas, camera) {
  drag.kind = kind;
  drag.pointerId = event.pointerId;
  drag.canvas = canvas;
  drag.camera = camera;
  drag.changed = false;
  drag.moved = false;
  drag.pushedUndo = false;
  try {
    canvas.setPointerCapture(event.pointerId);
  } catch (_err) {
    // pointer may already be released
  }
}

function endDrag() {
  if (!drag.kind) return;
  const kind = drag.kind;
  const canvas = drag.canvas;
  releasePointer();
  if (kind === 'paint') finishPaintStroke();
  else if (kind === 'create') commitPreview();
  else if (kind === 'move' || kind === 'resize') endGeometryDrag();
  if (canvas) canvas.classList.remove('dragging');
  clearDrag();
  if (els.cutCanvas) els.cutCanvas.style.cursor = '';
}

function cancelDrag() {
  const kind = drag.kind;
  const pushed = drag.pushedUndo;
  const canvas = drag.canvas;
  releasePointer();
  state.preview = null;
  if (canvas) canvas.classList.remove('dragging');
  clearDrag();
  if (els.cutCanvas) els.cutCanvas.style.cursor = '';
  if (kind === 'create') {
    state.maskDirty = true;
    requestRender();
    return;
  }
  if (pushed) {
    const snap = state.undo.pop();
    if (snap) restoreSnapshot(snap);
    updateHistoryButtons();
  }
}

function finishPaintStroke() {
  const cut = cutById(drag.cutId);
  if (!drag.changed && drag.pushedUndo) {
    const snap = state.undo.pop();
    if (snap) restoreSnapshot(snap);
    return;
  }
  if (cut && cut.type === 'brush' && drag.erase) {
    cut.bounds = Cuts.boundsOf(cut.mask, state.image.width, state.image.height);
    cut.rev += 1;
    state.maskDirty = true;
    state.cutBufferDirty = true;
    state.finalBufferDirty = true;
  }
  state.listDirty = true;
  renderCutChrome();
  requestRender();
}

function commitPreview() {
  const preview = state.preview;
  const moved = drag.moved;
  state.preview = null;
  if (!preview || !moved || preview.w < 1 || preview.h < 1) {
    state.maskDirty = true;
    requestRender();
    return;
  }
  pushUndo();
  const cut = {
    id: uid(),
    name: 'Cut ' + state.cutSeq,
    type: preview.type,
    x: preview.x,
    y: preview.y,
    w: preview.w,
    h: preview.h,
    dx: 0,
    dy: 0,
    expand: DEFAULT_CATCH,
    open: false,
    rev: 1
  };
  state.cutSeq += 1;
  state.cuts.push(cut);
  state.selectedId = cut.id;
  state.listDirty = true;
  markCutsDirty();
  renderCutChrome();
}

function endGeometryDrag() {
  if (!drag.changed && drag.pushedUndo) {
    state.undo.pop();
    updateHistoryButtons();
  }
  state.listDirty = true;
  renderCutChrome();
}

function beginPan(step, canvas, event) {
  if (drag.kind) return;
  const camera = state.cameras[step];
  armPointer('pan', event, canvas, step);
  drag.clientX = event.clientX;
  drag.clientY = event.clientY;
  drag.panX = camera.panX;
  drag.panY = camera.panY;
  canvas.classList.add('dragging');
  if (event.button === 1) event.preventDefault();
}

function beginMove(cut, event, world) {
  if (drag.kind) return;
  pushUndo();
  armPointer('move', event, els.cutCanvas, 'cut');
  drag.pushedUndo = true;
  drag.cutId = cut.id;
  drag.worldX = world.x;
  drag.worldY = world.y;
  drag.startGeom = { x: cut.x, y: cut.y, w: cut.w, h: cut.h };
  drag.startDx = cut.dx | 0;
  drag.startDy = cut.dy | 0;
}

function beginResize(cut, handle, event, world) {
  if (drag.kind) return;
  pushUndo();
  armPointer('resize', event, els.cutCanvas, 'cut');
  drag.pushedUndo = true;
  drag.cutId = cut.id;
  drag.handle = handle;
  drag.startGeom = { x: cut.x, y: cut.y, w: cut.w, h: cut.h };
  drag.worldX = world.x;
  drag.worldY = world.y;
}

function beginShape(event, world, type) {
  if (drag.kind) return;
  const forced = event.ctrlKey || event.metaKey;
  const selected = selectedCut();
  if (!forced && selected && selected.type === type && handlesVisible(selected)) {
    const handle = handleAt(selected, world, state.cameras.cut.zoom);
    if (handle) {
      beginResize(selected, handle, event, world);
      return;
    }
    const x = Math.floor(world.x);
    const y = Math.floor(world.y);
    if (Cuts.coversPixel(selected, x, y, state.image.width, state.image.height)) {
      beginMove(selected, event, world);
      return;
    }
  }
  armPointer('create', event, els.cutCanvas, 'cut');
  drag.shape = type;
  drag.anchorX = world.x;
  drag.anchorY = world.y;
  drag.clientX = event.clientX;
  drag.clientY = event.clientY;
}

function beginEdit(event, world) {
  if (drag.kind) return;
  const selected = selectedCut();
  if (selected && handlesVisible(selected)) {
    const handle = handleAt(selected, world, state.cameras.cut.zoom);
    if (handle) {
      beginResize(selected, handle, event, world);
      return;
    }
  }
  const hit = topCutAt(world);
  if (hit) {
    if (hit.id !== state.selectedId) {
      const open = state.cuts.find((cut) => cut.open && cut.id !== hit.id);
      if (open) finishOpenBrush();
    }
    const again = cutById(hit.id);
    if (!again) return;
    state.selectedId = again.id;
    state.listDirty = true;
    renderCutChrome();
    beginMove(again, event, world);
    return;
  }
  state.selectedId = '';
  state.listDirty = true;
  renderCutChrome();
  beginPan('cut', els.cutCanvas, event);
}

function beginPaint(event, world) {
  if (drag.kind) return;
  const erase = state.brushMode === 'erase' || event.altKey;
  let cut = openBrush();
  let pushed = false;
  if (!cut && erase) {
    const selected = selectedCut();
    if (!selected || selected.type !== 'brush') {
      toast('Select a brush cut to erase from.', 'warn');
      return;
    }
    selected.open = true;
    cut = selected;
    state.brushMode = 'erase';
  }
  if (!cut) {
    if (erase) return;
    cut = createBrushCut();
    pushed = true;
  }
  if (!pushed) {
    pushUndo();
    pushed = true;
  }
  armPointer('paint', event, els.cutCanvas, 'cut');
  drag.pushedUndo = pushed;
  drag.erase = !!erase;
  drag.cutId = cut.id;
  drag.lastX = world.x;
  drag.lastY = world.y;
  paintStroke(cut, world.x, world.y);
}

function paintStroke(cut, x, y) {
  if (!cut || !cut.mask || !state.image) return;
  const hit = Cuts.stampSegment(
    cut.mask,
    state.image.width,
    state.image.height,
    drag.lastX,
    drag.lastY,
    x,
    y,
    state.brushSize / 2,
    drag.erase ? 0 : 1
  );
  drag.lastX = x;
  drag.lastY = y;
  if (!hit.changed) return;
  drag.changed = true;
  if (!drag.erase && hit.bounds) cut.bounds = Cuts.unionBounds(cut.bounds, hit.bounds);
  cut.rev += 1;
  markCutsDirty();
}

function moveCut(world) {
  const cut = cutById(drag.cutId);
  if (!cut) return;
  if (cut.type === 'brush') {
    const dx = drag.startDx + Math.round(world.x - drag.worldX);
    const dy = drag.startDy + Math.round(world.y - drag.worldY);
    if (cut.dx === dx && cut.dy === dy) return;
    cut.dx = dx;
    cut.dy = dy;
  } else {
    const x = Math.round(drag.startGeom.x + (world.x - drag.worldX));
    const y = Math.round(drag.startGeom.y + (world.y - drag.worldY));
    if (cut.x === x && cut.y === y) return;
    cut.x = x;
    cut.y = y;
  }
  cut.rev += 1;
  drag.changed = true;
  markCutsDirty();
}

function resizeCut(world, square) {
  const cut = cutById(drag.cutId);
  if (!cut || !drag.startGeom) return;
  const box = resizeFromStart(drag.startGeom, drag.handle, world.x, world.y, square);
  if (cut.x === box.x && cut.y === box.y && cut.w === box.w && cut.h === box.h) return;
  cut.x = box.x;
  cut.y = box.y;
  cut.w = box.w;
  cut.h = box.h;
  cut.rev += 1;
  drag.changed = true;
  markCutsDirty();
}

function hoverCursor(world, event) {
  if (state.space || state.tool === 'pan') return 'grab';
  const selected = selectedCut();
  if (selected && handlesVisible(selected)) {
    const handle = handleAt(selected, world, state.cameras.cut.zoom);
    if (handle) return HANDLE_CURSOR[handle] || '';
  }
  const forced = event.ctrlKey || event.metaKey;
  if (state.tool === 'edit' && topCutAt(world)) return 'move';
  if (!forced && (state.tool === 'rect' || state.tool === 'oval') && selected && selected.type === state.tool) {
    const x = Math.floor(world.x);
    const y = Math.floor(world.y);
    if (Cuts.coversPixel(selected, x, y, state.image.width, state.image.height)) return 'move';
  }
  return '';
}

function onCutPointerDown(event) {
  if (!state.image || state.step !== 'cut') return;
  els.cutCanvas.focus();
  const world = worldFromEvent(state.cameras.cut, els.cutCanvas, event);
  state.hover = world;
  if (state.space || event.button === 1 || event.button === 2 || state.tool === 'pan') {
    beginPan('cut', els.cutCanvas, event);
    return;
  }
  if (event.button !== 0) return;
  if (state.tool === 'brush') beginPaint(event, world);
  else if (state.tool === 'rect' || state.tool === 'oval') beginShape(event, world, state.tool);
  else beginEdit(event, world);
}

function onPointerMove(event) {
  if (!drag.kind) {
    if (state.step === 'cut' && state.image && event.target === els.cutCanvas) {
      const world = worldFromEvent(state.cameras.cut, els.cutCanvas, event);
      state.hover = world;
      els.cutCanvas.style.cursor = hoverCursor(world, event);
      updateReadout();
    }
    return;
  }
  if (event.pointerId !== drag.pointerId || !drag.canvas) return;
  const world = worldFromEvent(state.cameras[drag.camera], drag.canvas, event);
  state.hover = world;
  if (drag.kind === 'pan') {
    const camera = state.cameras[drag.camera];
    camera.panX = drag.panX + (event.clientX - drag.clientX);
    camera.panY = drag.panY + (event.clientY - drag.clientY);
    state.viewFitted[drag.camera] = true;
    requestRender();
    return;
  }
  if (drag.kind === 'create') {
    if (Math.hypot(event.clientX - drag.clientX, event.clientY - drag.clientY) >= 3) drag.moved = true;
    if (!drag.moved) return;
    const box = boxFromPoints(drag.anchorX, drag.anchorY, world.x, world.y, event.shiftKey);
    state.preview = box.w >= 1 && box.h >= 1
      ? { type: drag.shape, x: box.x, y: box.y, w: box.w, h: box.h, expand: DEFAULT_CATCH }
      : null;
    state.maskDirty = true;
    requestRender();
    return;
  }
  if (drag.kind === 'paint') {
    paintStroke(cutById(drag.cutId), world.x, world.y);
    return;
  }
  if (drag.kind === 'move') {
    moveCut(world);
    return;
  }
  if (drag.kind === 'resize') resizeCut(world, event.shiftKey);
}

function endCatchDrag() {
  if (!catchArmed) return;
  const cut = selectedCut();
  if (cut && (cut.expand || 0) === catchBefore && state.undo.length === catchUndoDepth) {
    const snap = state.undo.pop();
    if (snap) state.cutRevision = snap.cutRevision;
  }
  catchArmed = false;
  state.listDirty = true;
  updateHistoryButtons();
  renderCutChrome();
  renderPanels();
}

function onPointerUp(event) {
  endCatchDrag();
  if (!drag.kind) return;
  if (event && event.pointerId !== undefined && event.pointerId !== drag.pointerId) return;
  endDrag();
}

function nudgeSelected(event) {
  const cut = selectedCut();
  if (!cut) return;
  const step = event.shiftKey ? 10 : 1;
  let dx = 0;
  let dy = 0;
  if (event.key === 'ArrowLeft') dx = -step;
  else if (event.key === 'ArrowRight') dx = step;
  else if (event.key === 'ArrowUp') dy = -step;
  else if (event.key === 'ArrowDown') dy = step;
  if (!dx && !dy) return;
  if (!event.repeat) pushUndo();
  if (cut.type === 'brush') {
    cut.dx = (cut.dx | 0) + dx;
    cut.dy = (cut.dy | 0) + dy;
  } else {
    cut.x += dx;
    cut.y += dy;
  }
  cut.rev += 1;
  markCutsDirty();
}

function hasFileDrag(event) {
  const types = event.dataTransfer && event.dataTransfer.types;
  if (!types) return false;
  return Array.from(types).indexOf('Files') >= 0;
}

function pathFromDroppedFile(file) {
  let filePath = '';
  try {
    if (window.ncae && typeof window.ncae.getPathForFile === 'function') {
      filePath = window.ncae.getPathForFile(file) || '';
    }
  } catch (_err) {
    filePath = '';
  }
  if (!filePath && file && file.path) filePath = String(file.path);
  return filePath;
}

function describeDrop() {
  if (state.step === 'readd' && state.image) {
    return ['Drop the edited picture', 'Or drop the _CutParts.png file to restore after a restart.'];
  }
  return ['Drop a picture', 'PNG, JPG, JPEG, or WebP.'];
}

async function receiveDrop(paths) {
  if (!paths.length) return;
  if (state.step === 'readd' && state.image) {
    const parts = paths.filter((filePath) => /CutParts/i.test(baseName(filePath)));
    const pictures = paths.filter((filePath) => !/CutParts/i.test(baseName(filePath)));
    if (pictures[0]) await loadEdited(pictures[0]);
    if (parts[0]) await loadParts(parts[0]);
    if (pictures.length > 1 || parts.length > 1) toast('Used one edited picture and one cut-parts file.');
    return;
  }
  if (state.step !== 'choose' && state.image) {
    toast('Drop the picture on Choose, or drop the edited picture on Re-add.', 'warn');
    return;
  }
  if (paths.length > 1) toast('Using the first picture.');
  await loadOriginal(paths[0]);
}

function bindWheel(canvas, step) {
  canvas.addEventListener('wheel', (event) => {
    if (!state.image) return;
    event.preventDefault();
    zoomAt(state.cameras[step], canvas, event);
    state.viewFitted[step] = true;
    requestRender();
  }, { passive: false });
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());
}

function bindPreviewPan(canvas, step) {
  canvas.addEventListener('pointerdown', (event) => {
    if (!state.image || state.step !== step) return;
    if (event.button !== 0 && event.button !== 1 && event.button !== 2) return;
    beginPan(step, canvas, event);
  });
}

async function startOver() {
  if (!state.image && !state.cuts.length) return;
  const ok = await ask(
    'Start over?',
    'The picture, cuts, edited picture, and restore setup in this session will be cleared. Files already saved stay on disk.',
    'Start over'
  );
  if (!ok) return;
  if (drag.kind) endDrag();
  state.image = null;
  clearWork();
  state.step = 'choose';
  renderAll();
}

function wire() {
  els.btnPick.addEventListener('click', async () => {
    const filePath = await window.ncae.pickImage({
      title: 'Choose a picture',
      defaultPath: state.image ? dirName(state.image.path) : undefined
    });
    if (filePath) await loadOriginal(filePath);
  });
  els.btnStartOver.addEventListener('click', () => {
    startOver();
  });
  els.btnBack.addEventListener('click', () => goTo(prevStepId()));
  els.btnNext.addEventListener('click', () => goTo(nextStepId()));
  els.btnCutFit.addEventListener('click', () => {
    if (!state.image) return;
    fitCamera(state.cameras.cut, els.cutCanvas, state.image.width, state.image.height);
    state.viewFitted.cut = true;
    requestRender();
  });
  els.btnSaveFit.addEventListener('click', () => {
    if (!state.image) return;
    fitCamera(state.cameras.savecut, els.saveCanvas, state.image.width, state.image.height);
    state.viewFitted.savecut = true;
    requestRender();
  });
  els.btnReaddFit.addEventListener('click', () => {
    if (!state.image) return;
    fitCamera(state.cameras.readd, els.readdCanvas, state.image.width, state.image.height);
    state.viewFitted.readd = true;
    requestRender();
  });
  els.btnFinalFit.addEventListener('click', () => {
    if (!state.image) return;
    fitCamera(state.cameras.final, els.finalCanvas, state.image.width, state.image.height);
    state.viewFitted.final = true;
    requestRender();
  });
  document.querySelectorAll('[data-tool]').forEach((button) => {
    button.addEventListener('click', () => setTool(button.dataset.tool));
  });
  els.btnUndo.addEventListener('click', () => undo());
  els.btnRedo.addEventListener('click', () => redo());
  els.btnClearCuts.addEventListener('click', () => {
    clearCuts();
  });
  els.btnFinishBrush.addEventListener('click', () => finishOpenBrush());
  els.btnDeleteCut.addEventListener('click', () => {
    if (state.selectedId) deleteCut(state.selectedId);
  });
  els.btnBrushAdd.addEventListener('click', () => openBrushEdit('add'));
  els.btnBrushErase.addEventListener('click', () => openBrushEdit('erase'));
  els.btnBrushDown.addEventListener('click', () => setBrushSize(state.brushSize - 1));
  els.btnBrushUp.addEventListener('click', () => setBrushSize(state.brushSize + 1));
  els.brushInput.addEventListener('change', () => setBrushSize(els.brushInput.value));
  els.brushInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      setBrushSize(els.brushInput.value);
      event.preventDefault();
    }
  });
  els.opacityRange.addEventListener('input', () => {
    state.previewOpacity = clamp(Number(els.opacityRange.value) / 100, 0.1, 0.8);
    requestRender();
  });
  [els.fieldX, els.fieldY, els.fieldW, els.fieldH].forEach((input) => {
    input.addEventListener('change', () => commitBoxFields());
  });
  [els.fieldDx, els.fieldDy].forEach((input) => {
    input.addEventListener('change', () => commitBrushOffset());
  });
  els.fieldCatch.addEventListener('change', () => setCatch(els.fieldCatch.value, true));
  els.btnCatchDown.addEventListener('click', () => {
    const cut = selectedCut();
    if (cut) setCatch((cut.expand || 0) - 1, true);
  });
  els.btnCatchUp.addEventListener('click', () => {
    const cut = selectedCut();
    if (cut) setCatch((cut.expand || 0) + 1, true);
  });
  els.catchRange.addEventListener('pointerdown', () => {
    const cut = selectedCut();
    if (!cut || catchArmed) return;
    pushUndo();
    catchArmed = true;
    catchBefore = cut.expand || 0;
    catchUndoDepth = state.undo.length;
  });
  els.catchRange.addEventListener('input', () => setCatch(els.catchRange.value, false));
  els.catchRange.addEventListener('pointerup', endCatchDrag);
  els.catchRange.addEventListener('pointercancel', endCatchDrag);
  els.btnSaveCut.addEventListener('click', () => {
    saveCutImage();
  });
  els.btnSaveFinal.addEventListener('click', () => {
    saveFinalImage();
  });
  els.btnPickEdited.addEventListener('click', async () => {
    if (!state.image) return;
    const filePath = await window.ncae.pickImage({
      title: 'Choose the edited picture',
      defaultPath: state.cutPath ? dirName(state.cutPath) : dirName(state.image.path)
    });
    if (filePath) await loadEdited(filePath);
  });
  els.btnPickParts.addEventListener('click', async () => {
    if (!state.image) return;
    const filePath = await window.ncae.pickImage({
      title: 'Choose the cut-parts picture',
      defaultPath: state.partsPath ? dirName(state.partsPath) : dirName(state.image.path)
    });
    if (filePath) await loadParts(filePath);
  });
  els.btnUseDrawn.addEventListener('click', () => {
    state.partsOverride = null;
    state.finalBufferDirty = true;
    renderAll();
  });
  els.showRestored.addEventListener('change', () => requestRender());

  els.cutCanvas.addEventListener('pointerdown', onCutPointerDown);
  bindWheel(els.cutCanvas, 'cut');
  bindWheel(els.saveCanvas, 'savecut');
  bindWheel(els.readdCanvas, 'readd');
  bindWheel(els.finalCanvas, 'final');
  bindPreviewPan(els.saveCanvas, 'savecut');
  bindPreviewPan(els.readdCanvas, 'readd');
  bindPreviewPan(els.finalCanvas, 'final');

  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      if (drag.kind) {
        event.preventDefault();
        cancelDrag();
      }
      return;
    }
    if (drag.kind) return;
    if (typingTarget(event)) return;
    const key = event.key.toLowerCase();
    if ((event.ctrlKey || event.metaKey) && key === 'z') {
      event.preventDefault();
      if (event.shiftKey) redo();
      else undo();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && key === 'y') {
      event.preventDefault();
      redo();
      return;
    }
    if (event.key === ' ') {
      if (event.target && event.target.tagName === 'BUTTON') return;
      if (event.repeat) return;
      state.space = true;
      syncCanvasToolClass();
      event.preventDefault();
      return;
    }
    if (state.step !== 'cut' || !state.image) return;
    if (event.key === 'Enter') {
      if (event.target && event.target.tagName === 'BUTTON') return;
      event.preventDefault();
      finishOpenBrush();
      return;
    }
    if (event.key === 'Delete' || event.key === 'Backspace') {
      if (!selectedCut()) return;
      event.preventDefault();
      deleteCut(state.selectedId);
      return;
    }
    if (event.key === '[' || event.key === ']') {
      event.preventDefault();
      const delta = (event.key === ']' ? 1 : -1) * (event.shiftKey ? 10 : 1);
      setBrushSize(state.brushSize + delta);
      return;
    }
    if (event.key.indexOf('Arrow') === 0) {
      event.preventDefault();
      nudgeSelected(event);
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (key === 'e') setTool('edit');
    else if (key === 'r') setTool('rect');
    else if (key === 'o') setTool('oval');
    else if (key === 'b') setTool('brush');
    else if (key === 'p') setTool('pan');
  });
  window.addEventListener('keyup', (event) => {
    if (event.key === ' ') {
      state.space = false;
      syncCanvasToolClass();
    }
  });
  window.addEventListener('blur', () => {
    state.space = false;
    syncCanvasToolClass();
    if (drag.kind) endDrag();
  });
  window.addEventListener('resize', () => requestRender());
  if (typeof ResizeObserver === 'function') {
    const observer = new ResizeObserver(() => requestRender());
    const workspace = document.querySelector('.workspace');
    if (workspace) observer.observe(workspace);
  }
  window.addEventListener('dragenter', (event) => {
    if (!hasFileDrag(event)) return;
    event.preventDefault();
    dropState.depth += 1;
    const text = describeDrop();
    els.dropOverlayTitle.textContent = text[0];
    els.dropOverlayText.textContent = text[1];
    els.dropOverlay.classList.remove('hidden');
  });
  window.addEventListener('dragover', (event) => {
    if (!hasFileDrag(event)) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
  });
  window.addEventListener('dragleave', (event) => {
    if (!hasFileDrag(event)) return;
    dropState.depth = Math.max(0, dropState.depth - 1);
    if (dropState.depth <= 0) els.dropOverlay.classList.add('hidden');
  });
  window.addEventListener('drop', async (event) => {
    if (!hasFileDrag(event)) return;
    event.preventDefault();
    dropState.depth = 0;
    els.dropOverlay.classList.add('hidden');
    const files = event.dataTransfer && event.dataTransfer.files ? Array.from(event.dataTransfer.files) : [];
    if (!files.length) return;
    const paths = [];
    let skipped = false;
    let missingPath = false;
    files.forEach((file) => {
      const filePath = pathFromDroppedFile(file);
      const name = filePath ? baseName(filePath) : file.name;
      if (!isPictureName(name)) {
        skipped = true;
        return;
      }
      if (!filePath) {
        missingPath = true;
        return;
      }
      paths.push(filePath);
    });
    if (skipped) toast('Only PNG, JPG, JPEG, and WebP pictures are accepted.', 'warn');
    if (missingPath) toast('Drop a picture from a folder.', 'warn');
    if (paths.length) await receiveDrop(paths);
  });
}

if (!Cuts) {
  els.statusText.textContent = 'The cut tools did not load.';
} else if (!window.ncae) {
  els.statusText.textContent = 'Open this program with Nsfw Cutter for AI Editing - v1.0.bat.';
} else {
  wire();
  renderAll();
}
