import type { Metadata } from "next";
import Link from "next/link";
import { Bullets, DocLayout, type DocSection } from "@/components/doc-layout";
import { ELYSIUM, SITE } from "@/config/site";

export const metadata: Metadata = { title: `Terms · ${SITE.brand.name}` };

const UPDATED = "1 December 2026";

export default function Terms() {
  const n = SITE.brand.name;
  const who = `the team behind ${n} (“${n}”, “we”, “us”)`;
  const contact = SITE.links.x ? (
    <a href={SITE.links.x} target="_blank" rel="noreferrer" className="text-sea hover:underline">
      our X account
    </a>
  ) : (
    <>our official channels</>
  );

  const sections: DocSection[] = [
    {
      id: "agreement",
      title: "These terms",
      body: (
        <p>
          These terms are an agreement between you and {who}. They cover this website and its tools: writing, buying, sending and exercising options, cancellations,
          returns and claims on the Calls contract (the &ldquo;Site&rdquo;). By using the Site you accept them. How we handle data is in the{" "}
          <Link href="/privacy" className="text-sea hover:underline">
            Privacy Policy
          </Link>
          .
        </p>
      ),
    },
    {
      id: "eligibility",
      title: "Who can use it",
      body: (
        <p>
          You must be at least 18 and able to enter a binding agreement where you live. Don&apos;t use the Site if you&apos;re on a sanctions list, act for someone who is, or are
          in a place where using it would break the law.
        </p>
      ),
    },
    {
      id: "service",
      title: "What the Site is",
      body: (
        <>
          <p>
            The Site is an interface to the Calls contract, public smart contracts on Elysium (chain {ELYSIUM.id}). It is non-custodial: we never hold your funds or keys, and every
            transaction is signed by you in your own wallet. Transactions on Elysium are final once confirmed.
          </p>
          <p>
            We don&apos;t list, check or endorse coins: any coin with a Montra pool can be traded. New coins are highly risky; prices can fall to zero, and you can lose everything
            you put in.
          </p>
        </>
      ),
    },
    {
      id: "options",
      title: "Options",
      body: (
        <Bullets
          items={[
            <>Options are written by anyone. We don&apos;t check their terms or say whether one is a good price; compare the strike and premium with the coin&apos;s price yourself.</>,
            <>A premium is paid to the writer when you buy and isn&apos;t refunded, whether or not you exercise. An option not exercised before its expiry is worth nothing.</>,
            <>Writing an option locks your coins until it&apos;s exercised, cancelled (only before anyone buys it) or expires. If it&apos;s exercised, you get the strike instead of the coins, however much they&apos;re worth by then.</>,
            <>Prices shown are read from each coin&apos;s Montra pool at that moment and can move fast. Selling coins moves the pool price, so a large sale gets less than the price shown.</>,
          ]}
        />
      ),
    },
    {
      id: "conduct",
      title: "Fair use",
      body: (
        <Bullets
          items={[
            <>Don&apos;t attack, overload or try to disrupt the Site or its contracts.</>,
            <>Don&apos;t use the Site to mislead others or break the law.</>,
            <>If you find a security issue, tell us through {contact} rather than exploiting it.</>,
          ]}
        />
      ),
    },
    {
      id: "changes",
      title: "Changes",
      body: (
        <p>
          We may update these terms; the date at the top shows the latest version, and we&apos;ll announce significant changes on our channels. Continuing to use the Site means you
          accept the updated terms. If any part can&apos;t be enforced, the rest still applies.
        </p>
      ),
    },
    {
      id: "contact",
      title: "Contact",
      body: <p>Questions about these terms: {contact}.</p>,
    },
  ];

  return (
    <DocLayout
      label="Legal"
      title="Terms of use"
      sub={`LAST UPDATED ${UPDATED.toUpperCase()}`}
      summary={
        <Bullets
          items={[
            <>The Site is a non-custodial interface: you keep your own wallet, and we never hold your funds.</>,
            <>Nothing on the Site is financial advice. Do your own research.</>,
            <>Fees are paid in HYPE and aren&apos;t refundable.</>,
          ]}
        />
      }
      sections={sections}
    />
  );
}
