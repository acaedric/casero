import { WAKE_WORD_DISPLAY } from '../config/voiceAgent';
import type {
  Client,
  DriveBackupBusinessConfig,
  Seller,
  Transaction,
} from '../types/domain';
import { formatSoles } from '../utils/currency';
import { formatItemsSummary, formatTransactionSource } from '../utils/format';

export const DRIVE_ROOT_FOLDER_NAME = `${WAKE_WORD_DISPLAY} - Respaldos`;
const DEMO_FILES_STORAGE_KEY = 'kipu_drive_demo_files_v1';

export class DriveAuthExpiredError extends Error {
  constructor(message = 'Tu sesión de Google Drive expiró. Reconecta para continuar respaldando.') {
    super(message);
    this.name = 'DriveAuthExpiredError';
  }
}

export class DriveNetworkError extends Error {
  constructor(message = 'Sin conexión a internet. El respaldo se reintentará automáticamente al volver la red.') {
    super(message);
    this.name = 'DriveNetworkError';
  }
}

/**
 * Formats a Date or ISO timestamp into local YYYY-MM-DD calendar date key.
 */
export function toLocalDateKey(input: Date | string): string {
  const dt = typeof input === 'string' ? new Date(input) : input;
  const year = dt.getFullYear();
  const month = String(dt.getMonth() + 1).padStart(2, '0');
  const day = String(dt.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatDateKeyLabel(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map((n) => Number.parseInt(n, 10));
  if (!y || !m || !d) return dateKey;
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('es-PE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function buildDailyBackupFileName(dateKey: string): string {
  return `movimientos-${dateKey}.csv`;
}

function escapeCsvCell(value: string): string {
  const trimmed = value.replace(/\r?\n/g, ' ');
  const neutralized = /^[=+\-@\t\r]/.test(trimmed) ? `'${trimmed}` : trimmed;
  if (/[",;]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

export interface DailyCsvPayload {
  dateKey: string;
  fileName: string;
  csvContent: string;
  movementsCount: number;
  totalCreditsCents: number;
  totalPaymentsCents: number;
  netCents: number;
}

/**
 * Generates a UTF-8 with BOM CSV file for all movements belonging to a single local calendar date (YYYY-MM-DD),
 * including the required columns and final daily summary row.
 */
export function buildDailyMovementsCsv(params: {
  dateKey: string;
  transactions: Transaction[];
  clients: Client[];
  sellers: Seller[];
}): DailyCsvPayload {
  const { dateKey, transactions, clients, sellers } = params;
  const clientMap = new Map(clients.map((c) => [c.id, c.name]));
  const sellerMap = new Map(sellers.map((s) => [s.id, s.name]));

  const dayTransactions = transactions
    .filter((tx) => toLocalDateKey(tx.createdAt) === dateKey)
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

  let totalCreditsCents = 0;
  let totalPaymentsCents = 0;

  const headers = [
    'Fecha',
    'Hora',
    'Cliente',
    'Tipo',
    'Monto',
    'Origen',
    'Vendedor',
    'Nota',
    'Estado',
  ];

  const dataRows = dayTransactions.map((tx) => {
    const dt = new Date(tx.createdAt);
    const fecha = dt.toLocaleDateString('es-PE');
    const hora = dt.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' });
    const clientName = clientMap.get(tx.clientId) ?? 'Cliente eliminado';
    const typeLabel = tx.type === 'credit' ? 'Fiado' : 'Pago';
    const amountLabel = formatSoles(tx.amountCents);
    const sourceLabel = formatTransactionSource(tx.source);
    const sellerName = sellerMap.get(tx.sellerId) ?? 'Vendedor';

    const itemsText = formatItemsSummary(tx.items);
    const noteParts = [itemsText, tx.note].filter(Boolean);
    const noteLabel = noteParts.join(' · ') || tx.rawTranscript || '';
    const statusLabel = tx.reversedAt ? 'Anulado' : 'Activo';

    if (!tx.reversedAt) {
      if (tx.type === 'credit') totalCreditsCents += tx.amountCents;
      else totalPaymentsCents += tx.amountCents;
    }

    return [
      fecha,
      hora,
      clientName,
      typeLabel,
      amountLabel,
      sourceLabel,
      sellerName,
      noteLabel,
      statusLabel,
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  const netCents = totalCreditsCents - totalPaymentsCents;
  const summaryRow = [
    'RESUMEN DEL DÍA',
    dateKey,
    `Total Fiado: ${formatSoles(totalCreditsCents)}`,
    `Total Cobrado: ${formatSoles(totalPaymentsCents)}`,
    `Neto del día: ${formatSoles(netCents)}`,
    '',
    '',
    `${dayTransactions.length} movimiento(s)`,
    '',
  ]
    .map(escapeCsvCell)
    .join(',');

  const bom = '\uFEFF';
  const csvContent =
    bom + [headers.map(escapeCsvCell).join(','), ...dataRows, summaryRow].join('\n');

  return {
    dateKey,
    fileName: buildDailyBackupFileName(dateKey),
    csvContent,
    movementsCount: dayTransactions.length,
    totalCreditsCents,
    totalPaymentsCents,
    netCents,
  };
}

/**
 * Returns sorted local date keys (oldest to newest) that have movements needing backup:
 * - Any past day (< today) with movements that was never synced or modified after its last sync
 * - Today if `includeToday` is true and today has movements not yet synced or modified after last sync
 */
export function findDatesNeedingBackup(
  transactions: Transaction[],
  config: DriveBackupBusinessConfig,
  options: { includeToday: boolean; now?: Date }
): string[] {
  const todayKey = toLocalDateKey(options.now ?? new Date());
  const latestMutationByDate = new Map<string, number>();

  for (const tx of transactions) {
    const key = toLocalDateKey(tx.createdAt);
    const createdMs = new Date(tx.createdAt).getTime();
    const reversedMs = tx.reversedAt ? new Date(tx.reversedAt).getTime() : 0;
    const latestMs = Math.max(createdMs, reversedMs);
    const prev = latestMutationByDate.get(key) ?? 0;
    if (latestMs > prev) {
      latestMutationByDate.set(key, latestMs);
    }
  }

  const dates = new Set<string>(config.pendingDates);

  for (const [dateKey, latestMutationMs] of latestMutationByDate.entries()) {
    if (dateKey > todayKey) continue;
    if (dateKey === todayKey && !options.includeToday) continue;

    const lastSyncedIso = config.lastSyncedAtByDate[dateKey];
    const lastSyncedMs = lastSyncedIso ? new Date(lastSyncedIso).getTime() : 0;
    if (!lastSyncedIso || latestMutationMs > lastSyncedMs) {
      dates.add(dateKey);
    }
  }

  return Array.from(dates)
    .filter((dateKey) => latestMutationByDate.has(dateKey))
    .sort((a, b) => a.localeCompare(b));
}

export function isCloseTimeReached(closeTime: string, now: Date = new Date()): boolean {
  const [hStr, mStr] = closeTime.split(':');
  const targetH = Number.parseInt(hStr ?? '22', 10);
  const targetM = Number.parseInt(mStr ?? '0', 10);
  if (Number.isNaN(targetH) || Number.isNaN(targetM)) return false;

  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  const targetMinutes = targetH * 60 + targetM;
  return currentMinutes >= targetMinutes;
}

// --- Google Drive API v3 helpers ---

function escapeDriveQueryValue(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

async function driveFetch(url: string, init: RequestInit): Promise<Response> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new DriveNetworkError();
  }
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch {
    throw new DriveNetworkError();
  }
  if (res.status === 401) {
    throw new DriveAuthExpiredError();
  }
  return res;
}

async function findFolderByName(
  accessToken: string,
  name: string,
  parentId?: string
): Promise<string | null> {
  const escaped = escapeDriveQueryValue(name);
  const parentClause = parentId
    ? ` and '${escapeDriveQueryValue(parentId)}' in parents`
    : ` and 'root' in parents`;
  const q = `mimeType = 'application/vnd.google-apps.folder' and name = '${escaped}' and trashed = false${parentClause}`;
  const url = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name)&spaces=drive&pageSize=1`;

  const res = await driveFetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new Error('No se pudo consultar las carpetas en Google Drive.');
  }
  const data = (await res.json()) as { files?: { id: string; name: string }[] };
  return data.files?.[0]?.id ?? null;
}

async function createFolder(
  accessToken: string,
  name: string,
  parentId?: string
): Promise<string> {
  const metadata: Record<string, unknown> = {
    name,
    mimeType: 'application/vnd.google-apps.folder',
  };
  if (parentId) {
    metadata.parents = [parentId];
  }

  const res = await driveFetch('https://www.googleapis.com/drive/v3/files?fields=id', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(metadata),
  });
  if (!res.ok) {
    throw new Error(`No se pudo crear la carpeta "${name}" en Google Drive.`);
  }
  const data = (await res.json()) as { id: string };
  return data.id;
}

async function verifyFolderExists(accessToken: string, folderId: string): Promise<boolean> {
  const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(folderId)}?fields=id,trashed`;
  const res = await driveFetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (res.status === 404) return false;
  if (!res.ok) return false;
  const data = (await res.json()) as { id?: string; trashed?: boolean };
  return Boolean(data.id && !data.trashed);
}

/**
 * Ensures "Kipu - Respaldos" -> "[Nombre de la bodega]" exists in Google Drive without duplicates.
 */
export async function ensureDriveFolderHierarchy(params: {
  accessToken: string;
  businessName: string;
  cachedRootFolderId: string | null;
  cachedBusinessFolderId: string | null;
}): Promise<{ rootFolderId: string; businessFolderId: string }> {
  const { accessToken, businessName, cachedRootFolderId, cachedBusinessFolderId } = params;
  const safeBusinessName = businessName.trim() || 'Mi Bodega';

  let rootFolderId = cachedRootFolderId;
  if (rootFolderId) {
    const ok = await verifyFolderExists(accessToken, rootFolderId);
    if (!ok) rootFolderId = null;
  }
  if (!rootFolderId) {
    rootFolderId =
      (await findFolderByName(accessToken, DRIVE_ROOT_FOLDER_NAME)) ??
      (await createFolder(accessToken, DRIVE_ROOT_FOLDER_NAME));
  }

  let businessFolderId = cachedBusinessFolderId;
  if (businessFolderId) {
    const ok = await verifyFolderExists(accessToken, businessFolderId);
    if (!ok) businessFolderId = null;
  }
  if (!businessFolderId) {
    businessFolderId =
      (await findFolderByName(accessToken, safeBusinessName, rootFolderId)) ??
      (await createFolder(accessToken, safeBusinessName, rootFolderId));
  }

  return { rootFolderId, businessFolderId };
}

async function findFileInFolder(
  accessToken: string,
  folderId: string,
  fileName: string
): Promise<string | null> {
  const q = `name = '${escapeDriveQueryValue(fileName)}' and '${escapeDriveQueryValue(folderId)}' in parents and trashed = false`;
  const url = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name)&spaces=drive&pageSize=1`;
  const res = await driveFetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { files?: { id: string }[] };
  return data.files?.[0]?.id ?? null;
}

/**
 * Creates or updates `movimientos-YYYY-MM-DD.csv` inside the business Drive folder without creating duplicates.
 */
export async function upsertDailyCsvToDrive(params: {
  accessToken: string;
  businessFolderId: string;
  fileName: string;
  csvContent: string;
  knownFileId: string | null;
}): Promise<{ fileId: string; updatedExisting: boolean }> {
  const { accessToken, businessFolderId, fileName, csvContent, knownFileId } = params;

  let targetFileId = knownFileId;
  if (!targetFileId) {
    targetFileId = await findFileInFolder(accessToken, businessFolderId, fileName);
  }

  // Update existing file in place
  if (targetFileId) {
    const patchUrl = `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(targetFileId)}?uploadType=media&fields=id`;
    const patchRes = await driveFetch(patchUrl, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'text/csv; charset=utf-8',
      },
      body: csvContent,
    });

    if (patchRes.ok) {
      const data = (await patchRes.json()) as { id: string };
      return { fileId: data.id || targetFileId, updatedExisting: true };
    }

    // If file was deleted manually from Drive (404), fall through and recreate it cleanly
    if (patchRes.status !== 404) {
      throw new Error(`No se pudo actualizar ${fileName} en Google Drive.`);
    }
  }

  // Create new CSV file inside businessFolderId via multipart upload
  const boundary = `kipu_drive_${Date.now().toString(36)}`;
  const metadata = JSON.stringify({
    name: fileName,
    mimeType: 'text/csv',
    parents: [businessFolderId],
  });

  const multipartBody =
    `--${boundary}\r\n` +
    'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
    `${metadata}\r\n` +
    `--${boundary}\r\n` +
    'Content-Type: text/csv; charset=utf-8\r\n\r\n' +
    `${csvContent}\r\n` +
    `--${boundary}--`;

  const createRes = await driveFetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: multipartBody,
    }
  );

  if (!createRes.ok) {
    throw new Error(`No se pudo subir ${fileName} a Google Drive.`);
  }

  const created = (await createRes.json()) as { id: string };
  return { fileId: created.id, updatedExisting: false };
}

// --- Demo / Simulation Mode Storage (LocalStorage) ---

interface DemoDriveFileEntry {
  fileId: string;
  folderPath: string;
  fileName: string;
  csvContent: string;
  updatedAt: string;
}

export function upsertDailyCsvDemo(params: {
  businessId: string;
  businessName: string;
  dateKey: string;
  fileName: string;
  csvContent: string;
  knownFileId: string | null;
}): { fileId: string; updatedExisting: boolean; folderPath: string } {
  const folderPath = `${DRIVE_ROOT_FOLDER_NAME} / ${params.businessName.trim() || 'Mi Bodega'}`;
  let store: Record<string, DemoDriveFileEntry> = {};
  try {
    const raw = localStorage.getItem(DEMO_FILES_STORAGE_KEY);
    if (raw) store = JSON.parse(raw) as Record<string, DemoDriveFileEntry>;
  } catch {
    store = {};
  }

  const key = `${params.businessId}::${params.dateKey}`;
  const existing = store[key];
  const fileId = existing?.fileId ?? params.knownFileId ?? `demo_file_${params.dateKey}`;

  store[key] = {
    fileId,
    folderPath,
    fileName: params.fileName,
    csvContent: params.csvContent,
    updatedAt: new Date().toISOString(),
  };

  try {
    localStorage.setItem(DEMO_FILES_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore quota errors in demo mode
  }

  return { fileId, updatedExisting: Boolean(existing), folderPath };
}
