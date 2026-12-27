import { art, wordmark } from './assets';
import { REGULAR_SYMBOL_META, REGULAR_SYMBOLS, SCATTER_FREE_SPINS, SCATTER_PAYTABLE } from './config/symbols';
import { BONUS_BUY_COST_MULT, MAX_WIN_MULTIPLIER, PAYLINES } from './config/mathConfig';

export function Rules() {
  return <>
    <img className="ff-wordmark" alt="Ferrão Soluções" src={wordmark} />
    <h2>Como jogar</h2>
    <p>São 20 linhas fixas. Conta o melhor prémio por linha, da esquerda para a direita, a partir do primeiro rolo. Os valores multiplicam a aposta total.</p>
    <table><thead><tr><th>Símbolo</th><th>3</th><th>4</th><th>5</th></tr></thead>
      <tbody>{[...REGULAR_SYMBOLS, 'bonus' as const].map(id => {
        const pay = id === 'bonus' ? SCATTER_PAYTABLE : REGULAR_SYMBOL_META[id].pay;
        return <tr key={id}><th><img src={art[id]} alt=""/>{id === 'bonus' ? 'BONUS' : REGULAR_SYMBOL_META[id].name}</th>
          {([3,4,5] as const).map(n => <td key={n}>{pay[n].toLocaleString('pt-PT')}×</td>)}</tr>;
      })}</tbody>
    </table>
    <p>O WILD substitui os produtos NEXO nos rolos 2, 3 e 4. Cada linha recebe a soma dos multiplicadores das casas vencedoras ou 1× se a soma for zero.</p>
    <p>Os símbolos vencedores desaparecem e novos símbolos caem. Cada casa vencedora sobe 1× por cascata, mesmo que pertença a várias linhas. Os multiplicadores reiniciam em cada jogada base e acumulam durante as jogadas grátis.</p>
    <p>O BONUS pode sair em qualquer rolo. Com 3, 4 ou 5 símbolos recebes {SCATTER_FREE_SPINS[3]}, {SCATTER_FREE_SPINS[4]} ou {SCATTER_FREE_SPINS[5]} jogadas grátis, respetivamente. Durante o bónus, 3 ou mais dão outras 5 jogadas.</p>
    <p>A compra custa {BONUS_BUY_COST_MULT}× a aposta. A ronda termina ao atingir {MAX_WIN_MULTIPLIER.toLocaleString('pt-PT')}×. Só o botão Turbo altera a velocidade.</p>
    <h3>Linhas de pagamento</h3>
    <div className="ff-patterns">{PAYLINES.map((line, index) =>
      <svg viewBox="0 0 50 30" key={index} aria-label={'Linha ' + (index + 1)}>
        <polyline points={line.map((v,i) => [i*10+5, v*10+5].join(',')).join(' ')} />
      </svg>)}</div>
  </>;
}
