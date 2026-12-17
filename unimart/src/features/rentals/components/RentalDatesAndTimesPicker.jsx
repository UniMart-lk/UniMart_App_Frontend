import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getRentalPublicAvailability } from '../services/rentalService';
import {
  EMPTY_RANGE,
  WEEKDAYS,
  buildMonthCells,
  countRangeDays,
  currentMonth,
  shiftMonth,
  toDateKey,
} from '../utils/availabilityCalendar';

const FULL_WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const QUICK_DURATIONS = [
  { days: 1, label: '1 Day' },
  { days: 2, label: '2 Days' },
  { days: 3, label: '3 Days' },
  { days: 5, label: '5 Days' },
  { days: 7, label: '1 Week' },
];

export const RENTAL_TIME_SLOTS = [
  { label: '08:00 AM', hour: 8, minute: 0, minutes: 8 * 60 },
  { label: '09:00 AM', hour: 9, minute: 0, minutes: 9 * 60 },
  { label: '10:00 AM', hour: 10, minute: 0, minutes: 10 * 60 },
  { label: '12:00 PM', hour: 12, minute: 0, minutes: 12 * 60 },
  { label: '02:00 PM', hour: 14, minute: 0, minutes: 14 * 60 },
  { label: '05:00 PM', hour: 17, minute: 0, minutes: 17 * 60 },
  { label: '07:00 PM', hour: 19, minute: 0, minutes: 19 * 60 },
];

function parseDateKey(key) {
  if (!key || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return null;
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function addDaysToKey(key, delta) {
  const dt = parseDateKey(key);
  if (!dt) return null;
  dt.setDate(dt.getDate() + delta);
  return toDateKey(dt.getFullYear(), dt.getMonth() + 1, dt.getDate());
}

function formatCardMonthDay(key) {
  const dt = parseDateKey(key);
  if (!dt) return 'Select date';
  return `${SHORT_MONTHS[dt.getMonth()]} ${dt.getDate()}`;
}

function formatCardWeekdayYear(key, fallback) {
  const dt = parseDateKey(key);
  if (!dt) return fallback;
  return `${FULL_WEEKDAYS[dt.getDay()]} · ${dt.getFullYear()}`;
}

export default function RentalDatesAndTimesPicker({
  rentalId,
  range,
  onRangeChange,
  pickupTimeIdx,
  returnTimeIdx,
  onPickupTimeChange,
  onReturnTimeChange,
  minDays = 1,
  maxDays = null,
}) {
  const now = useMemo(() => new Date(), []);
  const todayKey = toDateKey(now.getFullYear(), now.getMonth() + 1, now.getDate());
  const minMonth = useMemo(() => currentMonth(now), [now]);
  const maxMonth = useMemo(() => shiftMonth(minMonth, 11), [minMonth]);

  const [month, setMonth] = useState(minMonth);
  const [activeStep, setActiveStep] = useState('start'); // 'start' | 'end'
  const [availableByDate, setAvailableByDate] = useState(() => new Map());
  const [loadingMonth, setLoadingMonth] = useState(false);
  const [timePickerTarget, setTimePickerTarget] = useState(null); // 'pickup' | 'return' | null
  const [limitNotice, setLimitNotice] = useState(null);

  const timeZone = useMemo(() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Colombo';
    } catch {
      return 'Asia/Colombo';
    }
  }, []);

  useEffect(() => {
    if (!rentalId) return;
    let active = true;
    Promise.resolve()
      .then(() => {
        if (active) setLoadingMonth(true);
        return getRentalPublicAvailability(rentalId, month.month, month.year, timeZone);
      })
      .then((res) => {
        if (!active) return;
        const days = Array.isArray(res?.days) ? res.days : [];
        setAvailableByDate((prev) => {
          const next = new Map(prev);
          for (const d of days) {
            if (d?.date) {
              next.set(d.date, Boolean(d.available));
            }
          }
          return next;
        });
      })
      .catch(() => {
        // Keep previously loaded dates if network fails temporarily
      })
      .finally(() => {
        if (active) setLoadingMonth(false);
      });
    return () => {
      active = false;
    };
  }, [rentalId, month, timeZone]);

  const rangeHasBooked = useCallback(
    (startKey, endKey) => {
      if (!startKey || !endKey) return false;
      for (const [k, avail] of availableByDate) {
        if (k >= startKey && k <= endKey && avail === false) return true;
      }
      return false;
    },
    [availableByDate]
  );

  const canGoPrev =
    month.year > minMonth.year || (month.year === minMonth.year && month.month > minMonth.month);
  const canGoNext =
    month.year < maxMonth.year || (month.year === maxMonth.year && month.month < maxMonth.month);

  const monthTitle = new Date(month.year, month.month - 1, 1).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });
  const cells = useMemo(() => buildMonthCells(month.year, month.month), [month.year, month.month]);

  const rentalDays = countRangeDays(range);

  const maxEndKey = useMemo(() => {
    if (!maxDays || !range.startKey || activeStep !== 'end') return null;
    return addDaysToKey(range.startKey, maxDays - 1);
  }, [maxDays, range.startKey, activeStep]);

  const handleDayPress = (dateKey) => {
    if (dateKey < todayKey) return;
    if (availableByDate.get(dateKey) === false) return;

    if (activeStep === 'start') {
      setLimitNotice(null);
      onRangeChange({ startKey: dateKey, endKey: null });
      setActiveStep('end');
      return;
    }

    if (!range.startKey || dateKey < range.startKey) {
      setLimitNotice(null);
      onRangeChange({ startKey: dateKey, endKey: null });
      setActiveStep('end');
      return;
    }

    const pickedDays = countRangeDays({ startKey: range.startKey, endKey: dateKey });
    if (maxDays && pickedDays > maxDays) {
      setLimitNotice(
        `Maximum rental is ${maxDays} ${maxDays === 1 ? 'day' : 'days'} for this item.`
      );
      return;
    }
    if (minDays > 1 && pickedDays < minDays) {
      setLimitNotice(`Minimum rental is ${minDays} days for this item.`);
      return;
    }

    if (rangeHasBooked(range.startKey, dateKey)) {
      Alert.alert(
        'Unavailable Dates',
        'That range crosses booked or blocked dates. Please choose another return date.'
      );
      setLimitNotice(null);
      onRangeChange({ startKey: dateKey, endKey: null });
      setActiveStep('end');
      return;
    }

    setLimitNotice(null);
    onRangeChange({ startKey: range.startKey, endKey: dateKey });
    setActiveStep('start');
  };

  const handleQuickDuration = (days) => {
    if (maxDays && days > maxDays) {
      setLimitNotice(
        `Maximum rental is ${maxDays} ${maxDays === 1 ? 'day' : 'days'} for this item.`
      );
      return;
    }
    if (minDays > 1 && days < minDays) {
      setLimitNotice(`Minimum rental is ${minDays} days for this item.`);
      return;
    }
    const startKey = range.startKey || todayKey;
    const endKey = addDaysToKey(startKey, days - 1);
    if (!endKey) return;
    if (rangeHasBooked(startKey, endKey)) {
      Alert.alert(
        'Unavailable Range',
        'That quick duration includes booked dates. Please pick another start date first.'
      );
      return;
    }
    setLimitNotice(null);
    onRangeChange({ startKey, endKey });
    setActiveStep('start');
  };

  const handleReset = () => {
    setMonth(minMonth);
    setActiveStep('start');
    setLimitNotice(null);
    onRangeChange(EMPTY_RANGE);
  };

  const pickupSlot = RENTAL_TIME_SLOTS[pickupTimeIdx] || RENTAL_TIME_SLOTS[1];
  const returnSlot = RENTAL_TIME_SLOTS[returnTimeIdx] || RENTAL_TIME_SLOTS[5];

  const isSameDay = Boolean(range.startKey && range.endKey && range.startKey === range.endKey);
  let sameDayNotice = null;
  if (isSameDay) {
    if (returnSlot.minutes <= pickupSlot.minutes) {
      sameDayNotice = 'For a same-day rental, return time should be after pickup time.';
    } else {
      const hrs = Math.round((returnSlot.minutes - pickupSlot.minutes) / 60);
      sameDayNotice = `Same-day rental duration: ${hrs} ${hrs === 1 ? 'hour' : 'hours'} (${pickupSlot.label} – ${returnSlot.label}).`;
    }
  }

  const promptText =
    activeStep === 'start'
      ? 'Step 1: Tap a date to choose your pickup date'
      : range.startKey
      ? `Step 2: Now tap a return date on or after ${formatCardMonthDay(range.startKey)}`
      : 'Step 2: Tap a return date';

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.headerRow}>
        <View style={styles.flex}>
          <Text style={styles.title}>Rental Dates &amp; Times</Text>
          <Text style={styles.subtitle}>
            {maxDays
              ? `Choose pickup and return dates (Max ${maxDays} ${maxDays === 1 ? 'day' : 'days'})`
              : 'Choose a pickup and return date'}
          </Text>
        </View>
        <View style={styles.headerActions}>
          <View style={styles.durationBadge}>
            <Text style={styles.durationBadgeText}>
              {range.startKey && range.endKey
                ? `${rentalDays} ${rentalDays === 1 ? 'Day' : 'Days'}`
                : range.startKey
                ? 'Pick Return'
                : 'Select'}
            </Text>
          </View>
          <TouchableOpacity onPress={handleReset} style={styles.resetBtn} hitSlop={6}>
            <Text style={styles.resetBtnText}>Reset</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Step-by-Step Active Date Cards */}
      <View style={styles.stepCardsRow}>
        <TouchableOpacity
          style={[styles.stepCard, activeStep === 'start' && styles.stepCardActive]}
          onPress={() => setActiveStep('start')}
          activeOpacity={0.85}
        >
          <View style={styles.stepCardTop}>
            <Text style={[styles.stepLabel, activeStep === 'start' && styles.stepLabelActive]}>
              1. PICKUP
            </Text>
            {activeStep === 'start' ? <View style={styles.activeDot} /> : null}
          </View>
          <Text style={styles.stepDate}>{formatCardMonthDay(range.startKey)}</Text>
          <Text style={styles.stepWeekday} numberOfLines={1}>
            {formatCardWeekdayYear(range.startKey, 'Tap calendar')}
          </Text>
        </TouchableOpacity>

        <View style={styles.arrowCircle}>
          <Ionicons name="arrow-forward" size={14} color="#94A3B8" />
        </View>

        <TouchableOpacity
          style={[styles.stepCard, activeStep === 'end' && styles.stepCardActive]}
          onPress={() => setActiveStep('end')}
          activeOpacity={0.85}
        >
          <View style={styles.stepCardTop}>
            <Text style={[styles.stepLabel, activeStep === 'end' && styles.stepLabelActive]}>
              2. RETURN
            </Text>
            {activeStep === 'end' ? <View style={styles.activeDot} /> : null}
          </View>
          <Text style={styles.stepDate}>{formatCardMonthDay(range.endKey)}</Text>
          <Text style={styles.stepWeekday} numberOfLines={1}>
            {formatCardWeekdayYear(range.endKey, 'Tap end date')}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Quick Duration Chips */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.quickRow}
      >
        <Text style={styles.quickLabel}>QUICK:</Text>
        {QUICK_DURATIONS.map((item) => {
          const active = Boolean(range.startKey && range.endKey && rentalDays === item.days);
          const overMax = Boolean(maxDays && item.days > maxDays);
          return (
            <TouchableOpacity
              key={item.days}
              style={[
                styles.quickChip,
                active && styles.quickChipActive,
                overMax && styles.quickChipOverLimit,
              ]}
              onPress={() => handleQuickDuration(item.days)}
            >
              <Text
                style={[
                  styles.quickChipText,
                  active && styles.quickChipTextActive,
                  overMax && styles.quickChipTextOverLimit,
                ]}
              >
                {item.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {limitNotice ? (
        <View style={styles.limitNoticeBanner}>
          <Ionicons name="alert-circle-outline" size={14} color="#B45309" />
          <Text style={styles.limitNoticeText}>{limitNotice}</Text>
        </View>
      ) : null}

      {/* Interactive Calendar Card */}
      <View style={styles.calendarCard}>
        <View style={styles.promptBanner}>
          <Ionicons name="hand-left-outline" size={14} color="#2563EB" />
          <Text style={styles.promptText}>{promptText}</Text>
          {loadingMonth ? <ActivityIndicator size="small" color="#2563EB" /> : null}
        </View>

        <View style={styles.calendarInner}>
          <View style={styles.monthNav}>
            <TouchableOpacity
              style={[styles.navBtn, !canGoPrev && styles.navBtnDisabled]}
              onPress={() => setMonth((m) => shiftMonth(m, -1))}
              disabled={!canGoPrev}
            >
              <Ionicons name="chevron-back" size={18} color="#334155" />
            </TouchableOpacity>
            <Text style={styles.monthTitle}>{monthTitle}</Text>
            <TouchableOpacity
              style={[styles.navBtn, !canGoNext && styles.navBtnDisabled]}
              onPress={() => setMonth((m) => shiftMonth(m, 1))}
              disabled={!canGoNext}
            >
              <Ionicons name="chevron-forward" size={18} color="#334155" />
            </TouchableOpacity>
          </View>

          <View style={styles.weekdayRow}>
            {WEEKDAYS.map((w) => (
              <Text key={w} style={styles.weekdayText}>
                {w}
              </Text>
            ))}
          </View>

          <View style={styles.daysGrid}>
            {cells.map((cell, idx) => {
              if (!cell) {
                return <View key={`empty-${idx}`} style={styles.dayCellWrap} />;
              }
              const { day, dateKey } = cell;
              const isPast = dateKey < todayKey;
              const isToday = dateKey === todayKey;
              const isBooked = !isPast && availableByDate.get(dateKey) === false;
              const isOverMax = Boolean(maxEndKey && dateKey > maxEndKey);
              const isStart = range.startKey === dateKey;
              const isEnd = range.endKey === dateKey;
              const isSingle = isStart && isEnd;
              const inRange = Boolean(
                range.startKey &&
                  range.endKey &&
                  dateKey > range.startKey &&
                  dateKey < range.endKey
              );

              return (
                <View key={dateKey} style={styles.dayCellWrap}>
                  {inRange || (isStart && range.endKey && !isSingle) || (isEnd && !isSingle) ? (
                    <View
                      style={[
                        styles.rangeRibbon,
                        inRange
                          ? styles.rangeRibbonFull
                          : isStart
                          ? styles.rangeRibbonRight
                          : styles.rangeRibbonLeft,
                      ]}
                    />
                  ) : null}

                  <TouchableOpacity
                    style={[
                      styles.dayCircle,
                      isPast
                        ? styles.dayPast
                        : isBooked
                        ? styles.dayBooked
                        : isStart || isEnd
                        ? styles.daySelected
                        : inRange
                        ? styles.dayInRange
                        : styles.dayDefault,
                    ]}
                    disabled={isPast || isBooked}
                    onPress={() => handleDayPress(dateKey)}
                    activeOpacity={0.8}
                  >
                    <Text
                      style={[
                        styles.dayNum,
                        isPast || isOverMax
                          ? styles.dayNumPast
                          : isBooked
                          ? styles.dayNumBooked
                          : isStart || isEnd
                          ? styles.dayNumSelected
                          : inRange
                          ? styles.dayNumInRange
                          : styles.dayNumDefault,
                      ]}
                    >
                      {day}
                    </Text>
                    {isToday ? (
                      <View
                        style={[
                          styles.todayDot,
                          (isStart || isEnd) && styles.todayDotWhite,
                        ]}
                      />
                    ) : null}
                  </TouchableOpacity>
                </View>
              );
            })}
          </View>

          <View style={styles.legendRow}>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, styles.legendSelected]} />
              <Text style={styles.legendText}>Selected</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.legendSquare, styles.legendRange]} />
              <Text style={styles.legendText}>In Range</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, styles.legendBooked]} />
              <Text style={styles.legendText}>Booked</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.legendDotSmall, styles.legendToday]} />
              <Text style={styles.legendText}>Today</Text>
            </View>
          </View>
        </View>
      </View>

      {/* Clean Separate Pickup & Return Time Row */}
      <View style={styles.timeRow}>
        <View style={styles.flex}>
          <View style={styles.timeLabelRow}>
            <Ionicons name="time-outline" size={12} color="#94A3B8" />
            <Text style={styles.timeLabelText}>PICKUP TIME</Text>
          </View>
          <TouchableOpacity
            style={styles.timeSelectBtn}
            onPress={() => setTimePickerTarget('pickup')}
            activeOpacity={0.8}
          >
            <Text style={styles.timeSelectVal}>{pickupSlot.label}</Text>
            <Ionicons name="chevron-down" size={15} color="#64748B" />
          </TouchableOpacity>
        </View>

        <View style={styles.flex}>
          <View style={styles.timeLabelRow}>
            <Ionicons name="time-outline" size={12} color="#94A3B8" />
            <Text style={styles.timeLabelText}>RETURN TIME</Text>
          </View>
          <TouchableOpacity
            style={styles.timeSelectBtn}
            onPress={() => setTimePickerTarget('return')}
            activeOpacity={0.8}
          >
            <Text style={styles.timeSelectVal}>{returnSlot.label}</Text>
            <Ionicons name="chevron-down" size={15} color="#64748B" />
          </TouchableOpacity>
        </View>
      </View>

      {sameDayNotice ? (
        <View style={styles.amberNotice}>
          <Text style={styles.amberNoticeText}>{sameDayNotice}</Text>
        </View>
      ) : null}

      {/* Time Selector Bottom Sheet */}
      <Modal
        visible={timePickerTarget !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setTimePickerTarget(null)}
      >
        <TouchableOpacity
          style={styles.modalBackdrop}
          activeOpacity={1}
          onPress={() => setTimePickerTarget(null)}
        >
          <View style={styles.timeSheet}>
            <Text style={styles.timeSheetTitle}>
              {timePickerTarget === 'pickup' ? 'Select Pickup Time' : 'Select Return Time'}
            </Text>
            {RENTAL_TIME_SLOTS.map((slot, idx) => {
              const selected =
                timePickerTarget === 'pickup' ? idx === pickupTimeIdx : idx === returnTimeIdx;
              return (
                <TouchableOpacity
                  key={slot.label}
                  style={[styles.timeOptionRow, selected && styles.timeOptionRowActive]}
                  onPress={() => {
                    if (timePickerTarget === 'pickup') onPickupTimeChange(idx);
                    else onReturnTimeChange(idx);
                    setTimePickerTarget(null);
                  }}
                >
                  <Text style={[styles.timeOptionText, selected && styles.timeOptionTextActive]}>
                    {slot.label}
                  </Text>
                  {selected ? <Ionicons name="checkmark-circle" size={18} color="#2563EB" /> : null}
                </TouchableOpacity>
              );
            })}
          </View>
        </TouchableOpacity>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 14,
  },
  flex: { flex: 1 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  title: { fontSize: 14, fontWeight: '700', color: '#0F172A' },
  subtitle: { fontSize: 11, color: '#64748B', marginTop: 2 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  durationBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: '#2563EB',
  },
  durationBadgeText: { fontSize: 11, fontWeight: '700', color: '#FFFFFF' },
  resetBtn: { paddingHorizontal: 6, paddingVertical: 4 },
  resetBtnText: { fontSize: 11, fontWeight: '600', color: '#64748B' },

  stepCardsRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  stepCard: {
    flex: 1,
    padding: 10,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  stepCardActive: { borderColor: '#2563EB', backgroundColor: '#EFF6FF' },
  stepCardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  stepLabel: { fontSize: 10, fontWeight: '700', color: '#64748B', letterSpacing: 0.5 },
  stepLabelActive: { color: '#1D4ED8' },
  activeDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#2563EB' },
  stepDate: { fontSize: 14, fontWeight: '800', color: '#0F172A', marginTop: 2 },
  stepWeekday: { fontSize: 10, fontWeight: '500', color: '#64748B', marginTop: 1 },
  arrowCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },

  quickRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingBottom: 10 },
  quickLabel: { fontSize: 10, fontWeight: '700', color: '#94A3B8', letterSpacing: 0.5, marginRight: 2 },
  quickChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  quickChipActive: { borderColor: '#2563EB', backgroundColor: '#EFF6FF' },
  quickChipOverLimit: { opacity: 0.45 },
  quickChipText: { fontSize: 11, fontWeight: '600', color: '#334155' },
  quickChipTextActive: { color: '#1D4ED8', fontWeight: '700' },
  quickChipTextOverLimit: { color: '#94A3B8' },
  limitNoticeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  limitNoticeText: { flex: 1, fontSize: 11, fontWeight: '600', color: '#92400E' },

  calendarCard: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    overflow: 'hidden',
    backgroundColor: '#FFFFFF',
  },
  promptBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#EFF6FF',
    borderBottomWidth: 1,
    borderBottomColor: '#DBEAFE',
  },
  promptText: { flex: 1, fontSize: 11, fontWeight: '600', color: '#1E40AF' },
  calendarInner: { padding: 12 },

  monthNav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  navBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F8FAFC',
  },
  navBtnDisabled: { opacity: 0.3 },
  monthTitle: { fontSize: 13, fontWeight: '800', color: '#0F172A' },

  weekdayRow: { flexDirection: 'row', marginBottom: 6 },
  weekdayText: { flex: 1, textAlign: 'center', fontSize: 10, fontWeight: '700', color: '#94A3B8' },

  daysGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  dayCellWrap: {
    width: '14.2857%',
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 1,
    position: 'relative',
  },
  rangeRibbon: {
    position: 'absolute',
    top: 2,
    bottom: 2,
    backgroundColor: '#DBEAFE',
  },
  rangeRibbonFull: { left: 0, right: 0 },
  rangeRibbonRight: { left: '50%', right: 0 },
  rangeRibbonLeft: { left: 0, right: '50%' },

  dayCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayPast: { backgroundColor: 'transparent' },
  dayBooked: { backgroundColor: '#FFF1F2', borderWidth: 1, borderColor: '#FECDD3' },
  daySelected: { backgroundColor: '#2563EB' },
  dayInRange: { backgroundColor: 'transparent' },
  dayDefault: { backgroundColor: 'transparent' },

  dayNum: { fontSize: 12, fontWeight: '700' },
  dayNumPast: { color: '#CBD5E1', fontWeight: '500' },
  dayNumBooked: { color: '#FB7185', textDecorationLine: 'line-through' },
  dayNumSelected: { color: '#FFFFFF' },
  dayNumInRange: { color: '#1E3A8A' },
  dayNumDefault: { color: '#1E293B' },

  todayDot: { width: 4, height: 4, borderRadius: 2, backgroundColor: '#0F172A', marginTop: 1 },
  todayDotWhite: { backgroundColor: '#FFFFFF' },

  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendDot: { width: 9, height: 9, borderRadius: 5, borderWidth: 1 },
  legendSquare: { width: 10, height: 10, borderRadius: 2, borderWidth: 1 },
  legendDotSmall: { width: 6, height: 6, borderRadius: 3 },
  legendSelected: { backgroundColor: '#2563EB', borderColor: '#2563EB' },
  legendRange: { backgroundColor: '#DBEAFE', borderColor: '#BFDBFE' },
  legendBooked: { backgroundColor: '#FFE4E6', borderColor: '#FDA4AF' },
  legendToday: { backgroundColor: '#0F172A' },
  legendText: { fontSize: 10, fontWeight: '500', color: '#64748B' },

  timeRow: { flexDirection: 'row', gap: 10, marginTop: 12 },
  timeLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 5 },
  timeLabelText: { fontSize: 10, fontWeight: '700', color: '#64748B', letterSpacing: 0.5 },
  timeSelectBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 38,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  timeSelectVal: { fontSize: 12, fontWeight: '700', color: '#0F172A' },

  amberNotice: {
    marginTop: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  amberNoticeText: { fontSize: 11, fontWeight: '500', color: '#92400E' },

  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'flex-end',
  },
  timeSheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    padding: 16,
    paddingBottom: 24,
  },
  timeSheetTitle: { fontSize: 15, fontWeight: '700', color: '#0F172A', marginBottom: 10 },
  timeOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 10,
  },
  timeOptionRowActive: { backgroundColor: '#EFF6FF' },
  timeOptionText: { fontSize: 14, fontWeight: '600', color: '#334155' },
  timeOptionTextActive: { color: '#2563EB', fontWeight: '700' },
});
