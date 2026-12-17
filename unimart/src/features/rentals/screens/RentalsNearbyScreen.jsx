import Image from '../../../components/AppImage';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
<<<<<<< HEAD
import { View, Text, Pressable, FlatList, ActivityIndicator, StyleSheet, Linking, Alert } from 'react-native';
import { Image } from 'expo-image';
=======
import { View, Text, Pressable, FlatList, ActivityIndicator, StyleSheet } from 'react-native';
>>>>>>> 775a76eaf99d3bd532dc2831eeaed754e2504b77
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AerialRentalMap from '../components/AerialRentalMap';
import { getRentalCoordinate } from '../components/RentalMap';
import { getRentalDirectionsUrl } from '../utils/rentalDirections';
import RentalSearchFilterModal from '../components/RentalSearchFilterModal';
import { formatRentalPrice, getValidImageUrl } from '../components/RentalCard';
import { getRentalErrorMessage, searchRentals } from '../services/rentalService';
import { countActiveFilters, parseSearchFilters, toLocalIsoString } from '../utils/rentalSearch';
import { getRenterLocation, hasLocationPermission } from '../utils/deviceLocation';

// The backend's largest page; the map shows one page of the nearest rentals
const NEARBY_LIMIT = 50;
// Bottom sheet card size; fixed so the list can scroll straight to the card of a tapped pin
const CARD_WIDTH = 200;
const CARD_GAP = 12;
const SHEET_SIDE_PADDING = 16;
// Sheet height above the safe area: handle, title row and one row of cards
const SHEET_BASE_HEIGHT = 300;
// Floating list button (56) and its gap above the sheet
const FAB_SIZE = 56;
const FAB_GAP = 16;

const keyExtractor = (item) => String(item.id);
const getItemLayout = (_data, index) => ({
  length: CARD_WIDTH + CARD_GAP,
  offset: SHEET_SIDE_PADDING + (CARD_WIDTH + CARD_GAP) * index,
  index,
});

const rentalCountLabel = (count) => (count === 1 ? '1 rental' : `${count.toLocaleString('en-US')} rentals`);

// "2.3 km" under 10 km, whole kilometres above, as on the design's cards
function formatDistance(distanceKm) {
  if (!Number.isFinite(distanceKm)) return null;
  return `${distanceKm < 10 ? distanceKm.toFixed(1) : Math.round(distanceKm)} km`;
}

/**
 * One rental in the bottom sheet: photo, title, price, distance (or pickup place) and provider rating
 * Memoized: re-renders only when its rental, selection or press handler changes
 */
const NearbyRentalCard = React.memo(function NearbyRentalCard({ item, selected, onPress }) {
  const imageUrl = getValidImageUrl(item?.primaryImageUrl);
  const [failedUrl, setFailedUrl] = useState(null);
  const showImage = imageUrl !== null && failedUrl !== imageUrl;

  const title = typeof item?.title === 'string' && item.title.trim() ? item.title.trim() : 'Untitled rental';
  const price = formatRentalPrice(item?.rentalPrice, item?.rentalPeriod);
  const rawPickup = item?.vehicle?.pickupLocationName ?? item?.equipment?.pickupLocationName;
  const pickup = typeof rawPickup === 'string' ? rawPickup.trim() : '';
  const placeText = formatDistance(item?.search?.distanceKm) ?? pickup;

  const reviews = Number.isInteger(item?.provider?.totalReviews) ? item.provider.totalReviews : null;
  const rating = Number(item?.provider?.overallRating);
  const ratingText = reviews === null ? null : reviews > 0 && Number.isFinite(rating) ? rating.toFixed(1) : 'New';

  return (
    <Pressable
      style={({ pressed }) => [styles.card, selected && styles.cardSelected, pressed && styles.cardPressed]}
      onPress={() => onPress(item)}
      accessibilityRole="button"
      accessibilityLabel={[title, price ?? 'Price not available', placeText, ratingText && `rated ${ratingText}`]
        .filter(Boolean)
        .join(', ')}
      accessibilityHint="Opens the rental details"
    >
      <View style={styles.cardImage}>
        {showImage ? (
          <Image rental
            source={{ uri: imageUrl }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            cachePolicy="memory-disk"

            recyclingKey={String(item.id)}
            onError={() => setFailedUrl(imageUrl)}
          />
        ) : (
          <Ionicons name="image-outline" size={28} color="#CBD5E1" />
        )}
      </View>
      <View style={styles.cardBody}>
        <Text style={styles.cardTitle} numberOfLines={1}>
          {title}
        </Text>
        <Text style={price ? styles.cardPrice : styles.cardPriceUnavailable} numberOfLines={1}>
          {price ?? 'Price not available'}
        </Text>
        <View style={styles.cardFooter}>
          {placeText ? (
            <View style={styles.cardPlace}>
              <Ionicons name="location-sharp" size={14} color="#64748B" />
              <Text style={styles.cardPlaceText} numberOfLines={1}>
                {placeText}
              </Text>
            </View>
          ) : (
            <View style={styles.cardPlace} />
          )}
          {ratingText ? (
            <View style={styles.cardRating}>
              <Ionicons name="star" size={14} color="#F59E0B" />
              <Text style={styles.cardRatingText}>{ratingText}</Text>
            </View>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
});

/**
 * Rentals Near You (design: map with photo pins and a bottom sheet of rentals). Opened from the Rentals list's map
 * icons with that list's search; shows the nearest rentals when the renter's location is known (permission already
 * granted; this screen never asks for it), otherwise the same search by relevance.
 */
export default function RentalsNearbyScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams();
  const initialFilters = useMemo(() => parseSearchFilters(params.filters), [params.filters]);

  const [filters, setFilters] = useState(initialFilters);
  const [rentals, setRentals] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [filterSheetVisible, setFilterSheetVisible] = useState(false);
  const latestRequestId = useRef(0);
  const listRef = useRef(null);

  const hasLocation = Number.isFinite(filters.latitude) && Number.isFinite(filters.longitude);

  const runSearch = useCallback(async (next) => {
    const requestId = ++latestRequestId.current;
    setLoading(true);
    setError(null);
    const located = Number.isFinite(next.latitude) && Number.isFinite(next.longitude);
    try {
      const result = await searchRentals(
        { ...next, startDate: toLocalIsoString(next.startDate), endDate: toLocalIsoString(next.endDate) },
        { sortBy: located ? 'distance' : 'relevance', page: 1, limit: NEARBY_LIMIT }
      );
      // A newer search, or leaving the screen, makes this result outdated
      if (requestId !== latestRequestId.current) return;
      setRentals(result.rentals);
      setTotal(result.pagination.total);
      // Keep the selection only while that rental is still in the results
      setSelectedId((current) => (result.rentals.some((rental) => String(rental.id) === current) ? current : null));
    } catch (searchError) {
      if (requestId !== latestRequestId.current) return;
      setError(getRentalErrorMessage(searchError, "Couldn't load rentals near you."));
    } finally {
      if (requestId === latestRequestId.current) setLoading(false);
    }
  }, []);

  // First load: the list's search, plus the renter's location when permission was already granted
  useEffect(() => {
    let mounted = true;
    (async () => {
      let start = initialFilters;
      if (!Number.isFinite(start.latitude) && (await hasLocationPermission())) {
        const result = await getRenterLocation();
        if (result.ok) start = { ...start, latitude: result.latitude, longitude: result.longitude };
      }
      if (!mounted) return;
      setFilters(start);
      runSearch(start);
    })();
    return () => {
      mounted = false;
      latestRequestId.current += 1;
    };
  }, [initialFilters, runSearch]);

  const applyFilters = (changes) => {
    const next = { ...filters, ...changes };
    setFilters(next);
    runSearch(next);
  };

  const goBackToList = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/rentals');
  }, [router]);

  const openRentalDetails = useCallback(
    (rental) => router.push({ pathname: '/rentalDetails', params: { id: String(rental.id) } }),
    [router]
  );

  // Tapping a pin shows where to pick it up, highlights its card and scrolls it into view; tapping it again hides it
  const selectRentalOnMap = useCallback(
    (rental) => {
      const id = String(rental.id);
      if (id === selectedId) {
        setSelectedId(null);
        return;
      }
      setSelectedId(id);
      const index = rentals.findIndex((item) => String(item.id) === id);
      if (index >= 0) listRef.current?.scrollToIndex({ index, animated: true, viewPosition: 0.5 });
    },
    [rentals, selectedId]
  );

  const openDirections = useCallback(async (rental) => {
    const url = getRentalDirectionsUrl(rental);
    if (!url) return;
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert('Could Not Open Maps', 'Directions could not be opened on this phone.');
    }
  }, []);

  // Rentals with a pickup point on the map (equipment listings have only a place name)
  const mapPins = useMemo(
    () =>
      rentals
        .map((rental) => ({ rental, coordinate: getRentalCoordinate(rental) }))
        .filter((item) => item.coordinate)
        .map(({ rental, coordinate }) => ({ rental, latitude: coordinate.latitude, longitude: coordinate.longitude })),
    [rentals]
  );
  const selectedRental = mapPins.find((pin) => String(pin.rental.id) === selectedId)?.rental ?? null;

  const sheetHeight = SHEET_BASE_HEIGHT + insets.bottom;
  // Stable objects so the memoized map does not re-render on unrelated state changes
  const mapPadding = useMemo(
    () => ({ top: insets.top + 64, right: 60, bottom: sheetHeight + FAB_SIZE + FAB_GAP, left: 0 }),
    [insets.top, sheetHeight]
  );
  const userLocation = useMemo(
    () => (hasLocation ? { latitude: filters.latitude, longitude: filters.longitude } : null),
    [hasLocation, filters.latitude, filters.longitude]
  );

  const renderCard = useCallback(
    ({ item }) => <NearbyRentalCard item={item} selected={String(item.id) === selectedId} onPress={openRentalDetails} />,
    [selectedId, openRentalDetails]
  );

  const unmappedCount = rentals.length - mapPins.length;
  const activeFilterCount = countActiveFilters(filters);

  let sheetBody;
  if (loading && rentals.length === 0) {
    sheetBody = (
      <View style={styles.sheetStatus}>
        <ActivityIndicator size="small" color="#2563EB" />
        <Text style={styles.sheetStatusText}>Finding rentals near you...</Text>
      </View>
    );
  } else if (error && rentals.length === 0) {
    sheetBody = (
      <View style={styles.sheetStatus} accessibilityRole="alert">
        <Text style={styles.sheetErrorText}>{error}</Text>
        <Pressable
          style={({ pressed }) => [styles.retryButton, pressed && styles.cardPressed]}
          onPress={() => runSearch(filters)}
          accessibilityRole="button"
        >
          <Text style={styles.retryButtonText}>Retry</Text>
        </Pressable>
      </View>
    );
  } else if (rentals.length === 0) {
    sheetBody = (
      <View style={styles.sheetStatus}>
        <Text style={styles.sheetStatusText}>No rentals match your search.</Text>
      </View>
    );
  } else {
    sheetBody = (
      <FlatList
        ref={listRef}
        horizontal
        data={rentals}
        keyExtractor={keyExtractor}
        renderItem={renderCard}
        getItemLayout={getItemLayout}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.cardList}
        ItemSeparatorComponent={CardGap}
        style={loading ? styles.dimmed : undefined}
      />
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar style="dark" />

      <AerialRentalMap
        pins={mapPins}
        selectedId={selectedId}
        onPinPress={selectRentalOnMap}
        padding={mapPadding}
        userLocation={userLocation}
        style={StyleSheet.absoluteFill}
        callout={
          selectedRental ? (
            <PinCallout
              rental={selectedRental}
              onDirections={openDirections}
              onOpen={openRentalDetails}
              onClose={() => setSelectedId(null)}
            />
          ) : null
        }
      />

      {/* Floating header from the design: back, title pill and filters */}
      <View style={[styles.header, { top: insets.top + 8 }]} pointerEvents="box-none">
        <Pressable
          style={({ pressed }) => [styles.roundButton, pressed && styles.roundButtonPressed]}
          onPress={goBackToList}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Back to the rentals list"
        >
          <Ionicons name="arrow-back" size={22} color="#0F172A" />
        </Pressable>
        <View style={styles.titlePill}>
          <Text style={styles.title} accessibilityRole="header" numberOfLines={1}>
            Rentals Near You
          </Text>
        </View>
        <Pressable
          style={({ pressed }) => [styles.roundButton, pressed && styles.roundButtonPressed]}
          onPress={() => setFilterSheetVisible(true)}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={activeFilterCount > 0 ? `Filters, ${activeFilterCount} active` : 'Filters'}
        >
          <Ionicons name="options-outline" size={22} color="#0F172A" />
          {activeFilterCount > 0 ? (
            <View style={styles.filterBadge}>
              <Text style={styles.filterBadgeText}>{activeFilterCount}</Text>
            </View>
          ) : null}
        </Pressable>
      </View>

      {/* Back to the list view */}
      <Pressable
        style={({ pressed }) => [styles.fab, { bottom: sheetHeight + FAB_GAP }, pressed && styles.roundButtonPressed]}
        onPress={goBackToList}
        accessibilityRole="button"
        accessibilityLabel="Show the rentals list"
      >
        <Ionicons name="list" size={24} color="#FFFFFF" />
      </Pressable>

      <View style={[styles.sheet, { height: sheetHeight, paddingBottom: insets.bottom }]}>
        <View style={styles.sheetHandle} />
        <View style={styles.sheetHeader}>
          <Text style={styles.sheetTitle} accessibilityRole="header">
            {rentals.length > 0 || !loading
              ? `${rentalCountLabel(total)}${hasLocation ? ' nearby' : ''}`
              : 'Rentals near you'}
          </Text>
          {loading && rentals.length > 0 ? <ActivityIndicator size="small" color="#2563EB" /> : null}
        </View>
        {/* Equipment has no map location, so some results can be in the list without a pin */}
        {unmappedCount > 0 || total > rentals.length ? (
          <Text style={styles.sheetNote}>
            {[
              total > rentals.length ? `Showing the ${rentals.length} nearest` : null,
              unmappedCount > 0 ? `${unmappedCount} without a map pin` : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        ) : null}
        {error && rentals.length > 0 ? (
          <Text style={styles.sheetErrorNote} accessibilityRole="alert">{`Couldn't update the results. ${error}`}</Text>
        ) : null}
        {sheetBody}
      </View>

      <RentalSearchFilterModal
        visible={filterSheetVisible}
        onClose={() => setFilterSheetVisible(false)}
        onApply={applyFilters}
        currentFilters={filters}
      />
    </View>
  );
}

/**
 * Bubble above a tapped pin: where to pick the rental up, with directions and a link to its details
 */
function PinCallout({ rental, onDirections, onOpen, onClose }) {
  const title = typeof rental.title === 'string' && rental.title.trim() ? rental.title.trim() : 'Rental';
  const place = typeof rental.vehicle?.pickupLocationName === 'string' ? rental.vehicle.pickupLocationName.trim() : '';
  const distance = formatDistance(rental.search?.distanceKm);
  const price = formatRentalPrice(rental.rentalPrice, rental.rentalPeriod);
  return (
    <View style={styles.callout}>
      <View style={styles.calloutHeader}>
        <Text style={styles.calloutTitle} numberOfLines={1}>
          {title}
        </Text>
        <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close">
          <Ionicons name="close" size={16} color="#64748B" />
        </Pressable>
      </View>
      <View style={styles.calloutPlaceRow}>
        <Ionicons name="location-sharp" size={13} color="#2563EB" />
        <Text style={styles.calloutPlace} numberOfLines={2}>
          {[place || 'Pickup point', distance].filter(Boolean).join(' · ')}
        </Text>
      </View>
      {price ? <Text style={styles.calloutPrice}>{price}</Text> : null}
      <View style={styles.calloutActions}>
        <Pressable
          style={({ pressed }) => [styles.calloutButton, styles.calloutButtonPrimary, pressed && styles.cardPressed]}
          onPress={() => onDirections(rental)}
          accessibilityRole="button"
          accessibilityLabel={`Get directions to ${place || title}`}
        >
          <Ionicons name="navigate" size={13} color="#FFFFFF" />
          <Text style={styles.calloutButtonPrimaryText}>Directions</Text>
        </Pressable>
        <Pressable
          style={({ pressed }) => [styles.calloutButton, pressed && styles.cardPressed]}
          onPress={() => onOpen(rental)}
          accessibilityRole="button"
          accessibilityLabel={`View ${title}`}
        >
          <Text style={styles.calloutButtonText}>View</Text>
        </Pressable>
      </View>
      <View style={styles.calloutArrow} />
    </View>
  );
}

function CardGap() {
  return <View style={{ width: CARD_GAP }} />;
}

const shadow = {
  shadowColor: '#0F172A',
  shadowOpacity: 0.15,
  shadowRadius: 8,
  shadowOffset: { width: 0, height: 2 },
  elevation: 4,
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#E2E8F0',
  },
  callout: {
    width: 240,
    padding: 10,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    ...shadow,
  },
  calloutHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  calloutTitle: {
    flex: 1,
    marginRight: 8,
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  calloutPlaceRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginTop: 4,
  },
  calloutPlace: {
    flex: 1,
    marginLeft: 3,
    fontSize: 12,
    color: '#475569',
  },
  calloutPrice: {
    marginTop: 3,
    fontSize: 13,
    fontWeight: '700',
    color: '#2563EB',
  },
  calloutActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
  },
  calloutButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#2563EB',
  },
  calloutButtonPrimary: {
    backgroundColor: '#2563EB',
  },
  calloutButtonText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#2563EB',
  },
  calloutButtonPrimaryText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  calloutArrow: {
    position: 'absolute',
    bottom: -8,
    alignSelf: 'center',
    width: 0,
    height: 0,
    borderLeftWidth: 8,
    borderRightWidth: 8,
    borderTopWidth: 8,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderTopColor: '#FFFFFF',
  },
  header: {
    position: 'absolute',
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  roundButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    ...shadow,
  },
  roundButtonPressed: {
    opacity: 0.8,
  },
  titlePill: {
    flexShrink: 1,
    marginHorizontal: 12,
    paddingHorizontal: 20,
    height: 48,
    borderRadius: 24,
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    ...shadow,
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
  },
  filterBadge: {
    position: 'absolute',
    top: 4,
    right: 4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#2563EB',
  },
  filterBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  fab: {
    position: 'absolute',
    right: 20,
    width: FAB_SIZE,
    height: FAB_SIZE,
    borderRadius: FAB_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#2563EB',
    ...shadow,
  },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    backgroundColor: '#FFFFFF',
    ...shadow,
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 48,
    height: 5,
    borderRadius: 3,
    marginTop: 10,
    backgroundColor: '#CBD5E1',
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 14,
  },
  sheetTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#0F172A',
  },
  sheetNote: {
    paddingHorizontal: 20,
    paddingTop: 2,
    fontSize: 13,
    color: '#64748B',
  },
  sheetErrorNote: {
    paddingHorizontal: 20,
    paddingTop: 4,
    fontSize: 13,
    color: '#B91C1C',
  },
  sheetStatus: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    gap: 10,
  },
  sheetStatusText: {
    fontSize: 14,
    color: '#64748B',
    textAlign: 'center',
  },
  sheetErrorText: {
    fontSize: 14,
    color: '#B91C1C',
    textAlign: 'center',
  },
  retryButton: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#2563EB',
  },
  retryButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  dimmed: {
    opacity: 0.6,
  },
  cardList: {
    paddingHorizontal: SHEET_SIDE_PADDING,
    paddingTop: 14,
    paddingBottom: 8,
  },
  card: {
    width: CARD_WIDTH,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
  },
  cardSelected: {
    borderWidth: 2,
    borderColor: '#2563EB',
  },
  cardPressed: {
    opacity: 0.85,
  },
  cardImage: {
    height: 110,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F1F5F9',
  },
  cardBody: {
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: '#0F172A',
  },
  cardPrice: {
    marginTop: 4,
    fontSize: 15,
    fontWeight: '700',
    color: '#2563EB',
  },
  cardPriceUnavailable: {
    marginTop: 4,
    fontSize: 13,
    color: '#64748B',
  },
  cardFooter: {
    marginTop: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cardPlace: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    marginRight: 8,
  },
  cardPlaceText: {
    flexShrink: 1,
    marginLeft: 2,
    fontSize: 13,
    color: '#64748B',
  },
  cardRating: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  cardRatingText: {
    marginLeft: 3,
    fontSize: 13,
    fontWeight: '600',
    color: '#0F172A',
  },
});
