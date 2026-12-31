import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Cloud,
  CloudOff,
  CloudUpload,
  FolderOpen,
  History,
  Loader2,
  Lock,
  RefreshCw,
  Settings2,
  Unlink,
} from 'lucide-react';
import { formatDateKeyLabel } from '../services/googleDriveBackupService';
import type {
  DriveBackupBusinessConfig,
  DriveBackupMode,
  DriveConnectionStatus,
} from '../types/domain';
import { formatSoles } from '../utils/currency';
import { formatRelativeDate } from '../utils/format';

interface DriveBackupCardProps {
  isPro: boolean;
  config: DriveBackupBusinessConfig;
  connectionStatus: DriveConnectionStatus;
  pendingDatesCount: number;
  folderPathLabel: string;
  isConnecting: boolean;
  isSyncing: boolean;
  authNotice: string | null;
  hasProvisionedOAuth: boolean;
  userEmail: string;
  onRequestUpgrade: () => void;
  onConnect: () => void;
  onDisconnect: () => void;
  onReconnectAndBackup: () => void;
  onRequestManualBackup: () => void;
  onToggleAutoBackup: (enabled: boolean) => void;
  onChangeCloseTime: (time: string) => void;
  onSaveCustomClientId: (clientId: string) => void;
  onChangeMode: (mode: DriveBackupMode) => void;
}

const GoogleLogoIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
    <path
      fill="#EA4335"
      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
    />
    <path
      fill="#4285F4"
      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
    />
    <path
      fill="#FBBC05"
      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
    />
    <path
      fill="#34A853"
      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
    />
  </svg>
);

export const DriveBackupCard: React.FC<DriveBackupCardProps> = ({
  isPro,
  config,
  connectionStatus,
  pendingDatesCount,
  folderPathLabel,
  isConnecting,
  isSyncing,
  authNotice,
  hasProvisionedOAuth,
  onRequestUpgrade,
  onConnect,
  onDisconnect,
  onReconnectAndBackup,
  onRequestManualBackup,
  onToggleAutoBackup,
  onChangeCloseTime,
  onSaveCustomClientId,
  onChangeMode,
}) => {
  const [historyOpen, setHistoryOpen] = useState(false);
  const [cloudConfigOpen, setCloudConfigOpen] = useState(false);
  const [clientIdDraft, setClientIdDraft] = useState(config.customClientId);
  const [clientIdSaved, setClientIdSaved] = useState(false);
  const [confirmAutoToggle, setConfirmAutoToggle] = useState(false);

  // Locked state for Free plan users
  if (!isPro) {
    return (
      <section
        id="drive-backup-card"
        className="rounded-3xl bg-white border border-[#E5E7EB] p-6 sm:p-8 space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2 className="font-display text-lg font-semibold text-[#111827] flex items-center gap-2">
                <Lock className="w-4 h-4 text-[#6B7280] shrink-0" />
                <span>Respaldo diario en Google Drive</span>
              </h2>
              <span className="inline-flex items-center rounded-md bg-[#EBF5F1] px-2 py-0.5 text-xs font-semibold text-[#0D6E52]">
                Pro
              </span>
            </div>
            <p className="text-sm text-[#6B7280] leading-relaxed">
              Guarda automáticamente tus movimientos cada día en tu propio Google Drive, organizados por fecha en formato CSV listo para Excel y Google Sheets.
            </p>
          </div>
        </div>

        <div className="rounded-2xl bg-[#F8F9FA] border border-[#ECEEF1] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-white border border-[#E5E7EB] flex items-center justify-center shrink-0">
              <Cloud className="w-5 h-5 text-[#6B7280]" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-medium text-[#111827]">Función exclusiva del Plan Pro</p>
              <p className="text-xs text-[#6B7280]">
                Vinculación bloqueada en el Plan Gratuito.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onRequestUpgrade}
            className="w-full sm:w-auto rounded-xl bg-[#0D6E52] text-white px-5 py-2.5 text-sm font-semibold hover:bg-[#0A5942] min-h-[44px] whitespace-nowrap cursor-pointer"
          >
            Cambiar al Plan Pro
          </button>
        </div>
      </section>
    );
  }

  const isConnected = connectionStatus === 'connected';
  const isExpired = connectionStatus === 'expired';
  const isDisconnected = connectionStatus === 'disconnected';

  const handleAutoSwitchClick = () => {
    if (config.autoBackupEnabled) {
      onToggleAutoBackup(false);
      setConfirmAutoToggle(false);
      return;
    }
    setConfirmAutoToggle(true);
  };

  const handleSaveClientId = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveCustomClientId(clientIdDraft);
    setClientIdSaved(true);
    window.setTimeout(() => setClientIdSaved(false), 2500);
  };

  return (
    <section
      id="drive-backup-card"
      className="rounded-3xl bg-white border border-[#E5E7EB] p-6 sm:p-8 space-y-6"
    >
      {/* Card Header & Connection Status */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h2 className="font-display text-lg font-semibold text-[#111827]">
              Respaldo diario en Google Drive
            </h2>
            {config.mode === 'demo' && (
              <span className="text-xs font-medium text-[#B45309] bg-[#FEF3C7] px-2 py-0.5 rounded-md">
                Modo simulación (Demo)
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 text-sm flex-wrap">
            {isConnected && (
              <>
                <CheckCircle2 className="w-4 h-4 text-[#0D6E52] shrink-0" />
                <span className="font-medium text-[#0D6E52]">Conectado</span>
                {config.connectedEmail && (
                  <>
                    <span className="text-[#9CA3AF]" aria-hidden="true">·</span>
                    <span className="text-[#4B5563] truncate">{config.connectedEmail}</span>
                  </>
                )}
              </>
            )}
            {isExpired && (
              <>
                <AlertCircle className="w-4 h-4 text-[#B45309] shrink-0" />
                <span className="font-medium text-[#B45309]">
                  Sesión expirada (requiere reconectar)
                </span>
                {config.connectedEmail && (
                  <>
                    <span className="text-[#9CA3AF]" aria-hidden="true">·</span>
                    <span className="text-[#6B7280] truncate">{config.connectedEmail}</span>
                  </>
                )}
              </>
            )}
            {isDisconnected && (
              <>
                <CloudOff className="w-4 h-4 text-[#6B7280] shrink-0" />
                <span className="text-[#6B7280]">Desconectado</span>
              </>
            )}
          </div>
        </div>

        {/* Connect / Disconnect primary button */}
        <div className="flex items-center gap-2 shrink-0">
          {isDisconnected ? (
            <button
              type="button"
              disabled={isConnecting}
              onClick={onConnect}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 rounded-xl border border-[#D1D5DB] bg-white px-4 py-2.5 text-sm font-semibold text-[#111827] hover:bg-[#F8F9FA] shadow-2xs min-h-[46px] whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              {isConnecting ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#0D6E52]" />
              ) : (
                <GoogleLogoIcon className="w-4 h-4 shrink-0" />
              )}
              <span>{isConnecting ? 'Conectando...' : 'Vincular Google Drive'}</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={isSyncing || isConnecting}
              onClick={onDisconnect}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl border border-[#E5E7EB] bg-white px-4 py-2.5 text-sm font-medium text-[#4B5563] hover:text-[#B91C1C] hover:border-[#FECACA] hover:bg-[#FEF2F2] min-h-[44px] whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              <Unlink className="w-4 h-4 shrink-0" />
              <span>Desvincular</span>
            </button>
          )}
        </div>
      </div>

      {/* Auth error or expired notice */}
      {authNotice && (
        <div className="rounded-2xl bg-[#FEF2F2] border border-[#FECACA] px-4 py-3 text-xs sm:text-sm text-[#B91C1C]">
          {authNotice}
        </div>
      )}

      {isExpired && (
        <div className="rounded-2xl bg-[#FFFBEB] border border-[#FDE68A] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <p className="text-sm font-semibold text-[#92400E]">
              Tu permiso temporal de Google Drive venció
            </p>
            <p className="text-xs text-[#92400E]/90 leading-relaxed">
              Tus movimientos locales están a salvo. Reconecta con un clic para subir los respaldos pendientes sin duplicar archivos.
            </p>
          </div>
          <button
            type="button"
            disabled={isConnecting || isSyncing}
            onClick={onReconnectAndBackup}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-[#B45309] text-white px-4 py-2.5 text-sm font-semibold hover:bg-[#92400E] min-h-[44px] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            {isConnecting || isSyncing ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <RefreshCw className="w-4 h-4" />
            )}
            <span>Reconectar y respaldar</span>
          </button>
        </div>
      )}

      {/* Main settings & manual backup controls (visible when connected or expired) */}
      {!isDisconnected ? (
        <div className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Auto daily backup toggle */}
            <div className="rounded-2xl bg-[#F8F9FA] border border-[#ECEEF1] p-4 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#111827]">
                    Respaldo diario automático
                  </p>
                  <p className="text-xs text-[#6B7280] mt-0.5">
                    Sube días anteriores pendientes y el cierre del día.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={config.autoBackupEnabled}
                  aria-label="Activar respaldo diario automático"
                  onClick={handleAutoSwitchClick}
                  className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                    config.autoBackupEnabled ? 'bg-[#0D6E52]' : 'bg-[#D1D5DB]'
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${
                      config.autoBackupEnabled ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              {confirmAutoToggle && !config.autoBackupEnabled && (
                <div className="rounded-xl bg-white border border-[#E5E7EB] p-3 space-y-2.5">
                  <p className="text-xs text-[#4B5563] leading-relaxed">
                    Al activarlo, autorizas a crear y actualizar los archivos diarios{' '}
                    <strong className="text-[#111827]">movimientos-AAAA-MM-DD.csv</strong> en{' '}
                    <strong className="text-[#111827]">{folderPathLabel}</strong>.
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onToggleAutoBackup(true);
                        setConfirmAutoToggle(false);
                      }}
                      className="rounded-lg bg-[#0D6E52] text-white px-3 py-1.5 text-xs font-semibold min-h-[36px] cursor-pointer"
                    >
                      Confirmar activación
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmAutoToggle(false)}
                      className="rounded-lg bg-[#F1F3F5] text-[#4B5563] px-3 py-1.5 text-xs font-medium min-h-[36px] cursor-pointer"
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              )}

              <p className="text-xs text-[#6B7280] flex items-center gap-1.5 truncate">
                <FolderOpen className="w-3.5 h-3.5 shrink-0 text-[#0D6E52]" />
                <span className="truncate">{folderPathLabel}</span>
              </p>
            </div>

            {/* Suggested daily close time */}
            <div className="rounded-2xl bg-[#F8F9FA] border border-[#ECEEF1] p-4 flex flex-col justify-between gap-3">
              <div>
                <label
                  htmlFor="drive-close-time"
                  className="text-sm font-semibold text-[#111827] flex items-center gap-1.5"
                >
                  <Clock className="w-4 h-4 text-[#6B7280]" />
                  <span>Hora sugerida de cierre diario</span>
                </label>
                <p className="text-xs text-[#6B7280] mt-0.5">
                  Si la app está abierta a esa hora, respalda el día automáticamente.
                </p>
              </div>
              <input
                id="drive-close-time"
                type="time"
                value={config.closeTime}
                onChange={(e) => onChangeCloseTime(e.target.value || '22:00')}
                className="w-full sm:w-44 rounded-xl border border-[#E5E7EB] bg-white px-3.5 py-2 text-base sm:text-sm font-medium text-[#111827] tabular-nums min-h-[44px] focus:outline-none focus:border-[#0D6E52]"
              />
            </div>
          </div>

          {/* Last backup info & "Respaldar ahora" CTA */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
            <div className="text-xs sm:text-sm text-[#4B5563] space-y-0.5">
              <p>
                Último respaldo exitoso:{' '}
                <strong className="font-semibold text-[#111827]">
                  {config.lastBackupAt ? formatRelativeDate(config.lastBackupAt) : 'Aún sin respaldos'}
                </strong>
              </p>
              {pendingDatesCount > 0 && (
                <p className="text-xs text-[#B45309] font-medium">
                  {pendingDatesCount}{' '}
                  {pendingDatesCount === 1
                    ? 'día con movimientos pendiente de subir'
                    : 'días con movimientos pendientes de subir'}
                </p>
              )}
            </div>

            <button
              type="button"
              disabled={isSyncing || isConnecting}
              onClick={onRequestManualBackup}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-[#0D6E52] text-white px-5 py-2.5 text-sm font-semibold hover:bg-[#0A5942] active:scale-[0.99] transition min-h-[46px] whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              {isSyncing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  <span>Respaldando...</span>
                </>
              ) : (
                <>
                  <CloudUpload className="w-4 h-4 shrink-0" />
                  <span>Respaldar ahora</span>
                </>
              )}
            </button>
          </div>
        </div>
      ) : (
        <p className="text-sm text-[#6B7280] leading-relaxed">
          Al vincular tu cuenta, se creará automáticamente la carpeta{' '}
          <strong className="font-medium text-[#111827]">{folderPathLabel}</strong> con un archivo CSV por cada día con movimientos, sin duplicar fechas.
        </p>
      )}

      {/* Collapsible History (Last 7 backups) */}
      <div className="border-t border-[#ECEEF1] pt-3">
        <button
          type="button"
          onClick={() => setHistoryOpen((prev) => !prev)}
          aria-expanded={historyOpen}
          className="w-full flex items-center justify-between gap-3 py-2 text-left min-h-[44px] cursor-pointer"
        >
          <span className="inline-flex items-center gap-2 text-sm font-semibold text-[#111827]">
            <History className="w-4 h-4 text-[#6B7280]" />
            <span>Historial de respaldos (últimos 7)</span>
            {config.history.length > 0 && (
              <span className="text-xs font-normal text-[#6B7280] tabular-nums">
                · {config.history.length}
              </span>
            )}
          </span>
          {historyOpen ? (
            <ChevronUp className="w-4 h-4 text-[#6B7280]" />
          ) : (
            <ChevronDown className="w-4 h-4 text-[#6B7280]" />
          )}
        </button>

        {historyOpen && (
          <div className="pt-2">
            {config.history.length === 0 ? (
              <p className="text-xs sm:text-sm text-[#6B7280] py-3">
                Todavía no hay respaldos registrados en el historial.
              </p>
            ) : (
              <ul className="divide-y divide-[#ECEEF1] rounded-2xl border border-[#ECEEF1] overflow-hidden">
                {config.history.map((item) => {
                  const statusLabel =
                    item.status === 'saved'
                      ? 'Guardado'
                      : item.status === 'pending'
                        ? 'Pendiente'
                        : 'Error';
                  const statusColor =
                    item.status === 'saved'
                      ? 'text-[#0D6E52]'
                      : item.status === 'pending'
                        ? 'text-[#B45309]'
                        : 'text-[#B91C1C]';

                  return (
                    <li
                      key={item.dateKey}
                      className="px-4 py-3 bg-[#F8F9FA]/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-semibold text-[#111827]">
                            {formatDateKeyLabel(item.dateKey)}
                          </span>
                          <span className="text-xs text-[#6B7280] tabular-nums">
                            {item.movementsCount}{' '}
                            {item.movementsCount === 1 ? 'mov.' : 'movs.'}
                          </span>
                          {item.mode === 'demo' && (
                            <span className="text-[11px] text-[#6B7280]">· Demo</span>
                          )}
                        </div>
                        <p className="text-xs text-[#6B7280] mt-0.5 tabular-nums">
                          Fiado{' '}
                          <span className="text-[#B45309] font-medium">
                            {formatSoles(item.totalCreditsCents)}
                          </span>
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          Cobrado{' '}
                          <span className="text-[#0D6E52] font-medium">
                            {formatSoles(item.totalPaymentsCents)}
                          </span>
                        </p>
                        {item.errorMessage && (
                          <p className="text-xs text-[#92400E] mt-0.5">{item.errorMessage}</p>
                        )}
                      </div>

                      <div className="flex items-center justify-between sm:flex-col sm:items-end gap-1 shrink-0">
                        <span className={`text-xs font-semibold ${statusColor}`}>
                          {statusLabel}
                        </span>
                        <span className="text-[11px] text-[#9CA3AF]">
                          {formatRelativeDate(item.updatedAt)}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </div>

      {/* Collapsible Google Cloud / Demo Mode Configuration */}
      <div className="border-t border-[#ECEEF1] pt-2">
        <button
          type="button"
          onClick={() => setCloudConfigOpen((prev) => !prev)}
          aria-expanded={cloudConfigOpen}
          className="w-full flex items-center justify-between gap-3 py-2 text-left min-h-[44px] cursor-pointer"
        >
          <span className="inline-flex items-center gap-2 text-xs sm:text-sm font-medium text-[#4B5563]">
            <Settings2 className="w-4 h-4 text-[#6B7280]" />
            <span>Configuración de Google Cloud</span>
          </span>
          {cloudConfigOpen ? (
            <ChevronUp className="w-4 h-4 text-[#6B7280]" />
          ) : (
            <ChevronDown className="w-4 h-4 text-[#6B7280]" />
          )}
        </button>

        {cloudConfigOpen && (
          <div className="pt-3 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl bg-[#F8F9FA] border border-[#ECEEF1] p-4">
              <div>
                <p className="text-xs sm:text-sm font-semibold text-[#111827]">
                  Modo de destino
                </p>
                <p className="text-xs text-[#6B7280] mt-0.5">
                  {config.mode === 'demo'
                    ? 'Simulación local activa para probar el flujo sin conectar una cuenta real.'
                    : hasProvisionedOAuth || config.customClientId
                      ? 'Conectado a Google Drive API v3 (permiso mínimo drive.file).'
                      : 'Sin credenciales configuradas; usa Modo simulación o ingresa un Client ID.'}
                </p>
              </div>
              <div className="inline-flex items-center p-1 rounded-xl bg-[#ECEEF1] shrink-0 self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() => onChangeMode('google')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium min-h-[36px] cursor-pointer transition-colors ${
                    config.mode === 'google'
                      ? 'bg-white text-[#111827] shadow-2xs'
                      : 'text-[#4B5563] hover:text-[#111827]'
                  }`}
                >
                  Google Drive
                </button>
                <button
                  type="button"
                  onClick={() => onChangeMode('demo')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium min-h-[36px] cursor-pointer transition-colors ${
                    config.mode === 'demo'
                      ? 'bg-white text-[#111827] shadow-2xs'
                      : 'text-[#4B5563] hover:text-[#111827]'
                  }`}
                >
                  Simulación (Demo)
                </button>
              </div>
            </div>

            <form onSubmit={handleSaveClientId} className="space-y-2">
              <label
                htmlFor="google-client-id-input"
                className="block text-xs font-medium text-[#4B5563]"
              >
                Client ID personalizado de Google Cloud (opcional — reemplaza VITE_GOOGLE_CLIENT_ID)
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  id="google-client-id-input"
                  type="text"
                  value={clientIdDraft}
                  onChange={(e) => setClientIdDraft(e.target.value)}
                  placeholder="123456789-xxxx.apps.googleusercontent.com"
                  className="flex-1 min-w-0 rounded-xl border border-[#E5E7EB] bg-white px-3.5 py-2.5 text-base sm:text-sm text-[#111827] placeholder:text-[#9CA3AF] min-h-[44px] focus:outline-none focus:border-[#0D6E52]"
                />
                <button
                  type="submit"
                  className="rounded-xl bg-[#111827] text-white px-4 py-2.5 text-sm font-medium min-h-[44px] whitespace-nowrap cursor-pointer hover:bg-[#1F2937]"
                >
                  Guardar ID
                </button>
              </div>
              {clientIdSaved && (
                <p className="text-xs font-medium text-[#0D6E52]">
                  Client ID guardado localmente.
                </p>
              )}
            </form>
          </div>
        )}
      </div>
    </section>
  );
};
