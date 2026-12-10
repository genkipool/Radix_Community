---
name: radix-community-web
description: Use the Radix Community MCP server to answer questions about the Radix DLT network from the site docs, inspect any on-ledger entity (accounts, components, packages, resources, validators, transactions), and prepare transaction manifests the user signs in the web console with their Radix wallet.
---

# Radix Community Web — MCP skill

MCP server of https://radix-community.genkipool.com (server name: `radix-community`, version 1.0.0).

## Connection

Streamable HTTP endpoint (stateless, no authentication):

```
https://radix-community.genkipool.com/api/mcp
```

Example (Claude Code): `claude mcp add --transport http radix https://radix-community.genkipool.com/api/mcp`

Generic JSON client config:

```json
{
  "mcpServers": {
    "radix": { "type": "http", "url": "https://radix-community.genkipool.com/api/mcp" }
  }
}
```

## How to work with this server

1. **Site questions** ("where is X?", "what does this site offer?") → `get_site_overview`.
2. **Knowledge questions** ("how do NFTs work on Radix?", "where is the validator install guide?") → `search_radix_docs`, then `read_radix_doc` for the full text. Both accept `locale: "en" | "es"` — answer in the user's language.
3. **On-ledger data** (balances, entity state, transactions, validators, NFTs, holders, component state, blueprints) → the ledger tools. All accept `network: "mainnet" | "stokenet"`; default is mainnet. Never mix networks: mainnet addresses contain `_rdx1`, stokenet ones `_tdx_2_1` (`inspect_address` tells you which network an address belongs to).
4. **Actions** (send tokens, stake, create a token, deploy, log in with Radix, …): this server **cannot sign transactions** (it is stateless). The safe pipeline is: build the manifest (console tools) → `validate_transaction_manifest` → `preview_transaction` (real fees and balance changes, no signature) → `explain_manifest` so the user understands it → **sign**. Signing runs on the user's machine through a separate LOCAL MCP server, `radix-connector` (a small binary from the SDK): call `setup_wallet_connector` for the one-time install steps. **Crucial Pairing Flow**: ALWAYS call `list_wallets` first. If a wallet is already paired, skip pairing and proceed to sign. If not paired, call `pair_wallet`. For the QR code: if your interface supports images, save the base64 PNG to a file (e.g., in the workspace root) and display it via markdown. If your interface is a text-only CLI, print the ASCII art QR code directly to the chat so the user can scan it from their terminal. Tell them to scan it in Radix Wallet (Linked Connectors), and IMMEDIATELY call `pair_status` (which will block until they approve). Then use its `send_transaction` / `request_pre_authorization` / `request_account_proof`, or for personas and data `request_login` (persona login, proof verified locally), `request_ownership_proof` (exact accounts / persona, nothing to pick), `request_authorized` (login, login without challenge or use_persona; reset; ONGOING accounts and persona data) and `request_data` (exact or minimum quantities, emails, phone numbers). To prepare any of these yourself, `build_wallet_request` returns the exact wallet interaction (one-time data, login with or without a challenge, use_persona, ongoing, reset, proof of ownership; a request may share NO address, e.g. a login where only the persona signs), a fresh challenge and the matching connector call; then check the returned signatures server-side with `verify_rola_proofs` (same challenge, network and origin), which explains every failure. **The phone shows ONE request at a time and nothing can withdraw one remotely**: send one request, wait for its result, never fire several in parallel. Every connector failure has a `code`, a `stage` and `retry_safe` — if `retry_safe` is NO (e.g. `NO_ANSWER`: the wallet received it but nobody answered) do NOT resend: ask the user to look at the phone and call `await_response`. If they closed the wallet app meanwhile, it lost the request: ask them to open it again — over iroh, with connector ≥ 0.9.4 and a wallet that reports its requests, the request comes back to the phone by itself and `await_response` gets the answer (older connectors and WebRTC cannot bring it back: `cancel_request` and send it again). Since connector 0.9.5 a closed wallet is noticed over iroh in about 7 s (not 30), and two WebRTC messages arriving at once are no longer lost. Since 0.9.6 a request cleared with `cancel_request` does not come back to a wallet opened later. `PENDING_IN_WALLET` means an earlier request is still waiting (answer it on the phone, or force-close and reopen the wallet if it never shows, then `cancel_request`); `WALLET_UNREACHABLE` / `NOT_DELIVERED` mean it never reached the phone (wallet app closed or in the background — `check_wallet_connection`); `DAPP_NOT_VERIFIED` means the dApp identity would make the wallet refuse or silently drop it (`check_dapp_identity`). Trace any request with `connector_log`; see what is waiting with `pending_requests`. **Don't wait blindly**: if nothing reaches the phone within about a minute, stop and read `connector_log` (request_start → turn_taken → channel_open → delivered → answered) to see where it stopped. **Simulation before the phone (connector ≥ 0.6.0)**: `send_transaction` previews the manifest on the Gateway and does not ring the phone when it would fail (`PREVIEW_FAILED`, retry_safe: yes); pass `preview_only: true` to simulate without sending. **Several processes on one link**: two AI sessions, a sudo prompt or a CLI can share the same paired link, and the wallet keeps ONE channel per link — since 0.6.0 connectors take a machine-wide turn and wait for the wallet to settle; an OLDER connector running beside them can make requests vanish. After `update`, restart the AI tool: a running session keeps the binary it started with (Linux: `/proc/<pid>/exe` ends in `(deleted)`). **No network on the phone?** It can still sign over the USB cable: run the connector's local relay (`radix-connector-mcp relay`), list it in `RADIX_CONNECT_RELAYS`, and set it as the wallet's signaling server (URL ending in `/`, STUN never empty); USB tethering alone is not enough — the phone also needs a WireGuard tunnel to this computer as its default route (PamAuthority: `pamauthority wire`). **dApp identity**: ALWAYS pass `dapp_definition` + `origin` to these calls so the wallet shows a verified dApp instead of "unverified" — they are optional for `send_transaction` but REQUIRED for `request_account_proof` (ROLA login), where they are part of the signed message. Get the values from `get_known_addresses {network}` (origin is always `https://radix-community.genkipool.com`; the dApp definition is per-network). **Before prompting the phone**: the wallet must be switched to the same network as the request (Settings → App Settings → Gateways), or it answers `wrongNetwork`. **Never add `lock_fee`** (or `lock_contingent_fee`) to a manifest: the wallet adds its own fee lock from the fee payer the user picks and rejects a manifest that already has one with `invalidRequest`. The builder tools never emit it. If the user prefers not to install the connector, they can paste the manifest at `https://radix-community.genkipool.com/{locale}/console/transaction-manifest` and sign in the browser instead. **ALWAYS show the final transaction URL to the user using the custom dashboard: https://radix-community.genkipool.com/es/dashboard/tx/<intent_hash>**
5. **AI Safety & Manifest Rules (CRITICAL)**: NEVER write or guess Scrypto transaction manifests manually from memory. Radix manifest syntax changes frequently and is highly complex (e.g., strict Enum typing, Option/None wrapping). ALWAYS use the builder tools provided by this server (`build_fungible_token_manifest`, `build_manifest_from_template`, `build_validator_manifest`, …). Furthermore, BEFORE calling `send_transaction` on the local connector to prompt the user's phone, you MUST pass the manifest through `validate_transaction_manifest`. If validation fails, DO NOT prompt the user; fix the errors or use the builder tools.

6. **Validators**: read the current state with `get_validator_state` before proposing any change, list what is possible with `list_validator_operations`, then build with `build_validator_manifest`, which resolves the owner badges the account holds and composes a single proof for all of them. It refuses the three combinations that go wrong on-ledger, and two of them are silent failures rather than errors: **register + unregister** (or two fee changes) in one transaction COMMIT with the last one quietly winning, and **unstake + claim-xrd on the same validator** aborts the whole transaction. **create-validator** must travel alone. Never hand-assemble a validator manifest to work around a refusal — the refusal is the ledger behaviour, not a limitation of the tool.

   **Bringing a validator up**, in this order:
   1. `create-validator` on its own, with the node's public key (`/system/identity` → `public_key_hex`), the fee factor and a `payment` in XRD. The creation fee is priced in USD, so preview first: the balance changes show what it really costs and any unused XRD comes back to the account. On Stokenet, fund the account with `build_faucet_manifest` beforehand. The owner badge lands in the account as soon as the transaction commits, and the tools read it live.
   2. One transaction with `profile` + `register` + `accept-delegated-stake` (all owner-gated, one proof for the three).
   3. The node operator sets `consensus.validator_address` to the new `validator_…` address on the node and restarts it; without it the node never validates.
   4. `stake-as-owner` once the node is synced (`/system/health` reports `UP`, not `SYNCING`): an active validator whose node is still catching up misses every proposal it is given.

8. **Native pools**: when the user names a pool instead of giving its address, resolve it with `find_pools` (it also finds Account Lockers); read with `get_pool_state` first; build with `build_pool_manifest`. The engine fixes who can do what: `contribute`, `protected_deposit` and `protected_withdraw` need the **pool manager role**, `redeem` is public, and the owner role writes the metadata of the pool and of its pool unit. So the manager rule is the pool's whole security: **never create a pool whose manager is AllowAll** (anyone could drain it with protected_withdraw; real mainnet pools have been created that way). `build_pool_manifest` with `operation: "create"` always guards the pool with a badge, minted in the same transaction unless you pass `managerBadge`. When `get_pool_state` reports `drainable: true`, tell the user to redeem their pool units right away and move to a new, badge-guarded pool. **One pool operation per transaction**: send each manifest `build_pool_manifest` returns on its own. Never concatenate two of them (for instance two contributions to different pools) into one transaction: the ledger accepts it and the preview passes, but the Radix Wallet for Android fails while signing it (it inserts each guarantee twice; fix proposed in radixdlt/babylon-wallet-android#1449), so the user gets an error and nothing is submitted. A native pool cannot be deleted; to retire one use `operation: "manage"` with any of `emptyReserves`, `markRetired` and `freezeProfile`, all in one transaction. `freezeProfile` is irreversible (it locks the profile metadata and the owner role), so ask the user to confirm it first; the manager role of a native pool can never be locked.

8b. **Liquidity in DEX pools**: a native pool a DEX runs (Ociswap Basic or Flex, DefiPlaza, Reddicks) answers only to the DEX component, so `build_pool_manifest` "contribute" fails there: add liquidity with `build_dex_manifest {"operation": "add"}`, which reads the DEX from the ledger, checks the component really runs the pool and simulates what the account receives. Ociswap Precision pools are concentrated liquidity: each position is an NFT, not pool units; claim its fees with `"claim_fees"` (the position stays) or close it with `"withdraw_positions"`. A position out of range (the price has left its tick bounds) earns no fees until the price comes back: `get_pool_positions` flags it; tell the user, and to move it, withdraw it and add again with a range around the current price. Start with `get_pool_positions` to see what an account has in pools, with values, the DEX's APR and how a unit's value moved over 7 and 30 days. On mainnet each DEX's own API is asked whether it lists the component: when it does not, say so plainly and let the user decide before signing; on Stokenet nothing can be checked that way.

9. **Distributions and airdrops**: `get_resource_holders` (`all: true` for every holder) → `plan_holder_distribution` (equal or pro rata, truncated to the token's divisibility) → **`build_locker_manifest`** (`create` once, then `airdrop` with the CSV) or `build_bulk_send_manifests`. Prefer the **AccountLocker**: accounts that accept deposits get the tokens at once and the rest stay claimable at the claim page the tool returns, instead of being lost or bounced. Both tools return **several transactions**: sign them one at a time, in order. A transaction holds at most 40 recipients because the engine caps a transaction at 256 events and each new account emits several. Recipients claim with `build_locker_manifest { operation: "claim" }`; only their own account can.

7. **Transient Gateway errors**: a tool failing with `NotSyncedUpError` means the Gateway is over a minute behind the ledger. Wait about 20 seconds and call it again unchanged; nothing about the request is wrong.

10. **Known Radix Wallet bugs** (fixes proposed upstream, not released yet). Recognise the symptom and give the user the workaround instead of resending:
   - **Requests reach the phone but are never shown** (Android, radixdlt/babylon-wallet-android#1451): every request or reconnection opens a WebRTC data channel, and after 16 since the wallet app started the wallet stops reading new ones. `connector_log` reaches `delivered`, the phone shows nothing, the request ends `NO_ANSWER`, and it only happens after the app has been open for a while. Ask the user to force-close and reopen the wallet app, then `cancel_request` and send again. Connectors ≥ 0.9.3 close every channel they open, but only the wallet fix ends it.
   - **Sharing a persona without the data asked for closes the wallet** (Android, #1452): on a one-time persona data request (`request_data` with names, emails or phone numbers) Continue is enabled for any persona, and pressing it with one that lacks a field closes the app and the dApp gets no answer. Ask only for the data you need, and before sending tell the user to pick a persona that has it, or to add it first (Personas → the persona → Edit).
   - **Proof of ownership of the persona alone never completes** (Android, #1448): a request whose `proofOfOwnership` names only the persona (no accounts) keeps showing "Verify Persona" after it is signed and never answers. Until it is fixed, include an account in the proof, or use a login with a challenge (`request_login`), which works.
   - **Two pool operations in one transaction fail while signing** (Android, #1449): see Native pools — one pool manifest per transaction.
   - **Cancelling in a web page leaves the request pending in the browser extension** (radixdlt/radix-dapp-toolkit#327): with dApp Toolkit 2.3.0, `rdt.disconnect()` (and any dApp cancel built on it) does not tell the Radix Connector extension, so its pending card stays and the wallet can still show the request; the cancel of the toolkit's connect button does. This site's cancel buttons go through that one. On another dApp, tell the user to cancel it from the card in the extension, or to answer it on the phone.
   - **A link removed in the wallet** (Settings → Linked Connectors) is forgotten at once by connectors ≥ 0.9.3; older ones keep trying it until restarted. If the user removed the link, pair again with `pair_wallet`.

11. **Account migration, spam cleanup & P2P atomic swaps (V1 & V2 Subintents)**:
   - **Account migration (`prepare_account_migrate`)**: automatically inspects resource roles and skips non-withdrawable soulbound/locked resources (`withdrawer !== AllowAll`), uses exact 18-decimal `Big` arithmetic so full-balance withdrawals never fail with `InsufficientBalance`, and splits large accounts into safe batches. Always keep an `xrdReserve` (default 5 XRD) unless draining completely.
   - **Spam & dust cleanup (`prepare_account_cleanup`)**: inspects both `withdrawer` and `burner` roles — burnable tokens (`burner === AllowAll`) are destroyed via `BURN_RESOURCE`; non-burnable spam is routed to a burn/trash account, and optional `denyDeposits: true` adds `set_resource_preference(..., Disallow)` to block future spam of that resource.
   - **Legacy marketplace & contract asset recovery (`scan_recoverable_nfts` → `prepare_nft_recovery`)**: scans Mainnet (Trove Pro / Outpost, Trove Marketplace Barter v1 & v2, RadLand, XRDegen, Warpie Dropverse, Fly Market, Lemonex) and Stokenet (dynamic OpenTrader / Barter discovery) with **0% platform fee** (no `lock_fee`). Network is auto-detected from `account_rdx1…` / `account_tdx_2_1…`, and Trove Pro (`cancel_royal_listing`) returns NFTs directly to the Outpost hub's original `my_account` (warn the user if it differs from the key-holding account).
   - **P2P Atomic Swap (`prepare_atomic_swap`)**: supports multi-resource swaps (fungibles + NFTs) in two modes:
     - **Direct V1**: both accounts sign the same transaction manifest (ideal for swapping between your own accounts or co-signing in one wallet).
     - **Subintent V2 (Pre-Authorization)**: trustless OTC swap between two different people. Never put `lock_fee` inside a Subintent (the wallet rejects reserved instructions). A Subintent must explicitly pass withdrawn assets to the parent via `TAKE_FROM_WORKTOP ... Bucket(...)` + `YIELD_TO_PARENT Bucket(...)` (a bare `YIELD_TO_PARENT;` passes nothing). In the root V2 transaction, reference child intents with `USE_CHILD NamedIntent("...") Intent("subtxid_...")`, and never lock fees on a newly created virtual account's vault (`LockUnmodifiedBaseOnNewSubstate` — on Stokenet, the faucet `component_tdx_2_1cptxxxxxxxxxfaucetxxxxxxxxx000527798379xxxxxxxxxyulkzl` can pay the root fee). The web console at `https://radix-community.genkipool.com/en/console/atomic-swap` settles V2 swaps in 1 click client-side via WASM.

## Output format

Every tool returns pre-formatted plain text (banner, aligned key/value rows,
tables, fenced code blocks, and a "Next steps" section). It is designed to be
read as-is — quote it or summarise it for the user, do not re-parse it as data.

## Typical workflows

- *"How do NFTs work on Radix?"* → `search_radix_docs {"query": "NFT"}` → `read_radix_doc` → answer with doc URL.
- *"Where is the validator installation guide?"* → `search_radix_docs {"query": "validator node"}` → share the URL from the result.
- *"What does account_rdx1… hold?"* → `get_account_balances`.
- *"Send 10 XRD to Bob"* → `build_manifest_from_template {"templateId": "transfer-tokens", "values": {…}}` → `preview_transaction` → sign with the local `radix-connector` (`setup_wallet_connector` first if not installed) or in the console.
- *"Sign / actually send this transaction"* → `setup_wallet_connector` (install + pair once) → the local connector's `send_transaction {manifest, network, dapp_definition, origin}` → `transaction_status`.
- *"Create a token called Foo"* → `build_fungible_token_manifest` → `preview_transaction` → user signs in the console.
- *"Create an NFT collection"* → `build_nft_collection_manifest` (name + the initial NFTs) → `preview_transaction` → sign.
- *"Give me test XRD / fund my Stokenet account"* → `build_faucet_manifest {"accountAddress": "account_tdx_2_…"}` → sign (Stokenet only).
- *"Deploy my Scrypto package"* → `build_deploy_package_manifest {"rpdHex": "<.rpd hex>"}` → the local connector's `deploy_package {"wasm_path": "…/pkg.wasm", "package_definition": …}` (it reads the WASM from disk).
- *"Register / unregister my validator, change its fee, key or delegation"* → `get_validator_state` → `build_validator_manifest {"account": "account_…", "operations": [{"kind": "register", "values": {"validator": "validator_…"}}, {"kind": "update-fee", "values": {"validator": "validator_…", "feeFactor": "0.05"}}]}` → `preview_transaction` → sign. Console equivalent: https://radix-community.genkipool.com/en/console/validator-registration.
- *"Set my validator's name, description, icon or website"* → `build_validator_manifest` with a `profile` operation (only the fields you pass are written) → sign. Console: https://radix-community.genkipool.com/en/console/validator-profile.
- *"What can I claim from my unstakes?"* → `list_claimable_stake_nfts {"account": "account_…"}` → feed the matured ids to `build_validator_manifest` as `claim-xrd` → sign. Console: https://radix-community.genkipool.com/en/console/validator-staking.
- *"Create a validator"* → `build_validator_manifest` with a single `create-validator` operation (it cannot share a transaction with anything) → `preview_transaction` → sign → then `profile` + `register` + `accept-delegated-stake` in one transaction → set `consensus.validator_address` on the node → `stake-as-owner` once the node is synced. Console: https://radix-community.genkipool.com/en/console/validator-create.
- *"Create a liquidity pool for XRD and my token"* → `build_pool_manifest {"operation": "create", "account": "account_…", "kind": "two", "resources": ["resource_…xrd", "resource_…"]}` → sign → `build_pool_manifest {"operation": "contribute", "pool": "pool_…", "amounts": {…}}`. Console: https://radix-community.genkipool.com/en/console/pool-create.
- *"Is this pool safe?"* → `get_pool_state {"pool": "pool_…"}`: its security findings (worst first) and every role. A manager of AllowAll, or an XRD manager badge, means anyone can drain it; these check permissions, not code.
- *"Is component_rdx1… safe? Who controls it?"* → `get_component_info {"component": "component_…"}`: owner, royalties, verified dApp, what it controls, every role and its security findings. Console: https://radix-community.genkipool.com/en/console/component-info.
- *"Which of these validators should I stake with?"* → `get_validator_state {"validator": ["validator_…", "validator_…"], "account": "account_…"}`: fee and pending fee changes, uptime, APY, warnings, and what the account already has with each. Console equivalent: https://radix-community.genkipool.com/en/console/validator-info.
- *"Is this airdrop locker safe, and what is waiting for me?"* → `get_locker_claims {"locker": "locker_…", "account": "account_…"}`: whether the recoverer can take tokens back before they are claimed, and the claim link.
- *"What do I have in pools?"* → `get_pool_positions {"account": "account_…"}`. Console: https://radix-community.genkipool.com/en/console/pool-positions.
- *"Swap tokens directly on an Ociswap or DefiPlaza pool"* → `find_pools {"query": "…"}` → `build_dex_manifest {"operation": "swap", "account": "account_…", "pool": "component_…", "inputResource": "resource_…", "inputAmount": "100", "slippagePct": 1}`. Console: https://radix-community.genkipool.com/en/console/pool-dex-swap.
- *"Add liquidity to the Ociswap XRD/HUG pool"* → `find_pools {"query": "HUG"}` → `build_dex_manifest {"operation": "add", "pool": "pool_…", "amounts": {…}}`. Console: https://radix-community.genkipool.com/en/console/pool-dex-add.
- *"Claim my Ociswap fees"* → `get_pool_positions` → `build_dex_manifest {"operation": "claim_fees", "pool": "component_…"}`.
- *"Find the XRD/HUG pool"* → `find_pools {"query": "HUG"}` → `get_pool_state` on the address it returns.
- *"Airdrop 10,000 of my token to everyone holding X"* → `plan_holder_distribution {"holdersOf": "resource_…X", "sendResource": "resource_…", "total": "10000"}` → `build_locker_manifest {"operation": "create"}` (once) → `build_locker_manifest {"operation": "airdrop", "locker": "locker_…", "recipients": <csv>}` → sign each batch → share the claim link. Console: https://radix-community.genkipool.com/en/console/locker-airdrop (list source: holders of a token).
- *"Pay these 300 people from a spreadsheet"* → `build_bulk_send_manifests {"account": "account_…", "recipients": <csv>}` → sign each batch in order. Console: https://radix-community.genkipool.com/en/console/bulk-send.
- *"Which validator should I stake with?"* → `list_validators` → compare fee/uptime/APY → staking page https://radix-community.genkipool.com/en/console/staking.
- *"What is this manifest going to do?"* → `explain_manifest` (plain-language steps) + `preview_transaction` (fees, balance changes).
- *"Is account_rdx1… my old Olympia account? / What was its Olympia address?"* → `olympia_from_babylon {"babylonAddress": "account_rdx1…"}` (from the Olympia archive: works for every migrated account, signed on Babylon or not; also resource_rdx1… → the Olympia token and validator_rdx1… → the Olympia validator with the same node key) → `convert_olympia_address` on the rdx1… for the wallet-import QR. `find_olympia_address` does the same from the account's Babylon signatures only. The other way round (rdx1… → account_…) is `convert_olympia_address` alone, offline.
- *"Anything about Radix Olympia (the mainnet before Babylon, July 2021 – 28 Sept 2023)"* → start with `olympia_lookup {"value": "<rdx1… | rv1… | <symbol>_rr1… | 64-hex tx id | account_/resource_/validator_rdx1…>"}`, then the specific tool: `olympia_get_account` (final balances, stakes, activity, rewards) · `olympia_get_account_at {day | stateVersion}` (balances and stakes at any past point, as the official Olympia Gateway) · `olympia_get_account_transactions` (paged history) · `olympia_get_account_funds_flow` · `olympia_get_account_rewards {year}` · `olympia_get_transaction {id, raw?}` · `olympia_list_transactions_by_date {from, to?}` · `olympia_list_validators {search?}` · `olympia_get_validator` (stake, share, uptime, delegators, monthly staking activity) · `olympia_get_validator_delegators {offset}` · `olympia_get_validator_rewards {year}` · `olympia_get_token {holders}`. All read the community archive, read-only.
- *"What's the XRD price / network status?"* → `get_xrd_price`, `get_network_status`.
- *"Log me in / prove who I am"* → the local connector's `request_login {network, dapp_definition, origin}` (the persona signs; add `accounts: {quantity: 1, with_proof: true}` to prove an account in the same approval) → then `request_ownership_proof {identity_address, accounts}` whenever exact accounts must be proven again.
- *"A request never showed on my phone / nothing gets through"* → `pending_requests` → `check_wallet_connection` → `connector_log`; answer or force-close the wallet, then `await_response` or `cancel_request`. Never resend a request whose failure says `retry_safe: NO` If the log shows it never got a turn or a channel, look for other connector processes on the machine (an older version, or a session started before an update) and update/restart them.
- *"What are my accounts / show my balances"* (this server is stateless — it has no "connected wallet") → the local connector's `request_accounts` (no signature) to get the address(es) → `get_account_balances` for the chosen one.
- *"Who holds token X? What NFTs exist in collection Y?"* → `get_resource_holders` (`all: true` for every holder), `get_nft_data`.
- *"What methods does component_rdx1… expose? What's in its state?"* → `get_component_blueprint`, `get_component_state`, `get_key_value_store`.
- *"What is this LSU worth in XRD? Which validator backs it?"* → `inspect_lsu {"lsuResource": "resource_…", "amount": "100"}`. Console: https://radix-community.genkipool.com/en/console/lsu-info.
- *"What would XRD be worth with Solana's or Ethereum's market cap?"* → `compare_crypto_marketcap {"base": "radix", "target": "solana", "amount": "10000"}`. Console: https://radix-community.genkipool.com/en/console/crypto-compare.
- *"Migrate all my tokens and NFTs from account A to account B"* → `prepare_account_migrate {"fromAccount": "account_…", "toAccount": "account_…", "xrdReserve": "5"}` → `validate_transaction_manifest` → `preview_transaction` → sign each batch in order. Console: https://radix-community.genkipool.com/en/console/account-migrate.
- *"Clean up spam tokens / burn dust from my account and block future deposits"* → `prepare_account_cleanup {"account": "account_…", "resources": ["resource_…"], "denyDeposits": true}` → `validate_transaction_manifest` → `preview_transaction` → sign. Console: https://radix-community.genkipool.com/en/console/account-cleanup.
- *"Recover NFTs/assets stuck/listed on Trove, Trove Pro (Outpost), RadLand, XRDegen, Warpie Dropverse, Fly Market or Lemonex"* → `scan_recoverable_nfts {"account": "account_…"}` → `prepare_nft_recovery {"account": "account_…"}` → `validate_transaction_manifest` → sign on Mainnet or Stokenet (0% extra fee). Console: https://radix-community.genkipool.com/en/console/nft-recovery.
- *"Swap 100 XRD for 500 HUG (or an NFT) atomically P2P"* → `prepare_atomic_swap {"mode": "direct" | "subintent", "makerAccount": "account_…", "takerAccount": "account_…", "offer": {…}, "want": {…}}` → `validate_transaction_manifest` → `preview_transaction` → sign (`send_transaction` for Direct V1, or `request_pre_authorization` for Subintent V2). Console: https://radix-community.genkipool.com/en/console/atomic-swap.

# Tool reference

## Site navigation

### `get_site_overview` — Get site overview

Map of the Radix Community web: every section with its URL and what it offers. Call it first when you need to know where something lives on the site.

- `locale` ("en" | "es"; required, default: "en") — Language of the descriptions and generated URLs: "en" or "es"

### `compare_crypto_marketcap` — Compare Crypto Market Cap

Compares two cryptocurrencies by market cap (or FDV) and calculates the projected price of the base coin (e.g. Radix XRD) if it reached the market cap of the target coin (e.g. Bitcoin BTC).

- `baseCoin` (string; required, default: "radix") — Base coin id, symbol, or name (default: radix)
- `targetCoin` (string; required, default: "bitcoin") — Target coin id, symbol, or name (default: bitcoin)
- `mode` ("mcap" | "fdv"; required, default: "mcap") —
- `amount` (number; optional) — Optional holding amount of baseCoin to project portfolio value

## Documentation & knowledge

### `search_radix_docs` — Search Radix docs

Searches the curated documentation of the site (whitepapers, Scrypto/developer guides, node & validator guides, DeFi concepts). Returns matching documents with their URL. Call without "query" to list every available document. Use read_radix_doc to fetch the full content.

- `query` (string; optional) — Free-text search, e.g. "install validator" or "NFT". Omit to list all docs.
- `locale` ("en" | "es"; required, default: "en") — Language of the returned content: "en" (English) or "es" (Spanish)

### `read_radix_doc` — Read a Radix doc

Returns the full content of one curated documentation page as Markdown, in English or Spanish. Get valid doc ids from search_radix_docs.

- `docId` (string; required) — Document id, e.g. "scrypto-basics" or "babylon-guide"
- `locale` ("en" | "es"; required, default: "en") — Language of the returned content: "en" (English) or "es" (Spanish)

## Ledger (on-chain data)

### `lookup_entity` — Look up a ledger entity

Fetches the on-ledger state of any Radix address: accounts, components, packages, resources (tokens/NFTs), validators, pools, … Returns entity type, metadata and a summary of its details. For account token balances prefer get_account_balances.

- `address` (string; required) — Bech32m Radix address, e.g. account_rdx1…, component_rdx1…, package_rdx1…, resource_rdx1…, validator_rdx1…
- `network` ("mainnet" | "stokenet"; required, default: "mainnet") — Radix network: "mainnet" (production) or "stokenet" (testnet)

### `get_account_balances` — Get account balances

Lists the fungible tokens (with amounts) and non-fungible tokens (with local ids) held by a Radix account.

- `address` (string; required) — Account address (account_rdx1… / account_tdx_2_1…)
- `network` ("mainnet" | "stokenet"; required, default: "mainnet") — Radix network: "mainnet" (production) or "stokenet" (testnet)

### `get_transaction` — Get transaction details

Fetches a committed transaction by its intent hash (txid_…): status, fee, timestamp, affected entities, balance changes and the transaction manifest.

- `intentHash` (string; required) — Transaction intent hash (txid_…)
- `network` ("mainnet" | "stokenet"; required, default: "mainnet") — Radix network: "mainnet" (production) or "stokenet" (testnet)

### `list_validators` — List network validators

Lists the validators of the Radix network ordered by stake rank, with stake, fee, uptime and APY. Filter by name or address with "find". Use it to answer questions about staking targets or a specific validator.

- `network` ("mainnet" | "stokenet"; required, default: "mainnet") — Radix network: "mainnet" (production) or "stokenet" (testnet)
- `find` (string; optional) — Optional case-insensitive filter on validator name or address
- `limit` (integer; required, default: 20) — Max validators to return

### `get_network_status` — Get network status

Current status of the Radix network: epoch, total XRD staked, number of active validators, average APY and average uptime.

- `network` ("mainnet" | "stokenet"; required, default: "mainnet") — Radix network: "mainnet" (production) or "stokenet" (testnet)

### `get_xrd_price` — Get XRD market data

Live XRD market data from CoinGecko: price in USD and EUR, 24h change, market cap, circulating supply and total value locked.

_No parameters._

### `get_recent_transactions` — Get recent network transactions

Latest committed transactions network-wide, newest first. Use get_transaction with an intent hash for the full breakdown of one of them.

- `network` ("mainnet" | "stokenet"; required, default: "mainnet") — Radix network: "mainnet" (production) or "stokenet" (testnet)
- `limit` (integer; required, default: 10) — Max transactions to return

### `get_address_transactions` — Get transactions of an address

Transaction history of any entity (account, validator, component, resource), newest first. The first page already shows the most recent activity, which is what users almost always want. Accounts can have thousands of transactions: do NOT keep paging to the end — only fetch more pages (with the returned cursor) if the user explicitly asks for older history. Use get_transaction for the full breakdown of one of them.

- `address` (string; required) — Bech32m Radix address, e.g. account_rdx1…, component_rdx1…, package_rdx1…, resource_rdx1…, validator_rdx1…
- `network` ("mainnet" | "stokenet"; required, default: "mainnet") — Radix network: "mainnet" (production) or "stokenet" (testnet)
- `limit` (integer; required, default: 10) — Max transactions to return per page
- `cursor` (string; optional) — Pagination cursor from a previous call, to fetch the next (older) page

### `get_nft_data` — Get NFT ids and data

Explores a non-fungible resource (NFT collection): without "ids" it lists the local ids of the collection; with "ids" it returns the decoded on-ledger data (traits, fields) of those NFTs (max 10 per call).

- `resourceAddress` (string; required) — Non-fungible resource address (resource_rdx1…)
- `ids` (array; optional) — NFT local ids, e.g. ["#1#", "#2#"] or ["<member_1>"]. Omit to list the collection ids.
- `network` ("mainnet" | "stokenet"; required, default: "mainnet") — Radix network: "mainnet" (production) or "stokenet" (testnet)

### `get_resource_holders` — Get holders of a resource

Lists the holders of any token or NFT collection, largest first, with concentration (top holder, top 10) and holder kinds (accounts, pools, lockers, components). By default the first page (100); with "all": true every page (up to 20,000 holders). Filters: kinds, minAmount, exclude. For an airdrop to these holders use plan_holder_distribution.

- `resourceAddress` (string; required) — Resource address (resource_rdx1…)
- `all` (boolean; required, default: false) — Read every page instead of only the largest 100 holders
- `kinds` (array; optional) — Keep only these holder kinds (default: all)
- `minAmount` (number; optional) — Drop holders below this amount
- `exclude` (array; optional) — Addresses to leave out
- `network` ("mainnet" | "stokenet"; required, default: "mainnet") — Radix network: "mainnet" (production) or "stokenet" (testnet)

### `get_component_state` — Get decoded component state

Live decoded on-ledger state of a component (oracle prices, pool reserves, configuration, …) plus its package and blueprint. For the callable methods use get_component_blueprint.

- `address` (string; required) — Component address (component_rdx1… / pool_rdx1…)
- `network` ("mainnet" | "stokenet"; required, default: "mainnet") — Radix network: "mainnet" (production) or "stokenet" (testnet)

### `get_key_value_store` — Read a key-value store

Reads the entries of an on-ledger key-value store (component internal storage), decoded to JSON. KVS addresses appear inside component state as internal_keyvaluestore_….

- `address` (string; required) — Key-value store address (internal_keyvaluestore_…)
- `network` ("mainnet" | "stokenet"; required, default: "mainnet") — Radix network: "mainnet" (production) or "stokenet" (testnet)

### `get_component_blueprint` — Get blueprint interface

Callable interface of a component or package blueprint: every function/method with its argument names and types. Pass a component address (the blueprint is resolved automatically) or a package address plus optional blueprintName.

- `address` (string; required) — Component (component_rdx1…) or package (package_rdx1…) address
- `blueprintName` (string; optional) — Blueprint name inside a package. Ignored for component addresses.
- `network` ("mainnet" | "stokenet"; required, default: "mainnet") — Radix network: "mainnet" (production) or "stokenet" (testnet)

### `olympia_lookup` — Look up anything on Olympia

Identifies any Radix Olympia identifier and returns its essentials: an account (rdx1…), a validator (rv1…), a token rri (<symbol>_rr1…), a transaction id (64 hex), or a Babylon account_/resource_/validator_ address (answered for the Olympia account, token or validator it comes from). Olympia was the Radix mainnet from July 2021 to 28 September 2023; data comes from the community archive. Start here, then use the specific olympia_* tool it points to.

- `value` (string; required) — Any Olympia identifier, or a Babylon account_/resource_/validator_ address

### `olympia_get_account` — Get an Olympia account

An Olympia account as Olympia ended: its Babylon successor and public key, XRD (liquid, staked, unstaking), every token balance, its stakes per validator, activity (tx count, first and last transaction, fees paid) and lifetime staking rewards. Accepts the rdx1… address or the account_rdx1… it became. Read-only.

- `address` (string; required) — Olympia account address (rdx1…) or the Babylon account it became (account_rdx1…)

### `olympia_get_account_at` — Get an Olympia account at a past date

What an Olympia account held at one point of Olympia, not only at its end: liquid XRD, every token balance and its stakes per validator (staked, pending stake, unstaking), valued as the official Olympia Gateway values them at that state version. Give a UTC day (read at its last state version) or an exact state version. Accepts the rdx1… address or the account_rdx1… it became. Read-only.

- `address` (string; required) — Olympia account address (rdx1…) or the Babylon account it became (account_rdx1…)
- `day` (string; optional) — UTC day of Olympia, YYYY-MM-DD (2021-07-26 to 2023-09-28); read at its last state version
- `stateVersion` (integer; optional) — Exact Olympia state version, instead of a day

### `olympia_get_account_transactions` — List an Olympia account’s transactions

An Olympia account’s transactions, newest first, with its own actions and balance changes in each. Paginated: pass the returned nextCursor as `before` for the next page. Read-only.

- `address` (string; required) — Olympia account address (rdx1…) or the Babylon account it became (account_rdx1…)
- `limit` (integer; required, default: 20) — Transactions per page (1-50)
- `before` (string; optional) — nextCursor of the previous page (a state version)

### `olympia_get_account_funds_flow` — Get an Olympia account’s funds flow

Where an Olympia account’s XRD came from and went: its counterparties over its latest 5,000 movements, with XRD received from and sent to each and the transactions they shared. Read-only.

- `address` (string; required) — Olympia account address (rdx1…) or the Babylon account it became (account_rdx1…)
- `limit` (integer; required, default: 25) — Counterparties to list

### `olympia_get_account_rewards` — Get an Olympia account’s staking rewards

An Olympia account’s staking rewards in one year, per day and validator: what it earned as a delegator and, if it owned a validator, the fee. Totals included. Read-only.

- `address` (string; required) — Olympia account address (rdx1…) or the Babylon account it became (account_rdx1…)
- `year` (integer; required) — Calendar year, 2021 to 2023

### `olympia_get_transaction` — Get an Olympia transaction

An Olympia transaction in full: date, epoch and round, fee and fee payer, message, every action (transfers, stakes, unstakes, token creation, mints, burns) and every balance change. Optionally the signed transaction in hex. Every transaction in the archive was committed successfully. Read-only.

- `id` (string; required) — Olympia transaction id (64 hex characters)
- `raw` (boolean; required, default: false) — Include the signed transaction payload in hex

### `olympia_list_transactions_by_date` — List Olympia transactions in a date range

Every Olympia transaction between two UTC days (inclusive), newest first, with actions and balance changes. Olympia ran from 2021-07-26 to 2023-09-28. Paginated: pass nextCursor as `before`. Read-only.

- `from` (string; required) — UTC day, YYYY-MM-DD
- `to` (string; optional) — Last UTC day, YYYY-MM-DD (default: same as from)
- `limit` (integer; required, default: 20) — Transactions per page (1-50)
- `before` (string; optional) — nextCursor of the previous page

### `olympia_list_validators` — List Olympia validators

Every Olympia validator (254) as Olympia ended, biggest stake first: name, address, XRD staked, share of all staked XRD and lifetime uptime (proposals completed out of all it was asked for). Read-only.

- `limit` (integer; required, default: 50) — Validators to list
- `search` (string; optional) — Only those whose name contains this text

### `olympia_get_validator` — Get an Olympia validator

An Olympia validator as Olympia ended: name, web, owner, node key, fee, registration and delegation, XRD staked and share of the network, owner stake, stake-unit factor, delegators, lifetime uptime and proposals, rewards paid out, the top delegators, its stake over time and its monthly staking activity (XRD staked and unstaked). Read-only.

- `address` (string; required) — Olympia validator address (rv1…)

### `olympia_get_validator_delegators` — List an Olympia validator’s delegators

An Olympia validator’s delegators when Olympia ended, biggest stake first, with their share of its stake. Paginated with offset. Read-only.

- `address` (string; required) — Olympia validator address (rv1…)
- `offset` (integer; required, default: 0) — Delegators to skip
- `limit` (integer; required, default: 50) — Delegators per page (1-100)

### `olympia_get_validator_rewards` — Get an Olympia validator’s rewards

An Olympia validator’s rewards in one year, per day: the owner’s fee, what its delegators earned and its total stake that day. Totals included. Read-only.

- `address` (string; required) — Olympia validator address (rv1…)
- `year` (integer; required) — Calendar year, 2021 to 2023

### `olympia_get_token` — Get an Olympia token

An Olympia token: name, symbol, description, web, icon, granularity, whether its supply was fixed or owner-controlled, owner, total supply, minted and burnt, holders count and the largest holders when Olympia ended, plus the Babylon resource it was migrated to. Accepts the rri or the Babylon resource_rdx1… address. Read-only.

- `token` (string; required) — Olympia token rri (e.g. xrd_rr1qy5wfsfh) or the Babylon resource it was migrated to (resource_rdx1…)
- `holders` (integer; required, default: 20) — Largest holders to list (0-100)

### `olympia_from_babylon` — Find the Olympia past of a Babylon address

What a Babylon address was on Olympia, from the archive’s own index (works for every migrated account, signed on Babylon or not): an account_rdx1… gives its Olympia account (rdx1…) and public key; a resource_rdx1… gives the Olympia token it was migrated from; a validator_rdx1… gives the Olympia validator that ran with the same node key. "found: false" means it has no Olympia past. Read-only.

- `babylonAddress` (string; required) — Babylon mainnet address: account_rdx1…, resource_rdx1… or validator_rdx1…

### `inspect_lsu` — Inspect Validator LSU

Inspects a Radix validator Liquid Stake Unit (LSU) resource: owning validator, exact XRD/LSU exchange rate, fiat value, total staked XRD, pending unstake, locked owner stake, and optionally top holders.

- `lsuAddress` (string; required) — LSU resource address (resource_rdx1… or resource_tdx_2_1…)
- `network` ("mainnet" | "stokenet"; required, default: "mainnet") — Radix network: "mainnet" (production) or "stokenet" (testnet)
- `includeHolders` (boolean; required, default: true) —

## Console (transactions & developer utilities)

### `prepare_account_migrate` — Prepare Account Migration / Sweep

Prepares batched Radix transaction manifests to migrate/sweep fungible tokens, LSUs, NFTs, and XRD (leaving a fee reserve) from one account to another. Excludes critical system owner badges by default unless includeCriticalBadges is true.

- `fromAccount` (string; required) —
- `toAccount` (string; required) —
- `network` ("mainnet" | "stokenet"; required, default: "mainnet") — Radix network: "mainnet" (production) or "stokenet" (testnet)
- `xrdReserve` (string; required, default: "2") —
- `includeNfts` (boolean; required, default: true) —
- `includeCriticalBadges` (boolean; required, default: false) —

### `prepare_account_cleanup` — Prepare Account Spam Cleanup & Auto-Deny

Prepares batched Radix transaction manifests to burn freely-burnable spam tokens/NFTs (or sweep non-burnable ones to an optional sinkAccount) and block future deposits via set_resource_preference(Disallowed). Protects XRD, validator LSUs, and system owner badges.

- `account` (string; required) —
- `resources` (array; required) —
- `network` ("mainnet" | "stokenet"; required, default: "mainnet") — Radix network: "mainnet" (production) or "stokenet" (testnet)
- `denyDeposits` (boolean; required, default: true) —
- `sinkAccount` (string; optional) —

### `prepare_atomic_swap` — Prepare P2P Atomic OTC Swap

Prepares a trustless, zero-fee Radix P2P Atomic Swap manifest (single or multi-resource and single or multi-account on each side): either a Subintent V2 pre-authorization manifest for the Maker to sign and share, or a Direct V1 single-transaction atomic swap manifest between accounts.

- `mode` ("subintent" | "direct"; required, default: "subintent") —
- `makerAccount` (any; required) — Maker account address or array of Maker account addresses (primary first; received assets deposit to the first account).
- `takerAccount` (any; optional) — Taker account address or array of Taker account addresses (required when mode is "direct").
- `offer` (any; required) —
- `want` (any; required) —
- `byAccount` (object; optional) — Optional per-account holdings map for splitting withdrawals across multiple accounts (auto-queried from Gateway on mainnet/stokenet when omitted).

### `scan_recoverable_nfts` — Scan Recoverable Contract Assets

Scans Radix marketplace contracts on Mainnet (Trove Pro / Outpost, Trove Marketplace Barter, RadLand, XRDegen, Warpie Dropverse) and Stokenet (dynamic OpenTrader / Barter discovery) for listed NFTs, tokens, or unclaimed drop rewards/earnings. Charges 0% platform fee.

- `account` (string; required) — Radix account address (account_rdx1… for Mainnet or account_tdx_2_1… for Stokenet)
- `network` ("mainnet" | "stokenet"; optional) — Optional Radix network ("mainnet" or "stokenet"); auto-detected from account address when omitted
- `markets` (array; optional) — Optional subset of marketplaces to scan (defaults to all supported on that network)

### `prepare_nft_recovery` — Prepare Contract Asset Recovery Manifests

Scans Radix marketplace contracts on Mainnet or Stokenet and builds safe batched transaction manifests (never emits lock_fee, 0% platform fee). When verify=true (default), dry-runs every batch via Gateway /transaction/preview and auto-splits oversized batches under 85M cost units.

- `account` (string; required) — Radix account address (account_rdx1… for Mainnet or account_tdx_2_1… for Stokenet)
- `network` ("mainnet" | "stokenet"; optional) — Optional Radix network ("mainnet" or "stokenet"); auto-detected from account address when omitted
- `markets` (array; optional) — Optional subset of marketplaces to include
- `resources` (array; optional) — Optional collection/resource address filter
- `keys` (array; optional) — Optional specific item keys returned by scan_recoverable_nfts
- `verify` (boolean; required, default: true) — Preview-verify every batch on Gateway and auto-split under 85M cost units (default true)

### `list_console_tools` — List console tools

Lists every tool of the web developer console (send transactions, staking, token creation, package deployment, metadata, SBOR decoding, …) with its URL and whether it needs a connected wallet. Use it to route the user to the right console page.

- `locale` ("en" | "es"; required, default: "en") — Language of the returned labels/links: "en" or "es"

### `list_manifest_templates` — List manifest templates

Lists the ready-made transaction manifest templates (transfer tokens/NFTs, stake, unstake, claim, mint, burn, create pool, faucet, …) with the fields each one needs. Use build_manifest_from_template to render one.

- `locale` ("en" | "es"; required, default: "en") — Language of the returned labels/links: "en" or "es"

### `build_manifest_from_template` — Build manifest from template

Renders a ready-made transaction manifest template (see list_manifest_templates for ids and fields) with the given field values, validates it, and returns the manifest ready to be signed in the web console.

- `templateId` (string; required) — Template id from list_manifest_templates
- `values` (object; required) — Field values keyed by field key, e.g. { "from": "account_rdx1…", "amount": "10" }
- `network` ("mainnet" | "stokenet"; required, default: "mainnet") — Radix network: "mainnet" (production) or "stokenet" (testnet)
- `locale` ("en" | "es"; required, default: "en") — Language of the returned labels/links: "en" or "es"

### `build_fungible_token_manifest` — Build fungible token manifest

Builds the transaction manifest that creates a new fungible token on Radix with sensible defaults (owner: none, transfers open). The initial supply is deposited into the given account. For NFTs use build_nft_collection_manifest; for advanced role setups send the user to the console create-token tool.

- `accountAddress` (string; required) — Account that receives the initial supply
- `name` (string; required) — Token name, e.g. "My Token"
- `symbol` (string; required) — Ticker symbol, e.g. "MTK"
- `description` (string; optional) — Token description
- `iconUrl` (string; optional) — HTTPS URL of the token icon
- `initialSupply` (string; required) — Initial supply as decimal string, e.g. "1000000"
- `divisibility` (integer; required, default: 18) — Decimal places (0-18)
- `mintable` (boolean; required, default: false) — Allow anyone to mint more supply
- `burnable` (boolean; required, default: false) — Allow anyone to burn supply
- `network` ("mainnet" | "stokenet"; required, default: "mainnet") — Radix network: "mainnet" (production) or "stokenet" (testnet)
- `locale` ("en" | "es"; required, default: "en") — Language of the returned labels/links: "en" or "es"

### `build_nft_collection_manifest` — Build NFT collection manifest

Builds the transaction manifest that creates a new non-fungible resource (NFT collection) on Radix with a set of initial NFTs (name, description, image), sensible defaults (owner: none, transfers open). The NFTs are deposited into the given account. For custom data fields or advanced role setups, send the user to the console create-token tool.

- `accountAddress` (string; required) — Account that receives the minted NFTs
- `name` (string; required) — Collection name, e.g. "My Collection"
- `description` (string; optional) — Collection description
- `iconUrl` (string; optional) — HTTPS URL of the collection icon
- `nfts` (array; required) — Initial NFTs to mint into the collection
- `mintable` (boolean; required, default: false) — Allow minting more NFTs later
- `burnable` (boolean; required, default: false) — Allow burning NFTs
- `network` ("mainnet" | "stokenet"; required, default: "mainnet") — Radix network: "mainnet" (production) or "stokenet" (testnet)
- `locale` ("en" | "es"; required, default: "en") — Language of the returned labels/links: "en" or "es"

### `build_faucet_manifest` — Build a Stokenet faucet manifest

Builds the manifest that requests free test XRD from the Stokenet faucet and deposits it into an account. Stokenet only — mainnet has no faucet. Use it to fund a test account before other transactions.

- `accountAddress` (string; required) — Stokenet account to fund (account_tdx_2_…)
- `locale` ("en" | "es"; required, default: "en") — Language of the returned labels/links: "en" or "es"

### `build_deploy_package_manifest` — Prepare a Scrypto package deployment

Decodes a compiled .rpd package definition (Manifest SBOR) into the value needed to publish a Scrypto package, and returns the exact deploy_package call to run on the local radix-connector. The WASM is NOT handled here (too large for the agent) — the connector reads it from disk. Use this before deploy_package.

- `rpdHex` (string; required) — Hex-encoded contents of the compiled .rpd package-definition file
- `owner` ("none" | "allowAll"; required, default: "none") — Package owner: "none" (no owner) or "allowAll" (anyone can update it)
- `network` ("mainnet" | "stokenet"; required, default: "mainnet") — Radix network: "mainnet" (production) or "stokenet" (testnet)

### `validate_transaction_manifest` — Validate a transaction manifest

Statically validates Radix transaction manifest syntax with the Radix Engine Toolkit and reports the exact parse error if invalid.

- `manifest` (string; required) — Transaction manifest source text
- `network` ("mainnet" | "stokenet"; required, default: "mainnet") — Radix network: "mainnet" (production) or "stokenet" (testnet)

### `preview_transaction` — Preview (simulate) a transaction

Dry-runs a transaction manifest on the Gateway without any signature: returns the execution status, total fee in XRD, per-entity balance changes and engine logs. Always preview a manifest before asking the user to sign it.

- `manifest` (string; required) — Transaction manifest source text
- `network` ("mainnet" | "stokenet"; required, default: "mainnet") — Radix network: "mainnet" (production) or "stokenet" (testnet)
- `locale` ("en" | "es"; required, default: "en") — Language of the returned labels/links: "en" or "es"
- `blobs` (array; optional) — Hex-encoded blobs referenced by the manifest via Blob("<hash>"), e.g. package WASM. Required to dry-run a package deploy.

### `explain_manifest` — Explain a transaction manifest

Translates a Radix transaction manifest into a plain-language, step-by-step explanation (withdrawals, deposits, proofs, component calls, …) in English or Spanish. Use it to help the user understand what they are about to sign.

- `manifest` (string; required) — Transaction manifest source text
- `locale` ("en" | "es"; required, default: "en") — Language of the returned labels/links: "en" or "es"

### `decode_sbor` — Decode an SBOR payload

Decodes a hex-encoded SBOR payload (component state, events, schemas) into human-readable text. Scrypto vs Manifest SBOR is auto-detected from the prefix byte.

- `hex` (string; required) — Hex-encoded SBOR payload (starts with 5c for Scrypto, 4d for Manifest)
- `network` ("mainnet" | "stokenet"; required, default: "mainnet") — Radix network: "mainnet" (production) or "stokenet" (testnet)

### `convert_olympia_address` — Convert Olympia address

Converts a legacy Olympia address (rdx1… account or _rr1… resource) into its Babylon equivalent. For accounts it also returns the compressed secp256k1 public key embedded in the address, and the wallet-import QR payload string the Radix Wallet scans to import the legacy account (Settings → "Import from a Legacy Wallet"). Render that string as a QR (or save it) to complete the import. The payload holds only public data, never a seed phrase or private key.

- `olympiaAddress` (string; required) — Olympia address (rdx1… or …_rr1…)
- `network` ("mainnet" | "stokenet"; required, default: "mainnet") — Radix network: "mainnet" (production) or "stokenet" (testnet)
- `accountType` ("S" | "H"; required, default: "S") — Original Olympia account type: "S" software (seed phrase) or "H" hardware (Ledger).
- `addressIndex` (integer; required, default: 0) — BIP44 address index the account was derived with (0 for the first account).
- `accountName` (string; required, default: "") — Display name shown in the mobile wallet during import (max 30 chars).
- `wordCount` (any; required, default: 12) — Seed-phrase word count of the original Olympia wallet (12, 15, 18, 21 or 24).

### `find_olympia_address` — Find the Olympia address of a Babylon account

Reverse of convert_olympia_address: finds the legacy Olympia address (rdx1…) behind a Babylon account. A Babylon address is a hash of the key, so this recovers the secp256k1 public key from the account's own signatures on the ledger (its last 10 withdrawals) and keeps the one that derives the address. It only works once the account has signed a Babylon transaction: "found: false" with reason "no-transactions" means no signature yet, NOT that the account is not a legacy one; "not-found" means its keys are not secp256k1 (Radix Wallet accounts use Ed25519). Read-only, reads the Gateway.

- `babylonAddress` (string; required) — Babylon account address (account_rdx1… / account_tdx_2_1…)
- `network` ("mainnet" | "stokenet"; required, default: "mainnet") — Radix network: "mainnet" (production) or "stokenet" (testnet)

### `resolve_vault_address` — Resolve a vault address

Resolves the internal vault address holding a resource in an account (the target a recall/freeze needs). An account holds a resource in exactly one vault. For non-fungibles it also returns the NFT ids in that vault. Feed the vault into the recall-token / recall-nft / freeze-vault / unfreeze-vault manifest templates.

- `account` (string; required) — Account address (account_…) that holds the resource.
- `resource` (string; required) — Resource address (resource_…) to locate in the account.
- `network` ("mainnet" | "stokenet"; required, default: "mainnet") — Radix network: "mainnet" (production) or "stokenet" (testnet)

### `inspect_address` — Inspect a Radix address

Offline analysis of any Radix bech32m address: entity type (account, resource, component, package, validator, …), network, and checksum validity. No network calls.

- `address` (string; required) — Any Radix address or transaction id

### `verify_account_security` — Verify how an account is protected

Reads from the ledger who actually controls a Radix account: its key (one seed phrase, no recovery), or an account owner badge. When it is a badge, it also says whether that badge sits in an Access Controller (multi-factor with recovery) or loose in an account. Reports the controller's roles, how many factors signing and recovery need (multi-factor or one factor enough), its timed-recovery delay and any recovery or badge-withdrawal attempt in flight. Read-only.

- `address` (string; required) — Account address (account_rdx1… / account_tdx_2_1…)
- `network` ("mainnet" | "stokenet"; required, default: "mainnet") — Radix network: "mainnet" (production) or "stokenet" (testnet)

### `get_known_addresses` — Get well-known network addresses

Canonical well-known addresses of a network: XRD resource, faucet, native packages (account, pool, validator, …), system badges, plus this site's dApp definition + origin to pass to the wallet when signing. Use it to fill manifest addresses without guessing.

- `network` ("mainnet" | "stokenet"; required, default: "mainnet") — Radix network: "mainnet" (production) or "stokenet" (testnet)

### `list_validator_operations` — List validator operations

Lists every operation a validator supports (register, unregister, change fee, change consensus key, open/close delegation, protocol update vote, public profile metadata, stake, unstake, claim, owner locked stake units, create validator) with whether it needs the owner badge and whether it can share a transaction with the others. Use it before build_validator_manifest.

_No parameters._

### `get_validator_state` — Read validator info

Reads one or several validators, the same profile the console's "Validator info" section shows: name, website, whether it is registered, in the active set, accepting delegated stake and online, its fee and any pending fee change, total stake with share and rank, uptime, estimated APY, operator stake, delegators, the value of one LSU, its largest stakers (LSU holders with share and XRD value), the stake unit and claim NFT resources, plus warnings (not registered, fee at 100 %, fee going up, node down). With an account, also its position: LSUs and their XRD value, withdrawals ready to claim and those still waiting for their epoch, and whether it owns the validator.

- `validator` (any; required) — Validator component address (validator_…), or a list of up to 10
- `account` (string; optional) — Optional account: its stake, pending withdrawals and ownership
- `network` ("mainnet" | "stokenet"; required, default: "mainnet") — Radix network: "mainnet" (production) or "stokenet" (testnet)

### `list_claimable_stake_nfts` — List stake claim NFTs

Lists the stake claim NFTs an account holds, each attributed to the validator that minted it, with the XRD it redeems for and whether it has matured. Feed the matured ones to build_validator_manifest as a claim-xrd operation.

- `account` (string; required) — Account address (account_…)
- `network` ("mainnet" | "stokenet"; required, default: "mainnet") — Radix network: "mainnet" (production) or "stokenet" (testnet)

### `build_validator_manifest` — Build validator manifest

Builds one transaction manifest out of one or more validator operations, resolving the owner badges the account holds and composing a single proof for all of them. Refuses combinations the ledger would garble. Returns the manifest for the user to sign in their Radix wallet.

- `account` (string; required) — Account that signs, pays the fee and presents the owner badges
- `operations` (array; required) — Operations to combine in one transaction
- `network` ("mainnet" | "stokenet"; required, default: "mainnet") — Radix network: "mainnet" (production) or "stokenet" (testnet)

### `get_pool_state` — Read native pool info

Reads one or several native Radix pools (OneResourcePool, TwoResourcePool, MultiResourcePool), the same profile the console's "Pool info" section shows: name, description and link, whether it is retired, resources, reserves, pool unit and its supply, what one unit is worth, who holds the manager and owner roles, and its largest participants (units, share, what each put in and took out, from the pool's history). Includes the console's security analysis (findings worst first: AllowAll or XRD manager, a badge that can be minted or has several units, reserve tokens that imitate a known token or that their issuer can recall, freeze or restrict, whether the managing component belongs to a verified dApp and who controls it, reserves moved by a manager badge, whether the profile can change) and every role of the pool with whether it can change. These check permissions, not code. Flags pools whose manager role is AllowAll: anyone can drain those with protected_withdraw. With an account, also its position (units, share of the pool, what redeeming would return, what it put in and took out, and the result) and whether it holds the manager / owner badge. Use it before build_pool_manifest.

- `pool` (any; required) — Pool component (pool_…) address, or a list of up to 10 to read them all at once
- `account` (string; optional) — Optional account: its position and badge ownership
- `network` ("mainnet" | "stokenet"; required, default: "mainnet") — Radix network: "mainnet" (production) or "stokenet" (testnet)

### `build_pool_manifest` — Build native pool manifest

Builds one native pool transaction. Operations: "create" (new pool, ALWAYS guarded by a manager badge: a fresh badge minted in the same transaction, or managerBadge; poolProfile and the badge fields are written in the same transaction), "contribute" (add liquidity, needs the manager badge), "deposit" / "withdraw" (move reserves without minting/burning units, need the manager badge), "redeem" (burn pool units, public), "profile" (metadata of the pool and its pool unit, needs the owner badge), "manage" (retire a pool in one transaction with any of emptyReserves / markRetired / freezeProfile; freezing is IRREVERSIBLE: confirm with the user first). Badges are resolved from the account automatically. Returns the manifest for the user to sign.

- `operation` ("create" | "contribute" | "deposit" | "withdraw" | "redeem" | "profile" | "manage"; required) — What to do
- `account` (string; required) — Account that signs, pays and presents the badges
- `pool` (string; optional) — Pool address (every operation except create)
- `kind` ("one" | "two" | "multi"; optional) — create only: "one", "two" or "multi" resources
- `resources` (array; optional) — create only: resource addresses the pool holds
- `managerBadge` (string; optional) — create only: guard the pool with this badge resource instead of minting a new one
- `badgeName` (string; optional) — create only: name of the new manager badge
- `badgeSymbol` (string; optional) — create only: symbol of the new manager badge
- `badgeDescription` (string; optional) — create only: description of the new manager badge
- `badgeIconUrl` (string; optional) — create only: icon URL of the new manager badge
- `amounts` (object; optional) — contribute: { resource: amount } for EVERY pool resource. deposit/withdraw: one or more entries, all moved in one transaction.
- `units` (string; optional) — redeem only: pool units to burn
- `poolProfile` (object; optional) — profile, or create (written in the same transaction): pool metadata (blank fields are not written). The pool unit cannot be named at creation: its address does not exist until then; use "profile" afterwards.
- `unitProfile` (object; optional) — profile only: pool unit metadata to write
- `emptyReserves` (boolean; optional) — manage: take every reserve out to the account (manager badge). Burns no units: other holders are left with nothing to redeem.
- `markRetired` (boolean; optional) — manage: add the "retired" tag to the pool and its pool unit, keeping their current tags (owner badge)
- `freezeProfile` (boolean; optional) — manage: lock the profile metadata keys and the owner role of the pool and its unit FOR GOOD (owner badge). Irreversible. The manager role of a native pool cannot be locked.
- `network` ("mainnet" | "stokenet"; required, default: "mainnet") — Radix network: "mainnet" (production) or "stokenet" (testnet)
- `locale` ("en" | "es"; required, default: "en") — Language of the console links: "en" or "es"

### `find_pools` — Find native pools and lockers

Finds native pools (pool_…) and Account Lockers (locker_…) by name or address, from the same sources as the console pickers: the ones the given accounts have touched, the native pools Ociswap, DefiPlaza and Reddicks publish (mainnet only, largest first) and pools with recent network activity. No API lists every pool or locker on Radix, so a missing one can still be used by address. Use it to resolve "the XRD/HUG pool" into an address before get_pool_state.

- `query` (string; optional) — Text to match against the name or the address (case insensitive)
- `kind` ("pool" | "locker" | "both"; required, default: "pool") — What to look for
- `accounts` (array; optional) — Accounts whose recent transactions are searched too
- `limit` (integer; required, default: 25) — Maximum results
- `network` ("mainnet" | "stokenet"; required, default: "mainnet") — Radix network: "mainnet" (production) or "stokenet" (testnet)

### `get_pool_positions` — Read pool positions

Everything an account has in pools, as the console's "Your pool positions" section shows it: every native pool unit it holds (only when the unit and its pool name each other on the ledger) with what the units redeem for now, the share of the pool, which DEX lists the pool and the APR it reports, and how one unit's value changed over 7 and 30 days (geometric mean of its tokens, read from the ledger as it was then); and every Ociswap Precision position (concentrated-liquidity NFTs, only collections minted by a real PrecisionPool that names them) with the fees it can claim now and what withdrawing returns, both simulated with the real transactions, and whether each position is in range (out of range — price below or above its tick bounds — it earns no fees until the price comes back; withdrawing and adding with a new range is the fix). Use build_dex_manifest to act on them, build_pool_manifest "redeem" for native units.

- `account` (string; required) — Account address (account_…)
- `network` ("mainnet" | "stokenet"; required, default: "mainnet") — Radix network: "mainnet" (production) or "stokenet" (testnet)

### `build_dex_manifest` — Build DEX swap & liquidity manifest

Builds one transaction on a pool a DEX runs. "add": liquidity through the DEX component, for Ociswap Basic and Flex (both tokens, in the reserves' ratio; the excess comes back), DefiPlaza (one token, its "side"; the other token too only when that side is in shortage) and Ociswap Precision (a price range: "range" full, or minPrice/maxPrice in y per x; you receive a position NFT). A DEX-run native pool refuses build_pool_manifest "contribute" (only its component may contribute), so use this. "claim_fees": the fees of Precision positions, keeping them. "withdraw_positions": closes Precision positions (liquidity + pending fees, the NFTs burn). The DEX is read from the ledger and the component must really run the pool; whether the DEX itself lists it is checked on mainnet (no DEX has a Stokenet API): if it is NOT listed, tell the user plainly before they sign. Returns the manifest and what the account would receive, simulated.

- `operation` ("add" | "claim_fees" | "withdraw_positions"; required) — What to do
- `account` (string; required) — Account that signs and receives
- `pool` (string; required) — Native pool (pool_…) a DEX runs, or the DEX component (component_…), e.g. a Precision pool
- `amounts` (object; optional) — add: { resource: amount }. Ociswap Basic/Flex: both tokens. DefiPlaza: the side's token (+ the other in shortage). Precision: the tokens the range takes.
- `side` ("base" | "quote"; optional) — add, DefiPlaza only: the side the liquidity goes to (default base)
- `range` (any; optional) — add, Precision only: "full" (default) or a price range in y per x
- `ids` (array; optional) — claim_fees / withdraw_positions: position NFT ids; default every position the account holds in that pool
- `network` ("mainnet" | "stokenet"; required, default: "mainnet") — Radix network: "mainnet" (production) or "stokenet" (testnet)
- `locale` ("en" | "es"; required, default: "en") — Language of the console links: "en" or "es"

### `get_component_info` — Read component info

Reads one or several Radix components (component_…), the same card the console's "Component info" section shows: name, description and link, blueprint and package (a package's code can never change), who owns the component and the package, its royalties, how many tokens and NFT collections it holds, when it was created and last used, every role with whether it can change, and a security analysis (findings worst first: an owner anyone or an XRD badge can act as, an owner badge that can be minted or has several units, roles open to everyone, held tokens their issuer can recall or freeze, royalties and who can change them, whether a verified dApp claims it, whether its name can change, the entities created with it that answer to it, whether it is new). These check permissions, not code: nothing here says the code is safe.

- `component` (any; required) — Component address (component_…), or a list of up to 10 to read them all at once
- `network` ("mainnet" | "stokenet"; required, default: "mainnet") — Radix network: "mainnet" (production) or "stokenet" (testnet)

### `plan_holder_distribution` — Plan a distribution to holders

Reads every holder of a token (filters: kinds, minAmount, exclude) and splits an amount of another token among them, equally or pro rata, truncated to its divisibility so the total is never exceeded. Returns the recipients CSV ready for build_locker_manifest (operation "airdrop", recommended) or build_bulk_send_manifests.

- `holdersOf` (string; required) — Resource whose holders receive the distribution
- `sendResource` (string; required) — Resource to distribute
- `total` (string; required) — Total amount to distribute, decimal string
- `mode` ("proportional" | "equal"; required, default: "proportional") —
- `kinds` (array; required, default: ["account"]) — Holder kinds to include (default: accounts only; pools and components usually cannot receive airdrops)
- `minAmount` (number; optional) —
- `exclude` (array; optional) — Addresses to leave out (treasury, exchanges, the sender)
- `network` ("mainnet" | "stokenet"; required, default: "mainnet") — Radix network: "mainnet" (production) or "stokenet" (testnet)

### `build_bulk_send_manifests` — Build bulk transfer manifests

Pays many accounts from a CSV list. Checks every line (addresses, network, amounts, NFTs held, total balance per resource) against the live ledger, then splits into transactions of 40 recipients (the engine caps a transaction at 256 events; new accounts emit several each). Every recipient is paid with try_deposit_or_refund, so an account that refuses the deposit is refunded instead of aborting the batch.

- `account` (string; required) — Paying account
- `recipients` (string; required) — Recipients, one per line: "account,resource,amount", "account,resource,#nft_id#", or "account,amount" with defaultResource. Comma, semicolon or tab separated; a header line is ignored.
- `defaultResource` (string; optional) — Resource for two-column lines (account,amount)
- `network` ("mainnet" | "stokenet"; required, default: "mainnet") — Radix network: "mainnet" (production) or "stokenet" (testnet)
- `locale` ("en" | "es"; required, default: "en") — Language of the console links: "en" or "es"

### `get_locker_claims` — Read AccountLocker info

Reads one or several AccountLockers, the same profile the console's "Locker info" section shows: name, description and link, who owns it, who can store and recover (badge rules, with whether the account holds each badge), whether what it keeps can be taken back before the recipient claims it, the claim link, what it holds and has done, each recipient with what still waits for them, and, with an account, everything waiting in it for that account. Use before building a claim or a recovery, or to tell a recipient whether a locker is safe to leave tokens in.

- `locker` (any; required) — Locker address (locker_…), or a list of up to 10
- `account` (string; optional) — Account whose stored tokens to list
- `network` ("mainnet" | "stokenet"; required, default: "mainnet") — Radix network: "mainnet" (production) or "stokenet" (testnet)

### `build_locker_manifest` — Build AccountLocker manifests

The right way to airdrop on Radix. Operations: "create" (new AccountLocker; its badge, owner + storer + recoverer, goes to the account; allowRecover decides whether unclaimed tokens can come back; with recipients it also sends the first batch in the same transaction, one signature, and the rest is an "airdrop" on the new locker once it exists), "airdrop" (recipients CSV, one transaction per resource per 40 recipients; with tryDirectSend accounts that accept deposits get the tokens at once and only refusals stay claimable), "recover" (badge holder takes back what is stored for a claimant), "recoverAll" (badge holder takes back everything still unclaimed by any recipient, in as few transactions as the event limit allows), "claim" (the claimant takes everything waiting for them; only that account can). Badges are resolved from the account. Share the claim page (/{locale}/console/locker-claim?locker=…) with the recipients.

- `operation` ("create" | "airdrop" | "recover" | "recoverAll" | "claim"; required) —
- `account` (string; required) — Signing account: the badge holder, or the claimant for "claim"
- `locker` (string; optional) — Locker address (every operation except create)
- `lockers` (array; optional) — claim only: several lockers, everything waiting in all of them claimed in one transaction (instead of "locker")
- `allowRecover` (boolean; required, default: true) — create only
- `recipients` (string; optional) — airdrop, or create to send the first batch with the creation: the recipients CSV
- `defaultResource` (string; optional) — airdrop / create with recipients: resource for two-column lines
- `tryDirectSend` (boolean; required, default: true) — airdrop / create with recipients: deliver directly when the account accepts
- `claimant` (string; optional) — recover only: the account the tokens were stored for
- `resource` (string; optional) — recover only: resource to take back
- `amount` (string; optional) — recover only: fungible amount
- `nftIds` (array; optional) — recover only: NFT ids
- `network` ("mainnet" | "stokenet"; required, default: "mainnet") — Radix network: "mainnet" (production) or "stokenet" (testnet)
- `locale` ("en" | "es"; required, default: "en") — Language of the console links: "en" or "es"

### `get_deposit_rules` — Read account deposit rules

Reads who may deposit into one or several accounts, the same view the console's "Account deposits" section shows: the default rule (Accept, AllowExisting or Reject), the per-resource exceptions (always allowed / always refused) and the authorised depositor badges. These rules only decide third-party deposits (try_deposit_*); the owner's own deposits always land. Use it to explain why an airdrop or a payment did not arrive, or before build_deposit_rules_manifest.

- `account` (any; required) — Account address, or a list of up to 10
- `network` ("mainnet" | "stokenet"; required, default: "mainnet") — Radix network: "mainnet" (production) or "stokenet" (testnet)

### `build_deposit_rules_manifest` — Build account deposit rules manifest

Builds one transaction that changes who may deposit into an account, starting from what the ledger has now and writing only what changes: the default rule, resources always allowed or always refused, exceptions removed, and authorised depositor badges added or removed. The account itself signs. Refusing deposits does not lose airdrops: a locker keeps what an account refuses until it is claimed.

- `account` (string; required) — Account whose rules change; it signs the transaction
- `defaultRule` ("Accept" | "AllowExisting" | "Reject"; optional) — New default rule: "Accept", "AllowExisting" or "Reject"
- `allow` (array; optional) — Resources always allowed, whatever the default rule
- `refuse` (array; optional) — Resources always refused, whatever the default rule
- `removeExceptions` (array; optional) — Resources whose exception is removed (they follow the default rule again)
- `addDepositors` (array; optional) — Badges to authorise: "resource_…", or "resource_…:#id#" for one NFT
- `removeDepositors` (array; optional) — Authorised badges to remove, written the same way
- `network` ("mainnet" | "stokenet"; required, default: "mainnet") — Radix network: "mainnet" (production) or "stokenet" (testnet)
- `locale` ("en" | "es"; required, default: "en") — Language of the console links: "en" or "es"

### `verify_document_signature` — Verify a document-signature certificate

Verifies a Radix Seal document-attestation certificate (the contents of a .radixsig.json file). Checks every signature against the shared payload — ROLA proofs and/or the on-ledger chain of custody — and reports whether the certificate is complete. It receives ONLY the certificate, never the document itself.

- `certificate` (string; required) — The certificate JSON: the full contents of the .radixsig.json file.

### `check_signing_request` — Check a Radix Seal signing request

Reads the on-ledger status of a Radix Seal signing request by its id (the first invitation NFT global id, e.g. "resource_tdx_2_1...:#25#"). Returns the required signers, who has signed, and whether the request is complete. Read-only Gateway query.

- `requestId` (string; required) — Request id: the first invitation NFT global id, e.g. "resource_tdx_2_1...:#25#".
- `network` ("mainnet" | "stokenet"; required, default: "mainnet") — Radix network: "mainnet" (production) or "stokenet" (testnet)
- `docHash` (string; optional) — Optional document hash (blake2b-256, 64 hex chars) to confirm the request anchors the expected file.

### `audit_seal_collection` — Audit a Radix Seal signing collection

Read-only audit for any Radix Seal signing collection on Mainnet or Stokenet. Verifies collection integrity (standard marker, official brand, locked soulbound owner rule, burn denied, immutable evidentiary fields), reconstructs multi-party signature batches, cross-checks each required signer on-ledger, filters by date/type/status/hash/signer, and exports summary, CSV, or SHA-256 verifiable JSON.

- `collection` (string; required) — Signing collection resource address (resource_rdx1… for mainnet or resource_tdx_2_1… for stokenet).
- `network` ("mainnet" | "stokenet"; optional) — Optional Radix network; auto-detected from the collection prefix when omitted, or verified to match.
- `fromDate` (string; optional) — Optional inclusive UTC start date (YYYY-MM-DD).
- `toDate` (string; optional) — Optional inclusive UTC end date (YYYY-MM-DD).
- `category` ("all" | "multi_request" | "solo_signature" | "cosign_signature" | "cipher"; required, default: "all") — Filter by operation type.
- `status` ("all" | "complete" | "pending" | "recorded" | "anomaly"; required, default: "all") — Filter by compliance status.
- `docHash` (string; optional) — Optional BLAKE2b-256 document hash (or prefix) to locate records for a file.
- `signer` (string; optional) — Optional participating Radix account address to filter by.
- `toId` (integer; optional) — Optional upper NFT integer id for paging older records (e.g. scannedFromId - 1).
- `limit` (integer; optional) — Maximum number of NFTs to scan from the newest end (1–200).
- `format` ("summary" | "csv_records" | "csv_signers" | "json"; required, default: "summary") — Output format: human-readable "summary", Excel-safe "csv_records" / "csv_signers", or SHA-256 verifiable "json".
- `locale` ("en" | "es"; required, default: "en") — Language of the console links: "en" or "es"

### `get_seal_account_state` — Inspect an account Radix Seal & signing collections

Discovers the soulbound Radix Seal insignia NFTs and Seal-owned signing collections held by an account on Mainnet or Stokenet, including each collection supply and next free NFT id (`nextId`). Auto-detects the network from the account prefix.

- `account` (string; required) — Radix account address (account_rdx1… or account_tdx_2_1…).
- `network` ("mainnet" | "stokenet"; optional) — Optional Radix network; auto-detected from account prefix when omitted, or verified to match.
- `sealResource` (string; optional) — Optional Radix Seal brand resource override (useful when testing a freshly deployed Mainnet or Stokenet Seal before env redeploy).
- `collections` (array; optional) — Optional known signing collection addresses to inspect alongside vault holdings (needed for brand-new collections with 0 minted NFTs).

### `build_seal_manifest` — Build a Radix Seal registry or signing manifest

Builds and statically validates a ready-to-sign Radix transaction manifest for Radix Seal registry and signing operations: "deploy_brand" (one-time global Seal resource), "mint_seal" (self-mint soulbound Seal), "create_collection" (company/personal signing collection), "update_identity" (edit orgName/orgUrl/name/symbol/logo), "create_request" (multi-party document invitation batch), or "sign_document" (solo or co-signer signature NFT — automatically creates the signing collection inline with first signature #1# when the account holds a Seal but no collection yet, matching the Web UI). Enforces strict Mainnet/Stokenet address isolation and never adds lock_fee.

- `operation` ("deploy_brand" | "mint_seal" | "create_collection" | "update_identity" | "create_request" | "sign_document"; required) — Which Radix Seal registry or signing operation to build.
- `account` (string; optional) — Acting Radix account address (required for all operations except deploy_brand).
- `network` ("mainnet" | "stokenet"; optional) — Target network ("mainnet" or "stokenet"); auto-detected from account/collection when omitted, or verified to match.
- `sealResource` (string; optional) — Radix Seal brand resource address (defaults to NEXT_PUBLIC_RADIX_SEAL_MAINNET / _STOKENET).
- `sealGlobalId` (string; optional) — Owner Seal NFT global id ("resource_…:{ruid}"). Auto-resolved from the account/collection when omitted.
- `collection` (string; optional) — Signing collection address. Auto-resolved to the account active collection when omitted for create_request / sign_document.
- `name` (string; optional) — Collection display name (create_collection / update_identity).
- `symbol` (string; optional) — Short uppercase resource symbol, up to 5 chars.
- `orgName` (string; optional) — Formal organisation/institution name (create_collection / update_identity).
- `orgUrl` (string; optional) — Organisation website URL (create_collection / update_identity).
- `logoUrl` (string; optional) — Logo / icon URL for the Seal or collection.
- `adminBadge` (string; optional) — Optional admin badge resource/NFT global id for deploy_brand.
- `customMetadata` (array; optional) — Optional custom metadata entries written at collection creation (e.g. department, tax_id).
- `docHash` (string; optional) — BLAKE2b-256 document hash (64 lowercase hex chars) for create_request / sign_document.
- `requiredSigners` (array; optional) — Required signer account addresses (same network!) for create_request.
- `alsoSign` (boolean; required, default: true) — For create_request: whether the initiator also mints their own signature NFT in the same transaction.
- `request` (string; optional) — For sign_document: optional request key ("resource_…:#firstId#") being answered; omit for solo signature.
- `locale` ("en" | "es"; required, default: "en") — Language of the console links: "en" or "es"

### `setup_wallet_connector` — Set up local wallet signing

Explains how to install and use the LOCAL Radix signing connector (radix-connector-mcp) so the user can sign and submit transactions with their Radix Wallet. This HTTP server cannot sign (it is stateless); the local connector holds the wallet channel and the phone approves. Call this when the user wants to send/sign a transaction, stake, create a token, deploy, or log in with Radix.

- `client` ("claude-code" | "claude-desktop" | "cursor" | "antigravity" | "generic"; required, default: "generic") — Which MCP client the user runs, so the registration snippet matches it.
- `os` ("linux" | "macos" | "windows"; optional) — User OS, to show the matching prebuilt-binary installer. Omit to show all.

### `build_wallet_request` — Build a Radix Wallet data / login / proof request

Builds the exact wallet interaction (schema v2) a dApp sends to the Radix Wallet for ANY data request: one-time accounts and persona data (auth "none"), persona login with or without a signed challenge, reuse of a logged-in persona (use_persona), ongoing sharing, reset, and proof of ownership of known accounts and/or the persona. A request may ask for NO address at all (e.g. a login that only signs a challenge with the persona). Returns the interaction JSON, a fresh ROLA challenge when something is signed, the validation problems the wallet would reject, and the matching radix-connector call. Verify the signed answer with verify_rola_proofs.

- `network` ("mainnet" | "stokenet"; required) — Radix network: "mainnet" or "stokenet". The wallet must be on the same network.
- `auth` ("none" | "login" | "login_without_challenge" | "use_persona"; required, default: "none") — "none" = one-time request without persona; "login" = persona signs the challenge; "login_without_challenge"; "use_persona" = reuse identity_address.
- `identity_address` (string; optional) — Persona (identity_…) for auth "use_persona" and proof_of_ownership.
- `accounts` (object; optional) — Accounts to ask for. Omit to ask for no address.
- `persona_data` (object; optional) — Persona data to ask for: full_name, email_addresses and/or phone_numbers counts.
- `reset` (object; optional) — Make the wallet forget what it shares with the dApp and ask again (needs a persona).
- `proof_of_ownership` (object; optional) — Sign the challenge with these known entities, nothing to pick. Requires auth "use_persona".
- `challenge` (string; optional) — Your own 32-byte hex challenge. Omit to get a fresh one.
- `origin` (string; required, default: "https://radix-community.genkipool.com") — Origin the wallet signs (part of every ROLA signature).

### `verify_rola_proofs` — Verify ROLA signatures from the wallet

Server-side ROLA verification of the signed challenge proofs a Radix Wallet returns (accounts and personas), exactly as a dApp backend must do before trusting them: checks the signature over the challenge + dApp definition + origin, and that the key controls the entity (owner_keys on the ledger, or the virtual address derived from the key). Reports the reason for every failure. Pass EITHER the raw wallet response (e.g. the "Raw answer" JSON radix-connector prints; every proof in it is found) OR proofs in the { type, address, proof: { publicKey, signature, curve } } format. Always pass the challenge YOU issued: verifying against the challenge inside the response would accept a replayed answer.

- `network` ("mainnet" | "stokenet"; required) — Radix network: "mainnet" or "stokenet". The wallet must be on the same network.
- `challenge` (string; required) — The 32-byte hex challenge you issued (e.g. from build_wallet_request).
- `wallet_response` (any; optional) — The raw wallet interaction response (JSON object or string), or its "items".
- `proofs` (array; optional) — Proofs in wallet/RDT format, instead of wallet_response.
- `origin` (string; required, default: "https://radix-community.genkipool.com") — Origin the request was sent with.
- `dapp_definition` (string; optional) — dApp definition the request was sent with (default: this site for the network).
