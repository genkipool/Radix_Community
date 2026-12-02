/**
 * Pure Radix Name Service (RNS) `.xrd` domain helpers (client & server safe).
 */

import type { GatewayEntityDetails, Network } from '@/features/dashboard/types';

export const RNS_DOMAIN_RESOURCES: Record<Network, string> = {
  mainnet: 'resource_rdx1n2dd0w53zpdlqdz65vpymygj8a60vqnggyuxfpfdldjmy2224x020q',
  stokenet: 'resource_tdx_2_1n2leg5zgd0cw3766mdae43jg8dvp2h4x08rjjcrf3qrta8lhfjt7wq',
};

export function normalizeXrdDomain(raw: string): string {
  return raw.trim().toLowerCase();
}

/**
 * Validates root `.xrd` domains (`kadafi.xrd`) and subdomains (`sub.kadafi.xrd`).
 * Root label must be 2–65 chars, no underscores, alphanumeric + hyphens only.
 */
export function isXrdDomain(raw: string): boolean {
  const value = normalizeXrdDomain(raw);
  if (!value.endsWith('.xrd') || value.includes('_')) return false;
  const labels = value.slice(0, -4).split('.');
  if (labels.length === 0 || labels.length > 4) return false;
  const root = labels[labels.length - 1];
  if (root.length < 2 || root.length > 65) return false;
  return labels.every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label));
}

/**
 * Converts a `.xrd` domain name into its RNS `Bytes` NonFungibleLocalId (`[hex]`):
 * SHA-256(lowercase domain) → first 16 bytes → reversed byte order → lowercase hex.
 */
export async function domainToRnsNftId(domain: string): Promise<string> {
  const normalized = normalizeXrdDomain(domain);
  const data = new TextEncoder().encode(normalized);
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('Web Crypto API is unavailable in this environment.');
  }
  const digest = await subtle.digest('SHA-256', data);
  const truncated = new Uint8Array(digest).slice(0, 16);
  const hex = Array.from(truncated)
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .reverse()
    .join('');
  return `[${hex}]`;
}

const MAX_RNS_NFT_IDS = 5;

/**
 * Extracts RNS domain NFT local IDs held inside an account's `entityData` vaults.
 */
export function extractRnsNftIds(
  entityData: GatewayEntityDetails | null | undefined,
  network: Network,
): string[] {
  const rnsResource = RNS_DOMAIN_RESOURCES[network];
  const items = entityData?.non_fungible_resources?.items;
  if (!rnsResource || !Array.isArray(items)) return [];

  const rnsCollection = items.find((item) => item.resource_address === rnsResource);
  if (!rnsCollection) return [];

  const vaults = (rnsCollection as {
    vaults?: { items?: Array<{ items?: string[]; non_fungible_ids?: { items?: string[] } }> };
  }).vaults?.items;
  if (!Array.isArray(vaults)) return [];

  const seen = new Set<string>();
  for (const vault of vaults) {
    const ids = vault.items ?? vault.non_fungible_ids?.items ?? [];
    for (const id of ids) {
      if (typeof id === 'string' && id) {
        seen.add(id);
        if (seen.size >= MAX_RNS_NFT_IDS) return [...seen];
      }
    }
  }
  return [...seen];
}

interface RnsField {
  field_name?: string;
  kind?: string;
  value?: unknown;
  variant_name?: string;
  fields?: RnsField[];
}

/**
 * Chooses the best display domain from `/state/non-fungible/data` items:
 * 1. Explicit `primary_domain: Some(...)`
 * 2. Domain whose `address` record matches `accountAddress`
 * 3. Root `.xrd` domain over subdomains, then shorter / alphabetical
 */
export function pickPrimaryRnsDomain(
  nftItems: Array<Record<string, unknown>>,
  accountAddress: string,
): string | null {
  if (!Array.isArray(nftItems) || nftItems.length === 0) return null;

  const candidates: Array<{
    domain: string;
    isPrimary: boolean;
    matchesAddress: boolean;
    dotCount: number;
  }> = [];

  for (const item of nftItems) {
    if (item.is_burned) continue;
    const data = item.data as { programmatic_json?: { fields?: RnsField[] } } | undefined;
    const fields = data?.programmatic_json?.fields;
    if (!Array.isArray(fields)) continue;

    const nameField = fields.find((f) => f.field_name === 'name' && typeof f.value === 'string');
    if (!nameField || typeof nameField.value !== 'string') continue;
    const domain = normalizeXrdDomain(nameField.value);
    if (!isXrdDomain(domain)) continue;

    const primaryField = fields.find((f) => f.field_name === 'primary_domain');
    const isPrimary = primaryField?.variant_name === 'Some';

    const addressField = fields.find((f) => f.field_name === 'address');
    const resolvedRef = addressField?.variant_name === 'Some'
      ? addressField.fields?.find((f) => f.kind === 'Reference' && typeof f.value === 'string')?.value
      : undefined;
    const matchesAddress = resolvedRef === accountAddress;

    candidates.push({
      domain,
      isPrimary,
      matchesAddress,
      dotCount: domain.split('.').length,
    });
  }

  if (candidates.length === 0) return null;

  candidates.sort((a, b) => {
    if (a.isPrimary !== b.isPrimary) return a.isPrimary ? -1 : 1;
    if (a.matchesAddress !== b.matchesAddress) return a.matchesAddress ? -1 : 1;
    if (a.dotCount !== b.dotCount) return a.dotCount - b.dotCount;
    if (a.domain.length !== b.domain.length) return a.domain.length - b.domain.length;
    return a.domain.localeCompare(b.domain);
  });

  return candidates[0].domain;
}

/**
 * Formats an account display name together with its resolved `.xrd` domain:
 * - Only domain -> `domain`
 * - Only name -> `name`
 * - Both -> `name - domain` (avoiding duplicates when name already equals domain)
 */
export function formatAccountNameWithDomain(
  name: string | null | undefined,
  domain: string | null | undefined,
): string {
  const cleanName = (name ?? '').trim();
  const cleanDomain = (domain ?? '').trim();
  if (cleanName && cleanDomain) {
    if (cleanName.toLowerCase() === cleanDomain.toLowerCase()) return cleanDomain;
    return `${cleanName} - ${cleanDomain}`;
  }
  return cleanName || cleanDomain;
}
