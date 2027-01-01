import React from 'react';
import { View } from 'react-native';
import BottomNav from '@/components/BottomNav';
import { Stack } from 'expo-router';
import { ChatProvider } from '@/features/chat/ChatContext';
import { RentalDraftProvider } from '@/features/rentals/context/RentalDraftContext';
import { ThemeProvider, useAppTheme } from '@/context/ThemeContext';

const publicRoutes = new Set([
  'index', 'welcome2', 'welcome3', 'welcome4', 'login', 'register', 'forgot-password', 'reset-password',
]);

function activeTabFor(route) {
  const name = route.name;
  if (name === 'home' || name === 'notifications') return 'home';
  if (name === 'supportChat' || name === 'chat' || name.startsWith('chat/') || name === 'rentalChat') return 'messages';
  if (['profile', 'helpSupport', 'contactSupport', 'purchasedItems', 'editProfile', 'edit-profile', 'privacy-settings', 'providerDashboard', 'providerReviews'].includes(name)) {
    return 'profile';
  }
  if (name === 'providerProfile') return route.params?.source === 'rentals' ? 'rentals' : 'marketplace';
  if (/rental|booking/i.test(name) || name === 'providerCalendar' || name === 'providerRequestDetails') return 'rentals';
  return 'marketplace';
}

function screenLayout({ route, children }) {
  if (publicRoutes.has(route.name)) return children;
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1 }}>{children}</View>
      <BottomNav activeTab={activeTabFor(route)} />
    </View>
  );
}

function RootNavigator() {
  const { colors } = useAppTheme();

  return (
    <Stack
      screenLayout={screenLayout}
      screenOptions={{
        headerShown: false,
        animation: 'fade',
        contentStyle: { backgroundColor: colors.background },
      }}
    />
  );
}

export default function RootLayout() {
  return (
    <ThemeProvider>
      <ChatProvider>
        <RentalDraftProvider>
          <RootNavigator />
        </RentalDraftProvider>
      </ChatProvider>
    </ThemeProvider>
  );
}

