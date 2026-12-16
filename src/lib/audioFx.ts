import type { GearMode } from '../types/rc';

export interface EngineTelemetrySnapshot {
  rpm: number;
  gear: number; // 0 = N, 1..7 = forward, -1 = R
  isRunning: boolean;
}

class RcAudioEngine {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  // Continuous W16 engine graph
  private engineGain: GainNode | null = null;
  private subOsc: OscillatorNode | null = null;
  private cylOscA: OscillatorNode | null = null;
  private cylOscB: OscillatorNode | null = null;
  private cylOscC: OscillatorNode | null = null;
  private highVoiceGain: GainNode | null = null;
  private exhaustLowpass: BiquadFilterNode | null = null;
  private exhaustResonator: BiquadFilterNode | null = null;
  private lopeOsc: OscillatorNode | null = null;
  private lopeGain: GainNode | null = null;

  // Quad-turbo whine
  private turboOsc: OscillatorNode | null = null;
  private turboGain: GainNode | null = null;

  // Tire screech / drift noise
  private tireSource: AudioBufferSourceNode | null = null;
  private tireFilter: BiquadFilterNode | null = null;
  private tireGain: GainNode | null = null;

  // GT Horn
  private hornOscA: OscillatorNode | null = null;
  private hornOscB: OscillatorNode | null = null;
  private hornGain: GainNode | null = null;

  // Simulation state
  private muted = false;
  private volume = 0.78;
  private started = false;
  private engineRunning = false;

  // Inputs fed from Cockpit / App
  private throttle = 0; // -1..1
  private steering = 0; // -1..1
  private boost = false;
  private brakeActive = false;
  private revving = false;
  private gearMode: GearMode = 'sport';

  // Dynamic RPM & gearbox state
  private rpm = 900;
  private virtualSpeed = 0; // 0..1
  private currentGear = 0; // 0=N, 1..7, -1=R
  private prevThrottleAbs = 0;
  private prevBoost = false;
  private revLimiterPhase = 0;
  private crackleCooldownUntil = 0;
  private tickIntervalId: number | null = null;
  private lastTickTime = 0;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private createSaturationCurve(amount = 28): Float32Array<ArrayBuffer> {
    const samples = 1024;
    const curve = new Float32Array(new ArrayBuffer(samples * 4));
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / samples - 1;
      // Asymmetric warm exhaust wave-shaping
      const shaped = ((3 + amount) * x * 20 * (Math.PI / 180)) / (Math.PI + amount * Math.abs(x));
      curve[i] = Math.max(-1, Math.min(1, shaped * 0.92 + x * x * 0.08));
    }
    return curve;
  }

  private ensureNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer) return this.noiseBuffer;
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  private ensureMasterBus(ctx: AudioContext): GainNode {
    if (this.masterGain && this.compressor) return this.masterGain;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -14;
    compressor.knee.value = 18;
    compressor.ratio.value = 6;
    compressor.attack.value = 0.004;
    compressor.release.value = 0.14;

    const masterGain = ctx.createGain();
    masterGain.gain.value = this.muted ? 0 : this.volume;

    masterGain.connect(compressor);
    compressor.connect(ctx.destination);

    this.compressor = compressor;
    this.masterGain = masterGain;
    return masterGain;
  }

  private ensureEngineNodes(): boolean {
    if (this.muted) return false;
    const ctx = this.ensureContext();
    if (!ctx) return false;
    const master = this.ensureMasterBus(ctx);

    if (this.subOsc) {
      this.startTickLoop();
      return true;
    }

    // Engine bus -> saturation waveshaper -> lowpass -> exhaust resonator -> engineGain -> master
    const engineMix = ctx.createGain();
    engineMix.gain.value = 0.9;

    const shaper = ctx.createWaveShaper();
    shaper.curve = this.createSaturationCurve(24);
    shaper.oversample = '2x';

    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.value = 260;
    lowpass.Q.value = 2.4;

    const resonator = ctx.createBiquadFilter();
    resonator.type = 'peaking';
    resonator.frequency.value = 145;
    resonator.Q.value = 1.6;
    resonator.gain.value = 8.5;

    const engineGain = ctx.createGain();
    engineGain.gain.value = 0;

    engineMix.connect(shaper);
    shaper.connect(lowpass);
    lowpass.connect(resonator);
    resonator.connect(engineGain);
    engineGain.connect(master);

    // 4-voice W16 harmonic cluster
    const subOsc = ctx.createOscillator();
    subOsc.type = 'triangle';
    subOsc.frequency.value = 34;
    const subGain = ctx.createGain();
    subGain.gain.value = 0.65;
    subOsc.connect(subGain);
    subGain.connect(engineMix);

    const cylOscA = ctx.createOscillator();
    cylOscA.type = 'sawtooth';
    cylOscA.frequency.value = 68;
    const cylGainA = ctx.createGain();
    cylGainA.gain.value = 0.42;
    cylOscA.connect(cylGainA);
    cylGainA.connect(engineMix);

    const cylOscB = ctx.createOscillator();
    cylOscB.type = 'sawtooth';
    cylOscB.frequency.value = 102;
    cylOscB.detune.value = 7;
    const cylGainB = ctx.createGain();
    cylGainB.gain.value = 0.28;
    cylOscB.connect(cylGainB);
    cylGainB.connect(engineMix);

    const cylOscC = ctx.createOscillator();
    cylOscC.type = 'square';
    cylOscC.frequency.value = 136;
    const highVoiceGain = ctx.createGain();
    highVoiceGain.gain.value = 0.04;
    cylOscC.connect(highVoiceGain);
    highVoiceGain.connect(engineMix);

    // Idle camshaft throb LFO modulating exhaust lowpass cutoff
    const lopeOsc = ctx.createOscillator();
    lopeOsc.type = 'sine';
    lopeOsc.frequency.value = 9.5;
    const lopeGain = ctx.createGain();
    lopeGain.gain.value = 48;
    lopeOsc.connect(lopeGain);
    lopeGain.connect(lowpass.frequency);

    // Quad-turbo whine voice
    const turboOsc = ctx.createOscillator();
    turboOsc.type = 'sine';
    turboOsc.frequency.value = 1100;
    const turboFilter = ctx.createBiquadFilter();
    turboFilter.type = 'bandpass';
    turboFilter.frequency.value = 2100;
    turboFilter.Q.value = 3.2;
    const turboGain = ctx.createGain();
    turboGain.gain.value = 0;
    turboOsc.connect(turboFilter);
    turboFilter.connect(turboGain);
    turboGain.connect(master);

    // Tire screech loop
    const noiseBuf = this.ensureNoiseBuffer(ctx);
    const tireSource = ctx.createBufferSource();
    tireSource.buffer = noiseBuf;
    tireSource.loop = true;
    const tireFilter = ctx.createBiquadFilter();
    tireFilter.type = 'bandpass';
    tireFilter.frequency.value = 1650;
    tireFilter.Q.value = 6.5;
    const tireGain = ctx.createGain();
    tireGain.gain.value = 0;
    tireSource.connect(tireFilter);
    tireFilter.connect(tireGain);
    tireGain.connect(master);

    subOsc.start();
    cylOscA.start();
    cylOscB.start();
    cylOscC.start();
    lopeOsc.start();
    turboOsc.start();
    tireSource.start();

    this.subOsc = subOsc;
    this.cylOscA = cylOscA;
    this.cylOscB = cylOscB;
    this.cylOscC = cylOscC;
    this.highVoiceGain = highVoiceGain;
    this.exhaustLowpass = lowpass;
    this.exhaustResonator = resonator;
    this.engineGain = engineGain;
    this.lopeOsc = lopeOsc;
    this.lopeGain = lopeGain;
    this.turboOsc = turboOsc;
    this.turboGain = turboGain;
    this.tireSource = tireSource;
    this.tireFilter = tireFilter;
    this.tireGain = tireGain;

    this.startTickLoop();
    return true;
  }

  private startTickLoop(): void {
    if (this.tickIntervalId !== null) return;
    this.lastTickTime = performance.now();
    this.tickIntervalId = window.setInterval(() => {
      this.stepSimulation();
    }, 25);
  }

  private stepSimulation(): void {
    const nowMs = performance.now();
    const dt = Math.min(0.08, (nowMs - this.lastTickTime) / 1000);
    this.lastTickTime = nowMs;

    if (this.muted || !this.ctx || !this.engineRunning || !this.subOsc || !this.engineGain) {
      return;
    }

    const throttleAbs = Math.abs(this.throttle);
    const modeMaxSpeed =
      this.boost || this.gearMode === 'track'
        ? 1.0
        : this.gearMode === 'sport'
        ? 0.78
        : 0.52;

    // Detect sudden throttle lift-off from high load -> exhaust crackle + turbo BOV
    if (
      (this.prevThrottleAbs > 0.62 && throttleAbs < 0.14 && this.rpm > 3400) ||
      (this.prevBoost && !this.boost && this.rpm > 3600)
    ) {
      if (nowMs > this.crackleCooldownUntil) {
        this.crackleCooldownUntil = nowMs + 650;
        this.playTurboFlutter();
        this.playExhaustCrackle(this.prevBoost ? 4 : 3);
      }
    }
    this.prevThrottleAbs = throttleAbs;
    this.prevBoost = this.boost;

    const gearRatios = [0, 0.18, 0.32, 0.48, 0.65, 0.82, 0.96, 1.12];

    // Update virtual road speed & RPM
    if (this.revving) {
      // Clutch disengaged: free-rev rapidly to 7,100 RPM rev limiter
      this.currentGear = 0;
      this.virtualSpeed = Math.max(0, this.virtualSpeed - dt * 0.45);
      const targetRpm = 7150;
      this.rpm += (targetRpm - this.rpm) * Math.min(1, dt * 8.5);
      if (this.rpm > 6850) {
        this.revLimiterPhase += dt * 42;
        this.rpm = 6950 + Math.sin(this.revLimiterPhase) * 210;
      }
    } else if (this.brakeActive) {
      this.virtualSpeed = Math.max(0, this.virtualSpeed - dt * 1.45);
      const idleTarget = 920 + this.virtualSpeed * 2200;
      this.rpm += (idleTarget - this.rpm) * Math.min(1, dt * 7.5);
      if (this.virtualSpeed < 0.03) this.currentGear = 0;
    } else if (this.throttle < -0.05) {
      // Reverse gear whine + moderate RPM
      this.currentGear = -1;
      const revTargetSpeed = throttleAbs * 0.38;
      this.virtualSpeed += (revTargetSpeed - this.virtualSpeed) * Math.min(1, dt * 4.5);
      const targetRpm = 1100 + throttleAbs * 3400;
      this.rpm += (targetRpm - this.rpm) * Math.min(1, dt * 6.5);
    } else if (this.throttle > 0.05) {
      const accel = (0.34 + throttleAbs * 0.48) * (this.boost ? 1.45 : 1.0);
      this.virtualSpeed = Math.min(modeMaxSpeed, this.virtualSpeed + accel * dt);

      if (this.currentGear <= 0) this.currentGear = 1;

      const gearTop = gearRatios[this.currentGear] ?? 1.0;
      const prevTop = gearRatios[Math.max(0, this.currentGear - 1)] ?? 0;
      const inGearProgress = Math.max(
        0,
        Math.min(1.12, (this.virtualSpeed - prevTop * 0.55) / Math.max(0.14, gearTop - prevTop * 0.55))
      );

      let targetRpm = 1450 + inGearProgress * 5400 + throttleAbs * 650 + (this.boost ? 480 : 0);

      // Dual-clutch upshift
      if (targetRpm > 6750 && this.currentGear < 7 && this.virtualSpeed > gearTop * 0.85) {
        this.currentGear += 1;
        this.rpm = 4650;
        this.playShiftBark();
      } else {
        targetRpm = Math.min(7150, targetRpm);
        this.rpm += (targetRpm - this.rpm) * Math.min(1, dt * 8.0);
      }
    } else {
      // Coasting down smoothly
      this.virtualSpeed = Math.max(0, this.virtualSpeed - dt * 0.38);
      if (this.virtualSpeed < 0.035) {
        this.currentGear = 0;
      } else if (this.currentGear > 1 && this.virtualSpeed < gearRatios[this.currentGear - 1] * 0.72) {
        this.currentGear -= 1;
        // Subtle downshift rev-match blip
        this.rpm = Math.min(5400, this.rpm + 950);
      }
      const coastRpm = 920 + this.virtualSpeed * 2800;
      this.rpm += (coastRpm - this.rpm) * Math.min(1, dt * 4.2);
    }

    const rpmNorm = Math.max(0, Math.min(1, (this.rpm - 900) / 6200));
    const load = this.revving ? 0.95 : Math.max(throttleAbs, this.boost ? 0.85 : 0);

    // Convert RPM to W16 fundamental frequency (deep 54 Hz idle up to 245 Hz screaming redline)
    const f0 = 52 + rpmNorm * 192;
    const now = this.ctx.currentTime;

    this.subOsc.frequency.setTargetAtTime(f0 * 0.5, now, 0.03);
    this.cylOscA!.frequency.setTargetAtTime(f0, now, 0.03);
    this.cylOscB!.frequency.setTargetAtTime(f0 * 1.5, now, 0.03);
    this.cylOscC!.frequency.setTargetAtTime(f0 * 2.0, now, 0.03);

    // High metallic supercar overtone comes alive above 4,000 RPM
    const highLevel = 0.03 + Math.pow(rpmNorm, 1.8) * 0.24;
    this.highVoiceGain!.gain.setTargetAtTime(highLevel, now, 0.04);

    // Exhaust filter sweeps wide open under load & RPM
    const cutoff = 210 + rpmNorm * 1850 + load * 620 + (this.boost ? 480 : 0);
    this.exhaustLowpass!.frequency.setTargetAtTime(cutoff, now, 0.04);
    this.exhaustResonator!.frequency.setTargetAtTime(115 + rpmNorm * 240, now, 0.05);

    // Idle camshaft throb fades out as RPM rises
    this.lopeOsc!.frequency.setTargetAtTime(8 + rpmNorm * 16, now, 0.05);
    this.lopeGain!.gain.setTargetAtTime((1 - rpmNorm * 0.8) * 58, now, 0.05);

    // Engine loudness responds dynamically to RPM + throttle load
    const baseGain = 0.14 + rpmNorm * 0.24 + load * 0.14 + (this.boost ? 0.08 : 0);
    this.engineGain.gain.setTargetAtTime(baseGain, now, 0.04);

    // Quad-turbo whine spools up on load & boost
    const turboFreq = 1150 + rpmNorm * 2150 + (this.boost ? 750 : 0);
    const turboLevel =
      load > 0.25 ? (load - 0.25) * 0.045 * (0.4 + rpmNorm) + (this.boost ? 0.045 : 0) : 0;
    this.turboOsc!.frequency.setTargetAtTime(turboFreq, now, 0.06);
    this.turboGain!.gain.setTargetAtTime(turboLevel, now, 0.06);

    // Tire screech on hard braking at speed or hard cornering drift
    const drifting =
      (this.brakeActive && this.virtualSpeed > 0.22) ||
      (Math.abs(this.steering) > 0.72 && this.virtualSpeed > 0.34);
    const screechGain = drifting ? Math.min(0.11, this.virtualSpeed * 0.14) : 0;
    this.tireFilter!.frequency.setTargetAtTime(
      1480 + this.virtualSpeed * 640 + Math.abs(this.steering) * 280,
      now,
      0.05
    );
    this.tireGain!.gain.setTargetAtTime(screechGain, now, 0.04);
  }

  public unlockAndStart(withColdStartBark = true): void {
    if (this.muted) return;
    const ready = this.ensureEngineNodes();
    if (!ready) return;

    if (!this.started) {
      this.started = true;
      this.engineRunning = true;
      if (withColdStartBark) {
        this.playEngineStart();
      }
    } else if (!this.engineRunning) {
      this.engineRunning = true;
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : this.volume, this.ctx.currentTime, 0.04);
    }
    if (muted) {
      this.setHorn(false);
    } else {
      this.unlockAndStart(true);
    }
  }

  public setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    if (!this.muted && this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.04);
    }
  }

  public getVolume(): number {
    return this.volume;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public updateControls(params: {
    throttle: number;
    steering: number;
    boost: boolean;
    brakeActive: boolean;
    gearMode: GearMode;
  }): void {
    this.throttle = params.throttle;
    this.steering = params.steering;
    this.boost = params.boost;
    this.brakeActive = params.brakeActive;
    this.gearMode = params.gearMode;
  }

  public setRevving(active: boolean): void {
    const wasRevving = this.revving;
    this.revving = active;
    if (active && !this.muted) {
      this.unlockAndStart(false);
    }
    if (wasRevving && !active && !this.muted && this.rpm > 3500) {
      this.playTurboFlutter();
      this.playExhaustCrackle(4);
    }
  }

  public getTelemetry(): EngineTelemetrySnapshot {
    return {
      rpm: Math.round(this.rpm),
      gear: this.currentGear,
      isRunning: this.engineRunning && !this.muted,
    };
  }

  public playEngineStart(): void {
    if (this.muted) return;
    const ready = this.ensureEngineNodes();
    if (!ready || !this.ctx || !this.masterGain) return;

    this.engineRunning = true;
    this.started = true;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    // 3 quick starter-motor crank pulses
    for (let i = 0; i < 3; i++) {
      const t = now + i * 0.13;
      const crankOsc = ctx.createOscillator();
      const crankGain = ctx.createGain();
      crankOsc.type = 'sawtooth';
      crankOsc.frequency.setValueAtTime(145, t);
      crankOsc.frequency.exponentialRampToValueAtTime(195, t + 0.09);
      crankGain.gain.setValueAtTime(0.001, t);
      crankGain.gain.linearRampToValueAtTime(0.11, t + 0.02);
      crankGain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 420;

      crankOsc.connect(bp);
      bp.connect(crankGain);
      crankGain.connect(this.masterGain);
      crankOsc.start(t);
      crankOsc.stop(t + 0.12);
    }

    // Dramatic W16 ignition flare after cranking
    window.setTimeout(() => {
      if (this.muted) return;
      this.rpm = 4150;
      this.playExhaustCrackle(2);
    }, 360);
  }

  private playShiftBark(): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = this.ensureNoiseBuffer(ctx);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(240, now);
    filter.frequency.exponentialRampToValueAtTime(95, now + 0.09);
    filter.Q.value = 2.2;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.11);
  }

  private playTurboFlutter(): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    // 3 rapid BOV flutter chirps ("stututu")
    for (let i = 0; i < 3; i++) {
      const t = now + i * 0.068;
      const src = ctx.createBufferSource();
      src.buffer = this.ensureNoiseBuffer(ctx);

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(2700 - i * 420, t);
      filter.frequency.exponentialRampToValueAtTime(1150, t + 0.06);
      filter.Q.value = 5.5;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.11 * (1 - i * 0.24), t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.065);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      src.start(t);
      src.stop(t + 0.07);
    }
  }

  public playExhaustCrackle(count = 3): void {
    if (this.muted || !this.ctx || !this.masterGain) return;
    const ctx = this.ctx;
    const baseTime = ctx.currentTime + 0.06;

    for (let i = 0; i < count; i++) {
      const t = baseTime + i * (0.09 + Math.random() * 0.09);

      // Sharp noise pop
      const src = ctx.createBufferSource();
      src.buffer = this.ensureNoiseBuffer(ctx);

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 260 + Math.random() * 480;
      filter.Q.value = 2.0;

      const gain = ctx.createGain();
      const peak = 0.16 + Math.random() * 0.14;
      gain.gain.setValueAtTime(peak, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.065);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      src.start(t);
      src.stop(t + 0.075);

      // Low exhaust thump
      const thump = ctx.createOscillator();
      const thumpGain = ctx.createGain();
      thump.type = 'sine';
      thump.frequency.setValueAtTime(110 + Math.random() * 35, t);
      thump.frequency.exponentialRampToValueAtTime(42, t + 0.06);
      thumpGain.gain.setValueAtTime(0.15, t);
      thumpGain.gain.exponentialRampToValueAtTime(0.001, t + 0.065);
      thump.connect(thumpGain);
      thumpGain.connect(this.masterGain);
      thump.start(t);
      thump.stop(t + 0.07);
    }
  }

  public setHorn(active: boolean): void {
    if (this.muted || !active) {
      if (this.hornGain && this.ctx) {
        this.hornGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.02);
      }
      if (this.hornOscA) {
        try {
          this.hornOscA.stop();
          this.hornOscB?.stop();
        } catch {
          // ignore
        }
        this.hornOscA = null;
        this.hornOscB = null;
        this.hornGain = null;
      }
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx || this.hornOscA) return;
    const master = this.ensureMasterBus(ctx);

    const gain = ctx.createGain();
    gain.gain.value = 0.14;

    const oscA = ctx.createOscillator();
    oscA.type = 'sawtooth';
    oscA.frequency.value = 415;

    const oscB = ctx.createOscillator();
    oscB.type = 'sawtooth';
    oscB.frequency.value = 523.25;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 980;
    filter.Q.value = 1.4;

    oscA.connect(filter);
    oscB.connect(filter);
    filter.connect(gain);
    gain.connect(master);

    oscA.start();
    oscB.start();

    this.hornOscA = oscA;
    this.hornOscB = oscB;
    this.hornGain = gain;
  }

  public playClick(pitch = 680): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const master = this.ensureMasterBus(ctx);

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(pitch, now);
    osc.frequency.exponentialRampToValueAtTime(pitch * 0.6, now + 0.045);

    gain.gain.setValueAtTime(0.07, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);

    osc.connect(gain);
    gain.connect(master);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  public playPairedChime(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const master = this.ensureMasterBus(ctx);

    const notes = [523.25, 659.25, 783.99];
    notes.forEach((freq, idx) => {
      const now = ctx.currentTime + idx * 0.075;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.connect(gain);
      gain.connect(master);
      osc.start(now);
      osc.stop(now + 0.24);
    });
  }
}

export const rcAudio = new RcAudioEngine();
