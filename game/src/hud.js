// The DOM HUD: crosshair, hit marker, health, ammo, money, timer, team scores,
// kill feed, buy menu, minimap and the overlay panels. It never touches the
// simulation; game.js pushes numbers in and reads the play callback out.
import { WEAPONS, GRENADE_PRICE, ARMOR_PRICE } from './weapon.js';

const COPY = {
  start: {
    title: 'Ember Yard',
    copy: 'Vanguard vs Cinder, first to 5 rounds. Plant the charge at A or B, or eliminate the other team. Buy in the freeze time, then push.',
    action: 'Click to play',
  },
  paused: { title: 'Ember Yard', copy: 'Paused. Click to resume.', action: 'Click to resume' },
  roundEnd: { title: 'Round over', copy: '', action: 'Next round' },
  matchEnd: { title: 'Match over', copy: '', action: 'Play again' },
};

export function createHud() {
  const $ = (id) => document.getElementById(id);
  const overlay = $('overlay');
  const title = $('overlay-title');
  const copy = $('overlay-copy');
  const play = $('play');
  const ammoMag = $('ammo-mag');
  const ammoReserve = $('ammo-reserve');
  const ammoBox = $('ammo');
  const hitmarker = $('hitmarker');
  const crosshair = $('crosshair');
  const healthFill = $('health-fill');
  const healthNum = $('health-num');
  const moneyEl = $('money');
  const timerEl = $('timer');
  const roundEl = $('round');
  const scoreV = $('score-v');
  const scoreC = $('score-c');
  const weaponEl = $('weapon-name');
  const bombEl = $('bomb-status');
  const bannerEl = $('banner');
  const bannerText = $('banner-text');
  const bannerSub = $('banner-sub');
  const killfeed = $('killfeed');
  const buyPanel = $('buy');
  const buyMoney = $('buy-money');
  const plantBar = $('plant-bar');
  const plantFill = $('plant-fill');
  const damageEl = $('damage');
  const minimap = $('minimap');
  const mapCtx = minimap ? minimap.getContext('2d') : null;
  let hitTimer = 0;
  let bannerTimer = 0;
  let last = {};

  function setText(el, key, value) {
    if (!el || last[key] === value) return;
    last[key] = value;
    el.textContent = value;
  }

  return {
    setAmmo(mag, reserve) {
      setText(ammoMag, 'mag', String(mag));
      setText(ammoReserve, 'res', `/ ${reserve}`);
      ammoBox.classList.toggle('empty', mag === 0);
    },
    setHealth(hp, armor) {
      setText(healthNum, 'hp', `${Math.max(0, Math.ceil(hp))}${armor > 0 ? ` +${Math.ceil(armor)}` : ''}`);
      healthFill.style.width = `${Math.max(0, Math.min(100, hp))}%`;
      healthFill.classList.toggle('low', hp <= 30);
    },
    setMoney(value) {
      setText(moneyEl, 'money', `$${value}`);
      setText(buyMoney, 'buymoney', `$${value} — press 1-5 to buy, B to close`);
    },
    setTimer(seconds, phase) {
      const mm = Math.floor(Math.max(0, seconds) / 60);
      const ss = String(Math.floor(Math.max(0, seconds) % 60)).padStart(2, '0');
      setText(timerEl, 'timer', `${mm}:${ss}`);
      timerEl.classList.toggle('buy', phase === 'buy');
    },
    setRound(n) { setText(roundEl, 'round', `ROUND ${n}`); },
    setScore(v, c) {
      setText(scoreV, 'sv', String(v));
      setText(scoreC, 'sc', String(c));
    },
    setWeapon(name, grenades) {
      setText(weaponEl, 'wpn', `${name}${grenades > 0 ? `  ·  ${grenades}× grenade (G)` : ''}`);
    },
    setBomb(text) { setText(bombEl, 'bomb', text); },
    setPlantProgress(frac) {
      if (frac === null) { plantBar.hidden = true; return; }
      plantBar.hidden = false;
      plantFill.style.width = `${Math.round(frac * 100)}%`;
    },
    setCrosshairSpread(px) {
      crosshair.style.setProperty('--gap', `${px}px`);
    },
    hitMarker(killed, holdMs = 90) {
      hitmarker.classList.add('on');
      hitmarker.classList.toggle('kill', killed);
      clearTimeout(hitTimer);
      hitTimer = setTimeout(() => hitmarker.classList.remove('on', 'kill'), holdMs);
    },
    damageFlash() {
      damageEl.classList.add('on');
      setTimeout(() => damageEl.classList.remove('on'), 180);
    },
    banner(text, sub = '', holdMs = 2600) {
      bannerText.textContent = text;
      bannerSub.textContent = sub;
      bannerEl.hidden = false;
      clearTimeout(bannerTimer);
      bannerTimer = setTimeout(() => { bannerEl.hidden = true; }, holdMs);
    },
    killfeed(killer, victim, headshot, killerTeam) {
      const row = document.createElement('div');
      row.className = `feed-row ${killerTeam === 'V' ? 'v' : 'c'}`;
      row.textContent = `${killer} ${headshot ? '◎' : '×'} ${victim}`;
      killfeed.prepend(row);
      while (killfeed.children.length > 5) killfeed.removeChild(killfeed.lastChild);
      setTimeout(() => row.remove(), 6000);
    },
    showBuy(show) { buyPanel.hidden = !show; },
    buyRows() {
      return [
        ['1', WEAPONS.smg.name, WEAPONS.smg.price],
        ['2', WEAPONS.rifle.name, WEAPONS.rifle.price],
        ['3', WEAPONS.shotgun.name, WEAPONS.shotgun.price],
        ['4', WEAPONS.sniper.name, WEAPONS.sniper.price],
        ['5', 'HE grenade', GRENADE_PRICE],
        ['6', 'Kevlar vest', ARMOR_PRICE],
      ];
    },
    drawMinimap(playerPos, yaw, bots, sites, bombSite) {
      if (!mapCtx) return;
      const W = minimap.width;
      const H = minimap.height;
      const sx = (x) => ((x + 24) / 48) * W;
      const sy = (z) => ((z + 18) / 36) * H;
      mapCtx.clearRect(0, 0, W, H);
      mapCtx.fillStyle = 'rgba(20,22,26,0.85)';
      mapCtx.fillRect(0, 0, W, H);
      mapCtx.strokeStyle = 'rgba(233,230,223,0.25)';
      mapCtx.strokeRect(1, 1, W - 2, H - 2);
      for (const site of Object.values(sites)) {
        mapCtx.fillStyle = 'rgba(125,216,125,0.5)';
        mapCtx.fillRect(sx(site.minX), sy(site.minZ), sx(site.maxX) - sx(site.minX), sy(site.maxZ) - sy(site.minZ));
        mapCtx.fillStyle = '#7dd87d';
        mapCtx.font = 'bold 11px sans-serif';
        mapCtx.fillText(site.name, sx(site.x) - 3, sy(site.z) + 4);
      }
      if (bombSite) {
        mapCtx.fillStyle = '#f0a830';
        mapCtx.beginPath();
        mapCtx.arc(sx(bombSite.x), sy(bombSite.z), 4, 0, Math.PI * 2);
        mapCtx.fill();
      }
      for (const bot of bots) {
        if (!bot.alive) continue;
        mapCtx.fillStyle = bot.team === 'V' ? '#4da3ff' : '#ff5a4e';
        mapCtx.beginPath();
        mapCtx.arc(sx(bot.pos.x), sy(bot.pos.z), 3, 0, Math.PI * 2);
        mapCtx.fill();
      }
      if (playerPos) {
        mapCtx.save();
        mapCtx.translate(sx(playerPos.x), sy(playerPos.z));
        mapCtx.rotate(Math.atan2(-Math.sin(yaw), -Math.cos(yaw)) + Math.PI / 2);
        mapCtx.fillStyle = '#e9e6df';
        mapCtx.beginPath();
        mapCtx.moveTo(0, -6);
        mapCtx.lineTo(4, 5);
        mapCtx.lineTo(-4, 5);
        mapCtx.closePath();
        mapCtx.fill();
        mapCtx.restore();
      }
    },
    showOverlay(mode, text) {
      const item = COPY[mode];
      title.textContent = item.title;
      copy.textContent = text ?? item.copy;
      play.textContent = item.action;
      overlay.hidden = false;
      play.focus();
    },
    hideOverlay() { overlay.hidden = true; },
    onPlay(handler) { play.addEventListener('click', handler); },
  };
}
