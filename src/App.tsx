import { BattleBar } from './lobby/components/Battles';
import { games } from './core/battles/engines';
import { settleBattle, type Match } from './core/battles/actions';
import type { Battle } from './core/battles/model';
import { useWalletStore } from './core/wallet/walletStore';
import { BattleContext, TournamentId } from './core/challenges/useSlotRound';
import { Challenges, TournamentBar } from './lobby/components/Challenges';
import { useEffect, useState } from 'react';
import { useCloudStore } from './core/api/cloudStore';
import { cloudSync } from './core/api/cloudSyncService';
import { audioManager } from './core/audio/audioManager';
import { initProgressionEventBus, useProgressionStore } from './core/progression/progressionStore';
import { applyCasinoTheme } from './core/progression/vipEconomyConfig';
import type { SlotGameMeta } from './core/types/game';
import { NotificationCenter } from './core/ui/NotificationCenter';
import { FerraoMinasView } from './games/ferrao-minas/FerraoMinasView';
import { FerraoHiLoView } from './games/ferrao-hilo/FerraoHiLoView';
import { FerraoCanyonView } from './games/ferrao-canyon/FerraoCanyonView';
import { FerraoForgeView } from './games/ferrao-forge/FerraoForgeView';
import { FiveLionsView } from './games/five-lions-megaways/FiveLionsView';
import { StickyDiamondsView } from './games/sticky-diamonds/StickyDiamondsView';
import { DustAndLeadView } from './games/dust-and-lead/DustAndLeadView';
import { HandOfAnubisView } from './games/hand-of-anubis/HandOfAnubisView';
import { LeBanditView } from './games/le-bandit/LeBanditView';
import { PowerOfMerlinView } from './games/power-of-merlin-megaways/PowerOfMerlinView';
import { RipCityView } from './games/rip-city/RipCityView';
import { SugarRushView } from './games/sugar-rush-1000/SugarRushView';
import { SweetBonanzaView } from './games/sweet-bonanza-2500/SweetBonanzaView';
import { ZeusVsHadesView } from './games/zeus-vs-hades/ZeusVsHadesView';
import { AccountModal } from './lobby/components/AccountModal';
import { HistoryModal } from './lobby/components/HistoryModal';
import { ImportLocalModal } from './lobby/components/ImportLocalModal';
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
  'rip-city': RipCityView,
  'zeus-vs-hades': ZeusVsHadesView,
  'power-of-merlin-megaways': PowerOfMerlinView,
  'hand-of-anubis': HandOfAnubisView,
  'ferrao-minas': FerraoMinasView,
  'ferrao-hilo': FerraoHiLoView,
  'ferrao-canyon': FerraoCanyonView,
  'ferrao-forge': FerraoForgeView,
  'sticky-diamonds': StickyDiamondsView,
  'dust-and-lead': DustAndLeadView,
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
  const [match, setMatch] = useState<Match>();
  const [summary, setSummary] = useState<Battle>();
  const [classic, setClassic] = useState(false);
  const [generated, setGenerated] = useState(0);
  const connecting = useCloudStore(s => s.status === 'connecting');
  const activeBattle = useWalletStore(s => s.battles.active);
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

  function completeBattle(id: string) {
    const result = settleBattle(id);
    if (!result) return;
    setMatch(undefined);
    setSummary(result);
    setClassic(false);
    setChallenges(true);
    setActiveGame(null);
    setSlotBusy(false);
    audioManager.leaveSlotAudio();
  }

  // A reload has the durable result but no live stage. Close it without a second purchase.
  useEffect(() => {
    if (connecting || !activeBattle || activeBattle.id === match?.battle.id) return;
    const timer = window.setTimeout(() => completeBattle(activeBattle.id), 0);
    return () => window.clearTimeout(timer);
  }, [activeBattle, match, connecting]);

  const handleExitToLobby = () => {
    if (match) {
      completeBattle(match.battle.id);
      return;
    }
    if (tournamentId) {
      if (slotBusy) return;
      setClassic(true);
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
      setClassic(true);
      setTournamentId(undefined);
      setSlotBusy(false);
      setActiveGame(null);
      setChallenges(true);
    });
  }, [tournamentId]);

  return (
    <>
      <NotificationCenter
        onOpenAchievements={() => handleOpenRecords('achievements')}
        onOpenChallenges={() => {
          setSummary(undefined);
          setClassic(false);
          setChallenges(true);
        }}
      />
      {playing && <TournamentBar session={playing} busy={slotBusy} pause={handleExitToLobby} />}
      {match && <BattleBar battle={match.battle} amount={generated} finish={handleExitToLobby} />}
      {activeGame && Slot ? (
        <BattleContext.Provider value={match && {
          ...match,
          finish: handleExitToLobby,
          progress: amount => {
            if (useWalletStore.getState().battles.active?.id === match.battle.id) {
              setGenerated(Math.min(amount, Number(match.battle.scores.find(s => s.seat === 0)!.total)));
            }
          },
        }}>
        <TournamentId.Provider value={tournamentId}>
          <div className={playing || match ? 'tournament-stage' : undefined} key={match?.battle.id ?? tournamentId ?? 'normal'}>
            {(!tournamentId || playing) && (
              <Slot
                game={activeGame}
                overlayOpen={historyOpen || refillOpen}
                onExitToLobby={handleExitToLobby}
                onOpenRefill={() => {
                  if (!tournamentId && !match) setRefillOpen(true);
                }}
                onOpenHistory={() => setHistoryOpen(true)}
                onBusyChange={setSlotBusy}
              />
            )}
          </div>
        </TournamentId.Provider>
        </BattleContext.Provider>
      ) : (
        <LobbyView
          onChallenges={() => { setSummary(undefined); setClassic(false); setChallenges(true); }}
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
          last={summary}
          classic={classic}
          launch={next => {
            setChallenges(false);
            setSummary(undefined);
            setGenerated(0);
            setMatch(next);
            setTournamentId(undefined);
            setActiveGame(games.find(g => g.id === next.battle.slot)!);
          }}
          close={() => setChallenges(false)}
          play={(game, match) => {
            setChallenges(false);
            setSummary(undefined);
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
      <ImportLocalModal />
    </>
  );
}

export default App;
