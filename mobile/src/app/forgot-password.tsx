import { router } from 'expo-router';
import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { Button, ErrorBanner, Field, Header, IconBadge, Screen } from '../components/ui';
import { AuthApi } from '../lib/api';
import { colors, space, type } from '../theme';

/** 20 — Mot de passe oublié */
export default function ForgotPassword() {
  const [identifier, setIdentifier] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setError(null);
    setLoading(true);
    try {
      await AuthApi.forgotPassword(identifier.trim());
      router.push({ pathname: '/reset-password', params: { identifier: identifier.trim() } });
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen
      footer={
        <Button title="Recevoir un code" onPress={submit} loading={loading} disabled={identifier.trim().length < 5} />
      }
    >
      <Header title="Mot de passe oublié" />
      <View style={{ marginTop: space.xl, gap: space.md }}>
        <IconBadge name="lock-closed-outline" />
        <Text style={[type.h2, { textAlign: 'center', color: colors.text, marginTop: space.md }]}>
          Réinitialisez votre{'\n'}mot de passe
        </Text>
        <Text style={[type.body, { textAlign: 'center', color: colors.muted }]}>
          Indiquez l'email ou le numéro de votre compte.{'\n'}Nous vous enverrons un code par e-mail.
        </Text>
      </View>
      <ErrorBanner message={error} />
      <Field
        label="Email ou téléphone"
        value={identifier}
        onChangeText={setIdentifier}
        autoCapitalize="none"
        keyboardType="email-address"
        autoComplete="username"
      />
    </Screen>
  );
}
