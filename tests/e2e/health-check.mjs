const services = [
  { name: 'api-gateway', port: 3000 },
  { name: 'auth-service', port: 3001 },
  { name: 'catalog-service', port: 3002 },
  { name: 'inventory-service', port: 3003 },
  { name: 'cart-service', port: 3004 },
  { name: 'order-service', port: 3005 },
  { name: 'payment-service', port: 3006 },
  { name: 'notification-service', port: 3007 },
];

const host = process.env.SMOKE_HOST ?? '127.0.0.1';
const timeoutMs = Number(process.env.SMOKE_TIMEOUT_MS ?? 3000);
const attempts = Number(process.env.SMOKE_ATTEMPTS ?? 10);
const retryDelayMs = Number(process.env.SMOKE_RETRY_DELAY_MS ?? 2000);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function checkService(service) {
  const url = `http://${host}:${service.port}/health`;
  let lastError = 'No response';

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (response.ok) {
        return {
          service: service.name,
          url,
          status: response.status,
          attempts: attempt,
          result: 'PASS',
        };
      }

      lastError = `HTTP ${response.status}`;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }

    if (attempt < attempts) {
      await sleep(retryDelayMs);
    }
  }

  return {
    service: service.name,
    url,
    status: lastError,
    attempts,
    result: 'FAIL',
  };
}

const results = await Promise.all(services.map(checkService));

console.table(results);

const failed = results.filter((result) => result.result === 'FAIL');

if (failed.length > 0) {
  console.error(
    `\nHealth check failed for ${failed.length} service(s): ${failed
      .map((result) => result.service)
      .join(', ')}`,
  );
  process.exitCode = 1;
} else {
  console.log('\nAll services are healthy.');
}
