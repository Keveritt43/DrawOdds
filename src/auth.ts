import NextAuth, { type DefaultSession } from 'next-auth';
import Resend from 'next-auth/providers/resend';
import { PrismaAdapter } from '@auth/prisma-adapter';
import type { Residency } from '@prisma/client';
import { db } from '@/lib/db';
import { ACCOUNT_NUMBER_SESSION_PREFIX, sessionCookie, TEST_ACCOUNT_EMAIL, testAccountConfig } from '@/lib/accountNumberSignIn';

declare module 'next-auth' {
  interface Session {
    user: { id: string; residency: Residency } & DefaultSession['user'];
  }
}

const FROM = process.env.EMAIL_FROM ?? 'DrawOdds Idaho <onboarding@resend.dev>';

const adapter = PrismaAdapter(db);

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: {
    ...adapter,
    async getSessionAndUser(sessionToken) {
      const test = sessionToken.startsWith(ACCOUNT_NUMBER_SESSION_PREFIX);
      if (test) {
        const config = testAccountConfig();
        if (!config || !sessionToken.startsWith(config.prefix)) return null;
      }
      const result = await adapter.getSessionAndUser!(sessionToken);
      return result && (result.user.email === TEST_ACCOUNT_EMAIL) === test ? result : null;
    },
    async updateSession(session) {
      // Auth.js can extend database sessions when it reads them. Test sessions have a fixed expiry.
      return session.sessionToken.startsWith(ACCOUNT_NUMBER_SESSION_PREFIX)
        ? db.session.findUnique({where:{sessionToken:session.sessionToken}})
        : adapter.updateSession!(session);
    },
  },
  cookies: { sessionToken: sessionCookie },
  session: { strategy: 'database' },
  pages: { signIn: '/login', verifyRequest: '/login?sent=1' },
  providers: [
    Resend({
      apiKey: process.env.AUTH_RESEND_KEY,
      from: FROM,
      async sendVerificationRequest({ identifier, url }) {
        const key = process.env.AUTH_RESEND_KEY;
        if (!key) {
          // dev / first deploy without email configured: the link goes to the server log
          console.warn(`[auth] AUTH_RESEND_KEY not set. Sign-in link for ${identifier}: ${url}`);
          return;
        }
        const res = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            from: FROM,
            to: identifier,
            subject: 'Sign in to DrawOdds Idaho',
            text: `Sign in to DrawOdds Idaho:\n\n${url}\n\nThis link expires in 24 hours. If you didn't ask for it, ignore this email.`,
            html: `<p>Sign in to DrawOdds Idaho:</p><p><a href="${url}">Sign in</a></p><p style="color:#666">This link expires in 24 hours. If you didn't ask for it, ignore this email.</p>`,
          }),
        });
        if (!res.ok) throw new Error(`Resend error ${res.status}: ${await res.text()}`);
      },
    }),
  ],
  callbacks: {
    signIn: ({user}) => user.email !== TEST_ACCOUNT_EMAIL,
    session({ session, user }) {
      return {
        expires: new Date(session.expires).toISOString(),
        user: {
          id: user.id,
          name: user.name,
          image: user.image,
          email: user.email===TEST_ACCOUNT_EMAIL ? null : user.email,
          residency: (user as unknown as { residency: Residency }).residency ?? 'RESIDENT',
        },
      };
    },
  },
});
