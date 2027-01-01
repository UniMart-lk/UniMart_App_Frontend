import { resetFeedCache } from './feedCache';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { avatarUri, photoPreview, warmPhotos } from './photoCache';

const TOKEN_KEY = 'unimart_auth_token';
const USER_KEY = 'unimart_user_data';
const ONBOARDING_COMPLETED_KEY = 'unimart_onboarding_completed';
const HAS_ACCOUNT_KEY = 'unimart_has_account';
const PROFILE_COMPLETED_KEY = 'unimart_profile_completed';
const USER_BADGE_TYPE_KEY = 'unimart_user_badge_type';
const THEME_MODE_KEY = 'unimart_theme_mode';
const PRIVACY_SETTINGS_KEY = 'unimart_privacy_settings';
const NOTIFICATION_PREFS_KEY = 'unimart_notification_prefs';
const READ_NOTIFICATION_IDS_KEY = 'unimart_read_notification_ids';

/**
 * Check if SecureStore is available on the current platform
 */
const isSecureStoreAvailable = Platform.OS !== 'web';

let sessionUser = null;
let userVersion = 0;
export const getCachedUser = () => sessionUser;

function rememberUser(user) {
  const photo = avatarUri(user);
  if (photo && photo !== avatarUri(sessionUser)) warmPhotos([photoPreview(photo)]);
  if (!user || (sessionUser && sessionUser.id !== user.id)) resetFeedCache();
  sessionUser = user;
  userVersion++;
}

/**
 * Save JWT Auth Token
 * @param {string} token
 */
export async function saveToken(token) {
  rememberUser(null);
  try {
    if (isSecureStoreAvailable) {
      await SecureStore.setItemAsync(TOKEN_KEY, token);
    } else {
      localStorage.setItem(TOKEN_KEY, token);
    }
    return true;
  } catch (error) {
    console.error('Error saving auth token:', error);
    return false;
  }
}

/**
 * Retrieve JWT Auth Token
 * @returns {Promise<string|null>}
 */
export async function getToken() {
  try {
    if (isSecureStoreAvailable) {
      return await SecureStore.getItemAsync(TOKEN_KEY);
    } else {
      return localStorage.getItem(TOKEN_KEY);
    }
  } catch (error) {
    console.error('Error retrieving auth token:', error);
    return null;
  }
}

/**
 * Remove JWT Auth Token
 */
export async function removeToken() {
  rememberUser(null);
  try {
    if (isSecureStoreAvailable) {
      await SecureStore.deleteItemAsync(TOKEN_KEY);
    } else {
      localStorage.removeItem(TOKEN_KEY);
    }
    return true;
  } catch (error) {
    console.error('Error deleting auth token:', error);
    return false;
  }
}

/**
 * Save user profile info
 * @param {object} user
 */
export async function saveUser(user) {
  try {
    const serialized = JSON.stringify(user);
    if (isSecureStoreAvailable) {
      await SecureStore.setItemAsync(USER_KEY, serialized);
    } else {
      localStorage.setItem(USER_KEY, serialized);
    }
    rememberUser(user);
    return true;
  } catch (error) {
    console.error('Error saving user data:', error);
    return false;
  }
}

/**
 * Retrieve user profile info
 * @returns {Promise<object|null>}
 */
export async function getUser() {
  const version = userVersion;
  try {
    const raw = isSecureStoreAvailable
      ? await SecureStore.getItemAsync(USER_KEY)
      : localStorage.getItem(USER_KEY);
    const user = raw ? JSON.parse(raw) : null;
    if (version === userVersion) rememberUser(user);
    return sessionUser;
  } catch (error) {
    console.error('Error retrieving user data:', error);
    return null;
  }
}

/**
 * Remove user profile info
 */
export async function removeUser() {
  rememberUser(null);
  try {
    if (isSecureStoreAvailable) {
      await SecureStore.deleteItemAsync(USER_KEY);
    } else {
      localStorage.removeItem(USER_KEY);
    }
    return true;
  } catch (error) {
    console.error('Error deleting user data:', error);
    return false;
  }
}

/**
 * Clear all authentication data (logout)
 */
export async function clearAuth() {
  await removeToken();
  await removeUser();
  try {
    if (isSecureStoreAvailable) {
      await SecureStore.deleteItemAsync(PROFILE_COMPLETED_KEY);
      await SecureStore.deleteItemAsync(USER_BADGE_TYPE_KEY);
    } else {
      localStorage.removeItem(PROFILE_COMPLETED_KEY);
      localStorage.removeItem(USER_BADGE_TYPE_KEY);
    }
  } catch (e) {
    // ignore
  }
}

/**
 * Mark user profile as completed and record their badge type
 * @param {boolean} completed
 * @param {string|null} badgeType ('STUDENT', 'STUDENT_PROVIDER', or 'EXTERNAL_PROVIDER')
 */
export async function setProfileCompleted(completed = true, badgeType = null) {
  try {
    const val = completed ? 'true' : 'false';
    if (isSecureStoreAvailable) {
      await SecureStore.setItemAsync(PROFILE_COMPLETED_KEY, val);
      if (badgeType) {
        await SecureStore.setItemAsync(USER_BADGE_TYPE_KEY, badgeType);
      }
    } else {
      localStorage.setItem(PROFILE_COMPLETED_KEY, val);
      if (badgeType) {
        localStorage.setItem(USER_BADGE_TYPE_KEY, badgeType);
      }
    }
    return true;
  } catch (error) {
    console.error('Error saving profile completion state:', error);
    return false;
  }
}

/**
 * Check if profile completion is verified
 * @returns {Promise<boolean>}
 */
export async function isProfileCompletedStorage() {
  try {
    const val = isSecureStoreAvailable
      ? await SecureStore.getItemAsync(PROFILE_COMPLETED_KEY)
      : localStorage.getItem(PROFILE_COMPLETED_KEY);
    return val === 'true';
  } catch (error) {
    return false;
  }
}

/**
 * Get stored user badge type
 * @returns {Promise<string|null>}
 */
export async function getStoredBadgeType() {
  try {
    return isSecureStoreAvailable
      ? await SecureStore.getItemAsync(USER_BADGE_TYPE_KEY)
      : localStorage.getItem(USER_BADGE_TYPE_KEY);
  } catch (error) {
    return null;
  }
}

/**
 * Mark onboarding as completed (only show once)
 */
export async function setOnboardingCompleted() {
  try {
    if (isSecureStoreAvailable) {
      await SecureStore.setItemAsync(ONBOARDING_COMPLETED_KEY, 'true');
    } else {
      localStorage.setItem(ONBOARDING_COMPLETED_KEY, 'true');
    }
    return true;
  } catch (error) {
    console.error('Error setting onboarding status:', error);
    return false;
  }
}

/**
 * Check if onboarding was already completed / seen
 * @returns {Promise<boolean>}
 */
export async function isOnboardingCompleted() {
  try {
    const val = isSecureStoreAvailable
      ? await SecureStore.getItemAsync(ONBOARDING_COMPLETED_KEY)
      : localStorage.getItem(ONBOARDING_COMPLETED_KEY);
    return val === 'true';
  } catch (error) {
    console.error('Error checking onboarding status:', error);
    return false;
  }
}

/**
 * Mark that an account exists on this device
 * @param {boolean} hasAccount
 */
export async function setHasAccount(hasAccount = true) {
  try {
    const val = hasAccount ? 'true' : 'false';
    if (isSecureStoreAvailable) {
      await SecureStore.setItemAsync(HAS_ACCOUNT_KEY, val);
    } else {
      localStorage.setItem(HAS_ACCOUNT_KEY, val);
    }
    return true;
  } catch (error) {
    console.error('Error setting hasAccount status:', error);
    return false;
  }
}

/**
 * Check if user already has an account on this app
 * @returns {Promise<boolean>}
 */
export async function hasExistingAccount() {
  try {
    // 1. Direct key check
    const val = isSecureStoreAvailable
      ? await SecureStore.getItemAsync(HAS_ACCOUNT_KEY)
      : localStorage.getItem(HAS_ACCOUNT_KEY);
    if (val === 'true') return true;

    // 2. Check if a stored user exists
    const user = await getUser();
    if (user && (user.id || user.email)) return true;

    // 3. Check if a token exists
    const token = await getToken();
    if (token) return true;

    return false;
  } catch (error) {
    console.error('Error checking existing account:', error);
    return false;
  }
}

async function setStorageItem(key, value) {
  try {
    if (isSecureStoreAvailable) {
      await SecureStore.setItemAsync(key, value);
    } else {
      localStorage.setItem(key, value);
    }
    return true;
  } catch (error) {
    console.error(`Error saving ${key}:`, error);
    return false;
  }
}

async function getStorageItem(key) {
  try {
    return isSecureStoreAvailable
      ? await SecureStore.getItemAsync(key)
      : localStorage.getItem(key);
  } catch (error) {
    console.error(`Error reading ${key}:`, error);
    return null;
  }
}

export async function saveThemeMode(mode) {
  return await setStorageItem(THEME_MODE_KEY, mode === 'dark' ? 'dark' : 'light');
}

export async function getThemeMode() {
  const val = await getStorageItem(THEME_MODE_KEY);
  return val === 'dark' ? 'dark' : 'light';
}

export async function savePrivacySettings(settings) {
  return await setStorageItem(PRIVACY_SETTINGS_KEY, JSON.stringify(settings));
}

export async function getPrivacySettings() {
  const raw = await getStorageItem(PRIVACY_SETTINGS_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export async function saveNotificationPrefs(prefs) {
  return await setStorageItem(NOTIFICATION_PREFS_KEY, JSON.stringify(prefs));
}

export async function getNotificationPrefs() {
  const raw = await getStorageItem(NOTIFICATION_PREFS_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export async function saveReadNotificationIds(ids) {
  const list = Array.isArray(ids) ? ids.slice(0, 100) : [];
  return await setStorageItem(READ_NOTIFICATION_IDS_KEY, JSON.stringify(list));
}

export async function getReadNotificationIds() {
  const raw = await getStorageItem(READ_NOTIFICATION_IDS_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function getChatCutoffs(userId) {
  const stored = await getStorageItem(`chat.clearedThrough.${userId}`);
  return stored ? JSON.parse(stored) : {};
}

export async function saveChatCutoffs(userId, cutoffs) {
  return setStorageItem(`chat.clearedThrough.${userId}`, JSON.stringify(cutoffs));
}
