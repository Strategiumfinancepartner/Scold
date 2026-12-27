# Scold user guide

The detailed reference for Scold: what it can do, example requests, voice, keys, models and troubleshooting. New here? Start with the [README](../README.md).

## What it does

- Open a frameless chat workspace from the animated corner companion, system tray, or global shortcut. Minimize or hide the chat without dismissing the companion; expand the same conversation when you need more space.
- Keep up to 20 local Spaces with separate conversations and user-authored project instructions/context.
- Revisit a recent-activity rail and local conversation archives. Stop active work with the in-chat control, tray menu, Esc twice, or Ctrl+Shift+Backspace.
- Customize the floating companion with a local PNG, GIF, or WebP image, choose its size, and control motion and status labels in Settings.
- Dictate locally with an installed Windows speech recognizer and hear replies through a local voice or Windows speech output.
- Click the microphone or start **Voice conversation** from task settings for continuous listening, spoken progress, and sentence-by-sentence replies when the provider streams text. Type in the same conversation at any time. Stable interim transcripts may be sent to the configured model for planning. Actions wait for the final utterance.
- Choose Groq, OpenAI, Anthropic, Gemini, an OpenAI-compatible endpoint, or a local model. New installations default to Groq Qwen 3.8 27B. Save several keys and Scold moves between them automatically. They are stored using Windows secure storage.
- Scold plans with the main model by default. In Settings, optionally choose fast, complex-task and vision models. Desktop completion is checked in a separate request against the current observation. Tool workflows check recorded results before accepting a final reply. See [Agent decisions and verification](agent-execution.md).
- Run longer adaptive workflows in resumable planning sessions. The model selects the next tool or desktop interaction based on the goal and observed results. Long tasks continue through saved checkpoints; desktop tasks save the goal, target display/window, progress, and pending directions locally. They can resume after an app restart. Voice redirects keep the original goal and task mode, carry forward saved observations and the action ledger, and inspect interrupted work before continuing.
- When an app is processing, Scold watches the selected screen locally and can capture a fresh preview as soon as a meaningful change is confirmed. Stop and redirect cancel the wait immediately.
- Scold can replan after a failed step or an unchanged desktop image. It limits recovery attempts and stops before repeating the same action on an unchanged screen. YouTube searches can retry a corrected query and playback is checked for advancing time.
- Animate Fluffy's companion differently while researching, reading, writing, waiting for a model, working, or paused; reduced-motion settings are respected.
- Automate Chrome or Edge through a dedicated browser profile: search the web or YouTube, inspect pages, click visible controls, type into safe fields, manage tabs, and control media.
- Keep browser tasks isolated in separate managed sessions. Scold's browser is visible while it works; turn on **Keep Scold’s browser hidden while it works** under More options to run it out of sight. A large Scold window moves to the corner when it opens something.
- Completed desktop tasks include expandable timing for capture, analysis and actions, excluding your review time.
- Ask Scold to find and play a named YouTube song. The configured model interprets the request and visible titles, including spelling variants, and can suggest one revised search. Scold reports whether playback was verified.
- Open installed desktop applications by name using known Windows paths or Start Menu shortcuts.
- Computer control can target an entire selected display or one app window. It supports pointer actions, typing, scrolling, keyboard shortcuts, and app switching (for example Alt+Tab), then captures a fresh preview for the next decision.
- Desktop previews gather Windows accessibility labels and control bounds alongside the screenshot. Labels may be partial when Windows responds slowly. Scold can use these labels to locate a search box or result, and falls back to screenshot coordinates when the app does not expose a usable label. Expand **Accessibility labels included with preview** to inspect the labels before sharing.
- For an app-window task, Scold uses a window's own controls where it can and otherwise brings the window to the front. Turn on **Only work in the background** to keep your own window in front; most modern apps do not allow that.
- Ask the agent to choose a local file or folder, read supported documents, open an app or web page, and work through a multi-step plan.
- Create editable documents, presentations, and spreadsheets in the conversation. Save them as Word, PDF, text, Markdown, PowerPoint, or Excel files as appropriate.
- Choose a working folder and ask the agent to create files there. It can also propose replacements for text, Markdown, CSV, and JSON files for your approval.
- Connect to an open Word, Excel, or PowerPoint file. Select the file and choose the task mode to control whether edits require review.
- Create a chart in an open Excel workbook from a selected range. Preview the source range and chart details; Scold checks that the source data has not changed before it applies the chart, then verifies the chart title and series.
- Create an Excel PivotTable from a bounded source range using one row field and up to four sum, count, average, minimum, or maximum values. Scold checks source headers, numeric values, and a blank reserved output area before applying and verifying it.
- Copy text to the Windows clipboard or use clipboard text as the starting point for a task.
- Choose Ask first, Act and report, or Plan only. The configured model makes a fresh decision for every request: answer in chat, use connected tools, or operate the Windows desktop. Act and report shares fresh previews of the selected target automatically for the task. Ask first offers preview review and optional task-scoped sharing. Scold can be stopped, redirected, paused for manual takeover, and resumed. Act and report asks only before sending, deleting or paying; you can turn off the send and delete questions under **Agent memory and tasks**, while payments always ask. Detected password, access-code, and secret-key fields are blocked. If a sensitive target cannot be identified or has changed, Scold pauses for you to handle it.
- Save local preferences and reusable skills, export or import skills as JSON, resume task checkpoints, and inspect bounded provider request measurements from **Agent memory and tasks**.
- Connect Codex, Claude Code, Cursor, or another MCP client to Scold's authenticated local stdio host. Submit and track tasks, cancel work, run saved workflows, search installed apps, and list open windows. Actions run in Scold's visible task runner and follow the selected task mode and target scope. See [MCP setup](mcp.md).
- Use Gmail, Google Calendar, Google Meet transcripts, Google Drive, Outlook, OneDrive, Teams, Slack, Notion and Dropbox from the connector panel. Google connectors can read data, create drafts, events and text files. Bring a service access token with the required permissions and use the connection test. Expired tokens need to be replaced.
- Monitor upcoming Teams, Zoom and Meet links from connected calendars. Choose which Google Calendar or Outlook calendars Scold checks, then select **Open meeting** during its join window to launch the link. To have Scold attend for you, select **Send Scold** instead. See [Meeting assistant](meeting-assistant.md).
- Look up a Google Meet space by meeting code, check whether a conference is active, and list participant metadata for an active conference. Scold also retrieves available conference records and transcript entries when your token has the required Meet scope. Transcript text is shown for review before it is shared with the configured model. Meet REST metadata does not provide live audio.
- Look up an accessible Teams meeting from its link and retrieve an available post-meeting transcript with Microsoft Graph `OnlineMeetings.Read` and `OnlineMeetingTranscript.Read.All` delegated permissions. Scold previews transcript text before sharing it with the model. This does not join the meeting or handle live audio.
- Start a new conversation from the sidebar and restore archived chats and unsent drafts from History. Settings → Local conversation data → Manage history clears conversations and chat archives. Spaces, drafts, activity, task checkpoints, model settings, API keys, and files are preserved.
- Run scheduled cloud tasks, use Gmail and Calendar connectors, and delegate coordinated read-only workers. Control cloud tasks from Google Sheets on a phone. Optional hosted browser workspaces retain their profiles and results.
- Optionally send bounded read-only browser jobs to an independently hosted cloud Chromium worker. This needs a separate Apps Script deployment and a Node host; Scold does not run that service for you.
- Packaged Windows builds can check GitHub releases and install updates from Settings. A copy from the Microsoft Store is updated by the Store.

## Quick start

Requirements for running from source

- Windows 10 or 11, Node.js 22 or newer, and npm
- .NET Framework with System.Speech to compile the local voice helper
- A configured model provider for natural-language planning. On-screen planning needs a model that accepts images.

From the project folder, run

~~~powershell
npm install
npm start
~~~

The first time it opens, Scold asks for your name and an AI key. It recognises Groq, Gemini, OpenAI and Anthropic keys, tests the key before saving it, and explains what is wrong if the service refuses it. Your name stays on this PC. For OpenRouter or a local model, choose **Use OpenRouter or a local model**. You can change all of this later in **Settings**. Existing installations retain their selected provider until changed. Keys are encrypted separately per provider on this PC; leaving the field blank keeps the existing key. A local OpenAI-compatible server can be used without a key when configured for it.

Pasted keys are saved automatically on this Windows account. Typed keys are saved when you leave the field or close Settings. Use **Save settings** to activate changes to the selected provider or model. Chat resets preserve the separate provider key files.

For a one-time reset of Scold's local chats, drafts, Spaces, activity, and task checkpoints, quit Scold and run `npm start -- --reset-local-data` from the project folder. Settings and provider keys are retained. The app creates a fresh, empty chat database when needed. Start normally afterward with `npm start`. The managed browser profile is separate and remains untouched.

The Groq Qwen adapter uses fast inference for routine planning and verification, with low reasoning for recovery. It validates plans before execution and makes one repair attempt for malformed output. Groq rate limits are surfaced promptly when the provider requests a longer wait. The model is a [Groq preview](https://console.groq.com/docs/model/qwen/qwen3.8-27b), and availability and limits depend on the account. Select Gemini or another configured provider in Settings if needed. An optional fallback provider can be configured in Settings for temporary provider failures.

The optional fast decision and vision verifier model names must be available through the selected provider. The vision verifier must accept images. A distinct faster model can reduce latency, but complex requests may need both the quick pass and the full planner. The quick pass has a 3.5 second deadline. Actual speed depends on the provider, workload and Windows response time. See [performance measurements](performance.md).

Open **Settings** and choose **Companion** to choose an image or restore the built-in cloud. Drag the handle beneath the cloud to move it. The app remembers its position and appearance on this PC.

Press the cloud, the microphone or **Ctrl+Shift+D** and say what you want. Scold starts by itself, often before you finish, without Enter or a button. Say “stop” or press **Esc twice** (or **Ctrl+Shift+Backspace**) to stop the current task, or say something new to change it. **Ctrl+Shift+Space** opens the chat and **Ctrl+K** starts a new one. If Scold could not hear you clearly and the request might send, delete or pay for something, it asks aloud and you answer yes or no.

For work in other apps, Scold uses the window of the app you name and opens the app if it is closed. If it cannot tell which window you mean, it asks. Allow **Let Scold use my whole screen** under **More options** to skip that on a PC with one display; pictures of the screen then go to your AI provider while a task runs. Sending, deleting and paying are still confirmed. During a spoken task in another app the window shrinks to a small bar.

The rail on the left holds the menu, new chat, history, connectors, memory and settings. Its four view buttons switch between **Mini**, **Standard**, **Side** (full height at the screen edge) and **Wide** (companion beside the chat). Scold opens in the view you used last. The animated companion in the window uses the same image and motion setting as the corner companion; change both in **Settings → Companion**.

To type by voice instead, choose **More options → More voice options → Type what I say instead**. The same menu can start listening when Scold opens.

Voice needs no setup. Scold uses your saved Groq key for speech recognition, or your Gemini key if there is no Groq key, and tells you the first time which service receives your microphone audio. Without either key it uses Windows recognition, which runs on this PC, needs an installed speech language and often gets free speech wrong. English, Urdu, Hindi and mixed speech are recognised automatically. Online recognition can consume API quota. To change the engine, microphone or language, or to keep audio on this PC, open **More options** and expand **More voice options**.

Two more engines are available and are new, so expect rough edges. **Whisper · on device server** uses a `whisper-server` that you run on this PC at `http://127.0.0.1:8178/v1/audio/transcriptions`. **OpenAI Live · natural conversation** listens while it speaks; it needs a saved OpenAI key, streams your microphone to OpenAI while it is on, and OpenAI bills that audio.

### Start while you are talking

Say “open Notepad and write a shopping list”. Notepad opens while you are still speaking, and the list is written once the sentence is complete.

Say “open Word, no, Excel, and make a budget” and Scold closes the Word window it just opened and opens Excel. “Never mind” at the end drops the request.

- **Only opening starts early.** An app, a Windows Settings page, a site such as YouTube or Gmail, or Scold’s browser for a web search can be closed again. Typing, sending, deleting, buying and everything else waits for the whole sentence.
- **The words must be complete.** Scold waits for the next step (“and write …”) or a short pause, and for a name that fits one app. “If”, “when”, “later”, “tomorrow” and “don’t” mean that nothing starts early.
- **It closes only its own window.** A window that was open before, or one with unsaved text marked by a star, stays open. If the app opened as a tab in a window you already had, that tab stays too.
- **It needs “Just do it”.** With “Ask me before each step” nothing starts early. Turn it off under **More voice options → Start while I am still talking**.
- **English only for now**, and only on Windows. Websites open in Scold’s own browser window. If that window is already open, it is left as it is until your sentence is complete. OpenAI Live does not use this.

With Gemini or Groq recognition, Scold also listens at your first short pause, and once during a long sentence, so an answer is ready sooner. This can use up to five extra speech requests a minute. A local Whisper server has no such limit.

Online recognition transcribes short speech segments after a pause. It can make mistakes with accents, names and mixed speech. Low-confidence transcripts may need correction before Scold acts. Stop voice or hide Scold to stop microphone capture. A network connection is required for Gemini and Groq transcription.

If the Windows recognizer stops unexpectedly, continuous voice tries to reconnect to the default microphone up to three times. The voice status shows each attempt. Unfinished speech is discarded during reconnection.

## Staying in control

- **Asks first.** Act and report runs on its own but stops before sending, deleting, paying, or closing a window you did not ask to close. Payments always ask. Scold never types passwords, card numbers or codes.
- **Listens while it works.** Type or say “pause”, “continue”, “undo that”, “skip this”, “let me do it” or a new direction at any time. See [Stepping in](general-windows.md#stepping-in).
- **Esc twice stops everything.** On Windows this works in any app while a task runs. Using the mouse or keyboard while Scold controls the foreground pauses it.
- **Scold Guard watches your back.** Turn it on in **Settings > Guard** and the cloud warns you before you send an email without the file you mentioned, sign in on a page pretending to be a well-known site, or open your bank while a remote-control app is running. It works on this PC without AI. See [Scold Guard](scold-guard.md).
- **Attends meetings for you.** Choose **Meeting**, paste a link and press **Join for me**. Scold never pretends to be you, never agrees to anything for you, and lists the questions that need your answer. You can answer them while the call goes on, or press **Catch me up**. See [Meeting assistant](meeting-assistant.md).
- **Tidies up when you ask.** “Tidy my desktop” sorts loose files into folders by what belongs together, and “put my files back” undoes it. “Free up space” finds leftovers, duplicates and large files on the whole PC and removes what you tick. Your own files go to the Recycle Bin. See [Tidying and freeing space](tidy-and-clean-up.md).
- **Stays in reach.** Minimize Scold and the cloud stays on your screen. Drag it anywhere, or click it to open the chat.
- **Report a bad answer.** Point at an answer and choose **Report**, or use **Settings > Help**.
- **Password managers stay private.** On Windows their windows are never listed, captured or clicked, and are painted black in a full-screen preview.
- **Terminal commands always ask.** Scold shows the command before running it in PowerShell, Command Prompt or another terminal, and refuses damaging ones.
- **Simple requests skip the model.** "Open Calculator", "go to example.com", "scroll down" and "what time is it" run at once.
- **Instant window commands.** With an app window selected, “click Save” or “type Ali into Name” runs without a model when exactly one visible control has that name. Follow-up commands within two minutes reuse the same window. Sending, deleting and paying still ask first.
- **Hands-free start.** Turn on **Only respond after “Hey Scold”** in task settings while voice conversation is running. Follow-ups within 20 seconds need no wake phrase, and “stop” always works. The microphone stays on, so with Gemini or Groq selected your speech is still sent there for transcription.
- **Several keys at once.** Paste as many keys as you like in **Settings > AI**. Scold sorts them by service and uses the next one when a key is used up or refused. With **Switch models and providers automatically** on, it can also move to another model or service. See [Several keys, automatic switching](#several-keys-automatic-switching).
- **Your choice of voice.** Under **Settings > Companion**, pick a Windows voice or one of six natural voices, set the speed and press **Listen**. The natural voices need a Gemini key: the reply text goes to Google, speech starts about two seconds later, and a daily limit applies. When it is used up, the Windows voice takes over.
- **A personality that talks back.** **Funny** adds jokes and **Sarcastic** teases you, both with follow-up questions. They never change what Scold does, and stay serious about problems and in anything written for other people.
- **Voice you can interrupt.** Talk over a reply to stop it, and answer yes or no when Scold asks. Choose Windows, a Whisper server on this PC, Gemini, Groq, or OpenAI Live.
- **Something wrong?** **Settings > Check my setup** lists what needs fixing.

Model results are in [the benchmarks](../benchmarks/README.md). Mac and Linux builds are previews: chat, files, connected services and browser tasks only.

## Try a task

Open Scold from the cloud icon or press **Ctrl+Shift+Space**. Type a request or start **Voice conversation** from the composer settings. Choose **Ask first**, **Act and report**, or **Plan only** in task settings.

Replace bracketed details with your own topic, app, text, or file. For desktop work, select the target app window or display first.

| Task | Example prompt |
| --- | --- |
| Research | Research [topic] using official sources and create a short briefing with links. |
| Browser | Search YouTube for [song] by [artist], play the best match, and verify playback. |
| Documents | Create a Word report about [topic] with a summary and action items. |
| Spreadsheets | Analyze the selected workbook, check missing values, and create a summary table. For a blank workbook, ask: “Make an Excel spreadsheet named Inventory with Item and Quantity columns.” |
| PivotTable | With an open workbook selected, create a PivotTable from `Sales!A1:C100` into a blank `Summary!G1:J102` area, using `Region` for rows and `Sales:sum` plus `Units:count` for values. |
| Quick artifact | Create an editable document titled North Meadow with a short introduction. |
| Office | Select an open Word file with **Office**, then replace [old text] with [new text]. |
| Desktop | Select an app window or display, then ask Scold to find [item] and report what it sees. |
| Voice | Start a task, say “stop,” then give a new direction or resume. |

### More task examples

<details open>
<summary><strong>🌍 Research and browser</strong></summary>

- “Research [topic] using official sources and make a short briefing with links.”
- “Find the latest official guidance about [topic] and link to the source.”
- “Compare [option A] and [option B]. Give me the main differences and cite your sources.”
- “Search the web for [question] and explain the answer in plain language.”
- “Open [URL] in the managed browser and summarize the page.”
- “Read this page and list its main points: [URL].”
- “Find [product] on [site] and compare it with [alternative].”
- “Search for [topic] on [site] and open the most relevant result.”
- “Find [song] by [artist] on YouTube, play the best match, and check that it started.”
- “Pause the video, then continue playback.”
- “Show me the tabs open in Scold’s managed browser.”
- “Open a new browser tab for [URL].”
- “Search for [phrase] on this page and tell me what comes after it.”
- “Compare [option A] with [option B] using independent research tasks.”

</details>

<details>
<summary><strong>📝 Documents, slides, and spreadsheets</strong></summary>

- “Create a Word report about [topic] with a summary and action items.”
- “Create an editable document titled North Meadow with a short introduction.”
- “Turn these notes into a clean report with headings: [paste notes].”
- “Make a five-slide presentation about [topic] with clear takeaways.”
- “Create a three-slide starter deck called [title].”
- “Make an Excel spreadsheet named Inventory with Item and Quantity columns.”
- “Make a spreadsheet with columns for [column names]. Leave the rows empty.”
- “Analyze the selected workbook, find missing values, and make a summary table.”
- “Sort the selected data by [column] and explain any unusual values.”
- “In the selected Word file, replace [old text] with [new text].”
- “Add this paragraph to the end of the selected Word document: [text].”
- “In the selected workbook, set Summary!B2 to 42.”
- “Put this formula in [cell]: [formula].”
- “Add a slide titled [title] with these points: [bullets].”
- “Save the selected Office document as [filename].”
- “Export this report as a PDF.”
- “Create a CSV checklist for [project] in the folder I selected.”

</details>

<details>
<summary><strong>🖥️ Windows apps and local files</strong></summary>

- “Open [installed app] on Windows.”
- “In the selected app, find [item] and tell me what it says.”
- “Select the full display, switch to [app], and locate [item].”
- “Switch to [app], open [section], and find [item].”
- “In the selected window, click the search box and search for [phrase].”
- “Find the second result for [query] and open it.”
- “Use the menus in [app] to open [section]. Tell me when you reach it.”
- “Scroll down until you see [label], then tell me what options are available.”
- “Switch to Notepad, type a short checklist for [task], and leave it open.”
- “Read [filename] in the selected folder and summarize it.”
- “Find [filename] in this folder and open it.”
- “Look through these selected files and tell me which mention [topic].”
- “Create a Markdown checklist for [project] in the selected folder.”
- “Make a text file called [name] with these notes: [notes].”
- “Read the clipboard and summarize the copied text.”
- “Copy this text to my clipboard: [text].”
- “Record the steps I demonstrate in [app] and save them as a reusable skill.”
- “Run my saved [skill name] workflow with [values].”
- “Pause so I can take over, then resume after I’m done.”
- “Stop this task and tell me what was completed.”

</details>

<details>
<summary><strong>🎙️ Voice, connectors, and cloud</strong></summary>

- Start **Voice conversation**, ask for a task, say “stop,” then give a new direction.
- “Find Gmail messages from [person] about [topic].”
- “Draft a reply to [person] saying [message]. Leave it for me to review.”
- “Find my upcoming calendar events about [topic].”
- “Create a calendar event called [title] for [date and time].”
- “Find the file named [filename] in my connected Drive.”
- “Search Slack for messages about [topic].”
- “Find the Teams channel called [channel] and look for [topic].”
- “After the cloud runner is configured, schedule this Google Workspace task every [interval].”
- “Start monitoring my connected calendar for upcoming Teams, Zoom, or Meet links.”
- “Check my calendar for my next Zoom call and open its link.”
- “Look for the Teams meeting in my calendar and open it when it is ready.”
- “Read the transcript for this Teams meeting and summarize the decisions and action items: [meeting link].”
- “Find the latest accessible Teams meeting transcript and list its follow-up tasks.”
- “Find the Meet link for [event title] and open it.”
- “Check whether Google Meet code [meeting code] is active and list the participants currently in the conference.”
- “Find the available transcript for Google Meet code [meeting code] and summarize its decisions and action items.”
- “Run my saved [skill name] workflow with [values].”
- “Choose **Plan only** and show me the steps for [task] without running them.”
- “When I say stop, stop the current task. Then wait for my next instruction.”

</details>

### More ways to work

- Use **Ask first** to review proposed steps or **Act and report** for eligible actions. Sensitive actions and external sharing can still require review.
- In Windows workflow recording, append demonstrations from up to four selected windows and choose a final completion indicator. Replay needs the corresponding windows open.
- Mark an editable Windows workflow step `"optional": true` to skip that control when it does not appear, or add a `repeat` group with a count from 1 to 10 for a bounded loop such as paging through results.
- Use **Agent memory and tasks** to inspect task checkpoints, edit memory, manage skills, configure connectors and enable proactive suggestions. [Memory and privacy](memory.md) explains scopes and retention.
- Choose a Space to keep project instructions and conversations together. Export or import reusable skills as JSON.
- Turn on the cursor overlay for visible action hints. Use **Take control** to pause desktop work, then return control to Scold for a fresh preview.
- Configure fast, complex-task and vision models in Settings when your provider supports them. If the fast model is blank, OpenAI, Anthropic and Gemini accounts use a quick model from the same provider for simple requests; enter your main model's name there to turn that off. The complex-task model also handles desktop steps that failed or that the main model was unsure about.
- Scold checks whether the result it expected appeared after each desktop step, and stops itself when it keeps returning to the same screen.
- Review screenshots before sharing. Desktop previews are capped at 1024 × 640 pixels and encoded as JPEG at quality 70. Smaller previews can reduce upload size, although provider quota accounting varies. Small text may be harder to read.

For setup, limitations and more examples, see [Workflows](workflows.md), [Workflow learning](workflow-learning.md), [Desktop execution](general-windows.md) and [Cloud tasks](cloud-agents.md).

For desktop work, select **Full desktop & app control** and choose the target. Review each preview before sharing it with the model. **Take control** pauses work so you can use the app; **Return control to Scold** resumes from a fresh preview. Office edits and file replacements require review. Cloud tasks require the separate setup described in [Cloud tasks](cloud-agents.md).

The [workflow guide](workflows.md) covers task modes, file selection, exports, voice, and recovery.
## Several keys, automatic switching

Open **Settings > AI** and paste one key or several at once. Scold recognises Groq, Gemini, Anthropic, OpenRouter and OpenAI project keys and files each under its service.

- **One service, several keys:** when a key reaches its limit or is refused, the same model continues with the next key.
- **Several services:** with **Switch models and providers automatically** on, the next model continues the same task. With Gemini or Groq as your service, **Make free limits last** is on: everyday requests start with Gemini 3.1 Flash-Lite, then Groq, then the larger Gemini models. Research, comparisons, long texts and steps after a problem start with Gemini 3.8 Flash. **Get the best answers first** starts with the model you chose every time, as do OpenAI, Anthropic and models you typed in yourself. Settings shows this order and which models are used up.
- **On by default:** switching turns on when you save a key, unless you turned it off or use a model on this PC. If you already had several keys, Scold offers it once on its first screen. Paid services may bill you, and your requests, screenshots and voice can go to each of them.
- **Small checks use a small model:** with switching on, Scold asks Gemini 3.1 Flash-Lite or Claude Haiku whether a step is risky and whether a task is finished. Plans and answers stay with the model you chose.
- **Fewer wasted requests:** a model that is used up for the day rests until its limit resets, even after a restart.
- **Voice too:** Groq and Gemini speech recognition use the next key in the same way.
- **Groq's limit per minute:** the free plan allows only a few thousand tokens a minute for each model, even while your daily limit is fine. Scold sizes each request to that limit, moves to Groq's second model, and then waits up to 25 seconds for the limit to refill. Long tasks run more smoothly with a Gemini key saved as well and switching on.
- **Test my keys** says which keys work and which are used up.

Keys from the same account usually share one limit, so a second key helps only when it has its own. While switching is on, requests, screenshots and voice can go to any service you saved a key for, and paid ones may bill you. Meeting notes stay with the service you confirmed. [More about keys](providers-and-keys.md).

## How Scold decides

1. **Plain commands run at once.** "What time is it?" or "open Notepad" needs no planning.
2. **The planner picks the way:** answer directly, use tools, or control a Windows app. It knows the local date and time and which services you connected.
3. **Local checks correct the plan.** A write waits for the read it depends on, placeholders never run, and a service that is not connected is explained.
4. **You are asked first** before anything is sent, deleted or paid for in Act and report.
5. **The result is checked.** Opening one app or page ends when Scold sees it. Other tasks get a separate check against the evidence, and Scold tries another way when something is missing.

[How Scold decides what to do](decisions.md) has the rules and a diagram.

## Providers and data

The included adapters support OpenAI, Anthropic, Google Gemini, Groq, OpenRouter and other OpenAI-compatible endpoints, plus local OpenAI-compatible servers such as Ollama. Choose **Groq** in Settings to save a Groq API key (stored separately and encrypted by Windows secure storage). Its default model is `qwen/qwen3.8-27b`, which supports text, images and tool use; model access and limits depend on your Groq account. Leave the key field blank to keep the saved key.

Conversation text is sent to the configured provider when planning. In Ask first mode, selected file or folder content is shown before it is sent. On-screen control can capture the chosen app window or entire display for local preview and sends fresh previews automatically in Act and report or after review in Ask first. Scold hides its own chat and corner companion during full-display capture/actions so they do not obstruct the target app. Windows speech recognition runs locally. If you select Groq speech recognition, microphone audio is sent to Groq. Conversations and archives are stored in the local `chats.sqlite` database. Existing chat history migrates from renderer storage on first launch. Editable artifacts remain local to the app.

The local connector reads text, Markdown, CSV, JSON, Word, text-based PDF, and Excel files up to 15 MB. Scanned PDFs need OCR outside the app. Browser automation reads pages from a dedicated Chrome or Edge profile and can interact with visible links, buttons and safe text fields. Page content is shown for local review before it is sent to the configured model. Passwords, payment details and one-time codes are not entered by browser automation. The optional cloud runner includes Google Drive and Calendar connectors. The Windows connector hub supports Outlook, OneDrive, Teams, Slack, Notion and Dropbox using user supplied account tokens.

Folder output supports new DOCX, PDF, TXT, Markdown, PPTX, and XLSX artifacts. Text, Markdown, CSV, and JSON files can be created or replaced after reviewing the proposed content. File replacement and clipboard sharing follow the selected task mode.

The Office connector uses locally running desktop Office applications. Choose an open file and review its text before sending it to a model. Word supports appending and replacing unique text, Excel supports updating cells, formulas, charts, and PivotTables from bounded ranges, and PowerPoint supports appending slides. Edits follow the selected task mode and stay in the open application until saved. See [Office workflows](workflows.md#work-with-open-office-files) for local commands and limits.

## Build for Windows

~~~powershell
npm run dist:win
~~~

The installer is written under the project’s dist folder. The build automatically verifies the installer, ASAR entry points, and native helper resources. Run `npm run verify:dist:win` to repeat that check. The build is unsigned unless a distributor supplies a signing setup. Native speech recognition depends on the languages and microphone available on the PC.

## Optional cloud runner

The cloud runner is a separately configured Google Apps Script project. It supports scheduled tasks, Gmail and Calendar actions, parallel workers, and mobile commands through a Google spreadsheet. Follow the [cloud setup and workflows](cloud-agents.md) guide to activate it.

Read-only cloud computer jobs need an additional independently hosted process. See [Cloud computer worker setup](cloud-agents.md#optional-cloud-computer-worker). The project includes source for the queue endpoint and worker, but no hosted service or Chromium runtime is included.

## General Windows tasks

Scold can discover installed apps, open selected files and carry a task across user-selected windows. See [General Windows task execution](general-windows.md) for the workflow and limits.

## Desktop preview quality and privacy

Window discovery uses small thumbnails. Scold captures the selected window at full size locally when supported, then prepares the preview at no more than 1024 × 640 pixels with JPEG quality 70. Full-display previews use the same limit. The image keeps its aspect ratio and Scold maps actions back to the selected window or display.

This reduces image size compared with the previous 1280 × 800, quality 88 preview path. Provider image accounting varies, so the change does not guarantee a particular quota saving. Small text and dense interfaces may be harder to read. Prefer a single app window and its accessibility labels when possible. Review the preview before sharing it with the configured provider.

## Setup and troubleshooting

| Situation | What to check |
| --- | --- |
| Scold does not answer | Open Settings, confirm the selected provider and model, and save its API key. A blank key field keeps the saved key. |
| The provider reports 429 | Wait for the provider's quota window or choose another configured provider. Repeated requests can consume more quota. |
| A model cannot see a window | Choose a vision-capable model, select the intended window and review the fresh preview. |
| Text in a preview looks small | Select the individual app window instead of the full display. Accessibility labels can help locate controls. |
| A background action pauses | Some apps do not expose supported native controls. Review the task and choose foreground control when appropriate. |
| Something is not working | Use **Settings > Check my setup**. It names what is missing and how to fix it. |
| Voice input is unavailable | Check Windows microphone permissions and installed speech recognition language. Win+H can enter text in the composer. |
| A connector fails | Check the service token, account permissions and expiry in the connector panel. Test the connection after updating it. |
| A task stops midway | Inspect the current app state before resuming. An interrupted action may have partially completed. |
| A Windows skill cannot replay | Open the recorded windows, choose matching targets and check whether the controls or final indicator changed. |
| Cloud work does not start | Confirm the separate Apps Script deployment and Google authorization. Windows actions still require the local PC. |

For a reproducible issue, follow [Support](../.github/SUPPORT.md). Remove API keys, connector tokens and private document content before posting logs or screenshots.

## Architecture at a glance

| Component | Role |
| --- | --- |
| Electron desktop | Floating companion, conversation, task controls and local settings |
| Planner and model adapters | Choose tools or desktop actions, validate plans and handle provider responses |
| Windows helpers | Speech recognition, accessibility, desktop input and Office operations |
| Managed browser | Dedicated browser sessions, page reading, navigation and media controls |
| Local storage | SQLite conversations, task checkpoints, skills and memory |
| Optional cloud runner | Separately deployed scheduled Google Workspace tasks and spreadsheet-based remote commands |

The [architecture guide](architecture.md) describes process boundaries and data flow. The [privacy guide](privacy.md) explains what stays local and what may be sent to a provider. Desktop control, cloud execution and meeting monitoring have different setup requirements.

## Product quality

Scold records task outcomes, checks decisions against prior actions, and can resume eligible read-only work. Run `npm run regression:tasks` for the offline decision checks. See the [product quality guide](product-quality.md) and [plugin SDK](plugin-sdk.md) for details.

## Development checks

~~~powershell
npm ci
npm test
npm run regression:tasks
~~~

These commands run local checks. Live model benchmarks are opt-in and can consume provider quota. Windows smoke tests may open disposable windows and require an interactive Windows session. See the [development guide](development.md) and [benchmark guide](comparison-benchmarks.md) before running them.

To verify the actual Windows installer on a clean temporary profile, build it and run the offline install smoke check.

~~~powershell
npm run dist:win
npm run smoke:installed-win -- --installer=dist/Scold-Setup.exe
~~~

This silently installs and uninstalls the package, checks first-run setup, stores a placeholder key locally, then checks that the key and a sample conversation survive restart. It never calls the AI provider. A failed run preserves temporary files in `work/` for debugging.
