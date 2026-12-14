// Maths for the aerial "Rentals Near You" map: Web Mercator positions, which tiles to draw, fitting the pins in
// view, zooming around a point and spreading pins that sit on top of each other. Pure functions, no React.

// Esri World Imagery: satellite / aerial photos, usable without an API key (attribution required)
export const AERIAL_TILE_URL = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile';

// Each 256 px tile is drawn 128 points wide, so photos stay sharp on high-density phone screens
export const TILE_POINTS = 128;
export const MIN_ZOOM = 3;
export const MAX_ZOOM = 19;
// Zoom used for a single pin, and the closest zoom "fit all pins" goes to
export const SINGLE_PIN_ZOOM = 17;
// Centre of Sri Lanka, shown when no rental has a map location
export const DEFAULT_CENTER = { latitude: 7.8731, longitude: 80.7718 };
export const DEFAULT_ZOOM = 7;

const MAX_LATITUDE = 85.05112878;

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);
const worldSize = (zoom) => TILE_POINTS * 2 ** zoom;

/** A coordinate's position on the whole map at `zoom`, in points from the top-left of the world */
export function project(latitude, longitude, zoom) {
  const lat = clamp(latitude, -MAX_LATITUDE, MAX_LATITUDE);
  const size = worldSize(zoom);
  const radians = (lat * Math.PI) / 180;
  return {
    x: ((longitude + 180) / 360) * size,
    y: ((1 - Math.log(Math.tan(radians) + 1 / Math.cos(radians)) / Math.PI) / 2) * size,
  };
}

/** The coordinate at a world position (inverse of project) */
export function unproject(x, y, zoom) {
  const size = worldSize(zoom);
  const n = Math.PI - (2 * Math.PI * y) / size;
  return {
    latitude: (180 / Math.PI) * Math.atan(Math.sinh(n)),
    longitude: (x / size) * 360 - 180,
  };
}

/** Keeps the view from scrolling past the top or bottom of the world */
export function clampView(view, height) {
  const size = worldSize(view.zoom);
  const maxY = Math.max(size - height, 0);
  return { ...view, originY: clamp(view.originY, Math.min(0, size - height), maxY) };
}

/**
 * The view that shows every coordinate inside the free area of a width x height map (the area not covered by the
 * floating header and bottom sheet, given as padding)
 * @param {{ latitude: number, longitude: number }[]} coordinates
 * @returns {{ zoom: number, originX: number, originY: number }} originX/originY: world point at the map's top-left
 */
export function fitView(coordinates, width, height, padding = {}, { maxZoom = SINGLE_PIN_ZOOM, fallback = DEFAULT_CENTER } = {}) {
  const { top = 0, right = 0, bottom = 0, left = 0 } = padding;
  const freeWidth = Math.max(width - left - right, 1);
  const freeHeight = Math.max(height - top - bottom, 1);
  const centreAt = (point, zoom) => {
    const p = project(point.latitude, point.longitude, zoom);
    return clampView({ zoom, originX: p.x - (left + freeWidth / 2), originY: p.y - (top + freeHeight / 2) }, height);
  };

  const points = Array.isArray(coordinates) ? coordinates : [];
  if (points.length === 0) return centreAt(fallback, DEFAULT_ZOOM);

  for (let zoom = maxZoom; zoom >= MIN_ZOOM; zoom -= 1) {
    const projected = points.map((c) => project(c.latitude, c.longitude, zoom));
    const xs = projected.map((p) => p.x);
    const ys = projected.map((p) => p.y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    if (maxX - minX <= freeWidth && maxY - minY <= freeHeight) {
      const centre = unproject((minX + maxX) / 2, (minY + maxY) / 2, zoom);
      return centreAt(centre, zoom);
    }
  }
  const first = points[0];
  return centreAt(first, MIN_ZOOM);
}

/**
 * Zoom in (+1) or out (-1) keeping the map point under (anchorX, anchorY) still
 * @returns the new view, or the same view when already at the limit
 */
export function zoomView(view, delta, anchorX, anchorY, height) {
  const zoom = clamp(view.zoom + delta, MIN_ZOOM, MAX_ZOOM);
  if (zoom === view.zoom) return view;
  const factor = 2 ** (zoom - view.zoom);
  return clampView(
    {
      zoom,
      originX: (view.originX + anchorX) * factor - anchorX,
      originY: (view.originY + anchorY) * factor - anchorY,
    },
    height
  );
}

/**
 * Tiles covering the view plus `buffer` points on every side (so a drag shows photos straight away)
 * @returns {{ key: string, url: string, left: number, top: number, size: number }[]}
 */
export function tilesForView(view, width, height, buffer = TILE_POINTS) {
  if (!(width > 0) || !(height > 0)) return [];
  const count = 2 ** view.zoom;
  const startX = Math.floor((view.originX - buffer) / TILE_POINTS);
  const endX = Math.floor((view.originX + width + buffer) / TILE_POINTS);
  const startY = Math.max(Math.floor((view.originY - buffer) / TILE_POINTS), 0);
  const endY = Math.min(Math.floor((view.originY + height + buffer) / TILE_POINTS), count - 1);
  const tiles = [];
  for (let y = startY; y <= endY; y += 1) {
    for (let x = startX; x <= endX; x += 1) {
      // Wrap across the 180th meridian
      const wrappedX = ((x % count) + count) % count;
      tiles.push({
        key: `${view.zoom}/${y}/${x}`,
        url: `${AERIAL_TILE_URL}/${view.zoom}/${y}/${wrappedX}`,
        left: x * TILE_POINTS - view.originX,
        top: y * TILE_POINTS - view.originY,
        size: TILE_POINTS,
      });
    }
  }
  return tiles;
}

/**
 * Screen positions of pins; pins closer than `minDistance` points (e.g. two listings at the same pickup point)
 * are spread evenly around their shared centre so each photo can be tapped
 * @param {{ id: string, latitude: number, longitude: number }[]} pins
 * @returns {{ id: string, x: number, y: number, spread: boolean }[]} in the same order as `pins`
 */
export function placePins(pins, view, minDistance = 44) {
  const placed = pins.map((pin) => {
    const p = project(pin.latitude, pin.longitude, view.zoom);
    return { id: pin.id, x: p.x - view.originX, y: p.y - view.originY, spread: false };
  });

  // Group pins that overlap (each pin joins the first group whose first pin is close enough)
  const groups = [];
  placed.forEach((pin, index) => {
    const group = groups.find((g) => Math.hypot(placed[g[0]].x - pin.x, placed[g[0]].y - pin.y) < minDistance);
    if (group) group.push(index);
    else groups.push([index]);
  });

  groups
    .filter((group) => group.length > 1)
    .forEach((group) => {
      const cx = group.reduce((sum, i) => sum + placed[i].x, 0) / group.length;
      const cy = group.reduce((sum, i) => sum + placed[i].y, 0) / group.length;
      // A ring wide enough that neighbouring pins do not touch
      const radius = Math.max(minDistance / (2 * Math.sin(Math.PI / group.length)), minDistance * 0.75);
      group.forEach((i, k) => {
        const angle = -Math.PI / 2 + (2 * Math.PI * k) / group.length;
        placed[i] = { ...placed[i], x: cx + radius * Math.cos(angle), y: cy + radius * Math.sin(angle), spread: true };
      });
    });

  return placed;
}
