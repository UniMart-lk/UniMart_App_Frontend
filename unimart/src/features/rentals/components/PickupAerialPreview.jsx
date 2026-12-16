import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { AERIAL_ATTRIBUTION, getAerialTiles } from '../utils/rentalDetails';

const PREVIEW_HEIGHT = 200;
const PIN_SIZE = 44;

/**
 * Aerial photo of a rental's pickup point with a blue pin on the exact coordinate (rental details screen).
 * Built from Esri World Imagery tiles, which need no API key, so it shows in Expo Go where Google Maps does not.
 * Tapping it calls onPress (the screen opens Google Maps directions).
 * Missing coordinates (e.g. equipment listings) or photos that cannot load show a message instead, so the
 * preview never shows a wrong place.
 * @param {object} props
 * @param {number|string} [props.latitude]
 * @param {number|string} [props.longitude]
 * @param {string} [props.locationName] - for the screen reader label
 * @param {() => void} [props.onPress]
 * @param {object} [props.style]
 */
function PickupAerialPreview({ latitude, longitude, locationName, onPress, style }) {
  const [width, setWidth] = useState(0);
  // Tile urls that failed; when every tile fails the preview shows the unavailable message
  const [failed, setFailed] = useState(() => new Set());

  const tiles = useMemo(() => getAerialTiles(latitude, longitude, width, PREVIEW_HEIGHT), [latitude, longitude, width]);
  const hasCoordinate = getAerialTiles(latitude, longitude, 1, 1).length > 0;
  const allFailed = tiles.length > 0 && tiles.every((tile) => failed.has(tile.url));

  if (!hasCoordinate || allFailed) {
    return (
      <View style={[styles.container, styles.unavailable, style]} accessibilityRole="text">
        <Ionicons name="map-outline" size={28} color="#94A3B8" />
        <Text style={styles.unavailableText}>{hasCoordinate ? 'Map preview could not load' : 'Map location unavailable'}</Text>
      </View>
    );
  }

  return (
    <TouchableOpacity
      style={[styles.container, style]}
      onLayout={(event) => setWidth(Math.round(event.nativeEvent.layout.width))}
      onPress={onPress}
      disabled={!onPress}
      activeOpacity={0.9}
      accessibilityRole={onPress ? 'button' : 'image'}
      accessibilityLabel={locationName ? `Aerial view of the pickup location: ${locationName}` : 'Aerial view of the pickup location'}
      accessibilityHint={onPress ? 'Opens directions in Google Maps' : undefined}
    >
      {tiles.map((tile) => (
        <Image
          key={tile.key}
          source={{ uri: tile.url }}
          style={[styles.tile, { left: tile.left, top: tile.top, width: tile.size, height: tile.size }]}
          cachePolicy="memory-disk"
          transition={150}
          onError={() => setFailed((previous) => new Set(previous).add(tile.url))}
        />
      ))}

      {/* Pin tip on the exact pickup point (the centre of the preview) */}
      <View style={styles.pin} pointerEvents="none">
        <Ionicons name="location" size={PIN_SIZE} color="#2563EB" />
      </View>

      <View style={styles.attribution} pointerEvents="none">
        <Text style={styles.attributionText} numberOfLines={1}>
          {AERIAL_ATTRIBUTION}
        </Text>
      </View>
    </TouchableOpacity>
  );
}

export default React.memo(PickupAerialPreview);

const styles = StyleSheet.create({
  container: {
    width: '100%',
    height: PREVIEW_HEIGHT,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: '#CBD5E1',
  },
  tile: {
    position: 'absolute',
  },
  pin: {
    position: 'absolute',
    left: '50%',
    top: '50%',
    // The icon's tip is at its bottom centre
    marginLeft: -PIN_SIZE / 2,
    marginTop: -PIN_SIZE + 4,
  },
  attribution: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderTopLeftRadius: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.75)',
  },
  attributionText: {
    fontSize: 9,
    color: '#334155',
  },
  unavailable: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  unavailableText: {
    marginTop: 8,
    fontSize: 14,
    fontWeight: '500',
    color: '#64748B',
  },
});
