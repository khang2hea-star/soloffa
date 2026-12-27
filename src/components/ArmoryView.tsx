import { Check, Crosshair, RotateCcw, Shield } from 'lucide-react';
import type { FinishType, GripType, LoadoutConfig, MagType, OpticType, WeaponId } from '../../shared/types.ts';
import {
  FINISH_OPTIONS,
  GRIP_OPTIONS,
  MAG_OPTIONS,
  OPTIC_OPTIONS,
  WEAPON_LIST,
  computeWeaponStats,
} from '../../shared/weapons.ts';
import { WEAPON_IMAGES } from '../data/assets.ts';

interface ArmoryViewProps {
  loadout: LoadoutConfig;
  onChangeLoadout: (next: LoadoutConfig) => void;
  onBack?: () => void;
  onQuickTest?: () => void;
}

export function ArmoryView({ loadout, onChangeLoadout, onBack, onQuickTest }: ArmoryViewProps) {
  const stats = computeWeaponStats(loadout);
  const selectedImg = WEAPON_IMAGES[loadout.weaponId];

  const update = <K extends keyof LoadoutConfig>(key: K, value: LoadoutConfig[K]) => {
    onChangeLoadout({ ...loadout, [key]: value });
  };

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 pt-5 pb-24 lg:px-6 lg:pb-12">
      {/* Section Heading */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-wide text-slate-50 sm:text-4xl">
            Kho Vũ Khí & Độ Súng
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Chọn súng chính và tinh chỉnh phụ kiện trước khi vào trận AR.
          </p>
        </div>
        <div className="flex items-center gap-3">
          {onBack && (
            <button
              onClick={onBack}
              className="min-h-[44px] rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-sm font-medium text-slate-200 transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              Quay lại
            </button>
          )}
          {onQuickTest && (
            <button
              onClick={onQuickTest}
              className="flex min-h-[44px] items-center gap-2 rounded-xl bg-blue-600 px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-500 whitespace-nowrap shrink-0"
            >
              <Crosshair className="h-4 w-4" />
              Bắn thử ngay
            </button>
          )}
        </div>
      </div>

      {/* Main Two-Column Showcase */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Active Weapon Showcase */}
        <div className="flex flex-col overflow-hidden rounded-2xl border border-slate-800 bg-gradient-to-b from-[#0F1D3A] to-[#0B1120] lg:col-span-7">
          <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#0F1D3A]">
            <img
              src={selectedImg}
              alt={stats.name}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0B1120] via-transparent to-transparent" />
            <div className="absolute bottom-4 left-5 right-5 flex items-end justify-between gap-4">
              <div>
                <div className="text-xs font-medium text-blue-300">{stats.category}</div>
                <h2 className="font-display text-3xl font-extrabold tracking-wide text-white sm:text-4xl">
                  {stats.name}
                </h2>
              </div>
              <div className="text-right font-mono text-xs text-slate-300 tabular-nums">
                <div>{stats.damage} DMG</div>
                <div className="text-slate-400">{stats.magSize} viên / băng</div>
              </div>
            </div>
          </div>

          <div className="flex flex-1 flex-col gap-5 p-5">
            <p className="text-sm leading-relaxed text-slate-300">{stats.description}</p>

            {/* Stat Bars */}
            <div className="grid grid-cols-2 gap-x-6 gap-y-4">
              <StatBar label="Sát thương" value={stats.damage} max={110} display={`${stats.damage}`} />
              <StatBar label="Tốc độ bắn" value={stats.rpm} max={820} display={`${stats.rpm} RPM`} />
              <StatBar label="Băng đạn" value={stats.magSize} max={40} display={`${stats.magSize} viên`} />
              <StatBar label="Độ chính xác" value={stats.accuracy} max={100} display={`${stats.accuracy}%`} />
            </div>

            <div className="mt-auto flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-slate-800/80 pt-4 text-xs text-slate-400">
              <span>Hệ số đầu: ×{stats.headshotMult}</span>
              <span aria-hidden="true">·</span>
              <span>Nạp đạn: {(stats.reloadMs / 1000).toFixed(2)}s</span>
              <span aria-hidden="true">·</span>
              <span>Cơ chế: {stats.autoFire ? 'Tự động' : 'Bắn từng phát'}</span>
            </div>
          </div>
        </div>

        {/* Right: Gunsmith Attachments */}
        <div className="flex flex-col gap-5 rounded-2xl border border-slate-800 bg-slate-900/75 p-5 lg:col-span-5">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-2xl font-bold text-white">Tùy chỉnh phụ kiện</h3>
            <button
              onClick={() =>
                onChangeLoadout({
                  ...loadout,
                  optic: 'iron',
                  grip: 'standard',
                  mag: 'standard',
                  finish: 'graphite',
                })
              }
              className="flex min-h-[36px] items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-slate-200 whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Mặc định
            </button>
          </div>

          <OptionGroup
            label="Ống ngắm"
            options={(Object.keys(OPTIC_OPTIONS) as OpticType[]).map((key) => ({
              key,
              label: OPTIC_OPTIONS[key].label,
              hint: key === 'iron' ? 'Nhẹ' : `+${OPTIC_OPTIONS[key].accuracyBonus}%`,
            }))}
            active={loadout.optic}
            onSelect={(val) => update('optic', val as OpticType)}
          />

          <OptionGroup
            label="Tay cầm"
            options={(Object.keys(GRIP_OPTIONS) as GripType[]).map((key) => ({
              key,
              label: GRIP_OPTIONS[key].label,
              hint: key === 'vertical' ? 'Giảm giật 28%' : 'Cơ bản',
            }))}
            active={loadout.grip}
            onSelect={(val) => update('grip', val as GripType)}
          />

          <OptionGroup
            label="Băng đạn"
            options={(Object.keys(MAG_OPTIONS) as MagType[]).map((key) => ({
              key,
              label: MAG_OPTIONS[key].label,
              hint: key === 'extended' ? 'Thêm đạn' : 'Nạp nhanh',
            }))}
            active={loadout.mag}
            onSelect={(val) => update('mag', val as MagType)}
          />

          <div>
            <div className="mb-2 text-xs font-medium text-slate-400">Lớp sơn vũ khí</div>
            <div className="grid grid-cols-3 gap-2">
              {(Object.keys(FINISH_OPTIONS) as FinishType[]).map((key) => {
                const item = FINISH_OPTIONS[key];
                const isActive = loadout.finish === key;
                return (
                  <button
                    key={key}
                    onClick={() => update('finish', key)}
                    className={`flex min-h-[46px] flex-col items-start justify-center rounded-xl border px-3 py-2 text-left transition-colors ${
                      isActive
                        ? 'border-blue-500 bg-blue-600/15 text-white'
                        : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <span
                      className="mb-1.5 h-2 w-8 rounded-sm"
                      style={{ backgroundColor: item.primaryHex, border: `1px solid ${item.accentHex}` }}
                    />
                    <span className="text-xs font-medium leading-tight">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-auto flex items-start gap-2.5 rounded-xl bg-slate-950/70 p-3.5 text-xs leading-relaxed text-slate-400">
            <Shield className="mt-0.5 h-4 w-4 shrink-0 text-blue-400" />
            <span>Trang bị tự động lưu và đồng bộ ngay khi bạn tạo hoặc vào phòng chơi cùng bạn bè.</span>
          </div>
        </div>
      </div>

      {/* Weapon Selector Row */}
      <div>
        <h3 className="mb-3 text-sm font-medium text-slate-300">Chọn mẫu súng</h3>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {WEAPON_LIST.map((w) => {
            const active = loadout.weaponId === w.id;
            return (
              <button
                key={w.id}
                onClick={() => update('weaponId', w.id as WeaponId)}
                className={`group flex flex-col overflow-hidden rounded-xl border text-left transition-all ${
                  active
                    ? 'border-blue-500 bg-[#0F1D3A] shadow-[0_0_0_1px_rgba(59,130,246,0.4)]'
                    : 'border-slate-800 bg-slate-900/70 hover:border-slate-700'
                }`}
              >
                <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#0F1D3A]">
                  <img
                    src={WEAPON_IMAGES[w.id]}
                    alt={w.name}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                  />
                  {active && (
                    <span className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-blue-600 text-white">
                      <Check className="h-3.5 w-3.5" />
                    </span>
                  )}
                </div>
                <div className="flex flex-1 flex-col justify-between p-3">
                  <div>
                    <div className="font-display text-lg font-bold leading-tight text-white">{w.name}</div>
                    <div className="mt-0.5 text-xs text-slate-400">
                      {w.category} · {w.damage} DMG
                    </div>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function StatBar({ label, value, max, display }: { label: string; value: number; max: number; display: string }) {
  const pct = Math.min(100, Math.round((value / max) * 100));
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between text-xs">
        <span className="text-slate-400">{label}</span>
        <span className="font-mono font-medium text-slate-100 tabular-nums">{display}</span>
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
        <div
          className="h-full rounded-full bg-blue-500 transition-all duration-200"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

function OptionGroup({
  label,
  options,
  active,
  onSelect,
}: {
  label: string;
  options: Array<{ key: string; label: string; hint: string }>;
  active: string;
  onSelect: (key: string) => void;
}) {
  return (
    <div>
      <div className="mb-2 text-xs font-medium text-slate-400">{label}</div>
      <div className="grid grid-cols-3 gap-2">
        {options.map((opt) => {
          const isSelected = opt.key === active;
          return (
            <button
              key={opt.key}
              onClick={() => onSelect(opt.key)}
              className={`flex min-h-[48px] flex-col items-start justify-center rounded-xl border px-3 py-2 text-left transition-colors ${
                isSelected
                  ? 'border-blue-500 bg-blue-600/20 text-white'
                  : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700'
              }`}
            >
              <span className="text-xs font-semibold leading-tight">{opt.label}</span>
              <span className={`mt-0.5 text-[11px] ${isSelected ? 'text-blue-200' : 'text-slate-500'}`}>
                {opt.hint}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
