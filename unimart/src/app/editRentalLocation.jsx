import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator, Alert, TouchableOpacity } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import RentalMapLocationScreen from '@/features/rentals/screens/RentalMapLocationScreen';
import {
  getRentalById,
  getRentalErrorMessage,
  parseRentalId,
  updateRentalLocation,
} from '@/features/rentals/services/rentalService';

// The pickup location of a VEHICLE listing as the picker expects it, or null when it has none
function toInitialLocation(rental) {
  const vehicle = rental?.itemType === 'VEHICLE' ? rental.vehicle : null;
  return vehicle
    ? { latitude: vehicle.latitude, longitude: vehicle.longitude, pickupLocationName: vehicle.pickupLocationName }
    : null;
}

// Only the fields that differ from the current location (PATCH /api/rentals/:id/location is partial)
function locationChanges(current, next) {
  const changes = {};
  if ((current?.pickupLocationName ?? '').trim() !== next.pickupLocationName) changes.pickupLocationName = next.pickupLocationName;
  if (Number(current?.latitude) !== next.latitude) changes.latitude = next.latitude;
  if (Number(current?.longitude) !== next.longitude) changes.longitude = next.longitude;
  return changes;
}

/**
 * Change a listing's pickup location on the map: /editRentalLocation?id=<rental id>
 * Starts from the saved location and saves the confirmed one with PATCH /api/rentals/:id/location.
 * Only VEHICLE listings have map coordinates; the details screen only links here for those.
 */
export default function EditRentalLocationRoute() {
  const router = useRouter();
  const { id } = useLocalSearchParams();
  const rentalId = parseRentalId(id);

  // Waits for the backend's current version (not a copy loaded earlier), so the picker starts from the saved location
  const [rental, setRental] = useState(null);
  const [loading, setLoading] = useState(rentalId !== null);
  const [loadError, setLoadError] = useState(rentalId === null ? 'This link does not point to a rental listing.' : null);
  const [isSaving, setIsSaving] = useState(false);
  const savingRef = useRef(false);

  const goBack = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace(rentalId === null ? '/rentals' : { pathname: '/rentalDetails', params: { id: String(rentalId) } });
    }
  }, [rentalId, router]);

  // State only changes once the request has finished (loading starts as true); a late response is ignored
  useEffect(() => {
    if (rentalId === null) return undefined;
    let active = true;
    getRentalById(rentalId).then(
      (fresh) => {
        if (!active) return;
        setRental(fresh);
        setLoading(false);
      },
      (error) => {
        if (!active) return;
        setLoadError(getRentalErrorMessage(error, 'Could not load this listing. Please try again.'));
        setLoading(false);
      }
    );
    return () => {
      active = false;
    };
  }, [rentalId]);

  const handleConfirm = async (location) => {
    if (savingRef.current) return;
    const changes = locationChanges(toInitialLocation(rental), location);
    if (Object.keys(changes).length === 0) {
      goBack();
      return;
    }

    savingRef.current = true;
    setIsSaving(true);
    try {
      await updateRentalLocation(rentalId, changes);
      // The details screen reloads the listing (and its map) when it comes back into view
      goBack();
      Alert.alert('Pickup Location Updated', 'Renters will now see the new pickup location.');
    } catch (error) {
      Alert.alert('Could Not Save Location', getRentalErrorMessage(error, 'The pickup location could not be saved. Please try again.'));
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  };

  const initialLocation = toInitialLocation(rental);
  // The saved listing is needed first: it is where the picker starts, and only vehicle listings have coordinates
  const problem = loadError ?? (!loading && rental && !initialLocation ? 'Only vehicle listings have a map pickup location.' : null);

  if (problem || loading || !rental) {
    return (
      <View style={styles.centered}>
        {problem ? (
          <>
            <Ionicons name="alert-circle-outline" size={44} color="#94A3B8" />
            <Text style={styles.title}>{"Couldn't open the pickup location"}</Text>
            <Text style={styles.text}>{problem}</Text>
            <TouchableOpacity style={styles.button} onPress={goBack} activeOpacity={0.85} accessibilityRole="button">
              <Text style={styles.buttonText}>Go Back</Text>
            </TouchableOpacity>
          </>
        ) : (
          <>
            <ActivityIndicator size="large" color="#2563EB" />
            <Text style={styles.text}>Loading pickup location...</Text>
          </>
        )}
      </View>
    );
  }

  return (
    <RentalMapLocationScreen
      // Remounted per listing, so the picker starts from that listing's saved location
      key={String(rental.id)}
      initialLocation={initialLocation}
      onConfirm={handleConfirm}
      onCancel={goBack}
      isSaving={isSaving}
    />
  );
}

const styles = StyleSheet.create({
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    backgroundColor: '#F8FAFC',
  },
  title: {
    marginTop: 12,
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
    textAlign: 'center',
  },
  text: {
    marginTop: 8,
    fontSize: 14,
    color: '#64748B',
    textAlign: 'center',
  },
  button: {
    marginTop: 20,
    backgroundColor: '#2563EB',
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 32,
  },
  buttonText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#FFFFFF',
  },
});
