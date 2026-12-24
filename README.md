# SNES Game Maker

A self-contained, mobile-friendly studio for building real Super Nintendo games in the browser. Design a side-scrolling platformer or a vertical shoot 'em up, paint your own 16×16 pixel art, and export a finished **256 KiB LoROM `.sfc` ROM** that boots in Snes9x, bsnes/higan, Mesen-S, RetroArch, SNES9x EX+ and flash cartridges — no BIOS, patcher or toolchain needed.

Everything runs client-side and saves locally in the browser. No build step, no server, no dependencies.

## Using the studio

1. Open `index.html` (or tap **Run** in FreeMilk, or launch the Windows desktop app).
2. Tap **Test Play Game** on the home screen to jump straight into the sample cartridge in the browser emulator, or **Test Play** in the editor to test the game you are working on.
3. Pick **Platformer** or **Space Shooter** — each starts with a complete playable sample game.
4. **Design** — paint terrain, hazards and markers with the brush palette. Use the **stage bar** above the canvas to add (up to 10), duplicate, reorder and delete stages and to switch between them. Use **Art** to repaint any tile, sprite or palette colour. Use **Settings** to change the project name, in-game title, starting hearts, sound effects and music.
5. **Export ROM** — download the `.sfc` file or tap **Test in browser** to run it in an EmulatorJS-powered snes9x core (needs an internet connection on first launch).

Saved games live in `localStorage`. Edits are saved automatically.

### Playing with a Bluetooth or USB controller

**Test in browser** and the Windows desktop app both use the browser Gamepad API, so Bluetooth and USB pads work directly:

- Pair the pad with your phone or computer (Xbox, DualSense/DualShock, Switch Pro and most generic Bluetooth controllers), then press any button on it to wake it.
- Open **Test in browser** (or the desktop app), tap **Play** in the emulator and press a button on the pad. The emulator picks the pad up automatically — the status pill in the emulator footer turns green and names the connected controller.
- Controls map the usual way: D-pad or left stick to move, A (bottom face button) jumps / confirms and B also jumps in the platformer, Start starts the game. The emulator's gamepad button (the controller icon in its menu bar) lets you remap or pick which player uses which pad.
- If the studio is embedded on another site and the embed blocks controller access, the status pill says so — open the page in its own tab and the pad works again.

### Controls in exported games

| Game | Controls |
| --- | --- |
| Platformer | D-pad left/right to move · A or B to jump (hold for a higher jump; release early for a short hop) · stomp enemies from above · Start/A/B on the title screen |
| Space Shooter | D-pad to fly in all directions · lasers fire automatically · Start/A/B on the title screen |

Keyboard (arrow keys, X/Z/A/S, Enter) works alongside pads in the emulator, the browser build and the desktop app.

## What the exported ROM contains

- **Format:** 256 KiB (2 Mbit) LoROM, map mode `$20`, North America / NTSC, no SRAM.
- **Header:** 21-character title, fixed ROM-size/region fields, valid checksum and complement at `$7FDC–$7FDF` (sum of all bytes = `$FFFF`).
- **Vectors:** RESET `$8000`, NMI and IRQ handlers in bank 0.
- **Display:** 256×224, 60 Hz, BG Mode 1 with 16×16 background tiles (4bpp, 16 colours), 4bpp 16×16 OAM sprites and an 8×8 font for the HUD/messages.
- **Engine:** A custom 65816 program assembled at export time by the built-in two-pass assembler (`js/snes/assembler.js`). It handles PPU/DMA uploads, VBlank NMI, manual controller polling, fixed-point physics, tile collision, enemies, collisions, scoring (BCD), HUD sprites and title/win/ending/game-over screens.
- **Stages:** Each project can hold **up to 10 full stages**. Every stage's tilemap, collision map and spawn/wave table are packed into LoROM banks 1+ and streamed in when the stage loads, so bank 0 stays free for the engine.
- **Sound effects and music:** A compact SPC700 driver (assembled at export time in `js/snes/spc.js`) is uploaded to the APU at boot. It plays short 16-bit-style effects on the S-DSP (jump, stomp, coin pickup, shots, enemy hits and stage clear) and one looping chiptune background track per game type using two dedicated music voices. **Sound effects** and **Music** can each be turned off in Settings for the exported ROM (when both are off, the upload and APU data are left out of the cartridge entirely).

### Platformer engine

- 64×16 tile level (1024 px wide, 16 px tiles) with horizontal camera scrolling.
- 6-bit fixed-point physics: 1.5 px/frame run, ~5-tile jump, gravity, short-hop cut-off, tile collision.
- Patrol enemies (Slime 100 pts, Spiker 200 pts) turn at walls and ledges. Stomp them by falling onto them; walking into them costs a heart.
- Coins (+10), hearts (+1 heart), hazards (spikes/lava) and a Goal Flag (+1000, clears the stage).
- Up to 31 markers (Start, Goal, enemies, collectibles, moving platforms, springs and turrets), 32 active entity slots.
- **Moving platforms, springs and turrets:** Paint their markers in Design, then tap **Inspect** (or paint a new marker) to edit its behaviour in the Inspector: moving platforms shuttle horizontally or vertically with selectable distance and speed; springs launch the hero upward with Low, Medium or High bounce; stationary turrets fire slow projectiles Left, Right or Both at Slow, Normal or Fast rate.
- Tile properties: **Solid** blocks movement, **Hazard** costs a heart.
- Stage Clear shows the score, then Start/A/B loads the next stage carrying score; after the last stage a **YOU WIN!** ending plays.

### Shoot 'em up engine

- Looping 16×16 starfield tile grid (16 tiles across, 256×256 px pattern repeating) scrolling upward.
- 8-bit fixed-point movement (D-pad, clamped to the screen), automatic twin-speed bullets (8 active slots, 9-frame fire interval).
- Wave markers are placed on a 16×16 grid: columns choose horizontal position, rows choose the moment (96 px ≈ 1.6 s per row). Up to 48 wave records + 32 active enemies.
- Enemies: Scout (straight, 100 pts), Weaver (zig-zags and bounces, 150 pts), Tank (5 HP, fires aimed shots, 300 pts), Asteroid (3 HP, 50 pts), Power-Up (collect for +1 heart and 500 pts).
- Enemy bullets (16 slots), invulnerability frames, hit feedback, HUD score/hearts, Game Over and Mission Complete screens (+5000).
- **Boss battle:** Paint a Boss marker on the last wave row (the editor snaps it there, one per stage). The 48×32 multi-part boss glides in with a 48-hit health bar, cycles three attack patterns and awards a big 5000-point reward. Mission Complete only triggers once the boss is destroyed and every wave has spawned.
- Mission Complete loads the next stage with its own starfield and waves, carrying score; after the final stage an **ALL CLEAR!** ending plays.

## Current limits

- Audio: sound effects and one looping chiptune track per game type are included; music starts on the title screen and fades out on Game Over or stage clear.
- Up to 10 stages per project; fixed grid sizes (no scrolling level editor beyond the 1024 px platformer width or the 16×16 shmup pattern).
- One shared 16-colour background palette and one shared 16-colour sprite palette per project.
- In-browser play loads EmulatorJS from its CDN, so it needs a connection the first time; downloaded `.sfc` files work offline in any SNES emulator.
- No project import/export or cloud sync yet (projects stay in this browser).

## Windows desktop app and browser build

The same studio ships two ways:

- **Browser game (GameJolt HTML5 build):** a zip of `index.html`, `css/` and `js/` with `index.html` at the root. Nothing to build — publish it as the game's HTML5 build and it runs in the browser, with Bluetooth/USB pads working in **Test in browser** whenever the host page allows the Gamepad API.
- **Windows `.exe`:** a small Tauri (WebView2) wrapper in `desktop/`. GitHub Actions (`.github/workflows/windows-exe.yml`) copies the studio into the desktop shell, builds a standalone `SNES-Game-Maker-Windows.exe` and publishes it to the `dist` branch, where the GameJolt upload picks it up. The desktop app uses the same Gamepad API through WebView2, so paired Bluetooth controllers work there too.

## Project layout

```
index.html            App shell
css/app.css           Studio styling (mobile-first, dark 16-bit theme)
js/app.js             UI, state, editors, export panel, emulator modal
js/art.js             Default palettes, procedural pixel art, starter games
js/font.js            5×7 bitmap font shared by previews and SNES text
js/render.js          Canvas preview and pixel-editor drawing helpers
js/snes/assembler.js  Two-pass 65816 assembler (label resolution, branches)
js/snes/spc.js        SPC700 sound-effect and music driver, BRR waveforms, tracks and SFX scripts
js/snes/encode.js     Tile/sprite/4bpp/tilemap/palette/font encoders
js/snes/common.js     Shared 65816 runtime: PPU setup, DMA, input, OAM, HUD
js/snes/platformer.js Platformer engine source generator
js/snes/shmup.js      Shoot 'em up engine source generator
js/snes/rom.js        ROM builder, header/checksum, validation warnings
desktop/              Tauri Windows wrapper (main.rs, tauri.conf.json)
.github/workflows/    GitHub Actions build that produces the Windows .exe
```

The `.sfc` output is a normal, headerless Super Nintendo ROM image: load it directly in an emulator or copy it to a flash cartridge's SD card.
