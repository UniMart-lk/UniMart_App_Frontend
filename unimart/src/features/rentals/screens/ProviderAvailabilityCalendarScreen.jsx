import React, { useMemo, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, useColorScheme } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { getLoadedRental } from '../services/rentalService';
import {
  DAY_STATUSES,
  DAY_STATUS_LABELS,
  EMPTY_RANGE,
  WEEKDAYS,
  buildMonthCells,
  countRangeDays,
  currentMonth,
  findDay,
  formatDateKey,
  formatMonthLabel,
  formatRangePeriod,
  isRangeComplete,
  nextRangeSelection,
  rangeRole,
  shiftMonth,
  summarizeMonth,
  toDateKey,
} from '../utils/availabilityCalendar';
// TEMPORARY: replaced by the calendar API (GET /api/rentals/listings/:id/availability) in the next task
import { getMockAvailabilityCalendar } from '../data/providerCalendarMock';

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

  const calendar = useMemo(
    () => getMockAvailabilityCalendar({ listingId: rentalId, year: visibleMonth.year, month: visibleMonth.month }),
    [rentalId, visibleMonth.year, visibleMonth.month]
  );
  const summary = summarizeMonth(calendar);
  const cells = buildMonthCells(visibleMonth.year, visibleMonth.month);
  const selectedDay = selectedDateKey ? findDay(calendar, selectedDateKey) : null;
  const assetName = (id) => calendar.assets.find((asset) => asset.id === id)?.assetIdentifier ?? `Asset ${id}`;

  // The listing name, from the rental already loaded on the details screen
  const rental = rentalId === null ? null : getLoadedRental(rentalId);
  const listingName = (typeof rental?.title === 'string' && rental.title.trim()) || (rentalId === null ? 'Rental listing' : `Listing #${rentalId}`);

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
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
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
        <View style={[styles.notice, { backgroundColor: colors.primarySoft }]}>
          <Ionicons name="information-circle" size={18} color={colors.primary} style={styles.noticeIcon} />
          <Text style={[styles.noticeText, { color: colors.primary }]}>Showing sample data until the calendar is connected to your bookings.</Text>
        </View>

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
            <Text style={[styles.monthLabel, { color: colors.text }]} accessibilityLiveRegion="polite">
              {formatMonthLabel(visibleMonth)}
            </Text>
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

          <View style={styles.grid}>
            {cells.map((cell, index) => {
              if (!cell) return <View key={`empty-${index}`} style={styles.dayCell} />;
              const day = findDay(calendar, cell.dateKey);
              const tone = colors.status[day?.status] ?? colors.status.UNAVAILABLE;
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
                  accessibilityLabel={`${formatDateKey(cell.dateKey)}, ${DAY_STATUS_LABELS[day?.status] ?? 'No data'}${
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
          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.cardTitle, styles.cardTitleTight, { color: colors.text }]}>Ready to Block</Text>
            <Text style={[styles.periodText, { color: colors.text }]}>Selected period: {formatRangePeriod(heldRange)}</Text>
            <Text style={[styles.periodDays, { color: colors.textSecondary }]}>
              {countRangeDays(heldRange)} {countRangeDays(heldRange) === 1 ? 'day' : 'days'} · Choosing the asset and reason comes next.
            </Text>
            <View style={styles.actionRow}>
              <TouchableOpacity
                style={[styles.secondaryButton, { borderColor: colors.primary }]}
                onPress={startBlocking}
                activeOpacity={0.8}
                accessibilityRole="button"
              >
                <Text style={[styles.secondaryButtonText, { color: colors.primary }]}>Change Dates</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.secondaryButton, { borderColor: colors.border }]}
                onPress={() => setHeldRange(null)}
                activeOpacity={0.8}
                accessibilityRole="button"
              >
                <Text style={[styles.secondaryButtonText, { color: colors.textSecondary }]}>Discard</Text>
              </TouchableOpacity>
            </View>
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
                <View style={[styles.statusPill, { backgroundColor: colors.status[selectedDay.status].background }]}>
                  <Text style={[styles.statusPillText, { color: colors.status[selectedDay.status].text }]}>
                    {DAY_STATUS_LABELS[selectedDay.status]}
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
            </>
          ) : (
            <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
              {isCurrentMonth ? 'Tap a date to see its details.' : 'Tap a date in this month to see its details.'}
            </Text>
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
