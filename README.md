# Pelea

An original word-strategy game: wild words, fierce animals. Spell better words than your rival to take over the savanna.

## Play

    npm install
    npm run dev

Then open http://localhost:5173. `npm run build` writes a static site to `dist/`; no server-side code is needed.

- **Conquest:** single player against an AI animal.
- **Blitz:** 30 seconds on one shared set of letters, against the AI or a second player. Each word belongs to whoever claims it first.
- **Two players:** two controllers, one controller plus keyboard, or a split keyboard (WASD/Q/E and arrows/right Shift/Enter).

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
