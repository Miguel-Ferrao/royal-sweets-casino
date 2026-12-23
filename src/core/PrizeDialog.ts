import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { PrizeCard, type Prize } from './PrizeCard';
import { audioManager } from './audio/audioManager';

// Native modal keeps the reels and keyboard shortcuts out of the interaction.
export function showPrize(prize: Prize) {
  return new Promise<void>((resolve) => {
    const dialog = document.createElement('dialog');
    dialog.className = 'fp-prize';
    dialog.setAttribute('aria-label', prize.title);
    dialog.oncancel = (e) => e.preventDefault();
    dialog.onkeydown = (e) => {
      e.stopPropagation();
      if (e.repeat) e.preventDefault();
    };
    (document.fullscreenElement ?? document.body).append(dialog);
    const root = createRoot(dialog);
    const close = () => {
      dialog.close();
      root.unmount();
      dialog.remove();
      resolve();
    };
    dialog.showModal();
    root.render(createElement(PrizeCard, { ...prize, close }));
  });
}

export function showMaxWin(
  name: string,
  cap: number,
  amount: number,
  bonus: boolean,
  duration?: number
) {
  audioManager.play('big_win');
  return showPrize({
    title: 'MAX WIN ATINGIDO!',
    duration,
    label: name + ' · ' + cap.toLocaleString('de-DE') + '×',
    amount,
    message:
      'Atingiste o prémio máximo desta slot! ' +
      (bonus
        ? 'O bónus termina aqui. Não há mais rodadas grátis.'
        : 'A ronda termina aqui com o pagamento máximo.'),
  });
}
