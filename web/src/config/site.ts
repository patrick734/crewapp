/**
 * Every setting for the Calls site lives here. Until Calls' address is set, the site shows its pre-launch state.
 */

export const SITE = {
  brand: {
    name: "Calls",
    ticker: "CALLS",
    tagline: "Covered call options on Montra coins on Elysium. Lock coins and sell the right to buy them at your price, or buy that right for a premium.",
  },

  /** On-chain addresses on Elysium mainnet (chain 99901). Empty = not deployed yet. */
  addresses: {
    calls: "0xCCe3CB43e7D4f3C57c604848680b983E2b7f51E2" as `0x${string}` | "",
    feeVault: "0x4fE0ED8c141Cd8988a5116944e49Ed9cb340BB58" as `0x${string}` | "",
    /** The $CALLS token, once launched on Montra. */
    token: "" as `0x${string}` | "",
    /** Oracle (oracle-app), read for each coin's spot price from its Montra pool. Empty = prices aren't shown. */
    oracle: "0xB6be33897B40B163753Ea0076ECf0c191Dd89C20" as `0x${string}` | "",
  },
  /** Block Calls was deployed at. */
  deployBlock: 17227710,

  /** ElyNames on Elysium, for showing names next to wallets. */
  elyNames: {
    resolver: "0xa4E247B5ACE7c8dCD0215018B296e6FBE2AD0B25" as `0x${string}`,
    reverse: "0xCa82F7456C08E7412F5F861D1eBA488428D9f283" as `0x${string}`,
  },

  /** How ipfs:// links (coin metadata and images) are fetched. */
  ipfsGateway: "https://ipfs.io/ipfs/",
  /** Quick picks when writing an option. */
  write: {
    /** Strike as percent above the coins' value now. */
    strikeUps: [10, 25, 50, 100],
    /** Premium as percent of the coins' value now. */
    premiums: [2, 5, 10],
    /** Expiry, in days. */
    days: [1, 3, 7, 30],
  },
  /** How many of the newest options the home page lists. */
  optionsShown: 30,

  links: {
    /** The site's own address: share cards and links on X use it. NEXT_PUBLIC_SITE_URL overrides it. */
    site: process.env.NEXT_PUBLIC_SITE_URL || "https://calls.example",
    montraTrade: "https://montramarkets.xyz",
    x: "",
    telegram: "",
  },
} as const;

/** Elysium mainnet (Kinetiq's Hyperliquid L2). */
export const ELYSIUM = {
  id: 99901,
  name: "Elysium",
  rpc: process.env.NEXT_PUBLIC_ELYSIUM_RPC_URL || "https://rpc.elysium.kinetiq.xyz",
  explorer: "https://elysium.kinetiq.xyz/explorer",
  multicall3: "0xcA11bde05977b3631167028862bE2a173976CA11" as `0x${string}`,
} as const;

/** Live once Calls' address is set. */
export const IS_LIVE = Boolean(SITE.addresses.calls);
