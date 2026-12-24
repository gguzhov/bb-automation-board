import { useEffect, useMemo, useRef, useState } from "react";
import { definePluginApp, useBbNavigate, useRpc, type PluginNavPanelProps } from "@get-bb/plugin-sdk/app";
import { toast } from "sonner";
import { Icon } from "@/components/ui/icon";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  ResourceCollectionPage,
  ResourceCollectionViewport,
  ResourceFilterMenu,
  ResourceListState,
  ResourceSortMenu,
  ResourceToolbar,
} from "@/components/ui/resource-list";
import type { AutomationAction, DayItem, Entry, rpcContract } from "./contract";
import { monthDays } from "./lib/calendar-days";
import { matchesAutomationStatusFilters, type AutomationStatusFilter } from "./lib/format-schedule";
import { RecoveryDialog } from "./views/recover";
import { CreateDialog } from "./views/create";
import type { Automation } from "./contract";
import { needsAttention } from "./lib/attention";
import { BoardView } from "./views/board";
import { CalendarView } from "./views/calendar";
import { ListView } from "./views/list";
import { isProblem, type Actions, type Target } from "./views/shared";

const modes = [
  { id: "calendar", label: "Календарь", icon: "Calendar" },
  { id: "list", label: "Список", icon: "LayoutList" },
  { id: "board", label: "Доска", icon: "Columns2" },
] as const;
const statuses = [
  { id: "active", label: "Активные" },
  { id: "paused", label: "На паузе" },
] as const;
const sorts = [
  { id: "project", label: "Проект" },
  { id: "name", label: "Название" },
];
type Snapshot = { days: number[]; entries: Entry[]; items: DayItem[]; partial: boolean };

function Panel({ subPath }: PluginNavPanelProps) {
  const rpc = useRpc<typeof rpcContract>();
  const navigate = useBbNavigate();
  const mode = modes.find(({ id }) => id === subPath)?.id ?? "calendar";
  const [month, setMonth] = useState(() => {
    const date = new Date();
    return { year: date.getFullYear(), month: date.getMonth() };
  });
  const calendar = mode === "calendar";
  const days = useMemo(() => (calendar ? monthDays(month.year, month.month, 1) : []), [calendar, month]);
  const [creating, setCreating] = useState(false);
  const [inspection, inspect] = useState<Automation | null>(null);
  const [issues, setIssues] = useState(false);
  const [query, setQuery] = useState("");
  const [projects, setProjects] = useState<string[]>([]);
  const [filters, setFilters] = useState<AutomationStatusFilter[]>([]);
  const [sort, setSort] = useState("project");
  const [ascending, setAscending] = useState(true);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [failed, setFailed] = useState(false);
  const [revision, refresh] = useState(0);
  const [deletion, setDeletion] = useState<{ target: Target; name: string } | null>(null);
  const pending = useRef(new Set<string>());
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let disposed = false;
    let timer: ReturnType<typeof setTimeout>;
    async function read() {
      try {
        const next = await rpc.call("snapshot", { days });
        if (!disposed) {
          setSnapshot({ ...next, days });
          setFailed(false);
        }
      } catch {
        if (!disposed) setFailed(true);
      }
      if (!disposed) timer = setTimeout(read, 5000);
    }
    void read();
    return () => {
      disposed = true;
      clearTimeout(timer);
    };
  }, [rpc, days, revision]);

  async function act(action: AutomationAction, target: Target) {
    if (pending.current.has(target.automationId)) return;
    pending.current.add(target.automationId);
    if (action === "delete") setDeleting(true);
    try {
      await rpc.call("act", { ...target, action });
      if (action === "delete") setDeletion(null);
      refresh((n) => n + 1);
    } catch {
      toast.error(`BB не подтвердил действие. Проверьте историю задания.`);
    } finally {
      pending.current.delete(target.automationId);
      if (action === "delete") setDeleting(false);
    }
  }

  const actions: Actions = {
    inspect,
    open({ projectId, automationId }) {
      // toPluginPanel is scoped to this plugin. The editor belongs to Automations.
      window.location.assign(
        `/plugins/automations/automations/${encodeURIComponent(projectId)}/${encodeURIComponent(automationId)}`,
      );
    },
    openThread: (id) => navigate.toThread(id),
    act,
    requestDelete: (target, name) => setDeletion({ target, name }),
  };

  const all = snapshot?.entries ?? [];
  const options = Array.from(
    new Map(all.map(({ project }) => [project.id, project.name])),
    ([id, label]) => ({ id, label }),
  ).sort((a, b) => a.label.localeCompare(b.label));
  const selected = projects.filter((id) => options.some((option) => option.id === id));
  const needle = query.trim().toLocaleLowerCase();
  const attention = all.filter(({ automation }) => needsAttention(automation, Date.now()));
  const entries = (issues ? attention : all).filter(
    ({ project, automation }) =>
      (selected.length === 0 || selected.includes(project.id)) &&
      (issues ||
        filters.length === statuses.length ||
        (isProblem(automation) ? !filters.length : matchesAutomationStatusFilters(automation, filters))) &&
      [project.name, automation.name].some((name) => name.toLocaleLowerCase().includes(needle)),
  );
  if (mode === "list")
    entries.sort(
      (a, b) =>
        (ascending ? 1 : -1) *
        ((sort === "project" ? a.project.name.localeCompare(b.project.name) : 0) ||
          a.automation.name.localeCompare(b.automation.name)),
    );

  const toolbar = (
    <ResourceToolbar
      compact
      searchValue={query}
      searchPlaceholder="Найти задание"
      onSearchChange={setQuery}
      controls={
        <>
          <ResourceFilterMenu
            compact
            groups={[
              { id: "projects", label: "Проекты", options, selectedValues: selected, onChange: setProjects },
              {
                id: "status",
                label: "Расписание",
                options: statuses,
                selectedValues: filters,
                onChange: (values) =>
                  setFilters(statuses.map((s) => s.id).filter((id) => values.includes(id))),
              },
            ]}
          />
          {mode === "list" && (
            <ResourceSortMenu
              compact
              value={sort}
              direction={ascending ? "asc" : "desc"}
              options={sorts}
              onChange={(value) => {
                setAscending(value !== sort || !ascending);
                setSort(value);
              }}
            />
          )}
        </>
      }
    />
  );

  const now = Date.now();
  return (
    <div
      data-automation-board=""
      className="max-md:[&_button]:min-h-11 max-md:[&_button]:min-w-11 max-md:[&_input]:h-11 mx-auto box-border h-full min-h-0 w-full max-w-[1480px] flex-1 px-3 py-3 md:px-6 md:py-5"
    >
      <ResourceCollectionPage
        id="automation-board"
        bandClassName="[&_[role=tablist]]:max-w-full @max-[35rem]/resource-collection-modes:[&_[role=tablist]]:w-full @max-[35rem]/resource-collection-modes:[&_[role=tab]]:flex-1"
        description={null}
        modes={modes.map(({ id, label, icon }) => ({
          id,
          accessibleLabel: label,
          label: (
            <>
              <Icon
                name={icon}
                className="hidden size-4 @[30rem]/resource-collection-modes:block"
                aria-hidden
              />
              {label}
            </>
          ),
        }))}
        activeMode={issues ? "list" : mode}
        onModeChange={(next) => {
          setIssues(false);
          navigate.toPluginPanel("overview", { subPath: next });
        }}
        actions={
          <>
            <div className="order-last w-full @[61rem]/resource-collection-modes:order-none @[61rem]/resource-collection-modes:ml-auto @[61rem]/resource-collection-modes:w-80">
              {toolbar}
            </div>
            <div
              className={
                attention.length || issues
                  ? "flex items-center justify-between gap-2 @max-[35rem]/resource-collection-modes:w-full"
                  : "flex"
              }
            >
              {(attention.length > 0 || issues) && (
                <Button
                  variant={issues ? "secondary" : "ghost"}
                  aria-pressed={issues}
                  onClick={() => {
                    setIssues(!issues);
                    setFilters([]);
                    setProjects([]);
                    setQuery("");
                  }}
                >
                  <Icon name="AlertCircle" className="size-4 text-destructive" aria-hidden />
                  {issues ? "Все задания" : `Требуют внимания · ${attention.length}`}
                </Button>
              )}
              <Button onClick={() => setCreating(true)}>
                <Icon name="Plus" className="size-4" aria-hidden />
                Создать
              </Button>
            </div>
          </>
        }
      >
        <ResourceCollectionViewport key={mode}>
          {failed ? (
            <ResourceListState
              state="error"
              message="Не удалось загрузить задания. Проверьте, включён ли плагин Automations."
              onRetry={() => {
                setFailed(false);
                refresh((n) => n + 1);
              }}
            />
          ) : !snapshot || (calendar && snapshot.days !== days) ? (
            <ResourceListState state="loading" message="Загружаем задания…" />
          ) : !entries.length ? (
            <div className="mx-auto flex max-w-sm flex-col items-center gap-3 px-5 py-12 text-center">
              <Icon
                name={all.length ? "Search" : "Calendar"}
                className="size-6 text-muted-foreground"
                aria-hidden
              />
              <h2 className="font-medium">
                {!all.length
                  ? "Создайте первое задание"
                  : issues && !attention.length
                    ? "Всё в порядке"
                    : "Задания не найдены"}
              </h2>
              {!all.length ? (
                <>
                  <span className="text-sm text-muted-foreground">
                    Отчёт, проверка сайта или напоминание по расписанию
                  </span>
                  <Button variant="outline" onClick={() => setCreating(true)}>
                    Выбрать шаблон
                  </Button>
                </>
              ) : (
                <Button
                  variant="outline"
                  onClick={() => {
                    setQuery("");
                    setFilters([]);
                    setProjects([]);
                    setIssues(false);
                  }}
                >
                  Показать все задания
                </Button>
              )}
            </div>
          ) : issues ? (
            <ListView entries={entries} actions={actions} />
          ) : calendar ? (
            <CalendarView
              month={month}
              onMonthChange={setMonth}
              days={days}
              items={snapshot.items}
              partial={snapshot.partial}
              entries={entries}
              now={now}
              actions={actions}
            />
          ) : mode === "board" ? (
            <BoardView entries={entries} now={now} actions={actions} />
          ) : (
            <ListView entries={entries} actions={actions} />
          )}
        </ResourceCollectionViewport>
      </ResourceCollectionPage>
      {inspection && (
        <RecoveryDialog
          job={inspection}
          rpc={rpc}
          actions={actions}
          close={() => inspect(null)}
          refresh={() => refresh((n) => n + 1)}
        />
      )}
      {creating && (
        <CreateDialog
          rpc={rpc}
          projectId={selected.length === 1 ? selected[0] : undefined}
          onClose={() => setCreating(false)}
          onCreated={() => {
            setCreating(false);
            setQuery("");
            setProjects([]);
            setFilters([]);
            setIssues(false);
            refresh((n) => n + 1);
            navigate.toPluginPanel("overview", { subPath: "list" });
          }}
          onChat={(prompt) => {
            setCreating(false);
            navigate.toCompose({ initialPrompt: prompt, focusPrompt: true });
          }}
        />
      )}
      <Dialog
        open={deletion !== null}
        onOpenChange={(open) => {
          if (!open && !deleting) setDeletion(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Удалить задание?</DialogTitle>
            <DialogDescription className="break-words">
              «{deletion?.name}» исчезнет из Automations. Отменить удаление нельзя.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              className="max-md:min-h-11"
              variant="outline"
              disabled={deleting}
              onClick={() => setDeletion(null)}
            >
              Отмена
            </Button>
            <Button
              className="max-md:min-h-11"
              variant="destructive"
              disabled={deleting}
              onClick={() => deletion && void act("delete", deletion.target)}
            >
              {deleting ? "Удаляем…" : "Удалить"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default definePluginApp((app) => {
  app.experimental_icons.register({
    name: "AutomationBB",
    component: ({ className }) => (
      <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
        <path
          d="M21.5 12a9.5 9.5 0 1 1-2.8-6.7L20.5 7m-5 0h5V2"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="m13.4 5.7-6.1 7.2h4.2l-1 5.4 6.2-7.3h-4.2z"
          fill="currentColor"
          stroke="currentColor"
          strokeLinejoin="round"
          strokeWidth=".6"
        />
      </svg>
    ),
  });
  app.slots.navPanel({
    id: "overview",
    title: "Automation BB",
    icon: "AutomationBB",
    path: "overview",
    component: Panel,
  });
});
