import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  ArrowDownLeft,
  Ear,
  Mic,
  Send,
} from 'lucide-react';
import { PLAN_CONFIGS } from '../config/plans';
import { WAKE_WORD_DISPLAY } from '../config/voiceAgent';
import { isGeminiVoiceConfigured } from '../services/voiceInterpreterService';
import type { AppView, Business, Client, Seller, Transaction } from '../types/domain';
import {
  calculateAllBalancesMap,
  calculateTodayTotals,
  calculateTotalReceivableCents,
  formatSoles,
} from '../utils/currency';
import { formatItemsSummary, formatRelativeDate } from '../utils/format';

interface HomeViewProps {
  business: Business;
  activeSeller: Seller | undefined;
  clients: Client[];
  transactions: Transaction[];
  sellers: Seller[];
  isActiveVoiceMode: boolean;
  isWakeArmed: boolean;
  isDirectListening: boolean;
  isWakeLockSupported: boolean;
  isWakeLocked: boolean;
  isProcessingVoice: boolean;
  interimTranscript?: string;
  onToggleActiveVoice: () => void;
  onStartVoice: () => void;
  onSubmitTextCommand: (text: string) => void;
  onOpenQuickTransaction: (type: 'credit' | 'payment', clientId?: string) => void;
  onOpenClient: (clientId: string) => void;
  onNavigate: (view: AppView) => void;
}

const EXAMPLE_COMMANDS = [
  `${WAKE_WORD_DISPLAY}, fía a Carmen 6 soles con cincuenta, los productos son 1 leche pura vida y 1 tableta de chocolate`,
  `${WAKE_WORD_DISPLAY}, muestra clientes`,
];

export const HomeView: React.FC<HomeViewProps> = ({
  business,
  clients,
  transactions,
  sellers,
  isActiveVoiceMode,
  isWakeArmed,
  isDirectListening,
  isWakeLocked,
  isProcessingVoice,
  interimTranscript = '',
  onToggleActiveVoice,
  onStartVoice,
  onSubmitTextCommand,
  onOpenQuickTransaction,
  onOpenClient,
  onNavigate,
}) => {
  const [commandInput, setCommandInput] = useState('');

  const totalReceivable = useMemo(
    () => calculateTotalReceivableCents(transactions),
    [transactions]
  );

  const balancesMap = useMemo(
    () => calculateAllBalancesMap(transactions),
    [transactions]
  );

  const today = useMemo(() => calculateTodayTotals(transactions), [transactions]);

  const debtorsCount = useMemo(() => {
    let count = 0;
    for (const c of clients) {
      if ((balancesMap.get(c.id) ?? 0) > 0) count += 1;
    }
    return count;
  }, [balancesMap, clients]);

  const topDebtors = useMemo(() => {
    return clients
      .map((client) => ({ client, balance: balancesMap.get(client.id) ?? 0 }))
      .filter((entry) => entry.balance > 0)
      .sort((a, b) => b.balance - a.balance)
      .slice(0, 4);
  }, [balancesMap, clients]);

  const recentTransactions = useMemo(
    () => transactions.filter((t) => !t.reversedAt).slice(0, 6),
    [transactions]
  );

  const clientMap = useMemo(() => new Map(clients.map((c) => [c.id, c])), [clients]);
  const sellerMap = useMemo(() => new Map(sellers.map((s) => [s.id, s])), [sellers]);
  const plan = PLAN_CONFIGS[business.plan];

  const handleTextSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = commandInput.trim();
    if (!trimmed || isProcessingVoice) return;
    onSubmitTextCommand(trimmed);
    setCommandInput('');
  };

  return (
    <div className="space-y-6 lg:space-y-8">
      {/* Subtle incomplete profile reminder for seed/new accounts */}
      {!business.profileComplete && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl bg-white border border-[#E5E7EB] px-4 py-3.5 sm:px-5">
          <p className="text-sm text-[#4B5563]">
            Tu cuenta está activa con <strong className="font-semibold text-[#111827]">{plan.name}</strong>. Completa el nombre, dirección y teléfono de tu negocio cuando tengas un momento.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('profile')}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0D6E52] hover:text-[#0A5942] whitespace-nowrap shrink-0 self-start sm:self-auto min-h-[36px] cursor-pointer"
          >
            <span>Completar perfil</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Main 2-column responsive layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
        {/* Left Primary Column: Focal Balance + Voice Console + Quick Manual Actions */}
        <section className="lg:col-span-7 space-y-6">
          {/* Focal Anchor: Total Por Cobrar */}
          <div className="rounded-3xl bg-white border border-[#E5E7EB] p-6 sm:p-8">
            <p className="text-sm font-medium text-[#6B7280]">Total por cobrar</p>
            <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-[#111827] tabular-nums mt-2">
              {formatSoles(totalReceivable)}
            </h1>
            <p className="text-sm text-[#6B7280] mt-3 tabular-nums">
              {debtorsCount} {debtorsCount === 1 ? 'cliente con saldo' : 'clientes con saldo'}
              <span className="mx-2" aria-hidden="true">·</span>
              Hoy fiado {formatSoles(today.creditsCents)}
              <span className="mx-2" aria-hidden="true">·</span>
              Cobrado {formatSoles(today.paymentsCents)}
            </p>

            {/* Primary 2-Tap Manual Actions */}
            <div className="grid grid-cols-2 gap-3 mt-6">
              <button
                type="button"
                onClick={() => onOpenQuickTransaction('credit')}
                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#111827] text-white font-medium text-sm sm:text-base min-h-[52px] px-4 hover:bg-[#1F2937] active:scale-[0.99] transition cursor-pointer"
              >
                <ArrowUpRight className="w-5 h-5 shrink-0" />
                <span>Fiar</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenQuickTransaction('payment')}
                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#EBF5F1] text-[#0D6E52] font-medium text-sm sm:text-base min-h-[52px] px-4 hover:bg-[#D9EFE6] active:scale-[0.99] transition cursor-pointer"
              >
                <ArrowDownLeft className="w-5 h-5 shrink-0" />
                <span>Registrar pago</span>
              </button>
            </div>
          </div>

          {/* Voice Agent Panel */}
          <div className="rounded-3xl bg-white border border-[#E5E7EB] p-6 sm:p-8 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-xl font-semibold text-[#111827]">
                  Dictado rápido por voz
                </h2>
                <p className="text-sm text-[#6B7280] mt-0.5">
                  Con supresión de ruido ambiental para el mostrador.
                </p>
              </div>

              {/* Active Listening Toggle */}
              <button
                type="button"
                onClick={onToggleActiveVoice}
                aria-pressed={isActiveVoiceMode}
                className={`inline-flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-sm font-medium min-h-[44px] transition-colors shrink-0 cursor-pointer ${
                  isActiveVoiceMode
                    ? 'border-[#0D6E52] bg-[#EBF5F1] text-[#0D6E52]'
                    : 'border-[#E5E7EB] bg-[#F8F9FA] text-[#4B5563] hover:text-[#111827]'
                }`}
              >
                <span className="flex items-center gap-2">
                  <Ear className="w-4 h-4 shrink-0" />
                  <span className="whitespace-nowrap">Escucha activa ({WAKE_WORD_DISPLAY})</span>
                </span>
                <span
                  className={`w-9 h-5 rounded-full relative transition-colors shrink-0 ${
                    isActiveVoiceMode ? 'bg-[#0D6E52]' : 'bg-[#D1D5DB]'
                  }`}
                >
                  <span
                    className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white transition-transform ${
                      isActiveVoiceMode ? 'translate-x-4' : 'translate-x-0'
                    }`}
                  />
                </span>
              </button>
            </div>

            {!isGeminiVoiceConfigured() && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-2xl border border-[#F59E0B]/35 bg-[#FFFBEB] px-3.5 py-3 text-xs text-[#92400E]"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#B45309]" />
                <p className="leading-relaxed">
                  <strong>Clave de voz con IA no configurada:</strong> falta definir{' '}
                  <code className="font-mono text-[#78350F]">VITE_GEMINI_API_KEY</code> en el despliegue para interpretar fiados complejos con Gemini. Los comandos rápidos de navegación y el registro manual siguen funcionando.
                </p>
              </div>
            )}

            {/* Big Push-to-Talk Trigger */}
            <button
              type="button"
              onClick={onStartVoice}
              disabled={isProcessingVoice}
              className={`w-full flex items-center justify-center gap-3 rounded-2xl min-h-[64px] px-6 text-base font-semibold transition active:scale-[0.99] cursor-pointer disabled:opacity-60 ${
                isDirectListening || isWakeArmed
                  ? 'bg-[#B45309] text-white'
                  : 'bg-[#0D6E52] text-white hover:bg-[#0A5942]'
              }`}
            >
              <Mic className="w-6 h-6 shrink-0" />
              <span>
                {isProcessingVoice
                  ? 'Interpretando comando...'
                  : isDirectListening
                    ? 'Escuchando... pulsa para detener'
                    : isWakeArmed
                      ? `${WAKE_WORD_DISPLAY} te escucha...`
                      : `Toca y habla con ${WAKE_WORD_DISPLAY}`}
              </span>
            </button>

            {interimTranscript && (
              <div
                role="status"
                aria-live="polite"
                className="rounded-xl bg-[#EBF5F1] border border-[#0D6E52]/20 px-4 py-2.5 text-sm font-medium text-[#0D6E52]"
              >
                «{interimTranscript}»
              </div>
            )}

            {isActiveVoiceMode && (
              <p className="text-xs text-[#0D6E52]">
                Di «{WAKE_WORD_DISPLAY}» seguido de tu pedido mientras la app esté abierta.
                {isWakeLocked ? ' Pantalla mantenida encendida.' : ''}
              </p>
            )}

            {/* Text Fallback for extreme noise or no microphone */}
            <form onSubmit={handleTextSubmit} className="flex items-center gap-2 pt-1">
              <input
                type="text"
                value={commandInput}
                onChange={(e) => setCommandInput(e.target.value)}
                placeholder="O escribe: fía a Carmen 6.50..."
                aria-label={`Escribir comando para ${WAKE_WORD_DISPLAY}`}
                className="flex-1 min-w-0 rounded-xl border border-[#E5E7EB] bg-[#F8F9FA] px-4 py-2.5 text-sm text-[#111827] placeholder:text-[#9CA3AF] min-h-[46px] focus:outline-none focus:border-[#0D6E52] focus:bg-white transition-colors"
              />
              <button
                type="submit"
                disabled={!commandInput.trim() || isProcessingVoice}
                aria-label="Enviar comando"
                className="min-h-[46px] min-w-[46px] rounded-xl bg-[#111827] text-white flex items-center justify-center hover:bg-[#1F2937] disabled:opacity-40 transition-colors cursor-pointer shrink-0"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>

            {/* Quick Example Phrases */}
            <div className="space-y-2 pt-1">
              <p className="text-xs text-[#6B7280]">Prueba diciendo o tocando un ejemplo:</p>
              <div className="flex flex-col gap-2">
                {EXAMPLE_COMMANDS.map((phrase) => (
                  <button
                    key={phrase}
                    type="button"
                    disabled={isProcessingVoice}
                    onClick={() => onSubmitTextCommand(phrase)}
                    className="text-left text-xs sm:text-sm text-[#4B5563] hover:text-[#111827] bg-[#F8F9FA] hover:bg-[#F1F3F5] rounded-xl px-3.5 py-2.5 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    «{phrase}»
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Right Secondary Column: Top Debtors + Recent Activity */}
        <aside className="lg:col-span-5 space-y-6">
          {/* Top Debtors */}
          <div className="rounded-3xl bg-white border border-[#E5E7EB] p-6">
            <div className="flex items-center justify-between gap-4 mb-4">
              <h2 className="font-display text-lg font-semibold text-[#111827]">
                Saldos pendientes
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('clients')}
                className="text-xs font-semibold text-[#0D6E52] hover:text-[#0A5942] whitespace-nowrap cursor-pointer"
              >
                Ver clientes
              </button>
            </div>

            {topDebtors.length === 0 ? (
              <p className="text-sm text-[#6B7280] py-4">
                Todos tus clientes están al día.
              </p>
            ) : (
              <ul className="divide-y divide-[#ECEEF1]">
                {topDebtors.map(({ client, balance }) => (
                  <li key={client.id}>
                    <button
                      type="button"
                      onClick={() => onOpenClient(client.id)}
                      className="w-full flex items-center justify-between gap-3 py-3 text-left hover:bg-[#F8F9FA] -mx-2 px-2 rounded-xl transition-colors min-h-[52px] cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#111827] truncate">
                          {client.name}
                        </p>
                        {client.contextNotes && (
                          <p className="text-xs text-[#6B7280] truncate mt-0.5">
                            {client.contextNotes}
                          </p>
                        )}
                      </div>
                      <span className="text-base font-bold text-[#B45309] tabular-nums shrink-0">
                        {formatSoles(balance)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Recent Movements */}
          <div className="rounded-3xl bg-white border border-[#E5E7EB] p-6">
            <div className="flex items-center justify-between gap-4 mb-4">
              <h2 className="font-display text-lg font-semibold text-[#111827]">
                Últimos movimientos
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('movements')}
                className="text-xs font-semibold text-[#0D6E52] hover:text-[#0A5942] whitespace-nowrap cursor-pointer"
              >
                Ver todo
              </button>
            </div>

            {recentTransactions.length === 0 ? (
              <p className="text-sm text-[#6B7280] py-4">
                Aún no hay movimientos registrados.
              </p>
            ) : (
              <ul className="divide-y divide-[#ECEEF1]">
                {recentTransactions.map((tx) => {
                  const client = clientMap.get(tx.clientId);
                  const seller = sellerMap.get(tx.sellerId);
                  const isCredit = tx.type === 'credit';
                  const itemsText = formatItemsSummary(tx.items);
                  return (
                    <li key={tx.id}>
                      <button
                        type="button"
                        onClick={() => client && onOpenClient(client.id)}
                        className="w-full flex items-start justify-between gap-3 py-3 text-left hover:bg-[#F8F9FA] -mx-2 px-2 rounded-xl transition-colors cursor-pointer"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[#111827] truncate">
                            {client?.name ?? 'Cliente'}
                          </p>
                          {itemsText && (
                            <p className="text-xs text-[#4B5563] truncate mt-0.5">
                              {itemsText}
                            </p>
                          )}
                          <p className="text-xs text-[#6B7280] mt-1">
                            {isCredit ? 'Fiado' : 'Pago'}
                            <span className="mx-1.5" aria-hidden="true">·</span>
                            {formatRelativeDate(tx.createdAt)}
                            {seller ? ` · ${seller.name}` : ''}
                          </p>
                        </div>
                        <span
                          className={`text-sm font-semibold tabular-nums shrink-0 ${
                            isCredit ? 'text-[#B45309]' : 'text-[#0D6E52]'
                          }`}
                        >
                          {isCredit ? '+' : '-'}
                          {formatSoles(tx.amountCents)}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
};
