/**
 * Server-side RNS (`.xrd`) domain resolver using Radix Gateway NFT state endpoints.
 */

import {
  domainToRnsNftId,
  normalizeXrdDomain,
  RNS_DOMAIN_RESOURCES,
} from '@/features/dashboard/utils/rns';
import { withRetry, type Network } from './client';
import { gatewayRestBase } from './validatorList';

export interface RnsResolution {
  domain: string;
  found: boolean;
  address: string | null;
  addresses: string[];
  ownerAddress: string | null;
  recordAddress: string | null;
  nftId: string;
}

interface LocationResponse {
  non_fungible_ids?: Array<{
    non_fungible_id?: string;
    owning_vault_global_ancestor_address?: string;
    is_burned?: boolean;
  }>;
}

interface DataField {
  field_name?: string;
  kind?: string;
  value?: string;
  fields?: DataField[];
}

interface DataResponse {
  non_fungible_ids?: Array<{
    is_burned?: boolean;
    data?: {
      programmatic_json?: {
        fields?: DataField[];
      };
    };
  }>;
}

async function postGatewayOptional<T>(base: string, path: string, body: Record<string, unknown>): Promise<T | null> {
  return withRetry(async () => {
    const res = await fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (res.status === 404 || res.status === 400) return null;
    if (!res.ok) throw Object.assign(new Error(`Gateway ${res.status}`), { status: res.status });
    return res.json() as Promise<T>;
  });
}

function extractRecordAddress(dataRes: DataResponse | null): string | null {
  const fields = dataRes?.non_fungible_ids?.[0]?.data?.programmatic_json?.fields;
  if (!Array.isArray(fields)) return null;
  const addressField = fields.find(f => f.field_name === 'address');
  const ref = addressField?.fields?.find(f => f.kind === 'Reference' && typeof f.value === 'string');
  return ref?.value ?? null;
}

export async function resolveXrdDomain(domain: string, network: Network): Promise<RnsResolution> {
  const normalized = normalizeXrdDomain(domain);
  const nftId = await domainToRnsNftId(normalized);
  const resourceAddress = RNS_DOMAIN_RESOURCES[network];
  const base = gatewayRestBase(network);

  const [locationRes, dataRes] = await Promise.all([
    postGatewayOptional<LocationResponse>(base, '/state/non-fungible/location', {
      resource_address: resourceAddress,
      non_fungible_ids: [nftId],
    }),
    postGatewayOptional<DataResponse>(base, '/state/non-fungible/data', {
      resource_address: resourceAddress,
      non_fungible_ids: [nftId],
    }),
  ]);

  const loc = locationRes?.non_fungible_ids?.[0];
  const isBurned = Boolean(loc?.is_burned || dataRes?.non_fungible_ids?.[0]?.is_burned);
  const ownerAddress = !isBurned && loc?.owning_vault_global_ancestor_address
    ? loc.owning_vault_global_ancestor_address
    : null;
  const recordAddress = !isBurned ? extractRecordAddress(dataRes) : null;

  const accountFirst: string[] = [];
  const otherAddresses: string[] = [];
  for (const candidate of [ownerAddress, recordAddress]) {
    if (!candidate) continue;
    const bucket = candidate.startsWith('account_') ? accountFirst : otherAddresses;
    if (!bucket.includes(candidate)) bucket.push(candidate);
  }
  const addresses = isBurned ? [] : [...accountFirst, ...otherAddresses];
  const address = addresses[0] ?? null;

  return {
    domain: normalized,
    found: Boolean(address) && !isBurned,
    address,
    addresses,
    ownerAddress,
    recordAddress,
    nftId,
  };
}
