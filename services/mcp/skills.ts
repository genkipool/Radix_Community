/**
 * services/mcp/skills.ts
 *
 * Generates the downloadable SKILL.md file for AI agents. The tool reference
 * is generated from the live registry, so it can never drift from the code.
 */

import { z } from 'zod';
import { getMcpRegistry } from './tools';
import { MCP_SERVER_INFO } from './protocol';
import { RADIX_COMMUNITY_ORIGIN, dashboardTxUrl } from './dapp';
import type { McpToolCategory, McpToolDefinition } from './types';
import { DEFAULT_BATCH_SIZE } from '@/features/console/lib/bulk-send';

const CATEGORY_TITLES: Record<McpToolCategory, string> = {
  site: 'Site navigation',
  knowledge: 'Documentation & knowledge',
  ledger: 'Ledger (on-chain data)',
  console: 'Console (transactions & developer utilities)',
};

interface JsonSchemaObject {
  properties?: Record<string, { type?: string; description?: string; default?: unknown; enum?: unknown[] }>;
  required?: string[];
}

function parameterLines(tool: McpToolDefinition): string {
  const schema = z.toJSONSchema(tool.inputSchema) as JsonSchemaObject;
  const properties = schema.properties ?? {};
  const required = new Set(schema.required ?? []);
  const keys = Object.keys(properties);
  if (keys.length === 0) return '_No parameters._';

  return keys
    .map((key) => {
      const prop = properties[key];
      const type = prop.enum ? prop.enum.map((v) => `"${v}"`).join(' | ') : (prop.type ?? 'any');
      const flags = [
        required.has(key) ? 'required' : 'optional',
        prop.default !== undefined ? `default: ${JSON.stringify(prop.default)}` : '',
      ]
        .filter(Boolean)
        .join(', ');
      return `- \`${key}\` (${type}; ${flags}) — ${prop.description ?? ''}`.trimEnd();
    })
    .join('\n');
}

function toolSection(tool: McpToolDefinition): string {
  return [`### \`${tool.name}\` — ${tool.title}`, '', tool.description, '', parameterLines(tool)].join('\n');
}

/**
 * Renders the full skill file. `origin` is the deployment origin
 * (e.g. https://radix.community) used in every URL of the document.
 */
export function generateSkillMarkdown(origin: string): string {
  const tools = getMcpRegistry().list();
  const byCategory = (category: McpToolCategory) =>
    tools.filter((tool) => tool.category === category);

  const toolReference = (Object.keys(CATEGORY_TITLES) as McpToolCategory[])
    .map((category) =>
      [`## ${CATEGORY_TITLES[category]}`, '', byCategory(category).map(toolSection).join('\n\n')].join('\n'),
    )
    .join('\n\n');

  return `---
name: radix-community-web
description: Use the Radix Community MCP server to answer questions about the Radix DLT network from the site docs, inspect any on-ledger entity (accounts, components, packages, resources, validators, transactions), and prepare transaction manifests the user signs in the web console with their Radix wallet.
---

# Radix Community Web — MCP skill

MCP server of ${origin} (server name: \`${MCP_SERVER_INFO.name}\`, version ${MCP_SERVER_INFO.version}).

## Connection

Streamable HTTP endpoint (stateless, no authentication):

\`\`\`
${origin}/api/mcp
\`\`\`

Example (Claude Code): \`claude mcp add --transport http radix ${origin}/api/mcp\`

Generic JSON client config:

\`\`\`json
{
  "mcpServers": {
    "radix": { "type": "http", "url": "${origin}/api/mcp" }
  }
}
\`\`\`

## How to work with this server

1. **Site questions** ("where is X?", "what does this site offer?") → \`get_site_overview\`.
2. **Knowledge questions** ("how do NFTs work on Radix?", "where is the validator install guide?") → \`search_radix_docs\`, then \`read_radix_doc\` for the full text. Both accept \`locale: "en" | "es"\` — answer in the user's language.
3. **On-ledger data** (balances, entity state, transactions, validators, NFTs, holders, component state, blueprints) → the ledger tools. All accept \`network: "mainnet" | "stokenet"\`; default is mainnet. Never mix networks: mainnet addresses contain \`_rdx1\`, stokenet ones \`_tdx_2_1\` (\`inspect_address\` tells you which network an address belongs to).
4. **Actions** (send tokens, stake, create a token, deploy, log in with Radix, …): this server **cannot sign transactions** (it is stateless). The safe pipeline is: build the manifest (console tools) → \`validate_transaction_manifest\` → \`preview_transaction\` (real fees and balance changes, no signature) → \`explain_manifest\` so the user understands it → **sign**. Signing runs on the user's machine through a separate LOCAL MCP server, \`radix-connector\` (a small binary from the SDK): call \`setup_wallet_connector\` for the one-time install steps. **Crucial Pairing Flow**: ALWAYS call \`list_wallets\` first. If a wallet is already paired, skip pairing and proceed to sign. If not paired, call \`pair_wallet\`. For the QR code: if your interface supports images, save the base64 PNG to a file (e.g., in the workspace root) and display it via markdown. If your interface is a text-only CLI, print the ASCII art QR code directly to the chat so the user can scan it from their terminal. Tell them to scan it in Radix Wallet (Linked Connectors), and IMMEDIATELY call \`pair_status\` (which will block until they approve). Then use its \`send_transaction\` / \`request_pre_authorization\` / \`request_account_proof\`, or for personas and data \`request_login\` (persona login, proof verified locally), \`request_ownership_proof\` (exact accounts / persona, nothing to pick), \`request_authorized\` (login, login without challenge or use_persona; reset; ONGOING accounts and persona data) and \`request_data\` (exact or minimum quantities, emails, phone numbers). To prepare any of these yourself, \`build_wallet_request\` returns the exact wallet interaction (one-time data, login with or without a challenge, use_persona, ongoing, reset, proof of ownership; a request may share NO address, e.g. a login where only the persona signs), a fresh challenge and the matching connector call; then check the returned signatures server-side with \`verify_rola_proofs\` (same challenge, network and origin), which explains every failure. **The phone shows ONE request at a time and nothing can withdraw one remotely**: send one request, wait for its result, never fire several in parallel. Every connector failure has a \`code\`, a \`stage\` and \`retry_safe\` — if \`retry_safe\` is NO (e.g. \`NO_ANSWER\`: the wallet received it but nobody answered) do NOT resend: ask the user to look at the phone and call \`await_response\`. If they closed the wallet app meanwhile, it lost the request: ask them to open it again — over iroh, with connector ≥ 0.9.4 and a wallet that reports its requests, the request comes back to the phone by itself and \`await_response\` gets the answer (older connectors and WebRTC cannot bring it back: \`cancel_request\` and send it again). Since connector 0.9.5 a closed wallet is noticed over iroh in about 7 s (not 30), and two WebRTC messages arriving at once are no longer lost. Since 0.9.6 a request cleared with \`cancel_request\` does not come back to a wallet opened later. \`PENDING_IN_WALLET\` means an earlier request is still waiting (answer it on the phone, or force-close and reopen the wallet if it never shows, then \`cancel_request\`); \`WALLET_UNREACHABLE\` / \`NOT_DELIVERED\` mean it never reached the phone (wallet app closed or in the background — \`check_wallet_connection\`); \`DAPP_NOT_VERIFIED\` means the dApp identity would make the wallet refuse or silently drop it (\`check_dapp_identity\`). Trace any request with \`connector_log\`; see what is waiting with \`pending_requests\`. **Don't wait blindly**: if nothing reaches the phone within about a minute, stop and read \`connector_log\` (request_start → turn_taken → channel_open → delivered → answered) to see where it stopped. **Simulation before the phone (connector ≥ 0.6.0)**: \`send_transaction\` previews the manifest on the Gateway and does not ring the phone when it would fail (\`PREVIEW_FAILED\`, retry_safe: yes); pass \`preview_only: true\` to simulate without sending. **Several processes on one link**: two AI sessions, a sudo prompt or a CLI can share the same paired link, and the wallet keeps ONE channel per link — since 0.6.0 connectors take a machine-wide turn and wait for the wallet to settle; an OLDER connector running beside them can make requests vanish. After \`update\`, restart the AI tool: a running session keeps the binary it started with (Linux: \`/proc/<pid>/exe\` ends in \`(deleted)\`). **No network on the phone?** It can still sign over the USB cable: run the connector's local relay (\`radix-connector-mcp relay\`), list it in \`RADIX_CONNECT_RELAYS\`, and set it as the wallet's signaling server (URL ending in \`/\`, STUN never empty); USB tethering alone is not enough — the phone also needs a WireGuard tunnel to this computer as its default route (PamAuthority: \`pamauthority wire\`). **dApp identity**: ALWAYS pass \`dapp_definition\` + \`origin\` to these calls so the wallet shows a verified dApp instead of "unverified" — they are optional for \`send_transaction\` but REQUIRED for \`request_account_proof\` (ROLA login), where they are part of the signed message. Get the values from \`get_known_addresses {network}\` (origin is always \`${RADIX_COMMUNITY_ORIGIN}\`; the dApp definition is per-network). **Before prompting the phone**: the wallet must be switched to the same network as the request (Settings → App Settings → Gateways), or it answers \`wrongNetwork\`. **Never add \`lock_fee\`** (or \`lock_contingent_fee\`) to a manifest: the wallet adds its own fee lock from the fee payer the user picks and rejects a manifest that already has one with \`invalidRequest\`. The builder tools never emit it. If the user prefers not to install the connector, they can paste the manifest at \`${origin}/{locale}/console/transaction-manifest\` and sign in the browser instead. **ALWAYS show the final transaction URL to the user using the custom dashboard: ${dashboardTxUrl('<network>')}**
5. **AI Safety & Manifest Rules (CRITICAL)**: NEVER write or guess Scrypto transaction manifests manually from memory. Radix manifest syntax changes frequently and is highly complex (e.g., strict Enum typing, Option/None wrapping). ALWAYS use the builder tools provided by this server (\`build_fungible_token_manifest\`, \`build_manifest_from_template\`, \`build_validator_manifest\`, …). Furthermore, BEFORE calling \`send_transaction\` on the local connector to prompt the user's phone, you MUST pass the manifest through \`validate_transaction_manifest\`. If validation fails, DO NOT prompt the user; fix the errors or use the builder tools.

6. **Validators**: read the current state with \`get_validator_state\` before proposing any change, list what is possible with \`list_validator_operations\`, then build with \`build_validator_manifest\`, which resolves the owner badges the account holds and composes a single proof for all of them. It refuses the three combinations that go wrong on-ledger, and two of them are silent failures rather than errors: **register + unregister** (or two fee changes) in one transaction COMMIT with the last one quietly winning, and **unstake + claim-xrd on the same validator** aborts the whole transaction. **create-validator** must travel alone. Never hand-assemble a validator manifest to work around a refusal — the refusal is the ledger behaviour, not a limitation of the tool.

   **Bringing a validator up**, in this order:
   1. \`create-validator\` on its own, with the node's public key (\`/system/identity\` → \`public_key_hex\`), the fee factor and a \`payment\` in XRD. The creation fee is priced in USD, so preview first: the balance changes show what it really costs and any unused XRD comes back to the account. On Stokenet, fund the account with \`build_faucet_manifest\` beforehand. The owner badge lands in the account as soon as the transaction commits, and the tools read it live.
   2. One transaction with \`profile\` + \`register\` + \`accept-delegated-stake\` (all owner-gated, one proof for the three).
   3. The node operator sets \`consensus.validator_address\` to the new \`validator_…\` address on the node and restarts it; without it the node never validates.
   4. \`stake-as-owner\` once the node is synced (\`/system/health\` reports \`UP\`, not \`SYNCING\`): an active validator whose node is still catching up misses every proposal it is given.

8. **Native pools**: when the user names a pool instead of giving its address, resolve it with \`find_pools\` (it also finds Account Lockers); read with \`get_pool_state\` first; build with \`build_pool_manifest\`. The engine fixes who can do what: \`contribute\`, \`protected_deposit\` and \`protected_withdraw\` need the **pool manager role**, \`redeem\` is public, and the owner role writes the metadata of the pool and of its pool unit. So the manager rule is the pool's whole security: **never create a pool whose manager is AllowAll** (anyone could drain it with protected_withdraw; real mainnet pools have been created that way). \`build_pool_manifest\` with \`operation: "create"\` always guards the pool with a badge, minted in the same transaction unless you pass \`managerBadge\`. When \`get_pool_state\` reports \`drainable: true\`, tell the user to redeem their pool units right away and move to a new, badge-guarded pool. **One pool operation per transaction**: send each manifest \`build_pool_manifest\` returns on its own. Never concatenate two of them (for instance two contributions to different pools) into one transaction: the ledger accepts it and the preview passes, but the Radix Wallet for Android fails while signing it (it inserts each guarantee twice; fix proposed in radixdlt/babylon-wallet-android#1449), so the user gets an error and nothing is submitted. A native pool cannot be deleted; to retire one use \`operation: "manage"\` with any of \`emptyReserves\`, \`markRetired\` and \`freezeProfile\`, all in one transaction. \`freezeProfile\` is irreversible (it locks the profile metadata and the owner role), so ask the user to confirm it first; the manager role of a native pool can never be locked.

8b. **Liquidity in DEX pools**: a native pool a DEX runs (Ociswap Basic or Flex, DefiPlaza, Reddicks) answers only to the DEX component, so \`build_pool_manifest\` "contribute" fails there: add liquidity with \`build_dex_manifest {"operation": "add"}\`, which reads the DEX from the ledger, checks the component really runs the pool and simulates what the account receives. Ociswap Precision pools are concentrated liquidity: each position is an NFT, not pool units; claim its fees with \`"claim_fees"\` (the position stays) or close it with \`"withdraw_positions"\`. A position out of range (the price has left its tick bounds) earns no fees until the price comes back: \`get_pool_positions\` flags it; tell the user, and to move it, withdraw it and add again with a range around the current price. Start with \`get_pool_positions\` to see what an account has in pools, with values, the DEX's APR and how a unit's value moved over 7 and 30 days. On mainnet each DEX's own API is asked whether it lists the component: when it does not, say so plainly and let the user decide before signing; on Stokenet nothing can be checked that way.

9. **Distributions and airdrops**: \`get_resource_holders\` (\`all: true\` for every holder) → \`plan_holder_distribution\` (equal or pro rata, truncated to the token's divisibility) → **\`build_locker_manifest\`** (\`create\` once, then \`airdrop\` with the CSV) or \`build_bulk_send_manifests\`. Prefer the **AccountLocker**: accounts that accept deposits get the tokens at once and the rest stay claimable at the claim page the tool returns, instead of being lost or bounced. Both tools return **several transactions**: sign them one at a time, in order. A transaction holds at most ${DEFAULT_BATCH_SIZE} recipients because the engine caps a transaction at 256 events and each new account emits several. Recipients claim with \`build_locker_manifest { operation: "claim" }\`; only their own account can.

7. **Transient Gateway errors**: a tool failing with \`NotSyncedUpError\` means the Gateway is over a minute behind the ledger. Wait about 20 seconds and call it again unchanged; nothing about the request is wrong.

10. **Known Radix Wallet bugs** (fixes proposed upstream, not released yet). Recognise the symptom and give the user the workaround instead of resending:
   - **Requests reach the phone but are never shown** (Android, radixdlt/babylon-wallet-android#1451): every request or reconnection opens a WebRTC data channel, and after 16 since the wallet app started the wallet stops reading new ones. \`connector_log\` reaches \`delivered\`, the phone shows nothing, the request ends \`NO_ANSWER\`, and it only happens after the app has been open for a while. Ask the user to force-close and reopen the wallet app, then \`cancel_request\` and send again. Connectors ≥ 0.9.3 close every channel they open, but only the wallet fix ends it.
   - **Sharing a persona without the data asked for closes the wallet** (Android, #1452): on a one-time persona data request (\`request_data\` with names, emails or phone numbers) Continue is enabled for any persona, and pressing it with one that lacks a field closes the app and the dApp gets no answer. Ask only for the data you need, and before sending tell the user to pick a persona that has it, or to add it first (Personas → the persona → Edit).
   - **Proof of ownership of the persona alone never completes** (Android, #1448): a request whose \`proofOfOwnership\` names only the persona (no accounts) keeps showing "Verify Persona" after it is signed and never answers. Until it is fixed, include an account in the proof, or use a login with a challenge (\`request_login\`), which works.
   - **Two pool operations in one transaction fail while signing** (Android, #1449): see Native pools — one pool manifest per transaction.
   - **Cancelling in a web page leaves the request pending in the browser extension** (radixdlt/radix-dapp-toolkit#327): with dApp Toolkit 2.3.0, \`rdt.disconnect()\` (and any dApp cancel built on it) does not tell the Radix Connector extension, so its pending card stays and the wallet can still show the request; the cancel of the toolkit's connect button does. This site's cancel buttons go through that one. On another dApp, tell the user to cancel it from the card in the extension, or to answer it on the phone.
   - **A link removed in the wallet** (Settings → Linked Connectors) is forgotten at once by connectors ≥ 0.9.3; older ones keep trying it until restarted. If the user removed the link, pair again with \`pair_wallet\`.

11. **Account migration, spam cleanup & P2P atomic swaps (V1 & V2 Subintents)**:
   - **Account migration (\`prepare_account_migrate\`)**: automatically inspects resource roles and skips non-withdrawable soulbound/locked resources (\`withdrawer !== AllowAll\`), uses exact 18-decimal \`Big\` arithmetic so full-balance withdrawals never fail with \`InsufficientBalance\`, and splits large accounts into safe batches. Always keep an \`xrdReserve\` (default 5 XRD) unless draining completely.
   - **Spam & dust cleanup (\`prepare_account_cleanup\`)**: inspects both \`withdrawer\` and \`burner\` roles — burnable tokens (\`burner === AllowAll\`) are destroyed via \`BURN_RESOURCE\`; non-burnable spam is routed to a burn/trash account, and optional \`denyDeposits: true\` adds \`set_resource_preference(..., Disallow)\` to block future spam of that resource.
   - **Legacy marketplace & contract asset recovery (\`scan_recoverable_nfts\` → \`prepare_nft_recovery\`)**: scans Mainnet (Trove Pro / Outpost, Trove Marketplace Barter, RadLand, XRDegen, Warpie Dropverse) and Stokenet (dynamic OpenTrader / Barter discovery) with **0% platform fee** (no \`lock_fee\`). Network is auto-detected from \`account_rdx1…\` / \`account_tdx_2_1…\`, and Trove Pro (\`cancel_royal_listing\`) returns NFTs directly to the Outpost hub's original \`my_account\` (warn the user if it differs from the key-holding account).
   - **P2P Atomic Swap (\`prepare_atomic_swap\`)**: supports multi-resource swaps (fungibles + NFTs) in two modes:
     - **Direct V1**: both accounts sign the same transaction manifest (ideal for swapping between your own accounts or co-signing in one wallet).
     - **Subintent V2 (Pre-Authorization)**: trustless OTC swap between two different people. Never put \`lock_fee\` inside a Subintent (the wallet rejects reserved instructions). A Subintent must explicitly pass withdrawn assets to the parent via \`TAKE_FROM_WORKTOP ... Bucket(...)\` + \`YIELD_TO_PARENT Bucket(...)\` (a bare \`YIELD_TO_PARENT;\` passes nothing). In the root V2 transaction, reference child intents with \`USE_CHILD NamedIntent("...") Intent("subtxid_...")\`, and never lock fees on a newly created virtual account's vault (\`LockUnmodifiedBaseOnNewSubstate\` — on Stokenet, the faucet \`component_tdx_2_1cptxxxxxxxxxfaucetxxxxxxxxx000527798379xxxxxxxxxyulkzl\` can pay the root fee). The web console at \`${origin}/en/console/atomic-swap\` settles V2 swaps in 1 click client-side via WASM.

## Output format

Every tool returns pre-formatted plain text (banner, aligned key/value rows,
tables, fenced code blocks, and a "Next steps" section). It is designed to be
read as-is — quote it or summarise it for the user, do not re-parse it as data.

## Typical workflows

- *"How do NFTs work on Radix?"* → \`search_radix_docs {"query": "NFT"}\` → \`read_radix_doc\` → answer with doc URL.
- *"Where is the validator installation guide?"* → \`search_radix_docs {"query": "validator node"}\` → share the URL from the result.
- *"What does account_rdx1… hold?"* → \`get_account_balances\`.
- *"Send 10 XRD to Bob"* → \`build_manifest_from_template {"templateId": "transfer-tokens", "values": {…}}\` → \`preview_transaction\` → sign with the local \`radix-connector\` (\`setup_wallet_connector\` first if not installed) or in the console.
- *"Sign / actually send this transaction"* → \`setup_wallet_connector\` (install + pair once) → the local connector's \`send_transaction {manifest, network, dapp_definition, origin}\` → \`transaction_status\`.
- *"Create a token called Foo"* → \`build_fungible_token_manifest\` → \`preview_transaction\` → user signs in the console.
- *"Create an NFT collection"* → \`build_nft_collection_manifest\` (name + the initial NFTs) → \`preview_transaction\` → sign.
- *"Give me test XRD / fund my Stokenet account"* → \`build_faucet_manifest {"accountAddress": "account_tdx_2_…"}\` → sign (Stokenet only).
- *"Deploy my Scrypto package"* → \`build_deploy_package_manifest {"rpdHex": "<.rpd hex>"}\` → the local connector's \`deploy_package {"wasm_path": "…/pkg.wasm", "package_definition": …}\` (it reads the WASM from disk).
- *"Register / unregister my validator, change its fee, key or delegation"* → \`get_validator_state\` → \`build_validator_manifest {"account": "account_…", "operations": [{"kind": "register", "values": {"validator": "validator_…"}}, {"kind": "update-fee", "values": {"validator": "validator_…", "feeFactor": "0.05"}}]}\` → \`preview_transaction\` → sign. Console equivalent: ${origin}/en/console/validator-registration.
- *"Set my validator's name, description, icon or website"* → \`build_validator_manifest\` with a \`profile\` operation (only the fields you pass are written) → sign. Console: ${origin}/en/console/validator-profile.
- *"What can I claim from my unstakes?"* → \`list_claimable_stake_nfts {"account": "account_…"}\` → feed the matured ids to \`build_validator_manifest\` as \`claim-xrd\` → sign. Console: ${origin}/en/console/validator-staking.
- *"Create a validator"* → \`build_validator_manifest\` with a single \`create-validator\` operation (it cannot share a transaction with anything) → \`preview_transaction\` → sign → then \`profile\` + \`register\` + \`accept-delegated-stake\` in one transaction → set \`consensus.validator_address\` on the node → \`stake-as-owner\` once the node is synced. Console: ${origin}/en/console/validator-create.
- *"Create a liquidity pool for XRD and my token"* → \`build_pool_manifest {"operation": "create", "account": "account_…", "kind": "two", "resources": ["resource_…xrd", "resource_…"]}\` → sign → \`build_pool_manifest {"operation": "contribute", "pool": "pool_…", "amounts": {…}}\`. Console: ${origin}/en/console/pool-create.
- *"Is this pool safe?"* → \`get_pool_state {"pool": "pool_…"}\`: its security findings (worst first) and every role. A manager of AllowAll, or an XRD manager badge, means anyone can drain it; these check permissions, not code.
- *"Is component_rdx1… safe? Who controls it?"* → \`get_component_info {"component": "component_…"}\`: owner, royalties, verified dApp, what it controls, every role and its security findings. Console: ${origin}/en/console/component-info.
- *"Which of these validators should I stake with?"* → \`get_validator_state {"validator": ["validator_…", "validator_…"], "account": "account_…"}\`: fee and pending fee changes, uptime, APY, warnings, and what the account already has with each. Console equivalent: ${origin}/en/console/validator-info.
- *"Is this airdrop locker safe, and what is waiting for me?"* → \`get_locker_claims {"locker": "locker_…", "account": "account_…"}\`: whether the recoverer can take tokens back before they are claimed, and the claim link.
- *"What do I have in pools?"* → \`get_pool_positions {"account": "account_…"}\`. Console: ${origin}/en/console/pool-positions.
- *"Add liquidity to the Ociswap XRD/HUG pool"* → \`find_pools {"query": "HUG"}\` → \`build_dex_manifest {"operation": "add", "pool": "pool_…", "amounts": {…}}\`. Console: ${origin}/en/console/pool-dex-add.
- *"Claim my Ociswap fees"* → \`get_pool_positions\` → \`build_dex_manifest {"operation": "claim_fees", "pool": "component_…"}\`.
- *"Find the XRD/HUG pool"* → \`find_pools {"query": "HUG"}\` → \`get_pool_state\` on the address it returns.
- *"Airdrop 10,000 of my token to everyone holding X"* → \`plan_holder_distribution {"holdersOf": "resource_…X", "sendResource": "resource_…", "total": "10000"}\` → \`build_locker_manifest {"operation": "create"}\` (once) → \`build_locker_manifest {"operation": "airdrop", "locker": "locker_…", "recipients": <csv>}\` → sign each batch → share the claim link. Console: ${origin}/en/console/locker-airdrop (list source: holders of a token).
- *"Pay these 300 people from a spreadsheet"* → \`build_bulk_send_manifests {"account": "account_…", "recipients": <csv>}\` → sign each batch in order. Console: ${origin}/en/console/bulk-send.
- *"Which validator should I stake with?"* → \`list_validators\` → compare fee/uptime/APY → staking page ${origin}/en/console/staking.
- *"What is this manifest going to do?"* → \`explain_manifest\` (plain-language steps) + \`preview_transaction\` (fees, balance changes).
- *"Is account_rdx1… my old Olympia account? / What was its Olympia address?"* → \`olympia_from_babylon {"babylonAddress": "account_rdx1…"}\` (from the Olympia archive: works for every migrated account, signed on Babylon or not; also resource_rdx1… → the Olympia token and validator_rdx1… → the Olympia validator with the same node key) → \`convert_olympia_address\` on the rdx1… for the wallet-import QR. \`find_olympia_address\` does the same from the account's Babylon signatures only. The other way round (rdx1… → account_…) is \`convert_olympia_address\` alone, offline.
- *"Anything about Radix Olympia (the mainnet before Babylon, July 2021 – 28 Sept 2023)"* → start with \`olympia_lookup {"value": "<rdx1… | rv1… | <symbol>_rr1… | 64-hex tx id | account_/resource_/validator_rdx1…>"}\`, then the specific tool: \`olympia_get_account\` (final balances, stakes, activity, rewards) · \`olympia_get_account_at {day | stateVersion}\` (balances and stakes at any past point, as the official Olympia Gateway) · \`olympia_get_account_transactions\` (paged history) · \`olympia_get_account_funds_flow\` · \`olympia_get_account_rewards {year}\` · \`olympia_get_transaction {id, raw?}\` · \`olympia_list_transactions_by_date {from, to?}\` · \`olympia_list_validators {search?}\` · \`olympia_get_validator\` (stake, share, uptime, delegators, monthly staking activity) · \`olympia_get_validator_delegators {offset}\` · \`olympia_get_validator_rewards {year}\` · \`olympia_get_token {holders}\`. All read the community archive, read-only.
- *"What's the XRD price / network status?"* → \`get_xrd_price\`, \`get_network_status\`.
- *"Log me in / prove who I am"* → the local connector's \`request_login {network, dapp_definition, origin}\` (the persona signs; add \`accounts: {quantity: 1, with_proof: true}\` to prove an account in the same approval) → then \`request_ownership_proof {identity_address, accounts}\` whenever exact accounts must be proven again.
- *"A request never showed on my phone / nothing gets through"* → \`pending_requests\` → \`check_wallet_connection\` → \`connector_log\`; answer or force-close the wallet, then \`await_response\` or \`cancel_request\`. Never resend a request whose failure says \`retry_safe: NO\` If the log shows it never got a turn or a channel, look for other connector processes on the machine (an older version, or a session started before an update) and update/restart them.
- *"What are my accounts / show my balances"* (this server is stateless — it has no "connected wallet") → the local connector's \`request_accounts\` (no signature) to get the address(es) → \`get_account_balances\` for the chosen one.
- *"Who holds token X? What NFTs exist in collection Y?"* → \`get_resource_holders\` (\`all: true\` for every holder), \`get_nft_data\`.
- *"What methods does component_rdx1… expose? What's in its state?"* → \`get_component_blueprint\` (lists methods, argument types, and required roles), \`get_component_state\`, \`get_key_value_store\`. Visual forms with plain inputs & automatic wallet badge proof attachment (including badge-protected recovery methods): ${origin}/en/console/component-panel.
- *"What is this LSU worth in XRD? Which validator backs it?"* → \`inspect_lsu {"lsuResource": "resource_…", "amount": "100"}\`. Console: ${origin}/en/console/lsu-info.
- *"What would XRD be worth with Solana's or Ethereum's market cap?"* → \`compare_crypto_marketcap {"base": "radix", "target": "solana", "amount": "10000"}\`. Console: ${origin}/en/console/crypto-compare.
- *"Migrate all my tokens and NFTs from account A to account B"* → \`prepare_account_migrate {"fromAccount": "account_…", "toAccount": "account_…", "xrdReserve": "5"}\` → \`validate_transaction_manifest\` → \`preview_transaction\` → sign each batch in order. Console: ${origin}/en/console/account-migrate.
- *"Clean up spam tokens / burn dust from my account and block future deposits"* → \`prepare_account_cleanup {"account": "account_…", "resources": ["resource_…"], "denyDeposits": true}\` → \`validate_transaction_manifest\` → \`preview_transaction\` → sign. Console: ${origin}/en/console/account-cleanup.
- *"Recover NFTs/assets stuck/listed on Trove, Trove Pro (Outpost), RadLand, XRDegen or Warpie Dropverse"* → \`scan_recoverable_nfts {"account": "account_…"}\` → \`prepare_nft_recovery {"account": "account_…"}\` → \`validate_transaction_manifest\` → sign on Mainnet or Stokenet (0% extra fee). Console: ${origin}/en/console/nft-recovery.
- *"Swap 100 XRD for 500 HUG (or an NFT) atomically P2P"* → \`prepare_atomic_swap {"mode": "direct" | "subintent", "makerAccount": "account_…", "takerAccount": "account_…", "offer": {…}, "want": {…}}\` → \`validate_transaction_manifest\` → \`preview_transaction\` → sign (\`send_transaction\` for Direct V1, or \`request_pre_authorization\` for Subintent V2). Console: ${origin}/en/console/atomic-swap.

# Tool reference

${toolReference}
`;
}
