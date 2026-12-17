import { useChat } from '../../chat/ChatContext';
import Image from '../../../components/AppImage';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { getMyRentalRequests, getRentalErrorMessage } from '../services/rentalService';
import { getValidImageUrl } from '../components/RentalCard';
import { REQUEST_TABS, countRequestsByTab, filterRequests, getRequestStatusBadge, toRequestItem } from '../utils/rentalRequests';

// One request card: reference, status badge, photo, title, dates and total
const RequestCard = React.memo(function RequestCard({ request, onPress }) {
  const badge = getRequestStatusBadge(request.status);
  const imageUrl = getValidImageUrl(request.imageUrl);
  const [failedUrl, setFailedUrl] = useState(null);
  const showImage = imageUrl !== null && failedUrl !== imageUrl;
  const dates = request.startKey && request.endKey ? `${request.startKey} → ${request.endKey}` : '';

  return (
    <TouchableOpacity
      style={styles.card}
      onPress={() => onPress(request)}
      activeOpacity={0.85}
      accessibilityRole="button"
      accessibilityLabel={`Request ${request.reference}, ${badge.label}, ${request.title}${dates ? `, ${request.startKey} to ${request.endKey}` : ''}${request.total ? `, ${request.total} total` : ''}`}
      accessibilityHint="Opens the request details"
    >
      <View style={styles.cardHeader}>
        <Text style={styles.reference}>{request.reference}</Text>
        <View style={[styles.badge, { backgroundColor: badge.background }]}>
          <Text style={[styles.badgeText, { color: badge.color }]}>{badge.label}</Text>
        </View>
      </View>
      <View style={styles.cardBody}>
        {showImage ? (
          <Image rental
            source={{ uri: imageUrl }}
            style={styles.thumb}
            contentFit="cover"
            cachePolicy="memory-disk"

            onError={() => setFailedUrl(imageUrl)}
          />
        ) : (
          <View style={[styles.thumb, styles.thumbPlaceholder]}>
            <Ionicons name="image-outline" size={24} color="#94A3B8" />
          </View>
        )}
        <View style={styles.cardInfo}>
          <Text style={styles.title} numberOfLines={1}>
            {request.title}
          </Text>
          {dates ? <Text style={styles.dates}>{dates}</Text> : null}
          {request.total ? <Text style={styles.total}>{`${request.total} total`}</Text> : null}
        </View>
        <Ionicons name="chevron-forward" size={20} color="#64748B" />
      </View>
    </TouchableOpacity>
  );
});

/**
 * "My Requests": the signed-in renter's rental booking requests with status tabs (All, Pending, Approved,
 * Rejected, Completed, Cancelled). Opened from the blue button next to the rentals search bar.
 * Reloads each time the screen comes into view, and with pull to refresh.
 */
export default function MyRentalRequestsScreen({ embedded = false }) {
  const router = useRouter();
  const { notificationRevision } = useChat();
  const [requests, setRequests] = useState([]);
  const [truncated, setTruncated] = useState(false);
  // 'loading' (first load) | 'ready' | 'error'
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const { tab, sentTab } = useLocalSearchParams();
  const [buyerTab, setBuyerTab] = useState(tab === 'PENDING' ? 'PENDING' : 'ALL');
  const activeTab = embedded ? REQUEST_TABS.find(option => option.key === sentTab)?.key || 'ALL' : buyerTab;
  const setActiveTab = key => embedded ? router.setParams({ sentTab: key }) : setBuyerTab(key);
  const requestIdRef = useRef(0);

  const load = useCallback(async ({ pullToRefresh = false } = {}) => {
    const requestId = ++requestIdRef.current;
    if (pullToRefresh) setRefreshing(true);
    try {
      const result = await getMyRentalRequests();
      if (requestId !== requestIdRef.current) return;
      setRequests(result.bookings.map(toRequestItem).filter(Boolean));
      setTruncated(result.truncated);
      setError(null);
      setStatus('ready');
    } catch (loadError) {
      if (requestId !== requestIdRef.current) return;
      setError({ status: loadError?.status, message: getRentalErrorMessage(loadError, 'Could not load your requests.') });
      setStatus((current) => (current === 'ready' ? 'ready' : 'error'));
    } finally {
      if (requestId === requestIdRef.current) setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      // Refetch when the screen gains focus or a booking notification arrives.
      load();
      return () => {
        requestIdRef.current += 1;
      };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [load, notificationRevision])
  );

  const counts = useMemo(() => countRequestsByTab(requests), [requests]);
  const shown = useMemo(() => filterRequests(requests, activeTab), [requests, activeTab]);

  const handleBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/rentals');
  };

  const openRequest = useCallback(
    (request) => {
      router.push({ pathname: '/rentalRequestDetails', params: { id: request.id } });
    },
    [router]
  );

  const renderItem = useCallback(({ item }) => <RequestCard request={item} onPress={openRequest} />, [openRequest]);

  const needsLogin = error?.status === 401;
  const activeLabel = REQUEST_TABS.find((tab) => tab.key === activeTab)?.label ?? '';

  let body;
  if (status === 'loading') {
    body = (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color="#2563EB" />
        <Text style={styles.stateText}>Loading your requests...</Text>
      </View>
    );
  } else if (status === 'error') {
    body = (
      <View style={styles.centered}>
        <Ionicons name={needsLogin ? 'lock-closed-outline' : 'cloud-offline-outline'} size={44} color="#94A3B8" />
        <Text style={styles.stateTitle}>{needsLogin ? 'Log in to see your requests' : "Couldn't load your requests"}</Text>
        <Text style={styles.stateText}>{needsLogin ? 'Your rental requests appear here after you log in.' : error?.message}</Text>
        <TouchableOpacity
          style={styles.stateButton}
          onPress={needsLogin ? () => router.push('/login') : () => load()}
          accessibilityRole="button"
        >
          <Text style={styles.stateButtonText}>{needsLogin ? 'Log In' : 'Try Again'}</Text>
        </TouchableOpacity>
      </View>
    );
  } else {
    body = (
      <FlatList
        data={shown}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        contentContainerStyle={shown.length === 0 ? styles.emptyContent : styles.listContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load({ pullToRefresh: true })} colors={['#2563EB']} />}
        ListHeaderComponent={
          error ? (
            <View style={styles.banner} accessibilityRole="alert">
              <Text style={styles.bannerText}>{`Showing saved requests. ${error.message}`}</Text>
            </View>
          ) : null
        }
        ListFooterComponent={truncated ? <Text style={styles.footerText}>Showing your 500 most recent requests.</Text> : null}
        ListEmptyComponent={
          <View style={styles.centered}>
            <Ionicons name="document-text-outline" size={44} color="#94A3B8" />
            <Text style={styles.stateTitle}>{activeTab === 'ALL' ? 'No requests yet' : `No ${activeLabel.toLowerCase()} requests`}</Text>
            <Text style={styles.stateText}>
              {activeTab === 'ALL' ? 'When you request to rent a vehicle or equipment, it shows up here.' : 'Requests with this status will show up here.'}
            </Text>
            {activeTab === 'ALL' ? (
              <TouchableOpacity style={styles.stateButton} onPress={() => router.dismissTo('/rentals')} accessibilityRole="button">
                <Text style={styles.stateButtonText}>Browse Rentals</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        }
      />
    );
  }

  const content = (
    <>
      <View style={styles.tabsBar}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
          {REQUEST_TABS.map((tab) => {
            const selected = tab.key === activeTab;
            const label = status === 'ready' ? `${tab.label} (${counts[tab.key]})` : tab.label;
            return (
              <Pressable
                key={tab.key}
                style={[styles.tab, selected && styles.tabSelected]}
                onPress={() => setActiveTab(tab.key)}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
              >
                <Text style={[styles.tabText, selected && styles.tabTextSelected]}>{label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      <View style={styles.body}>{body}</View>
    </>
  );
  if (embedded) return content;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <StatusBar style="dark" />

      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={handleBack} hitSlop={8} accessibilityRole="button" accessibilityLabel="Go back">
          <Ionicons name="arrow-back" size={24} color="#0F172A" />
        </TouchableOpacity>
        <Text style={styles.headerTitle} accessibilityRole="header">
          My Requests
        </Text>
        <View style={styles.backButton} />
      </View>

      {content}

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
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 14,
    backgroundColor: '#FFFFFF',
  },
  backButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
  },
  tabsBar: {
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  tabs: {
    paddingHorizontal: 8,
  },
  tab: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabSelected: {
    borderBottomColor: '#2563EB',
  },
  tabText: {
    fontSize: 14,
    fontWeight: '500',
    color: '#64748B',
  },
  tabTextSelected: {
    color: '#2563EB',
    fontWeight: '600',
  },
  body: {
    flex: 1,
  },
  listContent: {
    padding: 16,
    paddingBottom: 24,
  },
  emptyContent: {
    flexGrow: 1,
    padding: 16,
  },
  card: {
    marginBottom: 12,
    padding: 14,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  reference: {
    fontSize: 14,
    fontWeight: '600',
    color: '#64748B',
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 4,
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '600',
  },
  cardBody: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
  },
  thumb: {
    width: 64,
    height: 64,
    borderRadius: 6,
    marginRight: 12,
  },
  thumbPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F1F5F9',
  },
  cardInfo: {
    flex: 1,
    marginRight: 8,
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
  },
  dates: {
    marginTop: 2,
    fontSize: 14,
    color: '#64748B',
  },
  total: {
    marginTop: 2,
    fontSize: 14,
    fontWeight: '700',
    color: '#2563EB',
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    paddingVertical: 40,
  },
  stateTitle: {
    marginTop: 12,
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
    textAlign: 'center',
  },
  stateText: {
    marginTop: 6,
    fontSize: 14,
    color: '#64748B',
    textAlign: 'center',
  },
  stateButton: {
    marginTop: 18,
    paddingHorizontal: 28,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: '#2563EB',
  },
  stateButtonText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  banner: {
    marginBottom: 12,
    padding: 10,
    borderRadius: 8,
    backgroundColor: '#FEF2F2',
  },
  bannerText: {
    fontSize: 13,
    color: '#B91C1C',
  },
  footerText: {
    fontSize: 12,
    color: '#64748B',
    textAlign: 'center',
  },
});
