import { Platform } from 'react-native';
import { File } from 'expo-file-system';
import { apiRequest } from '../../../services/api';
import { getUser } from '../../../services/storage';

// A rental the app can show: an object with a usable id (list keys and map markers depend on it).
// null, numbers or an item without an id would crash the list or give every card the same key.
function isUsableRental(rental) {
  if (rental === null || typeof rental !== 'object' || Array.isArray(rental)) {
    return false;
  }

  const { id } = rental;
  return (typeof id === 'number' && Number.isFinite(id)) || (typeof id === 'string' && id.trim() !== '');
}

// The backend's cursor is a rental id, a positive whole number. Anything else would be rejected with 400
// on every next-page request, so it is treated as "no more pages".
function toNextCursor(value) {
  if (typeof value === 'number' && Number.isInteger(value) && value > 0) {
    return value;
  }
  if (typeof value === 'string' && /^\d+$/.test(value.trim()) && Number(value) > 0) {
    return Number(value);
  }
  return null;
}

// Rentals loaded by the feed, by id, so the details screen can show one without another request.
// Keyed by String(id), like the feed's list keys, so 5 and '5' are the same rental.
// Capped so a long scrolling session does not keep every rental in memory; the oldest are dropped first.
const loadedRentals = new Map();
let listingRevision = 0;
export const getListingRevision = () => listingRevision;

export async function setListingAvailability(id, available) {
  const response = await apiRequest(`${rentalPath(id)}/availability`, {
    method: 'PATCH',
    body: JSON.stringify({ available }),
  });
  const status = response?.data?.status;
  if (status !== (available ? 'ACTIVE' : 'BOOKED')) throw new Error('Unexpected listing status.');
  loadedRentals.delete(String(id));
  listingRevision++;
  return status;
}
const LOADED_RENTALS_LIMIT = 500;

function rememberRental(rental) {
  const key = String(rental.id).trim();
  // Re-inserting moves a refreshed rental to the newest end, so it is dropped last
  loadedRentals.delete(key);
  // The shared preview cache must never expose an owner's paused listing to another account.
  if (rental.status === 'INACTIVE') return;
  loadedRentals.set(key, rental);

  if (loadedRentals.size > LOADED_RENTALS_LIMIT) {
    loadedRentals.delete(loadedRentals.keys().next().value);
  }
}

/**
 * Read a rental id from a route param
 * Rental ids are positive whole numbers; anything else (missing, '', 'abc', '1.5', a repeated param
 * that arrives as an array) cannot be a real rental
 * @param {*} value - e.g. the id from useLocalSearchParams()
 * @returns {number|null} null when the value is not a valid rental id
 */
export function parseRentalId(value) {
  if (typeof value === 'number') {
    return Number.isInteger(value) && value > 0 ? value : null;
  }
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
    const id = Number(value);
    return Number.isSafeInteger(id) && id > 0 ? id : null;
  }
  return null;
}

/**
 * Find a rental already loaded in this session (by the feed, or by a details / create / update request)
 * Used to show something straight away; getRentalById fetches the current version from the backend.
 * @param {number|string} id
 * @returns {object|null} the feed item, or null when it has not been loaded
 */
export function getLoadedRental(id) {
  if (id === null || id === undefined) {
    return null;
  }
  return loadedRentals.get(String(id).trim()) ?? null;
}

/**
 * Fetch rental listings owned by the authenticated provider
 * GET /api/rentals/my-listings
 * @returns {Promise<Array>}
 */
export async function getMyRentalListings() {
  const response = await apiRequest('/rentals/my-listings', { method: 'GET' });
  if (!Array.isArray(response?.data)) {
    throw new Error('Invalid rental listings response from server.');
  }
  return response.data.filter(isUsableRental);
}

/**
 * Fetch one page of active rental listings for the feed
 * GET /api/rentals?limit=20&cursor=123
 * @param {object} [options]
 * @param {number} [options.limit=20] - Number of rentals per page (backend allows 1-50)
 * @param {number|null} [options.cursor] - nextCursor from the previous page
 * @returns {Promise<{ rentals: object[], nextCursor: number|null }>}
 */
export async function getRentalFeed({ limit = 20, cursor } = {}) {
  const params = [`limit=${encodeURIComponent(limit)}`];

  if (cursor !== undefined && cursor !== null) {
    params.push(`cursor=${encodeURIComponent(cursor)}`);
  }

  const response = await apiRequest(`/rentals?${params.join('&')}`, { method: 'GET' });

  const feed = response?.data;

  if (!feed || !Array.isArray(feed.rentals)) {
    throw new Error('Invalid rental feed response from server.');
  }

  const rentals = feed.rentals.filter(isUsableRental);
  if (rentals.length !== feed.rentals.length) {
    console.warn(`Skipped ${feed.rentals.length - rentals.length} malformed rental(s) in the feed response.`);
  }

  rentals.forEach(rememberRental);

  return {
    rentals,
    nextCursor: toNextCursor(feed.nextCursor),
  };
}

// ---------- single rental, listing management and inventory (backend rental routes) ----------

// HTTP statuses whose { status: 'error', message } body the backend writes for people to read
const READABLE_ERROR_STATUSES = [400, 403, 404, 409];

/**
 * A message that is safe to show for a failed rental request
 * Backend messages are only shown for statuses where the backend writes them for users (validation, ownership,
 * not found, conflicts); anything else (server errors, HTML error pages, network details) gets a plain message.
 * @param {Error & { status?: number, data?: object }} error - as thrown by apiRequest
 * @param {string} fallback - shown when there is no better message, e.g. 'Could not save the asset.'
 * @returns {string}
 */
export function getRentalErrorMessage(error, fallback) {
  const status = error?.status;
  const serverMessage =
    error?.data?.status === 'error' && typeof error.data.message === 'string' && error.data.message.trim()
      ? error.data.message.trim()
      : null;

  if (status === 0 || status === 408) {
    return "Can't reach the UniMart server. Check your connection and try again.";
  }
  if (status === 401) {
    return 'Your session has expired. Please log in again.';
  }
  if (status === 503) {
    return 'The rental service is temporarily unavailable. Please try again later.';
  }
  if (READABLE_ERROR_STATUSES.includes(status) && serverMessage) {
    return serverMessage;
  }
  if (status === 403) {
    return "You don't have permission to change this rental.";
  }
  if (status === 404) {
    return 'This rental could not be found.';
  }
  return fallback;
}

// The data object of a successful response, or an error when the response is not what the backend sends
function responseData(response, description) {
  const data = response?.data;
  if (data === null || typeof data !== 'object') {
    throw new Error(`Invalid ${description} response from server.`);
  }
  return data;
}

// A rental in the GET /api/rentals/:id shape; it is remembered so other screens can show it straight away
function toLoadedRental(data, description) {
  if (!isUsableRental(data)) {
    throw new Error(`Invalid ${description} response from server.`);
  }
  rememberRental(data);
  return data;
}

const rentalPath = (rentalId) => `/rentals/${encodeURIComponent(rentalId)}`;
const assetPath = (rentalId, assetId) => `${rentalPath(rentalId)}/assets/${encodeURIComponent(assetId)}`;

/**
 * The provider profile id of the logged-in user, or null (not logged in, or not a provider)
 * Only used to decide which management buttons to show; the backend checks ownership on every change.
 * @returns {Promise<number|null>}
 */
export async function getCurrentProviderId() {
  try {
    const user = await getUser();
    const id = user?.providerProfile?.id;
    return typeof id === 'number' && Number.isFinite(id) ? id : null;
  } catch {
    return null;
  }
}

/**
 * Active rental categories a listing can use
 * GET /api/categories?type=RENTAL&isActive=true
 * @returns {Promise<{ id: number, name: string, slug: string }[]>}
 */
export async function getRentalCategories() {
  const response = await apiRequest('/categories?type=RENTAL&isActive=true', { method: 'GET' });
  const categories = response?.data?.categories;
  if (!Array.isArray(categories)) {
    throw new Error('Invalid categories response from server.');
  }
  return categories
    .filter((category) => category && Number.isInteger(category.id) && typeof category.name === 'string')
    .map(({ id, name, slug }) => ({ id, name, slug }));
}

/**
 * One ACTIVE rental with its description, provider summary, vehicle/equipment details and every physical asset
 * GET /api/rentals/:id (public)
 * @param {number|string} rentalId
 * @returns {Promise<object>} the rental; a 404 error when it does not exist or is not active
 */
export async function getRentalById(rentalId) {
  const response = await apiRequest(rentalPath(rentalId), { method: 'GET' });
  return toLoadedRental(response?.data, 'rental');
}

/**
 * Create a listing with its vehicle details and physical assets (authenticated provider)
 * POST /api/rentals
 * @param {object} listing - { title, description, condition, rentalPrice, rentalPeriod, itemType, categoryId,
 *   vehicle: { vehicleType, makeModel, specifications, pickupLocationName, latitude, longitude },
 *   assets: [{ assetIdentifier, notes }] }
 * @returns {Promise<object>} the created rental, in the GET /api/rentals/:id shape
 */
export async function createRental(listing) {
  const response = await apiRequest('/rentals', { method: 'POST', body: JSON.stringify(listing) });
  return toLoadedRental(response?.data, 'create rental');
}

/**
 * What the Add Rental form can offer right now (the security deposit needs a server update first)
 * GET /api/rentals/form-options
 * @returns {Promise<{ maxPhotos: number, securityDepositAvailable: boolean }>}
 */
export async function getRentalFormOptions() {
  const response = await apiRequest('/rentals/form-options', { method: 'GET' });
  const data = response?.data ?? {};
  return {
    maxPhotos: Number.isInteger(data.maxPhotos) && data.maxPhotos > 0 ? data.maxPhotos : 5,
    securityDepositAvailable: data.securityDepositAvailable === true,
  };
}

/**
 * Upload one photo chosen with the image picker, for a new rental
 * POST /api/rentals/images (multipart, field "image")
 * @param {object} asset - an expo-image-picker asset
 * @returns {Promise<string>} the photo's public URL, to send in createRental's images
 */
export async function uploadRentalPhoto(asset) {
  const formData = new FormData();
  const fileName = asset?.fileName || `rental-photo-${Date.now()}.jpg`;

  if (Platform.OS === 'web') {
    let file = asset?.file;
    if (!file) {
      const imageResponse = await fetch(asset.uri);
      if (!imageResponse.ok) {
        throw new Error('Could not read the selected photo.');
      }
      file = await imageResponse.blob();
    }
    formData.append('image', file, fileName);
  } else {
    const imageFile = new File(asset.uri);
    formData.append('image', {
      name: fileName,
      type: asset.mimeType || 'image/jpeg',
      bytes: () => imageFile.bytes(),
    });
  }

  const response = await apiRequest('/rentals/images', { method: 'POST', body: formData, timeoutMs: 60000 });
  const imageUrl = response?.data?.imageUrl;
  if (typeof imageUrl !== 'string' || imageUrl === '') {
    throw new Error('Invalid photo upload response from server.');
  }
  return imageUrl;
}

/**
 * Change listing information (owner only); fields left out are unchanged
 * PATCH /api/rentals/:id
 * @param {number|string} rentalId
 * @param {object} changes - any of title, description, condition, rentalPrice, rentalPeriod, categoryId,
 *   vehicle: { vehicleType, makeModel, specifications }
 * @returns {Promise<object>} the updated rental, in the GET /api/rentals/:id shape
 */
export async function updateRental(rentalId, changes) {
  const response = await apiRequest(rentalPath(rentalId), { method: 'PATCH', body: JSON.stringify(changes) });
  listingRevision++;
  return toLoadedRental(response?.data, 'update rental');
}

/**
 * Change the pickup location (owner only); fields left out are unchanged
 * PATCH /api/rentals/:id/location
 * @param {number|string} rentalId
 * @param {{ pickupLocationName?: string, latitude?: number, longitude?: number }} location
 * @returns {Promise<object>} the updated rental, in the GET /api/rentals/:id shape
 */
export async function updateRentalLocation(rentalId, location) {
  const response = await apiRequest(`${rentalPath(rentalId)}/location`, {
    method: 'PATCH',
    body: JSON.stringify(location),
  });
  return toLoadedRental(response?.data, 'update pickup location');
}

/**
 * Add physical assets to a listing (owner only)
 * POST /api/rentals/:id/assets
 * @param {number|string} rentalId
 * @param {{ assetIdentifier: string, notes?: string|null, status?: string }[]} assets
 * @returns {Promise<object[]>} only the new assets
 */
export async function addRentalAssets(rentalId, assets) {
  const response = await apiRequest(`${rentalPath(rentalId)}/assets`, {
    method: 'POST',
    body: JSON.stringify({ assets }),
  });
  const data = responseData(response, 'add assets');
  if (!Array.isArray(data.assets)) {
    throw new Error('Invalid add assets response from server.');
  }
  return data.assets;
}

/**
 * Change an asset's identifier, status and/or notes (owner only)
 * PATCH /api/rentals/:id/assets/:assetId
 * @param {number|string} rentalId
 * @param {number|string} assetId
 * @param {{ assetIdentifier?: string, status?: string, notes?: string|null }} changes
 * @returns {Promise<object>} the updated asset
 */
export async function updateRentalAsset(rentalId, assetId, changes) {
  const response = await apiRequest(assetPath(rentalId, assetId), { method: 'PATCH', body: JSON.stringify(changes) });
  const data = responseData(response, 'update asset');
  if (!data.asset || typeof data.asset !== 'object') {
    throw new Error('Invalid update asset response from server.');
  }
  return data.asset;
}

/**
 * Delete an asset (owner only). The backend refuses (409) when the asset has bookings or is the listing's last asset.
 * DELETE /api/rentals/:id/assets/:assetId
 * @param {number|string} rentalId
 * @param {number|string} assetId
 * @returns {Promise<object>} the deleted asset
 */
export async function deleteRentalAsset(rentalId, assetId) {
  const response = await apiRequest(assetPath(rentalId, assetId), { method: 'DELETE' });
  const data = responseData(response, 'delete asset');
  return data.asset ?? null;
}

// ---------- rental search (UNI-305): GET /api/rentals/search ----------

const SEARCH_PAGE_SIZE = 20;

/**
 * Query string for GET /api/rentals/search from the screen's filters; only filters that are set are sent
 * @param {object} filters - see EMPTY_SEARCH_FILTERS in utils/rentalSearch
 *   q, type, categoryId, vehicleType, equipmentType, minPrice, maxPrice, minRating,
 *   startDate / endDate (ISO strings with a time zone), latitude / longitude
 * @param {{ sortBy?: string, order?: string, page?: number, limit?: number }} [options]
 * @returns {string} e.g. "q=Honda&type=VEHICLE&sortBy=rating&page=1&limit=20"
 */
export function buildRentalSearchQuery(filters = {}, { sortBy, order, page = 1, limit = SEARCH_PAGE_SIZE } = {}) {
  const params = [];
  const add = (name, value) => {
    if (value === null || value === undefined) return;
    const text = String(value).trim();
    if (text !== '') params.push(`${name}=${encodeURIComponent(text)}`);
  };

  add('q', filters.q);
  // A vehicle or equipment type already implies its listing type; sending both keeps them consistent
  const type = filters.vehicleType ? 'VEHICLE' : filters.equipmentType ? 'EQUIPMENT' : filters.type;
  add('type', type);
  if (type === 'VEHICLE') add('vehicleType', filters.vehicleType);
  if (type === 'EQUIPMENT') add('equipmentType', filters.equipmentType);
  add('categoryId', filters.categoryId);
  add('minPrice', filters.minPrice);
  add('maxPrice', filters.maxPrice);
  if (filters.minRating > 0) add('minRating', filters.minRating);
  // Dates and coordinates are only valid in pairs
  if (filters.startDate && filters.endDate) {
    add('startDate', filters.startDate);
    add('endDate', filters.endDate);
  }
  if (Number.isFinite(filters.latitude) && Number.isFinite(filters.longitude)) {
    add('latitude', filters.latitude);
    add('longitude', filters.longitude);
  }
  add('sortBy', sortBy);
  if (sortBy === 'price') add('order', order);
  add('page', page);
  add('limit', limit);
  return params.join('&');
}

/**
 * Search active rentals with filters, date availability and the backend's ranking
 * GET /api/rentals/search (public)
 * @returns {Promise<{ rentals: object[], pagination: { page, limit, total, totalPages, hasNextPage },
 *   dateRange: { startDate, endDate, startClampedToNow }|null, q: string|null, sortBy: string, order?: string }>}
 */
export async function searchRentals(filters, options) {
  const path = filters.favoritesOnly ? '/rentals/favorites/search' : '/rentals/search';
  const response = await apiRequest(`${path}?${buildRentalSearchQuery(filters, options)}`, { method: 'GET' });
  const data = response?.data;
  if (!data || !Array.isArray(data.rentals) || !data.pagination || typeof data.pagination !== 'object') {
    throw new Error('Invalid rental search response from server.');
  }

  const rentals = data.rentals.filter(isUsableRental);
  // Remembered so the details screen can show a result straight away (it then loads the full rental)
  rentals.forEach(rememberRental);

  const total = Number.isInteger(data.pagination.total) ? data.pagination.total : rentals.length;
  return {
    rentals,
    pagination: {
      page: Number.isInteger(data.pagination.page) ? data.pagination.page : 1,
      limit: Number.isInteger(data.pagination.limit) ? data.pagination.limit : SEARCH_PAGE_SIZE,
      total,
      totalPages: Number.isInteger(data.pagination.totalPages) ? data.pagination.totalPages : 1,
      hasNextPage: data.pagination.hasNextPage === true,
    },
    dateRange: data.dateRange ?? null,
    q: typeof data.q === 'string' ? data.q : null,
    sortBy: data.sortBy,
    order: data.order,
  };
}

// ---------- blackout dates (UNI-306): /api/rentals/listings/:id/blackout-dates ----------

const blackoutsPath = (listingId) => `/rentals/listings/${encodeURIComponent(listingId)}/blackout-dates`;

/**
 * A message that is safe to show for a failed blackout request (never raw server output)
 * @param {Error & { status?: number, data?: object }} error - as thrown by apiRequest
 * @returns {string}
 */
export function getBlackoutErrorMessage(error) {
  const status = error?.status;
  const serverMessage =
    error?.data?.status === 'error' && typeof error.data.message === 'string' ? error.data.message.trim() : '';

  if (status === 409) {
    return /booking/i.test(serverMessage)
      ? 'The selected asset already has a booking during these dates. Choose other dates or another asset.'
      : 'The selected asset already has a blackout period during these dates. Choose other dates or another asset.';
  }
  if (status === 400) {
    // Backend validation messages are written for users (e.g. "reason must be 255 characters or fewer.")
    return serverMessage ? `The selected dates or reason are invalid: ${serverMessage}` : 'The selected dates or reason are invalid.';
  }
  if (status === 401) return 'Your session has expired. Please log in again.';
  if (status === 403) return "You aren't allowed to block dates for this listing.";
  if (status === 404) return 'The listing or the selected asset could not be found. It may have been removed.';
  if (status === 0 || status === 408) return "Can't reach the UniMart server. Check your connection and try again.";
  return 'Something went wrong while saving. Please try again.';
}

/**
 * Block one asset of the provider's listing for a period (authenticated owner)
 * POST /api/rentals/listings/:id/blackout-dates
 * @param {number|string} listingId
 * @param {{ assetId: number, startDate: string, endDate: string, reason: string }} blackout
 *   startDate / endDate: ISO dates; the end is exclusive ([startDate, endDate))
 * @returns {Promise<object>} the created blackout { id, rentalAssetId, startDate, endDate, reason, createdAt, asset }
 */
export async function createBlackout(listingId, blackout) {
  const response = await apiRequest(blackoutsPath(listingId), { method: 'POST', body: JSON.stringify(blackout) });
  const created = response?.data?.blackout;
  if (!created || typeof created !== 'object' || created.id === undefined) {
    throw new Error('Invalid create blackout response from server.');
  }
  return created;
}

/**
 * Blackout periods of the provider's listing, oldest first (authenticated owner)
 * GET /api/rentals/listings/:id/blackout-dates?from&to&assetId
 * @param {number|string} listingId
 * @param {{ from?: string, to?: string, assetId?: number }} [filters]
 * @returns {Promise<object[]>}
 */
export async function listBlackouts(listingId, filters = {}) {
  const params = Object.entries(filters)
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .map(([name, value]) => `${name}=${encodeURIComponent(value)}`);
  const response = await apiRequest(`${blackoutsPath(listingId)}${params.length ? `?${params.join('&')}` : ''}`, { method: 'GET' });
  const blackouts = response?.data?.blackouts;
  if (!Array.isArray(blackouts)) {
    throw new Error('Invalid blackout list response from server.');
  }
  return blackouts;
}

/**
 * A message that is safe to show for a failed blackout delete (never raw server output)
 * @param {Error & { status?: number }} error - as thrown by apiRequest
 * @returns {string}
 */
export function getBlackoutDeleteErrorMessage(error) {
  const status = error?.status;
  if (status === 401) return 'Your session has expired. Please log in again.';
  if (status === 403) return "You aren't allowed to change blocked dates for this listing.";
  if (status === 404) return 'This blackout period could not be found. It may already have been removed.';
  if (status === 0 || status === 408) return "Can't reach the UniMart server. Check your connection and try again.";
  return "Couldn't remove the blackout period. Please try again.";
}

/**
 * Remove a blackout period of the provider's listing (authenticated owner)
 * DELETE /api/rentals/listings/:id/blackout-dates/:blackoutId
 * @param {number|string} listingId
 * @param {number|string} blackoutId
 * @returns {Promise<object|null>} the deleted blackout as returned by the backend
 */
export async function deleteBlackout(listingId, blackoutId) {
  const response = await apiRequest(`${blackoutsPath(listingId)}/${encodeURIComponent(blackoutId)}`, { method: 'DELETE' });
  return response?.data?.blackout ?? null;
}

// ---------- provider availability calendar (UNI-306): GET /api/rentals/listings/:id/availability ----------

/**
 * Monthly availability of the provider's listing, day by day (authenticated owner)
 * @param {number|string} listingId
 * @param {number} month - 1-12
 * @param {number} year
 * @param {string|null} [timeZone] - IANA zone for the calendar days (the device's); omitted: UTC days
 * @returns {Promise<object>} response.data: { listingId, month, year, timeZone, unitTracking, totalAssets, assets, days, ... }
 */
export async function getRentalAvailability(listingId, month, year, timeZone) {
  const params = [`month=${encodeURIComponent(month)}`, `year=${encodeURIComponent(year)}`];
  if (timeZone) params.push(`timeZone=${encodeURIComponent(timeZone)}`);
  const response = await apiRequest(`/rentals/listings/${encodeURIComponent(listingId)}/availability?${params.join('&')}`, {
    method: 'GET',
  });
  const data = response?.data;
  if (!data || typeof data !== 'object' || !Array.isArray(data.days)) {
    throw new Error('Invalid availability response from server.');
  }
  return data;
}

/**
 * Free units per day of an ACTIVE listing, for renters (no sign-in), shown on the rental details screen
 * GET /api/rentals/:id/availability?month&year&timeZone
 * @param {number|string} rentalId
 * @param {number} month - 1-12
 * @param {number} year
 * @param {string|null} [timeZone] - IANA zone for the calendar days (the device's); omitted: UTC days
 * @returns {Promise<object>} { listingId, month, year, timeZone, totalAssets, days: [{ date, available, availableAssets, totalAssets }] }
 */
export async function getRentalPublicAvailability(rentalId, month, year, timeZone) {
  const params = [`month=${encodeURIComponent(month)}`, `year=${encodeURIComponent(year)}`];
  if (timeZone) params.push(`timeZone=${encodeURIComponent(timeZone)}`);
  const response = await apiRequest(`${rentalPath(rentalId)}/availability?${params.join('&')}`, { method: 'GET' });
  const data = response?.data;
  if (!data || typeof data !== 'object' || !Array.isArray(data.days)) {
    throw new Error('Invalid availability response from server.');
  }
  return data;
}

/**
 * Published reviews of the listing's provider, newest first (no sign-in)
 * GET /api/rentals/:id/reviews?limit
 * @param {number|string} rentalId
 * @param {number} [limit] - 1-20, default 10 on the server
 * @returns {Promise<{ total: number, reviews: object[] }>}
 */
export async function getRentalReviews(rentalId, limit, offset = 0) {
  const query = [];
  if (limit) query.push('limit=' + encodeURIComponent(limit));
  if (offset) query.push('offset=' + encodeURIComponent(offset));
  const suffix = query.length ? '?' + query.join('&') : '';
  const response = await apiRequest(rentalPath(rentalId) + '/reviews' + suffix, { method: 'GET' });
  const data = response?.data;
  if (!data || typeof data !== 'object' || !Array.isArray(data.reviews)) {
    throw new Error('Invalid reviews response from server.');
  }
  return { total: Number.isInteger(data.total) ? data.total : data.reviews.length, reviews: data.reviews };
}

// Pages of 50 (the server's maximum); 10 pages cover 500 requests
const REQUESTS_PAGE_SIZE = 50;
const REQUESTS_MAX_PAGES = 10;

/**
 * The signed-in renter's booking requests, newest first, every page up to 500 (GET /api/bookings/my-bookings)
 * Read-only use of the booking module's endpoint.
 * @returns {Promise<{ bookings: object[], truncated: boolean }>} truncated is true when more than 500 exist
 */
export async function getMyRentalRequests() {
  const bookings = [];
  let cursor = null;
  for (let page = 0; page < REQUESTS_MAX_PAGES; page += 1) {
    const query = `limit=${REQUESTS_PAGE_SIZE}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
    const response = await apiRequest(`/bookings/my-bookings?${query}`, { method: 'GET' });
    const data = response?.data;
    if (!data || typeof data !== 'object' || !Array.isArray(data.bookings)) {
      throw new Error('Invalid bookings response from server.');
    }
    bookings.push(...data.bookings);
    cursor = data.nextCursor ?? null;
    if (!cursor) return { bookings, truncated: false };
  }
  return { bookings, truncated: true };
}

/**
 * Every rental booking request made on the logged-in provider's listings, newest first
 * GET /api/bookings/provider (pages of 50, up to 10 pages)
 * @returns {Promise<{ bookings: object[], truncated: boolean }>}
 */
export async function getProviderBookingRequests() {
  const bookings = [];
  let cursor = null;
  for (let page = 0; page < REQUESTS_MAX_PAGES; page += 1) {
    const query = `limit=${REQUESTS_PAGE_SIZE}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`;
    const response = await apiRequest(`/bookings/provider?${query}`, { method: 'GET' });
    const data = response?.data;
    if (!data || typeof data !== 'object' || !Array.isArray(data.bookings)) {
      throw new Error('Invalid bookings response from server.');
    }
    bookings.push(...data.bookings);
    cursor = data.nextCursor ?? null;
    if (!cursor) return { bookings, truncated: false };
  }
  return { bookings, truncated: true };
}

/**
 * Accept or reject a booking request on one of the provider's listings
 * PATCH /api/bookings/:id/status
 * @param {number} bookingId
 * @param {'ACCEPTED'|'REJECTED'|'PICKUP'|'COMPLETED'} status
 */
export async function respondToBookingRequest(bookingId, status) {
  if (!['ACCEPTED', 'REJECTED', 'PICKUP', 'COMPLETED'].includes(status)) {
    throw new Error('Invalid booking status.');
  }
  const response = await apiRequest(`/bookings/${encodeURIComponent(bookingId)}/status`, {
    method: 'PATCH',
    timeoutMs: 30000,
    body: JSON.stringify({ status }),
  });
  listingRevision++;
  return response?.data ?? null;
}

/**
 * One of the signed-in user's rental booking requests, with its listing and provider contact
 * GET /api/bookings/:id (the backend only returns it to the renter or the listing's provider)
 * @param {number|string} bookingId
 */
export async function getRentalRequest(bookingId) {
  const response = await apiRequest(`/bookings/${encodeURIComponent(bookingId)}`, { method: 'GET' });
  const booking = response?.data?.booking ?? response?.data;
  if (!booking || typeof booking !== 'object' || booking.id === undefined) {
    throw new Error('Invalid booking response from server.');
  }
  return booking;
}

/**
 * Opens (creating it the first time) the chat between a booking's renter and the listing's provider
 * POST /api/rentals/requests/:bookingId/conversation
 * @returns {Promise<{ conversationId: number, role: 'RENTER'|'PROVIDER', otherParticipant: object, booking: object, messages: object[] }>}
 */
const CHAT_OPEN_TIMEOUT_MS = 30000;

export async function openRentalConversation(bookingId) {
  // Opening runs several queries on the shared database, so it gets more time than the 12 s default
  const response = await apiRequest(`/rentals/requests/${encodeURIComponent(bookingId)}/conversation`, {
    method: 'POST',
    timeoutMs: CHAT_OPEN_TIMEOUT_MS,
  });
  const data = response?.data;
  if (!data || typeof data.conversationId !== 'number' || !Array.isArray(data.messages) || !data.booking) {
    throw new Error('Invalid conversation response from server.');
  }
  return data;
}

/**
 * Messages of a rental conversation, oldest first (also marks the ones sent to you as read)
 * GET /api/rentals/conversations/:id/messages
 */
export async function getRentalMessages(conversationId) {
  const response = await apiRequest(`/rentals/conversations/${encodeURIComponent(conversationId)}/messages`, { method: 'GET' });
  const messages = response?.data?.messages;
  if (!Array.isArray(messages)) throw new Error('Invalid messages response from server.');
  return messages;
}

/**
 * Sends a text message in a rental conversation
 * POST /api/rentals/conversations/:id/messages
 */
export async function sendRentalMessage(conversationId, text) {
  const response = await apiRequest(`/rentals/conversations/${encodeURIComponent(conversationId)}/messages`, {
    method: 'POST',
    body: JSON.stringify({ text }),
  });
  const message = response?.data?.message;
  if (!message || typeof message.id !== 'number') throw new Error('Invalid message response from server.');
  return message;
}


/**
 * Reports the other person in a rental chat to the UniMart admins
 * POST /api/rentals/conversations/:id/report
 * @param {number} conversationId
 * @param {string} reason one of the keys of REPORT_REASONS in utils/rentalChat.js
 * @param {string} [details]
 */
export async function reportRentalChatUser(conversationId, reason, details) {
  const response = await apiRequest(`/rentals/conversations/${encodeURIComponent(conversationId)}/report`, {
    method: 'POST',
    body: JSON.stringify({ reason, ...(details ? { details } : {}) }),
  });
  return response?.data?.report ?? null;
}

/** Blocks (true) or unblocks (false) the other person of a rental chat; returns the new safety state */
export async function setRentalChatBlocked(conversationId, blocked) {
  const response = await apiRequest(`/rentals/conversations/${encodeURIComponent(conversationId)}/block`, {
    method: 'PUT',
    body: JSON.stringify({ blocked: Boolean(blocked) }),
  });
  return response?.data?.safety ?? null;
}

/** Turns this rental chat's new-message notifications off (true) or on (false); returns the new safety state */
export async function setRentalChatMuted(conversationId, muted) {
  const response = await apiRequest(`/rentals/conversations/${encodeURIComponent(conversationId)}/mute`, {
    method: 'PUT',
    body: JSON.stringify({ muted: Boolean(muted) }),
  });
  return response?.data?.safety ?? null;
}

export async function reportRentalListing(id, reason, note) {
  return apiRequest(`/rentals/${encodeURIComponent(id)}/report`, {
    method: 'POST',
    body: JSON.stringify({ reason, note }),
  });
}

export async function getRentalFavoriteIds() {
  const response = await apiRequest('/rentals/favorites', { method: 'GET' });
  return response.data.ids;
}

export async function setRentalFavorite(id, saved) {
  const response = await apiRequest(`/rentals/favorites/${id}`, { method: saved ? 'POST' : 'DELETE' });
  return response.data.isFavorite;
}
