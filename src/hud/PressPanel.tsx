import { useEffect, useMemo, useState } from "react";
import { create } from "zustand";
import { useSpindle } from "../store";
import { useRoom } from "../room/roomStore";
import { PRESS_TABLE } from "../room/layout";
import { FINISHES, PRESETS, fmt } from "../room/presets";
import { VinylSvg } from "../components/VinylSvg";
import { readTags } from "../lib/id3";
import { putBlob, uid } from "../lib/db";
import type { CoverDesign } from "../lib/covers";
import type { SideId, Track } from "../types";
import { SIDES, SLOTS, SLOTS_PER_SIDE, otherSide, sideLength, slotLine } from "../lib/sides";
import {
  CoverDesigner,
  designFor,
  renderCover,
  useCoverPreview,
  usePicture,
  type CoverPick,
} from "./CoverDesigner";

type Step = "song" | "colour" | "press";

/** a song waiting to be cut into one side */
interface DraftSong {
  id: string;
  file: File;
  title: string;
  duration: number;
}

const noSongs = (): Record<SideId, DraftSong[]> => ({ A: [], B: [] });

interface Draft {
  step: Step;
  sides: Record<SideId, DraftSong[]>;
  artist: string;
  /** art that came with the song, or that you uploaded */
  cover: Blob | null;
  /** which sleeve: a suggestion, your own design, or the art above */
  coverPick: CoverPick;
  custom: CoverDesign | null;
  photo: Blob | null;
  designing: boolean;
  set: (p: Partial<Omit<Draft, "set">>) => void;
}

/** kept outside the panel so stepping away from the bench doesn't lose your song */
const useDraft = create<Draft>()((set) => ({
  step: "song",
  sides: noSongs(),
  artist: "",
  cover: null,
  coverPick: 0,
  custom: null,
  photo: null,
  designing: false,
  set: (p) => set(p),
}));

/** the songs waiting on the bench, as tracks, so the 3D press can cut their bands */
export function useDraftTracks(): Record<SideId, Track[]> {
  const sides = useDraft((s) => s.sides);
  return useMemo(() => {
    const as = (l: DraftSong[]) =>
      l.map((x) => ({ id: x.id, title: x.title, audioKey: "", duration: x.duration }));
    return { A: as(sides.A), B: as(sides.B) };
  }, [sides]);
}

/** put song files on the pressing table, filling Side A then Side B; used by the bench and by "Your music" */
export async function addSongsToPress(files: File[], side: SideId = "A") {
  const toast = useSpindle.getState().toast;
  const setPress = useRoom.getState().setPress;
  const ok = files.filter(
    (f) =>
      f.type.startsWith("audio/") ||
      /\.(mp3|wav|ogg|oga|m4a|aac|flac|opus)$/i.test(f.name),
  );
  if (ok.length < files.length)
    toast(
      "Some of those don’t look like song files. Try mp3, wav, m4a, ogg or flac.",
    );
  let spilled = 0;
  let dropped = 0;
  for (const f of ok) {
    // a side holds SLOTS_PER_SIDE songs; once it's full the rest go to the flip side
    const now = useDraft.getState().sides;
    let to: SideId = side;
    if (now[to].length >= SLOTS_PER_SIDE) {
      to = otherSide(side);
      if (now[to].length >= SLOTS_PER_SIDE) {
        dropped++;
        continue;
      }
      spilled++;
    }
    const tags = await readTags(f).catch(() => ({
      title: "",
      artist: "",
      cover: undefined,
    }));
    const song: DraftSong = {
      id: uid(),
      file: f,
      title:
        tags.title ||
        f.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim(),
      duration: 0,
    };
    const cur = useDraft.getState();
    const first = cur.sides.A.length + cur.sides.B.length === 0;
    cur.set({
      sides: { ...cur.sides, [to]: [...cur.sides[to], song] },
      // the first song names the record and lends it its art, until you change them
      ...(first
        ? {
            artist: cur.artist || tags.artist || "",
            ...(tags.cover && !cur.cover
              ? { cover: tags.cover, coverPick: "art" as const }
              : {}),
          }
        : {}),
    });
    if (first && !useRoom.getState().press.title)
      setPress({ title: song.title });
    const a = new Audio(URL.createObjectURL(f));
    a.addEventListener("loadedmetadata", () => {
      const st = useDraft.getState();
      const upd = (list: DraftSong[]) =>
        list.map((x) =>
          x.id === song.id ? { ...x, duration: a.duration || 0 } : x,
        );
      st.set({ sides: { A: upd(st.sides.A), B: upd(st.sides.B) } });
      URL.revokeObjectURL(a.src);
    });
  }
  if (dropped)
    toast(
      `Your record is full: ${SLOTS} songs, ${SLOTS_PER_SIDE} a side. ${dropped === 1 ? "One song was" : `${dropped} songs were`} left off.`,
    );
  else if (spilled)
    toast(
      `Side ${side} is full, so ${spilled === 1 ? "the last song went" : `${spilled} songs went`} on Side ${otherSide(side)}.`,
    );
  setPress({ phase: "idle" });
}


const AUDIO_ACCEPT = "audio/*,.mp3,.wav,.m4a,.aac,.ogg,.oga,.opus,.flac";

export function PressPanel() {
  const d = useDraft();
  const press = useRoom((s) => s.press);
  const setPress = useRoom((s) => s.setPress);
  const [over, setOver] = useState<SideId | null>(null);

  // the sleeve: art that came with the song, or a drawn cover (suggested until you pick another)
  const useArt = d.coverPick === "art" && !!d.cover;
  const pic = usePicture(d.photo);
  const design = designFor(
    d.coverPick,
    d.custom,
    press.title || "Untitled",
    d.artist,
    press.color,
    press.accent,
  );
  const drawn = useCoverPreview(useArt ? undefined : design, pic);
  const [artUrl, setArtUrl] = useState<string>();
  useEffect(() => {
    if (!d.cover) return setArtUrl(undefined);
    const u = URL.createObjectURL(d.cover);
    setArtUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [d.cover]);
  const coverUrl = useArt ? artUrl : drawn;
  // shared with the 3D press
  useEffect(() => setPress({ coverUrl }), [coverUrl, setPress]);

  const songCount = d.sides.A.length + d.sides.B.length;

  const takeAudio = addSongsToPress;

  function editSong(side: SideId, id: string, fn: (list: DraftSong[], i: number) => Partial<Record<SideId, DraftSong[]>> | void) {
    const st = useDraft.getState();
    const list = [...st.sides[side]];
    const i = list.findIndex((x) => x.id === id);
    if (i < 0) return;
    const out = fn(list, i);
    st.set({ sides: { ...st.sides, [side]: list, ...(out || {}) } });
  }

  function goto(step: Step) {
    d.set({ step });
    if (
      step !== "song" &&
      (press.phase === "idle" || press.phase === "pressed")
    )
      setPress({ phase: "loaded" });
    if (step === "song") setPress({ phase: "idle" });
  }

  function stamp() {
    setPress({ phase: "heating" });
    // not tied to the panel: stepping away mid-press doesn't stall the machine
    const at = (ms: number, phase: "pressing" | "cooling" | "pressed") =>
      window.setTimeout(() => useRoom.getState().setPress({ phase }), ms);
    at(1000, "pressing");
    at(2400, "cooling");
    at(3400, "pressed");
  }

  async function takeIt() {
    const { sides: draftSides, cover, artist, coverPick, custom } =
      useDraft.getState();
    if (!draftSides.A.length && !draftSides.B.length) return;
    const p = useRoom.getState().press;
    const id = uid();
    // cut each song into its side, outside edge first
    const sides: Record<SideId, Track[]> = { A: [], B: [] };
    for (const side of SIDES) {
      let n = 0;
      for (const song of draftSides[side]) {
        n++;
        const audioKey = `audio:${id}:${side.toLowerCase()}${n}`;
        await putBlob(audioKey, song.file);
        sides[side].push({
          id: `${side.toLowerCase()}${n}`,
          title: song.title.trim() || `Track ${n}`,
          audioKey,
          duration: song.duration,
        });
      }
    }
    // a record always plays from Side A first
    if (!sides.A.length) {
      sides.A = sides.B;
      sides.B = [];
    }
    const title = p.title.trim() || "Untitled pressing";
    // every record gets a sleeve: the song's own art, or the drawn cover you picked
    let sleeve: Blob | null = coverPick === "art" ? cover : null;
    if (!sleeve) {
      const photo = useDraft.getState().photo;
      const bmp = photo
        ? await createImageBitmap(photo).catch(() => undefined)
        : undefined;
      sleeve = await renderCover(
        designFor(
          coverPick,
          custom,
          title,
          artist.trim() || "Unknown artist",
          p.color,
          p.accent,
        ),
        bmp,
      ).catch(() => null);
    }
    let coverKey: string | undefined;
    if (sleeve) {
      coverKey = `cover:${id}`;
      await putBlob(coverKey, sleeve);
    }
    const st = useSpindle.getState();
    st.addRecord({
      id,
      title,
      artist: artist.trim() || "Unknown artist",
      color: p.color,
      accent: p.accent,
      finish: p.finish,
      coverKey,
      sides,
      dust: 0,
      pressedAt: Date.now(),
      plays: 0,
    });
    st.pickUp(id);
    useDraft.setState({
      step: "song",
      sides: noSongs(),
      artist: "",
      cover: null,
      coverPick: 0,
      custom: null,
      photo: null,
      designing: false,
    });
    const room = useRoom.getState();
    room.setPress({ phase: "idle", title: "" });
    room.flyIn(id, [PRESS_TABLE.x, PRESS_TABLE.h + 0.15, PRESS_TABLE.z]);
    room.leave();
    st.toast(
      `“${title}” is in your hands. Take it to a turntable, or put it on the wall.`,
    );
  }

  const busy =
    press.phase === "heating" ||
    press.phase === "pressing" ||
    press.phase === "cooling";

  return (
    <>
      <ol className="stepper" aria-label="Steps">
        {(["song", "colour", "press"] as Step[]).map((s, i) => (
          <li key={s} className={d.step === s ? "on" : ""}>
            <span>{i + 1}</span>
            {s === "song" ? "Songs" : s === "colour" ? "Colour" : "Press"}
          </li>
        ))}
      </ol>

      {d.step === "song" && (
        <div className="stack">
          <SlotMeter sides={d.sides} />
          {SIDES.map((side) => {
            const list = d.sides[side];
            return (
              <section
                key={side}
                className={`side-card ${over === side ? "over" : ""}`}
                aria-label={`Side ${side}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setOver(side);
                }}
                onDragLeave={() => setOver(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  setOver(null);
                  void takeAudio([...e.dataTransfer.files], side);
                }}
              >
                <header>
                  <span className="side-badge">{side}</span>
                  <b>Side {side}</b>
                  <small data-testid={`slots-${side}`}>
                    {slotLine(list.length)}
                    {list.length ? ` · ${fmt(sideLength(list))}` : ""}
                  </small>
                </header>
                {(
                  <ol className="track-list">
                    {list.map((song, i) => (
                      <li key={song.id}>
                        <span className="track-no">
                          {side}
                          {i + 1}
                        </span>
                        <input
                          aria-label={`Side ${side} song ${i + 1} title`}
                          value={song.title}
                          onChange={(e) =>
                            editSong(side, song.id, (l, j) => {
                              l[j] = { ...l[j], title: e.target.value };
                            })
                          }
                        />
                        <span className="track-time">
                          {song.duration ? fmt(song.duration) : "…"}
                        </span>
                        <span className="track-acts">
                          <button
                            className="icon"
                            aria-label="Move up"
                            title="Move up"
                            disabled={i === 0}
                            onClick={() =>
                              editSong(side, song.id, (l, j) => {
                                [l[j - 1], l[j]] = [l[j], l[j - 1]];
                              })
                            }
                          >
                            ↑
                          </button>
                          <button
                            className="icon"
                            aria-label={`Move to Side ${otherSide(side)}`}
                            title={
                              d.sides[otherSide(side)].length >= SLOTS_PER_SIDE
                                ? `Side ${otherSide(side)} is full`
                                : `Move to Side ${otherSide(side)}`
                            }
                            disabled={d.sides[otherSide(side)].length >= SLOTS_PER_SIDE}
                            onClick={() =>
                              editSong(side, song.id, (l, j) => {
                                const [x] = l.splice(j, 1);
                                const o = otherSide(side);
                                return {
                                  [o]: [...useDraft.getState().sides[o], x],
                                };
                              })
                            }
                          >
                            {otherSide(side)}
                          </button>
                          <button
                            className="icon"
                            aria-label="Remove"
                            title="Remove"
                            onClick={() =>
                              editSong(side, song.id, (l, j) => {
                                l.splice(j, 1);
                              })
                            }
                          >
                            ×
                          </button>
                        </span>
                      </li>
                    ))}
                    {Array.from(
                      { length: Math.max(0, SLOTS_PER_SIDE - list.length) },
                      (_, k) => (
                        <li key={`empty-${k}`} className="empty-slot">
                          <span className="track-no">
                            {side}
                            {list.length + k + 1}
                          </span>
                          <span>
                            {k === 0 && !list.length && side === "B"
                              ? "Empty slot · the flip side is optional"
                              : "Empty slot"}
                          </span>
                        </li>
                      ),
                    )}
                  </ol>
                )}
                {list.length < SLOTS_PER_SIDE && (
                <label className="btn ghost small add-songs">
                  <input
                    type="file"
                    multiple
                    accept={AUDIO_ACCEPT}
                    data-testid={side === "A" ? "audio-input" : "audio-input-b"}
                    onChange={(e) => {
                      const fs = [...(e.target.files ?? [])];
                      e.target.value = "";
                      if (fs.length) void takeAudio(fs, side);
                    }}
                  />
                  {list.length ? `Add more to Side ${side}` : `Add songs to Side ${side}`}
                </label>
                )}
              </section>
            );
          })}
          {sideLength(d.sides.A) > 26 * 60 || sideLength(d.sides.B) > 26 * 60 ? (
            <p className="note">
              A side over 26 minutes is longer than a real record holds. It
              will still play.
            </p>
          ) : null}
          <label className="field">
            <span>Record title</span>
            <input
              value={press.title}
              onChange={(e) => setPress({ title: e.target.value })}
              placeholder="Record title"
            />
          </label>
          <label className="field">
            <span>Artist</span>
            <input
              value={d.artist}
              onChange={(e) => d.set({ artist: e.target.value })}
              placeholder="Artist"
            />
          </label>
          <div className="cover-row">
            <div
              className="cover-thumb"
              style={
                coverUrl ? { backgroundImage: `url(${coverUrl})` } : undefined
              }
            >
              {!coverUrl && "No art"}
            </div>
            <div className="cover-acts">
              <small>
                {useArt
                  ? "Art from your song"
                  : d.coverPick === "custom"
                    ? "Your own design"
                    : "Suggested cover"}
              </small>
              <button
                className="btn small"
                aria-expanded={d.designing}
                onClick={() => d.set({ designing: !d.designing })}
              >
                {d.designing
                  ? "Done with the cover"
                  : "Choose or design a cover"}
              </button>
              <label className="btn ghost small">
                <input
                  type="file"
                  accept="image/*"
                  data-testid="cover-input"
                  onChange={(e) =>
                    e.target.files?.[0] &&
                    d.set({ cover: e.target.files[0], coverPick: "art" })
                  }
                />
                {d.cover ? "Upload other art" : "Upload your own art"}
              </label>
              {d.cover && !useArt && (
                <button
                  className="btn ghost small"
                  onClick={() => d.set({ coverPick: "art" })}
                >
                  Use the song’s own art
                </button>
              )}
            </div>
          </div>
          {d.designing && (
            <CoverDesigner
              title={press.title || "Untitled"}
              artist={d.artist}
              color={press.color}
              accent={press.accent}
              pick={d.coverPick}
              custom={d.custom}
              photo={d.photo}
              onPick={(coverPick, custom) =>
                d.set(
                  custom === undefined ? { coverPick } : { coverPick, custom },
                )
              }
              onPhoto={(photo) => d.set({ photo })}
            />
          )}
          <div className="actions">
            <button
              className="btn primary"
              disabled={!songCount}
              onClick={() => goto("colour")}
            >
              Choose the colour
            </button>
          </div>
        </div>
      )}

      {d.step === "colour" && (
        <div className="stack">
          <p className="note">
            The puck on the press takes this colour as you choose.
          </p>
          <div className="swatches">
            {PRESETS.map((p) => (
              <button
                key={p.name}
                className={`swatch ${press.color === p.color && press.finish === p.finish ? "on" : ""}`}
                onClick={() =>
                  setPress({
                    color: p.color,
                    accent: p.accent,
                    finish: p.finish,
                  })
                }
              >
                <VinylSvg
                  color={p.color}
                  accent={p.accent}
                  finish={p.finish}
                  size={44}
                />
                <span>{p.name}</span>
              </button>
            ))}
          </div>
          <div className="pickers">
            <label>
              <input
                type="color"
                value={press.color}
                onChange={(e) => setPress({ color: e.target.value })}
              />
              Base
            </label>
            <label>
              <input
                type="color"
                value={press.accent}
                onChange={(e) => setPress({ accent: e.target.value })}
              />
              Swirl and label
            </label>
          </div>
          <div className="seg wide" role="group" aria-label="Finish">
            {FINISHES.map((f) => (
              <button
                key={f}
                className={press.finish === f ? "on" : ""}
                onClick={() => setPress({ finish: f })}
              >
                {f}
              </button>
            ))}
          </div>
          <div className="actions">
            <button className="btn ghost" onClick={() => goto("song")}>
              Back
            </button>
            <button className="btn primary" onClick={() => goto("press")}>
              To the press
            </button>
          </div>
        </div>
      )}

      {d.step === "press" && (
        <div className="stack">
          <SlotMeter sides={d.sides} compact />
          <div className="press-status">
            <VinylSvg
              color={press.color}
              accent={press.accent}
              finish={press.finish}
              labelUrl={press.coverUrl}
              labelText={press.title}
              size={72}
              spinning={busy}
            />
            <div>
              <h4>{PHASE[press.phase].title}</h4>
              <p className="note">{PHASE[press.phase].body}</p>
            </div>
          </div>
          <div className="actions">
            {(press.phase === "loaded" || press.phase === "idle") && (
              <>
                <button className="btn ghost" onClick={() => goto("colour")}>
                  Colour
                </button>
                <button className="btn primary big" onClick={stamp}>
                  Stamp it
                </button>
              </>
            )}
            {busy && (
              <button className="btn primary big" disabled>
                Pressing…
              </button>
            )}
            {press.phase === "pressed" && (
              <button className="btn primary big" onClick={() => void takeIt()}>
                Take it off the press
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );
}

/** the record's slots at a glance: one dot per song it can hold */
function SlotMeter({
  sides,
  compact,
}: {
  sides: Record<SideId, { id: string }[]>;
  compact?: boolean;
}) {
  const filled = sides.A.length + sides.B.length;
  const left = SLOTS - filled;
  return (
    <div className={`slot-meter ${compact ? "compact" : ""}`} data-testid="slot-meter">
      <div className="slot-dots" aria-hidden>
        {SIDES.map((side) => (
          <span key={side} className="slot-side">
            <b>{side}</b>
            {Array.from({ length: SLOTS_PER_SIDE }, (_, i) => (
              <i key={i} className={i < sides[side].length ? "on" : ""} />
            ))}
          </span>
        ))}
      </div>
      <p className="note">
        {!filled
          ? `A record holds ${SLOTS} songs, ${SLOTS_PER_SIDE} on each side. Start with Side A.`
          : left
            ? `${filled} of ${SLOTS} slots filled. ${left} still free${compact ? ": it presses fine as it is, or go back to fill them." : ", so you can add more before you press."}`
            : `All ${SLOTS} slots are filled. A full record.`}
      </p>
    </div>
  );
}

const PHASE: Record<string, { title: string; body: string }> = {
  idle: {
    title: "Ready to press",
    body: "Your colour puck sits on the bottom die with the label.",
  },
  loaded: {
    title: "Ready to press",
    body: "Your colour puck sits on the bottom die with the label. Stamp it to press the grooves.",
  },
  heating: {
    title: "Heating the puck",
    body: "Steam softens the vinyl so it flows into every groove.",
  },
  pressing: {
    title: "Pressing",
    body: "The ram comes down and squeezes the puck flat between the stampers.",
  },
  cooling: {
    title: "Cooling",
    body: "Cold water sets the grooves and the edge is trimmed.",
  },
  pressed: {
    title: "Fresh off the press",
    body: "Still warm. Take it, and it goes into your hands in its sleeve.",
  },
};
