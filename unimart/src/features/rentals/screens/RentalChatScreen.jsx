import Image from '../../../components/AppImage';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as SecureStore from 'expo-secure-store';
import {
  getRentalErrorMessage,
  getRentalMessages,
  openRentalConversation,
  reportRentalChatUser,
  sendRentalMessage,
  setRentalChatBlocked,
  setRentalChatMuted,
} from '../services/rentalService';
import { getValidImageUrl } from '../components/RentalCard';
import RentalChatOptionsSheet from '../components/RentalChatOptionsSheet';
import RentalReportUserSheet from '../components/RentalReportUserSheet';
import RentalBlockUserDialog from '../components/RentalBlockUserDialog';
import { getInitials } from '../utils/rentalDetails';
import {
  QUICK_REPLIES,
  buildChatRows,
  formatChatBookingLine,
  formatMessageTime,
  getBlockNotice,
  mergeMessages,
  normalizeChatSafety,
  searchMessages,
  visibleAfterClear,
} from '../utils/rentalChat';

const BLUE = '#2563EB';
const POLL_MS = 5000;
const MAX_LENGTH = 2000;
// "Clear chat" only hides messages on this phone: the id of the last cleared message, per conversation
const clearedKey = (conversationId) => `rentalChat.clearedThrough.${conversationId}`;
const SAFETY_NOT_READY =
  'Block and mute will work after the next UniMart server update. You can still report this user from the menu.';

function Avatar({ name, url, size = 44 }) {
  const imageUrl = getValidImageUrl(url);
  const [failedUrl, setFailedUrl] = useState(null);
  const circle = { width: size, height: size, borderRadius: size / 2 };
  if (imageUrl !== null && failedUrl !== imageUrl) {
    return <Image avatar source={{ uri: imageUrl }} style={circle} contentFit="cover" onError={() => setFailedUrl(imageUrl)} />;
  }
  return (
    <View style={[circle, styles.avatarFallback]}>
      <Text style={[styles.avatarInitials, { fontSize: size * 0.36 }]}>{getInitials(name)}</Text>
    </View>
  );
}

const MessageBubble = React.memo(function MessageBubble({ message, onRetry }) {
  const mine = message.mine;
  const time = formatMessageTime(message.createdAt);
  let state = '';
  if (mine) {
    if (message.failed) state = 'Not sent · Tap to retry';
    else if (message.pending) state = 'Sending...';
    else state = message.isRead ? 'Read' : 'Sent';
  }
  const bubble = (
    <View style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleTheirs, message.failed && styles.bubbleFailed]}>
      <Text style={[styles.bubbleText, mine && styles.bubbleTextMine]}>{message.text}</Text>
    </View>
  );
  return (
    <View style={[styles.messageRow, mine ? styles.messageRowMine : styles.messageRowTheirs]}>
      {message.failed ? (
        <TouchableOpacity onPress={() => onRetry(message)} accessibilityRole="button" accessibilityLabel="Message not sent. Retry">
          {bubble}
        </TouchableOpacity>
      ) : (
        bubble
      )}
      <View style={[styles.metaRow, mine && styles.metaRowMine]}>
        <Text style={[styles.metaText, message.failed && styles.metaFailed]}>
          {[time, state].filter(Boolean).join(' · ')}
        </Text>
        {mine && message.isRead && !message.pending && !message.failed ? (
          <Ionicons name="checkmark-done" size={16} color="#10B981" style={styles.readIcon} />
        ) : null}
      </View>
    </View>
  );
});

/**
 * Rental chat between a booking's renter and the listing's provider (?bookingId=<id>).
 * Opened from "Message provider" on Request details (renter) or "Message renter" on Booking Requests (provider).
 * New messages are fetched every few seconds while the screen is open.
 */
export default function RentalChatScreen() {
  const router = useRouter();
  const { bookingId: bookingParam } = useLocalSearchParams();
  const bookingId = Array.isArray(bookingParam) ? bookingParam[0] : bookingParam;
  const [chat, setChat] = useState(null);
  const [messages, setMessages] = useState([]);
  const [status, setStatus] = useState('loading'); // 'loading' | 'ready' | 'error'
  const [error, setError] = useState(null);
  const [draft, setDraft] = useState('');
  const [failedImage, setFailedImage] = useState(null);
  const listRef = useRef(null);
  const tempIdRef = useRef(0);
  const activeRef = useRef(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const [clearedThroughId, setClearedThroughId] = useState(null);
  const [blockOpen, setBlockOpen] = useState(false);
  const [muteBusy, setMuteBusy] = useState(false);
  const [unblocking, setUnblocking] = useState(false);

  const open = useCallback(async () => {
    if (!bookingId) {
      setError({ message: 'This chat link is missing its booking.' });
      setStatus('error');
      return;
    }
    try {
      const data = await openRentalConversation(bookingId);
      if (!activeRef.current) return;
      setChat(data);
      setMessages((current) => mergeMessages(current.filter((m) => m.pending || m.failed), data.messages));
      setError(null);
      setStatus('ready');
    } catch (openError) {
      if (!activeRef.current) return;
      setError({ status: openError?.status, message: getRentalErrorMessage(openError, 'Could not open the chat.') });
      setStatus((current) => (current === 'ready' ? 'ready' : 'error'));
    }
  }, [bookingId]);

  const conversationId = chat?.conversationId ?? null;

  useFocusEffect(
    useCallback(() => {
      activeRef.current = true;
      if (conversationId === null) {
        open();
        return () => {
          activeRef.current = false;
        };
      }
      const poll = async () => {
        try {
          const latest = await getRentalMessages(conversationId);
          if (!activeRef.current) return;
          setMessages((current) => mergeMessages(current.filter((m) => m.pending || m.failed), latest));
        } catch {
          // Keep showing what we have; the next poll tries again.
        }
      };
      poll();
      const timer = setInterval(poll, POLL_MS);
      return () => {
        activeRef.current = false;
        clearInterval(timer);
      };
    }, [conversationId, open])
  );

  const deliver = useCallback(
    async (tempMessage) => {
      try {
        const saved = await sendRentalMessage(conversationId, tempMessage.text);
        setMessages((current) => mergeMessages(current.filter((m) => m.id !== tempMessage.id), [saved]));
      } catch (sendError) {
        setMessages((current) => current.map((m) => (m.id === tempMessage.id ? { ...m, pending: false, failed: true } : m)));
        if (sendError?.status === 401) Alert.alert('Session expired', 'Please log in again to send messages.');
        // 403: a block was added since the chat opened; reload so the blocked notice replaces the message box
        if (sendError?.status === 403) {
          Alert.alert('Message not sent', getRentalErrorMessage(sendError, 'You can no longer message this person.'));
          open();
        }
      }
    },
    [conversationId, open]
  );

  const send = useCallback(
    (text) => {
      const content = text.trim();
      if (!content || conversationId === null) return;
      tempIdRef.current -= 1;
      // A temporary id above any real one, so the message sorts last until the server returns the saved copy
      const temp = {
        id: Number.MAX_SAFE_INTEGER + tempIdRef.current,
        text: content,
        mine: true,
        isRead: false,
        pending: true,
        createdAt: new Date().toISOString(),
      };
      setMessages((current) => [...current, temp]);
      setDraft('');
      deliver(temp);
    },
    [conversationId, deliver]
  );

  const retry = useCallback(
    (message) => {
      setMessages((current) => current.map((m) => (m.id === message.id ? { ...m, failed: false, pending: true } : m)));
      deliver(message);
    },
    [deliver]
  );

  useEffect(() => {
    if (conversationId === null) return undefined;
    let cancelled = false;
    SecureStore.getItemAsync(clearedKey(conversationId))
      .then((value) => {
        const id = Number(value);
        if (!cancelled) setClearedThroughId(value && Number.isFinite(id) ? id : null);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [conversationId]);

  const visible = useMemo(() => visibleAfterClear(messages, clearedThroughId), [messages, clearedThroughId]);
  const matches = useMemo(() => searchMessages(visible, searching ? query : ''), [visible, searching, query]);
  const rows = useMemo(() => buildChatRows(matches), [matches]);

  const handleBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/rentals');
  };

  const openListing = () => {
    const listingId = chat?.booking?.listing?.id;
    if (listingId !== undefined && listingId !== null) {
      router.push({ pathname: '/rentalDetails', params: { id: String(listingId) } });
    }
  };

  const showMenu = () => {
    if (chat) setOptionsOpen(true);
  };

  const viewProfile = () => {
    setOptionsOpen(false);
    const providerId = chat?.otherParticipant?.providerId;
    if (providerId !== null && providerId !== undefined) {
      router.push({ pathname: '/providerProfile', params: { id: String(providerId) } });
    }
  };

  const viewListing = () => {
    setOptionsOpen(false);
    openListing();
  };

  const startSearch = () => {
    setOptionsOpen(false);
    setQuery('');
    setSearching(true);
  };

  const stopSearch = () => {
    setSearching(false);
    setQuery('');
  };

  const clearChat = () => {
    setOptionsOpen(false);
    const saved = visible.filter((m) => !m.pending && !m.failed);
    if (saved.length === 0) {
      Alert.alert('Nothing to clear', 'This chat has no messages yet.');
      return;
    }
    Alert.alert(
      'Clear this chat?',
      `The messages are removed from this phone only. ${chat?.otherParticipant?.name ?? 'The other person'} still sees them.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear',
          style: 'destructive',
          onPress: async () => {
            const lastId = Math.max(...saved.map((m) => m.id));
            setClearedThroughId(lastId);
            try {
              await SecureStore.setItemAsync(clearedKey(conversationId), String(lastId));
            } catch {
              Alert.alert('Could not save', 'The chat is cleared for now but may come back after you close the app.');
            }
          },
        },
      ]
    );
  };

  const openReport = () => {
    setOptionsOpen(false);
    setReportOpen(true);
  };

  const safety = normalizeChatSafety(chat?.safety);
  const updateSafety = (next) => {
    if (next) setChat((current) => (current ? { ...current, safety: next } : current));
  };

  const toggleMute = async (nextMuted) => {
    if (!safety.available) {
      Alert.alert('Not available yet', SAFETY_NOT_READY);
      return;
    }
    const previous = chat?.safety;
    updateSafety({ ...safety, muted: nextMuted });
    setMuteBusy(true);
    try {
      updateSafety(await setRentalChatMuted(conversationId, nextMuted));
    } catch (muteError) {
      updateSafety(previous);
      Alert.alert('Could not update notifications', getRentalErrorMessage(muteError, 'Please try again.'));
    } finally {
      setMuteBusy(false);
    }
  };

  const unblock = () => {
    Alert.alert(`Unblock ${other?.name ?? 'this user'}?`, 'You will be able to message each other again in rental chats.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Unblock',
        onPress: async () => {
          setUnblocking(true);
          try {
            updateSafety(await setRentalChatBlocked(conversationId, false));
          } catch (unblockError) {
            Alert.alert('Could not unblock', getRentalErrorMessage(unblockError, 'Please try again.'));
          } finally {
            setUnblocking(false);
          }
        },
      },
    ]);
  };

  const openBlock = () => {
    setOptionsOpen(false);
    if (!safety.available) {
      Alert.alert('Not available yet', SAFETY_NOT_READY);
    } else if (safety.blockedByMe) {
      unblock();
    } else {
      setBlockOpen(true);
    }
  };

  const confirmBlock = async () => {
    try {
      updateSafety(await setRentalChatBlocked(conversationId, true));
    } catch (blockError) {
      throw new Error(getRentalErrorMessage(blockError, 'Could not block this user. Please try again.'));
    }
    setBlockOpen(false);
  };

  const submitReport = async (reason, details) => {
    try {
      await reportRentalChatUser(conversationId, reason, details);
    } catch (reportError) {
      throw new Error(getRentalErrorMessage(reportError, 'Could not send the report. Please try again.'));
    }
    setReportOpen(false);
    Alert.alert('Report sent', 'Thank you. The UniMart team will review it. Your report is confidential.');
  };

  const renderRow = useCallback(
    ({ item }) =>
      item.type === 'day' ? (
        <Text style={styles.dayLabel}>{item.label}</Text>
      ) : (
        <MessageBubble message={item.message} onRetry={retry} />
      ),
    [retry]
  );

  const other = chat?.otherParticipant;
  const roleLabel = other?.role === 'PROVIDER' ? 'Rental provider' : 'Renter';
  const quickReplies = QUICK_REPLIES[chat?.role] ?? QUICK_REPLIES.RENTER;
  const blockNotice = getBlockNotice(chat?.safety, other?.name);

  let body;
  if (status === 'loading') {
    body = (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={BLUE} />
        <Text style={styles.stateText}>Opening chat...</Text>
      </View>
    );
  } else if (status === 'error') {
    const needsLogin = error?.status === 401;
    body = (
      <View style={styles.centered}>
        <Ionicons name={needsLogin ? 'lock-closed-outline' : 'chatbubbles-outline'} size={44} color="#94A3B8" />
        <Text style={styles.stateTitle}>{needsLogin ? 'Log in to chat' : "Couldn't open the chat"}</Text>
        <Text style={styles.stateText}>{needsLogin ? 'Rental chats appear here after you log in.' : error?.message}</Text>
        <TouchableOpacity
          style={styles.stateButton}
          onPress={needsLogin ? () => router.push('/login') : () => open()}
          accessibilityRole="button"
        >
          <Text style={styles.stateButtonText}>{needsLogin ? 'Log In' : 'Try Again'}</Text>
        </TouchableOpacity>
      </View>
    );
  } else {
    const booking = chat.booking;
    const imageUrl = getValidImageUrl(booking.listing.imageUrl);
    const showImage = imageUrl !== null && failedImage !== imageUrl;
    body = (
      <>
        <View style={styles.bookingStrip}>
          {showImage ? (
            <Image rental source={{ uri: imageUrl }} style={styles.bookingThumb} contentFit="cover" onError={() => setFailedImage(imageUrl)} />
          ) : (
            <View style={[styles.bookingThumb, styles.thumbPlaceholder]}>
              <Ionicons name="image-outline" size={20} color="#94A3B8" />
            </View>
          )}
          <View style={styles.bookingInfo}>
            <Text style={styles.bookingTitle} numberOfLines={1}>
              {booking.listing.title}
            </Text>
            <Text style={styles.bookingLine} numberOfLines={1}>
              {formatChatBookingLine(booking)}
            </Text>
          </View>
          <TouchableOpacity onPress={openListing} hitSlop={10} accessibilityRole="button" accessibilityLabel={`View ${booking.listing.title}`}>
            <Text style={styles.viewLink}>View</Text>
          </TouchableOpacity>
        </View>

        <FlatList
          ref={listRef}
          data={rows}
          keyExtractor={(row) => row.key}
          renderItem={renderRow}
          contentContainerStyle={rows.length === 0 ? styles.emptyList : styles.list}
          onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={
            searching && query.trim() ? (
              <View style={styles.centered}>
                <Ionicons name="search" size={40} color="#94A3B8" />
                <Text style={styles.stateTitle}>No messages found</Text>
                <Text style={styles.stateText}>{`Nothing in this chat matches "${query.trim()}".`}</Text>
              </View>
            ) : (
              <View style={styles.centered}>
                <Ionicons name="chatbubbles-outline" size={40} color="#94A3B8" />
                <Text style={styles.stateTitle}>{`Start a conversation with ${other?.name ?? 'them'}`}</Text>
                <Text style={styles.stateText}>Ask about pickup time, place or anything else about this rental.</Text>
              </View>
            )
          }
        />

        {error ? (
          <Text style={styles.inlineError} accessibilityRole="alert">
            {error.message}
          </Text>
        ) : null}

        {blockNotice ? (
          <View style={styles.blockedBar} accessibilityRole="summary">
            <Ionicons name="ban" size={22} color="#EF4444" />
            <View style={styles.blockedTextBox}>
              <Text style={styles.blockedTitle}>{blockNotice.title}</Text>
              <Text style={styles.blockedText}>{blockNotice.text}</Text>
            </View>
            {blockNotice.canUnblock ? (
              <TouchableOpacity
                style={styles.unblockButton}
                onPress={unblock}
                disabled={unblocking}
                accessibilityRole="button"
                accessibilityLabel={`Unblock ${other?.name ?? 'this user'}`}
              >
                {unblocking ? <ActivityIndicator color={BLUE} /> : <Text style={styles.unblockText}>Unblock</Text>}
              </TouchableOpacity>
            ) : null}
          </View>
        ) : (
        <>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.quickReplies}
          keyboardShouldPersistTaps="handled"
          style={styles.quickRepliesBar}
        >
          {quickReplies.map((reply) => (
            <TouchableOpacity key={reply} style={styles.chip} onPress={() => send(reply)} accessibilityRole="button" accessibilityHint="Sends this message">
              <Text style={styles.chipText}>{reply}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        <View style={styles.inputBar}>
          <TextInput
            style={styles.input}
            value={draft}
            onChangeText={setDraft}
            placeholder="Type a message..."
            placeholderTextColor="#94A3B8"
            multiline
            maxLength={MAX_LENGTH}
            accessibilityLabel="Message"
          />
          <TouchableOpacity
            style={[styles.sendButton, !draft.trim() && styles.sendButtonDisabled]}
            onPress={() => send(draft)}
            disabled={!draft.trim()}
            accessibilityRole="button"
            accessibilityLabel="Send message"
          >
            <Ionicons name="arrow-up" size={24} color="#FFFFFF" />
          </TouchableOpacity>
        </View>
        </>
        )}
      </>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right', 'bottom']}>
      <StatusBar style="dark" />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.header}>
          <TouchableOpacity style={styles.headerButton} onPress={handleBack} hitSlop={8} accessibilityRole="button" accessibilityLabel="Go back">
            <Ionicons name="arrow-back" size={24} color="#0F172A" />
          </TouchableOpacity>
          {other ? (
            <View style={styles.headerPerson}>
              <Avatar name={other.name} url={other.avatar} size={42} />
              <View style={styles.headerText}>
                <Text style={styles.headerName} numberOfLines={1} accessibilityRole="header">
                  {other.name}
                </Text>
                <Text style={styles.headerRole}>{roleLabel}</Text>
              </View>
            </View>
          ) : (
            <Text style={[styles.headerName, styles.headerPerson]} accessibilityRole="header">
              Chat
            </Text>
          )}
          <TouchableOpacity
            style={styles.headerButton}
            onPress={showMenu}
            disabled={!chat}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="More options"
          >
            <Ionicons name="ellipsis-horizontal" size={24} color="#0F172A" />
          </TouchableOpacity>
        </View>
        {searching ? (
          <View style={styles.searchBar}>
            <Ionicons name="search" size={20} color="#64748B" />
            <TextInput
              style={styles.searchInput}
              value={query}
              onChangeText={setQuery}
              placeholder="Search in conversation"
              placeholderTextColor="#94A3B8"
              autoFocus
              returnKeyType="search"
              accessibilityLabel="Search in conversation"
            />
            {query.trim() ? (
              <Text style={styles.searchCount}>{`${matches.length} found`}</Text>
            ) : null}
            <TouchableOpacity onPress={stopSearch} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close search">
              <Ionicons name="close" size={22} color="#0F172A" />
            </TouchableOpacity>
          </View>
        ) : null}
        <View style={styles.flex}>{body}</View>
      </KeyboardAvoidingView>

      <RentalChatOptionsSheet
        visible={optionsOpen}
        participant={other}
        onClose={() => setOptionsOpen(false)}
        onViewProfile={other?.providerId !== null && other?.providerId !== undefined ? viewProfile : null}
        onViewListing={viewListing}
        onSearch={startSearch}
        onClearChat={clearChat}
        onReport={openReport}
        safety={safety}
        muteBusy={muteBusy}
        onToggleMute={toggleMute}
        onBlock={openBlock}
      />
      <RentalBlockUserDialog
        visible={blockOpen}
        name={other?.name ?? 'this user'}
        onCancel={() => setBlockOpen(false)}
        onConfirm={confirmBlock}
      />
      <RentalReportUserSheet
        visible={reportOpen}
        name={other?.name ?? 'this user'}
        onClose={() => setReportOpen(false)}
        onSubmit={submitReport}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#F8FAFC' },
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 10,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  headerButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  headerPerson: { flex: 1, flexDirection: 'row', alignItems: 'center', marginLeft: 4 },
  headerText: { flex: 1, marginLeft: 12 },
  headerName: { fontSize: 17, fontWeight: '700', color: '#0F172A' },
  headerRole: { marginTop: 1, fontSize: 13, color: '#64748B' },
  avatarFallback: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#DBEAFE' },
  avatarInitials: { fontWeight: '700', color: BLUE },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  searchInput: { flex: 1, paddingVertical: 8, fontSize: 16, color: '#0F172A' },
  searchCount: { fontSize: 13, color: '#64748B' },
  bookingStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 16,
    marginTop: 12,
    padding: 12,
    borderRadius: 8,
    backgroundColor: '#EEF2F7',
  },
  bookingThumb: { width: 56, height: 56, borderRadius: 6, marginRight: 14 },
  thumbPlaceholder: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#E2E8F0' },
  bookingInfo: { flex: 1, marginRight: 10 },
  bookingTitle: { fontSize: 15, fontWeight: '700', color: '#0F172A' },
  bookingLine: { marginTop: 2, fontSize: 13, color: '#64748B' },
  viewLink: { fontSize: 15, fontWeight: '600', color: BLUE },
  list: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 },
  emptyList: { flexGrow: 1, paddingHorizontal: 16 },
  dayLabel: { alignSelf: 'center', marginVertical: 10, fontSize: 12, fontWeight: '600', color: '#64748B' },
  messageRow: { marginBottom: 14, maxWidth: '80%' },
  messageRowMine: { alignSelf: 'flex-end', alignItems: 'flex-end' },
  messageRowTheirs: { alignSelf: 'flex-start', alignItems: 'flex-start' },
  bubble: { paddingHorizontal: 15, paddingVertical: 11, borderRadius: 8 },
  bubbleMine: { backgroundColor: BLUE },
  bubbleTheirs: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0' },
  bubbleFailed: { opacity: 0.6 },
  bubbleText: { fontSize: 16, lineHeight: 22, color: '#0F172A' },
  bubbleTextMine: { color: '#FFFFFF' },
  metaRow: { flexDirection: 'row', alignItems: 'center', marginTop: 4 },
  metaRowMine: { justifyContent: 'flex-end' },
  metaText: { fontSize: 12, color: '#64748B' },
  metaFailed: { color: '#DC2626' },
  readIcon: { marginLeft: 4 },
  inlineError: { marginHorizontal: 16, marginBottom: 4, fontSize: 12, color: '#B91C1C' },
  // flexShrink 0: the message list takes the free space, so this row must never be squeezed (it cut off the chips)
  quickRepliesBar: { flexGrow: 0, flexShrink: 0 },
  quickReplies: { paddingHorizontal: 16, paddingVertical: 8, gap: 8 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  chipText: { fontSize: 14, color: '#0F172A' },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 12,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  input: {
    flex: 1,
    minHeight: 46,
    maxHeight: 120,
    marginRight: 10,
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 12,
    borderRadius: 23,
    fontSize: 16,
    color: '#0F172A',
    backgroundColor: '#F1F5F9',
  },
  sendButton: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: BLUE },
  sendButtonDisabled: { backgroundColor: '#93C5FD' },
  blockedBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  blockedTextBox: { flex: 1, marginLeft: 12 },
  blockedTitle: { fontSize: 15, fontWeight: '700', color: '#0F172A' },
  blockedText: { marginTop: 2, fontSize: 13, color: '#64748B' },
  unblockButton: {
    minWidth: 92,
    minHeight: 40,
    marginLeft: 12,
    paddingHorizontal: 16,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: BLUE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unblockText: { fontSize: 15, fontWeight: '600', color: BLUE },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32, paddingVertical: 32 },
  stateTitle: { marginTop: 12, fontSize: 16, fontWeight: '700', color: '#0F172A', textAlign: 'center' },
  stateText: { marginTop: 6, fontSize: 14, color: '#64748B', textAlign: 'center' },
  stateButton: { marginTop: 18, paddingHorizontal: 28, paddingVertical: 12, borderRadius: 10, backgroundColor: BLUE },
  stateButtonText: { fontSize: 15, fontWeight: '600', color: '#FFFFFF' },
});
