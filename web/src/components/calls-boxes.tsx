"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { formatUnits, isAddress, parseUnits, type Address } from "viem";
import { useAccount, useBalance, usePublicClient, useReadContract, useWriteContract } from "wagmi";
import { ELYSIUM, IS_LIVE, SITE } from "@/config/site";
import { erc20Abi } from "@/lib/abis";
import { calls, oracle, useCoin, useNames, useTickers } from "@/lib/coins";
import { explorerTx } from "@/lib/chain";
import { amount as fmt, short } from "@/lib/format";
import { confirmed, explain, useNow, useReadyWallet } from "@/lib/hooks";
import { MAX_LIFE, MIN_LIFE, pctFrom, phase, priceText, scaleFor, span, strikePrice, toOption, type OptionInfo, type Phase } from "@/lib/options";

type Msg = { text: string; tx?: string } | null;
type Hash = `0x${string}`;
const chip = (on: boolean) => `chip ${on ? "border-gold/60 text-gold" : "text-muted"}`;
const same = (a?: string, b?: string) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
const signed = (p: number) => `${p >= 0 ? "+" : ""}${p.toFixed(p > -10 && p < 10 ? 1 : 0)}%`;

/** Runs a write: wallet checks, confirmation, a message, and a refresh. */
export function useSend() {
  const qc = useQueryClient();
  const pc = usePublicClient({ chainId: ELYSIUM.id });
  const { ensure } = useReadyWallet();
  const { writeContractAsync } = useWriteContract();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  const run = async (steps: (w: typeof writeContractAsync, step: (s: string) => void) => Promise<Hash>, done: string) => {
    setMsg(null);
    try {
      setBusy("Preparing…");
      await ensure();
      setBusy("Confirm in your wallet…");
      const hash = await steps(writeContractAsync, setBusy);
      setBusy("Confirming…");
      await confirmed(pc!, hash);
      setMsg({ text: done, tx: hash });
      await qc.invalidateQueries();
      return true;
    } catch (e) {
      setMsg({ text: explain(e) });
      return false;
    } finally {
      setBusy(null);
    }
  };
  return { busy, msg, run, pc };
}

export function Note({ msg }: { msg: Msg }) {
  if (!msg) return null;
  return (
    <p className="num text-[12px] text-soft">
      {msg.text}{" "}
      {msg.tx && (
        <a href={explorerTx(msg.tx)} target="_blank" rel="noreferrer" className="text-sea hover:underline">
          tx ↗
        </a>
      )}
    </p>
  );
}

/** Reads options by id. */
export function useOptions(ids: readonly bigint[]) {
  const data = useReadContract({ ...calls, functionName: "getOptions", args: [ids as bigint[]], query: { enabled: IS_LIVE && ids.length > 0, refetchInterval: 15_000 } });
  const list = ((data.data as unknown[] | undefined) ?? []).map((x, i) => toOption(ids[i], x));
  return { list, isLoading: data.isLoading && ids.length > 0 };
}

/** A coin's price in HYPE per whole coin (x1e18) from its Montra pool, via the Oracle. Undefined if it can't be read. */
export function useSpot(coin?: Address) {
  const q = useReadContract({
    ...oracle,
    functionName: "spot",
    args: [coin as Address],
    query: { enabled: !!SITE.addresses.oracle && !!coin, refetchInterval: 20_000, retry: 1 },
  });
  return (q.data as readonly [number, bigint] | undefined)?.[1];
}

/** Lock coins in a new option. */
export function WriteForm({ coin }: { coin: Address }) {
  const { address } = useAccount();
  const c = useCoin(coin);
  const spot = useSpot(coin);
  const dec = c.decimals ?? 18;
  const sym = c.symbol ? `$${c.symbol}` : "coins";
  const [qty, setQty] = useState("");
  const [up, setUp] = useState<number>(SITE.write.strikeUps[1]);
  const [prem, setPrem] = useState<number>(SITE.write.premiums[1]);
  const [days, setDays] = useState<number>(SITE.write.days[2]);
  const [strikeIn, setStrikeIn] = useState("");
  const [premIn, setPremIn] = useState("");
  const [daysIn, setDaysIn] = useState("");
  const { busy, msg, run, pc } = useSend();
  const q = { enabled: !!address, refetchInterval: 15_000 };
  const bal = useReadContract({ address: coin, abi: erc20Abi, functionName: "balanceOf", args: [address!], chainId: ELYSIUM.id, query: q }).data as bigint | undefined;
  const allowance = useReadContract({ address: coin, abi: erc20Abi, functionName: "allowance", args: [address!, calls.address], chainId: ELYSIUM.id, query: { ...q, enabled: q.enabled && IS_LIVE } })
    .data as bigint | undefined;
  const feeBps = useReadContract({ ...calls, functionName: "feeBps", query: { enabled: IS_LIVE } }).data as number | undefined;

  const parse = (s: string, d: number) => {
    try {
      return s ? parseUnits(s, d) : 0n;
    } catch {
      return 0n;
    }
  };
  const amt = parse(qty, dec);
  const value = spot != null ? (amt * spot) / 10n ** 18n : undefined; // HYPE the coins are worth now
  const strike = strikeIn ? parse(strikeIn, 18) : value != null ? (value * BigInt(100 + up)) / 100n : 0n;
  const premium = premIn ? parse(premIn, 18) : value != null ? (value * BigInt(prem)) / 100n : 0n;
  const life = Math.round((daysIn ? Number(daysIn) : days) * 86_400);
  const fee = (premium * BigInt(feeBps ?? 100)) / 10_000n;
  const scale = scaleFor(spot);
  const sp = amt ? (strike * 10n ** 18n) / amt : 0n;

  const problem = !amt
    ? `How many ${sym}?`
    : bal != null && amt > bal
      ? `You hold ${fmt(bal, dec)} ${sym}.`
      : !strike
        ? spot == null
          ? "Enter the strike in HYPE."
          : "The strike is zero."
        : !premium
          ? spot == null
            ? "Enter the premium in HYPE."
            : "The premium is zero."
          : !Number.isFinite(life) || life < MIN_LIFE || life > MAX_LIFE
            ? "Expiry: 1 hour to 90 days."
            : null;

  const submit = () =>
    run(async (w, step) => {
      if ((allowance ?? 0n) < amt) {
        const h = await w({ address: coin, abi: erc20Abi, functionName: "approve", args: [calls.address, amt], chainId: ELYSIUM.id });
        step("Approving…");
        await confirmed(pc!, h);
        step("Confirm the option in your wallet…");
      }
      // A couple of minutes of slack either side, so the contract's 1 hour to 90 days still holds when the block lands.
      const expiry = Math.floor(Date.now() / 1000) + Math.min(Math.max(life, MIN_LIFE + 120), MAX_LIFE - 120);
      return w({ ...calls, functionName: "write", args: [coin, amt, strike, premium, expiry] });
    }, "Your option is up. Anyone can buy it now.").then((ok) => ok && (setQty(""), setStrikeIn(""), setPremIn("")));

  return (
    <div className="space-y-3">
      <span className="label block">Write a call on {sym}</span>
      <div>
        <div className="flex items-baseline justify-between">
          <span className="label">Coins to lock</span>
          {bal != null && (
            <button onClick={() => setQty(formatUnits(bal, dec))} className="num text-[11px] text-dim hover:text-sea">
              you hold {fmt(bal, dec)} · max
            </button>
          )}
        </div>
        <input
          value={qty}
          onChange={(e) => setQty(e.target.value.replace(/[^0-9.]/g, ""))}
          inputMode="decimal"
          aria-label="coins to lock"
          placeholder="0"
          className="num mt-1 h-10 w-full border border-line bg-panel-2 px-3 text-[13px] outline-none focus:border-gold/60"
        />
        {value != null && amt > 0n && <p className="num mt-1 text-[11.5px] text-dim">worth {fmt(value)} HYPE at today&apos;s price</p>}
      </div>

      <div className="space-y-1.5">
        <span className="label block">Strike: the HYPE to buy them all</span>
        <div className="flex flex-wrap items-center gap-1.5">
          {spot != null &&
            SITE.write.strikeUps.map((x) => (
              <button key={x} onClick={() => (setUp(x), setStrikeIn(""))} className={chip(!strikeIn && up === x)}>
                +{x}%
              </button>
            ))}
          <input
            value={strikeIn}
            onChange={(e) => setStrikeIn(e.target.value.replace(/[^0-9.]/g, ""))}
            inputMode="decimal"
            aria-label="strike in HYPE"
            placeholder="HYPE"
            className="num h-8 w-28 border border-line bg-panel-2 px-2 text-[12px] outline-none focus:border-gold/60"
          />
        </div>
        {amt > 0n && strike > 0n && (
          <p className="num text-[11.5px] text-dim">
            {fmt(strike)} HYPE · {priceText(sp, scale)}
            {spot ? ` · ${signed(pctFrom(sp, spot))} vs now` : ""}
          </p>
        )}
      </div>

      <div className="space-y-1.5">
        <span className="label block">Premium: the HYPE to buy the option</span>
        <div className="flex flex-wrap items-center gap-1.5">
          {spot != null &&
            SITE.write.premiums.map((x) => (
              <button key={x} onClick={() => (setPrem(x), setPremIn(""))} className={chip(!premIn && prem === x)}>
                {x}%
              </button>
            ))}
          <input
            value={premIn}
            onChange={(e) => setPremIn(e.target.value.replace(/[^0-9.]/g, ""))}
            inputMode="decimal"
            aria-label="premium in HYPE"
            placeholder="HYPE"
            className="num h-8 w-28 border border-line bg-panel-2 px-2 text-[12px] outline-none focus:border-gold/60"
          />
        </div>
        {premium > 0n && <p className="num text-[11.5px] text-dim">{fmt(premium)} HYPE · you get {fmt(premium - fee)} when it sells</p>}
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <span className="label">Expires in</span>
        {SITE.write.days.map((x) => (
          <button key={x} onClick={() => (setDays(x), setDaysIn(""))} className={chip(!daysIn && days === x)}>
            {x}d
          </button>
        ))}
        <input
          value={daysIn}
          onChange={(e) => setDaysIn(e.target.value.replace(/[^0-9.]/g, ""))}
          inputMode="decimal"
          aria-label="days"
          placeholder="days"
          className="num h-8 w-20 border border-line bg-panel-2 px-2 text-[12px] outline-none focus:border-gold/60"
        />
      </div>

      <p className="text-[12px] leading-relaxed text-muted">
        Your coins stay locked until the option is exercised or expires. You keep the premium either way. If the holder exercises, you get the strike instead of the
        coins, even if they&apos;re worth more by then. Nobody has bought it yet? Cancel any time and take them back.
        {spot == null ? " This coin's price can't be read right now, so enter the strike and premium in HYPE." : ""}
      </p>
      <button onClick={() => void submit()} disabled={!IS_LIVE || !!busy || !!problem} className="btn btn-gold h-12 w-full">
        {busy ?? (!IS_LIVE ? "Opens at launch" : (problem ?? `${(allowance ?? 0n) < amt ? "Approve and write" : "Write"} · ${fmt(amt, dec)} ${sym}`))}
      </button>
      <Note msg={msg} />
    </div>
  );
}

const BADGE: Record<Phase, [string, string]> = {
  open: ["for sale", "border-gold/60 text-gold"],
  held: ["bought", "border-sea/60 text-sea"],
  exercised: ["exercised", "border-gold/60 text-gold"],
  cancelled: ["cancelled", "border-line-2 text-muted"],
  expired: ["expired", "border-line-2 text-muted"],
  lapsed: ["expired", "border-amber/60 text-amber"],
};

/** One option: its terms against today's price, and what the connected wallet can do with it. */
export function OptionRow({ o, showCoin = false }: { o: OptionInfo; showCoin?: boolean }) {
  const { address } = useAccount();
  const now = useNow();
  const c = useCoin(o.coin);
  const spot = useSpot(o.coin);
  const tickers = useTickers(showCoin ? [o.coin] : []);
  const names = useNames(o.holder && o.holder !== "0x0000000000000000000000000000000000000000" ? [o.writer, o.holder] : [o.writer]);
  const hype = useBalance({ address, chainId: ELYSIUM.id, query: { enabled: !!address } }).data?.value;
  const { busy, msg, run } = useSend();
  const [to, setTo] = useState("");
  const [sending, setSending] = useState(false);
  const p = phase(o, now);
  const [label, cls] = BADGE[p];
  const dec = c.decimals ?? 18;
  const sym = c.symbol ? `$${c.symbol}` : "coins";
  const sp = strikePrice(o);
  const scale = scaleFor(spot ?? sp);
  const value = spot != null ? (o.amount * spot) / 10n ** 18n : undefined;
  const mine = same(address, o.writer);
  const holding = same(address, o.holder);
  const id = o.id;

  const when =
    p === "open" || p === "held" ? `expires in ${span(o.expiry - now)}` : p === "lapsed" ? `expired ${span(now - o.expiry)} ago` : `expiry ${new Date(o.expiry * 1000).toLocaleDateString()}`;

  return (
    <div className="space-y-2.5 border border-line bg-panel-2 p-3.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="num text-[11px] text-dim">#{String(id)}</span>
        {showCoin && (
          <Link href={`/coin/${o.coin}`} className="num text-[12px] text-sea hover:underline">
            {tickers(o.coin) ?? short(o.coin)}
          </Link>
        )}
        <span className={`num border px-1.5 py-0.5 text-[10px] uppercase tracking-wider ${cls}`}>{label}</span>
        <span className="num text-[11.5px] text-muted">{when}</span>
        <span className="num ml-auto text-[11px] text-dim">by {names(o.writer) ?? short(o.writer)}</span>
      </div>

      <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[13px] sm:grid-cols-4">
        <div>
          <span className="label block">Coins</span>
          <span className="num">
            {fmt(o.amount, dec)} {sym}
          </span>
        </div>
        <div>
          <span className="label block">Strike</span>
          <span className="num">{fmt(o.strike)} HYPE</span>
        </div>
        <div>
          <span className="label block">Premium</span>
          <span className="num">{fmt(o.premium)} HYPE</span>
        </div>
        <div>
          <span className="label block">Worth now</span>
          <span className="num">{value != null ? `${fmt(value)} HYPE` : "—"}</span>
        </div>
      </div>
      <p className="num text-[11.5px] text-dim">
        strike {priceText(sp, scale)}
        {spot && (p === "open" || p === "held") ? ` · now ${priceText(spot, scale)} (${signed(pctFrom(sp, spot))} to strike)` : ""}
        {o.state >= 1 && o.state <= 2 && !holding ? ` · held by ${names(o.holder) ?? short(o.holder)}` : ""}
      </p>

      {p === "open" && !mine && (
        <div className="space-y-1">
          <button
            onClick={() => void run((w) => w({ ...calls, functionName: "buy", args: [id], value: o.premium }), "You hold this option. Exercise it any time before it expires.")}
            disabled={!!busy || (hype != null && hype < o.premium)}
            className="btn btn-gold h-10 w-full"
          >
            {busy ?? (hype != null && hype < o.premium ? "Not enough HYPE" : `Buy option · ${fmt(o.premium)} HYPE`)}
          </button>
          <p className="text-[11.5px] leading-relaxed text-muted">
            Then you may pay {fmt(o.strike)} HYPE for the {fmt(o.amount, dec)} {sym} until it expires. Buying the option and exercising costs{" "}
            {fmt(o.premium + o.strike)} HYPE in all{value != null ? `; the coins are worth ${fmt(value)} HYPE now` : ""}. If you don&apos;t exercise, the premium is spent.
          </p>
        </div>
      )}
      {p === "open" && mine && (
        <button onClick={() => void run((w) => w({ ...calls, functionName: "cancel", args: [id] }), "Cancelled. Your coins are back.")} disabled={!!busy} className="btn h-10 w-full">
          {busy ?? "Cancel and take the coins back"}
        </button>
      )}
      {p === "held" && holding && (
        <div className="space-y-1.5">
          <button
            onClick={() => void run((w) => w({ ...calls, functionName: "exercise", args: [id], value: o.strike }), `Exercised. The ${sym} are in your wallet.`)}
            disabled={!!busy || (hype != null && hype < o.strike)}
            className="btn btn-gold h-10 w-full"
          >
            {busy ?? (hype != null && hype < o.strike ? `Exercising takes ${fmt(o.strike)} HYPE` : `Exercise · pay ${fmt(o.strike)} HYPE`)}
          </button>
          {value != null && (
            <p className="text-[11.5px] text-muted">
              {value > o.strike
                ? `The coins are worth about ${fmt(value - o.strike)} HYPE more than the strike right now.`
                : "Right now the coins are worth less than the strike, so buying them on Montra costs less."}{" "}
              The pool price moves when you sell, so a big sale gets less.
            </p>
          )}
          {!sending ? (
            <button onClick={() => setSending(true)} className="num text-[11.5px] text-dim hover:text-sea">
              send this option to another wallet
            </button>
          ) : (
            <div className="flex gap-2">
              <input
                value={to}
                onChange={(e) => setTo(e.target.value.trim())}
                placeholder="0x… wallet"
                spellCheck={false}
                className="num h-9 min-w-0 flex-1 border border-line bg-panel px-2 text-[12px] outline-none focus:border-gold/60"
              />
              <button
                onClick={() => void run((w) => w({ ...calls, functionName: "move", args: [id, to as Address] }), "Sent. That wallet holds the option now.")}
                disabled={!!busy || !isAddress(to) || same(to, address)}
                className="btn h-9"
              >
                Send
              </button>
            </div>
          )}
        </div>
      )}
      {p === "lapsed" && (
        <button
          onClick={() => void run((w) => w({ ...calls, functionName: "reclaim", args: [id] }), "Done. The coins went back to the writer.")}
          disabled={!!busy}
          className="btn h-10 w-full"
        >
          {busy ?? (mine ? "Take your coins back" : "Send the coins back to the writer")}
        </button>
      )}
      <Note msg={msg} />
    </div>
  );
}

export function OptionList({ list, showCoin = false, empty }: { list: readonly OptionInfo[]; showCoin?: boolean; empty: string }) {
  if (!list.length) return <p className="text-[13px] text-muted">{empty}</p>;
  return (
    <div className="space-y-2.5">
      {[...list]
        .sort((a, b) => (b.id > a.id ? 1 : -1))
        .map((o) => (
          <OptionRow key={String(o.id)} o={o} showCoin={showCoin} />
        ))}
    </div>
  );
}

/** HYPE the connected wallet is owed: premiums and strikes as a writer, fee shares as a coin creator. */
export function ClaimBox() {
  const { address } = useAccount();
  const owed = useReadContract({ ...calls, functionName: "owed", args: [address!], query: { enabled: IS_LIVE && !!address, refetchInterval: 15_000 } }).data as
    | bigint
    | undefined;
  const { busy, msg, run } = useSend();
  if (!owed && !msg) return null;
  return (
    <div className="space-y-2 border border-gold/40 bg-panel-2 p-3.5">
      <span className="label block">To claim</span>
      <p className="text-[13px] text-soft">Premiums and strikes from your options, and your share of fees on coins you launched: {fmt(owed ?? 0n)} HYPE.</p>
      <button onClick={() => void run((w) => w({ ...calls, functionName: "claim", args: [address!] }), "Claimed.")} disabled={!!busy || !owed} className="btn btn-gold h-10 w-full">
        {busy ?? `Claim ${fmt(owed ?? 0n)} HYPE`}
      </button>
      <Note msg={msg} />
    </div>
  );
}

