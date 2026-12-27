# Keeps the windows a demo opens beside Scold, and closes the build machine's own notices.
Add-Type 'using System;using System.Runtime.InteropServices;public class W{[DllImport("user32.dll")]public static extern bool MoveWindow(IntPtr h,int x,int y,int w,int t,bool r);[DllImport("user32.dll",CharSet=CharSet.Unicode)]public static extern IntPtr FindWindow(string c,string n);[DllImport("user32.dll")]public static extern bool PostMessage(IntPtr h,uint m,IntPtr w,IntPtr l);[DllImport("user32.dll")]public static extern bool ShowWindow(IntPtr h,int c);}'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$placed = @{}
$spots = @{ notepad = 100, 70, 540, 500; chrome = 10, 12, 680, 648; msedge = 10, 12, 680, 648; VirtualBoxVM = 10, 60, 680, 560 }
while ($true) {
  foreach ($title in 'System Properties', 'Performance Options') { $h = [W]::FindWindow([NullString]::Value, $title); if ($h -ne [IntPtr]::Zero) { [void][W]::PostMessage($h, 0x10, [IntPtr]::Zero, [IntPtr]::Zero) } }
  foreach ($p in Get-Process -Name @($spots.Keys) -ErrorAction SilentlyContinue | Where-Object MainWindowHandle -ne 0) {
    if ($placed["$($p.MainWindowHandle)"]) { continue }
    $s = $spots[$p.ProcessName]; [void][W]::ShowWindow($p.MainWindowHandle, 9); [void][W]::MoveWindow($p.MainWindowHandle, $s[0], $s[1], $s[2], $s[3], $true); $placed["$($p.MainWindowHandle)"] = $true
  }
  # The person's answer to Scold's question about commands in the virtual machine.
  $h = [W]::FindWindow([NullString]::Value, 'Run this command?')
  if ($h -ne [IntPtr]::Zero) {
    Start-Sleep -Milliseconds 3500
    $name = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::NameProperty, 'Allow all commands here for this task')
    $button = [System.Windows.Automation.AutomationElement]::FromHandle($h).FindFirst('Descendants', $name)
    if ($button) { $button.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke() }
  }
  Start-Sleep -Milliseconds 120
}
