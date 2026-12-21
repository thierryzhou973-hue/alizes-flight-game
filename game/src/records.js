// Sector records stay on the player's machine; a blocked or absent store simply keeps no record.
const KEY = 'alizes.records.v1';

function storage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function loadRecords() {
  const store = storage();
  if (!store) return {};
  try {
    const parsed = JSON.parse(store.getItem(KEY) || '{}');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function recordRun(code, run) {
  const all = loadRecords();
  const previous = all[code] || {};
  const medalRank = { BRONZE: 1, ARGENT: 2, OR: 3 };
  const time = Number.isFinite(run.time) ? run.time : Infinity;
  const score = Number.isFinite(run.score) ? run.score : 0;
  const isTimeRecord = time < (previous.time ?? Infinity);
  const isScoreRecord = score > (previous.score ?? -Infinity);
  const next = {
    time: Math.min(previous.time ?? Infinity, time),
    score: Math.max(previous.score ?? 0, score),
    precision: Math.max(previous.precision ?? 0, run.precision ?? 0),
    bonus: Math.max(previous.bonus ?? 0, run.bonus ?? 0),
    medal: (medalRank[run.medal] ?? 0) > (medalRank[previous.medal] ?? 0) ? run.medal : (previous.medal ?? run.medal ?? null),
    runs: (previous.runs ?? 0) + 1,
  };
  all[code] = next;
  try {
    storage()?.setItem(KEY, JSON.stringify(all));
  } catch {
    // Private browsing or a full quota must never stop the flight.
  }
  return { previous, best: next, isTimeRecord, isScoreRecord };
}

export function formatRunTime(seconds) {
  if (!Number.isFinite(seconds)) return '--:--';
  const total = Math.max(0, Math.round(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}
