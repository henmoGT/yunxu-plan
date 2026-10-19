import {
  env,
  createExecutionContext,
  waitOnExecutionContext,
} from "cloudflare:test";
import { describe, it, expect } from "vitest";
import worker from "../src";

async function fetchWorker(path, init) {
  const request = new Request("http://example.com" + path, init);
  const ctx = createExecutionContext();
  const response = await worker.fetch(request, env, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

describe("yunxu-plan worker", () => {
  it("GET /api/status returns running", async () => {
    const response = await fetchWorker("/api/status");
    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data.status).toBe("running");
    expect(data.name).toBe("云序计划");
  });

  it("GET /api/me without token returns 401", async () => {
    const response = await fetchWorker("/api/me");
    expect(response.status).toBe(401);
  });

  it("unknown /api path returns 404", async () => {
    const response = await fetchWorker("/api/not-exist");
    expect(response.status).toBe(404);
  });

  it("POST /api/register rejects invalid username", async () => {
    const response = await fetchWorker("/api/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "a", password: "123456" }),
    });
    expect(response.status).toBe(400);
    const data = await response.json();
    expect(data.success).toBe(false);
  });
});
