import React, { createContext, useContext, useEffect, useMemo, useState, useCallback } from 'react';
import { getThemeMode, saveThemeMode } from '@/services/storage';

const LIGHT_COLORS = {
  background: '#F8FAFC',
  surface: '#FFFFFF',
  surfaceAlt: '#F1F5F9',
  border: '#E2E8F0',
  divider: '#F1F5F9',
  text: '#0F172A',
  textSecondary: '#64748B',
  textMuted: '#94A3B8',
  primary: '#2563EB',
  primaryLight: '#EFF6FF',
  navActiveBg: '#E0E7FF',
  icon: '#475569',
  danger: '#EF4444',
  dangerBg: '#FEF2F2',
  warning: '#D97706',
  warningBg: '#FFFBEB',
  warningBorder: '#FDE68A',
  warningTitle: '#92400E',
  warningText: '#78350F',
  warningIconBg: '#FEF3C7',
  success: '#059669',
  modalBackdrop: 'rgba(15, 23, 42, 0.45)',
  switchTrackOff: '#E2E8F0',
  switchThumbOff: '#475569',
  statusBarStyle: 'dark',
};

const DARK_COLORS = {
  background: '#0F172A',
  surface: '#1E293B',
  surfaceAlt: '#334155',
  border: '#334155',
  divider: '#334155',
  text: '#F8FAFC',
  textSecondary: '#CBD5E1',
  textMuted: '#94A3B8',
  primary: '#3B82F6',
  primaryLight: '#1E3A8A',
  navActiveBg: '#1E3A8A',
  icon: '#CBD5E1',
  danger: '#F87171',
  dangerBg: '#450A0A',
  warning: '#FBBF24',
  warningBg: '#451A03',
  warningBorder: '#92400E',
  warningTitle: '#FDE68A',
  warningText: '#FEF3C7',
  warningIconBg: '#78350F',
  success: '#10B981',
  modalBackdrop: 'rgba(2, 6, 23, 0.72)',
  switchTrackOff: '#334155',
  switchThumbOff: '#94A3B8',
  statusBarStyle: 'light',
};

const ThemeContext = createContext({
  isDarkMode: false,
  themeMode: 'light',
  colors: LIGHT_COLORS,
  setDarkMode: async () => {},
  toggleDarkMode: async () => {},
});

/**
 * Provides global light/dark mode state backed by persistent device storage.
 */
export function ThemeProvider({ children }) {
  const [themeMode, setThemeMode] = useState('light');

  useEffect(() => {
    let mounted = true;
    getThemeMode().then((savedMode) => {
      if (mounted && (savedMode === 'dark' || savedMode === 'light')) {
        setThemeMode(savedMode);
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  const setDarkMode = useCallback(async (enabled) => {
    const nextMode = enabled ? 'dark' : 'light';
    setThemeMode(nextMode);
    await saveThemeMode(nextMode);
  }, []);

  const toggleDarkMode = useCallback(async () => {
    setThemeMode((prev) => {
      const nextMode = prev === 'dark' ? 'light' : 'dark';
      saveThemeMode(nextMode);
      return nextMode;
    });
  }, []);

  const value = useMemo(() => {
    const isDarkMode = themeMode === 'dark';
    return {
      isDarkMode,
      themeMode,
      colors: isDarkMode ? DARK_COLORS : LIGHT_COLORS,
      setDarkMode,
      toggleDarkMode,
    };
  }, [themeMode, setDarkMode, toggleDarkMode]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useAppTheme() {
  return useContext(ThemeContext);
}
