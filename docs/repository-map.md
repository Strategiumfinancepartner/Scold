# Repository map

Where to find things. The app has no bundler: files in the root folder are loaded directly by Electron. [Architecture](architecture.md) explains how the parts talk to each other.

## Folders

| Folder | Contents |
| --- | --- |
| `/` | The desktop app: main process, windows and shared modules |
| `native/` | C# helpers for desktop input, Office, voice, and the Escape and input guard |
| `plugins/` | Bundled contributor tools |
| `cloud/` | Optional Google Apps Script runner and hosted browser worker |
| `test/` | Unit tests, run with `npm test` |
| `benchmarks/` | Cases and fixtures for measuring decisions |
| `scripts/` | Benchmarks, smoke tests and packaging checks |
| `docs/` | Guides, plus the website in `docs/site/` |
| `assets/` | Artwork and icons |
| `build/appx/` | Tile and Store icons for the Microsoft Store package |

## Start here

| To change | Open |
| --- | --- |
| What the model is told | `planner-instructions.js` |
| How a plan is requested, repaired and cached | `planner.js` |
| Local corrections to a plan | `plan-quality.js`, `plan-validation.js` |
| How steps run and when a task ends | `agent-tools.js`, `outcome-evidence.js`, `outcome-verification.js` |
| Keys, and which model answers | `provider-keys.js`, `model-switching.js`, `model-client.js` |
| Settings and chat | `index.html`, `app.js`, `layout-ui.js`, `scold-ui.css` |
| Meetings | `meeting-service.js`, `meeting-assistant.js`, `meeting-join.js` |
| Microsoft Store package | `scripts/build-store.js`, `build/appx/` |
| Voice | `agent-voice.js`, `multilingual-voice.js`, `groq-transcription.js`, `voice-ui.js` |

## App shell

| Files | Role |
| --- | --- |
| `main.js`, `preload.js` | Main process, settings, windows, and the bridge the windows may call |
| `app.js`, `layout-ui.js`, `sessions.js`, `onboarding.js` | Chat window, views, Spaces and history, first run and demo |
| `companion.js`, `companion-config.js`, `overlay.js`, `overlay-preload.js`, `cursor-overlay.js` | Floating companion and the visible cursor |
| `chat-store.js`, `chat-storage.js`, `reset-local-data.js`, `rename-retry.js` | Local storage and safe file replacement |
| `setup-check.js` | The **Check my setup** list |
| `build-native.js` | Compiles the C# helpers before a start or a build |

## Decisions

| Files | Role |
| --- | --- |
| `planner.js`, `planner-instructions.js` | Turn a request into a plan |
| `plan-validation.js`, `plan-quality.js`, `goal-coverage.js` | Check and correct the plan |
| `decision-models.js`, `model-routing.js`, `decision-cache.js` | Quick answers, model choice by difficulty, short reuse of plans |
| `decision-policy.js`, `recovery-policy.js`, `task-state-machine.js`, `task-handoff.js` | Repeated actions, recovery after failures, task state, stopping to ask |
| `action-risk.js`, `decision-guard.js`, `desktop-safety.js` | What needs your approval |
| `outcome-evidence.js`, `outcome-verification.js`, `quality-metrics.js` | Is it really done, and how well it went |
| `local-commands.js`, `desktop-direct.js`, `office-fast-plan.js`, `office-pivot-command.js` | Plain commands that need no model |
| `parallel-analysis.js` | Independent read-only workers |
| `screen-awareness.js`, `desktop-diagnosis.js`, `window-state-check.js` | What changed, what went wrong, and what speaks against "done" |
| `steering.js`, `task-context.js` | Orders during a task, and what a task remembers |

## Scold Guard

| Files | Role |
| --- | --- |
| `guard-rules.js` | Fake sign-in names, money sites and promised attachments |
| `scold-guard.js`, `native/FluffyWatch.cs` | When to look, and the Windows helper that answers |
| `guard-alert-window.js`, `guard-alert*`, `guard-settings.js` | The warning beside the cloud, and its settings |

## AI services

| Files | Role |
| --- | --- |
| `model-client.js`, `model-stream.js`, `model-tuning.js` | Requests, streaming and settings for each service |
| `model-switching.js`, `provider-health.js` | Moving between keys, models and services |
| `provider-keys.js` | Encrypted storage for one or more keys per service |
| `local-models.js`, `local-models-ui.js`, `connection-diagnosis.js` | Finding models on this PC, and explaining a failed connection |

## Doing the work

| Files | Role |
| --- | --- |
| `browser.js`, `browser-sessions.js`, `page-observation.js`, `media-selection.js` | Managed Chrome or Edge |
| `desktop.js`, `desktop-*.js`, `screen-agent.js`, `window-preview.js`, `window-targets.js`, `frame-observer.js`, `window-watcher.js`, `app-frameworks.js`, `input-guard.js`, `window-inspection.js`, `terminal-safety.js` | Seeing and controlling Windows apps, hiding password managers and reviewing commands |
| `documents.js`, `workspace.js`, `windows-apps.js` | Files, clipboard and opening apps |
| `artifacts.js`, `artifact-ui.js`, `spreadsheet-formulas.js` | Creating Word, PDF, Excel and PowerPoint files |
| `office.js`, `office-ui.js` | Editing files already open in Office |
| `connectors.js` | Mail, calendar, drive and chat accounts |
| `workflow.js`, `desktop-workflow.js`, `desktop-workflow-ui.js`, `skill-*.js` | Recorded workflows and reusable skills |
| `agent-state.js`, `memory-policy.js`, `suggestions.js`, `agent-tools-panel.js` | Memory, saved tasks and suggestions |
| `meeting-calendar.js`, `meeting-candidates.js`, `meeting-monitor.js` | Calendar monitoring |
| `meeting-service.js`, `meeting-assistant.js`, `meeting-brain.js`, `meeting-join.js`, `meeting-page.js`, `meeting-window.js`, `meeting-assistant-ui.js`, `meeting-readiness.js` | Attending a call |
| `meeting-notes.js`, `meeting-notes-ui.js` | Meeting notes |
| `tidy-files.js`, `free-space.js`, `pc-care-service.js`, `pc-care-ui.js`, `native/FluffyCare.cs` | Tidying and freeing space |
| `report-answer.js` | Reporting an AI answer |
| `other-copies.js` | Noticing that a different copy of Scold is already open |
| `mcp-*.js`, `plugin-sdk.js` | Connections from other tools, and plugins |

## Voice

| Files | Role |
| --- | --- |
| `agent-voice.js`, `voice-conversation.js`, `voice-turns.js`, `barge-in.js` | Conversation, turns and interruptions |
| `multilingual-voice.js`, `voice-segments.js`, `voice-worklet.js`, `groq-transcription.js` | Microphone, phrases, and recognition with Groq, Gemini or Whisper |
| `early-start.js`, `early-actions.js` | Opening an app before the sentence ends, and closing it again |
| `voice.js`, `voice-supervisor.js` | Windows recognition and speech |
| `realtime-voice.js`, `realtime-connect.js` | OpenAI Live |
| `voice-ui.js`, `voice-test.js` | The voice screen and **Test microphone** |

## Rules worth knowing

- Scripts in `index.html` share one global scope, so a top-level name may be declared only once.
- A new root file must be added to `scripts/verify-win-package.js`.
- `scold-ui.css` is loaded last and sets the look.
- Keys never reach the chat window. It receives only a short hint for each saved key.
