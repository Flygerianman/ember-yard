// The armoury: five weapons with different damage, rate, spread and price, plus the
// grenade the buy menu sells. One weapon object owns the equipped gun's numbers, its
// magazine and its view model; game.js owns the ray and the damage.
import * as THREE from 'three';
import { PALETTE } from './palette.js';

export const WEAPONS = {
  pistol: { name: 'P9 Sidearm', price: 0, damage: 26, head: 78, mag: 12, reserve: 48, gap: 0.16, reload: 1.4, spreadStill: 0.0018, spreadMove: 0.02, kick: 0.006, auto: false, length: 0.3 },
  smg: { name: 'VK-9 SMG', price: 1500, damage: 22, head: 66, mag: 32, reserve: 96, gap: 0.075, reload: 1.7, spreadStill: 0.004, spreadMove: 0.034, kick: 0.004, auto: true, length: 0.42 },
  rifle: { name: 'AR-77 Rifle', price: 2700, damage: 34, head: 102, mag: 30, reserve: 90, gap: 0.096, reload: 1.9, spreadStill: 0.0022, spreadMove: 0.028, kick: 0.009, auto: true, length: 0.55 },
  shotgun: { name: 'LM-12 Breacher', price: 2100, damage: 14, head: 28, mag: 6, reserve: 24, gap: 0.85, reload: 2.4, spreadStill: 0.02, spreadMove: 0.05, kick: 0.03, auto: false, pellets: 8, length: 0.5 },
  sniper: { name: 'SR-88 Longshot', price: 4750, damage: 88, head: 220, mag: 5, reserve: 15, gap: 1.1, reload: 2.8, spreadStill: 0.0004, spreadMove: 0.06, kick: 0.035, auto: false, length: 0.72 },
};
export const GRENADE_PRICE = 300;
export const ARMOR_PRICE = 650;
const MUZZLE_TIME = 0.06;

export function createWeapon(camera) {
  const grip = new THREE.MeshStandardMaterial({ color: new THREE.Color(PALETTE.hairline), roughness: 0.7, metalness: 0.2 });
  const body = new THREE.MeshStandardMaterial({ color: new THREE.Color(PALETTE.ink), roughness: 0.5, metalness: 0.35 });
  const dark = new THREE.MeshStandardMaterial({ color: new THREE.Color(PALETTE.surface), roughness: 0.6, metalness: 0.3 });

  const model = new THREE.Group();
  model.position.set(0.24, -0.2, -0.42);
  camera.add(model);
  const flash = new THREE.Mesh(
    new THREE.PlaneGeometry(0.24, 0.24),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(PALETTE.accent), transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide }),
  );
  flash.position.set(0.24, -0.18, -0.95);
  flash.visible = false;
  camera.add(flash);
  const flashLight = new THREE.PointLight(new THREE.Color(PALETTE.accent), 0, 5);
  flashLight.position.set(0.24, -0.16, -0.6);
  camera.add(flashLight);

  const state = { id: 'rifle', mag: 30, reserve: 90, cooldown: 0, reloadLeft: 0, flash: 0, kick: 0, bob: 0 };
  let def = WEAPONS.rifle;
  let reloadTime = def.reload;

  function rebuildModel() {
    while (model.children.length) model.remove(model.children[0]);
    const len = def.length;
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.1, len * 0.7), body);
    const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.045, len * 0.7), grip);
    barrel.position.set(0, 0.025, -len * 0.55);
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.08, 0.22), grip);
    stock.position.set(0, -0.02, len * 0.32);
    model.add(receiver, barrel, stock);
    if (def.id === 'sniper' || def.id === undefined) {
      const scope = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.06, 0.22), dark);
      scope.position.set(0, 0.09, -0.05);
      model.add(scope);
    }
    flash.position.z = -0.5 - len;
    flashLight.position.z = -0.3 - len * 0.5;
  }
  def = { ...WEAPONS.rifle, id: 'rifle' };
  rebuildModel();

  function step(dt, speed) {
    state.cooldown = Math.max(0, state.cooldown - dt);
    state.flash = Math.max(0, state.flash - dt);
    state.kick += (0 - state.kick) * Math.min(1, dt * 14);
    state.bob += dt * (2 + speed * 1.6);
    const bobY = Math.sin(state.bob) * 0.006 * Math.min(1, speed / 5);
    const bobX = Math.cos(state.bob * 0.5) * 0.004 * Math.min(1, speed / 5);
    model.position.set(0.24 + bobX, -0.2 + bobY, -0.42 + state.kick);
    model.rotation.x = state.kick * 2.2;
    flash.visible = state.flash > 0;
    flash.rotation.z = state.flash * 30;
    flashLight.intensity = state.flash > 0 ? 18 : 0;
    if (state.reloadLeft > 0) {
      state.reloadLeft = Math.max(0, state.reloadLeft - dt);
      model.rotation.x = -0.55 * Math.min(1, (reloadTime - state.reloadLeft) * 2);
      if (state.reloadLeft === 0) {
        const need = def.mag - state.mag;
        const take = Math.min(need, state.reserve);
        state.mag += take;
        state.reserve -= take;
      }
    }
  }

  return {
    state,
    get def() { return def; },
    step,
    ready() {
      return state.mag > 0 && state.cooldown === 0 && state.reloadLeft === 0;
    },
    pullTrigger() {
      state.cooldown = def.gap;
      state.flash = MUZZLE_TIME;
      state.kick = 0.03 + def.kick;
    },
    takeRound() {
      if (state.mag <= 0) return false;
      state.mag -= 1;
      return true;
    },
    reload() {
      if (state.reloadLeft > 0 || state.mag === def.mag || state.reserve === 0) return;
      reloadTime = def.reload;
      state.reloadLeft = reloadTime;
    },
    spread(speed) {
      return def.spreadStill + Math.min(1, speed / 5.2) * def.spreadMove;
    },
    equip(id) {
      def = { ...WEAPONS[id], id };
      state.id = id;
      state.mag = def.mag;
      state.reserve = def.reserve;
      state.cooldown = 0;
      state.reloadLeft = 0;
      state.flash = 0;
      state.kick = 0;
      rebuildModel();
    },
    refill() {
      state.mag = def.mag;
      state.reserve = def.reserve;
      state.cooldown = 0;
      state.reloadLeft = 0;
      state.flash = 0;
      state.kick = 0;
    },
  };
}
