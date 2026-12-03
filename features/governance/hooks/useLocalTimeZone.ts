'use client';

import { useSyncExternalStore } from 'react';

const subscribe = () => () => {};
const getClientTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const getServerTimeZone = () => 'UTC';

/**
 * Viewer's local IANA time zone (e.g. "Europe/Madrid").
 * Uses "UTC" during SSR and initial hydration so React transitions cleanly
 * to the browser's local time zone instead of keeping server UTC HTML.
 */
export function useLocalTimeZone(): string {
    return useSyncExternalStore(subscribe, getClientTimeZone, getServerTimeZone);
}
