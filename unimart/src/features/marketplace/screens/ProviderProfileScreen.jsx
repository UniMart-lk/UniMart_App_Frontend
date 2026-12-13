import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import ProductCard from '../components/ProductCard';
import providerService from '../../../services/providerService';
import BottomNav from '../../../components/BottomNav';

function renderStars(rating, size = 17) {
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

export default function ProviderProfileScreen() {
  const router = useRouter();
  const { id, productId } = useLocalSearchParams();
  const [provider, setProvider] = useState(null);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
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
      setProducts(
        (result.products || []).filter(
          (item) => String(item.numericId || item.id) !== String(productId || '')
        )
      );
    } catch (loadError) {
      setError(loadError.message || 'Could not load this provider profile.');
    } finally {
      setLoading(false);
    }
  }, [id, productId]);

  useFocusEffect(
    useCallback(() => {
      loadProfile();
    }, [loadProfile])
  );

  const isExternalProvider = provider?.providerType === 'EXTERNAL_PROVIDER';
  const reviews = provider?.reviews || [];
  const rating = Number(provider?.rating) || 0;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <View style={styles.header}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={() => router.back()}
          style={styles.backButton}
        >
          <Ionicons name="arrow-back" size={23} color="#0F172A" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Provider profile</Text>
        <View style={styles.headerSpacer} />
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
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <View style={styles.profileCard}>
            <View style={styles.identityRow}>
              {provider?.avatarUrl ? (
                <Image source={{ uri: provider.avatarUrl }} style={styles.avatar} />
              ) : (
                <View style={[styles.avatar, styles.avatarFallback]}>
                  <Ionicons name="person" size={30} color="#64748B" />
                </View>
              )}
              <View style={styles.identityCopy}>
                <Text style={styles.providerName}>{provider?.fullName || provider?.displayName}</Text>
                <View style={styles.badgesRow}>
                  <View
                    style={[
                      styles.typeBadge,
                      isExternalProvider ? styles.externalBadge : styles.studentBadge,
                    ]}
                  >
                    {isExternalProvider ? (
                      <MaterialCommunityIcons name="earth" size={14} color="#FFFFFF" />
                    ) : (
                      <Ionicons name="school" size={14} color="#FFFFFF" />
                    )}
                    <Text style={styles.badgeText}>
                      {isExternalProvider ? 'External Provider' : 'Student Provider'}
                    </Text>
                  </View>
                  {provider?.verificationStatus === 'VERIFIED' ? (
                    <MaterialCommunityIcons name="check-decagram" size={19} color="#059669" />
                  ) : null}
                </View>
              </View>
            </View>

            <View style={styles.ratingSummary}>
              <View>
                <Text style={styles.ratingValue}>{rating.toFixed(1)}</Text>
                {renderStars(rating, 17)}
              </View>
              <View style={styles.ratingCountBox}>
                <Text style={styles.reviewCount}>{provider?.totalReviews || 0}</Text>
                <Text style={styles.ratingCountLabel}>ratings & reviews</Text>
              </View>
            </View>

            <View style={styles.memberSinceRow}>
              <Ionicons name="calendar-outline" size={17} color="#64748B" />
              <Text style={styles.memberSinceText}>
                Member since {formatDate(provider?.createdAt) || 'Unknown'}
              </Text>
            </View>
            {provider?.university ? (
              <View style={styles.memberSinceRow}>
                <Ionicons name="location-outline" size={17} color="#64748B" />
                <Text style={styles.memberSinceText}>{provider.university}</Text>
              </View>
            ) : null}
          </View>

          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Ratings and reviews</Text>
              <Text style={styles.sectionCount}>{reviews.length}</Text>
            </View>
            {reviews.length ? (
              reviews.map((review) => (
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
                </View>
              ))
            ) : (
              <Text style={styles.emptyText}>This provider has not received any reviews yet.</Text>
            )}
          </View>

          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Other products</Text>
              <Text style={styles.sectionCount}>{products.length}</Text>
            </View>
            {products.length ? (
              <View style={styles.productsGrid}>
                {products.map((item) => (
                  <ProductCard key={item.id} item={item} showFavorite={false} />
                ))}
              </View>
            ) : (
              <Text style={styles.emptyText}>This provider has no other available products.</Text>
            )}
          </View>
        </ScrollView>
      )}
      <BottomNav activeTab="marketplace" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#F8FAFC' },
  header: {
    height: 58,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  backButton: { width: 40, height: 40, justifyContent: 'center' },
  headerTitle: { color: '#0F172A', fontSize: 18, fontWeight: '700' },
  headerSpacer: { width: 40 },
  content: { padding: 16, paddingBottom: 32, gap: 18 },
  profileCard: {
    padding: 18,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  identityRow: { flexDirection: 'row', alignItems: 'center' },
  avatar: { width: 72, height: 72, borderRadius: 36, backgroundColor: '#E2E8F0' },
  avatarFallback: { alignItems: 'center', justifyContent: 'center' },
  identityCopy: { flex: 1, marginLeft: 14 },
  providerName: { color: '#0F172A', fontSize: 20, fontWeight: '700' },
  badgesRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
  typeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 14,
  },
  externalBadge: { backgroundColor: '#0891A2' },
  studentBadge: { backgroundColor: '#7C3AED' },
  badgeText: { color: '#FFFFFF', fontSize: 11, fontWeight: '600' },
  ratingSummary: {
    marginTop: 20,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  ratingValue: { color: '#0F172A', fontSize: 26, fontWeight: '700', marginBottom: 4 },
  starsRow: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  ratingCountBox: { alignItems: 'flex-end' },
  reviewCount: { color: '#0F172A', fontSize: 20, fontWeight: '700' },
  ratingCountLabel: { color: '#64748B', fontSize: 12, marginTop: 2 },
  memberSinceRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 15 },
  memberSinceText: { color: '#64748B', fontSize: 14 },
  section: { gap: 10 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sectionTitle: { color: '#0F172A', fontSize: 18, fontWeight: '700' },
  sectionCount: {
    color: '#475569',
    fontSize: 12,
    fontWeight: '600',
    backgroundColor: '#E2E8F0',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
  },
  reviewCard: {
    padding: 14,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  reviewerRow: { flexDirection: 'row', alignItems: 'center' },
  reviewerAvatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#E2E8F0' },
  reviewerFallback: { alignItems: 'center', justifyContent: 'center' },
  reviewerInitial: { color: '#475569', fontWeight: '700' },
  reviewerInfo: { flex: 1, marginLeft: 10 },
  reviewerName: { color: '#0F172A', fontSize: 14, fontWeight: '600' },
  reviewRatingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 5,
  },
  reviewDate: { color: '#94A3B8', fontSize: 11 },
  reviewComment: { marginTop: 12, color: '#475569', fontSize: 14, lineHeight: 20 },
  productsGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 12 },
  emptyText: {
    paddingVertical: 18,
    paddingHorizontal: 12,
    color: '#64748B',
    fontSize: 14,
    textAlign: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
  },
  centerContent: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  errorTitle: { color: '#0F172A', fontSize: 17, fontWeight: '700' },
  errorText: { marginTop: 8, color: '#64748B', fontSize: 14, textAlign: 'center' },
  retryButton: {
    marginTop: 16,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 9,
    backgroundColor: '#2563EB',
  },
  retryText: { color: '#FFFFFF', fontSize: 14, fontWeight: '600' },
});
