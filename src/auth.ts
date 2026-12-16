
import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { compare } from "bcryptjs";
import { z } from "zod";

import { redeemConfirmationToken } from "@/lib/emailConfirmation";
import { prisma } from "@/lib/prisma";

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

const confirmEmailSchema = z.object({
  token: z.string().trim().min(1),
});

export const { handlers, auth, signIn, signOut } = NextAuth({
  trustHost: true,
  session: {
    strategy: "jwt",
  },

  providers: [
    Credentials({
      id: "credentials",
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },

      async authorize(credentials) {
        const parsed = loginSchema.safeParse(credentials);

        if (!parsed.success) {
          return null;
        }

        const email = parsed.data.email.toLowerCase();

        const user = await prisma.user.findUnique({
          where: { email },
        });

        // Ghost / unconfirmed accounts cannot sign in with a password.
        if (!user || !user.passwordHash || user.isGhost) {
          return null;
        }

        const passwordMatches = await compare(
          parsed.data.password,
          user.passwordHash
        );

        if (!passwordMatches) {
          return null;
        }

        return {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
        };
      },
    }),

    Credentials({
      id: "confirm-email",
      name: "Confirm Email",
      credentials: {
        token: { label: "Token", type: "text" },
      },

      async authorize(credentials) {
        const parsed = confirmEmailSchema.safeParse(credentials);

        if (!parsed.success) {
          return null;
        }

        const claimed = await redeemConfirmationToken(parsed.data.token);

        if (!claimed) {
          return null;
        }

        return {
          id: claimed.id,
          name: claimed.name,
          email: claimed.email,
          role: claimed.role,
          hasSubmissions: claimed.hasSubmissions,
        };
      },
    }),
  ],

  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.role = user.role;
        if (
          "hasSubmissions" in user &&
          typeof user.hasSubmissions === "boolean"
        ) {
          token.hasSubmissions = user.hasSubmissions;
        }
      }

      return token;
    },


    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.id as string;

        if (token.role) {
          session.user.role = token.role;
        }

        if (typeof token.hasSubmissions === "boolean") {
          session.user.hasSubmissions = token.hasSubmissions;
        }
      }

      return session;
    },
  },
});
