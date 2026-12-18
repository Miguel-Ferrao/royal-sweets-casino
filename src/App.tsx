import { useEffect, useState } from 'react';
import { audioManager } from './core/audio/audioManager';
import { initProgressionEventBus } from './core/progression/progressionStore';
import type { SlotGameMeta } from './core/types/game';
import { FiveLionsView } from './games/five-lions-megaways/FiveLionsView';
import { SugarRushView } from './games/sugar-rush-1000/SugarRushView';
import { SweetBonanzaView } from './games/sweet-bonanza-2500/SweetBonanzaView';
import { HistoryModal } from './lobby/components/HistoryModal';
import { LevelUpModal } from './lobby/components/LevelUpModal';
import { RefillModal } from './lobby/components/RefillModal';
import { LobbyView, type LobbyTab } from './lobby/LobbyView';

// Register global progression Event Bus listeners once before any slot emits events
initProgressionEventBus();

export function App() {
  const [activeGame, setActiveGame] = useState<SlotGameMeta | null>(null);
  const [lobbyTab, setLobbyTab] = useState<LobbyTab>('slots');
  const [refillOpen, setRefillOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [slotBusy, setSlotBusy] = useState(false);

  // Centralized safeguard: Lobby NEVER plays slot BGM
  useEffect(() => {
    if (!activeGame) {
      audioManager.leaveSlotAudio();
    }
  }, [activeGame]);

  const handleExitToLobby = () => {
    audioManager.leaveSlotAudio();
    setSlotBusy(false);
    setActiveGame(null);
  };

  return (
    <>
      {activeGame && activeGame.id === 'sweet-bonanza-2500' ? (
        <SweetBonanzaView
          game={activeGame}
          onExitToLobby={handleExitToLobby}
          onOpenRefill={() => setRefillOpen(true)}
          onOpenHistory={() => setHistoryOpen(true)}
          onBusyChange={setSlotBusy}
        />
      ) : activeGame && activeGame.id === 'sugar-rush-1000' ? (
        <SugarRushView
          game={activeGame}
          onExitToLobby={handleExitToLobby}
          onOpenRefill={() => setRefillOpen(true)}
          onOpenHistory={() => setHistoryOpen(true)}
          onBusyChange={setSlotBusy}
        />
      ) : activeGame && activeGame.id === '5-lions-megaways' ? (
        <FiveLionsView
          game={activeGame}
          onExitToLobby={handleExitToLobby}
          onOpenRefill={() => setRefillOpen(true)}
          onOpenHistory={() => setHistoryOpen(true)}
          onBusyChange={setSlotBusy}
        />
      ) : (
        <LobbyView
          activeTab={lobbyTab}
          onChangeTab={setLobbyTab}
          onSelectGame={(game) => setActiveGame(game)}
          onOpenRefill={() => setRefillOpen(true)}
          onOpenHistory={() => setHistoryOpen(true)}
        />
      )}

      <RefillModal
        open={refillOpen}
        onClose={() => setRefillOpen(false)}
        onOpenWheel={() => {
          setSlotBusy(false);
          setActiveGame(null);
          setLobbyTab('wheel');
        }}
      />
      <HistoryModal open={historyOpen} onClose={() => setHistoryOpen(false)} />
      <LevelUpModal suppress={slotBusy} />
    </>
  );
}

export default App;
