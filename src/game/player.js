"use strict";

/* The player: running (relative to the camera), sliding, jumping, and staying inside the arena. */

function movePlayer(s, dt) {
  const p = s.player;

  // Player Movement Vector (Camera-relative)
  let ix = inputState.joyX;
  let iz = inputState.joyY;
  if (keys.KeyW || keys.ArrowUp) iz -= 1;
  if (keys.KeyS || keys.ArrowDown) iz += 1;
  if (keys.KeyA || keys.ArrowLeft) ix -= 1;
  if (keys.KeyD || keys.ArrowRight) ix += 1;
  const ilen = Math.hypot(ix, iz);
  if (ilen > 1) { ix /= ilen; iz /= ilen; }

  // Forward along (-sin(camYaw), -cos(camYaw)); right along (cos(camYaw), -sin(camYaw))
  const fwdX = -Math.sin(camYaw), fwdZ = -Math.cos(camYaw);
  const rgtX =  Math.cos(camYaw), rgtZ = -Math.sin(camYaw);
  const moveX = fwdX * (-iz) + rgtX * ix;
  const moveZ = fwdZ * (-iz) + rgtZ * ix;
  const hasMove = ilen > 0.08;

  // Slide / Slope-Slide trigger
  const wantSlide = inputState.slideHeld || keys.ShiftLeft || keys.ShiftRight || keys.KeyC;
  if (wantSlide && !p.sliding && p.slideCd <= 0 && p.grounded) {
    p.sliding = true;
    p.slideTime = 0.45;
    p.slideCd = 1.05;
    const dx = hasMove ? moveX : Math.sin(p.yaw);
    const dz = hasMove ? moveZ : Math.cos(p.yaw);
    const dl = Math.hypot(dx, dz) || 1;
    p.slideDx = dx / dl;
    p.slideDz = dz / dl;
    sfx.slide();
    playEffect("dust", p.x, p.y, p.z);
  }

  const groundY = terrainHeight(p.x, p.z);
  const nrm = terrainNormal(p.x, p.z);
  const slopeSteep = Math.hypot(nrm[0], nrm[2]);

  if (p.sliding) {
    p.slideTime -= dt;
    // Downhill boost along terrain normal XZ
    const downBoost = p.grounded ? clamp((nrm[0] * p.slideDx + nrm[2] * p.slideDz) * 18, 0, 14) : 0;
    const slideSpd = s.stats.moveSpeed * (1.42 + downBoost * 0.05) * s.stats.slideMult;
    p.vx = lerp(p.vx, p.slideDx * slideSpd, Math.min(1, dt * 10));
    p.vz = lerp(p.vz, p.slideDz * slideSpd, Math.min(1, dt * 10));
    p.squashY = lerp(p.squashY, 0.64, dt * 18);
    // Keep sliding if going strongly downhill
    const downhillKeep = p.grounded && slopeSteep > 0.22 && (nrm[0]*p.slideDx + nrm[2]*p.slideDz) > 0.14;
    if (s.stats.slideFire && Math.random() < dt * 14) {
      s.slideFireTimer -= dt;
      addHazard({ kind: "firepatch", x: p.x, y: groundY + 0.08, z: p.z, r: 2.0, life: 1.4, maxLife: 1.4, tick: 0.25 });
    }
    if (p.slideTime <= 0 && !(wantSlide && downhillKeep)) p.sliding = false;
  } else {
    p.squashY = lerp(p.squashY, 1.0, dt * 14);
    const targetVx = moveX * s.stats.moveSpeed;
    const targetVz = moveZ * s.stats.moveSpeed;
    const accel = p.grounded ? 14 : 4.2; // preserves bunny-hop slide momentum in air!
    p.vx = lerp(p.vx, hasMove ? targetVx : (p.grounded ? 0 : p.vx * 0.99), Math.min(1, accel * dt));
    p.vz = lerp(p.vz, hasMove ? targetVz : (p.grounded ? 0 : p.vz * 0.99), Math.min(1, accel * dt));
  }

  // Smooth facing
  if (Math.hypot(p.vx, p.vz) > 0.6) {
    const tgtYaw = Math.atan2(p.vx, p.vz);
    p.yaw += angDiff(p.yaw, tgtYaw) * Math.min(1, dt * 14);
    if (p.grounded && !p.sliding) p.walkPhase += dt * Math.hypot(p.vx, p.vz) * 1.15;
  }

  // Jump input (queued)
  if (inputState.jumpQueue > 0) {
    inputState.jumpQueue = Math.max(0, inputState.jumpQueue - dt);
    if (p.grounded || p.coyote > 0 || p.jumpsLeft > 0) {
      const firstJump = p.grounded || p.coyote > 0;
      p.vy = s.stats.jumpPower * (firstJump ? 1.0 : 0.94);
      p.grounded = false;
      p.coyote = 0;
      if (firstJump) p.jumpsLeft = Math.max(0, s.stats.maxJumps - 1);
      else { p.jumpsLeft--; playEffect("airJump", p.x, p.y + 0.1, p.z); }
      p.sliding = false;
      p.squashY = 1.24;
      inputState.jumpQueue = 0;
      sfx.jump();
    }
  }

  // Integrate player position
  p.x += p.vx * dt;
  p.z += p.vz * dt;
  p.vy -= 34 * dt;
  p.y += p.vy * dt;

  // Prop circle collisions
  for (let i = 0; i < s.props.length; i++) {
    const pr = s.props[i];
    const dx = p.x - pr.x, dz = p.z - pr.z;
    const minD = p.radius + pr.r;
    const d = Math.hypot(dx, dz);
    if (d < minD && d > 0.001) {
      const push = minD - d;
      p.x += (dx / d) * push;
      p.z += (dz / d) * push;
    }
  }

  // Arena outer rim clamp
  const prR = Math.hypot(p.x, p.z);
  if (prR > ARENA_RADIUS - 1.5) {
    p.x = (p.x / prR) * (ARENA_RADIUS - 1.5);
    p.z = (p.z / prR) * (ARENA_RADIUS - 1.5);
  }
  // The boss fight has its own, smaller circle
  if (s.mainBossSummoned && !s.mainBossDefeated) {
    const bdx = p.x - PORTAL_X, bdz = p.z - PORTAL_Z;
    const bd = Math.hypot(bdx, bdz);
    if (bd > BOSS_ARENA_R - 1.0) {
      p.x = PORTAL_X + (bdx / bd) * (BOSS_ARENA_R - 1.0);
      p.z = PORTAL_Z + (bdz / bd) * (BOSS_ARENA_R - 1.0);
    }
  }

  // Grounding
  const newGY = terrainHeight(p.x, p.z);
  if (p.y <= newGY) {
    if (!p.grounded && p.vy < -10) { p.squashY = 0.78; playEffect("dust", p.x, newGY, p.z); }
    p.y = newGY;
    p.vy = 0;
    p.grounded = true;
    p.coyote = 0.12;
    p.jumpsLeft = s.stats.maxJumps;
  } else {
    p.grounded = false;
    p.coyote = Math.max(0, p.coyote - dt);
  }
  // The camera follows him, so the whole picture would be gone
  if (!Number.isFinite(p.x + p.y + p.z)) throw new Error(`The place of the hero is not a number: ${p.x}, ${p.y}, ${p.z}`);
}
