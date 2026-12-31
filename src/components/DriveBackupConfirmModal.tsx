import React from 'react';
import { CloudUpload, FolderOpen, Loader2, X } from 'lucide-react';
import type { BackupPlanItemPreview } from '../hooks/useDriveBackup';
import { formatDateKeyLabel } from '../services/googleDriveBackupService';
import type { DriveBackupMode, DriveConnectionStatus } from '../types/domain';
import { formatSoles } from '../utils/currency';

interface DriveBackupConfirmModalProps {
  open: boolean;
  items: BackupPlanItemPreview[];
  folderPathLabel: string;
  mode: DriveBackupMode;
  connectionStatus: DriveConnectionStatus;
  isBusy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export const DriveBackupConfirmModal: React.FC<DriveBackupConfirmModalProps> = ({
  open,
  items,
  folderPathLabel,
  mode,
  connectionStatus,
  isBusy,
  onCancel,
  onConfirm,
}) => {
  if (!open) return null;

  const hasUpdates = items.some((i) => i.willUpdateExisting);
  const needsReconnect = mode === 'google' && connectionStatus === 'expired';
  const totalMovements = items.reduce((acc, i) => acc + i.movementsCount, 0);

  return (
    <div
      className="fixed inset-0 z-[65] flex items-end sm:items-center justify-center bg-black/45 p-0 sm:p-4"
      onClick={() => !isBusy && onCancel()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Confirmar respaldo en Google Drive"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl bg-white border border-[#E5E7EB] max-h-[90dvh] flex flex-col overflow-hidden"
      >
        <div className="px-5 sm:px-6 py-4 border-b border-[#ECEEF1] flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-semibold text-[#111827]">
              {needsReconnect ? 'Reconectar y respaldar en Drive' : 'Confirmar respaldo en Google Drive'}
            </h2>
            <p className="text-xs text-[#6B7280] mt-0.5 flex items-center gap-1.5 truncate">
              <FolderOpen className="w-3.5 h-3.5 shrink-0 text-[#0D6E52]" />
              <span className="truncate">{folderPathLabel}</span>
            </p>
          </div>
          <button
            type="button"
            disabled={isBusy}
            onClick={onCancel}
            aria-label="Cerrar"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#6B7280] hover:bg-[#F1F3F5] cursor-pointer disabled:opacity-40"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5 sm:px-6 py-4 overflow-y-auto space-y-4">
          {items.length === 0 ? (
            <p className="text-sm text-[#4B5563]">
              No hay movimientos registrados para respaldar en este momento.
            </p>
          ) : (
            <>
              <p className="text-sm text-[#4B5563] leading-relaxed">
                {hasUpdates
                  ? `Se subirán ${items.length} ${items.length === 1 ? 'archivo CSV' : 'archivos CSV'} (${totalMovements} movimientos). Los archivos de fechas ya respaldadas se actualizarán en su mismo lugar sin crear duplicados.`
                  : `Se crearán ${items.length} ${items.length === 1 ? 'archivo CSV nuevo' : 'archivos CSV nuevos'} (${totalMovements} movimientos) en tu carpeta de respaldos.`}
              </p>

              {mode === 'demo' && (
                <p className="text-xs text-[#0D6E52] bg-[#EBF5F1] rounded-xl px-3.5 py-2.5">
                  Modo simulación (Demo): los archivos CSV se guardarán localmente para probar el flujo sin subir datos reales a Google Drive.
                </p>
              )}

              <ul className="divide-y divide-[#ECEEF1] rounded-2xl border border-[#E5E7EB] overflow-hidden">
                {items.map((item) => (
                  <li
                    key={item.dateKey}
                    className="px-4 py-3 bg-[#F8F9FA]/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#111827] truncate">
                        {item.fileName}
                      </p>
                      <p className="text-xs text-[#6B7280] mt-0.5 tabular-nums">
                        {formatDateKeyLabel(item.dateKey)}
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        {item.movementsCount} {item.movementsCount === 1 ? 'movimiento' : 'movimientos'}
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        {item.willUpdateExisting ? 'Actualizará archivo existente' : 'Archivo nuevo'}
                      </p>
                    </div>
                    <div className="text-xs tabular-nums text-left sm:text-right shrink-0">
                      <span className="text-[#B45309] font-medium">
                        Fiado {formatSoles(item.totalCreditsCents)}
                      </span>
                      <span className="mx-1.5 text-[#9CA3AF]" aria-hidden="true">·</span>
                      <span className="text-[#0D6E52] font-medium">
                        Cobrado {formatSoles(item.totalPaymentsCents)}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>

        <div className="px-5 sm:px-6 py-4 border-t border-[#ECEEF1] bg-white pb-safe flex items-center gap-3 shrink-0">
          <button
            type="button"
            disabled={isBusy}
            onClick={onCancel}
            className="flex-1 rounded-xl border border-[#E5E7EB] bg-white text-[#111827] text-sm font-medium min-h-[46px] px-4 hover:bg-[#F1F3F5] cursor-pointer disabled:opacity-50"
          >
            Cancelar
          </button>
          {items.length > 0 && (
            <button
              type="button"
              disabled={isBusy}
              onClick={onConfirm}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-[#0D6E52] text-white text-sm font-semibold min-h-[46px] px-4 hover:bg-[#0A5942] cursor-pointer disabled:opacity-60"
            >
              {isBusy ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  <span>Respaldando...</span>
                </>
              ) : (
                <>
                  <CloudUpload className="w-4 h-4 shrink-0" />
                  <span>{needsReconnect ? 'Reconectar y respaldar' : 'Confirmar respaldo'}</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
