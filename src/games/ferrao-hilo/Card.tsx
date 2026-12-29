import { cardName, rank, RANKS, suit } from './engine';
import { aces, base, court } from './deck';

// Paths in a 100 × 100 box, with the same optical centre across all four suits.
const shapes = [
  'M50 2C39 20 6 36 6 59C6 82 34 87 46 69Q45 87 31 96H69Q55 87 54 69C66 87 94 82 94 59C94 36 61 20 50 2Z',
  'M50 95C39 79 4 57 4 31C4 6 34 -1 50 22C66 -1 96 6 96 31C96 57 61 79 50 95Z',
  'M50 1Q68 29 89 50Q68 71 50 99Q32 71 11 50Q32 29 50 1Z',
  'M50 3C26 3 20 27 36 44C6 32 -8 67 14 79Q32 89 46 69Q44 88 31 97H69Q56 88 54 69Q68 89 86 79C108 67 94 32 64 44C80 27 74 3 50 3Z',
];

function Pip({ s, x, y, size, invert = false }: { s: number; x: number; y: number; size: number; invert?: boolean }) {
  return <path d={shapes[s]} transform={`translate(${x} ${y}) scale(${(invert ? -size : size) / 100}) translate(-50 -50)`} />;
}

function Pips({ r, s }: { r: number; s: number }) {
  const sides = r < 4 ? [] : r <= 5 ? [276, 972] : r <= 8 ? [276, 624, 972] : [252, 500, 748, 996];
  const centre = r === 2 ? [280, 968] : r === 3 ? [264, 624, 984]
    : r === 5 || r === 9 ? [624] : r === 7 ? [450] : r === 8 ? [450, 798] : r === 10 ? [376, 872] : [];
  const size = r <= 3 ? 176 : r <= 6 ? 126 : r <= 8 ? 116 : 106;
  return <>{[324, 416, 508].map(x => (x === 416 ? centre : sides).map(y =>
    <Pip key={x + ':' + y} s={s} x={x} y={y} size={size} invert={y > 624} />))}</>;
}

export function Card({ card, mini = false }: { card: number; mini?: boolean }) {
  const r = rank(card), s = suit(card);
  const red = s === 1 || s === 2;
  const numeric = r >= 2 && r <= 10;
  const face = mini || numeric ? base : r === 1 ? aces[s] : court[r - 11][Number(red)];
  // Native art coordinates. J has a 130px notch, A/K/Q have 137–139px.
  // Number cards have a continuous gilded border and filigree up to x=135.
  const x = numeric ? 188 : r === 11 ? 65 : 69;
  const y = numeric ? 249 : 143;
  return <span className="fh-face" role="img" aria-label={cardName(card)}>
    <img src={face} alt="" draggable={false} />
    <svg aria-hidden="true" viewBox="0 0 832 1248" fill={red ? '#a20d27' : '#10141c'}
      fontFamily="'Times New Roman', serif" fontWeight="bold" textAnchor="middle">
      {mini ? <>
        <text x="416" y="590" fontSize="510" textLength={r === 10 ? 505 : 364} lengthAdjust="spacingAndGlyphs">{RANKS[r - 1]}</text>
        <Pip s={s} x={416} y={851} size={392} />
      </> : <>
        {[0, 180].map(angle => <g key={angle} transform={`rotate(${angle} 416 624)`}>
          <text x={x} y={r === 12 ? y - 8 : y} fontSize={r === 10 ? 123 : 142} textLength={r === 10 ? 111 : r === 11 ? 79 : 98}
            lengthAdjust="spacingAndGlyphs">{RANKS[r - 1]}</text>
          <Pip s={s} x={x} y={y + 76} size={92} />
        </g>)}
        {numeric && <Pips r={r} s={s} />}
      </>}
    </svg>
  </span>;
}
