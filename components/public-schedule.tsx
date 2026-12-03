"use client";

import { useQuery } from "convex/react";
import { ArrowLeft, ChevronRight, Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { api } from "@/convex/_generated/api";
import { DATE_LABEL, timeRange } from "@/lib/event";
import { Loading, Masthead, OfflineNotice } from "./portal";
import { Room, ScheduleView } from "./schedule";
import { Field, Input, PageHeading, SelectField } from "./ui";

const date = DATE_LABEL + ", 2026";
const fold = (text: string) => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const matches = (text: string, search: string) => fold(search).trim().split(/\s+/).every(word => fold(text).includes(word));

function PublicPage({ children }: { children: ReactNode }) {
  return <><Masthead mode="guest" />
    <main className="shell public-shell" id="main"><OfflineNotice />{children}</main>
  </>;
}

function SearchInput({ id, label, value, change }: { id: string; label: string; value: string; change: (value: string) => void }) {
  return <Field id={id} label={label}>
    <div className="search-control"><Search size={18} aria-hidden />
      <Input type="search" id={id} value={value} onChange={event => change(event.target.value)} autoComplete="off" />
    </div>
  </Field>;
}

export function PresenterDirectory() {
  const router = useRouter();
  const people = useQuery(api.schedule.directory, {});
  const [search, setSearch] = useState("");
  const results = people?.filter(person => matches(person.name, search));
  return <PublicPage>
    <PageHeading title="Find your schedule" meta={<span>{date}</span>} />
    <form role="search" onSubmit={event => {
      event.preventDefault();
      if (results?.length === 1) router.push(`/presenters/${results[0].id}`);
    }}>
      <SearchInput id="presenter-name" label="Search by presenter name" value={search} change={setSearch} />
    </form>
    <header className="directory-heading">
      <h2>Presenters</h2><Link className="nav-link" href="/login">Organizer sign-in</Link>
    </header>
    {!results ? <Loading label="Loading presenters…" /> : results.length ?
      <ul className="surface public-list" role="list">{results.map(({ id, name }) => <li key={id}>
        <Link href={`/presenters/${id}`} prefetch={false}><span>{name}</span><ChevronRight size={18} aria-hidden /></Link>
      </li>)}</ul> : <p className="notice">{search.trim() ? "No presenters match that name." : "Presenter schedules aren’t available yet."}</p>}
    <p className="sr-only" role="status">{results ? `${results.length} presenters` : ""}</p>
  </PublicPage>;
}

export function PresenterSchedule({ id }: { id: string }) {
  const data = useQuery(api.schedule.publicPresenter, { id });
  return <PublicPage>
    <Link className="nav-link public-back" href="/"><ArrowLeft size={16} aria-hidden /> All presenters</Link>
    {data === undefined ? <Loading label="Loading schedule…" /> : data ? <ScheduleView data={data} publicView /> :
      <PageHeading title="Schedule unavailable" description="Choose a presenter from the current schedule." />}
  </PublicPage>;
}

export function SessionBrowser() {
  const data = useQuery(api.schedule.publicSessions, {});
  const [order, setOrder] = useState(1);
  const [search, setSearch] = useState("");
  const [audience, setAudience] = useState("");
  const session = data?.find(item => item.order === order);
  const workshops = session?.workshops.filter(item => (!audience || item.audience === audience) &&
    matches([item.topic, ...item.presenters, item.room?.label].join(" "), search));
  return <PublicPage>
    <PageHeading title="Browse sessions" meta={<span>{date} · Eastern time</span>} />
    {!data ? <Loading label="Loading sessions…" /> : !data.length ? <p className="notice">Sessions aren’t available yet.</p> : <>
      <div className="session-picker" role="group" aria-label="Session times">
        {data.map(item => <button key={item.order} type="button" aria-pressed={order === item.order}
          onClick={() => setOrder(item.order)} className="surface session-option">
          <strong>Session {item.order}</strong><span>{timeRange(item.start, item.end)}</span>
        </button>)}
      </div>
      {session && <section aria-labelledby="visit-session" className="visitor-section">
        <div className="visitor-filters">
          <SearchInput id="workshop-search" label="Search workshops, presenters, or rooms" value={search} change={setSearch} />
          <SelectField label="Workshop audience" value={audience} onChange={setAudience}>
            <option value="">All workshops</option><option value="teacher">Teacher workshops</option><option value="student">Student workshops</option>
          </SelectField>
        </div>
        <h2 id="visit-session">Session {session.order} workshops</h2>
        <p className="sr-only" role="status">{workshops?.length ?? 0} workshops</p>
        {workshops?.length ? <ul className="visitor-list" role="list">{workshops.map(item => <li className="surface visitor-card" key={item.id}>
          <div className="visitor-workshop">
            <h3>{item.topic}</h3>
            <p className="muted">{item.audience === "teacher" ? "Teacher workshop" : "Student workshop"}
              {item.sessions.length > 1 && ` · Part ${item.sessions.indexOf(order) + 1} of ${item.sessions.length}`}</p>
            {item.presenters.length > 0 && <p>{item.presenters.join(", ")}</p>}
          </div>
          <Room room={item.room} />
        </li>)}</ul> : <p className="notice">{search.trim() || audience ? "No workshops match those filters in this session." : "No workshops are scheduled for this session."}</p>}
      </section>}
    </>}
  </PublicPage>;
}
