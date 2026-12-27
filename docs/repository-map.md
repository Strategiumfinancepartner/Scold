# Repository map

Where to find things. The app has no bundler: Electron loads the files in `src/` directly. [Architecture](architecture.md) explains how the parts talk to each other.

## Folders

| Folder | Contents |
| --- | --- |
| `src/main/` | Main process: windows, settings, browser, files, connected accounts, and Windows itself |
| `src/ui/` | What you see: pages, styles, chat, settings, onboarding and the companion |
| `src/ai/` | Models, keys that run out, planning and decisions |
| `src/tasks/` | Running the steps, checking the result, risk, and saved workflows |
| `src/desktop/` | Seeing and controlling app windows |
| `src/voice/` | Microphone, speech and conversation |
| `src/meetings/` | Joining calls and taking notes |
| `src/office/` | Word, Excel, PowerPoint and PDF files |
| `src/care/` | Tidying, freeing space and Scold Guard |
| `src/mcp/` | Connections from other tools. `mcp-host.js` stays in the root folder, because people's setups point to it |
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
| What the model is told | `src/ai/planner-instructions.js` |
| How a plan is requested, repaired and cached | `src/ai/planner.js` |
| Local corrections to a plan | `src/ai/plan-quality.js`, `src/ai/plan-validation.js` |
| How steps run and when a task ends | `src/tasks/agent-tools.js`, `src/tasks/outcome-evidence.js`, `src/tasks/outcome-verification.js` |
| Keys, and which model answers | `src/main/provider-keys.js`, `src/ai/model-switching.js`, `src/ai/model-client.js` |
| Settings and chat | `src/ui/index.html`, `src/ui/app.js`, `src/ui/layout-ui.js`, `src/ui/scold-ui.css` |
| Meetings | `src/meetings/meeting-service.js`, `src/meetings/meeting-assistant.js`, `src/meetings/meeting-join.js` |
| Microsoft Store package | `scripts/build-store.js`, `build/appx/` |
| Voice | `src/voice/agent-voice.js`, `src/voice/multilingual-voice.js`, `src/voice/groq-transcription.js`, `src/ui/voice-ui.js` |

## App shell

| Files | Role |
| --- | --- |
| `src/main/main.js`, `src/main/preload.js` | Main process, settings, windows, and the bridge the windows may call |
| `src/ui/app.js`, `src/ui/layout-ui.js`, `src/ui/sessions.js`, `src/ui/onboarding.js` | Chat window, views, Spaces and history, first run and demo |
| `src/ui/companion.js`, `src/main/companion-config.js`, `src/ui/overlay.js`, `src/ui/overlay-preload.js`, `src/main/cursor-overlay.js` | Floating companion and the visible cursor |
| `src/main/chat-store.js`, `src/ui/chat-storage.js`, `src/main/reset-local-data.js`, `src/main/rename-retry.js` | Local storage and safe file replacement |
| `src/main/setup-check.js` | The **Check my setup** list |
| `scripts/build-native.js` | Compiles the C# helpers before a start or a build |

## Decisions

| Files | Role |
| --- | --- |
| `src/ai/planner.js`, `src/ai/planner-instructions.js` | Turn a request into a plan |
| `src/ai/plan-validation.js`, `src/ai/plan-quality.js`, `src/ai/goal-coverage.js` | Check and correct the plan |
| `src/ai/decision-models.js`, `src/ai/model-routing.js`, `src/ai/decision-cache.js` | Quick answers, model choice by difficulty, short reuse of plans |
| `src/ai/decision-policy.js`, `src/ai/recovery-policy.js`, `src/tasks/task-state-machine.js`, `src/tasks/task-handoff.js` | Repeated actions, recovery after failures, task state, stopping to ask |
| `src/tasks/action-risk.js`, `src/ai/decision-guard.js`, `src/desktop/desktop-safety.js` | What needs your approval |
| `src/tasks/outcome-evidence.js`, `src/tasks/outcome-verification.js`, `src/ai/quality-metrics.js` | Is it really done, and how well it went |
| `src/tasks/local-commands.js`, `src/desktop/desktop-direct.js`, `src/office/office-fast-plan.js`, `src/office/office-pivot-command.js` | Plain commands that need no model |
| `src/ai/parallel-analysis.js` | Independent read-only workers |
| `src/desktop/screen-awareness.js`, `src/desktop/desktop-diagnosis.js`, `src/desktop/window-state-check.js` | What changed, what went wrong, and what speaks against "done" |
| `src/tasks/steering.js`, `src/tasks/task-context.js` | Orders during a task, and what a task remembers |

## Scold Guard

| Files | Role |
| --- | --- |
| `src/care/guard-rules.js` | Fake sign-in names, money sites and promised attachments |
| `src/care/scold-guard.js`, `native/FluffyWatch.cs` | When to look, and the Windows helper that answers |
| `src/main/guard-alert-window.js`, `src/ui/guard-alert*`, `src/ui/guard-settings.js` | The warning beside the cloud, and its settings |

## AI services

| Files | Role |
| --- | --- |
| `src/ai/model-client.js`, `src/ai/model-stream.js`, `src/ai/model-tuning.js` | Requests, streaming and settings for each service |
| `src/ai/model-switching.js`, `src/ai/provider-health.js` | Moving between keys, models and services |
| `src/main/provider-keys.js` | Encrypted storage for one or more keys per service |
| `src/ai/local-models.js`, `src/ui/local-models-ui.js`, `src/ai/connection-diagnosis.js` | Finding models on this PC, and explaining a failed connection |

## Doing the work

| Files | Role |
| --- | --- |
| `src/main/browser.js`, `src/main/browser-sessions.js`, `src/main/page-observation.js`, `src/main/media-selection.js` | Managed Chrome or Edge |
| `src/desktop/desktop.js`, `src/desktop/desktop-*.js`, `src/desktop/screen-agent.js`, `src/main/window-preview.js`, `src/desktop/window-targets.js`, `src/desktop/frame-observer.js`, `src/desktop/window-watcher.js`, `src/desktop/app-frameworks.js`, `src/desktop/input-guard.js`, `src/desktop/window-inspection.js`, `src/main/terminal-safety.js` | Seeing and controlling Windows apps, hiding password managers and reviewing commands |
| `src/main/documents.js`, `src/main/workspace.js`, `src/main/windows-apps.js` | Files, clipboard and opening apps |
| `src/office/artifacts.js`, `src/ui/artifact-ui.js`, `src/office/spreadsheet-formulas.js` | Creating Word, PDF, Excel and PowerPoint files |
| `src/office/office.js`, `src/ui/office-ui.js` | Editing files already open in Office |
| `src/main/connectors.js` | Mail, calendar, drive and chat accounts |
| `src/tasks/workflow.js`, `src/tasks/desktop-workflow.js`, `src/ui/desktop-workflow-ui.js`, `src/tasks/skill-*.js` | Recorded workflows and reusable skills |
| `src/main/agent-state.js`, `src/tasks/memory-policy.js`, `src/ui/suggestions.js`, `src/ui/agent-tools-panel.js` | Memory, saved tasks and suggestions |
| `src/meetings/meeting-calendar.js`, `src/meetings/meeting-candidates.js`, `src/meetings/meeting-monitor.js` | Calendar monitoring |
| `src/meetings/meeting-service.js`, `src/meetings/meeting-assistant.js`, `src/meetings/meeting-brain.js`, `src/meetings/meeting-join.js`, `src/meetings/meeting-page.js`, `src/meetings/meeting-window.js`, `src/ui/meeting-assistant-ui.js`, `src/meetings/meeting-readiness.js` | Attending a call |
| `src/meetings/meeting-notes.js`, `src/ui/meeting-notes-ui.js` | Meeting notes |
| `src/care/tidy-files.js`, `src/care/free-space.js`, `src/care/pc-care-service.js`, `src/ui/pc-care-ui.js`, `native/FluffyCare.cs` | Tidying and freeing space |
| `src/ui/report-answer.js` | Reporting an AI answer |
| `src/main/other-copies.js` | Noticing that a different copy of Scold is already open |
| `mcp-host.js`, `src/mcp/`, `src/main/plugin-sdk.js` | Connections from other tools, and plugins |

## Voice

| Files | Role |
| --- | --- |
| `src/voice/agent-voice.js`, `src/voice/voice-conversation.js`, `src/voice/voice-turns.js`, `src/voice/barge-in.js` | Conversation, turns and interruptions |
| `src/voice/multilingual-voice.js`, `src/voice/voice-segments.js`, `src/voice/voice-worklet.js`, `src/voice/groq-transcription.js` | Microphone, phrases, and recognition with Groq, Gemini or Whisper |
| `src/voice/early-start.js`, `src/voice/early-actions.js` | Opening an app before the sentence ends, and closing it again |
| `src/voice/voice.js`, `src/voice/voice-supervisor.js` | Windows recognition and speech |
| `src/voice/realtime-voice.js`, `src/voice/realtime-connect.js` | OpenAI Live |
| `src/ui/voice-ui.js`, `src/voice/voice-test.js` | The voice screen and **Test microphone** |

## Rules worth knowing

- Scripts in `src/ui/index.html` share one global scope, so a top-level name may be declared only once.
- Put a new file in the matching `src/` folder. Packaging includes and checks everything there.
- `src/ui/scold-ui.css` is loaded last and sets the look.
- Keys never reach the chat window. It receives only a short hint for each saved key.
