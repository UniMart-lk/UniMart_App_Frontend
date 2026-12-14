// Helpers for "My Requests": the renter's rental booking requests from GET /api/bookings/my-bookings.
// Booking statuses (Prisma BookingStatus): PENDING, ACCEPTED, REJECTED, CANCELLED, COMPLETED.

/** Tabs in display order; `statuses` lists the booking statuses each tab shows (All shows every request) */
export const REQUEST_TABS = [
  { key: 'ALL', label: 'All', statuses: null },
  { key: 'PENDING', label: 'Pending', statuses: ['PENDING'] },
  { key: 'APPROVED', label: 'Approved', statuses: ['ACCEPTED'] },
  { key: 'REJECTED', label: 'Rejected', statuses: ['REJECTED'] },
  { key: 'COMPLETED', label: 'Completed', statuses: ['COMPLETED'] },
  { key: 'CANCELLED', label: 'Cancelled', statuses: ['CANCELLED'] },
];

/** Badge text and colours per booking status; unknown statuses get a neutral badge with the raw text */
export const REQUEST_STATUS_BADGES = {
  PENDING: { label: 'Pending', background: '#F59E0B', color: '#1F2937' },
  ACCEPTED: { label: 'Approved', background: '#10B981', color: '#052E16' },
  REJECTED: { label: 'Rejected', background: '#EF4444', color: '#FFFFFF' },
  COMPLETED: { label: 'Completed', background: '#2563EB', color: '#FFFFFF' },
  CANCELLED: { label: 'Cancelled', background: '#94A3B8', color: '#FFFFFF' },
};

export function getRequestStatusBadge(status) {
  const key = typeof status === 'string' ? status.toUpperCase() : '';
  return REQUEST_STATUS_BADGES[key] ?? { label: key ? key.charAt(0) + key.slice(1).toLowerCase() : 'Unknown', background: '#E2E8F0', color: '#334155' };
}

const pad = (value) => String(value).padStart(2, '0');

/** "2026-10-04" in the device's time zone, or '' for an invalid date */
export function toLocalDateKey(value) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** "Rs. 4,400" (two decimals only when needed), or '' */
export function formatRupees(amount) {
  const value = Number(amount);
  if (amount === null || amount === undefined || amount === '' || !Number.isFinite(value)) return '';
  const whole = Number.isInteger(value);
  return `Rs. ${value.toLocaleString('en-US', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 })}`;
}

/**
 * A booking from the API, reduced to what a request card shows. Returns null for an entry without an id.
 * @param {object} booking - one item of data.bookings
 */
export function toRequestItem(booking) {
  if (!booking || (typeof booking.id !== 'number' && typeof booking.id !== 'string')) return null;
  const listing = booking.rentalListing ?? null;
  const reference = typeof booking.bookingNumber === 'string' && booking.bookingNumber.trim() ? booking.bookingNumber.trim() : String(booking.id);
  return {
    id: String(booking.id),
    reference: `#${reference}`,
    status: typeof booking.status === 'string' ? booking.status.toUpperCase() : '',
    title: (typeof listing?.title === 'string' && listing.title.trim()) || 'Rental item',
    rentalId: listing?.id ?? booking.rentalListingId ?? null,
    imageUrl: listing?.primaryImageUrl ?? null,
    startKey: toLocalDateKey(booking.startDate),
    endKey: toLocalDateKey(booking.endDate),
    total: formatRupees(booking.totalPrice),
  };
}

/** Requests shown under a tab */
export function filterRequests(requests, tabKey) {
  const tab = REQUEST_TABS.find((item) => item.key === tabKey);
  if (!tab || !tab.statuses) return requests;
  return requests.filter((request) => tab.statuses.includes(request.status));
}

/** { ALL: n, PENDING: n, ... } for the tab labels */
export function countRequestsByTab(requests) {
  return Object.fromEntries(REQUEST_TABS.map((tab) => [tab.key, filterRequests(requests, tab.key).length]));
}
