import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getRentalErrorMessage, getRentalReviews } from '../services/rentalService';
import ReviewActions, { useEditableReviews } from '../../marketplace/components/ReviewActions';
import { getStarIcons } from './RentalCard';
import { formatRelativeTime, getInitials } from '../utils/rentalDetails';

// Reviews fetched for the screen, and how many show before "See All"
const REVIEW_LIMIT = 20;
const PREVIEW_COUNT = 2;

/**
 * "Reviews (N)" on the rental details screen: published reviews of the listing's provider, newest first
 * (GET /api/rentals/:id/reviews). Two show at first; "See All" shows every loaded review.
 * @param {object} props
 * @param {number} props.rentalId
 */
export default function RentalReviewsSection({ rentalId }) {
  // { rentalId, status: 'ready', total, reviews } | { rentalId, status: 'error', message }; a different rental id
  // means not loaded yet
  const [result, setResult] = useState(null);
  const [expanded, setExpanded] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    getRentalReviews(rentalId, REVIEW_LIMIT).then(
      ({ total, reviews }) => {
        if (active) setResult({ rentalId, attempt, status: 'ready', total, reviews });
      },
      (error) => {
        if (active) setResult({ rentalId, attempt, status: 'error', message: getRentalErrorMessage(error, 'Could not load reviews.') });
      }
    );
    return () => {
      active = false;
    };
  }, [rentalId, attempt]);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);

  const current = result && result.rentalId === rentalId && result.attempt === attempt ? result : null;
  const total = current?.status === 'ready' ? current.total : null;
  const reviews = current?.status === 'ready' ? current.reviews : [];
  const editable = useEditableReviews(current?.reviews);
  const shown = expanded ? reviews : reviews.slice(0, PREVIEW_COUNT);

  return (
    <View>
      <View style={styles.header}>
        <Text style={styles.title} accessibilityRole="header">
          {total === null ? 'Reviews' : `Reviews (${total})`}
        </Text>
        {reviews.length > PREVIEW_COUNT ? (
          <TouchableOpacity onPress={() => setExpanded((value) => !value)} hitSlop={8} accessibilityRole="button">
            <Text style={styles.link}>{expanded ? 'Show Less' : 'See All'}</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {!current ? (
        <View style={styles.status}>
          <ActivityIndicator size="small" color="#2563EB" />
          <Text style={styles.statusText}>Loading reviews...</Text>
        </View>
      ) : null}

      {current?.status === 'error' ? (
        <View style={styles.status} accessibilityRole="alert">
          <Text style={[styles.statusText, styles.errorText]}>{current.message}</Text>
          <TouchableOpacity onPress={retry} hitSlop={8} accessibilityRole="button" accessibilityLabel="Retry loading reviews">
            <Text style={styles.link}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {current?.status === 'ready' && reviews.length === 0 ? (
        <View style={styles.empty}>
          <Ionicons name="chatbubble-ellipses-outline" size={28} color="#94A3B8" />
          <Text style={styles.emptyTitle}>No reviews yet</Text>
          <Text style={styles.emptyText}>Reviews from renters of this provider will appear here.</Text>
        </View>
      ) : null}

      {shown.map((review) => (
        <ReviewCard key={review.id} review={review} onChanged={editable[review.id] ? retry : null} />
      ))}

      {expanded && total !== null && total > reviews.length ? (
        <Text style={styles.moreText}>{`Showing the ${reviews.length} most recent of ${total} reviews`}</Text>
      ) : null}
    </View>
  );
}

function ReviewCard({ review, onChanged }) {
  const name = review?.reviewer?.name || 'UniMart user';
  const isStudent = review?.reviewer?.userType === 'STUDENT';
  const rating = Number(review?.rating);
  const when = formatRelativeTime(review?.createdAt);
  const comment = typeof review?.comment === 'string' ? review.comment.trim() : '';

  return (
    <View
      style={styles.card}
      accessible
      accessibilityLabel={`${name}${isStudent ? ', student' : ''}, ${Number.isFinite(rating) ? `${rating} out of 5 stars` : 'no rating'}${when ? `, ${when}` : ''}. ${comment}`}
    >
      <View style={styles.cardHeader}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{getInitials(name)}</Text>
        </View>
        <View style={styles.cardInfo}>
          <View style={styles.nameRow}>
            <Text style={styles.name} numberOfLines={1}>
              {name}
            </Text>
            {isStudent ? (
              <View style={styles.studentBadge}>
                <Ionicons name="school" size={12} color="#FFFFFF" />
              </View>
            ) : null}
          </View>
          {when ? <Text style={styles.when}>{when}</Text> : null}
        </View>
      </View>
      <View style={styles.stars}>
        {getStarIcons(rating).map((icon, index) => (
          <Ionicons key={index} name={icon} size={16} color="#F59E0B" />
        ))}
      </View>
      {comment ? <Text style={styles.comment}>{comment}</Text> : null}
      {onChanged && <ReviewActions review={review} onChanged={onChanged} />}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
  },
  link: {
    fontSize: 14,
    fontWeight: '600',
    color: '#2563EB',
  },
  status: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
  },
  statusText: {
    fontSize: 13,
    color: '#64748B',
  },
  errorText: {
    flexShrink: 1,
    color: '#B91C1C',
  },
  empty: {
    alignItems: 'center',
    paddingVertical: 18,
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
  },
  emptyTitle: {
    marginTop: 6,
    fontSize: 15,
    fontWeight: '600',
    color: '#334155',
  },
  emptyText: {
    marginTop: 4,
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
  },
  card: {
    marginBottom: 12,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#E0E7FF',
    marginRight: 10,
  },
  avatarText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#4338CA',
  },
  cardInfo: {
    flex: 1,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  name: {
    flexShrink: 1,
    fontSize: 15,
    fontWeight: '600',
    color: '#0F172A',
  },
  studentBadge: {
    marginLeft: 6,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 10,
    backgroundColor: '#8B5CF6',
  },
  when: {
    marginTop: 1,
    fontSize: 12,
    color: '#64748B',
  },
  stars: {
    flexDirection: 'row',
    marginTop: 10,
  },
  comment: {
    marginTop: 8,
    fontSize: 14,
    lineHeight: 20,
    color: '#334155',
  },
  moreText: {
    fontSize: 12,
    color: '#64748B',
    textAlign: 'center',
  },
});
