# Automation BB

A sidebar page for [bb](https://github.com/get-bb/bb) users who want to see upcoming automations and the results of past runs across projects.

Open **Automation BB** in the left rail. If it is hidden, choose **More** and **Customize navigation** to pin it. The calendar opens first. Select a date to see its agenda or switch to List or Board. Search by project or automation name. Select an automation to edit it or read the full run history in the built-in Automations page.

![Monthly calendar with sample jobs](screenshots/calendar.jpg)
![Kanban board with sample jobs](screenshots/board.jpg)

## Install

Requires bb 0.52 or later with its built-in Automations plugin enabled.

```sh
bb plugin install 'git:https://github.com/gguzhov/bb-automation-board.git@^0.1.0'
```

All actions apply to the existing bb jobs. Disabling Automation BB leaves their schedules in place. To stop a job, pause it in the list or in Automations.

## Development

The plugin uses TypeScript, React, the bb plugin SDK, Zod, cron-parser and cronstrue. With Node.js 24+ and the bb CLI, run `npm ci`, `npm run typecheck`, `npm test` and `npm run build`. [Architecture](ARCHITECTURE.md) describes the RPC boundary and release process.

## Attribution

Adapted from [bb Automations](https://github.com/get-bb/bb/tree/desktop-v0.52.0/plugins/automations) and the [bb shared UI](https://github.com/get-bb/bb/tree/desktop-v0.52.0/packages/shared-ui) by Michael Yong (MIT). This independent community plugin adds the calendar and board. See [LICENSE](LICENSE).


## Recovery and creation

The interface uses Russian labels. Open «Создать» to configure an agent task or «Требуют внимания» to investigate missed and failed runs. Future scheduled messages to an existing thread can retry hourly after a confirmed pre-start folder or host rejection. Disable retries in the job details or limit the wait. Review ambiguous failures manually. Notifications are opt-in.
