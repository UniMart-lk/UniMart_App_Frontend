import React, { useState, useCallback, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  TextInput,
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  Modal,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Picker from 'expo-image-picker';
import { useAppTheme } from '../../context/ThemeContext';
import Skeleton, { Retry } from '../../components/Skeleton';
import { apiRequest } from '../../services/api';
import { useChat } from './ChatContext';

const categories = {
  'Account & Verification': 'person-circle-outline',
  Marketplace: 'storefront-outline',
  Rentals: 'car-outline',
  'Reports & Reviews': 'flag-outline',
  'Technical Issues': 'construct-outline',
  Other: 'chatbubbles-outline',
};
const statuses = {
  OPEN: ['Open', '#B45309', '#FEF3C7'],
  IN_PROGRESS: ['In Progress', '#1D4ED8', '#DBEAFE'],
  RESOLVED: ['Resolved', '#047857', '#D1FAE5'],
};
const row = { flexDirection: 'row', alignItems: 'center', gap: 10 };
const bold = { fontWeight: '700', fontSize: 16 };
const button = {
  ...row,
  justifyContent: 'center',
  backgroundColor: '#2563EB',
  borderRadius: 12,
  padding: 14,
};
const card = (c) => ({
  backgroundColor: c.surface,
  borderColor: c.divider,
  borderWidth: 1,
  borderRadius: 14,
  padding: 15,
  gap: 10,
});
const open = (id) => router.push({ pathname: '/supportChat', params: { id } });
function Badge({ status }) {
  const [label, color, backgroundColor] = statuses[status];
  return (
    <Text
      style={{
        color,
        backgroundColor,
        fontWeight: '600',
        fontSize: 12,
        paddingHorizontal: 9,
        paddingVertical: 4,
        borderRadius: 12,
      }}
    >
      {label}
    </Text>
  );
}
function Frame({ title, children }) {
  const { colors: c } = useAppTheme();
  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: c.background }}>
      <View
        style={{
          ...row,
          padding: 16,
          borderBottomWidth: 1,
          borderColor: c.divider,
          backgroundColor: c.surface,
        }}
      >
        <Pressable
          accessibilityLabel="Back"
          hitSlop={12}
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/profile'))}
        >
          <Ionicons name="arrow-back" size={24} color={c.text} />
        </Pressable>
        <Text style={{ ...bold, color: c.text, flex: 1, textAlign: 'center', fontSize: 19 }}>
          {title}
        </Text>
        <Ionicons name="shield-checkmark" size={22} color={c.primary} />
      </View>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {children}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function useTickets(enabled = true, id = null) {
  const [data, setData] = useState(null),
    [error, setError] = useState(''),
    [revision, setRevision] = useState(0);
  const { notificationRevision } = useChat();
  const refresh = () => setRevision((n) => n + 1);
  const loaded = useRef(null);
  // Refresh on socket notifications and manual retry, even on the same ticket.
  useFocusEffect(
    useCallback(() => {
      if (!enabled) return;
      let live = true,
        busy = false;
      async function load() {
        if (busy) return;
        busy = true;
        try {
          const first = id && loaded.current !== id;
          const result = await apiRequest(
            '/support' + (id ? '/' + id + (first ? '?image=true' : '') : ''),
          );
          if (!live) return;
          loaded.current = id;
          setData((old) => (id ? { ...result, image: first ? result.image : old?.image } : result));
          setError('');
          if (id && result.userUnread)
            await apiRequest('/support/' + id + '/read', {
              method: 'POST',
              body: JSON.stringify({ updatedAt: result.updatedAt }),
            });
        } catch (e) {
          if (live) setError(e.message);
        } finally {
          busy = false;
        }
      }
      load();
      const timer = setInterval(load, id ? 5000 : 30000);
      return () => {
        live = false;
        clearInterval(timer);
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [id, enabled, notificationRevision, revision]),
  );
  return { data, error, refresh };
}

export function TicketRow({ ticket: t }) {
  const { colors: c } = useAppTheme();
  return (
    <Pressable
      onPress={() => open(t.id)}
      style={{ ...card(c), marginBottom: 10, borderColor: t.unread ? c.primary : c.divider }}
    >
      <View style={row}>
        <Ionicons name="shield-checkmark" color={c.primary} size={20} />
        <Text style={{ ...bold, color: c.text, flex: 1 }}>UniMart Support</Text>
        <Badge status={t.status} />
      </View>
      <Text style={{ color: c.text, fontWeight: '600' }} numberOfLines={1}>
        #{t.id} {t.subject}
      </Text>
      <Text numberOfLines={1} style={{ color: c.textSecondary }}>
        {t.last?.fromAdmin ? '' : 'You: '}
        {t.last?.body}
      </Text>
      <Text style={{ color: t.unread ? c.primary : c.textMuted, fontSize: 12 }}>
        {t.unread ? 'New update  |  ' : ''}
        {new Date(t.updatedAt).toLocaleString()}
      </Text>
    </Pressable>
  );
}

export function Help() {
  const { colors: c } = useAppTheme();
  const { data, error, refresh } = useTickets();
  return (
    <Frame title="Help & Support">
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
        <Text style={{ ...bold, fontSize: 22, color: c.text }}>How can we help you?</Text>
        <Text style={{ color: c.textSecondary }}>Select a category to contact our team.</Text>
        <View style={{ ...card(c), paddingVertical: 0, gap: 0 }}>
          {Object.entries(categories).map(([category, icon], i) => (
            <Pressable
              key={category}
              style={{ ...row, paddingVertical: 17, borderTopWidth: i ? 1 : 0, borderColor: c.divider }}
              onPress={() => router.push({ pathname: '/contactSupport', params: { category } })}
            >
              <Ionicons name={icon} color={c.primary} size={22} />
              <Text style={{ flex: 1, color: c.text, fontSize: 16 }}>{category}</Text>
              <Ionicons name="chevron-forward" color={c.textMuted} size={18} />
            </Pressable>
          ))}
        </View>
        <Text style={{ ...bold, color: c.text, marginTop: 10 }}>My Support Requests</Text>
        {error ? (
          <Retry message={error} onPress={refresh} />
        ) : !data ? (
          <Skeleton count={2} />
        ) : data.length ? (
          data.map((t) => <TicketRow ticket={t} key={t.id} />)
        ) : (
          <Text style={{ color: c.textSecondary }}>No support requests yet.</Text>
        )}
      </ScrollView>
    </Frame>
  );
}

export function Contact() {
  const { category } = useLocalSearchParams();
  const { colors: c } = useAppTheme();
  const [subject, setSubject] = useState(''),
    [body, setBody] = useState(''),
    [photo, setPhoto] = useState(null),
    [busy, setBusy] = useState(false);
  const disabled = busy || !subject.trim() || !body.trim();
  async function pick() {
    try {
      const result = await Picker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
      if (!result.canceled) {
        const image = result.assets[0];
        if (image.fileSize > 5242880) return Alert.alert('Select an image up to 5 MB.');
        setPhoto(image);
      }
    } catch {
      Alert.alert('Could not open your gallery.');
    }
  }
  async function submit() {
    if (disabled) return;
    setBusy(true);
    try {
      const form = new FormData();
      form.append('category', category);
      form.append('subject', subject.trim());
      form.append('body', body.trim());
      if (photo)
        form.append(
          'screenshot',
          photo.file || {
            uri: photo.uri,
            name: photo.fileName || 'screenshot.jpg',
            type: photo.mimeType || 'image/jpeg',
          },
        );
      const t = await apiRequest('/support', { method: 'POST', body: form, timeoutMs: 30000 });
      router.replace({ pathname: '/supportChat', params: { id: t.id } });
    } catch (e) {
      Alert.alert('Could not send request', e.message);
      setBusy(false);
    }
  }
  return (
    <Frame title="Contact Support">
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 14 }}>
        <Text style={{ ...bold, color: c.primary }}>{category}</Text>
        <Text style={{ ...bold, color: c.text }}>Subject</Text>
        <TextInput
          style={{ ...card(c), color: c.text }}
          placeholderTextColor={c.textMuted}
          placeholder="Briefly describe the issue"
          maxLength={120}
          value={subject}
          onChangeText={setSubject}
        />
        <Text style={{ ...bold, color: c.text }}>Message</Text>
        <TextInput
          style={{ ...card(c), color: c.text, minHeight: 145, textAlignVertical: 'top' }}
          placeholderTextColor={c.textMuted}
          placeholder="What happened?"
          multiline
          maxLength={2000}
          value={body}
          onChangeText={setBody}
        />
        <Text style={{ color: c.textSecondary }}>
          Keep passwords and verification codes out of your message and screenshot.
        </Text>
        {photo && <Image source={{ uri: photo.uri }} resizeMode="contain" style={{ height: 150 }} />}
        <Pressable style={{ ...card(c), ...row }} onPress={photo ? () => setPhoto(null) : pick}>
          <Ionicons name={photo ? 'close' : 'attach'} size={22} color={c.primary} />
          <Text style={{ color: c.primary }}>
            {photo ? 'Remove screenshot' : 'Attach screenshot (optional)'}
          </Text>
        </Pressable>
        <Pressable
          style={{ ...button, opacity: disabled ? 0.5 : 1 }}
          disabled={disabled}
          onPress={submit}
        >
          {busy ? (
            <ActivityIndicator color="white" />
          ) : (
            <Text style={{ ...bold, color: 'white' }}>Send Message</Text>
          )}
        </Pressable>
      </ScrollView>
    </Frame>
  );
}

export function SupportChat() {
  const { id } = useLocalSearchParams();
  const { data: t, error, refresh } = useTickets(true, id);
  const { colors: c } = useAppTheme();
  const [draft, setDraft] = useState(''),
    [busy, setBusy] = useState(false),
    [zoom, setZoom] = useState(false);
  const scroll = useRef(null);
  async function send() {
    if (busy || !draft.trim()) return;
    setBusy(true);
    try {
      await apiRequest('/support/' + id + '/messages', {
        method: 'POST',
        body: JSON.stringify({ body: draft.trim() }),
      });
      setDraft('');
      refresh();
    } catch (e) {
      Alert.alert('Could not send', e.message);
      refresh();
    } finally {
      setBusy(false);
    }
  }
  return (
    <Frame title="UniMart Support">
      {error ? (
        <Retry message={error} onPress={refresh} />
      ) : !t ? (
        <Skeleton kind="chat" />
      ) : (
        <>
          <View style={{ ...row, padding: 14, backgroundColor: c.surface }}>
            <Text style={{ ...bold, flex: 1, color: c.text }} numberOfLines={2}>
              #{t.id} {t.subject}
            </Text>
            <Badge status={t.status} />
          </View>
          <ScrollView
            ref={scroll}
            onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}
            contentContainerStyle={{ padding: 16, gap: 12 }}
          >
            {t.messages.map((m, i) => (
              <View
                key={m.id}
                style={{ alignSelf: m.fromAdmin ? 'flex-start' : 'flex-end', maxWidth: '85%', gap: 5 }}
              >
                <View
                  style={{
                    padding: 13,
                    borderRadius: 16,
                    backgroundColor: m.fromAdmin ? c.surface : '#2563EB',
                  }}
                >
                  {m.fromAdmin && (
                    <Text style={{ color: c.primary, fontWeight: '700', marginBottom: 5 }}>
                      UniMart Support
                    </Text>
                  )}
                  {i === 0 && t.image && (
                    <Pressable onPress={() => setZoom(true)}>
                      <Image
                        source={{ uri: t.image }}
                        style={{ width: 180, height: 160, marginBottom: 8 }}
                        resizeMode="contain"
                      />
                    </Pressable>
                  )}
                  <Text style={{ color: m.fromAdmin ? c.text : 'white', fontSize: 16 }}>{m.body}</Text>
                </View>
                <Text style={{ fontSize: 11, color: c.textSecondary }}>
                  {new Date(m.createdAt).toLocaleString()}
                </Text>
              </View>
            ))}
          </ScrollView>
          {t.status === 'RESOLVED' ? (
            <Pressable accessibilityRole="link" style={{ alignSelf: 'center', padding: 14 }} onPress={() => router.replace('/helpSupport')}>
              <Text style={{ color: c.primary, fontWeight: '600' }}>Back to Help & Support</Text>
            </Pressable>
          ) : (
            <View style={{ ...row, padding: 12, backgroundColor: c.surface }}>
              <TextInput
                placeholder="Message support"
                placeholderTextColor={c.textMuted}
                editable={!busy}
                value={draft}
                onChangeText={setDraft}
                multiline
                maxLength={2000}
                style={{ ...card(c), color: c.text, flex: 1, maxHeight: 120 }}
              />
              <Pressable
                onPress={send}
                disabled={!draft.trim() || busy}
                accessibilityLabel="Send reply"
                style={{ ...button, opacity: draft.trim() ? 1 : 0.5 }}
              >
                {busy ? (
                  <ActivityIndicator color="white" />
                ) : (
                  <Ionicons name="send" color="white" size={21} />
                )}
              </Pressable>
            </View>
          )}
          <Modal visible={zoom} onRequestClose={() => setZoom(false)}>
            <Pressable style={{ flex: 1, backgroundColor: 'black' }} onPress={() => setZoom(false)}>
              <Image source={{ uri: t.image }} resizeMode="contain" style={{ flex: 1 }} />
            </Pressable>
          </Modal>
        </>
      )}
    </Frame>
  );
}
