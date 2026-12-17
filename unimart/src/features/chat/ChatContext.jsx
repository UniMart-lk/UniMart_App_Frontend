import React, {
  createContext,
  useContext,
  useState,
  useMemo,
  useCallback,
  useEffect,
  useRef,
} from 'react';
import { AppState } from 'react-native';
import { io } from 'socket.io-client';
import { getBaseUrl } from '@/services/api';
import chatService, { normalizeConversation, normalizeMessage } from '@/services/chatService';
import marketplaceService from '../../services/marketplaceService';
import { homeService } from '@/services/homeService';
import { getToken, getUser, getChatCutoffs, saveChatCutoffs } from '@/services/storage';

const ChatContext = createContext(null);

const DEFAULT_ADMIN_AVATAR =
  'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&q=80';
const DEFAULT_SELLER_AVATAR =
  'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150&q=80';

function generateId(prefix = 'id') {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

function mergeMessages(existing = [], incoming = []) {
  const byId = new Map();
  existing.forEach((msg) => {
    if (msg?.id) byId.set(String(msg.id), msg);
  });
  incoming.forEach((msg) => {
    if (!msg) return;
    if (msg.clientMessageId) {
      for (const [key, val] of byId.entries()) {
        if (val.clientMessageId === msg.clientMessageId || key === msg.clientMessageId) {
          byId.delete(key);
        }
      }
    }
    byId.set(String(msg.id), msg);
  });

  return Array.from(byId.values()).sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );
}

function mergeConversation(items, incoming) {
  const existing = items.find((item) => item.id === incoming.id);
  if (!existing) return [incoming, ...items];
  return [
    {
      ...existing,
      ...incoming,
      messages: mergeMessages(existing.messages || [], incoming.messages || []),
    },
    ...items.filter((item) => item.id !== incoming.id),
  ];
}

// Keep the conversation addressable from product links, even when its inbox card is hidden.
function applyChatCutoffs(items, cutoffs) {
  return items.map(chat => {
    const cutoff = cutoffs[chat.id];
    if (cutoff === undefined) return chat;
    const messages = chat.messages.filter(message =>
      Number(message.id) > cutoff || message.id.startsWith('client-')
    );
    return { ...chat, messages, hidden: messages.length === 0,
      unreadCount: messages.length ? chat.unreadCount : 0 };
  });
}

export function ChatProvider({ children }) {
  const [allChats, setConversations] = useState([]);
  const [cutoffs, setCutoffs] = useState({});
  const conversations = useMemo(() => applyChatCutoffs(allChats, cutoffs), [allChats, cutoffs]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [socketStatus, setSocketStatus] = useState('disconnected');
  const [backendUnreadCount, setBackendUnreadCount] = useState(null);
  const [activeConversationId, setActiveConversationId] = useState(null);
  const [notificationRevision, setNotificationRevision] = useState(0);

  const currentUserIdRef = useRef(null);
  const activeConvRef = useRef(null);
  const socketRef = useRef(null);
  const socketTokenRef = useRef(null);

  useEffect(() => {
    activeConvRef.current = activeConversationId;
  }, [activeConversationId]);

  const resolveCurrentUserId = useCallback(async () => {
    const user = await getUser();
    const id = user?.id ?? user?.userId ?? null;
    const key = id == null ? null : String(id);
    if (key !== currentUserIdRef.current) {
      const saved = key ? await getChatCutoffs(key) : {};
      currentUserIdRef.current = key;
      setConversations([]);
      setCutoffs(saved);
    }
    return currentUserIdRef.current;
  }, []);

  const refreshUnreadCount = useCallback(async () => {
    try {
      const token = await getToken();
      if (!token) {
        setBackendUnreadCount(0);
        return 0;
      }
      const counts = await homeService.getNotificationCount();
      if (typeof counts?.unreadMessages === 'number' && Number.isFinite(counts.unreadMessages)) {
        setBackendUnreadCount(counts.unreadMessages);
        return counts.unreadMessages;
      }
    } catch {
      // Keep conversation-derived unread count
    }
    return null;
  }, []);

  const syncProductStatus = useCallback(({ id, status }) => {
    setConversations(items => items.map(conversation => {
      const item = conversation.item;
      if (!item?.isOwner || item.id !== String(id)) return conversation;
      return { ...conversation, item: { ...item, status: status === 'active' ? 'available' : status } };
    }));
  }, []);

  const markProductSold = useCallback(async (id, buyerId) => {
    const updated = await marketplaceService.updateProductStatus(id, 'sold', buyerId);
    if (updated?.status !== 'sold') throw new Error('The product status was not updated.');
    syncProductStatus(updated);
    return updated;
  }, [syncProductStatus]);

  const connectRealtime = useCallback((token, userId) => {
    if (!token) return;
    if (socketRef.current && socketTokenRef.current === token) return;

    socketRef.current?.disconnect();
    const socketUrl = getBaseUrl().replace(/\/api\/?$/, '');
    const socket = io(socketUrl, {
      auth: { token },
      transports: ['websocket'],
    });

    socket.on('connect', () => {
      setSocketStatus('connected');
    });

    socket.on('disconnect', () => {
      setSocketStatus('disconnected');
    });

    socket.on('chat:new-message', async (message) => {
      try {
        const rawConv = await chatService.getConversation(message.conversationId);
        const formatted = normalizeConversation(rawConv, userId);
        if (formatted) {
          setConversations((items) => mergeConversation(items, formatted));
        }
      } catch {
        const normalized = normalizeMessage(message, userId);
        if (normalized && message?.conversationId) {
          const convId = String(message.conversationId);
          setConversations((items) =>
            items.map((c) =>
              c.id === convId
                ? {
                    ...c,
                    updatedAt: normalized.createdAt,
                    unreadCount:
                      activeConvRef.current === convId ? 0 : (c.unreadCount || 0) + 1,
                    messages: mergeMessages(c.messages, [normalized]),
                  }
                : c
            )
          );
        }
      }
    });

    socket.on('marketplace:status', syncProductStatus);
    const onNotification = () => {
      setNotificationRevision((value) => value + 1);
      refreshUnreadCount();
    };
    socket.on('notification:new', onNotification);
    socket.on('notifications:changed', onNotification);

    socketRef.current = socket;
    socketTokenRef.current = token;
  }, [refreshUnreadCount, syncProductStatus]);

  useEffect(
    () => () => {
      socketRef.current?.disconnect();
    },
    []
  );

  const refreshConversations = useCallback(
    async ({ silent = false } = {}) => {
      const token = await getToken();
      if (!token) {
        currentUserIdRef.current = null;
        setConversations([]);
        setBackendUnreadCount(0);
        return [];
      }

      if (!silent) {
        setLoading(true);
        setError(null);
      }

      try {
        const userId = await resolveCurrentUserId();
        connectRealtime(token, userId);
        const [list] = await Promise.all([
          chatService.getConversations(userId),
          refreshUnreadCount(),
        ]);

        setConversations((prev) => {
          const prevMap = new Map(prev.map((c) => [c.id, c]));
          return list
            .map((conv) => {
              const existing = prevMap.get(conv.id);
              return {
                ...conv,
                messages: mergeMessages(existing?.messages || [], conv.messages || []),
              };
            })
            .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
        });

        return list;
      } catch (err) {
        if (!silent) {
          setError(err?.message || 'Could not load conversations.');
        }
        return [];
      } finally {
        if (!silent) {
          setLoading(false);
        }
      }
    },
    [resolveCurrentUserId, connectRealtime, refreshUnreadCount]
  );

  const refreshConversation = useCallback(
    async (conversationId) => {
      if (!conversationId || String(conversationId).startsWith('local-')) return null;
      const userId = currentUserIdRef.current ?? (await resolveCurrentUserId());
      const rawConv = await chatService.getConversation(conversationId, true);
      const formatted = normalizeConversation(rawConv, userId);
      if (formatted) {
        setConversations((items) => mergeConversation(items, formatted));
      }
      return formatted;
    },
    [resolveCurrentUserId]
  );

  const loadMessages = useCallback(
    async (conversationId, { silent = false } = {}) => {
      if (!/^[1-9]\d*$/.test(String(conversationId))) return [];

      try {
        const userId = currentUserIdRef.current ?? (await resolveCurrentUserId());
        const fetched = await chatService.getMessages(conversationId, userId);

        setConversations((prev) =>
          prev.map((c) =>
            c.id === String(conversationId)
              ? { ...c, messages: mergeMessages(c.messages, fetched) }
              : c
          )
        );
        return fetched;
      } catch (err) {
        if (!silent) {
          console.warn('Failed to load chat history:', err?.message);
        }
        return [];
      }
    },
    [resolveCurrentUserId]
  );

  const markAsRead = useCallback(async (conversationId) => {
    if (!conversationId) return;
    const convKey = String(conversationId);

    let clearedCount = 0;
    setConversations((items) =>
      items.map((c) => {
        if (c.id === convKey) {
          clearedCount = c.unreadCount || 0;
          return {
            ...c,
            unreadCount: 0,
            messages: c.messages.map((m) => ({ ...m, isRead: true })),
          };
        }
        return c;
      })
    );

    if (clearedCount > 0) {
      setBackendUnreadCount((prev) =>
        typeof prev === 'number' ? Math.max(0, prev - clearedCount) : prev
      );
    }

    if (!convKey.startsWith('local-')) {
      try {
        await chatService.markAsRead(convKey);
      } catch {
        // Optimistic read state already applied
      }
    }
  }, []);

  // Initial load + foreground refresh + polling fallback when Socket.IO is disconnected
  useEffect(() => {
    const initTimer = setTimeout(() => {
      refreshConversations();
    }, 0);

    const appSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        refreshConversations({ silent: true });
      }
    });

    return () => {
      clearTimeout(initTimer);
      appSub.remove();
    };
  }, [refreshConversations]);

  useEffect(() => {
    if (socketStatus === 'connected') return undefined;

    const intervalMs = activeConversationId ? 6000 : 20000;
    const timer = setInterval(() => {
      if (activeConversationId) {
        loadMessages(activeConversationId, { silent: true });
      } else {
        refreshConversations({ silent: true });
      }
    }, intervalMs);

    return () => clearInterval(timer);
  }, [socketStatus, activeConversationId, loadMessages, refreshConversations]);

  const conversationUnreadSum = useMemo(() => {
    return conversations.reduce((acc, conv) => acc + (conv.unreadCount || 0), 0);
  }, [conversations]);

  const unreadTotal = useMemo(() => {
    if (conversations.length > 0) {
      return conversationUnreadSum;
    }
    return typeof backendUnreadCount === 'number' ? backendUnreadCount : 0;
  }, [conversations.length, conversationUnreadSum, backendUnreadCount]);

  const openListingConversation = useCallback(
    async (kind, listingId) => {
      const userId = currentUserIdRef.current ?? (await resolveCurrentUserId());
      const opened = await chatService.openListingConversation(kind, listingId);
      // An empty listing thread can still have messages from earlier booking chats.
      const rawConv = kind === 'booking' && !opened.messages?.length
        ? await chatService.getConversation(opened.id, true)
        : opened;
      const formatted = normalizeConversation(rawConv, userId);
      if (!formatted || !/^[1-9]\d*$/.test(formatted.id)) {
        throw new Error('The server did not return a valid conversation ID.');
      }
      setConversations((items) => mergeConversation(items, formatted));
      return formatted.id;
    },
    [resolveCurrentUserId]
  );

  const createMarketplaceConversation = useCallback(
    id => openListingConversation('marketplace', id), [openListingConversation]
  );
  const createRentalConversation = useCallback(
    id => openListingConversation('rental', id), [openListingConversation]
  );

  const openBookingChat = useCallback(
    id => openListingConversation('booking', id), [openListingConversation]
  );

  const createOrGetConversation = useCallback(
    async ({
      partnerId,
      recipientId,
      name,
      role = 'seller',
      badge,
      isVerified = false,
      avatar,
      phone = '',
      item = null,
      topic = null,
    }) => {
      const resolvedPartnerId =
        partnerId ?? recipientId ?? item?.providerId ?? item?.userId ?? null;
      const resolvedPartnerIdStr =
        resolvedPartnerId !== null && resolvedPartnerId !== undefined
          ? String(resolvedPartnerId)
          : null;
      const resolvedItemIdStr =
        item?.id !== null && item?.id !== undefined ? String(item.id) : null;
      const trimmedName = (name || (role === 'admin' ? 'UniMart Support' : 'Seller')).trim();

      const existing = conversations.find((c) => {
        if (resolvedPartnerIdStr && c.partnerId) {
          const samePartner = c.partnerId === resolvedPartnerIdStr;
          if (resolvedItemIdStr && c.item?.id) {
            return samePartner && c.item.id === resolvedItemIdStr;
          }
          return samePartner && c.role === role;
        }
        const sameName = c.name.toLowerCase() === trimmedName.toLowerCase();
        if (resolvedItemIdStr && c.item?.id) {
          return sameName && c.item.id === resolvedItemIdStr;
        }
        return sameName && c.role === role;
      });

      if (existing && !existing.id.startsWith('local-')) {
        return existing.id;
      }

      try {
        const userId = currentUserIdRef.current ?? (await resolveCurrentUserId());
        const listingType =
          item?.listingType ||
          (String(item?.category || '').toLowerCase().includes('rental')
            ? 'rental'
            : 'marketplace');

        const serverConv = await chatService.createOrGetConversation(
          {
            recipientId: resolvedPartnerIdStr,
            partnerId: resolvedPartnerIdStr,
            listingId: resolvedItemIdStr,
            rentalListingId: listingType === 'rental' ? resolvedItemIdStr : undefined,
            productId: listingType === 'marketplace' ? resolvedItemIdStr : undefined,
            listingType: resolvedItemIdStr ? listingType : undefined,
            role,
            name: trimmedName,
            topic,
            item,
          },
          userId
        );

        if (serverConv?.id) {
          const enriched = {
            ...serverConv,
            name: serverConv.name || trimmedName,
            phone: serverConv.phone || phone || '',
            avatar:
              serverConv.avatar ||
              avatar ||
              (role === 'admin' ? DEFAULT_ADMIN_AVATAR : DEFAULT_SELLER_AVATAR),
            item: serverConv.item || item,
          };

          setConversations((prev) => mergeConversation(prev, enriched));
          return serverConv.id;
        }
      } catch (err) {
        console.warn('Backend chat createOrGetConversation fallback:', err?.message);
      }

      if (existing) return existing.id;

      const localId = generateId('local-conv');
      const localConv = {
        id: localId,
        partnerId: resolvedPartnerIdStr,
        name: trimmedName,
        role,
        badge: badge || (role === 'admin' ? 'Official Support' : 'Student Seller'),
        isVerified: role === 'admin' ? true : Boolean(isVerified),
        avatar:
          avatar || (role === 'admin' ? DEFAULT_ADMIN_AVATAR : DEFAULT_SELLER_AVATAR),
        phone: phone || '',
        onlineStatus: 'Offline',
        item,
        unreadCount: 0,
        updatedAt: new Date().toISOString(),
        messages: [],
        isPersistent: false,
      };

      setConversations((prev) => [localConv, ...prev]);
      return localId;
    },
    [conversations, resolveCurrentUserId]
  );

  const sendMessage = useCallback(
    async (conversationId, text, attachment = null) => {
      const trimmed = (text || '').trim();
      if (!trimmed && !attachment) return null;

      const convKey = String(conversationId);
      const clientMessageId = generateId('client');
      const optimisticMessage = {
        id: clientMessageId,
        clientMessageId,
        sender: 'user',
        senderId: currentUserIdRef.current,
        text: trimmed,
        imageUrl: attachment?.type === 'image' ? attachment.uri : null,
        attachment,
        createdAt: new Date().toISOString(),
        isRead: false,
        status: 'sending',
      };

      setConversations((items) => {
        const target = items.find((c) => c.id === convKey);
        if (!target) return items;
        const updated = {
          ...target,
          updatedAt: optimisticMessage.createdAt,
          messages: [...target.messages, optimisticMessage],
        };
        return [updated, ...items.filter((c) => c.id !== convKey)];
      });

      if (convKey.startsWith('local-')) {
        return optimisticMessage;
      }

      try {
        const userId = currentUserIdRef.current ?? (await resolveCurrentUserId());
        const savedMsg = await chatService.sendMessage(
          convKey,
          { text: trimmed, attachment, clientMessageId },
          userId
        );

        if (savedMsg) {
          setConversations((items) =>
            items.map((c) => {
              if (c.id !== convKey) return c;
              return {
                ...c,
                updatedAt: savedMsg.createdAt,
                messages: mergeMessages(c.messages, [
                  { ...savedMsg, clientMessageId, status: 'sent' },
                ]),
              };
            })
          );
          return savedMsg;
        }
      } catch (err) {
        console.warn('Failed to send message:', err?.message);
        setConversations((items) =>
          items.map((c) => {
            if (c.id !== convKey) return c;
            return {
              ...c,
              messages: c.messages.map((m) =>
                m.id === clientMessageId ? { ...m, status: 'failed' } : m
              ),
            };
          })
        );
      }

      return optimisticMessage;
    },
    [resolveCurrentUserId]
  );

  const clearConversations = useCallback(async (conversationId = null) => {
    const userId = currentUserIdRef.current;
    if (!userId) throw new Error('Please sign in again.');
    const targets = conversations.filter(chat => !chat.hidden &&
      (conversationId === null || chat.id === conversationId));
    const next = { ...cutoffs };
    for (const chat of targets) {
      if (chat.id.startsWith('local-')) continue;
      next[chat.id] = chat.messages.reduce((max, message) =>
        Math.max(max, Number(message.id) || 0), next[chat.id] ?? 0);
    }
    if (!await saveChatCutoffs(userId, next)) throw new Error('Could not save changes on this device.');
    if (currentUserIdRef.current !== userId) return;
    setCutoffs(next);
    const removed = new Set(targets.map(chat => chat.id));
    setConversations(items => items.filter(chat => !chat.id.startsWith('local-') || !removed.has(chat.id))
      .map(chat => removed.has(chat.id)
        ? { ...chat, messages: chat.messages.filter(message => !message.id.startsWith('client-')) }
        : chat));
    await Promise.all(targets.filter(chat => chat.unreadCount > 0).map(chat => markAsRead(chat.id)));
  }, [conversations, cutoffs, markAsRead]);

  const value = useMemo(
    () => ({
      conversations,
      unreadTotal,
      loading,
      error,
      socketStatus,
      notificationRevision,
      setActiveConversationId,
      refreshConversations,
      refreshConversation,
      markProductSold,
      refreshUnreadCount,
      loadMessages,
      createOrGetConversation,
      createMarketplaceConversation,
      createRentalConversation,
      openBookingChat,
      sendMessage,
      markAsRead,
      clearConversations,
    }),
    [
      conversations,
      unreadTotal,
      loading,
      error,
      socketStatus,
      notificationRevision,
      refreshConversations,
      refreshConversation,
      markProductSold,
      refreshUnreadCount,
      loadMessages,
      createOrGetConversation,
      createMarketplaceConversation,
      createRentalConversation,
      openBookingChat,
      sendMessage,
      markAsRead,
      clearConversations,
    ]
  );

  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>;
}

export function useChat() {
  const context = useContext(ChatContext);
  if (!context) {
    throw new Error('useChat must be used within a ChatProvider');
  }
  return context;
}
