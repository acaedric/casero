import React, { useEffect, useState } from 'react';
import { Check, Download, LogOut, RotateCcw } from 'lucide-react';
import { PLAN_CONFIGS } from '../config/plans';
import { WAKE_WORD_DISPLAY } from '../config/voiceAgent';
import { fetchSeedPasswordStatus } from '../services/authService';
import type { Business, Client, PlanTier, Seller, Transaction, UserAccount } from '../types/domain';
import { exportTransactionsToCsv } from '../utils/csv';
import { generateSalt, hashSecret } from '../utils/security';
import { PWAInstallButton } from './PWAInstallButton';

interface ProfileViewProps {
  user: UserAccount;
  business: Business;
  clients: Client[];
  sellers: Seller[];
  transactions: Transaction[];
  isWakeLockSupported: boolean;
  onUpdateBusiness: (patch: Partial<Omit<Business, 'id' | 'createdAt'>>) => void;
  onChangePlan: (plan: PlanTier) => void;
  onUpdatePassword: (passwordHash: string, passwordSalt: string) => void;
  onExportJson: () => void;
  onResetDemo: () => void;
  onSignOut: () => void;
  driveBackupSlot?: React.ReactNode;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  user,
  business,
  clients,
  sellers,
  transactions,
  onUpdateBusiness,
  onChangePlan,
  onUpdatePassword,
  onExportJson,
  onResetDemo,
  onSignOut,
  driveBackupSlot,
}) => {
  const [name, setName] = useState(business.name);
  const [ownerFullName, setOwnerFullName] = useState(business.ownerFullName);
  const [address, setAddress] = useState(business.address);
  const [phone, setPhone] = useState(business.phone);
  const [ruc, setRuc] = useState(business.ruc);
  const [profileSaved, setProfileSaved] = useState(false);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordMsg, setPasswordMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [hasServerSeedPassword, setHasServerSeedPassword] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    setName(business.name);
    setOwnerFullName(business.ownerFullName);
    setAddress(business.address);
    setPhone(business.phone);
    setRuc(business.ruc);
  }, [business]);

  useEffect(() => {
    if (user.isSeedAccount) {
      void fetchSeedPasswordStatus().then((res) =>
        setHasServerSeedPassword(res.hasServerSeedPassword)
      );
    }
  }, [user.isSeedAccount]);

  const currentPlan = PLAN_CONFIGS[business.plan];

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    const isComplete = Boolean(name.trim() && address.trim() && phone.trim());
    onUpdateBusiness({
      name: name.trim() || business.name,
      ownerFullName: ownerFullName.trim(),
      address: address.trim(),
      phone: phone.trim(),
      ruc: ruc.trim(),
      profileComplete: isComplete,
    });
    setProfileSaved(true);
    window.setTimeout(() => setProfileSaved(false), 3000);
  };

  const handleSavePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 6) {
      setPasswordMsg({ type: 'err', text: 'La contraseña debe tener al menos 6 caracteres.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordMsg({ type: 'err', text: 'Las contraseñas no coinciden.' });
      return;
    }
    const salt = generateSalt();
    const hash = await hashSecret(newPassword, salt);
    onUpdatePassword(hash, salt);
    setNewPassword('');
    setConfirmPassword('');
    setPasswordMsg({ type: 'ok', text: 'Clave local actualizada de forma segura.' });
  };

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#111827]">
            Perfil y plan
          </h1>
          <p className="text-sm text-[#6B7280] mt-1">
            {user.username}
            <span className="mx-2" aria-hidden="true">·</span>
            {user.email}
            <span className="mx-2" aria-hidden="true">·</span>
            <strong className="font-semibold text-[#0D6E52]">{currentPlan.name}</strong>
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <PWAInstallButton />
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-2 rounded-xl border border-[#E5E7EB] bg-white px-4 py-2.5 text-sm font-medium text-[#111827] hover:bg-[#F1F3F5] min-h-[44px] cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Cerrar sesión</span>
          </button>
        </div>
      </div>

      {/* Business Profile Form */}
      <form
        onSubmit={handleSaveProfile}
        className="rounded-3xl bg-white border border-[#E5E7EB] p-6 sm:p-8 space-y-5"
      >
        <div>
          <h2 className="font-display text-lg font-semibold text-[#111827]">
            Configuración del negocio
          </h2>
          <p className="text-sm text-[#6B7280] mt-0.5">
            {business.profileComplete
              ? 'Tus datos básicos están completos.'
              : 'Completa nombre, dirección y teléfono para marcar tu perfil como completo.'}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="biz-name" className="block text-xs font-medium text-[#4B5563] mb-1.5">
              Nombre del negocio
            </label>
            <input
              id="biz-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej. Bodega Mily"
              className="w-full rounded-xl border border-[#E5E7EB] px-3.5 py-2.5 text-sm min-h-[44px] focus:outline-none focus:border-[#0D6E52]"
            />
          </div>

          <div>
            <label htmlFor="biz-owner" className="block text-xs font-medium text-[#4B5563] mb-1.5">
              Nombre del dueño / responsable
            </label>
            <input
              id="biz-owner"
              type="text"
              value={ownerFullName}
              onChange={(e) => setOwnerFullName(e.target.value)}
              placeholder="Ej. Milagros Quispe"
              className="w-full rounded-xl border border-[#E5E7EB] px-3.5 py-2.5 text-sm min-h-[44px] focus:outline-none focus:border-[#0D6E52]"
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="biz-address" className="block text-xs font-medium text-[#4B5563] mb-1.5">
              Dirección
            </label>
            <input
              id="biz-address"
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Ej. Av. Los Próceres 320, Lima"
              className="w-full rounded-xl border border-[#E5E7EB] px-3.5 py-2.5 text-sm min-h-[44px] focus:outline-none focus:border-[#0D6E52]"
            />
          </div>

          <div>
            <label htmlFor="biz-phone" className="block text-xs font-medium text-[#4B5563] mb-1.5">
              Teléfono / celular
            </label>
            <input
              id="biz-phone"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Ej. 999 888 777"
              className="w-full rounded-xl border border-[#E5E7EB] px-3.5 py-2.5 text-sm min-h-[44px] tabular-nums focus:outline-none focus:border-[#0D6E52]"
            />
          </div>

          <div>
            <label htmlFor="biz-ruc" className="block text-xs font-medium text-[#4B5563] mb-1.5">
              RUC (opcional)
            </label>
            <input
              id="biz-ruc"
              type="text"
              inputMode="numeric"
              maxLength={11}
              value={ruc}
              onChange={(e) => setRuc(e.target.value.replace(/\D/g, '').slice(0, 11))}
              placeholder="11 dígitos"
              className="w-full rounded-xl border border-[#E5E7EB] px-3.5 py-2.5 text-sm min-h-[44px] tabular-nums focus:outline-none focus:border-[#0D6E52]"
            />
          </div>
        </div>

        <div className="flex items-center gap-4 pt-1">
          <button
            type="submit"
            className="rounded-xl bg-[#0D6E52] text-white px-5 py-2.5 text-sm font-medium hover:bg-[#0A5942] min-h-[44px] cursor-pointer"
          >
            Guardar perfil
          </button>
          {profileSaved && (
            <span className="text-xs font-medium text-[#0D6E52]">Cambios guardados.</span>
          )}
        </div>
      </form>

      {/* Plan Comparison */}
      <section className="rounded-3xl bg-white border border-[#E5E7EB] p-6 sm:p-8 space-y-5">
        <div>
          <h2 className="font-display text-lg font-semibold text-[#111827]">
            Plan de suscripción
          </h2>
          <p className="text-sm text-[#6B7280] mt-0.5">
            Cambio de plan simulado para probar límites en este MVP. Listo para conectar a pasarela real en Fase 2.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {(['FREE', 'PRO'] as PlanTier[]).map((tier) => {
            const cfg = PLAN_CONFIGS[tier];
            const isCurrent = business.plan === tier;
            return (
              <div
                key={tier}
                className={`rounded-2xl border p-5 flex flex-col justify-between gap-5 ${
                  isCurrent ? 'border-[#0D6E52] bg-[#EBF5F1]/40' : 'border-[#E5E7EB] bg-white'
                }`}
              >
                <div>
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="font-display text-base font-semibold text-[#111827]">
                      {cfg.name}
                    </h3>
                    <span className="text-sm font-bold text-[#111827] tabular-nums">
                      {cfg.monthlyPriceSoles === 0
                        ? 'S/ 0 / mes'
                        : `S/ ${cfg.monthlyPriceSoles.toFixed(2)} / mes`}
                    </span>
                  </div>
                  <p className="text-xs text-[#6B7280] mt-1">{cfg.description}</p>
                  <ul className="mt-4 space-y-2 text-xs sm:text-sm text-[#4B5563]">
                    {cfg.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2">
                        <Check className="w-4 h-4 text-[#0D6E52] shrink-0 mt-0.5" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {isCurrent ? (
                  <span className="text-xs font-semibold text-[#0D6E52]">Plan activo</span>
                ) : (
                  <button
                    type="button"
                    onClick={() => onChangePlan(tier)}
                    className={`w-full rounded-xl min-h-[44px] text-sm font-medium transition-colors cursor-pointer ${
                      tier === 'PRO'
                        ? 'bg-[#0D6E52] text-white hover:bg-[#0A5942]'
                        : 'border border-[#E5E7EB] bg-white text-[#111827] hover:bg-[#F1F3F5]'
                    }`}
                  >
                    {tier === 'PRO' ? 'Cambiar a Pro (simulado)' : 'Cambiar a Gratuito'}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Google Drive Daily Backup (Pro-exclusive card) */}
      {driveBackupSlot}

      {/* Voice Settings & Honest Note */}
      <section className="rounded-3xl bg-white border border-[#E5E7EB] p-6 sm:p-8 space-y-4">
        <h2 className="font-display text-lg font-semibold text-[#111827]">Ajustes de voz</h2>
        <div className="space-y-3">
          <label className="flex items-center justify-between gap-4 py-1 cursor-pointer">
            <span className="text-sm text-[#111827]">Sonidos de confirmación y respuestas breves</span>
            <input
              type="checkbox"
              checked={business.soundEnabled}
              onChange={(e) => onUpdateBusiness({ soundEnabled: e.target.checked })}
              className="w-5 h-5 accent-[#0D6E52] cursor-pointer"
            />
          </label>
          <label className="flex items-center justify-between gap-4 py-1 cursor-pointer">
            <span className="text-sm text-[#111827]">Vibración al iniciar escucha y al registrar</span>
            <input
              type="checkbox"
              checked={business.hapticsEnabled}
              onChange={(e) => onUpdateBusiness({ hapticsEnabled: e.target.checked })}
              className="w-5 h-5 accent-[#0D6E52] cursor-pointer"
            />
          </label>
        </div>
        <p className="text-xs text-[#6B7280] leading-relaxed pt-3 border-t border-[#ECEEF1]">
          El modo «Escucha activa ({WAKE_WORD_DISPLAY})» funciona únicamente con la aplicación abierta en primer plano (no escucha en segundo plano con la pantalla apagada). Al activarlo, la app solicita mantener la pantalla encendida en el mostrador.
        </p>
      </section>

      {/* Local Security */}
      <form
        onSubmit={(e) => void handleSavePassword(e)}
        className="rounded-3xl bg-white border border-[#E5E7EB] p-6 sm:p-8 space-y-4"
      >
        <div>
          <h2 className="font-display text-lg font-semibold text-[#111827]">
            Seguridad y acceso local
          </h2>
          <p className="text-sm text-[#6B7280] mt-0.5">
            {user.isSeedAccount && hasServerSeedPassword
              ? 'La clave inicial de esta cuenta está verificada desde la variable de entorno del servidor.'
              : user.passwordHash
                ? 'Tu contraseña se guarda únicamente como hash seguro en este navegador.'
                : 'Aún no has definido una contraseña local para volver a iniciar sesión.'}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <input
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="Nueva contraseña (mín. 6 caracteres)"
            aria-label="Nueva contraseña"
            className="w-full rounded-xl border border-[#E5E7EB] px-3.5 py-2.5 text-sm min-h-[44px] focus:outline-none focus:border-[#0D6E52]"
          />
          <input
            type="password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Confirmar contraseña"
            aria-label="Confirmar contraseña"
            className="w-full rounded-xl border border-[#E5E7EB] px-3.5 py-2.5 text-sm min-h-[44px] focus:outline-none focus:border-[#0D6E52]"
          />
        </div>
        {passwordMsg && (
          <p className={`text-xs font-medium ${passwordMsg.type === 'ok' ? 'text-[#0D6E52]' : 'text-[#B91C1C]'}`}>
            {passwordMsg.text}
          </p>
        )}
        <button
          type="submit"
          className="rounded-xl bg-[#111827] text-white px-5 py-2.5 text-sm font-medium min-h-[44px] cursor-pointer"
        >
          Guardar contraseña local
        </button>
      </form>

      {/* Data & Backup */}
      <section className="rounded-3xl bg-white border border-[#E5E7EB] p-6 sm:p-8 space-y-4">
        <h2 className="font-display text-lg font-semibold text-[#111827]">
          Datos y respaldo local
        </h2>
        <p className="text-sm text-[#6B7280]">
          Todos tus clientes y movimientos se almacenan localmente en este dispositivo ({clients.length} clientes · {transactions.length} registros).
        </p>
        <div className="flex flex-wrap items-center gap-3">
          {currentPlan.canExportCsv && (
            <button
              type="button"
              onClick={() => exportTransactionsToCsv(business.name, transactions, clients, sellers)}
              className="inline-flex items-center gap-2 rounded-xl border border-[#E5E7EB] bg-white px-4 py-2.5 text-sm font-medium text-[#111827] hover:bg-[#F1F3F5] min-h-[44px] cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Exportar CSV</span>
            </button>
          )}
          <button
            type="button"
            onClick={onExportJson}
            className="inline-flex items-center gap-2 rounded-xl border border-[#E5E7EB] bg-white px-4 py-2.5 text-sm font-medium text-[#111827] hover:bg-[#F1F3F5] min-h-[44px] cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Respaldo JSON</span>
          </button>

          {confirmReset ? (
            <div className="inline-flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onResetDemo();
                  setConfirmReset(false);
                }}
                className="rounded-xl bg-[#B91C1C] text-white px-4 py-2.5 text-sm font-medium min-h-[44px] cursor-pointer"
              >
                Sí, restablecer datos
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="rounded-xl bg-[#F1F3F5] text-[#4B5563] px-4 py-2.5 text-sm font-medium min-h-[44px] cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium text-[#B91C1C] hover:bg-[#FEE2E2]/60 min-h-[44px] cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Restablecer datos iniciales</span>
            </button>
          )}
        </div>
      </section>
    </div>
  );
};
