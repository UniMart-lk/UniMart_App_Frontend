import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Switch,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme } from '@/context/ThemeContext';
import {
  DEFAULT_PRIVACY_SETTINGS,
  loadPrivacySettings,
  updatePrivacySettings,
} from '@/services/profileSettingsService';
import { saveReadNotificationIds } from '@/services/storage';

const PRIVACY_ITEMS = [
  {
    key: 'showPhoneNumber',
    icon: 'call-outline',
    title: 'Show Phone Number',
    description: 'Allow confirmed renters or providers to view and call your contact number.',
  },
  {
    key: 'showEmailAddress',
    icon: 'mail-outline',
    title: 'Show Email Address',
    description: 'Display your university email on your public provider profile.',
  },
  {
    key: 'showUniversityBadge',
    icon: 'school-outline',
    title: 'Show University Verification Badge',
    description: 'Display your verified student or provider badge on listings and chats.',
  },
  {
    key: 'allowDirectMessages',
    icon: 'chatbubble-ellipses-outline',
    title: 'Allow Direct Messages',
    description: 'Let verified UniMart students send inquiries about your listings.',
  },
  {
    key: 'readReceipts',
    icon: 'checkmark-done-outline',
    title: 'Chat Read Receipts',
    description: 'Show when you have read incoming booking or marketplace messages.',
  },
];

export default function PrivacySettingsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { colors } = useAppTheme();

  const [settings, setSettings] = useState(DEFAULT_PRIVACY_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      const saved = await loadPrivacySettings();
      setSettings(saved);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadSettings();
    }, [loadSettings])
  );

  const handleToggle = async (key, value) => {
    const next = { ...settings, [key]: value };
    setSettings(next);
    setSaving(true);
    try {
      await updatePrivacySettings(next);
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefaults = () => {
    Alert.alert(
      'Reset Privacy Settings',
      'Restore all privacy options to their recommended UniMart defaults?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reset',
          onPress: async () => {
            setSettings(DEFAULT_PRIVACY_SETTINGS);
            await updatePrivacySettings(DEFAULT_PRIVACY_SETTINGS);
          },
        },
      ]
    );
  };

  const handleClearNotificationHistory = async () => {
    await saveReadNotificationIds([]);
    Alert.alert('Cache Cleared', 'Local notification read history has been reset.');
  };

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
        <Text style={[styles.headerTitle, { color: colors.text }]}>Privacy Settings</Text>
        <View style={styles.statusRight}>
          {saving ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : (
            <Ionicons name="shield-checkmark-outline" size={20} color={colors.success} />
          )}
        </View>
      </View>

      {loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: Math.max(insets.bottom, 28) },
          ]}
          showsVerticalScrollIndicator={false}
        >
          <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>
            PROFILE & CONTACT VISIBILITY
          </Text>

          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            {PRIVACY_ITEMS.map((item, idx) => (
              <React.Fragment key={item.key}>
                <View style={styles.settingRow}>
                  <View
                    style={[
                      styles.iconWrap,
                      { backgroundColor: colors.surfaceAlt },
                    ]}
                  >
                    <Ionicons name={item.icon} size={18} color={colors.primary} />
                  </View>
                  <View style={styles.settingInfo}>
                    <Text style={[styles.settingTitle, { color: colors.text }]}>
                      {item.title}
                    </Text>
                    <Text style={[styles.settingDesc, { color: colors.textSecondary }]}>
                      {item.description}
                    </Text>
                  </View>
                  <Switch
                    value={Boolean(settings[item.key])}
                    onValueChange={(val) => handleToggle(item.key, val)}
                    trackColor={{ false: colors.switchTrackOff, true: colors.primary }}
                    thumbColor={settings[item.key] ? '#FFFFFF' : colors.switchThumbOff}
                  />
                </View>
                {idx < PRIVACY_ITEMS.length - 1 && (
                  <View style={[styles.divider, { backgroundColor: colors.divider }]} />
                )}
              </React.Fragment>
            ))}
          </View>

          <Text style={[styles.sectionTitle, { color: colors.textSecondary, marginTop: 20 }]}>
            ACCOUNT SECURITY & DATA
          </Text>

          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <TouchableOpacity
              style={styles.actionRow}
              onPress={() => router.push('/forgot-password')}
              activeOpacity={0.75}
            >
              <View style={[styles.iconWrap, { backgroundColor: colors.surfaceAlt }]}>
                <Ionicons name="key-outline" size={18} color={colors.icon} />
              </View>
              <View style={styles.settingInfo}>
                <Text style={[styles.settingTitle, { color: colors.text }]}>Change Password</Text>
                <Text style={[styles.settingDesc, { color: colors.textSecondary }]}>
                  Reset or update your account password via OTP verification
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </TouchableOpacity>

            <View style={[styles.divider, { backgroundColor: colors.divider }]} />

            <TouchableOpacity
              style={styles.actionRow}
              onPress={handleClearNotificationHistory}
              activeOpacity={0.75}
            >
              <View style={[styles.iconWrap, { backgroundColor: colors.surfaceAlt }]}>
                <Ionicons name="trash-outline" size={18} color={colors.icon} />
              </View>
              <View style={styles.settingInfo}>
                <Text style={[styles.settingTitle, { color: colors.text }]}>
                  Clear Local Read History
                </Text>
                <Text style={[styles.settingDesc, { color: colors.textSecondary }]}>
                  Reset cached notification read flags stored on this device
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </TouchableOpacity>

            <View style={[styles.divider, { backgroundColor: colors.divider }]} />

            <TouchableOpacity
              style={styles.actionRow}
              onPress={handleResetDefaults}
              activeOpacity={0.75}
            >
              <View style={[styles.iconWrap, { backgroundColor: colors.dangerBg }]}>
                <Ionicons name="refresh-outline" size={18} color={colors.danger} />
              </View>
              <View style={styles.settingInfo}>
                <Text style={[styles.settingTitle, { color: colors.danger }]}>
                  Reset Privacy Defaults
                </Text>
                <Text style={[styles.settingDesc, { color: colors.textSecondary }]}>
                  Restore recommended campus safety visibility preferences
                </Text>
              </View>
            </TouchableOpacity>
          </View>
        </ScrollView>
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
  statusRight: {
    width: 36,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    padding: 16,
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.6,
    marginBottom: 8,
    marginLeft: 4,
  },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 12,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 12,
  },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  settingInfo: {
    flex: 1,
  },
  settingTitle: {
    fontSize: 14.5,
    fontWeight: '600',
    marginBottom: 2,
  },
  settingDesc: {
    fontSize: 12.5,
    lineHeight: 17,
  },
  divider: {
    height: 1,
  },
});
