# @deus-ex-crust/sensory-github

A standalone Sensory adapter plugin for GitHub webhooks. Validates incoming webhook signatures and normalizes GitHub events into `CortexEvent` objects.

## Install

```bash
npm install @deus-ex-crust/sensory-github
```

## Usage

```ts
import githubAdapter from "@deus-ex-crust/sensory-github";

// Validate a webhook request
const isValid = await githubAdapter.validate(request, {
  secret: process.env.GITHUB_WEBHOOK_SECRET,
});

// Normalize into CortexEvents
const events = await githubAdapter.normalize(request, {
  scope: { org: "my-org", repo: "*" }, // optional scope filter
});
```

## Adapter Interface

```ts
interface Adapter {
  name: string;
  validate(req: Request, config: Record<string, unknown>): Promise<boolean>;
  normalize(req: Request, config: Record<string, unknown>): Promise<CortexEvent[]>;
}

interface CortexEvent {
  source: string;
  type: string;
  timestamp: number;
  resources: Record<string, string>;
  payload: Record<string, unknown>;
}
```

## Config Options

- **`secret`** — GitHub webhook secret for HMAC signature verification
- **`scope`** — Optional filter object. Keys can be `org`, `repo`, `branch`. Values are exact matches or `"*"` for wildcard. Events not matching the scope are filtered out.

## Event Types

Events are typed as `github.<event>` or `github.<event>.<action>`, matching GitHub's webhook event names. For example:
- `github.push`
- `github.pull_request.opened`
- `github.issues.closed`

## Resources

The adapter extracts these resource keys from payloads:
- `org` — from `repository.full_name` or `organization.login`
- `repo` — from `repository.full_name`
- `branch` — from `ref` (push events) or `pull_request.head.ref`
