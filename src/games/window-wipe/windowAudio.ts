import { clamp } from './windowPhysics'

const MASTER_LEVEL = 1.65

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

  function unlock(): void {
    if (!effects || typeof AudioContext === 'undefined') return
    try {
      context ??= new AudioContext()
      graph ??= buildGraph(context)
      if (context.state === 'suspended') void context.resume().catch(() => undefined)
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
    if (enabled) void context.resume().catch(() => undefined)
    else suspendTimer = window.setTimeout(() => {
      if (context?.state === 'running') void context.suspend().catch(() => undefined)
    }, 180)
  }

  function drag(speed: number, water: number, pan: number): void {
    if (!context || !graph || !effects) return
    const time = context.currentTime
    const movement = clamp(speed / 560, 0, 1)
    const wet = clamp(water * 1.35, 0, 1)
    graph.swish.gain.setTargetAtTime(movement ** 0.55 * (0.018 + wet * 0.28), time, 0.018)
    graph.grip.gain.setTargetAtTime(movement ** 0.85 * (1 - wet * 0.88) * 0.18, time, 0.028)
    graph.wetFilter.frequency.setTargetAtTime(440 + movement * 570 + wet * 360, time, 0.035)
    graph.gripFilter.frequency.setTargetAtTime(870 + movement * 430 + wet * 210, time, 0.04)
    graph.texture.playbackRate.setTargetAtTime(0.6 + movement * 0.7, time, 0.04)
    graph.pan?.pan.setTargetAtTime(clamp(pan, -1, 1) * 0.55, time, 0.035)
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
    tap,
    dispose() {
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

  function layer(source: AudioBufferSourceNode, frequency: number, q: number) {
    const filter = context.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.value = frequency
    filter.Q.value = q
    const gain = context.createGain()
    gain.gain.value = 0
    source.connect(filter).connect(gain).connect(pan ?? master)
    return { filter, gain }
  }

  const water = context.createBufferSource()
  water.buffer = noiseBuffer(context, 3.1, 0.2)
  water.loop = true
  const wet = layer(water, 650, 0.67)
  const texture = context.createBufferSource()
  texture.buffer = noiseBuffer(context, 2.7, 0.34)
  texture.loop = true
  const rubber = layer(texture, 1050, 2.6)
  const chatter = context.createOscillator()
  const depth = context.createGain()
  chatter.frequency.value = 32
  depth.gain.value = 57
  chatter.connect(depth).connect(rubber.filter.frequency)
  chatter.start()
  water.start()
  texture.start()

  const garden = context.createBufferSource()
  garden.buffer = noiseBuffer(context, 5.2, 0.045)
  garden.loop = true
  const leaves = layer(garden, 1760, 0.56)
  leaves.gain.gain.value = 0.025
  const breeze = context.createOscillator()
  const windDepth = context.createGain()
  breeze.frequency.value = 0.21
  windDepth.gain.value = 0.011
  breeze.connect(windDepth).connect(leaves.gain.gain)
  breeze.start()
  garden.start()

  return {
    master, pan, texture,
    swish: wet.gain, wetFilter: wet.filter,
    grip: rubber.gain, gripFilter: rubber.filter,
    pulse: noiseBuffer(context, 0.44, 0.55),
  }
}
