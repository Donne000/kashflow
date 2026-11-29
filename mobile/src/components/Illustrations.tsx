import React from 'react';
import Svg, { Circle, Ellipse, G, Line, Path, Rect } from 'react-native-svg';
import { colors } from '../theme';

const stroke = colors.primary;

/** Onboarding 1 — globe avec drapeaux France / Bénin et flèche d'envoi */
export function GlobeIllustration({ size = 180 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 180 180">
      <Circle cx={90} cy={92} r={58} stroke={stroke} strokeWidth={2.5} fill="#FFFFFF" />
      <Ellipse cx={90} cy={92} rx={26} ry={58} stroke={stroke} strokeWidth={2.5} fill="none" />
      <Line x1={32} y1={92} x2={148} y2={92} stroke={stroke} strokeWidth={2.5} />
      <Line x1={90} y1={34} x2={90} y2={150} stroke={stroke} strokeWidth={2.5} />
      {/* France */}
      <G x={36} y={34}>
        <Rect width={7} height={14} fill="#2F5BD3" />
        <Rect x={7} width={7} height={14} fill="#FFFFFF" />
        <Rect x={14} width={7} height={14} fill="#E0403D" />
      </G>
      {/* Bénin */}
      <G x={124} y={124}>
        <Rect width={8} height={14} fill="#1F9D55" />
        <Rect x={8} width={14} height={7} fill="#F5C518" />
        <Rect x={8} y={7} width={14} height={7} fill="#E0403D" />
      </G>
      {/* Flèche */}
      <Circle cx={140} cy={44} r={13} fill={colors.accent} />
      <Path d="M135 49l10-10M137 39h8v8" stroke={stroke} strokeWidth={2.5} strokeLinecap="round" fill="none" />
    </Svg>
  );
}

/** Onboarding 2 — reçu clair : taux et frais affichés */
export function RateIllustration({ size = 180 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 180 180">
      <Rect x={42} y={26} width={96} height={128} rx={14} fill="#FFFFFF" stroke={stroke} strokeWidth={2.5} />
      <Rect x={56} y={44} width={68} height={10} rx={5} fill={colors.primarySoft} />
      <Line x1={56} y1={74} x2={124} y2={74} stroke={colors.border} strokeWidth={2.5} />
      <Line x1={56} y1={92} x2={110} y2={92} stroke={colors.border} strokeWidth={2.5} />
      <Line x1={56} y1={110} x2={118} y2={110} stroke={colors.border} strokeWidth={2.5} />
      <Rect x={56} y={126} width={68} height={14} rx={7} fill={colors.primary} />
      <Circle cx={136} cy={40} r={18} fill={colors.accent} />
      <Path d="M129 40h14M136 33v14" stroke={stroke} strokeWidth={3} strokeLinecap="round" />
    </Svg>
  );
}

/** Onboarding 3 — bouclier de sécurité */
export function ShieldIllustration({ size = 180 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 180 180">
      <Path
        d="M90 28l50 18v40c0 32-22 56-50 66-28-10-50-34-50-66V46l50-18z"
        fill="#FFFFFF"
        stroke={stroke}
        strokeWidth={2.5}
        strokeLinejoin="round"
      />
      <Circle cx={90} cy={90} r={26} fill={colors.primary} />
      <Path d="M78 90l8 8 16-16" stroke={colors.accent} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </Svg>
  );
}
