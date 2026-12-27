export type WeaponId = 'rattler' | 'gepard' | 'squall' | 'osprey';
export type OpticType = 'iron' | 'holo' | 'scope2x';
export type GripType = 'standard' | 'vertical';
export type MagType = 'standard' | 'extended';
export type FinishType = 'graphite' | 'sand' | 'cobalt';

export interface LoadoutConfig {
  weaponId: WeaponId;
  optic: OpticType;
  grip: GripType;
  mag: MagType;
  finish: FinishType;
}

export type TargetColorKey = 'red' | 'blue' | 'green' | 'amber';
export type MatchMode = 'ffa' | 'team2v2';
export type RoomStatus = 'lobby' | 'countdown' | 'playing' | 'finished';
export type TeamSide = 'alpha' | 'bravo' | 'none';

export interface PlayerPublicState {
  id: string;
  name: string;
  connected: boolean;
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

export interface KillFeedItem {
  id: string;
  timestamp: number;
  attackerId: string;
  attackerName: string;
  victimId: string;
  victimName: string;
  weaponId: WeaponId;
  isHeadshot: boolean;
}

export interface DamageEventPayload {
  eventId: string;
  attackerId: string;
  attackerName: string;
  victimId: string;
  victimName: string;
  damage: number;
  isHeadshot: boolean;
  victimHp: number;
  victimAlive: boolean;
  weaponId: WeaponId;
  timestamp: number;
}

export interface RoomMatchResult {
  winnerIds: string[];
  winnerTeam: TeamSide;
  reason: 'last_standing' | 'time_up';
  finishedAt: number;
}

export interface RoomState {
  code: string;
  status: RoomStatus;
  mode: MatchMode;
  durationSec: number;
  remainingSec: number;
  countdownSec: number;
  suddenDeath: boolean;
  players: PlayerPublicState[];
  killFeed: KillFeedItem[];
  result: RoomMatchResult | null;
}

export type ClientMessage =
  | { type: 'room:create'; name: string; colorTag: TargetColorKey; loadout: LoadoutConfig; mode: MatchMode; durationSec: number }
  | { type: 'room:join'; code: string; name: string; colorTag: TargetColorKey; loadout: LoadoutConfig; playerId?: string }
  | { type: 'room:leave' }
  | { type: 'player:update'; name?: string; colorTag?: TargetColorKey; loadout?: LoadoutConfig; ready?: boolean; team?: TeamSide }
  | { type: 'room:settings'; mode?: MatchMode; durationSec?: number }
  | { type: 'match:start' }
  | { type: 'match:rematch' }
  | { type: 'combat:shot'; shotId: string; targetId: string | null; isHeadshot: boolean; ads: boolean }
  | { type: 'combat:reload' }
  | { type: 'combat:pickup_mag'; pickupId: string }
  | { type: 'ping'; t: number };

export type ServerMessage =
  | { type: 'session:init'; playerId: string; room: RoomState }
  | { type: 'room:state'; room: RoomState }
  | { type: 'combat:damage'; payload: DamageEventPayload }
  | { type: 'combat:shot_rejected'; shotId: string; reason: string }
  | { type: 'combat:mag_picked'; playerId: string; magazines: number }
  | { type: 'room:error'; message: string }
  | { type: 'room:closed'; reason: string }
  | { type: 'pong'; t: number };
