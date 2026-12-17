import React, { useCallback, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import authService from '../services/authService';

export function useFavorites(loadIds, save) {
  const [ids, setIds] = useState(new Set());
  const initialLoad = useRef(null);
  const savedIds = useRef(null);
  const pending = useRef(new Set());
  const version = useRef(0);

  useFocusEffect(useCallback(() => {
    const request = ++version.current;
    setIds(new Set());
    savedIds.current = null;
    initialLoad.current = authService.isAuthenticated()
      .then(signedIn => signedIn ? loadIds() : [])
      .then(values => {
        if (request !== version.current) return;
        savedIds.current = new Set(values.map(String));
        setIds(savedIds.current);
      })
      .catch(error => {
        console.warn('Could not load favourites', error.message);
      });
    return () => { version.current++; };
  }, [loadIds]));

  const toggle = useCallback(async id => {
    const key = String(id);
    if (pending.current.has(key)) return;
    pending.current.add(key);
    const request = version.current;
    try {
      if (!(await authService.isAuthenticated())) {
        Alert.alert('Sign in required', 'Sign in to save favourites.');
        return;
      }
      await initialLoad.current;
      if (!savedIds.current) {
        const values = await loadIds();
        if (request !== version.current) return;
        savedIds.current ??= new Set(values.map(String));
      }
      if (request !== version.current) return;
      const saved = await save(id, !savedIds.current.has(key));
      if (request !== version.current) return;
      const next = new Set(savedIds.current);
      if (saved) next.add(key);
      else next.delete(key);
      savedIds.current = next;
      setIds(next);
      return saved;
    } catch (error) {
      Alert.alert('Favourites unavailable', error.message || 'Please try again.');
    } finally {
      pending.current.delete(key);
    }
  }, [loadIds, save]);
  return { ids, toggle };
}

export default function FavoriteHeart({ saved, onToggle }) {
  return (
    <Pressable
      style={styles.heart}
      hitSlop={7}
      accessibilityRole="button"
      accessibilityLabel={saved ? 'Remove from favourites' : 'Add to favourites'}
      accessibilityState={{ selected: saved }}
      onPress={event => {
        event.stopPropagation();
        onToggle();
      }}
    >
      <Ionicons name={saved ? 'heart' : 'heart-outline'} size={17} color={saved ? '#EF4444' : '#0F172A'} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  heart: {
    position: 'absolute', top: 8, right: 8, width: 30, height: 30, borderRadius: 15,
    backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center',
    shadowColor: '#000000', shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1, shadowRadius: 2, elevation: 2,
  },
});
