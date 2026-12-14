// Helpers for the provider's "Add Rental" form: photos, security deposit, availability and the draft saved on the phone.

export const MAX_RENTAL_PHOTOS = 5;
export const ADD_RENTAL_DESCRIPTION_MAX = 500;
export const SECURITY_DEPOSIT_MAX = 10000000;
// Same rule as the rental price: digits, at most 2 decimals
export const MONEY_PATTERN = /^\d{0,8}(\.\d{0,2})?$/;
export const DRAFT_VERSION = 1;

const pad = (n) => String(n).padStart(2, '0');
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A Date's local calendar day as YYYY-MM-DD, or null */
export function toDateKey(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return null;
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** YYYY-MM-DD -> a local Date at midnight, or null */
export function fromDateKey(key) {
  const match = typeof key === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(key) : null;
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return toDateKey(date) === key ? date : null;
}

const shortDate = (key, withYear) => {
  const date = fromDateKey(key);
  if (!date) return '';
  return `${MONTHS[date.getMonth()]} ${date.getDate()}${withYear ? `, ${date.getFullYear()}` : ''}`;
};

/** "Dec 20 – Jan 31, 2027", "Dec 20, 2026" (one day), or null when not set */
export function formatAvailability(from, until) {
  if (!fromDateKey(from) || !fromDateKey(until)) return null;
  if (from === until) return shortDate(from, true);
  const sameYear = from.slice(0, 4) === until.slice(0, 4);
  return `${shortDate(from, !sameYear)} – ${shortDate(until, true)}`;
}

/** The available range from the date picker's { startDate, endDate } (Dates), or nulls when cleared */
export function availabilityFromPicker(period) {
  const from = toDateKey(period?.startDate);
  const until = toDateKey(period?.endDate);
  if (!from || !until) return { availableFrom: null, availableUntil: null };
  return from <= until ? { availableFrom: from, availableUntil: until } : { availableFrom: until, availableUntil: from };
}

/** The deposit as typed -> number to send, null for none; or an error message */
export function parseSecurityDeposit(text) {
  const value = typeof text === 'string' ? text.trim() : '';
  if (value === '') return { value: null };
  if (!/^\d+(\.\d{1,2})?$/.test(value)) return { error: 'Enter the security deposit in LKR, e.g. 5000.' };
  const amount = Number(value);
  if (amount > SECURITY_DEPOSIT_MAX) return { error: 'The security deposit can be at most LKR 10,000,000.' };
  return { value: amount === 0 ? null : amount };
}

/** Photos the form can still add */
export function remainingPhotoSlots(photos) {
  return Math.max(0, MAX_RENTAL_PHOTOS - (Array.isArray(photos) ? photos.length : 0));
}

/** Uploaded photo URLs in order (photos still uploading or failed are left out) */
export function uploadedPhotoUrls(photos) {
  return (Array.isArray(photos) ? photos : []).filter((p) => p?.status === 'done' && typeof p.url === 'string').map((p) => p.url);
}

/** What a draft saved on the phone holds */
export function buildDraftSnapshot({ draft, photos, securityDeposit, availableFrom, availableUntil }, now = new Date()) {
  return {
    version: DRAFT_VERSION,
    savedAt: now.toISOString(),
    draft: {
      ...draft,
      assets: (draft?.assets ?? []).map(({ assetIdentifier = '', notes = '' }) => ({ assetIdentifier, notes })),
    },
    photos: uploadedPhotoUrls(photos),
    securityDeposit: typeof securityDeposit === 'string' ? securityDeposit : '',
    availableFrom: fromDateKey(availableFrom) ? availableFrom : null,
    availableUntil: fromDateKey(availableUntil) ? availableUntil : null,
  };
}

/** A saved draft read back from the phone, or null when it is missing or not a draft of this version */
export function parseDraftSnapshot(text) {
  let data;
  try {
    data = typeof text === 'string' ? JSON.parse(text) : null;
  } catch {
    return null;
  }
  if (!data || data.version !== DRAFT_VERSION || typeof data.draft !== 'object' || data.draft === null) return null;
  const photos = (Array.isArray(data.photos) ? data.photos : []).filter((u) => typeof u === 'string').slice(0, MAX_RENTAL_PHOTOS);
  const assets = (Array.isArray(data.draft.assets) ? data.draft.assets : []).map((a) => ({
    assetIdentifier: typeof a?.assetIdentifier === 'string' ? a.assetIdentifier : '',
    notes: typeof a?.notes === 'string' ? a.notes : '',
  }));
  const from = fromDateKey(data.availableFrom) ? data.availableFrom : null;
  const until = fromDateKey(data.availableUntil) ? data.availableUntil : null;
  return {
    savedAt: typeof data.savedAt === 'string' ? data.savedAt : null,
    draft: { ...data.draft, assets },
    photos,
    securityDeposit: typeof data.securityDeposit === 'string' && MONEY_PATTERN.test(data.securityDeposit) ? data.securityDeposit : '',
    availableFrom: from && until ? from : null,
    availableUntil: from && until ? until : null,
  };
}

// Same limits as the backend: the range starts within a year and lasts at most two years
const AVAILABILITY_MAX_DAYS_AHEAD = 366;
const AVAILABILITY_MAX_SPAN_DAYS = 730;
const DAY_MS = 24 * 60 * 60 * 1000;
const dayNumber = (date) => Math.round(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS);

/** Problem with an availability range picked as local days, or null */
export function validateAvailabilityRange(startDate, endDate, now = new Date()) {
  const from = dayNumber(startDate);
  const until = dayNumber(endDate);
  const today = dayNumber(now);
  if (from < today) return 'The available dates cannot start in the past.';
  if (until < from) return 'The last available day must be on or after the first.';
  if (from - today > AVAILABILITY_MAX_DAYS_AHEAD) return 'The available dates must start within the next year.';
  if (until - from > AVAILABILITY_MAX_SPAN_DAYS) return 'Choose a range of at most two years.';
  return null;
}

/** "Security deposit: LKR 5,000" for a details response's securityDeposit, or null when there is none */
export function formatSecurityDeposit(value) {
  const amount = Number(value);
  if (value === null || value === undefined || value === '' || !Number.isFinite(amount) || amount <= 0) return null;
  const text = amount.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(amount) ? 0 : 2, maximumFractionDigits: 2 });
  return `Security deposit: LKR ${text}`;
}
