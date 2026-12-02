import { NextRequest, NextResponse } from 'next/server';
import { isXrdDomain, normalizeXrdDomain } from '@/features/dashboard/utils/rns';
import { resolveXrdDomain } from '@/services/gateway/rns';
import { validateNetwork } from '@/utils/apiValidation';

/**
 * GET /api/rns/resolve?domain=kadafi.xrd&network=mainnet
 *
 * Resolves a Radix Name Service (`.xrd`) domain NFT to its owning or recorded address.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const rawDomain = searchParams.get('domain') ?? '';
  const network = validateNetwork(searchParams.get('network'));

  if (!isXrdDomain(rawDomain)) {
    return NextResponse.json({ error: 'invalid_domain' }, { status: 400 });
  }

  try {
    const result = await resolveXrdDomain(normalizeXrdDomain(rawDomain), network);
    return NextResponse.json(result, {
      headers: { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300' },
    });
  } catch {
    return NextResponse.json(
      { error: 'rns_unavailable' },
      { status: 503, headers: { 'Cache-Control': 'no-store', 'Retry-After': '5' } },
    );
  }
}
