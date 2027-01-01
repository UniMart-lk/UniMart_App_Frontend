import React, { useEffect, useSyncExternalStore, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

// Share the platform preference across all mounted images and placeholders.
let reduced = true;
const listeners = new Set();
const notify = value => {
  reduced = value;
  listeners.forEach(listener => listener(value));
};
let motionSubscription;
function subscribe(listener) {
  if (!listeners.size) {
    AccessibilityInfo.isReduceMotionEnabled().then(notify).catch(() => notify(true));
    motionSubscription = AccessibilityInfo.addEventListener('reduceMotionChanged', notify);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) motionSubscription?.remove();
  };
}
const readMotion = () => reduced;
export function useReducedMotion() {
  return useSyncExternalStore(subscribe, readMotion, () => true);
}

export function Reveal({ children, style }) {
  const noMotion = useReducedMotion();
  const [opacity] = useState(() => new Animated.Value(noMotion ? 1 : 0));
  useEffect(() => {
    if (noMotion) { opacity.setValue(1); return; }
    const fade = Animated.timing(opacity, { toValue: 1, duration: 250, useNativeDriver: true, isInteraction: false });
    fade.start();
    return () => fade.stop();
  }, [noMotion, opacity]);
  return <Animated.View style={[style, { opacity }]}>{children}</Animated.View>;
}

export function Retry({ onPress, message = 'Could not load data.' }) {
  return <Pressable accessibilityRole="button" onPress={onPress} style={s.retry}>
    <Text style={{ color: '#64748B' }}>{message}</Text>
    <Text style={{ color: '#2563EB', fontWeight: '600' }}>Retry</Text>
  </Pressable>;
}

export default function Skeleton({ kind = 'list', count, style }) {
  const { width } = useWindowDimensions();
  const noMotion = useReducedMotion();
  const [visible, setVisible] = useState(false);
  const [progress] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const timer = setTimeout(() => setVisible(true), 150);
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (!visible || noMotion) return;
    const loop = Animated.loop(Animated.timing(progress, {
      toValue: 1, duration: 1400, easing: Easing.linear, useNativeDriver: true, isInteraction: false,
    }));
    loop.start();
    return () => loop.stop();
  }, [visible, noMotion, progress]);
  const bar = (w, height, radius = 6) => <View style={{ width: w, height, borderRadius: radius, backgroundColor: '#E8EDF3' }} />;
  const lines = <View style={s.lines}>{bar('68%', 14)}{bar('94%', 11)}{bar('44%', 10)}</View>;
  const repeat = (n, render) => Array.from({ length: count ?? n }, (_, i) => render(i));
  const card = (key, horizontal) => <View key={key} style={[s.card, { width: horizontal ? 168 : '48%' }]}>
    {bar('100%', horizontal ? 124 : 149, 10)}<View style={s.inset}>{lines}</View>
  </View>;
  let body;
  switch (kind) {
    case 'grid':
      body = <View style={s.grid}>{repeat(6, i => card(i, false))}</View>; break;
    case 'strip':
      body = <View style={s.row}>{repeat(3, i => card(i, true))}</View>; break;
    case 'icons':
      body = <View style={s.icons}>{repeat(4, i => <View key={i}>{bar(48, 48, 24)}</View>)}</View>; break;
    case 'greeting':
      body = <View style={{ gap: 8 }}>{bar(135, 20)}{bar(76, 12)}</View>; break;
    case 'details':
      body = <>{bar('100%', Math.min(width, 380), 0)}
        <View style={s.inset}>{bar('70%', 24)}{bar('38%', 23)}{lines}{bar('100%', 120, 12)}{lines}</View></>; break;
    case 'profile':
    case 'form':
      body = <View style={s.inset}>
        <View style={s.identity}>{bar(88, 88, 44)}{bar(160, 18)}{bar(118, 12)}</View>
        {repeat(6, i => <View key={i} style={s.field}>{bar('37%', 12)}{bar('100%', 40, 9)}</View>)}
      </View>; break;
    case 'chat':
      body = <View style={s.inset}>{repeat(7, i => <View key={i} style={{ alignItems: i % 2 ? 'flex-end' : 'flex-start' }}>
        {bar(i % 3 ? '54%' : '73%', i % 3 ? 44 : 72, 17)}
      </View>)}</View>; break;
    case 'booking':
    case 'review':
      body = <View style={s.inset}>{repeat(3, i => <View key={i} style={s.panel}>
        <View style={s.row}>{bar(42, 42, 21)}{bar('48%', 15)}</View>{lines}
      </View>)}</View>; break;
    default:
      body = <View style={s.inset}>{repeat(6, i => <View key={i} style={s.row}>
        {kind === 'list' ? bar(82, 82, 10) : bar(48, 48, 24)}{lines}
      </View>)}</View>;
  }
  return <View accessible accessibilityLabel="Loading" accessibilityState={{ busy: true }}
    pointerEvents="none" style={[s.root, style]}>
    <View style={{ opacity: visible ? 1 : 0 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">{body}</View>
    {visible && !noMotion && <Animated.View style={[s.shine, { transform: [{ translateX:
      progress.interpolate({ inputRange: [0, 1], outputRange: [-width, width * 1.45] }) }] }]}>
      <LinearGradient colors={['#F5F7FA00', '#F5F7FAAC', '#F5F7FA00']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
    </Animated.View>}
  </View>;
}

const s = StyleSheet.create({
  root: { overflow: 'hidden', width: '100%', flexShrink: 1 },
  shine: { position: 'absolute', top: 0, bottom: 0, width: '65%' },
  lines: { flexGrow: 1, flexShrink: 1, gap: 10, minWidth: '45%' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 13 },
  grid: { padding: 14, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 14 },
  icons: { flexDirection: 'row', justifyContent: 'space-around', padding: 12 },
  card: { borderWidth: 1, borderColor: '#E8EDF3', borderRadius: 12, overflow: 'hidden' },
  inset: { padding: 15, gap: 19 },
  identity: { alignItems: 'center', gap: 12, padding: 12 },
  field: { gap: 8 },
  panel: { padding: 15, borderWidth: 1, borderColor: '#E8EDF3', borderRadius: 12, gap: 14 },
  retry: { alignItems: 'center', padding: 15, gap: 8 },
});
