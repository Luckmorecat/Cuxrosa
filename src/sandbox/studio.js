"use strict";

/* The model viewer: every hero, foe, boss, prop and other model of the game, one at a time, drawn by the game's own
   renderer as a real hero, foe or prop. Its ground is a flat map, on which a run can be started, too. */
{
  const GROUNDS = {
    grass: ["#4ea84e", "#58b052"], stone: ["#b9ad8c", "#c6b894"], dark: ["#2b3442", "#333d4d"], light: ["#dfe5ec", "#eef2f6"],
  };
  const { day, swarm, boss } = MAPS[DEFAULT_RUN.map].themes;
  const plain = (sky) => ({ ...day, sky: hexToRgb(sky), skyTop: hexToRgb(sky), cloudColor: hexToRgb(sky) });
  const SKIES = { day, swarm, boss, dark: plain("#141a24"), light: plain("#dde6ef") };
  let ground = GROUNDS.grass;

  defineMap({
    ...MAPS[DEFAULT_RUN.map], // times, foes and bosses
    id: "studio", name: "Studio", label: "STUDIO", place: "studio", intro: "Flat ground for looking at things",
    // Large, with the portal hidden in the fog
    radius: 150, spawn: { x: 0, z: 0 }, portal: { x: 0, z: -130, arena: 28 }, fog: [80, 122],
    height: () => 0,
    // Tiles, so that turning and moving show
    groundColor: () => ground[0],
    path: { color: "#ffffff", edge: "#ffffff", amount: (x, y, z) => (Math.floor(x / 4) + Math.floor(z / 4)) & 1 }, // see dress()
    rock: undefined, patches: 0, grass: false,
    shrines: { angles: [], jitter: 0, dist: [20, 30] }, props: [],
    pots: { count: 0, dist: [10, 60], clear: 1 }, chests: { count: 0, dist: [10, 60], clear: 1 },
  });

  MAPS.studio.path.color = MAPS.studio.path.edge = hexToRgb(ground[1]);

  function dress(groundName, skyName) {
    const map = MAPS.studio;
    map.themes = { ...map.themes, day: SKIES[skyName] || day };
    const wanted = GROUNDS[groundName] || GROUNDS.grass;
    if (ground === wanted) return;
    ground = wanted;
    map.path.color = map.path.edge = hexToRgb(ground[1]);
    if (MAP === map) rebuildTerrain();
  }

  /* ---------- What can be shown ----------
     Models that belong to no definition (gems, chests...) are shown as a prop. */
  const used = new Set([HEROES, FOE_DEFS, BOSS_DEFS, PROPS].flatMap((table) => Object.values(table).map((def) => def.mesh)));
  const LOOSE = "model:";
  for (const mesh in MODEL_BUILDERS) if (!used.has(mesh)) defineProp({ id: LOOSE + mesh, mesh, radius: () => 1 });

  const readable = (id) => { // clayPot: Clay pot
    const text = id.replace(/([A-Z])/g, " $1").replace(/-/g, " ").toLowerCase();
    return text[0].toUpperCase() + text.slice(1);
  };
  const entry = (kind, group, id, def) => ({ kind, group, id, name: def.name || readable(id), def });
  const isLoose = (def) => def.id.startsWith(LOOSE), props = Object.values(PROPS);
  const MODELS = [
    ...Object.values(HEROES).map((def) => entry("hero", "Heroes", def.id, def)),
    ...Object.values(FOE_DEFS).map((def) => entry("foe", "Foes", def.id, def)),
    ...Object.values(BOSS_DEFS).map((def) => entry("boss", "Bosses", def.id, def)),
    ...props.filter((def) => !isLoose(def)).map((def) => entry("prop", "Props", def.id, def)),
    ...props.filter(isLoose).map((def) => entry("model", "Other models", def.mesh, def)),
  ];

  /* ---------- Poses ----------
     set(o, t, dt) brings the state of the hero (o = G.player) or foe into what the renderer sees during a run. A new
     animation needs one entry here. `kinds`: who can do it. */
  const loop = (t, seconds) => (t % seconds) / seconds; // 0 to 1, again and again
  const walk = (o, speed) => { o.vx = Math.sin(o.yaw) * speed; o.vz = Math.cos(o.yaw) * speed; };
  const POSES = {
    idle: { title: "Idle", kinds: ["hero", "foe", "boss", "prop", "model"], set() {} },
    walk: {
      title: "Walk", kinds: ["hero", "foe", "boss"],
      set(o, t, dt) {
        const speed = o.def ? o.speed : G.stats.moveSpeed;
        walk(o, speed);
        if (o.def) o.bob += dt * 4.5; else o.walkPhase += dt * speed * 1.15;
      },
    },
    jump: {
      title: "Jump", kinds: ["hero"], rise: 3.5, // the camera makes room for that much
      set(p, t) {
        const k = loop(t, 0.9);
        p.y = k * (1 - k) * 4 * this.rise; p.vy = 15 * (1 - 2 * k);
        p.grounded = false; p.squashY = lerp(1.24, 1, Math.min(1, k * 3));
      },
    },
    somersault: {
      title: "Second jump", kinds: ["hero"], rise: 3.5,
      set(p, t) {
        const k = loop(t, 0.9), high = (at) => at * (1 - at) * 4;
        p.y = 1.2 + high(k) * 2.3; p.vy = 15 * (1 - 2 * k); p.grounded = false;
        p.jumpsLeft = k < 0.08 ? 2 : 1; // the first one is over
      },
    },
    slide: { title: "Slide", kinds: ["hero"], set(p) { walk(p, G.stats.moveSpeed * 1.4); p.sliding = true; p.squashY = 0.64; } },
    fall: { title: "Has lost", kinds: ["hero"], set(p, t) { p.hp = loop(t, 1.8) < 0.15 ? 1 : 0; } },
    hurt: { title: "Hurt", kinds: ["hero", "foe", "boss"], set(o, t) { o.flash = Math.max(0, 0.17 - loop(t, 0.8)); } },
    soon: { title: "Attack is near", kinds: ["foe", "boss"], set(e, t) { e.atkCd = 0.55 * (1 - Math.min(1, loop(t, 1) * 1.4)) + 0.001; } },
    windup: {
      title: "Wind-up", kinds: ["foe", "boss"],
      set(e, t) { e.state = "windup"; e.windupTime = 0.8; e.stateTimer = 0.8 * (1 - loop(t, 0.8)); },
    },
    charge: {
      title: "Charge", kinds: ["foe", "boss"],
      set(e, t, dt) { e.state = "charge"; e.stateTimer = 0.5; walk(e, 24); e.bob += dt * 4.5; },
    },
    attack: {
      title: "Attack", kinds: ["hero", "foe", "boss"],
      set(o, t) {
        const left = 1 - loop(t, 0.8);
        if (o.def) o.atkCd = left; // it starts again: an attack
        else if (left > 0.75) G.slashes = [{ x: o.x, y: o.y + 1.15, z: o.z, yaw: o.yaw, range: 6.2, life: left * 0.8 - 0.6, maxLife: 0.2 }];
      },
    },
    rest: { title: "No pose", kinds: ["hero", "foe", "boss"], set() {} }, // the parts as they are attached, see changeGame() in main.js
    stunned: { title: "Stunned", kinds: ["main"], set(e) { e.state = "stunned"; e.stunTimer = 1; } },
    shield: { title: "Shield", kinds: ["main"], set(e) { e.state = "shielded"; e.shielded = true; } },
    rage: { title: "Last phase", kinds: ["main"], set(e, t, dt) { e.phase = e.def.phases.length + 1; e.bob += dt * 4.5; } },
  };
  const fits = (pose, m) => pose.kinds.includes(m.kind) || (m.kind === "boss" && m.def.role === "main" && pose.kinds.includes("main"));

  const FAR = 140; // hidden in the fog
  let shown = null, body = null, time = 0, yaw = 0, lastPose = null;

  Sandbox.viewer = {
    MODELS, POSES, GROUNDS: Object.keys(GROUNDS), SKIES: Object.keys(SKIES), dress,
    // By id. If a foe and a hero have the same one: "foe:id"
    find: (name) => MODELS.find((m) => m.id === name || `${m.kind}:${m.id}` === name),
    nameOf: (m) => MODELS.find((x) => x.id === m.id) === m ? m.id : `${m.kind}:${m.id}`,
    poses: (m) => Object.keys(POSES).filter((id) => fits(POSES[id], m)),
    get shown() { return shown; },

    // o: { elite, buddy, pose }. buddy: the hero stands beside it, to compare sizes
    stage(m, { elite, buddy, pose }, begin) {
      begin(1, { map: "studio", ...(m.kind === "hero" && { hero: m.id }) });
      G.spawnTimer = 1e6; G.weapons = {};
      const p = G.player, info = Sandbox.probe.model(m.def.mesh);
      const scale = (m.def.scale || 1) * (elite ? 1.25 : 1);
      const half = Math.max(info.max[0], -info.min[0], info.max[2], -info.min[2]) * scale, height = info.max[1] * scale;
      const low = Math.max(0, -info.min[1]); // gems and bananas have their middle at 0
      p.yaw = 0;
      if (m.kind === "hero") body = p;
      else {
        p.x = buddy ? half + 1.8 : 0; p.z = buddy ? 0 : FAR;
        if (m.kind === "foe") { spawnFoe(m.id, 0, 0, elite); body = G.enemies[0]; }
        else if (m.kind === "boss") body = addBoss(m.def, 0, 0, { phase: 1, shielded: false, stunTimer: 0 });
        else G.props.push(body = { kind: m.def.id, x: 0, y: low, z: 0, r: 1, sc: 1, ry: 0 });
      }
      shown = { ...m, info, half, height: height + low };
      time = 0; yaw = 0.5;
      const beside = buddy && m.kind !== "hero";
      // Some float, sway or jump
      const { hover } = m.def, over = hover ? hover.height + hover.sway : fits(POSES[pose], m) && POSES[pose].rise || 0;
      const top = Math.max(shown.height + over, beside ? 2.4 : 0.5) + (elite ? 1.6 : 0.3);
      return { focus: { x: beside ? 1.2 : 0, y: (shown.height + over) * 0.5, z: 0 }, room: { half: half + (beside ? 2.4 : 1), height: top } };
    },

    // One step of the turntable. o: { pose, turn, flash, slowed }
    update(dt, o) {
      time += dt;
      if (o.turn) yaw += dt * 0.7;
      if (shown.kind === "prop" || shown.kind === "model") { body.ry = yaw; return; }
      Object.assign(body, { yaw, vx: 0, vz: 0, vy: 0, y: 0, flash: 0, squashY: 1, grounded: true, sliding: false });
      G.slashes = [];
      if (body.def) {
        Object.assign(body, { state: "chase", stateTimer: 0, shielded: false, phase: 1, slowTimer: o.slowed ? 1 : 0 });
        if (body.def.hover) body.y = body.def.hover.height;
      } else body.hp = 1;
      if (o.pose !== lastPose) forgetPoses(); // so that a new one shows at once, in a pause, too
      lastPose = o.pose;
      const pose = POSES[o.pose];
      if (pose && fits(pose, shown)) pose.set(body, time, dt);
      if (o.flash) body.flash = 0.12 * (1 - loop(time, 0.5)); // hit twice a second
    },

    // A scale in units beside the model
    drawRuler(ctx, project) {
      const side = shown.half + 0.6, x = -Math.cos(camYaw) * side, z = Math.sin(camYaw) * side;
      const step = shown.height > 6 ? 2 : shown.height > 1.6 ? 1 : 0.25, top = Math.ceil(shown.height / step - 0.01) * step;
      const mark = (h) => project(x, h, z);
      const a = mark(0), b = mark(top);
      if (!a.inFront || !b.inFront) return;
      ctx.strokeStyle = ctx.fillStyle = "#fff";
      ctx.lineWidth = 2;
      ctx.shadowColor = "#000"; ctx.shadowBlur = 4;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      ctx.font = "700 11px system-ui,sans-serif"; ctx.textAlign = "right"; ctx.textBaseline = "middle";
      for (let h = 0; h <= top + 0.01; h += step) {
        const m = mark(h);
        ctx.beginPath(); ctx.moveTo(m.x - 6, m.y); ctx.lineTo(m.x, m.y); ctx.stroke();
        ctx.fillText(String(h), m.x - 10, m.y);
      }
      ctx.shadowBlur = 0;
    },
  };
}
