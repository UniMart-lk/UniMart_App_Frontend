import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '@/context/ThemeContext';
import { useChat } from '@/features/chat/ChatContext';

export default function BottomNav({ activeTab = 'marketplace', setActiveTab }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useAppTheme();
  const { unreadTotal } = useChat();

  const handleTabPress = (tabName, route) => {
    if (setActiveTab) {
      setActiveTab(tabName);
    }
    if (route) {
      router.replace(route);
    }
  };

  return (
    <View
      style={[
        styles.bottomNavContainer,
        {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          paddingBottom: Math.max(insets.bottom, 10),
        },
      ]}
    >
      <TouchableOpacity style={styles.navItem} onPress={() => handleTabPress('home', '/home')}>
        <View
          style={
            activeTab === 'home'
              ? [styles.activeIconBg, { backgroundColor: colors.navActiveBg }]
              : styles.inactiveIconBg
          }
        >
          <Ionicons
            name="home-sharp"
            size={22}
            color={activeTab === 'home' ? colors.primary : colors.textSecondary}
          />
        </View>
        <Text
          style={[
            styles.navText,
            { color: colors.text },
            activeTab === 'home' && [styles.navTextActive, { color: colors.primary }],
          ]}
        >
          Home
        </Text>
      </TouchableOpacity>
      
      <TouchableOpacity style={styles.navItem} onPress={() => handleTabPress('marketplace', '/marketplace')}>
        <View
          style={
            activeTab === 'marketplace'
              ? [styles.activeIconBg, { backgroundColor: colors.navActiveBg }]
              : styles.inactiveIconBg
          }
        >
          <Ionicons
            name="storefront"
            size={22}
            color={activeTab === 'marketplace' ? colors.primary : colors.textSecondary}
          />
        </View>
        <Text
          style={[
            styles.navText,
            { color: colors.text },
            activeTab === 'marketplace' && [styles.navTextActive, { color: colors.primary }],
          ]}
        >
          Marketplace
        </Text>
      </TouchableOpacity>

      <TouchableOpacity style={styles.navItem} onPress={() => handleTabPress('rentals', '/rentals')}>
        <View
          style={
            activeTab === 'rentals'
              ? [styles.activeIconBg, { backgroundColor: colors.navActiveBg }]
              : styles.inactiveIconBg
          }
        >
          <Ionicons
            name="car"
            size={22}
            color={activeTab === 'rentals' ? colors.primary : colors.textSecondary}
          />
        </View>
        <Text
          style={[
            styles.navText,
            { color: colors.text },
            activeTab === 'rentals' && [styles.navTextActive, { color: colors.primary }],
          ]}
        >
          Rentals
        </Text>
      </TouchableOpacity>

      <TouchableOpacity style={styles.navItem} onPress={() => handleTabPress('messages', '/chat')}>
        <View
          style={
            activeTab === 'messages'
              ? [styles.activeIconBg, { backgroundColor: colors.navActiveBg }]
              : styles.inactiveIconBg
          }
        >
          <View style={{ position: 'relative' }}>
            <Ionicons
              name="chatbox"
              size={22}
              color={activeTab === 'messages' ? colors.primary : colors.textSecondary}
            />
            {unreadTotal > 0 && (
              <View style={[styles.navBadge, { borderColor: colors.surface }]}>
                <Text style={styles.navBadgeText}>
                  {unreadTotal > 9 ? '9+' : unreadTotal}
                </Text>
              </View>
            )}
          </View>
        </View>
        <Text
          style={[
            styles.navText,
            { color: colors.text },
            activeTab === 'messages' && [styles.navTextActive, { color: colors.primary }],
          ]}
        >
          Messages
        </Text>
      </TouchableOpacity>

      <TouchableOpacity style={styles.navItem} onPress={() => handleTabPress('profile', '/profile')}>
        <View
          style={
            activeTab === 'profile'
              ? [styles.activeIconBg, { backgroundColor: colors.navActiveBg }]
              : styles.inactiveIconBg
          }
        >
          <Ionicons
            name="person"
            size={22}
            color={activeTab === 'profile' ? colors.primary : colors.textSecondary}
          />
        </View>
        <Text
          style={[
            styles.navText,
            { color: colors.text },
            activeTab === 'profile' && [styles.navTextActive, { color: colors.primary }],
          ]}
        >
          Profile
        </Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  bottomNavContainer:{
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    paddingTop: 10,
    paddingHorizontal:15,
  },

  navItem: { 
    flex: 1, 
    alignItems: 'center', 
    justifyContent: 'center',
   
  },

  activeIconBg: {
  backgroundColor: '#E0E7FF', 
  paddingHorizontal: 16,      
  paddingVertical: 5,
  borderRadius: 20,

},

inactiveIconBg: {
  paddingHorizontal: 16,
  paddingVertical: 5,
  backgroundColor: 'transparent',
},

  navText: { fontSize: 12, color: '#0F172A', fontWeight: '500' },

  navTextActive: {
  color: '#2563EB',
  fontWeight: 'bold',
},

  navBadge: {
    position: 'absolute',
    top: -3,
    right: -8,
    backgroundColor: '#EF4444',
    borderRadius: 8,
    width: 16,
    height: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5, 
    borderColor: '#FFFFFF'
  },

  navBadgeText: { fontSize: 9, color: '#FFFFFF', fontWeight: 'bold' },
});