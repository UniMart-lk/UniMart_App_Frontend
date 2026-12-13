import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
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
        <Image source={{ uri: item.primaryImageUrl }} style={styles.image} />
      ) : (
        <View style={[styles.image, styles.imageFallback]}>
          <Ionicons name="car-outline" size={28} color="#64748B" />
        </View>
      )}
  return null;
}
