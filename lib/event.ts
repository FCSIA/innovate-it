export const EVENT_DATE = "2026-12-04";
export const EVENT_ZONE = "America/New_York";
export const EVENT_NAME = "Innovate IT: The Future Summit 2026";
export const DATE_LABEL = "Friday, December 4";
export const EVENT_LABEL = "Innovate IT: The Future Summit";

const clock = new Intl.DateTimeFormat("en-US", {
  timeZone: EVENT_ZONE, hour: "numeric", minute: "2-digit",
});

export type Session = { order: number; start: number; end: number };

export function timeRange(start: number, end: number) {
  return clock.formatRange(start, end).replace(/[\u2009\u202f\u00a0]/g, " ");
}

export function featuredSession(sessions: Session[], assigned: Set<number>, now: number) {
  const scheduled = sessions.filter(({ order }) => assigned.has(order));
  if (!scheduled.length) return null;
  const current = scheduled.find(({ start, end }) => start <= now && now < end);
  if (current) return { order: current.order, label: "Happening now" };
  const next = scheduled.find(({ start }) => start > now);
  if (next) {
    const eventDay = new Intl.DateTimeFormat("en-CA", { timeZone: EVENT_ZONE }).format(now);
    return { order: next.order, label: eventDay < EVENT_DATE ? "First up" : "Up next" };
  }
  return { order: null, label: "All sessions complete" };
}
