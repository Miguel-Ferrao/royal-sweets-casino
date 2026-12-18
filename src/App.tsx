import { useEffect, useState } from 'react';
import { cloudSync } from './core/api/cloudSyncService';
import { audioManager } from './core/audio/audioManager';
import { initProgressionEventBus } from './core/progression/progressionStore';
import type { SlotGameMeta } from './core/types/game';
import { FiveLionsView } from './games/five-lions-megaways/FiveLionsView';
import { LeBanditView } from './games/le-bandit/LeBanditView';
import { SugarRushView } from './games/sugar-rush-1000/SugarRushView';
import { SweetBonanzaView } from './games/sweet-bonanza-2500/SweetBonanzaView';
import { ZeusVsHadesView } from './games/zeus-vs-hades/ZeusVsHadesView';
import { AccountModal } from './lobby/components/AccountModal';
import { HistoryModal } from './lobby/components/HistoryModal';
import { ImportLocalModal } from './lobby/components/ImportLocalModal';
import { LevelUpModal } from './lobby/components/LevelUpModal';
import { RefillModal } from './lobby/components/RefillModal';
import { VipVaultModal, type VipVaultModalTab } from './lobby/components/VipVaultModal';
import { LobbyView, type LobbyTab } from './lobby/LobbyView';

// Register global progression Event Bus listeners once before any slot emits events
initProgressionEventBus();
// Sincronização cloud opcional (só ativa se existir sessão guardada)
cloudSync.init();

export function App() {
  const [activeGame, setActiveGame] = useState<SlotGameMeta | null>(null);
  const [lobbyTab, setLobbyTab] = useState<LobbyTab>('slots');
  const [refillOpen, setRefillOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [vaultOpen, setVaultOpen] = useState(false);
  const [vaultTab, setVaultTab] = useState<VipVaultModalTab>('vault');
  const [slotBusy, setSlotBusy] = useState(false);

  const handleOpenVault = (tab: VipVaultModalTab = 'vault') => {
    setVaultTab(tab);
    setVaultOpen(true);
  };

  // Evita trocar o estado a meio de uma rodada quando outro dispositivo atualiza a conta
  useEffect(() => {
    cloudSync.setBusy(slotBusy);
  }, [slotBusy]);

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
      ) : activeGame && activeGame.id === 'le-bandit' ? (
        <LeBanditView
          game={activeGame}
          onExitToLobby={handleExitToLobby}
          onOpenRefill={() => setRefillOpen(true)}
          onOpenHistory={() => setHistoryOpen(true)}
          onBusyChange={setSlotBusy}
        />
      ) : activeGame && activeGame.id === 'zeus-vs-hades' ? (
        <ZeusVsHadesView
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
          onOpenAccount={() => setAccountOpen(true)}
          onOpenVault={handleOpenVault}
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
      <AccountModal open={accountOpen} onClose={() => setAccountOpen(false)} />
      <VipVaultModal
        open={vaultOpen}
        initialTab={vaultTab}
        onClose={() => setVaultOpen(false)}
        onOpenVipPage={() => {
          setSlotBusy(false);
          setActiveGame(null);
          setLobbyTab('vip');
        }}
      />
      <ImportLocalModal />
      <LevelUpModal suppress={slotBusy} />
    </>
  );
}

export default App;
