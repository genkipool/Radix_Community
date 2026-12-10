import { NextResponse } from 'next/server';

import { RECENT_LOCKERS_TTL_S, getRecentLockersCached } from '@/services/gateway/recentLockers';
import { validateNetwork } from '@/utils/apiValidation';

/**
 * Active AccountLockers on the network (recent stream scan + known ecosystem
 * lockers), as [address, name] rows, cached on the server and CDN.
 */
export async function GET(request: Request) {
  const network = validateNetwork(new URL(request.url).searchParams.get('network'));
  try {
    const lockers = await getRecentLockersCached(network);
    return NextResponse.json(
      { lockers: lockers.map((l) => [l.address, l.name]) },
      { headers: { 'Cache-Control': `public, max-age=60, s-maxage=${RECENT_LOCKERS_TTL_S}, stale-while-revalidate=3600` } },
    );
  } catch {
    return NextResponse.json({ lockers: [] }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
