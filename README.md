# Fastest Top-10 Word Frequency Sprint in Node

[![make.fun competition](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![make.fun rank](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/lerrboyy/wordfreq-sprint-20261217/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![make.fun reward](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/lerrboyy/wordfreq-sprint-20261217/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)

Entry for the make.fun bounty
[Fastest Top-10 Word Frequency Sprint in Node](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636):
read lowercase a-z words from `/input/<id>.in`, write the ten most frequent
words with their counts to `/output/<id>.out`, count descending, ties in
ascending lexicographic order. Least CPU time wins.

## How it works

- One pass over the input `Buffer`; the guaranteed alphabet means a byte
  above 96 is a letter and anything else ends a word — no regex, no split,
  no per-word string allocation on the hot path.
- Words of up to 11 letters pack exactly into a base-26 code in a double
  (largest code 2*26^11 - 1 < 2^53; leading 1 makes length implicit), so identity is always
  exact, never hash-only: planted hash-collision pairs and the word
  `constructor` are counted correctly.
- Short words are counted in a custom open-addressing table over typed
  arrays (`Float64Array` keys, `Int32Array` counts), sized from the input
  length with a grow-and-rehash safety path. Words longer than 11 letters
  (up to 3,000 in the hidden tests) fall back to a `Map` keyed by their
  exact text.
- Partial top-10 selection: find the 10th-place count threshold first, then
  keep only the lexicographically smallest tied words that can still place;
  each distinct word remembers its first two letters, so tied candidates
  that cannot enter the answer are never even decoded. Ties at 10th place
  resolve lexicographically, prefix words first. No full sort of every
  distinct word.
- A 16 KiB sample picks the path: if words average over 20 letters (the
  long-word family test), V8's C++ split + string hashing beats the byte
  scan; otherwise the byte scan wins. Both paths are exact, so the sample
  only ever affects speed.
- Deterministic: no randomness, no clock; the answer order is fully
  determined by (count, word).

## Run

```sh
node main.ts            # reads /input/<id>.in, writes /output/<id>.out
node main.ts in out     # optional local override: input/output directories
```

Node.js 22+, standard library only (`node:fs`), no network.

## License

MIT — see [LICENSE](LICENSE).
