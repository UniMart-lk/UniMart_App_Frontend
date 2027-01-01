import { getFeedCache, readFeed, saveFeed } from '../../../services/feedCache';
import Skeleton, { Reveal } from '../../../components/Skeleton';
import { useChat } from '../../chat/ChatContext';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  ActivityIndicator,
  Pressable,
  TextInput,
  ScrollView,
  Modal,
  Alert,
  Linking,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { getCurrentProviderId, getRentalErrorMessage, searchRentals, getListingRevision, getRentalFavoriteIds, setRentalFavorite } from '../services/rentalService';
import { useFavorites } from '../../../components/FavoriteHeart';
import RentalCard from '../components/RentalCard';
import RentalSearchFilterModal from '../components/RentalSearchFilterModal';
import RentalDateRangeModal from '../components/RentalDateRangeModal';
import {
  DEFAULT_SORT_KEY,
  EMPTY_SEARCH_FILTERS,
  EQUIPMENT_TYPE_OPTIONS,
  KEYWORD_MAX_LENGTH,
  RENTAL_TYPE_TABS,
  SORT_OPTIONS,
  VEHICLE_TYPE_OPTIONS,
  countActiveFilters,
  formatSearchPeriod,
  toLocalIsoString,
} from '../utils/rentalSearch';
import { describeLocationFailure, getRenterLocation, hasLocationPermission } from '../utils/deviceLocation';

// Defined outside the component so FlatList receives the same function on every render
const keyExtractor = (item) => String(item.id);

// Floating button size (56) plus its margin (24) and a small gap
const FAB_CLEARANCE = 88;
// Providers have two stacked buttons (64 + 18 + 64, plus the 24 bottom offset)
const PROVIDER_FAB_CLEARANCE = 176;

// Rentals from `page` that are not already in `existing` (or earlier in `page`), keeping the first copy.
// Compared by list key, so 5 and '5' are the same rental; duplicate keys would break FlatList rendering.
function withoutDuplicates(page, existing = []) {
  const seen = new Set(existing.map(keyExtractor));
  return page.filter((rental) => {
    const key = keyExtractor(rental);
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

const sortOptionFor = (key) => SORT_OPTIONS.find((option) => option.key === key) ?? SORT_OPTIONS[0];

// One page of search results for the given filters and sort (dates sent as ISO timestamps with the device's offset)
function fetchSearchPage(filters, sortKey, page) {
  const sort = sortOptionFor(sortKey);
  return searchRentals(
    { ...filters, startDate: toLocalIsoString(filters.startDate), endDate: toLocalIsoString(filters.endDate) },
    { sortBy: sort.sortBy, order: sort.order, page }
  );
}

const categoryChips = [
  RENTAL_TYPE_TABS[0],
  { value: 'FAVORITES', label: 'Favourites' },
  ...RENTAL_TYPE_TABS.slice(1),
];

const resultLabel = (total) => (total === 1 ? '1 result' : `${total.toLocaleString('en-US')} results`);

/**
 * Rental Home (Figma: Rental / 01 Rental Home (Buyer)): keyword search, type tabs, vehicle/equipment chips,
 * filters, search dates and sorting over GET /api/rentals/search. The floating map button opens Rentals Near You (RentalsNearbyScreen).
 * A search runs when the renter submits the keyword or confirms a choice (tab, chip, sort, filters, dates),
 * never on every keystroke.
 */
export default function RentalFeedScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();

  // The search in use (dates as Date objects) and the keyword being typed (sent only on submit)
  const { ids: favoriteIds, toggle: toggleFavorite } = useFavorites(getRentalFavoriteIds, setRentalFavorite);
  const [filters, setFilters] = useState(EMPTY_SEARCH_FILTERS);
  const [sortKey, setSortKey] = useState(DEFAULT_SORT_KEY);
  const [keywordInput, setKeywordInput] = useState('');

  const [cached] = useState(() => readFeed('rentals'));
  const [rentals, setRentals] = useState(cached?.rentals ?? []);
  const [pagination, setPagination] = useState(cached?.pagination ?? null);
  // First load: grid skeleton; later searches keep the results visible with a small spinner
  const [loading, setLoading] = useState(!cached?.rentals.length);
  const [searching, setSearching] = useState(false);
  // Error of a search with nothing to show (full screen) or with earlier results still visible (banner)
  const [error, setError] = useState(null);
  const [searchError, setSearchError] = useState(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState(null);
  const [refreshing, setRefreshing] = useState(false);

  const [filterSheetVisible, setFilterSheetVisible] = useState(false);
  const [datePickerVisible, setDatePickerVisible] = useState(false);
  const [sortSheetVisible, setSortSheetVisible] = useState(false);
  // While the renter's location is being read for "Nearest"
  const [locating, setLocating] = useState(false);
  // Providers get their incoming "Booking Requests" from the blue button; renters get "My Requests".
  const [isProvider, setIsProvider] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      getCurrentProviderId().then((providerId) => {
        if (active) setIsProvider(providerId !== null);
      });
      return () => {
        active = false;
      };
    }, [])
  );
  const isLocating = useRef(false);
  // The renter's last known location, so cards can show distances; only ever read with permission already granted
  // or after the renter chose "Nearest" (read in callbacks only)
  const renterLocation = useRef(null);

  // Each search gets an id; only the latest may update the screen (unmount makes every request outdated)
  const latestRequestId = useRef(0);
  // Synchronous guard so two next-page requests never run at the same time
  const isLoadingMore = useRef(false);
  // Whether results are on screen, for deciding where a search error is shown (read in callbacks only)
  const hasResultsRef = useRef(Boolean(cached?.rentals.length));

  // Shows the first page of a finished search
  const applyFirstPage = useCallback((requestId, result, fallbackMessage) => {
    if (requestId !== latestRequestId.current) return;
    setLoading(false);
    setSearching(false);
    setRefreshing(false);
    if (result.error) {
      const message = getRentalErrorMessage(result.error, fallbackMessage);
      // With nothing on screen the error takes the whole screen; otherwise the previous results stay visible
      if (hasResultsRef.current) setSearchError(message);
      else setError(message);
      return;
    }
    const firstPage = withoutDuplicates(result.rentals);
    hasResultsRef.current = firstPage.length > 0;
    setError(null);
    setSearchError(null);
    setRentals(firstPage);
    setPagination(result.pagination);
  }, []);

  // Runs a new search from page 1 (filters/sort changed, retry, or pull-to-refresh)
  const runSearch = useCallback(
    (nextFilters, nextSortKey, { refresh = false } = {}) => {
      const requestId = ++latestRequestId.current;
      isLoadingMore.current = false;
      setLoadingMore(false);
      setLoadMoreError(null);
      setSearchError(null);
      if (refresh) setRefreshing(true);
      else setSearching(true);
      fetchSearchPage(nextFilters, nextSortKey, 1).then(
        (result) => applyFirstPage(requestId, result),
        (searchFailure) => applyFirstPage(requestId, { error: searchFailure }, 'Something went wrong while searching rentals.')
      );
    },
    [applyFirstPage]
  );

  // First load: every rental, ranked by relevance (state only changes once the request has finished)
  useEffect(() => {
    let mounted = true;
    const requestId = ++latestRequestId.current;
    const session = getFeedCache();
    fetchSearchPage(EMPTY_SEARCH_FILTERS, DEFAULT_SORT_KEY, 1).then(
      (result) => {
        if (mounted && !result.error && Array.isArray(result.rentals)) saveFeed(session, 'rentals', result);
        applyFirstPage(requestId, result);
      },
      (searchFailure) => applyFirstPage(requestId, { error: searchFailure }, 'Something went wrong while loading rentals.')
    );

    // Distances on the cards: only when location permission was already granted (never prompts here; the renter
    // is asked only when choosing "Nearest"). Any failure (location off, no fix) leaves the cards as they are.
    (async () => {
      if (!(await hasLocationPermission())) return;
      const result = await getRenterLocation();
      if (!mounted || !result.ok) return;
      const location = { latitude: result.latitude, longitude: result.longitude };
      renterLocation.current = location;
      if (latestRequestId.current === requestId) {
        // The renter has not searched yet: show the same results again, now with distances
        const next = { ...EMPTY_SEARCH_FILTERS, ...location };
        setFilters(next);
        runSearch(next, DEFAULT_SORT_KEY);
      } else {
        // A search started meanwhile: keep it, and send the location with the next one
        setFilters((current) => (Number.isFinite(current.latitude) ? current : { ...current, ...location }));
      }
    })();

    return () => {
      mounted = false;
      latestRequestId.current += 1;
    };
  }, [applyFirstPage, runSearch]);

  // Changes the search in use and searches once
  const updateSearch = useCallback(
    (changes, nextSortKey = sortKey) => {
      const next = { ...filters, ...changes };
      setFilters(next);
      setSortKey(nextSortKey);
      runSearch(next, nextSortKey);
    },
    [filters, sortKey, runSearch]
  );

  const submitKeyword = () => {
    const q = keywordInput.trim();
    setKeywordInput(q);
    // An unchanged keyword (including clearing an already empty one) does not search again
    if (q !== filters.q) updateSearch({ q });
  };

  const clearKeyword = () => {
    setKeywordInput('');
    if (filters.q !== '') updateSearch({ q: '' });
  };

  const selectCategory = (value) => {
    const favoritesOnly = value === 'FAVORITES';
    const type = favoritesOnly ? null : value;
    if (favoritesOnly !== filters.favoritesOnly) {
      setRentals([]);
      setPagination(null);
      hasResultsRef.current = false;
    }
    updateSearch({ type, favoritesOnly, vehicleType: null, equipmentType: null });
  };

  const toggleTypeChip = (field, value) => updateSearch({ [field]: filters[field] === value ? null : value });

  // "Nearest": read the renter's location (a fresh reading each time), then search with it.
  // Nothing about location happens until the renter picks this sort, and a failure leaves the current sort as it is.
  const sortByDistance = async (option) => {
    if (isLocating.current) return;
    isLocating.current = true;
    setLocating(true);
    const requestId = latestRequestId.current;
    const result = await getRenterLocation();
    isLocating.current = false;
    setLocating(false);
    // Leaving the screen, or starting another search while waiting, makes this reading outdated
    if (requestId !== latestRequestId.current) return;
    if (!result.ok) {
      const { title, message, offerSettings } = describeLocationFailure(result.reason);
      Alert.alert(
        title,
        message,
        offerSettings
          ? [
              { text: 'Not Now', style: 'cancel' },
              { text: 'Open Settings', onPress: () => Linking.openSettings().catch(() => {}) },
            ]
          : undefined
      );
      return;
    }
    // Sent as the search's latitude/longitude; the backend measures each rental's pickup point from here
    renterLocation.current = { latitude: result.latitude, longitude: result.longitude };
    updateSearch(renterLocation.current, option.key);
  };

  // Explains why location is needed before Android's permission prompt appears (not again once granted)
  const requestNearestSort = async (option) => {
    if (isLocating.current) return;
    if (await hasLocationPermission()) {
      sortByDistance(option);
      return;
    }
    Alert.alert(
      'Use Your Location?',
      'UniMart uses your location only to sort rentals by how far their pickup point is from you. It is not saved or shared.',
      [
        { text: 'Not Now', style: 'cancel' },
        { text: 'Continue', onPress: () => sortByDistance(option) },
      ]
    );
  };

  const selectSort = (option) => {
    setSortSheetVisible(false);
    if (option.needsLocation) {
      requestNearestSort(option);
      return;
    }
    if (option.key === sortKey) return;
    updateSearch({}, option.key);
  };

  // Clears every filter; a known location is kept so the cards still show distances
  const clearAllFilters = () => {
    setKeywordInput('');
    updateSearch({ ...EMPTY_SEARCH_FILTERS, latitude: null, longitude: null, ...renterLocation.current }, DEFAULT_SORT_KEY);
  };

  const retry = () => runSearch(filters, sortKey);
  const refreshResults = useCallback(() => {
    if (!loading && !refreshing) runSearch(filters, sortKey, { refresh: true });
  }, [filters, sortKey, loading, refreshing, runSearch]);

  const loadMoreRentals = useCallback(async () => {
    if (loading || searching || refreshing || error || !pagination?.hasNextPage || isLoadingMore.current) {
      return;
    }
    isLoadingMore.current = true;
    setLoadingMore(true);
    // Belongs to the current search; outdated if a new search starts or the screen unmounts
    const requestId = latestRequestId.current;
    try {
      const result = await fetchSearchPage(filters, sortKey, pagination.page + 1);
      if (requestId === latestRequestId.current) {
        setRentals((current) => [...current, ...withoutDuplicates(result.rentals, current)]);
        setPagination(result.pagination);
        setLoadMoreError(null);
      }
    } catch (loadFailure) {
      if (requestId === latestRequestId.current) {
        setLoadMoreError(getRentalErrorMessage(loadFailure, 'Something went wrong while loading more rentals.'));
      }
    } finally {
      if (requestId === latestRequestId.current) {
        isLoadingMore.current = false;
        setLoadingMore(false);
      }
    }
  }, [loading, searching, refreshing, error, pagination, filters, sortKey]);

  // While a page error is shown, scrolling does not retry on its own; the footer Retry button does
  const handleEndReached = useCallback(() => {
    if (!loadMoreError) {
      loadMoreRentals();
    }
  }, [loadMoreError, loadMoreRentals]);

  // Shared by the list cards and the map callouts. Only the id goes in the route; the details screen
  // shows the search result straight away and then loads the full rental.
  const openRentalDetails = useCallback(
    (rental) => {
      router.push({ pathname: '/rentalDetails', params: { id: String(rental.id) } });
    },
    [router]
  );

  const latestSearch = useRef(null);
  useEffect(() => {
    latestSearch.current = { filters, sortKey };
  }, [filters, sortKey]);

  const refreshFavorites = useCallback(() => {
    const current = latestSearch.current;
    if (current?.filters.favoritesOnly) runSearch(current.filters, current.sortKey);
  }, [runSearch]);

  const { notificationRevision } = useChat();
  const lastRevision = useRef(getListingRevision() + ':' + notificationRevision);
  useFocusEffect(useCallback(() => {
    const current = latestSearch.current;
    const revision = getListingRevision() + ':' + notificationRevision;
    if (current && lastRevision.current !== revision) {
      lastRevision.current = revision;
      runSearch(current.filters, current.sortKey);
    } else {
      refreshFavorites();
    }
  }, [refreshFavorites, runSearch, notificationRevision]));

  const handleFavorite = useCallback(async id => {
    const saved = await toggleFavorite(id);
    if (saved !== undefined) refreshFavorites();
  }, [toggleFavorite, refreshFavorites]);

  const renderItem = useCallback(({ item }) => (
    <RentalCard item={item} onPress={openRentalDetails}
      isFavorite={favoriteIds.has(String(item.id))} onToggleFavorite={handleFavorite} />
  ), [openRentalDetails, favoriteIds, handleFavorite]);

  // The floating map button opens "Rentals Near You" (a full-screen map) with the current search, so the same filters apply there
  const openNearbyMap = useCallback(() => {
    router.push({ pathname: '/rentalsNearby', params: { filters: JSON.stringify(filters) } });
  }, [router, filters]);

  const activeFilterCount = countActiveFilters(filters);
  const hasDates = Boolean(filters.startDate && filters.endDate);
  const hasSearchCriteria =
    filters.q !== '' || filters.type || filters.vehicleType || filters.equipmentType || hasDates || activeFilterCount > 0;
  const typeChips =
    filters.type === 'VEHICLE'
      ? { field: 'vehicleType', options: VEHICLE_TYPE_OPTIONS }
      : filters.type === 'EQUIPMENT'
        ? { field: 'equipmentType', options: EQUIPMENT_TYPE_OPTIONS }
        : null;
  const sortOption = sortOptionFor(sortKey);
  const showFullError = Boolean(error) && rentals.length === 0;

  const banner = searchError ? (
    <View style={styles.refreshErrorBanner} accessibilityRole="alert">
      <Text style={styles.refreshErrorText}>{`Couldn't update the results. ${searchError}`}</Text>
    </View>
  ) : null;

  const emptyState = hasSearchCriteria ? (
    <View style={styles.emptyState}>
      <Ionicons name="search-outline" size={36} color="#CBD5E1" />
      <Text style={styles.errorTitle}>No rentals match your search</Text>
      <Text style={styles.statusText}>
        {hasDates ? 'Try other dates, fewer filters or a different keyword.' : 'Try fewer filters or a different keyword.'}
      </Text>
      <Pressable
        style={({ pressed }) => [styles.retryButton, pressed && styles.retryButtonPressed]}
        onPress={clearAllFilters}
        accessibilityRole="button"
      >
        <Text style={styles.retryButtonText}>Clear search</Text>
      </Pressable>
    </View>
  ) : (
    <Text style={styles.statusText}>{filters.favoritesOnly ? 'No favourite rentals yet.' : 'No rentals available'}</Text>
  );

  let content;

  if (loading) {
    content = (
      <Skeleton kind="grid" />
    );
  } else if (showFullError) {
    content = (
      <View style={styles.centered}>
        <Text style={styles.errorTitle}>{"Couldn't load rentals"}</Text>
        <Text style={styles.statusText}>{error}</Text>
        <Pressable
          style={({ pressed }) => [styles.retryButton, pressed && styles.retryButtonPressed]}
          onPress={retry}
          accessibilityRole="button"
          accessibilityLabel="Retry loading rentals"
        >
          <Text style={styles.retryButtonText}>Retry</Text>
        </Pressable>
      </View>
    );
  } else {
    content = (
      <Reveal style={{ flex: 1 }}>
        {banner}
        <FlatList
          style={searching ? styles.dimmed : undefined}
          data={rentals}
          keyExtractor={keyExtractor}
          renderItem={renderItem}
          numColumns={2}
          columnWrapperStyle={styles.gridRow}
          contentContainerStyle={[
            styles.listContent,
            // Room below the last card for the floating map button
            { paddingBottom: Math.max(insets.bottom, 16) + (isProvider ? PROVIDER_FAB_CLEARANCE : FAB_CLEARANCE) },
            rentals.length === 0 && styles.listContentEmpty,
          ]}
          ListEmptyComponent={searching ? null : emptyState}
          keyboardShouldPersistTaps="handled"
          // Rendering performance: keep ~5 screens of cards mounted and render new cards 5 at a time
          windowSize={5}
          maxToRenderPerBatch={5}
          initialNumToRender={4}
          // Pull-to-refresh: search again from the first page with the same filters
          refreshing={refreshing}
          onRefresh={refreshResults}
          // Infinite scroll: request the next page when within half a screen of the end
          onEndReached={handleEndReached}
          onEndReachedThreshold={0.5}
          ListFooterComponent={
            loadingMore ? (
              <View style={styles.footer}>
                <ActivityIndicator size="small" color="#2563EB" />
                <Text style={styles.footerText}>Loading more rentals...</Text>
              </View>
            ) : loadMoreError ? (
              <View style={styles.footerError} accessibilityRole="alert">
                <Text style={styles.footerErrorText}>{`Couldn't load more rentals. ${loadMoreError}`}</Text>
                <Pressable
                  style={({ pressed }) => [styles.footerRetryButton, pressed && styles.retryButtonPressed]}
                  onPress={() => loadMoreRentals()}
                  accessibilityRole="button"
                  accessibilityLabel="Retry loading more rentals"
                >
                  <Text style={styles.footerRetryButtonText}>Retry</Text>
                </Pressable>
              </View>
            ) : null
          }
        />
      </Reveal>
    );
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <StatusBar style="dark" />

      <View style={styles.header}>
        <Text style={styles.headerTitle} accessibilityRole="header">
          Rentals
        </Text>
      </View>

      {/* Search bar with the filter icon inside (filters and rental dates), and the blue My Requests button */}
      <View style={styles.searchRow}>
        <View style={styles.searchBar}>
          <Ionicons name="search-outline" size={20} color="#64748B" />
          <TextInput
            style={styles.searchInput}
            value={keywordInput}
            onChangeText={setKeywordInput}
            onSubmitEditing={submitKeyword}
            placeholder="Search vehicles, equipment..."
            placeholderTextColor="#94A3B8"
            // Keeps the Android placeholder on one line with large fonts; otherwise it wraps and is clipped
            numberOfLines={1}
            returnKeyType="search"
            maxLength={KEYWORD_MAX_LENGTH}
            autoCorrect={false}
            accessibilityLabel="Search rentals"
          />
          {keywordInput !== '' ? (
            <Pressable onPress={clearKeyword} hitSlop={8} accessibilityRole="button" accessibilityLabel="Clear search">
              <Ionicons name="close-circle" size={18} color="#94A3B8" />
            </Pressable>
          ) : null}
          <View style={styles.searchDivider} />
          <Pressable
            onPress={() => setFilterSheetVisible(true)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={
              activeFilterCount + (hasDates ? 1 : 0) > 0 ? `Filters and dates, ${activeFilterCount + (hasDates ? 1 : 0)} active` : 'Filters and dates'
            }
          >
            <Ionicons name="options-outline" size={22} color="#0F172A" />
            {activeFilterCount > 0 || hasDates ? <View style={styles.activeDot} /> : null}
          </Pressable>
        </View>
        <Pressable
          style={({ pressed }) => [styles.calendarButton, pressed && styles.fabPressed]}
          onPress={() => router.push(isProvider ? '/bookingRequests' : '/myRentalRequests')}
          accessibilityRole="button"
          accessibilityLabel={isProvider ? 'Booking requests for your rentals' : 'My rental requests'}
        >
          <Ionicons name={isProvider ? 'clipboard-outline' : 'document-text-outline'} size={22} color="#FFFFFF" />
        </Pressable>
      </View>

      {/* Rental category chips */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.tabScroll}
        contentContainerStyle={styles.tabRow}
        // A tab tap still works while the search keyboard is open, as it did before the scroll view
        keyboardShouldPersistTaps="handled"
      >
        {categoryChips.map((tab) => {
          const selected = (filters.favoritesOnly ? 'FAVORITES' : filters.type) === tab.value;
          return (
            <Pressable
              key={tab.label}
              style={[styles.tab, selected && styles.tabActive]}
              onPress={() => selectCategory(tab.value)}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
            >
              <Text style={[styles.tabText, selected && styles.tabTextActive]}>{tab.label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Vehicle or equipment type chips for the selected tab */}
      {typeChips ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll} contentContainerStyle={styles.chipRow}>
          {typeChips.options.map((option) => {
            const selected = filters[typeChips.field] === option.value;
            return (
              <Pressable
                key={option.value}
                style={[styles.typeChip, selected && styles.typeChipActive]}
                onPress={() => toggleTypeChip(typeChips.field, option.value)}
                accessibilityRole="button"
                accessibilityState={{ selected }}
              >
                <Text style={[styles.typeChipText, selected && styles.typeChipTextActive]}>{option.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}

      {hasDates ? (
        <View style={styles.datePillRow}>
          <Pressable style={styles.datePill} onPress={() => setDatePickerVisible(true)} accessibilityRole="button">
            <Ionicons name="calendar" size={14} color="#2563EB" />
            <Text style={styles.datePillText}>{formatSearchPeriod(filters.startDate, filters.endDate)}</Text>
          </Pressable>
          <Pressable
            onPress={() => updateSearch({ startDate: null, endDate: null })}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Clear search dates"
          >
            <Ionicons name="close" size={16} color="#64748B" />
          </Pressable>
        </View>
      ) : null}

      {/* Result count from the API and the sort control */}
      <View style={styles.resultsRow}>
        <View style={styles.resultsCount}>
          {pagination && !loading ? <Text style={styles.resultsText}>{resultLabel(pagination.total)}</Text> : null}
          {searching || locating ? (
            <ActivityIndicator size="small" color="#2563EB" style={styles.searchingSpinner} />
          ) : null}
          {locating ? (
            <Text style={styles.locatingText} accessibilityLiveRegion="polite">
              Finding your location...
            </Text>
          ) : null}
        </View>
        <Pressable
          style={styles.sortButton}
          onPress={() => setSortSheetVisible(true)}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={`Sort by ${sortOption.label}`}
        >
          <Text style={styles.sortText}>Sort: {sortOption.label}</Text>
          <Ionicons name="caret-down" size={12} color="#2563EB" />
        </Pressable>
      </View>

      {content}

      {/* Providers: "My Rentals" (inventory) and "Create rental" buttons. */}
      {isProvider ? (
        <View style={styles.fabColumn} pointerEvents="box-none">
          <Pressable
            style={({ pressed }) => [styles.fabStacked, pressed && styles.fabPressed]}
            onPress={() => router.push('/providerRentals')}
            accessibilityRole="button"
            accessibilityLabel="My rental listings and inventory"
          >
            <Ionicons name="car" size={24} color="#FFFFFF" />
          </Pressable>
          <Pressable
            style={({ pressed }) => [styles.fabStacked, styles.fabSpacing, pressed && styles.fabPressed]}
            onPress={() => router.push('/createRental')}
            accessibilityRole="button"
            accessibilityLabel="Create a rental listing"
          >
            <Ionicons name="add" size={32} color="#FFFFFF" />
          </Pressable>
        </View>
      ) : null}

      {/* Floating map button from the design (renters); only once rentals have loaded */}
      {!isProvider && !loading && !showFullError ? (
        <Pressable
          style={({ pressed }) => [styles.fab, pressed && styles.fabPressed]}
          onPress={openNearbyMap}
          accessibilityRole="button"
          accessibilityLabel="Show rentals near you on a map"
        >
          <Ionicons name="map" size={24} color="#FFFFFF" />
        </Pressable>
      ) : null}

      <RentalSearchFilterModal
        visible={filterSheetVisible}
        onClose={() => setFilterSheetVisible(false)}
        onApply={(changes) => updateSearch(changes)}
        currentFilters={filters}
        datesLabel={hasDates ? formatSearchPeriod(filters.startDate, filters.endDate) : null}
        onChooseDates={() => {
          setFilterSheetVisible(false);
          // After the filter sheet has closed: Android cannot show a second modal while the first is closing
          setTimeout(() => setDatePickerVisible(true), 350);
        }}
      />
      <RentalDateRangeModal
        visible={datePickerVisible}
        onClose={() => setDatePickerVisible(false)}
        onApply={(period) => updateSearch(period ?? { startDate: null, endDate: null })}
        startDate={filters.startDate}
        endDate={filters.endDate}
      />

      {/* Sort options */}
      <Modal visible={sortSheetVisible} transparent animationType="fade" onRequestClose={() => setSortSheetVisible(false)}>
        <Pressable style={styles.sortOverlay} onPress={() => setSortSheetVisible(false)}>
          <View style={styles.sortSheet} onStartShouldSetResponder={() => true}>
            <Text style={styles.sortSheetTitle}>Sort by</Text>
            {SORT_OPTIONS.map((option) => {
              const selected = option.key === sortKey;
              return (
                <Pressable
                  key={option.key}
                  style={styles.sortOption}
                  onPress={() => selectSort(option)}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  accessibilityHint={option.needsLocation ? 'Uses your location to sort by distance' : undefined}
                >
                  <View style={styles.sortOptionTextWrap}>
                    <Text style={[styles.sortOptionText, selected && styles.sortOptionTextActive]}>{option.label}</Text>
                    {option.needsLocation ? <Text style={styles.sortOptionHint}>Uses your location</Text> : null}
                  </View>
                  {selected ? <Ionicons name="checkmark" size={18} color="#2563EB" /> : null}
                </Pressable>
              );
            })}
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 15,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  headerTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: 20,
    fontWeight: 'bold',
    color: '#0F172A',
  },
  fab: {
    position: 'absolute',
    right: 20,
    bottom: 24,
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#2563EB',
    shadowColor: '#0F172A',
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  fabPressed: {
    opacity: 0.85,
  },
  fabColumn: {
    position: 'absolute',
    right: 20,
    bottom: 24,
    alignItems: 'center',
  },
  fabStacked: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#2563EB',
    shadowColor: '#0F172A',
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  fabSpacing: {
    marginTop: 10,
  },
  gridRow: {
    justifyContent: 'space-between',
    marginHorizontal: 15,
    marginBottom: 15,
  },
  listContent: {
    paddingTop: 4,
  },
  listContentEmpty: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  refreshErrorBanner: {
    marginHorizontal: 16,
    marginBottom: 8,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: '#FEF2F2',
  },
  refreshErrorText: {
    fontSize: 13,
    color: '#B91C1C',
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
  },
  footerText: {
    marginLeft: 8,
    fontSize: 13,
    color: '#64748B',
  },
  footerError: {
    alignItems: 'center',
    paddingVertical: 16,
    paddingHorizontal: 32,
  },
  footerErrorText: {
    fontSize: 13,
    color: '#B91C1C',
    textAlign: 'center',
  },
  footerRetryButton: {
    marginTop: 10,
    backgroundColor: '#2563EB',
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 20,
  },
  footerRetryButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  statusText: {
    marginTop: 12,
    fontSize: 14,
    color: '#64748B',
    textAlign: 'center',
  },
  errorTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
    textAlign: 'center',
  },
  retryButton: {
    marginTop: 20,
    backgroundColor: '#2563EB',
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 32,
  },
  retryButtonPressed: {
    opacity: 0.85,
  },
  retryButtonText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  // --- SEARCH CONTROLS (Figma: Rental / 01 Rental Home (Buyer)) ---
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 12,
    backgroundColor: '#FFFFFF',
  },
  searchBar: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    height: 48,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 14,
    backgroundColor: '#FFFFFF',
  },
  searchInput: {
    flex: 1,
    marginLeft: 10,
    fontSize: 15,
    color: '#0F172A',
    paddingVertical: 0,
  },
  searchDivider: {
    width: 1,
    height: 20,
    marginHorizontal: 10,
    backgroundColor: '#E2E8F0',
  },
  activeDot: {
    position: 'absolute',
    top: -2,
    right: -2,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#EF4444',
  },
  calendarButton: {
    width: 48,
    height: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#2563EB',
  },
  // The scroll view carries the full-width underline; the row inside only holds the tabs
  // A ScrollView may shrink by default; without flexShrink 0 the long results list squashes these rows on Android
  tabScroll: {
    marginHorizontal: 15,
    marginTop: 10,
    marginBottom: 15,
    flexGrow: 0,
    flexShrink: 0,
  },
  tabRow: { gap: 8 },
  tab: {
    paddingVertical: 6,
    paddingHorizontal: 16,
    borderRadius: 20,
    backgroundColor: '#F1F5F9',
  },
  tabActive: { backgroundColor: '#2563EB' },
  tabText: { fontSize: 14, color: '#475569', fontWeight: '500' },
  tabTextActive: { color: '#FFFFFF', fontWeight: '600' },
  chipScroll: {
    flexGrow: 0,
    flexShrink: 0,
    marginTop: 10,
  },
  chipRow: {
    gap: 8,
    paddingHorizontal: 16,
  },
  typeChip: {
    paddingVertical: 6,
    paddingHorizontal: 14,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  typeChipActive: {
    borderColor: '#2563EB',
    backgroundColor: '#EFF6FF',
  },
  typeChipText: {
    fontSize: 13,
    fontWeight: '500',
    color: '#0F172A',
  },
  typeChipTextActive: {
    color: '#2563EB',
    fontWeight: '600',
  },
  datePillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
    paddingHorizontal: 16,
  },
  datePill: {
    flexDirection: 'row',
    alignItems: 'center',
    // With large text the period wraps inside the pill instead of pushing the clear button off screen
    flexShrink: 1,
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 20,
    backgroundColor: '#EFF6FF',
  },
  datePillText: {
    flexShrink: 1,
    fontSize: 13,
    fontWeight: '600',
    color: '#2563EB',
  },
  resultsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 10,
  },
  resultsCount: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  resultsText: {
    fontSize: 13,
    color: '#64748B',
  },
  searchingSpinner: {
    marginLeft: 8,
  },
  sortButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  sortText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#2563EB',
  },
  dimmed: {
    opacity: 0.5,
  },
  emptyState: {
    alignItems: 'center',
    paddingHorizontal: 32,
  },
  sortOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  sortSheet: {
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 32,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    backgroundColor: '#FFFFFF',
  },
  sortSheetTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#0F172A',
    marginBottom: 8,
  },
  sortOption: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  locatingText: {
    marginLeft: 6,
    fontSize: 13,
    color: '#64748B',
    flexShrink: 1,
  },
  sortOptionTextWrap: {
    flex: 1,
  },
  sortOptionText: {
    fontSize: 15,
    color: '#0F172A',
  },
  sortOptionTextActive: {
    color: '#2563EB',
    fontWeight: '700',
  },
  sortOptionHint: {
    marginTop: 2,
    fontSize: 12,
    color: '#64748B',
  },
});
