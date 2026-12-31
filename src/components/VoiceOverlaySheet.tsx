import React, { useState } from 'react';
import { Loader2, Mic, MicOff, Send, X } from 'lucide-react';
import { WAKE_WORD_DISPLAY } from '../config/voiceAgent';
import type { Client, VoiceCommand } from '../types/domain';
import { formatSoles } from '../utils/currency';

export interface VoiceSheetState {
  open: boolean;
  status: 'listening' | 'processing' | 'clarification' | 'answer' | 'error';
  contextClient: Client | null;
  transcript: string;
  message: string;
  pendingCommand?: VoiceCommand | null;
  candidateClients?: Client[];
}

interface VoiceOverlaySheetProps {
  sheet: VoiceSheetState;
  interimTranscript: string;
  onClose: () => void;
  onStopListening: () => void;
  onRetryListen: (client: Client | null) => void;
  onSubmitText: (text: string, client: Client | null) => void;
  onSelectCandidateClient: (client: Client) => void;
  onOpenManualFallback: (clientId?: string, note?: string) => void;
}

export const VoiceOverlaySheet: React.FC<VoiceOverlaySheetProps> = ({
  sheet,
  interimTranscript,
  onClose,
  onStopListening,
  onRetryListen,
  onSubmitText,
  onSelectCandidateClient,
  onOpenManualFallback,
}) => {
  const [typed, setTyped] = useState('');

  if (!sheet.open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = typed.trim();
    if (!trimmed) return;
    onSubmitText(trimmed, sheet.contextClient);
    setTyped('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Asistente de voz ${WAKE_WORD_DISPLAY}`}
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-white border border-[#E5E7EB] p-6 pb-safe space-y-5"
      >
        <div className="w-10 h-1 bg-[#D1D5DB] rounded-full mx-auto -mt-1 sm:hidden" />

        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-[#0D6E52]">
              {sheet.contextClient
                ? `Cliente fijado: ${sheet.contextClient.name}`
                : `${WAKE_WORD_DISPLAY} · Voz`}
            </p>
            <h2 className="font-display text-lg font-semibold text-[#111827] mt-0.5">
              {sheet.status === 'listening' && 'Te escucho...'}
              {sheet.status === 'processing' && 'Interpretando...'}
              {sheet.status === 'clarification' && 'Necesito confirmar'}
              {sheet.status === 'answer' && 'Consulta'}
              {sheet.status === 'error' && 'No se pudo completar'}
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

        {/* Visual state body */}
        {sheet.status === 'listening' && (
          <div className="text-center py-4 space-y-4">
            <button
              type="button"
              onClick={onStopListening}
              aria-label="Detener escucha"
              className="w-20 h-20 rounded-full bg-[#B45309] text-white mx-auto flex items-center justify-center ring-8 ring-[#B45309]/15 cursor-pointer"
            >
              <MicOff className="w-8 h-8" />
            </button>
            <div aria-live="polite" className="min-h-[44px] flex items-center justify-center">
              {interimTranscript ? (
                <p className="w-full rounded-xl bg-[#F8F9FA] border border-[#E5E7EB] px-4 py-2.5 text-base font-medium text-[#111827]">
                  «{interimTranscript}»
                </p>
              ) : (
                <p className="text-sm text-[#6B7280]">
                  {sheet.contextClient
                    ? `Di por ejemplo: «Fía 3.50»`
                    : 'Di por ejemplo: «Fía a Carmen 6 soles con cincuenta»'}
                </p>
              )}
            </div>
          </div>
        )}

        {sheet.status === 'processing' && (
          <div className="text-center py-6 space-y-3">
            <Loader2 className="w-9 h-9 text-[#0D6E52] animate-spin mx-auto" />
            {sheet.transcript && (
              <p className="text-sm text-[#4B5563]">«{sheet.transcript}»</p>
            )}
          </div>
        )}

        {(sheet.status === 'clarification' || sheet.status === 'answer' || sheet.status === 'error') && (
          <div className="space-y-4">
            {sheet.transcript && (
              <p className="text-xs text-[#6B7280] bg-[#F8F9FA] rounded-xl px-3.5 py-2">
                Escuchado: «{sheet.transcript}»
              </p>
            )}

            <p
              className={`text-sm sm:text-base leading-relaxed ${
                sheet.status === 'error' ? 'text-[#B91C1C]' : 'text-[#111827] font-medium'
              }`}
            >
              {sheet.message}
            </p>

            {/* Disambiguation buttons when multiple clients matched */}
            {sheet.status === 'clarification' &&
              sheet.candidateClients &&
              sheet.candidateClients.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs text-[#6B7280]">Elige el cliente:</p>
                  <div className="grid grid-cols-1 gap-2">
                    {sheet.candidateClients.map((client) => (
                      <button
                        key={client.id}
                        type="button"
                        onClick={() => onSelectCandidateClient(client)}
                        className="w-full text-left rounded-xl border border-[#E5E7EB] px-4 py-3 hover:border-[#0D6E52] hover:bg-[#EBF5F1]/40 transition-colors min-h-[48px] cursor-pointer"
                      >
                        <p className="text-sm font-semibold text-[#111827]">{client.name}</p>
                        {client.contextNotes && (
                          <p className="text-xs text-[#6B7280] mt-0.5">{client.contextNotes}</p>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )}

            {sheet.status === 'clarification' &&
              sheet.pendingCommand?.amountCents &&
              (!sheet.candidateClients || sheet.candidateClients.length === 0) && (
                <p className="text-xs text-[#6B7280]">
                  Monto detectado: {formatSoles(sheet.pendingCommand.amountCents)}
                </p>
              )}

            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => onRetryListen(sheet.contextClient)}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-[#0D6E52] text-white text-sm font-medium min-h-[46px] px-4 hover:bg-[#0A5942] cursor-pointer"
              >
                <Mic className="w-4 h-4" />
                <span>Hablar de nuevo</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenManualFallback(sheet.contextClient?.id, sheet.transcript)}
                className="flex-1 rounded-xl border border-[#E5E7EB] bg-white text-[#111827] text-sm font-medium min-h-[46px] px-4 hover:bg-[#F1F3F5] cursor-pointer"
              >
                Registro manual
              </button>
            </div>
          </div>
        )}

        {/* Always-available text input inside voice sheet */}
        {sheet.status !== 'processing' && (
          <form onSubmit={handleSubmit} className="flex items-center gap-2 pt-3 border-t border-[#ECEEF1]">
            <input
              type="text"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              placeholder={
                sheet.contextClient
                  ? `Escribe para ${sheet.contextClient.name} (ej. fía 3.50)`
                  : 'O escribe tu comando...'
              }
              className="flex-1 min-w-0 rounded-xl border border-[#E5E7EB] bg-[#F8F9FA] px-3.5 py-2 text-sm min-h-[44px] focus:outline-none focus:border-[#0D6E52] focus:bg-white"
            />
            <button
              type="submit"
              disabled={!typed.trim()}
              aria-label="Enviar"
              className="min-h-[44px] min-w-[44px] rounded-xl bg-[#111827] text-white flex items-center justify-center disabled:opacity-40 cursor-pointer"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
