/**
 * services/mcp/tools/recovery.ts
 *
 * MCP tools for scanning and preparing recovery transactions for assets
 * stranded inside legacy Radix marketplace contracts:
 * - Mainnet: Trove Pro (Outpost), Trove Marketplace (Barter v1 & v2), RadLand,
 *   XRDegen, Warpie Dropverse, Fly Market, and Lemonex.
 * - Stokenet: Dynamic discovery of OpenTrader (Outpost / Trove Pro) hubs
 *   and Barter (Trove Marketplace) escrow components.
 */

import { z } from 'zod';
import {
  buildRecoveryBatches,
  detectRecoveryNetwork,
  parseAttos,
  scanRecoverableAssets,
  verifyAndSplitRecoveryBatches,
  type RecoveryBatch,
  type RecoveryItem,
  type RecoveryNetwork,
} from '@/features/console/lib/contract-recovery';
import { gatewayPost } from '@/services/gateway/bases';
import { defineMcpTool } from '../registry';
import {
  cliBanner,
  cliCode,
  cliKeyValues,
  cliList,
  cliNext,
  cliRender,
  cliSection,
  cliTable,
} from '../cli';

const optionalNetworkSchema = z
  .enum(['mainnet', 'stokenet'])
  .optional()
  .describe('Optional Radix network ("mainnet" or "stokenet"); auto-detected from account address when omitted');

const recoveryMarketEnum = z.enum([
  'radland',
  'trove-pro',
  'trove-marketplace',
  'xrdegen',
  'warpie-dropverse',
  'fly-market',
  'lemonex',
]);

const accountAddressSchema = z
  .string()
  .startsWith('account_', 'Account address must start with account_rdx1… (Mainnet) or account_tdx_2_1… (Stokenet).')
  .describe('Radix account address (account_rdx1… for Mainnet or account_tdx_2_1… for Stokenet)');

function resolveNetwork(account: string, explicit?: RecoveryNetwork): RecoveryNetwork {
  const detected = detectRecoveryNetwork(account);
  if (!detected) {
    throw new Error(`Invalid Radix account address "${account}". Expected account_rdx1… (Mainnet) or account_tdx_2_1… (Stokenet).`);
  }
  if (explicit && explicit !== detected) {
    throw new Error(`Account ${account} belongs to ${detected}, not ${explicit}.`);
  }
  return explicit ?? detected;
}

function expandGroupSelection(allItems: RecoveryItem[], matched: RecoveryItem[]): RecoveryItem[] {
  const matchedKeys = new Set(matched.map((i) => i.key));
  const groupKeys = new Set(matched.map((i) => i.groupKey).filter((g): g is string => !!g));
  return allItems.filter(
    (item) => matchedKeys.has(item.key) || (!!item.groupKey && groupKeys.has(item.groupKey)),
  );
}

export const scanRecoverableNftsTool = defineMcpTool({
  name: 'scan_recoverable_nfts',
  title: 'Scan Recoverable Contract Assets',
  category: 'console',
  readOnly: true,
  description:
    'Scans Radix marketplace contracts on Mainnet (Trove Pro / Outpost, Trove Marketplace Barter v1 & v2, RadLand, XRDegen, Warpie Dropverse, Fly Market, Lemonex) and Stokenet (dynamic OpenTrader / Barter discovery) for listed NFTs, tokens, or unclaimed drop rewards/earnings. Charges 0% platform fee.',
  inputSchema: z.object({
    account: accountAddressSchema,
    network: optionalNetworkSchema,
    markets: z
      .array(recoveryMarketEnum)
      .optional()
      .describe('Optional subset of marketplaces to scan (defaults to all supported on that network)'),
  }),
  async handler({ account, network: explicitNetwork, markets }, ctx) {
    const network = resolveNetwork(account, explicitNetwork);
    const result = await scanRecoverableAssets(
      (ep, body) => gatewayPost(network, ep, body),
      account,
      { network, markets },
    );

    const consoleUrl = `${ctx.origin}/en/console/nft-recovery?account=${encodeURIComponent(account)}`;
    const troveProRedirects = [
      ...new Set(
        result.items
          .filter((it) => it.market === 'trove-pro' && it.recipientAccount !== account)
          .map((it) => it.recipientAccount),
      ),
    ];

    const warnings: string[] = [];
    if (troveProRedirects.length > 0) {
      warnings.push(
        `Trove Pro returns listed NFTs to the Outpost's original my_account (${troveProRedirects.join(', ')}), which differs from ${account}.`,
      );
    }
    if (parseAttos(result.totalXrdEarnings) > 0n) {
      warnings.push('Warpie Dropverse deducts its own contract fee from drop XRD earnings upon withdrawal.');
    }
    for (const [marketId, errMsg] of Object.entries(result.marketErrors)) {
      warnings.push(`${marketId} scan error: ${errMsg}`);
    }

    const rows = result.items.map((item) => {
      const colName = result.collections[item.resource]?.name ?? item.resource.slice(0, 20);
      const qty =
        item.ids.length > 0
          ? `${item.ids.length} NFT(s)`
          : item.xrdEarnings
            ? `${item.xrdEarnings} XRD`
            : item.fungibleAmount
              ? `${item.fungibleAmount} token(s)`
              : '1 item';
      return [item.key, item.marketLabel, colName, qty, item.recipientAccount];
    });

    return {
      text: cliRender(
        cliBanner('Contract Asset Recovery Scan'),
        cliSection('Summary'),
        cliKeyValues([
          ['Account', account],
          ['Network', network],
          ['Platform fee', '0 XRD (0% — network fee only)'],
          ['Recoverable items', result.items.length],
          ['Total NFTs', result.totalNfts],
          ['Withdrawable XRD', parseAttos(result.totalXrdEarnings) > 0n ? `${result.totalXrdEarnings} XRD` : '0 XRD'],
          ['Console URL', consoleUrl],
        ]),
        warnings.length > 0 && `${cliSection('Warnings')}\n${cliList(warnings)}`,
        result.items.length > 0
          ? `${cliSection('Detected Assets')}\n${cliTable(
              ['Item Key', 'Market', 'Collection', 'Amount', 'Recipient'],
              rows,
            )}`
          : `${cliSection('Detected Assets')}\nNo recoverable assets found on ${network}.`,
        cliNext(
          result.items.length > 0
            ? [
                `prepare_nft_recovery {"account": "${account}", "network": "${network}"} → build & preview-verify recovery manifest(s).`,
                `Or recover directly in the browser (0% fee): ${consoleUrl}`,
              ]
            : ['Everything is already back in custody.'],
        ),
      ),
      structured: {
        account: result.account,
        network,
        totalNfts: result.totalNfts,
        totalXrdEarnings: result.totalXrdEarnings,
        items: result.items,
        collections: result.collections,
        marketErrors: result.marketErrors,
        consoleUrl,
      },
    };
  },
});

export const prepareNftRecoveryTool = defineMcpTool({
  name: 'prepare_nft_recovery',
  title: 'Prepare Contract Asset Recovery Manifests',
  category: 'console',
  readOnly: true,
  description:
    'Scans Radix marketplace contracts on Mainnet or Stokenet and builds safe batched transaction manifests (never emits lock_fee, 0% platform fee). When verify=true (default), dry-runs every batch via Gateway /transaction/preview and auto-splits oversized batches under 85M cost units.',
  inputSchema: z.object({
    account: accountAddressSchema,
    network: optionalNetworkSchema,
    markets: z.array(recoveryMarketEnum).optional().describe('Optional subset of marketplaces to include'),
    resources: z
      .array(z.string().startsWith('resource_'))
      .optional()
      .describe('Optional collection/resource address filter'),
    keys: z
      .array(z.string())
      .optional()
      .describe('Optional specific item keys returned by scan_recoverable_nfts'),
    verify: z
      .boolean()
      .optional()
      .default(true)
      .describe('Preview-verify every batch on Gateway and auto-split under 85M cost units (default true)'),
  }),
  async handler({ account, network: explicitNetwork, markets, resources, keys, verify }, ctx) {
    const network = resolveNetwork(account, explicitNetwork);
    const scan = await scanRecoverableAssets(
      (ep, body) => gatewayPost(network, ep, body),
      account,
      { network, markets },
    );

    let selected = scan.items;
    if (resources && resources.length > 0) {
      const resourceSet = new Set(resources);
      selected = selected.filter((it) => resourceSet.has(it.resource));
    }
    if (keys && keys.length > 0) {
      const keySet = new Set(keys);
      selected = selected.filter((it) => keySet.has(it.key));
    }
    if ((resources && resources.length > 0) || (keys && keys.length > 0)) {
      selected = expandGroupSelection(scan.items, selected);
    }

    if (selected.length === 0) {
      throw new Error(`No matching recoverable assets found for ${account} on ${network}.`);
    }

    let batches: RecoveryBatch[];
    let skipped: Array<{ item: RecoveryItem; error: string }> = [];

    if (verify) {
      const verified = await verifyAndSplitRecoveryBatches(
        (ep, body) => gatewayPost(network, ep, body),
        account,
        selected,
      );
      batches = verified.batches;
      skipped = verified.skipped;
    } else {
      batches = buildRecoveryBatches(account, selected);
    }

    if (batches.length === 0) {
      const reasons = skipped.map((s) => `${s.item.key}: ${s.error}`).join('; ');
      throw new Error(`Every matching item failed preview verification${reasons ? ` (${reasons})` : ''}.`);
    }

    const consoleUrl = `${ctx.origin}/en/console/nft-recovery?account=${encodeURIComponent(account)}`;
    const troveProRedirects = [
      ...new Set(
        selected
          .filter((it) => it.market === 'trove-pro' && it.recipientAccount !== account)
          .map((it) => it.recipientAccount),
      ),
    ];

    const batchBlocks = batches.flatMap((batch, idx) => [
      cliSection(
        `Batch ${idx + 1}/${batches.length} (${batch.nftCount} NFT(s)${parseAttos(batch.xrdEarnings) > 0n ? `, ${batch.xrdEarnings} XRD` : ''}${batch.previewCostUnits !== undefined ? `, ${batch.previewCostUnits.toLocaleString()} cost units` : ''})`,
      ),
      cliCode(batch.manifest, 'rtm'),
    ]);

    return {
      text: cliRender(
        cliBanner('Prepared Contract Recovery Manifests'),
        cliSection('Summary'),
        cliKeyValues([
          ['Account', account],
          ['Network', network],
          ['Platform fee', '0 XRD (0% — network fee only)'],
          ['Selected items', selected.length],
          ['Batches', batches.length],
          ['Verified on Gateway', verify ? 'Yes' : 'No'],
          ['Skipped items', skipped.length],
          ['Console URL', consoleUrl],
        ]),
        troveProRedirects.length > 0 &&
          `${cliSection('Recipient Notice')}\nTrove Pro returns listed NFTs to the Outpost's original my_account: ${troveProRedirects.join(', ')}.`,
        skipped.length > 0 &&
          `${cliSection('Skipped Items')}\n${cliList(skipped.map((s) => `${s.item.key}: ${s.error}`))}`,
        ...batchBlocks,
        cliNext([
          `Pass each batch manifest through validate_transaction_manifest (network: "${network}") and optionally preview_transaction.`,
          `Sign each batch one at a time via the local radix-connector (send_transaction with network: "${network}", dapp_definition, origin).`,
          `Or open ${consoleUrl} to review, simulate, and sign in the browser.`,
        ]),
      ),
      structured: {
        account,
        network,
        verified: verify,
        batches,
        skipped,
        consoleUrl,
      },
    };
  },
});

export const recoveryTools = [scanRecoverableNftsTool, prepareNftRecoveryTool];
