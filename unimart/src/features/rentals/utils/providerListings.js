// The provider's "My Rentals" list: status of each listing, tabs with counts and the card wording.

export const MY_RENTAL_TABS = [
  { key: 'ALL', label: 'All' },
  { key: 'AVAILABLE', label: 'Available' },
  { key: 'BOOKED', label: 'Booked' },
  { key: 'PAUSED', label: 'Paused' },
];

export const LISTING_STATUS_STYLES = {
  AVAILABLE: { label: 'Available', background: '#10B981', color: '#0F172A' },
  BOOKED: { label: 'Booked', background: '#F59E0B', color: '#0F172A' },
  PAUSED: { label: 'Paused', background: '#64748B', color: '#FFFFFF' },
  UNAVAILABLE: { label: 'No units free', background: '#E2E8F0', color: '#334155' },
};

const PERIOD_WORDS = { HOURLY: 'hour', DAILY: 'day', WEEKLY: 'week', MONTHLY: 'month' };

/**
 * PAUSED: the listing is inactive or suspended.
 * BOOKED: the owner marked the listing booked, every usable unit is out on rent (status RENTED), or the listing has at most one available unit and
 *   an accepted booking covers this moment (bookings do not change a unit's status, so that unit is the one out).
 * AVAILABLE: at least one unit is available.
 * UNAVAILABLE: no unit can be rented (in maintenance or retired), shown under "All" only.
 */
export function getListingStatus(listing) {
  if (listing?.status === 'BOOKED') return 'BOOKED';
  if (!listing || listing.status !== 'ACTIVE') return 'PAUSED';
  const assets = Array.isArray(listing.assets) ? listing.assets : [];
  const available = assets.filter((asset) => asset?.status === 'AVAILABLE').length;
  const rented = assets.filter((asset) => asset?.status === 'RENTED').length;
  if (listing.bookedNow === true && available <= 1) return 'BOOKED';
  if (available > 0) return 'AVAILABLE';
  if (rented > 0 || listing.bookedNow === true) return 'BOOKED';
  return 'UNAVAILABLE';
}

export function countListingsByTab(listings) {
  const counts = { ALL: 0, AVAILABLE: 0, BOOKED: 0, PAUSED: 0 };
  for (const listing of Array.isArray(listings) ? listings : []) {
    counts.ALL += 1;
    const status = getListingStatus(listing);
    if (status in counts) counts[status] += 1;
  }
  return counts;
}

/** Oldest listing first (as in the design), by creation time and then id */
export function sortListingsOldestFirst(listings) {
  const time = (listing) => {
    const value = Date.parse(listing?.createdAt);
    return Number.isFinite(value) ? value : Number.POSITIVE_INFINITY;
  };
  return [...(Array.isArray(listings) ? listings : [])].sort((a, b) => time(a) - time(b) || (a?.id ?? 0) - (b?.id ?? 0));
}

export function filterListingsByTab(listings, tab) {
  const list = sortListingsOldestFirst(listings);
  if (!tab || tab === 'ALL') return list;
  return list.filter((listing) => getListingStatus(listing) === tab);
}

/** "LKR 2,500/day" */
export function formatListingPrice(listing) {
  const amount = Number(listing?.rentalPrice);
  const value = Number.isFinite(amount) ? Math.round(amount).toLocaleString('en-US') : '0';
  const period = PERIOD_WORDS[listing?.rentalPeriod] ?? 'day';
  return `LKR ${value}/${period}`;
}

/** "0 rentals", "1 rental", "9 rentals" */
export function formatRentalCount(count) {
  const n = Number.isInteger(count) && count > 0 ? count : 0;
  return `${n} ${n === 1 ? 'rental' : 'rentals'}`;
}
