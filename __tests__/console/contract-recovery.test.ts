// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import {
  buildRecoveryBatches,
  buildRecoveryManifest,
  FLY_MARKET_BUNDLES_KVS,
  FLY_MARKET_COMPONENT,
  FLY_MARKET_LISTINGS_KVS,
  LEMONEX_COMPONENT,
  LEMONEX_LISTINGS_KVS,
  RADLAND_CARD_RESOURCE,
  RADLAND_COMPONENT,
  RADLAND_PROPOSALS_KVS,
  scanFlyMarket,
  scanLemonex,
  scanRecoverableAssets,
  scanTroveMarketplace,
  TROVE_BARTER_PACKAGE,
  TROVE_BARTER_V1_PACKAGE,
  TROVE_CREATOR_KEY_ID,
  TROVE_PARTNER_KEY_ID,
  TROVE_PRO_KEY_RESOURCE,
  verifyAndSplitRecoveryBatches,
  WARPIE_CLAIMS_KVS,
  WARPIE_DROPS_KVS,
  XRDEGEN_COMPONENT,
  XRDEGEN_KEY_RESOURCE,
  XRDEGEN_LISTINGS_KVS,
  type RecoveryItem,
} from '@/features/console/lib/contract-recovery';
import { matchesConsoleTool } from '@/features/console/lib/tool-search';
import en from '@/features/console/locales/en.json';
import es from '@/features/console/locales/es.json';
import type { GatewayPost } from '@/features/console/lib/resource-holders';

const ACCOUNT = 'account_rdx16xtestaccount000000000000000000000000000000000000000';
const ORIGINAL_OUTPOST_ACCOUNT = 'account_rdx16xoriginaloutpost00000000000000000000000000000000';
const HUB = 'component_rdx1czhub000000000000000000000000000000000000000000000000';
const HUB_LISTINGS_KVS = 'internal_keyvaluestore_rdx1krhublistings00000000000000000000000000000';
const BARTER_KEY_RES = 'resource_rdx1n2barterkey000000000000000000000000000000000000000000';
const BARTER_COMP = 'component_rdx1cqbarter0000000000000000000000000000000000000000000';
const NON_BARTER_COMP = 'component_rdx1cqother00000000000000000000000000000000000000000000';
const BARTER_VAULT_NFT = 'internal_vault_rdx1barternft000000000000000000000000000000000000';
const BARTER_VAULT_FT = 'internal_vault_rdx1barterft0000000000000000000000000000000000000';
const RADLAND_VAULT = 'internal_vault_rdx1radland0000000000000000000000000000000000000';
const WARPIE_VAULT = 'internal_vault_rdx1warpie00000000000000000000000000000000000000';
const WARPIE_BADGE = 'resource_rdx1t4warpiebadge00000000000000000000000000000000000000';

const COL_SCORPION = 'resource_rdx1n2scorpion0000000000000000000000000000000000000000';
const COL_BARTER_NFT = 'resource_rdx1n2barternft00000000000000000000000000000000000000';
const COL_BARTER_FT = 'resource_rdx1t4barterft000000000000000000000000000000000000000';
const COL_RADLAND = 'resource_rdx1n2radlandcol000000000000000000000000000000000000';
const COL_XRDEGEN = 'resource_rdx1n2xrdegencol000000000000000000000000000000000000';
const COL_WARPIE = 'resource_rdx1n2warpiecol00000000000000000000000000000000000000';
const COL_WARPIE_CLAIM = 'resource_rdx1n2warpieclaim000000000000000000000000000000000';

function createMockGateway(): GatewayPost {
  return vi.fn(async (path: string, body: Record<string, unknown>) => {
    if (path === '/state/entity/details') {
      const addresses = (body.addresses as string[]) ?? [];
      if (addresses[0] === ACCOUNT) {
        return {
          ledger_state: { state_version: 600_000_000 },
          items: [
            {
              address: ACCOUNT,
              non_fungible_resources: {
                items: [
                  {
                    resource_address: TROVE_PRO_KEY_RESOURCE,
                    vaults: { items: [{ vault_address: 'v_tp', items: ['{key_1}'], next_cursor: 'c_tp_vault' }] },
                  },
                  {
                    resource_address: RADLAND_CARD_RESOURCE,
                    vaults: { items: [{ vault_address: 'v_rl', items: ['#10#'] }] },
                  },
                ],
                next_cursor: 'c_acct_nf',
              },
            },
          ],
        };
      }

      const items = addresses.map((addr) => {
        if (addr === HUB) {
          return {
            address: HUB,
            details: {
              state: {
                fields: [
                  { field_name: 'listings', value: HUB_LISTINGS_KVS },
                  { field_name: 'my_account', value: ORIGINAL_OUTPOST_ACCOUNT },
                ],
              },
            },
          };
        }
        if (addr === NON_BARTER_COMP) {
          return { address: NON_BARTER_COMP, details: { package_address: 'package_rdx1other', blueprint_name: 'Other' } };
        }
        if (addr === BARTER_COMP) {
          return {
            address: BARTER_COMP,
            details: {
              package_address: TROVE_BARTER_PACKAGE,
              blueprint_name: 'Barter',
              state: {
                fields: [
                  {
                    field_name: 'creator_vaults',
                    entries: [
                      { key: { value: COL_BARTER_NFT }, value: { value: BARTER_VAULT_NFT } },
                      { key: { value: COL_BARTER_FT }, value: { value: BARTER_VAULT_FT } },
                    ],
                  },
                ],
              },
            },
          };
        }
        if (addr === BARTER_VAULT_NFT) {
          return { address: BARTER_VAULT_NFT, details: { balance: { items: ['#44#'] } } };
        }
        if (addr === BARTER_VAULT_FT) {
          return { address: BARTER_VAULT_FT, details: { balance: { amount: '25.5', items: [] } } };
        }
        if (addr === RADLAND_COMPONENT) {
          return {
            address: RADLAND_COMPONENT,
            details: { state: { fields: [{ field_name: 'next_proposal_ndx', value: '56885' }] } },
          };
        }
        if (addr === RADLAND_VAULT) {
          return { address: RADLAND_VAULT, details: { balance: { items: ['#7#'] } } };
        }
        if (addr === WARPIE_VAULT) {
          return { address: WARPIE_VAULT, details: { balance: { items: ['#101#', '#102#'] } } };
        }
        return {
          address: addr,
          metadata: {
            items: [{ key: 'name', value: { typed: { value: `Name:${addr.slice(0, 14)}` } } }],
          },
        };
      });
      return { ledger_state: { state_version: 600_000_000 }, items };
    }

    if (path === '/state/entity/page/non-fungibles/') {
      return {
        items: [
          {
            resource_address: BARTER_KEY_RES,
            vaults: { items: [{ vault_address: 'v_barter', items: [TROVE_CREATOR_KEY_ID] }] },
          },
          {
            resource_address: XRDEGEN_KEY_RESOURCE,
            vaults: { items: [{ vault_address: 'v_xrd', items: ['#909#', '#910#'] }] },
          },
        ],
        next_cursor: null,
      };
    }

    if (path === '/state/entity/page/non-fungible-vault/ids') {
      return { items: ['{key_2}'], next_cursor: null };
    }

    if (path === '/state/non-fungible/data' && body.resource_address === TROVE_PRO_KEY_RESOURCE) {
      return {
        non_fungible_ids: [
          {
            non_fungible_id: '{key_1}',
            data: {
              programmatic_json: {
                fields: [{ field_name: 'hub', variant_name: 'Some', fields: [{ value: HUB }] }],
              },
            },
          },
          {
            non_fungible_id: '{key_2}',
            data: { programmatic_json: { fields: [{ field_name: 'hub', variant_name: 'None', fields: [] }] } },
          },
        ],
      };
    }

    if (path === '/state/key-value-store/keys') {
      if (body.key_value_store_address === HUB_LISTINGS_KVS) {
        return {
          ledger_state: { state_version: 600_000_000 },
          items: [
            {
              key: {
                programmatic_json: {
                  fields: [{ value: COL_SCORPION }, { value: '#77#' }],
                },
              },
            },
          ],
          next_cursor: null,
        };
      }
      if (body.key_value_store_address === WARPIE_DROPS_KVS) {
        return {
          ledger_state: { state_version: 600_000_000 },
          items: [
            { key: { programmatic_json: { kind: 'String', value: 'drop_owned' } } },
            { key: { programmatic_json: { kind: 'String', value: 'drop_buyer' } } },
          ],
          next_cursor: null,
        };
      }
    }

    if (path === '/stream/transactions') {
      return {
        items: [{ affected_global_entities: [NON_BARTER_COMP, BARTER_COMP] }],
      };
    }

    if (path === '/state/key-value-store/data') {
      const kvs = body.key_value_store_address;
      if (kvs === RADLAND_PROPOSALS_KVS) {
        // Proposal 56884 is a delta proposal above index.nextProposalNdx (56883)
        return {
          entries: [
            {
              key: { programmatic_json: { value: '56884' } },
              value: {
                programmatic_json: {
                  fields: [
                    { field_name: 'uuid', value: '56884' },
                    { field_name: 'valid', value: true },
                    { field_name: 'owner', fields: [{ value: RADLAND_CARD_RESOURCE }, { value: '#10#' }] },
                    {
                      field_name: 'offering',
                      entries: [{ key: { value: COL_RADLAND }, value: { value: RADLAND_VAULT } }],
                    },
                  ],
                },
              },
            },
          ],
        };
      }
      if (kvs === XRDEGEN_LISTINGS_KVS) {
        return {
          entries: [
            {
              key: { programmatic_json: { value: '909' } },
              value: {
                programmatic_json: {
                  fields: [
                    { field_name: 'status', variant_name: 'Created' },
                    { field_name: 'collection_address', value: COL_XRDEGEN },
                    { field_name: 'token_id', value: '#5#' },
                  ],
                },
              },
            },
            {
              key: { programmatic_json: { value: '910' } },
              value: {
                programmatic_json: {
                  fields: [
                    { field_name: 'status', variant_name: 'Sold' },
                    { field_name: 'collection_address', value: COL_XRDEGEN },
                    { field_name: 'token_id', value: '#6#' },
                  ],
                },
              },
            },
          ],
        };
      }
      if (kvs === WARPIE_DROPS_KVS) {
        return {
          entries: [
            {
              key: { programmatic_json: { value: 'drop_owned' } },
              value: {
                programmatic_json: {
                  fields: [
                    { field_name: 'nft_resource', value: COL_WARPIE },
                    { field_name: 'owner_account', value: ACCOUNT },
                    { field_name: 'owner_badge', value: WARPIE_BADGE },
                    { field_name: 'nft_vault', value: WARPIE_VAULT },
                  ],
                },
              },
            },
            {
              key: { programmatic_json: { value: 'drop_buyer' } },
              value: {
                programmatic_json: {
                  fields: [
                    { field_name: 'nft_resource', value: COL_WARPIE_CLAIM },
                    { field_name: 'owner_account', value: 'account_rdx1othercreator000000000000000000000000000000000' },
                    { field_name: 'owner_badge', value: WARPIE_BADGE },
                    { field_name: 'nft_vault', value: 'internal_vault_rdx1other' },
                  ],
                },
              },
            },
          ],
        };
      }
      if (kvs === WARPIE_CLAIMS_KVS) {
        return {
          entries: [
            {
              key: { programmatic_json: { fields: [{ value: ACCOUNT }, { value: 'drop_buyer' }] } },
              value: {
                programmatic_json: {
                  fields: [{ field_name: 'reserved_ids', elements: [{ value: '#12#' }] }],
                },
              },
            },
          ],
        };
      }
    }

    if (path === '/status/gateway-status') {
      return { ledger_state: { epoch: 500 } };
    }

    if (path === '/transaction/preview') {
      return {
        receipt: {
          status: 'Succeeded',
          output: [{ programmatic_json: { value: '12.5' } }],
        },
      };
    }

    return {};
  }) as unknown as GatewayPost;
}

describe('contract-recovery pure engine', () => {
  it('scans all 5 legacy marketplaces, paginates vaults, handles Barter multi-vault, RadLand delta, and Warpie earnings/claims', async () => {
    const post = createMockGateway();
    const scan = await scanRecoverableAssets(post, ACCOUNT, {
      radlandIndexLoader: async () => ({ stateVersion: 570_000_000, nextProposalNdx: 56_883, cards: {} }),
    });

    expect(scan.marketErrors).toEqual({});
    expect(scan.items.map((i) => i.market)).toEqual([
      'trove-pro',
      'trove-marketplace',
      'trove-marketplace',
      'radland',
      'xrdegen',
      'warpie-dropverse',
      'warpie-dropverse',
      'warpie-dropverse',
    ]);

    const trovePro = scan.items.find((i) => i.market === 'trove-pro')!;
    expect(trovePro.recipientAccount).toBe(ORIGINAL_OUTPOST_ACCOUNT);
    expect(trovePro.returnsToWorktop).toBe(false);
    expect(trovePro.ids).toEqual(['#77#']);

    const barters = scan.items.filter((i) => i.market === 'trove-marketplace');
    expect(barters).toHaveLength(2);
    expect(barters[0].groupKey).toBe(barters[1].groupKey);
    expect(barters[1].fungibleAmount).toBe('25.5');

    const radland = scan.items.find((i) => i.market === 'radland')!;
    expect(radland.ids).toEqual(['#7#']);
    expect(radland.sharedCallLines?.join('\n')).toContain('rescind_proposal');

    const xrdegen = scan.items.filter((i) => i.market === 'xrdegen');
    expect(xrdegen).toHaveLength(1); // #910# was Sold, skipped
    expect(xrdegen[0].ids).toEqual(['#5#']);

    expect(scan.totalXrdEarnings).toBe('12.5');
    // 1 (trove-pro) + 1 (barter nft) + 1 (radland) + 1 (xrdegen) + 2 (warpie nfts) + 1 (warpie claim) = 7
    expect(scan.totalNfts).toBe(7);
  });

  it('builds deduplicated manifests with unique proof/bucket names, zero lock_fee, and conditional deposit_batch', () => {
    const troveOnly: RecoveryItem[] = [
      {
        key: 'tp:1',
        market: 'trove-pro',
        marketLabel: 'Trove Pro (Outpost)',
        resource: COL_SCORPION,
        ids: ['#1#'],
        recipientAccount: ORIGINAL_OUTPOST_ACCOUNT,
        proofLines: [`CALL_METHOD Address("${ACCOUNT}") "create_proof_of_non_fungibles" Address("${TROVE_PRO_KEY_RESOURCE}") Array<NonFungibleLocalId>(NonFungibleLocalId("{k1}"));`],
        lines: [`CALL_METHOD Address("${HUB}") "cancel_royal_listing" NonFungibleGlobalId("${COL_SCORPION}:#1#");`],
        returnsToWorktop: false,
      },
      {
        key: 'tp:2',
        market: 'trove-pro',
        marketLabel: 'Trove Pro (Outpost)',
        resource: COL_SCORPION,
        ids: ['#2#'],
        recipientAccount: ORIGINAL_OUTPOST_ACCOUNT,
        proofLines: [`CALL_METHOD Address("${ACCOUNT}") "create_proof_of_non_fungibles" Address("${TROVE_PRO_KEY_RESOURCE}") Array<NonFungibleLocalId>(NonFungibleLocalId("{k1}"));`],
        lines: [`CALL_METHOD Address("${HUB}") "cancel_royal_listing" NonFungibleGlobalId("${COL_SCORPION}:#2#");`],
        returnsToWorktop: false,
      },
    ];

    const mTrove = buildRecoveryManifest(ACCOUNT, troveOnly);
    expect(mTrove).not.toContain('lock_fee');
    expect(mTrove).not.toContain('deposit_batch');
    expect(mTrove.match(/create_proof_of_non_fungibles/g)).toHaveLength(1);

    const mixed: RecoveryItem[] = [
      ...troveOnly,
      {
        key: 'xrd:1',
        market: 'xrdegen',
        marketLabel: 'XRDegen',
        resource: COL_XRDEGEN,
        ids: ['#5#'],
        recipientAccount: ACCOUNT,
        proofLines: [],
        lines: [
          `TAKE_NON_FUNGIBLES_FROM_WORKTOP Address("${XRDEGEN_KEY_RESOURCE}") Array<NonFungibleLocalId>(NonFungibleLocalId("#909#")) Bucket("$");`,
          `CALL_METHOD Address("${XRDEGEN_COMPONENT}") "cancel_listing" Bucket("$");`,
        ],
        returnsToWorktop: true,
      },
      {
        key: 'xrd:2',
        market: 'xrdegen',
        marketLabel: 'XRDegen',
        resource: COL_XRDEGEN,
        ids: ['#6#'],
        recipientAccount: ACCOUNT,
        proofLines: [],
        lines: [
          `TAKE_NON_FUNGIBLES_FROM_WORKTOP Address("${XRDEGEN_KEY_RESOURCE}") Array<NonFungibleLocalId>(NonFungibleLocalId("#911#")) Bucket("$");`,
          `CALL_METHOD Address("${XRDEGEN_COMPONENT}") "cancel_listing" Bucket("$");`,
        ],
        returnsToWorktop: true,
      },
    ];

    const mMixed = buildRecoveryManifest(ACCOUNT, mixed);
    expect(mMixed).toContain('Bucket("r2")');
    expect(mMixed).toContain('Bucket("r3")');
    expect(mMixed).toContain(`CALL_METHOD Address("${ACCOUNT}") "deposit_batch" Expression("ENTIRE_WORKTOP");`);
    expect(mMixed).not.toContain('lock_fee');
  });

  it('packs items into cost-bounded batches and bisects/isolates failures during preview verification', async () => {
    const items: RecoveryItem[] = Array.from({ length: 4 }, (_, idx) => ({
      key: `xrd:${idx}`,
      market: 'xrdegen',
      marketLabel: 'XRDegen',
      resource: COL_XRDEGEN,
      ids: [`#${idx}#`],
      recipientAccount: ACCOUNT,
      proofLines: [],
      lines: [
        `TAKE_NON_FUNGIBLES_FROM_WORKTOP Address("${XRDEGEN_KEY_RESOURCE}") Array<NonFungibleLocalId>(NonFungibleLocalId("#${idx}#")) Bucket("$");`,
        `CALL_METHOD Address("${XRDEGEN_COMPONENT}") "cancel_listing" Bucket("$");`,
      ],
      returnsToWorktop: true,
    }));

    expect(buildRecoveryBatches(ACCOUNT, items)).toHaveLength(1);

    const mockPost = vi.fn(async (path: string, body: Record<string, unknown>) => {
      if (path === '/status/gateway-status') return { ledger_state: { epoch: 100 } };
      if (path === '/transaction/preview') {
        const manifest = String(body.manifest ?? '');
        if (manifest.includes('#2#') && manifest.includes('#3#')) {
          // Force bisection of the 4-item batch, then fail specifically on #2#
          return {
            receipt: {
              status: 'Succeeded',
              fee_summary: { execution_cost_units_consumed: 90_000_000, xrd_total_execution_cost: '0.2' },
            },
          };
        }
        if (manifest.includes('#2#')) {
          return {
            receipt: {
              status: 'Failed',
              error_message: 'Key NFT missing',
              fee_summary: { execution_cost_units_consumed: 5_000_000 },
            },
          };
        }
        return {
          receipt: {
            status: 'Succeeded',
            fee_summary: { execution_cost_units_consumed: 10_000_000, xrd_total_execution_cost: '0.1' },
          },
        };
      }
      return {};
    }) as unknown as GatewayPost;

    const verified = await verifyAndSplitRecoveryBatches(mockPost, ACCOUNT, items);
    expect(verified.skipped).toHaveLength(1);
    expect(verified.skipped[0].item.key).toBe('xrd:2');
    expect(verified.skipped[0].error).toBe('Key NFT missing');
    expect(verified.batches.reduce((sum, b) => sum + b.nftCount, 0)).toBe(3);
  });

  it('registers bilingual search keywords and matching EN/ES locale keys', () => {
    expect(matchesConsoleTool('nft-recovery', 'trove')).toBe(true);
    expect(matchesConsoleTool('nft-recovery', 'recuperar nft')).toBe(true);
    expect(matchesConsoleTool('nft-recovery', 'radland')).toBe(true);

    const enTool = en.console.tools['nft-recovery'];
    const esTool = es.console.tools['nft-recovery'];
    expect(enTool.title).toBe('Recover Assets from Contracts');
    expect(esTool.title).toBe('Recuperar activos por contrato');

    const enKeys = Object.keys(en.console.nftRecovery).sort();
    const esKeys = Object.keys(es.console.nftRecovery).sort();
    expect(esKeys).toEqual(enKeys);
  });

  it('supports dynamic OpenTrader and Barter discovery on Stokenet and rejects mismatched networks', async () => {
    const STOKENET_ACCT = 'account_tdx_2_128stokenetacct00000000000000000000000000000000000000';
    const STOKENET_KEY_RES = 'resource_tdx_2_1n2outpostkey0000000000000000000000000000000000000';
    const STOKENET_HUB = 'component_tdx_2_1czhub000000000000000000000000000000000000000000000';
    const STOKENET_HUB_KVS = 'internal_keyvaluestore_tdx_2_1krhub00000000000000000000000000';
    const STOKENET_NFT_COL = 'resource_tdx_2_1n2nftcol0000000000000000000000000000000000000000';
    const STOKENET_BARTER_KEY = 'resource_tdx_2_1n2barterkey00000000000000000000000000000000000';
    const STOKENET_BARTER_COMP = 'component_tdx_2_1cqbarter00000000000000000000000000000000000000';
    const STOKENET_BARTER_VAULT = 'internal_vault_tdx_2_1barterv0000000000000000000000000000000000';

    const stokenetPost = vi.fn(async (path: string, body: Record<string, unknown>) => {
      if (path === '/state/entity/details') {
        const addrs = (body.addresses as string[]) ?? [];
        if (addrs[0] === STOKENET_ACCT) {
          return {
            ledger_state: { state_version: 38_000_000 },
            items: [
              {
                address: STOKENET_ACCT,
                non_fungible_resources: {
                  items: [
                    { resource_address: STOKENET_KEY_RES, vaults: { items: [{ vault_address: 'v1', items: ['{sk1}'] }] } },
                    { resource_address: STOKENET_BARTER_KEY, vaults: { items: [{ vault_address: 'v2', items: [TROVE_CREATOR_KEY_ID] }] } },
                  ],
                  next_cursor: null,
                },
              },
            ],
          };
        }
        return {
          ledger_state: { state_version: 38_000_000 },
          items: addrs.map((addr) => {
            if (addr === STOKENET_HUB) {
              return {
                address: STOKENET_HUB,
                details: {
                  blueprint_name: 'OpenTrader',
                  state: {
                    fields: [
                      { field_name: 'listings', value: STOKENET_HUB_KVS },
                      { field_name: 'my_account', value: STOKENET_ACCT },
                    ],
                  },
                },
              };
            }
            if (addr === STOKENET_BARTER_COMP) {
              return {
                address: STOKENET_BARTER_COMP,
                details: {
                  package_address: 'package_tdx_2_1p4custombarter000000000000000000000000000000000',
                  blueprint_name: 'Barter',
                  state: {
                    fields: [
                      {
                        field_name: 'creator_vaults',
                        entries: [{ key: { value: STOKENET_NFT_COL }, value: { value: STOKENET_BARTER_VAULT } }],
                      },
                    ],
                  },
                },
              };
            }
            if (addr === STOKENET_BARTER_VAULT) {
              return { address: STOKENET_BARTER_VAULT, details: { balance: { items: ['#99#'] } } };
            }
            return {
              address: addr,
              metadata: { items: [{ key: 'name', value: { typed: { value: 'Stokenet Collection' } } }] },
            };
          }),
        };
      }
      if (path === '/state/non-fungible/data') {
        if (body.resource_address === STOKENET_KEY_RES) {
          return {
            non_fungible_ids: [
              {
                non_fungible_id: '{sk1}',
                data: { programmatic_json: { fields: [{ field_name: 'hub', variant_name: 'Some', fields: [{ value: STOKENET_HUB }] }] } },
              },
            ],
          };
        }
        return { non_fungible_ids: [] };
      }
      if (path === '/state/key-value-store/keys' && body.key_value_store_address === STOKENET_HUB_KVS) {
        return {
          ledger_state: { state_version: 38_000_000 },
          items: [{ key: { programmatic_json: { fields: [{ value: STOKENET_NFT_COL }, { value: '#1#' }] } } }],
          next_cursor: null,
        };
      }
      if (path === '/stream/transactions') {
        return { items: [{ affected_global_entities: [STOKENET_BARTER_COMP] }] };
      }
      return {};
    }) as unknown as GatewayPost;

    await expect(
      scanRecoverableAssets(stokenetPost, STOKENET_ACCT, { network: 'mainnet' }),
    ).rejects.toThrow('belongs to stokenet');

    const scan = await scanRecoverableAssets(stokenetPost, STOKENET_ACCT);
    expect(scan.network).toBe('stokenet');
    expect(scan.marketErrors).toEqual({});
    expect(scan.items.map((i) => i.market)).toEqual(['trove-pro', 'trove-marketplace']);
    expect(scan.totalNfts).toBe(2);

    const manifest = buildRecoveryManifest(STOKENET_ACCT, scan.items);
    expect(manifest).toContain(STOKENET_KEY_RES);
    expect(manifest).toContain('cancel_royal_listing');
    expect(manifest).toContain('creator_cancel');
    expect(manifest).toContain('deposit_batch');
    expect(manifest).not.toContain('lock_fee');
  });

  it('recovers Trove Barter v1 creator listings and partner_cancel escrows', async () => {
    const PARTNER_KEY_RES = 'resource_rdx1n2partnerkey0000000000000000000000000000000000000000';
    const BARTER_V1_COMP = 'component_rdx1cqbarterv100000000000000000000000000000000000000';
    const PARTNER_VAULT = 'internal_vault_rdx1partnernft0000000000000000000000000000000000';

    const mockPost = vi.fn(async (path: string, body: Record<string, unknown>) => {
      if (path === '/stream/transactions') {
        const filter = (body.affected_global_entities_filter as string[])[0];
        if (filter === BARTER_KEY_RES) return { items: [{ affected_global_entities: [BARTER_V1_COMP] }] };
        if (filter === PARTNER_KEY_RES) return { items: [{ affected_global_entities: [BARTER_COMP] }] };
        return { items: [] };
      }
      if (path === '/state/entity/details') {
        const addresses = body.addresses as string[];
        return {
          items: addresses.map((addr) => {
            if (addr === BARTER_V1_COMP) {
              return {
                address: BARTER_V1_COMP,
                details: {
                  package_address: TROVE_BARTER_V1_PACKAGE,
                  blueprint_name: 'Barter',
                  state: {
                    fields: [
                      {
                        field_name: 'creator_vaults',
                        entries: [{ key: { value: COL_BARTER_NFT }, value: { value: BARTER_VAULT_NFT } }],
                      },
                    ],
                  },
                },
              };
            }
            if (addr === BARTER_COMP) {
              return {
                address: BARTER_COMP,
                details: {
                  package_address: TROVE_BARTER_PACKAGE,
                  blueprint_name: 'Barter',
                  state: {
                    fields: [
                      {
                        field_name: 'partner_vaults',
                        entries: [{ key: { value: COL_SCORPION }, value: { value: PARTNER_VAULT } }],
                      },
                    ],
                  },
                },
              };
            }
            if (addr === BARTER_VAULT_NFT) {
              return { address: BARTER_VAULT_NFT, details: { balance: { items: ['#7#'] } } };
            }
            if (addr === PARTNER_VAULT) {
              return { address: PARTNER_VAULT, details: { balance: { items: ['#42#'] } } };
            }
            return { address: addr };
          }),
        };
      }
      return {};
    }) as unknown as GatewayPost;

    const items = await scanTroveMarketplace(mockPost, ACCOUNT, [BARTER_KEY_RES], true, [PARTNER_KEY_RES]);
    expect(items).toHaveLength(2);
    expect(items[0].sharedCallLines).toEqual([`CALL_METHOD Address("${BARTER_V1_COMP}") "creator_cancel";`]);
    expect(items[1].proofLines[0]).toContain(TROVE_PARTNER_KEY_ID);
    expect(items[1].sharedCallLines).toEqual([`CALL_METHOD Address("${BARTER_COMP}") "partner_cancel";`]);

    const manifest = buildRecoveryManifest(ACCOUNT, items);
    expect(manifest).toContain('creator_cancel');
    expect(manifest).toContain('partner_cancel');
    expect(manifest).toContain('deposit_batch');
    expect(manifest).not.toContain('lock_fee');
  });

  it('recovers Fly Market single listings and bundles for the seller account only', async () => {
    const OTHER_SELLER = 'account_rdx16xotherseller00000000000000000000000000000000000000';
    const mockPost = vi.fn(async (path: string, body: Record<string, unknown>) => {
      if (path === '/state/key-value-store/keys') {
        if (body.key_value_store_address === FLY_MARKET_LISTINGS_KVS) {
          return {
            items: [
              { key: { programmatic_json: { kind: 'U64', value: '82' } } },
              { key: { programmatic_json: { kind: 'U64', value: '83' } } },
            ],
            next_cursor: null,
          };
        }
        if (body.key_value_store_address === FLY_MARKET_BUNDLES_KVS) {
          return {
            items: [{ key: { programmatic_json: { kind: 'U64', value: '5' } } }],
            next_cursor: null,
          };
        }
      }
      if (path === '/state/key-value-store/data') {
        if (body.key_value_store_address === FLY_MARKET_LISTINGS_KVS) {
          return {
            entries: [
              {
                key: { programmatic_json: { kind: 'U64', value: '82' } },
                value: {
                  programmatic_json: {
                    fields: [
                      { field_name: 'seller', value: ACCOUNT },
                      { field_name: 'resource', value: COL_SCORPION },
                      { field_name: 'local_id', value: '<Viking_11>' },
                    ],
                  },
                },
              },
              {
                key: { programmatic_json: { kind: 'U64', value: '83' } },
                value: {
                  programmatic_json: {
                    fields: [
                      { field_name: 'seller', value: OTHER_SELLER },
                      { field_name: 'resource', value: COL_SCORPION },
                      { field_name: 'local_id', value: '<Viking_99>' },
                    ],
                  },
                },
              },
            ],
          };
        }
        if (body.key_value_store_address === FLY_MARKET_BUNDLES_KVS) {
          return {
            entries: [
              {
                key: { programmatic_json: { kind: 'U64', value: '5' } },
                value: {
                  programmatic_json: {
                    fields: [
                      { field_name: 'seller', value: ACCOUNT },
                      {
                        field_name: 'items',
                        elements: [
                          { fields: [{ field_name: 'resource', value: COL_RADLAND }, { field_name: 'local_id', value: '#1#' }] },
                          { fields: [{ field_name: 'resource', value: COL_RADLAND }, { field_name: 'local_id', value: '#2#' }] },
                        ],
                      },
                    ],
                  },
                },
              },
            ],
          };
        }
      }
      return {};
    }) as unknown as GatewayPost;

    const items = await scanFlyMarket(mockPost, ACCOUNT);
    expect(items).toHaveLength(2);
    expect(items[0].market).toBe('fly-market');
    expect(items[0].ids).toEqual(['<Viking_11>']);
    expect(items[1].ids).toEqual(['#1#', '#2#']);

    const manifest = buildRecoveryManifest(ACCOUNT, items);
    expect(manifest).toContain(`CALL_METHOD Address("${FLY_MARKET_COMPONENT}") "cancel" 82u64 Address("${ACCOUNT}");`);
    expect(manifest).toContain(`CALL_METHOD Address("${FLY_MARKET_COMPONENT}") "cancel_bundle" 5u64 Address("${ACCOUNT}");`);
    expect(manifest).toContain('deposit_batch');
    expect(manifest).not.toContain('lock_fee');
  });

  it('recovers Lemonex listings grouped per collection and chunked under 25 NFTs', async () => {
    const OTHER_SELLER = 'account_rdx16xotherseller00000000000000000000000000000000000000';
    const nftKeys = Array.from({ length: 27 }, (_, idx) => ({
      kind: 'Tuple',
      fields: [
        { field_name: 'resource_address', value: COL_XRDEGEN },
        { field_name: 'local_id', value: `#${idx + 1}#` },
      ],
    }));

    const mockPost = vi.fn(async (path: string, body: Record<string, unknown>) => {
      if (path === '/state/key-value-store/keys' && body.key_value_store_address === LEMONEX_LISTINGS_KVS) {
        return {
          items: [
            ...nftKeys.map((k) => ({ key: { programmatic_json: k } })),
            {
              key: {
                programmatic_json: {
                  kind: 'Tuple',
                  fields: [
                    { field_name: 'resource_address', value: COL_RADLAND },
                    { field_name: 'local_id', value: '#999#' },
                  ],
                },
              },
            },
          ],
          next_cursor: null,
        };
      }
      if (path === '/state/key-value-store/data' && body.key_value_store_address === LEMONEX_LISTINGS_KVS) {
        return {
          entries: [
            ...nftKeys.map((k) => ({
              key: { programmatic_json: k },
              value: { programmatic_json: { fields: [{ field_name: 'seller', value: ACCOUNT }, { field_name: 'price', value: '300' }] } },
            })),
            {
              key: {
                programmatic_json: {
                  kind: 'Tuple',
                  fields: [
                    { field_name: 'resource_address', value: COL_RADLAND },
                    { field_name: 'local_id', value: '#999#' },
                  ],
                },
              },
              value: { programmatic_json: { fields: [{ field_name: 'seller', value: OTHER_SELLER }, { field_name: 'price', value: '50' }] } },
            },
          ],
        };
      }
      return {};
    }) as unknown as GatewayPost;

    const items = await scanLemonex(mockPost, ACCOUNT);
    expect(items).toHaveLength(2);
    expect(items[0].market).toBe('lemonex');
    expect(items[0].ids).toHaveLength(25);
    expect(items[1].ids).toHaveLength(2);

    const manifest = buildRecoveryManifest(ACCOUNT, items);
    expect(manifest).toContain(`CALL_METHOD Address("${LEMONEX_COMPONENT}") "delist" Address("${ACCOUNT}") Array<Tuple>(`);
    expect(manifest).toContain(`NonFungibleGlobalId("${COL_XRDEGEN}:#1#")`);
    expect(manifest).toContain(`NonFungibleGlobalId("${COL_XRDEGEN}:#27#")`);
    expect(manifest).not.toContain('#999#');
    expect(manifest).toContain('deposit_batch');
    expect(manifest).not.toContain('lock_fee');
  });
});
