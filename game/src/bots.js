// The bots: four teammates and five enemies in a 5v5. Each bot is a capsule of two
// hit meshes (torso, head) with a team colour, a weapon, and a small brain: it walks a
// waypoint graph toward its site, holds when it should, reacts to shots it hears, plants
// or defuses the bomb, and fires in bursts at anything it can see. Movement reuses the
// same axis-separated AABB collision as the player. No allocations in the hot loop:
// one raycaster, one direction vector and one probe box are reused for every bot.
import * as THREE from 'three';
import { PALETTE } from './palette.js';
import { WEAPONS } from './weapon.js';

const RADIUS = 0.34;
const HEALTH = 100;
const NAMES_V = ['Rook', 'Ivy', 'Sable', 'Moss'];
const NAMES_C = ['Ash', 'Bram', 'Cole', 'Dune', 'Fenn'];

export function createBots(scene, world, rng) {
  const raycaster = new THREE.Raycaster();
  raycaster.far = 60;
  const probe = new THREE.Box3();
  const toTarget = new THREE.Vector3();
  const eye = new THREE.Vector3();
  const adjacency = new Map();
  for (const [a, b] of world.edges) {
    if (!adjacency.has(a)) adjacency.set(a, []);
    if (!adjacency.has(b)) adjacency.set(b, []);
    adjacency.get(a).push(b);
    adjacency.get(b).push(a);
  }

  const torsoGeo = new THREE.BoxGeometry(0.52, 0.78, 0.3);
  const headGeo = new THREE.SphereGeometry(0.155, 16, 12);
  const gunGeo = new THREE.BoxGeometry(0.07, 0.09, 0.55);
  const bandGeo = new THREE.BoxGeometry(0.54, 0.1, 0.32);
  const mats = {
    V: new THREE.MeshStandardMaterial({ color: new THREE.Color(PALETTE.vanguard), roughness: 0.6 }),
    C: new THREE.MeshStandardMaterial({ color: new THREE.Color(PALETTE.cinder), roughness: 0.6 }),
    head: new THREE.MeshStandardMaterial({ color: new THREE.Color(PALETTE.ink), roughness: 0.45 }),
    dark: new THREE.MeshStandardMaterial({ color: new THREE.Color(PALETTE.surface), roughness: 0.8 }),
  };

  const bots = [];
  const hitMeshes = [];

  function overlaps(x, z, height) {
    probe.min.set(x - RADIUS, 0.04, z - RADIUS);
    probe.max.set(x + RADIUS, height - 0.04, z + RADIUS);
    for (const collider of world.colliders) if (probe.intersectsBox(collider)) return true;
    return false;
  }

  function nearestWaypoint(x, z) {
    let best = 0;
    let bestDist = Infinity;
    for (let i = 0; i < world.waypoints.length; i += 1) {
      const [wx, wz] = world.waypoints[i];
      const d = (wx - x) * (wx - x) + (wz - z) * (wz - z);
      if (d < bestDist) { bestDist = d; best = i; }
    }
    return best;
  }

  // Breadth-first route over the waypoint graph; 22 nodes, so this is cheap.
  function route(from, to) {
    if (from === to) return [to];
    const prev = new Map([[from, -1]]);
    const queue = [from];
    while (queue.length) {
      const node = queue.shift();
      for (const next of adjacency.get(node) ?? []) {
        if (prev.has(next)) continue;
        prev.set(next, node);
        if (next === to) {
          const path = [to];
          let cur = to;
          while (prev.get(cur) !== -1) { cur = prev.get(cur); path.unshift(cur); }
          return path;
        }
        queue.push(next);
      }
    }
    return [to];
  }

  function makeBot(team, index, spawn, weaponId, role) {
    const group = new THREE.Group();
    const torso = new THREE.Mesh(torsoGeo, mats[team]);
    torso.position.y = 1.0;
    torso.userData.part = 'torso';
    const head = new THREE.Mesh(headGeo, mats.head);
    head.position.y = 1.53;
    head.userData.part = 'head';
    const band = new THREE.Mesh(bandGeo, mats[team]);
    band.position.y = 1.28;
    const gun = new THREE.Mesh(gunGeo, mats.dark);
    gun.position.set(0.2, 1.05, -0.3);
    group.add(torso, head, band, gun);
    group.traverse((mesh) => { if (mesh.isMesh) { mesh.castShadow = true; mesh.receiveShadow = true; } });
    group.position.set(spawn[0], 0, spawn[1]);
    scene.add(group);
    const bot = {
      team, role, weaponId, def: WEAPONS[weaponId],
      name: (team === 'V' ? NAMES_V : NAMES_C)[index % 5],
      group, torso, head,
      pos: new THREE.Vector3(spawn[0], 0, spawn[1]),
      yaw: team === 'V' ? Math.PI : 0,
      health: HEALTH, armor: 0, alive: true,
      speed: 3.4 + rng() * 0.9,
      site: rng() < 0.5 ? 'A' : 'B',
      path: [], pathIndex: 0, hold: null,
      engage: null, burstLeft: 0, burstGap: 0, cooldown: 0.4 + rng() * 0.6,
      plantProgress: 0, defuseProgress: 0, fall: 0, heard: null, heardAt: -99,
    };
    torso.userData.bot = bot;
    head.userData.bot = bot;
    hitMeshes.push(torso, head);
    bots.push(bot);
    return bot;
  }

  function spawnAll(round) {
    for (const bot of bots) scene.remove(bot.group);
    bots.length = 0;
    hitMeshes.length = 0;
    const weaponPool = ['rifle', 'rifle', 'smg', 'sniper'];
    world.spawnsV.forEach(([x, z], i) => {
      if (i === 0) return; // slot 0 is the player
      makeBot('V', i - 1, [x, z], weaponPool[(i + round) % weaponPool.length], i === 1 ? 'carrier' : 'rusher');
    });
    world.spawnsC.forEach(([x, z], i) => {
      makeBot('C', i, [x, z], weaponPool[(i + round + 1) % weaponPool.length], i < 2 ? 'holder' : 'rotator');
    });
    for (const bot of bots) {
      bot.site = rng() < 0.5 ? 'A' : 'B';
      bot.hold = null;
      bot.path = [];
      bot.pathIndex = 0;
    }
  }

  function hasLineOfSight(from, to) {
    eye.copy(from);
    eye.y += 1.5;
    toTarget.copy(to);
    toTarget.y += 1.2;
    toTarget.sub(eye);
    const dist = toTarget.length();
    if (dist < 0.5) return true;
    toTarget.normalize();
    raycaster.set(eye, toTarget);
    raycaster.far = dist - 0.2;
    return raycaster.intersectObjects(world.shootables, false).length === 0;
  }

  function moveToward(bot, tx, tz, dt) {
    const dx = tx - bot.pos.x;
    const dz = tz - bot.pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.25) return true;
    const step = bot.speed * dt;
    const nx = bot.pos.x + (dx / dist) * step;
    if (!overlaps(nx, bot.pos.z, 1.72)) bot.pos.x = nx;
    const nz = bot.pos.z + (dz / dist) * step;
    if (!overlaps(bot.pos.x, nz, 1.72)) bot.pos.z = nz;
    bot.yaw = Math.atan2(-dx, -dz);
    return dist < 0.6;
  }

  function pickDestination(bot, ctx) {
    const site = world.sites[bot.site];
    if (ctx.bomb === 'planted') {
      // Attackers guard the planted site; defenders rush to defuse it.
      return bot.team === 'V' ? [ctx.bombSite.x + (rng() - 0.5) * 4, ctx.bombSite.z + (rng() - 0.5) * 4] : [ctx.bombSite.x, ctx.bombSite.z];
    }
    if (bot.team === 'V') return [site.x, site.z];
    if (bot.role === 'holder') {
      if (!bot.hold) bot.hold = [site.x + (rng() - 0.5) * 6, site.z + (rng() - 0.5) * 6];
      return bot.hold;
    }
    if (bot.heard && ctx.time - bot.heardAt < 6) return [bot.heard.x, bot.heard.z];
    return [site.x, site.z];
  }

  function step(dt, ctx) {
    for (const bot of bots) {
      if (!bot.alive) {
        bot.fall = Math.min(1, bot.fall + dt / 0.4);
        bot.group.rotation.x = -bot.fall * 1.45;
        continue;
      }
      bot.cooldown = Math.max(0, bot.cooldown - dt);
      bot.group.position.copy(bot.pos);
      bot.group.rotation.y = bot.yaw;

      // Find a target: the player, or an enemy bot, that this bot can see.
      let target = null;
      let targetPoint = null;
      if (ctx.playerAlive && bot.team === 'C') {
        const d = Math.hypot(ctx.playerPos.x - bot.pos.x, ctx.playerPos.z - bot.pos.z);
        if (d < 40 && hasLineOfSight(bot.pos, ctx.playerPos)) { target = 'player'; targetPoint = ctx.playerPos; }
      }
      if (!target) {
        for (const other of bots) {
          if (!other.alive || other.team === bot.team) continue;
          const d = Math.hypot(other.pos.x - bot.pos.x, other.pos.z - bot.pos.z);
          if (d < 36 && hasLineOfSight(bot.pos, other.pos)) { target = other; targetPoint = other.pos; break; }
        }
      }
      bot.engage = target;

      if (target) {
        // Face the target, strafe a little, fire in bursts.
        const dx = targetPoint.x - bot.pos.x;
        const dz = targetPoint.z - bot.pos.z;
        bot.yaw = Math.atan2(-dx, -dz);
        const strafe = Math.sin(ctx.time * 1.7 + bot.pos.x) * 0.7;
        const sideX = Math.cos(bot.yaw);
        const sideZ = -Math.sin(bot.yaw);
        const nx = bot.pos.x + sideX * strafe * dt;
        const nz = bot.pos.z + sideZ * strafe * dt;
        if (!overlaps(nx, bot.pos.z, 1.72)) bot.pos.x = nx;
        if (!overlaps(bot.pos.x, nz, 1.72)) bot.pos.z = nz;
        if (bot.burstLeft <= 0 && bot.cooldown === 0) { bot.burstLeft = 3 + Math.floor(rng() * 3); bot.cooldown = 0.5 + rng() * 0.7; }
        if (bot.burstLeft > 0) {
          bot.burstGap -= dt;
          if (bot.burstGap <= 0) {
            bot.burstGap = bot.def.gap;
            bot.burstLeft -= 1;
            ctx.fire(bot, target, targetPoint);
          }
        }
        continue;
      }

      // No target: walk the waypoint route to the destination.
      if (ctx.phase === 'buy') continue;
      const [dx, dz] = pickDestination(bot, ctx);
      const destNode = nearestWaypoint(dx, dz);
      const hereNode = nearestWaypoint(bot.pos.x, bot.pos.z);
      if (bot.path.length === 0 || bot.path[bot.path.length - 1] !== destNode) {
        bot.path = route(hereNode, destNode);
        bot.pathIndex = 0;
      }
      let arrived = false;
      if (bot.pathIndex < bot.path.length) {
        const [wx, wz] = world.waypoints[bot.path[bot.pathIndex]];
        arrived = moveToward(bot, wx, wz, dt);
        if (arrived) bot.pathIndex += 1;
      } else {
        arrived = moveToward(bot, dx, dz, dt);
      }
      if (arrived && bot.role === 'carrier' && bot.team === 'V' && ctx.bomb === 'carried') {
        const site = world.sites[bot.site];
        if (bot.pos.x > site.minX && bot.pos.x < site.maxX && bot.pos.z > site.minZ && bot.pos.z < site.maxZ) {
          bot.plantProgress += dt;
          if (bot.plantProgress >= 3) ctx.onPlanted(bot.site, bot);
        }
      }
      if (ctx.bomb === 'planted' && bot.team === 'C') {
        const site = ctx.bombSite;
        if (Math.hypot(bot.pos.x - site.x, bot.pos.z - site.z) < 2.2) {
          bot.defuseProgress += dt;
          if (bot.defuseProgress >= 5) ctx.onDefused(bot);
        }
      }
    }
  }

  return {
    bots,
    hitMeshes,
    spawnAll,
    step,
    hasLineOfSight,
    aliveCount(team) { return bots.filter((b) => b.alive && b.team === team).length; },
    damage(bot, amount) {
      if (!bot.alive) return false;
      let left = amount;
      if (bot.armor > 0) { const absorbed = Math.min(bot.armor, left * 0.5); bot.armor -= absorbed; left -= absorbed; }
      bot.health -= left;
      if (bot.health > 0) return false;
      bot.alive = false;
      bot.fall = 0;
      return true;
    },
    hear(x, z, time) {
      for (const bot of bots) {
        if (!bot.alive) continue;
        const d = Math.hypot(bot.pos.x - x, bot.pos.z - z);
        if (d < 26) { bot.heard = { x, z }; bot.heardAt = time; }
      }
    },
    reset() {
      for (const bot of bots) {
        bot.alive = true;
        bot.health = HEALTH;
        bot.armor = 0;
        bot.fall = 0;
        bot.plantProgress = 0;
        bot.defuseProgress = 0;
        bot.group.rotation.set(0, 0, 0);
      }
    },
  };
}
