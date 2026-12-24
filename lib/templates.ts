/** Ready prompts from the built-in Automations page. */
export const CREATE_AUTOMATION_PROMPT = "Create a new bb automation to ";

export const AUTOMATION_CREATE_TEMPLATES = [
  {
    label: "CI failure triage",
    icon: "AlertCircle",
    description:
      "runs every weekday morning, checks failed main-branch CI, and opens fixer threads only for new failures",
    prompt: `${CREATE_AUTOMATION_PROMPT}runs every weekday morning, checks failed main-branch CI, and opens fixer threads only for new failures.`,
  },
  {
    label: "Dependency drift",
    icon: "ElectricPlugs",
    description: "checks weekly for stale dependencies and opens an update thread when risk is low",
    prompt: `${CREATE_AUTOMATION_PROMPT}checks weekly for stale dependencies and opens an update thread when risk is low.`,
  },
  {
    label: "Release readiness",
    icon: "Target",
    description:
      "checks the release branch hourly, summarizes blocking checks, and alerts only when the status changes",
    prompt: `${CREATE_AUTOMATION_PROMPT}checks the release branch hourly, summarizes blocking checks, and alerts only when the status changes.`,
  },
  {
    label: "Stale worktrees",
    icon: "FolderGit",
    description:
      "checks daily for stale worktrees and opens cleanup threads only after they exceed the team's retention window",
    prompt: `${CREATE_AUTOMATION_PROMPT}checks daily for stale worktrees and opens cleanup threads only after they exceed the team's retention window.`,
  },
] as const;

export const templates = [
  [
    "Отчёт",
    "LayoutList",
    "Утренний отчёт",
    "Собери изменения проекта за последние сутки. В треде перечисли результаты, открытые вопросы и следующий шаг. Ничего не меняй.",
    "weekdays",
  ],
  [
    "Сайт",
    "Globe",
    "Доступность сайта",
    "Проверь доступность главной страницы сайта проекта и ключевых разделов. Укажи адреса и коды ошибок. Ничего не меняй.",
    "daily",
  ],
  [
    "Реклама",
    "Target",
    "Реклама за вчера",
    "Сравни вчерашние расходы, заявки и стоимость заявки с предыдущим днём. Отметь кампании с отклонениями. Не меняй кампании и бюджеты.",
    "daily",
  ],
  ["Напоминание", "Clock", "Напоминание", "Напомни мне в этом треде проверить задачи на сегодня.", "once"],
  [
    "Проверка проекта",
    "Folder",
    "Проверка проекта",
    "Проверь состояние ветки и результаты последних проверок CI. Перечисли проблемы со ссылками на проверки. Не меняй код.",
    "weekly",
  ],
  ["Своё", "Plus", "", "", "daily"],
] as const;

export const notices = {
  off: "Выключены",
  failed: "При сбое",
  changed: "При смене статуса",
  all: "После каждого запуска",
};
export const windows = { 0: "До подключения", 4: "До 4 часов", 24: "До суток" };
export type Notice = keyof typeof notices;
