# Calls ($CALLS)

Covered call options on any coin launched on Montra on **Elysium mainnet** (chain 99901). A writer locks coins and sells
the right to buy them at a set price in HYPE until a set time; a buyer pays a premium for that right. Every option is
backed by the coins it locks, so nothing depends on a price feed and nobody is liquidated.

| Folder | What's in it |
|---|---|
| `contracts/` | Foundry: `Calls`, `CallsFeeVault`, tests (incl. a fuzz test and a fork test on $ROOM), deploy and verify scripts |
| `web/` | Next.js site: options per coin (buy, exercise, send, cancel, return), write a call with strike and premium suggested from the pool price, latest options, your options, claims, docs |
| `brand/` | Token image, X profile picture and banner |

## The contract

- **Write.** `write(coin, amount, strike, premium, expiry)` locks `amount` of the coin (approve it first; what actually
  arrives is what's locked). `strike` is the HYPE to buy all of them, `premium` the HYPE to buy the option, and
  `expiry` is 1 hour to 90 days away.
- **Buy.** `buy(id)` (payable, exactly the premium) makes you the holder. The premium goes to the writer less the fee.
- **Exercise.** `exercise(id)` (payable, exactly the strike), only by the holder and only before the expiry, sends the
  coins to the holder and credits the strike to the writer.
- **Send.** `move(id, to)`: the holder can hand the option to another wallet before the expiry.
- **Cancel.** `cancel(id)`: the writer takes the coins back while nobody has bought the option.
- **Return.** `reclaim(id)`: after the expiry, anyone can send an unexercised option's coins back to its writer (only to
  the writer).
- **Claim.** `claim(wallet)` (anyone may call; it pays that wallet): writers' premiums and strikes, and coin creators'
  fee shares, are credited and pulled, so no one can block a trade by refusing HYPE.
- **Fees.** `feeBps` (1% at launch, capped at 5%) is taken only from premiums. `creatorShareBps` of it (half) goes to the
  coin's creator (`creator()` on Montra coins); the rest, or all of it for a coin without a creator, goes to the fee
  vault. Strikes, cancellations and returns are never charged.
- **Reading.** `getOption(s)`, `optionsForCoin`, `optionsBy`, `optionsHeld` (check `holder`: it may have moved on),
  `optionCount`, `owed`, `earned`, `feeOn`, `totalPremiums`, `totalStrikes`; events `Written`, `Bought`, `Moved`,
  `Exercised`, `Cancelled`, `Expired`, `Claimed`.
- **Owner:** can change only the fee and the creator's share. It can't touch locked coins or HYPE that's owed.

The site reads each coin's price from the [Oracle](https://github.com/patrick734/oracle-app) contract's `spot` (the
pool price right now, set as `addresses.oracle` in `web/src/config/site.ts`) to suggest strikes and premiums and to show
how far each strike is from the price. The contract itself never reads a price.

## Tests

```bash
cd contracts && npm install && forge test        # 8 tests incl. a fuzz test: HYPE in = what writers, creators and the vault get
ELYSIUM_RPC_URL=https://rpc.elysium.kinetiq.xyz forge test --match-contract CallsFork -vv   # real $ROOM and its creator
cd ../web && npm install && npm run typecheck && npm run build
```

On the fork, 10M $ROOM (worth 0.42 HYPE at the pool price) went into a 7-day call with a strike 20% above that and a 5%
premium. The buyer paid the premium and exercised; $ROOM's real creator was owed half the 1% fee, the writer got the
premium less the fee plus the strike, and the contract was left empty.

The site was also tested end to end on a fork with $ROOM, using browser wallets:
- options written from the command line showed with the right strike per 1M coins, distance from the price and value;
- a holder exercised a bought option from the coin page and received 20M $ROOM;
- the writer wrote a 3M $ROOM call through the form (+50% strike, 10% premium, 3 days: approve, then write), cancelled
  it, and claimed 1.2693 HYPE of premiums and strikes from My options;
- no page errors, and no horizontal overflow on a phone.

## Launch runbook

1. **Deploy** from a fresh wallet: `forge script script/Deploy.s.sol --rpc-url https://rpc.elysium.kinetiq.xyz --broadcast --account <keystore>`.
   Optional env: `OWNER`, `TREASURY`, `FEE_BPS`, `CREATOR_SHARE_BPS`.
2. **Verify**: `OWNER=0x… ./script/verify.sh <vault> <calls>`.
3. **Fill in `web/src/config/site.ts`** (`calls`, `feeVault`, `deployBlock`) and put the site on Vercel (root `web`).
4. **Before launching $CALLS**: `python3 tools/launch-check.py bots` from the Flip repo; afterwards its `report` command.
5. **After $CALLS launches**: set `addresses.token`.
