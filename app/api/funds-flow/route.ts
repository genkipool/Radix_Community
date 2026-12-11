import { NextRequest, NextResponse } from 'next/server';
import { validateAddress, validateNetwork } from '@/utils/apiValidation';
import { supportsFundsFlow } from '@/features/dashboard/lib/entityKinds';
import { readFundsFlow, readDestinationHints, shared } from '@/services/gateway/fundsFlow';

/**
 * GET /api/funds-flow?address=<entity>&network=mainnet[&resource=resource_…][&hints=1]
 *
 * Where an entity's fungible funds (XRD by default, or any chosen resource)
 * come from and go to, over its latest 300 transactions. Supported for every
 * entity kind that can hold vaults (accounts, components, pools, lockers,
 * validators, access controllers, consensus manager).
 */
export async function GET(request: NextRequest) {
    const { searchParams } = request.nextUrl;
    const network = validateNetwork(searchParams.get('network'));
    const address = validateAddress(searchParams.get('address'));
    if (!address || !supportsFundsFlow(address)) {
        return NextResponse.json({ error: 'invalid_address' }, { status: 400 });
    }
    const rawResource = searchParams.get('resource');
    let resource: string | undefined;
    if (rawResource !== null && rawResource !== '') {
        const validated = validateAddress(rawResource);
        if (!validated || !validated.startsWith('resource_')) {
            return NextResponse.json({ error: 'invalid_resource' }, { status: 400 });
        }
        resource = validated;
    }
    const hints = searchParams.get('hints') === '1';
    const resKey = resource ?? 'xrd';

    try {
        const body = hints
            ? { hints: await shared(`hints:${network}:${address}:${resKey}`, () => readDestinationHints(address, network, resource)) }
            : await shared(`flow:${network}:${address}:${resKey}`, () => readFundsFlow(address, network, resource));
        return NextResponse.json(body, { headers: { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600' } });
    } catch {
        return NextResponse.json({ error: 'flow_unavailable' }, { status: 503, headers: { 'Cache-Control': 'no-store', 'Retry-After': '5' } });
    }
}
