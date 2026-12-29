import { useId } from 'react';
import { cardName, rank, RANKS, suit } from './engine';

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

// Authored half-length portraits: feathered jack, pearl tiara and king's crown.
function Court({ r, s }: { r: number; s: number }) {
  const queen = r === 12;
  const jack = r === 11;
  return <g transform="translate(100 140)">
    <path d="M0-102 58-49V49L0 102 -58 49V-49Z" fill="none" stroke="#c49b50" strokeWidth="1.2" />
    <path d="M0-93 51-45V45L0 93 -51 45V-45Z" fill="none" stroke="#c49b50" strokeWidth=".7" />
    <circle r="53" fill="#ead7ad" opacity=".55" />
    <path d="M-49 33Q-41 7 -23 5Q-44-48 0-48Q42-45 26 9L49 33 0 80Z" fill="#1d2631" />
    <path d="M-22-31H21V-14L28-3 20 0 18 12 4 15 6 28 -18 14 -16-8Z" fill="#fff6e1" />
    <path d="M3-19 19-17 5-14 12-11M12 5 20 4" fill="none" stroke="#26222b" strokeWidth="2" />
    <path d="M-24-30Q-7-24 -11-8L-21-12Q-13 2 -21 13M-30-13Q-22 1 -30 13" fill="none" stroke="#d8b360" strokeWidth="3" />
    {!queen && !jack && <path d="M-15-9-1 7 10 3 20 6 20 18 5 36 -13 17Z" fill="#674725" />}
    {queen && <><circle cx="-16" cy="0" r="5" fill="#e4ba66" /><path d="M-17 5 -21 12 -16 17 -11 12Z" fill="#ffefd9" /></>}
    <path d="M-50 34 -30 13 0 44 29 12 50 34 0 81Z" stroke="#d3a454" strokeWidth="3" />
    <path d="M-43 32 -2 72 43 32M-39 26 0 61 37 26M-29 14 0 44 28 13" fill="none" stroke="#ffe4a3" strokeWidth="2.5" />
    <path d="M0 27 15 43 0 59 -15 43Z" fill="#fff7e6" stroke="#c5953b" strokeWidth="2" />
    <Pip s={s} x={0} y={43} size={16} />
    {jack ? <>
      <path d="M-33-29Q-49-50 -13-55Q19-57 29-31Z" stroke="#b88b41" strokeWidth="2" />
      <path d="M-23-33Q-34-72 12-78Q13-54 -23-33Z" fill="#c89d4e" />
      <path d="M-23-33 -3-64" stroke="#fce2a1" strokeWidth="2" />
    </> : <path d={queen
      ? 'M-29-29 -36-55 -18-43 0-73 18-43 36-55 29-29Z'
      : 'M-30-29 -37-63 -17-48 -12-64 0-52 13-64 17-48 37-63 30-29Z'}
      fill="#dab164" stroke="#956e31" strokeWidth="2" />}
    <path d="M-33-30H33" stroke="#89632e" strokeWidth="7" />
    <path d="M-33-32H33" stroke="#ffe4a0" strokeWidth="3" />
    {!jack && <path d="M0-55 7-46 0-37 -7-46Z" stroke="#fff3cc" strokeWidth="1.5" />}
  </g>;
}

function Centre({ r, s }: { r: number; s: number }) {
  if (r >= 11) return <Court r={r} s={s} />;
  if (r === 1) return <>
    <g fill="none" stroke="#bf9447" transform="translate(100 140)">
      <path d="M0-92 62 0 0 92 -62 0ZM0-82 56 0 0 82 -56 0Z" />
      <circle r="63" strokeDasharray="1 4" strokeWidth="2" />
      <path d="M0-99 5-90 0-81 -5-90ZM0 99 5 90 0 81 -5 90Z" fill="#c7a058" />
    </g>
    <Pip s={s} x={100} y={140} size={106} />
    <g fill="none" stroke="#e6bd70" strokeWidth="3"><Pip s={s} x={100} y={140} size={85} /></g>
  </>;
  const side = r < 4 ? [] : r < 6 ? [62, 218] : r < 9 ? [62, 140, 218] : [54, 111, 169, 226];
  const middle = r === 2 ? [62, 218] : r === 3 ? [62, 140, 218]
    : [5, 9].includes(r) ? [140] : r === 7 ? [101] : r === 8 ? [101, 179] : r === 10 ? [82, 198] : [];
  const size = r <= 3 ? 47 : r <= 6 ? 40 : 34;
  return <>{[62, 100, 138].map(x => (x === 100 ? middle : side).map(y =>
    <Pip key={x + ':' + y} s={s} x={x} y={y} size={size} invert={y > 140} />))}</>;
}

export function Card({ card, mini = false }: { card: number; mini?: boolean }) {
  const id = useId();
  const r = rank(card), s = suit(card);
  const ink = s === 1 || s === 2 ? '#b21e3c' : '#1b212b';
  return <svg className="fh-face" viewBox="0 0 200 280" role="img" aria-label={cardName(card)}
    fill={ink} fontFamily="Inter, system-ui, sans-serif" fontWeight="800" textAnchor="middle">
    <defs>
      <linearGradient id={id} x1="0" x2=".65" y2="1">
        <stop stopColor="#fff"/><stop offset=".53" stopColor="#fcf8ee"/><stop offset="1" stopColor="#e9e2d1"/>
      </linearGradient>
    </defs>
    <rect x="1" y="1" width="198" height="278" rx="15" fill={`url(#${id})`} stroke="#fff8df" strokeWidth="2" />
    {mini ? <>
      <text x="100" y="125" fontSize="110">{RANKS[r - 1]}</text>
      <Pip s={s} x={100} y={202} size={98} />
    </> : <>
      <rect x="7" y="7" width="186" height="266" rx="10" stroke="#bd9c60" fill="none" strokeWidth="1.2" />
      {[0, 180].map(angle => <g key={angle} transform={`rotate(${angle} 100 140)`}>
        <text x="27" y="40" fontSize={r === 10 ? 25 : 32} letterSpacing="-1.7">{RANKS[r - 1]}</text>
        <Pip s={s} x={27} y={56} size={21} />
        <path d="M76 17H94L100 13 106 17H124M100 13V21" stroke="#b78a42" fill="none" />
      </g>)}
      <Centre r={r} s={s} />
    </>}
  </svg>;
}
