import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Switch,
  ActivityIndicator,
  Modal,
  Alert,
  BackHandler,
  RefreshControl,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import AppImage from '../../../../components/AppImage';
import VerificationDocument, { verificationReference } from '../../../../components/VerificationDocument';
import authService from '@/services/authService';
import bookingService from '@/services/bookingService';
import { homeService } from '@/services/homeService';
import { fetchNotifications } from '@/services/profileSettingsService';
import providerService from '@/services/providerService';
import { useAppTheme } from '@/context/ThemeContext';
import { useChat } from '@/features/chat/ChatContext';
import BottomNav from '@/components/BottomNav';
import { isUniversityEmail, parseUniversityEmail } from './StudentDetailsScreen';

const DEFAULT_AVATAR_IMAGE = require('../../../../../assets/images/student_avatar.jpg');

function isValidAvatarUri(value) {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  return (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('file://') ||
    trimmed.startsWith('content://') ||
    trimmed.startsWith('data:')
  );
}

export default function ProfileScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { isDarkMode, setDarkMode, colors } = useAppTheme();
  const { unreadTotal: chatUnreadTotal, refreshUnreadCount } = useChat();

  const [user, setUser] = useState(null);
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [profileCompletedLocal, setProfileCompletedLocal] = useState(false);
  const [storedBadge, setStoredBadge] = useState(null);
  const [liveRentalsCount, setLiveRentalsCount] = useState(0);
  const [backendMessagesCount, setBackendMessagesCount] = useState(0);
  const [unreadNotificationsCount, setUnreadNotificationsCount] = useState(0);
  const [failedAvatarUri, setFailedAvatarUri] = useState(null);
  const [providerStats, setProviderStats] = useState(null);

  const unreadMessagesCount =
    chatUnreadTotal > 0 ? chatUnreadTotal : backendMessagesCount;

  const loadLiveStats = useCallback(async (activeUser) => {
    const providerFlag =
      activeUser?.role === 'PROVIDER' || Boolean(activeUser?.providerProfile);

    const [countsResult, notifResult, providerBookingsResult] = await Promise.allSettled([
      homeService.getNotificationCount(),
      fetchNotifications({ isProvider: providerFlag }),
      providerFlag ? bookingService.getProviderBookings({ limit: 50 }) : Promise.resolve(null),
    ]);

    if (countsResult.status === 'fulfilled' && countsResult.value) {
      const msgCount = Number(countsResult.value.unreadMessages ?? 0);
      setBackendMessagesCount(Number.isFinite(msgCount) && msgCount > 0 ? msgCount : 0);
      refreshUnreadCount?.();

      const backendNotifCount = Number(countsResult.value.unreadNotifications ?? 0);
      if (Number.isFinite(backendNotifCount) && backendNotifCount > 0) {
        setUnreadNotificationsCount(backendNotifCount);
      } else if (notifResult.status === 'fulfilled') {
        setUnreadNotificationsCount(Number(notifResult.value?.unreadCount ?? 0));
      }
    } else if (notifResult.status === 'fulfilled') {
      setUnreadNotificationsCount(Number(notifResult.value?.unreadCount ?? 0));
    }

    if (providerFlag && providerBookingsResult.status === 'fulfilled' && providerBookingsResult.value) {
      const payload = providerBookingsResult.value?.data;
      const list = Array.isArray(payload?.bookings)
        ? payload.bookings
        : Array.isArray(payload)
          ? payload
          : [];
      const totalFromApi = payload?.totalCount ?? payload?.total ?? list.length;
      setLiveRentalsCount(Number.isFinite(Number(totalFromApi)) ? Number(totalFromApi) : 0);
    }
  }, [refreshUnreadCount]);

  const loadUserData = useCallback(async ({ isRefresh = false } = {}) => {
    if (isRefresh) setRefreshing(true);
    try {
      // 1. Check local device completion flag & stored badge
      const comp = await authService.isProfileCompleted();
      const badge = await authService.getStoredBadgeType();
      if (comp) setProfileCompletedLocal(true);
      if (badge) setStoredBadge(badge);

      let resolvedUser = null;

      // 2. Try locally cached user
      const stored = await authService.getStoredUser();
      if (stored) {
        resolvedUser = stored;
        setUser(stored);
        if (stored?.userProfile?.isCompleted) {
          setProfileCompletedLocal(true);
        }
      }

      // 3. Fetch fresh user profile from backend API
      const fresh = await authService.getCurrentUser();
      if (fresh) {
        resolvedUser = fresh;
        setUser(fresh);
        if (fresh?.userProfile?.isCompleted) {
          setProfileCompletedLocal(true);
        }
        const resolvedBadge =
          fresh.role === 'PROVIDER'
            ? fresh.providerProfile?.providerType || 'STUDENT_PROVIDER'
            : fresh.userProfile?.userType === 'EXTERNAL'
              ? 'EXTERNAL_PROVIDER'
              : 'STUDENT';
        setStoredBadge(resolvedBadge);
      }

      // 4. Load live stats, unread messages, and notification counts
      await loadLiveStats(resolvedUser);

      if (resolvedUser?.role === 'PROVIDER' || resolvedUser?.providerProfile) {
        try {
          setProviderStats(await providerService.getDashboard());
        } catch (error) {
          console.warn('Failed to load provider profile statistics:', error.message);
          setProviderStats(null);
        }
      } else {
        setProviderStats(null);
      }
    } catch (err) {
      console.log('Error loading profile info:', err.message);
    } finally {
      if (isRefresh) setRefreshing(false);
    }
  }, [loadLiveStats]);

  // Refresh profile data when screen comes into focus
  useFocusEffect(
    useCallback(() => {
      loadUserData();
      const onBackPress = () => {
        router.replace('/marketplace');
        return true;
      };
      const subscription = BackHandler.addEventListener('hardwareBackPress', onBackPress);
      return () => subscription.remove();
    }, [loadUserData, router])
  );

  const handleLogoutConfirm = async () => {
    setLoggingOut(true);
    try {
      await authService.logout();
      setProfileCompletedLocal(false);
      setStoredBadge(null);
      setShowLogoutModal(false);
      router.replace('/login');
    } catch (error) {
      console.error('Logout error:', error);
      setShowLogoutModal(false);
      router.replace('/login');
    } finally {
      setLoggingOut(false);
    }
  };

  // User Type: STUDENT, STUDENT_PROVIDER, or EXTERNAL_PROVIDER
  // Always trust backend profile fields first before falling back to local cache or email domain
  const explicitProviderType = String(user?.providerProfile?.providerType || '').toUpperCase();
  const explicitUserType = String(user?.userProfile?.userType || '').toUpperCase();

  const isExplicitBuyer = user?.role === 'USER' && !user?.providerProfile;

  let isExternal = false;
  if (isExplicitBuyer) {
    isExternal = explicitUserType === 'EXTERNAL';
  } else if (explicitProviderType.includes('STUDENT')) {
    isExternal = false;
  } else if (explicitProviderType.includes('EXTERNAL')) {
    isExternal = true;
  } else if (explicitUserType === 'STUDENT') {
    isExternal = false;
  } else if (explicitUserType === 'EXTERNAL') {
    isExternal = true;
  } else if (storedBadge === 'STUDENT_PROVIDER' || storedBadge === 'STUDENT') {
    isExternal = false;
  } else if (storedBadge === 'EXTERNAL_PROVIDER') {
    isExternal = true;
  } else {
    isExternal =
      user?.role === 'PROVIDER' &&
      !user?.email?.includes('.ac.lk') &&
      !user?.email?.includes('student');
  }

  const isProvider =
    !isExplicitBuyer &&
    (isExternal ||
      explicitProviderType.length > 0 ||
      storedBadge === 'STUDENT_PROVIDER' ||
      user?.role === 'PROVIDER' ||
      Boolean(user?.providerProfile));

  const userType = isProvider
    ? isExternal
      ? 'EXTERNAL_PROVIDER'
      : 'STUDENT_PROVIDER'
    : 'STUDENT';

  const displayEmail =
    user?.email ||
    (isExternal
      ? 'nimal@provider.demo.example'
      : isProvider
      ? 'amaya@student.demo.example'
      : '22cse0373@ms.sab.ac.lk');

  const displayPhone =
    user?.contactNumber ||
    user?.userProfile?.contactNumber ||
    (isExternal ? '+94 77 345 6789' : '+94 77 123 4567');

  // Automatically parse email to derive registration number (e.g. 22CSE0373)
  const parsedUni = parseUniversityEmail(displayEmail);
  const regNumber = parsedUni.regNumber;

  // Real full name check: must be entered and not equal to registration number
  const rawFullName = user?.userProfile?.fullName?.trim();
  const hasRealFullName = Boolean(
    rawFullName &&
    rawFullName.toUpperCase() !== regNumber.toUpperCase() &&
    rawFullName.toLowerCase() !== displayEmail.split('@')[0].toLowerCase()
  );

  // Student ID document check: verify if student uploaded student ID
  const studentIdDoc = user?.userProfile?.studentEvidenceUrl || user?.providerProfile?.verificationDocUrl;
  const hasUploadedStudentId = Boolean(studentIdDoc && studentIdDoc.trim());

  // Default shows registration number for campus email or email prefix for normal email until real full name is added
  const displayName = hasRealFullName
    ? rawFullName
    : isExternal
    ? (user?.userProfile?.fullName || displayEmail.split('@')[0])
    : parsedUni.isMatched
    ? regNumber
    : (user?.userProfile?.fullName || displayEmail.split('@')[0]);

  // Profile completion status:
  // - Student provider (with uni email): requires real full name AND uploaded student ID
  // - External provider: requires real full name
  // - Student buyer (normal user with uni email): requires full name, contact, university, faculty
  // - Normal buyer (normal user with normal email): requires full name, contact, ID number, date of birth
  const hasUniEmail = isUniversityEmail(displayEmail);
  const hasContact = Boolean((user?.contactNumber || user?.userProfile?.contactNumber || '').trim());
  const isCompletedFlag = Boolean(user?.userProfile?.isCompleted || profileCompletedLocal);

  let isProfileCompleted = false;
  if (!isProvider && hasUniEmail) {
    isProfileCompleted = Boolean(
      hasRealFullName &&
        hasContact &&
        user?.userProfile?.university?.trim() &&
        user?.userProfile?.faculty?.trim() &&
        isCompletedFlag
    );
  } else if (!isProvider && !hasUniEmail) {
    isProfileCompleted = Boolean(
      hasRealFullName &&
        hasContact &&
        user?.userProfile?.nicNumber?.trim() &&
        user?.userProfile?.dateOfBirth &&
        isCompletedFlag
    );
  } else if (!isExternal) {
    isProfileCompleted = Boolean(
      hasRealFullName &&
        hasContact &&
        user?.userProfile?.university?.trim() &&
        user?.userProfile?.faculty?.trim() &&
        user?.userProfile?.universityIdNumber?.trim() &&
        hasUploadedStudentId &&
        isCompletedFlag
    );
  } else {
    isProfileCompleted = Boolean(
      hasRealFullName &&
        hasContact &&
        hasUploadedStudentId &&
        isCompletedFlag
    );
  }

  // Providers require Admin approval (verificationStatus === 'VERIFIED') before badges unlock
  const providerVerificationStatus =
    user?.providerProfile?.verificationStatus || 'PENDING';
  const isProviderAdminVerified = providerVerificationStatus === 'VERIFIED';
  const isAccountVerified = isProvider
    ? Boolean(isProfileCompleted && isProviderAdminVerified)
    : isProfileCompleted;

  const rawAvatarUri =
    user?.userProfile?.profilePictureUrl ||
    user?.userProfile?.avatarUrl ||
    user?.providerProfile?.avatarUrl ||
    user?.avatarUrl ||
    user?.avatar ||
    null;

  const trimmedAvatarUri = typeof rawAvatarUri === 'string' ? rawAvatarUri.trim() : '';
  const showRemoteAvatar = isValidAvatarUri(trimmedAvatarUri) && failedAvatarUri !== trimmedAvatarUri;

  const listingsCount = Number(
    providerStats?.soldItemsCount ??
      user?.providerProfile?.totalListings ??
      user?.providerProfile?.listingsCount ??
      0
  );
  const backendRentalsCount =
    providerStats?.rentalsCount ??
    user?.providerProfile?.totalRentals ??
    user?.providerProfile?.rentalsCount ??
    user?.providerProfile?.completedRentals;
  const rentalsCount =
    backendRentalsCount !== undefined && backendRentalsCount !== null
      ? Number(backendRentalsCount)
      : liveRentalsCount;

  const rawRating =
    providerStats?.rating ??
    user?.providerProfile?.averageRating ??
    user?.providerProfile?.rating ??
    user?.providerProfile?.ratingScore ??
    user?.rating;
  const numericRating = Number(rawRating);
  const ratingScore =
    Number.isFinite(numericRating) && numericRating > 0
      ? numericRating.toFixed(1)
      : '0.0';

  return (
    <View style={[styles.container, { backgroundColor: colors.background, paddingTop: insets.top }]}>
      <StatusBar style={colors.statusBarStyle} translucent backgroundColor="transparent" />

      {/* 1. TOP HEADER */}
      <View
        style={[
          styles.header,
          { backgroundColor: colors.surface, borderBottomColor: colors.divider },
        ]}
      >
        <Text style={[styles.headerTitle, { color: colors.text }]}>My Profile</Text>

        <TouchableOpacity
          style={styles.editHeaderBtn}
          onPress={() => router.push('/editProfile')}
          activeOpacity={0.7}
          accessibilityLabel="Edit Profile"
        >
          <Ionicons name="pencil" size={20} color={colors.text} />
        </TouchableOpacity>
      </View>

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadUserData({ isRefresh: true })}
            colors={[colors.primary]}
            tintColor={colors.primary}
          />
        }
      >
        {/* 2. USER AVATAR & IDENTITY SECTION */}
        <View style={styles.profileSection}>
          <View style={styles.avatarWrapper}>
            <AppImage
              source={showRemoteAvatar ? { uri: trimmedAvatarUri } : DEFAULT_AVATAR_IMAGE}
              style={[styles.avatarImage, { backgroundColor: colors.border }]}
              resizeMode="cover"
              onError={() => setFailedAvatarUri(trimmedAvatarUri)}
            />
            {/* Circular badge on avatar: shown for providers once profile is completed & admin verified */}
            {isProvider && isAccountVerified && (
              <View
                style={[
                  styles.avatarBadgeCircle,
                  { borderColor: colors.surface },
                  isExternal && { backgroundColor: '#00A8C6' },
                  !isExternal && userType === 'STUDENT_PROVIDER' && { backgroundColor: '#8B5CF6' },
                ]}
              >
                <Ionicons
                  name={isExternal ? 'earth' : 'school'}
                  size={13}
                  color="#FFFFFF"
                />
              </View>
            )}
          </View>

          {/* User Name */}
          <Text style={[styles.userNameText, { color: colors.text }]}>{displayName}</Text>

          {/* User Email & Phone */}
          <Text style={[styles.userEmailText, { color: colors.textSecondary }]}>{displayEmail}</Text>
          <Text style={[styles.userPhoneText, { color: colors.textSecondary }]}>{displayPhone}</Text>

          {/* Verification & Account Type Badges */}
          {isAccountVerified ? (
            <View style={styles.badgesRow}>
              {isProvider && (
                isExternal ? (
                  <View style={styles.externalProviderPill}>
                    <Ionicons name="earth" size={13} color="#FFFFFF" style={{ marginRight: 6 }} />
                    <Text style={styles.badgePillText}>External</Text>
                  </View>
                ) : (
                  <View style={styles.studentPill}>
                    <Ionicons name="school" size={13} color="#FFFFFF" style={{ marginRight: 6 }} />
                    <Text style={styles.badgePillText}>Student</Text>
                  </View>
                )
              )}
              <View style={styles.verifiedPill}>
                <Ionicons name="checkmark-circle" size={13} color="#FFFFFF" style={{ marginRight: 5 }} />
                <Text style={styles.badgePillText}>Verified</Text>
              </View>
            </View>
          ) : (
            <View
              style={[
                styles.notVerifiedPill,
                { backgroundColor: colors.surface, borderColor: colors.textMuted },
              ]}
            >
              <Ionicons name="shield" size={13} color={colors.textSecondary} style={{ marginRight: 6 }} />
              <Text style={[styles.notVerifiedText, { color: colors.textSecondary }]}>Not verified</Text>
            </View>
          )}
        </View>

        {/* 3. STATS SUMMARY CARD: Rendered for Providers (Items Sold, Rentals, Rating) */}
        {isProvider && (
          <TouchableOpacity
            style={[
              styles.statsCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
            activeOpacity={0.8}
            onPress={() => router.push('/providerDashboard')}
            accessibilityRole="button"
            accessibilityLabel="Open my dashboard"
          >
            <View style={styles.statCol}>
              <Text style={[styles.statNumber, { color: colors.text }]}>{listingsCount}</Text>
              <Text style={[styles.statLabel, { color: colors.textSecondary }]}>Listings</Text>
            </View>

            <View style={[styles.statDivider, { backgroundColor: colors.border }]} />

            <View style={styles.statCol}>
              <Text style={[styles.statNumber, { color: colors.text }]}>{rentalsCount}</Text>
              <Text style={[styles.statLabel, { color: colors.textSecondary }]}>Rentals</Text>
            </View>

            <View style={[styles.statDivider, { backgroundColor: colors.border }]} />

            <View style={styles.statCol}>
              <View style={styles.ratingNumberRow}>
                <Text style={[styles.statNumber, { color: colors.text }]}>{ratingScore}</Text>
                <Ionicons name="star" size={14} color="#F59E0B" style={{ marginLeft: 3, marginTop: 2 }} />
              </View>
              <Text style={[styles.statLabel, { color: colors.textSecondary }]}>Rating</Text>
            </View>
          </TouchableOpacity>
        )}

        {/* 4. INCOMPLETE PROFILE OR PENDING ADMIN VERIFICATION BANNER */}
        {!isProfileCompleted ? (
          <View
            style={[
              styles.incompleteBannerCard,
              { backgroundColor: colors.warningBg, borderColor: colors.warningBorder },
            ]}
          >
            <View style={styles.incompleteBannerTop}>
              <View style={[styles.incompleteIconBox, { backgroundColor: colors.warningIconBg }]}>
                <Ionicons name="alert-circle" size={20} color={colors.warning} />
              </View>
              <View style={styles.incompleteTextContainer}>
                <Text style={[styles.incompleteBannerTitle, { color: colors.warningTitle }]}>
                  Complete Your Profile
                </Text>
                <Text style={[styles.incompleteBannerMessage, { color: colors.warningText }]}>
                  {isProvider
                    ? 'Complete your profile first without completing the detail you can not able to sell or rent vehicales/product.'
                    : 'Complete your profile first without completing the detail you can not able to buy or rent.'}
                </Text>
              </View>
            </View>

            <TouchableOpacity
              style={styles.incompleteActionButton}
              onPress={() => router.push('/editProfile')}
              activeOpacity={0.85}
            >
              <Ionicons name="create-outline" size={15} color="#FFFFFF" style={{ marginRight: 6 }} />
              <Text style={styles.incompleteActionText}>Complete Profile Now</Text>
              <Ionicons name="chevron-forward" size={15} color="#FFFFFF" style={{ marginLeft: 4 }} />
            </TouchableOpacity>
          </View>
        ) : (
          isProvider &&
          !isProviderAdminVerified && (
            <View
              style={[
                styles.incompleteBannerCard,
                { backgroundColor: colors.warningBg, borderColor: colors.warningBorder },
              ]}
            >
              <View style={styles.incompleteBannerTop}>
                <View style={[styles.incompleteIconBox, { backgroundColor: colors.warningIconBg }]}>
                  <Ionicons
                    name={providerVerificationStatus === 'REJECTED' ? 'close-circle' : 'time'}
                    size={20}
                    color={providerVerificationStatus === 'REJECTED' ? colors.danger : colors.warning}
                  />
                </View>
                <View style={styles.incompleteTextContainer}>
                  <Text style={[styles.incompleteBannerTitle, { color: colors.warningTitle }]}>
                    {providerVerificationStatus === 'REJECTED'
                      ? 'Verification Rejected'
                      : 'Pending Admin Approval'}
                  </Text>
                  <Text style={[styles.incompleteBannerMessage, { color: colors.warningText }]}>
                    {providerVerificationStatus === 'REJECTED'
                      ? user?.providerProfile?.rejectionReason ||
                        'Your verification request was not approved. Please update your details and resubmit.'
                      : 'Your provider profile is submitted and waiting for admin approval. Your provider badges will appear once approved.'}
                  </Text>
                </View>
              </View>

              {providerVerificationStatus === 'REJECTED' && (
                <TouchableOpacity
                  style={styles.incompleteActionButton}
                  onPress={() => router.push('/editProfile')}
                  activeOpacity={0.85}
                >
                  <Ionicons name="create-outline" size={15} color="#FFFFFF" style={{ marginRight: 6 }} />
                  <Text style={styles.incompleteActionText}>Update Profile</Text>
                  <Ionicons name="chevron-forward" size={15} color="#FFFFFF" style={{ marginLeft: 4 }} />
                </TouchableOpacity>
              )}
            </View>
          )
        )}

        {/* 5. CONSOLIDATED MENU CARD */}
        <View
          style={[
            styles.menuCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          {/* Row 1: Edit Profile */}
          <TouchableOpacity
            style={styles.menuRow}
            onPress={() => router.push('/editProfile')}
            activeOpacity={0.7}
          >
            <View style={styles.menuIconBox}>
              <Ionicons name="person" size={20} color={colors.icon} />
            </View>
            <Text style={[styles.menuRowTitle, { color: colors.text }]}>Edit Profile</Text>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </TouchableOpacity>

          <View style={[styles.menuDivider, { backgroundColor: colors.divider }]} />

          {/* Row 2: My Bookings (Provider) or My Requests (Buyer) */}
          <TouchableOpacity
            style={styles.menuRow}
            onPress={() => router.push('/myBookings')}
            activeOpacity={0.7}
          >
            <View style={styles.menuIconBox}>
              <Ionicons name="calendar" size={20} color={colors.icon} />
            </View>
            <Text style={[styles.menuRowTitle, { color: colors.text }]}>
              {isProvider ? 'My Bookings' : 'My Requests'}
            </Text>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </TouchableOpacity>

          <View style={[styles.menuDivider, { backgroundColor: colors.divider }]} />

          {/* Provider Row: Incoming Rental Requests */}
          {isProvider && (
            <>
              <TouchableOpacity
                style={styles.menuRow}
                onPress={() => router.push('/providerBookings')}
                activeOpacity={0.7}
              >
                <View style={styles.menuIconBox}>
                  <Ionicons name="clipboard" size={20} color={colors.primary} />
                </View>
                <Text style={[styles.menuRowTitle, { color: colors.text }]}>
                  Incoming Rental Requests
                </Text>
                <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
              </TouchableOpacity>
              <View style={[styles.menuDivider, { backgroundColor: colors.divider }]} />
            </>
          )}

          {/* Row 3: Verification Status (Shown for Student Buyer) */}
          {!isProvider && (
            <>
              <TouchableOpacity
                style={styles.menuRow}
                onPress={() => {
                  if (!isProfileCompleted) {
                    router.push('/editProfile');
                  } else {
                    Alert.alert('Verification Status', 'Your account is verified.');
                  }
                }}
                activeOpacity={0.7}
              >
                <View style={styles.menuIconBox}>
                  <Ionicons name="shield-checkmark" size={20} color={colors.icon} />
                </View>
                <Text style={[styles.menuRowTitle, { color: colors.text }]}>
                  Verification Status
                </Text>
                <Text style={[styles.verificationStatusValue, { color: colors.textSecondary }]}>
                  {isProfileCompleted ? 'Verified' : 'Not verified'}
                </Text>
                <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
              </TouchableOpacity>
              <View style={[styles.menuDivider, { backgroundColor: colors.divider }]} />
            </>
          )}

          {verificationReference(user) && (
            <>
              <VerificationDocument reference={verificationReference(user)} color={colors.primary} />
              <View style={[styles.menuDivider, { backgroundColor: colors.divider }]} />
            </>
          )}

          {/* Row 4: Messages */}
          <TouchableOpacity
            style={styles.menuRow}
            onPress={() => router.push('/chat')}
            activeOpacity={0.7}
          >
            <View style={styles.menuIconBox}>
              <Ionicons name="chatbubble" size={20} color={colors.icon} />
            </View>
            <Text style={[styles.menuRowTitle, { color: colors.text }]}>Messages</Text>
            {unreadMessagesCount > 0 && (
              <View style={styles.messagesBadge}>
                <Text style={styles.messagesBadgeText}>
                  {unreadMessagesCount > 99 ? '99+' : unreadMessagesCount}
                </Text>
              </View>
            )}
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </TouchableOpacity>

          <View style={[styles.menuDivider, { backgroundColor: colors.divider }]} />

          {/* Row 5: Notifications */}
          <TouchableOpacity
            style={styles.menuRow}
            onPress={() => router.push('/notifications')}
            activeOpacity={0.7}
          >
            <View style={styles.menuIconBox}>
              <Ionicons name="notifications" size={20} color={colors.icon} />
            </View>
            <Text style={[styles.menuRowTitle, { color: colors.text }]}>Notifications</Text>
            {unreadNotificationsCount > 0 && (
              <View style={styles.messagesBadge}>
                <Text style={styles.messagesBadgeText}>
                  {unreadNotificationsCount > 99 ? '99+' : unreadNotificationsCount}
                </Text>
              </View>
            )}
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </TouchableOpacity>

          <View style={[styles.menuDivider, { backgroundColor: colors.divider }]} />

          {/* Row 6: Privacy Settings */}
          <TouchableOpacity
            style={styles.menuRow}
            onPress={() => router.push('/privacy-settings')}
            activeOpacity={0.7}
          >
            <View style={styles.menuIconBox}>
              <Ionicons name="lock-closed" size={20} color={colors.icon} />
            </View>
            <Text style={[styles.menuRowTitle, { color: colors.text }]}>Privacy Settings</Text>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </TouchableOpacity>

          <View style={[styles.menuDivider, { backgroundColor: colors.divider }]} />

          {/* Row 7: Help & Support */}
          <TouchableOpacity
            style={styles.menuRow}
            onPress={() =>
              Alert.alert(
                'Help & Support',
                'Need assistance? Contact UniMart Support team at support@unimart.lk'
              )
            }
            activeOpacity={0.7}
          >
            <View style={styles.menuIconBox}>
              <Ionicons name="help-circle" size={20} color={colors.icon} />
            </View>
            <Text style={[styles.menuRowTitle, { color: colors.text }]}>Help & Support</Text>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </TouchableOpacity>

          <View style={[styles.menuDivider, { backgroundColor: colors.divider }]} />

          {/* Row 8: Dark Mode */}
          <View style={styles.menuRow}>
            <View style={styles.menuIconBox}>
              <Ionicons name="moon" size={20} color={colors.icon} />
            </View>
            <Text style={[styles.menuRowTitle, { color: colors.text }]}>Dark Mode</Text>
            <Switch
              value={isDarkMode}
              onValueChange={setDarkMode}
              trackColor={{ false: colors.switchTrackOff, true: colors.primary }}
              thumbColor={isDarkMode ? '#FFFFFF' : colors.switchThumbOff}
              ios_backgroundColor={colors.switchTrackOff}
              style={{ transform: [{ scaleX: 0.9 }, { scaleY: 0.9 }] }}
            />
          </View>

          <View style={[styles.menuDivider, { backgroundColor: colors.divider }]} />

          {/* Row 9: Log Out */}
          <TouchableOpacity
            style={styles.menuRow}
            onPress={() => setShowLogoutModal(true)}
            activeOpacity={0.7}
          >
            <View style={styles.menuIconBox}>
              <Ionicons name="log-out-outline" size={22} color={colors.danger} />
            </View>
            <Text style={[styles.menuRowTitle, { color: colors.danger }]}>Log Out</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      {/* 6. LOGOUT CONFIRMATION MODAL */}
      <Modal
        visible={showLogoutModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowLogoutModal(false)}
      >
        <TouchableOpacity
          style={[styles.modalBackdrop, { backgroundColor: colors.modalBackdrop }]}
          activeOpacity={1}
          onPress={() => setShowLogoutModal(false)}
        >
          <View style={[styles.logoutModalCard, { backgroundColor: colors.surface }]}>
            <View style={[styles.logoutModalIconBox, { backgroundColor: colors.dangerBg }]}>
              <Ionicons name="log-out-outline" size={30} color={colors.danger} />
            </View>

            <Text style={[styles.logoutModalTitle, { color: colors.text }]}>Log Out</Text>
            <Text style={[styles.logoutModalMessage, { color: colors.textSecondary }]}>
              Are you sure you want to log out of UniMart?
            </Text>

            <View style={styles.logoutModalButtonsRow}>
              <TouchableOpacity
                style={[
                  styles.cancelModalBtn,
                  { backgroundColor: colors.background, borderColor: colors.border },
                ]}
                onPress={() => setShowLogoutModal(false)}
                activeOpacity={0.7}
                disabled={loggingOut}
              >
                <Text style={[styles.cancelModalBtnText, { color: colors.textSecondary }]}>
                  Cancel
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.confirmLogoutBtn}
                onPress={handleLogoutConfirm}
                activeOpacity={0.85}
                disabled={loggingOut}
              >
                {loggingOut ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <Text style={styles.confirmLogoutBtnText}>Log Out</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* 7. BOTTOM NAVIGATION BAR */}
      <BottomNav activeTab="profile" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 14,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.3,
  },
  editHeaderBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 28,
  },
  profileSection: {
    alignItems: 'center',
    paddingTop: 20,
    paddingBottom: 16,
  },
  avatarWrapper: {
    width: 94,
    height: 94,
    borderRadius: 47,
    position: 'relative',
    marginBottom: 12,
  },
  avatarImage: {
    width: 94,
    height: 94,
    borderRadius: 47,
    backgroundColor: '#E2E8F0',
  },
  avatarBadgeCircle: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    backgroundColor: '#8B5CF6',
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2.5,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  userNameText: {
    fontSize: 22,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.3,
    marginBottom: 4,
  },
  userEmailText: {
    fontSize: 14,
    color: '#64748B',
    marginBottom: 2,
    fontWeight: '400',
  },
  userPhoneText: {
    fontSize: 14,
    color: '#64748B',
    marginBottom: 14,
    fontWeight: '400',
  },
  badgesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
    justifyContent: 'center',
  },
  studentPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#8B5CF6',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 20,
  },
  studentBuyerVerifiedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#059669',
    paddingHorizontal: 16,
    paddingVertical: 5.5,
    borderRadius: 20,
  },
  studentBuyerVerifiedText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '700',
  },
  studentProviderPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#6366F1',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 20,
  },
  externalProviderPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#00A8C6',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 20,
  },
  verifiedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#059669',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 20,
  },
  badgePillText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '700',
  },
  notVerifiedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#94A3B8',
    paddingHorizontal: 14,
    paddingVertical: 5,
    borderRadius: 20,
    alignSelf: 'center',
  },
  notVerifiedText: {
    color: '#475569',
    fontSize: 12.5,
    fontWeight: '600',
  },
  // Incomplete Banner
  incompleteBannerCard: {
    backgroundColor: '#FFFBEB',
    marginHorizontal: 16,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: '#FDE68A',
    padding: 16,
    marginBottom: 16,
    shadowColor: '#D97706',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 2,
  },
  incompleteBannerTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  incompleteIconBox: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#FEF3C7',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
    marginTop: 2,
  },
  incompleteTextContainer: {
    flex: 1,
  },
  incompleteBannerTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#92400E',
    marginBottom: 3,
  },
  incompleteBannerMessage: {
    fontSize: 13,
    color: '#78350F',
    fontWeight: '500',
    lineHeight: 18,
  },
  incompleteActionButton: {
    backgroundColor: '#D97706',
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  incompleteActionText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '700',
  },
  // Stats Card
  statsCard: {
    backgroundColor: '#FFFFFF',
    marginHorizontal: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    flexDirection: 'row',
    paddingVertical: 16,
    alignItems: 'center',
    marginBottom: 16,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 6,
    elevation: 1,
  },
  statCol: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statNumber: {
    fontSize: 22,
    fontWeight: '800',
    color: '#0F172A',
  },
  ratingNumberRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  statLabel: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 4,
    fontWeight: '500',
  },
  statDivider: {
    width: 1,
    height: 32,
    backgroundColor: '#E2E8F0',
  },
  // Menu Card
  menuCard: {
    backgroundColor: '#FFFFFF',
    marginHorizontal: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 1,
    marginBottom: 16,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 15,
  },
  menuIconBox: {
    width: 28,
    alignItems: 'flex-start',
  },
  menuRowTitle: {
    flex: 1,
    fontSize: 15,
    fontWeight: '600',
    color: '#0F172A',
    marginLeft: 6,
  },
  verificationStatusValue: {
    fontSize: 14,
    color: '#64748B',
    fontWeight: '500',
    marginRight: 8,
  },
  messagesBadge: {
    backgroundColor: '#EF4444',
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },
  messagesBadgeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  logoutTitle: {
    color: '#EF4444',
  },
  menuDivider: {
    height: 1,
    backgroundColor: '#F1F5F9',
  },
  // Logout Modal
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  logoutModalCard: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    paddingHorizontal: 24,
    paddingTop: 24,
    paddingBottom: 20,
    alignItems: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.15,
    shadowRadius: 20,
    elevation: 6,
  },
  logoutModalIconBox: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#FEF2F2',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  logoutModalTitle: {
    fontSize: 19,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 6,
  },
  logoutModalMessage: {
    fontSize: 14,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 22,
  },
  logoutModalButtonsRow: {
    flexDirection: 'row',
    gap: 12,
    width: '100%',
  },
  cancelModalBtn: {
    flex: 1,
    height: 46,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F8FAFC',
  },
  cancelModalBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#475569',
  },
  confirmLogoutBtn: {
    flex: 1,
    height: 46,
    borderRadius: 12,
    backgroundColor: '#EF4444',
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmLogoutBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
