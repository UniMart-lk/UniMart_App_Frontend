import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  Modal,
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
import { FUEL_POLICIES, parseRentalMeta, serializeRentalMeta } from '../utils/rentalSpecs';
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

const VEHICLE_TYPES = ['MOTORCYCLE', 'CAR', 'THREE_WHEELER', 'BICYCLE'];
const TOOL_EQUIPMENT_TYPES = ['SPORTS', 'EVENT', 'ACADEMIC', 'OTHER'];
const CONDITIONS = ['Like New', 'Excellent', 'Good', 'Fair'];
const TRANSMISSIONS = ['Manual', 'Automatic'];

const RENTAL_TYPE_CARDS = [
  { key: 'vehicle', label: 'Vehicle', sub: 'Bike / Car', icon: 'bicycle-outline' },
  { key: 'camping', label: 'Camping', sub: 'Tent / Gear', icon: 'bonfire-outline' },
  { key: 'tools', label: 'Tools', sub: 'Equipment', icon: 'construct-outline' },
];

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
    // Ignore storage errors when clearing local draft
  }
}

function writeSavedDraft(snapshot) {
  try {
    draftFile().write(JSON.stringify(snapshot));
    return true;
  } catch {
    return false;
  }
}

function normalizePhotoUrl(url) {
  if (typeof url !== 'string' || !url.trim()) return null;
  return {
    key: `uploaded-${url}`,
    uri: url,
    url,
    status: 'done',
    error: null,
  };
}

function formatLkrText(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '0';
  return num.toLocaleString('en-US', { maximumFractionDigits: 0 });
}

export default function CreateRentalScreen({ mode = 'create', rentalId = null, editId = null }) {
  const router = useRouter();
  const resolvedId = rentalId ?? editId;
  const isEdit = mode === 'edit' || (editId !== null && editId !== undefined);
  const parsedEditId =
    isEdit && resolvedId !== null && resolvedId !== undefined && /^\d+$/.test(String(resolvedId).trim())
      ? Number(resolvedId)
      : null;

  const {
    draft,
    updateDraft,
    setPickupLocation,
    addAsset,
    resetDraft,
  } = useRentalDraft();

  const [rentalTypeTab, setRentalTypeTab] = useState('vehicle'); // 'vehicle' | 'camping' | 'tools'
  const [categories, setCategories] = useState([]);
  const [categoriesError, setCategoriesError] = useState(null);

  const [editRental, setEditRental] = useState(null);
  const [editLoading, setEditLoading] = useState(isEdit && parsedEditId !== null);
  const [editError, setEditError] = useState(
    isEdit && parsedEditId === null ? 'Invalid rental listing id.' : null
  );

  const [photos, setPhotos] = useState([]);
  const [securityDeposit, setSecurityDeposit] = useState('');
  const [depositAvailable, setDepositAvailable] = useState(true);
  const [availability, setAvailability] = useState({ availableFrom: null, availableUntil: null });
  const [datePickerVisible, setDatePickerVisible] = useState(false);

  // Prototype-specific structured fields
  const [mileageLimitEnabled, setMileageLimitEnabled] = useState(true);
  const [includedKmPerDay, setIncludedKmPerDay] = useState('100');
  const [extraKmRate, setExtraKmRate] = useState('20');
  const [minDays, setMinDays] = useState('1');
  const [maxDays, setMaxDays] = useState('7');
  const [transmission, setTransmission] = useState('Manual');
  const [fuelPolicy, setFuelPolicy] = useState('full_to_full');
  const [capacitySpec, setCapacitySpec] = useState('');
  const [returnRule, setReturnRule] = useState('Return clean, dry, and packed in carry bag.');
  const [freeItems, setFreeItems] = useState([]);
  const [newFreeItem, setNewFreeItem] = useState('');
  const [paidAddons, setPaidAddons] = useState([]);
  const [newAddonName, setNewAddonName] = useState('');
  const [newAddonPrice, setNewAddonPrice] = useState('');
  const [newAddonMax, setNewAddonMax] = useState('2');
  const [requireApproval, setRequireApproval] = useState(true);

  const [showInfoBanner, setShowInfoBanner] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [previewVisible, setPreviewVisible] = useState(false);
  const [draftStatusText, setDraftStatusText] = useState(isEdit ? 'Editing' : 'Ready');

  const submittingRef = useRef(false);
  const photoSeqRef = useRef(0);
  const originalMetaRef = useRef(null);

  const loadCategories = useCallback(async () => {
    try {
      const list = await getRentalCategories();
      setCategories(list);
      setCategoriesError(null);
    } catch (error) {
      setCategoriesError(getRentalErrorMessage(error, 'Could not load rental categories.'));
    }
  }, []);

  useEffect(() => {
    let active = true;
    getRentalCategories()
      .then((list) => {
        if (active) {
          setCategories(list);
          setCategoriesError(null);
        }
      })
      .catch((error) => {
        if (active) {
          setCategoriesError(getRentalErrorMessage(error, 'Could not load rental categories.'));
        }
      });
    if (!isEdit) {
      getRentalFormOptions()
        .then((opts) => {
          if (active && typeof opts?.securityDepositAvailable === 'boolean') {
            setDepositAvailable(opts.securityDepositAvailable);
          }
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, [isEdit]);
  // Seed default form values on fresh Add Rental (one default asset so 1-tap publish works cleanly)
  useEffect(() => {
    if (isEdit) return;
    if (!draft.condition) {
      updateDraft({ condition: 'Excellent', vehicleType: draft.vehicleType || 'MOTORCYCLE' });
    }
    if (!draft.assets || draft.assets.length === 0) {
      addAsset({ assetIdentifier: 'UNIT-01', notes: '' });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEdit]);

  // Auto-select matching backend category when rentalTypeTab changes
  useEffect(() => {
    if (categories.length === 0 || isEdit) return;
    const targetSlug = rentalTypeTab === 'vehicle' ? 'vehicles' : 'equipment';
    const matched = categories.find((c) => c.slug === targetSlug) || categories[0];
    const updates = {};
    if (matched && draft.categoryId !== matched.id) {
      updates.categoryId = matched.id;
    }
    if (rentalTypeTab === 'vehicle' && !draft.vehicleType) {
      updates.vehicleType = 'MOTORCYCLE';
    }
    if (rentalTypeTab === 'camping' && draft.equipmentType !== 'CAMPING') {
      updates.equipmentType = 'CAMPING';
    }
    if (rentalTypeTab === 'tools' && (!draft.equipmentType || draft.equipmentType === 'CAMPING')) {
      updates.equipmentType = 'OTHER';
    }
    if (Object.keys(updates).length > 0) {
      updateDraft(updates);
    }
  }, [categories, rentalTypeTab, isEdit, draft.categoryId, draft.vehicleType, draft.equipmentType, updateDraft]);

  // Load existing listing in Edit mode
  useEffect(() => {
    if (!isEdit || parsedEditId === null) return;
    let active = true;

    Promise.all([getRentalById(parsedEditId), getCurrentProviderId()])
      .then(([rental, currentProviderId]) => {
        if (!active) return;
        if (!rental) {
          setEditError('Rental listing not found.');
          return;
        }
        if (currentProviderId && rental.provider?.id && rental.provider.id !== currentProviderId) {
          setEditError('You can only edit your own rental listings.');
          return;
        }
        setEditRental(rental);
        const isEquipment = rental.itemType === 'EQUIPMENT';
        if (isEquipment) {
          setRentalTypeTab(rental.equipment?.equipmentType === 'CAMPING' ? 'camping' : 'tools');
        } else {
          setRentalTypeTab('vehicle');
        }
        const rawSpecs = isEquipment ? rental.equipment?.specifications : rental.vehicle?.specifications;
        const meta = parseRentalMeta(rawSpecs, rental);
        originalMetaRef.current = { rental, meta };

        updateDraft({
          title: rental.title || '',
          description: rental.description || '',
          condition: rental.condition || 'Excellent',
          rentalPrice: String(rental.rentalPrice ?? ''),
          rentalPeriod: rental.rentalPeriod || 'DAILY',
          categoryId: rental.category?.id ?? null,
          vehicleType: rental.vehicle?.vehicleType || 'MOTORCYCLE',
          makeModel: rental.vehicle?.makeModel || '',
          equipmentType: rental.equipment?.equipmentType || 'CAMPING',
          specifications: meta.specsText || '',
          pickupLocation: {
            pickupLocationName: isEquipment
              ? rental.equipment?.pickupLocationName || ''
              : rental.vehicle?.pickupLocationName || '',
            latitude: rental.vehicle?.latitude ?? null,
            longitude: rental.vehicle?.longitude ?? null,
          },
        });

        const existingDeposit = rental.securityDeposit ?? meta.securityDeposit;
        setSecurityDeposit(existingDeposit !== null && existingDeposit !== undefined ? String(existingDeposit) : '');
        setMileageLimitEnabled(meta.mileageLimitEnabled);
        setIncludedKmPerDay(meta.includedKmPerDay !== null ? String(meta.includedKmPerDay) : '100');
        setExtraKmRate(meta.extraKmRate !== null ? String(meta.extraKmRate) : '20');
        setMinDays(String(meta.minDays || 1));
        setMaxDays(String(meta.maxDays || 7));
        setTransmission(meta.transmission || 'Manual');
        setFuelPolicy(meta.fuelPolicy || 'full_to_full');
        setCapacitySpec(meta.capacitySpec || '');
        setReturnRule(meta.returnRule || 'Return clean, dry, and packed in carry bag.');
        setFreeItems(meta.freeItems || []);
        setPaidAddons(meta.paidAddons || []);
        setRequireApproval(meta.requireApproval !== false);
        setPhotos((rental.images || []).map((img) => normalizePhotoUrl(img.imageUrl)).filter(Boolean));
      })
      .catch((error) => {
        if (active) setEditError(getRentalErrorMessage(error, 'Could not load rental listing.'));
      })
      .finally(() => {
        if (active) setEditLoading(false);
      });

    return () => {
      active = false;
    };
  }, [isEdit, parsedEditId, updateDraft]);

  // Check for saved local draft on mount (only on new Add Rental)
  const [hasSavedDraft, setHasSavedDraft] = useState(() => !isEdit && Boolean(readSavedDraft()));

  const isVehicle = rentalTypeTab === 'vehicle';
  const itemType = isVehicle ? 'VEHICLE' : 'EQUIPMENT';
  const pickupName = draft.pickupLocation?.pickupLocationName?.trim() || '';
  const pickupCoordinate = toPickerCoordinate(draft.pickupLocation);

  // Free helmet quick toggle helper (for vehicles)
  const freeHelmetCount = useMemo(() => {
    const match = freeItems.find((item) => /^\d+\s*free\s*helmet/i.test(item));
    if (!match) return 0;
    const count = Number.parseInt(match, 10);
    return Number.isInteger(count) ? Math.min(2, Math.max(0, count)) : 0;
  }, [freeItems]);

  const setFreeHelmetCount = (count) => {
    const filtered = freeItems.filter((item) => !/^\d+\s*free\s*helmet/i.test(item));
    if (count > 0) {
      setFreeItems([`${count} Free ${count === 1 ? 'Helmet' : 'Helmets'}`, ...filtered]);
    } else {
      setFreeItems(filtered);
    }
  };

  const handleAddFreeItem = () => {
    const val = newFreeItem.trim();
    if (!val) return;
    if (!freeItems.some((item) => item.toLowerCase() === val.toLowerCase())) {
      setFreeItems((prev) => [...prev, val]);
    }
    setNewFreeItem('');
  };

  const handleRemoveFreeItem = (index) => {
    setFreeItems((prev) => prev.filter((_, i) => i !== index));
  };

  const handleAddPaidAddon = () => {
    const name = newAddonName.trim();
    const price = Number(newAddonPrice);
    const maxQty = Math.max(1, Math.min(10, Number.parseInt(newAddonMax, 10) || 1));
    if (!name) {
      Alert.alert('Add-on Name Required', 'Enter a name for the paid optional add-on.');
      return;
    }
    if (!Number.isFinite(price) || price < 0) {
      Alert.alert('Invalid Price', 'Enter a valid daily rate in LKR.');
      return;
    }
    setPaidAddons((prev) => [
      ...prev,
      { id: `addon_${Date.now()}_${prev.length + 1}`, name, pricePerDay: price, maxQty },
    ]);
    setNewAddonName('');
    setNewAddonPrice('');
    setNewAddonMax('2');
  };

  const handleRemovePaidAddon = (id) => {
    setPaidAddons((prev) => prev.filter((item) => item.id !== id));
  };

  const handlePriceChange = (text) => {
    if (text === '' || MONEY_PATTERN.test(text)) {
      updateDraft({ rentalPrice: text });
    }
  };

  const handleDepositChange = (text) => {
    if (text === '' || MONEY_PATTERN.test(text)) {
      setSecurityDeposit(text);
    }
  };

  const handlePickupNameChange = (text) => {
    setPickupLocation({
      latitude: draft.pickupLocation?.latitude ?? null,
      longitude: draft.pickupLocation?.longitude ?? null,
      pickupLocationName: text,
    });
  };

  const uploadPhoto = async (photoKey, asset) => {
    try {
      const url = await uploadRentalPhoto(asset);
      setPhotos((current) =>
        current.map((p) => (p.key === photoKey ? { ...p, status: 'done', url, error: null } : p))
      );
    } catch (error) {
      const message = getRentalErrorMessage(error, 'Photo upload failed.');
      setPhotos((current) =>
        current.map((p) => (p.key === photoKey ? { ...p, status: 'failed', error: message } : p))
      );
    }
  };

  const handleAddPhotos = async () => {
    const slots = remainingPhotoSlots(photos);
    if (slots <= 0) {
      Alert.alert('Photo Limit Reached', `You can upload up to ${MAX_RENTAL_PHOTOS} photos.`);
      return;
    }

    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Permission Needed', 'Allow photo library access to upload rental photos.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      selectionLimit: slots,
      quality: 0.85,
    });

    if (result.canceled || !Array.isArray(result.assets)) return;

    const selected = result.assets.slice(0, slots);
    const items = selected.map((asset) => {
      photoSeqRef.current += 1;
      return {
        key: `photo-${photoSeqRef.current}`,
        uri: asset.uri,
        asset,
        url: null,
        status: 'uploading',
        error: null,
      };
    });

    setPhotos((prev) => [...prev, ...items]);
    items.forEach((item) => uploadPhoto(item.key, item.asset));
  };

  const handleRemovePhoto = (photoKey) => {
    setPhotos((prev) => prev.filter((p) => p.key !== photoKey));
  };

  const handleRetryPhoto = (photo) => {
    if (photo.status !== 'failed' || !photo.asset) return;
    setPhotos((prev) =>
      prev.map((p) => (p.key === photo.key ? { ...p, status: 'uploading', error: null } : p))
    );
    uploadPhoto(photo.key, photo.asset);
  };

  const handleSaveDraft = () => {
    const snapshot = buildDraftSnapshot({
      draft,
      photos,
      securityDeposit,
      availableFrom: availability.availableFrom,
      availableUntil: availability.availableUntil,
    });
    if (writeSavedDraft(snapshot)) {
      setHasSavedDraft(true);
      setDraftStatusText('Draft saved');
      Alert.alert('Draft Saved', 'Your rental draft has been saved on this device.');
    } else {
      Alert.alert('Could Not Save Draft', 'Unable to write draft to device storage.');
    }
  };

  const handleOpenSavedDraft = () => {
    const saved = readSavedDraft();
    if (!saved) {
      setHasSavedDraft(false);
      return;
    }
    updateDraft(saved.draft || {});
    setPhotos((saved.photos || []).map(normalizePhotoUrl).filter(Boolean));
    setSecurityDeposit(saved.securityDeposit || '');
    setAvailability({
      availableFrom: saved.availableFrom || null,
      availableUntil: saved.availableUntil || null,
    });
    setDraftStatusText('Draft restored');
  };

  const buildSerializedSpecs = () => {
    const depositVal = parseSecurityDeposit(securityDeposit).value;
    return serializeRentalMeta({
      specsText: draft.specifications,
      securityDeposit: depositVal,
      mileageLimitEnabled: isVehicle ? mileageLimitEnabled : false,
      includedKmPerDay: isVehicle && mileageLimitEnabled ? includedKmPerDay : null,
      extraKmRate: isVehicle && mileageLimitEnabled ? extraKmRate : null,
      minDays,
      maxDays,
      transmission: isVehicle ? transmission : '',
      fuelPolicy: isVehicle ? fuelPolicy : 'full_to_full',
      capacitySpec: !isVehicle ? capacitySpec : '',
      returnRule: !isVehicle ? returnRule : '',
      freeItems,
      paidAddons,
      requireApproval,
    });
  };

  const findFormProblem = () => {
    if (!draft.title.trim()) return ['Required Field', 'Please enter the rental item name.'];
    if (!draft.description.trim()) return ['Required Field', 'Please add a short description for renters.'];
    if (draft.description.trim().length > ADD_RENTAL_DESCRIPTION_MAX) {
      return ['Description Too Long', `Keep description under ${ADD_RENTAL_DESCRIPTION_MAX} characters.`];
    }
    const price = Number(draft.rentalPrice);
    if (!draft.rentalPrice.trim() || !Number.isFinite(price) || price <= 0) {
      return ['Invalid Price', 'Enter a valid daily rental price in LKR.'];
    }
    const depositCheck = parseSecurityDeposit(securityDeposit);
    if (depositCheck.error) return ['Invalid Deposit', depositCheck.error];

    const minD = Number.parseInt(minDays, 10) || 1;
    const maxD = Number.parseInt(maxDays, 10) || 7;
    if (minD < 1) return ['Invalid Duration', 'Minimum rental days must be at least 1.'];
    if (maxD < minD) return ['Invalid Duration', 'Maximum rental days must be >= minimum rental days.'];

    if (!draft.categoryId) return ['Category Missing', 'Rental categories are still loading or unavailable.'];
    if (!pickupName) return ['Pickup Location Required', 'Please enter where the item can be picked up.'];

    if (isVehicle) {
      if (!draft.vehicleType) return ['Vehicle Type Required', 'Select Motorcycle, Car, Three Wheeler, or Bicycle.'];
      if (!draft.makeModel.trim()) return ['Brand / Model Required', 'Please enter the vehicle brand and model.'];
    }

    if (availability.availableFrom && availability.availableUntil) {
      const availError = validateAvailabilityRange(
        fromDateKey(availability.availableFrom),
        fromDateKey(availability.availableUntil)
      );
      if (availError) return ['Invalid Dates', availError];
    }

    return null;
  };

  const handlePublish = async () => {
    if (submittingRef.current) return;
    const problem = findFormProblem();
    if (problem) {
      Alert.alert(problem[0], problem[1]);
      return;
    }
    if (photos.some((p) => p.status === 'uploading')) {
      Alert.alert('Photos Uploading', 'Please wait until your photos finish uploading.');
      return;
    }
    if (photos.some((p) => p.status === 'failed')) {
      Alert.alert('Photo Failed', 'Tap the failed photo to retry or remove it before publishing.');
      return;
    }

    const effectiveAssets =
      draft.assets && draft.assets.length > 0
        ? draft.assets
        : [{ key: 'default-1', assetIdentifier: 'UNIT-01', notes: '' }];

    const assetProblem = findAssetListProblem(effectiveAssets);
    if (assetProblem) {
      Alert.alert('Listing Error', assetProblem);
      return;
    }

    const specifications = buildSerializedSpecs();
    const coords = pickupCoordinate || { latitude: 6.6828, longitude: 80.3992 };

    const details = isVehicle
      ? {
          vehicle: {
            vehicleType: draft.vehicleType || 'MOTORCYCLE',
            makeModel: draft.makeModel.trim() || draft.title.trim(),
            specifications,
            pickupLocationName: pickupName,
            latitude: coords.latitude,
            longitude: coords.longitude,
          },
        }
      : {
          equipment: {
            equipmentType: rentalTypeTab === 'camping' ? 'CAMPING' : draft.equipmentType || 'OTHER',
            specifications,
            pickupLocationName: pickupName,
          },
        };

    const payload = {
      title: draft.title.trim(),
      description: draft.description.trim(),
      condition: draft.condition || 'Excellent',
      rentalPrice: Number(draft.rentalPrice),
      rentalPeriod: 'DAILY',
      categoryId: draft.categoryId,
      itemType,
      ...details,
      assets: toAssetRequestList(effectiveAssets),
    };

    const uploadedUrls = uploadedPhotoUrls(photos);
    if (uploadedUrls.length > 0) payload.images = uploadedUrls;
    const depositVal = parseSecurityDeposit(securityDeposit).value;
    if (depositVal !== null && depositAvailable) payload.securityDeposit = depositVal;
    if (availability.availableFrom && availability.availableUntil) {
      payload.availableFrom = availability.availableFrom;
      payload.availableUntil = availability.availableUntil;
    }

    submittingRef.current = true;
    setIsSubmitting(true);
    try {
      const created = await createRental(payload);
      deleteSavedDraft();
      resetDraft();
      router.replace({ pathname: '/rentalDetails', params: { id: String(created.id) } });
      Alert.alert('Rental Published', 'Your rental is now live and visible to all UniMart users.');
    } catch (error) {
      Alert.alert('Could Not Publish', getRentalErrorMessage(error, 'Failed to publish rental listing.'));
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleSaveChanges = async () => {
    if (submittingRef.current || !editRental) return;
    const problem = findFormProblem();
    if (problem) {
      Alert.alert(problem[0], problem[1]);
      return;
    }

    const specifications = buildSerializedSpecs();
    const changes = {
      title: draft.title.trim(),
      description: draft.description.trim(),
      condition: draft.condition || 'Excellent',
      rentalPrice: Number(draft.rentalPrice),
      rentalPeriod: 'DAILY',
      ...(isVehicle
        ? {
            vehicle: {
              vehicleType: draft.vehicleType || 'MOTORCYCLE',
              makeModel: draft.makeModel.trim() || draft.title.trim(),
              specifications,
            },
          }
        : {
            equipment: {
              equipmentType: rentalTypeTab === 'camping' ? 'CAMPING' : draft.equipmentType || 'OTHER',
              specifications,
            },
          }),
    };

    submittingRef.current = true;
    setIsSubmitting(true);
    try {
      const updated = await updateRental(editRental.id, changes);
      resetDraft();
      router.replace({ pathname: '/rentalDetails', params: { id: String(updated.id) } });
      Alert.alert('Changes Saved', 'Your rental listing has been updated.');
    } catch (error) {
      Alert.alert('Could Not Save', getRentalErrorMessage(error, 'Failed to update rental listing.'));
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/providerRentals');
    }
  };

  if (editLoading) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        <StatusBar style="dark" />
        <View style={styles.centered}>
          <ActivityIndicator size="large" color="#2563EB" />
          <Text style={styles.loadingText}>Loading rental listing...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (editError) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        <StatusBar style="dark" />
        <View style={styles.centered}>
          <Ionicons name="alert-circle-outline" size={44} color="#DC2626" />
          <Text style={styles.errorText}>{editError}</Text>
          <TouchableOpacity style={styles.primaryBtn} onPress={handleBack}>
            <Text style={styles.primaryBtnText}>Go Back</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  const availLabel =
    formatAvailability(availability.availableFrom, availability.availableUntil) ||
    'All upcoming dates open';
  const descLen = draft.description?.length || 0;
  const priceNum = Number(draft.rentalPrice) || 0;
  const kmNum = Number(includedKmPerDay) || 0;
  const extraKmNum = Number(extraKmRate) || 0;
  const selectedFuelPolicy = FUEL_POLICIES[fuelPolicy] || FUEL_POLICIES.full_to_full;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <StatusBar style="dark" />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {/* Top App Bar */}
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.headerIconBtn}
            onPress={handleBack}
            accessibilityRole="button"
            accessibilityLabel="Back"
          >
            <Ionicons name="arrow-back" size={20} color="#334155" />
          </TouchableOpacity>

          <View style={styles.headerCenter}>
            <Text style={styles.headerTitle}>{isEdit ? 'Edit Rental' : 'Add Rental'}</Text>
            <Text style={styles.headerSubtitle}>{draftStatusText}</Text>
          </View>

          <TouchableOpacity
            style={styles.previewBtn}
            onPress={() => setPreviewVisible(true)}
            accessibilityRole="button"
            accessibilityLabel="Preview renter listing"
          >
            <Text style={styles.previewBtnText}>Preview</Text>
          </TouchableOpacity>
        </View>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Saved draft banner */}
          {!isEdit && hasSavedDraft ? (
            <View style={styles.draftBanner}>
              <Ionicons name="document-text-outline" size={18} color="#1D4ED8" />
              <Text style={styles.draftBannerText}>You have a saved rental draft on this device.</Text>
              <TouchableOpacity onPress={handleOpenSavedDraft}>
                <Text style={styles.draftBannerAction}>Restore</Text>
              </TouchableOpacity>
            </View>
          ) : null}

          {categoriesError ? (
            <View style={styles.errorBanner}>
              <Text style={styles.errorBannerText}>{categoriesError}</Text>
              <TouchableOpacity onPress={loadCategories}>
                <Text style={styles.errorBannerRetry}>Retry</Text>
              </TouchableOpacity>
            </View>
          ) : null}

          {/* 1. Photos */}
          <View style={styles.section}>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionLabel}>
                Photos <Text style={styles.requiredStar}>*</Text>
              </Text>
              <Text style={styles.counterText}>
                {photos.length} / {MAX_RENTAL_PHOTOS} photos
              </Text>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.photoStrip}>
              {photos.length < MAX_RENTAL_PHOTOS ? (
                <TouchableOpacity style={styles.addPhotoTile} onPress={handleAddPhotos} activeOpacity={0.8}>
                  <Ionicons name="camera-outline" size={22} color="#64748B" />
                  <Text style={styles.addPhotoText}>Add</Text>
                </TouchableOpacity>
              ) : null}

              {photos.map((photo, index) => (
                <TouchableOpacity
                  key={photo.key}
                  style={styles.photoThumbWrap}
                  activeOpacity={0.9}
                  onPress={() => (photo.status === 'failed' ? handleRetryPhoto(photo) : null)}
                >
                  <Image source={{ uri: photo.uri }} style={styles.photoThumb} />
                  {index === 0 ? (
                    <View style={styles.coverBadge}>
                      <Text style={styles.coverBadgeText}>Cover</Text>
                    </View>
                  ) : null}
                  {photo.status === 'uploading' ? (
                    <View style={styles.photoOverlay}>
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    </View>
                  ) : null}
                  {photo.status === 'failed' ? (
                    <View style={[styles.photoOverlay, styles.photoFailedOverlay]}>
                      <Ionicons name="refresh" size={18} color="#FFFFFF" />
                      <Text style={styles.photoRetryText}>Retry</Text>
                    </View>
                  ) : null}
                  <TouchableOpacity
                    style={styles.removePhotoBtn}
                    onPress={() => handleRemovePhoto(photo.key)}
                    hitSlop={6}
                  >
                    <Ionicons name="close" size={13} color="#FFFFFF" />
                  </TouchableOpacity>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>

          {/* 2. Basic Details & Category */}
          <View style={styles.section}>
            <Text style={styles.fieldLabel}>
              Rental Item Name <Text style={styles.requiredStar}>*</Text>
            </Text>
            <TextInput
              style={styles.textInput}
              value={draft.title}
              onChangeText={(val) => updateDraft({ title: val })}
              placeholder="e.g., Honda CB150R 2020 or 4P Tent"
              placeholderTextColor="#94A3B8"
              maxLength={150}
            />

            <Text style={[styles.fieldLabel, styles.mt14]}>
              Rental Type <Text style={styles.requiredStar}>*</Text>
            </Text>
            <View style={styles.typeGrid}>
              {RENTAL_TYPE_CARDS.map((card) => {
                const active = rentalTypeTab === card.key;
                const disabled = isEdit && ((card.key === 'vehicle') !== isVehicle);
                return (
                  <TouchableOpacity
                    key={card.key}
                    style={[
                      styles.typeCard,
                      active && styles.typeCardActive,
                      disabled && styles.typeCardDisabled,
                    ]}
                    disabled={disabled}
                    onPress={() => setRentalTypeTab(card.key)}
                    activeOpacity={0.85}
                  >
                    <Ionicons
                      name={card.icon}
                      size={20}
                      color={active ? '#2563EB' : '#64748B'}
                      style={styles.mb4}
                    />
                    <Text style={[styles.typeCardTitle, active && styles.typeCardTitleActive]}>
                      {card.label}
                    </Text>
                    <Text style={styles.typeCardSub}>{card.sub}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Sub-type pills for Vehicle or Tools */}
            {isVehicle ? (
              <View style={styles.subTypeRow}>
                {VEHICLE_TYPES.map((vt) => {
                  const selected = draft.vehicleType === vt;
                  return (
                    <TouchableOpacity
                      key={vt}
                      style={[styles.pillChip, selected && styles.pillChipActive]}
                      onPress={() => updateDraft({ vehicleType: vt })}
                    >
                      <Text style={[styles.pillChipText, selected && styles.pillChipTextActive]}>
                        {formatVehicleType(vt)}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            ) : rentalTypeTab === 'tools' ? (
              <View style={styles.subTypeRow}>
                {TOOL_EQUIPMENT_TYPES.map((et) => {
                  const selected = draft.equipmentType === et;
                  return (
                    <TouchableOpacity
                      key={et}
                      style={[styles.pillChip, selected && styles.pillChipActive]}
                      onPress={() => updateDraft({ equipmentType: et })}
                    >
                      <Text style={[styles.pillChipText, selected && styles.pillChipTextActive]}>
                        {et.charAt(0) + et.slice(1).toLowerCase()}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            ) : null}

            <View style={[styles.sectionHeaderRow, styles.mt14]}>
              <Text style={styles.fieldLabel}>
                Description <Text style={styles.requiredStar}>*</Text>
              </Text>
              <Text style={styles.counterText}>
                {descLen}/{ADD_RENTAL_DESCRIPTION_MAX}
              </Text>
            </View>
            <TextInput
              style={[styles.textInput, styles.textArea]}
              value={draft.description}
              onChangeText={(val) => updateDraft({ description: val })}
              placeholder="Condition, best use cases, and pickup notes..."
              placeholderTextColor="#94A3B8"
              multiline
              maxLength={ADD_RENTAL_DESCRIPTION_MAX}
              textAlignVertical="top"
            />
          </View>

          {/* 3. Pricing, Deposit & Mileage Limits */}
          <View style={styles.cardSlate}>
            <View style={styles.cardHeaderRow}>
              <Text style={styles.cardTitle}>Pricing & Limits</Text>
              <Text style={styles.currencyLabel}>Currency: LKR</Text>
            </View>

            <View style={styles.twoColRow}>
              <View style={styles.colHalf}>
                <Text style={styles.smallLabel}>
                  Price per Day <Text style={styles.requiredStar}>*</Text>
                </Text>
                <View style={styles.prefixInputWrap}>
                  <Text style={styles.inputPrefix}>LKR</Text>
                  <TextInput
                    style={styles.prefixInput}
                    value={draft.rentalPrice}
                    onChangeText={handlePriceChange}
                    keyboardType="numeric"
                    placeholder="2000"
                    placeholderTextColor="#94A3B8"
                  />
                </View>
              </View>

              <View style={styles.colHalf}>
                <Text style={styles.smallLabel}>Security Deposit</Text>
                <View style={styles.prefixInputWrap}>
                  <Text style={styles.inputPrefix}>LKR</Text>
                  <TextInput
                    style={styles.prefixInput}
                    value={securityDeposit}
                    onChangeText={handleDepositChange}
                    keyboardType="numeric"
                    placeholder="5000"
                    placeholderTextColor="#94A3B8"
                  />
                </View>
              </View>
            </View>

            {isVehicle ? (
              <View style={styles.cardDividerSection}>
                <View style={styles.toggleRow}>
                  <View style={styles.toggleTextWrap}>
                    <Text style={styles.toggleTitle}>Daily Mileage Limit</Text>
                    <Text style={styles.toggleSub}>Set included km/day & extra km fee</Text>
                  </View>
                  <Switch
                    value={mileageLimitEnabled}
                    onValueChange={setMileageLimitEnabled}
                    trackColor={{ false: '#CBD5E1', true: '#2563EB' }}
                    thumbColor="#FFFFFF"
                  />
                </View>

                {mileageLimitEnabled ? (
                  <>
                    <View style={[styles.twoColRow, styles.mt10]}>
                      <View style={styles.colHalf}>
                        <Text style={styles.smallLabel}>Included km / day</Text>
                        <View style={styles.prefixInputWrap}>
                          <TextInput
                            style={[styles.prefixInput, styles.pl10]}
                            value={includedKmPerDay}
                            onChangeText={(t) => setIncludedKmPerDay(t.replace(/[^0-9]/g, ''))}
                            keyboardType="numeric"
                            placeholder="100"
                            placeholderTextColor="#94A3B8"
                          />
                          <Text style={styles.inputSuffix}>km</Text>
                        </View>
                      </View>
                      <View style={styles.colHalf}>
                        <Text style={styles.smallLabel}>Extra km charge</Text>
                        <View style={styles.prefixInputWrap}>
                          <Text style={styles.inputPrefix}>LKR</Text>
                          <TextInput
                            style={styles.prefixInput}
                            value={extraKmRate}
                            onChangeText={(t) => setExtraKmRate(t.replace(/[^0-9.]/g, ''))}
                            keyboardType="numeric"
                            placeholder="20"
                            placeholderTextColor="#94A3B8"
                          />
                          <Text style={styles.inputSuffix}>/km</Text>
                        </View>
                      </View>
                    </View>
                    <View style={styles.mileagePreviewPill}>
                      <Text style={styles.mileagePreviewText}>
                        {`Renters see: LKR ${formatLkrText(priceNum)}/day (${kmNum} km/day included, +LKR ${formatLkrText(extraKmNum)}/km extra)`}
                      </Text>
                    </View>
                  </>
                ) : (
                  <View style={styles.mileagePreviewPill}>
                    <Text style={styles.mileagePreviewText}>
                      {`Renters see: LKR ${formatLkrText(priceNum)}/day (Unlimited mileage)`}
                    </Text>
                  </View>
                )}
              </View>
            ) : null}

            <View style={[styles.cardDividerSection, styles.twoColRow]}>
              <View style={styles.colHalf}>
                <Text style={styles.smallLabel}>Min Rental Days</Text>
                <TextInput
                  style={styles.whiteBoxInput}
                  value={minDays}
                  onChangeText={(t) => setMinDays(t.replace(/[^0-9]/g, ''))}
                  keyboardType="numeric"
                  placeholder="1"
                />
              </View>
              <View style={styles.colHalf}>
                <Text style={styles.smallLabel}>Max Rental Days</Text>
                <TextInput
                  style={styles.whiteBoxInput}
                  value={maxDays}
                  onChangeText={(t) => setMaxDays(t.replace(/[^0-9]/g, ''))}
                  keyboardType="numeric"
                  placeholder="7"
                />
              </View>
            </View>
          </View>

          {/* 4. Fuel / Return Policy & Vehicle / Item Specs */}
          <View style={styles.cardWhite}>
            {isVehicle ? (
              <>
                <Text style={styles.cardTitle}>Vehicle Details & Fuel Policy</Text>
                <View style={[styles.twoColRow, styles.mt10]}>
                  <View style={styles.colHalf}>
                    <Text style={styles.smallLabel}>
                      Brand / Model <Text style={styles.requiredStar}>*</Text>
                    </Text>
                    <TextInput
                      style={styles.softInput}
                      value={draft.makeModel}
                      onChangeText={(val) => updateDraft({ makeModel: val })}
                      placeholder="Honda CB150R"
                      placeholderTextColor="#94A3B8"
                    />
                  </View>
                  <View style={styles.colHalf}>
                    <Text style={styles.smallLabel}>Transmission</Text>
                    <View style={styles.segmentRow}>
                      {TRANSMISSIONS.map((tr) => {
                        const active = transmission === tr;
                        return (
                          <TouchableOpacity
                            key={tr}
                            style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                            onPress={() => setTransmission(tr)}
                          >
                            <Text style={[styles.segmentBtnText, active && styles.segmentBtnTextActive]}>
                              {tr}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>
                </View>

                <Text style={[styles.smallLabel, styles.mt12]}>Fuel Policy</Text>
                <View style={styles.fuelGrid}>
                  {Object.values(FUEL_POLICIES).map((fp) => {
                    const active = fuelPolicy === fp.key;
                    return (
                      <TouchableOpacity
                        key={fp.key}
                        style={[styles.fuelBtn, active && styles.fuelBtnActive]}
                        onPress={() => setFuelPolicy(fp.key)}
                      >
                        <Text style={[styles.fuelBtnText, active && styles.fuelBtnTextActive]}>
                          {fp.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
                <View style={styles.amberHelpBox}>
                  <Text style={styles.amberHelpText}>{selectedFuelPolicy.help}</Text>
                </View>
              </>
            ) : (
              <>
                <Text style={styles.cardTitle}>Item Details & Return Rule</Text>
                <View style={[styles.twoColRow, styles.mt10]}>
                  <View style={styles.colHalf}>
                    <Text style={styles.smallLabel}>Condition</Text>
                    <View style={styles.subTypeRow}>
                      {CONDITIONS.map((cond) => {
                        const active = draft.condition === cond;
                        return (
                          <TouchableOpacity
                            key={cond}
                            style={[styles.pillChip, active && styles.pillChipActive]}
                            onPress={() => updateDraft({ condition: cond })}
                          >
                            <Text style={[styles.pillChipText, active && styles.pillChipTextActive]}>
                              {cond}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>
                  <View style={styles.colHalf}>
                    <Text style={styles.smallLabel}>Capacity / Spec</Text>
                    <TextInput
                      style={styles.softInput}
                      value={capacitySpec}
                      onChangeText={setCapacitySpec}
                      placeholder="e.g., 4 Persons / 1800W"
                      placeholderTextColor="#94A3B8"
                    />
                  </View>
                </View>

                <Text style={[styles.smallLabel, styles.mt12]}>Return Condition Policy</Text>
                <TextInput
                  style={styles.amberInput}
                  value={returnRule}
                  onChangeText={setReturnRule}
                  placeholder="Return clean, dry, and packed in carry bag."
                  placeholderTextColor="#B45309"
                />
              </>
            )}
          </View>

          {/* 5. Free Included Items & Paid Optional Add-ons */}
          <View style={styles.cardWhite}>
            <Text style={styles.cardTitle}>Free Included Items</Text>
            <Text style={styles.cardSubtitle}>Shown with a green FREE badge to renters</Text>

            {isVehicle ? (
              <View style={styles.helmetQuickBox}>
                <Text style={styles.helmetQuickLabel}>Free Helmets Included</Text>
                <View style={styles.helmetBtnsRow}>
                  {[0, 1, 2].map((count) => {
                    const active = freeHelmetCount === count;
                    return (
                      <TouchableOpacity
                        key={count}
                        style={[styles.helmetCountBtn, active && styles.helmetCountBtnActive]}
                        onPress={() => setFreeHelmetCount(count)}
                      >
                        <Text style={[styles.helmetCountText, active && styles.helmetCountTextActive]}>
                          {count}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            ) : null}

            {freeItems.length > 0 ? (
              <View style={styles.chipsWrap}>
                {freeItems.map((item, idx) => (
                  <View key={`${item}-${idx}`} style={styles.freeChip}>
                    <Text style={styles.freeChipText}>{item}</Text>
                    <TouchableOpacity onPress={() => handleRemoveFreeItem(idx)} hitSlop={6}>
                      <Ionicons name="close-circle" size={15} color="#15803D" />
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
            ) : null}

            <View style={styles.inlineAddRow}>
              <TextInput
                style={styles.inlineInput}
                value={newFreeItem}
                onChangeText={setNewFreeItem}
                placeholder="Add free item (e.g., Ground Mat)"
                placeholderTextColor="#94A3B8"
              />
              <TouchableOpacity style={styles.greenAddBtn} onPress={handleAddFreeItem}>
                <Text style={styles.greenAddBtnText}>Add</Text>
              </TouchableOpacity>
            </View>

            {/* Paid Optional Add-ons */}
            <View style={styles.cardDividerSection}>
              <Text style={styles.cardTitle}>Paid Optional Add-ons</Text>
              <Text style={styles.cardSubtitle}>Extra helmets, sleeping bags, mounts, etc.</Text>

              {paidAddons.map((addon) => (
                <View key={addon.id} style={styles.paidAddonRow}>
                  <View style={styles.flex}>
                    <Text style={styles.paidAddonName}>{addon.name}</Text>
                    <Text style={styles.paidAddonMeta}>
                      {`LKR ${formatLkrText(addon.pricePerDay)} / day · Max ${addon.maxQty}`}
                    </Text>
                  </View>
                  <TouchableOpacity onPress={() => handleRemovePaidAddon(addon.id)} hitSlop={8}>
                    <Ionicons name="trash-outline" size={18} color="#EF4444" />
                  </TouchableOpacity>
                </View>
              ))}

              <View style={styles.addAddonCard}>
                <View style={styles.twoColRow}>
                  <TextInput
                    style={[styles.whiteBoxInput, styles.flex2]}
                    value={newAddonName}
                    onChangeText={setNewAddonName}
                    placeholder="Item (e.g., Helmet)"
                    placeholderTextColor="#94A3B8"
                  />
                  <TextInput
                    style={[styles.whiteBoxInput, styles.flex1]}
                    value={newAddonPrice}
                    onChangeText={(t) => setNewAddonPrice(t.replace(/[^0-9.]/g, ''))}
                    keyboardType="numeric"
                    placeholder="LKR/day"
                    placeholderTextColor="#94A3B8"
                  />
                </View>
                <View style={styles.addonBottomRow}>
                  <View style={styles.maxQtyWrap}>
                    <Text style={styles.maxQtyLabel}>Max qty:</Text>
                    <TextInput
                      style={styles.maxQtyInput}
                      value={newAddonMax}
                      onChangeText={(t) => setNewAddonMax(t.replace(/[^0-9]/g, ''))}
                      keyboardType="numeric"
                    />
                  </View>
                  <TouchableOpacity style={styles.darkAddBtn} onPress={handleAddPaidAddon}>
                    <Text style={styles.darkAddBtnText}>+ Add Extra</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          </View>

          {/* 6. Availability & Pickup Location */}
          <View style={styles.section}>
            {!isEdit ? (
              <>
                <View style={styles.sectionHeaderRow}>
                  <Text style={styles.fieldLabel}>Available Rental Dates</Text>
                  <TouchableOpacity onPress={() => setDatePickerVisible(true)}>
                    <Text style={styles.linkText}>Edit Calendar</Text>
                  </TouchableOpacity>
                </View>
                <TouchableOpacity
                  style={styles.availSummaryBox}
                  onPress={() => setDatePickerVisible(true)}
                  activeOpacity={0.8}
                >
                  <Text style={styles.availSummaryText}>{availLabel}</Text>
                  <Ionicons name="calendar-outline" size={18} color="#64748B" />
                </TouchableOpacity>
              </>
            ) : null}

            <Text style={[styles.fieldLabel, styles.mt14]}>
              Pickup Location <Text style={styles.requiredStar}>*</Text>
            </Text>
            <View style={styles.locationInputWrap}>
              <Ionicons name="location-outline" size={18} color="#94A3B8" />
              <TextInput
                style={styles.locationInput}
                value={draft.pickupLocation?.pickupLocationName || ''}
                onChangeText={handlePickupNameChange}
                placeholder="Where can the item be picked up?"
                placeholderTextColor="#94A3B8"
              />
            </View>

            {isVehicle && !isEdit ? (
              <TouchableOpacity
                style={styles.mapPickerBtn}
                onPress={() => router.push('/pickRentalLocation')}
                activeOpacity={0.8}
              >
                <Ionicons name="map-outline" size={16} color="#2563EB" />
                <Text style={styles.mapPickerBtnText}>
                  {pickupCoordinate
                    ? `Pinned: ${formatCoordinate(pickupCoordinate.latitude)}, ${formatCoordinate(pickupCoordinate.longitude)}`
                    : 'Pin exact pickup spot on Map (Optional)'}
                </Text>
              </TouchableOpacity>
            ) : null}

            {/* Approval Toggle */}
            <View style={[styles.toggleRow, styles.mt14]}>
              <View style={styles.toggleTextWrap}>
                <Text style={styles.toggleTitle}>Require approval for each request</Text>
                <Text style={styles.toggleSub}>Review renter profile before confirming</Text>
              </View>
              <Switch
                value={requireApproval}
                onValueChange={setRequireApproval}
                trackColor={{ false: '#CBD5E1', true: '#2563EB' }}
                thumbColor="#FFFFFF"
              />
            </View>

            {showInfoBanner ? (
              <View style={styles.blueNoticeBox}>
                <Ionicons name="information-circle-outline" size={18} color="#2563EB" />
                <Text style={styles.blueNoticeText}>
                  Your rental will be visible to all UniMart users after publishing.
                </Text>
                <TouchableOpacity onPress={() => setShowInfoBanner(false)} hitSlop={6}>
                  <Ionicons name="close" size={16} color="#60A5FA" />
                </TouchableOpacity>
              </View>
            ) : null}
          </View>
        </ScrollView>

        {/* Sticky Bottom Action Bar */}
        <View style={styles.footer}>
          {isEdit ? (
            <>
              <TouchableOpacity
                style={styles.secondaryFooterBtn}
                onPress={handleBack}
                disabled={isSubmitting}
              >
                <Text style={styles.secondaryFooterText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.primaryFooterBtn, isSubmitting && styles.disabledBtn]}
                onPress={handleSaveChanges}
                disabled={isSubmitting}
              >
                {isSubmitting ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.primaryFooterText}>Save Changes</Text>
                )}
              </TouchableOpacity>
            </>
          ) : (
            <>
              <TouchableOpacity
                style={styles.secondaryFooterBtn}
                onPress={handleSaveDraft}
                disabled={isSubmitting}
              >
                <Text style={styles.secondaryFooterText}>Save as Draft</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.primaryFooterBtn, isSubmitting && styles.disabledBtn]}
                onPress={handlePublish}
                disabled={isSubmitting}
              >
                {isSubmitting ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.primaryFooterText}>Publish Rental</Text>
                )}
              </TouchableOpacity>
            </>
          )}
        </View>
      </KeyboardAvoidingView>

      {/* Availability Date Range Picker */}
      {!isEdit ? (
        <RentalDateRangeModal
          visible={datePickerVisible}
          title="Available Dates"
          showTimes={false}
          startDate={fromDateKey(availability.availableFrom)}
          endDate={fromDateKey(availability.availableUntil)}
          validatePeriod={validateAvailabilityRange}
          onClose={() => setDatePickerVisible(false)}
          onApply={(period) => {
            setAvailability(availabilityFromPicker(period));
          }}
        />
      ) : null}

      {/* Renter Preview Modal */}
      <Modal
        visible={previewVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setPreviewVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Renter Listing Preview</Text>
              <TouchableOpacity
                style={styles.modalCloseBtn}
                onPress={() => setPreviewVisible(false)}
              >
                <Ionicons name="close" size={18} color="#475569" />
              </TouchableOpacity>
            </View>
            <ScrollView style={styles.modalBody} showsVerticalScrollIndicator={false}>
              {photos[0]?.uri ? (
                <Image source={{ uri: photos[0].uri }} style={styles.previewImage} />
              ) : (
                <View style={styles.previewImagePlaceholder}>
                  <Ionicons name="image-outline" size={32} color="#94A3B8" />
                  <Text style={styles.previewPlaceholderText}>No cover photo yet</Text>
                </View>
              )}

              <Text style={styles.previewTitle}>{draft.title.trim() || 'Untitled Rental'}</Text>
              <Text style={styles.previewPrice}>
                {`LKR ${formatLkrText(priceNum)} / day`}
                {isVehicle && mileageLimitEnabled ? ` · ${kmNum} km/day included` : ''}
              </Text>
              <Text style={styles.previewMeta}>
                {`Deposit: ${securityDeposit ? `LKR ${formatLkrText(securityDeposit)}` : 'None'} · Min ${minDays || 1}–${maxDays || 7} days`}
              </Text>

              {freeItems.length > 0 ? (
                <View style={styles.previewSection}>
                  <Text style={styles.previewSectionTitle}>Included Free</Text>
                  <Text style={styles.previewSectionBody}>{freeItems.join(' · ')}</Text>
                </View>
              ) : null}

              {paidAddons.length > 0 ? (
                <View style={styles.previewSection}>
                  <Text style={styles.previewSectionTitle}>Optional Add-ons</Text>
                  {paidAddons.map((a) => (
                    <Text key={a.id} style={styles.previewSectionBody}>
                      {`• ${a.name}: +LKR ${formatLkrText(a.pricePerDay)}/day (max ${a.maxQty})`}
                    </Text>
                  ))}
                </View>
              ) : null}

              <View style={styles.previewSection}>
                <Text style={styles.previewSectionTitle}>
                  {isVehicle ? selectedFuelPolicy.title : 'Return Policy'}
                </Text>
                <Text style={styles.previewSectionBody}>
                  {isVehicle ? selectedFuelPolicy.help : returnRule || 'Standard return condition'}
                </Text>
              </View>

              <View style={styles.previewSection}>
                <Text style={styles.previewSectionTitle}>Pickup Location</Text>
                <Text style={styles.previewSectionBody}>{pickupName || 'Not specified yet'}</Text>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#FFFFFF' },
  flex: { flex: 1 },
  flex1: { flex: 1 },
  flex2: { flex: 2 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, gap: 12 },
  loadingText: { fontSize: 14, color: '#64748B', fontWeight: '500' },
  errorText: { fontSize: 14, color: '#DC2626', textAlign: 'center', fontWeight: '600' },
  primaryBtn: { backgroundColor: '#2563EB', paddingHorizontal: 20, paddingVertical: 10, borderRadius: 10 },
  primaryBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 14 },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    backgroundColor: '#FFFFFF',
  },
  headerIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F8FAFC',
  },
  headerCenter: { alignItems: 'center' },
  headerTitle: { fontSize: 16, fontWeight: '700', color: '#0F172A' },
  headerSubtitle: { fontSize: 11, fontWeight: '600', color: '#94A3B8' },
  previewBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: '#EFF6FF',
  },
  previewBtnText: { fontSize: 12, fontWeight: '700', color: '#2563EB' },

  scroll: { flex: 1, backgroundColor: '#FFFFFF' },
  scrollContent: { padding: 16, paddingBottom: 32, gap: 18 },

  draftBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  draftBannerText: { flex: 1, fontSize: 12, color: '#1E3A8A', fontWeight: '500' },
  draftBannerAction: { fontSize: 12, fontWeight: '700', color: '#2563EB' },

  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  errorBannerText: { flex: 1, fontSize: 12, color: '#991B1B' },
  errorBannerRetry: { fontSize: 12, fontWeight: '700', color: '#DC2626', marginLeft: 8 },

  section: { gap: 4 },
  sectionHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
  sectionLabel: { fontSize: 14, fontWeight: '700', color: '#0F172A' },
  fieldLabel: { fontSize: 12, fontWeight: '700', color: '#1E293B', marginBottom: 6 },
  smallLabel: { fontSize: 11, fontWeight: '600', color: '#334155', marginBottom: 5 },
  requiredStar: { color: '#E11D48' },
  counterText: { fontSize: 11, color: '#64748B', fontWeight: '600' },

  photoStrip: { flexDirection: 'row', gap: 10, paddingVertical: 2 },
  addPhotoTile: {
    width: 82,
    height: 82,
    borderRadius: 14,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#CBD5E1',
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  addPhotoText: { fontSize: 11, fontWeight: '600', color: '#64748B' },
  photoThumbWrap: { width: 82, height: 82, borderRadius: 14, overflow: 'hidden', position: 'relative' },
  photoThumb: { width: '100%', height: '100%' },
  coverBadge: {
    position: 'absolute',
    bottom: 4,
    left: 4,
    backgroundColor: 'rgba(15, 23, 42, 0.78)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  coverBadgeText: { fontSize: 9, fontWeight: '700', color: '#FFFFFF' },
  photoOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(15,23,42,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoFailedOverlay: { backgroundColor: 'rgba(220,38,38,0.72)' },
  photoRetryText: { color: '#FFFFFF', fontSize: 10, fontWeight: '700', marginTop: 2 },
  removePhotoBtn: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
    alignItems: 'center',
    justifyContent: 'center',
  },

  textInput: {
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14,
    fontWeight: '500',
    color: '#0F172A',
  },
  textArea: { minHeight: 84, fontSize: 13, lineHeight: 19 },
  mt10: { marginTop: 10 },
  mt12: { marginTop: 12 },
  mt14: { marginTop: 14 },
  mb4: { marginBottom: 4 },
  pl10: { paddingLeft: 10 },

  typeGrid: { flexDirection: 'row', gap: 8 },
  typeCard: {
    flex: 1,
    paddingVertical: 12,
    paddingHorizontal: 6,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
  },
  typeCardActive: {
    borderColor: '#2563EB',
    backgroundColor: '#EFF6FF',
  },
  typeCardDisabled: { opacity: 0.45 },
  typeCardTitle: { fontSize: 12, fontWeight: '700', color: '#0F172A' },
  typeCardTitleActive: { color: '#1D4ED8' },
  typeCardSub: { fontSize: 10, color: '#64748B', marginTop: 1 },

  subTypeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  pillChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
  },
  pillChipActive: { borderColor: '#2563EB', backgroundColor: '#EFF6FF' },
  pillChipText: { fontSize: 11, fontWeight: '600', color: '#475569' },
  pillChipTextActive: { color: '#1D4ED8' },

  cardSlate: {
    padding: 14,
    borderRadius: 16,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 12,
  },
  cardWhite: {
    padding: 14,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  cardHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardTitle: { fontSize: 14, fontWeight: '700', color: '#0F172A' },
  cardSubtitle: { fontSize: 11, color: '#64748B', marginTop: 2, marginBottom: 10 },
  currencyLabel: { fontSize: 11, fontWeight: '600', color: '#64748B' },

  twoColRow: { flexDirection: 'row', gap: 10 },
  colHalf: { flex: 1 },
  prefixInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 10,
  },
  inputPrefix: { fontSize: 11, fontWeight: '700', color: '#94A3B8', marginRight: 4 },
  inputSuffix: { fontSize: 11, fontWeight: '600', color: '#94A3B8', marginLeft: 4 },
  prefixInput: { flex: 1, paddingVertical: 9, fontSize: 14, fontWeight: '700', color: '#0F172A' },
  whiteBoxInput: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  softInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 12,
    fontWeight: '600',
    color: '#0F172A',
  },

  cardDividerSection: { paddingTop: 12, borderTopWidth: 1, borderTopColor: '#E2E8F0', marginTop: 12 },
  toggleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  toggleTextWrap: { flex: 1 },
  toggleTitle: { fontSize: 12, fontWeight: '700', color: '#0F172A' },
  toggleSub: { fontSize: 11, color: '#64748B', marginTop: 1 },

  mileagePreviewPill: {
    marginTop: 10,
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
  },
  mileagePreviewText: { fontSize: 11, fontWeight: '600', color: '#1D4ED8' },

  segmentRow: { flexDirection: 'row', gap: 6 },
  segmentBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
  },
  segmentBtnActive: { borderColor: '#2563EB', backgroundColor: '#EFF6FF' },
  segmentBtnText: { fontSize: 12, fontWeight: '600', color: '#475569' },
  segmentBtnTextActive: { color: '#1D4ED8', fontWeight: '700' },

  fuelGrid: { flexDirection: 'row', gap: 6 },
  fuelBtn: {
    flex: 1,
    paddingVertical: 9,
    paddingHorizontal: 6,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
  },
  fuelBtnActive: { borderColor: '#2563EB', backgroundColor: '#EFF6FF' },
  fuelBtnText: { fontSize: 11, fontWeight: '700', color: '#475569', textAlign: 'center' },
  fuelBtnTextActive: { color: '#1D4ED8' },
  amberHelpBox: {
    marginTop: 8,
    padding: 10,
    borderRadius: 10,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  amberHelpText: { fontSize: 11, color: '#92400E', lineHeight: 16 },
  amberInput: {
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 12,
    fontWeight: '500',
    color: '#78350F',
  },

  helmetQuickBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 10,
    borderRadius: 12,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    marginBottom: 10,
  },
  helmetQuickLabel: { fontSize: 12, fontWeight: '700', color: '#064E3B' },
  helmetBtnsRow: { flexDirection: 'row', gap: 6 },
  helmetCountBtn: {
    width: 32,
    height: 28,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#A7F3D0',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  helmetCountBtnActive: { backgroundColor: '#059669', borderColor: '#059669' },
  helmetCountText: { fontSize: 12, fontWeight: '700', color: '#065F46' },
  helmetCountTextActive: { color: '#FFFFFF' },

  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 },
  freeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  freeChipText: { fontSize: 11, fontWeight: '700', color: '#065F46' },

  inlineAddRow: { flexDirection: 'row', gap: 8 },
  inlineInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 12,
    color: '#0F172A',
  },
  greenAddBtn: {
    backgroundColor: '#059669',
    paddingHorizontal: 14,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  greenAddBtnText: { fontSize: 12, fontWeight: '700', color: '#FFFFFF' },

  paidAddonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 10,
    borderRadius: 10,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 8,
  },
  paidAddonName: { fontSize: 12, fontWeight: '700', color: '#0F172A' },
  paidAddonMeta: { fontSize: 11, color: '#64748B', marginTop: 1 },

  addAddonCard: {
    padding: 10,
    borderRadius: 12,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 8,
  },
  addonBottomRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  maxQtyWrap: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  maxQtyLabel: { fontSize: 12, color: '#475569' },
  maxQtyInput: {
    width: 44,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 8,
    paddingVertical: 4,
    textAlign: 'center',
    fontSize: 12,
    fontWeight: '700',
    color: '#0F172A',
  },
  darkAddBtn: {
    backgroundColor: '#0F172A',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  darkAddBtnText: { fontSize: 12, fontWeight: '700', color: '#FFFFFF' },

  linkText: { fontSize: 12, fontWeight: '700', color: '#2563EB' },
  availSummaryBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
  },
  availSummaryText: { fontSize: 12, fontWeight: '600', color: '#334155' },

  locationInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    paddingHorizontal: 12,
  },
  locationInput: { flex: 1, paddingVertical: 11, fontSize: 13, fontWeight: '500', color: '#0F172A' },
  mapPickerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
    paddingVertical: 6,
  },
  mapPickerBtnText: { fontSize: 12, fontWeight: '600', color: '#2563EB' },

  blueNoticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 14,
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  blueNoticeText: { flex: 1, fontSize: 12, color: '#1E3A8A', lineHeight: 17 },

  footer: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  secondaryFooterBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#2563EB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryFooterText: { fontSize: 14, fontWeight: '700', color: '#2563EB' },
  primaryFooterBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 12,
    backgroundColor: '#2563EB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryFooterText: { fontSize: 14, fontWeight: '700', color: '#FFFFFF' },
  disabledBtn: { opacity: 0.6 },

  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 18,
    maxHeight: '85%',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  modalTitle: { fontSize: 15, fontWeight: '700', color: '#0F172A' },
  modalCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBody: { paddingTop: 14 },
  previewImage: { width: '100%', height: 180, borderRadius: 14, marginBottom: 12 },
  previewImagePlaceholder: {
    width: '100%',
    height: 140,
    borderRadius: 14,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  previewPlaceholderText: { fontSize: 12, color: '#94A3B8', marginTop: 4 },
  previewTitle: { fontSize: 17, fontWeight: '800', color: '#0F172A' },
  previewPrice: { fontSize: 14, fontWeight: '700', color: '#2563EB', marginTop: 4 },
  previewMeta: { fontSize: 12, color: '#64748B', marginTop: 2 },
  previewSection: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  previewSectionTitle: { fontSize: 12, fontWeight: '700', color: '#0F172A', marginBottom: 3 },
  previewSectionBody: { fontSize: 12, color: '#475569', lineHeight: 18 },
});
