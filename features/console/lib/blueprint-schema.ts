/**
 * Parsing of on-ledger blueprint schemas.
 *
 * A package schema (Gateway `/state/entity/page/schemas`, SBOR-decoded to
 * programmatic JSON via the Radix Engine Toolkit) is a tuple of
 * `(type_kinds, type_metadata, type_validations)` arrays indexed by local
 * type id. Function inputs are tuples whose metadata carries the argument
 * names; their kinds carry the argument type references.
 */

/* ─── Programmatic-JSON SBOR node ─────────────────────────────────────────── */

export interface SborEntry {
  key?: SborNode;
  value?: SborNode;
}

export interface SborNode {
  kind: string;
  value?: string;
  variant_id?: string;
  fields?: SborNode[];
  elements?: SborNode[];
  entries?: SborEntry[];
  element_kind?: string;
}

/* ─── Parsed schema ───────────────────────────────────────────────────────── */

export interface TypeRef {
  kind: 'wellKnown' | 'local';
  id: number;
}

export interface ParsedEnumVariant {
  id: number;
  name: string;
  fields: TypeRef[];
  fieldNames: string[] | null;
}

export interface ParsedSchema {
  /** Option<String> type name per local type id */
  typeNames: Array<string | null>;
  /** Named-field child names per local type id (function input tuples) */
  childNames: Array<string[] | null>;
  /** Field type refs per local type id when the type is a tuple */
  tupleFields: Array<TypeRef[] | null>;
  /** TypeKind variant_id per local type id */
  kindVariantIds?: Array<string | null>;
  /** Element type ref per local type id when the type is an array */
  arrayElements?: Array<TypeRef | null>;
  /** Key/value type refs per local type id when the type is a map */
  mapTypes?: Array<{ key: TypeRef; value: TypeRef } | null>;
  /** Variants per local type id when the type is an enum */
  enumVariants?: Array<ParsedEnumVariant[] | null>;
  /** Custom TypeKind sub-variant_id per local type id (e.g. 0 = Reference, 2 = Decimal) */
  customKindVariantIds?: Array<string | null>;
}

const SOME = '1';
const NAMED_FIELDS = '0';
const ENUM_VARIANTS = '1';
const ARRAY_KIND = '13';
const TUPLE_KIND = '14';
const ENUM_KIND = '15';
const MAP_KIND = '16';
const CUSTOM_KIND = '17';

const optionString = (node: SborNode | undefined): string | null =>
  node?.variant_id === SOME && node.fields?.[0]?.kind === 'String'
    ? (node.fields[0].value ?? null)
    : null;

const optionNamedFields = (node: SborNode | undefined): string[] | null => {
  if (node?.variant_id !== SOME) return null;
  const childNames = node.fields?.[0];
  if (childNames?.variant_id !== NAMED_FIELDS) return null;
  const names = childNames.fields?.[0]?.elements ?? [];
  return names.flatMap((name) => (name.kind === 'String' && name.value !== undefined ? [name.value] : []));
};

const typeRef = (node: SborNode): TypeRef | null => {
  const raw = node.fields?.[0]?.value;
  if (raw === undefined) return null;
  const id = Number(raw);
  if (Number.isNaN(id)) return null;
  return { kind: node.variant_id === '0' ? 'wellKnown' : 'local', id };
};

function parseEnumMetadata(metaNode: SborNode | undefined): Map<number, { name: string | null; fieldNames: string[] | null }> {
  const result = new Map<number, { name: string | null; fieldNames: string[] | null }>();
  if (metaNode?.variant_id !== SOME) return result;
  const childNames = metaNode.fields?.[0];
  if (childNames?.variant_id !== ENUM_VARIANTS) return result;
  for (const entry of childNames.fields?.[0]?.entries ?? []) {
    const rawId = entry.key?.value;
    if (rawId === undefined) continue;
    const id = Number(rawId);
    if (Number.isNaN(id)) continue;
    result.set(id, {
      name: optionString(entry.value?.fields?.[0]),
      fieldNames: optionNamedFields(entry.value?.fields?.[1]),
    });
  }
  return result;
}

function parseEnumVariants(
  kindEntry: SborNode | undefined,
  metaEntry: SborNode | undefined,
): ParsedEnumVariant[] | null {
  if (kindEntry?.variant_id !== ENUM_KIND) return null;
  const variantMeta = parseEnumMetadata(metaEntry?.fields?.[1]);
  const variants: ParsedEnumVariant[] = [];
  for (const entry of kindEntry.fields?.[0]?.entries ?? []) {
    const rawId = entry.key?.value;
    if (rawId === undefined) continue;
    const id = Number(rawId);
    if (Number.isNaN(id)) continue;
    const meta = variantMeta.get(id);
    const fields = (entry.value?.elements ?? []).flatMap((refNode) => {
      const resolved = typeRef(refNode);
      return resolved ? [resolved] : [];
    });
    variants.push({
      id,
      name: meta?.name ?? `Variant ${id}`,
      fields,
      fieldNames: meta?.fieldNames ?? null,
    });
  }
  return variants.sort((a, b) => a.id - b.id);
}

/** Parses a decoded schema payload into indexable lookup tables. */
export function parseSchema(decoded: SborNode): ParsedSchema {
  const [kinds, metadata] = decoded.fields ?? [];
  const kindElements = kinds?.elements ?? [];
  const metadataElements = metadata?.elements ?? [];

  return {
    typeNames: metadataElements.map((entry) => optionString(entry.fields?.[0])),
    childNames: metadataElements.map((entry) => optionNamedFields(entry.fields?.[1])),
    tupleFields: kindElements.map((entry) =>
      entry.variant_id === TUPLE_KIND
        ? (entry.fields?.[0]?.elements ?? []).flatMap((ref) => {
            const resolved = typeRef(ref);
            return resolved ? [resolved] : [];
          })
        : null,
    ),
    kindVariantIds: kindElements.map((entry) => entry.variant_id ?? null),
    arrayElements: kindElements.map((entry) =>
      entry.variant_id === ARRAY_KIND && entry.fields?.[0] ? typeRef(entry.fields[0]) : null,
    ),
    mapTypes: kindElements.map((entry) => {
      if (entry.variant_id !== MAP_KIND) return null;
      const key = entry.fields?.[0] ? typeRef(entry.fields[0]) : null;
      const value = entry.fields?.[1] ? typeRef(entry.fields[1]) : null;
      return key && value ? { key, value } : null;
    }),
    enumVariants: kindElements.map((entry, idx) =>
      parseEnumVariants(entry, metadataElements[idx]),
    ),
    customKindVariantIds: kindElements.map((entry) =>
      entry.variant_id === CUSTOM_KIND ? (entry.fields?.[0]?.variant_id ?? null) : null,
    ),
  };
}

/* ─── Type hints ──────────────────────────────────────────────────────────── */

const WELL_KNOWN_NAMES: Record<number, string> = {
  1: 'Bool',
  2: 'I8',
  3: 'I16',
  4: 'I32',
  5: 'I64',
  6: 'I128',
  7: 'U8',
  8: 'U16',
  9: 'U32',
  10: 'U64',
  11: 'U128',
  12: 'String',
  64: 'Any',
  65: 'Bytes',
  66: 'Unit',
  161: 'Bucket',
  162: 'Proof',
  167: 'Vault',
  170: 'KeyValueStore',
  171: 'AddressReservation',
  192: 'Decimal',
  193: 'PreciseDecimal',
  194: 'NonFungibleLocalId',
  195: 'NonFungibleGlobalId',
};

export function wellKnownTypeName(id: number): string {
  if (WELL_KNOWN_NAMES[id]) return WELL_KNOWN_NAMES[id];
  if (id >= 128 && id < 160) return 'Address';
  if (id >= 160 && id < 192) return 'Own';
  return `Type#${id}`;
}

export function resolveTypeHint(ref: TypeRef, schema: ParsedSchema): string {
  if (ref.kind === 'wellKnown') return wellKnownTypeName(ref.id);
  const named = schema.typeNames[ref.id];
  if (named) return named;
  const vid = schema.kindVariantIds?.[ref.id];
  if (vid && WELL_KNOWN_NAMES[Number(vid)]) return WELL_KNOWN_NAMES[Number(vid)];
  if (vid === ARRAY_KIND) return 'Array';
  if (vid === TUPLE_KIND) return 'Tuple';
  if (vid === ENUM_KIND) return 'Enum';
  if (vid === MAP_KIND) return 'Map';
  if (vid === CUSTOM_KIND && schema.customKindVariantIds?.[ref.id] === '0') return 'Address';
  return 'Any';
}

/* ─── Structured argument schema (human-friendly inputs) ──────────────────── */

export type IntTypeName = 'I8' | 'I16' | 'I32' | 'I64' | 'I128' | 'U8' | 'U16' | 'U32' | 'U64' | 'U128';
export type AddressKind = 'any' | 'resource' | 'component' | 'package' | 'internal';

export interface EnumVariantSchema {
  id: number;
  name: string;
  fields: Array<{ name?: string; schema: ArgSchema }>;
}

export type ArgSchema =
  | { kind: 'bool' }
  | { kind: 'string' }
  | { kind: 'bytes' }
  | { kind: 'int'; type: IntTypeName }
  | { kind: 'decimal'; precise?: boolean }
  | { kind: 'address'; addressKind: AddressKind }
  | { kind: 'nonFungibleLocalId' }
  | { kind: 'nonFungibleGlobalId' }
  | { kind: 'bucket'; bucketKind: 'any' | 'fungible' | 'nonFungible' }
  | { kind: 'proof'; proofKind: 'any' | 'fungible' | 'nonFungible' }
  | { kind: 'accessRule' }
  | { kind: 'option'; inner: ArgSchema }
  | { kind: 'enum'; name: string; variants: EnumVariantSchema[] }
  | { kind: 'array'; element: ArgSchema; elementManifestType: string }
  | { kind: 'map'; key: ArgSchema; value: ArgSchema; keyManifestType: string; valueManifestType: string }
  | { kind: 'tuple'; name?: string; fields: Array<{ name?: string; schema: ArgSchema }> }
  | { kind: 'raw'; typeHint: string };

const MAX_SCHEMA_DEPTH = 6;

const INT_TYPES: Record<number, IntTypeName> = {
  2: 'I8',
  3: 'I16',
  4: 'I32',
  5: 'I64',
  6: 'I128',
  7: 'U8',
  8: 'U16',
  9: 'U32',
  10: 'U64',
  11: 'U128',
};

const RESOURCE_OR_NON_FUNGIBLE_SCHEMA: ArgSchema = {
  kind: 'enum',
  name: 'ResourceOrNonFungible',
  variants: [
    { id: 0, name: 'NonFungible', fields: [{ name: 'id', schema: { kind: 'nonFungibleGlobalId' } }] },
    { id: 1, name: 'Resource', fields: [{ name: 'resource', schema: { kind: 'address', addressKind: 'resource' } }] },
  ],
};

const OWNER_ROLE_SCHEMA: ArgSchema = {
  kind: 'enum',
  name: 'OwnerRole',
  variants: [
    { id: 0, name: 'None', fields: [] },
    { id: 1, name: 'Fixed', fields: [{ name: 'rule', schema: { kind: 'accessRule' } }] },
    { id: 2, name: 'Updatable', fields: [{ name: 'rule', schema: { kind: 'accessRule' } }] },
  ],
};

function wellKnownArgSchema(id: number): ArgSchema {
  if (id === 1) return { kind: 'bool' };
  if (INT_TYPES[id]) return { kind: 'int', type: INT_TYPES[id] };
  if (id === 12) return { kind: 'string' };
  if (id === 65) return { kind: 'bytes' };
  if (id === 130) return { kind: 'address', addressKind: 'internal' };
  if (id === 131) return { kind: 'address', addressKind: 'package' };
  if (id === 132) return { kind: 'address', addressKind: 'component' };
  if (id === 133) return { kind: 'address', addressKind: 'resource' };
  if (id >= 128 && id < 160) return { kind: 'address', addressKind: 'any' };
  if (id === 161) return { kind: 'bucket', bucketKind: 'any' };
  if (id === 162) return { kind: 'bucket', bucketKind: 'fungible' };
  if (id === 163) return { kind: 'bucket', bucketKind: 'nonFungible' };
  if (id === 164) return { kind: 'proof', proofKind: 'any' };
  if (id === 165) return { kind: 'proof', proofKind: 'fungible' };
  if (id === 166) return { kind: 'proof', proofKind: 'nonFungible' };
  if (id === 192) return { kind: 'decimal' };
  if (id === 193) return { kind: 'decimal', precise: true };
  if (id === 194) return { kind: 'nonFungibleLocalId' };
  if (id === 195) return { kind: 'nonFungibleGlobalId' };
  if (id === 224) return { kind: 'accessRule' };
  if (id === 228) return RESOURCE_OR_NON_FUNGIBLE_SCHEMA;
  if (id === 230) return OWNER_ROLE_SCHEMA;
  return { kind: 'raw', typeHint: wellKnownTypeName(id) };
}

export function manifestValueKindOf(arg: ArgSchema): string {
  switch (arg.kind) {
    case 'bool': return 'Bool';
    case 'string': return 'String';
    case 'bytes': return 'Bytes';
    case 'int': return arg.type;
    case 'decimal': return arg.precise ? 'PreciseDecimal' : 'Decimal';
    case 'address': return 'Address';
    case 'nonFungibleLocalId': return 'NonFungibleLocalId';
    case 'nonFungibleGlobalId': return 'NonFungibleGlobalId';
    case 'bucket': return 'Bucket';
    case 'proof': return 'Proof';
    case 'accessRule':
    case 'option':
    case 'enum': return 'Enum';
    case 'array': return 'Array';
    case 'map': return 'Map';
    case 'tuple': return 'Tuple';
    case 'raw': return WELL_KNOWN_NAMES[Number(arg.typeHint)] ?? arg.typeHint;
  }
}

/** Resolves a schema `TypeRef` into a recursive `ArgSchema` for UI rendering & validation. */
export function resolveArgSchema(ref: TypeRef, schema: ParsedSchema, depth = 0): ArgSchema {
  if (ref.kind === 'wellKnown') return wellKnownArgSchema(ref.id);
  const typeHint = resolveTypeHint(ref, schema);
  if (depth >= MAX_SCHEMA_DEPTH) return { kind: 'raw', typeHint };

  const vid = schema.kindVariantIds?.[ref.id];
  if (vid && INT_TYPES[Number(vid)]) return { kind: 'int', type: INT_TYPES[Number(vid)] };
  if (vid === '1') return { kind: 'bool' };
  if (vid === '12') return { kind: 'string' };

  if (vid === ARRAY_KIND) {
    const elemRef = schema.arrayElements?.[ref.id];
    if (!elemRef) return { kind: 'raw', typeHint: 'Array' };
    const element = resolveArgSchema(elemRef, schema, depth + 1);
    return { kind: 'array', element, elementManifestType: manifestValueKindOf(element) };
  }

  if (vid === MAP_KIND) {
    const mapEntry = schema.mapTypes?.[ref.id];
    if (!mapEntry) return { kind: 'raw', typeHint: 'Map' };
    const key = resolveArgSchema(mapEntry.key, schema, depth + 1);
    const value = resolveArgSchema(mapEntry.value, schema, depth + 1);
    return {
      kind: 'map',
      key,
      value,
      keyManifestType: manifestValueKindOf(key),
      valueManifestType: manifestValueKindOf(value),
    };
  }

  if (vid === TUPLE_KIND) {
    const refs = schema.tupleFields[ref.id];
    if (!refs) return { kind: 'raw', typeHint: 'Tuple' };
    const names = schema.childNames[ref.id];
    return {
      kind: 'tuple',
      name: schema.typeNames[ref.id] ?? undefined,
      fields: refs.map((fieldRef, idx) => ({
        name: names?.[idx],
        schema: resolveArgSchema(fieldRef, schema, depth + 1),
      })),
    };
  }

  if (vid === ENUM_KIND) {
    const variants = schema.enumVariants?.[ref.id];
    const typeName = schema.typeNames[ref.id];
    if (
      typeName === 'Option' &&
      variants?.length === 2 &&
      variants[0].id === 0 &&
      variants[0].name === 'None' &&
      variants[0].fields.length === 0 &&
      variants[1].id === 1 &&
      variants[1].name === 'Some' &&
      variants[1].fields.length === 1
    ) {
      return { kind: 'option', inner: resolveArgSchema(variants[1].fields[0], schema, depth + 1) };
    }
    if (!variants || variants.length === 0) return { kind: 'raw', typeHint };
    return {
      kind: 'enum',
      name: typeName ?? 'Enum',
      variants: variants.map((v) => ({
        id: v.id,
        name: v.name,
        fields: v.fields.map((fieldRef, idx) => ({
          name: v.fieldNames?.[idx],
          schema: resolveArgSchema(fieldRef, schema, depth + 1),
        })),
      })),
    };
  }

  if (vid === CUSTOM_KIND) {
    const customVid = schema.customKindVariantIds?.[ref.id];
    if (customVid === '0') {
      const addressKind: AddressKind = schema.typeNames[ref.id]?.startsWith('Global') ? 'component' : 'any';
      return { kind: 'address', addressKind };
    }
    if (customVid === '2') return { kind: 'decimal' };
    if (customVid === '3') return { kind: 'decimal', precise: true };
    if (customVid === '4') return { kind: 'nonFungibleLocalId' };
  }

  return { kind: 'raw', typeHint };
}

/** Fallback `ArgSchema` derived solely from a string `typeHint`. */
export function schemaFromTypeHint(typeHint: string): ArgSchema {
  switch (typeHint) {
    case 'Bool': return { kind: 'bool' };
    case 'String': return { kind: 'string' };
    case 'Bytes': return { kind: 'bytes' };
    case 'I8':
    case 'I16':
    case 'I32':
    case 'I64':
    case 'I128':
    case 'U8':
    case 'U16':
    case 'U32':
    case 'U64':
    case 'U128':
      return { kind: 'int', type: typeHint };
    case 'Decimal': return { kind: 'decimal' };
    case 'PreciseDecimal': return { kind: 'decimal', precise: true };
    case 'NonFungibleLocalId': return { kind: 'nonFungibleLocalId' };
    case 'NonFungibleGlobalId': return { kind: 'nonFungibleGlobalId' };
    case 'Address': return { kind: 'address', addressKind: 'any' };
    case 'Own': return { kind: 'address', addressKind: 'internal' };
    case 'Bucket': return { kind: 'bucket', bucketKind: 'any' };
    case 'Proof': return { kind: 'proof', proofKind: 'any' };
    case 'AccessRule': return { kind: 'accessRule' };
    default: return { kind: 'raw', typeHint };
  }
}

/* ─── Blueprint functions ─────────────────────────────────────────────────── */

export type BlueprintReceiver = 'function' | 'method' | 'mutMethod';

export interface BlueprintFunctionInput {
  name: string;
  typeHint: string;
  schema?: ArgSchema;
}

export interface BlueprintFunction {
  name: string;
  receiver: BlueprintReceiver;
  /** Null when the input schema could not be resolved (raw args fallback) */
  inputs: BlueprintFunctionInput[] | null;
  /** Role names required to invoke this method (omitted for public functions/methods). */
  allowedRoles?: string[];
}

/** Extracts required role names per method from Gateway `auth_template`. */
export function extractMethodRoles(authTemplate: unknown): Record<string, string[]> {
  const result: Record<string, string[]> = {};
  if (!authTemplate || typeof authTemplate !== 'object') return result;
  const methodRoles = (authTemplate as { method_roles?: { method_accessibility_map?: Record<string, unknown> } }).method_roles;
  const accessibilityMap = methodRoles?.method_accessibility_map;
  if (!accessibilityMap || typeof accessibilityMap !== 'object') return result;

  for (const [methodName, entry] of Object.entries(accessibilityMap)) {
    if (!entry || typeof entry !== 'object') continue;
    const typed = entry as { type?: string; allowed_roles?: unknown[] };
    if (typed.type === 'RoleProtected' && Array.isArray(typed.allowed_roles)) {
      const roles = typed.allowed_roles.filter((r): r is string => typeof r === 'string' && r.length > 0);
      if (roles.length > 0) result[methodName] = roles;
    }
  }
  return result;
}

interface GatewayFunctionEntry {
  input?: {
    type_id?: {
      schema_hash?: string;
      local_type_id?: { id?: number; kind?: string };
    };
  };
  receiver_info?: { receiver?: string } | null;
}

function receiverOf(entry: GatewayFunctionEntry): BlueprintReceiver {
  const receiver = entry.receiver_info?.receiver;
  if (receiver === 'SelfRefMut') return 'mutMethod';
  if (receiver === 'SelfRef') return 'method';
  return 'function';
}

/**
 * Resolves the function map of a gateway blueprint definition against the
 * package's decoded schemas (keyed by schema hash).
 */
export function resolveBlueprintFunctions(
  functions: Record<string, GatewayFunctionEntry>,
  schemasByHash: Record<string, ParsedSchema>,
  methodRoles?: Record<string, string[]>,
): BlueprintFunction[] {
  return Object.entries(functions).map(([name, entry]) => {
    const typeId = entry.input?.type_id;
    const localTypeId = typeId?.local_type_id;
    let inputs: BlueprintFunctionInput[] | null = null;

    if (localTypeId?.kind === 'WellKnown') {
      // A well-known input tuple has no declared arguments
      inputs = [];
    } else if (localTypeId?.kind === 'SchemaLocal' && typeId?.schema_hash) {
      const schema = schemasByHash[typeId.schema_hash];
      const id = localTypeId.id;
      if (schema && id !== undefined) {
        const names = schema.childNames[id];
        const fieldRefs = schema.tupleFields[id];
        if (fieldRefs) {
          inputs = fieldRefs.map((ref, index) => ({
            name: names?.[index] ?? `arg${index}`,
            typeHint: resolveTypeHint(ref, schema),
            schema: resolveArgSchema(ref, schema),
          }));
        }
      }
    }

    const roles = methodRoles?.[name];
    return roles && roles.length > 0
      ? { name, receiver: receiverOf(entry), inputs, allowedRoles: roles }
      : { name, receiver: receiverOf(entry), inputs };
  });
}

/** Methods the wallet reserves for itself — never callable from a dApp. */
export const RESERVED_METHODS = new Set(['lock_fee', 'lock_contingent_fee']);

/** Example manifest value per type hint, used as input placeholder. */
export function typeHintExample(typeHint: string): string {
  switch (typeHint) {
    case 'Bool': return 'true';
    case 'Bytes': return 'Bytes("0a1b")';
    case 'I8': return '10i8';
    case 'I16': return '10i16';
    case 'I32': return '10i32';
    case 'I64': return '10i64';
    case 'I128': return '10i128';
    case 'U8': return '10u8';
    case 'U16': return '10u16';
    case 'U32': return '10u32';
    case 'U64': return '10u64';
    case 'U128': return '10u128';
    case 'String': return '"text"';
    case 'Decimal': return 'Decimal("10")';
    case 'PreciseDecimal': return 'PreciseDecimal("10")';
    case 'NonFungibleLocalId': return 'NonFungibleLocalId("#1#")';
    case 'NonFungibleGlobalId': return 'NonFungibleGlobalId("resource_...:#1#")';
    case 'Bucket': return 'Bucket("bucket1")';
    case 'Proof': return 'Proof("proof1")';
    case 'Address': return 'Address("account_...")';
    case 'AddressReservation': return 'AddressReservation("res1")';
    case 'Array': return 'Array<String>("a", "b")';
    case 'Map': return 'Map<String, Decimal>("k" => Decimal("10"))';
    case 'Tuple': return 'Tuple("a", 1u8)';
    case 'Own': return 'Address("internal_...")';
    case 'Enum': return 'Enum<0u8>()';
    default: return 'Enum<0u8>()';
  }
}
