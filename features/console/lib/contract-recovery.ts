/**
 * Pure legacy contract & NFT recovery engine for Radix Mainnet and Stokenet.
 * Shared by `NftRecoveryTool` (Console UI) and `scan_recoverable_nfts` /
 * `prepare_nft_recovery` (MCP).
 *
 * Supports:
 * - Mainnet: Trove Pro (Outpost), Trove Marketplace (Barter v1 & v2, creator &
 *   partner cancel), RadLand (Kaupa), XRDegen, Warpie Dropverse, Fly Market
 *   (RunflyMarket), and Lemonex Escrow.
 * - Stokenet: Dynamic discovery of OpenTrader (Trove Pro / Outpost) hubs and
 *   Barter (Trove Marketplace) escrow components.
 *
 * Charges 0% platform fee (only standard Radix network fees) and never emits
 * `lock_fee` in generated manifests.
 */

import type { BatchItem } from '../components/shared/BatchRunner';
import type { GatewayPost } from './resource-holders';

export type RecoveryNetwork = 'mainnet' | 'stokenet';

export function detectRecoveryNetwork(account: string): RecoveryNetwork | null {
  if (account.startsWith('account_rdx1')) return 'mainnet';
  if (account.startsWith('account_tdx_2_1')) return 'stokenet';
  return null;
}

export type RecoveryMarketId =
  | 'trove-pro'
  | 'trove-marketplace'
  | 'radland'
  | 'xrdegen'
  | 'warpie-dropverse'
  | 'fly-market'
  | 'lemonex';

export interface RecoveryMarketInfo {
  id: RecoveryMarketId;
  label: string;
  componentOrPackage: string;
}

interface RecoveryMarketDefinition extends RecoveryMarketInfo {
  estimatedCostUnits: number;
}

export const RADLAND_COMPONENT = 'component_rdx1crrr97xggxxgraf85xkmxdjlnh476z0a00jwv5cjdfrad5ty9xsdk9';
export const RADLAND_PROPOSALS_KVS = 'internal_keyvaluestore_rdx1kq9gj3060ya267wlrfvp6hvkup7efaur496usuql5su6x0rzhcae64';
export const RADLAND_CARD_RESOURCE = 'resource_rdx1ntznmux308v0aahgjk39phxtzukfvwes4dk69r88823dsqz2chu30h';

export const XRDEGEN_COMPONENT = 'component_rdx1crs2fxcsqt5gy7yc2hdav9nzjjtycrldvphjthem98ftvdxnamy70q';
export const XRDEGEN_LISTINGS_KVS = 'internal_keyvaluestore_rdx1kpwcs0r0q2hs54vx0mnu552pagkshpgkaju6sgvrm2wp4h538vy7e4';
export const XRDEGEN_KEY_RESOURCE = 'resource_rdx1ngns9zngdg4c2u7ursj9yxy0ne6jrspyx2sqx7tjuswsj4pdv85r5u';

export const TROVE_PRO_KEY_RESOURCE = 'resource_rdx1nta0wkvuy75ghudsddrgs9nq40zd0mlcg2gxm8dt79l029jwxdv3j3';
export const TROVE_BARTER_PACKAGE = 'package_rdx1p4qc6ghvjrpr8xxuclss6f7956q750xr3j4f56yjrullfsg5h6pp2c';
export const TROVE_BARTER_V1_PACKAGE = 'package_rdx1p45zmst6qu2zusvdceyqdfukjkw8zrcl43llcclkvest2qu2kne4tc';
export const TROVE_BARTER_PACKAGES = new Set<string>([TROVE_BARTER_PACKAGE, TROVE_BARTER_V1_PACKAGE]);
export const TROVE_CREATOR_KEY_ID = '<Trove_Creator_Key>';
export const TROVE_PARTNER_KEY_ID = '<Trove_Partner_Key>';

export const WARPIE_COMPONENT = 'component_rdx1cqeerur7jrqp2sfznswzyxtk4ejl2ns0uczf93e97jtevfqmu4lf80';
export const WARPIE_DROPS_KVS = 'internal_keyvaluestore_rdx1kpxul7ssmql4405uqg2d9vytyqmuuzg3d0rnw5ehaxfppn2upuf25u';
export const WARPIE_CLAIMS_KVS = 'internal_keyvaluestore_rdx1kqztxe4x5tcgaft7fdje8prnlw4hc63q8dd672v7kl30gtgujp9lw6';

export const FLY_MARKET_COMPONENT = 'component_rdx1crqxdzr7ktz3vjfxsnt6mhps80fdnsee7wezy3v6lhea0uf3f803ce';
export const FLY_MARKET_LISTINGS_KVS = 'internal_keyvaluestore_rdx1kp53cc7yn95wm5mtm336kq6raesr47srxawvkzqq7udj34a02pccgy';
export const FLY_MARKET_BUNDLES_KVS = 'internal_keyvaluestore_rdx1kp7rznneagxjnjzvd42su0ptaa3xnqg4txc7yzg6j5kjx3l2qzvvvt';

export const LEMONEX_COMPONENT = 'component_rdx1cq8s6frpjz8n8xyuauuur5zgxcr90uh270tl0aa3433mksdtuhx3y6';
export const LEMONEX_LISTINGS_KVS = 'internal_keyvaluestore_rdx1krkaymefsaxtzdd7fcdxwvxx7hwh0mzj9gpcuvxpgk4lmx9jt29j4e';

const RECOVERY_MARKET_REGISTRY: readonly RecoveryMarketDefinition[] = [
  {
    id: 'trove-pro',
    label: 'Trove Pro (Outpost)',
    componentOrPackage: TROVE_PRO_KEY_RESOURCE,
    estimatedCostUnits: 8_000_000,
  },
  {
    id: 'trove-marketplace',
    label: 'Trove Marketplace',
    componentOrPackage: TROVE_BARTER_PACKAGE,
    estimatedCostUnits: 4_000_000,
  },
  {
    id: 'radland',
    label: 'RadLand',
    componentOrPackage: RADLAND_COMPONENT,
    estimatedCostUnits: 5_000_000,
  },
  {
    id: 'xrdegen',
    label: 'XRDegen',
    componentOrPackage: XRDEGEN_COMPONENT,
    estimatedCostUnits: 4_000_000,
  },
  {
    id: 'warpie-dropverse',
    label: 'Warpie Dropverse',
    componentOrPackage: WARPIE_COMPONENT,
    estimatedCostUnits: 14_000_000,
  },
  {
    id: 'fly-market',
    label: 'Fly Market',
    componentOrPackage: FLY_MARKET_COMPONENT,
    estimatedCostUnits: 7_000_000,
  },
  {
    id: 'lemonex',
    label: 'Lemonex',
    componentOrPackage: LEMONEX_COMPONENT,
    estimatedCostUnits: 10_000_000,
  },
];

export const RECOVERY_MARKETS: RecoveryMarketInfo[] = RECOVERY_MARKET_REGISTRY.map(
  ({ id, label, componentOrPackage }) => ({ id, label, componentOrPackage }),
);

export const ALL_RECOVERY_MARKET_IDS: readonly RecoveryMarketId[] = RECOVERY_MARKET_REGISTRY.map((m) => m.id);

const MAX_WARPIE_NFTS_PER_ITEM = 50;
const MAX_LEMONEX_NFTS_PER_ITEM = 25;
const BASE_TX_COST = 4_000_000;
const BATCH_COST_BUDGET = 70_000_000;
export const MAX_COST_UNITS = 85_000_000;

const MARKET_COST_ESTIMATE: Record<RecoveryMarketId, number> = Object.fromEntries(
  RECOVERY_MARKET_REGISTRY.map((m) => [m.id, m.estimatedCostUnits]),
) as Record<RecoveryMarketId, number>;

const MARKET_LABEL: Record<RecoveryMarketId, string> = Object.fromEntries(
  RECOVERY_MARKET_REGISTRY.map((m) => [m.id, m.label]),
) as Record<RecoveryMarketId, string>;

export interface RadlandIndex {
  stateVersion: number;
  nextProposalNdx: number;
  cards: Record<string, number[]>;
}

export interface RecoveryItem {
  key: string;
  market: RecoveryMarketId;
  marketLabel: string;
  resource: string;
  ids: string[];
  fungibleAmount?: string;
  xrdEarnings?: string;
  recipientAccount: string;
  groupKey?: string;
  proofLines: string[];
  sharedCallLines?: string[];
  lines: string[];
  returnsToWorktop: boolean;
}

export interface RecoveryCollectionMeta {
  resource: string;
  name: string;
  iconUrl?: string;
}

export interface RecoveryNftPreview {
  id: string;
  name?: string;
  imageUrl?: string;
}

export interface RecoveryScanResult {
  account: string;
  network: RecoveryNetwork;
  items: RecoveryItem[];
  collections: Record<string, RecoveryCollectionMeta>;
  marketErrors: Partial<Record<RecoveryMarketId, string>>;
  totalNfts: number;
  totalXrdEarnings: string;
}

export interface RecoveryBatch extends BatchItem {
  items: RecoveryItem[];
  nftCount: number;
  xrdEarnings: string;
  previewCostUnits?: number;
  previewFeeXrd?: number;
}

export interface VerifiedRecoveryResult {
  batches: RecoveryBatch[];
  skipped: Array<{ item: RecoveryItem; error: string }>;
}

/* ─── Gateway / SBOR helpers ──────────────────────────────────────────────── */

interface SborField {
  field_name?: string;
  kind?: string;
  value?: unknown;
  variant_name?: string;
  fields?: SborField[];
  entries?: Array<{ key?: SborField; value?: SborField }>;
  elements?: SborField[];
}

function fieldsByName(fields: SborField[] | undefined): Record<string, SborField> {
  const map: Record<string, SborField> = {};
  for (const field of fields ?? []) {
    if (field.field_name) map[field.field_name] = field;
  }
  return map;
}

function chunkArray<T>(arr: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) {
    out.push(arr.slice(i, i + size));
  }
  return out;
}

const TEN_18 = 10n ** 18n;

export function parseAttos(value: string): bigint {
  const clean = value.trim();
  if (!clean) return 0n;
  const neg = clean.startsWith('-');
  const unsigned = neg ? clean.slice(1) : clean;
  const [wholeRaw = '0', fracRaw = ''] = unsigned.split('.');
  const whole = BigInt(wholeRaw || '0');
  const frac = BigInt(fracRaw.padEnd(18, '0').slice(0, 18));
  const attos = whole * TEN_18 + frac;
  return neg ? -attos : attos;
}

export function formatAttos(attos: bigint): string {
  if (attos <= 0n) return '0';
  const whole = attos / TEN_18;
  const frac = (attos % TEN_18).toString().padStart(18, '0').replace(/0+$/, '');
  return frac ? `${whole}.${frac}` : String(whole);
}

export function sumXrdDecimals(values: Array<string | undefined>): string {
  let total = 0n;
  for (const val of values) {
    if (!val) continue;
    try {
      total += parseAttos(val);
    } catch {
      // Ignore malformed decimals
    }
  }
  return total > 0n ? formatAttos(total) : '0';
}

interface EntityDetailsItem {
  address: string;
  metadata?: {
    items?: Array<{ key?: string; value?: { typed?: { value?: unknown } } }>;
  };
  details?: {
    type?: string;
    package_address?: string;
    blueprint_name?: string;
    state?: { fields?: SborField[] };
    balance?: {
      amount?: string;
      items?: string[];
      next_cursor?: string | null;
    };
  };
}

async function fetchEntityDetailsBatch(
  post: GatewayPost,
  addresses: string[],
  includeNfids = false,
): Promise<EntityDetailsItem[]> {
  if (addresses.length === 0) return [];
  const items: EntityDetailsItem[] = [];
  for (const chunk of chunkArray(addresses, 20)) {
    const res = await post<{ items?: EntityDetailsItem[] }>('/state/entity/details', {
      addresses: chunk,
      ...(includeNfids ? { opt_ins: { non_fungible_include_nfids: true } } : {}),
    });
    items.push(...(res.items ?? []));
  }
  return items;
}

async function fetchKvsDataBatch(
  post: GatewayPost,
  kvsAddress: string,
  keys: Array<Record<string, unknown>>,
): Promise<Array<{ key?: { programmatic_json?: SborField }; value?: { programmatic_json?: SborField } }>> {
  if (keys.length === 0) return [];
  const entries: Array<{ key?: { programmatic_json?: SborField }; value?: { programmatic_json?: SborField } }> = [];
  for (const chunk of chunkArray(keys, 100)) {
    const res = await post<{
      entries?: Array<{ key?: { programmatic_json?: SborField }; value?: { programmatic_json?: SborField } }>;
    }>('/state/key-value-store/data', {
      key_value_store_address: kvsAddress,
      keys: chunk.map((key_json) => ({ key_json })),
    });
    entries.push(...(res.entries ?? []));
  }
  return entries;
}

async function fetchKvsAllKeys(
  post: GatewayPost,
  kvsAddress: string,
): Promise<SborField[]> {
  const keys: SborField[] = [];
  let stateVersion: number | undefined;
  let cursor: string | undefined;

  do {
    const res = await post<{
      ledger_state?: { state_version?: number };
      next_cursor?: string | null;
      items?: Array<{ key?: { programmatic_json?: SborField } }>;
    }>('/state/key-value-store/keys', {
      key_value_store_address: kvsAddress,
      limit_per_page: 100,
      ...(stateVersion !== undefined && cursor
        ? { at_ledger_state: { state_version: stateVersion }, cursor }
        : {}),
    });
    stateVersion = res.ledger_state?.state_version ?? stateVersion;
    cursor = res.next_cursor ?? undefined;
    for (const item of res.items ?? []) {
      if (item.key?.programmatic_json) keys.push(item.key.programmatic_json);
    }
  } while (cursor);

  return keys;
}

async function fetchKvsAllEntries(
  post: GatewayPost,
  kvsAddress: string,
): Promise<Array<{ key?: { programmatic_json?: SborField }; value?: { programmatic_json?: SborField } }>> {
  const keys = await fetchKvsAllKeys(post, kvsAddress);
  if (keys.length === 0) return [];
  return fetchKvsDataBatch(post, kvsAddress, keys as Array<Record<string, unknown>>);
}

async function fetchVaultNftIds(
  post: GatewayPost,
  componentAddress: string,
  resourceAddress: string,
  vaultAddress: string,
): Promise<string[]> {
  const res = await post<{
    ledger_state?: { state_version?: number };
    items?: EntityDetailsItem[];
  }>('/state/entity/details', {
    addresses: [vaultAddress],
    opt_ins: { non_fungible_include_nfids: true },
  });

  const stateVersion = res.ledger_state?.state_version;
  const balance = res.items?.[0]?.details?.balance;
  const ids = [...(balance?.items ?? [])];
  let cursor = balance?.next_cursor ?? null;

  while (cursor) {
    const page = await post<{ items?: string[]; next_cursor?: string | null }>(
      '/state/entity/page/non-fungible-vault/ids',
      {
        address: componentAddress,
        resource_address: resourceAddress,
        vault_address: vaultAddress,
        cursor,
        ...(stateVersion ? { at_ledger_state: { state_version: stateVersion } } : {}),
      },
    );
    ids.push(...(page.items ?? []));
    cursor = page.next_cursor ?? null;
  }

  return ids;
}

export interface AccountNftCollection {
  resourceAddress: string;
  ids: string[];
}

interface AccountVaultPageItem {
  resource_address?: string;
  vaults?: {
    items?: Array<{
      vault_address?: string;
      items?: string[];
      next_cursor?: string | null;
    }>;
  };
}

/**
 * Fetches every non-fungible resource and ALL local IDs held by `account`,
 * paginating both `/state/entity/page/non-fungibles/` and per-vault
 * `/state/entity/page/non-fungible-vault/ids` at the same ledger state version.
 */
export async function fetchAccountNonFungibles(
  post: GatewayPost,
  account: string,
): Promise<AccountNftCollection[]> {
  const res = await post<{
    ledger_state?: { state_version?: number };
    items?: Array<{
      non_fungible_resources?: {
        items?: AccountVaultPageItem[];
        next_cursor?: string | null;
      };
    }>;
  }>('/state/entity/details', {
    addresses: [account],
    aggregation_level: 'Vault',
    opt_ins: { non_fungible_include_nfids: true },
  });

  const stateVersion = res.ledger_state?.state_version;
  const section = res.items?.[0]?.non_fungible_resources;
  const allItems: AccountVaultPageItem[] = [...(section?.items ?? [])];
  let cursor = section?.next_cursor ?? null;

  while (cursor) {
    const page = await post<{
      items?: AccountVaultPageItem[];
      next_cursor?: string | null;
    }>('/state/entity/page/non-fungibles/', {
      address: account,
      aggregation_level: 'Vault',
      cursor,
      opt_ins: { non_fungible_include_nfids: true },
      ...(stateVersion ? { at_ledger_state: { state_version: stateVersion } } : {}),
    });
    allItems.push(...(page.items ?? []));
    cursor = page.next_cursor ?? null;
  }

  const out: AccountNftCollection[] = [];
  for (const item of allItems) {
    const resourceAddress = item.resource_address;
    if (!resourceAddress) continue;

    const ids: string[] = [];
    for (const vault of item.vaults?.items ?? []) {
      ids.push(...(vault.items ?? []));
      let vaultCursor = vault.next_cursor ?? null;
      while (vaultCursor && vault.vault_address) {
        const vaultPage = await post<{ items?: string[]; next_cursor?: string | null }>(
          '/state/entity/page/non-fungible-vault/ids',
          {
            address: account,
            resource_address: resourceAddress,
            vault_address: vault.vault_address,
            cursor: vaultCursor,
            ...(stateVersion ? { at_ledger_state: { state_version: stateVersion } } : {}),
          },
        );
        ids.push(...(vaultPage.items ?? []));
        vaultCursor = vaultPage.next_cursor ?? null;
      }
    }

    if (ids.length > 0) {
      out.push({ resourceAddress, ids: Array.from(new Set(ids)) });
    }
  }

  return out;
}

/* ─── Market Scanners ─────────────────────────────────────────────────────── */

export async function scanTrovePro(
  post: GatewayPost,
  account: string,
  heldKeyIds: string[],
  keyResource = TROVE_PRO_KEY_RESOURCE,
): Promise<RecoveryItem[]> {
  if (heldKeyIds.length === 0) return [];

  const hubToKeyId = new Map<string, string>();
  for (const chunk of chunkArray(heldKeyIds, 100)) {
    const res = await post<{
      non_fungible_ids?: Array<{
        non_fungible_id?: string;
        data?: { programmatic_json?: SborField };
      }>;
    }>('/state/non-fungible/data', {
      resource_address: keyResource,
      non_fungible_ids: chunk,
    });

    for (const nft of res.non_fungible_ids ?? []) {
      if (!nft.non_fungible_id) continue;
      const hubField = fieldsByName(nft.data?.programmatic_json?.fields).hub;
      if (hubField?.variant_name === 'Some') {
        const hubAddress = String(hubField.fields?.[0]?.value ?? '');
        if (hubAddress.startsWith('component_')) {
          hubToKeyId.set(hubAddress, nft.non_fungible_id);
        }
      }
    }
  }

  if (hubToKeyId.size === 0) return [];

  const items: RecoveryItem[] = [];
  const hubDetails = await fetchEntityDetailsBatch(post, [...hubToKeyId.keys()], false);

  for (const hub of hubDetails) {
    if (hub.details?.blueprint_name && hub.details.blueprint_name !== 'OpenTrader') continue;
    const stateFields = fieldsByName(hub.details?.state?.fields);
    const listingsKvs = String(stateFields.listings?.value ?? '');
    const myAccount = String(stateFields.my_account?.value ?? '') || account;
    const keyId = hubToKeyId.get(hub.address);
    if (!listingsKvs || !keyId) continue;

    const listingKeys = await fetchKvsAllKeys(post, listingsKvs);
    for (const keyJson of listingKeys) {
      const [resource, localId] = (keyJson.fields ?? []).map((f) => String(f.value ?? ''));
      if (!resource || !localId) continue;

      items.push({
        key: `trove-pro:${hub.address}:${resource}:${localId}`,
        market: 'trove-pro',
        marketLabel: MARKET_LABEL['trove-pro'],
        resource,
        ids: [localId],
        recipientAccount: myAccount,
        proofLines: [
          `CALL_METHOD Address("${account}") "create_proof_of_non_fungibles" Address("${keyResource}") Array<NonFungibleLocalId>(NonFungibleLocalId("${keyId}"));`,
        ],
        lines: [
          `CALL_METHOD Address("${hub.address}") "cancel_royal_listing" NonFungibleGlobalId("${resource}:${localId}");`,
        ],
        returnsToWorktop: false,
      });
    }
  }

  return items;
}

/**
 * Dynamic OpenTrader (Outpost) key discovery for Stokenet, where the key NFT
 * resource address differs from Mainnet. Inspects up to 200 held NFTs (preferring
 * small-balance key collections first) for a `hub: Option<ComponentAddress>` field.
 */
export async function scanTroveProDynamic(
  post: GatewayPost,
  account: string,
  accountNfts: AccountNftCollection[],
): Promise<RecoveryItem[]> {
  const candidates = [...accountNfts].sort((a, b) => a.ids.length - b.ids.length);
  const discoveredByResource = new Map<string, string[]>();
  let inspected = 0;

  for (const col of candidates) {
    if (inspected >= 200) break;
    const slice = col.ids.slice(0, Math.min(100, 200 - inspected));
    inspected += slice.length;
    if (slice.length === 0) continue;

    const res = await post<{
      non_fungible_ids?: Array<{
        non_fungible_id?: string;
        data?: { programmatic_json?: SborField };
      }>;
    }>('/state/non-fungible/data', {
      resource_address: col.resourceAddress,
      non_fungible_ids: slice,
    });

    for (const nft of res.non_fungible_ids ?? []) {
      if (!nft.non_fungible_id) continue;
      const hubField = fieldsByName(nft.data?.programmatic_json?.fields).hub;
      if (hubField?.variant_name === 'Some') {
        const hubAddress = String(hubField.fields?.[0]?.value ?? '');
        if (hubAddress.startsWith('component_')) {
          const list = discoveredByResource.get(col.resourceAddress) ?? [];
          list.push(nft.non_fungible_id);
          discoveredByResource.set(col.resourceAddress, list);
        }
      }
    }
  }

  const allItems: RecoveryItem[] = [];
  for (const [keyRes, keyIds] of discoveredByResource) {
    const found = await scanTrovePro(post, account, keyIds, keyRes);
    allItems.push(...found);
  }
  return allItems;
}

interface BarterCancelCandidate {
  component: string;
  keyResource: string;
  role: 'creator' | 'partner';
}

export async function scanTroveMarketplace(
  post: GatewayPost,
  account: string,
  creatorKeyResources: string[],
  requireMainnetPackage = true,
  partnerKeyResources: string[] = [],
): Promise<RecoveryItem[]> {
  const roleLookups: Array<{ keyResource: string; role: 'creator' | 'partner' }> = [
    ...creatorKeyResources.map((keyResource) => ({ keyResource, role: 'creator' as const })),
    ...partnerKeyResources.map((keyResource) => ({ keyResource, role: 'partner' as const })),
  ];
  if (roleLookups.length === 0) return [];

  const candidateByKey = new Map<string, BarterCancelCandidate>();
  await Promise.all(
    roleLookups.map(async ({ keyResource, role }) => {
      const stream = await post<{
        items?: Array<{ affected_global_entities?: string[] }>;
      }>('/stream/transactions', {
        affected_global_entities_filter: [keyResource],
        order: 'Asc',
        limit_per_page: 1,
        opt_ins: { affected_global_entities: true },
      });
      const affected = stream.items?.[0]?.affected_global_entities ?? [];
      for (const addr of affected) {
        const mapKey = `${role}:${addr}`;
        if (addr.startsWith('component_') && !candidateByKey.has(mapKey)) {
          candidateByKey.set(mapKey, { component: addr, keyResource, role });
        }
      }
    }),
  );

  if (candidateByKey.size === 0) return [];

  const uniqueComponents = [...new Set([...candidateByKey.values()].map((c) => c.component))];
  const components = await fetchEntityDetailsBatch(post, uniqueComponents, false);
  const compByAddress = new Map(components.map((c) => [c.address, c]));

  const vaultsToRead: Array<{
    component: string;
    keyResource: string;
    role: 'creator' | 'partner';
    resource: string;
    vault: string;
  }> = [];

  for (const cand of candidateByKey.values()) {
    const comp = compByAddress.get(cand.component);
    if (!comp) continue;
    const pkg = comp.details?.package_address ?? '';
    const packageOk = !requireMainnetPackage || TROVE_BARTER_PACKAGES.has(pkg);
    if (!packageOk || comp.details?.blueprint_name !== 'Barter') {
      continue;
    }
    const vaultMapField = cand.role === 'creator' ? 'creator_vaults' : 'partner_vaults';
    const vaultsField = fieldsByName(comp.details?.state?.fields)[vaultMapField];
    for (const entry of vaultsField?.entries ?? []) {
      const resource = String(entry.key?.value ?? '');
      const vault = String(entry.value?.value ?? '');
      if (resource && vault) {
        vaultsToRead.push({
          component: comp.address,
          keyResource: cand.keyResource,
          role: cand.role,
          resource,
          vault,
        });
      }
    }
  }

  if (vaultsToRead.length === 0) return [];

  const vaultDetails = await fetchEntityDetailsBatch(
    post,
    vaultsToRead.map((v) => v.vault),
    true,
  );
  const vaultMap = new Map(vaultDetails.map((v) => [v.address, v.details?.balance]));

  const items: RecoveryItem[] = [];
  for (const v of vaultsToRead) {
    const balance = vaultMap.get(v.vault);
    const nftIds = balance?.items ?? [];
    const fungibleAmt = balance?.amount ?? '0';
    const hasNfts = nftIds.length > 0;
    const hasFungible = !hasNfts && Number(fungibleAmt) > 0;
    if (!hasNfts && !hasFungible) continue;

    const keyId = v.role === 'creator' ? TROVE_CREATOR_KEY_ID : TROVE_PARTNER_KEY_ID;
    const cancelMethod = v.role === 'creator' ? 'creator_cancel' : 'partner_cancel';
    const keyPrefix = v.role === 'creator' ? 'barter' : 'barter-partner';

    items.push({
      key: `${keyPrefix}:${v.component}:${v.resource}`,
      market: 'trove-marketplace',
      marketLabel: MARKET_LABEL['trove-marketplace'],
      resource: v.resource,
      ids: nftIds,
      ...(hasFungible ? { fungibleAmount: String(fungibleAmt) } : {}),
      recipientAccount: account,
      groupKey: `${keyPrefix}:${v.component}`,
      proofLines: [
        `CALL_METHOD Address("${account}") "create_proof_of_non_fungibles" Address("${v.keyResource}") Array<NonFungibleLocalId>(NonFungibleLocalId("${keyId}"));`,
      ],
      sharedCallLines: [`CALL_METHOD Address("${v.component}") "${cancelMethod}";`],
      lines: [],
      returnsToWorktop: true,
    });
  }

  return items;
}

export async function scanRadLand(
  post: GatewayPost,
  account: string,
  heldCardIds: string[],
  radlandIndexLoader?: () => Promise<RadlandIndex>,
): Promise<RecoveryItem[]> {
  if (heldCardIds.length === 0) return [];

  const index = radlandIndexLoader
    ? await radlandIndexLoader()
    : await import('../data/radland-index.json').then((m) => m.default as RadlandIndex);

  const candidateIds = new Set<number>();
  for (const cardId of heldCardIds) {
    for (const id of index.cards[cardId] ?? []) {
      candidateIds.add(id);
    }
  }

  // Also check live `next_proposal_ndx` for any proposals created after the snapshot.
  const compDetails = await fetchEntityDetailsBatch(post, [RADLAND_COMPONENT], false);
  const nextNdxRaw = fieldsByName(compDetails[0]?.details?.state?.fields).next_proposal_ndx?.value;
  const liveNextNdx = Number(nextNdxRaw ?? 0);
  if (Number.isFinite(liveNextNdx) && liveNextNdx > index.nextProposalNdx) {
    for (let id = index.nextProposalNdx; id < liveNextNdx; id++) {
      candidateIds.add(id);
    }
  }

  if (candidateIds.size === 0) return [];

  const heldSet = new Set(heldCardIds);
  const proposalEntries = await fetchKvsDataBatch(
    post,
    RADLAND_PROPOSALS_KVS,
    [...candidateIds].map((id) => ({ kind: 'U128', value: String(id) })),
  );

  const offerings: Array<{ proposalId: string; card: string; resource: string; vault: string }> = [];
  for (const entry of proposalEntries) {
    const fields = fieldsByName(entry.value?.programmatic_json?.fields);
    if (fields.valid?.value !== true) continue;
    const card = String(fields.owner?.fields?.[1]?.value ?? '');
    if (!heldSet.has(card)) continue;
    const proposalId = String(fields.uuid?.value ?? entry.key?.programmatic_json?.value ?? '');
    if (!proposalId) continue;

    for (const off of fields.offering?.entries ?? []) {
      const resource = String(off.key?.value ?? '');
      const vault = String(off.value?.value ?? '');
      if (resource && vault) {
        offerings.push({ proposalId, card, resource, vault });
      }
    }
  }

  if (offerings.length === 0) return [];

  const vaultDetails = await fetchEntityDetailsBatch(
    post,
    offerings.map((o) => o.vault),
    true,
  );
  const vaultMap = new Map(vaultDetails.map((v) => [v.address, v.details?.balance]));

  const items: RecoveryItem[] = [];
  for (const off of offerings) {
    const balance = vaultMap.get(off.vault);
    const nftIds = balance?.items ?? [];
    const fungibleAmt = balance?.amount ?? '0';
    const hasNfts = nftIds.length > 0;
    const hasFungible = !hasNfts && Number(fungibleAmt) > 0;
    if (!hasNfts && !hasFungible) continue;

    items.push({
      key: `radland:${off.proposalId}:${off.resource}`,
      market: 'radland',
      marketLabel: MARKET_LABEL.radland,
      resource: off.resource,
      ids: nftIds,
      ...(hasFungible ? { fungibleAmount: String(fungibleAmt) } : {}),
      recipientAccount: account,
      groupKey: `radland:${off.proposalId}`,
      proofLines: [
        `CALL_METHOD Address("${account}") "create_proof_of_non_fungibles" Address("${RADLAND_CARD_RESOURCE}") Array<NonFungibleLocalId>(NonFungibleLocalId("${off.card}"));`,
      ],
      sharedCallLines: [
        `CREATE_PROOF_FROM_AUTH_ZONE_OF_NON_FUNGIBLES Address("${RADLAND_CARD_RESOURCE}") Array<NonFungibleLocalId>(NonFungibleLocalId("${off.card}")) Proof("rl_${off.proposalId}");`,
        `CALL_METHOD Address("${RADLAND_COMPONENT}") "rescind_proposal" Proof("rl_${off.proposalId}") ${off.proposalId}u128;`,
      ],
      lines: [],
      returnsToWorktop: true,
    });
  }

  return items;
}

export async function scanXRDegen(
  post: GatewayPost,
  account: string,
  heldKeyIds: string[],
): Promise<RecoveryItem[]> {
  if (heldKeyIds.length === 0) return [];

  const entries = await fetchKvsDataBatch(
    post,
    XRDEGEN_LISTINGS_KVS,
    heldKeyIds.map((id) => ({ kind: 'String', value: id.replaceAll('#', '') })),
  );

  const items: RecoveryItem[] = [];
  for (const entry of entries) {
    const fields = fieldsByName(entry.value?.programmatic_json?.fields);
    if (fields.status?.variant_name !== 'Created') continue;
    const rawKey = String(entry.key?.programmatic_json?.value ?? '');
    const collection = String(fields.collection_address?.value ?? '');
    const tokenId = String(fields.token_id?.value ?? '');
    if (!rawKey || !collection || !tokenId) continue;

    const keyId = `#${rawKey}#`;
    items.push({
      key: `xrdegen:${keyId}`,
      market: 'xrdegen',
      marketLabel: MARKET_LABEL.xrdegen,
      resource: collection,
      ids: [tokenId],
      recipientAccount: account,
      proofLines: [],
      lines: [
        `CALL_METHOD Address("${account}") "withdraw_non_fungibles" Address("${XRDEGEN_KEY_RESOURCE}") Array<NonFungibleLocalId>(NonFungibleLocalId("${keyId}"));`,
        `TAKE_NON_FUNGIBLES_FROM_WORKTOP Address("${XRDEGEN_KEY_RESOURCE}") Array<NonFungibleLocalId>(NonFungibleLocalId("${keyId}")) Bucket("$");`,
        `CALL_METHOD Address("${XRDEGEN_COMPONENT}") "cancel_listing" Bucket("$");`,
      ],
      returnsToWorktop: true,
    });
  }

  return items;
}

interface PreviewReceiptOutput {
  receipt?: {
    status?: string;
    error_message?: string | null;
    fee_summary?: Record<string, string>;
    output?: Array<{ programmatic_json?: { value?: unknown } }>;
  };
}

const FEE_SUMMARY_FIELDS = [
  'xrd_total_execution_cost',
  'xrd_total_finalization_cost',
  'xrd_total_royalty_cost',
  'xrd_total_storage_cost',
  'xrd_total_tipping_cost',
];

async function previewManifest(post: GatewayPost, manifest: string): Promise<PreviewReceiptOutput['receipt']> {
  const status = await post<{ ledger_state?: { epoch?: number } }>('/status/gateway-status', {});
  const epoch = status.ledger_state?.epoch ?? 0;
  const res = await post<PreviewReceiptOutput>('/transaction/preview', {
    manifest,
    start_epoch_inclusive: epoch,
    end_epoch_exclusive: epoch + 10,
    tip_percentage: 0,
    nonce: Math.floor(Math.random() * 2 ** 32),
    signer_public_keys: [],
    flags: {
      use_free_credit: true,
      assume_all_signature_proofs: true,
      skip_epoch_check: true,
    },
  });
  return res.receipt;
}

export async function scanWarpieDropverse(
  post: GatewayPost,
  account: string,
): Promise<RecoveryItem[]> {
  const dropEntries = await fetchKvsAllEntries(post, WARPIE_DROPS_KVS);
  if (dropEntries.length === 0) return [];
  const drops = dropEntries
    .map((entry) => {
      const fields = fieldsByName(entry.value?.programmatic_json?.fields);
      return {
        id: String(entry.key?.programmatic_json?.value ?? ''),
        resource: String(fields.nft_resource?.value ?? ''),
        owner: String(fields.owner_account?.value ?? ''),
        badge: String(fields.owner_badge?.value ?? ''),
        vault: String(fields.nft_vault?.value ?? ''),
      };
    })
    .filter((d) => d.id && d.resource && d.owner);

  const items: RecoveryItem[] = [];
  const ownedDrops = drops.filter((d) => d.owner === account);

  const dropArgs = (d: { id: string; resource: string; owner: string }) =>
    `"${d.id}" Address("${d.resource}") Address("${d.owner}")`;

  const badgeProof = (badge: string, callPrefix: string) => ({
    proofLines: [`CALL_METHOD Address("${account}") "create_proof_of_amount" Address("${badge}") Decimal("1");`],
    lines: [
      `CREATE_PROOF_FROM_AUTH_ZONE_OF_AMOUNT Address("${badge}") Decimal("1") Proof("$");`,
      `${callPrefix} Proof("$");`,
    ],
  });

  // 1. Owned drops: remaining NFTs in vault
  for (const drop of ownedDrops) {
    if (!drop.vault || !drop.badge) continue;
    const vaultIds = await fetchVaultNftIds(post, WARPIE_COMPONENT, drop.resource, drop.vault);
    chunkArray(vaultIds, MAX_WARPIE_NFTS_PER_ITEM).forEach((chunk, idx) => {
      const idsExpr = chunk.map((id) => `NonFungibleLocalId("${id}")`).join(', ');
      items.push({
        key: `warpie:${drop.id}:nfts:${idx}`,
        market: 'warpie-dropverse',
        marketLabel: MARKET_LABEL['warpie-dropverse'],
        resource: drop.resource,
        ids: chunk,
        recipientAccount: account,
        ...badgeProof(
          drop.badge,
          `CALL_METHOD Address("${WARPIE_COMPONENT}") "withdraw_nfts" ${dropArgs(drop)} Array<NonFungibleLocalId>(${idsExpr})`,
        ),
        returnsToWorktop: true,
      });
    });
  }

  // 2. Owned drops: withdrawable XRD earnings (checked in one preview call)
  if (ownedDrops.length > 0) {
    const earningsManifest = ownedDrops
      .map((d) => `CALL_METHOD Address("${WARPIE_COMPONENT}") "available_earnings" ${dropArgs(d)};`)
      .join('\n');
    const receipt = await previewManifest(post, earningsManifest);
    ownedDrops.forEach((drop, idx) => {
      if (!drop.badge) return;
      const amount = String(receipt?.output?.[idx]?.programmatic_json?.value ?? '0');
      if (parseAttos(amount) > 0n) {
        items.push({
          key: `warpie:${drop.id}:earnings`,
          market: 'warpie-dropverse',
          marketLabel: MARKET_LABEL['warpie-dropverse'],
          resource: drop.resource,
          ids: [],
          xrdEarnings: amount,
          recipientAccount: account,
          ...badgeProof(
            drop.badge,
            `CALL_METHOD Address("${WARPIE_COMPONENT}") "withdraw_owner_earnings" ${dropArgs(drop)} Decimal("${amount}")`,
          ),
          returnsToWorktop: true,
        });
      }
    });
  }

  // 3. Buyer unclaimed reserved NFTs across all drops
  const claimKeys = drops.map((d) => ({
    kind: 'Tuple',
    fields: [
      { kind: 'Reference', value: account },
      { kind: 'String', value: d.id },
    ],
  }));
  const claimEntries = await fetchKvsDataBatch(post, WARPIE_CLAIMS_KVS, claimKeys);
  for (const entry of claimEntries) {
    const dropId = String(entry.key?.programmatic_json?.fields?.[1]?.value ?? '');
    const drop = drops.find((d) => d.id === dropId);
    if (!drop) continue;
    const fields = fieldsByName(entry.value?.programmatic_json?.fields);
    const reservedIds = (fields.reserved_ids?.elements ?? [])
      .map((el) => String(el.value ?? ''))
      .filter(Boolean);
    if (reservedIds.length === 0) continue;

    items.push({
      key: `warpie:${drop.id}:claim`,
      market: 'warpie-dropverse',
      marketLabel: MARKET_LABEL['warpie-dropverse'],
      resource: drop.resource,
      ids: reservedIds,
      recipientAccount: account,
      proofLines: [],
      lines: [
        `CALL_METHOD Address("${WARPIE_COMPONENT}") "claim" ${dropArgs(drop)} Address("${account}");`,
      ],
      returnsToWorktop: true,
    });
  }

  return items;
}

export async function scanFlyMarket(
  post: GatewayPost,
  account: string,
): Promise<RecoveryItem[]> {
  const [listingEntries, bundleEntries] = await Promise.all([
    fetchKvsAllEntries(post, FLY_MARKET_LISTINGS_KVS),
    fetchKvsAllEntries(post, FLY_MARKET_BUNDLES_KVS),
  ]);

  const items: RecoveryItem[] = [];

  for (const entry of listingEntries) {
    const fields = fieldsByName(entry.value?.programmatic_json?.fields);
    if (String(fields.seller?.value ?? '') !== account) continue;
    const listingId = String(entry.key?.programmatic_json?.value ?? '');
    const resource = String(fields.resource?.value ?? '');
    const localId = String(fields.local_id?.value ?? '');
    if (!listingId || !resource || !localId) continue;

    items.push({
      key: `fly-market:listing:${listingId}`,
      market: 'fly-market',
      marketLabel: MARKET_LABEL['fly-market'],
      resource,
      ids: [localId],
      recipientAccount: account,
      proofLines: [],
      lines: [
        `CALL_METHOD Address("${FLY_MARKET_COMPONENT}") "cancel" ${listingId}u64 Address("${account}");`,
      ],
      returnsToWorktop: true,
    });
  }

  for (const entry of bundleEntries) {
    const fields = fieldsByName(entry.value?.programmatic_json?.fields);
    if (String(fields.seller?.value ?? '') !== account) continue;
    const bundleId = String(entry.key?.programmatic_json?.value ?? '');
    if (!bundleId) continue;

    // Group bundled NFTs by resource so each resource appears clearly in the UI
    // while sharing a single `cancel_bundle` call via `groupKey`.
    const byResource = new Map<string, string[]>();
    const rawItems = fields.items?.elements ?? fields.nfts?.elements ?? [];
    for (const el of rawItems) {
      const elFields = fieldsByName(el.fields);
      const res = String(elFields.resource?.value ?? elFields.resource_address?.value ?? el.fields?.[0]?.value ?? '');
      const lid = String(elFields.local_id?.value ?? el.fields?.[1]?.value ?? '');
      if (res && lid) {
        const list = byResource.get(res) ?? [];
        list.push(lid);
        byResource.set(res, list);
      }
    }

    for (const [resource, ids] of byResource) {
      items.push({
        key: `fly-market:bundle:${bundleId}:${resource}`,
        market: 'fly-market',
        marketLabel: MARKET_LABEL['fly-market'],
        resource,
        ids,
        recipientAccount: account,
        groupKey: `fly-market:bundle:${bundleId}`,
        proofLines: [],
        sharedCallLines: [
          `CALL_METHOD Address("${FLY_MARKET_COMPONENT}") "cancel_bundle" ${bundleId}u64 Address("${account}");`,
        ],
        lines: [],
        returnsToWorktop: true,
      });
    }
  }

  return items;
}

export async function scanLemonex(
  post: GatewayPost,
  account: string,
): Promise<RecoveryItem[]> {
  const entries = await fetchKvsAllEntries(post, LEMONEX_LISTINGS_KVS);
  if (entries.length === 0) return [];

  const idsByResource = new Map<string, string[]>();
  for (const entry of entries) {
    const fields = fieldsByName(entry.value?.programmatic_json?.fields);
    if (String(fields.seller?.value ?? '') !== account) continue;
    const keyFields = fieldsByName(entry.key?.programmatic_json?.fields);
    const resource = String(
      keyFields.resource_address?.value ?? entry.key?.programmatic_json?.fields?.[0]?.value ?? '',
    );
    const localId = String(
      keyFields.local_id?.value ?? entry.key?.programmatic_json?.fields?.[1]?.value ?? '',
    );
    if (!resource || !localId) continue;

    const list = idsByResource.get(resource) ?? [];
    list.push(localId);
    idsByResource.set(resource, list);
  }

  const items: RecoveryItem[] = [];
  for (const [resource, ids] of idsByResource) {
    chunkArray(ids, MAX_LEMONEX_NFTS_PER_ITEM).forEach((chunk, idx) => {
      const globalIdsExpr = chunk
        .map((id) => `NonFungibleGlobalId("${resource}:${id}")`)
        .join(', ');
      items.push({
        key: `lemonex:${resource}:${idx}`,
        market: 'lemonex',
        marketLabel: MARKET_LABEL.lemonex,
        resource,
        ids: chunk,
        recipientAccount: account,
        proofLines: [],
        lines: [
          `CALL_METHOD Address("${LEMONEX_COMPONENT}") "delist" Address("${account}") Array<Tuple>(${globalIdsExpr});`,
        ],
        returnsToWorktop: true,
      });
    });
  }

  return items;
}

/* ─── Unified Scan & Metadata ─────────────────────────────────────────────── */

function getMetaString(item: EntityDetailsItem, key: string): string {
  const val = item.metadata?.items?.find((m) => m.key === key)?.value?.typed?.value;
  return typeof val === 'string' ? val.trim() : '';
}

export async function scanRecoverableAssets(
  post: GatewayPost,
  account: string,
  options: {
    network?: RecoveryNetwork;
    markets?: RecoveryMarketId[];
    radlandIndexLoader?: () => Promise<RadlandIndex>;
  } = {},
): Promise<RecoveryScanResult> {
  const detected = detectRecoveryNetwork(account);
  if (!detected) {
    throw new Error('Enter a valid Radix account address (account_rdx1… for Mainnet or account_tdx_2_1… for Stokenet).');
  }
  if (options.network && options.network !== detected) {
    throw new Error(`Account ${account} belongs to ${detected}, not ${options.network}.`);
  }
  const network = options.network ?? detected;

  const enabled = new Set<RecoveryMarketId>(
    options.markets && options.markets.length > 0
      ? options.markets
      : ALL_RECOVERY_MARKET_IDS,
  );

  const accountNfts = await fetchAccountNonFungibles(post, account);
  const idsByResource = new Map(accountNfts.map((c) => [c.resourceAddress, c.ids]));

  const creatorKeyResources = accountNfts
    .filter((c) => c.ids.includes(TROVE_CREATOR_KEY_ID))
    .map((c) => c.resourceAddress);
  const partnerKeyResources = accountNfts
    .filter((c) => c.ids.includes(TROVE_PARTNER_KEY_ID))
    .map((c) => c.resourceAddress);

  const tasks: Array<{ market: RecoveryMarketId; run: Promise<RecoveryItem[]> }> = [];
  if (network === 'mainnet') {
    if (enabled.has('trove-pro')) {
      tasks.push({
        market: 'trove-pro',
        run: scanTrovePro(post, account, idsByResource.get(TROVE_PRO_KEY_RESOURCE) ?? []),
      });
    }
    if (enabled.has('trove-marketplace')) {
      tasks.push({
        market: 'trove-marketplace',
        run: scanTroveMarketplace(post, account, creatorKeyResources, true, partnerKeyResources),
      });
    }
    if (enabled.has('radland')) {
      tasks.push({
        market: 'radland',
        run: scanRadLand(post, account, idsByResource.get(RADLAND_CARD_RESOURCE) ?? [], options.radlandIndexLoader),
      });
    }
    if (enabled.has('xrdegen')) {
      tasks.push({
        market: 'xrdegen',
        run: scanXRDegen(post, account, idsByResource.get(XRDEGEN_KEY_RESOURCE) ?? []),
      });
    }
    if (enabled.has('warpie-dropverse')) {
      tasks.push({
        market: 'warpie-dropverse',
        run: scanWarpieDropverse(post, account),
      });
    }
    if (enabled.has('fly-market')) {
      tasks.push({
        market: 'fly-market',
        run: scanFlyMarket(post, account),
      });
    }
    if (enabled.has('lemonex')) {
      tasks.push({
        market: 'lemonex',
        run: scanLemonex(post, account),
      });
    }
  } else {
    // Stokenet: dynamic protocol discovery for OpenTrader (Outpost / Trove Pro) and Barter (Trove Marketplace).
    if (enabled.has('trove-pro')) {
      tasks.push({
        market: 'trove-pro',
        run: scanTroveProDynamic(post, account, accountNfts),
      });
    }
    if (enabled.has('trove-marketplace')) {
      tasks.push({
        market: 'trove-marketplace',
        run: scanTroveMarketplace(post, account, creatorKeyResources, false, partnerKeyResources),
      });
    }
  }

  const settled = await Promise.allSettled(tasks.map((t) => t.run));
  const items: RecoveryItem[] = [];
  const marketErrors: Partial<Record<RecoveryMarketId, string>> = {};

  settled.forEach((result, idx) => {
    const market = tasks[idx].market;
    if (result.status === 'fulfilled') {
      items.push(...result.value);
    } else {
      marketErrors[market] = result.reason instanceof Error ? result.reason.message : String(result.reason);
    }
  });

  const uniqueResources = [...new Set(items.map((it) => it.resource))];
  const collections: Record<string, RecoveryCollectionMeta> = {};
  if (uniqueResources.length > 0) {
    const details = await fetchEntityDetailsBatch(post, uniqueResources, false);
    for (const det of details) {
      collections[det.address] = {
        resource: det.address,
        name: getMetaString(det, 'name') || det.address.slice(0, 18),
        iconUrl: getMetaString(det, 'icon_url') || undefined,
      };
    }
  }

  const totalNfts = items.reduce((sum, it) => sum + it.ids.length, 0);
  const totalXrdEarnings = sumXrdDecimals(items.map((it) => it.xrdEarnings));

  return {
    account,
    network,
    items,
    collections,
    marketErrors,
    totalNfts,
    totalXrdEarnings,
  };
}

export async function fetchRecoveryNftPreviews(
  post: GatewayPost,
  resourceAddress: string,
  ids: string[],
): Promise<RecoveryNftPreview[]> {
  if (ids.length === 0) return [];
  const previews: RecoveryNftPreview[] = [];
  for (const chunk of chunkArray(ids, 100)) {
    const res = await post<{
      non_fungible_ids?: Array<{
        non_fungible_id?: string;
        data?: { programmatic_json?: { fields?: SborField[] } };
      }>;
    }>('/state/non-fungible/data', {
      resource_address: resourceAddress,
      non_fungible_ids: chunk,
    });
    for (const nft of res.non_fungible_ids ?? []) {
      if (!nft.non_fungible_id) continue;
      const fields = nft.data?.programmatic_json?.fields ?? [];
      const name = fields.find((f) => f.field_name === 'name')?.value;
      const imageUrl =
        fields.find((f) => f.field_name === 'key_image_url')?.value ??
        fields.find((f) => f.field_name === 'image_url')?.value;
      previews.push({
        id: nft.non_fungible_id,
        name: typeof name === 'string' && name.trim() ? name.trim() : undefined,
        imageUrl: typeof imageUrl === 'string' && imageUrl.trim() ? imageUrl.trim() : undefined,
      });
    }
  }
  return previews;
}

/* ─── Manifest Building, Batching & Preview Verification ─────────────────── */

/**
 * Builds a single Radix transaction manifest for the given recovery items.
 * Never emits `lock_fee` and never charges any platform fee.
 */
export function buildRecoveryManifest(account: string, items: RecoveryItem[]): string {
  if (!account || items.length === 0) return '';

  const proofSet = new Set<string>();
  const sharedCallSet = new Set<string>();
  for (const item of items) {
    for (const line of item.proofLines) proofSet.add(line);
    for (const line of item.sharedCallLines ?? []) sharedCallSet.add(line);
  }

  const lines: string[] = [...proofSet, ...sharedCallSet];

  items.forEach((item, idx) => {
    for (const line of item.lines) {
      lines.push(line.replaceAll('"$"', `"r${idx}"`));
    }
  });

  if (items.some((item) => item.returnsToWorktop)) {
    lines.push(`CALL_METHOD Address("${account}") "deposit_batch" Expression("ENTIRE_WORKTOP");`);
  }

  return lines.join('\n');
}

function summarizeBatch(account: string, items: RecoveryItem[], extras?: { costUnits?: number; feeXrd?: number }): RecoveryBatch {
  const nftCount = items.reduce((sum, it) => sum + it.ids.length, 0);
  const xrdEarnings = sumXrdDecimals(items.map((it) => it.xrdEarnings));
  return {
    manifest: buildRecoveryManifest(account, items),
    count: nftCount > 0 ? nftCount : items.length,
    items,
    nftCount,
    xrdEarnings,
    ...(extras?.costUnits !== undefined ? { previewCostUnits: extras.costUnits } : {}),
    ...(extras?.feeXrd !== undefined ? { previewFeeXrd: extras.feeXrd } : {}),
  };
}

export function buildRecoveryBatches(account: string, items: RecoveryItem[]): RecoveryBatch[] {
  if (!account || items.length === 0) return [];

  const batches: RecoveryItem[][] = [];
  let current: RecoveryItem[] = [];
  let cost = BASE_TX_COST;

  for (const item of items) {
    const itemCost = MARKET_COST_ESTIMATE[item.market];
    if (current.length > 0 && cost + itemCost > BATCH_COST_BUDGET) {
      batches.push(current);
      current = [];
      cost = BASE_TX_COST;
    }
    current.push(item);
    cost += itemCost;
  }

  if (current.length > 0) batches.push(current);

  return batches.map((batchItems) => summarizeBatch(account, batchItems));
}

/**
 * Previews every batch against Gateway `/transaction/preview`, automatically
 * bisecting any batch that fails or exceeds `MAX_COST_UNITS` (85M), and
 * isolating single failing items so the remaining recoveries stay valid.
 */
export async function verifyAndSplitRecoveryBatches(
  post: GatewayPost,
  account: string,
  items: RecoveryItem[],
): Promise<VerifiedRecoveryResult> {
  const queue = buildRecoveryBatches(account, items).map((b) => b.items);
  const verified: RecoveryBatch[] = [];
  const skipped: Array<{ item: RecoveryItem; error: string }> = [];

  while (queue.length > 0) {
    const group = queue.shift()!;
    const manifest = buildRecoveryManifest(account, group);
    let receipt: PreviewReceiptOutput['receipt'];
    try {
      receipt = await previewManifest(post, manifest);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (group.length > 1) {
        const mid = Math.ceil(group.length / 2);
        queue.unshift(group.slice(0, mid), group.slice(mid));
      } else {
        skipped.push({ item: group[0], error: msg });
      }
      continue;
    }

    const costUnits = Number((receipt as { fee_summary?: { execution_cost_units_consumed?: number } })?.fee_summary?.execution_cost_units_consumed ?? 0);
    const ok = receipt?.status === 'Succeeded' && costUnits <= MAX_COST_UNITS;

    if (!ok) {
      const reason =
        receipt?.status !== 'Succeeded'
          ? (receipt?.error_message || `Preview ${receipt?.status ?? 'Failed'}`)
          : `Execution cost units (${costUnits}) exceeded ${MAX_COST_UNITS}`;

      if (group.length > 1) {
        const mid = Math.ceil(group.length / 2);
        queue.unshift(group.slice(0, mid), group.slice(mid));
      } else {
        skipped.push({ item: group[0], error: reason });
      }
      continue;
    }

    const feeSummary = receipt?.fee_summary ?? {};
    const feeXrd = FEE_SUMMARY_FIELDS.reduce((sum, f) => sum + Number(feeSummary[f] ?? 0), 0);
    verified.push(summarizeBatch(account, group, { costUnits, feeXrd }));
  }

  return { batches: verified, skipped };
}
