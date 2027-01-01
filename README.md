# StellarSync

StellarSync is a building-block HUD for Star Citizen's Game Telemetry API. Every telemetry value is a block you place on a grid in the designer, and the HUD shows the layout full screen on the monitor you pick. It was made for the Corsair Xeneon Edge (2560 × 720 touchscreen), but works on any monitor or in a window.

> This project is unofficial and independent. It is neither endorsed nor supported by Roberts Space Industries or Cloud Imperium Games.

## What it does

- **Designer** on your main monitor: drag blocks from the library onto the display, move them, switch each block's view (digits, bar, ring, tape, compass, list…), and set up as many pages as you like.
- **HUD** full screen on the display you choose (or in a window). Changes in the designer show up straight away.
- **The game keeps focus** on Windows when you touch the HUD, so you do not have to click back into it. Because of this the HUD has no taskbar button: use **Show HUD / Hide HUD** in the designer or a Stream Deck key.
- **Setups**: a named set of pages for one screen, which does not have to be connected. Build for the Xeneon Edge on any PC, then export the setup to a file and import it where the screen is. See [Setups](#setups).
- **Pages**: whole screens you swap between, such as a main page, one for flying and one for on foot. Change page from the designer, from a **Page switch** or **Page button** block on the HUD, or from a Stream Deck. With **Auto switch** on, the page you mark for it opens by itself when you board a ship or get out.
- **Stream Deck plugin**: show or hide the HUD, go to the next or previous page, jump to one page, and turn auto switch on or off.
- **Themes**: Terminal (like the in-game terminals), Tiles (like Stream Deck keys), Deep Space, Cockpit (metal panels with recessed screens, like the aircraft-style buttons), or Mixed, where ship and action blocks use Tiles, pilot blocks use Terminal and the rest use Deep Space. Every block, button and section frame follows the page theme, and any of them can have its own.
- **Every telemetry field** has at least one block: flight instruments, assists, gear, ship health, shields, power, warning lights, master mode, quantum travel, location, weapons, countermeasures, vitals, environment, contract, game performance and network.
- **Ship hologram shields**: shield faces drawn around a top-down hologram of your ship. Use your own top-down picture for any ship, or tick **Download ship models from the RSI website** in the designer: the first time you fly a ship, the app then gets that ship's model from the RSI website's holo-viewer, draws it from above and keeps it on your PC. That download is off until you turn it on, because the RSI site is not an official interface for tools. Nothing is bundled. Without either, a generic ship shape is drawn.
- **Touch actions**: tap a block on the HUD to send a game action (gear, lights, doors, power, master mode, flight assists and more). Dangerous ones (eject, self destruct) need a 1.5 second hold.
- **Button looks**: draw any action button as real cockpit hardware (toggle switch, lit push button, guarded switch, rocker, gear lever with three lamps) or as space controls (holo hex pad, bracket key, orbit ring, chamfered plate, energy capsule, hold ring, slide to engage). Wide keys come as a big key, a big key with a hazard frame, or a lift cover for hold-to-confirm actions; there is also a round hold key and a red slide to eject. There is also a flight assist annunciator panel and a NAV/SCM mode selector (rotary knob or split dial).
- **Small buttons**: action, page and split keys also come as a Strip (2×1 squares), and action and page buttons as a Small key (1×1). A standard block is 2×2 squares.
- **Button wording**: buttons say what fits their action, such as Open / Close for doors and Lock / Unlock for locks. Pick another pair under **Wording** in the block's settings.
- **Cockpit blocks**: a split key that sends the game's separate actions for each way (lights on or off, doors open or close, locks, VTOL, decoupled, limiter, G-safe, gear, power systems and more), a bank of four power switches, and a flight instruments block with heading, speed and radar altitude tapes (stacked or in a row).
- **Section frames**: draw a titled frame over some squares to group blocks, like POWER or GEAR on a cockpit panel. In the designer, click an empty part of the display, then **Draw a frame** and drag across the squares.
- **Light colours**: pick colours for each lamp state (On, Moving, Caution, Warning, Armed, Off) for the whole HUD, from presets including a night and a colour-blind safe set, and give any block its own colours.
- **Master caution and warning**: rules for hull, shields, fuel, quantum fuel, the ship's own warning panel, countermeasures, gear up near the ground, health, oxygen, temperature, radiation, food and more. A new alert lights and flashes the cap; tap it to stop the flashing. Each rule can be turned off or given its own limits. An Active alerts block lists what tripped.

- **Log**: a panel with a tab each for missions accepted, missions complete, aUEC in and out, blueprints, items awarded, objectives, and fines. See [Log](#log).

## Set up the game

1. In Star Citizen open **Options › Comms, FOIP, VR & Head Tracking › Game Telemetry** and turn it on.
2. Copy the passphrase shown there into the designer's **Connection** panel (click an empty part of the display preview to see it).
3. For touch actions, also turn on **Game Telemetry Actions** in the game and tick **Send touch actions to the game** in the designer. The game only allows non-combat actions and limits how often they can be sent.

The game streams telemetry on `127.0.0.1:2942` about 20 times a second.

## Setups

A setup is a set of pages made for one screen size. Each keeps its own pages, so switching between them changes nothing in the others.

- **Build without the screen**: pick **+ New setup…** in the **Setup** list and choose the screen, such as *Xeneon Edge · 2560 × 720*, or type another size. While that screen is not connected the HUD stays closed; **Preview HUD** shows it in a window. When the screen is connected, the HUD opens on it.
- **Move it to another PC**: click an empty part of the display, then **Setup › Export…** saves the open setup to a file. On the other PC choose **Import…**. It is added beside the setups already there.
- The file holds the pages, light colours and alert limits. Light colours and alert limits apply to every setup, so the import asks before it changes them. Your passphrase, folders and ship pictures are never in the file.
- **Output display** picks where the HUD opens and does not change the pages. If that display is another size, the pages are scaled to fit. **Setup › Change screen…** refits them, and removes blocks that find no room.

## Pages

- Click a page in the designer to edit it and put it on the HUD. The green dot marks the page on the HUD.
- **+ Add page** adds a blank page, a copy, or a ready-made Main, Flight or On foot page.
- Click an empty part of the display, then use **Page › Open this page by itself** to pick *When I board a ship* or *When I am on foot*. Each can have one page.
- If you change page yourself, your choice stays until you next board or leave a ship.
- A **Page button** opens one page. Click it in the designer to pick the page, its icon, its name (**Label**) and its size (**View**, from Small to Large). It lights up while its page is on the HUD.

## Log

The **Log** block (under *Game and network*) lists what happened since the game started. Tap a tab to open it and the arrows to go back through older lines. Pick which tabs a block shows in its settings, so you can also have one block for blueprints and another for aUEC.

1. In the designer, click an empty part of the display or a Log block and tick **Watch the game log**. It is off until you turn it on.
2. Check **Game folder**. It starts as `C:\Program Files\Roberts Space Industries\StarCitizen\LIVE`. Use **Browse…** if your game is somewhere else. For Linux, see [Linux](#linux-test-version).

Missions, blueprints, items, objectives and fines come from `Game.log`, which the app only reads. They are recognised in the English version of the game.

The game does not write aUEC amounts to that file, so the **aUEC** tab records each rise and fall of your balance from telemetry. It works without the game log, but only sees changes while the app is connected to the game. It cannot tell a payout from a sale or a transfer; when a contract finishes within 10 seconds of a rise, its name is shown beside the amount. Every change is also added to `%APPDATA%/StellarSync/wallet-log.csv`, which opens in a spreadsheet.

## TalonScale Sync

[TalonScale Sync](https://github.com/madiba127/talonscale-sync) is a separate app that records the missions you finish and the blueprints you earn, and sends them to talonscale.org when you press Send there. If you use it, two blocks under *Game and network* show what it is doing:

- **Rank plan**: your plan from the site, its missions with a **+1 Run** button, **Swap plan**, **Mark rank** for a rank you already have, and **Undo last**.
- **Sync**: whether it is recording, the missions and blueprints in this session, the last one, and **Review on PC**, which opens its review screen.

Both need TalonScale Sync running on the same PC, with **Let StellarSync show my plans and session** turned on in its settings. What you tap joins the session there and waits until you review and send it. Nothing can be sent from StellarSync, and it never sees your site key.

## Stream Deck

Needs the Stream Deck app 7.1 or newer on Windows, on the same PC as StellarSync.

1. Double-click `io.github.madiba127.stellarsync.streamDeckPlugin` to install it.
2. Drag the keys you want from the **StellarSync** group: *HUD on / off*, *Go to page*, *Next page*, *Previous page*, *Auto switch on / off*.
3. For *Go to page*, pick the page in the key's settings. StellarSync must be running for the list to fill.

There is nothing to set up between the two. Keys say **Offline** while StellarSync is closed and come back by themselves.

## Linux (test version)

Star Citizen runs on Linux through Wine, and StellarSync runs beside it as a normal Linux app. A player has tested it with the real game on CachyOS with KDE, using the LUG Helper.

1. Make the `.AppImage` file runnable (`chmod +x StellarSync-*.AppImage`, or tick it in the file's properties) and open it. It is for 64-bit Intel and AMD PCs. If it says it cannot mount, install your system's `fuse3` package.
2. Turn on telemetry in the game and copy the passphrase, as in [Set up the game](#set-up-the-game).
3. For the Log block, check **Game folder**. It starts with the folder the [LUG Helper](https://github.com/starcitizen-lug/lug-helper) has saved, or its usual `~/Games/star-citizen`. You can also pick your Wine prefix (the folder that holds `drive_c`).

To look around without the game, start it from a terminal with `--fake-game`. On Wayland desktops the app runs through XWayland, because Wayland itself does not let an app choose which monitor its window opens on. The Stream Deck plugin is for Windows only.

If your system does not let apps make their own sandbox (Ubuntu 24.04 does this by default), the app starts without Chromium's sandbox.

## Run it

Needs [Node.js](https://nodejs.org) 22 or newer.

```sh
npm install
npm start          # build and run against the game
npm run demo       # build and run against a built-in fake game (no Star Citizen needed)
npm run fake-game  # run only the fake game on port 2942, passphrase "demo"
npm test           # unit and integration tests
npm run dist       # Windows installer and portable .exe in release/
npm run dist:linux # Linux AppImage in release/
npm run pack:streamdeck  # Stream Deck plugin in release/
```

On Linux, `%APPDATA%/StellarSync` in this file means `~/.config/StellarSync`. Settings and layouts are saved in `%APPDATA%/StellarSync/settings.json`. The first time a version with the finer grid opens pages from 0.3 or older, it converts them and keeps the old file as `settings-before-0.4.json`. Downloaded ship pictures are cached in `%APPDATA%/StellarSync/cache/ships/`.

## Privacy and data

- Telemetry stays on your PC. The app reads it from the game on `127.0.0.1` and sends it nowhere else.
- `Game.log` is only read if you turn on **Watch the game log**, and nothing from it is saved or sent. Changes of your aUEC balance are saved in `wallet-log.csv` in your app data folder.
- The Stream Deck plugin talks to the app on `127.0.0.1` only. The app picks a free port and a new random key each time it starts, saves them in `%APPDATA%/StellarSync/control.json` while it runs, and refuses anything without the key, web pages included. The link can only show, hide and switch pages; it cannot send game actions or read telemetry.
- The only internet requests are to `robertsspaceindustries.com`, to get the ship list and the model of a ship you fly, and only if you turn on **Download ship models from the RSI website** in the designer. It is off by default.
- Your passphrase, layouts and ship pictures are saved only in your app data folder. Delete that folder to remove them.
- The Rank plan and Sync blocks talk only to the TalonScale Sync app on your own PC, and only while one of them is on a page.
- Support and privacy contact: open an issue on this repository.

## How it is built

| Path | What |
| --- | --- |
| `proto/` | The Game Telemetry API `.proto` files, from CIG's StarDeck plugin repository |
| `src/main/telemetry.ts` | gRPC client: keeps one telemetry stream open, reconnects, sends actions |
| `src/main/ships.ts`, `src/main/ctm.ts` | RSI ship list, model download, OpenCTM decoding and the top-down render |
| `src/shared/blocks.ts` | Every block: which fields it reads and what it shows |
| `src/shared/layout.ts` | The grid, placing blocks, fitting layouts to another display |
| `src/shared/setups.ts` | Setups for each screen, finding the display they go on, and reading and writing setup files |
| `src/shared/lights.ts` | Light colour presets and per-block colours |
| `src/shared/alerts.ts` | Master caution and warning rules |
| `src/shared/pages.ts` | Stepping through pages, and telling ship from on foot for auto switch |
| `src/shared/gamelog.ts`, `src/main/gamelog.ts`, `src/main/wallet.ts` | Reading `Game.log`, aUEC changes, and the Log block |
| `src/shared/sync.ts`, `src/main/synclink.ts`, `src/renderer/syncpanel.ts` | The link to TalonScale Sync, and the Rank plan and Sync blocks |
| `src/shared/control.ts`, `src/main/control.ts` | Show, hide and page commands, and the local link for the Stream Deck plugin |
| `streamdeck/` | The Stream Deck plugin |
| `src/renderer/render.ts` | Draws a block in a theme |
| `src/renderer/looks.ts` | Aircraft-style and space-style buttons, master caution caps, panels |
| `src/renderer/skin.ts` | How those drawings are dressed in each theme |
| `src/renderer/hud`, `src/renderer/designer` | The two windows |
| `src/mock/` | A fake game that speaks the real protocol, for demos and tests |

## Licences

See [NOTICE.md](NOTICE.md). In short: the Star Citizen icons and the `.proto` files are Cloud Imperium Games material used under their terms, which allow free, non-commercial Star Citizen projects only. Don't sell this app or put features behind a paywall.
