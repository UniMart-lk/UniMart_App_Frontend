import { apiRequest } from './api';

const providerService = {
  async getPublicProfile(providerId) {
    const numericId = Number(providerId);
    if (!Number.isInteger(numericId) || numericId < 1) {
      throw new Error('Provider ID must be a positive integer.');
    }

    const response = await apiRequest(`/providers/${numericId}`, { method: 'GET' });
    if (!response?.data?.provider) {
      throw new Error('Provider profile was not returned by the server.');
    }
    return response.data;
  },

  async getDashboard() {
    const response = await apiRequest('/providers/dashboard', { method: 'GET' });
    return response?.data;
  },
};

export default providerService;
