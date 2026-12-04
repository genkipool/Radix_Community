// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { handleMcpBody } from '@/services/mcp/protocol';
import { getMcpRegistry } from '@/services/mcp/tools';
import { generateSkillMarkdown } from '@/services/mcp/skills';
import {
  TROVE_PRO_KEY_RESOURCE,
} from '@/features/console/lib/contract-recovery';

const registry = getMcpRegistry();
const CTX = { origin: 'https://radix.community' };

const ACCOUNT = 'account_rdx16xtestaccount000000000000000000000000000000000000000';
const HUB = 'component_rdx1czhub000000000000000000000000000000000000000000000000';
const HUB_KVS = 'internal_keyvaluestore_rdx1krhublistings00000000000000000000000000000';
const SCORPION = 'resource_rdx1n2scorpion0000000000000000000000000000000000000000';

function mockMainnetFetch() {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input);
    const body = init?.body ? JSON.parse(String(init.body)) : {};

    const jsonRes = (payload: unknown) =>
      new Response(JSON.stringify(payload), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });

    if (url.endsWith('/state/entity/details')) {
      const addresses = (body.addresses as string[]) ?? [];
      if (addresses[0] === ACCOUNT) {
        return jsonRes({
          ledger_state: { state_version: 600_000_000 },
          items: [
            {
              address: ACCOUNT,
              non_fungible_resources: {
                items: [
                  {
                    resource_address: TROVE_PRO_KEY_RESOURCE,
                    vaults: { items: [{ vault_address: 'v_tp', items: ['{key_1}'] }] },
                  },
                ],
                next_cursor: null,
              },
            },
          ],
        });
      }
      return jsonRes({
        ledger_state: { state_version: 600_000_000 },
        items: addresses.map((addr) =>
          addr === HUB
            ? {
                address: HUB,
                details: {
                  state: {
                    fields: [
                      { field_name: 'listings', value: HUB_KVS },
                      { field_name: 'my_account', value: ACCOUNT },
                    ],
                  },
                },
              }
            : {
                address: addr,
                metadata: { items: [{ key: 'name', value: { typed: { value: 'Radix Scorpions' } } }] },
              },
        ),
      });
    }

    if (url.endsWith('/state/non-fungible/data')) {
      return jsonRes({
        non_fungible_ids: [
          {
            non_fungible_id: '{key_1}',
            data: {
              programmatic_json: {
                fields: [{ field_name: 'hub', variant_name: 'Some', fields: [{ value: HUB }] }],
              },
            },
          },
        ],
      });
    }

    if (url.endsWith('/state/key-value-store/keys')) {
      if (body.key_value_store_address === HUB_KVS) {
        return jsonRes({
          ledger_state: { state_version: 600_000_000 },
          items: [
            {
              key: {
                programmatic_json: {
                  fields: [{ value: SCORPION }, { value: '#42#' }],
                },
              },
            },
          ],
          next_cursor: null,
        });
      }
      return jsonRes({ ledger_state: { state_version: 600_000_000 }, items: [], next_cursor: null });
    }

    if (url.endsWith('/status/gateway-status')) {
      return jsonRes({ ledger_state: { epoch: 550 } });
    }

    if (url.endsWith('/transaction/preview')) {
      return jsonRes({
        receipt: {
          status: 'Succeeded',
          fee_summary: {
            execution_cost_units_consumed: 12_000_000,
            xrd_total_execution_cost: '0.15',
            xrd_total_finalization_cost: '0.02',
            xrd_total_royalty_cost: '0',
            xrd_total_storage_cost: '0',
            xrd_total_tipping_cost: '0',
          },
        },
      });
    }

    return jsonRes({});
  });
}

describe('MCP recovery tools', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('registers scan_recoverable_nfts and prepare_nft_recovery in tools/list and SKILL.md', async () => {
    const listRes = (await handleMcpBody(
      { jsonrpc: '2.0', id: 1, method: 'tools/list' },
      registry,
      CTX,
    )) as { result: { tools: Array<{ name: string }> } };

    const names = listRes.result.tools.map((t) => t.name);
    expect(names).toContain('scan_recoverable_nfts');
    expect(names).toContain('prepare_nft_recovery');

    const md = generateSkillMarkdown('https://radix-community.genkipool.com');
    expect(md).toContain('### `scan_recoverable_nfts`');
    expect(md).toContain('### `prepare_nft_recovery`');
    expect(md).toContain('/en/console/nft-recovery');
  });

  it('executes scan_recoverable_nfts and prepare_nft_recovery via JSON-RPC without lock_fee', async () => {
    mockMainnetFetch();

    const scanRes = (await handleMcpBody(
      {
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: {
          name: 'scan_recoverable_nfts',
          arguments: { account: ACCOUNT },
        },
      },
      registry,
      CTX,
    )) as { result: { isError?: boolean; content: Array<{ text: string }>; structuredContent?: { totalNfts: number } } };

    expect(scanRes.result.isError).not.toBe(true);
    expect(scanRes.result.content[0].text).toContain('Trove Pro (Outpost)');
    expect(scanRes.result.content[0].text).toContain('Radix Scorpions');
    expect(scanRes.result.structuredContent?.totalNfts).toBe(1);

    const prepRes = (await handleMcpBody(
      {
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: {
          name: 'prepare_nft_recovery',
          arguments: { account: ACCOUNT, verify: true },
        },
      },
      registry,
      CTX,
    )) as {
      result: {
        isError?: boolean;
        content: Array<{ text: string }>;
        structuredContent?: { batches: Array<{ manifest: string }> };
      };
    };

    expect(prepRes.result.isError).not.toBe(true);
    const text = prepRes.result.content[0].text;
    expect(text).toContain('cancel_royal_listing');
    expect(text).toContain('0 XRD (0% — network fee only)');
    expect(text).not.toContain('lock_fee');
    expect(prepRes.result.structuredContent?.batches).toHaveLength(1);
    expect(prepRes.result.structuredContent?.batches[0].manifest).toContain(SCORPION);
  });

  it('scans Stokenet accounts and rejects mismatched network or invalid addresses', async () => {
    const stokenetAcct = 'account_tdx_2_128test0000000000000000000000000000000000000000000';
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      new Response(
        JSON.stringify({
          ledger_state: { state_version: 38_000_000 },
          items: [{ address: stokenetAcct, non_fungible_resources: { items: [], next_cursor: null } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const stokenetRes = (await handleMcpBody(
      {
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: {
          name: 'scan_recoverable_nfts',
          arguments: { account: stokenetAcct },
        },
      },
      registry,
      CTX,
    )) as { result: { isError?: boolean; content: Array<{ text: string }>; structuredContent?: { network: string } } };

    expect(stokenetRes.result.isError).not.toBe(true);
    expect(stokenetRes.result.structuredContent?.network).toBe('stokenet');
    expect(stokenetRes.result.content[0].text).toContain('stokenet');

    const mismatchRes = (await handleMcpBody(
      {
        jsonrpc: '2.0',
        id: 5,
        method: 'tools/call',
        params: {
          name: 'scan_recoverable_nfts',
          arguments: { account: stokenetAcct, network: 'mainnet' },
        },
      },
      registry,
      CTX,
    )) as { result: { isError?: boolean; content: Array<{ text: string }> } };

    expect(mismatchRes.result.isError).toBe(true);
    expect(mismatchRes.result.content[0].text).toContain('belongs to stokenet');
  });
});
