import type { Metadata } from "next";
import { Bullets, DocLayout, type DocSection } from "@/components/doc-layout";
import { ELYSIUM, SITE } from "@/config/site";
import { explorerAddress } from "@/lib/chain";

export const metadata: Metadata = { title: `Docs · ${SITE.brand.name}` };

function A({ address }: { address?: string }) {
  if (!address) return <span className="num text-[12px] text-dim">at launch</span>;
  return (
    <a href={explorerAddress(address)} target="_blank" rel="noreferrer" className="num break-all text-[12px] text-sea hover:underline">
      {address} ↗
    </a>
  );
}

export default function Docs() {
  const t = SITE.brand.ticker;
  const sections: DocSection[] = [
    {
      id: "what",
      title: "What Calls does",
      body: (
        <p>
          Calls lets anyone write and buy covered call options on coins launched on Montra on Elysium (chain {ELYSIUM.id}). A call is the right, not the duty, to buy a
          set amount of a coin for a set price in HYPE (the strike) until a set time (the expiry). The writer locks the coins and is paid a premium by whoever buys the
          option. Every option is backed by the locked coins, so nothing depends on a price feed and nobody is liquidated.
        </p>
      ),
    },
    {
      id: "write",
      title: "Writing an option",
      body: (
        <Bullets
          items={[
            <>Open a coin you hold, choose how many to lock, the strike (all of them for that much HYPE), the premium and the expiry (1 hour to 90 days). The site suggests both from the coin&apos;s price now.</>,
            <>Once someone buys it, the premium less a 1% fee is yours to claim under My options, whatever happens next.</>,
            <>If the holder exercises, the strike is yours to claim and the coins are theirs. If not, the coins come back to you after the expiry: you or anyone can press the button that returns them.</>,
            <>Until someone buys it, you can cancel and take the coins back. You can&apos;t change the terms; cancel and write a new one.</>,
          ]}
        />
      ),
    },
    {
      id: "buy",
      title: "Buying and exercising",
      body: (
        <Bullets
          items={[
            <>Buy an option for its premium. Before the expiry, exercise it by paying the strike, and the coins go straight to your wallet.</>,
            <>Exercising pays off when the coins are worth more than the strike. If they&apos;re worth less, don&apos;t exercise: the premium is all you&apos;ve spent.</>,
            <>You can send an option you hold to another wallet; that wallet can then exercise it.</>,
            <>The price shown is the pool price now. Selling the coins moves it, so a large sale gets less.</>,
          ]}
        />
      ),
    },
    {
      id: "creators",
      title: "For coin creators",
      body: (
        <Bullets
          items={[
            <>Half of the fee on every premium paid for an option on your coin is yours. Claim it any time under My options.</>,
          ]}
        />
      ),
    },
    {
      id: "token",
      title: `Fees and $${t}`,
      body: (
        <p>
          The only fee is 1% of each premium: half to the coin&apos;s creator, half to the fee vault, which sends it only to the treasury. Strikes, cancellations and
          returns are never charged. The owner can change the fee (up to 5%) and the creator&apos;s share, and nothing else. ${t} is Calls&apos; token on Montra.
        </p>
      ),
    },
    {
      id: "contracts",
      title: "Contracts & addresses",
      body: (
        <div className="space-y-2">
          {[
            ["Calls", SITE.addresses.calls],
            ["Fee vault", SITE.addresses.feeVault],
            [`$${t} token`, SITE.addresses.token],
          ].map(([k, v]) => (
            <div key={k} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-line pb-2">
              <span className="text-text">{k}</span>
              <A address={v || undefined} />
            </div>
          ))}
        </div>
      ),
    },
    {
      id: "devs",
      title: "For developers",
      body: (
        <p>
          <span className="num">write(coin, amount, strike, premium, expiry)</span> (approve the coin first), <span className="num">buy(id)</span> and{" "}
          <span className="num">exercise(id)</span> (payable, exact premium and strike), <span className="num">move(id, to)</span>, <span className="num">cancel(id)</span>,{" "}
          <span className="num">reclaim(id)</span>, <span className="num">claim(wallet)</span>. Reads: <span className="num">getOption(s)</span>,{" "}
          <span className="num">optionsForCoin</span>, <span className="num">optionsBy</span>, <span className="num">optionsHeld</span>, <span className="num">optionCount</span>,{" "}
          <span className="num">owed</span>, <span className="num">feeOn</span>. Events: <span className="num">Written</span>, <span className="num">Bought</span>,{" "}
          <span className="num">Moved</span>, <span className="num">Exercised</span>, <span className="num">Cancelled</span>, <span className="num">Expired</span>.
        </p>
      ),
    },
  ];
  return (
    <DocLayout
      label="Docs"
      title={`How ${SITE.brand.name} works`}
      summary={<p>Covered call options on Montra coins: earn a premium on coins you hold, or buy the right to buy them at a set price.</p>}
      sections={sections}
    />
  );
}
