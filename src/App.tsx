import { TournamentId } from './core/challenges/useSlotRound';
import { Challenges, ChallengeToast, TournamentBar } from './lobby/components/Challenges';
import { useEffect, useState } from 'react';
import { cloudSync } from './core/api/cloudSyncService';
import { audioManager } from './core/audio/audioManager';
import { initProgressionEventBus, useProgressionStore } from './core/progression/progressionStore';
import { applyCasinoTheme } from './core/progression/vipEconomyConfig';
import type { SlotGameMeta } from './core/types/game';
import { FiveLionsView } from './games/five-lions-megaways/FiveLionsView';
import { LeBanditView } from './games/le-bandit/LeBanditView';
import { PowerOfMerlinView } from './games/power-of-merlin-megaways/PowerOfMerlinView';
import { CopperView } from './games/sol-de-cobre/CopperView';
import { RipCityView } from './games/rip-city/RipCityView';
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

const slotViews: Record<string, typeof SweetBonanzaView> = {
  'sweet-bonanza-2500': SweetBonanzaView,
  'sugar-rush-1000': SugarRushView,
  '5-lions-megaways': FiveLionsView,
  'le-bandit': LeBanditView,
  'sol-de-cobre': CopperView,
  'rip-city': RipCityView,
  'zeus-vs-hades': ZeusVsHadesView,
  'power-of-merlin-megaways': PowerOfMerlinView,
};

export function App() {
  const [activeGame, setActiveGame] = useState<SlotGameMeta | null>(null);
  const Slot = activeGame && slotViews[activeGame.id];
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
  const [challenges, setChallenges] = useState(false);
  const [tournamentId, setTournamentId] = useState<string>();
  const session = useProgressionStore((s) => s.tournamentState.tournamentSession);
  const playing = tournamentId && session?.id === tournamentId ? session : null;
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
    if (tournamentId) {
      if (slotBusy) return;
      setChallenges(true);
      setTournamentId(undefined);
    }
    audioManager.leaveSlotAudio();
    setSlotBusy(false);
    setActiveGame(null);
  };

  useEffect(() => {
    if (!tournamentId) return;
    return useProgressionStore.subscribe((s) => {
      if (s.tournamentState.tournamentSession?.id === tournamentId) return;
      setTournamentId(undefined);
      setSlotBusy(false);
      setActiveGame(null);
      setChallenges(true);
    });
  }, [tournamentId]);

  return (
    <>
      <ChallengeToast />
      {playing && <TournamentBar session={playing} busy={slotBusy} pause={handleExitToLobby} />}
      {activeGame && Slot ? (
        <TournamentId.Provider value={tournamentId}>
          <div className={playing ? 'tournament-stage' : undefined} key={tournamentId ?? 'normal'}>
            {(!tournamentId || playing) && (
              <Slot
                game={activeGame}
                onExitToLobby={handleExitToLobby}
                onOpenRefill={() => {
                  if (!tournamentId) setRefillOpen(true);
                }}
                onOpenHistory={() => setHistoryOpen(true)}
                onBusyChange={setSlotBusy}
              />
            )}
          </div>
        </TournamentId.Provider>
      ) : (
        <LobbyView
          onChallenges={() => setChallenges(true)}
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
      {challenges && (
        <Challenges
          close={() => setChallenges(false)}
          play={(game, match) => {
            setChallenges(false);
            setTournamentId(match?.id);
            setActiveGame(game);
          }}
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
      <VipShopModal open={shopOpen} initialTab={shopTab} onClose={() => setShopOpen(false)} />
      <RecordsAchievementsModal
        open={recordsOpen}
        initialTab={recordsTab}
        onClose={() => setRecordsOpen(false)}
      />
      {/* This slot settles the full bonus up front. Delay spoilers until playback ends. */}
      {!(activeGame?.id === 'sol-de-cobre' && slotBusy) && (
        <AchievementToast onOpenAchievements={() => handleOpenRecords('achievements')} />
      )}
      <ImportLocalModal />
      <LevelUpModal suppress={slotBusy} />
    </>
  );
}

export default App;
