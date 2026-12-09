import {buildOwnerReport, ownerReportHtml} from './owner-report.js';
import {createLocalBackup,restoreLocalBackup,inspectLocalStorage} from './v2-local-backup.js';
import {buildOwnerDashboard, ownerDashboardHtml} from './owner-dashboard.js';
import {mountOwnerQuickCalculator} from './owner-quick.js';
const ownerCostsCache = Object.create(null);
async function loadOwnerCosts(surveyId) {
  if (currentUser?.role !== 'owner') return;
  if (IS_PREVIEW) {
    // Test-only demo. Never send this to a live site; no protected backend here.
    try { ownerCostsCache[surveyId]=JSON.parse(sessionStorage.getItem('kd-owner-demo-'+surveyId)||'{}'); }
    catch { ownerCostsCache[surveyId]={}; }
    return;
  }
  try {
    const result=await apiRequest('/owner-costs?surveyId='+encodeURIComponent(surveyId));
    ownerCostsCache[surveyId]=result.costs||{};
  } catch (error) {
    delete ownerCostsCache[surveyId];
    console.warn('Owner costs unavailable',error);
  }
}

import {PLAN_ITEM_TYPES,MATERIAL_LABELS,ensureSitePlan,newItem,newLine,lineWidth,itemDescription,trimNumber,planFromCalculations,planDifferences,updateLinkedPlanSizes,splitFenceWithPost,removePostFromLine,postMoveRange,movePlanPost,inspectPlanLine,divideFenceIntoSpans} from './line-builder.js';

const APP_VERSION = '0.4.0-v3-stage1';
const DB_NAME = 'kd-surveyor-stage1';
const DB_VERSION = 1;
const STORE_NAMES = ['employees', 'clients', 'surveys', 'meta'];
const IS_PREVIEW = location.hostname.endsWith('github.io') || ['localhost','127.0.0.1'].includes(location.hostname);
// DEV may sync ONLY with an explicitly provisioned isolated staging endpoint.
// Never route a GitHub Pages preview to the live production API, including via ?server=1.
const DEV_API_SETTING = String(window.KD_DEV_SURVEYOR_API || '').trim().replace(/\/$/, '');
const DEV_API_URL = (() => {
  if (!IS_PREVIEW || !DEV_API_SETTING) return '';
  try {
    const url = new URL(DEV_API_SETTING);
    if (url.protocol !== 'https:' || url.username || url.password ||
        url.hostname === 'kuzdvor.tw1.ru' || url.hostname.endsWith('.github.io') ||
        url.pathname !== '/api/surveyor' || url.search || url.hash) return '';
    return url.origin + url.pathname;
  } catch { return ''; }
})();
const API_ENABLED = !IS_PREVIEW || Boolean(DEV_API_URL);
const API_BASE = IS_PREVIEW ? DEV_API_URL : '/api/surveyor';

const WORK_TYPES = {
  gates: { label: 'Ворота / калитка', short: 'Ворота', className: 'gates' },
  fence: { label: 'Забор', short: 'Забор', className: 'fence' },
  canopy: { label: 'Навес', short: 'Навес', className: 'canopy' }
};
const ROLE_LABELS = { owner: 'Собственник', surveyor: 'Замерщик' };
// This shell is legacy/owner/surveyor only. Production staff need a separate
// authenticated surface; never fall back to the surveyor workspace.
const legacyRoleAllowed = role => Object.hasOwn(ROLE_LABELS, role);

let db;
let currentUser = null;
let currentSurveyFilter = 'all';
let syncInFlight = false;
let lastSyncMessage = '';
let activePlanSurveyId = '';
let activePlanConfiguration = null;
let activePlanLineId = '';
let activePlanItemId = '';
let activePlanQuickPost = false;
let lastPlanPostAction = null;
let activeInsertIndex = null;
let activeCalculationSurveyId = '';
const CALC_TRANSFER_KEY = 'kd-surveyor-transfer-v1';
const CALC_EDIT_KEY = 'kd-surveyor-edit-v1';
const DEV_ACCESS_KEY = 'kuzdvor-dev-access-v1';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

async function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      for (const storeName of STORE_NAMES) {
        if (!database.objectStoreNames.contains(storeName)) {
          database.createObjectStore(storeName, { keyPath: storeName === 'meta' ? 'key' : 'id' });
        }
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
function tx(storeName, mode = 'readonly') { return db.transaction(storeName, mode).objectStore(storeName); }
function idbGetAll(storeName) {
  return new Promise((resolve, reject) => {
    const req = tx(storeName).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}
function idbGet(storeName, key) {
  return new Promise((resolve, reject) => {
    const req = tx(storeName).get(key);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}
function idbPut(storeName, value) {
  return new Promise((resolve, reject) => {
    const req = tx(storeName, 'readwrite').put(value);
    req.onsuccess = () => resolve(value);
    req.onerror = () => reject(req.error);
  });
}
function idbDelete(storeName, key) {
  return new Promise((resolve, reject) => {
    const req = tx(storeName, 'readwrite').delete(key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}
async function metaGet(key, fallback = null) {
  const row = await idbGet('meta', key);
  return row ? row.value : fallback;
}
async function metaSet(key, value) { return idbPut('meta', { key, value }); }
async function metaDelete(key) { return idbDelete('meta', key); }

function makeId(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${crypto.getRandomValues(new Uint32Array(1))[0].toString(36)}`;
}

async function hashPassword(password, saltB64) {
  const enc = new TextEncoder();
  const salt = saltB64 ? base64ToBytes(saltB64) : crypto.getRandomValues(new Uint8Array(16));
  const keyMaterial = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 80000, hash: 'SHA-256' }, keyMaterial, 256);
  return { salt: bytesToBase64(salt), hash: bytesToBase64(new Uint8Array(bits)) };
}
function bytesToBase64(bytes) {
  let binary = '';
  bytes.forEach(byte => binary += String.fromCharCode(byte));
  return btoa(binary);
}
function base64ToBytes(value) {
  const binary = atob(value);
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}
async function verifyPassword(password, employee) {
  if (!employee?.passwordSalt || !employee?.passwordHash) return false;
  const result = await hashPassword(password, employee.passwordSalt);
  return timingSafeEqual(result.hash, employee.passwordHash);
}
function timingSafeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function seedDatabase() {
  const employees = await idbGetAll('employees');
  if (IS_PREVIEW && !employees.length) {
    const ownerPass = await hashPassword('1234');
    const surveyorPass = await hashPassword('1234');
    await idbPut('employees', {
      id: 'emp_owner', name: 'Собственник', login: 'admin', role: 'owner', active: true,
      passwordSalt: ownerPass.salt, passwordHash: ownerPass.hash, createdAt: new Date().toISOString(), previewOnly: true
    });
    await idbPut('employees', {
      id: 'emp_surveyor', name: 'Замерщик', login: 'zamer', role: 'surveyor', active: true,
      passwordSalt: surveyorPass.salt, passwordHash: surveyorPass.hash, createdAt: new Date().toISOString(), previewOnly: true
    });
  }
  if (!(await idbGet('meta', 'nextSurveyNumber'))) await metaSet('nextSurveyNumber', 1);
}

// Persistent PWA sign-in: browser sessionStorage is discarded when Android
// closes an installed app, so use the same IndexedDB that holds local surveys.
// Only the employee ID is stored; never save login passwords or raw credentials.
const SESSION_META_KEY = 'persistentSession';
const LEGACY_SESSION_KEY = 'kdSurveyorSession';
async function saveSession(user) {
  if (!legacyRoleAllowed(user?.role)) throw new Error('Для этой роли нужен отдельный рабочий кабинет');
  await metaSet(SESSION_META_KEY, {id:user.id, signedInAt:Date.now()});
  // Older installs kept the session only until the next app process restart.
  try { sessionStorage.removeItem(LEGACY_SESSION_KEY); } catch {}
}
async function restoreSession() {
  let session = await metaGet(SESSION_META_KEY);
  if (!session?.id) {
    // One-time non-destructive migration of an existing signed-in PWA tab.
    try { session = JSON.parse(sessionStorage.getItem(LEGACY_SESSION_KEY) || 'null'); }
    catch { session = null; }
  }
  if (typeof session?.id !== 'string' || !session.id) return null;
  const user = await idbGet('employees', session.id);
  if (!user?.active || !legacyRoleAllowed(user.role)) {
    await clearSession();
    return null;
  }
  // Store migrated sessions before leaving bootstrap (also while offline).
  if (!(await metaGet(SESSION_META_KEY))?.id) await saveSession(user);
  return user;
}
async function clearSession() {
  await metaDelete(SESSION_META_KEY);
  try { sessionStorage.removeItem(LEGACY_SESSION_KEY); } catch {}
}

function formatPhone(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  let d = digits;
  if (d.startsWith('8')) d = '7' + d.slice(1);
  if (!d.startsWith('7') && d.length) d = '7' + d;
  d = d.slice(0, 11);
  if (d.length <= 1) return d ? '+7' : '';
  const p1 = d.slice(1, 4), p2 = d.slice(4, 7), p3 = d.slice(7, 9), p4 = d.slice(9, 11);
  return `+7${p1 ? ' ' + p1 : ''}${p2 ? ' ' + p2 : ''}${p3 ? '-' + p3 : ''}${p4 ? '-' + p4 : ''}`;
}
function isOptionalPhoneValid(value) {
  const digits = String(value || '').replace(/\D/g,'');
  return !digits.length || digits.length === 10 || (digits.length === 11 && /^[78]/.test(digits));
}
function parseServerDate(value) {
  if (!value) return '';
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)) return value.replace(' ', 'T') + 'Z';
  return value;
}
function formatDate(iso) {
  const d = new Date(parseServerDate(iso));
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('ru-RU', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(d);
}
function formatMoney(value) {
  return new Intl.NumberFormat('ru-RU').format(Math.round(Number(value) || 0)) + ' ₽';
}
function escapeHtml(value = '') {
  return String(value).replace(/[&<>'"]/g, ch => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', "'":'&#039;', '"':'&quot;' }[ch]));
}
function showToast(message) {
  const toast = $('#toast');
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove('show'), 2400);
}
function plural(n, forms) {
  const n10 = n % 10, n100 = n % 100;
  if (n10 === 1 && n100 !== 11) return forms[0];
  if (n10 >= 2 && n10 <= 4 && (n100 < 10 || n100 >= 20)) return forms[1];
  return forms[2];
}

async function apiRequest(path, options = {}) {
  if (!API_ENABLED) throw Object.assign(new Error('Сервер отключён в DEV-превью'), { offline: true });
  const token = await metaGet('serverToken', '');
  const headers = { 'content-type': 'application/json', ...(options.headers || {}) };
  if (token) headers.authorization = `Bearer ${token}`;
  let response;
  try {
    response = await fetch(API_BASE + path, { ...options, headers, cache: 'no-store' });
  } catch (error) {
    throw Object.assign(new Error('Сервер недоступен'), { network: true, cause: error });
  }
  let data = {};
  try { data = await response.json(); } catch {}
  if (!response.ok) {
    const error = Object.assign(new Error(data?.error || `HTTP ${response.status}`), { status: response.status, data });
    if (response.status === 401 && path !== '/login') await metaDelete('serverToken');
    throw error;
  }
  return data;
}

async function cacheAuthenticatedUser(serverUser, username, password) {
  const existing = await idbGet('employees', serverUser.id);
  const verifier = password ? await hashPassword(password) : null;
  const user = {
    ...existing,
    id: serverUser.id,
    name: serverUser.name,
    login: username || existing?.login || '',
    role: serverUser.role,
    active: true,
    source: 'server',
    createdAt: existing?.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  if (verifier) {
    user.passwordSalt = verifier.salt;
    user.passwordHash = verifier.hash;
  }
  await idbPut('employees', user);
  return user;
}

async function serverLogin(username, password) {
  const data = await apiRequest('/login', {
    method: 'POST',
    body: JSON.stringify({ username: username.trim(), password })
  });
  if (!legacyRoleAllowed(data.user?.role)) {
    throw Object.assign(new Error('Для этой роли нужен отдельный рабочий кабинет'), {status:403, unsupportedRole:true});
  }
  await metaSet('serverToken', data.token);
  await metaSet('serverUser', data.user);
  return cacheAuthenticatedUser(data.user, username.trim().toLowerCase(), password);
}

async function localLogin(username, password) {
  const employees = await idbGetAll('employees');
  const normalized = username.trim().toLowerCase();
  const employee = employees.find(x => String(x.login || '').toLowerCase() === normalized && x.active);
  if (!employee || !(await verifyPassword(password, employee))) return null;
  if (!legacyRoleAllowed(employee.role)) throw new Error('Для этой роли нужен отдельный рабочий кабинет');
  return employee;
}

async function login(username, password) {
  if (API_ENABLED && navigator.onLine) {
    try {
      return await serverLogin(username, password);
    } catch (error) {
      if (error.unsupportedRole) throw error;
      if (error.status === 401 || error.status === 429 || error.status === 400) return null;
      const cached = await localLogin(username, password);
      if (cached) {
        lastSyncMessage = 'Сервер недоступен — вход по сохранённому офлайн-доступу';
        return cached;
      }
      throw error;
    }
  }
  return localLogin(username, password);
}

async function nextSurveyNumber() {
  const item = await idbGet('meta', 'nextSurveyNumber') || { key:'nextSurveyNumber', value:1 };
  const value = Number(item.value || 1);
  item.value = value + 1;
  await idbPut('meta', item);
  return `ЗМ-${String(value).padStart(4, '0')}`;
}
function isSwingTestSurvey(survey){return survey?.configuration?.testOnly===true||surveyCalculations(survey).some(item=>item?.type==='simpleSwing'&&item?.payload?.test===true);}
function isV2BasketSurvey(survey){return survey?.configuration?.basketDraft?.version===1;}
function displaySurveyNumber(survey) {
  const number=survey.number || survey.localNumber || 'Замер без номера';
  return isSwingTestSurvey(survey)?'ТЕСТ · '+number:isV2BasketSurvey(survey)?'ЧЕРНОВИК · '+number:number;
}

async function upsertClient({ name = '', phone, address = '' }) {
  const clients = await idbGetAll('clients');
  const phoneDigits = phone.replace(/\D/g, '');
  let client = phoneDigits ? clients.find(x => String(x.phone || '').replace(/\D/g, '') === phoneDigits) : null;
  const now = new Date().toISOString();
  if (client) {
    client = {
      ...client, name: name.trim() || client.name, phone: formatPhone(phone),
      address: address.trim() || client.address, updatedAt: now, syncState: API_ENABLED ? 'pending' : 'local'
    };
  } else {
    client = {
      id: makeId('cl'), name: name.trim(), phone: formatPhone(phone), address: address.trim(),
      createdAt: now, updatedAt: now, syncState: API_ENABLED ? 'pending' : 'local', serverRevision: 0
    };
  }
  await idbPut('clients', client);
  return client;
}

async function createSurvey(data) {
  // A survey can start without contact information. Do not create an empty
  // client record: it would accidentally merge unrelated anonymous surveys.
  const client = String(data.phone || '').replace(/\D/g,'') ? await upsertClient(data) : null;
  const now = new Date().toISOString();
  const id = makeId('sv');
  const survey = {
    id,
    number: API_ENABLED ? '' : await nextSurveyNumber(),
    localNumber: API_ENABLED ? `ЛОК-${id.slice(-5).toUpperCase()}` : '',
    clientId: client?.id || '', clientName: client?.name || String(data.name || '').trim(), clientPhone: client?.phone || '',
    address: String(data.address || '').trim(), note: String(data.note || '').trim(), workTypes: Array.isArray(data.workTypes) ? [...data.workTypes] : [],
    status: 'draft', createdBy: currentUser.id, createdByName: currentUser.name,
    createdAt: now, updatedAt: now, syncState: API_ENABLED ? 'pending' : 'local',
    serverRevision: 0, archived: false, schemaVersion: 3, configuration: {}
  };
  if(data.initialCalculation){
    survey.configuration.calculations=[{...data.initialCalculation,estimateRole:'included'}];
    if(data.initialCalculation.type==='simpleSwing'&&data.initialCalculation.payload?.test===true)survey.configuration.testOnly=true;
    survey.schemaVersion=4;
    syncSurveyWorkTypes(survey);
  }
  await idbPut('surveys', survey);
  if (API_ENABLED && navigator.onLine) queueMicrotask(() => syncNow({ silent: true }));
  return survey;
}

function serverClientToLocal(server, existing = {}) {
  return {
    ...existing,
    id: server.id,
    name: server.name,
    phone: server.phone,
    address: server.address || '',
    serverRevision: Number(server.serverRevision || 0),
    updatedAt: server.updatedAt || existing.updatedAt || new Date().toISOString(),
    serverUpdatedAt: parseServerDate(server.serverUpdatedAt),
    createdAt: existing.createdAt || server.updatedAt || new Date().toISOString(),
    syncState: 'synced',
    serverConflict: null
  };
}
function serverSurveyToLocal(server, existing = {}) {
  return {
    ...existing,
    id: server.id,
    number: server.number || existing.number || '',
    localNumber: existing.localNumber || '',
    clientId: server.clientId || '',
    clientName: server.clientName,
    clientPhone: server.clientPhone,
    address: server.address,
    note: server.note || '',
    workTypes: Array.isArray(server.workTypes) ? server.workTypes : [],
    configuration: server.configuration && typeof server.configuration === 'object' ? server.configuration : (existing.configuration || {}),
    status: server.status || 'draft',
    archived: !!server.archived,
    createdBy: server.createdBy || existing.createdBy || '',
    createdByName: server.createdByName || existing.createdByName || '',
    serverRevision: Number(server.serverRevision || 0),
    updatedAt: server.updatedAt || existing.updatedAt || new Date().toISOString(),
    createdAt: parseServerDate(server.createdAt) || existing.createdAt || new Date().toISOString(),
    serverUpdatedAt: parseServerDate(server.serverUpdatedAt),
    syncState: 'synced',
    serverConflict: null,
    schemaVersion: 2
  };
}

async function applyServerClient(server, { force = false } = {}) {
  const existing = await idbGet('clients', server.id);
  if (!force && existing && ['pending','conflict'].includes(existing.syncState)) return;
  await idbPut('clients', serverClientToLocal(server, existing || {}));
}
async function applyServerSurvey(server, { force = false } = {}) {
  const existing = await idbGet('surveys', server.id);
  if (!force && existing && ['pending','conflict'].includes(existing.syncState)) return;
  await idbPut('surveys', serverSurveyToLocal(server, existing || {}));
}

async function syncNow({ silent = false } = {}) {
  if (syncInFlight) return false;
  if (!API_ENABLED) {
    lastSyncMessage = 'DEV: тестовый сервер не подключён, данные остаются на телефоне';
    updateSyncUi();
    return false;
  }
  if (!navigator.onLine) {
    lastSyncMessage = 'Нет интернета — изменения сохранены на телефоне';
    updateSyncUi();
    return false;
  }
  const token = await metaGet('serverToken', '');
  if (!token) {
    lastSyncMessage = 'Для синхронизации нужен серверный вход';
    updateSyncUi();
    return false;
  }
  syncInFlight = true;
  lastSyncMessage = 'Синхронизация…';
  updateSyncUi();
  try {
    const allClients = await idbGetAll('clients');
    const allSurveys = await idbGetAll('surveys');
    const pendingClients = allClients.filter(x => x.syncState === 'pending' || x.syncState === 'conflict');
    const pendingSurveys = allSurveys.filter(x => !isSwingTestSurvey(x)&&!isV2BasketSurvey(x)&&(x.syncState === 'pending' || x.syncState === 'conflict'));
    const since = await metaGet('serverLastSync', '1970-01-01 00:00:00');
    const payload = {
      since,
      clients: pendingClients.map(x => ({
        id:x.id,name:x.name,phone:x.phone,address:x.address,updatedAt:x.updatedAt,serverRevision:Number(x.serverRevision||0)
      })),
      surveys: pendingSurveys.map(x => ({
        id:x.id,clientId:x.clientId,clientName:x.clientName,clientPhone:x.clientPhone,address:x.address,note:x.note,
        workTypes:x.workTypes,configuration:x.configuration || {},status:x.status,archived:!!x.archived,createdByName:x.createdByName,
        updatedAt:x.updatedAt,serverRevision:Number(x.serverRevision||0)
      }))
    };
    const data = await apiRequest('/sync', { method:'POST', body:JSON.stringify(payload) });

    // The user may edit a survey while an HTTP sync is in flight. Never let
    // the server's acknowledgement replace those newer unsent local edits.
    const sentClients = new Map(pendingClients.map(row=>[row.id,row.updatedAt]));
    const sentSurveys = new Map(pendingSurveys.map(row=>[row.id,row.updatedAt]));
    async function acceptAcknowledgement(store, server, sentVersions, toLocal) {
      const current=await idbGet(store,server.id);
      if(!sentVersions.has(server.id))return;
      if(current && current.updatedAt !== sentVersions.get(server.id)){
        const preserved={...current,
          serverRevision:Number(server.serverRevision)||current.serverRevision||0,
          syncState:'pending',serverConflict:null};
        await idbPut(store,preserved);
        return;
      }
      await idbPut(store,toLocal(server,current||{}));
    }
    for (const item of data.acks?.clients || [])
      await acceptAcknowledgement('clients',item,sentClients,serverClientToLocal);
    for (const item of data.acks?.surveys || [])
      await acceptAcknowledgement('surveys',item,sentSurveys,serverSurveyToLocal);
    const conflictIds = new Set((data.conflicts || []).map(item => item.entity + ':' + item.id));
    for (const item of data.pull?.clients || []) {
      if (!conflictIds.has('client:' + item.id)) await applyServerClient(item);
    }
    for (const item of data.pull?.surveys || []) {
      if (!conflictIds.has('survey:' + item.id)) await applyServerSurvey(item);
    }

    for (const conflict of data.conflicts || []) {
      const store = conflict.entity === 'client' ? 'clients' : 'surveys';
      const local = await idbGet(store, conflict.id);
      if (local) {
        local.syncState = 'conflict';
        local.serverConflict = conflict.server || null;
        await idbPut(store, local);
      }
    }
    if (data.serverNow) await metaSet('serverLastSync', data.serverNow);
    if (data.user?.id) {
      const cached = await idbGet('employees', data.user.id);
      if (cached) {
        cached.name = data.user.name;
        cached.role = data.user.role;
        cached.active = true;
        await idbPut('employees', cached);
        if (currentUser?.id === cached.id) currentUser = cached;
      }
    }
    if (currentUser?.role !== 'owner') {
      for (const id of Object.keys(ownerCostsCache)) delete ownerCostsCache[id];
    }
    applyRoleUi();
    const conflicts = (data.conflicts || []).length;
    lastSyncMessage = conflicts ? `Есть конфликтов: ${conflicts}` : 'Все изменения синхронизированы';
    if (!silent) showToast(conflicts ? 'Синхронизация завершена с конфликтом' : 'Синхронизация завершена');
    await renderSurveys();
    await renderClients($('#clientSearch')?.value || '');
    if (currentUser?.role==='owner' && $('#ownerScreen')?.classList.contains('active')) await renderOwnerDashboard();
    updateSyncUi();
    return true;
  } catch (error) {
    if (error.status === 401) {
      lastSyncMessage = 'Сессия сервера истекла — войдите снова при наличии связи';
    } else {
      lastSyncMessage = 'Сервер недоступен — продолжаем офлайн';
    }
    if (!silent) showToast(lastSyncMessage);
    updateSyncUi();
    return false;
  } finally {
    syncInFlight = false;
  }
}

function syncLabel(state) {
  if (state === 'synced') return 'Синхронизировано';
  if (state === 'pending') return 'Ожидает отправки';
  if (state === 'conflict') return 'Нужно проверить';
  return 'На устройстве';
}
function syncClass(state) {
  if (state === 'synced') return 'sync-ok';
  if (state === 'conflict') return 'sync-conflict';
  return 'sync-local';
}

async function updateSyncUi() {
  const status = $('#syncStatusText');
  const detail = $('#syncStatusDetail');
  const button = $('#syncNowBtn');
  if (!status || !detail || !button) return;
  const token = await metaGet('serverToken', '');
  if (!API_ENABLED) {
    status.textContent = 'Локальный DEV';
    detail.textContent = 'Сервер DEV ещё не настроен. Замеры сохраняются локально, без отправки на основной сайт.';
    button.disabled = true;
    return;
  }
  if (!navigator.onLine) {
    status.textContent = 'Офлайн';
    detail.textContent = lastSyncMessage || 'Все изменения сохраняются на телефоне.';
    button.disabled = true;
    return;
  }
  if (!token) {
    status.textContent = 'Нет серверной сессии';
    detail.textContent = 'Войдите в приложение при наличии интернета.';
    button.disabled = true;
    return;
  }
  status.textContent = syncInFlight ? 'Синхронизация…' : 'Сервер подключён';
  detail.textContent = lastSyncMessage || 'Изменения отправляются в общую базу.';
  button.disabled = syncInFlight;
}

function updateNetworkState() {
  const badge = $('#networkBadge');
  const online = navigator.onLine;
  badge.classList.toggle('offline', !online);
  $('span:last-child', badge).textContent = online ? 'Онлайн' : 'Офлайн';
  updateSyncUi();
}

async function updateLocalStorageStatus(requestPersistent=false) {
  const output=$('#storageStatusDetail');
  if(!output)return;
  try{
    const status=await inspectLocalStorage({requestPersistent});
    if(!status.supported){output.textContent='Браузер не предоставляет сведения о хранилище.';return}
    const free=status.available===null?'':(' · свободно около '+Math.floor(status.available/1048576)+' МБ');
    if(status.low)output.textContent='Мало свободной памяти. Сохраните резервную копию отдельно.'+free;
    else if(status.persistent)output.textContent='Браузер разрешил защиту от автоматической очистки.'+free;
    else output.textContent='Браузер не подтвердил защиту от автоматической очистки. Сохраняйте копию отдельно.'+free;
  }catch{output.textContent='Не удалось проверить состояние хранилища. Сохраните резервную копию отдельно.'}
}

function applyRoleUi() {
  const isOwner = currentUser?.role === 'owner';
  $('#backupExportPanel')?.classList.toggle('hidden',!isOwner);
  const heading=$('#mainView .topbar .eyebrow');
  if (heading) heading.textContent=(isOwner?'КД УПРАВЛЕНИЕ':'КД ЗАМЕРЩИК')+(IS_PREVIEW?' · DEV':'')+(location.pathname.includes('/dev-tools-v4/')?' · НОВАЯ СБОРКА':'');
  $('#ownerNavBtn')?.classList.toggle('hidden', !isOwner);
  $('#teamNavBtn')?.classList.toggle('hidden', !isOwner);
  $('#openTeamBtn')?.classList.toggle('hidden', !isOwner);
  if (!isOwner && ($('#teamScreen')?.classList.contains('active') || $('#ownerScreen')?.classList.contains('active') || $('#ownerQuickScreen')?.classList.contains('active'))) switchScreen('surveys');
  $('#profileBtn').textContent = (currentUser?.name || 'КД').split(/\s+/).slice(0,2).map(x => x[0]).join('').toUpperCase();
}
let threeDImport = null;
async function open3DCalculator() {
  if (!currentUser) return;
  switchScreen('threeD');
  try {
    if (!threeDImport) threeDImport = import('./3d-calculator.js');
    const module = await threeDImport;
    if (document.querySelector('#threeDScreen')?.classList.contains('active')) module.mount3DCalculator(document.querySelector('#kd3dRoot'));
  } catch (error) {
    threeDImport = null;
    console.error('3D calculator load failed', error);
    const host = document.querySelector('#kd3dRoot');
    if (host) host.textContent = 'Не удалось загрузить 3D. Проверьте подключение или обновите DEV.';
  }
}
// Opt-in development shell is unavailable on production and staging APIs.
let v2Home = null;
function v2LocalPreviewEnabled() {
  if (!['localhost','127.0.0.1'].includes(location.hostname) || API_ENABLED) return false;
  const requested = new URLSearchParams(location.search).get('ui');
  try {
    if(requested==='legacy') sessionStorage.removeItem('kd-v2-local-preview');
    if(requested==='v2') sessionStorage.setItem('kd-v2-local-preview','1');
    return sessionStorage.getItem('kd-v2-local-preview')==='1';
  } catch { return requested==='v2'; }
}
// Local opt-in editor: only explicit save can create a survey. No live API.
function v2DraftAccessible(survey,user){
  return Boolean(survey&&!isSwingTestSurvey(survey)&&!isV2BasketSurvey(survey)&&!survey.archived&&survey.status==='draft'&&user&&(user.role==='owner'||survey.createdBy===user.id));
}
async function listV2QuoteTargets(){
  if(!v2LocalPreviewEnabled()||!currentUser)throw new Error('Локальный режим недоступен');
  return (await idbGetAll('surveys')).filter(s=>v2DraftAccessible(s,currentUser))
    .sort((a,b)=>String(b.updatedAt||'').localeCompare(String(a.updatedAt||'')))
    .map(s=>({id:s.id,label:displaySurveyNumber(s)+' · '+(s.address||s.clientName||'Без адреса')}));
}
let v2QuoteSaving=false;
async function saveV2SlidingQuote(input,targetId){
  if(v2QuoteSaving||!v2LocalPreviewEnabled()||!currentUser)throw new Error('Сохранение недоступно');
  const user=currentUser;
  v2QuoteSaving=true;
  try{
    const {buildSlidingCalculation}=await import('./v2-product-editor.js');
    if(currentUser!==user)throw new Error('Войдите в приложение повторно');
    const item=buildSlidingCalculation(input,makeId('sliding'));
    let survey;
    if(targetId){
      survey=await idbGet('surveys',targetId);
      if(currentUser!==user||!v2DraftAccessible(survey,user))throw new Error('Черновик недоступен или уже завершён');
      const rows=surveyCalculations(survey);
      item.estimateRole=rows.some(row=>row.type==='sliding'&&estimateRole(row,rows)==='included')?'alternative':'included';
      survey.configuration={...survey.configuration,calculations:[...rows,item]};
      survey.schemaVersion=Math.max(4,Number(survey.schemaVersion)||0);
      survey.updatedAt=new Date().toISOString();survey.syncState='local';
      syncSurveyWorkTypes(survey);
      await idbPut('surveys',survey);
    }else{
      survey=await createSurvey({name:'',phone:'',address:'',note:'',workTypes:[],initialCalculation:item});
    }
    return survey.id;
  }finally{v2QuoteSaving=false}
}
// Opt-in synthetic pricing and explicit save only in the isolated local preview.
function artReferenceDemoEnabled(){return v2LocalPreviewEnabled()&&!API_ENABLED&&new URLSearchParams(location.search).get('artDemo')==='1';}
async function requestArtReferenceDemo(input){
  const user=currentUser;
  if(!artReferenceDemoEnabled()||!user||!['owner','surveyor'].includes(user.role))throw Error('Учебный расчёт недоступен');
  const {makeArtReferenceEstimate}=await import('./v2-estimate-quote.js');
  if(currentUser!==user||!artReferenceDemoEnabled())throw Error('Учебный расчёт недоступен');
  return makeArtReferenceEstimate(input);
}
function swingDemoEnabled(){return v2LocalPreviewEnabled()&&!API_ENABLED&&new URLSearchParams(location.search).get('swingDemo')==='1';}
async function requestSwingDemo(input){
  if(!swingDemoEnabled()||!currentUser)throw new Error('Тестовый расчёт недоступен');
  const user=currentUser;
  const {makeSwingDemoQuote}=await import('./simple-gate-quote.js');
  if(currentUser!==user)throw new Error('Войдите повторно');
  return makeSwingDemoQuote(input,user.role);
}
async function saveSwingDemo(input){
  if(!swingDemoEnabled()||!currentUser||v2QuoteSaving)throw new Error('Сохранение недоступно');
  const user=currentUser;
  v2QuoteSaving=true;
  try{
    const reply=await requestSwingDemo(input);
    const {buildSwingCalculation}=await import('./simple-gate-quote.js');
    if(currentUser!==user||!reply.customer.test||API_ENABLED)throw new Error('Сохранение недоступно');
    const item=buildSwingCalculation(reply,makeId('simpleSwing'));
    const survey=await createSurvey({name:'',phone:'',address:'',note:'ТЕСТ: условные тарифы, не коммерческое предложение',workTypes:[],initialCalculation:item});
    return survey.id;
  }finally{v2QuoteSaving=false}
}
// Dedicated local-only basket record. No client mutation or price persistence.
async function listV2BasketClients(){
  if(!v2LocalPreviewEnabled()||API_ENABLED||!currentUser)throw Error('Локальный режим недоступен');
  return (await idbGetAll('clients')).map(c=>({id:c.id,label:[c.name||'Контакт',c.phone,c.address].filter(Boolean).join(' · ')}));
}
async function saveV2Basket(items,basketId,clientId,sitePlacements=[],baseUpdatedAt=null){
  if(!v2LocalPreviewEnabled()||API_ENABLED||!currentUser||v2QuoteSaving)throw Error('Сохранение недоступно');
  if(typeof basketId!=='string'||!/^[a-f0-9-]{36}$/.test(basketId)||typeof clientId!=='string')throw Error('Некорректный черновик');
  const user=currentUser;v2QuoteSaving=true;
  try{
    const {readBasket}=await import('./v2-basket.js');
    const rows=readBasket(items);
    if(!rows.length||rows.length!==items.length)throw Error('Проверьте все позиции черновика');
    const {normalizeSitePlacements}=await import('./v2-site-geometry.js');
    const placements=normalizeSitePlacements(rows,sitePlacements);
    const id='sv-basket-'+basketId,existing=await idbGet('surveys',id);
    if(existing&&(!isV2BasketSurvey(existing)||existing.createdBy!==user.id||existing.archived||existing.status!=='draft'))throw Error('Черновик недоступен');
    if(existing?(baseUpdatedAt===null||existing.updatedAt!==baseUpdatedAt):baseUpdatedAt!==null)throw Error('Замер изменился или версия черновика неизвестна. Откройте сохранённый замер. Текущие данные не перезаписаны.');
    const client=clientId?await idbGet('clients',clientId):null;
    if(clientId&&!client)throw Error('Карточка клиента не найдена');
    if(currentUser!==user||API_ENABLED)throw Error('Войдите повторно');
    const now=new Date(Math.max(Date.now(),existing?Date.parse(existing.updatedAt)+1:0)).toISOString();
    const survey={...(existing||{id,number:await nextSurveyNumber(),localNumber:'',createdBy:user.id,createdByName:user.name,createdAt:now,serverRevision:0,archived:false,schemaVersion:4,note:''}),
      clientId:client?.id||'',clientName:client?.name||'',clientPhone:client?.phone||'',address:client?.address||'',
      updatedAt:now,status:'draft',syncState:'local',workTypes:[],
      configuration:{basketDraft:{version:1,items:rows,sitePlacements:placements}}};
    if(currentUser!==user||API_ENABLED)throw Error('Войдите повторно');
    // Compare all persisted fields except the edit timestamp. An identical save
    // must not invalidate a linked order's payment/fulfillment plans. Keep the
    // conservative order-version guard for every actual change (including address).
    const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])])):value;
    const equivalent=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
    const withoutTimestamp=({updatedAt,...rest})=>rest;
    // Recheck the row observed during this save inside the write transaction.
    // This guards the read/write gap, not a draft restored earlier in another tab.
    await new Promise((resolve,reject)=>{
      const transaction=db.transaction('surveys','readwrite'),store=transaction.objectStore('surveys');let problem=null;
      transaction.oncomplete=()=>resolve();transaction.onabort=()=>reject(problem||transaction.error||Error('Сохранение прервано'));transaction.onerror=()=>{problem=problem||transaction.error||Error('Ошибка сохранения')};
      const req=store.get(id);req.onsuccess=()=>{try{
        if(currentUser!==user||API_ENABLED)throw Error('Войдите повторно');
        const latest=req.result||null;
        if(!equivalent(latest,existing))throw Error('Замер изменился. Откройте сохранённую версию перед повторным сохранением.');
        if(latest&&equivalent(withoutTimestamp(latest),withoutTimestamp(survey)))return;
        store.put(survey);
      }catch(e){problem=e;transaction.abort()}};
    });
    return id;
  }finally{v2QuoteSaving=false}
}
async function restoreV2Basket(id,target=null){
  const survey=await idbGet('surveys',id);
  if(!v2Home||!v2LocalPreviewEnabled()||API_ENABLED||!isV2BasketSurvey(survey)||survey.createdBy!==currentUser?.id||survey.archived||survey.status!=='draft')return showToast('Черновик недоступен');
  if(!v2Home.restoreBasket(survey.configuration.basketDraft.items,id.slice('sv-basket-'.length),survey.clientId||'',target,survey.configuration.basketDraft.sitePlacements===undefined?[]:survey.configuration.basketDraft.sitePlacements,survey.updatedAt))return;
  $('#surveyDetailsDialog').close();switchScreen('v2Home');
}
async function prepareV2Home() {
  if(!v2LocalPreviewEnabled() || !currentUser || v2Home) return;
  const user=currentUser;
  try {
    const {mountV2Home}=await import('./v2-home.js');
    if(currentUser!==user || v2Home) return;
    const {createLocalSalesStore}=await import('./v2-sales-store.js');
    const {createLocalOrderStore}=await import('./v2-order-store.js');
    const {createTrainingStore}=await import('./v2-production-store.js');
    const {createTrainingStockStore}=await import('./v2-stock-store.js');
    const {createOwnerAgendaReader}=await import('./v2-owner-agenda-reader.js');
    const {createManualTaskStore}=await import('./v2-manual-task-store.js');
    const {createTrainingQualityStore}=await import('./v2-quality-store.js');
    const {createTrainingFinanceStore}=await import('./v2-finance-store.js');
    if(currentUser!==user||v2Home)return;
    const salesContext=workspace=>{
      const role=user.role==='owner'&&workspace==='owner'?'owner':'surveyor';
      const active=()=>currentUser===user&&!API_ENABLED&&v2LocalPreviewEnabled();
      const accessible=s=>s&&!s.archived&&!isSwingTestSurvey(s)&&(role==='owner'||s.createdBy===user.id);
      return {store:createLocalSalesStore(db,{id:user.id,role},active),listLinks:async()=>{
        if(!active())throw Error('Войдите повторно');
        const [clients,surveys]=await Promise.all([idbGetAll('clients'),idbGetAll('surveys')]);
        if(!active())throw Error('Войдите повторно');
        return {clients:clients.map(c=>({id:c.id,label:[c.name||'Контакт',c.phone].filter(Boolean).join(' · ')})),surveys:surveys.filter(accessible).map(s=>({id:s.id,clientId:s.clientId||'',proposalAvailable:isV2BasketSurvey(s),label:displaySurveyNumber(s)+' · '+(s.address||'Без адреса')}))};
      },openSurvey:async(id,{proposal=false}={})=>{const s=await idbGet('surveys',id);if(!active()||!accessible(s))throw Error('Замер недоступен');if(proposal&&!isV2BasketSurvey(s))throw Error('Черновик комплектации недоступен');switchScreen('surveys');await renderSurveys();if(!active())throw Error('Войдите повторно');await openSurveyDetails(id);if(proposal){const section=$('#surveyDetailsContent [data-basket-proposal]')?.closest('details');if(section){section.open=true;section.scrollIntoView({block:'nearest'})}}}};
    };
    const orderContext=workspace=>{const actor={id:user.id,role:user.role==='owner'&&workspace==='owner'?'owner':'surveyor'};return {actor,store:createLocalOrderStore(db,actor,()=>currentUser===user&&!API_ENABLED&&v2LocalPreviewEnabled())}};
    const productionContext=user.role==='owner'?()=>{const active=()=>currentUser===user&&!API_ENABLED&&v2LocalPreviewEnabled();const actor={id:user.id,role:'owner'};return {actor,store:createTrainingStore(db,actor,active),orderStore:createLocalOrderStore(db,actor,active)}}:null;
    const stockContext=user.role==='owner'?()=>{const active=()=>currentUser===user&&!API_ENABLED&&v2LocalPreviewEnabled();const actor={id:user.id,role:'owner'};return {actor,store:createTrainingStockStore(db,actor,active),orderStore:createLocalOrderStore(db,actor,active)}}:null;
    const financeContext=user.role==='owner'?()=>{const active=()=>currentUser===user&&!API_ENABLED&&v2LocalPreviewEnabled();const actor={id:user.id,role:'owner'};return {actor,store:createTrainingFinanceStore(db,actor,active),orderStore:createLocalOrderStore(db,actor,active)}}:null;
    const marketingContext=user.role==='owner'?()=>{const active=()=>currentUser===user&&!API_ENABLED&&v2LocalPreviewEnabled();const actor={id:user.id,role:'owner'};return {actor,store:createTrainingQualityStore(db,actor,active),readSources:()=>new Promise((resolve,reject)=>{if(!active()){reject(Error('Войдите повторно'));return}try{const tx=db.transaction(['meta'],'readonly'),meta=tx.objectStore('meta'),range=p=>IDBKeyRange.bound(p,p+'\uffff'),l=meta.getAll(range('kd-v2-sales-draft:')),o=meta.getAll(range('kd-v2-order-draft:'));tx.oncomplete=()=>active()?resolve({leads:l.result.map(x=>x.value),orders:o.result.map(x=>x.value)}):reject(Error('Войдите повторно'));tx.onabort=()=>reject(tx.error||Error('Не удалось прочитать CRM'));tx.onerror=()=>reject(tx.error||Error('Не удалось прочитать CRM'))}catch(e){reject(e)}})}}:null;
    const assistantContext=user.role==='owner'?()=>{const active=()=>currentUser===user&&!API_ENABLED&&v2LocalPreviewEnabled();const actor={id:user.id,role:'owner'};return {actor,readAgenda:createOwnerAgendaReader(db,actor,active),manualStore:createManualTaskStore(db,actor,active)}}:null;
    v2Home=mountV2Home({
      salesContext,orderContext,productionContext,stockContext,financeContext,marketingContext,assistantContext,
      role:user.role,userId:user.id,
      navigate:switchScreen,
      newSurvey:()=>$('#newSurveyBtn').click(),
      open3D:open3DCalculator,
      listQuoteTargets:listV2QuoteTargets,
      saveQuote:saveV2SlidingQuote,
      saveBasket:saveV2Basket,listBasketClients:listV2BasketClients,
      quoteEstimate:artReferenceDemoEnabled()?requestArtReferenceDemo:null,
      quoteEstimateReference:artReferenceDemoEnabled(),
      quoteSwing:swingDemoEnabled()?requestSwingDemo:null,
      saveSwing:swingDemoEnabled()?saveSwingDemo:null,
      openSavedQuote:async id=>{switchScreen('surveys');await renderSurveys();await openSurveyDetails(id);showToast('Расчёт сохранён в замере');}
    });
    const resume=new URLSearchParams(location.search).has('resumeSurvey');
    if(!resume && !document.querySelector('dialog[open]') &&
        document.querySelector(user.role==='owner'?'#ownerScreen.active':'#surveysScreen.active')){
      switchScreen('v2Home');
    }
  } catch(error) { console.warn('V2 local preview unavailable',error); }
}
function switchScreen(name) {
  if(name==='v2Home'&&!v2Home) name=currentUser?.role==='owner'?'owner':'surveys';
  if (['owner','ownerQuick','team'].includes(name) && currentUser?.role!=='owner') name='surveys';
  const titles = { v2Home:'Главная · DEV', owner: v2Home?'Расчётная экономика':'КД Управление', ownerQuick:'Быстрый расчёт', surveys: 'Замеры', threeD: '3D расчёт', clients: 'Клиенты', team: 'Сотрудники', settings: 'Ещё' };
  $$('.screen').forEach(el => el.classList.remove('active'));
  $(`#${name}Screen`)?.classList.add('active');
  $$('.nav-btn').forEach(btn => btn.classList.toggle('active', btn.dataset.screen === name || (name==='ownerQuick' && btn.dataset.screen==='owner')));
  $('#screenTitle').textContent = titles[name] || 'КД Замерщик';
  v2Home?.onScreen(name);
  if (name === 'owner') renderOwnerDashboard();
  if (name === 'ownerQuick' && currentUser?.role==='owner') mountOwnerQuickCalculator($('#ownerQuickRoot'),{onBack:()=>switchScreen('owner')});
  if (name === 'surveys') renderSurveys();
  if (name === 'clients') renderClients();
  if (name === 'team') renderEmployees();
  if (name === 'settings') updateSyncUi();
}

async function renderOwnerDashboard() {
  if (currentUser?.role !== 'owner') return;
  const container=$('#ownerDashboardRoot');
  if (!container) return;
  const surveys=(await idbGetAll('surveys')).filter(row=>!row.archived&&!isV2BasketSurvey(row));
  // Load the private ledger separately: it must never join synced survey JSON.
  if (API_ENABLED && navigator.onLine) {
    await Promise.all(surveys.slice(0,35).map(row=>loadOwnerCosts(row.id)));
  } else if (IS_PREVIEW) {
    for (const row of surveys) await loadOwnerCosts(row.id);
  }
  if (currentUser?.role !== 'owner') return;
  const model=buildOwnerDashboard(surveys,unifiedEstimate,row=>ownerCostsCache[row.id]||{});
  container.innerHTML=ownerDashboardHtml(model,{preview:IS_PREVIEW});
  $$('[data-owner-open]',container).forEach(button=>button.addEventListener('click',()=>openSurveyDetails(button.dataset.ownerOpen)));
  $('[data-owner-go-surveys]',container)?.addEventListener('click',()=>switchScreen('surveys'));
  $('[data-owner-quick]',container)?.addEventListener('click',()=>switchScreen('ownerQuick'));
  $('[data-owner-show-orders]',container)?.addEventListener('click',()=>container.querySelector('[data-owner-orders]')?.scrollIntoView({behavior:'smooth',block:'start'}));
}

async function renderSurveys() {
  let surveys = (await idbGetAll('surveys')).filter(x => !x.archived).sort((a,b) => String(b.createdAt||'').localeCompare(String(a.createdAt||'')));
  if (currentSurveyFilter !== 'all') surveys = surveys.filter(x => x.status === currentSurveyFilter);
  const search = String($('#surveySearch')?.value || '').trim().toLocaleLowerCase('ru-RU');
  const digits = search.replace(/\D/g, '');
  const phoneSearch = digits.length === 11 && /^[78]/.test(digits) ? '7' + digits.slice(1) : digits;
  if (search) surveys = surveys.filter(x =>
    [displaySurveyNumber(x), x.clientName, x.clientPhone, x.address, x.note]
      .some(value => String(value || '').toLocaleLowerCase('ru-RU').includes(search)) ||
    (phoneSearch.length >= 3 && String(x.clientPhone || '').replace(/\D/g, '').includes(phoneSearch))
  );
  $('#surveysCounter').textContent = `${surveys.length} ${plural(surveys.length, ['замер','замера','замеров'])}`;
  const empty = $('#surveyEmpty');
  if (empty) {
    empty.querySelector('h3').textContent = search ? 'По вашему запросу ничего нет' : 'Замеров пока нет';
    empty.querySelector('p').textContent = search ? 'Попробуйте другой телефон, адрес или номер замера.' : 'Создайте первый замер — он сохранится на телефоне даже без интернета.';
  }
  const list = $('#surveyList');
  list.innerHTML = surveys.map(survey => `
    <article class="survey-card" data-survey-id="${survey.id}">
      <div class="card-top">
        <div>
          <div class="order-number">${escapeHtml(displaySurveyNumber(survey))}</div>
          <div class="card-name">${escapeHtml(survey.clientName || survey.clientPhone || 'Контакт не указан')}</div>
          <div class="card-address">${escapeHtml(survey.address || 'Адрес пока не указан')}</div>
        </div>
        <span class="status-pill ${survey.status}">${survey.status === 'ready' ? 'Готов' : 'Черновик'}</span>
      </div>
      <div class="badge-row">${isV2BasketSurvey(survey)?'<span class="type-badge">'+survey.configuration.basketDraft.items.length+' изд. · цена не подтверждена</span>':calculationWorkTypes(survey).length ? calculationWorkTypes(survey).map(type => `<span class="type-badge ${WORK_TYPES[type]?.className || ''}">${WORK_TYPES[type]?.short || type}</span>`).join('') : '<span class="type-badge">Расчётов пока нет</span>'}</div>
       ${surveyCalculations(survey).length === 1 ? `<div class="survey-card-total"><span>Цена варианта</span><b>${formatMoney(surveyCalculations(survey)[0].total)}</b></div>` : surveyCalculations(survey).length > 1 ? `<div class="survey-card-variants"><b>${surveyCalculations(survey).length} расчёта</b><span>Варианты — не общая сумма</span></div>` : ''}
      <div class="survey-card-actions">
        <button type="button" class="open-survey-btn v3-open-survey" data-open-survey="${survey.id}">Открыть замер →</button>
      </div>
      <div class="sync-row"><span>${formatDate(survey.updatedAt)}</span><span class="${syncClass(survey.syncState)}">${syncLabel(survey.syncState)}</span></div>
    </article>`).join('');
  $('#surveyEmpty').hidden = surveys.length > 0;
  list.querySelectorAll('[data-quick-calculation]').forEach(button => button.addEventListener('click', event => {
    event.stopPropagation();
    openCalculationPicker(button.dataset.quickCalculation);
  }));
  list.querySelectorAll('[data-open-survey]').forEach(button => button.addEventListener('click', event => {
    event.stopPropagation();
    openSurveyDetails(button.dataset.openSurvey);
  }));
  list.querySelectorAll('.survey-card').forEach(card => card.addEventListener('click', () => openSurveyDetails(card.dataset.surveyId)));
}

async function renderClients(query = '') {
  const q = query.trim().toLowerCase();
  let clients = (await idbGetAll('clients')).sort((a,b) => String(b.updatedAt||'').localeCompare(String(a.updatedAt||'')));
  if (q) clients = clients.filter(x => `${x.name} ${x.phone} ${x.address}`.toLowerCase().includes(q));
  $('#clientList').innerHTML = clients.map(client => `
    <article class="client-card">
      <div class="client-main"><div class="client-name">${escapeHtml(client.name || client.phone || 'Контакт')}</div><div class="client-meta">${escapeHtml(client.address || 'Адрес не указан')}${client.name ? '' : ' · имя добавим при договоре'}</div></div>
      <a class="client-phone" href="tel:${String(client.phone||'').replace(/\D/g,'')}">${escapeHtml(client.phone)}</a>
    </article>`).join('');
  $('#clientEmpty').hidden = clients.length > 0;
}

async function fetchServerEmployees() {
  if (!API_ENABLED || !navigator.onLine || !(await metaGet('serverToken',''))) return null;
  const data = await apiRequest('/users');
  for (const emp of data.users || []) {
    const existing = await idbGet('employees', emp.id);
    await idbPut('employees', {
      ...existing, ...emp, id:emp.id, login:emp.login, name:emp.name, role:emp.role,
      active:!!emp.active, source:'server-directory', updatedAt:emp.updatedAt, createdAt:emp.createdAt
    });
  }
  return data.users || [];
}

async function renderEmployees() {
  if (currentUser?.role !== 'owner') return;
  try { await fetchServerEmployees(); } catch (error) { lastSyncMessage = 'Список сотрудников показан из офлайн-кэша'; }
  let employees = (await idbGetAll('employees')).filter(x => !x.previewOnly || IS_PREVIEW);
  if (currentUser?.id?.startsWith('admin:') && !employees.some(x => x.id === currentUser.id)) employees.unshift(currentUser);
  employees.sort((a,b) => Number(b.active) - Number(a.active) || String(a.name).localeCompare(String(b.name),'ru'));
  $('#employeeList').innerHTML = employees.map(emp => `
    <article class="employee-card ${emp.active ? '' : 'inactive'}">
      <div class="employee-main">
        <div class="employee-name">${escapeHtml(emp.name)}</div>
        <div class="employee-meta">${emp.login ? `Логин: ${escapeHtml(emp.login)} · ` : ''}${emp.active ? 'доступ активен' : 'доступ отключён'}</div>
        <span class="role-chip">${ROLE_LABELS[emp.role] || emp.role}</span>
      </div>
      <div class="inline-actions">
        ${emp.id?.startsWith('admin:') ? '<span class="role-chip">Главный доступ</span>' : `<button class="mini-btn" data-edit-employee="${emp.id}" type="button">Изменить</button>`}
        ${emp.id !== currentUser.id && !emp.id?.startsWith('admin:') ? `<button class="mini-btn ${emp.active ? 'danger' : ''}" data-toggle-employee="${emp.id}" type="button">${emp.active ? 'Отключить' : 'Включить'}</button>` : ''}
      </div>
    </article>`).join('');
  $$('[data-edit-employee]').forEach(btn => btn.addEventListener('click', () => openEmployeeDialog(btn.dataset.editEmployee)));
  $$('[data-toggle-employee]').forEach(btn => btn.addEventListener('click', () => toggleEmployee(btn.dataset.toggleEmployee)));
}


function surveyHasLinearPlan(survey) {
  const types = unifiedEstimate(survey).selected.map(item=>item.type);
  const existingLines = survey?.configuration?.sitePlan?.lines;
  return types.includes('gates') || types.includes('fence') || (Array.isArray(existingLines) && existingLines.length > 0);
}

function surveyPlanSummaryHtml(survey) {
  if (!surveyHasLinearPlan(survey)) return '';
  const estimate=unifiedEstimate(survey);
  const active=estimate.selected.filter(item=>item.type==='gates'||item.type==='fence');
  const current=survey?.configuration?.sitePlan;
  const lines=Array.isArray(current?.lines)?current.lines:[];
  const proposal=planFromCalculations(active);
  const warnings=lines.length ? planDifferences(current,active) : [];
  const quoteWarnings=proposal.skipped;
  const warningsHtml= [...new Set([...warnings,...quoteWarnings])]
    .map(note=>`<p>⚠ ${escapeHtml(note)}</p>`).join('');
  if(!lines.length) return `<section class="details-section v3-plan-overview" aria-label="Схема объекта">
    <div class="section-head compact"><div><h3>Схема объекта</h3>
      <p class="muted">Ворота, забор и столбы на одной наглядной схеме.</p></div></div>
    <div class="plan-empty-card">
      <div><b>Пока нет схемы</b><span>Возьмём размеры выбранных изделий из расчётов, без повторного ввода.</span></div>
      <div class="plan-empty-actions">
        ${proposal.sitePlan ? `<button class="btn btn-primary" data-build-plan-from-calcs="${escapeHtml(survey.id)}" type="button">Создать из расчётов</button>` : ''}
        <button class="btn btn-secondary" data-edit-plan="${escapeHtml(survey.id)}" type="button">Нарисовать вручную</button>
      </div>
    </div>
    ${warningsHtml ? `<div class="plan-quote-warnings">${warningsHtml}</div>` : ''}
  </section>`;
  const total=lines.reduce((sum,line)=>sum+lineWidth(line),0);
  const postCount=lines.reduce((sum,line)=>sum+(line.items||[]).filter(item=>item.type==='post').length,0);
  const newPosts=lines.reduce((sum,line)=>sum+(line.items||[]).filter(item=>item.type==='post'&&item.state!=='existing').length,0);
  return `<section class="details-section v3-plan-overview" aria-label="Схема объекта">
    <div class="section-head compact"><div><h3>Схема объекта</h3><p class="muted">${lines.length} ${plural(lines.length,['линия','линии','линий'])} · ${trimNumber(total)} м</p></div></div>
    <div class="plan-mini-preview">${lines.map(line=>miniLineHtml(line)).join('')}</div>
    <div class="plan-post-summary">На эскизе столбов: <b>${postCount}</b>, из них новых: <b>${newPosts}</b>.</div>
    <p class="plan-disclaimer">Эскиз по выбранным расчётам. Места общих столбов, пролёты с проёмами и привязку к объекту нужно подтвердить на замере. Количество столбов на разных линиях пока не объединяется, цены не меняются.</p>
    ${warningsHtml ? `<div class="plan-quote-warnings">${warningsHtml}</div>` : ''}
    ${warnings.length ? `<button class="btn btn-secondary btn-block plan-update-linked" data-refresh-plan-sizes="${escapeHtml(survey.id)}" type="button">↻ Обновить размеры из расчётов</button>` : ''}
    <button class="btn btn-secondary btn-block" data-edit-plan="${escapeHtml(survey.id)}" type="button">Редактировать расположение и столбы →</button>
  </section>`;
}

async function createPlanFromSavedCalculations(surveyId) {
  const survey=await idbGet('surveys',surveyId);
  if (!survey || survey?.configuration?.sitePlan?.lines?.length) {
    return showToast('Схема уже есть. Откройте её для редактирования.');
  }
  const selected=unifiedEstimate(survey).selected.filter(item=>['gates','fence'].includes(item.type));
  const {sitePlan,skipped}=planFromCalculations(selected);
  if(!sitePlan) return showToast('Нет участков без проёмов или ворот с сохранёнными размерами.');
  survey.configuration={...(survey.configuration||{}),sitePlan};
  survey.updatedAt=new Date().toISOString();
  survey.syncState=API_ENABLED?'pending':'local';
  survey.schemaVersion=Math.max(Number(survey.schemaVersion)||0,4);
  await idbPut('surveys',survey);
  showToast(skipped.length ? 'Эскиз создан. Проверьте участки с проёмами.' : 'Схема создана из размеров расчётов');
  await renderSurveys();
  if($('#surveyDetailsDialog').open) $('#surveyDetailsDialog').close();
  await openSurveyDetails(survey.id, {openExtra:true});
  if(API_ENABLED && navigator.onLine) syncNow({silent:true});
}

async function refreshPlanSizesFromQuotes(surveyId) {
  const survey=await idbGet('surveys',surveyId);
  const plan=survey?.configuration?.sitePlan;
  if(!plan?.lines?.length) return;
  if(!window.confirm('Обновить размеры элементов по сохранённым расчётам? Расположение и столбы останутся прежними; стоимость заказа не изменится.')) return;
  const active=unifiedEstimate(survey).selected.filter(item=>['gates','fence'].includes(item.type));
  const result=updateLinkedPlanSizes(plan,active);
  survey.configuration={...survey.configuration,sitePlan:result.sitePlan};
  survey.updatedAt=new Date().toISOString();
  survey.syncState=API_ENABLED?'pending':'local';
  await idbPut('surveys',survey);
  await renderSurveys();
  if($('#surveyDetailsDialog').open)$('#surveyDetailsDialog').close();
  await openSurveyDetails(surveyId, {openExtra:true});
  showToast(result.skipped.length ? 'Размеры обновлены частично. Проверьте предупреждения.' : 'Размеры схемы обновлены');
  if(API_ENABLED && navigator.onLine) syncNow({silent:true});
}

function miniLineHtml(line) {
  const items = Array.isArray(line?.items) ? line.items : [];
  return `<div class="mini-line">
    <div class="mini-line-name">${escapeHtml(line.name || 'Линия')}</div>
    <div class="mini-line-track">${items.map(item => `<span class="mini-plan-part ${item.type}" title="${escapeHtml(itemDescription(item))}" style="--part:${item.type === 'post' ? 0.16 :Math.max(.45,Number(item.width)||1)}"></span>`).join('')}</div>
  </div>`;
}

function currentPlanLine() {
  const lines=activePlanConfiguration?.sitePlan?.lines || [];
  return lines.find(line=>line.id===activePlanLineId) || lines[0] || null;
}

function currentPlanItem() {
  const line=currentPlanLine();
  return line?.items?.find(item=>item.id===activePlanItemId) || null;
}

async function openPlanEditor(surveyId) {
  const survey=await idbGet('surveys',surveyId);
  if (!survey || !surveyHasLinearPlan(survey)) return;
  activePlanSurveyId=survey.id;
  activePlanConfiguration=ensureSitePlan(survey.configuration,calculationWorkTypes(survey));
  activePlanLineId=activePlanConfiguration.sitePlan.lines[0].id;
  activePlanItemId='';
  activePlanQuickPost=false;
  activePlanQuickElement=false;
  planAddPickerOpen=false;
  lastPlanPostAction=null;
  activeInsertIndex=null;
  $('#insertPanel').hidden=true;
  $('#planEditor').hidden=true;
  $('#planSheetBackdrop').hidden=true;
  $('#planTitle').textContent=displaySurveyNumber(survey)+' · схема';
  setPlanVisualMode(true);
  renderPlanEditor();
  $('#planDialog').showModal();
}

let planVisualMode = true;
let activePlanQuickElement = false;
let planAddPickerOpen = false;
function renderPlanAddPicker(){
  const line=currentPlanLine();
  const selected=line?.items.find(item=>item.id===activePlanItemId);
  const text=$('#planFastAddPosition');
  if(text)text.textContent=selected
    ? 'После: '+(PLAN_ITEM_TYPES[selected.type]?.label || selected.type)
    : 'В конец линии';
  const title=$('#planAddToggleBtn .plan-fast-add-caption b');
  if(title)title.textContent=selected?'Добавить после выбранного':'Добавить в конец';
  const choices=$('#planAddChoices');
  if(choices)choices.hidden=!planAddPickerOpen;
  $('#planAddToggleBtn')?.setAttribute('aria-expanded',String(planAddPickerOpen));
}
function setPlanVisualMode(visual) {
  planVisualMode = Boolean(visual);
  const legacy = $('#planLegacyList');
  if (legacy) legacy.hidden = planVisualMode;
  $('#planDialog .plan-sheet')?.classList.toggle('plan-list-mode', !planVisualMode);
  const visualBtn = $('#planVisualModeBtn'), listBtn = $('#planListModeBtn');
  visualBtn?.classList.toggle('active', planVisualMode);
  listBtn?.classList.toggle('active', !planVisualMode);
  visualBtn?.setAttribute('aria-pressed', String(planVisualMode));
  listBtn?.setAttribute('aria-pressed', String(!planVisualMode));
}
function renderPlanEditor() {
  const lines=activePlanConfiguration?.sitePlan?.lines || [];
  let line=currentPlanLine();
  if (!line && lines.length) {
    activePlanLineId=lines[0].id;
    line=lines[0];
  }
  $('#planLineTabs').innerHTML=lines.map((item,index)=>`<button type="button" class="plan-line-tab ${item.id===activePlanLineId?'active':''}" data-plan-line="${item.id}">${escapeHtml(item.name || 'Линия '+(index+1))}</button>`).join('');
  $('#planLinesCount').textContent=String(lines.length);
  if (!line) return;
  $('#planLineName').value=line.name || '';
  $('#planLineWidth').textContent=trimNumber(lineWidth(line))+' м';
  const audit=inspectPlanLine(line);
  const auditPanel=$('#planGeometryAudit');
  if(auditPanel){
    auditPanel.classList.toggle('has-issues',audit.issues.length>0);
    auditPanel.innerHTML=audit.issues.length
      ? '<b>⚠ Проверьте схему</b><ul>'+audit.issues.map(issue=>'<li>'+escapeHtml(issue)+'</li>').join('')+'</ul><small>Размеры не менялись автоматически. Нажмите на элемент, чтобы исправить.</small>'
      : '<span>✓ Размеры проверены · '+audit.posts+' '+plural(audit.posts,['столб','столба','столбов'])+' (из них '+audit.existingPosts+' уже стоят)</span>';
  }
  $('#planItemsCount').textContent=String((line.items || []).length);
  renderPlanCanvas(line);
  renderPlanItems(line);
  renderQuickPostActions(line);
  renderQuickElementActions(line);
  renderPlanAddPicker();
  renderPlanItemEditor(line);
}

function planItemArtwork(item) {
  const line = 'fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"';
  const start = '<svg viewBox="0 0 80 65" width="100%" height="100%" aria-hidden="true">';
  if(item.type==='post') return '<svg viewBox="0 0 32 80" width="100%" height="100%" aria-hidden="true"><rect x="6" y="14" width="20" height="62" rx="2.5" fill="#96753f" stroke="#f3d28b" stroke-width="2.2"/><path d="M4 15L16 5L28 15Z" fill="#dbb46b" stroke="#f8dfa0" stroke-width="2"/><path d="M12 22V69" stroke="#e9c982" stroke-width="2.5"/></svg>';
  if(item.type==='gate') return start+'<rect x="3" y="11" width="74" height="49" rx="2" fill="#414a4c" stroke="#dcb76d" stroke-width="2"/><path d="M40 12V59M7 16L36 54M73 16L44 54" '+line+'/><path d="M8 20H35M45 20H72M8 52H35M45 52H72" stroke="#a3aba9" stroke-width="1.4"/><circle cx="36" cy="36" r="2" fill="#ead18c"/><circle cx="44" cy="36" r="2" fill="#ead18c"/></svg>';
  if(item.type==='wicket') return start+'<rect x="13" y="7" width="54" height="53" rx="2" fill="#50595b" stroke="#e4bf76" stroke-width="2.3"/><path d="M19 14H61M19 53H61M19 15L61 52" '+line+'/><circle cx="55" cy="35" r="2.5" fill="#ead18c"/></svg>';
  if(item.type==='fence') return start+'<path d="M4 16H76M4 55H76" stroke="#d3ac67" stroke-width="3"/>'+[10,23,36,49,62].map(x=>'<rect x="'+x+'" y="12" width="8" height="46" rx="1.6" fill="#767e7f" stroke="#c5c8c2" stroke-width="1"/>').join('')+'</svg>';
  return start+'<path d="M5 45H75" stroke="#d8b672" stroke-width="2.5" stroke-dasharray="6 5"/><path d="M9 26V56M71 26V56M9 39H71M9 39l9 -8M9 39l9 8M71 39l-9 -8M71 39l-9 8" '+line+'/></svg>';
}
function renderPlanCanvas(line) {
  const items=line.items || [];
  const canvas=$('#planCanvas');
  const savedScroll=canvas.scrollLeft;
  // Keep ordinary facades fully visible on a phone; only genuinely long lines scroll.
  const minimumWidth=Math.max(260,items.reduce((sum,item)=>sum+(item.type==='post'?24:55),0)+16);
  canvas.innerHTML=`<div class="plan-track plan-visual-track" style="min-width:${minimumWidth}px">${items.map((item,index)=>{
    const grow=item.type==='post' ? .33 : item.type==='gate' ? 2.6 : item.type==='wicket' ? 1.3 : item.type==='fence' ? 2 : 1.25;
    const selected=item.id===activePlanItemId?' selected':'';
    const state=item.type==='post'?(item.state==='existing'?'existing':'new'):'';
    const label=item.type==='post'?(item.state==='existing'?'Есть':'Новый'):(trimNumber(item.width)+' м');
    return `<div class="plan-part-wrap ${item.type} ${state}" style="--part:${grow}">
      <button type="button" class="plan-part ${item.type}${selected}" data-select-plan-item="${escapeHtml(item.id)}" title="${escapeHtml(itemDescription(item))}" aria-label="${item.type==='post'?'Столб, '+(item.state==='existing'?'уже стоит':'новый')+'. Нажмите для действий':escapeHtml(PLAN_ITEM_TYPES[item.type]?.label||item.type)+', '+escapeHtml(label)}">
        <span class="plan-part-shape">${planItemArtwork(item)}</span><b>${escapeHtml(item.type==='post'?'Ст.':PLAN_ITEM_TYPES[item.type]?.short||item.type)}</b><small>${escapeHtml(label)}</small>
      </button>

     </div>`;
  }).join('')}</div>`;
  canvas.scrollLeft=savedScroll;
  const hint=$('#planSwipeHint');
  if(hint) hint.hidden=canvas.scrollWidth<=canvas.clientWidth+8;
}

function renderQuickElementActions(line) {
  const panel=$('#planQuickElementActions');
  const item=currentPlanItem();
  if(!activePlanQuickElement || !item || item.type==='post'){
    panel.hidden=true; panel.innerHTML='';
  } else {
    const title=PLAN_ITEM_TYPES[item.type]?.label || 'Элемент';
    const width=Number(item.width)||1;
    const height=Number(item.height)||1.8;
    const index=line.items.findIndex(x=>x.id===item.id);
    panel.innerHTML=`<div class="plan-inline-head"><div><small>ВЫБРАННЫЙ ЭЛЕМЕНТ</small><b>${escapeHtml(title)}</b></div>
      <button type="button" data-plan-inline-dismiss aria-label="Снять выделение">✕</button></div>
      <div class="plan-inline-grid">
        <label class="plan-inline-measure"><span>Ширина, м</span><div><button type="button" data-plan-inline-step="width:-0.1" aria-label="Уменьшить ширину на 10 см">−</button>
          <input type="number" inputmode="decimal" step="0.01" min="0.1" max="100" data-plan-inline-field="width" value="${width}" aria-label="Ширина в метрах">
          <button type="button" data-plan-inline-step="width:0.1" aria-label="Увеличить ширину на 10 см">+</button></div></label>
        ${item.type!=='opening'?`<label class="plan-inline-measure"><span>Высота, м</span><div><button type="button" data-plan-inline-step="height:-0.1" aria-label="Уменьшить высоту на 10 см">−</button>
          <input type="number" inputmode="decimal" step="0.01" min="0.5" max="5" data-plan-inline-field="height" value="${height}" aria-label="Высота в метрах">
          <button type="button" data-plan-inline-step="height:0.1" aria-label="Увеличить высоту на 10 см">+</button></div></label>`:''}
      </div>
      ${item.type!=='opening'?`<label class="plan-inline-material"><span>Заполнение</span><select data-plan-inline-field="material">${materialOptions(item.material,item.type)}</select></label>`:''}
      ${item.type==='fence' ? `<div class="plan-inline-fence-tools">
        ${width>2.5 ? `<button type="button" data-plan-inline-auto-divide>↔ Разделить на секции до 2,5 м</button>`
          : width>=.4 ? `<button type="button" data-plan-inline-split>＋ Добавить столб внутри пролёта</button>` : ''}
      </div>` : ''}
      <div class="plan-inline-actions">
        <button type="button" data-plan-inline-move="-1" ${index<=0?'disabled':''}>← Левее</button>
        <button type="button" data-plan-inline-move="1" ${index>=line.items.length-1?'disabled':''}>Правее →</button>
        <button type="button" data-plan-inline-delete>Удалить</button>
      </div>`;
    panel.hidden=false;
  }
}
function renderQuickPostActions(line) {
  const quick=$('#planQuickPostActions');
  const item=currentPlanItem();
  if(!activePlanQuickPost || item?.type!=='post'){
    quick.hidden=true;
    quick.innerHTML='';
  } else {
    const index=line.items.findIndex(value=>value.id===item.id);
    const position=postMoveRange(line.items,item.id);
    quick.innerHTML=`<div class="plan-quick-head">
      <div><b>Столб ${index+1}</b><small>${item.state==='existing'?'Уже стоит':'Новый'} · ${escapeHtml(item.profile||'100×100×3')}</small></div>
      <button type="button" data-plan-post-details aria-label="Изменить профиль и параметры столба">⚙ Профиль</button>
    </div>
    <div class="plan-quick-buttons">
      <button type="button" data-plan-post-toggle>${item.state==='existing'?'＋ Считать новым':'✓ Уже стоит'}</button>
      <button type="button" data-plan-post-remove>✕ Убрать столб</button>
    </div>
    ${position ? `<label class="plan-quick-distance">
      <span>Где поставить столб? <small>Расстояние слева, м</small></span>
      <input type="number" inputmode="decimal" min="${position.min}" max="${position.max}" step="0.05" data-plan-post-position value="${position.left}">
    </label>` : ''}`;
    quick.hidden=false;
  }
  $('#undoPlanPostBtn').hidden=!lastPlanPostAction;
}

function keepPostUndo(line) {
  lastPlanPostAction={lineId:line.id,items:structuredClone(line.items)};
}
function splitFenceOnCanvas(fenceId) {
  const line=currentPlanLine();
  if(!line) return;
  const result=splitFenceWithPost(line.items,fenceId);
  if(!result.ok) return showToast(result.reason);
  keepPostUndo(line);
  line.items=result.items;
  activePlanItemId=result.postId;
  activePlanQuickPost=true;
  activeInsertIndex=null;
  $('#planEditor').hidden=true;
  $('#insertPanel').hidden=true;
  renderPlanEditor();
  syncPlanSheetBackdrop();
  showToast('Столб добавлен. Размеры пролёта разделены пополам.');
}
function autoDivideFence(fenceId) {
  const line=currentPlanLine();
  if(!line) return;
  const result=divideFenceIntoSpans(line.items,fenceId);
  if(!result.ok) return showToast(result.reason);
  keepPostUndo(line);
  line.items=result.items;
  activePlanItemId='';
  activePlanQuickPost=false;
  renderPlanEditor();
  syncPlanSheetBackdrop();
  showToast('Разделено на '+result.spans+' секции. Добавлено столбов: '+result.addedPosts);
}
function changeQuickPostState() {
  const line=currentPlanLine(),item=currentPlanItem();
  if(!line||item?.type!=='post') return;
  keepPostUndo(line);
  item.state=item.state==='existing'?'new':'existing';
  renderPlanEditor();
  showToast(item.state==='existing'?'Отметили: столб уже стоит':'Отметили: новый столб');
}
function removeQuickPost() {
  const line=currentPlanLine(),item=currentPlanItem();
  if(!line||item?.type!=='post') return;
  const result=removePostFromLine(line.items,item.id);
  if(!result.ok) return showToast(result.reason);
  keepPostUndo(line);
  line.items=result.items;
  activePlanItemId='';
  activePlanQuickPost=false;
  renderPlanEditor();
  syncPlanSheetBackdrop();
  showToast('Столб убран. Нажмите «Отменить», если нужно вернуть.');
}
function moveQuickPostToDistance(value) {
  const line=currentPlanLine(),item=currentPlanItem();
  if(!line||item?.type!=='post') return;
  const result=movePlanPost(line.items,item.id,String(value).replace(',','.'));
  if(!result.ok) return showToast(result.reason);
  keepPostUndo(line);
  line.items=result.items;
  renderPlanEditor();
  showToast('Столб перемещён. Длина линии не изменилась.');
}
function undoLastPostAction() {
  const action=lastPlanPostAction;
  if(!action) return;
  const line=(activePlanConfiguration?.sitePlan?.lines||[]).find(value=>value.id===action.lineId);
  if(!line) {lastPlanPostAction=null;return;}
  line.items=action.items;
  lastPlanPostAction=null;
  activePlanLineId=line.id;
  activePlanItemId='';
  activePlanQuickPost=false;
  $('#planEditor').hidden=true;
  $('#insertPanel').hidden=true;
  renderPlanEditor();
  syncPlanSheetBackdrop();
  showToast('Последнее действие отменено');
}

function renderPlanItems(line) {
  const items=line.items || [];
  let html='';
  for(let index=0;index<=items.length;index++){
    html+=`<div class="plan-insert-slot"><button type="button" data-plan-insert="${index}" aria-label="Добавить элемент сюда">+</button></div>`;
    if(index<items.length){
      const item=items[index];
      html+=`<article class="plan-item-row ${item.id===activePlanItemId?'selected':''}" data-select-plan-item="${item.id}">
        <span class="plan-item-order">${index+1}</span>
        <div class="plan-item-icon ${item.type}">${item.type==='post'?'│':item.type==='gate'?'▰':item.type==='wicket'?'▯':item.type==='opening'?'↔':'▥'}</div>
        <div class="plan-item-main"><b>${escapeHtml(PLAN_ITEM_TYPES[item.type]?.label || item.type)}</b><span>${escapeHtml(itemDescription(item))}</span></div>
        <span class="plan-item-chevron">›</span>
      </article>`;
    }
  }
  $('#planItems').innerHTML=html;
}

function materialOptions(selected, type) {
  const allowed=type==='fence'
    ? ['profsheet','euro_vertical','euro_horizontal']
    : ['forged','profsheet','euro_vertical','euro_horizontal','frame'];
  return allowed.map(value=>`<option value="${value}" ${value===selected?'selected':''}>${MATERIAL_LABELS[value]}</option>`).join('');
}

function renderPlanItemEditor(line) {
  const item=currentPlanItem();
  const editor=$('#planEditor');
  if(!item || (item.type==='post' && activePlanQuickPost) || activePlanQuickElement){ editor.hidden=true; return; }
  editor.hidden=false;
  $('#planEditorTitle').textContent=PLAN_ITEM_TYPES[item.type]?.label || 'Элемент';
  if(item.type==='post'){
    $('#planEditorFields').innerHTML=`
      <div class="plan-field-grid">
        <label class="field"><span>Столб</span><select data-plan-field="state"><option value="new" ${item.state==='new'?'selected':''}>Новый</option><option value="existing" ${item.state==='existing'?'selected':''}>Уже стоит</option></select></label>
        <label class="field"><span>Профиль</span><select data-plan-field="profile">
          ${['60×60×3','80×80×3','100×100×3'].map(v=>`<option value="${v}" ${v===item.profile?'selected':''}>${v}</option>`).join('')}
        </select></label>
      </div>`;
  } else {
    $('#planEditorFields').innerHTML=`
      <div class="plan-field-grid">
        <label class="field"><span>Ширина, м</span><input data-plan-field="width" type="number" min="0.1" max="100" step="0.01" inputmode="decimal" value="${Number(item.width)||1}" /></label>
        ${item.type!=='opening'?`<label class="field"><span>Высота, м</span><input data-plan-field="height" type="number" min="0.5" max="5" step="0.01" inputmode="decimal" value="${Number(item.height)||1.8}" /></label>`:''}
        ${item.type!=='opening'?`<label class="field plan-field-wide"><span>Материал</span><select data-plan-field="material">${materialOptions(item.material,item.type)}</select></label>`:''}
        ${item.type==='gate'?`<label class="field plan-field-wide"><span>Тип ворот</span><select data-plan-field="gateKind"><option value="swing" ${item.gateKind!=='sliding'?'selected':''}>Распашные</option><option value="sliding" ${item.gateKind==='sliding'?'selected':''}>Откатные</option></select></label>`:''}
      </div>`;
  }
  const index=(line.items || []).findIndex(value=>value.id===item.id);
  $('#movePlanItemLeftBtn').disabled=index<=0;
  $('#movePlanItemRightBtn').disabled=index<0 || index>=line.items.length-1;
}

function syncPlanSheetBackdrop() {
  const backdrop=$('#planSheetBackdrop');
  if (!backdrop) return;
  backdrop.hidden=Boolean($('#planEditor')?.hidden && $('#insertPanel')?.hidden);
}

function closePlanSheets() {
  activeInsertIndex=null;
  activePlanItemId='';
  activePlanQuickPost=false;
  activePlanQuickElement=false;
  $('#insertPanel').hidden=true;
  $('#planEditor').hidden=true;
  syncPlanSheetBackdrop();
  const line=currentPlanLine();
  if(line){ renderPlanCanvas(line); renderPlanItems(line); renderQuickPostActions(line); renderQuickElementActions(line); }
}

function selectPlanItem(id,quick=false) {
  activePlanItemId=id;
  activePlanQuickPost=quick && currentPlanItem()?.type==='post';
  activePlanQuickElement=quick && currentPlanItem()?.type!=='post';
  planAddPickerOpen=false;
  activeInsertIndex=null;
  $('#insertPanel').hidden=true;
  renderPlanEditor(); // Refresh the drawing and inline editor, not just the legacy sheet.
  syncPlanSheetBackdrop();
}

function showInsertPanel(index) {
  activeInsertIndex=Number(index);
  activePlanItemId='';
  activePlanQuickPost=false;
  activePlanQuickElement=false;
  $('#planEditor').hidden=true;
  $('#insertPanel').hidden=false;
  syncPlanSheetBackdrop();
  const line=currentPlanLine();
  if(line){ renderPlanCanvas(line); renderPlanItems(line); renderQuickElementActions(line); renderQuickPostActions(line); }
}

function addPlanItem(type) {
  const line=currentPlanLine();
  if(!line || !PLAN_ITEM_TYPES[type]) return;
  const index=Number.isInteger(activeInsertIndex)?Math.max(0,Math.min(line.items.length,activeInsertIndex)):line.items.length;
  const item=newItem(type);
  line.items.splice(index,0,item);
  activePlanItemId=item.id;
  activePlanQuickPost=false;
  activePlanQuickElement=false;
  activeInsertIndex=null;
  $('#insertPanel').hidden=true;
  renderPlanEditor();
  syncPlanSheetBackdrop();
}

function quickAddPlanItem(type) {
  const line=currentPlanLine();
  if(!line || !PLAN_ITEM_TYPES[type]) return;
  keepPostUndo(line);
  const currentIndex=line.items.findIndex(x=>x.id===activePlanItemId);
  const index=currentIndex>=0?currentIndex+1:line.items.length;
  const item=newItem(type);
  line.items.splice(index,0,item);
  activePlanItemId=item.id;
  activePlanQuickPost=type==='post';
  activePlanQuickElement=type!=='post';
  planAddPickerOpen=false;
  activeInsertIndex=null;
  $('#insertPanel').hidden=true;
  $('#planEditor').hidden=true;
  renderPlanEditor();
  syncPlanSheetBackdrop();
  showToast('Добавлено: '+(PLAN_ITEM_TYPES[type]?.label||type));
}
function setInlinePlanField(field,rawValue) {
  const item=currentPlanItem(),line=currentPlanLine();
  if(!item || !line || item.type==='post' || !['width','height','material'].includes(field))return;
  if(field==='height' && item.type==='opening')return;
  let value=rawValue;
  if(field==='width' || field==='height'){
    value=Number(String(rawValue).replace(',','.'));
    if(!Number.isFinite(value)||value<=0)return showToast('Укажите корректный размер');
    const min=field==='width'?.1:.5;
    const max=field==='width'?100:5;
    value=Math.round(Math.max(min,Math.min(max,value))*100)/100;
  } else {
    if(!['profsheet','euro_vertical','euro_horizontal','forged','frame'].includes(value))return;
  }
  if(item[field]===value)return;
  keepPostUndo(line);
  item[field]=value;
  renderPlanEditor();
}
function movePlanItem(direction) {
  const line=currentPlanLine(), item=currentPlanItem();
  if(!line || !item) return;
  const from=line.items.findIndex(value=>value.id===item.id);
  const to=from+direction;
  if(from<0 || to<0 || to>=line.items.length) return;
  keepPostUndo(line);
  [line.items[from],line.items[to]]=[line.items[to],line.items[from]];
  renderPlanEditor();
}

function deletePlanItem() {
  const line=currentPlanLine(),item=currentPlanItem();
  if(!line||!item) return;
  if(item.type==='post'){
    const result=removePostFromLine(line.items,item.id);
    if(!result.ok) return showToast(result.reason);
    keepPostUndo(line);
    line.items=result.items;
  } else {
    keepPostUndo(line);
    line.items=line.items.filter(value=>value.id!==item.id);
  }
  activePlanItemId='';
  activePlanQuickPost=false;
  activePlanQuickElement=false;
  renderPlanEditor();
  syncPlanSheetBackdrop();
}

function addPlanLine() {
  const lines=activePlanConfiguration?.sitePlan?.lines;
  if(!lines) return;
  const line=newLine([],lines.length);
  lines.push(line);
  activePlanLineId=line.id;
  activePlanItemId='';
  activePlanQuickPost=false;
  lastPlanPostAction=null;
  activeInsertIndex=null;
  $('#insertPanel').hidden=true;
  $('#planEditor').hidden=true;
  syncPlanSheetBackdrop();
  renderPlanEditor();
}

function deletePlanLine() {
  const lines=activePlanConfiguration?.sitePlan?.lines;
  if(!lines || lines.length<=1) return showToast('В схеме должна остаться хотя бы одна линия');
  const index=lines.findIndex(line=>line.id===activePlanLineId);
  if(index<0) return;
  lines.splice(index,1);
  activePlanLineId=lines[Math.max(0,index-1)]?.id || lines[0]?.id || '';
  activePlanItemId='';
  activePlanQuickPost=false;
  lastPlanPostAction=null;
  activeInsertIndex=null;
  $('#insertPanel').hidden=true;
  $('#planEditor').hidden=true;
  syncPlanSheetBackdrop();
  renderPlanEditor();
}

async function savePlan() {
  const survey=await idbGet('surveys',activePlanSurveyId);
  if(!survey || !activePlanConfiguration) return;
  survey.configuration={...(survey.configuration||{}),sitePlan:activePlanConfiguration.sitePlan};
  survey.updatedAt=new Date().toISOString();
  survey.syncState=API_ENABLED?'pending':'local';
  survey.schemaVersion=Math.max(Number(survey.schemaVersion)||0,4);
  await idbPut('surveys',survey);
  $('#planDialog').close();
  showToast('Схема сохранена');
  if($('#surveyDetailsDialog').open) $('#surveyDetailsDialog').close();
  await openSurveyDetails(survey.id, {openExtra:true});
  if(API_ENABLED && navigator.onLine) syncNow({silent:true});
}


function surveyCalculations(survey) {
  const rows = survey?.configuration?.calculations;
  return Array.isArray(rows) ? rows : [];
}
// Only selected products contribute to the unified estimate. A second quote
// for the same product type defaults to "alternative", never silently doubling
// the customer's order. Historical quotes are interpreted without migration.
function estimateRole(item, rows) {
  if (item?.estimateRole === 'included' || item?.estimateRole === 'alternative') return item.estimateRole;
  return rows.findIndex(row => row?.type === item?.type) === rows.indexOf(item) ? 'included' : 'alternative';
}
function deliveryPart(item) {
  const config = item?.payload?.configuration || {};
  let value = 0;
  if (item.type === 'fence') {
    value = Number(config.summary?.deliveryCost);
    if (!Number.isFinite(value)) {
      value = config.delivery?.manual ? Number(config.delivery.manualPrice) : Number(config.delivery?.price);
    }
  } else if (item.type === 'sliding') {
    value = Number(config.deliveryCost);
  } else if (item.type === 'canopy') {
    value = Number(config.canopy?.input?.delivery);
  }
  return Number.isFinite(value) ? Math.min(Math.max(0,value),Math.max(0,Number(item.total)||0)) : 0;
}
function unifiedEstimate(survey) {
  const rows = surveyCalculations(survey);
  const selected = rows.filter(item => estimateRole(item,rows) === 'included');
  const alternatives = rows.filter(item => estimateRole(item,rows) !== 'included');
  const productsTotal = selected.reduce((sum,item) => sum + Math.max(0,Number(item.total)||0),0);
  const includedDelivery = selected.reduce((sum,item)=>sum+deliveryPart(item),0);
  const oneDelivery = selected.reduce((max,item)=>Math.max(max,deliveryPart(item)),0);
  const repeatedDelivery = Math.max(0,includedDelivery-oneDelivery);
  const adjustment = Math.min(Math.max(0,Number(survey?.configuration?.estimateAdjustment)||0),Math.max(0,productsTotal-repeatedDelivery));
  const total = Math.max(0,productsTotal-repeatedDelivery-adjustment);
  // Gate price includes shipping but does not expose its amount. Refuse to
  // portray this as a final price when other items are included.
  const unknownGateDelivery = selected.length > 1 && selected.some(item => item.type === 'gates' && !item.payload?.deliveryPending);
  const missingDelivery = selected.some(item => item.payload?.deliveryPending);
  const sharedSupportRisk = selected.some(item=>item.type==='gates' && item.payload?.posts)
    && selected.some(item=>item.type==='canopy' && item.payload?.configuration?.canopy?.input?.postsNeeded !== false);
  return {selected, alternatives, productsTotal, includedDelivery, oneDelivery,
    repeatedDelivery, adjustment, total, unknownGateDelivery, missingDelivery, sharedSupportRisk,
    needsReview:unknownGateDelivery || missingDelivery || sharedSupportRisk};
}
function surveyCalculationsTotal(survey) { return unifiedEstimate(survey).total; }
function calculationWorkTypes(survey) {
  const allowed = new Set(['gates','fence','canopy']);
  return [...new Set(surveyCalculations(survey).map(item => ['sliding','simpleSwing'].includes(item?.type) ? 'gates' : item?.type).filter(type => allowed.has(type)))];
}
function syncSurveyWorkTypes(survey) {
  survey.workTypes = calculationWorkTypes(survey);
  return survey.workTypes;
}
function calculationTypeLabel(type) {
  return type === 'simpleSwing' ? 'Простые распашные ворота' : type === 'sliding' ? 'Откатные ворота' : type === 'gates' ? 'Ворота' : type === 'fence' ? 'Забор' : type === 'canopy' ? 'Навес' : 'Расчёт';
}
function calcNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? trimNumber(number) : '';
}
function tubeLabel(value) {
  return String(value || '').trim().replace(/[xх*]/gi, '×');
}
const FENCE_IMAGE_NAMES = Object.freeze({
  'vertical-double':'fence-double-brown-20260927.webp',
  'vertical-single':'fence-single-gray-20260927.webp',
  'horizontal-double':'fence-horizontal-real.webp'
});
const CANOPY_IMAGE_NAMES = Object.freeze({
  'Арочный':'icon-arched.jpg',
  'Полуарочный':'icon-semi-arched.jpg',
  'Односкатный':'icon-shed-low.jpg',
  'Треугольный':'icon-shed-high.jpg',
  'Швелер':'icon-channel.jpg',
  'Двухскатный':'icon-gable-vertical.jpg',
  'Двухскатный арочный':'icon-gable-arched.jpg'
});
function calculationImage(item) {
  if (item.image) return item.image;
  if (item.type === 'fence') {
    const filename = FENCE_IMAGE_NAMES[item?.payload?.configuration?.fenceType];
    return filename ? new URL('../evroshtaketnik/assets/' + filename,location.href).pathname : '';
  }
  if (item.type === 'canopy') {
    const farmType = item?.payload?.configuration?.canopy?.input?.farmType;
    const filename = CANOPY_IMAGE_NAMES[farmType];
    return filename ? new URL('../naves/farm-icons/' + filename,location.href).pathname : '';
  }
  return '';
}
function calculationCardDetails(item) {
  const payload = item?.payload && typeof item.payload === 'object' ? item.payload : {};
  const config = payload.configuration && typeof payload.configuration === 'object' ? payload.configuration : {};
  const fallback = { title:item.title || calculationTypeLabel(item.type), lines:item.summary ? [item.summary] : [], tags:[] };

  if (item.type === 'simpleSwing') {
    return {title:item.title||'Тестовый расчёт',lines:[`Проём ${config.widthMm} × ${config.heightMm} мм`,`Калитка ${config.wicketWidthMm} × ${config.wicketHeightMm} мм`],tags:['Условные тарифы · не предложение','Доставка не рассчитана']};
  }
  if (item.type === 'gates') {
    const article = payload.article || config.article || '';
    const width = payload.width ?? config.width;
    const height = payload.height ?? config.height;
    const wicketWidth = payload.wicketWidth ?? config.wicketWidth;
    const wicketHeight = payload.wicketHeight ?? config.wicketHeight;
    const lines = [];
    if (Number(width) > 0 && Number(height) > 0) lines.push(`Ворота ${calcNumber(width)} × ${calcNumber(height)} м`);
    if (Number(wicketWidth) > 0 && Number(wicketHeight) > 0) lines.push(`Калитка ${calcNumber(wicketWidth)} × ${calcNumber(wicketHeight)} м`);
    const tags = [
      payload.posts ?? config.posts ? 'Новые усиленные столбы' : 'Готовые столбы',
      payload.city ? `Доставка: ${payload.city}` : (payload.deliveryPending ? 'Доставка не рассчитана' : '')
    ].filter(Boolean);
    return {
      title: article ? `Ворота с калиткой · ${article}` : (item.title || 'Ворота с калиткой'),
      lines: lines.length ? lines : fallback.lines,
      tags
    };
  }

  if (item.type === 'sliding') {
    const frameNames = {prof:'Профнастил',vertical:'Вертикальный евроштакетник',horizontal:'Горизонтальный евроштакетник',jalousie:'Каркас под жалюзи'};
    return {title:'Откатные ворота',lines:[`Проём ${calcNumber(config.width)} × ${calcNumber(config.height)} м`,config.tail==='triangle'?'Треугольный хвостовик':'Квадратный хвостовик'],tags:[frameNames[config.frame]||'',config.builtInWicket?`Встроенная калитка ${calcNumber(config.builtInWidth)} м · ${config.builtInMode==='left'?'слева':config.builtInMode==='right'?'справа':'по центру'}`:'',config.fill===false?'Без заполнения':'С заполнением',config.paint?'С покраской':'Без покраски',config.auto?'Автоматика':'Без автоматики',Number(config.deliveryCost)>0?`Доставка ${formatMoney(config.deliveryCost)}`:''].filter(Boolean)};
  }

  if (item.type === 'fence') {
    const summary = config.summary && typeof config.summary === 'object' ? config.summary : {};
    const sections = Array.isArray(config.sections) ? config.sections : [];
    const heights = [...new Set(sections.map(section => calcNumber(section?.height)).filter(Boolean))];
    const totalLength = Number(summary.totalLength);
    const totalSpans = Number(summary.totalSpans);
    const newPosts = Number(summary.newPosts);
    const existingPosts = Number(summary.existingPostsUsed ?? config.existingPostsCount);
    const lines = [];
    if (totalLength > 0) {
      const sectionText = sections.length ? ` · ${sections.length} ${plural(sections.length,['участок','участка','участков'])}` : '';
      lines.push(`Длина ${calcNumber(totalLength)} м${sectionText}`);
    }
    const construction = [
      heights.length ? `Высота ${heights.join(' / ')} м` : '',
      config.postType ? `Столбы ${tubeLabel(config.postType)}` : ''
    ].filter(Boolean).join(' · ');
    if (construction) lines.push(construction);
    const postText = config.includeNewPosts === false
      ? 'Столбы заказчика'
      : newPosts > 0
        ? `Новых столбов: ${newPosts}${existingPosts > 0 ? ` · готовых: ${existingPosts}` : ''}`
        : existingPosts > 0 ? `Готовых столбов: ${existingPosts}` : '';
    const tags = [
      config.fenceTypeLabel || '',
      totalSpans > 0 ? `${totalSpans} ${plural(totalSpans,['пролёт','пролёта','пролётов'])}` : '',
      postText,
      payload.deliveryPending ? 'Стоимость без доставки' : (config.delivery?.name ? `Доставка: ${config.delivery.name}` : '')
    ].filter(Boolean);
    return { title:item.title || 'Забор из евроштакетника', lines:lines.length ? lines : fallback.lines, tags };
  }

  if (item.type === 'canopy') {
    const snap = config.canopy && typeof config.canopy === 'object' ? config.canopy : {};
    const input = snap.input && typeof snap.input === 'object' ? snap.input : {};
    const lines = [];
    if (Number(input.widthPostsM) > 0 && Number(input.lengthM) > 0) {
      lines.push(`Размер ${calcNumber(input.widthPostsM)} × ${calcNumber(input.lengthM)} м${Number(input.visibleHeightM) > 0 ? ` · высота ${calcNumber(input.visibleHeightM)} м` : ''}`);
    }
    const truss = [
      input.materialMode ? `ферма ${tubeLabel(input.materialMode)}` : '',
      input.trussType ? `обрешётка ${input.trussType.toLowerCase()}` : ''
    ].filter(Boolean).join(' · ');
    if (truss) lines.push(truss);
    const support = [];
    if (Number(input.existingPosts) > 0) support.push(`готовые столбы: ${Number(input.existingPosts)}`);
    else if (input.postsNeeded !== false) support.push('новые столбы');
    if (input.beamsExisting) support.push('балки уже есть');
    if (input.paint === false) support.push('без покраски');
    else if (input.paint === true) support.push('с покраской');
    const tags = [
      input.farmType || '',
      input.coverage || '',
      input.installType || '',
      support.join(' · '),
      payload.deliveryPending ? 'Доставка рассчитывается отдельно' : ''
    ].filter(Boolean);
    return { title:item.title || (input.farmType ? `${input.farmType} навес` : 'Навес'), lines:lines.length ? lines : fallback.lines, tags };
  }

  return fallback;
}
function canopyProductionJob(survey, calculationId) {
  const jobs=survey?.configuration?.productionJobs;
  return Array.isArray(jobs)?jobs.find(j=>j?.type==='canopy' && j.calculationId===calculationId):null;
}
function canopyProductionState(survey,item) {
  const job=canopyProductionJob(survey,item?.id);
  return job && item?.updatedAt===job.sourceUpdatedAt ? 'ready' : job ? 'outdated' : 'new';
}
function canopyProductionActions(survey,item,included) {
  if(item.type!=='canopy'||currentUser?.role!=='owner')return '';
  if(v2LocalPreviewEnabled())return '<div class="canopy-production-actions"><span class="canopy-production-state">КД 2.0 · выпуск ТЗ заблокирован до проверенного договора</span></div>';
  const state=canopyProductionState(survey,item);
  const status=state==='ready'?'✓ ТЗ сформировано'
    :state==='outdated'?'⚠ Расчёт изменён — ТЗ нужно обновить'
    :'Для цеха · после подтверждения';
  const canSend=included && item.payload?.configuration?.canopy?.input?.farmType==='Арочный';
  const label=state==='outdated'?'Обновить ТЗ':state==='ready'?'Передать повторно':'Передать в производство';
  return '<div class="canopy-production-actions">'+
    '<span class="canopy-production-state'+(state==='outdated'?' is-old':'')+'">'+status+'</span>'+
    (canSend?'<button class="canopy-production-send" type="button" data-send-canopy-production="'+escapeHtml(item.id)+'">'+label+'</button>':'')+
    (state==='ready'?'<button class="canopy-production-open" type="button" data-open-canopy-production="'+escapeHtml(item.id)+'">Открыть ТЗ</button>':'')+
    '</div>';
}
function calculationsHtml(survey) {
  const rows = surveyCalculations(survey);
  const estimate = unifiedEstimate(survey);
  const warnings = [
    estimate.missingDelivery ? 'Доставка рассчитана не для всех изделий. Проверьте её до оформления заказа.' : '',
    estimate.unknownGateDelivery ? 'Доставка ворот включена в их цену, но отдельно не выделена: проверьте её при объединении с другими изделиями.' : '',
    estimate.sharedSupportRisk ? 'У ворот и навеса могут быть общие столбы: проверьте пересечение работ и внесите корректировку.' : ''
  ].filter(Boolean);
  return `<div class="details-section calculation-section ${rows.length ? 'has-calculations' : 'is-empty'}">
    <div class="section-head compact">
      <div><h3>Сохранённые расчёты</h3></div>
      <span class="v3-saved-count">${rows.length ? rows.length+' '+plural(rows.length,['вариант','варианта','вариантов']) : 'Пока нет расчётов'}</span>
    </div>
    ${rows.length > 0 ? '<p class="estimate-help">Отметьте изделия для общего заказа. Другие варианты останутся сохранёнными, но не будут прибавляться к итогу.</p>' : ''}
    ${rows.length ? `<div class="calculation-list">
      ${rows.map(item=>{
        const details = calculationCardDetails(item);
        const included = estimateRole(item,rows) === 'included';
        return `<article class="calculation-card calculation-card-${escapeHtml(item.type)} ${included?'estimate-included':'estimate-alternative'}"
          data-edit-calculation="${escapeHtml(item.id)}" role="group" aria-label="${escapeHtml(details.title)}">
          ${calculationImage(item) ? `<img class="${item.type==='canopy'?'canopy-farm-photo':''}" src="${escapeHtml(calculationImage(item))}" alt="" loading="lazy">` : `<div class="calculation-card-icon ${escapeHtml(item.type)}">${item.type==='gates'?'▰':item.type==='sliding'?'⇥':item.type==='fence'?'▥':'⌒'}</div>`}
          <div class="calculation-card-copy">
            <small>${escapeHtml(calculationTypeLabel(item.type))}</small>
            <b>${escapeHtml(details.title)}</b>
            ${details.lines.length ? `<div class="calculation-card-lines">${details.lines.slice(0,2).map(line=>`<span>${escapeHtml(line)}</span>`).join('')}</div>` : ''}
            ${details.tags.length ? `<div class="calculation-card-tags">${details.tags.map(tag=>`<span>${escapeHtml(tag)}</span>`).join('')}</div>` : ''}
          </div>
          <div class="calculation-card-price">
            <small>Цена клиенту</small>
            <b>${formatMoney(item.total)}</b>
          </div>
          <div class="calculation-card-actions">
            ${item.type==='simpleSwing'?'':`<button type="button" class="calculation-edit-btn" data-edit-calculation-button="${escapeHtml(item.id)}">Изменить</button>`}
            ${item.type==='simpleSwing'?'':`<button type="button" class="calculation-show-btn" data-show-calculation="${escapeHtml(item.id)}">Показать клиенту</button>`}
            <button type="button" class="calculation-delete-btn" data-delete-calculation="${escapeHtml(item.id)}" aria-label="Удалить расчёт ${escapeHtml(details.title)}">×</button>
          </div>
          ${canopyProductionActions(survey,item,included)}
          <button class="estimate-role-toggle" type="button" aria-pressed="${included}" data-estimate-choice="${escapeHtml(item.id)}">
            <span aria-hidden="true">${included?'✓':'+'}</span>
            ${included?'В общем заказе':'Добавить в общий заказ'}
          </button>
        </article>`;
      }).join('')}
    </div>
    ${isSwingTestSurvey(survey)?'':`<button class="btn btn-secondary btn-block v3-add-more" data-add-calculation="${survey.id}" type="button">+ Добавить ещё вариант</button>`}` : ''}
    ${rows.length ? `<section class="estimate-summary" aria-label="Общая смета объекта">
      <div class="estimate-summary-head"><b>Общая смета объекта</b><span>${estimate.selected.length} в заказе · ${estimate.alternatives.length} альтернатив</span></div>
      ${estimate.selected.length ? `
        <div class="estimate-summary-row"><span>Выбранные изделия</span><b>${formatMoney(estimate.productsTotal)}</b></div>
        ${estimate.repeatedDelivery>0 ? `<div class="estimate-summary-row estimate-deduction"><span>Повторная доставка (учтена один раз)</span><b>−${formatMoney(estimate.repeatedDelivery)}</b></div>` : ''}
        <label class="estimate-adjustment">Общие столбы, монтаж и другие согласованные корректировки, ₽
          <input type="number" id="estimateAdjustment" inputmode="numeric" min="0" max="${Math.max(0,estimate.productsTotal)}" step="100" value="${Number(survey.configuration?.estimateAdjustment)||0}" aria-label="Корректировка общего заказа в рублях">
        </label>
        ${estimate.adjustment>0? `<div class="estimate-summary-row estimate-deduction"><span>Согласованная корректировка</span><b>−${formatMoney(estimate.adjustment)}</b></div>`:''}
        <div class="estimate-grand-total"><span>Предварительно за выбранное</span><strong>${formatMoney(estimate.total)}</strong></div>
        <p class="estimate-small-note">Цены альтернатив не входят в сумму. Корректировку общих работ указывайте только после проверки, чтобы не вычесть одну позицию дважды.</p>
        ${warnings.length ? `<div class="estimate-warnings">${warnings.map(x=>`<p>⚠ ${escapeHtml(x)}</p>`).join('')}</div>` : ''}
      ` : '<p class="estimate-small-note">Отметьте хотя бы одно изделие для формирования общей суммы.</p>'}
    </section>` : ''}
  </div>`;
}
function openCalculationPicker(surveyId) {
  activeCalculationSurveyId = surveyId;
  $('#calculationPickerDialog')?.showModal();
}
function launchCalculation(type, options = {}) {
  const surveyId = options.surveyId || activeCalculationSurveyId;
  if (!surveyId) return;
  const root = new URL('../', location.href);
  let url;
  if (type === 'sliding') url = new URL('sliding-gates/index.html', location.href);
  else if (type === 'fence') url = new URL('evroshtaketnik/', root);
  else if (type === 'canopy') url = new URL('naves/', root);
  else if (IS_PREVIEW) url = new URL('surveyor-gates/', root);
  else url = new URL(root.href);
  if (type === 'gates' && !IS_PREVIEW) url.searchParams.set('app','1');
  if (type === 'gates' && IS_PREVIEW) {
    // A dedicated, staff-only DEV route. Keep a short-lived same-origin handoff
    // in case the installed PWA / Android browser drops the query on navigation.
    try {
      localStorage.setItem('kd-surveyor-active-gates-v1', JSON.stringify({
        version:1, surveyId, returnTo:location.pathname,
        editId:options.editId || '', createdAt:Date.now()
      }));
    } catch {}
  }
  url.searchParams.set('surveyor','1');
  url.searchParams.set('survey',surveyId);
  if (options.editId) url.searchParams.set('edit', options.editId);
  url.searchParams.set('returnTo', location.pathname);
  location.href = url.href;
}
async function editCalculation(surveyId, calculationId) {
  const survey = await idbGet('surveys', surveyId);
  const item = surveyCalculations(survey).find(row => row.id === calculationId);
  if (!survey || !item) return showToast('Расчёт не найден');
  if(item.type==='simpleSwing')return showToast('Тестовый снимок. Создайте новый расчёт.');
  try {
    localStorage.setItem(CALC_EDIT_KEY, JSON.stringify({
      version:1,
      surveyId,
      calculationId:item.id,
      calculation:item
    }));
  } catch {
    return showToast('Не удалось открыть расчёт для изменения');
  }
  launchCalculation(item.type, {surveyId, editId:item.id});
}
// Persist estimate choices on the existing local survey; never mutate the
// quote snapshots, customer pricing, or other survey records.
async function setEstimateRole(surveyId, calculationId, included) {
  const survey = await idbGet('surveys',surveyId);
  if (!survey) return;
  const item = surveyCalculations(survey).find(row=>row.id===calculationId);
  if (!item) return;
  item.estimateRole = included ? 'included' : 'alternative';
  survey.updatedAt = new Date().toISOString();
  survey.syncState = API_ENABLED ? 'pending' : 'local';
  await idbPut('surveys',survey);
  await renderSurveys();
  if ($('#surveyDetailsDialog').open) {
    $('#surveyDetailsDialog').close();
    await openSurveyDetails(surveyId);
  }
  if (API_ENABLED && navigator.onLine) syncNow({silent:true});
}
async function setEstimateAdjustment(surveyId, value) {
  const survey=await idbGet('surveys',surveyId);
  if (!survey) return;
  survey.configuration=survey.configuration || {};
  const total=unifiedEstimate(survey).productsTotal;
  survey.configuration.estimateAdjustment = Math.min(total,Math.max(0,Number(value)||0));
  survey.updatedAt=new Date().toISOString();
  survey.syncState=API_ENABLED ? 'pending' : 'local';
  await idbPut('surveys',survey);
  await renderSurveys();
  if ($('#surveyDetailsDialog').open) {
    $('#surveyDetailsDialog').close();
    await openSurveyDetails(surveyId);
  }
  if (API_ENABLED && navigator.onLine) syncNow({silent:true});
}
// Production handoff contains only a frozen public geometry snapshot, never
// prices, manufacturing wages or owner-only profitability.
async function sendCanopyToProduction(surveyId, calculationId) {
  if(v2LocalPreviewEnabled())return showToast('Выпуск ТЗ заблокирован до проверенного договора');
  try {
  if (currentUser?.role !== 'owner') return showToast('Только руководитель может передать заказ в производство');
  const survey = await idbGet('surveys',surveyId);
  if (!survey) return showToast('Замер не найден');
  if (survey.syncState==='conflict') return showToast('Сначала разрешите конфликт синхронизации замера');
  const calculations=surveyCalculations(survey);
  const item=calculations.find(row=>row.id===calculationId && row.type==='canopy');
  const input=item?.payload?.configuration?.canopy?.input;
  if (!item || estimateRole(item,calculations)!=='included') return showToast('Выберите навес для общего заказа');
  if (!input || input.farmType!=='Арочный' || input.trussType==='Плоская' ||
      !(Number(input.widthPostsM)>0) || !(Number(input.lengthM)>0) ||
      !(Number(item.total)>0)) return showToast('Сначала уточните размеры и конструкцию навеса');
  const now=new Date().toISOString();
  const previous=canopyProductionJob(survey,calculationId);
  const entry={
    version:1,type:'canopy',calculationId,
    sourceUpdatedAt:item.updatedAt,
    issuedAt:now,
    issuedBy:currentUser.id,
    input:JSON.parse(JSON.stringify(input))
  };
  survey.configuration=survey.configuration||{};
  const jobs=Array.isArray(survey.configuration.productionJobs)?survey.configuration.productionJobs:[];
  if(previous) jobs[jobs.indexOf(previous)]=entry;
  else jobs.push(entry);
  survey.configuration.productionJobs=jobs;
  survey.updatedAt=now;
  survey.syncState=API_ENABLED?'pending':'local';
  await idbPut('surveys',survey);
  showToast('ТЗ навеса подготовлено для производства');
  await renderSurveys();
  if ($('#surveyDetailsDialog').open) {
    $('#surveyDetailsDialog').close();
    await openSurveyDetails(surveyId);
  }
  if (API_ENABLED && navigator.onLine) syncNow({silent:true});
  } catch(error) {
    console.error('[canopy-production-dispatch]',error);
    showToast('Не удалось сформировать ТЗ: '+(error?.message||'ошибка сохранения'));
  }
}
function openCanopyProduction(surveyId,calculationId) {
  if(v2LocalPreviewEnabled())return showToast('Выпуск ТЗ заблокирован до проверенного договора');
  if(currentUser?.role!=='owner')return;
  const url=new URL('../naves/admin.html',location.href);
  url.searchParams.set('surveyId',surveyId);
  url.searchParams.set('calculationId',calculationId);
  location.href=url.href;
}
async function deleteCalculation(surveyId, calculationId) {
  const survey = await idbGet('surveys', surveyId);
  if (!survey) return;
  survey.configuration = survey.configuration && typeof survey.configuration === 'object' ? survey.configuration : {};
  survey.configuration.calculations = surveyCalculations(survey).filter(item => item.id !== calculationId);
  syncSurveyWorkTypes(survey);
  survey.updatedAt = new Date().toISOString();
  survey.syncState = API_ENABLED ? 'pending' : 'local';
  await idbPut('surveys', survey);
  showToast('Расчёт удалён');
  await renderSurveys();
  if ($('#surveyDetailsDialog').open) {
    $('#surveyDetailsDialog').close();
    await openSurveyDetails(surveyId);
  }
  if (API_ENABLED && navigator.onLine) syncNow({silent:true});
}
async function consumeCalculationTransfer() {
  let transfer = null;
  try { transfer = JSON.parse(localStorage.getItem(CALC_TRANSFER_KEY) || 'null'); } catch {}
  if (!transfer?.surveyId || !transfer?.calculation?.id) return '';
  const survey = await idbGet('surveys', transfer.surveyId);
  if (!survey) return '';
  survey.configuration = survey.configuration && typeof survey.configuration === 'object' ? survey.configuration : {};
  const rows = Array.isArray(survey.configuration.calculations) ? survey.configuration.calculations : [];
  const existingIndex = rows.findIndex(item => item.id === transfer.calculation.id);
  if (existingIndex >= 0) {
    transfer.calculation.estimateRole = rows[existingIndex].estimateRole || estimateRole(rows[existingIndex],rows);
    rows[existingIndex] = transfer.calculation;
  } else {
    transfer.calculation.estimateRole = rows.some(item=>item.type === transfer.calculation.type && estimateRole(item,rows) === 'included')
      ? 'alternative' : 'included';
    rows.push(transfer.calculation);
  }
  survey.configuration.calculations = rows;
  syncSurveyWorkTypes(survey);
  survey.updatedAt = new Date().toISOString();
  survey.syncState = API_ENABLED ? 'pending' : 'local';
  survey.schemaVersion = Math.max(4, Number(survey.schemaVersion)||0);
  // Clear the pending transfer only after the IndexedDB transaction commits.
  await new Promise((resolve,reject)=>{
    const transaction=db.transaction('surveys','readwrite');
    transaction.oncomplete=()=>resolve();
    transaction.onabort=()=>reject(transaction.error||Error('Запись расчёта прервана'));
    transaction.onerror=()=>reject(transaction.error||Error('Не удалось записать расчёт'));
    transaction.objectStore('surveys').put(survey);
  });
  try {
    const pending=JSON.parse(localStorage.getItem(CALC_TRANSFER_KEY)||'null');
    if(pending?.surveyId===transfer.surveyId&&pending.calculation?.id===transfer.calculation.id&&pending.calculation?.updatedAt===transfer.calculation.updatedAt)localStorage.removeItem(CALC_TRANSFER_KEY);
  } catch {}
  showToast('Расчёт добавлен в замер');
  if (API_ENABLED && navigator.onLine) syncNow({silent:true});
  return survey.id;
}

function surveySyncText(survey) {
  if (survey.syncState === 'conflict') return 'Требуется проверить синхронизацию';
  if (survey.syncState === 'pending') return 'На телефоне · ожидает отправки';
  if (survey.syncState === 'synced') return 'Сохранено на сервере';
  return 'Сохранено на этом устройстве';
}

function v3ProductTools(survey) {
  // Matching the gold-outline category illustrations in the customer's
  // preferred dark catalog. SVGs work offline and don't need image downloads.
  const icon = name => {
    const parts = {
      gates:'<rect x="9" y="22" width="46" height="31" rx="1"/><path d="M32 22v31M12 26h40M14 50h36M17 29v18M47 29v18M20 31l9 9-9 9M44 31l-9 9 9 9M7 55h50"/>',
      fence:'<path d="M7 56h50M11 22v34M21 17v39M31 22v34M41 17v39M51 22v34M8 28h46M8 49h46M11 22l5-7 5 7M31 22l5-7 5 7M51 22l5-7"/>',
      canopy:'<path d="M7 53h50M11 53V31M53 53V31M7 31l25-15 25 15M7 36l25-15 25 15M12 31h40M14 35v9M50 35v9M15 43h34"/>'
    };
    return '<span class="v3-category-icon" aria-hidden="true"><svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">'+parts[name]+'</svg></span>';
  };
  return `<section class="v3-product-section" aria-label="Выбор изделия">
    <div class="v3-product-heading"><h3>Что хотите рассчитать?</h3><span class="v3-product-hint">Выберите изделие</span></div>
    <div class="v3-product-grid">
      <button type="button" class="v3-product-tile" data-v3-calc="gates">
        ${icon('gates')}
        <span class="v3-product-label"><b>Ворота с калиткой</b><small>Каталог Арт. · фото и цены</small></span><span class="v3-product-arrow">→</span>
      </button>
      <button type="button" class="v3-product-tile" data-v3-calc="fence">
        ${icon('fence')}
        <span class="v3-product-label"><b>Забор из евроштакетника</b><small>Варианты, размеры, схема и цена</small></span><span class="v3-product-arrow">→</span>
      </button>
      <button type="button" class="v3-product-tile" data-v3-calc="canopy">
        ${icon('canopy')}
        <span class="v3-product-label"><b>Автомобильный навес</b><small>Фермы, покрытие, визуал и цена</small></span><span class="v3-product-arrow">→</span>
      </button>
      <button type="button" class="v3-product-tile" data-v3-calc="sliding">
        ${icon('gates')}
        <span class="v3-product-label"><b>Откатные ворота</b><small>4 вида каркаса · автоматика · цена</small></span><span class="v3-product-arrow">→</span>
      </button>
    </div>
  </section>`;
}

async function openSurveyDetails(id, {openExtra=false} = {}) {
  if (currentUser?.role === 'owner' && API_ENABLED) await loadOwnerCosts(id);
  const survey = await idbGet('surveys', id);
  if (!survey) return;
  $('#detailsNumber').textContent = displaySurveyNumber(survey);
  if(isV2BasketSurvey(survey)){
    const {basketSummary}=await import('./v2-basket.js');
    const {PRODUCT_TYPES}=await import('./v2-product-editor.js');
    const q=basketSummary(survey.configuration.basketDraft.items);
    const root=$('#surveyDetailsContent');
    root.innerHTML='<div class="kd-v2-saved"><div class="notice notice-lock">Тестовый черновик · цены не подтверждены</div><section class="v3-survey-head"><div class="v3-address"><b>'+escapeHtml(survey.address||'Без адреса')+'</b></div><div class="v3-survey-meta">'+escapeHtml(survey.clientName||'Без клиента')+' '+escapeHtml(survey.clientPhone||'')+'</div></section><section class="details-section"><h3>Изделия · '+q.count+'</h3><div data-saved-basket-lines></div><p>Итог сметы не рассчитан</p><button class="btn btn-primary btn-block" type="button" data-restore-basket>Редактировать смету</button></section></div>';
    const list=root.querySelector('[data-saved-basket-lines]');
    for(const row of q.lines){const p=document.createElement('div');p.dataset.savedBasketLine=row.id;const title=document.createElement('b');title.textContent=PRODUCT_TYPES.find(x=>x.id===row.kind)?.label||'Изделие';const description=document.createElement('small');description.textContent=row.summary||row.error||'Уточнить изделие';p.append(title,description);list.append(p)}
    // One shared presentation registry; dimensions remain product-local.
    const {mountSavedGeometry,openGeometryPrint}=await import('./v2-geometry.js');
    const canEditGeometry=survey.createdBy===currentUser?.id&&!survey.archived&&survey.status==='draft'&&v2Home&&!API_ENABLED&&v2LocalPreviewEnabled();
    mountSavedGeometry(root.querySelector('.kd-v2-saved'),survey.configuration.basketDraft.items,{onEdit:canEditGeometry?target=>restoreV2Basket(survey.id,target):null});
    const site=document.createElement('details');site.className='details-section';site.dataset.savedSitePlan='';const siteTitle=document.createElement('summary');siteTitle.textContent='План объекта';const siteContent=document.createElement('div');site.append(siteTitle,siteContent);root.querySelector('.kd-v2-saved').append(site);
    const {mountSitePlan}=await import('./v2-site-geometry.js');site.addEventListener('toggle',()=>{if(site.open&&!siteContent.childElementCount)mountSitePlan(siteContent,survey.configuration.basketDraft.items,survey.configuration.basketDraft.sitePlacements===undefined?[]:survey.configuration.basketDraft.sitePlacements,{onEdit:canEditGeometry?target=>restoreV2Basket(survey.id,target):null})});
    const print=document.createElement('button');print.type='button';print.className='btn btn-secondary btn-block';print.dataset.geometryPrint='';print.textContent='Печать чертежей / PDF';print.onclick=()=>{try{openGeometryPrint(survey.configuration.basketDraft.items,survey.configuration.basketDraft.sitePlacements===undefined?[]:survey.configuration.basketDraft.sitePlacements,mountSitePlan)}catch(e){showToast('Печать недоступна: '+e.message)}};root.querySelector('.kd-v2-saved').append(print);
    root.querySelector('[data-restore-basket]').disabled=survey.createdBy!==currentUser?.id||!v2Home||API_ENABLED;
    root.querySelector('[data-restore-basket]').onclick=()=>restoreV2Basket(survey.id);
    if(v2Home&&!API_ENABLED&&v2LocalPreviewEnabled()&&!survey.archived&&survey.status==='draft'&&(survey.createdBy===currentUser?.id||currentUser?.role==='owner')){
      const action=document.createElement('button');action.type='button';action.className='btn btn-primary btn-block';action.dataset.surveySales='';action.textContent='Оформить заявку по замеру';
      action.onclick=async()=>{if(action.disabled)return;action.disabled=true;try{if(await v2Home.openSalesForSurvey(survey.id))$('#surveyDetailsDialog').close()}catch(e){showToast(e.message||'Заявка недоступна')}finally{action.disabled=false}};
      root.querySelector('[data-restore-basket]').before(action);
    }
    const prep=document.createElement('details');prep.className='details-section';const title=document.createElement('summary');title.textContent='Комплектация';const content=document.createElement('div');content.dataset.basketProposal='';prep.append(title,content);root.querySelector('.kd-v2-saved').append(prep);
    const {mountProposalPreparation}=await import('./v2-proposal-preparation.js');
    const reference=artReferenceDemoEnabled()&&Boolean(currentUser)&&['owner','surveyor'].includes(currentUser.role)&&!survey.archived&&survey.status==='draft'&&(survey.createdBy===currentUser.id||currentUser.role==='owner');
    const quoteActor=currentUser;
    mountProposalPreparation(content,survey.configuration.basketDraft.items,{referenceOnly:reference,quoteProvider:reference?async input=>{
      if(currentUser!==quoteActor||!content.isConnected)throw Error('Черновик недоступен');
      const latest=await idbGet('surveys',survey.id);
      if(currentUser!==quoteActor||!content.isConnected||!latest||latest.updatedAt!==survey.updatedAt||latest.archived||latest.status!=='draft'||(latest.createdBy!==quoteActor.id&&quoteActor.role!=='owner'))throw Error('Черновик изменился. Откройте сохранённую версию.');
      return requestArtReferenceDemo(input);
    }:null});

    $('#surveyDetailsDialog').showModal();return;
  }
  const rows = surveyCalculations(survey);
  $('#surveyDetailsContent').innerHTML = `
    ${isSwingTestSurvey(survey)?'<div class="notice notice-lock">ТЕСТ · условные цены. Не заказ и не коммерческое предложение.</div>':''}
    <section class="v3-survey-head">
      <div class="v3-address"><span>Объект</span><b>${escapeHtml(survey.address || 'Адрес не указан')}</b></div>
      ${isSwingTestSurvey(survey)?'':`<button type="button" class="v3-edit-link" data-edit-survey-data="${escapeHtml(survey.id)}">${survey.address ? 'Изменить' : 'Добавить'}</button>`}
      <div class="v3-survey-meta"><span>${survey.clientPhone ? '☎ ' + escapeHtml(survey.clientPhone) : (survey.address ? 'Телефон не указан' : 'Контакты не заполнены')}</span>${survey.clientName ? `<span>${escapeHtml(survey.clientName)}</span>` : ''}<span class="v3-save-status">${escapeHtml(surveySyncText(survey))}</span></div>
    </section>
    ${currentUser?.role === 'owner' ? `<div class="owner-detail-tabs" role="tablist" aria-label="Раздел заказа">
        <button type="button" data-owner-detail-tab="quote" class="active" aria-selected="true">📐 Клиент / расчёт</button>
        <button type="button" data-owner-detail-tab="finance" aria-selected="false">📊 Собственник / прибыль</button>
      </div>
      <div data-owner-pane="finance" hidden>
        <div class="owner-panel-title">КД Управление · экономика объекта</div>
        ${ownerReportHtml(buildOwnerReport(survey,unifiedEstimate(survey),ownerCostsCache[survey.id]),unifiedEstimate(survey))}
      </div>` : ''}
    <div data-owner-pane="quote">
      ${isSwingTestSurvey(survey)?'':v3ProductTools(survey)}
      ${calculationsHtml(survey)}
      ${!isSwingTestSurvey(survey)&&unifiedEstimate(survey).selected.length ? `<section class="v3-preview-bar">
        <div><small>Предварительно по заказу</small><b>${formatMoney(unifiedEstimate(survey).total)}</b></div>
        <button type="button" class="btn btn-primary" data-v3-preview>Показать клиенту →</button>
      </section>` : ''}
    </div>
    ${survey.syncState === 'conflict' ? '<div class="details-section"><div class="notice notice-lock">На сервере есть новая версия этого замера. Данные на телефоне не перезаписаны.</div></div>' : ''}
    <details class="v3-extra"${openExtra ? ' open' : ''}>
      <summary>Схема участка и заметки <span>⌄</span></summary>
      ${surveyPlanSummaryHtml(survey)}
      ${survey.note ? `<p class="v3-note"><b>Комментарий:</b> ${escapeHtml(survey.note)}</p>` : ''}
      <button type="button" class="v3-edit-note" data-edit-survey-note="${escapeHtml(survey.id)}">${survey.note ? 'Изменить заметки' : 'Добавить заметку'}</button>
      ${currentUser.role === 'owner' ? `<div class="v3-archive-action"><button class="btn btn-danger btn-block" data-archive-survey="${escapeHtml(survey.id)}" type="button">В архив</button></div>` : ''}
    </details>
    <section class="v3-complete-action">
      ${isSwingTestSurvey(survey)?'<div class="notice notice-lock">Завершение тестового замера отключено.</div>':survey.status === 'ready'
        ? '<div class="notice notice-ready">✓ Замер завершён</div>'
        : `<button class="btn btn-primary btn-block" data-complete-survey="${escapeHtml(survey.id)}" type="button">✓ Завершить замер</button>`}
    </section>`;
  $('#surveyDetailsDialog').showModal();
  $('[data-archive-survey]')?.addEventListener('click', () => archiveSurvey(survey.id));
  $('[data-complete-survey]')?.addEventListener('click', () => completeSurvey(survey.id));
  $$('[data-edit-survey-data],[data-edit-survey-note]').forEach(button=>button.addEventListener('click', () => openSurveyDataDialog(survey.id)));
  $('[data-edit-plan]')?.addEventListener('click', () => openPlanEditor(survey.id));
  $('[data-build-plan-from-calcs]')?.addEventListener('click', () => createPlanFromSavedCalculations(survey.id));
  $('[data-refresh-plan-sizes]')?.addEventListener('click', () => refreshPlanSizesFromQuotes(survey.id));
  $('[data-add-calculation]')?.addEventListener('click', () => openCalculationPicker(survey.id));
  $('[data-v3-preview]')?.addEventListener('click', () => showCustomerView(survey));
  $$('[data-v3-calc]', $('#surveyDetailsContent')).forEach(button =>
    button.addEventListener('click', () => launchCalculation(button.dataset.v3Calc, {surveyId:survey.id})));
  const detailsRoot = $('#surveyDetailsContent');
  $$('[data-owner-detail-tab]',detailsRoot).forEach(tab=>tab.addEventListener('click',()=>{
    const selected=tab.dataset.ownerDetailTab;
    $$('[data-owner-detail-tab]',detailsRoot).forEach(button=>{
      const active=button.dataset.ownerDetailTab===selected;
      button.classList.toggle('active',active);
      button.setAttribute('aria-selected',String(active));
    });
    $$('[data-owner-pane]',detailsRoot).forEach(pane=>pane.hidden=pane.dataset.ownerPane!==selected);
  }));
  $$('[data-edit-calculation]', detailsRoot).forEach(card => {
    const openEdit = event => {
      if (event?.target?.closest?.('[data-delete-calculation],[data-estimate-choice],[data-send-canopy-production],[data-open-canopy-production],[data-show-calculation]')) return;
      if (event?.type === 'keydown' && !['Enter',' '].includes(event.key)) return;
      event?.preventDefault?.();
      editCalculation(survey.id, card.dataset.editCalculation);
    };
    card.addEventListener('click', openEdit);
    card.addEventListener('keydown', openEdit);
  });
  $$('[data-show-calculation]', detailsRoot).forEach(button=>button.addEventListener('click',event=>{
    event.stopPropagation();
    showCustomerView(survey,button.dataset.showCalculation);
  }));
  $$('[data-send-canopy-production]', detailsRoot).forEach(button=>button.addEventListener('click',event=>{
    event.stopPropagation();
    sendCanopyToProduction(survey.id,button.dataset.sendCanopyProduction);
  }));
  $$('[data-open-canopy-production]', detailsRoot).forEach(button=>button.addEventListener('click',event=>{
    event.stopPropagation();
    openCanopyProduction(survey.id,button.dataset.openCanopyProduction);
  }));
  $$('[data-delete-calculation]', detailsRoot).forEach(button => button.addEventListener('click', event => {
    event.stopPropagation();
    deleteCalculation(survey.id, button.dataset.deleteCalculation);
  }));
  $$('[data-estimate-choice]', detailsRoot).forEach(button => button.addEventListener('click', event => {
    event.stopPropagation();
    setEstimateRole(survey.id,button.dataset.estimateChoice,button.getAttribute('aria-pressed')!=='true');
  }));
  $('#estimateAdjustment')?.addEventListener('change',event=>setEstimateAdjustment(survey.id,event.target.value));
  $('[data-owner-save-expenses]', detailsRoot)?.addEventListener('click', async () => {
    if (currentUser?.role !== 'owner') return;
    const fresh = await idbGet('surveys',survey.id);
    if (!fresh) return;
    const next = {...(ownerCostsCache[survey.id] || {})};
    for (const input of $$('[data-owner-cost]',detailsRoot)) {
      const raw = input.value.trim();
      if (raw && (!Number.isFinite(Number(raw)) || Number(raw) < 0)) return showToast('Расходы должны быть неотрицательными');
      if (!input.dataset.ownerCost) continue;
      if (raw) next[input.dataset.ownerCost] = Number(raw);
      else delete next[input.dataset.ownerCost];
    }
    if (IS_PREVIEW) {
      try { sessionStorage.setItem('kd-owner-demo-'+survey.id,JSON.stringify(next)); }
      catch { return showToast('Не удалось сохранить тестовые расходы'); }
    } else {
      if (!navigator.onLine) return showToast('Для безопасного сохранения расходов требуется интернет');
      try { await apiRequest('/owner-costs',{method:'POST',body:JSON.stringify({surveyId:survey.id,costs:next})}); }
      catch (error) { return showToast(error.message || 'Не удалось сохранить расходы'); }
    }
    ownerCostsCache[survey.id]=next;
    if ($('#surveyDetailsDialog').open) $('#surveyDetailsDialog').close();
    await openSurveyDetails(survey.id);
    $('[data-owner-detail-tab="finance"]', $('#surveyDetailsContent'))?.click();
    showToast(IS_PREVIEW ? 'Тестовые расходы сохранены до закрытия приложения' : 'Внутренние расходы сохранены');

  });
  // Return from a staff calculator to the visible quote (not hidden owner finance).
  if (currentUser?.role === 'owner' &&
      new URLSearchParams(location.search).get('resumeSurvey') === id) {
    $('[data-owner-detail-tab="quote"]',detailsRoot)?.click();
  }
}

function showCustomerView(survey, onlyCalculationId = '') {
  if(isV2BasketSurvey(survey)||isSwingTestSurvey(survey))return showToast('Неподтверждённые цены нельзя показывать как коммерческое предложение');
  const estimate = unifiedEstimate(survey);
  const onlyItem = onlyCalculationId ? surveyCalculations(survey).find(item=>item.id===onlyCalculationId) : null;
  if (onlyCalculationId && !onlyItem) return;
  // Individual previews do not alter the total order or include alternative
  // prices, shared work deductions, or details of other designs.
  const selected = onlyItem ? [onlyItem] : estimate.selected;
  const dialog = $('#customerPreviewDialog');
  if (!dialog || !selected.length) return;
  $('#customerPreviewTitle').textContent = onlyItem ? 'Вариант изделия' : 'Смета объекта';
  const customerCard = item => {
    const d=calculationCardDetails(item);
    return `<article class="v3-customer-item">
      ${calculationImage(item) ? `<img class="${item.type==='canopy'?'canopy-farm-photo':''}" src="${escapeHtml(calculationImage(item))}" alt="${escapeHtml(d.title)}" loading="lazy">` : ''}
      <div><small>${escapeHtml(calculationTypeLabel(item.type))}</small><h3>${escapeHtml(d.title)}</h3>
      <p>${d.lines.map(escapeHtml).join(' · ')}</p>
      ${item.payload?.deliveryPending && ['fence','canopy'].includes(item.type) ? '<p class="v3-customer-delivery-note">Стоимость изделия без доставки. Доставка рассчитывается отдельно.</p>' : ''}
      <strong>${formatMoney(item.total)}</strong></div>
    </article>`;
  };
  $('#customerPreviewContent').innerHTML = `
    <div class="v3-customer-brand">КУЗНЕЧНЫЙ ДВОРИКЪ · ВАША СМЕТА</div>
    ${survey.address ? `<p class="v3-customer-address">${escapeHtml(survey.address)}</p>` : ''}
    ${!onlyItem && survey?.configuration?.sitePlan?.lines?.length ? `<section class="v3-customer-plan">
      <h3>Схема установки</h3>
      <div class="plan-mini-preview">${survey.configuration.sitePlan.lines.map(line=>miniLineHtml(line)).join('')}</div>
      <p>Предварительный эскиз. Расположение опор и размеры сверяются на объекте.</p>
    </section>` : ''}
    <h3 class="v3-estimate-client-heading">${onlyItem ? 'Выбранный вариант' : 'Выбранные изделия'}</h3>
    ${selected.map(customerCard).join('')}
    ${!onlyItem && estimate.repeatedDelivery>0 ? `<div class="v3-customer-adjustment">Повторная доставка —${formatMoney(estimate.repeatedDelivery)}</div>`:''}
    ${!onlyItem && estimate.adjustment>0 ? `<div class="v3-customer-adjustment">Корректировка совместных работ —${formatMoney(estimate.adjustment)}</div>`:''}
    <div class="v3-customer-total"><span>${onlyItem ? 'Предварительная цена варианта' : 'Предварительная стоимость'}</span><b>${formatMoney(onlyItem ? onlyItem.total : estimate.total)}</b></div>
    ${onlyItem ? '<div class="v3-customer-disclaimer">Это стоимость одного варианта, без учёта других изделий и совместных работ.</div>' : (estimate.needsReview ? '<div class="v3-customer-disclaimer">Стоимость предварительная. Доставка и общие столбы могут потребовать уточнения до оформления договора.</div>' : '')}
    ${!onlyItem && estimate.alternatives.length ? `<section class="v3-customer-alternatives">
      <h3>Другие рассмотренные варианты</h3>
      <p>Не включены в общую стоимость.</p>
      ${estimate.alternatives.map(item=>`<div class="v3-alt-row"><span>${escapeHtml(calculationCardDetails(item).title)}</span><b>${formatMoney(item.total)}</b></div>`).join('')}
    </section>` : ''}
    <p class="v3-customer-foot">Индивидуальное изготовление · Гарантия 3 года</p>`;
  dialog.dataset.surveyId = survey.id;
  $('#surveyDetailsDialog').close();
  dialog.showModal();
}

async function openSurveyDataDialog(surveyId) {
  const survey = await idbGet('surveys', surveyId);
  if (!survey) return;
  if(isV2BasketSurvey(survey)||isSwingTestSurvey(survey))return showToast('Измените связь с клиентом в редакторе черновика');
  $('#surveyDataId').value = survey.id;
  $('#surveyDataName').value = survey.clientName || '';
  $('#surveyDataPhone').value = survey.clientPhone || '';
  $('#surveyDataAddress').value = survey.address || '';
  $('#surveyDataNote').value = survey.note || '';
  $('#surveyDataDialog').showModal();
  setTimeout(() => {
    const target = $('#surveyDataName').value ? $('#surveyDataPhone') : $('#surveyDataName');
    target?.focus({preventScroll:true});
  }, 40);
}

async function saveSurveyData() {
  const surveyId = $('#surveyDataId').value;
  const survey = await idbGet('surveys', surveyId);
  if (!survey) return showToast('Замер не найден');
  if(isV2BasketSurvey(survey)||isSwingTestSurvey(survey))return showToast('Изменение контактов здесь недоступно');

  const name = $('#surveyDataName').value.trim();
  const phoneRaw = $('#surveyDataPhone').value.trim();
  const phoneDigits = phoneRaw.replace(/\D/g,'');
  const address = $('#surveyDataAddress').value.trim();
  const note = $('#surveyDataNote').value.trim();
  if (!isOptionalPhoneValid(phoneRaw)) return showToast('Проверьте номер телефона или оставьте поле пустым');

  const clients = await idbGetAll('clients');
  const now = new Date().toISOString();
  const currentClient = clients.find(item => item.id === survey.clientId) || null;
  const phoneMatch = phoneDigits ? clients.find(item => String(item.phone || '').replace(/\D/g,'') === phoneDigits) : null;
  let client = null;
  if (phoneDigits) {
    client = phoneMatch || currentClient || { id:makeId('cl'), createdAt:now, serverRevision:0 };
    client = {
      ...client,
      name,
      phone:formatPhone(phoneRaw),
      address,
      updatedAt:now,
      syncState:API_ENABLED ? 'pending' : 'local'
    };
    await idbPut('clients', client);
  }
  // A cleared phone detaches only this survey: keep older client records intact.
  survey.clientId = client?.id || '';
  survey.clientName = name;
  survey.clientPhone = client?.phone || '';
  survey.address = address;
  survey.note = note;
  survey.updatedAt = now;
  survey.syncState = API_ENABLED ? 'pending' : 'local';
  await idbPut('surveys', survey);

  $('#surveyDataDialog').close();
  showToast('Данные замера обновлены');
  await renderSurveys();
  renderClients($('#clientSearch')?.value || '');
  if ($('#surveyDetailsDialog').open) {
    $('#surveyDetailsDialog').close();
    await openSurveyDetails(survey.id);
  }
  if (API_ENABLED && navigator.onLine) syncNow({silent:true});
}
async function completeSurvey(id) {
  const survey = await idbGet('surveys', id);
  if (!survey || survey.status === 'ready') return;
  if(isV2BasketSurvey(survey)||isSwingTestSurvey(survey))return showToast('Черновик с неподтверждёнными ценами нельзя завершить');
  survey.status = 'ready';
  survey.updatedAt = new Date().toISOString();
  survey.syncState = API_ENABLED ? 'pending' : 'local';
  await idbPut('surveys', survey);
  showToast('Замер завершён');
  await renderSurveys();
  if ($('#surveyDetailsDialog').open) {
    $('#surveyDetailsDialog').close();
    await openSurveyDetails(id);
  }
  if (API_ENABLED && navigator.onLine) syncNow({silent:true});
}
async function archiveSurvey(id) {
  if (currentUser.role !== 'owner') return;
  const survey = await idbGet('surveys', id);
  if (!survey) return;
  survey.archived = true;
  survey.updatedAt = new Date().toISOString();
  survey.syncState = API_ENABLED ? 'pending' : 'local';
  await idbPut('surveys', survey);
  $('#surveyDetailsDialog').close();
  showToast('Заказ перемещён в архив');
  renderSurveys();
  if (API_ENABLED && navigator.onLine) syncNow({ silent:true });
}

async function saveClientFromDialog() {
  const name = $('#clientNameInput').value.trim();
  const phone = $('#clientPhoneInput').value.trim();
  const address = $('#clientAddressInput').value.trim();
  if (phone.replace(/\D/g,'').length < 10) return showToast('Заполните телефон');
  await upsertClient({ name, phone, address });
  $('#clientDialog').close();
  $('#clientForm').reset();
  showToast('Клиент сохранён');
  renderClients($('#clientSearch').value);
  if (API_ENABLED && navigator.onLine) syncNow({ silent:true });
}

async function openEmployeeDialog(id = '') {
  if (currentUser.role !== 'owner') return;
  $('#employeeForm').reset();
  $('#employeeIdInput').value = id;
  if (id) {
    const emp = await idbGet('employees', id);
    if (!emp) return;
    $('#employeeNameInput').value = emp.name || '';
    $('#employeeLoginInput').value = emp.login || '';
    $('#employeeRoleInput').value = emp.role || 'surveyor';
    $('#employeePasswordInput').placeholder = 'Оставьте пустым, чтобы не менять';
  } else {
    $('#employeePasswordInput').placeholder = API_ENABLED ? 'Минимум 6 символов' : 'Минимум 4 символа';
  }
  $('#employeeDialog').showModal();
}

async function saveEmployeeLocal() {
  const id = $('#employeeIdInput').value;
  const name = $('#employeeNameInput').value.trim();
  const loginValue = $('#employeeLoginInput').value.trim().toLowerCase();
  const role = $('#employeeRoleInput').value;
  const password = $('#employeePasswordInput').value;
  if (!name || !loginValue) return showToast('Заполните имя и логин');
  const employees = await idbGetAll('employees');
  if (employees.some(x => String(x.login||'').toLowerCase() === loginValue && x.id !== id)) return showToast('Такой логин уже используется');
  let employee = id ? await idbGet('employees', id) : null;
  if (!employee) employee = { id: makeId('emp'), active: true, createdAt: new Date().toISOString() };
  if (!id && password.length < 4) return showToast('Для нового сотрудника задайте пароль от 4 символов');
  employee.name = name; employee.login = loginValue; employee.role = role; employee.updatedAt = new Date().toISOString();
  if (password) {
    if (password.length < 4) return showToast('Пароль должен быть не короче 4 символов');
    const hashed = await hashPassword(password);
    employee.passwordSalt = hashed.salt; employee.passwordHash = hashed.hash;
  }
  await idbPut('employees', employee);
  $('#employeeDialog').close();
  showToast('Доступ сотрудника сохранён');
  renderEmployees();
}

async function saveEmployee() {
  if (currentUser.role !== 'owner') return;
  if (!API_ENABLED) return saveEmployeeLocal();
  if (!navigator.onLine) return showToast('Изменение сотрудников требует интернет');
  const id = $('#employeeIdInput').value;
  const cached = id ? await idbGet('employees', id) : null;
  const payload = {
    numericId: Number(cached?.numericId || 0),
    name: $('#employeeNameInput').value.trim(),
    login: $('#employeeLoginInput').value.trim().toLowerCase(),
    role: $('#employeeRoleInput').value,
    password: $('#employeePasswordInput').value
  };
  if (!payload.name || !payload.login) return showToast('Заполните имя и логин');
  if (!payload.numericId && payload.password.length < 6) return showToast('Для нового сотрудника задайте пароль от 6 символов');
  try {
    await apiRequest('/users', { method:'POST', body:JSON.stringify(payload) });
    $('#employeeDialog').close();
    showToast('Доступ сотрудника сохранён на сервере');
    await renderEmployees();
  } catch (error) {
    showToast(error.message || 'Не удалось сохранить сотрудника');
  }
}

async function toggleEmployee(id) {
  if (currentUser.role !== 'owner' || id === currentUser.id) return;
  const employee = await idbGet('employees', id);
  if (!employee) return;
  if (!API_ENABLED) {
    employee.active = !employee.active;
    employee.updatedAt = new Date().toISOString();
    await idbPut('employees', employee);
    showToast(employee.active ? 'Доступ включён' : 'Доступ отключён');
    return renderEmployees();
  }
  if (!navigator.onLine) return showToast('Изменение доступа требует интернет');
  try {
    const result = await apiRequest(`/users/${Number(employee.numericId)}/toggle`, { method:'POST', body:'{}' });
    employee.active = !!result.active;
    await idbPut('employees', employee);
    showToast(employee.active ? 'Доступ включён' : 'Доступ отключён');
    renderEmployees();
  } catch (error) {
    showToast(error.message || 'Не удалось изменить доступ');
  }
}

function resetSurveyWizard() {
  $('#surveyForm').reset();
}

async function bootstrap() {
  // Register the offline worker before any login, database or API work: a failed
  // startup must not prevent the next offline launch from being prepared.
  registerServiceWorker();
  db = await openDb();
  await seedDatabase();
  currentUser = await restoreSession();
  bindEvents();
  // Avoid a lost click while IndexedDB and PBKDF2 demo users are seeding.
  $('#loginForm button[type="submit"]').disabled = false;
  updateNetworkState();
  if (currentUser) {
    const returnedSurveyId = await consumeCalculationTransfer();
    showMain();
    const resumeSurveyId = new URLSearchParams(location.search).get('resumeSurvey') || '';
    const targetSurveyId = returnedSurveyId || resumeSurveyId;
    if (targetSurveyId) setTimeout(() => openSurveyDetails(targetSurveyId), 0);
    if (API_ENABLED && navigator.onLine) syncNow({ silent:true });
  } else {
    showLogin();
  }
}
function showLogin() {
  $('#loginView').hidden = false;
  $('#mainView').hidden = true;
  // Focus immediately: a delayed callback could steal focus from password entry.
  $('#loginInput').focus({preventScroll:true});
}
function showMain() {
  $('#loginView').hidden = true;
  $('#mainView').hidden = false;
  if (/\/(?:dev-tools|dev-tools-v4)(?:\/|$)/.test(location.pathname)) {
    try { localStorage.setItem(DEV_ACCESS_KEY, '1'); } catch {}
  }
  applyRoleUi();
  void updateLocalStorageStatus(false);
  switchScreen(currentUser?.role === 'owner' ? 'owner' : 'surveys');
  void prepareV2Home();
}
async function logout() {
  if (API_ENABLED && navigator.onLine && await metaGet('serverToken','')) {
    try { await apiRequest('/logout', { method:'POST', body:'{}' }); } catch {}
  }
  await metaDelete('serverToken');
  await clearSession();
  try { localStorage.removeItem(DEV_ACCESS_KEY); } catch {}
  currentUser = null;
  if(v2Home){v2Home.destroy();v2Home=null;}
  for (const key of Object.keys(ownerCostsCache)) delete ownerCostsCache[key];
  showLogin();
}

function bindEvents() {
  $('#loginForm').addEventListener('submit', async e => {
    e.preventDefault();
    $('#loginError').hidden = true;
    try {
      const user = await login($('#loginInput').value, $('#passwordInput').value);
      if (!user) {
        $('#loginError').textContent = navigator.onLine ? 'Неверный логин или пароль.' : 'Офлайн-вход доступен только после успешного входа на этом телефоне.';
        $('#loginError').hidden = false;
        return;
      }
      const ownerRequiredAfterRestore=await metaGet('restoreOwnerRequired',false);
      if(ownerRequiredAfterRestore&&user.role!=='owner'){
        if(API_ENABLED&&navigator.onLine&&await metaGet('serverToken','')){try{await apiRequest('/logout',{method:'POST',body:'{}'})}catch{}}
        await metaDelete('serverToken');await metaDelete('serverUser');
        $('#loginError').textContent='Восстановлена полная копия предприятия. Войдите под учётной записью собственника.';
        $('#loginError').hidden=false;
        return;
      }
      if(ownerRequiredAfterRestore)await metaDelete('restoreOwnerRequired');
      await saveSession(user);
      currentUser = user;
      void updateLocalStorageStatus(true);
      $('#loginForm').reset();
      const returnedSurveyId = await consumeCalculationTransfer();
      showMain();
      const resumeSurveyId = new URLSearchParams(location.search).get('resumeSurvey') || '';
    const targetSurveyId = returnedSurveyId || resumeSurveyId;
    if (targetSurveyId) setTimeout(() => openSurveyDetails(targetSurveyId), 0);
      if (lastSyncMessage) showToast(lastSyncMessage);
      if (API_ENABLED && navigator.onLine) syncNow({ silent:true });
    } catch (error) {
      $('#loginError').textContent = error.message || 'Не удалось выполнить вход.';
      $('#loginError').hidden = false;
    }
  });
  window.addEventListener('online', () => { updateNetworkState(); if (currentUser) syncNow({ silent:true }); });
  window.addEventListener('offline', updateNetworkState);
  $$('.nav-btn').forEach(btn => btn.addEventListener('click', () => btn.dataset.screen && switchScreen(btn.dataset.screen)));
  $('#teamNavBtn')?.addEventListener('click', () => switchScreen('team'));
  $('#profileBtn').addEventListener('click', () => switchScreen('settings'));
  $('#logoutBtn').addEventListener('click', logout);
  $('#syncNowBtn')?.addEventListener('click', () => syncNow({ silent:false }));
  $('#backupExportBtn')?.addEventListener('click', async()=>{
    const output=$('#backupExportStatus'),button=$('#backupExportBtn');
    if(currentUser?.role!=='owner'){if(output)output.textContent='Резервная копия доступна только собственнику';return}
    const passphrase=$('#backupExportPassphrase').value,confirm=$('#backupExportPassphraseConfirm').value;
    if(passphrase.length<12||passphrase.length>256){output.textContent='Введите фразу длиной от 12 до 256 символов';return}
    if(passphrase!==confirm){output.textContent='Фразы не совпадают';return}
    button.disabled=true;output.textContent='Создаём зашифрованную копию…';
    try{
      const content=await createLocalBackup(db,currentUser,passphrase);
      const blob=new Blob([content],{type:'application/json'});
      const url=URL.createObjectURL(blob),link=document.createElement('a');
      link.href=url;link.download='kd-surveyor-backup-'+new Date().toISOString().slice(0,10)+'.json';
      document.body.append(link);link.click();link.remove();
      setTimeout(()=>URL.revokeObjectURL(url),1500);
      output.textContent='Зашифрованная копия скачана. Храните файл и фразу отдельно.';
    }catch(error){output.textContent=error.message||'Не удалось создать резервную копию'}
    finally{$('#backupExportPassphrase').value='';$('#backupExportPassphraseConfirm').value='';button.disabled=false}
  });
  $('#backupRestoreBtn')?.addEventListener('click',async()=>{
    const output=$('#backupRestoreStatus'),button=$('#backupRestoreBtn'),file=$('#backupRestoreFile').files?.[0],passphrase=$('#backupRestorePassphrase').value;
    if(!file){output.textContent='Выберите файл резервной копии';return}
    if(file.size>72*1024*1024){output.textContent='Файл резервной копии слишком велик';return}
    if(passphrase.length<12||passphrase.length>256){output.textContent='Введите фразу длиной от 12 до 256 символов';return}
    button.disabled=true;output.textContent='Проверяем файл и восстанавливаем данные…';
    try{
      const counts=await restoreLocalBackup(db,await file.text(),passphrase);
      try{for(let i=sessionStorage.length-1;i>=0;i--){const key=sessionStorage.key(i);if(key?.startsWith('kd-owner-demo-'))sessionStorage.removeItem(key)}}catch{}
      output.textContent='Восстановлено: '+counts.clients+' клиентов, '+counts.surveys+' замеров. Теперь войдите в приложение.';
      $('#backupRestorePassphrase').value='';$('#backupRestoreFile').value='';
      $('#loginInput').focus({preventScroll:true});
    }catch(error){output.textContent=error.message||'Не удалось восстановить резервную копию'}
    finally{button.disabled=false}
  });
  $('#openTeamBtn')?.addEventListener('click', () => switchScreen('team'));
  $('#newSurveyBtn').addEventListener('click', () => { resetSurveyWizard(); $('#surveyDialog').showModal(); });
  $('#open3DCalcBtn')?.addEventListener('click', open3DCalculator);
  $('#close3DCalcBtn')?.addEventListener('click', () => switchScreen('surveys'));
  $('#surveySearch')?.addEventListener('input', () => renderSurveys());
  $('#saveSurveyBtn').addEventListener('click', async () => {
    const phone = $('#surveyClientPhone').value;
    const address = $('#surveyAddress').value.trim();
    if (!isOptionalPhoneValid(phone)) return showToast('Проверьте номер телефона или оставьте поле пустым');
    const survey = await createSurvey({
      name: '',
      phone: $('#surveyClientPhone').value,
      address,
      note: $('#surveyNote').value,
      workTypes: []
    });
    $('#surveyDialog').close();
    showToast(`${displaySurveyNumber(survey)} создан`);
    await renderSurveys();
    await openSurveyDetails(survey.id);
  });
  $('#surveyClientPhone').addEventListener('input', e => { e.target.value = formatPhone(e.target.value); });
  $('#surveyDataPhone')?.addEventListener('input', e => { e.target.value = formatPhone(e.target.value); });
  $('#clientPhoneInput').addEventListener('input', e => { e.target.value = formatPhone(e.target.value); });
  $('#newClientBtn').addEventListener('click', () => { $('#clientForm').reset(); $('#clientDialog').showModal(); });
  $('#saveClientBtn').addEventListener('click', saveClientFromDialog);
  $('#clientSearch').addEventListener('input', e => renderClients(e.target.value));
  $('#newEmployeeBtn').addEventListener('click', () => openEmployeeDialog());
  $('#saveEmployeeBtn').addEventListener('click', saveEmployee);
  $('#closeDetailsBtn').addEventListener('click', () => $('#surveyDetailsDialog').close());
  $('#closeCustomerPreviewBtn')?.addEventListener('click', () => $('#customerPreviewDialog').close());
  $('#customerPreviewDialog')?.addEventListener('close', () => {
    const preview = $('#customerPreviewDialog');
    const id = preview?.dataset.surveyId;
    if (preview) delete preview.dataset.surveyId;
    if (id) openSurveyDetails(id);
  });
  $('#closeSurveyDataBtn')?.addEventListener('click', () => $('#surveyDataDialog')?.close());
  $('#saveSurveyDataBtn')?.addEventListener('click', saveSurveyData);
  $('#closeCalculationPickerBtn')?.addEventListener('click', () => $('#calculationPickerDialog')?.close());
  $('#calculationPickerDialog')?.addEventListener('click', event => {
    const button = event.target.closest('[data-launch-calculation]');
    if (!button) return;
    launchCalculation(button.dataset.launchCalculation);
  });
  $('#closePlanBtn').addEventListener('click', () => $('#planDialog').close());
  $('#addPlanLineBtn').addEventListener('click', addPlanLine);
  $('#deletePlanLineBtn').addEventListener('click', deletePlanLine);
  $('#savePlanBtn').addEventListener('click', savePlan);
  $('#cancelInsertBtn').addEventListener('click', closePlanSheets);
  $('#closePlanEditorBtn').addEventListener('click', closePlanSheets);
  $('#donePlanItemBtn').addEventListener('click', closePlanSheets);
  $('#planSheetBackdrop').addEventListener('click', closePlanSheets);
  $('#movePlanItemLeftBtn').addEventListener('click', () => movePlanItem(-1));
  $('#movePlanItemRightBtn').addEventListener('click', () => movePlanItem(1));
  $('#deletePlanItemBtn').addEventListener('click', deletePlanItem);
  $('#planLineName').addEventListener('input', e => {
    const line=currentPlanLine();
    if(!line) return;
    line.name=e.target.value.slice(0,80);
    renderPlanCanvas(line);
    $('#planLineTabs').querySelector('[data-plan-line="'+line.id+'"]')?.replaceChildren(document.createTextNode(line.name || 'Линия'));
  });
  $('#planLineTabs').addEventListener('click', e => {
    const button=e.target.closest('[data-plan-line]');
    if(!button) return;
    activePlanLineId=button.dataset.planLine;
    activePlanItemId='';
    activePlanQuickPost=false;
    activeInsertIndex=null;
    $('#insertPanel').hidden=true;
    $('#planEditor').hidden=true;
    syncPlanSheetBackdrop();
    renderPlanEditor();
  });
  $('#planVisualModeBtn').addEventListener('click', () => setPlanVisualMode(true));
  $('#planAddToggleBtn').addEventListener('click', () => {
    planAddPickerOpen=!planAddPickerOpen;
    renderPlanAddPicker();
  });
  $('#planListModeBtn').addEventListener('click', () => setPlanVisualMode(false));
  $('#planItems').addEventListener('click', e => {
    const insert=e.target.closest('[data-plan-insert]');
    if(insert) return showInsertPanel(Number(insert.dataset.planInsert));
    const row=e.target.closest('[data-select-plan-item]');
    if(row) selectPlanItem(row.dataset.selectPlanItem);
  });
  $('#planCanvas').addEventListener('click', e => {
    const insert=e.target.closest('[data-plan-insert-canvas]');
    if(insert) return showInsertPanel(Number(insert.dataset.planInsertCanvas));
    const divide=e.target.closest('[data-divide-fence]');
    if(divide) return autoDivideFence(divide.dataset.divideFence);
    const plus=e.target.closest('[data-split-fence]');
    if(plus) return splitFenceOnCanvas(plus.dataset.splitFence);
    const part=e.target.closest('[data-select-plan-item]');
    if(part) selectPlanItem(part.dataset.selectPlanItem,true);
  });
  $('.plan-fast-add').addEventListener('click', e => {
    const button=e.target.closest('[data-plan-quick-add]');
    if(button) quickAddPlanItem(button.dataset.planQuickAdd);
  });
  $('#planQuickElementActions').addEventListener('click', e => {
    if(e.target.closest('[data-plan-inline-auto-divide]'))return autoDivideFence(activePlanItemId);
    if(e.target.closest('[data-plan-inline-split]'))return splitFenceOnCanvas(activePlanItemId);
    if(e.target.closest('[data-plan-inline-dismiss]'))return closePlanSheets();
    if(e.target.closest('[data-plan-inline-delete]'))return deletePlanItem();
    const move=e.target.closest('[data-plan-inline-move]');
    if(move)return movePlanItem(Number(move.dataset.planInlineMove));
    const step=e.target.closest('[data-plan-inline-step]');
    if(step) {
      const [field,delta]=step.dataset.planInlineStep.split(':');
      const item=currentPlanItem();
      if(item) return setInlinePlanField(field,Math.round((Number(item[field])+Number(delta))*100)/100);
    }
  });
  $('#planQuickElementActions').addEventListener('change', e => {
    const field=e.target.dataset.planInlineField;
    if(field)setInlinePlanField(field,e.target.value);
  });
  $('#planQuickPostActions').addEventListener('click', e => {
    if(e.target.closest('[data-plan-post-toggle]')) return changeQuickPostState();
    if(e.target.closest('[data-plan-post-remove]')) return removeQuickPost();
    if(e.target.closest('[data-plan-post-details]')) return selectPlanItem(activePlanItemId);
  });
  $('#planQuickPostActions').addEventListener('change',e => {
    if(e.target.matches('[data-plan-post-position]')) moveQuickPostToDistance(e.target.value);
  });
  $('#undoPlanPostBtn').addEventListener('click',undoLastPostAction);
  $('#insertPanel').addEventListener('click', e => {
    const button=e.target.closest('[data-add-plan-item]');
    if(button) addPlanItem(button.dataset.addPlanItem);
  });
  $('#planEditorFields').addEventListener('change', e => {
    const field=e.target.dataset.planField;
    const item=currentPlanItem();
    if(!field || !item) return;
    let value=e.target.value;
    if(field==='width') value=Math.max(.1,Math.min(100,Number(value)||.1));
    if(field==='height') value=Math.max(.5,Math.min(5,Number(value)||.5));
    item[field]=value;
    renderPlanEditor();
  });
  $$('[data-survey-filter]').forEach(btn => btn.addEventListener('click', () => {
    currentSurveyFilter = btn.dataset.surveyFilter;
    $$('[data-survey-filter]').forEach(x => x.classList.toggle('active', x === btn));
    renderSurveys();
  }));
}

async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  try {
    const isCleanDevPwa = /\/zamer-app-v2(?:\/|$)/.test(location.pathname);
    const inDevShell = /\/(?:dev-tools|dev-tools-v4)(?:\/|$)/.test(location.pathname) || isCleanDevPwa;
    // The old clean DEV PWA registered ./sw.js, whose narrow scope cannot
    // serve the sibling gates, fence and canopy calculators when offline.
    // Retire only that old worker; never touch other app registrations.
    let migratedFromLocalWorker = false;
    if (isCleanDevPwa) {
      const previous = await navigator.serviceWorker.getRegistration('./');
      const localScope = new URL('./', location.href).href;
      if (previous?.scope === localScope) {
        migratedFromLocalWorker = await previous.unregister();
      }
    }
    const registration = await navigator.serviceWorker.register(
      inDevShell ? '../site-sw.js' : './sw.js',
      inDevShell ? {scope:'../', updateViaCache:'none'} : {updateViaCache:'none'}
    );
    try { await registration.update(); } catch {}
    if (migratedFromLocalWorker && navigator.onLine &&
        navigator.serviceWorker.controller?.scriptURL.includes('/zamer-app-v2/sw.js') &&
        sessionStorage.getItem('kd-surveyor-sw-migrated') !== '1') {
      sessionStorage.setItem('kd-surveyor-sw-migrated', '1');
      location.reload();
    }
  } catch (e) {
    console.warn('SW registration failed', e);
  }
}

bootstrap().catch(err => {
  console.error(err);
  document.body.innerHTML = `<div style="padding:24px;font-family:sans-serif"><h2>Не удалось запустить приложение</h2><pre>${escapeHtml(err?.message || String(err))}</pre></div>`;
});
