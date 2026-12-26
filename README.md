# Pelea

An original word-strategy game: wild words, fierce animals. Spell better words than your rivals across four biomes.

## Play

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
- `scripts/build-words.ts` (`npm run words`): rebuilds the word list and letter values.
- `scripts/simulate.ts` (`npm run simulate`): plays AI matches to check balance.
- `npm test`: rules tests.

## Credits

- Words: ENABLE (public domain), from github.com/dolph/dictionary
- Word familiarity: `wordlist-english`, based on SCOWL
- Words the game avoids choosing: `naughty-words` (CC BY 4.0)
- Font: Jersey 10 (SIL Open Font License)
- Engine: Phaser (MIT)
