import React, { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { REPORT_REASONS } from '../utils/rentalChat';

const MAX_DETAILS = 1000;

/**
 * "Report <name>" form for a rental chat: one reason (required) and optional details.
 * onSubmit(reason, details) returns a promise; the sheet shows a spinner and any error message.
 */
export default function RentalReportUserSheet({ visible, name, onClose, onSubmit }) {
  const [reason, setReason] = useState(null);
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  const close = () => {
    if (submitting) return;
    setReason(null);
    setDetails('');
    setError(null);
    onClose();
  };

  const submit = async () => {
    if (!reason || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit(reason, details.trim());
      setReason(null);
      setDetails('');
    } catch (submitError) {
      setError(submitError?.message || 'Could not send the report. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={styles.backdrop} onPress={close} accessibilityLabel="Close report form">
          <Pressable style={styles.sheet} onPress={() => {}}>
            <View style={styles.handle} />
            <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
              <Text style={styles.title} accessibilityRole="header">{`Report ${name}`}</Text>
              <Text style={styles.subtitle}>Help us understand what&apos;s wrong. Your report is confidential.</Text>

              <Text style={styles.section}>REASON</Text>
              {REPORT_REASONS.map((option) => {
                const selected = option.key === reason;
                return (
                  <TouchableOpacity
                    key={option.key}
                    style={styles.reasonRow}
                    onPress={() => setReason(option.key)}
                    disabled={submitting}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                  >
                    <View style={[styles.radio, selected && styles.radioSelected]}>
                      {selected ? <View style={styles.radioDot} /> : null}
                    </View>
                    <Text style={styles.reasonText}>{option.label}</Text>
                  </TouchableOpacity>
                );
              })}

              <Text style={[styles.section, styles.sectionSpaced]}>ADDITIONAL DETAILS (OPTIONAL)</Text>
              <TextInput
                style={styles.details}
                value={details}
                onChangeText={setDetails}
                placeholder="Describe what happened..."
                placeholderTextColor="#94A3B8"
                multiline
                maxLength={MAX_DETAILS}
                editable={!submitting}
                textAlignVertical="top"
                accessibilityLabel="Additional details"
              />
              {error ? (
                <Text style={styles.error} accessibilityRole="alert">
                  {error}
                </Text>
              ) : null}
            </ScrollView>

            <View style={styles.footer}>
              <TouchableOpacity style={[styles.button, styles.cancelButton]} onPress={close} disabled={submitting} accessibilityRole="button">
                <Text style={styles.cancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.button, styles.submitButton, !reason && styles.submitDisabled]}
                onPress={submit}
                disabled={!reason || submitting}
                accessibilityRole="button"
                accessibilityState={{ disabled: !reason || submitting }}
                accessibilityHint={reason ? undefined : 'Choose a reason first'}
              >
                {submitting ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.submitText}>Submit Report</Text>}
              </TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(15, 23, 42, 0.45)' },
  sheet: { maxHeight: '92%', borderTopLeftRadius: 18, borderTopRightRadius: 18, backgroundColor: '#FFFFFF' },
  handle: { alignSelf: 'center', width: 44, height: 5, marginTop: 10, borderRadius: 3, backgroundColor: '#CBD5E1' },
  content: { paddingHorizontal: 22, paddingTop: 18, paddingBottom: 12 },
  title: { fontSize: 24, fontWeight: '800', color: '#0F172A' },
  subtitle: { marginTop: 8, fontSize: 15, lineHeight: 21, color: '#64748B' },
  section: { marginTop: 22, marginBottom: 6, fontSize: 13, fontWeight: '700', letterSpacing: 1, color: '#64748B' },
  sectionSpaced: { marginTop: 18 },
  reasonRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 11 },
  radio: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#475569',
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioSelected: { borderColor: '#2563EB' },
  radioDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: '#2563EB' },
  reasonText: { marginLeft: 14, fontSize: 16, color: '#0F172A' },
  details: {
    minHeight: 96,
    padding: 14,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    fontSize: 15,
    color: '#0F172A',
  },
  error: { marginTop: 10, fontSize: 13, color: '#B91C1C' },
  footer: {
    flexDirection: 'row',
    gap: 14,
    paddingHorizontal: 22,
    paddingTop: 14,
    paddingBottom: 24,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  button: { flex: 1, height: 52, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  cancelButton: { borderWidth: 1.5, borderColor: '#2563EB', backgroundColor: '#FFFFFF' },
  cancelText: { fontSize: 16, fontWeight: '600', color: '#2563EB' },
  submitButton: { backgroundColor: '#EF4444' },
  submitDisabled: { backgroundColor: '#FCA5A5' },
  submitText: { fontSize: 16, fontWeight: '700', color: '#FFFFFF' },
});
