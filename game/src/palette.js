// The look plan, in one place. Six base values and one accent hue; the lighting makes
// every shade the game needs. Team colours are the only additions: Vanguard blue for
// the player's team, Cinder red for the enemy, and a green for the bomb sites.
export const PALETTE = {
  canvas: '#14161a',
  surface: '#1e2228',
  hairline: '#2c323a',
  ink: '#e9e6df',
  muted: '#98a0a8',
  accent: '#f0a830',
  vanguard: '#4da3ff',
  cinder: '#ff5a4e',
  site: '#7dd87d',
};

export function shade(name) {
  return PALETTE[name];
}
