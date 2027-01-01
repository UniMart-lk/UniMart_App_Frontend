import Skeleton, { Retry } from '../../../../components/Skeleton';
import React, { useState, useCallback } from 'react';
import {
  Alert,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  Switch,
  RefreshControl,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme } from '@/context/ThemeContext';
import authService from '@/services/authService';
import {
  DEFAULT_NOTIFICATION_PREFS,
  fetchNotifications,
  loadNotificationPrefs,
  updateNotificationPrefs,
  markNotificationAsRead,
  markAllNotificationsAsRead,
} from '@/services/profileSettingsService';

function formatRelativeTime(isoString) {
  if (!isoString) return 'Just now';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return 'Recent';
  const diffMs = Date.now() - date.getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return date.toLocaleDateString('en-US', { day: 'numeric', month: 'short' });
}

export default function NotificationsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { colors } = useAppTheme();

  const [failed, setFailed] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [prefs, setPrefs] = useState(DEFAULT_NOTIFICATION_PREFS);
  const [filter, setFilter] = useState('all'); // 'all' | 'unread'
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadData = useCallback(async ({ isRefresh = false } = {}) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);

    try {
      const user = await authService.getStoredUser();
      const isProvider =
        user?.role === 'PROVIDER' || Boolean(user?.providerProfile);

      const [notifData, savedPrefs] = await Promise.all([
        fetchNotifications({ isProvider }),
        loadNotificationPrefs(),
      ]);

      setFailed(false);
      setNotifications(notifData.items || []);
      setPrefs(savedPrefs);
    } catch (error) {
      setFailed(true);
      console.warn('Failed to load notifications:', error?.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData])
  );

  const handleNotificationPress = (item) => {
    if (!item.isRead) {
      setNotifications((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, isRead: true } : n))
      );
      markNotificationAsRead(item.id).catch(error => {
        console.warn('Could not update notification read status:', error.message);
      });
    }
    if (item.route) {
      router.push(item.route);
    } else {
      Alert.alert(item.title, item.message);
    }
  };

  const handleMarkAllRead = async () => {
    const ids = notifications.map((n) => n.id);
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    await markAllNotificationsAsRead(ids);
  };

  const handleTogglePref = async (key, value) => {
    const updated = { ...prefs, [key]: value };
    setPrefs(updated);
    await updateNotificationPrefs(updated);
  };

  const unreadTotal = notifications.filter((n) => !n.isRead).length;
  const visibleItems =
    filter === 'unread' ? notifications.filter((n) => !n.isRead) : notifications;

  const renderItem = ({ item }) => {
    const isProviderNotif = item.type === 'provider_booking';
    return (
      <TouchableOpacity
        style={[
          styles.notifCard,
          {
            backgroundColor: item.isRead ? colors.surface : colors.primaryLight,
            borderColor: item.isRead ? colors.border : colors.primary,
          },
        ]}
        onPress={() => handleNotificationPress(item)}
        activeOpacity={0.8}
      >
        <View
          style={[
            styles.notifIconWrap,
            { backgroundColor: isProviderNotif ? colors.primary : colors.success },
          ]}
        >
          <Ionicons
            name={item.type === 'NEW_MESSAGE' ? 'chatbubble-ellipses-outline' : isProviderNotif ? 'clipboard-outline' : item.type === 'student_booking' ? 'calendar-outline' : 'notifications-outline'}
            size={18}
            color="#FFFFFF"
          />
        </View>

        <View style={styles.notifBody}>
          <View style={styles.notifHeaderRow}>
            <Text style={[styles.notifTitle, { color: colors.text }]} numberOfLines={1}>
              {item.title}
            </Text>
            <Text style={[styles.notifTime, { color: colors.textMuted }]}>
              {formatRelativeTime(item.createdAt)}
            </Text>
          </View>
          <Text style={[styles.notifMessage, { color: colors.textSecondary }]} numberOfLines={2}>
            {item.message}
          </Text>
        </View>

        {!item.isRead && (
          <View style={[styles.unreadDot, { backgroundColor: colors.primary }]} />
        )}
      </TouchableOpacity>
    );
  };

  const renderPreferencesFooter = () => (
    <View style={styles.prefsSection}>
      <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>
        NOTIFICATION PREFERENCES
      </Text>
      <View
        style={[
          styles.prefsCard,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <View style={styles.prefRow}>
          <View style={styles.prefInfo}>
            <Text style={[styles.prefLabel, { color: colors.text }]}>Booking Updates</Text>
            <Text style={[styles.prefDesc, { color: colors.textSecondary }]}>
              Alerts when bookings are requested, accepted, or cancelled
            </Text>
          </View>
          <Switch
            value={prefs.bookingUpdates}
            onValueChange={(val) => handleTogglePref('bookingUpdates', val)}
            trackColor={{ false: colors.switchTrackOff, true: colors.primary }}
            thumbColor={prefs.bookingUpdates ? '#FFFFFF' : colors.switchThumbOff}
          />
        </View>

        <View style={[styles.divider, { backgroundColor: colors.divider }]} />

        <View style={styles.prefRow}>
          <View style={styles.prefInfo}>
            <Text style={[styles.prefLabel, { color: colors.text }]}>Messages & Inquiries</Text>
            <Text style={[styles.prefDesc, { color: colors.textSecondary }]}>
              Alerts for new chats from students or rental hosts
            </Text>
          </View>
          <Switch
            value={prefs.messageAlerts}
            onValueChange={(val) => handleTogglePref('messageAlerts', val)}
            trackColor={{ false: colors.switchTrackOff, true: colors.primary }}
            thumbColor={prefs.messageAlerts ? '#FFFFFF' : colors.switchThumbOff}
          />
        </View>

        <View style={[styles.divider, { backgroundColor: colors.divider }]} />

        <View style={styles.prefRow}>
          <View style={styles.prefInfo}>
            <Text style={[styles.prefLabel, { color: colors.text }]}>Pickup & Return Reminders</Text>
            <Text style={[styles.prefDesc, { color: colors.textSecondary }]}>
              Reminders before scheduled rental pickup or return times
            </Text>
          </View>
          <Switch
            value={prefs.rentalReminders}
            onValueChange={(val) => handleTogglePref('rentalReminders', val)}
            trackColor={{ false: colors.switchTrackOff, true: colors.primary }}
            thumbColor={prefs.rentalReminders ? '#FFFFFF' : colors.switchThumbOff}
          />
        </View>
      </View>
    </View>
  );

  return (
    <View style={[styles.container, { backgroundColor: colors.background, paddingTop: insets.top }]}>
      <StatusBar style={colors.statusBarStyle} translucent backgroundColor="transparent" />

      <View
        style={[
          styles.header,
          { backgroundColor: colors.surface, borderBottomColor: colors.divider },
        ]}
      >
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/profile'))}
          accessibilityLabel="Go back"
        >
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.text }]}>Notifications</Text>
        {unreadTotal > 0 ? (
          <TouchableOpacity onPress={handleMarkAllRead} activeOpacity={0.7}>
            <Text style={[styles.markAllText, { color: colors.primary }]}>Mark all read</Text>
          </TouchableOpacity>
        ) : (
          <View style={{ width: 72 }} />
        )}
      </View>

      <View style={styles.filterRow}>
        {['all', 'unread'].map((tab) => {
          const active = filter === tab;
          return (
            <TouchableOpacity
              key={tab}
              style={[
                styles.filterChip,
                {
                  backgroundColor: active ? colors.primary : colors.surface,
                  borderColor: active ? colors.primary : colors.border,
                },
              ]}
              onPress={() => setFilter(tab)}
            >
              <Text
                style={[
                  styles.filterText,
                  { color: active ? '#FFFFFF' : colors.textSecondary },
                ]}
              >
                {tab === 'all'
                  ? `All (${notifications.length})`
                  : `Unread (${unreadTotal})`}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {loading && !notifications.length ? (
        <Skeleton kind="notifications" />
      ) : failed && !notifications.length ? (
        <Retry onPress={() => loadData()} />
      ) : (
        <FlatList
          data={visibleItems}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={[styles.listContent, { paddingBottom: Math.max(insets.bottom, 24) }]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => loadData({ isRefresh: true })}
              colors={[colors.primary]}
              tintColor={colors.primary}
            />
          }
          ListEmptyComponent={
            <View
              style={[
                styles.emptyCard,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <Ionicons name="notifications-off-outline" size={38} color={colors.textMuted} />
              <Text style={[styles.emptyTitle, { color: colors.text }]}>
                {filter === 'unread' ? 'No unread notifications' : 'You are all caught up'}
              </Text>
              <Text style={[styles.emptySub, { color: colors.textSecondary }]}>
                Booking approvals, cancellations, and updates will appear here.
              </Text>
            </View>
          }
          ListFooterComponent={renderPreferencesFooter}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '800',
  },
  markAllText: {
    fontSize: 13,
    fontWeight: '700',
  },
  filterRow: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
  },
  filterText: {
    fontSize: 13,
    fontWeight: '600',
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listContent: {
    paddingHorizontal: 16,
    gap: 10,
  },
  notifCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    gap: 12,
  },
  notifIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notifBody: {
    flex: 1,
  },
  notifHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 3,
    gap: 8,
  },
  notifTitle: {
    fontSize: 14.5,
    fontWeight: '700',
    flex: 1,
  },
  notifTime: {
    fontSize: 11.5,
    fontWeight: '500',
  },
  notifMessage: {
    fontSize: 13,
    lineHeight: 18,
  },
  unreadDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  emptyCard: {
    alignItems: 'center',
    paddingVertical: 32,
    paddingHorizontal: 20,
    borderRadius: 16,
    borderWidth: 1,
    marginTop: 6,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginTop: 10,
    marginBottom: 4,
  },
  emptySub: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
  },
  prefsSection: {
    marginTop: 18,
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.6,
    marginBottom: 8,
    marginLeft: 4,
  },
  prefsCard: {
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
  },
  prefRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 12,
  },
  prefInfo: {
    flex: 1,
  },
  prefLabel: {
    fontSize: 14.5,
    fontWeight: '600',
    marginBottom: 2,
  },
  prefDesc: {
    fontSize: 12.5,
    lineHeight: 17,
  },
  divider: {
    height: 1,
  },
});
