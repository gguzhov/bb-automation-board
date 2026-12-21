# Architecture

Automation BB keeps the original plugin id automation-board and panel id overview. The root route opens Calendar. Explicit list, board and calendar routes remain available. The host manages sidebar visibility and ordering per user.

The React panel calls two typed methods through the bb SDK.

```mermaid
flowchart LR
  Panel[app.tsx] -->|snapshot or act| RPC[server.ts]
  RPC -->|bb.sdk.plugins.callRpc| A[Built-in Automations]
  A --> Jobs[(bb schedules and run history)]
  RPC --> Calendar[lib/calendar.ts]
  Panel --> Board[lib/columns.ts]
```

The open panel refreshes five seconds after each response. The client sends local day boundaries for the calendar only. The server reads the overview, projects cron schedules in their configured time zones and groups actual runs by start time. It stops at four pages of 200 runs per job. Zod schemas in contract.ts discard prompts, scripts and run outputs before returning data to the UI.

Pause, resume, run and delete pass the project and automation IDs to the corresponding Automations RPC. The original plugin owns validation, persistence and execution. There is no separate database, scheduler, Docker image or hosted backend.

## Release

Run the checks in README.md, then run `bb plugin publish --check`. The public GitHub repository has the bb-plugin topic. A stable vX.Y.Z tag matching package.json supplies the marketplace release. After installation check `bb plugin source automation-board` and open each view in bb. Never move a published tag. Disable this plugin to return to the built-in page.
