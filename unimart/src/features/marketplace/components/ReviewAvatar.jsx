import React, { useState } from 'react';
import { Text, View } from 'react-native';
import AppImage from '../../../components/AppImage';

export default function ReviewAvatar({ review, style, fallbackStyle, initialStyle }) {
  const avatarValue =
    review?.avatar ||
    review?.avatarUrl ||
    review?.reviewerAvatar ||
    review?.reviewerAvatarUrl ||
    review?.user?.userProfile?.profilePictureUrl ||
    review?.user?.profilePictureUrl;
  const avatarUrl = typeof avatarValue === 'string'
    ? avatarValue.trim()
    : avatarValue?.uri || avatarValue?.imageUrl || avatarValue?.photoUrl || avatarValue?.url;
  const thumbnail =
    review?.avatarThumbnailUrl ||
    review?.reviewerAvatarThumbnailUrl ||
    review?.user?.userProfile?.avatarThumbnailUrl;
  const name =
    review?.name ||
    review?.reviewerName ||
    review?.user?.userProfile?.fullName ||
    review?.user?.fullName;
  const [failedAvatarUrl, setFailedAvatarUrl] = useState(null);

  if (avatarUrl && failedAvatarUrl !== avatarUrl) {
    return (
      <AppImage
        avatar
        source={{ uri: avatarUrl }}
        thumbnail={thumbnail}
        style={style}
        onError={() => setFailedAvatarUrl(avatarUrl)}
      />
    );
  }

  return (
    <View
      style={[
        style,
        { alignItems: 'center', justifyContent: 'center', backgroundColor: '#EEF2FF' },
        fallbackStyle,
      ]}
    >
      <Text style={[{ color: '#2563EB', fontWeight: '700' }, initialStyle]}>
        {name?.charAt(0)?.toUpperCase() || 'U'}
      </Text>
    </View>
  );
}
