import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  FlatList,
  Image,
  Alert,
  Modal,
  ActivityIndicator,
  RefreshControl,
  TextInput,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useRouter, useFocusEffect, useLocalSearchParams } from 'expo-router';
import BottomNav from '../../../components/BottomNav';
import marketplaceService from '../../../services/marketplaceService';
import marketplaceDraftService from '../../../services/marketplaceDraftService';

function isReported(product) {
  return product.status === 'reported' || product.hasPendingReport;
}

function formatListingDate(value) {
  if (!value) return 'Date unavailable';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'Date unavailable'
    : date.toLocaleDateString();
}

export default function MyListingsScreen() {
  const router = useRouter();

  const { tab } = useLocalSearchParams();
  const [activeTab, setActiveTab] = useState(tab === 'suspended' ? 'suspended' : 'active');
  const [refreshing, setRefreshing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [listingsError, setListingsError] = useState('');
  const [draftsError, setDraftsError] = useState('');
  const [soldModalProductId, setSoldModalProductId] = useState(null);
  const [buyerCandidates, setBuyerCandidates] = useState([]);
  const [buyerSearchQuery, setBuyerSearchQuery] = useState('');
  const [loadingBuyers, setLoadingBuyers] = useState(false);
  const [markingSold, setMarkingSold] = useState(false);

  const [myProducts, setMyProducts] = useState([]);
  const [myDrafts, setMyDrafts] = useState([]);
  const normalizedBuyerSearch = buyerSearchQuery.trim().toLocaleLowerCase();
  const filteredBuyerCandidates = buyerCandidates.filter((candidate) =>
    [candidate.name, candidate.email].some((value) =>
      value?.toLocaleLowerCase().includes(normalizedBuyerSearch)
    )
  );

  const loadListings = useCallback(async (isRefresh = false) => {
    try {
      setListingsError('');
      setLoading(true);
      if (isRefresh) setRefreshing(true);
      const data = await marketplaceService.getMyListings();
      setMyProducts(data);
    } catch (e) {
      console.error('Failed to load my listings:', e.message);
      setMyProducts([]);
      setListingsError(e.message || 'Could not load your listings.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  const loadDrafts = useCallback(async () => {
    try {
      setDraftsError('');
      setMyDrafts(await marketplaceDraftService.getDrafts());
    } catch (error) {
      console.error('Failed to load product drafts:', error.message);
      setMyDrafts([]);
      setDraftsError(error.message || 'Could not load your drafts.');
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadListings();
      loadDrafts();
    }, [loadDrafts, loadListings])
  );

  const activeCount = myProducts.filter((p) => p.status === 'active').length;
  const soldCount = myProducts.filter((p) => p.status === 'sold').length;
  const suspendedCount = myProducts.filter((p) => ['deactivated', 'pending_review'].includes(p.status)).length;
  const reportedCount = myProducts.filter(isReported).length;
  const draftsCount = myDrafts.length;
  const totalViews = myProducts.reduce(
    (total, product) => total + (Number(product.viewsCount) || 0),
    0
  );
  const statsReady = !loading && !listingsError;
  const displayedCount = (count) => (statsReady ? count : '—');
  const activeError = activeTab === 'drafts' ? draftsError : listingsError;

  const displayedListings = myProducts.filter((item) => {
    if (activeTab === 'active') return item.status === 'active';
    if (activeTab === 'sold') return item.status === 'sold';
    if (activeTab === 'suspended') return ['deactivated', 'pending_review'].includes(item.status);
    if (activeTab === 'reported') return isReported(item);
    return false;
  });
  const draftListings = myDrafts.map((draft) => {
    const numericPrice = Number(draft.price);
    return {
      ...draft,
      status: 'draft',
      images: Array.isArray(draft.photos) ? draft.photos : [],
      category: draft.category || 'Uncategorized',
      condition: draft.condition || 'Draft',
      price:
        Number.isFinite(numericPrice) && numericPrice > 0
          ? `LKR ${numericPrice.toLocaleString()}`
          : null,
      viewsCount: 0,
      inquiriesCount: 0,
      createdAt: draft.updatedAt,
    };
  });
  const listingsForActiveTab = activeTab === 'drafts' ? draftListings : displayedListings;

  const handleMarkAsSold = async (id) => {
    setSoldModalProductId(id);
    setLoadingBuyers(true);
    setBuyerSearchQuery('');
    try {
      const candidates = await marketplaceService.getBuyerCandidates(id);
      setBuyerCandidates(candidates);
    } catch {
      setBuyerCandidates([]);
    } finally {
      setLoadingBuyers(false);
    }
  };

  const confirmMarkAsSold = async (buyerId = null) => {
    const id = soldModalProductId;
    if (!id) return;

    setMarkingSold(true);
    try {
      await marketplaceService.updateProductStatus(id, 'sold', buyerId);
      await loadListings();
    } catch (err) {
      console.error('Backend mark as sold update failed:', err.message);
      Alert.alert('Update failed', err.message || 'Could not mark this listing as sold.');
      await loadListings();
    } finally {
      setMarkingSold(false);
      setSoldModalProductId(null);
      setBuyerCandidates([]);
    }
  };

  const handleDeleteListing = (id, title) => {
    Alert.alert(
      'Delete Listing',
      `Are you sure you want to remove "${title}"? This action cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await marketplaceService.deleteProduct(id);
              await loadListings();
            } catch (err) {
              console.error('Backend delete listing failed:', err.message);
              Alert.alert('Delete failed', err.message || 'Could not delete this listing.');
              await loadListings();
            }
          },
        },
      ]
    );
  };

  const handleDeleteDraft = (id, title) => {
    Alert.alert(
      'Delete Draft',
      `Are you sure you want to delete "${title || 'Untitled draft'}"?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await marketplaceDraftService.deleteDraft(id);
              setMyDrafts((drafts) => drafts.filter((draft) => draft.id !== id));
            } catch (error) {
              Alert.alert('Delete failed', error.message || 'Could not delete this draft.');
            }
          },
        },
      ]
    );
  };

  const resumeDraft = (id) => {
    router.push({ pathname: '/postProduct', params: { draftId: id } });
  };

  const publishAgain = (id) => {
    router.push({
      pathname: '/postProduct',
      params: { copyFromProductId: String(id) },
    });
  };

  const renderListingCard = ({ item }) => {
    const isSold = item.status === 'sold';
    const isDraft = item.status === 'draft';
    const isRestricted = ['deactivated', 'pending_review', 'reported'].includes(item.status);
    const restrictionLabel = item.status === 'reported' ? 'REPORTED'
      : item.status === 'pending_review' ? 'PENDING' : 'SUSPENDED';

    return (
      <TouchableOpacity
        style={[
          styles.listingCard,
          isDraft && styles.listingCardDraft,
        ]}
        onPress={() =>
          isDraft
            ? resumeDraft(item.id)
            : router.push({
                pathname: '/productDetails',
                params: { id: item.id },
              })
        }
        activeOpacity={0.85}
      >
        {/* Left: Thumbnail with status badge */}
        <View style={styles.thumbnailContainer}>
          <Image
            source={{
              uri:
                item.images && item.images.length > 0
                  ? item.images[0]
                  : 'https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?w=800&q=80',
            }}
            style={styles.thumbnail}
            resizeMode="cover"
          />
          {isSold ? (
            <View style={styles.soldBadge}>
              <Text style={styles.soldBadgeText}>SOLD</Text>
            </View>
          ) : isRestricted ? (
            <View style={styles.suspendedBadge}>
              <Text style={styles.suspendedBadgeText}>{restrictionLabel}</Text>
            </View>
          ) : isDraft ? (
            <View style={styles.draftBadge}>
              <Text style={styles.draftBadgeText}>DRAFT</Text>
            </View>
          ) : (
            <View style={styles.conditionBadge}>
              <Text style={styles.conditionBadgeText}>{item.condition}</Text>
            </View>
          )}
        </View>

        {/* Right: Info and Actions */}
        <View style={styles.cardInfo}>
          <View style={styles.cardHeaderRow}>
            <Text style={styles.cardCategory}>{item.category}</Text>
            <Text style={styles.cardDate}>{formatListingDate(item.createdAt)}</Text>
          </View>

          <Text style={styles.cardTitle} numberOfLines={1}>
            {item.title || 'Untitled draft'}
          </Text>

          {item.hasPendingReport && activeTab === 'reported' && (
            <Text style={styles.pendingReportBadge}>Pending approval</Text>
          )}

          <Text style={styles.cardPrice}>{item.price || 'Price not set'}</Text>

          {/* Stats row (views & inquiries) */}
          {!isDraft && (
            <View style={styles.statsRow}>
              <View style={styles.statItem}>
                <Ionicons name="eye-outline" size={13} color="#64748B" />
                <Text style={styles.statText}>{Number(item.viewsCount) || 0} views</Text>
              </View>
              <View style={styles.statItem}>
                <Ionicons name="chatbubble-ellipses-outline" size={13} color="#64748B" />
                <Text style={styles.statText}>{Number(item.inquiriesCount) || 0} inquiries</Text>
              </View>
            </View>
          )}

          {/* Action Buttons Row */}
          <View style={styles.actionsRow}>
            {isDraft ? (
              <>
                <TouchableOpacity
                  style={styles.actionBtnPrimary}
                  onPress={() => resumeDraft(item.id)}
                  activeOpacity={0.7}
                >
                  <Ionicons name="create-outline" size={14} color="#2563EB" />
                  <Text style={styles.actionBtnPrimaryText}>Continue</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.actionBtnDelete}
                  onPress={() => handleDeleteDraft(item.id, item.title)}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityLabel="Delete draft"
                >
                  <Ionicons name="trash-outline" size={15} color="#EF4444" />
                </TouchableOpacity>
              </>
            ) : isRestricted ? (
              <TouchableOpacity
                style={styles.actionBtnPrimary}
                onPress={() =>
                  router.push({
                    pathname: '/productDetails',
                    params: { id: item.id },
                  })
                }
                activeOpacity={0.7}
              >
                <Ionicons name="open-outline" size={14} color="#2563EB" />
                <Text style={styles.actionBtnPrimaryText}>View</Text>
              </TouchableOpacity>
            ) : (
              <>
                {isSold ? (
                  <TouchableOpacity
                    style={styles.actionBtnSecondary}
                    onPress={() => publishAgain(item.id)}
                    activeOpacity={0.7}
                  >
                    <Ionicons name="refresh-outline" size={14} color="#059669" />
                    <Text style={styles.actionBtnSecondaryText}>Publish Again</Text>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    style={styles.actionBtnSecondary}
                    onPress={() => handleMarkAsSold(item.id)}
                    activeOpacity={0.7}
                  >
                    <Ionicons name="checkmark-done" size={14} color="#059669" />
                    <Text style={styles.actionBtnSecondaryText}>Mark Sold</Text>
                  </TouchableOpacity>
                )}

                <TouchableOpacity
                  style={styles.actionBtnPrimary}
                  onPress={() =>
                    router.push({
                      pathname: '/productDetails',
                      params: { id: item.id },
                    })
                  }
                  activeOpacity={0.7}
                >
                  <Ionicons name="open-outline" size={14} color="#2563EB" />
                  <Text style={styles.actionBtnPrimaryText}>View</Text>
                </TouchableOpacity>

                {item.status === 'active' && (
                  <TouchableOpacity
                    style={styles.actionBtnPrimary}
                    onPress={() => router.push({
                      pathname: '/postProduct',
                      params: { editActiveProductId: item.id },
                    })}
                    accessibilityRole="button"
                    activeOpacity={0.7}
                  >
                    <Ionicons name="create-outline" size={14} color="#2563EB" />
                    <Text style={styles.actionBtnPrimaryText}>Edit</Text>
                  </TouchableOpacity>
                )}

                <TouchableOpacity
                  style={styles.actionBtnDelete}
                  onPress={() => handleDeleteListing(item.id, item.title)}
                  activeOpacity={0.7}
                >
                  <Ionicons name="trash-outline" size={15} color="#EF4444" />
                </TouchableOpacity>
              </>
            )}
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <StatusBar style="dark" />

      {/* --- 1. HEADER --- */}
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => router.back()}
          style={styles.backButton}
          activeOpacity={0.7}
        >
          <Ionicons name="arrow-back" size={24} color="#0F172A" />
        </TouchableOpacity>

        <View style={styles.headerTitleWrap}>
          <Text style={styles.headerTitle}>My Listings</Text>
        </View>

        <View style={styles.headerSpacer} />
      </View>

      {/* --- 2. STATS SUMMARY ROW --- */}
      <View style={styles.summaryBar}>
        <View style={styles.summaryBox}>
          <Text style={styles.summaryValue}>{displayedCount(activeCount)}</Text>
          <Text style={styles.summaryLabel}>Active Items</Text>
        </View>
        <View style={styles.summaryDivider} />
        <View style={styles.summaryBox}>
          <Text style={styles.summaryValue}>{displayedCount(totalViews)}</Text>
          <Text style={styles.summaryLabel}>Total Views</Text>
        </View>
        <View style={styles.summaryDivider} />
        <View style={styles.summaryBox}>
          <Text style={styles.summaryValue}>{displayedCount(soldCount)}</Text>
          <Text style={styles.summaryLabel}>Items Sold</Text>
        </View>
      </View>

      {/* --- 3. FILTER TABS --- */}
      <ScrollView
        style={styles.tabScrollView}
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.tabScrollContent}
      >
        <View style={styles.tabContainer}>
          <TouchableOpacity
            style={[styles.tabButton, activeTab === 'active' && styles.tabButtonActive]}
            onPress={() => setActiveTab('active')}
            activeOpacity={0.7}
          >
            <Text
              style={[styles.tabText, activeTab === 'active' && styles.tabTextActive]}
            >
              Active ({displayedCount(activeCount)})
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.tabButton, activeTab === 'sold' && styles.tabButtonActive]}
            onPress={() => setActiveTab('sold')}
            activeOpacity={0.7}
          >
            <Text
              style={[styles.tabText, activeTab === 'sold' && styles.tabTextActive]}
            >
              Sold ({displayedCount(soldCount)})
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tabButton, activeTab === 'drafts' && styles.tabButtonActive]}
            onPress={() => setActiveTab('drafts')}
            activeOpacity={0.7}
          >
            <Text style={[styles.tabText, activeTab === 'drafts' && styles.tabTextActive]}>
              Drafts ({displayedCount(draftsCount)})
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tabButton, activeTab === 'suspended' && styles.tabButtonActive]}
            onPress={() => setActiveTab('suspended')}
            activeOpacity={0.7}
          >
            <Text style={[styles.tabText, activeTab === 'suspended' && styles.tabTextActive]}>
              Suspended ({displayedCount(suspendedCount)})
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tabButton, activeTab === 'reported' && styles.tabButtonActive]}
            onPress={() => {
              setActiveTab('reported');
              loadListings();
            }}
          >
            <Text style={[styles.tabText, activeTab === 'reported' && styles.tabTextActive]}>
              Reported ({displayedCount(reportedCount)})
            </Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      {/* --- 4. LISTINGS FEED --- */}
      <View style={styles.listContainer}>
        <FlatList
          data={listingsForActiveTab}
          style={styles.list}
          renderItem={renderListingCard}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                loadListings(true);
                loadDrafts();
              }}
              colors={['#2563EB']}
              tintColor="#2563EB"
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              {loading ? (
                <ActivityIndicator size="large" color="#2563EB" />
              ) : (
                <>
                  <View style={styles.emptyIconCircle}>
                    <Ionicons
                      name={activeError ? 'alert-circle-outline' : 'file-tray-outline'}
                      size={36}
                      color="#94A3B8"
                    />
                  </View>
                  <Text style={styles.emptyTitle}>
                    {activeError
                      ? 'Could not load items'
                      : activeTab === 'drafts'
                        ? 'No drafts saved'
                        : activeTab === 'suspended'
                          ? 'No suspended listings'
                          : activeTab === 'reported' ? 'No reported listings' : 'No listings found'}
                  </Text>
                  <Text style={styles.emptySubtitle}>
                    {activeError ||
                      (activeTab === 'active'
                        ? "You don't have any active listings currently. Post an item to start selling on campus."
                        : activeTab === 'sold'
                          ? 'You have not marked any items as sold yet.'
                          : activeTab === 'suspended'
                            ? 'Listings suspended by UniMart administration will appear here. Check your notifications for the reason.'
                            : activeTab === 'reported'
                              ? 'Listings with pending or approved reports will appear here.'
                              : 'Save an unfinished product listing as a draft to continue it later.')}
                  </Text>
                  {activeError ? (
                    <TouchableOpacity
                      style={styles.emptyAddBtn}
                      onPress={() =>
                        activeTab === 'drafts' ? loadDrafts() : loadListings()
                      }
                    >
                      <Text style={styles.emptyAddBtnText}>Try Again</Text>
                    </TouchableOpacity>
                  ) : activeTab === 'active' ? (
                    <TouchableOpacity
                      style={styles.emptyAddBtn}
                      onPress={() => router.push('/postProduct')}
                    >
                      <Ionicons name="add-circle" size={18} color="#FFFFFF" style={{ marginRight: 6 }} />
                      <Text style={styles.emptyAddBtnText}>Post a Product</Text>
                    </TouchableOpacity>
                  ) : null}
                </>
              )}
            </View>
          }
        />

        <TouchableOpacity
          style={styles.fab}
          onPress={() => router.push('/postProduct')}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel="Add a product"
        >
          <Ionicons name="add" size={28} color="#FFFFFF" />
        </TouchableOpacity>
      </View>

      <BottomNav activeTab="marketplace" />

      {/* Select Buyer Modal when marking item as Sold */}
      <Modal
        visible={soldModalProductId !== null}
        transparent
        animationType="fade"
        onRequestClose={() => !markingSold && setSoldModalProductId(null)}
      >
        <View style={styles.buyerModalOverlay}>
          <View style={styles.buyerModalCard}>
            <View style={styles.buyerModalHeader}>
              <Text style={styles.buyerModalTitle}>Who bought this item?</Text>
              <TouchableOpacity
                onPress={() => !markingSold && setSoldModalProductId(null)}
                hitSlop={10}
              >
                <Ionicons name="close" size={22} color="#64748B" />
              </TouchableOpacity>
            </View>
            <Text style={styles.buyerModalSub}>
              Search people who chatted about this listing, then select the actual buyer.
            </Text>

            {loadingBuyers ? (
              <ActivityIndicator size="small" color="#2563EB" style={{ marginVertical: 20 }} />
            ) : (
              <>
                {buyerCandidates.length > 0 && (
                  <TextInput
                    accessibilityLabel="Search listing chat participants"
                    placeholder="Search by name or email"
                    placeholderTextColor="#94A3B8"
                    value={buyerSearchQuery}
                    onChangeText={setBuyerSearchQuery}
                    autoCapitalize="none"
                    style={styles.buyerSearch}
                  />
                )}
                <FlatList
                  data={filteredBuyerCandidates}
                  keyExtractor={(item) => String(item.id)}
                  style={{ maxHeight: 240 }}
                  ListEmptyComponent={
                    <Text style={styles.noBuyersText}>
                      {buyerCandidates.length
                        ? 'No chat participants match your search.'
                        : 'No one has chatted about this listing yet.'}
                    </Text>
                  }
                  renderItem={({ item }) => (
                    <TouchableOpacity
                      style={styles.buyerRow}
                      onPress={() => confirmMarkAsSold(item.id)}
                      disabled={markingSold}
                    >
                      <View style={styles.buyerAvatar}>
                        <Text style={styles.buyerAvatarText}>
                          {item.name ? item.name.charAt(0).toUpperCase() : 'B'}
                        </Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.buyerName}>{item.name}</Text>
                        <Text style={styles.buyerEmail} numberOfLines={1}>
                          {item.email}
                        </Text>
                      </View>
                      <Ionicons name="chevron-forward" size={18} color="#94A3B8" />
                    </TouchableOpacity>
                  )}
                />
              </>
            )}

            <TouchableOpacity
              style={styles.skipBuyerBtn}
              onPress={() => confirmMarkAsSold(null)}
              disabled={markingSold}
            >
              <Text style={styles.skipBuyerText}>
                {markingSold ? 'Updating...' : 'Mark Sold Without Selecting Buyer'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },

  header: {
    height: 58,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderColor: '#E2E8F0',
  },

  backButton: {
    padding: 6,
    marginLeft: -6,
  },

  headerTitleWrap: {
    alignItems: 'center',
  },

  headerTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
  },

  headerSubtitle: {
    fontSize: 11,
    color: '#64748B',
    fontWeight: '500',
  },

  headerPostBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#2563EB',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    gap: 4,
  },

  headerPostBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#FFFFFF',
  },

  // Summary Metrics
  summaryBar: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    paddingVertical: 14,
    marginHorizontal: 16,
    marginTop: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 2,
  },

  summaryBox: {
    flex: 1,
    alignItems: 'center',
  },

  summaryValue: {
    fontSize: 18,
    fontWeight: '700',
    color: '#2563EB',
  },

  summaryLabel: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
    fontWeight: '500',
  },

  summaryDivider: {
    width: 1,
    backgroundColor: '#E2E8F0',
    height: '70%',
    alignSelf: 'center',
  },

  // Tabs
  tabContainer: {
    flexDirection: 'row',
    backgroundColor: '#E2E8F0',
    borderRadius: 10,
    padding: 3,
    alignSelf: 'flex-start',
  },

  tabScrollView: {
    height: 48,
    flexGrow: 0,
    flexShrink: 0,
    marginTop: 14,
    marginBottom: 10,
  },

  tabScrollContent: {
    paddingHorizontal: 16,
    alignItems: 'center',
  },

  tabButton: {
    minWidth: 88,
    paddingHorizontal: 8,
    paddingVertical: 8,
    alignItems: 'center',
    borderRadius: 8,
    flexShrink: 0,
  },

  tabButtonActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 2,
  },

  tabText: {
    fontSize: 13,
    fontWeight: '500',
    color: '#64748B',
  },

  tabTextActive: {
    color: '#2563EB',
    fontWeight: '700',
  },

  // Listing Cards
  listContainer: {
    flex: 1,
    position: 'relative',
  },

  listContent: {
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 96,
    gap: 12,
  },

  list: {
    flex: 1,
  },

  listingCard: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    overflow: 'hidden',
    padding: 10,
    gap: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 2,
  },

  listingCardDraft: {
    borderColor: '#FCD34D',
    backgroundColor: '#FFFEF7',
  },

  thumbnailContainer: {
    width: 95,
    height: 95,
    borderRadius: 8,
    overflow: 'hidden',
    backgroundColor: '#F1F5F9',
    position: 'relative',
  },

  thumbnail: {
    width: '100%',
    height: '100%',
  },

  conditionBadge: {
    position: 'absolute',
    top: 6,
    left: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },

  conditionBadgeText: {
    fontSize: 9,
    fontWeight: '600',
    color: '#0F172A',
  },

  soldBadge: {
    position: 'absolute',
    top: 6,
    left: 6,
    backgroundColor: '#EF4444',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },

  soldBadgeText: {
    fontSize: 9,
    fontWeight: '700',
    color: '#FFFFFF',
  },

  suspendedBadge: {
    position: 'absolute',
    top: 6,
    left: 6,
    backgroundColor: '#B45309',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },

  suspendedBadgeText: {
    fontSize: 8,
    fontWeight: '700',
    color: '#FFFFFF',
  },

  draftBadge: {
    position: 'absolute',
    top: 6,
    left: 6,
    backgroundColor: '#D97706',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },

  draftBadgeText: {
    fontSize: 9,
    fontWeight: '700',
    color: '#FFFFFF',
  },

  cardInfo: {
    flex: 1,
    justifyContent: 'space-between',
  },

  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },

  cardCategory: {
    fontSize: 11,
    color: '#64748B',
    fontWeight: '500',
    textTransform: 'uppercase',
  },

  cardDate: {
    fontSize: 11,
    color: '#94A3B8',
  },

  pendingReportBadge: {
    alignSelf: 'flex-start',
    backgroundColor: '#FEF3C7',
    color: '#92400E',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    marginVertical: 4,
    fontSize: 12,
    fontWeight: '600',
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#0F172A',
    marginTop: 2,
  },

  cardPrice: {
    fontSize: 15,
    fontWeight: '700',
    color: '#2563EB',
    marginTop: 2,
  },

  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 4,
  },

  statItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },

  statText: {
    fontSize: 11,
    color: '#64748B',
  },

  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
    marginTop: 8,
    paddingTop: 6,
    borderTopWidth: 1,
    borderColor: '#F1F5F9',
  },

  actionBtnSecondary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: 5,
    paddingVertical: 4,
    borderRadius: 6,
  },

  actionBtnSecondaryText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#059669',
  },

  actionBtnPrimary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    paddingHorizontal: 5,
    paddingVertical: 4,
    borderRadius: 6,
  },

  actionBtnPrimaryText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#2563EB',
  },

  actionBtnDelete: {
    padding: 4,
  },

  // Empty State
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 50,
    paddingHorizontal: 20,
  },

  emptyIconCircle: {
    width: 70,
    height: 70,
    borderRadius: 35,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },

  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 6,
  },

  emptySubtitle: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 20,
  },

  emptyAddBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#2563EB',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
  },

  emptyAddBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#FFFFFF',
  },

  // FAB
  fab: {
    position: 'absolute',
    bottom: 20,
    right: 16,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#2563EB',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 5,
    elevation: 6,
  },

  buyerModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    padding: 20,
  },
  buyerModalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 18,
  },
  buyerModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  buyerModalTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
  },
  buyerModalSub: {
    fontSize: 13,
    color: '#64748B',
    marginBottom: 14,
    lineHeight: 18,
  },
  buyerSearch: {
    height: 44,
    marginBottom: 8,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    color: '#0F172A',
  },
  noBuyersText: {
    textAlign: 'center',
    color: '#94A3B8',
    paddingVertical: 16,
    fontSize: 13,
  },
  buyerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    gap: 10,
  },
  buyerAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  buyerAvatarText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#2563EB',
  },
  buyerName: {
    fontSize: 14,
    fontWeight: '600',
    color: '#0F172A',
  },
  buyerEmail: {
    fontSize: 12,
    color: '#64748B',
  },
  skipBuyerBtn: {
    marginTop: 14,
    paddingVertical: 11,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
  },
  skipBuyerText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#334155',
  },
});
