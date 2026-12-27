import {
  Camera,
  Check,
  Copy,
  Crosshair,
  Link2,
  LogOut,
  Play,
  Shield,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useState } from 'react';
import type {
  LoadoutConfig,
  MatchMode,
  RoomState,
  TargetColorKey,
  TeamSide,
} from '../../shared/types.ts';
import { TARGET_COLOR_OPTIONS, WEAPON_CATALOG } from '../../shared/weapons.ts';
import { ARENA_BACKDROP_IMAGE, WEAPON_IMAGES } from '../data/assets.ts';

interface LobbyViewProps {
  connected: boolean;
  pingMs: number | null;
  playerId: string | null;
  playerName: string;
  onChangeName: (name: string) => void;
  colorTag: TargetColorKey;
  onChangeColorTag: (color: TargetColorKey) => void;
  loadout: LoadoutConfig;
  room: RoomState | null;
  initialJoinCode: string;
  error: string | null;
  onClearError: () => void;
  onCreateRoom: (mode: MatchMode, durationSec: number) => void;
  onJoinRoom: (code: string) => void;
  onLeaveRoom: () => void;
  onToggleReady: (ready: boolean) => void;
  onChangeTeam: (team: TeamSide) => void;
  onChangeRoomSettings: (patch: { mode?: MatchMode; durationSec?: number }) => void;
  onStartMatch: () => void;
  onStartPractice: () => void;
  onOpenArmory: () => void;
}

const COLOR_KEYS: TargetColorKey[] = ['red', 'blue', 'green', 'amber'];

export function LobbyView({
  connected,
  pingMs,
  playerId,
  playerName,
  onChangeName,
  colorTag,
  onChangeColorTag,
  loadout,
  room,
  initialJoinCode,
  error,
  onClearError,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onToggleReady,
  onChangeTeam,
  onChangeRoomSettings,
  onStartMatch,
  onStartPractice,
  onOpenArmory,
}: LobbyViewProps) {
  const [joinCode, setJoinCode] = useState(initialJoinCode);
  const [selectedMode, setSelectedMode] = useState<MatchMode>('ffa');
  const [selectedDuration, setSelectedDuration] = useState<number>(180);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const me = room?.players.find((p) => p.id === playerId) ?? null;
  const activeWeapon = WEAPON_CATALOG[loadout.weaponId];

  const handleCopyCode = async () => {
    if (!room) return;
    try {
      await navigator.clipboard.writeText(room.code);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Fallback ignored in restricted clipboard contexts
    }
  };

  const handleCopyLink = async () => {
    if (!room) return;
    const shareUrl = `${window.location.origin}${window.location.pathname}?room=${room.code}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // Fallback ignored in restricted clipboard contexts
    }
  };

  // Waiting Room View when inside a room
  if (room) {
    const canStart = me?.isHost && room.players.length >= 1;
    return (
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 pt-5 pb-24 lg:px-6 lg:pb-12">
        {/* Top Room Code Banner */}
        <div className="flex flex-col justify-between gap-5 rounded-2xl border border-slate-800 bg-gradient-to-r from-[#0F1D3A] to-[#0B1426] p-5 sm:flex-row sm:items-center sm:p-6">
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                {connected ? (
                  <Wifi className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <WifiOff className="h-3.5 w-3.5 text-amber-400" />
                )}
                {connected ? `Đã kết nối${pingMs ? ` · ${pingMs}ms` : ''}` : 'Đang kết nối lại…'}
              </span>
              <span aria-hidden="true">·</span>
              <span>{room.mode === 'team2v2' ? 'Đấu đội 2v2' : 'Đấu tự do FFA'}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{Math.floor(room.durationSec / 60)}:{String(room.durationSec % 60).padStart(2, '0')}</span>
            </div>
            <div className="mt-2 flex flex-wrap items-baseline gap-3">
              <span className="text-xs font-medium text-slate-400">Mã phòng</span>
              <span className="font-mono text-4xl font-extrabold tracking-[0.18em] text-white sm:text-5xl">
                {room.code}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              onClick={handleCopyCode}
              className="flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-sm font-medium text-slate-100 transition-colors hover:bg-slate-800 whitespace-nowrap"
            >
              {copiedCode ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
              {copiedCode ? 'Đã chép mã' : 'Chép mã'}
            </button>
            <button
              onClick={handleCopyLink}
              className="flex min-h-[44px] items-center gap-2 rounded-xl border border-blue-500/40 bg-blue-600/20 px-4 py-2 text-sm font-medium text-blue-100 transition-colors hover:bg-blue-600/30 whitespace-nowrap"
            >
              {copiedLink ? <Check className="h-4 w-4 text-emerald-400" /> : <Link2 className="h-4 w-4" />}
              {copiedLink ? 'Đã chép link' : 'Link mời bạn'}
            </button>
            <button
              onClick={onLeaveRoom}
              className="flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/70 px-4 py-2 text-sm font-medium text-slate-300 transition-colors hover:text-red-400 whitespace-nowrap"
            >
              <LogOut className="h-4 w-4" />
              Rời phòng
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Player Roster */}
          <div className="flex flex-col gap-4 rounded-2xl border border-slate-800 bg-slate-900/70 p-5 lg:col-span-7">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl font-bold text-white">
                Người chơi trong phòng ({room.players.length}/8)
              </h2>
              <span className="text-xs text-slate-400">Gửi mã để bạn bè vào chung</span>
            </div>

            <div className="space-y-2.5">
              {room.players.map((p) => {
                const isMe = p.id === playerId;
                const colorInfo = TARGET_COLOR_OPTIONS[p.colorTag];
                return (
                  <div
                    key={p.id}
                    className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 ${
                      isMe ? 'border-blue-500/50 bg-blue-600/12' : 'border-slate-800/80 bg-slate-950/55'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className="h-9 w-9 shrink-0 rounded-full border-2 border-white/25"
                        style={{ backgroundColor: colorInfo.hex }}
                        title={colorInfo.badgeText}
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-sm font-semibold text-white">
                            {p.name}
                          </span>
                          {isMe && <span className="text-xs text-blue-300">(Bạn)</span>}
                          {p.isHost && <span className="text-xs text-amber-400">Chủ phòng</span>}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-400">
                          <span>{WEAPON_CATALOG[p.loadout.weaponId].name}</span>
                          <span aria-hidden="true">·</span>
                          <span>{colorInfo.badgeText}</span>
                          {room.mode === 'team2v2' && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className={p.team === 'alpha' ? 'text-blue-400' : 'text-red-400'}>
                                Đội {p.team === 'alpha' ? 'Xanh' : 'Đỏ'}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                      {!p.connected && <span className="text-xs text-amber-400">Mất kết nối</span>}
                      {p.connected && (
                        <span className={`text-xs font-medium ${p.ready ? 'text-emerald-400' : 'text-slate-400'}`}>
                          {p.ready ? 'Sẵn sàng' : 'Chưa sẵn sàng'}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {room.players.length === 1 && (
              <div className="rounded-xl border border-dashed border-slate-700 bg-slate-950/40 px-4 py-3.5 text-xs leading-relaxed text-slate-400">
                Hiện mới có mình bạn trong phòng. Mở tab/điện thoại khác nhập mã{' '}
                <span className="font-mono font-bold text-white">{room.code}</span> để bắn nhau trực tiếp, hoặc bấm{' '}
                <span className="font-semibold text-slate-200">Bắt đầu trận</span> để kiểm tra HUD và camera AR ngay.
              </div>
            )}
          </div>

          {/* Right Panel: My Gear, Color Vest, Host Controls */}
          <div className="flex flex-col gap-5 rounded-2xl border border-slate-800 bg-slate-900/70 p-5 lg:col-span-5">
            {/* Color Vest Picker */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-medium text-slate-300">Màu nhận diện trên camera của bạn</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {COLOR_KEYS.map((key) => {
                  const cfg = TARGET_COLOR_OPTIONS[key];
                  const active = colorTag === key;
                  return (
                    <button
                      key={key}
                      onClick={() => onChangeColorTag(key)}
                      className={`flex min-h-[44px] items-center gap-2.5 rounded-xl border px-3 py-2 text-left text-xs font-medium transition-colors ${
                        active
                          ? 'border-white/70 bg-slate-800 text-white'
                          : 'border-slate-800 bg-slate-950/60 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <span
                        className="h-3.5 w-3.5 shrink-0 rounded-full"
                        style={{ backgroundColor: cfg.hex }}
                      />
                      <span>{cfg.badgeText}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Team Switcher for 2v2 */}
            {room.mode === 'team2v2' && (
              <div>
                <div className="mb-2 text-xs font-medium text-slate-300">Chọn đội</div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => onChangeTeam('alpha')}
                    className={`min-h-[44px] rounded-xl border text-sm font-semibold transition-colors ${
                      me?.team === 'alpha'
                        ? 'border-blue-500 bg-blue-600/25 text-blue-100'
                        : 'border-slate-800 bg-slate-950/60 text-slate-400'
                    }`}
                  >
                    Đội Xanh
                  </button>
                  <button
                    onClick={() => onChangeTeam('bravo')}
                    className={`min-h-[44px] rounded-xl border text-sm font-semibold transition-colors ${
                      me?.team === 'bravo'
                        ? 'border-red-500 bg-red-600/25 text-red-100'
                        : 'border-slate-800 bg-slate-950/60 text-slate-400'
                    }`}
                  >
                    Đội Đỏ
                  </button>
                </div>
              </div>
            )}

            {/* Host Match Settings */}
            {me?.isHost && (
              <div className="space-y-3 border-t border-slate-800 pt-4">
                <div className="text-xs font-medium text-slate-300">Cài đặt trận (Chủ phòng)</div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => onChangeRoomSettings({ mode: 'ffa' })}
                    className={`min-h-[42px] rounded-xl border text-xs font-semibold ${
                      room.mode === 'ffa'
                        ? 'border-blue-500 bg-blue-600/20 text-white'
                        : 'border-slate-800 bg-slate-950/60 text-slate-400'
                    }`}
                  >
                    Đấu tự do (FFA)
                  </button>
                  <button
                    onClick={() => onChangeRoomSettings({ mode: 'team2v2' })}
                    className={`min-h-[42px] rounded-xl border text-xs font-semibold ${
                      room.mode === 'team2v2'
                        ? 'border-blue-500 bg-blue-600/20 text-white'
                        : 'border-slate-800 bg-slate-950/60 text-slate-400'
                    }`}
                  >
                    Đấu đội 2v2
                  </button>
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {[90, 120, 180, 300].map((sec) => (
                    <button
                      key={sec}
                      onClick={() => onChangeRoomSettings({ durationSec: sec })}
                      className={`min-h-[40px] rounded-lg border font-mono text-xs font-semibold tabular-nums ${
                        room.durationSec === sec
                          ? 'border-blue-500 bg-blue-600/20 text-white'
                          : 'border-slate-800 bg-slate-950/60 text-slate-400'
                      }`}
                    >
                      {sec / 60 >= 1 ? `${Math.floor(sec / 60)}p${sec % 60 ? `${sec % 60}` : ''}` : `${sec}s`}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Selected Gun Quick Strip */}
            <button
              onClick={onOpenArmory}
              className="flex items-center gap-3 rounded-xl border border-slate-800 bg-slate-950/65 p-2.5 text-left transition-colors hover:border-slate-700"
            >
              <img
                src={WEAPON_IMAGES[loadout.weaponId]}
                alt={activeWeapon.name}
                referrerPolicy="no-referrer"
                className="h-12 w-20 shrink-0 rounded-lg object-cover"
              />
              <div className="min-w-0 flex-1">
                <div className="truncate font-display text-lg font-bold leading-tight text-white">
                  {activeWeapon.name}
                </div>
                <div className="text-xs text-slate-400">Chạm để đổi súng / phụ kiện</div>
              </div>
            </button>

            {/* Primary CTA */}
            <div className="mt-auto flex gap-2.5 pt-2">
              {me && !me.isHost && (
                <button
                  onClick={() => onToggleReady(!me.ready)}
                  className={`flex-1 min-h-[48px] rounded-xl text-sm font-semibold transition-colors ${
                    me.ready
                      ? 'border border-emerald-500/40 bg-emerald-600/20 text-emerald-300'
                      : 'bg-blue-600 text-white hover:bg-blue-500'
                  }`}
                >
                  {me.ready ? 'Đã sẵn sàng (Hủy)' : 'Sẵn sàng'}
                </button>
              )}
              {me?.isHost && (
                <button
                  onClick={onStartMatch}
                  disabled={!canStart}
                  className="flex flex-1 min-h-[48px] items-center justify-center gap-2 rounded-xl bg-blue-600 px-6 text-base font-bold text-white transition-colors hover:bg-blue-500 disabled:opacity-50"
                >
                  <Play className="h-5 w-5 fill-current" />
                  Bắt đầu trận
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Main Home Lobby View (no room joined yet)
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 pt-5 pb-24 lg:px-6 lg:pb-12">
      {/* Error banner */}
      {error && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-red-500/40 bg-red-950/60 px-4 py-3 text-sm text-red-200">
          <span>{error}</span>
          <button
            onClick={onClearError}
            className="text-xs font-semibold text-red-100 underline underline-offset-2 whitespace-nowrap"
          >
            Đóng
          </button>
        </div>
      )}

      {/* Hero Split */}
      <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
        {/* Left: Visual AR Camera Concept Showcase */}
        <div className="relative flex min-h-[300px] flex-col justify-end overflow-hidden rounded-2xl border border-slate-800 bg-[#0F1D3A] p-6 sm:p-8 lg:col-span-7">
          <img
            src={ARENA_BACKDROP_IMAGE}
            alt="Bối cảnh sân chơi thực tế tăng cường"
            referrerPolicy="no-referrer"
            className="absolute inset-0 h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#070C19] via-[#070C19]/65 to-[#070C19]/20" />

          {/* Subtle center reticle motif */}
          <div className="pointer-events-none absolute left-1/2 top-[38%] -translate-x-1/2 -translate-y-1/2 opacity-50">
            <div className="relative h-20 w-20 rounded-full border border-white/40">
              <div className="absolute left-1/2 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white" />
              <div className="absolute -top-2 left-1/2 h-3 w-px -translate-x-1/2 bg-white/80" />
              <div className="absolute -bottom-2 left-1/2 h-3 w-px -translate-x-1/2 bg-white/80" />
              <div className="absolute -left-2 top-1/2 h-px w-3 -translate-y-1/2 bg-white/80" />
              <div className="absolute -right-2 top-1/2 h-px w-3 -translate-y-1/2 bg-white/80" />
            </div>
          </div>

          <div className="relative z-10 max-w-xl">
            <div className="text-xs font-medium text-blue-300">
              Camera AR thời gian thực · 500 HP · Đấu bạn bè bằng mã phòng
            </div>
            <h1 className="mt-2 font-display text-4xl font-extrabold leading-[1.02] tracking-wide text-white sm:text-5xl text-balance">
              Biến nhà và sân chơi thành chiến trường AR
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-slate-300">
              Quét khung cảnh ngoài đời qua camera sau, tạo phòng lấy mã 5 ký tự rồi mời bạn bè cùng săn nhau, gây sát thương và nạp băng đạn trực tiếp.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button
                onClick={onStartPractice}
                className="flex min-h-[48px] items-center gap-2 rounded-xl bg-blue-600 px-6 py-2.5 text-sm font-bold text-white transition-colors hover:bg-blue-500 whitespace-nowrap"
              >
                <Camera className="h-4 w-4" />
                Chơi thử AR ngay (Bot)
              </button>
              <button
                onClick={onOpenArmory}
                className="flex min-h-[48px] items-center gap-2 rounded-xl border border-white/20 bg-slate-950/60 px-5 py-2.5 text-sm font-semibold text-white backdrop-blur-sm transition-colors hover:bg-slate-900 whitespace-nowrap"
              >
                <Crosshair className="h-4 w-4" />
                Kho vũ khí
              </button>
            </div>
          </div>
        </div>

        {/* Right: Multiplayer Room Panel */}
        <div className="flex flex-col justify-between gap-5 rounded-2xl border border-slate-800 bg-slate-900/80 p-5 sm:p-6 lg:col-span-5">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl font-bold text-white">Đấu cùng bạn bè</h2>
              <span className="flex items-center gap-1.5 text-xs text-slate-400">
                {connected ? (
                  <Wifi className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <WifiOff className="h-3.5 w-3.5 text-amber-400" />
                )}
                {connected ? 'Máy chủ sẵn sàng' : 'Đang nối…'}
              </span>
            </div>

            {/* Player Name */}
            <div>
              <label htmlFor="player-name" className="mb-1.5 block text-xs font-medium text-slate-400">
                Tên xạ thủ của bạn
              </label>
              <input
                id="player-name"
                type="text"
                maxLength={18}
                value={playerName}
                onChange={(e) => onChangeName(e.target.value)}
                placeholder="Nhập tên hiển thị…"
                className="min-h-[46px] w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 text-sm text-white placeholder-slate-500 outline-none transition-colors focus:border-blue-500"
              />
            </div>

            {/* Color Vest Picker */}
            <div>
              <div className="mb-1.5 text-xs font-medium text-slate-400">
                Màu áo / thẻ của bạn để camera bạn bè khóa trúng
              </div>
              <div className="grid grid-cols-4 gap-2">
                {COLOR_KEYS.map((key) => {
                  const cfg = TARGET_COLOR_OPTIONS[key];
                  const active = colorTag === key;
                  return (
                    <button
                      key={key}
                      onClick={() => onChangeColorTag(key)}
                      className={`flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-xl border px-1 py-1.5 text-[11px] font-medium transition-colors ${
                        active
                          ? 'border-white bg-slate-800 text-white'
                          : 'border-slate-800 bg-slate-950/70 text-slate-400 hover:border-slate-700'
                      }`}
                    >
                      <span
                        className="h-3 w-3 rounded-full"
                        style={{ backgroundColor: cfg.hex }}
                      />
                      <span>{cfg.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Join Room by ID */}
            <div className="border-t border-slate-800 pt-4">
              <label htmlFor="room-code" className="mb-1.5 block text-xs font-medium text-slate-400">
                Vào phòng bằng ID (5 ký tự)
              </label>
              <div className="flex gap-2">
                <input
                  id="room-code"
                  type="text"
                  maxLength={5}
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                  placeholder="VD: K7M2P"
                  className="min-h-[48px] flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3.5 font-mono text-base font-bold tracking-[0.18em] text-white uppercase placeholder:font-sans placeholder:text-sm placeholder:font-normal placeholder:tracking-normal placeholder-slate-500 outline-none focus:border-blue-500"
                />
                <button
                  onClick={() => onJoinRoom(joinCode)}
                  disabled={!connected || joinCode.trim().length < 4}
                  className="min-h-[48px] rounded-xl bg-slate-100 px-5 text-sm font-bold text-slate-950 transition-colors hover:bg-white disabled:opacity-45 whitespace-nowrap shrink-0"
                >
                  Vào phòng
                </button>
              </div>
            </div>

            {/* Create Room Options */}
            <div className="border-t border-slate-800 pt-4">
              <div className="mb-2 flex items-center justify-between text-xs font-medium text-slate-400">
                <span>Hoặc tạo phòng mới</span>
                <span className="font-mono text-slate-300">{selectedDuration / 60} phút</span>
              </div>
              <div className="mb-3 grid grid-cols-2 gap-2">
                <button
                  onClick={() => setSelectedMode('ffa')}
                  className={`min-h-[40px] rounded-lg border text-xs font-semibold ${
                    selectedMode === 'ffa'
                      ? 'border-blue-500 bg-blue-600/20 text-white'
                      : 'border-slate-800 bg-slate-950/60 text-slate-400'
                  }`}
                >
                  Đấu tự do (FFA)
                </button>
                <button
                  onClick={() => setSelectedMode('team2v2')}
                  className={`min-h-[40px] rounded-lg border text-xs font-semibold ${
                    selectedMode === 'team2v2'
                      ? 'border-blue-500 bg-blue-600/20 text-white'
                      : 'border-slate-800 bg-slate-950/60 text-slate-400'
                  }`}
                >
                  Đấu đội 2v2
                </button>
              </div>
              <div className="mb-3 grid grid-cols-4 gap-1.5">
                {[90, 120, 180, 300].map((sec) => (
                  <button
                    key={sec}
                    onClick={() => setSelectedDuration(sec)}
                    className={`min-h-[36px] rounded-lg border font-mono text-xs ${
                      selectedDuration === sec
                        ? 'border-blue-500/70 bg-blue-600/15 text-blue-100'
                        : 'border-slate-800 bg-slate-950/60 text-slate-400'
                    }`}
                  >
                    {sec / 60 >= 1 ? `${Math.floor(sec / 60)}p${sec % 60 ? `${sec % 60}` : ''}` : `${sec}s`}
                  </button>
                ))}
              </div>
              <button
                onClick={() => onCreateRoom(selectedMode, selectedDuration)}
                disabled={!connected}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 text-sm font-bold text-white transition-colors hover:bg-emerald-500 disabled:opacity-50"
              >
                <Users className="h-4 w-4" />
                Tạo phòng lấy ID
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Compact 3-column guide strip below hero */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-xl border border-slate-800/80 bg-slate-900/50 p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Camera className="h-4 w-4 text-blue-400" />
            1. Quét camera ngoài đời
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
            Cấp quyền camera sau để ngắm thẳng vào không gian thật. Trên máy tính không có webcam sẽ tự mở phòng tập mô phỏng.
          </p>
        </div>
        <div className="rounded-xl border border-slate-800/80 bg-slate-900/50 p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Users className="h-4 w-4 text-emerald-400" />
            2. Đấu bạn qua mã phòng
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
            Chủ phòng tạo mã 5 ký tự hoặc gửi link mời trực tiếp. Mọi phát bắn, trừ máu 500 HP và Sudden Death đều đồng bộ trực tiếp.
          </p>
        </div>
        <div className="rounded-xl border border-slate-800/80 bg-slate-900/50 p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Shield className="h-4 w-4 text-amber-400" />
            3. Khóa màu & quét đạn
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
            Mỗi người chọn màu áo/thẻ khác nhau để camera nhận diện chính xác. Hết băng đạn thì chúc máy quét sàn để nhặt thêm đạn.
          </p>
        </div>
      </div>
    </div>
  );
}
