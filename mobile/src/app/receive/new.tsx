import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Text } from 'react-native';
import { KeyValue, Panel } from '../../components/kit';
import { Button, ErrorBanner, Field, Header, Screen } from '../../components/ui';
import { MerchantApi } from '../../lib/api';
import { eur } from '../../lib/format';
import { colors, type } from '../../theme';

/** Nouveau lien de paiement : prix + article, puis partage. */
export default function NewPaymentRequest() {
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [quote, setQuote] = useState<{ commission: number; net: number } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const value = Number(amount.replace(',', '.'));
  const amountOk = value >= 10 && value <= 2000;
  const valid = amountOk && description.trim().length >= 2;

  useEffect(() => {
    if (!amountOk) return setQuote(null);
    const t = setTimeout(() => {
      MerchantApi.quote(value)
        .then(setQuote)
        .catch(() => setQuote(null));
    }, 250);
    return () => clearTimeout(t);
  }, [value, amountOk]);

  const submit = async () => {
    setError(null);
    setLoading(true);
    try {
      const r = await MerchantApi.create(value, description.trim());
      router.replace({ pathname: '/receive/[id]', params: { id: r.id, fresh: '1' } });
    } catch (e: any) {
      setError(e.message);
      setLoading(false);
    }
  };

  return (
    <Screen footer={<Button title="Créer le lien" onPress={submit} loading={loading} disabled={!valid} />}>
      <Header title="Nouveau lien de paiement" />
      <Field
        label="Article ou service"
        value={description}
        onChangeText={setDescription}
        placeholder="Ex. Robe wax taille M"
        maxLength={120}
      />
      <Field
        label="Prix demandé au client (€)"
        value={amount}
        onChangeText={(v) => setAmount(v.replace(/[^\d.,]/g, ''))}
        keyboardType="decimal-pad"
        placeholder="Ex. 45"
        error={amount && !amountOk ? 'Entre 10 € et 2 000 €' : null}
      />
      {quote ? (
        <Panel>
          <KeyValue label="Prix payé par le client" value={eur(value)} />
          <KeyValue label="Frais KASHFLOW" value={`− ${eur(quote.commission)}`} />
          <KeyValue label="Vous recevez" value={eur(quote.net)} strong valueColor={colors.success} />
        </Panel>
      ) : null}
      <Text style={[type.bodySmall, { color: colors.muted }]}>
        Votre client paie par carte bancaire depuis n'importe quel pays. Les frais de carte sont ajoutés à son paiement : vous recevez le
        montant indiqué ci-dessus.
      </Text>
      <ErrorBanner message={error} />
    </Screen>
  );
}
