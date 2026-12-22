export const CAP = 12_500;
export const COST = { base: 1, hunt: 3, two: 20, three: 50, ross: 110, maxx: 200 };
export type Mode = keyof typeof COST;
export type Bonus = 'ross' | 'maxx';

export const symbols = [
  'sym-8ball',
  'sym-smiley',
  'sym-dice',
  'sym-skull',
  'sym-banana',
  'sym-a',
  'sym-k',
  'sym-q',
  'sym-j',
  'sym-10',
  'wild',
  'wild-cat',
  'scatter',
] as const;
export const WILD = 10,
  CAT = 11,
  FS = 12;

// Multiples of the base bet for 3, 4 and 5 matches (10%, 30%, 100%).
export const PAY = [20, 17.5, 17.5, 15, 15, 10, 10, 5, 5, 5, 25].map((x) => [
  x / 10,
  (x * 3) / 10,
  x,
]);

// Row per reel, numbered from the top.
export const LINES = [
  [2, 2, 2, 2, 2],
  [1, 1, 1, 1, 1],
  [3, 3, 3, 3, 3],
  [0, 0, 0, 0, 0],
  [4, 4, 4, 4, 4],
  [0, 1, 2, 3, 4],
  [4, 3, 2, 1, 0],
  [0, 1, 2, 1, 0],
  [4, 3, 2, 3, 4],
  [1, 2, 3, 2, 1],
  [3, 2, 1, 2, 3],
  [2, 1, 0, 1, 2],
  [2, 3, 4, 3, 2],
  [0, 0, 1, 2, 2],
  [4, 4, 3, 2, 2],
  [2, 2, 1, 0, 0],
  [2, 2, 3, 4, 4],
  [1, 0, 1, 0, 1],
  [3, 4, 3, 4, 3],
];

export const MULTIPLIERS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 15, 20, 25, 50, 100, 200].map(
  (value, i) => ({
    value,
    weight: [4500, 2400, 1300, 700, 400, 250, 150, 100, 90, 50, 30, 16, 9, 4, 1][i],
  })
);

export const triggerRate = 0.0041;
export const profiles = {
  base: { cat: 0.026, wild: 0.005, guaranteed: 0 },
  hunt: { cat: 0.031, wild: 0.006, guaranteed: 0 },
  two: { cat: 0.0565, wild: 0.0413, guaranteed: 2 },
  three: { cat: 0.026, wild: 0.0396, guaranteed: 3 },
  ross: { cat: 0.24365, wild: 0.035, guaranteed: 0 },
  maxx: { cat: 0.06465, wild: 0.027, guaranteed: 0 },
};
