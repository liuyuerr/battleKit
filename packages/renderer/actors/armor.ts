import type { Brush, Kind } from './atlas'
import type { Job } from '../../schema/model'

const outline = '#0f0d22'
const ties = '#231428'
const hues = {
  hero: {
    cloth: '#183354',
    shadow: '#131d3c',
    lit: '#28547d',
    bright: '#6bcadb',
    metal: '#29516e',
    edge: '#77e5ee',
    ink: '#0c203b',
    lining: '#0c7b9b',
    brass: '#d78631',
    gold: '#ffdf87',
    sash: '#f66925',
    seam: '#66e2ef',
  },
  assassin: {
    cloth: '#34214d',
    shadow: '#14122e',
    lit: '#613681',
    bright: '#c593fd',
    metal: '#604773',
    edge: '#e5ccff',
    ink: '#271635',
    lining: '#b52f74',
    brass: '#aa6db3',
    gold: '#ffd7bf',
    sash: '#f34a91',
    seam: '#67ffe5',
  },
  archer: {
    cloth: '#194448',
    shadow: '#102532',
    lit: '#2e8170',
    bright: '#97faac',
    metal: '#884526',
    edge: '#ffe896',
    ink: '#432333',
    lining: '#4d9153',
    brass: '#bf7837',
    gold: '#ffe6a4',
    sash: '#e5bb5e',
    seam: '#83ffdc',
  },
  mage: {
    cloth: '#302660',
    shadow: '#141937',
    lit: '#514ca5',
    bright: '#a7baff',
    metal: '#acaee8',
    edge: '#fff5cd',
    ink: '#2b2254',
    lining: '#3760bd',
    brass: '#dc9045',
    gold: '#ffecac',
    sash: '#39dbe7',
    seam: '#73ffff',
  },
  enemy: {
    cloth: '#392942',
    shadow: '#1f182e',
    lit: '#594361',
    bright: '#a491b8',
    metal: '#655777',
    edge: '#b6aec4',
    ink: '#2b1e3c',
    lining: '#741d3c',
    brass: '#a06a53',
    gold: '#e9bc85',
    sash: '#d32941',
    seam: '#f15b5e',
  },
  elite: {
    cloth: '#46294d',
    shadow: '#281934',
    lit: '#674570',
    bright: '#df8d89',
    metal: '#775476',
    edge: '#f39772',
    ink: '#361b33',
    lining: '#85173b',
    brass: '#d07532',
    gold: '#ffdb7e',
    sash: '#f33d38',
    seam: '#ff6747',
  },
}

function palette(kind: Kind, job: Job) {
  return hues[kind === 'hero' && job !== 'swordsman' ? job : kind]
}

export function armor(kind: Kind, job: Job) {
  const c = palette(kind, job),
    hero = kind === 'hero',
    elite = kind === 'elite'
  return {
    coat({ fill: f, line: l }: Brush) {
      // Rear vent and loose outer panel. The gold piping is a separate lit fold.
      f(c.shadow, 'M-8 -4L6 -1L10 17L-2 14L-16 25L-22 19L-26 21L-23 15L-33 16L-16 5Z', outline, 1.1)
      f(c.lining, 'M-5 -1L-8 9L-3 13L-16 23L-17 17L-20 18L-15 10L-29 15Z')
      f(c.cloth, 'M-7 -3L-1 -1L-7 10L-17 13L-22 20L-22 15L-32 16L-18 5Z', outline, 0.8)
      f(c.lit, 'M-9 -2L-18 5L-30 14L-17 8L-9 5Z')
      f(c.bright, 'M-11 -2L-17 4L-29 13L-17 6Z')
      l(c.brass, 'M-30 15L-22 13L-19 12L-14 7', 0.95)
      l(c.gold, 'M-23 13L-18 11', 0.54)
    },
    trousers({ fill: f, line: l }: Brush) {
      f(c.shadow, 'M-6 -5L6 -5L10 7L8 11L10 14L6 20L6 24L3 26L-5 25L-6 22L-11 16L-9 13L-10 9Z', outline, 1.2)
      f(c.cloth, 'M-5 -4L3 -4L6 4L8 13L4 21L1 15L-5 12L-8 5Z')
      f(c.lit, 'M-8 0L-6 7L2 11L-3 5L4 7L-2 -3Z')
      f(c.lit, 'M-11 15L-6 13L-8 11L-3 14L4 19L-3 17L0 20L-7 17Z')
      l(c.bright, 'M-7 1L-8 6L-6 9M-10 15L-5 17', 0.66)
      f(c.ink, 'M-6 20L5 22L5 25L-4 23Z', outline, 0.5)
      l(c.brass, 'M-5 21L4.5 22.5', 0.8)
    },
    shin({ fill: f, line: l }: Brush) {
      f(c.ink, 'M-6 -1L-1 -4L6 -1L5 6L3 14L3 23L-4 23L-5 16L-7 8Z', outline, 1.1)
      f(c.metal, 'M-5 0L-1 -2L6 0L4 5L0 16L-3 9Z')
      f(c.lit, 'M-6 5L-2 8L1 17L-4 14Z')
      f(c.shadow, 'M0 3L6 -1L5 4L0 12Z')
      f(c.brass, 'M-6 -2L-2 -4L6 -2L6 0L1 4L-5 2Z', outline, 0.64)
      f(c.ink, 'M-4 -1L-2 -3L5 -1L1 2Z')
      l(c.gold, 'M-5 -2L-2 -4L5 -2', 0.63)
      l(c.edge, 'M-6 1L-5 7L-1 13L3 5M-4 17L2 18', 0.7)
      l(c.brass, 'M-4 14L2 15L3 14M-3 20L2 19', 1)
      l(c.lit, 'M-4 17L-2 15L1 20', 0.62)
    },
    boot({ fill: f, line: l }: Brush) {
      f('#17162c', 'M-5 -6L2 -5L4 -3L8 -1L13 0L14 2L12 4L3 4L1 3.4L-6 4L-5.5 -1Z', outline, 0.95)
      f(c.metal, 'M-4 -4L1 -4L5 -1L11 0L4 2L-1 1L-4 0Z')
      f(c.shadow, 'M1 -2L-2 0L3 1L6 0Z')
      l(c.gold, 'M-4 -5L1 -4L3 -3', 0.82)
      l(c.edge, 'M6 -1L10.7 -0.3L13 1M-5 1L-5 -2', 0.72)
      l('#9f7666', 'M-4 3L2 2.7L11 3', 0.46)
    },
    chest({ fill: f, line: l }: Brush) {
      f(
        c.shadow,
        'M-11 -25L-5 -31L5 -31L12 -27L14 -21L10 -13L7 -8L8 1L0 5L-9 0L-9 -13L-13 -19Z',
        outline,
        1.15,
      )
      f(c.cloth, 'M-8 -27L-2 -28L8 -28L11 -22L7 -14L6 -6L-5 -6L-9 -16Z')
      f(c.lit, 'M-8 -26L-6 -28L1 -27L7 -19L3 -17L-7 -20Z')
      f(c.ink, 'M5 -29L10 -25L4 -13L-6 -24L-3 -27L4 -20Z', outline, 0.55)
      f(c.lining, 'M-6 -26L-2 -26L4 -20L8 -27L10 -25L5 -16L1 -18Z')
      l(c.seam, 'M-3 -26L4 -18L8 -25', 0.96)
      l('#d0e4da', 'M3 -19L5 -20', 0.64)
      // Three overlapping lacquered plates.
      for (let i = 0; i < 3; i++) {
        const y = -14 + i * 4
        f(c.metal, 'M-8 ' + (y - 5) + 'l11 2 9 -1 -2 5 -6 2 -11 -3Z', outline, 0.69)
        f(c.ink, 'M-7 ' + (y - 4) + 'l10 2 7 -1 -2 3 -5 1 -9 -2Z')
        l(c.edge, 'M-7 ' + (y - 5) + 'l9 2 8 -1', 0.46)
        l(c.brass, 'M-5 ' + (y - 3) + 'l1 0.25M5 ' + y + 'l1 -0.3', 0.72)
      }
      f(c.brass, 'M-5 -25L-2 -27L7 -7L4 -6Z', ties, 0.62)
      f(ties, 'M-4 -25L-2 -26L6 -7L5 -7Z')
      f(c.gold, 'M-2 -16L1 -19L5 -16L1 -12Z', ties, 0.67)
      f(c.lining, 'M-0.5 -16L1 -17.7L3.1 -16L1 -13.5Z')
      l(c.edge, 'M-10 -24L-10 -18L-8 -14M12 -19L10 -15', 0.76)
    },
    belt({ fill: f, line: l }: Brush) {
      f(c.shadow, 'M-8 -4L6 -3L13 4L7 15L1 11L-3 16L-12 12L-10 0Z', outline, 1)
      f(c.metal, 'M-7 0L0 2L-3 13L-11 10Z', outline, 0.61)
      f(c.ink, 'M-7 1L-1 2L-4 11L-10 9Z')
      l(c.bright, 'M-7 3L-2 4M-9 7L-4 9', 0.63)
      l(c.brass, 'M-10 10L-3 13L0 3', 0.83)
      f(c.lining, 'M0 1L8 0L11 5L7 13L2 10Z')
      f(c.cloth, 'M1 3L7 1L9 8L7 10L3 8Z')
      f(c.sash, 'M-10 -5L-3 -4L8 -5L10 -1L5 2L-9 0Z', outline, 0.71)
      l(c.gold, 'M-9 -5L-3 -4L7 -5', 0.75)
      f(c.ink, 'M-9 -3L8 -4L9 -1L2 0L-9 -1Z')
      f(c.brass, 'M0 -2L4 -6L9 -2L4 3Z', outline, 0.5)
      f(c.gold, 'M0 -2L4 -6L8 -2L4 -3Z')
      f(c.ink, 'M2 -2L4 -4L7 -2L4 1Z')
      f(c.seam, 'M3 -2L4 -3.4L5.5 -2L4 0Z')
      l(c.brass, 'M4 1L6 10L4 13', 0.72)
      f(c.sash, 'M5 9L8 16L5 14L3 17L4 11Z', ties, 0.53)
    },
    sleeve({ fill: f, line: l }: Brush) {
      f(c.cloth, 'M-5 -3L3 -4L6 0L6 8L8 13L4 17L-4 19L-8 10Z', outline, 1.02)
      f(c.shadow, 'M-7 8L3 13L4 3L7 9L6 14L0 16L-5 16Z')
      f(c.lit, 'M-4 2L0 5L2 11L-4 9L-1 13L-7 10Z')
      l(c.bright, 'M-6 7L-7 10L-4 14', 0.8)
      l(c.brass, 'M-5 14L-2 16L5 13', 1)
    },
    gauntlet({ fill: f, line: l }: Brush) {
      f(c.shadow, 'M-4 -2L1 -3L6 0L4 8L4 17L-4 16L-6 6Z', outline, 1.12)
      f(c.metal, 'M-6 1L1 -1L4 3L2 12L-2 14L-4 8Z')
      f(c.ink, 'M0 3L5 2L2 12L-1 12L-3 6Z')
      l(c.edge, 'M-5 0L-4 6L-2 10L2 7M-3 5L2 2', 0.84)
      l(c.brass, 'M-5 1L2 -1L5 0M-3 13L3 12L4 13', 1.36)
      l(c.gold, 'M-4 0L-1 -1M-2 13L1 12.4', 0.72)
      f(c.brass, 'M-3 4L-1 2L1 4L-1 8Z', outline, 0.5)
      f(c.seam, 'M-2 4L-1 3L0 4L-1 6Z')
    },
    shoulder({ fill: f, line: l }: Brush) {
      f(c.ink, 'M-8 -2L0 -6L7 -2L8 5L5 10L-5 13L-12 8L-10 4L-12 2Z', outline, 1.1)
      f(c.metal, 'M-10 3L4 0L8 5L5 9L-5 12L-11 8L-8 6Z')
      f(c.ink, 'M-9 5L4 1L8 4L-4 10L-10 8ZM-7 10L6 6L6 8L-5 12Z')
      l(c.brass, 'M-11 8L-4 10L6 6M-8 10L-5 12L4 9', 0.8)
      f(c.brass, 'M-12 3L-5 -5L2 -7L8 -3L8 3L-2 7Z', outline, 0.81)
      f(c.metal, 'M-10 3L-4 -4L2 -5L6 -2L6 2L-2 5Z')
      f(c.ink, 'M-9 3L0 -2L6 0L-2 5Z')
      f(c.gold, 'M-10 2L-5 -5L2 -7L9 -3L1 -4L-4 -2Z')
      f(c.edge, 'M-8 2L-3 -2L2 -3L5 -1L0 -1L-2 1Z')
      l(c.bright, 'M-11 3L-8 5L-10 8', 0.72)
      f(c.gold, 'M-4 2L-1 -1L2 1.5L-1 5Z', outline, 0.5)
      f(c.seam, 'M-2.6 2L-1 -0.3L0.6 2L-1 3.6Z')
      if (!hero) {
        f(c.metal, 'M-12 -6L-4 -3L-9 2Z', outline, 0.73)
        f(c.gold, 'M-12 -6L-4 -3L-8 -2Z')
      }
      if (elite) {
        f(c.brass, 'M-11 8L-14 -2L-6 4Z', outline, 0.69)
        f(c.gold, 'M-14 -2L-6 4L-10 4Z')
        l('#ff5248', 'M0 6L6 4', 1.34)
      }
    },
  }
}

export function weapons(kind: Kind, job: Job) {
  const c = palette(kind, job),
    hero = kind === 'hero',
    elite = kind === 'elite'
  return {
    weapon({ fill: f, line: l }: Brush) {
      f('#27203a', 'M-15 -1.8L7 -1.5L8 1.5L-15 1.9Z', outline, 0.95)
      for (let i = -12; i < 5; i += 3) l('#cba17b', 'M' + i + ' -1.3l1.5 2.6', 0.8)
      f(c.brass, 'M-16 -2.6L-13 -2L-13 2L-16 2.6L-18 0Z', outline, 0.74)
      l(c.gold, 'M-17.6 -0.5L-16 -2L-13 -1.7', 0.86)
      if (hero) {
        // Curved edge. The far point rises several units above the guard.
        f('#9acbf3', 'M5 -2Q34 -1 66 -7Q62 -2 56 -1Q30 3.5 5 2Z', outline, 0.86)
        f('#376c99', 'M6 -1.8Q35 -1 64 -6.5L54 -2.8Q30 0.8 6 -0.1Z')
        f('#90ffff', 'M6 -1Q38 -1 65 -6.6L55 -2.1Q31 1.5 6 1Z')
        f('#e9ffff', 'M8 1Q33 1 54 -2.4L64 -5.7L59 -2.4Q33 3.2 8 1.8Z')
        l('#ffffff', 'M9 1.6Q36 2.4 56 -1.2L60 -2.8L65 -6.5', 1.12)
        l('#72edff', 'M13 -1.8Q41 -1 63 -6.4', 0.81)
        l('#447aa0', 'M14 -0.5L18 -0.25M19 -0.45L30 -0.6', 0.48)
        f('#ffffff', 'M49 -6.6L49.6 -3.5L53 -3L50 -2L49.3 1.4L48.6 -2L45 -2.6L48.5 -3.4Z')
        f('#a05b30', 'M3 -8L6 -6L9 -2L9 2L6 6L4 8L4 3L2 2L3 -3Z', outline, 0.75)
        f('#ffcb60', 'M3 -8L7 -5L11 -2L8 1L5 6L5 2L7 0L4 -3Z')
        l('#fff8b9', 'M3 -7.8L7 -4L8 -2L6 0M4.7 7L7 4', 1.1)
        f('#684134', 'M9 -2L15 -1.6L12 0L15 2L9 2Z')
        f('#ffdf74', 'M8 -2L13 -1.6L10 0L13 2L8 2Z')
      } else {
        f(
          '#39253d',
          'M3 -5L11 -6L14 -3L24 -5L31 -4L43 -9L51 -6L48 -2L54 -3L46 4L31 6L14 4L6 5Z',
          outline,
          1.16,
        )
        f('#725979', 'M9 -3L14 -2L37 -5L43 -8L49 -6L44 -1L27 3L16 2Z')
        f('#221b36', 'M13 -1L33 -3L40 -5L37 -1L21 1Z')
        l(c.seam, 'M15 0L29 -1L34 -3L36 -2L42 -5', 0.85)
        f('#c591a0', 'M10 2L21 3L36 2L52 -3L46 4L30 5L11 4Z')
        f('#f0cada', 'M17 3L31 4L46 2L52 -2L45 4L31 5Z')
        l('#f26364', 'M14 4L31 5L46 4L53 -2', 0.83)
        l('#ea8680', 'M16 -3L24 -4.5L29 -3L43 -8L46 -7', 0.6)
        f(c.brass, 'M1 -8L6 -6L12 -2L10 4L3 8L4 4L0 2L2 -1Z', outline, 0.74)
        f(c.gold, 'M1 -8L6 -6L10 -3L4 -4ZM3 8L5 4L10 2L9 4Z')
        f(c.ink, 'M2 -3L8 -3L12 0L7 3L1 1Z')
        f('#f8374c', 'M2 -1L6 -2L9 0L6 1Z')
        if (elite) {
          f(c.brass, 'M9 -4L13 -9L21 -4L14 2L17 5L8 5L11 0Z', outline, 0.64)
          f(c.gold, 'M11 -4L13 -8L20 -4L14 -5Z')
          f(c.ink, 'M11 -2L15 -4L16 -2L13 1Z')
        }
      }
    },
    grip({ fill: f, line: l }: Brush) {
      f(c.ink, 'M-5 -3L-1 -4L2 -3L4 -2L4 1L2 4L-3 3L-5 1Z', outline, 0.92)
      f(c.metal, 'M-5 -2L-1 -3L2 -2L4 -1L2 1L-2 2Z')
      l(c.edge, 'M-4 -2L-2 -3L2 -2', 0.78)
      l(c.brass, 'M-2 0L-1 2M0 0L1 2M2 -1L3 1', 0.69)
    },
    hand({ fill: f, line: l }: Brush) {
      f(c.ink, 'M-3 -3L1 -3L6 -1L8 1L7 4L4 5L-1 3L-3 1Z', outline, 0.85)
      f(c.metal, 'M-3 -2L1 -3L6 -1L5 1L1 2Z')
      l(c.edge, 'M-2 -3L1 -3L5 -2', 0.7)
      l(c.brass, 'M1 1L4 2L6 1M0 2L3 4', 0.64)
    },
  }
}
