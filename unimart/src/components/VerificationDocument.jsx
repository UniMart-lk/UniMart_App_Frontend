import React, { useState } from 'react';
import { Alert, Linking, Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { SafeAreaView } from 'react-native-safe-area-context';
import { apiRequest } from '../services/api';

export function verificationReference(user) {
  const ref =
    user?.providerProfile?.verificationDocUrl ||
    user?.userProfile?.studentEvidenceUrl ||
    user?.userProfile?.privacySettings?.studentEvidenceUrl;
  return typeof ref === 'string' &&
    /^user-verification-documents\/\d+\/[a-f0-9-]{36}\.(pdf|jpg|png|webp)$/i.test(ref)
    ? ref
    : null;
}

// Only ask for a short-lived link after the account owner explicitly opens their ID.
export default function VerificationDocument({ reference, color = '#2563EB' }) {
  const [preview, setPreview] = useState(null);
  const [opening, setOpening] = useState(false);
  if (!reference) return null;
  const pdf = reference.endsWith('.pdf');
  const open = async () => {
    setOpening(true);
    try {
      const response = await apiRequest('/auth/profile/verification-document');
      const url = response?.data?.url;
      if (!url?.startsWith('https://')) throw new Error();
      if (pdf) await Linking.openURL(url);
      else setPreview(url);
    } catch {
      Alert.alert('Could not open document', 'Check your connection and try again.');
    } finally {
      setOpening(false);
    }
  };
  return (
    <>
      <TouchableOpacity style={styles.row} accessibilityRole="button" onPress={open} disabled={opening}>
        <Ionicons name="document-text-outline" color={color} size={20} />
        <Text style={[styles.label, { color }]}>View verification {pdf ? 'PDF' : 'photo'}</Text>
        <Ionicons name={pdf ? 'open-outline' : 'eye-outline'} color={color} size={18} />
      </TouchableOpacity>
      {preview && (
        <Modal visible animationType="fade" onRequestClose={() => setPreview(null)}>
          <SafeAreaView style={styles.page}>
            <View style={styles.row}>
              <Text style={[styles.label, { color: '#FFF' }]}>Verification photo</Text>
              <TouchableOpacity accessibilityLabel="Close document" hitSlop={12} onPress={() => setPreview(null)}>
                <Ionicons name="close" size={26} color="#FFF" />
              </TouchableOpacity>
            </View>
            <Image
              source={{ uri: preview }} cachePolicy="none" contentFit="contain" style={styles.image}
              onError={() => { setPreview(null); Alert.alert('Photo unavailable', 'Please try again.'); }}
            />
          </SafeAreaView>
        </Modal>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 },
  label: { flex: 1, fontSize: 15, fontWeight: '500' },
  page: { flex: 1, backgroundColor: '#0F172A' },
  image: { flex: 1 },
});
