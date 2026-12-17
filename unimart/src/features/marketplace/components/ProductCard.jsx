import Image from '../../../components/AppImage';
import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import marketplaceService from '../../../services/marketplaceService';

export default function ProductCard({
  item,
  isFavorite = false,
  onToggleFavorite,
  showFavorite = true,
}) {
  const [isUpdatingFavorite, setIsUpdatingFavorite] = useState(false);
  const router = useRouter();

  const handlePress = () => {
    marketplaceService.recordProductView(item.numericId || item.id).catch((error) => {
      console.warn('Could not record marketplace product view:', error.message);
    });
    router.push({
      pathname: '/productDetails',
      params: { id: item.id },
    });
  };

  const handleToggleFavorite = async () => {
    if (!onToggleFavorite || isUpdatingFavorite) return;

    setIsUpdatingFavorite(true);
    try {
      await onToggleFavorite();
    } finally {
      setIsUpdatingFavorite(false);
    }
  };

  return (
    <TouchableOpacity style={styles.cardContainer} onPress={handlePress} activeOpacity={0.8}>
         {/* Image & Badges */}
         <View style={styles.imageContainer}>
          <Image 
             source={{ uri: item.primaryImageUrl || item.images?.[0] }} alternatives={item.images} 
             style={styles.image} 
           />
           
           {/* Condition Badge */}
           <View style={styles.conditionBadge}>
             <Text style={styles.conditionText}>{item.condition}</Text>
           </View>
   
           {showFavorite ? (
             <TouchableOpacity
               style={styles.heartIcon}
               onPress={(event) => {
                 event.stopPropagation?.();
                 handleToggleFavorite();
               }}
               disabled={isUpdatingFavorite}
               activeOpacity={0.7}
               accessibilityRole="button"
               accessibilityLabel={isFavorite ? 'Remove from favourites' : 'Add to favourites'}
             >
               <Ionicons 
                 name={isFavorite ? "heart" : "heart-outline"} 
                 size={15}
                 color={isFavorite ? "#EF4444" : "#0F172A"} 
               />
             </TouchableOpacity>
           ) : null}
         </View>
   
         {/* Details */}
         <View style={styles.cardDetails}>
           <Text style={styles.productTitle} numberOfLines={2}>{item.title}</Text>
           <Text style={styles.productPrice}>{item.price}</Text>
           
           <View style={styles.locationRow}>
             <Ionicons name="location" size={12} color="#EF4444" style={{ marginRight: 4 }} 
     />
             <Text style={styles.locationText} numberOfLines={1}>{item.location}</Text>
           </View>
   
           {/* Provider Badge and ratings */}
           <View style={styles.footerRow}>
             
             {/* Provider Badge */}
             <View style={[styles.providerBadge, item.providerType === 'external' ? styles.bgTeal : styles.bgPurple]}>
               {item.providerType === 'external' 
                 ? <MaterialCommunityIcons name="earth" size={12} color="#FFFFFF" /> 
                 : <Ionicons name="school" size={12} color="#FFFFFF" />}
             </View>

             {/* Rating */}
             <View style={styles.ratingContainer}>
               <Ionicons name="star" size={12} color="#F59E0B" style={{ marginRight: 2 }} />
               <Text style={styles.ratingText}>{item.rating}</Text>
             </View>

           </View>
         </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
    cardContainer: {
    width: '48%', // 2 columns
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    overflow: 'hidden',
  },

  imageContainer: { 
    width: '100%', 
    aspectRatio: 1, 
    position: 'relative' 
  },

  image: { 
    width: '100%', 
    height: '100%' 
  },

  conditionBadge: {
    position: 'absolute',
    top: 8,
    left: 8,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },

  conditionText: { 
    fontSize: 10, 
    fontWeight: '500',
     color: '#0F172A' 
  },

  heartIcon: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: '#FFFFFF',
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },

  cardDetails: { padding: 12 },
  productTitle: { fontSize: 14, fontWeight: '500', color: '#0F172A', marginBottom: 4, minHeight: 40 },
  productPrice: { fontSize: 15, fontWeight: '700', color: '#2563EB', marginBottom: 8 },
  locationRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 10 },
  locationText: { fontSize: 11, color: '#64748B', flex: 1 },
  
 footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  
  providerBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
  },
  bgPurple: { backgroundColor: '#8B5CF6' },
  bgTeal: { backgroundColor: '#06B6D4' },

  ratingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  ratingText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748B', 
  },


});