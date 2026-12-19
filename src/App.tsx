import { useEffect, useState } from 'react';
import { cloudSync } from './core/api/cloudSyncService';
import { audioManager } from './core/audio/audioManager';
import {
  initProgressionEventBus,
  useProgressionStore,
} from './core/progression/progressionStore';
import { applyCasinoTheme } from './core/progression/vipEconomyConfig';
import type { SlotGameMeta } from './core/types/game';
import { FiveLionsView } from './games/five-lions-megaways/FiveLionsView';
import { LeBanditView } from './games/le-bandit/LeBanditView';
import { PowerOfMerlinView } from './games/power-of-merlin-megaways/PowerOfMerlinView';
import { SugarRushView } from './games/sugar-rush-1000/SugarRushView';
import { SweetBonanzaView } from './games/sweet-bonanza-2500/SweetBonanzaView';
import { ZeusVsHadesView } from './games/zeus-vs-hades/ZeusVsHadesView';
import { AccountModal } from './lobby/components/AccountModal';
import { AchievementToast } from './lobby/components/AchievementToast';
import { HistoryModal } from './lobby/components/HistoryModal';
import { ImportLocalModal } from './lobby/components/ImportLocalModal';
import { LevelUpModal } from './lobby/components/LevelUpModal';
import {
  RecordsAchievementsModal,
  type RecordsModalTab,
} from './lobby/components/RecordsAchievementsModal';
import { RefillModal } from './lobby/components/RefillModal';
import { VipShopModal, type VipShopTab } from './lobby/components/VipShopModal';
import { VipVaultModal, type VipVaultModalTab } from './lobby/components/VipVaultModal';
import { LobbyView, type LobbyTab } from './lobby/LobbyView';

// Register global progression Event Bus listeners once before any slot emits events
initProgressionEventBus();
// Apply saved VIP theme immediately on boot
applyCasinoTheme(useProgressionStore.getState().activeTheme);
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
  const [shopOpen, setShopOpen] = useState(false);
  const [shopTab, setShopTab] = useState<VipShopTab>('boosters');
  const [recordsOpen, setRecordsOpen] = useState(false);
  const [recordsTab, setRecordsTab] = useState<RecordsModalTab>('records');
  const [slotBusy, setSlotBusy] = useState(false);

  const activeTheme = useProgressionStore((s) => s.activeTheme);

  useEffect(() => {
    applyCasinoTheme(activeTheme);
  }, [activeTheme]);

  const handleOpenVault = (tab: VipVaultModalTab = 'vault') => {
    setVaultTab(tab);
    setVaultOpen(true);
  };

  const handleOpenShop = (tab: VipShopTab = 'boosters') => {
    setShopTab(tab);
    setShopOpen(true);
  };

  const handleOpenRecords = (tab: RecordsModalTab = 'records') => {
    setRecordsTab(tab);
    setRecordsOpen(true);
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
      ) : activeGame && activeGame.id === 'power-of-merlin-megaways' ? (
        <PowerOfMerlinView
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
          onOpenShop={handleOpenShop}
          onOpenRecords={handleOpenRecords}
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
      <VipShopModal
        open={shopOpen}
        initialTab={shopTab}
        onClose={() => setShopOpen(false)}
      />
      <RecordsAchievementsModal
        open={recordsOpen}
        initialTab={recordsTab}
        onClose={() => setRecordsOpen(false)}
      />
      <AchievementToast
        onOpenAchievements={() => handleOpenRecords('achievements')}
      />
      <ImportLocalModal />
      <LevelUpModal suppress={slotBusy} />
    </>
  );
}

export default App;
