import React, { useEffect, useState } from 'react';
import { Lock, X } from 'lucide-react';
import type { Seller } from '../types/domain';
import { verifySecret } from '../utils/security';

interface PinPromptModalProps {
  seller: Seller | null;
  onClose: () => void;
  onVerified: (sellerId: string) => void;
}

export const PinPromptModal: React.FC<PinPromptModalProps> = ({
  seller,
  onClose,
  onVerified,
}) => {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    setPin('');
    setError('');
  }, [seller]);

  if (!seller) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await verifySecret(pin, seller.pinSalt, seller.pinHash);
    if (!ok) {
      setError('PIN incorrecto.');
      setPin('');
      return;
    }
    onVerified(seller.id);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`PIN de ${seller.name}`}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xs rounded-3xl bg-white border border-[#E5E7EB] p-6 space-y-4"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-[#0D6E52]" />
            <h2 className="font-display text-base font-semibold text-[#111827]">
              Cambiar a {seller.name}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#6B7280] hover:bg-[#F1F3F5] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
          <input
            type="password"
            inputMode="numeric"
            maxLength={4}
            autoFocus
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
            placeholder="PIN de 4 dígitos"
            className="w-full rounded-xl border border-[#E5E7EB] px-4 py-3 text-center text-xl tracking-[0.4em] tabular-nums focus:outline-none focus:border-[#0D6E52]"
          />
          {error && <p className="text-xs text-center text-[#B91C1C]">{error}</p>}
          <button
            type="submit"
            disabled={pin.length !== 4}
            className="w-full rounded-xl bg-[#0D6E52] text-white min-h-[46px] text-sm font-semibold disabled:opacity-40 cursor-pointer"
          >
            Confirmar
          </button>
        </form>
      </div>
    </div>
  );
};
