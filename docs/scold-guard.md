# Scold Guard

Scold Guard warns you before a mistake while you work by yourself. It is off until you turn on **Settings > Guard > Warn me before I make a mistake**. **Show an example** displays a sample warning.

| Warning | When it appears |
| --- | --- |
| **You forgot the file** | Your message mentions an attachment, none is attached, and the pointer reaches **Send**. Works with Gmail, Outlook, Yahoo, Proton and Zoho mail in a browser, and is built to work with the Outlook and Thunderbird apps. |
| **This may not be your bank** | A page with a password box has an address that imitates a known name, such as `paypa1.com` or `paypal.com.example.net`. |
| **Someone else may be able to see this** | A remote-control app such as AnyDesk or TeamViewer has a window open while you are on a bank or payment site. |

Choose **Got it** to hide a warning for 30 minutes, or **Stop this kind of warning** to turn that kind off. Turn it back on in the same settings.

## Limits

- It warns you. It does not block sending or signing in, and it cannot catch everything. Keep your antivirus.
- It checks a built-in list of well-known names. A fake page for another company, or one whose address contains no known name, is not noticed.
- Sending with **Ctrl+Enter** skips the attachment warning, because the pointer never reaches **Send**.
- A page that already lists a file next to your message can hide the attachment warning.
- Using your own remote-control app to reach another PC also triggers the money warning.
- It needs Windows and one of these browsers: Chrome, Edge, Firefox, Brave, Opera, Vivaldi, Arc or Chromium. Reading the address uses Windows accessibility, which can make a browser use slightly more memory.
- It pauses while Scold works on a task.

See [Privacy](privacy.md#scold-guard) for what is read.
