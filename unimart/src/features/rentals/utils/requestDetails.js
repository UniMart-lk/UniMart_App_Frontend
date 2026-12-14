// Helpers for the renter's "Request details" screen (one booking from GET /api/bookings/:id).
import { formatRupees, toLocalDateKey } from './rentalRequests';

const PERIOD_UNITS = { HOURLY: 'hour', DAILY: 'day', WEEKLY: 'week', MONTHLY: 'month' };

function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

/** "Rs. 2,200 / day", or just the amount when the period is unknown */
export function formatRatePerPeriod(price, period) {
  const amount = formatRupees(price);
  if (!amount) return '';
  const unit = PERIOD_UNITS[text(period).toUpperCase()];
  return unit ? `${amount} / ${unit}` : amount;
}

/** The fields the screen shows for one booking, or null if it is unusable */
export function toRequestDetails(booking) {
  if (!booking || typeof booking !== 'object' || booking.id === undefined || booking.id === null) return null;
  const listing = booking.rentalListing || {};
  const provider = listing.provider || {};
  const bookingNumber = text(booking.bookingNumber);
  return {
    id: booking.id,
    reference: `#${bookingNumber || booking.id}`,
    status: text(booking.status).toUpperCase(),
    listingId: listing.id ?? booking.rentalListingId ?? null,
    title: text(listing.title) || 'Rental item',
    imageUrl: text(listing.primaryImageUrl) || null,
    pickupLocationName: text(listing.pickupLocationName) || null,
    rate: formatRatePerPeriod(listing.rentalPrice, listing.rentalPeriod),
    startKey: toLocalDateKey(booking.startDate),
    endKey: toLocalDateKey(booking.endDate),
    total: formatRupees(booking.totalPrice),
    reason: text(booking.cancellationReason) || null,
    providerName: text(provider.displayName) || text(provider.fullName) || 'the provider',
    providerPhone: text(provider.contactNumber) || null,
    providerEmail: text(provider.email) || null,
  };
}

/**
 * The progress steps for a request, each { key, title, subtitle, state }, where state is
 * 'done' (ticked), 'current' (ringed dot), 'upcoming' (grey) or 'failed' (red cross).
 * @param {ReturnType<typeof toRequestDetails>} request
 * @param {string} todayKey YYYY-MM-DD in the device's time zone
 */
export function getRequestTimeline(request, todayKey) {
  const sent = {
    key: 'sent',
    title: 'Request sent',
    subtitle: 'The provider has received your request.',
    state: 'done',
  };
  const meet = request.startKey ? `on ${request.startKey}` : 'on your start date';
  const reasonLine = (fallback) => (request.reason ? `Reason: ${request.reason}` : fallback);

  switch (request.status) {
    case 'PENDING':
      return [
        sent,
        {
          key: 'review',
          title: 'Waiting for provider',
          subtitle: 'The provider will approve or reject your request.',
          state: 'current',
        },
        { key: 'pickup', title: 'Pickup', subtitle: `Meet the provider ${meet} once approved.`, state: 'upcoming' },
      ];
    case 'ACCEPTED': {
      const pickedUp = Boolean(request.startKey) && request.startKey <= todayKey;
      return [
        sent,
        { key: 'approved', title: 'Approved by provider', subtitle: 'Your rental is confirmed.', state: 'done' },
        {
          key: 'pickup',
          title: 'Pickup',
          subtitle: pickedUp ? `Your rental started ${meet}.` : `Meet the provider ${meet}.`,
          state: pickedUp ? 'done' : 'current',
        },
      ];
    }
    case 'COMPLETED':
      return [
        sent,
        { key: 'approved', title: 'Approved by provider', subtitle: 'Your rental was confirmed.', state: 'done' },
        { key: 'pickup', title: 'Pickup', subtitle: `Picked up ${meet}.`, state: 'done' },
        { key: 'completed', title: 'Completed', subtitle: 'The rental has been returned.', state: 'done' },
      ];
    case 'REJECTED':
      return [
        sent,
        {
          key: 'rejected',
          title: 'Rejected by provider',
          subtitle: reasonLine('The provider could not accept this request.'),
          state: 'failed',
        },
      ];
    case 'CANCELLED':
      return [
        sent,
        { key: 'cancelled', title: 'Cancelled', subtitle: reasonLine('This request was cancelled.'), state: 'failed' },
      ];
    default:
      return [sent];
  }
}
