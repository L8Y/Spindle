# Spindle

A digital vinyl turntable. Press your own songs into records, keep them on a wall, and play them on 3D turntables.

**Live:** https://l8y.github.io/Spindle/

Every push to `main` is tested, built and published to GitHub Pages by `.github/workflows/deploy.yml`.
Spindle installs as an app from the browser, and the record playing shows in the phone's media controls.

## The room

Spindle is one record room you walk around in, with a character you move.

- **Pressing table (left)**: drop in a song (mp3, wav, m4a, ogg, flac), pick a vinyl colour and finish, and press it. The puck is heated, pressed, cooled and handed to you.
- **The wall (ahead)**: every record lives in its sleeve on the shelves. Click one and it flies into your hands.
- **The console (right)**: up to four turntables. Walk up to one, open the lid and drag the record you're carrying onto the platter.
- **Cleaning corner (back left)**: the record cleaning machine and brush. Dust builds up over time.

Music keeps playing while you walk away from a turntable.

## Moving around

- **WASD or the arrow keys** walk, **tap the floor** to walk there, **drag** to look around.
- **E** (or Enter) uses the station you're standing at, **Esc** steps back.
- The dock along the bottom takes you straight to the press, the records, the turntables or the cleaning corner.

## Playing rules

- There is no skip button. Speed is 1x, 2x or 3x.
- Press **Start** on the deck and the arm cues itself onto the lead-in, or drag the tonearm by hand and let go over the grooves to drop the needle anywhere.
- The platter spins up and coasts down, and the pitch bends with it.
- Dust adds crackle and pops. Take the record to the cleaning corner and brush it on the spinning platter.
- Any record can go on any turntable.

## Layout checks

`src/__tests__/framing.test.ts` projects each station's camera onto laptop, small laptop, upright tablet and phone screens and checks that the station stays inside the free part of the screen, below the top bar, centred, and with the camera inside the room.

## Stack

React + TypeScript + Vite, React Three Fiber and drei for the 3D room, the Web Audio API for sound and crackle, zustand for state. All saving goes through `src/lib/storage.ts`: today it keeps songs and sleeves in IndexedDB and the library in localStorage, all in the browser with no server, and a server backend (for login and cloud storage) can be plugged in there later. It installs as a PWA, and Capacitor can wrap it for Android later.

```bash
npm install
npm run dev
npm test
```
