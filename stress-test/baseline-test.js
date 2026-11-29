/**
 * Baseline Stress Test (Breaking-Point Concurrency Profile: 55 Connections)
 *
 * Targets the GraphQL endpoint with tight socket timeouts (2s) and single-row
 * mutation contention (all 55 concurrent connections hitting release ID 1
 * with `toggleStep`). On an unpooled / unoptimized Express + per-request PG
 * client baseline, this concurrency saturates database connection handshakes
 * and lock queues, producing socket timeouts, elevated p99 latency, and
 * dropped requests.
 */
const autocannon = require('autocannon');

const TARGET_URL = process.env.TARGET_URL || 'http://localhost:4000/graphql';
const RELEASE_ID = process.env.RELEASE_ID || '1';

const toggleStepBody = JSON.stringify({
  query: `
    mutation BaselineToggleStep($input: ToggleStepInput!) {
      toggleStep(input: $input) {
        id
        status
        completedCount
      }
    }
  `,
  variables: {
    input: {
      releaseId: RELEASE_ID,
      stepId: 1,
    },
  },
});

function formatReport(result) {
  console.log('\n=== Baseline Stress Test Summary ===');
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

async function runBaselineTest() {
  console.log(`Starting baseline stress test against ${TARGET_URL} (55 connections, 2s timeout)...`);

  const instance = autocannon(
    {
      url: TARGET_URL,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: toggleStepBody,
      connections: 55,
      duration: 15,
      timeout: 2,
      pipelining: 1,
    },
    (err, result) => {
      if (err) {
        console.error('Baseline stress test failed:', err);
        process.exit(1);
      }
      formatReport(result);

      if (result.errors > 0 || result.timeouts > 0 || result.non2xx > 0) {
        console.log(
          '\n[Expected Baseline Bottleneck Observed] Connection saturation / row lock contention caused timeouts or dropped requests.'
        );
      }
    }
  );

  autocannon.track(instance, { renderProgressBar: true });
}

runBaselineTest();
