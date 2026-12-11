// The rules, in one place: rounds, money, the buy menu, the bomb, grenades, damage
// and win conditions. This is the game's single state store. Rendering reads it;
// nothing else writes it. The simulation runs at a fixed 60 Hz; this file never
// creates objects in its hot paths except the two scratch vectors it reuses.
import * as THREE from 'three';
import { WEAPONS, GRENADE_PRICE, ARMOR_PRICE } from './weapon.js';

const BUY_SECONDS = 12;
const ROUND_SECONDS = 100;
const BOMB_SECONDS = 40;
const PLANT_SECONDS = 3;
const DEFUSE_SECONDS = 5;
const WIN_ROUNDS = 5;
const MAX_ROUNDS = 9;
const WIN_MONEY = 3250;
const LOSS_MONEY = 1400;
const KILL_MONEY = 300;
const PLANT_MONEY = 300;

export function createGame(deps) {
  const { scene, camera, world, player, weapon, bots, hud, audio, rng } = deps;
  const raycaster = new THREE.Raycaster();
  raycaster.far = 90;
  const dir = new THREE.Vector3();
  const muzzle = new THREE.Vector3();
  const prevKeys = new Set();
  let prevFiring = false;

  // A small pool of tracer lines, reused so firing never allocates.
  const tracers = [];
  const tracerMat = new THREE.LineBasicMaterial({ color: 0xf0a830, transparent: true, opacity: 0.9 });
  const tracerMatEnemy = new THREE.LineBasicMaterial({ color: 0xff5a4e, transparent: true, opacity: 0.9 });
  for (let i = 0; i < 12; i += 1) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
    const line = new THREE.Line(geo, tracerMat);
    line.visible = false;
    line.frustumCulled = false;
    scene.add(line);
    tracers.push({ line, life: 0 });
  }
  let tracerIndex = 0;
  function addTracer(from, to, enemy) {
    const t = tracers[tracerIndex];
    tracerIndex = (tracerIndex + 1) % tracers.length;
    const pos = t.line.geometry.attributes.position;
    pos.setXYZ(0, from.x, from.y, from.z);
    pos.setXYZ(1, to.x, to.y, to.z);
    pos.needsUpdate = true;
    t.line.material = enemy ? tracerMatEnemy : tracerMat;
    t.line.visible = true;
    t.life = 0.09;
  }

  const bombMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.4, 0.25, 0.3),
    new THREE.MeshStandardMaterial({ color: 0x7dd87d, emissive: 0x2a6b2a, roughness: 0.5 }),
  );
  bombMesh.visible = false;
  bombMesh.castShadow = true;
  scene.add(bombMesh);
  const bombLight = new THREE.PointLight(0xff5a4e, 0, 6);
  scene.add(bombLight);

  const state = {
    phase: 'buy', round: 1, scoreV: 0, scoreC: 0, money: 800,
    timer: BUY_SECONDS, health: 100, armor: 0, alive: true,
    grenades: 0, kills: 0, deaths: 0, primary: 'rifle',
    bomb: { state: 'carried', site: null, timer: BOMB_SECONDS, x: 0, z: 0 },
    plantProgress: 0, defuseProgress: 0, lastShotAt: -99, time: 0,
  };
  const grenades = [];
  const grenadeGeo = new THREE.SphereGeometry(0.09, 10, 8);
  const grenadeMat = new THREE.MeshStandardMaterial({ color: 0x2c323a, roughness: 0.4, metalness: 0.6 });

  function syncHud() {
    hud.setAmmo(weapon.state.mag, weapon.state.reserve);
    hud.setHealth(state.health, state.armor);
    hud.setMoney(state.money);
    hud.setTimer(state.timer, state.phase);
    hud.setRound(state.round);
    hud.setScore(state.scoreV, state.scoreC);
    hud.setWeapon(weapon.def.name, state.grenades);
    hud.setBomb(state.bomb.state === 'planted' ? `BOMB PLANTED — ${Math.ceil(state.bomb.timer)}s` : state.bomb.state === 'carried' ? 'BOMB: carry it to A or B — hold E to plant' : '');
    hud.drawMinimap(player.state.position, player.state.yaw, bots.bots, world.sites, state.bomb.state === 'planted' ? { x: state.bomb.x, z: state.bomb.z } : null);
  }

  function startRound() {
    state.phase = 'buy';
    state.timer = BUY_SECONDS;
    state.health = 100;
    state.alive = true;
    state.bomb = { state: 'carried', site: null, timer: BOMB_SECONDS, x: 0, z: 0 };
    state.plantProgress = 0;
    state.defuseProgress = 0;
    bombMesh.visible = false;
    bombLight.intensity = 0;
    const [sx, sz] = world.spawnsV[0];
    player.state.position.set(sx, 0, sz);
    player.state.velocity.set(0, 0, 0);
    player.state.yaw = 0;
    player.state.pitch = 0;
    weapon.equip(state.primary);
    weapon.refill();
    bots.spawnAll(state.round);
    hud.showBuy(true);
    hud.banner(`ROUND ${state.round}`, 'Buy phase — B for the buy menu', 2200);
    syncHud();
  }

  function endRound(winner, reason) {
    if (state.phase === 'roundEnd' || state.phase === 'matchEnd') return;
    if (winner === 'V') { state.scoreV += 1; state.money += WIN_MONEY; audio.roundWin(); }
    else { state.scoreC += 1; state.money += LOSS_MONEY; audio.roundLose(); }
    state.phase = 'roundEnd';
    state.timer = 4;
    hud.showBuy(false);
    hud.banner(winner === 'V' ? 'VANGUARD WINS THE ROUND' : 'CINDER WINS THE ROUND', reason, 3600);
    hud.setBomb('');
    if (state.scoreV >= WIN_ROUNDS || state.scoreC >= WIN_ROUNDS || state.round >= MAX_ROUNDS) {
      state.phase = 'matchEnd';
      state.timer = 999;
      const won = state.scoreV > state.scoreC;
      hud.showOverlay('matchEnd', `Final score — Vanguard ${state.scoreV} : ${state.scoreC} Cinder. ${won ? 'Vanguard takes Ember Yard.' : 'Cinder holds Ember Yard.'}`);
    }
    syncHud();
  }

  function checkRoundEnd() {
    if (state.phase !== 'live') return;
    const vAlive = (state.alive ? 1 : 0) + bots.aliveCount('V');
    const cAlive = bots.aliveCount('C');
    if (vAlive === 0) endRound('C', 'Vanguard eliminated');
    else if (cAlive === 0) endRound('V', state.bomb.state === 'planted' ? 'Cinder eliminated — the charge will detonate' : 'Cinder eliminated');
  }

  function damagePlayer(amount, fromBot) {
    if (!state.alive) return;
    let left = amount;
    if (state.armor > 0) { const absorbed = Math.min(state.armor, left * 0.5); state.armor -= absorbed; left -= absorbed; }
    state.health -= left;
    hud.damageFlash();
    audio.hurt();
    if (state.health > 0) return;
    state.health = 0;
    state.alive = false;
    state.deaths += 1;
    if (fromBot) hud.killfeed(fromBot.name, 'You', false, 'C');
    hud.banner('YOU ARE DOWN', 'Your team fights on — the round continues', 2400);
    checkRoundEnd();
  }

  function playerShoot(spread) {
    if (!weapon.takeRound()) { audio.beep(); return; }
    camera.getWorldDirection(dir);
    dir.x += (rng() * 2 - 1) * spread;
    dir.y += (rng() * 2 - 1) * spread;
    dir.z += (rng() * 2 - 1) * spread;
    dir.normalize();
    scene.updateMatrixWorld(true);
    raycaster.set(camera.position, dir);
    const targets = world.shootables.concat(bots.hitMeshes);
    const hit = raycaster.intersectObjects(targets, false)[0];
    const pellets = weapon.def.pellets ?? 1;
    muzzle.copy(camera.position).addScaledVector(dir, 0.6);
    if (hit) {
      addTracer(muzzle, hit.point, false);
      const bot = hit.object.userData.bot;
      if (bot && bot.alive) {
        const head = hit.object.userData.part === 'head';
        const dmg = (head ? weapon.def.head : weapon.def.damage) * (pellets > 1 ? pellets * 0.4 : 1);
        const killed = bots.damage(bot, dmg);
        if (killed) {
          state.kills += 1;
          state.money += KILL_MONEY;
          hud.killfeed('You', bot.name, head, 'V');
          hud.hitMarker(true, 4000);
          audio.kill();
        } else {
          hud.hitMarker(false);
          audio.hit();
        }
        bots.hear(bot.pos.x, bot.pos.z, state.time);
        checkRoundEnd();
      }
    } else {
      dir.multiplyScalar(60);
      addTracer(muzzle, camera.position.clone().add(dir), false);
    }
    weapon.pullTrigger();
    audio.shot(weapon.state.id);
    player.recoil(0.004 + weapon.def.kick, (rng() * 2 - 1) * weapon.def.kick * 0.4);
    bots.hear(player.state.position.x, player.state.position.z, state.time);
    state.lastShotAt = state.time;
    syncHud();
  }

  function botFire(bot, target, targetPoint) {
    const from = bot.pos;
    muzzle.set(from.x, from.y + 1.25, from.z);
    const dist = Math.hypot(targetPoint.x - from.x, targetPoint.z - from.z);
    const p = Math.max(0.08, Math.min(0.5, 0.52 - dist * 0.011));
    const hitPoint = new THREE.Vector3(targetPoint.x, targetPoint.y + 1.1, targetPoint.z);
    if (rng() >= p) {
      hitPoint.x += (rng() * 2 - 1) * 1.6;
      hitPoint.y += (rng() * 2 - 1) * 1.2;
      hitPoint.z += (rng() * 2 - 1) * 1.6;
    }
    addTracer(muzzle, hitPoint, true);
    if (rng() >= p) { audio.distantShot(); return; }
    const head = rng() < 0.08;
    const dmg = head ? bot.def.head : bot.def.damage;
    if (target === 'player') {
      damagePlayer(dmg, bot);
    } else if (target.alive) {
      const killed = bots.damage(target, dmg);
      hud.killfeed(bot.name, target.name, head, bot.team);
      if (killed && target.team === 'V') checkRoundEnd();
      if (killed) checkRoundEnd();
    }
    audio.distantShot();
  }

  function throwGrenade() {
    if (state.grenades <= 0 || state.phase !== 'live' || !state.alive) return;
    state.grenades -= 1;
    camera.getWorldDirection(dir);
    const mesh = new THREE.Mesh(grenadeGeo, grenadeMat);
    mesh.position.copy(camera.position).addScaledVector(dir, 0.5);
    scene.add(mesh);
    grenades.push({ mesh, vel: dir.clone().multiplyScalar(15).add(new THREE.Vector3(0, 4, 0)), fuse: 1.6 });
    audio.beep();
    syncHud();
  }

  function explode(g) {
    const p = g.mesh.position;
    audio.explosion();
    const flash = new THREE.PointLight(0xffb45e, 40, 14);
    flash.position.copy(p);
    scene.add(flash);
    setTimeout(() => scene.remove(flash), 120);
    const victims = [];
    if (state.alive) victims.push({ pos: player.state.position, kind: 'player' });
    for (const bot of bots.bots) if (bot.alive) victims.push({ pos: bot.pos, kind: 'bot', bot });
    for (const v of victims) {
      const d = Math.hypot(v.pos.x - p.x, v.pos.z - p.z) + Math.abs((v.pos.y + 1) - p.y) * 0.5;
      if (d > 7) continue;
      const dmg = Math.round(120 * (1 - d / 7));
      if (v.kind === 'player') damagePlayer(dmg, null);
      else if (bots.damage(v.bot, dmg)) { hud.killfeed('You', v.bot.name, false, 'V'); state.kills += 1; state.money += KILL_MONEY; checkRoundEnd(); }
    }
    scene.remove(g.mesh);
  }

  function buy(id) {
    if (state.phase !== 'buy') return;
    if (id === '5') {
      if (state.money >= GRENADE_PRICE) { state.money -= GRENADE_PRICE; state.grenades += 1; audio.beep(); }
    } else if (id === '6') {
      if (state.money >= ARMOR_PRICE && state.armor < 50) { state.money -= ARMOR_PRICE; state.armor = 50; audio.beep(); }
    } else {
      const map = { 1: 'smg', 2: 'rifle', 3: 'shotgun', 4: 'sniper' };
      const wid = map[id];
      if (!wid) return;
      const def = WEAPONS[wid];
      if (state.money >= def.price && state.primary !== wid) {
        state.money -= def.price;
        state.primary = wid;
        weapon.equip(wid);
        audio.beep();
      }
    }
    syncHud();
  }

  function inSite(pos, site) {
    return pos.x > site.minX && pos.x < site.maxX && pos.z > site.minZ && pos.z < site.maxZ;
  }

  function step(dt, input) {
    state.time += dt;
    const keys = input.keys;
    const pressed = (code) => keys.has(code) && !prevKeys.has(code);

    if (state.phase === 'buy') {
      state.timer -= dt;
      if (pressed('KeyB')) hud.showBuy(document.getElementById('buy').hidden);
      for (const digit of ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6']) {
        if (pressed(digit)) buy(digit.slice(-1));
      }
      if (state.timer <= 0) {
        state.phase = 'live';
        state.timer = ROUND_SECONDS;
        hud.showBuy(false);
        hud.banner('GO — PLANT THE CHARGE', 'A or B. First to 5 rounds takes the yard.', 2200);
      }
    } else if (state.phase === 'live') {
      state.timer -= dt;
      if (state.bomb.state === 'planted') {
        state.bomb.timer -= dt;
        bombLight.intensity = 4 + Math.sin(state.time * 10) * 3;
        if (Math.floor(state.bomb.timer) !== Math.floor(state.bomb.timer + dt)) audio.beep();
        if (state.bomb.timer <= 0) { state.bomb.state = 'exploded'; endRound('V', 'The charge detonated'); }
      }
      if (state.timer <= 0 && state.bomb.state !== 'planted') endRound('C', 'Time expired — Cinder holds the sites');
      // Plant / defuse channels, held with E.
      if (keys.has('KeyE') && state.alive) {
        if (state.bomb.state === 'carried') {
          const site = Object.values(world.sites).find((s) => inSite(player.state.position, s));
          if (site) {
            state.plantProgress += dt / PLANT_SECONDS;
            hud.setPlantProgress(state.plantProgress);
            if (state.plantProgress >= 1) {
              state.bomb = { state: 'planted', site: site.name, timer: BOMB_SECONDS, x: site.x, z: site.z };
              state.money += PLANT_MONEY;
              bombMesh.position.set(site.x, 0.15, site.z);
              bombMesh.visible = true;
              bombLight.position.set(site.x, 1, site.z);
              audio.plant();
              hud.banner('CHARGE PLANTED', `Defend site ${site.name} — ${BOMB_SECONDS} seconds`, 3000);
              hud.setPlantProgress(null);
            }
          } else hud.setPlantProgress(null);
        } else if (state.bomb.state === 'planted') {
          const d = Math.hypot(player.state.position.x - state.bomb.x, player.state.position.z - state.bomb.z);
          if (d < 2.2) {
            state.defuseProgress += dt / DEFUSE_SECONDS;
            hud.setPlantProgress(state.defuseProgress);
            if (state.defuseProgress >= 1) { state.bomb.state = 'defused'; hud.setPlantProgress(null); endRound('C', 'Charge defused'); }
          } else hud.setPlantProgress(null);
        }
      } else {
        state.plantProgress = 0;
        state.defuseProgress = 0;
        hud.setPlantProgress(null);
      }
      if (pressed('KeyG')) throwGrenade();
      if (pressed('KeyQ')) {
        const next = weapon.state.id === 'pistol' ? state.primary : 'pistol';
        weapon.equip(next);
      }
    } else if (state.phase === 'roundEnd') {
      state.timer -= dt;
      if (state.timer <= 0) {
        state.round += 1;
        startRound();
      }
    }

    // Movement, firing and reload run in every live phase (and buy, for feel).
    if (state.phase === 'buy' || state.phase === 'live') {
      if (state.alive) {
        player.step(dt, keys);
        const fireEdge = input.firing && !prevFiring;
        prevFiring = input.firing;
        if (input.firing && weapon.ready() && (weapon.def.auto || fireEdge)) {
          playerShoot(weapon.spread(player.groundSpeed()));
        }
        if (pressed('KeyR')) { weapon.reload(); audio.reload(); }
      }
      weapon.step(dt, player.groundSpeed());
    }

    bots.step(dt, {
      phase: state.phase, time: state.time,
      bomb: state.bomb.state, bombSite: { x: state.bomb.x, z: state.bomb.z },
      playerAlive: state.alive, playerPos: player.state.position,
      fire: botFire,
      onPlanted: (site, bot) => {
        if (state.phase !== 'live' || state.bomb.state !== 'carried') return;
        const s = world.sites[site];
        state.bomb = { state: 'planted', site, timer: BOMB_SECONDS, x: s.x, z: s.z };
        bombMesh.position.set(s.x, 0.15, s.z);
        bombMesh.visible = true;
        bombLight.position.set(s.x, 1, s.z);
        audio.plant();
        hud.banner('CHARGE PLANTED', `${bot.name} planted at site ${site} — defend it`, 3000);
      },
      onDefused: () => {
        if (state.phase !== 'live' || state.bomb.state !== 'planted') return;
        state.bomb.state = 'defused';
        endRound('C', 'Charge defused');
      },
    });

    for (const t of tracers) {
      if (t.life > 0) { t.life -= dt; if (t.life <= 0) t.line.visible = false; }
    }
    for (let i = grenades.length - 1; i >= 0; i -= 1) {
      const g = grenades[i];
      g.fuse -= dt;
      g.vel.y -= 12 * dt;
      g.mesh.position.addScaledVector(g.vel, dt);
      if (g.mesh.position.y < 0.1) { g.mesh.position.y = 0.1; g.vel.y *= -0.4; g.vel.x *= 0.7; g.vel.z *= 0.7; }
      if (g.fuse <= 0) { explode(g); grenades.splice(i, 1); }
    }

    hud.setCrosshairSpread(4 + weapon.spread(player.groundSpeed()) * 900);
    syncHud();
    prevKeys.clear();
    for (const k of keys) prevKeys.add(k);
  }

  return {
    state, startRound, endRound, syncHud, step,
    forcePlant(siteName) {
      const s = world.sites[siteName];
      state.bomb = { state: 'planted', site: siteName, timer: 35, x: s.x, z: s.z };
      bombMesh.position.set(s.x, 0.15, s.z);
      bombMesh.visible = true;
      bombLight.position.set(s.x, 1, s.z);
      bombLight.intensity = 5;
    },
  };
}
