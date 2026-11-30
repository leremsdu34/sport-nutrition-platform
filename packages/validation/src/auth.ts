import { z } from 'zod';

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email({ message: 'Adresse e-mail invalide' }));

/** Mot de passe fort (Phase 0 § sécurité) : 10 caractères minimum, lettres et chiffres. */
export const passwordSchema = z
  .string()
  .min(10, { message: '10 caractères minimum' })
  .max(128, { message: '128 caractères maximum' })
  .regex(/[a-zA-Z]/, { message: 'Au moins une lettre' })
  .regex(/\d/, { message: 'Au moins un chiffre' });

export const signInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, { message: 'Mot de passe requis' }),
});
export type SignInInput = z.infer<typeof signInSchema>;

export const signUpSchema = z
  .object({
    email: emailSchema,
    password: passwordSchema,
    passwordConfirm: z.string(),
  })
  .refine((v) => v.password === v.passwordConfirm, {
    message: 'Les mots de passe ne correspondent pas',
    path: ['passwordConfirm'],
  });
export type SignUpInput = z.infer<typeof signUpSchema>;
