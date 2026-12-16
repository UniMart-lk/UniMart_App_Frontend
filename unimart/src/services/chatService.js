import { apiRequest, getBaseUrl } from './api';
import { getToken } from './storage';

const DEFAULT_ADMIN_AVATAR =
  'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&q=80';
const DEFAULT_SELLER_AVATAR =
  'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150&q=80';

/**
 * Derive WebSocket URL from the active REST base URL.
 * Example: http://192.168.1.111:5000/api -> ws://192.168.1.111:5000/ws/chat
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

  const attachmentUrl =
    raw.attachmentUrl || raw.attachment?.uri || raw.attachment?.url || raw.fileUrl || null;
  const attachmentType =
    raw.attachmentType || raw.attachment?.type || raw.fileType || null;
  const attachmentName =
    raw.attachmentName || raw.attachment?.name || raw.fileName || null;

  return {
    id: String(raw.id ?? raw.messageId ?? `m-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`),
    clientMessageId: raw.clientMessageId ? String(raw.clientMessageId) : null,
    sender,
    senderId: senderId !== null && senderId !== undefined ? String(senderId) : null,
    text: String(raw.text ?? raw.content ?? raw.body ?? ''),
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

  const partner =
    raw.partner ||
    raw.recipient ||
    raw.otherUser ||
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
    (role === 'admin' ? 'UniMart Support Desk' : 'Campus Seller');

  const rawItem = raw.item || raw.listing || raw.rentalListing || raw.product || null;
  const itemId =
    rawItem?.id ?? raw.rentalListingId ?? raw.productId ?? raw.listingId ?? null;
  const listingType =
    rawItem?.listingType ||
    (raw.rentalListingId || raw.rentalListing || String(rawItem?.category || '').toLowerCase().includes('rental')
      ? 'rental'
      : 'marketplace');

  const item = rawItem || itemId
    ? {
        id: itemId !== null && itemId !== undefined ? String(itemId) : null,
        title: rawItem?.title || raw.itemTitle || 'Listing Inquiry',
        category:
          rawItem?.category || (listingType === 'rental' ? 'Rental' : 'Marketplace'),
        listingType,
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
    .filter(Boolean);

  // If backend only returns lastMessage in conversation list, seed messages array with it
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
    badge:
      raw.badge ||
      (role === 'admin'
        ? 'Official Support'
        : partner.providerProfile
          ? 'Verified Provider'
          : 'Student Seller'),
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
    onlineStatus: raw.onlineStatus || (partner.isOnline ? 'Online' : 'Active recently'),
    item,
    unreadCount: Number(raw.unreadCount ?? 0),
    updatedAt:
      raw.updatedAt ||
      messages[messages.length - 1]?.createdAt ||
      raw.createdAt ||
      new Date().toISOString(),
    messages,
  };
}

class ChatService {
  /**
   * Fetch all conversations for the logged-in user.
   */
  async getConversations(currentUserId = null) {
    const response = await apiRequest('/chat/conversations', { method: 'GET' });
    const rawList = Array.isArray(response?.data?.conversations)
      ? response.data.conversations
      : Array.isArray(response?.data)
        ? response.data
        : Array.isArray(response?.conversations)
          ? response.conversations
          : [];

    return rawList
      .map((conv) => normalizeConversation(conv, currentUserId))
      .filter(Boolean);
  }

  /**
   * Create or retrieve a conversation with a recipient (and optional listing context).
   */
  async createOrGetConversation(payload = {}, currentUserId = null) {
    const response = await apiRequest('/chat/conversations', {
      method: 'POST',
      body: JSON.stringify(payload),
    });

    const rawConv =
      response?.data?.conversation ?? response?.data ?? response?.conversation ?? null;
    return normalizeConversation(rawConv, currentUserId);
  }

  /**
   * Load message history for a specific conversation.
   */
  async getMessages(conversationId, { limit = 50, before, after } = {}, currentUserId = null) {
    const params = [`limit=${encodeURIComponent(String(limit))}`];
    if (before) params.push(`before=${encodeURIComponent(String(before))}`);
    if (after) params.push(`after=${encodeURIComponent(String(after))}`);

    const response = await apiRequest(
      `/chat/conversations/${encodeURIComponent(String(conversationId))}/messages?${params.join('&')}`,
      { method: 'GET' }
    );

    const rawList = Array.isArray(response?.data?.messages)
      ? response.data.messages
      : Array.isArray(response?.data)
        ? response.data
        : Array.isArray(response?.messages)
          ? response.messages
          : [];

    return rawList
      .map((msg) => normalizeMessage(msg, currentUserId))
      .filter(Boolean);
  }

  /**
   * Send a text and/or attachment message to a conversation.
   */
  async sendMessage(conversationId, { text = '', attachment = null, clientMessageId } = {}, currentUserId = null) {
    const body = {
      text: text.trim(),
      clientMessageId,
    };

    if (attachment?.uri) {
      body.attachmentUrl = attachment.uri;
      body.attachmentType = attachment.type || 'file';
      body.attachmentName = attachment.name || 'Attachment';
    }

    const response = await apiRequest(
      `/chat/conversations/${encodeURIComponent(String(conversationId))}/messages`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      }
    );

    const rawMsg = response?.data?.message ?? response?.data ?? response?.message ?? null;
    return normalizeMessage(rawMsg, currentUserId);
  }

  /**
   * Mark all messages in a conversation as read on the backend.
   */
  async markAsRead(conversationId) {
    return await apiRequest(
      `/chat/conversations/${encodeURIComponent(String(conversationId))}/read`,
      { method: 'PATCH' }
    );
  }

  /**
   * Delete a conversation on the backend.
   */
  async deleteConversation(conversationId) {
    return await apiRequest(
      `/chat/conversations/${encodeURIComponent(String(conversationId))}`,
      { method: 'DELETE' }
    );
  }

  /**
   * Open a WebSocket connection for live chat events, with automatic reconnect.
   * Returns a cleanup function.
   */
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
            const parsed = JSON.parse(event.data);
            onEvent?.(parsed);
          } catch {
            // Ignore non-JSON frames (e.g. heartbeat pong)
          }
        };

        socket.onerror = () => {
          onStatusChange?.('disconnected');
        };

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
  }
}

export default new ChatService();
