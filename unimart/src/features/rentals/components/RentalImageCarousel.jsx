import React, { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';

/**
 * Swipeable photos of a rental with a "1/5" counter and page dots (rental details screen).
 * With no usable photo it shows a "No image available" placeholder; a photo that fails to load shows the same
 * placeholder on its own page only.
 * @param {object} props
 * @param {string[]} props.imageUrls - valid photo urls in display order
 * @param {string} props.title - for accessibility labels
 * @param {number} props.height
 * @param {string} [props.placeholderIcon] - Ionicons name for the placeholder
 */
export default function RentalImageCarousel({ imageUrls, title, height, placeholderIcon = 'image-outline' }) {
  const { width } = useWindowDimensions();
  const [page, setPage] = useState(0);
  // Urls that failed / finished loading; kept per url, so a new photo list tries again
  const [failedUrls, setFailedUrls] = useState(() => new Set());
  const [loadedUrls, setLoadedUrls] = useState(() => new Set());

  const markFailed = useCallback((url) => setFailedUrls((previous) => new Set(previous).add(url)), []);
  const markLoaded = useCallback((url) => setLoadedUrls((previous) => new Set(previous).add(url)), []);

  const count = imageUrls.length;
  // A shorter list (e.g. after a refresh) must not leave the counter past the end
  const currentPage = Math.min(page, Math.max(count - 1, 0));

  const handleScrollEnd = (event) => {
    const offset = event.nativeEvent.contentOffset.x;
    setPage(Math.max(0, Math.min(Math.round(offset / width), count - 1)));
  };

  const renderPlaceholder = (key) => (
    <View key={key} style={[styles.placeholder, { width, height }]}>
      <Ionicons name={placeholderIcon} size={48} color="#94A3B8" />
      <Text style={styles.placeholderText}>No image available</Text>
    </View>
  );

  if (count === 0) {
    return <View style={{ height }}>{renderPlaceholder('empty')}</View>;
  }

  const renderItem = ({ item: url, index }) => {
    if (failedUrls.has(url)) return renderPlaceholder(url);
    return (
      <View style={{ width, height }}>
        {loadedUrls.has(url) ? null : (
          <View style={styles.loading} pointerEvents="none">
            <ActivityIndicator size="small" color="#64748B" accessibilityLabel="Loading photo" />
          </View>
        )}
        <Image
          source={{ uri: url }}
          style={{ width, height }}
          contentFit="cover"
          cachePolicy="memory-disk"
          // The first photo is the screen's main image: fetched ahead of other pending requests
          priority={index === 0 ? 'high' : 'normal'}
          transition={200}
          onLoad={() => markLoaded(url)}
          onError={() => markFailed(url)}
          accessibilityLabel={count > 1 ? `${title}, photo ${index + 1} of ${count}` : title}
        />
      </View>
    );
  };

  return (
    <View style={{ height }}>
      <FlatList
        data={imageUrls}
        keyExtractor={(url) => url}
        renderItem={renderItem}
        horizontal
        pagingEnabled
        bounces={false}
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={handleScrollEnd}
        getItemLayout={(_, index) => ({ length: width, offset: width * index, index })}
        // Re-render when a photo loads or fails, since renderItem reads these sets
        extraData={[failedUrls, loadedUrls, width]}
      />

      <View style={styles.counter} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Text style={styles.counterText}>{`${currentPage + 1}/${count}`}</Text>
      </View>

      {count > 1 ? (
        <View style={styles.dots} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {imageUrls.map((url, index) => (
            <View key={url} style={[styles.dot, index === currentPage && styles.dotActive]} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  placeholder: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F1F5F9',
  },
  placeholderText: {
    marginTop: 8,
    fontSize: 13,
    fontWeight: '500',
    color: '#94A3B8',
  },
  // Behind the photo (rendered first), so the photo fades in over the spinner
  loading: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#E2E8F0',
  },
  counter: {
    position: 'absolute',
    right: 16,
    bottom: 40,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
  },
  counterText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#0F172A',
  },
  dots: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 14,
    flexDirection: 'row',
    justifyContent: 'center',
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginHorizontal: 3,
    backgroundColor: 'rgba(255, 255, 255, 0.55)',
  },
  dotActive: {
    backgroundColor: '#FFFFFF',
  },
});
