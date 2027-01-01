import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { File } from 'expo-file-system';
import { apiRequest, getBaseUrl } from './api';
import { getToken } from './storage';

const DEFAULT_ADMIN_AVATAR =
  'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&q=80';
const DEFAULT_SELLER_AVATAR =
  'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150&q=80';

/**
 * Derive WebSocket URL from the active REST base URL.
 */
export function getChatWebSocketUrl(token) {
  const baseUrl = getBaseUrl().replace(/\/api\/?$/, '');
  const wsBase = baseUrl.replace(/^http:/i, 'ws:').replace(/^https:/i, 'wss:');
  const query = token ? `?token=${encodeURIComponent(token)}` : '';
  return `${wsBase}/ws/chat${query}`;
}

/**
 * Normalize a single backend message record into the UI message shape.
 */
export function normalizeMessage(raw, currentUserId = null) {
  if (!raw || typeof raw !== 'object') return null;

  const senderId =
    raw.senderId ?? raw.sender?.id ?? raw.fromUserId ?? raw.userId ?? null;
  const senderRoleRaw = String(
    raw.senderRole ?? raw.sender?.role ?? raw.role ?? ''
  ).toUpperCase();

  let sender = 'seller';
  if (raw.sender === 'user' || raw.sender === 'admin' || raw.sender === 'seller') {
    sender = raw.sender;
  } else if (
    currentUserId !== null &&
    currentUserId !== undefined &&
    senderId !== null &&
    senderId !== undefined &&
    String(senderId) === String(currentUserId)
  ) {
    sender = 'user';
  } else if (senderRoleRaw === 'ADMIN') {
    sender = 'admin';
  }

  let text = String(raw.text ?? raw.messageContent ?? raw.content ?? raw.body ?? '');
  let imageUrl = raw.imageUrl || null;
  try {
    const parsed = JSON.parse(text);
    if (parsed?.type === 'unimart-chat-image' && /^https?:\/\//i.test(parsed.url || '')) {
      text = '';
      imageUrl = parsed.url;
    }
  } catch {
    // Regular text messages are not JSON-encoded.
  }

  const attachmentUrl =
    imageUrl || raw.attachmentUrl || raw.attachment?.uri || raw.attachment?.url || raw.fileUrl || null;
  const attachmentType =
    imageUrl ? 'image' : raw.attachmentType || raw.attachment?.type || raw.fileType || null;
  const attachmentName =
    raw.attachmentName || raw.attachment?.name || raw.fileName || null;

  return {
    id: String(raw.id ?? raw.messageId ?? `m-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`),
    clientMessageId: raw.clientMessageId ? String(raw.clientMessageId) : null,
    sender,
    senderId: senderId !== null && senderId !== undefined ? String(senderId) : null,
    text,
    imageUrl: attachmentType === 'image' ? attachmentUrl : null,
    attachment: attachmentUrl
      ? {
          uri: attachmentUrl,
          type: attachmentType || 'file',
          name: attachmentName || 'Attachment',
        }
      : null,
    createdAt: raw.createdAt || raw.sentAt || new Date().toISOString(),
    isRead: Boolean(raw.isRead ?? raw.readAt ?? sender === 'user'),
    status: raw.status || 'sent',
  };
}

/**
 * Normalize a backend conversation record into the UI conversation shape.
 */
export function normalizeConversation(raw, currentUserId = null) {
  if (!raw || typeof raw !== 'object') return null;

  const participantFromPair =
    raw.participantOne && raw.participantTwo
      ? Number(raw.participantOneId) === Number(currentUserId)
        ? raw.participantTwo
        : raw.participantOne
      : null;

  const partner =
    raw.partner ||
    raw.recipient ||
    raw.otherUser ||
    participantFromPair ||
    (Array.isArray(raw.participants)
      ? raw.participants.find(
          (p) =>
            currentUserId === null ||
            currentUserId === undefined ||
            String(p?.id ?? p?.userId) !== String(currentUserId)
        )
      : null) ||
    {};

  const partnerId =
    raw.partnerId ??
    raw.recipientId ??
    partner.id ??
    partner.userId ??
    null;

  const rawRole = String(raw.role ?? partner.role ?? '').toUpperCase();
  const role = rawRole === 'ADMIN' || raw.role === 'admin' ? 'admin' : 'seller';

  const partnerProfile = partner.userProfile || partner.providerProfile || {};
  const name =
    raw.name ||
    partnerProfile.fullName ||
    partner.displayName ||
    partner.fullName ||
    partner.name ||
    partner.email?.split('@')[0] ||
    (role === 'admin' ? 'UniMart Support Desk' : 'UniMart Member');

  const rawItem = raw.item || raw.listing || raw.rentalListing || raw.product || null;
  const itemId =
    rawItem?.id ?? raw.rentalListingId ?? raw.productId ?? raw.listingId ?? null;
  const listingType =
    raw.itemType?.toLowerCase() ||
    rawItem?.listingType?.toLowerCase() ||
    (raw.rentalListingId || raw.rentalListing || String(rawItem?.category?.name || rawItem?.category || '').toLowerCase().includes('rental')
      ? 'rental'
      : 'marketplace');

  const item = rawItem || itemId
    ? {
        id: itemId !== null && itemId !== undefined ? String(itemId) : null,
        title: rawItem?.title || raw.itemTitle || 'Listing Inquiry',
        category:
          rawItem?.category?.name ||
          rawItem?.category ||
          (listingType === 'rental' ? 'Rental' : 'Marketplace'),
        listingType,
        isOwner: raw.itemType === 'MARKETPLACE' && rawItem?.isOwner === true,
        status: rawItem?.status?.toLowerCase(),
        price:
          rawItem?.price !== undefined && rawItem?.price !== null
            ? typeof rawItem.price === 'number'
              ? `LKR ${rawItem.price.toLocaleString('en-US')}`
              : String(rawItem.price)
            : rawItem?.rentalPrice !== undefined
              ? `LKR ${Number(rawItem.rentalPrice).toLocaleString('en-US')}`
              : '',
        image:
          rawItem?.image ||
          rawItem?.primaryImageUrl ||
          rawItem?.images?.[0]?.imageUrl ||
          rawItem?.images?.[0] ||
          null,
        location:
          rawItem?.location ||
          rawItem?.pickupLocationName ||
          rawItem?.vehicle?.pickupLocationName ||
          null,
      }
    : null;

  const rawMessages = Array.isArray(raw.messages) ? raw.messages : [];
  const messages = rawMessages
    .map((m) => normalizeMessage(m, currentUserId))
    .filter(Boolean)
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

  if (messages.length === 0 && raw.lastMessage) {
    const lastNormalized = normalizeMessage(raw.lastMessage, currentUserId);
    if (lastNormalized) {
      messages.push(lastNormalized);
    }
  }

  return {
    id: String(raw.id ?? raw.conversationId),
    partnerId: partnerId !== null && partnerId !== undefined ? String(partnerId) : null,
    name,
    role,
    roleLabel: raw.roleLabel || (role === 'admin' ? 'UniMart Admin' : partner?.providerProfile ? 'Seller' : 'Buyer'),
    badge:
      raw.badge ||
      rawItem?.category?.name ||
      (role === 'admin'
        ? 'Official Support'
        : partner.providerProfile
          ? 'Verified Provider'
          : 'Marketplace'),
    isVerified: Boolean(
      raw.isVerified ??
        (role === 'admin' || partner.providerProfile?.verificationStatus === 'VERIFIED')
    ),
    avatar:
      raw.avatar ||
      partner.avatar ||
      partnerProfile.profilePictureUrl ||
      partnerProfile.avatarUrl ||
      (role === 'admin' ? DEFAULT_ADMIN_AVATAR : DEFAULT_SELLER_AVATAR),
    phone:
      raw.phone ||
      partner.contactNumber ||
      partnerProfile.contactNumber ||
      '',
    onlineStatus: raw.onlineStatus || (partner.isOnline ? 'Online' : 'Offline'),
    item,
    listingType: raw.itemType || item ? listingType : null,
    unreadCount: Number(raw.unreadCount ?? 0),
    updatedAt:
      raw.updatedAt ||
      messages[messages.length - 1]?.createdAt ||
      raw.createdAt ||
      new Date().toISOString(),
    messages,
    isPersistent: true,
  };
}

const chatService = {
  async getConversations(currentUserId = null) {
    const response = await apiRequest('/chat', { method: 'GET' });
    const rawList = Array.isArray(response?.data)
      ? response.data
      : Array.isArray(response?.data?.conversations)
        ? response.data.conversations
        : [];
    return rawList
      .map((conv) => normalizeConversation(conv, currentUserId))
      .filter(Boolean);
  },

  async openListingConversation(kind, listingId) {
    const response = await apiRequest(`/chat/${kind}/${listingId}`, {
      method: 'POST',
    });
    if (!response?.data?.id) {
      throw new Error('The server did not create a conversation.');
    }
    return response.data;
  },

  async createOrGetConversation(payload = {}, currentUserId = null) {
    const productId = payload.productId ?? (payload.listingType === 'marketplace' ? payload.listingId : null);
    if (productId && /^\d+$/.test(String(productId))) {
      try {
        const conv = await this.openListingConversation('marketplace', productId);
        return normalizeConversation(conv, currentUserId);
      } catch {
        // Fall through to generic endpoint if marketplace-specific route fails
      }
    }

    const response = await apiRequest('/chat/conversations', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    const rawConv = response?.data?.conversation ?? response?.data ?? null;
    return normalizeConversation(rawConv, currentUserId);
  },

  async getConversation(conversationId, fullHistory = false) {
    const suffix = fullHistory ? '?history=full' : '';
    const response = await apiRequest(`/chat/${conversationId}${suffix}`, { method: 'GET' });
    if (!response?.data?.id) {
      throw new Error('Invalid conversation response from server.');
    }
    const chat = response.data;
    if (fullHistory && chat.itemType === 'RENTAL' && Array.isArray(chat.messages)) {
      const legacyIds = [...new Set(chat.messages.map(m => m.conversationId)
        .filter(id => id && String(id) !== String(chat.id)))];
      const cutoffs = new Map();
      await Promise.all(legacyIds.map(async id => {
        const saved = await SecureStore.getItemAsync('rentalChat.clearedThrough.' + id).catch(() => null);
        cutoffs.set(id, Number(saved) || 0);
      }));
      chat.messages = chat.messages.filter(m => m.id > (cutoffs.get(m.conversationId) || 0));
    }
    return chat;
  },

  async getMessages(conversationId, currentUserId = null) {
    const conversation = await this.getConversation(conversationId);
    const messages = Array.isArray(conversation.messages) ? conversation.messages : [];
    return messages.map(message => normalizeMessage(message, currentUserId)).filter(Boolean);
  },

  async sendMessage(conversationId, textOrPayload, currentUserId = null) {
    const isString = typeof textOrPayload === 'string';
    const text = isString ? textOrPayload : (textOrPayload?.text || '').trim();
    const attachment = isString ? null : textOrPayload?.attachment;
    const clientMessageId = isString ? undefined : textOrPayload?.clientMessageId;

    const body = { text };
    if (clientMessageId) body.clientMessageId = clientMessageId;
    if (attachment?.uri) {
      body.attachmentUrl = attachment.uri;
      body.attachmentType = attachment.type || 'file';
      body.attachmentName = attachment.name || 'Attachment';
    }

    const response = await apiRequest(`/chat/${encodeURIComponent(String(conversationId))}/messages`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
    const rawMsg = response?.data?.message ?? response?.data ?? null;
    if (!rawMsg?.id) {
      throw new Error('The server did not confirm that the message was sent.');
    }
    return normalizeMessage(rawMsg, currentUserId);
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
    const response = await apiRequest(`/chat/${encodeURIComponent(String(conversationId))}/read`, {
      method: 'PATCH',
    });
    return response?.data?.updatedCount ?? 0;
  },

  connectLiveSocket({ onEvent, onStatusChange } = {}) {
    let socket = null;
    let closedByCaller = false;
    let reconnectTimer = null;
    let attempt = 0;

    const connect = async () => {
      if (closedByCaller) return;
      const token = await getToken();
      if (!token || closedByCaller) return;

      try {
        const wsUrl = getChatWebSocketUrl(token);
        socket = new WebSocket(wsUrl);

        socket.onopen = () => {
          attempt = 0;
          onStatusChange?.('connected');
        };
        socket.onmessage = (event) => {
          try {
            onEvent?.(JSON.parse(event.data));
          } catch {
            // Ignore non-JSON frames
          }
        };
        socket.onerror = () => onStatusChange?.('disconnected');
        socket.onclose = () => {
          onStatusChange?.('disconnected');
          if (closedByCaller) return;
          const delayMs = Math.min(30000, 2000 * Math.pow(2, attempt));
          attempt += 1;
          reconnectTimer = setTimeout(connect, delayMs);
        };
      } catch {
        onStatusChange?.('disconnected');
      }
    };

    connect();

    return () => {
      closedByCaller = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (socket && socket.readyState <= WebSocket.OPEN) {
        try {
          socket.close();
        } catch {
          // Ignore close errors
        }
      }
    };
  },
};

export default chatService;
