// @vitest-environment node
/**
 * Verification for human-friendly `component-panel` argument compilation:
 * 1. Unit tests covering every plain-language type, validation, escaping, and static manifest validation.
 * 2. Live Radix Engine (`resim`) runs proving manifests built from plain inputs
 *    (numbers, Enum names, NonFungibleLocalId, Option, Arrays, Tuples, Buckets) actually commit on ledger.
 */
import { RadixEngineToolkit } from '@radixdlt/radix-engine-toolkit';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type ArgValue,
  buildComponentCallManifest,
  compileArgValue,
  defaultArgValue,
  extractAccessRuleBadges,
  findMatchingBadgeProofs,
  normalizeNonFungibleLocalId,
  resolveMethodRequiredBadges,
  type CompileContext,
} from '@/features/console/lib/component-panel-args';
import type { ArgSchema, BlueprintFunctionInput } from '@/features/console/lib/blueprint-schema';
import { createPoolManifest } from '@/features/console/lib/pool-manifests';
import {
  RESIM,
  ResimLedger,
  SIMULATOR_NETWORK_ID,
  SIM_XRD,
  expectCommitted,
  simulatorPackages,
  type ResimAccount,
} from '../helpers/resim';

const freshCtx = (sourceAccount: string | null = 'account_sim1cyvgx33089ukm2pl97pv4max0x40ruvfy4lt60yvya744cve475w0q'): CompileContext => ({
  sourceAccount,
  prelude: [],
  nextBucket: 1,
  nextProof: 1,
});

describe('component-panel plain argument compilation', () => {
  it('compiles primitives, plain integers with bounds checks, decimals, addresses, NFT IDs, and escaped strings', () => {
    expect(compileArgValue({ kind: 'bool' }, 'true', freshCtx())).toEqual({ expr: 'true' });
    expect(compileArgValue({ kind: 'bool' }, 'false', freshCtx())).toEqual({ expr: 'false' });

    expect(compileArgValue({ kind: 'string' }, 'Hola "Radix" \\ 1', freshCtx())).toEqual({
      expr: '"Hola \\"Radix\\" \\\\ 1"',
    });
    // Also idempotent if user pasted quoted string
    expect(compileArgValue({ kind: 'string' }, '"Ya con comillas"', freshCtx())).toEqual({
      expr: '"Ya con comillas"',
    });

    expect(compileArgValue({ kind: 'int', type: 'U8' }, '42', freshCtx())).toEqual({ expr: '42u8' });
    expect(compileArgValue({ kind: 'int', type: 'U8' }, '42u8', freshCtx())).toEqual({ expr: '42u8' });
    expect(compileArgValue({ kind: 'int', type: 'U8' }, '300', freshCtx()).error).toBe('out_of_range');
    expect(compileArgValue({ kind: 'int', type: 'I8' }, '-5', freshCtx())).toEqual({ expr: '-5i8' });
    expect(compileArgValue({ kind: 'int', type: 'U64' }, 'abc', freshCtx()).error).toBe('invalid_int');

    expect(compileArgValue({ kind: 'decimal' }, '15.25', freshCtx())).toEqual({ expr: 'Decimal("15.25")' });
    expect(compileArgValue({ kind: 'decimal', precise: true }, '0.00001', freshCtx())).toEqual({
      expr: 'PreciseDecimal("0.00001")',
    });
    expect(compileArgValue({ kind: 'decimal' }, 'not-a-number', freshCtx()).error).toBe('invalid_decimal');

    expect(compileArgValue({ kind: 'address', addressKind: 'resource' }, SIM_XRD, freshCtx())).toEqual({
      expr: `Address("${SIM_XRD}")`,
    });
    expect(compileArgValue({ kind: 'address', addressKind: 'any' }, 'not_an_address', freshCtx()).error).toBe('invalid_address');

    expect(normalizeNonFungibleLocalId('12')).toBe('#12#');
    expect(normalizeNonFungibleLocalId('<badge_1>')).toBe('<badge_1>');
    expect(compileArgValue({ kind: 'nonFungibleLocalId' }, '7', freshCtx())).toEqual({
      expr: 'NonFungibleLocalId("#7#")',
    });
  });

  it('compiles Option, named Enum with fields, Array, Tuple, Bucket, and Proof into valid manifests', async () => {
    const schemaList: BlueprintFunctionInput[] = [
      { name: 'ok', typeHint: 'Bool', schema: { kind: 'bool' } },
      { name: 'note', typeHint: 'String', schema: { kind: 'string' } },
      {
        name: 'opt_fee',
        typeHint: 'Option',
        schema: { kind: 'option', inner: { kind: 'decimal', precise: true } },
      },
      {
        name: 'strategy',
        typeHint: 'WithdrawMode',
        schema: {
          kind: 'enum',
          name: 'WithdrawMode',
          variants: [
            { id: 0, name: 'Instant', fields: [] },
            { id: 1, name: 'Limit', fields: [{ name: 'max', schema: { kind: 'int', type: 'U64' } }] },
          ],
        },
      },
      {
        name: 'tags',
        typeHint: 'Array',
        schema: { kind: 'array', element: { kind: 'string' }, elementManifestType: 'String' },
      },
      {
        name: 'badge',
        typeHint: 'Proof',
        schema: { kind: 'proof', proofKind: 'fungible' },
      },
    ];

    const values = schemaList.map((i) => defaultArgValue(i.schema!));
    values[0] = 'true';
    values[1] = 'Hello';
    values[2] = { enabled: true, value: '1.5' };
    values[3] = { variantId: 1, fields: ['99'] };
    values[4] = ['alpha', 'beta'];
    values[5] = { mode: 'fungible', resourceAddress: SIM_XRD, amount: '1', nftIds: '' };

    const built = buildComponentCallManifest({
      blueprint: {
        componentAddress: 'component_sim1cptxxxxxxxxxfaucetxxxxxxxxx000527798379xxxxxxxxxhkrefh',
        packageAddress: 'package_sim1pkgxxxxxxxxxresrcexxxxxxxxx000538436477xxxxxxxxxresrce',
        blueprintName: 'Demo',
      },
      fn: { name: 'submit', receiver: 'mutMethod' },
      inputs: schemaList,
      values,
      options: {
        sourceAccount: 'account_sim1cyvgx33089ukm2pl97pv4max0x40ruvfy4lt60yvya744cve475w0q',
        depositAccount: 'account_sim1cyvgx33089ukm2pl97pv4max0x40ruvfy4lt60yvya744cve475w0q',
      },
    });

    expect(built.complete).toBe(true);
    expect(built.errors).toEqual({});
    expect(built.manifest).toContain('"create_proof_of_amount"');
    expect(built.manifest).toContain('POP_FROM_AUTH_ZONE');
    expect(built.manifest).toContain('Enum<1u8>(PreciseDecimal("1.5"))');
    expect(built.manifest).toContain('Enum<1u8>(99u64)');
    expect(built.manifest).toContain('Array<String>("alpha", "beta")');
    expect(built.manifest).toContain('Proof("proof_1")');

    // Static validation via Radix Engine Toolkit returns { kind: 'Valid' }
    await expect(
      RadixEngineToolkit.TransactionManifest.staticallyValidate(
        { instructions: { kind: 'String', value: built.manifest }, blobs: [] },
        SIMULATOR_NETWORK_ID,
      ),
    ).resolves.toEqual({ kind: 'Valid' });
  });

  it('compiles NonFungibleGlobalId, Bytes, Map, AccessRule, and matches wallet NFT badges across accounts (Trove recovery)', async () => {
    // Auto-splits pasted NFGID string, supports plain numbers, <Trove_Creator_Key>, and {ruid}
    expect(
      compileArgValue(
        { kind: 'nonFungibleGlobalId' },
        { resourceAddress: `${SIM_XRD}:#1#`, localId: '' },
        freshCtx(),
      ),
    ).toEqual({ expr: `NonFungibleGlobalId("${SIM_XRD}:#1#")` });

    expect(
      compileArgValue(
        { kind: 'nonFungibleGlobalId' },
        { resourceAddress: SIM_XRD, localId: '<Trove_Creator_Key>' },
        freshCtx(),
      ),
    ).toEqual({ expr: `NonFungibleGlobalId("${SIM_XRD}:<Trove_Creator_Key>")` });

    // Bytes
    expect(compileArgValue({ kind: 'bytes' }, '0x0A1B', freshCtx())).toEqual({ expr: 'Bytes("0a1b")' });
    expect(compileArgValue({ kind: 'bytes' }, '0abc', freshCtx())).toEqual({ expr: 'Bytes("0abc")' });
    expect(compileArgValue({ kind: 'bytes' }, '0ab', freshCtx()).error).toBe('invalid_hex');

    // Map<Address, Decimal>
    expect(
      compileArgValue(
        {
          kind: 'map',
          key: { kind: 'address', addressKind: 'resource' },
          value: { kind: 'decimal' },
          keyManifestType: 'Address',
          valueManifestType: 'Decimal',
        },
        [{ key: SIM_XRD, value: '12.5' }],
        freshCtx(),
      ),
    ).toEqual({ expr: `Map<Address, Decimal>(Address("${SIM_XRD}") => Decimal("12.5"))` });

    // Extract required NFT badge from Trove Pro OpenTrader Gateway role_assignments & match in wallet
    const keyRes = 'resource_sim1nfjjd5xg9yddkjs3z056jmeh83dlhpf9essya9e5u5z2drnurrkldd';
    const ruid = '{cf8dae6431d4f5c0-a1b26ee178ed9ae8-fce0391e20ad919e-a18ac61945cf2ca4}';
    const badges = extractAccessRuleBadges({
      type: 'Protected',
      access_rule: {
        type: 'ProofRule',
        proof_rule: {
          type: 'Require',
          requirement: {
            type: 'NonFungible',
            non_fungible: {
              resource_address: keyRes,
              local_id: { simple_rep: ruid },
            },
          },
        },
      },
    });
    expect(badges).toEqual([{ resourceAddress: keyRes, nonFungibleId: ruid }]);

    const required = resolveMethodRequiredBadges(['admin'], {
      ownerBadges: [],
      roleBadges: { admin: badges },
    });
    const acc1 = 'account_sim1c956qr3kxlgypxwst89j9yf24tjc7zxd4up38x37zr6q4jxdx9rhma';
    const acc2 = 'account_sim1c83r6qw6jsqq2dw37l0uhf0ndp87qw27t6x8p53k0h3e2v2ea2mekw';
    const match = findMatchingBadgeProofs(
      required,
      {
        [acc1]: { fungibles: [], nonFungibles: [] },
        [acc2]: {
          fungibles: [],
          nonFungibles: [{ resourceAddress: keyRes, name: 'Outpost Key', ids: [ruid] }],
        },
      },
      acc1,
    );
    expect(match.missing).toEqual([]);
    expect(match.matched).toEqual([
      { accountAddress: acc2, resourceAddress: keyRes, nonFungibleId: ruid },
    ]);

    const openTraderCancel = buildComponentCallManifest({
      blueprint: {
        componentAddress: 'component_sim1cptxxxxxxxxxfaucetxxxxxxxxx000527798379xxxxxxxxxhkrefh',
        packageAddress: 'package_sim1pkgxxxxxxxxxresrcexxxxxxxxx000538436477xxxxxxxxxresrce',
        blueprintName: 'OpenTrader',
      },
      fn: { name: 'cancel_royal_listing', receiver: 'mutMethod' },
      inputs: [{ name: 'nfgid', typeHint: 'NonFungibleGlobalId', schema: { kind: 'nonFungibleGlobalId' } }],
      values: [{ resourceAddress: keyRes, localId: '#1#' }],
      options: { proofs: match.matched, sourceAccount: acc1, depositAccount: acc1 },
    });
    expect(openTraderCancel.complete).toBe(true);
    expect(openTraderCancel.manifest).toContain('"create_proof_of_non_fungibles"');
    expect(openTraderCancel.manifest).toContain(ruid);
    expect(openTraderCancel.manifest).toContain(`NonFungibleGlobalId("${keyRes}:#1#")`);
    await expect(
      RadixEngineToolkit.TransactionManifest.staticallyValidate(
        { instructions: { kind: 'String', value: openTraderCancel.manifest }, blobs: [] },
        SIMULATOR_NETWORK_ID,
      ),
    ).resolves.toEqual({ kind: 'Valid' });
  });
});

describe.skipIf(!RESIM)('component-panel manifests executed end-to-end on resim', () => {
  let ledger: ResimLedger;
  let alice: ResimAccount;
  let bob: ResimAccount;
  let tokenA = '';
  let tokenB = '';
  let tokenC = '';
  let nftAddr = '';
  let packages: Awaited<ReturnType<typeof simulatorPackages>>;

  beforeAll(async () => {
    packages = await simulatorPackages();
    ledger = new ResimLedger();
    alice = ledger.newAccount();
    bob = ledger.newAccount();
    ledger.use(alice);
    tokenA = ledger.newToken('10000', 'Alpha');
    tokenB = ledger.newToken('10000', 'Beta');
    tokenC = ledger.newToken('10000', 'Gamma');
    const nftOut = ledger.exec('new-simple-badge', '--name', 'PassNFT');
    nftAddr = nftOut.match(/NonFungibleGlobalId: (resource_sim1\w+):/)![1];
  });

  afterAll(() => ledger?.dispose());

  it('commits Account methods using plain Decimal, Enum, U32, NonFungibleLocalId, Array, Option and Bucket', () => {
    ledger.use(alice);

    // 1. Enum (Allowed / Disallowed) on bob's account
    ledger.use(bob);
    const setPref = buildComponentCallManifest({
      blueprint: {
        componentAddress: bob.address,
        packageAddress: packages.resource,
        blueprintName: 'Account',
      },
      fn: { name: 'set_resource_preference', receiver: 'mutMethod' },
      inputs: [
        { name: 'resource_address', typeHint: 'Address', schema: { kind: 'address', addressKind: 'resource' } },
        {
          name: 'resource_preference',
          typeHint: 'ResourcePreference',
          schema: {
            kind: 'enum',
            name: 'ResourcePreference',
            variants: [
              { id: 0, name: 'Allowed', fields: [] },
              { id: 1, name: 'Disallowed', fields: [] },
            ],
          },
        },
      ],
      values: [tokenA, { variantId: 0, fields: [] }],
      options: { sourceAccount: bob.address, depositAccount: bob.address },
    });
    expect(setPref.complete).toBe(true);
    expectCommitted(ledger.run(setPref.manifest, bob.address), setPref.manifest);

    // 2. Bucket (fungible) + Option<ResourceOrNonFungible>::None via Account::try_deposit_or_abort
    ledger.use(alice);
    const sendFungible = buildComponentCallManifest({
      blueprint: {
        componentAddress: bob.address,
        packageAddress: packages.resource,
        blueprintName: 'Account',
      },
      fn: { name: 'try_deposit_or_abort', receiver: 'mutMethod' },
      inputs: [
        { name: 'bucket', typeHint: 'Bucket', schema: { kind: 'bucket', bucketKind: 'any' } },
        {
          name: 'authorized_depositor_badge',
          typeHint: 'Option',
          schema: { kind: 'option', inner: { kind: 'raw', typeHint: 'ResourceOrNonFungible' } },
        },
      ],
      values: [
        { mode: 'fungible', resourceAddress: tokenA, amount: '25.5', nftIds: '' },
        { enabled: false, value: '' },
      ],
      options: { sourceAccount: alice.address, depositAccount: alice.address },
    });
    expect(sendFungible.complete).toBe(true);
    expectCommitted(ledger.run(sendFungible.manifest, alice.address), sendFungible.manifest);
    expect(ledger.balance(bob.address, tokenA)).toBe('25.5');

    // 3. Account::create_proof_of_amount with plain Address + Decimal, then create_proof_of_non_fungibles with plain ['1']
    ledger.use(bob);
    const proofOfAmount = buildComponentCallManifest({
      blueprint: {
        componentAddress: bob.address,
        packageAddress: packages.resource,
        blueprintName: 'Account',
      },
      fn: { name: 'create_proof_of_amount', receiver: 'method' },
      inputs: [
        { name: 'resource_address', typeHint: 'Address', schema: { kind: 'address', addressKind: 'resource' } },
        { name: 'amount', typeHint: 'Decimal', schema: { kind: 'decimal' } },
      ],
      values: [tokenA, '5'],
      options: { sourceAccount: bob.address, depositAccount: null },
    });
    expectCommitted(ledger.run(proofOfAmount.manifest, bob.address), proofOfAmount.manifest);

    ledger.use(alice);

    const createNftProof = buildComponentCallManifest({
      blueprint: {
        componentAddress: alice.address,
        packageAddress: packages.resource,
        blueprintName: 'Account',
      },
      fn: { name: 'create_proof_of_non_fungibles', receiver: 'method' },
      inputs: [
        { name: 'resource_address', typeHint: 'Address', schema: { kind: 'address', addressKind: 'resource' } },
        {
          name: 'ids',
          typeHint: 'Array',
          schema: {
            kind: 'array',
            element: { kind: 'nonFungibleLocalId' },
            elementManifestType: 'NonFungibleLocalId',
          },
        },
      ],
      values: [nftAddr, ['1']],
      options: { sourceAccount: alice.address, depositAccount: null },
    });
    expectCommitted(ledger.run(createNftProof.manifest, alice.address), createNftProof.manifest);

    const sendNft = buildComponentCallManifest({
      blueprint: {
        componentAddress: bob.address,
        packageAddress: packages.resource,
        blueprintName: 'Account',
      },
      fn: { name: 'try_deposit_or_abort', receiver: 'mutMethod' },
      inputs: [
        { name: 'bucket', typeHint: 'Bucket', schema: { kind: 'bucket', bucketKind: 'nonFungible' } },
        {
          name: 'authorized_depositor_badge',
          typeHint: 'Option',
          schema: { kind: 'option', inner: { kind: 'raw', typeHint: 'ResourceOrNonFungible' } },
        },
      ],
      values: [
        { mode: 'nonFungible', resourceAddress: nftAddr, amount: '', nftIds: '1' },
        { enabled: false, value: '' },
      ],
      options: { sourceAccount: alice.address, depositAccount: alice.address },
    });
    expectCommitted(ledger.run(sendNft.manifest, alice.address), sendNft.manifest);
    expect(ledger.show(bob.address)).toContain(nftAddr);

    // 4. Array<NonFungibleLocalId> with plain '1' verified on Bob via Account::create_proof_of_non_fungibles
    ledger.use(bob);
    const bobProveNft = buildComponentCallManifest({
      blueprint: {
        componentAddress: bob.address,
        packageAddress: packages.resource,
        blueprintName: 'Account',
      },
      fn: { name: 'create_proof_of_non_fungibles', receiver: 'method' },
      inputs: [
        { name: 'resource_address', typeHint: 'Address', schema: { kind: 'address', addressKind: 'resource' } },
        {
          name: 'ids',
          typeHint: 'Array',
          schema: {
            kind: 'array',
            element: { kind: 'nonFungibleLocalId' },
            elementManifestType: 'NonFungibleLocalId',
          },
        },
      ],
      values: [nftAddr, ['1']],
      options: { sourceAccount: bob.address, depositAccount: null },
    });
    expectCommitted(ledger.run(bobProveNft.manifest, bob.address), bobProveNft.manifest);
  });

  it('commits TwoResourcePool (Tuple<Bucket, Bucket> + Decimal + Enum + Proof) and MultiResourcePool (Array<Bucket>)', () => {
    ledger.use(alice);
    const twoPoolInit = createPoolManifest({
      account: alice.address,
      kind: 'two',
      resources: [tokenA, tokenB],
      manager: { mode: 'newBadge', badgeName: 'PoolMgr' },
      packages,
    });
    const twoRun = ledger.run(twoPoolInit, alice.address);
    expectCommitted(twoRun, twoPoolInit);
    const twoPool = twoRun.newEntities.find((a) => a.startsWith('pool_'))!;
    const [twoBadge, twoLp] = twoRun.newEntities.filter((a) => a.startsWith('resource_sim1'));

    const proof = { accountAddress: alice.address, resourceAddress: twoBadge };
    const tupleSchema: ArgSchema = {
      kind: 'tuple',
      fields: [
        { schema: { kind: 'bucket', bucketKind: 'fungible' } },
        { schema: { kind: 'bucket', bucketKind: 'fungible' } },
      ],
    };
    const contributeTwo = buildComponentCallManifest({
      blueprint: { componentAddress: twoPool, packageAddress: packages.pool, blueprintName: 'TwoResourcePool' },
      fn: { name: 'contribute', receiver: 'mutMethod' },
      inputs: [{ name: 'buckets', typeHint: 'Tuple', schema: tupleSchema }],
      values: [
        [
          { mode: 'fungible', resourceAddress: tokenA, amount: '100', nftIds: '' },
          { mode: 'fungible', resourceAddress: tokenB, amount: '100', nftIds: '' },
        ],
      ],
      options: { proof, sourceAccount: alice.address, depositAccount: alice.address },
    });
    expectCommitted(ledger.run(contributeTwo.manifest, alice.address), contributeTwo.manifest);
    expect(Number(ledger.balance(alice.address, twoLp))).toBeGreaterThan(0);

    const quoteTwo = buildComponentCallManifest({
      blueprint: { componentAddress: twoPool, packageAddress: packages.pool, blueprintName: 'TwoResourcePool' },
      fn: { name: 'get_redemption_value', receiver: 'method' },
      inputs: [{ name: 'amount_of_pool_units', typeHint: 'Decimal', schema: { kind: 'decimal' } }],
      values: ['10'],
      options: { sourceAccount: alice.address, depositAccount: null },
    });
    expectCommitted(ledger.run(quoteTwo.manifest, alice.address), quoteTwo.manifest);

    const protectedWithdrawTwo = buildComponentCallManifest({
      blueprint: { componentAddress: twoPool, packageAddress: packages.pool, blueprintName: 'TwoResourcePool' },
      fn: { name: 'protected_withdraw', receiver: 'mutMethod' },
      inputs: [
        { name: 'resource_address', typeHint: 'Address', schema: { kind: 'address', addressKind: 'resource' } },
        { name: 'amount', typeHint: 'Decimal', schema: { kind: 'decimal' } },
        {
          name: 'withdraw_strategy',
          typeHint: 'WithdrawStrategy',
          schema: {
            kind: 'enum',
            name: 'WithdrawStrategy',
            variants: [
              { id: 0, name: 'Exact', fields: [] },
              { id: 1, name: 'Rounded', fields: [] },
            ],
          },
        },
      ],
      values: [tokenA, '5', { variantId: 0, fields: [] }],
      options: { proof, sourceAccount: alice.address, depositAccount: alice.address },
    });
    expectCommitted(ledger.run(protectedWithdrawTwo.manifest, alice.address), protectedWithdrawTwo.manifest);

    const redeemTwo = buildComponentCallManifest({
      blueprint: { componentAddress: twoPool, packageAddress: packages.pool, blueprintName: 'TwoResourcePool' },
      fn: { name: 'redeem', receiver: 'mutMethod' },
      inputs: [{ name: 'bucket', typeHint: 'Bucket', schema: { kind: 'bucket', bucketKind: 'fungible' } }],
      values: [{ mode: 'fungible', resourceAddress: twoLp, amount: '10', nftIds: '' }],
      options: { sourceAccount: alice.address, depositAccount: alice.address },
    });
    expectCommitted(ledger.run(redeemTwo.manifest, alice.address), redeemTwo.manifest);

    // MultiResourcePool contribute(Array<Bucket>)
    const multiPoolInit = createPoolManifest({
      account: alice.address,
      kind: 'multi',
      resources: [tokenA, tokenB, tokenC],
      manager: { mode: 'newBadge', badgeName: 'MultiMgr' },
      packages,
    });
    const multiRun = ledger.run(multiPoolInit, alice.address);
    expectCommitted(multiRun, multiPoolInit);
    const multiPool = multiRun.newEntities.find((a) => a.startsWith('pool_'))!;
    const [multiBadge] = multiRun.newEntities.filter((a) => a.startsWith('resource_sim1'));

    const contributeMulti = buildComponentCallManifest({
      blueprint: { componentAddress: multiPool, packageAddress: packages.pool, blueprintName: 'MultiResourcePool' },
      fn: { name: 'contribute', receiver: 'mutMethod' },
      inputs: [
        {
          name: 'buckets',
          typeHint: 'Array',
          schema: {
            kind: 'array',
            element: { kind: 'bucket', bucketKind: 'fungible' },
            elementManifestType: 'Bucket',
          },
        },
      ],
      values: [
        [
          { mode: 'fungible', resourceAddress: tokenA, amount: '50', nftIds: '' },
          { mode: 'fungible', resourceAddress: tokenB, amount: '50', nftIds: '' },
          { mode: 'fungible', resourceAddress: tokenC, amount: '50', nftIds: '' },
        ],
      ],
      options: {
        proof: { accountAddress: alice.address, resourceAddress: multiBadge },
        sourceAccount: alice.address,
        depositAccount: alice.address,
      },
    });
    expectCommitted(ledger.run(contributeMulti.manifest, alice.address), contributeMulti.manifest);
  });

  it('commits OwnerRole/AccessRule, ResourceOrNonFungible, and auto-resolved NFT badge proof on resim', () => {
    ledger.use(alice);
    const knownPkg = packages.resource;

    // 1. Account::add_authorized_depositor with NonFungibleGlobalId & ResourceOrNonFungible
    const addNftDepositor = buildComponentCallManifest({
      blueprint: { componentAddress: alice.address, packageAddress: knownPkg, blueprintName: 'Account' },
      fn: { name: 'add_authorized_depositor', receiver: 'mutMethod' },
      inputs: [
        {
          name: 'badge',
          typeHint: 'ResourceOrNonFungible',
          schema: {
            kind: 'enum',
            name: 'ResourceOrNonFungible',
            variants: [
              { id: 0, name: 'NonFungible', fields: [{ name: 'id', schema: { kind: 'nonFungibleGlobalId' } }] },
              { id: 1, name: 'Resource', fields: [{ name: 'resource', schema: { kind: 'address', addressKind: 'resource' } }] },
            ],
          },
        },
      ],
      values: [{ variantId: 0, fields: [{ resourceAddress: nftAddr, localId: '1' }] }],
      options: { sourceAccount: alice.address, depositAccount: null },
    });
    expect(addNftDepositor.complete).toBe(true);
    expectCommitted(ledger.run(addNftDepositor.manifest, alice.address), addNftDepositor.manifest);

    // 2. TwoResourcePool::instantiate guarded by a specific NonFungible badge (AccessRule NonFungible + OwnerRole Fixed)
    const createNftPool = buildComponentCallManifest({
      blueprint: { componentAddress: alice.address, packageAddress: packages.pool, blueprintName: 'TwoResourcePool' },
      fn: { name: 'instantiate', receiver: 'function' },
      inputs: [
        {
          name: 'owner_role',
          typeHint: 'OwnerRole',
          schema: {
            kind: 'enum',
            name: 'OwnerRole',
            variants: [
              { id: 0, name: 'None', fields: [] },
              { id: 1, name: 'Fixed', fields: [{ name: 'rule', schema: { kind: 'accessRule' } }] },
              { id: 2, name: 'Updatable', fields: [{ name: 'rule', schema: { kind: 'accessRule' } }] },
            ],
          },
        },
        { name: 'pool_manager_rule', typeHint: 'AccessRule', schema: { kind: 'accessRule' } },
        {
          name: 'resource_addresses',
          typeHint: 'Tuple',
          schema: {
            kind: 'tuple',
            fields: [
              { schema: { kind: 'address', addressKind: 'resource' } },
              { schema: { kind: 'address', addressKind: 'resource' } },
            ],
          },
        },
        {
          name: 'address_reservation',
          typeHint: 'Option',
          schema: { kind: 'option', inner: { kind: 'raw', typeHint: 'AddressReservation' } },
        },
      ],
      values: [
        { variantId: 1, fields: [{ mode: 'allowAll', resourceAddress: '', localId: '' }] },
        { mode: 'nonFungible', resourceAddress: nftAddr, localId: '1' },
        [tokenA, tokenB],
        { enabled: false, value: '' },
      ],
      options: { sourceAccount: alice.address, depositAccount: null },
    });
    expect(createNftPool.complete).toBe(true);
    const poolRun = ledger.run(createNftPool.manifest, alice.address);
    expectCommitted(poolRun, createNftPool.manifest);
    const nftGuardedPool = poolRun.newEntities.find((a) => a.startsWith('pool_'))!;

    // Calling protected contribute WITHOUT badge proof must fail AuthError on resim
    const contributionInputs: BlueprintFunctionInput[] = [
      {
        name: 'buckets',
        typeHint: 'Tuple',
        schema: {
          kind: 'tuple',
          fields: [
            { schema: { kind: 'bucket', bucketKind: 'fungible' } },
            { schema: { kind: 'bucket', bucketKind: 'fungible' } },
          ],
        },
      },
    ];
    const contributionValues: ArgValue[] = [
      [
        { mode: 'fungible', resourceAddress: tokenA, amount: '20', nftIds: '' },
        { mode: 'fungible', resourceAddress: tokenB, amount: '20', nftIds: '' },
      ],
    ];
    const unauthed = buildComponentCallManifest({
      blueprint: { componentAddress: nftGuardedPool, packageAddress: packages.pool, blueprintName: 'TwoResourcePool' },
      fn: { name: 'contribute', receiver: 'mutMethod' },
      inputs: contributionInputs,
      values: contributionValues,
      options: { sourceAccount: alice.address, depositAccount: alice.address },
    });
    expect(ledger.run(unauthed.manifest, alice.address).committed).toBe(false);

    // Resolving the required NFT badge (#1# in alice, while preferredAccount=bob) attaches proof and commits
    // Note: pass alice back the NFT from bob if bob received it in earlier test; check who owns nftAddr:#1#
    // Earlier test moved nftAddr:#1# from alice -> bob, so mint a fresh NFT badge owned by alice or sign as bob:
    const badge2Out = ledger.exec('new-simple-badge', '--name', 'PoolKey2');
    const nftBadge2 = badge2Out.match(/NonFungibleGlobalId: (resource_sim1\w+):/)![1];

    // Create another pool guarded specifically by nftBadge2:#1# so alice owns the key
    const pool2Run = ledger.run(
      buildComponentCallManifest({
        blueprint: { componentAddress: alice.address, packageAddress: packages.pool, blueprintName: 'TwoResourcePool' },
        fn: { name: 'instantiate', receiver: 'function' },
        inputs: [
          {
            name: 'owner_role',
            typeHint: 'OwnerRole',
            schema: {
              kind: 'enum',
              name: 'OwnerRole',
              variants: [
                { id: 0, name: 'None', fields: [] },
                { id: 1, name: 'Fixed', fields: [{ name: 'rule', schema: { kind: 'accessRule' } }] },
              ],
            },
          },
          { name: 'pool_manager_rule', typeHint: 'AccessRule', schema: { kind: 'accessRule' } },
          {
            name: 'resource_addresses',
            typeHint: 'Tuple',
            schema: {
              kind: 'tuple',
              fields: [
                { schema: { kind: 'address', addressKind: 'resource' } },
                { schema: { kind: 'address', addressKind: 'resource' } },
              ],
            },
          },
          {
            name: 'address_reservation',
            typeHint: 'Option',
            schema: { kind: 'option', inner: { kind: 'raw', typeHint: 'AddressReservation' } },
          },
        ],
        values: [
          { variantId: 0, fields: [] },
          { mode: 'nonFungible', resourceAddress: nftBadge2, localId: '1' },
          [tokenA, tokenB],
          { enabled: false, value: '' },
        ],
        options: { sourceAccount: alice.address, depositAccount: null },
      }).manifest,
      alice.address,
    );
    expectCommitted(pool2Run);
    const pool2 = pool2Run.newEntities.find((a) => a.startsWith('pool_'))!;

    const requiredBadges = resolveMethodRequiredBadges(['pool_manager_role'], {
      ownerBadges: [],
      roleBadges: {
        pool_manager_role: [{ resourceAddress: nftBadge2, nonFungibleId: '#1#' }],
      },
    });
    const { matched, missing } = findMatchingBadgeProofs(
      requiredBadges,
      {
        [bob.address]: { fungibles: [], nonFungibles: [] },
        [alice.address]: {
          fungibles: [],
          nonFungibles: [{ resourceAddress: nftBadge2, name: 'PoolKey2', ids: ['#1#'] }],
        },
      },
      bob.address,
    );
    expect(missing).toEqual([]);
    expect(matched).toHaveLength(1);

    const authed = buildComponentCallManifest({
      blueprint: { componentAddress: pool2, packageAddress: packages.pool, blueprintName: 'TwoResourcePool' },
      fn: { name: 'contribute', receiver: 'mutMethod' },
      inputs: contributionInputs,
      values: contributionValues,
      options: { proofs: matched, sourceAccount: alice.address, depositAccount: alice.address },
    });
    expectCommitted(ledger.run(authed.manifest, alice.address), authed.manifest);
  });
});
