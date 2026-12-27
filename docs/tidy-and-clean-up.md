# Tidying and freeing space

Ask in the chat or by voice. There is no separate button.

> These need a version newer than 0.4.4.

## Tidy the desktop

Say "tidy my desktop" or "sort my Downloads folder". You can add wishes, such as "keep my photos where they are".

1. Scold reads the names of the loose files and folders. Your model groups them by what belongs together, such as one trip, client or course. If it cannot, Scold sorts by file type and says so.
2. You see the plan. Untick anything that should stay, then press **Tidy**.
3. Scold moves the files and lines the desktop icons up.

Say "put my files back" or press **Put everything back** to undo the last tidy. This also works after a restart.

- Only names are sent to your model, never contents or your folder path.
- Nothing is deleted or replaced. A second file with the same name gets "(2)".
- Shortcuts stay on the desktop unless you ask to include them. Hidden files, and files open in another app, also stay.
- One tidy covers up to 300 items.

Icons only line up if Windows allows it. Turn on **View > Auto arrange icons** on the desktop for the neatest result.

## Free up space

Say "free up space on my PC". Scold looks through your fixed drives for up to about a minute and lists:

| Group | What happens when you remove it |
| --- | --- |
| Temporary files older than two days, browser caches, crash reports | Deleted. Programs make them again when needed |
| Recycle Bin | Emptied for good. Never ticked for you |
| Installers in Downloads or on the desktop older than two weeks | Moved to the Recycle Bin |
| Duplicate files of 1 MB or more with exactly the same contents | Copies move to the Recycle Bin; the oldest one stays |
| Files of 100 MB or more | Moved to the Recycle Bin |

You choose what goes. Files in the Recycle Bin still take up room until you empty it.

To remove something directly, name it: "delete the temp files", "empty the recycle bin" or "remove holiday-video.mp4". In **Act and report**, temporary files, browser caches and crash reports go at once when you ask for them by name. Everything else shows the list first.

- The list stays on this PC. File names are not sent to your model unless you type them.
- Scold skips Windows, installed programs, games, other people's accounts, mailboxes, databases and virtual disks. It also skips files that are only in the cloud.
- A file that changed after the scan is left alone. So is a copy whose original has gone.
- It does not uninstall programs or remove Windows Update files. Use **Windows Settings > System > Storage** for those.

## Files

| File | Role |
| --- | --- |
| `tidy-files.js` | Groups, moves and undoes |
| `free-space.js` | Finds and removes |
| `pc-care-service.js`, `pc-care-ui.js` | Connect both to the app and show the lists |
| `native/FluffyCare.cs` | Drives, the Recycle Bin and icon order on Windows |

`npm test` covers these with made-up folders. `node scripts/check-care.js` uses the real Recycle Bin on Windows.
