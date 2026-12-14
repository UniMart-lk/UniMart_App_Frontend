import React, { useCallback, useLayoutEffect, useMemo, useState } from 'react';
import { Animated, PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { getValidImageUrl } from './RentalCard';
import { AERIAL_ATTRIBUTION } from '../utils/rentalDetails';
import { MAX_ZOOM, MIN_ZOOM, fitView, placePins, project, tilesForView, zoomView } from '../utils/aerialMap';

const PIN_SIZE = 52;
const PIN_SIZE_SELECTED = 66;
const POINTER_HEIGHT = 9;
// A finger must move this far before the map starts dragging, so taps still reach the pins
const DRAG_THRESHOLD = 6;
// Room the selected pin's bubble needs above the pin, and half its width
const CALLOUT_HEIGHT = 150;
const CALLOUT_HALF_WIDTH = 128;

/**
 * One rental's photo pin: round photo with a blue ring and a pointer whose tip is on the pickup point
 */
const PhotoPin = React.memo(function PhotoPin({ rental, x, y, selected, onPress }) {
  const size = selected ? PIN_SIZE_SELECTED : PIN_SIZE;
  const imageUrl = getValidImageUrl(rental?.primaryImageUrl);
  const [failedUrl, setFailedUrl] = useState(null);
  const title = typeof rental?.title === 'string' && rental.title.trim() ? rental.title.trim() : 'Rental';

  return (
    <Pressable
      style={[styles.pin, { left: x - size / 2, top: y - size - POINTER_HEIGHT, width: size, zIndex: selected ? 3 : 1 }]}
      onPress={() => onPress(rental)}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={`${title} on the map`}
      accessibilityHint="Shows where to pick it up"
    >
      <View style={[styles.pinPhoto, { width: size, height: size, borderRadius: size / 2 }, selected && styles.pinPhotoSelected]}>
        {imageUrl && failedUrl !== imageUrl ? (
          <Image
            source={{ uri: imageUrl }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            cachePolicy="memory-disk"
            recyclingKey={String(rental.id)}
            onError={() => setFailedUrl(imageUrl)}
          />
        ) : (
          <Ionicons name="car-outline" size={size * 0.45} color="#2563EB" />
        )}
      </View>
      <View style={[styles.pinPointer, selected && styles.pinPointerSelected]} />
    </Pressable>
  );
});

/**
 * Aerial map of rentals with a photo pin on each pickup point (Rentals Near You).
 * Drawn from Esri World Imagery tiles, which need no API key, so it works in Expo Go where Google Maps does not.
 * Drag to move, +/- to zoom, the target button fits every pin again. Pins on the same spot are spread in a ring.
 * @param {object} props
 * @param {{ rental: object, latitude: number, longitude: number }[]} props.pins - rentals that have a map location
 * @param {string|null} props.selectedId
 * @param {(rental: object) => void} props.onPinPress
 * @param {{ top: number, bottom: number, left?: number, right?: number }} props.padding - space covered by the
 *   floating header and bottom sheet, kept free when fitting the pins
 * @param {{ latitude: number, longitude: number }|null} [props.userLocation] - drawn as a blue dot
 * @param {React.ReactNode} [props.callout] - shown above the selected pin
 * @param {object} [props.style]
 */
export default function AerialRentalMap({ pins, selectedId, onPinPress, padding, userLocation = null, callout = null, style }) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [view, setView] = useState(null);
  const [failedTiles, setFailedTiles] = useState(() => new Set());
  // The drag offset while a finger moves the map (committed to the view on release)
  const [pan] = useState(() => new Animated.ValueXY());

  const paddingKey = `${padding.top}|${padding.bottom}|${padding.left ?? 0}|${padding.right ?? 0}`;
  const pinKey = pins.map((pin) => `${pin.rental.id}@${pin.latitude},${pin.longitude}`).join(';');

  const fitAll = useCallback(() => {
    if (!(size.width > 0)) return;
    const coordinates = pins.map(({ latitude, longitude }) => ({ latitude, longitude }));
    if (coordinates.length === 0 && userLocation) coordinates.push(userLocation);
    setView(
      fitView(coordinates, size.width, size.height, {
        top: padding.top + PIN_SIZE_SELECTED + POINTER_HEIGHT,
        bottom: padding.bottom + 16,
        left: (padding.left ?? 0) + PIN_SIZE_SELECTED / 2 + 8,
        right: (padding.right ?? 0) + PIN_SIZE_SELECTED / 2 + 8,
      })
    );
    // pinKey and paddingKey stand for pins and padding
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pinKey, paddingKey, size.width, size.height, userLocation?.latitude, userLocation?.longitude]);

  // Show every pin whenever the results or the map size change
  const [fittedFor, setFittedFor] = useState(null);
  const fitKey = `${pinKey}#${paddingKey}#${size.width}x${size.height}`;
  if (size.width > 0 && fittedFor !== fitKey) {
    setFittedFor(fitKey);
    fitAll();
  }

  // Once a drag is committed to the view, the temporary drag offset is removed before the frame is drawn
  useLayoutEffect(() => {
    pan.setValue({ x: 0, y: 0 });
  }, [view, pan]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_event, g) => Math.abs(g.dx) > DRAG_THRESHOLD || Math.abs(g.dy) > DRAG_THRESHOLD,
        onPanResponderMove: Animated.event([null, { dx: pan.x, dy: pan.y }], { useNativeDriver: false }),
        onPanResponderRelease: (_event, g) => {
          setView((current) => (current ? { ...current, originX: current.originX - g.dx, originY: current.originY - g.dy } : current));
        },
        onPanResponderTerminate: () => pan.setValue({ x: 0, y: 0 }),
      }),
    [pan]
  );

  const zoomBy = (delta) => {
    if (!view) return;
    // Zoom around the middle of the free area, between the header and the bottom sheet
    const anchorY = padding.top + (size.height - padding.top - padding.bottom) / 2;
    setView(zoomView(view, delta, size.width / 2, anchorY, size.height));
  };

  const tiles = useMemo(() => (view ? tilesForView(view, size.width, size.height) : []), [view, size.width, size.height]);
  const placed = useMemo(
    () => (view ? placePins(pins.map((pin) => ({ id: String(pin.rental.id), latitude: pin.latitude, longitude: pin.longitude })), view) : []),
    [pins, view]
  );
  const userPoint = useMemo(() => {
    if (!view || !userLocation) return null;
    const p = project(userLocation.latitude, userLocation.longitude, view.zoom);
    return { x: p.x - view.originX, y: p.y - view.originY };
  }, [view, userLocation]);

  // A tapped pin moves into view with room for its bubble (above it, clear of the header and the screen edges)
  const [shownSelection, setShownSelection] = useState(null);
  if (selectedId !== shownSelection) {
    setShownSelection(selectedId);
    const point = placed.find((pin) => pin.id === selectedId);
    if (point && view) {
      const minY = padding.top + CALLOUT_HEIGHT + PIN_SIZE_SELECTED + POINTER_HEIGHT;
      const maxY = size.height - padding.bottom - 8;
      const minX = CALLOUT_HALF_WIDTH;
      const maxX = size.width - CALLOUT_HALF_WIDTH;
      const dy = point.y < minY ? point.y - minY : point.y > maxY ? point.y - maxY : 0;
      const dx = point.x < minX ? point.x - minX : point.x > maxX ? point.x - maxX : 0;
      if (dx !== 0 || dy !== 0) setView({ ...view, originX: view.originX + dx, originY: view.originY + dy });
    }
  }

  const allTilesFailed = tiles.length > 0 && tiles.every((tile) => failedTiles.has(tile.url));
  const selectedPlaced = placed.find((pin) => pin.id === selectedId) ?? null;

  return (
    <View
      style={[styles.container, style]}
      onLayout={(event) => {
        const { width, height } = event.nativeEvent.layout;
        if (width !== size.width || height !== size.height) setSize({ width, height });
      }}
      {...panResponder.panHandlers}
    >
      <Animated.View style={[StyleSheet.absoluteFill, { transform: pan.getTranslateTransform() }]}>
        {tiles.map((tile) => (
          <Image
            key={tile.key}
            source={{ uri: tile.url }}
            style={[styles.tile, { left: tile.left, top: tile.top, width: tile.size, height: tile.size }]}
            cachePolicy="memory-disk"
            transition={120}
            onError={() => setFailedTiles((previous) => (previous.has(tile.url) ? previous : new Set(previous).add(tile.url)))}
          />
        ))}

        {userPoint ? (
          <View
            style={[styles.userDot, { left: userPoint.x - 9, top: userPoint.y - 9 }]}
            pointerEvents="none"
            accessibilityLabel="Your location"
          />
        ) : null}

        {placed.map((point, index) => (
          <PhotoPin
            key={point.id}
            rental={pins[index].rental}
            x={point.x}
            y={point.y}
            selected={point.id === selectedId}
            onPress={onPinPress}
          />
        ))}

        {callout && selectedPlaced ? (
          <View
            style={[styles.calloutWrap, { left: selectedPlaced.x - 120, top: selectedPlaced.y - PIN_SIZE_SELECTED - POINTER_HEIGHT - 8 }]}
            pointerEvents="box-none"
          >
            {callout}
          </View>
        ) : null}
      </Animated.View>

      {allTilesFailed ? (
        <View style={[styles.mapMessage, { top: padding.top + 8 }]} pointerEvents="none">
          <Ionicons name="cloud-offline-outline" size={16} color="#B91C1C" />
          <Text style={styles.mapMessageText}>Map photos could not load. Check your connection.</Text>
        </View>
      ) : null}

      <View style={[styles.controls, { top: padding.top + 12 }]}>
        <Pressable
          style={({ pressed }) => [styles.controlButton, pressed && styles.controlPressed]}
          onPress={() => zoomBy(1)}
          disabled={!view || view.zoom >= MAX_ZOOM}
          accessibilityRole="button"
          accessibilityLabel="Zoom in"
        >
          <Ionicons name="add" size={22} color={view && view.zoom >= MAX_ZOOM ? '#CBD5E1' : '#0F172A'} />
        </Pressable>
        <View style={styles.controlDivider} />
        <Pressable
          style={({ pressed }) => [styles.controlButton, pressed && styles.controlPressed]}
          onPress={() => zoomBy(-1)}
          disabled={!view || view.zoom <= MIN_ZOOM}
          accessibilityRole="button"
          accessibilityLabel="Zoom out"
        >
          <Ionicons name="remove" size={22} color={view && view.zoom <= MIN_ZOOM ? '#CBD5E1' : '#0F172A'} />
        </Pressable>
        <View style={styles.controlDivider} />
        <Pressable
          style={({ pressed }) => [styles.controlButton, pressed && styles.controlPressed]}
          onPress={fitAll}
          accessibilityRole="button"
          accessibilityLabel="Show all rentals on the map"
        >
          <Ionicons name="scan-outline" size={20} color="#0F172A" />
        </Pressable>
      </View>

      <View style={[styles.attribution, { bottom: padding.bottom }]} pointerEvents="none">
        <Text style={styles.attributionText} numberOfLines={1}>
          {AERIAL_ATTRIBUTION}
        </Text>
      </View>
    </View>
  );
}

const shadow = {
  shadowColor: '#0F172A',
  shadowOpacity: 0.25,
  shadowRadius: 6,
  shadowOffset: { width: 0, height: 2 },
  elevation: 5,
};

const styles = StyleSheet.create({
  container: {
    overflow: 'hidden',
    backgroundColor: '#475569',
  },
  tile: {
    position: 'absolute',
  },
  pin: {
    position: 'absolute',
    alignItems: 'center',
  },
  pinPhoto: {
    overflow: 'hidden',
    borderWidth: 3,
    borderColor: '#2563EB',
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow,
  },
  pinPhotoSelected: {
    borderWidth: 4,
    borderColor: '#1D4ED8',
  },
  pinPointer: {
    width: 0,
    height: 0,
    marginTop: -1,
    borderLeftWidth: 8,
    borderRightWidth: 8,
    borderTopWidth: POINTER_HEIGHT + 1,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderTopColor: '#2563EB',
  },
  pinPointerSelected: {
    borderTopColor: '#1D4ED8',
  },
  userDot: {
    position: 'absolute',
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 3,
    borderColor: '#FFFFFF',
    backgroundColor: '#2563EB',
    ...shadow,
  },
  calloutWrap: {
    position: 'absolute',
    width: 240,
    alignItems: 'center',
    justifyContent: 'flex-end',
    transform: [{ translateY: -100 }],
    height: 100,
    zIndex: 5,
  },
  mapMessage: {
    position: 'absolute',
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    ...shadow,
  },
  mapMessageText: {
    fontSize: 13,
    color: '#B91C1C',
  },
  controls: {
    position: 'absolute',
    right: 16,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    ...shadow,
  },
  controlButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  controlPressed: {
    opacity: 0.6,
  },
  controlDivider: {
    height: StyleSheet.hairlineWidth,
    marginHorizontal: 8,
    backgroundColor: '#E2E8F0',
  },
  attribution: {
    position: 'absolute',
    left: 0,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderTopRightRadius: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.75)',
  },
  attributionText: {
    fontSize: 9,
    color: '#334155',
  },
});
