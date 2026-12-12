import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { getAvailableAssetCount, getTotalAssetCount } from '../utils/rentalAssets';
import { describeSearchAvailability } from '../utils/rentalSearch';

// Backend sends Prisma RentalPeriod enum values (HOURLY, DAILY, WEEKLY, MONTHLY)
const PERIOD_LABELS = {
  HOURLY: 'hour',
  DAILY: 'day',
  WEEKLY: 'week',
  MONTHLY: 'month',
};

// Backend sends Prisma VehicleType enum values
const VEHICLE_TYPE_LABELS = {
  MOTORCYCLE: 'Motorcycle',
  CAR: 'Car',
  THREE_WHEELER: 'Three-wheeler',
  BICYCLE: 'Bicycle',
};

/**
 * Turn a VehicleType enum value into a readable label
 * @param {string} vehicleType - e.g. 'THREE_WHEELER'
 * @returns {string|null} null when the value is missing or empty
 */
export function formatVehicleType(vehicleType) {
  const value = typeof vehicleType === 'string' ? vehicleType.trim() : '';

  if (!value) {
    return null;
  }

  const known = VEHICLE_TYPE_LABELS[value.toUpperCase()];
  if (known) {
    return known;
  }

  // Unknown future values: 'SCOOTER' -> 'Scooter'
  const words = value.toLowerCase().replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * Return the image URL only if it is a usable http(s) address
 * @param {string} url
 * @returns {string|null} null when the URL is missing, empty, or not http(s)
 */
export function getValidImageUrl(url) {
  const value = typeof url === 'string' ? url.trim() : '';

  return /^https?:\/\/\S+$/i.test(value) ? value : null;
}

/**
 * Split a rental price into its amount and period, e.g. { amount: 'LKR 1,500', period: 'day' }
 * @param {number|string} price
 * @param {string} period - RentalPeriod enum value (e.g. 'DAILY') or a plain label (e.g. 'day')
 * @returns {{ amount: string, period: string }|null} null when the price is missing or invalid; period is '' when unknown
 */
export function getRentalPriceParts(price, period) {
  const amount = Number(price);

  if (price === null || price === undefined || price === '' || !Number.isFinite(amount) || amount < 0) {
    return null;
  }

  const [whole, cents] = amount.toFixed(2).split('.');
  const withCommas = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const formatted = cents === '00' ? withCommas : `${withCommas}.${cents}`;

  const periodKey = typeof period === 'string' ? period.trim() : '';
  const periodLabel = PERIOD_LABELS[periodKey.toUpperCase()] || periodKey.toLowerCase();

  return { amount: `LKR ${formatted}`, period: periodLabel };
}

/**
 * Format a rental price like "LKR 1,500 / day"
 * @param {number|string} price
 * @param {string} period - RentalPeriod enum value (e.g. 'DAILY') or a plain label (e.g. 'day')
 * @returns {string|null} null when the price is missing or invalid
 */
export function formatRentalPrice(price, period) {
  const parts = getRentalPriceParts(price, period);

  if (!parts) {
    return null;
  }

  return parts.period ? `${parts.amount} / ${parts.period}` : parts.amount;
}

// Available and total physical assets from the rental's own asset records (counted by rentalAssets),
// or null when there is no usable asset data, so a card never shows made-up availability
function getAssetAvailability(assets) {
  if (!Array.isArray(assets)) {
    return null;
  }

  const total = getTotalAssetCount(assets);
  return total > 0 ? { available: getAvailableAssetCount(assets), total } : null;
}

function RentalCard({ item, onPress }) {
  const title = (typeof item?.title === 'string' ? item.title.trim() : '') || 'Untitled rental';
  const price = formatRentalPrice(item?.rentalPrice, item?.rentalPeriod);
  const priceParts = getRentalPriceParts(item?.rentalPrice, item?.rentalPeriod);

  // vehicle is null for equipment rentals, so every read is optional
  const vehicleType = formatVehicleType(item?.vehicle?.vehicleType);
  // Search results also carry equipment details, whose pickup location is kept there
  const rawLocation = item?.vehicle?.pickupLocationName ?? item?.equipment?.pickupLocationName;
  const pickupLocation = typeof rawLocation === 'string' ? rawLocation.trim() : '';

  // Search results describe availability with what the backend checked (requested dates or current status);
  // other rentals use their asset records. Hidden when there is nothing reliable to show.
  const searchAvailability = item?.search ? describeSearchAvailability(item.search) : null;
  const assetAvailability = item?.search ? null : getAssetAvailability(item?.assets);
  const availabilityText = searchAvailability
    ? searchAvailability.text
    : assetAvailability
      ? assetAvailability.available === 0
        ? 'None available'
        : `${assetAvailability.available} of ${assetAvailability.total} available`
      : null;
  const noneAvailable = searchAvailability ? searchAvailability.tone === 'none' : assetAvailability?.available === 0;

  // Provider rating (search results include the public provider summary); "New" until the first review
  const reviews = Number.isInteger(item?.provider?.totalReviews) ? item.provider.totalReviews : null;
  const rating = Number(item?.provider?.overallRating);
  const ratingText =
    reviews === null ? null : reviews > 0 && Number.isFinite(rating) ? `${rating.toFixed(1)} (${reviews})` : 'New';
  // Distance from the renter, only when the search had a location
  const distanceKm = item?.search?.distanceKm;
  const distanceText = Number.isFinite(distanceKm) ? `${distanceKm < 10 ? distanceKm.toFixed(1) : Math.round(distanceKm)} km away` : null;
  const locationText = [distanceText, pickupLocation].filter(Boolean).join(' · ');

  const imageUrl = getValidImageUrl(item?.primaryImageUrl);
  // Unique per rental so a recycled card never flashes the previous rental's image
  const imageRecyclingKey = item?.id != null ? String(item.id) : imageUrl;

  // Remember WHICH rental object and url failed (not just "failed"). A recycled card showing a different
  // rental, a new url, or a refreshed rental (pull-to-refresh returns new objects) tries the image again;
  // re-renders of the same rental do not, so a broken image never retries in a loop
  const [failedImage, setFailedImage] = useState(null);
  const imageFailed = failedImage !== null && failedImage.item === item && failedImage.url === imageUrl;
  const showImage = imageUrl !== null && !imageFailed;

  const cardContent = (
    <>
      {showImage ? (
        <View style={[styles.image, styles.imagePlaceholder]}>
          {/* Loading cue: a static icon (no state, no animation) that the image covers as it fades in */}
          <Ionicons name="image-outline" size={32} color="#CBD5E1" />
          <Image
            source={{ uri: imageUrl }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            cachePolicy="memory-disk"
            transition={200}
            recyclingKey={imageRecyclingKey}
            onError={() => setFailedImage({ item, url: imageUrl })}
          />
        </View>
      ) : (
        <View style={[styles.image, styles.imagePlaceholder]}>
          <Text style={styles.imagePlaceholderText}>No image available</Text>
        </View>
      )}

      <View style={styles.content}>
        <Text style={styles.title} numberOfLines={2}>
          {title}
        </Text>
        {vehicleType ? <Text style={styles.category}>{vehicleType}</Text> : null}

        {priceParts ? (
          <View style={styles.pricePill}>
            <Text style={styles.priceText}>
              {priceParts.period ? `${priceParts.amount}/${priceParts.period}` : priceParts.amount}
            </Text>
          </View>
        ) : (
          <Text style={styles.priceUnavailable}>Price not available</Text>
        )}

        {/* Hidden until the backend returns asset records, so availability is never made up */}
        {availabilityText ? (
          <View style={styles.infoRow}>
            <View style={[styles.statusDot, noneAvailable && styles.statusDotNone]} />
            <Text style={[styles.availabilityText, noneAvailable && styles.availabilityTextNone]}>
              {availabilityText}
            </Text>
          </View>
        ) : null}

        {locationText ? (
          <View style={styles.infoRow}>
            <Ionicons name="location-sharp" size={14} color="#64748B" style={styles.infoIcon} />
            <Text style={styles.pickupLocation} numberOfLines={1}>
              {locationText}
            </Text>
          </View>
        ) : null}

        {ratingText ? (
          <View style={styles.infoRow} accessibilityLabel={reviews > 0 ? `Rated ${rating.toFixed(1)} from ${reviews} reviews` : 'No reviews yet'}>
            <Ionicons name="star" size={14} color={reviews > 0 ? '#F59E0B' : '#CBD5E1'} style={styles.infoIcon} />
            <Text style={styles.ratingText}>{ratingText}</Text>
          </View>
        ) : null}
      </View>
    </>
  );

  // Only make the card tappable when the parent supplies a handler
  if (typeof onPress !== 'function') {
    return <View style={styles.card}>{cardContent}</View>;
  }

  return (
    <Pressable
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
      onPress={() => onPress(item)}
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${price ?? 'Price not available'}${availabilityText ? `, ${availabilityText}` : ''}`}
    >
      {cardContent}
    </Pressable>
  );
}

// Skip re-rendering when the item and onPress props are unchanged (shallow comparison)
export default React.memo(RentalCard);

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginHorizontal: 16,
    marginBottom: 16,
    // Clips the image to the card's rounded corners
    overflow: 'hidden',
    // Soft shadow from the design (iOS / Android)
    shadowColor: '#0F172A',
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  cardPressed: {
    opacity: 0.85,
  },
  image: {
    width: '100%',
    height: 190,
    // Shown while the image loads, then the image fades in over it (same colour as the no-image placeholder)
    backgroundColor: '#F1F5F9',
  },
  imagePlaceholder: {
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  imagePlaceholderText: {
    fontSize: 13,
    fontWeight: '500',
    color: '#94A3B8',
  },
  content: {
    paddingTop: 12,
    paddingBottom: 14,
    paddingHorizontal: 14,
  },
  title: {
    fontSize: 16,
    fontWeight: '600',
    color: '#0F172A',
    lineHeight: 22,
  },
  category: {
    marginTop: 2,
    fontSize: 12,
    color: '#64748B',
  },
  // Green price tag from the design
  pricePill: {
    alignSelf: 'flex-start',
    marginTop: 8,
    backgroundColor: '#10B981',
    borderRadius: 4,
    paddingVertical: 3,
    paddingHorizontal: 8,
  },
  priceText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#052E16',
  },
  priceUnavailable: {
    marginTop: 8,
    fontSize: 14,
    fontWeight: '500',
    color: '#64748B',
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
  },
  infoIcon: {
    marginRight: 4,
  },
  // Same green as "Available" in RentalAssetSummary; grey when nothing is available
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 6,
    backgroundColor: '#16A34A',
  },
  statusDotNone: {
    backgroundColor: '#94A3B8',
  },
  availabilityText: {
    fontSize: 13,
    fontWeight: '500',
    color: '#334155',
  },
  availabilityTextNone: {
    color: '#64748B',
  },
  ratingText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#334155',
  },
  pickupLocation: {
    flex: 1,
    fontSize: 13,
    color: '#64748B',
  },
});
