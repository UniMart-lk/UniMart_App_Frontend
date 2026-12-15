import React, { useCallback, useState } from 'react';
import { Alert, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { getToken } from '../../../services/storage';
import marketplaceService from '../../../services/marketplaceService';
import WriteReviewModal from './WriteReviewModal';

// One authenticated lookup per loaded list. Public review data need not expose account IDs.
export function useEditableReviews(reviews) {
  const [editable, setEditable] = useState({});
  useFocusEffect(useCallback(() => {
    if (!reviews?.length) return;
    let active = true;
    const timers = [];
    async function load() {
      try {
        if (!(await getToken()) || !active) return;
        const start = Date.now();
        const rows = await marketplaceService.getEditableReviews();
        if (!active) return;
        const allowed = {};
        for (const { id, remainingMs } of rows) {
          const delay = remainingMs - (Date.now() - start);
          if (delay <= 0) continue;
          allowed[id] = true;
          timers.push(setTimeout(() => {
            if (active) setEditable(prev => ({ ...prev, [id]: false }));
          }, delay));
        }
        setEditable(allowed);
      } catch (error) {
        console.warn('Could not check review permissions:', error.message);
      }
    }
    load();
    return () => {
      active = false;
      timers.forEach(clearTimeout);
      setEditable({});
    };
  }, [reviews]));
  return editable;
}

export default function ReviewActions({ review, onChanged }) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);

  async function remove() {
    setBusy(true);
    try {
      await marketplaceService.removeReview(review.id);
      onChanged();
    } catch (err) {
      Alert.alert('Could not remove review', err.message);
    } finally {
      setBusy(false);
    }
  }

  function confirmRemoval() {
    Alert.alert('Remove your review?', 'Your rating and comment will disappear. You cannot review this purchase again.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: remove },
    ]);
  }

  return (
    <View style={{ flexDirection: 'row', gap: 22, marginTop: 10 }}>
      <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={() => setEditing(true)}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 6 }}>
        <Ionicons name="create-outline" size={16} color="#2563EB" />
        <Text style={{ color: '#2563EB', fontWeight: '600' }}>Edit</Text>
      </TouchableOpacity>
      <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={confirmRemoval}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 6 }}>
        <Ionicons name="trash-outline" size={16} color="#DC2626" />
        <Text style={{ color: '#DC2626', fontWeight: '600' }}>{busy ? 'Removing…' : 'Remove'}</Text>
      </TouchableOpacity>
      {editing && <WriteReviewModal visible review={review} onClose={() => setEditing(false)} onSuccess={onChanged} />}
    </View>
  );
}
