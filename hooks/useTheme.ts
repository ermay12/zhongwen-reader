import React, { createContext, useContext, useEffect } from 'react';
import { Appearance, Platform, useColorScheme } from 'react-native';
import { darkColors, lightColors, ThemeColors } from '@/constants/theme';
import { useSettings } from '@/hooks/useSettings';

interface Theme {
  colors: ThemeColors;
  isDark: boolean;
}

const LIGHT: Theme = { colors: lightColors, isDark: false };
const DARK: Theme = { colors: darkColors, isDark: true };

const ThemeContext = createContext<Theme>(LIGHT);

/** Resolves the Appearance setting against the phone's own light/dark mode. */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const { appearance } = useSettings().settings;
  const systemScheme = useColorScheme();
  const isDark = (appearance === 'system' ? systemScheme : appearance) === 'dark';

  // Keeps what the OS draws in step: keyboard, switches, the navigation bar.
  useEffect(() => {
    if (Platform.OS === 'web') return; // react-native-web has no setter
    Appearance.setColorScheme(appearance === 'system' ? null : appearance);
  }, [appearance]);

  return React.createElement(ThemeContext.Provider, { value: isDark ? DARK : LIGHT }, children);
}

export function useTheme(): Theme {
  return useContext(ThemeContext);
}

export function useColors(): ThemeColors {
  return useContext(ThemeContext).colors;
}

/**
 * A `StyleSheet.create` that depends on the palette. Returns a hook:
 *
 *   const useStyles = makeStyles((colors) => StyleSheet.create({ … }));
 *   // in the component
 *   const styles = useStyles();
 *
 * Each palette's sheet is built once, on first use, and shared by every caller.
 */
export function makeStyles<T>(factory: (colors: ThemeColors) => T): () => T {
  const sheets = new Map<ThemeColors, T>();
  return function useStyles() {
    const colors = useColors();
    let sheet = sheets.get(colors);
    if (!sheet) {
      sheet = factory(colors);
      sheets.set(colors, sheet);
    }
    return sheet;
  };
}
