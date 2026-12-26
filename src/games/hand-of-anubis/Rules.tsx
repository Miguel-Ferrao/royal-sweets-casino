import { JUDGMENT_BLOCK_ART, SYMBOL_ART } from './assets';
import { JUDGMENT_MODIFIERS, UNDERWORLD_MODIFIERS } from './config/labels';
import { MATH_CONFIG } from './config/mathConfig';
import { HIGH_SYMBOLS, LOW_SYMBOLS, PAYTABLE, SYMBOL_LABELS } from './config/symbols';

const CLUSTER_HEADERS = ['5', '6', '7', '8', '9', '10', '11+'] as const;

export function Rules() {
  return (
    <div className="hoa-rules space-y-4 text-xs leading-relaxed text-[#CBD5E1]">
      <p>
        <strong>Hand of Anubis</strong> joga-se numa grelha <strong>5×6 Cluster Pays</strong> com
        cascatas. Combina <strong>5 ou mais</strong> símbolos iguais ligados ortogonalmente para
        ganhar. Prémio máximo: <strong>{MATH_CONFIG.maxWinMultiplier.toLocaleString('pt-PT')}×</strong>{' '}
        a aposta base.
      </p>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div className="rounded-xl border border-rose-500/25 bg-[#0e1017]/80 p-3">
          <div className="mb-1.5 flex items-center gap-2 font-bold text-rose-300">
            <img src={SYMBOL_ART.red_orb} alt="" className="h-7 w-7 rounded" />
            <span>Red Soul Orb (Wild)</span>
          </div>
          <p className="text-[11px] text-slate-300">
            Substitui símbolos pagantes no jogo base. Começa em 1× e ganha{' '}
            <strong>+1× por cada símbolo</strong> do cluster vencedor onde participa.
          </p>
        </div>

        <div className="rounded-xl border border-cyan-400/25 bg-[#0e1017]/80 p-3">
          <div className="mb-1.5 flex items-center gap-2 font-bold text-cyan-300">
            <img src={SYMBOL_ART.blue_orb} alt="" className="h-7 w-7 rounded" />
            <span>Blue Soul Orb (Wild)</span>
          </div>
          <p className="text-[11px] text-slate-300">
            Substitui símbolos pagantes no jogo base. Começa em 1× e ganha{' '}
            <strong>+1× por cada cluster</strong> vencedor onde participa. As duas Orbs multiplicam-se
            entre si no mesmo cluster.
          </p>
        </div>
      </div>

      <div className="rounded-xl border border-orange-500/25 bg-[#120d10]/85 p-3">
        <div className="mb-1 flex items-center gap-2 font-bold text-orange-300">
          <img src={SYMBOL_ART.green_orb} alt="" className="h-6 w-6 rounded" />
          <span>Underworld (3 Scatters ou Compra {MATH_CONFIG.buyUnderworldCostMultiplier}×)</span>
        </div>
        <p className="text-[11px] text-slate-300">
          Começas com 10 Free Spins. Cada símbolo vencedor removido soma <strong>+1×</strong> ao
          contador da sua coluna, em baixo. Só a esfera verde ativa a coluna e dá <strong>+3 FS</strong>.
          Só pode cair em colunas inativas. O prémio de cada grupo usa a soma dos contadores ativos
          (mínimo 1×).
        </p>
        {UNDERWORLD_MODIFIERS.map(([id, name, effect]) => (
          <div key={id} className="my-2 flex items-center gap-2">
            <img src={SYMBOL_ART[id]} alt="" className="h-9 w-9 rounded" />
            <span><strong>{name}</strong> · {effect}</span>
          </div>
        ))}
        <p className="text-[11px] text-slate-300">
          Ambos aplicam ×2, ×3, ×4, ×5 ou ×10, até 9.999× por coluna. Um contador a zero
          continua a zero. Os valores das colunas apagadas ficam guardados até à ativação.
        </p>
      </div>

      <div className="rounded-xl border border-emerald-400/25 bg-[#0a1412]/85 p-3">
        <div className="mb-1 flex items-center gap-2 font-bold text-emerald-300">
          <img src={JUDGMENT_BLOCK_ART.crusher} alt="" className="h-6 w-6 rounded" />
          <span>Judgment (4+ Scatters ou Compra {MATH_CONFIG.buyJudgmentCostMultiplier}×)</span>
        </div>
        <p className="text-[11px] text-slate-300">
          Começas com 3 respins e os cinco topos a 1×. Cada bloco especial repõe os 3 respins.
          As caveiras somam de +1 a +100 e os Anubis multiplicam de ×2 a ×10, até 9.999× por topo.
        </p>
        <div className="my-2 grid gap-2 sm:grid-cols-2">
          {JUDGMENT_MODIFIERS.map(([id, name, effect]) => (
            <div key={id} className="flex items-center gap-2">
              <img src={JUDGMENT_BLOCK_ART[id]} alt="" className="h-9 w-9 rounded" />
              <span><strong>{name}</strong> · {effect}</span>
            </div>
          ))}
        </div>
        <p className="text-[11px] text-slate-300">
          O gelo guarda o valor do topo depois dos modificadores. O <strong>Crusher</strong> só cai
          sobre dois ou mais blocos e junta os seus valores num único bloco, libertando espaço.
        </p>
      </div>

      <div>
        <h3 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[#E5B84B]">
          Tabela de Pagamentos (× Aposta Base)
        </h3>
        <div className="overflow-x-auto rounded-xl border border-white/10 bg-[#080a10]/90">
          <table className="w-full text-center text-[11px]">
            <thead>
              <tr className="border-b border-white/10 text-slate-400">
                <th className="px-2 py-1.5 text-left">Símbolo</th>
                {CLUSTER_HEADERS.map((h) => (
                  <th key={h} className="px-1.5 py-1.5">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[...HIGH_SYMBOLS].reverse().map((sym) => (
                <tr key={sym} className="border-b border-white/[0.05]">
                  <td className="flex items-center gap-1.5 px-2 py-1 text-left font-semibold text-white">
                    <img src={SYMBOL_ART[sym]} alt="" className="h-5 w-5 rounded-sm" />
                    <span>{SYMBOL_LABELS[sym]}</span>
                  </td>
                  {PAYTABLE[sym].map((val, i) => (
                    <td key={i} className="tabular px-1.5 py-1 text-amber-200">
                      {val}×
                    </td>
                  ))}
                </tr>
              ))}
              {[...LOW_SYMBOLS].reverse().map((sym) => (
                <tr key={sym} className="border-b border-white/[0.04]">
                  <td className="px-2 py-1 text-left font-bold text-slate-300">
                    {SYMBOL_LABELS[sym]}
                  </td>
                  {PAYTABLE[sym].map((val, i) => (
                    <td key={i} className="tabular px-1.5 py-1 text-slate-300">
                      {val}×
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
