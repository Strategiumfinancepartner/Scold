# Publishing on the Microsoft Store

The package, icons, listing text and answers below are ready. Three things need the owner's own Partner Center account and cannot be done from this repository: reserving the name, filling in the forms, and pressing **Submit**.

## 1. Get the app's identity

1. Register at [Partner Center](https://partner.microsoft.com/dashboard) and create an **MSIX or PWA app**.
2. Reserve a name, for example "Fluffy Scold".
3. Open **Product management > Product identity** and note the three values below.

## 2. Build the package

On Windows, in PowerShell:

```powershell
$env:SCOLD_STORE_IDENTITY = "Package/Identity/Name value"
$env:SCOLD_STORE_PUBLISHER = "Package/Identity/Publisher value, starts with CN="
$env:SCOLD_STORE_PUBLISHER_NAME = "Publisher display name value"
npm ci
npm run dist:store
```

Upload `dist/store/Scold-Store.appx`. Do not sign it; packages for the Store are uploaded unsigned. These values are not secret, but they must match exactly.

Without the three values the script builds a test package that Partner Center refuses. The Windows checks build that test package on every push, install it, start it and remove it.

**Version.** The Store does not accept versions that start with 0, so 0.4.3 becomes 1.4.3 in the package. Each submission needs a higher version in `package.json`.

## 3. How the Store copy differs

- Updates come from the Store. Scold's own updater is off.
- Settings and keys are kept separately from a copy installed with `Scold-Setup.exe`. Use one of the two.
- MCP clients that start Scold's host from the installation folder may be blocked by Windows, because Store apps live in a protected folder. This has not been tested.

## 4. Listing text

**Short description**

> A friendly assistant that uses your Windows PC for you: apps, browser, files, email and meetings. Ask by voice or text.

**Description**

> Scold is a small cloud on your desktop. Tell it what you need and it does the work in your apps and browser while you watch.
>
> - Open apps, fill in forms and find information
> - Create and edit Word, Excel and PowerPoint files
> - Connect Gmail, Calendar, Drive, Outlook, Slack and more
> - Send it to a meeting: it says it is your AI assistant, takes notes and answers when asked
> - Scold Guard warns you about a forgotten attachment or a fake sign-in page
>
> Scold asks before it sends, deletes or pays. Press Esc twice to stop it at any time.
>
> Scold uses generative AI. Answers and actions can be wrong, so check important work. You need your own key from an AI service such as Google Gemini, Groq, OpenAI or Anthropic. That service may charge you, and it receives your requests and the content needed for them. You can report an AI answer from the chat or in Settings > Help.

**Search terms:** AI assistant, computer use, voice assistant, automation, meeting notes, productivity

**Category:** Productivity. **Price:** Free. **Privacy policy:** `https://github.com/realahmad07/Scold/blob/main/docs/privacy.md`. **Support:** `https://github.com/realahmad07/Scold/issues`

**Pictures:** at least one screenshot is required and four or more are recommended ([Microsoft's guide](https://learn.microsoft.com/en-us/windows/apps/publish/publish-your-app/msix/create-app-submission)). Ready to use, 1920 × 1080: [chat](store/1-chat.png), [views](store/2-task.png), [meeting](store/3-meeting.png), [Scold Guard](store/4-guard.png).

## 5. Answers for the forms

**Why does the app need `runFullTrust`?**

> Scold is a desktop app built with Electron. At the user's request it reads and operates other windows through Windows accessibility and input functions, works with open Office files and uses Windows speech. These functions need a full-trust desktop process. It does not ask for administrator rights.

**Does it use live generative AI?** Yes, for chat, planning and meeting answers. State this in the listing and in Partner Center. Users can report content inside the app.

**Does it collect personal information?** It sends the user's requests and needed content to the AI service the user chose, and has no server of its own. Answer yes and give the privacy policy.

**Age rating:** answer that it is a productivity tool with no violence, gambling or user-to-user sharing, that it can open the web, and that it shows AI-made text.

**Notes for certification**

> 1. Start Scold. A cloud appears in the corner. Click it to open the chat.
> 2. Choose "Try a demo without a key" to see it work without an account.
> 3. For real requests, paste an AI key in Settings > AI. A test key is supplied here: [add a key with a spending limit, and delete it after certification].
> 4. Try: "Open Calculator", then "Search the web for the capital of Peru".
> 5. Point at an answer and choose Report to report AI content.
> 6. Esc twice stops any task.

## 6. Things to check before submitting

- Read the current [Store Policies](https://learn.microsoft.com/en-us/windows/apps/publish/store-policies). They could not be opened from the build environment, so this guide relies on summaries of version 7.20, including its rules on generative AI.
- Run the Windows App Certification Kit on the finished package. It has not been run yet.
- Reviewers may look closely at an app that controls other apps. The answers above explain why it does.
- Test one full task on a normal Windows PC with the Store package installed.
