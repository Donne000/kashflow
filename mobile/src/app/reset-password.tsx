import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { OtpInput } from '../components/OtpInput';
import { Button, ErrorBanner, Field, Header, IconBadge, Screen } from '../components/ui';
import { AuthApi } from '../lib/api';
import { colors, space, type } from '../theme';

const PASSWORD_RE = /^(?=.*[A-Za-z])(?=.*\d).{8,72}$/;

/** 21 — Nouveau mot de passe */
export default function ResetPassword() {
  const { identifier } = useLocalSearchParams<{ identifier: string }>();
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const mismatch = confirm.length > 0 && confirm !== password;
  const valid = code.length === 6 && PASSWORD_RE.test(password) && confirm === password;

  const submit = async () => {
    setError(null);
    setLoading(true);
    try {
      await AuthApi.resetPassword(identifier!, code, password);
      setDone(true);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  if (done) {
    return (
      <Screen footer={<Button title="Se connecter" onPress={() => router.replace('/login')} />}>
        <View style={{ marginTop: 80, gap: space.md }}>
          <IconBadge name="checkmark" color={colors.success} halo={colors.successSoft} />
          <Text style={[type.h2, { textAlign: 'center', color: colors.text, marginTop: space.md }]}>
            Mot de passe modifié
          </Text>
          <Text style={[type.body, { textAlign: 'center', color: colors.muted }]}>
            Vous pouvez vous connecter avec votre nouveau mot de passe.
          </Text>
        </View>
      </Screen>
    );
  }

  return (
    <Screen footer={<Button title="Enregistrer" onPress={submit} loading={loading} disabled={!valid} />}>
      <Header title="Nouveau mot de passe" />
      <Text style={[type.body, { color: colors.muted }]}>
        Si un compte correspond à « {identifier} », un code à 6 chiffres vient d'être envoyé par e-mail (pensez aux spams).
      </Text>
      <OtpInput value={code} onChange={setCode} error={!!error} />
      <ErrorBanner message={error} />
      <Field
        label="Nouveau mot de passe"
        value={password}
        onChangeText={setPassword}
        secureToggle
        autoCapitalize="none"
        autoComplete="new-password"
        textContentType="newPassword"
        error={
          password.length > 0 && !PASSWORD_RE.test(password)
            ? '8 caractères minimum, avec des lettres et des chiffres'
            : null
        }
      />
      <Field
        label="Confirmer le mot de passe"
        value={confirm}
        onChangeText={setConfirm}
        secureToggle
        autoCapitalize="none"
        error={mismatch ? 'Les mots de passe ne correspondent pas' : null}
      />
    </Screen>
  );
}
