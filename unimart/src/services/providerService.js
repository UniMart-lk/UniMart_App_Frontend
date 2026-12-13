import { apiRequest } from './api';

const providerService = {
  async getDashboard() {
    const response = await apiRequest('/providers/dashboard', { method: 'GET' });
    return response?.data;
  },
};

export default providerService;
