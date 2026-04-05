import { describe, it, expect, vi, beforeEach } from "vitest";
import adapter from "./index.js";

function makeRequest(
  body: Record<string, unknown>,
  headers: Record<string, string> = {},
): Request {
  const json = JSON.stringify(body);
  return new Request("https://example.com/webhook", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...headers,
    },
    body: json,
  });
}

async function signPayload(secret: string, body: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(body));
  return "sha256=" + [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

describe("adapter.name", () => {
  it("should be 'github'", () => {
    expect(adapter.name).toBe("github");
  });
});

describe("adapter.validate", () => {
  const secret = "test-secret";

  it("should return true for a valid signature", async () => {
    const body = JSON.stringify({ action: "opened" });
    const signature = await signPayload(secret, body);
    const req = new Request("https://example.com/webhook", {
      method: "POST",
      headers: { "x-hub-signature-256": signature },
      body,
    });
    expect(await adapter.validate(req, { secret })).toBe(true);
  });

  it("should return false for an invalid signature", async () => {
    const req = new Request("https://example.com/webhook", {
      method: "POST",
      headers: { "x-hub-signature-256": "sha256=bad" },
      body: JSON.stringify({}),
    });
    expect(await adapter.validate(req, { secret })).toBe(false);
  });

  it("should return false when signature header is missing", async () => {
    const req = new Request("https://example.com/webhook", {
      method: "POST",
      body: JSON.stringify({}),
    });
    expect(await adapter.validate(req, { secret })).toBe(false);
  });
});

describe("adapter.normalize", () => {
  beforeEach(() => {
    vi.spyOn(Date, "now").mockReturnValue(1000);
  });

  it("should normalize a push event", async () => {
    const body = {
      ref: "refs/heads/main",
      repository: { full_name: "org/repo" },
    };
    const req = makeRequest(body, { "x-github-event": "push" });
    const events = await adapter.normalize(req, {});
    expect(events).toEqual([
      {
        source: "github",
        type: "github.push",
        timestamp: 1000,
        resources: { org: "org", repo: "repo", branch: "main" },
        payload: body,
      },
    ]);
  });

  it("should normalize a PR event with action", async () => {
    const body = {
      action: "opened",
      pull_request: { head: { ref: "feature-branch" } },
      repository: { full_name: "org/repo" },
    };
    const req = makeRequest(body, { "x-github-event": "pull_request" });
    const events = await adapter.normalize(req, {});
    expect(events).toEqual([
      {
        source: "github",
        type: "github.pull_request.opened",
        timestamp: 1000,
        resources: { org: "org", repo: "repo", branch: "feature-branch" },
        payload: body,
      },
    ]);
  });

  it("should extract org from organization field", async () => {
    const body = {
      organization: { login: "my-org" },
    };
    const req = makeRequest(body, { "x-github-event": "membership" });
    const events = await adapter.normalize(req, {});
    expect(events[0].resources.org).toBe("my-org");
  });

  it("should use 'unknown' when x-github-event header is missing", async () => {
    const req = makeRequest({});
    const events = await adapter.normalize(req, {});
    expect(events[0].type).toBe("github.unknown");
  });

  it("should filter events that don't match scope", async () => {
    const body = {
      repository: { full_name: "org/repo" },
    };
    const req = makeRequest(body, { "x-github-event": "push" });
    const events = await adapter.normalize(req, {
      scope: { repo: "other-repo" },
    });
    expect(events).toEqual([]);
  });

  it("should pass events that match scope", async () => {
    const body = {
      repository: { full_name: "org/repo" },
    };
    const req = makeRequest(body, { "x-github-event": "push" });
    const events = await adapter.normalize(req, {
      scope: { repo: "repo" },
    });
    expect(events).toHaveLength(1);
  });

  it("should pass events when scope uses wildcard", async () => {
    const body = {
      repository: { full_name: "org/repo" },
    };
    const req = makeRequest(body, { "x-github-event": "push" });
    const events = await adapter.normalize(req, {
      scope: { repo: "*" },
    });
    expect(events).toHaveLength(1);
  });

  it("should pass events when scope key is not in resources", async () => {
    const body = {
      repository: { full_name: "org/repo" },
    };
    const req = makeRequest(body, { "x-github-event": "push" });
    const events = await adapter.normalize(req, {
      scope: { branch: "main" },
    });
    expect(events).toHaveLength(1);
  });
});
