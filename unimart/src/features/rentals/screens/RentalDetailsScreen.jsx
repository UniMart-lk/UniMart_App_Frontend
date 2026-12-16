import ListingReportModal, { listingStyles } from '../../../components/ListingReportModal';
import React, { useCallback, useRef, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert, ActivityIndicator, Share } from 'react-native';
import BottomNav from '../../../components/BottomNav';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import { Ionicons } from '@expo/vector-icons';
import {
  reportRentalListing,
  setListingAvailability,
  getCurrentProviderId,
  getLoadedRental,
  getRentalById,
  getRentalErrorMessage,
  parseRentalId,
} from '../services/rentalService';
import { formatRentalPrice, formatVehicleType, getRentalPriceParts, getValidImageUrl } from '../components/RentalCard';
import PickupAerialPreview from '../components/PickupAerialPreview';
import RentalAssetSummary from '../components/RentalAssetSummary';
import BookRentalModal from '../components/BookRentalModal';
import RentalImageCarousel from '../components/RentalImageCarousel';
import RentalAvailabilityCalendar from '../components/RentalAvailabilityCalendar';
import RentalProviderCard from '../components/RentalProviderCard';
import RentalReviewsSection from '../components/RentalReviewsSection';
import { getRentalDirectionsUrl } from '../utils/rentalDirections';
import { useChat } from '../../chat/ChatContext';
import { getAvailableAssetCount, getTotalAssetCount } from '../utils/rentalAssets';
import { EMPTY_RANGE, countRangeDays } from '../utils/availabilityCalendar';
import {
  estimateRentalTotal,
  formatLkr,
  formatShortDateKey,
  getRentalHighlights,
  getRentalImageUrls,
  getSpecificationRows,
} from '../utils/rentalDetails';
import { formatSecurityDeposit } from '../utils/rentalForm';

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
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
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
      <BottomNav activeTab="rentals" />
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
  const { createOrGetConversation } = useChat();

  const rentalId = parseRentalId(idParam);
  const [rental, setRental] = useState(() => (rentalId === null ? null : getLoadedRental(rentalId)));
  const [loading, setLoading] = useState(rentalId !== null);
  // { status, message } of the last failed request; null after a successful one
  const [loadError, setLoadError] = useState(null);
  // Whether the logged-in provider owns this listing (decides the management buttons; the backend checks again)
  const [isBookModalVisible, setIsBookModalVisible] = useState(false);
  const [reportVisible, setReportVisible] = useState(false);
  const [isOwner, setIsOwner] = useState(null);
  const [savingStatus, setSavingStatus] = useState(false);
  const [descriptionExpanded, setDescriptionExpanded] = useState(false);
  // Rental period picked in the availability calendar: { startKey, endKey } date keys, both days included
  const [range, setRange] = useState(EMPTY_RANGE);
  const scrollRef = useRef(null);
  // Top of the Availability section inside the details container, for the date controls
  const availabilityOffset = useRef(0);
  // Each request gets an id; only the latest one may update the screen
  const requestIdRef = useRef(0);
  const statusRevision = useRef(0);

  // A different id in the route (e.g. a link to another rental) starts from that rental's loaded copy
  const [shownRentalId, setShownRentalId] = useState(rentalId);
  if (shownRentalId !== rentalId) {
    setShownRentalId(rentalId);
    setIsOwner(null);
    setReportVisible(false);
    setIsBookModalVisible(false);
    setRental(rentalId === null ? null : getLoadedRental(rentalId));
    setLoadError(null);
    setRange(EMPTY_RANGE);
  }

  const loadRental = useCallback(async () => {
    if (rentalId === null) return;
    const requestId = ++requestIdRef.current;
    const revision = statusRevision.current;
    setLoading(true);
    try {
      const preview = getLoadedRental(rentalId);
      const viewer = getCurrentProviderId().then(providerId => {
        // Search results already include the listing's provider. Resolve the preview
        // from this session, never from an isOwner flag cached by another account.
        if (requestId === requestIdRef.current && preview?.provider?.id != null) {
          setIsOwner(current => current ?? (providerId !== null && preview.provider.id === providerId));
        }
        return providerId;
      });
      const [fresh, providerId] = await Promise.all([getRentalById(rentalId), viewer]);
      if (requestId !== requestIdRef.current) return;
      setIsOwner(fresh.isOwner === true || (providerId !== null && fresh.provider?.id === providerId));
      // A status change made from the preview takes precedence over an older read.
      setRental(current => revision === statusRevision.current || !current
        ? fresh
        : { ...fresh, status: current.status });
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

  if (!rental || isOwner === null) {
    if (loading || !loadError) {
      return (
        <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
          <StatusBar style="dark" />
          <View style={styles.centered}>
            <ActivityIndicator size="large" color="#2563EB" />
            <Text style={styles.errorText}>Loading rental...</Text>
          </View>
          <BottomNav activeTab="rentals" />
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
  const depositLabel = formatSecurityDeposit(rental.securityDeposit);
  const isEquipment = rental.itemType === 'EQUIPMENT';
  // vehicle is null for equipment rentals and equipment for vehicles, so every read is optional
  const vehicleType = formatVehicleType(rental.vehicle?.vehicleType);
  const equipmentType = rental.equipment?.equipmentType ? formatVehicleType(rental.equipment.equipmentType) : null;
  const typeLabel = isEquipment ? equipmentType : vehicleType;
  // Vehicle listings keep their pickup location with the vehicle details, equipment listings with the equipment details
  const pickupLocation = toText(rental.vehicle?.pickupLocationName) || toText(rental.equipment?.pickupLocationName);
  const description = toText(rental.description);
  const categoryName = toText(rental.category?.name);
  const isLongDescription =
    description.length > DESCRIPTION_PREVIEW_CHARACTERS || description.split('\n').length > DESCRIPTION_PREVIEW_LINES;
  // null when the rental has no valid pickup coordinates, which hides the View on Map link
  const directionsUrl = getRentalDirectionsUrl(rental);
  const imageUrls = getRentalImageUrls(rental, getValidImageUrl);

  // Shown only when the rental has asset records, so availability is never made up
  const totalAssets = Array.isArray(rental.assets) ? getTotalAssetCount(rental.assets) : 0;
  const availableAssets = totalAssets > 0 ? getAvailableAssetCount(rental.assets) : 0;

  // Tiles under the price and rows of the Specifications table: only values the listing actually has
  const highlights = getRentalHighlights(rental, { typeLabel, totalUnits: totalAssets });
  const specRows = getSpecificationRows(rental, { typeLabel, categoryName, totalUnits: totalAssets });

  // Rental period estimate from the days picked in the calendar
  const rentalDays = countRangeDays(range);
  const isHourly = String(rental.rentalPeriod || '').toUpperCase() === 'HOURLY';
  const estimate = isHourly ? null : estimateRentalTotal(rental.rentalPrice, rental.rentalPeriod, rentalDays);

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

  // Shares the listing's title, price and a link that opens it in the app
  const handleShare = async () => {
    const link = Linking.createURL('/rentalDetails', { queryParams: { id: String(rental.id) } });
    try {
      await Share.share({ message: `${title}${price ? ` (${price})` : ''} on UniMart\n${link}` });
    } catch (error) {
      console.warn('Could not share rental:', error?.message);
      Alert.alert('Could Not Share', 'Please try again.');
    }
  };

  const paused = rental.status === 'INACTIVE';
  const booked = rental.status === 'BOOKED';
  const canContact = !isOwner && !paused && !loadError;
  const canRent = canContact && !booked;
  const markAvailable = booked || paused;

  const toggleAvailability = async () => {
    if (!isOwner || savingStatus) return;
    const requestId = requestIdRef.current;
    setSavingStatus(true);
    try {
      const status = await setListingAvailability(rental.id, markAvailable);
      if (requestId === requestIdRef.current) {
        statusRevision.current++;
        setRental(current => current && { ...current, status });
      }
    } catch (error) {
      Alert.alert('Could not update availability', getRentalErrorMessage(error, 'Please try again.'));
      loadRental();
    } finally {
      setSavingStatus(false);
    }
  };

  const handleChatWithProvider = async () => {
    if (!canContact) return;
    const provider = rental?.provider || rental?.owner || rental?.user || {};
    const providerProfile = provider?.userProfile || {};
    const providerName =
      provider?.displayName ||
      providerProfile?.fullName ||
      provider?.fullName ||
      provider?.name ||
      rental?.providerName ||
      'Rental Provider';

    const convId = await createOrGetConversation({
      partnerId: provider?.id ?? provider?.userId ?? rental?.providerId ?? rental?.userId ?? null,
      name: providerName,
      role: 'seller',
      badge: 'Rental Provider',
      isVerified: Boolean(
        provider?.isVerified ??
          provider?.providerProfile?.verificationStatus === 'VERIFIED'
      ),
      avatar: provider?.avatar || providerProfile?.avatarUrl || null,
      phone: provider?.contactNumber || providerProfile?.contactNumber || '',
      item: {
        id: rental?.id,
        title,
        category: 'Rental',
        listingType: 'rental',
        price: price || '',
        image: imageUrls?.[0] || null,
        location: pickupLocation || '',
      },
    });
    router.push({ pathname: '/chat/[id]', params: { id: convId } });
  };

  const scrollToAvailability = () => {
    scrollRef.current?.scrollTo({ y: Math.max(IMAGE_HEIGHT + availabilityOffset.current - 12, 0), animated: true });
  };

  // "Start Date" starts a new period; "End Date" goes to the calendar to pick the end
  const handlePickStart = () => {
    setRange(EMPTY_RANGE);
    scrollToAvailability();
  };

  const openOwnerRoute = (pathname) => router.push({ pathname, params: { id: String(rental.id) } });

  return (
    <SafeAreaView style={styles.safeArea} edges={['left', 'right']}>
      <StatusBar style="light" />

      <ScrollView ref={scrollRef} showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
        {/* 1. PHOTOS */}
        <View style={styles.imageSection}>
          <RentalImageCarousel
            imageUrls={imageUrls}
            title={title}
            height={IMAGE_HEIGHT}
            placeholderIcon={isEquipment ? 'cube-outline' : 'car-outline'}
          />

          {/* Overlay top bar, below the status bar */}
          <LinearGradient colors={['rgba(0,0,0,0.55)', 'transparent']} style={styles.gradientOverlay} pointerEvents="box-none">
            <SafeAreaView edges={['top']} pointerEvents="box-none">
              <View style={styles.overlayHeader} pointerEvents="box-none">
                <TouchableOpacity
                  style={styles.iconBtn}
                  onPress={handleGoBack}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel="Go back"
                >
                  <Ionicons name="arrow-back" size={22} color="#FFFFFF" />
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.iconBtn}
                  onPress={handleShare}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel="Share this rental"
                >
                  <Ionicons name="share-social" size={20} color="#FFFFFF" />
                </TouchableOpacity>
              </View>
            </SafeAreaView>
          </LinearGradient>
        </View>

        {/* 2. RENTAL DETAILS */}
        <View style={styles.detailsContainer}>
          <View style={styles.titleRow}>
            <Text style={styles.title}>{title}</Text>
            {canRent && <TouchableOpacity style={styles.requestButton} accessibilityRole="button"
              onPress={() => setIsBookModalVisible(true)}>
              <Ionicons name="calendar-outline" size={20} color="#FFFFFF" />
              <Text style={styles.actionLabel} numberOfLines={1} adjustsFontSizeToFit>Request to Rent</Text>
            </TouchableOpacity>}
          </View>
          {typeLabel ? <Text style={styles.category}>{typeLabel}</Text> : null}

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
          {depositLabel ? <Text style={styles.depositText}>{depositLabel}</Text> : null}

          {booked ? (
            <Text style={styles.pausedText}>Booked</Text>
          ) : paused ? (
            <Text style={styles.pausedText}>Unavailable · Listing paused</Text>
          ) : totalAssets > 0 ? (
            <View style={styles.availabilityRow}>
              <View style={[styles.statusDot, availableAssets === 0 && styles.statusDotNone]} />
              <Text style={styles.availabilityText}>
                {availableAssets === 0 ? 'None available' : 'Available'}
                <Text style={styles.availabilityDetail}>{` \u2022 ${availableAssets} of ${totalAssets} ${totalAssets === 1 ? 'unit' : 'units'}`}</Text>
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
              <Text style={styles.manageSubtitle}>{booked ? 'Renters can see this listing but cannot request it until you mark it available.' : paused ? 'This listing is hidden from renters until you mark it available.' : 'Changes are visible to renters straight away.'}</Text>
              <View style={styles.manageButtons}>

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

          <View style={styles.divider} />

          {/* Specifications */}
          <Text style={styles.sectionTitle}>Specifications</Text>
          {specRows.length > 0 ? (
            <View style={styles.detailsTable}>
              {specRows.map((item, index) => (
                <View key={`${item.label}-${index}`}>
                  <View style={styles.detailRow}>
                    <Text style={styles.detailLabel}>{item.label}</Text>
                    <Text style={styles.detailValue} numberOfLines={3}>
                      {item.value}
                    </Text>
                  </View>
                  {index < specRows.length - 1 ? <View style={styles.detailRowDivider} /> : null}
                </View>
              ))}
            </View>
          ) : (
            <Text style={styles.detailValueMissing}>No specifications provided</Text>
          )}

          {/* Physical assets from GET /api/rentals/:id: counts by status plus every asset; nothing until assets load */}
          {!booked && <RentalAssetSummary assets={rental.assets} style={styles.assetSummary} showAssetList />}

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

          {!markAvailable && (
            <>
              {/* Rental period: an estimate from the days picked in the calendar below */}
              <Text style={styles.sectionTitle}>Rental Period</Text>
              <View style={styles.dateRow}>
                <DateBox label="Start Date" value={formatShortDateKey(range.startKey)} onPress={handlePickStart} />
                <DateBox label="End Date" value={formatShortDateKey(range.endKey)} onPress={scrollToAvailability} />
              </View>
              <View style={styles.durationRow}>
                <Text style={styles.durationText}>
                  {`Duration: ${rentalDays > 0 ? `${rentalDays} ${rentalDays === 1 ? 'day' : 'days'}` : '\u2014'}`}
                </Text>
                {range.startKey ? (
                  <TouchableOpacity onPress={() => setRange(EMPTY_RANGE)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Clear the rental dates">
                    <Text style={styles.clearText}>Clear</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
              {isHourly ? (
                <Text style={styles.periodNote}>This rental is priced by the hour. You choose the hours when you request to rent.</Text>
              ) : (
                <>
                  <Text style={styles.totalText}>{`Total: ${estimate ? formatLkr(estimate.total) : 'LKR \u2014'}`}</Text>
                  {estimate && estimate.unitLabel !== 'day' && estimate.unitLabel !== 'days' ? (
                    <Text style={styles.periodNote}>{`${estimate.units} ${estimate.unitLabel} at ${price}`}</Text>
                  ) : null}
                  <Text style={styles.periodNote}>Estimate only. You confirm the dates and pickup time when you request to rent.</Text>
                </>
              )}

              <View style={styles.divider} />

              {/* Availability calendar */}
              <View onLayout={(event) => (availabilityOffset.current = event.nativeEvent.layout.y)}>
                <Text style={styles.sectionTitle}>Availability</Text>
                <RentalAvailabilityCalendar rentalId={rental.id} range={range} onRangeChange={setRange} />
              </View>

              <View style={styles.divider} />
            </>
          )}

          {/* Pickup location */}
          <Text style={styles.sectionTitle}>Pickup Location</Text>
          {/* Aerial photo with a pin; equipment rentals have vehicle: null, so it shows its "unavailable" message */}
          <PickupAerialPreview
            latitude={rental.vehicle?.latitude}
            longitude={rental.vehicle?.longitude}
            locationName={pickupLocation}
            onPress={directionsUrl ? handleGetDirections : undefined}
          />
          <View style={styles.locationRow}>
            <Ionicons name="location-sharp" size={18} color="#64748B" style={styles.locationIcon} />
            {pickupLocation ? (
              <Text style={styles.locationText}>{pickupLocation}</Text>
            ) : (
              <Text style={styles.locationMissing}>Pickup location not provided</Text>
            )}
            {directionsUrl ? (
              <TouchableOpacity
                style={styles.directionsLink}
                onPress={handleGetDirections}
                activeOpacity={0.7}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={pickupLocation ? `View ${pickupLocation} on Google Maps` : 'View the pickup location on Google Maps'}
                accessibilityHint="Opens directions in Google Maps"
              >
                <Text style={styles.directionsLinkText}>View on Map</Text>
              </TouchableOpacity>
            ) : null}
          </View>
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

          {rental.provider ? (
            <>
              <View style={styles.divider} />
              <RentalProviderCard provider={rental.provider} />
            </>
          ) : null}

          <View style={styles.divider} />

          {!paused && <RentalReviewsSection rentalId={rental.id} />}
        </View>
      </ScrollView>

      {isOwner ? (
        <View style={styles.bottomBar}>
          <TouchableOpacity
            style={[listingStyles.ownerActionBtn, styles.ownerButton, savingStatus && listingStyles.ownerActionBtnDisabled]}
            accessibilityRole="button"
            disabled={savingStatus}
            onPress={toggleAvailability}
          >
            <Ionicons name={markAvailable ? 'checkmark-circle-outline' : 'calendar-outline'} size={20} color="#FFFFFF" />
            <Text style={styles.actionLabel} numberOfLines={1} adjustsFontSizeToFit>
              {savingStatus ? 'Saving...' : markAvailable ? 'Mark as Available' : 'Mark as Booked'}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[listingStyles.ownerActionBtn, styles.ownerButton]}
            accessibilityRole="button"
            disabled={savingStatus}
            onPress={() => openOwnerRoute('/editRental')}
          >
            <Ionicons name="create-outline" size={20} color="#FFFFFF" />
            <Text style={styles.actionLabel} numberOfLines={1} adjustsFontSizeToFit>Edit Details</Text>
          </TouchableOpacity>
        </View>
      ) : canContact ? (
        <View style={styles.bottomBar}>
          <TouchableOpacity style={listingStyles.chatBtn} accessibilityRole="button"
            onPress={handleChatWithProvider}>
            <Ionicons name="chatbubble-outline" size={20} color="#FFFFFF" style={{ marginRight: 8 }} />
            <Text style={styles.actionLabel} numberOfLines={1} adjustsFontSizeToFit>Chat with Provider</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.reportBtn} accessibilityRole="button"
            accessibilityLabel="Report rental" onPress={() => setReportVisible(true)}>
            <Ionicons name="flag-outline" size={20} color="#2563EB" />
          </TouchableOpacity>
        </View>
      ) : null}

      {canContact && reportVisible && (
        <ListingReportModal
          key={rental.id}
          title="Report rental"
          subtitle="Choose a reason and add an optional note for the admin."
          onClose={() => setReportVisible(false)}
          onSubmit={(reason, note) => reportRentalListing(rental.id, reason, note)}
        />
      )}

      {/* 4. BOOK RENTAL MODAL */}
      <BookRentalModal
        visible={canRent && isBookModalVisible}
        onClose={() => setIsBookModalVisible(false)}
        rental={rental}
      />
      <BottomNav activeTab="rentals" />
    </SafeAreaView>
  );
}

// Start / End box of the Rental Period section
function DateBox({ label, value, onPress }) {
  return (
    <View style={styles.dateBoxColumn}>
      <Text style={styles.dateLabel}>{label}</Text>
      <TouchableOpacity
        style={styles.dateBox}
        onPress={onPress}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value || 'not selected'}`}
        accessibilityHint="Pick the day in the availability calendar"
      >
        <Ionicons name="calendar-outline" size={20} color="#64748B" />
        <Text style={[styles.dateValue, !value && styles.datePlaceholder]} numberOfLines={1}>
          {value || 'Select'}
        </Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  scrollContent: {
    paddingBottom: 20,
  },

  // --- IMAGE STYLES ---
  imageSection: {
    width: '100%',
    height: IMAGE_HEIGHT,
    position: 'relative',
    backgroundColor: '#E2E8F0',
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
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },

  // --- DETAILS STYLES ---
  detailsContainer: {
    padding: 20,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  title: {
    flex: 1,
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
  depositText: {
    marginTop: 6,
    fontSize: 13,
    color: '#475569',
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
    fontSize: 15,
    fontWeight: '500',
    color: '#0F172A',
  },
  availabilityDetail: {
    fontWeight: '400',
    color: '#475569',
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
  // At the end of the location row; the name shrinks and wraps first
  directionsLink: {
    minHeight: 44,
    justifyContent: 'center',
    marginLeft: 12,
  },
  directionsLinkText: {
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
  // --- RENTAL PERIOD STYLES ---
  dateRow: {
    flexDirection: 'row',
    gap: 12,
  },
  dateBoxColumn: {
    flex: 1,
  },
  dateLabel: {
    marginBottom: 6,
    fontSize: 14,
    fontWeight: '500',
    color: '#0F172A',
  },
  dateBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 48,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  dateValue: {
    flexShrink: 1,
    fontSize: 15,
    fontWeight: '500',
    color: '#0F172A',
  },
  datePlaceholder: {
    fontWeight: '400',
    color: '#64748B',
  },
  durationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
  },
  durationText: {
    fontSize: 13,
    color: '#64748B',
  },
  clearText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#2563EB',
  },
  totalText: {
    marginTop: 8,
    fontSize: 18,
    fontWeight: '700',
    color: '#2563EB',
  },
  periodNote: {
    marginTop: 6,
    fontSize: 12,
    lineHeight: 17,
    color: '#64748B',
  },

  pausedText: { marginTop: 8, fontWeight: '600', color: '#B45309' },
  ownerButton: { paddingHorizontal: 8 },
  bottomBar: listingStyles.bottomBar,
  reportBtn: listingStyles.reportBtn,
  requestButton: { ...listingStyles.ownerActionBtn, flex: 0, maxWidth: '62%', paddingHorizontal: 12 },
  actionLabel: { ...listingStyles.chatBtnText, flexShrink: 1, textAlign: 'center' },
});
