import { RotateCcw, Trophy } from 'lucide-react';
import type { RoomState } from '../../shared/types.ts';
import { WEAPON_CATALOG } from '../../shared/weapons.ts';
import { WEAPON_IMAGES } from '../data/assets.ts';

interface ResultsModalProps {
  room: RoomState;
  myPlayerId: string;
  isHost: boolean;
  onRematch: () => void;
  onLeave: () => void;
}

export function ResultsModal({ room, myPlayerId, isHost, onRematch, onLeave }: ResultsModalProps) {
  const won = room.result?.winnerIds.includes(myPlayerId) ?? false;
  const sortedPlayers = [...room.players].sort(
    (a, b) => b.kills - a.kills || b.damageDealt - a.damageDealt || b.hp - a.hp
  );
  const me = room.players.find((p) => p.id === myPlayerId);
  const myAccuracy =
    me && me.shotsFired > 0 ? Math.min(100, Math.round((me.shotsHit / me.shotsFired) * 100)) : 0;
  const xpGain = won ? 120 + (me?.kills || 0) * 35 : 40 + (me?.kills || 0) * 20;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#060B18]/92 p-4 backdrop-blur-md">
      <div className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-800 bg-gradient-to-b from-[#0F1D3A] to-[#0B1120] shadow-2xl">
        {/* Outcome Banner */}
        <div
          className={`flex flex-col items-center px-6 py-7 text-center ${
            won
              ? 'bg-gradient-to-b from-emerald-500/20 to-transparent'
              : 'bg-gradient-to-b from-red-500/18 to-transparent'
          }`}
        >
          <div
            className={`mb-2 flex h-12 w-12 items-center justify-center rounded-full ${
              won ? 'bg-emerald-500/20 text-emerald-400' : 'bg-red-500/20 text-red-400'
            }`}
          >
            <Trophy className="h-6 w-6" />
          </div>
          <h2
            className={`font-display text-5xl font-extrabold tracking-wide ${
              won ? 'text-emerald-400' : 'text-red-400'
            }`}
          >
            {won ? 'CHIẾN THẮNG' : 'THẤT BẠI'}
          </h2>
          <p className="mt-1 text-sm text-slate-300">
            {room.result?.reason === 'last_standing' ? 'Hạ gục toàn bộ đối thủ' : 'Hết thời gian thi đấu'} · Mã phòng{' '}
            <span className="font-mono font-semibold text-white">{room.code}</span>
          </p>
        </div>

        {/* Highlight Weapon + Personal Metrics */}
        {me && (
          <div className="grid grid-cols-1 gap-4 border-y border-slate-800/80 bg-slate-950/50 px-6 py-4 sm:grid-cols-12 sm:items-center">
            <div className="flex items-center gap-3 sm:col-span-5">
              <img
                src={WEAPON_IMAGES[me.loadout.weaponId]}
                alt={WEAPON_CATALOG[me.loadout.weaponId].name}
                referrerPolicy="no-referrer"
                className="h-14 w-24 rounded-lg border border-slate-800 object-cover"
              />
              <div>
                <div className="font-display text-xl font-bold text-white">
                  {WEAPON_CATALOG[me.loadout.weaponId].name}
                </div>
                <div className="font-mono text-xs text-emerald-400">+{xpGain} XP</div>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3 text-center sm:col-span-7">
              <div>
                <div className="font-mono text-xl font-bold text-white tabular-nums">{me.kills}</div>
                <div className="text-[11px] text-slate-400">Hạ gục</div>
              </div>
              <div>
                <div className="font-mono text-xl font-bold text-amber-400 tabular-nums">{me.damageDealt}</div>
                <div className="text-[11px] text-slate-400">Sát thương</div>
              </div>
              <div>
                <div className="font-mono text-xl font-bold text-blue-400 tabular-nums">{myAccuracy}%</div>
                <div className="text-[11px] text-slate-400">Chính xác</div>
              </div>
            </div>
          </div>
        )}

        {/* Scoreboard */}
        <div className="flex-1 overflow-y-auto px-6 py-4">
          <div className="space-y-2">
            {sortedPlayers.map((p, idx) => {
              const isMe = p.id === myPlayerId;
              const acc = p.shotsFired > 0 ? Math.round((p.shotsHit / p.shotsFired) * 100) : 0;
              return (
                <div
                  key={p.id}
                  className={`flex items-center justify-between gap-3 rounded-xl px-4 py-3 ${
                    isMe ? 'bg-blue-600/15 ring-1 ring-blue-500/40' : 'bg-slate-900/70'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-6 font-mono text-sm font-bold text-slate-400 tabular-nums">
                      #{idx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-white">
                        {p.name} {isMe ? '(Bạn)' : ''}
                      </div>
                      <div className="text-xs text-slate-400">
                        {WEAPON_CATALOG[p.loadout.weaponId].name} · Chính xác {acc}%
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-5 shrink-0 font-mono text-sm tabular-nums">
                    <div className="text-right">
                      <div className="font-bold text-white">{p.kills}</div>
                      <div className="text-[10px] text-slate-500">Hạ</div>
                    </div>
                    <div className="text-right">
                      <div className="font-bold text-amber-400">{p.damageDealt}</div>
                      <div className="text-[10px] text-slate-500">DMG</div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-800 px-6 py-4">
          <button
            onClick={onLeave}
            className="min-h-[44px] rounded-xl border border-slate-700 bg-slate-900 px-5 py-2 text-sm font-medium text-slate-200 transition-colors hover:bg-slate-800"
          >
            Rời phòng
          </button>
          {isHost ? (
            <button
              onClick={onRematch}
              className="flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-600 px-6 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-500"
            >
              <RotateCcw className="h-4 w-4" />
              Chơi lại ván mới
            </button>
          ) : (
            <div className="text-xs text-slate-400">Đang chờ chủ phòng mở ván mới…</div>
          )}
        </div>
      </div>
    </div>
  );
}
