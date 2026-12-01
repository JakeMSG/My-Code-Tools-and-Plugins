'use strict';

(function (root) {
  const SCALE_MIN = 10;
  const SCALE_MAX = 800;
  const DEFAULT_CATEGORY_ID = 'cat-default';

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function clampScale(value) {
    return clamp(Math.round(Number(value) || 100), SCALE_MIN, SCALE_MAX);
  }

  function clampOpacity(value) {
    if (value == null || value === '') return 100;
    const n = Math.round(Number(value));
    if (!Number.isFinite(n)) return 100;
    return clamp(n, 0, 100);
  }

  function wrapDeg(value) {
    const n = Math.round(Number(value) || 0);
    if (!Number.isFinite(n)) return 0;
    let d = ((n + 180) % 360 + 360) % 360 - 180;
    if (d === -180) return 180;
    return d;
  }

  function defaultCategory() {
    return {
      id: DEFAULT_CATEGORY_ID,
      name: 'Default',
      isDefault: true,
      exclusive: false,
      useOffset: false,
      x: 0,
      y: 0,
      scale: 100,
      rotation: 0
    };
  }

  function placementOf(item, category) {
    const use = !!(category && category.useOffset && item && item.kind !== 'base');
    const x = (Number(item.x) || 0) + (use ? Number(category.x) || 0 : 0);
    const y = (Number(item.y) || 0) + (use ? Number(category.y) || 0 : 0);
    const partScale = (Number(item.scale) || 100) / 100;
    const catScale = use ? (Number(category.scale) || 100) / 100 : 1;
    const w = Number(item.width) || 1;
    const h = Number(item.height) || 1;
    const partRotation = Number(item.rotation) || 0;
    const catRotation = use ? (Number(category.rotation) || 0) : 0;
    return {
      x: x,
      y: y,
      scale: partScale * catScale,
      rotation: wrapDeg(partRotation + catRotation),
      w: w,
      h: h,
      cx: x + w / 2,
      cy: y + h / 2
    };
  }

  function cornersOf(placement) {
    const hw = (placement.w * placement.scale) / 2;
    const hh = (placement.h * placement.scale) / 2;
    const rad = placement.rotation * Math.PI / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    return [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(function (pair) {
      return {
        x: placement.cx + pair[0] * cos - pair[1] * sin,
        y: placement.cy + pair[0] * sin + pair[1] * cos
      };
    });
  }

  function hitTest(point, placement) {
    const dx = point.x - placement.cx;
    const dy = point.y - placement.cy;
    const rad = -placement.rotation * Math.PI / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const lx = dx * cos - dy * sin;
    const ly = dx * sin + dy * cos;
    const hw = (placement.w * placement.scale) / 2;
    const hh = (placement.h * placement.scale) / 2;
    return Math.abs(lx) <= hw && Math.abs(ly) <= hh;
  }

  function outputFrame(base) {
    return {
      x: 0,
      y: 0,
      w: Math.max(1, Math.round(Number(base && base.width) || 1)),
      h: Math.max(1, Math.round(Number(base && base.height) || 1))
    };
  }

  function normalizeLayer(order, ids) {
    const allowed = new Set(ids);
    const next = [];
    (order || []).forEach(function (id) {
      const key = String(id);
      if (allowed.has(key) && next.indexOf(key) < 0) next.push(key);
    });
    ids.forEach(function (id) {
      if (next.indexOf(id) < 0) next.push(id);
    });
    return next;
  }

  function takeLayerSlot(order, previousId, nextId) {
    const list = (order || []).slice();
    if (!nextId) return list;
    if (!previousId) {
      if (list.indexOf(nextId) >= 0) return list;
      list.push(nextId);
      return list;
    }
    const next = list.filter(function (id) { return id !== nextId; });
    const at = next.indexOf(previousId);
    if (at < 0) {
      if (list.indexOf(nextId) >= 0) return list;
      next.push(nextId);
      return next;
    }
    next.splice(at, 0, nextId);
    return next;
  }

  function reconcileInPlace(parts, categories) {
    (categories || []).forEach(function (cat) {
      if (!cat || !cat.exclusive) return;
      let kept = false;
      parts.forEach(function (part) {
        if (part.categoryId !== cat.id || !part.shown) return;
        if (kept) part.shown = false;
        else kept = true;
      });
    });
  }

  function shownAfterAssign(wasShown, category, otherParts) {
    if (!category || !category.exclusive) return !!wasShown;
    const otherShown = (otherParts || []).some(function (part) { return part.shown; });
    if (otherShown) return false;
    return !!wasShown;
  }

  function stemName(name) {
    const stem = String(name || 'Picture').replace(/\.[^.]+$/, '').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').trim();
    return stem || 'Picture';
  }

  function suggestDollStem(baseName, categories, parts) {
    const base = stemName(baseName).slice(0, 60);
    const bits = [];
    (categories || []).forEach(function (cat) {
      if (!cat.exclusive) return;
      const shown = (parts || []).find(function (part) {
        return part.categoryId === cat.id && part.shown;
      });
      if (!shown) return;
      const piece = stemName(shown.name).slice(0, 40);
      if (piece) bits.push(piece);
    });
    let suffix = bits.length ? '_Doll_' + bits.join('_') : '_Doll';
    if ((base + suffix).length > 120) suffix = '_Doll';
    return base + suffix;
  }

  function normalizeCategory(raw) {
    const source = raw || {};
    const isDefault = !!source.isDefault || source.id === DEFAULT_CATEGORY_ID;
    let name = String(source.name || '').trim();
    if (!name) name = isDefault ? 'Default' : 'Category';
    if (name.length > 60) name = name.slice(0, 60);
    const id = String(source.id || (isDefault ? DEFAULT_CATEGORY_ID : '')).trim();
    return {
      id: id,
      name: name,
      isDefault: isDefault,
      exclusive: !!source.exclusive,
      useOffset: !!source.useOffset,
      x: Math.round(Number(source.x) || 0),
      y: Math.round(Number(source.y) || 0),
      scale: clampScale(source.scale == null ? 100 : source.scale),
      rotation: wrapDeg(source.rotation)
    };
  }

  function normalizeSetup(data) {
    if (!data || typeof data !== 'object') throw new Error('That setup file could not be read.');
    if (data.format !== 'dlim-setup') throw new Error('That file is not a Doll setup.');
    if (data.version && Number(data.version) !== 1) {
      throw new Error('That setup was made with a newer version of this program.');
    }
    const baseIn = data.base || {};
    const basePath = String(baseIn.path || '').trim();
    if (!basePath) throw new Error('That setup does not name a Base picture.');

    let categories = Array.isArray(data.categories) ? data.categories.map(normalizeCategory) : [];
    const seenCat = new Set();
    categories = categories.filter(function (cat) {
      if (!cat.id || seenCat.has(cat.id)) return false;
      seenCat.add(cat.id);
      return true;
    });
    let defaultCat = null;
    categories.forEach(function (cat) {
      if (cat.isDefault && !defaultCat) defaultCat = cat;
    });
    if (!defaultCat) {
      defaultCat = defaultCategory();
      categories.unshift(defaultCat);
    } else {
      defaultCat.isDefault = true;
      categories = [defaultCat].concat(categories.filter(function (cat) { return cat !== defaultCat; }));
    }
    categories.forEach(function (cat) {
      if (cat !== defaultCat) cat.isDefault = false;
    });

    const catIds = new Set(categories.map(function (cat) { return cat.id; }));
    const parts = [];
    const seenPart = new Set();
    (Array.isArray(data.parts) ? data.parts : []).forEach(function (raw) {
      const source = raw || {};
      const filePath = String(source.path || '').trim();
      const id = String(source.id || '').trim();
      if (!filePath || !id || id === 'base' || seenPart.has(id)) return;
      seenPart.add(id);
      parts.push({
        id: id,
        path: filePath,
        name: String(source.name || '').trim(),
        categoryId: catIds.has(source.categoryId) ? source.categoryId : defaultCat.id,
        x: Math.round(Number(source.x) || 0),
        y: Math.round(Number(source.y) || 0),
        scale: clampScale(source.scale == null ? 100 : source.scale),
        rotation: wrapDeg(source.rotation),
        opacity: clampOpacity(source.opacity),
        applyOpacity: !!source.applyOpacity,
        shown: source.shown !== false
      });
    });

    reconcileInPlace(parts, categories);
    return {
      base: {
        path: basePath,
        x: Math.round(Number(baseIn.x) || 0),
        y: Math.round(Number(baseIn.y) || 0),
        scale: clampScale(baseIn.scale == null ? 100 : baseIn.scale),
        rotation: wrapDeg(baseIn.rotation),
        opacity: clampOpacity(baseIn.opacity),
        applyOpacity: !!baseIn.applyOpacity
      },
      categories: categories,
      parts: parts,
      layerOrder: normalizeLayer(
        Array.isArray(data.layerOrder) ? data.layerOrder.map(String) : [],
        ['base'].concat(parts.map(function (part) { return part.id; }))
      )
    };
  }

  root.DlModel = {
    SCALE_MIN: SCALE_MIN,
    SCALE_MAX: SCALE_MAX,
    DEFAULT_CATEGORY_ID: DEFAULT_CATEGORY_ID,
    clamp: clamp,
    clampScale: clampScale,
    clampOpacity: clampOpacity,
    wrapDeg: wrapDeg,
    defaultCategory: defaultCategory,
    placementOf: placementOf,
    cornersOf: cornersOf,
    hitTest: hitTest,
    outputFrame: outputFrame,
    normalizeLayer: normalizeLayer,
    takeLayerSlot: takeLayerSlot,
    reconcileInPlace: reconcileInPlace,
    shownAfterAssign: shownAfterAssign,
    suggestDollStem: suggestDollStem,
    normalizeSetup: normalizeSetup
  };
})(typeof window !== 'undefined' ? window : globalThis);
