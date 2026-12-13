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
    <SafeAreaView style={styles.safeArea}>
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

const styles = {};
