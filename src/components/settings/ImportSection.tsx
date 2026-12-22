"use client";

import { useRef, useState } from "react";
import { unzipSync, strFromU8 } from "fflate";
import { api } from "@/lib/client";
import { parseIcs, parseVcfBirthdays, type ParsedCalendar } from "@/lib/ics";
import { useApp } from "../AppContext";
import { useCalendars } from "../calendar/useCalendar";
import { Select } from "../Select";
import { Icon } from "../Icons";

/** Files from a dropped item; a dropped folder (Safari unzips Google's export) is read recursively. */
async function filesFrom(entry: FileSystemEntry | null): Promise<File[]> {
  if (!entry) return [];
  if (entry.isFile) return [await new Promise<File>((res, rej) => (entry as FileSystemFileEntry).file(res, rej))];
  const reader = (entry as FileSystemDirectoryEntry).createReader();
  const all: FileSystemEntry[] = [];
  for (;;) {
    const batch = await new Promise<FileSystemEntry[]>((res, rej) => reader.readEntries(res, rej));
    if (!batch.length) break;
    all.push(...batch);
  }
  const nested = await Promise.all(all.map(filesFrom));
  return nested.flat().filter((f) => /\.(ics|ical|ifb|vcf|zip)$/i.test(f.name));
}

type Pending = ParsedCalendar & { file: string; target: string };

const SKIP = "skip";
const NEW = "new";

/**
 * One-time import from Google: accepts the Google Calendar export (.zip or
 * .ics files) and a contacts export (.vcf) for birthdays.
 */
export function ImportSection() {
  const { profile } = useApp();
  const { calendars, reload } = useCalendars(profile);
  const [pending, setPending] = useState<Pending[]>([]);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const writable = calendars.filter((c) => !c.readOnly);

  async function onFiles(list: FileList | null) {
    const files = Array.from(list ?? []);
    // Allow choosing the same file again later.
    if (inputRef.current) inputRef.current.value = "";
    if (!files.length) return;
    try {
      await readFiles(files);
    } catch (e) {
      setStatus(`Couldn't read that file: ${(e as Error).message}`);
    }
  }

  async function readFiles(files: File[]) {
    setStatus(`Reading ${files.map((f) => f.name).join(", ")}…`);
    const out: Pending[] = [];
    for (const file of files) {
      const entries: Array<[string, string]> = [];
      const bytes = new Uint8Array(await file.arrayBuffer());
      // Zip files start with "PK"; don't rely on the name (iOS sometimes renames uploads).
      if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
        const zip = unzipSync(bytes);
        for (const [name, data] of Object.entries(zip)) {
          if (/\.(ics|ical|ifb|vcf)$/i.test(name) && !name.startsWith("__MACOSX/")) entries.push([name.split("/").pop()!, strFromU8(data)]);
        }
        if (!entries.length) {
          setStatus(`${file.name} has no .ics files inside.`);
          continue;
        }
      } else entries.push([file.name, strFromU8(bytes)]);
      for (const [name, text] of entries) {
        try {
          const isVcf = /\.vcf$/i.test(name) || /^BEGIN:VCARD/im.test(text.slice(0, 200));
          const parsed = isVcf ? parseVcfBirthdays(text) : parseIcs(text, name.replace(/\.(ics|ical|ifb)$/i, ""));
          if (!parsed.events.length) continue;
          // Google's own holiday calendars are covered by the built-in BC holidays.
          const isHolidays = /holiday/i.test(parsed.name);
          out.push({ ...parsed, file: name, target: isHolidays ? SKIP : NEW });
        } catch {
          setStatus(`Couldn't read ${name}`);
        }
      }
    }
    setPending(out);
    if (out.length) setStatus("");
    else setStatus((s) => (s.startsWith("Reading") ? "No events found in those files." : s));
  }

  async function runImport() {
    setBusy(true);
    let total = 0;
    try {
      for (const cal of pending) {
        if (cal.target === SKIP) continue;
        let calendarId = cal.target;
        if (calendarId === NEW) {
          const created = await api<{ id: string }>("/api/calendars", { body: { name: cal.name, color: cal.name === "Birthdays" ? "#ff5fa2" : "#5b8cff" } });
          calendarId = created.id;
        }
        // Series first, then edited occurrences (they attach to their series).
        const ordered = [...cal.events.filter((e) => !e.recurrenceId), ...cal.events.filter((e) => e.recurrenceId)];
        for (let i = 0; i < ordered.length; i += 400) {
          setStatus(`Importing ${cal.name}: ${Math.min(i + 400, ordered.length)} of ${ordered.length}…`);
          const res = await api<{ imported: number }>("/api/import", { body: { calendarId, events: ordered.slice(i, i + 400) } });
          total += res.imported;
        }
      }
      setStatus(`Done. Imported ${total} events.`);
      setPending([]);
      reload();
    } catch (e) {
      setStatus(`Import stopped: ${(e as Error).message}. You can run it again; events already imported are skipped.`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack">
      <p className="small muted">
        Choose the Google Calendar export (.zip, or the .ics files inside it), or drag the file or its unzipped folder onto the box below. For birthdays, also choose a contacts
        export (.vcf). Importing the same file twice won&apos;t create duplicates.
      </p>
      {/* No "accept" filter: iPadOS greys out .ics/.zip files it can't match to a type. */}
      <input ref={inputRef} type="file" multiple className="visually-hidden" tabIndex={-1} onChange={(e) => onFiles(e.target.files)} />
      <div
        className={`drop-zone ${dragging ? "on" : ""}`}
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={async (e) => {
          e.preventDefault();
          setDragging(false);
          const items = Array.from(e.dataTransfer.items);
          const files = (await Promise.all(items.map((i) => filesFrom(i.webkitGetAsEntry())))).flat();
          if (files.length) readFiles(files).catch((err) => setStatus(`Couldn't read that file: ${(err as Error).message}`));
        }}
      >
        <button type="button" className="btn file-btn" onClick={() => inputRef.current?.click()} disabled={busy}>
          <Icon name="upload" size={16} /> Choose files
        </button>
        <span className="small muted">or drop them here</span>
      </div>
      {pending.map((cal, i) => (
        <div key={cal.file + i} className="list-row">
          <div className="grow">
            <strong>{cal.name}</strong>
            <div className="small muted">
              {cal.events.length} events{cal.skipped ? `, ${cal.skipped} unreadable` : ""} · {cal.file}
            </div>
          </div>
          <Select
            ariaLabel="Import into"
            width={260}
            value={cal.target}
            onChange={(target) => setPending((p) => p.map((x, j) => (j === i ? { ...x, target } : x)))}
            options={[
              { value: NEW, label: `New calendar “${cal.name}”` },
              ...writable.map((c) => ({ value: c.id, label: `Add to ${c.name}`, color: c.color })),
              { value: SKIP, label: "Don't import" },
            ]}
          />
        </div>
      ))}
      {pending.length > 0 && (
        <div className="row end">
          <button className="btn" onClick={() => setPending([])} disabled={busy}>Cancel</button>
          <button className="btn primary" onClick={runImport} disabled={busy}>Import</button>
        </div>
      )}
      {status && <p className="small">{status}</p>}
    </div>
  );
}
