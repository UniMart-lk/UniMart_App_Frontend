import React, { useState } from 'react';
import { 
  StyleSheet, 
  Text, 
  TouchableOpacity, 
  View, 
  Image, 
  ScrollView, 
  FlatList, 
  Dimensions,
  Alert,
  Share,
  Modal,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  TextInput,
} from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import marketplaceService from '../../../services/marketplaceService';
import { getUser } from '../../../services/storage';
import ReviewActions, { useEditableReviews } from '../components/ReviewActions';
import WriteReviewModal from '../components/WriteReviewModal';
import { useChat } from '../../chat/ChatContext';
import BottomNav from '../../../components/BottomNav';

const { width } = Dimensions.get('window');

export default function ProductDetailsScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams();
  const { createMarketplaceConversation } = useChat();
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [isExpanded, setIsExpanded] = useState(false);
  const [isFavorite, setIsFavorite] = useState(false);
  const [isUpdatingFavorite, setIsUpdatingFavorite] = useState(false);
  const [similarFavorites, setSimilarFavorites] = useState({});
  const [similarProducts, setSimilarProducts] = useState([]);
  const [isLoadingProduct, setIsLoadingProduct] = useState(true);
  const [isStartingChat, setIsStartingChat] = useState(false);
  const [currentUser, setCurrentUser] = useState(undefined);
  const [isBuyerPickerVisible, setIsBuyerPickerVisible] = useState(false);
  const [buyerCandidates, setBuyerCandidates] = useState([]);
  const [buyerSearchQuery, setBuyerSearchQuery] = useState('');
  const [isLoadingBuyers, setIsLoadingBuyers] = useState(false);
  const [isMarkingSold, setIsMarkingSold] = useState(false);
  const [productError, setProductError] = useState('');
  const [product, setProduct] = useState(null);

  React.useEffect(() => {
    let isCurrent = true;
    getUser().then((user) => {
      if (isCurrent) setCurrentUser(user);
    });
    return () => {
      isCurrent = false;
    };
  }, []);

  const isOwner =
    Number(currentUser?.providerProfile?.id) > 0 &&
    Number(currentUser.providerProfile.id) === Number(product?.provider?.id);
  const normalizedBuyerSearch = buyerSearchQuery.trim().toLocaleLowerCase();
  const filteredBuyerCandidates = buyerCandidates.filter((candidate) =>
    [candidate.name, candidate.email].some((value) =>
      value?.toLocaleLowerCase().includes(normalizedBuyerSearch)
    )
  );

  const handleChatWithSeller = async () => {
    if (isStartingChat) return;
    setIsStartingChat(true);
    try {
      const conversationId = await createMarketplaceConversation(
        product.numericId || product.id
      );
      router.push({ pathname: '/chat/[id]', params: { id: conversationId } });
    } catch (error) {
      Alert.alert(
        error.status === 401 || error.message?.toLowerCase().includes('sign in')
          ? 'Sign in required'
          : 'Chat unavailable',
        error.message || 'Could not start a conversation with this seller.'
      );
    } finally {
      setIsStartingChat(false);
    }
  };

  const openBuyerPicker = async () => {
    setIsBuyerPickerVisible(true);
    setIsLoadingBuyers(true);
    setBuyerSearchQuery('');
    try {
      const candidates = await marketplaceService.getBuyerCandidates(
        product.numericId || product.id
      );
      setBuyerCandidates(candidates);
    } catch (error) {
      Alert.alert('Could not load buyers', error.message || 'Please try again.');
      setIsBuyerPickerVisible(false);
    } finally {
      setIsLoadingBuyers(false);
    }
  };

  const handleMarkAsSold = async (buyerId = null) => {
    if (isMarkingSold) return;
    setIsMarkingSold(true);
    try {
      const updatedProduct = await marketplaceService.updateProductStatus(
        product.numericId || product.id,
        'sold',
        buyerId
      );
      if (!updatedProduct) throw new Error('The product status was not updated.');
      setProduct((currentProduct) => ({ ...currentProduct, ...updatedProduct }));
      setIsBuyerPickerVisible(false);
      Alert.alert('Product marked as sold', 'The listing has been updated.');
    } catch (error) {
      Alert.alert('Update failed', error.message || 'Could not mark this product as sold.');
    } finally {
      setIsMarkingSold(false);
    }
  };

  const shareProduct = async () => {
    const productUrl = Linking.createURL('/productDetails', {
      queryParams: { id: String(product.numericId || product.id) },
    });

    try {
      await Share.share(
        {
          title: `Share ${product.title}`,
          message: `${product.title}${product.price ? ` - ${product.price}` : ''}\n${productUrl}`,
        },
        { dialogTitle: 'Share product' }
      );
    } catch (error) {
      console.error('Failed to share product:', error);
      Alert.alert('Share failed', 'This product could not be shared. Please try again.');
    }
  };

  const [canReview, setCanReview] = useState(false);
  const [hasReviewed, setHasReviewed] = useState(false);
  const [reportVisible, setReportVisible] = useState(false);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [reportBusy, setReportBusy] = useState(false);

  const submitReport = async () => {
    if (!reason || reportBusy) return;
    setReportBusy(true);
    try {
      await marketplaceService.reportProduct(product.numericId || product.id, reason, note.trim());
      setReportVisible(false);
      setNote('');
      setReason('');
      Alert.alert('Report submitted', 'An admin will review this listing.');
    } catch (error) {
      Alert.alert('Cannot submit report', error.message || 'Please try again.');
    } finally {
      setReportBusy(false);
    }
  };

  const [isReviewModalVisible, setIsReviewModalVisible] = useState(false);

  const favoriteProductId = id || product?.numericId || product?.id;

  React.useEffect(() => {
    let isCurrent = true;
    Promise.resolve().then(() => {
      if (isCurrent) setIsFavorite(false);
    });

    if (favoriteProductId) {
      marketplaceService.getFavoriteStatus(favoriteProductId)
        .then((saved) => {
          if (isCurrent) setIsFavorite(saved);
        })
        .catch((error) => {
          if (error.status !== 401) {
            console.warn('Could not load product favorite status:', error.message);
          }
        });
    }

    return () => {
      isCurrent = false;
    };
  }, [favoriteProductId]);

  const toggleFavorite = async () => {
    if (isUpdatingFavorite) return;

    setIsUpdatingFavorite(true);
    try {
      const saved = await marketplaceService.setFavorite(
        product.numericId || product.id,
        !isFavorite
      );
      setIsFavorite(saved);
    } catch (error) {
      console.warn('Could not update product favorite:', error.message);
      Alert.alert(
        error.status === 401 ? 'Sign in required' : 'Favorites unavailable',
        error.status === 401
          ? 'Please sign in to save products to your favorites.'
          : error.message || 'Could not update your favorites. Please try again.'
      );
    } finally {
      setIsUpdatingFavorite(false);
    }
  };

  const loadProductAndEligibility = React.useCallback(async () => {
    if (!id) {
      setProductError('Product not found.');
      setIsLoadingProduct(false);
      return;
    }
    setIsLoadingProduct(true);
    setProductError('');
    try {
      const [liveData, eligibility] = await Promise.all([
        marketplaceService.getProductById(id),
        marketplaceService.checkReviewEligibility(id),
      ]);
      if (liveData) {
        setProduct(liveData);
      } else {
        setProduct(null);
      }
      if (eligibility) {
        setCanReview(Boolean(eligibility.canReview));
        setHasReviewed(Boolean(eligibility.hasReviewed));
      }
    } catch (err) {
      console.warn('Could not fetch live product details:', err.message);
      setProduct(null);
      setProductError(err.message || 'Could not load this product.');
    } finally {
      setIsLoadingProduct(false);
    }
  }, [id]);

  useFocusEffect(React.useCallback(() => {
    loadProductAndEligibility();
  }, [loadProductAndEligibility]));

  React.useEffect(() => {
    let isCurrent = true;
    if (!product?.id) {
      return () => {
        isCurrent = false;
      };
    }

    marketplaceService.getProducts()
      .then((products) => {
        if (isCurrent) {
          setSimilarProducts(
            products.filter((item) => String(item.id) !== String(product.id)).slice(0, 6)
          );
        }
      })
      .catch((error) => {
        console.warn('Could not load similar marketplace products:', error.message);
        if (isCurrent) setSimilarProducts([]);
      });

    return () => {
      isCurrent = false;
    };
  }, [product?.id]);

  const editable = useEditableReviews(product?.provider?.reviews ?? product?.reviews);

  if (isLoadingProduct) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        <Text style={{ textAlign: 'center', marginTop: 50, fontSize: 16, color: '#64748B' }}>
          Loading product...
        </Text>
        <BottomNav activeTab="marketplace" />
      </SafeAreaView>
    );
  }

  if (!product) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        <View style={styles.messageContainer}>
          <Text style={{ textAlign: 'center', marginTop: 50, fontSize: 16, color: '#64748B' }}>
            {productError || 'Product not found.'}
          </Text>
          <TouchableOpacity onPress={() => router.back()} style={{ alignSelf: 'center', marginTop: 20 }}>
            <Text style={{ color: '#2563EB', fontWeight: '600' }}>Go Back</Text>
          </TouchableOpacity>
        </View>
        <BottomNav activeTab="marketplace" />
      </SafeAreaView>
    );
  }

  // Toggle favorite for similar products
  const toggleSimilarFavorite = (itemId) => {
    setSimilarFavorites((prev) => ({
      ...prev,
      [itemId]: !prev[itemId],
    }));
  };

  // Update dots when user swipes images
  const handleScroll = (event) => {
    const scrollPosition = event.nativeEvent.contentOffset.x;
    const index = Math.round(scrollPosition / width);
    setActiveImageIndex(index);
  };

  // Render individual image in the carousel
  const renderImage = ({ item }) => (
    <Image 
      source={{ uri: item }} 
      style={styles.productImage} 
      resizeMode="cover" 
    />
  );

  // Product details returned from the marketplace API
  const details = product.details || [];
  const locationDetails = product.locationDetails || {
    address: product.location || '',
    mapImage: 'https://images.unsplash.com/photo-1524661135-423995f22d0b?w=800&q=80',
  };
  const providerDetails = product.provider || {};

  // Provider service reviews (shared across all products by the same provider)
  const productReviews = product.provider?.reviews ?? product.reviews ?? [];
  const productReviewsCount = product.reviewsCount ?? String(productReviews.length);
  const displayedReviews = productReviews.slice(0, 4);

  const navigateToAllReviews = () => {
    router.push({ pathname: '/productReviews', params: { id: product.id } });
  };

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
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <StatusBar style="auto" />
      
      {/* --- SCROLLABLE CONTENT --- */}
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 20 }}>
        
        {/* 1. IMAGE CAROUSEL SECTION */}
        <View style={styles.imageSection}>
          <FlatList
            data={product.images}
            renderItem={renderImage}
            keyExtractor={(img, index) => index.toString()}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            onMomentumScrollEnd={handleScroll}
          />

          {/* Overlay Top Bar (Back, Share, Heart) */}
          <LinearGradient
            colors={['rgba(0,0,0,0.6)', 'transparent']} 
            style={styles.gradientOverlay}
          >
            <View style={styles.overlayHeader}>
              <TouchableOpacity style={styles.iconBtn} onPress={() => router.back()} activeOpacity={0.8}>
                <Ionicons name="arrow-back" size={22} color="#0F172A" />
              </TouchableOpacity>
              
              <View style={styles.rightIcons}>
                <TouchableOpacity
                  style={styles.iconBtn}
                  activeOpacity={0.8}
                  onPress={shareProduct}
                  accessibilityRole="button"
                  accessibilityLabel="Share this product"
                >
                  <Ionicons name="share-social-outline" size={20} color="#0F172A" />
                </TouchableOpacity>
                <TouchableOpacity 
                  style={styles.iconBtn} 
                  activeOpacity={0.8}
                  onPress={toggleFavorite}
                  disabled={isUpdatingFavorite}
                  accessibilityRole="button"
                  accessibilityLabel={isFavorite ? 'Remove from favourites' : 'Add to favourites'}
                >
                  <Ionicons 
                    name={isFavorite ? "heart" : "heart-outline"} 
                    size={20} 
                    color={isFavorite ? "#EF4444" : "#0F172A"} 
                  />
                </TouchableOpacity>
              </View>
            </View>
          </LinearGradient>

          {/* Image Counter (e.g., 1/3) */}
          <View style={styles.counterBadge}>
            <Text style={styles.counterText}>
              {activeImageIndex + 1}/{product.images?.length || 1}
            </Text>
          </View>

          {/* Pagination Dots */}
          <View style={styles.paginationDots}>
            {product.images?.map((_, index) => (
              <View 
                key={index} 
                style={[styles.dot, activeImageIndex === index && styles.activeDot]} 
              />
            ))}
          </View>
        </View>

        {/* 2. PRODUCT DETAILS SECTION */}
        <View style={styles.detailsContainer}>
          <View style={styles.titleRow}>
            <Text style={styles.title}>{product.title}</Text>
            <Text style={styles.productId} accessibilityLabel={`Product ID ${product.id}`}>#{product.id}</Text>
          </View>
          <Text style={styles.price}>{product.price}</Text>

          <View style={styles.badgeRow}>
            <View style={styles.conditionBadge}>
              <Text style={styles.conditionText}>{product.condition}</Text>
            </View>
            <View style={styles.categoryBadge}>
              <MaterialCommunityIcons 
                name={product.category === 'Books' ? 'book-open-page-variant' : product.category === 'Electronics' ? 'cellphone' : product.category === 'Furniture' ? 'table-chair' : 'laptop'} 
                size={14} 
                color="#475569" 
                style={{ marginRight: 4 }} 
              />
              <Text style={styles.categoryText}>{product.category}</Text>
            </View>
            <Text style={styles.timeAgo}>{product.updatedAtText || 'Recently'}</Text>
          </View>

          <View style={styles.divider} />

          {/* Description */}
          <Text style={styles.sectionTitle}>Description</Text>
          <Text style={styles.description} numberOfLines={isExpanded ? undefined : 3}>
            {product.description}
          </Text>
          <TouchableOpacity onPress={() => setIsExpanded(!isExpanded)} activeOpacity={0.7}>
            <Text style={styles.readMore}>
              {isExpanded ? 'Read Less' : 'Read More'}
            </Text>
          </TouchableOpacity>

          <View style={styles.divider} />

          {/* Details Section */}
          {details.length > 0 && (
            <>
              <Text style={styles.sectionTitle}>Details</Text>
              <View style={styles.detailsTable}>
                {details.map((item, index) => (
                  <View key={index}>
                    <View style={styles.detailRow}>
                      <Text style={styles.detailLabel}>{item.label}</Text>
                      <Text style={styles.detailValue}>{item.value}</Text>
                    </View>
                    {index < details.length - 1 && <View style={styles.detailRowDivider} />}
                  </View>
                ))}
              </View>
              <View style={styles.divider} />
            </>
          )}

          {/* Location Section */}
          <Text style={styles.sectionTitle}>Location</Text>
          <View style={styles.mapContainer}>
            <Image 
              source={{ uri: locationDetails.mapImage }} 
              style={styles.mapImage} 
              resizeMode="cover" 
            />

            {/* Centered Map Pin */}
            <View style={styles.mapPinContainer}>
              <Ionicons name="location-sharp" size={40} color="#2563EB" />
              <View style={styles.mapPinDot} />
            </View>

            {/* Floating "View on Map" Button on Map Preview */}
            <TouchableOpacity 
              style={styles.mapBadgeButton} 
              activeOpacity={0.85}
              onPress={() => Alert.alert('Location', locationDetails.address)}
            >
              <Text style={styles.mapBadgeText}>View on Map</Text>
              <Ionicons name="open-outline" size={14} color="#2563EB" />
            </TouchableOpacity>
          </View>

          {/* Location Address & View on Map Link */}
          <View style={styles.locationFooterRow}>
            <Text style={styles.locationAddressText}>{locationDetails.address}</Text>
            <TouchableOpacity 
              activeOpacity={0.7}
              onPress={() => Alert.alert('Location', locationDetails.address)}
            >
              <Text style={styles.viewOnMapLink}>View on Map</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.divider} />

          {/* Provider Service Reviews Section */}
          <View style={styles.reviewsSectionHeader}>
            <View style={styles.reviewsTitleRow}>
              <Text style={styles.sectionTitle}>Provider Reviews</Text>
              <View style={styles.reviewsCountBadge}>
                <Ionicons name="star" size={13} color="#F59E0B" />
                <Text style={styles.reviewsRatingText}>{providerDetails.rating || product.rating || '0.0'}</Text>
                <Text style={styles.reviewsCountText}>({productReviewsCount} reviews)</Text>
              </View>
            </View>
            {productReviews.length > 0 && (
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
            {displayedReviews.length > 0 ? (
              displayedReviews.map((rev) => (
                <View key={String(rev.id)} style={styles.reviewItemCard}>
                  <View style={styles.reviewItemHeader}>
                    {rev.avatar ? (
                      <Image source={{ uri: rev.avatar }} style={styles.reviewItemAvatar} />
                    ) : (
                      <View style={styles.reviewItemAvatarFallback}>
                        <Text style={styles.reviewItemAvatarText}>
                          {rev.name ? rev.name.charAt(0) : 'U'}
                        </Text>
                      </View>
                    )}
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
                  {editable[rev.id] && <ReviewActions review={rev} onChanged={loadProductAndEligibility} />}
                </View>
              ))
            ) : (
              <Text style={{ color: '#64748B', fontSize: 13, paddingVertical: 8 }}>
                No reviews for this provider yet.
              </Text>
            )}
          </View>

          {/* Read More Button under the last comment review */}
          {productReviews.length > 0 && (
            <TouchableOpacity
              style={styles.readMoreReviewsButton}
              activeOpacity={0.8}
              onPress={navigateToAllReviews}
            >
              <Text style={styles.readMoreReviewsButtonText}>
                Read More Reviews ({productReviewsCount})
              </Text>
              <Ionicons name="arrow-forward" size={16} color="#2563EB" />
            </TouchableOpacity>
          )}

          {canReview && (
            <TouchableOpacity
              style={{
                marginTop: 10,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: '#2563EB',
                paddingVertical: 11,
                borderRadius: 10,
                gap: 6,
              }}
              activeOpacity={0.85}
              onPress={() => setIsReviewModalVisible(true)}
            >
              <Ionicons name="star-outline" size={16} color="#FFFFFF" />
              <Text style={{ color: '#FFFFFF', fontSize: 14, fontWeight: '700' }}>
                Rate Provider Service
              </Text>
            </TouchableOpacity>
          )}

          {!canReview && hasReviewed && (
            <View style={{ marginTop: 8, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Ionicons name="checkmark-circle" size={15} color="#059669" />
              <Text style={{ color: '#059669', fontSize: 13, fontWeight: '600' }}>
                You reviewed this provider for this purchase
              </Text>
            </View>
          )}

          <View style={styles.divider} />

          {/* Provider's Details Card */}
          <View style={styles.providerCard}>
            {/* Top Row: Avatar & Name & Badges */}
            <View style={styles.providerTopRow}>
              {providerDetails.avatar ? (
                <Image 
                  source={{ uri: providerDetails.avatar }} 
                  style={styles.providerAvatar} 
                />
              ) : (
                <View style={[styles.providerAvatar, { alignItems: 'center', justifyContent: 'center' }]}>
                  <Ionicons name="person" size={28} color="#94A3B8" />
                </View>
              )}
              <View style={styles.providerInfoColumn}>
                <Text style={styles.providerName}>{providerDetails.name || 'Provider'}</Text>
                
                <View style={styles.providerBadgesRow}>
                  {/* Provider Type Badge */}
                  <View style={styles.providerTypeBadge}>
                    {providerDetails.type === 'External Provider' ? (
                      <>
                        <MaterialCommunityIcons name="earth" size={13} color="#0F172A" />
                        <MaterialCommunityIcons name="storefront" size={13} color="#0F172A" />
                      </>
                    ) : (
                      <>
                        <Ionicons name="school" size={13} color="#0F172A" />
                        <MaterialCommunityIcons name="storefront" size={13} color="#0F172A" />
                      </>
                    )}
                    <Text style={styles.providerBadgeText}>{providerDetails.type || 'Provider'}</Text>
                  </View>

                  {/* Verified Badge */}
                  {providerDetails.isVerified && (
                    <View style={styles.verifiedBadge}>
                      <MaterialCommunityIcons name="check-decagram" size={14} color="#0F172A" />
                      <Text style={styles.verifiedBadgeText}>Verified</Text>
                    </View>
                  )}
                </View>
              </View>
            </View>

            {/* Rating Stars & View Profile Link */}
            <View style={styles.providerRatingRow}>
              <View style={styles.ratingGroup}>
                <View style={styles.starsContainer}>
                  {renderReviewStars(Number(providerDetails.rating || 0), 14)}
                </View>
                <Text style={styles.ratingScoreText}>{providerDetails.rating || '0.0'}</Text>
                <Text style={styles.reviewCountText}>({providerDetails.reviewsCount ?? 0})</Text>
              </View>

              <TouchableOpacity 
                activeOpacity={0.7}
                onPress={() => {
                  if (!providerDetails.id) {
                    Alert.alert('Provider profile unavailable', 'This listing has no provider profile.');
                    return;
                  }
                  router.push({
                    pathname: '/providerProfile',
                    params: {
                      id: String(providerDetails.id),
                      productId: String(product.numericId || product.id),
                    },
                  });
                }}
              >
                <Text style={styles.viewProfileText}>View Profile</Text>
              </TouchableOpacity>
            </View>

            {/* Member Since Row */}
            <Text style={styles.memberSinceText}>
              Member since {providerDetails.memberSince || 'Jan 2025'}
            </Text>
          </View>

          {/* Similar Products Section */}
          {similarProducts.length > 0 && (
            <>
              <Text style={styles.similarSectionTitle}>Similar Products</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.similarScrollContainer}
                style={styles.similarScrollView}
              >
            {similarProducts.map((item) => {
              const isFav = similarFavorites[item.id] || false;
              const cardImageUri =
                item.images && item.images.length > 0
                  ? item.images[0]
                  : 'https://via.placeholder.com/150';

              return (
                <TouchableOpacity 
                  key={item.id} 
                  style={styles.similarCard}
                  activeOpacity={0.85}
                  onPress={() => router.push({ pathname: '/productDetails', params: { id: item.id } })}
                >
                  {/* Product Image & Badges */}
                  <View style={styles.similarImageContainer}>
                    <Image 
                      source={{ uri: cardImageUri }} 
                      style={styles.similarImage} 
                      resizeMode="cover" 
                    />

                    {/* Condition Badge */}
                    <View style={styles.similarConditionBadge}>
                      <Text style={styles.similarConditionText}>{item.condition}</Text>
                    </View>

                    {/* Heart Button */}
                    <TouchableOpacity 
                      style={styles.similarHeartButton}
                      activeOpacity={0.7}
                      onPress={() => toggleSimilarFavorite(item.id)}
                    >
                      <Ionicons 
                        name={isFav ? "heart" : "heart-outline"} 
                        size={15} 
                        color={isFav ? "#EF4444" : "#0F172A"} 
                      />
                    </TouchableOpacity>
                  </View>

                  {/* Similar Product Info */}
                  <View style={styles.similarInfoContainer}>
                    <Text style={styles.similarTitle} numberOfLines={2}>{item.title}</Text>
                    <Text style={styles.similarPrice}>{item.price}</Text>

                    {/* Location */}
                    <View style={styles.similarLocationRow}>
                      <Ionicons name="location-sharp" size={12} color="#64748B" style={{ marginRight: 4 }} />
                      <Text style={styles.similarLocationText} numberOfLines={1}>{item.location}</Text>
                    </View>

                    {/* Provider Badge */}
                    <View style={[
                      styles.similarProviderBadge,
                      item.providerType === 'external' ? styles.bgTeal : styles.bgPurple
                    ]}>
                      {item.providerType === 'external' ? (
                        <>
                          <MaterialCommunityIcons name="earth" size={12} color="#FFFFFF" />
                          <MaterialCommunityIcons name="storefront" size={12} color="#FFFFFF" />
                        </>
                      ) : (
                        <>
                          <Ionicons name="school" size={12} color="#FFFFFF" />
                          <MaterialCommunityIcons name="storefront" size={12} color="#FFFFFF" />
                        </>
                      )}
                    </View>
                  </View>
                </TouchableOpacity>
              );
            })}
              </ScrollView>

              <View style={[styles.divider, { marginTop: 16 }]} />
            </>
          )}
        
        </View>
      </ScrollView>

      {/* 3. STICKY BOTTOM ACTION BAR */}
      {currentUser !== undefined && (
        <View style={styles.bottomBar}>
          {isOwner ? (
            <>
              <TouchableOpacity
                style={[
                  styles.ownerActionBtn,
                  !['active', 'sold', 'deactivated'].includes(product.status) &&
                    styles.ownerActionBtnDisabled,
                ]}
                onPress={() => {
                  const productId = String(product.numericId || product.id);
                  if (product.status === 'sold') {
                    router.push({
                      pathname: '/postProduct',
                      params: { copyFromProductId: productId },
                    });
                  } else if (product.status === 'deactivated') {
                    router.push({
                      pathname: '/postProduct',
                      params: { editSuspendedProductId: productId },
                    });
                  } else if (product.status === 'active') {
                    openBuyerPicker();
                  }
                }}
                disabled={!['active', 'sold', 'deactivated'].includes(product.status)}
                accessibilityRole="button"
                accessibilityLabel={
                  product.status === 'sold'
                    ? 'Publish this item again'
                    : product.status === 'deactivated'
                      ? 'Edit suspended product details'
                      : 'Mark product as sold'
                }
              >
                <Ionicons
                  name={
                    product.status === 'sold'
                      ? 'refresh-outline'
                      : product.status === 'deactivated'
                        ? 'create-outline'
                        : 'pricetag-outline'
                  }
                  size={20}
                  color="#FFFFFF"
                />
                <Text style={[styles.chatBtnText, { flexShrink: 1 }]} numberOfLines={1} adjustsFontSizeToFit>
                  {product.status === 'sold'
                    ? 'Publish Again'
                    : product.status === 'active'
                      ? 'Mark as Sold'
                      : product.status === 'deactivated'
                        ? 'Edit Product Details'
                        : product.status === 'pending_review' ? 'Pending admin review'
                          : product.status === 'reported' ? 'Reported' : 'Unavailable'}
                </Text>
              </TouchableOpacity>
              {product.status === 'active' && (
                <TouchableOpacity
                  style={styles.ownerActionBtn}
                  accessibilityRole="button"
                  onPress={() => router.push({
                    pathname: '/postProduct',
                    params: { editActiveProductId: product.id },
                  })}
                >
                  <Ionicons name="create-outline" size={20} color="#FFFFFF" />
                  <Text style={[styles.chatBtnText, { flexShrink: 1 }]} numberOfLines={1} adjustsFontSizeToFit>Edit Details</Text>
                </TouchableOpacity>
              )}
            </>
          ) : ['reported', 'pending_review', 'deactivated'].includes(product.status) ? (
            <Text style={styles.soldModalTitle}>Listing unavailable</Text>
          ) : (
            <>
              <TouchableOpacity
                style={styles.chatBtn}
                onPress={handleChatWithSeller}
                disabled={isStartingChat}
              >
                <Ionicons name="chatbubble-outline" size={20} color="#FFFFFF" style={{ marginRight: 8 }} />
                <Text style={styles.chatBtnText}>
                  {isStartingChat ? 'Opening chat...' : 'Chat with Seller'}
                </Text>
              </TouchableOpacity>
              {product.status === 'active' && <TouchableOpacity
                accessibilityLabel="Report product"
                style={styles.reportBtn}
                onPress={() => setReportVisible(true)}
              >
                <Ionicons name="flag-outline" size={20} color="#2563EB" />
              </TouchableOpacity>}
            </>
          )}
        </View>
      )}

      <Modal visible={reportVisible} transparent animationType="fade"
        onRequestClose={() => !reportBusy && setReportVisible(false)}>
        <KeyboardAvoidingView style={styles.soldModalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <View style={styles.soldModalCard}>
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={styles.soldModalTitle}>Report product</Text>
              <Text style={styles.soldModalSubtitle}>Choose a reason. The seller will see the category, but your name and note stay private.</Text>
              {['FRAUD', 'MISLEADING', 'INAPPROPRIATE', 'OTHER'].map((value) => (
                <TouchableOpacity key={value} accessibilityRole="radio"
                  accessibilityState={{ checked: reason === value }}
                  disabled={reportBusy} onPress={() => setReason(value)}
                  style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 10 }}>
                  <Ionicons name={reason === value ? 'radio-button-on' : 'radio-button-off'} size={20} color="#2563EB" />
                  <Text style={{ marginLeft: 10 }}>{value[0] + value.slice(1).toLowerCase()}</Text>
                </TouchableOpacity>
              ))}
              <TextInput multiline maxLength={1000} value={note} onChangeText={setNote}
                editable={!reportBusy} placeholder="Add a note for the admin (optional)"
                style={{ minHeight: 88, borderColor: '#CBD5E1', borderWidth: 1, borderRadius: 10, padding: 12, textAlignVertical: 'top' }} />
              <View style={[styles.soldModalHeader, { marginTop: 16 }]}>
                <TouchableOpacity disabled={reportBusy} onPress={() => setReportVisible(false)}>
                  <Text style={{ padding: 10 }}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity disabled={!reason || reportBusy} onPress={submitReport}
                  style={{ backgroundColor: '#2563EB', borderRadius: 10, padding: 12, opacity: reason ? 1 : 0.5 }}>
                  <Text style={styles.chatBtnText}>{reportBusy ? 'Submitting...' : 'Submit Report'}</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <WriteReviewModal
        visible={isReviewModalVisible}
        onClose={() => setIsReviewModalVisible(false)}
        productId={product.numericId || product.id}
        providerName={providerDetails.name}
        onSuccess={() => {
          setCanReview(false);
          setHasReviewed(true);
          loadProductAndEligibility();
        }}
      />
      <Modal
        visible={isBuyerPickerVisible}
        transparent
        animationType="fade"
        onRequestClose={() => !isMarkingSold && setIsBuyerPickerVisible(false)}
      >
        <View style={styles.soldModalOverlay}>
          <View style={styles.soldModalCard}>
            <View style={styles.soldModalHeader}>
              <Text style={styles.soldModalTitle}>Who bought this item?</Text>
              <TouchableOpacity
                onPress={() => !isMarkingSold && setIsBuyerPickerVisible(false)}
                disabled={isMarkingSold}
                accessibilityRole="button"
                accessibilityLabel="Close buyer selection"
              >
                <Ionicons name="close" size={22} color="#64748B" />
              </TouchableOpacity>
            </View>
            <Text style={styles.soldModalSubtitle}>
              Search people who chatted about this listing, then select the actual buyer.
            </Text>

            {isLoadingBuyers ? (
              <ActivityIndicator size="small" color="#2563EB" style={{ marginVertical: 20 }} />
            ) : (
              <>
                {buyerCandidates.length > 0 && (
                  <TextInput
                    accessibilityLabel="Search listing chat participants"
                    placeholder="Search by name or email"
                    placeholderTextColor="#94A3B8"
                    value={buyerSearchQuery}
                    onChangeText={setBuyerSearchQuery}
                    autoCapitalize="none"
                    style={styles.soldBuyerSearch}
                  />
                )}
                <FlatList
                  data={filteredBuyerCandidates}
                  keyExtractor={(item) => String(item.id)}
                  style={styles.soldBuyerList}
                  ListEmptyComponent={
                    <Text style={styles.soldEmptyText}>
                      {buyerCandidates.length
                        ? 'No chat participants match your search.'
                        : 'No one has chatted about this listing yet.'}
                    </Text>
                  }
                  renderItem={({ item }) => (
                    <TouchableOpacity
                      style={styles.soldBuyerRow}
                      onPress={() => handleMarkAsSold(item.id)}
                      disabled={isMarkingSold}
                    >
                      <View style={styles.soldBuyerAvatar}>
                        <Text style={styles.soldBuyerAvatarText}>
                          {item.name?.charAt(0)?.toUpperCase() || 'B'}
                        </Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.soldBuyerName}>{item.name || 'Buyer'}</Text>
                        <Text style={styles.soldBuyerDetail} numberOfLines={1}>
                          {item.email}
                        </Text>
                      </View>
                      <Ionicons name="chevron-forward" size={18} color="#94A3B8" />
                    </TouchableOpacity>
                  )}
                />
              </>
            )}

            <TouchableOpacity
              style={styles.soldSkipButton}
              onPress={() => handleMarkAsSold()}
              disabled={isMarkingSold}
            >
              <Text style={styles.soldSkipText}>
                {isMarkingSold ? 'Updating...' : 'Mark Sold Without Selecting Buyer'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
      <BottomNav activeTab="marketplace" />

    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  messageContainer: {
    flex: 1,
  },
  
  // --- IMAGE CAROUSEL STYLES ---
  imageSection: {
    width: '100%',
    height: 400,
    position: 'relative',
    backgroundColor: '#E2E8F0',
  },

  productImage: {
    width: width,
    height: 400,
  },

  gradientOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 120,
    paddingTop: 15,
    zIndex: 10,
  },

  overlayHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 15,
  },

  rightIcons: {
    flexDirection: 'row',
    gap: 12,
  },

  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    alignItems: 'center',
    justifyContent: 'center',
  },

  counterBadge: {
    position: 'absolute',
    bottom: 20,
    right: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },

  counterText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#0F172A',
  },

  paginationDots: {
    position: 'absolute',
    bottom: 20,
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
  },

  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255, 255, 255, 0.5)',
    marginHorizontal: 4,
  },

  activeDot: {
    backgroundColor: '#FFFFFF',
    width: 8,
    height: 8,
    borderRadius: 4,
  },

  // --- DETAILS STYLES ---
  detailsContainer: {
    padding: 20,
  },

  titleRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 12,
    marginBottom: 8,
  },

  productId: {
    fontSize: 14,
    fontWeight: '600',
    color: '#64748B',
  },

  title: {
    flex: 1,
    fontSize: 20,
    fontWeight: 'bold',
    color: '#0F172A',
  },

  price: {
    fontSize: 24,
    fontWeight: '800',
    color: '#2563EB',
    marginBottom: 16,
  },

  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },

  conditionBadge: {
    borderWidth: 1,
    borderColor: '#CBD5E1',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    marginRight: 8,
  },

  conditionText: {
    fontSize: 12,
    color: '#475569',
    fontWeight: '500',
  },

  categoryBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    marginRight: 12,
  },

  categoryText: {
    fontSize: 12,
    color: '#475569',
    fontWeight: '500',
  },

  timeAgo: {
    fontSize: 12,
    color: '#64748B',
  },

  divider: {
    height: 1,
    backgroundColor: '#E2E8F0',
    marginVertical: 14,
  },

  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 12,
  },

  description: {
    fontSize: 14,
    lineHeight: 22,
    color: '#475569',
  },

  readMore: {
    fontSize: 14,
    fontWeight: '600',
    color: '#2563EB',
    marginTop: 8,
  },

  // --- DETAILS TABLE STYLES ---
  detailsTable: {
    marginTop: 4,
  },

  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
  },

  detailLabel: {
    fontSize: 15,
    color: '#64748B',
    fontWeight: '400',
  },

  detailValue: {
    fontSize: 15,
    fontWeight: '600',
    color: '#0F172A',
  },

  detailRowDivider: {
    height: 1,
    backgroundColor: '#F1F5F9',
  },

  // --- LOCATION STYLES ---
  mapContainer: {
    width: '100%',
    height: 180,
    borderRadius: 12,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: '#E2E8F0',
    marginTop: 4,
    marginBottom: 12,
  },

  mapImage: {
    width: '100%',
    height: '100%',
  },

  mapPinContainer: {
    position: 'absolute',
    top: '50%',
    left: '50%',
    marginLeft: -20,
    marginTop: -34,
    alignItems: 'center',
    justifyContent: 'center',
  },

  mapPinDot: {
    position: 'absolute',
    top: 11,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#0F172A',
  },

  mapBadgeButton: {
    position: 'absolute',
    bottom: 12,
    right: 12,
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 3,
    gap: 6,
  },

  mapBadgeText: {
    color: '#2563EB',
    fontSize: 13,
    fontWeight: '600',
  },

  locationFooterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 2,
    marginBottom: 6,
  },

  locationAddressText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#0F172A',
  },

  viewOnMapLink: {
    fontSize: 14,
    fontWeight: '600',
    color: '#2563EB',
  },

  // --- REVIEWS SECTION STYLES ---
  reviewsSectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },

  reviewsTitleRow: {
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

  // --- PROVIDER CARD STYLES ---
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

  // --- SIMILAR PRODUCTS STYLES ---
  similarSectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
    marginTop: 20,
    marginBottom: 14,
  },

  similarScrollView: {
    marginHorizontal: -20,
    paddingHorizontal: 20,
  },

  similarScrollContainer: {
    paddingRight: 10,
    paddingBottom: 4,
  },

  similarCard: {
    width: 175,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    overflow: 'hidden',
    marginRight: 14,
  },

  similarImageContainer: {
    width: '100%',
    height: 135,
    position: 'relative',
    backgroundColor: '#E2E8F0',
  },

  similarImage: {
    width: '100%',
    height: '100%',
  },

  similarConditionBadge: {
    position: 'absolute',
    top: 8,
    left: 8,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },

  similarConditionText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#0F172A',
  },

  similarHeartButton: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: '#FFFFFF',
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },

  similarInfoContainer: {
    padding: 12,
  },

  similarTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: '#0F172A',
    marginBottom: 6,
    minHeight: 40,
    lineHeight: 20,
  },

  similarPrice: {
    fontSize: 16,
    fontWeight: '700',
    color: '#2563EB',
    marginBottom: 8,
  },

  similarLocationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },

  similarLocationText: {
    fontSize: 12,
    color: '#64748B',
    flex: 1,
  },

  similarProviderBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 10,
    gap: 4,
  },

  bgPurple: {
    backgroundColor: '#8B5CF6',
  },

  bgTeal: {
    backgroundColor: '#06B6D4',
  },

  // --- BOTTOM ACTION BAR STYLES ---
  bottomBar: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 20,
    paddingTop: 15,
    paddingBottom: 15,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    gap: 12,
  },

  chatBtn: {
    flex: 1,
    backgroundColor: '#2563EB',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 50,
    borderRadius: 10,
  },
  ownerActionBtn: {
    flex: 1,
    backgroundColor: '#2563EB',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 50,
    borderRadius: 10,
    gap: 8,
  },
  ownerActionBtnDisabled: {
    backgroundColor: '#64748B',
  },

  chatBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: 'bold',
  },
  
  reportBtn: {
    width: 50,
    height: 50,
    borderWidth: 1,
    borderColor: '#2563EB',
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  soldModalOverlay: {
    flex: 1,
    justifyContent: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    padding: 22,
  },
  soldModalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 18,
  },
  soldModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  soldModalTitle: {
    color: '#0F172A',
    fontSize: 18,
    fontWeight: '700',
  },
  soldModalSubtitle: {
    color: '#64748B',
    fontSize: 13,
    lineHeight: 19,
    marginTop: 8,
    marginBottom: 10,
  },
  soldBuyerList: {
    maxHeight: 260,
  },
  soldBuyerSearch: {
    height: 44,
    marginBottom: 8,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    color: '#0F172A',
  },
  soldEmptyText: {
    color: '#64748B',
    fontSize: 13,
    textAlign: 'center',
    paddingVertical: 22,
  },
  soldBuyerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    gap: 10,
  },
  soldBuyerAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#DBEAFE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  soldBuyerAvatarText: {
    color: '#1D4ED8',
    fontSize: 16,
    fontWeight: '700',
  },
  soldBuyerName: {
    color: '#0F172A',
    fontSize: 14,
    fontWeight: '600',
  },
  soldBuyerDetail: {
    color: '#64748B',
    fontSize: 12,
    marginTop: 2,
  },
  soldSkipButton: {
    alignItems: 'center',
    paddingTop: 15,
    marginTop: 5,
  },
  soldSkipText: {
    color: '#2563EB',
    fontSize: 13,
    fontWeight: '600',
  },
});