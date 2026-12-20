"use strict";

const mixDefaults = { effects: 90, voice: 79, music: 52 };
const mixKey = "rift.audio.v1";

function readMix() {
  const values = { ...mixDefaults, muted: false };
  try {
    const saved = JSON.parse(localStorage.getItem(mixKey));
    for (const key of Object.keys(mixDefaults)) {
      if (Number.isFinite(saved?.[key])) values[key] = Math.max(0, Math.min(100, saved[key]));
    }
    values.muted = saved?.muted === true;
  } catch {
    // A blocked or invalid localStorage entry should never prevent a duel.
  }
  return values;
}

class ArenaSound {
  constructor(ctx, mix) {
    this.ctx = ctx;
    this.active = new Set();
    this.clips = new Map();
    this.indices = {};
    this.generation = 0;
    this.offset = 0;
    this.arena = 0;
    this.master = ctx.createGain();
    this.master.gain.value = mix.muted ? 0 : 1;
    this.master.connect(ctx.destination);
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -10;
    compressor.knee.value = 8;
    compressor.ratio.value = 8;
    compressor.attack.value = 0.003;
    compressor.release.value = 0.15;
    compressor.connect(this.master);
    this.bus = {};
    for (const key of Object.keys(mixDefaults)) {
      this.bus[key] = ctx.createGain();
      this.bus[key].gain.value = mix[key] / 100;
      this.bus[key].connect(compressor);
    }
    this.duck = ctx.createGain();
    this.duck.connect(this.bus.music);
    this.ready = Promise.allSettled([this.bank("combat"), this.bank("voice")]);
  }

  async fetchFile(file) {
    const response = await fetch("assets/audio/arena/" + file);
    if (!response.ok) throw new Error(file + " " + response.status);
    if (file.endsWith(".json")) return response.json();
    return this.ctx.decodeAudioData(await response.arrayBuffer());
  }

  async bank(name) {
    const [audio, cues] = await Promise.all([this.fetchFile(name + ".mp3"), this.fetchFile(name + ".json")]);
    for (const [id, [offset, duration]] of Object.entries(cues)) {
      this.clips.set(id, { audio, offset, duration, bus: name === "voice" ? "voice" : "effects" });
    }
  }

  setLevel(key, value) {
    this.bus[key].gain.setTargetAtTime(value / 100, this.ctx.currentTime, 0.012);
  }

  mute(muted) {
    this.master.gain.setTargetAtTime(muted ? 0 : 1, this.ctx.currentTime, 0.006);
  }

  // Load only the selected arena's score. Keep the decoded track for rematches.
  prepare(arena) {
    if (this.track?.arena !== arena) {
      const buffer = this.fetchFile("arena" + arena + ".mp3").catch(() => {
        if (this.track?.buffer === buffer) this.track = null;
        return null;
      });
      this.track = { arena, buffer };
    }
    return this.track.buffer;
  }

  async score(arena, preview = false) {
    const version = this.generation;
    const buffer = await this.prepare(arena);
    if (!buffer || version !== this.generation) return;
    this.arena = arena;
    const ctx = this.ctx, now = ctx.currentTime;
    const src = ctx.createBufferSource(), gain = ctx.createGain();
    src.buffer = buffer;
    src.loop = true;
    src.connect(gain).connect(this.duck);
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(0.52, now + 0.28);
    this.song = { src, gain, start: now, preview };
    src.start(now, preview ? 0 : this.offset % buffer.duration);
    if (preview) {
      gain.gain.setTargetAtTime(0, now + 3.8, 0.13);
      src.stop(now + 4.6);
    }
  }

  stop(pause = false) {
    this.generation++;
    const now = this.ctx.currentTime;
    if (this.song) {
      const { src, gain, start, preview } = this.song;
      if (pause && !preview) this.offset += now - start;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setTargetAtTime(0, now, 0.016);
      src.stop(now + 0.09);
      this.song = null;
    }
    if (!pause) this.offset = 0;
    for (const { src, gain } of this.active) {
      gain.gain.setTargetAtTime(0, now, 0.005);
      src.stop(now + 0.03);
    }
    this.active.clear();
    this.duck.gain.cancelScheduledValues(now);
    this.duck.gain.setTargetAtTime(1, now, 0.04);
  }

  dip(depth, hold, time = this.ctx.currentTime) {
    const gain = this.duck.gain;
    gain.cancelScheduledValues(time);
    gain.setTargetAtTime(depth, time, 0.012);
    gain.setTargetAtTime(1, time + hold, 0.115);
  }

  cue(name, volume, pan = 0, rate = 1, delay = 0) {
    const clip = this.clips.get(name);
    if (!clip || this.active.size >= 24) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource(), gain = ctx.createGain(), place = ctx.createStereoPanner();
    src.buffer = clip.audio;
    src.playbackRate.value = rate;
    gain.gain.value = volume;
    place.pan.value = pan;
    src.connect(place).connect(gain).connect(this.bus[clip.bus]);
    const entry = { src, gain };
    this.active.add(entry);
    src.onended = () => this.active.delete(entry);
    src.start(ctx.currentTime + delay, clip.offset, clip.duration);
  }

  say(name, delay = 0) {
    if (this.bus.voice.gain.value > 0.01 && this.clips.has(name))
      this.dip(0.39, 0.79, this.ctx.currentTime + delay);
    this.cue(name, 0.83, 0, 1, delay);
  }

  round(duel) {
    const last = duel.players.every((p) => p.wins === 1);
    const number = duel.round <= 3 ? "round_" + duel.round : "ready";
    this.say(duel.mode === "practice" ? "ready" : last ? "final_round" : number);
    this.cue("gong", 0.27, 0, 0.83);
  }

  result(duel) {
    const won = duel.mode === "versus" || duel.winner === 0;
    this.cue(won ? "gong" : "ko", 0.4, 0, won ? 1.14 : 0.85);
    if (duel.mode === "versus") this.say("player_" + (duel.winner + 1));
    else this.say(won ? (duel.players[0].hp === 100 ? "flawless_victory" : "you_win") : "you_lose");
  }

  variant(base) {
    // Non-repeating samples, independent of the random source used by the CPU.
    const n = this.indices[base] ?? 0;
    this.indices[base] = (n + 1) % 4;
    return base + n;
  }

  play(kind, p, data, duel) {
    const pan = p ? (p.x - 640) / 1120 : 0;
    const rate = p ? [0.96, 1.1, 0.85, 1.03][p.id] : 1;
    const fx = (name, level, pitch = 1, delay = 0) => this.cue(name, level, pan, pitch, delay);
    const step = () => this.variant("step" + duel.arena);
    switch (kind) {
      case "swing":
        fx(this.variant("cloth"), 0.23, rate);
        if (!["punch", "kick", "air"].includes(p.move)) fx("charge", 0.32, rate);
        break;
      case "swish":
        fx(p.move === "punch" ? "light" : "sweep", p.move === "punch" ? 0.29 : 0.38, rate);
        break;
      case "hit": {
        const light = data.name === "punch";
        const special = !["punch", "kick", "air"].includes(data.name);
        const pitch = [0.98, 1.04, 0.9, 1][data.attacker.id] + Math.min(data.attacker.combo, 4) * 0.018;
        fx(this.variant(light ? "jab" : "kick"), light ? 0.83 : 1, pitch * (special ? 0.83 : 1));
        if (special) fx("guard2", 0.32, 0.73, 0.042);
        if (this.bus.effects.gain.value > 0.01) this.dip(light ? 0.73 : 0.42, light ? 0.075 : 0.18);
        break;
      }
      case "block": fx(this.variant("guard"), 0.62, rate); break;
      case "parry": fx("parry", 0.83, rate); break;
      case "fire": fx("flame", 0.71); break;
      case "rush": fx("ice", 0.63); break;
      case "quake": fx("shock", 0.73); break;
      case "warp":
        // Both positions are emitted in one frame. Delay the arrival.
        if (this.departure === p) {
          fx("portal", 0.52, 1.32, 0.087);
          this.departure = null;
        } else {
          fx("portal", 0.45, 0.81);
          this.departure = p;
        }
        break;
      case "dash": fx("dash", 0.37, rate); break;
      case "jump": fx(step(), 0.25, rate); fx("light", 0.24, 0.72); break;
      case "land": fx("land", 0.45, rate); fx(step(), 0.31, rate, 0.024); break;
      case "step": fx(step(), 0.2, rate); break;
      case "empty": fx("dry", 0.38); break;
      case "slam": fx("fall", 0.8, rate); break;
      case "bell": this.say("fight"); fx("gong", 0.41); break;
      case "finish":
        this.dip(0.17, 1.75);
        fx("ko", 0.54);
        if (duel.winner < 0) this.say("tie", 0.48);
        else if (!duel.time) this.say("time", 0.48);
        break;
    }
  }
}
