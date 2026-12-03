# Windows PowerShell 5.1, QA artifact only, interactive disposable session.
param([Parameter(Mandatory=$true)][string]$ExePath, [switch]$SeedLegacy, [switch]$NoRestart, [switch]$VerifyOverlay, [string]$EvidenceDirectory)
$ErrorActionPreference = 'Stop'
$exe = (Resolve-Path $ExePath).Path
$profileDir = Join-Path $env:APPDATA 'com.nexq.winqa'
$config = Join-Path $profileDir 'config.json'
$labels = ConvertFrom-Json '{"en":["Settings (Ctrl+,)","General","Interface language","English"],"zh-CN":["\u8bbe\u7f6e\uff08Ctrl+,\uff09","\u5e38\u89c4","\u754c\u9762\u8bed\u8a00","\u7b80\u4f53\u4e2d\u6587"],"ru":["\u041d\u0430\u0441\u0442\u0440\u043e\u0439\u043a\u0438 (Ctrl+,)","\u041e\u0431\u0449\u0438\u0435","\u042f\u0437\u044b\u043a \u0438\u043d\u0442\u0435\u0440\u0444\u0435\u0439\u0441\u0430","\u0420\u0443\u0441\u0441\u043a\u0438\u0439"],"de":["Einstellungen (Ctrl+,)","Allgemein","Oberfl\u00e4chensprache","Deutsch"]}'
$locales = @('system', 'en', 'zh-CN', 'ru', 'de')
if (-not [Environment]::UserInteractive) { throw 'UI Automation requires an interactive Windows session' }

Add-Type -AssemblyName WindowsBase, UIAutomationTypes, UIAutomationClient, System.Windows.Forms, System.Drawing
Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class NexQSmokeWin32 {
  [StructLayout(LayoutKind.Sequential)] public struct Rect { public int left, top, right, bottom; }
  [StructLayout(LayoutKind.Sequential)] public struct Point { public int x, y; }
  [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr w, ref Point p);
  [DllImport("user32.dll")] public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr c);
  [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr w);
  [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr w, out Rect r);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr w, out Rect r);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr w, IntPtr after, int x, int y, int width, int height, uint flags);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr w);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
}
'@
[void][NexQSmokeWin32]::SetThreadDpiAwarenessContext([IntPtr](-4))
New-Item -ItemType Directory -Force $profileDir | Out-Null
if ($SeedLegacy) { '{"uiLanguage":"ru","firstRunCompleted":true}' | Set-Content -LiteralPath $config -Encoding Ascii }
elseif (!(Test-Path -LiteralPath $config)) { '{"interfaceLanguage":"en","firstRunCompleted":true}' | Set-Content -LiteralPath $config -Encoding Ascii }
'{"auto_update":false}' | Set-Content -LiteralPath (Join-Path $profileDir 'nexq-settings.json') -Encoding Ascii

function Wait-For([scriptblock]$Probe, [string]$Description, [int]$Seconds = 25) {
  $until = (Get-Date).AddSeconds($Seconds)
  $lastError = ''
  do {
    try { $result = & $Probe; if ($result) { return $result } }
    catch { $lastError = $_.Exception.Message }
    Start-Sleep -Milliseconds 250
  } while ((Get-Date) -lt $until)
  throw "Timed out: $Description. Last error: $lastError"
}
function Read-Config { Get-Content -Raw -LiteralPath $config | ConvertFrom-Json }
function Find-Named($Root, [string]$Name, $ControlType = $null, [switch]$All) {
  $byName = [System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::NameProperty, $Name)
  if ($ControlType) {
    $byType = [System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::ControlTypeProperty, $ControlType)
    $byName = [System.Windows.Automation.AndCondition]::new([System.Windows.Automation.Condition[]]@($byName, $byType))
  }
  if ($All) { return $Root.FindAll([System.Windows.Automation.TreeScope]::Descendants, $byName) }
  $Root.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $byName)
}
function Pattern($Element, $Id) {
  $value = $null
  if ($Element.TryGetCurrentPattern($Id, [ref]$value)) { return $value }
}
function Patterns($Element) { ($Element.GetSupportedPatterns() | ForEach-Object { $_.ProgrammaticName }) -join ',' }
function Focus-Input($Element) {
  [void][NexQSmokeWin32]::SetForegroundWindow($script:hwnd)
  $Element.SetFocus()
  if ([NexQSmokeWin32]::GetForegroundWindow() -ne $script:hwnd) {
    throw "QA window cannot accept keyboard input; foreground belongs to another window"
  }
}
function Activate($Element) {
  $invoke = Pattern $Element ([System.Windows.Automation.InvokePattern]::Pattern)
  if ($invoke) { $invoke.Invoke(); return }
  $selection = Pattern $Element ([System.Windows.Automation.SelectionItemPattern]::Pattern)
  if ($selection) { $selection.Select(); return }
  Write-Host "UIA activation keyboard fallback for $($Element.Current.Name): $(Patterns $Element)"
  Focus-Input $Element
  [System.Windows.Forms.SendKeys]::SendWait('{ENTER}')
}
function Top-LevelWindows {
  $byPid = [System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::ProcessIdProperty, [int]$app.Id)
  $desktop = [System.Windows.Automation.AutomationElement]::RootElement
  $desktop.FindAll([System.Windows.Automation.TreeScope]::Children, $byPid)
}
function Launch-App {
  $script:app = Start-Process -FilePath $exe -WorkingDirectory (Split-Path $exe) -PassThru
  $excludedTitles = ConvertFrom-Json '["NexQ Overlay","NexQ \u60ac\u6d6e\u7a97","\u041e\u0432\u0435\u0440\u043b\u0435\u0439 NexQ","NexQ-Schwebefenster","NexQ \u2014 meeting detected","NexQ \u2014 \u68c0\u6d4b\u5230\u4f1a\u8bae","NexQ \u2014 \u0412\u0441\u0442\u0440\u0435\u0447\u0430 \u043e\u0431\u043d\u0430\u0440\u0443\u0436\u0435\u043d\u0430","NexQ \u2014 Meeting erkannt"]'
  $documentType = [System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::Document)
  try {
    $script:root = Wait-For {
      $app.Refresh()
      if ($app.HasExited) { throw "NexQ exited with $($app.ExitCode)" }
      $fallback = $null
      foreach ($candidate in (Top-LevelWindows)) {
        $info = $candidate.Current
        if (!$info.NativeWindowHandle -or $info.IsOffscreen -or $info.Name -match '(-siw$|devtools|debug)' -or $info.Name -in $excludedTitles) { continue }
        if ($info.Name -eq "NexQ") { return $candidate }
        if ($candidate.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $documentType)) { $fallback = $candidate }
      }
      return $fallback
    } 'visible NexQ launcher window'
  } catch {
    foreach ($candidate in (Top-LevelWindows)) {
      $info = $candidate.Current
      Write-Host "WINDOW CANDIDATE hwnd=$($info.NativeWindowHandle) offscreen=$($info.IsOffscreen) title='$($info.Name)' bounds=$($info.BoundingRectangle)"
    }
    throw
  }
  $script:hwnd = [IntPtr]$root.Current.NativeWindowHandle
  Write-Host "WINDOW process=$($app.Id) session=$($app.SessionId) hwnd=$hwnd title=$($root.Current.Name)"
}
function Stop-App {
  if ($script:app -and !$app.HasExited) { Stop-Process -Id $app.Id; $app.WaitForExit() }
}
function Set-Narrow([int]$TargetWidth = 700, [int]$TargetHeight = 500, [int]$Seconds = 25) {
  $client = New-Object NexQSmokeWin32+Rect
  $outer = New-Object NexQSmokeWin32+Rect
  if (![NexQSmokeWin32]::GetClientRect($hwnd, [ref]$client) -or ![NexQSmokeWin32]::GetWindowRect($hwnd, [ref]$outer)) {
    throw 'Could not measure launcher window'
  }
  $dpi = [NexQSmokeWin32]::GetDpiForWindow($hwnd)
  if (!$dpi) { throw 'Could not determine launcher DPI' }
  $w = [int][Math]::Round($TargetWidth * $dpi / 96) + ($outer.right - $outer.left) - $client.right
  $h = [int][Math]::Round($TargetHeight * $dpi / 96) + ($outer.bottom - $outer.top) - $client.bottom
  if (![NexQSmokeWin32]::SetWindowPos($hwnd, [IntPtr]::Zero, 0, 0, $w, $h, 0x16)) { throw 'Could not resize the QA launcher' }
  [void](Wait-For {
    $rect = New-Object NexQSmokeWin32+Rect
    if ([NexQSmokeWin32]::GetClientRect($hwnd, [ref]$rect)) {
      $width = [math]::Round($rect.right * 96 / $dpi)
      $height = [math]::Round($rect.bottom * 96 / $dpi)
      if ([math]::Abs($width - $TargetWidth) -le 8 -and [math]::Abs($height - $TargetHeight) -le 8) {
        Write-Host "VIEWPORT effective=${width}x${height} dpi=$dpi"
        return $true
      }
    }
  } "approximately ${TargetWidth}x${TargetHeight} logical launcher client area" $Seconds)
}
function Combo([string]$Locale) {
  $name = $labels.$Locale[2]
  Wait-For { Find-Named $root $name ([System.Windows.Automation.ControlType]::ComboBox) } "language combo '$name'"
}
function Open-General([string]$Locale) {
  $settingsName = $labels.$Locale[0]
  $generalName = $labels.$Locale[1]
  $gear = Wait-For { Find-Named $root $settingsName ([System.Windows.Automation.ControlType]::Button) } "Settings button '$settingsName'"
  Activate $gear
  $tab = Wait-For { Find-Named $root $generalName ([System.Windows.Automation.ControlType]::TabItem) } "General settings tab '$generalName'"
  Activate $tab
  Combo $Locale
}
function Report-Combo($Box, [string]$Locale) {
  $scroll = Pattern $Box ([System.Windows.Automation.ScrollItemPattern]::Pattern)
  if ($scroll) { $scroll.ScrollIntoView() }
  $r = $Box.Current.BoundingRectangle
  $win = $root.Current.BoundingRectangle
  if ($Box.Current.IsOffscreen -or $r.IsEmpty -or $r.Left -lt ($win.Left - 1) -or $r.Right -gt ($win.Right + 1) -or $r.Top -lt ($win.Top - 1) -or $r.Bottom -gt ($win.Bottom + 1)) {
    throw "Language selector falls outside launcher: locale=$Locale selector=$r window=$win"
  }
  Write-Host "COMBO locale=$Locale name='$($Box.Current.Name)' bounds=$r patterns=$(Patterns $Box)"
}
function Choose-Locale($Box, [string]$Locale) {
  $optionName = $labels.$Locale[3]
  $expand = Pattern $Box ([System.Windows.Automation.ExpandCollapsePattern]::Pattern)
  if ($expand) {
    try {
      $expand.Expand()
      Start-Sleep -Milliseconds 120
      $option = Find-Named $Box $optionName
      if (!$option) { $option = Find-Named $root $optionName ([System.Windows.Automation.ControlType]::ListItem) }
      if ($option) {
        $select = Pattern $option ([System.Windows.Automation.SelectionItemPattern]::Pattern)
        if ($select) {
          $select.Select()
          try { $expand.Collapse() } catch {}
          Start-Sleep -Milliseconds 500
          if ((Read-Config).interfaceLanguage -eq $Locale) { return }
        }
      }
    } catch {
      Write-Host "Combo provider could not select '$optionName': $($_.Exception.Message)"
    }
  }
  Write-Host "UIA combo keyboard fallback for '$optionName': $(Patterns $Box)"
  Focus-Input $Box
  $isOpen = $false
  try { $isOpen = $expand -and $expand.Current.ExpandCollapseState -eq 'Expanded' } catch {}
  if (!$isOpen) { [System.Windows.Forms.SendKeys]::SendWait('%{DOWN}') }
  $index = [Array]::IndexOf($locales, $Locale)
  [System.Windows.Forms.SendKeys]::SendWait(("{HOME}{DOWN $index}{ENTER}"))
}
function Save-DemoCapture([string]$FileName = 'launcher-demo-400x480.png') {
  if (!$EvidenceDirectory) { return }
  $window = New-Object NexQSmokeWin32+Rect
  if (![NexQSmokeWin32]::GetWindowRect($hwnd, [ref]$window)) { throw 'Could not read demo window bounds' }
  $screen = [System.Windows.Forms.SystemInformation]::VirtualScreen
  $bounds = [System.Drawing.Rectangle]::Intersect(
    $screen, [System.Drawing.Rectangle]::FromLTRB($window.left, $window.top, $window.right, $window.bottom))
  if ($bounds.Width -le 0 -or $bounds.Height -le 0) { throw "Demo window is outside the runner desktop: $bounds" }
  New-Item -ItemType Directory -Force $EvidenceDirectory | Out-Null
  $path = Join-Path (Resolve-Path $EvidenceDirectory).Path $FileName
  $bitmap = [System.Drawing.Bitmap]::new($bounds.Width, $bounds.Height)
  try {
    $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
    try { $graphics.CopyFromScreen($bounds.Location, [System.Drawing.Point]::Empty, $bounds.Size) }
    finally { $graphics.Dispose() }
    $bitmap.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
    Write-Host "DEMO capture=$path windowCrop=$bounds"
  } finally { $bitmap.Dispose() }
}
function In-DemoViewport($Element, $Viewport) {
  $info = $Element.Current
  return !$info.IsOffscreen -and !$info.BoundingRectangle.IsEmpty -and $Viewport.Contains($info.BoundingRectangle)
}
function Report-DemoElements($Viewport) {
  Write-Host "DEMO screen viewport=$Viewport"
  $names = @('Transcript', 'Assistant', 'Transcript panels', 'Assistant panels', 'Exit demo mode')
  foreach ($name in $names) {
    $matches = @(Find-Named $root $name -All)
    Write-Host "DEMO name='$name' matches=$($matches.Count)"
    foreach ($element in $matches) {
      $info = $element.Current
      Write-Host "DEMO element '$($info.Name)' type=$($info.ControlType.ProgrammaticName) id='$($info.AutomationId)' offscreen=$($info.IsOffscreen) bounds=$($info.BoundingRectangle) patterns=$(Patterns $element)"
    }
  }
}
function Verify-DemoAnswer($Viewport, $TabType) {
  $transcript = Find-Named $root 'Transcript' $TabType
  Focus-Input $transcript
  [System.Windows.Forms.SendKeys]::SendWait('{RIGHT}')
  $paneType = [System.Windows.Automation.ControlType]::Pane
  $intro = "For production monitoring of a Kafka-based data pipeline, I'd recommend a layered approach:"
  $answer = $null
  try {
    $answer = Wait-For {
      $pane = Find-Named $root 'Assistant' $paneType
      if ($pane -and (In-DemoViewport $pane $Viewport)) {
        $response = Find-Named $pane 'AI response content' $paneType
        if ($response -and (In-DemoViewport $response $Viewport)) { return $response }
      }
    } 'visible Assistant pane with AI response content' 10
    $answerBounds = $answer.Current.BoundingRectangle
    foreach ($name in @('Pipeline Monitoring Strategy', $intro)) {
      $textElement = Wait-For {
        Find-Named $answer $name -All | Where-Object { In-DemoViewport $_ $answerBounds } | Select-Object -First 1
      } "visible demo answer text '$name'" 5
      Write-Host "DEMO answer text='$name' bounds=$($textElement.Current.BoundingRectangle)"
    }
  } finally {
    try { Save-DemoCapture 'launcher-demo-assistant-400x480.png' }
    catch { Write-Warning "Assistant screenshot failed: $($_.Exception.Message)" }
    if ($answer) {
      Write-Host "DEMO answer pane bounds=$($answer.Current.BoundingRectangle)"
      $textType = [System.Windows.Automation.PropertyCondition]::new(
        [System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::Text)
      $elements = $answer.FindAll([System.Windows.Automation.TreeScope]::Descendants, $textType)
      foreach ($element in ($elements | Select-Object -First 10)) {
        $info = $element.Current
        Write-Host "DEMO text candidate='$($info.Name)' offscreen=$($info.IsOffscreen) bounds=$($info.BoundingRectangle)"
      }
    }
  }
  Write-Host 'PASS keyboard switch to the Assistant and visible demo answer'
}
function Verify-OverlayDemo {
  Choose-Locale (Combo 'de') 'en'
  [void](Wait-For { (Read-Config).interfaceLanguage -eq 'en' } 'English selected for demo')
  [void](Combo 'en')
  Activate (Wait-For { Find-Named $root 'Back to launcher' ([System.Windows.Automation.ControlType]::Button) } 'Back to launcher')
  $gear = Wait-For { Find-Named $root 'Settings (Ctrl+,)' ([System.Windows.Automation.ControlType]::Button) } 'English launcher'
  Focus-Input $gear
  [System.Windows.Forms.SendKeys]::SendWait('^+d')
  Activate (Wait-For { Find-Named $root 'Start Demo' ([System.Windows.Automation.ControlType]::Button) } 'Start Demo')
  [void](Wait-For { Find-Named $root 'Exit demo mode' ([System.Windows.Automation.ControlType]::Button) } 'active non-recording demo')
  # The demo renders the shared meeting layout inside the launcher HWND.
  Set-Narrow -TargetWidth 400 -TargetHeight 480 -Seconds 4
  $rect = New-Object NexQSmokeWin32+Rect
  $origin = New-Object NexQSmokeWin32+Point
  $dpi = [NexQSmokeWin32]::GetDpiForWindow($hwnd)
  if (!$dpi -or ![NexQSmokeWin32]::GetClientRect($hwnd, [ref]$rect) -or
      ![NexQSmokeWin32]::ClientToScreen($hwnd, [ref]$origin)) { throw 'Could not measure demo viewport' }
  $viewport = [System.Windows.Rect]::new($origin.x, $origin.y, $rect.right, $rect.bottom)
  Write-Host "DEMO viewport=$([math]::Round($rect.right * 96 / $dpi))x$([math]::Round($rect.bottom * 96 / $dpi)) host=launcher"
  $tabType = [System.Windows.Automation.ControlType]::TabItem
  try {
    [void](Wait-For {
      foreach ($name in @('Transcript', 'Assistant')) {
        $visible = @(Find-Named $root $name $tabType -All | Where-Object { In-DemoViewport $_ $viewport })
        if (!$visible.Count) { return $false }
      }
      return $true
    } 'both demo tabs visible inside the native launcher viewport' 10)
  } finally {
    try { Save-DemoCapture } catch { Write-Warning "Demo screenshot failed: $($_.Exception.Message)" }
    try { Report-DemoElements $viewport } catch { Write-Warning "Demo UIA diagnostics failed: $($_.Exception.Message)" }
  }
  Verify-DemoAnswer $viewport $tabType
  Activate (Find-Named $root 'Exit demo mode' ([System.Windows.Automation.ControlType]::Button))
  Write-Host 'PASS non-recording demo layout in the Windows launcher webview'
}
try {
  Launch-App
  $initial = Wait-For { (Read-Config).interfaceLanguage } 'initial saved language'
  if ($SeedLegacy -and $initial -ne 'ru') { throw "Legacy Russian migration returned '$initial'" }
  if ($initial -notin @('en', 'zh-CN', 'ru', 'de')) { throw "Provide a known initial preference; got '$initial'" }
  $box = Open-General $initial
  Set-Narrow
  Report-Combo $box $initial
  foreach ($locale in @('en', 'zh-CN', 'ru', 'de')) {
    if ((Read-Config).interfaceLanguage -ne $locale) { Choose-Locale $box $locale }
    [void](Wait-For { (Read-Config).interfaceLanguage -eq $locale } "saved language '$locale'")
    $box = Combo $locale
    Report-Combo $box $locale
    Write-Host "PASS selected $locale"
  }
  if (!$NoRestart) {
    Stop-App
    Launch-App
    if ((Read-Config).interfaceLanguage -ne 'de') { throw 'Restart did not preserve German' }
    Report-Combo (Open-General 'de') 'de'
    Write-Host 'PASS restart preserved German settings'
  }
  if ($VerifyOverlay) { Verify-OverlayDemo }
  Write-Host 'PASS NexQ Windows native UI Automation'
} finally {
  Stop-App
}
