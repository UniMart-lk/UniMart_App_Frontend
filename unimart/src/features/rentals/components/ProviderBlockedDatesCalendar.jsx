import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function pad2(n) {
  return String(n).padStart(2, '0');
}

function toKey(year, monthIdx, day) {
  return `${year}-${pad2(monthIdx + 1)}-${pad2(day)}`;
}

function parseKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function formatKeyShort(key) {
  const dt = parseKey(key);
  return `${SHORT_MONTHS[dt.getMonth()]} ${dt.getDate()}`;
}

function getGroupedRanges(blockedKeys, todayKey) {
  const sorted = Array.from(blockedKeys)
    .filter((k) => k >= todayKey)
    .sort();
  if (sorted.length === 0) return [];

  const groups = [];
  let start = sorted[0];
  let prev = sorted[0];

  for (let i = 1; i < sorted.length; i += 1) {
    const cur = sorted[i];
    const diffDays = Math.round((parseKey(cur).getTime() - parseKey(prev).getTime()) / 86400000);
    if (diffDays === 1) {
      prev = cur;
    } else {
      groups.push({ start, end: prev });
      start = cur;
      prev = cur;
    }
  }
  groups.push({ start, end: prev });
  return groups;
}

export default function ProviderBlockedDatesCalendar({ blockedDates = [], onChange }) {
  const now = useMemo(() => new Date(), []);
  const todayKey = toKey(now.getFullYear(), now.getMonth(), now.getDate());

  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth());
  const [mode, setMode] = useState('single'); // 'single' | 'range'
  const [rangeStartKey, setRangeStartKey] = useState(null);

  const blockedSet = useMemo(() => new Set(blockedDates), [blockedDates]);
  const upcomingCount = useMemo(
    () => blockedDates.filter((k) => k >= todayKey).length,
    [blockedDates, todayKey]
  );
  const groupedRanges = useMemo(
    () => getGroupedRanges(blockedSet, todayKey),
    [blockedSet, todayKey]
  );

  const commitSet = (nextSet) => {
    const next = Array.from(nextSet)
      .filter((k) => k >= todayKey)
      .sort();
    onChange(next);
  };

  const canGoPrev =
    viewYear > now.getFullYear() || (viewYear === now.getFullYear() && viewMonth > now.getMonth());
  const maxDate = new Date(now.getFullYear(), now.getMonth() + 11, 1);
  const canGoNext =
    viewYear < maxDate.getFullYear() || (viewYear === maxDate.getFullYear() && viewMonth < maxDate.getMonth());

  const changeMonth = (delta) => {
    const next = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  };

  const monthTitle = new Date(viewYear, viewMonth, 1).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const startWeekday = new Date(viewYear, viewMonth, 1).getDay();

  const handleDayPress = (key) => {
    if (key < todayKey) return;

    if (mode === 'single') {
      const next = new Set(blockedSet);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      commitSet(next);
      return;
    }

    if (!rangeStartKey) {
      setRangeStartKey(key);
      return;
    }

    let a = parseKey(rangeStartKey);
    let b = parseKey(key);
    if (b < a) [a, b] = [b, a];
    const next = new Set(blockedSet);
    const cur = new Date(a.getFullYear(), a.getMonth(), a.getDate());
    while (cur <= b) {
      const k = toKey(cur.getFullYear(), cur.getMonth(), cur.getDate());
      if (k >= todayKey) next.add(k);
      cur.setDate(cur.getDate() + 1);
    }
    setRangeStartKey(null);
    commitSet(next);
  };

  const handleBlockWeekends = () => {
    const next = new Set(blockedSet);
    for (let d = 1; d <= daysInMonth; d += 1) {
      const key = toKey(viewYear, viewMonth, d);
      if (key < todayKey) continue;
      const dow = new Date(viewYear, viewMonth, d).getDay();
      if (dow === 0 || dow === 6) next.add(key);
    }
    commitSet(next);
  };

  const handleBlockNext3 = () => {
    const next = new Set(blockedSet);
    const start = parseKey(todayKey);
    for (let i = 0; i < 3; i += 1) {
      const cur = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      next.add(toKey(cur.getFullYear(), cur.getMonth(), cur.getDate()));
    }
    commitSet(next);
  };

  const handleOpenFullMonth = () => {
    const next = new Set(blockedSet);
    for (let d = 1; d <= daysInMonth; d += 1) {
      next.delete(toKey(viewYear, viewMonth, d));
    }
    setRangeStartKey(null);
    commitSet(next);
  };

  const handleClearAll = () => {
    setRangeStartKey(null);
    onChange([]);
  };

  const handleUnblockRange = (startKey, endKey) => {
    const next = new Set(blockedSet);
    const cur = parseKey(startKey);
    const end = parseKey(endKey);
    while (cur <= end) {
      next.delete(toKey(cur.getFullYear(), cur.getMonth(), cur.getDate()));
      cur.setDate(cur.getDate() + 1);
    }
    commitSet(next);
  };

  const guidanceText =
    mode === 'single'
      ? 'Tap an open date to block it, or tap a red date to reopen'
      : !rangeStartKey
      ? 'Step 1: Tap the first day you want to block'
      : `Step 2: Now tap the last day to block (from ${formatKeyShort(rangeStartKey)})`;

  const cells = [];
  for (let i = 0; i < startWeekday; i += 1) {
    cells.push(null);
  }
  for (let d = 1; d <= daysInMonth; d += 1) {
    cells.push(d);
  }
  while (cells.length % 7 !== 0) {
    cells.push(null);
  }

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.headerRow}>
        <View style={styles.flex}>
          <Text style={styles.title}>Availability Calendar</Text>
          <Text style={styles.subtitle}>Block dates when your item is unavailable</Text>
        </View>
        <View style={styles.headerActions}>
          <View style={[styles.statusBadge, upcomingCount === 0 ? styles.openBadge : styles.blockedBadge]}>
            <Text style={[styles.statusBadgeText, upcomingCount === 0 ? styles.openBadgeText : styles.blockedBadgeText]}>
              {upcomingCount === 0 ? 'All Open' : `${upcomingCount} Blocked`}
            </Text>
          </View>
          <TouchableOpacity onPress={handleClearAll} style={styles.clearBtn} hitSlop={6}>
            <Text style={styles.clearBtnText}>Clear</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Selection Mode Toggle */}
      <View style={styles.modeToggle}>
        <TouchableOpacity
          style={[styles.modeBtn, mode === 'single' && styles.modeBtnActive]}
          onPress={() => {
            setMode('single');
            setRangeStartKey(null);
          }}
          activeOpacity={0.85}
        >
          <Text style={[styles.modeBtnText, mode === 'single' && styles.modeBtnTextActive]}>
            Tap Single Days
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.modeBtn, mode === 'range' && styles.modeBtnActive]}
          onPress={() => {
            setMode('range');
            setRangeStartKey(null);
          }}
          activeOpacity={0.85}
        >
          <Text style={[styles.modeBtnText, mode === 'range' && styles.modeBtnTextActive]}>
            Block Date Range
          </Text>
        </TouchableOpacity>
      </View>

      {/* Quick Action Chips */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.quickRow}
      >
        <Text style={styles.quickLabel}>QUICK:</Text>
        <TouchableOpacity style={styles.quickChip} onPress={handleBlockWeekends}>
          <Text style={styles.quickChipText}>+ Block Weekends</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.quickChip} onPress={handleBlockNext3}>
          <Text style={styles.quickChipText}>+ Next 3 Days</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.quickChip} onPress={handleOpenFullMonth}>
          <Text style={styles.quickChipText}>Open Full Month</Text>
        </TouchableOpacity>
      </ScrollView>

      {/* Calendar Card */}
      <View style={styles.calendarCard}>
        <View style={styles.promptBanner}>
          <Ionicons name="calendar-outline" size={14} color="#E11D48" />
          <Text style={styles.promptText}>{guidanceText}</Text>
        </View>

        <View style={styles.calendarInner}>
          {/* Month Navigation */}
          <View style={styles.monthNav}>
            <TouchableOpacity
              style={[styles.navBtn, !canGoPrev && styles.navBtnDisabled]}
              onPress={() => changeMonth(-1)}
              disabled={!canGoPrev}
            >
              <Ionicons name="chevron-back" size={18} color="#334155" />
            </TouchableOpacity>
            <Text style={styles.monthTitle}>{monthTitle}</Text>
            <TouchableOpacity
              style={[styles.navBtn, !canGoNext && styles.navBtnDisabled]}
              onPress={() => changeMonth(1)}
              disabled={!canGoNext}
            >
              <Ionicons name="chevron-forward" size={18} color="#334155" />
            </TouchableOpacity>
          </View>

          {/* Weekday Header */}
          <View style={styles.weekdayRow}>
            {WEEKDAYS.map((w) => (
              <Text key={w} style={styles.weekdayText}>
                {w}
              </Text>
            ))}
          </View>

          {/* Days Grid */}
          <View style={styles.daysGrid}>
            {cells.map((day, idx) => {
              if (!day) {
                return <View key={`empty-${idx}`} style={styles.dayCellWrap} />;
              }
              const key = toKey(viewYear, viewMonth, day);
              const isPast = key < todayKey;
              const isToday = key === todayKey;
              const isBlocked = !isPast && blockedSet.has(key);
              const isPendingStart = mode === 'range' && rangeStartKey === key;

              const prevKey = day > 1 ? toKey(viewYear, viewMonth, day - 1) : '';
              const nextKey = day < daysInMonth ? toKey(viewYear, viewMonth, day + 1) : '';
              const prevBlocked = day > 1 && prevKey >= todayKey && blockedSet.has(prevKey);
              const nextBlocked = day < daysInMonth && nextKey >= todayKey && blockedSet.has(nextKey);

              return (
                <View key={key} style={styles.dayCellWrap}>
                  {isBlocked && (prevBlocked || nextBlocked) ? (
                    <View
                      style={[
                        styles.rangeStrip,
                        prevBlocked && nextBlocked
                          ? styles.rangeStripFull
                          : nextBlocked
                          ? styles.rangeStripRight
                          : styles.rangeStripLeft,
                      ]}
                    />
                  ) : null}
                  <TouchableOpacity
                    style={[
                      styles.dayCircle,
                      isPast
                        ? styles.dayPast
                        : isPendingStart
                        ? styles.dayPendingStart
                        : isBlocked
                        ? styles.dayBlocked
                        : styles.dayOpen,
                    ]}
                    disabled={isPast}
                    onPress={() => handleDayPress(key)}
                    activeOpacity={0.8}
                  >
                    <Text
                      style={[
                        styles.dayNum,
                        isPast
                          ? styles.dayNumPast
                          : isPendingStart || isBlocked
                          ? styles.dayNumBlocked
                          : styles.dayNumOpen,
                      ]}
                    >
                      {day}
                    </Text>
                    {isToday ? (
                      <View
                        style={[
                          styles.todayDot,
                          (isBlocked || isPendingStart) && styles.todayDotWhite,
                        ]}
                      />
                    ) : null}
                  </TouchableOpacity>
                </View>
              );
            })}
          </View>

          {/* Legend */}
          <View style={styles.legendRow}>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, styles.legendOpen]} />
              <Text style={styles.legendText}>Available</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, styles.legendBlocked]} />
              <Text style={styles.legendText}>Blocked</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.legendDotSmall, styles.legendToday]} />
              <Text style={styles.legendText}>Today</Text>
            </View>
            <View style={styles.legendItem}>
              <View style={[styles.legendDot, styles.legendPast]} />
              <Text style={styles.legendText}>Past</Text>
            </View>
          </View>
        </View>
      </View>

      {/* Removable Blocked Dates Summary */}
      <View style={styles.summaryBox}>
        <View style={styles.summaryHeader}>
          <Text style={styles.summaryTitle}>BLOCKED DATES SUMMARY</Text>
          <Text style={styles.summarySub}>Upcoming only</Text>
        </View>
        {groupedRanges.length === 0 ? (
          <Text style={styles.allOpenText}>All upcoming dates are open for booking.</Text>
        ) : (
          <View style={styles.chipsWrap}>
            {groupedRanges.map((g) => {
              const label =
                g.start === g.end
                  ? formatKeyShort(g.start)
                  : `${formatKeyShort(g.start)} – ${formatKeyShort(g.end)}`;
              return (
                <View key={`${g.start}-${g.end}`} style={styles.blockedChip}>
                  <Text style={styles.blockedChipText}>{label}</Text>
                  <TouchableOpacity
                    onPress={() => handleUnblockRange(g.start, g.end)}
                    hitSlop={6}
                    accessibilityLabel={`Unblock ${label}`}
                  >
                    <Ionicons name="close" size={13} color="#BE123C" />
                  </TouchableOpacity>
                </View>
              );
            })}
          </View>
        )}
      </View>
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
  statusBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, borderWidth: 1 },
  openBadge: { backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' },
  blockedBadge: { backgroundColor: '#FFF1F2', borderColor: '#FECDD3' },
  statusBadgeText: { fontSize: 11, fontWeight: '700' },
  openBadgeText: { color: '#047857' },
  blockedBadgeText: { color: '#BE123C' },
  clearBtn: { paddingHorizontal: 6, paddingVertical: 4 },
  clearBtnText: { fontSize: 11, fontWeight: '600', color: '#64748B' },

  modeToggle: {
    flexDirection: 'row',
    gap: 4,
    padding: 4,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    marginBottom: 10,
  },
  modeBtn: { flex: 1, paddingVertical: 7, borderRadius: 9, alignItems: 'center' },
  modeBtnActive: { backgroundColor: '#FFFFFF' },
  modeBtnText: { fontSize: 12, fontWeight: '600', color: '#64748B' },
  modeBtnTextActive: { color: '#0F172A', fontWeight: '700' },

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
  quickChipText: { fontSize: 11, fontWeight: '600', color: '#334155' },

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
    backgroundColor: '#FFF1F2',
    borderBottomWidth: 1,
    borderBottomColor: '#FFE4E6',
  },
  promptText: { flex: 1, fontSize: 11, fontWeight: '600', color: '#9F1239' },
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
  rangeStrip: {
    position: 'absolute',
    top: 2,
    bottom: 2,
    backgroundColor: '#FFE4E6',
  },
  rangeStripFull: { left: 0, right: 0 },
  rangeStripRight: { left: '50%', right: 0 },
  rangeStripLeft: { left: 0, right: '50%' },

  dayCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayPast: { backgroundColor: 'transparent' },
  dayOpen: { backgroundColor: '#ECFDF5' },
  dayBlocked: { backgroundColor: '#F43F5E' },
  dayPendingStart: { backgroundColor: '#E11D48', borderWidth: 2, borderColor: '#FDA4AF' },

  dayNum: { fontSize: 12, fontWeight: '700' },
  dayNumPast: { color: '#CBD5E1', fontWeight: '500' },
  dayNumOpen: { color: '#064E3B' },
  dayNumBlocked: { color: '#FFFFFF' },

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
  legendDotSmall: { width: 6, height: 6, borderRadius: 3 },
  legendOpen: { backgroundColor: '#D1FAE5', borderColor: '#34D399' },
  legendBlocked: { backgroundColor: '#F43F5E', borderColor: '#F43F5E' },
  legendToday: { backgroundColor: '#0F172A' },
  legendPast: { backgroundColor: '#F1F5F9', borderColor: '#CBD5E1' },
  legendText: { fontSize: 10, fontWeight: '500', color: '#64748B' },

  summaryBox: {
    marginTop: 12,
    padding: 12,
    borderRadius: 14,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  summaryHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  summaryTitle: { fontSize: 10, fontWeight: '700', color: '#334155', letterSpacing: 0.6 },
  summarySub: { fontSize: 10, fontWeight: '600', color: '#047857' },
  allOpenText: { fontSize: 12, fontWeight: '500', color: '#047857' },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  blockedChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: '#FFE4E6',
    borderWidth: 1,
    borderColor: '#FECDD3',
  },
  blockedChipText: { fontSize: 11, fontWeight: '700', color: '#9F1239' },
});
