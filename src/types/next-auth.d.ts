
import type { DefaultSession } from "next-auth";
import type { Role } from "@prisma/client";

declare module "next-auth" {
  interface User {
    role: Role;
    hasSubmissions?: boolean;
  }

  interface Session {
    user: {
      id: string;
      role: Role;
      hasSubmissions?: boolean;
    } & DefaultSession["user"];
  }
}

declare module "@auth/core/jwt" {
  interface JWT {
    id?: string;
    role?: Role;
    hasSubmissions?: boolean;
  }
}
