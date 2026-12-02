/**
 * features/dashboard/explorador/constants/wellKnownAddresses.ts
 *
 * Registry of well-known Radix protocol addresses (mainnet & stokenet)
 * with bilingual tooltip descriptions.
 *
 * Used to add descriptive tooltips on entity-type label badges when
 * hovering over a well-known address in the transaction explorer.
 */

import type { Network } from '@/features/dashboard/types';

// ─────────────────────────────────────────
//  Address → Key mappings
// ─────────────────────────────────────────

const MAINNET_ADDRESSES: Record<string, string> = {
  'resource_rdx1tknxxxxxxxxxradxrdxxxxxxxxx009923554798xxxxxxxxxradxrd': 'xrd',
  'resource_rdx1nfxxxxxxxxxxsecpsgxxxxxxxxx004638826440xxxxxxxxxsecpsg': 'secp256k1_signature_virtual_badge',
  'resource_rdx1nfxxxxxxxxxxed25sgxxxxxxxxx002236757237xxxxxxxxxed25sg': 'ed25519_signature_virtual_badge',
  'resource_rdx1nfxxxxxxxxxxsystxnxxxxxxxxx002683325037xxxxxxxxxsystxn': 'system_transaction_badge',
  'resource_rdx1nfxxxxxxxxxxpkcllrxxxxxxxxx003652646977xxxxxxxxxpkcllr': 'package_of_direct_caller_virtual_badge',
  'resource_rdx1nfxxxxxxxxxxglcllrxxxxxxxxx002350006550xxxxxxxxxglcllr': 'global_caller_virtual_badge',
  'resource_rdx1nfxxxxxxxxxxpkgwnrxxxxxxxxx002558553505xxxxxxxxxpkgwnr': 'package_owner_badge',
  'resource_rdx1nfxxxxxxxxxxvdrwnrxxxxxxxxx004365253834xxxxxxxxxvdrwnr': 'validator_owner_badge',
  'resource_rdx1nfxxxxxxxxxxaccwnrxxxxxxxxx006664022062xxxxxxxxxaccwnr': 'account_owner_badge',
  'resource_rdx1nfxxxxxxxxxxdntwnrxxxxxxxxx002876444928xxxxxxxxxdntwnr': 'identity_owner_badge',
  'package_rdx1pkgxxxxxxxxxpackgexxxxxxxxx000726633226xxxxxxxxxpackge': 'package_package',
  'package_rdx1pkgxxxxxxxxxresrcexxxxxxxxx000538436477xxxxxxxxxresrce': 'resource_package',
  'package_rdx1pkgxxxxxxxxxaccntxxxxxxxxxx000929625493xxxxxxxxxaccntx': 'account_package',
  'package_rdx1pkgxxxxxxxxxdntyxxxxxxxxxxx008560783089xxxxxxxxxdntyxx': 'identity_package',
  'package_rdx1pkgxxxxxxxxxcnsmgrxxxxxxxxx000746305335xxxxxxxxxcnsmgr': 'consensus_manager_package',
  'package_rdx1pkgxxxxxxxxxcntrlrxxxxxxxxx000648572295xxxxxxxxxcntrlr': 'access_controller_package',
  'package_rdx1pkgxxxxxxxxxtxnpxrxxxxxxxxx002962227406xxxxxxxxxtxnpxr': 'transaction_processor_package',
  'package_rdx1pkgxxxxxxxxxmtdataxxxxxxxxx005246577269xxxxxxxxxmtdata': 'metadata_module_package',
  'package_rdx1pkgxxxxxxxxxryaltyxxxxxxxxx003849573396xxxxxxxxxryalty': 'royalty_module_package',
  'package_rdx1pkgxxxxxxxxxarulesxxxxxxxxx002304462983xxxxxxxxxarules': 'role_assignment_module_package',
  'package_rdx1pkgxxxxxxxxxgenssxxxxxxxxxx004372642773xxxxxxxxxgenssx': 'genesis_helper_package',
  'package_rdx1pkgxxxxxxxxxfaucetxxxxxxxxx000034355863xxxxxxxxxfaucet': 'faucet_package',
  'package_rdx1pkgxxxxxxxxxplxxxxxxxxxxxxx020379220524xxxxxxxxxplxxxx': 'pool_package',
  'package_rdx1pkgxxxxxxxxxtxtrakxxxxxxxxx000595975309xxxxxxxxxtxtrak': 'transaction_tracker_package',
  'package_rdx1pkgxxxxxxxxxlckerxxxxxxxxxx000208064247xxxxxxxxxlckerx': 'locker_package',
  'package_rdx1phua8spmaxapwq56stduucrvztk92gxzjy9c98h0qemfjec03k9pjp': 'test_utils_package',
  'consensusmanager_rdx1scxxxxxxxxxxcnsmgrxxxxxxxxx000999665565xxxxxxxxxcnsmgr': 'consensus_manager',
  'component_rdx1cptxxxxxxxxxgenssxxxxxxxxxx000977302539xxxxxxxxxgenssx': 'genesis_helper',
  'component_rdx1cptxxxxxxxxxfaucetxxxxxxxxx000527798379xxxxxxxxxfaucet': 'faucet',
  'transactiontracker_rdx1stxxxxxxxxxxtxtrakxxxxxxxxx006844685494xxxxxxxxxtxtrak': 'transaction_tracker',
};

const STOKENET_ADDRESSES: Record<string, string> = {
  'resource_tdx_2_1tknxxxxxxxxxradxrdxxxxxxxxx009923554798xxxxxxxxxtfd2jc': 'xrd',
  'resource_tdx_2_1nfxxxxxxxxxxsecpsgxxxxxxxxx004638826440xxxxxxxxxcdcdpa': 'secp256k1_signature_virtual_badge',
  'resource_tdx_2_1nfxxxxxxxxxxed25sgxxxxxxxxx002236757237xxxxxxxxx3e2cpa': 'ed25519_signature_virtual_badge',
  'resource_tdx_2_1nfxxxxxxxxxxsystxnxxxxxxxxx002683325037xxxxxxxxxcss8hx': 'system_transaction_badge',
  'resource_tdx_2_1nfxxxxxxxxxxpkcllrxxxxxxxxx003652646977xxxxxxxxxfzcnwk': 'package_of_direct_caller_virtual_badge',
  'resource_tdx_2_1nfxxxxxxxxxxglcllrxxxxxxxxx002350006550xxxxxxxxxqtcnwk': 'global_caller_virtual_badge',
  'resource_tdx_2_1nfxxxxxxxxxxpkgwnrxxxxxxxxx002558553505xxxxxxxxxfzgzzk': 'package_owner_badge',
  'resource_tdx_2_1nfxxxxxxxxxxvdrwnrxxxxxxxxx004365253834xxxxxxxxxyerzzk': 'validator_owner_badge',
  'resource_tdx_2_1nfxxxxxxxxxxaccwnrxxxxxxxxx006664022062xxxxxxxxx4vczzk': 'account_owner_badge',
  'resource_tdx_2_1nfxxxxxxxxxxdntwnrxxxxxxxxx002876444928xxxxxxxxx98tzzk': 'identity_owner_badge',
  'package_tdx_2_1pkgxxxxxxxxxpackgexxxxxxxxx000726633226xxxxxxxxxehawfs': 'package_package',
  'package_tdx_2_1pkgxxxxxxxxxresrcexxxxxxxxx000538436477xxxxxxxxxmn4mes': 'resource_package',
  'package_tdx_2_1pkgxxxxxxxxxaccntxxxxxxxxxx000929625493xxxxxxxxx9jat20': 'account_package',
  'package_tdx_2_1pkgxxxxxxxxxdntyxxxxxxxxxxx008560783089xxxxxxxxx4ewu80': 'identity_package',
  'package_tdx_2_1pkgxxxxxxxxxcnsmgrxxxxxxxxx000746305335xxxxxxxxxqe4rf2': 'consensus_manager_package',
  'package_tdx_2_1pkgxxxxxxxxxcntrlrxxxxxxxxx000648572295xxxxxxxxxqewm72': 'access_controller_package',
  'package_tdx_2_1pkgxxxxxxxxxtxnpxrxxxxxxxxx002962227406xxxxxxxxxnvke82': 'transaction_processor_package',
  'package_tdx_2_1pkgxxxxxxxxxmtdataxxxxxxxxx005246577269xxxxxxxxxrpg925': 'metadata_module_package',
  'package_tdx_2_1pkgxxxxxxxxxryaltyxxxxxxxxx003849573396xxxxxxxxxmwc82d': 'royalty_module_package',
  'package_tdx_2_1pkgxxxxxxxxxarulesxxxxxxxxx002304462983xxxxxxxxx9fe8ce': 'role_assignment_module_package',
  'package_tdx_2_1pkgxxxxxxxxxgenssxxxxxxxxxx004372642773xxxxxxxxxsnkg30': 'genesis_helper_package',
  'package_tdx_2_1pkgxxxxxxxxxfaucetxxxxxxxxx000034355863xxxxxxxxx3heqcz': 'faucet_package',
  'package_tdx_2_1pkgxxxxxxxxxplxxxxxxxxxxxxx020379220524xxxxxxxxxe4r780': 'pool_package',
  'package_tdx_2_1pkgxxxxxxxxxtxtrakxxxxxxxxx000595975309xxxxxxxxxnvwmul': 'transaction_tracker_package',
  'package_tdx_2_1pkgxxxxxxxxxlckerxxxxxxxxxx000208064247xxxxxxxxx8jnpz0': 'locker_package',
  'package_tdx_2_1phua8spmaxapwq56stduucrvztk92gxzjy9c98h0qemfjec0fuqeng': 'test_utils_package',
  'consensusmanager_tdx_2_1scxxxxxxxxxxcnsmgrxxxxxxxxx000999665565xxxxxxxxxv6cg29': 'consensus_manager',
  'component_tdx_2_1cptxxxxxxxxxgenssxxxxxxxxxx000977302539xxxxxxxxx9cs7tj': 'genesis_helper',
  'component_tdx_2_1cptxxxxxxxxxfaucetxxxxxxxxx000527798379xxxxxxxxxyulkzl': 'faucet',
  'transactiontracker_tdx_2_1stxxxxxxxxxxtxtrakxxxxxxxxx006844685494xxxxxxxxxxzw7jp': 'transaction_tracker',
};

// ─────────────────────────────────────────
//  Known Account Labels (CEX, etc.)
// ─────────────────────────────────────────

export interface KnownAccountLabel {
  name: string;
  category: 'cex' | 'protocol' | 'foundation' | 'rdx_works' | 'community';
  iconUrl?: string;
}

const KUCOIN_LABEL: KnownAccountLabel = {
  name: 'KuCoin',
  category: 'cex',
  iconUrl: '/images/exchanges/kucoin.png',
};

const GATE_IO_LABEL: KnownAccountLabel = {
  name: 'Gate.io',
  category: 'cex',
  iconUrl: '/images/exchanges/gate-io.png',
};

const MEXC_LABEL: KnownAccountLabel = {
  name: 'MEXC',
  category: 'cex',
  iconUrl: '/images/exchanges/mexc.svg',
};

const RADIX_FOUNDATION_LABEL: KnownAccountLabel = {
  name: 'Radix Foundation',
  category: 'foundation',
  iconUrl: '/images/entities/radix-foundation.png',
};

const RADIX_FOUNDATION_SUBSIDY_LABEL: KnownAccountLabel = {
  name: 'Radix Foundation (Bounties / Subsidy)',
  category: 'foundation',
  iconUrl: '/images/entities/radix-foundation.png',
};

const RDX_WORKS_LABEL: KnownAccountLabel = {
  name: 'RDX Works',
  category: 'rdx_works',
  iconUrl: '/images/entities/rdx-works.png',
};

const MAINNET_KNOWN_ACCOUNTS: Record<string, KnownAccountLabel> = {
  // KuCoin — verified via DefiLlama CEX Proof of Reserves (projects/kucoin/index.js)
  'account_rdx16x4ryh2tnlfxw3ezwuuktczgp7wekhy89szxgkqanqvf4ygpy0rley': KUCOIN_LABEL,
  'account_rdx168m6px4dqaqtpyqhgr35f2zw54f80mtmxpzggvr2gwpx6l38uxlpge': KUCOIN_LABEL,
  'account_rdx16xvsegdgs5u7jggrvekcmcle7mrcxntlk879qwntvw525dww0qnpnx': KUCOIN_LABEL,
  'account_rdx169z44u9avlmqfkshpeav32p8sg955zsa4d8vs2qsy3ruey2p3xer7g': KUCOIN_LABEL,
  // Gate.io — verified via DefiLlama CEX Proof of Reserves (projects/gate-io/index.js)
  'account_rdx16y5vw2latcyn7h2leujsc0th2junpgxnafx0aqrher4yw7pmnmfyx8': GATE_IO_LABEL,
  'account_rdx16xkm9wvwcwq0q8ly6hm6m86s90zcqxeexhnzn8l9jkgtk3t8z7j2yz': GATE_IO_LABEL,
  'account_rdx169r653rp86kepz28wrzlxzy6ll2use5jmew5rz9h24uyj9cjqtl38n': GATE_IO_LABEL,
  // MEXC
  'account_rdx16xnjj8vzw7h30ct6n4rad43tspxrk9spdffq5djfesell6taxd8z92': MEXC_LABEL,
  // Radix Foundation — source: RadXplorer `radix-foundation` public bundle
  'account_rdx168vjll6crfsyyxew9t73vtr5vacxp43wrmww9pkavx8m9zqjskz6xh': RADIX_FOUNDATION_LABEL,
  'account_rdx16y76fepuvxqpv6gp6qswqymwhj5ng6sduugj4z6yysccvdg95g0dtr': RADIX_FOUNDATION_LABEL,
  'account_rdx16yvycd79gwj2lezn5ag426z6qf78dmzmtvq3pacgxl7x3rl3em7xz3': RADIX_FOUNDATION_SUBSIDY_LABEL,
  'account_rdx16ynzsmy4j3f6w5fa5kkpgt8zff2hwvsextgyx30ud8pnk5cct9azt8': RADIX_FOUNDATION_LABEL,
  // RDX Works — source: RadXplorer `rdxw` public bundle
  'account_rdx16ytpxdpjpmfzq2tjlszn2x89vnm9k5naxleareqja4cqwxjy65wr6q': RDX_WORKS_LABEL,
  'account_rdx16xd60a6dv7z8vll74d265lnf97mgvgey6p7qxu4ssjmp33c7fdzycy': RDX_WORKS_LABEL,
  'account_rdx16yv66ynujfyvha9vl4tkfd26a5a2ahv6763y6fu8xunzg85p3jlh75': RDX_WORKS_LABEL,
  'account_rdx16x4zcw63hql32y7lej50nn6f0dkjnjhqflhmvmfy564820remdmqdh': RDX_WORKS_LABEL,
  'account_rdx16xt9hgmtr6s6lquug75srhl8xkhmga8knv0par4y3fqc6xpkvf4zgz': RDX_WORKS_LABEL,
  'account_rdx16yqwp5h7g5su8ygeytjxs90tzewd42666y4znvx4njzr8w4w9vp9xm': RDX_WORKS_LABEL,
  'account_rdx16xgc6j89arl90d3x8nk40mrpce00ylv9qteqpvlllxuc3ze574nthz': RDX_WORKS_LABEL,
  'account_rdx1687y893ftxqjxyvqq4upj9u0d66hdmkuhtt7h9yl0j4jgas20m0dsn': RDX_WORKS_LABEL,
  'account_rdx168j78d3pr3827h0ctjem6xv77v3gellzx9yhjwjyecgqze5p5g2agq': RDX_WORKS_LABEL,
  'account_rdx169k8fl2qctwvv79g5uy5df0z5rj7gfj0v2shzvjdnxeh68dtxn30q2': RDX_WORKS_LABEL,
  'account_rdx1689rhgswthm990l8vyyr6yvc7cdu4jee5mgp2u9zdhdt5ymjsc3fc8': RDX_WORKS_LABEL,
  'account_rdx16xughe9tw0fntkfkxptlx2renep4lfz3ma0rqu56742733nqnwhcl9': RDX_WORKS_LABEL,
  'account_rdx169e92v2kc2hadk5uqdg3ylwaa2ae2pp4v9mxzdsm5pxqyshs7w8rdj': RDX_WORKS_LABEL,
  'account_rdx16x8s6ypvgylsshjp6szv57anttadevr5xkux4vwxjnwlltl6zxussa': RDX_WORKS_LABEL,
  'account_rdx16yl77av77qng8hqjpgh8l9xugp36cywaa7zre420kp4pavlgz4ngm9': RDX_WORKS_LABEL,
  'account_rdx16ycsusd4lf7wd68jwctluzyjqlllh4nrgdjdxmdy60t9fzavuek4wq': RDX_WORKS_LABEL,
  'account_rdx16xsnjhe7jeytgj0w3986y8fyz6kj9psp6nkecpqu43734te5wn6xt5': RDX_WORKS_LABEL,
  'account_rdx168h6rwzzdvqkuzng3xm0xkvq3vpasa9068nwlzwpkw8jgk60rjmfyq': RDX_WORKS_LABEL,
  'account_rdx168zf3ehmxrjvwehu404t6kur6k49q07le8whdxycnllxvk4nf8w8ll': RDX_WORKS_LABEL,
  'account_rdx168zlx333su0ptn24mjqmqrp4m5uzpzgzg9mctkrcl2zjysw36qfty3': RDX_WORKS_LABEL,
  'account_rdx1693p4qfwa4ycpnul60ed75k4lg3jklvk0dk0k65wjljjtve0mqu2q9': RDX_WORKS_LABEL,
  'account_rdx16x3r8f8cf0acxwd0m3ej4qer64xjttlrhwx23phwux5axzj9g584sy': RDX_WORKS_LABEL,
  'account_rdx16ykkrq96ee4muk2s86rc5hgd0uumemphfllduc59hqny8pyct83s8z': RDX_WORKS_LABEL,
  'account_rdx169g8lqzg6a9nf56nrmfgs0yf4pu0knruv2smddzenfgx4g4na2mc65': RDX_WORKS_LABEL,
  'account_rdx16y5jv8vd8r2n0wse0k3u29w3rrp6sqs5l7s955fu2ehghqgt5ahzks': RDX_WORKS_LABEL,
  'account_rdx168mzjq99vwsn3vy3j9cqwsv7sc3ms49e9fgwfn2026xeh64mgsprwv': RDX_WORKS_LABEL,
  'account_rdx168fkkeevvflv83wd8vz2rd4v3sxel5sg5rn5n2445phpyeucacgyha': RDX_WORKS_LABEL,
  'account_rdx169vcp0fp35d38vvp56q5v8d2ntevfkxdg9vpdstq28pl3fy8hmz5w4': RDX_WORKS_LABEL,
  'account_rdx16yvydkkqvgzn8wpzn84dtv3dsg4t233ekklza838hg78uhx5f2xu5d': RDX_WORKS_LABEL,
  'account_rdx169uyvjzxngvkwzsndetsgpj0pef4mzvgwxfkq0t6nhpw09dcdmzmrk': RDX_WORKS_LABEL,
  'account_rdx169ee6c9zlrldnse9pv4kqtqcaug0v66yc6fycv7axz2hpda3j9kv9x': RDX_WORKS_LABEL,
  'account_rdx1689kkhk24e6cgplz69pglesctepkz92el7hgk2dgu3k8zx3x0gslah': RDX_WORKS_LABEL,
  'account_rdx16xlxqnpczp482wr47j0h33k3j8ctvmqnczlgnrwyr9vd4sfmkyk930': RDX_WORKS_LABEL,
  'account_rdx16yq8w2ym9tv99n6whgtnr693rn8echr5yqsw28999gcytp8kph6g90': RDX_WORKS_LABEL,
  'account_rdx1682qcm09q7a982mu3l4ukqlkn87fflcy7zhslwayazhu3p9le4jpfx': RDX_WORKS_LABEL,
  'account_rdx1680tgezr64a3ennkmjue75vfnrykacrw9vjtnuzce64m0m9tcm0lr5': RDX_WORKS_LABEL,
  'account_rdx169ax0gveqd55pug4uav0p3lk249fttlwetxtqyl37jre3j3ekzzm6c': RDX_WORKS_LABEL,
  'account_rdx169kl0lnmdvcqyr4cwkhazzeznawc3qhl5zylkxtrlccsep03hy3m96': RDX_WORKS_LABEL,
  'account_rdx16xrwczxakv26p7u2pj0qfapq39qlkk2cr76ktjsex0decnw4td0dkz': RDX_WORKS_LABEL,
  'account_rdx16yvcfy5nejz53qlxxwgnex0d5arm9mj4ugvemqpwgq0884slcdsh02': RDX_WORKS_LABEL,
  'account_rdx16x9r7pxuzmn22rtyj6edl8pwhmuvn88k0pawsf3qf3avxryf3hvpsn': RDX_WORKS_LABEL,
  'account_rdx169mw3qdwka430lujg2uwx3egxctln8thfagnpk37mpygswfe7t3van': RDX_WORKS_LABEL,
};

// ─────────────────────────────────────────
//  Public API
// ─────────────────────────────────────────

/**
 * Returns the known entity label for a labeled account address (e.g. a CEX
 * wallet, Radix Foundation, or RDX Works), or `null` if the address is not in the registry.
 */
export function getKnownAccountLabel(
  address: string,
  network: Network = 'mainnet',
): KnownAccountLabel | null {
  if (!address || network !== 'mainnet') return null;
  return MAINNET_KNOWN_ACCOUNTS[address] ?? null;
}

export const KNOWN_ACCOUNT_RANKING_KEYS = [
  'exchanges',
  'cex_kucoin',
  'cex_gate_io',
  'cex_mexc',
  'radix_foundation',
  'rdx_works',
] as const;
export type KnownAccountRankingKey = (typeof KNOWN_ACCOUNT_RANKING_KEYS)[number];

const KNOWN_ACCOUNT_RANKING_PREDICATES: Record<
  KnownAccountRankingKey,
  (meta: KnownAccountLabel) => boolean
> = {
  exchanges: (meta) => meta.category === 'cex',
  cex_kucoin: (meta) => meta.category === 'cex' && meta.name === 'KuCoin',
  cex_gate_io: (meta) => meta.category === 'cex' && meta.name === 'Gate.io',
  cex_mexc: (meta) => meta.category === 'cex' && meta.name === 'MEXC',
  radix_foundation: (meta) => meta.category === 'foundation',
  rdx_works: (meta) => meta.category === 'rdx_works',
};

export function isKnownAccountRankingKey(
  value: string | null | undefined,
): value is KnownAccountRankingKey {
  return !!value && (KNOWN_ACCOUNT_RANKING_KEYS as readonly string[]).includes(value);
}

/**
 * Returns the verified known account addresses for a given explorer filter key
 * (`exchanges` for all verified CEXes, a single exchange key, `radix_foundation`, or `rdx_works`).
 */
export function getKnownAccountAddresses(
  network: Network = 'mainnet',
  key: KnownAccountRankingKey = 'exchanges',
): string[] {
  if (network !== 'mainnet') return [];
  const predicate = KNOWN_ACCOUNT_RANKING_PREDICATES[key];
  return Object.entries(MAINNET_KNOWN_ACCOUNTS)
    .filter(([, meta]) => predicate(meta))
    .map(([address]) => address);
}

/**
 * Returns the translation key for a well-known Radix address,
 * or `null` if the address is not recognized.
 */
export function getWellKnownKey(
  address: string,
  network: Network,
): string | null {
  const map = network === 'stokenet' ? STOKENET_ADDRESSES : MAINNET_ADDRESSES;
  return map[address] || null;
}

/**
 * Returns true when `address` is the built-in Radix Faucet component
 * on either Mainnet or Stokenet.
 */
export function isFaucetAddress(address: string | null | undefined): boolean {
  if (!address) return false;
  return MAINNET_ADDRESSES[address] === 'faucet' || STOKENET_ADDRESSES[address] === 'faucet';
}

/**
 * Returns a generic translation key based on the address prefix
 * (e.g., 'account_', 'resource_'), or `null` if the prefix is unrecognized.
 */
export function getGenericTooltipKey(address: string): string | null {
  if (!address) return null;
  if (address.startsWith('account_')) return 'account';
  if (address.startsWith('resource_')) return 'resource';
  if (address.startsWith('component_')) return 'component';
  if (address.startsWith('package_')) return 'package';
  if (address.startsWith('validator_')) return 'validator';
  if (address.startsWith('identity_')) return 'identity';
  if (address.startsWith('pool_')) return 'package';
  return null;
}
