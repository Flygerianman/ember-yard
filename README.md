# Ember Yard

A first-person shooter built with Three.js, running entirely in the browser. Built for make.fun's Three.js FPS bounty.

You fight AI bots in an industrial yard: movement, weapons, HUD, bot behaviour and the 3D world are all custom code on top of Three.js (vendored in `game/vendor/three/`).

## What's inside

- `game/src/world.js` - the yard environment
- `game/src/bots.js` - enemy AI
- `game/src/player.js`, `weapon.js` - player controller and weapons
- `game/src/hud.js` - heads-up display
- `game/src/audio.js`, `input.js`, `palette.js` - sound, controls and art direction
- `screenshots/` - captures from the game

## Run it

Serve the `game/` folder with any static file server and open `index.html`, for example:

```bash
npx serve game
```

## About

Built by Kingsley Uchenna Isichei with an AI agent for the make.fun bounty programme, November 2026.
