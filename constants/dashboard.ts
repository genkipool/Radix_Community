/**
 * constants/dashboard.ts
 *
 * All static constants consumed by the Dashboard feature.
 * Centralised here so they are easy to extend without hunting through components.
 */

/* ── Validator tag filters ──────────────────────────────────── */
export const DASHBOARD_TAGS = [
  'All', 'Active', 'Inactive', 'Total Stake', 'Low Fee', 'High Uptime', 'Fee Change', 'Closed', 'Unregistered', 'Foundation', 'Community',
] as const;

export type DashboardTag = typeof DASHBOARD_TAGS[number];

/** Filters that can be starred to sit outside the select; capped so the toolbar keeps its shape. */
export const MAX_FILTER_FAVORITES = 3;

/* ── Grid column → Tailwind class map ──────────────────────── */
const GRID_CLASS_MAP: Record<number, string> = {
  1: 'grid-cols-1',
  2: 'grid-cols-1 xl:grid-cols-2',
  3: 'grid-cols-1 xl:grid-cols-2 2xl:grid-cols-3',
  4: 'grid-cols-1 xl:grid-cols-3 2xl:grid-cols-4',
  5: 'grid-cols-1 xl:grid-cols-3 2xl:grid-cols-5',
  6: 'grid-cols-1 xl:grid-cols-4 2xl:grid-cols-6',
  7: 'grid-cols-1 xl:grid-cols-5 2xl:grid-cols-7',
  8: 'grid-cols-1 xl:grid-cols-6 2xl:grid-cols-8',
};

/** Returns the Tailwind responsive grid-cols class string for a given column count. */
export const getGridClass = (cols: number): string =>
  GRID_CLASS_MAP[cols] ?? GRID_CLASS_MAP[8];

/* ── Threshold: grid density above which cards open in a modal ─ */
export const VALIDATOR_MODAL_THRESHOLD = 3;

/* ── Progressive rendering page size for validators ────────── */
export const VALIDATOR_PAGE_SIZE = 24;
/**
 * Transactions revealed per scroll step. The server seeds 100 (the Redis tip is
 * fixed at that size), so without a visible window the explorer hydrated ~100
 * cards before it could respond. Mirrors VALIDATOR_PAGE_SIZE.
 */
export const TRANSACTION_PAGE_SIZE = 24;

/* ── Cookie keys ─────────────────────────────────────────────── */
export const COOKIE_KEYS = {
  activeTag:            'db_active_tag',
  txTag:                'db_tx_tag',
  valSortMode:          'db_val_sort_mode',
  txSortMode:           'db_tx_sort_mode',
  valColumns:           'db_val_columns',
  txColumns:            'db_tx_columns',
  valReadingMode:       'db_val_reading_mode',
  txReadingMode:        'db_tx_reading_mode',
  valAutoCollapse:      'db_val_auto_collapse',
  txAutoCollapse:       'db_tx_auto_collapse',
  walletFilter:         'db_wallet_filter',
  filterFavorites:      'db_filter_favorites',
} as const;
