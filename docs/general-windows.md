# General Windows task execution

## Application discovery

Scold searches the current user's Windows Start applications and Start Menu shortcuts. The catalog is cached for five minutes and concurrent requests share one discovery operation. Searches rank exact names, word matches and close spelling variants. When several matches are equally plausible, Scold can ask the user to choose. A selected result carries an opaque application ID for launching the same entry.

Use natural language, such as “Open Paint” or “Find Visual Studio Code and open it.” Scold can also use the application chooser for an executable that is absent from the catalog. Launching requests Windows to open the application. When a matching window is observed, the task result records its title.

## Work across applications

1. The planner uses a connected tool when it directly fits the goal, or discovers and opens an installed app.
2. For visible app work, Scold suggests a window by its title when the match is unique. The user selects the window and starts the desktop task.
3. Scold previews the selected window locally. The user approves sharing the preview, and can choose to share fresh previews of that same target for the task.
4. Dialogs, menus and drop-down lists of the selected app are part of its preview. When the next part requires a different app, Scold saves progress and offers a window handoff. Selecting the next window starts a fresh preview and sharing approval. The full goal, recorded progress and relevant handoff text carry forward. The handoff panel lets the user inspect and omit carried text.
5. Scold checks the requested outcome against the current observation. Interrupted handoffs can be resumed from the saved task.

For example, ask Scold to open a document, summarize it, then put the summary in a spreadsheet. A file can be opened with its Windows association through the file picker or from the selected folder. Use the window picker to choose the document and spreadsheet windows as needed.

## Following the screen

Scold follows the chosen window through Windows' own change events. It reads no contents that way, only that something changed, that a window opened or that another window came to the front.

- **It looks at the right moment.** After a step it waits until the window has come to rest, 1.2 seconds at most, instead of a fixed time.
- **It says what changed.** The next decision starts from facts such as “A dialog is open: Save changes?”, “Name now holds Ana” or “The app reports: disk is full”.
- **It skips a look it does not need.** A plan can name what will appear and the one control to use then. If exactly that appears, Scold goes on without asking the model again. A dialog, an error, or two controls with that name always lead to a new look.
- **It starts early.** In **Act and report**, harmless steps on named controls start while the rest of the plan is still being written. With a fast model this saves a fraction of a second; with a slow one, more. Anything that may send, delete, pay or enter a secret waits for the whole plan and its review.

## Choosing how to act

For each step Scold prefers the app's own control, then a keyboard shortcut, then the pointer and the picture. It tells the model what the app is built with (classic Windows, WPF, WinUI, Electron or Chromium, Firefox, Office), because each works differently. Fields without a name are listed by the label beside them, their hint or their id. Greyed-out controls are listed as switched off, so Scold looks for what is still missing.

After typing or switching something, the helper reads the control again. If a field ignored the text, Scold types it by keyboard instead. Each step is recorded as confirmed, not confirmed, or unknown.

## When something unexpected happens

| What happened | What Scold does |
| --- | --- |
| A dialog opened between two steps | Stops the remaining steps, reads the dialog and answers it first |
| The app put its question elsewhere on the screen | Moves it in front of the app's window, so it can be seen |
| Windows asks for permission, or the PC is locked | Pauses. Only you can answer that; Scold cannot see or press anything there |
| Another window took the keyboard | Stops typing and reads what the field holds before it goes on |
| A click did nothing | Tries another way for that kind of step, not the same click again |
| The window moved or changed first | Notes that nothing was run and uses the new view |
| It keeps failing | Pauses and hands over after two attempts |

Before a task counts as done, Scold looks for facts that speak against it, such as an unsaved mark in the title or a field that is still empty. Then a separate check looks at the picture.

## Stepping in

While a task runs, type in the chat box or in **Redirect Scold**, or say it with voice on:

| You say | What happens |
| --- | --- |
| “pause”, “hold on” | Stops and keeps the task |
| “continue” | Looks at the screen again and goes on |
| “let me do it” | Hides Scold and gives you the PC. Afterwards it is told what you changed |
| “undo that”, “skip this” | Corrects or leaves out the step |
| “stop” | Ends the task |
| Anything else | Changes the task from here on |

Scold keeps the goal, finished steps, windows used, files, facts it read and open parts. They stay when the task moves to another app, and when Scold is closed or crashes. After a restart choose **Inspect and resume**: a step that was interrupted is checked first, not repeated.

## Interaction

Supported desktop actions include clicks, dragging, scrolling, text entry, common application shortcuts and accessibility controls when Windows exposes them. The shortcut set includes letter and number keys, F1–F12, navigation keys, and supported Ctrl, Shift and Alt combinations. The app can also operate a user-selected full display. Each new window requires a fresh sharing decision.

In foreground control, Scold can select a unique exact phrase in a text control that exposes Windows TextPattern. It checks the selection after applying it. Repeated phrases and controls without selection support require a longer phrase or manual selection. Strict background control does not support text selection. To run the disposable Windows selection check after building the native helper, use `node scripts/smoke-text-selection.js --live`.

Named containers that expose Windows ScrollPattern can also be scrolled in foreground control. Scold checks the scroll position afterward and reports when the container cannot move. Strict background mode does not support this action. Run `node scripts/smoke-accessible-scroll.js --live` after building the helper to check it against a disposable Windows list.

When a visible operation is still loading, Scold can wait and capture a fresh view after 1, 2 and 4 seconds. Stop and redirect remain available during the wait. If loading persists, Scold pauses for inspection. Automatic sharing follows the existing selection for the current window.

Some windows never stand still, such as one with a video. After two tries Scold works in them anyway: named controls and keys are used as usual, and a click runs only if the picture right around it has not changed.

For windows, sound, brightness, colours, Settings pages, lock and sleep, Scold asks Windows directly instead of looking at the screen. See the [commands](workflows.md#quick-voice-commands).

During analysis, Scold also checks small clusters of changed pixels in its local frame sample. This can detect a compact dialog or control change even when most of the window is unchanged. Isolated sample noise is ignored. A changed preview is checked again before input is dispatched. Small or low-contrast changes can still escape detection.

For requests such as “the second result,” Scold can suggest a visible control using its position and label. The suggestion is a hint for the planner. It does not establish that the control is the intended result when the page has ambiguous labels or a complex layout.

The task metrics panel reports median and p95 time to the first tool-step start or desktop action dispatch when available. This measures from task start, including any review time before that point. A tool step can still require review before it acts. Dispatch alone does not prove that the action succeeded. Completion timing and independent outcome checks are recorded separately.

For app-window tasks, **Use background app controls when supported** is on by default. Scold uses a window's own controls where it can, and otherwise brings the window to the front and uses ordinary keyboard and pointer input. It pauses when you use the mouse or keyboard yourself. Turn on **Only work in the background** to keep your own window in front at all times. Scold then works only with standard native edit and button controls, and stops when a window does not allow it, which includes most modern apps.

## Limits

The catalog covers registered Start apps and Start Menu shortcuts. Portable apps can be selected with the executable chooser. Window titles may be ambiguous, so the user may need to select the correct window. Some applications expose limited accessibility information and require visual interaction. Elevated or protected Windows screens, disconnected remote sessions and apps without a usable visible interface may require manual control. External services require their configured connectors or a visible app session. Scold cannot guarantee every application or task will work.

The existing review rules still apply to sensitive actions. Window handoffs are bounded to eight per task, and desktop execution uses checkpoints. Use Take control if an app needs a manual step.

When Enter would activate a focused control with a recognized sensitive label, the native helper stops and asks Scold to use the named control so the exact-action review can run. Label recognition is limited and does not establish the behavior of every app or default button.
