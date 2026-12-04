'use client';

import { useQuery } from '@tanstack/react-query';
import { apiFetchEntityDetails } from '@/features/dashboard/services/apiClient';
import { useRadixWallet } from '@/features/wallet/hooks/useRadixWallet';
import { truncateAddress } from '@/utils/formatters';
import type { BlueprintFunction } from '../lib/blueprint-schema';
import { mapHoldings } from '../lib/account-holdings';
import { extractAccessRuleBadges, type RequiredBadge } from '../lib/component-panel-args';
import type { NonFungibleHolding } from '../types/console.types';

export interface ComponentStateField {
  name: string;
  typeName: string;
  value: string;
}

export interface ComponentRoleEntry {
  module: string;
  name: string;
  rule: string;
  requiredBadges: RequiredBadge[];
}

export interface ComponentRoles {
  owner: string;
  ownerBadges: RequiredBadge[];
  roleBadges: Record<string, RequiredBadge[]>;
  entries: ComponentRoleEntry[];
}

export interface ComponentBlueprint {
  componentAddress: string;
  packageAddress: string;
  blueprintName: string;
  version: string | null;
  functions: BlueprintFunction[];
  stateFields: ComponentStateField[];
  roles: ComponentRoles | null;
  heldNonFungibles: NonFungibleHolding[];
}

interface GatewayStateField {
  kind?: string;
  type_name?: string;
  field_name?: string;
  value?: unknown;
}

interface GatewayRoleAssignments {
  owner?: { rule?: { type?: string } & Record<string, unknown> };
  entries?: Array<{
    role_key?: { module?: string; name?: string };
    assignment?: { resolution?: string; explicit_rule?: { type?: string } & Record<string, unknown> };
  }>;
}

function mapStateFields(state: { fields?: GatewayStateField[] } | undefined): ComponentStateField[] {
  return (state?.fields ?? []).map((field) => ({
    name: field.field_name ?? '?',
    typeName: field.type_name ?? field.kind ?? '?',
    value:
      typeof field.value === 'string' || typeof field.value === 'number' || typeof field.value === 'boolean'
        ? String(field.value)
        : field.value !== undefined
          ? JSON.stringify(field.value)
          : '',
  }));
}

function shortNonFungibleId(id: string): string {
  return id.length > 18 ? `${id.slice(0, 9)}…${id.slice(-7)}` : id;
}

function formatBadgesSummary(badges: RequiredBadge[]): string {
  return badges
    .map((b) =>
      b.nonFungibleId
        ? `${truncateAddress(b.resourceAddress, 8, 6)}:${shortNonFungibleId(b.nonFungibleId)}`
        : truncateAddress(b.resourceAddress, 8, 6),
    )
    .join(', ');
}

function mapRoles(assignments: GatewayRoleAssignments | undefined): ComponentRoles | null {
  if (!assignments) return null;
  const ownerBadges = extractAccessRuleBadges(assignments.owner?.rule);
  const ownerBase = assignments.owner?.rule?.type ?? '?';
  const owner = ownerBadges.length > 0 ? `${ownerBase} (${formatBadgesSummary(ownerBadges)})` : ownerBase;

  const roleBadges: Record<string, RequiredBadge[]> = {};
  const entries = (assignments.entries ?? []).map((entry) => {
    const mod = entry.role_key?.module ?? '?';
    const name = entry.role_key?.name ?? '?';
    const isOwner = entry.assignment?.resolution === 'Owner';
    const requiredBadges = isOwner
      ? ownerBadges
      : extractAccessRuleBadges(entry.assignment?.explicit_rule);

    if (mod === 'Main' && name !== '?') {
      roleBadges[name] = requiredBadges;
    }

    const baseRule = isOwner
      ? 'Owner'
      : entry.assignment?.explicit_rule?.type ?? entry.assignment?.resolution ?? '?';
    const rule =
      !isOwner && requiredBadges.length > 0
        ? `${baseRule} (${formatBadgesSummary(requiredBadges)})`
        : baseRule;

    return {
      module: mod,
      name,
      rule,
      requiredBadges,
    };
  });

  return {
    owner,
    ownerBadges,
    roleBadges,
    entries,
  };
}

/**
 * Reads a component's blueprint live from the network: entity details for the
 * package reference, state and roles, then the resolved function signatures
 * (names, receivers and argument types) via the blueprint-functions API.
 */
export function useComponentBlueprint(componentAddress: string | null) {
  const { activeNetwork } = useRadixWallet();

  return useQuery({
    queryKey: ['console-component-blueprint', activeNetwork, componentAddress],
    queryFn: async (): Promise<ComponentBlueprint> => {
      const details = (await apiFetchEntityDetails(componentAddress!, activeNetwork)) as unknown as {
        address: string;
        details?: {
          package_address?: string;
          blueprint_name?: string;
          state?: { fields?: GatewayStateField[] };
          role_assignments?: GatewayRoleAssignments;
        };
      };
      const packageAddress = details.details?.package_address;
      const blueprintName = details.details?.blueprint_name;
      if (!packageAddress || !blueprintName) {
        throw new Error('not_a_component');
      }

      const res = await fetch('/api/ret/blueprint-functions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ packageAddress, blueprintName, network: activeNetwork }),
      });
      if (!res.ok) throw new Error('blueprint_load_failed');
      const data = (await res.json()) as {
        blueprintName: string;
        version: string | null;
        functions: BlueprintFunction[];
      };

      return {
        componentAddress: details.address,
        packageAddress,
        blueprintName: data.blueprintName,
        version: data.version,
        functions: data.functions,
        stateFields: mapStateFields(details.details?.state),
        roles: mapRoles(details.details?.role_assignments),
        heldNonFungibles: mapHoldings(details as unknown as Record<string, unknown>).nonFungibles.filter(
          (nf) => nf.ids.length > 0,
        ),
      };
    },
    enabled: !!componentAddress,
    staleTime: 60_000,
    retry: false,
  });
}
