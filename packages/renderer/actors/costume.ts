import type { Job } from '../../schema/model'
import type { Brush, Piece } from './atlas'

type Costume = Partial<Record<Piece, (brush: Brush) => void>>
const ink = '#100f25'
const gold = '#ffdc82'
const ivory = '#fff7d9'

// These pieces use the same joints as the base armour. All paths are baked once per outfit.
function face({ fill: f, line: l }: Brush, iris: string) {
  f('#ab5552', 'M-9 -16L3 -19L10 -12L10 -8L12 -6L10 -5L8 1L3 2L1 5L-6 4Z', ink)
  f('#eea273', 'M-7 -13L7 -17L9.7 -12L9.7 -8L11.6 -6L10 -5L8 0L4 1L-5 -4Z')
  f('#ffda9f', 'M2 -12L9 -14L9.7 -8L11.6 -6L9.8 -5L8 -.4L5 .3L2 -5Z')
  f('#753549', 'M2 -12L9.9 -10L8 -7L3 -7Z')
  f(ink, 'M1 -11L5 -12L10 -10L8 -9L5 -10Z')
  f(ivory, 'M4 -9L9 -9L8 -7.4L5.5 -7Z')
  f(iris, 'M6.5 -9L8.6 -9L8 -7.2L6.7 -7.3Z')
  l('#853f44', 'M7 -3L9.1 -3.3', 0.65)
  l(ivory, 'M5.5 .8L8 0L9 -1.6', 0.6)
}

function wrap({ fill: f, line: l }: Brush, base: string, fold: string, edge: string) {
  f(base, 'M-12 -5Q-1 -1 10 -2L11 2L6 8L-3 6L-11 3Z', ink)
  f(fold, 'M-12 -5Q-2 -1 10 -2L8 1L2 4L8 3L5 7L-7 2L0 2L-8 0Z')
  l(edge, 'M-11 -4Q-2 -.5 9 -1M0 3L8 1M-7 3L4 7', 0.82)
}

const assassin: Costume = {
  head(b) {
    const { fill: f, line: l } = b
    face(b, '#6912a5')
    f('#100e27', 'M-9 -16L3 -13L10 -11L6 -8L1 -6L11 -6L9 1L5 4L-8 2Z', ink)
    f('#563459', 'M1 -4L11 -6L9 -3L6 -.3Z')
    l('#ff79a5', 'M4 -4L10 -5L8 -1', 0.74)
    f('#49ffdc', 'M2 -10L10 -9L7 -7L4 -7.5Z')
    l('#fcffff', 'M5 -9L8 -8.6', 0.82)
    // Pointed hood with a folded lining, split temple and metal clasp.
    f(
      '#211832',
      'M-6 4L-18 3L-14 -4L-21 -5L-16 -13L-18 -22L-10 -20Q1 -29 11 -20L16 -12L9 -11L2 -13L1 -7Z',
      ink,
      1.18,
    )
    f('#453160', 'M-14 0L-11 -7L-17 -6L-13 -14L-16 -21L-8 -18Q4 -27 11 -18L14 -13L3 -15L-3 -6Z')
    f('#8250ab', 'M-16 -21L-9 -19Q5 -27 12 -17L14 -13L8 -17L4 -16L-3 -11L-1 -16L-10 -14Z')
    f('#ba84de', 'M-10 -19L-1 -23L8 -21L1 -20L-5 -17Z')
    f('#d33b89', 'M-9 -3L-1 -15L7 -18L15 -12L5 -14L0 -10Z')
    l('#ff99aa', 'M-9 -3L-1 -15L6 -17L14 -12', 0.82)
    f('#d9bbff', 'M-13 -15L-7 -13L-7 -8L-10 -6Z', ink, 0.6)
    f('#60ffda', 'M-11 -13L-8 -12L-9 -9Z')
  },
  mane({ fill: f, line: l }) {
    f('#241535', 'M3 -6L-10 -8L-28 4L-16 2L-29 15L-11 9L0 3Z', ink)
    f('#63316f', 'M2 -4L-10 -6L-26 3L-11 -1L-21 9L-5 2Z')
    l('#d74a99', 'M-8 -6L-25 2M-9 2L-24 12', 0.86)
  },
  collar(b) {
    wrap(b, '#621445', '#d93473', '#ff97a3')
  },
  shoulder({ fill: f, line: l }) {
    f('#261735', 'M-12 0L-5 -6L5 -5L9 2L1 11L-9 9L-12 6L-7 4Z', ink, 1.1)
    f('#7a6092', 'M-12 0L-5 -6L4 -5L8 2L-4 5L-1 1Z')
    f('#40244f', 'M-9 0L-3 -4L4 -3L6 1L-2 2Z')
    l('#d795de', 'M-12 0L-5 -6L4 -5L8 1M-10 6L-5 8L3 5', 1.04)
    f('#57ffda', 'M-5 1L0 -3L2 0L-1 2Z')
  },
  weapon({ fill: f, line: l }) {
    f('#3a2149', 'M-11 -2L7 -1.8L7 2L-9 2L-12 0Z', ink, 1)
    l('#ff738f', 'M-9 -1L-6 1M-7 -1L-4 1', 1.2)
    f('#217c96', 'M3 -3L16 -4L12 -1Q28 1 36 -9Q32 5 7 5L5 1Z', ink, 1.16)
    f('#d7fffc', 'M6 1Q28 3 36 -9Q31 4 6 4Z')
    f('#50eacf', 'M7 0L15 -3L11 -1Q26 1 34 -6L27 0L17 2Z')
    l(ivory, 'M8 4Q31 3 35 -7', 1.12)
    f('#ad5484', 'M3 -8L9 -4L7 0L10 8L4 5L2 0Z', ink, 0.8)
    f('#ffe6c4', 'M3 -8L8 -4L5 -1L6 4L9 7L5 5L4 0Z')
    f('#ff488c', 'M3 -1L6 -3L8 0L5 2Z')
  },
}

const archer: Costume = {
  head(b) {
    const { fill: f, line: l } = b
    face(b, '#116034')
    f(
      '#572435',
      'M-13 -3L-16 -12L-12 -20L-3 -23L5 -21L14 -14L9 -14L11 -11L6 -13L1 -7L-1 3L-5 0L-10 3Z',
      ink,
      1.06,
    )
    f('#ae4325', 'M-14 -10L-12 -19L-1 -22L4 -20L13 -15L6 -16L7 -13L1 -14L1 -9L-1 2L-6 -10L-11 0Z')
    f('#eb8132', 'M-14 -13L-10 -19L-2 -21L5 -19L11 -16L0 -17L4 -14L-5 -16L-8 -10L-8 -14Z')
    f('#ffdb71', 'M-12 -17L-5 -21L3 -20L6 -18L-3 -19L-8 -17Z')
    f('#155047', 'M-14 -14L1 -17L11 -14L7 -12L-12 -10Z', ink, 0.64)
    l('#8ef8c0', 'M-13 -14L0 -16L10 -14', 1)
    f(gold, 'M0 -14L4 -18L8 -14L4 -11Z', ink, 0.5)
    f('#1ac9a0', 'M2 -14L4 -16L6 -14L4 -12Z')
    f('#f4b478', 'M-2 -8L-12 -11L-6 -5L-2 -4Z', '#752736', 0.76)
    l('#ffdb7d', 'M-4 -5L-4 0', 1.06)
    f('#61b889', 'M-9 -14L-16 -17L-23 -26L-13 -23L-8 -18Z', ink, 0.9)
    f('#cbff9b', 'M-9 -15L-18 -20L-22 -25L-13 -22L-15 -21L-11 -21Z')
  },
  mane({ fill: f, line: l }) {
    f(
      '#742239',
      'M2 -5Q-10 -19 -23 -12L-19 -10Q-30 -10 -37 6L-27 0L-35 15L-26 12L-29 22L-14 9L-13 16L-5 4Z',
      ink,
      1.16,
    )
    f('#c35324', 'M1 -3Q-9 -16 -22 -12L-17 -8L-25 -9L-34 3L-24 -3L-33 12L-21 8L-27 18L-11 3L-12 10Z')
    f('#ff9b36', 'M-3 -5L-11 -11L-21 -11L-16 -8L-23 -7L-32 0L-20 -5L-30 9L-19 4L-11 -7Z')
    l('#ffe48a', 'M-4 -6Q-13 -14 -21 -11M-16 -7Q-24 -9 -32 0', 1.2)
    f('#147562', 'M-9 -9L-3 -12L4 -4L-3 1Z', ink, 0.86)
    l(gold, 'M-7 -9L-1 -1', 1.4)
  },
  collar(b) {
    wrap(b, '#134239', '#288666', '#bdfa82')
  },
  coat({ fill: f, line: l }) {
    // Three arrows, leather quiver, and a short split riding cape.
    for (let i = 0; i < 3; i++) {
      const x = -34 + i * 5,
        y = -42 - i * 3
      l('#542934', 'M' + x + ' ' + y + 'l15 24', 2.4)
      l('#ffe0ad', 'M' + x + ' ' + y + 'l15 24', 1.1)
      f('#faf6b1', 'M' + x + ' ' + y + 'l5 2 2 8 -6 -4Z', ink, 0.7)
      l('#51cc9f', 'M' + x + ' ' + y + 'l7 10', 1)
    }
    f('#6c3331', 'M-27 -28L-13 -36L3 -8L-10 -3Z', ink, 1.25)
    f('#bc7131', 'M-26 -28L-22 -30L-6 -9L-11 -6Z')
    l(gold, 'M-26 -27L-13 -35M-24 -23L-11 -31', 1.5)
    f('#104938', 'M-8 -3L4 4L-5 19L-9 13L-26 24L-22 16L-32 16Z', ink, 1)
    f('#2b926d', 'M-10 -2L-30 15L-17 12L-24 21L-6 6Z')
    l('#adfb9a', 'M-10 -2L-30 15L-19 12M-23 21L-9 11', 1.1)
  },
  weapon({ fill: f, line: l }) {
    // Bow limbs are rigid. The string and nocked arrow are fitted to both hands at draw time.
    for (const d of [-1, 1]) {
      const path = (points: number[][]) =>
        points.map(([x, y], i) => (i ? 'L' : 'M') + x + ' ' + d * y).join('')
      f(
        '#753831',
        path([
          [-2, 1],
          [-3, 9],
          [0, 19],
          [-11, 34],
          [-21, 39],
          [-19, 46],
          [-16, 39],
          [-6, 35],
          [5, 24],
          [9, 13],
          [5, 6],
          [2, 1],
        ]) + 'Z',
        ink,
        1.3,
      )
      f(
        '#e99842',
        path([
          [2, 3],
          [8, 13],
          [4, 24],
          [-7, 34],
          [-16, 38],
          [-5, 30],
          [3, 19],
        ]) + 'Z',
      )
      l(
        gold,
        path([
          [2, 3],
          [8, 13],
          [4, 23],
          [-8, 35],
          [-19, 40],
          [-19, 45],
        ]),
        1.25,
      )
      f(
        '#20685e',
        path([
          [-3, 5],
          [5, 9],
          [10, 20],
          [4, 17],
          [-2, 26],
          [0, 15],
        ]) + 'Z',
        ink,
        0.85,
      )
      f(
        '#57eaad',
        path([
          [0, 9],
          [5, 12],
          [7, 17],
          [3, 15],
          [1, 20],
        ]) + 'Z',
      )
      l(
        '#e7ffbc',
        path([
          [-1, 8],
          [4, 12],
          [7, 17],
        ]),
        1,
      )
    }
    f('#48202a', 'M-2 -8L2 -8L2 8L-2 8Z', ink, 0.8)
    l(gold, 'M-2 -7L2 -7M-2 7L2 7', 1.9)
  },
}

const mage: Costume = {
  head(b) {
    const { fill: f, line: l } = b
    face(b, '#4247c7')
    f('#6654a8', 'M-14 3L-17 -13L-10 -21L6 -20L11 -12L6 -14L2 -9L1 4L-4 2L-3 8L-9 -3L-10 2Z', ink)
    f('#bab9ff', 'M-13 -4L-14 -16L-4 -18L9 -15L4 -14L1 -9L-1 1L-4 -8L-5 2L-10 -9Z')
    f('#e9f4ff', 'M-11 -15L6 -16L1 -13L-2 -6L-2 -12L-5 -7L-9 -12Z')
    // The brim and dangling star read separately against the hair and the sky.
    f(
      '#221d48',
      'M-32 -15L-26 -14L-12 -21L-7 -31L-15 -34L-24 -30L-17 -41L-5 -46L6 -34L13 -19L25 -15L19 -11L4 -13L-11 -9L-24 -10Z',
      ink,
      1.25,
    )
    f('#4342a2', 'M-26 -14L-10 -22L-6 -31L-14 -35L-22 -32L-16 -40L-5 -45L5 -33L11 -18L3 -22L-14 -15Z')
    f('#8479db', 'M-22 -33L-17 -40L-5 -45L-2 -40L-8 -42L-13 -38L-6 -34L-12 -36Z')
    f('#2f2866', 'M-6 -41L5 -34L9 -22L-4 -25L0 -29Z')
    f('#2779ae', 'M-12 -24L-1 -27L9 -23L12 -18L0 -21L-14 -17Z', ink, 0.77)
    l(gold, 'M-12 -24L-1 -27L9 -23M-24 -31L-17 -41L-4 -46L0 -41', 1)
    f('#d99135', 'M-1 -24L4 -30L10 -22L5 -17Z', ink, 0.86)
    f('#51ecff', 'M1 -24L4 -28L8 -22L5 -19Z')
    f('#fffdda', 'M1 -24L4 -28L4 -22Z')
    f('#6e65c9', 'M-31 -15L-25 -14L-10 -19L5 -20L24 -15L13 -15L-6 -15L-21 -12Z')
    l('#ffe9ad', 'M-31 -15L-23 -12L-5 -17L11 -17L24 -15', 1.18)
    f('#ffd882', 'M-20 -6L-18 -3L-15 -2L-18 0L-20 4L-21 0L-24 -2L-21 -3Z', ink, 0.66)
    l('#f3d88b', 'M-20 -10L-20 -4', 0.77)
    l('#69ebfa', 'M-24 -11L-14 -13L-7 -15', 0.95)
  },
  mane({ fill: f, line: l }) {
    f('#42337e', 'M-1 -4Q-15 -6 -16 6L-28 20L-21 17L-34 33L-24 31L-26 39L-10 29L-3 37L-1 17L7 21L3 2Z', ink)
    f('#7d74c6', 'M0 -3Q-16 -7 -14 8L-25 18L-16 13L-31 31L-17 25L-24 36L-8 23L-6 29L-2 15L5 17L2 3Z')
    f('#cbc4ff', 'M-3 -2Q-12 -5 -13 8L-22 15L-14 10L-25 25L-14 19L-18 28L-7 16Z')
    l('#eefbff', 'M-5 -1Q-12 -1 -12 7L-19 14M-14 14L-25 26', 1.07)
  },
  collar(b) {
    wrap(b, '#2e2b64', '#6f6acc', '#ffdc80')
  },
  coat({ fill: f, line: l }) {
    f('#242050', 'M-9 -6Q-16 14 -40 30L-29 29L-34 36L-12 34L0 41L10 34L20 35L7 -2Z', ink, 1.14)
    f('#383692', 'M-7 -3L-13 18L-35 31L-23 28L-30 35L-10 30L0 38L10 32L17 34L7 0Z')
    f('#497ac3', 'M-7 1Q-12 17 -37 29L-21 26L-26 32L-8 20L-11 29L-6 30L-1 2Z')
    f('#78bffb', 'M-9 6L-12 18L-31 27L-14 15Z')
    l(gold, 'M-39 30L-26 28L-31 35L-11 32L0 40L11 33L17 34', 1.25)
    l('#8cdbff', 'M-28 30L-11 27L0 34L8 28', 0.85)
    f('#5bf6ff', 'M-19 22L-16 25L-13 24L-16 27L-17 31L-19 27L-22 27Z')
  },
  belt({ fill: f, line: l }) {
    f('#282149', 'M-10 -4L9 -4L17 25L8 37L-1 28L-12 34L-5 3Z', ink)
    f('#bebcee', 'M-3 0L8 0L15 24L9 34L1 26L-10 32Z')
    f('#fff6d8', 'M2 1L8 0L13 25L8 31L4 22L-4 26Z')
    f('#4c47a8', 'M-6 -2L4 -1L7 17L1 25L-9 28Z', ink, 0.64)
    l(gold, 'M-6 0L-9 28L1 25L7 17L4 1', 1.12)
    f('#80e3ff', 'M-1 7L1 13L5 14L1 16L-1 21L-3 16L-6 15L-3 13Z')
    f('#c88032', 'M-10 -6L9 -5L10 0L-8 2Z', ink, 0.94)
    l(ivory, 'M-9 -5L8 -4', 1.2)
    f('#4df3fc', 'M0 -2L4 -5L8 -2L5 3Z', ink, 0.9)
  },
  shoulder({ fill: f, line: l }) {
    f('#3e3979', 'M-11 0L-6 -7L6 -4L9 4L2 10L-9 12L-5 8L-13 9Z', ink, 1.05)
    f('#918bdb', 'M-11 0L-5 -6L6 -4L9 3L1 2L-12 8Z')
    f('#eedcf6', 'M-10 0L-5 -6L4 -4L-4 -3L-8 3Z')
    l('#ffdb83', 'M-12 7L0 0L8 3M-8 11L4 7', 1.18)
    f('#64f9ff', 'M-2 1L1 -3L5 1L2 6Z', ink, 0.65)
  },
  weapon({ fill: f, line: l }) {
    f('#30256c', 'M-44 0L-37 -2L25 -1.7L37 -4L38 4L-37 2Z', ink, 1.16)
    l('#eac478', 'M-39 -1L24 -1L34 -3M-36 1L-33 1', 0.9)
    l('#699dff', 'M-32 .5L-5 .5M4 .5L24 .5', 0.65)
    f(gold, 'M-44 0L-37 -3L-33 0L-37 3Z', ink, 0.87)
    f('#64f7ff', 'M-42 0L-38 -1L-36 0L-38 1Z')
    for (const d of [-1, 1]) {
      f(
        '#bd6a31',
        'M21 0L31 ' +
          d * 6 +
          'L28 ' +
          d * 10 +
          'L44 ' +
          d * 14 +
          'L51 ' +
          d * 10 +
          'L40 ' +
          d * 10 +
          'L36 ' +
          d * 6 +
          'L44 0Z',
        ink,
        0.86,
      )
      f(
        gold,
        'M24 0L35 ' +
          d * 5 +
          'L34 ' +
          d * 9 +
          'L47 ' +
          d * 12 +
          'L34 ' +
          d * 11 +
          'L30 ' +
          d * 7 +
          'L33 ' +
          d * 6 +
          'Z',
      )
      l(ivory, 'M31 ' + d * 7 + 'L34 ' + d * 11 + 'L45 ' + d * 13, 0.95)
    }
    f('#3148be', 'M33 0L43 -8L57 0L43 8Z', ink, 1.05)
    f('#198ced', 'M35 0L43 -7L56 0L43 7Z')
    f('#91ffff', 'M35 0L43 -7L56 0L43 2Z')
    f('#eefffd', 'M40 0L44 -5L50 0L43 4Z')
    l('#76ffff', 'M35 0L43 7L56 0', 1.28)
  },
}
export function costume(job: Job): Costume {
  return job === 'assassin' ? assassin : job === 'archer' ? archer : job === 'mage' ? mage : {}
}
