# Architecture

Automation BB keeps the original plugin id automation-board and panel id overview. The root route opens Calendar. Explicit list, board and calendar routes remain available. The host manages sidebar visibility and ordering per user.

The React panel calls typed methods through the bb SDK.

```mermaid
flowchart LR
  Panel[app.tsx] -->|snapshot, act, create, recover| RPC[server.ts]
  Sweep[BB minute schedule] --> Recovery[lib/recovery.ts]
  Recovery --> RPC
  Recovery --> KV[BB plugin KV]
  RPC -->|bb.sdk.plugins.callRpc| A[Built-in Automations]
  A --> Jobs[(bb schedules and run history)]
  RPC --> Calendar[lib/calendar.ts]
  Panel --> Board[lib/columns.ts]
```

The open panel refreshes five seconds after each response. The client sends local day boundaries for the calendar only. The server reads the overview, projects cron schedules in their configured time zones and groups actual runs by start time. It stops at four pages of 200 runs per job. Zod schemas in contract.ts discard prompts, scripts and run outputs before returning data to the UI.

Pause, resume, run and delete pass the project and automation IDs to the corresponding Automations RPC. The original plugin owns validation, persistence and execution. The recovery and creation handlers use the same RPC boundary. BB schedules hourly-recovery every minute. BB KV stores retry preferences, failure and due timestamps, run identifiers and notification cursors. No prompts or thread messages are persisted by the board. For diagnosis the server reads up to 50 recent turn requests and rejections in the target thread and matches the automation marker, origin, run interval and request ID. Missing evidence prevents automatic execution.

A per-job lock serializes actions in this plugin. A fresh overview guards against edited jobs. BB receives an idempotency key derived from the previous attempt. External changes between the last check and the built-in RPC cannot be locked by this plugin. Optional notifications go through push-notifications. No separate database server, Docker image or hosted backend is needed.

## Release

Run the checks in README.md, then run `bb plugin publish --check`. The public GitHub repository has the bb-plugin topic. A stable vX.Y.Z tag matching package.json supplies the marketplace release. After installation check `bb plugin source automation-board` and open each view in bb. Never move a published tag. Disable this plugin to return to the built-in page.

The local Git setting `bb.deployedCommand` reads the most recently activated Git SHA from `bb plugin source automation-board --json`. Confirm that the plugin is running separately with `bb plugin list`. This is the local BB installation, not the public marketplace index.
