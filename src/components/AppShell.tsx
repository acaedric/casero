import React from 'react';
import {
  ArrowLeftRight,
  ChevronDown,
  Ear,
  Home,
  Mic,
  MicOff,
  Store,
  UserCheck,
  Users,
} from 'lucide-react';
import { PLAN_CONFIGS } from '../config/plans';
import { WAKE_WORD_DISPLAY } from '../config/voiceAgent';
import type { AppView, Business, Seller } from '../types/domain';
import { OfflineBanner } from './OfflineBanner';

interface AppShellProps {
  currentView: AppView;
  onNavigate: (view: AppView) => void;
  business: Business;
  activeSeller: Seller | undefined;
  sellers: Seller[];
  onRequestSwitchSeller: (sellerId: string) => void;
  isActiveVoiceMode: boolean;
  isWakeArmed: boolean;
  isDirectListening: boolean;
  onToggleActiveVoice: () => void;
  onOpenVoiceMic: () => void;
  hideFloatingMic?: boolean;
  children: React.ReactNode;
}

const NAV_ITEMS: { id: AppView; label: string; shortLabel: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'home', label: 'Inicio / Voz', shortLabel: 'Inicio', icon: Home },
  { id: 'clients', label: 'Clientes', shortLabel: 'Clientes', icon: Users },
  { id: 'movements', label: 'Movimientos', shortLabel: 'Movim.', icon: ArrowLeftRight },
  { id: 'sellers', label: 'Vendedores', shortLabel: 'Equipo', icon: UserCheck },
  { id: 'profile', label: 'Perfil / Plan', shortLabel: 'Perfil', icon: Store },
];

export const AppShell: React.FC<AppShellProps> = ({
  currentView,
  onNavigate,
  business,
  activeSeller,
  sellers,
  onRequestSwitchSeller,
  isActiveVoiceMode,
  isWakeArmed,
  isDirectListening,
  onToggleActiveVoice,
  onOpenVoiceMic,
  hideFloatingMic = false,
  children,
}) => {
  const plan = PLAN_CONFIGS[business.plan];

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-[#111827] flex flex-col md:flex-row">
      {/* Desktop / Tablet Compact Sidebar */}
      <aside className="hidden md:flex md:w-60 lg:w-64 md:flex-col md:fixed md:inset-y-0 bg-white border-r border-[#E5E7EB] z-30">
        <div className="px-6 pt-6 pb-5 flex items-center gap-3">
          <img
            src={`${import.meta.env.BASE_URL}icon.svg`}
            alt={WAKE_WORD_DISPLAY}
            className="w-8 h-8 rounded-lg shrink-0"
          />
          <div className="min-w-0">
            <span className="font-display text-lg font-bold tracking-tight text-[#111827] block leading-none truncate">
              {WAKE_WORD_DISPLAY}
            </span>
            <span className="text-xs text-[#6B7280] block mt-1 truncate">
              {business.name} · {plan.shortLabel}
            </span>
          </div>
        </div>

        {/* Active Seller Selector */}
        <div className="px-4 pb-4">
          <label htmlFor="desktop-seller-select" className="block text-xs text-[#6B7280] px-2 mb-1">
            Atiende ahora
          </label>
          <div className="relative">
            <select
              id="desktop-seller-select"
              value={activeSeller?.id ?? ''}
              onChange={(e) => onRequestSwitchSeller(e.target.value)}
              className="w-full appearance-none rounded-xl border border-[#E5E7EB] bg-[#F8F9FA] pl-3.5 pr-9 py-2.5 text-sm font-medium text-[#111827] focus:outline-none focus:border-[#0D6E52] transition-colors cursor-pointer min-h-[44px]"
            >
              {sellers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                  {s.hasPin ? ' (PIN)' : ''}
                </option>
              ))}
            </select>
            <ChevronDown className="w-4 h-4 text-[#6B7280] pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
          </div>
        </div>

        {/* Navigation Links */}
        <nav aria-label="Navegación principal" className="flex-1 px-3 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = currentView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors min-h-[44px] whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#EBF5F1] text-[#0D6E52]'
                    : 'text-[#4B5563] hover:bg-[#F1F3F5] hover:text-[#111827]'
                }`}
              >
                <Icon className="w-[18px] h-[18px] shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Bottom Sidebar Active Listening Toggle */}
        <div className="p-4 border-t border-[#ECEEF1]">
          <button
            type="button"
            onClick={onToggleActiveVoice}
            aria-pressed={isActiveVoiceMode}
            className={`w-full flex items-center justify-between gap-2 px-3.5 py-3 rounded-xl border text-left transition-colors min-h-[48px] cursor-pointer ${
              isActiveVoiceMode
                ? 'border-[#0D6E52] bg-[#0D6E52] text-white'
                : 'border-[#E5E7EB] bg-white text-[#111827] hover:bg-[#F1F3F5]'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              {isActiveVoiceMode ? (
                <Ear className="w-4 h-4 shrink-0" />
              ) : (
                <MicOff className="w-4 h-4 shrink-0 text-[#6B7280]" />
              )}
              <span className="text-xs font-medium leading-tight truncate">
                {isWakeArmed
                  ? 'Te escucho...'
                  : isActiveVoiceMode
                    ? 'Escucha activa'
                    : `Activar "${WAKE_WORD_DISPLAY}"`}
              </span>
            </span>
            <span
              className={`text-xs font-medium shrink-0 ${
                isActiveVoiceMode ? 'text-white/90' : 'text-[#6B7280]'
              }`}
            >
              {isActiveVoiceMode ? 'Sí' : 'No'}
            </span>
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 md:pl-60 lg:pl-64 flex flex-col min-w-0">
        <OfflineBanner />

        {/* Mobile Non-Sticky Compact Top Header (keeps mobile sticky surface <= 10%) */}
        <header className="md:hidden flex items-center justify-between gap-3 px-4 pt-4 pb-2">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="flex items-center gap-2.5 min-w-0 cursor-pointer"
          >
            <img src={`${import.meta.env.BASE_URL}icon.svg`} alt={WAKE_WORD_DISPLAY} className="w-7 h-7 rounded-lg shrink-0" />
            <span className="font-display text-base font-bold tracking-tight text-[#111827] truncate">
              {business.name}
            </span>
          </button>

          <div className="relative shrink-0">
            <select
              aria-label="Vendedor activo"
              value={activeSeller?.id ?? ''}
              onChange={(e) => onRequestSwitchSeller(e.target.value)}
              className="appearance-none rounded-lg border border-[#E5E7EB] bg-white pl-3 pr-7 py-1.5 text-xs font-medium text-[#111827] min-h-[36px] max-w-[140px] truncate cursor-pointer focus:outline-none focus:border-[#0D6E52]"
            >
              {sellers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-[#6B7280] pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
          </div>
        </header>

        {/* Scrollable Content Area */}
        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-10 pt-3 md:pt-8 pb-28 md:pb-12">
          {children}
        </main>
      </div>

      {/* Floating Large Microphone Button (always accessible) */}
      {!hideFloatingMic && (
        <button
          type="button"
          onClick={onOpenVoiceMic}
          aria-label={`Hablar con ${WAKE_WORD_DISPLAY}`}
          className={`fixed z-40 right-4 bottom-20 md:right-8 md:bottom-8 w-14 h-14 md:w-16 md:h-16 rounded-full flex items-center justify-center shadow-lg transition-transform active:scale-95 cursor-pointer ${
            isDirectListening || isWakeArmed
              ? 'bg-[#B45309] text-white ring-4 ring-[#B45309]/25'
              : 'bg-[#0D6E52] text-white hover:bg-[#0A5942]'
          }`}
        >
          <Mic className="w-6 h-6 md:w-7 md:h-7" />
        </button>
      )}

      {/* Mobile Fixed Bottom Navigation Bar (h-16 = 64px, <= 10% of mobile viewport) */}
      <nav
        aria-label="Navegación inferior"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-[#E5E7EB] pb-safe"
      >
        <div className="grid grid-cols-5 h-16">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = currentView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`flex flex-col items-center justify-center gap-1 min-h-[44px] transition-colors cursor-pointer ${
                  active ? 'text-[#0D6E52]' : 'text-[#6B7280]'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[11px] font-medium leading-none tracking-tight">
                  {item.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};
