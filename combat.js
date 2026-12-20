"use strict";
const heroes = [
  {
    id: "oni",
    name: "Oni",
    color: "#ff5832",
    speed: 5.7,
    power: 1,
    ability: "Ohnivá vlna",
    tip: "Ohnivá koule přes celou arénu",
  },
  {
    id: "rei",
    name: "Rei",
    color: "#40faff",
    speed: 6.7,
    power: 0.91,
    ability: "Ledový výpad",
    tip: "Rychlý průraz vpřed",
  },
  {
    id: "tora",
    name: "Tora",
    color: "#ffc235",
    speed: 4.9,
    power: 1.13,
    ability: "Hromová pěst",
    tip: "Otřes země zasáhne i na dálku. Lze ho přeskočit",
  },
  {
    id: "kuro",
    name: "Kuro",
    color: "#e778ff",
    speed: 6,
    power: 0.97,
    ability: "Stínový krok",
    tip: "Přesun za záda a útok zblízka",
  },
];
const stages = [
  ["arena", "Krvavé slunce"],
  ["ice", "Měsíční mráz"],
  ["storm", "Brána stínů"],
];
const moves = {
  punch: { wind: 6, end: 21, range: 188, damage: 8, stun: 15, push: 4 },
  kick: { wind: 13, end: 35, range: 242, damage: 15, stun: 21, push: 12 },
  air: { wind: 6, end: 26, range: 215, damage: 12, stun: 18, push: 9 },
  oni: { wind: 17, end: 42, damage: 22, stun: 25, push: 15 },
  rei: { wind: 10, end: 39, range: 190, damage: 21, stun: 24, push: 17 },
  tora: { wind: 24, end: 50, range: 650, damage: 23, stun: 28, push: 16 },
  kuro: { wind: 20, end: 46, range: 226, damage: 22, stun: 22, push: 15 },
};
const clamp = (v, l, h) => Math.max(l, Math.min(v, h));
const ground = 622;
function fighter(id, side) {
  return {
    id,
    side,
    x: side ? 925 : 355,
    y: ground,
    vx: 0,
    vy: 0,
    dir: side ? -1 : 1,
    hp: 100,
    lag: 100,
    meter: 50,
    wins: 0,
    age: 0,
    move: "",
    buffer: "",
    ttl: 0,
    stun: 0,
    guard: 0,
    block: 0,
    flash: 0,
    dash: 0,
    lastTap: 0,
    tapTime: 0,
    combo: 0,
    until: 0,
    walking: 0,
    stride: 0,
    landing: 0,
    stagger: "",
    airUsed: false,
    connected: false,
  };
}
class Duel {
  constructor(ids, mode, arena, difficulty, emit = () => {}, random = Math.random) {
    this.mode = mode;
    this.arena = arena;
    this.difficulty = difficulty;
    this.emit = emit;
    this.random = random;
    this.players = ids.map(fighter);
    this.round = 0;
    this.next();
  }
  next() {
    this.round++;
    this.phase = "intro";
    this.wait = 95;
    this.freeze = 0;
    this.time = 60 * 60;
    this.winner = -1;
    this.shots = [];
    this.brain = { ttl: 0 };
    this.tick = 0;
    for (const p of this.players)
      Object.assign(p, fighter(p.id, p.side), { wins: p.wins, meter: this.mode === "practice" ? 100 : 50 });
  }
  ai(p, e) {
    const b = this.brain,
      d = Math.abs(p.x - e.x),
      level = this.difficulty,
      roll = this.random;
    if (--b.ttl > 0) return { axis: b.axis, guard: b.guard };
    b.ttl = Math.round(24 - level * 6 + roll() * 12);
    b.axis = 0;
    b.guard = false;
    const risk = e.move || this.shots.some((s) => s.owner !== p.side && Math.abs(s.x - p.x) < 350);
    let jump = false,
      attack = "";
    if (risk && roll() < 0.18 + 0.21 * level && d < 430) {
      b.guard = true;
    } else if (p.meter >= 50 && roll() < 0.21 + 0.08 * level && (p.id !== 2 || d < 610)) attack = "special";
    else if (d > 210) {
      b.axis = p.dir;
      jump = d > 310 && roll() < 0.13;
    } else if (roll() < 0.61 + level * 0.15) {
      attack = d > 173 || roll() < 0.51 ? "kick" : "punch";
    } else if (roll() < 0.5) b.axis = -p.dir;
    else b.guard = true;
    return { axis: b.axis, guard: b.guard, jump, attack };
  }
  control(p, e, input) {
    const h = heroes[p.id],
      on = p.y === ground;
    if (input.attack) {
      p.buffer = input.attack;
      p.ttl = 10;
    }
    if (p.ttl-- <= 0) p.buffer = "";
    p.walking = 0;
    if (p.stun || p.block) return;
    if (p.tapTime > 0) p.tapTime--;
    if (input.tap && on && !p.move && !p.dash && !input.guard) {
      if (p.tapTime && p.lastTap === input.tap) {
        p.vx = input.tap * 23;
        p.dash = 8;
        p.tapTime = 0;
        this.emit("dash", p);
      } else {
        p.lastTap = input.tap;
        p.tapTime = 14;
      }
    }
    if (p.dash) {
      p.dash--;
      p.guard = 0;
      return;
    }
    if (!p.move) p.dir = p.x < e.x ? 1 : -1;
    p.guard = on && input.guard && !p.move ? p.guard + 1 : 0;
    if (p.guard) {
      p.buffer = "";
      return;
    }
    if (!p.move && on && input.jump) {
      p.vy = -17.5;
      this.emit("jump", p);
    }
    const link =
      p.connected &&
      ((p.move === "punch" && p.age >= 10 && p.buffer !== "punch") ||
        (p.move === "kick" && p.age >= 16 && p.buffer === "special"));
    if ((!p.move || link) && p.buffer) {
      const air = !on || p.vy < 0;
      let name = air ? "air" : p.buffer === "special" ? h.id : p.buffer;
      if (air && p.airUsed) return;
      if (name === h.id) {
        if (p.meter < 50) {
          this.emit("empty", p);
          p.buffer = "";
          return;
        }
        p.meter -= 50;
      }
      if (air) p.airUsed = true;
      p.move = name;
      p.age = 0;
      p.connected = false;
      p.buffer = "";
      this.emit("swing", p);
    }
    if (!p.move || !on) {
      const speed = h.speed * (on ? 1 : 0.87);
      p.x += input.axis * speed;
      p.walking = input.axis;
    }
  }
  // A contact occurs every half-cycle. Don't play footsteps when pushing against a wall.
  walk(p, previousX) {
    const distance = Math.abs(p.x - previousX);
    if (!p.walking || p.move || p.stun || p.dash || p.landing || p.y !== ground || distance < 0.1) {
      p.stride = 0;
      p.walking = 0;
      return;
    }
    const before = p.stride;
    p.stride = (before + Math.min(distance, heroes[p.id].speed) / 37) % 4;
    if (p.stride < before || (before < 2 && p.stride >= 2)) this.emit("step", p);
  }
  advance(p, e) {
    if (p.landing) p.landing--;
    p.flash = Math.max(0, p.flash - 1);
    p.lag = Math.max(p.hp, p.lag - 0.55);
    if (p.stun > 0) p.stun--;
    if (p.block > 0) p.block--;
    if (--p.until <= 0) p.combo = 0;
    p.x += p.vx;
    p.vx *= 0.82;
    p.y = Math.min(ground, p.y + p.vy);
    if (p.y < ground) p.vy += 0.69;
    else {
      if (p.vy > 5) {
        p.landing = 7;
        this.emit("land", p);
      }
      p.vy = 0;
      p.airUsed = false;
    }
    if (p.move) {
      p.age++;
      const name = p.move,
        m = moves[name];
      if (name === "rei" && p.age === 6) this.emit("rush", p);
      if (p.age === m.wind - (name === "kick" ? 4 : 3) && ["punch", "kick", "air"].includes(name))
        this.emit("swish", p);
      if (name === "rei" && p.age >= 6 && p.age <= 21 && !p.connected) p.x += p.dir * 26;
      if (name === "kuro" && p.age === 12) {
        this.emit("warp", p);
        p.x = e.x + 165 * p.dir;
        if (p.x < 85 || p.x > 1195) p.x = e.x - 155 * p.dir;
        p.dir = p.x < e.x ? 1 : -1;
        this.emit("warp", p);
      }
      if ((name === "punch" || name === "kick") && p.age <= m.wind) p.x += p.dir * 2.6;
      if (p.age >= m.end) {
        p.move = "";
        p.age = 0;
      }
    }
    p.x = clamp(p.x, 85, 1195);
  }
  hit(a, b, name) {
    const m = moves[name],
      special = heroes[a.id].id === name,
      blocked = b.guard > 0;
    const parry = blocked && b.guard <= 5 && !b.block;
    const damage = parry ? 0 : blocked ? (special ? 4 : 1) : Math.round(m.damage * heroes[a.id].power);
    if (blocked) {
      b.block = parry ? 3 : 11;
      if (parry && name !== "oni") {
        a.stun = 24;
        a.stagger = "parry";
        a.move = "";
        a.buffer = "";
      }
    } else {
      b.stun = m.stun;
      b.stagger = name;
      b.move = "";
      b.buffer = "";
      b.combo = 0;
      b.dash = 0;
      b.flash = 6;
      a.combo++;
      a.until = 40;
      if (special || b.y < ground) b.vy = -6;
    }
    b.hp = Math.max(blocked ? 1 : 0, b.hp - damage);
    b.vx = Math.sign(b.x - a.x) * (parry ? 0 : blocked ? 3 : m.push);
    a.meter = Math.min(100, a.meter + (special ? 0 : blocked ? 5 : 17));
    b.meter = Math.min(100, b.meter + (parry ? 26 : 10));
    this.freeze = parry ? 9 : blocked ? 3 : special ? 10 : name === "punch" ? 4 : 7;
    this.emit(parry ? "parry" : blocked ? "block" : "hit", b, { attacker: a, name, damage });
  }
  strike(a, b) {
    const name = a.move,
      m = moves[name];
    if (!m || a.connected || a.age < m.wind) return;
    if (a.age > m.wind + (name === "rei" ? 12 : name === "air" ? 11 : 4)) return;
    if (name === "oni") {
      this.shots.push({ owner: a.side, x: a.x + 115 * a.dir, y: a.y - 132, vx: a.dir * 14 });
      a.connected = true;
      this.emit("fire", a);
      return;
    }
    if (name === "tora" && a.age === m.wind) this.emit("quake", a);
    const reach = (b.x - a.x) * a.dir;
    if (
      reach >= -20 &&
      reach < m.range &&
      (name === "tora" ? b.y > ground - 40 : Math.abs(a.y - b.y) < (name === "air" ? 185 : 146))
    ) {
      a.connected = true;
      this.hit(a, b, name);
    }
  }
  step(inputs) {
    if (this.phase === "done") return;
    if (this.freeze > 0) {
      inputs.forEach((input, i) => {
        if (input.attack) {
          this.players[i].buffer = input.attack;
          this.players[i].ttl = 10;
        }
      });
      this.freeze--;
      return;
    }
    this.tick++;
    if (this.phase === "intro") {
      if (--this.wait === 0) {
        this.phase = "fight";
        this.emit("bell");
      }
      return;
    }
    if (this.phase === "outro") {
      this.wait--;
      if (this.wait === 106 && this.winner !== -1) this.emit("slam", this.players[1 - this.winner]);
      if (this.wait === 0) {
        if (this.players.some((p) => p.wins === 2)) this.phase = "done";
        else this.next();
      }
      return;
    }
    const [a, b] = this.players;
    const ax = a.x,
      bx = b.x;
    this.control(a, b, inputs[0]);
    this.control(
      b,
      a,
      this.mode === "practice" ? { axis: 0 } : this.mode === "versus" ? inputs[1] : this.ai(b, a),
    );
    this.advance(a, b);
    this.advance(b, a);
    if (Math.abs(b.x - a.x) < 132 && Math.abs(a.y - b.y) < 125) {
      const left = a.x < b.x ? a : b,
        right = left === a ? b : a;
      left.x = clamp((a.x + b.x - 132) / 2, 85, 1063);
      right.x = left.x + 132;
    }
    this.walk(a, ax);
    this.walk(b, bx);
    // Alternate priority on ties.
    if (this.tick % 2) {
      this.strike(a, b);
      this.strike(b, a);
    } else {
      this.strike(b, a);
      this.strike(a, b);
    }
    this.shots = this.shots.filter((s) => {
      s.x += s.vx;
      const target = this.players[1 - s.owner];
      if (Math.abs(s.x - target.x) < 68 && target.y > s.y - 12) {
        this.hit(this.players[s.owner], target, "oni");
        return false;
      }
      return s.x >= -30 && s.x < 1310;
    });
    if (this.mode === "practice") {
      a.meter = 100;
      if ((!a.combo && !b.stun) || !b.hp) {
        b.hp = b.lag = 100;
      }
      return;
    }
    if (--this.time === 0 || !a.hp || !b.hp) {
      this.phase = "outro";
      this.wait = 132;
      this.winner = a.hp === b.hp ? -1 : a.hp > b.hp ? 0 : 1;
      if (this.winner >= 0) this.players[this.winner].wins++;
      this.emit("finish");
    }
  }
}
if (typeof module !== "undefined") module.exports = { Duel, heroes, stages, moves, ground };
