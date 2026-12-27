'use strict';

/*
 * Meme generator: a single page that runs entirely in the browser.
 *
 * Coordinates for every layer are in document pixels (the canvas's own
 * resolution). The canvas is drawn at full resolution, so what you see is
 * exactly what gets copied. Interactive bounding boxes are DOM elements laid
 * over the canvas and positioned by percentage, so they follow the canvas when
 * the page is resized.
 */

const $ = (sel, root = document) => root.querySelector(sel);

const canvas = $('#canvas');
const ctx = canvas.getContext('2d');
const stage = $('#stage');
const overlay = $('#overlay');
const layerList = $('#layer-list');
const templatesEl = $('#templates');

const MIN_SIZE = 10; // smallest box, in document pixels
const MIN_FONT = 4;

const FONTS = {
  impact: { label: 'Impact', css: "Impact, Haettenschweiler, 'Arial Narrow Bold', 'Anton', sans-serif", lineHeight: 1.1 },
  sans: { label: 'Sans-serif', css: "'Helvetica Neue', Helvetica, Arial, sans-serif", lineHeight: 1.2 },
  serif: { label: 'Serif', css: "Georgia, 'Times New Roman', serif", lineHeight: 1.2 },
  comic: { label: 'Comic', css: "'Comic Sans MS', 'Comic Neue', 'Chalkboard SE', cursive", lineHeight: 1.2 },
  mono: { label: 'Monospace', css: "'Courier New', Courier, monospace", lineHeight: 1.2 },
};

const TEXT_STYLES = {
  // Classic: uppercase white Impact with a black outline.
  classic: { font: 'impact', color: '#ffffff', outline: true, stroke: '#000000', strokeWidth: 12, upper: true, bold: false, align: 'center', valign: 'middle' },
  // Caption for "text above": plain black sans-serif.
  caption: { font: 'sans', color: '#000000', outline: false, stroke: '#ffffff', strokeWidth: 12, upper: false, bold: false, align: 'left', valign: 'middle' },
};

const state = {
  base: null,          // HTMLImageElement, or null for a blank canvas
  baseW: 800,
  baseH: 600,
  mode: 'topbottom',   // 'topbottom' | 'above'
  bandPct: 30,         // "text above" caption band height, as % of image height
  layers: [],          // render order: first = bottom, last = top
  selectedId: null,
};
let nextId = 1;

const padTop = () => (state.mode === 'above' ? Math.round((state.baseH * state.bandPct) / 100) : 0);
const docW = () => state.baseW;
const docH = () => state.baseH + padTop();
const getLayer = (id) => state.layers.find((l) => l.id === id);
const selectedLayer = () => getLayer(state.selectedId);

/* ------------------------------------------------------------------ */
/* Layers                                                              */
/* ------------------------------------------------------------------ */

function makeText(box, styleName, text) {
  return { id: nextId++, type: 'text', ...box, text, ...TEXT_STYLES[styleName] };
}

function makeImageLayer(img, name) {
  // Fit within half the document, centred on the image area.
  const W = docW(), H = state.baseH, pad = padTop();
  const s = Math.min(1, (W * 0.5) / img.naturalWidth, (H * 0.5) / img.naturalHeight);
  const w = Math.max(MIN_SIZE, img.naturalWidth * s);
  const h = Math.max(MIN_SIZE, img.naturalHeight * s);
  return { id: nextId++, type: 'image', name, img, x: (W - w) / 2, y: pad + (H - h) / 2, w, h, opacity: 100 };
}

function addLayer(layer) {
  state.layers.push(layer);
  state.selectedId = layer.id;
  layersChanged();
}

function removeLayer(id) {
  state.layers = state.layers.filter((l) => l.id !== id);
  if (state.selectedId === id) state.selectedId = null;
  layersChanged();
}

/**
 * Move a layer vertically when the document's layout changes. The caption band
 * [0, oldPad) maps to [0, newPad) and the image area maps to the new image area,
 * so a box stays where it was relative to the band or the picture.
 */
function remapLayer(l, { oldPad, newPad, oldW, newW, oldH, newH }) {
  const mapY = (y) => (oldPad > 0 && y < oldPad ? (y * newPad) / oldPad : newPad + ((y - oldPad) * newH) / oldH);
  const sx = newW / oldW;
  const top = mapY(l.y), bottom = mapY(l.y + l.h);
  if (l.type === 'image') {
    // Keep the overlay's aspect ratio; scale about its centre.
    const cx = (l.x + l.w / 2) * sx, cy = (top + bottom) / 2;
    const aspect = l.w / l.h;
    const s = Math.min(sx, newH / oldH);
    l.w = Math.max(MIN_SIZE, l.w * s);
    l.h = Math.max(MIN_SIZE, l.w / aspect);
    l.x = cx - l.w / 2;
    l.y = cy - l.h / 2;
  } else {
    l.x *= sx;
    l.w = Math.max(MIN_SIZE, l.w * sx);
    l.y = top;
    l.h = Math.max(MIN_SIZE, bottom - top);
  }
}

function changeLayout(mutate) {
  const before = { oldPad: padTop(), oldW: state.baseW, oldH: state.baseH };
  mutate();
  const dims = { ...before, newPad: padTop(), newW: state.baseW, newH: state.baseH };
  for (const l of state.layers) remapLayer(l, dims);
}

function applyPreset(mode) {
  changeLayout(() => { state.mode = mode; });
  state.layers = state.layers.filter((l) => l.type !== 'text');
  const W = state.baseW, H = state.baseH;
  const m = Math.round(Math.min(W, H) * 0.03);
  if (mode === 'topbottom') {
    const h = Math.round(H * 0.2);
    state.layers.push(makeText({ x: m, y: m, w: W - 2 * m, h }, 'classic', 'Top text'));
    state.layers.push(makeText({ x: m, y: H - m - h, w: W - 2 * m, h }, 'classic', 'Bottom text'));
    state.layers.at(-2).valign = 'top';
    state.layers.at(-1).valign = 'bottom';
  } else {
    const pad = padTop();
    const mx = Math.round(W * 0.04), my = Math.round(pad * 0.1);
    state.layers.push(makeText({ x: mx, y: my, w: W - 2 * mx, h: pad - 2 * my }, 'caption', 'When you finally write the caption above the image'));
  }
  state.selectedId = state.layers.at(-1).id;
  syncPresetUI();
  layersChanged();
}

function setBand(pct) {
  changeLayout(() => { state.bandPct = pct; });
  $('#band-out').textContent = `${pct}%`;
  requestRender();
}

function setBase(img) {
  changeLayout(() => {
    state.base = img;
    state.baseW = img ? img.naturalWidth : 800;
    state.baseH = img ? img.naturalHeight : 600;
  });
  syncPasteUI();
  requestRender();
}

/* ------------------------------------------------------------------ */
/* Rendering                                                           */
/* ------------------------------------------------------------------ */

let renderQueued = false;
function requestRender() {
  if (renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(() => {
    renderQueued = false;
    render();
  });
}

function render() {
  const W = docW(), H = docH(), pad = padTop();
  if (canvas.width !== W) canvas.width = W;
  if (canvas.height !== H) canvas.height = H;

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);
  if (state.base) ctx.drawImage(state.base, 0, pad, state.baseW, state.baseH);

  for (const l of state.layers) {
    if (l.type === 'text') drawText(ctx, l);
    else drawImageLayer(ctx, l);
  }
  syncOverlay();
}

function drawImageLayer(c, l) {
  c.save();
  c.globalAlpha = l.opacity / 100;
  c.drawImage(l.img, l.x, l.y, l.w, l.h);
  c.restore();
}

/** Outline width as % of font size; 0 when the outline is switched off. */
const outlineWidth = (l) => (l.outline ? l.strokeWidth : 0);

const fontString = (l, size) => `${l.bold ? 'bold ' : ''}${size}px ${FONTS[l.font].css}`;

/**
 * Greedy word wrap. Without breakWords, reports overflow as soon as a single
 * word is wider than maxW (so the caller can try a smaller size instead).
 */
function wrap(c, text, maxW, breakWords) {
  const lines = [];
  for (const para of text.split('\n')) {
    const words = para.split(/\s+/).filter(Boolean);
    let line = '';
    for (const word of words) {
      if (c.measureText(word).width > maxW) {
        if (!breakWords) return { lines, overflow: true };
        if (line) lines.push(line);
        line = '';
        for (const ch of word) {
          if (line && c.measureText(line + ch).width > maxW) {
            lines.push(line);
            line = ch;
          } else {
            line += ch;
          }
        }
        continue;
      }
      const test = line ? `${line} ${word}` : word;
      if (!line || c.measureText(test).width <= maxW) {
        line = test;
      } else {
        lines.push(line);
        line = word;
      }
    }
    lines.push(line);
  }
  return { lines, overflow: false };
}

/** Find the largest font size whose wrapped text fits inside the layer's box. */
function fitText(c, l, text) {
  const lh = FONTS[l.font].lineHeight;
  const sw = outlineWidth(l) / 100;
  const tryFit = (size, breakWords) => {
    c.font = fontString(l, size);
    const inset = (size * sw) / 2;
    const maxW = l.w - 2 * inset, maxH = l.h - 2 * inset;
    if (maxW <= 0 || maxH <= 0) return null;
    const res = wrap(c, text, maxW, breakWords);
    if (res.overflow || res.lines.length * size * lh > maxH) return null;
    return { size, lines: res.lines, inset };
  };

  let lo = MIN_FONT, hi = Math.max(MIN_FONT, Math.floor(l.h / lh));
  let best = null;
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    const res = tryFit(mid, false);
    if (res) { best = res; lo = mid + 1; } else { hi = mid - 1; }
  }
  if (!best) {
    // Box is too small for whole words: break words at the minimum size.
    c.font = fontString(l, MIN_FONT);
    const inset = (MIN_FONT * sw) / 2;
    best = { size: MIN_FONT, inset, lines: wrap(c, text, Math.max(1, l.w - 2 * inset), true).lines };
  }
  return best;
}

function drawText(c, l) {
  const text = l.upper ? l.text.toUpperCase() : l.text;
  if (!text.trim()) return;
  const { size, lines, inset } = fitText(c, l, text);
  const lineH = size * FONTS[l.font].lineHeight;
  const total = lines.length * lineH;

  c.save();
  c.font = fontString(l, size);
  c.textAlign = l.align;
  c.textBaseline = 'middle';
  c.lineJoin = 'round';
  c.miterLimit = 2;

  const x = l.align === 'left' ? l.x + inset : l.align === 'right' ? l.x + l.w - inset : l.x + l.w / 2;
  const top = l.valign === 'top' ? l.y + inset
    : l.valign === 'bottom' ? l.y + l.h - inset - total
    : l.y + (l.h - total) / 2;

  lines.forEach((line, i) => {
    const y = top + (i + 0.5) * lineH;
    if (outlineWidth(l) > 0) {
      c.lineWidth = (size * outlineWidth(l)) / 100;
      c.strokeStyle = l.stroke;
      c.strokeText(line, x, y);
    }
    c.fillStyle = l.color;
    c.fillText(line, x, y);
  });
  c.restore();
}

/* ------------------------------------------------------------------ */
/* Bounding boxes                                                      */
/* ------------------------------------------------------------------ */

const boxes = new Map(); // layer id -> element

function syncOverlay() {
  const W = docW(), H = docH();
  const live = new Set(state.layers.map((l) => l.id));
  for (const [id, boxEl] of boxes) {
    if (!live.has(id)) { boxEl.remove(); boxes.delete(id); }
  }
  state.layers.forEach((l, i) => {
    let boxEl = boxes.get(l.id);
    if (!boxEl) {
      boxEl = document.createElement('div');
      boxEl.className = 'box';
      boxEl.dataset.id = l.id;
      for (const corner of ['nw', 'ne', 'sw', 'se']) {
        const h = document.createElement('span');
        h.className = `h ${corner}`;
        h.dataset.corner = corner;
        boxEl.append(h);
      }
      overlay.append(boxEl);
      boxes.set(l.id, boxEl);
    }
    boxEl.style.left = `${(l.x / W) * 100}%`;
    boxEl.style.top = `${(l.y / H) * 100}%`;
    boxEl.style.width = `${(l.w / W) * 100}%`;
    boxEl.style.height = `${(l.h / H) * 100}%`;
    const selected = l.id === state.selectedId;
    boxEl.classList.toggle('selected', selected);
    // Stack like the layers, but keep the selected box on top so its handles stay reachable.
    boxEl.style.zIndex = selected ? state.layers.length + 1 : i + 1;
  });
}

let drag = null;

overlay.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  const boxEl = e.target.closest('.box');
  if (!boxEl) { select(null); return; }
  const l = getLayer(Number(boxEl.dataset.id));
  if (!l) return;
  select(l.id);
  const rect = canvas.getBoundingClientRect();
  drag = {
    l,
    corner: e.target.dataset.corner || null,
    startX: e.clientX,
    startY: e.clientY,
    scale: canvas.width / rect.width,
    start: { x: l.x, y: l.y, w: l.w, h: l.h },
  };
  boxEl.setPointerCapture(e.pointerId);
  e.preventDefault();
});

overlay.addEventListener('dblclick', (e) => {
  const boxEl = e.target.closest('.box');
  if (!boxEl) {
    const r = canvas.getBoundingClientRect();
    const s = canvas.width / r.width;
    addTextAt((e.clientX - r.left) * s, (e.clientY - r.top) * s);
    return;
  }
  const ed = layerList.querySelector(`.layer[data-id="${boxEl.dataset.id}"] .text-edit`);
  if (ed) selectAllIn(ed);
});

window.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const { l, corner, start: s, scale } = drag;
  const dx = (e.clientX - drag.startX) * scale;
  const dy = (e.clientY - drag.startY) * scale;
  // A few pixels of jitter still counts as a tap.
  if (!drag.moved && Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < 5) return;
  drag.moved = true;

  if (!corner) {
    l.x = s.x + dx;
    l.y = s.y + dy;
  } else {
    const west = corner.includes('w'), north = corner.includes('n');
    // The opposite corner stays put.
    const fixedX = west ? s.x + s.w : s.x;
    const fixedY = north ? s.y + s.h : s.y;
    let w = Math.max(MIN_SIZE, west ? s.w - dx : s.w + dx);
    let h = Math.max(MIN_SIZE, north ? s.h - dy : s.h + dy);
    const keepAspect = (l.type === 'image') !== e.shiftKey;
    if (keepAspect) {
      const aspect = s.w / s.h;
      if (w / s.w > h / s.h) h = w / aspect; else w = h * aspect;
      if (w < MIN_SIZE) { w = MIN_SIZE; h = w / aspect; }
      if (h < MIN_SIZE) { h = MIN_SIZE; w = h * aspect; }
    }
    l.w = w;
    l.h = h;
    l.x = west ? fixedX - w : fixedX;
    l.y = north ? fixedY - h : fixedY;
  }
  requestRender();
});

window.addEventListener('pointerup', () => {
  // Tapping a text box (without dragging it) puts the cursor in its editor.
  if (drag && !drag.moved && drag.l.type === 'text') {
    const ed = layerList.querySelector(`.layer[data-id="${drag.l.id}"] .text-edit`);
    if (ed) caretAtEnd(ed);
  }
  drag = null;
});
window.addEventListener('pointercancel', () => { drag = null; });

/* ------------------------------------------------------------------ */
/* Layer list                                                          */
/* ------------------------------------------------------------------ */

function select(id) {
  state.selectedId = id;
  for (const li of layerList.children) {
    li.classList.toggle('selected', Number(li.dataset.id) === id);
  }
  syncOverlay();
}

/** Call after adding, removing or reordering layers. */
function layersChanged() {
  buildLayerList();
  requestRender();
}

function buildLayerList() {
  layerList.replaceChildren(...[...state.layers].reverse().map(layerItem));
  select(state.selectedId);
}

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function bindInput(input, l, key, parse = (v) => v, event = 'input') {
  input.addEventListener(event, () => {
    l[key] = parse(input.type === 'checkbox' ? input.checked : input.value);
    requestRender();
  });
  return input;
}

function selectInput(l, key, options) {
  const s = el('select');
  for (const [value, label] of options) s.append(el('option', { value, textContent: label, selected: l[key] === value }));
  return bindInput(s, l, key, String, 'change');
}

function textProps(l) {
  const fontSel = selectInput(l, 'font', Object.entries(FONTS).map(([k, f]) => [k, f.label]));
  const color = bindInput(el('input', { type: 'color', value: l.color }), l, 'color');
  const stroke = bindInput(el('input', { type: 'color', value: l.stroke }), l, 'stroke');
  const strokeW = bindInput(el('input', { type: 'range', min: 1, max: 30, value: l.strokeWidth }), l, 'strokeWidth', Number);
  const outline = bindInput(el('input', { type: 'checkbox', checked: l.outline }), l, 'outline', Boolean, 'change');
  const syncOutline = () => { stroke.disabled = strokeW.disabled = !l.outline; };
  outline.addEventListener('change', syncOutline);
  syncOutline();
  const align = selectInput(l, 'align', [['left', 'Left'], ['center', 'Center'], ['right', 'Right']]);
  const valign = selectInput(l, 'valign', [['top', 'Top'], ['middle', 'Middle'], ['bottom', 'Bottom']]);
  const upper = bindInput(el('input', { type: 'checkbox', checked: l.upper }), l, 'upper', Boolean, 'change');
  const bold = bindInput(el('input', { type: 'checkbox', checked: l.bold }), l, 'bold', Boolean, 'change');

  return el('div', { className: 'props' },
    el('label', { textContent: 'Font' }), fontSel,
    el('label', { textContent: 'Fill' }), color,
    el('label', { textContent: 'Outline' }), el('div', { className: 'checks' },
      el('label', {}, outline, 'On'), stroke),
    el('label', { textContent: 'Outline width' }), strokeW,
    el('label', { textContent: 'Align' }), align,
    el('label', { textContent: 'Vertical' }), valign,
    el('span'), el('div', { className: 'checks' },
      el('label', {}, upper, 'Uppercase'),
      el('label', {}, bold, 'Bold')),
  );
}

function imageProps(l) {
  const opacity = bindInput(el('input', { type: 'range', min: 5, max: 100, value: l.opacity }), l, 'opacity', Number);
  return el('div', { className: 'props' }, el('label', { textContent: 'Opacity' }), opacity);
}

/*
 * Text layers are edited in a contenteditable element rather than a <textarea>:
 * Chrome on Android only lets keyboards such as Gboard insert images into rich
 * editable fields ("Chrome does not support image pasting here" otherwise).
 * It is kept plain text: formatting is blocked and inserted images are pulled
 * out and sent to the paste target instead.
 */
function textEditor(l) {
  const ed = el('div', { className: 'text-edit', contentEditable: 'true', spellcheck: true });
  ed.setAttribute('role', 'textbox');
  ed.setAttribute('aria-multiline', 'true');
  ed.dataset.placeholder = 'Type text…';
  ed.textContent = l.text;
  ed.classList.toggle('empty', !l.text);

  ed.addEventListener('beforeinput', (e) => {
    if (e.inputType.startsWith('format')) {
      e.preventDefault();
    } else if ((e.inputType === 'insertFromPaste' || e.inputType === 'insertFromDrop') && e.dataTransfer) {
      // Reached only when the paste/drop handlers didn't take it (e.g. a keyboard inserting content).
      e.preventDefault();
      const files = [...e.dataTransfer.files].filter((f) => f.type.startsWith('image/'));
      if (files.length) for (const f of files) useImageFile(f, pasteTarget());
      else insertPlainText(e.dataTransfer.getData('text/plain'));
    }
  });

  ed.addEventListener('input', () => {
    for (const img of ed.querySelectorAll('img')) {
      adoptInsertedImage(img.src);
      img.remove();
    }
    // Drop any other markup that slipped in, keeping only the text.
    if (ed.querySelector(':not(div, br, p, span)')) ed.textContent = ed.innerText;
    l.text = ed.innerText.replace(/\u00a0/g, ' ').replace(/\n$/, '');
    ed.classList.toggle('empty', !l.text);
    requestRender();
  });
  return ed;
}

function insertPlainText(text) {
  if (text) document.execCommand('insertText', false, text);
}

/** Focus an editor with the caret after its text, keeping the canvas in view. */
function caretAtEnd(ed) {
  ed.focus({ preventScroll: true });
  const range = document.createRange();
  range.selectNodeContents(ed);
  range.collapse(false);
  const sel = getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
}

function selectAllIn(ed) {
  ed.focus();
  const range = document.createRange();
  range.selectNodeContents(ed);
  const sel = getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
}

/** An <img> the browser put straight into an editor: use it if it's local data. */
async function adoptInsertedImage(src) {
  if (!/^(blob|data):/.test(src)) return; // remote URLs would taint the canvas
  try {
    const blob = await (await fetch(src)).blob();
    useImageFile(new File([blob], 'Pasted image', { type: blob.type }), pasteTarget());
  } catch {
    toast('Could not read the inserted image.');
  }
}

function layerItem(l) {
  const li = el('li', { className: 'layer' });
  li.dataset.id = l.id;

  const handle = el('span', { className: 'handle', textContent: '⠿', title: 'Drag to reorder' });
  handle.addEventListener('pointerdown', () => { li.draggable = true; });

  let body;
  if (l.type === 'text') {
    body = el('div', {}, textEditor(l), textProps(l));
  } else {
    const head = el('div', { className: 'img-head' },
      el('img', { src: l.img.src, alt: '' }),
      el('span', { textContent: l.name, title: l.name }));
    body = el('div', {}, head, imageProps(l));
  }

  const del = el('button', { type: 'button', className: 'del', textContent: '×', title: 'Delete layer' });
  del.addEventListener('click', (e) => { e.stopPropagation(); removeLayer(l.id); });

  const dup = el('button', { type: 'button', className: 'del', textContent: '⧉', title: 'Duplicate layer' });
  dup.addEventListener('click', (e) => { e.stopPropagation(); duplicateLayer(l); });

  li.append(handle, body, el('div', { className: 'actions' }, del, dup));
  li.addEventListener('pointerdown', () => { if (state.selectedId !== l.id) select(l.id); });
  li.addEventListener('focusin', () => { if (state.selectedId !== l.id) select(l.id); });

  li.addEventListener('dragstart', (e) => {
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(l.id));
    draggingItem = li;
    // Defer so the drag image is taken before the item fades.
    requestAnimationFrame(() => li.classList.add('dragging'));
  });
  li.addEventListener('dragend', () => {
    li.draggable = false;
    li.classList.remove('dragging');
    draggingItem = null;
    commitListOrder();
  });
  return li;
}

let draggingItem = null;
window.addEventListener('pointerup', () => {
  // A press on the handle that never became a drag.
  if (!draggingItem) for (const li of layerList.children) li.draggable = false;
});

layerList.addEventListener('dragover', (e) => {
  if (!draggingItem) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
  const after = [...layerList.children].find((li) => {
    if (li === draggingItem) return false;
    const r = li.getBoundingClientRect();
    return e.clientY < r.top + r.height / 2;
  });
  if (after) {
    if (after !== draggingItem.nextSibling) layerList.insertBefore(draggingItem, after);
  } else if (layerList.lastChild !== draggingItem) {
    layerList.append(draggingItem);
  }
});
layerList.addEventListener('drop', (e) => { if (draggingItem) e.preventDefault(); });

function commitListOrder() {
  // The list shows the top layer first; render order is bottom first.
  const ids = [...layerList.children].map((li) => Number(li.dataset.id)).reverse();
  state.layers = ids.map(getLayer).filter(Boolean);
  requestRender();
}

/* ------------------------------------------------------------------ */
/* Images: templates, files, paste, drop (all local, nothing uploaded) */
/* ------------------------------------------------------------------ */

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not read that image.'));
    img.src = src;
  });
}

// With no base image yet, anything pasted or dropped becomes the base.
const pasteTarget = () => (state.base ? $('input[name="paste-target"]:checked').value : 'base');

function syncPasteUI() {
  $('#paste-target').hidden = !state.base;
}

async function useImageFile(file, target) {
  try {
    const img = await loadImage(URL.createObjectURL(file));
    if (target === 'base') {
      setBase(img);
      markTemplate(null);
    } else {
      addLayer(makeImageLayer(img, file.name || 'Pasted image'));
    }
  } catch (err) {
    toast(err.message);
  }
}

async function useTemplate(t, button) {
  try {
    setBase(await loadImage(`images/${encodeURIComponent(t.file)}`));
    markTemplate(button);
  } catch (err) {
    toast(`Could not load “${t.name}”.`);
  }
}

function markTemplate(button) {
  for (const b of templatesEl.children) b.classList.toggle('active', b === button);
}

async function loadTemplates() {
  let list = [];
  try {
    const res = await fetch('templates.json', { cache: 'no-cache' });
    if (res.ok) list = await res.json();
  } catch {
    /* opened without the build step or from file://; fall back to a blank canvas */
  }
  const blank = el('button', { type: 'button', className: 'template', title: 'Blank canvas' },
    el('span', { className: 'blank-thumb' }),
    el('span', { textContent: 'Blank' }));
  blank.addEventListener('click', () => { setBase(null); markTemplate(blank); });
  templatesEl.append(blank);

  for (const t of list) {
    const b = el('button', { type: 'button', className: 'template', title: t.name },
      el('img', { src: `images/${encodeURIComponent(t.file)}`, alt: '', loading: 'lazy' }),
      el('span', { textContent: t.name }));
    b.addEventListener('click', () => useTemplate(t, b));
    templatesEl.append(b);
  }
  return list;
}

$('#base-file').addEventListener('change', (e) => {
  const [file] = e.target.files;
  if (file) useImageFile(file, 'base');
  e.target.value = '';
});

$('#layer-file').addEventListener('change', (e) => {
  for (const file of e.target.files) useImageFile(file, 'overlay');
  e.target.value = '';
});

document.addEventListener('paste', (e) => {
  const data = e.clipboardData;
  if (!data) return;
  const files = [...data.items].filter((i) => i.kind === 'file' && i.type.startsWith('image/')).map((i) => i.getAsFile()).filter(Boolean);
  if (!files.length) {
    // Text into a layer's editor: insert it as plain text, never formatted HTML.
    if (e.target.closest?.('.text-edit')) {
      e.preventDefault();
      insertPlainText(data.getData('text/plain'));
    }
    return;
  }
  // Image data wins, even inside a text field (e.g. Gboard's clipboard image chip on Android).
  e.preventDefault();
  for (const f of files) useImageFile(f, pasteTarget());
});

// Phones have no Ctrl+V outside a text field, so offer a button that reads the clipboard.
$('#paste-btn').addEventListener('click', async () => {
  if (!navigator.clipboard?.read) {
    toast('This browser can’t read images from the clipboard. Use Open image… instead.');
    return;
  }
  try {
    for (const item of await navigator.clipboard.read()) {
      const type = item.types.find((t) => t.startsWith('image/'));
      if (!type) continue;
      const blob = await item.getType(type);
      useImageFile(new File([blob], 'Pasted image', { type }), pasteTarget());
      return;
    }
    toast('No image on the clipboard.');
  } catch (err) {
    toast(err.name === 'NotAllowedError' ? 'Clipboard access was blocked.' : `Paste failed: ${err.message}`);
  }
});

const hasFiles = (e) => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
window.addEventListener('dragover', (e) => {
  if (!hasFiles(e)) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = 'copy';
  stage.classList.add('drop-hover');
});
window.addEventListener('dragleave', (e) => {
  if (!e.relatedTarget) stage.classList.remove('drop-hover');
});
window.addEventListener('drop', (e) => {
  stage.classList.remove('drop-hover');
  if (!hasFiles(e)) return;
  e.preventDefault();
  for (const f of e.dataTransfer.files) if (f.type.startsWith('image/')) useImageFile(f, pasteTarget());
});

/* ------------------------------------------------------------------ */
/* Controls                                                            */
/* ------------------------------------------------------------------ */

function syncPresetUI() {
  for (const b of $('#presets').children) b.classList.toggle('active', b.dataset.mode === state.mode);
  $('#band-row').hidden = state.mode !== 'above';
}

$('#presets').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-mode]');
  if (b) applyPreset(b.dataset.mode);
});

$('#band').addEventListener('input', (e) => setBand(Number(e.target.value)));

/** Add a text box centred on (cx, cy), or on the image when no point is given. */
function addTextAt(cx, cy) {
  const W = docW(), H = state.baseH, pad = padTop();
  const w = W * 0.8, h = H * 0.2;
  cx ??= W / 2;
  cy ??= pad + H / 2;
  const style = state.mode === 'above' && cy < pad ? 'caption' : 'classic';
  const clamp = (v, max) => Math.min(Math.max(v, 0), Math.max(0, max));
  const x = clamp(cx - w / 2, W - w), y = clamp(cy - h / 2, docH() - h);
  addLayer(makeText({ x, y, w, h }, style, 'New text'));
  const ed = layerList.querySelector('.layer.selected .text-edit');
  if (ed) selectAllIn(ed);
}

function duplicateLayer(l) {
  const offset = Math.round(Math.min(docW(), docH()) * 0.03);
  const copy = { ...l, id: nextId++, x: l.x + offset, y: l.y + offset };
  const i = state.layers.indexOf(l);
  state.layers.splice(i + 1, 0, copy);
  state.selectedId = copy.id;
  layersChanged();
}

$('#add-text').addEventListener('click', () => addTextAt());

document.addEventListener('keydown', (e) => {
  if (e.target.closest?.('input, textarea, select, [contenteditable]')) return;
  const l = selectedLayer();
  if (!l) return;
  const step = e.shiftKey ? 10 : 1;
  const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
  if (moves[e.key]) {
    l.x += moves[e.key][0];
    l.y += moves[e.key][1];
    requestRender();
    e.preventDefault();
  } else if (e.key === 'Delete' || e.key === 'Backspace') {
    removeLayer(l.id);
    e.preventDefault();
  } else if (e.key === 'Escape') {
    select(null);
  }
});

/* ------------------------------------------------------------------ */
/* Copy                                                                */
/* ------------------------------------------------------------------ */

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2500);
}

$('#copy-btn').addEventListener('click', async () => {
  render(); // flush any pending frame so the copy matches the screen
  const blob = new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Export failed'))), 'image/png'));
  try {
    if (!window.ClipboardItem || !navigator.clipboard?.write) throw new Error('Clipboard images are not supported in this browser');
    // Passing the promise (not the awaited blob) keeps Safari's user-gesture requirement happy.
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    toast('Meme copied to clipboard');
  } catch (err) {
    toast(`Copy failed: ${err.message}`);
  }
});

/* ------------------------------------------------------------------ */
/* Theme: follows the system unless the user picks one                 */
/* ------------------------------------------------------------------ */

const THEMES = ['auto', 'light', 'dark'];
const THEME_LABELS = { auto: '◐ Auto', light: '☀ Light', dark: '☾ Dark' };

function applyTheme(theme) {
  if (theme === 'auto') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
  const b = $('#theme-btn');
  b.textContent = THEME_LABELS[theme];
  b.title = `Theme: ${theme} (click to change)`;
}

let theme = localStorage.getItem('theme');
if (!THEMES.includes(theme)) theme = 'auto';
applyTheme(theme);
$('#theme-btn').addEventListener('click', () => {
  theme = THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length];
  localStorage.setItem('theme', theme);
  applyTheme(theme);
});

/* ------------------------------------------------------------------ */
/* Start                                                               */
/* ------------------------------------------------------------------ */

(async function init() {
  syncPresetUI();
  syncPasteUI();
  await loadTemplates();
  markTemplate(templatesEl.firstElementChild); // start on the blank canvas
  applyPreset('topbottom');
})();
