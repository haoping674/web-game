import { clamp, type StrokeSound } from './windowPhysics'

const MASTER_LEVEL = 1.65

export function strokeMix({ speed, wetness, friction, water }: StrokeSound) {
  const movement = clamp(speed / 540, 0, 1)
  const drive = movement ** 0.56
  const drag = friction * (1 - wetness * 0.72)
  return {
    movement,
    swish: drive * (wetness * 0.16 + water * 0.1),
    bubbles: drive * water * 0.45,
    grip: drive * drag * 0.39,
    resonance: drive * drag * (1 - movement * 0.38) * 0.93,
  }
}

// Overlap many tiny, damped resonances instead of playing an identical
// water sample on each input event. A shorter cluster lands on the sill.
function bubbles(context: AudioContext, impact = false): AudioBuffer {
  // The highest resonance is below 4 kHz. Generate short grains at 22 kHz
  // and let Web Audio resample, independent of the output device rate.
  const rate = 22050
  const duration = impact ? 0.21 : 1.8
  const buffer = context.createBuffer(1, Math.floor(rate * duration), rate)
  const values = buffer.getChannelData(0)
  for (let i = 0; i < (impact ? 15 : 410); i++) {
    const start = impact ? Math.random() ** 2 * 0.095 : Math.random() * duration
    const frequency = (impact ? 360 : 470) + Math.random() ** 2 * 3500
    const amplitude = (impact ? 0.21 : 0.097) * (0.4 + Math.random() * 0.6)
    const decay = 115 + frequency * 0.073
    let index = Math.floor(start * rate)
    const damping = Math.exp(-decay / rate)
    const coefficient = 2 * Math.cos(2 * Math.PI * frequency / rate)
    let previous = 0
    let wave = Math.sin(2 * Math.PI * frequency / rate)
    let envelope = amplitude
    for (let j = 0; j < rate * 4.5 / decay; j++) {
      const next = coefficient * wave - previous
      previous = wave
      wave = next
      values[index++] += envelope * Math.min(1, j / 8) * (wave + Math.random() - 0.5)
      if (index === values.length) index = 0
      envelope *= damping
    }
  }
  return buffer
}

function noiseBuffer(context: AudioContext, duration: number, smooth: number): AudioBuffer {
  const buffer = context.createBuffer(1, Math.round(context.sampleRate * duration), context.sampleRate)
  const values = buffer.getChannelData(0)
  let low = 0
  for (let i = 0; i < values.length; i++) {
    const white = Math.random() * 2 - 1
    low += (white - low) * smooth
    values[i] = low * 0.85 + white * 0.15
  }
  return buffer
}

export function createWindowAudio() {
  let context: AudioContext | undefined
  let graph: ReturnType<typeof buildGraph> | undefined
  let effects = true
  let suspendTimer = 0
  let lastSlip = -Infinity
  let nextDrop = 0
  let lastBreeze = -Infinity
  let asleep = false

  function suspendAfter(delay: number): void {
    window.clearTimeout(suspendTimer)
    suspendTimer = window.setTimeout(() => {
      if (context?.state === 'running') {
        asleep = true
        void context.suspend().catch(() => undefined)
      }
    }, delay)
  }

  function prepare(): void {
    if (!effects || context || typeof AudioContext === 'undefined') return
    try {
      // Initialise the output device off the input path. Never start sources
      // until a gesture; browsers requiring activation can retry in unlock.
      context = new AudioContext({ latencyHint: 'interactive' })
      asleep = true
      void context.suspend().catch(() => undefined)
    } catch {
      // Some devices require a gesture even to create the context.
    }
  }

  const warmup = typeof window.requestIdleCallback === 'function'
    ? window.requestIdleCallback(prepare)
    : window.setTimeout(prepare, 160)

  function unlock(): void {
    if (!effects || typeof AudioContext === 'undefined') return
    try {
      context ??= new AudioContext({ latencyHint: 'interactive' })
      graph ??= buildGraph(context)
      if (asleep || context.state === 'suspended') void context.resume().catch(() => undefined)
      asleep = false
      suspendAfter(5800)
    } catch {
      // The water simulation also works where the audio device is unavailable.
    }
  }

  function setEnabled(enabled: boolean): void {
    if (enabled === effects) return
    effects = enabled
    window.clearTimeout(suspendTimer)
    if (!context || !graph) return
    graph.master.gain.setTargetAtTime(enabled ? MASTER_LEVEL : 0, context.currentTime, 0.025)
    if (enabled) suspendAfter(5800)
    else suspendAfter(180)
  }

  function drag(stroke: StrokeSound, pan: number, clarity = 0): void {
    if (!context || !graph || !effects) return
    const time = context.currentTime
    const { wetness, friction, slip } = stroke
    const mix = strokeMix(stroke)
    const { movement } = mix
    if (movement) {
      window.clearTimeout(suspendTimer)
      if (asleep) {
        asleep = false
        void context.resume().catch(() => undefined)
      }
    } else suspendAfter(5800)
    graph.swish.gain.setTargetAtTime(mix.swish, time, 0.018)
    graph.fizz.gain.setTargetAtTime(mix.bubbles, time, 0.032)
    graph.grip.gain.setTargetAtTime(mix.grip, time, 0.017)
    graph.squeak.gain.setTargetAtTime(mix.resonance, time, 0.014)
    graph.wetFilter.frequency.setTargetAtTime(230 + movement * 480 + wetness * 140, time, 0.026)
    graph.gripFilter.frequency.setTargetAtTime(590 + movement * 490 + friction * 380, time, 0.022)
    graph.squeakFilter.frequency.setTargetAtTime(760 + movement * 720 + friction * 270, time, 0.035)
    graph.texture.playbackRate.setTargetAtTime(0.68 + movement * 0.58, time, 0.034)
    graph.stream.playbackRate.setTargetAtTime(0.64 + movement * 0.65, time, 0.033)
    if (movement && time - lastBreeze > 0.15) {
      lastBreeze = time
      graph.leaves.frequency.setTargetAtTime(780 + clarity * 2200, time, 0.45)
      graph.air.gain.cancelScheduledValues(time)
      graph.air.gain.setTargetAtTime(0.024 + clarity * 0.045, time, 0.23)
      graph.air.gain.setTargetAtTime(0, time + 1.4, 0.78)
    }
    if (slip > 0.16 && movement > 0.015 && time - lastSlip > 0.058) {
      lastSlip = time
      const snap = graph.snap.gain
      snap.setValueAtTime(0, time)
      snap.linearRampToValueAtTime(slip * 0.49, time + 0.006)
      snap.setTargetAtTime(0, time + 0.006, 0.016)
    }
    graph.pan?.pan.setTargetAtTime(clamp(pan, -1, 1) * 0.55, time, 0.035)
  }

  function drip(amount: number): void {
    if (!context || !graph || !effects || amount < 0.06 || context.currentTime < nextDrop) return
    const time = context.currentTime
    nextDrop = time + 0.15 + Math.random() * 0.22
    const source = context.createBufferSource()
    source.buffer = graph.drops
    source.playbackRate.value = 0.71 + Math.random() * 0.53
    const gain = context.createGain()
    gain.gain.value = Math.min(0.095, Math.sqrt(amount) * 0.043)
    source.connect(gain).connect(graph.pan ?? graph.master)
    source.start()
  }

  function tap(strength: number, watery = false): void {
    if (!context || !graph || !effects) return
    const time = context.currentTime
    const filter = context.createBiquadFilter()
    filter.type = watery ? 'bandpass' : 'lowpass'
    filter.frequency.value = watery ? 1260 + strength * 480 : 570 + strength * 380
    const gain = context.createGain()
    gain.gain.setValueAtTime(0, time)
    gain.gain.linearRampToValueAtTime(strength * (watery ? 0.24 : 0.47), time + 0.009)
    gain.gain.exponentialRampToValueAtTime(0.0001, time + (watery ? 0.22 : 0.11))
    const source = context.createBufferSource()
    source.buffer = graph.pulse
    source.connect(filter).connect(gain).connect(graph.pan ?? graph.master)
    source.start(time, Math.random() * 0.15)
    source.stop(time + 0.24)
  }

  return {
    unlock,
    setEnabled,
    drag,
    drip,
    tap,
    dispose() {
      if (typeof window.cancelIdleCallback === 'function') window.cancelIdleCallback(warmup)
      else window.clearTimeout(warmup)
      window.clearTimeout(suspendTimer)
      if (context) void context.close().catch(() => undefined)
    },
  }
}

function buildGraph(context: AudioContext) {
  const master = context.createGain()
  master.gain.value = MASTER_LEVEL
  const limiter = context.createDynamicsCompressor()
  limiter.threshold.value = -16
  limiter.ratio.value = 3
  master.connect(limiter).connect(context.destination)
  const pan = typeof context.createStereoPanner === 'function' ? context.createStereoPanner() : undefined
  pan?.connect(master)

  function layer(source: AudioBufferSourceNode, frequency: number, q: number, output = pan ?? master) {
    const filter = context.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.value = frequency
    filter.Q.value = q
    const gain = context.createGain()
    gain.gain.value = 0
    source.connect(filter).connect(gain).connect(output)
    return { filter, gain }
  }

  const water = context.createBufferSource()
  water.buffer = noiseBuffer(context, 2.1, 0.2)
  water.loop = true
  const wet = layer(water, 650, 0.67)
  const stream = context.createBufferSource()
  stream.buffer = bubbles(context)
  stream.loop = true
  const fizz = context.createGain()
  fizz.gain.value = 0
  stream.connect(fizz).connect(pan ?? master)
  stream.start()
  const texture = context.createBufferSource()
  texture.buffer = noiseBuffer(context, 2.7, 0.34)
  texture.loop = true
  const rubber = layer(texture, 1050, 2.6)
  const squeak = layer(texture, 1100, 21)
  const rubberRelease = layer(texture, 1620, 4.3)
  water.start()
  texture.start()

  const garden = context.createBufferSource()
  garden.buffer = noiseBuffer(context, 3.2, 0.045)
  garden.loop = true
  const leaves = layer(garden, 780, 0.56, master)
  garden.start()

  return {
    master, pan, texture,
    stream, fizz, squeak: squeak.gain, squeakFilter: squeak.filter,
    drops: bubbles(context, true), air: leaves.gain, leaves: leaves.filter,
    swish: wet.gain, wetFilter: wet.filter,
    grip: rubber.gain, gripFilter: rubber.filter, snap: rubberRelease.gain,
    pulse: noiseBuffer(context, 0.44, 0.55),
  }
}
