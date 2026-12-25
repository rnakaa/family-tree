import { createAuthClient } from 'better-auth/react';
import { getLocale } from '@/paraglide/runtime.js';

export const authClient = createAuthClient({
  basePath: '/api/auth',
  // 再設定のメールなどを、いま見ている画面の言語で送ってもらう。
  fetchOptions: {
    onRequest: (context) => {
      context.headers.set('x-locale', getLocale());
    },
  },
});

export const signIn = authClient.signIn;
export const signOut = authClient.signOut;
export const requestPasswordReset = authClient.requestPasswordReset;
export const resetPassword = authClient.resetPassword;
