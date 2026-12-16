import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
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
import ProviderReviewCard from '../components/ProviderReviewCard';
import providerService from '../../../services/providerService';

const filters = ['All', '5 ★', '4 ★', '3 ★', '2 ★', '1 ★'];
const EMPTY_REVIEWS = [];

export default function ProviderReviewsScreen() {
  const router = useRouter();
  const [dashboard, setDashboard] = useState(null);
  const [selectedFilter, setSelectedFilter] = useState('All');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadReviews = useCallback(async () => {
    try {
      setError('');
      const data = await providerService.getDashboard();
      if (!data || !Array.isArray(data.reviews)) {
        throw new Error('Reviews are unavailable.');
      }
      setDashboard(data);
    } catch (loadError) {
      console.warn('Failed to load provider reviews:', loadError.message);
      setError(loadError.message || 'Could not load your reviews.');
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadReviews();
    }, [loadReviews])
  );

  const reviews = dashboard?.reviews || EMPTY_REVIEWS;
  const filteredReviews = useMemo(() => {
    if (selectedFilter === 'All') return reviews;
    const rating = Number(selectedFilter.charAt(0));
    return reviews.filter((review) => Number(review.rating) === rating);
  }, [reviews, selectedFilter]);
  const ratingCounts = useMemo(
    () => [5, 4, 3, 2, 1].map((rating) => reviews.filter((review) => Number(review.rating) === rating).length),
    [reviews]
  );
  const averageRating = Number(dashboard?.rating || 0);

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <StatusBar style="dark" />
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons name="arrow-back" size={24} color="#0F172A" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Ratings and Reviews for You</Text>
      </View>

      {loading && !dashboard ? (
        <ActivityIndicator size="large" color="#2563EB" style={styles.loader} />
      ) : error && !dashboard ? (
        <View style={styles.errorState}>
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity style={styles.retryButton} onPress={loadReviews}>
            <Text style={styles.retryText}>Try again</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          {!!error && <Text style={styles.inlineError}>{error}</Text>}
          <View style={styles.summaryCard}>
            <View style={styles.summaryScore}>
              <Text style={styles.average}>{averageRating.toFixed(1)}</Text>
              <View style={styles.largeStars}>
                {Array.from({ length: 5 }, (_, index) => (
                  <Ionicons
                    key={index}
                    name={index + 1 <= Math.round(averageRating) ? 'star' : 'star-outline'}
                    size={21}
                    color="#F59E0B"
                  />
                ))}
              </View>
              <Text style={styles.basedOn}>Based on {reviews.length} reviews</Text>
            </View>
            <View style={styles.ratingBreakdown}>
              {ratingCounts.map((count, index) => {
                const rating = 5 - index;
                const percentage = reviews.length ? Math.round((count / reviews.length) * 100) : 0;
                return (
                  <View key={rating} style={styles.breakdownRow}>
                    <Text style={styles.breakdownLabel}>{rating}</Text>
                    <Ionicons name="star" size={12} color="#F59E0B" />
                    <View style={styles.barTrack}>
                      <View style={[styles.barFill, { width: `${percentage}%` }]} />
                    </View>
                    <Text style={styles.percentage}>{percentage}%</Text>
                  </View>
                );
              })}
            </View>
          </View>

          <Text style={styles.filterTitle}>All Reviews ({filteredReviews.length})</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
            {filters.map((filter) => {
              const active = selectedFilter === filter;
              const count = filter === 'All'
                ? reviews.length
                : ratingCounts[5 - Number(filter.charAt(0))];
              return (
                <TouchableOpacity
                  key={filter}
                  style={[styles.filterChip, active && styles.filterChipActive]}
                  onPress={() => setSelectedFilter(filter)}
                  activeOpacity={0.75}
                >
                  <Text style={[styles.filterText, active && styles.filterTextActive]}>
                    {filter === 'All' ? `All (${count})` : filter}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {filteredReviews.length ? (
            filteredReviews.map((review) => <ProviderReviewCard key={review.id} review={review} />)
          ) : (
            <View style={styles.emptyState}>
              <Ionicons name="chatbubbles-outline" size={40} color="#94A3B8" />
              <Text style={styles.emptyText}>No reviews found for this rating.</Text>
            </View>
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  backButton: {
    width: 40,
    height: 40,
    justifyContent: 'center',
  },
  headerTitle: {
    flex: 1,
    color: '#0F172A',
    fontSize: 18,
    fontWeight: '700',
  },
  content: {
    padding: 16,
    paddingBottom: 32,
  },
  loader: {
    marginTop: 80,
  },
  errorState: {
    alignItems: 'center',
    marginTop: 60,
    paddingHorizontal: 24,
  },
  errorText: {
    color: '#475569',
    fontSize: 15,
    textAlign: 'center',
  },
  inlineError: {
    color: '#B91C1C',
    fontSize: 13,
    marginBottom: 12,
  },
  retryButton: {
    marginTop: 14,
    paddingHorizontal: 20,
    paddingVertical: 10,
    backgroundColor: '#2563EB',
    borderRadius: 8,
  },
  retryText: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  summaryCard: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DCE5F0',
    borderRadius: 14,
    padding: 16,
    marginBottom: 24,
  },
  summaryScore: {
    width: '43%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingRight: 12,
    borderRightWidth: 1,
    borderRightColor: '#E2E8F0',
  },
  average: {
    color: '#0F172A',
    fontSize: 40,
    fontWeight: '800',
  },
  largeStars: {
    flexDirection: 'row',
  },
  basedOn: {
    color: '#64748B',
    fontSize: 12,
    marginTop: 6,
    textAlign: 'center',
  },
  ratingBreakdown: {
    flex: 1,
    justifyContent: 'center',
    paddingLeft: 12,
    gap: 5,
  },
  breakdownRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  breakdownLabel: {
    width: 10,
    color: '#475569',
    fontSize: 12,
  },
  barTrack: {
    flex: 1,
    height: 7,
    overflow: 'hidden',
    backgroundColor: '#F1F5F9',
    borderRadius: 4,
  },
  barFill: {
    height: '100%',
    backgroundColor: '#F59E0B',
    borderRadius: 4,
  },
  percentage: {
    width: 30,
    color: '#64748B',
    fontSize: 10,
    textAlign: 'right',
  },
  filterTitle: {
    color: '#0F172A',
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 10,
  },
  filters: {
    gap: 8,
    paddingBottom: 14,
  },
  filterChip: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 22,
  },
  filterChipActive: {
    backgroundColor: '#2563EB',
    borderColor: '#2563EB',
  },
  filterText: {
    color: '#475569',
    fontSize: 14,
    fontWeight: '600',
  },
  filterTextActive: {
    color: '#FFFFFF',
  },
  emptyState: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    padding: 24,
  },
  emptyText: {
    color: '#64748B',
    fontSize: 14,
    marginTop: 8,
  },
});
