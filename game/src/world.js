// The map: "Ember Yard", an original 48 x 36 m yard at dusk. Two bomb sites (A west,
// B east) behind a mid wall, a mid lane, side lanes, crates and containers for cover.
// Every solid box is a collider for players and bots and a surface a bullet stops on.
// Plain geometry only, no models and no textures; site letters are drawn on a canvas.
import * as THREE from 'three';
import { PALETTE } from './palette.js';

export const SITES = {
  A: { name: 'A', minX: -20, maxX: -12, minZ: -14, maxZ: -6, x: -16, z: -10 },
  B: { name: 'B', minX: 12, maxX: 20, minZ: -14, maxZ: -6, x: 16, z: -10 },
};
export const SPAWNS_V = [[0, 15], [-3, 15], [3, 15], [-6, 14], [6, 14]];
export const SPAWNS_C = [[0, -13], [-3, -13], [3, -13], [-6, -12], [6, -12]];
// Waypoint graph the bots walk: [x, z] nodes and their neighbours by index.
export const WAYPOINTS = [
  [0, 15], [-6, 12], [6, 12], [-6, 6], [6, 6], [0, 2], [-6, 0], [6, 0],
  [-6, -6], [6, -6], [-13, -6], [13, -6], [-16, -10], [16, -10], [0, -8],
  [-13, -14], [13, -14], [0, -13], [-20, 2], [20, 2], [-20, -10], [20, -10],
];
export const EDGES = [
  [0, 1], [0, 2], [1, 3], [2, 4], [3, 5], [4, 5], [3, 6], [4, 7], [5, 6],
  [5, 7], [6, 8], [7, 9], [8, 10], [9, 11], [10, 12], [11, 13], [8, 14],
  [9, 14], [14, 17], [10, 15], [11, 16], [15, 12], [16, 13], [12, 20],
  [13, 21], [3, 18], [4, 19], [18, 20], [19, 21], [6, 18], [7, 19],
];

export function createWorld(scene) {
  const group = new THREE.Group();
  scene.add(group);

  const materials = {};
  for (const name of Object.keys(PALETTE)) {
    materials[name] = new THREE.MeshStandardMaterial({
      color: new THREE.Color(PALETTE[name]),
      roughness: name === 'accent' || name === 'ink' ? 0.55 : 0.92,
      metalness: 0.03,
    });
  }

  const colliders = [];
  const shootables = [];

  function box(width, height, depth, x, y, z, material) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), materials[material]);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    colliders.push(new THREE.Box3().setFromObject(mesh));
    shootables.push(mesh);
    return mesh;
  }

  // A flat visual strip: paint on the floor, never a collider or a bullet stop.
  function strip(width, depth, x, z, material) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, 0.02, depth), materials[material]);
    mesh.position.set(x, 0.01, z);
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  }

  // Floor and outer walls, 5 m high, open to the dusk sky.
  box(48.4, 0.4, 36.4, 0, -0.2, 0, 'canvas');
  box(0.4, 5, 36.4, -24.2, 2.5, 0, 'surface');
  box(0.4, 5, 36.4, 24.2, 2.5, 0, 'surface');
  box(48.4, 5, 0.4, 0, 2.5, -18.2, 'surface');
  box(48.4, 5, 0.4, 0, 2.5, 18.2, 'surface');

  // Mid wall at z = -3, with two gaps (the A and B pushes) and a centre pillar.
  box(16, 3.4, 1, -16, 1.7, -3, 'surface');
  box(16, 3.4, 1, 16, 1.7, -3, 'surface');
  box(3, 3.4, 1, 0, 1.7, -3, 'hairline');
  // Second wall at z = 5, gaps on the flanks, so mid is a real lane, not a corridor.
  box(14, 3.4, 1, -17, 1.7, 5, 'surface');
  box(6, 3.4, 1, 0, 1.7, 5, 'hairline');
  box(14, 3.4, 1, 17, 1.7, 5, 'surface');

  // Site A cover: a tall container, crates to crouch behind, a low wall to peek over.
  box(2.4, 2.4, 2.4, -14, 1.2, -12, 'accent');
  box(1.2, 1.1, 1.2, -16, 0.55, -8, 'hairline');
  box(1.2, 1.1, 1.2, -18, 0.55, -12, 'hairline');
  box(3.6, 1.1, 1.2, -17.5, 0.55, -6.5, 'hairline');
  // Site B, mirrored.
  box(2.4, 2.4, 2.4, 14, 1.2, -12, 'accent');
  box(1.2, 1.1, 1.2, 16, 0.55, -8, 'hairline');
  box(1.2, 1.1, 1.2, 18, 0.55, -12, 'hairline');
  box(3.6, 1.1, 1.2, 17.5, 0.55, -6.5, 'hairline');

  // Mid and flank cover: crates, a container, pillars to break sightlines.
  box(1.2, 1.1, 1.2, 0, 0.55, 2, 'hairline');
  box(1.2, 1.1, 1.2, -6, 0.55, -6, 'hairline');
  box(1.2, 1.1, 1.2, 6, 0.55, -6, 'hairline');
  box(2.4, 2.4, 2.4, -13, 1.2, 2, 'surface');
  box(2.4, 2.4, 2.4, 13, 1.2, 2, 'surface');
  box(1.6, 1.6, 1.6, -9, 0.8, 9, 'hairline');
  box(1.6, 1.6, 1.6, 9, 0.8, 9, 'hairline');
  box(1.2, 4, 1.2, -20, 2, 0, 'hairline');
  box(1.2, 4, 1.2, 20, 2, 0, 'hairline');
  box(1.8, 0.9, 1.8, 0, 0.45, -15, 'hairline');
  box(2.4, 0.9, 1.2, -3, 0.45, 12, 'hairline');
  box(2.4, 0.9, 1.2, 3, 0.45, 12, 'hairline');

  // Lane markings on the floor: mid in accent, the site approaches in muted.
  strip(1.2, 30, 0, 0, 'accent');
  strip(1.2, 10, -16, -2, 'muted');
  strip(1.2, 10, 16, -2, 'muted');

  // Site rings and floating letters, so a site reads at a glance from anywhere.
  for (const site of Object.values(SITES)) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(2.2, 2.6, 40),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(PALETTE.site), transparent: true, opacity: 0.55, side: THREE.DoubleSide }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(site.x, 0.03, site.z);
    group.add(ring);
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = PALETTE.site;
    ctx.font = 'bold 96px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(site.name, 64, 68);
    const texture = new THREE.CanvasTexture(canvas);
    const label = new THREE.Mesh(
      new THREE.PlaneGeometry(2.4, 2.4),
      new THREE.MeshBasicMaterial({ map: texture, transparent: true, side: THREE.DoubleSide, depthWrite: false }),
    );
    label.position.set(site.x, 3.4, site.z);
    group.add(label);
  }

  // Dusk light: a warm low key from the south-west, a cool fill, and a sky gradient.
  const sky = new THREE.HemisphereLight(new THREE.Color('#ffd9a0'), new THREE.Color(PALETTE.canvas), 0.9);
  scene.add(sky);
  const key = new THREE.DirectionalLight(new THREE.Color('#ffb45e'), 2.4);
  key.position.set(-14, 16, 12);
  key.target.position.set(0, 0, -4);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -28;
  key.shadow.camera.right = 28;
  key.shadow.camera.top = 24;
  key.shadow.camera.bottom = -24;
  key.shadow.camera.far = 60;
  key.shadow.bias = -0.0006;
  scene.add(key, key.target);
  const fill = new THREE.DirectionalLight(new THREE.Color(PALETTE.muted), 0.5);
  fill.position.set(10, 9, -12);
  scene.add(fill);
  for (const site of Object.values(SITES)) {
    const glow = new THREE.PointLight(new THREE.Color(PALETTE.site), 6, 12);
    glow.position.set(site.x, 3, site.z);
    scene.add(glow);
  }

  return { colliders, shootables, group, sites: SITES, spawnsV: SPAWNS_V, spawnsC: SPAWNS_C, waypoints: WAYPOINTS, edges: EDGES };
}
