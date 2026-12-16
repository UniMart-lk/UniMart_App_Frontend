import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getStarIcons } from './RentalCard';
import { formatMemberSince, getInitials } from '../utils/rentalDetails';

// Same colours as the provider badge on RentalCard
const PROVIDER_TYPES = {
  STUDENT_PROVIDER: { icon: 'school', label: 'Student', style: 'studentBadge' },
  EXTERNAL_PROVIDER: { icon: 'storefront', label: 'External', style: 'externalBadge' },
};

/**
 * Provider of a rental on the details screen: initials avatar, name, student / external and Verified badges,
 * star rating with the number of reviews, and the month the provider joined.
 * There is no profile photo in the data, so the avatar shows initials.
 * @param {object} props
 * @param {{ displayName: string, providerType: string, verificationStatus: string, overallRating: number,
 *   totalReviews: number, createdAt?: string }} props.provider
 */
export default function RentalProviderCard({ provider, onViewProfile }) {
  if (!provider) return null;

  const name = typeof provider.displayName === 'string' && provider.displayName.trim() ? provider.displayName.trim() : 'Provider';
  const type = PROVIDER_TYPES[provider.providerType] ?? null;
  const isVerified = provider.verificationStatus === 'VERIFIED';
  const rating = Number(provider.overallRating);
  const reviewCount = Number.isInteger(provider.totalReviews) ? provider.totalReviews : 0;
  const hasRating = reviewCount > 0 && Number.isFinite(rating) && rating > 0;
  const memberSince = formatMemberSince(provider.createdAt);

  const a11y = [
    name,
    type ? `${type.label} provider` : null,
    isVerified ? 'verified' : null,
    hasRating ? `rated ${rating.toFixed(1)} out of 5 from ${reviewCount} ${reviewCount === 1 ? 'review' : 'reviews'}` : 'no ratings yet',
    memberSince ? `member since ${memberSince}` : null,
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <View style={styles.card} accessible accessibilityLabel={a11y}>
      <View style={styles.row}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{getInitials(name)}</Text>
        </View>
        <View style={styles.info}>
          <Text style={styles.name} numberOfLines={1}>
            {name}
          </Text>
          <View style={styles.badges}>
            {type ? (
              <View style={[styles.badge, styles[type.style]]}>
                <Ionicons name={type.icon} size={12} color="#FFFFFF" />
                <Text style={styles.badgeText}>{type.label}</Text>
              </View>
            ) : null}
            {isVerified ? (
              <View style={[styles.badge, styles.verifiedBadge]}>
                <Ionicons name="shield-checkmark" size={12} color="#FFFFFF" />
                <Text style={styles.badgeText}>Verified</Text>
              </View>
            ) : null}
          </View>
          <View style={styles.ratingRow}>
            {hasRating ? (
              <>
                {getStarIcons(rating).map((icon, index) => (
                  <Ionicons key={index} name={icon} size={14} color="#F59E0B" />
                ))}
                <Text style={styles.ratingValue}>{rating.toFixed(1)}</Text>
                <Text style={styles.ratingCount}>{`(${reviewCount})`}</Text>
              </>
            ) : (
              <Text style={styles.ratingCount}>No ratings yet</Text>
            )}
          </View>
        </View>
        {onViewProfile ? (
          <TouchableOpacity
            onPress={onViewProfile}
            hitSlop={8}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={`View ${name} profile`}
          >
            <Text style={styles.viewProfileText}>View Profile</Text>
          </TouchableOpacity>
        ) : null}
      </View>
      {memberSince ? <Text style={styles.memberSince}>{`Member since ${memberSince}`}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#DBEAFE',
    marginRight: 12,
  },
  avatarText: {
    fontSize: 18,
    fontWeight: '700',
    color: '#1D4ED8',
  },
  info: {
    flex: 1,
  },
  name: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
  },
  badges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
  },
  studentBadge: {
    backgroundColor: '#7C3AED',
  },
  externalBadge: {
    backgroundColor: '#0F766E',
  },
  verifiedBadge: {
    backgroundColor: '#059669',
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  ratingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 6,
  },
  ratingValue: {
    marginLeft: 6,
    fontSize: 13,
    fontWeight: '600',
    color: '#0F172A',
  },
  ratingCount: {
    marginLeft: 4,
    fontSize: 13,
    color: '#64748B',
  },
  memberSince: {
    marginTop: 10,
    fontSize: 13,
    color: '#64748B',
  },
  viewProfileText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#2563EB',
    marginLeft: 8,
  },
});
