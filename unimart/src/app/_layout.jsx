import React from 'react';
import { Stack } from 'expo-router';
import { ChatProvider } from '@/features/chat/ChatContext';
import { RentalDraftProvider } from '@/features/rentals/context/RentalDraftContext';
import { ThemeProvider, useAppTheme } from '@/context/ThemeContext';

function RootNavigator() {
  const { colors } = useAppTheme();

  return (
    <Stack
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

