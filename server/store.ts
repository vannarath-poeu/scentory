import type { Supabase } from "./supabase.js";

export type Store = Pick<Supabase, "local" | "session" | "signIn" | "resume" | "logout" |
  "inventory" | "add" | "change" | "catalog" | "photo">;
