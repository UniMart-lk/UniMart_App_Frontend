import Image from '../../../components/AppImage';
import React, { useState } from 'react';
import { Modal, Pressable, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons, MaterialIcons } from '@expo/vector-icons';
import { getValidImageUrl } from './RentalCard';
import { getInitials } from '../utils/rentalDetails';

const PURPLE = '#7C3AED';

function OptionRow({ icon, label, note, onPress, danger = false }) {
  return (
    <TouchableOpacity style={styles.row} onPress={onPress} accessibilityRole="button" accessibilityHint={note}>
      <View style={styles.rowIcon}>{icon}</View>
      <View style={styles.rowTextBox}>
        <Text style={[styles.rowLabel, danger && styles.rowLabelDanger]}>{label}</Text>
        {note ? <Text style={styles.rowNote}>{note}</Text> : null}
      </View>
      <Ionicons name="chevron-forward" size={20} color="#64748B" />
    </TouchableOpacity>
  );
}

const NOT_AVAILABLE = 'Not available yet';

/**
 * The rental chat's "more" sheet: the other person with their badges, then View Profile (providers only),
 * View Listing, Search in Conversation, Mute Notifications, Clear Chat, Block User and Report User.
 * safety = { available, blockedByMe, muted }; when not available, Mute and Block say "Not available yet".
 */
export default function RentalChatOptionsSheet({
  visible,
  participant,
  onClose,
  onViewProfile,
  onViewListing,
  onSearch,
  onClearChat,
  onReport,
  safety,
  muteBusy = false,
  onToggleMute,
  onBlock,
}) {
  const safetyReady = Boolean(safety?.available);
  const muted = Boolean(safety?.muted);
  const blockedByMe = Boolean(safety?.blockedByMe);
  const imageUrl = getValidImageUrl(participant?.avatar);
  const [failedUrl, setFailedUrl] = useState(null);
  const isStudent = participant?.userType === 'STUDENT' || participant?.providerType === 'STUDENT_PROVIDER';
  const isProvider = Boolean(participant?.providerType);
  const badgeLabel = [isStudent ? 'student' : null, isProvider ? 'provider' : null].filter(Boolean).join(' and ');

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close options">
        <Pressable style={styles.sheet} onPress={() => {}}>
          <View style={styles.handle} />
          <View style={styles.person}>
            {imageUrl && failedUrl !== imageUrl ? (
              <Image avatar source={{ uri: imageUrl }} style={styles.avatar} contentFit="cover" onError={() => setFailedUrl(imageUrl)} />
            ) : (
              <View style={[styles.avatar, styles.avatarFallback]}>
                <Text style={styles.avatarInitials}>{getInitials(participant?.name)}</Text>
              </View>
            )}
            <Text style={styles.name} numberOfLines={1} accessibilityRole="header">
              {participant?.name ?? ''}
            </Text>
            {isStudent || isProvider ? (
              <View style={styles.badge} accessibilityLabel={badgeLabel}>
                {isStudent ? <Ionicons name="school" size={14} color="#FFFFFF" /> : null}
                {isProvider ? <Ionicons name="storefront" size={13} color="#FFFFFF" style={isStudent && styles.badgeSecond} /> : null}
              </View>
            ) : null}
            {participant?.verified ? (
              <MaterialIcons name="verified" size={20} color="#10B981" style={styles.verified} accessibilityLabel="Verified" />
            ) : null}
          </View>
          <View style={styles.divider} />

          {onViewProfile ? (
            <OptionRow icon={<Ionicons name="person" size={22} color="#64748B" />} label="View Profile" onPress={onViewProfile} />
          ) : null}
          <OptionRow icon={<Ionicons name="storefront" size={22} color="#64748B" />} label="View Listing" onPress={onViewListing} />
          <OptionRow icon={<Ionicons name="search" size={22} color="#64748B" />} label="Search in Conversation" onPress={onSearch} />
          <View style={styles.row}>
            <View style={styles.rowIcon}>
              <Ionicons name={muted ? 'notifications-off' : 'notifications'} size={22} color="#64748B" />
            </View>
            <View style={styles.rowTextBox}>
              <Text style={styles.rowLabel}>Mute Notifications</Text>
              {!safetyReady ? <Text style={styles.rowNote}>{NOT_AVAILABLE}</Text> : null}
            </View>
            <Switch
              value={muted}
              onValueChange={onToggleMute}
              disabled={muteBusy}
              trackColor={{ false: '#CBD5E1', true: '#93C5FD' }}
              thumbColor={muted ? '#2563EB' : '#F8FAFC'}
              accessibilityLabel="Mute notifications"
            />
          </View>
          <OptionRow icon={<Ionicons name="trash" size={22} color="#64748B" />} label="Clear Chat" onPress={onClearChat} />
          <OptionRow
            icon={<Ionicons name="ban" size={22} color="#EF4444" />}
            label={blockedByMe ? 'Unblock User' : 'Block User'}
            note={safetyReady ? undefined : NOT_AVAILABLE}
            onPress={onBlock}
            danger
          />
          <OptionRow icon={<Ionicons name="flag" size={22} color="#EF4444" />} label="Report User" onPress={onReport} danger />

          <View style={styles.divider} />
          <TouchableOpacity style={styles.cancel} onPress={onClose} accessibilityRole="button">
            <Text style={styles.cancelText}>Cancel</Text>
          </TouchableOpacity>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(15, 23, 42, 0.45)' },
  sheet: { paddingBottom: 24, borderTopLeftRadius: 18, borderTopRightRadius: 18, backgroundColor: '#FFFFFF' },
  handle: { alignSelf: 'center', width: 44, height: 5, marginTop: 10, borderRadius: 3, backgroundColor: '#CBD5E1' },
  person: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 16 },
  avatar: { width: 48, height: 48, borderRadius: 24 },
  avatarFallback: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#DBEAFE' },
  avatarInitials: { fontSize: 17, fontWeight: '700', color: '#2563EB' },
  name: { flexShrink: 1, marginLeft: 14, fontSize: 18, fontWeight: '700', color: '#0F172A' },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: 10,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: PURPLE,
  },
  badgeSecond: { marginLeft: 5 },
  verified: { marginLeft: 6 },
  divider: { height: 1, backgroundColor: '#E2E8F0' },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 16 },
  rowIcon: { width: 30, alignItems: 'center' },
  rowTextBox: { flex: 1, marginLeft: 14 },
  rowLabel: { fontSize: 16, color: '#0F172A' },
  rowNote: { marginTop: 2, fontSize: 12, color: '#94A3B8' },
  rowLabelDanger: { color: '#EF4444' },
  cancel: { alignItems: 'center', paddingVertical: 18 },
  cancelText: { fontSize: 16, fontWeight: '600', color: '#2563EB' },
});
