import Image from '../../../components/AppImage';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons, MaterialIcons } from '@expo/vector-icons';
import BottomNav from '@/components/BottomNav';
import { getProviderBookingRequests, getRentalErrorMessage, respondToBookingRequest } from '../services/rentalService';
import { getValidImageUrl } from '../components/RentalCard';
import { getRequestStatusBadge } from '../utils/rentalRequests';
import { getInitials } from '../utils/rentalDetails';
import {
  PROVIDER_REQUEST_TABS,
  REQUEST_SORT_OPTIONS,
  countProviderRequests,
  formatRequestDateRange,
  formatRequestTotal,
  formatRequestedAgo,
  getRequestListings,
  selectProviderRequests,
  toProviderRequestItem,
} from '../utils/providerRequests';

const BLUE = '#2563EB';
const PURPLE = '#8B5CF6';

// Renter photo, or their initials when there is no photo or it fails to load
function RenterAvatar({ name, url, size = 44 }) {
  const imageUrl = getValidImageUrl(url);
  const [failedUrl, setFailedUrl] = useState(null);
  const circle = { width: size, height: size, borderRadius: size / 2 };
  if (imageUrl !== null && failedUrl !== imageUrl) {
    return (
      <Image avatar
        source={{ uri: imageUrl }}
        style={circle}
        contentFit="cover"
        cachePolicy="memory-disk"
        onError={() => setFailedUrl(imageUrl)}
        accessibilityIgnoresInvertColors
      />
    );
  }
  return (
    <View style={[circle, styles.avatarFallback]}>
      <Text style={[styles.avatarInitials, { fontSize: size * 0.36 }]}>{getInitials(name)}</Text>
    </View>
  );
}

function StudentBadge() {
  return (
    <View style={styles.studentBadge} accessibilityLabel="Student renter">
      <Ionicons name="school" size={14} color="#FFFFFF" />
    </View>
  );
}

// One request card: renter, requested item, dates, total, when it was requested and View Details
const RequestCard = React.memo(function RequestCard({ request, onOpen }) {
  const dates = formatRequestDateRange(request.startDate, request.endDate);
  const total = formatRequestTotal(request.total);
  const ago = formatRequestedAgo(request.requestedAt);

  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <RenterAvatar name={request.renterName} url={request.renterAvatar} />
        <Text style={styles.renterName} numberOfLines={1}>
          {request.renterName}
        </Text>
        {request.isStudent ? <StudentBadge /> : null}
      </View>
      <View style={styles.divider} />
      <Text style={styles.requested} numberOfLines={2}>{`Requested: ${request.listingTitle}`}</Text>
      {dates ? <Text style={styles.dates}>{`Dates: ${dates}`}</Text> : null}
      {total ? <Text style={styles.total}>{`Total: ${total}`}</Text> : null}
      <View style={styles.cardFooter}>
        <Text style={styles.ago}>{ago ? `Requested ${ago}` : ''}</Text>
        <TouchableOpacity
          onPress={() => onOpen(request)}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={`View details of ${request.renterName}'s request for ${request.listingTitle}`}
        >
          <Text style={styles.viewDetails}>View Details</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
});

// Bottom sheet listing choices (sort order or listing filter)
function ChoiceSheet({ visible, title, options, selectedKey, onSelect, onClose }) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.sheetBackdrop} onPress={onClose} accessibilityLabel="Close">
        <Pressable style={styles.sheet} onPress={() => {}}>
          <Text style={styles.sheetTitle} accessibilityRole="header">
            {title}
          </Text>
          <ScrollView style={styles.sheetList}>
            {options.map((option) => {
              const selected = option.key === selectedKey;
              return (
                <TouchableOpacity
                  key={String(option.key)}
                  style={styles.sheetRow}
                  onPress={() => onSelect(option.key)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                >
                  <Text style={[styles.sheetRowText, selected && styles.sheetRowTextSelected]} numberOfLines={1}>
                    {option.label}
                  </Text>
                  {selected ? <Ionicons name="checkmark" size={20} color={BLUE} /> : null}
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function DetailRow({ icon, label, value }) {
  if (!value) return null;
  return (
    <View style={styles.detailRow}>
      <Ionicons name={icon} size={18} color="#64748B" style={styles.detailIcon} />
      <View style={styles.detailTextBox}>
        <Text style={styles.detailLabel}>{label}</Text>
        <Text style={styles.detailValue}>{value}</Text>
      </View>
    </View>
  );
}

// Full request details with Accept / Reject for pending requests
function RequestDetailsSheet({ request, busyAction, onClose, onRespond, onOpenListing, onMessage }) {
  if (!request) return null;
  const badge = getRequestStatusBadge(request.status);
  const imageUrl = getValidImageUrl(request.listingImage);
  const isPending = request.status === 'PENDING';
  const busy = busyAction !== null;
  const renterLine = [request.renterUniversity, request.renterFaculty].filter(Boolean).join(' • ');

  return (
    <Modal visible transparent animationType="slide" onRequestClose={busy ? () => {} : onClose}>
      <View style={styles.sheetBackdrop}>
        <View style={[styles.sheet, styles.detailsSheet]}>
          <View style={styles.detailsHeader}>
            <Text style={styles.sheetTitle} accessibilityRole="header">
              Request Details
            </Text>
            <TouchableOpacity onPress={onClose} disabled={busy} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close">
              <Ionicons name="close" size={24} color="#0F172A" />
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={styles.detailsContent}>
            <View style={styles.detailsRenter}>
              <RenterAvatar name={request.renterName} url={request.renterAvatar} size={52} />
              <View style={styles.detailsRenterText}>
                <View style={styles.inlineRow}>
                  <Text style={styles.detailsRenterName} numberOfLines={1}>
                    {request.renterName}
                  </Text>
                  {request.isStudent ? <StudentBadge /> : null}
                </View>
                {renterLine ? <Text style={styles.detailsSubtle}>{renterLine}</Text> : null}
              </View>
            </View>

            <View style={styles.detailsStatusRow}>
              <Text style={styles.detailsReference}>{request.reference}</Text>
              <View style={[styles.statusBadge, { backgroundColor: badge.background }]}>
                <Text style={[styles.statusBadgeText, { color: badge.color }]}>
                  {request.status === 'ACCEPTED' ? 'Accepted' : badge.label}
                </Text>
              </View>
            </View>

            <TouchableOpacity
              style={styles.listingRow}
              onPress={() => onOpenListing(request)}
              disabled={request.listingId === null || busy}
              accessibilityRole="button"
              accessibilityHint="Opens the rental listing"
            >
              {imageUrl ? (
                <Image rental source={{ uri: imageUrl }} style={styles.listingThumb} contentFit="cover" cachePolicy="memory-disk" />
              ) : (
                <View style={[styles.listingThumb, styles.thumbPlaceholder]}>
                  <Ionicons name="image-outline" size={22} color="#94A3B8" />
                </View>
              )}
              <Text style={styles.listingTitle} numberOfLines={2}>
                {request.listingTitle}
              </Text>
              {request.listingId !== null ? <Ionicons name="chevron-forward" size={20} color="#64748B" /> : null}
            </TouchableOpacity>

            <DetailRow icon="calendar-outline" label="Dates" value={formatRequestDateRange(request.startDate, request.endDate)} />
            <DetailRow icon="cash-outline" label="Total" value={formatRequestTotal(request.total)} />
            <DetailRow icon="cube-outline" label="Unit" value={request.unitName} />
            <DetailRow icon="location-outline" label="Pickup location" value={request.pickupLocationName} />
            <DetailRow icon="call-outline" label="Renter phone" value={request.renterPhone} />
            <DetailRow
              icon="time-outline"
              label="Requested"
              value={request.requestedAt ? formatRequestedAgo(request.requestedAt) : null}
            />
            <DetailRow icon="information-circle-outline" label="Reason" value={request.reason} />

            <TouchableOpacity
              style={styles.messageButton}
              onPress={() => onMessage(request)}
              disabled={busy}
              accessibilityRole="button"
              accessibilityHint={`Opens your chat with ${request.renterName}`}
            >
              <Ionicons name="chatbubble-ellipses-outline" size={20} color={BLUE} />
              <Text style={styles.messageButtonText}>Message renter</Text>
            </TouchableOpacity>
          </ScrollView>

          {isPending ? (
            <View style={styles.actions}>
              <TouchableOpacity
                style={[styles.actionButton, styles.rejectButton]}
                onPress={() => onRespond(request, 'REJECTED')}
                disabled={busy}
                accessibilityRole="button"
              >
                {busyAction === 'REJECTED' ? (
                  <ActivityIndicator color="#DC2626" />
                ) : (
                  <Text style={styles.rejectText}>Reject</Text>
                )}
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.actionButton, styles.acceptButton]}
                onPress={() => onRespond(request, 'ACCEPTED')}
                disabled={busy}
                accessibilityRole="button"
              >
                {busyAction === 'ACCEPTED' ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.acceptText}>Accept</Text>
                )}
              </TouchableOpacity>
            </View>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

/**
 * "Booking Requests" for providers: renters' booking requests on the provider's rental listings, with
 * status tabs (Pending, Accepted, Rejected, Completed, Cancelled), sorting, a listing filter and a
 * details sheet where pending requests can be accepted or rejected.
 * Opened from the blue button next to the rentals search bar when the user is a provider.
 */
export default function ProviderBookingRequestsScreen() {
  const router = useRouter();
  const [requests, setRequests] = useState([]);
  const [truncated, setTruncated] = useState(false);
  // 'loading' (first load) | 'ready' | 'error'
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState('PENDING');
  const [sort, setSort] = useState('recent');
  const [listingFilter, setListingFilter] = useState(null);
  const [sheet, setSheet] = useState(null); // 'sort' | 'listing' | null
  const [openRequestId, setOpenRequestId] = useState(null);
  const [busyAction, setBusyAction] = useState(null);
  const requestIdRef = useRef(0);

  const load = useCallback(async ({ pullToRefresh = false } = {}) => {
    const requestId = ++requestIdRef.current;
    if (pullToRefresh) setRefreshing(true);
    try {
      const result = await getProviderBookingRequests();
      if (requestId !== requestIdRef.current) return;
      setRequests(result.bookings.map(toProviderRequestItem).filter(Boolean));
      setTruncated(result.truncated);
      setError(null);
      setStatus('ready');
    } catch (loadError) {
      if (requestId !== requestIdRef.current) return;
      setError({
        status: loadError?.status,
        message: getRentalErrorMessage(loadError, 'Could not load booking requests.'),
      });
      setStatus((current) => (current === 'ready' ? 'ready' : 'error'));
    } finally {
      if (requestId === requestIdRef.current) setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
      return () => {
        requestIdRef.current += 1;
      };
    }, [load])
  );

  const counts = useMemo(() => countProviderRequests(requests), [requests]);
  const listings = useMemo(() => getRequestListings(requests), [requests]);
  const activeListing = listingFilter === null ? null : listings.find((listing) => listing.id === listingFilter) ?? null;
  const effectiveListing = activeListing ? activeListing.id : null;
  const shown = useMemo(
    () => selectProviderRequests(requests, { status: activeTab, listingId: effectiveListing, sort }),
    [requests, activeTab, effectiveListing, sort]
  );
  const openRequest = openRequestId === null ? null : requests.find((item) => item.id === openRequestId) ?? null;

  const activeTabInfo = PROVIDER_REQUEST_TABS.find((tab) => tab.key === activeTab);
  const sortLabel = REQUEST_SORT_OPTIONS.find((option) => option.key === sort)?.label ?? 'Recent';
  const summary = `${shown.length} ${activeTabInfo?.summary ?? ''} request${shown.length === 1 ? '' : 's'}${
    activeListing ? ` for ${activeListing.title}` : ''
  }`;

  const handleBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/rentals');
  };

  const handleOpen = useCallback((request) => setOpenRequestId(request.id), []);

  const openListing = useCallback(
    (request) => {
      if (request.listingId === null) return;
      setOpenRequestId(null);
      router.push({ pathname: '/rentalDetails', params: { id: String(request.listingId) } });
    },
    [router]
  );

  const messageRenter = useCallback(
    (request) => {
      setOpenRequestId(null);
      router.push({ pathname: '/rentalChat', params: { bookingId: String(request.id) } });
    },
    [router]
  );

  const respond = useCallback(
    (request, nextStatus) => {
      const accepting = nextStatus === 'ACCEPTED';
      Alert.alert(
        accepting ? 'Accept this request?' : 'Reject this request?',
        `${request.renterName} • ${request.listingTitle}\n${formatRequestDateRange(request.startDate, request.endDate)}`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: accepting ? 'Accept' : 'Reject',
            style: accepting ? 'default' : 'destructive',
            onPress: async () => {
              setBusyAction(nextStatus);
              try {
                await respondToBookingRequest(request.id, nextStatus);
                setRequests((current) =>
                  current.map((item) => (item.id === request.id ? { ...item, status: nextStatus } : item))
                );
                setOpenRequestId(null);
                load();
              } catch (respondError) {
                Alert.alert(
                  accepting ? "Couldn't accept the request" : "Couldn't reject the request",
                  getRentalErrorMessage(respondError, 'Please try again.')
                );
              } finally {
                setBusyAction(null);
              }
            },
          },
        ]
      );
    },
    [load]
  );

  const renderItem = useCallback(({ item }) => <RequestCard request={item} onOpen={handleOpen} />, [handleOpen]);

  const needsLogin = error?.status === 401;
  const notProvider = error?.status === 404;

  let body;
  if (status === 'loading') {
    body = (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={BLUE} />
        <Text style={styles.stateText}>Loading booking requests...</Text>
      </View>
    );
  } else if (status === 'error') {
    let title = "Couldn't load booking requests";
    let message = error?.message;
    let buttonLabel = 'Try Again';
    let onPress = () => load();
    if (needsLogin) {
      title = 'Log in to see booking requests';
      message = 'Requests for your rental listings appear here after you log in.';
      buttonLabel = 'Log In';
      onPress = () => router.push('/login');
    } else if (notProvider) {
      title = 'No provider account';
      message = 'Booking requests are for rental providers. Requests you made as a renter are in My Requests.';
      buttonLabel = 'My Requests';
      onPress = () => router.replace('/myRentalRequests');
    }
    body = (
      <View style={styles.centered}>
        <Ionicons
          name={needsLogin ? 'lock-closed-outline' : notProvider ? 'storefront-outline' : 'cloud-offline-outline'}
          size={44}
          color="#94A3B8"
        />
        <Text style={styles.stateTitle}>{title}</Text>
        <Text style={styles.stateText}>{message}</Text>
        <TouchableOpacity style={styles.stateButton} onPress={onPress} accessibilityRole="button">
          <Text style={styles.stateButtonText}>{buttonLabel}</Text>
        </TouchableOpacity>
      </View>
    );
  } else {
    body = (
      <FlatList
        data={shown}
        keyExtractor={(item) => String(item.id)}
        renderItem={renderItem}
        contentContainerStyle={shown.length === 0 ? styles.emptyContent : styles.listContent}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => load({ pullToRefresh: true })} colors={[BLUE]} />
        }
        ListHeaderComponent={
          <>
            {error ? (
              <View style={styles.banner} accessibilityRole="alert">
                <Text style={styles.bannerText}>{`Showing saved requests. ${error.message}`}</Text>
              </View>
            ) : null}
            <View style={styles.summaryRow}>
              <Text style={styles.summaryText} numberOfLines={1}>
                {summary}
              </Text>
              <TouchableOpacity
                style={styles.sortButton}
                onPress={() => setSheet('sort')}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={`Sort: ${sortLabel}. Change sort order`}
              >
                <Text style={styles.sortText}>{`Sort: ${sortLabel}`}</Text>
                <Ionicons name="caret-down" size={14} color={BLUE} />
              </TouchableOpacity>
            </View>
          </>
        }
        ListFooterComponent={
          truncated ? <Text style={styles.footerText}>Showing the 500 most recent requests.</Text> : null
        }
        ListEmptyComponent={
          <View style={styles.centered}>
            <Ionicons name="file-tray-outline" size={44} color="#94A3B8" />
            <Text style={styles.stateTitle}>{`No ${activeTabInfo?.summary ?? ''} requests`}</Text>
            <Text style={styles.stateText}>
              {activeTab === 'PENDING'
                ? 'New requests from renters for your listings will show up here.'
                : 'Requests with this status will show up here.'}
            </Text>
          </View>
        }
      />
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <StatusBar style="dark" />

      <View style={styles.header}>
        <TouchableOpacity
          style={styles.headerButton}
          onPress={handleBack}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons name="arrow-back" size={24} color="#0F172A" />
        </TouchableOpacity>
        <Text style={styles.headerTitle} accessibilityRole="header">
          Booking Requests
        </Text>
        <TouchableOpacity
          style={styles.headerButton}
          onPress={() => setSheet('sort')}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Sort requests"
        >
          <MaterialIcons name="sort" size={26} color="#0F172A" />
        </TouchableOpacity>
      </View>

      <View style={styles.tabsBar}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
          {PROVIDER_REQUEST_TABS.map((tab) => {
            const selected = tab.key === activeTab;
            const count = counts[tab.key];
            const label = status === 'ready' ? `${tab.label} (${count})` : tab.label;
            const showDot = tab.key === 'PENDING' && status === 'ready' && count > 0;
            return (
              <Pressable
                key={tab.key}
                style={[styles.tab, selected && styles.tabSelected]}
                onPress={() => setActiveTab(tab.key)}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                accessibilityLabel={`${label}${showDot ? ', needs your response' : ''}`}
              >
                <Text style={[styles.tabText, selected && styles.tabTextSelected]}>{label}</Text>
                {showDot ? <View style={styles.tabDot} /> : null}
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      <View style={styles.body}>
        {body}
        {status === 'ready' && listings.length > 0 ? (
          <TouchableOpacity
            style={styles.fab}
            onPress={() => setSheet('listing')}
            accessibilityRole="button"
            accessibilityLabel={activeListing ? `Filter by listing: ${activeListing.title}` : 'Filter by listing'}
          >
            <Ionicons name="options-outline" size={26} color="#FFFFFF" />
            {activeListing ? <View style={styles.fabDot} /> : null}
          </TouchableOpacity>
        ) : null}
      </View>

      <BottomNav activeTab="rentals" />

      <ChoiceSheet
        visible={sheet === 'sort'}
        title="Sort requests"
        options={REQUEST_SORT_OPTIONS}
        selectedKey={sort}
        onSelect={(key) => {
          setSort(key);
          setSheet(null);
        }}
        onClose={() => setSheet(null)}
      />
      <ChoiceSheet
        visible={sheet === 'listing'}
        title="Show requests for"
        options={[{ key: 'all', label: 'All listings' }, ...listings.map((listing) => ({ key: listing.id, label: listing.title }))]}
        selectedKey={effectiveListing === null ? 'all' : effectiveListing}
        onSelect={(key) => {
          setListingFilter(key === 'all' ? null : key);
          setSheet(null);
        }}
        onClose={() => setSheet(null)}
      />
      <RequestDetailsSheet
        request={openRequest}
        busyAction={busyAction}
        onClose={() => setOpenRequestId(null)}
        onRespond={respond}
        onOpenListing={openListing}
        onMessage={messageRenter}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#F8FAFC' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 14,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  headerButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { fontSize: 18, fontWeight: '700', color: '#0F172A' },
  tabsBar: { backgroundColor: '#F8FAFC', borderBottomWidth: 1, borderBottomColor: '#E2E8F0', marginHorizontal: 16 },
  tabs: { paddingRight: 8 },
  tab: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabSelected: { borderBottomColor: BLUE },
  tabText: { fontSize: 15, fontWeight: '500', color: '#64748B' },
  tabTextSelected: { color: BLUE, fontWeight: '600' },
  tabDot: { width: 7, height: 7, borderRadius: 4, marginLeft: 6, backgroundColor: '#EF4444' },
  body: { flex: 1 },
  listContent: { padding: 16, paddingBottom: 96 },
  emptyContent: { flexGrow: 1, padding: 16 },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  summaryText: { flex: 1, marginRight: 12, fontSize: 14, color: '#64748B' },
  sortButton: { flexDirection: 'row', alignItems: 'center' },
  sortText: { marginRight: 4, fontSize: 15, fontWeight: '600', color: BLUE },
  card: {
    marginBottom: 14,
    padding: 18,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  cardHeader: { flexDirection: 'row', alignItems: 'center' },
  avatarFallback: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#DBEAFE' },
  avatarInitials: { fontWeight: '700', color: BLUE },
  renterName: { flex: 1, marginLeft: 14, fontSize: 17, fontWeight: '700', color: '#0F172A' },
  studentBadge: {
    marginLeft: 8,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: PURPLE,
  },
  divider: { height: 1, marginVertical: 14, backgroundColor: '#E2E8F0' },
  requested: { fontSize: 16, color: '#0F172A' },
  dates: { marginTop: 6, fontSize: 15, color: '#64748B' },
  total: { marginTop: 6, fontSize: 16, fontWeight: '700', color: BLUE },
  cardFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 18 },
  ago: { fontSize: 13, color: '#64748B' },
  viewDetails: { fontSize: 15, fontWeight: '600', color: BLUE },
  fab: {
    position: 'absolute',
    right: 20,
    bottom: 20,
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: BLUE,
    elevation: 6,
    shadowColor: '#000000',
    shadowOpacity: 0.2,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
  },
  fabDot: {
    position: 'absolute',
    top: 12,
    right: 12,
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: '#EF4444',
    borderWidth: 1.5,
    borderColor: BLUE,
  },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32, paddingVertical: 40 },
  stateTitle: { marginTop: 12, fontSize: 17, fontWeight: '700', color: '#0F172A', textAlign: 'center' },
  stateText: { marginTop: 6, fontSize: 14, color: '#64748B', textAlign: 'center' },
  stateButton: { marginTop: 18, paddingHorizontal: 28, paddingVertical: 12, borderRadius: 10, backgroundColor: BLUE },
  stateButtonText: { fontSize: 15, fontWeight: '600', color: '#FFFFFF' },
  banner: { marginBottom: 12, padding: 10, borderRadius: 8, backgroundColor: '#FEF2F2' },
  bannerText: { fontSize: 13, color: '#B91C1C' },
  footerText: { fontSize: 12, color: '#64748B', textAlign: 'center' },
  sheetBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(15, 23, 42, 0.4)' },
  sheet: {
    maxHeight: '70%',
    paddingTop: 18,
    paddingBottom: 24,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    backgroundColor: '#FFFFFF',
  },
  sheetTitle: { paddingHorizontal: 20, marginBottom: 8, fontSize: 17, fontWeight: '700', color: '#0F172A' },
  sheetList: { flexGrow: 0 },
  sheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 14,
  },
  sheetRowText: { flex: 1, marginRight: 12, fontSize: 15, color: '#0F172A' },
  sheetRowTextSelected: { color: BLUE, fontWeight: '600' },
  detailsSheet: { maxHeight: '88%', paddingBottom: 16 },
  detailsHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingRight: 20 },
  detailsContent: { paddingHorizontal: 20, paddingBottom: 12 },
  detailsRenter: { flexDirection: 'row', alignItems: 'center', marginTop: 8 },
  detailsRenterText: { flex: 1, marginLeft: 14 },
  inlineRow: { flexDirection: 'row', alignItems: 'center' },
  detailsRenterName: { flexShrink: 1, fontSize: 17, fontWeight: '700', color: '#0F172A' },
  detailsSubtle: { marginTop: 3, fontSize: 13, color: '#64748B' },
  detailsStatusRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 16 },
  detailsReference: { fontSize: 14, fontWeight: '600', color: '#64748B' },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 4 },
  statusBadgeText: { fontSize: 12, fontWeight: '600' },
  listingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 14,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  listingThumb: { width: 56, height: 56, borderRadius: 8, marginRight: 12 },
  thumbPlaceholder: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#F1F5F9' },
  listingTitle: { flex: 1, marginRight: 8, fontSize: 15, fontWeight: '600', color: '#0F172A' },
  detailRow: { flexDirection: 'row', alignItems: 'flex-start', marginTop: 14 },
  detailIcon: { marginTop: 2, marginRight: 12 },
  detailTextBox: { flex: 1 },
  detailLabel: { fontSize: 12, color: '#64748B' },
  detailValue: { marginTop: 2, fontSize: 15, color: '#0F172A' },
  messageButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 18,
    paddingVertical: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#BFDBFE',
    backgroundColor: '#EFF6FF',
  },
  messageButtonText: { marginLeft: 8, fontSize: 15, fontWeight: '600', color: BLUE },
  actions: { flexDirection: 'row', paddingHorizontal: 20, paddingTop: 12, gap: 12 },
  actionButton: { flex: 1, height: 48, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  rejectButton: { borderWidth: 1.5, borderColor: '#DC2626', backgroundColor: '#FFFFFF' },
  rejectText: { fontSize: 16, fontWeight: '600', color: '#DC2626' },
  acceptButton: { backgroundColor: BLUE },
  acceptText: { fontSize: 16, fontWeight: '600', color: '#FFFFFF' },
});
