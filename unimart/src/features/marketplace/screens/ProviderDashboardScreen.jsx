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

  const stats = dashboard || { soldItemsCount: 0, rentalsCount: 0, rating: 0, totalReviews: 0, reviews: [] };
  const recentReviews = stats.reviews.slice(0, 5);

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
              <StatCard icon="checkmark-done" value={stats.soldItemsCount} label="Items Sold" />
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
                onPress={() => router.push('/myRentals')}
              />
            </View>

            <TouchableOpacity
              style={styles.primaryAction}
              onPress={() => router.push('/postProduct')}
              activeOpacity={0.85}
            >
              <Ionicons name="add" size={22} color="#FFFFFF" />
              <Text style={styles.primaryActionText}>Add New Product</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.secondaryAction}
              onPress={() => router.push('/createRental')}
              activeOpacity={0.85}
            >
              <Ionicons name="add" size={22} color="#2563EB" />
              <Text style={styles.secondaryActionText}>Add New Rental</Text>
            </TouchableOpacity>

            <Text style={styles.sectionTitle}>Ratings and reviews</Text>
            {recentReviews.length ? (
              recentReviews.map((review) => <ProviderReviewCard key={review.id} review={review} />)
            ) : (
              <View style={styles.emptyState}>
                <Ionicons name="chatbubbles-outline" size={36} color="#94A3B8" />
                <Text style={styles.emptyText}>You have no reviews yet.</Text>
              </View>
            )}

            {stats.totalReviews > 0 && (
              <TouchableOpacity
                style={styles.readMoreButton}
                onPress={() => router.push('/providerReviews')}
                activeOpacity={0.85}
              >
                <Text style={styles.readMoreText}>Read More Reviews ({stats.totalReviews})</Text>
                <Ionicons name="arrow-forward" size={20} color="#2563EB" />
              </TouchableOpacity>
            )}
          </>
        )}
      </ScrollView>
      <BottomNav activeTab="profile" />
    </SafeAreaView>
  );
}

function StatCard({ icon, value, label }) {
  return (
    <View style={styles.statCard}>
      <Ionicons name={icon} size={22} color="#2563EB" />
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function DashboardLink({ icon, label, onPress }) {
  return (
    <TouchableOpacity style={styles.dashboardLink} onPress={onPress} activeOpacity={0.7}>
      <Ionicons name={icon} size={22} color="#64748B" />
      <Text style={styles.dashboardLinkText}>{label} →</Text>
      <Ionicons name="chevron-forward" size={20} color="#64748B" />
    </TouchableOpacity>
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
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  headerTitle: {
    flex: 1,
    color: '#0F172A',
    fontSize: 20,
    fontWeight: '700',
  },
  headerSpacer: {
    width: 24,
  },
  content: {
    padding: 16,
    paddingBottom: 24,
  },
  loader: {
    marginTop: 80,
  },
  errorState: {
    alignItems: 'center',
    marginTop: 60,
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
  statsRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 24,
  },
  statCard: {
    flex: 1,
    minHeight: 136,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DCE5F0',
    borderRadius: 8,
    padding: 10,
  },
  statValue: {
    color: '#0F172A',
    fontSize: 29,
    fontWeight: '700',
    marginTop: 6,
  },
  statLabel: {
    color: '#64748B',
    fontSize: 13,
    marginTop: 4,
  },
  linksCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DCE5F0',
    borderRadius: 8,
    paddingHorizontal: 16,
    marginBottom: 24,
  },
  dashboardLink: {
    minHeight: 68,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  dashboardLinkText: {
    flex: 1,
    color: '#0F172A',
    fontSize: 17,
  },
  divider: {
    height: 1,
    backgroundColor: '#E2E8F0',
  },
  primaryAction: {
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#2563EB',
    borderRadius: 7,
    marginBottom: 12,
  },
  primaryActionText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  secondaryAction: {
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#F8FAFC',
    borderWidth: 2,
    borderColor: '#2563EB',
    borderRadius: 7,
    marginBottom: 28,
  },
  secondaryActionText: {
    color: '#2563EB',
    fontSize: 16,
    fontWeight: '700',
  },
  sectionTitle: {
    color: '#0F172A',
    fontSize: 20,
    fontWeight: '700',
    marginBottom: 14,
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
  readMoreButton: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: '#E6EDFC',
    borderColor: '#B9CCFF',
    borderWidth: 1,
    borderRadius: 8,
    marginTop: 4,
  },
  readMoreText: {
    color: '#2563EB',
    fontSize: 16,
    fontWeight: '700',
  },
});
