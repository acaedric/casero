import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Cloud,
  CloudUpload,
  Download,
  Loader2,
  Plus,
  RotateCcw,
  Search,
} from 'lucide-react';
import { PLAN_CONFIGS } from '../config/plans';
import type {
  Business,
  Client,
  DriveBackupMode,
  DriveConnectionStatus,
  LimitReason,
  Seller,
  Transaction,
} from '../types/domain';
import { formatSoles } from '../utils/currency';
import { exportTransactionsToCsv } from '../utils/csv';
import {
  formatItemsSummary,
  formatRelativeDate,
  formatTransactionSource,
  normalizeSearch,
} from '../utils/format';

interface MovementsViewProps {
  business: Business;
  transactions: Transaction[];
  clients: Client[];
  sellers: Seller[];
  onOpenClient: (clientId: string) => void;
  onReverseTransaction: (transactionId: string) => void;
  onRequireUpgrade: (reason: LimitReason) => void;
  onOpenBulkBalances: () => void;
  driveStatus?: {
    connectionStatus: DriveConnectionStatus;
    pendingCount: number;
    isSyncing: boolean;
    mode: DriveBackupMode;
  };
  onDriveAction?: (action: 'backup' | 'reconnect' | 'configure') => void;
}

export const MovementsView: React.FC<MovementsViewProps> = ({
  business,
  transactions,
  clients,
  sellers,
  onOpenClient,
  onReverseTransaction,
  onRequireUpgrade,
  onOpenBulkBalances,
  driveStatus,
  onDriveAction,
}) => {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'credit' | 'payment'>('all');
  const [sellerFilter, setSellerFilter] = useState<string>('all');
  const [confirmReverseId, setConfirmReverseId] = useState<string | null>(null);
  const [driveQuickMenuOpen, setDriveQuickMenuOpen] = useState(false);

  const clientMap = useMemo(() => new Map(clients.map((c) => [c.id, c])), [clients]);
  const sellerMap = useMemo(() => new Map(sellers.map((s) => [s.id, s])), [sellers]);
  const plan = PLAN_CONFIGS[business.plan];

  const filtered = useMemo(() => {
    const q = normalizeSearch(search);
    return transactions.filter((tx) => {
      if (typeFilter !== 'all' && tx.type !== typeFilter) return false;
      if (sellerFilter !== 'all' && tx.sellerId !== sellerFilter) return false;
      if (!q) return true;
      const clientName = clientMap.get(tx.clientId)?.name ?? '';
      const itemsText = formatItemsSummary(tx.items);
      const haystack = normalizeSearch(
        `${clientName} ${itemsText} ${tx.note} ${tx.rawTranscript ?? ''} ${formatTransactionSource(tx.source)}`
      );
      return haystack.includes(q);
    });
  }, [clientMap, search, sellerFilter, transactions, typeFilter]);

  const totals = useMemo(() => {
    let credits = 0;
    let payments = 0;
    for (const tx of filtered) {
      if (tx.reversedAt) continue;
      if (tx.type === 'credit') credits += tx.amountCents;
      else payments += tx.amountCents;
    }
    return { credits, payments, net: credits - payments };
  }, [filtered]);

  const handleExportCsv = () => {
    if (!plan.canExportCsv) {
      onRequireUpgrade('csv_export');
      return;
    }
    exportTransactionsToCsv(business.name, filtered, clients, sellers);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#111827]">
              Movimientos
            </h1>

            {plan.canDriveBackup && driveStatus && onDriveAction && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    if (driveStatus.isSyncing) return;
                    if (driveStatus.connectionStatus === 'disconnected') {
                      onDriveAction('configure');
                      return;
                    }
                    setDriveQuickMenuOpen((prev) => !prev);
                  }}
                  aria-expanded={driveQuickMenuOpen}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium min-h-[32px] whitespace-nowrap transition-colors cursor-pointer ${
                    driveStatus.isSyncing
                      ? 'border-[#E5E7EB] bg-white text-[#4B5563]'
                      : driveStatus.connectionStatus === 'expired'
                        ? 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E] hover:bg-[#FEF3C7]'
                        : driveStatus.connectionStatus === 'connected' && driveStatus.pendingCount > 0
                          ? 'border-[#FDE68A] bg-[#FFFBEB] text-[#B45309] hover:bg-[#FEF3C7]'
                          : driveStatus.connectionStatus === 'connected'
                            ? 'border-[#D1FAE5] bg-[#EBF5F1] text-[#0D6E52] hover:bg-[#D9EFE6]'
                            : 'border-[#E5E7EB] bg-white text-[#6B7280] hover:text-[#111827] hover:bg-[#F1F3F5]'
                  }`}
                >
                  {driveStatus.isSyncing ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                      <span>Respaldando...</span>
                    </>
                  ) : driveStatus.connectionStatus === 'expired' ? (
                    <>
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>Reconectar Drive</span>
                    </>
                  ) : driveStatus.connectionStatus === 'connected' && driveStatus.pendingCount > 0 ? (
                    <>
                      <CloudUpload className="w-3.5 h-3.5 shrink-0" />
                      <span>Respaldo pendiente</span>
                    </>
                  ) : driveStatus.connectionStatus === 'connected' ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>Drive al día{driveStatus.mode === 'demo' ? ' · Demo' : ''}</span>
                    </>
                  ) : (
                    <>
                      <Cloud className="w-3.5 h-3.5 shrink-0" />
                      <span>Activar Drive</span>
                    </>
                  )}
                </button>

                {driveQuickMenuOpen && driveStatus.connectionStatus !== 'disconnected' && (
                  <div className="absolute left-0 top-full mt-1.5 z-30 w-56 rounded-2xl bg-white border border-[#E5E7EB] shadow-lg p-1.5 space-y-1">
                    <button
                      type="button"
                      onClick={() => {
                        setDriveQuickMenuOpen(false);
                        onDriveAction(
                          driveStatus.connectionStatus === 'expired' ? 'reconnect' : 'backup'
                        );
                      }}
                      className="w-full text-left px-3 py-2 rounded-xl text-xs font-semibold text-[#0D6E52] hover:bg-[#EBF5F1] min-h-[40px] flex items-center gap-2 cursor-pointer"
                    >
                      <CloudUpload className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {driveStatus.connectionStatus === 'expired'
                          ? 'Reconectar y respaldar'
                          : 'Respaldar ahora'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDriveQuickMenuOpen(false);
                        onDriveAction('configure');
                      }}
                      className="w-full text-left px-3 py-2 rounded-xl text-xs font-medium text-[#4B5563] hover:bg-[#F1F3F5] hover:text-[#111827] min-h-[40px] flex items-center gap-2 cursor-pointer"
                    >
                      <Cloud className="w-3.5 h-3.5 shrink-0" />
                      <span>Configurar en Perfil / Plan</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          <p className="text-sm text-[#6B7280] mt-1 tabular-nums">
            Fiado {formatSoles(totals.credits)}
            <span className="mx-2" aria-hidden="true">·</span>
            Cobrado {formatSoles(totals.payments)}
            <span className="mx-2" aria-hidden="true">·</span>
            Neto {formatSoles(totals.net)}
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:items-center gap-2.5 w-full sm:w-auto shrink-0">
          <button
            type="button"
            onClick={onOpenBulkBalances}
            className="inline-flex items-center justify-center gap-1.5 sm:gap-2 rounded-xl bg-[#0D6E52] px-3 sm:px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#0A5942] active:scale-[0.99] transition min-h-[46px] sm:min-h-[44px] whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span className="sm:hidden">Cargar saldos</span>
            <span className="hidden sm:inline">Cargar saldos iniciales</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center justify-center gap-1.5 sm:gap-2 rounded-xl border border-[#E5E7EB] bg-white px-3 sm:px-4 py-2.5 text-sm font-medium text-[#111827] hover:bg-[#F1F3F5] min-h-[46px] sm:min-h-[44px] whitespace-nowrap cursor-pointer"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span className="truncate">Exportar CSV{!plan.canExportCsv ? ' (Pro)' : ''}</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar cliente, producto o frase..."
            className="w-full rounded-xl border border-[#E5E7EB] bg-white pl-10 pr-4 py-2.5 text-base sm:text-sm text-[#111827] placeholder:text-[#9CA3AF] min-h-[44px] focus:outline-none focus:border-[#0D6E52]"
          />
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="inline-flex items-center p-1 rounded-xl bg-[#ECEEF1]">
            {(
              [
                { id: 'all', label: 'Todo' },
                { id: 'credit', label: 'Fiados' },
                { id: 'payment', label: 'Pagos' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setTypeFilter(tab.id)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-medium min-h-[36px] whitespace-nowrap transition-colors cursor-pointer ${
                  typeFilter === tab.id
                    ? 'bg-white text-[#111827] shadow-xs'
                    : 'text-[#4B5563] hover:text-[#111827]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {sellers.length > 1 && (
            <select
              aria-label="Filtrar por vendedor"
              value={sellerFilter}
              onChange={(e) => setSellerFilter(e.target.value)}
              className="rounded-xl border border-[#E5E7EB] bg-white px-3 py-2 text-xs font-medium text-[#111827] min-h-[44px] cursor-pointer focus:outline-none focus:border-[#0D6E52]"
            >
              <option value="all">Todos los vendedores</option>
              {sellers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Transactions List */}
      <div className="rounded-3xl bg-white border border-[#E5E7EB] overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#6B7280]">
            No se encontraron movimientos con esos filtros.
          </div>
        ) : (
          <ul className="divide-y divide-[#ECEEF1]">
            {filtered.map((tx) => {
              const client = clientMap.get(tx.clientId);
              const seller = sellerMap.get(tx.sellerId);
              const isCredit = tx.type === 'credit';
              const isReversed = Boolean(tx.reversedAt);
              const itemsText = formatItemsSummary(tx.items);

              return (
                <li
                  key={tx.id}
                  className={`px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    isReversed ? 'opacity-55 bg-[#F8F9FA]' : ''
                  }`}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => client && onOpenClient(client.id)}
                        className="text-sm font-semibold text-[#111827] hover:text-[#0D6E52] cursor-pointer text-left"
                      >
                        {client?.name ?? 'Cliente eliminado'}
                      </button>
                      <span className="text-xs text-[#6B7280]">
                        {isCredit ? 'Fiado' : 'Pago'}
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        {formatTransactionSource(tx.source)}
                        {seller ? ` · ${seller.name}` : ''}
                        {isReversed ? ' · Anulado' : ''}
                      </span>
                    </div>

                    {itemsText && (
                      <p className="text-sm text-[#4B5563]">{itemsText}</p>
                    )}

                    {tx.note && !itemsText && (
                      <p className="text-sm text-[#4B5563]">{tx.note}</p>
                    )}

                    {tx.rawTranscript && (
                      <p className="text-xs text-[#6B7280] italic truncate max-w-xl">
                        «{tx.rawTranscript}»
                      </p>
                    )}

                    <p className="text-xs text-[#9CA3AF]">
                      {formatRelativeDate(tx.createdAt)}
                      {isReversed && tx.reversalReason ? ` · ${tx.reversalReason}` : ''}
                    </p>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                    <span
                      className={`text-base font-bold tabular-nums ${
                        isReversed
                          ? 'line-through text-[#6B7280]'
                          : isCredit
                            ? 'text-[#B45309]'
                            : 'text-[#0D6E52]'
                      }`}
                    >
                      {isCredit ? '+' : '-'}
                      {formatSoles(tx.amountCents)}
                    </span>

                    {!isReversed && (
                      confirmReverseId === tx.id ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              onReverseTransaction(tx.id);
                              setConfirmReverseId(null);
                            }}
                            className="px-3 py-1.5 rounded-lg bg-[#B91C1C] text-white text-xs font-medium min-h-[36px] cursor-pointer"
                          >
                            Confirmar
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmReverseId(null)}
                            className="px-2.5 py-1.5 rounded-lg bg-[#F1F3F5] text-[#4B5563] text-xs font-medium min-h-[36px] cursor-pointer"
                          >
                            No
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmReverseId(tx.id)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#6B7280] hover:text-[#B91C1C] min-h-[36px] px-2 rounded-lg hover:bg-[#FEE2E2]/50 transition-colors cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Anular</span>
                        </button>
                      )
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
};
