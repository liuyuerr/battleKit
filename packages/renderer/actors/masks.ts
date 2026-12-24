import type { Brush, Kind } from './atlas'

const ink = '#100e24'

function swordsman({ fill: f, line: l }: Brush) {
  // Undercut, lit cheek and a cloth mask.
  f('#2d243a', 'M-5 -12L4 -16L10 -13L10 -8L12 -6L10 -5L8 1L3 2L1 6L-6 4Z', ink)
  f('#bb6958', 'M-6 -14L7 -18L10 -13L9.7 -9L12 -6L10 -5L5 -4L-3 -5Z')
  f('#ffc582', 'M4 -14L9 -12L9 -9L11.3 -6.5L6.5 -6L4 -5Z')
  f('#ffd9ae', 'M9.1 -8.9L11.3 -6.5L10 -6.2Z')
  f('#4b2534', 'M2 -12L9.9 -10L7.4 -7.4L4 -7.8Z')
  f('#151329', 'M2.2 -10.8L5.7 -11.6L9.5 -9.6L10 -9.6L9 -8.9L4.6 -9.8L7 -10Z')
  f('#fff3ac', 'M4.8 -9.2L9.6 -8.8L7.4 -7.8L5.6 -8Z')
  f('#ff7131', 'M7.5 -9.1L8.6 -9L8 -7.8L7.2 -7.9Z')
  f('#12142b', 'M-8 -11L0 -6L3.8 -5L10.8 -5.8L9.4 -0.1L7 2.4L-6 1Z', ink, 0.6)
  f('#30304a', 'M-2 -6.6L3.3 -5L10.8 -5.8L9.4 -3.7L3.3 -3.1Z')
  f('#474157', 'M4.5 -4.7L10.6 -5.7L9.7 -4.5L5.3 -3.5Z')
  l('#d89568', 'M3.8 -5L10.7 -5.8', 0.48)
  l('#748a9e', 'M9.4 -4.1L8.7 -1L7.6 0', 0.64)
  f('#df9671', 'M-2.7 -9.4L0.1 -8.7L0.9 -5.6L-1.4 -5Z', ink, 0.55)
  l('#ffbb61', 'M-1.3 -5.7L-1.6 -2', 0.75)
  f('#fff4c2', 'M-1.6 -4L-0.8 -2.5L-1.7 -1L-2.4 -2.5Z')
  // Separate silver locks, with a blue shadow plane and amber bounce light.
  f(
    '#7489a9',
    'M-8 -4L-16 1L-11 -6L-20 -4L-12 -10L-21 -10L-11 -14L-18 -17L-5 -17L-13 -24L0 -20L6 -24L4 -20L14 -19L11 -16L16 -15L11 -13L11.5 -9L8.8 -13L8 -15L2 -10L0.2 -3L-1 -8L-5 0L-5.3 -4L-10 1Z',
    ink,
    1,
  )
  f(
    '#b6def1',
    'M-9 -4L-15 -3L-8 -8L-17 -6L-8 -12L-19 -10L-9 -14L-16 -16L-2 -16L-10 -22L0.5 -19L5 -22L3 -19L13 -18.6L10 -15.8L14 -15L11 -14L11 -11L8 -15L0.5 -7.6L2 -12Z',
  )
  f(
    '#fff9e7',
    'M-17 -10L-6 -15L-14 -16.5L-1 -16L-9 -22L0 -19.5L5 -23L3.6 -19.7L13.1 -19L10 -16L15 -15L10 -14L8.3 -15.5L0.9 -10L4.8 -15.4L-7 -11.2L-3.3 -14Z',
  )
  f('#f2d0ad', 'M-13 -6L3 -14L-3 -9L-6 -6L-5.3 -8Z')
  f('#fff0ce', 'M8 -16L5 -10L3.8 -11L0.3 -4.2L1.2 -10L4 -14.3Z')
  f('#fed99b', 'M9.5 -15L14.8 -15L11 -13.7L11.5 -10.1Z')
  l('#ffffff', 'M-13 -16.2L-1.5 -16.7L-8 -21.5M4 -19.2L12.8 -18.9', 0.62)
  l('#8ddff8', 'M-19 -10.1L-11 -13.6M-12 -5L-18 -4.1', 0.65)
}

function silverMane({ fill: f, line: l }: Brush) {
  f('#526484', 'M0 -3Q-12 -8 -21 3L-35 13L-25 10L-34 18L-22 15L-28 21L-13 14L-7 6L-10 13L0 5L3 0Z', ink, 0.9)
  f('#b2d5e8', 'M0 -3Q-12 -7 -21 3L-33 12L-19 6L-30 16L-14 10L-7 3L-8 7Z')
  f('#f7f9ee', 'M-1 -2Q-11 -7 -20 3L-32 11L-19 5L-11 -0.2L-14 4Z')
  l('#cceffc', 'M-35 13L-24 6M-18 1Q-9 -6 -1 -3', 0.75)
  f('#d77b31', 'M-6 -4L1 -4L4 3L-2 5Z', ink)
  f('#ffce65', 'M-5 -3L0 -4L2 0L-3 1Z')
}

function oni({ fill: f, line: l }: Brush, elite: boolean) {
  const trim = elite ? '#e4a14a' : '#9898b0'
  const hi = elite ? '#ffdf86' : '#d8d3d5'
  const copper = elite ? '#a2542c' : '#625575'
  // Distant horn, segmented neck guard, helmet bowl.
  f(copper, 'M5 -12L12 -16Q16 -19 17 -25Q19 -16 11 -10L6 -6Z', ink, 0.85)
  f(hi, 'M12 -15Q16 -19 17 -24L16 -16L11 -12Z')
  f('#21192e', 'M-9 -15Q-4 -23 6 -17L11 -12L10 -6L12 -0.4L3 4L-5 1L-16 4L-12 -4L-19 -2L-13 -10Z', ink, 1.35)
  f('#403552', 'M-11 -13Q-5 -22 5 -17L11 -13L4 -10L-5 -6L-17 -5L-13 -10Z')
  f('#3a2d46', 'M-5 -8L-8 2L-17 4L-12 -3L-16 -2L-11 -8Z')
  l('#aa89b2', 'M-17 -2L-10 -5L-9 -7M-15 2L-8 -1', 0.75)
  f('#161023', 'M-5 -11L11 -11L12 -6L10 -1L6 2.5L2 1L-3 -5Z')
  // Split V-shaped eye, with a hot red core.
  f('#a51d44', 'M-4 -10L10 -9L11 -7L7 -5L1 -6Z')
  f('#fc2552', 'M-4 -10L9.6 -8.4L7 -6L1 -7Z')
  f('#ffb482', 'M-1 -9.4L8.9 -7.9L6 -7.1L2.5 -7.6Z')
  l('#ff4565', 'M3 -8.7L13 -7.4', 0.62)
  f('#fff2bb', 'M4 -8.6L7.5 -8.1L6.3 -7.3L4.5 -7.6Z')
  f('#67587c', 'M-1 -8L3 -5L8 -4.6L10 -7L13 -5L10 -3L12 -1L9 2L4 2L-2 0Z', ink, 0.7)
  f('#2f263f', 'M-1 -5.6L5 -3L10 -3.6L7 0L1 -1Z')
  f('#a594a6', 'M-1 -7L3.8 -5.1L8 -4.8L3.5 -4L0 -4.5Z')
  f(hi, 'M3.6 -2.5L5.3 -2L6 -5.4L6.6 -1.4L8.5 -1L10 -4.5L10.2 -0.25L6 0.4Z')
  f(copper, 'M-7 -15L-4 -19L4 -18L10 -14L14 -13L10 -10L6 -9L-6 -10L-13 -8Z', ink, 0.8)
  f('#2b213a', 'M-6 -15L-3 -18L3 -17.5L10 -13L6 -11L-6 -12L-11 -10Z')
  f('#544567', 'M-3 -17L2 -18L7 -15L-4 -15L-7 -13Z')
  l(trim, 'M-12 -8.4L-7 -10.3L6.5 -9.8L14 -13M-9 -13L-5 -17L-2 -18', 1)
  l(hi, 'M4 -10L7 -9.7L13 -12.3', 0.65)
  if (elite) {
    f('#e19443', 'M1 -15L-1 -27L5 -20L9 -28L9 -16L5 -11Z', ink, 0.77)
    f('#ffdd86', 'M0 -24L4 -18L9 -27L7 -16L5 -14Z')
    f('#92203f', 'M4 -17L5 -20L7 -17L5 -14Z')
    l('#ff784d', 'M5.7 -18L5 -15.6', 0.8)
  }
  // Near horn winds backwards out from the brow.
  f(copper, 'M-6 -10Q-16 -11 -18 -25Q-12 -17 -2 -16L1 -12L-3 -7Z', ink, 0.9)
  f(trim, 'M-6 -12Q-15 -13 -17.6 -23Q-13 -17 -5 -16L-2 -14Z')
  f(hi, 'M-17.5 -24Q-13 -17 -5 -16L-5 -14.5Q-14 -18 -17.5 -24Z')
  f('#251e39', 'M-8 -13L-3 -15L1 -11L-1 -5L-6 -4L-10 -8Z', ink, 0.6)
  f(copper, 'M-8 -11L-4 -13L-1 -10L-3 -6L-7 -7Z')
  f('#c53251', 'M-6 -10L-4 -12L-2 -10L-4 -8Z')
  l(hi, 'M-8 -11L-4 -13L-2 -11', 0.65)
  l('#e39975', 'M10 -3L12 -2L9 1', 0.52)
}

function helmetPlume({ fill: f, line: l }: Brush, elite: boolean) {
  const base = elite ? '#665269' : '#71213f'
  const bright = elite ? '#e19b8e' : '#fa505a'
  f(base, 'M1 4L-14 1L-10 4L-18 4L-25 7L-21 1L-34 6L-24 -2L-32 -2Q-14 -12 0 -3Z', ink)
  f(bright, 'M1 -2Q-14 -12 -31 -2L-13 -5L-24 0L-10 -2L-3 1Z')
  l(elite ? '#ffdeaa' : '#ff8669', 'M-28 -3Q-12 -10 -4 -4', 0.76)
}

function collar({ fill: f, line: l }: Brush, hero: boolean) {
  const shade = hero ? '#bf4124' : '#801b3b'
  const fabric = hero ? '#ff871b' : '#bc263e'
  const light = hero ? '#ffe066' : '#ff6c60'
  f(shade, 'M-11 -4Q-5 -1 1 -2L9 -1.5L11 0L9 2L9 5L4 8L-3 5L-11 3L-9 1Z', ink)
  f(fabric, 'M-11 -4Q-4 -1 0 -2L9 -1.5L10 0L7 1.3L-4 2L-9 1Z')
  f(fabric, 'M-6 3L1 3L9 1L8 4L4 7L6 4L2 5Z')
  l(light, 'M-10 -3.8Q-5 -1.5 0 -1.7L8.5 -1.4L10 0M0 3.7L8 2.2', 0.8)
  l('#3e1830', 'M-6 2L1 3L8 1.8', 0.46)
}

export function masks(kind: Kind) {
  const hero = kind === 'hero',
    elite = kind === 'elite'
  return {
    head: (p: Brush) => (hero ? swordsman(p) : oni(p, elite)),
    mane: (p: Brush) => (hero ? silverMane(p) : helmetPlume(p, elite)),
    collar: (p: Brush) => collar(p, hero),
  }
}
