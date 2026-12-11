/**
 * LEON STORE — Sistema de Inventario Visual y Ventas
 * Muestra las prendas disponibles directamente al frente de cada prenda,
 * permite subir logo desde galería y guarda fotos comprimidas en IndexedDB.
 */

const DB_NAME = 'LeonStoreDB';
const DB_VERSION = 2;
const STORE_GARMENTS = 'garments';
const STORE_MOVEMENTS = 'movements';
const STORE_SETTINGS = 'settings';

let db = null;
let garments = [];
let movements = [];
let alertsOnly = false;
let currentPhotoDataUrl = '';

// Referencias del DOM
const tableBody = document.getElementById('tableBody');
const mobileList = document.getElementById('mobileList');

const searchInput = document.getElementById('searchInput');
const categorySelect = document.getElementById('categorySelect');
const sizeSelect = document.getElementById('sizeSelect');
const sortSelect = document.getElementById('sortSelect');
const btnOnlyAlerts = document.getElementById('btnOnlyAlerts');

const garmentModal = document.getElementById('garmentModal');
const garmentForm = document.getElementById('garmentForm');
const movementModal = document.getElementById('movementModal');
const movementForm = document.getElementById('movementForm');
const kardexModal = document.getElementById('kardexModal');
const photoLightbox = document.getElementById('photoLightbox');

// Controles del Logo de la tienda
const btnBrandLogo = document.getElementById('btnBrandLogo');
const btnLogoTextTrigger = document.getElementById('btnLogoTextTrigger');
const logoFileInput = document.getElementById('logoFileInput');
const brandLogoImg = document.getElementById('brandLogoImg');
const brandInitials = document.getElementById('brandInitials');

// Controles de foto de prenda
const fPhoto = document.getElementById('fPhoto');
const btnSelectPhoto = document.getElementById('btnSelectPhoto');
const btnChangePhoto = document.getElementById('btnChangePhoto');
const btnRemovePhoto = document.getElementById('btnRemovePhoto');
const photoPreviewWrap = document.getElementById('photoPreviewWrap');
const photoPreviewImg = document.getElementById('photoPreviewImg');

/**
 * Inicializa IndexedDB con almacenes para prendas, movimientos y configuración (logo)
 */
function initDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = event => {
      const database = event.target.result;
      if (!database.objectStoreNames.contains(STORE_GARMENTS)) {
        database.createObjectStore(STORE_GARMENTS, { keyPath: 'id' });
      }
      if (!database.objectStoreNames.contains(STORE_MOVEMENTS)) {
        database.createObjectStore(STORE_MOVEMENTS, { keyPath: 'id' });
      }
      if (!database.objectStoreNames.contains(STORE_SETTINGS)) {
        database.createObjectStore(STORE_SETTINGS, { keyPath: 'key' });
      }
    };

    request.onsuccess = event => {
      db = event.target.result;
      resolve(db);
    };

    request.onerror = event => {
      console.error('Error abriendo IndexedDB:', event.target.error);
      reject(event.target.error);
    };
  });
}

function getAllFromStore(storeName) {
  return new Promise((resolve, reject) => {
    if (!db) return resolve([]);
    const tx = db.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

function saveAllToStore(storeName, items) {
  return new Promise((resolve, reject) => {
    if (!db) return resolve();
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    store.clear();
    items.forEach(item => store.put(item));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function getSetting(key) {
  return new Promise(resolve => {
    if (!db) return resolve(null);
    const tx = db.transaction(STORE_SETTINGS, 'readonly');
    const req = tx.objectStore(STORE_SETTINGS).get(key);
    req.onsuccess = () => resolve(req.result ? req.result.value : null);
    req.onerror = () => resolve(null);
  });
}

function setSetting(key, value) {
  return new Promise((resolve, reject) => {
    if (!db) return resolve();
    const tx = db.transaction(STORE_SETTINGS, 'readwrite');
    tx.objectStore(STORE_SETTINGS).put({ key, value });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function persistAll() {
  try {
    await Promise.all([
      saveAllToStore(STORE_GARMENTS, garments),
      saveAllToStore(STORE_MOVEMENTS, movements)
    ]);
  } catch (err) {
    console.error('Error al guardar datos:', err);
    toast('Error al guardar los cambios en el dispositivo');
  }
}

/**
 * Comprime y redimensiona imágenes automáticamente (ideal para fotos de celular)
 */
function compressImageFile(file, maxWidth = 800, quality = 0.8) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = e => {
      const img = new Image();
      img.onload = () => {
        let width = img.width;
        let height = img.height;

        if (width > maxWidth) {
          height = Math.round((height * maxWidth) / width);
          width = maxWidth;
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);

        const outputType = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        const compressedDataUrl = canvas.toDataURL(outputType, quality);
        resolve(compressedDataUrl);
      };
      img.onerror = reject;
      img.src = e.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

/* =========================================================
   GESTIÓN DEL LOGO PERSONALIZADO DE LA TIENDA
   ========================================================= */
function applyBrandLogo(logoDataUrl) {
  if (logoDataUrl) {
    brandLogoImg.src = logoDataUrl;
    brandLogoImg.hidden = false;
    brandInitials.hidden = true;
    btnLogoTextTrigger.textContent = 'Cambiar logo';
  } else {
    brandLogoImg.src = '';
    brandLogoImg.hidden = true;
    brandInitials.hidden = false;
    btnLogoTextTrigger.textContent = '+ Subir logo';
  }
}

btnBrandLogo.addEventListener('click', () => logoFileInput.click());
btnLogoTextTrigger.addEventListener('click', () => logoFileInput.click());

logoFileInput.addEventListener('change', async e => {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;

  if (!file.type.startsWith('image/')) {
    toast('Selecciona una imagen válida para el logo');
    return;
  }

  try {
    const optimizedLogo = await compressImageFile(file, 320, 0.88);
    await setSetting('storeLogo', optimizedLogo);
    applyBrandLogo(optimizedLogo);
    toast('Logo de LEON STORE actualizado');
  } catch (err) {
    console.error('Error al guardar el logo:', err);
    toast('No se pudo cargar el logo');
  }
});

/* =========================================================
   GESTIÓN DE FOTOS DE PRENDAS
   ========================================================= */
function updatePhotoUI(dataUrl) {
  currentPhotoDataUrl = dataUrl || '';
  if (currentPhotoDataUrl) {
    photoPreviewImg.src = currentPhotoDataUrl;
    photoPreviewWrap.hidden = false;
    btnSelectPhoto.hidden = true;
  } else {
    photoPreviewImg.src = '';
    photoPreviewWrap.hidden = true;
    btnSelectPhoto.hidden = false;
  }
}

btnSelectPhoto.addEventListener('click', () => fPhoto.click());
btnChangePhoto.addEventListener('click', () => fPhoto.click());
btnRemovePhoto.addEventListener('click', () => {
  fPhoto.value = '';
  updatePhotoUI('');
});

fPhoto.addEventListener('change', async e => {
  const file = e.target.files?.[0];
  if (!file) return;

  if (!file.type.startsWith('image/')) {
    toast('Por favor selecciona una imagen válida');
    return;
  }

  try {
    toast('Procesando foto...');
    const optimized = await compressImageFile(file, 800, 0.78);
    updatePhotoUI(optimized);
  } catch (err) {
    console.error('Error al procesar imagen:', err);
    toast('No se pudo cargar la foto seleccionada');
  }
});

function formatCOP(amount) {
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0
  }).format(Number(amount) || 0);
}

function formatDateTime(ts) {
  return new Intl.DateTimeFormat('es-CO', {
    dateStyle: 'medium',
    timeStyle: 'short'
  }).format(new Date(ts));
}

function escapeText(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function toast(msg) {
  const stack = document.getElementById('toastStack');
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  stack.appendChild(el);
  setTimeout(() => el.remove(), 2600);
}

function recordMovement({ garmentId, name, type, deltaQty, unitPrice, reason }) {
  movements.unshift({
    id: 'mov-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
    garmentId,
    name,
    type, // 'CREATE' | 'SALE' | 'RESTOCK' | 'ADJUST' | 'EDIT'
    deltaQty,
    unitPrice: Number(unitPrice) || 0,
    totalValue: type === 'SALE' ? Math.abs(deltaQty) * (Number(unitPrice) || 0) : 0,
    reason: (reason || '').trim(),
    at: Date.now()
  });
  if (movements.length > 300) {
    movements = movements.slice(0, 300);
  }
}

/**
 * Etiqueta de disponibilidad que aparece justo al frente del nombre de cada prenda
 */
function getFrontAvailabilityBadge(g) {
  const n = Number(g.stock) || 0;
  const min = Number(g.minStock) || 0;
  if (n === 0) {
    return '<span class="front-avail-pill out">0 disponibles</span>';
  }
  const label = n === 1 ? '1 disponible' : `${n} disponibles`;
  const extraClass = n <= min ? ' low' : '';
  return `<span class="front-avail-pill${extraClass}">${label}</span>`;
}

function renderMetrics() {
  const totalUnits = garments.reduce((sum, g) => sum + Number(g.stock), 0);
  const totalCost = garments.reduce((sum, g) => sum + Number(g.cost) * Number(g.stock), 0);
  const totalRetail = garments.reduce((sum, g) => sum + Number(g.price) * Number(g.stock), 0);
  const margin = totalRetail - totalCost;

  const lowCount = garments.filter(g => g.stock > 0 && g.stock <= g.minStock).length;
  const outCount = garments.filter(g => g.stock === 0).length;

  const saleMovs = movements.filter(m => m.type === 'SALE');
  const soldUnits = saleMovs.reduce((sum, m) => sum + Math.abs(Number(m.deltaQty)), 0);
  const soldRevenue = saleMovs.reduce((sum, m) => sum + Number(m.totalValue || 0), 0);

  document.getElementById('mUnits').textContent = totalUnits.toLocaleString('es-CO');
  document.getElementById('mRefs').textContent = `${garments.length} ${garments.length === 1 ? 'referencia activa' : 'referencias activas'}`;
  document.getElementById('mCost').textContent = formatCOP(totalCost);
  document.getElementById('mRetail').textContent = formatCOP(totalRetail);
  document.getElementById('mMargin').textContent = `Margen bruto est.: ${formatCOP(margin)}`;
  document.getElementById('mSoldRevenue').textContent = formatCOP(soldRevenue);
  document.getElementById('mSoldUnits').textContent = `${soldUnits} ${soldUnits === 1 ? 'prenda vendida' : 'prendas vendidas'}`;
  document.getElementById('mAlerts').textContent = lowCount + outCount;
  document.getElementById('mAlertsDetail').textContent = `${lowCount} bajas · 0 agotadas`.replace('0 agotadas', `${outCount} agotadas`);
  document.getElementById('movCount').textContent = movements.length;
}

function getStockBadge(g) {
  if (Number(g.stock) === 0) {
    return '<span class="badge b-out">Agotado</span>';
  }
  if (Number(g.stock) <= Number(g.minStock)) {
    return '<span class="badge b-low">Stock bajo</span>';
  }
  return '<span class="badge b-ok">Disponible</span>';
}

function getVisibleGarments() {
  const q = searchInput.value.trim().toLowerCase();
  const cat = categorySelect.value;
  const sz = sizeSelect.value;
  const sort = sortSelect.value;

  const filtered = garments.filter(g => {
    const matchQuery =
      !q ||
      g.name.toLowerCase().includes(q) ||
      (g.brand || '').toLowerCase().includes(q) ||
      g.color.toLowerCase().includes(q) ||
      (g.notes || '').toLowerCase().includes(q);

    const matchCat = cat === 'ALL' || g.category === cat;
    const matchSize = sz === 'ALL' || String(g.size).toUpperCase() === sz.toUpperCase();
    const matchAlert = !alertsOnly || Number(g.stock) <= Number(g.minStock);

    return matchQuery && matchCat && matchSize && matchAlert;
  });

  filtered.sort((a, b) => {
    switch (sort) {
      case 'stock-asc': return a.stock - b.stock;
      case 'stock-desc': return b.stock - a.stock;
      case 'price-desc': return b.price - a.price;
      case 'name-asc': return a.name.localeCompare(b.name, 'es');
      default: return (b.updatedAt || 0) - (a.updatedAt || 0);
    }
  });

  return filtered;
}

window.openPhotoLightbox = function(id) {
  const g = garments.find(item => item.id === id);
  if (!g || !g.photo) return;
  const n = Number(g.stock) || 0;
  const availTxt = n === 1 ? '1 disponible' : `${n} disponibles`;
  document.getElementById('lightboxImg').src = g.photo;
  document.getElementById('lightboxCaption').textContent = `${g.name} (${availTxt}) — Talla ${g.size} (${g.color}) · ${formatCOP(g.price)}`;
  photoLightbox.classList.add('open');
};

function closeLightbox() {
  photoLightbox.classList.remove('open');
}

function render() {
  renderMetrics();
  const list = getVisibleGarments();

  if (list.length === 0) {
    const emptyMsg = garments.length === 0
      ? `<div class="empty-box">
           <p style="font-weight:600; color:var(--ink); margin-bottom:6px;">Aún no has registrado prendas en LEON STORE</p>
           <p style="font-size:0.84rem;">Toca "+ Registrar Prenda" arriba para agregar tu primera prenda.</p>
         </div>`
      : `<div class="empty-box">
           <p style="font-weight:600; color:var(--ink); margin-bottom:6px;">Sin coincidencias con los filtros actuales</p>
           <p style="font-size:0.84rem;">Cambia el término de búsqueda o restablece los filtros.</p>
         </div>`;

    tableBody.innerHTML = `<tr><td colspan="9">${emptyMsg}</td></tr>`;
    mobileList.innerHTML = emptyMsg;
    return;
  }

  tableBody.innerHTML = list.map(g => {
    const unitGain = Number(g.price) - Number(g.cost);
    const stockNum = Number(g.stock) || 0;
    const thumbHtml = g.photo
      ? `<img src="${g.photo}" alt="${escapeText(g.name)}" class="garment-thumb" onclick="openPhotoLightbox('${g.id}')" title="Clic para ampliar foto" />`
      : `<div class="garment-thumb-placeholder" title="Sin foto">👕</div>`;

    return `
      <tr>
        <td>${thumbHtml}</td>
        <td>
          <div class="garment-name-row">
            <span class="item-title">${escapeText(g.name)}</span>
            ${getFrontAvailabilityBadge(g)}
          </div>
          <span class="item-sub">${escapeText(g.brand || 'LEON STORE')}${g.notes ? ' · ' + escapeText(g.notes) : ''}</span>
        </td>
        <td>${escapeText(g.category)}</td>
        <td>
          <span class="size-tag">${escapeText(g.size)}</span>
          <span>${escapeText(g.color)}</span>
        </td>
        <td class="money">${formatCOP(g.cost)}</td>
        <td class="money">
          ${formatCOP(g.price)}
          <span class="gain-line">${unitGain >= 0 ? '+' : ''}${formatCOP(unitGain)} / u.</span>
        </td>
        <td>
          <div class="stock-box">
            <button type="button" class="qty-btn" onclick="quickStep('${g.id}', -1)" title="Restar 1 prenda">−</button>
            <span class="qty-num">${stockNum}</span>
            <button type="button" class="qty-btn" onclick="quickStep('${g.id}', 1)" title="Sumar 1 prenda">+</button>
          </div>
        </td>
        <td>${getStockBadge(g)}</td>
        <td class="align-right">
          <div class="action-group">
            <button type="button" class="mini-btn sell" onclick="openMovementModal('${g.id}', 'SALE')">Venta / Entrada</button>
            <button type="button" class="mini-btn" onclick="openEditGarment('${g.id}')">Editar</button>
            <button type="button" class="mini-btn del" onclick="removeGarment('${g.id}')">Borrar</button>
          </div>
        </td>
      </tr>
    `;
  }).join('');

  mobileList.innerHTML = list.map(g => {
    const unitGain = Number(g.price) - Number(g.cost);
    const stockNum = Number(g.stock) || 0;
    const mobileThumb = g.photo
      ? `<img src="${g.photo}" alt="${escapeText(g.name)}" class="m-thumb" onclick="openPhotoLightbox('${g.id}')" />`
      : `<div class="m-thumb-placeholder">👕</div>`;

    return `
      <article class="m-item">
        <div class="m-top">
          <div class="m-top-left">
            ${mobileThumb}
            <div>
              <div class="garment-name-row">
                <h3 style="font-size:0.98rem;">${escapeText(g.name)}</h3>
                ${getFrontAvailabilityBadge(g)}
              </div>
              <p style="font-size:0.78rem; color:var(--ink-dim); margin-top:2px;">${escapeText(g.brand || 'LEON STORE')} · ${escapeText(g.category)}</p>
            </div>
          </div>
          ${getStockBadge(g)}
        </div>

        <div class="m-meta">
          <div><span>Talla / Color</span><strong>${escapeText(g.size)}</strong> · ${escapeText(g.color)}</div>
          <div><span>Venta</span><strong style="color:var(--cyan);">${formatCOP(g.price)}</strong></div>
          <div><span>Costo</span>${formatCOP(g.cost)}</div>
          <div><span>Margen / u.</span><span style="color:var(--green);">${unitGain >= 0 ? '+' : ''}${formatCOP(unitGain)}</span></div>
        </div>

        <div class="m-foot">
          <div class="stock-box">
            <button type="button" class="qty-btn" onclick="quickStep('${g.id}', -1)">−</button>
            <span class="qty-num">${stockNum}</span>
            <button type="button" class="qty-btn" onclick="quickStep('${g.id}', 1)">+</button>
          </div>
          <div class="action-group">
            <button type="button" class="mini-btn sell" onclick="openMovementModal('${g.id}', 'SALE')">Venta / Entrada</button>
            <button type="button" class="mini-btn" onclick="openEditGarment('${g.id}')">Editar</button>
            <button type="button" class="mini-btn del" onclick="removeGarment('${g.id}')">Borrar</button>
          </div>
        </div>
      </article>
    `;
  }).join('');
}

// Ajuste rápido -1 / +1
window.quickStep = async function(id, delta) {
  const g = garments.find(item => item.id === id);
  if (!g) return;

  if (delta < 0 && g.stock <= 0) {
    toast(`"${g.name}" ya está agotado`);
    return;
  }

  g.stock = Math.max(0, Number(g.stock) + delta);
  g.updatedAt = Date.now();

  recordMovement({
    garmentId: g.id,
    name: g.name,
    type: delta < 0 ? 'SALE' : 'RESTOCK',
    deltaQty: delta,
    unitPrice: g.price,
    reason: delta < 0 ? 'Salida rápida (-1)' : 'Entrada rápida (+1)'
  });

  await persistAll();
  render();
};

// Modal de prenda (crear / editar)
function openNewGarment() {
  garmentForm.reset();
  updatePhotoUI('');
  document.getElementById('editId').value = '';
  document.getElementById('fMinStock').value = '5';
  document.getElementById('fStock').value = '1';
  document.getElementById('garmentModalTitle').textContent = 'Registrar Prenda — LEON STORE';
  garmentModal.classList.add('open');
}

window.openEditGarment = function(id) {
  const g = garments.find(item => item.id === id);
  if (!g) return;

  document.getElementById('editId').value = g.id;
  document.getElementById('fName').value = g.name;
  document.getElementById('fBrand').value = g.brand || '';
  document.getElementById('fCategory').value = g.category;
  document.getElementById('fSize').value = g.size;
  document.getElementById('fColor').value = g.color;
  document.getElementById('fMinStock').value = g.minStock ?? 5;
  document.getElementById('fStock').value = g.stock;
  document.getElementById('fCost').value = g.cost;
  document.getElementById('fPrice').value = g.price;
  document.getElementById('fNotes').value = g.notes || '';
  updatePhotoUI(g.photo || '');

  document.getElementById('garmentModalTitle').textContent = `Editar: ${g.name}`;
  garmentModal.classList.add('open');
};

function closeGarmentModal() {
  garmentModal.classList.remove('open');
}

garmentForm.addEventListener('submit', async e => {
  e.preventDefault();
  const editId = document.getElementById('editId').value;

  const nextData = {
    id: editId || 'g-' + Date.now(),
    photo: currentPhotoDataUrl,
    name: document.getElementById('fName').value.trim(),
    brand: document.getElementById('fBrand').value.trim(),
    category: document.getElementById('fCategory').value,
    size: document.getElementById('fSize').value.trim(),
    color: document.getElementById('fColor').value.trim(),
    minStock: Math.max(0, parseInt(document.getElementById('fMinStock').value, 10) || 0),
    stock: Math.max(0, parseInt(document.getElementById('fStock').value, 10) || 0),
    cost: Math.max(0, parseFloat(document.getElementById('fCost').value) || 0),
    price: Math.max(0, parseFloat(document.getElementById('fPrice').value) || 0),
    notes: document.getElementById('fNotes').value.trim(),
    updatedAt: Date.now()
  };

  if (editId) {
    const prev = garments.find(g => g.id === editId);
    const stockDiff = prev ? nextData.stock - Number(prev.stock) : 0;
    garments = garments.map(g => (g.id === editId ? nextData : g));
    recordMovement({
      garmentId: nextData.id,
      name: nextData.name,
      type: 'EDIT',
      deltaQty: stockDiff,
      unitPrice: nextData.price,
      reason: stockDiff !== 0 ? `Edición con cambio de stock (${stockDiff > 0 ? '+' : ''}${stockDiff})` : 'Actualización de prenda'
    });
    toast(`Prenda "${nextData.name}" actualizada`);
  } else {
    garments.unshift(nextData);
    recordMovement({
      garmentId: nextData.id,
      name: nextData.name,
      type: 'CREATE',
      deltaQty: nextData.stock,
      unitPrice: nextData.price,
      reason: 'Alta inicial en inventario'
    });
    toast(`Prenda "${nextData.name}" registrada`);
  }

  await persistAll();
  render();
  closeGarmentModal();
});

window.removeGarment = async function(id) {
  const g = garments.find(item => item.id === id);
  if (!g) return;
  if (!confirm(`¿Eliminar "${g.name}" del inventario?`)) return;

  garments = garments.filter(item => item.id !== id);
  await persistAll();
  render();
  toast(`"${g.name}" eliminado`);
};

// Modal de movimiento detallado (Venta / Entrada / Ajuste)
window.openMovementModal = function(id, defaultType = 'SALE') {
  const g = garments.find(item => item.id === id);
  if (!g) return;

  const n = Number(g.stock) || 0;
  const availTxt = n === 1 ? '1 disponible' : `${n} disponibles`;

  movementForm.reset();
  document.getElementById('movGarmentId').value = g.id;
  document.getElementById('movType').value = defaultType;
  document.getElementById('movQty').value = '1';
  document.getElementById('movGarmentSummary').innerHTML =
    `<strong>${escapeText(g.name)}</strong> (${availTxt}) · Talla ${escapeText(g.size)} · Venta: <strong>${formatCOP(g.price)}</strong>`;

  movementModal.classList.add('open');
  document.getElementById('movQty').focus();
};

function closeMovementModal() {
  movementModal.classList.remove('open');
}

movementForm.addEventListener('submit', async e => {
  e.preventDefault();
  const id = document.getElementById('movGarmentId').value;
  const type = document.getElementById('movType').value;
  const qty = Math.max(1, parseInt(document.getElementById('movQty').value, 10) || 1);
  const reason = document.getElementById('movReason').value.trim();

  const g = garments.find(item => item.id === id);
  if (!g) return;

  let delta = 0;
  if (type === 'SALE') {
    if (qty > g.stock) {
      alert(`Solo hay ${g.stock} prendas disponibles de "${g.name}".`);
      return;
    }
    delta = -qty;
  } else if (type === 'RESTOCK') {
    delta = qty;
  } else {
    const newStock = Math.max(0, parseInt(document.getElementById('movQty').value, 10) || 0);
    delta = newStock - g.stock;
    g.stock = newStock;
  }

  if (type !== 'ADJUST') {
    g.stock = Math.max(0, g.stock + delta);
  }
  g.updatedAt = Date.now();

  recordMovement({
    garmentId: g.id,
    name: g.name,
    type,
    deltaQty: delta,
    unitPrice: g.price,
    reason
  });

  await persistAll();
  render();
  closeMovementModal();
  toast(type === 'SALE' ? `Venta de ${qty} u. registrada (${g.name})` : `Stock actualizado (${g.name})`);
});

// Modal Kardex / Historial
function openKardex() {
  const listEl = document.getElementById('kardexList');
  if (movements.length === 0) {
    listEl.innerHTML = `<div class="empty-box"><p>No hay movimientos registrados todavía.</p></div>`;
  } else {
    const labels = {
      CREATE: 'Alta',
      SALE: 'Venta',
      RESTOCK: 'Entrada',
      ADJUST: 'Ajuste',
      EDIT: 'Edición'
    };
    listEl.innerHTML = movements.map(m => {
      const sign = m.deltaQty > 0 ? `+${m.deltaQty}` : `${m.deltaQty}`;
      const totalTag = m.type === 'SALE' && m.totalValue > 0 ? ` · <strong>${formatCOP(m.totalValue)}</strong>` : '';
      return `
        <div class="kardex-row">
          <div>
            <strong>[${escapeText(labels[m.type] || m.type)}] ${escapeText(m.name)}</strong>
            <small>${formatDateTime(m.at)}${m.reason ? ' · ' + escapeText(m.reason) : ''}</small>
          </div>
          <div style="text-align:right; white-space:nowrap;">
            <span class="qty-pill">${sign} u.</span>
            <div style="font-size:0.78rem; color:var(--green); margin-top:3px;">${totalTag}</div>
          </div>
        </div>
      `;
    }).join('');
  }
  kardexModal.classList.add('open');
}

function closeKardex() {
  kardexModal.classList.remove('open');
}

document.getElementById('btnClearHistory').addEventListener('click', async () => {
  if (!movements.length) return;
  if (!confirm('¿Borrar todo el historial de movimientos? El stock actual de las prendas no cambiará.')) return;
  movements = [];
  await persistAll();
  renderMetrics();
  openKardex();
  toast('Historial limpiado');
});

// Listeners generales
document.getElementById('btnNewGarment').addEventListener('click', openNewGarment);
document.getElementById('closeGarmentModal').addEventListener('click', closeGarmentModal);
document.getElementById('cancelGarmentModal').addEventListener('click', closeGarmentModal);

document.getElementById('closeMovementModal').addEventListener('click', closeMovementModal);
document.getElementById('cancelMovementModal').addEventListener('click', closeMovementModal);

document.getElementById('btnKardex').addEventListener('click', openKardex);
document.getElementById('closeKardexModal').addEventListener('click', closeKardex);
document.getElementById('closeLightbox').addEventListener('click', closeLightbox);

[garmentModal, movementModal, kardexModal, photoLightbox].forEach(backdrop => {
  backdrop.addEventListener('click', e => {
    if (e.target === backdrop) backdrop.classList.remove('open');
  });
});

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    closeGarmentModal();
    closeMovementModal();
    closeKardex();
    closeLightbox();
  }
});

[searchInput, categorySelect, sizeSelect, sortSelect].forEach(ctrl => {
  ctrl.addEventListener('input', render);
  ctrl.addEventListener('change', render);
});

btnOnlyAlerts.addEventListener('click', () => {
  alertsOnly = !alertsOnly;
  btnOnlyAlerts.classList.toggle('active', alertsOnly);
  render();
});

// Arranque inicial cargando logo, prendas e historial guardados
(async function boot() {
  try {
    await initDB();
    const savedLogo = await getSetting('storeLogo');
    applyBrandLogo(savedLogo);

    garments = await getAllFromStore(STORE_GARMENTS);
    movements = await getAllFromStore(STORE_MOVEMENTS);
    garments.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    movements.sort((a, b) => (b.at || 0) - (a.at || 0));
  } catch (err) {
    console.error('Fallo al iniciar almacenamiento:', err);
  }
  render();
})();
