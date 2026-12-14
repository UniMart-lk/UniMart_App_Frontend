// Helpers for the provider's "Booking Requests" screen: booking requests made by renters on the
// logged-in provider's rental listings (GET /api/bookings/provider).

export const PROVIDER_REQUEST_TABS = [
  { key: 'PENDING', label: 'Pending', summary: 'pending' },
  { key: 'ACCEPTED', label: 'Accepted', summary: 'accepted' },
  { key: 'REJECTED', label: 'Rejected', summary: 'rejected' },
  { key: 'COMPLETED', label: 'Completed', summary: 'completed' },
  { key: 'CANCELLED', label: 'Cancelled', summary: 'cancelled' },
];

export const REQUEST_SORT_OPTIONS = [
  { key: 'recent', label: 'Recent' },
  { key: 'oldest', label: 'Oldest' },
  { key: 'startDate', label: 'Start Date' },
];

function toDate(value) {
  if (value === null || value === undefined || value === '') return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** "just now", "5m ago", "2h ago", "1d ago", "3w ago", or a date for anything older than about two months */
export function formatRequestedAgo(value, now = new Date()) {
  const date = toDate(value);
  if (!date) return '';
  const minutes = Math.floor((now.getTime() - date.getTime()) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  if (days < 60) return `${Math.floor(days / 7)}w ago`;
  return `on ${date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`;
}

/** "May 5 – May 7, 2026"; the year is shown on both sides only when the range crosses a year */
export function formatRequestDateRange(startValue, endValue) {
  const start = toDate(startValue);
  const end = toDate(endValue);
  if (!start || !end) return '';
  const monthDay = (date) => date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  if (start.getFullYear() !== end.getFullYear()) {
    return `${monthDay(start)}, ${start.getFullYear()} – ${monthDay(end)}, ${end.getFullYear()}`;
  }
  return `${monthDay(start)} – ${monthDay(end)}, ${end.getFullYear()}`;
}

/** "LKR 7,500" (two decimals only when needed), or '' */
export function formatRequestTotal(amount) {
  const value = Number(amount);
  if (amount === null || amount === undefined || amount === '' || !Number.isFinite(value)) return '';
  const whole = Number.isInteger(value);
  return `LKR ${value.toLocaleString('en-US', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 })}`;
}

function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

/** The fields the screen shows for one booking from GET /api/bookings/provider, or null if unusable */
export function toProviderRequestItem(booking) {
  if (!booking || typeof booking !== 'object' || booking.id === null || booking.id === undefined) return null;
  const listing = booking.rentalListing || {};
  const renter = booking.renter || {};
  return {
    id: booking.id,
    reference: text(booking.bookingNumber) ? `#${text(booking.bookingNumber)}` : '',
    status: text(booking.status).toUpperCase(),
    renterName: text(renter.fullName) || 'UniMart user',
    renterAvatar: text(renter.avatar) || null,
    renterUniversity: text(renter.university) || null,
    renterFaculty: text(renter.faculty) || null,
    renterPhone: text(renter.contactNumber) || null,
    // Only university students fill in a university, so it marks a student renter.
    isStudent: Boolean(text(renter.university)),
    listingId: listing.id ?? null,
    listingTitle: text(listing.title) || 'Rental item',
    listingImage: text(listing.primaryImageUrl) || null,
    pickupLocationName: text(listing.pickupLocationName) || null,
    unitName: text(booking.rentalAsset?.assetIdentifier) || null,
    startDate: booking.startDate ?? null,
    endDate: booking.endDate ?? null,
    requestedAt: booking.createdAt ?? null,
    total: Number.isFinite(Number(booking.totalPrice)) ? Number(booking.totalPrice) : null,
    // The backend stores a rejection or cancellation reason in cancellationReason.
    reason: text(booking.cancellationReason) || null,
  };
}

/** Number of requests in each tab, keyed by status */
export function countProviderRequests(items) {
  const counts = Object.fromEntries(PROVIDER_REQUEST_TABS.map((tab) => [tab.key, 0]));
  for (const item of items) {
    if (item.status in counts) counts[item.status] += 1;
  }
  return counts;
}

/** The distinct listings that have requests, for the listing filter: [{ id, title }] by title */
export function getRequestListings(items) {
  const byId = new Map();
  for (const item of items) {
    if (item.listingId !== null && !byId.has(item.listingId)) {
      byId.set(item.listingId, { id: item.listingId, title: item.listingTitle });
    }
  }
  return [...byId.values()].sort((a, b) => a.title.localeCompare(b.title));
}

function time(value) {
  const date = toDate(value);
  return date ? date.getTime() : 0;
}

/** Requests in one status (and optionally one listing), in the chosen order */
export function selectProviderRequests(items, { status, listingId = null, sort = 'recent' }) {
  const selected = items.filter(
    (item) => item.status === status && (listingId === null || item.listingId === listingId),
  );
  const byId = (a, b) => Number(b.id) - Number(a.id);
  if (sort === 'oldest') {
    return selected.sort((a, b) => time(a.requestedAt) - time(b.requestedAt) || -byId(a, b));
  }
  if (sort === 'startDate') {
    return selected.sort((a, b) => time(a.startDate) - time(b.startDate) || byId(a, b));
  }
  return selected.sort((a, b) => time(b.requestedAt) - time(a.requestedAt) || byId(a, b));
}
