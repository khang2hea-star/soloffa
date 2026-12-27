import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ClientMessage,
  DamageEventPayload,
  LoadoutConfig,
  MatchMode,
  RoomState,
  ServerMessage,
  TargetColorKey,
  TeamSide,
} from '../../shared/types.ts';

interface UseGameSocketResult {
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
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const pingTimerRef = useRef<number | null>(null);
  const pendingJoinRef = useRef<{ code: string; name: string; colorTag: TargetColorKey; loadout: LoadoutConfig; playerId?: string } | null>(null);
  const lastRoomCodeRef = useRef<string | null>(null);
  const playerIdRef = useRef<string | null>(null);

  const [connected, setConnected] = useState(false);
  const [playerId, setPlayerId] = useState<string | null>(null);
  const [room, setRoom] = useState<RoomState | null>(null);
  const [pingMs, setPingMs] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastDamageEvent, setLastDamageEvent] = useState<DamageEventPayload | null>(null);

  const send = useCallback((msg: ClientMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }, []);

  useEffect(() => {
    let unmounted = false;

    const connect = () => {
      if (unmounted) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${protocol}//${window.location.host}/ws`;
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        if (unmounted) return;
        setConnected(true);
        if (lastRoomCodeRef.current && playerIdRef.current && pendingJoinRef.current) {
          ws.send(
            JSON.stringify({
              type: 'room:join',
              ...pendingJoinRef.current,
              code: lastRoomCodeRef.current,
              playerId: playerIdRef.current,
            } satisfies ClientMessage)
          );
        }
        if (pingTimerRef.current) window.clearInterval(pingTimerRef.current);
        pingTimerRef.current = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping', t: Date.now() }));
          }
        }, 4000);
      };

      ws.onmessage = (evt) => {
        let msg: ServerMessage;
        try {
          msg = JSON.parse(evt.data) as ServerMessage;
        } catch {
          return;
        }
        if (msg.type === 'pong') {
          setPingMs(Math.max(1, Date.now() - msg.t));
        } else if (msg.type === 'session:init') {
          playerIdRef.current = msg.playerId;
          lastRoomCodeRef.current = msg.room.code;
          setPlayerId(msg.playerId);
          setRoom(msg.room);
          setError(null);
        } else if (msg.type === 'room:state') {
          setRoom(msg.room);
        } else if (msg.type === 'combat:damage') {
          setLastDamageEvent(msg.payload);
        } else if (msg.type === 'room:error') {
          setError(msg.message);
        } else if (msg.type === 'room:closed') {
          setRoom(null);
          lastRoomCodeRef.current = null;
          setError(msg.reason);
        }
      };

      ws.onclose = () => {
        if (unmounted) return;
        setConnected(false);
        if (pingTimerRef.current) {
          window.clearInterval(pingTimerRef.current);
          pingTimerRef.current = null;
        }
        reconnectTimerRef.current = window.setTimeout(connect, 1800);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    return () => {
      unmounted = true;
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      if (pingTimerRef.current) window.clearInterval(pingTimerRef.current);
      wsRef.current?.close();
    };
  }, []);

  const createRoom = useCallback(
    (params: { name: string; colorTag: TargetColorKey; loadout: LoadoutConfig; mode: MatchMode; durationSec: number }) => {
      pendingJoinRef.current = {
        code: '',
        name: params.name,
        colorTag: params.colorTag,
        loadout: params.loadout,
      };
      setError(null);
      send({ type: 'room:create', ...params });
    },
    [send]
  );

  const joinRoom = useCallback(
    (params: { code: string; name: string; colorTag: TargetColorKey; loadout: LoadoutConfig; reconnectId?: string }) => {
      const normalized = params.code.trim().toUpperCase();
      pendingJoinRef.current = {
        code: normalized,
        name: params.name,
        colorTag: params.colorTag,
        loadout: params.loadout,
      };
      setError(null);
      send({
        type: 'room:join',
        code: normalized,
        name: params.name,
        colorTag: params.colorTag,
        loadout: params.loadout,
        playerId: params.reconnectId,
      });
    },
    [send]
  );

  const leaveRoom = useCallback(() => {
    lastRoomCodeRef.current = null;
    pendingJoinRef.current = null;
    send({ type: 'room:leave' });
    setRoom(null);
  }, [send]);

  const updatePlayer = useCallback(
    (patch: { name?: string; colorTag?: TargetColorKey; loadout?: LoadoutConfig; ready?: boolean; team?: TeamSide }) => {
      send({ type: 'player:update', ...patch });
    },
    [send]
  );

  const updateRoomSettings = useCallback(
    (patch: { mode?: MatchMode; durationSec?: number }) => {
      send({ type: 'room:settings', ...patch });
    },
    [send]
  );

  const startMatch = useCallback(() => send({ type: 'match:start' }), [send]);
  const rematch = useCallback(() => send({ type: 'match:rematch' }), [send]);
  const sendShot = useCallback(
    (shotId: string, targetId: string | null, isHeadshot: boolean, ads: boolean) => {
      send({ type: 'combat:shot', shotId, targetId, isHeadshot, ads });
    },
    [send]
  );
  const sendReload = useCallback(() => send({ type: 'combat:reload' }), [send]);
  const sendPickupMag = useCallback((pickupId: string) => send({ type: 'combat:pickup_mag', pickupId }), [send]);
  const clearError = useCallback(() => setError(null), []);

  return {
    connected,
    playerId,
    room,
    pingMs,
    error,
    clearError,
    lastDamageEvent,
    createRoom,
    joinRoom,
    leaveRoom,
    updatePlayer,
    updateRoomSettings,
    startMatch,
    rematch,
    sendShot,
    sendReload,
    sendPickupMag,
  };
}
