"use client";
import { useQuery } from "convex/react";
import { CalendarDays, Clock3, Copy, MapPin, Printer } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { FunctionReturnType } from "convex/server";
import { api } from "@/convex/_generated/api";
import { DATE_LABEL, EVENT_LABEL, featuredSession, timeRange } from "@/lib/event";
import { Loading, Masthead, OfflineNotice, SignOut } from "./portal";
import { Button } from "./ui";

type Schedule = FunctionReturnType<typeof api.schedule.mine>;
type Assignment = NonNullable<Schedule["sessions"][number]["assignment"]>;

function sessionLabel(sessions: number[]) {
  return sessions.length > 1 ? "Sessions " + sessions.join("–") : "Session " + sessions[0];
}

function Room({ room, featured }: { room: Assignment["room"]; featured?: boolean }) {
  return <div className={"room" + (featured ? " featured-room" : "")}>
    <span className="room-label"><MapPin size={15} aria-hidden /> Location</span>
    <strong>{room?.label ?? "Room TBD"}</strong>
    {room ? <>
      {(room.building || room.floor) && <p>{[room.building, room.floor].filter(Boolean).join(" · ")}</p>}
      {room.directions && <p>{room.directions}</p>}
    </> : <p>Room assignment not yet confirmed.</p>}
  </div>;
}

function useEventClock() {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const interval = window.setInterval(tick, 15_000);
    tick();
    window.addEventListener("focus", tick);
    return () => { window.clearInterval(interval); window.removeEventListener("focus", tick); };
  }, []);
  return now;
}

export function ScheduleView({ data, preview = false }: { data: Schedule; preview?: boolean }) {
  const now = useEventClock();
  const { presenter, sessions } = data;
  const assigned = new Set(sessions.filter(slot => slot.assignment).map(slot => slot.order));
  const feature = now === null ? null : featuredSession(sessions, assigned, now);
  const upcoming = sessions.find(slot => slot.order === feature?.order);
  const nextAssignment = upcoming?.assignment;
  const first = nextAssignment && sessions.find(slot => slot.order === nextAssignment.sessions[0]);
  const last = nextAssignment && sessions.find(slot => slot.order === nextAssignment.sessions.at(-1));

  return <div className={preview ? "schedule-preview" : undefined}>
    <div className="page-heading">
      <div className="section-rule" />
      <p className="eyebrow"><CalendarDays size={16} aria-hidden /> {DATE_LABEL}, 2026</p>
      <h1>Your schedule</h1>
      <p className="muted">{EVENT_LABEL} <span aria-hidden>·</span> Eastern time</p>
      <p className="presenter-line">{presenter.name}</p>
    </div>
    {nextAssignment && first && last && <section className="featured" aria-label={feature?.label}>
      <div className="feature-meta"><span>{feature?.label}</span><span>{sessionLabel(nextAssignment.sessions)}</span></div>
      <Room room={nextAssignment.room} featured />
      <div className="feature-workshop">
        <p className="time"><Clock3 size={16} aria-hidden /> {timeRange(first.start, last.end)}</p>
        <h2>{nextAssignment.topic}</h2>
        <p>{nextAssignment.sessions.length > 1 ? "Two-session workshop · " : ""}{nextAssignment.audience === "student" ? "Student workshop" : "Teacher workshop"}</p>
      </div>
    </section>}
    {feature?.order === null && <p className="notice" role="status">All sessions complete</p>}
    {sessions.length > 0 && !assigned.size && <section className="notice empty">
      <h2>No presentations assigned yet</h2>
      <p>The four summit sessions are below. Contact the organizers if you expected a workshop.</p>
    </section>}
    {sessions.length === 0 && <section className="notice empty">
      <h2>Schedule unavailable</h2>
      <p>Check again after the organizers import the event schedule.</p>
    </section>}
    {sessions.length > 0 && <section aria-labelledby="agenda">
      <div className="agenda-heading">
        <h2 id="agenda">Full agenda</h2>
        {!preview && <Button variant="quiet" className="print-action" onClick={() => window.print()}><Printer size={16} aria-hidden /> Print</Button>}
      </div>
      <ol className="timeline">
        {sessions.map(slot => <li className={"timeline-row" + (!slot.assignment ? " free" : "")} key={slot.order}>
          <div className="slot-time"><strong>Session {slot.order}</strong><span className="time">{timeRange(slot.start, slot.end)}</span></div>
          {slot.assignment ? <div className="slot-details">
            <div>
              <h3>{slot.assignment.topic}</h3>
              <p className="muted">{slot.assignment.audience === "student" ? "Student workshop" : "Teacher workshop"}</p>
              {slot.assignment.sessions.length > 1 && <p className="part">Two-session workshop · Part {slot.assignment.part} of {slot.assignment.sessions.length}</p>}
            </div>
            <Room room={slot.assignment.room} />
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
  const [copy, setCopy] = useState("");
  return <><Masthead mode="presenter" /><main id="main" className="shell account-shell">
    <OfflineNotice />
    <div className="page-heading"><div className="section-rule" /><h1>Your account</h1></div>
    {account ? <>
      <dl className="account-list">
        <div><dt>Name</dt><dd>{account.name}</dd></div>
        {account.company && <div><dt>Company</dt><dd>{account.company}</dd></div>}
        <div><dt>Presenter ID</dt><dd className="copy-row"><code>{account.code}</code>
          <Button variant="quiet" onClick={async () => {
            try { await navigator.clipboard.writeText(account.code); setCopy("Presenter ID copied."); }
            catch { setCopy("Select the presenter ID to copy it manually."); }
          }}><Copy size={16} aria-hidden /> Copy</Button></dd></div>
        {account.email && <div><dt>Contact email</dt><dd>{account.email}</dd></div>}
      </dl>
      <p role="status" className="copy-status">{copy}</p>
      <div className="actions"><Button asChild><Link href="/change-password">Change password</Link></Button><SignOut /></div>
      <aside className="help"><strong>Need to update your details?</strong><p>Contact the event organizers for account help.</p></aside>
    </> : <Loading label="Loading your account…" />}
  </main></>;
}
