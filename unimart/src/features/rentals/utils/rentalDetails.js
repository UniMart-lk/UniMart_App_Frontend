// Pure helpers for the rental details screen: photos, highlight tiles, specification rows, the rental-period
// estimate, and dates shown for the provider and reviews. Everything shown comes from the listing's own fields or
// from text the provider wrote; nothing is guessed.

const text = (value) => (typeof value === 'string' ? value.trim() : '');

const titleCase = (value) =>
  value
    .toLowerCase()
    .split(/[\s_]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');

// ---------- photos ----------

/**
 * The listing's photo urls in display order (primary first, as the API sends them), without duplicates.
 * Falls back to primaryImageUrl for a copy loaded from the feed, which has no images array.
 * @param {object} rental
 * @param {(url: unknown) => string|null} toValidUrl - e.g. getValidImageUrl from RentalCard
 * @returns {string[]}
 */
export function getRentalImageUrls(rental, toValidUrl) {
  const urls = [];
  const add = (url) => {
    const valid = toValidUrl(url);
    if (valid && !urls.includes(valid)) urls.push(valid);
  };
  if (Array.isArray(rental?.images)) {
    for (const image of rental.images) add(image?.imageUrl);
  }
  if (urls.length === 0) add(rental?.primaryImageUrl);
  return urls;
}

// ---------- specifications ----------

// A whole specification phrase that names one of these is shown under its own label
const SPEC_PATTERNS = [
  { label: 'Transmission', pattern: /^(manual|automatic|auto|cvt|semi[- ]automatic)( transmission| gear(box)?)?$/i },
  { label: 'Fuel', pattern: /^(petrol|diesel|hybrid|electric|ev|plug-in hybrid)( engine| fuel)?$/i },
  { label: 'Engine', pattern: /^\d{2,4}\s?cc$/i },
  { label: 'Seats', pattern: /^(\d{1,2})\s*seats?$/i, value: (match) => match[1] },
];

const LABEL_MAX = 30;

/**
 * Splits the provider's specification text into labelled values and plain features.
 * "Key: value" phrases keep the provider's key; whole phrases such as "manual", "Hybrid", "150cc" or "5 seats" get
 * the matching label; anything else is a feature.
 * Phrases are separated by new lines, semicolons or commas; a comma inside a number ("12,000 km") does not split.
 * @param {string} specifications
 * @returns {{ labelled: { label: string, value: string }[], features: string[] }}
 */
export function parseSpecifications(specifications) {
  const labelled = [];
  const features = [];
  const seen = new Set();
  for (const raw of text(specifications).split(/[\n;]+|,(?!\d{3}(?!\d))/)) {
    const phrase = raw.trim();
    if (!phrase) continue;

    const keyValue = phrase.match(/^([^:]{1,40}):\s*(.+)$/);
    if (keyValue && keyValue[1].trim().length <= LABEL_MAX) {
      const label = keyValue[1].trim();
      const key = label.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        labelled.push({ label: label.charAt(0).toUpperCase() + label.slice(1), value: keyValue[2].trim() });
        continue;
      }
    }

    const known = SPEC_PATTERNS.find(({ pattern }) => pattern.test(phrase));
    if (known && !seen.has(known.label.toLowerCase())) {
      seen.add(known.label.toLowerCase());
      const match = phrase.match(known.pattern);
      const value = known.value ? known.value(match) : phrase;
      labelled.push({ label: known.label, value: /cc$/i.test(value) ? value.replace(/\s+/g, '').toLowerCase() : titleCase(value) });
      continue;
    }

    features.push(phrase);
  }
  return { labelled, features };
}

const FUEL_POLICY_LABELS = {
  full_to_full: 'Full-to-Full',
  same_to_same: 'Same-to-Same',
  included: 'Fuel Included',
};

function parseStructuredSpecs(specifications) {
  const raw = text(specifications);
  if (!raw.startsWith('{')) return null;
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && parsed.__unimartRentalMeta === 1) {
      return parsed;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Up to three tiles under the price: condition first, then transmission and fuel when the provider named them,
 * otherwise the vehicle / equipment type and the number of units.
 * @param {object} rental
 * @param {{ typeLabel: string|null, totalUnits: number }} context
 * @returns {{ key: string, label: string, value: string, icon: string }[]}
 */
export function getRentalHighlights(rental, { typeLabel, totalUnits }) {
  const isEquipment = rental?.itemType === 'EQUIPMENT';
  const rawSpecs = isEquipment ? rental?.equipment?.specifications : rental?.vehicle?.specifications;
  const structured = parseStructuredSpecs(rawSpecs);
  if (structured) {
    const candidates = [
      { key: 'condition', label: 'Condition', value: text(rental?.condition), icon: 'checkmark-circle' },
      {
        key: 'transmission',
        label: isEquipment ? 'Capacity' : 'Transmission',
        value: isEquipment ? text(structured.capacitySpec) : text(structured.transmission),
        icon: isEquipment ? 'cube' : 'settings',
      },
      {
        key: 'fuel',
        label: isEquipment ? 'Type' : 'Fuel Policy',
        value: isEquipment ? typeLabel || '' : FUEL_POLICY_LABELS[structured.fuelPolicy] || 'Full-to-Full',
        icon: isEquipment ? 'construct' : 'flash',
      },
      { key: 'units', label: 'Units', value: totalUnits > 0 ? String(totalUnits) : '', icon: 'layers' },
    ];
    return candidates.filter((item) => item.value).slice(0, 3);
  }

  const { labelled } = parseSpecifications(rawSpecs);
  const find = (label) => labelled.find((item) => item.label.toLowerCase() === label.toLowerCase())?.value ?? '';

  const candidates = [
    { key: 'condition', label: 'Condition', value: text(rental?.condition), icon: 'checkmark-circle' },
    { key: 'transmission', label: 'Transmission', value: find('Transmission'), icon: 'settings' },
    { key: 'fuel', label: 'Fuel', value: find('Fuel'), icon: 'flash' },
    { key: 'type', label: 'Type', value: typeLabel || '', icon: isEquipment ? 'cube' : 'car-sport' },
    { key: 'units', label: 'Units', value: totalUnits > 0 ? String(totalUnits) : '', icon: 'layers' },
  ];
  return candidates.filter((item) => item.value).slice(0, 3);
}

/**
 * Rows of the Specifications table, from the listing's fields and the provider's specification text
 * @param {object} rental
 * @param {{ typeLabel: string|null, categoryName: string, totalUnits: number }} context
 * @returns {{ label: string, value: string }[]}
 */
export function getSpecificationRows(rental, { typeLabel, categoryName, totalUnits }) {
  const isEquipment = rental?.itemType === 'EQUIPMENT';
  const rawSpecs = isEquipment ? rental?.equipment?.specifications : rental?.vehicle?.specifications;
  const structured = parseStructuredSpecs(rawSpecs);
  if (structured) {
    const rows = isEquipment
      ? [
          { label: 'Equipment Type', value: typeLabel || '' },
          { label: 'Category', value: categoryName },
          { label: 'Capacity / Spec', value: text(structured.capacitySpec) },
        ]
      : [
          { label: 'Vehicle Type', value: typeLabel || '' },
          { label: 'Make & Model', value: text(rental?.vehicle?.makeModel) },
          { label: 'Transmission', value: text(structured.transmission) },
          { label: 'Fuel Policy', value: FUEL_POLICY_LABELS[structured.fuelPolicy] || '' },
        ];
    if (text(structured.specsText)) {
      rows.push({ label: 'Details', value: text(structured.specsText) });
    }
    rows.push({ label: 'Condition', value: text(rental?.condition) });
    if (totalUnits > 0) rows.push({ label: 'Units', value: `${totalUnits} ${totalUnits === 1 ? 'unit' : 'units'}` });
    return rows.filter((row) => row.value);
  }

  const { labelled, features } = parseSpecifications(rawSpecs);
  const rows = isEquipment
    ? [
        { label: 'Equipment Type', value: typeLabel || '' },
        { label: 'Category', value: categoryName },
      ]
    : [
        { label: 'Vehicle Type', value: typeLabel || '' },
        { label: 'Make & Model', value: text(rental?.vehicle?.makeModel) },
      ];
  rows.push(...labelled);
  if (features.length > 0) rows.push({ label: 'Features', value: features.join(', ') });
  rows.push({ label: 'Condition', value: text(rental?.condition) });
  if (totalUnits > 0) rows.push({ label: 'Units', value: `${totalUnits} ${totalUnits === 1 ? 'unit' : 'units'}` });
  return rows.filter((row) => row.value);
}

// ---------- rental period estimate ----------

const PERIOD_UNITS = {
  DAILY: { days: 1, singular: 'day', plural: 'days' },
  WEEKLY: { days: 7, singular: 'week', plural: 'weeks' },
  MONTHLY: { days: 30, singular: 'month', plural: 'months' },
};

/**
 * Price estimate for a number of whole days at the listing's rate: daily rates count days, weekly and monthly rates
 * count started weeks (7 days) and months (30 days). Hourly rates are priced by the hour, so there is no day estimate.
 * @param {number} rentalPrice
 * @param {string} rentalPeriod - HOURLY | DAILY | WEEKLY | MONTHLY
 * @param {number} days - selected days, both ends included
 * @returns {{ units: number, unitLabel: string, total: number } | null}
 */
export function estimateRentalTotal(rentalPrice, rentalPeriod, days) {
  const price = Number(rentalPrice);
  const period = PERIOD_UNITS[String(rentalPeriod || 'DAILY').toUpperCase()];
  if (!period || !Number.isFinite(price) || price < 0 || !Number.isInteger(days) || days < 1) return null;
  const units = Math.ceil(days / period.days);
  return { units, unitLabel: units === 1 ? period.singular : period.plural, total: Math.round(price * units * 100) / 100 };
}

/** "LKR 7,500" (no decimals for whole amounts) */
export function formatLkr(amount) {
  if (!Number.isFinite(amount)) return '';
  const whole = Number.isInteger(amount);
  return `LKR ${amount.toLocaleString('en-US', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 })}`;
}

/** "Sat, Dec 5" for a date key (YYYY-MM-DD) */
export function formatShortDateKey(dateKey) {
  if (typeof dateKey !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return '';
  const [year, month, day] = dateKey.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

/**
 * True when every known day in the range has a free unit. Days whose month has not been loaded are not known and
 * do not block (the booking request checks availability again).
 * @param {{ startKey: string, endKey: string }} range
 * @param {Map<string, boolean>} availableByDate - date key -> available
 */
export function isRangeAvailable(range, availableByDate) {
  if (!range?.startKey || !range?.endKey) return true;
  for (const [dateKey, available] of availableByDate) {
    if (dateKey >= range.startKey && dateKey <= range.endKey && available === false) return false;
  }
  return true;
}

// ---------- provider and reviews ----------

/** "Jan 2025" from an ISO date, or '' */
export function formatMemberSince(value) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
}

/** "Today", "Yesterday", "3 days ago", "2 weeks ago", "1 month ago", "2 years ago" */
export function formatRelativeTime(value, now = new Date()) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return '';
  const days = Math.floor((now.getTime() - date.getTime()) / 86400000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  const plural = (count, unit) => `${count} ${unit}${count === 1 ? '' : 's'} ago`;
  if (days < 7) return plural(days, 'day');
  if (days < 30) return plural(Math.floor(days / 7), 'week');
  if (days < 365) return plural(Math.floor(days / 30), 'month');
  return plural(Math.floor(days / 365), 'year');
}

/** Up to two initials for an avatar, e.g. "Kasun Perera" -> "KP"; "?" when there is no name */
export function getInitials(name) {
  const words = text(name)
    .replace(/\(.*?\)/g, ' ')
    .split(/\s+/)
    .filter((word) => /[A-Za-z0-9]/.test(word));
  if (words.length === 0) return '?';
  const letters = words.length === 1 ? words[0].slice(0, 2) : words[0][0] + words[words.length - 1][0];
  return letters.toUpperCase();
}

// ---------- aerial pickup preview ----------

// Esri World Imagery: satellite / aerial photos, usable without an API key (attribution required)
const AERIAL_TILE_URL = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile';
export const AERIAL_ATTRIBUTION = 'Imagery \u00A9 Esri, Maxar, Earthstar Geographics';

/**
 * Map tiles covering a box of width x height (in screen points) centred on a coordinate, in Web Mercator.
 * Each tile is drawn tileSize points wide; a zoom one level above the drawn scale keeps photos sharp on
 * high-density screens.
 * @returns {{ key: string, url: string, left: number, top: number, size: number }[]} empty for invalid input
 */
export function getAerialTiles(latitude, longitude, width, height, { zoom = 18, tileSize = 128 } = {}) {
  // null, undefined and '' are missing, not 0
  const isMissing = (value) => value === null || value === undefined || (typeof value === 'string' && value.trim() === '');
  if (isMissing(latitude) || isMissing(longitude)) return [];
  const lat = Number(latitude);
  const lon = Number(longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 85 || Math.abs(lon) > 180) return [];
  if (!(width > 0) || !(height > 0)) return [];

  const count = 2 ** zoom;
  const radians = (lat * Math.PI) / 180;
  // Position of the coordinate in tile units, then in points
  const centerX = ((lon + 180) / 360) * count * tileSize;
  const centerY = ((1 - Math.log(Math.tan(radians) + 1 / Math.cos(radians)) / Math.PI) / 2) * count * tileSize;
  const originX = centerX - width / 2;
  const originY = centerY - height / 2;

  const tiles = [];
  const firstY = Math.max(Math.floor(originY / tileSize), 0);
  const lastY = Math.min(Math.floor((originY + height) / tileSize), count - 1);
  for (let y = firstY; y <= lastY; y += 1) {
    for (let x = Math.floor(originX / tileSize); x <= Math.floor((originX + width) / tileSize); x += 1) {
      // Wrap across the 180th meridian
      const wrappedX = ((x % count) + count) % count;
      tiles.push({
        key: `${zoom}/${y}/${x}`,
        url: `${AERIAL_TILE_URL}/${zoom}/${y}/${wrappedX}`,
        left: Math.round((x * tileSize - originX) * 100) / 100,
        top: Math.round((y * tileSize - originY) * 100) / 100,
        size: tileSize,
      });
    }
  }
  return tiles;
}
