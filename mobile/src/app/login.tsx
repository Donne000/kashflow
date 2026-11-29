import { router } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { LogoMark } from '../components/Logo';
import { Button, ErrorBanner, Field, Screen } from '../components/ui';
import { AuthApi } from '../lib/api';
import { useAuth } from '../lib/auth';
import { colors, space, type } from '../theme';

/** 03 — Connexion */
export default function Login() {
  const { signIn } = useAuth();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setError(null);
    setLoading(true);
    try {
      const res = await AuthApi.login(identifier.trim(), password);
      if (res.status === 'PHONE_NOT_VERIFIED') {
        router.push({ pathname: '/verify-phone', params: { userId: res.userId, phone: res.phoneMasked } });
        return;
      }
      await signIn(res);
      router.replace(res.user.hasPin ? '/(tabs)/home' : '/create-pin');
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen
      footer={
        <Pressable onPress={() => router.replace('/register')} style={{ alignSelf: 'center' }}>
          <Text style={styles.footerText}>
            Pas encore de compte ? <Text style={styles.footerLink}>Créer un compte</Text>
          </Text>
        </Pressable>
      }
    >
      <View style={{ marginTop: space.lg, gap: space.lg }}>
        <LogoMark size={44} />
        <View style={{ gap: 6 }}>
          <Text style={[type.h1, { color: colors.text }]}>Bon retour 👋</Text>
          <Text style={[type.body, { color: colors.muted }]}>Connectez-vous pour envoyer de l'argent.</Text>
        </View>
      </View>
      <ErrorBanner message={error} />
      <Field
        label="Email ou téléphone"
        value={identifier}
        onChangeText={setIdentifier}
        autoCapitalize="none"
        keyboardType="email-address"
        autoComplete="username"
        textContentType="username"
        placeholder="vous@mail.fr ou +33 6…"
      />
      <Field
        label="Mot de passe"
        value={password}
        onChangeText={setPassword}
        secureToggle
        autoCapitalize="none"
        autoComplete="current-password"
        textContentType="password"
        onSubmitEditing={submit}
      />
      <Pressable onPress={() => router.push('/forgot-password')} style={{ alignSelf: 'flex-end' }} hitSlop={8}>
        <Text style={[type.label, { color: colors.primary }]}>Mot de passe oublié ?</Text>
      </Pressable>
      <Button
        title="Se connecter"
        onPress={submit}
        loading={loading}
        disabled={!identifier.trim() || !password}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  footerText: { ...type.bodySmall, color: colors.muted },
  footerLink: { color: colors.primary, fontWeight: '600' },
});
