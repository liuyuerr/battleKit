// Mono clips are synthesized once, on demand. No samples or audio context at startup.
type Layer = [
  kind: 'tone' | 'air',
  startMs: number,
  lengthMs: number,
  fromHz: number,
  toHz: number,
  level: number,
  attackMs?: number,
]

const sounds = new Map<string, Layer[]>([
  [
    'hit',
    [
      ['air', 0, 46, 3200, 520, 1.5],
      ['tone', 1, 104, 222, 49, 1],
      ['air', 8, 98, 620, 130, 0.7],
    ],
  ],
  [
    'slash',
    [
      ['air', 0, 182, 770, 3490, 1.5, 42],
      ['air', 40, 126, 2100, 260, 1.9, 6],
      ['tone', 44, 126, 1830, 1310, 0.34],
      ['tone', 49, 202, 3470, 3320, 0.14],
    ],
  ],
  [
    'dash',
    [
      ['air', 0, 168, 250, 1700, 2, 28],
      ['air', 29, 210, 990, 120, 1.6, 31],
      ['tone', 43, 152, 185, 42, 0.94, 7],
    ],
  ],
  [
    'cast',
    [
      ['air', 0, 225, 220, 2240, 1, 64],
      ['tone', 0, 184, 220, 880, 0.48, 48],
      ['tone', 63, 210, 880, 880, 0.58, 6],
      ['tone', 73, 265, 1320, 1320, 0.41, 6],
    ],
  ],
  [
    'flame',
    [
      ['air', 0, 355, 1470, 148, 2.2, 22],
      ['tone', 20, 267, 133, 42, 0.72, 5],
      ['air', 69, 77, 2300, 420, 1],
      ['air', 142, 65, 2900, 390, 0.81],
      ['air', 198, 53, 3200, 850, 0.54],
    ],
  ],
  [
    'thunder',
    [
      ['air', 0, 87, 3400, 135, 2.3],
      ['air', 28, 66, 3100, 540, 1.6],
      ['air', 46, 357, 390, 61, 1.8, 8],
      ['tone', 52, 274, 107, 35, 0.68, 6],
      ['air', 95, 156, 3280, 122, 1.43],
    ],
  ],
  [
    'ice',
    [
      ['air', 0, 182, 3400, 1490, 1],
      ['tone', 5, 324, 1864, 1848, 0.55],
      ['tone', 27, 262, 3220, 3219, 0.31],
      ['tone', 58, 200, 2440, 2380, 0.37],
      ['air', 85, 105, 3110, 400, 0.76],
    ],
  ],
  [
    'impact',
    [
      ['air', 0, 128, 2410, 340, 1.6],
      ['tone', 2, 262, 181, 39, 1.2],
      ['air', 12, 327, 320, 75, 1.6, 7],
      ['tone', 32, 253, 513, 432, 0.19],
    ],
  ],
  [
    'guard',
    [
      ['air', 0, 92, 2630, 780, 1.35],
      ['tone', 0, 282, 1300, 1290, 0.65],
      ['tone', 1, 219, 2130, 2119, 0.38],
      ['tone', 8, 153, 318, 244, 0.61],
    ],
  ],
  [
    'charge',
    [
      ['air', 0, 452, 120, 2800, 0.93, 320],
      ['tone', 0, 437, 98, 392, 0.48, 295],
      ['tone', 0, 431, 148, 588, 0.32, 310],
      ['tone', 305, 167, 1176, 1176, 0.22, 5],
    ],
  ],
  [
    'heal',
    [
      ['tone', 0, 295, 587, 587, 0.69, 12],
      ['tone', 57, 280, 740, 740, 0.65, 12],
      ['tone', 114, 285, 880, 880, 0.53, 12],
      ['tone', 171, 322, 1175, 1175, 0.43, 12],
    ],
  ],
  [
    'projectile',
    [
      ['air', 0, 204, 1750, 290, 1.7, 14],
      ['tone', 4, 148, 1140, 182, 0.48, 4],
      ['tone', 16, 105, 314, 66, 0.71],
    ],
  ],
  [
    'buff',
    [
      ['tone', 0, 178, 392, 392, 0.8, 6],
      ['air', 0, 169, 320, 1900, 0.87, 42],
      ['tone', 61, 219, 784, 784, 0.64, 4],
      ['tone', 65, 256, 1176, 1176, 0.44, 7],
    ],
  ],
])

// The web presenter can also forward visual cue names without changing the combat model.
const aliases = new Map([
  ['damage', 'hit'],
  ['spark', 'hit'],
  ['blocked', 'guard'],
  ['arc', 'thunder'],
  ['lightning', 'thunder'],
  ['burst', 'flame'],
  ['meteor', 'flame'],
  ['frost', 'ice'],
  ['shockwave', 'impact'],
  ['incoming', 'projectile'],
  ['vortex', 'dash'],
  ['pulse', 'cast'],
  ['sound', 'cast'],
  ['warning', 'cast'],
  ['focus', 'charge'],
  ['cleave', 'slash'],
  ['fracture', 'impact'],
  ['pierce', 'dash'],
  ['reticle', 'cast'],
  ['shatter', 'ice'],
  ['miasma', 'cast'],
  ['petals', 'heal'],
  ['sigil', 'flame'],
  ['afterimage', 'dash'],
  ['crescent', 'slash'],
  ['fan', 'projectile'],
])

const sampleRate = 24000
const framesPerMs = sampleRate / 1000

function synthesize(context: AudioContext, layers: Layer[]) {
  const duration = Math.max(...layers.map(([, start, length]) => start + length))
  const buffer = context.createBuffer(1, duration * framesPerMs, sampleRate)
  const data = buffer.getChannelData(0)
  let seed = 13037
  for (const [kind, start, length, from, to, level, attack = 1] of layers) {
    const offset = start * framesPerMs
    const count = length * framesPerMs
    const rise = attack * framesPerMs
    const bend = (to / from) ** (1 / count)
    let frequency = (2 * Math.PI * from) / sampleRate
    let phase = 0,
      low = 0,
      band = 0
    for (let i = 0; i < count; i++, frequency *= bend) {
      const envelope = i < rise ? i / rise : ((count - 1 - i) / (count - 1 - rise)) ** 2
      let value: number
      if (kind === 'tone') {
        phase += frequency
        value = Math.sin(phase)
      } else {
        // Swept band-pass noise. Keep the filter stable even for very bright attacks.
        seed = (Math.imul(seed, 1664525) + 1013904223) | 0
        const f = Math.min(frequency, 1)
        low += f * band
        band += f * (seed / 2147483648 - low - 0.95 * band)
        value = band / Math.sqrt(f)
      }
      data[offset + i] = data[offset + i]! + value * level * envelope
    }
  }
  let peak = 0
  for (const value of data) peak = Math.max(peak, Math.abs(value))
  const gain = 0.82 / Math.max(peak, 0.001)
  for (let i = 0; i < data.length; i++) data[i] = data[i]! * gain
  return buffer
}

function createGraph() {
  const Context =
    globalThis.AudioContext ?? (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Context) throw new Error('浏览器不支持 Web Audio')
  const context = new Context({ latencyHint: 'interactive' })
  const output = context.createWaveShaper()
  // Smoothly limit simultaneous transients while keeping quiet sounds audible.
  output.curve = Float32Array.from({ length: 257 }, (_, i) => 0.91 * Math.tanh(2.5 * (i / 128 - 1)))
  output.connect(context.destination)
  return { context, output }
}

export class CombatAudio {
  private graph?: ReturnType<typeof createGraph>
  private enabled = false
  private clips = new Map<string, AudioBuffer>()
  private lastStart = new Map<string, number>()
  private voices = new Set<AudioBufferSourceNode>()

  /** Call inside a click/tap handler. A late resume must never undo a mute. */
  async enable(): Promise<void> {
    const graph = (this.graph ??= createGraph())
    this.enabled = true
    try {
      await graph.context.resume()
    } catch (error) {
      if (this.graph === graph && this.enabled) throw error
    }
  }

  play(cue: string, strength = 1): void {
    this.playSound(aliases.get(cue) ?? cue, strength)
  }

  // Explicit project IDs never fall back to a similarly named visual cue.
  playSound(key: string, strength = 1): void {
    if (!this.enabled || !this.graph || !Number.isFinite(strength) || strength <= 0) return
    const { context, output } = this.graph
    if (context.state !== 'running' || this.voices.size >= 6) return
    const layers = sounds.get(key)
    if (!layers) return
    const now = context.currentTime
    if (now - (this.lastStart.get(key) ?? -1) < 0.045) return
    this.lastStart.set(key, now)
    let buffer = this.clips.get(key)
    if (!buffer) {
      buffer = synthesize(context, layers)
      this.clips.set(key, buffer)
    }
    const source = context.createBufferSource()
    source.buffer = buffer
    const gain = context.createGain()
    gain.gain.value = 0.19 * Math.min(1, strength)
    source.connect(gain).connect(output)
    this.voices.add(source)
    source.onended = () => {
      this.voices.delete(source)
      source.disconnect()
      gain.disconnect()
    }
    source.start()
  }

  private stopAll(): void {
    this.enabled = false
    for (const source of this.voices) {
      source.stop()
      source.disconnect()
    }
    this.voices.clear()
    this.lastStart.clear()
  }

  disable(): void {
    this.stopAll()
    void this.graph?.context.suspend().catch(() => {})
  }

  dispose(): void {
    this.stopAll()
    this.graph?.output.disconnect()
    void this.graph?.context.close().catch(() => {})
    this.graph = undefined
    this.clips.clear()
  }
}
