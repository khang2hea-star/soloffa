import { Crosshair, Home, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { LoadoutConfig, MatchMode, TargetColorKey } from '../shared/types.ts';
import { DEFAULT_LOADOUT } from '../shared/weapons.ts';
import { ArBattleView } from './components/ArBattleView.tsx';
import { ArmoryView } from './components/ArmoryView.tsx';
import { LobbyView } from './components/LobbyView.tsx';
import { PWAInstallButton } from './components/PWAInstallButton.tsx';
import { ResultsModal } from './components/ResultsModal.tsx';
import { useGameSocket } from './hooks/useGameSocket.ts';
import { useOnlineStatus } from './hooks/usePWAInstall.ts';
import { soundEngine } from './utils/audio.ts';

type ActiveTab = 'lobby' | 'armory';

const STORAGE_NAME_KEY = 'quangchien_name';
const STORAGE_COLOR_KEY = 'quangchien_color';
const STORAGE_LOADOUT_KEY = 'quangchien_loadout';

function loadSavedName(): string {
  try {
    return localStorage.getItem(STORAGE_NAME_KEY) || 'Xạ thủ';
  } catch {
    return 'Xạ thủ';
  }
}

function loadSavedColor(): TargetColorKey {
  try {
    const raw = localStorage.getItem(STORAGE_COLOR_KEY);
    if (raw === 'red' || raw === 'blue' || raw === 'green' || raw === 'amber') return raw;
  } catch {
    // ignore
  }
  return 'red';
}

function loadSavedLoadout(): LoadoutConfig {
  try {
    const raw = localStorage.getItem(STORAGE_LOADOUT_KEY);
    if (raw) return { ...DEFAULT_LOADOUT, ...(JSON.parse(raw) as Partial<LoadoutConfig>) };
  } catch {
    // ignore
  }
  return DEFAULT_LOADOUT;
}

export default function App() {
  const socket = useGameSocket();
  const isOnline = useOnlineStatus();
  const [tab, setTab] = useState<ActiveTab>('lobby');
  const [practiceActive, setPracticeActive] = useState(false);

  const [playerName, setPlayerName] = useState<string>(loadSavedName);
  const [colorTag, setColorTag] = useState<TargetColorKey>(loadSavedColor);
  const [loadout, setLoadout] = useState<LoadoutConfig>(loadSavedLoadout);
  const [initialJoinCode] = useState<string>(() => {
    const params = new URLSearchParams(window.location.search);
    return (params.get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
  });

  // Persist user preferences locally
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_NAME_KEY, playerName);
    } catch {
      // ignore
    }
  }, [playerName]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_COLOR_KEY, colorTag);
    } catch {
      // ignore
    }
  }, [colorTag]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_LOADOUT_KEY, JSON.stringify(loadout));
    } catch {
      // ignore
    }
  }, [loadout]);

  // Play victory/defeat sound when match finishes
  useEffect(() => {
    if (socket.room?.status === 'finished' && socket.playerId) {
      const won = socket.room.result?.winnerIds.includes(socket.playerId) ?? false;
      soundEngine.playVictory(won);
    }
  }, [socket.room?.status, socket.room?.result, socket.playerId]);

  const handleChangeName = (name: string) => {
    setPlayerName(name);
    if (socket.room) socket.updatePlayer({ name });
  };

  const handleChangeColorTag = (color: TargetColorKey) => {
    setColorTag(color);
    if (socket.room) socket.updatePlayer({ colorTag: color });
  };

  const handleChangeLoadout = (next: LoadoutConfig) => {
    setLoadout(next);
    if (socket.room) socket.updatePlayer({ loadout: next });
  };

  const handleCreateRoom = (mode: MatchMode, durationSec: number) => {
    soundEngine.unlock();
    socket.createRoom({ name: playerName, colorTag, loadout, mode, durationSec });
    setTab('lobby');
  };

  const handleJoinRoom = (code: string) => {
    soundEngine.unlock();
    socket.joinRoom({ code, name: playerName, colorTag, loadout });
    setTab('lobby');
  };

  const inMultiplayerMatch =
    socket.room !== null && (socket.room.status === 'countdown' || socket.room.status === 'playing');
  const inMultiplayerResults = socket.room !== null && socket.room.status === 'finished';
  const me = socket.room?.players.find((p) => p.id === socket.playerId) ?? null;

  // Full-screen AR Battle Mode
  if (practiceActive) {
    return (
      <ArBattleView
        mode="practice"
        room={null}
        myPlayerId={null}
        loadout={loadout}
        lastDamageEvent={null}
        onSendShot={() => {}}
        onSendReload={() => {}}
        onSendPickupMag={() => {}}
        onExit={() => setPracticeActive(false)}
      />
    );
  }

  if (inMultiplayerMatch && socket.room) {
    return (
      <ArBattleView
        mode="multiplayer"
        room={socket.room}
        myPlayerId={socket.playerId}
        loadout={loadout}
        lastDamageEvent={socket.lastDamageEvent}
        onSendShot={socket.sendShot}
        onSendReload={socket.sendReload}
        onSendPickupMag={socket.sendPickupMag}
        onExit={socket.leaveRoom}
      />
    );
  }

  return (
    <div className="flex min-h-[100dvh] flex-col bg-[#0B1120] text-slate-50">
      {/* Clean 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#0B1120]/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-8 px-4 lg:px-6">
          {/* Zone 1: Single brand title */}
          <button
            onClick={() => setTab('lobby')}
            className="font-display text-2xl font-extrabold tracking-wide text-white whitespace-nowrap shrink-0"
          >
            Quang Chiến AR
          </button>

          {/* Zone 2: Clean single-line text links */}
          <nav className="hidden items-center gap-7 text-sm font-medium md:flex">
            <button
              onClick={() => setTab('lobby')}
              className={`transition-colors whitespace-nowrap shrink-0 ${
                tab === 'lobby'
                  ? 'text-white underline decoration-blue-500 decoration-2 underline-offset-8'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Sảnh chính
            </button>
            <button
              onClick={() => setTab('armory')}
              className={`transition-colors whitespace-nowrap shrink-0 ${
                tab === 'armory'
                  ? 'text-white underline decoration-blue-500 decoration-2 underline-offset-8'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Kho vũ khí
            </button>
          </nav>

          {/* Zone 3: Single primary action */}
          <div className="flex items-center shrink-0">
            <button
              onClick={() => {
                soundEngine.unlock();
                if (socket.room && me?.isHost) {
                  socket.startMatch();
                } else {
                  setPracticeActive(true);
                }
              }}
              className="min-h-[38px] rounded-xl bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-500 whitespace-nowrap shrink-0"
            >
              {socket.room && me?.isHost ? 'Vào trận' : 'Chơi thử AR'}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1">
        {/* Android PWA Install Bar */}
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 pt-3 lg:px-6">
          <span className="text-xs text-slate-400">Bản web cài đặt Android (PWA) · Chạy toàn màn hình</span>
          <PWAInstallButton compact />
        </div>

        {tab === 'lobby' ? (
          <LobbyView
            connected={socket.connected}
            pingMs={socket.pingMs}
            playerId={socket.playerId}
            playerName={playerName}
            onChangeName={handleChangeName}
            colorTag={colorTag}
            onChangeColorTag={handleChangeColorTag}
            loadout={loadout}
            room={socket.room}
            initialJoinCode={initialJoinCode}
            error={socket.error}
            onClearError={socket.clearError}
            onCreateRoom={handleCreateRoom}
            onJoinRoom={handleJoinRoom}
            onLeaveRoom={socket.leaveRoom}
            onToggleReady={(ready) => socket.updatePlayer({ ready })}
            onChangeTeam={(team) => socket.updatePlayer({ team })}
            onChangeRoomSettings={socket.updateRoomSettings}
            onStartMatch={socket.startMatch}
            onStartPractice={() => {
              soundEngine.unlock();
              setPracticeActive(true);
            }}
            onOpenArmory={() => setTab('armory')}
          />
        ) : (
          <ArmoryView
            loadout={loadout}
            onChangeLoadout={handleChangeLoadout}
            onBack={() => setTab('lobby')}
            onQuickTest={() => {
              soundEngine.unlock();
              setPracticeActive(true);
            }}
          />
        )}
      </main>

      {/* Mobile Bottom Thumb-Zone Navigation Bar */}
      <nav className="pb-safe fixed inset-x-0 bottom-0 z-30 grid grid-cols-3 border-t border-slate-800/90 bg-[#0B1120]/95 backdrop-blur-md md:hidden">
        <button
          onClick={() => setTab('lobby')}
          className={`flex min-h-[54px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
            tab === 'lobby' ? 'text-blue-400' : 'text-slate-400'
          }`}
        >
          <Home className="h-5 w-5" />
          <span>Sảnh</span>
        </button>
        <button
          onClick={() => setTab('armory')}
          className={`flex min-h-[54px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
            tab === 'armory' ? 'text-blue-400' : 'text-slate-400'
          }`}
        >
          <Crosshair className="h-5 w-5" />
          <span>Kho súng</span>
        </button>
        <button
          onClick={() => {
            soundEngine.unlock();
            if (socket.room && me?.isHost) {
              socket.startMatch();
            } else {
              setPracticeActive(true);
            }
          }}
          className="flex min-h-[54px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-emerald-400"
        >
          <Users className="h-5 w-5" />
          <span>{socket.room ? 'Vào trận' : 'Bắn thử'}</span>
        </button>
      </nav>

      {/* Match Finished Results Modal */}
      {inMultiplayerResults && socket.room && socket.playerId && (
        <ResultsModal
          room={socket.room}
          myPlayerId={socket.playerId}
          isHost={Boolean(me?.isHost)}
          onRematch={socket.rematch}
          onLeave={socket.leaveRoom}
        />
      )}

      {/* Offline Status Banner */}
      {!isOnline && (
        <div className="fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white shadow-lg whitespace-nowrap md:bottom-5">
          Đang mất mạng — chế độ tập bắn vẫn chơi được
        </div>
      )}
    </div>
  );
}
