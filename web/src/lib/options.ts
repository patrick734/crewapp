import { amount } from "./format";
import type { Address } from "viem";

export type OptionInfo = {
  id: bigint;
  coin: Address;
  writer: Address;
  holder: Address;
  writtenAt: number;
  expiry: number;
  state: number;
  amount: bigint;
  strike: bigint;
  premium: bigint;
};

export const toOption = (id: bigint, x: unknown): OptionInfo => {
  const o = x as Record<string, unknown>;
  return {
    id,
    coin: o.coin as Address,
    writer: o.writer as Address,
    holder: o.holder as Address,
    writtenAt: Number(o.writtenAt),
    expiry: Number(o.expiry),
    state: Number(o.state),
    amount: o.amount as bigint,
    strike: o.strike as bigint,
    premium: o.premium as bigint,
  };
};

/** Same limits as the contract. */
export const MIN_LIFE = 3600;
export const MAX_LIFE = 90 * 86_400;

/** The contract's states, plus "lapsed" for one whose expiry passed but whose coins haven't gone back yet. */
export type Phase = "open" | "held" | "exercised" | "cancelled" | "expired" | "lapsed";

export function phase(o: OptionInfo, now: number): Phase {
  if (o.state === 2) return "exercised";
  if (o.state === 3) return "cancelled";
  if (o.state === 4) return "expired";
  if (now >= o.expiry) return "lapsed";
  return o.state === 1 ? "held" : "open";
}

/** HYPE per whole coin that the strike works out to, scaled by 1e18 (same scale as the Oracle's spot price). */
export const strikePrice = (o: Pick<OptionInfo, "strike" | "amount">) => (o.amount ? (o.strike * 10n ** 18n) / o.amount : 0n);

/** How far `price` is above (+) or below (-) `ref`, in percent. */
export const pctFrom = (price: bigint, ref: bigint) => (ref ? (Number(price - ref) / Number(ref)) * 100 : 0);

/** "3d 4h", "5h 10m", "12m". */
export function span(seconds: number) {
  const s = Math.max(0, seconds);
  if (s >= 86_400) return `${Math.floor(s / 86_400)}d${Math.floor((s % 86_400) / 3600) ? ` ${Math.floor((s % 86_400) / 3600)}h` : ""}`;
  if (s >= 3600) return `${Math.floor(s / 3600)}h${Math.floor((s % 3600) / 60) ? ` ${Math.floor((s % 3600) / 60)}m` : ""}`;
  return `${Math.max(1, Math.ceil(s / 60))}m`;
}

/** How many coins a price is quoted per, so that a tiny per-coin price still reads well: 1, 1K, 1M or 1B. */
const SCALES: [bigint, string][] = [
  [1n, ""],
  [1_000n, "1K"],
  [1_000_000n, "1M"],
  [1_000_000_000n, "1B"],
];

/** Picks the smallest quote size at which `priceE18` (HYPE per coin) is at least 0.001 HYPE. */
export function scaleFor(priceE18: bigint | undefined): [bigint, string] {
  if (!priceE18) return SCALES[2];
  for (const s of SCALES) if (priceE18 * s[0] >= 10n ** 15n) return s;
  return SCALES[SCALES.length - 1];
}

/** "0.0423 HYPE per 1M": `priceE18` (HYPE per coin) quoted per `scale` coins. */
export const priceText = (priceE18: bigint | undefined, [scale, label]: [bigint, string]) =>
  priceE18 == null ? "—" : `${amount(priceE18 * scale, 18, 4)} HYPE${label ? ` per ${label}` : " each"}`;
