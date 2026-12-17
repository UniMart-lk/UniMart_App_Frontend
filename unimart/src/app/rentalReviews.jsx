import React, { useCallback } from 'react';
import { useLocalSearchParams } from 'expo-router';
import ProductReviewsScreen from '../features/marketplace/screens/ProductReviewsScreen';
import { getRentalReviews } from '../features/rentals/services/rentalService';
import { formatProviderReview } from '../features/rentals/utils/providerReviews';

async function loadProviderReviews(id, name) {
  const reviews = [];
  let page;
  do {
    page = await getRentalReviews(id, 20, reviews.length);
    reviews.push(...page.reviews.map(formatProviderReview));
  } while (page.reviews.length && reviews.length < page.total);
  const rating = reviews.length
    ? reviews.reduce((sum, review) => sum + Number(review.rating), 0) / reviews.length
    : 0;
  return { provider: { name, reviews, rating } };
}

export default function RentalReviews() {
  const { providerName } = useLocalSearchParams();
  const load = useCallback(id => loadProviderReviews(id, providerName), [providerName]);
  return <ProductReviewsScreen loadProviderReviews={load} />;
}
