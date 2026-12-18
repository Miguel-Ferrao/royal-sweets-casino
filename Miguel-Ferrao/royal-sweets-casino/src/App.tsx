import { useState } from 'react';
import { CASINO_GAMES, type SlotGameMeta } from './core/types/game';
import { SweetBonanzaView } from './games/sweet-bonanza-2500/SweetBonanzaView';
import { HistoryModal } from './lobby/components/HistoryModal';
import { RefillModal } from './lobby/components/RefillModal';
import { LobbyView } from './lobby/LobbyView';

export function App() {
  // Open directly in Sweet Bonanza 2500 so players immediately experience the PixiJS v8 WebGL slot,
  // with one-click access to the full modular Lobby at the top-left.
  const [activeGame, setActiveGame] = useState<SlotGameMeta | null>(CASINO_GAMES[0]);
  const [refillOpen, setRefillOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  return (
    <>
      {activeGame && activeGame.id === 'sweet-bonanza-2500' ? (
        <SweetBonanzaView
          game={activeGame}
          onExitToLobby={() => setActiveGame(null)}
          onOpenRefill={() => setRefillOpen(true)}
          onOpenHistory={() => setHistoryOpen(true)}
        />
      ) : (
        <LobbyView
          onSelectGame={(game) => setActiveGame(game)}
          onOpenRefill={() => setRefillOpen(true)}
          onOpenHistory={() => setHistoryOpen(true)}
        />
      )}

      <RefillModal open={refillOpen} onClose={() => setRefillOpen(false)} />
      <HistoryModal open={historyOpen} onClose={() => setHistoryOpen(false)} />
    </>
  );
}

export default App;
