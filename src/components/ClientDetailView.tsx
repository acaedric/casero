import React, { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Mic,
  Pencil,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import type { Client, Seller, Transaction } from '../types/domain';
import { calculateClientBalanceCents, formatSoles } from '../utils/currency';
import {
  formatItemsSummary,
  formatRelativeDate,
  formatTransactionSource,
} from '../utils/format';

interface ClientDetailViewProps {
  client: Client;
  transactions: Transaction[];
  sellers: Seller[];
  onBack: () => void;
  onQuickCredit: (clientId: string) => void;
  onQuickPayment: (clientId: string) => void;
  onVoiceForClient: (client: Client) => void;
  onEditClient: (client: Client) => void;
  onDeleteClient: (clientId: string) => void;
  onReverseTransaction: (transactionId: string) => void;
}

/**
 * STRICT MANDATORY VERTICAL ORDER:
 * 1. Protagonist: Current debt balance (e.g. "S/ 6.50" or "Al día — S/ 0.00")
 * 2. Prominent: Quick actions (Fiar / Registrar pago) + History of fiados & pagos (Todo / Fiados / Pagos)
 * 3. Below (collapsible): Additional details (aliases, contextNotes, address, phone, photo, edit/delete)
 */
export const ClientDetailView: React.FC<ClientDetailViewProps> = ({
  client,
  transactions,
  sellers,
  onBack,
  onQuickCredit,
  onQuickPayment,
  onVoiceForClient,
  onEditClient,
  onDeleteClient,
  onReverseTransaction,
}) => {
  const [historyTab, setHistoryTab] = useState<'all' | 'credit' | 'payment'>('all');
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmReverseId, setConfirmReverseId] = useState<string | null>(null);

  const sellerMap = useMemo(() => new Map(sellers.map((s) => [s.id, s])), [sellers]);

  const balanceCents = useMemo(
    () => calculateClientBalanceCents(transactions, client.id),
    [transactions, client.id]
  );

  const clientTransactions = useMemo(
    () =>
      transactions
        .filter((tx) => tx.clientId === client.id)
        .filter((tx) => historyTab === 'all' || tx.type === historyTab),
    [client.id, historyTab, transactions]
  );

  const totalCreditsCents = useMemo(
    () =>
      transactions
        .filter((tx) => tx.clientId === client.id && !tx.reversedAt && tx.type === 'credit')
        .reduce((acc, tx) => acc + tx.amountCents, 0),
    [client.id, transactions]
  );

  const totalPaymentsCents = useMemo(
    () =>
      transactions
        .filter((tx) => tx.clientId === client.id && !tx.reversedAt && tx.type === 'payment')
        .reduce((acc, tx) => acc + tx.amountCents, 0),
    [client.id, transactions]
  );

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {/* Back navigation */}
      <div className="flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-medium text-[#4B5563] hover:text-[#111827] min-h-[44px] -ml-2 px-2 rounded-xl hover:bg-[#ECEEF1]/60 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Clientes</span>
        </button>

        <button
          type="button"
          onClick={() => onVoiceForClient(client)}
          className="inline-flex items-center gap-2 rounded-xl border border-[#E5E7EB] bg-white px-3.5 py-2 text-sm font-medium text-[#0D6E52] hover:bg-[#EBF5F1] min-h-[44px] cursor-pointer"
        >
          <Mic className="w-4 h-4" />
          <span>Dictar a {client.name}</span>
        </button>
      </div>

      {/* 1. FIRST (Protagonist): Current debt */}
      <section className="rounded-3xl bg-white border border-[#E5E7EB] p-6 sm:p-8 text-center">
        <p className="font-display text-lg sm:text-xl font-semibold text-[#111827]">
          {client.name}
        </p>
        <p className="text-sm text-[#6B7280] mt-2">
          {balanceCents > 0
            ? 'Cuánto debe'
            : balanceCents < 0
              ? 'Saldo a favor del cliente'
              : 'Estado de cuenta'}
        </p>
        <h1
          className={`font-display text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight tabular-nums mt-1 ${
            balanceCents > 0 ? 'text-[#B45309]' : 'text-[#0D6E52]'
          }`}
        >
          {balanceCents > 0
            ? formatSoles(balanceCents)
            : balanceCents < 0
              ? formatSoles(Math.abs(balanceCents))
              : `Al día — ${formatSoles(0)}`}
        </h1>
        <p className="text-xs sm:text-sm text-[#6B7280] mt-3 tabular-nums">
          Total fiado {formatSoles(totalCreditsCents)}
          <span className="mx-2" aria-hidden="true">·</span>
          Total pagado {formatSoles(totalPaymentsCents)}
        </p>
      </section>

      {/* 2. SECOND: Quick actions + History of fiados & pagos */}
      <section className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => onQuickCredit(client.id)}
            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#111827] text-white font-semibold text-sm sm:text-base min-h-[52px] px-4 hover:bg-[#1F2937] active:scale-[0.99] transition cursor-pointer"
          >
            <ArrowUpRight className="w-5 h-5" />
            <span>Fiar</span>
          </button>
          <button
            type="button"
            onClick={() => onQuickPayment(client.id)}
            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#0D6E52] text-white font-semibold text-sm sm:text-base min-h-[52px] px-4 hover:bg-[#0A5942] active:scale-[0.99] transition cursor-pointer"
          >
            <ArrowDownLeft className="w-5 h-5" />
            <span>Registrar pago</span>
          </button>
        </div>

        <div className="rounded-3xl bg-white border border-[#E5E7EB] overflow-hidden">
          <div className="px-5 sm:px-6 pt-5 pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#ECEEF1]">
            <h2 className="font-display text-lg font-semibold text-[#111827]">
              Historial de fiados y pagos
            </h2>

            <div className="inline-flex items-center p-1 rounded-xl bg-[#ECEEF1] self-start sm:self-auto">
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
                  onClick={() => setHistoryTab(tab.id)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-medium min-h-[36px] whitespace-nowrap transition-colors cursor-pointer ${
                    historyTab === tab.id
                      ? 'bg-white text-[#111827] shadow-xs'
                      : 'text-[#4B5563] hover:text-[#111827]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {clientTransactions.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#6B7280]">
              No hay movimientos en esta pestaña.
            </div>
          ) : (
            <ul className="divide-y divide-[#ECEEF1]">
              {clientTransactions.map((tx) => {
                const isCredit = tx.type === 'credit';
                const isReversed = Boolean(tx.reversedAt);
                const seller = sellerMap.get(tx.sellerId);
                const itemsText = formatItemsSummary(tx.items);
                return (
                  <li
                    key={tx.id}
                    className={`px-5 sm:px-6 py-4 flex items-start justify-between gap-4 ${
                      isReversed ? 'opacity-55 bg-[#F8F9FA]' : ''
                    }`}
                  >
                    <div className="min-w-0 space-y-1">
                      <p className="text-sm font-medium text-[#111827]">
                        {isCredit ? 'Fiado' : 'Pago'}
                        {isReversed ? ' · Anulado' : ''}
                      </p>
                      {itemsText && (
                        <p className="text-sm text-[#4B5563]">{itemsText}</p>
                      )}
                      {tx.note && !itemsText && (
                        <p className="text-sm text-[#4B5563]">{tx.note}</p>
                      )}
                      <p className="text-xs text-[#6B7280]">
                        {formatRelativeDate(tx.createdAt)}
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        {formatTransactionSource(tx.source)}
                        {seller ? ` · ${seller.name}` : ''}
                      </p>
                    </div>

                    <div className="flex flex-col items-end gap-1.5 shrink-0">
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
                              className="px-2.5 py-1 rounded-lg bg-[#B91C1C] text-white text-xs font-medium min-h-[32px] cursor-pointer"
                            >
                              Anular
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmReverseId(null)}
                              className="px-2 py-1 rounded-lg bg-[#F1F3F5] text-[#4B5563] text-xs font-medium min-h-[32px] cursor-pointer"
                            >
                              Cancelar
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmReverseId(tx.id)}
                            className="inline-flex items-center gap-1 text-xs text-[#6B7280] hover:text-[#B91C1C] cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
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
      </section>

      {/* 3. THIRD (Lower / Collapsible): Additional client details */}
      <section className="rounded-3xl bg-white border border-[#E5E7EB] overflow-hidden">
        <button
          type="button"
          onClick={() => setDetailsOpen((prev) => !prev)}
          aria-expanded={detailsOpen}
          className="w-full px-5 sm:px-6 py-4 flex items-center justify-between gap-4 text-left hover:bg-[#F8F9FA] transition-colors min-h-[56px] cursor-pointer"
        >
          <span className="font-display text-base font-semibold text-[#111827]">
            Detalles del cliente
          </span>
          {detailsOpen ? (
            <ChevronUp className="w-5 h-5 text-[#6B7280]" />
          ) : (
            <ChevronDown className="w-5 h-5 text-[#6B7280]" />
          )}
        </button>

        {detailsOpen && (
          <div className="px-5 sm:px-6 pb-6 pt-2 border-t border-[#ECEEF1] space-y-5">
            {client.photoDataUrl && (
              <div className="w-28 h-28 rounded-2xl overflow-hidden bg-[#F1F3F5] border border-[#E5E7EB]">
                <img
                  src={client.photoDataUrl}
                  alt={client.name}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            )}

            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div>
                <dt className="text-xs text-[#6B7280]">Apodos / otros nombres</dt>
                <dd className="text-[#111827] font-medium mt-0.5">
                  {client.aliases.length > 0 ? client.aliases.join(', ') : 'Sin apodos'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#6B7280]">Celular</dt>
                <dd className="text-[#111827] font-medium mt-0.5 tabular-nums">
                  {client.phone || 'No registrado'}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs text-[#6B7280]">Referencia contextual (para voz)</dt>
                <dd className="text-[#111827] mt-0.5">
                  {client.contextNotes || 'Sin notas adicionales'}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs text-[#6B7280]">Dirección</dt>
                <dd className="text-[#111827] mt-0.5">
                  {client.address || 'No registrada'}
                </dd>
              </div>
            </dl>

            <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-[#ECEEF1]">
              <button
                type="button"
                onClick={() => onEditClient(client)}
                className="inline-flex items-center gap-2 rounded-xl border border-[#E5E7EB] bg-white px-4 py-2 text-sm font-medium text-[#111827] hover:bg-[#F1F3F5] min-h-[44px] cursor-pointer"
              >
                <Pencil className="w-4 h-4" />
                <span>Editar datos</span>
              </button>

              {confirmDelete ? (
                <div className="inline-flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onDeleteClient(client.id)}
                    className="rounded-xl bg-[#B91C1C] text-white px-4 py-2 text-sm font-medium min-h-[44px] cursor-pointer"
                  >
                    Sí, eliminar cliente
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="rounded-xl bg-[#F1F3F5] text-[#4B5563] px-4 py-2 text-sm font-medium min-h-[44px] cursor-pointer"
                  >
                    Cancelar
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium text-[#B91C1C] hover:bg-[#FEE2E2]/60 min-h-[44px] cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Eliminar</span>
                </button>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
