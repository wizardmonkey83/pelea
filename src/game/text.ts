import type { Animal } from '../core/animals.ts';
import type { Language } from '../core/definitions.ts';
import { BIOMES, type Biome } from '../core/map.ts';

/** Every line the game shows, in each language. Animals keep their names in both. */
const many = (n: number, one: string, more = `${one}s`): string => `${n} ${n === 1 ? one : more}`;
const upper = (word: string): string => word.toUpperCase();
const perBiome = <T>(make: (b: Biome) => T): Record<Biome['id'], T> => Object.fromEntries(BIOMES.map((b) => [b.id, make(b)])) as Record<Biome['id'], T>;

const EN = {
  loading: 'Loading...', loadingWords: 'Loading words...', noWords: 'Could not load the word list. Press Play to try again.',
  // ---- choosing a game ----
  tagline: 'WILD WORDS, FIERCE ANIMALS', choose: 'Choose', select: 'Select', next: 'Next', back: 'Back', quit: 'Quit', play: 'Play', menu: 'Menu',
  games: {
    conquest: { name: 'Conquest', about: 'Take over the whole map, one word battle at a time.' },
    tug: { name: 'Tug-of-war', about: 'Every word pulls the rope. Drag your rival into the pit.' },
  },
  players: ['1 player', '2 players'], solo: 'You against the computer.', pair: 'Two people on this screen.',
  whoPlays: 'Who is playing?', player: (n: number) => `Player ${n}`, ready: 'Ready!', keyboard: 'Keyboard', controller: 'Controller', sharing: 'Sharing the keyboard',
  press: 'Press', toJoin: 'to join', orShare: 'or Enter to share the keyboard', orUse: 'or Enter to use the keyboard',
  chooseAnimals: 'Choose your animals', chooseRival: 'Choose your rival', chooseRivals: 'Choose your rivals',
  you: 'You', rival: 'Rival', rivalNumber: (n: number) => `Rival ${n}`, map: 'Map', nobody: 'Nobody', addRival: 'Add another rival', iq: 'IQ', yourAnimal: 'Your animal',
  animals: {
    penguin: { kind: 'Penguin', blurb: 'Loves short words. Easily distracted by fish.' }, lion: { kind: 'Lion', blurb: 'Proud and always itching for a fight. Thinks later.' },
    bear: { kind: 'Polar Bear', blurb: 'Slow to start, but knows plenty of solid words.' }, toucan: { kind: 'Toucan', blurb: 'Loud, reckless and surprisingly well read.' },
    fennec: { kind: 'Fennec Fox', blurb: 'Listens, plans, then finds the long word.' }, croc: { kind: 'Crocodile', blurb: 'Ancient, patient, and has read the whole dictionary.' },
  } satisfies Record<Animal['id'], { kind: string; blurb: string }>,
  /** A map's name on its own, and inside a sentence. */
  biomes: perBiome((b) => ({ name: b.name, the: b.name })), patches: perBiome((b) => b.patches.map((p) => p.name)),
  // ---- panels ----
  settings: 'Settings', help: 'How to play', gotIt: 'Got it', sounds: 'Sounds', music: 'Music', language: 'Language', languageAbout: 'Changes the menus, words and meanings.', languageLater: 'Can be changed between matches', controls: 'Controls', on: 'On', off: 'Off',
  howTo: [
    ['Goal', 'Take every patch on the map.'],
    ['Attack', 'Pick one of your patches, then a rival patch next to it.'],
    ['Spell', 'Both sides get the same 8 letters, and one letter per animal. The highest score wins; ties go to the faster word. Three bad words lose the battle. Two players each get different letters worth the same in total.'],
    ['Win', 'Your squad marches in, leaving one behind. Beat a bigger squad to gain recruits.'],
    ['Move', 'Pick one of your patches, then another of yours next to it. Both rest until next turn.'],
    ['End turn', 'Press E, or Y on a controller. Each of your patches grows by one animal, up to 8.'],
    ['Stampede', 'Keep winning with the same squad to earn bonus animals when your turn ends.'],
    ['Helpers', 'Words fill your basket with berries. A full basket, or an 8-letter word, earns a helper to call into battle.'],
    ['Rivals', 'Every animal has its own IQ. A low one sticks to short, common words; the highest uses every letter it can and knows the whole dictionary.'],
    ['Tug-of-war', 'Every word you claim pulls the rope, and nobody can claim it twice. Using all 8 letters scores double. Drag the other team into the pit.'],
  ] as [string, string][],
  controlHeads: ['', 'Controller', 'Keyboard', 'Shared: P1', 'Shared: P2'],
  controlsNote: 'Two players: use a controller each, a controller and the keyboard, or share the keyboard.\nPlayer 1 runs the game: only they can pause, change settings or leave.',
  does: {
    spelling: 'Spelling', along: 'Move along letters', pick: 'Pick a letter', undo: 'Undo', mix: 'Shuffle', submit: 'Play word',
    menus: 'Map and menus', move: 'Move', select: 'Select', back: 'Back', end: 'End turn', pause: 'Pause or leave', quit: 'Give up a battle',
  },
  /** Names of keys and buttons that differ from the English ones. */
  keys: {} as Record<string, string>,
  // ---- pausing ----
  paused: 'Paused', getReady: 'Get ready', keepPlaying: 'Keep playing', leaveMatch: 'Leave match', leave: 'Leave', leaveAsk: 'Leave this match?', clockRuns: 'The clock is still running.',
  carryPad: 'Carry on with a controller', carryKeys: 'Carry on with the keyboard', useKeys: 'Use keyboard',
  lostPad: (player: number | null) => `${player ? `Player ${player}'s` : 'Your'} controller disconnected.\nReconnect it, then press A${player ? ` on player ${player}'s controller` : ''}.`,
  // ---- the map ----
  against: (names: string[], solo: boolean) => (solo ? `You against ${names.join(', ').replace(/, ([^,]*)$/, ' and $1')}` : names.join(' against ')),
  round: (n: number) => `Round ${n}`, rounds: (n: number) => many(n, 'round'), words: (n: number) => many(n, 'word'), patchCount: (n: number) => many(n, 'patch', 'patches'),
  turnOf: (who: string) => `${who}'s turn`, yourTurn: 'Your turn', thinking: (who: string) => `${who} is thinking...`, grows: 'Every patch grows',
  stampede: (n: number) => `Stampede! +${n} bonus animals`, stampedeShort: (n: number) => `Stampede +${n}`,
  fallsFreely: (patch: string) => `${patch} falls without a fight!`, earnedHelper: 'You earned a helper!', takes: (who: string, patch: string) => `${who} takes ${patch}`, took: (who: string, patch: string) => `${who} took ${patch}`,
  holds: (who: string) => `${who} holds on`, held: (patch: string) => `${patch} held on`,
  squadMoves: (who: string, n: number, patch: string) => `${who}'s squad of ${n} in ${patch} is on the move`, moves: (who: string, n: number, from: string, to: string) => `${who} moves ${n} from ${from} to ${to}`,
  attacks: (who: string, whose: string | null, n: number, patch: string) => `${who} attacks ${whose === null ? 'your' : `${whose}'s`} ${n} in ${patch}!`,
  bothRest: 'Both patches rest until next turn', sendAcross: 'Left and right send animals across', move: 'Move', cancel: 'Cancel',
  yours: (map: string) => `${map} is yours!`, out: 'You are out of animals!', rules: (who: string, map: string) => `${who} rules ${map}`, wonIn: (rounds: string) => `Won in ${rounds}`, again: 'Play again',
  best: (word: string) => `best: ${upper(word)}`, tally: (who: string, words: string, best: string) => `${who}: ${words}${best ? `, best ${upper(best)}` : ''}`,
  // ---- the banner ----
  points: (n: number) => `${n} point${n === 1 ? '' : 's'}`, noWord: 'no word', anagram: 'Anagram', anagramOf: (who: string) => `${who}'s anagram`, withAnagram: (who: string) => `${who} (anagram)`, both: (names: string[]) => names.join(' and '),
  // ---- free word ----
  battling: (a: string, b: string) => `${a} and ${b} are battling`, freeWord: 'Free word! Spell anything to gather berries', berries: (n: number, helper: boolean) => `+${n} berries${helper ? ' and a helper!' : ''}`, tooLate: 'Too late!', notWord: (word: string) => `${upper(word)} is not a word`,
  // ---- battles ----
  battleFor: (patch: string) => `Battle for ${patch}`, callsHelper: (who: string) => `${who} calls a helper!`, callAsk: (who: string | null) => (who ? `${who}, call a helper?` : 'Call a helper?'),
  callAbout: (n: number, mine: number, theirs: number) => `You have ${n}. Helpers add a letter and stay with the squad.\nYour squad: ${mine}     Rival squad: ${theirs}`, callHelper: 'Call helper', saveIt: 'Save it',
  spell: 'Spell!', useUpTo: (n: number, player: number | null) => `${player ? `Player ${player}: use` : 'Use'} up to ${n} letters`, isReady: (who: string) => `${who} is ready!`,
  struckOut: 'Three bad words. Out of this one!', strike: (word: string, n: number, of: number) => `${upper(word)} is not a word!  Strike ${n} of ${of}`,
  againToQuit: 'Press again to give up', quitAsk: 'Give up this battle?', keepSpelling: 'Keep spelling', giveUp: 'Give up', hidden: 'Done! Hidden until you both are', locked: 'Word locked in!', nothing: 'No word this time',
  lone: 'A lone animal cannot hold a patch.', tiedTwice: 'Tied on points and time - the defender holds', tied: (fast: string, slow: string) => `Tied on points - the faster word wins\n(${fast}s vs ${slow}s)`, beats: (a: string, b: string, by: number) => `${upper(a)} beats ${upper(b)} by ${by}`,
  unanswered: (word: string) => `${upper(word)} goes unanswered!`, nobodyFound: 'Nobody found a word, so the defenders hold.',
  recruits: (who: string | null, n: number) => `${who ? `${who} gains` : 'You gain'} ${many(n, 'recruit')}!`, bonusSoon: (n: number) => `Stampede! +${n} at the end of the turn`, stampedeOver: (who: string | null) => `${who ? `${who}'s` : 'Your'} stampede is over.`,
  earned: (who: string | null, n: number) => `${who ?? 'You'} earned ${many(n, 'helper')}!`, topWord: (who: string | null) => `${who ?? 'You'} found a top word!`, couldHave: (who: string | null, word: string, n: number) => `${who ?? 'You'} could have played ${upper(word)} for ${n}`,
  youWin: 'You win!', wins: (who: string) => `${who} wins`, winsLoud: (who: string) => `${who} wins!`, continue: 'Continue',
  shouts: { freeze: 'FREEZE!', roar: 'ROOOAR!', cake: 'Ooh, cake!', chomp: 'CHOMP!', spit: 'Ptooey!', flop: 'BELLY FLOP!', strike: 'STRIKE!', uhOh: 'Uh-oh...', now: 'Now!', clang: 'CLANG!', kapow: 'KA-POW!' },
  // ---- tug of war ----
  tugAbout: (points: number, pit: string) => `Every word is a pull. Get ${points} points ahead to drag them ${pit}`,
  pits: { savanna: 'into the mud', tundra: 'into the icy water', jungle: 'into the swamp', desert: 'into the quicksand' } satisfies Record<Biome['id'], string>,
  newLetters: 'New letters!', taken: (word: string) => `${upper(word)} is already taken`, double: 'Double points!', draw: "It's a draw!", rematch: 'Rematch', missed: (word: string) => `Nobody found ${upper(word)}`, noneFound: 'no words',
};
export type Text = typeof EN;

const ES: Text = {
  loading: 'Cargando...', loadingWords: 'Cargando palabras...', noWords: 'No se pudo cargar la lista de palabras. Pulsa Jugar para intentarlo otra vez.',
  tagline: 'PALABRAS SALVAJES, ANIMALES FIEROS', choose: 'Elegir', select: 'Aceptar', next: 'Siguiente', back: 'Atrás', quit: 'Salir', play: 'Jugar', menu: 'Menú',
  games: {
    conquest: { name: 'Conquista', about: 'Conquista todo el mapa, batalla a batalla.' },
    tug: { name: 'Tira y afloja', about: 'Cada palabra tira de la cuerda. ¡Arrastra a tu rival al foso!' },
  },
  players: ['1 jugador', '2 jugadores'], solo: 'Tú contra la máquina.', pair: 'Dos personas en esta pantalla.',
  whoPlays: '¿Quién juega?', player: (n) => `Jugador ${n}`, ready: '¡Listo!', keyboard: 'Teclado', controller: 'Mando', sharing: 'Comparte el teclado',
  press: 'Pulsa', toJoin: 'para unirte', orShare: 'o Intro para compartir el teclado', orUse: 'o Intro para usar el teclado',
  chooseAnimals: 'Elige los animales', chooseRival: 'Elige a tu rival', chooseRivals: 'Elige a tus rivales',
  you: 'Tú', rival: 'Rival', rivalNumber: (n) => `Rival ${n}`, map: 'Mapa', nobody: 'Nadie', addRival: 'Añade otro rival', iq: 'CI', yourAnimal: 'Tu animal',
  animals: {
    penguin: { kind: 'Pingüino', blurb: 'Le encantan las palabras cortas. Se distrae con cualquier pez.' }, lion: { kind: 'León', blurb: 'Orgulloso y siempre con ganas de pelea. Piensa después.' },
    bear: { kind: 'Oso polar', blurb: 'Le cuesta arrancar, pero sabe muchas palabras.' }, toucan: { kind: 'Tucán', blurb: 'Ruidoso, temerario y más leído de lo que parece.' },
    fennec: { kind: 'Zorro del desierto', blurb: 'Escucha, planea y encuentra la palabra larga.' }, croc: { kind: 'Cocodrilo', blurb: 'Viejo, paciente y se ha leído todo el diccionario.' },
  },
  biomes: {
    savanna: { name: 'Sabana Dorada', the: 'la Sabana Dorada' }, tundra: { name: 'Tundra Callada', the: 'la Tundra Callada' }, jungle: { name: 'Selva Enredada', the: 'la Selva Enredada' }, desert: { name: 'Desierto Ardiente', the: 'el Desierto Ardiente' },
  },
  // In the order of src/core/map.ts.
  patches: {
    savanna: ['Llano Polvareda', 'Hondonada Espina', 'Corona de Roca', 'Sombralarga', 'Cornisa del Ocaso', 'Campo de Brasas', 'Ribera de Juncos', 'Recodo del Barro', 'Loma Silbante', 'Torres Termita', 'Peldaños de Hiena', 'Reposo del Baobab'],
    tundra: ['Nevada Pálida', 'Fila de Carámbanos', 'Puerto a la Deriva', 'Paso Cegador', 'Farol Helado', 'Roca del Corro', 'Bahía Manopla', 'Grieta Azul', 'Repisa de Aguanieve', 'Muelle Resbaloso', 'Peldaños de Aurora', 'Bigote Blanco'],
    jungle: ['Agua Musgosa', 'Puerta de Lianas', 'Altillo del Loro', 'Raíz de Vapor', 'Salto Orquídea', 'Valle Zumbón', 'Laberinto Helecho', 'Corte del Escarabajo', 'Senda de Charcos', 'Cascada Frondosa', 'Bosque Tambor', 'Orilla Luciérnaga'],
    desert: ['Paso del Escorpión', 'Llano Espejismo', 'Vieja Caravana', 'Salar', 'Aguja Roja', 'Patio de Cactus', 'Pozo Seco', 'Losa del Lagarto', 'Dunas de Cristal', 'Huerto de Huesos', 'Arco del Eco', 'Noche Fresca'],
  },
  settings: 'Ajustes', help: 'Cómo se juega', gotIt: 'Entendido', sounds: 'Sonidos', music: 'Música', language: 'Idioma', languageAbout: 'Cambia los menús, las palabras y sus significados.', languageLater: 'Se puede cambiar entre partidas', controls: 'Controles', on: 'Sí', off: 'No',
  howTo: [
    ['Objetivo', 'Conquista todas las zonas del mapa.'],
    ['Atacar', 'Elige una de tus zonas y después una zona rival que esté al lado.'],
    ['Palabras', 'Los dos bandos reciben las mismas 8 letras, y pueden usar una por animal. Gana la palabra con más puntos; si empatan, la más rápida. Con tres palabras malas pierdes la batalla. Con dos jugadores, cada uno tiene letras distintas que valen lo mismo.'],
    ['Ganar', 'Tu grupo avanza y deja un animal atrás. Vence a un grupo mayor para conseguir reclutas.'],
    ['Mover', 'Elige una de tus zonas y después otra tuya que esté al lado. Las dos descansan hasta el próximo turno.'],
    ['Fin de turno', 'Pulsa E, o Y en un mando. Cada una de tus zonas gana un animal, hasta 8.'],
    ['Estampida', 'Sigue ganando con el mismo grupo para recibir animales extra al acabar el turno.'],
    ['Ayudantes', 'Las palabras llenan tu cesta de bayas. Con la cesta llena, o con una palabra de 8 letras, consigues un ayudante para la batalla.'],
    ['Rivales', 'Cada animal tiene su CI. Los más bajos usan palabras cortas y comunes; el más alto usa todas las letras que puede y se sabe el diccionario.'],
    ['Tira y afloja', 'Cada palabra tuya tira de la cuerda, y nadie puede repetirla. Usar las 8 letras vale el doble. ¡Arrastra al otro equipo al foso!'],
  ],
  controlHeads: ['', 'Mando', 'Teclado', 'Compartido: J1', 'Compartido: J2'],
  controlsNote: 'Dos jugadores: un mando cada uno, un mando y el teclado, o el teclado compartido. La tecla N también sirve para la Ñ.\nEl jugador 1 dirige la partida: solo él puede pausar, cambiar ajustes o salir.',
  does: {
    spelling: 'Palabras', along: 'Recorrer las letras', pick: 'Elegir una letra', undo: 'Deshacer', mix: 'Mezclar', submit: 'Jugar la palabra',
    menus: 'Mapa y menús', move: 'Moverse', select: 'Aceptar', back: 'Atrás', end: 'Fin de turno', pause: 'Pausar o salir', quit: 'Rendirse en una batalla',
  },
  keys: { Stick: 'Palanca', 'D-pad': 'Cruceta', Left: 'Izq.', Right: 'Der.', Up: 'Arriba', Down: 'Abajo', Letters: 'Letras', Backspace: 'Retroceso', Space: 'Espacio', Enter: 'Intro', 'R Shift': 'Mayús der.', Arrows: 'Flechas' },
  paused: 'En pausa', getReady: 'Preparados', keepPlaying: 'Seguir', leaveMatch: 'Salir', leave: 'Salir', leaveAsk: '¿Salir de esta partida?', clockRuns: 'El reloj sigue corriendo.',
  carryPad: 'Seguir con un mando', carryKeys: 'Seguir con el teclado', useKeys: 'Usar teclado',
  lostPad: (player) => `Se ha desconectado ${player ? `el mando del jugador ${player}` : 'tu mando'}.\nVuelve a conectarlo y pulsa A${player ? ' en ese mando' : ''}.`,
  against: (names, solo) => (solo ? `Tú contra ${names.join(', ').replace(/, ([^,]*)$/, ' y $1')}` : names.join(' contra ')),
  round: (n) => `Ronda ${n}`, rounds: (n) => many(n, 'ronda'), words: (n) => many(n, 'palabra'), patchCount: (n) => many(n, 'zona'),
  turnOf: (who) => `Turno de ${who}`, yourTurn: 'Tu turno', thinking: (who) => `${who} está pensando...`, grows: 'Todas las zonas crecen',
  stampede: (n) => `¡Estampida! +${n} animales extra`, stampedeShort: (n) => `Estampida +${n}`,
  fallsFreely: (patch) => `¡${patch} cae sin luchar!`, earnedHelper: '¡Consigues un ayudante!', takes: (who, patch) => `${who} toma ${patch}`, took: (who, patch) => `${who} ha tomado ${patch}`,
  holds: (who) => `${who} resiste`, held: (patch) => `${patch} ha resistido`,
  squadMoves: (who, n, patch) => `${who} prepara su grupo de ${n} en ${patch}`, moves: (who, n, from, to) => `${who} mueve ${n} de ${from} a ${to}`,
  attacks: (who, whose, n, patch) => `¡${who} ataca ${patch}, con ${n} ${whose === null ? (n === 1 ? 'animal tuyo' : 'animales tuyos') : `de ${whose}`}!`,
  bothRest: 'Las dos zonas descansan hasta el próximo turno', sendAcross: 'Izquierda y derecha envían animales', move: 'Mover', cancel: 'Cancelar',
  yours: (map) => `¡Has conquistado ${map}!`, out: '¡Te has quedado sin animales!', rules: (who, map) => `${who} domina ${map}`, wonIn: (rounds) => `Victoria en ${rounds}`, again: 'Otra partida',
  best: (word) => `la mejor: ${upper(word)}`, tally: (who, words, best) => `${who}: ${words}${best ? `, la mejor ${upper(best)}` : ''}`,
  points: (n) => many(n, 'punto'), noWord: 'sin palabra', anagram: 'Anagrama', anagramOf: (who) => `Anagrama de ${who}`, withAnagram: (who) => `${who} (anagrama)`, both: (names) => names.join(' y '),
  battling: (a, b) => `${a} y ${b} están luchando`, freeWord: '¡Palabra libre! Forma la que quieras y gana bayas', berries: (n, helper) => `+${n} ${n === 1 ? 'baya' : 'bayas'}${helper ? ' ¡y un ayudante!' : ''}`, tooLate: '¡Demasiado tarde!', notWord: (word) => `${upper(word)} no vale`,
  battleFor: (patch) => `Batalla por ${patch}`, callsHelper: (who) => `¡${who} llama a un ayudante!`, callAsk: (who) => (who ? `${who}, ¿llamas a un ayudante?` : '¿Llamas a un ayudante?'),
  callAbout: (n, mine, theirs) => `Tienes ${n}. Un ayudante te da otra letra y se queda en el grupo.\nTu grupo: ${mine}     Grupo rival: ${theirs}`, callHelper: 'Llamar', saveIt: 'Guardarlo',
  spell: '¡Ya!', useUpTo: (n, player) => `${player ? `Jugador ${player}: usa` : 'Usa'} hasta ${n} letras`, isReady: (who) => `¡${who} ya tiene palabra!`,
  struckOut: 'Tres palabras malas. ¡Fuera de esta!', strike: (word, n, of) => `¡${upper(word)} no vale!  Fallo ${n} de ${of}`,
  againToQuit: 'Pulsa otra vez para rendirte', quitAsk: '¿Te rindes en esta batalla?', keepSpelling: 'Seguir', giveUp: 'Rendirse', hidden: '¡Hecho! Oculta hasta que acaben los dos', locked: '¡Palabra enviada!', nothing: 'Esta vez, sin palabra',
  lone: 'Un animal solo no puede defender una zona.', tiedTwice: 'Empate total: gana quien defiende', tied: (fast, slow) => `Empate a puntos: gana la palabra más rápida\n(${fast.replace('.', ',')} s contra ${slow.replace('.', ',')} s)`, beats: (a, b, by) => `${upper(a)} gana a ${upper(b)} por ${by}`,
  unanswered: (word) => `¡${upper(word)} se queda sin respuesta!`, nobodyFound: 'Nadie encontró palabra: la defensa aguanta.',
  recruits: (who, n) => `¡${who ? `${who} gana` : 'Ganas'} ${many(n, 'recluta')}!`, bonusSoon: (n) => `¡Estampida! +${n} al acabar el turno`, stampedeOver: (who) => `Se acabó ${who ? `la estampida de ${who}` : 'tu estampida'}.`,
  earned: (who, n) => `¡${who ? `${who} consigue` : 'Consigues'} ${many(n, 'ayudante')}!`, topWord: (who) => `¡${who ? `${who} encontró` : 'Encontraste'} una gran palabra!`, couldHave: (who, word, n) => `${who ? `${who} podía` : 'Podías'} haber jugado ${upper(word)} por ${n}`,
  youWin: '¡Ganas!', wins: (who) => `Gana ${who}`, winsLoud: (who) => `¡Gana ${who}!`, continue: 'Continuar',
  shouts: { freeze: '¡CONGELADOS!', roar: '¡GROAAAR!', cake: '¡Oh, tarta!', chomp: '¡ÑAM!', spit: '¡Puaj!', flop: '¡PLANCHAZO!', strike: '¡PLENO!', uhOh: 'Ay, ay...', now: '¡Ahora!', clang: '¡CLANC!', kapow: '¡CATAPUM!' },
  tugAbout: (points, pit) => `Cada palabra tira. Saca ${points} puntos de ventaja y arrástralos ${pit}`,
  pits: { savanna: 'al barro', tundra: 'al agua helada', jungle: 'al pantano', desert: 'a las arenas movedizas' },
  newLetters: '¡Letras nuevas!', taken: (word) => `${upper(word)} ya está usada`, double: '¡Puntos dobles!', draw: '¡Empate!', rematch: 'Revancha', missed: (word) => `Nadie encontró ${upper(word)}`, noneFound: 'sin palabras',
};

const TEXTS: Record<Language, Text> = { en: EN, es: ES };
/** Everything the game says, in the language being played. */
export let T: Text = EN;
export function setText(language: Language): void { T = TEXTS[language]; if (typeof document !== 'undefined') document.documentElement.lang = language; }
/** What to call a key or button. */
export const keyName = (key: string): string => T.keys[key] ?? key;
