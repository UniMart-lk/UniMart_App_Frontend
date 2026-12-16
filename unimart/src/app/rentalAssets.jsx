import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import ManageRentalAssetsScreen from '@/features/rentals/screens/ManageRentalAssetsScreen';
import { parseRentalId } from '@/features/rentals/services/rentalService';

// Inventory of one listing for its owner: /rentalAssets?id=<rental id>
export default function RentalAssetsRoute() {
  const { id } = useLocalSearchParams();
  return <ManageRentalAssetsScreen rentalId={parseRentalId(id)} />;
}
