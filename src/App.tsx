import { useEffect } from "react";
import { useSpindle } from "./store";
import { deck, onAudioNotice } from "./audio/engine";
import { useMediaSession } from "./audio/mediaSession";
import { DEMO_SONGS, demoLength, makeDemoCover, makeDemoTrack } from "./audio/demo";
import { isStarterKey, pressStarters, starterSongUrl } from "./audio/starter";
import { allTracks } from "./lib/sides";
import { blobUrl, deleteBlob, putBlob, uid } from "./lib/db";
import { Room } from "./room/Room";
import { RoomGuard } from "./components/NeedsWebGL";
import { Hud } from "./hud/Hud";
import type { SideId, Track, VinylRecord } from "./types";
import { initCloud } from "./cloud/cloudStore";
import { isLibraryKey } from "./library/libraryStore";

function useDustAndDecks() {
  useEffect(() => {
    const s = useSpindle.getState();
    onAudioNotice((text) => useSpindle.getState().toast(text));
    // time away gathers dust on records left out
    const hours = (Date.now() - s.lastSeen) / 3.6e6;
    if (hours > 0.25)
      s.records.forEach((r) => s.addDust(r.id, Math.min(0.5, hours * 0.025)));
    s.markSeen();

    // first visit: press a demo record so there is something to play
    if (!s.seeded && s.records.length === 0) {
      void (async () => {
        try {
          const id = uid();
          const [audio, cover] = await Promise.all([
            makeDemoTrack(0),
            makeDemoCover(),
          ]);
          await putBlob(`audio:${id}`, audio);
          await putBlob(`cover:${id}`, cover);
          // the other two songs are made the first time the needle needs them
          const st = useSpindle.getState();
          if (st.seeded || st.records.some((r) => !r.starter)) return;
          st.addRecord({
            id,
            title: "First Light",
            artist: "The Spindle House Band",
            color: "#f59e0b",
            accent: "#7c2d12",
            finish: "marble",
            coverKey: `cover:${id}`,
            sides: demoSides(id),
            dust: 0.45,
            pressedAt: Date.now(),
            plays: 0,
            demo: true,
          });
          st.markSeeded();
        } catch (err) {
          console.error("Spindle could not press the demo record", err);
        }
      })();
    }

    // the free starter records go on the wall once, after the house band's; a guest has music to play straight away
    if (!s.startersSeeded) {
      s.markStartersSeeded();
      void pressStarters()
        .then((recs) => useSpindle.getState().addRecordsAfter(recs))
        .catch((err) => console.error("Spindle could not put the starter records up", err));
    }

    // a demo pressing from before records had two sides gets its Side B
    for (const r of useSpindle.getState().records)
      if (isDemo(r) && r.sides.B.length === 0)
        useSpindle.getState().updateRecord(r.id, {
          sides: { A: [...r.sides.A, ...demoSides(r.id).A.slice(r.sides.A.length)], B: demoSides(r.id).B },
        });

    let nextGust = Date.now() + 25000 + Math.random() * 30000;
    const timer = setInterval(() => {
      const st = useSpindle.getState();
      for (const t of st.turntables) {
        const e = deck(t.id);
        const rec = st.records.find((r) => r.id === t.recordId);
        e.onFinished = (rid) => {
          const r = useSpindle.getState().records.find((x) => x.id === rid);
          if (r)
            useSpindle.getState().updateRecord(rid, { plays: r.plays + 1 });
        };
        if (!rec) continue;
        e.dust = rec.dust;
        let add = 0;
        if (t.lidOpen) add += 0.0009;
        if (e.playing) add += 0.0005;
        if (add) st.addDust(rec.id, add);
      }
      // every so often, a little dust drifts in
      if (Date.now() > nextGust) {
        nextGust = Date.now() + 35000 + Math.random() * 50000;
        const exposed = st.turntables.filter((t) => t.lidOpen && t.recordId);
        if (st.carrying)
          exposed.push({
            id: "hands",
            name: "",
            body: "walnut",
            lidOpen: true,
            recordId: st.carrying,
          });
        const pool =
          exposed.length && Math.random() < 0.7
            ? exposed.map((t) => t.recordId!)
            : st.records.map((r) => r.id);
        const pick = pool[Math.floor(Math.random() * pool.length)];
        const rec = st.records.find((r) => r.id === pick);
        if (rec && rec.dust < 0.95) {
          st.addDust(rec.id, 0.06 + Math.random() * 0.14);
          st.toast(`A little dust settled on “${rec.title}”.`);
        }
      }
      st.markSeen();
    }, 1000);
    return () => clearInterval(timer);
  }, []);
}

const isDemo = (r: VinylRecord) => !!r.demo || r.artist === "The Spindle House Band";

/** the house band's record: two songs on Side A, one on Side B */
function demoSides(id: string): Record<SideId, Track[]> {
  const t = (i: number, key: string): Track => ({ id: `d${i}`, title: DEMO_SONGS[i].title, audioKey: key, duration: demoLength(i) });
  return { A: [t(0, `audio:${id}`), t(1, `audio:${id}:a2`)], B: [t(2, `audio:${id}:b1`)] };
}

/** a song's sound, made again for the demo pressing if this browser lost it */
async function soundFor(rec: VinylRecord, tr: Track): Promise<string | undefined> {
  if (isStarterKey(tr.audioKey)) return starterSongUrl(tr.audioKey);
  const u = await blobUrl(tr.audioKey);
  if (u) return u;
  if (!isDemo(rec)) return undefined;
  const i = Math.max(0, DEMO_SONGS.findIndex((s) => s.title === tr.title));
  await putBlob(tr.audioKey, await makeDemoTrack(i));
  return blobUrl(tr.audioKey);
}

/** every turntable keeps its record's sound loaded, so music plays on while you walk around */
function useDeckLoaders() {
  const turntables = useSpindle((s) => s.turntables);
  const records = useSpindle((s) => s.records);
  useEffect(() => {
    for (const t of turntables) {
      const eng = deck(t.id);
      const rec = records.find((r) => r.id === t.recordId);
      if (!rec) {
        if (eng.recordId) eng.load(null);
        continue;
      }
      const side = t.side ?? "A";
      const key = `${rec.id}:${side}`;
      if (eng.loadedKey === key) continue;
      eng.loadedKey = key;
      eng.recordId = rec.id;
      const tracks = rec.sides[side];
      void Promise.all(tracks.map((tr) => soundFor(rec, tr))).then((urls) => {
        const now = useSpindle.getState().turntables.find((x) => x.id === t.id);
        if (now?.recordId !== rec.id || (now.side ?? "A") !== side) return;
        eng.load(
          rec.id,
          key,
          tracks.map((tr, i) => ({ title: tr.title, duration: tr.duration, url: urls[i] })),
        );
        const missing = tracks.filter((_, i) => !urls[i]);
        if (missing.length)
          useSpindle
            .getState()
            .toast(
              missing.length === tracks.length
                ? `The sound for Side ${side} of “${rec.title}” isn’t saved in this browser any more. Press the songs again to hear them.`
                : `“${missing[0].title}” isn’t saved in this browser any more, so the needle will ride over it quietly.`,
            );
      });
    }
  }, [turntables, records]);
}

/** sound and art go with the record when it's deleted */
function useBlobCleanup() {
  useEffect(
    () =>
      useSpindle.subscribe((s, prev) => {
        if (s.records.length >= prev.records.length) return;
        const left = new Set(s.records.map((r) => r.id));
        for (const r of prev.records)
          if (!left.has(r.id)) {
            // songs from "Your music" stay: they can go back on the wall later
            for (const tr of allTracks(r)) if (!isLibraryKey(tr.audioKey)) void deleteBlob(tr.audioKey);
            if (r.coverKey && !isLibraryKey(r.coverKey)) void deleteBlob(r.coverKey);
          }
      }),
    [],
  );
}

/** online mode, when this site has it; a local stand-in for trying it (?cloud-demo while developing, or a VITE_DEMO=1 build) */
function useCloudStart() {
  useEffect(() => {
    if (import.meta.env.VITE_DEMO === "1" || (import.meta.env.DEV && new URLSearchParams(window.location.search).has("cloud-demo"))) {
      void import("./cloud/demoWorld").then((m) => initCloud(m.demoApi()));
    } else void initCloud();
  }, []);
}

export default function App() {
  useCloudStart();
  useDustAndDecks();
  useDeckLoaders();
  useBlobCleanup();
  useMediaSession();
  return (
    <div className="app">
      <RoomGuard>
        <Room />
        <Hud />
      </RoomGuard>
    </div>
  );
}
