import React, { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { WAKE_WORD_DISPLAY } from '../config/voiceAgent';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={`inline-flex items-center justify-center gap-2 rounded-xl border border-[#0D6E52] bg-[#0D6E52] text-white font-medium transition-colors hover:bg-[#0A5942] min-h-[44px] whitespace-nowrap shrink-0 cursor-pointer ${
          compact ? 'px-3.5 py-2 text-xs' : 'px-4 py-2.5 text-sm'
        }`}
      >
        <Download className="w-4 h-4 shrink-0" />
        <span>Instalar app</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`inline-flex items-center justify-center gap-2 rounded-xl border border-[#E5E7EB] bg-white text-[#111827] font-medium transition-colors hover:bg-[#F1F3F5] min-h-[44px] whitespace-nowrap shrink-0 cursor-pointer ${
            compact ? 'px-3.5 py-2 text-xs' : 'px-4 py-2.5 text-sm'
          }`}
        >
          <Share className="w-4 h-4 shrink-0" />
          <span>Instalar en iPhone</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 p-4">
            <div className="w-full max-w-sm rounded-2xl bg-white p-6 border border-[#E5E7EB]">
              <div className="flex items-start justify-between gap-4">
                <h3 className="text-lg font-semibold text-[#111827]">
                  Instalar en pantalla de inicio
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Cerrar"
                  className="min-h-[40px] min-w-[40px] -mr-2 -mt-2 flex items-center justify-center rounded-lg text-[#6B7280] hover:bg-[#F1F3F5] cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <ol className="mt-4 space-y-2.5 text-sm text-[#4B5563] leading-relaxed list-decimal list-inside">
                <li>
                  Pulsa el botón <strong className="text-[#111827]">Compartir</strong> en la barra inferior de Safari.
                </li>
                <li>
                  Desliza y elige <strong className="text-[#111827]">Agregar a inicio</strong>.
                </li>
                <li>
                  Confirma con <strong className="text-[#111827]">Agregar</strong> para usar {WAKE_WORD_DISPLAY} como app.
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full min-h-[44px] rounded-xl bg-[#111827] text-white text-sm font-medium hover:bg-[#1F2937] transition-colors cursor-pointer"
              >
                Entendido
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
