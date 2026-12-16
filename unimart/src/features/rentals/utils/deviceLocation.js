import * as ExpoLocation from 'expo-location';

// A position older than this is not used for "Nearest"; a fresh one is requested instead
const LAST_KNOWN_MAX_AGE_MS = 5 * 60 * 1000;
// Give up on a Balanced (Wi-Fi/cell) position after this long, then try GPS for up to the second limit
// (Balanced can return nothing when no Wi-Fi or cell location is available; a GPS fix can take a while, or never
// come indoors)
const BALANCED_POSITION_TIMEOUT_MS = 8000;
const HIGH_POSITION_TIMEOUT_MS = 15000;

/**
 * Why the renter's location could not be read:
 * - 'denied': the renter said no this time (they can be asked again)
 * - 'blocked': permission is denied and Android will not ask again (only Settings can change it)
 * - 'services_off': location services (GPS) are turned off on the device
 * - 'unavailable': no usable position arrived (timeout, no fix, invalid coordinates or an error)
 * @typedef {'denied'|'blocked'|'services_off'|'unavailable'} LocationFailure
 */

/**
 * Whether the app may already read the location, without showing a permission prompt
 * @param {object} [api] - expo-location (replaceable in tests)
 * @returns {Promise<boolean>}
 */
export async function hasLocationPermission(api = ExpoLocation) {
  try {
    const { granted } = await api.getForegroundPermissionsAsync();
    return granted === true;
  } catch {
    return false;
  }
}

// A usable coordinate pair, or null (missing, not finite, out of range, or the 0,0 "null island" placeholder)
export function toValidCoordinates(coords) {
  const latitude = Number(coords?.latitude);
  const longitude = Number(coords?.longitude);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  if (latitude === 0 && longitude === 0) return null;
  return { latitude, longitude };
}

// Resolves with `promise`, or with null once `ms` have passed
function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve(null), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

// A fresh position at `accuracy`, or null if none arrives in time or reading it fails
async function readCurrentPosition(api, accuracy, ms) {
  try {
    const current = await withTimeout(api.getCurrentPositionAsync({ accuracy }), ms);
    return toValidCoordinates(current?.coords);
  } catch {
    return null;
  }
}

/**
 * The renter's current location for sorting rentals by distance. Asks for foreground permission only if it has
 * not been granted yet; call it only after the renter chose "Nearest". The position is used for that search only
 * and is never stored or sent anywhere else.
 * @param {object} [api] - expo-location (replaceable in tests)
 * @returns {Promise<{ ok: true, latitude: number, longitude: number } | { ok: false, reason: LocationFailure }>}
 */
export async function getRenterLocation(api = ExpoLocation) {
  try {
    let permission = await api.getForegroundPermissionsAsync();
    if (!permission.granted && permission.canAskAgain !== false) {
      permission = await api.requestForegroundPermissionsAsync();
    }
    if (!permission.granted) {
      return { ok: false, reason: permission.canAskAgain === false ? 'blocked' : 'denied' };
    }

    if (!(await api.hasServicesEnabledAsync())) {
      return { ok: false, reason: 'services_off' };
    }

    // A recent position is instant; otherwise ask for a fresh one. Balanced accuracy is plenty to rank rentals,
    // and GPS (High) is the fallback when Balanced finds nothing
    const lastKnown = await api.getLastKnownPositionAsync({ maxAge: LAST_KNOWN_MAX_AGE_MS });
    let coordinates = toValidCoordinates(lastKnown?.coords);
    if (!coordinates) {
      coordinates = await readCurrentPosition(api, api.Accuracy?.Balanced, BALANCED_POSITION_TIMEOUT_MS);
    }
    if (!coordinates) {
      coordinates = await readCurrentPosition(api, api.Accuracy?.High, HIGH_POSITION_TIMEOUT_MS);
    }
    return coordinates ? { ok: true, ...coordinates } : { ok: false, reason: 'unavailable' };
  } catch {
    // For example location turned off while waiting, or no provider available
    return { ok: false, reason: 'unavailable' };
  }
}

/**
 * What to tell the renter when their location could not be read
 * @param {LocationFailure} reason
 * @returns {{ title: string, message: string, offerSettings: boolean }}
 */
export function describeLocationFailure(reason) {
  switch (reason) {
    case 'blocked':
      return {
        title: 'Location Access Is Off',
        message: 'To sort rentals by distance, allow location access for this app in Settings. Other sort options still work.',
        offerSettings: true,
      };
    case 'services_off':
      return {
        title: 'Location Is Turned Off',
        message: 'Turn on location services to sort rentals by distance. Other sort options still work.',
        offerSettings: true,
      };
    case 'denied':
      return {
        title: 'Location Not Shared',
        message: 'Rentals cannot be sorted by distance without your location. You can keep browsing with any other sort.',
        offerSettings: false,
      };
    default:
      return {
        title: 'Location Unavailable',
        message: "We couldn't find your location right now. Please try again in a moment, or use another sort option.",
        offerSettings: false,
      };
  }
}
