import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getRentalErrorMessage, getRentalPublicAvailability } from '../services/rentalService';
import {
  buildMonthCells,
  currentMonth,
  formatDateKey,
  formatMonthLabel,
  getDeviceTimeZone,
  nextRangeSelection,
  rangeRole,
  shiftMonth,
  toDateKey,
} from '../utils/availabilityCalendar';
import { isRangeAvailable } from '../utils/rentalDetails';

const WEEKDAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
// How far ahead renters can browse
const MONTHS_AHEAD = 12;

const monthKey = ({ year, month }) => `${year}-${month}`;

function todayKey() {
  const now = new Date();
  return toDateKey(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

/**
 * Renter calendar of the rental details screen: which days have a free unit (GET /api/rentals/:id/availability),
 * and the rental period the renter picks by tapping a start day and an end day.
 * Past and unavailable days cannot be picked, and a period cannot run across an unavailable day.
 * @param {object} props
 * @param {number} props.rentalId
 * @param {{ startKey: string|null, endKey: string|null }} props.range - the picked period (both days included)
 * @param {(range: { startKey: string|null, endKey: string|null }) => void} props.onRangeChange
 */
export default function RentalAvailabilityCalendar({ rentalId, range, onRangeChange }) {
  const timeZone = useMemo(() => getDeviceTimeZone(), []);
  const firstMonth = useMemo(() => currentMonth(), []);
  const lastMonth = useMemo(() => shiftMonth(firstMonth, MONTHS_AHEAD), [firstMonth]);
  const [visibleMonth, setVisibleMonth] = useState(firstMonth);
  // `${rentalId}:${year}-${month}` -> { status: 'ready', days: Map<dateKey, available> } | { status: 'error', message }
  const [months, setMonths] = useState({});
  const [notice, setNotice] = useState(null);
  // Width of one day column in pixels: seven percentage widths can round past 100% and wrap a week onto two rows
  const [cellWidth, setCellWidth] = useState(null);
  const cellStyle = cellWidth ? [styles.cell, { width: cellWidth }] : styles.cell;
  const handleGridLayout = (event) => {
    const width = Math.floor((event.nativeEvent.layout.width / 7) * 100) / 100;
    if (width > 0 && width !== cellWidth) setCellWidth(width);
  };

  const cacheKey = `${rentalId}:${monthKey(visibleMonth)}`;
  const entry = months[cacheKey];

  useEffect(() => {
    if (entry) return undefined;
    let active = true;
    getRentalPublicAvailability(rentalId, visibleMonth.month, visibleMonth.year, timeZone).then(
      (data) => {
        if (!active) return;
        const days = new Map();
        for (const day of data.days) {
          if (typeof day?.date === 'string' && typeof day.available === 'boolean') days.set(day.date, day.available);
        }
        setMonths((previous) => ({ ...previous, [cacheKey]: { status: 'ready', days } }));
      },
      (error) => {
        if (!active) return;
        setMonths((previous) => ({
          ...previous,
          [cacheKey]: { status: 'error', message: getRentalErrorMessage(error, 'Could not load availability.') },
        }));
      }
    );
    return () => {
      active = false;
    };
  }, [rentalId, visibleMonth, timeZone, cacheKey, entry]);

  // Every loaded day of this rental, for checking that a period has no unavailable day
  const availableByDate = useMemo(() => {
    const all = new Map();
    for (const [key, value] of Object.entries(months)) {
      if (key.startsWith(`${rentalId}:`) && value.status === 'ready') {
        for (const [dateKey, available] of value.days) all.set(dateKey, available);
      }
    }
    return all;
  }, [months, rentalId]);

  const today = todayKey();
  const cells = useMemo(() => buildMonthCells(visibleMonth.year, visibleMonth.month), [visibleMonth]);
  const canGoBack = monthKey(visibleMonth) !== monthKey(firstMonth);
  const canGoForward = monthKey(visibleMonth) !== monthKey(lastMonth);

  const retry = () => {
    setMonths((previous) => {
      const next = { ...previous };
      delete next[cacheKey];
      return next;
    });
  };

  const handleDayPress = (dateKey) => {
    const next = nextRangeSelection(range, dateKey);
    if (next.endKey && !isRangeAvailable(next, availableByDate)) {
      setNotice('Some days in that period are unavailable. Choose dates without a red day in between.');
      return;
    }
    setNotice(null);
    onRangeChange(next);
  };

  const days = entry?.status === 'ready' ? entry.days : null;

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.navButton}
          onPress={() => setVisibleMonth((month) => shiftMonth(month, -1))}
          disabled={!canGoBack}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Previous month"
          accessibilityState={{ disabled: !canGoBack }}
        >
          <Ionicons name="chevron-back" size={20} color={canGoBack ? '#0F172A' : '#CBD5E1'} />
        </TouchableOpacity>
        <Text style={styles.monthLabel} accessibilityRole="header">
          {formatMonthLabel(visibleMonth)}
        </Text>
        <TouchableOpacity
          style={styles.navButton}
          onPress={() => setVisibleMonth((month) => shiftMonth(month, 1))}
          disabled={!canGoForward}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Next month"
          accessibilityState={{ disabled: !canGoForward }}
        >
          <Ionicons name="chevron-forward" size={20} color={canGoForward ? '#0F172A' : '#CBD5E1'} />
        </TouchableOpacity>
      </View>

      <View style={styles.row} onLayout={handleGridLayout}>
        {WEEKDAY_LETTERS.map((letter, index) => (
          <View key={index} style={cellStyle}>
            <Text style={styles.weekday}>{letter}</Text>
          </View>
        ))}
      </View>

      <View style={styles.grid}>
        {cells.map((cell, index) => {
          if (!cell) return <View key={`empty-${index}`} style={cellStyle} />;
          const { day, dateKey } = cell;
          const isPast = dateKey < today;
          const available = days ? days.get(dateKey) : undefined;
          const isUnavailable = !isPast && available === false;
          const role = rangeRole(range, dateKey);
          const isSelected = role !== null;
          const disabled = isPast || isUnavailable || !days;

          const statusText = isPast ? 'past' : available === true ? 'available' : available === false ? 'unavailable' : 'loading';
          return (
            <View key={dateKey} style={cellStyle}>
              <TouchableOpacity
                style={[
                  styles.day,
                  !isPast && available === true && styles.dayAvailable,
                  isUnavailable && styles.dayUnavailable,
                  isSelected && styles.daySelected,
                  dateKey === today && styles.dayToday,
                ]}
                onPress={() => handleDayPress(dateKey)}
                disabled={disabled}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel={`${formatDateKey(dateKey)}, ${statusText}${isSelected ? ', selected' : ''}${dateKey === today ? ', today' : ''}`}
                accessibilityState={{ disabled, selected: isSelected }}
              >
                <Text
                  style={[
                    styles.dayText,
                    isPast && styles.dayTextPast,
                    isUnavailable && styles.dayTextUnavailable,
                    isSelected && styles.dayTextSelected,
                  ]}
                >
                  {day}
                </Text>
              </TouchableOpacity>
            </View>
          );
        })}
      </View>

      {!entry ? (
        <View style={styles.status}>
          <ActivityIndicator size="small" color="#2563EB" />
          <Text style={styles.statusText}>Loading availability...</Text>
        </View>
      ) : null}
      {entry?.status === 'error' ? (
        <View style={styles.status} accessibilityRole="alert">
          <Text style={[styles.statusText, styles.errorText]}>{entry.message}</Text>
          <TouchableOpacity onPress={retry} hitSlop={8} accessibilityRole="button" accessibilityLabel="Retry loading availability">
            <Text style={styles.retryText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : null}
      {notice ? (
        <Text style={styles.notice} accessibilityRole="alert">
          {notice}
        </Text>
      ) : null}

      <View style={styles.legend}>
        <LegendItem style={styles.legendAvailable} label="Available" />
        <LegendItem style={styles.legendUnavailable} label="Unavailable" />
        <LegendItem style={styles.legendSelected} label="Selected" />
        <LegendItem style={styles.legendToday} label="Today" />
      </View>
    </View>
  );
}

function LegendItem({ style, label }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendSwatch, style]} />
      <Text style={styles.legendText}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  navButton: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthLabel: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
  },
  row: {
    flexDirection: 'row',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  // Until the grid is measured: a width that cannot round past seven per row
  cell: {
    width: '14.28%',
    padding: 3,
  },
  weekday: {
    textAlign: 'center',
    fontSize: 12,
    fontWeight: '600',
    color: '#64748B',
    paddingVertical: 4,
  },
  day: {
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  dayAvailable: {
    backgroundColor: '#DCFCE7',
  },
  dayUnavailable: {
    backgroundColor: '#FEE2E2',
  },
  daySelected: {
    backgroundColor: '#2563EB',
  },
  dayToday: {
    borderColor: '#2563EB',
  },
  dayText: {
    fontSize: 14,
    fontWeight: '500',
    color: '#0F172A',
  },
  dayTextPast: {
    color: '#CBD5E1',
  },
  dayTextUnavailable: {
    color: '#F87171',
    textDecorationLine: 'line-through',
  },
  dayTextSelected: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  status: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 8,
  },
  statusText: {
    fontSize: 13,
    color: '#64748B',
  },
  errorText: {
    flexShrink: 1,
    color: '#B91C1C',
  },
  retryText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#2563EB',
  },
  notice: {
    marginTop: 8,
    fontSize: 13,
    color: '#B91C1C',
    textAlign: 'center',
  },
  legend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-around',
    marginTop: 12,
    rowGap: 6,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  legendSwatch: {
    width: 12,
    height: 12,
    borderRadius: 6,
    marginRight: 6,
  },
  legendAvailable: {
    backgroundColor: '#BBF7D0',
  },
  legendUnavailable: {
    backgroundColor: '#FECACA',
  },
  legendSelected: {
    backgroundColor: '#2563EB',
  },
  legendToday: {
    borderWidth: 1.5,
    borderColor: '#2563EB',
    backgroundColor: '#FFFFFF',
  },
  legendText: {
    fontSize: 12,
    color: '#64748B',
  },
});
