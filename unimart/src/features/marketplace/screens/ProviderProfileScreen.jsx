import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Linking from 'expo-linking';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import ProductCard from '../components/ProductCard';
import providerService from '../../../services/providerService';
import ReviewActions, { useEditableReviews } from '../components/ReviewActions';
import BottomNav from '../../../components/BottomNav';
import { useChat } from '../../chat/ChatContext';

function renderStars(rating, size = 16) {
  const score = Number(rating) || 0;
  const fullStars = Math.floor(score);
  const hasHalfStar = score - fullStars >= 0.25 && score - fullStars < 0.75;

  return (
    <View style={styles.starsRow}>
      {[1, 2, 3, 4, 5].map((star) => {
        const iconName =
          star <= fullStars ? 'star' : star === fullStars + 1 && hasHalfStar ? 'star-half' : 'star-outline';
        return <Ionicons key={star} name={iconName} size={size} color="#F59E0B" />;
      })}
    </View>
  );
}

function formatDate(value, options = { month: 'short', year: 'numeric' }) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('en-US', options);
}

function formatRentalPeriod(period) {
  const normalized = String(period || 'DAILY').toLowerCase();
  if (normalized === 'hourly') return 'hr';
  if (normalized === 'weekly') return 'wk';
  if (normalized === 'monthly') return 'mo';
  return 'day';
}

export default function ProviderProfileScreen() {
  const router = useRouter();
  const { id, productId } = useLocalSearchParams();
  const fromProductDetails = Boolean(productId);
  const { createMarketplaceConversation, createOrGetConversation } = useChat();
  const [provider, setProvider] = useState(null);
  const [products, setProducts] = useState([]);
  const [rentals, setRentals] = useState([]);
  const [activeTab, setActiveTab] = useState('listings'); // 'listings' | 'rentals' | 'reviews'
  const [loading, setLoading] = useState(true);
  const [startingChat, setStartingChat] = useState(false);
  const [error, setError] = useState('');

  const loadProfile = useCallback(async () => {
    if (!id) {
      setError('Provider profile was not found.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError('');
    try {
      const result = await providerService.getPublicProfile(id);
      setProvider(result.provider);
      setProducts(Array.isArray(result.products) ? result.products : []);
      setRentals(Array.isArray(result.rentals) ? result.rentals : []);
    } catch (loadError) {
      setError(loadError.message || 'Could not load this provider profile.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      loadProfile();
    }, [loadProfile])
  );

  const isExternalProvider = provider?.providerType === 'EXTERNAL_PROVIDER';
  const isVerified = provider?.verificationStatus === 'VERIFIED';
  const editable = useEditableReviews(provider?.reviews);
  const reviews = provider?.reviews || [];
  const rating = Number(provider?.rating) || 0;
  const totalReviews = provider?.totalReviews ?? reviews.length;
  const listingsCount = products.length;
  const rentalsCount = rentals.length;
  const bookingsCount = provider?.bookingsCount ?? 0;

  const handleShare = async () => {
    try {
      const profileUrl = Linking.createURL('/providerProfile', {
        queryParams: { id: String(provider?.id || id) },
      });
      await Share.share({
        message: `Check out ${provider?.fullName || provider?.displayName || 'this provider'} on UniMart: ${profileUrl}`,
      });
    } catch {
      // User dismissed share sheet
    }
  };

  const handleChat = async () => {
    if (startingChat || !provider) return;
    setStartingChat(true);
    try {
      let conversationId;
      if (productId) {
        conversationId = await createMarketplaceConversation(productId);
      } else if (products[0]?.numericId || products[0]?.id) {
        conversationId = await createMarketplaceConversation(products[0].numericId || products[0].id);
      } else if (provider.userId) {
        const convo = await createOrGetConversation({
          participantId: provider.userId,
          participantName: provider.fullName || provider.displayName,
        });
        conversationId = convo?.id;
      }
      if (conversationId) {
        router.push({ pathname: '/chat/[id]', params: { id: conversationId } });
      } else {
        Alert.alert('Chat unavailable', 'Start a chat from one of this provider’s listings.');
      }
    } catch (chatError) {
      Alert.alert(
        chatError.status === 401 || chatError.message?.toLowerCase().includes('sign in')
          ? 'Sign in required'
          : 'Chat unavailable',
        chatError.message || 'Could not start a conversation with this provider.'
      );
    } finally {
      setStartingChat(false);
    }
  };

  const handleReport = () => {
    if (productId) {
      router.push({
        pathname: '/productDetails',
        params: { id: String(productId), openReport: 'true' },
      });
      return;
    }
    Alert.alert(
      'Report Provider',
      'To report a specific listing or behaviour, please use the Report button on the listing page.'
    );
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      {/* Top Bar */}
      <View style={styles.header}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={() => router.back()}
          style={styles.headerIconBtn}
        >
          <Ionicons name="arrow-back" size={23} color="#0F172A" />
        </TouchableOpacity>

        <View style={styles.headerRight}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Share provider profile"
            onPress={handleShare}
            style={styles.headerIconBtn}
          >
            <Ionicons name="share-social-outline" size={21} color="#0F172A" />
          </TouchableOpacity>
          {!fromProductDetails && (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="More options"
              onPress={handleReport}
              style={styles.headerIconBtn}
            >
              <Ionicons name="ellipsis-horizontal" size={21} color="#0F172A" />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {loading ? (
        <View style={styles.centerContent}>
          <ActivityIndicator size="large" color="#2563EB" />
        </View>
      ) : error ? (
        <View style={styles.centerContent}>
          <Text style={styles.errorTitle}>Could not load provider</Text>
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity style={styles.retryButton} onPress={loadProfile}>
            <Text style={styles.retryText}>Try again</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          {/* Profile Identity Section */}
          <View style={styles.identitySection}>
            <View style={styles.avatarWrapper}>
              {provider?.avatarUrl ? (
                <Image source={{ uri: provider.avatarUrl }} style={styles.avatar} />
              ) : (
                <View style={[styles.avatar, styles.avatarFallback]}>
                  <Ionicons name="person" size={36} color="#64748B" />
                </View>
              )}

              {isVerified && (
                <View
                  style={[
                    styles.avatarBadgeCircle,
                    { backgroundColor: isExternalProvider ? '#00A8C6' : '#8B5CF6' },
                  ]}
                >
                  <Ionicons
                    name={isExternalProvider ? 'earth' : 'school'}
                    size={13}
                    color="#FFFFFF"
                  />
                </View>
              )}
            </View>

            <Text style={styles.providerName}>
              {provider?.fullName || provider?.displayName}
            </Text>

            {/* Our Exact UniMart Badges */}
            {isVerified ? (
              <View style={styles.badgesRow}>
                <View
                  style={[
                    styles.typePill,
                    { backgroundColor: isExternalProvider ? '#00A8C6' : '#8B5CF6' },
                  ]}
                >
                  <Ionicons
                    name={isExternalProvider ? 'earth' : 'school'}
                    size={13}
                    color="#FFFFFF"
                    style={{ marginRight: 5 }}
                  />
                  <Text style={styles.badgePillText}>
                    {isExternalProvider ? 'External' : 'Student'}
                  </Text>
                </View>

                <View style={styles.verifiedPill}>
                  <Ionicons
                    name="checkmark-circle"
                    size={13}
                    color="#FFFFFF"
                    style={{ marginRight: 5 }}
                  />
                  <Text style={styles.badgePillText}>Verified</Text>
                </View>
              </View>
            ) : (
              <View style={styles.notVerifiedPill}>
                <Ionicons name="shield" size={13} color="#475569" style={{ marginRight: 5 }} />
                <Text style={styles.notVerifiedText}>Not verified</Text>
              </View>
            )}

            {/* Rating Summary */}
            <View style={styles.ratingLine}>
              {renderStars(rating, 16)}
              <Text style={styles.ratingLineText}>
                {rating.toFixed(1)} ({totalReviews} {totalReviews === 1 ? 'review' : 'reviews'})
              </Text>
            </View>

            {/* Member Since */}
            <Text style={styles.memberSinceText}>
              Member since {formatDate(provider?.createdAt) || 'Unknown'}
            </Text>

            {/* Bio / Description */}
            {provider?.description ? (
              <Text style={styles.bioText}>{provider.description}</Text>
            ) : null}

            {/* Chat + Report Buttons */}
            {!fromProductDetails && (
              <View style={styles.actionRow}>
                <TouchableOpacity
                  style={styles.chatButton}
                  onPress={handleChat}
                  disabled={startingChat}
                  activeOpacity={0.85}
                >
                  {startingChat ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <>
                      <Ionicons name="chatbubble-outline" size={18} color="#FFFFFF" style={{ marginRight: 8 }} />
                      <Text style={styles.chatButtonText}>Chat</Text>
                    </>
                  )}
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.reportButton}
                  onPress={handleReport}
                  activeOpacity={0.8}
                  accessibilityLabel="Report provider"
                >
                  <Ionicons name="flag-outline" size={19} color="#2563EB" />
                </TouchableOpacity>
              </View>
            )}
          </View>

          {/* 3-Column Stats Bar */}
          {!fromProductDetails && (
            <View style={styles.statsBar}>
              <View style={styles.statCol}>
                <Text style={styles.statNumber}>{listingsCount}</Text>
                <Text style={styles.statLabel}>Listings</Text>
              </View>
              <View style={styles.statDivider} />
              <View style={styles.statCol}>
                <Text style={styles.statNumber}>{bookingsCount}</Text>
                <Text style={styles.statLabel}>Bookings</Text>
              </View>
              <View style={styles.statDivider} />
              <View style={styles.statCol}>
                <View style={styles.ratingStatRow}>
                  <Text style={styles.statNumber}>{rating.toFixed(1)}</Text>
                  <Ionicons name="star" size={15} color="#0F172A" style={{ marginLeft: 3 }} />
                </View>
                <Text style={styles.statLabel}>Rating</Text>
              </View>
            </View>
          )}

          {/* 3 Tabs: Listings | Rentals | Reviews */}
          <View style={styles.tabsBar}>
            <TouchableOpacity
              style={[styles.tabItem, activeTab === 'listings' && styles.tabItemActive]}
              onPress={() => setActiveTab('listings')}
            >
              <Text style={[styles.tabText, activeTab === 'listings' && styles.tabTextActive]}>
                Listings ({listingsCount})
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.tabItem, activeTab === 'rentals' && styles.tabItemActive]}
              onPress={() => setActiveTab('rentals')}
            >
              <Text style={[styles.tabText, activeTab === 'rentals' && styles.tabTextActive]}>
                Rentals ({rentalsCount})
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.tabItem, activeTab === 'reviews' && styles.tabItemActive]}
              onPress={() => setActiveTab('reviews')}
            >
              <Text style={[styles.tabText, activeTab === 'reviews' && styles.tabTextActive]}>
                Reviews ({reviews.length})
              </Text>
            </TouchableOpacity>
          </View>

          {/* Tab Body */}
          <View style={styles.tabBody}>
            {activeTab === 'listings' && (
              products.length > 0 ? (
                <View style={styles.productsGrid}>
                  {products.map((item) => (
                    <ProductCard key={item.id} item={item} showFavorite={false} />
                  ))}
                </View>
              ) : (
                <Text style={styles.emptyText}>No marketplace listings yet.</Text>
              )
            )}

            {activeTab === 'rentals' && (
              rentals.length > 0 ? (
                <View style={styles.productsGrid}>
                  {rentals.map((rental) => (
                    <TouchableOpacity
                      key={rental.id}
                      style={styles.rentalCard}
                      activeOpacity={0.85}
                      onPress={() =>
                        router.push({
                          pathname: '/rentalDetails',
                          params: { id: String(rental.id) },
                        })
                      }
                    >
                      <View style={styles.rentalImageBox}>
                        {rental.imageUrl ? (
                          <Image source={{ uri: rental.imageUrl }} style={styles.rentalImage} />
                        ) : (
                          <View style={[styles.rentalImage, styles.avatarFallback]}>
                            <Ionicons name="car-outline" size={28} color="#94A3B8" />
                          </View>
                        )}
                        {rental.condition ? (
                          <View style={styles.conditionBadge}>
                            <Text style={styles.conditionBadgeText}>{rental.condition}</Text>
                          </View>
                        ) : null}
                      </View>
                      <View style={styles.rentalCardBody}>
                        <Text style={styles.rentalTitle} numberOfLines={2}>
                          {rental.title}
                        </Text>
                        <Text style={styles.rentalPrice}>
                          Rs. {Number(rental.rentalPrice || 0).toLocaleString()} / {formatRentalPeriod(rental.rentalPeriod)}
                        </Text>
                      </View>
                    </TouchableOpacity>
                  ))}
                </View>
              ) : (
                <Text style={styles.emptyText}>No rental listings yet.</Text>
              )
            )}

            {activeTab === 'reviews' && (
              reviews.length > 0 ? (
                <View style={styles.reviewsList}>
                  {reviews.map((review) => (
                    <View key={review.id} style={styles.reviewCard}>
                      <View style={styles.reviewerRow}>
                        {review.reviewerAvatar ? (
                          <Image source={{ uri: review.reviewerAvatar }} style={styles.reviewerAvatar} />
                        ) : (
                          <View style={[styles.reviewerAvatar, styles.reviewerFallback]}>
                            <Text style={styles.reviewerInitial}>
                              {review.reviewerName?.charAt(0)?.toUpperCase() || 'U'}
                            </Text>
                          </View>
                        )}
                        <View style={styles.reviewerInfo}>
                          <Text style={styles.reviewerName}>{review.reviewerName}</Text>
                          <View style={styles.reviewRatingRow}>
                            {renderStars(review.rating, 13)}
                            <Text style={styles.reviewDate}>
                              {formatDate(review.createdAt, {
                                month: 'short',
                                day: 'numeric',
                                year: 'numeric',
                              })}
                            </Text>
                          </View>
                        </View>
                      </View>
                      <Text style={styles.reviewComment}>
                        {review.comment || 'No written review.'}
                      </Text>
                      {editable[review.id] && <ReviewActions review={review} onChanged={loadProfile} />}
                    </View>
                  ))}
                </View>
              ) : (
                <Text style={styles.emptyText}>This provider has not received any reviews yet.</Text>
              )
            )}
          </View>
        </ScrollView>
      )}
      {fromProductDetails && <BottomNav activeTab="marketplace" />}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#FFFFFF' },
  header: {
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    backgroundColor: '#FFFFFF',
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  headerIconBtn: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    paddingBottom: 32,
  },
  identitySection: {
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 4,
    paddingBottom: 18,
  },
  avatarWrapper: {
    position: 'relative',
    marginBottom: 12,
  },
  avatar: {
    width: 88,
    height: 88,
    borderRadius: 44,
  },
  avatarFallback: {
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarBadgeCircle: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2.5,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  providerName: {
    fontSize: 22,
    fontWeight: '800',
    color: '#0F172A',
    textAlign: 'center',
    marginBottom: 8,
  },
  badgesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 10,
  },
  typePill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
  },
  verifiedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#10B981',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
  },
  badgePillText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '700',
  },
  notVerifiedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    marginBottom: 10,
  },
  notVerifiedText: {
    color: '#475569',
    fontSize: 12.5,
    fontWeight: '600',
  },
  ratingLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6,
  },
  starsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  ratingLineText: {
    fontSize: 13.5,
    color: '#334155',
    fontWeight: '600',
  },
  memberSinceText: {
    fontSize: 12.5,
    color: '#64748B',
    marginBottom: 10,
  },
  bioText: {
    fontSize: 13.5,
    color: '#475569',
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 14,
    paddingHorizontal: 8,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    width: '100%',
    marginTop: 4,
  },
  chatButton: {
    flex: 1,
    height: 46,
    borderRadius: 10,
    backgroundColor: '#2563EB',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  chatButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  reportButton: {
    width: 52,
    height: 46,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  statsBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: '#E2E8F0',
    paddingVertical: 14,
    backgroundColor: '#FFFFFF',
  },
  statCol: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statDivider: {
    width: 1,
    height: 30,
    backgroundColor: '#E2E8F0',
  },
  statNumber: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
  },
  ratingStatRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  statLabel: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  tabsBar: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 13,
    borderBottomWidth: 2.5,
    borderBottomColor: 'transparent',
  },
  tabItemActive: {
    borderBottomColor: '#2563EB',
  },
  tabText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#64748B',
  },
  tabTextActive: {
    color: '#2563EB',
    fontWeight: '700',
  },
  tabBody: {
    padding: 16,
    backgroundColor: '#F8FAFC',
    minHeight: 240,
  },
  productsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 12,
  },
  rentalCard: {
    width: '48%',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    overflow: 'hidden',
  },
  rentalImageBox: {
    position: 'relative',
    width: '100%',
    height: 125,
    backgroundColor: '#F1F5F9',
  },
  rentalImage: {
    width: '100%',
    height: '100%',
  },
  conditionBadge: {
    position: 'absolute',
    top: 8,
    left: 8,
    backgroundColor: 'rgba(255,255,255,0.92)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  conditionBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0F172A',
  },
  rentalCardBody: {
    padding: 10,
  },
  rentalTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 4,
  },
  rentalPrice: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#2563EB',
  },
  reviewsList: {
    gap: 10,
  },
  reviewCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 8,
  },
  reviewerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  reviewerAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
  },
  reviewerFallback: {
    backgroundColor: '#DBEAFE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  reviewerInitial: {
    color: '#1D4ED8',
    fontWeight: '700',
  },
  reviewerInfo: {
    flex: 1,
  },
  reviewerName: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  reviewRatingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  reviewDate: {
    fontSize: 12,
    color: '#64748B',
  },
  reviewComment: {
    fontSize: 13.5,
    color: '#334155',
    lineHeight: 19,
  },
  emptyText: {
    fontSize: 14,
    color: '#64748B',
    textAlign: 'center',
    paddingVertical: 28,
  },
  centerContent: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  errorTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 6,
  },
  errorText: {
    fontSize: 14,
    color: '#64748B',
    textAlign: 'center',
    marginBottom: 14,
  },
  retryButton: {
    backgroundColor: '#2563EB',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 10,
  },
  retryText: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
});
