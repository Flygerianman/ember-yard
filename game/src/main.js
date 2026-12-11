// Boot and the one loop: a fixed 60 Hz simulation feeding a render at the display's
// rate. game.js owns the rules; this file owns the renderer, the camera and the
// deterministic screenshot frames.
// ?shot=start|play|plant|end with &seed=N sets up a deterministic frame for a capture,
// renders it twice, then freezes it and sets window.__shotReady.
import * as THREE from 'three';
import { PALETTE } from './palette.js';
import { createWorld } from './world.js';
import { createInput } from './input.js';
import { createPlayer } from './player.js';
import { createWeapon } from './weapon.js';
import { createBots } from './bots.js';
import { createHud } from './hud.js';
import { createAudio } from './audio.js';
import { createGame } from './game.js';

const FIXED_STEP = 1 / 60;
const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seed = Number.parseInt(params.get('seed') ?? '1', 10) || 1;

function mulberry32(initial) {
  let a = initial;
  return function random() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const random = mulberry32(seed);

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.getElementById('game').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(PALETTE.canvas);
scene.fog = new THREE.Fog(new THREE.Color(PALETTE.canvas), 30, 85);
const camera = new THREE.PerspectiveCamera(74, window.innerWidth / window.innerHeight, 0.05, 160);
scene.add(camera);

const world = createWorld(scene);
const weapon = createWeapon(camera);
const hud = createHud();
const audio = createAudio();
const player = createPlayer(world.colliders);
const bots = createBots(scene, world, random);
const input = createInput(renderer.domElement, onLockChange);
const game = createGame({ scene, camera, world, player, weapon, bots, hud, audio, rng: random });

const body = player.state;
const markerHoldMs = shot ? 4000 : 90;
let frozen = false;
let started = false;
let accumulator = 0;
let lastTime = performance.now();
const idleInput = { keys: new Set(), firing: false };

game.startRound();
hud.onPlay(() => {
  if (shot) return;
  audio.unlock();
  if (game.state.phase === 'matchEnd') {
    game.state.scoreV = 0;
    game.state.scoreC = 0;
    game.state.round = 1;
    game.state.money = 800;
    game.startRound();
  }
  input.requestLock();
});

function onLockChange(locked) {
  if (shot) return;
  if (locked) {
    started = true;
    hud.hideOverlay();
  } else if (game.state.phase !== 'matchEnd') {
    hud.showOverlay(started ? 'paused' : 'start');
  }
}

function syncCamera() {
  camera.position.set(body.position.x, body.position.y + body.eye, body.position.z);
  camera.rotation.set(body.pitch, body.yaw, 0, 'YXZ');
}

function aimAt(point) {
  const dx = point.x - body.position.x;
  const dy = point.y - (body.position.y + body.eye);
  const dz = point.z - body.position.z;
  const length = Math.hypot(dx, dy, dz) || 1;
  body.yaw = Math.atan2(-dx, -dz);
  body.pitch = Math.asin(Math.max(-1, Math.min(1, dy / length)));
  syncCamera();
}

function settle(steps) {
  for (let index = 0; index < steps; index += 1) game.step(FIXED_STEP, idleInput);
}

function nearestEnemy() {
  let best = null;
  let bestDist = Infinity;
  for (const bot of bots.bots) {
    if (!bot.alive || bot.team !== 'C') continue;
    const d = Math.hypot(bot.pos.x - body.position.x, bot.pos.z - body.position.z);
    if (d < bestDist) { bestDist = d; best = bot; }
  }
  return best;
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min((now - lastTime) / 1000, 0.1);
  lastTime = now;
  if (!frozen) {
    const look = input.takeLook();
    player.look(look.x, look.y);
    accumulator += dt;
    let steps = 0;
    while (accumulator >= FIXED_STEP && steps < 5) {
      game.step(FIXED_STEP, input.state);
      accumulator -= FIXED_STEP;
      steps += 1;
    }
    if (accumulator > FIXED_STEP * 5) accumulator = 0;
    syncCamera();
  }
  renderer.render(scene, camera);
}

function runShot(name) {
  hud.hideOverlay();
  if (name === 'start') {
    // Buy phase at the Vanguard spawn, buy menu open, teammates beside the player.
    game.startRound();
    body.position.set(0, 0, 15);
    body.yaw = 0;
    body.pitch = 0;
    settle(30);
    aimAt(new THREE.Vector3(0, 1.5, -6));
    hud.showOverlay('start');
    hud.showBuy(true);
  } else if (name === 'play') {
    game.startRound();
    game.state.phase = 'live';
    game.state.timer = 78;
    hud.showBuy(false);
    body.position.set(-2, 0, 8);
    settle(200);
    const enemy = nearestEnemy();
    if (enemy) {
      aimAt(new THREE.Vector3(enemy.pos.x, enemy.pos.y + 1.1, enemy.pos.z));
      input.state.firing = true;
      game.step(FIXED_STEP, input.state);
      game.step(FIXED_STEP, input.state);
      input.state.firing = false;
      settle(6);
      aimAt(new THREE.Vector3(enemy.pos.x, enemy.pos.y + 1.1, enemy.pos.z));
    }
    hud.banner('ROUND 1', 'Vanguard pushes mid', 4000);
  } else if (name === 'plant') {
    game.startRound();
    game.state.phase = 'live';
    game.state.timer = 62;
    game.state.scoreV = 2;
    game.state.scoreC = 1;
    game.forcePlant('A');
    hud.showBuy(false);
    body.position.set(-9, 0, -3);
    settle(150);
    aimAt(new THREE.Vector3(-16, 0.4, -10));
    hud.setBomb('BOMB PLANTED — 35s');
  } else {
    // end: the round just ended 3-2, scoreboard overlay up.
    game.startRound();
    game.state.phase = 'live';
    game.state.scoreV = 2;
    game.state.scoreC = 2;
    body.position.set(0, 0, 4);
    settle(120);
    const enemy = nearestEnemy();
    if (enemy) {
      aimAt(new THREE.Vector3(enemy.pos.x, enemy.pos.y + 1.1, enemy.pos.z));
      input.state.firing = true;
      game.step(FIXED_STEP, input.state);
      input.state.firing = false;
    }
    game.endRound('V', 'Cinder eliminated — Vanguard takes the round');
    game.state.scoreV = 3;
    game.state.scoreC = 2;
    hud.showOverlay('roundEnd', 'Vanguard 3 : 2 Cinder — Cinder eliminated. First to 5 rounds takes Ember Yard.');
  }
  game.syncHud();
  paintTwiceThenReady();
}

function paintTwiceThenReady() {
  let painted = 0;
  function paint() {
    requestAnimationFrame(paint);
    syncCamera();
    renderer.render(scene, camera);
    painted += 1;
    if (painted === 2) {
      window.__shotReady = true;
      frozen = true;
    }
  }
  requestAnimationFrame(paint);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

syncCamera();
if (shot) runShot(shot);
else requestAnimationFrame(frame);
