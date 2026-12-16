/**
 * The two palettes. Components never import these directly: they read the
 * active one through `useColors` / `makeStyles` in hooks/useTheme.ts, so that
 * switching between light and dark re-renders everything.
 */
export const lightColors = {
  /** Fill behind `textLight`: buttons, badges, the FAB. Never for text. */
  primary: '#2B4C7E',
  primaryLight: '#3D6098',
  /** `primary` as a foreground: text, icons, outlines, bars, spinners. */
  tint: '#2B4C7E',
  /** Text on top of a `tint`, `wordSeen` or `wordWritingText` fill. */
  textOnTint: '#FFFFFF',
  header: '#2B4C7E',
  background: '#F8F6F0',
  surface: '#FFFFFF',
  text: '#1A1A1A',
  textSecondary: '#666666',
  /** Text on a `primary` fill or the header. Light in both palettes. */
  textLight: '#FFFFFF',
  border: '#E0DDD5',
  wordNew: '#4A90D9',
  wordSeen: '#F5C842',
  wordNewText: '#FFFFFF',
  /** These two sit on `wordSeen`, so they stay dark in both palettes. */
  wordSeenText: '#1A1A1A',
  wordFamiliarText: '#2E7D32',
  wordWritingText: '#D32F2F',
  translationBg: '#F0EDE5',
  accent: '#E74C3C',
  success: '#2E7D32',
  successBg: '#E8F5E9',
  errorBg: '#FDECEA',
  /** Fill behind `textLight` on a destructive button. */
  danger: '#C0392B',
  dangerText: '#C0392B',
  /** Behind stroke-order drawings, whose later strokes are near-black. */
  strokePanel: 'transparent',
};

export type ThemeColors = typeof lightColors;

export const darkColors: ThemeColors = {
  primary: '#35598F',
  primaryLight: '#46699F',
  tint: '#92B6EC',
  textOnTint: '#14171B',
  header: '#1E3354',
  background: '#121417',
  surface: '#1D2025',
  text: '#ECEAE4',
  textSecondary: '#A4A7AD',
  textLight: '#FFFFFF',
  border: '#363A41',
  wordNew: '#2F6CB3',
  wordSeen: '#E9BD3F',
  wordNewText: '#FFFFFF',
  wordSeenText: '#1A1A1A',
  wordFamiliarText: '#1B561F',
  wordWritingText: '#FF8A80',
  translationBg: '#2A2E35',
  accent: '#E74C3C',
  success: '#81C784',
  successBg: '#1C3322',
  errorBg: '#3B2020',
  danger: '#B33A2E',
  dangerText: '#FF8A80',
  strokePanel: '#F3F0E8',
};
