import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import { db } from "@/db";
import { admins, driveConnections } from "@/db/schema";
import { eq, and } from "drizzle-orm";

export const { handlers, signIn, signOut, auth } = NextAuth({
  providers: [
    Google({
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
      authorization: {
        params: {
          scope:
            "openid email profile https://www.googleapis.com/auth/drive.readonly",
          access_type: "offline",
          prompt: "consent",
        },
      },
    }),
  ],
  callbacks: {
    async signIn({ user, account }) {
      if (!user.email || !account) return false;

      // Upsert admin
      const existingAdmins = await db
        .select()
        .from(admins)
        .where(eq(admins.email, user.email));

      let adminId: string;
      if (existingAdmins.length === 0) {
        const [created] = await db
          .insert(admins)
          .values({
            email: user.email,
            name: user.name ?? null,
            image: user.image ?? null,
          })
          .returning();
        adminId = created.id;
      } else {
        adminId = existingAdmins[0].id;
        await db
          .update(admins)
          .set({
            name: user.name ?? existingAdmins[0].name,
            image: user.image ?? existingAdmins[0].image,
            updatedAt: new Date(),
          })
          .where(eq(admins.id, adminId));
      }

      // Upsert Google Drive connection
      if (account.access_token) {
        const existingConn = await db
          .select()
          .from(driveConnections)
          .where(
            and(
              eq(driveConnections.adminId, adminId),
              eq(driveConnections.googleAccountEmail, user.email)
            )
          );

        const expiresAt = account.expires_at
          ? new Date(account.expires_at * 1000)
          : null;

        if (existingConn.length === 0) {
          await db.insert(driveConnections).values({
            adminId,
            googleAccountEmail: user.email,
            accessToken: account.access_token,
            refreshToken: account.refresh_token ?? null,
            expiresAt,
            scope: account.scope ?? null,
          });
        } else {
          await db
            .update(driveConnections)
            .set({
              accessToken: account.access_token,
              refreshToken:
                account.refresh_token ?? existingConn[0].refreshToken,
              expiresAt,
              scope: account.scope ?? existingConn[0].scope,
              updatedAt: new Date(),
            })
            .where(eq(driveConnections.id, existingConn[0].id));
        }
      }

      return true;
    },
    async session({ session }) {
      if (session.user?.email) {
        const [admin] = await db
          .select({ id: admins.id })
          .from(admins)
          .where(eq(admins.email, session.user.email));
        if (admin) {
          (session.user as { id?: string }).id = admin.id;
        }
      }
      return session;
    },
  },
  pages: {
    signIn: "/admin/login",
  },
});
