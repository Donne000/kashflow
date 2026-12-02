import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Button, Header, Screen } from '../components/ui';
import { colors, radius, space, type } from '../theme';

type Topic = 'send' | 'pay' | 'wallet' | 'account';
const TOPICS: { id: Topic; icon: keyof typeof Ionicons.glyphMap; label: string }[] = [
  { id: 'send', icon: 'paper-plane-outline', label: 'Envoyer de l’argent' },
  { id: 'pay', icon: 'card-outline', label: 'Paiements et frais' },
  { id: 'wallet', icon: 'wallet-outline', label: 'Solde et retraits' },
  { id: 'account', icon: 'shield-checkmark-outline', label: 'Compte et sécurité' },
];

const FAQ: { topic: Topic; q: string; a: string }[] = [
  {
    topic: 'send',
    q: 'Combien de temps prend un transfert ?',
    a: 'Vers le Mobile Money, en général le jour même. Vers un compte bancaire (par exemple en Europe), 1 à 2 jours ouvrés. Vous suivez chaque étape dans « Transactions ».',
  },
  {
    topic: 'send',
    q: 'Dans quels pays puis-je envoyer ?',
    a: 'Dans plus de 200 pays. Le Mobile Money est disponible au Bénin, en Côte d’Ivoire, au Sénégal, au Togo, au Cameroun et au Burkina Faso ; ailleurs, le bénéficiaire reçoit par virement bancaire.',
  },
  {
    topic: 'send',
    q: 'Mon transfert a échoué, que se passe-t-il ?',
    a: 'Si vous aviez déjà payé, le montant est remboursé automatiquement sur votre solde KASHFLOW. Vous pouvez le renvoyer depuis le détail du transfert.',
  },
  {
    topic: 'pay',
    q: 'Quels sont les frais ?',
    a: 'Les frais KASHFLOW sont de 2,5 % du montant (4 % vers l’Europe), avec un minimum de 0,50 €, plus les frais du moyen de paiement choisi (Mobile Money ou carte). Le total exact est affiché avant de payer. Payer avec votre solde n’ajoute aucun frais de paiement.',
  },
  {
    topic: 'pay',
    q: 'Quel est le montant minimum ?',
    a: '5 € pour un envoi, une recharge, une demande d’argent ou un retrait. Le maximum est de 2 000 € par opération.',
  },
  {
    topic: 'pay',
    q: 'Mon paiement est passé mais rien ne bouge',
    a: 'La confirmation peut prendre quelques minutes. L’application vérifie automatiquement auprès du prestataire de paiement. Au-delà de 30 minutes, écrivez-nous dans le chat.',
  },
  {
    topic: 'wallet',
    q: 'Comment retirer mon solde ?',
    a: 'Wallet → « Retirer », choisissez le montant et votre numéro Mobile Money, puis confirmez avec votre code PIN. Le versement est fait en général le jour même, sans frais.',
  },
  {
    topic: 'wallet',
    q: 'Comment recevoir de l’argent d’un autre utilisateur ?',
    a: 'Montrez votre QR code (Recevoir → « Mon QR code ») ou donnez votre numéro. L’envoi entre utilisateurs KASHFLOW est gratuit et instantané.',
  },
  {
    topic: 'wallet',
    q: 'Comment demander de l’argent à quelqu’un qui n’a pas KASHFLOW ?',
    a: 'Recevoir → « Demander » : indiquez le montant et le motif, puis envoyez le lien par WhatsApp, SMS ou e-mail. La personne paie par carte depuis n’importe quel pays.',
  },
  {
    topic: 'account',
    q: 'Pourquoi vérifier mon identité ?',
    a: 'C’est une obligation légale pour lutter contre la fraude. Il faut une pièce d’identité (recto et verso, ou la page photo du passeport) et un selfie. La vérification prend en général moins de 24 h.',
  },
  {
    topic: 'account',
    q: 'J’ai oublié mon code PIN',
    a: 'Écrivez-nous dans le chat depuis votre compte : nous vérifierons votre identité avant de le réinitialiser. Ne communiquez jamais votre code, même au support.',
  },
  {
    topic: 'account',
    q: 'J’ai perdu mon téléphone',
    a: 'Connectez-vous depuis un autre appareil, puis Profil → Paramètres et sécurité → « Déconnecter les autres appareils ». Changez aussi votre mot de passe.',
  },
];

/** 49 — Centre d'aide */
export default function Help() {
  const [q, setQ] = useState('');
  const [topic, setTopic] = useState<Topic | null>(null);
  const [open, setOpen] = useState<number | null>(null);

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return FAQ.map((f, i) => ({ ...f, i })).filter(
      (f) => (!topic || f.topic === topic) && (!s || f.q.toLowerCase().includes(s) || f.a.toLowerCase().includes(s)),
    );
  }, [q, topic]);

  return (
    <Screen footer={<Button title="Discuter avec le support" onPress={() => router.push('/support')} />}>
      <Header title="Centre d'aide" />
      <View style={styles.search}>
        <Ionicons name="search" size={18} color={colors.muted} />
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder="Comment pouvons-nous vous aider ?"
          placeholderTextColor={colors.muted}
          style={[type.body, { flex: 1, color: colors.text, padding: 0 }]}
        />
      </View>
      <View style={styles.grid}>
        {TOPICS.map((t) => (
          <Pressable key={t.id} style={[styles.topic, topic === t.id && styles.topicOn]} onPress={() => setTopic(topic === t.id ? null : t.id)}>
            <Ionicons name={t.icon} size={22} color={topic === t.id ? '#FFFFFF' : colors.primary} />
            <Text style={[type.label, { color: topic === t.id ? '#FFFFFF' : colors.text }]}>{t.label}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={[type.h3, { color: colors.text }]}>Questions fréquentes</Text>
      {list.length === 0 ? (
        <Text style={[type.body, { color: colors.muted }]}>Aucune réponse trouvée. Écrivez-nous dans le chat.</Text>
      ) : (
        list.map((f) => (
          <Pressable key={f.i} style={styles.faq} onPress={() => setOpen(open === f.i ? null : f.i)}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
              <Text style={[type.label, { color: colors.text, flex: 1 }]}>{f.q}</Text>
              <Ionicons name={open === f.i ? 'chevron-up' : 'chevron-down'} size={18} color={colors.muted} />
            </View>
            {open === f.i ? <Text style={[type.bodySmall, { color: colors.muted }]}>{f.a}</Text> : null}
          </Pressable>
        ))
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    height: 48,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  topic: {
    width: '47%',
    flexGrow: 1,
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  topicOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  faq: { gap: space.sm, padding: space.md, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
});
