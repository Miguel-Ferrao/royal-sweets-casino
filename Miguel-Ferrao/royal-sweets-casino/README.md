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
