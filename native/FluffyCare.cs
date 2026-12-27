using System;
using System.IO;
using System.Runtime.InteropServices;
// Small Windows jobs for tidying: list fixed drives, size or empty the Recycle Bin,
// and line the desktop icons up again after files were moved.
static class FluffyCare {
  [StructLayout(LayoutKind.Sequential)] struct BinInfo { public int size; public long bytes; public long items; }
  [DllImport("shell32.dll", CharSet = CharSet.Unicode)] static extern int SHQueryRecycleBin(string root, ref BinInfo info);
  [DllImport("shell32.dll", CharSet = CharSet.Unicode)] static extern int SHEmptyRecycleBin(IntPtr window, string root, uint flags);
  delegate bool WindowCallback(IntPtr window, IntPtr data);
  [DllImport("user32.dll")] static extern bool EnumWindows(WindowCallback callback, IntPtr data);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string type, string name);
  [DllImport("user32.dll")] static extern IntPtr SendMessageTimeout(IntPtr window, uint message, IntPtr a, IntPtr b, uint flags, uint wait, out IntPtr result);
  static int Main(string[] args) {
    string job = args.Length > 0 ? args[0] : "";
    if (job == "drives") {
      foreach (DriveInfo drive in DriveInfo.GetDrives()) if (drive.DriveType == DriveType.Fixed && drive.IsReady) Console.WriteLine(drive.Name);
      return 0;
    }
    if (job == "bin-size") {
      BinInfo info = new BinInfo(); info.size = Marshal.SizeOf(typeof(BinInfo));
      int code = SHQueryRecycleBin(null, ref info);
      Console.WriteLine(code == 0 ? info.bytes + " " + info.items : "0 0");
      return 0;
    }
    if (job == "bin-empty") {
      int code = SHEmptyRecycleBin(IntPtr.Zero, null, 7); // No question, progress window or sound: Scold already asked.
      Console.WriteLine(code);
      return code == 0 ? 0 : 1;
    }
    if (job == "arrange") {
      IntPtr list = IntPtr.Zero;
      EnumWindows(delegate(IntPtr window, IntPtr data) {
        IntPtr view = FindWindowEx(window, IntPtr.Zero, "SHELLDLL_DefView", null);
        if (view != IntPtr.Zero) list = FindWindowEx(view, IntPtr.Zero, "SysListView32", null);
        return list == IntPtr.Zero;
      }, IntPtr.Zero);
      if (list == IntPtr.Zero) { Console.WriteLine("none"); return 0; }
      IntPtr done;
      SendMessageTimeout(list, 0x1016, IntPtr.Zero, IntPtr.Zero, 2, 3000, out done); // LVM_ARRANGE
      Console.WriteLine(done == IntPtr.Zero ? "refused" : "arranged");
      return 0;
    }
    return 2;
  }
}
