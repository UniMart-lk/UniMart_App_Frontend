import { formatRelativeTime } from './rentalDetails';

export function formatProviderReview(review) {
  return {
    ...review,
    name: review.reviewer?.name || 'UniMart user',
    avatarUrl: review.reviewer?.avatarUrl,
    date: formatRelativeTime(review.createdAt),
    verified: true,
    comment: review.comment || '',
  };
}
