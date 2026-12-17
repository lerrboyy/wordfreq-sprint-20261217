// Fastest Top-10 Word Frequency Sprint in Node.
//
// Hot path: one pass over the input bytes. Words of up to 11 letters pack
// exactly into a base-26 code held in a double (the largest such code, for
// eleven z's, is 2*26^11 - 1 < 2^53; a leading 1 makes the length
// implicit), so counting needs no per-word string allocation and identity is
// always exact -- never hash-only, so planted hash-collision pairs and the
// word "constructor" count correctly. Short words are counted in a custom
// open-addressing table over typed arrays; longer words fall back to a Map
// keyed by their exact text. If a sample shows the text is dominated by
// long words, a split+Map path (C++ tokenising and hashing) beats the byte
// scan and is used instead; both paths are exact.
//
// Selection is partial: find the 10th-place count threshold, collect the
// words above it, and keep only the lexicographically smallest tied words
// that can still take a remaining place. Each distinct short word remembers
// its first two letters, so tied candidates that cannot enter the answer
// are never even decoded.

import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

const inDir = process.argv[2] || process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir =
  process.argv[3] || process.env.MAKEFUN_OUTPUT_DIR || '/output';
const name = readdirSync(inDir)[0];
const buf = readFileSync(inDir + '/' + name);
const n = buf.length;

type Entry = { word: string; count: number };

// Keep the ten largest counts seen; the last one is the 10th-place
// threshold when there are at least ten distinct words.
const topCounts: number[] = [];
function offerCount(c: number): void {
  if (topCounts.length === 10 && c <= topCounts[9]) return;
  let i = topCounts.length;
  topCounts.push(c);
  while (i > 0 && topCounts[i - 1] < c) {
    topCounts[i] = topCounts[i - 1];
    i--;
  }
  topCounts[i] = c;
  if (topCounts.length > 10) topCounts.pop();
}

// The lexicographically smallest tied words that could still place, kept
// sorted ascending, at most ten of them.
const best: string[] = [];
let worstPrefix = 65535; // first two letters of best's last word, packed
function considerTied(w: string): void {
  if (best.length === 10 && w >= best[9]) return;
  let i = best.length;
  best.push(w);
  while (i > 0 && best[i - 1] > w) {
    best[i] = best[i - 1];
    i--;
  }
  best[i] = w;
  if (best.length > 10) best.pop();
  if (best.length === 10) {
    const worst = best[9];
    worstPrefix =
      worst.charCodeAt(0) * 32 + (worst.length > 1 ? worst.charCodeAt(1) : 0);
  }
}

function finish(definite: Entry[], threshold: number): string {
  const need = 10 - definite.length;
  for (let i = 0; i < need && i < best.length; i++) {
    definite.push({ word: best[i], count: threshold });
  }
  definite.sort(
    (a, b) =>
      b.count - a.count || (a.word < b.word ? -1 : a.word > b.word ? 1 : 0),
  );
  let out = '';
  for (const e of definite) out += e.word + ' ' + e.count + '\n';
  return out;
}

// Long-word-dominated text: let V8's C++ split and string hashing do the
// work, with the same partial selection on top.
function longWordPath(): string {
  const map = new Map<string, number>();
  for (const w of buf.toString('latin1').split(/[^a-z]+/)) {
    if (w) map.set(w, (map.get(w) || 0) + 1);
  }
  for (const c of map.values()) offerCount(c);
  const threshold = map.size <= 10 ? 0 : topCounts[9];
  const definite: Entry[] = [];
  for (const [w, c] of map) {
    if (c > threshold) definite.push({ word: w, count: c });
    else if (c === threshold) considerTied(w);
  }
  return finish(definite, threshold);
}

// Byte-scan path for ordinary prose-like text.
function scanPath(): string {
  // Table capacity: a power of two scaled to the input. Distinct short
  // words are bounded by the byte length; the grow path keeps correctness
  // independent of this guess.
  let cap = 1024;
  while (cap < n / 8) cap <<= 1;
  let mask = cap - 1;
  let shift = 32 - Math.log2(cap);
  let keys = new Float64Array(cap); // 0 = empty; real codes are >= 26
  let counts = new Int32Array(cap);
  let prefix = new Uint16Array(cap); // first two letters, packed *32
  const slots: number[] = []; // occupied slots, for selection passes
  let used = 0;
  const longWords = new Map<string, number>(); // words over 11 letters

  function grow(): void {
    const oldKeys = keys;
    const oldCounts = counts;
    const oldPrefix = prefix;
    cap <<= 1;
    mask = cap - 1;
    shift = 32 - Math.log2(cap);
    keys = new Float64Array(cap);
    counts = new Int32Array(cap);
    prefix = new Uint16Array(cap);
    slots.length = 0;
    for (let i = 0; i < oldKeys.length; i++) {
      const code = oldKeys[i];
      if (code === 0) continue;
      let s = (Math.imul(code | 0, 2654435761) >>> shift) & mask;
      while (keys[s] !== 0) s = (s + 1) & mask;
      keys[s] = code;
      counts[s] = oldCounts[i];
      prefix[s] = oldPrefix[i];
      slots.push(s);
    }
  }

  // The input holds only a-z and whitespace (space/tab/LF/CR), so a byte
  // above 96 is a letter and anything else ends a word.
  let code = 1;
  let len = 0;
  for (let i = 0; i < n; i++) {
    const b = buf[i];
    if (b > 96) {
      code = code * 26 + (b - 97);
      len++;
      continue;
    }
    if (len === 0) continue;
    if (len <= 11) {
      let s = (Math.imul(code | 0, 2654435761) >>> shift) & mask;
      for (;;) {
        const k = keys[s];
        if (k === code) {
          counts[s]++;
          break;
        }
        if (k === 0) {
          keys[s] = code;
          counts[s] = 1;
          prefix[s] = buf[i - len] * 32 + (len > 1 ? buf[i - len + 1] : 0);
          slots.push(s);
          if (++used * 10 > cap * 7) grow();
          break;
        }
        s = (s + 1) & mask;
      }
    } else {
      const w = buf.toString('latin1', i - len, i);
      longWords.set(w, (longWords.get(w) || 0) + 1);
    }
    code = 1;
    len = 0;
  }
  if (len !== 0) {
    if (len <= 11) {
      let s = (Math.imul(code | 0, 2654435761) >>> shift) & mask;
      for (;;) {
        const k = keys[s];
        if (k === code) {
          counts[s]++;
          break;
        }
        if (k === 0) {
          keys[s] = code;
          counts[s] = 1;
          prefix[s] = buf[n - len] * 32 + (len > 1 ? buf[n - len + 1] : 0);
          slots.push(s);
          break;
        }
        s = (s + 1) & mask;
      }
    } else {
      const w = buf.toString('latin1', n - len, n);
      longWords.set(w, (longWords.get(w) || 0) + 1);
    }
  }

  for (let i = 0; i < slots.length; i++) offerCount(counts[slots[i]]);
  for (const c of longWords.values()) offerCount(c);
  const threshold =
    slots.length + longWords.size <= 10 ? 0 : topCounts[9];

  const definite: Entry[] = [];
  for (let i = 0; i < slots.length; i++) {
    const s = slots[i];
    const c = counts[s];
    if (c > threshold) {
      definite.push({ word: decode(keys[s]), count: c });
    } else if (c === threshold) {
      // Skip decoding words whose first two letters already lose.
      if (best.length === 10 && prefix[s] > worstPrefix) continue;
      considerTied(decode(keys[s]));
    }
  }
  for (const [w, c] of longWords) {
    if (c > threshold) definite.push({ word: w, count: c });
    else if (c === threshold) considerTied(w);
  }
  return finish(definite, threshold);
}

// Decode a packed base-26 code back to its word.
function decode(c: number): string {
  let s = '';
  while (c > 1) {
    const d = c % 26;
    s = String.fromCharCode(d + 97) + s;
    c = (c - d) / 26;
  }
  return s;
}

// Sample the start of the text: if words average over 20 letters, the
// long-word path wins; otherwise the byte scan does. Either path is exact,
// so the sample only ever affects speed.
const sample = Math.min(n, 16384);
let letters = 0;
let words = 0;
let inWord = false;
for (let i = 0; i < sample; i++) {
  if (buf[i] > 96) {
    letters++;
    if (!inWord) {
      words++;
      inWord = true;
    }
  } else {
    inWord = false;
  }
}
const answer =
  words > 0 && letters / words > 20 ? longWordPath() : scanPath();
writeFileSync(outDir + '/' + name.replace(/\.in$/, '.out'), answer);
