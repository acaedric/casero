import type { PlanTier } from '../types/domain';

export interface PlanConfig {
  id: PlanTier;
  name: string;
  shortLabel: string;
  monthlyPriceSoles: number;
  maxClients: number | null; // null = unlimited
  maxSellers: number | null; // null = unlimited
  canExportCsv: boolean;
  canDriveBackup: boolean;
  hasVoiceCalibration: boolean;
  cloudSyncReady: boolean;
  historyDaysLabel: string;
  description: string;
  features: string[];
}

export const PLAN_CONFIGS: Record<PlanTier, PlanConfig> = {
  FREE: {
    id: 'FREE',
    name: 'Plan Gratuito',
    shortLabel: 'Gratuito',
    monthlyPriceSoles: 0,
    maxClients: 15,
    maxSellers: 1,
    canExportCsv: false,
    canDriveBackup: false,
    hasVoiceCalibration: false,
    cloudSyncReady: false,
    historyDaysLabel: 'Historial local básico',
    description: 'Ideal para empezar a llevar el cuaderno de fiados desde un solo celular.',
    features: [
      'Hasta 15 clientes registrados',
      '1 vendedor activo',
      'Registro de fiados y pagos por voz o táctil',
      'Almacenamiento local sin conexión',
    ],
  },
  PRO: {
    id: 'PRO',
    name: 'Plan Pro',
    shortLabel: 'Pro',
    monthlyPriceSoles: 19.9,
    maxClients: null,
    maxSellers: null,
    canExportCsv: true,
    canDriveBackup: true,
    hasVoiceCalibration: true,
    cloudSyncReady: true,
    historyDaysLabel: 'Historial completo, exportación CSV y Google Drive',
    description: 'Para bodegas y puestos con alto movimiento y varios vendedores en mostrador.',
    features: [
      'Clientes ilimitados',
      'Múltiples vendedores con PIN opcional',
      'Calibración vocal ligera y glosario por vendedor',
      'Respaldo diario automático en Google Drive',
      'Exportación CSV y respaldo completo',
    ],
  },
};

export const SEED_ACCOUNT_CONFIG = {
  email: 'acaedric@gmail.com',
  username: 'BodegaMily',
  defaultBusinessName: 'Bodega Mily',
  initialPlan: 'PRO' as PlanTier,
};
