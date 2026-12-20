# Emberwing Courier

[![make.fun bounty](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/bounty/best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/1touhou/best-flight-game-20261220/rank.svg)](https://make.fun/bounty/best-flight-game-20261220-1200)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/1touhou/best-flight-game-20261220/reward.svg)](https://make.fun/bounty/best-flight-game-20261220-1200)

A small flight game for desktop Chrome. Thread ten amber beacon rings over
Ember Vale — a river valley with pine slopes, farm fields, a grass strip and
mountains on both rims — then land the little mail plane back on the strip
before the fuel runs dry. Throttle, pitch and bank all matter: stall too slow,
arrive too steep, or bend the hull on a field, and the mail scatters.

## Play

Serve `game/` with any static HTTP server and open `game/index.html`.
No build step, no network requests, no libraries.

- **W / S** or **↑ / ↓** — pitch
- **A / D** or **← / →** — bank and turn
- **Shift / Ctrl** — throttle up / down
- **Mouse** — gentle steering
- **C** — chase / cockpit camera · **P** — pause · **R** — restart · **M** — sound

The HUD shows a compass tape with heading, speed and altitude tapes, throttle,
fuel and hull bars, the ring count, score and time, and a marker on the next
beacon. The cockpit camera adds lit gauges and an artificial horizon.

## Layout

- `game/index.html` — page frame and briefing cards
- `game/js/main.js` — game loop, missions, screenshot poses
- `game/js/world.js` — Ember Vale terrain, runway, rings, trees, clouds
- `game/js/plane.js` — flight model, fuel, damage, landing and ring rules
- `game/js/render.js` — perspective terrain renderer, aircraft, HUD
- `game/js/input.js` — keyboard and mouse controls
- `game/js/audio.js` — synthesised engine, chime and touchdown sounds
- `main.ts` — hands `game/` and `screenshots/` in with a dossier

## Hand in

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

MIT licensed; see `LICENSE`.
