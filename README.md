# SNES Game Maker

Version 0.37.0

A self-contained, mobile-friendly studio for building real Super Nintendo games in the browser. Design a side-scrolling platformer or a vertical shoot 'em up, paint your own 16×16 pixel art, and export a finished **1 MiB (8 Mbit) LoROM `.sfc` ROM** that boots in Snes9x, bsnes/higan, Mesen-S, RetroArch, SNES9x EX+ and flash cartridges — no BIOS, patcher or toolchain needed.

Everything runs client-side and saves locally in the browser. No build step, no server, no dependencies.

## Using the studio

1. Open `index.html` (or tap **Run** in FreeMilk, or launch the Windows desktop app).
2. Tap **Test Play Game** on the home screen to jump straight into the built-in **Stonkies Journey** demo game in the browser emulator, or **Test Play** in the editor to test the selected stage of the game you are working on. On a phone or tablet the test player shows an on-screen virtual pad and buttons under the game. Select any stage in Design and the editor's **Test Stage** button starts the test ROM from that stage.
3. Pick **Platformer** or **Space Shooter** — each starts with a complete playable sample game.
4. **Design** — paint terrain, hazards and markers with the brush palette. Use the **stage bar** above the canvas to add (up to 60), duplicate, reorder and delete stages and to switch between them. Platformer stages are **five times longer than before (320 × 16 tiles, 5120 px wide — 20 screens)**. A live marker counter in the corner of the preview shows how many markers you have placed in the current stage (against the ROM budget of 127 for platformer or 48 for Space Shooter); it is editor-only and never written into the exported ROM. Use **Art** to repaint any tile, sprite or palette colour. Use **Music** to compose an eight-bar, 128-step lead-and-bass chiptune with the piano keyboard, preview it, and choose it as the exported track. Use **Settings** to change the project name, in-game title, starting hearts, sound effects and music, cartridge ROM properties (maker code, game code, revision, region and release date), and to export or import a project `.json` backup.
5. **Export ROM** — download the `.sfc` file or tap **Test in browser** to run it in an EmulatorJS-powered snes9x core (needs an internet connection on first launch).

Saved games live in `localStorage`. Edits are saved automatically.

### Playing on a phone

On a phone or tablet, **Test Play** and **Test in browser** open a full-screen test player with the game above and an on-screen virtual pad docked along the bottom of the screen, so the controls never cover the game:

- The **D-pad** on the left moves (it handles diagonals, so the Space Shooter can fly in any direction).
- **Select** and **Start** sit in the middle; **X**, **Y**, **A** and **B** are on the right.
- Buttons map to the SNES controls: D-pad move, A/B jump or confirm, X run faster, Y fire the blaster, Start begins the game. Every finger is tracked separately, so you can hold the D-pad and press **X** (run), **A/B** (jump) and **Y** (fire) at the same time.
- The pad only appears on touch devices; EmulatorJS's own overlay touch pad is hidden there so nothing covers the game. Bluetooth and USB pads still work alongside it.

### Playing with a Bluetooth or USB controller

**Test in browser** and the Windows desktop app both use the browser Gamepad API, so Bluetooth and USB pads work directly:

- Pair the pad with your phone or computer (Xbox, DualSense/DualShock, Switch Pro and most generic Bluetooth controllers), then press any button on it to wake it.
- Open **Test in browser** (or the desktop app), tap **Play** in the emulator and press a button on the pad. The emulator picks the pad up automatically — the status pill in the emulator footer turns green and names the connected controller.
- Controls map the usual way: D-pad or left stick to move, A (bottom face button) jumps / confirms and B also jumps in the platformer, X runs faster and gives a slightly higher jump, Y fires the blaster once collected, and Start starts the game. The emulator's gamepad button (the controller icon in its menu bar) lets you remap or pick which player uses which pad.
- If the studio is embedded on another site and the embed blocks controller access, the status pill says so — open the page in its own tab and the pad works again.

### Controls in exported games

| Game | Controls |
| --- | --- |
| Platformer | D-pad left/right to move · A or B to jump (hold for a higher jump; release early for a short hop) · hold X to run faster and jump slightly higher · Y fires a bullet after collecting a Blaster power-up · stomp enemies from above · Start/A/B on the title screen |
| Space Shooter | D-pad to fly in all directions · lasers fire automatically · Start/A/B on the title screen |

Keyboard (arrow keys, X/Z/A/S, Enter) works alongside pads in the emulator, the browser build and the desktop app. On a phone or tablet, use the on-screen D-pad and buttons shown under the emulator in **Test Play** and **Test in browser**.

## What the exported ROM contains

- **Format:** 1 MiB (8 Mbit) LoROM, map mode `$20`, selectable region (North America / Japan / Europe and more), no SRAM.
- **Header:** 21-character title, expanded header at `$7FB0–$7FBF` with your maker code (2 characters) and game code (3 characters plus the region letter), revision byte, editable country/region code at `$7FD9`, an optional release date in the spare `$7FE0–$7FE3` bytes, fixed ROM-size fields, and valid checksum and complement at `$7FDC–$7FDF` (sum of all bytes = `$FFFF`).
- **Vectors:** RESET `$8000`, NMI and IRQ handlers in bank 0.
- **Display:** 256×224, 60 Hz, BG Mode 1 with 16×16 background tiles (up to 64 tile graphics, 4bpp, 16 colours), 4bpp 16×16 OAM sprites and an 8×8 font for the HUD/messages.
- **Engine:** A custom 65816 program assembled at export time by the built-in two-pass assembler (`js/snes/assembler.js`). It handles PPU/DMA uploads, VBlank NMI, manual controller polling, fixed-point physics, tile collision, enemies, collisions, scoring (BCD), HUD sprites and title/win/ending/game-over screens.
- **Stages:** Each project can hold **up to 60 stages**. A 1 MiB LoROM has 31 stage banks in banks 1–31; every stage's tilemap, collision map, spawn table and moving-cloud table are packed there and streamed in when the stage loads, so bank 0 stays free for the engine.
- **Sound effects and music:** A compact SPC700 driver (assembled at export time in `js/snes/spc.js`) is uploaded to the APU at boot. It plays short 16-bit-style effects on the S-DSP (jump, stomp, coin pickup, shots, enemy hits, death jingle and stage clear) and one looping chiptune background track per game type using two dedicated music voices. **Sound effects** and **Music** can each be turned off in Settings for the exported ROM (when both are off, the upload and APU data are left out of the cartridge entirely).

### Platformer engine

- **Five-times-longer stages:** 320×16 tile level (5120 px wide, 16 px tiles) with horizontal camera scrolling. The engine streams one 16-tile map column at a time into a 32-column VRAM ring during vblank, so a stage can be as long as the ROM allows without extra scrolling hardware.
- 3-bit fixed-point physics (1 px = 8 units): 1.5 px/frame walk, 2.5 px/frame sprint while holding X, ~4.5-tile jump (slightly higher when sprinting), gravity, short-hop cut-off, tile collision.
- **Hero animation:** a three-frame run cycle (**Hero Run 1–3**, paintable in the Art tab) plays while the hero runs on the ground; standing and airborne poses use the idle **Hero** frame.
- Patrol enemies (Slime 100 pts, Spiker 200 pts) turn at walls and ledges. The **Bouncer** (200 pts) hops up and down in place, and the **Flyer** (150 pts) loops diagonally through the air around its marker ignoring terrain. Five more enemy types are available in the marker palette: the **Hopper** (200 pts) leaps along its platform, the **Spitter** (250 pts) shoots slow projectiles toward the hero, the **Charger** (300 pts) charges when the hero is near, the **Phantom** (250 pts) drifts through walls toward the hero, and the **Bomber** (300 pts) flies overhead and drops bombs. Stomp them by falling onto them; walking into them costs a heart. All of them can also be destroyed with the blaster.
- **Death sequence:** Losing a heart starts a short death sequence — the hero pops up and tumbles off screen to a falling death jingle while the action freezes, then respawns at the last checkpoint with brief invincibility while every enemy returns to its starting spot and defeated enemies come back to life. Losing the last heart plays the same sequence before the GAME OVER screen appears.
- Coins (+10), hearts (+1 heart), hazards (spikes/lava) and a Goal Flag (+1000, clears the stage).
- Up to 127 markers (Start, Goal, Checkpoints, enemies, collectibles, moving platforms, springs, turrets and the Blaster power-up), 128 active entity slots. The collision map lives in the SNES's upper WRAM and spawn records are streamed from the stage bank as the level loads.
- **Blaster power-up:** collect the Blaster marker to arm the hero's gun for the rest of the stage (the bullet icon appears beside the hearts). Press Y to fire up to four 8x8 bullets at a time in the facing direction; they destroy enemies and turrets and stop at solid tiles.
- **Custom enemies:** the Art tab's sprite list includes five empty animated slots (**Custom Enemy 1–5**), each with three paintable frames. Paint them, then place **Custom 1–5** markers in Design: each patrols and turns at walls and ledges, cycles through its three frames, and can be stomped or shot just like a Slime.
- **Checkpoints:** Paint a Checkpoint marker in Design; touching it lights the flag and stores it as the hero's respawn point for the rest of the stage, so losing a heart restarts there instead of at Start after the death sequence. Only the most recently reached checkpoint stays lit, and checkpoints reset when the stage loads.
- **Moving platforms, springs and turrets:** Paint their markers in Design, then tap **Inspect** (or paint a new marker) to edit its behaviour in the Inspector: moving platforms shuttle horizontally or vertically with selectable distance and speed; springs launch the hero upward with Low, Medium or High bounce; stationary turrets fire slow projectiles Left, Right or Both at Slow, Normal or Fast rate.
- **Background tiles:** Hill Top, Hill, Far Hill Top and Far Hill paint non-solid scenery behind the action. **Moving Cloud** blocks are lifted into a table at export and drift across the sky as background sprites, behind the terrain and hero. Ten **Castle Picture** tiles (Top 1–5 and Bottom 1–5, ids 22–31) are cut from one 80×32 scene and connect seamlessly when arranged in a 5×2 block to form a giant castle backdrop. Twenty blank **Custom Background** tiles (ids 32–51) can be repainted in the Art tab, renamed, and switched between Solid, Hazard and decorative in tile properties before piecing them together in Design.
- **Animated Spikes:** the Spikes tile alternates between a retracted frame the hero can walk over safely and a popped-up frame that costs a heart. The cycle resets to retracted at the start of every stage; the down frame is derived from the painted Spikes tile so custom edits stay in sync.
- **Coin Blocks:** the **Coin Block** terrain tile is a solid gold block that can be bumped from underneath a few times — each hit knocks a coin out of its top (+10 points and the coin sound), and after 5 coins the block is spent (it still bonks, but gives nothing more).
- Tile properties: **Solid** blocks movement, **Hazard** costs a heart.
- **Starter campaign:** New Platformer projects start with **20 long stages**, each 320 tiles wide, built from 64-tile sections of flat runs, coin blocks, lava pits, stair pyramids, sky platforms, pipes, spikes, springs, moving platforms and turrets. The home screen's **Test Play Game** button instead launches the built-in **Stonkies Journey** demo, a four-stage custom-coloured cartridge with its own chiptune.
- Stage Clear shows the score, then Start/A/B loads the next stage carrying score; after the last stage a **YOU WIN!** ending plays.

### Shoot 'em up engine

- Looping 16×16 starfield tile grid (16 tiles across, 256×256 px pattern repeating) scrolling upward.
- 8-bit fixed-point movement (D-pad, clamped to the screen), automatic twin-speed bullets (8 active slots, 9-frame fire interval).
- Wave markers are placed on a 16×16 grid: columns choose horizontal position, rows choose the moment (96 px ≈ 1.6 s per row). Up to 48 wave records + 32 active enemies.
- Enemies: Scout (straight, 100 pts), Weaver (zig-zags and bounces, 150 pts), Tank (5 HP, fires aimed shots, 300 pts), Asteroid (3 HP, 50 pts), Power-Up (collect for +1 heart and 500 pts).
- Enemy bullets (16 slots), invulnerability frames, hit feedback, HUD score/hearts, Game Over and Mission Complete screens (+5000).
- **Boss battle:** Paint a Boss marker on the last wave row (the editor snaps it there, one per stage). The 48×32 multi-part boss glides in with a 48-hit health bar, cycles three attack patterns and awards a big 5000-point reward. Mission Complete only triggers once the boss is destroyed and every wave has spawned.
- **Custom enemies:** five empty animated slots (**Custom Enemy 1–5**, three frames each) are included in the Space Shooter Art sprites. Place the matching **Custom 1–5** wave markers and they fly straight down while cycling their painted frames (100 points each).
- Mission Complete loads the next stage with its own starfield and waves, carrying score; after the final stage an **ALL CLEAR!** ending plays.

## Current limits

- Audio: sound effects and one looping chiptune track per game type are included; music starts on the title screen and fades out on Game Over or stage clear.
- Up to 60 stages per project; the platformer map is 320 tiles wide (5120 px) and 16 tiles tall, the shmup background is a 16×16 repeating pattern. Each stage exports up to 127 platformer entity markers or 48 shmup wave markers, and 16 moving-cloud blocks. The SNES draws at most 128 sprites in one frame, so very dense single-screen clusters still share that sprite budget with the HUD and effects.
- One shared 16-colour background palette and one shared 16-colour sprite palette per project (64 background tile graphics).
- In-browser play loads EmulatorJS from its CDN, so it needs a connection the first time; downloaded `.sfc` files work offline in any SNES emulator.
- Projects stay in this browser unless you save a `.json` backup from Settings; there is no cloud sync.

## Windows desktop app and browser build

The same studio ships two ways:

- **Browser game (GameJolt HTML5 build):** a zip of `index.html`, `css/`, `js/` and the two icon files with `index.html` at the root. GitHub Actions (`.github/workflows/windows-exe.yml`) packages it as `SNES-Game-Maker-HTML5.zip` and publishes it to the `dist` branch, where the GameJolt HTML5 upload picks it up. Nothing to build — it runs in the browser, with Bluetooth/USB pads working in **Test in browser** whenever the host page allows the Gamepad API.
- **Windows `.exe`:** a small Tauri (WebView2) wrapper in `desktop/`. GitHub Actions builds a standalone `SNES-Game-Maker-Windows.exe` and publishes it to the `dist` branch alongside the browser zip, where the GameJolt desktop upload picks it up. The desktop app uses the same Gamepad API through WebView2, so paired Bluetooth controllers work there too.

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
js/snes/header.js     Cartridge header metadata: maker/game codes, regions, revisions
desktop/              Tauri Windows wrapper (main.rs, tauri.conf.json)
.github/workflows/    GitHub Actions build that produces the Windows .exe and browser HTML5 zip
```

The `.sfc` output is a normal, headerless Super Nintendo ROM image: load it directly in an emulator or copy it to a flash cartridge's SD card.
