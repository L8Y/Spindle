import { useEffect, useState } from "react";
import { create } from "zustand";
import { useSpindle } from "../store";
import { useRoom } from "../room/roomStore";
import { PRESS_TABLE } from "../room/layout";
import { FINISHES, PRESETS, fmt } from "../room/presets";
import { VinylSvg } from "../components/VinylSvg";
import { readTags } from "../lib/id3";
import { putBlob, uid } from "../lib/db";
import type { CoverDesign } from "../lib/covers";
import {
  CoverDesigner,
  designFor,
  renderCover,
  useCoverPreview,
  usePicture,
  type CoverPick,
} from "./CoverDesigner";

type Step = "song" | "colour" | "press";

interface Draft {
  step: Step;
  file: File | null;
  artist: string;
  /** art that came with the song, or that you uploaded */
  cover: Blob | null;
  /** which sleeve: a suggestion, your own design, or the art above */
  coverPick: CoverPick;
  custom: CoverDesign | null;
  photo: Blob | null;
  designing: boolean;
  duration: number;
  set: (p: Partial<Omit<Draft, "set">>) => void;
}

/** kept outside the panel so stepping away from the bench doesn't lose your song */
const useDraft = create<Draft>()((set) => ({
  step: "song",
  file: null,
  artist: "",
  cover: null,
  coverPick: 0,
  custom: null,
  photo: null,
  designing: false,
  duration: 0,
  set: (p) => set(p),
}));

const AUDIO_ACCEPT = "audio/*,.mp3,.wav,.m4a,.aac,.ogg,.oga,.opus,.flac";

export function PressPanel() {
  const d = useDraft();
  const press = useRoom((s) => s.press);
  const setPress = useRoom((s) => s.setPress);
  const toast = useSpindle((s) => s.toast);
  const [over, setOver] = useState(false);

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

  async function takeAudio(f: File) {
    if (
      !f.type.startsWith("audio/") &&
      !/\.(mp3|wav|ogg|oga|m4a|aac|flac|opus)$/i.test(f.name)
    ) {
      toast(
        "That doesn’t look like a song file. Try mp3, wav, m4a, ogg or flac.",
      );
      return;
    }
    const tags = await readTags(f).catch(() => ({
      title: "",
      artist: "",
      cover: undefined,
    }));
    d.set({
      file: f,
      artist: tags.artist || "",
      cover: tags.cover ?? null,
      coverPick: tags.cover ? "art" : 0,
      duration: 0,
    });
    setPress({
      title:
        tags.title || f.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " "),
      phase: "idle",
    });
    const a = new Audio(URL.createObjectURL(f));
    a.addEventListener("loadedmetadata", () =>
      useDraft.getState().set({ duration: a.duration || 0 }),
    );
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
    const { file, cover, artist, duration, coverPick, custom } =
      useDraft.getState();
    if (!file) return;
    const p = useRoom.getState().press;
    const id = uid();
    const audioKey = `audio:${id}`;
    await putBlob(audioKey, file);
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
      audioKey,
      duration,
      dust: 0,
      pressedAt: Date.now(),
      plays: 0,
    });
    st.pickUp(id);
    useDraft.setState({
      step: "song",
      file: null,
      artist: "",
      cover: null,
      coverPick: 0,
      custom: null,
      photo: null,
      designing: false,
      duration: 0,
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
            {s === "song" ? "Song" : s === "colour" ? "Colour" : "Press"}
          </li>
        ))}
      </ol>

      {d.step === "song" && (
        <div className="stack">
          <label
            className={`drop ${over ? "over" : ""} ${d.file ? "has" : ""}`}
            onDragOver={(e) => {
              e.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setOver(false);
              const f = e.dataTransfer.files[0];
              if (f) void takeAudio(f);
            }}
          >
            <input
              type="file"
              accept={AUDIO_ACCEPT}
              data-testid="audio-input"
              onChange={(e) =>
                e.target.files?.[0] && void takeAudio(e.target.files[0])
              }
            />
            <span className="drop-icon" aria-hidden>
              ♪
            </span>
            <span className="drop-text">
              <strong>{d.file ? d.file.name : "Drop a song here"}</strong>
              <small>
                {d.file
                  ? `${fmt(d.duration)} · ready to press`
                  : "or tap to choose mp3, wav, m4a, ogg or flac"}
              </small>
            </span>
          </label>
          <label className="field">
            <span>Title</span>
            <input
              value={press.title}
              onChange={(e) => setPress({ title: e.target.value })}
              placeholder="Song title"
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
              disabled={!d.file}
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
