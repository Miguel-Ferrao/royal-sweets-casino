/**
 * Regra global das slots: quando um bónus / Rodadas Grátis dispara durante o Autoplay,
 * o Turbo é desligado nesse momento. O jogador pode voltar a ligá-lo dentro do bónus.
 * Numa jogada manual o Turbo fica como estava.
 *
 * `disable` deve pôr o estado React e qualquer ref espelho a `false`.
 * Devolve `true` quando o Turbo foi efetivamente desligado.
 */
export function stopTurboOnAutoBonus(autoplay: boolean, turbo: boolean, disable: () => void): boolean {
  if (!autoplay || !turbo) return false;
  disable();
  return true;
}
