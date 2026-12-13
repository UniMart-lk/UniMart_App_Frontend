import { apiRequest } from './api';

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
