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

  return null;
}
