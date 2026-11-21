"use client";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { ConvexError } from "convex/values";
import { Search } from "lucide-react";
import { useId, useState, type FormEvent, type ReactNode } from "react";
import { motion } from "motion/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { DATE_LABEL, EVENT_ZONE } from "@/lib/event";
import { spring } from "@/lib/springs";
import { OrganizerSections, type OrganizerSection } from "./organizer-sections";
import { Loading, Masthead, OfflineNotice } from "./portal";
import { ScheduleView } from "./schedule";
import { Button, Input } from "./ui";

type Overview = FunctionReturnType<typeof api.organizer.overview>;
type Offering = Overview["offerings"][number];
type Presenter = Overview["presenters"][number];
type Room = Overview["rooms"][number];
type Draft = Offering["draft"];

const matches = (value: string, query: string) => value.toLowerCase().includes(query.trim().toLowerCase());
const dateTime = new Intl.DateTimeFormat("en-US", { timeZone: EVENT_ZONE, dateStyle: "medium", timeStyle: "short" });
const slots = (sessions: number[]) => sessions.length === 1 ? "Session " + sessions[0] : "Sessions " + sessions.join("–");

function useTask() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  async function run(work: () => Promise<unknown>, success = "") {
    setBusy(true); setError(""); setMessage("");
    try { await work(); setMessage(success); }
    catch (reason) {
      setError(reason instanceof ConvexError && typeof reason.data === "string" ? reason.data :
        "The update couldn’t be completed. Check your connection and try again.");
    } finally { setBusy(false); }
  }
  return { busy, error, message, run };
}

function Result({ error, message }: { error: string; message: string }) {
  return <>{error && <p className="error" role="alert">{error}</p>}{message && <p className="success" role="status">{message}</p>}</>;
}

function Select({ label, children, value, onChange }: {
  label: string; children: ReactNode; value: string; onChange: (value: string) => void;
}) {
  const id = useId();
  return <div className="field"><label htmlFor={id}>{label}</label>
    <select id={id} className="input" value={value} onChange={event => onChange(event.target.value)}>{children}</select>
  </div>;
}

function SearchField({ label, placeholder, value, onChange }: {
  label: string; placeholder: string; value: string; onChange: (value: string) => void;
}) {
  const id = useId();
  return <div className="field search-field"><label htmlFor={id}>{label}</label>
    <div><Search size={17} aria-hidden /><Input id={id} type="search" placeholder={placeholder} value={value}
      onChange={event => onChange(event.target.value)} /></div>
  </div>;
}

function Notice({ children }: { children: ReactNode }) {
  return <p className="notice">{children}</p>;
}

function Record({ summary, className, children, initiallyOpen = false }: {
  summary: ReactNode; className?: string; children: ReactNode; initiallyOpen?: boolean;
}) {
  const [open, setOpen] = useState(initiallyOpen);
  return <details className="record" open={open} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary className={className}>{summary}</summary>
    {open && <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={spring.fast}>{children}</motion.div>}
  </details>;
}

function roomState(offering: Offering, rooms: Room[]) {
  const published = rooms.find(room => room._id === offering.publishedRoomId)?.label;
  if (offering.draft.action === "set") {
    const proposedId = offering.draft.roomId;
    const proposed = rooms.find(room => room._id === proposedId)?.label ?? "Unavailable room";
    return published ? published + " → " + proposed + " (unpublished)" : "Draft: " + proposed;
  }
  if (offering.draft.action === "clear") return "Remove " + published + " (unpublished)";
  return published ? "Published: " + published : "Unassigned";
}

function OfferingEditor({ offering, data }: { offering: Offering; data: Overview }) {
  const save = useMutation(api.rooms.saveDraft);
  const publish = useMutation(api.rooms.publish);
  const group = useMutation(api.rooms.group);
  const ungroup = useMutation(api.rooms.ungroup);
  const task = useTask();
  const initial = offering.draft.action === "set" ? offering.draft.roomId :
    offering.draft.action === "clear" ? "clear" : offering.publishedRoomId ?? "";
  const [selection, setSelection] = useState<{ revision: number; value: string } | null>(null);
  const [target, setTarget] = useState("");
  const selected = selection?.revision === offering.revision ? selection.value : initial;
  const options = data.offerings.filter(other => other.id !== offering.id && !other.groupedInto &&
    other.topicId === offering.topicId && other.sessions.join() === offering.sessions.join());
  const followers = data.offerings.filter(other => other.groupedInto === offering.id);
  const draft = (proposal: Draft, success: string) => task.run(
    () => save({ id: offering.id, revision: offering.revision, proposal }), success);

  return <div className="editor-body">
    <p className="muted">{offering.sessions.length > 1 ? "A room publication covers both sessions of this workshop." :
      "A room is visible to presenters after you publish it."}</p>
    <Select label="Proposed room" value={selected} onChange={value => setSelection({ revision: offering.revision, value })}>
      <option value="">Choose an active room</option>
      {data.rooms.filter(room => room.active || room._id === selected).map(room =>
        <option key={room._id} value={room._id}>{room.label}{room.active ? "" : " (inactive)"}</option>)}
      {offering.publishedRoomId && <option value="clear">Clear published room</option>}
    </Select>
    {offering.problem && <p role="status" className="error">{offering.problem}</p>}
    <div className="actions">
      <Button disabled={task.busy || !selected || (selected === initial && offering.draft.action !== "none") || selected === offering.publishedRoomId}
        onClick={() => draft(selected === "clear" ? { action: "clear" } : { action: "set", roomId: selected as Id<"rooms"> }, "Draft saved.")}>Save draft</Button>
      {offering.draft.action !== "none" && <>
        <Button disabled={task.busy} onClick={() => draft({ action: "none" }, "Draft discarded.")}>Discard draft</Button>
        <Button variant="primary" disabled={task.busy || Boolean(offering.problem) || selected !== initial}
          onClick={() => task.run(() => publish({ id: offering.id, revision: offering.revision }), "Room published.")}>Publish</Button>
      </>}
    </div>
    {offering.publishedAt && <p className="form-hint">Last published {dateTime.format(offering.publishedAt)} ET</p>}
    {(options.length > 0 || followers.length > 0) && <details className="nested">
      <summary>Co-presenters</summary>
      <p className="muted">Link offerings only when the presenters are teaching together in the same room.</p>
      {options.length > 0 && <><Select label="Matching offering" value={target} onChange={setTarget}>
        <option value="">Select primary offering</option>
        {options.map(other => <option key={other.id} value={other.id}>{other.presenters.map(p => p.name).join(", ")}</option>)}
      </Select>
      <Button disabled={task.busy || !target} onClick={() => task.run(() =>
        group({ secondaryId: offering.id, primaryId: target as Id<"offerings">, revision: offering.revision }), "Co-presenter linked.")}>Link offerings</Button></>}
      {followers.map(other => <div className="inline-row" key={other.id}>
        <span>{other.presenters.map(item => item.name).join(", ")}</span>
        <Button disabled={task.busy} onClick={() => task.run(() => ungroup({ secondaryId: other.id }), "Offering unlinked.")}>Unlink</Button>
      </div>)}
    </details>}
    <Result {...task} />
  </div>;
}

function Offerings({ data }: { data: Overview }) {
  const [query, setQuery] = useState("");
  const [session, setSession] = useState("");
  const [room, setRoom] = useState("");
  const [status, setStatus] = useState("");
  const topLevel = data.offerings.filter(item => !item.groupedInto);
  const visible = topLevel.filter(item => {
    const draftId = item.draft.action === "set" ? item.draft.roomId : null;
    return matches([item.topic, ...item.presenters.flatMap(person => [person.name, person.code])].join(" "), query) &&
      (!session || item.sessions.includes(Number(session))) &&
      (!room || room === item.publishedRoomId || room === draftId) &&
      (!status || (status === "needs" && !item.publishedRoomId) ||
        (status === "draft" && item.draft.action !== "none") || (status === "conflict" && item.problem));
  }).toSorted((a, b) => a.sessions[0] - b.sessions[0] || a.topic.localeCompare(b.topic));

  return <section aria-label="Offerings">
    <div className="filter-bar">
      <SearchField label="Find an offering" placeholder="Workshop or presenter" value={query} onChange={setQuery} />
      <Select label="Session" value={session} onChange={setSession}><option value="">All sessions</option>
        {[1, 2, 3, 4].map(id => <option key={id} value={id}>Session {id}</option>)}</Select>
      <Select label="Room" value={room} onChange={setRoom}><option value="">All rooms</option>
        {data.rooms.map(item => <option key={item._id} value={item._id}>{item.label}</option>)}</Select>
      <Select label="Status" value={status} onChange={setStatus}><option value="">All statuses</option>
        <option value="needs">Needs room</option><option value="draft">Has a draft</option><option value="conflict">Draft needs attention</option></Select>
    </div>
    <p className="results" role="status">{visible.length} of {topLevel.length} offerings</p>
    {!visible.length && <Notice>{topLevel.length ? "No offerings match these filters." : "Import the schedule to start assigning rooms."}</Notice>}
    <div className="records">{visible.map(item => <Record key={item.id} className="offering-summary" summary={<>
        <span className="row-kicker">{slots(item.sessions)}</span>
        <span className="row-main"><strong>{item.topic}</strong><small>{item.presenters.map(p => p.name).join(", ")}</small></span>
        <span className="record-state">
          {roomState(item, data.rooms)}
          {item.problem && <small className="error">Draft needs attention</small>}
        </span>
      </>}>
      <OfferingEditor offering={item} data={data} />
    </Record>)}</div>
  </section>;
}

function RoomEditor({ room }: { room?: Room }) {
  const save = useMutation(api.rooms.save);
  const task = useTask();
  const id = useId();
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const capacity = String(data.get("capacity") ?? "");
    void task.run(async () => {
      await save({ id: room?._id, label: String(data.get("label")), building: String(data.get("building")),
        floor: String(data.get("floor")), directions: String(data.get("directions")),
        capacity: capacity ? Number(capacity) : undefined, active: data.get("active") === "on" });
      if (!room) form.reset();
    }, room ? "Room updated." : "Room added.");
  }
  return <form onSubmit={submit} className="editor-body">
    <div className="form-grid">
      <div className="field"><label htmlFor={id + "label"}>Room label</label><Input id={id + "label"} name="label" defaultValue={room?.label} required maxLength={100} /></div>
      <div className="field"><label htmlFor={id + "building"}>Building</label><Input id={id + "building"} name="building" defaultValue={room?.building} maxLength={120} /></div>
      <div className="field"><label htmlFor={id + "floor"}>Floor</label><Input id={id + "floor"} name="floor" defaultValue={room?.floor} maxLength={60} /></div>
      <div className="field"><label htmlFor={id + "capacity"}>Capacity</label><Input id={id + "capacity"} name="capacity" type="number" min={1} max={100000} defaultValue={room?.capacity} /></div>
    </div>
    <div className="field"><label htmlFor={id + "directions"}>Directions</label><textarea className="input" id={id + "directions"} name="directions" defaultValue={room?.directions} maxLength={500} /></div>
    <label className="check-row"><input type="checkbox" name="active" defaultChecked={room?.active ?? true} /> Active room</label>
    <Button variant="primary" type="submit" disabled={task.busy}>{room ? "Save room" : "Add room"}</Button>
    <Result {...task} />
  </form>;
}

function Rooms({ data }: { data: Overview }) {
  return <section aria-label="Room catalog" className="section-stack">
    {!data.rooms.length && <Notice>No rooms have been added. Scheduled presentations show Room TBD until a room is published.</Notice>}
    <Record initiallyOpen={!data.rooms.length} summary={<strong>Add a room</strong>}><RoomEditor /></Record>
    {data.rooms.map(room => <Record key={room._id} className="inline-row"
      summary={<><strong>{room.label}</strong><span className="muted">{room.active ? "Active" : "Inactive"}</span></>}>
      <RoomEditor room={room} />
    </Record>)}
  </section>;
}

function accountStatus(person: Presenter) {
  if (person.linkedTo) return "Linked source record";
  if (person.disabled) return "Disabled";
  if (!person.provisioned) return "Not provisioned";
  return person.mustChange ? "Must change password" : "Ready";
}

function downloadMetadata(people: Presenter[]) {
  const csv = (value: string | number) => {
    const cell = String(value);
    return '"' + (/^[\s]*[=+\-@\t\r]/.test(cell) ? "'" : "") + cell.replaceAll('"', '""') + '"';
  };
  const header = ["Name", "Company", "Presenter ID", "Source ID", "Account status", "Offerings", "Open warnings"];
  const rows = people.map(person => [person.name, person.company, person.code, person.sourceId, accountStatus(person), person.offeringCount, person.warningKeys.length]);
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([[header, ...rows].map(row => row.map(csv).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
  link.download = "innovate-it-presenters.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function PresenterEditor({ person }: { person: Presenter }) {
  const issue = useMutation(api.auth.issue);
  const setDisabled = useMutation(api.auth.setDisabled);
  const setEmail = useMutation(api.organizer.setEmail);
  const task = useTask();
  const [credential, setCredential] = useState<{ username: string; password: string } | null>(null);
  const [confirm, setConfirm] = useState<"reset" | "disable" | null>(null);
  const [preview, setPreview] = useState(false);
  const data = useQuery(api.schedule.preview, preview ? { presenterId: person.id } : "skip");
  const id = useId();
  const doIssue = (reset: boolean) => task.run(async () => {
    setCredential(await issue({ presenterId: person.id, reset }));
    setConfirm(null);
  });
  return <div className="editor-body">
    <div className="presenter-meta"><code>{person.code}</code><span>{person.sourceId}</span>
      <span>{accountStatus(person)}</span><span>{person.offeringCount} offerings</span></div>
    {!!person.warningKeys.length && <p className="notice">{person.warningKeys.length} open import {person.warningKeys.length === 1 ? "warning" : "warnings"}</p>}
    <form className="inline-form" onSubmit={event => {
      event.preventDefault();
      const email = String(new FormData(event.currentTarget).get("email"));
      void task.run(() => setEmail({ id: person.id, email }), "Contact email saved.");
    }}>
      <div className="field"><label htmlFor={id}>Contact email {person.email && !person.emailValid ? "(needs review)" : ""}</label>
        <Input id={id} name="email" type="email" maxLength={254} defaultValue={person.email} /></div>
      <Button type="submit" disabled={task.busy}>Save email</Button>
    </form>
    <div className="actions">
      <Button aria-expanded={preview} onClick={() => setPreview(value => !value)}>{preview ? "Hide preview" : "Preview schedule"}</Button>
      {!person.linkedTo && <>
        {!person.disabled && <Button disabled={task.busy || Boolean(credential)} onClick={() => person.provisioned ? setConfirm("reset") : void doIssue(false)}>
          {person.provisioned ? "Reset password" : "Issue credentials"}</Button>}
        <Button disabled={task.busy} onClick={() => person.disabled
          ? void task.run(() => setDisabled({ presenterId: person.id, disabled: false }), "Account reactivated.")
          : setConfirm("disable")}>{person.disabled ? "Reactivate" : "Disable"}</Button>
      </>}
    </div>
    {confirm && <div className="notice">
      <p>{confirm === "reset" ? "Issue a new temporary password and sign this presenter out of all sessions?" : "Disable this presenter and sign them out of all sessions?"}</p>
      <div className="actions">
        <Button onClick={() => setConfirm(null)} disabled={task.busy}>Cancel</Button>
        <Button variant="danger" disabled={task.busy} onClick={() => confirm === "reset" ? void doIssue(true) : void task.run(async () => {
          await setDisabled({ presenterId: person.id, disabled: true }); setConfirm(null); setCredential(null);
        }, "Account disabled.")}>{confirm === "reset" ? "Issue new password" : "Disable account"}</Button>
      </div>
    </div>}
    {credential && <section className="notice credential" aria-label="One-time credential">
      <h3>One-time credential</h3><p>Share privately with this presenter. Copy it before closing this panel.</p>
      <dl><div><dt>Presenter ID</dt><dd><code>{credential.username}</code></dd></div>
        <div><dt>Temporary passphrase</dt><dd><code>{credential.password}</code></dd></div></dl>
      <div className="actions">
        <Button disabled={task.busy} onClick={() => task.run(() => navigator.clipboard.writeText(
          "Presenter ID: " + credential.username + "\nTemporary passphrase: " + credential.password), "Credential copied.")}>Copy credential</Button>
        <Button onClick={() => setCredential(null)}>Dismiss</Button>
      </div>
    </section>}
    <Result {...task} />
    {preview && (data ? <ScheduleView data={data} preview /> : <Loading label="Opening presenter preview…" />)}
  </div>;
}

function Presenters({ data }: { data: Overview }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const visible = data.presenters.filter(item => {
    return matches([item.name, item.company, item.sourceId, item.code, item.email].join(" "), query) &&
      (!filter || (filter === "active" && !item.disabled && !item.linkedTo) || (filter === "review" && item.warningKeys.length) ||
        (filter === "unassigned" && !item.offeringCount) || accountStatus(item) === filter);
  }).toSorted((a, b) => a.name.localeCompare(b.name));
  return <section aria-label="Presenters">
    <div className="filter-bar presenters-filter">
      <SearchField label="Find a presenter" placeholder="Name, company, ID, or email" value={query} onChange={setQuery} />
      <Select label="Account status" value={filter} onChange={setFilter}><option value="">All presenters</option>
        <option value="active">Active</option><option>Not provisioned</option><option>Must change password</option><option>Ready</option>
        <option>Disabled</option><option value="review">Needs review</option><option value="unassigned">No assignments</option>
      </Select>
      <Button disabled={!data.presenters.length} onClick={() => downloadMetadata(data.presenters)}>Export presenter CSV</Button>
    </div>
    <p className="results" role="status">{visible.length} of {data.presenters.length} presenters</p>
    {!visible.length && <Notice>No presenters match this view.</Notice>}
    <div className="records">{visible.map(person => <Record key={person.id} className="presenter-summary" summary={<>
        <span className="row-main"><strong>{person.name}</strong><small>{person.company || person.sourceId}</small></span>
        <span className="record-state"><code>{person.code}</code><small>{accountStatus(person)} · {person.offeringCount} offerings</small></span>
      </>}>
      <PresenterEditor person={person} />
    </Record>)}</div>
  </section>;
}

type Warning = NonNullable<Overview["report"]>["warnings"][number];

function WarningEditor({ warning, people }: { warning: Warning; people: Presenter[] }) {
  const resolve = useMutation(api.organizer.resolve);
  const task = useTask();
  const [primary, setPrimary] = useState("");
  const [link, setLink] = useState(false);
  const candidates = people.filter(person => warning.sourceIds.includes(person.sourceId));
  const id = useId();
  return <details className="record">
    <summary><strong>{warning.kind === "duplicate_email" ? "Duplicate email" :
      warning.kind === "invalid_email" ? "Invalid email" : warning.kind === "availability" ? "Availability" : "Topic metadata"}</strong>
      <span className="muted"> {candidates.map(person => person.name + " (" + person.sourceId + ")").join(", ")}</span></summary>
    <div className="editor-body"><p>{warning.message}</p>
      {warning.resolution ? <p className="success">Resolved · {warning.resolution}</p> : <form className="section-stack" onSubmit={event => {
        event.preventDefault();
        const note = String(new FormData(event.currentTarget).get("resolution"));
        const secondary = candidates.find(person => person.id !== primary);
        void task.run(() => resolve({ key: warning.key, note, primaryId: link && primary ? primary as Id<"presenters"> : undefined,
          secondaryId: link ? secondary?.id : undefined }), "Warning resolved.");
      }}>
        {warning.kind === "duplicate_email" && candidates.length === 2 && <>
          <label className="check-row"><input type="checkbox" checked={link} onChange={event => setLink(event.target.checked)} /> Link verified duplicate identities</label>
          {link && <Select label="Primary account" value={primary} onChange={setPrimary}><option value="">Select a primary source</option>
            {candidates.map(person => <option key={person.id} value={person.id}>{person.sourceId} · {person.name}</option>)}</Select>}
        </>}
        <div className="field"><label htmlFor={id}>Resolution note</label><textarea className="input" id={id} name="resolution" minLength={8} maxLength={500} required /></div>
        <Button type="submit" disabled={task.busy || (link && !primary)}>{link ? "Link and resolve" : "Record resolution"}</Button>
      </form>}
      <Result {...task} />
    </div>
  </details>;
}

function Imports({ data }: { data: Overview }) {
  const upload = useMutation(api.importSchedule.upload);
  const task = useTask();
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<FunctionReturnType<typeof api.importSchedule.upload> | null>(null);
  const id = useId();
  const run = (dryRun: boolean) => file && task.run(async () => {
    if (file.size > 900_000) throw new ConvexError("This file exceeds the schedule import size limit.");
    setResult(await upload({ json: (await file.text()).replace(/^\uFEFF/, ""), dryRun }));
  });
  return <section aria-label="Imports and history" className="section-stack">
    <div className="form-card">
      <h2>Schedule import</h2>
      <p className="muted">Use the official schedule JSON export. Existing account links and room edits stay attached to their source records.</p>
      <div className="field"><label htmlFor={id}>Schedule JSON</label><Input id={id} type="file" accept=".json,application/json"
        onChange={event => { setFile(event.target.files?.[0] ?? null); setResult(null); }} /></div>
      <div className="actions"><Button disabled={!file || task.busy} onClick={() => void run(true)}>Validate file</Button>
        <Button variant="primary" disabled={!file || task.busy} onClick={() => void run(false)}>Import schedule</Button></div>
      {result && <div className={result.errors.length ? "notice error" : "notice"} role="status">
        {result.errors.length ? <ul>{result.errors.map((error, index) => <li key={index}>{error}</li>)}</ul> :
          <p>{result.applied ? "Import applied." : "Validation complete."} {result.presenters} presenters, {result.assignments} assignments, {result.warnings.length} warnings.</p>}
      </div>}
      <Result {...task} />
    </div>
    <h2>Import warnings</h2>
    {data.report?.warnings.length ? data.report.warnings.map(item => <WarningEditor key={item.key} warning={item} people={data.presenters} />)
      : <Notice>{data.report ? "The latest import has no warnings." : "Import a schedule to see its warnings."}</Notice>}
    <h2>Recent activity</h2>
    {!data.history.length && <Notice>Organizer activity will appear here.</Notice>}
    <ul className="audit-list">{data.history.map(item => <li key={item.id}>
      <strong>{item.action.replaceAll("_", " ")}</strong>
      <small>{item.author} · {dateTime.format(item.time)} ET</small>
      <p>{item.action === "room_published" ? item.oldRoom + " → " + item.newRoom : item.detail}</p>
    </li>)}</ul>
  </section>;
}

export function Organizer() {
  const data = useQuery(api.organizer.overview, {});
  const [tab, setTab] = useState<OrganizerSection>("Offerings");
  const offerings = data?.offerings.filter(item => !item.groupedInto) ?? [];
  return <><Masthead mode="admin" /><main id="main" className="shell organizer-shell">
    <OfflineNotice />
    <div className="page-heading"><p className="eyebrow">{DATE_LABEL}, 2026</p><h1>Organizer workspace</h1>
      <p className="muted">Manage the published schedule, rooms and presenter access.</p></div>
    {data ? <>
      <dl className="summary-strip"><div><dt>Offerings</dt><dd>{offerings.length}</dd></div>
        <div><dt>Needs room</dt><dd>{offerings.filter(item => !item.publishedRoomId).length}</dd></div>
        <div><dt>Pending edits</dt><dd>{offerings.filter(item => item.draft.action !== "none").length}</dd></div>
        <div><dt>Draft conflicts</dt><dd>{offerings.filter(item => item.problem).length}</dd></div></dl>
      <OrganizerSections active={tab} choose={setTab} />
      {tab === "Offerings" && <Offerings data={data} />}
      {tab === "Rooms" && <Rooms data={data} />}
      {tab === "Presenters" && <Presenters data={data} />}
      {tab === "Imports & history" && <Imports data={data} />}
    </> : <Loading label="Loading organizer workspace…" />}
  </main></>;
}
