const { Duel, heroes, ground } = require("./combat.js");
const assert = require("node:assert/strict");
const test = require("node:test");
function match(id = 0, mode = "versus") {
  const d = new Duel([id, (id + 1) % 4], mode, 0, 1);
  d.play = (n, a = {}, b = {}) => {
    while (n-- > 0)
      d.step([
        { axis: 0, ...a },
        { axis: 0, ...b },
      ]);
  };
  d.play(95);
  return d;
}
test("walk, jump, collide, guard and parry", () => {
  const d = match(),
    [a, b] = d.players;
  d.play(120, { axis: 1 });
  assert.ok(Math.abs(b.x - a.x - 132) < 1e-6);
  d.play(10, { jump: true });
  assert.ok(a.y < ground);
  d.play(55);
  assert.equal(a.y, ground);
  d.play(6, { attack: "punch" }, { guard: true });
  assert.equal(b.hp, 99);
  d.play(32);
  d.play(4, { attack: "punch" });
  d.play(2, {}, { guard: true });
  assert.equal(b.hp, 99);
  assert.ok(a.stun > 0);
});
test("buffered punch to kick and round progression", () => {
  const d = match(),
    [a, b] = d.players;
  a.x = b.x - 155;
  d.play(8, { attack: "punch" });
  d.play(1, { attack: "kick" });
  d.play(24);
  assert.equal(a.combo, 2);
  assert.equal(b.hp, 77);
  for (let i = 1; i <= 2; i++) {
    d.play(60);
    a.x = b.x - 165;
    b.hp = 5;
    d.play(6, { attack: "punch" });
    assert.equal(a.wins, i);
    d.play(231);
  }
  assert.equal(d.phase, "done");
  assert.equal(d.winner, 0);
});
heroes.forEach((h, i) =>
  test(h.name + " special hits once and spends 50", () => {
    const d = match(i),
      [a, b] = d.players;
    d.play(1, { attack: "special" });
    d.play(75);
    assert.equal(a.meter, 0);
    assert.ok(b.hp < 85 && b.hp >= 70);
    d.play(10, { attack: "special" });
    assert.equal(a.move, "");
  }),
);
test("double tap dashes, one tap does not", () => {
  const d = match(),
    p = d.players[0];
  d.play(1, { tap: 1 });
  assert.equal(p.dash, 0);
  d.play(6);
  d.play(1, { tap: 1 });
  assert.ok(p.dash);
  d.play(12);
  assert.ok(p.x > 450);
});
test("three hits with buffered special", () => {
  const d = match(),
    [a, b] = d.players;
  a.x = b.x - 155;
  d.play(6, { attack: "punch" });
  d.play(1, { attack: "kick" });
  d.play(20);
  assert.equal(a.combo, 2);
  d.play(1, { attack: "special" });
  d.play(33);
  assert.equal(a.combo, 3);
});
test("training replenishes and timeout tie replays", () => {
  const d = match(0, "practice");
  d.play(1, { attack: "special" });
  d.play(120);
  assert.equal(d.players[0].meter, 100);
  assert.equal(d.players[1].hp, 100);
  const v = match();
  v.play(3600);
  assert.equal(v.winner, -1);
  v.play(133);
  assert.equal(v.round, 2);
});
test("step sounds follow distance and stop against the wall", () => {
  const d = match(),
    p = d.players[0],
    events = [];
  d.emit = (e, f) => {
    if (f === p) events.push(e);
  };
  d.play(27, { axis: -1 });
  assert.deepEqual(events, ["step", "step"]);
  d.play(40, { axis: -1 });
  assert.equal(p.x, 85);
  assert.equal(p.walking, 0);
  events.length = 0;
  d.play(40, { axis: -1 });
  assert.deepEqual(events, []);
  d.play(1, { jump: true });
  d.play(51);
  assert.deepEqual(events, ["jump", "land"]);
  assert.ok(p.landing);
});
test("windup, contact, freeze and knockout landing fire once each", () => {
  const d = match(),
    [p, b] = d.players,
    events = [];
  p.x = b.x - 175;
  b.hp = 10;
  d.emit = (e) => events.push([d.tick, e]);
  d.play(1, { attack: "kick" });
  d.play(65);
  assert.deepEqual(events, [
    [96, "swing"],
    [104, "swish"],
    [108, "hit"],
    [108, "finish"],
    [134, "slam"],
  ]);
});
