import React from 'react';
import Svg, { Path, Rect } from 'react-native-svg';
import { colors } from '../theme';

/**
 * Symbole KASHFLOW : un « K » dont la branche supérieure devient une flèche
 * d'envoi (accent jaune), sur un carré arrondi.
 */
export function LogoMark({
  size = 40,
  background = colors.primary,
}: {
  size?: number;
  background?: string;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48">
      <Rect width={48} height={48} rx={12} fill={background} />
      <Path d="M15 12v24" stroke="#FFFFFF" strokeWidth={5} strokeLinecap="round" />
      <Path d="M17 26l12 10" stroke="#FFFFFF" strokeWidth={5} strokeLinecap="round" />
      <Path d="M18 24L32 13" stroke={colors.accent} strokeWidth={5} strokeLinecap="round" />
      <Path
        d="M24 12h9v9"
        stroke={colors.accent}
        strokeWidth={5}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </Svg>
  );
}
