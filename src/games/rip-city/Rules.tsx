import { images } from './assets';
import { CAT, FS, LINES, PAY, symbols, WILD } from './math';

export function Rules() {
  return (
    <div className="rc-rules">
      <p>
        19 linhas fixas, da esquerda para a direita. Recebes o melhor prémio por linha, em múltiplos
        da aposta base. Sem cascatas.
      </p>
      <table>
        <thead>
          <tr>
            <th>Símbolo</th>
            <th>3</th>
            <th>4</th>
            <th>5</th>
          </tr>
        </thead>
        <tbody>
          {[[WILD], [0], [1, 2], [3, 4], [5, 6], [7, 8, 9]].map((group) => (
            <tr key={group[0]}>
              <td>
                {group.map((id) => (
                  <img key={id} src={images[id]} alt={symbols[id]} />
                ))}
              </td>
              {PAY[group[0]].map((n) => (
                <td key={n}>{n.toLocaleString('pt-PT')}×</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        <img src={images[CAT]} alt="Wild Cat" /> O Wild Cat substitui símbolos como o WILD, exceto
        FS. Desce até à base quando a cabeça ou o corpo participa num ganho. Se só a cabeça ganhar,
        a descida é visual. Quando o corpo participa e absorve um WILD, multiplica a zona expandida
        por 2× a 200×. Os multiplicadores na mesma linha somam-se.
      </p>
      <p>
        <img src={images[FS]} alt="FS" /> 3 FS dão 10 rodadas Ro$$ com mais Wild Cats e WILDs. 4 FS
        dão 10 rodadas Maxx. Cada rolo ativado no Maxx garante um Wild Cat nas rodadas seguintes.
      </p>
      <p>
        Nos bónus, 3 FS dão mais 4 rodadas. Com 4 FS no Ro$$ passas ao Maxx com pelo menos 10
        rodadas. O prémio máximo de 12 500× termina a ronda, incluindo o bónus.
      </p>
      <h3>Linhas de pagamento</h3>
      <div className="rc-paths">
        {LINES.map((path, i) => (
          <div key={i}>
            <span>{i + 1}</span>
            {Array.from({ length: 25 }, (_, j) => (
              <i key={j} className={path[j % 5] === Math.floor(j / 5) ? 'on' : ''} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
