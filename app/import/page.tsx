"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { readTasks, updateTasks } from "../task-storage";

const hashPrefix = "#tasks=";

export default function ImportTasks() {
  const [message, setMessage] = useState("Importing tasks…");
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    function importFromLink() {
      try {
        const hash = window.location.hash;
        if (!hash.startsWith(hashPrefix)) throw new Error("Missing task data");

        const encoded = hash.slice(hashPrefix.length).replaceAll("-", "+").replaceAll("_", "/");
        const bytes = Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0));
        const incoming = readTasks(new TextDecoder().decode(bytes));
        if (!incoming.length) throw new Error("Invalid task data");

        let added = 0;
        const saved = updateTasks((current) => {
          const names = new Set(current.map((task) => task.title.trim().toLowerCase()));
          const ids = new Set(current.map((task) => task.id));
          const merged = [...current];

          for (const task of incoming) {
            const name = task.title.trim().toLowerCase();
            if (!name || names.has(name) || ids.has(task.id)) continue;
            merged.push(task);
            names.add(name);
            ids.add(task.id);
            added++;
          }

          return merged;
        });

        if (!saved) {
          setMessage("Tasks could not be saved in this browser.");
          return;
        }

        window.location.replace(`/?imported=${added}`);
      } catch {
        setMessage("This task import link is invalid.");
      }
    }

    window.queueMicrotask(importFromLink);
  }, []);

  return (
    <main className="board">
      <div className="board-heading">
        <div>
          <h1>Import tasks</h1>
          <p role="status">{message}</p>
        </div>
        <Link className="primary-button" href="/">Back to board</Link>
      </div>
    </main>
  );
}
