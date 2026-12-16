import Image from '../../components/AppImage';
import React, { useState, useMemo, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  TextInput,
  Modal,
  ScrollView,
  Alert,
  Platform,
  RefreshControl,
  ActivityIndicator,
  Linking,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useRouter, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import BottomNav from '@/components/BottomNav';
import { useChat } from '@/features/chat/ChatContext';
import BookRentalModal from '@/features/rentals/components/BookRentalModal';
import bookingService from '@/services/bookingService';
import marketplaceService from '@/services/marketplaceService';

const COLORS = {
  primary: '#2563EB',
  primaryLight: '#EFF6FF',
  primaryDark: '#1D4ED8',
  background: '#F8FAFC',
  surface: '#FFFFFF',
  border: '#E2E8F0',
  text: '#0F172A',
  textSecondary: '#64748B',
  textMuted: '#94A3B8',
  success: '#16A34A',
  successBg: '#F0FDF4',
  successBorder: '#BBF7D0',
  warning: '#D97706',
  warningBg: '#FEF3C7',
  warningBorder: '#FDE68A',
  danger: '#DC2626',
  dangerBg: '#FEE2E2',
  dangerBorder: '#FECACA',
};

const BOOKING_TABS = ['All', 'Active', 'Pending', 'Completed', 'Rejected', 'Cancelled'];
const LISTING_TABS = ['All', 'Active', 'Sold'];
const CANCEL_REASONS = [
  'Change of plans',
  'Found alternative rental',
  'Timetable / Exam conflict',
  'Other',
];

const FALLBACK_IMAGE =
  'https://images.unsplash.com/photo-1558981403-c5f9899a28bc?w=600&q=80';
const FALLBACK_AVATAR =
  'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150&q=80';

function formatDateTimeShort(isoValue) {
  if (!isoValue) return 'Not scheduled';
  const date = new Date(isoValue);
  if (Number.isNaN(date.getTime())) return 'Not scheduled';
  return date.toLocaleDateString('en-US', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatDateRangeShort(startIso, endIso) {
  const start = new Date(startIso);
  const end = new Date(endIso);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return 'Dates scheduled';
  }
  const startStr = start.toLocaleDateString('en-US', { day: 'numeric', month: 'short' });
  const endStr = end.toLocaleDateString('en-US', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  return `${startStr} - ${endStr}`;
}

function getPaymentStatusLabel(status) {
  switch (status) {
    case 'ACCEPTED':
      return 'Confirmed';
    case 'COMPLETED':
      return 'Completed';
    case 'REJECTED':
      return 'Declined / Slot Released';
    case 'CANCELLED':
      return 'Cancelled / Slot Released';
    default:
      return 'Pay on Pickup';
  }
}

// Normalizes backend RentalBooking records to the screen's UI data format
function normalizeBooking(b) {
  if (!b || typeof b !== 'object') return null;

  const listing = b.rentalListing || b.listing || {};
  const provider = listing.provider || b.provider || {};
  const providerProfile = provider.userProfile || {};
  const status = String(b.status || 'PENDING').toUpperCase();

  const start = new Date(b.startDate);
  const end = new Date(b.endDate);
  const validDates = !Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime());

  const diffDays = validDates
    ? Math.max(1, Math.ceil((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)))
    : 1;

  const totalPrice = Number(b.totalPrice ?? listing.rentalPrice ?? 0);
  const securityDeposit =
    b.securityDeposit !== undefined && b.securityDeposit !== null
      ? Number(b.securityDeposit)
      : Math.max(1500, Math.round(totalPrice * 0.25));

  const providerName =
    provider.displayName ||
    providerProfile.fullName ||
    provider.fullName ||
    provider.name ||
    b.host?.name ||
    'Verified Campus Provider';

  const providerRating = provider.rating
    ? `${provider.rating} ★`
    : b.host?.rating || 'Verified Provider';

  const rentalListingId = listing.id ?? b.rentalListingId ?? null;
  const image =
    listing.primaryImageUrl ||
    listing.images?.[0] ||
    b.image ||
    FALLBACK_IMAGE;

  const pickupLocation =
    listing.pickupLocationName ||
    listing.vehicleDetail?.pickupLocationName ||
    b.pickupLocation ||
    'Campus Pickup Point';

  return {
    id: String(b.id),
    rentalListingId,
    rentalListing: rentalListingId
      ? {
          id: rentalListingId,
          title: listing.title || b.title || 'Rental Item',
          rentalPrice: Number(listing.rentalPrice ?? b.pricePerDay ?? totalPrice),
          rentalPeriod: listing.rentalPeriod || 'DAILY',
          pickupLocationName: pickupLocation,
          primaryImageUrl: image,
          vehicleDetail: listing.vehicleDetail || null,
        }
      : null,
    bookingNumber: b.bookingNumber || `UB-${b.id}`,
    title: listing.title || b.title || 'Rental Item',
    category: listing.itemType || b.category || 'Rental',
    vehicleType: listing.vehicleDetail?.vehicleType || b.vehicleType || null,
    image,
    startDate: b.startDate || null,
    endDate: b.endDate || null,
    formattedStart: formatDateTimeShort(b.startDate),
    formattedEnd: formatDateTimeShort(b.endDate),
    formattedDates: formatDateRangeShort(b.startDate, b.endDate),
    duration: `${diffDays} Day${diffDays > 1 ? 's' : ''}`,
    pricePerDay: Number(listing.rentalPrice ?? b.pricePerDay ?? totalPrice),
    totalPrice,
    securityDeposit,
    status,
    pickupLocation,
    host: {
      id: provider.id ?? provider.userId ?? b.providerId ?? null,
      name: providerName,
      role: 'Verified Campus Provider',
      phone: provider.contactNumber || providerProfile.contactNumber || b.host?.phone || '',
      rating: providerRating,
      avatar: provider.avatar || providerProfile.avatarUrl || b.host?.avatar || FALLBACK_AVATAR,
    },
    pickupInstructions:
      b.pickupInstructions ||
      listing.pickupInstructions ||
      'Collect vehicle key/item at the designated campus pickup point. Please present your student ID card.',
    paymentStatus: getPaymentStatusLabel(status),
    cancellationReason: b.cancellationReason || null,
    rejectionReason: b.rejectionReason || null,
    userDetailsPdfUrl: b.userDetailsPdfUrl || null,
  };
}

function normalizeUserListing(raw) {
  if (!raw || typeof raw !== 'object') return null;

  const rawStatus = String(raw.status || 'active').toLowerCase();
  const displayStatus = rawStatus === 'sold' ? 'Sold' : 'Active';

  return {
    id: String(raw.id),
    title: raw.title || 'Untitled Listing',
    type: raw.type || (raw.rentalPrice ? 'Rental' : 'Marketplace'),
    price: Number(raw.price ?? raw.rentalPrice ?? 0),
    status: displayStatus,
    views: Number(raw.viewsCount ?? raw.views ?? 0),
    inquiries: Number(raw.inquiriesCount ?? raw.inquiries ?? 0),
    image: raw.primaryImageUrl || raw.images?.[0] || raw.image || FALLBACK_IMAGE,
    date: raw.createdAt
      ? `Listed ${new Date(raw.createdAt).toLocaleDateString('en-US', { day: 'numeric', month: 'short' })}`
      : raw.date || 'Active listing',
  };
}

function getStatusBadge(status) {
  switch (status) {
    case 'ACCEPTED':
      return {
        label: 'Active / Confirmed',
        icon: 'checkmark-circle',
        bg: COLORS.successBg,
        text: COLORS.success,
        border: COLORS.successBorder,
      };
    case 'PENDING':
      return {
        label: 'Pending Approval',
        icon: 'time',
        bg: COLORS.warningBg,
        text: COLORS.warning,
        border: COLORS.warningBorder,
      };
    case 'COMPLETED':
      return {
        label: 'Completed',
        icon: 'checkmark-done-circle',
        bg: COLORS.primaryLight,
        text: COLORS.primary,
        border: '#BFDBFE',
      };
    case 'REJECTED':
      return {
        label: 'Rejected',
        icon: 'close-circle',
        bg: COLORS.dangerBg,
        text: COLORS.danger,
        border: COLORS.dangerBorder,
      };
    case 'CANCELLED':
      return {
        label: 'Cancelled',
        icon: 'ban-outline',
        bg: '#F1F5F9',
        text: COLORS.textSecondary,
        border: COLORS.border,
      };
    default:
      return {
        label: status,
        icon: 'information-circle',
        bg: '#F1F5F9',
        text: COLORS.textSecondary,
        border: COLORS.border,
      };
  }
}

export default function MyBookingsScreen({
  onBack,
  onNavigate,
  initialSection = 'bookings',
}) {
  const router = useRouter();
  const { createOrGetConversation } = useChat();

  // Main section toggle: 'bookings' (items I booked) vs 'listings' (my published items)
  const [activeSection, setActiveSection] = useState(initialSection);

  // Filter tabs & search
  const [bookingFilter, setBookingFilter] = useState('All');
  const [listingFilter, setListingFilter] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [showSearchBar, setShowSearchBar] = useState(false);

  // Bookings live state
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [nextCursor, setNextCursor] = useState(null);
  const [loadError, setLoadError] = useState(null);

  // My Listings live state
  const [myListings, setMyListings] = useState([]);
  const [listingsLoading, setListingsLoading] = useState(false);
  const [listingsRefreshing, setListingsRefreshing] = useState(false);

  // Action & modal states
  const [cancelling, setCancelling] = useState(false);
  const [selectedBooking, setSelectedBooking] = useState(null);
  const [isCancelModalVisible, setIsCancelModalVisible] = useState(false);
  const [bookingToCancel, setBookingToCancel] = useState(null);
  const [cancelReason, setCancelReason] = useState(CANCEL_REASONS[0]);
  const [customCancelNote, setCustomCancelNote] = useState('');
  const [rebookRental, setRebookRental] = useState(null);

  const isLoadingMoreRef = useRef(false);

  const loadMyBookings = useCallback(async ({ refresh = false } = {}) => {
    if (refresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setLoadError(null);

    try {
      const response = await bookingService.getMyBookings({ limit: 20 });
      const rawList = Array.isArray(response?.data?.bookings)
        ? response.data.bookings
        : Array.isArray(response?.data)
          ? response.data
          : [];

      const normalized = rawList.map(normalizeBooking).filter(Boolean);
      setBookings(normalized);
      setNextCursor(response?.data?.nextCursor ?? null);
    } catch (error) {
      console.warn('Could not fetch live bookings:', error?.message);
      setLoadError(error?.message || 'Could not load your bookings.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  const loadMoreBookings = useCallback(async () => {
    if (loading || refreshing || isLoadingMoreRef.current || nextCursor === null) {
      return;
    }

    isLoadingMoreRef.current = true;
    setLoadingMore(true);

    try {
      const response = await bookingService.getMyBookings({
        limit: 20,
        cursor: nextCursor,
      });
      const rawList = Array.isArray(response?.data?.bookings) ? response.data.bookings : [];
      const normalized = rawList.map(normalizeBooking).filter(Boolean);

      setBookings((prev) => {
        const seen = new Set(prev.map((item) => item.id));
        const additions = normalized.filter((item) => !seen.has(item.id));
        return [...prev, ...additions];
      });
      setNextCursor(response?.data?.nextCursor ?? null);
    } catch (error) {
      console.warn('Could not load more bookings:', error?.message);
    } finally {
      isLoadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [loading, refreshing, nextCursor]);

  const loadMyListings = useCallback(async ({ refresh = false } = {}) => {
    if (refresh) {
      setListingsRefreshing(true);
    } else {
      setListingsLoading(true);
    }

    try {
      const data = await marketplaceService.getMyListings();
      const normalized = Array.isArray(data)
        ? data.map(normalizeUserListing).filter(Boolean)
        : [];
      setMyListings(normalized);
    } catch (error) {
      console.warn('Could not fetch my listings:', error?.message);
    } finally {
      setListingsLoading(false);
      setListingsRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadMyBookings();
      loadMyListings();
    }, [loadMyBookings, loadMyListings])
  );

  const bookingCounts = useMemo(() => {
    let active = 0;
    let pending = 0;
    let completed = 0;
    let rejected = 0;
    let cancelled = 0;

    bookings.forEach((b) => {
      if (b.status === 'ACCEPTED') active += 1;
      else if (b.status === 'PENDING') pending += 1;
      else if (b.status === 'COMPLETED') completed += 1;
      else if (b.status === 'REJECTED') rejected += 1;
      else if (b.status === 'CANCELLED') cancelled += 1;
    });

    return {
      All: bookings.length,
      Active: active,
      Pending: pending,
      Completed: completed,
      Rejected: rejected,
      Cancelled: cancelled,
    };
  }, [bookings]);

  const filteredBookings = useMemo(() => {
    return bookings.filter((item) => {
      if (bookingFilter === 'Active' && item.status !== 'ACCEPTED') return false;
      if (bookingFilter === 'Pending' && item.status !== 'PENDING') return false;
      if (bookingFilter === 'Completed' && item.status !== 'COMPLETED') return false;
      if (bookingFilter === 'Rejected' && item.status !== 'REJECTED') return false;
      if (bookingFilter === 'Cancelled' && item.status !== 'CANCELLED') return false;

      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase().trim();
        return (
          item.title.toLowerCase().includes(query) ||
          item.bookingNumber.toLowerCase().includes(query) ||
          item.host.name.toLowerCase().includes(query) ||
          item.pickupLocation.toLowerCase().includes(query)
        );
      }

      return true;
    });
  }, [bookings, bookingFilter, searchQuery]);

  const filteredListings = useMemo(() => {
    return myListings.filter((item) => {
      if (listingFilter !== 'All' && item.status !== listingFilter) return false;
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase().trim();
        return item.title.toLowerCase().includes(query);
      }
      return true;
    });
  }, [myListings, listingFilter, searchQuery]);

  const handleBack = () => {
    if (onBack) return onBack();
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/home');
    }
  };

  const handleContactHost = async (hostName, booking) => {
    const target = booking || selectedBooking;
    if (selectedBooking) {
      setSelectedBooking(null);
    }
    const convId = await createOrGetConversation({
      partnerId: target?.host?.id ?? null,
      name: hostName,
      role: 'seller',
      badge: 'Rental Provider',
      isVerified: true,
      avatar: target?.host?.avatar,
      phone: target?.host?.phone || '',
      item: target
        ? {
            id: target.rentalListingId || target.id,
            title: target.title,
            price: `LKR ${target.pricePerDay.toLocaleString('en-US')} / day`,
            category: 'Rental',
            listingType: 'rental',
            image: target.image,
            location: target.pickupLocation,
          }
        : null,
    });
    router.push({ pathname: '/chat/[id]', params: { id: convId } });
  };

  const handleCallHost = async (phoneNumber) => {
    if (!phoneNumber) {
      Alert.alert('Phone Unavailable', 'This provider has not shared a contact number.');
      return;
    }
    const telUrl = `tel:${String(phoneNumber).replace(/\s+/g, '')}`;
    try {
      await Linking.openURL(telUrl);
    } catch {
      Alert.alert('Call Unavailable', `Could not open dialer for ${phoneNumber}.`);
    }
  };

  const handleRentAgain = (item) => {
    if (selectedBooking) {
      setSelectedBooking(null);
    }
    if (item?.rentalListing) {
      setRebookRental(item.rentalListing);
      return;
    }
    router.push('/rentals');
  };

  const initiateCancel = (booking) => {
    setCancelReason(CANCEL_REASONS[0]);
    setCustomCancelNote('');
    setBookingToCancel(booking);
    setIsCancelModalVisible(true);
  };

  const confirmCancel = async () => {
    if (!bookingToCancel || cancelling) return;

    const finalReason =
      cancelReason === 'Other'
        ? customCancelNote.trim() || 'Cancelled by student'
        : cancelReason;

    setCancelling(true);
    try {
      await bookingService.cancelBooking(bookingToCancel.id, finalReason);

      setBookings((current) =>
        current.map((item) =>
          item.id === bookingToCancel.id
            ? {
                ...item,
                status: 'CANCELLED',
                cancellationReason: finalReason,
                paymentStatus: 'Cancelled / Slot Released',
              }
            : item
        )
      );

      setIsCancelModalVisible(false);
      setSelectedBooking(null);
      const bookingNum = bookingToCancel.bookingNumber;
      setBookingToCancel(null);

      Alert.alert(
        'Booking Cancelled',
        `Booking #${bookingNum} has been successfully cancelled. The reserved time slot has been immediately released for other students.`
      );
    } catch (error) {
      console.error('Cancellation failed:', error);
      Alert.alert(
        'Cancellation Error',
        error?.message || 'Could not cancel booking. Please try again.'
      );
    } finally {
      setCancelling(false);
    }
  };

  const renderBookingCard = ({ item }) => {
    const statusMeta = getStatusBadge(item.status);
    const noteText = item.rejectionReason || item.cancellationReason;

    return (
      <View style={styles.bookingCard}>
        {/* Card Header: Booking Reference & Status Badge */}
        <View style={styles.cardHeader}>
          <View style={styles.bookingIdBadge}>
            <Ionicons name="receipt-outline" size={13} color={COLORS.textSecondary} />
            <Text style={styles.bookingIdText}>#{item.bookingNumber}</Text>
          </View>

          <View
            style={[
              styles.statusBadge,
              { backgroundColor: statusMeta.bg, borderColor: statusMeta.border },
            ]}
          >
            <Ionicons name={statusMeta.icon} size={13} color={statusMeta.text} />
            <Text style={[styles.statusBadgeText, { color: statusMeta.text }]}>
              {statusMeta.label}
            </Text>
          </View>
        </View>

        {/* Card Body: Thumbnail & Details */}
        <View style={styles.cardBody}>
          <Image rental source={{ uri: item.image }} style={styles.itemImage} />

          <View style={styles.itemInfo}>
            <View style={styles.categoryPill}>
              <Text style={styles.categoryPillText}>
                {item.vehicleType ? item.vehicleType : item.category}
              </Text>
            </View>

            <Text style={styles.itemTitle} numberOfLines={2}>
              {item.title}
            </Text>

            {/* Host Details */}
            <View style={styles.hostRow}>
              <Ionicons name="person-circle-outline" size={14} color={COLORS.textSecondary} />
              <Text style={styles.hostText} numberOfLines={1}>
                {item.host.name} • {item.host.rating}
              </Text>
            </View>

            {/* Dates & Duration */}
            <View style={styles.detailRow}>
              <Ionicons name="calendar-outline" size={13} color={COLORS.primary} />
              <Text style={styles.detailText} numberOfLines={1}>
                {item.formattedDates}
              </Text>
              <View style={styles.durationPill}>
                <Text style={styles.durationPillText}>{item.duration}</Text>
              </View>
            </View>

            {/* Pickup Location */}
            <View style={styles.detailRow}>
              <Ionicons name="location-outline" size={13} color={COLORS.danger} />
              <Text style={styles.detailText} numberOfLines={1}>
                {item.pickupLocation}
              </Text>
            </View>
          </View>
        </View>

        {noteText ? (
          <View style={styles.reasonBanner}>
            <Ionicons name="information-circle-outline" size={14} color={COLORS.textSecondary} />
            <Text style={styles.reasonBannerText} numberOfLines={2}>
              Reason: {noteText}
            </Text>
          </View>
        ) : null}

        {/* Card Footer: Price & Quick Action Buttons */}
        <View style={styles.cardFooter}>
          <View>
            <Text style={styles.priceLabel}>Total Price</Text>
            <Text style={styles.priceValue}>
              LKR {item.totalPrice.toLocaleString('en-US')}
            </Text>
          </View>

          <View style={styles.actionButtonsRow}>
            <TouchableOpacity
              style={styles.secondaryButton}
              onPress={() => handleContactHost(item.host.name, item)}
              accessibilityRole="button"
              accessibilityLabel={`Contact ${item.host.name}`}
            >
              <Ionicons name="chatbubble-ellipses-outline" size={15} color={COLORS.primary} />
              <Text style={styles.secondaryButtonText}>Chat</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.primaryButton}
              onPress={() => setSelectedBooking(item)}
              accessibilityRole="button"
              accessibilityLabel={`View details for ${item.title}`}
            >
              <Text style={styles.primaryButtonText}>Details</Text>
              <Ionicons name="chevron-forward" size={14} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
        </View>

        {/* Secondary Action Row for Cancel / Rebook */}
        {(item.status === 'PENDING' || item.status === 'ACCEPTED') && (
          <View style={styles.subActionRow}>
            <TouchableOpacity
              style={styles.cancelLink}
              onPress={() => initiateCancel(item)}
            >
              <Ionicons name="close-circle-outline" size={14} color={COLORS.danger} />
              <Text style={styles.cancelLinkText}>
                {item.status === 'ACCEPTED'
                  ? 'Cancel Active Reservation'
                  : 'Cancel Booking Request'}
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {(item.status === 'COMPLETED' ||
          item.status === 'CANCELLED' ||
          item.status === 'REJECTED') && (
          <View style={styles.subActionRow}>
            <TouchableOpacity
              style={styles.rebookLink}
              onPress={() => handleRentAgain(item)}
            >
              <Ionicons name="refresh-outline" size={14} color={COLORS.primary} />
              <Text style={styles.rebookLinkText}>Rent Again</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
    );
  };

  const renderListingCard = ({ item }) => {
    return (
      <TouchableOpacity
        style={styles.bookingCard}
        activeOpacity={0.85}
        onPress={() => router.push('/myListings')}
      >
        <View style={styles.cardHeader}>
          <View style={styles.categoryPill}>
            <Text style={styles.categoryPillText}>{item.type}</Text>
          </View>
          <View
            style={[
              styles.statusBadge,
              {
                backgroundColor: item.status === 'Active' ? COLORS.successBg : '#F1F5F9',
                borderColor: item.status === 'Active' ? COLORS.successBorder : '#E2E8F0',
              },
            ]}
          >
            <Text
              style={[
                styles.statusBadgeText,
                { color: item.status === 'Active' ? COLORS.success : COLORS.textSecondary },
              ]}
            >
              {item.status}
            </Text>
          </View>
        </View>

        <View style={styles.cardBody}>
          <Image rental source={{ uri: item.image }} style={styles.itemImage} />
          <View style={styles.itemInfo}>
            <Text style={styles.itemTitle} numberOfLines={2}>
              {item.title}
            </Text>
            <Text style={styles.priceValue}>
              LKR {item.price.toLocaleString('en-US')}
            </Text>
            <Text style={styles.hostText}>{item.date}</Text>

            <View style={styles.statsRow}>
              <View style={styles.statItem}>
                <Ionicons name="eye-outline" size={13} color={COLORS.textSecondary} />
                <Text style={styles.statText}>{item.views} views</Text>
              </View>
              <View style={styles.statItem}>
                <Ionicons name="chatbubbles-outline" size={13} color={COLORS.textSecondary} />
                <Text style={styles.statText}>{item.inquiries} inquiries</Text>
              </View>
            </View>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <StatusBar style="dark" backgroundColor="#FFFFFF" />

      {/* 1. TOP APP BAR */}
      <View style={styles.header}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Go back"
          style={styles.headerIconButton}
          onPress={handleBack}
        >
          <Ionicons name="arrow-back" size={22} color={COLORS.text} />
        </TouchableOpacity>

        <View style={styles.headerCenter}>
          <Text style={styles.headerTitle}>
            {activeSection === 'bookings' ? 'My Bookings' : 'My Listings'}
          </Text>
          <Text style={styles.headerSubtitle}>
            {activeSection === 'bookings'
              ? 'Campus vehicle & equipment rentals'
              : 'Items you have posted for rent/sale'}
          </Text>
        </View>

        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Toggle search"
          style={styles.headerIconButton}
          onPress={() => setShowSearchBar((prev) => !prev)}
        >
          <Ionicons
            name={showSearchBar ? 'close' : 'search-outline'}
            size={22}
            color={COLORS.text}
          />
        </TouchableOpacity>
      </View>

      {/* 2. SECTION SWITCHER */}
      <View style={styles.sectionSwitcherContainer}>
        <View style={styles.segmentedControl}>
          <TouchableOpacity
            style={[
              styles.segmentButton,
              activeSection === 'bookings' && styles.segmentButtonActive,
            ]}
            onPress={() => setActiveSection('bookings')}
            accessibilityRole="tab"
            accessibilityState={{ selected: activeSection === 'bookings' }}
          >
            <Ionicons
              name="calendar"
              size={15}
              color={activeSection === 'bookings' ? '#FFFFFF' : COLORS.textSecondary}
            />
            <Text
              style={[
                styles.segmentText,
                activeSection === 'bookings' && styles.segmentTextActive,
              ]}
            >
              My Bookings ({bookings.length})
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.segmentButton,
              activeSection === 'listings' && styles.segmentButtonActive,
            ]}
            onPress={() => setActiveSection('listings')}
            accessibilityRole="tab"
            accessibilityState={{ selected: activeSection === 'listings' }}
          >
            <Ionicons
              name="pricetags"
              size={15}
              color={activeSection === 'listings' ? '#FFFFFF' : COLORS.textSecondary}
            />
            <Text
              style={[
                styles.segmentText,
                activeSection === 'listings' && styles.segmentTextActive,
              ]}
            >
              My Listings ({myListings.length})
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* 3. SEARCH BAR */}
      {showSearchBar && (
        <View style={styles.searchContainer}>
          <Ionicons name="search" size={18} color={COLORS.textSecondary} />
          <TextInput
            placeholder={
              activeSection === 'bookings'
                ? 'Search by title, booking #, or location...'
                : 'Search your listings...'
            }
            placeholderTextColor={COLORS.textMuted}
            value={searchQuery}
            onChangeText={setSearchQuery}
            style={styles.searchInput}
            autoFocus
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity onPress={() => setSearchQuery('')}>
              <Ionicons name="close-circle" size={18} color={COLORS.textMuted} />
            </TouchableOpacity>
          )}
        </View>
      )}

      {/* 4. FILTER TABS */}
      <View style={styles.tabsWrapper}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabsScrollContent}
        >
          {activeSection === 'bookings'
            ? BOOKING_TABS.map((tab) => {
                const isSelected = bookingFilter === tab;
                const count = bookingCounts[tab] ?? 0;

                return (
                  <TouchableOpacity
                    key={tab}
                    style={[styles.tabChip, isSelected && styles.tabChipActive]}
                    onPress={() => setBookingFilter(tab)}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: isSelected }}
                  >
                    <Text style={[styles.tabChipText, isSelected && styles.tabChipTextActive]}>
                      {tab}
                    </Text>
                    <View
                      style={[
                        styles.tabBadge,
                        isSelected ? styles.tabBadgeActive : styles.tabBadgeInactive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.tabBadgeText,
                          isSelected && styles.tabBadgeTextActive,
                        ]}
                      >
                        {count}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })
            : LISTING_TABS.map((tab) => {
                const isSelected = listingFilter === tab;
                let count = myListings.length;
                if (tab !== 'All') count = myListings.filter((l) => l.status === tab).length;

                return (
                  <TouchableOpacity
                    key={tab}
                    style={[styles.tabChip, isSelected && styles.tabChipActive]}
                    onPress={() => setListingFilter(tab)}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: isSelected }}
                  >
                    <Text style={[styles.tabChipText, isSelected && styles.tabChipTextActive]}>
                      {tab}
                    </Text>
                    <View
                      style={[
                        styles.tabBadge,
                        isSelected ? styles.tabBadgeActive : styles.tabBadgeInactive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.tabBadgeText,
                          isSelected && styles.tabBadgeTextActive,
                        ]}
                      >
                        {count}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
        </ScrollView>
      </View>

      {/* Error Banner for Bookings */}
      {activeSection === 'bookings' && loadError ? (
        <View style={styles.errorBanner}>
          <Ionicons name="alert-circle" size={18} color={COLORS.danger} style={{ marginRight: 8 }} />
          <Text style={styles.errorBannerText}>{loadError}</Text>
          <TouchableOpacity style={styles.retryBtn} onPress={() => loadMyBookings()}>
            <Text style={styles.retryBtnText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {/* 5. MAIN CONTENT LIST */}
      <View style={styles.mainContainer}>
        {activeSection === 'bookings' ? (
          loading && bookings.length === 0 ? (
            <View style={styles.centeredLoader}>
              <ActivityIndicator size="large" color={COLORS.primary} />
              <Text style={styles.loaderText}>Loading your rental bookings...</Text>
            </View>
          ) : (
            <FlatList
              data={filteredBookings}
              keyExtractor={(item) => String(item.id)}
              renderItem={renderBookingCard}
              contentContainerStyle={styles.listContent}
              showsVerticalScrollIndicator={false}
              onEndReached={loadMoreBookings}
              onEndReachedThreshold={0.4}
              refreshControl={
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={() => loadMyBookings({ refresh: true })}
                  colors={[COLORS.primary]}
                  tintColor={COLORS.primary}
                />
              }
              ListFooterComponent={
                loadingMore ? (
                  <ActivityIndicator
                    size="small"
                    color={COLORS.primary}
                    style={{ marginVertical: 14 }}
                  />
                ) : null
              }
              ListEmptyComponent={
                <View style={styles.emptyContainer}>
                  <View style={styles.emptyIconCircle}>
                    <Ionicons name="calendar-outline" size={40} color={COLORS.primary} />
                  </View>
                  <Text style={styles.emptyTitle}>No {bookingFilter.toLowerCase()} bookings</Text>
                  <Text style={styles.emptyDescription}>
                    {searchQuery
                      ? `No reservations matching "${searchQuery}" found.`
                      : bookingFilter === 'All'
                      ? 'You have not booked any rental vehicles or equipment yet.'
                      : `You have no ${bookingFilter.toLowerCase()} rental reservations at the moment.`}
                  </Text>

                  <TouchableOpacity
                    style={styles.emptyCtaButton}
                    onPress={() => router.push('/rentals')}
                    accessibilityRole="button"
                  >
                    <Ionicons name="search" size={16} color="#FFFFFF" style={{ marginRight: 6 }} />
                    <Text style={styles.emptyCtaButtonText}>Explore Rentals</Text>
                  </TouchableOpacity>
                </View>
              }
            />
          )
        ) : listingsLoading && myListings.length === 0 ? (
          <View style={styles.centeredLoader}>
            <ActivityIndicator size="large" color={COLORS.primary} />
            <Text style={styles.loaderText}>Loading your listings...</Text>
          </View>
        ) : (
          <FlatList
            data={filteredListings}
            keyExtractor={(item) => item.id}
            renderItem={renderListingCard}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl
                refreshing={listingsRefreshing}
                onRefresh={() => loadMyListings({ refresh: true })}
                colors={[COLORS.primary]}
                tintColor={COLORS.primary}
              />
            }
            ListHeaderComponent={
              <TouchableOpacity
                style={styles.providerRequestsBanner}
                onPress={() => router.push('/providerBookings')}
                activeOpacity={0.85}
              >
                <View style={styles.providerRequestsIcon}>
                  <Ionicons name="clipboard-outline" size={20} color={COLORS.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.providerRequestsTitle}>Incoming Rental Requests</Text>
                  <Text style={styles.providerRequestsSubtitle}>
                    Accept, reject, or complete student bookings on your listings
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={COLORS.primary} />
              </TouchableOpacity>
            }
            ListEmptyComponent={
              <View style={styles.emptyContainer}>
                <View style={styles.emptyIconCircle}>
                  <Ionicons name="albums-outline" size={40} color={COLORS.primary} />
                </View>
                <Text style={styles.emptyTitle}>No listings found</Text>
                <Text style={styles.emptyDescription}>
                  Post items you want to rent or sell to other university students.
                </Text>
                <TouchableOpacity
                  style={styles.emptyCtaButton}
                  onPress={() => router.push('/myListings')}
                  accessibilityRole="button"
                >
                  <Ionicons name="layers-outline" size={16} color="#FFFFFF" style={{ marginRight: 6 }} />
                  <Text style={styles.emptyCtaButtonText}>Manage My Listings</Text>
                </TouchableOpacity>
              </View>
            }
          />
        )}
      </View>

      {/* 6. BOTTOM NAVIGATION */}
      <BottomNav
        activeTab="rentals"
        setActiveTab={onNavigate ? (tab) => onNavigate(tab) : undefined}
      />

      {/* 7. BOOKING DETAILS MODAL */}
      <Modal
        visible={!!selectedBooking}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setSelectedBooking(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContainer}>
            {/* Modal Header */}
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalTitle}>Booking Details</Text>
                <Text style={styles.modalSubtitle}>
                  Ref: #{selectedBooking?.bookingNumber}
                </Text>
              </View>

              <TouchableOpacity
                style={styles.closeModalButton}
                onPress={() => setSelectedBooking(null)}
              >
                <Ionicons name="close" size={22} color={COLORS.text} />
              </TouchableOpacity>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.modalScrollContent}
            >
              {selectedBooking && (
                <>
                  {/* Status Banner */}
                  {(() => {
                    const meta = getStatusBadge(selectedBooking.status);
                    return (
                      <View
                        style={[
                          styles.modalStatusBanner,
                          { backgroundColor: meta.bg, borderColor: meta.border },
                        ]}
                      >
                        <Ionicons name={meta.icon} size={18} color={meta.text} />
                        <View style={{ flex: 1, marginLeft: 8 }}>
                          <Text style={[styles.modalStatusText, { color: meta.text }]}>
                            {meta.label}
                          </Text>
                          <Text style={styles.modalStatusSubtext}>
                            Payment: {selectedBooking.paymentStatus}
                          </Text>
                          {selectedBooking.rejectionReason || selectedBooking.cancellationReason ? (
                            <Text style={styles.modalStatusReason}>
                              Reason: {selectedBooking.rejectionReason || selectedBooking.cancellationReason}
                            </Text>
                          ) : null}
                        </View>
                      </View>
                    );
                  })()}

                  {/* Item Summary Card */}
                  <View style={styles.modalItemCard}>
                    <Image rental
                      source={{ uri: selectedBooking.image }}
                      style={styles.modalItemImage}
                    />
                    <View style={styles.modalItemDetails}>
                      <Text style={styles.modalItemTitle}>{selectedBooking.title}</Text>
                      <Text style={styles.modalCategoryText}>
                        {selectedBooking.vehicleType || selectedBooking.category}
                      </Text>
                      <Text style={styles.modalDailyRate}>
                        LKR {selectedBooking.pricePerDay.toLocaleString('en-US')} / day
                      </Text>
                    </View>
                  </View>

                  {/* Provider Card */}
                  <View style={styles.sectionBox}>
                    <Text style={styles.sectionBoxTitle}>Rental Provider / Host</Text>
                    <View style={styles.providerRow}>
                      <Image avatar
                        source={{ uri: selectedBooking.host.avatar }}
                        style={styles.providerAvatar}
                      />
                      <View style={{ flex: 1, marginLeft: 12 }}>
                        <Text style={styles.providerName}>{selectedBooking.host.name}</Text>
                        <Text style={styles.providerRole}>{selectedBooking.host.role}</Text>
                        <Text style={styles.providerRating}>{selectedBooking.host.rating}</Text>
                      </View>
                    </View>

                    <View style={styles.contactButtonsRow}>
                      <TouchableOpacity
                        style={styles.contactBtn}
                        onPress={() => handleContactHost(selectedBooking.host.name)}
                      >
                        <Ionicons name="chatbubble" size={15} color={COLORS.primary} />
                        <Text style={styles.contactBtnText}>Message</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={styles.contactBtn}
                        onPress={() => handleCallHost(selectedBooking.host.phone)}
                      >
                        <Ionicons name="call" size={15} color={COLORS.primary} />
                        <Text style={styles.contactBtnText}>Call Host</Text>
                      </TouchableOpacity>
                    </View>
                  </View>

                  {/* Reservation Timetable */}
                  <View style={styles.sectionBox}>
                    <Text style={styles.sectionBoxTitle}>Reservation Schedule</Text>
                    <View style={styles.timelineRow}>
                      <View style={styles.timelineIconCol}>
                        <View style={[styles.timelineDot, { backgroundColor: COLORS.primary }]} />
                        <View style={styles.timelineLine} />
                        <View style={[styles.timelineDot, { backgroundColor: COLORS.success }]} />
                      </View>

                      <View style={styles.timelineContentCol}>
                        <View style={styles.timelineItem}>
                          <Text style={styles.timelineLabel}>Pickup Date & Time</Text>
                          <Text style={styles.timelineValue}>
                            {selectedBooking.formattedStart}
                          </Text>
                        </View>

                        <View style={[styles.timelineItem, { marginTop: 16 }]}>
                          <Text style={styles.timelineLabel}>Return Date & Time</Text>
                          <Text style={styles.timelineValue}>
                            {selectedBooking.formattedEnd}
                          </Text>
                        </View>
                      </View>
                    </View>
                  </View>

                  {/* Pickup Location & Instructions */}
                  <View style={styles.sectionBox}>
                    <Text style={styles.sectionBoxTitle}>Pickup Location</Text>
                    <View style={styles.locationDetailRow}>
                      <Ionicons name="location" size={18} color={COLORS.danger} />
                      <Text style={styles.locationDetailText}>
                        {selectedBooking.pickupLocation}
                      </Text>
                    </View>
                    <View style={styles.instructionsBox}>
                      <Ionicons
                        name="information-circle-outline"
                        size={16}
                        color={COLORS.textSecondary}
                      />
                      <Text style={styles.instructionsText}>
                        {selectedBooking.pickupInstructions}
                      </Text>
                    </View>
                  </View>

                  {/* Price Breakdown */}
                  <View style={styles.sectionBox}>
                    <Text style={styles.sectionBoxTitle}>Payment Breakdown</Text>
                    <View style={styles.priceRow}>
                      <Text style={styles.priceRowLabel}>
                        Rental Rate ({selectedBooking.duration})
                      </Text>
                      <Text style={styles.priceRowValue}>
                        LKR {selectedBooking.totalPrice.toLocaleString('en-US')}
                      </Text>
                    </View>

                    <View style={styles.priceRow}>
                      <Text style={styles.priceRowLabel}>Security Deposit (Refundable)</Text>
                      <Text style={styles.priceRowValue}>
                        LKR {selectedBooking.securityDeposit.toLocaleString('en-US')}
                      </Text>
                    </View>

                    <View style={[styles.priceRow, styles.priceRowTotal]}>
                      <Text style={styles.totalLabel}>Total Estimated</Text>
                      <Text style={styles.totalValue}>
                        LKR{' '}
                        {(
                          selectedBooking.totalPrice + selectedBooking.securityDeposit
                        ).toLocaleString('en-US')}
                      </Text>
                    </View>
                  </View>

                  {/* Action Button: Cancel Booking or Rent Again */}
                  {(selectedBooking.status === 'PENDING' || selectedBooking.status === 'ACCEPTED') && (
                    <TouchableOpacity
                      style={styles.cancelBookingBtn}
                      onPress={() => initiateCancel(selectedBooking)}
                    >
                      <Ionicons name="trash-outline" size={16} color="#FFFFFF" />
                      <Text style={styles.cancelBookingBtnText}>
                        {selectedBooking.status === 'ACCEPTED'
                          ? 'Cancel Active Reservation'
                          : 'Cancel Booking Request'}
                      </Text>
                    </TouchableOpacity>
                  )}

                  {(selectedBooking.status === 'COMPLETED' ||
                    selectedBooking.status === 'CANCELLED' ||
                    selectedBooking.status === 'REJECTED') && (
                    <TouchableOpacity
                      style={styles.rentAgainModalBtn}
                      onPress={() => handleRentAgain(selectedBooking)}
                    >
                      <Ionicons name="repeat" size={16} color="#FFFFFF" />
                      <Text style={styles.rentAgainModalBtnText}>Rent Again</Text>
                    </TouchableOpacity>
                  )}
                </>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* 8. CANCELLATION CONFIRMATION MODAL */}
      <Modal
        visible={isCancelModalVisible}
        transparent={true}
        animationType="fade"
        onRequestClose={() => !cancelling && setIsCancelModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.cancelConfirmContainer}>
            <View style={styles.cancelAlertIcon}>
              <Ionicons name="warning-outline" size={28} color={COLORS.danger} />
            </View>

            <Text style={styles.cancelAlertTitle}>Cancel Booking?</Text>
            <Text style={styles.cancelAlertMessage}>
              Are you sure you want to cancel booking #{bookingToCancel?.bookingNumber}?
            </Text>

            <Text style={styles.reasonLabel}>Please specify a reason:</Text>
            {CANCEL_REASONS.map((reason) => (
              <TouchableOpacity
                key={reason}
                style={[
                  styles.reasonOption,
                  cancelReason === reason && styles.reasonOptionSelected,
                ]}
                onPress={() => setCancelReason(reason)}
              >
                <Ionicons
                  name={cancelReason === reason ? 'radio-button-on' : 'radio-button-off'}
                  size={16}
                  color={cancelReason === reason ? COLORS.primary : COLORS.textMuted}
                />
                <Text
                  style={[
                    styles.reasonOptionText,
                    cancelReason === reason && styles.reasonOptionTextSelected,
                  ]}
                >
                  {reason}
                </Text>
              </TouchableOpacity>
            ))}

            {cancelReason === 'Other' && (
              <TextInput
                style={styles.customReasonInput}
                placeholder="Enter cancellation reason..."
                placeholderTextColor={COLORS.textMuted}
                value={customCancelNote}
                onChangeText={setCustomCancelNote}
                multiline
                maxLength={200}
              />
            )}

            <View style={styles.cancelModalActions}>
              <TouchableOpacity
                style={styles.cancelDismissBtn}
                onPress={() => setIsCancelModalVisible(false)}
                disabled={cancelling}
              >
                <Text style={styles.cancelDismissBtnText}>Keep Booking</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.cancelConfirmBtn, cancelling && { opacity: 0.7 }]}
                onPress={confirmCancel}
                disabled={cancelling}
              >
                {cancelling ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.cancelConfirmBtnText}>Confirm Cancel</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* 9. RENT AGAIN MODAL */}
      <BookRentalModal
        visible={!!rebookRental}
        onClose={() => setRebookRental(null)}
        rental={rebookRental}
        onBookingSuccess={() => loadMyBookings({ refresh: true })}
      />
    </SafeAreaView>
  );
}

// Named export for backwards-compatibility
export { MyBookingsScreen as MyListings };

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },

  // 1. Header
  header: {
    height: 60,
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  headerIconButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCenter: {
    flex: 1,
    marginHorizontal: 12,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: COLORS.text,
  },
  headerSubtitle: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 1,
  },

  // 2. Segmented Switcher
  sectionSwitcherContainer: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
    backgroundColor: '#FFFFFF',
  },
  segmentedControl: {
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    borderRadius: 12,
    padding: 4,
  },
  segmentButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: 8,
    gap: 6,
  },
  segmentButtonActive: {
    backgroundColor: COLORS.primary,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 2,
  },
  segmentText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  segmentTextActive: {
    color: '#FFFFFF',
  },

  // 3. Search Bar
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.background,
    marginHorizontal: 16,
    marginVertical: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    color: COLORS.text,
    padding: 0,
  },

  // 4. Tabs
  tabsWrapper: {
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  tabsScrollContent: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    gap: 8,
  },
  tabChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 20,
    backgroundColor: '#F1F5F9',
    gap: 6,
  },
  tabChipActive: {
    backgroundColor: COLORS.primaryLight,
    borderWidth: 1,
    borderColor: COLORS.primary,
  },
  tabChipText: {
    fontSize: 13,
    fontWeight: '500',
    color: COLORS.textSecondary,
  },
  tabChipTextActive: {
    color: COLORS.primary,
    fontWeight: '700',
  },
  tabBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 10,
  },
  tabBadgeInactive: {
    backgroundColor: '#E2E8F0',
  },
  tabBadgeActive: {
    backgroundColor: COLORS.primary,
  },
  tabBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  tabBadgeTextActive: {
    color: '#FFFFFF',
  },

  // Error Banner & Loader
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.dangerBg,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.dangerBorder,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  errorBannerText: {
    flex: 1,
    fontSize: 12,
    color: COLORS.danger,
    fontWeight: '500',
  },
  retryBtn: {
    backgroundColor: COLORS.danger,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    marginLeft: 8,
  },
  retryBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  centeredLoader: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  loaderText: {
    marginTop: 12,
    fontSize: 13,
    color: COLORS.textSecondary,
  },

  // 5. Main List & Cards
  mainContainer: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  listContent: {
    padding: 16,
    paddingBottom: 20,
  },
  bookingCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 14,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 1,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#F8FAFC',
  },
  bookingIdBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  bookingIdText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
    borderWidth: 1,
    gap: 4,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: '600',
  },
  cardBody: {
    flexDirection: 'row',
    padding: 14,
    gap: 12,
  },
  itemImage: {
    width: 90,
    height: 90,
    borderRadius: 10,
    backgroundColor: '#E2E8F0',
  },
  itemInfo: {
    flex: 1,
  },
  categoryPill: {
    alignSelf: 'flex-start',
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    marginBottom: 4,
  },
  categoryPillText: {
    fontSize: 10,
    fontWeight: '600',
    color: COLORS.textSecondary,
    textTransform: 'uppercase',
  },
  itemTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.text,
    lineHeight: 20,
    marginBottom: 4,
  },
  hostRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginBottom: 6,
  },
  hostText: {
    fontSize: 11,
    color: COLORS.textSecondary,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 2,
  },
  detailText: {
    fontSize: 12,
    color: COLORS.textSecondary,
    flex: 1,
  },
  durationPill: {
    backgroundColor: COLORS.primaryLight,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
  },
  durationPillText: {
    fontSize: 10,
    fontWeight: '600',
    color: COLORS.primary,
  },
  reasonBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    gap: 6,
  },
  reasonBannerText: {
    flex: 1,
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    backgroundColor: '#FAFCFF',
  },
  priceLabel: {
    fontSize: 10,
    color: COLORS.textMuted,
    fontWeight: '500',
  },
  priceValue: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.primary,
  },
  actionButtonsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  secondaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: COLORS.primaryLight,
    borderWidth: 1,
    borderColor: '#BFDBFE',
    gap: 4,
  },
  secondaryButtonText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.primary,
  },
  primaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: COLORS.primary,
    gap: 4,
  },
  primaryButtonText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  subActionRow: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    alignItems: 'flex-end',
  },
  cancelLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  cancelLinkText: {
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.danger,
  },
  rebookLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  rebookLinkText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.primary,
  },
  statsRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 6,
  },
  statItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  statText: {
    fontSize: 11,
    color: COLORS.textSecondary,
  },

  // Empty State
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
    paddingHorizontal: 24,
  },
  emptyIconCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: COLORS.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: COLORS.text,
    marginBottom: 8,
  },
  emptyDescription: {
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 20,
  },
  emptyCtaButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.primary,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 10,
  },
  emptyCtaButtonText: {
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 14,
  },

  // 7. Modal Styles
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'flex-end',
  },
  modalContainer: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '85%',
    paddingBottom: Platform.OS === 'ios' ? 34 : 20,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: COLORS.text,
  },
  modalSubtitle: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  closeModalButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalScrollContent: {
    padding: 20,
  },
  modalStatusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 16,
  },
  modalStatusText: {
    fontSize: 13,
    fontWeight: '700',
  },
  modalStatusSubtext: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 1,
  },
  modalStatusReason: {
    fontSize: 12,
    color: COLORS.text,
    marginTop: 4,
  },
  modalItemCard: {
    flexDirection: 'row',
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 12,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 12,
  },
  modalItemImage: {
    width: 75,
    height: 75,
    borderRadius: 8,
  },
  modalItemDetails: {
    flex: 1,
    justifyContent: 'center',
  },
  modalItemTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.text,
  },
  modalCategoryText: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  modalDailyRate: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.primary,
    marginTop: 4,
  },
  sectionBox: {
    marginBottom: 16,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  sectionBoxTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.text,
    marginBottom: 10,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  providerRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  providerAvatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: '#E2E8F0',
  },
  providerName: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.text,
  },
  providerRole: {
    fontSize: 11,
    color: COLORS.textSecondary,
  },
  providerRating: {
    fontSize: 11,
    color: '#D97706',
    fontWeight: '500',
    marginTop: 1,
  },
  contactButtonsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 12,
  },
  contactBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: COLORS.primaryLight,
    borderWidth: 1,
    borderColor: '#BFDBFE',
    gap: 6,
  },
  contactBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.primary,
  },
  timelineRow: {
    flexDirection: 'row',
    marginTop: 4,
  },
  timelineIconCol: {
    width: 24,
    alignItems: 'center',
  },
  timelineDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  timelineLine: {
    width: 2,
    height: 38,
    backgroundColor: '#E2E8F0',
    marginVertical: 2,
  },
  timelineContentCol: {
    flex: 1,
    marginLeft: 8,
  },
  timelineItem: {},
  timelineLabel: {
    fontSize: 11,
    color: COLORS.textSecondary,
  },
  timelineValue: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.text,
    marginTop: 1,
  },
  locationDetailRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
  },
  locationDetailText: {
    fontSize: 13,
    color: COLORS.text,
    fontWeight: '500',
    flex: 1,
    lineHeight: 18,
  },
  instructionsBox: {
    flexDirection: 'row',
    backgroundColor: '#F8FAFC',
    padding: 10,
    borderRadius: 8,
    marginTop: 10,
    gap: 6,
  },
  instructionsText: {
    fontSize: 11,
    color: COLORS.textSecondary,
    flex: 1,
    lineHeight: 16,
  },
  priceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 5,
  },
  priceRowLabel: {
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  priceRowValue: {
    fontSize: 13,
    color: COLORS.text,
    fontWeight: '500',
  },
  priceRowTotal: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  totalLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.text,
  },
  totalValue: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.primary,
  },
  cancelBookingBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.danger,
    paddingVertical: 12,
    borderRadius: 10,
    gap: 6,
    marginTop: 8,
  },
  cancelBookingBtnText: {
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 14,
  },
  rentAgainModalBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.primary,
    paddingVertical: 12,
    borderRadius: 10,
    gap: 6,
    marginTop: 8,
  },
  rentAgainModalBtnText: {
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 14,
  },

  // 8. Cancel Confirmation Modal
  cancelConfirmContainer: {
    backgroundColor: '#FFFFFF',
    marginHorizontal: 24,
    marginBottom: 'auto',
    marginTop: 'auto',
    borderRadius: 16,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 8,
  },
  cancelAlertIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: COLORS.dangerBg,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginBottom: 12,
  },
  cancelAlertTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: COLORS.text,
    textAlign: 'center',
  },
  cancelAlertMessage: {
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginTop: 6,
    marginBottom: 16,
    lineHeight: 18,
  },
  reasonLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.text,
    marginBottom: 8,
  },
  reasonOption: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 6,
    gap: 8,
  },
  reasonOptionSelected: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primaryLight,
  },
  reasonOptionText: {
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  reasonOptionTextSelected: {
    color: COLORS.primary,
    fontWeight: '600',
  },
  customReasonInput: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 8,
    padding: 10,
    fontSize: 13,
    color: COLORS.text,
    backgroundColor: COLORS.background,
    minHeight: 68,
    textAlignVertical: 'top',
    marginTop: 4,
  },
  cancelModalActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 16,
  },
  cancelDismissBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
  },
  cancelDismissBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  cancelConfirmBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: COLORS.danger,
    alignItems: 'center',
  },
  cancelConfirmBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  providerRequestsBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.primaryLight,
    borderRadius: 14,
    padding: 12,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#BFDBFE',
    gap: 10,
  },
  providerRequestsIcon: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  providerRequestsTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.text,
  },
  providerRequestsSubtitle: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 1,
  },
});
