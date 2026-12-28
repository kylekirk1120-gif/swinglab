// Numbers for the Progress and Practice pages, worked out from saved swings. Pure functions (no page), so they can be tested.
// A swing here is { id, created, club, analysis: { score, view, issues, metrics } }.
const DAY = 864e5;
const average = list => list.length ? list.reduce((s, x) => s + x, 0) / list.length : null;
const startOfDay = ms => { const d = new Date(ms); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
const isDriver = s => /^driver$/i.test(s.club || ''), isIron = s => /iron|^(pw|gw|sw|lw)$/i.test(s.club || '');

/** How often each fault showed up: [{id, title, metric, seen, share, last}], most frequent first. share = part of the swings filmed from an angle that can show it. */
export function frequentFaults(swings) {
  const tally = {};
  for (const s of swings) for (const it of s.analysis.issues) {
    const t = tally[it.id] ||= { id: it.id, title: it.title, metric: it.metric, p: it.p, seen: 0, weight: 0 };
    t.seen++; t.weight += it.severity; t.last = s;
  }
  return Object.values(tally)
    .map(t => ({ ...t, of: swings.filter(s => s.analysis.metrics.some(m => m.id === t.metric)).length }))
    .map(t => ({ ...t, share: t.seen / t.of }))
    .sort((a, b) => b.weight - a.weight || a.p - b.p);
}

/** Days in a row with at least one swing, ending today or yesterday (today isn't over yet). */
export function practiceStreak(swings, now = Date.now()) {
  const days = new Set(swings.map(s => startOfDay(s.created)));
  let day = startOfDay(now), streak = 0;
  if (!days.has(day)) day = startOfDay(day - DAY / 2);
  while (days.has(day)) { streak++; day = startOfDay(day - DAY / 2); }
  return streak;
}

/** Everything the monthly report shows. month: 0–11. Averages are null when there is nothing to average. */
export function monthReport(swings, year, month) {
  const inMonth = (s, y, m) => { const d = new Date(s.created); return d.getFullYear() === y && d.getMonth() === m; };
  const now = swings.filter(s => inMonth(s, year, month)), prev = new Date(year, month - 1, 1);
  const before = swings.filter(s => inMonth(s, prev.getFullYear(), prev.getMonth()));
  const score = list => average(list.map(s => s.analysis.score));
  const byScore = [...now].sort((a, b) => b.analysis.score - a.analysis.score);
  const days = {};
  for (const s of now) (days[new Date(s.created).getDate()] ||= []).push(s.analysis.score);
  const faults = frequentFaults(now), old = frequentFaults(before);
  // Most improved: the fault whose share of swings fell the most since last month (it needs at least 3 swings each month to mean anything).
  const improved = old.map(o => {
    const checked = now.filter(s => s.analysis.metrics.some(m => m.id === o.metric)).length, today = faults.find(f => f.id === o.id);
    return checked >= 3 && o.of >= 3 ? { id: o.id, title: o.title, from: o.share, to: today ? today.share : 0 } : null;
  }).filter(x => x && x.from - x.to > 0.1).sort((a, b) => (b.from - b.to) - (a.from - a.to))[0] || null;
  return {
    swings: now.length, daysPracticed: Object.keys(days).length, score: score(now), before: score(before),
    days: Object.fromEntries(Object.entries(days).map(([d, list]) => [d, average(list)])),
    common: faults[0] || null, improved, best: byScore[0] || null, worst: byScore.length > 1 ? byScore[byScore.length - 1] : null,
    irons: score(now.filter(isIron)), driver: score(now.filter(isDriver))
  };
}

/** The fault to practice: the one that shows up most in the last 7 days, or in the last 10 swings when there are fewer than 3 this week. */
export function focusFault(swings, now = Date.now()) {
  const list = [...swings].sort((a, b) => a.created - b.created);
  let recent = list.filter(s => now - s.created < 7 * DAY);
  if (recent.length < 3) recent = list.slice(-10);
  return { recent, faults: frequentFaults(recent) };
}

/** How one fault went in a set of swings: [{swing, metric}] for the swings where the camera could see it. */
export function faultResults(swings, checkId) {
  return swings.map(s => ({ swing: s, metric: s.analysis && s.analysis.metrics.find(m => m.id === checkId) })).filter(x => x.metric);
}
