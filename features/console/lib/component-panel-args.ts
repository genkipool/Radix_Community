import { buildBadgeProofManifest } from './badge-proof-manifest';
import {
  type ArgSchema,
  type BlueprintFunction,
  type BlueprintFunctionInput,
  type IntTypeName,
  schemaFromTypeHint,
} from './blueprint-schema';
import { escapeManifestString } from './manifest-escape';
import type { AccountHoldings, BadgeProofSelection } from '../types/console.types';

/* ─── Structured argument values ──────────────────────────────────────────── */

export interface ResourceTransferValue {
  mode: 'fungible' | 'nonFungible';
  resourceAddress: string;
  amount: string;
  nftIds: string;
}

export interface NonFungibleGlobalIdValue {
  resourceAddress: string;
  localId: string;
}

export interface AccessRuleValue {
  mode: 'allowAll' | 'denyAll' | 'resource' | 'nonFungible';
  resourceAddress: string;
  localId: string;
}

export interface MapEntryValue {
  key: ArgValue;
  value: ArgValue;
}

export interface OptionArgValue {
  enabled: boolean;
  value: ArgValue;
}

export interface EnumArgValue {
  variantId: number;
  fields: ArgValue[];
}

export type ArgValue =
  | string
  | ResourceTransferValue
  | NonFungibleGlobalIdValue
  | AccessRuleValue
  | MapEntryValue
  | OptionArgValue
  | EnumArgValue
  | ArgValue[];

export type ArgErrorCode =
  | 'required'
  | 'invalid_int'
  | 'out_of_range'
  | 'invalid_decimal'
  | 'invalid_address'
  | 'invalid_nft_id'
  | 'invalid_hex'
  | 'account_required';

export interface RequiredBadge {
  resourceAddress: string;
  nonFungibleId?: string;
}

/* ─── Integer bounds ──────────────────────────────────────────────────────── */

export const INT_RANGES: Record<IntTypeName, { min: bigint; max: bigint }> = {
  I8: { min: -128n, max: 127n },
  I16: { min: -32768n, max: 32767n },
  I32: { min: -2147483648n, max: 2147483647n },
  I64: { min: -9223372036854775808n, max: 9223372036854775807n },
  I128: { min: -(1n << 127n), max: (1n << 127n) - 1n },
  U8: { min: 0n, max: 255n },
  U16: { min: 0n, max: 65535n },
  U32: { min: 0n, max: 4294967295n },
  U64: { min: 0n, max: (1n << 64n) - 1n },
  U128: { min: 0n, max: (1n << 128n) - 1n },
};

const VALID_ADDRESS_RE =
  /^(?:account|resource|component|package|validator|pool|locker|accesscontroller|internal)_[a-z0-9_]+$/;
const DECIMAL_RE = /^-?\d+(?:\.\d+)?$/;
const POSITIVE_DECIMAL_RE = /^\d+(?:\.\d+)?$/;
const HEX_EVEN_RE = /^(?:[0-9a-fA-F]{2})+$/;
const NFT_INT_RE = /^#\d+#$/;
const NFT_STR_RE = /^<[^<>"]+>$/;
const NFT_BYTES_RE = /^\[[0-9a-fA-F]+\]$/;
const NFT_RUID_RE = /^\{[0-9a-fA-F-]+\}$/;

/* ─── Helpers ─────────────────────────────────────────────────────────────── */

export function defaultArgValue(schema: ArgSchema): ArgValue {
  switch (schema.kind) {
    case 'bool':
      return 'false';
    case 'bucket':
      return {
        mode: schema.bucketKind === 'nonFungible' ? 'nonFungible' : 'fungible',
        resourceAddress: '',
        amount: '',
        nftIds: '',
      };
    case 'proof':
      return {
        mode: schema.proofKind === 'nonFungible' ? 'nonFungible' : 'fungible',
        resourceAddress: '',
        amount: '1',
        nftIds: '',
      };
    case 'nonFungibleGlobalId':
      return { resourceAddress: '', localId: '' };
    case 'accessRule':
      return { mode: 'allowAll', resourceAddress: '', localId: '' };
    case 'map':
      return [];
    case 'option':
      return { enabled: false, value: defaultArgValue(schema.inner) };
    case 'enum': {
      const first = schema.variants[0];
      return {
        variantId: first?.id ?? 0,
        fields: (first?.fields ?? []).map((f) => defaultArgValue(f.schema)),
      };
    }
    case 'array':
      return [];
    case 'tuple':
      return schema.fields.map((f) => defaultArgValue(f.schema));
    default:
      return '';
  }
}

export function hasBucketOrProofArg(schema: ArgSchema): boolean {
  switch (schema.kind) {
    case 'bucket':
    case 'proof':
      return true;
    case 'option':
      return hasBucketOrProofArg(schema.inner);
    case 'array':
      return hasBucketOrProofArg(schema.element);
    case 'map':
      return hasBucketOrProofArg(schema.key) || hasBucketOrProofArg(schema.value);
    case 'tuple':
      return schema.fields.some((f) => hasBucketOrProofArg(f.schema));
    case 'enum':
      return schema.variants.some((v) => v.fields.some((f) => hasBucketOrProofArg(f.schema)));
    default:
      return false;
  }
}

export function normalizeNonFungibleLocalId(raw: string): string | null {
  let s = raw.trim();
  if (!s) return null;
  const wrapped = s.match(/^NonFungibleLocalId\("(.*)"\)$/);
  if (wrapped) s = wrapped[1].trim();
  if (/^\d+$/.test(s)) return `#${s}#`;
  if (
    NFT_INT_RE.test(s) ||
    NFT_STR_RE.test(s) ||
    NFT_BYTES_RE.test(s) ||
    NFT_RUID_RE.test(s)
  ) {
    return s;
  }
  return null;
}

export function parseNonFungibleLocalIds(raw: string): string[] | null {
  const tokens = raw
    .split(/[\n,]/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (tokens.length === 0) return null;
  const normalized: string[] = [];
  for (const token of tokens) {
    const id = normalizeNonFungibleLocalId(token);
    if (!id) return null;
    normalized.push(id);
  }
  return normalized;
}

/**
 * Splits a pasted `NonFungibleGlobalId("resource_...:#1#")` or `resource_...:#1#`
 * string into separate `{ resourceAddress, localId }` parts when present.
 */
export function splitNonFungibleGlobalId(raw: string): NonFungibleGlobalIdValue | null {
  const inner = unwrapQuotedArg(raw.trim(), 'NonFungibleGlobalId');
  const colonIdx = inner.indexOf(':');
  if (colonIdx <= 0) return null;
  const resourceAddress = inner.slice(0, colonIdx).trim();
  const localId = inner.slice(colonIdx + 1).trim();
  if (!resourceAddress.startsWith('resource_')) return null;
  return { resourceAddress, localId };
}

function unwrapQuotedArg(raw: string, fnName: string): string {
  const match = raw.match(new RegExp(`^${fnName}\\("(.*)"\\)$`));
  return match ? match[1].trim() : raw;
}

function normalizeStringValue(raw: string): string {
  const match = raw.match(/^"(.*)"$/s);
  if (!match) return raw;
  return match[1].replace(/\\"/g, '"').replace(/\\\\/g, '\\');
}

/* ─── Badge proof extraction & wallet matching ────────────────────────────── */

function collectProofRuleBadges(rule: unknown, out: Map<string, RequiredBadge>): void {
  if (!rule || typeof rule !== 'object') return;
  const r = rule as {
    type?: string;
    requirement?: {
      type?: string;
      resource?: string;
      non_fungible?: { resource_address?: string; local_id?: { simple_rep?: string } };
    };
    resource?: string;
    non_fungible?: { resource_address?: string; local_id?: { simple_rep?: string } };
    list?: unknown[];
    access_rule?: unknown;
    proof_rule?: unknown;
  };

  if (r.type === 'Require' && r.requirement) {
    collectProofRuleBadges(r.requirement, out);
    return;
  }
  if (r.type === 'Resource' && typeof r.resource === 'string' && r.resource.startsWith('resource_')) {
    out.set(`${r.resource}|`, { resourceAddress: r.resource });
    return;
  }
  if (r.type === 'AmountOf' && typeof r.resource === 'string' && r.resource.startsWith('resource_')) {
    out.set(`${r.resource}|`, { resourceAddress: r.resource });
    return;
  }
  if (r.type === 'NonFungible' && r.non_fungible?.resource_address) {
    const resourceAddress = r.non_fungible.resource_address;
    const nonFungibleId = r.non_fungible.local_id?.simple_rep;
    if (resourceAddress.startsWith('resource_')) {
      out.set(`${resourceAddress}|${nonFungibleId ?? ''}`, {
        resourceAddress,
        ...(nonFungibleId ? { nonFungibleId } : {}),
      });
    }
    return;
  }
  if (Array.isArray(r.list)) {
    for (const item of r.list) collectProofRuleBadges(item, out);
  }
}

/** Extracts required badge resources/NFT IDs from a Gateway `access_rule` payload. */
export function extractAccessRuleBadges(rule: unknown): RequiredBadge[] {
  const out = new Map<string, RequiredBadge>();
  const walk = (node: unknown) => {
    if (!node || typeof node !== 'object') return;
    const n = node as {
      type?: string;
      access_rule?: unknown;
      proof_rule?: unknown;
      access_rules?: unknown[];
    };
    if (n.type === 'Protected' && n.access_rule) {
      walk(n.access_rule);
    } else if (n.type === 'ProofRule' && n.proof_rule) {
      collectProofRuleBadges(n.proof_rule, out);
    } else if (Array.isArray(n.access_rules)) {
      for (const child of n.access_rules) walk(child);
    }
  };
  walk(rule);
  return [...out.values()];
}

export function resolveMethodRequiredBadges(
  allowedRoles: string[] | undefined,
  roles: { ownerBadges: RequiredBadge[]; roleBadges: Record<string, RequiredBadge[]> } | null,
): RequiredBadge[] {
  if (!allowedRoles || allowedRoles.length === 0 || !roles) return [];
  const seen = new Map<string, RequiredBadge>();
  for (const roleName of allowedRoles) {
    const badges =
      roleName === '_owner_'
        ? roles.ownerBadges
        : (roles.roleBadges[roleName] ?? []);
    for (const badge of badges) {
      seen.set(`${badge.resourceAddress}|${badge.nonFungibleId ?? ''}`, badge);
    }
  }
  return [...seen.values()];
}

/**
 * Searches connected wallet accounts (preferring `preferredAccount` when given) for
 * fungible or NFT badges satisfying a method's required roles.
 */
export function findMatchingBadgeProofs(
  required: RequiredBadge[],
  holdingsByAccount: Record<string, AccountHoldings> | undefined,
  preferredAccount?: string | null,
): { matched: BadgeProofSelection[]; missing: RequiredBadge[] } {
  const matched: BadgeProofSelection[] = [];
  const missing: RequiredBadge[] = [];
  if (required.length === 0) return { matched, missing };

  const allEntries = Object.entries(holdingsByAccount ?? {});
  const orderedAccounts = preferredAccount
    ? [
        ...allEntries.filter(([addr]) => addr === preferredAccount),
        ...allEntries.filter(([addr]) => addr !== preferredAccount),
      ]
    : allEntries;

  for (const req of required) {
    let found: BadgeProofSelection | null = null;
    for (const [accountAddress, holdings] of orderedAccounts) {
      if (req.nonFungibleId) {
        const hasNft = holdings.nonFungibles.some(
          (nf) =>
            nf.resourceAddress === req.resourceAddress &&
            nf.ids.includes(req.nonFungibleId!),
        );
        if (hasNft) {
          found = {
            accountAddress,
            resourceAddress: req.resourceAddress,
            nonFungibleId: req.nonFungibleId,
          };
          break;
        }
      } else {
        const hasFungible = holdings.fungibles.some(
          (f) => f.resourceAddress === req.resourceAddress && Number(f.amount) > 0,
        );
        if (hasFungible) {
          found = { accountAddress, resourceAddress: req.resourceAddress };
          break;
        }
        const nfCol = holdings.nonFungibles.find(
          (nf) => nf.resourceAddress === req.resourceAddress && nf.ids.length > 0,
        );
        if (nfCol) {
          found = {
            accountAddress,
            resourceAddress: req.resourceAddress,
            nonFungibleId: nfCol.ids[0],
          };
          break;
        }
      }
    }

    if (found) matched.push(found);
    else missing.push(req);
  }

  return { matched, missing };
}

/* ─── Compilation to manifest syntax ──────────────────────────────────────── */

export interface CompileContext {
  sourceAccount: string | null;
  prelude: string[];
  nextBucket: number;
  nextProof: number;
}

export interface CompiledArgResult {
  expr: string;
  error?: ArgErrorCode;
}

function compileResourceTransfer(
  kind: 'bucket' | 'proof',
  rawValue: ArgValue,
  ctx: CompileContext,
): CompiledArgResult {
  const v =
    rawValue && typeof rawValue === 'object' && !Array.isArray(rawValue) && 'resourceAddress' in rawValue && 'mode' in rawValue
      ? (rawValue as ResourceTransferValue)
      : null;

  if (!v) return { expr: '', error: 'required' };
  if (!ctx.sourceAccount) return { expr: '', error: 'account_required' };

  const resource = unwrapQuotedArg(v.resourceAddress.trim(), 'Address');
  if (!resource) return { expr: '', error: 'required' };
  if (!resource.startsWith('resource_') || !VALID_ADDRESS_RE.test(resource)) {
    return { expr: '', error: 'invalid_address' };
  }

  const escapedAccount = escapeManifestString(ctx.sourceAccount);
  const escapedResource = escapeManifestString(resource);

  if (v.mode === 'nonFungible') {
    const ids = parseNonFungibleLocalIds(v.nftIds);
    if (!ids) {
      return { expr: '', error: v.nftIds.trim() ? 'invalid_nft_id' : 'required' };
    }
    const idLiterals = ids.map((id) => `NonFungibleLocalId("${escapeManifestString(id)}")`).join(', ');
    if (kind === 'bucket') {
      const bucketName = `bucket_${ctx.nextBucket++}`;
      ctx.prelude.push(
        `\nCALL_METHOD\n    Address("${escapedAccount}")\n    "withdraw_non_fungibles"\n    Address("${escapedResource}")\n    Array<NonFungibleLocalId>(${idLiterals})\n;\nTAKE_NON_FUNGIBLES_FROM_WORKTOP\n    Address("${escapedResource}")\n    Array<NonFungibleLocalId>(${idLiterals})\n    Bucket("${bucketName}")\n;\n`,
      );
      return { expr: `Bucket("${bucketName}")` };
    }
    const proofName = `proof_${ctx.nextProof++}`;
    ctx.prelude.push(
      `\nCALL_METHOD\n    Address("${escapedAccount}")\n    "create_proof_of_non_fungibles"\n    Address("${escapedResource}")\n    Array<NonFungibleLocalId>(${idLiterals})\n;\nPOP_FROM_AUTH_ZONE\n    Proof("${proofName}")\n;\n`,
    );
    return { expr: `Proof("${proofName}")` };
  }

  const amount = unwrapQuotedArg(v.amount.trim(), 'Decimal');
  if (!amount) return { expr: '', error: 'required' };
  if (!POSITIVE_DECIMAL_RE.test(amount) || Number(amount) <= 0) {
    return { expr: '', error: 'invalid_decimal' };
  }
  const escapedAmount = escapeManifestString(amount);

  if (kind === 'bucket') {
    const bucketName = `bucket_${ctx.nextBucket++}`;
    ctx.prelude.push(
      `\nCALL_METHOD\n    Address("${escapedAccount}")\n    "withdraw"\n    Address("${escapedResource}")\n    Decimal("${escapedAmount}")\n;\nTAKE_FROM_WORKTOP\n    Address("${escapedResource}")\n    Decimal("${escapedAmount}")\n    Bucket("${bucketName}")\n;\n`,
    );
    return { expr: `Bucket("${bucketName}")` };
  }

  const proofName = `proof_${ctx.nextProof++}`;
  ctx.prelude.push(
    `\nCALL_METHOD\n    Address("${escapedAccount}")\n    "create_proof_of_amount"\n    Address("${escapedResource}")\n    Decimal("${escapedAmount}")\n;\nPOP_FROM_AUTH_ZONE\n    Proof("${proofName}")\n;\n`,
  );
  return { expr: `Proof("${proofName}")` };
}

function compileNonFungibleGlobalId(value: ArgValue): CompiledArgResult {
  if (typeof value === 'string') {
    const parts = splitNonFungibleGlobalId(value);
    if (!parts) return { expr: '', error: value.trim() ? 'invalid_nft_id' : 'required' };
    return compileNonFungibleGlobalId(parts);
  }
  const v =
    value && typeof value === 'object' && !Array.isArray(value) && 'localId' in value && 'resourceAddress' in value
      ? (value as NonFungibleGlobalIdValue)
      : null;
  if (!v) return { expr: '', error: 'required' };

  const maybeSplit = splitNonFungibleGlobalId(v.resourceAddress);
  const rawResource = maybeSplit ? maybeSplit.resourceAddress : unwrapQuotedArg(v.resourceAddress.trim(), 'Address');
  const rawLocalId = maybeSplit && !v.localId.trim() ? maybeSplit.localId : v.localId.trim();

  if (!rawResource) return { expr: '', error: 'required' };
  if (!rawResource.startsWith('resource_') || !VALID_ADDRESS_RE.test(rawResource)) {
    return { expr: '', error: 'invalid_address' };
  }
  if (!rawLocalId) return { expr: '', error: 'required' };
  const localId = normalizeNonFungibleLocalId(rawLocalId);
  if (!localId) return { expr: '', error: 'invalid_nft_id' };

  return {
    expr: `NonFungibleGlobalId("${escapeManifestString(rawResource)}:${escapeManifestString(localId)}")`,
  };
}

function compileAccessRule(value: ArgValue): CompiledArgResult {
  const v =
    value && typeof value === 'object' && !Array.isArray(value) && 'mode' in value
      ? (value as AccessRuleValue)
      : { mode: 'allowAll' as const, resourceAddress: '', localId: '' };

  if (v.mode === 'allowAll') return { expr: 'Enum<0u8>()' };
  if (v.mode === 'denyAll') return { expr: 'Enum<1u8>()' };

  if (v.mode === 'resource') {
    const resource = unwrapQuotedArg(v.resourceAddress.trim(), 'Address');
    if (!resource) return { expr: '', error: 'required' };
    if (!resource.startsWith('resource_') || !VALID_ADDRESS_RE.test(resource)) {
      return { expr: '', error: 'invalid_address' };
    }
    return {
      expr: `Enum<2u8>(Enum<0u8>(Enum<0u8>(Enum<1u8>(Address("${escapeManifestString(resource)}")))))`,
    };
  }

  const nfgid = compileNonFungibleGlobalId({
    resourceAddress: v.resourceAddress,
    localId: v.localId,
  });
  if (nfgid.error) return nfgid;
  return {
    expr: `Enum<2u8>(Enum<0u8>(Enum<0u8>(Enum<0u8>(${nfgid.expr}))))`,
  };
}

export function compileArgValue(
  schema: ArgSchema,
  value: ArgValue,
  ctx: CompileContext,
): CompiledArgResult {
  switch (schema.kind) {
    case 'bool': {
      const normalized = typeof value === 'string' ? value.trim().toLowerCase() : 'false';
      return { expr: normalized === 'true' ? 'true' : 'false' };
    }

    case 'string': {
      const raw = typeof value === 'string' ? value : '';
      if (!raw.trim()) return { expr: '', error: 'required' };
      const plain = normalizeStringValue(raw.trim());
      return { expr: `"${escapeManifestString(plain)}"` };
    }

    case 'bytes': {
      const raw = typeof value === 'string' ? value.trim() : '';
      if (!raw) return { expr: '', error: 'required' };
      const unwrapped = unwrapQuotedArg(raw, 'Bytes').replace(/^0x/i, '');
      if (!unwrapped || !HEX_EVEN_RE.test(unwrapped)) {
        return { expr: '', error: 'invalid_hex' };
      }
      return { expr: `Bytes("${unwrapped.toLowerCase()}")` };
    }

    case 'int': {
      const raw = typeof value === 'string' ? value.trim() : '';
      if (!raw) return { expr: '', error: 'required' };
      const suffix = schema.type.toLowerCase();
      const stripped = raw.toLowerCase().endsWith(suffix)
        ? raw.slice(0, -suffix.length).trim()
        : raw;
      if (!/^-?\d+$/.test(stripped)) return { expr: '', error: 'invalid_int' };
      try {
        const n = BigInt(stripped);
        const { min, max } = INT_RANGES[schema.type];
        if (n < min || n > max) return { expr: '', error: 'out_of_range' };
        return { expr: `${n.toString()}${suffix}` };
      } catch {
        return { expr: '', error: 'invalid_int' };
      }
    }

    case 'decimal': {
      const raw = typeof value === 'string' ? value.trim() : '';
      if (!raw) return { expr: '', error: 'required' };
      const stripped = unwrapQuotedArg(
        unwrapQuotedArg(raw, 'Decimal'),
        'PreciseDecimal',
      );
      if (!DECIMAL_RE.test(stripped)) return { expr: '', error: 'invalid_decimal' };
      const fn = schema.precise ? 'PreciseDecimal' : 'Decimal';
      return { expr: `${fn}("${escapeManifestString(stripped)}")` };
    }

    case 'address': {
      const raw = typeof value === 'string' ? value.trim() : '';
      if (!raw) return { expr: '', error: 'required' };
      const stripped = unwrapQuotedArg(raw, 'Address');
      if (!VALID_ADDRESS_RE.test(stripped)) return { expr: '', error: 'invalid_address' };
      return { expr: `Address("${escapeManifestString(stripped)}")` };
    }

    case 'nonFungibleLocalId': {
      const raw = typeof value === 'string' ? value.trim() : '';
      if (!raw) return { expr: '', error: 'required' };
      const normalized = normalizeNonFungibleLocalId(raw);
      if (!normalized) return { expr: '', error: 'invalid_nft_id' };
      return { expr: `NonFungibleLocalId("${escapeManifestString(normalized)}")` };
    }

    case 'nonFungibleGlobalId':
      return compileNonFungibleGlobalId(value);

    case 'accessRule':
      return compileAccessRule(value);

    case 'bucket':
      return compileResourceTransfer('bucket', value, ctx);

    case 'proof':
      return compileResourceTransfer('proof', value, ctx);

    case 'option': {
      const opt =
        value && typeof value === 'object' && !Array.isArray(value) && 'enabled' in value
          ? (value as OptionArgValue)
          : { enabled: false, value: defaultArgValue(schema.inner) };
      if (!opt.enabled) return { expr: 'Enum<0u8>()' };
      const inner = compileArgValue(schema.inner, opt.value, ctx);
      if (inner.error) return inner;
      return { expr: `Enum<1u8>(${inner.expr})` };
    }

    case 'enum': {
      const ev =
        value && typeof value === 'object' && !Array.isArray(value) && 'variantId' in value
          ? (value as EnumArgValue)
          : { variantId: schema.variants[0]?.id ?? 0, fields: [] };
      const variant = schema.variants.find((item) => item.id === ev.variantId) ?? schema.variants[0];
      if (!variant) return { expr: '', error: 'required' };
      const compiledFields: string[] = [];
      for (let i = 0; i < variant.fields.length; i++) {
        const fieldSchema = variant.fields[i].schema;
        const fieldVal = ev.fields[i] ?? defaultArgValue(fieldSchema);
        const res = compileArgValue(fieldSchema, fieldVal, ctx);
        if (res.error) return res;
        compiledFields.push(res.expr);
      }
      return { expr: `Enum<${variant.id}u8>(${compiledFields.join(', ')})` };
    }

    case 'array': {
      const items = Array.isArray(value) ? value : [];
      const compiledItems: string[] = [];
      for (const item of items) {
        const res = compileArgValue(schema.element, item, ctx);
        if (res.error) return res;
        compiledItems.push(res.expr);
      }
      return { expr: `Array<${schema.elementManifestType}>(${compiledItems.join(', ')})` };
    }

    case 'map': {
      const entries = Array.isArray(value) ? (value as MapEntryValue[]) : [];
      const compiledPairs: string[] = [];
      for (const entry of entries) {
        const keyRes = compileArgValue(schema.key, entry?.key ?? defaultArgValue(schema.key), ctx);
        if (keyRes.error) return keyRes;
        const valRes = compileArgValue(schema.value, entry?.value ?? defaultArgValue(schema.value), ctx);
        if (valRes.error) return valRes;
        compiledPairs.push(`${keyRes.expr} => ${valRes.expr}`);
      }
      return {
        expr: `Map<${schema.keyManifestType}, ${schema.valueManifestType}>(${compiledPairs.join(', ')})`,
      };
    }

    case 'tuple': {
      const values = Array.isArray(value) ? value : [];
      const compiledFields: string[] = [];
      for (let i = 0; i < schema.fields.length; i++) {
        const fieldSchema = schema.fields[i].schema;
        const fieldVal = values[i] ?? defaultArgValue(fieldSchema);
        const res = compileArgValue(fieldSchema, fieldVal, ctx);
        if (res.error) return res;
        compiledFields.push(res.expr);
      }
      return { expr: `Tuple(${compiledFields.join(', ')})` };
    }

    case 'raw': {
      const raw = typeof value === 'string' ? value.trim() : '';
      if (!raw) return { expr: '', error: 'required' };
      return { expr: raw };
    }
  }
}

/* ─── Full call manifest assembly ─────────────────────────────────────────── */

export interface BuildComponentCallParams {
  blueprint: {
    componentAddress: string;
    packageAddress: string;
    blueprintName: string;
  };
  fn: Pick<BlueprintFunction, 'name' | 'receiver'>;
  inputs: BlueprintFunctionInput[] | null;
  values: ArgValue[];
  rawMode?: boolean;
  rawArgs?: string;
  options: {
    proof?: BadgeProofSelection | null;
    proofs?: BadgeProofSelection[];
    sourceAccount?: string | null;
    depositAccount?: string | null;
  };
}

export interface BuiltComponentCall {
  manifest: string;
  complete: boolean;
  errors: Record<number, ArgErrorCode>;
}

function deduplicateProofs(
  proof: BadgeProofSelection | null | undefined,
  proofs: BadgeProofSelection[] | undefined,
): BadgeProofSelection[] {
  const seen = new Map<string, BadgeProofSelection>();
  for (const item of [...(proofs ?? []), ...(proof ? [proof] : [])]) {
    seen.set(
      `${item.accountAddress}|${item.resourceAddress}|${item.nonFungibleId ?? ''}`,
      item,
    );
  }
  return [...seen.values()];
}

export function buildComponentCallManifest({
  blueprint,
  fn,
  inputs,
  values,
  rawMode = false,
  rawArgs = '',
  options,
}: BuildComponentCallParams): BuiltComponentCall {
  const ctx: CompileContext = {
    sourceAccount: options.sourceAccount ?? options.depositAccount ?? null,
    prelude: [],
    nextBucket: 1,
    nextProof: 1,
  };

  const errors: Record<number, ArgErrorCode> = {};
  const compiledArgs: string[] = [];
  let complete = true;

  if (inputs === null || rawMode) {
    const lines = rawArgs
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    compiledArgs.push(...lines);
  } else {
    for (let i = 0; i < inputs.length; i++) {
      const input = inputs[i];
      const schema = input.schema ?? schemaFromTypeHint(input.typeHint);
      const val = values[i] ?? defaultArgValue(schema);
      const res = compileArgValue(schema, val, ctx);
      if (res.error) {
        complete = false;
        errors[i] = res.error;
      } else {
        compiledArgs.push(res.expr);
      }
    }
  }

  const argLines = compiledArgs.map((arg) => `    ${arg}`).join('\n');
  const call =
    fn.receiver === 'function'
      ? `
CALL_FUNCTION
    Address("${blueprint.packageAddress}")
    "${blueprint.blueprintName}"
    "${fn.name}"${argLines ? `\n${argLines}` : ''}
;
`
      : `
CALL_METHOD
    Address("${blueprint.componentAddress}")
    "${fn.name}"${argLines ? `\n${argLines}` : ''}
;
`;

  const uniqueProofs = deduplicateProofs(options.proof, options.proofs);
  const proofPart = uniqueProofs.length > 0 ? buildBadgeProofManifest(uniqueProofs) : '';
  const preludePart = ctx.prelude.join('');
  const depositPart = options.depositAccount
    ? `
CALL_METHOD
    Address("${options.depositAccount}")
    "deposit_batch"
    Expression("ENTIRE_WORKTOP")
;
`
    : '';

  return {
    manifest: proofPart + preludePart + call + depositPart,
    complete,
    errors,
  };
}
