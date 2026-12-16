import { notificationRoute } from './notificationService';
import { apiRequest } from './api';
import bookingService from './bookingService';
import { homeService } from './homeService';
import {
  getNotificationPrefs,
  saveNotificationPrefs,
  getPrivacySettings,
  savePrivacySettings,
  getReadNotificationIds,
  saveReadNotificationIds,
} from './storage';

export const DEFAULT_NOTIFICATION_PREFS = {
  bookingUpdates: true,
  messageAlerts: true,
  rentalReminders: true,
  marketingUpdates: false,
};

export const DEFAULT_PRIVACY_SETTINGS = {
  showPhoneNumber: true,
  showEmailAddress: false,
  showUniversityBadge: true,
  allowDirectMessages: true,
  readReceipts: true,
};

function buildBookingNotification(booking, perspective, readSet) {
  const status = String(booking?.status || 'PENDING').toUpperCase();
  const titleText = booking?.rentalListing?.title || booking?.listing?.title || 'Rental Item';
  const bookingRef = booking?.bookingNumber || `UB-${booking?.id}`;
  const id = `${perspective}-${booking?.id}-${status}`;
  const createdAt = booking?.updatedAt || booking?.createdAt || booking?.startDate || new Date().toISOString();

  if (perspective === 'provider') {
    const renterName =
      booking?.renter?.userProfile?.fullName ||
      booking?.renter?.fullName ||
      booking?.renter?.name ||
      'A student';

    const messageByStatus = {
      PENDING: `${renterName} requested to rent "${titleText}" (#${bookingRef}).`,
      ACCEPTED: `You accepted ${renterName}'s booking for "${titleText}" (#${bookingRef}).`,
      COMPLETED: `Rental "${titleText}" (#${bookingRef}) was marked completed.`,
      REJECTED: `Booking #${bookingRef} for "${titleText}" was declined.`,
      CANCELLED: `${renterName} cancelled booking #${bookingRef} for "${titleText}".`,
    };

    return {
      id,
      title:
        status === 'PENDING'
          ? 'New Rental Request'
          : `Booking ${status.charAt(0) + status.slice(1).toLowerCase()}`,
      message: messageByStatus[status] || `Update on booking #${bookingRef}.`,
      createdAt,
      isRead: status !== 'PENDING' || readSet.has(id),
      type: 'provider_booking',
      route: '/bookingRequests',
    };
  }

  const messageByStatus = {
    PENDING: `Your booking request #${bookingRef} for "${titleText}" is awaiting provider approval.`,
    ACCEPTED: `Great news! Booking #${bookingRef} for "${titleText}" was accepted.`,
    COMPLETED: `Your rental for "${titleText}" (#${bookingRef}) is completed.`,
    REJECTED: `Booking #${bookingRef} for "${titleText}" was declined by the provider.`,
    CANCELLED: `Booking #${bookingRef} for "${titleText}" has been cancelled.`,
  };

  return {
    id,
    title:
      status === 'ACCEPTED'
        ? 'Booking Confirmed'
        : status === 'REJECTED'
          ? 'Booking Declined'
          : status === 'COMPLETED'
            ? 'Rental Completed'
            : 'Booking Update',
    message: messageByStatus[status] || `Update on booking #${bookingRef}.`,
    createdAt,
    isRead: readSet.has(id),
    type: 'student_booking',
    route: '/myRentalRequests',
  };
}

/**
 * Fetch user notifications from backend, falling back to live booking activity if /notifications is unavailable.
 */
export async function fetchNotifications({ isProvider = false } = {}) {
  const [counts, readIds] = await Promise.all([
    homeService.getNotificationCount(),
    getReadNotificationIds(),
  ]);
  const readSet = new Set(readIds);

  try {
    const response = await apiRequest('/notifications', { method: 'GET' });
    const rawList = Array.isArray(response?.data?.notifications)
      ? response.data.notifications
      : Array.isArray(response?.data)
        ? response.data
        : null;

    if (rawList) {
      const items = rawList.map((n, index) => {
        const id = String(n.id || `notif-${index}`);
        return {
          id,
          title: n.title || 'UniMart Notification',
          message: n.content || n.message || n.body || '',
          createdAt: n.createdAt || new Date().toISOString(),
          isRead: Boolean(n.isRead || n.read || readSet.has(id)),
          type: n.type || 'general',
          route: notificationRoute(n),
        };
      });
      const unreadCount =
        typeof counts?.unreadNotifications === 'number' && counts.unreadNotifications > 0
          ? counts.unreadNotifications
          : items.filter((item) => !item.isRead).length;
      return { items, unreadCount, source: 'backend' };
    }
  } catch {
    // Fall back to synthesizing live notifications from bookings endpoints
  }

  const derived = [];
  try {
    const myRes = await bookingService.getMyBookings({ limit: 15 });
    const myList = Array.isArray(myRes?.data?.bookings)
      ? myRes.data.bookings
      : Array.isArray(myRes?.data)
        ? myRes.data
        : [];
    myList.forEach((b) => {
      derived.push(buildBookingNotification(b, 'student', readSet));
    });
  } catch {
    // Ignore if unauthenticated or offline
  }

  if (isProvider) {
    try {
      const provRes = await bookingService.getProviderBookings({ limit: 15 });
      const provList = Array.isArray(provRes?.data?.bookings)
        ? provRes.data.bookings
        : Array.isArray(provRes?.data)
          ? provRes.data
          : [];
      provList.forEach((b) => {
        derived.push(buildBookingNotification(b, 'provider', readSet));
      });
    } catch {
      // Ignore if offline
    }
  }

  derived.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const unreadFromItems = derived.filter((item) => !item.isRead).length;
  const unreadCount =
    typeof counts?.unreadNotifications === 'number' && counts.unreadNotifications > 0
      ? counts.unreadNotifications
      : unreadFromItems;

  return { items: derived, unreadCount, source: 'bookings' };
}

export async function markNotificationAsRead(notificationId) {
  const existing = await getReadNotificationIds();
  if (!existing.includes(notificationId)) {
    await saveReadNotificationIds([notificationId, ...existing]);
  }
  try {
    await apiRequest(`/notifications/${encodeURIComponent(String(notificationId))}/read`, {
      method: 'PATCH',
    });
  } catch {
    // Local read tracking already updated
  }
}

export async function markAllNotificationsAsRead(notificationIds = []) {
  const existing = await getReadNotificationIds();
  const merged = Array.from(new Set([...notificationIds, ...existing]));
  await saveReadNotificationIds(merged);
  try {
    await apiRequest('/notifications/read-all', { method: 'PATCH' });
  } catch {
    // Local read tracking already updated
  }
}

export async function loadNotificationPrefs() {
  const saved = await getNotificationPrefs();
  return { ...DEFAULT_NOTIFICATION_PREFS, ...(saved || {}) };
}

export async function updateNotificationPrefs(prefs) {
  const merged = { ...DEFAULT_NOTIFICATION_PREFS, ...prefs };
  await saveNotificationPrefs(merged);
  try {
    await apiRequest('/auth/notification-preferences', {
      method: 'PUT',
      body: JSON.stringify(merged),
    });
  } catch {
    // Local preference saved cleanly
  }
  return merged;
}

export async function loadPrivacySettings() {
  const saved = await getPrivacySettings();
  return { ...DEFAULT_PRIVACY_SETTINGS, ...(saved || {}) };
}

export async function updatePrivacySettings(settings) {
  const merged = { ...DEFAULT_PRIVACY_SETTINGS, ...settings };
  await savePrivacySettings(merged);
  try {
    await apiRequest('/auth/privacy-settings', {
      method: 'PUT',
      body: JSON.stringify(merged),
    });
  } catch {
    // Local privacy settings saved cleanly
  }
  return merged;
}
