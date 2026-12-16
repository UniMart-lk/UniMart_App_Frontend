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
  Image,
  Switch,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { File, Paths } from 'expo-file-system';
import { useRentalDraft } from '../context/RentalDraftContext';
import { formatVehicleType } from '../components/RentalCard';
import { formatCoordinate, toPickerCoordinate } from '../components/LocationPickerMap';
import AssetListEditor from '../components/AssetListEditor';
import RentalDateRangeModal from '../components/RentalDateRangeModal';
import { findAssetListProblem, toAssetRequestList } from '../utils/rentalAssets';
import {
  ADD_RENTAL_DESCRIPTION_MAX,
  MAX_RENTAL_PHOTOS,
  MONEY_PATTERN,
  availabilityFromPicker,
  buildDraftSnapshot,
  formatAvailability,
  fromDateKey,
  parseDraftSnapshot,
  parseSecurityDeposit,
  remainingPhotoSlots,
  uploadedPhotoUrls,
  validateAvailabilityRange,
} from '../utils/rentalForm';
import {
  createRental,
  getCurrentProviderId,
  getRentalById,
  getRentalCategories,
  getRentalErrorMessage,
  getRentalFormOptions,
  updateRental,
  uploadRentalPhoto,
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

// "Price per Day" label for each rental period
const PERIOD_NOUNS = { HOURLY: 'Hour', DAILY: 'Day', WEEKLY: 'Week', MONTHLY: 'Month' };

// The Add Rental form's draft, kept on this phone only (one draft at a time)
const DRAFT_FILE_NAME = 'rental-add-draft.json';
const draftFile = () => new File(Paths.document, DRAFT_FILE_NAME);

function readSavedDraft() {
  try {
    const file = draftFile();
    return file.exists ? parseDraftSnapshot(file.textSync()) : null;
  } catch {
    return null;
  }
}

function deleteSavedDraft() {
  try {
    const file = draftFile();
    if (file.exists) file.delete();
  } catch {
    // A draft that cannot be removed is replaced by the next save
  }
}

const savedOnLabel = (iso) => {
  const date = iso ? new Date(iso) : null;
  return date && !Number.isNaN(date.getTime())
    ? date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
    : null;
};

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
  const [descriptionLimit, setDescriptionLimit] = useState(isEdit ? DESCRIPTION_MAX_LENGTH : ADD_RENTAL_DESCRIPTION_MAX);

  // Add Rental only: photos (uploaded as soon as they are picked), deposit, available dates and form extras
  const [photos, setPhotos] = useState([]);
  const photoKeyRef = useRef(0);
  const [securityDeposit, setSecurityDeposit] = useState('');
  const [depositAvailable, setDepositAvailable] = useState(null);
  const [availability, setAvailability] = useState({ availableFrom: null, availableUntil: null });
  const [datePickerVisible, setDatePickerVisible] = useState(false);
  const [categoryMenuOpen, setCategoryMenuOpen] = useState(false);
  const [showInfoBanner, setShowInfoBanner] = useState(true);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Whether the server can store a security deposit yet (it needs a server update first)
  useEffect(() => {
    if (isEdit) return undefined;
    let active = true;
    getRentalFormOptions().then(
      (options) => active && setDepositAvailable(options.securityDepositAvailable),
      () => active && setDepositAvailable(false)
    );
    return () => {
      active = false;
    };
  }, [isEdit]);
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
      if (!rental.isOwner && (providerId === null || rental.provider?.id !== providerId)) {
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

  // ---------- Add Rental: photos ----------
  const updatePhoto = (key, changes) => {
    if (!mountedRef.current) return;
    setPhotos((current) => current.map((photo) => (photo.key === key ? { ...photo, ...changes } : photo)));
  };

  const uploadPhoto = (photo) => {
    updatePhoto(photo.key, { status: 'uploading', error: null });
    uploadRentalPhoto(photo.asset).then(
      (url) => updatePhoto(photo.key, { status: 'done', url, asset: null }),
      (error) => updatePhoto(photo.key, { status: 'failed', error: getRentalErrorMessage(error, 'The photo could not be uploaded.') })
    );
  };

  const removePhoto = (key) => setPhotos((current) => current.filter((photo) => photo.key !== key));

  const handleAddPhotos = async () => {
    const slots = remainingPhotoSlots(photos);
    if (slots === 0) {
      Alert.alert('Photo Limit', `You can add up to ${MAX_RENTAL_PHOTOS} photos.`);
      return;
    }
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Photos Not Allowed', 'Allow UniMart to use your photos to add pictures of your rental.');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: true,
        selectionLimit: slots,
        quality: 0.8,
        preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
      });
      if (result.canceled || !mountedRef.current) return;
      const picked = (result.assets ?? []).slice(0, slots).map((asset) => {
        photoKeyRef.current += 1;
        return { key: `photo-${photoKeyRef.current}`, uri: asset.uri, url: null, asset, status: 'uploading', error: null };
      });
      setPhotos((current) => [...current, ...picked].slice(0, MAX_RENTAL_PHOTOS));
      picked.forEach(uploadPhoto);
    } catch {
      Alert.alert('Could Not Open Photos', 'Your photos could not be opened. Please try again.');
    }
  };

  const handlePhotoPress = (photo) => {
    if (photo.status !== 'failed') return;
    Alert.alert('Photo Not Uploaded', photo.error || 'The photo could not be uploaded.', [
      { text: 'Remove', style: 'destructive', onPress: () => removePhoto(photo.key) },
      { text: 'Try Again', onPress: () => uploadPhoto(photo) },
    ]);
  };

  // ---------- Add Rental: deposit and draft ----------
  const handleDepositChange = (text) => {
    if (MONEY_PATTERN.test(text)) setSecurityDeposit(text);
  };

  const handleSaveDraft = () => {
    if (photos.some((photo) => photo.status === 'uploading')) {
      Alert.alert('Photos Uploading', 'Please wait until your photos finish uploading, then save the draft.');
      return;
    }
    try {
      const file = draftFile();
      if (!file.exists) file.create({ intermediates: true });
      file.write(JSON.stringify(buildDraftSnapshot({ draft, photos, securityDeposit, ...availability })));
      const skipped = photos.filter((photo) => photo.status === 'failed').length;
      Alert.alert(
        'Draft Saved',
        `Your rental is saved on this phone. Tap Draft at the top to continue it later.${
          skipped > 0 ? ` ${skipped} photo${skipped === 1 ? '' : 's'} that did not upload ${skipped === 1 ? 'was' : 'were'} left out.` : ''
        }`
      );
    } catch {
      Alert.alert('Could Not Save Draft', 'Your draft could not be saved on this phone. Please try again.');
    }
  };

  const applySavedDraft = (saved) => {
    updateDraft(saved.draft);
    setPhotos(
      saved.photos.map((url) => {
        photoKeyRef.current += 1;
        return { key: `photo-${photoKeyRef.current}`, uri: url, url, asset: null, status: 'done', error: null };
      })
    );
    setSecurityDeposit(saved.securityDeposit);
    setAvailability({ availableFrom: saved.availableFrom, availableUntil: saved.availableUntil });
    setShowAssetErrors(false);
  };

  const handleOpenDraft = () => {
    const saved = readSavedDraft();
    if (!saved) {
      Alert.alert('No Draft', 'You have no saved draft. Tap Save as Draft at the bottom to keep a rental for later.');
      return;
    }
    const when = savedOnLabel(saved.savedAt);
    Alert.alert(
      'Continue Draft?',
      `Replace what is on this form with your draft${saved.draft.title ? ` "${saved.draft.title}"` : ''}${when ? ` saved ${when}` : ''}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete Draft', style: 'destructive', onPress: deleteSavedDraft },
        { text: 'Continue', onPress: () => applySavedDraft(saved) },
      ]
    );
  };

  // First problem with the form, or null; shown in an alert before anything is sent
  const findFormProblem = () => {
    if (!draft.title.trim()) return ['Required Field', isEdit ? 'Please enter a Listing Title.' : 'Please enter the Rental Item Name.'];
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
    if (!isEdit) {
      const deposit = parseSecurityDeposit(securityDeposit);
      if (deposit.error) return ['Invalid Deposit', deposit.error];
      const from = fromDateKey(availability.availableFrom);
      const until = fromDateKey(availability.availableUntil);
      const datesProblem = from && until ? validateAvailabilityRange(from, until) : null;
      if (datesProblem) return ['Check Availability', datesProblem];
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
    if (photos.some((photo) => photo.status === 'uploading')) {
      Alert.alert('Photos Uploading', 'Please wait until your photos finish uploading.');
      return;
    }
    if (photos.some((photo) => photo.status === 'failed')) {
      Alert.alert('Photo Not Uploaded', 'A photo did not upload. Tap it to try again, or remove it.');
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
    const images = uploadedPhotoUrls(photos);
    if (images.length > 0) listing.images = images;
    const deposit = parseSecurityDeposit(securityDeposit).value;
    if (deposit !== null && depositAvailable) listing.securityDeposit = deposit;
    if (availability.availableFrom && availability.availableUntil) {
      listing.availableFrom = availability.availableFrom;
      listing.availableUntil = availability.availableUntil;
    }

    submit(
      () => createRental(listing),
      (created) => {
        deleteSavedDraft();
        // The new listing replaces the form, so Back does not return to a form that was already sent
        router.replace({ pathname: '/rentalDetails', params: { id: String(created.id) } });
        const notices = Array.isArray(created.notices) ? created.notices.filter((notice) => typeof notice === 'string') : [];
        Alert.alert('Rental Published', ['Your rental is now visible to all UniMart users.', ...notices].join('\n\n'));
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

  const headerTitle = isEdit ? 'Edit Listing' : 'Add Rental';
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

      {isEdit ? (
        // Empty placeholder to balance the centred title
        <View style={styles.headerRightPlaceholder} />
      ) : (
        <TouchableOpacity
          onPress={handleOpenDraft}
          style={styles.headerDraftButton}
          activeOpacity={0.7}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Open saved draft"
        >
          <Text style={styles.headerDraftText}>Draft</Text>
        </TouchableOpacity>
      )}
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
  const availabilityLabel = formatAvailability(availability.availableFrom, availability.availableUntil);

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
          {!isEdit ? (
            <View style={styles.fieldGroup}>
              <Text style={styles.inputLabel}>Photos</Text>
              <Text style={styles.sectionHint}>Add up to {MAX_RENTAL_PHOTOS} photos</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.photoRow}>
                {photos.map((photo, index) => (
                  <TouchableOpacity
                    key={photo.key}
                    style={styles.photoTile}
                    onPress={() => handlePhotoPress(photo)}
                    activeOpacity={photo.status === 'failed' ? 0.7 : 1}
                    accessibilityLabel={`Photo ${index + 1}${photo.status === 'uploading' ? ', uploading' : photo.status === 'failed' ? ', not uploaded, tap to retry' : ''}`}
                  >
                    <Image source={{ uri: photo.uri }} style={styles.photoImage} />
                    {photo.status !== 'done' ? (
                      <View style={styles.photoOverlay}>
                        {photo.status === 'uploading' ? (
                          <ActivityIndicator size="small" color="#FFFFFF" />
                        ) : (
                          <Ionicons name="refresh" size={22} color="#FFFFFF" />
                        )}
                      </View>
                    ) : null}
                    {index === 0 && photo.status === 'done' ? (
                      <View style={styles.coverBadge}>
                        <Text style={styles.coverBadgeText}>Cover</Text>
                      </View>
                    ) : null}
                    <TouchableOpacity
                      style={styles.photoRemove}
                      onPress={() => removePhoto(photo.key)}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel={`Remove photo ${index + 1}`}
                    >
                      <Ionicons name="close" size={14} color="#FFFFFF" />
                    </TouchableOpacity>
                  </TouchableOpacity>
                ))}
                {remainingPhotoSlots(photos) > 0 ? (
                  <TouchableOpacity
                    style={styles.addPhotoTile}
                    onPress={handleAddPhotos}
                    activeOpacity={0.7}
                    accessibilityRole="button"
                    accessibilityLabel="Add photos"
                  >
                    <Ionicons name="camera-outline" size={24} color="#2563EB" />
                    <Text style={styles.addPhotoText}>Add</Text>
                  </TouchableOpacity>
                ) : null}
              </ScrollView>
            </View>
          ) : null}

          <View style={styles.fieldGroup}>
            <Text style={styles.inputLabel}>
              {isEdit ? 'Listing Title' : 'Rental Item Name'} <Text style={styles.requiredStar}>*</Text>
            </Text>
            <View style={styles.inputContainer}>
              <TextInput
                style={styles.textInput}
                placeholder={
                  !isEdit
                    ? 'e.g., Honda CB150R'
                    : showEquipmentFields
                      ? 'e.g., 4-person camping tent'
                      : 'e.g., Honda Dio scooter for daily rent'
                }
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
            ) : isEdit ? (
              <OptionChips
                options={categoryOptions}
                selected={draft.categoryId}
                onSelect={(categoryId) => updateDraft({ categoryId })}
                accessibilityLabel="Category"
              />
            ) : (
              <View>
                <TouchableOpacity
                  style={[styles.inputContainer, styles.dropdownField, categoryMenuOpen && styles.dropdownFieldOpen]}
                  onPress={() => setCategoryMenuOpen((open) => !open)}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: categoryMenuOpen }}
                  accessibilityLabel={`Category, ${selectedCategory?.name ?? 'not selected'}`}
                >
                  <Text style={[styles.dropdownText, !selectedCategory && styles.dropdownPlaceholder]}>
                    {selectedCategory?.name ?? 'Select category'}
                  </Text>
                  <Ionicons name={categoryMenuOpen ? 'chevron-up' : 'chevron-down'} size={18} color="#64748B" />
                </TouchableOpacity>
                {categoryMenuOpen ? (
                  <View style={styles.dropdownMenu}>
                    {categoryOptions.map((option) => {
                      const isSelected = option.value === draft.categoryId;
                      return (
                        <TouchableOpacity
                          key={option.value}
                          style={styles.dropdownOption}
                          onPress={() => {
                            updateDraft({ categoryId: option.value });
                            setCategoryMenuOpen(false);
                          }}
                          activeOpacity={0.7}
                          accessibilityRole="button"
                          accessibilityState={{ selected: isSelected }}
                        >
                          <Text style={[styles.dropdownOptionText, isSelected && styles.dropdownOptionTextActive]}>
                            {option.label}
                          </Text>
                          {isSelected ? <Ionicons name="checkmark" size={18} color="#2563EB" /> : null}
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                ) : null}
              </View>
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
                  !isEdit
                    ? 'Describe your item, its condition, and any rules or requirements...'
                    : showEquipmentFields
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
              {isEdit ? 'Rental Price' : `Price per ${PERIOD_NOUNS[draft.rentalPeriod] ?? 'Day'} (LKR)`}{' '}
              <Text style={styles.requiredStar}>*</Text>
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
                Security Deposit (LKR) <Text style={styles.optionalTag}>(optional)</Text>
              </Text>
              <View style={[styles.priceInputContainer, depositAvailable !== true && styles.disabledField]}>
                <View style={styles.currencyBadge}>
                  <Text style={styles.currencyBadgeText}>LKR</Text>
                </View>
                <TextInput
                  style={styles.priceInput}
                  placeholder="0"
                  placeholderTextColor="#94A3B8"
                  keyboardType="decimal-pad"
                  value={securityDeposit}
                  onChangeText={handleDepositChange}
                  editable={depositAvailable === true}
                  accessibilityLabel="Security deposit in LKR"
                />
              </View>
              <Text style={styles.fieldHint}>
                {depositAvailable === false
                  ? 'Not available yet. The security deposit can be added after the next server update.'
                  : depositAvailable === null
                    ? 'Checking...'
                    : 'Shown on your rental page. Leave empty if you do not ask for one.'}
              </Text>
            </View>
          ) : null}

          {!isEdit ? (
            <View style={styles.fieldGroup}>
              <Text style={styles.inputLabel}>
                Availability <Text style={styles.optionalTag}>(optional)</Text>
              </Text>
              <TouchableOpacity
                style={[styles.inputContainer, styles.dropdownField]}
                onPress={() => setDatePickerVisible(true)}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel={`Availability, ${availabilityLabel ?? 'always available'}`}
              >
                <Ionicons name="calendar-outline" size={18} color="#64748B" style={styles.fieldIcon} />
                <Text style={[styles.dropdownText, !availabilityLabel && styles.dropdownPlaceholder]}>
                  {availabilityLabel ?? 'Select available dates'}
                </Text>
                <Ionicons name="chevron-down" size={18} color="#64748B" />
              </TouchableOpacity>
              <Text style={styles.fieldHint}>
                {availabilityLabel ? 'Renters can only book within these dates.' : 'Leave empty if the item is always available.'}
              </Text>
            </View>
          ) : null}

          {!isEdit ? (
            <View style={styles.fieldGroup}>
              <Text style={styles.inputLabel}>
                Pickup Location <Text style={styles.requiredStar}>*</Text>
              </Text>

              {showEquipmentFields ? (
                <>
                  <View style={styles.inputContainer}>
                    <Ionicons name="location-outline" size={18} color="#64748B" style={styles.fieldIcon} />
                    <TextInput
                      style={styles.textInput}
                      placeholder="Where can the item be picked up?"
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

          {!isEdit ? (
            <View style={styles.approvalRow}>
              <View style={styles.approvalTextWrap}>
                <Text style={styles.approvalTitle}>Require approval for each request</Text>
                <Text style={styles.approvalHint}>Every request needs your approval before it is confirmed.</Text>
              </View>
              <Switch
                value
                disabled
                trackColor={{ true: '#93C5FD', false: '#CBD5E1' }}
                thumbColor="#2563EB"
                accessibilityLabel="Require approval for each request, always on"
              />
            </View>
          ) : null}

          {!isEdit && showInfoBanner ? (
            <View style={styles.infoBanner}>
              <Ionicons name="information-circle" size={20} color="#2563EB" />
              <Text style={styles.infoBannerText}>Your rental will be visible to all UniMart users after publishing.</Text>
              <TouchableOpacity onPress={() => setShowInfoBanner(false)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Dismiss">
                <Ionicons name="close" size={18} color="#64748B" />
              </TouchableOpacity>
            </View>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>

      {!isEdit ? (
        <RentalDateRangeModal
          visible={datePickerVisible}
          onClose={() => setDatePickerVisible(false)}
          onApply={(period) => setAvailability(availabilityFromPicker(period))}
          startDate={fromDateKey(availability.availableFrom)}
          endDate={fromDateKey(availability.availableUntil)}
          title="Available Dates"
          showTimes={false}
          validatePeriod={(start, end) => validateAvailabilityRange(start, end)}
        />
      ) : null}

      <View style={styles.bottomBar}>
        {!isEdit ? (
          <TouchableOpacity
            style={styles.draftBtn}
            onPress={handleSaveDraft}
            disabled={isSubmitting}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Save as draft"
          >
            <Text style={styles.draftBtnText}>Save as Draft</Text>
          </TouchableOpacity>
        ) : null}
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
  headerDraftButton: {
    minWidth: 36,
    alignItems: 'flex-end',
  },
  headerDraftText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#2563EB',
  },
  sectionHint: {
    fontSize: 12,
    color: '#64748B',
    marginTop: -4,
    marginBottom: 10,
  },
  photoRow: {
    gap: 10,
    paddingRight: 4,
  },
  photoTile: {
    width: 84,
    height: 84,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: '#F1F5F9',
  },
  photoImage: {
    width: '100%',
    height: '100%',
  },
  photoOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoRemove: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(15, 23, 42, 0.7)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  coverBadge: {
    position: 'absolute',
    left: 4,
    bottom: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: 'rgba(37, 99, 235, 0.9)',
  },
  coverBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  addPhotoTile: {
    width: 84,
    height: 84,
    borderRadius: 10,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#93C5FD',
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  addPhotoText: {
    marginTop: 2,
    fontSize: 12,
    fontWeight: '600',
    color: '#2563EB',
  },
  dropdownField: {
    justifyContent: 'space-between',
  },
  dropdownFieldOpen: {
    borderColor: '#2563EB',
  },
  dropdownText: {
    flex: 1,
    fontSize: 15,
    color: '#0F172A',
  },
  dropdownPlaceholder: {
    color: '#94A3B8',
  },
  dropdownMenu: {
    marginTop: 6,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
  },
  dropdownOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: '#E2E8F0',
  },
  dropdownOptionText: {
    fontSize: 15,
    color: '#0F172A',
  },
  dropdownOptionTextActive: {
    color: '#2563EB',
    fontWeight: '600',
  },
  fieldIcon: {
    marginRight: 8,
  },
  disabledField: {
    backgroundColor: '#F8FAFC',
    opacity: 0.7,
  },
  approvalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    marginBottom: 14,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: '#F1F5F9',
  },
  approvalTextWrap: {
    flex: 1,
    marginRight: 12,
  },
  approvalTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#0F172A',
  },
  approvalHint: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 10,
    backgroundColor: '#EFF6FF',
  },
  infoBannerText: {
    flex: 1,
    fontSize: 13,
    color: '#1E3A8A',
  },
  draftBtn: {
    flex: 1,
    marginRight: 10,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: '#2563EB',
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  draftBtnText: {
    color: '#2563EB',
    fontSize: 15,
    fontWeight: '700',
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
