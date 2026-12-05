import React, { useMemo, useRef, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import { Ionicons } from '@expo/vector-icons';
import { getLoadedRental, parseRentalId } from '../services/rentalService';
import { formatRentalPrice, formatVehicleType, getRentalPriceParts, getValidImageUrl } from '../components/RentalCard';
import RentalPickupMap from '../components/RentalPickupMap';
import RentalAssetSummary from '../components/RentalAssetSummary';
import BookRentalModal from '../components/BookRentalModal';
import { getRentalDirectionsUrl } from '../utils/rentalDirections';
import { getAvailableAssetCount, getTotalAssetCount } from '../utils/rentalAssets';

const IMAGE_HEIGHT = 320;

// Trimmed text, or '' when the value is missing or not a string
function toText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

// Shown in place of the details when the rental cannot be displayed
function RentalUnavailable({ title, message, onGoBack, onBrowseRentals }) {
  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="dark" />
      <View style={styles.centered}>
        <Ionicons name="alert-circle-outline" size={48} color="#94A3B8" />
        <Text style={styles.errorTitle}>{title}</Text>
        <Text style={styles.errorText}>{message}</Text>
        <TouchableOpacity
          style={styles.goBackButton}
          onPress={onGoBack}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Text style={styles.goBackButtonText}>Go Back</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.browseButton}
          onPress={onBrowseRentals}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel="Browse rentals"
        >
          <Text style={styles.browseButtonText}>Browse Rentals</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

/**
 * Details of one rental listing, opened with /rentalDetails?id=<rental id>
 * The rental is read from the feed data already loaded in this session (there is no single-rental endpoint yet).
 */
export default function RentalDetailsScreen() {
  const router = useRouter();
  const { id: idParam } = useLocalSearchParams();

  const rentalId = parseRentalId(idParam);
  const rental = useMemo(() => (rentalId === null ? null : getLoadedRental(rentalId)), [rentalId]);

  // Remember which image url failed, so a different rental or url tries again (same approach as RentalCard)
  const [failedImageUrl, setFailedImageUrl] = useState(null);
  const [isBookModalVisible, setIsBookModalVisible] = useState(false);
  // True while a directions link is being opened, so rapid taps do not open Maps several times.
  // A ref, not state: it changes synchronously and needs no re-render or loading UI.
  const isOpeningDirections = useRef(false);
  // The note under the pickup map can be closed for as long as this screen is open
  const [showLocationNote, setShowLocationNote] = useState(true);

  const handleGoBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      // Opened directly (e.g. a link), so there is no screen to go back to
      router.replace('/rentals');
    }
  };

  // Returns to the rentals list if it is already open underneath, otherwise opens it in place of this screen
  const handleBrowseRentals = () => {
    router.dismissTo('/rentals');
  };

  if (rentalId === null) {
    return (
      <RentalUnavailable
        title="Invalid rental link"
        message="This link does not point to a rental. Please choose a rental from the rentals list."
        onGoBack={handleGoBack}
        onBrowseRentals={handleBrowseRentals}
      />
    );
  }

  // Details come from the rentals the list has loaded in this session; there is no single-rental request yet
  if (!rental) {
    return (
      <RentalUnavailable
        title="Rental not found"
        message="This rental may have been removed, or it hasn't been loaded in this session yet. Open it from the rentals list to see its details."
        onGoBack={handleGoBack}
        onBrowseRentals={handleBrowseRentals}
      />
    );
  }

  const title = toText(rental.title) || 'Untitled rental';
  const price = formatRentalPrice(rental.rentalPrice, rental.rentalPeriod);
  const priceParts = getRentalPriceParts(rental.rentalPrice, rental.rentalPeriod);
  const condition = toText(rental.condition);
  // vehicle is null for equipment rentals, so every read is optional
  const vehicleType = formatVehicleType(rental.vehicle?.vehicleType);
  const makeModel = toText(rental.vehicle?.makeModel);
  const pickupLocation = toText(rental.vehicle?.pickupLocationName);
  // null when the rental has no valid pickup coordinates, which hides the Get Directions button
  const directionsUrl = getRentalDirectionsUrl(rental);

  // Opens the Google Maps app when installed, otherwise Google Maps in the browser
  const handleGetDirections = async () => {
    if (!directionsUrl || isOpeningDirections.current) {
      return;
    }

    isOpeningDirections.current = true;
    try {
      await Linking.openURL(directionsUrl);
    } catch (error) {
      console.warn('Could not open directions:', error?.message);
      Alert.alert('Directions Unavailable', "We couldn't open Google Maps. Please try again later.");
    } finally {
      // Reset after success or failure, so the user can try again
      isOpeningDirections.current = false;
    }
  };

  const imageUrl = getValidImageUrl(rental.primaryImageUrl);
  const showImage = imageUrl !== null && failedImageUrl !== imageUrl;

  // Shown only when the rental has asset records, so availability is never made up
  const totalAssets = Array.isArray(rental.assets) ? getTotalAssetCount(rental.assets) : 0;
  const availableAssets = totalAssets > 0 ? getAvailableAssetCount(rental.assets) : 0;

  // Highlight tiles under the price; only values the rental actually has
  const highlights = [
    { key: 'condition', label: 'Condition', value: condition, icon: 'checkmark-circle' },
    { key: 'type', label: 'Type', value: vehicleType, icon: 'car-sport' },
  ].filter((item) => item.value);

  const details = [
    { label: 'Vehicle Type', value: vehicleType },
    { label: 'Make & Model', value: makeModel },
    { label: 'Condition', value: condition },
  ];

  return (
    <SafeAreaView style={styles.safeArea} edges={['bottom', 'left', 'right']}>
      <StatusBar style="light" />

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
        {/* 1. IMAGE */}
        <View style={styles.imageSection}>
          {showImage ? (
            <Image
              source={{ uri: imageUrl }}
              style={styles.rentalImage}
              contentFit="cover"
              cachePolicy="memory-disk"
              transition={200}
              onError={() => setFailedImageUrl(imageUrl)}
              accessibilityLabel={title}
            />
          ) : (
            <View style={[styles.rentalImage, styles.imagePlaceholder]}>
              <Ionicons name="car-outline" size={48} color="#94A3B8" />
              <Text style={styles.imagePlaceholderText}>No image available</Text>
            </View>
          )}

          {/* Overlay top bar, below the status bar */}
          <LinearGradient colors={['rgba(0,0,0,0.6)', 'transparent']} style={styles.gradientOverlay}>
            <SafeAreaView edges={['top']}>
              <View style={styles.overlayHeader}>
                <TouchableOpacity
                  style={styles.iconBtn}
                  onPress={handleGoBack}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel="Go back"
                >
                  <Ionicons name="arrow-back" size={22} color="#0F172A" />
                </TouchableOpacity>
              </View>
            </SafeAreaView>
          </LinearGradient>
        </View>

        {/* 2. RENTAL DETAILS */}
        <View style={styles.detailsContainer}>
          <Text style={styles.title}>{title}</Text>
          {vehicleType ? <Text style={styles.category}>{vehicleType}</Text> : null}

          {priceParts ? (
            <View style={styles.priceRow} accessible accessibilityLabel={price}>
              <View style={styles.pricePill}>
                <Text style={styles.priceText}>{priceParts.amount}</Text>
              </View>
              {priceParts.period ? <Text style={styles.pricePeriod}>/ {priceParts.period}</Text> : null}
            </View>
          ) : (
            <Text style={styles.priceUnavailable}>Price not available</Text>
          )}

          {totalAssets > 0 ? (
            <View style={styles.availabilityRow}>
              <View style={[styles.statusDot, availableAssets === 0 && styles.statusDotNone]} />
              <Text style={styles.availabilityText}>
                {availableAssets === 0 ? 'None available' : `${availableAssets} of ${totalAssets} available`}
              </Text>
            </View>
          ) : null}

          {highlights.length > 0 ? (
            <>
              <View style={styles.divider} />
              <View style={styles.highlightRow}>
                {highlights.map((item) => (
                  <View key={item.key} style={styles.highlight} accessible accessibilityLabel={`${item.label}: ${item.value}`}>
                    <View style={styles.highlightIcon}>
                      <Ionicons name={item.icon} size={20} color="#10B981" />
                    </View>
                    <Text style={styles.highlightLabel}>{item.label}</Text>
                    <Text style={styles.highlightValue} numberOfLines={1}>
                      {item.value}
                    </Text>
                  </View>
                ))}
              </View>
            </>
          ) : null}

          <View style={styles.divider} />

          {/* Specifications */}
          <Text style={styles.sectionTitle}>Specifications</Text>
          <View style={styles.detailsTable}>
            {details.map((item, index) => (
              <View key={item.label}>
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>{item.label}</Text>
                  {item.value ? (
                    <Text style={styles.detailValue} numberOfLines={2}>
                      {item.value}
                    </Text>
                  ) : (
                    <Text style={styles.detailValueMissing}>Not specified</Text>
                  )}
                </View>
                {index < details.length - 1 ? <View style={styles.detailRowDivider} /> : null}
              </View>
            ))}
          </View>

          {/* Physical assets: renders nothing until the backend returns asset records for the rental */}
          <RentalAssetSummary assets={rental.assets} style={styles.assetSummary} />

          <View style={styles.divider} />

          {/* Pickup location */}
          <Text style={styles.sectionTitle}>Pickup Location</Text>
          {/* Equipment rentals have vehicle: null, so the map shows its "unavailable" message */}
          <RentalPickupMap
            latitude={rental.vehicle?.latitude}
            longitude={rental.vehicle?.longitude}
            locationName={pickupLocation}
          />
          <View style={styles.locationRow}>
            <Ionicons name="location-sharp" size={18} color="#64748B" style={styles.locationIcon} />
            {pickupLocation ? (
              <Text style={styles.locationText}>{pickupLocation}</Text>
            ) : (
              <Text style={styles.locationMissing}>Pickup location not provided</Text>
            )}
          </View>
          {/* On its own line under the location name, so it never pushes past the screen edge */}
          {directionsUrl ? (
            <TouchableOpacity
              style={styles.directionsLink}
              onPress={handleGetDirections}
              activeOpacity={0.7}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={pickupLocation ? `Get directions to ${pickupLocation}` : 'Get directions to the pickup location'}
              accessibilityHint="Opens directions in Google Maps"
            >
              <Ionicons name="navigate" size={14} color="#2563EB" style={styles.directionsIcon} />
              <Text style={styles.directionsLinkText}>Get Directions</Text>
            </TouchableOpacity>
          ) : null}
          {showLocationNote ? (
            <View style={styles.locationNote}>
              <Ionicons name="information-circle" size={18} color="#2563EB" style={styles.locationNoteIcon} />
              <Text style={styles.locationNoteText}>
                This is the provider-specified location. Real-time GPS tracking is not available.
              </Text>
              <TouchableOpacity
                onPress={() => setShowLocationNote(false)}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="Dismiss location note"
              >
                <Ionicons name="close" size={18} color="#64748B" />
              </TouchableOpacity>
            </View>
          ) : null}
        </View>
      </ScrollView>

      {/* 3. FIXED BOTTOM BOOKING BAR */}
      <View style={styles.bottomBar}>
        <View style={styles.bottomBarPriceCol}>
          <Text style={styles.bottomBarPriceLabel}>Rental Rate</Text>
          <Text style={styles.bottomBarPriceValue} numberOfLines={1}>
            {price || 'Contact for rate'}
          </Text>
        </View>

        <TouchableOpacity
          style={styles.bookNowButton}
          onPress={() => setIsBookModalVisible(true)}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel="Book this rental"
        >
          <Ionicons name="calendar" size={18} color="#FFFFFF" style={styles.bookNowIcon} />
          <Text style={styles.bookNowButtonText}>Book Now</Text>
        </TouchableOpacity>
      </View>

      {/* 4. BOOK RENTAL MODAL */}
      <BookRentalModal
        visible={isBookModalVisible}
        onClose={() => setIsBookModalVisible(false)}
        rental={rental}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  scrollContent: {
    paddingBottom: 90,
  },

  // --- IMAGE STYLES ---
  imageSection: {
    width: '100%',
    height: IMAGE_HEIGHT,
    position: 'relative',
    backgroundColor: '#E2E8F0',
  },
  rentalImage: {
    width: '100%',
    height: IMAGE_HEIGHT,
  },
  imagePlaceholder: {
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  imagePlaceholderText: {
    marginTop: 8,
    fontSize: 13,
    fontWeight: '500',
    color: '#94A3B8',
  },
  gradientOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingTop: 15,
    paddingBottom: 40,
    zIndex: 10,
  },
  overlayHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 15,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    alignItems: 'center',
    justifyContent: 'center',
  },

  // --- DETAILS STYLES ---
  detailsContainer: {
    padding: 20,
  },
  title: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#0F172A',
  },
  category: {
    marginTop: 2,
    fontSize: 12,
    color: '#64748B',
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 10,
  },
  // Green price tag from the design
  pricePill: {
    backgroundColor: '#10B981',
    borderRadius: 4,
    paddingVertical: 2,
    paddingHorizontal: 8,
  },
  priceText: {
    fontSize: 24,
    fontWeight: '800',
    color: '#052E16',
  },
  pricePeriod: {
    marginLeft: 8,
    fontSize: 15,
    color: '#64748B',
  },
  priceUnavailable: {
    marginTop: 10,
    fontSize: 16,
    fontWeight: '600',
    color: '#64748B',
  },
  availabilityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 10,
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
    fontSize: 14,
    color: '#334155',
  },
  highlightRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
  },
  highlight: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 4,
  },
  highlightIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#D1FAE5',
  },
  highlightLabel: {
    marginTop: 6,
    fontSize: 12,
    color: '#64748B',
  },
  highlightValue: {
    marginTop: 2,
    fontSize: 14,
    fontWeight: '600',
    color: '#0F172A',
  },
  divider: {
    height: 1,
    backgroundColor: '#E2E8F0',
    marginVertical: 14,
  },
  // Draws the same line as divider above the summary, so the line only exists when the summary is shown
  assetSummary: {
    marginTop: 14,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 12,
  },
  detailsTable: {
    marginTop: 4,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
  },
  detailLabel: {
    fontSize: 15,
    color: '#64748B',
    fontWeight: '400',
    marginRight: 16,
  },
  detailValue: {
    flexShrink: 1,
    fontSize: 15,
    fontWeight: '600',
    color: '#0F172A',
    textAlign: 'right',
  },
  detailValueMissing: {
    fontSize: 15,
    color: '#94A3B8',
  },
  detailRowDivider: {
    height: 1,
    backgroundColor: '#F1F5F9',
  },

  // --- LOCATION STYLES ---
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
  },
  locationIcon: {
    marginRight: 6,
  },
  locationText: {
    flex: 1,
    fontSize: 15,
    fontWeight: '500',
    color: '#0F172A',
  },
  locationMissing: {
    flex: 1,
    fontSize: 15,
    color: '#64748B',
  },
  // Lined up with the location name above (icon 18 + gap 6); shrinks and wraps instead of overflowing
  directionsLink: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    flexShrink: 1,
    maxWidth: '100%',
    minHeight: 44,
    marginLeft: 24,
  },
  directionsIcon: {
    marginRight: 4,
  },
  directionsLinkText: {
    flexShrink: 1,
    fontSize: 14,
    fontWeight: '600',
    color: '#2563EB',
  },
  locationNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginTop: 8,
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#BFDBFE',
    backgroundColor: '#EFF6FF',
  },
  locationNoteIcon: {
    marginRight: 8,
  },
  locationNoteText: {
    flex: 1,
    marginRight: 8,
    fontSize: 13,
    lineHeight: 18,
    color: '#1E3A8A',
  },

  // --- ERROR STATE STYLES ---
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  errorTitle: {
    marginTop: 12,
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
    textAlign: 'center',
  },
  errorText: {
    marginTop: 8,
    fontSize: 14,
    color: '#64748B',
    textAlign: 'center',
  },
  // Same minimum width as browseButton, so the stacked buttons line up
  goBackButton: {
    minWidth: 180,
    alignItems: 'center',
    marginTop: 20,
    backgroundColor: '#2563EB',
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 32,
  },
  goBackButtonText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  browseButton: {
    minWidth: 180,
    alignItems: 'center',
    marginTop: 12,
    borderWidth: 1.5,
    borderColor: '#2563EB',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 32,
  },
  browseButtonText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#2563EB',
  },

  // --- FIXED BOTTOM BOOKING BAR STYLES ---
  bottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: Platform.OS === 'ios' ? 28 : 14,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 8,
  },
  bottomBarPriceCol: {
    flex: 1,
    marginRight: 16,
  },
  bottomBarPriceLabel: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '500',
  },
  bottomBarPriceValue: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
    marginTop: 2,
  },
  bookNowButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#2563EB',
    paddingHorizontal: 24,
    paddingVertical: 14,
    borderRadius: 14,
    minWidth: 140,
    shadowColor: '#2563EB',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 4,
  },
  bookNowIcon: {
    marginRight: 8,
  },
  bookNowButtonText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
