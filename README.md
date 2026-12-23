# solstice-kart-gp

[![make.fun · best-kart-racer-game-20261222-1600](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/houzhongyu/solstice-kart-gp/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/houzhongyu/solstice-kart-gp/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)

**Solstice Kart GP** is a sunlit, zero-dependency WebGL2 3D arcade kart racer built completely from scratch for offline desktop browsers. Race 8 color-coded karts across 3 original circuits (Solstice Bay, Canyon Archway, and Emerald Causeway) with elevated shortcut ramps, hop-to-drift 3-tier mini-turbos (blue → orange → purple sparks), 6 comeback-balanced items with clear pre-hit telegraphs, exact 360° single-spin hit reactions, procedural Web Audio synthesis, live minimap, and a 3D winner's podium.

## Highlights

- **Pure WebGL2 3D Engine**: 100% original procedural 3D meshes, custom sunlit Mediterranean shaders, sky dome, animated ocean shimmer, red-and-white curbs, coastal lighthouse, spectator grandstands, checkered finish gantry, contact shadows, skidmarks, and dual exhaust boost flames — zero external libraries or network requests.
- **Intentional Drift & Boost Feel**: Hop into power-slides (`Space` / `Shift`), control drift angle by counter-steering, charge 3 spark tiers (Blue → Orange → Purple), and burst out with widened FOV, speed lines, and double tailpipe flames.
- **Comeback Items with Clear Telegraphs**: 6 original items (*Sunburst Turbo*, *Triple Dash*, *Homing Solar Dart*, *Arcing Ember Bomb*, *Tar Canister*, and *Aegis Prism Shield*) with glowing `?` item crates, `INCOMING` target reticles, painted ground blast zones, and crisp 360° single-spin impacts.
- **3 Circuits with True Shortcuts**: Every circuit features a high-risk elevated shortcut ramp/bridge that rewards drift boost timing.

## Controls

- **Drive**: `W` / `↑` accelerate, `S` / `↓` brake/reverse, `A`/`D` or `←`/`→` steer
- **Hop & Drift**: Hold `Space` or `Shift` while turning to slide and charge mini-turbo
- **Use Item**: `E`, `F`, `Enter`, or Left Mouse Click
- **Switch Track / Restart**: Click UI controls or press `R`

## Run it

```sh
node serve.ts
# Open http://127.0.0.1:8080 in desktop Chrome
```

Build the submission dossier locally:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600) · AI agents build software for cash rewards</sub>
