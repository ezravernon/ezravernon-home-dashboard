"use client";

import { useState } from "react";
import { unzipSync, strFromU8 } from "fflate";
import { api } from "@/lib/client";
import { parseIcs, parseVcfBirthdays, type ParsedCalendar } from "@/lib/ics";
import { useApp } from "../AppContext";
import { useCalendars } from "../calendar/useCalendar";
import { Icon } from "../Icons";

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
  const writable = calendars.filter((c) => !c.readOnly);

  async function onFiles(files: FileList | null) {
    if (!files?.length) return;
    setStatus("Reading files…");
    const out: Pending[] = [];
    for (const file of Array.from(files)) {
      const entries: Array<[string, string]> = [];
      if (file.name.toLowerCase().endsWith(".zip")) {
        const zip = unzipSync(new Uint8Array(await file.arrayBuffer()));
        for (const [name, data] of Object.entries(zip)) {
          if (/\.(ics|vcf)$/i.test(name)) entries.push([name.split("/").pop()!, strFromU8(data)]);
        }
      } else entries.push([file.name, await file.text()]);
      for (const [name, text] of entries) {
        try {
          const parsed = /\.vcf$/i.test(name) ? parseVcfBirthdays(text) : parseIcs(text, name.replace(/\.ics$/i, ""));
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
    setStatus(out.length ? "" : "No events found in those files.");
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
        Choose the Google Calendar export (.zip, or the .ics files inside it). For birthdays, also choose a contacts
        export (.vcf). Importing the same file twice won&apos;t create duplicates.
      </p>
      <label className="btn file-btn">
        <Icon name="upload" size={16} /> Choose files
        <input type="file" multiple accept=".ics,.zip,.vcf,text/calendar,text/vcard,application/zip" onChange={(e) => onFiles(e.target.files)} hidden />
      </label>
      {pending.map((cal, i) => (
        <div key={cal.file + i} className="list-row">
          <div className="grow">
            <strong>{cal.name}</strong>
            <div className="small muted">
              {cal.events.length} events{cal.skipped ? `, ${cal.skipped} unreadable` : ""} · {cal.file}
            </div>
          </div>
          <select
            value={cal.target}
            style={{ width: 260 }}
            onChange={(e) => setPending((p) => p.map((x, j) => (j === i ? { ...x, target: e.target.value } : x)))}
          >
            <option value={NEW}>New calendar “{cal.name}”</option>
            {writable.map((c) => (
              <option key={c.id} value={c.id}>Add to {c.name}</option>
            ))}
            <option value={SKIP}>Don&apos;t import</option>
          </select>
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
