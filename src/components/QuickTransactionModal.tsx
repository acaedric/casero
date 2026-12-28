import React, { useEffect, useState } from 'react';
import { Plus, X } from 'lucide-react';
import type { Client, TransactionItem, TransactionType } from '../types/domain';
import { parseSolesToCents } from '../utils/currency';

interface QuickTransactionModalProps {
  open: boolean;
  initialType: TransactionType;
  initialClientId?: string;
  initialNote?: string;
  clients: Client[];
  onClose: () => void;
  onSubmit: (data: {
    clientId: string;
    type: TransactionType;
    amountCents: number;
    items: TransactionItem[];
    note: string;
  }) => void;
}

const QUICK_AMOUNTS = ['1.00', '2.00', '5.00', '10.00', '20.00'];

export const QuickTransactionModal: React.FC<QuickTransactionModalProps> = ({
  open,
  initialType,
  initialClientId,
  initialNote = '',
  clients,
  onClose,
  onSubmit,
}) => {
  const [type, setType] = useState<TransactionType>(initialType);
  const [clientId, setClientId] = useState(initialClientId ?? clients[0]?.id ?? '');
  const [amountStr, setAmountStr] = useState('');
  const [itemText, setItemText] = useState('');
  const [items, setItems] = useState<TransactionItem[]>([]);
  const [note, setNote] = useState(initialNote);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setType(initialType);
    setClientId(initialClientId && clients.some((c) => c.id === initialClientId) ? initialClientId : clients[0]?.id ?? '');
    setAmountStr('');
    setItemText('');
    setItems([]);
    setNote(initialNote);
    setError('');
  }, [open, initialType, initialClientId, initialNote, clients]);

  if (!open) return null;

  const handleAddItem = () => {
    const trimmed = itemText.trim();
    if (!trimmed) return;
    const match = trimmed.match(/^(\d+(?:\.\d+)?)\s+(.+)$/);
    if (match) {
      setItems((prev) => [...prev, { quantity: Number(match[1]), name: match[2].trim() }]);
    } else {
      setItems((prev) => [...prev, { quantity: 1, name: trimmed }]);
    }
    setItemText('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientId) {
      setError('Selecciona un cliente.');
      return;
    }
    const cents = parseSolesToCents(amountStr);
    if (cents === null) {
      setError('Ingresa un monto válido mayor a S/ 0.00 (ej. 6.50).');
      return;
    }
    const finalItems = [...items];
    if (itemText.trim()) {
      finalItems.push({ quantity: 1, name: itemText.trim() });
    }
    onSubmit({
      clientId,
      type,
      amountCents: cents,
      items: finalItems,
      note: note.trim(),
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={type === 'credit' ? 'Registrar fiado' : 'Registrar pago'}
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-white border border-[#E5E7EB] p-6 pb-safe max-h-[90vh] overflow-y-auto"
      >
        <div className="w-10 h-1 bg-[#D1D5DB] rounded-full mx-auto mb-4 sm:hidden" />

        <div className="flex items-center justify-between gap-4 mb-5">
          <div className="inline-flex items-center p-1 rounded-xl bg-[#ECEEF1]">
            <button
              type="button"
              onClick={() => setType('credit')}
              className={`px-4 py-1.5 rounded-lg text-xs font-semibold min-h-[36px] cursor-pointer transition-colors ${
                type === 'credit' ? 'bg-white text-[#111827] shadow-xs' : 'text-[#4B5563]'
              }`}
            >
              Fiar
            </button>
            <button
              type="button"
              onClick={() => setType('payment')}
              className={`px-4 py-1.5 rounded-lg text-xs font-semibold min-h-[36px] cursor-pointer transition-colors ${
                type === 'payment' ? 'bg-white text-[#0D6E52] shadow-xs' : 'text-[#4B5563]'
              }`}
            >
              Registrar pago
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#6B7280] hover:bg-[#F1F3F5] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="tx-client" className="block text-xs font-medium text-[#4B5563] mb-1.5">
              Cliente
            </label>
            {clients.length === 0 ? (
              <p className="text-sm text-[#B91C1C]">
                Primero agrega al menos un cliente en la pestaña Clientes.
              </p>
            ) : (
              <select
                id="tx-client"
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
                className="w-full rounded-xl border border-[#E5E7EB] bg-[#F8F9FA] px-3.5 py-2.5 text-sm font-medium text-[#111827] min-h-[48px] focus:outline-none focus:border-[#0D6E52] focus:bg-white"
              >
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div>
            <label htmlFor="tx-amount" className="block text-xs font-medium text-[#4B5563] mb-1.5">
              Monto (S/)
            </label>
            <div className="relative">
              <span className="absolute left-4 top-1/2 -translate-y-1/2 font-display text-2xl font-bold text-[#6B7280]">
                S/
              </span>
              <input
                id="tx-amount"
                type="text"
                inputMode="decimal"
                autoFocus
                value={amountStr}
                onChange={(e) => setAmountStr(e.target.value.replace(/[^0-9.,]/g, ''))}
                placeholder="0.00"
                className="w-full rounded-2xl border border-[#E5E7EB] bg-[#F8F9FA] pl-14 pr-4 py-3.5 font-display text-3xl font-bold text-[#111827] tabular-nums focus:outline-none focus:border-[#0D6E52] focus:bg-white"
              />
            </div>

            <div className="flex items-center gap-2 mt-2.5 overflow-x-auto no-scrollbar">
              {QUICK_AMOUNTS.map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setAmountStr(val)}
                  className="px-3 py-1.5 rounded-lg bg-[#F1F3F5] hover:bg-[#E5E7EB] text-xs font-medium text-[#111827] tabular-nums min-h-[36px] shrink-0 cursor-pointer"
                >
                  S/ {val}
                </button>
              ))}
            </div>
          </div>

          {type === 'credit' && (
            <div>
              <label htmlFor="tx-item" className="block text-xs font-medium text-[#4B5563] mb-1.5">
                Productos (opcional)
              </label>
              <div className="flex gap-2">
                <input
                  id="tx-item"
                  type="text"
                  value={itemText}
                  onChange={(e) => setItemText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddItem();
                    }
                  }}
                  placeholder="Ej. 1 leche pura vida"
                  className="flex-1 min-w-0 rounded-xl border border-[#E5E7EB] px-3.5 py-2.5 text-sm min-h-[44px] focus:outline-none focus:border-[#0D6E52]"
                />
                <button
                  type="button"
                  onClick={handleAddItem}
                  aria-label="Agregar producto"
                  className="min-h-[44px] min-w-[44px] rounded-xl bg-[#F1F3F5] text-[#111827] flex items-center justify-center hover:bg-[#E5E7EB] cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
              {items.length > 0 && (
                <ul className="mt-2 space-y-1 text-xs text-[#4B5563]">
                  {items.map((item, idx) => (
                    <li key={`${item.name}-${idx}`} className="flex items-center justify-between py-1">
                      <span>
                        {item.quantity} {item.name}
                      </span>
                      <button
                        type="button"
                        onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-[#9CA3AF] hover:text-[#B91C1C] cursor-pointer"
                      >
                        Quitar
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div>
            <label htmlFor="tx-note" className="block text-xs font-medium text-[#4B5563] mb-1.5">
              Nota (opcional)
            </label>
            <input
              id="tx-note"
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={type === 'payment' ? 'Ej. Yape, efectivo...' : 'Ej. Para pagar el sábado'}
              className="w-full rounded-xl border border-[#E5E7EB] px-3.5 py-2.5 text-sm min-h-[44px] focus:outline-none focus:border-[#0D6E52]"
            />
          </div>

          {error && <p className="text-xs font-medium text-[#B91C1C]">{error}</p>}

          <button
            type="submit"
            disabled={clients.length === 0}
            className={`w-full rounded-2xl min-h-[52px] text-base font-semibold text-white transition active:scale-[0.99] cursor-pointer disabled:opacity-40 ${
              type === 'credit' ? 'bg-[#111827] hover:bg-[#1F2937]' : 'bg-[#0D6E52] hover:bg-[#0A5942]'
            }`}
          >
            {type === 'credit' ? 'Guardar fiado' : 'Guardar pago'}
          </button>
        </form>
      </div>
    </div>
  );
};
