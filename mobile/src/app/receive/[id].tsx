import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Alert, Linking, Platform, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { Badge, KeyValue, Panel } from '../../components/kit';
import { Button, ErrorBanner, Header, Screen } from '../../components/ui';
import { MerchantApi, PaymentRequest } from '../../lib/api';
import { dayLabel, eur } from '../../lib/format';
import { colors, radius, space, type } from '../../theme';
import { REQUEST_STATUS } from '../../lib/merchant';
import { confirmWeb } from '../../lib/browser';

/** Détail d'un lien de paiement : QR code, partage, suivi. */
export default function PaymentRequestDetail() {
  const { id, fresh } = useLocalSearchParams<{ id: string; fresh?: string }>();
  const [r, setR] = useState<PaymentRequest | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(() => {
    MerchantApi.list()
      .then((all) => {
        const found = all.find((x) => x.id === id);
        if (found) setR(found);
        else setError('Lien introuvable');
      })
      .catch((e) => setError(e.message));
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      load();
      // Suivi en direct tant que le client n'a pas payé
      const t = setInterval(load, 10_000);
      return () => clearInterval(t);
    }, [load]),
  );

  if (!r) {
    return (
      <Screen>
        <Header title="Demande d’argent" />
        <ErrorBanner message={error} />
      </Screen>
    );
  }

  const st = REQUEST_STATUS[r.status];
  const message = `Bonjour, voici ma demande de paiement « ${r.description} » (${eur(r.amount)}). Vous pouvez payer par carte bancaire en toute sécurité avec KASHFLOW :\n${r.url}`;

  const share = () => Share.share({ message }).catch(() => undefined);
  const channels: { icon: 'logo-whatsapp' | 'chatbubble-outline' | 'mail-outline' | 'share-social-outline'; label: string; color: string; go: () => void }[] = [
    { icon: 'logo-whatsapp', label: 'WhatsApp', color: '#25D366', go: () => Linking.openURL(`whatsapp://send?text=${encodeURIComponent(message)}`).catch(share) },
    { icon: 'chatbubble-outline', label: 'SMS', color: colors.info, go: () => Linking.openURL(`sms:?body=${encodeURIComponent(message)}`).catch(share) },
    {
      icon: 'mail-outline',
      label: 'E-mail',
      color: colors.warning,
      go: () => Linking.openURL(`mailto:?subject=${encodeURIComponent('Demande de paiement KASHFLOW')}&body=${encodeURIComponent(message)}`).catch(share),
    },
    { icon: 'share-social-outline', label: 'Autre', color: colors.primary, go: share },
  ];
  const copy = async () => {
    await Clipboard.setStringAsync(r.url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  const doCancel = () =>
    MerchantApi.cancel(r.id)
      .then(setR)
      .catch((e) => setError(e.message));
  const cancel = () =>
    Platform.OS === 'web'
      ? confirmWeb('Annuler ce lien ? Votre client ne pourra plus payer avec.') && doCancel()
      : Alert.alert('Annuler ce lien ?', 'Votre client ne pourra plus payer avec.', [
      { text: 'Non', style: 'cancel' },
      {
        text: 'Annuler le lien',
        style: 'destructive',
        onPress: doCancel,
      },
    ]);

  return (
    <Screen
      footer={r.status === 'OPEN' ? <Button title="Partager le lien" onPress={share} /> : undefined}
    >
      <Header title={fresh ? 'Demande créée ✅' : 'Demande d’argent'} />
      <View style={{ alignItems: 'center', gap: space.sm }}>
        <Badge label={st.label} color={st.color} bg={st.bg} />
        <Text style={[type.h1, { color: colors.text }]}>{eur(r.amount)}</Text>
        <Text style={[type.body, { color: colors.muted, textAlign: 'center' }]}>{r.description}</Text>
      </View>

      {r.status === 'OPEN' ? (
        <>
          <View style={styles.qr}>
            <QRCode value={r.url} size={190} color={colors.primary} backgroundColor="#FFFFFF" />
            <Text style={[type.bodySmall, { color: colors.muted, textAlign: 'center' }]}>
              Votre client peut aussi scanner ce code avec l'appareil photo de son téléphone.
            </Text>
          </View>
          <View style={styles.channels}>
            {channels.map((c) => (
              <Pressable key={c.label} style={styles.channel} onPress={c.go} accessibilityLabel={`Partager par ${c.label}`}>
                <View style={[styles.channelIcon, { backgroundColor: c.color }]}>
                  <Ionicons name={c.icon} size={22} color="#FFFFFF" />
                </View>
                <Text style={[type.bodySmall, { color: colors.text }]}>{c.label}</Text>
              </Pressable>
            ))}
          </View>
          <Pressable style={styles.link} onPress={copy}>
            <Text style={[type.bodySmall, { color: colors.text, flex: 1 }]} numberOfLines={1}>
              {r.url}
            </Text>
            <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={18} color={colors.primary} />
            <Text style={[type.label, { color: colors.primary }]}>{copied ? 'Copié' : 'Copier'}</Text>
          </Pressable>
        </>
      ) : null}

      <Panel>
        <KeyValue label="Prix payé par le client" value={eur(r.amount)} />
        <KeyValue label="Frais KASHFLOW" value={`− ${eur(r.commission)}`} />
        <KeyValue label={r.status === 'PAID' ? 'Ajouté à votre solde' : 'Vous recevrez'} value={eur(r.net)} strong valueColor={colors.success} />
        {r.status === 'PAID' ? (
          <KeyValue label="Payé par" value={`${r.payerName ?? 'Client'} · ${dayLabel(r.paidAt!)}`} />
        ) : (
          <KeyValue label="Créé" value={dayLabel(r.createdAt)} />
        )}
      </Panel>

      <ErrorBanner message={error} />
      {r.status === 'OPEN' ? (
        <Pressable onPress={cancel} style={{ alignSelf: 'center', padding: space.sm }}>
          <Text style={[type.label, { color: colors.error }]}>Annuler ce lien</Text>
        </Pressable>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  qr: {
    alignItems: 'center',
    gap: space.md,
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: space.xl,
    borderWidth: 1,
    borderColor: colors.border,
  },
  channels: { flexDirection: 'row', justifyContent: 'space-around' },
  channel: { alignItems: 'center', gap: 6 },
  channelIcon: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  link: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    backgroundColor: colors.primarySoft,
    borderRadius: radius.md,
    padding: space.md,
  },
});
