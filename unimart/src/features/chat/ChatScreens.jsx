import { buildChatRows } from './chatRows';
import Image from '../../components/AppImage';
import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  Modal,
  Alert,
  ScrollView,
  Linking,
  RefreshControl,
  ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { router, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { File } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { useChat } from './ChatContext';
import chatService from '../../services/chatService';

const COLORS = {
  primary: '#2563EB',
  primaryLight: '#EFF6FF',
  primaryBorder: '#BFDBFE',
  background: '#F8FAFC',
  surface: '#FFFFFF',
  border: '#E2E8F0',
  text: '#0F172A',
  textSecondary: '#64748B',
  textMuted: '#94A3B8',
  adminBg: '#F0F9FF',
  adminBorder: '#BAE6FD',
  adminText: '#0369A1',
  sellerBg: '#F0FDF4',
  sellerBorder: '#BBF7D0',
  sellerText: '#15803D',
  danger: '#EF4444',
  warning: '#F59E0B',
};

// Formatter for timestamps
function formatTime(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  const now = new Date();
  const diffHours = (now - date) / (1000 * 60 * 60);

  if (diffHours < 24) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  if (diffHours < 48) {
    return 'Yesterday';
  }
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

// -------------------------------------------------------------
// 1. CONVERSATIONS LIST SCREEN
// -------------------------------------------------------------
export function ConversationList() {
  const insets = useSafeAreaInsets();
  const { conversations: chats, loading, refreshConversations, createOrGetConversation, clearConversations } = useChat();
  const conversations = useMemo(() => chats.filter(chat => !chat.hidden), [chats]);
  const [clearing, setClearing] = useState(false);

  function confirmClear(chat) {
    const title = chat ? 'Delete chat?' : 'Clear all chats?';
    const description = chat
      ? `Remove your chat with ${chat.name} from this device? The other person keeps their messages.`
      : 'Remove all chats from this device, including chats outside the current filter? Other people keep their messages.';
    const clear = async () => {
      setClearing(true);
      try {
        await clearConversations(chat?.id ?? null);
      } catch (error) {
        Alert.alert('Could not clear messages', error.message);
      } finally {
        setClearing(false);
      }
    };
    if (Platform.OS === 'web') {
      if (window.confirm(description)) clear();
      return;
    }
    Alert.alert(title, description, [
      { text: 'Cancel', style: 'cancel' },
      { text: chat ? 'Delete' : 'Clear All', style: 'destructive', onPress: clear },
    ]);
  }

  const [activeTab, setActiveTab] = useState('All'); // 'All' | 'Sellers' | 'Admins'
  const [searchQuery, setSearchQuery] = useState('');
  const [isNewChatModalOpen, setIsNewChatModalOpen] = useState(false);
  const [newSellerName, setNewSellerName] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  useFocusEffect(
    useCallback(() => {
      refreshConversations({ silent: conversations.length > 0 }).catch((error) => {
        console.warn('Could not load persisted conversations:', error.message);
      });
    }, [refreshConversations, conversations.length])
  );

  const handleRefresh = async () => {
    setRefreshing(true);
    await refreshConversations({ silent: true });
    setRefreshing(false);
  };

  // Filter conversations
  const filteredConversations = useMemo(() => {
    return conversations.filter((item) => {
      // Tab filter
      if (activeTab === 'Sellers' && item.role !== 'seller') return false;
      if (activeTab === 'Admins' && item.role !== 'admin') return false;

      // Search filter
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase().trim();
        const matchName = item.name.toLowerCase().includes(query);
        const matchItem = item.item?.title?.toLowerCase().includes(query);
        const matchLastMsg = item.messages[item.messages.length - 1]?.text.toLowerCase().includes(query);
        return matchName || matchItem || matchLastMsg;
      }
      return true;
    });
  }, [conversations, activeTab, searchQuery]);

  function handleOpenChat(id) {
    router.push({ pathname: '/chat/[id]', params: { id } });
  }

  async function handleStartAdminChat(topic) {
    const id = await createOrGetConversation({
      name: `UniMart Support (${topic})`,
      role: 'admin',
      badge: 'Official Support',
      isVerified: true,
      topic,
    });
    setIsNewChatModalOpen(false);
    handleOpenChat(id);
  }

  async function handleStartSellerChat() {
    if (!newSellerName.trim()) return;
    const id = await createOrGetConversation({
      name: newSellerName.trim(),
      role: 'seller',
      badge: 'Student Seller',
      isVerified: false,
    });
    setNewSellerName('');
    setIsNewChatModalOpen(false);
    handleOpenChat(id);
  }

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <StatusBar style="dark" backgroundColor="#FFFFFF" />

      {/* 1. Header */}
      <View style={styles.header}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={styles.iconButton}
          onPress={() => {
            if (router.canGoBack()) {
              router.back();
            } else {
              router.replace('/home');
            }
          }}
        >
          <Ionicons name="arrow-back" size={22} color={COLORS.text} />
        </TouchableOpacity>

        <View style={styles.flex}>
          <Text style={styles.title}>Messages</Text>
        </View>

        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Clear all chats"
          style={[styles.clearAllButton, (!conversations.length || clearing) && { opacity: 0.45 }]}
          disabled={!conversations.length || clearing}
          onPress={() => confirmClear()}
        >
          <Text style={styles.clearAllText}>Clear All</Text>
        </TouchableOpacity>
      </View>

      {/* 2. Search Bar */}
      <View style={styles.searchBarContainer}>
        <Ionicons name="search-outline" size={18} color={COLORS.textSecondary} />
        <TextInput
          style={styles.searchInput}
          placeholder="Search by name, item, or message..."
          placeholderTextColor={COLORS.textMuted}
          value={searchQuery}
          onChangeText={setSearchQuery}
        />
        {searchQuery.length > 0 && (
          <TouchableOpacity onPress={() => setSearchQuery('')}>
            <Ionicons name="close-circle" size={18} color={COLORS.textMuted} />
          </TouchableOpacity>
        )}
      </View>

      {/* 3. Filter Tabs (All, Sellers, Admins) */}
      <View style={styles.tabsRow}>
        {[
          { label: 'All', icon: 'chatbubbles' },
          { label: 'Sellers', icon: 'storefront' },
          { label: 'Admins', icon: 'shield-checkmark' },
        ].map((tab) => {
          const isSelected = activeTab === tab.label;
          let count = conversations.length;
          if (tab.label === 'Sellers') count = conversations.filter((c) => c.role === 'seller').length;
          if (tab.label === 'Admins') count = conversations.filter((c) => c.role === 'admin').length;

          return (
            <TouchableOpacity
              key={tab.label}
              style={[styles.filterTab, isSelected && styles.filterTabActive]}
              onPress={() => setActiveTab(tab.label)}
              accessibilityRole="tab"
              accessibilityState={{ selected: isSelected }}
            >
              <Ionicons
                name={tab.icon}
                size={14}
                color={isSelected ? '#FFFFFF' : COLORS.textSecondary}
              />
              <Text style={[styles.filterTabText, isSelected && styles.filterTabTextActive]}>
                {tab.label} ({count})
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* 4. Conversations List */}
      {loading && conversations.length === 0 ? (
        <View style={[styles.flex, styles.centerEmpty]}>
          <ActivityIndicator size="large" color={COLORS.primary} />
          <Text style={[styles.emptySubtitle, { marginTop: 12, marginBottom: 0 }]}>
            Loading your conversations...
          </Text>
        </View>
      ) : (
      <FlatList
        data={filteredConversations}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            colors={[COLORS.primary]}
            tintColor={COLORS.primary}
          />
        }
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <View style={styles.emptyIconCircle}>
              <Ionicons name="chatbubbles-outline" size={44} color={COLORS.primary} />
            </View>
            <Text style={styles.emptyTitle}>No messages found</Text>
            <Text style={styles.emptySubtitle}>
              {searchQuery
                ? `No conversations matching "${searchQuery}"`
                : activeTab === 'Admins'
                ? 'No inquiries with administrators yet.'
                : 'Connect with sellers about products or message UniMart admins for support.'}
            </Text>

            <TouchableOpacity
              style={styles.emptyCtaButton}
              onPress={() => setIsNewChatModalOpen(true)}
            >
              <Ionicons name="chatbubble-ellipses" size={16} color="#FFFFFF" style={{ marginRight: 6 }} />
              <Text style={styles.emptyCtaButtonText}>Start a New Chat</Text>
            </TouchableOpacity>
          </View>
        }
        renderItem={({ item }) => {
          const lastMessage = item.messages[item.messages.length - 1];
          const hasUnread = (item.unreadCount || 0) > 0;
          const isAdmin = item.role === 'admin';

          return (
            <TouchableOpacity
              style={[styles.conversationCard, hasUnread && styles.conversationCardUnread]}
              onPress={() => handleOpenChat(item.id)}
              activeOpacity={0.8}
            >
              {/* Avatar + Status Indicator */}
              <View style={styles.avatarWrapper}>
                <Image avatar source={{ uri: item.avatar }} style={styles.avatarImage} />
                <View
                  style={[
                    styles.onlineDot,
                    { backgroundColor: item.onlineStatus === 'Online' ? '#10B981' : '#94A3B8' },
                  ]}
                />
              </View>

              {/* Main Content */}
              <View style={styles.flex}>
                <View style={styles.cardTopRow}>
                  <View style={styles.nameContainer}>
                    <Text style={[styles.contactName, hasUnread && styles.contactNameUnread]} numberOfLines={1}>
                      {item.name}
                    </Text>
                    {item.isVerified && (
                      <Ionicons
                        name="checkmark-circle"
                        size={15}
                        color={isAdmin ? COLORS.primary : '#10B981'}
                        style={{ marginLeft: 4 }}
                      />
                    )}
                  </View>
                  <Text style={[styles.timestamp, hasUnread && styles.timestampUnread]}>
                    {formatTime(lastMessage?.createdAt)}
                  </Text>
                </View>

                {/* Role and Item Tags */}
                <View style={styles.tagRow}>
                  <View
                    style={[
                      styles.roleBadge,
                      isAdmin ? styles.roleBadgeAdmin : styles.roleBadgeSeller,
                    ]}
                  >
                    <Ionicons
                      name={isAdmin ? 'shield-checkmark' : 'storefront-outline'}
                      size={11}
                      color={isAdmin ? COLORS.adminText : COLORS.sellerText}
                    />
                    <Text
                      style={[
                        styles.roleBadgeText,
                        isAdmin ? styles.roleBadgeTextAdmin : styles.roleBadgeTextSeller,
                      ]}
                    >
                      {item.badge || (isAdmin ? 'Admin' : 'Seller')}
                    </Text>
                  </View>

                  {item.item && (
                    <View style={styles.itemRefTag}>
                      <Ionicons name="pricetag-outline" size={11} color={COLORS.primary} />
                      <Text style={styles.itemRefText} numberOfLines={1}>
                        {item.item.title}
                      </Text>
                    </View>
                  )}
                </View>

                {/* Last Message Preview */}
                <View style={styles.lastMessageRow}>
                  <Text
                    style={[styles.lastMessageText, hasUnread && styles.lastMessageTextUnread]}
                    numberOfLines={1}
                  >
                    {lastMessage ? (
                      lastMessage.sender === 'user' ? (
                        `You: ${lastMessage.imageUrl ? 'Photo' : lastMessage.text}`
                      ) : (
                        lastMessage.imageUrl ? 'Photo' : lastMessage.text
                      )
                    ) : (
                      'Tap to send a message'
                    )}
                  </Text>

                  {hasUnread && (
                    <View style={styles.unreadBadge}>
                      <Text style={styles.unreadBadgeText}>{item.unreadCount}</Text>
                    </View>
                  )}
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel={`Delete chat with ${item.name}`}
                    disabled={clearing}
                    style={styles.deleteChatButton}
                    hitSlop={6}
                    onPress={event => {
                      event.stopPropagation();
                      confirmClear(item);
                    }}
                  >
                    <Ionicons name="trash-outline" size={18} color="#DC2626" />
                  </TouchableOpacity>
                </View>
              </View>
            </TouchableOpacity>
          );
        }}
      />
      )}

      {/* 5. Start New Chat Modal */}
      <Modal
        visible={isNewChatModalOpen}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setIsNewChatModalOpen(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalTitle}>New Conversation</Text>
                <Text style={styles.modalSubtitle}>Connect with UniMart sellers or campus administration</Text>
              </View>
              <TouchableOpacity
                style={styles.closeBtn}
                onPress={() => setIsNewChatModalOpen(false)}
              >
                <Ionicons name="close" size={22} color={COLORS.text} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.modalContent}>
              {/* Option A: Admin Support Inquiries */}
              <Text style={styles.modalSectionTitle}>Official Admin Desks</Text>
              <View style={styles.adminOptionsContainer}>
                {[
                  { topic: 'General Support', desc: 'Queries regarding UniMart features & services', icon: 'headset-outline' },
                  { topic: 'Identity Verification', desc: 'Student card & vehicle license verification', icon: 'id-card-outline' },
                  { topic: 'Disputes & Refunds', desc: 'Resolution for cancelled or damaged rentals', icon: 'shield-alert-outline' },
                  { topic: 'Report Inappropriate Listing', desc: 'Safety team moderation desk', icon: 'flag-outline' },
                ].map((item) => (
                  <TouchableOpacity
                    key={item.topic}
                    style={styles.adminOptionCard}
                    onPress={() => handleStartAdminChat(item.topic)}
                  >
                    <View style={styles.adminOptionIcon}>
                      <Ionicons name={item.icon} size={20} color={COLORS.primary} />
                    </View>
                    <View style={styles.flex}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Text style={styles.adminOptionTitle}>{item.topic}</Text>
                        <Ionicons name="checkmark-circle" size={14} color={COLORS.primary} />
                      </View>
                      <Text style={styles.adminOptionDesc}>{item.desc}</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color={COLORS.textSecondary} />
                  </TouchableOpacity>
                ))}
              </View>

              {/* Option B: Message a Seller by Name */}
              <Text style={[styles.modalSectionTitle, { marginTop: 20 }]}>Message a Campus Seller</Text>
              <View style={styles.sellerInputBox}>
                <Text style={styles.sellerInputLabel}>Enter Seller / Provider Name:</Text>
                <View style={styles.sellerInputRow}>
                  <TextInput
                    style={styles.sellerTextInput}
                    placeholder="e.g. Sahan Silva, Bike Provider..."
                    placeholderTextColor={COLORS.textMuted}
                    value={newSellerName}
                    onChangeText={setNewSellerName}
                  />
                  <TouchableOpacity
                    style={[styles.startSellerBtn, !newSellerName.trim() && styles.disabledBtn]}
                    disabled={!newSellerName.trim()}
                    onPress={handleStartSellerChat}
                  >
                    <Text style={styles.startSellerBtnText}>Chat</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

    </View>
  );
}

// -------------------------------------------------------------
// 2. CHAT CONVERSATION SCREEN
// -------------------------------------------------------------
export function ChatScreen() {
  const { id } = useLocalSearchParams();
  const convId = Array.isArray(id) ? id[0] : id;
  const {
    conversations,
    sendMessage,
    markAsRead,
    refreshConversation,
    markProductSold,
    setActiveConversationId,
  } = useChat();
  const insets = useSafeAreaInsets();

  const conversation = conversations.find((c) => c.id === String(convId));
  const rows = useMemo(() => buildChatRows(conversation?.messages ?? []), [conversation?.messages]);
  const [inputText, setInputText] = useState('');
  const [pendingAttachment, setPendingAttachment] = useState(null);
  const [sending, setSending] = useState(false);
  const [isSendingImage, setIsSendingImage] = useState(false);
  const flatListRef = useRef(null);

  const [markingSold, setMarkingSold] = useState(false);
  const salePending = useRef(false);
  const product = conversation?.item;
  const isSold = product?.status === 'sold';
  const showSaleAction = product?.isOwner && product.listingType === 'marketplace' &&
    (isSold || product.status === 'available') && /^[1-9]\d*$/.test(conversation?.partnerId);

  async function handleMarkSold() {
    if (!showSaleAction || isSold || salePending.current) return;
    salePending.current = true;
    setMarkingSold(true);
    try {
      await markProductSold(product.id, Number(conversation.partnerId));
    } catch (error) {
      Alert.alert('Update failed', error.message || 'Could not mark this product as sold.');
      await refreshConversation(convId).catch(() => {});
    } finally {
      salePending.current = false;
      setMarkingSold(false);
    }
  }

  const isAdmin = conversation?.role === 'admin';

  // Track active conversation for real-time updates & load message history
  useFocusEffect(
    useCallback(() => {
      if (!convId) return undefined;
      const key = String(convId);
      if (!/^[1-9]\d*$/.test(key) && !key.startsWith('local-')) return undefined;
      setActiveConversationId(key);
      // The conversation response includes its message history.
      if (/^\d+$/.test(key)) {
        refreshConversation(key).catch((error) => {
          if (error?.status !== 404) {
            console.warn('Could not load persisted conversation:', error?.message);
          }
        });
      }
      return () => {
        setActiveConversationId((prev) => (prev === key ? null : prev));
      };
    }, [convId, setActiveConversationId, refreshConversation])
  );

  // Mark unread messages as read upon entering
  useEffect(() => {
    if (conversation && conversation.unreadCount > 0) {
      markAsRead(conversation.id);
    }
  }, [conversation, markAsRead]);

  async function handleSend() {
    if ((!inputText.trim() && !pendingAttachment) || !conversation || sending) return;
    const textToSend = inputText;
    const attachmentToSend = pendingAttachment;
    setInputText('');
    setPendingAttachment(null);
    setSending(true);
    try {
      await sendMessage(conversation.id, textToSend, attachmentToSend);
    } catch (error) {
      Alert.alert('Message not sent', error?.message || 'Please try again.');
    } finally {
      setSending(false);
    }
  }

  async function handleQuickPrompt(text) {
    if (!conversation) return;
    try {
      await sendMessage(conversation.id, text);
    } catch (error) {
      Alert.alert('Message not sent', error.message || 'Please try again.');
    }
  }

  async function handlePickImage(source) {
    if (!conversation || isSendingImage) return;
    setIsSendingImage(true);
    try {
      const permission =
        source === 'camera'
          ? await ImagePicker.requestCameraPermissionsAsync()
          : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert(
          source === 'camera' ? 'Camera permission required' : 'Gallery permission required',
          source === 'camera'
            ? 'Allow camera access to take a photo.'
            : 'Allow photo access to choose an image.'
        );
        return;
      }

      const options = {
        mediaTypes: ['images'],
        quality: 0.8,
        preferredAssetRepresentationMode:
          ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
      };
      const result =
        source === 'camera'
          ? await ImagePicker.launchCameraAsync(options)
          : await ImagePicker.launchImageLibraryAsync(options);
      const asset = result.canceled ? null : result.assets?.[0];
      if (!asset) return;

      const imageUrl = conversation.isPersistent
        ? await chatService.uploadImage(conversation.id, asset)
        : asset.uri;
      await sendMessage(
        conversation.id,
        JSON.stringify({ type: 'unimart-chat-image', url: imageUrl })
      );
    } catch (error) {
      Alert.alert('Image not sent', error.message || 'Could not send the selected image.');
    } finally {
      setIsSendingImage(false);
    }
  }

  function showImageOptions() {
    Alert.alert('Send an image', 'Choose how to add a photo.', [
      { text: 'Choose from gallery', onPress: () => handlePickImage('gallery') },
      { text: 'Take a photo', onPress: () => handlePickImage('camera') },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }

  async function handleCallPartner() {
    if (!conversation) return;
    if (isAdmin) {
      Alert.alert(
        'UniMart Helpdesk',
        'Support inquiries are handled directly in this chat or via support@unimart.lk.'
      );
      return;
    }
    const phone = conversation.phone?.trim();
    if (!phone) {
      Alert.alert(
        'Phone Unavailable',
        `${conversation.name} has not shared a phone number. Please message them here.`
      );
      return;
    }
    const telUrl = `tel:${phone.replace(/\s+/g, '')}`;
    try {
      await Linking.openURL(telUrl);
    } catch {
      Alert.alert('Call Unavailable', `Could not open dialer for ${phone}.`);
    }
  }

  function handleViewItem() {
    const item = conversation?.item;
    if (!item?.id) {
      Alert.alert('Listing Unavailable', 'No linked listing found for this conversation.');
      return;
    }
    const isRental =
      item.listingType === 'rental' ||
      String(item.category || '').toLowerCase().includes('rental');
    router.push({
      pathname: isRental ? '/rentalDetails' : '/productDetails',
      params: { id: item.id },
    });
  }

  async function handlePickAttachment() {
    try {
      if (Platform.OS === 'web' && typeof document !== 'undefined') {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'image/*,application/pdf';
        input.onchange = () => {
          const picked = input.files?.[0];
          if (!picked) return;
          const isImage = picked.type.startsWith('image/');
          const objectUrl = URL.createObjectURL(picked);
          setPendingAttachment({
            uri: objectUrl,
            type: isImage ? 'image' : 'file',
            name: picked.name || 'Attachment',
          });
        };
        input.click();
        return;
      }

      const result = await File.pickFileAsync({
        multipleFiles: false,
        mimeTypes: ['image/*', 'application/pdf'],
      });
      if (result && !result.canceled && result.result) {
        const pickedFile = result.result;
        const mime = String(pickedFile.type || '').toLowerCase();
        const name = pickedFile.name || 'Attachment';
        const isImage =
          mime.startsWith('image/') || /\.(png|jpe?g|gif|webp)$/i.test(name);
        setPendingAttachment({
          uri: pickedFile.uri,
          type: isImage ? 'image' : 'file',
          name,
        });
      }
    } catch (err) {
      console.warn('Attachment pick cancelled or failed:', err?.message);
    }
  }

  // Quick inquiry chips based on role
  const quickChips = isAdmin
    ? [
        'How do I verify my student account?',
        'What is the rental cancellation policy?',
        'How do refunds work?',
        'I want to report an issue',
      ]
    : [
        'Is this still available?',
        'Can we meet near the Main Gate?',
        'Is the price negotiable?',
        'What is the condition?',
      ];

  if (!conversation) {
    return (
      <View style={[styles.screen, styles.centerEmpty, { paddingTop: insets.top }]}>
        <Ionicons name="alert-circle-outline" size={48} color={COLORS.danger} />
        <Text style={styles.emptyTitle}>Conversation Not Found</Text>
        <Text style={styles.emptySubtitle}>The requested chat thread is no longer available.</Text>
        <TouchableOpacity style={styles.emptyCtaButton} onPress={() => router.back()}>
          <Text style={styles.emptyCtaButtonText}>Back to Messages</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={[styles.screen, { paddingTop: insets.top, paddingBottom: 8 }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 0}
    >
      <StatusBar style="dark" backgroundColor="#FFFFFF" />

      {/* 1. Header */}
      <View style={styles.chatHeader}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={styles.iconButton}
          onPress={() => router.back()}
        >
          <Ionicons name="arrow-back" size={22} color={COLORS.text} />
        </TouchableOpacity>

        {/* User / Admin Avatar & Info */}
        <Image avatar source={{ uri: conversation.avatar }} style={styles.chatHeaderAvatar} />

        <View style={styles.flex}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Text style={styles.chatHeaderName} numberOfLines={1}>
              {conversation.name}
            </Text>
            {conversation.isVerified && (
              <Ionicons
                name="checkmark-circle"
                size={15}
                color={isAdmin ? COLORS.primary : '#10B981'}
              />
            )}
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View
              style={[
                styles.roleBadgeHeader,
                isAdmin ? styles.roleBadgeAdmin : styles.roleBadgeSeller,
              ]}
            >
              <Text
                style={[
                  styles.roleBadgeHeaderText,
                  isAdmin ? styles.roleBadgeTextAdmin : styles.roleBadgeTextSeller,
                ]}
              >
                {conversation.roleLabel || (isAdmin ? 'UniMart Admin' : 'Seller')}
              </Text>
            </View>
            <Text style={styles.chatHeaderStatus}>{conversation.onlineStatus || 'Online'}</Text>
          </View>
        </View>

        {/* Call / Action Icon */}
        <TouchableOpacity
          style={styles.headerActionBtn}
          onPress={handleCallPartner}
          accessibilityRole="button"
          accessibilityLabel={isAdmin ? 'Support info' : `Call ${conversation.name}`}
        >
          <Ionicons
            name={isAdmin ? 'shield-outline' : 'call-outline'}
            size={20}
            color={COLORS.primary}
          />
        </TouchableOpacity>
      </View>

      {/* 2. Item Banner (if chatting with a seller about a product or rental) */}
      {conversation.item && (
        <View style={styles.itemBanner}>
          {conversation.item.image ? (
            <Image rental={conversation.item.listingType === 'rental'} source={{ uri: conversation.item.image }} style={styles.itemBannerImg} />
          ) : (
            <View style={[styles.itemBannerImg, { alignItems: 'center', justifyContent: 'center' }]}>
              <Ionicons name="pricetag-outline" size={20} color={COLORS.textMuted} />
            </View>
          )}
          <View style={styles.flex}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
              <View style={styles.categoryMiniPill}>
                <Text numberOfLines={1} style={styles.categoryMiniPillText}>{conversation.item.category}</Text>
              </View>
              {conversation.item.price ? (
                <Text style={styles.itemBannerPrice}>{conversation.item.price}</Text>
              ) : null}
            </View>
            <Text style={styles.itemBannerTitle} numberOfLines={1}>
              {conversation.item.title}
            </Text>
            {conversation.item.location && (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 2 }}>
                <Ionicons name="location-outline" size={11} color={COLORS.textSecondary} />
                <Text style={styles.itemBannerLocation} numberOfLines={1}>
                  {conversation.item.location}
                </Text>
              </View>
            )}
          </View>

          <View style={styles.itemActions}>
            <TouchableOpacity
              style={styles.itemBannerAction}
              onPress={handleViewItem}
              accessibilityRole="button"
              accessibilityLabel={`View ${conversation.item.title}`}
            >
              <Text style={styles.itemBannerActionText}>View</Text>
            </TouchableOpacity>
            {showSaleAction && (
              <TouchableOpacity
                style={[styles.saleAction, isSold && styles.saleDisabled]}
                accessibilityRole="button"
                disabled={isSold || markingSold}
                accessibilityState={{ disabled: isSold || markingSold, busy: markingSold }}
                onPress={handleMarkSold}
                activeOpacity={0.7}
              >
                {markingSold && !isSold ? (
                  <ActivityIndicator size="small" color="#059669" />
                ) : (
                  <Ionicons name="checkmark-done" size={14} color={isSold ? styles.soldText.color : styles.saleText.color} />
                )}
                <Text style={[styles.saleText, isSold && styles.soldText]}>{isSold ? 'Sold' : 'Mark as Sold'}</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      )}

      {/* 3. Messages List */}
      <FlatList
        ref={flatListRef}
        data={rows}
        keyExtractor={(row) => row.key}
        contentContainerStyle={styles.messagesList}
        showsVerticalScrollIndicator={false}
        onContentSizeChange={() => flatListRef.current?.scrollToEnd({ animated: true })}
        renderItem={({ item: row }) => {
          if (row.type === 'day') {
            return <Text accessibilityRole="header" style={styles.dayLabel}>{row.label}</Text>;
          }
          const item = row.message;
          const isMe = item.sender === 'user';
          const isSenderAdmin = item.sender === 'admin';

          return (
            <View
              style={[
                styles.messageRow,
                isMe ? styles.messageRowMe : styles.messageRowPartner,
              ]}
            >
              {!isMe && (
                <Image avatar
                  source={{ uri: conversation.avatar }}
                  style={styles.messagePartnerAvatar}
                />
              )}

              <View
                style={[
                  styles.messageBubble,
                  isMe
                    ? styles.messageBubbleMe
                    : isSenderAdmin
                    ? styles.messageBubbleAdmin
                    : styles.messageBubblePartner,
                ]}
              >
                {/* Admin Header if sender is admin */}
                {isSenderAdmin && (
                  <View style={styles.adminMessageHeader}>
                    <Ionicons name="shield-checkmark" size={12} color={COLORS.adminText} />
                    <Text style={styles.adminMessageHeaderText}>Official UniMart Admin</Text>
                  </View>
                )}

                {/* Attachment preview if present */}
                {item.imageUrl ? (
                  <Image
                    source={{ uri: item.imageUrl }}
                    style={styles.messageAttachmentImage}
                    resizeMode="cover"
                    accessibilityLabel="Image attachment"
                  />
                ) : item.attachment?.uri ? (
                  item.attachment.type === 'image' ? (
                    <Image
                      source={{ uri: item.attachment.uri }}
                      style={styles.messageAttachmentImage}
                      resizeMode="cover"
                    />
                  ) : (
                    <View style={[styles.messageAttachmentFile, isMe && styles.messageAttachmentFileMe]}>
                      <Ionicons
                        name="document-text-outline"
                        size={16}
                        color={isMe ? '#FFFFFF' : COLORS.primary}
                      />
                      <Text
                        style={[
                          styles.messageAttachmentName,
                          isMe && { color: '#FFFFFF' },
                        ]}
                        numberOfLines={1}
                      >
                        {item.attachment.name || 'Attachment'}
                      </Text>
                    </View>
                  )
                ) : null}

                {item.text ? (
                  <Text
                    style={[
                      styles.messageText,
                      isMe
                        ? styles.messageTextMe
                        : isSenderAdmin
                        ? styles.messageTextAdmin
                        : styles.messageTextPartner,
                    ]}
                    selectable
                  >
                    {item.text}
                  </Text>
                ) : null}

                <View style={styles.messageFooter}>
                  <Text
                    style={[
                      styles.messageTime,
                      isMe ? styles.messageTimeMe : styles.messageTimePartner,
                    ]}
                  >
                    {formatTime(item.createdAt)}
                  </Text>
                  {isMe && (
                    <Ionicons
                      name={
                        item.status === 'failed'
                          ? 'alert-circle-outline'
                          : item.status === 'sending'
                            ? 'time-outline'
                            : item.isRead
                              ? 'checkmark-done'
                              : 'checkmark'
                      }
                      size={13}
                      color={item.status === 'failed' ? '#FCA5A5' : '#BFDBFE'}
                      style={{ marginLeft: 3 }}
                    />
                  )}
                </View>
              </View>
            </View>
          );
        }}
      />

      {/* 4. Quick Suggestion Chips */}
      <View style={styles.quickChipsWrapper}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.quickChipsContent}
        >
          {quickChips.map((chip, idx) => (
            <TouchableOpacity
              key={idx}
              style={styles.quickChip}
              onPress={() => handleQuickPrompt(chip)}
            >
              <Text style={styles.quickChipText}>{chip}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {/* Pending Attachment Preview */}
      {pendingAttachment && (
        <View style={styles.pendingAttachmentBar}>
          {pendingAttachment.type === 'image' ? (
            <Image
              source={{ uri: pendingAttachment.uri }}
              style={styles.pendingAttachmentThumb}
            />
          ) : (
            <View style={styles.pendingAttachmentIcon}>
              <Ionicons name="document-text-outline" size={20} color={COLORS.primary} />
            </View>
          )}
          <Text style={styles.pendingAttachmentName} numberOfLines={1}>
            {pendingAttachment.name}
          </Text>
          <TouchableOpacity
            onPress={() => setPendingAttachment(null)}
            accessibilityLabel="Remove attachment"
          >
            <Ionicons name="close-circle" size={20} color={COLORS.textMuted} />
          </TouchableOpacity>
        </View>
      )}

      {/* 5. Message Input Composer */}
      <View style={styles.composerContainer}>
        <TouchableOpacity
          style={styles.composerAttachBtn}
          onPress={conversation?.isPersistent ? showImageOptions : handlePickAttachment}
          disabled={isSendingImage}
          accessibilityRole="button"
          accessibilityLabel={isSendingImage ? 'Sending image' : 'Attach photo or document'}
        >
          <Ionicons
            name={isSendingImage ? 'time-outline' : 'image-outline'}
            size={22}
            color={COLORS.textSecondary}
          />
        </TouchableOpacity>

        <TextInput style={styles.composerInput} placeholder={isAdmin ? 'Message UniMart Support...' : 'Message seller...'} placeholderTextColor={COLORS.textMuted} value={inputText} onChangeText={setInputText} multiline maxLength={1000}/>

        <TouchableOpacity
          style={[
            styles.sendBtn,
            (!inputText.trim() && !pendingAttachment) || sending ? styles.sendBtnDisabled : null,
          ]}
          disabled={(!inputText.trim() && !pendingAttachment) || sending}
          onPress={handleSend}
          accessibilityRole="button"
          accessibilityLabel="Send message"
        >
          <Ionicons name="send" size={18} color="#FFFFFF" />
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  flex: {
    flex: 1,
  },
  centerEmpty: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },

  // Header
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    gap: 12,
  },
  iconButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: COLORS.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 19,
    fontWeight: '700',
    color: COLORS.text,
  },
  clearAllButton: { paddingHorizontal: 10, paddingVertical: 8 },
  clearAllText: { color: COLORS.primary, fontSize: 13, fontWeight: '600' },
  deleteChatButton: { padding: 5, marginLeft: 6 },

  // Search Bar
  searchBarContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    marginHorizontal: 16,
    marginTop: 12,
    marginBottom: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    color: COLORS.text,
    padding: 0,
  },

  // Tabs
  tabsRow: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingVertical: 6,
    gap: 8,
  },
  filterTab: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 14,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 6,
  },
  filterTabActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  filterTabText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  filterTabTextActive: {
    color: '#FFFFFF',
  },

  // List
  listContent: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 24,
  },
  conversationCard: {
    flexDirection: 'row',
    padding: 14,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 10,
    gap: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 4,
    elevation: 1,
  },
  conversationCardUnread: {
    borderColor: '#93C5FD',
    backgroundColor: '#FAFCFF',
  },
  avatarWrapper: {
    position: 'relative',
  },
  avatarImage: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: '#E2E8F0',
  },
  onlineDot: {
    position: 'absolute',
    bottom: 2,
    right: 2,
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  cardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  nameContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 8,
  },
  contactName: {
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.text,
  },
  contactNameUnread: {
    fontWeight: '700',
  },
  timestamp: {
    fontSize: 11,
    color: COLORS.textMuted,
  },
  timestampUnread: {
    color: COLORS.primary,
    fontWeight: '600',
  },
  tagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
    marginBottom: 4,
  },
  roleBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    gap: 4,
  },
  roleBadgeAdmin: {
    backgroundColor: COLORS.adminBg,
    borderColor: COLORS.adminBorder,
    borderWidth: 1,
  },
  roleBadgeSeller: {
    backgroundColor: COLORS.sellerBg,
    borderColor: COLORS.sellerBorder,
    borderWidth: 1,
  },
  roleBadgeText: {
    fontSize: 10,
    fontWeight: '600',
  },
  roleBadgeTextAdmin: {
    color: COLORS.adminText,
  },
  roleBadgeTextSeller: {
    color: COLORS.sellerText,
  },
  itemRefTag: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.primaryLight,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    gap: 4,
    maxWidth: '65%',
  },
  itemRefText: {
    fontSize: 10,
    fontWeight: '500',
    color: COLORS.primary,
  },
  lastMessageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  lastMessageText: {
    fontSize: 13,
    color: COLORS.textSecondary,
    flex: 1,
  },
  lastMessageTextUnread: {
    color: COLORS.text,
    fontWeight: '600',
  },
  unreadBadge: {
    backgroundColor: COLORS.primary,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 5,
    marginLeft: 6,
  },
  unreadBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#FFFFFF',
  },

  // Empty State
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 50,
    paddingHorizontal: 24,
  },
  emptyIconCircle: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: COLORS.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: COLORS.text,
    marginBottom: 6,
  },
  emptySubtitle: {
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 20,
  },
  emptyCtaButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.primary,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 10,
  },
  emptyCtaButtonText: {
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 14,
  },

  // Modal
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '85%',
    paddingBottom: 20,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: COLORS.text,
  },
  modalSubtitle: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalContent: {
    padding: 20,
  },
  modalSectionTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.text,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 10,
  },
  adminOptionsContainer: {
    gap: 8,
  },
  adminOptionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: COLORS.border,
    gap: 12,
  },
  adminOptionIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  adminOptionTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.text,
  },
  adminOptionDesc: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  sellerInputBox: {
    padding: 14,
    borderRadius: 12,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  sellerInputLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textSecondary,
    marginBottom: 8,
  },
  sellerInputRow: {
    flexDirection: 'row',
    gap: 8,
  },
  sellerTextInput: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 13,
    color: COLORS.text,
  },
  startSellerBtn: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  startSellerBtnText: {
    color: '#FFFFFF',
    fontWeight: '600',
    fontSize: 13,
  },
  disabledBtn: {
    opacity: 0.5,
  },

  // -------------------------
  // Chat Detail Screen Styles
  // -------------------------
  chatHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    gap: 10,
  },
  chatHeaderAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#E2E8F0',
  },
  chatHeaderName: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.text,
  },
  roleBadgeHeader: {
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  roleBadgeHeaderText: {
    fontSize: 9,
    fontWeight: '700',
  },
  chatHeaderStatus: {
    fontSize: 11,
    color: COLORS.textSecondary,
  },
  // Item Banner in Chat
  itemBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    gap: 10,
  },
  itemBannerImg: {
    width: 44,
    height: 44,
    borderRadius: 8,
    backgroundColor: '#E2E8F0',
  },
  categoryMiniPill: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  categoryMiniPillText: {
    fontSize: 9,
    fontWeight: '600',
    color: COLORS.textSecondary,
    textTransform: 'uppercase',
  },
  itemBannerPrice: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.primary,
  },
  itemBannerTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.text,
    marginTop: 1,
  },
  itemBannerLocation: {
    fontSize: 10,
    color: COLORS.textSecondary,
  },
  itemActions: { flexDirection: 'row', gap: 5, alignItems: 'center' },
  saleAction: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: 5,
    paddingVertical: 4,
    borderRadius: 6,
  },
  saleText: { fontSize: 11, fontWeight: '600', color: '#059669' },
  saleDisabled: { backgroundColor: '#F1F5F9', borderColor: '#CBD5E1' },
  soldText: { color: '#94A3B8' },
  itemBannerAction: {
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
    backgroundColor: COLORS.primaryLight,
    borderWidth: 1,
    borderColor: COLORS.primaryBorder,
  },
  itemBannerActionText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.primary,
  },

  // Messages List
  dayLabel: {
    alignSelf: 'center',
    marginVertical: 6,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 14,
    backgroundColor: '#EAF1FF',
    color: '#425675',
    fontSize: 12,
    fontWeight: '600',
  },
  messagesList: {
    paddingHorizontal: 14,
    paddingVertical: 14,
    gap: 10,
  },
  messageRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 6,
  },
  messageRowMe: {
    justifyContent: 'flex-end',
  },
  messageRowPartner: {
    justifyContent: 'flex-start',
  },
  messagePartnerAvatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    marginBottom: 2,
  },
  messageBubble: {
    maxWidth: '78%',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 16,
  },
  messageBubbleMe: {
    backgroundColor: COLORS.primary,
    borderBottomRightRadius: 4,
  },
  messageBubblePartner: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: COLORS.border,
    borderBottomLeftRadius: 4,
  },
  messageBubbleAdmin: {
    backgroundColor: COLORS.adminBg,
    borderWidth: 1,
    borderColor: COLORS.adminBorder,
    borderBottomLeftRadius: 4,
  },
  adminMessageHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginBottom: 3,
  },
  adminMessageHeaderText: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.adminText,
  },
  messageText: {
    fontSize: 14,
    lineHeight: 20,
  },
  messageImage: {
    width: 160,
    height: 160,
    borderRadius: 10,
    backgroundColor: '#E2E8F0',
  },
  messageTextMe: {
    color: '#FFFFFF',
  },
  messageTextPartner: {
    color: COLORS.text,
  },
  messageTextAdmin: {
    color: '#0C4A6E',
  },
  messageFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-end',
    marginTop: 4,
  },
  messageTime: {
    fontSize: 10,
  },
  messageTimeMe: {
    color: '#BFDBFE',
  },
  messageTimePartner: {
    color: COLORS.textMuted,
  },

  // Quick Chips
  quickChipsWrapper: {
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  quickChipsContent: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 8,
  },
  quickChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  quickChipText: {
    fontSize: 12,
    color: COLORS.textSecondary,
    fontWeight: '500',
  },

  // Composer
  composerContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    gap: 8,
  },
  composerAttachBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  composerInput: {
    flex: 1,
    backgroundColor: COLORS.background,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 8,
    fontSize: 14,
    color: COLORS.text,
    maxHeight: 100,
  },
  sendBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnDisabled: {
    opacity: 0.4,
  },
  messageAttachmentImage: {
    width: 210,
    height: 150,
    borderRadius: 10,
    marginBottom: 6,
    backgroundColor: '#E2E8F0',
  },
  messageAttachmentFile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: COLORS.primaryLight,
    marginBottom: 6,
  },
  messageAttachmentFileMe: {
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  messageAttachmentName: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.text,
    maxWidth: 165,
  },
  pendingAttachmentBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    gap: 10,
  },
  pendingAttachmentThumb: {
    width: 36,
    height: 36,
    borderRadius: 6,
    backgroundColor: '#E2E8F0',
  },
  pendingAttachmentIcon: {
    width: 36,
    height: 36,
    borderRadius: 6,
    backgroundColor: COLORS.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pendingAttachmentName: {
    flex: 1,
    fontSize: 13,
    color: COLORS.text,
    fontWeight: '500',
  },
});
