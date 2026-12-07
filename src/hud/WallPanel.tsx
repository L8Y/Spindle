import { recordLength, sidesSummary } from '../lib/sides'
import { STARTER_CREDIT, STARTER_LICENCE_URL } from "../audio/starter";
import { forgetRecord } from '../cloud/cloudStore'
import { useState } from "react";
import { useSpindle } from "../store";
import { useRoom } from "../room/roomStore";
import { bringToMe } from "../room/RecordWall";
import { DECK_SLOTS, DECK_X, DECK_Y } from "../room/layout";
import { useCover } from "../lib/useCover";
import { VinylSvg } from "../components/VinylSvg";
import { fmt } from "../room/presets";
import type { VinylRecord } from "../types";
import { bestDeck } from "./bestDeck";
import {
  CoverDesigner,
  designFor,
  renderCover,
  useCoverPreview,
  usePicture,
  type CoverPick,
} from "./CoverDesigner";
import type { CoverDesign } from "../lib/covers";
import { deleteBlob, putBlob, uid } from "../lib/db";

export function WallPanel() {
  const records = useSpindle((s) => s.records);
  const carried = useSpindle((s) => s.records.find((r) => r.id === s.carrying));
  const sorted = [...records].sort((a, b) => b.pressedAt - a.pressedAt);
  return (
    <>
      {carried ? (
        <div className="next-step">
          <p className="note">
            “{carried.title}” is in your hands. Carry it to a turntable to play
            it.
          </p>
          <button
            className="btn primary"
            onClick={() => useRoom.getState().go("deck", bestDeck())}
          >
            Take it to a turntable
          </button>
        </div>
      ) : (
        <p className="note">
          Tap a sleeve on the wall, or pick one here, and it comes to your
          hands.
        </p>
      )}
      {sorted.length === 0 ? (
        <div className="empty">
          The wall is bare.
          <button
            className="btn primary small"
            onClick={() => useRoom.getState().go("press")}
          >
            Press your first record
          </button>
        </div>
      ) : (
        <>
          <ul className="rows">
            {sorted.map((r) => (
              <WallRow key={r.id} rec={r} />
            ))}
          </ul>
          {sorted.some((r) => r.starter) && (
            <p className="fine credit" data-testid="starter-credit">
              Free starter records: “Cloud Dancer”, “Skye Cuillin”, “Hillbilly Swing”, “Club Seamus” and “Le Grand Chase” by {STARTER_CREDIT}.{" "}
              <a href={STARTER_LICENCE_URL} target="_blank" rel="noreferrer">
                Read the licence
              </a>
            </p>
          )}
        </>
      )}
    </>
  );
}

function WallRow({ rec }: { rec: VinylRecord }) {
  const cover = useCover(rec.coverKey);
  const carrying = useSpindle((s) => s.carrying);
  const turntables = useSpindle((s) => s.turntables);
  const [armed, setArmed] = useState(false);
  const [editing, setEditing] = useState(false);
  const onDeck = turntables.findIndex((t) => t.recordId === rec.id);
  const inHands = carrying === rec.id;
  const where = inHands
    ? "In your hands"
    : onDeck >= 0
      ? `On ${turntables[onDeck].name}`
      : "On the wall";
  return (
    <li className="row-wrap">
      <div className="row-item">
        <VinylSvg
          color={rec.color}
          accent={rec.accent}
          finish={rec.finish}
          labelUrl={cover}
          labelText={rec.title}
          size={44}
        />
        <span className="row-text">
          <b>{rec.title}</b>
          <small>
            {rec.cloud && !rec.cloud.mine ? `from ${rec.cloud.ownerName || "a friend"} · ` : ""}
            {rec.artist} · {rec.starter ? "CC BY 4.0" : sidesSummary(rec)} · {fmt(recordLength(rec))} · {where}
          </small>

        </span>
        <span className="row-act">
          {inHands ? (
            <button
              className="btn small ghost"
              onClick={() => useSpindle.getState().putBack()}
            >
              Put back
            </button>
          ) : onDeck >= 0 ? (
            <button
              className="btn small"
              onClick={() => {
                useSpindle.getState().takeFromPlatter(turntables[onDeck].id);
                useRoom
                  .getState()
                  .flyIn(rec.id, [DECK_X, DECK_Y + 0.1, DECK_SLOTS[onDeck]]);
              }}
            >
              Take it
            </button>
          ) : (
            <button
              className="btn small primary"
              onClick={() => bringToMe(rec)}
            >
              Bring to me
            </button>
          )}
          {/* a friend's record keeps the sleeve they gave it */}
          {!(rec.cloud && !rec.cloud.mine) && (
            <button
              className="btn small ghost"
              aria-expanded={editing}
              onClick={() => setEditing(!editing)}
            >
              Cover
            </button>
          )}
          <button
            className={`btn small icon ${armed ? "danger" : "ghost"}`}
            aria-label={
              armed
                ? `Sure? Tap again to delete ${rec.title}`
                : `Delete ${rec.title}`
            }
            title={armed ? "Tap again to delete" : "Delete"}
            onBlur={() => setArmed(false)}
            onClick={() => {
              if (!armed) return setArmed(true);
              void forgetRecord(rec);
              useSpindle.getState().deleteRecord(rec.id);
              useSpindle
                .getState()
                .toast(`“${rec.title}” is gone from your collection.`);
            }}
          >
            {armed ? "Sure?" : "✕"}
          </button>
        </span>
      </div>
      {editing && (
        <CoverEditor
          rec={rec}
          current={cover}
          onDone={() => setEditing(false)}
        />
      )}
    </li>
  );
}

/** a new sleeve for a record already on the wall */
function CoverEditor({
  rec,
  current,
  onDone,
}: {
  rec: VinylRecord;
  current?: string;
  onDone: () => void;
}) {
  const [pick, setPick] = useState<CoverPick>(rec.coverKey ? "art" : 0);
  const [custom, setCustom] = useState<CoverDesign | null>(null);
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [title, setTitle] = useState(rec.title);
  const [artist, setArtist] = useState(rec.artist);
  const [busy, setBusy] = useState(false);
  const pic = usePicture(photo);
  const design = designFor(
    pick,
    custom,
    title || "Untitled",
    artist,
    rec.color,
    rec.accent,
  );
  const drawn = useCoverPreview(pick === "art" ? undefined : design, pic);
  const shown = pick === "art" ? current : drawn;

  async function save() {
    setBusy(true);
    try {
      const blob = await renderCover(design, pic);
      const key = `cover:${rec.id}:${uid()}`;
      await putBlob(key, blob);
      const old = rec.coverKey;
      useSpindle.getState().updateRecord(rec.id, { coverKey: key });
      if (old) void deleteBlob(old);
      useSpindle.getState().toast(`“${rec.title}” has a new cover.`);
      onDone();
    } catch {
      useSpindle
        .getState()
        .toast("That cover couldn’t be saved. Try another one.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="cover-edit stack">
      <div className="preview">
        <div
          className="cover-thumb"
          style={shown ? { backgroundImage: `url(${shown})` } : undefined}
        >
          {!shown && "No art"}
        </div>
        <p className="note">
          {pick === "art"
            ? "This is the cover now. Tap a suggestion or make your own."
            : "This is how the new cover looks."}
        </p>
      </div>
      <CoverDesigner
        title={title}
        artist={artist}
        color={rec.color}
        accent={rec.accent}
        pick={pick}
        custom={custom}
        photo={photo}
        onPick={(p, c) => {
          setPick(p);
          if (c !== undefined) setCustom(c);
        }}
        onPhoto={setPhoto}
        onTitle={setTitle}
        onArtist={setArtist}
      />
      <div className="actions">
        <button className="btn ghost small" onClick={onDone}>
          Cancel
        </button>
        <button
          className="btn primary small"
          disabled={pick === "art" || busy}
          onClick={() => void save()}
        >
          {busy ? "Saving…" : "Use this cover"}
        </button>
      </div>
    </div>
  );
}
