import rye from './rye.woff2?inline';

// Print plates in a 100-unit square, with a second offset ink impression.
export const uri = (s: string) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s);
export const font = `<style>@font-face{font-family:Rye;src:url("${rye}") format("woff2")}</style>`;
const grad = (name: string, ...colors: string[]) =>
  `<linearGradient id="${name}" x2="0" y2="1">${colors.map((c, i) => `<stop offset="${i / (colors.length - 1)}" stop-color="#${c}"/>`).join('')}</linearGradient>`;
export const inks =
  grad('gold', 'ffffb1', 'ffb031', 'e26810', 'ffc24a') +
  grad('bone', 'fffbe7', 'ffdda1', 'b37743') +
  grad('steel', 'f1ffff', 'a9d6df', '50748a') +
  grad('sun', 'fff99c', 'ff8727', 'c42414') +
  grad('jade', 'e2ffa1', '46efad', '137b70');
const repeat = (n: number, fn: (i: number) => string) =>
  Array.from({ length: n }, (_, i) => fn(i)).join('');
const rays = (n: number, path: string) =>
  repeat(n, (i) => `<path transform="rotate(${(i * 360) / n} 50 50)" d="${path}"/>`);
const mirror = (s: string) => s + `<g transform="translate(100 0) scale(-1 1)">${s}</g>`;
const seal = (name: string, y: number, size: number, fill = 'bone') =>
  `<text font-family="Rye,serif" fill="url(#${fill})" stroke="#190e13" stroke-width="5" paint-order="stroke" x="50" y="${y}" font-size="${size}" text-anchor="middle">${name}</text>`;
const raven = `<path fill="#191425" d="M10 90L21 66 26 39Q28 7 58 11L74 19 94 39 71 35 83 43 64 41 60 54 78 66 63 65 72 79 48 72 53 87 33 79Z"/>
<path fill="#7188bd" d="M14 85L24 64 30 33Q36 10 57 14L71 20 49 21 37 29 51 25 37 40 28 54 35 33ZM38 48L57 39 44 58 58 47 50 64 61 68 45 65 46 76 35 67 25 76Z"/>
<path fill="#bfeaf3" d="M27 43Q31 11 57 14L44 18 48 20 37 22 39 24ZM67 25L91 37 70 34 61 37Z"/>
<path fill="#ffc155" d="M44 29L64 27Q57 41 49 32Z"/><circle cx="55" cy="30" r="2"/><path fill="#392849" d="M33 57L47 47 38 60 45 57 37 66 30 62Z"/>`;
export const rider = `<path fill="#17121b" d="M8 89L16 78 30 69 25 44 73 41 79 67 95 87 70 82 57 95 28 86Z"/>
<path fill="#cf3324" d="M26 57L48 64 73 52 73 68 82 77 66 76 55 92 34 79Z"/>
<path fill="#ff8650" d="M27 59L49 66 70 55 64 62 46 70 32 65 51 74 35 71 52 86 39 80Z"/>
<path d="M38 56L64 56 48 62ZM49 75L69 63 53 78 67 71 56 85Z"/>
<path fill="#ffe196" d="M31 48L45 51 37 53ZM52 51L67 45 60 52Z"/>
<path fill="#376962" d="M5 40Q8 33 25 35L29 14 34 9 51 13 59 9 65 11 73 29Q94 20 96 31 93 40 53 44 12 53 5 40Z" stroke="#170e17" stroke-width="3"/>
<path fill="#92b999" d="M27 33L31 13 48 16 57 13 45 20 34 18 34 28 64 24ZM6 40L28 41 64 35 91 27 75 36 30 45 13 45Z"/>
<path d="M24 34L69 27 73 33 21 40ZM11 89L23 78 32 76 18 88Z"/><path fill="#f6c07b" d="M43 34L47 28 52 32 48 38ZM14 84L23 77 29 76Z"/>`;
const lamp = `<path stroke="#f6ac63" stroke-width="5" fill="none" d="M34 32Q29 5 50 6T66 32"/>
<path fill="url(#gold)" stroke="#1b0d16" stroke-width="3" d="M18 85L29 74 22 41 18 37 30 26 37 26 38 17 62 17 63 26 70 26 82 37 78 41 71 74 82 85 81 91 19 91Z"/>
<path fill="#662321" d="M21 38H79L69 74H31ZM30 28H70L75 33H25ZM25 83L31 77H69L76 83Z"/>
<path fill="url(#sun)" d="M30 42H70L65 71H35Z"/><path fill="#fffbb6" d="M42 70Q34 59 47 53L44 44Q58 49 55 60L62 54Q64 68 55 70ZM32 44H39L36 58Z"/>
<path fill="#ffea95" d="M21 85H69L24 88ZM26 34H65L21 37ZM41 19H54L40 24Z"/>`;
const skull =
  mirror(`<path fill="url(#steel)" stroke="#140f16" stroke-width="3" d="M37 34Q5 39 6 10 -4 47 22 52L33 55Z"/>
<path fill="#344152" d="M5 28Q12 45 30 41L26 51Q5 46 5 28"/>
<path fill="url(#bone)" d="M51 23L43 21 27 28 23 42 14 48 20 65 34 63 42 90 51 94Z"/>
<path fill="#311c25" d="M19 49L28 43 39 55 31 61 23 59ZM49 74L47 89 43 84ZM29 30L37 25 33 30 37 37Z"/>
<path fill="#fffbe4" d="M25 42L31 31 44 46 32 39ZM34 62L41 58 42 76ZM38 27L49 25 46 39Z"/>`) +
  `<path d="M52 22L47 37 53 42 46 55 56 41 51 36 58 24Z"/>`;
const compass = `<circle cx="50" cy="50" r="43" fill="url(#gold)" stroke="#2a1115" stroke-width="3"/><circle cx="50" cy="50" r="36" fill="#174550" stroke="#692d20" stroke-width="3"/><g fill="#fff9c9">${rays(36, 'M49 16H51L50 22Z')}</g>
<g fill="url(#gold)" stroke="#29111b" stroke-width="2" transform="rotate(22 50 50)">${rays(4, 'M42 45L50 6 58 45Z')}<path d="M24 24L50 41 76 24 59 50 76 76 50 59 24 76 41 50Z"/><g fill="#fff6aa" stroke="none">${rays(4, 'M50 10V50L44 42Z')}</g><path fill="#ee4930" d="M50 11L57 42 50 50Z"/></g><circle cx="50" cy="50" r="7" fill="#541825" stroke="#ffda6c" stroke-width="3"/>`;
const badge = `<path fill="url(#gold)" stroke="#351521" stroke-width="3" d="M50 4L65 25 91 21 83 50 92 77 64 75 50 96 35 76 8 79 17 50 7 21 35 25Z"/>
<circle cx="50" cy="50" r="32" fill="#80301a" stroke="#ffed85" stroke-width="2"/><g fill="#ffd580">${rays(12, 'M48 22H52L50 29Z')}</g>${seal('WILD', 60, 29, 'gold')}`;
const flare = `<g fill="url(#gold)">${rays(12, 'M41 28L50 1 59 28Z')}</g><circle cx="50" cy="50" r="31" fill="url(#sun)" stroke="#841818" stroke-width="3"/><path d="M19 45Q50 21 81 45Q50 73 19 45" fill="#fff5aa"/><circle cx="50" cy="44" r="10"/>${seal('SOL', 78, 27, 'gold')}`;
const moon = `<path fill="url(#steel)" stroke="#ebffff" stroke-width="2" d="M64 9A42 42 0 1 0 91 63Q19 79 64 9Z"/><path fill="white" d="M72 13L75 32 90 36 76 40 72 57 67 40 52 36 67 32Z"/>${seal('LUA', 81, 29, 'steel')}`;
const peak = `<path fill="url(#sun)" stroke="#ffe59a" stroke-width="3" d="M50 4L96 85H4Z"/><path fill="#761821" d="M50 22L74 61 58 52 47 61 39 49 25 60Z"/>${seal('PICO', 84, 28, 'gold')}`;
const jade = `<path fill="url(#jade)" stroke="#d6ffb7" stroke-width="2" d="M5 36L27 12H73L95 36 50 90Z"/><path fill="#096464" d="M7 36L25 16 33 36 50 14 66 36 74 16 93 36 51 86 68 40 32 40 49 86Z"/><path fill="#fff" d="M18 26L32 14 63 15 34 19Z"/>`;
const plates = [
  ...['10', 'J', 'Q', 'K', 'A'].map((s, i) =>
    seal(s, 76, i === 0 ? 65 : 75, i % 2 ? 'bone' : 'steel')
  ),
  raven,
  rider,
  lamp,
  skull,
  compass,
  badge,
  flare,
  moon,
  peak,
  jade + seal('MINA', 75, 26, 'jade'),
  jade + seal('+2×', 62, 32, 'jade'),
  '<path opacity=".32" fill="#6e9289" d="M45 50L50 43 55 50 50 57Z"/>',
];
const wear = repeat(
  42,
  (i) => `<path d="M${(i * 37) % 91} ${((i * 17) % 85) + 9}l${2 + (i % 7)} -1 -3 1.7Z"/>`
);
export const tiles = plates.map((art, i) =>
  uri(`<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="-4 -4 108 108"><defs>${inks}${i < 5 || i >= 10 ? font : ''}<g id="plate" fill="#1b0e19">${art}</g></defs>
<use href="#plate" y="4" style="filter:brightness(.18)"/><use href="#plate"/><g opacity=".24">${wear}</g></svg>`)
);
