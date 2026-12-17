import React, { useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

export const listingStyles = StyleSheet.create({
  bottomBar: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 20,
    paddingTop: 15,
    paddingBottom: 15,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    gap: 12,
  },

  chatBtn: {
    flex: 1,
    backgroundColor: '#2563EB',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 50,
    borderRadius: 10,
  },
  ownerActionBtn: {
    flex: 1,
    backgroundColor: '#2563EB',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 50,
    borderRadius: 10,
    gap: 8,
  },
  ownerActionBtnDisabled: {
    backgroundColor: '#64748B',
  },

  chatBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: 'bold',
  },
  
  reportBtn: {
    width: 50,
    height: 50,
    borderWidth: 1,
    borderColor: '#2563EB',
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  soldModalOverlay: {
    flex: 1,
    justifyContent: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    padding: 22,
  },
  soldModalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 18,
  },
  soldModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  soldModalTitle: {
    color: '#0F172A',
    fontSize: 18,
    fontWeight: '700',
  },
  soldModalSubtitle: {
    color: '#64748B',
    fontSize: 13,
    lineHeight: 19,
    marginTop: 8,
    marginBottom: 10,
  },
});

const styles = listingStyles;

export default function ListingReportModal({ title, subtitle, onClose, onSubmit }) {
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [reportBusy, setReportBusy] = useState(false);

  const submitReport = async () => {
    if (!reason || reportBusy) return;
    setReportBusy(true);
    try {
      await onSubmit(reason, note.trim());
      onClose();
      setNote('');
      setReason('');
      Alert.alert('Report submitted', 'An admin will review this listing.');
    } catch (error) {
      Alert.alert('Cannot submit report', error.message || 'Please try again.');
    } finally {
      setReportBusy(false);
    }
  };

  return (
    <Modal visible transparent animationType="fade"
      onRequestClose={() => !reportBusy && onClose()}>
      <KeyboardAvoidingView style={styles.soldModalOverlay}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <View style={styles.soldModalCard}>
          <ScrollView keyboardShouldPersistTaps="handled">
            <Text style={styles.soldModalTitle}>{title}</Text>
            <Text style={styles.soldModalSubtitle}>{subtitle}</Text>
            {['FRAUD', 'MISLEADING', 'INAPPROPRIATE', 'OTHER'].map((value) => (
              <TouchableOpacity key={value} accessibilityRole="radio"
                accessibilityState={{ checked: reason === value }}
                disabled={reportBusy} onPress={() => setReason(value)}
                style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 10 }}>
                <Ionicons name={reason === value ? 'radio-button-on' : 'radio-button-off'} size={20} color="#2563EB" />
                <Text style={{ marginLeft: 10 }}>{value[0] + value.slice(1).toLowerCase()}</Text>
              </TouchableOpacity>
            ))}
            <TextInput multiline maxLength={1000} value={note} onChangeText={setNote}
              editable={!reportBusy} placeholder="Add a note for the admin (optional)"
              style={{ minHeight: 88, borderColor: '#CBD5E1', borderWidth: 1, borderRadius: 10, padding: 12, textAlignVertical: 'top' }} />
            <View style={[styles.soldModalHeader, { marginTop: 16 }]}>
              <TouchableOpacity disabled={reportBusy} onPress={() => onClose()}>
                <Text style={{ padding: 10 }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity disabled={!reason || reportBusy} onPress={submitReport}
                style={{ backgroundColor: '#2563EB', borderRadius: 10, padding: 12, opacity: reason ? 1 : 0.5 }}>
                <Text style={styles.chatBtnText}>{reportBusy ? 'Submitting...' : 'Submit Report'}</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
