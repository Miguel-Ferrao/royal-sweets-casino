# Royal Sweets — Casino Social (Core + Sweet Bonanza 2500)

Casino Social modular construído com **React + TypeScript + Vite + Tailwind CSS + PixiJS v8 (WebGL) + GSAP + Zustand + Howler.js**.

## Stack e Arquitetura
- **Core (`src/core/`):** Carteira atómica persistente em `localStorage` (`walletStore` + `walletService`), PRNG determinístico com seed (`SeededPRNG`), gestor de áudio global Howler.js (`audioManager`) com pitch crescente nas cascatas e tipos partilhados (`CASINO_GAMES`).
- **Sweet Bonanza 2500 (`src/games/sweet-bonanza-2500/`):**
  - Motor puro (`SweetBonanzaEngine` + `spinResolver`) com grelha 6×5 Pay-Anywhere, cascatas contínuas, antecipação nos Scatters, Compra de Bónus (`100×`), Super Bónus (`500×`), Aposta Ante (`+25%`) e Bombas Multiplicadoras até **2500×**.
  - Renderer WebGL PixiJS v8 (`PixiStage`, `GridRenderer`, `EffectsLayer`) com spritesheet 3D em alta resolução (`symbols-atlas.webp`), moldura 3D de doces/ouro iluminada, bloom aditivo nas bombas, fumo, rastros de luz e chuva de moedas 3D nos Big/Mega/Sensational Wins.
- **Lobby (`src/lobby/`):** Cabeçalho global com saldo, XP/Níveis, modal de Recarga Gratuita, Histórico de Prémios e catálogo modular de slots.

## Executar Localmente
```bash
npm install
npm run dev
```

## Build de Produção
```bash
npm run build
```

## Desafios

Abre **Desafios** na navegação superior ou no lobby. Os dias mudam às 00:00 UTC e a semana começa à segunda-feira. Cada formato inclui uma entrada diária. O High Roller mantém a slot durante a semana e permite reentrar por 20 diamantes.

| Torneio | Spins | Aposta | Banca | Prata / Ouro / Platina |
| --- | ---: | ---: | ---: | --- |
| Sprint Diário | 25 | 1 000 | 25 000 | ROI de −25% / 0% / 50% |
| Sessão High Roller | 50 | 10 000 | 500 000 | ROI de −25% / 0% / 50% |
| Desafio de Multiplicador | 15 | 1 000 | 15 000 | Melhor rodada de 5× / 15× / 30× |

Concluir garante Bronze. O ROI é o lucro dividido pela banca inicial. A aposta fixa inclui todas as cascatas e Free Spins da rodada. **Pausar** permite continuar mais tarde na mesma slot, mesmo após a rotação. O saldo da banca fica no torneio. Resgata o prémio no resumo ou na aba Torneios. A classificação é pessoal e separada por formato.

Cada rodada completa, em jogo normal ou torneio, conta para as três Caçadas diárias e três semanais. Resgata os prémios individuais e o bónus de conclusão antes da renovação. Os Quadrados de Ouro contam ativações distintas. Os objetivos de cascatas e bombas usam o máximo num único giro, sem somar giros diferentes das Free Spins.

### Desenvolvimento e testes

- As regras e os eventos estão em `src/core/challenges/`. Cada vista usa `useSlotRound` para encaminhar a aposta, guardar o resultado antes da animação e concluir a rodada uma vez.
- Os campos `tournamentState`, `tournamentHistory` e `mechanicHunts` seguem dentro de `state.progression` no JSON já usado pelo PHP. Não há migração SQL. Atualiza também `api/_bootstrap.php` e `api/state/save.php` para preservar os campos ao gravar a partir de clientes antigos.
- Executa `node --test scripts/challenges.test.mjs` e `npm run build` na raiz. Os testes usam armazenamento em memória e simulam as respostas HTTP da sincronização.
