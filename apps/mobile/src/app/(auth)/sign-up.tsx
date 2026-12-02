import { zodResolver } from '@hookform/resolvers/zod';
import { LEGAL_DOCUMENT_VERSION } from '@tandem/domain';
import { Button, Card, Text, Toggle } from '@tandem/ui';
import { signUpSchema, type SignUpInput } from '@tandem/validation';
import { Link } from 'expo-router';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';

import { ConfigMissing } from '@/components/ConfigMissing';
import { Screen } from '@/components/Screen';
import { TextField } from '@/components/TextField';
import { supabase } from '@/lib/supabase';

export default function SignUpScreen() {
  const [status, setStatus] = useState<'idle' | 'sent' | 'error'>('idle');
  const [accepted, setAccepted] = useState(false);
  const [acceptError, setAcceptError] = useState(false);
  const { control, handleSubmit, formState } = useForm<SignUpInput>({
    resolver: zodResolver(signUpSchema),
    defaultValues: { email: '', password: '', passwordConfirm: '' },
  });

  const onSubmit = handleSubmit(async ({ email, password }) => {
    if (!accepted) return setAcceptError(true);
    // La version acceptée part avec l'inscription : la base l'enregistre comme consentement.
    const { error } = await supabase!.auth.signUp({
      email,
      password,
      options: { data: { legal_version: LEGAL_DOCUMENT_VERSION } },
    });
    setStatus(error ? 'error' : 'sent');
  });

  if (status === 'sent') {
    return (
      <Screen>
        <Card>
          <Text variant="heading">Vérifie ta boîte mail</Text>
          <Text variant="secondary">Un lien de confirmation vient de t’être envoyé.</Text>
        </Card>
        <Link href="/" className="text-center font-medium text-body text-sport">
          Retour à la connexion
        </Link>
      </Screen>
    );
  }

  return (
    <Screen>
      <Text variant="title">Créer un compte</Text>
      {!supabase ? (
        <ConfigMissing />
      ) : (
        <>
          {(['email', 'password', 'passwordConfirm'] as const).map((name) => (
            <Controller
              key={name}
              control={control}
              name={name}
              render={({ field, fieldState }) => (
                <TextField
                  label={
                    {
                      email: 'E-mail',
                      password: 'Mot de passe (10 caractères, lettres et chiffres)',
                      passwordConfirm: 'Confirmer le mot de passe',
                    }[name]
                  }
                  secureTextEntry={name !== 'email'}
                  autoCapitalize="none"
                  autoComplete={name === 'email' ? 'email' : 'new-password'}
                  value={field.value}
                  onChangeText={field.onChange}
                  onBlur={field.onBlur}
                  error={fieldState.error?.message}
                />
              )}
            />
          ))}
          <Toggle
            label="J’accepte les conditions d’utilisation et la politique de confidentialité"
            value={accepted}
            onValueChange={(v) => {
              setAccepted(v);
              setAcceptError(false);
            }}
          />
          <Link href="/confidentialite" className="font-medium text-body text-sport">
            Lire les conditions et la politique de confidentialité
          </Link>
          {acceptError ? (
            <Text variant="caption" className="text-error" accessibilityRole="alert">
              Accepte les conditions pour créer ton compte.
            </Text>
          ) : null}
          {status === 'error' ? (
            <Text variant="caption" className="text-error" accessibilityRole="alert">
              Inscription impossible pour le moment. Réessaie.
            </Text>
          ) : null}
          <Button
            label="Créer mon compte"
            onPress={() => void onSubmit()}
            loading={formState.isSubmitting}
          />
          <Link href="/" className="text-center font-medium text-body text-sport">
            J’ai déjà un compte
          </Link>
        </>
      )}
    </Screen>
  );
}
