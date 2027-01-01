import Skeleton from '../../../components/Skeleton';
import React, { useCallback, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { getRentalErrorMessage, getRentalReviews } from '../services/rentalService';
import { formatProviderReview } from '../utils/providerReviews';
import ReviewActions, { useEditableReviews } from '../../marketplace/components/ReviewActions';
import ReviewAvatar from '../../marketplace/components/ReviewAvatar';

export default function RentalReviewsSection({ rentalId, provider, onChanged }) {
  const router = useRouter();
  const [result, setResult] = useState(null);
  const [attempt, setAttempt] = useState(0);
  useFocusEffect(useCallback(() => {
    let active = true;
    getRentalReviews(rentalId, 4).then(
      ({ total, reviews }) => {
        if (active) setResult({ rentalId, total, reviews: reviews.map(formatProviderReview) });
      },
      error => {
        if (active) setResult({ rentalId, error: getRentalErrorMessage(error, 'Could not load reviews.') });
      }
    );
    return () => { active = false; };
  }, [rentalId, attempt]));

  const current = result?.rentalId === rentalId ? result : null;
  const reviews = current?.reviews || [];
  const editable = useEditableReviews(reviews);
  const retry = () => setAttempt(value => value + 1);
  const refresh = () => {
    retry();
    onChanged?.();
  };
  if (!current) return <Skeleton kind="review" count={1} />;
  if (current.error) return (
    <TouchableOpacity accessibilityRole="button" onPress={retry}>
      <Text>{current.error} Tap to retry.</Text>
    </TouchableOpacity>
  );

  const navigateToAllReviews = () => router.push({
    pathname: '/rentalReviews',
    params: { id: String(rentalId), providerName: provider?.displayName || '' },
  });

  const renderReviewStars = (score, size = 12) => {
    const full = Math.floor(score);
    const hasHalf = score % 1 >= 0.3;
    const stars = [];

    for (let i = 1; i <= 5; i++) {
      if (i <= full) {
        stars.push(
          <Ionicons key={i} name="star" size={size} color="#F59E0B" style={{ marginRight: 2 }} />
        );
      } else if (i === full + 1 && hasHalf) {
        stars.push(
          <Ionicons key={i} name="star-half" size={size} color="#F59E0B" style={{ marginRight: 2 }} />
        );
      } else {
        stars.push(
          <Ionicons key={i} name="star-outline" size={size} color="#CBD5E1" style={{ marginRight: 2 }} />
        );
      }
    }
    return <View style={{ flexDirection: 'row', alignItems: 'center' }}>{stars}</View>;
  };

  return (
    <>
      {/* Provider Service Reviews Section */}
      <View style={styles.reviewsSectionHeader}>
        <View style={styles.reviewsTitleRow}>
          <Text style={styles.sectionTitle}>Provider Reviews</Text>
          <View style={styles.reviewsCountBadge}>
            <Ionicons name="star" size={13} color="#F59E0B" />
            <Text style={styles.reviewsRatingText}>{Number(provider?.overallRating || 0).toFixed(1)}</Text>
            <Text style={styles.reviewsCountText}>({current.total} reviews)</Text>
          </View>
        </View>
        {reviews.length > 0 && (
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={navigateToAllReviews}
          >
            <Text style={styles.viewAllReviewsLink}>View All</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Provider Reviews List */}
      <View style={styles.reviewsListContainer}>
        {reviews.length > 0 ? (
          reviews.map((rev) => (
            <View key={String(rev.id)} style={styles.reviewItemCard}>
              <View style={styles.reviewItemHeader}>
                <ReviewAvatar
                  review={rev}
                  style={styles.reviewItemAvatar}
                  fallbackStyle={styles.reviewItemAvatarFallback}
                  initialStyle={styles.reviewItemAvatarText}
                />
                <View style={styles.reviewItemMeta}>
                  <View style={styles.reviewItemNameRow}>
                    <Text style={styles.reviewItemName}>{rev.name}</Text>
                    <Text style={styles.reviewItemDate}>{rev.date}</Text>
                  </View>
                  <View style={styles.reviewItemStarsRow}>
                    {renderReviewStars(rev.rating)}
                    {rev.verified && (
                      <View style={styles.reviewVerifiedBadge}>
                        <Ionicons name="checkmark-circle" size={11} color="#059669" />
                        <Text style={styles.reviewVerifiedText}>Verified</Text>
                      </View>
                    )}
                  </View>
                </View>
              </View>
              <Text style={styles.reviewItemComment}>{rev.comment}</Text>
              {editable[rev.id] && <ReviewActions review={rev} onChanged={refresh} />}
            </View>
          ))
        ) : (
          <Text style={{ color: '#64748B', fontSize: 13, paddingVertical: 8 }}>
            No reviews for this provider yet.
          </Text>
        )}
      </View>

      {/* Read More Button under the last comment review */}
      {reviews.length > 0 && (
        <TouchableOpacity
          style={styles.readMoreReviewsButton}
          activeOpacity={0.8}
          onPress={navigateToAllReviews}
        >
          <Text style={styles.readMoreReviewsButtonText}>
            Read More Reviews ({current.total})
          </Text>
          <Ionicons name="arrow-forward" size={16} color="#2563EB" />
        </TouchableOpacity>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 12,
  },
  reviewsSectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },

  reviewsTitleRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },

  reviewsCountBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
    gap: 4,
  },

  reviewsRatingText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#92400E',
  },

  reviewsCountText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#92400E',
  },

  viewAllReviewsLink: {
    fontSize: 14,
    fontWeight: '600',
    color: '#2563EB',
  },

  reviewsListContainer: {
    gap: 12,
    marginBottom: 14,
  },

  reviewItemCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },

  reviewItemHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },

  reviewItemAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#E2E8F0',
  },

  reviewItemAvatarFallback: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#EEF2FF',
    alignItems: 'center',
    justifyContent: 'center',
  },

  reviewItemAvatarText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#2563EB',
  },

  reviewItemMeta: {
    marginLeft: 10,
    flex: 1,
  },

  reviewItemNameRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },

  reviewItemName: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },

  reviewItemDate: {
    fontSize: 11,
    color: '#94A3B8',
  },

  reviewItemStarsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 2,
    gap: 6,
  },

  reviewVerifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },

  reviewVerifiedText: {
    fontSize: 9,
    fontWeight: '600',
    color: '#059669',
  },

  reviewItemComment: {
    fontSize: 13,
    lineHeight: 19,
    color: '#334155',
  },

  readMoreReviewsButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    paddingVertical: 12,
    borderRadius: 10,
    gap: 8,
    marginTop: 4,
    marginBottom: 6,
  },

  readMoreReviewsButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#2563EB',
  },
});
