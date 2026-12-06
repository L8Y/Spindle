import { useEffect } from "react";
import { useSpindle } from "./store";
import { deck, onAudioNotice } from "./audio/engine";
import { useMediaSession } from "./audio/mediaSession";
import { makeDemoCover, makeDemoTrack } from "./audio/demo";
import { blobUrl, deleteBlob, putBlob, uid } from "./lib/db";
import { Room } from "./room/Room";
import { RoomGuard } from "./components/NeedsWebGL";
import { Hud } from "./hud/Hud";
import type { VinylRecord } from "./types";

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
            makeDemoTrack(),
            makeDemoCover(),
          ]);
          await putBlob(`audio:${id}`, audio);
          await putBlob(`cover:${id}`, cover);
          const st = useSpindle.getState();
          if (st.seeded || st.records.length) return;
          st.addRecord({
            id,
            title: "First Light",
            artist: "The Spindle House Band",
            color: "#f59e0b",
            accent: "#7c2d12",
            finish: "marble",
            audioKey: `audio:${id}`,
            coverKey: `cover:${id}`,
            duration: 16 * 4 * (60 / 84),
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

/** the record's sound, made again for the demo pressing if this browser lost it */
async function soundFor(rec: VinylRecord): Promise<string | undefined> {
  const u = await blobUrl(rec.audioKey);
  if (u) return u;
  const isDemo = rec.demo || rec.artist === "The Spindle House Band";
  if (!isDemo) return undefined;
  await putBlob(rec.audioKey, await makeDemoTrack());
  return blobUrl(rec.audioKey);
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
      if (eng.recordId === rec.id) continue;
      eng.recordId = rec.id;
      void soundFor(rec).then((u) => {
        if (
          useSpindle.getState().turntables.find((x) => x.id === t.id)
            ?.recordId !== rec.id
        )
          return;
        eng.load(rec.id, u);
        if (!u)
          useSpindle
            .getState()
            .toast(
              `The sound for “${rec.title}” isn’t saved in this browser any more. Press the song again to hear it.`,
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
            void deleteBlob(r.audioKey);
            if (r.coverKey) void deleteBlob(r.coverKey);
          }
      }),
    [],
  );
}

export default function App() {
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
