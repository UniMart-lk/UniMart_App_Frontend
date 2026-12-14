import React, { useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { BLOCK_DESCRIPTION, BLOCK_EFFECTS } from '../utils/rentalChat';

const RED = '#EF4444';
const BLUE = '#2563EB';

/**
 * "Block {name}?" confirmation for the rental chat. onConfirm returns a promise; an error it throws
 * is shown in the dialog so the user can try again.
 */
export default function RentalBlockUserDialog({ visible, name, onCancel, onConfirm }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const cancel = () => {
    if (busy) return;
    setError(null);
    onCancel();
  };

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
    } catch (confirmError) {
      setError(confirmError?.message || 'Could not block this user. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={cancel}>
      <Pressable style={styles.backdrop} onPress={cancel} accessibilityLabel="Close">
        <Pressable style={styles.card} onPress={() => {}}>
          <View style={styles.iconCircle}>
            <Ionicons name="ban" size={30} color={RED} />
          </View>
          <Text style={styles.title} accessibilityRole="header">{`Block ${name}?`}</Text>
          <Text style={styles.description}>{BLOCK_DESCRIPTION}</Text>

          <View style={styles.box}>
            <Text style={styles.boxTitle}>They will no longer be able to</Text>
            {BLOCK_EFFECTS.map((effect) => (
              <View key={effect} style={styles.boxRow}>
                <Ionicons name="ban" size={18} color={RED} />
                <Text style={styles.boxText}>{effect}</Text>
              </View>
            ))}
          </View>

          {error ? (
            <Text style={styles.error} accessibilityRole="alert">
              {error}
            </Text>
          ) : null}

          <TouchableOpacity
            style={[styles.blockButton, busy && styles.busy]}
            onPress={confirm}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel={`Block ${name}`}
          >
            {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.blockText}>Block User</Text>}
          </TouchableOpacity>
          <TouchableOpacity style={styles.cancelButton} onPress={cancel} disabled={busy} accessibilityRole="button">
            <Text style={styles.cancelText}>Cancel</Text>
          </TouchableOpacity>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: 'rgba(15, 23, 42, 0.5)' },
  card: { width: '100%', maxWidth: 400, paddingHorizontal: 24, paddingTop: 28, paddingBottom: 12, borderRadius: 14, backgroundColor: '#FFFFFF' },
  iconCircle: {
    alignSelf: 'center',
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FEE2E2',
  },
  title: { marginTop: 18, fontSize: 22, fontWeight: '700', color: '#0F172A', textAlign: 'center' },
  description: { marginTop: 12, fontSize: 16, lineHeight: 23, color: '#64748B', textAlign: 'center' },
  box: { marginTop: 18, paddingHorizontal: 16, paddingVertical: 14, borderRadius: 8, backgroundColor: '#F1F5F9' },
  boxTitle: { fontSize: 14, color: '#64748B' },
  boxRow: { flexDirection: 'row', alignItems: 'center', marginTop: 10 },
  boxText: { flex: 1, marginLeft: 10, fontSize: 16, color: '#0F172A' },
  error: { marginTop: 12, fontSize: 13, color: '#B91C1C', textAlign: 'center' },
  blockButton: {
    minHeight: 56,
    marginTop: 24,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: RED,
  },
  busy: { opacity: 0.7 },
  blockText: { fontSize: 18, fontWeight: '700', color: '#0F172A' },
  cancelButton: { alignItems: 'center', paddingVertical: 16 },
  cancelText: { fontSize: 17, fontWeight: '600', color: BLUE },
});
