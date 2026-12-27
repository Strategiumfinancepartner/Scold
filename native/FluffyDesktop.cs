using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Automation;
using System.Windows.Automation.Text;

public sealed class DesktopJob
{
    public string windowHandle { get; set; }
    public int width { get; set; }
    public int height { get; set; }
    public bool fullDesktop { get; set; }
    public bool backgroundControl { get; set; }
    public bool strictBackground { get; set; }
    public bool allowTerminal { get; set; }
    public bool reportProgress { get; set; }
    public bool reportActionProgress { get; set; }
    public string expect { get; set; }
    public int screenLeft { get; set; }
    public int screenTop { get; set; }
    public int screenWidth { get; set; }
    public int screenHeight { get; set; }
    public DesktopAction[] actions { get; set; }
}

public sealed class DesktopAction
{
    public string type { get; set; }
    public int? x { get; set; }
    public int? y { get; set; }
    public int? toX { get; set; }
    public int? toY { get; set; }
    public string text { get; set; }
    public string key { get; set; }
    public string direction { get; set; }
    public int elementId { get; set; }
    public string expectedName { get; set; }
    public int amount { get; set; }
}

public sealed class ElementHint
{
    public int id { get; set; }
    public string name { get; set; }
    public string role { get; set; }
    public bool enabled { get; set; }
    public bool strictBackgroundSupported { get; set; }
    public string automationId { get; set; }
    public string help { get; set; }
    public string state { get; set; }
    public string value { get; set; }
    public int x { get; set; }
    public int y { get; set; }
    public int width { get; set; }
    public int height { get; set; }
}

internal static class FluffyDesktop
{
    [StructLayout(LayoutKind.Sequential)] private struct Point { public int X, Y; }
    [StructLayout(LayoutKind.Sequential)] private struct Rect { public int Left, Top, Right, Bottom; }
    [StructLayout(LayoutKind.Sequential)] private struct GuiThreadInfo
    {
        public int size, flags;
        public IntPtr active, focus, capture, menuOwner, moveSize, caret;
        public Rect caretRect;
    }
    [StructLayout(LayoutKind.Sequential)] private struct MouseInput
    {
        public int dx, dy;
        public uint mouseData, flags, time;
        public UIntPtr extra;
    }
    [StructLayout(LayoutKind.Sequential)] private struct KeyInput
    {
        public ushort vk, scan;
        public uint flags, time;
        public UIntPtr extra;
    }
    [StructLayout(LayoutKind.Sequential)] private struct HardwareInput { public uint message; public ushort low, high; }
    [StructLayout(LayoutKind.Explicit)] private struct InputData
    {
        [FieldOffset(0)] public MouseInput mouse;
        [FieldOffset(0)] public KeyInput key;
        [FieldOffset(0)] public HardwareInput hardware;
    }
    [StructLayout(LayoutKind.Sequential)] private struct Input { public uint type; public InputData data; }

    [DllImport("user32.dll")] private static extern uint MapVirtualKey(uint code, uint type);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern short VkKeyScan(char ch);
    [DllImport("user32.dll")] private static extern bool IsWindow(IntPtr window);
    [DllImport("user32.dll")] private static extern IntPtr GetParent(IntPtr window);
    [DllImport("user32.dll")] private static extern int GetDlgCtrlID(IntPtr window);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetClassName(IntPtr window, StringBuilder name, int size);
    [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)] private static extern IntPtr SendMessageTimeout(
        IntPtr window, uint message, IntPtr wParam, string lParam, uint flags, uint timeout, out IntPtr result);
    [DllImport("user32.dll", SetLastError = true)] private static extern IntPtr SendMessageTimeout(
        IntPtr window, uint message, IntPtr wParam, IntPtr lParam, uint flags, uint timeout, out IntPtr result);
    [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")] private static extern bool IsWindowEnabled(IntPtr window);
    [DllImport("user32.dll")] private static extern bool IsIconic(IntPtr window);
    [DllImport("user32.dll")] private static extern bool SetForegroundWindow(IntPtr window);
    [DllImport("user32.dll", EntryPoint = "SendMessageTimeoutW", CharSet = CharSet.Unicode)] private static extern IntPtr ReadWindowText(IntPtr window, uint message, IntPtr size, StringBuilder text, uint flags, uint timeout, out IntPtr result);
    [DllImport("user32.dll")] private static extern bool IsZoomed(IntPtr window);
    [DllImport("user32.dll")] private static extern bool ShowWindowAsync(IntPtr window, int command);
    [DllImport("user32.dll")] private static extern bool SetWindowPos(IntPtr window, IntPtr after, int x, int y, int width, int height, uint flags);
    [DllImport("user32.dll")] private static extern bool PostMessage(IntPtr window, uint message, IntPtr wParam, IntPtr lParam);
    [StructLayout(LayoutKind.Sequential)] private struct MonitorInfo { public int size; public Rect monitor, work; public uint flags; }
    private delegate bool MonitorVisitor(IntPtr monitor, IntPtr dc, IntPtr area, IntPtr state);
    [DllImport("user32.dll")] private static extern IntPtr MonitorFromWindow(IntPtr window, uint flags);
    [DllImport("user32.dll")] private static extern bool GetMonitorInfo(IntPtr monitor, ref MonitorInfo info);
    [DllImport("user32.dll")] private static extern bool EnumDisplayMonitors(IntPtr dc, IntPtr clip, MonitorVisitor visitor, IntPtr state);
    [DllImport("user32.dll")] private static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr window, IntPtr processId);
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr window, out uint processId);
    [DllImport("user32.dll")] private static extern bool GetGUIThreadInfo(uint thread, ref GuiThreadInfo info);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetWindowText(IntPtr window, StringBuilder text, int size);
    [DllImport("user32.dll")] private static extern int GetWindowLong(IntPtr window, int index);
    [DllImport("user32.dll")] private static extern bool GetWindowDisplayAffinity(IntPtr window, out uint affinity);
    private delegate bool WindowVisitor(IntPtr window, IntPtr state);
    [DllImport("user32.dll")] private static extern bool EnumWindows(WindowVisitor visitor, IntPtr state);
    [DllImport("kernel32.dll")] private static extern IntPtr OpenProcess(uint access, bool inherit, uint process);
    [DllImport("kernel32.dll")] private static extern IntPtr GetCurrentProcess();
    [DllImport("kernel32.dll")] private static extern bool CloseHandle(IntPtr handle);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] private static extern bool QueryFullProcessImageName(IntPtr process, uint flags, StringBuilder path, ref int size);
    [DllImport("advapi32.dll")] private static extern bool OpenProcessToken(IntPtr process, uint access, out IntPtr token);
    [DllImport("advapi32.dll")] private static extern bool GetTokenInformation(IntPtr token, int kind, IntPtr buffer, int size, out int needed);
    [DllImport("advapi32.dll")] private static extern IntPtr GetSidSubAuthority(IntPtr sid, uint index);
    [DllImport("advapi32.dll")] private static extern IntPtr GetSidSubAuthorityCount(IntPtr sid);
    [DllImport("dwmapi.dll")] private static extern int DwmGetWindowAttribute(IntPtr window, int attribute, out int value, int size);
    [DllImport("kernel32.dll")] private static extern uint GetCurrentThreadId();
    [DllImport("user32.dll")] private static extern bool AttachThreadInput(uint from, uint to, bool attach);
    [DllImport("user32.dll")] private static extern bool BringWindowToTop(IntPtr window);
    [DllImport("user32.dll")] private static extern bool GetWindowRect(IntPtr window, out Rect rect);
    [DllImport("user32.dll")] private static extern IntPtr WindowFromPoint(Point point);
    [DllImport("user32.dll")] private static extern IntPtr GetAncestor(IntPtr window, uint flags);
    [DllImport("user32.dll")] private static extern IntPtr GetWindow(IntPtr window, uint command);
    [DllImport("user32.dll")] private static extern bool GetCursorPos(out Point point);
    [DllImport("user32.dll")] private static extern bool SetCursorPos(int x, int y);
    [DllImport("user32.dll")] private static extern bool PrintWindow(IntPtr window, IntPtr dc, uint flags);
    [DllImport("user32.dll", SetLastError = true)] private static extern uint SendInput(uint count, Input[] inputs, int size);
    [DllImport("user32.dll")] private static extern bool SetProcessDpiAwarenessContext(IntPtr context);
    [DllImport("dwmapi.dll")] private static extern int DwmGetWindowAttribute(IntPtr window, int attribute, out Rect rect, int size);

    private delegate void WinEvent(IntPtr hook, uint kind, IntPtr window, int item, int child, uint thread, uint time);
    [StructLayout(LayoutKind.Sequential)] private struct Message { public IntPtr window; public uint message; public IntPtr wParam, lParam; public uint time; public Point point; public uint extra; }
    [DllImport("user32.dll")] private static extern IntPtr SetWinEventHook(uint first, uint last, IntPtr module, WinEvent handler, uint process, uint thread, uint flags);
    [DllImport("user32.dll")] private static extern bool UnhookWinEvent(IntPtr hook);
    [DllImport("user32.dll")] private static extern int GetMessage(out Message message, IntPtr window, uint first, uint last);
    [DllImport("user32.dll")] private static extern IntPtr DispatchMessage(ref Message message);
    [DllImport("user32.dll")] private static extern bool PostThreadMessage(uint thread, uint message, IntPtr wParam, IntPtr lParam);
    [DllImport("user32.dll", SetLastError = true)] private static extern IntPtr OpenInputDesktop(uint flags, bool inherit, uint access);
    [DllImport("user32.dll")] private static extern bool CloseDesktop(IntPtr desktop);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern bool GetUserObjectInformation(IntPtr item, int index, StringBuilder text, int size, out int needed);

    private static IntPtr target;
    private static int width, height;
    private static bool fullDesktop;
    private static bool backgroundControl;
    private static bool strictBackground;
    private static bool allowTerminal;
    private static volatile bool cancelled;
    private static Rect desktopBounds;
    private static readonly object WorkflowRecordLock = new object();
    private static string LastWorkflowEvent = "";
    private static DateTime LastWorkflowEventAt = DateTime.MinValue;
    private static int WorkflowEventCount;
    private static bool WorkflowLimitReported;
    private static readonly HashSet<string> WorkflowClickRoles = new HashSet<string> { "Button", "MenuItem", "Hyperlink", "CheckBox", "RadioButton", "TabItem", "TreeItem", "ListItem", "ComboBox" };
    private static readonly Regex SensitiveWorkflowLabel = new Regex(@"\b(password|passcode|one.time|otp|credit[\W_]*card|card[\W_]*number|cvv|secret|private[\W_]*key|recovery[\W_]*code)", RegexOptions.IgnoreCase | RegexOptions.Compiled);
    private static void ResetWorkflowEventDebounce()
    {
        lock (WorkflowRecordLock) { LastWorkflowEvent = ""; LastWorkflowEventAt = DateTime.MinValue; }
    }
    private static void CheckCancelled()
    {
        if (cancelled) throw new OperationCanceledException("Desktop input cancelled.");
    }
    private static readonly Dictionary<string, ushort> Keys = new Dictionary<string, ushort> {
        { "ENTER", 13 }, { "TAB", 9 }, { "ESC", 27 }, { "BACKSPACE", 8 }, { "HOME", 36 }, { "END", 35 },
        { "PAGEUP", 33 }, { "PAGEDOWN", 34 }, { "ARROWLEFT", 37 }, { "ARROWUP", 38 }, { "ARROWRIGHT", 39 }, { "ARROWDOWN", 40 },
        { "A", 65 }, { "B", 66 }, { "C", 67 }, { "F", 70 }, { "H", 72 }, { "I", 73 },
        { "L", 76 }, { "N", 78 }, { "O", 79 }, { "P", 80 }, { "R", 82 }, { "S", 83 }, { "T", 84 }, { "U", 85 }, { "W", 87 },
        { "V", 86 }, { "Y", 89 }, { "Z", 90 }, { "1", 49 }, { "2", 50 }, { "3", 51 }, { "4", 52 }, { "5", 53 },
        { "6", 54 }, { "7", 55 }, { "8", 56 }, { "9", 57 }, { "0", 48 }, { "F4", 115 }, { "F5", 116 }, { "F6", 117 },
        { "SPACE", 32 }, { "INSERT", 45 }, { "DELETE", 46 }, { "WIN", 91 }, { "MENU", 93 }, { "PLUS", 187 }, { "MINUS", 189 }
    };

    private static bool BelongsToTarget(IntPtr window)
    {
        if (window == IntPtr.Zero) return false;
        IntPtr root = GetAncestor(window, 2);
        if (root == IntPtr.Zero) root = window;
        for (int i = 0; i < 12 && root != IntPtr.Zero; i++)
        {
            if (root == target) return true;
            root = GetWindow(root, 4);
        }
        return IsPopupOfTarget(RootOf(window));
    }
    // Menus and drop-down lists open in windows of their own that name no owner.
    private static readonly HashSet<string> PopupClasses = new HashSet<string> { "#32768", "ComboLBox", "Auto-Suggest Dropdown", "Xaml_WindowedPopupClass", "DropDown" };
    private static bool IsPopupOfTarget(IntPtr window)
    {
        if (window == IntPtr.Zero || target == IntPtr.Zero || ProcessOf(window) != ProcessOf(target)) return false;
        StringBuilder name = new StringBuilder(64);
        GetClassName(window, name, name.Capacity);
        return PopupClasses.Contains(name.ToString());
    }
    private static void Focus()
    {
        if (fullDesktop)
        {
            IntPtr foreground = GetForegroundWindow();
            if (foreground == IntPtr.Zero || !IsWindowVisible(foreground))
                throw new InvalidOperationException("Windows has no active desktop window. Return to the desktop and retry.");
            return;
        }
        if (!IsWindow(target) || !IsWindowVisible(target) || IsIconic(target))
            throw new InvalidOperationException("Restore and select the target window before trying again.");
        if (!BelongsToTarget(GetForegroundWindow()))
        {
            SetForegroundWindow(target);
            if (!BelongsToTarget(GetForegroundWindow()))
            {
                // Windows may decline the initial request from this helper
                // process. Temporarily share the foreground input queue while
                // bringing the explicitly selected window forward.
                uint currentThread = GetCurrentThreadId();
                uint foregroundThread = GetWindowThreadProcessId(GetForegroundWindow(), IntPtr.Zero);
                uint targetThread = GetWindowThreadProcessId(target, IntPtr.Zero);
                bool attachedForeground = false, attachedTarget = false;
                try
                {
                    if (foregroundThread != 0 && foregroundThread != currentThread)
                        attachedForeground = AttachThreadInput(currentThread, foregroundThread, true);
                    if (targetThread != 0 && targetThread != currentThread && targetThread != foregroundThread)
                        attachedTarget = AttachThreadInput(currentThread, targetThread, true);
                    BringWindowToTop(target);
                    SetForegroundWindow(target);
                }
                finally
                {
                    if (attachedTarget) AttachThreadInput(currentThread, targetThread, false);
                    if (attachedForeground) AttachThreadInput(currentThread, foregroundThread, false);
                }
            }
            // Return as soon as Windows grants foreground focus. Keep the same
            // upper bound for slower apps without charging every action 300 ms.
            for (int attempt = 0; attempt < 15 && !BelongsToTarget(GetForegroundWindow()); attempt++)
                Thread.Sleep(20);
        }
        if (!BelongsToTarget(GetForegroundWindow()))
            throw new InvalidOperationException("Click the selected app to bring it forward, then try again.");
    }
    private static Rect Bounds()
    {
        if (fullDesktop) return desktopBounds;
        Rect rect;
        try
        {
            if (DwmGetWindowAttribute(target, 9, out rect, Marshal.SizeOf(typeof(Rect))) == 0 &&
                rect.Right > rect.Left && rect.Bottom > rect.Top) return rect;
        }
        catch (DllNotFoundException) { }
        catch (EntryPointNotFoundException) { }
        if (!GetWindowRect(target, out rect) || rect.Right <= rect.Left || rect.Bottom <= rect.Top)
            throw new InvalidOperationException("The selected window has no usable bounds.");
        return rect;
    }
    private static Point Position(int? x, int? y)
    {
        if (!x.HasValue || !y.HasValue || x.Value < 0 || y.Value < 0 || x.Value >= width || y.Value >= height)
            throw new InvalidOperationException("A pointer position is outside the window preview.");
        Rect rect = Bounds();
        Point p = new Point {
            X = rect.Left + (int)Math.Floor((double)x.Value / width * (rect.Right - rect.Left)),
            Y = rect.Top + (int)Math.Floor((double)y.Value / height * (rect.Bottom - rect.Top))
        };
        return p;
    }
    private static void ValidateMove(Point point)
    {
        if (fullDesktop)
        {
            Rect rect = Bounds();
            if (point.X < rect.Left || point.X >= rect.Right || point.Y < rect.Top || point.Y >= rect.Bottom)
                throw new InvalidOperationException("The pointer position is outside the selected display.");
            RequireAllowed(WindowFromPoint(point), false);
        }
        else if (!BelongsToTarget(WindowFromPoint(point)))
            throw new InvalidOperationException("Another window covers that position. Move it aside and retry.");
    }
    private static void Move(Point point)
    {
        ValidateMove(point);
        if (!SetCursorPos(point.X, point.Y)) throw new InvalidOperationException("Windows could not move the pointer.");
    }
    private static void MoveAnimated(Point destination)
    {
        // Validate the actual action target, then glide the visible OS pointer
        // to it in short eased steps. Intermediate travel never clicks or types.
        ValidateMove(destination);
        Point start;
        if (!GetCursorPos(out start))
        {
            if (!SetCursorPos(destination.X, destination.Y)) throw new InvalidOperationException("Windows could not move the pointer.");
            return;
        }
        double dx = destination.X - start.X, dy = destination.Y - start.Y;
        double distance = Math.Sqrt(dx * dx + dy * dy);
        if (distance < 1) return;
        int steps = Math.Max(2, Math.Min(7, (int)Math.Ceiling(distance / 160.0)));
        for (int step = 1; step <= steps; step++)
        {
            CheckCancelled();
            double progress = (double)step / steps;
            double eased = 1 - Math.Pow(1 - progress, 3);
            int x = start.X + (int)Math.Round(dx * eased);
            int y = start.Y + (int)Math.Round(dy * eased);
            if (!SetCursorPos(x, y)) throw new InvalidOperationException("Windows could not move the pointer.");
            if (step < steps) Thread.Sleep(8);
        }
    }
    private static Input KeyEvent(ushort vk, ushort scan, uint flags)
    {
        Input item = new Input();
        item.type = 1;
        item.data.key.vk = vk;
        // Virtual machines read the key's hardware code, not only its Windows name.
        item.data.key.scan = scan == 0 && (flags & 4) == 0 ? (ushort)MapVirtualKey(vk, 0) : scan;
        item.data.key.flags = flags;
        return item;
    }
    private static Input MouseEvent(uint flags, uint data)
    {
        Input item = new Input();
        item.type = 0;
        item.data.mouse.flags = flags;
        item.data.mouse.mouseData = data;
        return item;
    }
    private static void Send(Input[] inputs)
    {
        if (SendInput((uint)inputs.Length, inputs, Marshal.SizeOf(typeof(Input))) != (uint)inputs.Length)
            throw new InvalidOperationException("Windows did not accept the input for this app.");
    }
    private static void Mouse(uint flags, uint data) { Send(new Input[] { MouseEvent(flags, data) }); }
    private static bool TryResolveKey(string key, out ushort vk)
    {
        if (Keys.TryGetValue(key, out vk)) return true;
        if (key.Length == 1 && ((key[0] >= 'A' && key[0] <= 'Z') || (key[0] >= '0' && key[0] <= '9')))
        { vk = (ushort)key[0]; return true; }
        int function;
        if (key.Length >= 2 && key[0] == 'F' && Int32.TryParse(key.Substring(1), out function) && function >= 1 && function <= 12)
        { vk = (ushort)(111 + function); return true; }
        vk = 0; return false;
    }
    private static void PressKey(string name)
    {
        string[] parts = (name ?? "").ToUpperInvariant().Split('+');
        ushort vk;
        if (parts.Length < 1 || parts.Length > 3 || !TryResolveKey(parts[parts.Length - 1], out vk))
            throw new InvalidOperationException("Unsupported key.");
        List<ushort> modifiers = new List<ushort>();
        for (int i = 0; i < parts.Length - 1; i++)
        {
            if (parts[i] == "CTRL") modifiers.Add(17);
            else if (parts[i] == "SHIFT") modifiers.Add(16);
            else if (parts[i] == "ALT") modifiers.Add(18);
            else if (parts[i] == "WIN") modifiers.Add(91);
            else throw new InvalidOperationException("Unsupported key modifier.");
        }
        List<Input> inputs = new List<Input>();
        foreach (ushort mod in modifiers) inputs.Add(KeyEvent(mod, 0, mod == 91 ? 1u : 0u));
        uint flags = vk >= 33 && vk <= 40 || vk == 45 || vk == 46 || vk == 91 || vk == 93 ? 1u : 0u;
        inputs.Add(KeyEvent(vk, 0, flags)); inputs.Add(KeyEvent(vk, 0, flags | 2u));
        for (int i = modifiers.Count - 1; i >= 0; i--) inputs.Add(KeyEvent(modifiers[i], 0, modifiers[i] == 91 ? 3u : 2u));
        Send(inputs.ToArray());
    }
    private static void TypeText(string text)
    {
        if (String.IsNullOrEmpty(text) || text.Length > 8000) throw new InvalidOperationException("Unsupported text length.");
        Focus();
        string kind;
        int style;
        IntPtr box = FocusedBox(out kind, out style);
        bool standard = Regex.IsMatch(kind, @"^(?:WindowsForms10\.)?(?:Edit|RichEdit\w*)(?:\.|$)", RegexOptions.IgnoreCase);
        if (standard && (style & 0x20) != 0) throw new InvalidOperationException("Scold will not type into a password field.");
        if (standard && text.Length > 60 && InsertText(box, style, text)) return;
        // Some apps lose or repeat letters when many arrive at once, so send one at a time.
        IntPtr window = GetForegroundWindow();
        bool machine = IsMachine(window);
        for (int i = 0; i < text.Length; i++)
        {
            CheckCancelled();
            char ch = text[i];
            if (ch == '\r' && i + 1 < text.Length && text[i + 1] == '\n') continue;
            // Typing must never continue in a window that came to the front meanwhile.
            IntPtr front = GetForegroundWindow();
            if (fullDesktop ? front != window : !BelongsToTarget(front))
                throw new InvalidOperationException("Another window came to the front while typing. Part of the text may have been entered.");
            if (ch == '\r' || ch == '\n' || ch == '\t')
            {
                ushort vk = (ushort)(ch == '\t' ? 9 : 13);
                Send(new Input[] { KeyEvent(vk, 0, 0), KeyEvent(vk, 0, 2) });
            }
            else if (machine) TypeMachineKey(ch);
            else if (Char.IsHighSurrogate(ch) && i + 1 < text.Length && Char.IsLowSurrogate(text[i + 1]))
            {
                char low = text[++i];
                Send(new Input[] { KeyEvent(0, ch, 4), KeyEvent(0, ch, 6), KeyEvent(0, low, 4), KeyEvent(0, low, 6) });
            }
            else Send(new Input[] { KeyEvent(0, ch, 4), KeyEvent(0, ch, 6) });
            Thread.Sleep(machine ? 30 : 15);
        }
    }
    // A virtual machine only understands real keys, so each letter is pressed as on this PC's keyboard.
    private static void TypeMachineKey(char ch)
    {
        short key = VkKeyScan(ch);
        if (key == -1) throw new InvalidOperationException("This keyboard has no key for \"" + ch + "\", so it cannot be typed into the virtual machine.");
        ushort vk = (ushort)(key & 0xFF);
        int shift = (key >> 8) & 0xFF;
        List<Input> keys = new List<Input>();
        bool altGr = (shift & 6) == 6;
        if ((shift & 1) != 0) keys.Add(KeyEvent(16, 0, 0));
        if (altGr) keys.Add(KeyEvent(0xA5, 0, 1));
        keys.Add(KeyEvent(vk, 0, 0)); keys.Add(KeyEvent(vk, 0, 2));
        if (altGr) keys.Add(KeyEvent(0xA5, 0, 3));
        if ((shift & 1) != 0) keys.Add(KeyEvent(16, 0, 2));
        Send(keys.ToArray());
    }
    private static IntPtr FocusedBox(out string kind, out int style)
    {
        kind = ""; style = 0;
        GuiThreadInfo info = new GuiThreadInfo();
        info.size = Marshal.SizeOf(typeof(GuiThreadInfo));
        if (!GetGUIThreadInfo(GetWindowThreadProcessId(GetForegroundWindow(), IntPtr.Zero), ref info) || info.focus == IntPtr.Zero) return IntPtr.Zero;
        StringBuilder name = new StringBuilder(128);
        GetClassName(info.focus, name, name.Capacity);
        kind = name.ToString(); style = GetWindowLong(info.focus, -16);
        return info.focus;
    }
    // Standard Windows text boxes accept a whole passage at the cursor in one message.
    // Returns false when the box did not take it, and keys are used instead.
    private static bool InsertText(IntPtr box, int style, string text)
    {
        bool multiline = (style & 0x4) != 0, readOnly = (style & 0x800) != 0;
        if (readOnly || text.IndexOf('\t') >= 0 || !multiline && text.IndexOfAny(new char[] { '\r', '\n' }) >= 0) return false;
        CheckCancelled();
        IntPtr before, after, selection, result;
        if (SendMessageTimeout(box, 0xE, IntPtr.Zero, IntPtr.Zero, 2, 2000, out before) == IntPtr.Zero ||
            SendMessageTimeout(box, 0xB0, IntPtr.Zero, IntPtr.Zero, 2, 2000, out selection) == IntPtr.Zero) return false;
        string lines = text.Replace("\r\n", "\n").Replace('\r', '\n').Replace("\n", "\r\n");
        if (SendMessageTimeout(box, 0xC2, new IntPtr(1), lines, 2, 5000, out result) == IntPtr.Zero ||
            SendMessageTimeout(box, 0xE, IntPtr.Zero, IntPtr.Zero, 2, 2000, out after) == IntPtr.Zero)
            throw new InvalidOperationException("The app did not confirm the text. Check it before trying again.");
        long range = selection.ToInt64();
        bool replaced = (range & 0xFFFF) != ((range >> 16) & 0xFFFF);
        return replaced || after != before;
    }

    // What kind of window this is, by its program rather than its title.
    private static readonly Regex PrivatePrograms = new Regex(@"^(?:1Password|Bitwarden|KeePass|KeePassXC|KeeWeb|Dashlane|LastPass|Proton ?Pass|NordPass|Enpass|RoboForm|Keeper ?Password ?Manager|CredentialUIBroker)$", RegexOptions.IgnoreCase);
    private static readonly Regex TerminalPrograms = new Regex(@"^(?:WindowsTerminal|OpenConsole|conhost|cmd|powershell|powershell_ise|pwsh|wsl|bash|mintty|alacritty|wezterm-gui|putty|kitty|hyper|tabby|warp|ConEmu(?:64)?)$", RegexOptions.IgnoreCase);
    // Commands typed in a virtual machine are reviewed as in a terminal.
    private static readonly Regex MachinePrograms = new Regex(@"^(?:VirtualBoxVM|vmconnect|vmware|vmplayer|vmware-view|qemu-system-\w+)$", RegexOptions.IgnoreCase);
    private static bool IsMachine(IntPtr window) { return MachinePrograms.IsMatch(ProgramOf(window)); }
    private static readonly Dictionary<uint, string> Programs = new Dictionary<uint, string>();
    private static uint ProcessOf(IntPtr window)
    {
        uint process = 0;
        if (window != IntPtr.Zero) GetWindowThreadProcessId(window, out process);
        return process;
    }
    private static string ProgramOf(IntPtr window)
    {
        uint process = ProcessOf(window);
        string name;
        if (Programs.TryGetValue(process, out name)) return name;
        name = "";
        IntPtr handle = process == 0 ? IntPtr.Zero : OpenProcess(0x1000, false, process);
        if (handle != IntPtr.Zero)
        {
            StringBuilder path = new StringBuilder(1024);
            int size = path.Capacity;
            if (QueryFullProcessImageName(handle, 0, path, ref size)) name = Path.GetFileNameWithoutExtension(path.ToString());
            CloseHandle(handle);
        }
        Programs[process] = name;
        return name;
    }
    private static IntPtr RootOf(IntPtr window)
    {
        IntPtr root = window == IntPtr.Zero ? IntPtr.Zero : GetAncestor(window, 2);
        return root == IntPtr.Zero ? window : root;
    }
    private static bool IsPrivate(IntPtr window)
    {
        string program = ProgramOf(window);
        if (PrivatePrograms.IsMatch(program)) return true;
        bool explorer = program.Equals("explorer", StringComparison.OrdinalIgnoreCase);
        // Store apps all run inside one Windows program, so their title says which app it is.
        if (!explorer && !program.Equals("ApplicationFrameHost", StringComparison.OrdinalIgnoreCase)) return false;
        StringBuilder title = new StringBuilder(128);
        GetWindowText(RootOf(window), title, title.Capacity);
        return explorer ? title.ToString() == "Credential Manager" :
            Regex.IsMatch(title.ToString(), @"\b(?:1Password|Bitwarden|KeePass(?:XC)?|LastPass|Dashlane|Proton Pass|NordPass|Keeper|Enpass)\b", RegexOptions.IgnoreCase);
    }
    private static bool IsTerminal(IntPtr window)
    {
        StringBuilder name = new StringBuilder(64);
        GetClassName(RootOf(window), name, name.Capacity);
        // The Run box (Windows+R) starts programs and commands too.
        if (name.ToString() == "#32770" && ProgramOf(window).Equals("explorer", StringComparison.OrdinalIgnoreCase)) return true;
        return name.ToString() == "ConsoleWindowClass" || IsMachine(window) || TerminalPrograms.IsMatch(ProgramOf(window));
    }
    // Windows integrity level: 0x2000 for normal apps, 0x3000 for administrator. -1 when it may not be read.
    private static int LevelOf(IntPtr process)
    {
        IntPtr token;
        if (!OpenProcessToken(process, 8, out token)) return -1;
        int size;
        GetTokenInformation(token, 25, IntPtr.Zero, 0, out size);
        IntPtr buffer = Marshal.AllocHGlobal(Math.Max(size, 16));
        try
        {
            if (!GetTokenInformation(token, 25, buffer, size, out size)) return -1;
            IntPtr sid = Marshal.ReadIntPtr(buffer);
            return Marshal.ReadInt32(GetSidSubAuthority(sid, (uint)(Marshal.ReadByte(GetSidSubAuthorityCount(sid)) - 1)));
        }
        finally { Marshal.FreeHGlobal(buffer); CloseHandle(token); }
    }
    private static bool IsProtected(IntPtr window)
    {
        uint process = ProcessOf(window);
        if (process == 0) return false;
        int own = LevelOf(GetCurrentProcess());
        if (own >= 0x3000) return false;
        IntPtr handle = OpenProcess(0x1000, false, process);
        if (handle == IntPtr.Zero) return true;
        try { int level = LevelOf(handle); return level < 0 || level > own; }
        finally { CloseHandle(handle); }
    }
    private static void RequireAllowed(IntPtr window, bool typing)
    {
        if (window == IntPtr.Zero) return;
        if (IsPrivate(window)) throw new InvalidOperationException("Scold does not work in password managers. Use it yourself, then continue.");
        if (IsProtected(window)) throw new InvalidOperationException("This app runs as administrator, so Windows blocks Scold there. Open it normally or do this step yourself.");
        if (typing && !allowTerminal && IsTerminal(window))
            throw new InvalidOperationException("A terminal is in front, so this needs a fresh preview and your review before anything is typed.");
    }
    private static string Json(bool value) { return value ? "true" : "false"; }
    // Windows shows permission prompts and the lock screen on a desktop of their own, which no app can see or use.
    private static bool IsSecureDesktop()
    {
        IntPtr desktop = OpenInputDesktop(0, false, 1);
        if (desktop == IntPtr.Zero) return Marshal.GetLastWin32Error() == 5;
        try
        {
            StringBuilder name = new StringBuilder(64);
            int needed;
            return GetUserObjectInformation(desktop, 2, name, name.Capacity * 2, out needed) && name.ToString().Equals("Winlogon", StringComparison.OrdinalIgnoreCase);
        }
        finally { CloseDesktop(desktop); }
    }
    // What the app is built with decides how much its controls tell.
    private static string FrameworkOf(IntPtr window)
    {
        try
        {
            AutomationElement element = AutomationElement.FromHandle(window);
            string name = element == null ? "" : element.Current.FrameworkId ?? "";
            if (Regex.IsMatch(name, "^(?:Chrome|XAML|WPF|WinForm|Gecko|InternetExplorer|DirectUI)$")) return name;
        }
        catch (Exception) { }
        StringBuilder kind = new StringBuilder(128);
        GetClassName(window, kind, kind.Capacity);
        string text = kind.ToString();
        return text.StartsWith("Chrome_") ? "Chrome" : text.StartsWith("HwndWrapper[") ? "WPF" : text.StartsWith("WindowsForms") ? "WinForm" : text.StartsWith("Mozilla") ? "Gecko" :
            text == "WinUIDesktopWin32WindowClass" || text == "ApplicationFrameWindow" ? "XAML" : "Win32";
    }
    // Reports the chosen window (or the one in front) and where password managers show on a display.
    private static void InspectWindows(IntPtr window, Rect display)
    {
        if (window == IntPtr.Zero) window = GetForegroundWindow();
        List<string> areas = new List<string>();
        Rectangle screen = Rectangle.FromLTRB(display.Left, display.Top, display.Right, display.Bottom);
        if (screen.Width > 0 && screen.Height > 0)
        {
            List<IntPtr> windows = new List<IntPtr>();
            if (!EnumWindows(delegate(IntPtr item, IntPtr state) { windows.Add(item); return true; }, IntPtr.Zero))
                throw new InvalidOperationException("Windows could not list the open windows.");
            using (Region covered = new Region())
            using (System.Drawing.Drawing2D.Matrix identity = new System.Drawing.Drawing2D.Matrix())
            {
                covered.MakeEmpty();
                // Front to back, so only the parts that really show are reported.
                foreach (IntPtr item in windows)
                {
                    int cloaked = 0;
                    if (!IsWindowVisible(item) || IsIconic(item)) continue;
                    if (DwmGetWindowAttribute(item, 14, out cloaked, 4) == 0 && cloaked != 0) continue;
                    Rect rect;
                    if (DwmGetWindowAttribute(item, 9, out rect, Marshal.SizeOf(typeof(Rect))) != 0 && !GetWindowRect(item, out rect)) continue;
                    Rectangle bounds = Rectangle.FromLTRB(rect.Left, rect.Top, Math.Max(rect.Left, rect.Right), Math.Max(rect.Top, rect.Bottom));
                    if (IsPrivate(item))
                    {
                        using (Region visible = new Region(bounds))
                        {
                            visible.Intersect(screen); visible.Exclude(covered);
                            foreach (RectangleF part in visible.GetRegionScans(identity))
                                areas.Add("{\"x\":" + (int)part.X + ",\"y\":" + (int)part.Y + ",\"width\":" + (int)Math.Ceiling(part.Width) + ",\"height\":" + (int)Math.Ceiling(part.Height) + "}");
                        }
                        continue;
                    }
                    uint affinity;
                    bool seeThrough = (GetWindowLong(item, -20) & 0x80020) != 0 || GetWindowDisplayAffinity(item, out affinity) && affinity != 0;
                    // Rounded corners and shadows show what is behind, so count only the inside.
                    bounds.Inflate(-10, -10);
                    if (!seeThrough && bounds.Width > 0 && bounds.Height > 0) covered.Union(bounds);
                }
            }
        }
        string program = ProgramOf(window);
        Console.WriteLine("{\"secure\":" + Json(IsSecureDesktop()) + ",\"framework\":\"" + FrameworkOf(window) + "\",\"program\":" + new JavaScriptSerializer().Serialize(program) + ",\"private\":" + Json(IsPrivate(window)) + ",\"admin\":" + Json(IsProtected(window)) +
            ",\"terminal\":" + Json(IsTerminal(window)) + ",\"machine\":" + Json(IsMachine(window)) + ",\"files\":" + Json(ProgramOf(window).Equals("explorer", StringComparison.OrdinalIgnoreCase)) + ",\"areas\":[" + String.Join(",", areas.ToArray()) + "]}");
    }
    // How the last step was done (control, pointer or keys) and whether the app showed the result.
    private static string method = "", outcome = "";
    private static void Run(DesktopAction action)
    {
        CheckCancelled();
        if (action.type == "key" || action.type == "type") method = "keys";
        else if (!action.type.StartsWith("uia_")) method = "pointer";
        else method = "control";
        if (strictBackground && (action.type == "uia_click" || action.type == "uia_type")) { RunBackgroundAccessible(action); return; }
        if (strictBackground && action.type != "uia_click" && action.type != "uia_type")
            throw new InvalidOperationException("This action needs foreground input. Turn off strict background control to continue.");
        if (action.type == "uia_select_text") { Focus(); RequireAllowed(GetForegroundWindow(), false); SelectAccessibleText(action); return; }
        if (action.type == "uia_scroll") { Focus(); RequireAllowed(GetForegroundWindow(), false); ScrollAccessible(action); return; }
        if (backgroundControl && action.type == "uia_click") { InvokeAccessible(action); return; }
        if (backgroundControl && action.type == "uia_type") { SetAccessibleValue(action); return; }
        Focus();
        if (action.type == "key" || action.type == "type" || action.type.StartsWith("uia_"))
            RequireAllowed(GetForegroundWindow(), action.type == "key" || action.type == "type" || action.type == "uia_type");
        if (action.type == "uia_click") { InvokeAccessible(action); return; }
        if (action.type == "uia_type") { SetAccessibleValue(action); return; }
        if (action.type == "click" || action.type == "double_click" || action.type == "right_click")
        {
            MoveAnimated(Position(action.x, action.y));
            uint down = action.type == "right_click" ? 8u : 2u;
            uint up = action.type == "right_click" ? 16u : 4u;
            int count = action.type == "double_click" ? 2 : 1;
            for (int i = 0; i < count; i++)
            {
                CheckCancelled();
                Mouse(down, 0);
                try { Thread.Sleep(35); }
                finally { Mouse(up, 0); }
                if (i + 1 < count) Thread.Sleep(45);
            }
        }
        else if (action.type == "drag")
        {
            Point start = Position(action.x, action.y), end = Position(action.toX, action.toY);
            MoveAnimated(start); Mouse(2, 0);
            try
            {
                for (int i = 1; i <= 8; i++)
                {
                    CheckCancelled();
                    Move(new Point { X = start.X + (end.X - start.X) * i / 8, Y = start.Y + (end.Y - start.Y) * i / 8 });
                    if (i < 8) Thread.Sleep(10);
                }
            }
            finally { Mouse(4, 0); }
        }
        else if (action.type == "type") TypeText(action.text);
        else if (action.type == "key")
        {
            // Activation keys can bypass the exact-control review used for clicks.
            if (action.key == "ENTER")
            {
                AutomationElement focused = AutomationElement.FocusedElement;
                string name = focused == null ? "" : (focused.Current.Name ?? "");
                if (Regex.IsMatch(name, @"\b(send|submit|purchase|buy|checkout|pay|payment|transfer|delete|remove|publish|post|book|booking|share|grant access|revoke access|invite|change password|security setting|permission change|confirm order)\b", RegexOptions.IgnoreCase))
                    throw new InvalidOperationException("This focused control requires exact-action review. Use its named accessibility control for activation.");
            }
            PressKey(action.key);
        }
        else if (action.type == "scroll")
        {
            if (action.amount < 1 || action.amount > 4) throw new InvalidOperationException("Unsupported scroll amount.");
            MoveAnimated(Position(action.x ?? width / 2, action.y ?? height / 2));
            bool horizontal = action.direction == "left" || action.direction == "right";
            if (!horizontal && action.direction != "up" && action.direction != "down") throw new InvalidOperationException("Unsupported scroll direction.");
            int delta = 120 * action.amount * ((action.direction == "down" || action.direction == "left") ? -1 : 1);
            Mouse(horizontal ? 0x1000u : 0x0800u, unchecked((uint)delta));
        }
        else throw new InvalidOperationException("Unsupported action.");
        // The next screenshot or action batch naturally gives the app time to
        // react. Keep a short settle window without adding 180 ms per action.
        Thread.Sleep(40);
    }
    // Listing and finding walk the tree in the same order, so both use these limits.
    private const int MaxVisited = 900, MaxLabels = 120, MaxWaiting = 1200;
    // Many apps forget to name their fields. The label beside it, its hint or its own id still says what it is.
    private static string NameOf(AutomationElement element, AutomationElement.AutomationElementInformation info)
    {
        string name = (info.Name ?? String.Empty).Trim();
        if (name.Length > 0 || info.IsPassword) return name;
        ControlType kind = info.ControlType;
        if (kind != ControlType.Edit && kind != ControlType.ComboBox && kind != ControlType.CheckBox && kind != ControlType.RadioButton &&
            kind != ControlType.Slider && kind != ControlType.Spinner && kind != ControlType.Button) return "";
        try
        {
            AutomationElement label = element.GetCurrentPropertyValue(AutomationElement.LabeledByProperty) as AutomationElement;
            if (label != null) name = (label.Current.Name ?? "").Trim();
        }
        catch (ElementNotAvailableException) { }
        if (name.Length == 0) name = (info.HelpText ?? "").Trim();
        if (name.Length == 0) name = Regex.Replace(info.AutomationId ?? "", @"^\d+$", "").Trim();
        return name.Length > 0 ? name : "Unnamed " + kind.ProgrammaticName.Replace("ControlType.", "");
    }
    // A greyed-out Next button says that something is still missing, so it is listed too. Behind an open
    // question the whole window is switched off, and then only the question counts.
    private static readonly HashSet<ControlType> TellingWhenOff = new HashSet<ControlType> { ControlType.Button, ControlType.MenuItem, ControlType.Edit, ControlType.CheckBox,
        ControlType.RadioButton, ControlType.ComboBox, ControlType.TabItem, ControlType.Slider };
    private static bool Listed(AutomationElement.AutomationElementInformation info, bool windowInUse)
    {
        return info.IsEnabled || windowInUse && TellingWhenOff.Contains(info.ControlType);
    }
    private static void RequireSwitchedOn(AutomationElement element)
    {
        if (!element.Current.IsEnabled) throw new InvalidOperationException("The control is switched off right now, so nothing was pressed.");
    }
    private static AutomationElement FindAccessible(DesktopAction action)
    {
        IntPtr place = fullDesktop ? GetForegroundWindow() : target;
        bool windowInUse = IsWindowEnabled(place);
        AutomationElement root = AutomationElement.FromHandle(place);
        if (root == null) throw new InvalidOperationException("The selected app has no accessibility tree.");
        CacheRequest cache = new CacheRequest();
        cache.TreeScope = TreeScope.Element;
        cache.Add(AutomationElement.NameProperty); cache.Add(AutomationElement.BoundingRectangleProperty);
        cache.Add(AutomationElement.IsOffscreenProperty); cache.Add(AutomationElement.IsPasswordProperty);
        cache.Add(AutomationElement.ControlTypeProperty); cache.Add(AutomationElement.AutomationIdProperty);
        cache.Add(AutomationElement.IsEnabledProperty); cache.Add(AutomationElement.IsKeyboardFocusableProperty);
        cache.Add(AutomationElement.HelpTextProperty);
        Queue<AutomationElement> pending = new Queue<AutomationElement>();
        pending.Enqueue(root.GetUpdatedCache(cache));
        TreeWalker walker = TreeWalker.ControlViewWalker;
        int found = 0;
        List<AutomationElement> sameName = new List<AutomationElement>();
        string problem = "The accessible control is no longer available.";
        for (int visited = 0; pending.Count > 0 && visited < MaxVisited; visited++)
        {
            AutomationElement element = pending.Dequeue();
            try
            {
                var info = element.Cached;
                Rect bounds = Bounds();
                string name = NameOf(element, info);
                if (!info.IsOffscreen && !info.IsPassword && Listed(info, windowInUse) && !info.BoundingRectangle.IsEmpty &&
                    info.BoundingRectangle.Left >= bounds.Left && info.BoundingRectangle.Top >= bounds.Top &&
                    info.BoundingRectangle.Right <= bounds.Right && info.BoundingRectangle.Bottom <= bounds.Bottom &&
                    name.Length > 0)
                {
                    string observedName = name.Length > 160 ? name.Substring(0, 160) : name;
                    if (String.Equals(observedName, action.expectedName, StringComparison.Ordinal))
                    {
                        bool near = IsNearPreview(info.BoundingRectangle, bounds, action);
                        if (found == action.elementId && near) return element;
                        if (near) sameName.Add(element);
                        else problem = "The accessible control moved after the preview. Capture it again.";
                    }
                    else if (found == action.elementId) problem = "The accessible control changed after the preview. Capture it again.";
                    found++;
                }
                AutomationElement child = walker.GetFirstChild(element, cache);
                for (int count = 0; child != null && count < 100 && pending.Count < MaxWaiting; count++)
                { pending.Enqueue(child); child = walker.GetNextSibling(child, cache); }
            }
            catch (ElementNotAvailableException) { }
        }
        // Something else appeared or went away, so the numbers shifted. The one control
        // with this exact name that is still in the same place is the one that was meant.
        if (sameName.Count == 1 && action.x.HasValue && action.y.HasValue) return sameName[0];
        throw new InvalidOperationException(sameName.Count > 1 ? "Several controls have this name. Capture the app again." : problem);
    }
    private static bool IsNearPreview(System.Windows.Rect place, Rect bounds, DesktopAction action)
    {
        if (!action.x.HasValue || !action.y.HasValue) return true;
        double centerX = (place.Left + place.Right) / 2.0, centerY = (place.Top + place.Bottom) / 2.0;
        int imageX = (int)Math.Round((centerX - bounds.Left) * width / Math.Max(1.0, bounds.Right - bounds.Left));
        int imageY = (int)Math.Round((centerY - bounds.Top) * height / Math.Max(1.0, bounds.Bottom - bounds.Top));
        return Math.Abs(imageX - action.x.Value) <= Math.Max(100, width / 5) && Math.Abs(imageY - action.y.Value) <= Math.Max(100, height / 5);
    }
    private static Point AccessiblePreviewPoint(AutomationElement element)
    {
        System.Windows.Rect elementBounds = element.Current.BoundingRectangle;
        Rect frame = Bounds();
        if (elementBounds.IsEmpty || elementBounds.Left < frame.Left || elementBounds.Top < frame.Top ||
            elementBounds.Right > frame.Right || elementBounds.Bottom > frame.Bottom)
            throw new InvalidOperationException("The accessible control is outside the selected window. Capture it again.");
        double centerX = (elementBounds.Left + elementBounds.Right) / 2.0;
        double centerY = (elementBounds.Top + elementBounds.Bottom) / 2.0;
        int x = (int)Math.Round((centerX - frame.Left) * width / Math.Max(1.0, frame.Right - frame.Left));
        int y = (int)Math.Round((centerY - frame.Top) * height / Math.Max(1.0, frame.Bottom - frame.Top));
        return new Point { X = Math.Max(0, Math.Min(width - 1, x)), Y = Math.Max(0, Math.Min(height - 1, y)) };
    }
    // Standard native edit and button controls can accept window messages without
    // activating the app. Other UI Automation providers may activate on Invoke
    // or SetValue, so strict mode stops when no supported native control exists.
    private static bool SupportsStrictBackground(AutomationElement.AutomationElementInformation info)
    {
        if (info.ControlType != ControlType.Edit && info.ControlType != ControlType.Button &&
            info.ControlType != ControlType.CheckBox && info.ControlType != ControlType.RadioButton) return false;
        if (info.NativeWindowHandle == 0) return false;
        IntPtr control = new IntPtr(info.NativeWindowHandle);
        StringBuilder className = new StringBuilder(256);
        GetClassName(control, className, className.Capacity);
        string name = className.ToString().ToLowerInvariant();
        if (info.ControlType == ControlType.Edit) return name == "edit" || name.StartsWith("windowsforms10.edit.");
        if (info.ControlType == ControlType.Button || info.ControlType == ControlType.CheckBox || info.ControlType == ControlType.RadioButton)
            return (name == "button" || name.StartsWith("windowsforms10.button.")) && GetParent(control) != IntPtr.Zero && GetDlgCtrlID(control) != 0;
        return false;
    }
    private static void RunBackgroundAccessible(DesktopAction action)
    {
        AutomationElement element = FindAccessible(action);
        int raw = element.Current.NativeWindowHandle;
        if (raw == 0) throw new InvalidOperationException("This control has no background window handle. Turn off strict background control to continue.");
        IntPtr control = new IntPtr(raw);
        if (!IsWindow(control) || !BelongsToTarget(control))
            throw new InvalidOperationException("The background control no longer belongs to the selected app.");
        StringBuilder className = new StringBuilder(256);
        GetClassName(control, className, className.Capacity);
        string name = className.ToString().ToLowerInvariant();
        IntPtr result, sent;
        if (action.type == "uia_type" && element.Current.ControlType == ControlType.Edit &&
            (name == "edit" || name.StartsWith("windowsforms10.edit.")))
        {
            sent = SendMessageTimeout(control, 0x000C, IntPtr.Zero, action.text, 2, 1000, out result);
        }
        else if (action.type == "uia_click" && (name == "button" || name.StartsWith("windowsforms10.button.")) &&
            (element.Current.ControlType == ControlType.Button || element.Current.ControlType == ControlType.CheckBox ||
             element.Current.ControlType == ControlType.RadioButton))
        {
            IntPtr parent = GetParent(control);
            int id = GetDlgCtrlID(control);
            if (parent == IntPtr.Zero || id == 0) throw new InvalidOperationException("The background button has no usable parent.");
            sent = SendMessageTimeout(control, 0x00F5, IntPtr.Zero, IntPtr.Zero, 2, 1000, out result);
        }
        else throw new InvalidOperationException("This control does not support strict background input. Turn off strict background control to continue.");
        if (sent == IntPtr.Zero) throw new InvalidOperationException("The background control did not respond. Inspect its current state.");
    }

    private static void InvokeAccessible(DesktopAction action)
    {
        AutomationElement element = FindAccessible(action);
        RequireSwitchedOn(element);
        object pattern;
        if (element.TryGetCurrentPattern(InvokePattern.Pattern, out pattern))
        {
            // Some apps answer only after the dialog that the button opened is closed again.
            InvokePattern button = (InvokePattern)pattern;
            Exception refused = null;
            Thread press = new Thread(delegate() { try { button.Invoke(); } catch (Exception error) { refused = error; } });
            press.IsBackground = true; press.Start(); press.Join(2500);
            if (refused is ElementNotEnabledException) throw new InvalidOperationException("The control is switched off right now, so nothing was pressed.");
            if (refused is ElementNotAvailableException) throw new InvalidOperationException("The accessible control is no longer available.");
            if (refused is InvalidOperationException || refused is NotImplementedException)
            {
                if (strictBackground) throw new InvalidOperationException("This control does not support background activation. Turn off strict background control to continue.");
                Point place = AccessiblePreviewPoint(element);
                Run(new DesktopAction { type = "click", x = place.X, y = place.Y });
                return;
            }
        }
        else if (element.TryGetCurrentPattern(TogglePattern.Pattern, out pattern))
        {
            TogglePattern toggle = (TogglePattern)pattern;
            ToggleState before = toggle.Current.ToggleState;
            toggle.Toggle();
            WaitFor(delegate { return toggle.Current.ToggleState != before; }, 600);
            outcome = toggle.Current.ToggleState != before ? "confirmed" : "unconfirmed";
        }
        else if (element.TryGetCurrentPattern(SelectionItemPattern.Pattern, out pattern))
        {
            SelectionItemPattern choice = (SelectionItemPattern)pattern;
            choice.Select();
            WaitFor(delegate { return choice.Current.IsSelected; }, 600);
            outcome = choice.Current.IsSelected ? "confirmed" : "unconfirmed";
        }
        else if (element.TryGetCurrentPattern(ExpandCollapsePattern.Pattern, out pattern))
        {
            ExpandCollapsePattern expansion = (ExpandCollapsePattern)pattern;
            if (expansion.Current.ExpandCollapseState == ExpandCollapseState.Collapsed) expansion.Expand();
            else if (expansion.Current.ExpandCollapseState == ExpandCollapseState.Expanded) expansion.Collapse();
            else throw new InvalidOperationException("The selected control cannot be expanded or collapsed.");
        }
        else
        {
            if (strictBackground) throw new InvalidOperationException("This control does not support background activation. Turn off strict background control to continue.");
            // Some Chromium and Electron controls expose a name and bounds but
            // no InvokePattern. Use the verified bounds after foregrounding the
            // selected window so ordinary native input can activate the target.
            Point point = AccessiblePreviewPoint(element);
            Run(new DesktopAction { type = "click", x = point.X, y = point.Y });
            return;
        }
        Thread.Sleep(35);
    }
    private static List<IntPtr> CaptionedWindows()
    {
        List<IntPtr> found = new List<IntPtr>();
        uint process = ProcessOf(target);
        EnumWindows(delegate(IntPtr item, IntPtr state)
        {
            if (IsWindowVisible(item) && (GetWindowLong(item, -16) & 0x00C00000) == 0x00C00000 && ProcessOf(item) == process) found.Add(item);
            return true;
        }, IntPtr.Zero);
        return found;
    }
    // The remaining steps were meant for what was in front before. A dialog that opens in between must not receive them.
    private static void StopForNewWindow(HashSet<IntPtr> before, DesktopAction last, string expected)
    {
        // A switch or a list row answers at once. A button may need a moment to open its question.
        bool canOpen = last.type == "key" || last.type.EndsWith("click") && outcome != "confirmed";
        for (int waited = 0; waited <= (canOpen ? 240 : 0); waited += 30)
        {
            foreach (IntPtr window in CaptionedWindows())
            {
                if (before.Contains(window)) continue;
                string title = TitleOf(window);
                before.Add(window);
                if (!String.IsNullOrEmpty(expected) && title.IndexOf(expected, StringComparison.OrdinalIgnoreCase) >= 0) continue;
                throw new InvalidOperationException("A window opened: \"" + (title.Length > 120 ? title.Substring(0, 120) : title) + "\". The remaining steps were not run.");
            }
            if (canOpen && waited < 240) Thread.Sleep(30);
        }
    }
    private static string Plain(string text) { return Regex.Replace(text ?? "", @"\s+", " ").Trim(); }
    private static void SetAccessibleValue(DesktopAction action)
    {
        AutomationElement element = FindAccessible(action);
        RequireSwitchedOn(element);
        object pattern;
        ControlType kind = element.Current.ControlType;
        // Browsers offer sliders as text too, and quietly cut a number that is out of range.
        bool measured = (kind == ControlType.Slider || kind == ControlType.Spinner) && element.TryGetCurrentPattern(RangeValuePattern.Pattern, out pattern);
        if (!measured && element.TryGetCurrentPattern(ValuePattern.Pattern, out pattern))
        {
            ValuePattern value = (ValuePattern)pattern;
            if (value.Current.IsReadOnly) throw new InvalidOperationException("The selected field is read-only.");
            string before = value.Current.Value ?? "";
            value.SetValue(action.text);
            string wanted = Plain(action.text);
            WaitFor(delegate { return Plain(value.Current.Value) == wanted; }, 400);
            string now = Plain(value.Current.Value);
            // Apps may format what was entered, such as a phone number, so only a clear match is a proof.
            outcome = now == wanted ? "confirmed" : "unconfirmed";
            bool ignored = now != wanted && (now.Length == 0 || now == Plain(before));
            // Some web and Electron fields take the value and drop it again. Typing replaces it like a person would.
            if (!ignored || strictBackground || element.Current.ControlType != ControlType.Edit) return;
            outcome = "";
        }
        else if (element.TryGetCurrentPattern(RangeValuePattern.Pattern, out pattern))
        {
            RangeValuePattern range = (RangeValuePattern)pattern;
            double amount;
            if (!Double.TryParse(action.text.Trim().TrimEnd('%'), System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out amount))
                throw new InvalidOperationException("This control takes a number.");
            if (range.Current.IsReadOnly) throw new InvalidOperationException("The selected field is read-only.");
            if (amount < range.Current.Minimum || amount > range.Current.Maximum)
                throw new InvalidOperationException("This control takes a number from " + range.Current.Minimum + " to " + range.Current.Maximum + ".");
            range.SetValue(amount);
            WaitFor(delegate { return Math.Abs(range.Current.Value - amount) < 0.01; }, 400);
            outcome = Math.Abs(range.Current.Value - amount) <= Math.Max(0.01, range.Current.SmallChange) ? "confirmed" : "unconfirmed";
            return;
        }
        if (strictBackground) throw new InvalidOperationException("This field does not support background editing. Turn off strict background control to continue.");
        // Chromium controls may expose accessible bounds without ValuePattern.
        // Click only the verified field, then replace its contents in the
        // selected window. This may bring that window to the foreground.
        // Notepad and similar editors report their page as a document. What is already
        // written there stays, so new text goes at the end.
        bool page = element.Current.ControlType == ControlType.Document && IsNativeEditor(element.Current.NativeWindowHandle);
        if (element.Current.ControlType != ControlType.Edit && !page)
            throw new InvalidOperationException("The selected control is not an editable text field.");
        Point point = AccessiblePreviewPoint(element);
        Run(new DesktopAction { type = "click", x = point.X, y = point.Y });
        PressKey(page ? "CTRL+END" : "CTRL+A");
        TypeText(action.text);
        Thread.Sleep(35);
    }
    private static bool IsNativeEditor(int handle)
    {
        if (handle == 0) return false;
        StringBuilder className = new StringBuilder(256);
        GetClassName(new IntPtr(handle), className, className.Capacity);
        string name = className.ToString().ToLowerInvariant();
        return name == "edit" || name.StartsWith("richedit");
    }
    private static void SelectAccessibleText(DesktopAction action)
    {
        if (String.IsNullOrEmpty(action.text) || action.text.Length > 500 || action.text.IndexOf('\0') >= 0)
            throw new InvalidOperationException("Provide up to 500 characters of exact text to select.");
        AutomationElement element = FindAccessible(action);
        object pattern;
        if (!element.TryGetCurrentPattern(TextPattern.Pattern, out pattern))
            throw new InvalidOperationException("This control does not expose text selection. Use a keyboard shortcut or select it manually.");
        TextPattern text = (TextPattern)pattern;
        if (text.SupportedTextSelection == SupportedTextSelection.None)
            throw new InvalidOperationException("This control does not support text selection.");
        TextPatternRange document = text.DocumentRange;
        TextPatternRange match = document.FindText(action.text, false, false);
        if (match == null) throw new InvalidOperationException("The exact text was not found in this control. Capture a fresh preview.");
        TextPatternRange remaining = document.Clone();
        remaining.MoveEndpointByRange(TextPatternRangeEndpoint.Start, match, TextPatternRangeEndpoint.Start);
        remaining.MoveEndpointByUnit(TextPatternRangeEndpoint.Start, TextUnit.Character, 1);
        if (remaining.FindText(action.text, false, false) != null)
            throw new InvalidOperationException("The text occurs more than once. Select a longer unique phrase.");
        CheckCancelled();
        match.Select();
        TextPatternRange[] selected = text.GetSelection();
        if (selected == null || selected.Length != 1 || selected[0].GetText(501) != action.text)
            throw new InvalidOperationException("The text selection could not be verified. Inspect the app before continuing.");
    }
    private static void ScrollAccessible(DesktopAction action)
    {
        if (action.amount < 1 || action.amount > 4) throw new InvalidOperationException("Unsupported scroll amount.");
        bool vertical = action.direction == "up" || action.direction == "down";
        bool horizontal = action.direction == "left" || action.direction == "right";
        if (!vertical && !horizontal) throw new InvalidOperationException("Unsupported scroll direction.");
        AutomationElement element = FindAccessible(action);
        object pattern;
        if (!element.TryGetCurrentPattern(ScrollPattern.Pattern, out pattern))
            throw new InvalidOperationException("This control does not expose scrolling. Use a visible scroll gesture instead.");
        ScrollPattern scroll = (ScrollPattern)pattern;
        var before = scroll.Current;
        if ((vertical && !before.VerticallyScrollable) || (horizontal && !before.HorizontallyScrollable))
            throw new InvalidOperationException("This control cannot scroll in that direction.");
        double initialPosition = vertical ? before.VerticalScrollPercent : before.HorizontalScrollPercent;
        ScrollAmount step = action.direction == "up" || action.direction == "left" ? ScrollAmount.SmallDecrement : ScrollAmount.SmallIncrement;
        CheckCancelled();
        for (int i = 0; i < action.amount; i++)
        {
            CheckCancelled();
            scroll.Scroll(horizontal ? step : ScrollAmount.NoAmount, vertical ? step : ScrollAmount.NoAmount);
        }
        Thread.Sleep(80);
        var after = scroll.Current;
        if (Math.Abs((vertical ? after.VerticalScrollPercent : after.HorizontalScrollPercent) -
            initialPosition) < 0.001)
            throw new InvalidOperationException("The scroll position did not change. The control may be at its limit.");
    }
    private static bool HasDetail(Bitmap image)
    {
        Color first = image.GetPixel(0, 0);
        for (int y = 0; y < 24; y++)
            for (int x = 0; x < 32; x++)
            {
                Color pixel = image.GetPixel(x * (image.Width - 1) / 31, y * (image.Height - 1) / 23);
                if (Math.Abs(pixel.R - first.R) + Math.Abs(pixel.G - first.G) + Math.Abs(pixel.B - first.B) > 12) return true;
            }
        return false;
    }
    // Whether something is switched on, chosen or open, which a small picture may not show clearly.
    private static string StateOf(AutomationElement element, AutomationElement.AutomationElementInformation info)
    {
        List<string> words = new List<string>();
        object found = element.GetCachedPropertyValue(TogglePattern.ToggleStateProperty, true);
        if (found is ToggleState) words.Add((ToggleState)found == ToggleState.On ? "on" : (ToggleState)found == ToggleState.Off ? "off" : "partly on");
        found = element.GetCachedPropertyValue(SelectionItemPattern.IsSelectedProperty, true);
        if (found is bool && (bool)found) words.Add("selected");
        found = element.GetCachedPropertyValue(ExpandCollapsePattern.ExpandCollapseStateProperty, true);
        if (found is ExpandCollapseState && (ExpandCollapseState)found == ExpandCollapseState.Expanded) words.Add("open");
        if (info.HasKeyboardFocus) words.Add("focused");
        return String.Join(" ", words.ToArray());
    }
    private static bool HoldsText(IntPtr window)
    {
        StringBuilder name = new StringBuilder(128);
        GetClassName(window, name, name.Capacity);
        string kind = name.ToString().ToLowerInvariant();
        return kind.Contains("combobox") || kind.Contains("edit");
    }
    private static string ValueOf(AutomationElement element, AutomationElement.AutomationElementInformation info, string name)
    {
        if (info.IsPassword || info.ControlType != ControlType.Edit && info.ControlType != ControlType.ComboBox && info.ControlType != ControlType.Spinner && info.ControlType != ControlType.Document) return "";
        if (SensitiveWorkflowLabel.IsMatch(name)) return "";
        string value = (element.GetCachedPropertyValue(ValuePattern.ValueProperty, true) as string ?? "").Trim();
        // Older lists and large text boxes tell what they hold only as window text.
        if (value.Length == 0 && info.NativeWindowHandle != 0 && HoldsText(new IntPtr(info.NativeWindowHandle)))
        {
            StringBuilder chosen = new StringBuilder(200);
            IntPtr length;
            if (ReadWindowText(new IntPtr(info.NativeWindowHandle), 0xD, new IntPtr(chosen.Capacity), chosen, 2, 300, out length) != IntPtr.Zero) value = chosen.ToString().Trim();
        }
        return value == name ? "" : value.Length > 120 ? value.Substring(0, 120) + "\u2026" : value;
    }
    private static void ListElements(IntPtr window, Rect frame, int imageWidth, int imageHeight)
    {
        if (window == IntPtr.Zero || frame.Right <= frame.Left || frame.Bottom <= frame.Top || imageWidth < 1 || imageHeight < 1)
            throw new InvalidOperationException("No usable window for accessibility labels.");
        if (IsPrivate(window)) return;
        AutomationElement root = AutomationElement.FromHandle(window);
        if (root == null) throw new InvalidOperationException("No accessibility tree available.");
        bool windowInUse = IsWindowEnabled(window);
        List<ElementHint> hints = new List<ElementHint>();
        Queue<AutomationElement> pending = new Queue<AutomationElement>();
        Console.OutputEncoding = new UTF8Encoding(false);
        CacheRequest cache = new CacheRequest();
        cache.TreeScope = TreeScope.Element;
        cache.Add(AutomationElement.NameProperty);
        cache.Add(AutomationElement.BoundingRectangleProperty);
        cache.Add(AutomationElement.IsOffscreenProperty);
        cache.Add(AutomationElement.IsPasswordProperty);
        cache.Add(AutomationElement.ControlTypeProperty);
        cache.Add(AutomationElement.IsEnabledProperty);
        cache.Add(AutomationElement.AutomationIdProperty);
        cache.Add(AutomationElement.HelpTextProperty);
        cache.Add(AutomationElement.NativeWindowHandleProperty);
        cache.Add(AutomationElement.HasKeyboardFocusProperty);
        cache.Add(TogglePattern.ToggleStateProperty);
        cache.Add(SelectionItemPattern.IsSelectedProperty);
        cache.Add(ExpandCollapsePattern.ExpandCollapseStateProperty);
        cache.Add(ValuePattern.ValueProperty);
        pending.Enqueue(root.GetUpdatedCache(cache));
        JavaScriptSerializer serializer = new JavaScriptSerializer();
        TreeWalker walker = TreeWalker.ControlViewWalker;
        for (int visited = 0; pending.Count > 0 && visited < MaxVisited && hints.Count < MaxLabels; visited++)
        {
            AutomationElement element = pending.Dequeue();
            try
            {
                AutomationElement.AutomationElementInformation info = element.Cached;
                System.Windows.Rect bounds = info.BoundingRectangle;
                string name = NameOf(element, info);
                if (!info.IsOffscreen && !info.IsPassword && Listed(info, windowInUse) && name.Length > 0 && !bounds.IsEmpty &&
                    bounds.Left >= frame.Left && bounds.Top >= frame.Top && bounds.Right <= frame.Right && bounds.Bottom <= frame.Bottom)
                {
                    int x = (int)Math.Floor((bounds.Left - frame.Left) * imageWidth / (frame.Right - frame.Left));
                    int y = (int)Math.Floor((bounds.Top - frame.Top) * imageHeight / (frame.Bottom - frame.Top));
                    int w = Math.Max(1, (int)Math.Ceiling(bounds.Width * imageWidth / (frame.Right - frame.Left)));
                    int h = Math.Max(1, (int)Math.Ceiling(bounds.Height * imageHeight / (frame.Bottom - frame.Top)));
                    hints.Add(new ElementHint { id = hints.Count, name = name.Length > 160 ? name.Substring(0, 160) : name,
                        role = info.ControlType.ProgrammaticName.Replace("ControlType.", ""),
                        enabled = info.IsEnabled, strictBackgroundSupported = SupportsStrictBackground(info),
                        automationId = (info.AutomationId ?? "").Substring(0, Math.Min(100, (info.AutomationId ?? "").Length)),
                        help = (info.HelpText ?? "").Substring(0, Math.Min(160, (info.HelpText ?? "").Length)),
                        state = StateOf(element, info), value = ValueOf(element, info, name),
                        x = x, y = y, width = w, height = h });
                    // Stream useful labels immediately so a slow tree can return a partial result.
                    Console.WriteLine(serializer.Serialize(hints[hints.Count - 1]));
                    Console.Out.Flush();
                }
                AutomationElement child = walker.GetFirstChild(element, cache);
                for (int count = 0; child != null && count < 100 && pending.Count < MaxWaiting; count++)
                {
                    pending.Enqueue(child);
                    child = walker.GetNextSibling(child, cache);
                }
            }
            catch (ElementNotAvailableException) { }
            catch (InvalidOperationException) { }
        }
    }
    // Windows centres many questions on the screen, away from the app that asks. Scold sees and uses only
    // the chosen window, so such a question of the same app is moved in front of it, like a person would.
    private static void BringDialogsInside(Rect frame)
    {
        if (IsWindowEnabled(target)) return;
        foreach (IntPtr item in CaptionedWindows())
        {
            Rect place;
            if (item == target || !BelongsToTarget(item) || IsPrivate(item) || !GetWindowRect(item, out place)) continue;
            int w = place.Right - place.Left, h = place.Bottom - place.Top, wide = frame.Right - frame.Left, high = frame.Bottom - frame.Top;
            if (place.Left >= frame.Left && place.Top >= frame.Top && place.Right <= frame.Right && place.Bottom <= frame.Bottom) continue;
            if (w > wide || h > high) continue;
            SetWindowPos(item, IntPtr.Zero, frame.Left + (wide - w) / 2, frame.Top + (high - h) / 2, 0, 0, 0x0001 | 0x0004 | 0x0010);
            Thread.Sleep(60);
        }
    }
    // A window's own picture leaves out its dialogs, menus and drop-down lists. Add those in
    // front of it, or Scold would keep working behind a question it cannot see.
    private static void DrawOpenDialogs(Bitmap picture, Rect outer)
    {
        List<IntPtr> open = new List<IntPtr>();
        bool inFront = true;
        EnumWindows(delegate(IntPtr item, IntPtr state)
        {
            if (item == target) inFront = false;
            else if (inFront && open.Count < 12 && IsWindowVisible(item) && !IsIconic(item) && BelongsToTarget(item) && !IsPrivate(item)) open.Add(item);
            return true;
        }, IntPtr.Zero);
        for (int i = open.Count - 1; i >= 0; i--)
        {
            int cloaked = 0;
            uint affinity;
            Rect place, seen;
            if (DwmGetWindowAttribute(open[i], 14, out cloaked, 4) == 0 && cloaked != 0) continue;
            if (GetWindowDisplayAffinity(open[i], out affinity) && affinity != 0) continue;
            if (!GetWindowRect(open[i], out place)) continue;
            int w = place.Right - place.Left, h = place.Bottom - place.Top;
            if (w < 8 || h < 8 || w > 8192 || h > 8192 || (long)w * h > 32000000) continue;
            if (DwmGetWindowAttribute(open[i], 9, out seen, Marshal.SizeOf(typeof(Rect))) != 0 || seen.Right <= seen.Left || seen.Bottom <= seen.Top) seen = place;
            using (Bitmap part = new Bitmap(w, h, PixelFormat.Format24bppRgb))
            {
                bool drawn = false;
                using (Graphics graphics = Graphics.FromImage(part))
                {
                    IntPtr dc = graphics.GetHdc();
                    try { drawn = PrintWindow(open[i], dc, 2) || PrintWindow(open[i], dc, 0); }
                    finally { graphics.ReleaseHdc(dc); }
                }
                // A shadow or an empty layer has nothing to show.
                if (!drawn || !HasDetail(part)) continue;
                using (Graphics graphics = Graphics.FromImage(picture))
                    graphics.DrawImage(part, new Rectangle(seen.Left - outer.Left, seen.Top - outer.Top, seen.Right - seen.Left, seen.Bottom - seen.Top),
                        new Rectangle(seen.Left - place.Left, seen.Top - place.Top, seen.Right - seen.Left, seen.Bottom - seen.Top), GraphicsUnit.Pixel);
            }
        }
    }
    private static void CaptureWindow(string value)
    {
        long handle;
        if (!Int64.TryParse(value, out handle) || handle <= 0) throw new InvalidOperationException("Invalid window.");
        target = new IntPtr(handle);
        if (!IsWindow(target) || !IsWindowVisible(target) || IsIconic(target))
            throw new InvalidOperationException("Restore the selected window before capturing it.");
        if (IsPrivate(target)) throw new InvalidOperationException("Scold does not capture password managers.");
        Rect outer;
        if (!GetWindowRect(target, out outer)) throw new InvalidOperationException("The window has no bounds.");
        BringDialogsInside(Bounds());
        int w = outer.Right - outer.Left, h = outer.Bottom - outer.Top;
        if (w < 2 || h < 2 || w > 8192 || h > 8192 || (long)w * h > 32000000)
            throw new InvalidOperationException("The window size is unsupported.");
        using (Bitmap original = new Bitmap(w, h, PixelFormat.Format24bppRgb))
        {
            bool rendered = false;
            foreach (uint flags in new uint[] { 2, 0 })
            {
                using (Graphics graphics = Graphics.FromImage(original))
                {
                    graphics.Clear(Color.Black);
                    IntPtr dc = graphics.GetHdc();
                    try { rendered = PrintWindow(target, dc, flags); }
                    finally { graphics.ReleaseHdc(dc); }
                }
                if (rendered && HasDetail(original)) break;
                rendered = false;
            }
            if (!rendered) throw new InvalidOperationException("The selected app did not provide a window image.");
            DrawOpenDialogs(original, outer);
            Rect frame = Bounds();
            int left = Math.Max(0, frame.Left - outer.Left), top = Math.Max(0, frame.Top - outer.Top);
            int right = Math.Min(w, frame.Right - outer.Left), bottom = Math.Min(h, frame.Bottom - outer.Top);
            Rectangle crop = right > left && bottom > top ? Rectangle.FromLTRB(left, top, right, bottom) : new Rectangle(0, 0, w, h);
            using (Bitmap cropped = original.Clone(crop, PixelFormat.Format24bppRgb))
            {
                double scale = Math.Min(1, Math.Min(1280.0 / cropped.Width, 800.0 / cropped.Height));
                int outWidth = Math.Max(1, (int)Math.Round(cropped.Width * scale));
                int outHeight = Math.Max(1, (int)Math.Round(cropped.Height * scale));
                using (Bitmap output = new Bitmap(outWidth, outHeight, PixelFormat.Format24bppRgb))
                {
                    using (Graphics graphics = Graphics.FromImage(output))
                    {
                        graphics.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;
                        graphics.DrawImage(cropped, 0, 0, outWidth, outHeight);
                    }
                    output.Save(Console.OpenStandardOutput(), ImageFormat.Png);
                }
            }
        }
    }
    private static void WriteWorkflowEvent(string type, AutomationElement element)
    {
        try
        {
            if (element == null) return;
            AutomationElement.AutomationElementInformation current = element.Current;
            if (!current.IsEnabled) return;
            if (current.IsPassword) { ResetWorkflowEventDebounce(); return; }
            string name = (current.Name ?? "").Trim();
            string role = current.ControlType.ProgrammaticName.Replace("ControlType.", "");
            string automationId = current.AutomationId ?? "";
            if (name.Length == 0 || name.Length > 160) return;
            if (SensitiveWorkflowLabel.IsMatch(name) || SensitiveWorkflowLabel.IsMatch(automationId)) { ResetWorkflowEventDebounce(); return; }
            if (type == "field")
            {
                object valuePattern;
                if (role != "Edit" || !element.TryGetCurrentPattern(ValuePattern.Pattern, out valuePattern)) return;
                string currentValue = ((ValuePattern)valuePattern).Current.Value ?? "";
                bool labelContainsValue = currentValue.Length > 0 && (String.Equals(name, currentValue, StringComparison.OrdinalIgnoreCase) ||
                    (currentValue.Length >= 3 && name.IndexOf(currentValue, StringComparison.OrdinalIgnoreCase) >= 0));
                bool idContainsValue = currentValue.Length > 0 && (String.Equals(automationId, currentValue, StringComparison.OrdinalIgnoreCase) ||
                    (currentValue.Length >= 3 && automationId.IndexOf(currentValue, StringComparison.OrdinalIgnoreCase) >= 0));
                if (labelContainsValue) name = "Text field";
                if (idContainsValue) automationId = "";
                if (name == "Text field" && automationId.Length == 0) return;
            }
            if (type == "click" && !WorkflowClickRoles.Contains(role)) return;
            string identity = type + "|" + role + "|" + automationId + "|" + name;
            lock (WorkflowRecordLock)
            {
                DateTime now = DateTime.UtcNow;
                if (identity == LastWorkflowEvent && (now - LastWorkflowEventAt).TotalMilliseconds < 650) return;
                LastWorkflowEvent = identity;
                LastWorkflowEventAt = now;
                if (WorkflowEventCount >= 40)
                {
                    if (!WorkflowLimitReported)
                    {
                        WorkflowLimitReported = true;
                        Console.WriteLine("{\"limit\":true}");
                        Console.Out.Flush();
                    }
                    return;
                }
                WorkflowEventCount++;
                Dictionary<string, object> value = new Dictionary<string, object> {
                    { "type", type }, { "name", name }, { "role", role }, { "automationId", automationId }
                };
                Console.WriteLine(new JavaScriptSerializer().Serialize(value));
                Console.Out.Flush();
            }
        }
        catch (ElementNotAvailableException) { }
        catch (InvalidOperationException) { }
        catch (Exception) { }
    }
    private static void RecordWindow(string handleText)
    {
        long handle;
        if (!Int64.TryParse(handleText, out handle) || handle <= 0) throw new InvalidOperationException("Invalid workflow recording window.");
        target = new IntPtr(handle);
        if (!IsWindow(target)) throw new InvalidOperationException("The selected app window is no longer available.");
        AutomationElement root = AutomationElement.FromHandle(target);
        if (root == null) throw new InvalidOperationException("The selected app does not expose Windows accessibility events.");
        WorkflowEventCount = 0;
        WorkflowLimitReported = false;
        LastWorkflowEvent = "";
        AutomationEventHandler invoked = delegate(object sender, AutomationEventArgs args)
        {
            WriteWorkflowEvent("click", sender as AutomationElement);
        };
        AutomationPropertyChangedEventHandler changed = delegate(object sender, AutomationPropertyChangedEventArgs args)
        {
            if (args.Property == ValuePattern.ValueProperty) WriteWorkflowEvent("field", sender as AutomationElement);
            else if (args.Property == TogglePattern.ToggleStateProperty || args.Property == SelectionItemPattern.IsSelectedProperty)
                WriteWorkflowEvent("click", sender as AutomationElement);
            else if (args.Property == AutomationElement.HasKeyboardFocusProperty && Object.Equals(args.NewValue, true))
                WriteWorkflowEvent("click", sender as AutomationElement);
        };
        Automation.AddAutomationEventHandler(InvokePattern.InvokedEvent, root, TreeScope.Descendants, invoked);
        Automation.AddAutomationPropertyChangedEventHandler(root, TreeScope.Descendants, changed,
            ValuePattern.ValueProperty, TogglePattern.ToggleStateProperty, SelectionItemPattern.IsSelectedProperty,
            AutomationElement.HasKeyboardFocusProperty);
        try
        {
            Console.WriteLine("{\"ready\":true}");
            Console.Out.Flush();
            string command;
            while ((command = Console.In.ReadLine()) != null && command != "stop") { }
            Console.WriteLine("{\"done\":true}");
            Console.Out.Flush();
        }
        finally
        {
            Automation.RemoveAutomationEventHandler(InvokePattern.InvokedEvent, root, invoked);
            Automation.RemoveAutomationPropertyChangedEventHandler(root, changed);
        }
    }
    // Tells what happens in the chosen window as it happens: one line for each burst of changes, each
    // new window or dialog of the app, and each change of the window in front. It reads no contents.
    private static int watchedChanges;
    private static readonly HashSet<IntPtr> watchedOpen = new HashSet<IntPtr>();
    private static void Tell(string line) { lock (WorkflowRecordLock) { Console.WriteLine(line); Console.Out.Flush(); } }
    private static void ReportOpened(IntPtr window)
    {
        if (window == target || !IsWindowVisible(window) || RootOf(window) != window || IsPrivate(window)) return;
        StringBuilder kind = new StringBuilder(64);
        GetClassName(window, kind, kind.Capacity);
        string title = TitleOf(window);
        if (PopupClasses.Contains(kind.ToString()) || title.Length == 0 && kind.ToString() != "#32770") return;
        // Tooltips and other helpers float without a caption.
        if ((GetWindowLong(window, -16) & 0x00C00000) != 0x00C00000 && kind.ToString() != "#32770") return;
        if (!watchedOpen.Add(window)) return;
        Tell("{\"opened\":" + new JavaScriptSerializer().Serialize(title.Length > 160 ? title.Substring(0, 160) : title) + ",\"owned\":" + Json(BelongsToTarget(window)) + "}");
    }
    private static void WatchWindow(string value)
    {
        long handle;
        if (!Int64.TryParse(value, out handle) || handle <= 0) throw new InvalidOperationException("Invalid window.");
        target = new IntPtr(handle);
        if (!IsWindow(target)) throw new InvalidOperationException("That window is no longer open.");
        uint process = ProcessOf(target), main = GetCurrentThreadId();
        EnumWindows(delegate(IntPtr item, IntPtr state) { if (IsWindowVisible(item) && ProcessOf(item) == process) watchedOpen.Add(item); return true; }, IntPtr.Zero);
        WinEvent changed = delegate(IntPtr hook, uint kind, IntPtr window, int item, int child, uint thread, uint time)
        {
            // The pointer and the blinking caret move without anything changing.
            if (item == -9 || item == -8 || window == IntPtr.Zero) return;
            if (kind == 0x8002 && item == 0 && child == 0) { try { ReportOpened(window); } catch (Exception) { } }
            if (kind == 0x8001 && item == 0) watchedOpen.Remove(window);
            Interlocked.Increment(ref watchedChanges);
        };
        WinEvent front = delegate(IntPtr hook, uint kind, IntPtr window, int item, int child, uint thread, uint time)
        {
            try
            {
                bool mine = BelongsToTarget(window);
                if (mine) ReportOpened(window);
                Tell("{\"front\":" + Json(mine) + "}");
            }
            catch (Exception) { }
        };
        IntPtr[] hooks = {
            SetWinEventHook(0x8000, 0x800E, IntPtr.Zero, changed, process, 0, 2),
            SetWinEventHook(0x0003, 0x0003, IntPtr.Zero, front, 0, 0, 2)
        };
        if (hooks[0] == IntPtr.Zero) throw new InvalidOperationException("Windows did not report changes in this window.");
        Thread reader = new Thread(delegate()
        {
            try { string line; while ((line = Console.In.ReadLine()) != null && line != "stop") { } } catch { }
            PostThreadMessage(main, 0x12, IntPtr.Zero, IntPtr.Zero);
        });
        reader.IsBackground = true; reader.Start();
        Thread reporter = new Thread(delegate()
        {
            while (true)
            {
                Thread.Sleep(40);
                int count = Interlocked.Exchange(ref watchedChanges, 0);
                if (count > 0) Tell("{\"changed\":" + count + "}");
                if (!IsWindow(target)) { Tell("{\"closed\":true}"); PostThreadMessage(main, 0x12, IntPtr.Zero, IntPtr.Zero); return; }
            }
        });
        reporter.IsBackground = true; reporter.Start();
        Console.OutputEncoding = new UTF8Encoding(false);
        Tell("{\"ready\":true}");
        Message message;
        while (GetMessage(out message, IntPtr.Zero, 0, 0) > 0) DispatchMessage(ref message);
        foreach (IntPtr hook in hooks) if (hook != IntPtr.Zero) UnhookWinEvent(hook);
        GC.KeepAlive(changed); GC.KeepAlive(front);
    }
    private static string TitleOf(IntPtr window)
    {
        StringBuilder title = new StringBuilder(260);
        GetWindowText(window, title, title.Capacity);
        return title.ToString().Trim();
    }
    private static string LookOf(IntPtr window) { return IsIconic(window) ? "minimized" : IsZoomed(window) ? "maximized" : "normal"; }
    // The windows a person would see on the taskbar, front to back.
    private static List<IntPtr> OpenWindows()
    {
        List<IntPtr> found = new List<IntPtr>();
        EnumWindows(delegate(IntPtr item, IntPtr state)
        {
            int style = GetWindowLong(item, -20), cloaked = 0;
            bool onTaskbar = (style & 0x40000) != 0 || GetWindow(item, 4) == IntPtr.Zero && (style & 0x80) == 0;
            if (!IsWindowVisible(item) || !onTaskbar || TitleOf(item).Length == 0) return true;
            if (DwmGetWindowAttribute(item, 14, out cloaked, 4) == 0 && cloaked != 0) return true;
            StringBuilder name = new StringBuilder(64);
            GetClassName(item, name, name.Capacity);
            if (name.ToString() == "Progman" || name.ToString() == "WorkerW" || IsPrivate(item)) return true;
            found.Add(item);
            return found.Count < 80;
        }, IntPtr.Zero);
        return found;
    }
    private static void ListWindows()
    {
        JavaScriptSerializer serializer = new JavaScriptSerializer();
        IntPtr front = GetForegroundWindow();
        List<object> rows = new List<object>();
        foreach (IntPtr item in OpenWindows())
            rows.Add(new { handle = item.ToInt64().ToString(), title = TitleOf(item), program = ProgramOf(item), state = LookOf(item), front = item == front });
        Console.WriteLine(serializer.Serialize(rows));
    }
    private static void WaitFor(Func<bool> ready, int milliseconds)
    {
        for (int waited = 0; waited < milliseconds && !ready(); waited += 25) Thread.Sleep(25);
    }
    private static void Place(Rectangle area)
    {
        if (IsIconic(target) || IsZoomed(target)) { ShowWindowAsync(target, 9); WaitFor(delegate { return !IsIconic(target) && !IsZoomed(target); }, 1500); }
        // Windows counts an invisible border as part of a window, so it is added back around the visible area.
        Rect whole, seen;
        if (!GetWindowRect(target, out whole)) throw new InvalidOperationException("The window has no bounds.");
        if (DwmGetWindowAttribute(target, 9, out seen, Marshal.SizeOf(typeof(Rect))) != 0 || seen.Right <= seen.Left) seen = whole;
        int left = seen.Left - whole.Left, top = seen.Top - whole.Top, right = whole.Right - seen.Right, bottom = whole.Bottom - seen.Bottom;
        if (!SetWindowPos(target, IntPtr.Zero, area.Left - left, area.Top - top, area.Width + left + right, area.Height + top + bottom, 0x14))
            throw new InvalidOperationException("Windows did not move this window.");
        Thread.Sleep(60);
    }
    private static Rectangle WorkArea(IntPtr monitor)
    {
        MonitorInfo info = new MonitorInfo();
        info.size = Marshal.SizeOf(typeof(MonitorInfo));
        if (!GetMonitorInfo(monitor, ref info)) throw new InvalidOperationException("Windows could not find that display.");
        return Rectangle.FromLTRB(info.work.Left, info.work.Top, info.work.Right, info.work.Bottom);
    }
    private static void ControlWindow(string handle, string action)
    {
        long value;
        if (!Int64.TryParse(handle, out value) || value <= 0) throw new InvalidOperationException("Invalid window.");
        target = new IntPtr(value);
        if (!IsWindow(target) || !IsWindowVisible(target)) throw new InvalidOperationException("That window is no longer open.");
        RequireAllowed(target, false);
        string title = TitleOf(target);
        if (action == "minimize") { ShowWindowAsync(target, 6); WaitFor(delegate { return IsIconic(target); }, 2000); if (!IsIconic(target)) throw new InvalidOperationException("This window cannot be minimised."); }
        else if (action == "maximize") { ShowWindowAsync(target, 3); WaitFor(delegate { return IsZoomed(target); }, 2000); if (!IsZoomed(target)) throw new InvalidOperationException("This window cannot be maximised."); Focus(); }
        else if (action == "restore") { ShowWindowAsync(target, 9); WaitFor(delegate { return !IsIconic(target); }, 2000); Focus(); }
        else if (action == "focus") { if (IsIconic(target)) { ShowWindowAsync(target, 9); WaitFor(delegate { return !IsIconic(target); }, 2000); } Focus(); }
        else if (action == "left" || action == "right" || action == "top" || action == "bottom")
        {
            Rectangle work = WorkArea(MonitorFromWindow(target, 2));
            int halfWidth = work.Width / 2, halfHeight = work.Height / 2;
            Place(action == "left" ? new Rectangle(work.Left, work.Top, halfWidth, work.Height) : action == "right" ? new Rectangle(work.Left + halfWidth, work.Top, work.Width - halfWidth, work.Height)
                : action == "top" ? new Rectangle(work.Left, work.Top, work.Width, halfHeight) : new Rectangle(work.Left, work.Top + halfHeight, work.Width, work.Height - halfHeight));
            Focus();
        }
        else if (action == "next-display")
        {
            List<IntPtr> displays = new List<IntPtr>();
            EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, delegate(IntPtr monitor, IntPtr dc, IntPtr area, IntPtr state) { displays.Add(monitor); return true; }, IntPtr.Zero);
            if (displays.Count < 2) throw new InvalidOperationException("Only one display is connected.");
            bool wasFull = IsZoomed(target);
            Rectangle work = WorkArea(displays[(displays.IndexOf(MonitorFromWindow(target, 2)) + 1) % displays.Count]);
            Place(new Rectangle(work.Left + work.Width / 8, work.Top + work.Height / 8, work.Width * 3 / 4, work.Height * 3 / 4));
            if (wasFull) { ShowWindowAsync(target, 3); WaitFor(delegate { return IsZoomed(target); }, 2000); }
            Focus();
        }
        else if (action == "close")
        {
            // The same request as the X button, so an app can still ask about unsaved work.
            PostMessage(target, 0x10, IntPtr.Zero, IntPtr.Zero);
            WaitFor(delegate { return !IsWindow(target) || !IsWindowVisible(target); }, 3000);
        }
        else throw new InvalidOperationException("Unsupported window action.");
        bool open = IsWindow(target) && IsWindowVisible(target);
        Console.WriteLine(new JavaScriptSerializer().Serialize(new { title = title, open = open, state = open ? LookOf(target) : "closed" }));
    }

    private const string ThemeKey = @"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize";
    private static bool IsDark() { object light = Microsoft.Win32.Registry.GetValue(ThemeKey, "AppsUseLightTheme", 1); return light is int && (int)light == 0; }
    private static void SetTheme(string look)
    {
        if (look != "dark" && look != "light") throw new InvalidOperationException("Unsupported theme.");
        foreach (string name in new string[] { "AppsUseLightTheme", "SystemUsesLightTheme" })
            Microsoft.Win32.Registry.SetValue(ThemeKey, name, look == "light" ? 1 : 0, Microsoft.Win32.RegistryValueKind.DWord);
        IntPtr result;
        // Tells the taskbar and open apps to redraw in the new colours.
        SendMessageTimeout(new IntPtr(0xFFFF), 0x1A, IntPtr.Zero, "ImmersiveColorSet", 2, 200, out result);
        Console.WriteLine("{\"dark\":" + Json(IsDark()) + "}");
    }
    [StructLayout(LayoutKind.Sequential)] private struct PowerStatus { public byte plugged, flags, percent, saver; public int seconds, fullSeconds; }
    [DllImport("kernel32.dll")] private static extern bool GetSystemPowerStatus(out PowerStatus status);
    [DllImport("powrprof.dll")] [return: MarshalAs(UnmanagedType.I1)] private static extern bool SetSuspendState([MarshalAs(UnmanagedType.I1)] bool hibernate, [MarshalAs(UnmanagedType.I1)] bool force, [MarshalAs(UnmanagedType.I1)] bool noWake);
    private static void ReportPower()
    {
        PowerStatus status;
        if (!GetSystemPowerStatus(out status)) throw new InvalidOperationException("Windows did not report the battery.");
        bool battery = (status.flags & 128) == 0 && status.percent <= 100;
        Console.WriteLine("{\"battery\":" + (battery ? status.percent.ToString() : "null") + ",\"plugged\":" + Json(status.plugged == 1) +
            ",\"minutes\":" + (battery && status.seconds > 0 ? (status.seconds / 60).ToString() : "null") + ",\"dark\":" + Json(IsDark()) + "}");
    }

    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] private class AudioDevices { }
    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IAudioDevices { int Unused(); [PreserveSig] int GetDefaultAudioEndpoint(int flow, int role, out IAudioDevice device); }
    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IAudioDevice { [PreserveSig] int Activate(ref Guid id, int context, IntPtr options, [MarshalAs(UnmanagedType.IUnknown)] out object found); }
    [ComImport, Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IAudioLevel
    {
        int A(); int B(); int C(); int D();
        [PreserveSig] int SetLevel(float level, IntPtr context);
        int E();
        [PreserveSig] int GetLevel(out float level);
        int F(); int G(); int H(); int I();
        [PreserveSig] int SetMute([MarshalAs(UnmanagedType.Bool)] bool mute, IntPtr context);
        [PreserveSig] int GetMute([MarshalAs(UnmanagedType.Bool)] out bool mute);
    }
    private static void ControlSound(string change)
    {
        IAudioDevice device;
        object found = null;
        Guid id = typeof(IAudioLevel).GUID;
        if (((IAudioDevices)new AudioDevices()).GetDefaultAudioEndpoint(0, 1, out device) != 0 || device.Activate(ref id, 23, IntPtr.Zero, out found) != 0)
            throw new InvalidOperationException("No speakers or headphones are connected.");
        IAudioLevel sound = (IAudioLevel)found;
        float level;
        bool mute;
        if (sound.GetLevel(out level) != 0 || sound.GetMute(out mute) != 0) throw new InvalidOperationException("Windows did not report the volume.");
        int now = (int)Math.Round(level * 100), wanted;
        if (change == "mute" || change == "unmute") sound.SetMute(change == "mute", IntPtr.Zero);
        else if (change != "get")
        {
            bool relative = change.StartsWith("+") || change.StartsWith("-");
            if (!Int32.TryParse(change.TrimStart('+'), out wanted)) throw new InvalidOperationException("Unsupported volume.");
            wanted = Math.Max(0, Math.Min(100, relative ? now + wanted : wanted));
            sound.SetLevel(wanted / 100f, IntPtr.Zero);
            // Someone who asks for sound expects to hear it.
            if (mute && wanted > 0) sound.SetMute(false, IntPtr.Zero);
        }
        sound.GetLevel(out level); sound.GetMute(out mute);
        Console.WriteLine("{\"volume\":" + (int)Math.Round(level * 100) + ",\"muted\":" + Json(mute) + "}");
    }
    private static int Main(string[] args)
    {
        Console.OutputEncoding = new UTF8Encoding(false);
        Console.SetError(new StreamWriter(Console.OpenStandardError(), new UTF8Encoding(false)) { AutoFlush = true });
        try
        {
            try { SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch (EntryPointNotFoundException) { }
            if (args.Length == 2 && args[0] == "--bounds")
            {
                target = new IntPtr(Int64.Parse(args[1]));
                Rect rect = Bounds();
                Console.WriteLine("{\"left\":" + rect.Left + ",\"top\":" + rect.Top + ",\"width\":" + (rect.Right - rect.Left) + ",\"height\":" + (rect.Bottom - rect.Top) + "}");
                return 0;
            }
            if (args.Length == 6 && args[0] == "--inspect")
            {
                int left = Int32.Parse(args[2]), top = Int32.Parse(args[3]);
                InspectWindows(new IntPtr(Int64.Parse(args[1])), new Rect { Left = left, Top = top,
                    Right = checked(left + Int32.Parse(args[4])), Bottom = checked(top + Int32.Parse(args[5])) });
                return 0;
            }
            if (args.Length == 1 && args[0] == "--windows") { ListWindows(); return 0; }
            if (args.Length == 3 && args[0] == "--window") { ControlWindow(args[1], args[2]); return 0; }
            if (args.Length == 2 && args[0] == "--sound") { ControlSound(args[1]); return 0; }
            if (args.Length == 2 && args[0] == "--theme") { SetTheme(args[1]); return 0; }
            if (args.Length == 1 && args[0] == "--power") { ReportPower(); return 0; }
            if (args.Length == 1 && args[0] == "--sleep")
            {
                if (!SetSuspendState(false, false, false)) throw new InvalidOperationException("Windows did not let this PC sleep.");
                return 0;
            }
            if (args.Length == 2 && args[0] == "--watch-window") { WatchWindow(args[1]); return 0; }
            if (args.Length == 2 && args[0] == "--capture") { CaptureWindow(args[1]); return 0; }
            if (args.Length == 2 && args[0] == "--record-window")
            {
                Console.SetOut(new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false)) { AutoFlush = true });
                RecordWindow(args[1]);
                return 0;
            }
            if (args.Length == 4 && args[0] == "--elements-window")
            {
                target = new IntPtr(Int64.Parse(args[1]));
                BringDialogsInside(Bounds());
                ListElements(target, Bounds(), Int32.Parse(args[2]), Int32.Parse(args[3]));
                return 0;
            }
            if (args.Length == 7 && args[0] == "--elements-screen")
            {
                int left = Int32.Parse(args[1]), top = Int32.Parse(args[2]);
                Rect frame = new Rect { Left = left, Top = top, Right = checked(left + Int32.Parse(args[3])), Bottom = checked(top + Int32.Parse(args[4])) };
                ListElements(GetForegroundWindow(), frame, Int32.Parse(args[5]), Int32.Parse(args[6]));
                return 0;
            }
            Console.SetIn(new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false)));
            Console.SetOut(new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false)) { AutoFlush = true });
            JavaScriptSerializer serializer = new JavaScriptSerializer();
            serializer.MaxJsonLength = 2000000;
            // The first line contains the job. A later cancel line interrupts
            // input between chunks while allowing held mouse buttons to release.
            DesktopJob job = serializer.Deserialize<DesktopJob>(Console.In.ReadLine());
            Thread cancellationReader = new Thread(delegate()
            {
                try
                {
                    string command;
                    while ((command = Console.In.ReadLine()) != null)
                        if (command == "cancel") { cancelled = true; break; }
                }
                catch { }
            });
            cancellationReader.IsBackground = true;
            cancellationReader.Start();
            long handle = 0;
            if (job == null || job.width < 1 || job.height < 1 || job.width > 16384 || job.height > 16384 ||
                job.actions == null || job.actions.Length < 1 || job.actions.Length > 10)
                throw new InvalidOperationException("Invalid desktop action request.");
            fullDesktop = job.fullDesktop;
            backgroundControl = job.backgroundControl && !job.fullDesktop;
            strictBackground = job.strictBackground && backgroundControl;
            allowTerminal = job.allowTerminal;
            width = job.width; height = job.height;
            if (fullDesktop)
            {
                if (job.screenWidth < 1 || job.screenHeight < 1 || job.screenWidth > 16384 || job.screenHeight > 16384)
                    throw new InvalidOperationException("Invalid selected display bounds.");
                desktopBounds = new Rect {
                    Left = job.screenLeft, Top = job.screenTop,
                    Right = checked(job.screenLeft + job.screenWidth),
                    Bottom = checked(job.screenTop + job.screenHeight)
                };
                target = IntPtr.Zero;
            }
            else
            {
                if (!Int64.TryParse(job.windowHandle, out handle) || handle <= 0)
                    throw new InvalidOperationException("Invalid window action request.");
                target = new IntPtr(handle);
                RequireAllowed(target, false);
            }
            IntPtr foregroundBefore = strictBackground ? GetForegroundWindow() : IntPtr.Zero;
            bool firstAction = true;
            HashSet<IntPtr> openBefore = fullDesktop || strictBackground ? null : new HashSet<IntPtr>(CaptionedWindows());
            for (int actionIndex = 0; actionIndex < job.actions.Length; actionIndex++)
            {
                DesktopAction action = job.actions[actionIndex];
                if (openBefore != null && actionIndex > 0) StopForNewWindow(openBefore, job.actions[actionIndex - 1], job.expect);
                outcome = "";
                Run(action);
                if (strictBackground)
                {
                    IntPtr foregroundAfter = GetForegroundWindow();
                    if (foregroundAfter != foregroundBefore)
                        throw new InvalidOperationException(String.Format("Foreground changed during strict background input (before 0x{0:X}, after 0x{1:X}, target 0x{2:X}). Inspect the result before continuing.", foregroundBefore.ToInt64(), foregroundAfter.ToInt64(), target.ToInt64()));
                }
                if (firstAction && job.reportProgress) { Console.WriteLine("first"); Console.Out.Flush(); }
                firstAction = false;
                if (job.reportActionProgress) { Console.WriteLine("action:" + (actionIndex + 1) + " " + method + (outcome.Length > 0 ? " " + outcome : "")); Console.Out.Flush(); }
            }
            Console.WriteLine("ok");
            return 0;
        }
        catch (Exception error)
        {
            Console.Error.WriteLine(error.Message);
            return 1;
        }
    }
}
