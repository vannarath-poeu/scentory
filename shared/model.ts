export const currencies = ["USD", "EUR"] as const;
export type Money = { amount: string; currency: typeof currencies[number] };
export type Label = {
  name: string;
  brand: string;
  description: string;
  concentration: string;
  size: number | null;
};
export type Fields = Label & {
  notes: string;
  purchase: Money | null;
  retail: Money | null;
  listing: Money | null;
  signature: string | null;
};
export type Scent = Fields & { id: string; quantity: number; version: number };
export type Draft = Fields & { quantity: number; photo?: string | null };
export type Listing = Label & { id: string; listing: Money; hasPhoto: boolean };
export type Inventory = { username: string; catalog: string; items: Scent[] };
export type Config = { local: boolean };
export const concentrations = ["Eau de Parfum", "Eau de Toilette", "Parfum", "Extrait de Parfum", "Eau de Cologne", "Eau Fraîche", "Perfume Oil", "Body Mist"];
export function formatPrice(price: Money | null) {
  if (!price) return "—";
  return price.currency + " " + Number(price.amount).toLocaleString("en", {maximumFractionDigits: 2});
}

export function normalize(value: string) {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[’']/g, "").replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();
}

export function identity(item: Pick<Label, "brand" | "name" | "concentration" | "size">) {
  return JSON.stringify([normalize(item.brand), normalize(item.name), normalize(item.concentration), item.size]);
}

export function matches(item: Scent | Listing, words: string) {
  const values = [item.name, item.brand, item.concentration, item.description];
  if (item.size) values.push(item.size + "ml", item.size + " ml");
  const prices = [item.listing];
  if ("notes" in item) {
    values.push(item.notes);
    prices.push(item.purchase, item.retail);
  }
  for (const price of prices) {
    if (price) values.push(price.currency, price.amount, formatPrice(price));
  }
  const haystack = normalize(values.join(" "));
  return normalize(words).split(" ").every(word => haystack.includes(word));
}

export function asListing(item: Scent): Listing {
  if (!item.listing) throw Error("This item is private");
  const {id, name, brand, concentration, size, description, listing, signature} = item;
  return {id, name, brand, concentration, size, description, listing, hasPhoto: !!signature};
}
