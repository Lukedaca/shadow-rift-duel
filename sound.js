"use strict";

// Synthesize the short transients locally. The recorded blows supply texture even at low volume.
class ArenaSound {
  constructor(context) {
    this.ctx = context;
    this.samples = {};
    this.variant = 0;
    this.master = context.createGain();
    this.master.gain.value = 0.68;
    this.master.connect(context.destination);

    this.mix = context.createDynamicsCompressor();
    this.mix.threshold.value = -12;
    this.mix.knee.value = 9;
    this.mix.ratio.value = 7;
    this.mix.attack.value = 0.002;
    this.mix.release.value = 0.13;
    this.mix.connect(this.master);
    // One quiet reflection. No feedback loop and no tail on interface clicks.
    this.room = context.createDelay(0.2);
    this.room.delayTime.value = 0.084;
    const damp = context.createBiquadFilter(),
      reflection = context.createGain();
    damp.frequency.value = 2900;
    reflection.gain.value = 0.115;
    this.room.connect(damp).connect(reflection).connect(this.mix);
    this.noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const wave = this.noise.getChannelData(0);
    // A separate stream keeps sound variation independent of CPU decisions.
    let seed = 38455;
    for (let i = 0; i < wave.length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      wave[i] = seed / 2147483648 - 1;
    }
  }
  async load() {
    const keys = ["land", "block", "hit-light-a", "hit-light-b", "hit-heavy-a", "hit-heavy-b"];
    await Promise.allSettled(
      keys.map(async (key) => {
        const response = await fetch("assets/audio/runtime/sfx/" + key + ".wav");
        if (response.ok) this.samples[key] = await this.ctx.decodeAudioData(await response.arrayBuffer());
      }),
    );
  }
  mute(value) {
    this.muted = value;
    this.master.gain.setTargetAtTime(value ? 0 : 0.68, this.ctx.currentTime, 0.005);
  }
  tone(from, to, length, volume = 0.2, type = "sine", delay = 0, target = this.mix) {
    if (this.muted) return;
    const ctx = this.ctx,
      t = ctx.currentTime + delay,
      source = ctx.createOscillator(),
      amp = ctx.createGain();
    source.type = type;
    source.frequency.setValueAtTime(from, t);
    source.frequency.exponentialRampToValueAtTime(to, t + length);
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.linearRampToValueAtTime(volume, t + 0.004);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + length);
    source.connect(amp).connect(target);
    source.start(t);
    source.stop(t + length);
  }
  play(kind, p, data) {
    if (this.muted) return;
    const ctx = this.ctx,
      now = ctx.currentTime;
    const output = ctx.createStereoPanner();
    const pan = (x) => Math.max(-0.7, Math.min(0.7, (x - 640) / 920));
    output.pan.value = p ? pan(p.x) : 0;
    output.connect(this.mix);
    output.connect(this.room);
    const rate = [0.94, 1.14, 0.79, 1.03][p?.id] ?? 1;
    const variant = this.variant++ % 5;
    const tone = (a, b, d, v, delay = 0, type = "sine") => this.tone(a, b, d, v, type, delay, output);
    const sample = (key, vol, pitch = 1, delay = 0) => {
      if (!this.samples[key]) return;
      const src = ctx.createBufferSource(),
        amp = ctx.createGain();
      src.buffer = this.samples[key];
      src.playbackRate.value = pitch * (0.96 + variant * 0.02);
      amp.gain.value = vol;
      src.connect(amp).connect(output);
      src.start(now + delay);
    };
    // Sweep a band of noise through cloth, air and impact frequencies.
    const air = (from, to, d, v, attack = 0.012, delay = 0, q = 0.85) => {
      const src = ctx.createBufferSource(),
        filter = ctx.createBiquadFilter(),
        amp = ctx.createGain(),
        t = now + delay;
      src.buffer = this.noise;
      src.loop = true;
      filter.type = "bandpass";
      filter.Q.value = q;
      filter.frequency.setValueAtTime(from, t);
      filter.frequency.exponentialRampToValueAtTime(to, t + d);
      amp.gain.setValueAtTime(0, t);
      amp.gain.linearRampToValueAtTime(v, t + attack);
      amp.gain.exponentialRampToValueAtTime(0.0001, t + d);
      src.connect(filter).connect(amp).connect(output);
      src.start(t, 0.17 * variant);
      src.stop(t + d);
    };
    const metal = (root, vol, decay) => {
      [1, 1.47, 2.38, 3.8].forEach((ratio, i) =>
        tone(root * ratio, root * ratio * 0.995, decay / (1 + i * 0.36), vol / (1 + i)),
      );
    };
    switch (kind) {
      case "step":
        sample("land", 0.19, rate * (p.stride < 2 ? 1.13 : 1.04));
        tone(148 * rate, 57, 0.095, 0.21);
        air(1300, 360, 0.105, 0.23, 0.007);
        break;
      case "dash":
      case "jump":
        output.pan.linearRampToValueAtTime(
          pan(p.x + (kind === "dash" ? Math.sign(p.vx) * 155 : 0)),
          now + 0.14,
        );
        air(330 * rate, 2200 * rate, 0.26, kind === "dash" ? 0.65 : 0.41, 0.057);
        air(3700, 620, 0.17, 0.22, 0.006);
        tone(127, 49, 0.16, 0.17);
        break;
      case "land":
      case "slam": {
        const heavy = kind === "slam";
        sample("land", heavy ? 0.99 : 0.57, rate * (heavy ? 0.73 : 1));
        tone(heavy ? 126 : 161, heavy ? 32 : 51, heavy ? 0.56 : 0.26, heavy ? 0.84 : 0.39);
        air(840, 130, 0.26, 0.56, 0.008);
        air(3300, 900, 0.19, 0.16, 0.005, 0.054);
        if (heavy) sample("hit-heavy-b", 0.42, 0.68, 0.052);
        break;
      }
      case "swish": {
        const jab = p.move === "punch";
        air((jab ? 1700 : 890) * rate, 230, jab ? 0.15 : 0.26, jab ? 0.53 : 0.82, jab ? 0.024 : 0.05);
        air(450, 2800, 0.105, 0.24, 0.02);
        break;
      }
      case "swing":
        if (p.move === "oni") air(155, 1320, 0.39, 0.61, 0.215);
        if (p.move === "tora") {
          tone(46, 111, 0.53, 0.42);
          air(85, 460, 0.48, 0.75, 0.32);
        }
        if (p.move === "kuro") {
          air(1100, 370, 0.27, 0.39, 0.13);
          tone(550, 105, 0.32, 0.14, 0, "triangle");
        }
        if (p.move === "rei") metal(1320, 0.075, 0.32);
        break;
      case "fire":
        output.pan.linearRampToValueAtTime(pan(p.x + 620 * p.dir), now + 0.66);
        air(1350, 115, 0.8, 1.28, 0.031);
        air(6100, 510, 0.49, 0.3, 0.012);
        tone(178, 39, 0.45, 0.53);
        break;
      case "rush":
        output.pan.linearRampToValueAtTime(pan(p.x + 390 * p.dir), now + 0.23);
        air(4300, 440, 0.47, 0.77, 0.038);
        [2070, 3100, 1670, 2400].forEach((f, i) => tone(f, f * 0.94, 0.22, 0.09, i * 0.033));
        break;
      case "quake":
        tone(115, 28, 0.96, 0.85);
        for (let i = 0; i < 5; i++) {
          air(490 + i * 115, 67, 0.56, 0.91 / (1 + i * 0.25), 0.005, i * 0.075);
          sample("land", 0.37, 0.7 + i * 0.16, i * 0.07);
        }
        break;
      case "warp":
        air(330, 4200, 0.21, 0.65, 0.083);
        tone(190, 72, 0.25, 0.24, 0, "triangle");
        break;
      case "block":
      case "parry": {
        const perfect = kind === "parry";
        sample("block", 0.66, perfect ? 1.16 : 0.91);
        air(5600, 1500, 0.134, 0.45, 0.003);
        metal(perfect ? 1020 : 525, perfect ? 0.29 : 0.16, perfect ? 0.88 : 0.26);
        tone(180, 51, 0.18, 0.27);
        break;
      }
      case "hit": {
        const light = data.name === "punch",
          combo = data.attacker.combo;
        const weight = [0.99, 1.09, 0.86, 0.95][data.attacker.id];
        const speed = weight * (1 + 0.025 * Math.min(4, combo - 1));
        sample("hit-" + (light ? "light" : "heavy") + (combo % 2 ? "-a" : "-b"), 0.84, speed);
        // Hard edge, body resonance and a second softer thump on the heavy strike.
        air(4200, 650, 0.115, light ? 0.5 : 0.82, 0.002);
        tone((light ? 245 : 175) * speed, light ? 65 : 38, light ? 0.22 : 0.39, light ? 0.52 : 0.76);
        if (!light) {
          air(620, 140, 0.35, 0.76, 0.006, 0.02);
          tone(116, 38, 0.22, 0.41, 0.061);
        }
        break;
      }
      case "bell":
        metal(428, 0.33, 1.15);
        tone(138, 58, 0.38, 0.35);
        break;
      case "finish":
        tone(88, 26, 0.99, 0.78);
        metal(128, 0.23, 1.52);
        air(3300, 160, 0.74, 0.38, 0.024);
        break;
    }
  }
}
