import React, {
  createContext,
  useContext,
  useState,
  useMemo,
  useCallback,
  useEffect,
  useRef,
} from 'react';
import { Alert } from 'react-native';
import { io } from 'socket.io-client';
import { getBaseUrl } from '../../services/api';
import chatService from '../../services/chatService';
import { getToken, getUser } from '../../services/storage';

const ChatContext = createContext(null);

function generateId(prefix = 'id') {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

const DEFAULT_CONVERSATIONS = [
  {
    id: 'conv-admin-1',
    name: 'UniMart Support Desk',
    role: 'admin', // 'admin' | 'seller'
    badge: 'Official Support',
    isVerified: true,
    avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&q=80',
    onlineStatus: 'Online',
    item: null,
    unreadCount: 1,
    messages: [
      {
        id: 'm-adm-1',
        sender: 'admin',
        text: 'Welcome to UniMart Support! How can our campus administration team assist you today?',
        createdAt: new Date(Date.now() - 3600000 * 2).toISOString(),
        isRead: true,
      },
      {
        id: 'm-adm-2',
        sender: 'user',
        text: 'Hi, I had a question about student identity verification for vehicle rentals.',
        createdAt: new Date(Date.now() - 3600000 * 1.5).toISOString(),
        isRead: true,
      },
      {
        id: 'm-adm-3',
        sender: 'admin',
        text: 'Sure! Please make sure your university registration number and student ID photo are submitted under Profile Settings.',
        createdAt: new Date(Date.now() - 1800000).toISOString(),
        isRead: false,
      },
    ],
  },
  {
    id: 'conv-seller-1',
    name: 'Kavindu Perera',
    role: 'seller',
    badge: 'Verified Rental Host',
    isVerified: true,
    avatar: 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150&q=80',
    onlineStatus: 'Online',
    item: {
      id: 'item-101',
      title: 'Honda Dio 110cc Scooter',
      category: 'Rental',
      price: 'LKR 2,500 / day',
      image: 'https://images.unsplash.com/photo-1558981403-c5f9899a28bc?w=600&q=80',
      location: 'Sabaragamuwa Uni Main Gate',
    },
    unreadCount: 0,
    messages: [
      {
        id: 'm-sel-1',
        sender: 'seller',
        text: 'Hi! Thank you for booking the Honda Dio scooter.',
        createdAt: new Date(Date.now() - 86400000).toISOString(),
        isRead: true,
      },
      {
        id: 'm-sel-2',
        sender: 'user',
        text: 'Hi Kavindu, will you be near the main gate around 9:00 AM?',
        createdAt: new Date(Date.now() - 43200000).toISOString(),
        isRead: true,
      },
      {
        id: 'm-sel-3',
        sender: 'seller',
        text: 'Yes! The key and helmet will be ready at the security gate. Please bring your university student ID.',
        createdAt: new Date(Date.now() - 3600000 * 3).toISOString(),
        isRead: true,
      },
    ],
  },
  {
    id: 'conv-seller-2',
    name: 'Nimali Senanayake',
    role: 'seller',
    badge: 'Student Seller',
    isVerified: false,
    avatar: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150&q=80',
    onlineStatus: 'Active 15m ago',
    item: {
      id: 'item-102',
      title: 'Calculus Early Transcendentals (8th Ed)',
      category: 'Marketplace',
      price: 'LKR 1,500',
      image: 'https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?w=600&q=80',
      location: 'Library Common Area',
    },
    unreadCount: 2,
    messages: [
      {
        id: 'm-sel2-1',
        sender: 'user',
        text: 'Hello! Is this calculus book still available? Are there any torn pages?',
        createdAt: new Date(Date.now() - 7200000).toISOString(),
        isRead: true,
      },
      {
        id: 'm-sel2-2',
        sender: 'seller',
        text: 'Hello! Yes, the textbook is in great condition, no missing or marked pages.',
        createdAt: new Date(Date.now() - 3600000).toISOString(),
        isRead: false,
      },
      {
        id: 'm-sel2-3',
        sender: 'seller',
        text: 'We can meet near the library ground floor tomorrow noon if you like!',
        createdAt: new Date(Date.now() - 1200000).toISOString(),
        isRead: false,
      },
    ],
  },
  {
    id: 'conv-admin-2',
    name: 'Safety & Disputes Desk',
    role: 'admin',
    badge: 'Campus Moderator',
    isVerified: true,
    avatar: 'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=150&q=80',
    onlineStatus: 'Available 8am - 6pm',
    item: null,
    unreadCount: 0,
    messages: [
      {
        id: 'm-adm2-1',
        sender: 'admin',
        text: 'Official UniMart Safety and Dispute Resolution channel. If you face any issues with transactions or damaged rental items, report here.',
        createdAt: new Date(Date.now() - 86400000 * 2).toISOString(),
        isRead: true,
      },
    ],
  },
];

function formatChatMessage(message, userId) {
  let text = message.messageContent;
  let imageUrl = null;
  try {
    const content = JSON.parse(text);
    if (content?.type === 'unimart-chat-image' && /^https?:\/\//i.test(content.url || '')) {
      text = '';
      imageUrl = content.url;
    }
  } catch {
    // Regular text messages are not encoded as JSON.
  }

  return {
    id: String(message.id),
    sender: Number(message.senderId) === Number(userId) ? 'user' : 'seller',
    text,
    imageUrl,
    createdAt: message.createdAt,
    isRead: message.isRead,
  };
}

function formatChatConversation(conversation, userId) {
  const otherParticipant =
    Number(conversation.participantOneId) === Number(userId)
      ? conversation.participantTwo
      : conversation.participantOne;
  const product = conversation.product;

  return {
    id: String(conversation.id),
    name:
      otherParticipant?.userProfile?.fullName ||
      otherParticipant?.email?.split('@')[0] ||
      'UniMart Member',
    role: 'seller',
    roleLabel: otherParticipant?.providerProfile ? 'Seller' : 'Buyer',
    badge: product?.category?.name || 'Marketplace',
    isVerified: otherParticipant?.providerProfile?.verificationStatus === 'VERIFIED',
    avatar:
      otherParticipant?.userProfile?.profilePictureUrl ||
      'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150&q=80',
    onlineStatus: 'Offline',
    item: product
      ? {
          id: String(product.id),
          title: product.title,
          category: product.category?.name || 'Marketplace',
          price: `LKR ${Number(product.price).toLocaleString()}`,
          image: product.images?.[0]?.imageUrl || '',
          location: product.location,
        }
      : null,
    unreadCount: Number(conversation.unreadCount) || 0,
    messages: (conversation.messages || [])
      .slice()
      .reverse()
      .map((message) => formatChatMessage(message, userId)),
    isPersistent: true,
  };
}

function mergeConversation(items, incoming) {
  const existing = items.find((item) => item.id === incoming.id);
  if (!existing) return [incoming, ...items];
  return [incoming, ...items.filter((item) => item.id !== incoming.id)];
}

export function ChatProvider({ children }) {
  const [conversations, setConversations] = useState(DEFAULT_CONVERSATIONS);
  const [currentUserId, setCurrentUserId] = useState(null);
  const [notificationRevision, setNotificationRevision] = useState(0);
  const socketRef = useRef(null);
  const socketTokenRef = useRef(null);

  useEffect(
    () => () => {
      socketRef.current?.disconnect();
    },
    []
  );

  // Compute total unread messages
  const unreadTotal = useMemo(() => {
    return conversations.reduce((acc, conv) => acc + (conv.unreadCount || 0), 0);
  }, [conversations]);

  const connectRealtime = useCallback((token, userId) => {
    if (socketRef.current && socketTokenRef.current === token) return;

    socketRef.current?.disconnect();
    const socketUrl = getBaseUrl().replace(/\/api\/?$/, '');
    const socket = io(socketUrl, {
      auth: { token },
      transports: ['websocket'],
    });

    socket.on('chat:new-message', async (message) => {
      try {
        const conversation = await chatService.getConversation(message.conversationId);
        const formatted = formatChatConversation(conversation, userId);
        setConversations((items) => mergeConversation(items, formatted));
      } catch (error) {
        console.warn('Could not refresh received chat message:', error.message);
      }
    });

    socket.on('notification:new', (notification) => {
      setNotificationRevision((revision) => revision + 1);
      Alert.alert(
        notification.title || 'New notification',
        notification.content || 'You have a new message.'
      );
    });

    socket.on('connect_error', (error) => {
      console.warn('Realtime chat connection failed:', error.message);
    });

    socketRef.current = socket;
    socketTokenRef.current = token;
  }, []);

  const refreshConversations = useCallback(async () => {
    const [token, user] = await Promise.all([getToken(), getUser()]);
    const userId = Number(user?.id);

    if (!token || !Number.isInteger(userId) || userId < 1) {
      socketRef.current?.disconnect();
      socketRef.current = null;
      socketTokenRef.current = null;
      setCurrentUserId(null);
      setConversations((items) => items.filter((item) => !item.isPersistent));
      return;
    }

    setCurrentUserId(userId);
    connectRealtime(token, userId);
    const remoteConversations = await chatService.getConversations();
    const formatted = remoteConversations.map((conversation) =>
      formatChatConversation(conversation, userId)
    );
    setConversations((items) => [
      ...formatted,
      ...items.filter((item) => !item.isPersistent),
    ]);
  }, [connectRealtime]);

  const refreshConversation = useCallback(async (conversationId) => {
    const [token, user] = await Promise.all([getToken(), getUser()]);
    const userId = Number(user?.id);
    if (!token || !Number.isInteger(userId) || userId < 1) {
      throw new Error('Sign in to access this conversation.');
    }

    setCurrentUserId(userId);
    connectRealtime(token, userId);
    const conversation = await chatService.getConversation(conversationId);
    const formatted = formatChatConversation(conversation, userId);
    setConversations((items) => mergeConversation(items, formatted));
    return formatted;
  }, [connectRealtime]);

  const createMarketplaceConversation = useCallback(async (productId) => {
    const [token, user] = await Promise.all([getToken(), getUser()]);
    const userId = Number(user?.id);
    if (!token || !Number.isInteger(userId) || userId < 1) {
      throw new Error('Sign in to chat with the seller.');
    }

    const conversation = await chatService.createMarketplaceConversation(productId);
    const formatted = formatChatConversation(conversation, userId);
    setCurrentUserId(userId);
    connectRealtime(token, userId);
    setConversations((items) => mergeConversation(items, formatted));
    return formatted.id;
  }, [connectRealtime]);

  // Simulate contextual reply from seller or admin after 1-2 seconds
  const simulatePartnerReply = useCallback((conversationId, userText) => {
    setTimeout(() => {
      setConversations((items) => {
        const target = items.find((c) => c.id === conversationId);
        if (!target) return items;

        let replyText = '';
        if (target.role === 'admin') {
          replyText =
            'Thank you for contacting UniMart Support. Our campus administration desk has recorded your message and will update you shortly.';
        } else {
          const lower = userText.toLowerCase();
          if (lower.includes('available') || lower.includes('have')) {
            replyText = 'Yes, it is still available! When would you like to inspect it or arrange pickup?';
          } else if (lower.includes('price') || lower.includes('discount') || lower.includes('last price')) {
            replyText = 'The price listed is student-friendly, but I could consider a small discount if we meet on campus!';
          } else if (lower.includes('where') || lower.includes('meet') || lower.includes('location')) {
            replyText = 'We can meet near the University Main Gate or Student Cafeteria during break times.';
          } else {
            replyText = 'Got it! Thanks for the message. I will check and get back to you in a few minutes.';
          }
        }

        const replyMessage = {
          id: generateId('m'),
          sender: target.role,
          text: replyText,
          createdAt: new Date().toISOString(),
          isRead: false,
        };

        const updated = {
          ...target,
          unreadCount: (target.unreadCount || 0) + 1,
          messages: [...target.messages, replyMessage],
        };

        return [updated, ...items.filter((c) => c.id !== conversationId)];
      });
    }, 1200);
  }, []);

  // Create or retrieve existing conversation with a seller or admin
  const createOrGetConversation = useCallback(({
    name,
    role = 'seller',
    badge,
    isVerified = false,
    avatar,
    item = null,
  }) => {
    const trimmedName = (name || 'Contact').trim();

    // Check if an existing conversation exists with this person for the same item (or same name for admins)
    const existing = conversations.find((c) => {
      const sameName = c.name.toLowerCase() === trimmedName.toLowerCase();
      if (item && c.item) {
        return sameName && (c.item.id === item.id || c.item.title === item.title);
      }
      return sameName && c.role === role;
    });

    if (existing) {
      return existing.id;
    }

    const newId = generateId('conv');
    const newConv = {
      id: newId,
      name: trimmedName,
      role,
      badge: badge || (role === 'admin' ? 'Official Admin' : 'Student Seller'),
      isVerified: role === 'admin' ? true : isVerified,
      avatar:
        avatar ||
        (role === 'admin'
          ? 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&q=80'
          : 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150&q=80'),
      onlineStatus: 'Online',
      item,
      unreadCount: 0,
      messages: [
        {
          id: generateId('m-init'),
          sender: role,
          text:
            role === 'admin'
              ? `Hello! This is UniMart ${trimmedName}. How can we support your campus activities?`
              : `Hi! Thanks for reaching out regarding "${item?.title || 'my listing'}". Feel free to ask any questions.`,
          createdAt: new Date().toISOString(),
          isRead: true,
        },
      ],
    };

    setConversations((prev) => [newConv, ...prev]);
    return newId;
  }, [conversations]);

  // Send a message
  const sendMessage = useCallback(async (conversationId, text) => {
    const trimmedText = text?.trim();
    if (!trimmedText) return;
    let messageContent = { text: trimmedText, imageUrl: null };
    try {
      const content = JSON.parse(trimmedText);
      if (content?.type === 'unimart-chat-image' && typeof content.url === 'string') {
        messageContent = { text: '', imageUrl: content.url };
      }
    } catch {
      // Regular text messages are not encoded as JSON.
    }

    const target = conversations.find((item) => item.id === conversationId);
    if (target?.isPersistent) {
      const user = currentUserId ? null : await getUser();
      const userId = currentUserId || Number(user?.id);
      if (!userId) throw new Error('Sign in to send messages.');

      const message = await chatService.sendMessage(conversationId, trimmedText);
      const formattedMessage = formatChatMessage(message, userId);
      setConversations((items) => {
        const current = items.find((item) => item.id === conversationId);
        if (!current) return items;
        const messages = current.messages.some((item) => item.id === formattedMessage.id)
          ? current.messages
          : [...current.messages, formattedMessage];
        const updated = { ...current, messages };
        return [updated, ...items.filter((item) => item.id !== conversationId)];
      });
      return;
    }

    const userMessage = {
      id: generateId('m'),
      sender: 'user',
      ...messageContent,
      createdAt: new Date().toISOString(),
      isRead: true,
    };

    setConversations((items) => {
      const target = items.find((c) => c.id === conversationId);
      if (!target) return items;

      const updated = {
        ...target,
        messages: [...target.messages, userMessage],
      };

      // Move updated conversation to top
      return [updated, ...items.filter((c) => c.id !== conversationId)];
    });

    // Provide automated simulation replies for a rich interactive experience
    simulatePartnerReply(
      conversationId,
      messageContent.imageUrl ? 'sent an image' : trimmedText
    );
  }, [conversations, currentUserId, simulatePartnerReply]);

  // Mark all messages as read
  const markAsRead = useCallback((conversationId) => {
    const target = conversations.find((item) => item.id === conversationId);
    if (target?.isPersistent) {
      chatService.markAsRead(conversationId).catch((error) => {
        console.warn('Could not mark chat messages as read:', error.message);
      });
    }

    setConversations((items) =>
      items.map((c) => {
        if (c.id === conversationId) {
          return {
            ...c,
            unreadCount: 0,
            messages: c.messages.map((m) => ({ ...m, isRead: true })),
          };
        }
        return c;
      })
    );
  }, [conversations]);

  // Delete conversation
  const deleteConversation = useCallback((conversationId) => {
    setConversations((items) => items.filter((c) => c.id !== conversationId));
  }, []);

  const clearConversations = useCallback(() => {
    setConversations([]);
  }, []);

  return (
    <ChatContext.Provider
      value={{
        conversations,
        unreadTotal,
        notificationRevision,
        createOrGetConversation,
        createMarketplaceConversation,
        refreshConversations,
        refreshConversation,
        sendMessage,
        markAsRead,
        deleteConversation,
        clearConversations,
      }}
    >
      {children}
    </ChatContext.Provider>
  );
}

export function useChat() {
  const context = useContext(ChatContext);
  if (!context) {
    throw new Error('useChat must be used within a ChatProvider');
  }
  return context;
}
