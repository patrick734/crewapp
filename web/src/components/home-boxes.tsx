"use client";

import type { Address } from "viem";
import { useAccount, useReadContract } from "wagmi";
import { IS_LIVE, SITE } from "@/config/site";
import { calls, lastIds } from "@/lib/coins";
import { amount as fmt } from "@/lib/format";
import { ClaimBox, OptionList, useOptions } from "./calls-boxes";
import { Section } from "./ui";

/** The newest options, across every coin. */
export function LatestOptions({ index }: { index: string }) {
  const q = { enabled: IS_LIVE, refetchInterval: 15_000 };
  const count = useReadContract({ ...calls, functionName: "optionCount", query: q }).data as bigint | undefined;
  const total = useReadContract({ ...calls, functionName: "totalPremiums", query: q }).data as bigint | undefined;
  const { list, isLoading } = useOptions(lastIds(count, SITE.optionsShown));
  return (
    <Section
      id="options"
      index={index}
      title="Latest options"
      right={
        <span className="num text-[11.5px] text-muted">
          {String(count ?? 0n)} written · {fmt(total ?? 0n)} HYPE in premiums
        </span>
      }
    >
      <OptionList
        list={list}
        showCoin
        empty={!IS_LIVE ? "Options appear here once Calls is live." : isLoading ? "Loading…" : "No options yet. Open any coin above to write the first."}
      />
    </Section>
  );
}

/** The options the connected wallet wrote and holds, and its HYPE to claim. */
export function Mine({ index }: { index: string }) {
  const { address } = useAccount();
  const q = { enabled: IS_LIVE && !!address, refetchInterval: 15_000 };
  const written = (useReadContract({ ...calls, functionName: "optionsBy", args: [address as Address], query: q }).data as readonly bigint[] | undefined) ?? [];
  const held = (useReadContract({ ...calls, functionName: "optionsHeld", args: [address as Address], query: q }).data as readonly bigint[] | undefined) ?? [];
  const w = useOptions(written).list;
  const h = useOptions([...new Set(held)]).list.filter((o) => !!address && o.holder.toLowerCase() === address.toLowerCase());
  return (
    <Section id="mine" index={index} title="My options">
      {!address ? (
        <p className="text-[13px] text-muted">Connect a wallet to see the options you wrote and hold, and to claim premiums and strikes.</p>
      ) : (
        <div className="space-y-4">
          <ClaimBox />
          <div className="space-y-2">
            <span className="label block">Holding</span>
            <OptionList list={h} showCoin empty="You don't hold any options." />
          </div>
          <div className="space-y-2">
            <span className="label block">Written</span>
            <OptionList list={w} showCoin empty="You haven't written an option yet." />
          </div>
        </div>
      )}
    </Section>
  );
}
