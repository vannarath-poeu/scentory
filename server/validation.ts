import { z } from "zod";
import { currencies, normalize } from "../shared/model.js";

const text = (length: number) => z.string().trim().max(length);
const required = text(100).refine(value => !!normalize(value), "Enter a name and a brand.");
export const money = z.object({
  currency: z.enum(currencies, {error:"Choose USD or EUR."}),
  amount: z.string().regex(/^\d{1,12}(?:\.\d{1,2})?$/, "Enter a non-negative price with at most two decimal places.")
});
const photo = z.string().max(700000).regex(/^\/9j\/[a-zA-Z0-9+/]+={0,2}$/, "Choose a JPEG photo.");
const label = z.object({
  name: required, brand: required, description: text(1500), concentration: text(60),
  size: z.number().positive().max(100000).nullable()
});
export const draft = label.extend({
  notes: text(1500),
  purchase: money.nullable(), retail: money.nullable(), listing: money.nullable(),
  quantity: z.int().min(1).max(99999),
  signature: z.string().length(576).regex(/^[A-Za-z0-9+/]+$/).nullable(),
  photo: photo.nullable().optional()
}).refine(x => x.photo === undefined || !!x.photo === !!x.signature, "Select your photo again.");
export const key = z.uuid();
export const record = z.object({ id: key, version: z.int().positive() });
export const credentials = z.object({
  username: z.string({error:"Enter a username."}).trim().toLowerCase().normalize()
    .regex(/^[\p{L}\p{N}][\p{L}\p{M}\p{N}._-]{0,31}$/u,
      "Use up to 32 letters, numbers, dots, underscores or hyphens. Start with a letter or number."),
  password: z.string().min(8, "Use at least 8 characters.").max(128)
});
export type Credentials = z.infer<typeof credentials>;
