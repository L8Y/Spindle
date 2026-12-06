# Spindle

A digital vinyl turntable. Press your own songs into records, keep them on a wall, and play them on 3D turntables.

## The flow

1. **Pressing plant**: drop in a song (mp3, wav, m4a, ogg, flac). Title, artist and cover art are read from the file's tags when present.
2. **Colour**: pick a vinyl colour and finish (solid, translucent, marble, splatter).
3. **Stamp it**: the puck is heated, pressed, cooled and trimmed, with your cover as the centre label.
4. **The wall**: every record lives in its sleeve on the shelves. Dust builds up over time.
5. **Turntables**: take a record to any turntable desk, open the dust cover, place it, brush it clean, and play.

## Playing rules

- There is no skip button. Speed is 1x, 2x or 3x.
- Press **Start** and the arm cues itself onto the lead-in, or drag the tonearm by hand and let go over the grooves to drop the needle anywhere.
- The platter spins up and coasts down, and the pitch bends with it.
- Dust adds crackle and pops. Pick up the brush and sweep it across the record, or hold it on a spinning record.
- Add as many turntables as you like; any record can go on any turntable.

## Stack

React + TypeScript + Vite, React Three Fiber and drei for the 3D desk, the Web Audio API for sound and crackle, IndexedDB (idb-keyval) for songs and sleeves, zustand for state. Everything stays in the browser; there is no server. It installs as a PWA, and Capacitor can wrap it for Android later.

```bash
npm install
npm run dev
npm test
```
