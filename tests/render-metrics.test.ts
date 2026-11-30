import test from "node:test";
import assert from "node:assert/strict";
import { RenderMetrics } from "../src/render-metrics";

/** A WebGL context whose timer queries finish at once, each reporting `nanoseconds`. */
function timedContext(nanoseconds: number, timers = true) {
  const ext = { TIME_ELAPSED_EXT: 1, GPU_DISJOINT_EXT: 2 };
  return {
    QUERY_RESULT_AVAILABLE: 3,
    QUERY_RESULT: 4,
    getExtension: () => (timers ? ext : null),
    getParameter: () => false,
    getQueryParameter: (_query: object, name: number) =>
      name === 3 ? true : nanoseconds,
    createQuery: () => ({}),
    beginQuery() {},
    endQuery() {},
    deleteQuery() {},
  } as unknown as WebGL2RenderingContext;
}

test("GPU time is reported in milliseconds from nanosecond queries", () => {
  const metrics = new RenderMetrics(timedContext(6_500_000));
  for (let frame = 0; frame < 10; frame++) {
    metrics.begin();
    metrics.end();
  }
  assert.deepEqual(metrics.gpu(), { medianMs: 6.5, p95Ms: 6.5 });
});

test("without timer queries there is no GPU time", () => {
  const metrics = new RenderMetrics(timedContext(6_500_000, false));
  metrics.begin();
  metrics.end();
  assert.equal(metrics.gpu(), null);
});
