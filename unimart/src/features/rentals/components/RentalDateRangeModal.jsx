import React, { useState } from 'react';
import { View, Text, StyleSheet, Modal, TouchableOpacity, ScrollView, Pressable, Dimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { validateSearchPeriod } from '../utils/rentalSearch';

const { height } = Dimensions.get('window');

// Colours, weekday row and 30-minute campus pickup slots (07:00 AM - 09:00 PM) as in BookRentalModal
const COLORS = {
  primary: '#2563EB',
  primaryLight: '#EFF6FF',
  border: '#E2E8F0',
  text: '#0F172A',
  textSecondary: '#64748B',
  textMuted: '#94A3B8',
  danger: '#B91C1C',
};
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function formatTimeLabel(hour, minute) {
  const period = hour >= 12 ? 'PM' : 'AM';
  const hour12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${String(hour12).padStart(2, '0')}:${String(minute).padStart(2, '0')} ${period}`;
}

const TIME_SLOTS = (() => {
  const slots = [];
  for (let hour = 7; hour <= 21; hour += 1) {
    slots.push({ hour, minute: 0, label: formatTimeLabel(hour, 0) });
    if (hour < 21) slots.push({ hour, minute: 30, label: formatTimeLabel(hour, 30) });
  }
  return slots;
})();

const startOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
const isSameDay = (a, b) =>
  Boolean(a && b) && a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const atTime = (day, time) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), time.hour, time.minute, 0, 0);

function buildCalendarDays(year, month) {
  const cells = [];
  const leadingEmpty = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  for (let i = 0; i < leadingEmpty; i += 1) cells.push(null);
  for (let day = 1; day <= daysInMonth; day += 1) cells.push(new Date(year, month, day));
  return cells;
}

// The first pickup slot on `day` that has not started yet, or the preferred time when it is still ahead
function firstOpenSlot(day, preferred, now = new Date()) {
  if (atTime(day, preferred) >= now) return preferred;
  const open = TIME_SLOTS.find((slot) => atTime(day, slot) >= now);
  return open ? { hour: open.hour, minute: open.minute } : null;
}

function TimeRow({ label, value, day, isDisabled, onSelect }) {
  return (
    <>
      <Text style={styles.timeSubheading}>{label}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.timeScrollRow}>
        {TIME_SLOTS.map((slot) => {
          const selected = value.hour === slot.hour && value.minute === slot.minute;
          const disabled = !day || isDisabled(slot);
          return (
            <TouchableOpacity
              key={slot.label}
              style={[styles.timeChip, selected && styles.timeChipSelected, disabled && styles.timeChipDisabled]}
              onPress={() => onSelect({ hour: slot.hour, minute: slot.minute })}
              disabled={disabled}
              accessibilityRole="button"
              accessibilityState={{ selected, disabled }}
              accessibilityLabel={`${label} ${slot.label}`}
            >
              <Text style={[styles.timeChipText, selected && styles.timeChipTextSelected]}>{slot.label}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </>
  );
}

/**
 * Choose the rental period to search for: a start and end day on a calendar, plus pickup and return times.
 * Built like BookRentalModal (local day + campus time slot); it only sets search dates and never creates a booking.
 * @param {object} props
 * @param {boolean} props.visible
 * @param {function} props.onClose
 * @param {function} props.onApply - called with { startDate: Date, endDate: Date }, or null to clear the dates
 * @param {Date|null} props.startDate - current search start
 * @param {Date|null} props.endDate - current search end
 * @param {string} [props.title='Select Dates']
 * @param {boolean} [props.showTimes=true] - false: whole days only (no pickup or return time), e.g. a listing's availability
 * @param {function} [props.validatePeriod] - (startDate, endDate) => problem text or null; defaults to the search rules
 */
export default function RentalDateRangeModal({
  visible,
  onClose,
  onApply,
  startDate,
  endDate,
  title = 'Select Dates',
  showTimes = true,
  validatePeriod = validateSearchPeriod,
}) {
  const today = startOfDay(new Date());
  const [startDay, setStartDay] = useState(startDate ? startOfDay(startDate) : null);
  const [endDay, setEndDay] = useState(endDate ? startOfDay(endDate) : null);
  const [pickupTime, setPickupTime] = useState(startDate ? { hour: startDate.getHours(), minute: startDate.getMinutes() } : { hour: 9, minute: 0 });
  const [returnTime, setReturnTime] = useState(endDate ? { hour: endDate.getHours(), minute: endDate.getMinutes() } : { hour: 9, minute: 0 });
  const [month, setMonth] = useState({ year: (startDate ?? today).getFullYear(), month: (startDate ?? today).getMonth() });
  const [showError, setShowError] = useState(false);

  // Opening the picker starts from the dates in use
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) {
      setStartDay(startDate ? startOfDay(startDate) : null);
      setEndDay(endDate ? startOfDay(endDate) : null);
      setPickupTime(startDate ? { hour: startDate.getHours(), minute: startDate.getMinutes() } : { hour: 9, minute: 0 });
      setReturnTime(endDate ? { hour: endDate.getHours(), minute: endDate.getMinutes() } : { hour: 9, minute: 0 });
      setMonth({ year: (startDate ?? today).getFullYear(), month: (startDate ?? today).getMonth() });
      setShowError(false);
    }
  }

  const handleDayPress = (day) => {
    setShowError(false);
    // First tap (or a tap before the start, or after a complete range) sets the start; the next sets the end
    if (!startDay || endDay || day < startDay) {
      setStartDay(day);
      setEndDay(null);
      const slot = firstOpenSlot(day, pickupTime);
      if (slot) setPickupTime(slot);
      return;
    }
    setEndDay(day);
  };

  const period =
    startDay && endDay
      ? showTimes
        ? { startDate: atTime(startDay, pickupTime), endDate: atTime(endDay, returnTime) }
        : { startDate: startDay, endDate: endDay }
      : null;
  const problem = !startDay
    ? 'Choose a start date.'
    : !endDay
      ? showTimes
        ? 'Choose an end date (the same day works for a few hours).'
        : 'Choose an end date (tap the same day again for one day).'
      : validatePeriod(period.startDate, period.endDate);

  const handleApply = () => {
    if (problem) {
      setShowError(true);
      return;
    }
    onApply(period);
    onClose();
  };

  const handleClear = () => {
    onApply(null);
    onClose();
  };

  const canGoPrevMonth = month.year > today.getFullYear() || (month.year === today.getFullYear() && month.month > today.getMonth());
  const changeMonth = (delta) =>
    setMonth((current) => {
      const next = new Date(current.year, current.month + delta, 1);
      return { year: next.getFullYear(), month: next.getMonth() };
    });
  const monthLabel = new Date(month.year, month.month, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  const now = new Date();
  const dayLabel = (day) => (day ? day.toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short' }) : 'Select');

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.overlay} onPress={onClose}>
        <Pressable style={styles.bottomSheet} onStartShouldSetResponder={() => true}>
          <View style={styles.dragHandle} />
          <View style={styles.header}>
            <Text style={styles.headerTitle}>{title}</Text>
            <TouchableOpacity onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close">
              <Ionicons name="close" size={24} color={COLORS.textSecondary} />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
            <View style={styles.summaryRow}>
              <View style={styles.summaryBox}>
                <Text style={styles.summaryLabel}>Start Date</Text>
                <Text style={[styles.summaryValue, !startDay && styles.summaryPlaceholder]}>{dayLabel(startDay)}</Text>
              </View>
              <Ionicons name="arrow-forward" size={18} color={COLORS.textMuted} />
              <View style={styles.summaryBox}>
                <Text style={styles.summaryLabel}>End Date</Text>
                <Text style={[styles.summaryValue, !endDay && styles.summaryPlaceholder]}>{dayLabel(endDay)}</Text>
              </View>
            </View>

            <View style={styles.calendarCard}>
              <View style={styles.calendarHeader}>
                <TouchableOpacity
                  style={[styles.calendarNavBtn, !canGoPrevMonth && styles.calendarNavBtnDisabled]}
                  onPress={() => changeMonth(-1)}
                  disabled={!canGoPrevMonth}
                  accessibilityRole="button"
                  accessibilityLabel="Previous month"
                >
                  <Ionicons name="chevron-back" size={16} color={COLORS.text} />
                </TouchableOpacity>
                <Text style={styles.calendarMonthText}>{monthLabel}</Text>
                <TouchableOpacity style={styles.calendarNavBtn} onPress={() => changeMonth(1)} accessibilityRole="button" accessibilityLabel="Next month">
                  <Ionicons name="chevron-forward" size={16} color={COLORS.text} />
                </TouchableOpacity>
              </View>
              <View style={styles.calendarWeekdaysRow}>
                {WEEKDAYS.map((day) => (
                  <Text key={day} style={styles.calendarWeekdayText}>
                    {day}
                  </Text>
                ))}
              </View>
              <View style={styles.calendarGrid}>
                {buildCalendarDays(month.year, month.month).map((day, idx) => {
                  if (!day) return <View key={`empty-${idx}`} style={styles.calendarDayCell} />;
                  const isPast = day < today;
                  const isEdge = isSameDay(day, startDay) || isSameDay(day, endDay);
                  const inRange = startDay && endDay && day > startDay && day < endDay;
                  const isTodayCell = isSameDay(day, today);
                  return (
                    <TouchableOpacity
                      key={day.toISOString()}
                      style={[
                        styles.calendarDayCell,
                        inRange && styles.calendarDayCellInRange,
                        isEdge && styles.calendarDayCellSelected,
                        !isEdge && !inRange && isTodayCell && styles.calendarDayCellToday,
                        isPast && styles.calendarDayCellDisabled,
                      ]}
                      onPress={() => handleDayPress(day)}
                      disabled={isPast}
                      accessibilityRole="button"
                      accessibilityState={{ selected: isEdge, disabled: isPast }}
                      accessibilityLabel={day.toDateString()}
                    >
                      <Text style={[styles.calendarDayText, isEdge && styles.calendarDayTextSelected, isPast && styles.calendarDayTextDisabled]}>
                        {day.getDate()}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {showTimes ? (
            <>
            <TimeRow
              label="Pickup time"
              value={pickupTime}
              day={startDay}
              // A pickup today cannot be earlier than now
              isDisabled={(slot) => atTime(startDay, slot) < now}
              onSelect={(time) => {
                setPickupTime(time);
                setShowError(false);
              }}
            />
            <TimeRow
              label="Return time"
              value={returnTime}
              day={endDay}
              isDisabled={(slot) => Boolean(startDay && endDay && isSameDay(startDay, endDay)) && (slot.hour * 60 + slot.minute) <= (pickupTime.hour * 60 + pickupTime.minute)}
              onSelect={(time) => {
                setReturnTime(time);
                setShowError(false);
              }}
            />
            </>
            ) : null}

            {showError && problem ? (
              <Text style={styles.errorText} accessibilityRole="alert">
                {problem}
              </Text>
            ) : null}
          </ScrollView>

          <View style={styles.bottomBar}>
            <TouchableOpacity style={styles.clearBtn} onPress={handleClear} accessibilityRole="button" accessibilityLabel="Clear dates">
              <Text style={styles.clearBtnText}>Clear Dates</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.applyBtn} onPress={handleApply} accessibilityRole="button" accessibilityLabel={showTimes ? 'Search these dates' : 'Confirm these dates'}>
              <Text style={styles.applyBtnText}>Confirm Dates</Text>
            </TouchableOpacity>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.6)' },
  bottomSheet: { backgroundColor: '#FFF', borderTopLeftRadius: 24, borderTopRightRadius: 24, height: height * 0.85 },
  dragHandle: { width: 40, height: 4, backgroundColor: '#CBD5E1', borderRadius: 2, alignSelf: 'center', marginTop: 10 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, borderBottomWidth: 1, borderColor: '#F1F5F9' },
  headerTitle: { fontSize: 20, fontWeight: 'bold', color: COLORS.text },
  scrollContent: { padding: 20, paddingBottom: 110 },
  summaryRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 14 },
  summaryBox: { flex: 1, borderWidth: 1, borderColor: COLORS.border, borderRadius: 10, paddingVertical: 10, paddingHorizontal: 12 },
  summaryLabel: { fontSize: 12, color: COLORS.textSecondary, fontWeight: '600' },
  summaryValue: { marginTop: 2, fontSize: 14, fontWeight: '700', color: COLORS.text },
  summaryPlaceholder: { color: COLORS.textMuted, fontWeight: '500' },
  // Calendar: same values as BookRentalModal
  calendarCard: { backgroundColor: '#F8FAFC', borderRadius: 12, borderWidth: 1, borderColor: COLORS.border, padding: 12, marginBottom: 12 },
  calendarHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  calendarNavBtn: { width: 30, height: 30, borderRadius: 8, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: COLORS.border, alignItems: 'center', justifyContent: 'center' },
  calendarNavBtnDisabled: { opacity: 0.4 },
  calendarMonthText: { fontSize: 14, fontWeight: '700', color: COLORS.text },
  calendarWeekdaysRow: { flexDirection: 'row', marginBottom: 6 },
  calendarWeekdayText: { width: '14.285%', textAlign: 'center', fontSize: 11, fontWeight: '600', color: COLORS.textMuted },
  calendarGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  calendarDayCell: { width: '14.285%', aspectRatio: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 8, marginVertical: 2 },
  calendarDayCellSelected: { backgroundColor: COLORS.primary },
  calendarDayCellInRange: { backgroundColor: COLORS.primaryLight },
  calendarDayCellToday: { borderWidth: 1, borderColor: COLORS.primary, backgroundColor: COLORS.primaryLight },
  calendarDayCellDisabled: { opacity: 0.3 },
  calendarDayText: { fontSize: 13, fontWeight: '600', color: COLORS.text },
  calendarDayTextSelected: { color: '#FFFFFF', fontWeight: '700' },
  calendarDayTextDisabled: { color: COLORS.textMuted },
  timeSubheading: { fontSize: 13, fontWeight: '600', color: COLORS.textSecondary, marginTop: 4, marginBottom: 8 },
  timeScrollRow: { gap: 8, paddingBottom: 10 },
  timeChip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8, backgroundColor: '#F1F5F9', borderWidth: 1, borderColor: COLORS.border },
  timeChipSelected: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  timeChipDisabled: { opacity: 0.35 },
  timeChipText: { fontSize: 12, fontWeight: '600', color: COLORS.text },
  timeChipTextSelected: { color: '#FFFFFF' },
  errorText: { marginTop: 8, fontSize: 13, color: COLORS.danger, fontWeight: '500' },
  bottomBar: { position: 'absolute', bottom: 0, left: 0, right: 0, flexDirection: 'row', padding: 20, paddingBottom: 30, backgroundColor: '#FFF', borderTopWidth: 1, borderColor: '#F1F5F9', gap: 12 },
  clearBtn: { flex: 1, height: 50, borderRadius: 10, borderWidth: 1, borderColor: COLORS.primary, alignItems: 'center', justifyContent: 'center' },
  clearBtnText: { color: COLORS.primary, fontSize: 16, fontWeight: '600' },
  applyBtn: { flex: 2, height: 50, borderRadius: 10, backgroundColor: COLORS.primary, alignItems: 'center', justifyContent: 'center' },
  applyBtnText: { color: '#FFF', fontSize: 16, fontWeight: 'bold' },
});
