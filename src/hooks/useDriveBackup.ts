import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PLAN_CONFIGS } from '../config/plans';
import {
  clearInMemoryAccessToken,
  disconnectGoogleDrive,
  getEnvGoogleClientId,
  getInMemoryAccessToken,
  hasProvisionedGoogleOAuth,
  signInGoogleDrive,
  subscribeGoogleAuth,
} from '../services/googleDriveAuth';
import {
  buildDailyBackupFileName,
  buildDailyMovementsCsv,
  DRIVE_ROOT_FOLDER_NAME,
  DriveAuthExpiredError,
  DriveNetworkError,
  ensureDriveFolderHierarchy,
  findDatesNeedingBackup,
  isCloseTimeReached,
  toLocalDateKey,
  upsertDailyCsvDemo,
  upsertDailyCsvToDrive,
} from '../services/googleDriveBackupService';
import type {
  Business,
  Client,
  DriveBackupBusinessConfig,
  DriveBackupHistoryItem,
  DriveBackupMode,
  DriveConnectionStatus,
  Seller,
  Transaction,
} from '../types/domain';

const BACKUP_CONFIG_STORAGE_KEY = 'kipu_drive_backup_cfg_v1';
const AUTO_CHECK_INTERVAL_MS = 2 * 60 * 1000; // Lightweight 2-minute check for daily close time
const MAX_HISTORY_ITEMS = 7;

export interface BackupPlanItemPreview {
  dateKey: string;
  fileName: string;
  willUpdateExisting: boolean;
  movementsCount: number;
  totalCreditsCents: number;
  totalPaymentsCents: number;
  netCents: number;
}

export interface BackupExecutionResult {
  uploadedCount: number;
  pendingCount: number;
  expired: boolean;
  offline: boolean;
  message: string;
}

function getDefaultMode(): DriveBackupMode {
  return hasProvisionedGoogleOAuth() || Boolean(getEnvGoogleClientId()) ? 'google' : 'demo';
}

function buildDefaultConfig(): DriveBackupBusinessConfig {
  return {
    mode: getDefaultMode(),
    customClientId: '',
    connectedEmail: null,
    connectedName: null,
    wasConnected: false,
    autoBackupEnabled: false,
    closeTime: '22:00',
    lastBackupAt: null,
    rootFolderId: null,
    businessFolderId: null,
    fileIdByDate: {},
    lastSyncedAtByDate: {},
    pendingDates: [],
    history: [],
  };
}

function readAllConfigs(): Record<string, DriveBackupBusinessConfig> {
  try {
    const raw = localStorage.getItem(BACKUP_CONFIG_STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, DriveBackupBusinessConfig>;
  } catch {
    return {};
  }
}

function readBusinessConfig(businessId: string): DriveBackupBusinessConfig {
  const all = readAllConfigs();
  const saved = all[businessId];
  if (!saved) return buildDefaultConfig();
  return {
    ...buildDefaultConfig(),
    ...saved,
    fileIdByDate: saved.fileIdByDate ?? {},
    lastSyncedAtByDate: saved.lastSyncedAtByDate ?? {},
    pendingDates: Array.isArray(saved.pendingDates) ? saved.pendingDates : [],
    history: Array.isArray(saved.history) ? saved.history.slice(0, MAX_HISTORY_ITEMS) : [],
  };
}

function writeBusinessConfig(businessId: string, cfg: DriveBackupBusinessConfig): void {
  const all = readAllConfigs();
  all[businessId] = cfg;
  try {
    localStorage.setItem(BACKUP_CONFIG_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // Ignore storage quota errors
  }
}

function mergeHistory(
  existing: DriveBackupHistoryItem[],
  updates: DriveBackupHistoryItem[]
): DriveBackupHistoryItem[] {
  const byDate = new Map<string, DriveBackupHistoryItem>();
  for (const item of existing) {
    byDate.set(item.dateKey, item);
  }
  for (const item of updates) {
    byDate.set(item.dateKey, item);
  }
  return Array.from(byDate.values())
    .sort((a, b) => b.dateKey.localeCompare(a.dateKey))
    .slice(0, MAX_HISTORY_ITEMS);
}

interface UseDriveBackupParams {
  business: Business | null;
  clients: Client[];
  sellers: Seller[];
  transactions: Transaction[];
  onNotify?: (message: string, detail?: string) => void;
}

export function useDriveBackup({
  business,
  clients,
  sellers,
  transactions,
  onNotify,
}: UseDriveBackupParams) {
  const businessId = business?.id ?? null;
  const isPro = business ? PLAN_CONFIGS[business.plan].canDriveBackup : false;

  const [config, setConfig] = useState<DriveBackupBusinessConfig>(() =>
    businessId ? readBusinessConfig(businessId) : buildDefaultConfig()
  );
  const [isConnecting, setIsConnecting] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [tokenTick, setTokenTick] = useState(0);

  const syncingRef = useRef(false);
  const configRef = useRef(config);
  configRef.current = config;

  // Reload config when active business changes
  useEffect(() => {
    if (!businessId) return;
    setConfig(readBusinessConfig(businessId));
    setAuthNotice(null);
  }, [businessId]);

  // Listen for Firebase sign-out / token invalidation
  useEffect(() => {
    return subscribeGoogleAuth(() => {
      setTokenTick((t) => t + 1);
    });
  }, []);

  const persistConfig = useCallback(
    (updater: (prev: DriveBackupBusinessConfig) => DriveBackupBusinessConfig) => {
      if (!businessId) return;
      setConfig((prev) => {
        const next = updater(prev);
        configRef.current = next;
        writeBusinessConfig(businessId, next);
        return next;
      });
    },
    [businessId]
  );

  // Compute real-time connection status
  void tokenTick;
  const connectionStatus: DriveConnectionStatus = useMemo(() => {
    if (!isPro || !config.wasConnected) return 'disconnected';
    if (config.mode === 'demo') return 'connected';
    return getInMemoryAccessToken() ? 'connected' : 'expired';
  }, [config.mode, config.wasConnected, isPro, tokenTick]);

  // Compute unsynced / pending dates (past missed days + today if close time reached or already pending)
  const pendingDates = useMemo(() => {
    if (!isPro || !config.wasConnected) return [];
    const includeToday =
      config.autoBackupEnabled && isCloseTimeReached(config.closeTime);
    return findDatesNeedingBackup(transactions, config, { includeToday });
  }, [config, isPro, transactions]);

  const folderPathLabel = useMemo(() => {
    const bizName = business?.name.trim() || 'Mi Bodega';
    return `${DRIVE_ROOT_FOLDER_NAME} / ${bizName}`;
  }, [business?.name]);

  const buildBackupPreview = useCallback(
    (explicitDates?: string[]): BackupPlanItemPreview[] => {
      const todayKey = toLocalDateKey(new Date());
      let targetDates = explicitDates && explicitDates.length > 0 ? explicitDates : [];

      if (targetDates.length === 0) {
        // Include all unsynced dates (including today) or today's date if it has movements
        const unsynced = findDatesNeedingBackup(transactions, configRef.current, {
          includeToday: true,
        });
        if (unsynced.length > 0) {
          targetDates = unsynced;
        } else {
          // If everything is already up-to-date, allow refreshing today's file (or latest day with movements)
          const hasToday = transactions.some((tx) => toLocalDateKey(tx.createdAt) === todayKey);
          if (hasToday) {
            targetDates = [todayKey];
          } else if (transactions.length > 0) {
            const latestKey = toLocalDateKey(transactions[0].createdAt);
            targetDates = [latestKey];
          }
        }
      }

      return targetDates.map((dateKey) => {
        const payload = buildDailyMovementsCsv({
          dateKey,
          transactions,
          clients,
          sellers,
        });
        return {
          dateKey,
          fileName: payload.fileName,
          willUpdateExisting: Boolean(configRef.current.fileIdByDate[dateKey]),
          movementsCount: payload.movementsCount,
          totalCreditsCents: payload.totalCreditsCents,
          totalPaymentsCents: payload.totalPaymentsCents,
          netCents: payload.netCents,
        };
      });
    },
    [clients, sellers, transactions]
  );

  const executeBackupForDates = useCallback(
    async (
      targetDates: string[],
      options: { silentIfEmpty?: boolean; isAuto?: boolean } = {}
    ): Promise<BackupExecutionResult> => {
      if (!business || !isPro) {
        return {
          uploadedCount: 0,
          pendingCount: 0,
          expired: false,
          offline: false,
          message: 'El respaldo en Google Drive es exclusivo del Plan Pro.',
        };
      }
      if (syncingRef.current) {
        return {
          uploadedCount: 0,
          pendingCount: 0,
          expired: false,
          offline: false,
          message: 'Ya hay un respaldo en curso.',
        };
      }

      const uniqueDates = Array.from(new Set(targetDates)).sort((a, b) => a.localeCompare(b));
      if (uniqueDates.length === 0) {
        return {
          uploadedCount: 0,
          pendingCount: 0,
          expired: false,
          offline: false,
          message: 'No hay movimientos para respaldar.',
        };
      }

      const currentCfg = configRef.current;

      // Offline guard
      if (currentCfg.mode === 'google' && typeof navigator !== 'undefined' && !navigator.onLine) {
        const nowIso = new Date().toISOString();
        const pendingItems: DriveBackupHistoryItem[] = uniqueDates.map((dateKey) => {
          const payload = buildDailyMovementsCsv({ dateKey, transactions, clients, sellers });
          return {
            dateKey,
            fileName: payload.fileName,
            fileId: currentCfg.fileIdByDate[dateKey] ?? null,
            movementsCount: payload.movementsCount,
            totalCreditsCents: payload.totalCreditsCents,
            totalPaymentsCents: payload.totalPaymentsCents,
            netCents: payload.netCents,
            status: 'pending',
            updatedAt: nowIso,
            errorMessage: 'Sin conexión a internet. Se reintentará al volver la red.',
            mode: currentCfg.mode,
          };
        });
        persistConfig((prev) => ({
          ...prev,
          pendingDates: Array.from(new Set([...prev.pendingDates, ...uniqueDates])),
          history: mergeHistory(prev.history, pendingItems),
        }));
        return {
          uploadedCount: 0,
          pendingCount: uniqueDates.length,
          expired: false,
          offline: true,
          message: 'Sin conexión. Marcado como pendiente para reintentar al volver internet.',
        };
      }

      // Expired in-memory token guard (real Google mode)
      const accessToken = currentCfg.mode === 'google' ? getInMemoryAccessToken() : 'demo-token';
      if (currentCfg.mode === 'google' && !accessToken) {
        const nowIso = new Date().toISOString();
        const pendingItems: DriveBackupHistoryItem[] = uniqueDates.map((dateKey) => {
          const payload = buildDailyMovementsCsv({ dateKey, transactions, clients, sellers });
          return {
            dateKey,
            fileName: payload.fileName,
            fileId: currentCfg.fileIdByDate[dateKey] ?? null,
            movementsCount: payload.movementsCount,
            totalCreditsCents: payload.totalCreditsCents,
            totalPaymentsCents: payload.totalPaymentsCents,
            netCents: payload.netCents,
            status: 'pending',
            updatedAt: nowIso,
            errorMessage: 'Sesión expirada. Reconecta para subir este respaldo.',
            mode: 'google',
          };
        });
        persistConfig((prev) => ({
          ...prev,
          pendingDates: Array.from(new Set([...prev.pendingDates, ...uniqueDates])),
          history: mergeHistory(prev.history, pendingItems),
        }));
        setTokenTick((t) => t + 1);
        return {
          uploadedCount: 0,
          pendingCount: uniqueDates.length,
          expired: true,
          offline: false,
          message: 'Tu sesión de Google Drive expiró. Usa «Reconectar y respaldar».',
        };
      }

      syncingRef.current = true;
      setIsSyncing(true);
      setAuthNotice(null);

      let rootFolderId = currentCfg.rootFolderId;
      let businessFolderId = currentCfg.businessFolderId;
      const nextFileIdByDate = { ...currentCfg.fileIdByDate };
      const nextSyncedAtByDate = { ...currentCfg.lastSyncedAtByDate };
      const remainingPending = new Set(currentCfg.pendingDates);
      const historyUpdates: DriveBackupHistoryItem[] = [];
      let uploadedCount = 0;
      let expired = false;
      let offline = false;

      try {
        if (currentCfg.mode === 'google' && accessToken) {
          const hierarchy = await ensureDriveFolderHierarchy({
            accessToken,
            businessName: business.name,
            cachedRootFolderId: rootFolderId,
            cachedBusinessFolderId: businessFolderId,
          });
          rootFolderId = hierarchy.rootFolderId;
          businessFolderId = hierarchy.businessFolderId;
        }

        for (const dateKey of uniqueDates) {
          const payload = buildDailyMovementsCsv({
            dateKey,
            transactions,
            clients,
            sellers,
          });
          if (payload.movementsCount === 0) {
            remainingPending.delete(dateKey);
            continue;
          }

          try {
            let fileId: string;
            if (currentCfg.mode === 'demo') {
              const demoRes = upsertDailyCsvDemo({
                businessId: business.id,
                businessName: business.name,
                dateKey,
                fileName: payload.fileName,
                csvContent: payload.csvContent,
                knownFileId: nextFileIdByDate[dateKey] ?? null,
              });
              fileId = demoRes.fileId;
            } else {
              const driveRes = await upsertDailyCsvToDrive({
                accessToken: accessToken!,
                businessFolderId: businessFolderId!,
                fileName: payload.fileName,
                csvContent: payload.csvContent,
                knownFileId: nextFileIdByDate[dateKey] ?? null,
              });
              fileId = driveRes.fileId;
            }

            const syncedIso = new Date().toISOString();
            nextFileIdByDate[dateKey] = fileId;
            nextSyncedAtByDate[dateKey] = syncedIso;
            remainingPending.delete(dateKey);
            uploadedCount += 1;

            historyUpdates.push({
              dateKey,
              fileName: payload.fileName,
              fileId,
              movementsCount: payload.movementsCount,
              totalCreditsCents: payload.totalCreditsCents,
              totalPaymentsCents: payload.totalPaymentsCents,
              netCents: payload.netCents,
              status: 'saved',
              updatedAt: syncedIso,
              errorMessage: null,
              mode: currentCfg.mode,
            });
          } catch (err) {
            const nowIso = new Date().toISOString();
            if (err instanceof DriveAuthExpiredError) {
              clearInMemoryAccessToken();
              expired = true;
              remainingPending.add(dateKey);
              historyUpdates.push({
                dateKey,
                fileName: payload.fileName,
                fileId: nextFileIdByDate[dateKey] ?? null,
                movementsCount: payload.movementsCount,
                totalCreditsCents: payload.totalCreditsCents,
                totalPaymentsCents: payload.totalPaymentsCents,
                netCents: payload.netCents,
                status: 'pending',
                updatedAt: nowIso,
                errorMessage: 'Sesión expirada. Reconecta para completar el respaldo.',
                mode: currentCfg.mode,
              });
              // Mark remaining dates as pending too
              for (const rest of uniqueDates) {
                if (!nextSyncedAtByDate[rest] || rest > dateKey) {
                  remainingPending.add(rest);
                }
              }
              break;
            }

            if (err instanceof DriveNetworkError) {
              offline = true;
              remainingPending.add(dateKey);
              historyUpdates.push({
                dateKey,
                fileName: payload.fileName,
                fileId: nextFileIdByDate[dateKey] ?? null,
                movementsCount: payload.movementsCount,
                totalCreditsCents: payload.totalCreditsCents,
                totalPaymentsCents: payload.totalPaymentsCents,
                netCents: payload.netCents,
                status: 'pending',
                updatedAt: nowIso,
                errorMessage: 'Sin internet. Se reintentará al recuperar conexión.',
                mode: currentCfg.mode,
              });
              break;
            }

            remainingPending.add(dateKey);
            historyUpdates.push({
              dateKey,
              fileName: payload.fileName,
              fileId: nextFileIdByDate[dateKey] ?? null,
              movementsCount: payload.movementsCount,
              totalCreditsCents: payload.totalCreditsCents,
              totalPaymentsCents: payload.totalPaymentsCents,
              netCents: payload.netCents,
              status: 'error',
              updatedAt: nowIso,
              errorMessage: 'No se pudo completar el respaldo. Intenta de nuevo.',
              mode: currentCfg.mode,
            });
          }
        }
      } catch (err) {
        const nowIso = new Date().toISOString();
        if (err instanceof DriveAuthExpiredError) {
          clearInMemoryAccessToken();
          expired = true;
        } else if (err instanceof DriveNetworkError) {
          offline = true;
        }
        for (const dateKey of uniqueDates) {
          const payload = buildDailyMovementsCsv({ dateKey, transactions, clients, sellers });
          remainingPending.add(dateKey);
          historyUpdates.push({
            dateKey,
            fileName: payload.fileName,
            fileId: nextFileIdByDate[dateKey] ?? null,
            movementsCount: payload.movementsCount,
            totalCreditsCents: payload.totalCreditsCents,
            totalPaymentsCents: payload.totalPaymentsCents,
            netCents: payload.netCents,
            status: expired || offline ? 'pending' : 'error',
            updatedAt: nowIso,
            errorMessage: expired
              ? 'Sesión expirada. Reconecta para subir este respaldo.'
              : offline
                ? 'Sin conexión a internet. Se reintentará automáticamente.'
                : 'Error al acceder a Google Drive.',
            mode: currentCfg.mode,
          });
        }
      } finally {
        const lastSuccessIso =
          uploadedCount > 0 ? new Date().toISOString() : currentCfg.lastBackupAt;

        persistConfig((prev) => ({
          ...prev,
          rootFolderId,
          businessFolderId,
          fileIdByDate: nextFileIdByDate,
          lastSyncedAtByDate: nextSyncedAtByDate,
          lastBackupAt: lastSuccessIso,
          pendingDates: Array.from(remainingPending).sort((a, b) => a.localeCompare(b)),
          history: mergeHistory(prev.history, historyUpdates),
        }));

        syncingRef.current = false;
        setIsSyncing(false);
        setTokenTick((t) => t + 1);
      }

      if (uploadedCount > 0) {
        const msg =
          uploadedCount === 1
            ? `Respaldo guardado: ${buildDailyBackupFileName(uniqueDates[0])}`
            : `Se respaldaron ${uploadedCount} días en Google Drive`;
        if (!options.isAuto && onNotify) {
          onNotify(
            msg,
            currentCfg.mode === 'demo'
              ? `Modo simulación (Demo) · ${folderPathLabel}`
              : folderPathLabel
          );
        }
        return {
          uploadedCount,
          pendingCount: remainingPending.size,
          expired,
          offline,
          message: msg,
        };
      }

      return {
        uploadedCount: 0,
        pendingCount: remainingPending.size,
        expired,
        offline,
        message: expired
          ? 'Tu sesión de Google Drive expiró. Reconecta para respaldar.'
          : offline
            ? 'Sin conexión a internet. Se reintentará al volver la red.'
            : 'No se pudo completar el respaldo en Drive.',
      };
    },
    [business, clients, folderPathLabel, isPro, onNotify, persistConfig, sellers, transactions]
  );

  const connect = useCallback(
    async (userFallbackEmail?: string): Promise<boolean> => {
      if (!isPro || !business) return false;
      setIsConnecting(true);
      setAuthNotice(null);

      try {
        if (configRef.current.mode === 'demo') {
          const demoEmail = userFallbackEmail || 'demo.bodega@gmail.com';
          persistConfig((prev) => ({
            ...prev,
            connectedEmail: demoEmail,
            connectedName: business.name,
            wasConnected: true,
          }));
          setTokenTick((t) => t + 1);
          onNotify?.('Google Drive vinculado (Modo simulación)', folderPathLabel);
          return true;
        }

        const result = await signInGoogleDrive(configRef.current.customClientId);
        persistConfig((prev) => ({
          ...prev,
          connectedEmail: result.email,
          connectedName: result.displayName,
          wasConnected: true,
        }));
        setTokenTick((t) => t + 1);
        onNotify?.('Google Drive vinculado', result.email);
        return true;
      } catch (err) {
        setAuthNotice(
          err instanceof Error ? err.message : 'No se pudo vincular Google Drive.'
        );
        return false;
      } finally {
        setIsConnecting(false);
      }
    },
    [business, folderPathLabel, isPro, onNotify, persistConfig]
  );

  const disconnect = useCallback(async () => {
    await disconnectGoogleDrive();
    persistConfig((prev) => ({
      ...prev,
      connectedEmail: null,
      connectedName: null,
      wasConnected: false,
      autoBackupEnabled: false,
      pendingDates: [],
    }));
    setAuthNotice(null);
    setTokenTick((t) => t + 1);
  }, [persistConfig]);

  const reconnectAndBackup = useCallback(
    async (explicitDates?: string[], userFallbackEmail?: string): Promise<boolean> => {
      const ok = await connect(userFallbackEmail);
      if (!ok) return false;
      const preview = buildBackupPreview(explicitDates);
      if (preview.length > 0) {
        await executeBackupForDates(
          preview.map((p) => p.dateKey),
          { isAuto: false }
        );
      }
      return true;
    },
    [buildBackupPreview, connect, executeBackupForDates]
  );

  const setAutoBackupEnabled = useCallback(
    (enabled: boolean) => {
      if (!isPro) return;
      persistConfig((prev) => ({ ...prev, autoBackupEnabled: enabled }));
    },
    [isPro, persistConfig]
  );

  const setCloseTime = useCallback(
    (closeTime: string) => {
      if (!isPro) return;
      persistConfig((prev) => ({ ...prev, closeTime }));
    },
    [isPro, persistConfig]
  );

  const setCustomClientId = useCallback(
    (customClientId: string) => {
      persistConfig((prev) => ({ ...prev, customClientId: customClientId.trim() }));
    },
    [persistConfig]
  );

  const setMode = useCallback(
    async (mode: DriveBackupMode) => {
      await disconnectGoogleDrive();
      persistConfig((prev) => ({
        ...prev,
        mode,
        connectedEmail: null,
        connectedName: null,
        wasConnected: false,
        rootFolderId: null,
        businessFolderId: null,
        fileIdByDate: {},
      }));
      setAuthNotice(null);
      setTokenTick((t) => t + 1);
    },
    [persistConfig]
  );

  // Automatic Trigger 1 & 2: Missed previous days on open + daily close time check every 2 min
  useEffect(() => {
    if (!isPro || !business || !config.wasConnected || !config.autoBackupEnabled) {
      return;
    }

    const checkAndRunAutoBackup = () => {
      if (syncingRef.current) return;
      const includeToday = isCloseTimeReached(configRef.current.closeTime);
      const dueDates = findDatesNeedingBackup(transactions, configRef.current, {
        includeToday,
      });
      if (dueDates.length > 0) {
        void executeBackupForDates(dueDates, { isAuto: true, silentIfEmpty: true });
      }
    };

    // Check shortly after boot / data change
    const initialTimer = window.setTimeout(checkAndRunAutoBackup, 1500);
    // Periodic check while app stays open
    const intervalId = window.setInterval(checkAndRunAutoBackup, AUTO_CHECK_INTERVAL_MS);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(intervalId);
    };
  }, [
    business,
    config.autoBackupEnabled,
    config.closeTime,
    config.wasConnected,
    executeBackupForDates,
    isPro,
    transactions,
  ]);

  // Automatic Trigger 3: Retry pending backups when browser regains internet connectivity
  useEffect(() => {
    if (!isPro || !business || !config.wasConnected) return;

    const handleOnline = () => {
      const due = findDatesNeedingBackup(transactions, configRef.current, {
        includeToday:
          configRef.current.autoBackupEnabled &&
          isCloseTimeReached(configRef.current.closeTime),
      });
      if (due.length > 0) {
        void executeBackupForDates(due, { isAuto: true, silentIfEmpty: true });
      }
    };

    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [business, config.wasConnected, executeBackupForDates, isPro, transactions]);

  return {
    isPro,
    config,
    connectionStatus,
    pendingDates,
    folderPathLabel,
    isConnecting,
    isSyncing,
    authNotice,
    hasProvisionedOAuth: hasProvisionedGoogleOAuth() || Boolean(getEnvGoogleClientId()),
    connect,
    disconnect,
    reconnectAndBackup,
    setAutoBackupEnabled,
    setCloseTime,
    setCustomClientId,
    setMode,
    buildBackupPreview,
    executeBackupForDates,
    clearAuthNotice: () => setAuthNotice(null),
  };
}
