import React from 'react';
import { Check, X } from 'lucide-react';
import { PLAN_CONFIGS } from '../config/plans';
import { WAKE_WORD_DISPLAY } from '../config/voiceAgent';
import type { LimitReason } from '../types/domain';

interface UpgradeModalProps {
  open: boolean;
  reason: LimitReason;
  onClose: () => void;
  onUpgradeToPro: () => void;
}

const REASON_COPY: Record<LimitReason, string> = {
  clients: `Alcanzaste el límite de ${PLAN_CONFIGS.FREE.maxClients} clientes del Plan Gratuito.`,
  sellers: `El Plan Gratuito incluye ${PLAN_CONFIGS.FREE.maxSellers} vendedor y no incluye calibración vocal por perfil.`,
  csv_export: 'La exportación CSV de movimientos está disponible en el Plan Pro.',
  drive_backup: 'El respaldo diario automático en Google Drive es exclusivo del Plan Pro.',
  general: 'Mejora al Plan Pro para quitar los límites de tu negocio.',
};

export const UpgradeModal: React.FC<UpgradeModalProps> = ({
  open,
  reason,
  onClose,
  onUpgradeToPro,
}) => {
  if (!open) return null;
  const pro = PLAN_CONFIGS.PRO;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Mejorar a Plan Pro"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-white border border-[#E5E7EB] p-6 pb-safe space-y-5"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-[#0D6E52]">{WAKE_WORD_DISPLAY} Pro</p>
            <h2 className="font-display text-xl font-bold text-[#111827] mt-0.5">
              Pasa al Plan Pro
            </h2>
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

        <p className="text-sm text-[#4B5563]">{REASON_COPY[reason]}</p>

        <div className="rounded-2xl bg-[#F8F9FA] border border-[#E5E7EB] p-4 space-y-3">
          <div className="flex items-baseline justify-between">
            <span className="font-display text-base font-semibold text-[#111827]">{pro.name}</span>
            <span className="font-display text-xl font-bold text-[#111827] tabular-nums">
              S/ {pro.monthlyPriceSoles.toFixed(2)}{' '}
              <span className="text-xs font-normal text-[#6B7280]">/ mes</span>
            </span>
          </div>
          <ul className="space-y-2 text-sm text-[#4B5563]">
            {pro.features.map((feat) => (
              <li key={feat} className="flex items-start gap-2">
                <Check className="w-4 h-4 text-[#0D6E52] shrink-0 mt-0.5" />
                <span>{feat}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="space-y-2">
          <button
            type="button"
            onClick={() => {
              onUpgradeToPro();
              onClose();
            }}
            className="w-full rounded-2xl bg-[#0D6E52] text-white min-h-[50px] text-sm font-semibold hover:bg-[#0A5942] cursor-pointer"
          >
            Activar Plan Pro (simulado)
          </button>
          <p className="text-[11px] text-center text-[#6B7280]">
            Activación de demostración sin cobro real. Lista para integrar pasarela en Fase 2.
          </p>
        </div>
      </div>
    </div>
  );
};
