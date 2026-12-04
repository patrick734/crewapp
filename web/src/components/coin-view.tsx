"use client";

import type { Address } from "viem";
import { useReadContract } from "wagmi";
import { IS_LIVE } from "@/config/site";
import { calls, useCoin } from "@/lib/coins";
import { explorerAddress } from "@/lib/chain";
import { short } from "@/lib/format";
import { priceText, scaleFor } from "@/lib/options";
import { CoinArt } from "./coin-art";
import { OptionList, useOptions, useSpot, WriteForm } from "./calls-boxes";

/** A coin's options: its price now, the form to write a call, and every option on it. */
export function CoinView({ coin }: { coin: Address }) {
  const c = useCoin(coin);
  const spot = useSpot(coin);
  const ids = (useReadContract({ ...calls, functionName: "optionsForCoin", args: [coin], query: { enabled: IS_LIVE, refetchInterval: 15_000 } }).data as
    | readonly bigint[]
    | undefined) ?? [];
  const { list } = useOptions(ids);
  const sym = c.symbol ? `$${c.symbol}` : "this coin";
  return (
    <div className="space-y-4">
      <div className="panel p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-4">
          <CoinArt src={c.image} symbol={c.symbol} size={72} />
          <div className="min-w-0 flex-1">
            <span className="label">Calls</span>
            <h1 className="mt-1 break-words text-[24px] font-semibold tracking-tight sm:text-[32px]">
              {c.name ?? "…"} <span className="text-gold">{c.symbol ? `$${c.symbol}` : ""}</span>
            </h1>
            <a href={explorerAddress(coin)} target="_blank" rel="noreferrer" className="num text-[12px] text-muted hover:text-sea">
              {short(coin)} ↗
            </a>
          </div>
          <div className="w-full sm:w-auto sm:text-right">
            <span className="label block">Price now</span>
            <span className="num text-[15px] text-soft">{spot != null ? priceText(spot, scaleFor(spot)) : "—"}</span>
          </div>
        </div>
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_400px]">
        <div className="panel p-4 sm:p-5">
          <span className="label block">Options on {sym}</span>
          <div className="mt-3">
            <OptionList list={list} empty={!IS_LIVE ? "Options appear here once Calls is live." : "Nobody has written an option on this coin yet."} />
          </div>
        </div>
        <div className="panel self-start p-4 sm:p-5">
          <WriteForm coin={coin} />
        </div>
      </div>
    </div>
  );
}
