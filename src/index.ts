import type { Adapter, CortexEvent } from "./types.js";

export type { Adapter, CortexEvent } from "./types.js";

function matchesGlob(pattern: string, value: string): boolean {
  if (pattern === "*") return true;
  return pattern === value;
}

function matchesScope(scope: Record<string, string>, resources: Record<string, string>): boolean {
  for (const [key, pattern] of Object.entries(scope)) {
    if (resources[key] && !matchesGlob(pattern, resources[key])) return false;
  }
  return true;
}

async function verifySignature(req: Request, secret: string, body: string): Promise<boolean> {
  const sigHeader = req.headers.get("x-hub-signature-256");
  if (!sigHeader) return false;

  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(body));
  const expected = "sha256=" + [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return sigHeader === expected;
}

function mapEventType(eventName: string, action?: string): string {
  const base = `github.${eventName}`;
  return action ? `${base}.${action}` : base;
}

function extractResources(payload: Record<string, unknown>): Record<string, string> {
  const resources: Record<string, string> = {};
  const repo = payload.repository as Record<string, unknown> | undefined;
  if (repo) {
    const fullName = repo.full_name as string;
    if (fullName) {
      const [org, repoName] = fullName.split("/");
      resources.org = org;
      resources.repo = repoName;
    }
  }
  const org = payload.organization as Record<string, unknown> | undefined;
  if (org?.login) {
    resources.org = org.login as string;
  }

  const ref = payload.ref as string | undefined;
  if (ref?.startsWith("refs/heads/")) {
    resources.branch = ref.replace("refs/heads/", "");
  }

  const pr = payload.pull_request as Record<string, unknown> | undefined;
  if (pr) {
    const head = pr.head as Record<string, unknown> | undefined;
    if (head?.ref) resources.branch = head.ref as string;
  }

  return resources;
}

const adapter: Adapter = {
  name: "github",

  async validate(req: Request, config: Record<string, unknown>): Promise<boolean> {
    const body = await req.clone().text();
    return verifySignature(req, config.secret as string, body);
  },

  async normalize(req: Request, config: Record<string, unknown>): Promise<CortexEvent[]> {
    const body = await req.json() as Record<string, unknown>;
    const eventName = req.headers.get("x-github-event") || "unknown";
    const action = body.action as string | undefined;
    const resources = extractResources(body);

    const scope = config.scope as Record<string, string> | undefined;
    if (scope && !matchesScope(scope, resources)) {
      return [];
    }

    return [
      {
        source: "github",
        type: mapEventType(eventName, action),
        timestamp: Date.now(),
        resources,
        payload: body,
      },
    ];
  },
};

export default adapter;
