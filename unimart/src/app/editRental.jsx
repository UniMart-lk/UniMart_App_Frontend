import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import CreateRentalScreen from '@/features/rentals/screens/CreateRentalScreen';
import { parseRentalId } from '@/features/rentals/services/rentalService';

// Edit an existing listing's information: /editRental?id=<rental id> (same form as creating a listing)
export default function EditRentalRoute() {
  const { id } = useLocalSearchParams();
  return <CreateRentalScreen mode="edit" rentalId={parseRentalId(id)} />;
}
