import { apiRequest } from './api';

function routeId(value) {
  return ['number', 'string'].includes(typeof value) && /^[1-9]\d*$/.test(String(value)) &&
    Number.isSafeInteger(Number(value)) ? String(value) : null;
}

export function notificationRoute(notification) {
  const id = routeId(notification.referenceId);
  switch (notification.referenceType) {
    case 'SUPPORT':
      return id && { pathname: '/supportChat', params: { id } };
    case 'CHAT':
      return id && { pathname: '/chat/[id]', params: { id } };
    case 'RENTAL_CHAT': {
      const bookingId = routeId(notification.bookingId);
      return id && bookingId && { pathname: '/rentalChat', params: { bookingId } };
    }
    case 'MARKETPLACE':
      return id && {
        pathname: notification.title === 'New product review' ? '/productReviews' : '/productDetails',
        params: { id },
      };
    case 'PROVIDER_BOOKING':
      return id && { pathname: '/providerRequestDetails', params: { id } };
    case 'BOOKING_REVIEW':
    case 'RENTER_BOOKING':
      return id && { pathname: '/rentalRequestDetails', params: { id } };
    case 'RENTAL':
      return id && { pathname: '/rentalDetails', params: { id } };
    case 'PROVIDER_PROFILE':
      return '/profile';
    default:
      return null;
  }
}

const notificationService = {
  async getNotifications() {
    const response = await apiRequest('/notifications', { method: 'GET' });
    if (!Array.isArray(response?.data)) {
      throw new Error('Invalid notifications response from server.');
    }
    return response.data;
  },

  async markAsRead(notificationId) {
    const response = await apiRequest(`/notifications/${notificationId}/read`, {
      method: 'PATCH',
    });
    if (response?.data?.isRead !== true) {
      throw new Error('The server did not confirm the notification was read.');
    }
  },
};

export default notificationService;
