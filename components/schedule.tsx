"use client";
import { useQuery } from "convex/react";
import { CalendarDays, Check, Clock3, Copy, MapPin, Printer } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useState } from "react";
import type { FunctionReturnType } from "convex/server";
import { api } from "@/convex/_generated/api";
import { DATE_LABEL, featuredSession, timeRange } from "@/lib/event";
import { Loading, Masthead, OfflineNotice, SignOut } from "./portal";
import { Button, PageHeading } from "./ui";

type Schedule = NonNullable<FunctionReturnType<typeof api.schedule.publicPresenter>>;
type Assignment = NonNullable<Schedule["sessions"][number]["assignment"]>;

function sessionLabel(sessions: number[]) {
  return sessions.length > 1 ? "Sessions " + sessions.join("–") : "Session " + sessions[0];
}

function workshopLabel(assignment: Assignment) {
  return assignment.audience === "student" ? "Student workshop" : "Teacher workshop";
}

export function Room({ room, repeatsDirections = false }: { room: Assignment["room"]; repeatsDirections?: boolean }) {
  const location = room && [room.building, room.floor].filter(Boolean).join(" · ");
  return <div className="room">
    <p className="room-name"><MapPin size={16} aria-hidden /><span>{room?.label ?? "Room TBD"}</span></p>
    {location && <p className="room-detail">{location}</p>}
    {room?.directions && <p className={repeatsDirections ? "room-detail print-directions" : "room-detail"}>{room.directions}</p>}
  </div>;
}

function useEventClock(enabled: boolean) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const tick = () => setNow(Date.now());
    const interval = window.setInterval(tick, 15_000);
    tick();
    window.addEventListener("focus", tick);
    return () => { window.clearInterval(interval); window.removeEventListener("focus", tick); };
  }, [enabled]);
  return now;
}

export function ScheduleView({ data, preview = false, publicView = false }: { data: Schedule; preview?: boolean; publicView?: boolean }) {
  const now = useEventClock(!publicView);
  const agendaId = useId();
  const { presenter, sessions } = data;
  const assigned = new Set(sessions.filter(slot => slot.assignment).map(slot => slot.order));
  const feature = now === null ? null : featuredSession(sessions, assigned, now);
  const upcoming = sessions.find(slot => slot.order === feature?.order);
  const assignment = upcoming?.assignment;
  const first = assignment && sessions.find(slot => slot.order === assignment.sessions[0]);
  const last = assignment && sessions.find(slot => slot.order === assignment.sessions.at(-1));
  const SectionTitle = preview ? "h3" : "h2";
  const WorkshopTitle = preview ? "h4" : "h3";

  return <div className={preview ? "schedule-content schedule-preview" : "schedule-content"}>
    {preview ? <header className="preview-heading">
      <h2>{presenter.name}’s schedule</h2>
      <p className="muted">{DATE_LABEL}, 2026 · Eastern time</p>
    </header> : <PageHeading title={publicView ? presenter.name : "Your schedule"}
      meta={<span><CalendarDays size={16} aria-hidden /> {DATE_LABEL}, 2026{publicView && " · Eastern time"}</span>}
      description={publicView ? undefined : presenter.name} />}
    {assignment && first && last && <section className="surface featured" aria-label={feature?.label}>
      <div className="feature-meta">
        <span className="feature-status"><span aria-hidden />{feature?.label}</span>
        <span>{sessionLabel(assignment.sessions)}</span>
      </div>
      <div className="feature-workshop">
        <div>
          <SectionTitle>{assignment.topic}</SectionTitle>
          <p className="feature-type">{workshopLabel(assignment)}</p>
        </div>
        <div className="feature-logistics">
          <p className="time"><Clock3 size={16} aria-hidden /> {timeRange(first.start, last.end)} <span>ET</span></p>
          <Room room={assignment.room} />
        </div>
      </div>
    </section>}
    {feature?.order === null && <p className="notice" role="status">All sessions complete</p>}
    {sessions.length > 0 && !assigned.size && <section className="notice empty">
      <SectionTitle>No presentations assigned yet</SectionTitle>
      <p>Contact the organizers if you expected a workshop.</p>
    </section>}
    {sessions.length === 0 && <section className="notice empty">
      <SectionTitle>Schedule unavailable</SectionTitle>
      <p>Check again after the organizers import the event schedule.</p>
    </section>}
    {sessions.length > 0 && <section aria-labelledby={agendaId}>
      {publicView ? <h2 id={agendaId} className="sr-only">Schedule</h2> : <header className="agenda-heading">
        <div><SectionTitle id={agendaId}>Full agenda</SectionTitle><p className="muted">All times Eastern</p></div>
        {!preview && <Button className="print-action" onClick={() => window.print()}><Printer size={16} aria-hidden /> Print</Button>}
      </header>}
      <ol className="timeline" role="list">
        {sessions.map(({ order, start, end, assignment }) => <li className={"timeline-row" + (assignment ? "" : " free")} key={order}>
          <div className="slot-time"><strong>Session {order}</strong><span className="time">{timeRange(start, end)}</span></div>
          {assignment ? <div className="slot-details">
            <div className="slot-workshop">
              <WorkshopTitle>{assignment.topic}</WorkshopTitle>
              <p className="muted">{workshopLabel(assignment)}</p>
              {assignment.sessions.length > 1 && <p className="part">Part {assignment.part} of {assignment.sessions.length}</p>}
            </div>
            <Room room={assignment.room} repeatsDirections={assignment.offeringId === upcoming?.assignment?.offeringId} />
          </div> : <p className="free-label">No presentation scheduled</p>}
        </li>)}
      </ol>
    </section>}
  </div>;
}

export function MySchedule() {
  const schedule = useQuery(api.schedule.mine, {});
  return <><Masthead mode="presenter" /><main id="main" className="shell schedule-shell">
    <OfflineNotice />
    {schedule ? <ScheduleView data={schedule} /> : <Loading label="Loading your schedule…" />}
  </main></>;
}

export function Account() {
  const account = useQuery(api.schedule.account, {});
  const [copy, setCopy] = useState<"copied" | "manual" | null>(null);
  return <><Masthead mode="presenter" /><main id="main" className="shell account-shell">
    <OfflineNotice />
    <PageHeading title="Your account" />
    {account ? <>
      <div className="surface account-panel">
        <dl className="account-list">
          <div><dt>Name</dt><dd>{account.name}</dd></div>
          {account.company && <div><dt>Company</dt><dd>{account.company}</dd></div>}
          <div><dt>Presenter ID</dt><dd className="copy-row"><code>{account.code}</code>
            <Button variant="quiet" onClick={async () => {
              try { await navigator.clipboard.writeText(account.code); setCopy("copied"); }
              catch { setCopy("manual"); }
            }}>{copy === "copied" ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
              {copy === "copied" ? "Copied" : "Copy"}</Button>
            <span role="status" className={copy === "manual" ? "copy-message" : "sr-only"}>
              {copy === "copied" ? "Presenter ID copied." : copy === "manual" ? "Select the presenter ID to copy it manually." : ""}
            </span>
          </dd></div>
          {account.email && <div><dt>Contact email</dt><dd>{account.email}</dd></div>}
        </dl>
        <div className="account-actions actions"><Button asChild><Link href="/change-password">Change password</Link></Button><SignOut /></div>
      </div>
      <p className="account-help muted">Contact the event organizers to update your details.</p>
    </> : <Loading label="Loading your account…" />}
  </main></>;
}
