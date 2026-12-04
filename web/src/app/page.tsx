import { Contracts } from "@/components/contracts";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { LatestOptions, Mine } from "@/components/home-boxes";
import { Lookup } from "@/components/lookup";

export default function Home() {
  return (
    <div id="top">
      <Header />
      <main className="mx-auto max-w-[1240px] space-y-4 px-4 pb-16 sm:px-6">
        <div className="py-8 sm:py-12">
          <span className="label !text-sea">Options on Elysium mainnet</span>
          <h1 className="mt-3 max-w-[900px] text-[32px] font-semibold leading-[1.08] tracking-tight sm:text-[48px]">
            Covered calls on Montra coins. <span className="text-gold">Earn a premium on coins you hold, or buy the right to buy them.</span>
          </h1>
          <p className="mt-4 max-w-[720px] text-[15px] leading-relaxed text-soft">
            Lock coins you hold and set a strike, a premium and an expiry. Whoever buys the option pays you the premium up front and may buy your coins for the strike
            until it expires; if they don&apos;t, the coins come back to you. Every option is backed by the locked coins, with no price feed and no liquidations.
          </p>
        </div>
        <Lookup />
        <LatestOptions index="02" />
        <Mine index="03" />
        <Contracts />
      </main>
      <Footer />
    </div>
  );
}
