**English** | [简体中文](./README.zh-CN.md)

# dsh-todo

[![DSH Plugin Index](https://dsh.127.dev/assets/badge-en.svg)](https://dsh.127.dev/)

A full-featured to-do list and Pomodoro timer plugin for DeepSeek Harness. Combines the core workflow of **Todoist** (Today, Upcoming, Inbox, Projects, Priorities, Natural-Language Quick Add) with the focused timeboxing of **TickTick** (Pomodoro timer bound to tasks, 25/5/15 cycles, and focus stats).

Runs entirely local: tasks, projects, settings, and Pomodoro sessions are saved to `$DSH_HOME/storages/todo/state.json` via atomic file writes. DeepSeek Harness agents can read and write the exact same task database via the built-in `todo` tool.

Starting phone pairing creates a private, byte-for-byte backup of the current `state.json` in the local `backups` folder before requesting a pairing code. Cloud import still requires a separate confirmation.

The iPhone app is under development. Its current build supports Apple sign-in, basic tasks, and device approval; it retries sync when reopened and once a minute while active.

## Interface

Studio Vivid green is the default brand accent. Five persistent themes—Studio Vivid, Deep Teal Professional, Warm Orange Energy, Navy Blue Composure, and Rose Warm Gray—share the same semantic priority colors, 4/8 spacing rhythm, radii, elevation, light/dark parity, and persistent right-side context rail.

---

## Screenshots

### Today View (Light & Dark)
![Today View Light](./preview/screenshots/panel-light-en.png)

![Today View Dark](./preview/screenshots/panel-dark.png)

### Calendar View
![Calendar View](./preview/screenshots/calendar.png)

### Persistent timer at the sidebar foot + floating companion
The Pomodoro sits just above the account/settings row, so it survives switching to the to-do panel, the plugins page or settings. Expanded, it is one compact row: progress ring, mode, countdown and pause/skip. Collapsed, it becomes a ring-and-seconds icon above Settings that starts or pauses on click.

![Pomodoro at the sidebar foot](./preview/screenshots/footer-timer-en.png)

Idle stays quiet: `Focus 25:00` with a ghost play button.

![Idle footer timer](./preview/screenshots/footer-timer-idle.png)

Short and long breaks switch to a blue ring and mode label.

![Short-break footer timer](./preview/screenshots/footer-timer-break.png)

With the sidebar collapsed, the timer shrinks to a ring with the seconds above Settings.

![Collapsed footer ring](./preview/screenshots/footer-timer-rail.png)

### Pomodoro Workspace, Focus Forest, Bichon Library & Analytics
The Pomodoro workspace pairs the countdown ring with five focus analytics modules alongside two granular accumulation companions (**1 completed pomodoro = 1 real illustrated tree or hardcover book**), **click-to-fullscreen panoramas**, **instant hover tooltips**, and a **Pop-out Floating Companion**:

![Pomodoro Workspace & Focus Forest (English)](./preview/screenshots/pomodoro-en.png)

![Dark Mode · Bichon Library, Active Pop-out Pod & Instant Tooltip (English)](./preview/screenshots/pomodoro-buddy-dark-en.png)

![Fullscreen Focus Forest Panorama (English)](./preview/screenshots/pomodoro-forest-full-en.png)

![Fullscreen Bichon Grand Library Panorama (English)](./preview/screenshots/pomodoro-library-full-en.png)

![Focus Forest Macro Park Map (English)](./preview/screenshots/pomodoro-forest-macro-en.png)

![Bichon Grand Library Hall Map & Floor Elevator (English)](./preview/screenshots/pomodoro-library-macro-en.png)

![Time Allocation Constellation: bubble area scales with focus time, labels stay inside the bubbles (English)](./preview/screenshots/pomodoro-galaxy-en.png)

### Completion sound and alerts
In Plugin settings, Completion covers checking off a task, End alert covers the Pomodoro ending, and Ticking covers the focus countdown only. Each switch has its own Test button and all three default to on.

![Plugin settings: Completion, End alert and Ticking](./preview/screenshots/settings-sound.png)

![English: Completion, End alert and Ticking](./preview/screenshots/settings-sound-en.png)

### Per-task focus length
Not every task deserves 25 minutes. Give a single todo its own focus length in the task drawer — 15 / 25 / 45 or any value from 1 to 180 minutes — and its play button starts exactly that session. Tasks without one keep following the global setting. The chip on the task row shows the assigned length, and the finished session is recorded with those minutes.

![Per-task focus length](./preview/screenshots/task-focus-en.png)

### Subtask editing
Click a subtask title in the task drawer and it becomes an input right there. Enter or clicking away saves, Esc cancels, and the checkbox state stays put — no delete-and-retype.

![Renaming a subtask in place](./preview/screenshots/subtask-edit-en.png)

### Theme picker
Use the top-right **Plugin settings → Appearance → Theme** control. It applies immediately, persists locally, supports keyboard navigation, and follows the host light or dark mode.

![Theme picker in Chinese](./preview/screenshots/theme-switcher.png)

![Theme picker in English](./preview/screenshots/theme-switcher-en.png)

### Mobile & Responsive Layout
![Mobile View](./preview/screenshots/mobile.png)

![Mobile theme picker](./preview/screenshots/theme-switcher-mobile.png)

---

## Features

### Task Management
- **Views**: Today (split into Overdue and Today), Upcoming (grouped by date), Inbox, Completed, Projects, Calendar, and Pomodoro.
- **Natural-Language Quick Add**: Type `Tomorrow 3pm review roadmap #work !p1 ~weekly` to parse due dates, times, projects, priorities, and recurrence rules into structured fields automatically.
- **Task Hierarchy**: One-level subtasks with progress tracking (`1/2 completed`), rename in place from the drawer, cascade completion, and cascade deletion with full undo support.
- **Recurring Tasks**: Supports `daily`, `weekday` (skipping weekends), `weekly` (optionally on multiple weekdays such as Mon/Wed/Fri), `monthly` (same day, last day of month, or the Nth weekday), and `yearly`, with catch-up logic. Marking a recurring task complete archives the current occurrence and immediately spawns the next one with fresh subtasks.
- **Priorities & Labels**: P0 (Critical, filled red), P1 (Urgent, red), P2 (High, orange), P3 (Medium, blue), P4 (Low, gray) shown in a dedicated column at the row start; quick add accepts `!p0`–`!p4`, plus arbitrary `#project` and `@tag` labels.
- **Calendar Grid**: Interactive monthly grid displaying task count dots; clicking any date filters tasks for that specific day.
- **Search & Filter**: Real-time keyword search across titles and notes, combined with multi-select priority filters.
- **Confident completion & editing**: The task drawer keeps autosave and adds an explicit Save button (`⌘/Ctrl+Enter`). Completing a task gets a focused confirmation with its title, a six-second Undo action, and the next date for recurring tasks; Today pairs a compact progress ring with completed/total counts.

### Pomodoro Timer
- **Work Cycles**: 25-minute focus, 5-minute short break, 15-minute long break every 4 focus sessions. Pick the focus length right on the timer (25 / 45 / 60 or custom) or fine-tune every duration in settings; changes apply immediately when idle and never cut a running session short.
- **Task Binding**: The play button on each task row starts a focus session for that task directly; completing it increments the task's Pomodoro counter.
- **Per-task focus length**: Each task can carry its own focus duration (15 / 25 / 45 or 1–180 minutes custom) set in the task drawer. Its play button starts that length right away, the task row shows the value, and leaving the field empty follows the global setting. The agent can set it too via `focusMinutes` on `add` / `update`.
- **Sidebar-footer timer**: The Pomodoro sits at the bottom of the sidebar above the account row and stays visible on every page. Expanded, it shows the progress ring, mode, mm:ss countdown and pause/skip; collapsed, it becomes a ring-and-seconds icon that starts or pauses on click.
- **Persistent Countdown**: Timer state is preserved in browser storage (`localStorage`) with absolute timestamps, surviving page refreshes without drifting.
- **Completion sound**: Checking off a task plays one soft ding alongside the completion toast; unchecking, failures and deletion stay silent. A separate Completion switch defaults to on and never affects the Pomodoro end sound; its Test button plays that ding immediately. Older saved state migrates to on.
- **End alert**: The End alert switch covers Pomodoro endings only and defaults to on. With the notification center plugin (`@polunzh/dsh-task-notifier`) installed, Pomodoro endings are published there and it owns the system notification and chime; dsh-todo's own notification is the fallback when the notification center is absent.
- **Focus ticking**: While a focus session runs, a soft tick plays once a second, alternating tick and tock. Pausing, breaks, skipping, abandoning, and the final second stay silent — the ending alert takes over. A separate Ticking switch ships on and defaults to on, so you can silence the countdown while keeping the end alerts; its Test button plays three ticks.
- **Plugin settings, themes & focus companions**: One top-right Plugin settings panel contains Pomodoro timings, sound switches, five locally persisted themes, two focus companions (`terrarium` Focus Forest, `buddy` Bichon Library, or `none`), and global floating visibility (`smart`, `always`, or `off`).
- **Granular accumulation companions (1 pomodoro = 1 entity) & fullscreen panoramas**: Every completed focus session immediately adds a real, inspectable hand-painted element; clicking either scene opens a full-viewport panorama:
  - **Focus Forest**: Plants 1 watercolor botanical tree (cedar, oak, ginkgo, red maple, cherry blossom, or mountain fir) per pomodoro across open sunlit hills (or moonlit valley in dark mode). Each grove holds 60 trees and opens a new grove automatically.
  - **Bichon Library**: Shelves 1 realistic 2.5D hardcover book per pomodoro (binding color matches project, height reflects duration, gold ribbon marks today). Shelves automatically expand (`1F`, `2F`, `3F`…) without limit, and the fullscreen Grand Library supports filtering by project.
- **Instant hover tooltips & dual-channel pop-out companion**: Every button displays an instant hover tooltip (with warm-handoff zero delay across adjacent controls and shortcut badges). Clicking the **Pop-out** toggle opens an always-on-top Picture-in-Picture window in Chrome or seamlessly pops out a draggable in-page floating companion pod in Electron / DSH Desktop with active state and toast confirmation.
- **Rewarding focus analytics**: Today Harvest Hero with goal ring, tactile focus stamps, best-streak record badge, and six-tier lifetime mastery bar; 7d / 30d / All-time trend chart with daily goal line and multi-level drill-down; 12-week heatmap paired with 24-hour golden rhythm detection; interactive Time Allocation (drill-down project donut, same-name task grouping, archived hatch styling, and Constellation bubble view); and a vertical focus timeline.
- **Trustworthy records**: only fully completed pomodoros count toward totals and the daily goal. Abandoning or skipping a focus records the actual minutes as an "interrupted" entry once you have focused for 5 minutes or more, and leaves nothing behind below that. Finishing a break no longer logs a focus session.

### Keyboard shortcuts

| Action | macOS / Windows |
| --- | --- |
| Start or pause the pomodoro | `⌘⌥P` / `Ctrl+Alt+P` |
| Open the to-do panel | `⌘⌥J` / `Ctrl+Alt+J` |

Both are editable in the host's own shortcut settings and fall back to the next free combination when another plugin already owns it.

### Agent Tool (`todo`)
Autonomous agents can inspect, organize, and update your task database using the registered `todo` tool:

```json
{
  "action": "list",
  "view": "today"
}
```

Supported actions:
- `list`: Filter by view (`today`, `upcoming`, `inbox`, `completed`, `all`), project, or search query.
- `add`: Create tasks with title, due date/time, priority, project, recurrence, and an optional per-task `focusMinutes`.
- `update`: Modify title, note, due date, priority, project, or a task's `focusMinutes` (`null` clears it back to the global setting).
- `complete`: Toggle task completion and generate recurring occurrences.
- `delete`: Remove tasks and their child subtasks.
- `stats`: Retrieve today's completed task count, focus minutes, and Pomodoro counts.
- `project`: Create a new project.
- `settings`: Adjust Pomodoro focus/short/long lengths, long-break interval, auto-start, completion sound, end alert, ticking, daily goal, `theme` (`studio-vivid`, `deep-teal`, `warm-orange`, `navy-blue`, or `rose-warm-gray`), `funWidget` (`terrarium`, `buddy`, or `none`), and `companionFloat` (`smart`, `always`, or `off`).

---

## Installation

Install from npm once published, or from a local checkout:

```bash
npm i -g @polunzh/dsh-todo   # or point the plugin manager at the folder
```

Inside DeepSeek Harness, open the Plugin Manager and install from a local directory:

```bash
/path/to/dsh-plugins/dsh-todo
```

Or clone into your local plugin folder and mount via `cordis.patch.yml`:

```yaml
- insert:
    - id: todo
      name: dsh-todo
```

Refresh the DeepSeek Harness Web GUI to see the **Todo** entry in the left sidebar.

---

## Development & Testing

Run the full test suite (210 unit and integration tests across storage, recurrence rules, HTTP routes, agent tool, natural language parsing, Pomodoro state machine, 5-stage companion evolution, button hover tooltips, settings persistence, and bilingual dictionaries):

```bash
npm test
```

Start the standalone local preview server:

```bash
npm run preview
```

Generate fresh headless Chrome screenshots:

```bash
npm run screenshot
```

---

## License

[MIT](./LICENSE) © 2026 polunzh
