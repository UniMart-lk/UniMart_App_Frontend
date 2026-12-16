import React, { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Image from '../components/AppImage';
import { useAppTheme } from '../context/ThemeContext';
import { useChat } from '../features/chat/ChatContext';
import marketplaceService from '../services/marketplaceService';

export default function PurchasedItems() {
  const router = useRouter();
  const { colors } = useAppTheme();
  const { notificationRevision } = useChat();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const refresh = () => setRetry(value => value + 1);

  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true);
    setError('');
    marketplaceService.getPurchases()
      .then(data => { if (active) setItems(data); })
      .catch(e => { if (active) setError(e.message || 'Could not load your purchases.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
    // A sale notification or pull-to-refresh invalidates the purchase list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notificationRevision, retry]));

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.page, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { backgroundColor: colors.surface, borderColor: colors.divider }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back to profile" hitSlop={10}
          onPress={() => router.canGoBack() ? router.back() : router.replace('/profile')}>
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </Pressable>
        <Text accessibilityRole="header" style={[styles.heading, { color: colors.text }]}>Purchased Items</Text>
        <View style={{ width: 24 }} />
      </View>
      <FlatList
        data={items}
        keyExtractor={item => String(item.id)}
        contentContainerStyle={styles.list}
        refreshing={loading && items.length > 0}
        onRefresh={refresh}
        ListHeaderComponent={error ? (
          <Pressable accessibilityRole="button" style={styles.center} onPress={refresh}>
            <Text style={{ color: colors.text }}>{error}</Text>
            <Text style={[styles.bold, { color: colors.primary }]}>Try again</Text>
          </Pressable>
        ) : null}
        ListEmptyComponent={error ? null : loading ? (
          <ActivityIndicator style={styles.center} color={colors.primary} />
        ) : (
          <View style={styles.center}>
            <Ionicons name="bag-handle-outline" size={46} color={colors.textMuted} />
            <Text style={[styles.heading, { color: colors.text }]}>No purchases yet</Text>
            <Text style={[styles.hint, { color: colors.textSecondary }]}>
              Items appear here when a seller marks them as sold to you.
            </Text>
          </View>
        )}
        renderItem={({ item }) => (
          <Pressable accessibilityRole="button" accessibilityHint="View product details"
            onPress={() => router.push({ pathname: '/productDetails', params: { id: String(item.id) } })}
            style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.divider }]}>
            <Image source={item.image ? { uri: item.image } : undefined} style={styles.image} />
            <View style={styles.details}>
              <Text numberOfLines={2} style={[styles.bold, { color: colors.text }]}>{item.title}</Text>
              <Text style={[styles.bold, { color: colors.primary }]}>LKR {item.price.toLocaleString('en-US')}</Text>
              {item.seller ? <Text numberOfLines={1} style={{ color: colors.textSecondary }}>{item.seller}</Text> : null}
              <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                #{item.id}{item.soldAt ? ' · ' + new Date(item.soldAt).toLocaleDateString('en-US', {
                  month: 'short', day: 'numeric', year: 'numeric',
                }) : ''}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </Pressable>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 18, borderBottomWidth: 1 },
  heading: { fontSize: 19, fontWeight: '700' },
  list: { flexGrow: 1, gap: 12, padding: 16 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderWidth: 1, borderRadius: 14 },
  image: { width: 92, height: 100, borderRadius: 9 },
  details: { flex: 1, gap: 5 },
  bold: { fontSize: 16, fontWeight: '700' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 20 },
  hint: { textAlign: 'center', lineHeight: 21 },
});
