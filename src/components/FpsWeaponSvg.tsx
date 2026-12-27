import type { LoadoutConfig } from '../../shared/types.ts';
import { FINISH_OPTIONS } from '../../shared/weapons.ts';

interface FpsWeaponSvgProps {
  loadout: LoadoutConfig;
  ads: boolean;
  firing: boolean;
  recoilKick: number; // 0..1
  reloading: boolean;
  muzzleFlashId: number;
  shellIds: number[];
}

export function FpsWeaponSvg({
  loadout,
  ads,
  firing,
  recoilKick,
  reloading,
  muzzleFlashId,
  shellIds,
}: FpsWeaponSvgProps) {
  const finish = FINISH_OPTIONS[loadout.finish];
  const isSmg = loadout.weaponId === 'gepard';
  const isShotgun = loadout.weaponId === 'squall';
  const isDmr = loadout.weaponId === 'osprey';

  // First-person weapon transform: smoothly slides toward bottom-center on ADS
  const baseTranslateX = ads ? '0%' : '21%';
  const baseTranslateY = ads ? (loadout.optic === 'scope2x' ? '6%' : '3%') : '14%';
  const recoilY = recoilKick * (isShotgun ? 24 : isDmr ? 18 : 9);
  const recoilRot = recoilKick * (isShotgun ? -6 : isDmr ? -4 : -2);
  const reloadOffset = reloading ? 'translateY(19%) rotate(-12deg)' : '';
  const scaleVal = ads ? (isSmg ? 1.06 : 1.02) : 0.96;

  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex items-end justify-center overflow-hidden select-none"
      style={{ height: '64vh' }}
      aria-hidden="true"
    >
      {/* Muzzle flash at barrel tip */}
      {muzzleFlashId > 0 && (
        <div
          key={muzzleFlashId}
          className="animate-muzzle-pop absolute z-30"
          style={{
            left: ads ? '50%' : '62%',
            top: ads ? '27%' : '36%',
            width: isShotgun ? 160 : isDmr ? 140 : 108,
            height: isShotgun ? 160 : isDmr ? 140 : 108,
            background:
              'radial-gradient(circle, rgba(255,248,210,0.98) 0%, rgba(251,146,60,0.85) 38%, rgba(239,68,68,0.22) 66%, transparent 78%)',
            borderRadius: '50%',
            filter: 'blur(1px)',
          }}
        />
      )}

      {/* Ejecting brass shell casings */}
      {shellIds.map((id) => (
        <div
          key={id}
          className="animate-shell-eject absolute z-20 h-1.5 w-3.5 rounded-[1px] bg-amber-300 shadow-[0_0_4px_rgba(251,191,36,0.8)]"
          style={{
            left: ads ? '55%' : '68%',
            top: ads ? '46%' : '54%',
          }}
        />
      ))}

      {/* Scope overlay ring when ADS with 2x optic */}
      {ads && loadout.optic === 'scope2x' && !reloading && (
        <div className="pointer-events-none fixed inset-0 z-30 flex items-center justify-center">
          <div className="relative h-[68vmin] w-[68vmin] rounded-full border-[14px] border-slate-950/95 shadow-[0_0_0_999px_rgba(2,6,23,0.72),inset_0_0_40px_rgba(0,0,0,0.85)]">
            <div className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-slate-900/80" />
            <div className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-slate-900/80" />
            <div className="absolute left-1/2 top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-red-500 shadow-[0_0_8px_#ef4444]" />
            {/* Mildot ticks */}
            <div className="absolute left-1/2 top-[34%] h-px w-4 -translate-x-1/2 bg-slate-900/75" />
            <div className="absolute left-1/2 top-[66%] h-px w-4 -translate-x-1/2 bg-slate-900/75" />
            <div className="absolute left-[34%] top-1/2 h-4 w-px -translate-y-1/2 bg-slate-900/75" />
            <div className="absolute left-[66%] top-1/2 h-4 w-px -translate-y-1/2 bg-slate-900/75" />
          </div>
        </div>
      )}

      {/* Weapon Viewmodel SVG */}
      <div
        className="relative w-full max-w-[680px] origin-bottom transition-transform ease-out"
        style={{
          transitionDuration: firing ? '45ms' : reloading ? '260ms' : '150ms',
          transform: `translate(${baseTranslateX}, calc(${baseTranslateY} + ${recoilY}px)) scale(${scaleVal}) rotate(${recoilRot}deg) ${reloadOffset}`,
          opacity: ads && loadout.optic === 'scope2x' && !reloading ? 0.14 : 1,
        }}
      >
        <svg viewBox="0 0 640 420" className="h-auto w-full drop-shadow-[0_18px_36px_rgba(0,0,0,0.65)]">
          <defs>
            <linearGradient id="gunBodyGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor={finish.primaryHex} />
              <stop offset="55%" stopColor="#111827" />
              <stop offset="100%" stopColor="#090D16" />
            </linearGradient>
            <linearGradient id="gunMetalRim" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={finish.accentHex} stopOpacity="0.95" />
              <stop offset="100%" stopColor="#1E293B" stopOpacity="0.4" />
            </linearGradient>
            <linearGradient id="armSleeveGrad" x1="0" y1="0" x2="1" y2="0.4">
              <stop offset="0%" stopColor="#1D4ED8" />
              <stop offset="55%" stopColor="#64748B" />
              <stop offset="100%" stopColor="#1E293B" />
            </linearGradient>
            <linearGradient id="cuffGold" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FBBF24" />
              <stop offset="100%" stopColor="#B45309" />
            </linearGradient>
            <linearGradient id="woodForend" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#92400E" />
              <stop offset="100%" stopColor="#451A03" />
            </linearGradient>
          </defs>

          {/* Left futuristic gloved forearm holding the handguard (inspired by reference videos) */}
          <g transform={reloading ? 'translate(-22, 48) rotate(-14 140 310)' : undefined} style={{ transition: 'transform 220ms ease' }}>
            <path
              d="M 10 420 L 145 225 C 160 202 182 195 205 202 L 222 225 L 118 420 Z"
              fill="url(#armSleeveGrad)"
              stroke="#0F172A"
              strokeWidth="2.5"
            />
            {/* Metallic blue-gold forearm band */}
            <path
              d="M 108 278 L 160 302 L 142 332 L 88 308 Z"
              fill="url(#cuffGold)"
              stroke="#451A03"
              strokeWidth="1.5"
              opacity="0.9"
            />
            {/* Tactical gloved hand gripping forend */}
            <path
              d="M 185 206 C 202 185 228 182 246 196 L 265 220 C 260 238 242 252 220 250 L 182 232 Z"
              fill="#1E293B"
              stroke="#020617"
              strokeWidth="2"
            />
            {/* Knuckle ridges */}
            <path d="M 205 198 L 224 214 M 220 194 L 238 210 M 235 196 L 250 212" stroke="#475569" strokeWidth="2.5" strokeLinecap="round" />
          </g>

          {/* Vertical foregrip attachment if equipped */}
          {loadout.grip === 'vertical' && (
            <path
              d="M 248 215 L 272 215 L 266 290 L 240 286 Z"
              fill="#0F172A"
              stroke="#334155"
              strokeWidth="2"
            />
          )}

          {/* Barrel & Handguard (foreshortened FPS perspective pointing straight toward center reticle) */}
          <g>
            {/* Barrel tip / suppressor */}
            <ellipse
              cx={ads ? 320 : 284}
              cy={isShotgun ? 116 : 126}
              rx={isShotgun ? 13 : isSmg ? 15 : 10}
              ry={isShotgun ? 10 : isSmg ? 11 : 8}
              fill="#020617"
              stroke="#475569"
              strokeWidth="2"
            />
            <ellipse
              cx={ads ? 320 : 284}
              cy={isShotgun ? 116 : 126}
              rx={isShotgun ? 7 : isSmg ? 7 : 5}
              ry={isShotgun ? 5 : isSmg ? 5 : 4}
              fill="#0F172A"
            />

            {/* Main barrel tube */}
            <path
              d={
                isDmr
                  ? 'M 284 120 L 340 120 L 372 206 L 268 206 Z'
                  : isShotgun
                    ? 'M 268 110 L 336 110 L 378 216 L 238 216 Z'
                    : isSmg
                      ? 'M 278 122 L 328 122 L 362 206 L 248 206 Z'
                      : 'M 280 120 L 332 120 L 374 214 L 246 214 Z'
              }
              fill="url(#gunBodyGrad)"
              stroke="#020617"
              strokeWidth="2.5"
            />

            {/* Shotgun walnut handguard accent */}
            {isShotgun && (
              <path
                d="M 244 176 L 348 176 L 364 214 L 232 214 Z"
                fill="url(#woodForend)"
                stroke="#291202"
                strokeWidth="2"
              />
            )}

            {/* Top Picatinny Rail highlight */}
            <path
              d="M 286 124 L 326 124 L 346 202 L 266 202 Z"
              fill="url(#gunMetalRim)"
              opacity="0.55"
            />
            {/* Rail cross notches */}
            {[0, 1, 2, 3, 4, 5].map((i) => {
              const t = i / 5;
              const y = 132 + t * 62;
              const w = 34 + t * 40;
              return (
                <line
                  key={i}
                  x1={306 - w / 2}
                  y1={y}
                  x2={306 + w / 2}
                  y2={y}
                  stroke="#020617"
                  strokeWidth="2.5"
                  opacity="0.7"
                />
              );
            })}

            {/* Receiver block */}
            <path
              d="M 222 200 L 382 200 L 460 420 L 210 420 Z"
              fill="url(#gunBodyGrad)"
              stroke="#020617"
              strokeWidth="3"
            />

            {/* Side chamfer and ejection port */}
            <path
              d="M 358 214 L 408 214 L 436 286 L 380 286 Z"
              fill="#090D16"
              stroke="#334155"
              strokeWidth="1.5"
            />
            {/* Brass bolt carrier peeking */}
            <rect x="372" y="232" width="28" height="18" rx="2" fill={firing ? '#FBBF24' : '#78716C'} opacity="0.85" />

            {/* Extended/standard Magazine strip indicator */}
            <path
              d={
                reloading
                  ? 'M 218 296 L 266 306 L 242 440 L 188 430 Z'
                  : 'M 244 268 L 282 276 L 270 390 L 228 382 Z'
              }
              fill="#111827"
              stroke={loadout.mag === 'extended' ? '#3B82F6' : '#334155'}
              strokeWidth="2"
              style={{ transition: 'all 220ms ease' }}
            />
            {loadout.mag === 'extended' && !reloading && (
              <rect x="245" y="346" width="26" height="8" rx="2" fill="#3B82F6" opacity="0.9" />
            )}

            {/* Optic Mounts */}
            {loadout.optic === 'iron' && (
              <g>
                {/* Front sight post */}
                <path
                  d="M 296 122 L 302 92 L 310 92 L 316 122 Z"
                  fill="#0F172A"
                  stroke="#64748B"
                  strokeWidth="1.5"
                />
                {/* Rear flip-up aperture */}
                <path
                  d="M 262 204 L 268 134 L 286 134 L 292 152 L 320 152 L 326 134 L 344 134 L 350 204 Z"
                  fill="#111827"
                  stroke="#475569"
                  strokeWidth="2"
                />
                {/* Bright tritium night sight dots */}
                <circle cx="306" cy="100" r="2.6" fill="#22C55E" />
                <circle cx="277" cy="144" r="2" fill="#E2E8F0" />
                <circle cx="335" cy="144" r="2" fill="#E2E8F0" />
              </g>
            )}

            {loadout.optic === 'holo' && (
              <g>
                <rect x="260" y="102" width="92" height="72" rx="12" fill="rgba(15,23,42,0.42)" stroke="#334155" strokeWidth="8" />
                <rect x="266" y="108" width="80" height="60" rx="8" fill="rgba(56,189,248,0.08)" stroke="#64748B" strokeWidth="1.5" />
                {/* Red holographic reticle inside lens */}
                <circle cx="306" cy="138" r="10" fill="none" stroke="#EF4444" strokeWidth="1.8" opacity="0.92" />
                <circle cx="306" cy="138" r="2.2" fill="#EF4444" />
                {/* Base riser */}
                <path d="M 254 174 L 358 174 L 366 204 L 246 204 Z" fill="#0F172A" stroke="#475569" strokeWidth="2" />
              </g>
            )}

            {loadout.optic === 'scope2x' && (
              <g>
                <ellipse cx="306" cy="146" rx="46" ry="38" fill="#020617" stroke="#475569" strokeWidth="6" />
                <ellipse cx="306" cy="146" rx="38" ry="31" fill="rgba(14,165,233,0.12)" stroke="#64748B" strokeWidth="1.5" />
                <path d="M 262 184 L 350 184 L 358 206 L 254 206 Z" fill="#0F172A" stroke="#475569" strokeWidth="2" />
              </g>
            )}

            {/* Accent finish stripe */}
            <path d="M 278 214 L 336 214 L 368 310 L 308 310 Z" fill={finish.accentHex} opacity="0.22" />

            {/* Right gloved hand on grip */}
            <path
              d="M 390 290 C 425 270 468 292 486 340 L 520 420 L 385 420 Z"
              fill="#1E293B"
              stroke="#020617"
              strokeWidth="2.5"
            />
          </g>
        </svg>
      </div>
    </div>
  );
}
