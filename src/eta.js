// The estimated wait (M-06): per kind, the average of the latest real durations
// of the course, from the call to "Am terminat"; the start value only while there
// is none of that kind; a duration over the cap counts as the cap.

// The values (D-023, Q-003), in one place so they can change: start values per
// kind, how many of the latest durations are averaged, and the most one duration
// counts for.
export const ETA = Object.freeze({
  startMinutes: Object.freeze({ short: 5, long: 15 }),
  etaWindow: 10,
  etaCapMinutes: 60,
});

// durations: [{ kind, minutes }], newest first. → { short: { minutes, basedOn }, long: … }
export function perKind(durations, { startMinutes, etaWindow, etaCapMinutes }) {
  const estimate = {};
  for (const kind of ['short', 'long']) {
    const latest = durations.filter((d) => d.kind === kind).slice(0, etaWindow).map((d) => Math.min(d.minutes, etaCapMinutes));
    estimate[kind] = latest.length
      ? { minutes: latest.reduce((sum, m) => sum + m, 0) / latest.length, basedOn: latest.length }
      : { minutes: startMinutes[kind], basedOn: 0 };
  }
  return estimate;
}

// kindsAhead: the kind of each question ahead. basedOn: the real durations behind
// the estimate (0: only start values).
export function waitFor(kindsAhead, estimate) {
  const minutes = kindsAhead.reduce((sum, kind) => sum + estimate[kind].minutes, 0);
  const basedOn = [...new Set(kindsAhead)].reduce((sum, kind) => sum + estimate[kind].basedOn, 0);
  return { minutes: Math.round(minutes), basedOn };
}
