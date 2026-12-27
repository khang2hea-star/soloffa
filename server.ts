import crypto from 'crypto';
import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocket, WebSocketServer } from 'ws';
import type {
  ClientMessage,
  DamageEventPayload,
  KillFeedItem,
  LoadoutConfig,
  MatchMode,
  PlayerPublicState,
  RoomMatchResult,
  RoomState,
  ServerMessage,
  TargetColorKey,
  TeamSide,
} from './shared/types.ts';
import { DEFAULT_LOADOUT, WEAPON_CATALOG, computeWeaponStats } from './shared/weapons.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MAX_HP = 500;
const SUDDEN_DEATH_SEC = 30;
const ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

interface InternalPlayer extends PlayerPublicState {
  ws: WebSocket | null;
  lastShotAt: number;
  lastHitTakenAt: number;
  reloadTimer: NodeJS.Timeout | null;
  disconnectTimer: NodeJS.Timeout | null;
  processedShots: Set<string>;
  processedPickups: Set<string>;
}

interface InternalRoom {
  code: string;
  status: RoomState['status'];
  mode: MatchMode;
  durationSec: number;
  remainingSec: number;
  countdownSec: number;
  suddenDeath: boolean;
  players: Map<string, InternalPlayer>;
  killFeed: KillFeedItem[];
  result: RoomMatchResult | null;
  tickTimer: NodeJS.Timeout | null;
  cleanupTimer: NodeJS.Timeout | null;
}

const rooms = new Map<string, InternalRoom>();
const socketSession = new WeakMap<WebSocket, { roomCode: string; playerId: string }>();

function makeRoomCode(): string {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    let code = '';
    for (let i = 0; i < 5; i += 1) {
      code += ROOM_CHARS[Math.floor(Math.random() * ROOM_CHARS.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase().slice(0, 5);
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

function sanitizeColor(raw?: string): TargetColorKey {
  if (raw === 'red' || raw === 'blue' || raw === 'green' || raw === 'amber') return raw;
  return 'red';
}

function pickAutoColor(room: InternalRoom): TargetColorKey {
  const all: TargetColorKey[] = ['red', 'blue', 'green', 'amber'];
  const used = new Set(Array.from(room.players.values()).map((p) => p.colorTag));
  return all.find((c) => !used.has(c)) || all[room.players.size % all.length];
}

function serializePlayer(p: InternalPlayer): PlayerPublicState {
  return {
    id: p.id,
    name: p.name,
    connected: p.connected,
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
}

function serializeRoom(room: InternalRoom): RoomState {
  return {
    code: room.code,
    status: room.status,
    mode: room.mode,
    durationSec: room.durationSec,
    remainingSec: room.remainingSec,
    countdownSec: room.countdownSec,
    suddenDeath: room.suddenDeath,
    players: Array.from(room.players.values()).map(serializePlayer),
    killFeed: room.killFeed.slice(-8),
    result: room.result,
  };
}

function sendJson(ws: WebSocket | null, msg: ServerMessage) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

function broadcast(room: InternalRoom, msg: ServerMessage) {
  const payload = JSON.stringify(msg);
  for (const player of room.players.values()) {
    if (player.ws && player.ws.readyState === WebSocket.OPEN) {
      player.ws.send(payload);
    }
  }
}

function broadcastState(room: InternalRoom) {
  broadcast(room, { type: 'room:state', room: serializeRoom(room) });
}

function stopRoomTick(room: InternalRoom) {
  if (room.tickTimer) {
    clearInterval(room.tickTimer);
    room.tickTimer = null;
  }
}

function resetPlayerCombat(p: InternalPlayer) {
  if (p.reloadTimer) {
    clearTimeout(p.reloadTimer);
    p.reloadTimer = null;
  }
  const stats = computeWeaponStats(p.loadout);
  p.hp = MAX_HP;
  p.maxHp = MAX_HP;
  p.alive = true;
  p.kills = 0;
  p.deaths = 0;
  p.damageDealt = 0;
  p.shotsFired = 0;
  p.shotsHit = 0;
  p.ammo = stats.magSize;
  p.maxAmmo = stats.magSize;
  p.magazines = stats.startingMags;
  p.reloading = false;
  p.lastShotAt = 0;
  p.lastHitTakenAt = 0;
  p.processedShots.clear();
  p.processedPickups.clear();
}

function reassignHostIfNeeded(room: InternalRoom) {
  const players = Array.from(room.players.values());
  if (players.some((p) => p.isHost && p.connected)) return;
  for (const p of players) p.isHost = false;
  const nextHost = players.find((p) => p.connected) || players[0];
  if (nextHost) nextHost.isHost = true;
}

function scheduleCleanupIfEmpty(room: InternalRoom) {
  if (room.cleanupTimer) clearTimeout(room.cleanupTimer);
  const anyConnected = Array.from(room.players.values()).some((p) => p.connected);
  if (!anyConnected && room.players.size === 0) {
    room.cleanupTimer = setTimeout(() => {
      if (room.players.size === 0) {
        stopRoomTick(room);
        rooms.delete(room.code);
      }
    }, 60_000);
  }
}

function balanceTeams(room: InternalRoom) {
  const list = Array.from(room.players.values());
  list.forEach((p, idx) => {
    if (room.mode === 'team2v2') {
      p.team = idx % 2 === 0 ? 'alpha' : 'bravo';
    } else {
      p.team = 'none';
    }
  });
}

function checkMatchEnd(room: InternalRoom, forceTimeUp = false) {
  if (room.status !== 'playing') return;
  const players = Array.from(room.players.values());
  const alivePlayers = players.filter((p) => p.alive);

  let finished = false;
  let winnerIds: string[] = [];
  let winnerTeam: TeamSide = 'none';
  let reason: RoomMatchResult['reason'] = forceTimeUp ? 'time_up' : 'last_standing';

  if (players.length >= 2) {
    if (room.mode === 'team2v2') {
      const alphaAlive = alivePlayers.filter((p) => p.team === 'alpha');
      const bravoAlive = alivePlayers.filter((p) => p.team === 'bravo');
      if (alphaAlive.length === 0 || bravoAlive.length === 0) {
        finished = true;
        winnerTeam = alphaAlive.length > 0 ? 'alpha' : bravoAlive.length > 0 ? 'bravo' : 'none';
        winnerIds = players.filter((p) => p.team === winnerTeam).map((p) => p.id);
      }
    } else if (alivePlayers.length <= 1) {
      finished = true;
      winnerIds = alivePlayers.map((p) => p.id);
    }
  } else if (alivePlayers.length === 0 && players.length > 0) {
    finished = true;
  }

  if (!finished && forceTimeUp) {
    finished = true;
    reason = 'time_up';
    if (room.mode === 'team2v2') {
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
        (a, b) => b.kills - a.kills || (b.alive ? 1 : 0) - (a.alive ? 1 : 0) || b.damageDealt - a.damageDealt || b.hp - a.hp
      );
      if (sorted[0]) winnerIds = [sorted[0].id];
    }
  }

  if (finished) {
    stopRoomTick(room);
    room.status = 'finished';
    room.result = {
      winnerIds,
      winnerTeam,
      reason,
      finishedAt: Date.now(),
    };
    broadcastState(room);
  }
}

function startMatch(room: InternalRoom) {
  stopRoomTick(room);
  room.status = 'countdown';
  room.countdownSec = 3;
  room.remainingSec = room.durationSec;
  room.suddenDeath = false;
  room.killFeed = [];
  room.result = null;
  for (const p of room.players.values()) {
    resetPlayerCombat(p);
  }
  broadcastState(room);

  room.tickTimer = setInterval(() => {
    if (room.status === 'countdown') {
      room.countdownSec -= 1;
      if (room.countdownSec <= 0) {
        room.status = 'playing';
        room.countdownSec = 0;
      }
      broadcastState(room);
      return;
    }

    if (room.status === 'playing') {
      room.remainingSec = Math.max(0, room.remainingSec - 1);
      if (room.remainingSec <= SUDDEN_DEATH_SEC) {
        room.suddenDeath = true;
      }

      // Passive out-of-combat regen before Sudden Death
      const now = Date.now();
      let regenChanged = false;
      if (!room.suddenDeath) {
        for (const p of room.players.values()) {
          if (p.alive && p.hp < p.maxHp && now - p.lastHitTakenAt >= 5000) {
            p.hp = Math.min(p.maxHp, p.hp + 15);
            regenChanged = true;
          }
        }
      }

      if (room.remainingSec <= 0) {
        checkMatchEnd(room, true);
      } else if (regenChanged || room.remainingSec % 1 === 0) {
        broadcastState(room);
      }
    }
  }, 1000);
}

function removePlayerImmediately(room: InternalRoom, playerId: string) {
  const player = room.players.get(playerId);
  if (!player) return;
  if (player.reloadTimer) clearTimeout(player.reloadTimer);
  if (player.disconnectTimer) clearTimeout(player.disconnectTimer);
  room.players.delete(playerId);
  reassignHostIfNeeded(room);
  if (room.status === 'playing') {
    checkMatchEnd(room, false);
  }
  broadcastState(room);
  scheduleCleanupIfEmpty(room);
}

function handleMessage(ws: WebSocket, raw: string) {
  let msg: ClientMessage;
  try {
    msg = JSON.parse(raw) as ClientMessage;
  } catch {
    return;
  }

  if (msg.type === 'ping') {
    sendJson(ws, { type: 'pong', t: msg.t });
    return;
  }

  if (msg.type === 'room:create') {
    const code = makeRoomCode();
    const playerId = crypto.randomUUID();
    const loadout = sanitizeLoadout(msg.loadout);
    const stats = computeWeaponStats(loadout);
    const durationSec = [90, 120, 180, 300].includes(msg.durationSec) ? msg.durationSec : 180;
    const mode: MatchMode = msg.mode === 'team2v2' ? 'team2v2' : 'ffa';

    const room: InternalRoom = {
      code,
      status: 'lobby',
      mode,
      durationSec,
      remainingSec: durationSec,
      countdownSec: 0,
      suddenDeath: false,
      players: new Map(),
      killFeed: [],
      result: null,
      tickTimer: null,
      cleanupTimer: null,
    };

    const player: InternalPlayer = {
      id: playerId,
      name: sanitizeName(msg.name),
      connected: true,
      ready: true,
      isHost: true,
      colorTag: sanitizeColor(msg.colorTag),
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
      ws,
      lastShotAt: 0,
      lastHitTakenAt: 0,
      reloadTimer: null,
      disconnectTimer: null,
      processedShots: new Set(),
      processedPickups: new Set(),
    };

    room.players.set(playerId, player);
    rooms.set(code, room);
    socketSession.set(ws, { roomCode: code, playerId });
    sendJson(ws, { type: 'session:init', playerId, room: serializeRoom(room) });
    return;
  }

  if (msg.type === 'room:join') {
    const code = String(msg.code || '').trim().toUpperCase();
    const room = rooms.get(code);
    if (!room) {
      sendJson(ws, { type: 'room:error', message: `Không tìm thấy phòng "${code}". Hãy kiểm tra lại mã phòng.` });
      return;
    }

    if (room.cleanupTimer) {
      clearTimeout(room.cleanupTimer);
      room.cleanupTimer = null;
    }

    // Reconnection path
    if (msg.playerId && room.players.has(msg.playerId)) {
      const existing = room.players.get(msg.playerId)!;
      if (existing.disconnectTimer) {
        clearTimeout(existing.disconnectTimer);
        existing.disconnectTimer = null;
      }
      existing.ws = ws;
      existing.connected = true;
      socketSession.set(ws, { roomCode: code, playerId: existing.id });
      sendJson(ws, { type: 'session:init', playerId: existing.id, room: serializeRoom(room) });
      broadcastState(room);
      return;
    }

    if (room.players.size >= 8) {
      sendJson(ws, { type: 'room:error', message: 'Phòng đã đầy (tối đa 8 người chơi).' });
      return;
    }

    const playerId = crypto.randomUUID();
    const loadout = sanitizeLoadout(msg.loadout);
    const stats = computeWeaponStats(loadout);
    const colorTag = msg.colorTag ? sanitizeColor(msg.colorTag) : pickAutoColor(room);
    const team: TeamSide =
      room.mode === 'team2v2'
        ? Array.from(room.players.values()).filter((p) => p.team === 'alpha').length <=
          Array.from(room.players.values()).filter((p) => p.team === 'bravo').length
          ? 'alpha'
          : 'bravo'
        : 'none';

    const player: InternalPlayer = {
      id: playerId,
      name: sanitizeName(msg.name),
      connected: true,
      ready: true,
      isHost: room.players.size === 0,
      colorTag,
      team,
      loadout,
      hp: MAX_HP,
      maxHp: MAX_HP,
      alive: room.status !== 'playing',
      kills: 0,
      deaths: 0,
      damageDealt: 0,
      shotsFired: 0,
      shotsHit: 0,
      ammo: stats.magSize,
      maxAmmo: stats.magSize,
      magazines: stats.startingMags,
      reloading: false,
      ws,
      lastShotAt: 0,
      lastHitTakenAt: 0,
      reloadTimer: null,
      disconnectTimer: null,
      processedShots: new Set(),
      processedPickups: new Set(),
    };

    room.players.set(playerId, player);
    socketSession.set(ws, { roomCode: code, playerId });
    sendJson(ws, { type: 'session:init', playerId, room: serializeRoom(room) });
    broadcastState(room);
    return;
  }

  const session = socketSession.get(ws);
  if (!session) return;
  const room = rooms.get(session.roomCode);
  if (!room) return;
  const player = room.players.get(session.playerId);
  if (!player) return;

  if (msg.type === 'room:leave') {
    socketSession.delete(ws);
    removePlayerImmediately(room, player.id);
    return;
  }

  if (msg.type === 'player:update') {
    if (msg.name !== undefined) player.name = sanitizeName(msg.name);
    if (msg.colorTag !== undefined) player.colorTag = sanitizeColor(msg.colorTag);
    if (msg.ready !== undefined) player.ready = Boolean(msg.ready);
    if (msg.team !== undefined && room.status === 'lobby' && room.mode === 'team2v2') {
      player.team = msg.team === 'bravo' ? 'bravo' : 'alpha';
    }
    if (msg.loadout !== undefined && room.status !== 'playing') {
      player.loadout = sanitizeLoadout(msg.loadout);
      const stats = computeWeaponStats(player.loadout);
      player.ammo = stats.magSize;
      player.maxAmmo = stats.magSize;
      player.magazines = stats.startingMags;
    }
    broadcastState(room);
    return;
  }

  if (msg.type === 'room:settings') {
    if (!player.isHost || room.status !== 'lobby') return;
    if (msg.mode === 'ffa' || msg.mode === 'team2v2') {
      room.mode = msg.mode;
      balanceTeams(room);
    }
    if (msg.durationSec && [90, 120, 180, 300].includes(msg.durationSec)) {
      room.durationSec = msg.durationSec;
      room.remainingSec = msg.durationSec;
    }
    broadcastState(room);
    return;
  }

  if (msg.type === 'match:start') {
    if (!player.isHost) return;
    if (room.status === 'playing' || room.status === 'countdown') return;
    startMatch(room);
    return;
  }

  if (msg.type === 'match:rematch') {
    if (!player.isHost) return;
    stopRoomTick(room);
    room.status = 'lobby';
    room.remainingSec = room.durationSec;
    room.countdownSec = 0;
    room.suddenDeath = false;
    room.killFeed = [];
    room.result = null;
    for (const p of room.players.values()) {
      resetPlayerCombat(p);
      p.ready = true;
    }
    broadcastState(room);
    return;
  }

  if (msg.type === 'combat:reload') {
    if (room.status !== 'playing' || !player.alive || player.reloading) return;
    const stats = computeWeaponStats(player.loadout);
    if (player.ammo >= stats.magSize || player.magazines <= 0) return;

    player.reloading = true;
    broadcastState(room);

    player.reloadTimer = setTimeout(() => {
      player.reloadTimer = null;
      if (!player.alive || room.status !== 'playing') {
        player.reloading = false;
        return;
      }
      if (player.magazines > 0) {
        player.magazines -= 1;
        player.ammo = stats.magSize;
      }
      player.reloading = false;
      broadcastState(room);
    }, stats.reloadMs);
    return;
  }

  if (msg.type === 'combat:pickup_mag') {
    if (room.status !== 'playing' || !player.alive) return;
    if (player.processedPickups.has(msg.pickupId)) return;
    player.processedPickups.add(msg.pickupId);
    if (player.processedPickups.size > 120) {
      const first = player.processedPickups.values().next().value;
      if (first) player.processedPickups.delete(first);
    }
    player.magazines = Math.min(6, player.magazines + 1);
    broadcast(room, { type: 'combat:mag_picked', playerId: player.id, magazines: player.magazines });
    broadcastState(room);
    return;
  }

  if (msg.type === 'combat:shot') {
    if (room.status !== 'playing' || !player.alive) {
      sendJson(ws, { type: 'combat:shot_rejected', shotId: msg.shotId, reason: 'not_playing' });
      return;
    }
    if (player.processedShots.has(msg.shotId)) return;
    player.processedShots.add(msg.shotId);
    if (player.processedShots.size > 200) {
      const first = player.processedShots.values().next().value;
      if (first) player.processedShots.delete(first);
    }

    const stats = computeWeaponStats(player.loadout);
    const now = Date.now();
    if (player.reloading) {
      sendJson(ws, { type: 'combat:shot_rejected', shotId: msg.shotId, reason: 'reloading' });
      return;
    }
    if (player.ammo <= 0) {
      sendJson(ws, { type: 'combat:shot_rejected', shotId: msg.shotId, reason: 'empty' });
      return;
    }
    if (now - player.lastShotAt < stats.fireIntervalMs * 0.68) {
      sendJson(ws, { type: 'combat:shot_rejected', shotId: msg.shotId, reason: 'rate_limit' });
      return;
    }

    player.lastShotAt = now;
    player.ammo -= 1;
    player.shotsFired += 1;

    if (msg.targetId && msg.targetId !== player.id) {
      const victim = room.players.get(msg.targetId);
      const isFriendly = room.mode === 'team2v2' && victim && victim.team === player.team;
      if (victim && victim.alive && !isFriendly) {
        const variance = 0.94 + Math.random() * 0.12;
        const rawDamage = stats.damage * (msg.isHeadshot ? stats.headshotMult : 1) * variance;
        const finalDamage = Math.max(8, Math.round(rawDamage));

        victim.hp = Math.max(0, victim.hp - finalDamage);
        victim.lastHitTakenAt = now;
        player.damageDealt += finalDamage;
        player.shotsHit += 1;

        if (victim.hp <= 0) {
          victim.alive = false;
          victim.deaths += 1;
          player.kills += 1;
          room.killFeed.push({
            id: crypto.randomUUID(),
            timestamp: now,
            attackerId: player.id,
            attackerName: player.name,
            victimId: victim.id,
            victimName: victim.name,
            weaponId: player.loadout.weaponId,
            isHeadshot: msg.isHeadshot,
          });
          if (room.killFeed.length > 16) room.killFeed.shift();
        }

        const payload: DamageEventPayload = {
          eventId: crypto.randomUUID(),
          attackerId: player.id,
          attackerName: player.name,
          victimId: victim.id,
          victimName: victim.name,
          damage: finalDamage,
          isHeadshot: msg.isHeadshot,
          victimHp: victim.hp,
          victimAlive: victim.alive,
          weaponId: player.loadout.weaponId,
          timestamp: now,
        };

        broadcast(room, { type: 'combat:damage', payload });
        checkMatchEnd(room, false);
      }
    }

    broadcastState(room);
  }
}

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size });
  });

  app.get('/api/room/:code', (req, res) => {
    const code = String(req.params.code || '').toUpperCase();
    const room = rooms.get(code);
    if (!room) {
      res.status(404).json({ exists: false });
      return;
    }
    res.json({
      exists: true,
      code: room.code,
      status: room.status,
      mode: room.mode,
      playerCount: room.players.size,
    });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });
  const hmrWss = new WebSocketServer({ noServer: true });

  wss.on('connection', (ws) => {
    ws.on('message', (data) => {
      handleMessage(ws, data.toString());
    });

    ws.on('close', () => {
      const session = socketSession.get(ws);
      if (!session) return;
      const room = rooms.get(session.roomCode);
      if (!room) return;
      const player = room.players.get(session.playerId);
      if (!player || player.ws !== ws) return;

      player.ws = null;
      player.connected = false;
      reassignHostIfNeeded(room);
      broadcastState(room);

      player.disconnectTimer = setTimeout(() => {
        if (!player.connected) {
          removePlayerImmediately(room, player.id);
        }
      }, 45_000);
    });
  });

  hmrWss.on('connection', (ws) => {
    // Keep dev @vite/client connection quiet when HMR is disabled
    ws.send(JSON.stringify({ type: 'connected' }));
  });

  const isProd = process.env.NODE_ENV === 'production';
  const distPath = path.resolve(__dirname, 'dist');

  server.on('upgrade', (req, socket, head) => {
    let pathname = '/';
    try {
      pathname = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`).pathname;
    } catch {
      pathname = '/';
    }

    if (pathname === '/ws') {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
      return;
    }

    const protocolHeader = String(req.headers['sec-websocket-protocol'] || '');
    if (!isProd && protocolHeader.includes('vite-hmr')) {
      hmrWss.handleUpgrade(req, socket, head, (ws) => {
        hmrWss.emit('connection', ws, req);
      });
      return;
    }

    socket.destroy();
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distPath)) {
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Quang Chiến AR server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
