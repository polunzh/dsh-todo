import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

test("worker health response is not cached", async () => {
  const response = await worker.fetch(new Request("https://example.invalid/health"));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.deepEqual(await response.json(), { ok: true, service: "dsh-todo-cloud" });
});
