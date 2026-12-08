// Build-time guard: importing this module from a Client Component is a build
// error instead of a leak. Next resolves `server-only` itself — no package is
// installed (node_modules/next/dist/docs/01-app/02-guides/data-security.md).
import "server-only";
import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { db } from "@/lib/db";
import * as schema from "@/lib/db/schema";

export const auth = betterAuth({
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: {
      user: schema.user,
      session: schema.session,
      account: schema.account,
      verification: schema.verification,
    },
  }),
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: false,
  },
  session: {
    expiresIn: 60 * 60 * 24 * 14, // 14 days
    updateAge: 60 * 60 * 24, // refresh if >1 day old
  },
  user: {
    additionalFields: {},
  },
  trustedOrigins: process.env.BETTER_AUTH_TRUSTED_ORIGINS?.split(",") ?? [],
  // Required for server actions to write session cookies into the Next.js response
  plugins: [nextCookies()],
});

export type Session = typeof auth.$Infer.Session;
