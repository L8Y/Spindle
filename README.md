# Spindle

A digital vinyl turntable. Press your own songs into records, keep them on a wall, and play them on 3D turntables.

**Live:** https://l8y.github.io/Spindle/

Every push to `main` is tested, built and published to GitHub Pages by `.github/workflows/deploy.yml`.
Spindle installs as an app from the browser, and the record playing shows in the phone's media controls.

## The room

Spindle is one record room you walk around in, with a character you move.

- **Pressing table (left)**: a record has a Side A and a Side B with 4 track slots each. Drop songs (mp3, wav, m4a, ogg, flac) into the slots, pick a vinyl colour and finish, and press it. The pressing order on the bench shows which slots are filled and which are free. The puck is heated, pressed, cooled and handed to you.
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

## Guest mode and online mode

With no account Spindle is in **guest mode**: everything stays in the browser and nothing is sent anywhere. **My music** (top bar) points Spindle at a music folder or song files on the device. New songs either go on the wall by themselves, grouped into records of up to eight by album or folder with their cover art, or wait to be ticked and pressed by hand at the pressing table. The code is in `src/library`.

**Online mode** is invite only. Invited people sign in by emailed link or code (no password), keep records and songs online so they follow them, and share playlists by a link friends can open from WhatsApp to join. Anyone else can ask to join from the sign-in screen, and the admin lets them in or turns them down under *Asking to join* in the account sheet, or adds people directly under *Who can sign in*. It runs on a Supabase project; setup steps are in [`docs/online-setup.md`](docs/online-setup.md), the tables, sharing rules and invite list in [`supabase/migrations`](supabase/migrations), and the code in `src/cloud`.

To try the online screens locally with a stand-in server, run `npm run dev` and open `/?cloud-demo&join=demo-link` (sign-in code `123456`; `you@example.com` is the admin with one request waiting, and only invited emails get in).

## Layout checks

`src/__tests__/framing.test.ts` projects each station's camera onto laptop, small laptop, upright tablet and phone screens and checks that the station stays inside the free part of the screen, below the top bar, centred, and with the camera inside the room.

## Stack

React + TypeScript + Vite, React Three Fiber and drei for the 3D room, the Web Audio API for sound and crackle, zustand for state. All saving in the browser goes through `src/lib/storage.ts` (IndexedDB for songs and sleeves, localStorage for the library). Online mode uses Supabase auth, Postgres and Storage through `src/cloud/api.ts`, and loads only when configured. It installs as a PWA, and Capacitor can wrap it for Android later.

```bash
npm install
npm run dev
npm test
```
