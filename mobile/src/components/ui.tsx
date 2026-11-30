import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { forwardRef, useState } from 'react';
import { ActivityIndicator, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleProp, StyleSheet, Text, TextInput, TextInputProps, View, ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, fonts, radius, space, type } from '../theme';

// ---------- Écran ----------

export function Screen({
  children,
  footer,
  dark = false,
  scroll = true,
  style,
}: {
  children: React.ReactNode;
  footer?: React.ReactNode;
  dark?: boolean;
  scroll?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const bg = dark ? colors.primary : colors.background;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: bg }} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {scroll ? (
          <ScrollView
            contentContainerStyle={[styles.screenContent, style]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {children}
          </ScrollView>
        ) : (
          <View style={[styles.screenContent, { flex: 1 }, style]}>{children}</View>
        )}
        {footer ? <View style={styles.footer}>{footer}</View> : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

// ---------- En-tête ----------

export function Header({ title, onBack }: { title?: string; onBack?: () => void }) {
  return (
    <View style={styles.header}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Retour"
        onPress={onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/')))}
        style={styles.backBtn}
        hitSlop={8}
      >
        <Ionicons name="chevron-back" size={20} color={colors.text} />
      </Pressable>
      {title ? <Text style={styles.headerTitle}>{title}</Text> : null}
      <View style={{ width: 36 }} />
    </View>
  );
}

// ---------- Boutons ----------

type ButtonVariant = 'primary' | 'accent' | 'secondary' | 'outlineLight' | 'danger' | 'link';

export function Button({
  title,
  onPress,
  variant = 'primary',
  loading = false,
  disabled = false,
  icon,
  style,
}: {
  title: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  loading?: boolean;
  disabled?: boolean;
  icon?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const v = buttonVariants[variant];
  const isDisabled = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      onPress={onPress}
      disabled={isDisabled}
      style={({ pressed }) => [
        styles.button,
        variant === 'link' ? styles.buttonLink : null,
        { backgroundColor: v.bg, borderColor: v.border },
        isDisabled && variant !== 'link' && { backgroundColor: colors.border, borderColor: colors.border },
        pressed && !isDisabled && { opacity: 0.85 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={v.fg} />
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          {icon}
          <Text style={[type.button, { color: isDisabled && variant !== 'link' ? colors.muted : v.fg }]}>
            {title}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

const buttonVariants: Record<ButtonVariant, { bg: string; fg: string; border: string }> = {
  primary: { bg: colors.primary, fg: '#FFFFFF', border: colors.primary },
  accent: { bg: colors.accent, fg: colors.text, border: colors.accent },
  secondary: { bg: colors.surface, fg: colors.primary, border: colors.border },
  outlineLight: { bg: 'transparent', fg: '#FFFFFF', border: 'rgba(255,255,255,0.45)' },
  danger: { bg: colors.error, fg: '#FFFFFF', border: colors.error },
  link: { bg: 'transparent', fg: colors.primary, border: 'transparent' },
};

// ---------- Champ de saisie ----------

export const Field = forwardRef<
  React.ComponentRef<typeof TextInput>,
  TextInputProps & {
    label: string;
    error?: string | null;
    secureToggle?: boolean;
    left?: React.ReactNode;
    right?: React.ReactNode;
    containerStyle?: StyleProp<ViewStyle>;
  }
>(function Field({ label, error, secureToggle, left, right, containerStyle, style, ...props }, ref) {
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(!!secureToggle);
  return (
    <View style={[{ gap: 6 }, containerStyle]}>
      <Text style={styles.label}>{label}</Text>
      <View
        style={[
          styles.field,
          focused && { borderColor: colors.primary, borderWidth: 1.5 },
          !!error && { borderColor: colors.error },
        ]}
      >
        {left}
        <TextInput
          ref={ref}
          placeholderTextColor={colors.muted}
          {...props}
          secureTextEntry={secureToggle ? hidden : props.secureTextEntry}
          onFocus={(e) => {
            setFocused(true);
            props.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            props.onBlur?.(e);
          }}
          style={[styles.input, style]}
          accessibilityLabel={label}
        />
        {secureToggle ? (
          <Pressable onPress={() => setHidden((h) => !h)} hitSlop={8} accessibilityRole="button">
            <Text style={styles.fieldAction}>{hidden ? 'Afficher' : 'Masquer'}</Text>
          </Pressable>
        ) : null}
        {right}
      </View>
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
    </View>
  );
});

// ---------- Divers ----------

export function ErrorBanner({ message }: { message?: string | null }) {
  if (!message) return null;
  return (
    <View style={styles.banner} accessibilityRole="alert">
      <Ionicons name="alert-circle" size={18} color={colors.error} />
      <Text style={[type.bodySmall, { color: colors.error, flex: 1 }]}>{message}</Text>
    </View>
  );
}

export function StepBar({ step, total }: { step: number; total: number }) {
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {Array.from({ length: total }).map((_, i) => (
          <View
            key={i}
            style={{
              flex: 1,
              height: 4,
              borderRadius: 2,
              backgroundColor: i < step ? colors.primary : colors.border,
            }}
          />
        ))}
      </View>
      <Text style={[type.bodySmall, { color: colors.muted }]}>
        Étape {step} sur {total}
      </Text>
    </View>
  );
}

export function IconBadge({
  name,
  size = 96,
  color = colors.primary,
  halo = colors.primarySoft,
}: {
  name: keyof typeof Ionicons.glyphMap;
  size?: number;
  color?: string;
  halo?: string;
}) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: halo,
        alignItems: 'center',
        justifyContent: 'center',
        alignSelf: 'center',
      }}
    >
      <View
        style={{
          width: size * 0.62,
          height: size * 0.62,
          borderRadius: size,
          backgroundColor: color,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Ionicons name={name} size={size * 0.28} color="#FFFFFF" />
      </View>
    </View>
  );
}

export function Avatar({ initials, color, size = 44, uri }: { initials: string; color: string; size?: number; uri?: string | null }) {
  if (uri) {
    return <Image source={{ uri }} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.border }} accessibilityIgnoresInvertColors />;
  }
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: color,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ color: '#FFFFFF', fontFamily: fonts.bold, fontSize: size * 0.32 }}>{initials}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screenContent: { paddingHorizontal: space.xl, paddingTop: space.sm, paddingBottom: space.xxl, gap: space.lg },
  footer: { paddingHorizontal: space.xl, paddingBottom: space.lg, paddingTop: space.sm, gap: space.md },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 44 },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { ...type.h3, color: colors.text },
  button: {
    height: 52,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.xl,
  },
  buttonLink: { height: 40 },
  label: { ...type.label, color: colors.text },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: 50,
    paddingHorizontal: space.lg,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  input: { flex: 1, ...type.body, color: colors.text, paddingVertical: 12, ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : {}) },
  fieldAction: { ...type.label, color: colors.primary },
  errorText: { ...type.bodySmall, color: colors.error },
  banner: {
    flexDirection: 'row',
    gap: space.sm,
    alignItems: 'center',
    padding: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.errorSoft,
  },
});
