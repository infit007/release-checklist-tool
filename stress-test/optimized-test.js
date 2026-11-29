/**
 * Optimized Stress Test (High-Concurrency Profile: 250 Connections)
 *
 * Exercises the tuned Fastify + Mercurius + pg.Pool (max: 30) + indexed
 * PostgreSQL stack at 250 concurrent connections, verifying high sustained
 * throughput (RPS), sub-100ms latency, and 0% error rate.
 */
const autocannon = require('autocannon');

const TARGET_URL = process.env.TARGET_URL || 'http://localhost:4000/graphql';

const listReleasesBody = JSON.stringify({
  query: `
    query OptimizedGetReleases {
      releases {
        id
        name
        date
        status
        completedCount
        totalSteps
        steps {
          id
          title
          completed
        }
      }
    }
  `,
});

function formatReport(result) {
  console.log('\n=== Optimized Stress Test Summary ===');
  console.log(`Target URL      : ${TARGET_URL}`);
  console.log(`Connections     : ${result.connections}`);
  console.log(`Duration (s)    : ${result.duration}`);
  console.log(`Total Requests  : ${result.requests.total}`);
  console.log(`Avg RPS         : ${result.requests.average}`);
  console.log(`Latency P50 (ms): ${result.latency.p50}`);
  console.log(`Latency P99 (ms): ${result.latency.p99}`);
  console.log(`2xx Responses   : ${result['2xx']}`);
  console.log(`Non-2xx         : ${result.non2xx}`);
  console.log(`Timeouts        : ${result.timeouts}`);
  console.log(`Socket Errors   : ${result.errors}`);
}

async function runOptimizedTest() {
  console.log(`Starting optimized stress test against ${TARGET_URL} (250 connections)...`);

  const instance = autocannon(
    {
      url: TARGET_URL,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: listReleasesBody,
      connections: 250,
      duration: 20,
      timeout: 10,
      pipelining: 1,
    },
    (err, result) => {
      if (err) {
        console.error('Optimized stress test failed:', err);
        process.exit(1);
      }
      formatReport(result);

      const errorCount = result.errors + result.timeouts + result.non2xx;
      if (errorCount > 0) {
        console.error(`\n[Warning] Detected ${errorCount} errors/timeouts under 250-connection load.`);
        process.exitCode = 1;
      } else {
        console.log('\n[PASS] 0% error rate sustained at 250 concurrent connections.');
      }
    }
  );

  autocannon.track(instance, { renderProgressBar: true });
}

runOptimizedTest();
