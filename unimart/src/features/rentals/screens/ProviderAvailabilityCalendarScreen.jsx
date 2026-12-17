import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Alert,
  useColorScheme,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import {
  createBlackout,
  deleteBlackout,
  getBlackoutDeleteErrorMessage,
  getBlackoutErrorMessage,
  getLoadedRental,
  getRentalAvailability,
  getRentalById,
  getRentalErrorMessage,
  listBlackouts,
} from '../services/rentalService';
import { AssetStatusBadge } from '../components/RentalAssetSummary';
import {
  BLACKOUT_REASON_MAX_LENGTH,
  DAY_STATUSES,
  DAY_STATUS_LABELS,
  EMPTY_RANGE,
  WEEKDAYS,
  buildMonthCells,
  countRangeDays,
  currentMonth,
  findDay,
  formatBlackoutPeriod,
  formatDateKey,
  formatMonthLabel,
  formatRangePeriod,
  getDeviceTimeZone,
  isRangeComplete,
  nextRangeSelection,
  normalizeAvailability,
  rangeRole,
  rangeToApiPeriod,
  shiftMonth,
  summarizeMonth,
  toDateKey,
  validateBlackoutDraft,
} from '../utils/availabilityCalendar';
// Day statuses and counts come from GET /api/rentals/listings/:id/availability (no mock data on this screen)

// UniMart colours (light) and their dark counterparts; status colours follow the renter calendar's soft tones
const PALETTES = {
  light: {
    background: '#F8FAFC',
    surface: '#FFFFFF',
    border: '#E2E8F0',
    text: '#0F172A',
    textSecondary: '#64748B',
    textMuted: '#94A3B8',
    primary: '#2563EB',
    primaryDark: '#1D4ED8',
    primarySoft: '#EFF6FF',
    navButton: '#FFFFFF',
    inputBackground: '#FFFFFF',
    noData: { background: '#FFFFFF', text: '#94A3B8', dot: '#E2E8F0' },
    danger: '#B91C1C',
    dangerSoft: '#FEF2F2',
    success: '#166534',
    successSoft: '#F0FDF4',
    status: {
      AVAILABLE: { background: '#DCFCE7', text: '#166534', dot: '#16A34A' },
      PARTIALLY_AVAILABLE: { background: '#FEF3C7', text: '#92400E', dot: '#F59E0B' },
      BOOKED: { background: '#FEE2E2', text: '#B91C1C', dot: '#DC2626' },
      BLACKOUT: { background: '#CBD5E1', text: '#334155', dot: '#64748B' },
      UNAVAILABLE: { background: '#F1F5F9', text: '#94A3B8', dot: '#CBD5E1' },
    },
  },
  dark: {
    background: '#0B1120',
    surface: '#111827',
    border: '#1F2937',
    text: '#F1F5F9',
    textSecondary: '#94A3B8',
    textMuted: '#64748B',
    primary: '#3B82F6',
    primaryDark: '#1E40AF',
    primarySoft: '#172554',
    navButton: '#1F2937',
    inputBackground: '#0F172A',
    noData: { background: '#111827', text: '#475569', dot: '#1F2937' },
    danger: '#FCA5A5',
    dangerSoft: '#450A0A',
    success: '#86EFAC',
    successSoft: '#052E16',
    status: {
      AVAILABLE: { background: '#14532D', text: '#BBF7D0', dot: '#22C55E' },
      PARTIALLY_AVAILABLE: { background: '#78350F', text: '#FDE68A', dot: '#F59E0B' },
      BOOKED: { background: '#7F1D1D', text: '#FECACA', dot: '#EF4444' },
      BLACKOUT: { background: '#475569', text: '#E2E8F0', dot: '#94A3B8' },
      UNAVAILABLE: { background: '#1E293B', text: '#64748B', dot: '#475569' },
    },
  },
};

const assetWord = (count) => (count === 1 ? 'asset' : 'assets');
const dayWord = (count) => (count === 1 ? 'day' : 'days');

function Legend({ colors, showRange }) {
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Text style={[styles.cardTitle, { color: colors.text }]}>Legend</Text>
      <View style={styles.legendGrid}>
        {DAY_STATUSES.map((status) => (
          <View key={status} style={styles.legendItem}>
            <View style={[styles.legendSwatch, { backgroundColor: colors.status[status].background, borderColor: colors.status[status].dot }]} />
            <Text style={[styles.legendText, { color: colors.textSecondary }]}>{DAY_STATUS_LABELS[status]}</Text>
          </View>
        ))}
        <View style={styles.legendItem}>
          <View style={[styles.legendSwatch, styles.legendToday, { borderColor: colors.primary, backgroundColor: colors.primarySoft }]} />
          <Text style={[styles.legendText, { color: colors.textSecondary }]}>Today</Text>
        </View>
        {showRange ? (
          <>
            <View style={styles.legendItem}>
              <View style={[styles.legendSwatch, { backgroundColor: colors.primary, borderColor: colors.primaryDark }]} />
              <Text style={[styles.legendText, { color: colors.textSecondary }]}>Start / end</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.legendSwatch, { backgroundColor: colors.primarySoft, borderColor: colors.primary }]} />
              <Text style={[styles.legendText, { color: colors.textSecondary }]}>Selected range</Text>
            </View>
          </>
        ) : null}
      </View>
    </View>
  );
}

function SummaryTile({ label, value, colors, accent }) {
  return (
    <View style={[styles.summaryTile, { backgroundColor: accent?.background ?? colors.primarySoft }]}>
      <Text style={[styles.summaryValue, { color: accent?.text ?? colors.primary }]}>{value}</Text>
      <Text style={[styles.summaryLabel, { color: accent?.text ?? colors.primary }]}>{label}</Text>
    </View>
  );
}

function CountRow({ label, value, total, colors, dot }) {
  return (
    <View style={styles.countRow}>
      <View style={[styles.countDot, { backgroundColor: dot }]} />
      <Text style={[styles.countLabel, { color: colors.textSecondary }]}>{label}</Text>
      <Text style={[styles.countValue, { color: colors.text }]}>
        {value} of {total}
      </Text>
    </View>
  );
}

/**
 * Provider's monthly availability calendar for one of their listings (UNI-306)
 * Shows each day's status across the listing's assets, a legend, month totals and the selected day's details.
 * Task 1: data comes from local mock data in the backend response shape; selecting a day is display only.
 * @param {object} props
 * @param {number|null} props.rentalId
 */
export default function ProviderAvailabilityCalendarScreen({ rentalId }) {
  const router = useRouter();
  const colors = PALETTES[useColorScheme() === 'dark' ? 'dark' : 'light'];
  const isDark = colors === PALETTES.dark;

  // Opens on the device's current month, so the calendar never shows a stale month
  const [visibleMonth, setVisibleMonth] = useState(() => currentMonth());
  const now = new Date();
  const todayKey = toDateKey(now.getFullYear(), now.getMonth() + 1, now.getDate());
  const isCurrentMonth = visibleMonth.year === now.getFullYear() && visibleMonth.month === now.getMonth() + 1;
  // Today is selected while its month is shown; another month starts with nothing selected
  const [selectedDateKey, setSelectedDateKey] = useState(todayKey);

  // Block Dates: selection mode, the range being picked (date keys, kept while changing months) and the period held
  // after Continue for the next step (choosing the asset and reason). Nothing is saved anywhere yet.
  const [isSelectingRange, setIsSelectingRange] = useState(false);
  const [range, setRange] = useState(EMPTY_RANGE);
  const [heldRange, setHeldRange] = useState(null);
  const rangeIsComplete = isRangeComplete(range);
  const rangePeriod = formatRangePeriod(range);

  // Blackout request (Ready to Block card): the listing's real assets, the chosen asset and reason, and saving state
  const [assets, setAssets] = useState([]);
  const [assetsState, setAssetsState] = useState({ loading: rentalId !== null, error: rentalId === null ? 'This link does not point to a rental listing.' : null });
  const [loadedTitle, setLoadedTitle] = useState(null);
  const [selectedAssetId, setSelectedAssetId] = useState(null);
  const [reason, setReason] = useState('');
  const [showDraftErrors, setShowDraftErrors] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const savingRef = useRef(false);
  const [saveError, setSaveError] = useState(null);
  const [successMessage, setSuccessMessage] = useState(null);
  // Saved blackout periods of the listing (real data), shown on the calendar and in the Blocked Periods card
  const [savedBlackouts, setSavedBlackouts] = useState([]);
  const [blackoutsError, setBlackoutsError] = useState(null);
  const [assetsRequest, setAssetsRequest] = useState(0);
  const [blackoutsRequest, setBlackoutsRequest] = useState(0);
  // Unblock: the period being removed (one at a time; the ref blocks repeated taps before React re-renders),
  // a message per period whose removal failed, and the last success message
  const [deletingBlackoutId, setDeletingBlackoutId] = useState(null);
  const deletingRef = useRef(false);
  const [deleteErrors, setDeleteErrors] = useState({});
  const [unblockMessage, setUnblockMessage] = useState(null);

  // Assets come from the rental details request; state only changes once it has finished
  useEffect(() => {
    if (rentalId === null) return undefined;
    let active = true;
    getRentalById(rentalId).then(
      (rental) => {
        if (!active) return;
        setAssets(Array.isArray(rental.assets) ? rental.assets : []);
        setLoadedTitle(typeof rental.title === 'string' ? rental.title.trim() : null);
        setAssetsState({ loading: false, error: null });
      },
      (error) => {
        if (!active) return;
        setAssetsState({ loading: false, error: getRentalErrorMessage(error, "Couldn't load this listing's assets.") });
      }
    );
    return () => {
      active = false;
    };
  }, [rentalId, assetsRequest]);

  useEffect(() => {
    if (rentalId === null) return undefined;
    let active = true;
    listBlackouts(rentalId).then(
      (list) => {
        if (!active) return;
        setSavedBlackouts(list);
        setBlackoutsError(null);
      },
      (error) => {
        if (!active) return;
        setBlackoutsError(getBlackoutErrorMessage(error));
      }
    );
    return () => {
      active = false;
    };
  }, [rentalId, blackoutsRequest]);

  const retryAssets = () => {
    setAssetsState({ loading: true, error: null });
    setAssetsRequest((n) => n + 1);
  };

  // Availability of the visible month from the API. A response is kept with its month, and only shown while that
  // month is visible, so a slow response for a month the provider has left never paints the wrong month.
  const timeZone = useMemo(() => getDeviceTimeZone(), []);
  const [availability, setAvailability] = useState(null);
  const [availabilityError, setAvailabilityError] = useState(null);
  const [availabilityRequest, setAvailabilityRequest] = useState(0);
  const availabilityRequestIdRef = useRef(0);
  useEffect(() => {
    if (rentalId === null) return undefined;
    const requestId = ++availabilityRequestIdRef.current;
    const { year, month } = visibleMonth;
    getRentalAvailability(rentalId, month, year, timeZone).then(
      (data) => {
        // A newer request (another month, a refresh or a retry) has started: this response is outdated
        if (requestId !== availabilityRequestIdRef.current) return;
        setAvailability({ year, month, data: normalizeAvailability(data) });
        setAvailabilityError(null);
      },
      (error) => {
        if (requestId !== availabilityRequestIdRef.current) return;
        setAvailabilityError({ year, month, message: getRentalErrorMessage(error, "Couldn't load availability for this month.") });
      }
    );
    return () => {
      // Leaving the month or the screen makes this request outdated
      availabilityRequestIdRef.current += 1;
    };
  }, [rentalId, visibleMonth, timeZone, availabilityRequest]);

  // The visible month's data, or null while it loads or after an error (never another month's data)
  const calendar =
    availability && availability.year === visibleMonth.year && availability.month === visibleMonth.month ? availability.data : null;
  const monthError =
    availabilityError && availabilityError.year === visibleMonth.year && availabilityError.month === visibleMonth.month
      ? availabilityError.message
      : rentalId === null
        ? 'This link does not point to a rental listing.'
        : null;
  const isLoadingMonth = rentalId !== null && !calendar && !monthError;
  const refreshAvailability = () => setAvailabilityRequest((n) => n + 1);
  const retryAvailability = () => {
    setAvailabilityError(null);
    refreshAvailability();
  };
  const summary = summarizeMonth(calendar);
  const cells = buildMonthCells(visibleMonth.year, visibleMonth.month);
  const selectedDay = selectedDateKey ? findDay(calendar, selectedDateKey) : null;
  const assetName = (id) => calendar?.assets.find((asset) => asset.id === id)?.assetIdentifier ?? `Asset ${id}`;

  // The listing name: from the rental request, or the copy already loaded on the details screen meanwhile
  const rental = rentalId === null ? null : getLoadedRental(rentalId);
  const listingName =
    loadedTitle || (typeof rental?.title === 'string' && rental.title.trim()) || (rentalId === null ? 'Rental listing' : `Listing #${rentalId}`);
  const selectedAsset = assets.find((asset) => asset.id === selectedAssetId) ?? null;
  const draftProblem = heldRange ? validateBlackoutDraft({ range: heldRange, assetId: selectedAssetId, reason }) : null;
  const reasonLength = Array.from(reason.trim()).length;

  const changeMonth = (delta) => {
    const next = shiftMonth(visibleMonth, delta);
    setVisibleMonth(next);
    const showsToday = next.year === now.getFullYear() && next.month === now.getMonth() + 1;
    setSelectedDateKey(showsToday ? todayKey : null);
  };

  // Enter selection mode, starting from the held period when changing it
  const startBlocking = () => {
    setRange(heldRange ?? EMPTY_RANGE);
    setIsSelectingRange(true);
  };
  // Cancel: leave selection mode without keeping the range being picked
  const cancelBlocking = () => {
    setRange(EMPTY_RANGE);
    setIsSelectingRange(false);
  };
  const clearRange = () => setRange(EMPTY_RANGE);
  // Continue: hold the complete range for the next step and leave selection mode
  const continueBlocking = () => {
    if (!rangeIsComplete) return;
    setHeldRange(range);
    setRange(EMPTY_RANGE);
    setIsSelectingRange(false);
    setSaveError(null);
    setSuccessMessage(null);
  };

  // Discard: drop the held period and what was entered for it
  const discardBlackout = () => {
    setHeldRange(null);
    setSelectedAssetId(null);
    setReason('');
    setShowDraftErrors(false);
    setSaveError(null);
  };

  // Confirm Block Dates: POST the blackout for the chosen asset; a failure keeps everything for a retry
  const confirmBlackout = async () => {
    if (savingRef.current || !heldRange) return;
    const problem = validateBlackoutDraft({ range: heldRange, assetId: selectedAssetId, reason });
    if (problem) {
      setShowDraftErrors(true);
      return;
    }
    savingRef.current = true;
    setIsSaving(true);
    setSaveError(null);
    try {
      const period = rangeToApiPeriod(heldRange);
      await createBlackout(rentalId, { assetId: selectedAssetId, startDate: period.startDate, endDate: period.endDate, reason: reason.trim() });
      const message = `${selectedAsset?.assetIdentifier ?? 'The asset'} is blocked for ${formatRangePeriod(heldRange)}.`;
      setHeldRange(null);
      setSelectedAssetId(null);
      setReason('');
      setShowDraftErrors(false);
      setSuccessMessage(message);
      // Confirmed by the server: reload the saved periods and this month's availability (colours and counts)
      setBlackoutsRequest((n) => n + 1);
      refreshAvailability();
      Alert.alert('Dates Blocked', message);
    } catch (error) {
      setSaveError(getBlackoutErrorMessage(error));
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  };

  // Removes a saved blackout once the provider has confirmed; a failure keeps it listed for a retry
  const removeBlackout = async (blackout) => {
    if (deletingRef.current) return;
    deletingRef.current = true;
    setDeletingBlackoutId(blackout.id);
    setUnblockMessage(null);
    setDeleteErrors((current) => {
      const { [blackout.id]: _previous, ...rest } = current;
      return rest;
    });
    const assetLabel = blackout.asset?.assetIdentifier ?? `Asset ${blackout.rentalAssetId}`;
    const period = formatBlackoutPeriod(blackout) ?? 'these dates';
    try {
      await deleteBlackout(rentalId, blackout.id);
      // Deleted on the server: drop it now, then reload the list and this month's availability from the API
      setSavedBlackouts((current) => current.filter((item) => item.id !== blackout.id));
      setBlackoutsRequest((n) => n + 1);
      refreshAvailability();
      const message = `${assetLabel} is no longer blocked for ${period}.`;
      setUnblockMessage(message);
      Alert.alert('Blackout Removed', message);
    } catch (error) {
      setDeleteErrors((current) => ({ ...current, [blackout.id]: getBlackoutDeleteErrorMessage(error) }));
      // Not found: it may have been removed elsewhere, so resync the list
      if (error?.status === 404) setBlackoutsRequest((n) => n + 1);
    } finally {
      deletingRef.current = false;
      setDeletingBlackoutId(null);
    }
  };

  // Asks before removing; nothing is sent unless the provider confirms
  const confirmRemoveBlackout = (blackout) => {
    if (deletingRef.current) return;
    Alert.alert(
      'Remove Blackout Period?',
      'Are you sure you want to remove this blackout period? The selected asset will become available for these dates, subject to other availability restrictions.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Remove Blackout', style: 'destructive', onPress: () => removeBlackout(blackout) },
      ],
      { cancelable: true }
    );
  };

  const handleDayPress = (dateKey) => {
    if (!isSelectingRange) {
      setSelectedDateKey(dateKey);
      return;
    }
    // A blackout must end in the future, so days before today cannot be part of it
    if (dateKey < todayKey) return;
    setRange((current) => nextRangeSelection(current, dateKey));
  };

  const goBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace(rentalId === null ? '/rentals' : { pathname: '/rentalDetails', params: { id: String(rentalId) } });
    }
  };

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]} edges={['top', 'left', 'right']}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      {/* A. Header */}
      <View style={[styles.header, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <TouchableOpacity onPress={goBack} style={styles.backButton} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel="Go back">
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </TouchableOpacity>
        <View style={styles.headerTextWrap}>
          <Text style={[styles.headerTitle, { color: colors.text }]} accessibilityRole="header">
            Availability Calendar
          </Text>
          <Text style={[styles.headerSubtitle, { color: colors.textSecondary }]} numberOfLines={1}>
            {listingName}
          </Text>
        </View>
        <View style={styles.headerRightPlaceholder} />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {isSelectingRange ? (
          <View style={[styles.instruction, { backgroundColor: colors.primarySoft, borderColor: colors.primary }]} accessibilityLiveRegion="polite">
            <Ionicons name="hand-left-outline" size={18} color={colors.primary} style={styles.noticeIcon} />
            <Text style={[styles.noticeText, { color: colors.primary }]}>
              {!range.startKey
                ? 'Tap the first day to block.'
                : !range.endKey
                  ? 'Now tap the last day to block (the same day blocks just one day).'
                  : 'Tap any day to start a new range.'}
              {' '}Earlier days than the start begin a new range.
            </Text>
          </View>
        ) : (
          <TouchableOpacity
            style={[styles.blockButton, { borderColor: colors.primary, backgroundColor: colors.surface }]}
            onPress={startBlocking}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Block dates"
            accessibilityHint="Select a start and end date when an asset is unavailable"
          >
            <Ionicons name="remove-circle-outline" size={18} color={colors.primary} style={styles.blockButtonIcon} />
            <Text style={[styles.blockButtonText, { color: colors.primary }]}>Block Dates</Text>
          </TouchableOpacity>
        )}

        {/* B. Monthly calendar */}
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={styles.monthHeader}>
            <TouchableOpacity
              style={[styles.monthNavButton, { backgroundColor: colors.navButton, borderColor: colors.border }]}
              onPress={() => changeMonth(-1)}
              accessibilityRole="button"
              accessibilityLabel="Previous month"
            >
              <Ionicons name="chevron-back" size={16} color={colors.text} />
            </TouchableOpacity>
            <View style={styles.monthLabelRow}>
              <Text style={[styles.monthLabel, { color: colors.text }]} accessibilityLiveRegion="polite">
                {formatMonthLabel(visibleMonth)}
              </Text>
              {isLoadingMonth ? <ActivityIndicator size="small" color={colors.primary} style={styles.monthSpinner} accessibilityLabel="Loading availability" /> : null}
            </View>
            <TouchableOpacity
              style={[styles.monthNavButton, { backgroundColor: colors.navButton, borderColor: colors.border }]}
              onPress={() => changeMonth(1)}
              accessibilityRole="button"
              accessibilityLabel="Next month"
            >
              <Ionicons name="chevron-forward" size={16} color={colors.text} />
            </TouchableOpacity>
          </View>

          <View style={styles.weekdaysRow}>
            {WEEKDAYS.map((weekday) => (
              <Text key={weekday} style={[styles.weekdayText, { color: colors.textMuted }]}>
                {weekday}
              </Text>
            ))}
          </View>

          {monthError ? (
            <View style={[styles.messageBox, styles.monthErrorBox, { backgroundColor: colors.dangerSoft }]} accessibilityRole="alert">
              <Text style={[styles.messageText, { color: colors.danger }]}>{monthError}</Text>
              {rentalId !== null ? (
                <TouchableOpacity
                  style={[styles.retryButton, { borderColor: colors.danger }]}
                  onPress={retryAvailability}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel="Retry loading availability"
                >
                  <Text style={[styles.retryButtonText, { color: colors.danger }]}>Retry</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : null}

          <View style={styles.grid}>
            {cells.map((cell, index) => {
              if (!cell) return <View key={`empty-${index}`} style={styles.dayCell} />;
              const day = findDay(calendar, cell.dateKey);
              // Only a status from the API colours a day; while loading, after an error or for a missing day it stays neutral
              const tone = colors.status[day?.status] ?? colors.noData;
              const isToday = cell.dateKey === todayKey;
              // While blocking dates the range is shown instead of the single selected day
              const isSelected = !isSelectingRange && cell.dateKey === selectedDateKey;
              const role = isSelectingRange ? rangeRole(range, cell.dateKey) : null;
              const isRangeEdge = role === 'start' || role === 'end' || role === 'single';
              const isBlockedChoice = isSelectingRange && cell.dateKey < todayKey;
              const filled = isSelected || isRangeEdge;
              const roleLabel = role === 'start' ? 'Start' : role === 'end' ? 'End' : role === 'single' ? '1 day' : null;
              return (
                <TouchableOpacity
                  key={cell.dateKey}
                  style={[
                    styles.dayCell,
                    { backgroundColor: tone.background },
                    isToday && !filled && [styles.dayCellToday, { borderColor: colors.primary }],
                    isSelected && [styles.dayCellSelected, { borderColor: colors.primary, backgroundColor: colors.primary }],
                    role === 'inside' && { backgroundColor: colors.primarySoft, borderColor: colors.primary },
                    (role === 'start' || role === 'single') && { backgroundColor: colors.primary, borderColor: colors.primary },
                    role === 'end' && { backgroundColor: colors.primaryDark, borderColor: colors.primaryDark },
                    isBlockedChoice && styles.dayCellDisabled,
                  ]}
                  onPress={() => handleDayPress(cell.dateKey)}
                  disabled={isBlockedChoice}
                  activeOpacity={0.75}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected || role !== null, disabled: isBlockedChoice }}
                  accessibilityLabel={`${formatDateKey(cell.dateKey)}, ${DAY_STATUS_LABELS[day?.status] ?? 'No availability data'}${
                    role ? `, ${role === 'inside' ? 'in the selected range' : `range ${roleLabel.toLowerCase()}`}` : ''
                  }`}
                >
                  <Text
                    style={[
                      styles.dayText,
                      { color: filled ? '#FFFFFF' : role === 'inside' ? colors.primary : tone.text },
                      day?.status === 'BOOKED' && !filled && role === null && styles.dayTextBooked,
                    ]}
                  >
                    {cell.day}
                  </Text>
                  {roleLabel ? <Text style={styles.dayRoleText}>{roleLabel}</Text> : null}
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {isSelectingRange ? (
          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.primary }]}>
            <Text style={[styles.cardTitle, styles.cardTitleTight, { color: colors.text }]}>Block Dates</Text>
            <Text style={[styles.periodText, { color: rangeIsComplete ? colors.text : colors.textSecondary }]} accessibilityLiveRegion="polite">
              {rangeIsComplete
                ? `Selected period: ${rangePeriod}`
                : range.startKey
                  ? `Start: ${formatDateKey(range.startKey)}. Select the end date.`
                  : 'No dates selected yet.'}
            </Text>
            {rangeIsComplete ? (
              <Text style={[styles.periodDays, { color: colors.textSecondary }]}>
                {countRangeDays(range)} {countRangeDays(range) === 1 ? 'day' : 'days'}
              </Text>
            ) : null}
            <View style={styles.actionRow}>
              <TouchableOpacity
                style={[styles.secondaryButton, { borderColor: colors.primary }]}
                onPress={cancelBlocking}
                activeOpacity={0.8}
                accessibilityRole="button"
              >
                <Text style={[styles.secondaryButtonText, { color: colors.primary }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.secondaryButton, { borderColor: colors.border }, !range.startKey && styles.buttonDisabled]}
                onPress={clearRange}
                disabled={!range.startKey}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityState={{ disabled: !range.startKey }}
              >
                <Text style={[styles.secondaryButtonText, { color: colors.textSecondary }]}>Clear Selection</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.primaryButton, { backgroundColor: colors.primary }, !rangeIsComplete && styles.buttonDisabled]}
                onPress={continueBlocking}
                disabled={!rangeIsComplete}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityState={{ disabled: !rangeIsComplete }}
              >
                <Text style={styles.primaryButtonText}>Continue</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : heldRange ? (
          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.primary }]}>
            <Text style={[styles.cardTitle, styles.cardTitleTight, { color: colors.text }]}>Ready to Block</Text>
            <Text style={[styles.periodText, { color: colors.text }]}>Selected period: {formatRangePeriod(heldRange)}</Text>
            <Text style={[styles.periodDays, { color: colors.textSecondary }]}>
              {countRangeDays(heldRange)} {countRangeDays(heldRange) === 1 ? 'day' : 'days'}
            </Text>

            {/* Asset */}
            <Text style={[styles.fieldLabel, { color: colors.text }]}>
              Asset to block <Text style={{ color: colors.danger }}>*</Text>
            </Text>
            {assetsState.loading ? (
              <View style={styles.inlineRow}>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text style={[styles.inlineText, { color: colors.textSecondary }]}>Loading assets...</Text>
              </View>
            ) : assetsState.error ? (
              <View style={styles.inlineRow}>
                <Text style={[styles.inlineText, { color: colors.danger }]}>{assetsState.error}</Text>
                {rentalId !== null ? (
                  <TouchableOpacity onPress={retryAssets} hitSlop={8} accessibilityRole="button" accessibilityLabel="Retry loading assets">
                    <Text style={[styles.retryText, { color: colors.primary }]}>Retry</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            ) : assets.length === 0 ? (
              <Text style={[styles.inlineText, { color: colors.textSecondary }]}>This listing has no assets to block. Add assets first.</Text>
            ) : (
              <View style={styles.assetChips}>
                {assets.map((asset) => {
                  const selected = asset.id === selectedAssetId;
                  return (
                    <TouchableOpacity
                      key={asset.id}
                      style={[
                        styles.assetChip,
                        { borderColor: selected ? colors.primary : colors.border, backgroundColor: selected ? colors.primarySoft : colors.surface },
                      ]}
                      onPress={() => setSelectedAssetId(asset.id)}
                      disabled={isSaving}
                      activeOpacity={0.8}
                      accessibilityRole="radio"
                      accessibilityState={{ selected, disabled: isSaving }}
                      accessibilityLabel={`${asset.assetIdentifier}, ${asset.status}`}
                    >
                      {selected ? <Ionicons name="checkmark-circle" size={16} color={colors.primary} style={styles.assetChipIcon} /> : null}
                      <Text style={[styles.assetChipText, { color: selected ? colors.primary : colors.text }]} numberOfLines={1}>
                        {asset.assetIdentifier}
                      </Text>
                      <AssetStatusBadge status={asset.status} />
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}
            {showDraftErrors && !Number.isInteger(selectedAssetId) && assets.length > 0 ? (
              <Text style={[styles.fieldError, { color: colors.danger }]}>Select the asset to block.</Text>
            ) : null}

            {/* Reason */}
            <Text style={[styles.fieldLabel, { color: colors.text }]}>
              Reason <Text style={{ color: colors.danger }}>*</Text>
            </Text>
            <TextInput
              style={[
                styles.reasonInput,
                {
                  color: colors.text,
                  backgroundColor: colors.inputBackground,
                  borderColor: showDraftErrors && (!reason.trim() || reasonLength > BLACKOUT_REASON_MAX_LENGTH) ? colors.danger : colors.border,
                },
              ]}
              value={reason}
              onChangeText={setReason}
              placeholder="e.g. Under maintenance"
              placeholderTextColor={colors.textMuted}
              maxLength={BLACKOUT_REASON_MAX_LENGTH + 20}
              multiline
              editable={!isSaving}
              accessibilityLabel="Reason for blocking these dates"
            />
            <View style={styles.reasonFooter}>
              <Text style={[styles.fieldError, { color: colors.danger }]}>
                {showDraftErrors && !reason.trim() ? 'Enter a reason for blocking these dates.' : ''}
                {reasonLength > BLACKOUT_REASON_MAX_LENGTH ? `The reason must be ${BLACKOUT_REASON_MAX_LENGTH} characters or fewer.` : ''}
              </Text>
              <Text style={[styles.counter, { color: reasonLength > BLACKOUT_REASON_MAX_LENGTH ? colors.danger : colors.textMuted }]}>
                {reasonLength}/{BLACKOUT_REASON_MAX_LENGTH}
              </Text>
            </View>

            {/* Confirmation summary */}
            <View style={[styles.confirmBox, { backgroundColor: colors.background, borderColor: colors.border }]}>
              {[
                ['Asset', selectedAsset?.assetIdentifier ?? 'Not selected'],
                ['Start date', formatDateKey(heldRange.startKey)],
                ['End date', `${formatDateKey(heldRange.endKey)} (last blocked day)`],
                ['Blocked days', String(countRangeDays(heldRange))],
                ['Reason', reason.trim() || 'Not entered'],
              ].map(([label, value]) => (
                <View key={label} style={styles.confirmRow}>
                  <Text style={[styles.confirmLabel, { color: colors.textSecondary }]}>{label}</Text>
                  <Text style={[styles.confirmValue, { color: colors.text }]}>{value}</Text>
                </View>
              ))}
            </View>

            {saveError ? (
              <View style={[styles.messageBox, { backgroundColor: colors.dangerSoft }]} accessibilityRole="alert">
                <Text style={[styles.messageText, { color: colors.danger }]}>{saveError}</Text>
              </View>
            ) : null}

            <View style={styles.actionRow}>
              <TouchableOpacity
                style={[styles.secondaryButton, { borderColor: colors.primary }, isSaving && styles.buttonDisabled]}
                onPress={startBlocking}
                disabled={isSaving}
                activeOpacity={0.8}
                accessibilityRole="button"
              >
                <Text style={[styles.secondaryButtonText, { color: colors.primary }]}>Change Dates</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.secondaryButton, { borderColor: colors.border }, isSaving && styles.buttonDisabled]}
                onPress={discardBlackout}
                disabled={isSaving}
                activeOpacity={0.8}
                accessibilityRole="button"
              >
                <Text style={[styles.secondaryButtonText, { color: colors.textSecondary }]}>Discard</Text>
              </TouchableOpacity>
            </View>
            <TouchableOpacity
              style={[styles.confirmButton, { backgroundColor: colors.primary }, (isSaving || (showDraftErrors && draftProblem)) && styles.buttonDisabled]}
              onPress={confirmBlackout}
              disabled={isSaving}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityState={{ disabled: isSaving, busy: isSaving }}
              accessibilityLabel={isSaving ? 'Saving blocked dates' : 'Confirm block dates'}
            >
              {isSaving ? (
                <View style={styles.inlineRow}>
                  <ActivityIndicator size="small" color="#FFFFFF" />
                  <Text style={[styles.primaryButtonText, styles.savingText]}>Saving...</Text>
                </View>
              ) : (
                <Text style={styles.primaryButtonText}>Confirm Block Dates</Text>
              )}
            </TouchableOpacity>
          </View>
        ) : null}

        {successMessage && !heldRange && !isSelectingRange ? (
          <View style={[styles.messageBox, { backgroundColor: colors.successSoft }]} accessibilityRole="alert">
            <Text style={[styles.messageText, { color: colors.success }]}>{successMessage}</Text>
          </View>
        ) : null}

        {/* C. Legend */}
        <Legend colors={colors} showRange={isSelectingRange} />

        {/* D. Monthly summary */}
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={[styles.cardTitle, styles.cardTitleTight, { color: colors.text }]}>Monthly Summary</Text>
          {/* Asset counts for the selected date: the same day entry as the Selected Date section below */}
          <Text style={[styles.summaryDate, { color: colors.textSecondary }]}>
            {selectedDay ? `Assets on ${formatDateKey(selectedDay.date)}` : 'Select a date to see its asset counts.'}
          </Text>
          <View style={styles.summaryGrid}>
            <SummaryTile
              label={`Total ${assetWord(selectedDay?.totalAssets ?? summary.totalAssets)}`}
              value={selectedDay?.totalAssets ?? summary.totalAssets}
              colors={colors}
            />
            <SummaryTile label="Available" value={selectedDay ? selectedDay.availableAssets : '–'} colors={colors} accent={colors.status.AVAILABLE} />
            <SummaryTile label="Booked" value={selectedDay ? selectedDay.bookedAssets : '–'} colors={colors} accent={colors.status.BOOKED} />
            <SummaryTile label="Blacked out" value={selectedDay ? selectedDay.blackoutAssets : '–'} colors={colors} accent={colors.status.BLACKOUT} />
            <SummaryTile
              label="Status unavailable"
              value={selectedDay ? selectedDay.statusUnavailableAssets : '–'}
              colors={colors}
              accent={{ background: colors.status.UNAVAILABLE.background, text: colors.textSecondary }}
            />
          </View>
          <Text style={[styles.summarySubheading, { color: colors.textSecondary }]}>Days this month</Text>
          {DAY_STATUSES.map((status) => (
            <View key={status} style={styles.countRow}>
              <View style={[styles.countDot, { backgroundColor: colors.status[status].dot }]} />
              <Text style={[styles.countLabel, { color: colors.textSecondary }]}>{DAY_STATUS_LABELS[status]}</Text>
              <Text style={[styles.countValue, { color: colors.text }]}>
                {summary.dayCounts[status]} {dayWord(summary.dayCounts[status])}
              </Text>
            </View>
          ))}
        </View>

        {/* E. Selected date */}
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>Selected Date</Text>
          {selectedDay ? (
            <>
              <View style={styles.selectedHeader}>
                <Text style={[styles.selectedDate, { color: colors.text }]}>{formatDateKey(selectedDay.date)}</Text>
                <View style={[styles.statusPill, { backgroundColor: (colors.status[selectedDay.status] ?? colors.noData).background }]}>
                  <Text style={[styles.statusPillText, { color: (colors.status[selectedDay.status] ?? colors.noData).text }]}>
                    {DAY_STATUS_LABELS[selectedDay.status] ?? 'No status'}
                  </Text>
                </View>
              </View>
              <CountRow label="Available" value={selectedDay.availableAssets} total={selectedDay.totalAssets} colors={colors} dot={colors.status.AVAILABLE.dot} />
              <CountRow label="Booked" value={selectedDay.bookedAssets} total={selectedDay.totalAssets} colors={colors} dot={colors.status.BOOKED.dot} />
              <CountRow label="Blacked out" value={selectedDay.blackoutAssets} total={selectedDay.totalAssets} colors={colors} dot={colors.status.BLACKOUT.dot} />
              <CountRow
                label="Status unavailable"
                value={selectedDay.statusUnavailableAssets}
                total={selectedDay.totalAssets}
                colors={colors}
                dot={colors.status.UNAVAILABLE.dot}
              />
              {selectedDay.bookedAssetIds.length > 0 ? (
                <Text style={[styles.assetList, { color: colors.textSecondary }]}>
                  Booked: {selectedDay.bookedAssetIds.map(assetName).join(', ')}
                </Text>
              ) : null}
              {selectedDay.blackoutAssetIds.length > 0 ? (
                <Text style={[styles.assetList, { color: colors.textSecondary }]}>
                  Blacked out: {selectedDay.blackoutAssetIds.map(assetName).join(', ')}
                </Text>
              ) : null}
              {selectedDay.statusUnavailableAssets > 0 ? (
                <Text style={[styles.assetList, { color: colors.textSecondary }]}>
                  {`By status: ${selectedDay.assetStatusCounts.RENTED} rented, ${selectedDay.assetStatusCounts.MAINTENANCE} under maintenance, ${selectedDay.assetStatusCounts.RETIRED} retired`}
                </Text>
              ) : null}
            </>
          ) : selectedDateKey && calendar ? (
            <Text style={[styles.emptyText, { color: colors.textSecondary }]}>No availability data for {formatDateKey(selectedDateKey)}.</Text>
          ) : selectedDateKey && isLoadingMonth ? (
            <Text style={[styles.emptyText, { color: colors.textSecondary }]}>Loading availability...</Text>
          ) : selectedDateKey && monthError ? (
            <Text style={[styles.emptyText, { color: colors.textSecondary }]}>Availability could not be loaded for this month.</Text>
          ) : (
            <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
              {isCurrentMonth ? 'Tap a date to see its details.' : 'Tap a date in this month to see its details.'}
            </Text>
          )}
        </View>

        {/* Saved blackout periods (real data) */}
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={[styles.cardTitle, { color: colors.text }]}>Blocked Periods</Text>
          {unblockMessage ? (
            <View style={[styles.messageBox, styles.unblockMessage, { backgroundColor: colors.successSoft }]} accessibilityRole="alert">
              <Text style={[styles.messageText, { color: colors.success }]}>{unblockMessage}</Text>
            </View>
          ) : null}
          {blackoutsError ? (
            <View style={styles.inlineRow}>
              <Text style={[styles.inlineText, { color: colors.danger }]}>{blackoutsError}</Text>
              <TouchableOpacity onPress={() => setBlackoutsRequest((n) => n + 1)} hitSlop={8} accessibilityRole="button">
                <Text style={[styles.retryText, { color: colors.primary }]}>Retry</Text>
              </TouchableOpacity>
            </View>
          ) : savedBlackouts.length === 0 ? (
            <Text style={[styles.emptyText, { color: colors.textSecondary }]}>No blocked periods yet.</Text>
          ) : (
            savedBlackouts.map((blackout) => {
              const isDeleting = deletingBlackoutId === blackout.id;
              const deleteDisabled = deletingBlackoutId !== null;
              const assetLabel = blackout.asset?.assetIdentifier ?? `Asset ${blackout.rentalAssetId}`;
              const period = formatBlackoutPeriod(blackout) ?? 'Unknown dates';
              return (
                <View key={blackout.id} style={[styles.blackoutRow, { borderColor: colors.border }]}>
                  <View style={[styles.countDot, { backgroundColor: colors.status.BLACKOUT.dot }]} />
                  <View style={styles.blackoutText}>
                    <Text style={[styles.blackoutPeriod, { color: colors.text }]}>{period}</Text>
                    <Text style={[styles.blackoutMeta, { color: colors.textSecondary }]} numberOfLines={2}>
                      {assetLabel + ' · ' + blackout.reason}
                    </Text>
                    {deleteErrors[blackout.id] ? (
                      <Text style={[styles.fieldError, { color: colors.danger }]} accessibilityRole="alert">
                        {deleteErrors[blackout.id]}
                      </Text>
                    ) : null}
                  </View>
                  <TouchableOpacity
                    style={[styles.unblockButton, { borderColor: colors.danger }, deleteDisabled && !isDeleting && styles.buttonDisabled]}
                    onPress={() => confirmRemoveBlackout(blackout)}
                    disabled={deleteDisabled}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityState={{ disabled: deleteDisabled, busy: isDeleting }}
                    accessibilityLabel={isDeleting ? `Removing blackout for ${assetLabel}` : `Unblock ${assetLabel}, ${period}`}
                  >
                    {isDeleting ? (
                      <ActivityIndicator size="small" color={colors.danger} />
                    ) : (
                      <>
                        <Ionicons name="trash-outline" size={15} color={colors.danger} style={styles.unblockIcon} />
                        <Text style={[styles.unblockText, { color: colors.danger }]}>Unblock</Text>
                      </>
                    )}
                  </TouchableOpacity>
                </View>
              );
            })
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  header: {
    height: 60,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    borderBottomWidth: 1,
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
  },
  headerSubtitle: {
    fontSize: 12,
  },
  headerRightPlaceholder: {
    width: 36,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 32,
  },
  notice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: 12,
    borderRadius: 10,
    marginBottom: 12,
  },
  noticeIcon: {
    marginRight: 8,
  },
  noticeText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
  },
  card: {
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 12,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 10,
  },
  // Calendar: same structure and sizes as the renter calendar in BookRentalModal
  monthHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  monthNavButton: {
    width: 30,
    height: 30,
    borderRadius: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  monthSpinner: {
    marginLeft: 8,
  },
  monthErrorBox: {
    marginTop: 0,
    marginBottom: 10,
  },
  retryButton: {
    alignSelf: 'flex-start',
    marginTop: 8,
    minHeight: 40,
    paddingHorizontal: 16,
    borderRadius: 10,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryButtonText: {
    fontSize: 14,
    fontWeight: '700',
  },
  monthLabel: {
    fontSize: 15,
    fontWeight: '700',
  },
  weekdaysRow: {
    flexDirection: 'row',
    marginBottom: 6,
  },
  weekdayText: {
    width: '14.285%',
    textAlign: 'center',
    fontSize: 11,
    fontWeight: '600',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  dayCell: {
    width: '14.285%',
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    marginVertical: 2,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  dayCellToday: {
    borderWidth: 2,
  },
  dayCellSelected: {
    borderWidth: 2,
  },
  dayText: {
    fontSize: 13,
    fontWeight: '600',
  },
  dayTextBooked: {
    textDecorationLine: 'line-through',
  },
  dayCellDisabled: {
    opacity: 0.35,
  },
  dayRoleText: {
    fontSize: 8,
    fontWeight: '700',
    color: '#FFFFFF',
    marginTop: -1,
  },
  blockButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 46,
    borderRadius: 10,
    borderWidth: 1.5,
    marginBottom: 12,
  },
  blockButtonIcon: {
    marginRight: 8,
  },
  blockButtonText: {
    fontSize: 15,
    fontWeight: '700',
  },
  instruction: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 12,
  },
  periodText: {
    fontSize: 15,
    fontWeight: '600',
    marginTop: 6,
  },
  periodDays: {
    fontSize: 13,
    marginTop: 2,
  },
  actionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
  },
  secondaryButton: {
    flexGrow: 1,
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryButtonText: {
    fontSize: 14,
    fontWeight: '600',
  },
  primaryButton: {
    flexGrow: 1,
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryButtonText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  buttonDisabled: {
    opacity: 0.45,
  },
  fieldLabel: {
    fontSize: 14,
    fontWeight: '600',
    marginTop: 14,
    marginBottom: 8,
  },
  fieldError: {
    flex: 1,
    fontSize: 12,
    fontWeight: '500',
    marginTop: 4,
  },
  inlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  inlineText: {
    fontSize: 13,
  },
  retryText: {
    fontSize: 13,
    fontWeight: '700',
  },
  assetChips: {
    gap: 8,
  },
  assetChip: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1.5,
  },
  assetChipIcon: {
    marginRight: 6,
  },
  assetChipText: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    marginRight: 8,
  },
  reasonInput: {
    minHeight: 64,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    textAlignVertical: 'top',
  },
  reasonFooter: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  counter: {
    fontSize: 12,
    marginTop: 4,
    marginLeft: 8,
  },
  confirmBox: {
    marginTop: 12,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
  },
  confirmRow: {
    flexDirection: 'row',
    paddingVertical: 4,
  },
  confirmLabel: {
    width: 100,
    fontSize: 13,
  },
  confirmValue: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
  },
  messageBox: {
    marginTop: 12,
    padding: 12,
    borderRadius: 10,
  },
  messageText: {
    fontSize: 13,
    lineHeight: 18,
  },
  confirmButton: {
    marginTop: 10,
    minHeight: 48,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  savingText: {
    marginLeft: 8,
  },
  blackoutRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: 8,
    borderTopWidth: 1,
  },
  blackoutText: {
    flex: 1,
    marginRight: 8,
  },
  unblockButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    minWidth: 92,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 1.5,
  },
  unblockIcon: {
    marginRight: 4,
  },
  unblockText: {
    fontSize: 13,
    fontWeight: '700',
  },
  unblockMessage: {
    marginTop: 0,
    marginBottom: 8,
  },
  blackoutPeriod: {
    fontSize: 14,
    fontWeight: '600',
  },
  blackoutMeta: {
    marginTop: 2,
    fontSize: 13,
  },
  legendGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: 10,
  },
  legendItem: {
    width: '50%',
    flexDirection: 'row',
    alignItems: 'center',
  },
  legendSwatch: {
    width: 16,
    height: 16,
    borderRadius: 4,
    borderWidth: 1,
    marginRight: 8,
  },
  legendToday: {
    borderWidth: 2,
  },
  legendText: {
    fontSize: 13,
  },
  cardTitleTight: {
    marginBottom: 2,
  },
  summaryDate: {
    fontSize: 13,
    marginBottom: 10,
  },
  // Three tiles per row on phones, wrapping instead of shrinking the numbers
  summaryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  summaryTile: {
    flexGrow: 1,
    flexBasis: '30%',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
  },
  summaryValue: {
    fontSize: 20,
    fontWeight: '800',
  },
  summaryLabel: {
    marginTop: 2,
    fontSize: 12,
    fontWeight: '600',
  },
  summarySubheading: {
    marginTop: 14,
    marginBottom: 4,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  countRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
  },
  countDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginRight: 10,
  },
  countLabel: {
    flex: 1,
    fontSize: 14,
  },
  countValue: {
    fontSize: 14,
    fontWeight: '600',
  },
  selectedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 6,
  },
  selectedDate: {
    flexShrink: 1,
    fontSize: 15,
    fontWeight: '600',
  },
  statusPill: {
    paddingVertical: 3,
    paddingHorizontal: 10,
    borderRadius: 12,
  },
  statusPillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  assetList: {
    marginTop: 6,
    fontSize: 13,
  },
  emptyText: {
    fontSize: 14,
  },
});
