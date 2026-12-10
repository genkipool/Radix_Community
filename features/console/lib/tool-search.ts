import type { ConsoleToolSlug } from '../types/console.types';

/**
 * Normalizes text for accent-insensitive, punctuation-tolerant bilingual search.
 */
export function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[-_./,;:()]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Returns true when strings `a` and `b` differ by at most 1 edit
 * (insertion, deletion, substitution, or adjacent transposition).
 */
export function isWithinOneEdit(a: string, b: string): boolean {
  if (a === b) return true;
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > 1) return false;

  if (la === lb) {
    let i = 0;
    while (i < la && a[i] === b[i]) i += 1;
    if (i === la) return true;
    // Adjacent transposition: "hodlers" vs "holders"
    if (i + 1 < la && a[i] === b[i + 1] && a[i + 1] === b[i]) {
      return a.slice(i + 2) === b.slice(i + 2);
    }
    // Single substitution
    return a.slice(i + 1) === b.slice(i + 1);
  }

  // Ensure `short` is shorter by exactly 1 char
  const [short, long] = la < lb ? [a, b] : [b, a];
  let i = 0;
  let j = 0;
  let skipped = false;
  while (i < short.length && j < long.length) {
    if (short[i] === long[j]) {
      i += 1;
      j += 1;
    } else if (!skipped) {
      skipped = true;
      j += 1;
    } else {
      return false;
    }
  }
  return true;
}

/**
 * Bilingual (EN + ES) search keywords and common domain synonyms per console group.
 */
export const GROUP_SEARCH_KEYWORDS: Record<string, string> = {
  ai: 'ai automation ia automatizacion mcp server servidor claude cursor chatgpt',
  assets: 'assets activos tokens coins monedas xrd transfers transferencias recursos nft',
  validator: 'validator validador staking nodos node apy uptime lsu',
  pools: 'pools pool liquidity liquidez dex ociswap caviarnine defiplaza lp',
  locker: 'locker lockers airdrop claim reclamar recuperar taquilla',
  deploy: 'build deploy construir desplegar scrypto blueprint manifest manifiesto package paquete component componente',
  'radix-seal': 'radix seal sign firmar audit auditoria encrypt cifrar chat rola pdf',
  utilities: 'utilities utilidades tools herramientas security seguridad metadata metadatos sbor olympia address direccion',
};

/**
 * Exhaustive bilingual (EN + ES) keywords and Web3/Radix synonyms per tool slug.
 * Ensures English queries find tools when the UI is in Spanish and vice versa.
 */
export const TOOL_SEARCH_KEYWORDS: Record<ConsoleToolSlug, string> = {
  mcp: 'mcp server servidor model context protocol ai ia automation automatizacion claude cursor',
  'validator-info': 'validator info informacion del validador nodo stake fees comision apy uptime',
  'lsu-info': 'lsu inspector liquid stake unit unidades stake validador redencion',
  'validator-registration': 'validator registration settings registro y ajustes validador activar registrar cerrar',
  'validator-profile': 'validator public profile perfil publico validador nombre icono web',
  'validator-create': 'create validator crear validador nuevo nodo key clave',
  'account-deposits': 'account deposits depositos de la cuenta whitelist allow deny terceros third party',
  'account-migrate': 'migrate account migrar cuenta transferir todo move assets mover fondos',
  'account-cleanup': 'account cleanup spam dust cleaner limpiador de spam y dust basura polvo burn quemar scam',
  'nft-recovery': 'recover recovery recuperar recuperacion trove troove outpost radland xrdegen warpie dropverse nft marketplace contract contrato unlist deslistar escrow barter lemonex key llave badge',
  'atomic-swap': 'atomic swap intercambio p2p atomico otc trade escrow trueque',
  'pool-info': 'pool information informacion del pool liquidez reservas precios lp',
  'pool-create': 'create pool crear pool liquidez two resource multi recurso',
  'pool-contribute': 'add liquidity aportar liquidez pool contribute depositar lp',
  'pool-dex-add': 'add to a dex aportar a un dex ociswap caviarnine defiplaza liquidity pool',
  'pool-dex-swap': 'dex swap intercambiar tokens cambio directo ociswap defiplaza pool slippage xrd',
  'pool-reserves': 'adjust reserves ajustar reservas pool equilibrar',
  'pool-redeem': 'redeem units canjear unidades pool retirar liquidez withdraw lp',
  'pool-profile': 'pool profile perfil del pool metadatos nombre icono',
  'pool-manage': 'manage pool gestionar pool roles permisos badge',
  'pool-positions': 'your pool positions tus posiciones en pools lp tracking',
  'resource-holders': 'holders poseedores hodlers whales ballenas bundles conexiones concentracion top accounts csv distribucion airdrop snapshot',
  'bulk-send': 'bulk send envio masivo multisend airdrop batch csv distribuir repartir multiple',
  'locker-info': 'locker info informacion del locker taquilla balance',
  'locker-airdrop': 'locker airdrop repartir envio locker',
  'locker-claim': 'claim from locker reclamar del locker recoger',
  'locker-recover': 'recover from locker recuperar del locker retirar',
  'send-transaction': 'send transaction enviar transaccion transferir transfer xrd token nft pagar',
  staking: 'staking delegate stake delegar unstake claim reclamar recompensas rewards xrd validador',
  'create-token': 'create token crear token fungible nft coleccion coin moneda mint acuñar',
  'my-resources': 'my resources mis recursos tokens nfts badges creados mint burn',
  'build-manifest': 'build manifest construir manifiesto transaction rtm instrucciones',
  'deploy-package': 'deploy package desplegar paquete scrypto wasm rpd blueprint contract contrato',
  'transaction-manifest': 'transaction manifest manifiesto de transaccion raw rtm editor ejecutar',
  'component-info': 'component info informacion del componente estado state blueprint smart contract contrato',
  'component-panel': 'component panel panel de componente llamar metodo call method smart contract interactuar',
  'configure-metadata': 'configure metadata configurar metadatos nombre descripcion icono icon tags dapp definition',
  'convert-olympia-address': 'olympia address direccion olympia rdx converter convertir migrar legacy',
  'sbor-decoder': 'sbor decoder decodificador manifest bytes hex payload parser',
  'address-utils': 'address utilities utilidades de direcciones validar inspect hex bech32m decode network',
  'account-security': 'account security seguridad de la cuenta mfa multisig recovery badge access controller reglas',
  'address-book': 'address book agenda de direcciones contactos aliases nombres',
  'crypto-compare': 'crypto compare comparador crypto market cap precio price token comparar',
  faucet: 'test faucet faucet de pruebas stokenet testnet xrd gratis',
  'wallet-playground': 'wallet lab laboratorio de la billetera rdt proof rola challenge test pruebas',
  'claim-package-royalties': 'claim package royalties reclamar regalias paquete developer fees xrd',
  'sign-collection': 'signing collection coleccion de firma radix seal mint insignia',
  'sign-document': 'sign document firmar documento pdf certificado rola blake2b hash',
  'sign-audit': 'audit registry auditoria y registro verificar verify expedientes sello',
  'encrypt-document': 'encrypt document cifrar encriptar documento archivo decrypt descifrar clave',
  chat: 'secure chat chat seguro mensajeria p2p cifrado encriptado',
};

function tokenMatchesHaystack(token: string, haystack: string, words: string[]): boolean {
  if (haystack.includes(token)) return true;
  if (token.length < 5) return false;
  return words.some((word) => {
    if (isWithinOneEdit(token, word)) return true;
    // Allow 1-edit typo on long prefix e.g. "holder" / "holders" or "conection" / "connections"
    if (word.length > token.length + 1) {
      const prefix = word.slice(0, token.length);
      if (isWithinOneEdit(token, prefix)) return true;
    }
    return false;
  });
}

function matchesNormalizedQuery(haystackRaw: string, rawQuery: string): boolean {
  const normalizedQuery = normalizeSearchText(rawQuery);
  if (!normalizedQuery) return true;

  const haystack = normalizeSearchText(haystackRaw);
  const words = haystack.split(' ').filter(Boolean);
  const queryTokens = normalizedQuery.split(' ').filter(Boolean);

  return queryTokens.every((token) => tokenMatchesHaystack(token, haystack, words));
}

export function matchesConsoleGroup(
  groupId: string,
  groupLabel: string,
  rawQuery: string,
): boolean {
  const haystack = `${groupId} ${groupLabel} ${GROUP_SEARCH_KEYWORDS[groupId] ?? ''}`;
  return matchesNormalizedQuery(haystack, rawQuery);
}

export function matchesConsoleTool(
  slug: ConsoleToolSlug,
  rawQuery: string,
  labels?: { title?: string; description?: string },
  groupContext?: string,
): boolean {
  const haystack = [
    slug,
    labels?.title ?? '',
    labels?.description ?? '',
    TOOL_SEARCH_KEYWORDS[slug] ?? '',
    groupContext ?? '',
  ].join(' ');
  return matchesNormalizedQuery(haystack, rawQuery);
}
