import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ScrollView,
  Dimensions,
  Pressable,
  TextInput,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getRentalCategories, getRentalErrorMessage } from '../services/rentalService';
import { validatePriceRange } from '../utils/rentalSearch';

const { height } = Dimensions.get('window');
// Same input rule as the create form: digits with at most 2 decimals
const PRICE_PATTERN = /^\d{0,8}(\.\d{0,2})?$/;

/**
 * Rental search filters in the same bottom sheet as the marketplace FilterModal:
 * category (from the backend's rental categories), price range and minimum provider rating.
 * Changes are kept in the sheet until "Show results"; the screen then searches once.
 * @param {object} props
 * @param {boolean} props.visible
 * @param {function} props.onClose
 * @param {function} props.onApply - called with { categoryId, minPrice, maxPrice, minRating }
 * @param {{ categoryId: number|null, minPrice: string, maxPrice: string, minRating: number }} props.currentFilters
 * @param {string|null} [props.datesLabel] - the chosen rental dates, e.g. "Dec 16 – Dec 18"; null when none
 * @param {function} [props.onChooseDates] - opens the date picker (the screen closes this sheet first)
 */
export default function RentalSearchFilterModal({ visible, onClose, onApply, currentFilters, datesLabel = null, onChooseDates }) {
  const [categoryId, setCategoryId] = useState(currentFilters.categoryId);
  const [minPrice, setMinPrice] = useState(currentFilters.minPrice);
  const [maxPrice, setMaxPrice] = useState(currentFilters.maxPrice);
  const [minRating, setMinRating] = useState(currentFilters.minRating);
  const [showErrors, setShowErrors] = useState(false);

  const [categories, setCategories] = useState([]);
  const [categoriesState, setCategoriesState] = useState({ loading: true, error: null });

  // Opening the sheet starts from the filters in use
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) {
      setCategoryId(currentFilters.categoryId);
      setMinPrice(currentFilters.minPrice);
      setMaxPrice(currentFilters.maxPrice);
      setMinRating(currentFilters.minRating);
      setShowErrors(false);
    }
  }

  // Categories are loaded once, the first time the sheet is shown
  const [categoryRequest, setCategoryRequest] = useState(0);
  const shouldLoadCategories = visible && categories.length === 0;
  useEffect(() => {
    if (!shouldLoadCategories) return undefined;
    let active = true;
    getRentalCategories().then(
      (list) => {
        if (!active) return;
        setCategories(list);
        setCategoriesState({ loading: false, error: null });
      },
      (error) => {
        if (!active) return;
        setCategoriesState({ loading: false, error: getRentalErrorMessage(error, 'Could not load categories.') });
      }
    );
    return () => {
      active = false;
    };
  }, [shouldLoadCategories, categoryRequest]);

  const retryCategories = () => {
    setCategoriesState({ loading: true, error: null });
    setCategoryRequest((n) => n + 1);
  };

  const priceError = validatePriceRange(minPrice, maxPrice);

  const handleClearAll = () => {
    setCategoryId(null);
    setMinPrice('');
    setMaxPrice('');
    setMinRating(0);
    setShowErrors(false);
  };

  const handleApply = () => {
    if (priceError) {
      setShowErrors(true);
      return;
    }
    onApply({ categoryId, minPrice, maxPrice, minRating });
    onClose();
  };

  const priceInput = (value, setValue, placeholder, label) => (
    <View style={[styles.priceBox, showErrors && priceError && styles.priceBoxInvalid]}>
      <Text style={styles.currency}>LKR</Text>
      <TextInput
        style={styles.priceInput}
        value={value}
        onChangeText={(text) => {
          if (PRICE_PATTERN.test(text)) setValue(text);
        }}
        placeholder={placeholder}
        placeholderTextColor="#94A3B8"
        keyboardType="decimal-pad"
        accessibilityLabel={label}
      />
    </View>
  );

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.overlay} onPress={onClose}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <Pressable style={styles.bottomSheet} onStartShouldSetResponder={() => true}>
            <View style={styles.dragHandle} />

            <View style={styles.header}>
              <Text style={styles.headerTitle}>Filters</Text>
              <TouchableOpacity onPress={handleClearAll} accessibilityRole="button">
                <Text style={styles.resetText}>Reset</Text>
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
              {/* 0. RENTAL DATES (picked in the date picker; applied straight away, not with "Show results") */}
              {onChooseDates ? (
                <>
                  <Text style={styles.sectionTitle}>RENTAL DATES</Text>
                  <TouchableOpacity
                    style={styles.datesRow}
                    onPress={onChooseDates}
                    accessibilityRole="button"
                    accessibilityLabel={datesLabel ? `Rental dates: ${datesLabel}. Change dates` : 'Choose rental dates'}
                  >
                    <Ionicons name="calendar-outline" size={20} color="#2563EB" />
                    <Text style={[styles.datesText, !datesLabel && styles.datesPlaceholder]} numberOfLines={1}>
                      {datesLabel || 'Any dates'}
                    </Text>
                    <Ionicons name="chevron-forward" size={18} color="#94A3B8" />
                  </TouchableOpacity>
                </>
              ) : null}

              {/* 1. CATEGORY */}
              <Text style={styles.sectionTitle}>CATEGORY</Text>
              {categoriesState.loading ? (
                <View style={styles.inlineRow}>
                  <ActivityIndicator size="small" color="#2563EB" />
                  <Text style={styles.inlineText}>Loading categories...</Text>
                </View>
              ) : categoriesState.error ? (
                <View style={styles.inlineRow}>
                  <Text style={[styles.inlineText, styles.errorText]}>{categoriesState.error}</Text>
                  <TouchableOpacity onPress={retryCategories} hitSlop={8} accessibilityRole="button">
                    <Text style={styles.retryText}>Retry</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <View style={styles.chipGrid}>
                  {categories.map((category) => {
                    const isSelected = categoryId === category.id;
                    return (
                      <TouchableOpacity
                        key={category.id}
                        style={[styles.chip, isSelected && styles.chipActive]}
                        onPress={() => setCategoryId(isSelected ? null : category.id)}
                        accessibilityRole="button"
                        accessibilityState={{ selected: isSelected }}
                      >
                        {isSelected && <Ionicons name="checkmark" size={14} color="#FFF" style={styles.chipCheck} />}
                        <Text style={[styles.chipText, isSelected && styles.chipTextActive]}>{category.name}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}

              {/* 2. PRICE RANGE */}
              <Text style={styles.sectionTitle}>PRICE RANGE</Text>
              <View style={styles.priceRow}>
                {priceInput(minPrice, setMinPrice, 'Min', 'Minimum price in LKR')}
                <Text style={styles.priceDash}>–</Text>
                {priceInput(maxPrice, setMaxPrice, 'Max', 'Maximum price in LKR')}
              </View>
              {showErrors && priceError ? (
                <Text style={[styles.inlineText, styles.errorText, styles.fieldError]} accessibilityRole="alert">
                  {priceError}
                </Text>
              ) : null}

              {/* 3. RATING */}
              <Text style={styles.sectionTitle}>PROVIDER RATING</Text>
              <View style={styles.ratingRow}>
                {[1, 2, 3, 4, 5].map((star) => (
                  <TouchableOpacity
                    key={star}
                    // Tapping the selected star again clears the rating filter
                    onPress={() => setMinRating(minRating === star ? 0 : star)}
                    accessibilityRole="button"
                    accessibilityLabel={`${star} stars and above`}
                    accessibilityState={{ selected: star === minRating }}
                  >
                    <Ionicons name="star" size={28} color={star <= minRating ? '#F59E0B' : '#E2E8F0'} style={styles.star} />
                  </TouchableOpacity>
                ))}
                <Text style={styles.ratingLabel}>{minRating > 0 ? `${minRating}★ & above` : 'Any'}</Text>
              </View>
              {minRating > 0 ? <Text style={styles.inlineText}>Providers without reviews are not shown.</Text> : null}
            </ScrollView>

            {/* Bottom Action Bar */}
            <View style={styles.bottomBar}>
              <TouchableOpacity style={styles.clearBtn} onPress={handleClearAll} accessibilityRole="button">
                <Text style={styles.clearBtnText}>Clear All</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.applyBtn} onPress={handleApply} accessibilityRole="button">
                <Text style={styles.applyBtnText}>Show results</Text>
              </TouchableOpacity>
            </View>
          </Pressable>
        </KeyboardAvoidingView>
      </Pressable>
    </Modal>
  );
}

// Same values as the marketplace FilterModal, so both filter sheets look alike
const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  bottomSheet: {
    backgroundColor: '#FFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    height: height * 0.75,
  },
  dragHandle: { width: 40, height: 4, backgroundColor: '#CBD5E1', borderRadius: 2, alignSelf: 'center', marginTop: 10 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    borderBottomWidth: 1,
    borderColor: '#F1F5F9',
  },
  headerTitle: { fontSize: 20, fontWeight: 'bold', color: '#0F172A' },
  resetText: { fontSize: 14, color: '#2563EB', fontWeight: '600' },
  scrollContent: { padding: 20, paddingBottom: 110 },
  sectionTitle: { fontSize: 12, fontWeight: '700', color: '#64748B', marginTop: 20, marginBottom: 12, letterSpacing: 0.5 },
  datesRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: '#E2E8F0' },
  datesText: { flex: 1, fontSize: 15, fontWeight: '500', color: '#0F172A' },
  datesPlaceholder: { fontWeight: '400', color: '#64748B' },
  chipGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, paddingHorizontal: 16, borderRadius: 20, borderWidth: 1, borderColor: '#E2E8F0' },
  chipActive: { backgroundColor: '#2563EB', borderColor: '#2563EB' },
  chipCheck: { marginRight: 4 },
  chipText: { fontSize: 13, color: '#475569', fontWeight: '500' },
  chipTextActive: { color: '#FFF', fontWeight: '600' },
  priceRow: { flexDirection: 'row', alignItems: 'center' },
  priceBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    height: 46,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    paddingHorizontal: 12,
  },
  priceBoxInvalid: { borderColor: '#EF4444' },
  currency: { fontSize: 13, fontWeight: '700', color: '#64748B', marginRight: 6 },
  priceInput: { flex: 1, fontSize: 15, color: '#0F172A', paddingVertical: 0 },
  priceDash: { marginHorizontal: 10, fontSize: 16, color: '#64748B' },
  ratingRow: { flexDirection: 'row', alignItems: 'center' },
  star: { marginRight: 8 },
  ratingLabel: { fontSize: 14, fontWeight: '600', color: '#0F172A', marginLeft: 8 },
  inlineRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  inlineText: { fontSize: 12, color: '#64748B', marginTop: 6 },
  fieldError: { marginTop: 8 },
  errorText: { color: '#B91C1C' },
  retryText: { fontSize: 13, fontWeight: '700', color: '#2563EB', marginTop: 6 },
  bottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    padding: 20,
    paddingBottom: 30,
    backgroundColor: '#FFF',
    borderTopWidth: 1,
    borderColor: '#F1F5F9',
    gap: 12,
  },
  clearBtn: { flex: 1, height: 50, borderRadius: 10, borderWidth: 1, borderColor: '#2563EB', alignItems: 'center', justifyContent: 'center' },
  clearBtnText: { color: '#2563EB', fontSize: 16, fontWeight: '600' },
  applyBtn: { flex: 2, height: 50, borderRadius: 10, backgroundColor: '#2563EB', alignItems: 'center', justifyContent: 'center' },
  applyBtnText: { color: '#FFF', fontSize: 16, fontWeight: 'bold' },
});
