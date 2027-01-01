import Skeleton, { Reveal, Retry } from '../../../components/Skeleton';
import { getFeedCache, readFeed, saveFeed } from '../../../services/feedCache';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ScrollView,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter, useFocusEffect } from 'expo-router';
import AppImage from '../../../components/AppImage';
import FavoriteHeart, { useFavorites } from '../../../components/FavoriteHeart';
import marketplaceService from '../../../services/marketplaceService';
import { getRentalFavoriteIds, setRentalFavorite } from '../../rentals/services/rentalService';
import authService from '../../../services/authService';
import { getCachedUser } from '../../../services/storage';
import homeService from '../../../services/homeService';
import { useChat } from '../../chat/ChatContext';

const CATEGORY_ICONS = {
  electronics: 'laptop-outline', books: 'book-outline', bicycles: 'bicycle-outline',
  clothing: 'shirt-outline', academic: 'school-outline', vehicles: 'car-outline',
  equipment: 'construct-outline',
};

function HomePhoto({ item, avatar = false }) {
  const candidates = avatar
    ? [item?.avatarThumbnailUrl, item?.avatarUrl, item?.userProfile?.profilePictureUrl, item?.profilePictureUrl]
    : [item.thumbnailUrl, item.primaryImageUrl, ...(item.images || [])];
  const urls = [...new Set(candidates
    .map(value => (typeof value === 'string' ? value : value?.imageUrl)?.trim())
    .filter(url => /^https?:\/\//i.test(url)))];
  const [failed, setFailed] = useState(null);
  const index = failed?.item === item ? failed.next : 0;
  const uri = urls[index];
  return (
    <View style={avatar ? styles.avatarImage : styles.photoContainer}>
      {uri ? (
        <>
          <AppImage
            source={{ uri }}
            thumbnail={avatar ? item?.avatarThumbnailUrl : item?.thumbnailUrl}
            alternatives={urls.slice(1)}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            recyclingKey={uri}
            onError={() => setFailed({ item, next: index + 1 })}
          />
        </>
      ) : avatar ? (
        <Ionicons name="person" size={21} color="#64748B" />
      ) : (
        <TouchableOpacity
          disabled={!urls.length}
          onPress={event => { event.stopPropagation(); setFailed(null); }}
          style={styles.photoContainer}
        >
          <Ionicons name="image-outline" size={24} color="#64748B" />
          <Text style={styles.photoFallback}>{urls.length ? 'Retry photo' : 'No photo'}</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

function ListingCardBody({ item, price, rental = false }) {
  const count = Number(item.reviewsCount) || 0;
  const external = item.providerType === 'external';
  return (
    <View style={styles.cardBody}>
      <Text style={styles.productTitle} numberOfLines={1}>{item.title}</Text>
      <Text style={[styles.productPrice, rental && styles.rentalPrice]} numberOfLines={1} adjustsFontSizeToFit>
        {price}
      </Text>
      <View style={styles.locationRow}>
        <Ionicons name="location-sharp" size={12} color="#64748B" style={{ marginRight: 3 }} />
        <Text style={styles.locationText} numberOfLines={1}>{item.location || 'Campus'}</Text>
      </View>
      <View style={styles.providerPillRow}>
        <View style={styles.ratingStarsRow} accessible
          accessibilityLabel={count ? `Provider rating ${item.rating} out of 5 from ${count} reviews` : 'No provider reviews'}>
          <Ionicons name={count ? 'star' : 'star-outline'} size={14} color="#F59E0B" />
          <Text style={styles.ratingNumberText} numberOfLines={1}>
            {count ? `${Number(item.rating).toFixed(1)} (${count})` : 'No reviews'}
          </Text>
        </View>
        <View style={[styles.purpleBadgePill, external && styles.externalBadge]}>
          {external ? <MaterialCommunityIcons name="earth" size={12} color="#FFFFFF" />
            : <Ionicons name="school" size={12} color="#FFFFFF" />}
          <Ionicons name="storefront" size={11} color="#FFFFFF" style={{ marginLeft: 3 }} />
        </View>
      </View>
    </View>
  );
}

async function getProductFavoriteIds() {
  const products = await marketplaceService.getMyFavorites();
  return products.map(product => product.numericId ?? product.id);
}

export default function HomeScreen() {
  const router = useRouter();
  const { refreshConversations, notificationRevision } = useChat();

  const [cached] = useState(() => readFeed('home'));
  const [user, setUser] = useState(getCachedUser);
  const [categories, setCategories] = useState(cached?.categories ?? []);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeMode, setActiveMode] = useState('Buy'); // 'Buy', 'Rent', 'Vehicles', 'Equipment'
  const [marketplaceProducts, setMarketplaceProducts] = useState(cached?.featuredMarketplace ?? []);
  const [rentalsList, setRentalsList] = useState(cached?.featuredRentals ?? []);
  const [marketplaceError, setMarketplaceError] = useState('');
  const [rentalsError, setRentalsError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [unreadCount, setUnreadCount] = useState(null);
  const productsSaved = useFavorites(getProductFavoriteIds, marketplaceService.setFavorite);
  const rentalsSaved = useFavorites(getRentalFavoriteIds, setRentalFavorite);

  const loadVersion = useRef(0);
  const loadData = useCallback(async (isRefresh = false) => {
    const version = ++loadVersion.current;
    const session = getFeedCache();
    // A restored session may still be reading secure storage when Home mounts.
    const cached = getCachedUser();
    if (cached) {
      setUser(current => current?.id === cached.id ? current : cached);
    } else {
      authService.getStoredUser().then(saved => {
        if (saved && version === loadVersion.current) setUser(current => current ?? saved);
      }).catch(error => console.warn('Could not restore Home profile:', error.message));
    }
    if (isRefresh) setRefreshing(true);
    else setLoading(true);

    try {
      const feed = await homeService.getHomeFeed({ limit: 10 });
      if (version !== loadVersion.current) return;

      if (feed?.featuredMarketplace && feed?.featuredRentals) {
        const { featuredMarketplace, featuredRentals, categories } = feed;
        saveFeed(session, 'home', { featuredMarketplace, featuredRentals, categories });
      }
      if (Array.isArray(feed?.categories)) {
        setCategories(feed.categories);
      } else {
        homeService.getCategories().then(rows => {
          if (version === loadVersion.current) setCategories(rows);
        });
      }
      const marketplaceRequest = Array.isArray(feed?.featuredMarketplace)
        ? Promise.resolve(feed.featuredMarketplace)
        : homeService.getFeaturedProducts(10);
      const rentalsRequest = Array.isArray(feed?.featuredRentals)
        ? Promise.resolve(feed.featuredRentals)
        : homeService.getFeaturedRentals(10);
      const userRequest = feed?.userSummary
        ? Promise.resolve(feed.userSummary)
        : authService.getCurrentUser().then(
            (currentUser) => currentUser || authService.getStoredUser()
          );
      const current = () => version === loadVersion.current;
      await Promise.all([
        marketplaceRequest.then(products => {
          if (!current()) return;
          setMarketplaceProducts(products);
          setMarketplaceError('');
        }).catch(() => {
          if (current()) setMarketplaceError('Could not load marketplace products. Pull down to retry.');
        }),
        rentalsRequest.then(rentals => {
          if (!current()) return;
          setRentalsList(rentals);
          setRentalsError('');
        }).catch(() => {
          if (current()) setRentalsError('Could not load rentals. Pull down to retry.');
        }),
        userRequest.then(summary => {
          if (!current() || !summary) return;
          setUser(summary);
          if (typeof summary.unreadNotifications === 'number') {
            setUnreadCount(summary.unreadNotifications);
          }
        }).catch(error => console.warn('Failed to load Home profile summary:', error.message)),
      ]);
    } catch (err) {
      console.log('Error loading HomeScreen data:', err.message);
    } finally {
      if (version === loadVersion.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadData();
      refreshConversations().catch((error) => {
        console.warn('Could not connect to realtime chat:', error.message);
      });
    }, [loadData, refreshConversations])
  );

  useEffect(() => {
    if (!notificationRevision) return;
    homeService.getNotificationCount()
      .then((summary) => {
        setUnreadCount(summary.unreadNotifications);
      })
      .catch((error) => {
        console.warn('Could not refresh notification count:', error.message);
      });
  }, [notificationRevision]);

  const handleSearchSubmit = () => {
    if (searchQuery.trim()) {
      router.push({
        pathname: '/marketplace',
        params: { search: searchQuery.trim() },
      });
    }
  };

  const handleModePress = (mode) => {
    setActiveMode(mode);
    if (mode === 'Rent') {
      router.push('/rentals');
    } else if (mode === 'Vehicles') {
      router.push('/rentals');
    } else if (mode === 'Equipment') {
      router.push('/rentals');
    } else if (mode === 'Buy') {
      router.push('/marketplace');
    }
  };

  const handleCategoryPress = (category) => {
    if (category.type === 'RENTAL') {
      router.push('/rentals');
    } else {
      router.push({
        pathname: '/marketplace',
        params: { category: category.name },
      });
    }
  };

  const isProvider = user?.isProvider ??
    (['PROVIDER', 'ADMIN'].includes(user?.role) || Boolean(user?.providerProfile));
  const displayName = user?.fullName?.trim() ||
    (isProvider && user?.providerProfile?.displayName?.trim()) ||
    user?.userProfile?.fullName?.trim() || user?.name?.trim() || user?.email?.split('@')[0];
  const firstName = displayName?.split(/\s+/)[0];
  const roleLabel = !user ? '' : isProvider ? 'Provider'
    : (user.userType || user.userProfile?.userType) === 'STUDENT' ? 'Student' : 'Buyer';

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <StatusBar style="dark" backgroundColor="#FFFFFF" />

      {/* Main Content Area */}
      <ScrollView
        style={styles.scrollContainer}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => loadData(true)} />
        }
      >
        {/* 1. Header Section */}
        <View style={styles.headerRow}>
          <View style={styles.headerLeft}>
            {!user && loading ? (
              <Skeleton kind="greeting" />
            ) : (
              <>
                <Text style={styles.greetingText}>
                  {firstName ? 'Hi, ' + firstName : 'Hi'} <Text style={styles.waveEmoji}>👋</Text>
                </Text>
                <Text style={styles.roleSubtext}>{roleLabel}</Text>
              </>
            )}
          </View>

          <View style={styles.headerRight}>
            {/* Notification Bell */}
            <TouchableOpacity
              style={styles.bellButton}
              activeOpacity={0.7}
              onPress={() => router.push('/notifications')}
            >
              <Ionicons name="notifications-outline" size={24} color="#0F172A" />
              {unreadCount > 0 ? (
                <View style={styles.notificationBadge}>
                  <Text style={styles.badgeText}>{unreadCount > 9 ? '9+' : unreadCount}</Text>
                </View>
              ) : null}
            </TouchableOpacity>

            {/* Profile Avatar */}
            <TouchableOpacity
              style={styles.avatarButton}
              activeOpacity={0.8}
              onPress={() => router.push('/profile')}
            >
              <HomePhoto item={user} avatar />
            </TouchableOpacity>
          </View>
        </View>

        {/* 2. Search & Filter Bar */}
        <View style={styles.searchBarContainer}>
          <Ionicons name="search-outline" size={20} color="#64748B" style={styles.searchIcon} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search products, rentals..."
            placeholderTextColor="#94A3B8"
            value={searchQuery}
            onChangeText={setSearchQuery}
            onSubmitEditing={handleSearchSubmit}
            returnKeyType="search"
          />
          <TouchableOpacity
            style={styles.filterButton}
            onPress={() => router.push('/marketplace')}
            activeOpacity={0.7}
          >
            <Ionicons name="options-outline" size={20} color="#0F172A" />
          </TouchableOpacity>
        </View>

        {/* 3. Quick Mode Filter Pills */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.modePillsContainer}
        >
          {/* Buy Pill */}
          <TouchableOpacity
            style={[styles.modePill, activeMode === 'Buy' ? styles.modePillActive : styles.modePillInactive]}
            onPress={() => handleModePress('Buy')}
            activeOpacity={0.8}
          >
            <Ionicons
              name="bag-handle"
              size={16}
              color={activeMode === 'Buy' ? '#FFFFFF' : '#0F172A'}
            />
            <Text style={[styles.modePillText, activeMode === 'Buy' && styles.modePillTextActive]}>
              Buy
            </Text>
          </TouchableOpacity>

          {/* Rent Pill */}
          <TouchableOpacity
            style={[styles.modePill, activeMode === 'Rent' ? styles.modePillActive : styles.modePillInactive]}
            onPress={() => handleModePress('Rent')}
            activeOpacity={0.8}
          >
            <Ionicons
              name="key"
              size={16}
              color={activeMode === 'Rent' ? '#FFFFFF' : '#0F172A'}
            />
            <Text style={[styles.modePillText, activeMode === 'Rent' && styles.modePillTextActive]}>
              Rent
            </Text>
          </TouchableOpacity>

          {/* Vehicles Pill */}
          <TouchableOpacity
            style={[styles.modePill, activeMode === 'Vehicles' ? styles.modePillActive : styles.modePillInactive]}
            onPress={() => handleModePress('Vehicles')}
            activeOpacity={0.8}
          >
            <Ionicons
              name="car-sport"
              size={16}
              color={activeMode === 'Vehicles' ? '#FFFFFF' : '#0F172A'}
            />
            <Text style={[styles.modePillText, activeMode === 'Vehicles' && styles.modePillTextActive]}>
              Vehicles
            </Text>
          </TouchableOpacity>

          {/* Equipment Pill */}
          <TouchableOpacity
            style={[styles.modePill, activeMode === 'Equipment' ? styles.modePillActive : styles.modePillInactive]}
            onPress={() => handleModePress('Equipment')}
            activeOpacity={0.8}
          >
            <Ionicons
              name="construct"
              size={16}
              color={activeMode === 'Equipment' ? '#FFFFFF' : '#0F172A'}
            />
            <Text style={[styles.modePillText, activeMode === 'Equipment' && styles.modePillTextActive]}>
              Equipment
            </Text>
          </TouchableOpacity>
        </ScrollView>

        {/* 4. Section: Featured Marketplace */}
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionTitle}>Featured Marketplace</Text>
          <TouchableOpacity onPress={() => router.push('/marketplace')} activeOpacity={0.7}>
            <Text style={styles.seeAllText}>See All</Text>
          </TouchableOpacity>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.horizontalCardsScroll}
        >
          {marketplaceProducts.length > 0 && <Reveal style={{ flexDirection: 'row', gap: 12 }}>{marketplaceProducts.map((product) => {

            const displayPrice =
              typeof product.price === 'string' && product.price.startsWith('Rs.')
                ? product.price
                : typeof product.price === 'string' && product.price.startsWith('LKR')
                ? product.price.replace('LKR', 'Rs.')
                : `Rs. ${Number(product.numericPrice || product.price || 0).toLocaleString()}`;

            return (
              <TouchableOpacity
                key={`market-${product.id}`}
                style={styles.listingCard}
                activeOpacity={0.85}
                onPress={() => router.push({ pathname: '/productDetails', params: { id: product.id } })}
              >
                {/* Image Container with Badges */}
                <View style={styles.cardImageContainer}>
                  <HomePhoto item={product} />

                  {/* Condition Badge */}
                  {product.condition ? (
                    <View style={styles.conditionBadge}>
                      <Text style={styles.conditionBadgeText}>{product.condition}</Text>
                    </View>
                  ) : null}

                  <FavoriteHeart
                    saved={productsSaved.ids.has(String(product.id))}
                    onToggle={() => productsSaved.toggle(product.id)}
                  />
                </View>

                <ListingCardBody item={product} price={displayPrice} />
              </TouchableOpacity>
            );
          })}</Reveal>}
          {!marketplaceProducts.length && (loading ? <Skeleton kind="strip" style={{ width: 530 }} /> :
            marketplaceError ? <Retry message={marketplaceError} onPress={() => loadData()} /> :
            <Text style={styles.emptyListingMessage}>{'No marketplace products available yet.'}</Text>)}
        </ScrollView>

        {/* 5. Section: Available Rentals Near You */}
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionTitle}>Available Rentals Near You</Text>
          <TouchableOpacity onPress={() => router.push('/rentals')} activeOpacity={0.7}>
            <Text style={styles.seeAllText}>See All</Text>
          </TouchableOpacity>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.horizontalCardsScroll}
        >
          {rentalsList.length > 0 && <Reveal style={{ flexDirection: 'row', gap: 12 }}>{rentalsList.map((rental) => {
            const priceLabel = rental.priceFormatted || `Rs. ${Number(rental.rentalPrice || 0).toLocaleString()}/${rental.rentalPeriod || 'day'}`;

            return (
              <TouchableOpacity
                key={`rental-${rental.id}`}
                style={styles.listingCard}
                activeOpacity={0.85}
                onPress={() => router.push({ pathname: '/rentalDetails', params: { id: rental.id } })}
              >
                {/* Image Container */}
                <View style={styles.cardImageContainer}>
                  <HomePhoto item={rental} />
                  {rental.availability ? (
                    <View style={styles.conditionBadge}>
                      <Text style={styles.conditionBadgeText} numberOfLines={1}>{rental.availability}</Text>
                    </View>
                  ) : null}
                  <FavoriteHeart
                    saved={rentalsSaved.ids.has(String(rental.id))}
                    onToggle={() => rentalsSaved.toggle(rental.id)}
                  />
                </View>
                <ListingCardBody item={rental} price={priceLabel} rental />
              </TouchableOpacity>
            );
          })}</Reveal>}
          {!rentalsList.length && (loading ? <Skeleton kind="strip" style={{ width: 530 }} /> :
            rentalsError ? <Retry message={rentalsError} onPress={() => loadData()} /> :
            <Text style={styles.emptyListingMessage}>{'No rentals available right now.'}</Text>)}
        </ScrollView>

        {/* 6. Section: Browse Categories */}
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionTitle}>Browse Categories</Text>
        </View>

        <View style={styles.categoriesGrid}>
          {!categories.length && loading && <Skeleton kind="icons" />}
          {categories.map((cat) => (
            <TouchableOpacity
              key={cat.id}
              style={styles.categoryItem}
              activeOpacity={0.75}
              onPress={() => handleCategoryPress(cat)}
            >
              <View style={styles.categoryIconBg}>
                {cat.slug === 'furniture' ? (
                  <MaterialCommunityIcons name="sofa" size={26} color="#2563EB" />
                ) : (
                  <Ionicons name={CATEGORY_ICONS[cat.slug] || 'pricetag-outline'} size={24} color="#2563EB" />
                )}
              </View>
              <Text style={styles.categoryLabel}>{cat.name}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Extra spacing at the bottom of scroll content so buttons don't overlap */}
        <View style={{ height: 20 }} />
      </ScrollView>

      {/* 7. Action Buttons (ONLY visible if user is a PROVIDER / ADMIN) */}
      {isProvider && (
        <View style={styles.providerActionContainer}>
          <TouchableOpacity
            style={styles.addProductBtn}
            activeOpacity={0.85}
            onPress={() => router.push('/postProduct')}
          >
            <Ionicons name="add" size={20} color="#FFFFFF" />
            <Text style={styles.addProductBtnText}>Add Product</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.addRentalBtn}
            activeOpacity={0.85}
            onPress={() => router.push('/createRental')}
          >
            <Ionicons name="add" size={20} color="#2563EB" />
            <Text style={styles.addRentalBtnText}>Add Rental</Text>
          </TouchableOpacity>
        </View>
      )}

    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  scrollContainer: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  scrollContent: {
    paddingBottom: 15,
  },

  /* Header */
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 12,
    backgroundColor: '#FFFFFF',
  },
  headerLeft: {
    flex: 1,
  },
  greetingText: {
    fontSize: 20,
    fontWeight: '700',
    color: '#0F172A',
  },
  waveEmoji: {
    fontSize: 20,
  },
  roleSubtext: {
    fontSize: 13,
    color: '#64748B',
    fontWeight: '500',
    marginTop: 2,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  bellButton: {
    position: 'relative',
    padding: 6,
  },
  notificationBadge: {
    position: 'absolute',
    top: 3,
    right: 3,
    backgroundColor: '#EF4444',
    width: 17,
    height: 17,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: 'bold',
  },
  avatarButton: {
    borderRadius: 20,
    overflow: 'hidden',
  },
  avatarImage: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#E2E8F0',
  },

  /* Search Bar */
  searchBarContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    marginHorizontal: 16,
    marginTop: 10,
    marginBottom: 12,
    paddingHorizontal: 14,
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  searchIcon: {
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: '#0F172A',
    height: '100%',
  },
  filterButton: {
    padding: 4,
  },

  /* Quick Mode Filter Pills */
  modePillsContainer: {
    paddingHorizontal: 16,
    paddingBottom: 16,
    gap: 10,
  },
  modePill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 9,
    paddingHorizontal: 16,
    borderRadius: 22,
    gap: 6,
  },
  modePillActive: {
    backgroundColor: '#2563EB',
  },
  modePillInactive: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  modePillText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#0F172A',
  },
  modePillTextActive: {
    color: '#FFFFFF',
  },

  /* Section Headers */
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    marginTop: 12,
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
  },
  seeAllText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#2563EB',
  },

  /* Horizontal Cards Scroll */
  horizontalCardsScroll: {
    paddingHorizontal: 16,
    paddingBottom: 8,
    gap: 12,
  },
  emptyListingMessage: {
    color: '#64748B',
    fontSize: 14,
    paddingHorizontal: 16,
    paddingVertical: 20,
  },

  /* Marketplace Cards */
  listingCard: {
    width: 172,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#F1F5F9',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 2,
  },
  photoContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoFallback: { color: '#64748B', fontSize: 12, marginTop: 4 },
  cardImageContainer: {
    width: '100%',
    height: 125,
    position: 'relative',
    backgroundColor: '#F1F5F9',
  },
  conditionBadge: {
    maxWidth: '68%',
    position: 'absolute',
    top: 8,
    left: 8,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 2,
  },
  conditionBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#0F172A',
  },
  cardBody: {
    padding: 10,
  },
  productTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#0F172A',
    marginBottom: 4,
  },
  productPrice: {
    fontSize: 15,
    fontWeight: '700',
    color: '#2563EB',
    marginBottom: 4,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },
  locationText: {
    fontSize: 11,
    color: '#64748B',
    flex: 1,
  },
  providerPillRow: {
    justifyContent: 'space-between',
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 2,
  },
  purpleBadgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#8B5CF6',
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 6,
  },

  rentalPrice: { color: '#047857' },
  externalBadge: { backgroundColor: '#0284C7' },
  ratingStarsRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  ratingNumberText: {
    flexShrink: 1,
    fontSize: 11,
    fontWeight: '700',
    color: '#0F172A',
    marginLeft: 3,
  },

  /* Categories Grid */
  categoriesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 12,
    marginTop: 4,
  },
  categoryItem: {
    width: '25%',
    alignItems: 'center',
    marginBottom: 16,
    paddingHorizontal: 4,
  },
  categoryIconBg: {
    width: 54,
    height: 54,
    borderRadius: 14,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  categoryLabel: {
    fontSize: 11,
    fontWeight: '500',
    color: '#0F172A',
    textAlign: 'center',
  },

  /* Provider Action Buttons (Add Product & Add Rental) */
  providerActionContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    gap: 12,
  },
  addProductBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#2563EB',
    height: 46,
    borderRadius: 10,
    gap: 6,
    shadowColor: '#2563EB',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 2,
  },
  addProductBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  addRentalBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    height: 46,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#2563EB',
    gap: 6,
  },
  addRentalBtnText: {
    color: '#2563EB',
    fontSize: 14,
    fontWeight: '700',
  },
});

