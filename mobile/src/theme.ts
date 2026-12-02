import { Platform, ViewStyle } from 'react-native';
/** Design system KASHFLOW — repris de la page « 04 — Design System » de la maquette Figma. */

export const colors = {
  primary: '#0F3D3E',
  primary2: '#16585A',
  accent: '#F5B841',
  background: '#F5F6F2',
  surface: '#FFFFFF',
  text: '#0B1B1C',
  muted: '#5E6B6C',
  border: '#E2E6E1',
  success: '#1F9D55',
  warning: '#B7791F',
  error: '#D64545',
  info: '#2F6FDE',
  // Teintes dérivées (fonds légers des badges et pastilles)
  primarySoft: '#E3EDEA',
  successSoft: '#E4F4EA',
  warningSoft: '#FBF0DC',
  errorSoft: '#FBE7E7',
  infoSoft: '#E5EDFC',
  onPrimaryMuted: '#BFD3D0',
} as const;

export const fonts = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
  extrabold: 'Inter_800ExtraBold',
} as const;

/** Échelle typographique (taille / graisse) du design system */
export const type = {
  display: { fontFamily: fonts.extrabold, fontSize: 40, lineHeight: 46 },
  h1: { fontFamily: fonts.bold, fontSize: 28, lineHeight: 34 },
  h2: { fontFamily: fonts.bold, fontSize: 24, lineHeight: 30 },
  h3: { fontFamily: fonts.semibold, fontSize: 17, lineHeight: 22 },
  body: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 21 },
  bodySmall: { fontFamily: fonts.regular, fontSize: 13, lineHeight: 18 },
  caption: { fontFamily: fonts.bold, fontSize: 11, lineHeight: 14 },
  button: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 20 },
  label: { fontFamily: fonts.semibold, fontSize: 13, lineHeight: 16 },
} as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, xxxl: 32 } as const;
export const radius = { sm: 8, md: 12, lg: 14, xl: 16, xxl: 20, pill: 999 } as const;

/** Version web (iPhone, iPad, ordinateur) : contenu centré dans une colonne de largeur mobile. */
export const WEB_MAX_WIDTH = 480;
export const webColumn: ViewStyle =
  Platform.OS === 'web' ? { width: '100%', maxWidth: WEB_MAX_WIDTH, alignSelf: 'center' } : {};
