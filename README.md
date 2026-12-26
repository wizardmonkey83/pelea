# Pelea

An original word-strategy game: wild words, fierce animals. Spell better words than your rivals across four biomes.

## Install on Bazzite (or other Linux) with Heroic

    git clone -b feat/linux-app https://github.com/wizardmonkey83/pelea.git
    cd pelea
    ./install-linux.sh

The script needs an internet connection but no other setup: it builds the game and puts it in `~/Games/Heroic/Pelea`, a folder Heroic's Flatpak can open. Then, in Heroic:

1. Go to **Library > Add Game**.
2. Set the title to **Pelea** and the platform to **Linux**.
3. For the executable, choose `~/Games/Heroic/Pelea/pelea`. There is a `cover.png` beside it for the artwork.
4. Finish, then press **Play**.

The game opens full screen; F11 switches to a window, and **Quit** is at the bottom of the menu. To update, run `git pull` and then `./install-linux.sh` again. Progress is kept in `~/Games/Heroic/Pelea/save`. To uninstall, remove the game from Heroic and delete `~/Games/Heroic/Pelea`.

## Play in a browser

    npm install
    npm run dev

Then open http://localhost:5173. `npm run build` writes a static site to `dist/`; no server-side code is needed.

One or two players on the same screen:

- **Conquest:** take over a 12-patch map. Solo games can have up to three AI rivals.
- **Blitz:** 30 seconds on one shared set of letters. Each word belongs to whoever claims it first.
- **Tug-of-war:** every word pulls the rope; get 40 points ahead to win.
- **Last Word:** take turns finding new words. Run out of time and you lose the round.
- **Biome Duel:** 45 seconds with a twist: burning letters, frozen letters, long-word bonuses or sandstorms.

Solo only:

- **Expedition:** twelve stops across the savanna, tundra, jungle and desert. Progress is saved in the browser.
- **Daily Five:** five racks that change every day.

If a controller disconnects mid-match, the game pauses until that player reconnects or switches to the keyboard. Settings > Controls lists every button.

Two players can use two controllers, one controller plus keyboard, or a split keyboard (WASD/Q/E and arrows/right Shift/Enter).

## Layout

- `src/core/`: rules, words, map and AI. No graphics code.
- `src/game/`: Phaser scenes, pixel art, input and sound.
- `desktop/`: the Linux app's window and launcher. `npm run desktop` tries it in a window.
- `scripts/build-words.ts` (`npm run words`): rebuilds the word list and letter values.
- `scripts/simulate.ts` (`npm run simulate`): plays AI matches to check balance.
- `npm test`: rules tests.

## Credits

- Words: ENABLE (public domain), from github.com/dolph/dictionary
- Word familiarity: `wordlist-english`, based on SCOWL
- Words the game avoids choosing: `naughty-words` (CC BY 4.0)
- Font: Jersey 10 (SIL Open Font License)
- Engine: Phaser (MIT)
- Desktop app: Electron (MIT)
