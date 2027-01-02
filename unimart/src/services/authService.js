import { Platform } from 'react-native';
import { File } from 'expo-file-system';
import { apiRequest } from './api';
import {
  saveToken,
  saveUser,
  clearAuth,
  getUser,
  getToken,
  setOnboardingCompleted,
  isOnboardingCompleted,
  setHasAccount,
  hasExistingAccount,
  setProfileCompleted,
  isProfileCompletedStorage,
  getStoredBadgeType,
} from './storage';

/**
 * Auth Service module for UniMart
 */
const authService = {
  /**
   * Health check for backend server
   */
  async checkHealth() {
    return await apiRequest('/health', { method: 'GET' });
  },

  /**
   * Authenticate user with email and password
   * @param {string} email
   * @param {string} password
   * @returns {Promise<{ token: string, user: object }>}
   */
  async login(email, password) {
    const trimmedEmail = email?.trim();

    if (!trimmedEmail || !password) {
      throw new Error('Please enter both email and password.');
    }

    const response = await apiRequest('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        email: trimmedEmail,
        password: password,
      }),
    });

    const token = response?.data?.token;
    const user = response?.data?.user;

    if (!token) {
      throw new Error('No authentication token received from server.');
    }

    // Persist token and user in secure storage
    await saveToken(token);
    if (user) {
      await saveUser(user);
      const resolvedBadge =
        user.role === 'PROVIDER'
          ? user.providerProfile?.providerType || 'STUDENT_PROVIDER'
          : user.userProfile?.userType === 'EXTERNAL'
            ? 'EXTERNAL_PROVIDER'
            : 'STUDENT';
      await setProfileCompleted(Boolean(user.userProfile?.isCompleted), resolvedBadge);
    }

    // Mark account exists and onboarding completed so welcome screens are never shown again
    await setHasAccount(true);
    await setOnboardingCompleted();

    return { token, user };
  },

  /**
   * Sign in or register using a Google ID token
   * @param {{ idToken: string, role?: string, providerType?: string }} payload
   */
  async googleLogin({ idToken, role = 'USER', providerType = null }) {
    const response = await apiRequest('/auth/google', {
      method: 'POST',
      body: JSON.stringify({ idToken, role, providerType }),
    });

    const token = response?.data?.token;
    const user = response?.data?.user;
    const isNewUser = Boolean(response?.data?.isNewUser);

    if (!token) {
      throw new Error('No authentication token received from server.');
    }

    await saveToken(token);
    if (user) {
      await saveUser(user);
      const resolvedBadge =
        user.role === 'PROVIDER'
          ? user.providerProfile?.providerType || 'STUDENT_PROVIDER'
          : user.userProfile?.userType === 'EXTERNAL'
            ? 'EXTERNAL_PROVIDER'
            : 'STUDENT';
      await setProfileCompleted(Boolean(user.userProfile?.isCompleted), resolvedBadge);
    }

    await setHasAccount(true);
    await setOnboardingCompleted();

    return { token, user, isNewUser };
  },

  /**
   * Send a 6-digit registration verification OTP to email
   * @param {string} email
   */
  async sendVerificationOtp(email) {
    return await apiRequest('/auth/send-verification-otp', {
      method: 'POST',
      body: JSON.stringify({ email: email?.trim() }),
    });
  },

  /**
   * Request a 6-digit password reset verification code via email
   * @param {string} email
   */
  async forgotPassword(email) {
    return await apiRequest('/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email: email?.trim() }),
    });
  },

  /**
   * Verify the 6-digit password reset OTP code
   * @param {string} email
   * @param {string} code
   */
  async verifyResetCode(email, code) {
    return await apiRequest('/auth/verify-reset-code', {
      method: 'POST',
      body: JSON.stringify({
        email: email?.trim(),
        code: code?.toString().trim(),
      }),
    });
  },

  /**
   * Reset password using verified OTP session
   * @param {{ email: string, newPassword: string, resetToken?: string, code?: string }} data
   */
  async resetPassword({ email, newPassword, resetToken, code }) {
    return await apiRequest('/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({
        email: email?.trim(),
        newPassword,
        resetToken,
        code,
      }),
    });
  },

  /**
   * Register a new user and persist credentials
   * @param {object} registrationData
   * @returns {Promise<{ token: string, user: object }>}
   */
  async register(registrationData) {
    const response = await apiRequest('/auth/register', {
      method: 'POST',
      body: JSON.stringify(registrationData),
    });

    const token = response?.data?.token;
    const user = response?.data?.user;

    if (token) {
      await saveToken(token);
    }
    if (user) {
      await saveUser(user);
      const resolvedBadge =
        user.role === 'PROVIDER'
          ? user.providerProfile?.providerType || 'STUDENT_PROVIDER'
          : user.userProfile?.userType === 'EXTERNAL'
            ? 'EXTERNAL_PROVIDER'
            : 'STUDENT';
      await setProfileCompleted(Boolean(user.userProfile?.isCompleted), resolvedBadge);
    }

    // Mark account exists and onboarding completed so welcome screens are never shown again
    await setHasAccount(true);
    await setOnboardingCompleted();

    return { token, user };
  },

  /**
   * Fetch current authenticated user profile
   * @returns {Promise<object>}
   */
  async getCurrentUser() {
    try {
      const response = await apiRequest('/auth/me', { method: 'GET' });
      const user = response?.data?.user;
      if (user) {
        // If profile was completed on device, ensure completion is preserved
        const completedOnDevice = await isProfileCompletedStorage();
        if (completedOnDevice) {
          if (!user.userProfile) user.userProfile = {};
          user.userProfile.isCompleted = true;
        }
        await saveUser(user);
        return user;
      }
    } catch (err) {
      // Return null on network error to allow using local stored user
    }
    return null;
  },

  /**
   * Update profile details and persist locally and on backend
   * @param {object} profileData
   */
  async updateProfile(profileData, evidence = null) {
    const detectedBadge = profileData.badgeType || (
      profileData.isProvider
        ? (profileData.providerType === 'EXTERNAL_PROVIDER' ? 'EXTERNAL_PROVIDER' : 'STUDENT_PROVIDER')
        : 'STUDENT'
    );

    const storedBeforeUpdate = await getUser();
    const profilePhotoChanged =
      profileData.profilePictureUrl !== undefined &&
      profileData.profilePictureUrl !== storedBeforeUpdate?.userProfile?.profilePictureUrl;

    try {
      let body = JSON.stringify(profileData);
      if (evidence) {
        const form = new FormData();
        form.append('profile', body);
        if (Platform.OS === 'web') {
          const blob = evidence.file || await (await fetch(evidence.uri)).blob();
          form.append('evidence', blob, evidence.name);
        } else {
          const file = new File(evidence.uri);
          form.append('evidence', {
            uri: evidence.uri,
            name: evidence.name,
            type: evidence.mimeType,
            bytes: () => file.bytes(),
          });
        }
        body = form;
      }
      const response = await apiRequest('/auth/profile', {
        method: 'PUT',
        body,
        timeoutMs: evidence ? 90000 : 12000,
      });

      const updatedUser = response?.data?.user;
      if (evidence && !updatedUser?.providerProfile?.verificationDocUrl?.startsWith('user-verification-documents/')) {
        throw new Error('Document upload was not confirmed. Please try again.');
      }
      if (updatedUser) {
        if (!updatedUser.userProfile) updatedUser.userProfile = {};
        updatedUser.userProfile.isCompleted = true;
        await saveUser(updatedUser);
        await setProfileCompleted(true, detectedBadge);
        return {
          user: updatedUser,
          cleanupWarning: response?.data?.cleanupWarning || null,
        };
      }
    } catch (err) {
      if (evidence || profilePhotoChanged || err?.status) throw err;
      console.log('Backend profile sync failed or offline, updating locally:', err.message);
    }

    // Merge into local storage as fallback
    await setProfileCompleted(true, detectedBadge);
    const currentUser = (await getUser()) || {};
    const mergedUser = {
      ...currentUser,
      contactNumber: profileData.contactNumber || currentUser.contactNumber,
      role: profileData.isProvider ? 'PROVIDER' : (currentUser.role || 'USER'),
      userProfile: {
        ...(currentUser.userProfile || {}),
        fullName: profileData.fullName || currentUser.userProfile?.fullName,
        contactNumber: profileData.contactNumber || currentUser.userProfile?.contactNumber,
        userType: profileData.isProvider
          ? (profileData.providerType === 'EXTERNAL_PROVIDER' ? 'EXTERNAL' : 'STUDENT')
          : (detectedBadge === 'EXTERNAL' ? 'EXTERNAL' : 'STUDENT'),
        university: profileData.university !== undefined ? profileData.university : currentUser.userProfile?.university,
        faculty: profileData.faculty !== undefined ? profileData.faculty : currentUser.userProfile?.faculty,
        universityIdNumber: profileData.studentRegistrationNumber || currentUser.userProfile?.universityIdNumber,
        studentEvidenceUrl: profileData.studentEvidenceUrl || currentUser.userProfile?.studentEvidenceUrl,
        nicNumber: profileData.nicNumber !== undefined ? profileData.nicNumber : currentUser.userProfile?.nicNumber,
        dateOfBirth: profileData.dateOfBirth !== undefined ? profileData.dateOfBirth : currentUser.userProfile?.dateOfBirth,
        profilePictureUrl:
          profileData.profilePictureUrl !== undefined
            ? profileData.profilePictureUrl
            : currentUser.userProfile?.profilePictureUrl,
        isCompleted: true,
      },
      providerProfile:
        currentUser.providerProfile || profileData.isProvider
          ? {
              ...(currentUser.providerProfile || {}),
              providerType:
                profileData.providerType ||
                currentUser.providerProfile?.providerType ||
                (profileData.isProvider ? 'STUDENT_PROVIDER' : undefined),
              displayName:
                profileData.providerDisplayName ||
                currentUser.providerProfile?.displayName ||
                profileData.fullName,
              description: profileData.description || currentUser.providerProfile?.description,
              businessName: profileData.businessName || currentUser.providerProfile?.businessName,
              serviceArea: profileData.serviceArea || currentUser.providerProfile?.serviceArea,
            }
          : undefined,
    };

    await saveUser(mergedUser);
    return { user: mergedUser, cleanupWarning: null };
  },

  async uploadProfilePhoto(asset) {
    if (!asset?.uri) {
      throw new Error('Select a profile photo to upload.');
    }

    const formData = new FormData();
    const fileName = asset.fileName || `profile-photo-${Date.now()}.jpg`;
    if (Platform.OS === 'web') {
      let file = asset.file;
      if (!file) {
        const imageResponse = await fetch(asset.uri);
        if (!imageResponse.ok) {
          throw new Error('Could not read the selected profile photo.');
        }
        file = await imageResponse.blob();
      }
      formData.append('image', file, fileName);
    } else {
      const imageFile = new File(asset.uri);
      formData.append('image', {
        name: fileName,
        type: asset.mimeType || 'image/jpeg',
        bytes: () => imageFile.bytes(),
      });
    }

    const response = await apiRequest('/auth/profile/photo', {
      method: 'POST',
      body: formData,
      timeoutMs: 60000,
    });
    const imageUrl = response?.data?.imageUrl;
    if (typeof imageUrl !== 'string' || !imageUrl) {
      throw new Error('The server did not return the saved profile photo URL.');
    }

    const currentUser = (await getUser()) || {};
    await saveUser({
      ...currentUser,
      userProfile: {
        ...(currentUser.userProfile || {}),
        profilePictureUrl: imageUrl,
      },
    });

    return {
      imageUrl,
      cleanupWarning: response?.data?.cleanupWarning || null,
    };
  },

  /**
   * Retrieve cached user from local storage
   */
  async getStoredUser() {
    return await getUser();
  },

  /**
   * Retrieve cached token from local storage
   */
  async getStoredToken() {
    return await getToken();
  },

  /**
   * Check if user has an active session
   */
  async isAuthenticated() {
    const token = await getToken();
    return !!token;
  },

  /**
   * Log out and clear local credentials
   */
  async logout() {
    await clearAuth();
  },

  /**
   * Check if user already has an account on this app
   */
  async hasExistingAccount() {
    return await hasExistingAccount();
  },

  /**
   * Check if onboarding has already been completed / seen
   */
  async isOnboardingCompleted() {
    return await isOnboardingCompleted();
  },

  /**
   * Mark onboarding as completed
   */
  async setOnboardingCompleted() {
    return await setOnboardingCompleted();
  },

  /**
   * Check if profile has been marked completed on device
   */
  async isProfileCompleted() {
    return await isProfileCompletedStorage();
  },

  /**
   * Mark profile as completed on device
   */
  async setProfileCompleted(completed = true, badgeType = null) {
    return await setProfileCompleted(completed, badgeType);
  },

  /**
   * Get stored badge type
   */
  async getStoredBadgeType() {
    return await getStoredBadgeType();
  },
};

export default authService;
