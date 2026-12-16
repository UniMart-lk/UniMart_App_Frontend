import { useChat } from '../../chat/ChatContext';
import { Action, s } from '../components/RequestFlow';
import RentalReviewAction from '../components/RentalReviewAction';
import bookingService from '../../../services/bookingService';
import Image from '../../../components/AppImage';
import React, { useCallback, useRef, useState } from 'react';
import { Alert, ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons, MaterialIcons } from '@expo/vector-icons';
import { getRentalErrorMessage, getRentalRequest } from '../services/rentalService';
import { getValidImageUrl } from '../components/RentalCard';
import { getRequestStatusBadge } from '../utils/rentalRequests';
import { getRequestTimeline, toRequestDetails } from '../utils/requestDetails';

const BLUE = '#2563EB';

// One step of the progress list: an icon on a vertical line, with a title and subtitle
function TimelineStep({ step, isLast }) {
  const failed = step.state === 'failed';
  const done = step.state === 'done';
  const current = step.state === 'current';
  let circle;
  if (done) {
    circle = (
      <View style={[styles.stepCircle, styles.stepDone]}>
        <Ionicons name="checkmark" size={18} color="#FFFFFF" />
      </View>
    );
  } else if (failed) {
    circle = (
      <View style={[styles.stepCircle, styles.stepFailed]}>
        <Ionicons name="close" size={18} color="#FFFFFF" />
      </View>
    );
  } else {
    circle = (
      <View style={[styles.stepCircle, styles.stepOpen, current ? styles.stepOpenCurrent : styles.stepOpenUpcoming]}>
        {current ? <View style={styles.stepInnerDot} /> : null}
      </View>
    );
  }
  return (
    <View style={styles.step} accessible accessibilityLabel={`${step.title}, ${step.state === 'done' ? 'done' : step.state}. ${step.subtitle}`}>
      <View style={styles.stepRail}>
        {circle}
        {!isLast ? <View style={[styles.stepLine, done ? styles.stepLineDone : styles.stepLineUpcoming]} /> : null}
      </View>
      <View style={styles.stepText}>
        <Text style={[styles.stepTitle, step.state === 'upcoming' && styles.stepTitleUpcoming, failed && styles.stepTitleFailed]}>
          {step.title}
        </Text>
        <Text style={styles.stepSubtitle}>{step.subtitle}</Text>
      </View>
    </View>
  );
}

/**
 * "Request details" for a renter: one of their rental booking requests with its status, the item, dates and total,
 * a progress timeline and a way to contact the provider. Opened from a card in "My Requests" (?id=<booking id>).
 */
export default function RentalRequestDetailsScreen() {
  const router = useRouter();
  const { notificationRevision, openBookingChat } = useChat();
  const { id } = useLocalSearchParams();
  const bookingId = Array.isArray(id) ? id[0] : id;
  const [openingChat, setOpeningChat] = useState(false);
  const [request, setRequest] = useState(null);
  // 'loading' | 'ready' | 'error'
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState(null);
  const [failedImage, setFailedImage] = useState(null);
  const loadIdRef = useRef(0);

  const load = useCallback(async () => {
    const loadId = ++loadIdRef.current;
    if (!bookingId) {
      setError({ message: 'This request link is missing its id.' });
      setStatus('error');
      return;
    }
    try {
      const booking = await getRentalRequest(bookingId);
      if (loadId !== loadIdRef.current) return;
      const details = toRequestDetails(booking);
      if (!details) throw new Error('Invalid booking response from server.');
      setRequest({ ...details, isProvider: booking.isProvider, canReview: booking.canReview, note: booking.requestNote });
      setError(null);
      setStatus('ready');
    } catch (loadError) {
      if (loadId !== loadIdRef.current) return;
      setError({ status: loadError?.status, message: getRentalErrorMessage(loadError, 'Could not load this request.') });
      setStatus((current) => (current === 'ready' ? 'ready' : 'error'));
    }
  }, [bookingId]);

  useFocusEffect(
    useCallback(() => {
      // Refetch when the screen gains focus or a booking notification arrives.
      load();
      return () => {
        loadIdRef.current += 1;
      };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [load, notificationRevision])
  );

  const handleBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/myRentalRequests');
  };

  const openListing = () => {
    if (request?.listingId !== null && request?.listingId !== undefined) {
      router.push({ pathname: '/rentalDetails', params: { id: String(request.listingId) } });
    }
  };

  const messageProvider = async () => {
    if (!request || openingChat) return;
    setOpeningChat(true);
    try {
      const id = await openBookingChat(request.id);
      router.push({ pathname: '/chat/[id]', params: { id } });
    } catch (error) {
      Alert.alert('Chat unavailable', error.message);
    } finally {
      setOpeningChat(false);
    }
  };

  let body;
  if (status === 'loading') {
    body = (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={BLUE} />
        <Text style={styles.stateText}>Loading request...</Text>
      </View>
    );
  } else if (status === 'error') {
    const needsLogin = error?.status === 401;
    body = (
      <View style={styles.centered}>
        <Ionicons name={needsLogin ? 'lock-closed-outline' : 'cloud-offline-outline'} size={44} color="#94A3B8" />
        <Text style={styles.stateTitle}>{needsLogin ? 'Log in to see this request' : "Couldn't load this request"}</Text>
        <Text style={styles.stateText}>{needsLogin ? 'Your rental requests appear here after you log in.' : error?.message}</Text>
        <TouchableOpacity
          style={styles.stateButton}
          onPress={needsLogin ? () => router.push('/login') : () => load()}
          accessibilityRole="button"
        >
          <Text style={styles.stateButtonText}>{needsLogin ? 'Log In' : 'Try Again'}</Text>
        </TouchableOpacity>
      </View>
    );
  } else {
    const badge = getRequestStatusBadge(request.status);
    const imageUrl = getValidImageUrl(request.imageUrl);
    const showImage = imageUrl !== null && failedImage !== imageUrl;
    const timeline = getRequestTimeline(request);
    const dates = request.startKey && request.endKey ? `${request.startKey} → ${request.endKey}` : '';

    body = (
      <ScrollView contentContainerStyle={styles.content}>
        {error ? (
          <View style={styles.banner} accessibilityRole="alert">
            <Text style={styles.bannerText}>{`Showing saved details. ${error.message}`}</Text>
          </View>
        ) : null}

        <View style={styles.titleRow}>
          <Text style={styles.reference} accessibilityRole="header">
            {request.reference}
          </Text>
          <View style={[styles.badge, { backgroundColor: badge.background }]}>
            <Text style={[styles.badgeText, { color: badge.color }]}>{badge.label}</Text>
          </View>
        </View>

        <TouchableOpacity
          style={styles.itemCard}
          onPress={openListing}
          disabled={request.listingId === null}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityHint="Opens the rental"
        >
          <View style={styles.itemRow}>
            {showImage ? (
              <Image rental
                source={{ uri: imageUrl }}
                style={styles.thumb}
                contentFit="cover"
                cachePolicy="memory-disk"

                onError={() => setFailedImage(imageUrl)}
              />
            ) : (
              <View style={[styles.thumb, styles.thumbPlaceholder]}>
                <Ionicons name="image-outline" size={26} color="#94A3B8" />
              </View>
            )}
            <View style={styles.itemInfo}>
              <Text style={styles.itemTitle} numberOfLines={2}>
                {request.title}
              </Text>
              {request.pickupLocationName ? (
                <Text style={styles.itemLocation} numberOfLines={2}>
                  {request.pickupLocationName}
                </Text>
              ) : null}
              {request.rate ? <Text style={styles.itemRate}>{request.rate}</Text> : null}
            </View>
          </View>
          <View style={styles.divider} />
          {dates ? <Text style={styles.dates}>{dates}</Text> : null}
          {request.total ? <Text style={styles.total}>{`${request.total} total`}</Text> : null}
        </TouchableOpacity>

        <View style={styles.timeline}>
          {timeline.map((step, index) => (
            <TimelineStep key={step.key} step={step} isLast={index === timeline.length - 1} />
          ))}
        </View>

        <TouchableOpacity
          style={styles.messageRow}
          disabled={openingChat}
          onPress={messageProvider}
          accessibilityRole="button"
          accessibilityHint={`Opens your chat with ${request.providerName}`}
        >
          <MaterialIcons name="chat-bubble-outline" size={26} color="#334155" />
          <View style={styles.messageText}>
            <Text style={styles.messageTitle}>Message provider</Text>
            <Text style={styles.messageSubtitle}>Keep your rental conversation here</Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color="#64748B" />
        </TouchableOpacity>
        {request.note && <Text style={s.info}>{request.note}</Text>}
        {request.status === 'PENDING' && <View style={s.footer}>
          <Action label="Cancel request" outline onPress={() => Alert.alert('Cancel this request?', request.title, [
            {text:'Keep request'}, {text:'Cancel request',style:'destructive',onPress:async()=>{
              try { await bookingService.cancelBooking(bookingId); await load(); }
              catch(e) { Alert.alert('Cancellation failed',e.message); }
            }},
          ])}/>
        </View>}
      </ScrollView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <StatusBar style="dark" />
      <View style={styles.header}>
        <TouchableOpacity style={styles.headerButton} onPress={handleBack} hitSlop={8} accessibilityRole="button" accessibilityLabel="Go back">
          <Ionicons name="arrow-back" size={24} color="#0F172A" />
        </TouchableOpacity>
        <Text style={styles.headerTitle} accessibilityRole="header">
          Request details
        </Text>
        <View style={styles.headerButton} />
      </View>
      <View style={styles.body}>{body}</View>
      {status === 'ready' && request?.status === 'COMPLETED' && !request.isProvider && (
        <RentalReviewAction key={request.id} bookingId={request.id}
          providerName={request.providerName} canReview={request.canReview} />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#F8FAFC' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 14,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  headerButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { fontSize: 18, fontWeight: '700', color: '#0F172A' },
  body: { flex: 1 },
  content: { padding: 20, paddingBottom: 32 },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  reference: { flexShrink: 1, marginRight: 12, fontSize: 26, fontWeight: '800', color: '#0F172A' },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 5 },
  badgeText: { fontSize: 13, fontWeight: '600' },
  itemCard: {
    marginTop: 20,
    padding: 18,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  itemRow: { flexDirection: 'row', alignItems: 'center' },
  thumb: { width: 84, height: 84, borderRadius: 8, marginRight: 16 },
  thumbPlaceholder: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#F1F5F9' },
  itemInfo: { flex: 1 },
  itemTitle: { fontSize: 18, fontWeight: '700', color: '#0F172A' },
  itemLocation: { marginTop: 3, fontSize: 14, color: '#64748B' },
  itemRate: { marginTop: 4, fontSize: 15, fontWeight: '600', color: BLUE },
  divider: { height: 1, marginVertical: 16, backgroundColor: '#E2E8F0' },
  dates: { fontSize: 16, color: '#64748B', letterSpacing: 0.5 },
  total: { marginTop: 6, fontSize: 16, fontWeight: '700', color: '#0F172A' },
  timeline: { marginTop: 24 },
  step: { flexDirection: 'row' },
  stepRail: { width: 32, alignItems: 'center' },
  stepCircle: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  stepDone: { backgroundColor: BLUE },
  stepFailed: { backgroundColor: '#DC2626' },
  stepOpen: { borderWidth: 2, backgroundColor: '#FFFFFF' },
  stepOpenCurrent: { borderColor: BLUE },
  stepOpenUpcoming: { borderColor: '#CBD5E1' },
  stepInnerDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: BLUE },
  stepLine: { flex: 1, width: 2, minHeight: 22 },
  stepLineDone: { backgroundColor: BLUE },
  stepLineUpcoming: { backgroundColor: '#CBD5E1' },
  stepText: { flex: 1, marginLeft: 14, paddingBottom: 18 },
  stepTitle: { fontSize: 16, fontWeight: '500', color: '#0F172A' },
  stepTitleUpcoming: { color: '#64748B' },
  stepTitleFailed: { color: '#B91C1C', fontWeight: '600' },
  stepSubtitle: { marginTop: 2, fontSize: 13, color: '#64748B' },
  messageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 16,
    paddingVertical: 16,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  messageText: { flex: 1, marginLeft: 16, marginRight: 8 },
  messageTitle: { fontSize: 17, fontWeight: '600', color: '#0F172A' },
  messageSubtitle: { marginTop: 2, fontSize: 13, color: '#64748B' },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 },
  stateTitle: { marginTop: 12, fontSize: 17, fontWeight: '700', color: '#0F172A', textAlign: 'center' },
  stateText: { marginTop: 6, fontSize: 14, color: '#64748B', textAlign: 'center' },
  stateButton: { marginTop: 18, paddingHorizontal: 28, paddingVertical: 12, borderRadius: 10, backgroundColor: BLUE },
  stateButtonText: { fontSize: 15, fontWeight: '600', color: '#FFFFFF' },
  banner: { marginBottom: 12, padding: 10, borderRadius: 8, backgroundColor: '#FEF2F2' },
  bannerText: { fontSize: 13, color: '#B91C1C' },
});
