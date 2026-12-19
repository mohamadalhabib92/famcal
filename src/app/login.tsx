import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Redirect, useRouter } from 'expo-router';
import { useTheme } from '@/kit/theme';
import { Badge, Banner, Button, Card, Field, Raised, Row, Screen, Segmented, T, Ionicons } from '@/kit/ui';
import { registerHiddenTap } from '@/lib/devAccess';
import { strings } from '@/locales';
import { sendCloudOtp, verifyCloudOtp } from '@/sync/backend';
import { decideLoginSend } from '@/auth/loginFlow';
import { requestOtp, store, validEmail, verifyOtp } from '@/state';

export default function Login() {
  const t = useTheme();
  const router = useRouter();
  const s = store.use();
  const [email, setEmail] = useState(s.pendingOtp?.email ?? '');
  const [code, setCode] = useState('');
  const [method, setMethod] = useState<'otp' | 'lien'>('otp');
  const [err, setErr] = useState<string | undefined>();
  if (s.session) return <Redirect href="/" />;
  const pending = s.pendingOtp;

  const send = () => {
    if (!validEmail(email)) return setErr('Adresse e-mail invalide.');
    setErr(undefined);
    void sendCloudOtp(email).then((result) => {
      const decision = decideLoginSend(result);
      if (decision.next === 'cloud-pending') {
        store.set((s) => ({ ...s, pendingOtp: { email: email.trim().toLowerCase(), code: '', expiresAt: Date.now() + 10 * 60000, channel: 'supabase' } }));
        return;
      }
      if (decision.next === 'error') {
        setErr(decision.message);
        return;
      }
      requestOtp(email);
    });
  };
  const verify = (m: 'otp' | 'lien') => {
    const pendingCloud = store.get().pendingOtp;
    if (pendingCloud?.channel === 'supabase') {
      void verifyCloudOtp(pendingCloud.email, code).then((error) => {
        if (error) return setErr(error);
        store.set((s) => ({ ...s, session: { email: pendingCloud.email, method: m, at: Date.now() }, pendingOtp: null }));
        router.replace('/');
      });
      return;
    }
    const e = verifyOtp(code, m);
    if (e) return setErr(e);
    router.replace('/');
  };

  return (
    <Screen>
      <View style={{ alignItems: 'center', gap: 8, paddingTop: 24 }}>
        <Raised radius={20} style={{ width: 72, height: 72, backgroundColor: t.primaryInk, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="calendar" size={38} color={t.primaryText} />
        </Raised>
        <Pressable accessibilityRole="header" accessibilityLabel={strings.appName} onPress={() => registerHiddenTap() && router.push('/config')}>
          <T v="display" center>
            {strings.appName}
          </T>
        </Pressable>
        <T muted center>
          {strings.tagline}
        </T>
        <T v="small" muted center>
          {strings.localMode}
        </T>
      </View>

      <Card>
        <T v="h3">Connexion par e-mail</T>
        <Segmented
          options={[
            { key: 'otp', label: 'Code à 6 chiffres' },
            { key: 'lien', label: 'Lien magique' },
          ]}
          value={method}
          onChange={setMethod}
        />
        <Field label="Adresse e-mail" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" placeholder="vous@exemple.fr" error={!pending ? err : undefined} />
        {!pending ? (
          <Button title={method === 'otp' ? 'Recevoir un code' : 'Recevoir un lien'} icon="mail" onPress={send} full />
        ) : (
          <View style={{ gap: 10 }}>
            <Banner
              kind={pending.channel === 'supabase' ? 'info' : 'demo'}
              title={pending.channel === 'supabase' ? 'Code envoyé' : 'Connexion simulée — Démo'}
              text={
                pending.channel === 'supabase'
                  ? `Un code a été envoyé à ${pending.email}. Familycal reste utilisable si le message n’arrive pas.`
                  : method === 'otp'
                    ? `Aucun e-mail n’a été envoyé. Code de démonstration pour ${pending.email} : ${pending.code}`
                    : `Aucun e-mail n’a été envoyé. Le lien magique est simulé par le bouton ci-dessous (${pending.email}).`
              }
            />
            {method === 'otp' ? (
              <>
                <Field label="Code reçu" value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={6} placeholder="123456" error={err} autoComplete="one-time-code" />
                <Button title="Valider le code" icon="checkmark-circle" onPress={() => verify('otp')} full />
              </>
            ) : (
              <Button title="Ouvrir le lien magique (démo)" icon="link" onPress={() => verify('lien')} full />
            )}
            <Button title="Changer d’adresse" kind="ghost" onPress={() => store.set((x) => ({ ...x, pendingOtp: null }))} />
          </View>
        )}
      </Card>

      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <T v="label">Connexion par SMS</T>
          <Badge label="SMS non configuré" color={t.textMuted} icon="chatbubble-ellipses" />
        </Row>
        <T v="small" muted>
          Prévu en Phase 2 via un serveur (YOUR_TWILIO_ACCOUNT_SID, YOUR_TWILIO_AUTH_TOKEN, YOUR_TWILIO_FROM_NUMBER — jamais dans l’app).
        </T>
        <Button title="Recevoir un SMS" icon="chatbubble" kind="secondary" disabled onPress={() => undefined} />
      </Card>

    </Screen>
  );
}
