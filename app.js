const viewport = document.getElementById("viewport");
const isoScene = document.getElementById("isoScene");
const figuresLayer = document.getElementById("figuresLayer");

const addFigureBtn = document.getElementById("addFigureBtn");
const duplicateFigureBtn = document.getElementById("duplicateFigureBtn");
const deleteFigureBtn = document.getElementById("deleteFigureBtn");
const resetBtn = document.getElementById("resetBtn");

const saveSceneBtn = document.getElementById("saveSceneBtn");
const loadSceneBtn = document.getElementById("loadSceneBtn");
const exportSceneBtn = document.getElementById("exportSceneBtn");
const importSceneBtn = document.getElementById("importSceneBtn");

const zoomInBtn = document.getElementById("zoomInBtn");
const zoomOutBtn = document.getElementById("zoomOutBtn");
const centerViewBtn = document.getElementById("centerViewBtn");

const rotateLeftBtn = document.getElementById("rotateLeftBtn");
const rotateRightBtn = document.getElementById("rotateRightBtn");
const mobileRotateLeftBtn = document.getElementById("mobileRotateLeftBtn");
const mobileRotateRightBtn = document.getElementById("mobileRotateRightBtn");

const renameFigureBtn = document.getElementById("renameFigureBtn");
const clearFigureLabelBtn = document.getElementById("clearFigureLabelBtn");
const mobileRenameFigureBtn = document.getElementById("mobileRenameFigureBtn");

const mobileAddBtn = document.getElementById("mobileAddBtn");
const mobileDeleteBtn = document.getElementById("mobileDeleteBtn");

const colorButtons = document.querySelectorAll(".color-btn");
const figureTemplate = document.getElementById("figureTemplate");
const sceneFileInput = document.getElementById("sceneFileInput");

const figureCountEl = document.getElementById("figureCount");
const selectedFigureLabelEl = document.getElementById("selectedFigureLabel");
const selectedNameLabelEl = document.getElementById("selectedNameLabel");
const selectedAngleLabelEl = document.getElementById("selectedAngleLabel");
const zoomLabelEl = document.getElementById("zoomLabel");

const activeColorDot = document.getElementById("activeColorDot");
const mobileActiveColorDot = document.getElementById("mobileActiveColorDot");

const fieldDirection = document.getElementById("fieldDirection");

const STORAGE_KEY = "iso_figures_scene_v4";
const DIRECTION_KEY = "field_direction";

const state = {
  figures: [],
  nextId: 1,
  selectedColor: "#e74c3c",
  selectedFigureId: null,
  scale: 1,
  minScale: 0.45,
  maxScale: 2.2,
  panX: 0,
  panY: 0,
  isPanning: false,
  panPointerId: null,
  panStartClientX: 0,
  panStartClientY: 0,
  panStartX: 0,
  panStartY: 0,
  dragFigureId: null,
  dragPointerId: null,
  pinch: {
    active: false,
    pointerA: null,
    pointerB: null,
    startDistance: 0,
    startScale: 1,
    startPanX: 0,
    startPanY: 0,
    startCenterX: 0,
    startCenterY: 0
  }
};

const activePointers = new Map();
let autosaveTimer = null;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function normalizeAngle(angle) {
  let result = angle % 360;
  if (result < 0) result += 360;
  return result;
}

function distanceBetween(a, b) {
  return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
}

function midpointBetween(a, b) {
  return {
    x: (a.clientX + b.clientX) / 2,
    y: (a.clientY + b.clientY) / 2
  };
}

function sanitizeLabel(value) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 32);
}

function fallbackLabel(figure) {
  return `Фігура ${figure.id}`;
}

function getFigureDisplayLabel(figure) {
  const clean = sanitizeLabel(figure.label);
  return clean || fallbackLabel(figure);
}

function updateSceneTransform() {
  isoScene.style.transform =
    `translate(calc(-50% + ${state.panX}px), calc(-50% + ${state.panY}px)) scale(${state.scale})`;
  updateZoomLabel();
}

function updateZoomLabel() {
  if (zoomLabelEl) {
    zoomLabelEl.textContent = `${Math.round(state.scale * 100)}%`;
  }
}

function updateFigureCount() {
  if (figureCountEl) {
    figureCountEl.textContent = String(state.figures.length);
  }
}

function updateSelectedLabel() {
  if (!selectedFigureLabelEl) return;
  selectedFigureLabelEl.textContent = state.selectedFigureId ? `ID ${state.selectedFigureId}` : "нема";
}

function updateSelectedNameLabel() {
  if (!selectedNameLabelEl) return;

  if (!state.selectedFigureId) {
    selectedNameLabelEl.textContent = "—";
    return;
  }

  const figure = findFigureById(state.selectedFigureId);
  selectedNameLabelEl.textContent = figure ? getFigureDisplayLabel(figure) : "—";
}

function updateSelectedAngleLabel() {
  if (!selectedAngleLabelEl) return;

  if (!state.selectedFigureId) {
    selectedAngleLabelEl.textContent = "0°";
    return;
  }

  const figure = findFigureById(state.selectedFigureId);
  selectedAngleLabelEl.textContent = figure ? `${normalizeAngle(figure.angle || 0)}°` : "0°";
}

function updateActiveColorDots() {
  if (activeColorDot) activeColorDot.style.background = state.selectedColor;
  if (mobileActiveColorDot) mobileActiveColorDot.style.background = state.selectedColor;
}

function syncPaletteActiveState(color) {
  colorButtons.forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.color === color);
  });
}

function scenePointFromClient(clientX, clientY) {
  const viewportRect = viewport.getBoundingClientRect();
  const sceneCenterX = viewportRect.left + viewportRect.width / 2 + state.panX;
  const sceneCenterY = viewportRect.top + viewportRect.height / 2 + state.panY;

  return {
    x: (clientX - sceneCenterX) / state.scale + isoScene.offsetWidth / 2,
    y: (clientY - sceneCenterY) / state.scale + isoScene.offsetHeight / 2
  };
}

function getFloorBounds() {
  const sceneW = isoScene.offsetWidth;
  const sceneH = isoScene.offsetHeight;

  return {
    left: sceneW * 0.16,
    right: sceneW * 0.84,
    top: sceneH * 0.14,
    bottom: sceneH * 0.86
  };
}

function clampFigureToFloor(x, y) {
  const bounds = getFloorBounds();

  return {
    x: clamp(x, bounds.left, bounds.right),
    y: clamp(y, bounds.top, bounds.bottom)
  };
}

function sortFiguresByDepth() {
  const figures = [...figuresLayer.querySelectorAll(".figure")];

  figures.sort((a, b) => Number(a.dataset.y || 0) - Number(b.dataset.y || 0));

  figures.forEach((el, index) => {
    el.style.zIndex = String(10 + index);
  });
}

function findFigureById(id) {
  return state.figures.find((item) => item.id === id) || null;
}

function applyFigureStyles(node, figure) {
  node.dataset.id = String(figure.id);
  node.dataset.x = String(figure.x);
  node.dataset.y = String(figure.y);

  node.style.left = `${figure.x}px`;
  node.style.top = `${figure.y}px`;
  node.style.setProperty("--figure-color", figure.color);
  node.classList.toggle("selected", figure.id === state.selectedFigureId);

  const faceArrow = node.querySelector(".figure-face-arrow");
  if (faceArrow) {
    faceArrow.style.setProperty("--face-angle", `${normalizeAngle(figure.angle || 0)}deg`);
  }

  const labelEl = node.querySelector(".figure-label");
  if (labelEl) {
    labelEl.textContent = getFigureDisplayLabel(figure);
  }
}

function createFigureElement(figure) {
  const node = figureTemplate.content.firstElementChild.cloneNode(true);
  applyFigureStyles(node, figure);
  node.addEventListener("pointerdown", onFigurePointerDown);
  return node;
}

function renderFigure(figure) {
  const existing = figuresLayer.querySelector(`.figure[data-id="${figure.id}"]`);
  if (!existing) return;
  applyFigureStyles(existing, figure);
}

function renderAllFigures() {
  figuresLayer.innerHTML = "";

  state.figures.forEach((figure) => {
    figuresLayer.appendChild(createFigureElement(figure));
  });

  sortFiguresByDepth();
  updateFigureCount();
  updateSelectedLabel();
  updateSelectedNameLabel();
  updateSelectedAngleLabel();
}

function selectFigure(id) {
  state.selectedFigureId = id;

  document.querySelectorAll(".figure").forEach((el) => {
    el.classList.toggle("selected", Number(el.dataset.id) === id);
  });

  updateSelectedLabel();
  updateSelectedNameLabel();
  updateSelectedAngleLabel();
  autoSaveScene();
}

function clearSelection() {
  state.selectedFigureId = null;

  document.querySelectorAll(".figure").forEach((el) => {
    el.classList.remove("selected");
  });

  updateSelectedLabel();
  updateSelectedNameLabel();
  updateSelectedAngleLabel();
  autoSaveScene();
}

function addFigure(x, y, color = state.selectedColor, shouldSelect = true) {
  const clamped = clampFigureToFloor(x, y);

  const figure = {
    id: state.nextId++,
    x: clamped.x,
    y: clamped.y,
    color,
    angle: 0,
    label: ""
  };

  state.figures.push(figure);
  figuresLayer.appendChild(createFigureElement(figure));

  sortFiguresByDepth();
  updateFigureCount();

  if (shouldSelect) selectFigure(figure.id);

  autoSaveScene();
}

function addFigureAtCenter() {
  const sceneW = isoScene.offsetWidth;
  const sceneH = isoScene.offsetHeight;

  addFigure(
    sceneW / 2 + (Math.random() - 0.5) * 120,
    sceneH / 2 + 40 + (Math.random() - 0.5) * 80,
    state.selectedColor,
    true
  );
}

function deleteSelectedFigure() {
  if (!state.selectedFigureId) return;

  const id = state.selectedFigureId;
  state.figures = state.figures.filter((item) => item.id !== id);

  const el = figuresLayer.querySelector(`.figure[data-id="${id}"]`);
  if (el) el.remove();

  state.selectedFigureId = null;

  updateFigureCount();
  updateSelectedLabel();
  updateSelectedNameLabel();
  updateSelectedAngleLabel();
  sortFiguresByDepth();
  autoSaveScene();
}

function duplicateSelectedFigure() {
  if (!state.selectedFigureId) return;

  const original = findFigureById(state.selectedFigureId);
  if (!original) return;

  const clamped = clampFigureToFloor(original.x + 28, original.y + 28);

  const figure = {
    id: state.nextId++,
    x: clamped.x,
    y: clamped.y,
    color: original.color,
    angle: original.angle || 0,
    label: original.label || ""
  };

  state.figures.push(figure);
  figuresLayer.appendChild(createFigureElement(figure));

  sortFiguresByDepth();
  updateFigureCount();
  selectFigure(figure.id);
  autoSaveScene();
}

function resetScene() {
  state.figures = [];
  state.nextId = 1;
  state.selectedFigureId = null;
  state.scale = 1;
  state.panX = 0;
  state.panY = 0;

  figuresLayer.innerHTML = "";

  updateSceneTransform();
  updateFigureCount();
  updateSelectedLabel();
  updateSelectedNameLabel();
  updateSelectedAngleLabel();
  autoSaveScene();
}

function setActiveColor(color) {
  state.selectedColor = color;

  syncPaletteActiveState(color);
  updateActiveColorDots();

  if (state.selectedFigureId) {
    const figure = findFigureById(state.selectedFigureId);

    if (figure) {
      figure.color = color;
      renderFigure(figure);
    }
  }

  autoSaveScene();
}

function rotateSelectedFigure(delta) {
  if (!state.selectedFigureId) return;

  const figure = findFigureById(state.selectedFigureId);
  if (!figure) return;

  figure.angle = normalizeAngle((figure.angle || 0) + delta);

  renderFigure(figure);
  updateSelectedAngleLabel();
  autoSaveScene();
}

function renameSelectedFigure() {
  if (!state.selectedFigureId) return;

  const figure = findFigureById(state.selectedFigureId);
  if (!figure) return;

  const nextValue = prompt("Введи підпис для фігури", sanitizeLabel(figure.label) || "");
  if (nextValue === null) return;

  figure.label = sanitizeLabel(nextValue);

  renderFigure(figure);
  updateSelectedNameLabel();
  autoSaveScene();
}

function clearSelectedFigureLabel() {
  if (!state.selectedFigureId) return;

  const figure = findFigureById(state.selectedFigureId);
  if (!figure) return;

  figure.label = "";

  renderFigure(figure);
  updateSelectedNameLabel();
  autoSaveScene();
}

function startFigureDrag(figureId, pointerId) {
  state.dragFigureId = figureId;
  state.dragPointerId = pointerId;
}

function stopFigureDrag() {
  const activeFigureEl = figuresLayer.querySelector(`.figure[data-id="${state.dragFigureId}"]`);

  if (activeFigureEl) {
    activeFigureEl.classList.remove("dragging");
  }

  if (state.dragFigureId !== null) autoSaveScene();

  state.dragFigureId = null;
  state.dragPointerId = null;

  sortFiguresByDepth();
}

function startPan(pointerId, clientX, clientY) {
  state.isPanning = true;
  state.panPointerId = pointerId;
  state.panStartClientX = clientX;
  state.panStartClientY = clientY;
  state.panStartX = state.panX;
  state.panStartY = state.panY;

  viewport.classList.add("dragging-pan");
}

function stopPan() {
  if (state.isPanning) autoSaveScene();

  state.isPanning = false;
  state.panPointerId = null;

  viewport.classList.remove("dragging-pan");
}

function beginPinchIfPossible() {
  if (activePointers.size < 2) return;

  const points = [...activePointers.values()];
  const a = points[0];
  const b = points[1];

  state.pinch.active = true;
  state.pinch.pointerA = a.pointerId;
  state.pinch.pointerB = b.pointerId;
  state.pinch.startDistance = distanceBetween(a, b);
  state.pinch.startScale = state.scale;
  state.pinch.startPanX = state.panX;
  state.pinch.startPanY = state.panY;

  const center = midpointBetween(a, b);
  state.pinch.startCenterX = center.x;
  state.pinch.startCenterY = center.y;

  stopPan();
  stopFigureDrag();
}

function updatePinch() {
  if (!state.pinch.active) return;

  const a = activePointers.get(state.pinch.pointerA);
  const b = activePointers.get(state.pinch.pointerB);

  if (!a || !b) {
    state.pinch.active = false;
    return;
  }

  const ratio = distanceBetween(a, b) / state.pinch.startDistance;

  state.scale = clamp(state.pinch.startScale * ratio, state.minScale, state.maxScale);

  const center = midpointBetween(a, b);

  state.panX = state.pinch.startPanX + (center.x - state.pinch.startCenterX);
  state.panY = state.pinch.startPanY + (center.y - state.pinch.startCenterY);

  updateSceneTransform();
}

function zoomAtClientPoint(multiplier, clientX, clientY) {
  const oldScale = state.scale;
  const newScale = clamp(oldScale * multiplier, state.minScale, state.maxScale);

  if (newScale === oldScale) return;

  const viewportRect = viewport.getBoundingClientRect();

  const beforeX = (clientX - viewportRect.left - viewportRect.width / 2 - state.panX) / oldScale;
  const beforeY = (clientY - viewportRect.top - viewportRect.height / 2 - state.panY) / oldScale;

  state.scale = newScale;
  state.panX = clientX - viewportRect.left - viewportRect.width / 2 - beforeX * newScale;
  state.panY = clientY - viewportRect.top - viewportRect.height / 2 - beforeY * newScale;

  updateSceneTransform();
  autoSaveScene();
}

function centerView() {
  state.scale = 1;
  state.panX = 0;
  state.panY = 0;

  updateSceneTransform();
  autoSaveScene();
}

function getSceneData() {
  return {
    nextId: state.nextId,
    selectedColor: state.selectedColor,
    selectedFigureId: state.selectedFigureId,
    scale: state.scale,
    panX: state.panX,
    panY: state.panY,
    figures: state.figures.map((figure) => ({
      id: figure.id,
      x: figure.x,
      y: figure.y,
      color: figure.color,
      angle: normalizeAngle(figure.angle || 0),
      label: sanitizeLabel(figure.label)
    }))
  };
}

function applySceneData(data) {
  if (!data || !Array.isArray(data.figures)) return;

  state.figures = data.figures.map((item) => ({
    id: Number(item.id),
    x: Number(item.x),
    y: Number(item.y),
    color: item.color || "#e74c3c",
    angle: normalizeAngle(Number(item.angle) || 0),
    label: sanitizeLabel(item.label)
  }));

  state.nextId =
    Number(data.nextId) ||
    (state.figures.length ? Math.max(...state.figures.map((f) => f.id)) + 1 : 1);

  state.selectedColor = data.selectedColor || "#e74c3c";
  state.selectedFigureId = Number(data.selectedFigureId) || null;
  state.scale = clamp(Number(data.scale) || 1, state.minScale, state.maxScale);
  state.panX = Number(data.panX) || 0;
  state.panY = Number(data.panY) || 0;

  syncPaletteActiveState(state.selectedColor);
  updateActiveColorDots();
  renderAllFigures();
  updateSceneTransform();

  if (state.selectedFigureId && !findFigureById(state.selectedFigureId)) {
    state.selectedFigureId = null;
    updateSelectedLabel();
    updateSelectedNameLabel();
    updateSelectedAngleLabel();
  }

  if (state.selectedFigureId) selectFigure(state.selectedFigureId);
}

function saveScene() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(getSceneData()));
  } catch (error) {
    console.error("Помилка збереження сцени:", error);
  }
}

function autoSaveScene() {
  clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(saveScene, 120);
}

function loadScene() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return;

  try {
    applySceneData(JSON.parse(raw));
  } catch (error) {
    console.error("Помилка завантаження сцени:", error);
  }
}

function exportScene() {
  const blob = new Blob([JSON.stringify(getSceneData(), null, 2)], {
    type: "application/json"
  });

  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");

  a.href = url;
  a.download = "scene.json";

  document.body.appendChild(a);
  a.click();
  a.remove();

  URL.revokeObjectURL(url);
}

function importSceneFromFile(file) {
  if (!file) return;

  const reader = new FileReader();

  reader.onload = () => {
    try {
      applySceneData(JSON.parse(reader.result));
      saveScene();
    } catch (error) {
      console.error("Помилка імпорту JSON:", error);
      alert("Не вдалося імпортувати JSON");
    }
  };

  reader.readAsText(file);
}

function onFigurePointerDown(event) {
  event.preventDefault();
  event.stopPropagation();

  if (state.pinch.active) return;

  const figureEl = event.currentTarget;
  const figureId = Number(figureEl.dataset.id);
  const figure = findFigureById(figureId);

  if (!figure) return;

  selectFigure(figureId);

  activePointers.set(event.pointerId, {
    pointerId: event.pointerId,
    clientX: event.clientX,
    clientY: event.clientY
  });

  if (activePointers.size >= 2) {
    beginPinchIfPossible();
    return;
  }

  startFigureDrag(figureId, event.pointerId);

  figureEl.classList.add("dragging");
  figureEl.setPointerCapture(event.pointerId);

  figure.y += 0.01;

  renderFigure(figure);
  sortFiguresByDepth();
}

function onViewportPointerDown(event) {
  event.preventDefault();

  const clickedFigure = event.target.closest(".figure");
  if (!clickedFigure) clearSelection();

  activePointers.set(event.pointerId, {
    pointerId: event.pointerId,
    clientX: event.clientX,
    clientY: event.clientY
  });

  if (activePointers.size >= 2) {
    beginPinchIfPossible();
    return;
  }

  startPan(event.pointerId, event.clientX, event.clientY);
  viewport.setPointerCapture(event.pointerId);
}

function onPointerMove(event) {
  if (activePointers.has(event.pointerId)) {
    activePointers.set(event.pointerId, {
      pointerId: event.pointerId,
      clientX: event.clientX,
      clientY: event.clientY
    });
  }

  if (state.pinch.active) {
    updatePinch();
    return;
  }

  if (state.dragPointerId === event.pointerId && state.dragFigureId !== null) {
    const figure = findFigureById(state.dragFigureId);
    if (!figure) return;

    const point = scenePointFromClient(event.clientX, event.clientY);
    const clamped = clampFigureToFloor(point.x, point.y);

    figure.x = clamped.x;
    figure.y = clamped.y;

    renderFigure(figure);
    sortFiguresByDepth();
    return;
  }

  if (state.isPanning && state.panPointerId === event.pointerId) {
    state.panX = state.panStartX + (event.clientX - state.panStartClientX);
    state.panY = state.panStartY + (event.clientY - state.panStartClientY);
    updateSceneTransform();
  }
}

function clearPointer(pointerId) {
  activePointers.delete(pointerId);

  if (state.dragPointerId === pointerId) stopFigureDrag();
  if (state.panPointerId === pointerId) stopPan();

  if (state.pinch.pointerA === pointerId || state.pinch.pointerB === pointerId) {
    if (state.pinch.active) autoSaveScene();

    state.pinch.active = false;
    state.pinch.pointerA = null;
    state.pinch.pointerB = null;

    if (activePointers.size === 1) {
      const remaining = [...activePointers.values()][0];
      startPan(remaining.pointerId, remaining.clientX, remaining.clientY);
    }
  }
}

function onPointerUp(event) {
  clearPointer(event.pointerId);
}

function onPointerCancel(event) {
  clearPointer(event.pointerId);
}

function onWheel(event) {
  event.preventDefault();
  zoomAtClientPoint(event.deltaY < 0 ? 1.08 : 0.92, event.clientX, event.clientY);
}

function onDoubleClick(event) {
  const point = scenePointFromClient(event.clientX, event.clientY);
  addFigure(point.x, point.y, state.selectedColor, true);
}

function onKeyDown(event) {
  const target = event.target;
  const isTyping =
    target &&
    (target.tagName === "INPUT" ||
      target.tagName === "TEXTAREA" ||
      target.isContentEditable);

  if ((event.key === "Delete" || event.key === "Backspace") && !isTyping) {
    event.preventDefault();
    deleteSelectedFigure();
  }

  if (event.key === "+" || event.key === "=") {
    const rect = viewport.getBoundingClientRect();
    zoomAtClientPoint(1.1, rect.left + rect.width / 2, rect.top + rect.height / 2);
  }

  if (event.key === "-") {
    const rect = viewport.getBoundingClientRect();
    zoomAtClientPoint(0.9, rect.left + rect.width / 2, rect.top + rect.height / 2);
  }

  if (event.key.toLowerCase() === "r") resetScene();
  if (event.key === "[" || event.key.toLowerCase() === "q") rotateSelectedFigure(-15);
  if (event.key === "]" || event.key.toLowerCase() === "e") rotateSelectedFigure(15);

  if (event.key.toLowerCase() === "d" && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    duplicateSelectedFigure();
  }

  if (event.key.toLowerCase() === "n") {
    event.preventDefault();
    renameSelectedFigure();
  }
}

function updateFieldDirectionPosition() {
  if (!fieldDirection) return;

  const dir = localStorage.getItem(DIRECTION_KEY) || "right";

  const sceneW = isoScene.offsetWidth;
  const sceneH = isoScene.offsetHeight;
  const floor = document.querySelector(".floor");
  const floorSize = floor ? floor.offsetWidth : 760;

  const cx = sceneW / 2;
  const cy = sceneH / 2;

  const sideX = floorSize * 0.35;
  const sideY = floorSize * 0.25;

  let x = cx;
  let y = cy;

  if (dir === "top") {
    x = cx + sideX;
    y = cy - sideY;
  }

  if (dir === "right") {
    x = cx + sideX;
    y = cy + sideY;
  }

  if (dir === "bottom") {
    x = cx - sideX;
    y = cy + sideY;
  }

  if (dir === "left") {
    x = cx - sideX;
    y = cy - sideY;
  }

  fieldDirection.style.left = `${x}px`;
  fieldDirection.style.top = `${y}px`;
  fieldDirection.style.transform = "translate(-50%, -50%)";
  fieldDirection.classList.remove("top", "right", "bottom", "left");
  fieldDirection.classList.add(dir);

  const arrow = fieldDirection.querySelector(".fd-arrow");
  if (arrow) arrow.style.display = "none";
}

function setDirection(pos) {
  if (!fieldDirection) return;

  localStorage.setItem(DIRECTION_KEY, pos);
  updateFieldDirectionPosition();
}

function restoreDirection() {
  const saved = localStorage.getItem(DIRECTION_KEY) || "right";
  setDirection(saved);
}

function attachEvents() {
  addFigureBtn?.addEventListener("click", addFigureAtCenter);
  duplicateFigureBtn?.addEventListener("click", duplicateSelectedFigure);
  deleteFigureBtn?.addEventListener("click", deleteSelectedFigure);
  resetBtn?.addEventListener("click", resetScene);

  saveSceneBtn?.addEventListener("click", saveScene);
  loadSceneBtn?.addEventListener("click", loadScene);
  exportSceneBtn?.addEventListener("click", exportScene);
  importSceneBtn?.addEventListener("click", () => sceneFileInput?.click());

  zoomInBtn?.addEventListener("click", () => {
    const rect = viewport.getBoundingClientRect();
    zoomAtClientPoint(1.1, rect.left + rect.width / 2, rect.top + rect.height / 2);
  });

  zoomOutBtn?.addEventListener("click", () => {
    const rect = viewport.getBoundingClientRect();
    zoomAtClientPoint(0.9, rect.left + rect.width / 2, rect.top + rect.height / 2);
  });

  centerViewBtn?.addEventListener("click", centerView);

  rotateLeftBtn?.addEventListener("click", () => rotateSelectedFigure(-15));
  rotateRightBtn?.addEventListener("click", () => rotateSelectedFigure(15));
  mobileRotateLeftBtn?.addEventListener("click", () => rotateSelectedFigure(-15));
  mobileRotateRightBtn?.addEventListener("click", () => rotateSelectedFigure(15));

  renameFigureBtn?.addEventListener("click", renameSelectedFigure);
  clearFigureLabelBtn?.addEventListener("click", clearSelectedFigureLabel);
  mobileRenameFigureBtn?.addEventListener("click", renameSelectedFigure);

  mobileAddBtn?.addEventListener("click", addFigureAtCenter);
  mobileDeleteBtn?.addEventListener("click", deleteSelectedFigure);

  colorButtons.forEach((btn) => {
    btn.addEventListener("click", () => setActiveColor(btn.dataset.color));
  });

  document.getElementById("dirTop")?.addEventListener("click", () => setDirection("top"));
  document.getElementById("dirRight")?.addEventListener("click", () => setDirection("right"));
  document.getElementById("dirBottom")?.addEventListener("click", () => setDirection("bottom"));
  document.getElementById("dirLeft")?.addEventListener("click", () => setDirection("left"));

  viewport.addEventListener("pointerdown", onViewportPointerDown);
  window.addEventListener("pointermove", onPointerMove);
  window.addEventListener("pointerup", onPointerUp);
  window.addEventListener("pointercancel", onPointerCancel);
  viewport.addEventListener("wheel", onWheel, { passive: false });
  viewport.addEventListener("dblclick", onDoubleClick);
  window.addEventListener("keydown", onKeyDown);

  viewport.addEventListener("contextmenu", (event) => event.preventDefault());

  sceneFileInput?.addEventListener("change", (event) => {
    const file = event.target.files?.[0];

    if (file) importSceneFromFile(file);

    event.target.value = "";
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") saveScene();
  });

  window.addEventListener("pagehide", saveScene);
  window.addEventListener("beforeunload", saveScene);
  window.addEventListener("resize", updateFieldDirectionPosition);
}

function initDemoFigures() {
  const sceneW = isoScene.offsetWidth;
  const sceneH = isoScene.offsetHeight;

  addFigure(sceneW / 2 - 80, sceneH / 2 + 40, "#e74c3c", false);
  addFigure(sceneW / 2 + 20, sceneH / 2 + 90, "#3498db", false);
  addFigure(sceneW / 2 + 110, sceneH / 2 + 10, "#2ecc71", false);

  clearSelection();
}

function init() {
  attachEvents();

  syncPaletteActiveState(state.selectedColor);
  updateActiveColorDots();
  updateSceneTransform();
  updateFigureCount();
  updateSelectedLabel();
  updateSelectedNameLabel();
  updateSelectedAngleLabel();

  if (localStorage.getItem(STORAGE_KEY)) {
    loadScene();
  } else {
    initDemoFigures();
    saveScene();
  }

  restoreDirection();
  updateFieldDirectionPosition();
}

init();

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js");
    updateFieldDirectionPosition();
  });
}