import Image from '../../../components/AppImage';
import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import BottomNav from '../../../components/BottomNav';
import { getMyRentalListings, getRentalErrorMessage } from '../services/rentalService';
import { getValidImageUrl } from '../components/RentalCard';
import {
  LISTING_STATUS_STYLES,
  MY_RENTAL_TABS,
  countListingsByTab,
  filterListingsByTab,
  formatListingPrice,
  formatRentalCount,
  getListingStatus,
} from '../utils/providerListings';

const BLUE = '#2563EB';

const ListingThumb = React.memo(function ListingThumb({ url, itemType }) {
  const [failed, setFailed] = useState(false);
  const imageUrl = getValidImageUrl(url);
  if (!imageUrl || failed) {
    return (
      <View style={[styles.thumb, styles.thumbFallback]}>
        <Ionicons name={itemType === 'EQUIPMENT' ? 'construct-outline' : 'car-outline'} size={30} color="#94A3B8" />
      </View>
    );
  }
  return <Image rental source={{ uri: imageUrl }} style={styles.thumb} contentFit="cover" onError={() => setFailed(true)} />;
});

/**
 * The provider's own rental listings ("My Rentals"): tabs All / Available / Booked / Paused with counts,
 * and a card per listing with its photo, price, status and how many times it has been rented.
 */
export default function ProviderRentalsScreen() {
  const router = useRouter();
  const [listings, setListings] = useState([]);
  const [status, setStatus] = useState('loading'); // 'loading' | 'ready' | 'error'
  const [error, setError] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [tab, setTab] = useState('ALL');

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    try {
      setListings(await getMyRentalListings());
      setError(null);
      setStatus('ready');
    } catch (loadError) {
      setError({ status: loadError?.status, message: getRentalErrorMessage(loadError, 'Could not load your rentals.') });
      setStatus((current) => (current === 'ready' ? 'ready' : 'error'));
    } finally {
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const counts = useMemo(() => countListingsByTab(listings), [listings]);
  const visible = useMemo(() => filterListingsByTab(listings, tab), [listings, tab]);

  const openListing = useCallback(
    (id) => router.push({ pathname: '/rentalDetails', params: { id: String(id) } }),
    [router]
  );

  const renderItem = useCallback(
    ({ item }) => {
      const badge = LISTING_STATUS_STYLES[getListingStatus(item)];
      const rentals = formatRentalCount(item.rentalCount);
      return (
        <TouchableOpacity
          style={styles.card}
          activeOpacity={0.8}
          onPress={() => openListing(item.id)}
          accessibilityRole="button"
          accessibilityLabel={`${item.title}, ${formatListingPrice(item)}, ${badge.label}, ${rentals}`}
        >
          <ListingThumb url={item.primaryImageUrl} itemType={item.itemType} />
          <View style={styles.cardBody}>
            <Text style={styles.title} numberOfLines={1}>
              {item.title}
            </Text>
            <Text style={styles.price}>{formatListingPrice(item)}</Text>
            <View style={styles.metaRow}>
              <View style={[styles.badge, { backgroundColor: badge.background }]}>
                <Text style={[styles.badgeText, { color: badge.color }]}>{badge.label}</Text>
              </View>
              <Text style={styles.rentalCount}>{rentals}</Text>
            </View>
          </View>
          <Ionicons name="chevron-forward" size={22} color="#64748B" />
        </TouchableOpacity>
      );
    },
    [openListing]
  );

  let body;
  if (status === 'loading') {
    body = (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={BLUE} />
        <Text style={styles.stateText}>Loading your rentals...</Text>
      </View>
    );
  } else if (status === 'error') {
    const needsProvider = error?.status === 403;
    body = (
      <View style={styles.centered}>
        <Ionicons name={needsProvider ? 'storefront-outline' : 'cloud-offline-outline'} size={42} color="#94A3B8" />
        <Text style={styles.stateTitle}>{needsProvider ? 'Provider account needed' : "Couldn't load your rentals"}</Text>
        <Text style={styles.stateText}>
          {needsProvider ? 'Only providers can list rentals. Register as a provider to start renting out items.' : error?.message}
        </Text>
        {needsProvider ? null : (
          <TouchableOpacity style={styles.stateButton} onPress={() => load()} accessibilityRole="button">
            <Text style={styles.stateButtonText}>Try Again</Text>
          </TouchableOpacity>
        )}
      </View>
    );
  } else {
    const tabLabel = MY_RENTAL_TABS.find((t) => t.key === tab)?.label.toLowerCase();
    body = (
      <FlatList
        data={visible}
        keyExtractor={(item) => String(item.id)}
        renderItem={renderItem}
        contentContainerStyle={[styles.listContent, visible.length === 0 && styles.listEmpty]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} tintColor={BLUE} colors={[BLUE]} />}
        ListHeaderComponent={
          error ? (
            <Text style={styles.inlineError} accessibilityRole="alert">
              {error.message}
            </Text>
          ) : null
        }
        ListEmptyComponent={
          <View style={styles.centered}>
            <Ionicons name="archive-outline" size={42} color="#94A3B8" />
            {listings.length === 0 ? (
              <>
                <Text style={styles.stateTitle}>No rentals yet</Text>
                <Text style={styles.stateText}>List a vehicle or equipment so students can rent it.</Text>
                <TouchableOpacity style={styles.stateButton} onPress={() => router.push('/createRental')} accessibilityRole="button">
                  <Text style={styles.stateButtonText}>Add a Rental</Text>
                </TouchableOpacity>
              </>
            ) : (
              <Text style={styles.stateTitle}>{`No ${tabLabel} rentals`}</Text>
            )}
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
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/rentals'))}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons name="arrow-back" size={26} color="#0F172A" />
        </TouchableOpacity>
        <Text style={styles.headerTitle} accessibilityRole="header">
          My Rentals
        </Text>
        <TouchableOpacity
          style={styles.headerButton}
          onPress={() => router.push('/createRental')}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Add a rental"
        >
          <Ionicons name="add" size={30} color="#0F172A" />
        </TouchableOpacity>
      </View>

      <View style={styles.tabsBar}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
          {MY_RENTAL_TABS.map((t) => {
            const active = t.key === tab;
            return (
              <TouchableOpacity
                key={t.key}
                style={[styles.tab, active && styles.tabActive]}
                onPress={() => setTab(t.key)}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
              >
                <Text style={[styles.tabText, active && styles.tabTextActive]}>{`${t.label} (${counts[t.key]})`}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      <View style={styles.flex}>{body}</View>
      <BottomNav activeTab="rentals" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#F8FAFC' },
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 14,
    backgroundColor: '#FFFFFF',
  },
  headerButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { flex: 1, fontSize: 21, fontWeight: '700', color: '#0F172A', textAlign: 'center' },
  tabsBar: { backgroundColor: '#FFFFFF', borderTopWidth: 1, borderBottomWidth: 1, borderColor: '#E2E8F0' },
  tabs: { paddingHorizontal: 8 },
  tab: { paddingHorizontal: 14, paddingTop: 16, paddingBottom: 14, borderBottomWidth: 3, borderBottomColor: 'transparent' },
  tabActive: { borderBottomColor: BLUE },
  tabText: { fontSize: 16, color: '#64748B' },
  tabTextActive: { color: BLUE, fontWeight: '600' },
  listContent: { padding: 16, paddingBottom: 24 },
  listEmpty: { flexGrow: 1 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  thumb: { width: 92, height: 92, borderRadius: 8, backgroundColor: '#E2E8F0' },
  thumbFallback: { alignItems: 'center', justifyContent: 'center' },
  cardBody: { flex: 1, marginLeft: 14, marginRight: 8 },
  title: { fontSize: 18, fontWeight: '700', color: '#0F172A' },
  price: { marginTop: 4, fontSize: 16, fontWeight: '600', color: BLUE },
  metaRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', marginTop: 8 },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6 },
  badgeText: { fontSize: 14, fontWeight: '600' },
  rentalCount: { marginLeft: 10, fontSize: 14, color: '#64748B' },
  inlineError: { marginBottom: 12, fontSize: 13, color: '#B91C1C' },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32, paddingVertical: 40 },
  stateTitle: { marginTop: 12, fontSize: 17, fontWeight: '700', color: '#0F172A', textAlign: 'center' },
  stateText: { marginTop: 6, fontSize: 14, color: '#64748B', textAlign: 'center' },
  stateButton: { marginTop: 18, paddingHorizontal: 28, paddingVertical: 12, borderRadius: 10, backgroundColor: BLUE },
  stateButtonText: { fontSize: 15, fontWeight: '600', color: '#FFFFFF' },
});
