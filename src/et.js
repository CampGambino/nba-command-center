/**
 * Eastern time in one place (0.370.118; the code audit of 12/24: "Two date helpers use a fixed five hours for Eastern
 * time … during daylight time they put the hour after midnight ET on the wrong day"; the sweep for this release found a
 * third, a due time written in UTC). Five hours behind UTC is right from November to March and an hour off from March
 * to November. No imports: the Kalshi reader loads this every half hour.
 */
const DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
const CLOCK = new Intl.DateTimeFormat("en-GB", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** New York's calendar day ("2027-04-10") for an ISO time or a number of milliseconds; "" when it is not a time. */
export const etDay = (when) => { const t = typeof when === "number" ? when : Date.parse(when); return Number.isFinite(t) ? DAY.format(new Date(t)) : ""; };

/** The moment (milliseconds) New York's clock reads hh:mm on that day. The standard offset is tried, then the daylight
 *  one, and the one whose Eastern clock agrees is kept; a time the clock skips (2:30 AM on the March change) is read as
 *  standard time. */
export const etClock = (day, hhmm) => {
  for (const off of ["-05:00", "-04:00"]) { const t = Date.parse(`${day}T${hhmm}:00${off}`); if (Number.isFinite(t) && etDay(t) === day && CLOCK.format(new Date(t)) === hhmm) return t; }
  return Date.parse(`${day}T${hhmm}:00-05:00`);
};
