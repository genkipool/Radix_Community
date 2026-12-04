import { describe, it, expect } from 'vitest';
import {
  extractMethodRoles,
  parseSchema,
  resolveBlueprintFunctions,
  typeHintExample,
  wellKnownTypeName,
  type SborNode,
} from '@/features/console/lib/blueprint-schema';

/* Minimal schema fixture mirroring the decoded Faucet schema shape:
   type 0 = lock_fee input tuple { amount: Decimal(192) }
   type 1 = free input tuple {} */
const SCHEMA_FIXTURE: SborNode = {
  kind: 'Tuple',
  fields: [
    {
      kind: 'Array',
      elements: [
        {
          kind: 'Enum',
          variant_id: '14',
          fields: [
            {
              kind: 'Array',
              elements: [{ kind: 'Enum', variant_id: '0', fields: [{ kind: 'U8', value: '192' }] }],
            },
          ],
        },
        { kind: 'Enum', variant_id: '14', fields: [{ kind: 'Array', elements: [] }] },
      ],
    },
    {
      kind: 'Array',
      elements: [
        {
          kind: 'Tuple',
          fields: [
            { kind: 'Enum', variant_id: '1', fields: [{ kind: 'String', value: 'Faucet_lock_fee_Input' }] },
            {
              kind: 'Enum',
              variant_id: '1',
              fields: [
                {
                  kind: 'Enum',
                  variant_id: '0',
                  fields: [{ kind: 'Array', elements: [{ kind: 'String', value: 'amount' }] }],
                },
              ],
            },
          ],
        },
        {
          kind: 'Tuple',
          fields: [
            { kind: 'Enum', variant_id: '1', fields: [{ kind: 'String', value: 'Faucet_free_Input' }] },
            { kind: 'Enum', variant_id: '0', fields: [] },
          ],
        },
      ],
    },
    { kind: 'Array', elements: [] },
  ],
};

const HASH = 'abc123';

describe('parseSchema', () => {
  it('extracts type names, child names and tuple field refs', () => {
    const parsed = parseSchema(SCHEMA_FIXTURE);
    expect(parsed.typeNames).toEqual(['Faucet_lock_fee_Input', 'Faucet_free_Input']);
    expect(parsed.childNames[0]).toEqual(['amount']);
    expect(parsed.childNames[1]).toBeNull();
    expect(parsed.tupleFields[0]).toEqual([{ kind: 'wellKnown', id: 192 }]);
    expect(parsed.tupleFields[1]).toEqual([]);
  });
});

describe('resolveBlueprintFunctions', () => {
  const schemas = { [HASH]: parseSchema(SCHEMA_FIXTURE) };

  it('resolves argument names, type hints and receivers', () => {
    const functions = resolveBlueprintFunctions(
      {
        lock_fee: {
          input: { type_id: { schema_hash: HASH, local_type_id: { id: 0, kind: 'SchemaLocal' } } },
          receiver_info: { receiver: 'SelfRefMut' },
        },
        free: {
          input: { type_id: { schema_hash: HASH, local_type_id: { id: 1, kind: 'SchemaLocal' } } },
          receiver_info: { receiver: 'SelfRef' },
        },
        new: {
          input: { type_id: { schema_hash: HASH, local_type_id: { id: 99, kind: 'WellKnown' } } },
          receiver_info: null,
        },
      },
      schemas,
    );

    const byName = Object.fromEntries(functions.map((fn) => [fn.name, fn]));
    expect(byName.lock_fee.receiver).toBe('mutMethod');
    expect(byName.lock_fee.inputs).toEqual([{ name: 'amount', typeHint: 'Decimal', schema: { kind: 'decimal' } }]);
    expect(byName.free.receiver).toBe('method');
    expect(byName.free.inputs).toEqual([]);
    expect(byName.new.receiver).toBe('function');
    expect(byName.new.inputs).toEqual([]);
  });

  it('falls back to null inputs when the schema is missing', () => {
    const functions = resolveBlueprintFunctions(
      {
        mystery: {
          input: { type_id: { schema_hash: 'unknown', local_type_id: { id: 0, kind: 'SchemaLocal' } } },
          receiver_info: { receiver: 'SelfRef' },
        },
      },
      schemas,
    );
    expect(functions[0].inputs).toBeNull();
  });
});

describe('type hints', () => {
  it('names well-known types with range fallbacks', () => {
    expect(wellKnownTypeName(192)).toBe('Decimal');
    expect(wellKnownTypeName(161)).toBe('Bucket');
    expect(wellKnownTypeName(12)).toBe('String');
    expect(wellKnownTypeName(130)).toBe('Address');
    expect(wellKnownTypeName(165)).toBe('Own');
  });

  it('provides manifest-syntax examples per hint', () => {
    expect(typeHintExample('Decimal')).toBe('Decimal("10")');
    expect(typeHintExample('String')).toBe('"text"');
    expect(typeHintExample('SomeCustomStruct')).toBe('Enum<0u8>()');
  });

  /**
   * A placeholder is only useful if it shows the SHAPE. `10i64` says nothing
   * to someone who has never met SBOR, so the field pairs it with a plain
   * language description; the example still has to be right.
   */
  it('gives a usable example for the composite kinds too', () => {
    expect(typeHintExample('Array')).toBe('Array<String>("a", "b")');
    expect(typeHintExample('Tuple')).toBe('Tuple("a", 1u8)');
    expect(typeHintExample('Own')).toBe('Address("internal_...")');
    expect(typeHintExample('Address')).toBe('Address("account_...")');
    expect(typeHintExample('Bucket')).toBe('Bucket("bucket1")');
  });

  it('suffixes every integer example with its own type', () => {
    for (const kind of ['I8', 'I16', 'I32', 'I64', 'I128'] as const) {
      expect(typeHintExample(kind)).toBe(`10${kind.toLowerCase()}`);
    }
    for (const kind of ['U8', 'U16', 'U32', 'U64', 'U128'] as const) {
      expect(typeHintExample(kind)).toBe(`10${kind.toLowerCase()}`);
    }
  });
});

describe('resolveArgSchema (rich UI schema resolution)', () => {
  it('resolves Option, named Enums (with variants & fields), Arrays, Tuples, Buckets, Proofs, and Custom References', () => {
    const richSchema: SborNode = {
      kind: 'Tuple',
      fields: [
        {
          kind: 'Array',
          elements: [
            // 0: Input tuple for a complex method
            {
              kind: 'Enum',
              variant_id: '14',
              fields: [
                {
                  kind: 'Array',
                  elements: [
                    { kind: 'Enum', variant_id: '0', fields: [{ kind: 'U8', value: '1' }] }, // Bool
                    { kind: 'Enum', variant_id: '0', fields: [{ kind: 'U8', value: '9' }] }, // U32
                    { kind: 'Enum', variant_id: '0', fields: [{ kind: 'U8', value: '12' }] }, // String
                    { kind: 'Enum', variant_id: '0', fields: [{ kind: 'U8', value: '133' }] }, // ResourceAddress
                    { kind: 'Enum', variant_id: '0', fields: [{ kind: 'U8', value: '162' }] }, // FungibleBucket
                    { kind: 'Enum', variant_id: '0', fields: [{ kind: 'U8', value: '165' }] }, // FungibleProof
                    { kind: 'Enum', variant_id: '1', fields: [{ kind: 'U64', value: '1' }] }, // Option<Decimal>
                    { kind: 'Enum', variant_id: '1', fields: [{ kind: 'U64', value: '2' }] }, // Enum Shortage
                    { kind: 'Enum', variant_id: '1', fields: [{ kind: 'U64', value: '3' }] }, // Array<NonFungibleLocalId>
                    { kind: 'Enum', variant_id: '1', fields: [{ kind: 'U64', value: '4' }] }, // Tuple(Bucket, Bucket)
                    { kind: 'Enum', variant_id: '1', fields: [{ kind: 'U64', value: '5' }] }, // Custom GlobalPool reference
                  ],
                },
              ],
            },
            // 1: Option<Decimal>
            {
              kind: 'Enum',
              variant_id: '15',
              fields: [
                {
                  kind: 'Map',
                  entries: [
                    { key: { kind: 'U8', value: '0' }, value: { kind: 'Array', elements: [] } },
                    {
                      key: { kind: 'U8', value: '1' },
                      value: {
                        kind: 'Array',
                        elements: [{ kind: 'Enum', variant_id: '0', fields: [{ kind: 'U8', value: '192' }] }],
                      },
                    },
                  ],
                },
              ],
            },
            // 2: Enum WithdrawMode { Instant, Deferred(Decimal) }
            {
              kind: 'Enum',
              variant_id: '15',
              fields: [
                {
                  kind: 'Map',
                  entries: [
                    { key: { kind: 'U8', value: '0' }, value: { kind: 'Array', elements: [] } },
                    {
                      key: { kind: 'U8', value: '1' },
                      value: {
                        kind: 'Array',
                        elements: [{ kind: 'Enum', variant_id: '0', fields: [{ kind: 'U8', value: '192' }] }],
                      },
                    },
                  ],
                },
              ],
            },
            // 3: Array<NonFungibleLocalId>
            {
              kind: 'Enum',
              variant_id: '13',
              fields: [{ kind: 'Enum', variant_id: '0', fields: [{ kind: 'U8', value: '194' }] }],
            },
            // 4: Tuple(Bucket, Bucket)
            {
              kind: 'Enum',
              variant_id: '14',
              fields: [
                {
                  kind: 'Array',
                  elements: [
                    { kind: 'Enum', variant_id: '0', fields: [{ kind: 'U8', value: '161' }] },
                    { kind: 'Enum', variant_id: '0', fields: [{ kind: 'U8', value: '161' }] },
                  ],
                },
              ],
            },
            // 5: Custom Reference GlobalTwoResourcePool
            {
              kind: 'Enum',
              variant_id: '17',
              fields: [{ kind: 'Enum', variant_id: '0', fields: [] }],
            },
          ],
        },
        {
          kind: 'Array',
          elements: [
            // 0 meta
            {
              kind: 'Tuple',
              fields: [
                { kind: 'Enum', variant_id: '1', fields: [{ kind: 'String', value: 'Complex_Input' }] },
                {
                  kind: 'Enum',
                  variant_id: '1',
                  fields: [
                    {
                      kind: 'Enum',
                      variant_id: '0',
                      fields: [
                        {
                          kind: 'Array',
                          elements: [
                            'flag',
                            'limit',
                            'note',
                            'token',
                            'deposit',
                            'badge',
                            'min_out',
                            'mode',
                            'ids',
                            'pair',
                            'pool',
                          ].map((v) => ({ kind: 'String', value: v })),
                        },
                      ],
                    },
                  ],
                },
              ],
            },
            // 1 meta: Option
            {
              kind: 'Tuple',
              fields: [
                { kind: 'Enum', variant_id: '1', fields: [{ kind: 'String', value: 'Option' }] },
                {
                  kind: 'Enum',
                  variant_id: '1',
                  fields: [
                    {
                      kind: 'Enum',
                      variant_id: '1',
                      fields: [
                        {
                          kind: 'Map',
                          entries: [
                            {
                              key: { kind: 'U8', value: '0' },
                              value: {
                                kind: 'Tuple',
                                fields: [
                                  { kind: 'Enum', variant_id: '1', fields: [{ kind: 'String', value: 'None' }] },
                                  { kind: 'Enum', variant_id: '0', fields: [] },
                                ],
                              },
                            },
                            {
                              key: { kind: 'U8', value: '1' },
                              value: {
                                kind: 'Tuple',
                                fields: [
                                  { kind: 'Enum', variant_id: '1', fields: [{ kind: 'String', value: 'Some' }] },
                                  { kind: 'Enum', variant_id: '0', fields: [] },
                                ],
                              },
                            },
                          ],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
            // 2 meta: WithdrawMode
            {
              kind: 'Tuple',
              fields: [
                { kind: 'Enum', variant_id: '1', fields: [{ kind: 'String', value: 'WithdrawMode' }] },
                {
                  kind: 'Enum',
                  variant_id: '1',
                  fields: [
                    {
                      kind: 'Enum',
                      variant_id: '1',
                      fields: [
                        {
                          kind: 'Map',
                          entries: [
                            {
                              key: { kind: 'U8', value: '0' },
                              value: {
                                kind: 'Tuple',
                                fields: [
                                  { kind: 'Enum', variant_id: '1', fields: [{ kind: 'String', value: 'Instant' }] },
                                  { kind: 'Enum', variant_id: '0', fields: [] },
                                ],
                              },
                            },
                            {
                              key: { kind: 'U8', value: '1' },
                              value: {
                                kind: 'Tuple',
                                fields: [
                                  { kind: 'Enum', variant_id: '1', fields: [{ kind: 'String', value: 'Deferred' }] },
                                  { kind: 'Enum', variant_id: '0', fields: [] },
                                ],
                              },
                            },
                          ],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
            // 3 meta: Array
            {
              kind: 'Tuple',
              fields: [
                { kind: 'Enum', variant_id: '0', fields: [] },
                { kind: 'Enum', variant_id: '0', fields: [] },
              ],
            },
            // 4 meta: Tuple(Bucket, Bucket)
            {
              kind: 'Tuple',
              fields: [
                { kind: 'Enum', variant_id: '0', fields: [] },
                { kind: 'Enum', variant_id: '0', fields: [] },
              ],
            },
            // 5 meta: Custom reference
            {
              kind: 'Tuple',
              fields: [
                { kind: 'Enum', variant_id: '1', fields: [{ kind: 'String', value: 'GlobalTwoResourcePool' }] },
                { kind: 'Enum', variant_id: '0', fields: [] },
              ],
            },
          ],
        },
        { kind: 'Array', elements: [] },
      ],
    };

    const parsed = parseSchema(richSchema);
    const [fn] = resolveBlueprintFunctions(
      {
        complex: {
          input: { type_id: { schema_hash: 'h1', local_type_id: { id: 0, kind: 'SchemaLocal' } } },
          receiver_info: { receiver: 'SelfRefMut' },
        },
      },
      { h1: parsed },
    );

    expect(fn.inputs?.map((i) => i.schema)).toEqual([
      { kind: 'bool' },
      { kind: 'int', type: 'U32' },
      { kind: 'string' },
      { kind: 'address', addressKind: 'resource' },
      { kind: 'bucket', bucketKind: 'fungible' },
      { kind: 'proof', proofKind: 'fungible' },
      { kind: 'option', inner: { kind: 'decimal' } },
      {
        kind: 'enum',
        name: 'WithdrawMode',
        variants: [
          { id: 0, name: 'Instant', fields: [] },
          { id: 1, name: 'Deferred', fields: [{ name: undefined, schema: { kind: 'decimal' } }] },
        ],
      },
      {
        kind: 'array',
        element: { kind: 'nonFungibleLocalId' },
        elementManifestType: 'NonFungibleLocalId',
      },
      {
        kind: 'tuple',
        name: undefined,
        fields: [
          { name: undefined, schema: { kind: 'bucket', bucketKind: 'any' } },
          { name: undefined, schema: { kind: 'bucket', bucketKind: 'any' } },
        ],
      },
      { kind: 'address', addressKind: 'component' },
    ]);
  });

  it('resolves NonFungibleGlobalId, Bytes, Map, ResourceOrNonFungible, AccessRule, OwnerRole, and extractMethodRoles', () => {
    const schemaNode: SborNode = {
      kind: 'Tuple',
      fields: [
        {
          kind: 'Array',
          elements: [
            // 0: Input tuple { nfgid, payload, balances, badge, rule, owner }
            {
              kind: 'Enum',
              variant_id: '14',
              fields: [
                {
                  kind: 'Array',
                  elements: [
                    { kind: 'Enum', variant_id: '0', fields: [{ kind: 'U8', value: '195' }] }, // NonFungibleGlobalId
                    { kind: 'Enum', variant_id: '0', fields: [{ kind: 'U8', value: '65' }] }, // Bytes
                    { kind: 'Enum', variant_id: '1', fields: [{ kind: 'U64', value: '1' }] }, // Map<Address, Decimal>
                    { kind: 'Enum', variant_id: '0', fields: [{ kind: 'U8', value: '228' }] }, // ResourceOrNonFungible
                    { kind: 'Enum', variant_id: '0', fields: [{ kind: 'U8', value: '224' }] }, // AccessRule
                    { kind: 'Enum', variant_id: '0', fields: [{ kind: 'U8', value: '230' }] }, // OwnerRole
                  ],
                },
              ],
            },
            // 1: Map<ResourceAddress(133), Decimal(192)>
            {
              kind: 'Enum',
              variant_id: '16',
              fields: [
                { kind: 'Enum', variant_id: '0', fields: [{ kind: 'U8', value: '133' }] },
                { kind: 'Enum', variant_id: '0', fields: [{ kind: 'U8', value: '192' }] },
              ],
            },
          ],
        },
        {
          kind: 'Array',
          elements: [
            {
              kind: 'Tuple',
              fields: [
                { kind: 'Enum', variant_id: '1', fields: [{ kind: 'String', value: 'Input' }] },
                {
                  kind: 'Enum',
                  variant_id: '1',
                  fields: [
                    {
                      kind: 'Enum',
                      variant_id: '0',
                      fields: [
                        {
                          kind: 'Array',
                          elements: ['nfgid', 'payload', 'balances', 'badge', 'rule', 'owner'].map((v) => ({
                            kind: 'String',
                            value: v,
                          })),
                        },
                      ],
                    },
                  ],
                },
              ],
            },
            {
              kind: 'Tuple',
              fields: [
                { kind: 'Enum', variant_id: '0', fields: [] },
                { kind: 'Enum', variant_id: '0', fields: [] },
              ],
            },
          ],
        },
        { kind: 'Array', elements: [] },
      ],
    };

    const parsed = parseSchema(schemaNode);
    const methodRoles = extractMethodRoles({
      method_roles: {
        method_accessibility_map: {
          cancel_royal_listing: { type: 'RoleProtected', allowed_roles: ['admin'] },
          fetch_auth_key: { type: 'Public' },
        },
      },
    });
    expect(methodRoles).toEqual({ cancel_royal_listing: ['admin'] });

    const [fn] = resolveBlueprintFunctions(
      {
        cancel_royal_listing: {
          input: { type_id: { schema_hash: 'h2', local_type_id: { id: 0, kind: 'SchemaLocal' } } },
          receiver_info: { receiver: 'SelfRefMut' },
        },
      },
      { h2: parsed },
      methodRoles,
    );

    expect(fn.allowedRoles).toEqual(['admin']);
    expect(fn.inputs?.map((i) => i.schema)).toEqual([
      { kind: 'nonFungibleGlobalId' },
      { kind: 'bytes' },
      {
        kind: 'map',
        key: { kind: 'address', addressKind: 'resource' },
        value: { kind: 'decimal' },
        keyManifestType: 'Address',
        valueManifestType: 'Decimal',
      },
      expect.objectContaining({ kind: 'enum', name: 'ResourceOrNonFungible' }),
      { kind: 'accessRule' },
      expect.objectContaining({ kind: 'enum', name: 'OwnerRole' }),
    ]);
  });
});
