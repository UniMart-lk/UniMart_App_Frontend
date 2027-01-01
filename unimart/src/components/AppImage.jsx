import { useReducedMotion } from './Skeleton';
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { photoPreview } from '../services/photoCache';

function uriOf(value) {
  const uri = typeof value === 'string'
    ? value
    : value?.uri ?? value?.imageUrl ?? value?.photoUrl ?? value?.url;
  return typeof uri === 'string' && !uri.includes('via.placeholder.com') ? uri.trim() : '';
}

export default function AppImage({
  source, thumbnail, alternatives = [], rental = false, avatar = false, fullSize = false,
  style, resizeMode, contentFit = resizeMode || 'cover', onError, ...props
}) {
  const reduceMotion = useReducedMotion();
  const original = uriOf(source?.uri ?? source);
  const preview = uriOf(thumbnail) || photoPreview(original, rental);
  const urls = [...new Set([
    ...(fullSize ? [original, preview] : [preview, original]),
    ...alternatives.map(uriOf),
  ].filter(Boolean))];
  const key = urls.join('|');
  const [failure, setFailure] = useState(null);
  const index = failure?.key === key ? failure.index : 0;
  const uri = urls[index];
  if (typeof source === 'number') return <Image source={source} style={style} contentFit={contentFit} {...props} />;
  if (!uri) {
    return (
      <View style={[style, styles.fallback]}>
        <Ionicons name={avatar ? 'person' : 'image-outline'} size={20} color="#94A3B8" />
      </View>
    );
  }
  return (
    <Image
      cachePolicy="memory-disk"
      {...props}
      source={{ uri }}
      style={style}
      contentFit={contentFit}
      placeholder={fullSize && preview && preview !== uri ? { uri: preview } : undefined}
      placeholderContentFit={contentFit}
      priority={props.priority ?? (fullSize ? 'high' : 'normal')}
      transition={reduceMotion ? 0 : (props.transition ?? 200)}
      recyclingKey={uri}
      onError={event => {
        setFailure({ key, index: index + 1 });
        if (index + 1 >= urls.length) onError?.(event);
      }}
    />
  );
}

const styles = StyleSheet.create({
  fallback: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#F1F5F9' },
});
