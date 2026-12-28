import React, { useMemo, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { PLAN_CONFIGS } from '../config/plans';
import type { Business, Client, LimitReason, Transaction } from '../types/domain';
import { calculateAllBalancesMap } from '../utils/currency';
import { normalizeSearch } from '../utils/format';
import { ClientCard } from './ClientCard';

interface ClientsViewProps {
  business: Business;
  clients: Client[];
  transactions: Transaction[];
  activeVoiceClientId: string | null;
  onSelectClient: (clientId: string) => void;
  onLongPressVoice: (client: Client) => void;
  onOpenNewClient: () => void;
  onRequireUpgrade: (reason: LimitReason) => void;
}

export const ClientsView: React.FC<ClientsViewProps> = ({
  business,
  clients,
  transactions,
  activeVoiceClientId,
  onSelectClient,
  onLongPressVoice,
  onOpenNewClient,
  onRequireUpgrade,
}) => {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'debt' | 'clear'>('all');

  const plan = PLAN_CONFIGS[business.plan];
  const balancesMap = useMemo(() => calculateAllBalancesMap(transactions), [transactions]);

  const filteredClients = useMemo(() => {
    const q = normalizeSearch(search);
    return clients.filter((client) => {
      const bal = balancesMap.get(client.id) ?? 0;
      if (filter === 'debt' && bal <= 0) return false;
      if (filter === 'clear' && bal > 0) return false;
      if (!q) return true;
      const haystack = normalizeSearch(
        `${client.name} ${client.aliases.join(' ')} ${client.contextNotes}`
      );
      return haystack.includes(q);
    });
  }, [balancesMap, clients, filter, search]);

  const handleAddClick = () => {
    if (plan.maxClients !== null && clients.length >= plan.maxClients) {
      onRequireUpgrade('clients');
      return;
    }
    onOpenNewClient();
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#111827]">
            Clientes
          </h1>
          <p className="text-sm text-[#6B7280] mt-1">
            {clients.length}
            {plan.maxClients !== null ? ` de ${plan.maxClients}` : ''} registrados
            <span className="mx-2" aria-hidden="true">·</span>
            Mantén pulsada una tarjeta para dictar un fiado
          </p>
        </div>

        <button
          type="button"
          onClick={handleAddClick}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#0D6E52] text-white px-4 py-2.5 text-sm font-medium hover:bg-[#0A5942] min-h-[44px] whitespace-nowrap self-start sm:self-auto cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Nuevo cliente</span>
        </button>
      </div>

      {/* Search & Filter Bar */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#6B7280] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nombre, apodo o referencia (ej. perros, vecino)..."
            aria-label="Buscar clientes"
            className="w-full rounded-xl border border-[#E5E7EB] bg-white pl-10 pr-4 py-2.5 text-sm text-[#111827] placeholder:text-[#9CA3AF] min-h-[46px] focus:outline-none focus:border-[#0D6E52]"
          />
        </div>

        <div className="inline-flex items-center p-1 rounded-xl bg-[#ECEEF1] self-start sm:self-auto">
          {(
            [
              { id: 'all', label: 'Todos' },
              { id: 'debt', label: 'Con deuda' },
              { id: 'clear', label: 'Al día' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium min-h-[36px] whitespace-nowrap transition-colors cursor-pointer ${
                filter === tab.id
                  ? 'bg-white text-[#111827] shadow-xs'
                  : 'text-[#4B5563] hover:text-[#111827]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Client Cards Grid */}
      {filteredClients.length === 0 ? (
        <div className="rounded-3xl bg-white border border-[#E5E7EB] p-10 text-center space-y-3">
          <p className="text-sm text-[#6B7280]">
            {clients.length === 0
              ? 'Todavía no tienes clientes registrados.'
              : 'Ningún cliente coincide con tu búsqueda.'}
          </p>
          {clients.length === 0 && (
            <button
              type="button"
              onClick={handleAddClick}
              className="inline-flex items-center gap-2 rounded-xl bg-[#111827] text-white px-4 py-2.5 text-sm font-medium min-h-[44px] cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Agregar primer cliente</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-4">
          {filteredClients.map((client) => (
            <ClientCard
              key={client.id}
              client={client}
              balanceCents={balancesMap.get(client.id) ?? 0}
              isVoiceContextActive={activeVoiceClientId === client.id}
              onTap={(c) => onSelectClient(c.id)}
              onLongPressVoice={onLongPressVoice}
            />
          ))}
        </div>
      )}
    </div>
  );
};
