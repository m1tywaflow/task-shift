"use client";

import {
  type FormEvent,
  type PointerEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  getServerSnapshot,
  getSnapshot,
  readTasks,
  type Status,
  subscribe,
  type Task,
  updateTasks,
} from "./task-storage";

const columns = [
  { id: "todo", title: "To Do", empty: "No tasks yet.", hint: "Add a task to get started." },
  { id: "in-progress", title: "In Progress", empty: "No tasks in progress.", hint: "Move a task here when you start working on it." },
  { id: "done", title: "Done", empty: "No completed tasks yet.", hint: "Move a task here when it’s done." },
] as const;

function StatusIcon({ status }: { status: Status }) {
  return (
    <svg className="status-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {status === "todo" && <path d="M5 6h.01M10 6h9M5 12h.01M10 12h9M5 18h.01M10 18h9" />}
      {status === "in-progress" && <path d="M5 3h14M5 21h14M7 3v3a5 5 0 0 0 2 4l3 2 3-2a5 5 0 0 0 2-4V3M7 21v-3a5 5 0 0 1 2-4l3-2 3 2a5 5 0 0 1 2 4v3" />}
      {status === "done" && (
        <>
          <path d="M4 21V4h16v12H4" />
          <path fill="currentColor" stroke="none" d="M4 4h5.33v6H4zm5.33 6h5.34v6H9.33zm5.34-6H20v6h-5.33z" />
        </>
      )}
    </svg>
  );
}

function StatusPicker({
  name, label, value, onChange,
}: {
  name: string;
  label: string;
  value: Status;
  onChange: (status: Status) => void;
}) {
  return (
    <fieldset className="status-picker">
      <legend className="status-legend">{label}</legend>
      <div className="status-options">
        {columns.map(({ id, title }) => (
          <label key={id} className="status-option" data-status={id}>
            <input
              className="visually-hidden"
              type="radio"
              id={`${name}-${id}`}
              name={name}
              value={id}
              checked={value === id}
              onChange={() => onChange(id)}
            />
            <span className="status-segment">
              <StatusIcon status={id} />
              <span>{title}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function columnAt(x: number, y: number) {
  const id = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-column]")?.dataset.column;
  return columns.find((column) => column.id === id)?.id ?? null;
}

export default function Board() {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const tasks = useMemo(() => readTasks(snapshot), [snapshot]);
  const ready = snapshot !== undefined;
  const [saveFailed, setSaveFailed] = useState(false);
  const [title, setTitle] = useState("");
  const [composerStatus, setComposerStatus] = useState<Status>("todo");
  const [search, setSearch] = useState("");
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [deletedTask, setDeletedTask] = useState<{ task: Task; index: number } | null>(null);
  const [dragging, setDragging] = useState<{ task: Task; x: number; y: number; over: Status | null } | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const activeDrag = useRef<{ pointerId: number; x: number; y: number; moved: boolean } | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const doneCount = tasks.filter((task) => task.status === "done").length;
  const progress = tasks.length ? doneCount / tasks.length : 0;
  const query = search.trim().toLowerCase();
  const visibleTasks = query ? tasks.filter((task) => task.title.toLowerCase().includes(query)) : tasks;

  useEffect(() => {
    const imported = new URLSearchParams(window.location.search).get("imported");
    if (imported && /^\d+$/.test(imported)) document.title = `Taskshift · ${imported} imported`;
  }, []);

  useEffect(() => {
    function focusSearch(event: KeyboardEvent) {
      if (event.key !== "/" || event.altKey || event.ctrlKey || event.metaKey ||
        event.isComposing || dialog.current?.open) return;
      if (event.target instanceof HTMLElement &&
        (event.target.isContentEditable || event.target.closest("input, textarea, select"))) return;

      event.preventDefault();
      searchInput.current?.focus();
    }

    window.addEventListener("keydown", focusSearch);
    return () => window.removeEventListener("keydown", focusSearch);
  }, []);

  function openComposer(task: Task | null = null, initialStatus: Status = "todo") {
    setEditingTask(task);
    setTitle(task?.title ?? "");
    setComposerStatus(task?.status ?? initialStatus);
    dialog.current?.showModal();
  }

  function saveTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) return;

    if (editingTask) {
      setSaveFailed(!updateTasks((current) =>
        current.map((task) => task.id === editingTask.id
          ? {
            ...task,
            title: trimmed,
            status: editingTask.status === composerStatus ? task.status : composerStatus,
          }
          : task),
      ));
      setAnnouncement(`Saved changes to ${trimmed}.`);
    } else {
      const id = typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : Array.from(crypto.getRandomValues(new Uint32Array(4)), (part) => part.toString(36)).join("-");
      setSaveFailed(!updateTasks((current) => [...current, { id, title: trimmed, status: composerStatus }]));
      setAnnouncement(`Added ${trimmed} to ${columns.find((column) => column.id === composerStatus)?.title}.`);
    }

    if (query && !trimmed.toLowerCase().includes(query)) setSearch("");
    dialog.current?.close();
  }

  function deleteTask() {
    if (!editingTask) return;

    setSaveFailed(!updateTasks((current) => {
      const index = current.findIndex((task) => task.id === editingTask.id);
      if (index < 0) return current;

      const task = current[index];
      setDeletedTask({ task, index });
      setAnnouncement(`Deleted ${task.title}. Undo is available.`);
      return current.filter((item) => item.id !== task.id);
    }));

    dialog.current?.close();
    addButton.current?.focus();
  }

  function undoDelete() {
    if (!deletedTask) return;
    const { task, index } = deletedTask;
    setSaveFailed(!updateTasks((current) => {
      if (current.some((item) => item.id === task.id)) return current;
      return [...current.slice(0, index), task, ...current.slice(index)];
    }));
    setDeletedTask(null);
    setAnnouncement(`Restored ${task.title}.`);
    addButton.current?.focus();
  }

  function moveTask(id: string, status: Status) {
    const task = tasks.find((item) => item.id === id);
    if (!task || task.status === status) return;

    setSaveFailed(!updateTasks((current) =>
      current.map((item) => item.id === id ? { ...item, status } : item),
    ));
    setAnnouncement(`Moved ${task.title} to ${columns.find((column) => column.id === status)?.title}.`);
  }

  function chooseCardStatus(task: Task, status: Status) {
    moveTask(task.id, status);
    // The card mounts again in the destination column.
    requestAnimationFrame(() => document.getElementById(`task-status-${task.id}`)?.focus());
  }

  function clearDrag() {
    activeDrag.current = null;
    setDragging(null);
  }

  function startDrag(event: PointerEvent<HTMLLIElement>) {
    const target = event.target as Element;
    if (!event.isPrimary || event.button !== 0 || target.closest("button, .card-status")) return;
    if (event.pointerType === "touch" && !target.closest(".card-grip")) return;

    activeDrag.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function trackDrag(event: PointerEvent<HTMLLIElement>, task: Task) {
    const active = activeDrag.current;
    if (!active || active.pointerId !== event.pointerId) return;
    if (!active.moved && Math.hypot(event.clientX - active.x, event.clientY - active.y) < 6) return;

    active.moved = true;
    setDragging({ task, x: event.clientX, y: event.clientY, over: columnAt(event.clientX, event.clientY) });
  }

  function finishDrag(event: PointerEvent<HTMLLIElement>, task: Task) {
    const active = activeDrag.current;
    if (!active || active.pointerId !== event.pointerId) return;
    const destination = active.moved ? columnAt(event.clientX, event.clientY) : null;
    clearDrag();
    if (destination) moveTask(task.id, destination);
  }

  return (
    <>
      <header className="topbar">
        <div className="brand">
          <span className="brand-icon" aria-hidden="true"><i /><i /><i /></span>
          <span>Taskshift</span>
        </div>
        <span className={`save-status${saveFailed ? " save-warning" : ""}`} role="status">
          {ready && (saveFailed ? "Changes could not be saved" : "Saved on this device")}
        </span>
      </header>

      <main className="board task-board">
        <div className="board-heading">
          <div>
            <h1>My board</h1>
            <p>Change a task’s status on its card or drag it to another column.</p>
          </div>
          <button ref={addButton} type="button" className="primary-button" disabled={!ready} onClick={() => openComposer()}>
            <span className="plus" aria-hidden="true">+</span> Add task
          </button>
        </div>

        <div className="board-toolbar">
          <div className="task-search" role="search">
            <span className="search-icon" aria-hidden="true" />
            <input
              ref={searchInput}
              type="search"
              aria-label="Search tasks"
              aria-keyshortcuts="/"
              placeholder="Search tasks…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape" && search) {
                  event.preventDefault();
                  setSearch("");
                }
              }}
            />
            {search ? (
              <button
                type="button"
                className="search-clear"
                aria-label="Clear search"
                onClick={() => {
                  setSearch("");
                  searchInput.current?.focus();
                }}
              >×</button>
            ) : <kbd aria-hidden="true">/</kbd>}
          </div>
          <div className="board-progress">
            <span>{doneCount} of {tasks.length} {tasks.length === 1 ? "task" : "tasks"} done</span>
            <progress aria-label="Task completion" value={progress} max={1} />
          </div>
        </div>
        <p className="visually-hidden" role="status">
          {query && `${visibleTasks.length} matching ${visibleTasks.length === 1 ? "task" : "tasks"}`}
        </p>

        <div className="board-columns" aria-busy={!ready}>
          {columns.map((column) => {
            const columnTasks = visibleTasks.filter((task) => task.status === column.id);
            return (
              <section
                key={column.id}
                aria-labelledby={`column-${column.id}`}
                data-column={column.id}
                className={`board-column ${column.id}${dragging?.over === column.id ? " drop-active" : ""}`}
              >
                <div className="column-heading">
                  <StatusIcon status={column.id} />
                  <h2 id={`column-${column.id}`}>{column.title}</h2>
                  <span className="task-count" aria-label={`${columnTasks.length} ${columnTasks.length === 1 ? "task" : "tasks"}`}>{columnTasks.length}</span>
                </div>

                {columnTasks.length > 0 ? (
                  <ul className="task-list" aria-label={`${column.title} tasks`} tabIndex={0}>
                    {columnTasks.map((task) => (
                      <li
                        key={task.id}
                        className={`task-card${dragging?.task.id === task.id ? " is-dragging" : ""}`}
                        onPointerDown={startDrag}
                        onPointerMove={(event) => trackDrag(event, task)}
                        onPointerUp={(event) => finishDrag(event, task)}
                        onLostPointerCapture={clearDrag}
                      >
                        <span className="card-grip" aria-hidden="true">⠿</span>
                        <span className="task-title">{task.title}</span>
                        <button
                          type="button"
                          className="task-edit"
                          aria-label={`Edit task: ${task.title}`}
                          aria-haspopup="dialog"
                          title="Edit task"
                          onClick={() => openComposer(task)}
                        >
                          <span aria-hidden="true">⋯</span>
                        </button>
                        <div className="card-status" data-status={task.status}>
                          <StatusIcon status={task.status} />
                          <select
                            id={`task-status-${task.id}`}
                            aria-label={`Status for ${task.title}`}
                            value={task.status}
                            onChange={(event) => chooseCardStatus(task, event.target.value as Status)}
                          >
                            {columns.map(({ id, title }) => <option key={id} value={id}>{title}</option>)}
                          </select>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div className="column-empty">
                    <span className="empty-icon" aria-hidden="true">
                      <StatusIcon status={column.id} />
                    </span>
                    <p>{query ? "No matching tasks." : <>{column.empty}<br />{column.hint}</>}</p>
                  </div>
                )}

                <button
                  type="button"
                  className="column-add"
                  aria-label={`Add task to ${column.title}`}
                  disabled={!ready}
                  onClick={() => openComposer(null, column.id)}
                >
                  <span className="plus" aria-hidden="true">+</span> Add task
                </button>
              </section>
            );
          })}
        </div>

        <p className="visually-hidden" role="status">{announcement}</p>
        {deletedTask && (
          <div className="undo-notice">
            <span>Task deleted.</span>
            <button type="button" className="secondary-button" onClick={undoDelete}>Undo</button>
          </div>
        )}
      </main>

      {dragging && (
        <div className="drag-preview" aria-hidden="true" style={{ left: dragging.x, top: dragging.y }}>
          {dragging.task.title}
        </div>
      )}

      <dialog ref={dialog} className="task-dialog" aria-labelledby="composer-title">
        <form onSubmit={saveTask}>
          <h2 id="composer-title">{editingTask ? "Edit task" : "Add task"}</h2>
          <label htmlFor="task-title">Task title</label>
          <input
            id="task-title"
            type="text"
            autoFocus
            required
            maxLength={200}
            placeholder="e.g. Plan the week"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
          <StatusPicker name="composer-status" label="Status" value={composerStatus} onChange={setComposerStatus} />
          <div className="dialog-actions">
            {editingTask && (
              <button type="button" className="danger-button" onClick={deleteTask}>Delete task</button>
            )}
            <button type="button" className="secondary-button" onClick={() => dialog.current?.close()}>Cancel</button>
            <button type="submit" className="primary-button" disabled={!title.trim()}>
              {editingTask ? "Save changes" : "Add task"}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
