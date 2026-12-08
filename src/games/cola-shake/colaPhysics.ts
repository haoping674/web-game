export const MAX_DISTANCE_CM = 575
export const JET_ANGLE = Math.PI / 4.6
export const NOZZLE_HEIGHT = 0.36
export const JET_DURATION = 0.9
const GRAVITY = 9.81
const DRAG = 0.85
const OPEN_TIME = 0.58
export const SEAL_BREAK = 0.33

export type Phase = 'shake' | 'opening' | 'spray' | 'result'
export type WallImpact = { strength: number; side: number }
export type Packet = { x: number; y: number; vx: number; vy: number; age: number }

export function colaMixProgress(shakeTime: number): number {
  const t = Math.max(0, Math.min(1, (shakeTime - .8) / (5.2 - .8)))
  return t * t * (3 - 2 * t)
}

export function jetVelocity(charge: number, emissionTime: number): number {
  const surge = Math.min(1, 0.68 + 2.3 * emissionTime)
  return (1.8 + 8.9 * charge) * surge * Math.exp(-1.88 * Math.max(0, emissionTime - 0.15))
}

export function makePacket(charge: number, emissionTime: number): Packet {
  const speed = jetVelocity(charge, emissionTime)
  return { x: 0, y: NOZZLE_HEIGHT, vx: speed * Math.cos(JET_ANGLE), vy: speed * Math.sin(JET_ANGLE), age: 0 }
}

export function movePacket(packet: Packet, dt: number): number | undefined {
  const resistance = Math.exp(-DRAG * dt)
  packet.age += dt
  packet.vx *= resistance
  packet.vy = (packet.vy + GRAVITY / DRAG) * resistance - GRAVITY / DRAG
  const nextY = packet.y + packet.vy * dt
  const dx = packet.vx * dt
  if (nextY <= 0) {
    packet.x += dx * packet.y / (packet.y - nextY)
    packet.y = 0
    return packet.x
  }
  packet.x += dx
  packet.y = nextY
}

export class ColaRound {
  phase: Phase = 'shake'
  shakeTime = 0
  moving = false
  wallImpact: WallImpact | null = null
  opening = 0
  age = 0
  elapsed = 0
  held = false
  pose = { x: 0, y: 0, vx: 0, vy: 0, kickX: 0, kickY: 0, sloshX: 0, sloshY: 0 }
  foam = 0
  foamDepth = 0
  aeration = 0
  gasRelease = 0
  ripple = 0
  distance = 0
  launchCharge = 0
  finishedAt = 0
  particles: Packet[] = []
  lastImpact = 0
  impacts = 0
  private tapDirection = -1
  private tapUntil = 0
  private sensorUntil = 0
  private sensor = { x: 0, y: 0 }
  private liquidVelocity = { x: 0, y: 0 }
  private rippleVelocity = 0
  private dissolvedGas = 0

  get agitation(): number {
    return 1 - Math.exp(-this.shakeTime / 3.8)
  }

  get liquidFlow(): Readonly<{ x: number; y: number }> {
    return this.liquidVelocity
  }
  private target = { x: 0, y: 0 }
  private emitted = 0

  grab(): void {
    this.held = true
    this.target = { x: this.pose.x, y: this.pose.y }
  }

  moveGrip(x: number, y: number): void {
    this.target.x = x
    this.target.y = y
  }

  release(): void {
    this.held = false
    this.target.x = 0
    this.target.y = 0
  }

  sensorMotion(x: number, y: number, z: number): void {
    if (this.phase !== 'shake') return
    const acceleration = Math.hypot(x, y, z)
    if (!Number.isFinite(acceleration) || acceleration <= 2.1) {
      this.sensorUntil = this.elapsed
      return
    }
    const scale = Math.min(1, 20 / acceleration)
    this.sensor = { x: x * scale * 5, y: (y + z * .58) * scale * 5 }
    this.sensorUntil = this.elapsed + 0.095
    this.pose.kickX = x * scale / 20
    this.pose.kickY = (y + z * .58) * scale / 20
  }

  tapShake(): void {
    if (this.phase !== 'shake' || this.elapsed < this.tapUntil) return
    this.tapDirection *= -1
    this.tapUntil = this.elapsed + 0.205
    this.pose.vx += this.tapDirection * 1.25
    this.pose.kickX = this.tapDirection * 0.72
    this.liquidVelocity.x -= this.tapDirection * 19
  }

  private moveLiquid(dt: number, ax: number, ay: number): void {
    const pose = this.pose
    const velocity = this.liquidVelocity
    const damp = Math.exp(-4.2 * dt)
    velocity.x = (velocity.x + (-pose.sloshX * 86 - ax) * dt) * damp
    velocity.y = (velocity.y + (-pose.sloshY * 108 - ay) * dt) * damp
    pose.sloshX += velocity.x * dt
    pose.sloshY += velocity.y * dt
    const towardSide = Math.sign(pose.sloshX)
    const hitX = Math.abs(pose.sloshX) >= 1 ? Math.max(0, towardSide * velocity.x) : 0
    const hitY = Math.abs(pose.sloshY) >= 1 ? Math.max(0, Math.sign(pose.sloshY) * velocity.y) : 0
    if (hitX) velocity.x *= -.29
    if (hitY) velocity.y *= -.23
    pose.sloshX = Math.max(-1, Math.min(1, pose.sloshX))
    pose.sloshY = Math.max(-1, Math.min(1, pose.sloshY))
    const impact = Math.hypot(hitX, hitY)
    this.wallImpact = impact > 1.15 ? { strength: Math.min(1, impact / 14), side: hitX >= hitY ? towardSide : 0 } : null
    if (this.wallImpact) this.rippleVelocity += this.wallImpact.strength * .15
    this.rippleVelocity += (-780 * this.ripple - 11 * this.rippleVelocity) * dt
    this.ripple = Math.max(-.008, Math.min(.008, this.ripple + this.rippleVelocity * dt))
  }

  beginOpening(): void {
    if (this.phase !== 'shake') return
    this.release()
    this.launchCharge = this.agitation
    this.dissolvedGas = this.launchCharge
    this.moving = false
    this.phase = 'opening'
  }

  private advanceFoam(dt: number, churning: boolean): void {
    this.gasRelease = 0
    if (this.phase === 'shake') {
      // Once the liquid is well mixed, the expanding foam packs into the neck.
      const packedHead = colaMixProgress(this.shakeTime) * Math.min(1, this.foam * .64 + this.aeration * .56)
      const targetDepth = Math.min(.039, this.foam * .0068 + this.aeration * .0092 + packedHead * .029)
      this.foamDepth += (targetDepth - this.foamDepth) * (1 - Math.exp(-(churning ? 7.2 : 1.25) * dt))
      return
    }
    if (this.phase === 'opening' && this.opening >= SEAL_BREAK) {
      const gap = Math.min(1, (this.opening - SEAL_BREAK) / .36)
      const released = this.dissolvedGas * (1 - Math.exp(-(3.5 + gap * 10) * dt))
      this.dissolvedGas -= released
      this.gasRelease = released / dt
      this.foamDepth = (this.foamDepth + released * .069) * Math.exp(-(.7 + gap * .9) * dt)
      return
    }
    if (this.phase === 'spray') {
      const released = this.dissolvedGas * (1 - Math.exp(-10 * dt))
      this.dissolvedGas -= released
      this.gasRelease = released / dt
      this.foamDepth = (this.foamDepth + released * .026) * Math.exp(-3.3 * dt)
      return
    }
    this.foamDepth *= Math.exp(-1.3 * dt)
  }

  step(dt: number): void {
    this.elapsed += dt
    const pose = this.pose
    const vx = pose.vx
    const vy = pose.vy
    const spring = this.held ? 490 : 112
    const damping = Math.exp(-dt * (this.held ? 25 : 13))
    pose.vx = (pose.vx + (this.target.x - pose.x) * spring * dt) * damping
    pose.vy = (pose.vy + (this.target.y - pose.y) * spring * dt) * damping
    pose.x += pose.vx * dt
    pose.y += pose.vy * dt
    pose.kickX *= Math.exp(-dt * 7)
    pose.kickY *= Math.exp(-dt * 7)
    const sensorActive = this.elapsed <= this.sensorUntil
    this.moveLiquid(dt, (pose.vx - vx) / dt * 3.2 + (sensorActive ? this.sensor.x : 0),
      (pose.vy - vy) / dt * 3.2 + (sensorActive ? this.sensor.y : 0))
    if (this.phase === 'shake') {
      this.moving = (this.held && Math.hypot(pose.vx, pose.vy) > 0.19)
        || sensorActive || this.elapsed <= this.tapUntil
      if (this.moving) this.shakeTime += dt
    } else if (this.phase === 'opening') {
      this.opening = Math.min(1, this.opening + dt / OPEN_TIME)
      if (this.opening >= 1) this.phase = 'spray'
    } else if (this.phase === 'spray') {
      this.age += dt
      while (this.emitted <= JET_DURATION && this.emitted < this.age) {
        this.particles.push(makePacket(this.launchCharge, this.emitted))
        this.emitted += 1 / 60
      }
      let active = 0
      for (const packet of this.particles) {
        const landing = movePacket(packet, dt)
        if (landing === undefined) {
          this.particles[active++] = packet
        } else {
          this.lastImpact = landing
          this.impacts++
          this.distance = Math.max(this.distance, Math.min(MAX_DISTANCE_CM, Math.round(landing * 100)))
        }
      }
      this.particles.length = active
      if (this.age > JET_DURATION && active === 0) {
        this.finishedAt = this.age
        this.phase = 'result'
      }
    } else {
      this.age += dt
    }
    const liquidSpeed = Math.hypot(this.liquidVelocity.x, this.liquidVelocity.y)
    const churning = this.phase === 'shake' && (this.moving || liquidSpeed > 1.5)
    const stirring = churning ? Math.min(1, liquidSpeed / 10 + (this.wallImpact?.strength ?? 0) * .5) : 0
    this.aeration += (stirring - this.aeration) * (1 - Math.exp(-(stirring > this.aeration ? 18 : 4.2) * dt))
    const targetFoam = churning ? this.agitation : this.phase === 'spray' ? this.launchCharge * Math.exp(-this.age * 3) : 0
    this.foam += (targetFoam - this.foam) * (1 - Math.exp(-dt * (churning ? 3.6 : .75)))
    this.advanceFoam(dt, churning)
  }
}
