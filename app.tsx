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
  ResourceCreateButton,
  ResourceFilterMenu,
  ResourceListState,
  ResourceSortMenu,
  ResourceToolbar,
} from "@/components/ui/resource-list";
import type { AutomationAction, DayItem, Entry, rpcContract } from "./contract";
import { monthDays } from "./lib/calendar-days";
import { matchesAutomationStatusFilters, type AutomationStatusFilter } from "./lib/format-schedule";
import { AUTOMATION_CREATE_TEMPLATES, CREATE_AUTOMATION_PROMPT } from "./lib/templates";
import { BoardView } from "./views/board";
import { CalendarView } from "./views/calendar";
import { ListView } from "./views/list";
import { isProblem, type Actions, type Target } from "./views/shared";

const modes = [
  { id: "calendar", label: "Calendar", icon: "Calendar" },
  { id: "list", label: "List", icon: "LayoutList" },
  { id: "board", label: "Board", icon: "Columns2" },
] as const;
const statuses = [
  { id: "active", label: "Active" },
  { id: "paused", label: "Paused" },
] as const;
const sorts = [
  { id: "project", label: "Project" },
  { id: "name", label: "Automation name" },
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
      toast.error(`Could not ${action} automation. Check Automations and try again.`);
    } finally {
      pending.current.delete(target.automationId);
      if (action === "delete") setDeleting(false);
    }
  }

  const actions: Actions = {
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
  const entries = all.filter(
    ({ project, automation }) =>
      (selected.length === 0 || selected.includes(project.id)) &&
      (isProblem(automation) ? !filters.length : matchesAutomationStatusFilters(automation, filters)) &&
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
      searchPlaceholder="Search automations"
      onSearchChange={setQuery}
      controls={
        <>
          <ResourceFilterMenu
            compact
            groups={[
              { id: "projects", label: "Projects", options, selectedValues: selected, onChange: setProjects },
              {
                id: "status",
                label: "Status",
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
        activeMode={mode}
        onModeChange={(next) => navigate.toPluginPanel("overview", { subPath: next })}
        actions={
          <>
            <div className="order-last w-full @[52rem]/resource-collection-modes:order-none @[52rem]/resource-collection-modes:ml-auto @[52rem]/resource-collection-modes:w-80">
              {toolbar}
            </div>
            <ResourceCreateButton
              label="New automation"
              shortLabel="New"
              icon="Plus"
              templates={AUTOMATION_CREATE_TEMPLATES}
              onCreate={(prompt) =>
                navigate.toCompose({ initialPrompt: prompt ?? CREATE_AUTOMATION_PROMPT, focusPrompt: true })
              }
            />
          </>
        }
      >
        <ResourceCollectionViewport key={mode}>
          {failed ? (
            <ResourceListState
              state="error"
              message="Cannot load automations. Check that Automations is enabled."
              onRetry={() => {
                setFailed(false);
                refresh((n) => n + 1);
              }}
            />
          ) : !snapshot || (calendar && snapshot.days !== days) ? (
            <ResourceListState state="loading" message="Loading automations" />
          ) : !entries.length ? (
            <ResourceListState
              state="empty"
              message={all.length ? "No matching automations" : "No automations yet"}
            />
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
      <Dialog
        open={deletion !== null}
        onOpenChange={(open) => {
          if (!open && !deleting) setDeletion(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete automation?</DialogTitle>
            <DialogDescription className="break-words">
              This removes “{deletion?.name}” from Automations. You can’t undo this.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              className="max-md:min-h-11"
              variant="outline"
              disabled={deleting}
              onClick={() => setDeletion(null)}
            >
              Cancel
            </Button>
            <Button
              className="max-md:min-h-11"
              variant="destructive"
              disabled={deleting}
              onClick={() => deletion && void act("delete", deletion.target)}
            >
              {deleting ? "Deleting…" : "Delete"}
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
