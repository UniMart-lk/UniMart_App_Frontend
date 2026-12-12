// TEMPORARY MOCK DATA for the provider availability calendar (UNI-306 frontend Task 1).
// Returns the same shape as the backend calendar API, GET /api/rentals/listings/:id/availability, so the screen can
// switch to the real request later by replacing getMockAvailabilityCalendar with a service call.
// Delete this file once the calendar is connected to the backend.

import { buildMonthCells, dayStatusFromCounts } from '../utils/availabilityCalendar';

// Three demo bikes under one listing
const MOCK_ASSETS = [
  { id: 1, assetIdentifier: 'Bike 01', status: 'AVAILABLE' },
  { id: 2, assetIdentifier: 'Bike 02', status: 'AVAILABLE' },
  { id: 3, assetIdentifier: 'Bike 03', status: 'AVAILABLE' },
];

// What happens to each bike on a given day of ANY month (by day number), so every month shows every status:
// booked: asset ids held by bookings; blackout: asset ids in a blackout period
const MOCK_PATTERN = {
  5: { booked: [1, 2, 3] }, // BOOKED
  6: { booked: [1, 2, 3] },
  10: { booked: [1] }, // PARTIALLY_AVAILABLE
  11: { booked: [1] },
  15: { blackout: [1, 2, 3] }, // BLACKOUT
  16: { blackout: [2] }, // PARTIALLY_AVAILABLE
  17: { blackout: [2] },
  20: { booked: [1], blackout: [2, 3] }, // UNAVAILABLE (mixed reasons)
  24: { booked: [3], blackout: [2] }, // PARTIALLY_AVAILABLE
  25: { booked: [3], blackout: [2] },
  28: { booked: [1, 2, 3] }, // BOOKED
};

/**
 * A mock calendar for any month, shaped like the backend response's `data`
 * @param {{ listingId: number|null, year: number, month: number }} params - month is 1-12
 */
export function getMockAvailabilityCalendar({ listingId, year, month }) {
  const totalAssets = MOCK_ASSETS.length;
  const days = buildMonthCells(year, month)
    .filter(Boolean)
    .map(({ day, dateKey }) => {
      const { booked = [], blackout = [] } = MOCK_PATTERN[day] ?? {};
      // A booked asset counts once, as booked (the backend rule)
      const blackoutOnly = blackout.filter((id) => !booked.includes(id));
      const counts = {
        totalAssets,
        availableAssets: totalAssets - booked.length - blackoutOnly.length,
        bookedAssets: booked.length,
        blackoutAssets: blackoutOnly.length,
        statusUnavailableAssets: 0,
      };
      return {
        date: dateKey,
        status: dayStatusFromCounts(counts),
        ...counts,
        assetStatusCounts: { RENTED: 0, MAINTENANCE: 0, RETIRED: 0 },
        bookedAssetIds: booked,
        blackoutAssetIds: blackoutOnly,
      };
    });

  return {
    listingId,
    month,
    year,
    timeZone: 'UTC',
    unitTracking: 'ASSETS',
    totalAssets,
    assets: MOCK_ASSETS,
    days,
    bookings: [],
    blackouts: [],
  };
}
