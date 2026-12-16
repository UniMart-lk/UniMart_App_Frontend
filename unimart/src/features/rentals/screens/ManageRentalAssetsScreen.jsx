import React, { useCallback, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Alert,
  Modal,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import RentalAssetSummary, { AssetStatusBadge } from '../components/RentalAssetSummary';
import AssetListEditor from '../components/AssetListEditor';
import {
  ASSET_IDENTIFIER_MAX_LENGTH,
  ASSET_NOTES_MAX_LENGTH,
  ASSET_STATUSES,
  findAssetListProblem,
  getAssetStatusLabel,
  isDuplicateAssetIdentifier,
  toAssetRequestList,
  validateAssetIdentifier,
  validateAssetNotes,
} from '../utils/rentalAssets';
import {
  addRentalAssets,
  deleteRentalAsset,
  getCurrentProviderId,
  getLoadedRental,
  getRentalById,
  getRentalErrorMessage,
  updateRentalAsset,
} from '../services/rentalService';

// Temporary keys for assets being added on this screen (never sent to the backend)
let lastNewAssetKey = 0;
const createNewAssetKey = () => `new-asset-${++lastNewAssetKey}`;

const assetWord = (count) => (count === 1 ? 'asset' : 'assets');
const identifierOf = (asset) => (typeof asset?.assetIdentifier === 'string' ? asset.assetIdentifier : '');

/**
 * Form for changing one saved asset's identifier, status and notes
 * Shown in a modal; only the changed fields are sent (PATCH /api/rentals/:id/assets/:assetId).
 */
function EditAssetModal({ asset, otherIdentifiers, isSaving, onCancel, onSave }) {
  const [identifier, setIdentifier] = useState(identifierOf(asset));
  const [status, setStatus] = useState(asset.status);
  const [notes, setNotes] = useState(typeof asset.notes === 'string' ? asset.notes : '');

  const identifierCheck = validateAssetIdentifier(identifier);
  const identifierError = !identifierCheck.isValid
    ? identifierCheck.error
    : isDuplicateAssetIdentifier(identifier, otherIdentifiers)
      ? 'Another asset of this listing already uses this identifier.'
      : null;
  const notesError = validateAssetNotes(notes).error;
  const canSave = !identifierError && !notesError && !isSaving;

  const handleSave = () => {
    if (!canSave) return;
    const changes = {};
    if (identifierCheck.value !== identifierOf(asset).trim()) changes.assetIdentifier = identifierCheck.value;
    if (status !== asset.status) changes.status = status;
    const notesValue = validateAssetNotes(notes).value;
    if (notesValue !== (typeof asset.notes === 'string' && asset.notes.trim() ? asset.notes.trim() : null)) {
      changes.notes = notesValue;
    }
    onSave(changes);
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={isSaving ? () => {} : onCancel}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.modalBackdrop}>
        <View style={styles.modalSheet}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Edit Asset</Text>
            <TouchableOpacity
              onPress={onCancel}
              disabled={isSaving}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Close without saving"
            >
              <Ionicons name="close" size={24} color="#64748B" />
            </TouchableOpacity>
          </View>

          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <Text style={styles.inputLabel}>
              Asset Identifier <Text style={styles.requiredStar}>*</Text>
            </Text>
            <View style={[styles.inputContainer, identifierError && styles.inputInvalid]}>
              <TextInput
                style={styles.textInput}
                value={identifier}
                onChangeText={setIdentifier}
                autoCorrect={false}
                editable={!isSaving}
                accessibilityLabel="Asset identifier"
                accessibilityHint={`Required, up to ${ASSET_IDENTIFIER_MAX_LENGTH} characters`}
              />
            </View>
            {identifierError ? (
              <Text style={styles.errorText} accessibilityRole="alert">
                {identifierError}
              </Text>
            ) : null}

            <Text style={[styles.inputLabel, styles.fieldSpacing]}>Status</Text>
            <View style={styles.chipRow} accessibilityLabel="Asset status">
              {ASSET_STATUSES.map((value) => {
                const selected = value === status;
                return (
                  <TouchableOpacity
                    key={value}
                    style={[styles.chip, selected && styles.chipActive]}
                    onPress={() => setStatus(value)}
                    disabled={isSaving}
                    activeOpacity={0.7}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                  >
                    <Text style={[styles.chipText, selected && styles.chipTextActive]}>{getAssetStatusLabel(value)}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={[styles.inputLabel, styles.fieldSpacing]}>
              Notes <Text style={styles.optionalTag}>(optional)</Text>
            </Text>
            <View style={[styles.inputContainer, styles.textAreaContainer, notesError && styles.inputInvalid]}>
              <TextInput
                style={styles.textArea}
                value={notes}
                onChangeText={setNotes}
                multiline
                textAlignVertical="top"
                editable={!isSaving}
                accessibilityLabel="Asset notes"
                accessibilityHint={`Optional, up to ${ASSET_NOTES_MAX_LENGTH} characters`}
              />
            </View>
            {notesError ? (
              <Text style={styles.errorText} accessibilityRole="alert">
                {notesError}
              </Text>
            ) : null}
          </ScrollView>

          <View style={styles.modalActions}>
            <TouchableOpacity
              style={[styles.secondaryButton, styles.modalButton]}
              onPress={onCancel}
              disabled={isSaving}
              activeOpacity={0.8}
              accessibilityRole="button"
            >
              <Text style={styles.secondaryButtonText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.primaryButton, styles.modalButton, !canSave && styles.primaryButtonDisabled]}
              onPress={handleSave}
              disabled={!canSave}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityState={{ disabled: !canSave, busy: isSaving }}
              accessibilityLabel={isSaving ? 'Saving asset' : 'Save asset'}
            >
              {isSaving ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Text style={styles.primaryButtonText}>Save</Text>}
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/**
 * Inventory of one rental listing for its owner: availability counts, every physical asset, and adding,
 * editing and deleting assets with the backend's asset endpoints. The list is reloaded from the backend
 * after every change, so counts always match what is saved.
 * @param {object} props
 * @param {number|null} props.rentalId
 */
export default function ManageRentalAssetsScreen({ rentalId }) {
  const router = useRouter();

  // A copy loaded earlier (feed, details) is shown straight away when it already has asset records
  const [rental, setRental] = useState(() => {
    const cached = rentalId === null ? null : getLoadedRental(rentalId);
    return cached && Array.isArray(cached.assets) ? cached : null;
  });
  const [loading, setLoading] = useState(rentalId !== null);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState(rentalId === null ? 'This link does not point to a rental listing.' : null);
  const [isOwner, setIsOwner] = useState(null);

  // One change at a time: 'add', 'edit' or `delete-<id>`; the ref blocks repeated taps before React re-renders
  const [busyAction, setBusyAction] = useState(null);
  const busyRef = useRef(false);

  // Assets being added (not saved yet), and the saved asset being edited
  const [newAssets, setNewAssets] = useState(null);
  const [showNewAssetErrors, setShowNewAssetErrors] = useState(false);
  const [editingAsset, setEditingAsset] = useState(null);

  const requestIdRef = useRef(0);

  const load = useCallback(
    async ({ pullToRefresh = false } = {}) => {
      if (rentalId === null) return;
      const requestId = ++requestIdRef.current;
      if (pullToRefresh) setRefreshing(true);
      else setLoading(true);
      setLoadError(null);
      try {
        const [fresh, providerId] = await Promise.all([getRentalById(rentalId), getCurrentProviderId()]);
        if (requestId !== requestIdRef.current) return;
        setRental(fresh);
        setIsOwner(providerId !== null && fresh.provider?.id === providerId);
      } catch (error) {
        if (requestId !== requestIdRef.current) return;
        setLoadError(getRentalErrorMessage(error, 'Could not load the assets. Please try again.'));
      } finally {
        if (requestId === requestIdRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [rentalId]
  );

  // Loaded every time the screen comes into view; responses after it leaves are ignored
  useFocusEffect(
    useCallback(() => {
      load();
      return () => {
        requestIdRef.current += 1;
      };
    }, [load])
  );

  const goBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace(rentalId === null ? '/rentals' : { pathname: '/rentalDetails', params: { id: String(rentalId) } });
    }
  };

  // Runs one change with a busy state, then reloads the list; failures show the backend's reason when it gives one
  const runChange = async (action, send, successTitle, successMessage, failureTitle, fallback) => {
    if (busyRef.current) return false;
    busyRef.current = true;
    setBusyAction(action);
    try {
      await send();
      await load();
      Alert.alert(successTitle, successMessage);
      return true;
    } catch (error) {
      Alert.alert(failureTitle, getRentalErrorMessage(error, fallback));
      return false;
    } finally {
      busyRef.current = false;
      setBusyAction(null);
    }
  };

  const assets = Array.isArray(rental?.assets) ? rental.assets : [];
  const savedIdentifiers = assets.map(identifierOf);

  // ---------- add ----------
  const startAdding = () => {
    setShowNewAssetErrors(false);
    setNewAssets([{ key: createNewAssetKey(), assetIdentifier: '', notes: '' }]);
  };
  const addNewAsset = () => {
    const key = createNewAssetKey();
    setNewAssets((current) => [...(current ?? []), { key, assetIdentifier: '', notes: '' }]);
    return key;
  };
  const updateNewAsset = (key, changes) => {
    setNewAssets((current) =>
      (current ?? []).map((asset) =>
        asset.key === key
          ? {
              ...asset,
              ...('assetIdentifier' in changes && { assetIdentifier: String(changes.assetIdentifier ?? '') }),
              ...('notes' in changes && { notes: String(changes.notes ?? '') }),
            }
          : asset
      )
    );
  };
  const removeNewAsset = (key) => setNewAssets((current) => (current ?? []).filter((asset) => asset.key !== key));

  const saveNewAssets = async () => {
    const problem = findAssetListProblem(newAssets, savedIdentifiers);
    if (problem) {
      if (newAssets.length > 0) setShowNewAssetErrors(true);
      Alert.alert('Invalid Asset', problem);
      return;
    }
    const count = newAssets.length;
    const saved = await runChange(
      'add',
      () => addRentalAssets(rentalId, toAssetRequestList(newAssets)),
      count === 1 ? 'Asset Added' : 'Assets Added',
      `${count} ${assetWord(count)} added to this listing.`,
      'Could Not Add Assets',
      'The assets could not be added. Please try again.'
    );
    if (saved) setNewAssets(null);
  };

  // ---------- edit ----------
  const saveAssetChanges = async (changes) => {
    if (Object.keys(changes).length === 0) {
      setEditingAsset(null);
      return;
    }
    const saved = await runChange(
      'edit',
      () => updateRentalAsset(rentalId, editingAsset.id, changes),
      'Asset Updated',
      'Your changes have been saved.',
      'Could Not Update Asset',
      'The asset could not be updated. Please try again.'
    );
    if (saved) setEditingAsset(null);
  };

  // ---------- delete ----------
  const confirmDelete = (asset) => {
    if (busyRef.current) return;
    const name = identifierOf(asset).trim() || 'this asset';
    Alert.alert(
      'Delete Asset?',
      `"${name}" will be removed from this listing. This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () =>
            runChange(
              `delete-${asset.id}`,
              () => deleteRentalAsset(rentalId, asset.id),
              'Asset Deleted',
              `"${name}" has been removed.`,
              "Can't Delete Asset",
              'The asset could not be deleted. Please try again.'
            ),
        },
      ],
      { cancelable: true }
    );
  };

  const header = (
    <View style={styles.header}>
      <TouchableOpacity onPress={goBack} style={styles.backButton} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel="Go back">
        <Ionicons name="arrow-back" size={24} color="#0F172A" />
      </TouchableOpacity>
      <View style={styles.headerTextWrap}>
        <Text style={styles.headerTitle}>Manage Assets</Text>
        {rental?.title ? (
          <Text style={styles.headerSubtitle} numberOfLines={1}>
            {rental.title}
          </Text>
        ) : null}
      </View>
      <View style={styles.headerRightPlaceholder} />
    </View>
  );

  if (!rental) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        <StatusBar style="dark" />
        {header}
        <View style={styles.centered}>
          {loading ? (
            <>
              <ActivityIndicator size="large" color="#2563EB" />
              <Text style={styles.statusText}>Loading assets...</Text>
            </>
          ) : (
            <>
              <Ionicons name="alert-circle-outline" size={44} color="#94A3B8" />
              <Text style={styles.statusTitle}>{"Couldn't load the assets"}</Text>
              <Text style={styles.statusText}>{loadError || 'Please try again.'}</Text>
              {rentalId !== null ? (
                <TouchableOpacity style={[styles.primaryButton, styles.retryButton]} onPress={() => load()} accessibilityRole="button">
                  <Text style={styles.primaryButtonText}>Try Again</Text>
                </TouchableOpacity>
              ) : null}
            </>
          )}
        </View>
      </SafeAreaView>
    );
  }

  // Changes are offered to the owner only; the backend checks ownership again for every request
  const canManage = isOwner === true;
  const isBusy = busyAction !== null;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <StatusBar style="dark" />
      {header}

      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load({ pullToRefresh: true })} colors={['#2563EB']} />}
        >
          {loadError ? (
            <View style={styles.banner} accessibilityRole="alert">
              <Text style={styles.bannerText}>{`Couldn't refresh the assets. ${loadError}`}</Text>
            </View>
          ) : null}

          {isOwner === false ? (
            <View style={styles.banner} accessibilityRole="alert">
              <Text style={styles.bannerText}>Only the owner of this listing can change its assets.</Text>
            </View>
          ) : null}

          {assets.length > 0 ? (
            <RentalAssetSummary assets={assets} title="Availability" style={styles.section} />
          ) : (
            <View style={styles.emptyState}>
              <Ionicons name="cube-outline" size={28} color="#94A3B8" />
              <Text style={styles.emptyTitle}>No physical assets yet</Text>
              <Text style={styles.emptyText}>Add the items renters can book under this listing.</Text>
            </View>
          )}

          {assets.length > 0 ? (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Assets ({assets.length})</Text>
              {assets.map((asset) => {
                const name = identifierOf(asset).trim() || `Asset ${asset.id}`;
                const deleting = busyAction === `delete-${asset.id}`;
                return (
                  <View key={asset.id} style={styles.assetCard}>
                    <View style={styles.assetHeader}>
                      <Text style={styles.assetName} numberOfLines={2}>
                        {name}
                      </Text>
                      <AssetStatusBadge status={asset.status} />
                    </View>
                    {typeof asset.notes === 'string' && asset.notes.trim() ? (
                      <Text style={styles.assetNotes}>{asset.notes.trim()}</Text>
                    ) : null}
                    {canManage ? (
                      <View style={styles.assetActions}>
                        <TouchableOpacity
                          style={styles.assetActionButton}
                          onPress={() => setEditingAsset(asset)}
                          disabled={isBusy}
                          activeOpacity={0.7}
                          accessibilityRole="button"
                          accessibilityLabel={`Edit ${name}`}
                        >
                          <Ionicons name="create-outline" size={16} color="#2563EB" style={styles.actionIcon} />
                          <Text style={styles.editText}>Edit</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.assetActionButton}
                          onPress={() => confirmDelete(asset)}
                          disabled={isBusy}
                          activeOpacity={0.7}
                          accessibilityRole="button"
                          accessibilityLabel={`Delete ${name}`}
                          accessibilityState={{ busy: deleting }}
                        >
                          {deleting ? (
                            <ActivityIndicator size="small" color="#DC2626" />
                          ) : (
                            <>
                              <Ionicons name="trash-outline" size={16} color="#DC2626" style={styles.actionIcon} />
                              <Text style={styles.deleteText}>Delete</Text>
                            </>
                          )}
                        </TouchableOpacity>
                      </View>
                    ) : null}
                  </View>
                );
              })}
            </View>
          ) : null}

          {canManage && newAssets ? (
            <View style={styles.section}>
              <AssetListEditor
                assets={newAssets}
                onAddAsset={addNewAsset}
                onUpdateAsset={updateNewAsset}
                onRemoveAsset={removeNewAsset}
                reservedIdentifiers={savedIdentifiers}
                showAllErrors={showNewAssetErrors}
                title="New Assets"
                helperText="Each new asset starts as Available. Identifiers must be different from this listing's other assets."
              />
              <View style={styles.formActions}>
                <TouchableOpacity
                  style={[styles.secondaryButton, styles.formButton]}
                  onPress={() => setNewAssets(null)}
                  disabled={isBusy}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                >
                  <Text style={styles.secondaryButtonText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.primaryButton, styles.formButton, isBusy && styles.primaryButtonDisabled]}
                  onPress={saveNewAssets}
                  disabled={isBusy}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityState={{ busy: busyAction === 'add' }}
                  accessibilityLabel={busyAction === 'add' ? 'Saving assets' : 'Save new assets'}
                >
                  {busyAction === 'add' ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.primaryButtonText}>
                      Save {newAssets.length} {assetWord(newAssets.length)}
                    </Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>

      {canManage && !newAssets ? (
        <View style={styles.bottomBar}>
          <TouchableOpacity
            style={[styles.primaryButton, styles.bottomButton, isBusy && styles.primaryButtonDisabled]}
            onPress={startAdding}
            disabled={isBusy}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Add assets"
          >
            <Ionicons name="add-circle-outline" size={20} color="#FFFFFF" style={styles.actionIcon} />
            <Text style={styles.primaryButtonText}>Add Assets</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {editingAsset ? (
        <EditAssetModal
          asset={editingAsset}
          otherIdentifiers={assets.filter((asset) => asset.id !== editingAsset.id).map(identifierOf)}
          isSaving={busyAction === 'edit'}
          onCancel={() => setEditingAsset(null)}
          onSave={saveAssetChanges}
        />
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  flex: {
    flex: 1,
  },
  header: {
    height: 60,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  backButton: {
    padding: 6,
    marginLeft: -6,
  },
  headerTextWrap: {
    flex: 1,
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
  },
  headerSubtitle: {
    fontSize: 12,
    color: '#64748B',
  },
  headerRightPlaceholder: {
    width: 36,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 32,
  },
  section: {
    marginBottom: 20,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 12,
  },
  banner: {
    marginBottom: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: '#FEF2F2',
  },
  bannerText: {
    fontSize: 13,
    color: '#B91C1C',
  },
  emptyState: {
    alignItems: 'center',
    paddingVertical: 28,
    paddingHorizontal: 16,
    marginBottom: 20,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  emptyTitle: {
    marginTop: 8,
    fontSize: 15,
    fontWeight: '600',
    color: '#0F172A',
  },
  emptyText: {
    marginTop: 4,
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
  },
  assetCard: {
    padding: 14,
    marginBottom: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  assetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  assetName: {
    flex: 1,
    marginRight: 10,
    fontSize: 15,
    fontWeight: '600',
    color: '#0F172A',
  },
  assetNotes: {
    marginTop: 6,
    fontSize: 13,
    color: '#64748B',
  },
  assetActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: 8,
    gap: 4,
  },
  assetActionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 40,
    minWidth: 72,
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  actionIcon: {
    marginRight: 6,
  },
  editText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#2563EB',
  },
  deleteText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#DC2626',
  },
  formActions: {
    flexDirection: 'row',
    marginTop: 12,
    gap: 12,
  },
  formButton: {
    flex: 1,
  },
  bottomBar: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderColor: '#E2E8F0',
  },
  bottomButton: {
    flexDirection: 'row',
  },
  primaryButton: {
    minHeight: 48,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    backgroundColor: '#2563EB',
  },
  primaryButtonDisabled: {
    backgroundColor: '#93C5FD',
  },
  primaryButtonText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  secondaryButton: {
    minHeight: 48,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    borderWidth: 1.5,
    borderColor: '#2563EB',
    backgroundColor: '#FFFFFF',
  },
  secondaryButtonText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#2563EB',
  },
  retryButton: {
    marginTop: 20,
    paddingHorizontal: 32,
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
  // ---------- edit modal ----------
  modalBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
  },
  modalSheet: {
    maxHeight: '90%',
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 24,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    backgroundColor: '#FFFFFF',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
  },
  modalActions: {
    flexDirection: 'row',
    marginTop: 16,
    gap: 12,
  },
  modalButton: {
    flex: 1,
  },
  inputLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#0F172A',
    marginBottom: 8,
  },
  fieldSpacing: {
    marginTop: 16,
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
  inputInvalid: {
    borderColor: '#EF4444',
  },
  textInput: {
    flex: 1,
    fontSize: 15,
    color: '#0F172A',
    paddingVertical: 10,
  },
  textAreaContainer: {
    minHeight: 80,
    alignItems: 'flex-start',
    paddingVertical: 10,
  },
  textArea: {
    flex: 1,
    fontSize: 15,
    color: '#0F172A',
    width: '100%',
    minHeight: 60,
  },
  errorText: {
    marginTop: 4,
    fontSize: 13,
    fontWeight: '500',
    color: '#DC2626',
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
});
