// Helpers for Rental Home search (UNI-305): filter options, search dates and availability wording.
// Option values are the backend's enum values (GET /api/rentals/search validates them).

export const RENTAL_TYPE_TABS = [
  { value: null, label: 'All' },
  { value: 'VEHICLE', label: 'Vehicles' },
  { value: 'EQUIPMENT', label: 'Equipment' },
  { value: 'OTHER', label: 'Other' },
];

export const VEHICLE_TYPE_OPTIONS = [
  { value: 'MOTORCYCLE', label: 'Motorcycles' },
  { value: 'CAR', label: 'Cars' },
  { value: 'THREE_WHEELER', label: 'Three-Wheelers' },
  { value: 'BICYCLE', label: 'Bicycles' },
];

export const EQUIPMENT_TYPE_OPTIONS = [
  { value: 'CAMPING', label: 'Camping' },
  { value: 'SPORTS', label: 'Sports' },
  { value: 'EVENT', label: 'Event' },
  { value: 'ACADEMIC', label: 'Academic' },
  { value: 'OTHER', label: 'Other' },
];

// Sort choices shown to the renter, as backend sortBy / order values.
// "Nearest" (distance) needs the renter's location, read only when it is chosen (utils/deviceLocation.js).
export const SORT_OPTIONS = [
  { key: 'relevance', label: 'Relevance', sortBy: 'relevance' },
  { key: 'price_asc', label: 'Price: Low to High', sortBy: 'price', order: 'asc' },
  { key: 'price_desc', label: 'Price: High to Low', sortBy: 'price', order: 'desc' },
  { key: 'rating', label: 'Top Rated', sortBy: 'rating' },
  { key: 'availability', label: 'Most Available', sortBy: 'availability' },
  { key: 'nearest', label: 'Nearest', sortBy: 'distance', needsLocation: true },
];
export const DEFAULT_SORT_KEY = 'relevance';

// Same limits as the backend: keyword up to 100 characters, prices Decimal(10, 2)
export const KEYWORD_MAX_LENGTH = 100;
export const MAX_PRICE = 99999999.99;

// Search filters with nothing selected; the screen keeps one of these and sends it with searchRentals
export const EMPTY_SEARCH_FILTERS = {
  favoritesOnly: false,
  q: '',
  type: null,
  categoryId: null,
  vehicleType: null,
  equipmentType: null,
  minPrice: '',
  maxPrice: '',
  minRating: 0,
  startDate: null,
  endDate: null,
};

/**
 * The list screen's search, passed to Rentals Near You as a JSON route parameter, read back into search filters.
 * Unknown keys and values of the wrong type are dropped, so a hand-edited link can only narrow the search.
 * @param {string|string[]|undefined} raw - route parameter (Expo Router gives an array for a repeated parameter)
 * @returns {object} EMPTY_SEARCH_FILTERS with the valid values, plus latitude/longitude when both are valid
 */
export function parseSearchFilters(raw) {
  const filters = { ...EMPTY_SEARCH_FILTERS };
  let parsed;
  try {
    parsed = JSON.parse(Array.isArray(raw) ? raw[0] : raw);
  } catch {
    return filters;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return filters;

  const text = (value) => (typeof value === 'string' ? value : '');
  const option = (value) => (typeof value === 'string' && value !== '' ? value : null);
  const date = (value) => {
    const day = typeof value === 'string' ? new Date(value) : null;
    return day && !Number.isNaN(day.getTime()) ? day : null;
  };

  filters.q = text(parsed.q).slice(0, KEYWORD_MAX_LENGTH);
  filters.type = option(parsed.type);
  filters.favoritesOnly = parsed.favoritesOnly === true;
  filters.vehicleType = option(parsed.vehicleType);
  filters.equipmentType = option(parsed.equipmentType);
  filters.categoryId = Number.isInteger(parsed.categoryId) ? parsed.categoryId : null;
  filters.minPrice = text(parsed.minPrice);
  filters.maxPrice = text(parsed.maxPrice);
  filters.minRating = Number.isFinite(parsed.minRating) ? parsed.minRating : 0;
  // Dates only as a pair, as the search sends them
  const startDate = date(parsed.startDate);
  const endDate = date(parsed.endDate);
  if (startDate && endDate) {
    filters.startDate = startDate;
    filters.endDate = endDate;
  }
  const { latitude, longitude } = parsed;
  if (
    Number.isFinite(latitude) && Number.isFinite(longitude) &&
    Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180
  ) {
    filters.latitude = latitude;
    filters.longitude = longitude;
  }
  return filters;
}

const pad = (value) => String(value).padStart(2, '0');

/**
 * ISO 8601 date-time in the device's time zone, e.g. 2030-06-16T09:00:00+05:30
 * (the same instant toISOString() gives, written with the local offset)
 * @param {Date} date
 * @returns {string|null} null for a missing or invalid date
 */
export function toLocalIsoString(date) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
    return null;
  }
  const offsetMinutes = -date.getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMinutes);
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}` +
    `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`
  );
}

/**
 * A search period from calendar days and a pickup time, built like BookRentalModal builds a booking
 * (local date + pickup time); the period ends at the same time on the end day
 * @param {Date} startDay - any time on the start day
 * @param {Date} endDay - any time on the end day
 * @param {{ hour: number, minute: number }} time
 * @returns {{ startDate: Date, endDate: Date }}
 */
export function buildSearchPeriod(startDay, endDay, time) {
  const at = (day) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), time.hour, time.minute, 0, 0);
  return { startDate: at(startDay), endDate: at(endDay) };
}

/**
 * First problem with a search period, or null. Mirrors the backend rules: both dates together, end after start,
 * start at most 5 minutes in the past (booking creation's grace period), at most 365 days long.
 * @param {Date|null} startDate
 * @param {Date|null} endDate
 * @param {Date} [now]
 * @returns {string|null}
 */
export function validateSearchPeriod(startDate, endDate, now = new Date()) {
  if (!startDate && !endDate) return null;
  if (!startDate || !endDate) return 'Choose both a start and an end date.';
  if (endDate.getTime() <= startDate.getTime()) return 'The end date must be after the start date.';
  if (startDate.getTime() < now.getTime() - 5 * 60 * 1000) return 'The start time has already passed.';
  if (endDate.getTime() - startDate.getTime() > 365 * 24 * 60 * 60 * 1000) return 'The rental period can be at most 365 days.';
  return null;
}

/**
 * First problem with a price range, or null (prices are typed text; empty means no limit)
 * @returns {string|null}
 */
export function validatePriceRange(minPrice, maxPrice) {
  const parse = (text) => (text === '' || text === null || text === undefined ? null : Number(text));
  const min = parse(minPrice);
  const max = parse(maxPrice);
  for (const value of [min, max]) {
    if (value !== null && (!Number.isFinite(value) || value < 0 || value > MAX_PRICE)) {
      return 'Enter prices between 0 and 99,999,999.99.';
    }
  }
  if (min !== null && max !== null && min > max) return 'Minimum price cannot be more than the maximum price.';
  return null;
}

/**
 * Number of filters set in the filter sheet (category, price, rating), shown as a dot on the filter icon.
 * The type tabs, type chips and dates have their own visible controls.
 */
export function countActiveFilters(filters) {
  let count = 0;
  if (filters.categoryId) count++;
  if (filters.minPrice !== '' || filters.maxPrice !== '') count++;
  if (filters.minRating > 0) count++;
  return count;
}

/**
 * Availability of a search result, based on what the backend actually checked:
 * - REQUESTED_DATES: free units for the requested period. No free unit means every unit is booked (or blocked)
 *   for those dates, shown as "Booked".
 * - CURRENT_STATUS: no dates were searched, only the units' current status (bookings are not checked), so a listing
 *   with no unit in service is "Unavailable", never "Booked"; never claims availability for dates.
 * unitTracking LISTING means the listing is a single unit without asset records.
 * @param {object} search - result.search from GET /api/rentals/search
 * @returns {{ label: string, detail: string|null, text: string, a11y: string, tone: 'good'|'none' }|null}
 *   label is the status ("Available", "Booked", "Unavailable"), detail the unit count shown after it, text both
 *   together and a11y a fuller description for screen readers; null when there is nothing honest to say
 */
export function describeSearchAvailability(search) {
  if (!search || typeof search !== 'object') return null;
  const available = Number.isInteger(search.availableAssets) ? search.availableAssets : null;
  const total = Number.isInteger(search.totalAssets) ? search.totalAssets : null;
  const result = (label, detail, a11y, tone) => ({ label, detail, text: detail ? `${label} · ${detail}` : label, a11y, tone });

  if (search.availabilityBasis === 'BOOKED') return result('Booked', null, 'Booked', 'none');

  if (search.availabilityBasis === 'REQUESTED_DATES') {
    if (search.unitTracking === 'LISTING') return result('Available', null, 'Available for your dates', 'good');
    if (available === null || total === null) return null;
    return available > 0
      ? result('Available', `${available} of ${total} units`, `Available for your dates, ${available} of ${total} units free`, 'good')
      : result('Booked', null, 'Booked for your dates', 'none');
  }

  if (search.availabilityBasis === 'CURRENT_STATUS') {
    // A single-unit listing has no unit status to report
    if (search.unitTracking === 'LISTING' || available === null || total === null) return null;
    return available > 0
      ? result('Available', `${available} of ${total} units`, `Available, ${available} of ${total} units in service`, 'good')
      : result('Unavailable', null, 'Unavailable, no units in service', 'none');
  }

  return null;
}

/**
 * Short label for a chosen search period, e.g. "16 Jun, 9:00 AM – 18 Jun"
 */
export function formatSearchPeriod(startDate, endDate) {
  if (!startDate || !endDate) return null;
  const day = (date) => date.toLocaleDateString('en-US', { day: 'numeric', month: 'short' });
  const time = startDate.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  return `${day(startDate)}, ${time} – ${day(endDate)}`;
}
