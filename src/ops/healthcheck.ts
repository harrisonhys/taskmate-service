import { loadHealthConfig } from '../config/env.ts';

/** Exit code 0 bila /health/ready menjawab 200. Tidak membutuhkan secret. */
export async function healthcheck(): Promise<boolean> {
  const { host, port } = loadHealthConfig();
  const target = host === '0.0.0.0' || host === '::' ? '127.0.0.1' : host;
  try {
    const res = await fetch(`http://${target.includes(':') ? `[${target}]` : target}:${port}/api/v1/health/ready`, {
      signal: AbortSignal.timeout(3000),
    });
    return res.status === 200;
  } catch {
    return false;
  }
}
