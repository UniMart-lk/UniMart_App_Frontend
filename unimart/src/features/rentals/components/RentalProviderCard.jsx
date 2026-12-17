import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import AppImage from '../../../components/AppImage';
import { getStarIcons } from './RentalCard';
import { formatMemberSince } from '../utils/rentalDetails';

export default function RentalProviderCard({ provider, onViewProfile }) {
  const [failedAvatar, setFailedAvatar] = useState(null);
  if (!provider) return null;

  const avatar = provider.user?.userProfile?.profilePictureUrl || provider.avatarUrl || provider.avatar;
  const external = provider.providerType === 'EXTERNAL_PROVIDER';
  const student = provider.providerType === 'STUDENT_PROVIDER';
  const rating = Number(provider.overallRating || 0);
  const memberSince = formatMemberSince(provider.createdAt);

  return (
    <View style={styles.providerCard}>
      <View style={styles.providerTopRow}>
        {avatar && failedAvatar !== avatar ? (
          <AppImage
            avatar
            source={{ uri: avatar }}
            thumbnail={provider.avatarThumbnailUrl}
            style={styles.providerAvatar}
            onError={() => setFailedAvatar(avatar)}
          />
        ) : (
          <View style={[styles.providerAvatar, { alignItems: 'center', justifyContent: 'center' }]}>
            <Ionicons name="person" size={28} color="#94A3B8" />
          </View>
        )}
        <View style={styles.providerInfoColumn}>
          <Text style={styles.providerName}>{provider.displayName?.trim() || 'Provider'}</Text>
          <View style={styles.providerBadgesRow}>
            <View style={styles.providerTypeBadge}>
              {external && <MaterialCommunityIcons name="earth" size={13} color="#0F172A" />}
              {student && <Ionicons name="school" size={13} color="#0F172A" />}
              <MaterialCommunityIcons name="storefront" size={13} color="#0F172A" />
              <Text style={styles.providerBadgeText}>
                {external ? 'External Provider' : student ? 'Student Provider' : 'Provider'}
              </Text>
            </View>
            {provider.verificationStatus === 'VERIFIED' && (
              <View style={styles.verifiedBadge}>
                <MaterialCommunityIcons name="check-decagram" size={14} color="#0F172A" />
                <Text style={styles.verifiedBadgeText}>Verified</Text>
              </View>
            )}
          </View>
        </View>
      </View>
      <View style={styles.providerRatingRow}>
        <View style={styles.ratingGroup}>
          <View style={styles.starsContainer}>
            {getStarIcons(rating).map((icon, index) => (
              <Ionicons key={index} name={icon} size={14}
                color={icon === 'star-outline' ? '#CBD5E1' : '#F59E0B'} style={{ marginRight: 2 }} />
            ))}
          </View>
          <Text style={styles.ratingScoreText}>{rating.toFixed(1)}</Text>
          <Text style={styles.reviewCountText}>({provider.totalReviews ?? 0})</Text>
        </View>
        {onViewProfile && (
          <TouchableOpacity onPress={onViewProfile} accessibilityRole="button" activeOpacity={0.7} hitSlop={8}>
            <Text style={styles.viewProfileText}>View Profile</Text>
          </TouchableOpacity>
        )}
      </View>
      {memberSince ? <Text style={styles.memberSinceText}>Member since {memberSince}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  providerCard: {
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    padding: 16,
    marginVertical: 6,
  },

  providerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },

  providerAvatar: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: '#E2E8F0',
  },

  providerInfoColumn: {
    marginLeft: 14,
    flex: 1,
  },

  providerName: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 6,
  },

  providerBadgesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },

  providerTypeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#008CA5',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 16,
    gap: 4,
  },

  providerBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#0F172A',
  },

  verifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#00C48C',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 16,
    gap: 4,
  },

  verifiedBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#0F172A',
  },

  providerRatingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 16,
  },

  ratingGroup: {
    flexDirection: 'row',
    alignItems: 'center',
  },

  starsContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },

  ratingScoreText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
    marginLeft: 6,
  },

  reviewCountText: {
    fontSize: 14,
    color: '#64748B',
    marginLeft: 4,
  },

  viewProfileText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#2563EB',
  },

  memberSinceText: {
    fontSize: 13,
    color: '#64748B',
    marginTop: 14,
  },
});
