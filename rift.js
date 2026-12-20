"use strict";
const $ = (id) => document.getElementById(id);
const canvas = $("duel"),
  ctx = canvas.getContext("2d");
const art = {};
const ready = Promise.all(
  [...heroes.map((h) => h.id), ...stages.map((s) => s[0])].map((key) => {
    const img = (art[key] = new Image());
    img.src = "art/" + key + ".webp";
    return img.decode();
  }),
).catch(() => false);
const modes = { arcade: "Turnaj", solo: "Duel s AI", versus: "Dva hráči", practice: "Trénink" };
let screen = "home",
  match = null,
  mode = "arcade",
  ids = [0, 1],
  pick = 0,
  arena = 0,
  level = 1,
  route = [],
  stage = 0;
let muted = false,
  audio,
  master,
  beat = 0,
  clock = 0,
  manual = false,
  shake = 0,
  glint = 0,
  tag = "",
  tagTime = 0;
let sparks = [],
  ghosts = [];
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const tactile = matchMedia("(pointer:coarse)").matches || navigator.maxTouchPoints > 0;
const held = new Set(),
  pressed = new Set();
function clear() {
  held.clear();
  pressed.clear();
}
function unlock() {
  if (!audio && window.AudioContext) {
    audio = new AudioContext();
    master = audio.createGain();
    master.gain.value = muted ? 0 : 0.6;
    master.connect(audio.destination);
    for (const key of ["hit-light-a", "hit-heavy-b", "land", "block"]) {
      fetch("assets/audio/runtime/sfx/" + key + ".wav")
        .then((r) => r.arrayBuffer())
        .then((b) => audio.decodeAudioData(b))
        .then((buf) => (samples[key] = buf))
        .catch(() => {});
    }
  }
  if (audio?.state === "suspended") audio.resume().catch(() => {});
}
const samples = {};
function tone(f, to, d, v = 0.2, type = "sine", delay = 0) {
  if (!audio || muted) return;
  const t = audio.currentTime + delay,
    osc = audio.createOscillator(),
    gain = audio.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(f, t);
  osc.frequency.exponentialRampToValueAtTime(to, t + d);
  gain.gain.setValueAtTime(0.001, t);
  gain.gain.exponentialRampToValueAtTime(v, t + 0.007);
  gain.gain.exponentialRampToValueAtTime(0.001, t + d);
  osc.connect(gain);
  gain.connect(master);
  osc.start(t);
  osc.stop(t + d);
}
function sample(key) {
  if (!samples[key] || muted) return;
  const node = audio.createBufferSource();
  node.buffer = samples[key];
  node.playbackRate.value = 0.83 + Math.random() * 0.19;
  node.connect(master);
  node.start();
}
function music() {
  if (match.tick % 17 || match.freeze || match.phase !== "fight") return;
  const root = [55, 65.41, 49][match.arena];
  if (beat % 4 === 0) tone(root, root * 0.999, 1.3, 0.12, "triangle");
  if (beat % 8 === 0) tone(root * 4, root * 3.99, 2, 0.06);
  if ([0, 3, 4, 6].includes(beat % 8)) tone(147, 42, 0.35, 0.32);
  if (beat % 2) tone(430, 55, 0.07, 0.07, "triangle");
  if (beat % 16 === 7 || beat % 16 === 10)
    tone(root * (beat % 16 === 7 ? 6 : 5), root * 4, 0.6, 0.07, "triangle");
  beat++;
}
function soundLabel() {
  $("sound").innerHTML = icon(muted ? "mute" : "volume");
  $("sound").title = muted ? "Zapnout zvuk (M)" : "Vypnout zvuk (M)";
  $("sound").setAttribute("aria-label", $("sound").title);
}
function mute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.6;
  soundLabel();
  if (!muted) tone(600, 800, 0.15);
}
function fullscreen() {
  const task = document.fullscreenElement
    ? document.exitFullscreen()
    : document.documentElement.requestFullscreen?.();
  task?.catch(() => {});
}
const icon = (id) => '<svg><use href="#' + id + '"/></svg>';
soundLabel();
if (!document.fullscreenEnabled) $("full").hidden = true;
$("sound").onclick = mute;
$("full").onclick = fullscreen;
function show(s, html = "") {
  screen = s;
  clear();
  if (!match) ctx.clearRect(0, 0, canvas.width, canvas.height);
  $("stage").classList.toggle("playing", !!match);
  $("home").hidden = s !== "home";
  $("panel").innerHTML = html;
  $("layer").hidden = !html;
  $("layer").scrollTop = 0;
  $("pause").hidden = s !== "game";
  $("touch").hidden = s !== "game" || !tactile || mode === "versus";
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
}
function menu() {
  match = null;
  show("home");
}
const btn = (action, label, cls = "secondary") =>
  '<button data-act="' + action + '" class="' + cls + '">' + label + "</button>";
const close = () => '<button class="close" aria-label="Zpět" data-act="back">' + icon("close") + "</button>";
function compare() {
  show(
    "compare",
    close() +
      '<small>Shadow Rift Duel</small><h2>Vývoj hry</h2><div class="shots"><article><h3>GPT-5.4</h3><img src="art/archive.png" alt="Nova Hex a Riot Voss v původní hře"><p>2 bojovníci · 1 aréna · Duel s AI</p><a class="secondary" href="classic.html">Hrát originál ' +
      icon("arrow") +
      '</a></article><article><h3><span class="model">GPT-6.3-Astra high</span> · Beta 2.0</h3><img src="art/beta.png" alt="Souboj v nové aréně"><p>4 bojovníci · 3 arény · Turnaj i lokální duel</p>' +
      btn("select", "Hrát betu", "paint") +
      '</article></div><a class="read-more" href="srovnani.html">Jak se posunulo agentní programování ' +
      icon("arrow") +
      "</a>",
  );
}
function guide() {
  show(
    "guide",
    close() +
      "<small>Shadow Rift Duel</small><h2>Ovládání</h2><table><tr><th></th><th>Hráč 1</th><th>Hráč 2</th></tr>" +
      [
        ["Pohyb", "A / D", "← / →"],
        ["Skok", "W", "↑"],
        ["Kryt", "S", "↓"],
        ["Pěst", "J", "1"],
        ["Kop", "K", "2"],
        ["Speciál", "L", "3"],
      ]
        .map((r) => "<tr>" + r.map((t) => "<td>" + t + "</td>").join("") + "</tr>")
        .join("") +
      '</table><p class="hint">Po zásahu pěstí hned stiskni kop a při zásahu kopem navazuj speciálem. Na speciál potřebuješ půl lišty energie. Kryt těsně před zásahem odrazí útok. Ve výskoku zaútočíš kopem.</p><p class="hint">V sólu fungují i šipky, mezerník, Q a B. Dvojí stisk směru spustí úskok. Na mobilu hraj naležato. Duel dvou hráčů vyžaduje klávesnici.</p><p>P · Pauza　 F · Celá obrazovka　 M · Zvuk</p><div class="row">' +
      btn("back", "Zpět") +
      "</div>",
  );
}
function select() {
  match = null;
  const tour = mode === "arcade",
    h = heroes[ids[pick]];
  const tabs = (kind, items, val) =>
    '<div class="row tabs">' +
    Object.entries(items)
      .map(([v, l]) => btn(kind + ":" + v, l, v == val ? "selected" : ""))
      .join("") +
    "</div>";
  show(
    "select",
    close() +
      "<h2>Vyber bojovníka</h2>" +
      tabs("mode", modes, mode) +
      (tour ? "" : tabs("pick", ["Hráč 1", mode === "versus" ? "Hráč 2" : "Soupeř"], pick)) +
      '<div class="roster">' +
      heroes
        .map((f, i) => {
          const n = ids.indexOf(i);
          return (
            '<button aria-pressed="' +
            (ids[pick] === i) +
            '" data-act="hero:' +
            i +
            '" class="' +
            (ids[pick] === i ? "selected" : "") +
            '" style="--accent:' +
            f.color +
            '"><div class="portrait" style="background-image:url(art/' +
            f.id +
            '.webp)"></div><b>' +
            f.name +
            "</b>" +
            (n === 0 || (n === 1 && !tour)
              ? "<small>" + (n === 0 ? "P1" : mode === "versus" ? "P2" : "CPU") + "</small>"
              : "") +
            "</button>"
          );
        })
        .join("") +
      '</div><p class="details"><span style="color:' +
      h.color +
      '">' +
      h.ability +
      "</span> · " +
      h.tip +
      "</p>" +
      (tour
        ? '<p class="hint">Tři soupeři ve třech arénách · Každý zápas na dvě vítězná kola</p>'
        : '<div class="arenas">' +
          stages
            .map(
              ([id, name], i) =>
                '<button aria-pressed="' +
                (arena === i) +
                '" data-act="arena:' +
                i +
                '" class="' +
                (arena === i ? "selected" : "") +
                '" style="background-image:url(art/' +
                id +
                '.webp)"><b>' +
                name +
                "</b></button>",
            )
            .join("") +
          "</div>") +
      (tour || mode === "solo" ? tabs("level", ["Lehká", "Normální", "Těžká"], level) : "") +
      '<div class="row">' +
      btn("fight", tour ? "Začít turnaj" : "Do arény", "paint") +
      "</div>",
  );
}
async function start(reset = true) {
  if (reset) {
    stage = 0;
    route = heroes.map((_, i) => i).filter((i) => i !== ids[0]);
  }
  show("loading", "<h2>Načítání arény</h2>");
  const loaded = await ready;
  if (screen !== "loading") return;
  if (!loaded) {
    show("error", "<h2>Aréna se nenačetla</h2>" + btn("reload", "Načíst znovu"));
    return;
  }
  const tour = mode === "arcade";
  match = new Duel(
    tour ? [ids[0], route[stage]] : ids,
    mode,
    tour ? stage : arena,
    tour ? level * 0.8 + stage * 0.2 : level,
    effect,
  );
  sparks = [];
  ghosts = [];
  tagTime = glint = shake = beat = 0;
  show("game");
  tone(110, 38, 0.85, 0.7);
}
function pause() {
  if (screen === "pause") {
    show("game");
    return;
  }
  if (screen !== "game" && screen !== "guide") return;
  show(
    "pause",
    "<small>" +
      stages[match.arena][1] +
      '</small><h2>Pauza</h2><div class="row">' +
      btn("resume", "Pokračovat", "paint") +
      '</div><div class="row">' +
      btn("again", "Restart zápasu") +
      btn("guide", "Ovládání") +
      btn("sound", muted ? "Zapnout zvuk" : "Vypnout zvuk") +
      btn("home", "Hlavní menu") +
      "</div>",
  );
}
function result() {
  const win = match.winner === 0,
    tour = mode === "arcade",
    more = tour && win && stage < 2;
  const title =
    tour && win && !more
      ? "Vítěz turnaje"
      : mode === "versus"
        ? "Vyhrává " + heroes[ids[match.winner]].name
        : win
          ? "Vítězství"
          : "Porážka";
  show(
    "result",
    "<small>" +
      modes[mode] +
      (tour ? " · " + (stage + 1) + " / 3" : "") +
      "</small><h2>" +
      title +
      "</h2><h3>" +
      heroes[match.players[0].id].name +
      "　" +
      match.players[0].wins +
      " : " +
      match.players[1].wins +
      "　" +
      heroes[match.players[1].id].name +
      '</h3><div class="row">' +
      (more
        ? btn("next", "Další duel · " + heroes[route[stage + 1]].name, "paint")
        : tour && win
          ? btn("fight", "Nový turnaj", "paint")
          : btn("again", "Odveta", "paint")) +
      '</div><div class="row">' +
      btn("select", "Výběr bojovníků") +
      btn("home", "Hlavní menu") +
      "</div>",
  );
}
function back() {
  if (screen === "guide" && match) pause();
  else if (["game", "pause"].includes(screen)) pause();
  else menu();
}
$("pause").onclick = pause;
$("guide").onclick = guide;
$("compare").onclick = compare;
$("start-btn").onclick = select;
$("panel").onclick = (e) => {
  const value = e.target.closest("[data-act]")?.dataset.act;
  if (!value) return;
  const [action, v] = value.split(":"),
    i = Number(v);
  switch (action) {
    case "mode":
      mode = v;
      pick = 0;
      break;
    case "pick":
      pick = i;
      break;
    case "hero":
      if (ids[1 - pick] === i) ids.reverse();
      else ids[pick] = i;
      break;
    case "arena":
      arena = i;
      break;
    case "level":
      level = i;
      break;
    case "fight":
      return start();
    case "next":
      stage++;
      return start(false);
    case "again":
      return start(false);
    case "guide":
      return guide();
    case "sound":
      mute();
      return pauseMenu();
    case "resume":
      return pause();
    case "back":
      return back();
    case "home":
      return menu();
    case "reload":
      return location.reload();
    case "select":
      pick = 0;
      break;
  }
  select();
};
function pauseMenu() {
  screen = "game";
  pause();
}
function down(code) {
  if (!held.has(code)) pressed.add(code);
  held.add(code);
}
document.addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.altKey || e.metaKey) return;
  unlock();
  if (e.code === "KeyF" || e.code === "KeyM" || e.code === "Escape" || e.code === "KeyP") {
    if (e.repeat) return;
    if (e.code === "KeyF") fullscreen();
    if (e.code === "KeyM") mute();
    if (e.code === "Escape" || (e.code === "KeyP" && ["game", "pause"].includes(screen))) back();
    return;
  }
  if (screen !== "game") {
    if (e.code === "Enter" && !e.repeat && document.activeElement === document.body) {
      e.preventDefault();
      if (screen === "home") select();
      else $("panel").querySelector(".paint")?.click();
    }
    return;
  }
  if (e.code === "Tab") return;
  e.preventDefault();
  if (!e.repeat) down(e.code);
});
document.addEventListener("keyup", (e) => held.delete(e.code));
window.addEventListener("blur", () => {
  clear();
  if (screen === "game") pause();
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden && screen === "game") pause();
});
document.addEventListener("pointerdown", (e) => {
  unlock();
  if (e.target.closest("button") && screen !== "game") tone(390, 190, 0.11, 0.14, "triangle");
});
for (const el of $("touch").querySelectorAll("button")) {
  el.onpointerdown = (e) => {
    e.preventDefault();
    el.setPointerCapture(e.pointerId);
    down(el.dataset.key);
  };
  el.onlostpointercapture = () => held.delete(el.dataset.key);
  el.oncontextmenu = (e) => e.preventDefault();
}
function inputs(second) {
  const keys = second
    ? [
        ["ArrowLeft"],
        ["ArrowRight"],
        ["ArrowUp"],
        ["ArrowDown"],
        ["Digit1", "Numpad1"],
        ["Digit2", "Numpad2"],
        ["Digit3", "Numpad3"],
      ]
    : ["A", "D", "W", "S", "J", "K", "L"].map((c, i) => [
        "Key" + c,
        ...(mode === "versus"
          ? []
          : [["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Space", "KeyQ", "KeyB"][i]]),
      ]);
  const get = (i, t = held) => keys[i].some((k) => t.has(k));
  return {
    axis: Number(get(1)) - Number(get(0)),
    tap: Number(get(1, pressed)) - Number(get(0, pressed)),
    jump: get(2, pressed),
    guard: get(3),
    attack: get(6, pressed) ? "special" : get(5, pressed) ? "kick" : get(4, pressed) ? "punch" : "",
  };
}

// Source rectangles with individual pivots at the supporting foot or pelvis.
const frames = [
  [0, 0, 350, 358, 172, 353],
  [365, 0, 342, 358, 172, 353],
  [720, 0, 334, 358, 182, 353],
  [1082, 0, 366, 306, 182, 263],
  [0, 362, 342, 351, 173, 342],
  [348, 361, 376, 352, 175, 343],
  [733, 360, 301, 354, 143, 345],
  [1070, 359, 378, 350, 146, 345],
  [0, 724, 341, 362, 163, 345],
  [344, 724, 318, 362, 181, 345],
  [642, 978, 442, 108, 222, 96],
  [1085, 710, 363, 376, 176, 360],
];
function particle(x, y, color, n, dir = 0) {
  for (let i = 0; i < n; i++) {
    const angle = Math.random() * 6.28,
      speed = Math.random() * 17;
    sparks.push({
      x,
      y,
      vx: Math.cos(angle) * speed + dir * 6,
      vy: Math.sin(angle) * speed - 4,
      life: 8 + Math.random() * 18,
      color: i % 3 ? color : "#fff9da",
    });
  }
}
function banner(text) {
  tag = text;
  tagTime = 44;
}
function effect(kind, p, data) {
  const c = p && heroes[p.id].color;
  switch (kind) {
    case "jump":
    case "land":
      particle(p.x, ground - 6, "#fbd9a7", 6);
      if (kind === "land") sample("land");
      else tone(100, 300, 0.13, 0.08);
      break;
    case "swing":
      tone(300, 42, 0.16, 0.17, "triangle");
      if (p.move === heroes[p.id].id) {
        tone(65, 480, 0.3, 0.22, "triangle");
        banner(heroes[p.id].ability);
      }
      break;
    case "warp":
    case "fire":
    case "quake":
      particle(p.x, p.y - 140, c, 34);
      tone(300, 25, 0.5, 0.5, "triangle");
      if (kind === "quake") shake = 10;
      break;
    case "parry":
    case "block":
    case "hit": {
      const { attacker: a, name } = data,
        hit = kind === "hit",
        light = name === "punch",
        color = hit ? heroes[a.id].color : "#80eaff";
      particle(p.x - a.dir * 48, p.y - (p.guard ? 125 : 191), color, hit ? 43 : 24, a.dir);
      shake = hit ? (light ? 6 : 11) : 4;
      glint = hit ? 4 : 2;
      tone(hit ? 135 : 480, hit ? 28 : 140, 0.25, 0.5);
      sample(!hit ? "block" : light ? "hit-light-a" : "hit-heavy-b");
      if (kind === "parry") {
        banner("Odraženo");
        tone(1100, 900, 0.5);
      }
      break;
    }
    case "empty":
      banner("Málo energie");
      break;
    case "bell":
      tone(680, 670, 0.85);
      tone(1360, 1350, 0.72, 0.08);
      break;
    case "finish":
      tone(100, 18, 1, 0.65);
      tone(220, 32, 1.3, 0.28, "triangle", 0.1);
      break;
  }
}
function frame(p) {
  if (match.phase === "outro" || match.phase === "done") {
    if (match.winner === -1) return 0;
    if (match.winner === p.side) return match.wait > 107 ? 0 : 11;
    return match.wait > 106 ? 9 : 10;
  }
  if (p.stun) return 9;
  if (p.dash) return p.dash > 2 ? 3 : 2;
  if (p.guard || p.block) return 2;
  const a = p.age;
  switch (p.move) {
    case "punch":
      return a < 5 ? 4 : a < 15 ? 5 : 1;
    case "kick":
      return a < 5 ? 4 : a < 12 ? 6 : a < 24 ? 7 : a < 30 ? 6 : 0;
    case "air":
      return a < 5 ? 3 : a < 18 ? 7 : 3;
    case "oni":
      return a < 8 ? 2 : a < 16 ? 4 : a < 33 ? 8 : 1;
    case "kuro":
      return a < 11 ? 2 : a < 19 ? 4 : a < 34 ? 5 : 1;
    case "rei":
      return a < 6 ? 2 : a < 10 ? 3 : a < 28 ? 5 : 1;
    case "tora":
      return a < 13 ? 11 : a < 22 ? 4 : a < 37 ? 8 : 2;
  }
  if (p.y < ground) return p.vy < -13 ? 6 : 3;
  return p.walking ? [0, 1, 6, 1][Math.floor(match.tick / 5) % 4] : 0;
}
function glow(x, y, r, color, strength = 1) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, color + "00");
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha *= strength;
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  ctx.restore();
}
function orb(x, y, c, dir) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(dir, 1);
  glow(0, 0, 90, c, 0.85);
  for (let i = 0; i < 14; i++) {
    ctx.fillStyle = i % 2 ? c : "#ffeda5";
    ctx.globalAlpha = 0.72;
    const h = Math.sin(clock * 0.22 + i * 12) * 34;
    ctx.beginPath();
    ctx.moveTo(-20, h - 6);
    ctx.lineTo(-115 + 52 * Math.cos(clock * 0.37 + i * 3), h * 0.6);
    ctx.lineTo(9, h + 8);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = "#fffbe0";
  ctx.beginPath();
  ctx.arc(0, 0, 30, 0, 7);
  ctx.fill();
  ctx.restore();
}
function drawFighter(p, trail = false) {
  const h = heroes[p.id],
    i = trail ? p.sprite : frame(p),
    [x, y, w, height, pivot, foot] = frames[i];
  const wave = Math.sin((match.tick + p.side * 28) * 0.105);
  const end = match.phase === "outro" || match.phase === "done";
  const fall = end && match.winner >= 0 && match.winner !== p.side;
  const floor = end ? ground : p.y;
  const rise = fall && i === 9 ? Math.sin(((132 - match.wait) * Math.PI) / 27) * 77 : 0;
  const stride = p.walking && !p.move && !p.stun ? Math.abs(Math.sin(match.tick * 0.157)) * 9 : 0;
  const scale = [0.89, 0.83, 0.98, 0.89][p.id];
  ctx.save();
  ctx.translate(p.x, floor - rise - stride);
  ctx.scale(p.dir, 1);
  if (i === 9 && fall) ctx.rotate(-0.021 * (132 - match.wait));
  if (!end && !trail) {
    if (p.move === h.id) {
      glow(0, -153, 222, h.color, 0.56);
      if (p.move === "kuro" && p.age > 7 && p.age < 15) ctx.globalAlpha = 0.32;
      if (p.move === "tora" && p.age >= 23) {
        ctx.save();
        ctx.scale(1, 0.21);
        ctx.strokeStyle = h.color;
        ctx.lineWidth = 20;
        ctx.beginPath();
        ctx.arc(0, 0, Math.min(650, (p.age - 22) * 81), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
        for (let n = 0; n < 6; n++) glow(60 + n * 105, -18, 84, h.color, 0.5);
      }
    }
    if (p.guard || p.block) {
      ctx.strokeStyle = p.block ? "#ffffff" : "#82eaff9c";
      ctx.lineWidth = p.block ? 9 : 3;
      ctx.beginPath();
      ctx.arc(-25, -109, 155, -0.8, 0.77);
      ctx.stroke();
      glow(109, -127, 83, "#59d9ff", 0.36);
    }
    if ([5, 7, 8].includes(i)) {
      const angle = i === 7 ? -0.37 : -0.09;
      ctx.save();
      ctx.translate(15, -139);
      ctx.rotate(angle);
      for (let j = 0; j < 4; j++) {
        ctx.strokeStyle = j === 1 ? "#ffedcc" : h.color;
        ctx.lineWidth = 3 + j * 2;
        ctx.globalAlpha = 0.77 - j * 0.11;
        ctx.beginPath();
        ctx.moveTo(-122, 20 + j * 7);
        ctx.quadraticCurveTo(22, -96 + j * 10, 175 + j * 3, -37 + j * 4);
        ctx.stroke();
      }
      ctx.restore();
    }
  }
  if (trail) {
    ctx.globalAlpha = p.life * 0.037;
    ctx.globalCompositeOperation = "lighter";
  }
  if (i === 0 && !end) ctx.scale(1, 1 + wave * 0.012);
  if (i === 10) ctx.translate(0, -4);
  const off = i === 5 ? 24 : i === 7 ? 16 : i === 8 ? 22 : 0;
  ctx.save();
  // Trim neighbouring cells on the irregular last row.
  if (i === 9 || i === 10) {
    ctx.beginPath();
    if (i === 9) ctx.rect(-pivot * scale, -foot * scale, 303 * scale, height * scale);
    else ctx.rect((p.id === 3 ? 4 : 18) * scale - pivot * scale, -foot * scale, 420 * scale, height * scale);
    ctx.clip();
  }
  ctx.drawImage(art[h.id], x, y, w, height, off - pivot * scale, -foot * scale, w * scale, height * scale);
  ctx.restore();
  if (!end && !trail && p.flash > 0) glow(0, -180, 160, "#fff4d8", p.flash / 7);
  if (!end && !trail && p.move === h.id && p.age < moves[p.move].wind)
    glow(64, -176, 52 + Math.sin(clock) * 12, h.color);
  ctx.restore();
}
function label(t, x, y, size, color = "#fff4dd", align = "center", italic = false) {
  ctx.save();
  ctx.textAlign = align;
  ctx.fillStyle = color;
  ctx.font = (italic ? "italic " : "") + "700 " + size + "px Barlow, sans-serif";
  ctx.shadowColor = "#0b0608";
  ctx.shadowBlur = 6;
  ctx.shadowOffsetY = 3;
  ctx.fillText(String(t).toUpperCase(), x, y);
  ctx.restore();
}
function bar(x, y, w, h, color, ratio = 1) {
  if (ratio <= 0) return;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + w * ratio, y);
  ctx.lineTo(x + w * ratio - h * 0.36, y + h);
  ctx.lineTo(x - h * 0.36, y + h);
  ctx.fill();
}
function hud() {
  const g = ctx.createLinearGradient(0, 0, 0, 177);
  g.addColorStop(0, "#090509ea");
  g.addColorStop(1, "#09050900");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1280, 177);
  for (const p of match.players) {
    const h = heroes[p.id],
      right = p.side,
      side = right ? "right" : "left";
    ctx.save();
    if (right) {
      ctx.translate(1280, 0);
      ctx.scale(-1, 1);
    }
    bar(52, 53, 519, 27, "#ffddb2");
    bar(54, 55, 515, 23, "#250f15");
    bar(54, 55, 515, 23, "#ae2023", p.lag / 100);
    bar(54, 55, 515, 23, h.color, p.hp / 100);
    bar(54, 55, 515, 5, "#ffffff77", p.hp / 100);
    for (let n = 0; n < 2; n++) {
      bar(47 + n * 117, 88, 111, 10, "#190e15");
      bar(
        47 + n * 117,
        88,
        111,
        10,
        p.meter >= 50 ? "#fff0c2" : "#ffad31",
        clamp((p.meter - n * 50) / 50, 0, 1),
      );
      ctx.save();
      ctx.translate(556 - n * 27, 34);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = p.wins > n ? "#ffd468" : "#130912";
      ctx.fillRect(-7, -7, 14, 14);
      ctx.strokeStyle = "#ffe6ac";
      ctx.strokeRect(-7, -7, 14, 14);
      ctx.restore();
    }
    ctx.restore();
    label(h.name, right ? 1230 : 50, 45, 36, "#fff7e2", side, true);
    label(!right ? "P1" : mode === "versus" ? "P2" : "CPU", right ? 1130 : 150, 44, 21, h.color, side);
    if (p.combo > 1) label(p.combo + "× KOMBO", right ? 1220 : 60, 208, 53, "#ffefcc", side, true);
  }
  label(mode === "practice" ? "∞" : Math.ceil(match.time / 60), 640, 76, 76);
  label("Kolo " + match.round, 640, 104, 22);
  if (mode === "arcade") label("Turnaj   " + (stage + 1) + " / 3", 640, 696, 23);
  if (tagTime > 0 && match.phase === "fight") label(tag, 640, 167, 35, "#fff6dc", "center", true);
  const intro = match.phase === "intro",
    out = match.phase === "outro";
  if (intro || out || match.tick < 124) {
    const line = intro
      ? stages[match.arena][1]
      : out
        ? match.winner === -1
          ? "Remíza"
          : match.time
            ? "K.O."
            : "Čas"
        : "Boj!";
    ctx.save();
    ctx.translate(640, 313);
    const k = intro ? 0.84 : out ? 1.3 : 1.04;
    ctx.scale(k, k);
    ctx.rotate(-0.045);
    bar(-276, -66, 556, 116, "#10080cec");
    bar(-269, 40, 523, 8, "#ef2a17");
    label(line, 0, 20, intro ? 67 : 88, "#fff4da", "center", true);
    if (intro) label("Kolo " + match.round, 0, -80, 42);
    if (out && match.winner !== -1)
      label("Vyhrává " + heroes[match.players[match.winner].id].name, 0, 95, 34);
    ctx.restore();
  }
}
function embers(w, h, scene) {
  if (reduced) return;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  const snow = scene === 1;
  for (let i = 0; i < 112; i++) {
    const speed = 0.4 + (i % 13) * 0.11;
    const x = (((i * 347 + clock * speed * 0.55 + 24 * Math.sin(clock * 0.012 + i)) % 1280) * w) / 1280;
    const y = (((i * 211 + clock * speed) % 720) * h) / 720;
    ctx.globalAlpha = 0.26 + 0.23 * Math.sin(clock * 0.05 + i);
    ctx.fillStyle = snow ? "#d2ffff" : scene === 2 ? "#f298ff" : i % 3 ? "#ff6523" : "#ffd261";
    ctx.beginPath();
    ctx.ellipse(x, snow ? y : h - y, 1 + (i % 3), snow ? 2 : 1 + (i % 6), 0.54, 0, 7);
    ctx.fill();
  }
  ctx.restore();
}
function draw() {
  ctx.clearRect(0, 0, 1280, 720);
  if (!match) {
    embers(1280, 720, 0);
    return;
  }
  const [a, b] = match.players;
  ctx.save();
  const zoom =
    1 + clamp((560 - Math.abs(a.x - b.x)) * 0.00033, 0, 0.12) + (match.phase === "outro" ? 0.055 : 0);
  const delta = reduced ? 0 : shake;
  ctx.translate(
    640 - clamp((a.x + b.x) / 2, 640 / zoom, 1280 - 640 / zoom) * zoom + delta * Math.sin(clock * 4),
    570 * (1 - zoom) + delta * Math.sin(clock * 7),
  );
  ctx.scale(zoom, zoom);
  ctx.drawImage(art[stages[match.arena][0]], -4, -4, 1288, 728);
  embers(1280, 720, match.arena);
  for (const p of match.players) {
    ctx.save();
    ctx.translate(p.x, ground);
    ctx.scale(1, 0.15);
    ctx.fillStyle = "#06030ac4";
    ctx.beginPath();
    ctx.arc(0, 0, p.y < ground ? 83 : 143, 0, 7);
    ctx.fill();
    ctx.restore();
  }
  for (const v of ghosts) drawFighter(v, true);
  if (a.move) {
    drawFighter(b);
    drawFighter(a);
  } else {
    drawFighter(a);
    drawFighter(b);
  }
  for (const s of match.shots) orb(s.x, s.y, "#ff6528", Math.sign(s.vx));
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  for (const s of sparks) {
    ctx.globalAlpha = clamp(s.life / 11, 0, 1);
    ctx.strokeStyle = s.color;
    ctx.lineWidth = 2 + s.life / 9;
    ctx.beginPath();
    ctx.moveTo(s.x, s.y);
    ctx.lineTo(s.x - s.vx * 1.6, s.y - s.vy * 1.6);
    ctx.stroke();
  }
  ctx.restore();
  ctx.restore();
  if (glint && !reduced) {
    ctx.fillStyle = "rgba(255,230,200," + glint * 0.038 + ")";
    ctx.fillRect(0, 0, 1280, 720);
  }
  hud();
}
function tick() {
  if (screen !== "game" && screen !== "home") return;
  clock++;
  if (!match) return;
  shake *= 0.82;
  glint = Math.max(0, glint - 1);
  tagTime--;
  sparks = sparks.filter((s) => {
    s.x += s.vx;
    s.y += s.vy;
    s.vy += 0.72;
    s.vx *= 0.93;
    return --s.life > 0;
  });
  ghosts = ghosts.filter((g) => --g.life > 0);
  if (!match.freeze && match.tick % 2 === 0 && match.phase === "fight") {
    for (const p of match.players)
      if (
        p.dash ||
        p.move === "rei" ||
        p.move === "kuro" ||
        p.y < ground ||
        (p.move && p.age === moves[p.move].wind)
      )
        ghosts.push({ ...p, sprite: frame(p), life: 7 });
  }
  match.step([inputs(false), inputs(true)]);
  pressed.clear();
  music();
  if (match.phase === "done") result();
}
let last = performance.now(),
  acc = 0;
function loop(now) {
  if (!manual) {
    acc += Math.min(100, now - last);
    last = now;
    let changed = false;
    while (acc >= 1000 / 60) {
      tick();
      acc -= 1000 / 60;
      changed = true;
    }
    if (changed && (screen === "game" || screen === "home" || screen === "result")) draw();
  }
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
if (location.hash === "#hrat") select();
window.advanceTime = (ms) => {
  manual = true;
  for (let i = 0; i < Math.round(ms * 0.06); i++) tick();
  draw();
};
window.render_game_to_text = () =>
  JSON.stringify({
    screen,
    mode,
    stage: stage + 1,
    level,
    ids,
    phase: match?.phase,
    round: match?.round,
    timer: match && Math.ceil(match.time / 60),
    arena: match && stages[match.arena][1],
    coordinates: "1280x720, origin top left, +x right, +y down, floor 622",
    muted,
    fighters: match?.players.map((p) => ({ ...p, name: heroes[p.id].name, frame: frame(p) })),
    projectiles: match?.shots,
  });
