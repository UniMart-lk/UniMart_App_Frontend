import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import notificationService from '../../../services/notificationService';
import { useChat } from '../../chat/ChatContext';

function formatCreatedAt(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString();
}

export default function NotificationsScreen() {
  const router = useRouter();
  const { notificationRevision } = useChat();
  const notificationRevisionRef = useRef(notificationRevision);
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    notificationRevisionRef.current = notificationRevision;
  }, [notificationRevision]);

  const loadNotifications = useCallback(async (revision = notificationRevisionRef.current) => {
    setLoading(true);
    setError('');
    try {
      const loadedNotifications = await notificationService.getNotifications();
      if (revision === notificationRevisionRef.current) {
        setNotifications(loadedNotifications);
      }
    } catch (loadError) {
      if (revision === notificationRevisionRef.current) {
        setError(loadError.message || 'Could not load notifications.');
      }
    } finally {
      if (revision === notificationRevisionRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadNotifications(notificationRevision);
    }, [loadNotifications, notificationRevision])
  );

  const openNotification = async (notification) => {
    try {
      if (!notification.isRead) {
        await notificationService.markAsRead(notification.id);
        setNotifications((items) =>
          items.map((item) =>
            item.id === notification.id ? { ...item, isRead: true } : item
          )
        );
      }

      if (notification.referenceType === 'CHAT' && notification.referenceId) {
        router.push({
          pathname: '/chat/[id]',
          params: { id: String(notification.referenceId) },
        });
      } else if (notification.referenceType === 'MARKETPLACE' && notification.referenceId) {
        router.push({
          pathname: '/productDetails',
          params: { id: String(notification.referenceId) },
        });
      }
    } catch (openError) {
      Alert.alert('Could not open notification', openError.message);
    }
  };

  const renderNotification = ({ item }) => (
    <TouchableOpacity
      accessibilityRole="button"
      activeOpacity={0.75}
      onPress={() => openNotification(item)}
      style={[styles.notification, !item.isRead && styles.unreadNotification]}
    >
      <View style={styles.iconCircle}>
        <Ionicons
          name={item.type === 'NEW_MESSAGE' ? 'chatbubble-ellipses' : 'notifications'}
          size={20}
          color="#2563EB"
        />
      </View>
      <View style={styles.notificationCopy}>
        <Text style={styles.notificationTitle}>{item.title}</Text>
        <Text style={styles.notificationContent}>{item.content}</Text>
        <Text style={styles.timestamp}>{formatCreatedAt(item.createdAt)}</Text>
      </View>
      {!item.isRead ? <View style={styles.unreadDot} /> : null}
    </TouchableOpacity>
  );

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <View style={styles.header}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={() => router.back()}
          style={styles.backButton}
        >
          <Ionicons name="arrow-back" size={23} color="#0F172A" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Notifications</Text>
        <View style={styles.headerSpacer} />
      </View>

      {loading ? (
        <View style={styles.centerContent}>
          <ActivityIndicator size="large" color="#2563EB" />
        </View>
      ) : error ? (
        <View style={styles.centerContent}>
          <Text style={styles.emptyTitle}>Could not load notifications</Text>
          <Text style={styles.emptyMessage}>{error}</Text>
          <TouchableOpacity
            onPress={() => loadNotifications(notificationRevisionRef.current)}
            style={styles.retryButton}
          >
            <Text style={styles.retryText}>Try again</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          contentContainerStyle={
            notifications.length ? styles.listContent : styles.emptyListContent
          }
          data={notifications}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderNotification}
          ListEmptyComponent={
            <View style={styles.centerContent}>
              <Ionicons name="notifications-off-outline" size={42} color="#94A3B8" />
              <Text style={styles.emptyTitle}>All caught up</Text>
              <Text style={styles.emptyMessage}>New notifications will appear here.</Text>
            </View>
          }
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  header: {
    height: 58,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  backButton: { width: 40, height: 40, justifyContent: 'center' },
  headerTitle: { color: '#0F172A', fontSize: 18, fontWeight: '700' },
  headerSpacer: { width: 40 },
  listContent: { padding: 16, gap: 10 },
  emptyListContent: { flexGrow: 1 },
  notification: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: 14,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  unreadNotification: { borderColor: '#BFDBFE', backgroundColor: '#EFF6FF' },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#DBEAFE',
    marginRight: 12,
  },
  notificationCopy: { flex: 1 },
  notificationTitle: { color: '#0F172A', fontSize: 15, fontWeight: '700' },
  notificationContent: { marginTop: 4, color: '#475569', fontSize: 14, lineHeight: 20 },
  timestamp: { marginTop: 7, color: '#64748B', fontSize: 12 },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#2563EB',
    marginLeft: 8,
    marginTop: 5,
  },
  centerContent: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  emptyTitle: { marginTop: 12, color: '#0F172A', fontSize: 17, fontWeight: '700' },
  emptyMessage: { marginTop: 6, color: '#64748B', fontSize: 14, textAlign: 'center' },
  retryButton: {
    marginTop: 16,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 9,
    backgroundColor: '#2563EB',
  },
  retryText: { color: '#FFFFFF', fontSize: 14, fontWeight: '600' },
});
