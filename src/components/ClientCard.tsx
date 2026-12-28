import React, { useRef, useState } from 'react';
import { Mic } from 'lucide-react';
import type { Client } from '../types/domain';
import { formatSoles } from '../utils/currency';

interface ClientCardProps {
  client: Client;
  balanceCents: number;
  isVoiceContextActive: boolean;
  onTap: (client: Client) => void;
  onLongPressVoice: (client: Client) => void;
}

const LONG_PRESS_MS = 500;
const MOVE_CANCEL_PX = 14;

/** Subtle cool-neutral typographic surfaces for high-contrast name-only cards. */
const TYPOGRAPHIC_SURFACES = [
  'bg-[#F1F3F5] text-[#111827]',
  'bg-[#EDF2F4] text-[#111827]',
  'bg-[#EBF5F1] text-[#0A4A37]',
  'bg-[#EFEFEF] text-[#111827]',
  'bg-[#EEF1F4] text-[#111827]',
];

function getSurfaceClass(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  }
  return TYPOGRAPHIC_SURFACES[hash % TYPOGRAPHIC_SURFACES.length];
}

export const ClientCard: React.FC<ClientCardProps> = ({
  client,
  balanceCents,
  isVoiceContextActive,
  onTap,
  onLongPressVoice,
}) => {
  const [isPressing, setIsPressing] = useState(false);
  const [photoError, setPhotoError] = useState(false);

  const timerRef = useRef<number | null>(null);
  const longPressFiredRef = useRef(false);
  const startPosRef = useRef<{ x: number; y: number } | null>(null);

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setIsPressing(false);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    longPressFiredRef.current = false;
    startPosRef.current = { x: e.clientX, y: e.clientY };
    setIsPressing(true);

    timerRef.current = window.setTimeout(() => {
      longPressFiredRef.current = true;
      setIsPressing(false);
      onLongPressVoice(client);
    }, LONG_PRESS_MS);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!startPosRef.current || timerRef.current === null) return;
    const dx = e.clientX - startPosRef.current.x;
    const dy = e.clientY - startPosRef.current.y;
    if (Math.hypot(dx, dy) > MOVE_CANCEL_PX) {
      clearTimer();
      startPosRef.current = null;
    }
  };

  const handlePointerUp = () => {
    const wasLongPress = longPressFiredRef.current;
    const hadStart = startPosRef.current !== null;
    clearTimer();
    startPosRef.current = null;
    if (!wasLongPress && hadStart) {
      onTap(client);
    }
  };

  const handlePointerCancel = () => {
    clearTimer();
    startPosRef.current = null;
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onTap(client);
    }
  };

  const hasPhoto = Boolean(client.photoDataUrl) && !photoError;
  const surfaceClass = getSurfaceClass(client.id);

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`Cliente ${client.name}. ${
        balanceCents > 0 ? `Debe ${formatSoles(balanceCents)}.` : 'Al día.'
      } Toca para abrir o mantén pulsado para dictar fiado.`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerCancel}
      onPointerCancel={handlePointerCancel}
      onKeyDown={handleKeyDown}
      onContextMenu={(e) => e.preventDefault()}
      className={`group relative rounded-3xl overflow-hidden border transition select-none touch-manipulation cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0D6E52] ${
        isVoiceContextActive
          ? 'border-[#0D6E52] ring-2 ring-[#0D6E52]/30 bg-white'
          : isPressing
            ? 'border-[#0D6E52] scale-[0.97] bg-white'
            : 'border-[#E5E7EB] bg-white hover:border-[#D1D5DB]'
      }`}
    >
      {/* Desktop / Quick Contextual Mic Button (stops propagation) */}
      <button
        type="button"
        aria-label={`Fiar por voz a ${client.name}`}
        title={`Hablar sobre ${client.name}`}
        onPointerDown={(e) => e.stopPropagation()}
        onPointerUp={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          onLongPressVoice(client);
        }}
        className={`absolute top-2.5 right-2.5 z-10 w-9 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
          isVoiceContextActive
            ? 'bg-[#0D6E52] text-white'
            : 'bg-white/90 text-[#4B5563] border border-[#E5E7EB] hover:bg-[#0D6E52] hover:text-white hover:border-[#0D6E52] md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100'
        }`}
      >
        <Mic className="w-4 h-4" />
      </button>

      {hasPhoto ? (
        <div className="flex flex-col h-full">
          <div className="aspect-square w-full bg-[#F1F3F5] overflow-hidden">
            <img
              src={client.photoDataUrl!}
              alt={client.name}
              referrerPolicy="no-referrer"
              onError={() => setPhotoError(true)}
              draggable={false}
              className="w-full h-full object-cover pointer-events-none"
            />
          </div>
          <div className="p-3.5 sm:p-4 flex items-baseline justify-between gap-2 bg-white">
            <p className="font-display text-base sm:text-lg font-semibold text-[#111827] truncate">
              {client.name}
            </p>
            {balanceCents > 0 && (
              <span className="text-xs sm:text-sm font-semibold text-[#B45309] tabular-nums shrink-0">
                {formatSoles(balanceCents)}
              </span>
            )}
          </div>
        </div>
      ) : (
        /* No photo: show ONLY their large name on a clean high-contrast typographic avatar */
        <div
          className={`aspect-square w-full p-5 flex items-center justify-center text-center ${surfaceClass}`}
        >
          <span className="font-display text-2xl sm:text-3xl font-bold tracking-tight leading-tight break-words line-clamp-3">
            {client.name}
          </span>
        </div>
      )}

      {/* Subtle long-press active progress cue */}
      {isPressing && (
        <div
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-1 bg-[#0D6E52] transition-opacity"
        />
      )}
    </div>
  );
};
