import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import ProviderAvailabilityCalendarScreen from '@/features/rentals/screens/ProviderAvailabilityCalendarScreen';
import { parseRentalId } from '@/features/rentals/services/rentalService';

// Provider's availability calendar for one listing: /providerCalendar?id=<rental id>
export default function ProviderCalendarRoute() {
  const { id } = useLocalSearchParams();
  return <ProviderAvailabilityCalendarScreen rentalId={parseRentalId(id)} />;
}
