import Image from '../../../components/AppImage';
import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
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
import { getMyRentalListings } from '../services/rentalService';

export default function MyRentalsScreen() {
  const router = useRouter();
  const [rentals, setRentals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const loadRentals = useCallback(async (isRefresh = false) => {
    try {
      if (isRefresh) setRefreshing(true);
      setError('');
      setRentals(await getMyRentalListings());
    } catch (loadError) {
      console.warn('Failed to load provider rental listings:', loadError.message);
      setError(loadError.message || 'Could not load your rentals.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadRentals();
    }, [loadRentals])
  );

  const renderRental = ({ item }) => (
    <TouchableOpacity
      style={styles.rentalCard}
      activeOpacity={0.8}
      onPress={() => router.push({ pathname: '/rentalDetails', params: { id: String(item.id) } })}
    >
      {item.primaryImageUrl ? (
        <Image rental source={{ uri: item.primaryImageUrl }} style={styles.image} />
      ) : (
        <View style={[styles.image, styles.imageFallback]}>
          <Ionicons name="car-outline" size={28} color="#64748B" />
        </View>
      )}
      <View style={styles.details}>
        <Text style={styles.title} numberOfLines={1}>{item.title}</Text>
        <Text style={styles.category}>{item.itemType || 'Rental'}</Text>
        <Text style={styles.price}>
          LKR {Number(item.rentalPrice || 0).toLocaleString()} / {String(item.rentalPeriod || 'day').toLowerCase()}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={20} color="#64748B" />
    </TouchableOpacity>
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <StatusBar style="dark" />
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => router.back()} accessibilityLabel="Go back">
          <Ionicons name="arrow-back" size={24} color="#0F172A" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>My Rentals</Text>
        <View style={styles.headerSpacer} />
      </View>

      {loading && rentals.length === 0 ? (
        <ActivityIndicator size="large" color="#2563EB" style={styles.loader} />
      ) : error && rentals.length === 0 ? (
        <View style={styles.emptyState}>
          <Text style={styles.emptyText}>{error}</Text>
          <TouchableOpacity style={styles.retryButton} onPress={() => loadRentals()}>
            <Text style={styles.retryText}>Try again</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={rentals}
          renderItem={renderRental}
          keyExtractor={(item) => String(item.id)}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          ListHeaderComponent={!!error ? <Text style={styles.inlineError}>{error}</Text> : null}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={() => loadRentals(true)} tintColor="#2563EB" />
          }
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <Ionicons name="car-outline" size={42} color="#94A3B8" />
              <Text style={styles.emptyText}>You have no rental listings yet.</Text>
              <TouchableOpacity style={styles.createButton} onPress={() => router.push('/createRental')}>
                <Text style={styles.createButtonText}>Add New Rental</Text>
              </TouchableOpacity>
            </View>
          }
        />
      )}
      <BottomNav activeTab="rentals" />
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
    fontSize: 20,
    fontWeight: '700',
  },
  headerSpacer: {
    width: 24,
  },
  loader: {
    marginTop: 80,
  },
  listContent: {
    padding: 16,
    paddingBottom: 24,
    flexGrow: 1,
  },
  rentalCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DCE5F0',
    borderRadius: 10,
    padding: 12,
    marginBottom: 12,
  },
  image: {
    width: 76,
    height: 76,
    borderRadius: 8,
    backgroundColor: '#E2E8F0',
  },
  imageFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  details: {
    flex: 1,
    marginHorizontal: 12,
  },
  title: {
    color: '#0F172A',
    fontSize: 16,
    fontWeight: '700',
  },
  category: {
    color: '#64748B',
    fontSize: 12,
    marginTop: 4,
  },
  price: {
    color: '#2563EB',
    fontSize: 13,
    fontWeight: '600',
    marginTop: 8,
  },
  emptyState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  emptyText: {
    color: '#64748B',
    fontSize: 15,
    textAlign: 'center',
    marginTop: 10,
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
  createButton: {
    marginTop: 18,
    backgroundColor: '#2563EB',
    borderRadius: 8,
    paddingHorizontal: 18,
    paddingVertical: 11,
  },
  createButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
});
