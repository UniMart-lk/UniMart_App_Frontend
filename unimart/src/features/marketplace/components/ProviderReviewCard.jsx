import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

function formatReviewDate(value) {
  if (!value) return 'Recently';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;

  const days = Math.max(0, Math.floor((Date.now() - date.getTime()) / 86400000));
  if (days === 0) return 'Today';
  if (days === 1) return '1 day ago';
  if (days < 7) return `${days} days ago`;
  const weeks = Math.floor(days / 7);
  if (weeks === 1) return '1 week ago';
  if (weeks < 5) return `${weeks} weeks ago`;
  const months = Math.floor(days / 30);
  if (months === 1) return '1 month ago';
  if (months < 12) return `${months} months ago`;
  const years = Math.floor(days / 365);
  return years === 1 ? '1 year ago' : `${years} years ago`;
}

export default function ProviderReviewCard({ review }) {
  return (
    <View style={styles.card}>
      <View style={styles.reviewerRow}>
        {review.avatar ? (
          <Image source={{ uri: review.avatar }} style={styles.avatar} />
        ) : (
          <View style={styles.avatarFallback}>
            <Text style={styles.avatarInitial}>{review.name?.charAt(0) || 'U'}</Text>
          </View>
        )}
        <View style={styles.reviewerDetails}>
          <View style={styles.nameAndDate}>
            <Text style={styles.name} numberOfLines={1}>{review.name || 'Verified Buyer'}</Text>
            <Text style={styles.date}>{formatReviewDate(review.date)}</Text>
          </View>
          <View style={styles.ratingRow}>
            <View style={styles.stars}>
              {Array.from({ length: 5 }, (_, index) => (
                <Ionicons
                  key={index}
                  name={index < Number(review.rating) ? 'star' : 'star-outline'}
                  size={15}
                  color={index < Number(review.rating) ? '#F59E0B' : '#CBD5E1'}
                />
              ))}
            </View>
            {review.verified && (
              <View style={styles.verifiedBadge}>
                <Ionicons name="checkmark-circle" size={14} color="#065F46" />
                <Text style={styles.verifiedText}>Verified</Text>
              </View>
            )}
          </View>
        </View>
      </View>
      {!!review.comment && <Text style={styles.comment}>{review.comment}</Text>}
      {!!review.itemName && (
        <Text style={styles.itemName} numberOfLines={1}>on {review.itemName}</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DCE5F0',
    borderRadius: 8,
    padding: 16,
    marginBottom: 12,
  },
  reviewerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#E2E8F0',
  },
  avatarFallback: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#EEF2FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitial: {
    color: '#2563EB',
    fontSize: 17,
    fontWeight: '700',
  },
  reviewerDetails: {
    flex: 1,
    marginLeft: 12,
  },
  nameAndDate: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  name: {
    flex: 1,
    color: '#0F172A',
    fontSize: 16,
    fontWeight: '700',
  },
  date: {
    color: '#64748B',
    fontSize: 12,
  },
  ratingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  stars: {
    flexDirection: 'row',
    gap: 1,
  },
  verifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#10B981',
    borderRadius: 15,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  verifiedText: {
    color: '#064E3B',
    fontSize: 12,
    fontWeight: '600',
  },
  comment: {
    color: '#0F172A',
    fontSize: 15,
    lineHeight: 22,
    marginBottom: 8,
  },
  itemName: {
    color: '#64748B',
    fontSize: 13,
  },
});
