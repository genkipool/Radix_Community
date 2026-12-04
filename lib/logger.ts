import 'server-only';
import pino from 'pino';
import pinoPretty from 'pino-pretty';

/**
 * Structured logger powered by Pino.
 *
 * - Development: human-readable output via direct pino-pretty stream (avoids
 *   pino worker-thread `fixTarget` path resolution failures under Turbopack/pnpm
 *   and prevents worker leaks across HMR reloads).
 * - Production:  JSON lines for log aggregation systems.
 *
 * `server-only` ensures this module is never bundled for the browser or
 * edge runtime — Next.js will throw a build-time error if any client
 * component tries to import it directly or transitively.
 *
 * Never log PII (personal identifiable information).
 */
// Under vitest every test file re-evaluates this module: a pino-pretty stream per file would
// still add process listeners, so tests log nothing unless LOG_LEVEL asks for it.
const inTests = Boolean(process.env.VITEST);
const level = process.env.LOG_LEVEL ?? (inTests ? 'silent' : 'info');

const logger =
  process.env.NODE_ENV !== 'production' && !inTests
    ? pino({ level }, pinoPretty({ colorize: true }))
    : pino({ level });

export default logger;
