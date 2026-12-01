'use strict';

window.dlimErrors = [];
window.addEventListener('error', (event) => {
  window.dlimErrors.push(String(event.message || 'error'));
});

const APP = window.dlim;
const M = window.DlModel;
const STEPS = [
  { id: 'select', label: 'Select' },
  { id: 'build', label: 'Build' }
];

const state = {
  step: 'select',
  nextId: 1,
  base: null,
  parts: [],
  categories: [],
  layerOrder: [],
  selectedId: '',
  dragEdit: 'part',
  camera: { zoom: 1, panX: 0, panY: 0 },
  didFit: false,
  spaceDown: false
};

const history = { undo: [], redo: [] };
const group = { before: '', timer: 0 };
const pointer = {
  id: null,
  mode: '',
  before: '',
  edit: 'item',
  categoryId: '',
  startWorld: null,
  startX: 0,
  startY: 0,
  startCatX: 0,
  startCatY: 0,
  startScale: 100,
  startDist: 1,
  startAngle: 0,
  startRotation: 0,
  startClientX: 0,
  startClientY: 0,
  startPanX: 0,
  startPanY: 0
};
let busy = false;
let partDragId = '';
let layerDragId = '';
let fileDragDepth = 0;

const els = {
  stepper: document.getElementById('stepper'),
  dropOverlay: document.getElementById('dropOverlay'),
  dropOverlayTitle: document.getElementById('dropOverlayTitle'),
  dropOverlayText: document.getElementById('dropOverlayText'),
  btnStartOver: document.getElementById('btnStartOver'),
  stepSelect: document.getElementById('stepSelect'),
  stepBuild: document.getElementById('stepBuild'),
  baseDrop: document.getElementById('baseDrop'),
  baseCard: document.getElementById('baseCard'),
  partsDrop: document.getElementById('partsDrop'),
  btnPickParts: document.getElementById('btnPickParts'),
  partCount: document.getElementById('partCount'),
  btnAddCategory: document.getElementById('btnAddCategory'),
  categoryList: document.getElementById('categoryList'),
  btnFit: document.getElementById('btnFit'),
  btnUndo: document.getElementById('btnUndo'),
  btnRedo: document.getElementById('btnRedo'),
  zoomInput: document.getElementById('zoomInput'),
  btnZoomOut: document.getElementById('btnZoomOut'),
  btnZoomIn: document.getElementById('btnZoomIn'),
  frameReadout: document.getElementById('frameReadout'),
  buildCanvas: document.getElementById('buildCanvas'),
  categoryPanel: document.getElementById('categoryPanel'),
  layerList: document.getElementById('layerList'),
  hiddenNote: document.getElementById('hiddenNote'),
  selName: document.getElementById('selName'),
  transformFields: document.getElementById('transformFields'),
  offsetX: document.getElementById('offsetX'),
  offsetY: document.getElementById('offsetY'),
  scaleRange: document.getElementById('scaleRange'),
  scaleNum: document.getElementById('scaleNum'),
  rotRange: document.getElementById('rotRange'),
  rotNum: document.getElementById('rotNum'),
  opacityRange: document.getElementById('opacityRange'),
  opacityNum: document.getElementById('opacityNum'),
  opacityApply: document.getElementById('opacityApply'),
  dragModeRow: document.getElementById('dragModeRow'),
  btnDragPart: document.getElementById('btnDragPart'),
  btnDragCategory: document.getElementById('btnDragCategory'),
  editHint: document.getElementById('editHint'),
  btnResetOne: document.getElementById('btnResetOne'),
  btnResetAll: document.getElementById('btnResetAll'),
  btnHelp: document.getElementById('btnHelp'),
  helpPop: document.getElementById('helpPop'),
  btnHelpClose: document.getElementById('btnHelpClose'),
  statusText: document.getElementById('statusText'),
  btnSaveSetup: document.getElementById('btnSaveSetup'),
  btnLoad: document.getElementById('btnLoad'),
  btnCreate: document.getElementById('btnCreate'),
  btnBack: document.getElementById('btnBack'),
  btnNext: document.getElementById('btnNext'),
  toasts: document.getElementById('toasts'),
  loading: document.getElementById('loading')
};

function esc(text) {
  return String(text == null ? '' : text).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[ch]));
}

function setLoading(on) {
  busy = !!on;
  els.loading.classList.toggle('hidden', !on);
}

function toast(message, type) {
  const node = document.createElement('div');
  node.className = 'toast ' + (type || 'ok');
  node.textContent = message;
  els.toasts.appendChild(node);
  setTimeout(() => node.remove(), 5200);
}

function typingTarget(event) {
  const tag = event.target && event.target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

function confirmBox(options) {
  if (!APP) return Promise.resolve(0);
  return APP.confirm(options);
}

function toUint8(bytes) {
  if (bytes instanceof Uint8Array) return bytes;
  if (bytes && bytes.buffer instanceof ArrayBuffer) {
    return new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }
  if (bytes && Array.isArray(bytes.data)) return Uint8Array.from(bytes.data);
  return new Uint8Array(bytes || []);
}

function bytesToUrl(bytes, mime) {
  const copy = toUint8(bytes);
  const buffer = copy.buffer.slice(copy.byteOffset, copy.byteOffset + copy.byteLength);
  return URL.createObjectURL(new Blob([buffer], { type: mime || 'image/png' }));
}

function loadHtmlImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode the picture.'));
    img.src = url;
  });
}

function dirName(filePath) {
  const norm = String(filePath || '').replace(/\//g, '\\');
  const index = norm.lastIndexOf('\\');
  return index >= 0 ? norm.slice(0, index) : '';
}

function joinPath(folder, name) {
  if (!folder) return name;
  return folder.replace(/[\\/]+$/, '') + '\\' + name;
}

function imageExt(name) {
  return /\.webp$/i.test(String(name || '')) ? '.webp' : '.png';
}

function isPictureFile(name, mime) {
  const text = String(name || '');
  const type = String(mime || '');
  return /\.(png|webp)$/i.test(text) || type === 'image/png' || type === 'image/webp';
}

function hasFileDrag(event) {
  const types = event.dataTransfer && event.dataTransfer.types;
  if (!types) return false;
  return Array.from(types).indexOf('Files') >= 0;
}

function pathFromDroppedFile(file) {
  let filePath = '';
  try {
    if (APP && typeof APP.getPathForFile === 'function') filePath = APP.getPathForFile(file) || '';
  } catch (_error) {
    filePath = '';
  }
  if (!filePath && file && file.path) filePath = String(file.path);
  return filePath;
}

function readNumber(value) {
  const text = String(value).trim();
  if (!text || text === '-' || text === '+' || text === '.' || text === '-.') return null;
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
}

function setIfIdle(input, value) {
  if (!input || document.activeElement === input) return;
  const text = String(value);
  if (input.value !== text) input.value = text;
}

function partById(id) {
  return state.parts.find((part) => part.id === id) || null;
}

function categoryById(id) {
  return state.categories.find((cat) => cat.id === id) || null;
}

function defaultCategory() {
  return state.categories.find((cat) => cat.isDefault) || state.categories[0];
}

function selectedItem() {
  if (state.selectedId === 'base') return state.base;
  return partById(state.selectedId);
}

function placementOf(item) {
  const cat = item && item.kind === 'part' ? categoryById(item.categoryId) : null;
  return M.placementOf(item, cat);
}

function isVisible(item) {
  if (!item) return false;
  if (item.kind === 'base') return !!state.base;
  return !!item.shown;
}

function visibleItems() {
  const items = [];
  state.layerOrder.forEach((id) => {
    if (id === 'base') {
      if (state.base) items.push(state.base);
      return;
    }
    const part = partById(id);
    if (part && part.shown) items.push(part);
  });
  return items;
}

function topHit(world) {
  const items = visibleItems();
  for (let i = items.length - 1; i >= 0; i -= 1) {
    if (M.hitTest(world, placementOf(items[i]))) return items[i];
  }
  return null;
}

function categoryDragActive(item) {
  if (!item || item.kind !== 'part' || state.dragEdit !== 'category') return false;
  const cat = categoryById(item.categoryId);
  return !!(cat && cat.useOffset);
}

function ensureLayer() {
  const ids = ['base'].concat(state.parts.map((part) => part.id));
  state.layerOrder = M.normalizeLayer(state.layerOrder, ids);
  if (state.selectedId === 'base' && !state.base) state.selectedId = '';
  if (state.selectedId && state.selectedId !== 'base' && !partById(state.selectedId)) {
    state.selectedId = state.base ? 'base' : '';
  }
}

function noteId(id) {
  const match = /^(?:p|c)(\d+)$/.exec(String(id || ''));
  if (match) state.nextId = Math.max(state.nextId, Number(match[1]) + 1);
}

function nextPartId() {
  const id = 'p' + state.nextId;
  state.nextId += 1;
  return id;
}

function nextCategoryId() {
  const id = 'c' + state.nextId;
  state.nextId += 1;
  return id;
}

function nextCategoryName() {
  const names = new Set(state.categories.map((cat) => cat.name));
  if (!names.has('Category')) return 'Category';
  let index = 2;
  while (names.has('Category ' + index)) index += 1;
  return 'Category ' + index;
}

function revokePicture(pic) {
  if (pic && pic.url) URL.revokeObjectURL(pic.url);
}

function capture() {
  return JSON.stringify({
    selectedId: state.selectedId,
    dragEdit: state.dragEdit,
    base: state.base ? {
      x: state.base.x,
      y: state.base.y,
      scale: state.base.scale,
      rotation: state.base.rotation,
      opacity: state.base.opacity,
      applyOpacity: !!state.base.applyOpacity
    } : null,
    parts: state.parts.map((part) => ({
      id: part.id,
      x: part.x,
      y: part.y,
      scale: part.scale,
      rotation: part.rotation,
      opacity: part.opacity,
      applyOpacity: !!part.applyOpacity,
      shown: !!part.shown,
      categoryId: part.categoryId
    })),
    categories: state.categories.map((cat) => ({
      id: cat.id,
      exclusive: !!cat.exclusive,
      useOffset: !!cat.useOffset,
      x: cat.x,
      y: cat.y,
      scale: cat.scale,
      rotation: cat.rotation
    })),
    layerOrder: state.layerOrder.slice()
  });
}

function commitRaw(before) {
  if (!before) return;
  const now = capture();
  if (now === before) return;
  history.undo.push(before);
  if (history.undo.length > 50) history.undo.shift();
  history.redo = [];
  syncNav();
}

function grouped(mutator) {
  if (!group.before) group.before = capture();
  mutator();
  renderLive();
  clearTimeout(group.timer);
  group.timer = setTimeout(() => {
    const before = group.before;
    group.before = '';
    commitRaw(before);
  }, 400);
}

function flushGroup() {
  clearTimeout(group.timer);
  const before = group.before;
  group.before = '';
  if (before) commitRaw(before);
}

function clearHistory() {
  history.undo = [];
  history.redo = [];
  group.before = '';
  clearTimeout(group.timer);
  syncNav();
}

function restore(text) {
  const data = JSON.parse(text);
  state.selectedId = data.selectedId || '';
  state.dragEdit = data.dragEdit === 'category' ? 'category' : 'part';
  if (state.base && data.base) {
    state.base.x = data.base.x;
    state.base.y = data.base.y;
    state.base.scale = data.base.scale;
    state.base.rotation = data.base.rotation;
    state.base.opacity = M.clampOpacity(data.base.opacity);
    state.base.applyOpacity = !!data.base.applyOpacity;
  }
  const savedParts = new Map((data.parts || []).map((part) => [part.id, part]));
  state.parts.forEach((part) => {
    const saved = savedParts.get(part.id);
    if (!saved) return;
    part.x = saved.x;
    part.y = saved.y;
    part.scale = saved.scale;
    part.rotation = saved.rotation;
    part.opacity = M.clampOpacity(saved.opacity);
    part.applyOpacity = !!saved.applyOpacity;
    part.shown = !!saved.shown;
    if (categoryById(saved.categoryId)) part.categoryId = saved.categoryId;
  });
  (data.categories || []).forEach((saved) => {
    const cat = categoryById(saved.id);
    if (!cat) return;
    cat.exclusive = !!saved.exclusive;
    cat.useOffset = !!saved.useOffset;
    cat.x = saved.x;
    cat.y = saved.y;
    cat.scale = saved.scale;
    cat.rotation = M.wrapDeg(saved.rotation);
  });
  M.reconcileInPlace(state.parts, state.categories);
  state.layerOrder = M.normalizeLayer(data.layerOrder, ['base'].concat(state.parts.map((part) => part.id)));
  if (state.selectedId !== 'base' && !partById(state.selectedId)) state.selectedId = state.base ? 'base' : '';
  renderAll();
}

function undo() {
  flushGroup();
  if (!history.undo.length) return;
  history.redo.push(capture());
  restore(history.undo.pop());
}

function redo() {
  flushGroup();
  if (!history.redo.length) return;
  history.undo.push(capture());
  restore(history.redo.pop());
}

async function readPicture(filePath) {
  const data = await APP.readImage(filePath);
  const url = bytesToUrl(data.bytes, data.mime);
  try {
    const image = await loadHtmlImage(url);
    const width = image.naturalWidth || data.width;
    const height = image.naturalHeight || data.height;
    if (!width || !height) throw new Error('That picture has no pixels.');
    return {
      path: data.path,
      name: data.name,
      mime: data.mime,
      width: width,
      height: height,
      url: url,
      image: image
    };
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}

async function setBaseFromPath(filePath) {
  if (busy) return;
  setLoading(true);
  try {
    const pic = await readPicture(filePath);
    const previous = state.base;
    state.base = Object.assign(pic, {
      kind: 'base',
      id: 'base',
      x: 0,
      y: 0,
      scale: 100,
      rotation: 0,
      opacity: 100,
      applyOpacity: false
    });
    state.selectedId = 'base';
    state.didFit = false;
    ensureLayer();
    clearHistory();
    if (previous) revokePicture(previous);
    renderAll();
    if (state.step === 'build') {
      fitView();
      state.didFit = true;
    }
    toast('Base set to ' + pic.name + '.');
  } catch (error) {
    toast(error.message || 'Could not read that picture.', 'danger');
  } finally {
    setLoading(false);
  }
}

async function addPartsFromPaths(paths, categoryId) {
  if (busy || !paths.length) return;
  setLoading(true);
  let added = 0;
  const failed = [];
  const cat = categoryById(categoryId) || state.categories.find((item) => item.isDefault) || state.categories[0];
  try {
    for (const filePath of paths) {
      try {
        const pic = await readPicture(filePath);
        const id = nextPartId();
        const others = state.parts.filter((part) => part.categoryId === cat.id);
        state.parts.push(Object.assign(pic, {
          kind: 'part',
          id: id,
          categoryId: cat.id,
          x: 0,
          y: 0,
          scale: 100,
          rotation: 0,
          opacity: 100,
          applyOpacity: false,
          shown: M.shownAfterAssign(true, cat, others)
        }));
        if (cat.exclusive && state.parts[state.parts.length - 1].shown) {
          state.parts.forEach((part) => {
            if (part.categoryId === cat.id && part.id !== id) part.shown = false;
          });
        }
        added += 1;
      } catch (error) {
        const name = String(filePath).split(/[/\\]/).pop() || filePath;
        failed.push(name + ': ' + (error.message || 'could not be read'));
      }
    }
    if (added) {
      ensureLayer();
      clearHistory();
    }
    renderAll();
    if (added) {
      const where = cat && !cat.isDefault ? ' to ' + cat.name : '';
      toast('Added ' + added + (added === 1 ? ' part' : ' parts') + where + '.');
    }
    if (failed.length) toast(failed.slice(0, 3).join(' '), 'warn');
  } finally {
    setLoading(false);
  }
}

async function pickBase() {
  if (!APP || busy) return;
  const paths = await APP.pickImages({ multi: false, title: 'Select the Base picture' });
  if (!paths || !paths.length) return;
  await setBaseFromPath(paths[0]);
}

async function pickParts() {
  if (!APP || busy) return;
  const paths = await APP.pickImages({ multi: true, title: 'Select Part pictures' });
  if (!paths || !paths.length) return;
  await addPartsFromPaths(paths);
}

async function removeBase() {
  if (!state.base) return;
  const answer = await confirmBox({
    message: 'Remove the Base picture?',
    detail: 'Parts stay loaded. The saved frame comes back when you choose a Base again.',
    buttons: ['Cancel', 'Remove'],
    defaultId: 0,
    cancelId: 0
  });
  if (answer !== 1) return;
  revokePicture(state.base);
  state.base = null;
  if (state.selectedId === 'base') state.selectedId = '';
  state.didFit = false;
  clearHistory();
  renderAll();
}

function removePart(partId) {
  const part = partById(partId);
  if (!part) return;
  const cat = categoryById(part.categoryId);
  const wasShown = part.shown;
  state.parts = state.parts.filter((item) => item.id !== part.id);
  state.layerOrder = state.layerOrder.filter((id) => id !== part.id);
  if (cat && cat.exclusive && wasShown) {
    const sibling = state.parts.find((item) => item.categoryId === cat.id);
    if (sibling) sibling.shown = true;
  }
  if (state.selectedId === part.id) state.selectedId = state.base ? 'base' : '';
  revokePicture(part);
  clearHistory();
  renderAll();
}

function movePart(partId, categoryId, beforeId) {
  const part = partById(partId);
  const dest = categoryById(categoryId);
  if (!part || !dest) return;
  if (beforeId) {
    const beforePart = partById(beforeId);
    if (!beforePart || beforePart.id === part.id || beforePart.categoryId !== dest.id) beforeId = '';
  }
  const source = categoryById(part.categoryId);
  const wasShown = part.shown;
  const signature = state.parts.map((item) => item.id + ':' + item.categoryId + ':' + (item.shown ? '1' : '0')).join('|');
  const rest = state.parts.filter((item) => item.id !== part.id);
  let index;
  if (beforeId) index = rest.findIndex((item) => item.id === beforeId);
  else {
    let last = -1;
    rest.forEach((item, itemIndex) => {
      if (item.categoryId === dest.id) last = itemIndex;
    });
    index = last + 1;
  }
  if (index < 0) index = rest.length;
  const others = rest.filter((item) => item.categoryId === dest.id);
  part.categoryId = dest.id;
  part.shown = M.shownAfterAssign(wasShown, dest, others);
  if (dest.exclusive && part.shown) {
    rest.forEach((item) => {
      if (item.categoryId === dest.id) item.shown = false;
    });
  }
  rest.splice(index, 0, part);
  state.parts = rest;
  if (source && source.exclusive && source.id !== dest.id && wasShown) {
    const still = state.parts.some((item) => item.categoryId === source.id && item.shown);
    if (!still) {
      const sibling = state.parts.find((item) => item.categoryId === source.id);
      if (sibling) sibling.shown = true;
    }
  }
  const after = state.parts.map((item) => item.id + ':' + item.categoryId + ':' + (item.shown ? '1' : '0')).join('|');
  if (signature !== after) clearHistory();
  renderAll();
}

function addCategory() {
  const cat = {
    id: nextCategoryId(),
    name: nextCategoryName(),
    isDefault: false,
    exclusive: false,
    useOffset: false,
    x: 0,
    y: 0,
    scale: 100,
    rotation: 0
  };
  state.categories.push(cat);
  clearHistory();
  renderAll();
  const input = els.categoryList.querySelector('[data-action="rename"][data-category-id="' + cat.id + '"]');
  if (input) {
    input.focus();
    input.select();
  }
}

async function deleteCategory(cat) {
  if (!cat || cat.isDefault) return;
  const members = state.parts.filter((part) => part.categoryId === cat.id);
  const dest = defaultCategory();
  if (members.length) {
    const answer = await confirmBox({
      message: 'Delete "' + cat.name + '"?',
      detail: members.length + (members.length === 1 ? ' part moves' : ' parts move') + ' to ' + dest.name + '.',
      buttons: ['Cancel', 'Delete'],
      defaultId: 0,
      cancelId: 0
    });
    if (answer !== 1) return;
  }
  members.forEach((part) => {
    const others = state.parts.filter((item) => item.categoryId === dest.id && item.id !== part.id);
    part.categoryId = dest.id;
    part.shown = M.shownAfterAssign(part.shown, dest, others);
    if (dest.exclusive && part.shown) {
      state.parts.forEach((item) => {
        if (item.categoryId === dest.id && item.id !== part.id) item.shown = false;
      });
    }
  });
  state.categories = state.categories.filter((item) => item.id !== cat.id);
  clearHistory();
  renderAll();
}

function setCategoryExclusive(cat, exclusive) {
  cat.exclusive = !!exclusive;
  if (cat.exclusive) M.reconcileInPlace(state.parts, [cat]);
  clearHistory();
  renderAll();
}

function setExclusiveShown(categoryId, partId) {
  const members = state.parts.filter((part) => part.categoryId === categoryId);
  const previous = members.find((part) => part.shown);
  const before = capture();
  members.forEach((part) => {
    part.shown = !!(partId && part.id === partId);
  });
  if (partId) state.layerOrder = M.takeLayerSlot(state.layerOrder, previous ? previous.id : '', partId);
  commitRaw(before);
  if (partId) state.selectedId = partId;
  renderAll();
}

function setPartShown(partId, shown) {
  const part = partById(partId);
  if (!part) return;
  const before = capture();
  part.shown = !!shown;
  commitRaw(before);
  renderAll();
}

function setUseOffset(cat, on) {
  const before = capture();
  cat.useOffset = !!on;
  commitRaw(before);
  renderAll();
}

function resetCategory(cat) {
  const before = capture();
  cat.x = 0;
  cat.y = 0;
  cat.scale = 100;
  cat.rotation = 0;
  commitRaw(before);
  renderAll();
}

function applyCatField(input, final) {
  const cat = categoryById(input.dataset.catId);
  if (!cat) return;
  const n = readNumber(input.value);
  if (n == null) {
    if (final) refreshCategoryFields();
    return;
  }
  const field = input.dataset.catField;
  if (field === 'scale') {
    if (!final && (n < M.SCALE_MIN || n > M.SCALE_MAX)) return;
    cat.scale = M.clampScale(n);
  } else if (field === 'rotation') {
    cat.rotation = M.wrapDeg(n);
  } else if (field === 'x' || field === 'y') {
    cat[field] = Math.round(n);
  }
}

function resetPicture() {
  const item = selectedItem();
  if (!item) return;
  const before = capture();
  item.x = 0;
  item.y = 0;
  item.scale = 100;
  item.rotation = 0;
  item.opacity = 100;
  item.applyOpacity = false;
  commitRaw(before);
  renderAll();
}

async function resetAll() {
  const answer = await confirmBox({
    message: 'Reset every picture and every category offset?',
    detail: 'Positions return to 0, 0. Sizes return to 100%. Rotations return to 0. Opacity returns to 100%, and Apply Opacity to finished work turns off. Shown parts, categories, and layer order stay.',
    buttons: ['Cancel', 'Reset all'],
    defaultId: 0,
    cancelId: 0
  });
  if (answer !== 1) return;
  const before = capture();
  if (state.base) {
    state.base.x = 0;
    state.base.y = 0;
    state.base.scale = 100;
    state.base.rotation = 0;
    state.base.opacity = 100;
    state.base.applyOpacity = false;
  }
  state.parts.forEach((part) => {
    part.x = 0;
    part.y = 0;
    part.scale = 100;
    part.rotation = 0;
    part.opacity = 100;
    part.applyOpacity = false;
  });
  state.categories.forEach((cat) => {
    cat.x = 0;
    cat.y = 0;
    cat.scale = 100;
    cat.rotation = 0;
  });
  commitRaw(before);
  renderAll();
}

function nudgeSelected(dx, dy, shift) {
  const item = selectedItem();
  if (!item || state.step !== 'build') return;
  const step = shift ? 10 : 1;
  grouped(() => {
    if (categoryDragActive(item)) {
      const cat = categoryById(item.categoryId);
      cat.x += dx * step;
      cat.y += dy * step;
    } else {
      item.x += dx * step;
      item.y += dy * step;
    }
  });
}

function bumpScale(delta) {
  const item = selectedItem();
  if (!item || state.step !== 'build') return;
  grouped(() => {
    if (categoryDragActive(item)) {
      const cat = categoryById(item.categoryId);
      cat.scale = M.clampScale(cat.scale + delta);
    } else {
      item.scale = M.clampScale(item.scale + delta);
    }
  });
}

function bumpRotation(delta) {
  const item = selectedItem();
  if (!item || state.step !== 'build') return;
  grouped(() => {
    if (categoryDragActive(item)) {
      const cat = categoryById(item.categoryId);
      cat.rotation = M.wrapDeg(cat.rotation + delta);
    } else {
      item.rotation = M.wrapDeg(item.rotation + delta);
    }
  });
}

function bumpOpacity(delta) {
  const item = selectedItem();
  if (!item || state.step !== 'build') return;
  grouped(() => {
    item.opacity = M.clampOpacity(M.clampOpacity(item.opacity) + delta);
  });
}

function setHelpOpen(open) {
  els.helpPop.classList.toggle('hidden', !open);
  els.helpPop.setAttribute('aria-hidden', open ? 'false' : 'true');
  if (open) els.btnHelpClose.focus();
}

function renderBaseCard() {
  if (!state.base) {
    els.baseCard.innerHTML = ''
      + '<div class="drop-zone-inner">'
      + '<strong>Base picture</strong>'
      + '<span>The saved picture uses this file\'s width and height.</span>'
      + '<button id="btnPickBase" class="accent" type="button">Choose Base</button>'
      + '</div>';
    return;
  }
  const base = state.base;
  els.baseCard.innerHTML = ''
    + '<div class="base-filled">'
    + '<img src="' + esc(base.url) + '" alt="">'
    + '<div class="base-meta"><strong title="' + esc(base.path) + '">' + esc(base.name) + '</strong>'
    + '<span class="muted tiny">' + base.width + ' x ' + base.height + '</span></div>'
    + '<div class="toolbar-row">'
    + '<button id="btnPickBase" type="button">Replace Base</button>'
    + '<button id="btnRemoveBase" type="button">Remove Base</button>'
    + '</div></div>';
}

function renderSelect() {
  const host = els.categoryList.parentElement;
  const scroll = host ? host.scrollTop : 0;
  renderBaseCard();
  els.partCount.textContent = state.parts.length + (state.parts.length === 1 ? ' part' : ' parts');
  els.categoryList.innerHTML = state.categories.map((cat) => {
    const members = state.parts.filter((part) => part.categoryId === cat.id);
    const rows = members.map((part) => (
      '<div class="part-row" draggable="true" data-part-id="' + esc(part.id) + '" data-drag-part="' + esc(part.id) + '" title="Drag into a category">'
      + '<span class="drag-grip">⋮⋮</span>'
      + '<img draggable="false" src="' + esc(part.url) + '" alt="">'
      + '<div class="part-meta"><strong title="' + esc(part.path) + '">' + esc(part.name) + '</strong>'
      + '<span class="muted tiny">' + part.width + ' x ' + part.height + '</span>'
      + '<label class="tiny part-move">Category <select data-action="move-select" data-part-id="' + esc(part.id) + '">'
      + state.categories.map((option) => (
        '<option value="' + esc(option.id) + '"' + (option.id === cat.id ? ' selected' : '') + '>' + esc(option.name) + '</option>'
      )).join('')
      + '</select></label></div>'
      + '<button type="button" data-action="remove-part" data-part-id="' + esc(part.id) + '">Remove</button>'
      + '</div>'
    )).join('');
    return '<section class="cat-card" data-category-id="' + esc(cat.id) + '">'
      + '<div class="cat-head">'
      + '<input data-action="rename" data-category-id="' + esc(cat.id) + '" type="text" maxlength="60" value="' + esc(cat.name) + '" aria-label="Category name">'
      + '<label class="switch"><input type="checkbox" data-action="exclusive" data-category-id="' + esc(cat.id) + '"' + (cat.exclusive ? ' checked' : '') + '>'
      + '<span class="switch-ui"></span><span>Exclusive</span></label>'
      + (cat.isDefault ? '' : '<button type="button" data-action="delete-category" data-category-id="' + esc(cat.id) + '">Delete</button>')
      + '</div>'
      + '<p class="muted tiny">' + (cat.exclusive
        ? 'Only one of these parts is shown at a time.'
        : 'Any number of these parts can be shown together.') + '</p>'
      + (rows || '<p class="muted tiny">No parts yet. Drop pictures here.</p>')
      + '</section>';
  }).join('');
  if (host) host.scrollTop = scroll;
}

function choiceRows(cat, members) {
  if (cat.exclusive) {
    const current = members.find((part) => part.shown);
    const none = '<label class="choice"><input type="radio" name="show-' + esc(cat.id) + '" data-action="exclusive-show" data-category-id="'
      + esc(cat.id) + '" value=""' + (current ? '' : ' checked') + '><span class="choice-gap"></span><span>None</span></label>';
    const radios = members.map((part) => (
      '<label class="choice"><input type="radio" name="show-' + esc(cat.id) + '" data-action="exclusive-show" data-category-id="'
      + esc(cat.id) + '" value="' + esc(part.id) + '"' + (part.shown ? ' checked' : '') + '>'
      + '<img src="' + esc(part.url) + '" alt=""><span title="' + esc(part.path) + '">' + esc(part.name) + '</span></label>'
    )).join('');
    return none + radios;
  }
  return members.map((part) => (
    '<label class="choice"><input type="checkbox" data-action="part-show" data-part-id="' + esc(part.id) + '"'
    + (part.shown ? ' checked' : '') + '><img src="' + esc(part.url) + '" alt=""><span title="'
    + esc(part.path) + '">' + esc(part.name) + '</span></label>'
  )).join('');
}

function offsetFields(cat) {
  if (!cat.useOffset) return '';
  return '<label class="stack-field">X<input data-cat-field="x" data-cat-id="' + esc(cat.id) + '" type="number" step="1" value="' + cat.x + '"></label>'
    + '<label class="stack-field">Y<input data-cat-field="y" data-cat-id="' + esc(cat.id) + '" type="number" step="1" value="' + cat.y + '"></label>'
    + '<label class="stack-field">Size %<input data-cat-field="scale" data-cat-id="' + esc(cat.id) + '" type="number" min="10" max="800" step="1" value="' + cat.scale + '"></label>'
    + '<label class="stack-field">Rotation<input data-cat-field="rotation" data-cat-id="' + esc(cat.id) + '" type="number" step="1" value="' + M.wrapDeg(cat.rotation) + '"></label>'
    + '<button type="button" data-action="reset-category" data-category-id="' + esc(cat.id) + '">Reset category</button>'
    + '<p class="muted tiny">Added to every part in this category. Size multiplies each part, and rotation is added, around that part\'s own center.</p>';
}

function renderBuildLists() {
  const host = els.categoryPanel.parentElement;
  const side = els.layerList.parentElement;
  const scroll = host ? host.scrollTop : 0;
  const sideScroll = side ? side.scrollTop : 0;
  if (!state.base) {
    els.categoryPanel.innerHTML = '<p class="muted tiny">Choose a Base in Select, or load a setup.</p>';
  } else {
    els.categoryPanel.innerHTML = state.categories.map((cat) => {
      const members = state.parts.filter((part) => part.categoryId === cat.id);
      const body = members.length
        ? choiceRows(cat, members)
        : '<p class="muted tiny">No parts in this category.</p>';
      return '<section class="cat-card"><div class="card-head"><strong>' + esc(cat.name) + '</strong><span class="pill">'
        + (cat.exclusive ? 'Exclusive' : 'Any') + '</span></div>' + body
        + '<label class="inline-check"><input type="checkbox" data-action="use-offset" data-category-id="' + esc(cat.id) + '"'
        + (cat.useOffset ? ' checked' : '') + '>Use category offset</label>'
        + offsetFields(cat) + '</section>';
    }).join('');
  }
  const shown = [];
  state.layerOrder.forEach((id) => {
    if (id === 'base') {
      if (state.base) shown.push(state.base);
      return;
    }
    const part = partById(id);
    if (part && part.shown) shown.push(part);
  });
  if (!shown.length) {
    els.layerList.innerHTML = '<li class="muted tiny empty-note">No pictures yet.</li>';
  } else {
    els.layerList.innerHTML = shown.map((item) => {
      const label = item.kind === 'base' ? 'Base' : ((categoryById(item.categoryId) || {}).name || '');
      return '<li class="align-item' + (item.id === state.selectedId ? ' selected' : '') + '" draggable="true" data-layer-id="' + esc(item.id) + '">'
        + '<span class="drag-grip">⋮⋮</span><img src="' + esc(item.url) + '" alt="">'
        + '<div><strong title="' + esc(item.path) + '">' + esc(item.name) + '</strong>'
        + '<span class="muted tiny">' + esc(label) + '</span></div></li>';
    }).join('');
  }
  const hidden = state.parts.filter((part) => !part.shown).length;
  els.hiddenNote.textContent = hidden
    ? hidden + (hidden === 1 ? ' part is hidden. Show it from the category list.' : ' parts are hidden. Show them from the category list.')
    : '';
  if (host) host.scrollTop = scroll;
  if (side) side.scrollTop = sideScroll;
}

function refreshCategoryFields() {
  document.querySelectorAll('[data-cat-field]').forEach((input) => {
    if (document.activeElement === input) return;
    const cat = categoryById(input.dataset.catId);
    if (!cat) return;
    setIfIdle(input, cat[input.dataset.catField]);
  });
}

function refreshTransformFields() {
  const item = selectedItem();
  els.transformFields.disabled = !item;
  els.selName.textContent = item ? (item.kind === 'base' ? 'Base · ' + item.name : item.name) : 'None';
  const cat = item && item.kind === 'part' ? categoryById(item.categoryId) : null;
  const showDrag = !!(cat && cat.useOffset);
  els.dragModeRow.classList.toggle('hidden', !showDrag);
  els.btnDragPart.classList.toggle('active', state.dragEdit !== 'category');
  els.btnDragCategory.classList.toggle('active', state.dragEdit === 'category');
  if (categoryDragActive(item)) {
    els.editHint.textContent = 'Drag moves the category offset. The corner handle changes the category size. The top handle, or Alt + scroll, rotates the category.';
  } else if (showDrag) {
    els.editHint.textContent = 'Drag moves this part. Category X, Y, and rotation are added to it, and category size multiplies it. Alt + scroll rotates this part.';
  } else {
    els.editHint.textContent = 'Drag moves this part. Corners resize it. The top handle, or Alt + scroll, rotates it.';
  }
  if (state.base) {
    const frame = M.outputFrame(state.base);
    els.frameReadout.textContent = frame.w + ' x ' + frame.h;
  } else {
    els.frameReadout.textContent = 'No Base';
  }
  setIfIdle(els.zoomInput, Math.round(state.camera.zoom * 100));
  if (!item) return;
  setIfIdle(els.offsetX, item.x);
  setIfIdle(els.offsetY, item.y);
  setIfIdle(els.scaleNum, item.scale);
  setIfIdle(els.scaleRange, item.scale);
  setIfIdle(els.rotNum, M.wrapDeg(item.rotation));
  setIfIdle(els.rotRange, M.wrapDeg(item.rotation));
  setIfIdle(els.opacityNum, M.clampOpacity(item.opacity));
  setIfIdle(els.opacityRange, M.clampOpacity(item.opacity));
  if (document.activeElement !== els.opacityApply) els.opacityApply.checked = !!item.applyOpacity;
}

function renderStepper() {
  const current = STEPS.findIndex((step) => step.id === state.step);
  els.stepper.innerHTML = '';
  STEPS.forEach((step, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'step-btn';
    if (step.id === state.step) button.classList.add('active');
    if (index < current) button.classList.add('done');
    button.innerHTML = '<span class="step-num">' + (index + 1) + '</span><span class="step-label">' + step.label + '</span>';
    button.addEventListener('click', () => goTo(step.id));
    els.stepper.appendChild(button);
  });
}

function syncNav() {
  const onBuild = state.step === 'build';
  els.btnBack.disabled = !onBuild;
  els.btnNext.classList.toggle('hidden', onBuild);
  els.btnNext.disabled = !state.base;
  els.btnLoad.classList.toggle('hidden', !onBuild);
  els.btnSaveSetup.classList.toggle('hidden', !onBuild);
  els.btnCreate.classList.toggle('hidden', !onBuild);
  els.btnSaveSetup.disabled = !state.base;
  els.btnCreate.disabled = !state.base;
  els.btnUndo.disabled = history.undo.length === 0;
  els.btnRedo.disabled = history.redo.length === 0;
}

function syncStatus() {
  if (state.step === 'select') {
    els.statusText.textContent = state.base
      ? state.base.name + ' is the Base. ' + state.parts.length + (state.parts.length === 1 ? ' part' : ' parts') + ' loaded.'
      : 'Choose a Base picture. Open Build if you want to load a saved setup.';
    return;
  }
  if (!state.base) {
    els.statusText.textContent = 'Load a setup, or go back to Select and choose a Base picture.';
    return;
  }
  const frame = M.outputFrame(state.base);
  const selected = selectedItem();
  const who = selected ? (selected.kind === 'base' ? 'Base' : selected.name) : 'Nothing selected';
  els.statusText.textContent = who + ' · saved picture ' + frame.w + ' x ' + frame.h + '.';
}

function renderAll() {
  els.stepSelect.classList.toggle('active', state.step === 'select');
  els.stepBuild.classList.toggle('active', state.step === 'build');
  renderStepper();
  renderSelect();
  if (state.step === 'build') renderBuildLists();
  refreshTransformFields();
  renderBuild();
  syncNav();
  syncStatus();
}

function renderLive() {
  refreshTransformFields();
  refreshCategoryFields();
  renderBuild();
  syncStatus();
}

function goTo(step) {
  if (step !== 'select' && step !== 'build') return;
  if (step === state.step) return;
  flushGroup();
  state.step = step;
  if (step === 'build') {
    M.reconcileInPlace(state.parts, state.categories);
    ensureLayer();
    if (!state.selectedId && state.base) state.selectedId = 'base';
  }
  renderAll();
  if (step === 'build' && state.base && !state.didFit) {
    fitView();
    state.didFit = true;
  }
}

function sizeCanvas(canvas) {
  const parent = canvas.parentElement;
  const rect = parent.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  const cssW = Math.max(1, Math.floor(rect.width));
  const cssH = Math.max(1, Math.floor(rect.height));
  if (canvas.width !== Math.floor(cssW * dpr) || canvas.height !== Math.floor(cssH * dpr)) {
    canvas.width = Math.floor(cssW * dpr);
    canvas.height = Math.floor(cssH * dpr);
  }
  canvas.style.width = cssW + 'px';
  canvas.style.height = cssH + 'px';
  return { cssW: cssW, cssH: cssH, dpr: dpr };
}

function worldFromEvent(camera, canvas, event) {
  const rect = canvas.getBoundingClientRect();
  const sx = event.clientX - rect.left;
  const sy = event.clientY - rect.top;
  return {
    x: (sx - camera.panX) / camera.zoom,
    y: (sy - camera.panY) / camera.zoom,
    sx: sx,
    sy: sy
  };
}

function screenOf(point) {
  return {
    x: point.x * state.camera.zoom + state.camera.panX,
    y: point.y * state.camera.zoom + state.camera.panY
  };
}

function handlePoints(item) {
  const place = placementOf(item);
  const corners = M.cornersOf(place).map(screenOf);
  const topMid = {
    x: (corners[0].x + corners[1].x) / 2,
    y: (corners[0].y + corners[1].y) / 2
  };
  const center = screenOf({ x: place.cx, y: place.cy });
  let dx = topMid.x - center.x;
  let dy = topMid.y - center.y;
  const len = Math.hypot(dx, dy) || 1;
  dx /= len;
  dy /= len;
  return {
    corners: corners,
    topMid: topMid,
    rotate: { x: topMid.x + dx * 22, y: topMid.y + dy * 22 }
  };
}

function hitHandle(item, sx, sy) {
  const handles = handlePoints(item);
  if (Math.hypot(handles.rotate.x - sx, handles.rotate.y - sy) <= 9) return 'rotate';
  for (let i = 0; i < handles.corners.length; i += 1) {
    const corner = handles.corners[i];
    if (Math.hypot(corner.x - sx, corner.y - sy) <= 9) return 'scale';
  }
  return '';
}

function drawItem(ctx, item, forExport) {
  if (!item || !item.image) return;
  const place = placementOf(item);
  const alpha = forExport && !item.applyOpacity ? 1 : M.clampOpacity(item.opacity) / 100;
  const crisp = Math.abs(place.scale - 1) < 1e-6 && Math.abs(place.rotation) < 1e-6;
  ctx.save();
  ctx.globalAlpha = alpha;
  if (crisp) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(item.image, Math.round(place.x), Math.round(place.y), place.w, place.h);
  } else {
    ctx.translate(place.cx, place.cy);
    ctx.rotate(place.rotation * Math.PI / 180);
    ctx.scale(place.scale, place.scale);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(item.image, -place.w / 2, -place.h / 2, place.w, place.h);
  }
  ctx.restore();
}

function drawBounds(ctx, item) {
  const corners = M.cornersOf(placementOf(item));
  ctx.beginPath();
  corners.forEach((point, index) => {
    if (index === 0) ctx.moveTo(point.x, point.y);
    else ctx.lineTo(point.x, point.y);
  });
  ctx.closePath();
  ctx.strokeStyle = 'rgba(236, 244, 251, 0.35)';
  ctx.lineWidth = 1 / (state.camera.zoom || 1);
  ctx.stroke();
}

function drawKnob(ctx, point) {
  ctx.beginPath();
  ctx.arc(point.x, point.y, 5, 0, Math.PI * 2);
  ctx.fillStyle = '#e97c34';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#fff4e8';
  ctx.stroke();
}

function renderBuild() {
  if (state.step !== 'build') return;
  const canvas = els.buildCanvas;
  const sized = sizeCanvas(canvas);
  if (sized.cssW < 2 || sized.cssH < 2) return;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(sized.dpr, 0, 0, sized.dpr, 0, 0);
  ctx.clearRect(0, 0, sized.cssW, sized.cssH);
  if (!state.base) {
    ctx.fillStyle = '#9eb8cc';
    ctx.font = '16px Bahnschrift, Trebuchet MS, Verdana, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Choose a Base picture, or load a setup.', sized.cssW / 2, sized.cssH / 2);
    return;
  }
  const cam = state.camera;
  ctx.save();
  ctx.translate(cam.panX, cam.panY);
  ctx.scale(cam.zoom, cam.zoom);
  visibleItems().forEach((item) => {
    drawItem(ctx, item);
    drawBounds(ctx, item);
  });
  ctx.restore();
  const frame = M.outputFrame(state.base);
  const x = frame.x * cam.zoom + cam.panX;
  const y = frame.y * cam.zoom + cam.panY;
  const w = frame.w * cam.zoom;
  const h = frame.h * cam.zoom;
  ctx.save();
  ctx.fillStyle = 'rgba(8, 12, 16, 0.62)';
  ctx.beginPath();
  ctx.rect(0, 0, sized.cssW, sized.cssH);
  ctx.rect(x, y, w, h);
  ctx.fill('evenodd');
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.strokeStyle = '#ff9a4a';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
  const selected = selectedItem();
  if (selected && isVisible(selected)) {
    const handles = handlePoints(selected);
    ctx.save();
    ctx.beginPath();
    handles.corners.forEach((point, index) => {
      if (index === 0) ctx.moveTo(point.x, point.y);
      else ctx.lineTo(point.x, point.y);
    });
    ctx.closePath();
    ctx.strokeStyle = '#fff4e8';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(handles.topMid.x, handles.topMid.y);
    ctx.lineTo(handles.rotate.x, handles.rotate.y);
    ctx.strokeStyle = '#e97c34';
    ctx.stroke();
    handles.corners.forEach((point) => drawKnob(ctx, point));
    drawKnob(ctx, handles.rotate);
    ctx.restore();
  }
}

function renderExport() {
  const frame = M.outputFrame(state.base);
  const canvas = document.createElement('canvas');
  canvas.width = frame.w;
  canvas.height = frame.h;
  const ctx = canvas.getContext('2d', { alpha: true, willReadFrequently: true });
  ctx.clearRect(0, 0, frame.w, frame.h);
  visibleItems().forEach((item) => drawItem(ctx, item, true));
  return ctx.getImageData(0, 0, frame.w, frame.h);
}

function zoomAt(sx, sy, nextZoom) {
  const worldX = (sx - state.camera.panX) / state.camera.zoom;
  const worldY = (sy - state.camera.panY) / state.camera.zoom;
  state.camera.zoom = M.clamp(nextZoom, 0.05, 32);
  state.camera.panX = sx - worldX * state.camera.zoom;
  state.camera.panY = sy - worldY * state.camera.zoom;
}

function fitView() {
  if (!state.base || state.step !== 'build') return;
  const rect = els.buildCanvas.getBoundingClientRect();
  if (rect.width < 2 || rect.height < 2) return;
  const frame = M.outputFrame(state.base);
  const pad = 48;
  const zoom = M.clamp(
    Math.min((rect.width - pad * 2) / frame.w, (rect.height - pad * 2) / frame.h),
    0.05,
    32
  );
  state.camera.zoom = zoom || 1;
  state.camera.panX = (rect.width - frame.w * state.camera.zoom) / 2;
  state.camera.panY = (rect.height - frame.h * state.camera.zoom) / 2;
  renderLive();
}

function bumpZoom(delta) {
  const rect = els.buildCanvas.getBoundingClientRect();
  const current = Math.round(state.camera.zoom * 100);
  zoomAt(rect.width / 2, rect.height / 2, M.clamp(current + delta, 5, 3200) / 100);
  renderLive();
}

function beginPointer(event, mode) {
  const canvas = els.buildCanvas;
  canvas.setPointerCapture(event.pointerId);
  canvas.classList.add('dragging');
  pointer.id = event.pointerId;
  pointer.mode = mode;
  pointer.before = mode === 'pan' ? '' : capture();
}

function startPan(event) {
  beginPointer(event, 'pan');
  pointer.startClientX = event.clientX;
  pointer.startClientY = event.clientY;
  pointer.startPanX = state.camera.panX;
  pointer.startPanY = state.camera.panY;
}

function startMove(event, world, item) {
  beginPointer(event, 'move');
  pointer.startWorld = world;
  pointer.edit = categoryDragActive(item) ? 'category' : 'item';
  if (pointer.edit === 'category') {
    const cat = categoryById(item.categoryId);
    pointer.categoryId = cat.id;
    pointer.startCatX = cat.x;
    pointer.startCatY = cat.y;
  } else {
    pointer.startX = item.x;
    pointer.startY = item.y;
  }
  renderBuildLists();
  renderLive();
}

function startScale(event, world, item) {
  beginPointer(event, 'scale');
  const place = placementOf(item);
  pointer.startDist = Math.max(1, Math.hypot(world.x - place.cx, world.y - place.cy));
  pointer.edit = categoryDragActive(item) ? 'category' : 'item';
  if (pointer.edit === 'category') {
    const cat = categoryById(item.categoryId);
    pointer.categoryId = cat.id;
    pointer.startScale = cat.scale;
  } else {
    pointer.startScale = item.scale;
  }
  renderBuildLists();
}

function startRotate(event, world, item) {
  beginPointer(event, 'rotate');
  const place = placementOf(item);
  pointer.startAngle = Math.atan2(world.y - place.cy, world.x - place.cx) * 180 / Math.PI;
  pointer.edit = categoryDragActive(item) ? 'category' : 'item';
  if (pointer.edit === 'category') {
    const cat = categoryById(item.categoryId);
    pointer.categoryId = cat.id;
    pointer.startRotation = cat.rotation;
  } else {
    pointer.startRotation = item.rotation;
  }
  renderBuildLists();
}

function onPointerDown(event) {
  if (state.step !== 'build') return;
  const canvas = els.buildCanvas;
  canvas.focus();
  if (event.button === 0) flushGroup();
  if (event.button === 1 || event.button === 2 || (event.button === 0 && state.spaceDown)) {
    event.preventDefault();
    startPan(event);
    return;
  }
  if (event.button !== 0 || !state.base) {
    if (event.button === 0) startPan(event);
    return;
  }
  const world = worldFromEvent(state.camera, canvas, event);
  const selected = selectedItem();
  if (selected && isVisible(selected)) {
    const handle = hitHandle(selected, world.sx, world.sy);
    if (handle === 'rotate') {
      startRotate(event, world, selected);
      return;
    }
    if (handle === 'scale') {
      startScale(event, world, selected);
      return;
    }
  }
  if (selected && isVisible(selected) && M.hitTest(world, placementOf(selected))) {
    startMove(event, world, selected);
    return;
  }
  const top = topHit(world);
  if (top) {
    state.selectedId = top.id;
    startMove(event, world, top);
    return;
  }
  startPan(event);
}

function onPointerMove(event) {
  const canvas = els.buildCanvas;
  if (pointer.id == null || event.pointerId !== pointer.id) {
    updateCursor(event);
    return;
  }
  if (pointer.mode === 'pan') {
    state.camera.panX = pointer.startPanX + (event.clientX - pointer.startClientX);
    state.camera.panY = pointer.startPanY + (event.clientY - pointer.startClientY);
    renderLive();
    return;
  }
  const world = worldFromEvent(state.camera, canvas, event);
  const item = selectedItem();
  if (!item) return;
  if (pointer.mode === 'move') {
    const dx = world.x - pointer.startWorld.x;
    const dy = world.y - pointer.startWorld.y;
    if (pointer.edit === 'category') {
      const cat = categoryById(pointer.categoryId);
      if (cat) {
        cat.x = Math.round(pointer.startCatX + dx);
        cat.y = Math.round(pointer.startCatY + dy);
      }
    } else {
      item.x = Math.round(pointer.startX + dx);
      item.y = Math.round(pointer.startY + dy);
    }
  } else if (pointer.mode === 'scale') {
    const place = placementOf(item);
    const dist = Math.max(1, Math.hypot(world.x - place.cx, world.y - place.cy));
    const next = M.clampScale(pointer.startScale * (dist / pointer.startDist));
    if (pointer.edit === 'category') {
      const cat = categoryById(pointer.categoryId);
      if (cat) cat.scale = next;
    } else {
      item.scale = next;
    }
  } else if (pointer.mode === 'rotate') {
    const place = placementOf(item);
    const angle = Math.atan2(world.y - place.cy, world.x - place.cx) * 180 / Math.PI;
    let next = pointer.startRotation + (angle - pointer.startAngle);
    if (event.shiftKey) next = Math.round(next / 15) * 15;
    next = Math.round(next);
    if (pointer.edit === 'category') {
      const cat = categoryById(pointer.categoryId);
      if (cat) cat.rotation = next;
    } else {
      item.rotation = next;
    }
  }
  renderLive();
}

function endPointer(event) {
  if (pointer.id == null || event.pointerId !== pointer.id) return;
  const canvas = els.buildCanvas;
  if (pointer.mode === 'rotate') {
    if (pointer.edit === 'category') {
      const cat = categoryById(pointer.categoryId);
      if (cat) cat.rotation = M.wrapDeg(cat.rotation);
    } else {
      const item = selectedItem();
      if (item) item.rotation = M.wrapDeg(item.rotation);
    }
  }
  const before = pointer.before;
  pointer.id = null;
  pointer.mode = '';
  pointer.before = '';
  canvas.classList.remove('dragging');
  try { canvas.releasePointerCapture(event.pointerId); } catch (_error) { /* already released */ }
  commitRaw(before);
  renderAll();
}

function updateCursor(event) {
  if (state.step !== 'build') return;
  const canvas = els.buildCanvas;
  if (state.spaceDown) {
    canvas.style.cursor = 'grab';
    return;
  }
  if (!state.base) {
    canvas.style.cursor = 'grab';
    return;
  }
  const world = worldFromEvent(state.camera, canvas, event);
  const selected = selectedItem();
  if (selected && isVisible(selected)) {
    const handle = hitHandle(selected, world.sx, world.sy);
    if (handle === 'rotate') {
      canvas.style.cursor = 'grab';
      return;
    }
    if (handle === 'scale') {
      canvas.style.cursor = 'nwse-resize';
      return;
    }
    if (M.hitTest(world, placementOf(selected))) {
      canvas.style.cursor = 'move';
      return;
    }
  }
  canvas.style.cursor = topHit(world) ? 'move' : 'grab';
}

function reorderLayer(id, beforeId, after) {
  if (!id) return;
  const before = capture();
  const order = state.layerOrder.filter((item) => item !== id);
  if (!beforeId || order.indexOf(beforeId) < 0) order.push(id);
  else {
    let index = order.indexOf(beforeId);
    if (after) index += 1;
    order.splice(index, 0, id);
  }
  state.layerOrder = order;
  state.selectedId = id;
  commitRaw(before);
  renderAll();
}

function pointerInTopHalf(row, event) {
  const rect = row.getBoundingClientRect();
  return event.clientY < rect.top + rect.height / 2;
}

function clearDropClasses() {
  document.querySelectorAll('.drop-before,.drop-after,.drop-card,.reorder-source').forEach((node) => {
    node.classList.remove('drop-before', 'drop-after', 'drop-card', 'reorder-source');
  });
}

function bindPictureNumber(input, apply) {
  input.addEventListener('focusin', () => {
    input.dataset.before = capture();
  });
  input.addEventListener('input', () => {
    const n = readNumber(input.value);
    if (n == null) return;
    if (apply(n, false) === false) return;
    renderLive();
  });
  input.addEventListener('change', () => {
    const n = readNumber(input.value);
    if (n == null) {
      input.dataset.before = '';
      refreshTransformFields();
      return;
    }
    apply(n, true);
    commitRaw(input.dataset.before || '');
    input.dataset.before = '';
    renderLive();
  });
}

function buildSetupObject() {
  return {
    format: 'dlim-setup',
    version: 1,
    app: 'Doll-like Image Manipulator',
    base: {
      path: state.base.path,
      name: state.base.name,
      x: state.base.x,
      y: state.base.y,
      scale: state.base.scale,
      rotation: state.base.rotation,
      opacity: state.base.opacity,
      applyOpacity: !!state.base.applyOpacity
    },
    categories: state.categories.map((cat) => ({
      id: cat.id,
      name: cat.name,
      isDefault: !!cat.isDefault,
      exclusive: !!cat.exclusive,
      useOffset: !!cat.useOffset,
      x: cat.x,
      y: cat.y,
      scale: cat.scale,
      rotation: cat.rotation
    })),
    parts: state.parts.map((part) => ({
      id: part.id,
      path: part.path,
      name: part.name,
      categoryId: part.categoryId,
      x: part.x,
      y: part.y,
      scale: part.scale,
      rotation: part.rotation,
      opacity: part.opacity,
      applyOpacity: !!part.applyOpacity,
      shown: !!part.shown
    })),
    layerOrder: state.layerOrder.slice()
  };
}

async function writeWithOverwrite(filePath, attempt, message) {
  setLoading(true);
  try {
    let result = await attempt(false);
    if (result && result.code === 'exists') {
      setLoading(false);
      const answer = await confirmBox({
        message: message,
        detail: (result.paths || []).join('\n'),
        buttons: ['Cancel', 'Replace'],
        defaultId: 1,
        cancelId: 0
      });
      if (answer !== 1) return;
      setLoading(true);
      result = await attempt(true);
    }
    if (!result || !result.ok) throw new Error('The file was not written.');
    toast('Saved.');
    await APP.showItemInFolder(result.paths[0]);
  } catch (error) {
    toast(error.message || 'Could not save.', 'danger');
  } finally {
    setLoading(false);
  }
}

async function saveSetup() {
  if (!APP || busy || !state.base) return;
  const stem = M.suggestDollStem(state.base.name, state.categories, state.parts);
  const suggested = joinPath(dirName(state.base.path), stem + '.dlim');
  const filePath = await APP.pickSaveSetup({ defaultPath: suggested, title: 'Save Doll setup' });
  if (!filePath) return;
  await writeWithOverwrite(
    filePath,
    (overwrite) => APP.saveSetup({ filePath: filePath, setup: buildSetupObject(), overwrite: overwrite }),
    'Replace the existing setup file?'
  );
}

async function createPic() {
  if (!APP || busy || !state.base) return;
  const frame = M.outputFrame(state.base);
  if (frame.w * frame.h > 120000000) {
    toast('The Base picture is too large to save. The limit is 120 million pixels.', 'warn');
    return;
  }
  const stem = M.suggestDollStem(state.base.name, state.categories, state.parts);
  const suggested = joinPath(dirName(state.base.path), stem + imageExt(state.base.name));
  const filePath = await APP.pickSaveImage({ defaultPath: suggested, title: 'Create picture' });
  if (!filePath) return;
  const image = renderExport();
  const rgba = new Uint8Array(image.data);
  await writeWithOverwrite(
    filePath,
    (overwrite) => APP.saveImage({
      filePath: filePath,
      width: image.width,
      height: image.height,
      rgba: rgba,
      overwrite: overwrite
    }),
    'Replace the existing picture?'
  );
}

async function applySetupPayload(payload) {
  const data = payload.data || {};
  const resolved = payload.resolved || {};
  if (!resolved.base || !resolved.base.path) {
    const missing = resolved.base && resolved.base.missing ? resolved.base.missing : 'missing path';
    throw new Error('The Base picture was not found: ' + missing);
  }
  data.base = Object.assign({}, data.base, { path: resolved.base.path });
  const missing = [];
  const partResolutions = new Map((resolved.parts || []).map((part) => [part.id, part]));
  data.parts = (Array.isArray(data.parts) ? data.parts : []).filter((part) => {
    const found = partResolutions.get(String(part && part.id || ''));
    if (found && found.path) {
      part.path = found.path;
      return true;
    }
    missing.push(found && found.missing ? found.missing : ((part && part.path) || 'a part'));
    return false;
  });
  const setup = M.normalizeSetup(data);
  const basePic = await readPicture(setup.base.path);
  const loadedParts = [];
  const failed = [];
  for (const part of setup.parts) {
    try {
      const pic = await readPicture(part.path);
      loadedParts.push(Object.assign(pic, {
        kind: 'part',
        id: part.id,
        categoryId: part.categoryId,
        x: part.x,
        y: part.y,
        scale: part.scale,
        rotation: part.rotation,
        opacity: part.opacity,
        applyOpacity: part.applyOpacity,
        shown: part.shown
      }));
      noteId(part.id);
    } catch (error) {
      failed.push(part.path + ' (' + (error.message || 'could not be read') + ')');
    }
  }
  const oldBase = state.base;
  const oldParts = state.parts.slice();
  state.base = Object.assign(basePic, {
    kind: 'base',
    id: 'base',
    x: setup.base.x,
    y: setup.base.y,
    scale: setup.base.scale,
    rotation: setup.base.rotation,
    opacity: setup.base.opacity,
    applyOpacity: setup.base.applyOpacity
  });
  state.parts = loadedParts;
  state.categories = setup.categories;
  state.layerOrder = M.normalizeLayer(setup.layerOrder, ['base'].concat(loadedParts.map((part) => part.id)));
  state.selectedId = 'base';
  state.dragEdit = 'part';
  state.didFit = false;
  state.step = 'build';
  setup.categories.forEach((cat) => noteId(cat.id));
  clearHistory();
  if (oldBase) revokePicture(oldBase);
  oldParts.forEach(revokePicture);
  renderAll();
  fitView();
  state.didFit = true;
  const problems = missing.concat(failed);
  if (problems.length) {
    await confirmBox({
      type: 'warning',
      message: 'Some Parts from the setup were not loaded.',
      detail: problems.slice(0, 12).join('\n'),
      buttons: ['OK'],
      defaultId: 0,
      cancelId: 0
    });
  } else {
    toast('Setup loaded.');
  }
}

async function loadSetup() {
  if (!APP || busy) return;
  const filePath = await APP.pickOpenSetup();
  if (!filePath) return;
  if (state.base || state.parts.length) {
    const answer = await confirmBox({
      message: 'Load this setup and replace the current Doll?',
      detail: 'The Base, Parts, categories, and positions in this session are replaced.',
      buttons: ['Cancel', 'Load'],
      defaultId: 1,
      cancelId: 0
    });
    if (answer !== 1) return;
  }
  setLoading(true);
  try {
    await applySetupPayload(await APP.readSetup(filePath));
  } catch (error) {
    toast(error.message || 'Could not load that setup.', 'danger');
  } finally {
    setLoading(false);
  }
}

async function startOver() {
  const answer = await confirmBox({
    message: 'Start over?',
    detail: 'This clears the Base, Parts, categories, and positions in this session. Saved files are not deleted.',
    buttons: ['Cancel', 'Start over'],
    defaultId: 0,
    cancelId: 0
  });
  if (answer !== 1) return;
  const oldBase = state.base;
  const oldParts = state.parts.slice();
  state.step = 'select';
  state.base = null;
  state.parts = [];
  state.categories = [M.defaultCategory()];
  state.layerOrder = [];
  state.selectedId = '';
  state.dragEdit = 'part';
  state.camera = { zoom: 1, panX: 0, panY: 0 };
  state.didFit = false;
  state.nextId = 1;
  clearHistory();
  if (oldBase) revokePicture(oldBase);
  oldParts.forEach(revokePicture);
  renderAll();
}

function setDropOverlay() {
  if (state.step === 'build') {
    els.dropOverlayTitle.textContent = 'Drop PNG or WebP pictures';
    els.dropOverlayText.textContent = 'They are added as Parts in the default category. If there is no Base yet, the first picture becomes the Base.';
    return;
  }
  els.dropOverlayTitle.textContent = 'Drop PNG or WebP pictures';
  els.dropOverlayText.textContent = 'Drop on the Base to set it. Drop on a category card to add Parts there. Other drops use the default category.';
}

function selectCategoryCard(target) {
  if (state.step !== 'select' || !target || !target.closest) return null;
  return target.closest('#categoryList .cat-card[data-category-id]');
}

function markFileCategory(target) {
  document.querySelectorAll('#categoryList .cat-card.drop-card').forEach((node) => {
    node.classList.remove('drop-card');
  });
  const card = selectCategoryCard(target);
  if (card) card.classList.add('drop-card');
}

async function handleDroppedFiles(files, target) {
  const paths = [];
  let foreign = false;
  files.forEach((file) => {
    const filePath = pathFromDroppedFile(file);
    const name = filePath ? filePath.split(/[/\\]/).pop() : file.name;
    if (!isPictureFile(name, file.type)) {
      foreign = true;
      return;
    }
    if (filePath) paths.push(filePath);
  });
  if (foreign) toast('Only .png and .webp pictures can be added.', 'warn');
  if (!paths.length) return;
  const onBase = target && target.closest && target.closest('#baseDrop');
  const onParts = target && target.closest && target.closest('#partsDrop');
  const categoryCard = selectCategoryCard(target);
  if (state.step === 'select' && onBase) {
    await setBaseFromPath(paths[0]);
    if (paths.length > 1) await addPartsFromPaths(paths.slice(1));
    return;
  }
  if (categoryCard) {
    await addPartsFromPaths(paths, categoryCard.dataset.categoryId);
    return;
  }
  if (state.step === 'select' && onParts) {
    await addPartsFromPaths(paths);
    return;
  }
  if (!state.base) {
    await setBaseFromPath(paths[0]);
    if (paths.length > 1) await addPartsFromPaths(paths.slice(1));
    return;
  }
  await addPartsFromPaths(paths);
}

function wire() {
  state.categories = [M.defaultCategory()];
  els.btnStartOver.addEventListener('click', startOver);
  els.btnPickParts.addEventListener('click', pickParts);
  els.btnAddCategory.addEventListener('click', addCategory);
  els.btnNext.addEventListener('click', () => goTo('build'));
  els.btnBack.addEventListener('click', () => goTo('select'));
  els.btnFit.addEventListener('click', fitView);
  els.btnUndo.addEventListener('click', undo);
  els.btnRedo.addEventListener('click', redo);
  els.btnZoomOut.addEventListener('click', () => bumpZoom(-10));
  els.btnZoomIn.addEventListener('click', () => bumpZoom(10));
  els.btnDragPart.addEventListener('click', () => {
    state.dragEdit = 'part';
    renderLive();
  });
  els.btnDragCategory.addEventListener('click', () => {
    state.dragEdit = 'category';
    renderLive();
  });
  els.btnResetOne.addEventListener('click', resetPicture);
  els.btnResetAll.addEventListener('click', resetAll);
  els.btnHelp.addEventListener('click', () => setHelpOpen(els.helpPop.classList.contains('hidden')));
  els.btnHelpClose.addEventListener('click', () => setHelpOpen(false));
  els.helpPop.addEventListener('click', (event) => {
    if (event.target === els.helpPop) setHelpOpen(false);
  });
  els.btnSaveSetup.addEventListener('click', saveSetup);
  els.btnLoad.addEventListener('click', loadSetup);
  els.btnCreate.addEventListener('click', createPic);

  els.baseDrop.addEventListener('click', (event) => {
    if (event.target.closest('#btnPickBase')) pickBase();
    if (event.target.closest('#btnRemoveBase')) removeBase();
  });

  els.zoomInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      els.zoomInput.blur();
    }
  });
  els.zoomInput.addEventListener('change', () => {
    const n = Number(els.zoomInput.value);
    if (!Number.isFinite(n)) {
      refreshTransformFields();
      return;
    }
    const rect = els.buildCanvas.getBoundingClientRect();
    zoomAt(rect.width / 2, rect.height / 2, M.clamp(n, 5, 3200) / 100);
    renderLive();
  });

  bindPictureNumber(els.offsetX, (n) => {
    const item = selectedItem();
    if (!item) return false;
    item.x = Math.round(n);
    return true;
  });
  bindPictureNumber(els.offsetY, (n) => {
    const item = selectedItem();
    if (!item) return false;
    item.y = Math.round(n);
    return true;
  });
  bindPictureNumber(els.scaleNum, (n, final) => {
    const item = selectedItem();
    if (!item) return false;
    if (!final && (n < M.SCALE_MIN || n > M.SCALE_MAX)) return false;
    item.scale = M.clampScale(n);
    return true;
  });
  bindPictureNumber(els.rotNum, (n) => {
    const item = selectedItem();
    if (!item) return false;
    item.rotation = M.wrapDeg(n);
    return true;
  });
  els.scaleRange.addEventListener('input', () => {
    const item = selectedItem();
    if (!item) return;
    grouped(() => { item.scale = M.clampScale(els.scaleRange.value); });
  });
  els.rotRange.addEventListener('input', () => {
    const item = selectedItem();
    if (!item) return;
    grouped(() => { item.rotation = M.wrapDeg(els.rotRange.value); });
  });
  bindPictureNumber(els.opacityNum, (n, final) => {
    const item = selectedItem();
    if (!item) return false;
    if (!final && (n < 0 || n > 100)) return false;
    item.opacity = M.clampOpacity(n);
    return true;
  });
  els.opacityRange.addEventListener('input', () => {
    const item = selectedItem();
    if (!item) return;
    grouped(() => { item.opacity = M.clampOpacity(els.opacityRange.value); });
  });
  els.opacityApply.addEventListener('change', () => {
    const item = selectedItem();
    if (!item) return;
    const before = capture();
    item.applyOpacity = els.opacityApply.checked;
    commitRaw(before);
    renderLive();
  });

  els.transformFields.addEventListener('click', (event) => {
    const button = event.target.closest('[data-nudge]');
    if (!button) return;
    const parts = button.dataset.nudge.split(',');
    nudgeSelected(Number(parts[0]), Number(parts[1]), event.shiftKey);
  });

  els.categoryList.addEventListener('click', (event) => {
    const button = event.target.closest('[data-action]');
    if (!button) return;
    if (button.dataset.action === 'remove-part') removePart(button.dataset.partId);
    if (button.dataset.action === 'delete-category') deleteCategory(categoryById(button.dataset.categoryId));
  });
  els.categoryList.addEventListener('change', (event) => {
    const target = event.target;
    if (target.dataset.action === 'exclusive') {
      const cat = categoryById(target.dataset.categoryId);
      if (cat) setCategoryExclusive(cat, target.checked);
    }
    if (target.dataset.action === 'move-select') movePart(target.dataset.partId, target.value, '');
  });
  els.categoryList.addEventListener('input', (event) => {
    const target = event.target;
    if (target.dataset.action !== 'rename') return;
    const cat = categoryById(target.dataset.categoryId);
    if (cat) cat.name = String(target.value || '').slice(0, 60);
  });
  els.categoryList.addEventListener('focusout', (event) => {
    const target = event.target;
    if (!target.dataset || target.dataset.action !== 'rename') return;
    const cat = categoryById(target.dataset.categoryId);
    if (!cat) return;
    const name = String(cat.name || '').trim();
    cat.name = name || (cat.isDefault ? 'Default' : 'Category');
    if (target.value !== cat.name) target.value = cat.name;
  });
  els.categoryList.addEventListener('dragstart', (event) => {
    if (event.target.closest('input, select, button, textarea, label')) {
      event.preventDefault();
      return;
    }
    const row = event.target.closest('[data-drag-part]');
    if (!row) return;
    partDragId = row.dataset.dragPart;
    event.dataTransfer.setData('text/plain', partDragId);
    event.dataTransfer.effectAllowed = 'move';
  });
  els.categoryList.addEventListener('dragover', (event) => {
    if (!partDragId) return;
    const card = event.target.closest('[data-category-id]');
    if (!card) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    els.categoryList.querySelectorAll('.drop-card').forEach((node) => node.classList.remove('drop-card'));
    card.classList.add('drop-card');
    els.categoryList.querySelectorAll('.drop-before,.drop-after').forEach((node) => {
      node.classList.remove('drop-before', 'drop-after');
    });
    const row = event.target.closest('[data-part-id]');
    if (row && row.dataset.partId !== partDragId) {
      row.classList.add(pointerInTopHalf(row, event) ? 'drop-before' : 'drop-after');
    }
  });
  els.categoryList.addEventListener('drop', (event) => {
    if (!partDragId) return;
    const card = event.target.closest('[data-category-id]');
    if (!card) return;
    event.preventDefault();
    const row = event.target.closest('[data-part-id]');
    let beforeId = '';
    if (row && row.dataset.partId !== partDragId) {
      if (pointerInTopHalf(row, event)) beforeId = row.dataset.partId;
      else {
        const next = row.nextElementSibling;
        beforeId = next && next.dataset.partId ? next.dataset.partId : '';
      }
    }
    const id = partDragId;
    partDragId = '';
    clearDropClasses();
    movePart(id, card.dataset.categoryId, beforeId);
  });
  els.categoryList.addEventListener('dragend', () => {
    partDragId = '';
    clearDropClasses();
  });

  els.categoryPanel.addEventListener('change', (event) => {
    const target = event.target;
    if (target.dataset.action === 'exclusive-show') {
      setExclusiveShown(target.dataset.categoryId, target.value);
      return;
    }
    if (target.dataset.action === 'part-show') {
      setPartShown(target.dataset.partId, target.checked);
      return;
    }
    if (target.dataset.action === 'use-offset') {
      const cat = categoryById(target.dataset.categoryId);
      if (cat) setUseOffset(cat, target.checked);
      return;
    }
    if (target.dataset.catField) {
      applyCatField(target, true);
      commitRaw(target.dataset.before || '');
      target.dataset.before = '';
      renderLive();
    }
  });
  els.categoryPanel.addEventListener('input', (event) => {
    const target = event.target;
    if (!target.dataset.catField) return;
    applyCatField(target, false);
    renderLive();
  });
  els.categoryPanel.addEventListener('focusin', (event) => {
    const target = event.target;
    if (target.dataset && target.dataset.catField) target.dataset.before = capture();
  });
  els.categoryPanel.addEventListener('click', (event) => {
    const button = event.target.closest('[data-action="reset-category"]');
    if (!button) return;
    const cat = categoryById(button.dataset.categoryId);
    if (cat) resetCategory(cat);
  });

  els.layerList.addEventListener('click', (event) => {
    const row = event.target.closest('[data-layer-id]');
    if (!row) return;
    state.selectedId = row.dataset.layerId;
    renderAll();
  });
  els.layerList.addEventListener('dragstart', (event) => {
    const row = event.target.closest('[data-layer-id]');
    if (!row) return;
    layerDragId = row.dataset.layerId;
    event.dataTransfer.setData('text/plain', layerDragId);
    event.dataTransfer.effectAllowed = 'move';
    row.classList.add('reorder-source');
  });
  els.layerList.addEventListener('dragover', (event) => {
    if (!layerDragId) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    const row = event.target.closest('[data-layer-id]');
    els.layerList.querySelectorAll('.drop-before,.drop-after').forEach((node) => {
      node.classList.remove('drop-before', 'drop-after');
    });
    if (!row || row.dataset.layerId === layerDragId) return;
    row.classList.add(pointerInTopHalf(row, event) ? 'drop-before' : 'drop-after');
  });
  els.layerList.addEventListener('drop', (event) => {
    if (!layerDragId) return;
    event.preventDefault();
    const row = event.target.closest('[data-layer-id]');
    const id = layerDragId;
    if (row && row.dataset.layerId === id) return;
    let beforeId = '';
    let after = false;
    if (row) {
      beforeId = row.dataset.layerId;
      after = !pointerInTopHalf(row, event);
    }
    layerDragId = '';
    clearDropClasses();
    reorderLayer(id, beforeId, after);
  });
  els.layerList.addEventListener('dragend', () => {
    layerDragId = '';
    clearDropClasses();
  });

  const canvas = els.buildCanvas;
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  canvas.addEventListener('wheel', (event) => {
    if (state.step !== 'build') return;
    event.preventDefault();
    if (event.ctrlKey && event.altKey) {
      if (selectedItem()) {
        const step = event.shiftKey ? 10 : 5;
        bumpOpacity((event.deltaY < 0 ? 1 : -1) * step);
      }
      return;
    }
    if (event.altKey) {
      if (selectedItem()) {
        const step = event.shiftKey ? 15 : 5;
        bumpRotation((event.deltaY < 0 ? 1 : -1) * step);
      }
      return;
    }
    if (event.ctrlKey && selectedItem()) {
      const step = event.shiftKey ? 10 : 5;
      bumpScale((event.deltaY < 0 ? 1 : -1) * step);
      return;
    }
    const world = worldFromEvent(state.camera, canvas, event);
    zoomAt(world.sx, world.sy, state.camera.zoom * (event.deltaY < 0 ? 1.1 : 1 / 1.1));
    renderLive();
  }, { passive: false });

  window.addEventListener('keydown', (event) => {
    if (event.code === 'Space') {
      if (typingTarget(event) || (event.target && event.target.tagName === 'BUTTON')) return;
      event.preventDefault();
      state.spaceDown = true;
      return;
    }
    if (event.key === 'Escape' && !els.helpPop.classList.contains('hidden')) {
      event.preventDefault();
      setHelpOpen(false);
      return;
    }
    if (typingTarget(event)) return;
    const key = event.key.toLowerCase();
    if ((event.ctrlKey || event.metaKey) && key === 'z' && !event.shiftKey) {
      event.preventDefault();
      undo();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && (key === 'y' || (key === 'z' && event.shiftKey))) {
      event.preventDefault();
      redo();
      return;
    }
    if (state.step !== 'build') return;
    if (event.key === 'Escape') {
      state.selectedId = '';
      renderAll();
      return;
    }
    if (key === 'f' && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      fitView();
      return;
    }
    if (event.key === 'ArrowUp') { event.preventDefault(); nudgeSelected(0, -1, event.shiftKey); }
    else if (event.key === 'ArrowDown') { event.preventDefault(); nudgeSelected(0, 1, event.shiftKey); }
    else if (event.key === 'ArrowLeft') { event.preventDefault(); nudgeSelected(-1, 0, event.shiftKey); }
    else if (event.key === 'ArrowRight') { event.preventDefault(); nudgeSelected(1, 0, event.shiftKey); }
    else if (event.key === '[') { event.preventDefault(); bumpScale(event.shiftKey ? -10 : -1); }
    else if (event.key === ']') { event.preventDefault(); bumpScale(event.shiftKey ? 10 : 1); }
    else if (event.key === ',' || event.key === '<') { event.preventDefault(); bumpRotation(event.shiftKey ? -15 : -1); }
    else if (event.key === '.' || event.key === '>') { event.preventDefault(); bumpRotation(event.shiftKey ? 15 : 1); }
  });
  window.addEventListener('keyup', (event) => {
    if (event.code === 'Space') state.spaceDown = false;
  });
  window.addEventListener('blur', () => {
    state.spaceDown = false;
  });
  window.addEventListener('resize', () => {
    if (state.step === 'build') renderBuild();
  });

  window.addEventListener('dragenter', (event) => {
    if (partDragId || layerDragId || !hasFileDrag(event)) return;
    event.preventDefault();
    fileDragDepth += 1;
    setDropOverlay();
    els.dropOverlay.classList.remove('hidden');
  });
  window.addEventListener('dragover', (event) => {
    if (partDragId || layerDragId || !hasFileDrag(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    markFileCategory(event.target);
  });
  window.addEventListener('dragleave', (event) => {
    if (partDragId || layerDragId || !hasFileDrag(event)) return;
    fileDragDepth = Math.max(0, fileDragDepth - 1);
    if (fileDragDepth <= 0) {
      els.dropOverlay.classList.add('hidden');
      markFileCategory(null);
    }
  });
  window.addEventListener('drop', async (event) => {
    if (partDragId || layerDragId) return;
    if (!hasFileDrag(event)) return;
    event.preventDefault();
    fileDragDepth = 0;
    els.dropOverlay.classList.add('hidden');
    markFileCategory(null);
    const files = event.dataTransfer && event.dataTransfer.files ? Array.from(event.dataTransfer.files) : [];
    if (!files.length) return;
    await handleDroppedFiles(files, event.target);
  });
}

try {
  if (!M) throw new Error('The program files did not load.');
  if (!APP) {
    els.statusText.textContent = 'Open this program with Doll-like Image Manipulator - v1.0.bat.';
    state.categories = [M.defaultCategory()];
    renderAll();
  } else {
    wire();
    renderAll();
  }
  window.dlimTest = {
    getState: () => state,
    goTo: goTo,
    setBaseFromPath: setBaseFromPath,
    addPartsFromPaths: addPartsFromPaths,
    addCategory: addCategory,
    setCategoryExclusive: setCategoryExclusive,
    setExclusiveShown: setExclusiveShown,
    setUseOffset: setUseOffset,
    movePart: movePart,
    reorderLayer: reorderLayer,
    buildSetupObject: buildSetupObject,
    applySetupPayload: applySetupPayload,
    renderExport: renderExport
  };
  window.dlimReady = true;
} catch (error) {
  window.dlimErrors.push(String(error && error.stack ? error.stack : error));
}
