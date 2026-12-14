import React, { useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { BLOCK_EFFECTS } from '../utils/rentalChat';

const RED = '#EF4444';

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
          <Text style={styles.subtitle}>If you block this user:</Text>
          <View style={styles.list}>
            {BLOCK_EFFECTS.map((effect) => (
              <View key={effect} style={styles.listRow}>
                <Ionicons name="checkmark-circle" size={18} color="#64748B" style={styles.listIcon} />
                <Text style={styles.listText}>{effect}</Text>
              </View>
            ))}
          </View>
          {error ? (
            <Text style={styles.error} accessibilityRole="alert">
              {error}
            </Text>
          ) : null}
          <View style={styles.buttons}>
            <TouchableOpacity
              style={[styles.button, styles.cancelButton]}
              onPress={cancel}
              disabled={busy}
              accessibilityRole="button"
            >
              <Text style={styles.cancelText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.button, styles.blockButton, busy && styles.busy]}
              onPress={confirm}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel={`Block ${name}`}
            >
              {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.blockText}>Block</Text>}
            </TouchableOpacity>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: 'rgba(15, 23, 42, 0.5)' },
  card: { width: '100%', maxWidth: 380, padding: 24, borderRadius: 18, backgroundColor: '#FFFFFF' },
  iconCircle: {
    alignSelf: 'center',
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FEE2E2',
  },
  title: { marginTop: 14, fontSize: 20, fontWeight: '700', color: '#0F172A', textAlign: 'center' },
  subtitle: { marginTop: 14, fontSize: 15, fontWeight: '600', color: '#334155' },
  list: { marginTop: 8 },
  listRow: { flexDirection: 'row', alignItems: 'flex-start', marginTop: 8 },
  listIcon: { marginTop: 1, marginRight: 10 },
  listText: { flex: 1, fontSize: 14, lineHeight: 20, color: '#475569' },
  error: { marginTop: 12, fontSize: 13, color: '#B91C1C' },
  buttons: { flexDirection: 'row', marginTop: 22, gap: 12 },
  button: { flex: 1, minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  cancelButton: { borderWidth: 1, borderColor: '#CBD5E1', backgroundColor: '#FFFFFF' },
  cancelText: { fontSize: 16, fontWeight: '600', color: '#0F172A' },
  blockButton: { backgroundColor: RED },
  busy: { opacity: 0.7 },
  blockText: { fontSize: 16, fontWeight: '700', color: '#FFFFFF' },
});
