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
const LOADED_RENTALS_LIMIT = 500;

function rememberRental(rental) {
  const key = String(rental.id).trim();
  // Re-inserting moves a refreshed rental to the newest end, so it is dropped last
  loadedRentals.delete(key);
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
 * Change listing information (owner only); fields left out are unchanged
 * PATCH /api/rentals/:id
 * @param {number|string} rentalId
 * @param {object} changes - any of title, description, condition, rentalPrice, rentalPeriod, categoryId,
 *   vehicle: { vehicleType, makeModel, specifications }
 * @returns {Promise<object>} the updated rental, in the GET /api/rentals/:id shape
 */
export async function updateRental(rentalId, changes) {
  const response = await apiRequest(rentalPath(rentalId), { method: 'PATCH', body: JSON.stringify(changes) });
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
