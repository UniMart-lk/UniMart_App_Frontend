import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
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
import ProviderReviewCard from '../components/ProviderReviewCard';
import providerService from '../../../services/providerService';

export default function ProviderDashboardScreen() {
  const router = useRouter();
  const [dashboard, setDashboard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const loadDashboard = useCallback(async (isRefresh = false) => {
    try {
      if (isRefresh) setRefreshing(true);
      setError('');
      const data = await providerService.getDashboard();
      if (!data || !Array.isArray(data.reviews)) {
        throw new Error('Dashboard data is unavailable.');
      }
      setDashboard(data);
    } catch (loadError) {
      console.warn('Failed to load provider dashboard:', loadError.message);
      setError(loadError.message || 'Could not load your dashboard.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadDashboard();
    }, [loadDashboard])
  );

  const stats = dashboard || { listingsCount: 0, rentalsCount: 0, rating: 0, totalReviews: 0, reviews: [] };
  const recentReviews = stats.reviews.slice(0, 5);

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
        <Text style={styles.headerTitle}>My dashboard</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => loadDashboard(true)} tintColor="#2563EB" />
        }
      >
        {loading && !dashboard ? (
          <ActivityIndicator size="large" color="#2563EB" style={styles.loader} />
        ) : error && !dashboard ? (
          <View style={styles.errorState}>
            <Text style={styles.errorText}>{error}</Text>
            <TouchableOpacity style={styles.retryButton} onPress={() => loadDashboard()}>
              <Text style={styles.retryText}>Try again</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            {!!error && <Text style={styles.inlineError}>{error}</Text>}
            <View style={styles.statsRow}>
              <StatCard icon="archive" value={stats.listingsCount} label="Listed Items" />
              <StatCard icon="car" value={stats.rentalsCount} label="Rentals" />
              <StatCard icon="star" value={Number(stats.rating || 0).toFixed(1)} label="Ratings" />
            </View>

            <View style={styles.linksCard}>
              <DashboardLink
                icon="archive"
                label="Go to My Listings"
                onPress={() => router.push('/myListings')}
              />
              <View style={styles.divider} />
              <DashboardLink
                icon="car"
                label="Go to My Rentals"
      </ScrollView>
    </SafeAreaView>
  );
}
