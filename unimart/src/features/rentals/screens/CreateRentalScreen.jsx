import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ScrollView,
  Alert,
  Platform,
  KeyboardAvoidingView,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useRentalDraft } from '../context/RentalDraftContext';
import { formatVehicleType } from '../components/RentalCard';
import { formatCoordinate, toPickerCoordinate } from '../components/LocationPickerMap';
import AssetListEditor from '../components/AssetListEditor';
import { findAssetListProblem, toAssetRequestList } from '../utils/rentalAssets';
import {
  createRental,
  getCurrentProviderId,
  getRentalById,
  getRentalCategories,
  getRentalErrorMessage,
  updateRental,
} from '../services/rentalService';

// Backend VehicleType enum values
const VEHICLE_TYPES = ['MOTORCYCLE', 'CAR', 'THREE_WHEELER', 'BICYCLE'];

// Backend EquipmentType enum values
const EQUIPMENT_TYPES = ['CAMPING', 'SPORTS', 'EVENT', 'ACADEMIC', 'OTHER'];

// The listing kind each seeded rental category holds (categories have no item type of their own).
// The backend checks the same pairs, so a vehicle can never be listed under the equipment category.
const ITEM_TYPE_BY_CATEGORY_SLUG = { vehicles: 'VEHICLE', equipment: 'EQUIPMENT' };

/**
 * Item type a category's listings use
 * @param {{ slug?: string }|undefined} category
 * @returns {'VEHICLE'|'EQUIPMENT'|null} null when the category is not tied to one item type
 */
function itemTypeForCategory(category) {
  return ITEM_TYPE_BY_CATEGORY_SLUG[category?.slug] ?? null;
}

// Backend RentalPeriod enum values
const RENTAL_PERIODS = [
  { value: 'HOURLY', label: 'Per hour' },
  { value: 'DAILY', label: 'Per day' },
  { value: 'WEEKLY', label: 'Per week' },
  { value: 'MONTHLY', label: 'Per month' },
];

const CONDITIONS = ['Excellent', 'Good', 'Fair'];

// Same limits as the backend columns: title VarChar(200), make_model VarChar(150), rental_price Decimal(10, 2)
const TITLE_MAX_LENGTH = 200;
const MAKE_MODEL_MAX_LENGTH = 150;
const DESCRIPTION_MAX_LENGTH = 1000;
// Same limit as the backend's pickup_location_name VarChar(255) column
const PICKUP_NAME_MAX_LENGTH = 255;
const PRICE_PATTERN = /^\d{0,8}(\.\d{0,2})?$/;

// Chip row for picking one value from a fixed list
function OptionChips({ options, selected, onSelect, accessibilityLabel }) {
  return (
    <View style={styles.chipRow} accessibilityLabel={accessibilityLabel}>
      {options.map((option) => {
        const isSelected = option.value === selected;
        return (
          <TouchableOpacity
            key={option.value}
            style={[styles.chip, isSelected && styles.chipActive]}
            onPress={() => onSelect(option.value)}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityState={{ selected: isSelected }}
          >
            <Text style={[styles.chipText, isSelected && styles.chipTextActive]}>{option.label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const VEHICLE_TYPE_OPTIONS = VEHICLE_TYPES.map((value) => ({ value, label: formatVehicleType(value) }));
const EQUIPMENT_TYPE_OPTIONS = EQUIPMENT_TYPES.map((value) => ({ value, label: formatVehicleType(value) }));
const CONDITION_OPTIONS = CONDITIONS.map((value) => ({ value, label: value }));

// Category chosen for a new listing when the provider has not picked one (the seeded rental category for vehicles)
const DEFAULT_CATEGORY_SLUG = 'vehicles';

// Draft text for a value that may be missing
const asText = (value) => (typeof value === 'string' ? value : '');

// Draft values for an existing listing (GET /api/rentals/:id shape)
function draftFromRental(rental) {
  const details = rental.vehicle ?? rental.equipment ?? null;
  const price = Number(rental.rentalPrice);
  return {
    title: asText(rental.title),
    description: asText(rental.description),
    condition: asText(rental.condition),
    rentalPrice: Number.isFinite(price) && price > 0 ? String(price) : '',
    rentalPeriod: rental.rentalPeriod || 'DAILY',
    categoryId: Number.isInteger(rental.category?.id) ? rental.category.id : null,
    vehicleType: asText(rental.vehicle?.vehicleType),
    makeModel: asText(rental.vehicle?.makeModel),
    equipmentType: asText(rental.equipment?.equipmentType),
    specifications: asText(details?.specifications),
    pickupLocation: null,
    assets: [],
  };
}

/**
 * Form for a provider to list a rental vehicle or piece of equipment (the kind follows the chosen category), or (mode "edit") to change an existing listing's information
 * Values live in RentalDraftContext, so they are kept while the pickup location screen is open.
 * Create: POST /api/rentals with the listing, its pickup location and its physical assets.
 * Edit: PATCH /api/rentals/:id with only the changed listing fields; the pickup location and assets have their own
 * screens (PATCH /api/rentals/:id/location, /api/rentals/:id/assets), so they are not shown here.
 * @param {object} props
 * @param {'create'|'edit'} [props.mode='create']
 * @param {number|null} [props.rentalId] - the listing to edit (edit mode)
 */
export default function CreateRentalScreen({ mode = 'create', rentalId = null }) {
  const router = useRouter();
  const { draft, updateDraft, resetDraft } = useRentalDraft();
  const isEdit = mode === 'edit';

  // The draft belongs to this visit to the form: leaving the form starts the next listing empty
  useEffect(() => resetDraft, [resetDraft]);

  // After a publish attempt with asset problems, every asset card shows its errors (even ones not visited yet)
  const [showAssetErrors, setShowAssetErrors] = useState(false);

  // True while the listing is being sent; the ref blocks a second tap before React re-renders
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submittingRef = useRef(false);

  // Rental categories from the backend (the listing must use one)
  const [categories, setCategories] = useState([]);
  const [categoriesLoading, setCategoriesLoading] = useState(true);
  const [categoriesError, setCategoriesError] = useState(null);
  // Latest draft for callbacks that run after a request finishes (updated after each render, never read while rendering)
  const draftRef = useRef(draft);
  useEffect(() => {
    draftRef.current = draft;
  });

  // Edit mode: the listing as loaded, the values it started with (to send only changes) and the load state
  const [editRental, setEditRental] = useState(null);
  const [editLoading, setEditLoading] = useState(isEdit && rentalId !== null);
  const [editError, setEditError] = useState(
    isEdit && rentalId === null ? 'This link does not point to a rental listing.' : null
  );
  const originalDraftRef = useRef(null);
  // An existing description may be longer than the usual limit; it is never cut short
  const [descriptionLimit, setDescriptionLimit] = useState(DESCRIPTION_MAX_LENGTH);
  // Ignores a response that arrives after the screen is gone or a newer request started
  const requestIdRef = useRef(0);

  // Requests return { value } or { error } and never throw; the apply* callbacks then update the screen.
  // Keeping them apart means the first load only changes state once a request has finished.
  const requestCategories = useCallback(() => {
    const requestId = ++requestIdRef.current;
    return getRentalCategories().then(
      (list) => ({ requestId, list }),
      (error) => ({ requestId, error })
    );
  }, []);

  const applyCategories = useCallback(
    ({ requestId, list, error }) => {
      // A newer request, or the form closing, makes this result outdated
      if (requestId !== requestIdRef.current) return;
      setCategoriesLoading(false);
      if (error) {
        setCategoriesError(getRentalErrorMessage(error, 'Could not load rental categories.'));
        return;
      }
      setCategories(list);
      setCategoriesError(null);
      // A new listing starts in the vehicles category when it exists, or in the only category this form can list
      if (!isEdit && draftRef.current.categoryId === null) {
        const listable = list.filter((category) => itemTypeForCategory(category) !== null);
        const preferred =
          listable.find((category) => category.slug === DEFAULT_CATEGORY_SLUG) ?? (listable.length === 1 ? listable[0] : null);
        if (preferred) {
          updateDraft({ categoryId: preferred.id });
        }
      }
    },
    [isEdit, updateDraft]
  );

  const retryCategories = () => {
    setCategoriesLoading(true);
    setCategoriesError(null);
    requestCategories().then(applyCategories);
  };

  // Edit mode: the listing and the logged-in provider, to fill the form and check ownership
  const requestListing = useCallback(
    () =>
      Promise.all([getRentalById(rentalId), getCurrentProviderId()]).then(
        ([rental, providerId]) => ({ rental, providerId }),
        (error) => ({ error })
      ),
    [rentalId]
  );

  const applyListing = useCallback(
    ({ rental, providerId, error }) => {
      setEditLoading(false);
      if (error) {
        setEditError(getRentalErrorMessage(error, 'Could not load this listing. Please try again.'));
        return;
      }
      if (providerId === null || rental.provider?.id !== providerId) {
        setEditError('You can only edit your own rental listings.');
        return;
      }
      const values = draftFromRental(rental);
      originalDraftRef.current = values;
      updateDraft(values);
      setDescriptionLimit(Math.max(DESCRIPTION_MAX_LENGTH, values.description.length));
      setEditError(null);
      setEditRental(rental);
    },
    [updateDraft]
  );

  const retryListing = () => {
    setEditLoading(true);
    setEditError(null);
    requestListing().then(applyListing);
  };

  useEffect(() => {
    let active = true;
    requestCategories().then(applyCategories);
    if (isEdit && rentalId !== null) {
      requestListing().then((result) => {
        if (active) applyListing(result);
      });
    }
    return () => {
      // Responses that arrive after the form closes are ignored
      active = false;
      requestIdRef.current += 1;
    };
  }, [applyCategories, applyListing, isEdit, rentalId, requestCategories, requestListing]);

  // A new listing's kind follows its category (vehicles or equipment); an existing listing keeps its own,
  // because the backend does not let the item type change
  const selectedCategory = categories.find((category) => category.id === draft.categoryId);
  const itemType = isEdit ? editRental?.itemType : itemTypeForCategory(selectedCategory);
  const showVehicleFields = itemType === 'VEHICLE';
  const showEquipmentFields = itemType === 'EQUIPMENT';
  const showSpecifications = showVehicleFields || showEquipmentFields;
  const itemNoun = showEquipmentFields ? 'equipment' : 'vehicle';

  // Only a valid confirmed location counts as selected
  const pickupCoordinate = toPickerCoordinate(draft.pickupLocation?.latitude, draft.pickupLocation?.longitude);
  const pickupName =
    typeof draft.pickupLocation?.pickupLocationName === 'string' ? draft.pickupLocation.pickupLocationName.trim() : '';
  // A vehicle's pickup point is chosen on the map; equipment keeps only a place name (the backend stores no
  // coordinates for equipment), so it is typed in and needs no map
  const hasPickupLocation = pickupName !== '' && (showEquipmentFields || pickupCoordinate !== null);

  // An existing listing may use a condition outside the usual three; keep it selectable
  const conditionOptions =
    draft.condition && !CONDITIONS.includes(draft.condition)
      ? [...CONDITION_OPTIONS, { value: draft.condition, label: draft.condition }]
      : CONDITION_OPTIONS;
  // Only categories that fit the listing: a new listing needs one with a known kind, and an existing listing
  // may only move to a category of its own kind (or one not tied to a kind). Its current category always stays
  // visible, even if an older listing was saved under a mismatched one.
  const categoryOptions = categories
    .filter((category) => {
      const categoryItemType = itemTypeForCategory(category);
      if (!isEdit) return categoryItemType !== null;
      return categoryItemType === null || categoryItemType === itemType || category.id === editRental?.category?.id;
    })
    .map((category) => ({ value: category.id, label: category.name }));

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/rentals');
    }
  };

  const handlePriceChange = (text) => {
    // Ignore keystrokes that would make an invalid price (letters, a second dot, more than 2 decimals)
    if (PRICE_PATTERN.test(text)) {
      updateDraft({ rentalPrice: text });
    }
  };

  const openPickupLocation = () => {
    router.push('/rentalPickupLocation');
  };

  // Equipment pickup name, typed in directly; any coordinate already in the draft is kept (it is not sent)
  const handlePickupNameChange = (pickupLocationName) => {
    updateDraft({ pickupLocation: { ...draft.pickupLocation, pickupLocationName } });
  };

  // First problem with the form, or null; shown in an alert before anything is sent
  const findFormProblem = () => {
    if (!draft.title.trim()) return ['Required Field', 'Please enter a Listing Title.'];
    if (!draft.categoryId) {
      return ['Required Field', categoriesError ? 'Rental categories could not be loaded. Tap Retry under Category.' : 'Please select a Category.'];
    }
    if (showVehicleFields && !draft.vehicleType) return ['Required Field', 'Please select a Vehicle Type.'];
    if (showVehicleFields && !draft.makeModel.trim()) return ['Required Field', 'Please enter the Make & Model.'];
    if (showEquipmentFields && !draft.equipmentType) return ['Required Field', 'Please select an Equipment Type.'];
    // A new listing must be in a category this form can list (guards against a category without a known kind)
    if (!isEdit && !itemType) return ['Required Field', 'Please select a Category.'];
    if (!draft.description.trim()) return ['Required Field', 'Please provide a Description.'];
    if (!draft.condition) return ['Required Field', `Please select the Condition of your ${itemNoun}.`];
    const price = Number(draft.rentalPrice);
    if (draft.rentalPrice === '' || !Number.isFinite(price) || price <= 0) {
      return ['Invalid Price', 'Please enter a valid rental price in LKR.'];
    }
    if (!isEdit && !hasPickupLocation) {
      return [
        'Required Field',
        showEquipmentFields ? 'Please enter the Pickup Location name.' : 'Please select the Pickup Location on the map.',
      ];
    }
    return null;
  };

  // Every listing field of the form, in the shape the backend expects
  const buildListingFields = () => ({
    title: draft.title.trim(),
    description: draft.description.trim(),
    condition: draft.condition,
    rentalPrice: Number(draft.rentalPrice),
    rentalPeriod: draft.rentalPeriod,
    categoryId: draft.categoryId,
  });

  // PATCH body with only what changed since the listing was loaded, or null when nothing changed
  const buildChanges = () => {
    const original = originalDraftRef.current;
    const current = buildListingFields();
    const before = {
      title: original.title.trim(),
      description: original.description.trim(),
      condition: original.condition,
      rentalPrice: Number(original.rentalPrice),
      rentalPeriod: original.rentalPeriod,
      categoryId: original.categoryId,
    };
    const changes = {};
    Object.keys(current).forEach((field) => {
      if (current[field] !== before[field]) changes[field] = current[field];
    });

    const details = {};
    if (showVehicleFields) {
      if (draft.vehicleType !== original.vehicleType) details.vehicleType = draft.vehicleType;
      if (draft.makeModel.trim() !== original.makeModel.trim()) details.makeModel = draft.makeModel.trim();
    }
    if (showEquipmentFields && draft.equipmentType !== original.equipmentType) {
      details.equipmentType = draft.equipmentType;
    }
    if (showSpecifications && draft.specifications.trim() !== original.specifications.trim()) {
      details.specifications = draft.specifications.trim() || null;
    }
    if (Object.keys(details).length > 0) {
      changes[itemType === 'EQUIPMENT' ? 'equipment' : 'vehicle'] = details;
    }

    return Object.keys(changes).length > 0 ? changes : null;
  };

  const submit = async (send, onSuccess, failureTitle, fallback) => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setIsSubmitting(true);
    try {
      const result = await send();
      onSuccess(result);
    } catch (error) {
      Alert.alert(failureTitle, getRentalErrorMessage(error, fallback));
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handlePublish = () => {
    if (submittingRef.current) return;
    const problem = findFormProblem();
    if (problem) {
      Alert.alert(problem[0], problem[1]);
      return;
    }
    const assetProblem = findAssetListProblem(draft.assets);
    if (assetProblem) {
      const hasAssets = draft.assets.length > 0;
      // With no assets there is no card to highlight; turning errors on would flag the next card before it is typed in
      if (hasAssets) {
        setShowAssetErrors(true);
      }
      Alert.alert(hasAssets ? 'Invalid Asset' : 'Required Field', assetProblem);
      return;
    }

    const specifications = draft.specifications.trim() || null;
    // Only the details of the listing's own kind are sent; the backend rejects the other kind.
    // Equipment details keep the pickup name only (the backend stores no coordinates for equipment).
    const details =
      itemType === 'EQUIPMENT'
        ? { equipment: { equipmentType: draft.equipmentType, specifications, pickupLocationName: pickupName } }
        : {
            vehicle: {
              vehicleType: draft.vehicleType,
              makeModel: draft.makeModel.trim(),
              specifications,
              pickupLocationName: pickupName,
              latitude: pickupCoordinate.latitude,
              longitude: pickupCoordinate.longitude,
            },
          };
    const listing = {
      ...buildListingFields(),
      itemType,
      ...details,
      // Backend RentalAsset fields; trimmed for submission only (the inputs keep what was typed).
      // No status (the backend makes new assets AVAILABLE) and no temporary key.
      assets: toAssetRequestList(draft.assets),
    };

    submit(
      () => createRental(listing),
      (created) => {
        // The new listing replaces the form, so Back does not return to a form that was already sent
        router.replace({ pathname: '/rentalDetails', params: { id: String(created.id) } });
        Alert.alert('Rental Published', 'Your rental listing is now live.');
      },
      'Could Not Publish',
      'Your rental could not be published. Please try again.'
    );
  };

  const handleSaveChanges = () => {
    if (submittingRef.current || !originalDraftRef.current) return;
    const problem = findFormProblem();
    if (problem) {
      Alert.alert(problem[0], problem[1]);
      return;
    }
    const changes = buildChanges();
    if (!changes) {
      Alert.alert('No Changes', 'You have not changed anything yet.');
      return;
    }

    submit(
      () => updateRental(rentalId, changes),
      () => {
        // The details screen reloads the listing when it comes back into view
        handleBack();
        Alert.alert('Listing Updated', 'Your changes have been saved.');
      },
      'Could Not Save',
      'Your changes could not be saved. Please try again.'
    );
  };

  const headerTitle = isEdit ? 'Edit Listing' : showEquipmentFields ? 'List Equipment' : 'List a Vehicle';
  const header = (
    <View style={styles.header}>
      <TouchableOpacity
        onPress={handleBack}
        style={styles.backButton}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel="Go back"
      >
        <Ionicons name="arrow-back" size={24} color="#0F172A" />
      </TouchableOpacity>

      <Text style={styles.headerTitle}>{headerTitle}</Text>

      {/* Empty placeholder to balance the centred title */}
      <View style={styles.headerRightPlaceholder} />
    </View>
  );

  if (isEdit && (editLoading || editError || !editRental)) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <StatusBar style="dark" />
        {header}
        <View style={styles.centered}>
          {editLoading ? (
            <>
              <ActivityIndicator size="large" color="#2563EB" />
              <Text style={styles.statusText}>Loading listing...</Text>
            </>
          ) : (
            <>
              <Ionicons name="alert-circle-outline" size={44} color="#94A3B8" />
              <Text style={styles.statusTitle}>{"Couldn't open this listing"}</Text>
              <Text style={styles.statusText}>{editError || 'Please try again.'}</Text>
              <TouchableOpacity
                style={styles.retryButton}
                onPress={retryListing}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel="Try loading the listing again"
              >
                <Text style={styles.retryButtonText}>Try Again</Text>
              </TouchableOpacity>
            </>
          )}
        </View>
      </SafeAreaView>
    );
  }

  const submitLabel = isEdit ? 'Save Changes' : 'Publish Rental';

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="dark" />

      {header}

      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.keyboardAvoid}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContainer}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.fieldGroup}>
            <Text style={styles.inputLabel}>
              Listing Title <Text style={styles.requiredStar}>*</Text>
            </Text>
            <View style={styles.inputContainer}>
              <TextInput
                style={styles.textInput}
                placeholder={showEquipmentFields ? 'e.g., 4-person camping tent' : 'e.g., Honda Dio scooter for daily rent'}
                placeholderTextColor="#94A3B8"
                value={draft.title}
                onChangeText={(title) => updateDraft({ title })}
                maxLength={TITLE_MAX_LENGTH}
              />
            </View>
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.inputLabel}>
              Category <Text style={styles.requiredStar}>*</Text>
            </Text>
            {categoriesLoading ? (
              <View style={styles.inlineStatus}>
                <ActivityIndicator size="small" color="#2563EB" />
                <Text style={styles.inlineStatusText}>Loading categories...</Text>
              </View>
            ) : categoriesError ? (
              <View style={styles.inlineStatus}>
                <Text style={[styles.inlineStatusText, styles.inlineErrorText]}>{categoriesError}</Text>
                <TouchableOpacity
                  onPress={retryCategories}
                  activeOpacity={0.7}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="Retry loading categories"
                >
                  <Text style={styles.inlineRetryText}>Retry</Text>
                </TouchableOpacity>
              </View>
            ) : categoryOptions.length === 0 ? (
              <Text style={[styles.inlineStatusText, styles.inlineErrorText]}>No rental categories are available yet.</Text>
            ) : (
              <OptionChips
                options={categoryOptions}
                selected={draft.categoryId}
                onSelect={(categoryId) => updateDraft({ categoryId })}
                accessibilityLabel="Category"
              />
            )}
          </View>

          {showVehicleFields ? (
            <View style={styles.fieldGroup}>
              <Text style={styles.inputLabel}>
                Vehicle Type <Text style={styles.requiredStar}>*</Text>
              </Text>
              <OptionChips
                options={VEHICLE_TYPE_OPTIONS}
                selected={draft.vehicleType}
                onSelect={(vehicleType) => updateDraft({ vehicleType })}
                accessibilityLabel="Vehicle type"
              />
            </View>
          ) : null}

          {showEquipmentFields ? (
            <View style={styles.fieldGroup}>
              <Text style={styles.inputLabel}>
                Equipment Type <Text style={styles.requiredStar}>*</Text>
              </Text>
              <OptionChips
                options={EQUIPMENT_TYPE_OPTIONS}
                selected={draft.equipmentType}
                onSelect={(equipmentType) => updateDraft({ equipmentType })}
                accessibilityLabel="Equipment type"
              />
            </View>
          ) : null}

          {showVehicleFields ? (
            <View style={styles.fieldGroup}>
              <Text style={styles.inputLabel}>
                Make &amp; Model <Text style={styles.requiredStar}>*</Text>
              </Text>
              <View style={styles.inputContainer}>
                <TextInput
                  style={styles.textInput}
                  placeholder="e.g., Honda Dio 110cc"
                  placeholderTextColor="#94A3B8"
                  value={draft.makeModel}
                  onChangeText={(makeModel) => updateDraft({ makeModel })}
                  maxLength={MAKE_MODEL_MAX_LENGTH}
                />
              </View>
            </View>
          ) : null}

          <View style={styles.fieldGroup}>
            <Text style={styles.inputLabel}>
              Description <Text style={styles.requiredStar}>*</Text>
            </Text>
            <View style={[styles.inputContainer, styles.textAreaContainer]}>
              <TextInput
                style={styles.textArea}
                placeholder={
                  showEquipmentFields
                    ? "Describe the equipment... (rules, what's included, e.g. pegs and carry bag)"
                    : "Describe the vehicle... (rules, what's included, e.g. helmet)"
                }
                placeholderTextColor="#94A3B8"
                value={draft.description}
                onChangeText={(description) => updateDraft({ description })}
                multiline
                numberOfLines={4}
                // An existing listing may already have a longer description; never cut it short
                maxLength={descriptionLimit}
                textAlignVertical="top"
              />
            </View>
            <Text style={styles.charCounter}>
              {draft.description.length}/{descriptionLimit}
            </Text>
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.inputLabel}>
              Condition <Text style={styles.requiredStar}>*</Text>
            </Text>
            <OptionChips
              options={conditionOptions}
              selected={draft.condition}
              onSelect={(condition) => updateDraft({ condition })}
              accessibilityLabel="Condition"
            />
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.inputLabel}>
              Rental Price <Text style={styles.requiredStar}>*</Text>
            </Text>
            <View style={styles.priceInputContainer}>
              <View style={styles.currencyBadge}>
                <Text style={styles.currencyBadgeText}>LKR</Text>
              </View>
              <TextInput
                style={styles.priceInput}
                placeholder="0"
                placeholderTextColor="#94A3B8"
                keyboardType="decimal-pad"
                value={draft.rentalPrice}
                onChangeText={handlePriceChange}
                accessibilityLabel="Rental price in LKR"
              />
            </View>
            <View style={styles.periodChips}>
              <OptionChips
                options={RENTAL_PERIODS}
                selected={draft.rentalPeriod}
                onSelect={(rentalPeriod) => updateDraft({ rentalPeriod })}
                accessibilityLabel="Rental period"
              />
            </View>
          </View>

          {!isEdit ? (
            <View style={styles.fieldGroup}>
              <Text style={styles.inputLabel}>
                Pickup Location <Text style={styles.requiredStar}>*</Text>
              </Text>

              {showEquipmentFields ? (
                <>
                  <View style={styles.inputContainer}>
                    <TextInput
                      style={styles.textInput}
                      placeholder="e.g., Hostel B gate"
                      placeholderTextColor="#94A3B8"
                      value={draft.pickupLocation?.pickupLocationName ?? ''}
                      onChangeText={handlePickupNameChange}
                      maxLength={PICKUP_NAME_MAX_LENGTH}
                      autoCapitalize="words"
                      accessibilityLabel="Pickup location name"
                    />
                  </View>
                  <Text style={styles.fieldHint}>Where renters collect the equipment.</Text>
                </>
              ) : hasPickupLocation ? (
                <View style={styles.locationCard}>
                  <View style={styles.locationIconWrap}>
                    <Ionicons name="location-sharp" size={20} color="#2563EB" />
                  </View>
                  <View style={styles.locationTextWrap}>
                    <Text style={styles.locationName} numberOfLines={2}>
                      {pickupName}
                    </Text>
                    <Text style={styles.locationCoordinates}>{formatCoordinate(pickupCoordinate)}</Text>
                  </View>
                  <TouchableOpacity
                    style={styles.changeLocationBtn}
                    onPress={openPickupLocation}
                    activeOpacity={0.7}
                    accessibilityRole="button"
                    accessibilityLabel="Change pickup location"
                  >
                    <Text style={styles.changeLocationText}>Change</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <TouchableOpacity
                  style={styles.selectLocationBtn}
                  onPress={openPickupLocation}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel="Select pickup location"
                >
                  <Ionicons name="map-outline" size={20} color="#2563EB" style={styles.selectLocationIcon} />
                  <Text style={styles.selectLocationText}>Select Pickup Location</Text>
                </TouchableOpacity>
              )}
            </View>
          ) : null}

          {showSpecifications ? (
            <View style={styles.fieldGroup}>
              <Text style={styles.inputLabel}>
                Specifications <Text style={styles.optionalTag}>(optional)</Text>
              </Text>
              <View style={[styles.inputContainer, styles.textAreaContainer]}>
                <TextInput
                  style={styles.textArea}
                  placeholder={showEquipmentFields ? 'e.g., sleeps 4, waterproof, 3.2 kg' : 'e.g., 110cc, automatic, fuel not included'}
                  placeholderTextColor="#94A3B8"
                  value={draft.specifications}
                  onChangeText={(specifications) => updateDraft({ specifications })}
                  multiline
                  numberOfLines={3}
                  textAlignVertical="top"
                />
              </View>
            </View>
          ) : null}

          {!isEdit ? <AssetListEditor showAllErrors={showAssetErrors} style={styles.fieldGroup} /> : null}
        </ScrollView>
      </KeyboardAvoidingView>

      <View style={styles.bottomBar}>
        <TouchableOpacity
          style={[styles.publishBtn, isSubmitting && styles.publishBtnBusy]}
          onPress={isEdit ? handleSaveChanges : handlePublish}
          disabled={isSubmitting}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityState={{ disabled: isSubmitting, busy: isSubmitting }}
          accessibilityLabel={isSubmitting ? (isEdit ? 'Saving changes' : 'Publishing rental') : submitLabel}
        >
          {isSubmitting ? (
            <View style={styles.busyRow}>
              <ActivityIndicator size="small" color="#FFFFFF" />
              <Text style={[styles.publishBtnText, styles.busyText]}>{isEdit ? 'Saving...' : 'Publishing...'}</Text>
            </View>
          ) : (
            <Text style={styles.publishBtnText}>{submitLabel}</Text>
          )}
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  header: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  backButton: {
    padding: 6,
    marginLeft: -6,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
  },
  headerRightPlaceholder: {
    width: 36,
  },
  keyboardAvoid: {
    flex: 1,
  },
  scrollContainer: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 40,
  },
  fieldGroup: {
    marginBottom: 18,
  },
  inputLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#0F172A',
    marginBottom: 8,
  },
  requiredStar: {
    color: '#EF4444',
  },
  optionalTag: {
    fontSize: 12,
    fontWeight: '400',
    color: '#94A3B8',
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    minHeight: 48,
  },
  textInput: {
    flex: 1,
    fontSize: 15,
    color: '#0F172A',
    paddingVertical: 10,
  },
  textAreaContainer: {
    minHeight: 115,
    alignItems: 'flex-start',
    paddingVertical: 10,
  },
  textArea: {
    flex: 1,
    fontSize: 15,
    color: '#0F172A',
    width: '100%',
    minHeight: 95,
  },
  charCounter: {
    fontSize: 12,
    color: '#94A3B8',
    textAlign: 'right',
    marginTop: 4,
  },
  fieldHint: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 4,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  chipActive: {
    backgroundColor: '#EFF6FF',
    borderColor: '#2563EB',
  },
  chipText: {
    fontSize: 13,
    color: '#64748B',
    fontWeight: '500',
  },
  chipTextActive: {
    color: '#2563EB',
    fontWeight: '600',
  },
  priceInputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
  },
  currencyBadge: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 16,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRightWidth: 1,
    borderColor: '#E2E8F0',
  },
  currencyBadgeText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
  },
  priceInput: {
    flex: 1,
    fontSize: 16,
    fontWeight: '600',
    color: '#0F172A',
    paddingHorizontal: 14,
    height: 48,
  },
  periodChips: {
    marginTop: 10,
  },
  selectLocationBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 52,
    borderRadius: 10,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#93C5FD',
    backgroundColor: '#F8FAFC',
  },
  selectLocationIcon: {
    marginRight: 8,
  },
  selectLocationText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#2563EB',
  },
  locationCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  locationIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  locationTextWrap: {
    flex: 1,
  },
  locationName: {
    fontSize: 14,
    fontWeight: '600',
    color: '#0F172A',
  },
  locationCoordinates: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  changeLocationBtn: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    marginLeft: 8,
  },
  changeLocationText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#2563EB',
  },
  bottomBar: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -3 },
    shadowOpacity: 0.05,
    shadowRadius: 5,
    elevation: 8,
  },
  publishBtn: {
    flex: 1,
    backgroundColor: '#2563EB',
    borderRadius: 8,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  publishBtnBusy: {
    backgroundColor: '#60A5FA',
  },
  busyRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  busyText: {
    marginLeft: 8,
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  statusTitle: {
    marginTop: 12,
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
    textAlign: 'center',
  },
  statusText: {
    marginTop: 8,
    fontSize: 14,
    color: '#64748B',
    textAlign: 'center',
  },
  retryButton: {
    marginTop: 20,
    backgroundColor: '#2563EB',
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 32,
  },
  retryButtonText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  inlineStatus: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  inlineStatusText: {
    fontSize: 13,
    color: '#64748B',
  },
  inlineErrorText: {
    color: '#B91C1C',
  },
  inlineRetryText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#2563EB',
  },
  publishBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
});
