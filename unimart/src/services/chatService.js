import { Platform } from 'react-native';
import { File } from 'expo-file-system';
import { apiRequest } from './api';

const chatService = {
  async getConversations() {
    const response = await apiRequest('/chat', { method: 'GET' });
    if (!Array.isArray(response?.data)) {
      throw new Error('Invalid conversations response from server.');
    }
    return response.data;
  },

  async createMarketplaceConversation(productId) {
    const response = await apiRequest(`/chat/marketplace/${productId}`, {
      method: 'POST',
    });
    if (!response?.data?.id) {
      throw new Error('The server did not create a conversation.');
    }
    return response.data;
  },

  async getConversation(conversationId) {
    const response = await apiRequest(`/chat/${conversationId}`, { method: 'GET' });
    if (!response?.data?.id) {
      throw new Error('Invalid conversation response from server.');
    }
    return response.data;
  },

  async sendMessage(conversationId, text) {
    const response = await apiRequest(`/chat/${conversationId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ text }),
    });
    if (!response?.data?.id) {
      throw new Error('The server did not confirm that the message was sent.');
    }
    return response.data;
  },

  async uploadImage(conversationId, asset) {
    const formData = new FormData();
    const fileName = asset.fileName || `chat-image-${Date.now()}.jpg`;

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

    const response = await apiRequest(`/chat/${conversationId}/images`, {
      method: 'POST',
      body: formData,
      timeoutMs: 60000,
    });
    if (!response?.data?.imageUrl) {
      throw new Error('Invalid image upload response from server.');
    }
    return response.data.imageUrl;
  },

  async markAsRead(conversationId) {
    const response = await apiRequest(`/chat/${conversationId}/read`, {
      method: 'PATCH',
    });
    if (typeof response?.data?.updatedCount !== 'number') {
      throw new Error('Invalid mark-as-read response from server.');
    }
    return response.data.updatedCount;
  },
};

export default chatService;
