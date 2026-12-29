# Pelea

An original word-strategy game: wild words, fierce animals. Spell better words than your rivals across four biomes.

## Install on Bazzite (or other Linux) with Heroic

    git clone https://github.com/wizardmonkey83/pelea.git
    cd pelea
    ./install-linux.sh

The script needs an internet connection but no other setup: it builds the game and puts it in `~/Games/Heroic/Pelea`, a folder Heroic's Flatpak can open. Then, in Heroic:

1. Go to **Library > Add Game**.
2. Set the title to **Pelea** and the platform to **Linux**.
3. For the executable, choose `~/Games/Heroic/Pelea/pelea`. There is a `cover.png` beside it for the artwork.
4. Finish, then press **Play**.

The game opens full screen; F11 switches to a window, and **Quit** is at the bottom of the menu. To update, run `git pull` and then `./install-linux.sh` again. Your settings are kept in `~/Games/Heroic/Pelea/save`. To uninstall, remove the game from Heroic and delete `~/Games/Heroic/Pelea`.

## Play in a browser

    npm install
    npm run dev

Then open http://localhost:5173. `npm run build` writes a static site to `dist/`; no server-side code is needed.

There are two games:

- **Conquest:** take over a 12-patch map, one word battle at a time, against one to three computer rivals or a second player on the same screen. A word stays hidden once it is played, until both players are done. Two players get different letters worth the same in total, so there is nothing to copy.
- **Tug-of-war:** every word pulls the rope; get 40 points ahead to drag the other team into the pit. Using all 8 letters scores double, and the result lists everyone's words. Play against the computer or a second player on the same screen.

Pick the game and the number of players first; a second player joins by pressing A (or Enter, to use or share the keyboard). Then everyone picks an animal, and player 1 picks the map and starts the match. From there player 1 runs the game: only they can pause, change settings or leave.

The game can be played in **English or Spanish**, chosen under Settings > Language on the first screen. That changes the words and letter values as well as the menus. In Spanish, Ñ is a letter of its own and accents are left off the tiles. On a keyboard without an Ñ, press the key to the right of L, or N when there is no N to use.

After a duel, a line along the bottom of the map shows what each side played, with its points and meaning, and then the word that used all the letters. When two rivals fight each other it shows only that last word.

There are four maps (savanna, tundra, jungle and desert) and six animals. As a rival, each animal has its own IQ, which decides how good its words are and how fast it finds them. They run from Escarcha the penguin (70), who never gets past four letters, through Brasa the lion (85), Tempano the polar bear (100), Mango the toucan (115) and Duna the fennec fox (130) to Cieno the crocodile (150), who knows every word the game can explain and uses every letter whenever a word does. The winner of a battle finishes it with that animal's own trick.

If a controller disconnects mid-match, the game pauses until that player reconnects or switches to the keyboard. Settings > Controls lists every button.

Sounds and music can be switched off separately under Settings.

Two players can use two controllers, one controller plus keyboard, or a split keyboard (WASD/Q/E and arrows/right Shift/Enter).

## Layout

- `src/core/`: rules, words, map and AI. No graphics code.
- `src/game/`: Phaser scenes, input and sound. `toy*.ts` draw the 3D-style animals, map and battles.
- `public/toy/`: the finished pictures, films and opening tunes.
- `art/`: the scripts that made them. `toy.py` models everything in Blender (its first lines list the jobs), `sculpt.py` shapes its animals, and `sound.py` composes the openings. Only needed to change the art.
- `desktop/`: the Linux app's window and launcher. `npm run desktop` tries it in a window.
- `scripts/build-words.ts` (`npm run words`): rebuilds the word list and letter values.
- `scripts/build-definitions.ts` (also `npm run words`): rebuilds the one-line meanings. Words without one are left for players to find; rivals never choose them.
- `scripts/build-spanish.ts` (`npm run words:es`): the same for Spanish. The first run downloads about 120 MB of sources.
- `scripts/english-extra.txt` and `spanish-extra.txt`: meanings written by hand, which replace the found ones.
- `src/game/text.ts`: everything the game says, in both languages.
- `src/game/languages.ts`: the list of languages, and how to add one.
- `scripts/simulate.ts` (`npm run simulate`): plays AI matches to check balance.
- `npm test`: rules tests.

## Credits

- Words: ENABLE (public domain), from github.com/dolph/dictionary
- Meanings: WordNet 3.1, Princeton University (notice in `public/data/definitions-licence.txt`)
- Word familiarity: `wordlist-english`, based on SCOWL
- Words the game avoids choosing in English: `naughty-words` (CC BY 4.0)
- Spanish words: RLA-ES (GPL 3), Spanish Wiktionary and FrequencyWords (both CC BY-SA 4.0). The finished list, `words-es.txt`, is under the GPL 3
- Spanish meanings: Spanish Wiktionary, extracted by Wiktextract (kaikki.org). The finished list, `definitions-es.txt`, is under CC BY-SA 4.0 (notice for both in `public/data/spanish-licence.txt`)
- Font: Fredoka (SIL Open Font License)
- Music: original, generated by the game itself (`src/game/tunes.ts`); each map's opening is composed by `art/sound.py`
- Engine: Phaser (MIT)
- Desktop app: Electron (MIT)
