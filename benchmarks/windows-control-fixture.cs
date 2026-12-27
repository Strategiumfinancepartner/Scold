using System;
using System.IO;
using System.Text;
using System.Drawing;
using System.Windows.Forms;
using System.Web.Script.Serialization;

// Draws its own text, like many modern apps, so it only receives single key presses.
sealed class KeyBox : Control
{
    public readonly StringBuilder Received = new StringBuilder();
    public KeyBox() { SetStyle(ControlStyles.Selectable | ControlStyles.UserPaint, true); TabStop = true; BackColor = Color.LightYellow; }
    protected override void OnMouseDown(MouseEventArgs e) { Focus(); base.OnMouseDown(e); }
    protected override void OnKeyPress(KeyPressEventArgs e) { Received.Append(e.KeyChar); base.OnKeyPress(e); }
}

// A disposable window for scripts/check-windows-control.js. It holds no real data.
sealed class ControlFixture : Form
{
    readonly TextBox note = new TextBox(), secret = new TextBox();
    readonly KeyBox keys = new KeyBox();
    readonly Button save = new Button(), more = new Button();
    readonly CheckBox bold = new CheckBox();
    readonly ComboBox size = new ComboBox();
    int clicks, answers, deletes;
    public ControlFixture(string file, string title, int left)
    {
        Text = title; StartPosition = FormStartPosition.Manual; AutoScaleMode = AutoScaleMode.None;
        FormBorderStyle = FormBorderStyle.FixedSingle; Bounds = new Rectangle(left, 40, 440, 400); BackColor = Color.White;
        note.AccessibleName = "Note"; note.Multiline = true; note.SetBounds(10, 10, 400, 110);
        keys.AccessibleName = "Key box"; keys.SetBounds(10, 130, 400, 80);
        secret.AccessibleName = "Account password"; secret.UseSystemPasswordChar = true; secret.SetBounds(10, 220, 400, 25);
        save.Text = "Save note"; save.AccessibleName = "Save note"; save.SetBounds(10, 260, 140, 40); save.BackColor = Color.SteelBlue;
        save.Click += delegate { clicks++; };
        more.Text = "Ask me"; more.AccessibleName = "Ask me"; more.SetBounds(160, 260, 100, 40);
        more.Click += delegate { Ask(); };
        bold.Text = "Bold text"; bold.Checked = true; bold.SetBounds(270, 260, 140, 25);
        size.AccessibleName = "Size"; size.DropDownStyle = ComboBoxStyle.DropDownList; size.Items.AddRange(new object[] { "Small", "Medium", "Large" }); size.SelectedIndex = 1; size.SetBounds(10, 310, 140, 25);
        note.KeyDown += delegate(object sender, KeyEventArgs e) { if (e.KeyCode == Keys.Delete) deletes++; };
        Controls.AddRange(new Control[] { note, keys, secret, save, more, bold, size });
        Timer timer = new Timer { Interval = 50 };
        timer.Tick += delegate
        {
            string state = new JavaScriptSerializer().Serialize(new {
                handle = Handle.ToInt64().ToString(), note = note.Text, keys = keys.Received.ToString(), secret = secret.Text.Length, clicks = clicks, answers = answers, deletes = deletes, size = size.Text, open = size.DroppedDown,
                noteAt = Center(note), keysAt = Center(keys), secretAt = Center(secret), saveAt = Center(save), moreAt = Center(more), sizeAt = Center(size)
            });
            try { File.WriteAllText(file + ".tmp", state); File.Copy(file + ".tmp", file, true); } catch (IOException) { }
        };
        Shown += delegate { Activate(); timer.Start(); };
    }
    // A question in front of the window, like the ones apps ask before closing.
    void Ask()
    {
        Form box = new Form { Text = "Keep changes", AutoScaleMode = AutoScaleMode.None, FormBorderStyle = FormBorderStyle.FixedDialog, StartPosition = FormStartPosition.Manual, BackColor = Color.Magenta, ShowInTaskbar = false };
        box.Bounds = new Rectangle(Left + 90, Top + 100, 260, 160);
        Button keep = new Button { Text = "Keep them", BackColor = Color.White };
        keep.SetBounds(20, 60, 120, 40); keep.Click += delegate { answers++; box.Close(); };
        box.Controls.Add(keep); box.ShowDialog(this);
    }
    static int[] Center(Control control)
    {
        Point point = control.PointToScreen(new Point(control.Width / 2, control.Height / 2));
        return new int[] { point.X, point.Y };
    }
    [STAThread] static void Main(string[] args) { Application.Run(new ControlFixture(args[0], args[1], Int32.Parse(args[2]))); }
}
