import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  DamageEventPayload,
  KillFeedItem,
  LoadoutConfig,
  MatchMode,
  PlayerPublicState,
  RoomMatchResult,
  RoomState,
  TargetColorKey,
  TeamSide,
} from '../../shared/types.ts';
import { DEFAULT_LOADOUT, WEAPON_CATALOG, computeWeaponStats } from '../../shared/weapons.ts';
import { OperationType, db, handleFirestoreError, testConnection } from '../firebase.ts';

const MAX_HP = 500;
const SUDDEN_DEATH_SEC = 30;
const COUNTDOWN_MS = 3000;
const ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const PLAYER_ID_KEY = 'quangchien_player_id';

function getOrCreatePlayerId(): string {
  try {
    const existing = localStorage.getItem(PLAYER_ID_KEY);
    if (existing && /^[a-zA-Z0-9_-]{6,80}$/.test(existing)) return existing;
  } catch {
    // ignore storage errors
  }
  const random =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? `p_${crypto.randomUUID().replace(/-/g, '')}`
      : `p_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  try {
    localStorage.setItem(PLAYER_ID_KEY, random);
  } catch {
    // ignore
  }
  return random;
}

function makeRoomCode(): string {
  let code = '';
  for (let i = 0; i < 5; i += 1) {
    code += ROOM_CHARS[Math.floor(Math.random() * ROOM_CHARS.length)];
  }
  return code;
}

function sanitizeName(raw: string): string {
  const cleaned = String(raw || '').trim().replace(/\s+/g, ' ').slice(0, 18);
  return cleaned || 'Xạ thủ';
}

function sanitizeLoadout(raw?: Partial<LoadoutConfig>): LoadoutConfig {
  const weaponId = raw?.weaponId && WEAPON_CATALOG[raw.weaponId] ? raw.weaponId : DEFAULT_LOADOUT.weaponId;
  const optic = raw?.optic === 'iron' || raw?.optic === 'holo' || raw?.optic === 'scope2x' ? raw.optic : DEFAULT_LOADOUT.optic;
  const grip = raw?.grip === 'standard' || raw?.grip === 'vertical' ? raw.grip : DEFAULT_LOADOUT.grip;
  const mag = raw?.mag === 'standard' || raw?.mag === 'extended' ? raw.mag : DEFAULT_LOADOUT.mag;
  const finish = raw?.finish === 'graphite' || raw?.finish === 'sand' || raw?.finish === 'cobalt' ? raw.finish : DEFAULT_LOADOUT.finish;
  return { weaponId, optic, grip, mag, finish };
}

interface FirestoreRoomDoc {
  code: string;
  hostId: string;
  status: RoomState['status'];
  mode: MatchMode;
  durationSec: number;
  matchStartedAt: number;
  endsAt: number;
  winnerIds: string[];
  winnerTeam: TeamSide;
  endReason: 'none' | 'last_standing' | 'time_up';
}

interface FirestorePlayerDoc {
  id: string;
  name: string;
  ready: boolean;
  isHost: boolean;
  colorTag: TargetColorKey;
  team: TeamSide;
  loadout: LoadoutConfig;
  hp: number;
  maxHp: number;
  alive: boolean;
  kills: number;
  deaths: number;
  damageDealt: number;
  shotsFired: number;
  shotsHit: number;
  ammo: number;
  maxAmmo: number;
  magazines: number;
  reloading: boolean;
}

interface FirestoreDamageDoc {
  eventId: string;
  attackerId: string;
  attackerName: string;
  victimId: string;
  victimName: string;
  damage: number;
  isHeadshot: boolean;
  victimHp: number;
  victimAlive: boolean;
  weaponId: LoadoutConfig['weaponId'];
  timestampMs: number;
}

export interface UseGameSocketResult {
  connected: boolean;
  playerId: string | null;
  room: RoomState | null;
  pingMs: number | null;
  error: string | null;
  clearError: () => void;
  lastDamageEvent: DamageEventPayload | null;
  createRoom: (params: {
    name: string;
    colorTag: TargetColorKey;
    loadout: LoadoutConfig;
    mode: MatchMode;
    durationSec: number;
  }) => void;
  joinRoom: (params: {
    code: string;
    name: string;
    colorTag: TargetColorKey;
    loadout: LoadoutConfig;
    reconnectId?: string;
  }) => void;
  leaveRoom: () => void;
  updatePlayer: (patch: {
    name?: string;
    colorTag?: TargetColorKey;
    loadout?: LoadoutConfig;
    ready?: boolean;
    team?: TeamSide;
  }) => void;
  updateRoomSettings: (patch: { mode?: MatchMode; durationSec?: number }) => void;
  startMatch: () => void;
  rematch: () => void;
  sendShot: (shotId: string, targetId: string | null, isHeadshot: boolean, ads: boolean) => void;
  sendReload: () => void;
  sendPickupMag: (pickupId: string) => void;
}

export function useGameSocket(): UseGameSocketResult {
  const playerIdRef = useRef<string>(getOrCreatePlayerId());
  const reloadTimerRef = useRef<number | null>(null);
  const lastShotAtRef = useRef<number>(0);
  const processedDamageIdsRef = useRef<Set<string>>(new Set());

  const [connected, setConnected] = useState(true);
  const [activeRoomCode, setActiveRoomCode] = useState<string | null>(null);
  const [roomDoc, setRoomDoc] = useState<FirestoreRoomDoc | null>(null);
  const [players, setPlayers] = useState<PlayerPublicState[]>([]);
  const [damageEvents, setDamageEvents] = useState<FirestoreDamageDoc[]>([]);
  const [lastDamageEvent, setLastDamageEvent] = useState<DamageEventPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [pingMs, setPingMs] = useState<number | null>(null);

  // Startup connection validation
  useEffect(() => {
    const start = Date.now();
    void testConnection().then((ok) => {
      setConnected(ok);
      if (ok) setPingMs(Math.max(12, Math.min(280, Date.now() - start)));
    });
  }, []);

  // Live local clock tick when match is active (zero Firestore writes!)
  useEffect(() => {
    if (!roomDoc || roomDoc.status !== 'playing') return;
    const id = window.setInterval(() => setNowMs(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [roomDoc?.status]);

  // Real-time Firestore subscriptions for active room
  useEffect(() => {
    if (!activeRoomCode) {
      setRoomDoc(null);
      setPlayers([]);
      setDamageEvents([]);
      return;
    }

    const unsubs: Unsubscribe[] = [];
    const roomPath = `rooms/${activeRoomCode}`;
    const playersPath = `rooms/${activeRoomCode}/players`;
    const eventsPath = `rooms/${activeRoomCode}/damageEvents`;

    unsubs.push(
      onSnapshot(
        doc(db, 'rooms', activeRoomCode),
        (snap) => {
          setConnected(true);
          if (!snap.exists()) {
            setActiveRoomCode(null);
            setRoomDoc(null);
            setError('Phòng chơi đã đóng hoặc không tồn tại.');
            return;
          }
          setRoomDoc(snap.data() as FirestoreRoomDoc);
        },
        (err) => {
          setConnected(false);
          handleFirestoreError(err, OperationType.GET, roomPath);
        }
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, playersPath), limit(12)),
        (snap) => {
          const list: PlayerPublicState[] = snap.docs.map((d) => {
            const p = d.data() as FirestorePlayerDoc;
            return {
              id: p.id,
              name: p.name,
              connected: true,
              ready: p.ready,
              isHost: p.isHost,
              colorTag: p.colorTag,
              team: p.team,
              loadout: p.loadout,
              hp: p.hp,
              maxHp: p.maxHp,
              alive: p.alive,
              kills: p.kills,
              deaths: p.deaths,
              damageDealt: p.damageDealt,
              shotsFired: p.shotsFired,
              shotsHit: p.shotsHit,
              ammo: p.ammo,
              maxAmmo: p.maxAmmo,
              magazines: p.magazines,
              reloading: p.reloading,
            };
          });
          list.sort((a, b) => Number(b.isHost) - Number(a.isHost) || a.name.localeCompare(b.name));
          setPlayers(list);
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, playersPath);
        }
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, eventsPath), orderBy('timestampMs', 'desc'), limit(12)),
        (snap) => {
          const list = snap.docs.map((d) => d.data() as FirestoreDamageDoc);
          setDamageEvents(list);
          // Emit newest unseen event for hitmarker / hurt sound feedback
          const newest = list[0];
          if (newest && !processedDamageIdsRef.current.has(newest.eventId)) {
            processedDamageIdsRef.current.add(newest.eventId);
            if (processedDamageIdsRef.current.size > 200) {
              const first = processedDamageIdsRef.current.values().next().value;
              if (first) processedDamageIdsRef.current.delete(first);
            }
            if (Date.now() - newest.timestampMs < 8000) {
              setLastDamageEvent({
                eventId: newest.eventId,
                attackerId: newest.attackerId,
                attackerName: newest.attackerName,
                victimId: newest.victimId,
                victimName: newest.victimName,
                damage: newest.damage,
                isHeadshot: newest.isHeadshot,
                victimHp: newest.victimHp,
                victimAlive: newest.victimAlive,
                weaponId: newest.weaponId,
                timestamp: newest.timestampMs,
              });
            }
          }
        },
        (err) => {
          handleFirestoreError(err, OperationType.LIST, eventsPath);
        }
      )
    );

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [activeRoomCode]);

  // Derived RoomState compatible with all existing UI components
  const room: RoomState | null = roomDoc
    ? (() => {
        const isCountdown = roomDoc.status === 'playing' && nowMs < roomDoc.matchStartedAt;
        const effectiveStatus: RoomState['status'] = isCountdown ? 'countdown' : roomDoc.status;
        const countdownSec = isCountdown ? Math.max(1, Math.ceil((roomDoc.matchStartedAt - nowMs) / 1000)) : 0;
        const remainingSec =
          roomDoc.status === 'playing'
            ? Math.max(0, Math.ceil((roomDoc.endsAt - nowMs) / 1000))
            : roomDoc.status === 'finished'
              ? 0
              : roomDoc.durationSec;
        const suddenDeath = roomDoc.status === 'playing' && !isCountdown && remainingSec <= SUDDEN_DEATH_SEC;

        const killFeed: KillFeedItem[] = damageEvents
          .filter((ev) => !ev.victimAlive)
          .slice(0, 8)
          .reverse()
          .map((ev) => ({
            id: ev.eventId,
            timestamp: ev.timestampMs,
            attackerId: ev.attackerId,
            attackerName: ev.attackerName,
            victimId: ev.victimId,
            victimName: ev.victimName,
            weaponId: ev.weaponId,
            isHeadshot: ev.isHeadshot,
          }));

        const result: RoomMatchResult | null =
          roomDoc.status === 'finished' && roomDoc.endReason !== 'none'
            ? {
                winnerIds: roomDoc.winnerIds,
                winnerTeam: roomDoc.winnerTeam,
                reason: roomDoc.endReason,
                finishedAt: roomDoc.endsAt || Date.now(),
              }
            : null;

        return {
          code: roomDoc.code,
          status: effectiveStatus,
          mode: roomDoc.mode,
          durationSec: roomDoc.durationSec,
          remainingSec,
          countdownSec,
          suddenDeath,
          players,
          killFeed,
          result,
        };
      })()
    : null;

  // Host closes match cleanly when countdown timer reaches 0
  useEffect(() => {
    if (
      !activeRoomCode ||
      !roomDoc ||
      roomDoc.status !== 'playing' ||
      roomDoc.hostId !== playerIdRef.current ||
      nowMs < roomDoc.endsAt
    ) {
      return;
    }

    const finalizeTimeUp = async () => {
      let winnerIds: string[] = [];
      let winnerTeam: TeamSide = 'none';
      if (roomDoc.mode === 'team2v2') {
        const alphaScore = players
          .filter((p) => p.team === 'alpha')
          .reduce((acc, p) => acc + p.kills * 1000 + p.damageDealt, 0);
        const bravoScore = players
          .filter((p) => p.team === 'bravo')
          .reduce((acc, p) => acc + p.kills * 1000 + p.damageDealt, 0);
        winnerTeam = alphaScore >= bravoScore ? 'alpha' : 'bravo';
        winnerIds = players.filter((p) => p.team === winnerTeam).map((p) => p.id);
      } else {
        const sorted = [...players].sort(
          (a, b) =>
            b.kills - a.kills ||
            (b.alive ? 1 : 0) - (a.alive ? 1 : 0) ||
            b.damageDealt - a.damageDealt ||
            b.hp - a.hp
        );
        if (sorted[0]) winnerIds = [sorted[0].id];
      }

      try {
        await updateDoc(doc(db, 'rooms', activeRoomCode), {
          status: 'finished',
          winnerIds: winnerIds.slice(0, 8),
          winnerTeam,
          endReason: 'time_up',
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `rooms/${activeRoomCode}`);
      }
    };

    void finalizeTimeUp();
  }, [activeRoomCode, roomDoc, nowMs, players]);

  const createRoom = useCallback(
    async (params: {
      name: string;
      colorTag: TargetColorKey;
      loadout: LoadoutConfig;
      mode: MatchMode;
      durationSec: number;
    }) => {
      setError(null);
      const pid = playerIdRef.current;
      const loadout = sanitizeLoadout(params.loadout);
      const stats = computeWeaponStats(loadout);
      const durationSec = [90, 120, 180, 300].includes(params.durationSec) ? params.durationSec : 180;
      const mode: MatchMode = params.mode === 'team2v2' ? 'team2v2' : 'ffa';

      try {
        let code = makeRoomCode();
        for (let i = 0; i < 6; i += 1) {
          const snap = await getDoc(doc(db, 'rooms', code));
          if (!snap.exists()) break;
          code = makeRoomCode();
        }

        const roomRef = doc(db, 'rooms', code);
        const playerRef = doc(db, 'rooms', code, 'players', pid);

        // Create room first so subcollection Master Gate exists() passes cleanly
        await setDoc(roomRef, {
          code,
          hostId: pid,
          status: 'lobby',
          mode,
          durationSec,
          matchStartedAt: 0,
          endsAt: 0,
          winnerIds: [],
          winnerTeam: 'none',
          endReason: 'none',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        await setDoc(playerRef, {
          id: pid,
          name: sanitizeName(params.name),
          ready: true,
          isHost: true,
          colorTag: params.colorTag,
          team: mode === 'team2v2' ? 'alpha' : 'none',
          loadout,
          hp: MAX_HP,
          maxHp: MAX_HP,
          alive: true,
          kills: 0,
          deaths: 0,
          damageDealt: 0,
          shotsFired: 0,
          shotsHit: 0,
          ammo: stats.magSize,
          maxAmmo: stats.magSize,
          magazines: stats.startingMags,
          reloading: false,
          joinedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        processedDamageIdsRef.current.clear();
        setActiveRoomCode(code);
      } catch (err) {
        setError('Không thể tạo phòng trên máy chủ. Hãy thử lại.');
        handleFirestoreError(err, OperationType.CREATE, 'rooms');
      }
    },
    []
  );

  const joinRoom = useCallback(
    async (params: {
      code: string;
      name: string;
      colorTag: TargetColorKey;
      loadout: LoadoutConfig;
    }) => {
      const code = params.code.trim().toUpperCase();
      if (!/^[A-Z0-9]{5}$/.test(code)) {
        setError('Mã phòng phải gồm đúng 5 ký tự (chữ và số).');
        return;
      }
      setError(null);
      const pid = playerIdRef.current;
      const loadout = sanitizeLoadout(params.loadout);
      const stats = computeWeaponStats(loadout);

      try {
        const roomRef = doc(db, 'rooms', code);
        const roomSnap = await getDoc(roomRef);
        if (!roomSnap.exists()) {
          setError(`Không tìm thấy phòng "${code}". Hãy kiểm tra lại mã phòng.`);
          return;
        }
        const rData = roomSnap.data() as FirestoreRoomDoc;
        const playersSnap = await getDocs(query(collection(db, 'rooms', code, 'players'), limit(10)));
        const existingMe = playersSnap.docs.find((d) => d.id === pid);

        if (!existingMe && playersSnap.size >= 8) {
          setError('Phòng đã đầy (tối đa 8 người chơi).');
          return;
        }

        if (!existingMe) {
          const allColors: TargetColorKey[] = ['red', 'blue', 'green', 'amber'];
          const usedColors = new Set(playersSnap.docs.map((d) => (d.data() as FirestorePlayerDoc).colorTag));
          const chosenColor = !usedColors.has(params.colorTag)
            ? params.colorTag
            : allColors.find((c) => !usedColors.has(c)) || params.colorTag;

          const alphaCount = playersSnap.docs.filter((d) => (d.data() as FirestorePlayerDoc).team === 'alpha').length;
          const bravoCount = playersSnap.docs.filter((d) => (d.data() as FirestorePlayerDoc).team === 'bravo').length;
          const team: TeamSide = rData.mode === 'team2v2' ? (alphaCount <= bravoCount ? 'alpha' : 'bravo') : 'none';

          await setDoc(doc(db, 'rooms', code, 'players', pid), {
            id: pid,
            name: sanitizeName(params.name),
            ready: true,
            isHost: rData.hostId === pid,
            colorTag: chosenColor,
            team,
            loadout,
            hp: MAX_HP,
            maxHp: MAX_HP,
            alive: rData.status !== 'playing',
            kills: 0,
            deaths: 0,
            damageDealt: 0,
            shotsFired: 0,
            shotsHit: 0,
            ammo: stats.magSize,
            maxAmmo: stats.magSize,
            magazines: stats.startingMags,
            reloading: false,
            joinedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        processedDamageIdsRef.current.clear();
        setActiveRoomCode(code);
      } catch (err) {
        setError('Không thể vào phòng. Hãy kiểm tra lại mã và thử lại.');
        handleFirestoreError(err, OperationType.GET, `rooms/${code}`);
      }
    },
    []
  );

  const leaveRoom = useCallback(async () => {
    const code = activeRoomCode;
    const pid = playerIdRef.current;
    if (reloadTimerRef.current) {
      window.clearTimeout(reloadTimerRef.current);
      reloadTimerRef.current = null;
    }
    setActiveRoomCode(null);
    setRoomDoc(null);
    setPlayers([]);
    setDamageEvents([]);
    if (!code) return;

    try {
      await deleteDoc(doc(db, 'rooms', code, 'players', pid));
      const remaining = players.filter((p) => p.id !== pid);
      if (remaining.length === 0) {
        await deleteDoc(doc(db, 'rooms', code));
      } else if (roomDoc?.hostId === pid) {
        const nextHost = remaining[0];
        const batch = writeBatch(db);
        batch.update(doc(db, 'rooms', code), { hostId: nextHost.id, updatedAt: serverTimestamp() });
        batch.update(doc(db, 'rooms', code, 'players', nextHost.id), {
          isHost: true,
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
      }
    } catch {
      // Non-fatal cleanup error when leaving
    }
  }, [activeRoomCode, players, roomDoc?.hostId]);

  const updatePlayer = useCallback(
    async (patch: { name?: string; colorTag?: TargetColorKey; loadout?: LoadoutConfig; ready?: boolean; team?: TeamSide }) => {
      if (!activeRoomCode) return;
      const pid = playerIdRef.current;
      const data: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if (patch.name !== undefined) data.name = sanitizeName(patch.name);
      if (patch.colorTag !== undefined) data.colorTag = patch.colorTag;
      if (patch.ready !== undefined) data.ready = Boolean(patch.ready);
      if (patch.team !== undefined) data.team = patch.team;
      if (patch.loadout !== undefined) {
        const sanitized = sanitizeLoadout(patch.loadout);
        const stats = computeWeaponStats(sanitized);
        data.loadout = sanitized;
        data.ammo = stats.magSize;
        data.maxAmmo = stats.magSize;
        data.magazines = stats.startingMags;
      }

      try {
        await updateDoc(doc(db, 'rooms', activeRoomCode, 'players', pid), data);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `rooms/${activeRoomCode}/players/${pid}`);
      }
    },
    [activeRoomCode]
  );

  const updateRoomSettings = useCallback(
    async (patch: { mode?: MatchMode; durationSec?: number }) => {
      if (!activeRoomCode || !roomDoc || roomDoc.hostId !== playerIdRef.current) return;
      const data: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if (patch.mode) data.mode = patch.mode;
      if (patch.durationSec) data.durationSec = patch.durationSec;

      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'rooms', activeRoomCode), data);
        if (patch.mode) {
          players.forEach((p, idx) => {
            batch.update(doc(db, 'rooms', activeRoomCode, 'players', p.id), {
              team: patch.mode === 'team2v2' ? (idx % 2 === 0 ? 'alpha' : 'bravo') : 'none',
              updatedAt: serverTimestamp(),
            });
          });
        }
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `rooms/${activeRoomCode}`);
      }
    },
    [activeRoomCode, roomDoc, players]
  );

  const startMatch = useCallback(async () => {
    if (!activeRoomCode || !roomDoc || roomDoc.hostId !== playerIdRef.current) return;
    const matchStartedAt = Date.now() + COUNTDOWN_MS;
    const endsAt = matchStartedAt + roomDoc.durationSec * 1000;

    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'rooms', activeRoomCode), {
        status: 'playing',
        matchStartedAt,
        endsAt,
        winnerIds: [],
        winnerTeam: 'none',
        endReason: 'none',
        updatedAt: serverTimestamp(),
      });
      players.forEach((p) => {
        const stats = computeWeaponStats(p.loadout);
        batch.update(doc(db, 'rooms', activeRoomCode, 'players', p.id), {
          hp: MAX_HP,
          maxHp: MAX_HP,
          alive: true,
          kills: 0,
          deaths: 0,
          damageDealt: 0,
          shotsFired: 0,
          shotsHit: 0,
          ammo: stats.magSize,
          maxAmmo: stats.magSize,
          magazines: stats.startingMags,
          reloading: false,
          ready: true,
          updatedAt: serverTimestamp(),
        });
      });
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `rooms/${activeRoomCode}`);
    }
  }, [activeRoomCode, roomDoc, players]);

  const rematch = useCallback(async () => {
    if (!activeRoomCode || !roomDoc || roomDoc.hostId !== playerIdRef.current) return;
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'rooms', activeRoomCode), {
        status: 'lobby',
        matchStartedAt: 0,
        endsAt: 0,
        winnerIds: [],
        winnerTeam: 'none',
        endReason: 'none',
        updatedAt: serverTimestamp(),
      });
      players.forEach((p) => {
        const stats = computeWeaponStats(p.loadout);
        batch.update(doc(db, 'rooms', activeRoomCode, 'players', p.id), {
          hp: MAX_HP,
          maxHp: MAX_HP,
          alive: true,
          kills: 0,
          deaths: 0,
          damageDealt: 0,
          shotsFired: 0,
          shotsHit: 0,
          ammo: stats.magSize,
          maxAmmo: stats.magSize,
          magazines: stats.startingMags,
          reloading: false,
          ready: true,
          updatedAt: serverTimestamp(),
        });
      });
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `rooms/${activeRoomCode}`);
    }
  }, [activeRoomCode, roomDoc, players]);

  const sendReload = useCallback(async () => {
    if (!activeRoomCode) return;
    const pid = playerIdRef.current;
    const me = players.find((p) => p.id === pid);
    if (!me || !me.alive || me.reloading || me.magazines <= 0) return;
    const stats = computeWeaponStats(me.loadout);
    if (me.ammo >= stats.magSize) return;

    try {
      await updateDoc(doc(db, 'rooms', activeRoomCode, 'players', pid), {
        reloading: true,
        updatedAt: serverTimestamp(),
      });
      if (reloadTimerRef.current) window.clearTimeout(reloadTimerRef.current);
      reloadTimerRef.current = window.setTimeout(async () => {
        reloadTimerRef.current = null;
        try {
          await updateDoc(doc(db, 'rooms', activeRoomCode, 'players', pid), {
            ammo: stats.magSize,
            magazines: Math.max(0, me.magazines - 1),
            reloading: false,
            updatedAt: serverTimestamp(),
          });
        } catch {
          // ignore if match ended
        }
      }, stats.reloadMs);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `rooms/${activeRoomCode}/players/${pid}`);
    }
  }, [activeRoomCode, players]);

  const sendPickupMag = useCallback(
    async (_pickupId: string) => {
      if (!activeRoomCode) return;
      const pid = playerIdRef.current;
      const me = players.find((p) => p.id === pid);
      if (!me || !me.alive) return;
      try {
        await updateDoc(doc(db, 'rooms', activeRoomCode, 'players', pid), {
          magazines: Math.min(6, me.magazines + 1),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `rooms/${activeRoomCode}/players/${pid}`);
      }
    },
    [activeRoomCode, players]
  );

  const sendShot = useCallback(
    async (shotId: string, targetId: string | null, isHeadshot: boolean, _ads: boolean) => {
      if (!activeRoomCode || !roomDoc || roomDoc.status !== 'playing' || Date.now() < roomDoc.matchStartedAt) {
        return;
      }
      const pid = playerIdRef.current;
      const me = players.find((p) => p.id === pid);
      if (!me || !me.alive || me.reloading || me.ammo <= 0) return;

      const stats = computeWeaponStats(me.loadout);
      const now = Date.now();
      if (now - lastShotAtRef.current < stats.fireIntervalMs * 0.72) return;
      lastShotAtRef.current = now;

      const attackerRef = doc(db, 'rooms', activeRoomCode, 'players', pid);

      // Miss shot — update attacker ammo only
      if (!targetId || targetId === pid) {
        try {
          await updateDoc(attackerRef, {
            ammo: Math.max(0, me.ammo - 1),
            shotsFired: Math.min(10000, me.shotsFired + 1),
            updatedAt: serverTimestamp(),
          });
        } catch {
          // ignore rapid miss race
        }
        return;
      }

      // Hit shot — atomic transaction updates attacker, victim HP, appends damageEvent, checks victory
      const victimRef = doc(db, 'rooms', activeRoomCode, 'players', targetId);
      const roomRef = doc(db, 'rooms', activeRoomCode);
      const safeEventId = shotId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 72);
      const eventRef = doc(db, 'rooms', activeRoomCode, 'damageEvents', safeEventId);

      try {
        await runTransaction(db, async (tx) => {
          const [aSnap, vSnap, rSnap] = await Promise.all([tx.get(attackerRef), tx.get(victimRef), tx.get(roomRef)]);
          if (!aSnap.exists() || !vSnap.exists() || !rSnap.exists()) return;

          const a = aSnap.data() as FirestorePlayerDoc;
          const v = vSnap.data() as FirestorePlayerDoc;
          const r = rSnap.data() as FirestoreRoomDoc;
          if (r.status !== 'playing' || !a.alive || a.ammo <= 0 || !v.alive) return;
          if (r.mode === 'team2v2' && a.team === v.team) return;

          const variance = 0.94 + Math.random() * 0.12;
          const damage = Math.max(8, Math.min(250, Math.round(stats.damage * (isHeadshot ? stats.headshotMult : 1) * variance)));
          const nextHp = Math.max(0, v.hp - damage);
          const victimAlive = nextHp > 0;
          const eliminated = !victimAlive;

          tx.update(attackerRef, {
            ammo: Math.max(0, a.ammo - 1),
            shotsFired: Math.min(10000, a.shotsFired + 1),
            shotsHit: Math.min(10000, a.shotsHit + 1),
            damageDealt: Math.min(100000, a.damageDealt + damage),
            kills: eliminated ? Math.min(500, a.kills + 1) : a.kills,
            updatedAt: serverTimestamp(),
          });

          tx.update(victimRef, {
            hp: nextHp,
            alive: victimAlive,
            deaths: eliminated ? Math.min(500, v.deaths + 1) : v.deaths,
            updatedAt: serverTimestamp(),
          });

          tx.set(eventRef, {
            eventId: safeEventId,
            attackerId: a.id,
            attackerName: a.name,
            victimId: v.id,
            victimName: v.name,
            damage,
            isHeadshot,
            victimHp: nextHp,
            victimAlive,
            weaponId: a.loadout.weaponId,
            timestampMs: Date.now(),
            createdAt: serverTimestamp(),
          });

          // Check last standing match end
          if (eliminated && players.length >= 2) {
            const simulatedAlive = players.filter((p) => (p.id === v.id ? false : p.alive));
            if (r.mode === 'team2v2') {
              const alphaAlive = simulatedAlive.filter((p) => p.team === 'alpha');
              const bravoAlive = simulatedAlive.filter((p) => p.team === 'bravo');
              if (alphaAlive.length === 0 || bravoAlive.length === 0) {
                const winnerTeam: TeamSide = alphaAlive.length > 0 ? 'alpha' : 'bravo';
                const winnerIds = players.filter((p) => p.team === winnerTeam).map((p) => p.id);
                tx.update(roomRef, {
                  status: 'finished',
                  winnerIds: winnerIds.slice(0, 8),
                  winnerTeam,
                  endReason: 'last_standing',
                  updatedAt: serverTimestamp(),
                });
              }
            } else if (simulatedAlive.length <= 1) {
              tx.update(roomRef, {
                status: 'finished',
                winnerIds: simulatedAlive.map((p) => p.id).slice(0, 8),
                winnerTeam: 'none',
                endReason: 'last_standing',
                updatedAt: serverTimestamp(),
              });
            }
          }
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `rooms/${activeRoomCode}/damageEvents`);
      }
    },
    [activeRoomCode, roomDoc, players]
  );

  const clearError = useCallback(() => setError(null), []);

  return {
    connected,
    playerId: playerIdRef.current,
    room,
    pingMs,
    error,
    clearError,
    lastDamageEvent,
    createRoom: (p) => void createRoom(p),
    joinRoom: (p) => void joinRoom(p),
    leaveRoom: () => void leaveRoom(),
    updatePlayer: (p) => void updatePlayer(p),
    updateRoomSettings: (p) => void updateRoomSettings(p),
    startMatch: () => void startMatch(),
    rematch: () => void rematch(),
    sendShot: (id, target, head, ads) => void sendShot(id, target, head, ads),
    sendReload: () => void sendReload(),
    sendPickupMag: (id) => void sendPickupMag(id),
  };
}
