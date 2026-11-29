import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Transfer } from '../lib/api';
import { amountIn, avatarColor, dayLabel, eur, initials, METHOD_LABEL, OPERATOR_LABEL, STATUS } from '../lib/format';
import { colors, radius, space, type } from '../theme';
import { Avatar } from './ui';

/** Carte sélectionnable avec bouton radio (pays, bénéficiaire, mode de paiement…) */
export function SelectCard({
  selected,
  onPress,
  left,
  title,
  subtitle,
  right,
  disabled,
}: {
  selected: boolean;
  onPress: () => void;
  left?: React.ReactNode;
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="radio"
      accessibilityState={{ selected, disabled }}
      style={[styles.card, selected && styles.cardOn, disabled && { opacity: 0.5 }]}
    >
      {left}
      <View style={{ flex: 1 }}>
        <Text style={[type.h3, { color: colors.text, fontSize: 15 }]}>{title}</Text>
        {subtitle ? <Text style={[type.bodySmall, { color: colors.muted }]}>{subtitle}</Text> : null}
      </View>
      {right}
      <View style={[styles.radio, selected && styles.radioOn]}>
        {selected ? <Ionicons name="checkmark" size={14} color="#FFFFFF" /> : null}
      </View>
    </Pressable>
  );
}

export function Badge({ label, color, bg }: { label: string; color: string; bg: string }) {
  return (
    <View style={{ alignSelf: 'flex-start', backgroundColor: bg, paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill }}>
      <Text style={[type.caption, { color }]}>● {label}</Text>
    </View>
  );
}

export function SectionTitle({ children, action, onAction }: { children: string; action?: string; onAction?: () => void }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
      <Text style={[type.h3, { color: colors.text }]}>{children}</Text>
      {action ? (
        <Pressable onPress={onAction} hitSlop={8}>
          <Text style={[type.label, { color: colors.primary }]}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function TransferRow({ t, onPress }: { t: Transfer; onPress: () => void }) {
  const b = t.beneficiarySnapshot;
  const s = STATUS[t.status];
  const via = b.method === 'MOBILE_MONEY' ? OPERATOR_LABEL[b.operator ?? ''] ?? 'Mobile Money' : METHOD_LABEL[b.method];
  return (
    <Pressable onPress={onPress} style={styles.row} accessibilityRole="button">
      <Avatar initials={initials(b.firstName, b.lastName)} color={avatarColor(b.firstName + b.lastName)} size={42} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[type.h3, { color: colors.text, fontSize: 15 }]} numberOfLines={1}>
          {b.firstName} {b.lastName}
        </Text>
        <Text style={[type.bodySmall, { color: colors.muted }]}>
          {dayLabel(t.createdAt)} · {via}
        </Text>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 4 }}>
        <Text style={[type.h3, { color: colors.text, fontSize: 15 }]}>−{eur(t.sendAmount)}</Text>
        <Badge label={s.label} color={s.color} bg={s.bg} />
      </View>
    </Pressable>
  );
}

export function KeyValue({ label, value, strong, valueColor }: { label: string; value: string; strong?: boolean; valueColor?: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6 }}>
      <Text style={[strong ? type.h3 : type.body, { color: strong ? colors.text : colors.muted }]}>{label}</Text>
      <Text style={[strong ? type.h3 : type.body, { color: valueColor ?? colors.text, fontWeight: strong ? '700' : '600' }]}>{value}</Text>
    </View>
  );
}

export function Panel({ children, style }: { children: React.ReactNode; style?: object }) {
  return <View style={[styles.panel, style]}>{children}</View>;
}

export function receiveLabel(amount: number, currency: string) {
  return amountIn(amount, currency);
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  cardOn: { borderColor: colors.primary, borderWidth: 1.5 },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md },
  panel: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: space.lg,
  },
});
