// Helpers for the provider availability calendar (UNI-306).
// Day data follows the backend calendar API (GET /api/rentals/listings/:id/availability): one entry per day with
// status, totalAssets, availableAssets, bookedAssets, blackoutAssets, statusUnavailableAssets, assetStatusCounts,
// bookedAssetIds and blackoutAssetIds.

import { toLocalIsoString } from './rentalSearch';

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

// ---------- blackout requests (UNI-306) ----------

// RentalAssetBlackout.reason is VarChar(255)
export const BLACKOUT_REASON_MAX_LENGTH = 255;

/**
 * The API period for a range of whole local days. The selected end day is included, but the API end is exclusive
 * ([startDate, endDate)), so the period runs from local midnight of the start day to local midnight of the day after
 * the end day. Both are sent with the device's UTC offset (e.g. 2026-12-15T00:00:00+05:30), so the blocked days are
 * exactly the provider's local calendar days; a bare "2026-12-15" would mean midnight UTC on the backend.
 * @param {{ startKey: string, endKey: string }} range - complete range of date keys
 * @returns {{ startDate: string, endDate: string }|null} null when the range is not complete
 */
export function rangeToApiPeriod(range) {
  if (!isRangeComplete(range)) return null;
  const start = keyToDate(range.startKey);
  const end = keyToDate(range.endKey);
  // new Date(y, m, d + 1) is the next local midnight, also across month ends and daylight-saving changes
  const dayAfterEnd = new Date(end.getFullYear(), end.getMonth(), end.getDate() + 1);
  return { startDate: toLocalIsoString(start), endDate: toLocalIsoString(dayAfterEnd) };
}

const characterCount = (text) => Array.from(text).length;

/**
 * First problem with a blackout about to be sent, or null
 * @param {{ range: object, assetId: number|null, reason: string }} draft
 */
export function validateBlackoutDraft({ range, assetId, reason }) {
  if (!isRangeComplete(range)) return 'Select a start and end date.';
  if (!Number.isInteger(assetId)) return 'Select the asset to block.';
  const trimmed = typeof reason === 'string' ? reason.trim() : '';
  if (!trimmed) return 'Enter a reason for blocking these dates.';
  if (characterCount(trimmed) > BLACKOUT_REASON_MAX_LENGTH) {
    return `The reason must be ${BLACKOUT_REASON_MAX_LENGTH} characters or fewer.`;
  }
  return null;
}

/**
 * Local calendar days of a month covered by saved blackout periods ([startDate, endDate) instants from the API)
 * @param {{ startDate: string, endDate: string }[]} blackouts
 * @returns {Set<string>} date keys
 */
export function blackoutDayKeys(blackouts, year, month) {
  const keys = new Set();
  const periods = (blackouts ?? [])
    .map((b) => ({ start: new Date(b.startDate).getTime(), end: new Date(b.endDate).getTime() }))
    .filter((p) => Number.isFinite(p.start) && Number.isFinite(p.end) && p.end > p.start);
  for (let day = 1; day <= daysInMonth(year, month); day += 1) {
    const dayStart = new Date(year, month - 1, day).getTime();
    const dayEnd = new Date(year, month - 1, day + 1).getTime();
    if (periods.some((p) => p.start < dayEnd && p.end > dayStart)) keys.add(toDateKey(year, month, day));
  }
  return keys;
}

/**
 * A saved blackout as the inclusive local days it covers, e.g. "December 15 – December 20, 2026"
 * (the exclusive API end is shown as the last blocked day)
 */
export function formatBlackoutPeriod(blackout) {
  const start = new Date(blackout?.startDate);
  const lastMoment = new Date(new Date(blackout?.endDate).getTime() - 1);
  if (Number.isNaN(start.getTime()) || Number.isNaN(lastMoment.getTime())) return null;
  const toKey = (date) => toDateKey(date.getFullYear(), date.getMonth() + 1, date.getDate());
  return formatRangePeriod({ startKey: toKey(start), endKey: toKey(lastMoment) });
}

// ---------- availability API (UNI-306) ----------

/**
 * The device's IANA time zone (e.g. 'Asia/Colombo'), so calendar days match the provider's local days;
 * null when the runtime cannot tell (the API then uses UTC days)
 */
export function getDeviceTimeZone() {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return typeof zone === 'string' && zone.trim() ? zone : null;
  } catch {
    return null;
  }
}

const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const count = (value) => (Number.isInteger(value) && value >= 0 ? value : 0);

/**
 * The calendar API's data, checked for the screen: only well-formed days are kept, an unknown status becomes null
 * (shown as "no data", never guessed), and counts default to 0
 * @param {object} data - response.data of GET /api/rentals/listings/:id/availability
 * @returns {object} { listingId, month, year, timeZone, unitTracking, totalAssets, assets, days, bookings, blackouts }
 */
export function normalizeAvailability(data) {
  const days = (Array.isArray(data?.days) ? data.days : [])
    .filter((day) => day && typeof day.date === 'string' && DATE_KEY_PATTERN.test(day.date))
    .map((day) => ({
      date: day.date,
      status: DAY_STATUSES.includes(day.status) ? day.status : null,
      totalAssets: count(day.totalAssets),
      availableAssets: count(day.availableAssets),
      bookedAssets: count(day.bookedAssets),
      blackoutAssets: count(day.blackoutAssets),
      statusUnavailableAssets: count(day.statusUnavailableAssets),
      assetStatusCounts: {
        RENTED: count(day.assetStatusCounts?.RENTED),
        MAINTENANCE: count(day.assetStatusCounts?.MAINTENANCE),
        RETIRED: count(day.assetStatusCounts?.RETIRED),
      },
      bookedAssetIds: Array.isArray(day.bookedAssetIds) ? day.bookedAssetIds : [],
      blackoutAssetIds: Array.isArray(day.blackoutAssetIds) ? day.blackoutAssetIds : [],
    }));
  return {
    listingId: data?.listingId ?? null,
    month: data?.month,
    year: data?.year,
    timeZone: data?.timeZone ?? null,
    unitTracking: data?.unitTracking === 'LISTING' ? 'LISTING' : 'ASSETS',
    totalAssets: count(data?.totalAssets),
    assets: Array.isArray(data?.assets) ? data.assets : [],
    days,
    bookings: Array.isArray(data?.bookings) ? data.bookings : [],
    blackouts: Array.isArray(data?.blackouts) ? data.blackouts : [],
  };
}
