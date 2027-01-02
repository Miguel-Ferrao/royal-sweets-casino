# Ferrão Play · Apostas e compras de bónus

> Documento histórico da economia anterior. Para a versão atual, consultar [Euros virtuais](economia-euros.md).

## Instalação

1. Fazer uma cópia de segurança da BD e suspender as escritas. Selecionar a BD do casino no phpMyAdmin.
2. Executar [001_scalable_bets.sql](../server/migrations/001_scalable_bets.sql). A consulta final deve devolver três colunas DECIMAL com precisão igual ou superior a 50 e escala 2. Se faltar alguma linha ou a escala for diferente, verificar o esquema antes de avançar. O ALTER pode bloquear as tabelas e faz commit implícito.
3. Publicar a API e a interface em conjunto. Fechar separadores antigos e atualizar os dispositivos antes de voltar a jogar. Os clientes antigos podem interpretar os decimais como números aproximados.
4. Confirmar numa conta de teste a persistência de 1 Sp + 0,01 após debitar 2, o MAX de uma compra de 500× e a recuperação noutra sessão. Uma reversão da aplicação exige compatibilidade com as strings já guardadas. Manter as colunas alargadas.

O script aplica-se ao esquema do repositório. O histórico guarda o multiplicador em DECIMAL(20,2), que já comporta os fatores dos jogos. As restantes quantias ficam em JSON, sem novas colunas. A API verifica o esquema antes de gravar e deixou de executar ALTER em pedidos de jogadores.

## Auditoria da main em 48a878a

Os valores antigos da tabela são os limites para a entrada manual, com saldo suficiente. O último degrau 1–2–5 podia ser inferior. Nas slots a restrição vinha de `src/core/betLadder.ts`. Os nomes de ficheiro abaixo são relativos a `src/games/<jogo>/`.

| Jogo e ficheiros | Multiplicador máximo usado anteriormente | Teto antigo em moedas | Custo das compras ou opções |
|---|---:|---:|---|
| Sweet Bonanza · SweetBonanzaView.tsx | 25 000× | 360 B | 100× e 500×, ante separado |
| Sugar Rush · SugarRushView.tsx | 25 000× | 360 B | 100× e 500× |
| 5 Lions · FiveLionsView.tsx | 5 000× | 1,8 T | 100×, ante separado |
| Le Bandit · LeBanditView.tsx | 10 000× | 900 B | 2,67×, 38,01×, 85,36×, 209,52× e 4 433× |
| Zeus vs Hades · ZeusVsHadesView.tsx | 15 000× | 600 B | 75× ou 150× e 300× |
| Power of Merlin · PowerOfMerlinView.tsx | 40 000× | 225 B | 150× |
| RIP City · RipCityView.tsx e round.ts | 12 500× | 720 B | 3×, 20×, 50×, 110× e 200× |
| Hand of Anubis · HandOfAnubisView.tsx e round.ts | 10 000× | 900 B | 129× e 200× |
| Ferrão Forge · FerraoForgeView.tsx e round.ts | 5 000× | 1,8 T | 100× |
| Ferrão Canyon · FerraoCanyonView.tsx e round.ts | 5 000× | 1,8 T | 100×, ante separado |
| Sticky Diamonds · StickyDiamondsView.tsx | 2 000× | 4,5 T | Sem compra |
| Ferrão Minas · engine.ts, round.ts e FerraoMinasView.tsx | Dependia do número de minas | 1 765 989 167 a 367 346 938 775 510 | Moedas inteiras |
| Ferrão HiLo · engine.ts, round.ts e FerraoHiLoView.tsx | 10 000× | 900 B | Moedas inteiras |
| Candy Bomb Blitz · src/core/types/game.ts | 15 000× | 2,5 B nos metadados | Em breve, sem motor jogável |

| Caminhos | Comportamento anterior |
|---|---|
| src/core/betLadder.ts, useBetLadder.ts e betUtils.ts | Divisão de 9 Qa pelo maxWin, expoentes até 16, MAX limitado aos degraus e custos aproximados. |
| src/core/types/game.ts | maxBet de 2,5 B nos 14 registos. Era também o último degrau clássico, sem impedir por si só a extensão dinâmica. |
| src/core/BetValueInput.tsx, betLadder.ts e src/games/originals/Controls.tsx | 14 caracteres e sufixos até Qa nas slots. 10 algarismos e apenas dígitos nos Originals. |
| src/core/formatMoney.ts | A apresentação já ia até Dc. Faltava a leitura simétrica dos sufixos e a formatação exata dos decimais. |
| src/core/battles/actions.ts, model.ts e src/lobby/components/Battles.tsx | Divisor adicional de quatro nos dois formatos. Pote convertido em número antes de liquidar. |
| src/core/challenges/useSlotRound.ts, src/core/wallet/walletService.ts, walletStore.ts e src/core/roundCoins.ts | Operações com Number, arredondamento à unidade desde 1 M e perda de cêntimos na leitura de valores altos. As regras dos motores continuam separadas. |
| src/core/api/cloudSyncService.ts e cloudConflict.ts | Reconstrução da aposta a partir do multiplicador arredondado, perda de precisão na leitura e na comparação do total apostado. |
| src/lobby/components/AccountModal.tsx e VipVaultModal.tsx | Entrada admin de 14 caracteres e transferências convertidas para Number. |
| src/core/progression/progressionConfig.ts e componentes VIP | Os antigos patamares por nível dimensionam recompensas. As legendas davam a entender que ainda limitavam apostas. |
| server/api/_bootstrap.php, admin/set-balance.php e config.example.php | Conversões para float, limite de 10³⁰ no saldo e cortes silenciosos no histórico. MAX_COINS de configurações antigas já era ignorado. MAX_LEVEL de 1 000 bloqueava progressos legítimos de grande volume. |
| server/schema.sql | DECIMAL(38,2) para saldo, aposta e prémio. Instalações anteriores podiam ainda usar DECIMAL(18,2). |

## Regras de cálculo

- A aposta simples máxima é o menor valor entre o saldo disponível e 1 Dc (10³³). Em compras e opções pagas o limite aplica-se ao custo total. O MAX inverte o cálculo do custo, incluindo arredondamento de meio cêntimo para cima. Com 1 Sp de saldo, uma compra de 500× aceita 2 Sx. Os torneios continuam com aposta e banco próprios.
- A carteira calcula em cêntimos BigInt. O formato persistido e enviado usa moedas, com strings decimais de duas casas a partir de 10¹² em valor absoluto. O cliente também lê números antigos. O PHP devolve os DECIMAL monetários como strings. O histórico novo guarda a aposta efetiva em betAmount, separada do prémio.
- Os motores e animações das slots operam em Number. Para apostas a partir de 10¹⁰, enginePrize recupera o multiplicador do total do motor com oito casas e aplica-o aos cêntimos originais. A precisão do fator depende da resolução do motor. Verificar o adaptador se surgirem tabelas de pagamentos com mais casas. Minas e HiLo usam diretamente as frações dos motores, mantendo o arredondamento próprio do HiLo.
- Um prémio de 100 000× no teto vale 10³⁸. O máximo do Minas é 5,096294 × 10³⁹. DECIMAL(50,2) admite 48 algarismos inteiros. Não se aplica o teto da aposta ao saldo ou aos prémios.
- A API continua a sincronizar estados. Não recalcula as rondas nem certifica saldos no servidor. As casas já perdidas em clientes antigos não são recuperáveis.
