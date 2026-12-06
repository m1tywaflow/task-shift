export type Status = "todo" | "in-progress" | "done";

export type Task = {
  id: string;
  title: string;
  status: Status;
};

const storageKey = "taskshift:tasks:v1";
const listeners = new Set<() => void>();
let unsavedTasks: string | null = null;

export function getServerSnapshot() {
  return undefined;
}

export function getSnapshot() {
  if (unsavedTasks !== null) return unsavedTasks;

  try {
    return window.localStorage.getItem(storageKey);
  } catch {
    return null;
  }
}

export function subscribe(listener: () => void) {
  listeners.add(listener);

  function onStorage(event: StorageEvent) {
    if (event.key === storageKey || event.key === null) listener();
  }

  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function isTask(value: unknown): value is Task {
  if (value === null || typeof value !== "object") return false;
  const task = value as Partial<Task>;
  return typeof task.id === "string" && typeof task.title === "string" &&
    (task.status === "todo" || task.status === "in-progress" || task.status === "done");
}

export function readTasks(snapshot: string | null | undefined): Task[] {
  if (!snapshot) return [];

  try {
    const data: unknown = JSON.parse(snapshot);
    return Array.isArray(data) ? data.filter(isTask) : [];
  } catch {
    return [];
  }
}

export function updateTasks(update: (tasks: Task[]) => Task[]) {
  const next = JSON.stringify(update(readTasks(getSnapshot())));
  let saved = true;

  try {
    window.localStorage.setItem(storageKey, next);
    unsavedTasks = null;
  } catch {
    unsavedTasks = next;
    saved = false;
  }

  listeners.forEach((listener) => listener());
  return saved;
}
