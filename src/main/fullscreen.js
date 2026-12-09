// 全屏检测（Windows）：前台窗口铺满整个显示器时（游戏、全屏视频、演示）通知隐身
// 不依赖原生模块：常驻一个隐藏的 PowerShell，用 user32 API 每 2 秒查一次
const { spawn } = require('child_process');

const SCRIPT = `
$ErrorActionPreference = 'SilentlyContinue'
Add-Type @"
using System; using System.Runtime.InteropServices; using System.Text;
public class FS {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  [StructLayout(LayoutKind.Sequential)] public struct MI { public int cb; public RECT M; public RECT W; public uint F; }
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern IntPtr MonitorFromWindow(IntPtr h, uint f);
  [DllImport("user32.dll")] public static extern bool GetMonitorInfo(IntPtr m, ref MI i);
  [DllImport("user32.dll")] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
  public static int Check(uint self) {
    IntPtr h = GetForegroundWindow(); if (h == IntPtr.Zero) return 0;
    uint pid; GetWindowThreadProcessId(h, out pid); if (pid == self) return 0;
    StringBuilder c = new StringBuilder(64); GetClassName(h, c, 64); string cls = c.ToString();
    if (cls == "Progman" || cls == "WorkerW" || cls == "Shell_TrayWnd") return 0;
    RECT r; if (!GetWindowRect(h, out r)) return 0;
    MI mi = new MI(); mi.cb = Marshal.SizeOf(mi); if (!GetMonitorInfo(MonitorFromWindow(h, 2), ref mi)) return 0;
    return (r.L <= mi.M.L && r.T <= mi.M.T && r.R >= mi.M.R && r.B >= mi.M.B) ? 1 : 0;
  }
}
"@
while ($true) { [Console]::Out.WriteLine("FS:" + [FS]::Check(__PID__)); [Console]::Out.Flush(); Start-Sleep -Milliseconds 2000 }
`;

function start({ onChange, logger }) {
  if (process.platform !== 'win32') return { stop() {} };
  let proc, state = false, stopped = false;
  const launch = () => {
    const script = SCRIPT.replace('__PID__', String(process.pid));
    proc = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script], { windowsHide: true });
    let buf = '';
    proc.stdout.on('data', (d) => {
      buf += d.toString();
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (!line.startsWith('FS:')) continue;
        const fs = line === 'FS:1';
        if (fs !== state) { state = fs; onChange(fs); }
      }
    });
    proc.on('exit', () => { if (!stopped) setTimeout(launch, 10000); });
    proc.on('error', (e) => logger.warn('fullscreen watcher error', e.message));
  };
  launch();
  return { stop() { stopped = true; try { proc && proc.kill(); } catch (e) { /* 已退出 */ } } };
}

module.exports = { start, SCRIPT };
