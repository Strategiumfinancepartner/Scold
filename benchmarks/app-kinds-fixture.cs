using System;
using System.IO;
using System.Web.Script.Serialization;
using W = System.Windows;
using C = System.Windows.Controls;
using F = System.Windows.Forms;

// The same small app in classic Windows and in WPF, for scripts/check-app-kinds.js. It holds no real data.
static class AppKinds
{
    static string file;
    static void Report(string handle, string city, bool on, double level, int asked, string after)
    {
        string state = new JavaScriptSerializer().Serialize(new { handle = handle, city = city, on = on, level = level, asked = asked, after = after });
        try { File.WriteAllText(file + ".tmp", state); File.Copy(file + ".tmp", file, true); } catch (IOException) { }
    }
    [STAThread] static void Main(string[] args)
    {
        file = args[1];
        if (args[0] == "wpf") Wpf(args[2]); else Classic(args[2]);
    }
    static void Classic(string title)
    {
        int asked = 0;
        F.Form form = new F.Form { Text = title, StartPosition = F.FormStartPosition.Manual, AutoScaleMode = F.AutoScaleMode.None, Bounds = new System.Drawing.Rectangle(80, 60, 420, 330) };
        // Nobody named these two fields.
        F.TextBox city = new F.TextBox { Name = "cityBox" }; city.SetBounds(20, 20, 300, 25);
        F.TextBox after = new F.TextBox { AccessibleName = "After" }; after.SetBounds(20, 60, 300, 25);
        F.CheckBox on = new F.CheckBox { Text = "Switch" }; on.SetBounds(20, 100, 150, 30);
        F.TrackBar level = new F.TrackBar { Minimum = 0, Maximum = 100, AccessibleName = "Level" }; level.SetBounds(20, 140, 300, 45);
        F.Button ask = new F.Button { Text = "Ask" }; ask.SetBounds(20, 210, 120, 40);
        F.Button off = new F.Button { Text = "Not yet", Enabled = false }; off.SetBounds(160, 210, 120, 40);
        ask.Click += delegate { asked++; F.MessageBox.Show(form, "Save changes?", "Unexpected question", F.MessageBoxButtons.YesNo); };
        form.Controls.AddRange(new F.Control[] { city, after, on, level, ask, off });
        F.Timer timer = new F.Timer { Interval = 60 };
        timer.Tick += delegate { Report(form.Handle.ToInt64().ToString(), city.Text, on.Checked, level.Value, asked, after.Text); };
        form.Shown += delegate { form.Activate(); timer.Start(); };
        F.Application.Run(form);
    }
    static void Wpf(string title)
    {
        int asked = 0;
        W.Window window = new W.Window { Title = title, Left = 80, Top = 60, Width = 420, Height = 360 };
        C.StackPanel panel = new C.StackPanel { Margin = new W.Thickness(16) };
        C.TextBox city = new C.TextBox { Name = "cityBox", Height = 28 };
        C.TextBox after = new C.TextBox { Height = 28 }; W.Automation.AutomationProperties.SetName(after, "After");
        C.CheckBox on = new C.CheckBox { Content = "Switch" };
        C.Slider level = new C.Slider { Minimum = 0, Maximum = 100 }; W.Automation.AutomationProperties.SetName(level, "Level");
        C.Button ask = new C.Button { Content = "Ask", Height = 32 }, off = new C.Button { Content = "Not yet", Height = 32, IsEnabled = false };
        ask.Click += delegate { asked++; W.MessageBox.Show(window, "Save changes?", "Unexpected question", W.MessageBoxButton.YesNo); };
        foreach (W.UIElement item in new W.UIElement[] { city, after, on, level, ask, off }) panel.Children.Add(item);
        window.Content = panel;
        W.Threading.DispatcherTimer timer = new W.Threading.DispatcherTimer { Interval = TimeSpan.FromMilliseconds(60) };
        timer.Tick += delegate { Report(new W.Interop.WindowInteropHelper(window).Handle.ToInt64().ToString(), city.Text, on.IsChecked == true, level.Value, asked, after.Text); };
        window.Loaded += delegate { window.Activate(); timer.Start(); };
        new W.Application().Run(window);
    }
}
