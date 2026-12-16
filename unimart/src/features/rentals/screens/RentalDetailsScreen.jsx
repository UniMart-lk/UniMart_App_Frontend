import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  Platform,
  ActivityIndicator,
  Share,
  Modal,
} from 'react-native';
import ListingReportModal, { listingStyles } from '../../../components/ListingReportModal';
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
import bookingService from '../../../services/bookingService';
import { formatVehicleType, getRentalPriceParts, getValidImageUrl } from '../components/RentalCard';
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
import { FUEL_POLICIES, parseRentalMeta } from '../utils/rentalSpecs';

const IMAGE_HEIGHT = 300;
const DESCRIPTION_PREVIEW_LINES = 4;
const DESCRIPTION_PREVIEW_CHARACTERS = 180;

const TIME_OPTIONS = [
  { label: '08:00 AM', hour: 8, minute: 0 },
  { label: '09:00 AM', hour: 9, minute: 0 },
  { label: '10:00 AM', hour: 10, minute: 0 },
  { label: '12:00 PM', hour: 12, minute: 0 },
  { label: '02:00 PM', hour: 14, minute: 0 },
  { label: '05:00 PM', hour: 17, minute: 0 },
];

function toText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function buildDateTimeFromKey(dateKey, timeOption) {
  if (!dateKey || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return null;
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, m - 1, d, timeOption?.hour ?? 9, timeOption?.minute ?? 0, 0, 0);
}

function RentalUnavailable({ title, message, onGoBack, onBrowseRentals, onRetry }) {
  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <StatusBar style="dark" />
      <View style={styles.centered}>
        <Ionicons name="alert-circle-outline" size={48} color="#94A3B8" />
        <Text style={styles.errorTitle}>{title}</Text>
        <Text style={styles.errorText}>{message}</Text>
        {onRetry ? (
          <TouchableOpacity style={styles.goBackButton} onPress={onRetry} activeOpacity={0.85}>
            <Text style={styles.goBackButtonText}>Try Again</Text>
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity
          style={onRetry ? styles.browseButton : styles.goBackButton}
          onPress={onGoBack}
          activeOpacity={0.85}
        >
          <Text style={onRetry ? styles.browseButtonText : styles.goBackButtonText}>Go Back</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.browseButton} onPress={onBrowseRentals} activeOpacity={0.85}>
          <Text style={styles.browseButtonText}>Browse Rentals</Text>
        </TouchableOpacity>
      </View>
      <BottomNav activeTab="rentals" />
    </SafeAreaView>
  );
}

function ManageButton({ icon, label, onPress }) {
  return (
    <TouchableOpacity style={styles.manageButton} onPress={onPress} activeOpacity={0.8}>
      <Ionicons name={icon} size={17} color="#2563EB" style={styles.manageButtonIcon} />
      <Text style={styles.manageButtonText}>{label}</Text>
    </TouchableOpacity>
  );
}

export default function RentalDetailsScreen() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const { createOrGetConversation } = useChat();
  const rentalId = parseRentalId(params?.id);

  const [rental, setRental] = useState(() => (rentalId === null ? null : getLoadedRental(rentalId)));
  const [loading, setLoading] = useState(rentalId !== null);
  const [loadError, setLoadError] = useState(null);
  const [reportVisible, setReportVisible] = useState(false);
  const [isOwner, setIsOwner] = useState(null);
  const [savingStatus, setSavingStatus] = useState(false);
  const [descriptionExpanded, setDescriptionExpanded] = useState(false);
  const [range, setRange] = useState(EMPTY_RANGE);
  const [pickupTimeIdx, setPickupTimeIdx] = useState(1);
  const [returnTimeIdx, setReturnTimeIdx] = useState(1);
  const [addonQuantities, setAddonQuantities] = useState({});
  const [confirmModalVisible, setConfirmModalVisible] = useState(false);
  const [hourlyModalVisible, setHourlyModalVisible] = useState(false);
  const [agreePolicy, setAgreePolicy] = useState(false);
  const [submittingBooking, setSubmittingBooking] = useState(false);
  const [showLocationNote, setShowLocationNote] = useState(true);

  const scrollRef = useRef(null);
  const availabilityOffset = useRef(0);
  const requestIdRef = useRef(0);
  const statusRevision = useRef(0);
  const previousRentalId = useRef(rentalId);

  useEffect(() => {
    if (previousRentalId.current === rentalId) return;
    previousRentalId.current = rentalId;
    requestIdRef.current += 1;
    statusRevision.current += 1;
    setRental(rentalId === null ? null : getLoadedRental(rentalId));
    setIsOwner(null);
    setReportVisible(false);
    setConfirmModalVisible(false);
    setHourlyModalVisible(false);
    setLoadError(null);
    setLoading(rentalId !== null);
    setRange(EMPTY_RANGE);
    setAddonQuantities({});
  }, [rentalId]);

  const loadRental = useCallback(async () => {
    if (rentalId === null) return;
    const requestId = ++requestIdRef.current;
    const revision = statusRevision.current;
    setLoading(true);
    try {
      const preview = getLoadedRental(rentalId);
      const viewer = getCurrentProviderId().catch(() => null).then((providerId) => {
        if (requestId === requestIdRef.current && preview?.provider?.id != null) {
          setIsOwner((current) =>
            current ?? (providerId !== null && preview.provider.id === providerId)
          );
        }
        return providerId;
      });
      const [fresh, providerId] = await Promise.all([getRentalById(rentalId), viewer]);
      if (requestId !== requestIdRef.current) return;
      setIsOwner(Boolean(fresh?.isOwner || (providerId !== null && fresh.provider?.id === providerId)));
      setRental((current) =>
        revision === statusRevision.current || !current
          ? fresh
          : { ...fresh, status: current.status }
      );
      setLoadError(null);
    } catch (error) {
      if (requestId !== requestIdRef.current) return;
      if (error?.status === 404) setRental(null);
      setLoadError({
        status: error?.status ?? null,
        message: getRentalErrorMessage(error, 'Could not load rental details.'),
      });
    } finally {
      if (requestId === requestIdRef.current) setLoading(false);
    }
  }, [rentalId]);

  useFocusEffect(
    useCallback(() => {
      loadRental();
      return () => {
        requestIdRef.current += 1;
      };
    }, [loadRental])
  );

  const isOpeningDirections = useRef(false);
  const isEquipment = rental?.itemType === 'EQUIPMENT';
  const rawSpecs = isEquipment ? rental?.equipment?.specifications : rental?.vehicle?.specifications;
  const meta = useMemo(() => parseRentalMeta(rawSpecs, rental), [rawSpecs, rental]);

  const effectiveDeposit = useMemo(() => {
    const dep = rental?.securityDeposit ?? meta.securityDeposit;
    return dep !== null && dep !== undefined && Number.isFinite(Number(dep)) && Number(dep) > 0
      ? Number(dep)
      : null;
  }, [rental?.securityDeposit, meta.securityDeposit]);

  const rentalDays = countRangeDays(range);
  const isHourly = String(rental?.rentalPeriod || '').toUpperCase() === 'HOURLY';
  const baseEstimate = !isHourly && rentalDays > 0 ? estimateRentalTotal(rental?.rentalPrice, rental?.rentalPeriod, rentalDays) : null;

  const selectedAddonsList = useMemo(() => {
    return (meta.paidAddons || [])
      .map((addon) => {
        const qty = addonQuantities[addon.id] || 0;
        if (qty <= 0) return null;
        return { ...addon, quantity: qty };
      })
      .filter(Boolean);
  }, [meta.paidAddons, addonQuantities]);

  const addonsPerDay = useMemo(
    () => selectedAddonsList.reduce((sum, a) => sum + a.pricePerDay * a.quantity, 0),
    [selectedAddonsList]
  );
  const addonsTotal = rentalDays > 0 ? Math.round(addonsPerDay * rentalDays * 100) / 100 : 0;
  const estimatedTotal = baseEstimate ? Math.round((baseEstimate.total + addonsTotal) * 100) / 100 : null;

  const handleGoBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/rentals');
  };

  const handleBrowseRentals = () => router.replace('/(tabs)/rentals');

  const scrollToAvailability = () => {
    scrollRef.current?.scrollTo({
      y: Math.max(IMAGE_HEIGHT + availabilityOffset.current - 12, 0),
      animated: true,
    });
  };

  const handleStepAddon = (addon, delta) => {
    setAddonQuantities((prev) => {
      const current = prev[addon.id] || 0;
      const next = Math.max(0, Math.min(addon.maxQty || 1, current + delta));
      return { ...prev, [addon.id]: next };
    });
  };

  const handleShare = async () => {
    const { amount, period } = getRentalPriceParts(rental?.rentalPrice, rental?.rentalPeriod);
    const link = Linking.createURL('/rentalDetails', { queryParams: { id: String(rental?.id) } });
    try {
      await Share.share({
        message: `${toText(rental?.title) || 'Rental'} — ${amount}${period} on UniMart\n${link}`,
      });
    } catch (error) {
      console.warn('Could not share rental:', error?.message);
      Alert.alert('Could Not Share', 'Please try again.');
    }
  };

  const handleGetDirections = async () => {
    const directionsUrl = getRentalDirectionsUrl(rental);
    if (!directionsUrl || isOpeningDirections.current) return;
    isOpeningDirections.current = true;
    try {
      const supported = await Linking.canOpenURL(directionsUrl);
      if (!supported) {
        Alert.alert('Directions Unavailable', 'No map app is available on this device.');
        return;
      }
      await Linking.openURL(directionsUrl);
    } catch (error) {
      console.warn('Could not open directions:', error?.message);
      Alert.alert('Directions Unavailable', "We couldn't open Google Maps. Please try again later.");
    } finally {
      isOpeningDirections.current = false;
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
    const price = `${priceAmount}${pricePeriod ? ` / ${pricePeriod}` : ''}`;

    const convId = await createOrGetConversation({
      partnerId: provider?.id ?? provider?.userId ?? rental?.providerId ?? rental?.userId ?? null,
      name: String(providerName),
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
        title: toText(rental?.title) || 'Rental Item',
        category: 'Rental',
        listingType: 'rental',
        price,
        image: getRentalImageUrls(rental, getValidImageUrl)[0] || null,
        location: pickupLocation || '',
      },
    });
    router.push({ pathname: '/chat/[id]', params: { id: convId } });
  };

  const handleOpenRequestModal = () => {
    if (!canRent) return;
    if (isHourly) {
      setHourlyModalVisible(true);
      return;
    }
    if (!range.startKey || !range.endKey || rentalDays < 1) {
      Alert.alert('Select Rental Dates', 'Please choose your pickup and return dates on the calendar below.', [
        { text: 'Pick Dates', onPress: scrollToAvailability },
      ]);
      return;
    }
    if (meta.minDays && rentalDays < meta.minDays) {
      Alert.alert(
        'Minimum Duration',
        `This rental requires at least ${meta.minDays} ${meta.minDays === 1 ? 'day' : 'days'}.`
      );
      return;
    }
    if (meta.maxDays && rentalDays > meta.maxDays) {
      Alert.alert('Maximum Duration', `This rental allows at most ${meta.maxDays} days per booking.`);
      return;
    }
    setAgreePolicy(false);
    setConfirmModalVisible(true);
  };

  const handleSubmitBooking = async () => {
    if (!agreePolicy) {
      Alert.alert('Agreement Required', 'Please agree to the rental policy and terms before submitting.');
      return;
    }

    const pickupOpt = TIME_OPTIONS[pickupTimeIdx] || TIME_OPTIONS[1];
    const returnOpt = TIME_OPTIONS[returnTimeIdx] || TIME_OPTIONS[1];
    let startDt = buildDateTimeFromKey(range.startKey, pickupOpt);
    let endDt = buildDateTimeFromKey(range.endKey, returnOpt);

    if (!startDt || !endDt) {
      Alert.alert('Invalid Dates', 'Please re-select your rental dates.');
      return;
    }

    // Ensure startDt is not in the past if booking for today
    const now = new Date();
    if (startDt.getTime() <= now.getTime()) {
      startDt = new Date(now.getTime() + 5 * 60 * 1000);
    }
    // Single-day booking: ensure endDt is strictly after startDt
    if (endDt.getTime() <= startDt.getTime()) {
      endDt = new Date(startDt.getTime() + 24 * 60 * 60 * 1000);
    }

    setSubmittingBooking(true);
    try {
      const response = await bookingService.createBooking({
        rentalListingId: rental.id,
        startDate: startDt.toISOString(),
        endDate: endDt.toISOString(),
        selectedAddons: selectedAddonsList.map((a) => ({
          id: a.id,
          name: a.name,
          quantity: a.quantity,
        })),
      });

      setConfirmModalVisible(false);
      const bookingNo = response?.data?.bookingNumber || '';
      Alert.alert(
        'Request Sent!',
        bookingNo
          ? `Your rental request (${bookingNo}) has been sent to the provider.`
          : 'Your rental request has been sent to the provider.',
        [
          { text: 'View My Bookings', onPress: () => router.push('/myBookings') },
          { text: 'OK' },
        ]
      );
      loadRental();
    } catch (error) {
      Alert.alert('Request Failed', getRentalErrorMessage(error, 'Could not submit rental request.'));
    } finally {
      setSubmittingBooking(false);
    }
  };

  if (rentalId === null) {
    return (
      <RentalUnavailable
        title="Invalid Rental"
        message="This rental link is not valid."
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
            <Text style={styles.loadingText}>Loading rental details...</Text>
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
        title="Rental Unavailable"
        message={loadError?.message || 'This rental listing could not be found.'}
        onGoBack={handleGoBack}
        onBrowseRentals={handleBrowseRentals}
        onRetry={loadRental}
      />
    );
  }

  const title = toText(rental.title) || 'Rental Item';
  const description = toText(rental.description);
  const pickupLocation = isEquipment
    ? toText(rental.equipment?.pickupLocationName)
    : toText(rental.vehicle?.pickupLocationName);
  const categoryName = toText(rental.category?.name);
  const typeLabel = isEquipment
    ? formatVehicleType(rental.equipment?.equipmentType) || 'Equipment'
    : formatVehicleType(rental.vehicle?.vehicleType) || 'Vehicle';

  const imageUrls = getRentalImageUrls(rental, getValidImageUrl);
  const { amount: priceAmount, period: pricePeriod } = getRentalPriceParts(
    rental.rentalPrice,
    rental.rentalPeriod
  );
  const totalUnits = getTotalAssetCount(rental.assets);
  const availableUnits = getAvailableAssetCount(rental.assets);
  const highlights = getRentalHighlights(rental, { typeLabel, totalUnits });
  const specRows = getSpecificationRows(rental, { typeLabel, categoryName, totalUnits });
  const directionsUrl = getRentalDirectionsUrl(rental);

  const ratingNum = Number(rental.provider?.overallRating || 0);
  const reviewCount = Number(rental.provider?.totalReviews || 0);
  const hasReviews = reviewCount > 0 && ratingNum > 0;

  const isMotorcycle = !isEquipment && rental.vehicle?.vehicleType === 'MOTORCYCLE';
  const hasFreeHelmet = (meta.freeItems || []).some((item) => /helmet/i.test(item));
  const showNoHelmetWarning = isMotorcycle && !hasFreeHelmet;

  const fuelPolicyInfo = FUEL_POLICIES[meta.fuelPolicy] || FUEL_POLICIES.full_to_full;
  const policyTitle = isEquipment ? 'Return Condition Policy' : fuelPolicyInfo.title;
  const policyDesc = isEquipment
    ? meta.returnRule || 'Please return the equipment clean, complete, and in good condition.'
    : fuelPolicyInfo.help;

  const isLongDescription =
    description.length > DESCRIPTION_PREVIEW_CHARACTERS ||
    description.split(/\r?\n/).length > DESCRIPTION_PREVIEW_LINES;
  const paused = rental.status === 'INACTIVE';
  const booked = rental.status === 'BOOKED';
  const canContact = isOwner === false && !paused;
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

  const openOwnerRoute = (pathname) => router.push({ pathname, params: { id: String(rental.id) } });
  const isAvailableNow = !paused && !booked && (totalUnits === 0 || availableUnits > 0);

  const totalIncludedKm =
    !isEquipment && meta.mileageLimitEnabled && meta.includedKmPerDay && rentalDays > 0
      ? meta.includedKmPerDay * rentalDays
      : null;

  const stickySubParts = [];
  if (totalIncludedKm) stickySubParts.push(`Includes ${totalIncludedKm} km`);
  if (meta.freeItems?.length > 0) stickySubParts.push(meta.freeItems[0]);
  const stickySubText =
    stickySubParts.length > 0
      ? stickySubParts.join(' · ')
      : rentalDays > 0
      ? `${rentalDays} ${rentalDays === 1 ? 'day' : 'days'} selected`
      : 'Select dates below';

  return (
    <SafeAreaView style={styles.safeArea} edges={['left', 'right']}>
      <StatusBar style="light" />

      <ScrollView
        ref={scrollRef}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {/* 1. Hero Image Gallery */}
        <View style={styles.imageSection}>
          <RentalImageCarousel
            imageUrls={imageUrls}
            title={title}
            height={IMAGE_HEIGHT}
            placeholderIcon={isEquipment ? 'cube-outline' : 'car-outline'}
          />
          <LinearGradient
            colors={['rgba(15, 23, 42, 0.55)', 'transparent']}
            style={styles.topGradient}
            pointerEvents="none"
          />
          <SafeAreaView style={styles.topActions} edges={['top']} pointerEvents="box-none">
            <TouchableOpacity style={styles.circleBtn} onPress={handleGoBack} accessibilityLabel="Back">
              <Ionicons name="arrow-back" size={20} color="#0F172A" />
            </TouchableOpacity>
            <TouchableOpacity style={styles.circleBtn} onPress={handleShare} accessibilityLabel="Share">
              <Ionicons name="share-outline" size={20} color="#0F172A" />
            </TouchableOpacity>
          </SafeAreaView>
        </View>

        <View style={styles.body}>
          {/* 2. Title, Category, Rating & Availability */}
          <View style={styles.headerRow}>
            <View style={styles.headerLeft}>
              <Text style={styles.categoryBadge}>{typeLabel.toUpperCase()}</Text>
              <Text style={styles.title}>{title}</Text>
              <View style={styles.metaRow}>
                <Ionicons name="star" size={14} color="#F59E0B" />
                <Text style={styles.ratingText}>
                  {hasReviews ? `${ratingNum.toFixed(1)} (${reviewCount})` : 'New listing'}
                </Text>
                <Text style={styles.dotSep}>•</Text>
                <Ionicons name="location-outline" size={14} color="#64748B" />
                <Text style={styles.locationMetaText} numberOfLines={1}>
                  {pickupLocation || 'Campus pickup'}
                </Text>
              </View>
            </View>
            <View style={[styles.availPill, !isAvailableNow && styles.unavailPill]}>
              <View style={[styles.availDot, !isAvailableNow && styles.unavailDot]} />
              <Text style={[styles.availPillText, !isAvailableNow && styles.unavailPillText]}>
                {booked ? 'Booked' : paused ? 'Paused' : isAvailableNow ? 'Available' : 'Unavailable'}
              </Text>
            </View>
          </View>

          {/* 3. Clear Pricing & Mileage Strip */}
          <View style={styles.pricingStrip}>
            <View style={styles.priceTopRow}>
              <View style={styles.priceRow}>
                <Text style={styles.priceAmount}>{priceAmount}</Text>
                <Text style={styles.pricePeriod}>{pricePeriod || ' / day'}</Text>
              </View>
              <Text style={styles.minMaxText}>
                {`Min ${meta.minDays || 1} day · Max ${meta.maxDays || 30} days`}
              </Text>
            </View>

            <View style={styles.mileageGrid}>
              {!isEquipment && meta.mileageLimitEnabled && meta.includedKmPerDay ? (
                <>
                  <View style={styles.mileageBox}>
                    <View style={styles.mileageBoxLabelRow}>
                      <Ionicons name="speedometer-outline" size={14} color="#2563EB" />
                      <Text style={styles.mileageBoxLabel}>Included Distance</Text>
                    </View>
                    <Text style={styles.mileageBoxValue}>{`${meta.includedKmPerDay} km / day`}</Text>
                  </View>
                  <View style={styles.mileageBox}>
                    <View style={styles.mileageBoxLabelRow}>
                      <Ionicons name="add-circle-outline" size={14} color="#D97706" />
                      <Text style={styles.mileageBoxLabel}>Extra Distance</Text>
                    </View>
                    <Text style={styles.mileageBoxValue}>
                      {meta.extraKmRate !== null ? `${formatLkr(meta.extraKmRate)} / km` : 'Standard'}
                    </Text>
                  </View>
                </>
              ) : (
                <>
                  <View style={styles.mileageBox}>
                    <View style={styles.mileageBoxLabelRow}>
                      <Ionicons name="infinite-outline" size={14} color="#2563EB" />
                      <Text style={styles.mileageBoxLabel}>Usage Allowance</Text>
                    </View>
                    <Text style={styles.mileageBoxValue}>
                      {isEquipment ? 'Standard Rental' : 'Unlimited km'}
                    </Text>
                  </View>
                  <View style={styles.mileageBox}>
                    <View style={styles.mileageBoxLabelRow}>
                      <Ionicons name="shield-checkmark-outline" size={14} color="#059669" />
                      <Text style={styles.mileageBoxLabel}>Refundable Deposit</Text>
                    </View>
                    <Text style={styles.mileageBoxValue}>
                      {effectiveDeposit ? formatLkr(effectiveDeposit) : 'None'}
                    </Text>
                  </View>
                </>
              )}
            </View>
          </View>

          {isOwner ? (
            <View style={styles.manageCard}>
              <Text style={styles.manageTitle}>Manage Listing</Text>
              <Text style={styles.manageSubtitle}>
                {booked
                  ? 'Renters can see this listing but cannot request it until you mark it available.'
                  : paused
                  ? 'This listing is hidden from renters until you mark it available.'
                  : 'You own this listing. Updates are live immediately.'}
              </Text>
              <View style={styles.manageButtons}>

                <ManageButton icon="cube-outline" label="Manage Assets" onPress={() => openOwnerRoute('/rentalAssets')} />
                <ManageButton icon="calendar-outline" label="Availability" onPress={() => openOwnerRoute('/providerCalendar')} />
                {rental.itemType === 'VEHICLE' ? (
                  <ManageButton icon="location-outline" label="Pickup Map" onPress={() => openOwnerRoute('/editRentalLocation')} />
                ) : null}
              </View>
            </View>
          ) : null}

          {/* 4. Quick Highlights */}
          {highlights.length > 0 ? (
            <View style={styles.highlightsGrid}>
              {highlights.map((item) => (
                <View key={item.key} style={styles.highlightTile}>
                  <Ionicons name={item.icon} size={18} color="#10B981" />
                  <Text style={styles.highlightLabel}>{item.label}</Text>
                  <Text style={styles.highlightValue} numberOfLines={1}>
                    {item.value}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}

          {/* 5. Included for Free & Optional Add-ons */}
          {meta.freeItems?.length > 0 || showNoHelmetWarning || meta.paidAddons?.length > 0 ? (
            <View style={styles.sectionBlock}>
              <View style={styles.sectionTitleRow}>
                <Text style={styles.sectionTitle}>Included & Optional Add-ons</Text>
                <Text style={styles.sectionSubNote}>Per rental day</Text>
              </View>

              {meta.freeItems?.map((item, idx) => (
                <View key={`free-${idx}`} style={styles.freeItemCard}>
                  <View style={styles.freeItemLeft}>
                    <Ionicons name="checkmark-circle" size={18} color="#059669" />
                    <Text style={styles.freeItemText}>{item}</Text>
                  </View>
                  <View style={styles.freeBadge}>
                    <Text style={styles.freeBadgeText}>FREE</Text>
                  </View>
                </View>
              ))}

              {showNoHelmetWarning ? (
                <View style={styles.noHelmetBanner}>
                  <Ionicons name="warning-outline" size={16} color="#B45309" />
                  <Text style={styles.noHelmetText}>
                    No free helmets included — add optional helmets below if needed.
                  </Text>
                </View>
              ) : null}

              {meta.paidAddons?.length > 0 ? (
                <View style={styles.addonsWrap}>
                  <Text style={styles.optionalExtrasLabel}>OPTIONAL EXTRAS</Text>
                  {meta.paidAddons.map((addon) => {
                    const qty = addonQuantities[addon.id] || 0;
                    return (
                      <View key={addon.id} style={styles.addonCard}>
                        <View style={styles.flex}>
                          <Text style={styles.addonName}>{addon.name}</Text>
                          <Text style={styles.addonPrice}>
                            {`+${formatLkr(addon.pricePerDay)} / day · Max ${addon.maxQty}`}
                          </Text>
                        </View>
                        <View style={styles.stepper}>
                          <TouchableOpacity
                            style={[styles.stepperBtn, qty === 0 && styles.stepperBtnDisabled]}
                            onPress={() => handleStepAddon(addon, -1)}
                            disabled={qty === 0}
                          >
                            <Ionicons name="remove" size={16} color={qty === 0 ? '#CBD5E1' : '#0F172A'} />
                          </TouchableOpacity>
                          <Text style={styles.stepperQty}>{qty}</Text>
                          <TouchableOpacity
                            style={[styles.stepperBtn, qty >= addon.maxQty && styles.stepperBtnDisabled]}
                            onPress={() => handleStepAddon(addon, 1)}
                            disabled={qty >= addon.maxQty}
                          >
                            <Ionicons name="add" size={16} color={qty >= addon.maxQty ? '#CBD5E1' : '#2563EB'} />
                          </TouchableOpacity>
                        </View>
                      </View>
                    );
                  })}
                </View>
              ) : null}
            </View>
          ) : null}

          {/* 6. Fuel / Return Policy Callout */}
          <View style={styles.sectionBlock}>
            <View style={styles.policyCard}>
              <View style={styles.policyIconBox}>
                <Ionicons name={isEquipment ? 'shield-checkmark-outline' : 'flame-outline'} size={20} color="#B45309" />
              </View>
              <View style={styles.flex}>
                <Text style={styles.policyTitle}>{policyTitle}</Text>
                <Text style={styles.policyDesc}>{policyDesc}</Text>
              </View>
            </View>
          </View>

          {/* 7. Unified Rental Period & Availability */}
          <View
            style={styles.sectionBlock}
            onLayout={(e) => {
              availabilityOffset.current = e.nativeEvent.layout.y;
            }}
          >
            <View style={styles.sectionTitleRow}>
              <Text style={styles.sectionTitle}>Select Rental Period</Text>
              {rentalDays > 0 ? (
                <View style={styles.durationBadge}>
                  <Text style={styles.durationBadgeText}>
                    {`${rentalDays} ${rentalDays === 1 ? 'Day' : 'Days'}`}
                  </Text>
                </View>
              ) : null}
            </View>

            {/* Pickup / Return Summary + Time Pickers */}
            <View style={styles.pickupReturnGrid}>
              <View style={styles.dateSummaryBox}>
                <Text style={styles.dateBoxLabel}>PICKUP</Text>
                <Text style={styles.dateBoxValue}>
                  {range.startKey ? formatShortDateKey(range.startKey) : 'Tap calendar'}
                </Text>
                <TouchableOpacity
                  style={styles.timePillBtn}
                  onPress={() => setPickupTimeIdx((i) => (i + 1) % TIME_OPTIONS.length)}
                >
                  <Ionicons name="time-outline" size={13} color="#475569" />
                  <Text style={styles.timePillText}>{TIME_OPTIONS[pickupTimeIdx].label}</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.dateSummaryBox}>
                <Text style={styles.dateBoxLabel}>RETURN</Text>
                <Text style={styles.dateBoxValue}>
                  {range.endKey ? formatShortDateKey(range.endKey) : 'Tap calendar'}
                </Text>
                <TouchableOpacity
                  style={styles.timePillBtn}
                  onPress={() => setReturnTimeIdx((i) => (i + 1) % TIME_OPTIONS.length)}
                >
                  <Ionicons name="time-outline" size={13} color="#475569" />
                  <Text style={styles.timePillText}>{TIME_OPTIONS[returnTimeIdx].label}</Text>
                </TouchableOpacity>
              </View>
            </View>

            <RentalAvailabilityCalendar rentalId={rental.id} range={range} onRangeChange={setRange} />

            {/* Live Price Breakdown */}
            <View style={styles.breakdownCard}>
              <View style={styles.breakdownRow}>
                <Text style={styles.breakdownLabel}>
                  {rentalDays > 0
                    ? `${priceAmount} × ${rentalDays} ${rentalDays === 1 ? 'day' : 'days'}`
                    : 'Base daily rate'}
                </Text>
                <Text style={styles.breakdownVal}>
                  {baseEstimate ? formatLkr(baseEstimate.total) : priceAmount}
                </Text>
              </View>

              {addonsTotal > 0 ? (
                <View style={styles.breakdownRow}>
                  <Text style={styles.breakdownLabel}>Optional add-ons</Text>
                  <Text style={styles.breakdownVal}>{formatLkr(addonsTotal)}</Text>
                </View>
              ) : null}

              {totalIncludedKm ? (
                <View style={styles.breakdownRow}>
                  <Text style={styles.breakdownLabel}>Included distance allowance</Text>
                  <Text style={styles.breakdownVal}>{`${totalIncludedKm} km total`}</Text>
                </View>
              ) : null}

              <View style={styles.breakdownRow}>
                <Text style={styles.breakdownLabel}>Refundable deposit (at pickup)</Text>
                <Text style={styles.breakdownVal}>
                  {effectiveDeposit ? formatLkr(effectiveDeposit) : 'None'}
                </Text>
              </View>

              <View style={styles.breakdownTotalRow}>
                <Text style={styles.breakdownTotalLabel}>Estimated Total</Text>
                <Text style={styles.breakdownTotalVal}>
                  {estimatedTotal !== null ? formatLkr(estimatedTotal) : 'Select dates'}
                </Text>
              </View>
            </View>
          </View>

          {/* 8. Specifications & Description */}
          <View style={styles.sectionBlock}>
            <Text style={styles.sectionTitle}>Specifications</Text>
            {specRows.length > 0 ? (
              <View style={styles.specsTable}>
                {specRows.map((row, idx) => (
                  <View
                    key={`${row.label}-${idx}`}
                    style={[styles.specRow, idx === specRows.length - 1 && styles.specRowLast]}
                  >
                    <Text style={styles.specLabel}>{row.label}</Text>
                    <Text style={styles.specValue}>{row.value}</Text>
                  </View>
                ))}
              </View>
            ) : (
              <Text style={styles.emptyMuted}>No specifications provided</Text>
            )}

            {!booked ? (
              <RentalAssetSummary assets={rental.assets} style={styles.assetSummary} showAssetList />
            ) : null}

            {description ? (
              <View style={styles.descWrap}>
                <Text style={styles.sectionTitle}>Description</Text>
                <Text
                  style={styles.descriptionText}
                  numberOfLines={descriptionExpanded ? undefined : DESCRIPTION_PREVIEW_LINES}
                >
                  {description}
                </Text>
                {isLongDescription ? (
                  <TouchableOpacity onPress={() => setDescriptionExpanded((e) => !e)}>
                    <Text style={styles.readMoreText}>{descriptionExpanded ? 'Show Less' : 'Read More'}</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            ) : null}
          </View>

          {/* 9. Pickup Location */}
          <View style={styles.sectionBlock}>
            <View style={styles.sectionTitleRow}>
              <Text style={styles.sectionTitle}>Pickup Location</Text>
              {directionsUrl ? (
                <TouchableOpacity onPress={handleGetDirections}>
                  <Text style={styles.viewMapLink}>View on Map</Text>
                </TouchableOpacity>
              ) : null}
            </View>
            <PickupAerialPreview
              latitude={rental.vehicle?.latitude}
              longitude={rental.vehicle?.longitude}
              locationName={pickupLocation}
              onPress={directionsUrl ? handleGetDirections : undefined}
            />
            {showLocationNote ? (
              <View style={styles.locationNote}>
                <Ionicons name="information-circle" size={16} color="#2563EB" />
                <Text style={styles.locationNoteText}>
                  Exact pickup landmark is shared once the provider accepts your request.
                </Text>
                <TouchableOpacity onPress={() => setShowLocationNote(false)}>
                  <Ionicons name="close" size={16} color="#64748B" />
                </TouchableOpacity>
              </View>
            ) : null}
          </View>

          {/* 10. Provider Card */}
          {rental.provider ? (
            <View style={styles.sectionBlock}>
              <RentalProviderCard
                provider={rental.provider}
                onViewProfile={
                  rental.provider.id
                    ? () =>
                        router.push({
                          pathname: '/providerProfile',
                          params: { id: String(rental.provider.id) },
                        })
                    : undefined
                }
              />
              {!isOwner ? (
                <TouchableOpacity style={styles.messageProviderBtn} onPress={handleChatWithProvider}>
                  <Ionicons name="chatbubble-ellipses-outline" size={16} color="#1E293B" />
                  <Text style={styles.messageProviderText}>Message Provider</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : null}

          {/* 11. Reviews */}
          {!paused ? <View style={styles.sectionBlock}>
            <RentalReviewsSection rentalId={rental.id} />
          </View> : null}
        </View>
      </ScrollView>

      {/* Sticky actions for the owner and rental visitors */}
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
          <View style={styles.bottomPriceCol}>
            <View style={styles.bottomTotalRow}>
              <Text style={styles.bottomTotalAmount}>
                {estimatedTotal !== null ? formatLkr(estimatedTotal) : priceAmount}
              </Text>
              <Text style={styles.bottomTotalDays}>
                {rentalDays > 0 ? `/ ${rentalDays} ${rentalDays === 1 ? 'day' : 'days'}` : pricePeriod}
              </Text>
            </View>
            <Text style={styles.bottomSubText} numberOfLines={1}>
              {stickySubText}
            </Text>
          </View>
          <TouchableOpacity
            style={[styles.requestRentBtn, !canRent && styles.disabledBtn]}
            onPress={handleOpenRequestModal}
            disabled={!canRent}
            activeOpacity={0.85}
          >
            <Text style={styles.requestRentBtnText}>{canRent ? 'Request to Rent' : 'Booked'}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={listingStyles.reportBtn}
            accessibilityRole="button"
            accessibilityLabel="Report rental"
            onPress={() => setReportVisible(true)}
          >
            <Ionicons name="flag-outline" size={20} color="#2563EB" />
          </TouchableOpacity>
        </View>
      ) : null}

      {canContact && reportVisible ? (
        <ListingReportModal
          key={rental.id}
          title="Report rental"
          subtitle="Choose a reason and add an optional note for the admin."
          onClose={() => setReportVisible(false)}
          onSubmit={(reason, note) => reportRentalListing(rental.id, reason, note)}
        />
      ) : null}

      {/* Confirm Rental Request Bottom Sheet Modal */}
      <Modal
        visible={confirmModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setConfirmModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Confirm Rental Request</Text>
              <TouchableOpacity
                style={styles.modalCloseBtn}
                onPress={() => setConfirmModalVisible(false)}
              >
                <Ionicons name="close" size={18} color="#475569" />
              </TouchableOpacity>
            </View>

            <View style={styles.modalRows}>
              <View style={styles.modalRow}>
                <Text style={styles.modalRowLabel}>Item</Text>
                <Text style={styles.modalRowValue}>{title}</Text>
              </View>
              <View style={styles.modalRow}>
                <Text style={styles.modalRowLabel}>Rental Period</Text>
                <Text style={styles.modalRowValue}>
                  {`${formatShortDateKey(range.startKey)} (${TIME_OPTIONS[pickupTimeIdx].label}) – ${formatShortDateKey(range.endKey)} (${TIME_OPTIONS[returnTimeIdx].label})`}
                </Text>
              </View>
              {selectedAddonsList.length > 0 ? (
                <View style={styles.modalRow}>
                  <Text style={styles.modalRowLabel}>Add-ons</Text>
                  <Text style={styles.modalRowValue}>
                    {selectedAddonsList.map((a) => `${a.quantity}× ${a.name}`).join(', ')}
                  </Text>
                </View>
              ) : null}
              <View style={styles.modalRow}>
                <Text style={styles.modalRowLabel}>Refundable Deposit</Text>
                <Text style={styles.modalRowValue}>
                  {effectiveDeposit ? `${formatLkr(effectiveDeposit)} (at pickup)` : 'None'}
                </Text>
              </View>
              <View style={styles.modalTotalRow}>
                <Text style={styles.modalTotalLabel}>Estimated Total</Text>
                <Text style={styles.modalTotalValue}>
                  {estimatedTotal !== null ? formatLkr(estimatedTotal) : priceAmount}
                </Text>
              </View>
            </View>

            <TouchableOpacity
              style={styles.agreeRow}
              onPress={() => setAgreePolicy((a) => !a)}
              activeOpacity={0.8}
            >
              <Ionicons
                name={agreePolicy ? 'checkbox' : 'square-outline'}
                size={20}
                color={agreePolicy ? '#2563EB' : '#94A3B8'}
              />
              <Text style={styles.agreeText}>
                {`I agree to the ${policyTitle.toLowerCase()} and deposit terms.`}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.confirmSubmitBtn, (!agreePolicy || submittingBooking) && styles.disabledBtn]}
              onPress={handleSubmitBooking}
              disabled={!agreePolicy || submittingBooking}
            >
              {submittingBooking ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.confirmSubmitText}>Send Rental Request</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Fallback Hourly Booking Modal for legacy HOURLY listings */}
      {isHourly ? (
        <BookRentalModal
          visible={hourlyModalVisible}
          onClose={() => setHourlyModalVisible(false)}
          rental={rental}
          onBooked={() => {
            setHourlyModalVisible(false);
            loadRental();
          }}
        />
      ) : null}
      <BottomNav activeTab="rentals" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#FFFFFF' },
  flex: { flex: 1 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, gap: 10 },
  loadingText: { fontSize: 14, color: '#64748B', fontWeight: '500' },
  errorTitle: { fontSize: 18, fontWeight: '700', color: '#0F172A' },
  errorText: { fontSize: 13, color: '#64748B', textAlign: 'center' },
  goBackButton: { backgroundColor: '#2563EB', paddingHorizontal: 22, paddingVertical: 11, borderRadius: 12 },
  goBackButtonText: { color: '#FFFFFF', fontWeight: '700', fontSize: 14 },
  browseButton: { paddingHorizontal: 18, paddingVertical: 9 },
  browseButtonText: { color: '#2563EB', fontWeight: '600', fontSize: 13 },

  scrollContent: { paddingBottom: 100 },
  imageSection: { position: 'relative' },
  topGradient: { position: 'absolute', top: 0, left: 0, right: 0, height: 100 },
  topActions: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  circleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 6, shadowOffset: { width: 0, height: 2 } },
      android: { elevation: 4 },
    }),
  },

  body: { paddingHorizontal: 16, paddingTop: 16 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 },
  headerLeft: { flex: 1 },
  categoryBadge: {
    alignSelf: 'flex-start',
    fontSize: 10,
    fontWeight: '800',
    color: '#1D4ED8',
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    overflow: 'hidden',
    marginBottom: 6,
  },
  title: { fontSize: 20, fontWeight: '800', color: '#0F172A', lineHeight: 26 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 6 },
  ratingText: { fontSize: 12, fontWeight: '700', color: '#334155' },
  dotSep: { color: '#CBD5E1', marginHorizontal: 2 },
  locationMetaText: { fontSize: 12, color: '#64748B', flex: 1 },
  availPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  unavailPill: { backgroundColor: '#FEF2F2', borderColor: '#FECACA' },
  availDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#10B981' },
  unavailDot: { backgroundColor: '#EF4444' },
  availPillText: { fontSize: 11, fontWeight: '700', color: '#047857' },
  unavailPillText: { color: '#B91C1C' },

  pricingStrip: {
    marginTop: 14,
    padding: 14,
    borderRadius: 16,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  priceTopRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  priceRow: { flexDirection: 'row', alignItems: 'baseline' },
  priceAmount: { fontSize: 24, fontWeight: '800', color: '#0F172A' },
  pricePeriod: { fontSize: 12, fontWeight: '500', color: '#64748B' },
  minMaxText: { fontSize: 11, fontWeight: '600', color: '#64748B' },
  mileageGrid: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  mileageBox: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  mileageBoxLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  mileageBoxLabel: { fontSize: 11, fontWeight: '600', color: '#64748B' },
  mileageBoxValue: { fontSize: 13, fontWeight: '700', color: '#0F172A', marginTop: 3 },

  manageCard: {
    marginTop: 14,
    padding: 14,
    borderRadius: 14,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  manageTitle: { fontSize: 14, fontWeight: '700', color: '#1E3A8A' },
  manageSubtitle: { fontSize: 12, color: '#3B82F6', marginTop: 2, marginBottom: 10 },
  manageButtons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  manageButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#DBEAFE',
  },
  manageButtonIcon: { marginRight: 5 },
  manageButtonText: { fontSize: 12, fontWeight: '600', color: '#1D4ED8' },

  highlightsGrid: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 14,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  highlightTile: {
    flex: 1,
    alignItems: 'center',
    padding: 10,
    borderRadius: 12,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 3,
  },
  highlightLabel: { fontSize: 10, color: '#64748B', fontWeight: '600' },
  highlightValue: { fontSize: 12, color: '#0F172A', fontWeight: '700' },

  sectionBlock: {
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  sectionTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: '#0F172A' },
  sectionSubNote: { fontSize: 11, color: '#64748B', fontWeight: '500' },

  freeItemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 10,
    borderRadius: 12,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    marginBottom: 8,
  },
  freeItemLeft: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 },
  freeItemText: { fontSize: 13, fontWeight: '600', color: '#064E3B' },
  freeBadge: {
    backgroundColor: '#059669',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  freeBadgeText: { fontSize: 10, fontWeight: '800', color: '#FFFFFF' },

  noHelmetBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 10,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    marginBottom: 8,
  },
  noHelmetText: { flex: 1, fontSize: 12, color: '#92400E', fontWeight: '500' },

  addonsWrap: { marginTop: 6, gap: 8 },
  optionalExtrasLabel: { fontSize: 11, fontWeight: '700', color: '#64748B', letterSpacing: 0.6 },
  addonCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  addonName: { fontSize: 13, fontWeight: '700', color: '#0F172A' },
  addonPrice: { fontSize: 11, color: '#64748B', marginTop: 2 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stepperBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F8FAFC',
  },
  stepperBtnDisabled: { borderColor: '#E2E8F0', backgroundColor: '#F8FAFC' },
  stepperQty: { fontSize: 14, fontWeight: '700', color: '#0F172A', minWidth: 16, textAlign: 'center' },

  policyCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 14,
    borderRadius: 16,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  policyIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#FEF3C7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  policyTitle: { fontSize: 13, fontWeight: '700', color: '#78350F' },
  policyDesc: { fontSize: 12, color: '#92400E', marginTop: 2, lineHeight: 17 },

  durationBadge: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: '#EFF6FF',
  },
  durationBadgeText: { fontSize: 12, fontWeight: '700', color: '#1D4ED8' },

  pickupReturnGrid: { flexDirection: 'row', gap: 10, marginBottom: 12 },
  dateSummaryBox: {
    flex: 1,
    padding: 10,
    borderRadius: 12,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  dateBoxLabel: { fontSize: 10, fontWeight: '700', color: '#64748B', letterSpacing: 0.5 },
  dateBoxValue: { fontSize: 13, fontWeight: '700', color: '#0F172A', marginTop: 2 },
  timePillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 6,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignSelf: 'flex-start',
  },
  timePillText: { fontSize: 11, fontWeight: '600', color: '#334155' },

  breakdownCard: {
    marginTop: 12,
    padding: 14,
    borderRadius: 16,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 8,
  },
  breakdownRow: { flexDirection: 'row', justifyContent: 'space-between' },
  breakdownLabel: { fontSize: 12, color: '#475569' },
  breakdownVal: { fontSize: 12, fontWeight: '600', color: '#0F172A' },
  breakdownTotalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    marginTop: 2,
  },
  breakdownTotalLabel: { fontSize: 14, fontWeight: '700', color: '#0F172A' },
  breakdownTotalVal: { fontSize: 16, fontWeight: '800', color: '#2563EB' },

  specsTable: {
    marginTop: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    overflow: 'hidden',
  },
  specRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    gap: 12,
  },
  specRowLast: { borderBottomWidth: 0 },
  specLabel: { fontSize: 12, color: '#64748B', fontWeight: '500' },
  specValue: { fontSize: 12, color: '#0F172A', fontWeight: '700', flex: 1, textAlign: 'right' },
  emptyMuted: { fontSize: 12, color: '#94A3B8', marginTop: 4 },
  assetSummary: { marginTop: 12 },

  descWrap: { marginTop: 16 },
  descriptionText: { fontSize: 13, color: '#475569', lineHeight: 20, marginTop: 6 },
  readMoreText: { fontSize: 12, fontWeight: '700', color: '#2563EB', marginTop: 6 },

  viewMapLink: { fontSize: 12, fontWeight: '700', color: '#2563EB' },
  locationNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
    padding: 10,
    borderRadius: 12,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#DBEAFE',
  },
  locationNoteText: { flex: 1, fontSize: 11, color: '#1E3A8A', lineHeight: 16 },

  messageProviderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 10,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  messageProviderText: { fontSize: 13, fontWeight: '600', color: '#0F172A' },

  ownerButton: { flex: 1, paddingHorizontal: 8 },
  actionLabel: { ...listingStyles.chatBtnText, flexShrink: 1, textAlign: 'center' },
  bottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: 'rgba(255,255,255,0.97)',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  bottomPriceCol: { flex: 1 },
  bottomTotalRow: { flexDirection: 'row', alignItems: 'baseline', gap: 4 },
  bottomTotalAmount: { fontSize: 18, fontWeight: '800', color: '#0F172A' },
  bottomTotalDays: { fontSize: 12, fontWeight: '500', color: '#64748B' },
  bottomSubText: { fontSize: 11, fontWeight: '600', color: '#047857', marginTop: 1 },
  requestRentBtn: {
    backgroundColor: '#2563EB',
    paddingHorizontal: 20,
    paddingVertical: 13,
    borderRadius: 12,
  },
  requestRentBtnText: { fontSize: 14, fontWeight: '700', color: '#FFFFFF' },

  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 18,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  modalTitle: { fontSize: 16, fontWeight: '700', color: '#0F172A' },
  modalCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalRows: { paddingVertical: 12, gap: 10 },
  modalRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  modalRowLabel: { fontSize: 12, color: '#64748B' },
  modalRowValue: { fontSize: 12, fontWeight: '700', color: '#0F172A', flex: 1, textAlign: 'right' },
  modalTotalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  modalTotalLabel: { fontSize: 14, fontWeight: '700', color: '#0F172A' },
  modalTotalValue: { fontSize: 17, fontWeight: '800', color: '#2563EB' },

  agreeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
  },
  agreeText: { flex: 1, fontSize: 12, color: '#334155', lineHeight: 17 },
  confirmSubmitBtn: {
    marginTop: 6,
    backgroundColor: '#2563EB',
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  confirmSubmitText: { fontSize: 14, fontWeight: '700', color: '#FFFFFF' },
  disabledBtn: { opacity: 0.5 },
});
