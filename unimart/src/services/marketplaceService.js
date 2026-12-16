import { Platform } from 'react-native';
import { File } from 'expo-file-system';
import { apiRequest } from './api';

/**
 * Marketplace Service module for UniMart
 * Handles communication with the backend marketplace endpoints
 */
const marketplaceService = {
  async getEditableReviews() {
    const response = await apiRequest('/reviews/mine/editable', { method: 'GET' });
    return response.data;
  },

  async editReview(id, rating, comment) {
    return apiRequest(`/reviews/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ rating, comment }),
    });
  },

  async removeReview(id) {
    return apiRequest(`/reviews/${id}`, { method: 'DELETE' });
  },

  async reportProduct(id, reasonType, note) {
    return apiRequest(`/marketplace/${id}/reports`, {
      method: 'POST',
      body: JSON.stringify({ reasonType, note }),
    });
  },

  /**
   * Fetch marketplace product feed with optional filters
   * @param {Object} params - { category, search, sort, maxPrice, conditions, minRating, providerType }
   * @returns {Promise<Array>} List of formatted product objects
   */
  async getProducts(params = {}) {
    const queryParams = new URLSearchParams();

    if (params.category && params.category !== 'All') {
      queryParams.append('category', params.category);
    }
    if (params.search && params.search.trim() !== '') {
      queryParams.append('search', params.search.trim());
    }
    if (params.sort) {
      queryParams.append('sort', params.sort);
    }
    if (params.maxPrice !== undefined && params.maxPrice !== null) {
      queryParams.append('maxPrice', params.maxPrice);
    }
    if (params.conditions && params.conditions.length > 0) {
      queryParams.append('conditions', Array.isArray(params.conditions) ? params.conditions.join(',') : params.conditions);
    }
    if (params.minRating && Number(params.minRating) > 0) {
      queryParams.append('minRating', params.minRating);
    }
    if (params.providerType && params.providerType !== 'All') {
      queryParams.append('providerType', params.providerType);
    }

    const queryString = queryParams.toString();
    const endpoint = queryString ? `/marketplace?${queryString}` : '/marketplace';

    const response = await apiRequest(endpoint, { method: 'GET' });
    const products = response?.data?.products;

    if (!Array.isArray(products)) {
      throw new Error('Invalid marketplace products response from server.');
    }
    return products;
  },

  /**
   * Fetch a single product by its ID
   * @param {string|number} id
   * @returns {Promise<Object>}
   */
  async getProductById(id) {
    const numericId = Number(id);
    if (!Number.isInteger(numericId) || numericId <= 0) {
      throw new Error('Product ID must be a valid positive integer.');
    }

    const response = await apiRequest(`/marketplace/${numericId}`, { method: 'GET' });
    if (!response?.data) {
      throw new Error('Product not found.');
    }
    return response.data;
  },

  /**
   * Fetch all active marketplace categories
   * @returns {Promise<Array>}
   */
  async getCategories() {
    const response = await apiRequest('/marketplace/categories', { method: 'GET' });
    if (!Array.isArray(response?.data)) throw new Error('Invalid category list.');
    return response.data;
  },

  /**
   * Create a new marketplace product
   * @param {Object} productData
   * @returns {Promise<Object>}
   */
  async createProduct(productData) {
    const response = await apiRequest('/marketplace', {
      method: 'POST',
      body: JSON.stringify(productData),
    });

    return response?.data;
  },

  async updateProductDetails(id, productData) {
    const response = await apiRequest(`/marketplace/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(productData),
    });

    return response?.data;
  },

  async recordProductView(id) {
    const response = await apiRequest(`/marketplace/${id}/view`, {
      method: 'POST',
    });

    if (typeof response?.data?.counted !== 'boolean') {
      throw new Error('Invalid product view response from server.');
    }
    return response.data;
  },

  async uploadProductImage(asset) {
    const formData = new FormData();
    const fileName = asset.fileName || `product-photo-${Date.now()}.jpg`;

    if (Platform.OS === 'web') {
      let file = asset.file;
      if (!file) {
        const imageResponse = await fetch(asset.uri);
        if (!imageResponse.ok) {
          throw new Error('Could not read the selected photo.');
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

    const response = await apiRequest('/marketplace/images', {
      method: 'POST',
      body: formData,
      timeoutMs: 60000,
    });

    if (!response?.data?.imageUrl) {
      throw new Error('Invalid image upload response from server.');
    }
    return response.data.imageUrl;
  },

  /**
   * Fetch user's own product listings
   * @returns {Promise<Array>}
   */
  async getPurchases() {
    const response = await apiRequest('/marketplace/purchases', { method: 'GET' });
    if (!Array.isArray(response?.data)) throw new Error('Invalid purchases response.');
    return response.data;
  },

  async getMyListings() {
    const response = await apiRequest('/marketplace/my-listings', { method: 'GET' });
    if (!Array.isArray(response?.data)) {
      throw new Error('Invalid listings response from server.');
    }
    return response.data;
  },

  /**
   * Fetch the authenticated user's favorite marketplace products
   * @returns {Promise<Array>}
   */
  async getMyFavorites() {
    const response = await apiRequest('/marketplace/favorites', { method: 'GET' });
    if (!Array.isArray(response?.data)) {
      throw new Error('Invalid favorites response from server.');
    }
    return response.data;
  },

  /**
   * Check whether the authenticated user has favorited a product
   * @param {string|number} id
   * @returns {Promise<boolean>}
   */
  async getFavoriteStatus(id) {
    const response = await apiRequest(`/marketplace/favorites/${id}`, { method: 'GET' });
    if (typeof response?.data?.isFavorite !== 'boolean') {
      throw new Error('Invalid favorite status response from server.');
    }
    return response.data.isFavorite;
  },

  /**
   * Add or remove a product from the authenticated user's favorites
   * @param {string|number} id
   * @param {boolean} isFavorite
   * @returns {Promise<boolean>}
   */
  async setFavorite(id, isFavorite) {
    const response = await apiRequest(`/marketplace/favorites/${id}`, {
      method: isFavorite ? 'POST' : 'DELETE',
    });
    if (typeof response?.data?.isFavorite !== 'boolean') {
      throw new Error('Invalid favorite update response from server.');
    }
    return response.data.isFavorite;
  },

  /**
   * Fetch candidate buyers for a product listing (chat participants first)
   * @param {string|number} productId
   * @returns {Promise<Array>}
   */
  async getBuyerCandidates(productId) {
    try {
      const response = await apiRequest(`/marketplace/${productId}/buyers`, { method: 'GET' });
      return Array.isArray(response?.data) ? response.data : [];
    } catch (error) {
      console.warn('Failed to load buyer candidates:', error.message);
      return [];
    }
  },

  /**
   * Update product status (e.g. mark as sold or available)
   * @param {string|number} id
   * @param {string} status - 'active' | 'sold'
   * @param {number|null} [buyerId]
   * @returns {Promise<Object>}
   */
  async updateProductStatus(id, status, buyerId = null) {
    const response = await apiRequest(`/marketplace/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, ...(buyerId ? { buyerId } : {}) }),
    });

    return response?.data;
  },

  /**
   * Check whether the current logged-in user can review the provider for this product
   * @param {string|number} productId
   * @returns {Promise<{ canReview: boolean, hasReviewed: boolean, reason: string|null }>}
   */
  async checkReviewEligibility(productId) {
    try {
      const numericId = Number(productId);
      if (isNaN(numericId) || numericId <= 0) {
        return { canReview: false, hasReviewed: false, reason: null };
      }
      const response = await apiRequest(`/reviews/eligibility/${numericId}`, { method: 'GET' });
      return response?.data || { canReview: false, hasReviewed: false, reason: null };
    } catch {
      return { canReview: false, hasReviewed: false, reason: null };
    }
  },

  /**
   * Submit a provider service review after purchasing a product
   * @param {{ productId: number, rating: number, comment?: string }} payload
   * @returns {Promise<Object>}
   */
  async submitProviderReview({ productId, rating, comment }) {
    const response = await apiRequest('/reviews', {
      method: 'POST',
      body: JSON.stringify({ productId, rating, comment }),
    });
    return response?.data;
  },

  /**
   * Delete a product listing
   * @param {string|number} id
   * @returns {Promise<Object>}
   */
  async deleteProduct(id) {
    const response = await apiRequest(`/marketplace/${id}`, {
      method: 'DELETE',
    });

    return response;
  },
};

export default marketplaceService;
