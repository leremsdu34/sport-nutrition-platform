import { zodResolver } from '@hookform/resolvers/zod';
import { Button, TandemMark, Text, semantic } from '@tandem/ui';
import { signInSchema, type SignInInput } from '@tandem/validation';
import { Link } from 'expo-router';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { View } from 'react-native';

import { ConfigMissing } from '@/components/ConfigMissing';
import { Screen } from '@/components/Screen';
import { TextField } from '@/components/TextField';
import { useThemeScheme } from '@/features/profile/use-theme-scheme';
import { supabase } from '@/lib/supabase';

export default function SignInScreen() {
  const [formError, setFormError] = useState<string | null>(null);
  const scheme = useThemeScheme();
  const { control, handleSubmit, formState } = useForm<SignInInput>({
    resolver: zodResolver(signInSchema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    const { error } = await supabase!.auth.signInWithPassword(values);
    // Message volontairement générique : ne révèle pas si le compte existe.
    if (error) setFormError('E-mail ou mot de passe incorrect.');
  });

  return (
    <Screen>
      <View className="flex-row items-center gap-s12 pt-s24">
        <TandemMark width={52} left={semantic.sport[scheme]} right={semantic.nutrition[scheme]} />
        <Text variant="display">Tandem</Text>
      </View>
      <Text variant="secondary">Ton coach sportif et ton coach alimentaire, ensemble.</Text>
      {!supabase ? (
        <ConfigMissing />
      ) : (
        <>
          <Controller
            control={control}
            name="email"
            render={({ field, fieldState }) => (
              <TextField
                label="E-mail"
                autoComplete="email"
                keyboardType="email-address"
                autoCapitalize="none"
                value={field.value}
                onChangeText={field.onChange}
                onBlur={field.onBlur}
                error={fieldState.error?.message}
              />
            )}
          />
          <Controller
            control={control}
            name="password"
            render={({ field, fieldState }) => (
              <TextField
                label="Mot de passe"
                secureTextEntry
                autoComplete="current-password"
                value={field.value}
                onChangeText={field.onChange}
                onBlur={field.onBlur}
                error={fieldState.error?.message}
              />
            )}
          />
          {formError ? (
            <Text variant="caption" className="text-error" accessibilityRole="alert">
              {formError}
            </Text>
          ) : null}
          <Button
            label="Se connecter"
            onPress={() => void onSubmit()}
            loading={formState.isSubmitting}
          />
          <Link href="/sign-up" className="text-center font-medium text-body text-sport">
            Créer un compte
          </Link>
        </>
      )}
    </Screen>
  );
}
