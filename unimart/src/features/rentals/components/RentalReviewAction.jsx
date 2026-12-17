import React, { useState } from 'react';
import { Alert, View } from 'react-native';
import WriteReviewModal from '../../marketplace/components/WriteReviewModal';
import { apiRequest } from '../../../services/api';
import { getRentalRequest } from '../services/rentalService';
import { Action, s } from './RequestFlow';

export default function RentalReviewAction({ bookingId, providerName, canReview }) {
  const [visible, setVisible] = useState(false);
  const [checking, setChecking] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const reviewed = submitted || canReview === false;

  async function openReview() {
    if (checking || reviewed) return;
    if (canReview == null) {
      setChecking(true);
      try {
        const booking = await getRentalRequest(bookingId);
        if (booking.isProvider || booking.status !== 'COMPLETED') {
          Alert.alert('Only the renter can review a completed request.');
          return;
        }
        if (booking.canReview === false) {
          setSubmitted(true);
          return;
        }
      } catch (error) {
        Alert.alert('Could not check review eligibility', error.message);
        return;
      } finally {
        setChecking(false);
      }
    }
    setVisible(true);
  }

  async function submit(rating, comment) {
    try {
      return await apiRequest('/bookings/' + bookingId + '/review', {
        method: 'POST', timeoutMs: 30000, body: JSON.stringify({ rating, comment }),
      });
    } catch (error) {
      if (error.status === 409) {
        setVisible(false);
        setSubmitted(true);
      }
      throw error;
    }
  }

  return (
    <View style={s.footer}>
      <Action label={reviewed ? 'Review Submitted' : checking ? 'Checking...' : 'Rate and Review Provider'}
        icon={reviewed ? 'checkmark-circle' : 'star'} disabled={checking || reviewed} onPress={openReview} />
      <WriteReviewModal visible={visible} providerName={providerName} onClose={() => setVisible(false)}
        onSuccess={() => setSubmitted(true)} submitRentalReview={submit} />
    </View>
  );
}
