type Recording = 'slide' | 'draw' | 'fibers' | 'handling' | 'paper-desk' | 'box-drop' | 'box-tap'
type Pickup = 'box' | 'soft-pack' | 'paper' | 'loose-paper'
type Take = { offset: number; energy: number }
type Sample = { buffer: AudioBuffer; takes: Take[]; peak: number; last: Take | undefined }
type Motion = {
  x: number; z: number
  loose: number; onDesk: boolean
  boxSlide: number; boxX: number; boxZ: number
}

const primary: Recording[] = ['handling', 'slide', 'draw', 'fibers']
const secondary: Recording[] = ['paper-desk', 'box-drop', 'box-tap']
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))
const vary = (center: number, spread: number) => center + (Math.random() * 2 - 1) * spread

// Start times in the local CC0 recordings. Leave out the box knock at 5.5s
// in draw.mp3 and the microphone rumble around 1s in slide.mp3.
const starts: Record<Recording, number[]> = {
  slide: [6.20, 6.315, 6.55, 3.70, 9.575, 2.35, 2.53, 0.625, 6.97],
  draw: [0.337, 1.585, 3.135, 4.63, 5.068],
  fibers: [0.038, 0.13, 0.245, 0.33],
  handling: [0.146, 0.255, 0.365, 0.53, 0.63, 0.8],
  'paper-desk': [0.265, 0.37, 0.55, 1.38, 1.72, 1.84],
  'box-drop': [0.98, 3.54, 5.94, 8.39, 11.96],
  'box-tap': [0.88, 1.87, 2.17, 4.64],
}

function analyze(buffer: AudioBuffer, name: Recording): Sample {
  const audio = buffer.getChannelData(0)
  const width = Math.round(buffer.sampleRate * 0.105)
  let peak = 0
  const takes = starts[name].filter(offset => offset < buffer.duration).map(offset => {
    let sum = 0
    const start = Math.floor(offset * buffer.sampleRate)
    const end = Math.min(start + width, audio.length)
    for (let i = start; i < end; i += 2) sum += audio[i] * audio[i]
    const energy = Math.sqrt(2 * sum / (end - start))
    peak = Math.max(peak, energy)
    return { offset, energy }
  })
  if (!takes.length) takes.push({ offset: 0, energy: 0.1 })
  return { buffer, takes, peak, last: undefined }
}

export function createTissueAudio() {
  const samples = new Map<Recording, Sample>()
  const sources = new Set<AudioBufferSourceNode>()
  const requests = new Map<Recording, Promise<ArrayBuffer | null>>()
  const decoding = new Set<Recording>()
  const load = new AbortController()
  let context: AudioContext | undefined
  let master: GainNode | undefined
  let reflection: GainNode | undefined
  let enabled = false
  let paused = true
  let alive = true
  let unlocking = false
  let nextSlip = 0
  let nextFiber = 0
  let nextLoose = 0
  let nextBoxSlide = 0
  let nextBrush = 0
  let nextLand = 0
  let nextImpact = 0
  let pendingPickup: { kind: Pickup; x: number; z: number; expires: number } | undefined

  function request(name: Recording) {
    let pending = requests.get(name)
    if (!pending) {
      pending = fetch(`${import.meta.env.BASE_URL}tissue-roll/${name}.mp3`, { signal: load.signal })
        .then((response) => response.ok ? response.arrayBuffer() : null).catch(() => null)
      requests.set(name, pending)
    }
    return pending
  }

  function decode(name: Recording, audio: AudioContext) {
    if (decoding.has(name) || samples.has(name)) return
    decoding.add(name)
    void request(name).then(async (data) => {
      if (!data || !alive) return
      const buffer = await audio.decodeAudioData(data)
      if (alive) samples.set(name, analyze(buffer, name))
      flushPickup()
    }).catch(() => undefined).finally(() => {
      decoding.delete(name)
      requests.delete(name)
    })
  }

  function unlock() {
    if (!alive || !enabled || paused || unlocking || !('AudioContext' in window)) return
    if (!context) {
      let audio: AudioContext
      try {
        audio = new AudioContext({ latencyHint: 'interactive' })
      } catch {
        return
      }
      context = audio
      master = audio.createGain()
      master.gain.value = 0.9
      const limiter = audio.createDynamicsCompressor()
      limiter.threshold.value = -15
      limiter.knee.value = 10
      limiter.ratio.value = 6
      limiter.attack.value = 0.003
      limiter.release.value = 0.09
      master.connect(limiter).connect(audio.destination)

      reflection = audio.createGain()
      reflection.gain.value = 0.10
      const delay = audio.createDelay(0.08)
      delay.delayTime.value = 0.025
      const wall = audio.createBiquadFilter()
      wall.type = 'lowpass'
      wall.frequency.value = 2600
      reflection.connect(delay).connect(wall).connect(master)
    }
    for (const name of [...primary, ...secondary]) decode(name, context)
    if (context.state === 'running') return
    unlocking = true
    void context.resume().then(flushPickup).catch(() => undefined).finally(() => { unlocking = false })
  }

  function play(name: Recording, level: number, x: number, z: number, rate: number, seconds: number, cutoff: number, delay = 0, force = 0.5) {
    const audio = context
    const sample = samples.get(name)
    if (!alive || !enabled || paused || !audio || audio.state !== 'running' || !master || !sample || sources.size >= 12) return false
    const { buffer, takes, peak } = sample
    let take = takes[Math.floor(Math.random() * takes.length)]
    for (let tries = 0; tries < 3; tries++) {
      const candidate = takes[Math.floor(Math.random() * takes.length)]
      if (candidate !== sample.last && (take === sample.last || Math.abs(candidate.energy / Math.max(peak, 0.0001) - force)
        < Math.abs(take.energy / Math.max(peak, 0.0001) - force))) take = candidate
    }
    if (take === sample.last && takes.length > 1) take = takes[(takes.indexOf(take) + 1) % takes.length]
    sample.last = take
    const duration = Math.min(buffer.duration - take.offset, seconds)
    const source = audio.createBufferSource()
    const envelope = audio.createGain()
    const pan = audio.createStereoPanner()
    const tone = audio.createBiquadFilter()
    const now = audio.currentTime + delay
    const playTime = duration / rate
    const distance = clamp(0.88 + z * 0.16, 0.56, 1)
    // Match the short excerpt being played. The desk recording is much
    // quieter than the wrapper and the cardboard taps.
    const gain = level * distance * clamp(0.112 / Math.max(0.0015, take.energy * 0.72 + peak * 0.28), 0.09, 56)
    tone.type = 'lowpass'
    tone.frequency.value = cutoff * (0.76 + distance * 0.24)
    source.buffer = buffer
    source.playbackRate.value = rate
    pan.pan.value = Math.tanh(x * 0.72) * 0.63
    envelope.gain.setValueAtTime(0, now)
    envelope.gain.linearRampToValueAtTime(gain, now + Math.min(name === 'slide' ? 0.024 : 0.005, playTime * 0.18))
    envelope.gain.setValueAtTime(gain, now + playTime * 0.53)
    envelope.gain.linearRampToValueAtTime(0, now + playTime)
    source.connect(tone).connect(envelope).connect(pan).connect(master)
    if (reflection) pan.connect(reflection)
    sources.add(source)
    source.onended = () => {
      sources.delete(source)
      source.disconnect()
      tone.disconnect()
      envelope.disconnect()
      pan.disconnect()
    }
    source.start(now, take.offset, duration)
    return true
  }

  function pickUp(kind: Pickup, x: number, z: number) {
    if (kind === 'box') return play('box-tap', 0.15, x, z, vary(1.08, 0.08), 0.082, 4500, 0, 0.24)
    if (kind === 'soft-pack') return play('handling', 0.21, x, z, vary(1.13, 0.05), 0.108, 6600, 0, 0.38)
    return play('handling', kind === 'loose-paper' ? 0.15 : 0.10, x, z, vary(0.96, 0.10), 0.074, 5300, 0, 0.25)
  }

  function flushPickup() {
    const pickup = pendingPickup
    if (!pickup) return
    if (performance.now() > pickup.expires || pickUp(pickup.kind, pickup.x, pickup.z)) pendingPickup = undefined
  }

  return {
    unlock,
    configure(sound: boolean, stopped: boolean) {
      const changed = enabled !== sound || paused !== stopped
      enabled = sound
      paused = stopped
      if (!sound || stopped) pendingPickup = undefined
      if (!changed) return
      if (sound && !stopped && 'AudioContext' in window) {
        for (const name of primary) if (!samples.has(name)) void request(name)
      }
      if (context && master) master.gain.setTargetAtTime(sound && !stopped ? 0.9 : 0, context.currentTime, 0.014)
    },
    grab(kind: Pickup, x: number, z: number) {
      if (context && enabled && !paused && !pickUp(kind, x, z)) {
        pendingPickup = { kind, x, z, expires: performance.now() + 240 }
      }
    },
    release(x: number, z: number) {
      play('handling', 0.085, x, z, vary(0.86, 0.07), 0.067, 4300, 0, 0.2)
    },
    slide(speed: number, friction: number, x: number, z: number) {
      if (!enabled || paused || context?.state !== 'running') return
      const now = context.currentTime
      const pace = clamp(speed / 5, 0, 1)
      const strain = clamp(friction / 1.4, 0, 1)
      if (now >= nextSlip && play('slide', 0.165 + Math.sqrt(pace) * 0.23 + strain * 0.05, x, z,
        vary(0.8 + pace * 0.34, 0.035), 0.171 - pace * 0.044, 4200 + pace * 4400, 0, 0.16 + pace * 0.65)) {
        nextSlip = now + vary(0.116 - pace * 0.05, 0.009)
      }
      if (strain > 0.47 && now >= nextFiber && play('fibers', 0.038 + strain * 0.077, x, z,
        vary(0.83 + pace * 0.21, 0.04), 0.092, 3800 + pace * 3600, 0, strain)) nextFiber = now + 0.15
    },
    tick(motion: Motion) {
      if (!enabled || paused || context?.state !== 'running') return
      const { x, z, loose, onDesk, boxSlide, boxX, boxZ } = motion
      const now = context.currentTime
      if (loose > 0.32 && now >= nextLoose) {
        const speed = clamp(loose / 5, 0, 1)
        nextLoose = now + vary(0.19 - speed * 0.09, 0.016)
        play(onDesk ? 'paper-desk' : 'handling', 0.043 + speed * 0.12, x, z, vary(0.88 + speed * 0.23, 0.07),
          0.102, onDesk ? 4400 : 6100, 0, 0.25 + speed * 0.57)
      }
      if (boxSlide > 0.24 && now >= nextBoxSlide) {
        const speed = clamp(boxSlide / 3.5, 0, 1)
        nextBoxSlide = now + vary(0.19 - speed * 0.06, 0.013)
        play('paper-desk', 0.04 + speed * 0.08, boxX, boxZ, vary(0.56 + speed * 0.11, 0.04), 0.136, 2200)
      }
    },
    draw(strength: number, x: number, z: number, soft: boolean) {
      const force = clamp(strength / 6, 0, 1)
      play('draw', 0.32 + force * 0.46, x, z, vary(0.85 + force * 0.34, 0.035),
        0.205, (soft ? 4700 : 5500) + force * 4600, 0, 0.24 + force * 0.69)
      if (force > 0.65) play('fibers', force * 0.23, x, z, vary(1.17, 0.045), 0.103, 9200, 0.005, force)
      // The following fold rustles just after the leading sheet clears the lip.
      play('slide', 0.095 + force * 0.06, x, z, vary(0.91, 0.04), 0.13, 5300, 0.078, 0.23)
    },
    tear(x: number, z: number) {
      play('fibers', 0.57, x, z, vary(1.16, 0.045), 0.29, 10400, 0, 0.65)
      play('handling', 0.22, x, z, 1.08, 0.11, 8300, 0.07)
    },
    crumple(x: number, z: number) {
      play('handling', 0.4, x, z, vary(1.01, 0.06), 0.46, 8800, 0, 0.74)
      play('handling', 0.25, x, z, vary(0.88, 0.04), 0.24, 6200, 0.15, 0.36)
    },
    brush(strength: number, x: number, z: number) {
      if (!context || context.currentTime < nextBrush) return
      if (play('handling', 0.05 + strength * 0.095, x, z, vary(0.84, 0.09), 0.085, 5200, 0, 0.38)) {
        nextBrush = context.currentTime + 0.115
      }
    },
    land(strength: number, x: number, z: number) {
      if (!context || context.currentTime < nextLand) return
      const force = clamp(strength / 6, 0, 1)
      if (play('paper-desk', 0.06 + force * 0.092, x, z, vary(0.79 + force * 0.14, 0.07),
        0.17, 2950 + force * 1300, 0, 0.24 + force * 0.48)) nextLand = context.currentTime + 0.14
    },
    clear(count: number, x: number, z: number) {
      if (count <= 0) return
      const pile = Math.min(1, (count - 1) / 4)
      play('paper-desk', 0.15 + pile * 0.11, x, z, vary(0.92 - pile * 0.09, 0.06), 0.15, 4800, 0, 0.47)
      play('handling', 0.07 + pile * 0.11, x + 0.22, z, vary(1.04, 0.08), 0.11, 5900, 0.043, 0.44)
    },
    impact(strength: number, x: number, z: number, surface: 'table' | 'edge', soft = false) {
      if (!context || context.currentTime < nextImpact) return
      const force = clamp(strength / 7, 0, 1)
      if (soft) {
        const level = 0.09 + Math.sqrt(force) * 0.3
        const bump = play(surface === 'table' ? 'box-drop' : 'box-tap', level, x, z,
          vary(.73, .06), .15, surface === 'table' ? 1700 : 2450, 0, .37 + force * .42)
          || play('paper-desk', level, x, z, vary(.67, .05), .14, 2750, 0, .4 + force * .3)
        if (bump) {
          nextImpact = context.currentTime + .085
          play('handling', .09 + force * .11, x, z, vary(.92, .06), .09, 5300, .015, .39)
        }
        return
      }
      if (!play(surface === 'table' ? 'box-drop' : 'box-tap', 0.11 + force * 0.34, x, z,
        vary(1.03 - force * 0.12, 0.09), 0.17, surface === 'table' ? 4900 : 6100, 0, 0.23 + force * 0.72)) return
      nextImpact = context.currentTime + 0.086
      if (force > 0.40) play('box-tap', 0.045 + force * 0.075, x, z, vary(1.12, 0.10), 0.085, 5200, 0.019, 0.3)
    },
    dispose() {
      alive = false
      load.abort()
      for (const source of sources) source.stop()
      if (context) void context.close().catch(() => undefined)
    },
  }
}
