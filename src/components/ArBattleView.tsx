import {
  Camera,
  CameraOff,
  Crosshair,
  Maximize,
  Minimize,
  Pause,
  Play,
  RotateCw,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  DamageEventPayload,
  LoadoutConfig,
  PlayerPublicState,
  RoomState,
  TargetColorKey,
} from '../../shared/types.ts';
import {
  TARGET_COLOR_OPTIONS,
  WEAPON_CATALOG,
  computeWeaponStats,
} from '../../shared/weapons.ts';
import { ARENA_BACKDROP_IMAGE } from '../data/assets.ts';
import { soundEngine } from '../utils/audio.ts';
import { ReticleVisionScanner } from '../utils/vision.ts';
import { FpsWeaponSvg } from './FpsWeaponSvg.tsx';

interface FloatingDmg {
  id: number;
  amount: number;
  isHeadshot: boolean;
  xPct: number;
  yPct: number;
}

interface PracticeTarget {
  id: string;
  name: string;
  colorTag: TargetColorKey;
  worldX: number; // -65..65 deg relative to center
  worldY: number; // -20..18 deg
  vx: number;
  hp: number;
  maxHp: number;
  respawnAt: number | null;
  flashUntil: number;
  nextShotAt: number;
}

interface ArBattleViewProps {
  mode: 'multiplayer' | 'practice';
  room: RoomState | null;
  myPlayerId: string | null;
  loadout: LoadoutConfig;
  lastDamageEvent: DamageEventPayload | null;
  onSendShot: (shotId: string, targetId: string | null, isHeadshot: boolean, ads: boolean) => void;
  onSendReload: () => void;
  onSendPickupMag: (pickupId: string) => void;
  onExit: () => void;
}

const INITIAL_PRACTICE_TARGETS: PracticeTarget[] = [
  {
    id: 'bot-1',
    name: 'Mục tiêu Đỏ',
    colorTag: 'red',
    worldX: -18,
    worldY: 2,
    vx: 11,
    hp: 300,
    maxHp: 300,
    respawnAt: null,
    flashUntil: 0,
    nextShotAt: Date.now() + 4500,
  },
  {
    id: 'bot-2',
    name: 'Mục tiêu Xanh',
    colorTag: 'blue',
    worldX: 20,
    worldY: -2,
    vx: -9,
    hp: 300,
    maxHp: 300,
    respawnAt: null,
    flashUntil: 0,
    nextShotAt: Date.now() + 6500,
  },
];

export function ArBattleView({
  mode,
  room,
  myPlayerId,
  loadout,
  lastDamageEvent,
  onSendShot,
  onSendReload,
  onSendPickupMag,
  onExit,
}: ArBattleViewProps) {
  const stats = useMemo(() => computeWeaponStats(loadout), [loadout]);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const scannerRef = useRef<ReticleVisionScanner | null>(null);
  const fireHoldTimerRef = useRef<number | null>(null);
  const lastLocalShotRef = useRef<number>(0);
  const lastProcessedDamageIdRef = useRef<string | null>(null);
  const idCounterRef = useRef<number>(1);
  const dragStartRef = useRef<{ x: number; y: number; basePanX: number; basePanY: number } | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraWanted, setCameraWanted] = useState(true);

  const [ads, setAds] = useState(false);
  const [firing, setFiring] = useState(false);
  const [recoilKick, setRecoilKick] = useState(0);
  const [muzzleFlashId, setMuzzleFlashId] = useState(0);
  const [shellIds, setShellIds] = useState<number[]>([]);
  const [hitmarker, setHitmarker] = useState<{ id: number; headshot: boolean } | null>(null);
  const [floatingDmgs, setFloatingDmgs] = useState<FloatingDmg[]>([]);
  const [damageFlashId, setDamageFlashId] = useState(0);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(soundEngine.muted);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Camera view pan offset (used for mouse/touch drag in practice or desktop simulation)
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [floorAmmoReady, setFloorAmmoReady] = useState(false);
  const [ammoToast, setAmmoToast] = useState(false);

  // CV lock status from live camera
  const [lockedEnemyColor, setLockedEnemyColor] = useState<TargetColorKey | null>(null);
  const [lockedIsHead, setLockedIsHead] = useState(false);
  const [cvConfidence, setCvConfidence] = useState(0);
  const [manualPvpTargetId, setManualPvpTargetId] = useState<string | null>(null);

  // Local state for Practice Mode (Bot AR)
  const [localHp, setLocalHp] = useState(500);
  const [localAmmo, setLocalAmmo] = useState(stats.magSize);
  const [localMags, setLocalMags] = useState(stats.startingMags);
  const [localReloading, setLocalReloading] = useState(false);
  const [localKills, setLocalKills] = useState(0);
  const [localDmg, setLocalDmg] = useState(0);
  const [localTimer, setLocalTimer] = useState(150);
  const [practiceTargets, setPracticeTargets] = useState<PracticeTarget[]>(INITIAL_PRACTICE_TARGETS);

  const me: PlayerPublicState | null =
    mode === 'multiplayer' && room && myPlayerId
      ? room.players.find((p) => p.id === myPlayerId) ?? null
      : null;

  const enemies = useMemo(() => {
    if (mode !== 'multiplayer' || !room || !me) return [];
    return room.players.filter((p) => {
      if (p.id === me.id) return false;
      if (room.mode === 'team2v2' && p.team === me.team) return false;
      return true;
    });
  }, [mode, room, me]);

  const enemyColors = useMemo(
    () => Array.from(new Set(enemies.map((e) => e.colorTag))),
    [enemies]
  );

  // Determine active combat numbers (server-synced in multiplayer, local in practice)
  const hp = mode === 'multiplayer' ? (me?.hp ?? 500) : localHp;
  const maxHp = mode === 'multiplayer' ? (me?.maxHp ?? 500) : 500;
  const ammo = mode === 'multiplayer' ? (me?.ammo ?? stats.magSize) : localAmmo;
  const maxAmmo = mode === 'multiplayer' ? (me?.maxAmmo ?? stats.magSize) : stats.magSize;
  const magazines = mode === 'multiplayer' ? (me?.magazines ?? stats.startingMags) : localMags;
  const reloading = mode === 'multiplayer' ? Boolean(me?.reloading) : localReloading;
  const remainingSec = mode === 'multiplayer' ? (room?.remainingSec ?? 180) : localTimer;
  const suddenDeath = mode === 'multiplayer' ? Boolean(room?.suddenDeath) : localTimer <= 30;
  const alive = mode === 'multiplayer' ? Boolean(me?.alive ?? true) : localHp > 0;
  const isCountdown = mode === 'multiplayer' && room?.status === 'countdown';

  // Camera initialization
  useEffect(() => {
    if (!cameraWanted) {
      const stream = videoRef.current?.srcObject as MediaStream | null;
      stream?.getTracks().forEach((t) => t.stop());
      if (videoRef.current) videoRef.current.srcObject = null;
      setCameraActive(false);
      return;
    }

    let cancelled = false;
    const startCamera = async () => {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError('Thiết bị không hỗ trợ camera trình duyệt. Đang dùng sân tập mô phỏng.');
        setCameraActive(false);
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setCameraActive(true);
        setCameraError(null);
      } catch {
        setCameraError('Chưa có quyền camera. Bạn vẫn có thể ngắm bắn trên sân tập mô phỏng.');
        setCameraActive(false);
      }
    };

    void startCamera();

    return () => {
      cancelled = true;
      const stream = videoRef.current?.srcObject as MediaStream | null;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [cameraWanted]);

  // Keep Android screen awake during active AR match (Wake Lock API)
  useEffect(() => {
    let sentinel: WakeLockSentinel | null = null;
    const requestWakeLock = async () => {
      try {
        if ('wakeLock' in navigator && document.visibilityState === 'visible') {
          sentinel = await navigator.wakeLock.request('screen');
        }
      } catch {
        // Unsupported or battery saver restriction
      }
    };
    void requestWakeLock();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void requestWakeLock();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      void sentinel?.release().catch(() => {});
    };
  }, []);

  // Track fullscreen state for Android Chrome
  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore if blocked in iframe or unsupported browser
    }
  };

  // Computer Vision Reticle Loop on live camera
  useEffect(() => {
    if (!cameraActive || mode !== 'multiplayer' || enemyColors.length === 0) {
      setLockedEnemyColor(null);
      setCvConfidence(0);
      return;
    }
    if (!scannerRef.current) {
      scannerRef.current = new ReticleVisionScanner();
    }

    let raf = 0;
    let lastScan = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (now - lastScan < 85) return;
      lastScan = now;
      const video = videoRef.current;
      if (!video || !scannerRef.current) return;
      const res = scannerRef.current.analyze(video, enemyColors);
      setLockedEnemyColor(res.matchedColor);
      setCvConfidence(res.confidence);
      setLockedIsHead(res.isHeadZone);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [cameraActive, mode, enemyColors]);

  // Mobile gyroscope parallax / floor-scan detection
  useEffect(() => {
    const handleOrientation = (e: DeviceOrientationEvent) => {
      if (e.beta !== null && e.beta < 22 && e.beta > -10 && magazines <= 2) {
        setFloorAmmoReady(true);
      }
      if (!cameraActive && e.gamma !== null && e.beta !== null) {
        setPan({
          x: Math.max(-42, Math.min(42, e.gamma * 0.9)),
          y: Math.max(-18, Math.min(18, (e.beta - 65) * 0.45)),
        });
      }
    };
    window.addEventListener('deviceorientation', handleOrientation);
    return () => window.removeEventListener('deviceorientation', handleOrientation);
  }, [cameraActive, magazines]);

  // Server damage feedback
  useEffect(() => {
    if (mode !== 'multiplayer' || !lastDamageEvent || !myPlayerId) return;
    if (lastDamageEvent.eventId === lastProcessedDamageIdRef.current) return;
    lastProcessedDamageIdRef.current = lastDamageEvent.eventId;

    if (lastDamageEvent.attackerId === myPlayerId) {
      soundEngine.playHit(lastDamageEvent.isHeadshot);
      const id = idCounterRef.current++;
      setHitmarker({ id, headshot: lastDamageEvent.isHeadshot });
      setFloatingDmgs((prev) => [
        ...prev.slice(-6),
        {
          id,
          amount: lastDamageEvent.damage,
          isHeadshot: lastDamageEvent.isHeadshot,
          xPct: 50 + (Math.random() * 10 - 5),
          yPct: 42 + (Math.random() * 6 - 3),
        },
      ]);
      window.setTimeout(() => {
        setFloatingDmgs((prev) => prev.filter((d) => d.id !== id));
      }, 900);
      if (navigator.vibrate) navigator.vibrate(lastDamageEvent.isHeadshot ? [28, 18, 28] : 22);
    }

    if (lastDamageEvent.victimId === myPlayerId) {
      soundEngine.playHurt();
      setDamageFlashId((n) => n + 1);
      if (navigator.vibrate) navigator.vibrate(80);
    }
  }, [mode, lastDamageEvent, myPlayerId]);

  // Practice mode simulation loop (moving AR holographic targets + counter-fire)
  useEffect(() => {
    if (mode !== 'practice' || paused || localHp <= 0 || localTimer <= 0) return;

    const interval = window.setInterval(() => {
      const now = Date.now();
      setPracticeTargets((prev) =>
        prev.map((t) => {
          if (t.respawnAt && now >= t.respawnAt) {
            return {
              ...t,
              hp: t.maxHp,
              respawnAt: null,
              worldX: (Math.random() > 0.5 ? 1 : -1) * (16 + Math.random() * 24),
              worldY: -3 + Math.random() * 9,
              nextShotAt: now + 3800,
            };
          }
          if (t.respawnAt) return t;
          let nextX = t.worldX + t.vx * 0.08;
          let nextVx = t.vx;
          if (nextX > 36 || nextX < -36) {
            nextVx = -nextVx;
            nextX = Math.max(-36, Math.min(36, nextX));
          }

          if (now >= t.nextShotAt) {
            setLocalHp((cur) => Math.max(0, cur - 18));
            setDamageFlashId((n) => n + 1);
            soundEngine.playHurt();
            return { ...t, worldX: nextX, vx: nextVx, nextShotAt: now + 4200 + Math.random() * 2600 };
          }
          return { ...t, worldX: nextX, vx: nextVx };
        })
      );
    }, 80);

    const timer = window.setInterval(() => {
      setLocalTimer((s) => Math.max(0, s - 1));
    }, 1000);

    return () => {
      window.clearInterval(interval);
      window.clearInterval(timer);
    };
  }, [mode, paused, localHp, localTimer]);

  // Prompt floor ammo pickup when running low
  useEffect(() => {
    if (magazines <= 1 && ammo <= Math.ceil(maxAmmo * 0.3)) {
      setFloorAmmoReady(true);
    }
  }, [magazines, ammo, maxAmmo]);

  // Locked enemy in PvP
  const activeLockedEnemy = useMemo(() => {
    if (mode !== 'multiplayer') return null;
    if (lockedEnemyColor) {
      const match = enemies.find((e) => e.colorTag === lockedEnemyColor && e.alive);
      if (match) return match;
    }
    if (manualPvpTargetId) {
      return enemies.find((e) => e.id === manualPvpTargetId && e.alive) ?? null;
    }
    return null;
  }, [mode, lockedEnemyColor, enemies, manualPvpTargetId]);

  // Check if crosshair is aimed over a practice target
  const findPracticeHit = useCallback((): { target: PracticeTarget; isHeadshot: boolean } | null => {
    const toleranceX = ads ? 8.5 : 11;
    const toleranceY = ads ? 15 : 18;
    for (const t of practiceTargets) {
      if (t.respawnAt) continue;
      const sx = t.worldX - pan.x;
      const sy = t.worldY - pan.y;
      if (Math.abs(sx) <= toleranceX && Math.abs(sy) <= toleranceY) {
        return { target: t, isHeadshot: sy > 3.5 };
      }
    }
    return null;
  }, [practiceTargets, pan, ads]);

  const aimedPracticeTarget = mode === 'practice' ? findPracticeHit() : null;

  const triggerReload = useCallback(() => {
    if (reloading || ammo >= maxAmmo || magazines <= 0 || paused || !alive) return;
    soundEngine.playReload(false);
    if (mode === 'multiplayer') {
      onSendReload();
      window.setTimeout(() => soundEngine.playReload(true), stats.reloadMs);
    } else {
      setLocalReloading(true);
      window.setTimeout(() => {
        setLocalMags((m) => Math.max(0, m - 1));
        setLocalAmmo(stats.magSize);
        setLocalReloading(false);
        soundEngine.playReload(true);
      }, stats.reloadMs);
    }
  }, [reloading, ammo, maxAmmo, magazines, paused, alive, mode, onSendReload, stats.reloadMs, stats.magSize]);

  const collectFloorMag = useCallback(() => {
    const pickupId = `mag-${Date.now()}-${Math.random()}`;
    soundEngine.playPickup();
    setFloorAmmoReady(false);
    setAmmoToast(true);
    window.setTimeout(() => setAmmoToast(false), 1400);
    if (mode === 'multiplayer') {
      onSendPickupMag(pickupId);
    } else {
      setLocalMags((m) => Math.min(6, m + 1));
    }
  }, [mode, onSendPickupMag]);

  const fireOnce = useCallback(() => {
    if (paused || !alive || isCountdown) return;
    const now = Date.now();
    if (now - lastLocalShotRef.current < stats.fireIntervalMs * 0.92) return;
    if (reloading) return;
    if (ammo <= 0) {
      soundEngine.playEmptyClick();
      if (magazines > 0) triggerReload();
      return;
    }

    lastLocalShotRef.current = now;
    soundEngine.playShot(loadout.weaponId);

    const flashId = idCounterRef.current++;
    setMuzzleFlashId(flashId);
    setShellIds((prev) => [...prev.slice(-4), flashId]);
    setRecoilKick(stats.recoilScale);
    window.setTimeout(() => setRecoilKick(0), 65);
    window.setTimeout(() => {
      setShellIds((prev) => prev.filter((x) => x !== flashId));
    }, 520);

    if (mode === 'multiplayer') {
      const shotId = `${Date.now()}-${idCounterRef.current++}`;
      const targetId = activeLockedEnemy?.id ?? null;
      onSendShot(shotId, targetId, lockedIsHead, ads);
      return;
    }

    // Practice mode local shot
    setLocalAmmo((a) => Math.max(0, a - 1));
    const hit = findPracticeHit();
    if (hit) {
      const variance = 0.94 + Math.random() * 0.12;
      const dmg = Math.max(10, Math.round(stats.damage * (hit.isHeadshot ? stats.headshotMult : 1) * variance));
      soundEngine.playHit(hit.isHeadshot);
      const id = idCounterRef.current++;
      setHitmarker({ id, headshot: hit.isHeadshot });
      setLocalDmg((d) => d + dmg);
      setFloatingDmgs((prev) => [
        ...prev.slice(-6),
        {
          id,
          amount: dmg,
          isHeadshot: hit.isHeadshot,
          xPct: 50 + (Math.random() * 8 - 4),
          yPct: 41 + (Math.random() * 5 - 2.5),
        },
      ]);
      window.setTimeout(() => {
        setFloatingDmgs((prev) => prev.filter((d) => d.id !== id));
      }, 880);

      setPracticeTargets((prev) =>
        prev.map((t) => {
          if (t.id !== hit.target.id) return t;
          const nextHp = Math.max(0, t.hp - dmg);
          if (nextHp <= 0) {
            setLocalKills((k) => k + 1);
            return { ...t, hp: 0, respawnAt: Date.now() + 2600, flashUntil: Date.now() + 200 };
          }
          return { ...t, hp: nextHp, flashUntil: Date.now() + 180 };
        })
      );
      if (navigator.vibrate) navigator.vibrate(hit.isHeadshot ? [25, 15, 25] : 20);
    }
  }, [
    paused,
    alive,
    isCountdown,
    stats,
    reloading,
    ammo,
    magazines,
    triggerReload,
    loadout.weaponId,
    mode,
    activeLockedEnemy,
    lockedIsHead,
    ads,
    onSendShot,
    findPracticeHit,
  ]);

  // Hold-to-fire loop for auto weapons
  const startFiring = useCallback(() => {
    soundEngine.unlock();
    setFiring(true);
    fireOnce();
    if (stats.autoFire) {
      if (fireHoldTimerRef.current) window.clearInterval(fireHoldTimerRef.current);
      fireHoldTimerRef.current = window.setInterval(fireOnce, Math.max(70, stats.fireIntervalMs));
    }
  }, [fireOnce, stats.autoFire, stats.fireIntervalMs]);

  const stopFiring = useCallback(() => {
    setFiring(false);
    if (fireHoldTimerRef.current) {
      window.clearInterval(fireHoldTimerRef.current);
      fireHoldTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      if (fireHoldTimerRef.current) window.clearInterval(fireHoldTimerRef.current);
    };
  }, []);

  // Desktop keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.code === 'Space') {
        e.preventDefault();
        startFiring();
      } else if (e.key === 'Shift') {
        setAds(true);
      } else if (e.key.toLowerCase() === 'r') {
        triggerReload();
      } else if (e.key.toLowerCase() === 'f' && floorAmmoReady) {
        collectFloorMag();
      } else if (e.key === 'Escape') {
        setPaused((p) => !p);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') stopFiring();
      else if (e.key === 'Shift') setAds(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [startFiring, stopFiring, triggerReload, floorAmmoReady, collectFloorMag]);

  // Drag pan for aiming on desktop/no-camera mode
  const handlePointerDownStage = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button === 2) {
      setAds(true);
      return;
    }
    dragStartRef.current = { x: e.clientX, y: e.clientY, basePanX: pan.x, basePanY: pan.y };
  };

  const handlePointerMoveStage = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current || cameraActive) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    setPan({
      x: Math.max(-44, Math.min(44, dragStartRef.current.basePanX - dx * 0.12)),
      y: Math.max(-18, Math.min(18, dragStartRef.current.basePanY + dy * 0.08)),
    });
  };

  const handlePointerUpStage = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button === 2) setAds(false);
    dragStartRef.current = null;
  };

  const toggleMute = () => {
    const next = !muted;
    soundEngine.muted = next;
    setMuted(next);
  };

  const formatTime = (s: number) =>
    `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

  const hpPct = Math.max(0, Math.min(100, (hp / maxHp) * 100));
  const ammoPct = maxAmmo > 0 ? ammo / maxAmmo : 0;
  const activeZoom = ads ? stats.zoom : 1;

  return (
    <div
      className="fixed inset-0 z-40 overflow-hidden bg-[#060A14] select-none touch-none"
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Background: Live Rear Camera OR Interactive Dusk Courtyard Arena */}
      <div
        className="absolute inset-0 overflow-hidden transition-transform duration-150 ease-out"
        style={{ transform: `scale(${activeZoom})` }}
        onPointerDown={handlePointerDownStage}
        onPointerMove={handlePointerMoveStage}
        onPointerUp={handlePointerUpStage}
        onPointerCancel={handlePointerUpStage}
      >
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={`h-full w-full object-cover ${cameraActive ? 'block' : 'hidden'}`}
        />

        {!cameraActive && (
          <div
            className="absolute inset-[-12%] bg-cover bg-center"
            style={{
              backgroundImage: `url(${ARENA_BACKDROP_IMAGE})`,
              transform: `translate(${-pan.x * 0.55}%, ${pan.y * 0.45}%)`,
            }}
          />
        )}

        {/* Holographic AR Practice Targets */}
        {mode === 'practice' &&
          practiceTargets.map((t) => {
            if (t.respawnAt) return null;
            const leftPct = 50 + (t.worldX - pan.x) * 1.45;
            const topPct = 50 - (t.worldY - pan.y) * 1.65;
            const hitFlash = Date.now() < t.flashUntil;
            const colorHex = TARGET_COLOR_OPTIONS[t.colorTag].hex;
            return (
              <div
                key={t.id}
                className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 transition-transform duration-75"
                style={{ left: `${leftPct}%`, top: `${topPct}%` }}
              >
                {/* Health Bar */}
                <div className="mb-1.5 flex flex-col items-center">
                  <span className="mb-0.5 text-[11px] font-semibold text-white drop-shadow">
                    {t.name}
                  </span>
                  <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-950/80 ring-1 ring-white/25">
                    <div
                      className="h-full transition-all duration-100"
                      style={{ width: `${(t.hp / t.maxHp) * 100}%`, backgroundColor: colorHex }}
                    />
                  </div>
                </div>
                {/* Tactical Silhouette */}
                <div
                  className={`flex flex-col items-center transition-transform ${
                    hitFlash ? 'scale-105 brightness-150' : ''
                  }`}
                >
                  <div
                    className="h-9 w-9 rounded-full border-2 shadow-lg"
                    style={{
                      backgroundColor: hitFlash ? '#FFFFFF' : `${colorHex}99`,
                      borderColor: colorHex,
                      boxShadow: `0 0 18px ${colorHex}80`,
                    }}
                  />
                  <div
                    className="mt-1 flex h-24 w-16 flex-col items-center justify-center rounded-xl border-2"
                    style={{
                      backgroundColor: hitFlash ? '#FEF08A' : `${colorHex}66`,
                      borderColor: colorHex,
                      boxShadow: `0 0 24px ${colorHex}66`,
                    }}
                  >
                    <Crosshair className="h-6 w-6 text-white/90" />
                  </div>
                </div>
              </div>
            );
          })}
      </div>

      {/* Subtle combat darkening scrim so HUD stays razor-sharp */}
      <div className="pointer-events-none fixed inset-0 z-10 bg-gradient-to-b from-black/45 via-transparent to-black/45" />

      {/* Red damage vignette */}
      {damageFlashId > 0 && (
        <div
          key={damageFlashId}
          className="animate-damage-vignette pointer-events-none fixed inset-0 z-30"
          style={{
            boxShadow: 'inset 0 0 110px 44px rgba(220,38,38,0.78)',
          }}
        />
      )}

      {/* Low HP persistent pulse edge */}
      {hpPct <= 30 && alive && (
        <div
          className="pointer-events-none fixed inset-0 z-20"
          style={{ boxShadow: 'inset 0 0 70px 20px rgba(185,28,28,0.45)' }}
        />
      )}

      {/* Center Reticle + Lock Indicator */}
      <div className="pointer-events-none fixed left-1/2 top-1/2 z-30 -translate-x-1/2 -translate-y-1/2">
        {(activeLockedEnemy || aimedPracticeTarget) && (
          <div className="mb-2 -mt-12 flex flex-col items-center whitespace-nowrap">
            <span className="rounded bg-black/75 px-2.5 py-0.5 font-mono text-xs font-bold text-emerald-400">
              {mode === 'multiplayer' && activeLockedEnemy
                ? `KHÓA: ${activeLockedEnemy.name} · ${activeLockedEnemy.hp} HP`
                : aimedPracticeTarget
                  ? `KHÓA: ${aimedPracticeTarget.target.name}${aimedPracticeTarget.isHeadshot ? ' · ĐẦU' : ''}`
                  : ''}
            </span>
          </div>
        )}

        {/* Dynamic Crosshair */}
        <div
          className={`relative transition-all duration-100 ${
            ads ? 'h-8 w-8 opacity-90' : 'h-12 w-12 opacity-95'
          }`}
        >
          <div
            className={`absolute left-1/2 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full ${
              activeLockedEnemy || aimedPracticeTarget ? 'bg-red-500 shadow-[0_0_8px_#ef4444]' : 'bg-white'
            }`}
          />
          {loadout.optic !== 'scope2x' && (
            <>
              <div className="absolute left-1/2 top-0 h-2.5 w-0.5 -translate-x-1/2 bg-white/85" />
              <div className="absolute bottom-0 left-1/2 h-2.5 w-0.5 -translate-x-1/2 bg-white/85" />
              <div className="absolute left-0 top-1/2 h-0.5 w-2.5 -translate-y-1/2 bg-white/85" />
              <div className="absolute right-0 top-1/2 h-0.5 w-2.5 -translate-y-1/2 bg-white/85" />
            </>
          )}
        </div>

        {/* Hitmarker X snap */}
        {hitmarker && (
          <div
            key={hitmarker.id}
            className="animate-hitmarker absolute left-1/2 top-1/2 h-10 w-10"
          >
            <div
              className={`absolute left-1/2 top-1/2 h-0.5 w-9 -translate-x-1/2 -translate-y-1/2 rotate-45 ${
                hitmarker.headshot ? 'bg-amber-400' : 'bg-white'
              }`}
            />
            <div
              className={`absolute left-1/2 top-1/2 h-0.5 w-9 -translate-x-1/2 -translate-y-1/2 -rotate-45 ${
                hitmarker.headshot ? 'bg-amber-400' : 'bg-white'
              }`}
            />
          </div>
        )}
      </div>

      {/* Floating Damage Numbers */}
      {floatingDmgs.map((d) => (
        <div
          key={d.id}
          className={`animate-dmg-float pointer-events-none fixed z-30 font-display text-3xl font-extrabold drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)] ${
            d.isHeadshot ? 'text-amber-400' : 'text-white'
          }`}
          style={{ left: `${d.xPct}%`, top: `${d.yPct}%` }}
        >
          {d.amount}
        </div>
      ))}

      {/* First-Person SVG Weapon Viewmodel */}
      <FpsWeaponSvg
        loadout={loadout}
        ads={ads}
        firing={firing}
        recoilKick={recoilKick}
        reloading={reloading}
        muzzleFlashId={muzzleFlashId}
        shellIds={shellIds}
      />

      {/* TOP HUD */}
      <div className="pt-safe fixed inset-x-0 top-0 z-30 flex items-start justify-between gap-2 px-3 sm:px-5">
        {/* Top-left: Pause + HP 500 vertical/horizontal bar */}
        <div className="flex items-start gap-2.5">
          <button
            onClick={() => setPaused(true)}
            aria-label="Tạm dừng"
            className="flex h-11 w-11 items-center justify-center rounded-full border border-white/25 bg-black/55 text-white backdrop-blur-sm transition-colors hover:bg-black/75"
          >
            <Pause className="h-4 w-4" />
          </button>
          <div className="pt-1">
            <div className="flex items-baseline gap-2 font-mono text-white drop-shadow">
              <span className={`text-lg font-bold tabular-nums ${hpPct <= 30 ? 'text-red-400' : 'text-white'}`}>
                {hp}
              </span>
              <span className="text-[11px] text-white/70">/ {maxHp} HP</span>
            </div>
            <div className="mt-1 h-2 w-28 overflow-hidden rounded-full bg-black/60 ring-1 ring-white/20 sm:w-36">
              <div
                className={`h-full transition-all duration-150 ${
                  hpPct <= 30 ? 'bg-red-500' : hpPct <= 60 ? 'bg-amber-400' : 'bg-white'
                }`}
                style={{ width: `${hpPct}%` }}
              />
            </div>
          </div>
        </div>

        {/* Top-center: Timer + Kills/Alive */}
        <div className="flex flex-col items-center">
          <div className="rounded-xl bg-black/60 px-3.5 py-1.5 backdrop-blur-sm">
            <div className="flex items-center gap-3 font-mono text-sm font-bold text-white tabular-nums">
              <span className={suddenDeath ? 'text-red-400' : 'text-white'}>{formatTime(remainingSec)}</span>
              <span className="h-3.5 w-px bg-white/25" />
              <span className="text-xs text-slate-200">
                {mode === 'multiplayer' ? `${me?.kills ?? 0} Hạ` : `${localKills} Hạ`}
              </span>
            </div>
          </div>
          {suddenDeath && (
            <div className="mt-1.5 rounded bg-red-600/90 px-2.5 py-0.5 text-[10px] font-bold tracking-wider text-white">
              SUDDEN DEATH · KHÔNG HỒI MÁU
            </div>
          )}
          {mode === 'multiplayer' && room && (
            <div className="mt-1 text-[10px] font-mono text-white/75">Phòng {room.code}</div>
          )}
        </div>

        {/* Top-right: Audio + Fullscreen + Camera Toggle */}
        <div className="flex items-center gap-2">
          <button
            onClick={toggleFullscreen}
            aria-label={isFullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình'}
            className="hidden h-11 w-11 items-center justify-center rounded-full border border-white/25 bg-black/55 text-white backdrop-blur-sm sm:flex"
          >
            {isFullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
          </button>
          <button
            onClick={toggleMute}
            aria-label={muted ? 'Bật âm thanh' : 'Tắt âm thanh'}
            className="flex h-11 w-11 items-center justify-center rounded-full border border-white/25 bg-black/55 text-white backdrop-blur-sm"
          >
            {muted ? <VolumeX className="h-4 w-4 text-slate-400" /> : <Volume2 className="h-4 w-4" />}
          </button>
          <button
            onClick={() => setCameraWanted((v) => !v)}
            aria-label={cameraActive ? 'Tắt camera' : 'Bật camera'}
            className="flex h-11 w-11 items-center justify-center rounded-full border border-white/25 bg-black/55 text-white backdrop-blur-sm"
          >
            {cameraActive ? <Camera className="h-4 w-4 text-emerald-400" /> : <CameraOff className="h-4 w-4 text-amber-300" />}
          </button>
        </div>
      </div>

      {/* Right-Edge Vertical Ammo Bar (Light Wars AR signature!) */}
      <div className="pointer-events-none fixed right-3 top-24 z-30 flex flex-col items-end sm:right-5">
        <div className="font-mono text-xl font-bold text-white drop-shadow tabular-nums">
          {ammo}
        </div>
        <div className="mt-1 flex h-28 w-2.5 flex-col justify-end overflow-hidden rounded-full bg-black/60 ring-1 ring-white/25">
          <div
            className={`w-full transition-all duration-75 ${
              ammo === 0 ? 'bg-red-500' : ammoPct <= 0.3 ? 'bg-amber-400' : 'bg-white'
            }`}
            style={{ height: `${Math.round(ammoPct * 100)}%` }}
          />
        </div>
        <div className="mt-1 font-mono text-[11px] font-medium text-white/80 tabular-nums">
          {magazines} băng
        </div>
        {reloading && (
          <div className="mt-1 rounded bg-amber-500/90 px-1.5 py-0.5 text-[10px] font-bold text-slate-950">
            ĐANG NẠP…
          </div>
        )}
        {ammo === 0 && !reloading && (
          <div className="mt-1 rounded bg-red-600/90 px-1.5 py-0.5 text-[10px] font-bold text-white">
            HẾT ĐẠN
          </div>
        )}
      </div>

      {/* Kill Feed (Multiplayer) */}
      {mode === 'multiplayer' && room && room.killFeed.length > 0 && (
        <div className="pointer-events-none fixed left-3 top-20 z-30 space-y-1 sm:left-5">
          {room.killFeed.slice(-3).map((item) => (
            <div
              key={item.id}
              className="rounded bg-black/65 px-2.5 py-1 text-[11px] text-white backdrop-blur-sm"
            >
              <span className="font-semibold text-blue-300">{item.attackerName}</span>{' '}
              <span className="text-slate-400">hạ</span>{' '}
              <span className="font-semibold text-red-300">{item.victimName}</span>
              {item.isHeadshot && <span className="ml-1 text-amber-400">· Đầu</span>}
            </div>
          ))}
        </div>
      )}

      {/* Camera fallback hint (non-intrusive) */}
      {!cameraActive && cameraError && (
        <div className="pointer-events-none fixed left-1/2 top-[76px] z-30 -translate-x-1/2 whitespace-nowrap rounded-lg bg-black/65 px-3 py-1 text-[11px] text-amber-200 backdrop-blur-sm">
          {cameraError}
        </div>
      )}

      {/* Floor Scan Ammo Pickup Banner */}
      {(floorAmmoReady || ammoToast) && (
        <div className="fixed left-1/2 top-[24%] z-30 -translate-x-1/2">
          {ammoToast ? (
            <div className="rounded-lg bg-emerald-600/95 px-4 py-1.5 font-mono text-xs font-bold text-white shadow-lg">
              +1 BĂNG ĐẠN
            </div>
          ) : (
            <button
              onClick={collectFloorMag}
              className="flex min-h-[44px] items-center gap-2 rounded-xl border border-blue-400/70 bg-blue-600/85 px-4 py-2 text-xs font-bold text-white shadow-lg backdrop-blur-sm active:scale-95"
            >
              <RotateCw className="h-3.5 w-3.5" />
              QUÉT SÀN LẤY ĐẠN (+1 BĂNG)
            </button>
          )}
        </div>
      )}

      {/* BOTTOM-CENTER: Quick PvP Enemy Selector Strip (so players can target friends reliably even without color shirts!) */}
      {mode === 'multiplayer' && enemies.length > 0 && (
        <div className="pb-safe fixed bottom-2 left-1/2 z-30 flex -translate-x-1/2 items-center gap-1.5 px-2">
          {enemies.map((en) => {
            const active = activeLockedEnemy?.id === en.id;
            const c = TARGET_COLOR_OPTIONS[en.colorTag];
            return (
              <button
                key={en.id}
                onClick={() => setManualPvpTargetId((prev) => (prev === en.id ? null : en.id))}
                disabled={!en.alive}
                className={`flex min-h-[40px] items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold backdrop-blur-sm transition-colors disabled:opacity-35 whitespace-nowrap ${
                  active
                    ? 'border-white bg-black/80 text-white'
                    : 'border-white/25 bg-black/50 text-slate-200'
                }`}
              >
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: c.hex }} />
                <span>{en.name}</span>
                <span className="font-mono text-[10px] text-white/75 tabular-nums">{en.hp}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Practice Mode quick weapon hint */}
      {mode === 'practice' && (
        <div className="pointer-events-none pb-safe fixed bottom-2 left-1/2 z-30 -translate-x-1/2 whitespace-nowrap rounded-full bg-black/55 px-3 py-1 text-[11px] text-white/80 backdrop-blur-sm">
          Kéo màn hình để ngắm · {WEAPON_CATALOG[loadout.weaponId].name} · DMG {localDmg}
        </div>
      )}

      {/* LEFT THUMB: AIM / ADS Circular Button */}
      <button
        onPointerDown={() => {
          soundEngine.unlock();
          setAds((prev) => !prev);
        }}
        className={`pb-safe fixed bottom-10 left-5 z-30 flex h-[76px] w-[76px] flex-col items-center justify-center rounded-full border-2 text-xs font-bold tracking-wider transition-all active:scale-95 sm:bottom-12 sm:left-10 sm:h-20 sm:w-20 ${
          ads
            ? 'border-blue-400 bg-blue-600/75 text-white shadow-[0_0_24px_rgba(59,130,246,0.6)]'
            : 'border-white/60 bg-black/45 text-white backdrop-blur-sm'
        }`}
      >
        <span className="font-display text-base font-bold tracking-wide">NGẮM</span>
        <span className="text-[9px] font-normal text-white/70">AIM</span>
      </button>

      {/* RIGHT THUMB: Reload + FIRE Circular Buttons */}
      <div className="pb-safe fixed bottom-10 right-5 z-30 flex flex-col items-center gap-3 sm:bottom-12 sm:right-10">
        {ammo < maxAmmo && magazines > 0 && (
          <button
            onClick={triggerReload}
            aria-label="Nạp đạn"
            className="flex h-12 w-12 items-center justify-center rounded-full border border-white/55 bg-black/55 text-white backdrop-blur-sm active:scale-95"
          >
            <RotateCw className={`h-5 w-5 ${reloading ? 'animate-spin' : ''}`} />
          </button>
        )}

        <button
          onPointerDown={(e) => {
            e.preventDefault();
            startFiring();
          }}
          onPointerUp={stopFiring}
          onPointerCancel={stopFiring}
          onPointerLeave={stopFiring}
          className={`flex h-[82px] w-[82px] flex-col items-center justify-center rounded-full border-2 transition-all active:scale-95 sm:h-24 sm:w-24 ${
            firing
              ? 'border-amber-300 bg-red-600/85 text-white shadow-[0_0_30px_rgba(239,68,68,0.75)]'
              : 'border-white/75 bg-black/45 text-white backdrop-blur-sm'
          }`}
        >
          <span className="font-display text-lg font-extrabold tracking-wider">BẮN</span>
          <span className="text-[9px] font-normal text-white/70">FIRE</span>
        </button>
      </div>

      {/* Countdown Overlay (3-2-1) */}
      {isCountdown && room && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/55 backdrop-blur-sm">
          <div className="text-center">
            <div className="text-sm font-medium text-blue-300">Trận đấu bắt đầu sau</div>
            <div className="font-display text-8xl font-extrabold text-white tabular-nums">
              {room.countdownSec}
            </div>
          </div>
        </div>
      )}

      {/* Eliminated Overlay (still watching match) */}
      {!alive && mode === 'multiplayer' && room?.status === 'playing' && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-red-950/60 backdrop-blur-sm">
          <div className="rounded-2xl border border-red-500/40 bg-slate-950/90 px-8 py-6 text-center">
            <h3 className="font-display text-4xl font-extrabold text-red-400">BẠN ĐÃ BỊ HẠ</h3>
            <p className="mt-1 text-sm text-slate-300">Đang chờ trận đấu kết thúc…</p>
          </div>
        </div>
      )}

      {/* Practice Ended Overlay */}
      {mode === 'practice' && (localHp <= 0 || localTimer <= 0) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#060B18]/88 p-4 backdrop-blur-md">
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 text-center">
            <h3
              className={`font-display text-4xl font-extrabold ${
                localHp > 0 ? 'text-emerald-400' : 'text-red-400'
              }`}
            >
              {localHp > 0 ? 'HOÀN THÀNH TẬP BẮN' : 'BẠN ĐÃ HẾT MÁU'}
            </h3>
            <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-slate-950/70 p-4 font-mono tabular-nums">
              <div>
                <div className="text-2xl font-bold text-white">{localKills}</div>
                <div className="text-xs text-slate-400">Mục tiêu hạ</div>
              </div>
              <div>
                <div className="text-2xl font-bold text-amber-400">{localDmg}</div>
                <div className="text-xs text-slate-400">Tổng sát thương</div>
              </div>
            </div>
            <div className="mt-5 flex gap-3">
              <button
                onClick={onExit}
                className="min-h-[44px] flex-1 rounded-xl border border-slate-700 bg-slate-800 text-sm font-semibold text-white"
              >
                Về sảnh
              </button>
              <button
                onClick={() => {
                  setLocalHp(500);
                  setLocalAmmo(stats.magSize);
                  setLocalMags(stats.startingMags);
                  setLocalKills(0);
                  setLocalDmg(0);
                  setLocalTimer(150);
                  setPracticeTargets(INITIAL_PRACTICE_TARGETS);
                }}
                className="min-h-[44px] flex-1 rounded-xl bg-blue-600 text-sm font-semibold text-white"
              >
                Tập lại
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Pause Menu Modal */}
      {paused && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl border border-slate-800 bg-slate-900 p-6">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-2xl font-bold text-white">Tạm dừng</h3>
              <button
                onClick={() => setPaused(false)}
                className="flex h-10 w-10 items-center justify-center rounded-full text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-3 space-y-1 text-xs text-slate-400">
              <p>Vũ khí: {WEAPON_CATALOG[loadout.weaponId].name}</p>
              <p>Camera: {cameraActive ? 'Đang bật camera sau' : 'Sân tập mô phỏng'}</p>
              {mode === 'multiplayer' && room && <p>Mã phòng: {room.code}</p>}
            </div>
            <div className="mt-6 flex flex-col gap-2.5">
              <button
                onClick={() => setPaused(false)}
                className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-blue-600 text-sm font-semibold text-white hover:bg-blue-500"
              >
                <Play className="h-4 w-4 fill-current" />
                Tiếp tục chiến đấu
              </button>
              <button
                onClick={() => {
                  setPaused(false);
                  onExit();
                }}
                className="min-h-[46px] rounded-xl border border-slate-700 bg-slate-950 text-sm font-semibold text-slate-200 hover:bg-slate-800"
              >
                Thoát ra sảnh chính
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
