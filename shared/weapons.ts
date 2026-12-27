import type {
  FinishType,
  GripType,
  LoadoutConfig,
  MagType,
  OpticType,
  TargetColorKey,
  WeaponId,
} from './types.ts';

export interface WeaponDefinition {
  id: WeaponId;
  name: string;
  category: string;
  description: string;
  damage: number;
  headshotMult: number;
  rpm: number;
  magSize: number;
  startingMags: number;
  reloadMs: number;
  accuracy: number;
  pellets: number;
  autoFire: boolean;
}

export const WEAPON_CATALOG: Record<WeaponId, WeaponDefinition> = {
  rattler: {
    id: 'rattler',
    name: 'Rattler M4',
    category: 'Súng trường',
    description: 'Cân bằng toàn diện, độ giật dễ kiểm soát, phù hợp cả trong nhà lẫn hành lang.',
    damage: 38,
    headshotMult: 1.5,
    rpm: 520,
    magSize: 24,
    startingMags: 3,
    reloadMs: 1450,
    accuracy: 82,
    pellets: 1,
    autoFire: true,
  },
  gepard: {
    id: 'gepard',
    name: 'Gepard SMG',
    category: 'Tiểu liên',
    description: 'Xả đạn cực nhanh, cơ động cận chiến và dễ áp sát trong phòng hẹp.',
    damage: 24,
    headshotMult: 1.4,
    rpm: 780,
    magSize: 32,
    startingMags: 3,
    reloadMs: 1200,
    accuracy: 74,
    pellets: 1,
    autoFire: true,
  },
  squall: {
    id: 'squall',
    name: 'Squall 12',
    category: 'Shotgun',
    description: 'Sát thương tầm gần hủy diệt, một phát trúng tâm gây áp lực lớn.',
    damage: 98,
    headshotMult: 1.35,
    rpm: 95,
    magSize: 8,
    startingMags: 4,
    reloadMs: 1750,
    accuracy: 58,
    pellets: 5,
    autoFire: false,
  },
  osprey: {
    id: 'osprey',
    name: 'Osprey DMR',
    category: 'Bắn tỉa',
    description: 'Chính xác tuyệt đối tầm xa, hệ số chí mạng vào đầu rất cao.',
    damage: 86,
    headshotMult: 1.9,
    rpm: 145,
    magSize: 10,
    startingMags: 3,
    reloadMs: 1650,
    accuracy: 95,
    pellets: 1,
    autoFire: false,
  },
};

export const WEAPON_LIST: WeaponDefinition[] = [
  WEAPON_CATALOG.rattler,
  WEAPON_CATALOG.gepard,
  WEAPON_CATALOG.squall,
  WEAPON_CATALOG.osprey,
];

export const OPTIC_OPTIONS: Record<OpticType, { label: string; zoom: number; accuracyBonus: number }> = {
  iron: { label: 'Đầu ruồi', zoom: 1.28, accuracyBonus: 0 },
  holo: { label: 'Holo Red Dot', zoom: 1.5, accuracyBonus: 6 },
  scope2x: { label: 'Ống ngắm 2x', zoom: 1.95, accuracyBonus: 12 },
};

export const GRIP_OPTIONS: Record<GripType, { label: string; accuracyBonus: number; recoilScale: number }> = {
  standard: { label: 'Mặc định', accuracyBonus: 0, recoilScale: 1 },
  vertical: { label: 'Tay cầm dọc', accuracyBonus: 7, recoilScale: 0.72 },
};

export const MAG_OPTIONS: Record<MagType, { label: string; magBonus: number; reloadPenaltyMs: number }> = {
  standard: { label: 'Băng chuẩn', magBonus: 0, reloadPenaltyMs: 0 },
  extended: { label: 'Mở rộng (+6)', magBonus: 6, reloadPenaltyMs: 180 },
};

export const FINISH_OPTIONS: Record<FinishType, { label: string; primaryHex: string; accentHex: string }> = {
  graphite: { label: 'Đen chiến thuật', primaryHex: '#1F2937', accentHex: '#64748B' },
  sand: { label: 'Cát sa mạc', primaryHex: '#9C835E', accentHex: '#5C4D36' },
  cobalt: { label: 'Xanh bạc', primaryHex: '#2563EB', accentHex: '#94A3B8' },
};

export const TARGET_COLOR_OPTIONS: Record<
  TargetColorKey,
  {
    label: string;
    hex: string;
    badgeText: string;
    hueRanges: Array<[number, number]>;
    minSat: number;
    minVal: number;
  }
> = {
  red: {
    label: 'Đỏ',
    hex: '#EF4444',
    badgeText: 'Áo/thẻ Đỏ',
    hueRanges: [
      [0, 22],
      [338, 360],
    ],
    minSat: 0.36,
    minVal: 0.24,
  },
  blue: {
    label: 'Xanh dương',
    hex: '#3B82F6',
    badgeText: 'Áo/thẻ Xanh dương',
    hueRanges: [[195, 255]],
    minSat: 0.34,
    minVal: 0.24,
  },
  green: {
    label: 'Xanh lá',
    hex: '#10B981',
    badgeText: 'Áo/thẻ Xanh lá',
    hueRanges: [[88, 165]],
    minSat: 0.3,
    minVal: 0.22,
  },
  amber: {
    label: 'Vàng cam',
    hex: '#F59E0B',
    badgeText: 'Áo/thẻ Vàng',
    hueRanges: [[28, 65]],
    minSat: 0.38,
    minVal: 0.32,
  },
};

export const DEFAULT_LOADOUT: LoadoutConfig = {
  weaponId: 'rattler',
  optic: 'iron',
  grip: 'standard',
  mag: 'standard',
  finish: 'graphite',
};

export function computeWeaponStats(loadout: LoadoutConfig) {
  const base = WEAPON_CATALOG[loadout.weaponId];
  const optic = OPTIC_OPTIONS[loadout.optic];
  const grip = GRIP_OPTIONS[loadout.grip];
  const mag = MAG_OPTIONS[loadout.mag];

  const magSize = base.magSize + (base.id === 'squall' ? Math.round(mag.magBonus / 2) : mag.magBonus);
  const reloadMs = base.reloadMs + mag.reloadPenaltyMs;
  const accuracy = Math.min(100, base.accuracy + optic.accuracyBonus + grip.accuracyBonus);
  const fireIntervalMs = Math.round(60000 / base.rpm);

  return {
    ...base,
    magSize,
    reloadMs,
    accuracy,
    fireIntervalMs,
    zoom: optic.zoom,
    recoilScale: grip.recoilScale,
  };
}
