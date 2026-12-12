// Helpers for the provider availability calendar (UNI-306).
// Day data follows the backend calendar API (GET /api/rentals/listings/:id/availability): one entry per day with
// status, totalAssets, availableAssets, bookedAssets, blackoutAssets, statusUnavailableAssets, assetStatusCounts,
// bookedAssetIds and blackoutAssetIds.

export const DAY_STATUSES = ['AVAILABLE', 'PARTIALLY_AVAILABLE', 'BOOKED', 'BLACKOUT', 'UNAVAILABLE'];

export const DAY_STATUS_LABELS = {
  AVAILABLE: 'Available',
  PARTIALLY_AVAILABLE: 'Partially Available',
  BOOKED: 'Booked',
  BLACKOUT: 'Blackout',
  UNAVAILABLE: 'Unavailable',
};

export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const pad = (value) => String(value).padStart(2, '0');

/** "2026-12-05" for a calendar day (month is 1-12) */
export const toDateKey = (year, month, day) => `${year}-${pad(month)}-${pad(day)}`;

/** The device's current month, e.g. { year: 2026, month: 12 } */
export function currentMonth(now = new Date()) {
  return { year: now.getFullYear(), month: now.getMonth() + 1 };
}

/** The month `delta` months away, e.g. shiftMonth({ year: 2026, month: 12 }, 1) -> { year: 2027, month: 1 } */
export function shiftMonth({ year, month }, delta) {
  const date = new Date(year, month - 1 + delta, 1);
  return { year: date.getFullYear(), month: date.getMonth() + 1 };
}

/** Number of days in a month (month is 1-12) */
export const daysInMonth = (year, month) => new Date(year, month, 0).getDate();

/**
 * Calendar grid cells for a month, weeks starting on Sunday like the renter calendar:
 * null for the empty cells before day 1, then { day, dateKey } for every day
 */
export function buildMonthCells(year, month) {
  const leadingEmpty = new Date(year, month - 1, 1).getDay();
  const cells = Array.from({ length: leadingEmpty }, () => null);
  for (let day = 1; day <= daysInMonth(year, month); day += 1) {
    cells.push({ day, dateKey: toDateKey(year, month, day) });
  }
  return cells;
}

/** "December 2026" */
export const formatMonthLabel = ({ year, month }) =>
  new Date(year, month - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

/** "Saturday, December 5, 2026" for a date key */
export function formatDateKey(dateKey) {
  const [year, month, day] = dateKey.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString('en-US', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

/**
 * Day status from unit counts, the same rule as the backend calendar:
 * all free -> AVAILABLE, some free -> PARTIALLY_AVAILABLE, none free: all booked -> BOOKED,
 * all blacked out -> BLACKOUT, otherwise (mixed reasons or status-unavailable units) -> UNAVAILABLE
 */
export function dayStatusFromCounts({ totalAssets, availableAssets, bookedAssets, blackoutAssets }) {
  if (totalAssets > 0 && availableAssets === totalAssets) return 'AVAILABLE';
  if (availableAssets > 0) return 'PARTIALLY_AVAILABLE';
  if (totalAssets > 0 && bookedAssets === totalAssets) return 'BOOKED';
  if (totalAssets > 0 && blackoutAssets === totalAssets) return 'BLACKOUT';
  return 'UNAVAILABLE';
}

/**
 * Month totals for the summary card: total assets, assets unavailable by their status, and the number of days in
 * each day status
 * @param {{ totalAssets: number, days: object[] }} calendar
 */
export function summarizeMonth(calendar) {
  const dayCounts = Object.fromEntries(DAY_STATUSES.map((status) => [status, 0]));
  for (const day of calendar?.days ?? []) {
    if (day.status in dayCounts) dayCounts[day.status] += 1;
  }
  const firstDay = calendar?.days?.[0];
  return {
    totalAssets: calendar?.totalAssets ?? 0,
    // Asset status is the same on every day of the month
    statusUnavailableAssets: firstDay?.statusUnavailableAssets ?? 0,
    dayCounts,
  };
}

/** The day entry for a date key, or null */
export const findDay = (calendar, dateKey) => calendar?.days?.find((day) => day.date === dateKey) ?? null;

// ---------- date-range selection (blocking dates) ----------
// A range is { startKey, endKey } of date keys; endKey is null until the second tap. Both days are included, so a
// one-day block has startKey === endKey. Date keys (YYYY-MM-DD) compare correctly as text.

export const EMPTY_RANGE = { startKey: null, endKey: null };

/**
 * The range after tapping a day:
 * - no start yet, or a complete range: the day becomes a new start (changing the range)
 * - a start only: a day on or after it becomes the end; an earlier day becomes the new start
 */
export function nextRangeSelection(range, dateKey) {
  if (!range?.startKey || range.endKey) return { startKey: dateKey, endKey: null };
  if (dateKey < range.startKey) return { startKey: dateKey, endKey: null };
  return { startKey: range.startKey, endKey: dateKey };
}

/** True when both days are chosen and the end is not before the start */
export const isRangeComplete = (range) => Boolean(range?.startKey && range?.endKey && range.endKey >= range.startKey);

/**
 * How a day sits in the range: 'single' (one-day range), 'start', 'end', 'inside', or null
 */
export function rangeRole(range, dateKey) {
  if (!range?.startKey) return null;
  if (!range.endKey) return dateKey === range.startKey ? 'start' : null;
  if (range.startKey === range.endKey && dateKey === range.startKey) return 'single';
  if (dateKey === range.startKey) return 'start';
  if (dateKey === range.endKey) return 'end';
  return dateKey > range.startKey && dateKey < range.endKey ? 'inside' : null;
}

const keyToDate = (dateKey) => {
  const [year, month, day] = dateKey.split('-').map(Number);
  return new Date(year, month - 1, day);
};

/** Number of days in a complete range, both ends included (0 when incomplete) */
export function countRangeDays(range) {
  if (!isRangeComplete(range)) return 0;
  return Math.round((keyToDate(range.endKey) - keyToDate(range.startKey)) / 86400000) + 1;
}

/**
 * Readable period, e.g. "December 15 – December 20, 2026", "December 30, 2026 – January 2, 2027",
 * or "December 15, 2026" for one day; null when incomplete
 */
export function formatRangePeriod(range) {
  if (!isRangeComplete(range)) return null;
  const start = keyToDate(range.startKey);
  const end = keyToDate(range.endKey);
  const withYear = { month: 'long', day: 'numeric', year: 'numeric' };
  if (range.startKey === range.endKey) return start.toLocaleDateString('en-US', withYear);
  if (start.getFullYear() === end.getFullYear()) {
    return `${start.toLocaleDateString('en-US', { month: 'long', day: 'numeric' })} – ${end.toLocaleDateString('en-US', withYear)}`;
  }
  return `${start.toLocaleDateString('en-US', withYear)} – ${end.toLocaleDateString('en-US', withYear)}`;
}
