import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert, Platform, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import { Ionicons } from '@expo/vector-icons';
import {
  getCurrentProviderId,
  getLoadedRental,
  getRentalById,
  getRentalErrorMessage,
  parseRentalId,
} from '../services/rentalService';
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

// Lines of a description shown before "Read More"
const DESCRIPTION_PREVIEW_LINES = 4;
// A description longer than this (or with more line breaks than preview lines) gets a "Read More" toggle.
// Measured from the text, because a truncated Text only reports its visible lines.
const DESCRIPTION_PREVIEW_CHARACTERS = 180;

// Shown in place of the details when the rental cannot be displayed
function RentalUnavailable({ title, message, onGoBack, onBrowseRentals, onRetry }) {
  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="dark" />
      <View style={styles.centered}>
        <Ionicons name="alert-circle-outline" size={48} color="#94A3B8" />
        <Text style={styles.errorTitle}>{title}</Text>
        <Text style={styles.errorText}>{message}</Text>
        {onRetry ? (
          <TouchableOpacity
            style={styles.goBackButton}
            onPress={onRetry}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Try loading the rental again"
          >
            <Text style={styles.goBackButtonText}>Try Again</Text>
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity
          style={onRetry ? styles.browseButton : styles.goBackButton}
          onPress={onGoBack}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Text style={onRetry ? styles.browseButtonText : styles.goBackButtonText}>Go Back</Text>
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

// One owner action button in the "Manage Listing" card
function ManageButton({ icon, label, onPress }) {
  return (
    <TouchableOpacity style={styles.manageButton} onPress={onPress} activeOpacity={0.8} accessibilityRole="button" accessibilityLabel={label}>
      <Ionicons name={icon} size={18} color="#2563EB" style={styles.manageButtonIcon} />
      <Text style={styles.manageButtonText}>{label}</Text>
    </TouchableOpacity>
  );
}

/**
 * Details of one rental listing, opened with /rentalDetails?id=<rental id>
 * A copy already loaded (feed, create, edit) is shown straight away; the current version, with description and
 * every physical asset, is fetched from GET /api/rentals/:id each time the screen comes into view, so it is up to
 * date after the owner edits the listing, its assets or its pickup location.
 */
export default function RentalDetailsScreen() {
  const router = useRouter();
  const { id: idParam } = useLocalSearchParams();

  const rentalId = parseRentalId(idParam);
  const [rental, setRental] = useState(() => (rentalId === null ? null : getLoadedRental(rentalId)));
  const [loading, setLoading] = useState(rentalId !== null);
  // { status, message } of the last failed request; null after a successful one
  const [loadError, setLoadError] = useState(null);
  // Whether the logged-in provider owns this listing (decides the management buttons; the backend checks again)
  const [isOwner, setIsOwner] = useState(false);
  const [descriptionExpanded, setDescriptionExpanded] = useState(false);
  // Each request gets an id; only the latest one may update the screen
  const requestIdRef = useRef(0);

  // A different id in the route (e.g. a link to another rental) starts from that rental's loaded copy
  const [shownRentalId, setShownRentalId] = useState(rentalId);
  if (shownRentalId !== rentalId) {
    setShownRentalId(rentalId);
    setRental(rentalId === null ? null : getLoadedRental(rentalId));
    setLoadError(null);
  }

  const loadRental = useCallback(async () => {
    if (rentalId === null) return;
    const requestId = ++requestIdRef.current;
    setLoading(true);
    try {
      const fresh = await getRentalById(rentalId);
      if (requestId !== requestIdRef.current) return;
      setRental(fresh);
      setLoadError(null);
    } catch (error) {
      if (requestId !== requestIdRef.current) return;
      if (error?.status === 404) {
        // Removed or deactivated: a copy loaded earlier must not keep showing it as available
        setRental(null);
      }
      setLoadError({ status: error?.status, message: getRentalErrorMessage(error, 'Could not load this rental.') });
    } finally {
      if (requestId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, [rentalId]);

  useFocusEffect(
    useCallback(() => {
      loadRental();
      return () => {
        // Leaving the screen makes a request still in flight outdated
        requestIdRef.current += 1;
      };
    }, [loadRental])
  );

  const providerId = rental?.provider?.id;
  useEffect(() => {
    let active = true;
    getCurrentProviderId().then((currentProviderId) => {
      if (active) setIsOwner(currentProviderId !== null && currentProviderId === providerId);
    });
    return () => {
      active = false;
    };
  }, [providerId]);

  // Remember which image url failed, so a different rental or url tries again (same approach as RentalCard)
  const [failedImageUrl, setFailedImageUrl] = useState(null);
  // The url whose image has finished loading; until then a spinner shows under the image
  const [loadedImageUrl, setLoadedImageUrl] = useState(null);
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

  if (!rental) {
    if (loading || !loadError) {
      return (
        <SafeAreaView style={styles.safeArea}>
          <StatusBar style="dark" />
          <View style={styles.centered}>
            <ActivityIndicator size="large" color="#2563EB" />
            <Text style={styles.errorText}>Loading rental...</Text>
          </View>
        </SafeAreaView>
      );
    }
    if (loadError.status === 404) {
      return (
        <RentalUnavailable
          title="Rental not found"
          message="This rental may have been removed or is no longer available."
          onGoBack={handleGoBack}
          onBrowseRentals={handleBrowseRentals}
        />
      );
    }
    return (
      <RentalUnavailable
        title="Couldn't load rental"
        message={loadError.message}
        onGoBack={handleGoBack}
        onBrowseRentals={handleBrowseRentals}
        onRetry={loadRental}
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
  // Vehicle listings keep their pickup location with the vehicle details, equipment listings with the equipment details
  const pickupLocation = toText(rental.vehicle?.pickupLocationName) || toText(rental.equipment?.pickupLocationName);
  const description = toText(rental.description);
  const specifications = toText(rental.vehicle?.specifications) || toText(rental.equipment?.specifications);
  const equipmentType = rental.equipment?.equipmentType ? formatVehicleType(rental.equipment.equipmentType) : null;
  const categoryName = toText(rental.category?.name);
  const isLongDescription =
    description.length > DESCRIPTION_PREVIEW_CHARACTERS || description.split('\n').length > DESCRIPTION_PREVIEW_LINES;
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
  const imageLoading = showImage && loadedImageUrl !== imageUrl;

  // Shown only when the rental has asset records, so availability is never made up
  const totalAssets = Array.isArray(rental.assets) ? getTotalAssetCount(rental.assets) : 0;
  const availableAssets = totalAssets > 0 ? getAvailableAssetCount(rental.assets) : 0;

  // Highlight tiles under the price; only values the rental actually has
  const highlights = [
    { key: 'condition', label: 'Condition', value: condition, icon: 'checkmark-circle' },
    { key: 'type', label: 'Type', value: vehicleType, icon: 'car-sport' },
  ].filter((item) => item.value);

  // Equipment listings have no vehicle fields; their rows describe the equipment instead
  const details =
    rental.itemType === 'EQUIPMENT'
      ? [
          { label: 'Equipment Type', value: equipmentType },
          { label: 'Category', value: categoryName },
          { label: 'Condition', value: condition },
        ]
      : [
          { label: 'Vehicle Type', value: vehicleType },
          { label: 'Make & Model', value: makeModel },
          { label: 'Condition', value: condition },
        ];

  const openOwnerRoute = (pathname) => router.push({ pathname, params: { id: String(rental.id) } });

  return (
    <SafeAreaView style={styles.safeArea} edges={['bottom', 'left', 'right']}>
      <StatusBar style="light" />

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
        {/* 1. IMAGE */}
        <View style={styles.imageSection}>
          {imageLoading ? (
            <View style={styles.imageLoading} pointerEvents="none">
              <ActivityIndicator size="small" color="#64748B" accessibilityLabel="Loading image" />
            </View>
          ) : null}
          {showImage ? (
            <Image
              source={{ uri: imageUrl }}
              style={styles.rentalImage}
              contentFit="cover"
              cachePolicy="memory-disk"
              // The screen's main image: fetched ahead of other pending image requests on slow networks
              priority="high"
              transition={200}
              onLoad={() => setLoadedImageUrl(imageUrl)}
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

          {loadError ? (
            <View style={styles.refreshBanner} accessibilityRole="alert">
              <Text style={styles.refreshBannerText}>{`Showing saved details. ${loadError.message}`}</Text>
              <TouchableOpacity onPress={loadRental} hitSlop={8} accessibilityRole="button" accessibilityLabel="Retry loading the rental">
                <Text style={styles.refreshBannerRetry}>Retry</Text>
              </TouchableOpacity>
            </View>
          ) : null}

          {isOwner ? (
            <View style={styles.manageCard}>
              <Text style={styles.manageTitle}>Manage Listing</Text>
              <Text style={styles.manageSubtitle}>You own this listing. Changes are visible to renters straight away.</Text>
              <View style={styles.manageButtons}>
                <ManageButton icon="create-outline" label="Edit Listing" onPress={() => openOwnerRoute('/editRental')} />
                <ManageButton icon="cube-outline" label="Manage Assets" onPress={() => openOwnerRoute('/rentalAssets')} />
                <ManageButton icon="calendar-outline" label="Availability Calendar" onPress={() => openOwnerRoute('/providerCalendar')} />
                {rental.itemType === 'VEHICLE' ? (
                  <ManageButton icon="location-outline" label="Change Pickup Location" onPress={() => openOwnerRoute('/editRentalLocation')} />
                ) : null}
              </View>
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

          {description ? (
            <>
              <View style={styles.divider} />
              <Text style={styles.sectionTitle}>Description</Text>
              <Text
                style={styles.descriptionText}
                numberOfLines={descriptionExpanded ? undefined : DESCRIPTION_PREVIEW_LINES}
              >
                {description}
              </Text>
              {isLongDescription ? (
                <TouchableOpacity
                  onPress={() => setDescriptionExpanded((expanded) => !expanded)}
                  hitSlop={8}
                  accessibilityRole="button"
                >
                  <Text style={styles.readMoreText}>{descriptionExpanded ? 'Show Less' : 'Read More'}</Text>
                </TouchableOpacity>
              ) : null}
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

          {specifications ? <Text style={styles.specificationsText}>{specifications}</Text> : null}

          {/* Physical assets from GET /api/rentals/:id: counts by status plus every asset; nothing until assets load */}
          <RentalAssetSummary assets={rental.assets} style={styles.assetSummary} showAssetList />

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
  // Behind the image (rendered first), so the image fades in over the spinner
  // absoluteFill, not absoluteFillObject: React Native 0.86 removed absoluteFillObject, and spreading it added nothing
  imageLoading: {
    ...StyleSheet.absoluteFill,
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

  // --- LOADED DATA / OWNER STYLES ---
  refreshBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: '#FEF2F2',
  },
  refreshBannerText: {
    flex: 1,
    marginRight: 8,
    fontSize: 13,
    color: '#B91C1C',
  },
  refreshBannerRetry: {
    fontSize: 13,
    fontWeight: '700',
    color: '#2563EB',
  },
  manageCard: {
    marginTop: 16,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#BFDBFE',
    backgroundColor: '#EFF6FF',
  },
  manageTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
  },
  manageSubtitle: {
    marginTop: 2,
    fontSize: 13,
    color: '#475569',
  },
  manageButtons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
  },
  manageButton: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#2563EB',
    backgroundColor: '#FFFFFF',
  },
  manageButtonIcon: {
    marginRight: 6,
  },
  manageButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#2563EB',
  },
  descriptionText: {
    fontSize: 15,
    lineHeight: 22,
    color: '#475569',
  },
  readMoreText: {
    marginTop: 6,
    fontSize: 14,
    fontWeight: '600',
    color: '#2563EB',
  },
  specificationsText: {
    marginTop: 10,
    fontSize: 14,
    lineHeight: 20,
    color: '#475569',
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
