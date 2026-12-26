using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;
using System.Windows.Automation;
using System.Windows.Automation.Text;

// Answers Scold Guard's questions about the window in front, one line each:
//   front    which browser or mail app it is, the address, and open remote-control apps
//   signin   whether a password box shows. Its contents are never read.
//   mail     the message being written, and whether a file is attached
//   pointer  whether the pointer is at the Send button
// It looks only at the browsers and mail apps below, writes no files and uses no network.
internal static class FluffyWatch
{
    [StructLayout(LayoutKind.Sequential)] private struct Point { public int X, Y; }
    private delegate bool WindowVisitor(IntPtr window, IntPtr state);
    [DllImport("user32.dll")] private static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] private static extern bool GetCursorPos(out Point point);
    [DllImport("user32.dll")] private static extern bool EnumWindows(WindowVisitor visitor, IntPtr state);
    [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
    [DllImport("user32.dll")] private static extern bool SetProcessDpiAwarenessContext(IntPtr context);
    [DllImport("kernel32.dll")] private static extern IntPtr OpenProcess(uint access, bool inherit, uint process);
    [DllImport("kernel32.dll")] private static extern bool CloseHandle(IntPtr handle);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] private static extern bool QueryFullProcessImageName(IntPtr process, uint flags, StringBuilder path, ref int size);

    private const RegexOptions Ignore = RegexOptions.IgnoreCase;
    private static readonly Regex Browsers = new Regex(@"^(?:chrome|msedge|brave|opera|vivaldi|firefox|chromium|arc)$", Ignore);
    private static readonly Regex MailApps = new Regex(@"^(?:outlook|olk|thunderbird)$", Ignore);
    private static readonly Regex Address = new Regex(@"^(?:https?://)?(?:[^\s/:.]+\.)+[^\s/:.]+(?::\d+)?(?:[/?#]\S*)?$", Ignore);
    private static readonly Regex SendName = new Regex(@"^(?:Send|Enviar|Envoyer|Senden|Invia|Verzenden|Wyślij|Gönder|Отправить|إرسال|ارسال|بھیجیں|भेजें)(?:\s*[\u200e\u202a-\u202e\u2066-\u2069]*\(.*)?$", Ignore);
    private static readonly Regex FileName = new Regex(@"\.(?:pdf|docx?|xlsx?|pptx?|csv|txt|rtf|zip|rar|7z|png|jpe?g|gif|heic|webp|mp[34]|mov|wav|od[tsp]|ics|eml|msg)\b|^(?:remove attachment|attachment)\b", Ignore);
    private static readonly Dictionary<string, string> RemoteApps = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase) {
        { "AnyDesk", "AnyDesk" }, { "TeamViewer", "TeamViewer" }, { "rustdesk", "RustDesk" }, { "UltraViewer_Desktop", "UltraViewer" }, { "Supremo", "Supremo" },
        { "ScreenConnect.WindowsClient", "ScreenConnect" }, { "QuickAssist", "Quick Assist" }, { "AweSun", "AweSun" }, { "HopToDesk", "HopToDesk" },
        { "LMIRescue", "LogMeIn Rescue" }, { "ZohoMeeting", "Zoho Assist" }, { "getscreen", "Getscreen" }, { "msra", "Windows Remote Assistance" }
    };
    private static readonly TreeWalker Walker = TreeWalker.ControlViewWalker;
    private static AutomationElement addressBox, sendButton;
    private static IntPtr addressWindow;
    private static DateTime searchAgain = DateTime.MinValue;

    private static string ProgramOf(IntPtr window)
    {
        uint process;
        GetWindowThreadProcessId(window, out process);
        IntPtr handle = process == 0 ? IntPtr.Zero : OpenProcess(0x1000, false, process);
        if (handle == IntPtr.Zero) return "";
        try
        {
            StringBuilder path = new StringBuilder(1024);
            int size = path.Capacity;
            return QueryFullProcessImageName(handle, 0, path, ref size) ? Path.GetFileNameWithoutExtension(path.ToString()) : "";
        }
        finally { CloseHandle(handle); }
    }
    private static string KindOf(IntPtr window)
    {
        string program = ProgramOf(window);
        return Browsers.IsMatch(program) ? "browser" : MailApps.IsMatch(program) ? "mail" : "";
    }
    private static string ValueOf(AutomationElement element)
    {
        object pattern;
        return element.TryGetCurrentPattern(ValuePattern.Pattern, out pattern) ? ((ValuePattern)pattern).Current.Value ?? "" : "";
    }
    // The address box is outside the page, so the page itself is never searched for it.
    private static AutomationElement FindAddressBox(AutomationElement root)
    {
        Queue<AutomationElement> waiting = new Queue<AutomationElement>();
        waiting.Enqueue(root);
        for (int visited = 0; waiting.Count > 0 && visited < 500; visited++)
        {
            AutomationElement element = waiting.Dequeue();
            try
            {
                ControlType type = element.Current.ControlType;
                if (type == ControlType.Document) continue;
                if (type == ControlType.Edit && !element.Current.IsPassword && Address.IsMatch(ValueOf(element))) return element;
                for (AutomationElement child = Walker.GetFirstChild(element); child != null; child = Walker.GetNextSibling(child)) waiting.Enqueue(child);
            }
            catch (ElementNotAvailableException) { }
        }
        return null;
    }
    private static Dictionary<string, object> Front(IntPtr window)
    {
        Dictionary<string, object> answer = new Dictionary<string, object>();
        string kind = KindOf(window), address = "";
        bool editing = false;
        if (kind == "browser")
        {
            if (addressWindow != window) { addressBox = null; addressWindow = window; searchAgain = DateTime.MinValue; }
            for (int attempt = 0; attempt < 2; attempt++)
            {
                if (addressBox == null && DateTime.UtcNow >= searchAgain)
                {
                    addressBox = FindAddressBox(AutomationElement.FromHandle(window));
                    if (addressBox == null) searchAgain = DateTime.UtcNow.AddSeconds(4);
                }
                if (addressBox == null) break;
                try { address = ValueOf(addressBox); editing = addressBox.Current.HasKeyboardFocus; break; }
                catch (ElementNotAvailableException) { addressBox = null; }
            }
            answer["remote"] = OpenRemoteApps();
        }
        answer["window"] = window.ToInt64().ToString();
        answer["kind"] = kind;
        answer["address"] = address.Length > 2000 ? address.Substring(0, 2000) : address;
        answer["editing"] = editing;
        return answer;
    }
    private static string[] OpenRemoteApps()
    {
        SortedSet<string> open = new SortedSet<string>();
        Dictionary<uint, bool> seen = new Dictionary<uint, bool>();
        EnumWindows(delegate(IntPtr window, IntPtr state)
        {
            uint process;
            if (!IsWindowVisible(window)) return true;
            GetWindowThreadProcessId(window, out process);
            if (seen.ContainsKey(process)) return true;
            seen[process] = true;
            string name;
            if (RemoteApps.TryGetValue(ProgramOf(window), out name)) open.Add(name);
            return true;
        }, IntPtr.Zero);
        string[] list = new string[open.Count];
        open.CopyTo(list);
        return list;
    }
    private static Condition Is(AutomationProperty property, object value) { return new PropertyCondition(property, value); }
    private static bool ShowsPassword(IntPtr window)
    {
        return AutomationElement.FromHandle(window).FindFirst(TreeScope.Descendants,
            new AndCondition(Is(AutomationElement.IsPasswordProperty, true), Is(AutomationElement.IsOffscreenProperty, false))) != null;
    }
    private static bool PointerNear(System.Windows.Rect area)
    {
        Point point;
        if (area.IsEmpty || !GetCursorPos(out point)) return false;
        area.Inflate(28, 28);
        return area.Contains(point.X, point.Y);
    }
    private static string TextOf(AutomationElement element)
    {
        object pattern;
        if (element.TryGetCurrentPattern(TextPattern.Pattern, out pattern)) return ((TextPattern)pattern).DocumentRange.GetText(6000);
        string value = ValueOf(element);
        return value.Length > 6000 ? value.Substring(0, 6000) : value;
    }
    private static Dictionary<string, object> Mail(IntPtr window)
    {
        Dictionary<string, object> answer = new Dictionary<string, object>();
        answer["compose"] = false;
        sendButton = null;
        AutomationElement root = AutomationElement.FromHandle(window);
        CacheRequest cache = new CacheRequest();
        cache.Add(AutomationElement.NameProperty);
        cache.Add(AutomationElement.ControlTypeProperty);
        cache.Add(AutomationElement.BoundingRectangleProperty);
        AutomationElement chosen = null;
        using (cache.Activate())
        {
            Condition buttons = new AndCondition(Is(AutomationElement.IsOffscreenProperty, false),
                new OrCondition(Is(AutomationElement.ControlTypeProperty, ControlType.Button), Is(AutomationElement.ControlTypeProperty, ControlType.SplitButton)));
            foreach (AutomationElement button in root.FindAll(TreeScope.Descendants, buttons))
            {
                if (!SendName.IsMatch((button.Cached.Name ?? "").Trim())) continue;
                // With several messages open, the one the pointer is at matters.
                if (chosen == null || PointerNear(button.Cached.BoundingRectangle)) chosen = button;
            }
            if (chosen == null) return answer;
            Condition editors = new OrCondition(Is(AutomationElement.ControlTypeProperty, ControlType.Edit), Is(AutomationElement.ControlTypeProperty, ControlType.Document));
            AutomationElement region = chosen, body = null;
            for (int level = 0; level < 16 && body == null; level++)
            {
                region = Walker.GetParent(region);
                if (region == null) return answer;
                double largest = 0;
                foreach (AutomationElement editor in region.FindAll(TreeScope.Descendants, editors))
                {
                    System.Windows.Rect area = editor.Cached.BoundingRectangle;
                    if (area.IsEmpty || area.Height < 45 || area.Width < 150 || area.Width * area.Height <= largest) continue;
                    largest = area.Width * area.Height; body = editor;
                }
                if (region == root) break;
            }
            if (body == null) return answer;
            bool attached = false;
            int looked = 0;
            System.Windows.Rect inside = body.Cached.BoundingRectangle;
            foreach (AutomationElement item in region.FindAll(TreeScope.Descendants, Condition.TrueCondition))
            {
                if (++looked > 2500) break;
                string name = item.Cached.Name ?? "";
                if (name.Length == 0 || name.Length > 300 || !FileName.IsMatch(name)) continue;
                // A file name the person typed in the message is not an attachment.
                ControlType type = item.Cached.ControlType;
                if ((type == ControlType.Text || type == ControlType.Edit) && inside.Contains(item.Cached.BoundingRectangle)) continue;
                attached = true; break;
            }
            sendButton = chosen;
            answer["compose"] = true;
            answer["text"] = TextOf(body);
            answer["attached"] = attached;
            answer["near"] = PointerNear(chosen.Cached.BoundingRectangle);
        }
        return answer;
    }
    private static int Main()
    {
        try { SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch (EntryPointNotFoundException) { }
        StreamReader input = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false));
        StreamWriter output = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false)) { AutoFlush = true };
        JavaScriptSerializer serializer = new JavaScriptSerializer();
        string line;
        // The input closes when Scold exits, which also ends this helper.
        while ((line = input.ReadLine()) != null)
        {
            string[] parts = line.Trim().Split(' ');
            int id;
            if (parts.Length != 2 || !Int32.TryParse(parts[0], out id)) continue;
            Dictionary<string, object> answer = new Dictionary<string, object>();
            IntPtr window = GetForegroundWindow();
            try
            {
                if (parts[1] == "front") answer = Front(window);
                else if (parts[1] == "pointer") answer["near"] = sendButton != null && PointerNear(sendButton.Current.BoundingRectangle);
                else if (KindOf(window).Length > 0)
                {
                    if (parts[1] == "signin") answer["password"] = ShowsPassword(window);
                    else if (parts[1] == "mail") answer = Mail(window);
                }
            }
            // Pages change while they are read. The next question starts fresh.
            catch (ElementNotAvailableException) { sendButton = null; }
            catch (COMException) { sendButton = null; }
            catch (InvalidOperationException) { sendButton = null; }
            answer["id"] = id;
            try { output.WriteLine(serializer.Serialize(answer)); } catch (IOException) { return 0; }
        }
        return 0;
    }
}
