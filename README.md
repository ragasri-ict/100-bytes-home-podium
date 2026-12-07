# 100 Bytes Home

**Some things are worth sending.**

You have 100 bytes left. What would you send home?

A narrative puzzle about sending memories from beyond the Moon. Pack a memory, spend bytes on repair packets, then see what Dad can recover from the packets that reach him.

**Try the handoff.** In Capsule, draw a window and keep Raw, 1 data packet and 1 repair packet. Encode, erase D1, and export the surviving 42-byte repair packet. Open that file in another offline browser to recover the drawing.

## Play

Open [index.html](index.html) directly in a current desktop browser. For offline play, extract the full project ZIP and open the file with networking disabled. The game needs no server or install.

- **Story** follows six memories and the replies they bring home. In First Light, each repair covers one forecast loss. Pick 3 repairs, keep Whole view and Raw, then transmit. It costs 96 bytes.
- **Signal** gives everyone who uses the same seed the same puzzle. Try `S1-0000002A` and see how close you can get to the minimum wire cost.
- **Capsule** lets you draw a 16×16 image or write a note, erase real packets, then recover or export the surviving `.100bytes` file.

## Verify

```sh
node --test
node tools/verify-size.mjs --release
```

Minimalist Hack track **The 100KB Club** caps the full uncompressed project at **102,400 bytes**, excluding the root `.git` directory. Inside the game, each transmission has its own budget of up to **100 bytes**. The [wire specification](PROTOCOL.md) and [test evidence](PHASE_TRACKER.md) explain what counts and how we checked recovery.

Built with native HTML, CSS, Canvas, JavaScript and Web Audio. See [project provenance and AI assistance](DECISIONS.md).
