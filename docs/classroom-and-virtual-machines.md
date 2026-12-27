# Classroom assignments and virtual machines

Scold can read an assignment in Google Classroom, do the work with you in the right app, and leave a draft for you to check. When the work belongs in Linux, it can use a virtual machine on your PC.

## Google Classroom

1. Ask: “Open Google Classroom”. Scold's own browser opens. Sign in there yourself, once. Scold never types your password.
2. Ask for what you need:
   - “What is due this week in Classroom?”
   - “Do my Linux lab from Classroom in my Ubuntu machine.”
   - “Read my history assignment and draft an outline in Word.”
3. Read the draft and correct it.
4. Hand it in yourself, or ask Scold to. It **always asks you first**, even if you turned other questions off.

Google Classroom has no Windows app, so Scold uses the website. School accounts sometimes block sign-in in a new browser profile; your school's administrator decides that.

What Scold is told to do:

- Read the instructions, due date and points before it starts, and ask when several assignments fit.
- Use only results it really saw. It does not invent output, sources or experiences.
- If the instructions forbid AI help, say so and offer to explain the topic instead.

These are instructions to an AI model, so check the result. You are responsible for what you hand in and for your school's rules.

## Virtual machines

| Kind | Finds it | Starts it | Works inside it |
| --- | :---: | :---: | :---: |
| VirtualBox | Yes | Yes | Yes |
| Hyper-V | Yes, if Windows lets your account manage it | Yes | Yes |
| VMware | No, open it yourself | No | Yes, in its window |
| Linux in Windows (WSL) | Yes | Opens as an app | Yes, in its terminal |

Try “Which virtual machines do I have?” or “Start Ubuntu and make a folder called lab1”.

VirtualBox with Ubuntu is checked on a Windows build machine. Hyper-V, VMware and WSL use the same steps but have not been tried on a real PC yet.

Good to know:

- If the machine is already running, keep its window open, not minimized.
- The machine must already be installed. Scold does not create one, and it does not type the login password.
- Scold sees a machine only as a picture, so it is slower there than in a Windows app. A larger text size helps.
- It types with your Windows keyboard layout. Set the same layout in the machine.

## Commands

Commands in a virtual machine are treated like commands in a terminal:

- Scold shows each command and asks. You can allow one, or **all commands here for this task**. That choice ends with the task and covers only that machine window.
- Damaging commands are refused, such as `rm -r`, `sudo`, and downloading and running a script. Run those yourself.

In a machine with a desktop, pressing Enter in any app also asks, because Scold cannot tell a terminal from another app in the picture.
