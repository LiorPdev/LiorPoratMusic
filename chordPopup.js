// Interactive Guitar Chord Diagram Popup (SVG + Web Audio Strum)
(function (root) {
  'use strict';

  const NOTE_NAMES_SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const NOTE_NAMES_FLAT  = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  const NOTE_TO_SEMI = {
    'C': 0, 'B#': 0,
    'C#': 1, 'Db': 1,
    'D': 2,
    'D#': 3, 'Eb': 3,
    'E': 4, 'Fb': 4,
    'F': 5, 'E#': 5,
    'F#': 6, 'Gb': 6,
    'G': 7,
    'G#': 8, 'Ab': 8,
    'A': 9,
    'A#': 10, 'Bb': 10,
    'B': 11, 'Cb': 11
  };

  // Standard guitar tuning MIDI notes from low E (string 6, index 0) to high e (string 1, index 5)
  const STRING_MIDI = [40, 45, 50, 55, 59, 64]; // E2, A2, D3, G3, B3, E4
  const STRING_LABELS = ['E', 'A', 'D', 'G', 'B', 'e'];

  // Intervals in semitones for chord qualities
  const QUALITY_INTERVALS = {
    '':        [0, 4, 7],
    'm':       [0, 3, 7],
    '7':       [0, 4, 7, 10],
    'm7':      [0, 3, 7, 10],
    'maj7':    [0, 4, 7, 11],
    'mMaj7':   [0, 3, 7, 11],
    '6':       [0, 4, 7, 9],
    'm6':      [0, 3, 7, 9],
    '9':       [0, 4, 7, 10, 14],
    'm9':      [0, 3, 7, 10, 14],
    'maj9':    [0, 4, 7, 11, 14],
    'add9':    [0, 4, 7, 14],
    'madd9':   [0, 3, 7, 14],
    'sus2':    [0, 2, 7],
    'sus4':    [0, 5, 7],
    '7sus4':   [0, 5, 7, 10],
    'dim':     [0, 3, 6],
    'dim7':    [0, 3, 6, 9],
    'aug':     [0, 4, 8],
    'aug7':    [0, 4, 8, 10],
    'm7b5':    [0, 3, 6, 10],
    'm7b5/11': [0, 3, 6, 10, 5],
    '5':       [0, 7],
    '11':      [0, 4, 7, 10, 5],
    'm11':     [0, 3, 7, 10, 5]
  };

  // Curated open & iconic voicings: frets [E, A, D, G, B, e] ('x' = muted, 0 = open), fingers [1..4 or 0]
  // Optional barre: { fret, fromString, toString, finger } (string index 0=E .. 5=e)
  const EXACT_VOICINGS = {
    // Major
    'C':    { frets: ['x', 3, 2, 0, 1, 0], fingers: [0, 3, 2, 0, 1, 0] },
    'D':    { frets: ['x', 'x', 0, 2, 3, 2], fingers: [0, 0, 0, 1, 3, 2] },
    'E':    { frets: [0, 2, 2, 1, 0, 0], fingers: [0, 2, 3, 1, 0, 0] },
    'F':    { frets: [1, 3, 3, 2, 1, 1], fingers: [1, 3, 4, 2, 1, 1], barre: { fret: 1, from: 0, to: 5, finger: 1 } },
    'G':    { frets: [3, 2, 0, 0, 0, 3], fingers: [2, 1, 0, 0, 0, 3] },
    'A':    { frets: ['x', 0, 2, 2, 2, 0], fingers: [0, 0, 1, 2, 3, 0] },
    'B':    { frets: ['x', 2, 4, 4, 4, 2], fingers: [0, 1, 2, 3, 4, 1], barre: { fret: 2, from: 1, to: 5, finger: 1 } },

    // Minor
    'Cm':   { frets: ['x', 3, 5, 5, 4, 3], fingers: [0, 1, 3, 4, 2, 1], barre: { fret: 3, from: 1, to: 5, finger: 1 } },
    'Dm':   { frets: ['x', 'x', 0, 2, 3, 1], fingers: [0, 0, 0, 2, 3, 1] },
    'Em':   { frets: [0, 2, 2, 0, 0, 0], fingers: [0, 2, 3, 0, 0, 0] },
    'Fm':   { frets: [1, 3, 3, 1, 1, 1], fingers: [1, 3, 4, 1, 1, 1], barre: { fret: 1, from: 0, to: 5, finger: 1 } },
    'Gm':   { frets: [3, 5, 5, 3, 3, 3], fingers: [1, 3, 4, 1, 1, 1], barre: { fret: 3, from: 0, to: 5, finger: 1 } },
    'Am':   { frets: ['x', 0, 2, 2, 1, 0], fingers: [0, 0, 2, 3, 1, 0] },
    'Bm':   { frets: ['x', 2, 4, 4, 3, 2], fingers: [0, 1, 3, 4, 2, 1], barre: { fret: 2, from: 1, to: 5, finger: 1 } },

    // Dominant 7
    'C7':   { frets: ['x', 3, 2, 3, 1, 0], fingers: [0, 3, 2, 4, 1, 0] },
    'D7':   { frets: ['x', 'x', 0, 2, 1, 2], fingers: [0, 0, 0, 2, 1, 3] },
    'E7':   { frets: [0, 2, 0, 1, 0, 0], fingers: [0, 2, 0, 1, 0, 0] },
    'F7':   { frets: [1, 3, 1, 2, 1, 1], fingers: [1, 3, 1, 2, 1, 1], barre: { fret: 1, from: 0, to: 5, finger: 1 } },
    'G7':   { frets: [3, 2, 0, 0, 0, 1], fingers: [3, 2, 0, 0, 0, 1] },
    'A7':   { frets: ['x', 0, 2, 0, 2, 0], fingers: [0, 0, 2, 0, 3, 0] },
    'B7':   { frets: ['x', 2, 1, 2, 0, 2], fingers: [0, 2, 1, 3, 0, 4] },

    // Minor 7
    'Dm7':  { frets: ['x', 'x', 0, 2, 1, 1], fingers: [0, 0, 0, 2, 1, 1], barre: { fret: 1, from: 4, to: 5, finger: 1 } },
    'Em7':  { frets: [0, 2, 0, 0, 0, 0], fingers: [0, 2, 0, 0, 0, 0] },
    'Am7':  { frets: ['x', 0, 2, 0, 1, 0], fingers: [0, 0, 2, 0, 1, 0] },
    'Bm7':  { frets: ['x', 2, 0, 2, 0, 2], fingers: [0, 1, 0, 2, 0, 3] },

    // Major 7
    'Cmaj7': { frets: ['x', 3, 2, 0, 0, 0], fingers: [0, 3, 2, 0, 0, 0] },
    'Dmaj7': { frets: ['x', 'x', 0, 2, 2, 2], fingers: [0, 0, 0, 1, 2, 3] },
    'Emaj7': { frets: [0, 2, 1, 1, 0, 0], fingers: [0, 3, 1, 2, 0, 0] },
    'Fmaj7': { frets: ['x', 'x', 3, 2, 1, 0], fingers: [0, 0, 3, 2, 1, 0] },
    'Gmaj7': { frets: [3, 2, 0, 0, 0, 2], fingers: [3, 2, 0, 0, 0, 1] },
    'Amaj7': { frets: ['x', 0, 2, 1, 2, 0], fingers: [0, 0, 2, 1, 3, 0] },

    // Sus
    'Dsus2': { frets: ['x', 'x', 0, 2, 3, 0], fingers: [0, 0, 0, 1, 3, 0] },
    'Dsus4': { frets: ['x', 'x', 0, 2, 3, 3], fingers: [0, 0, 0, 1, 2, 3] },
    'Esus4': { frets: [0, 2, 2, 2, 0, 0], fingers: [0, 1, 2, 3, 0, 0] },
    'Asus2': { frets: ['x', 0, 2, 2, 0, 0], fingers: [0, 0, 1, 2, 0, 0] },
    'Asus4': { frets: ['x', 0, 2, 2, 3, 0], fingers: [0, 0, 1, 2, 3, 0] },
    'Csus4': { frets: ['x', 3, 3, 0, 1, 1], fingers: [0, 3, 4, 0, 1, 1] },
    'Gsus4': { frets: [3, 3, 0, 0, 1, 3], fingers: [2, 3, 0, 0, 1, 4] },

    // Augmented
    'Caug': { frets: ['x', 3, 2, 1, 1, 0], fingers: [0, 4, 3, 1, 2, 0] },
    'Daug': { frets: ['x', 'x', 0, 3, 3, 2], fingers: [0, 0, 0, 2, 3, 1] },
    'Eaug': { frets: [0, 3, 2, 1, 1, 0], fingers: [0, 4, 3, 1, 2, 0] },
    'Faug': { frets: ['x', 'x', 3, 2, 2, 1], fingers: [0, 0, 4, 2, 3, 1] },
    'Gaug': { frets: [3, 2, 1, 0, 0, 3], fingers: [3, 2, 1, 0, 0, 4] },
    'Aaug': { frets: ['x', 0, 3, 2, 2, 1], fingers: [0, 0, 4, 2, 3, 1] },

    // Diminished / Dim7 / Half-dim
    'Bdim':     { frets: ['x', 2, 3, 4, 3, 'x'], fingers: [0, 1, 2, 4, 3, 0] },
    'Bdim7':    { frets: ['x', 2, 0, 1, 0, 1], fingers: [0, 3, 0, 1, 0, 2] },
    'C#dim7':   { frets: ['x', 'x', 2, 3, 2, 3], fingers: [0, 0, 1, 3, 2, 4] },
    'Dbdim7':   { frets: ['x', 'x', 2, 3, 2, 3], fingers: [0, 0, 1, 3, 2, 4] },
    'D#dim7':   { frets: ['x', 'x', 1, 2, 1, 2], fingers: [0, 0, 1, 3, 2, 4] },
    'Ebdim7':   { frets: ['x', 'x', 1, 2, 1, 2], fingers: [0, 0, 1, 3, 2, 4] },
    'Edim7':    { frets: [0, 1, 2, 0, 2, 0], fingers: [0, 1, 2, 0, 3, 0] },
    'Bm7b5':    { frets: ['x', 2, 3, 2, 3, 'x'], fingers: [0, 1, 3, 2, 4, 0] },
    'Bm7b5/11': { frets: ['x', 2, 3, 2, 3, 0], fingers: [0, 1, 3, 2, 4, 0] },

    // Add9 / 6 / 9
    'Cadd9': { frets: ['x', 3, 2, 0, 3, 0], fingers: [0, 2, 1, 0, 3, 0] },
    'Gadd9': { frets: [3, 0, 0, 2, 0, 3], fingers: [2, 0, 0, 1, 0, 3] },
    'Dadd9': { frets: ['x', 'x', 0, 2, 3, 0], fingers: [0, 0, 0, 1, 2, 0] },
    'C6':    { frets: ['x', 3, 2, 2, 1, 0], fingers: [0, 3, 2, 4, 1, 0] },
    'G6':    { frets: [3, 2, 0, 0, 0, 0], fingers: [2, 1, 0, 0, 0, 0] },
    'Am6':   { frets: ['x', 0, 2, 2, 1, 2], fingers: [0, 0, 2, 3, 1, 4] },
    'Em6':   { frets: [0, 2, 2, 0, 2, 0], fingers: [0, 1, 2, 0, 3, 0] },

    // Common slash chords
    'Em/D':  { frets: ['x', 'x', 0, 0, 0, 0], fingers: [0, 0, 0, 0, 0, 0] },
    'Em/G':  { frets: [3, 2, 2, 0, 0, 0], fingers: [3, 1, 2, 0, 0, 0] },
    'D/F#':  { frets: [2, 0, 0, 2, 3, 2], fingers: [1, 0, 0, 2, 4, 3] },
    'G/B':   { frets: ['x', 2, 0, 0, 3, 3], fingers: [0, 1, 0, 0, 3, 4] },
    'C/G':   { frets: [3, 3, 2, 0, 1, 0], fingers: [3, 4, 2, 0, 1, 0] },
    'Am/G':  { frets: [3, 0, 2, 2, 1, 0], fingers: [3, 0, 2, 4, 1, 0] },
    'Am/E':  { frets: [0, 0, 2, 2, 1, 0], fingers: [0, 0, 2, 3, 1, 0] },
    'F/C':   { frets: ['x', 3, 3, 2, 1, 1], fingers: [0, 3, 4, 2, 1, 1], barre: { fret: 1, from: 4, to: 5, finger: 1 } }
  };

  // Movable shapes relative to root fret `r` on either E-string (baseString=0, rootSemi=4) or A-string (baseString=1, rootSemi=9)
  const MOVABLE_SHAPES = {
    '': [
      { base: 0, offsets: [0, 2, 2, 1, 0, 0], fingers: [1, 3, 4, 2, 1, 1], barre: { offset: 0, from: 0, to: 5, finger: 1 } },
      { base: 1, offsets: ['x', 0, 2, 2, 2, 0], fingers: [0, 1, 2, 3, 4, 1], barre: { offset: 0, from: 1, to: 5, finger: 1 } }
    ],
    'm': [
      { base: 0, offsets: [0, 2, 2, 0, 0, 0], fingers: [1, 3, 4, 1, 1, 1], barre: { offset: 0, from: 0, to: 5, finger: 1 } },
      { base: 1, offsets: ['x', 0, 2, 2, 1, 0], fingers: [0, 1, 3, 4, 2, 1], barre: { offset: 0, from: 1, to: 5, finger: 1 } }
    ],
    '7': [
      { base: 0, offsets: [0, 2, 0, 1, 0, 0], fingers: [1, 3, 1, 2, 1, 1], barre: { offset: 0, from: 0, to: 5, finger: 1 } },
      { base: 1, offsets: ['x', 0, 2, 0, 2, 0], fingers: [0, 1, 3, 1, 4, 1], barre: { offset: 0, from: 1, to: 5, finger: 1 } }
    ],
    'm7': [
      { base: 0, offsets: [0, 2, 0, 0, 0, 0], fingers: [1, 3, 1, 1, 1, 1], barre: { offset: 0, from: 0, to: 5, finger: 1 } },
      { base: 1, offsets: ['x', 0, 2, 0, 1, 0], fingers: [0, 1, 3, 1, 2, 1], barre: { offset: 0, from: 1, to: 5, finger: 1 } }
    ],
    'maj7': [
      { base: 1, offsets: ['x', 0, 2, 1, 2, 0], fingers: [0, 1, 3, 2, 4, 1], barre: { offset: 0, from: 1, to: 5, finger: 1 } },
      { base: 0, offsets: [0, 'x', 1, 1, 0, 'x'], fingers: [1, 0, 3, 4, 2, 0] }
    ],
    'mMaj7': [
      { base: 1, offsets: ['x', 0, 2, 1, 1, 0], fingers: [0, 1, 4, 2, 3, 1], barre: { offset: 0, from: 1, to: 5, finger: 1 } }
    ],
    '6': [
      { base: 0, offsets: [0, 'x', -1, 1, 0, 'x'], fingers: [2, 0, 1, 4, 3, 0] }
    ],
    'm6': [
      { base: 1, offsets: ['x', 0, 2, -1, 1, 'x'], fingers: [0, 2, 4, 1, 3, 0] }
    ],
    '9': [
      { base: 1, offsets: ['x', 0, -1, 0, 0, 0], fingers: [0, 2, 1, 3, 3, 3] }
    ],
    'm9': [
      { base: 1, offsets: ['x', 0, -2, 0, 0, 'x'], fingers: [0, 2, 1, 3, 4, 0] }
    ],
    'sus2': [
      { base: 1, offsets: ['x', 0, 2, 2, 0, 0], fingers: [0, 1, 3, 4, 1, 1], barre: { offset: 0, from: 1, to: 5, finger: 1 } }
    ],
    'sus4': [
      { base: 0, offsets: [0, 2, 2, 2, 0, 0], fingers: [1, 2, 3, 4, 1, 1], barre: { offset: 0, from: 0, to: 5, finger: 1 } },
      { base: 1, offsets: ['x', 0, 2, 2, 3, 0], fingers: [0, 1, 2, 3, 4, 1], barre: { offset: 0, from: 1, to: 5, finger: 1 } }
    ],
    '7sus4': [
      { base: 1, offsets: ['x', 0, 2, 0, 3, 0], fingers: [0, 1, 3, 1, 4, 1], barre: { offset: 0, from: 1, to: 5, finger: 1 } }
    ],
    'aug': [
      { base: 2, offsets: ['x', 'x', 0, 3, 3, 2], fingers: [0, 0, 0, 2, 3, 1] },
      { base: 1, offsets: ['x', 0, -1, -2, -2, 'x'], fingers: [0, 4, 3, 1, 2, 0] }
    ],
    'dim': [
      { base: 1, offsets: ['x', 0, 1, 2, 1, 'x'], fingers: [0, 1, 2, 4, 3, 0] }
    ],
    'dim7': [
      { base: 1, offsets: ['x', 0, 1, -1, 1, 'x'], fingers: [0, 2, 3, 1, 4, 0] }
    ],
    'm7b5': [
      { base: 1, offsets: ['x', 0, 1, 0, 1, 'x'], fingers: [0, 1, 3, 2, 4, 0] }
    ],
    '5': [
      { base: 0, offsets: [0, 2, 2, 'x', 'x', 'x'], fingers: [1, 3, 4, 0, 0, 0] },
      { base: 1, offsets: ['x', 0, 2, 2, 'x', 'x'], fingers: [0, 1, 3, 4, 0, 0] }
    ]
  };

  function parseChordName(raw) {
    if (!raw) return null;
    let s = String(raw).trim()
      .replace(/♯/g, '#')
      .replace(/♭/g, 'b')
      .replace(/^\[|\]$/g, '')
      .trim();

    // Handle leading '+' notation like "+B" -> "Baug"
    if (/^\+[A-Ga-g][#b]?$/.test(s)) {
      s = s.slice(1) + 'aug';
    }

    // Match root + quality + optional /bass
    const m = s.match(/^([A-Ga-g])([#b]?)(.*?)(?:\/([A-Ga-g][#b]?|[0-9]+))?$/);
    if (!m) return null;

    const rootNote = m[1].toUpperCase() + (m[2] || '');
    const rootSemi = NOTE_TO_SEMI[rootNote];
    if (rootSemi === undefined) return null;

    let rawQual = (m[3] || '').trim();
    let bassOrExt = m[4] ? m[4].trim() : null;
    let bassNote = null;
    let bassSemi = null;

    if (bassOrExt) {
      if (/^[0-9]+$/.test(bassOrExt)) {
        // Extension after slash like m7b5/11
        rawQual = rawQual + '/' + bassOrExt;
      } else {
        bassNote = bassOrExt[0].toUpperCase() + bassOrExt.slice(1);
        bassSemi = NOTE_TO_SEMI[bassNote] !== undefined ? NOTE_TO_SEMI[bassNote] : null;
      }
    }

    // Normalize quality
    let qual = rawQual;
    if (qual === '+' || qual === 'aug5' || qual === '#5') qual = 'aug';
    else if (qual === '+7' || qual === '7#5' || qual === '7+') qual = 'aug7';
    else if (qual === 'min' || qual === '-') qual = 'm';
    else if (qual === 'min7' || qual === '-7') qual = 'm7';
    else if (qual === 'M7' || qual === 'Δ' || qual === 'Δ7') qual = 'maj7';
    else if (qual === 'mM7' || qual === 'm(maj7)') qual = 'mMaj7';
    else if (qual === '°' || qual === 'o') qual = 'dim';
    else if (qual === '°7' || qual === 'o7') qual = 'dim7';
    else if (qual === 'ø' || qual === 'ø7' || qual === 'min7b5' || qual === 'm7-5') qual = 'm7b5';
    else if (qual === 'sus') qual = 'sus4';
    else if (qual === '2') qual = 'sus2';
    else if (qual === '4') qual = 'sus4';

    const intervals = QUALITY_INTERVALS[qual] || QUALITY_INTERVALS[''];
    const useFlats = rootNote.includes('b') || ['F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb'].includes(rootNote);
    const palette = useFlats ? NOTE_NAMES_FLAT : NOTE_NAMES_SHARP;

    const noteSet = [];
    const seen = new Set();
    intervals.forEach(iv => {
      const semi = (rootSemi + iv) % 12;
      if (!seen.has(semi)) {
        seen.add(semi);
        // For aug chords (e.g. Daug -> D, F#, A#), prefer sharp for the #5
        if (qual === 'aug' && iv === 8 && !rootNote.includes('b')) {
          noteSet.push(NOTE_NAMES_SHARP[semi]);
        } else {
          noteSet.push(palette[semi]);
        }
      }
    });
    if (bassSemi !== null && !seen.has(bassSemi)) {
      noteSet.unshift(bassNote);
    }

    const canonical = rootNote + qual + (bassNote ? '/' + bassNote : '');
    return {
      display: s,
      canonical,
      rootNote,
      rootSemi,
      qual,
      bassNote,
      bassSemi,
      intervals,
      notes: noteSet
    };
  }

  function buildMovableVoicing(parsed) {
    const shapes = MOVABLE_SHAPES[parsed.qual];
    if (!shapes) return null;

    const baseSemis = [4, 9, 2]; // E=4, A=9, D=2
    let best = null;
    let bestScore = Infinity;

    shapes.forEach(shape => {
      const baseSemi = baseSemis[shape.base];
      let rootFret = (parsed.rootSemi - baseSemi + 12) % 12;

      // Check minimum offset so no fret goes negative
      const minOffset = Math.min(...shape.offsets.filter(o => typeof o === 'number'));
      if (rootFret + minOffset < 0) rootFret += 12;
      if (rootFret === 0 && shape.barre) rootFret = 12; // avoid unnecessary 0-barre if open exists; or allow fret 12 only if needed
      if (rootFret === 0 && minOffset < 0) rootFret += 12;

      const frets = shape.offsets.map(o => (o === 'x' ? 'x' : rootFret + o));
      const numericFrets = frets.filter(f => typeof f === 'number' && f > 0);
      const maxFret = numericFrets.length ? Math.max(...numericFrets) : 0;
      const minFret = numericFrets.length ? Math.min(...numericFrets) : 0;

      if (maxFret > 13) return;

      const score = minFret * 2 + (shape.base === 0 ? 0 : 0.5);
      if (score < bestScore) {
        bestScore = score;
        const barre = shape.barre && (rootFret + shape.barre.offset > 0)
          ? { fret: rootFret + shape.barre.offset, from: shape.barre.from, to: shape.barre.to, finger: shape.barre.finger }
          : null;
        best = {
          frets,
          fingers: shape.fingers.slice(),
          barre
        };
      }
    });

    return best;
  }

  // Fallback algorithmic voicing finder for any chord not in dictionary/movable shapes
  function generateAlgorithmicVoicing(parsed) {
    const allowedSemis = new Set(parsed.intervals.map(iv => (parsed.rootSemi + iv) % 12));
    if (parsed.bassSemi !== null) allowedSemis.add(parsed.bassSemi);
    const targetBass = parsed.bassSemi !== null ? parsed.bassSemi : parsed.rootSemi;

    let bestVoicing = null;
    let bestScore = -Infinity;

    for (let startFret = 1; startFret <= 9; startFret++) {
      const frets = [];
      let foundBass = false;
      const covered = new Set();

      for (let s = 0; s < 6; s++) {
        const openSemi = STRING_MIDI[s] % 12;
        const candidates = [];
        if (allowedSemis.has(openSemi)) candidates.push(0);
        for (let f = startFret; f <= startFret + 3; f++) {
          if (allowedSemis.has((openSemi + f) % 12)) candidates.push(f);
        }

        if (!foundBass) {
          const bassMatch = candidates.find(f => (openSemi + f) % 12 === targetBass);
          if (bassMatch !== undefined) {
            frets.push(bassMatch);
            foundBass = true;
            covered.add(targetBass);
          } else {
            frets.push('x');
          }
        } else if (candidates.length > 0) {
          // Prefer uncovered chord tones, then lower frets
          candidates.sort((a, b) => {
            const sa = (openSemi + a) % 12;
            const sb = (openSemi + b) % 12;
            const ua = covered.has(sa) ? 1 : 0;
            const ub = covered.has(sb) ? 1 : 0;
            if (ua !== ub) return ua - ub;
            return a - b;
          });
          const pick = candidates[0];
          frets.push(pick);
          covered.add((openSemi + pick) % 12);
        } else {
          frets.push('x');
        }
      }

      const played = frets.filter(f => f !== 'x').length;
      if (!foundBass || played < 3) continue;

      const score = covered.size * 20 + played * 3 - startFret * 1.5;
      if (score > bestScore) {
        bestScore = score;
        // Assign simple finger numbers by fret order
        const fingers = frets.map(f => {
          if (f === 'x' || f === 0) return 0;
          return Math.min(4, Math.max(1, f - startFret + 1));
        });
        bestVoicing = { frets, fingers, barre: null };
      }
    }

    return bestVoicing;
  }

  function resolveChord(raw) {
    const parsed = parseChordName(raw);
    if (!parsed) return null;

    // 1. Exact dictionary match (try canonical and enharmonic equivalent)
    let voicing = EXACT_VOICINGS[parsed.canonical] || EXACT_VOICINGS[parsed.display];
    if (!voicing) {
      const sharpRoot = NOTE_NAMES_SHARP[parsed.rootSemi];
      const flatRoot = NOTE_NAMES_FLAT[parsed.rootSemi];
      const suffix = parsed.qual + (parsed.bassNote ? '/' + parsed.bassNote : '');
      voicing = EXACT_VOICINGS[sharpRoot + suffix] || EXACT_VOICINGS[flatRoot + suffix];
    }

    // 2. Movable shape (when no custom bass note)
    if (!voicing && !parsed.bassNote) {
      voicing = buildMovableVoicing(parsed);
    }

    // 3. Algorithmic fallback
    if (!voicing) {
      voicing = generateAlgorithmicVoicing(parsed);
    }

    if (!voicing) return null;
    return { ...parsed, voicing };
  }

  // Render Horizontal Guitar Fretboard SVG (high e on top, low E on bottom)
  function renderFretboardSVG(chord) {
    const { frets, fingers, barre } = chord.voicing;
    const playedFrets = frets.filter(f => typeof f === 'number' && f > 0);
    const maxFret = playedFrets.length ? Math.max(...playedFrets) : 3;
    const minFret = playedFrets.length ? Math.min(...playedFrets) : 1;

    const numFrets = 4;
    const startFret = maxFret <= 4 ? 1 : minFret;
    const showNut = startFret === 1;

    const W = 380;
    const H = 226;
    const boardX = 76;
    const boardY = 18;
    const boardW = 286;
    const boardH = 172;
    const fretW = boardW / numFrets;
    const stringGap = boardH / 5;

    // Visual row 0 = high e (frets[5]), row 5 = low E (frets[0])
    const stringY = (stringIdx) => boardY + (5 - stringIdx) * stringGap;
    const fretCenterX = (fretNum) => boardX + (fretNum - startFret + 0.5) * fretW;

    const inlays = [3, 5, 7, 9, 12];
    let inlaySvg = '';
    for (let i = 0; i < numFrets; i++) {
      const f = startFret + i;
      if (inlays.includes(f)) {
        const cx = fretCenterX(f);
        if (f === 12) {
          inlaySvg += `<circle cx="${cx}" cy="${boardY + stringGap * 1.5}" r="5.5" fill="#e8dcc8" opacity="0.55"/>`;
          inlaySvg += `<circle cx="${cx}" cy="${boardY + stringGap * 3.5}" r="5.5" fill="#e8dcc8" opacity="0.55"/>`;
        } else {
          inlaySvg += `<circle cx="${cx}" cy="${boardY + boardH / 2}" r="6" fill="#e8dcc8" opacity="0.55"/>`;
        }
      }
    }

    // Fret wires (use <rect> instead of vertical <line> so SVG gradient renders properly)
    let fretsSvg = '';
    for (let i = 1; i <= numFrets; i++) {
      const x = boardX + i * fretW;
      fretsSvg += `<rect x="${x - 1.25}" y="${boardY}" width="2.5" height="${boardH}" fill="url(#fretGrad)" opacity="0.72"/>`;
    }

    // Nut or left fret bar
    const nutSvg = showNut
      ? `<rect x="${boardX - 5}" y="${boardY - 2}" width="8" height="${boardH + 4}" rx="2" fill="url(#nutGrad)" stroke="#b8a88e" stroke-width="0.8"/>`
      : `<rect x="${boardX - 1.25}" y="${boardY}" width="2.5" height="${boardH}" fill="url(#fretGrad)" opacity="0.72"/>`;

    // Strings (thick bass strings on bottom, thin treble on top)
    let stringsSvg = '';
    let labelsSvg = '';
    for (let s = 0; s < 6; s++) {
      const y = stringY(s);
      const thickness = [2.8, 2.3, 1.9, 1.4, 1.15, 0.95][s];
      const isWound = s <= 2;
      const strokeColor = isWound ? '#c8a97e' : '#d6dae2';
      stringsSvg += `<line x1="${boardX}" y1="${y}" x2="${boardX + boardW}" y2="${y}" stroke="${strokeColor}" stroke-width="${thickness}" opacity="0.92"/>`;

      // String name on far left
      labelsSvg += `<text x="20" y="${y + 5}" fill="#a89a88" font-size="14" font-weight="700" font-family="Assistant, system-ui, sans-serif" text-anchor="middle">${STRING_LABELS[s]}</text>`;

      // Open (O) or Muted (×) indicator
      const val = frets[s];
      if (val === 0) {
        labelsSvg += `<circle cx="48" cy="${y}" r="6.5" fill="none" stroke="#FFF3E2" stroke-width="2.2"/>`;
      } else if (val === 'x') {
        labelsSvg += `<g stroke="#9ca3af" stroke-width="2.2" stroke-linecap="round">
          <line x1="43" y1="${y - 5}" x2="53" y2="${y + 5}"/>
          <line x1="53" y1="${y - 5}" x2="43" y2="${y + 5}"/>
        </g>`;
      } else {
        labelsSvg += `<circle cx="48" cy="${y}" r="2.2" fill="#52493f"/>`;
      }
    }

    // Barre bar (if present and visible)
    let barreSvg = '';
    if (barre && barre.fret >= startFret && barre.fret < startFret + numFrets) {
      const cx = fretCenterX(barre.fret);
      const yTop = stringY(barre.to);
      const yBot = stringY(barre.from);
      const barH = Math.max(26, yBot - yTop + 26);
      barreSvg = `<rect x="${cx - 13}" y="${yTop - 13}" width="26" height="${barH}" rx="13" fill="#E86A33" stroke="#FFF3E2" stroke-width="1.5" opacity="0.95"/>`;
      if (barre.finger) {
        barreSvg += `<text x="${cx}" y="${(yTop + yBot) / 2 + 5}" fill="#FFFFFF" font-size="14" font-weight="800" font-family="Assistant, system-ui, sans-serif" text-anchor="middle">${barre.finger}</text>`;
      }
    }

    // Finger dots
    let dotsSvg = '';
    for (let s = 0; s < 6; s++) {
      const f = frets[s];
      if (typeof f !== 'number' || f <= 0) continue;
      if (f < startFret || f >= startFret + numFrets) continue;
      // Skip individual dots covered by barre
      if (barre && f === barre.fret && s >= barre.from && s <= barre.to) continue;

      const cx = fretCenterX(f);
      const cy = stringY(s);
      const finger = fingers && fingers[s] ? fingers[s] : '';
      dotsSvg += `
        <g>
          <circle cx="${cx}" cy="${cy}" r="13.5" fill="#E86A33" stroke="#FFF3E2" stroke-width="1.6"/>
          ${finger ? `<text x="${cx}" y="${cy + 5}" fill="#FFFFFF" font-size="14" font-weight="800" font-family="Assistant, system-ui, sans-serif" text-anchor="middle">${finger}</text>` : ''}
        </g>`;
    }

    // Fret numbers along bottom
    let fretNumsSvg = '';
    for (let i = 0; i < numFrets; i++) {
      const f = startFret + i;
      const cx = fretCenterX(f);
      fretNumsSvg += `<text x="${cx}" y="${boardY + boardH + 26}" fill="#C89558" font-size="14" font-weight="700" font-family="Assistant, system-ui, sans-serif" text-anchor="middle">${f}</text>`;
    }

    return `
      <svg class="chord-svg" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="דיאגרמת אקורד ${chord.display}">
        <defs>
          <linearGradient id="woodGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#4e3222"/>
            <stop offset="50%" stop-color="#3c2418"/>
            <stop offset="100%" stop-color="#2e1a11"/>
          </linearGradient>
          <linearGradient id="fretGrad" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="#8b8f96"/>
            <stop offset="50%" stop-color="#e5e7eb"/>
            <stop offset="100%" stop-color="#7c8087"/>
          </linearGradient>
          <linearGradient id="nutGrad" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="#efe3cd"/>
            <stop offset="100%" stop-color="#d7c5a5"/>
          </linearGradient>
        </defs>
        <rect x="${boardX}" y="${boardY}" width="${boardW}" height="${boardH}" rx="4" fill="url(#woodGrad)" stroke="#6d4b34" stroke-width="1.2"/>
        ${inlaySvg}
        ${fretsSvg}
        ${nutSvg}
        ${stringsSvg}
        ${labelsSvg}
        ${barreSvg}
        ${dotsSvg}
        ${fretNumsSvg}
      </svg>`;
  }

  // Render 2-Octave Piano Keyboard SVG (C to B x2, 14 white keys)
  function renderPianoSVG(chord) {
    const activeKeys = new Map(); // keyIndex (0..23) -> { label, isBass }
    const labelBySemi = new Map();
    chord.notes.forEach(n => {
      const semi = NOTE_TO_SEMI[n];
      if (semi !== undefined && !labelBySemi.has(semi)) {
        labelBySemi.set(semi, n);
      }
    });

    const getLabel = (semi) => labelBySemi.get(semi) || NOTE_NAMES_SHARP[semi];

    if (chord.bassSemi !== null) {
      const bassKey = chord.bassSemi;
      activeKeys.set(bassKey, { label: chord.bassNote || getLabel(bassKey), isBass: true });

      chord.intervals.forEach(iv => {
        const semi = (chord.rootSemi + iv) % 12;
        let k = semi;
        if (k <= bassKey) k += 12;
        if (k <= 23 && !activeKeys.has(k)) {
          activeKeys.set(k, { label: getLabel(semi), isBass: false });
        }
      });
    } else {
      chord.intervals.forEach((iv, idx) => {
        let k = chord.rootSemi + iv;
        while (k > 23) k -= 12;
        const semi = k % 12;
        if (!activeKeys.has(k)) {
          activeKeys.set(k, { label: getLabel(semi), isBass: idx === 0 });
        }
      });
    }

    const W = 380;
    const H = 104;
    const padX = 8;
    const padY = 6;
    const whiteW = 26; // 14 * 26 = 364; 364 + 16 = 380
    const whiteH = 92;
    const blackW = 16;
    const blackH = 56;

    const WHITE_SEMIS = [0, 2, 4, 5, 7, 9, 11];
    const BLACK_AFTER_WHITE = [
      { whiteOffset: 0, semi: 1 },
      { whiteOffset: 1, semi: 3 },
      { whiteOffset: 3, semi: 6 },
      { whiteOffset: 4, semi: 8 },
      { whiteOffset: 5, semi: 10 }
    ];

    let whiteSvg = '';
    let blackSvg = '';

    for (let oct = 0; oct < 2; oct++) {
      // White keys
      WHITE_SEMIS.forEach((semi, wi) => {
        const keyIdx = oct * 12 + semi;
        const x = padX + (oct * 7 + wi) * whiteW;
        const active = activeKeys.get(keyIdx);
        const fill = active ? (active.isBass ? '#D95D24' : '#E86A33') : 'url(#whiteKeyGrad)';
        whiteSvg += `<rect x="${x}" y="${padY}" width="${whiteW - 1}" height="${whiteH}" rx="3" fill="${fill}" stroke="#231c1a" stroke-width="1"/>`;
        if (active) {
          whiteSvg += `<text x="${x + (whiteW - 1) / 2}" y="${padY + whiteH - 10}" fill="#FFFFFF" font-size="11.5" font-weight="800" font-family="Assistant, system-ui, sans-serif" text-anchor="middle">${active.label}</text>`;
        }
      });

      // Black keys
      BLACK_AFTER_WHITE.forEach(({ whiteOffset, semi }) => {
        const keyIdx = oct * 12 + semi;
        const x = padX + (oct * 7 + whiteOffset + 1) * whiteW - blackW / 2 - 0.5;
        const active = activeKeys.get(keyIdx);
        const fill = active ? (active.isBass ? '#D95D24' : '#E86A33') : 'url(#blackKeyGrad)';
        const stroke = active ? '#FFF3E2' : '#09070a';
        blackSvg += `<rect x="${x}" y="${padY}" width="${blackW}" height="${blackH}" rx="2.5" fill="${fill}" stroke="${stroke}" stroke-width="${active ? '1.3' : '1'}"/>`;
        if (active) {
          blackSvg += `<text x="${x + blackW / 2}" y="${padY + blackH - 8}" fill="#FFFFFF" font-size="9.5" font-weight="800" font-family="Assistant, system-ui, sans-serif" text-anchor="middle">${active.label}</text>`;
        }
      });
    }

    return `
      <svg class="chord-piano-svg" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="אקורד ${chord.display} בפסנתר">
        <defs>
          <linearGradient id="whiteKeyGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#f7f2e8"/>
            <stop offset="100%" stop-color="#dfd5c5"/>
          </linearGradient>
          <linearGradient id="blackKeyGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#2c262b"/>
            <stop offset="100%" stop-color="#120f14"/>
          </linearGradient>
        </defs>
        <rect x="4" y="2" width="${W - 8}" height="${H - 4}" rx="6" fill="#0d0a0f" stroke="rgba(200,149,88,0.28)" stroke-width="1"/>
        ${whiteSvg}
        ${blackSvg}
      </svg>`;
  }

  // Web Audio API Real Acoustic Guitar Samples (FluidR3_GM Steel Guitar) + offline fallback
  const SAMPLE_BASE_URL = 'https://cdn.jsdelivr.net/gh/gleitz/midi-js-soundfonts@gh-pages/FluidR3_GM/acoustic_guitar_steel-mp3/';
  const SAMPLE_NOTE_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  const sampleCache = new Map();
  let audioCtx = null;

  function getAudioContext() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!audioCtx) audioCtx = new AudioCtx();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    return audioCtx;
  }

  function midiToSampleName(midi) {
    const note = SAMPLE_NOTE_NAMES[midi % 12];
    const octave = Math.floor(midi / 12) - 1;
    return `${note}${octave}`;
  }

  function loadNoteSample(midi) {
    const name = midiToSampleName(midi);
    if (sampleCache.has(name)) return sampleCache.get(name);

    const promise = (async () => {
      try {
        const ctx = getAudioContext();
        if (!ctx) return null;
        const resp = await fetch(`${SAMPLE_BASE_URL}${name}.mp3`);
        if (!resp.ok) return null;
        const arrBuf = await resp.arrayBuffer();
        return await ctx.decodeAudioData(arrBuf);
      } catch (_) {
        sampleCache.delete(name);
        return null;
      }
    })();

    sampleCache.set(name, promise);
    return promise;
  }

  function preloadChordSamples(chord) {
    if (!chord || !chord.voicing) return;
    chord.voicing.frets.forEach((f, s) => {
      if (f === 'x') return;
      loadNoteSample(STRING_MIDI[s] + f);
    });
  }

  function strumChordFallback(ctx, chord) {
    const now = ctx.currentTime;
    let delay = 0;

    chord.voicing.frets.forEach((f, s) => {
      if (f === 'x') return;
      const midi = STRING_MIDI[s] + f;
      const freq = 440 * Math.pow(2, (midi - 69) / 12);
      const start = now + delay;
      delay += 0.032;

      const osc = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);

      osc2.type = 'sawtooth';
      osc2.frequency.setValueAtTime(freq, start);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(Math.min(3200, freq * 6), start);
      filter.frequency.exponentialRampToValueAtTime(Math.max(420, freq * 1.4), start + 1.3);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.14, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 1.65);

      const mix2 = ctx.createGain();
      mix2.gain.value = 0.22;

      osc.connect(filter);
      osc2.connect(mix2);
      mix2.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);

      osc.start(start);
      osc2.start(start);
      osc.stop(start + 1.7);
      osc2.stop(start + 1.7);
    });
  }

  async function strumChord(chord) {
    try {
      const ctx = getAudioContext();
      if (!ctx) return;

      const notes = [];
      chord.voicing.frets.forEach((f, s) => {
        if (f !== 'x') notes.push({ stringIdx: s, midi: STRING_MIDI[s] + f });
      });
      if (!notes.length) return;

      const buffers = await Promise.all(notes.map(n => loadNoteSample(n.midi)));
      if (buffers.some(b => !b)) {
        strumChordFallback(ctx, chord);
        return;
      }

      const now = ctx.currentTime + 0.01;
      const master = ctx.createGain();
      master.gain.value = 0.65;
      master.connect(ctx.destination);

      let delay = 0;
      buffers.forEach((buffer, idx) => {
        const start = now + delay;
        // Natural relaxed strum timing: 42-56ms between strings
        delay += 0.042 + Math.random() * 0.014;

        const src = ctx.createBufferSource();
        src.buffer = buffer;

        const strGain = ctx.createGain();
        // Slight velocity variation per string for natural feel
        const baseVel = idx === 0 ? 0.92 : (0.80 + Math.random() * 0.14);
        strGain.gain.setValueAtTime(baseVel, start);
        strGain.gain.setValueAtTime(baseVel, start + 1.8);
        strGain.gain.exponentialRampToValueAtTime(0.0001, start + 2.6);

        src.connect(strGain);
        strGain.connect(master);
        src.start(start);
        src.stop(start + 2.65);
      });
    } catch (_) { /* ignore audio errors */ }
  }

  // Modal DOM singleton
  let overlayEl = null;
  let currentChord = null;

  function ensureModal() {
    if (overlayEl && document.body.contains(overlayEl)) return overlayEl;

    overlayEl = document.createElement('div');
    overlayEl.className = 'chord-modal-overlay';
    overlayEl.setAttribute('aria-hidden', 'true');
    overlayEl.innerHTML = `
      <div class="chord-modal-card" role="dialog" aria-modal="true" aria-labelledby="chordModalTitle" dir="ltr">
        <div class="chord-modal-header">
          <span class="chord-modal-name" id="chordModalTitle"></span>
          <button type="button" class="chord-play-btn" id="chordPlayBtn" aria-label="השמע אקורד" title="השמע אקורד">
            <i class="fa-solid fa-volume-high"></i>
          </button>
          <button type="button" class="chord-close-btn" id="chordCloseBtn" aria-label="סגור" title="סגור">&times;</button>
        </div>
        <div class="chord-modal-tabs" id="chordModalTabs"></div>
        <div class="chord-modal-body" id="chordModalBody"></div>
      </div>
    `;

    document.body.appendChild(overlayEl);

    overlayEl.addEventListener('click', (e) => {
      if (e.target === overlayEl) close();
    });

    overlayEl.querySelector('#chordCloseBtn').addEventListener('click', close);
    overlayEl.querySelector('#chordPlayBtn').addEventListener('click', () => {
      if (currentChord) {
        const btn = overlayEl.querySelector('#chordPlayBtn');
        btn.classList.add('playing');
        strumChord(currentChord);
        setTimeout(() => btn.classList.remove('playing'), 450);
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && overlayEl && overlayEl.classList.contains('open')) {
        close();
      }
    });

    return overlayEl;
  }

  function renderActiveChord(chord) {
    currentChord = chord;
    const nameEl = overlayEl.querySelector('#chordModalTitle');
    const bodyEl = overlayEl.querySelector('#chordModalBody');

    nameEl.textContent = chord.display;
    bodyEl.innerHTML = renderFretboardSVG(chord) + renderPianoSVG(chord);
    preloadChordSamples(chord);
  }

  function open(rawText) {
    if (!rawText) return;
    // Split multi-chord brackets like "A,Em,B,G"
    const tokens = String(rawText)
      .replace(/^\[|\]$/g, '')
      .split(/[,،]+/)
      .map(t => t.trim())
      .filter(Boolean);

    const resolved = tokens.map(resolveChord).filter(Boolean);
    if (!resolved.length) return;

    ensureModal();
    const tabsEl = overlayEl.querySelector('#chordModalTabs');

    if (resolved.length > 1) {
      tabsEl.style.display = 'flex';
      tabsEl.innerHTML = '';
      resolved.forEach((ch, idx) => {
        const tab = document.createElement('button');
        tab.type = 'button';
        tab.className = 'chord-tab-btn' + (idx === 0 ? ' active' : '');
        tab.textContent = ch.display;
        tab.addEventListener('click', () => {
          tabsEl.querySelectorAll('.chord-tab-btn').forEach(b => b.classList.remove('active'));
          tab.classList.add('active');
          renderActiveChord(ch);
        });
        tabsEl.appendChild(tab);
      });
    } else {
      tabsEl.style.display = 'none';
      tabsEl.innerHTML = '';
    }

    renderActiveChord(resolved[0]);
    overlayEl.classList.add('open');
    overlayEl.setAttribute('aria-hidden', 'false');
  }

  function close() {
    if (!overlayEl) return;
    overlayEl.classList.remove('open');
    overlayEl.setAttribute('aria-hidden', 'true');
  }

  root.ChordPopup = { open, close, resolveChord };
})(window);
