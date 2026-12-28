import React, { useEffect, useState } from 'react';
import { SEED_ACCOUNT_CONFIG } from '../config/plans';
import { repository } from '../repositories/LocalStorageRepository';
import { fetchSeedPasswordStatus, verifyServerSeedPassword } from '../services/authService';
import type { SessionState } from '../types/domain';
import { generateSalt, hashSecret, verifySecret } from '../utils/security';

interface AuthViewProps {
  onAuthenticated: (session: SessionState) => void;
}

export const AuthView: React.FC<AuthViewProps> = ({ onAuthenticated }) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [identifier, setIdentifier] = useState(SEED_ACCOUNT_CONFIG.email);
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [hasServerSeedPassword, setHasServerSeedPassword] = useState(false);
  const [seedNeedsLocalSetup, setSeedNeedsLocalSetup] = useState(false);

  useEffect(() => {
    void fetchSeedPasswordStatus().then((res) =>
      setHasServerSeedPassword(res.hasServerSeedPassword)
    );
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const user = repository.findUserByEmailOrUsername(identifier);
      if (!user) {
        setError('No encontramos una cuenta con ese correo o usuario.');
        return;
      }

      if (user.isSeedAccount) {
        // First check if user already defined a local password
        if (user.passwordHash && user.passwordSalt) {
          const ok = await verifySecret(password, user.passwordSalt, user.passwordHash);
          if (ok) {
            onAuthenticated({ userId: user.id, businessId: user.businessId });
            return;
          }
        }
        // Check server-configured ADMIN_SEED_PASSWORD if available
        if (hasServerSeedPassword) {
          const ok = await verifyServerSeedPassword(password);
          if (ok) {
            onAuthenticated({ userId: user.id, businessId: user.businessId });
            return;
          }
          setError('Contraseña incorrecta.');
          return;
        }
        // No server seed password and no local password set yet -> set local password on first login
        if (!user.passwordHash) {
          if (password.length < 6) {
            setSeedNeedsLocalSetup(true);
            setError('Define una clave local de al menos 6 caracteres para esta cuenta.');
            return;
          }
          const salt = generateSalt();
          const hash = await hashSecret(password, salt);
          repository.updateUserPassword(user.id, hash, salt);
          onAuthenticated({ userId: user.id, businessId: user.businessId });
          return;
        }

        setError('Contraseña incorrecta.');
        return;
      }

      const valid = await verifySecret(password, user.passwordSalt, user.passwordHash);
      if (!valid) {
        setError('Contraseña incorrecta.');
        return;
      }
      onAuthenticated({ userId: user.id, businessId: user.businessId });
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!identifier.includes('@')) {
      setError('Ingresa un correo electrónico válido.');
      return;
    }
    if (!username.trim()) {
      setError('Ingresa un nombre de usuario.');
      return;
    }
    if (password.length < 6) {
      setError('La contraseña debe tener al menos 6 caracteres.');
      return;
    }
    setLoading(true);
    try {
      const salt = generateSalt();
      const hash = await hashSecret(password, salt);
      const workspace = repository.createAccount({
        email: identifier,
        username,
        businessName: businessName || username,
        passwordHash: hash,
        passwordSalt: salt,
        plan: 'FREE',
      });
      onAuthenticated({ userId: workspace.user.id, businessId: workspace.business.id });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo crear la cuenta.');
    } finally {
      setLoading(false);
    }
  };

  const handleQuickSeedEnter = () => {
    const user = repository.findUserByEmailOrUsername(SEED_ACCOUNT_CONFIG.email);
    if (!user) return;
    if (!user.passwordHash && !hasServerSeedPassword) {
      onAuthenticated({ userId: user.id, businessId: user.businessId });
      return;
    }
    setIdentifier(SEED_ACCOUNT_CONFIG.email);
  };

  const seedUser = repository.findUserByEmailOrUsername(SEED_ACCOUNT_CONFIG.email);
  const canQuickEnterSeed = Boolean(seedUser && !seedUser.passwordHash && !hasServerSeedPassword);

  return (
    <div className="min-h-screen bg-[#F8F9FA] flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-3xl bg-white border border-[#E5E7EB] p-7 sm:p-8 space-y-6">
        <div className="flex items-center gap-3">
          <img src="/icon.svg" alt="Casero" className="w-10 h-10 rounded-xl" />
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-[#111827] leading-none">
              Casero
            </h1>
            <p className="text-xs text-[#6B7280] mt-1">Control de fiados por voz</p>
          </div>
        </div>

        <div className="inline-flex items-center p-1 rounded-xl bg-[#ECEEF1] w-full">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError('');
            }}
            className={`flex-1 py-2 rounded-lg text-xs font-semibold min-h-[38px] cursor-pointer transition-colors ${
              mode === 'login' ? 'bg-white text-[#111827] shadow-xs' : 'text-[#4B5563]'
            }`}
          >
            Iniciar sesión
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setIdentifier('');
              setPassword('');
              setError('');
            }}
            className={`flex-1 py-2 rounded-lg text-xs font-semibold min-h-[38px] cursor-pointer transition-colors ${
              mode === 'register' ? 'bg-white text-[#111827] shadow-xs' : 'text-[#4B5563]'
            }`}
          >
            Crear cuenta (Gratis)
          </button>
        </div>

        {mode === 'login' ? (
          <form onSubmit={(e) => void handleLogin(e)} className="space-y-4">
            <div>
              <label htmlFor="auth-id" className="block text-xs font-medium text-[#4B5563] mb-1.5">
                Correo o usuario
              </label>
              <input
                id="auth-id"
                type="text"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="acaedric@gmail.com"
                className="w-full rounded-xl border border-[#E5E7EB] px-3.5 py-2.5 text-sm min-h-[46px] focus:outline-none focus:border-[#0D6E52]"
              />
            </div>

            <div>
              <label htmlFor="auth-pass" className="block text-xs font-medium text-[#4B5563] mb-1.5">
                {seedNeedsLocalSetup ? 'Define tu clave local' : 'Contraseña'}
              </label>
              <input
                id="auth-pass"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-[#E5E7EB] px-3.5 py-2.5 text-sm min-h-[46px] focus:outline-none focus:border-[#0D6E52]"
              />
            </div>

            {error && <p className="text-xs font-medium text-[#B91C1C]">{error}</p>}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-2xl bg-[#0D6E52] text-white min-h-[50px] text-sm font-semibold hover:bg-[#0A5942] disabled:opacity-50 cursor-pointer"
            >
              {loading ? 'Verificando...' : 'Entrar'}
            </button>

            {canQuickEnterSeed && (
              <button
                type="button"
                onClick={handleQuickSeedEnter}
                className="w-full rounded-2xl border border-[#E5E7EB] bg-[#F8F9FA] text-[#111827] min-h-[46px] text-xs font-medium hover:bg-[#F1F3F5] cursor-pointer"
              >
                Continuar con {SEED_ACCOUNT_CONFIG.username} (sin clave local aún)
              </button>
            )}
          </form>
        ) : (
          <form onSubmit={(e) => void handleRegister(e)} className="space-y-4">
            <div>
              <label htmlFor="reg-email" className="block text-xs font-medium text-[#4B5563] mb-1.5">
                Correo electrónico
              </label>
              <input
                id="reg-email"
                type="email"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="tu@correo.com"
                className="w-full rounded-xl border border-[#E5E7EB] px-3.5 py-2.5 text-sm min-h-[46px] focus:outline-none focus:border-[#0D6E52]"
              />
            </div>
            <div>
              <label htmlFor="reg-user" className="block text-xs font-medium text-[#4B5563] mb-1.5">
                Usuario
              </label>
              <input
                id="reg-user"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="MiBodega"
                className="w-full rounded-xl border border-[#E5E7EB] px-3.5 py-2.5 text-sm min-h-[46px] focus:outline-none focus:border-[#0D6E52]"
              />
            </div>
            <div>
              <label htmlFor="reg-biz" className="block text-xs font-medium text-[#4B5563] mb-1.5">
                Nombre del negocio
              </label>
              <input
                id="reg-biz"
                type="text"
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                placeholder="Bodega San José"
                className="w-full rounded-xl border border-[#E5E7EB] px-3.5 py-2.5 text-sm min-h-[46px] focus:outline-none focus:border-[#0D6E52]"
              />
            </div>
            <div>
              <label htmlFor="reg-pass" className="block text-xs font-medium text-[#4B5563] mb-1.5">
                Contraseña (mín. 6 caracteres)
              </label>
              <input
                id="reg-pass"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-[#E5E7EB] px-3.5 py-2.5 text-sm min-h-[46px] focus:outline-none focus:border-[#0D6E52]"
              />
            </div>

            {error && <p className="text-xs font-medium text-[#B91C1C]">{error}</p>}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-2xl bg-[#111827] text-white min-h-[50px] text-sm font-semibold hover:bg-[#1F2937] disabled:opacity-50 cursor-pointer"
            >
              Crear cuenta en Plan Gratuito
            </button>
          </form>
        )}

        <p className="text-xs text-[#6B7280] leading-relaxed">
          Almacenamiento local en este dispositivo. Las contraseñas se guardan únicamente como hash seguro y nunca en texto plano.
        </p>
      </div>
    </div>
  );
};
