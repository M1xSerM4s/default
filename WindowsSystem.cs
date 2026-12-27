using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using Interop.UIAutomationClient;
using Microsoft.Win32;
using Entry = ProcessTracker.Entry;

internal sealed class WindowsSystem : ISystem
{
    [StructLayout(LayoutKind.Sequential)]
    struct Rect { public int left, top, right, bottom; }
    [StructLayout(LayoutKind.Sequential)]
    struct MonitorInfo { public int size; public Rect bounds, work; public int flags; }

    [DllImport("kernel32")] static extern IntPtr CreateToolhelp32Snapshot(int flags, int pid);
    [DllImport("kernel32", CharSet=CharSet.Unicode, SetLastError=true)]
    static extern bool Process32First(IntPtr snapshot, ref Entry entry);
    [DllImport("kernel32", CharSet=CharSet.Unicode, SetLastError=true)]
    static extern bool Process32Next(IntPtr snapshot, ref Entry entry);
    [DllImport("kernel32")] static extern bool CloseHandle(IntPtr h);
    [DllImport("user32")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32")] static extern int GetWindowThreadProcessId(IntPtr h, out int pid);
    [DllImport("user32")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32")] static extern bool IsIconic(IntPtr h);
    [DllImport("user32")] static extern IntPtr GetWindow(IntPtr h, int cmd);
    [DllImport("user32", CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder text, int count);
    [DllImport("user32", CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder text, int count);
    [DllImport("user32")] static extern bool GetWindowRect(IntPtr h, out Rect r);
    [DllImport("user32")] static extern IntPtr MonitorFromWindow(IntPtr h, int flags);
    [DllImport("user32")] static extern bool GetMonitorInfo(IntPtr monitor, ref MonitorInfo info);
    [DllImport("user32", EntryPoint="GetWindowLongW")] static extern int Style(IntPtr h, int index);
    [DllImport("kernel32")] static extern IntPtr OpenProcess(int access, bool inherit, int pid);
    [DllImport("kernel32", CharSet=CharSet.Unicode)]
    static extern bool QueryFullProcessImageName(IntPtr process, int flags, StringBuilder path, ref int length);

    readonly Stopwatch time = Stopwatch.StartNew();
    public long Now => time.ElapsedMilliseconds;
    readonly HashSet<string> extra = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
    readonly ProcessTracker tracker = new ProcessTracker();
    Dictionary<int,Entry> processes;
    string steamPath, helperPath;
    int steamPid;

    public WindowsSystem()
    {
        string config = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "games.txt");
        try
        {
            foreach (string line in File.ReadAllLines(config, new UTF8Encoding(false,true)))
            {
                string item = line.Trim();
                if (item == "" || item.StartsWith("#")) continue;
                if (!item.EndsWith(".exe", StringComparison.OrdinalIgnoreCase) ||
                    item.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0) throw new FormatException();
                extra.Add(item);
            }
        }
        catch (FileNotFoundException) { }
    }

    static Dictionary<int,Entry> Snapshot()
    {
        var result = new Dictionary<int,Entry>();
        IntPtr h = CreateToolhelp32Snapshot(2, 0);
        if (h == new IntPtr(-1)) throw new InvalidOperationException();
        try
        {
            var entry = new Entry { size = Marshal.SizeOf(typeof(Entry)) };
            if (!Process32First(h, ref entry)) throw new InvalidOperationException();
            do { result.Add(entry.pid, entry); } while (Process32Next(h, ref entry));
            if (Marshal.GetLastWin32Error() != 18) throw new InvalidOperationException();
            return result;
        }
        finally { CloseHandle(h); }
    }

    static string ImagePath(int pid)
    {
        IntPtr p = OpenProcess(0x1000, false, pid); // limited query, no VM read
        if (p == IntPtr.Zero) throw new InvalidOperationException();
        try
        {
            int size = 32768;
            var path = new StringBuilder(size);
            if (!QueryFullProcessImageName(p, 0, path, ref size)) throw new InvalidOperationException();
            return path.ToString();
        }
        finally { CloseHandle(p); }
    }

    static int FullScreenPid()
    {
        IntPtr h = GetForegroundWindow();
        int pid;
        Rect r;
        var info = new MonitorInfo { size = Marshal.SizeOf(typeof(MonitorInfo)) };
        if (h == IntPtr.Zero || GetWindowThreadProcessId(h, out pid) == 0 ||
            !GetWindowRect(h, out r) || !GetMonitorInfo(MonitorFromWindow(h, 2), ref info))
            throw new InvalidOperationException();
        Rect m = info.bounds;
        return (Style(h,-16) & 0x00C00000) == 0 && r.left <= m.left && r.top <= m.top &&
            r.bottom >= m.bottom && r.right >= m.right ? pid : -1;
    }

    bool ProcessGame()
    {
        processes = Snapshot();
        int full = FullScreenPid();
        if (full != -1 && !processes.ContainsKey(full)) throw new InvalidOperationException();
        return tracker.Update(processes, steamPid, full, extra);
    }

    [DllImport("advapi32.dll", CharSet=CharSet.Unicode)]
    static extern int RegQueryValueEx(Microsoft.Win32.SafeHandles.SafeRegistryHandle key,
        string name, IntPtr reserved, out int type, out uint value, ref int size);

    static bool Running(RegistryKey key)
    {
        int size = 4, type;
        uint value;
        int error = RegQueryValueEx(key.Handle, "Running", IntPtr.Zero, out type, out value, ref size);
        if (error == 2) return false; // Never launched or no per-app signal.
        if (error != 0 || type != 4 || size != 4) throw new InvalidOperationException();
        return value != 0;
    }

    [DllImport("user32")] static extern IntPtr OpenInputDesktop(int flags, bool inherit, int access);
    [DllImport("user32")] static extern bool CloseDesktop(IntPtr desktop);
    [DllImport("user32", CharSet=CharSet.Unicode)]
    static extern bool GetUserObjectInformation(IntPtr h, int index, StringBuilder value, int bytes, out int needed);

    static bool Interactive()
    {
        IntPtr desktop = OpenInputDesktop(0, false, 1);
        if (desktop == IntPtr.Zero) return false;
        try
        {
            var name = new StringBuilder(256);
            return GetUserObjectInformation(desktop, 2, name, 512, out _) &&
                name.ToString().Equals("Default", StringComparison.OrdinalIgnoreCase) &&
                GetForegroundWindow() != IntPtr.Zero;
        }
        finally { CloseDesktop(desktop); }
    }

    public string BlockReason()
    {
        using (var root = Registry.CurrentUser.OpenSubKey(@"Software\Valve\Steam"))
        {
            if (root == null) return "Ожидание Steam";
            using (var active = root.OpenSubKey("ActiveProcess"))
                steamPid = (int)(active?.GetValue("pid") ?? 0);
            if (!Interactive()) return "Пауза — рабочий стол недоступен";
            bool processGame = ProcessGame();
            Entry steam;
            if (steamPid <= 0 || !processes.TryGetValue(steamPid, out steam) ||
                !steam.name.Equals("steam.exe", StringComparison.OrdinalIgnoreCase))
                return processGame ? "Пауза — игра или полный экран" : "Ожидание Steam";
            steamPath = ImagePath(steamPid);
            if (!string.Equals(steamPath, (root.GetValue("SteamExe") as string)?.Replace('/','\\'),
                    StringComparison.OrdinalIgnoreCase)) return "Пауза — путь Steam не подтверждён";
            helperPath = Path.Combine(Path.GetDirectoryName(steamPath), @"bin\cef\cef.win");
            if (processGame) return "Пауза — игра или полный экран";
            using (var apps = root.OpenSubKey("Apps"))
            {
                if (apps == null) return "Пауза — нет данных Apps";
                foreach (string key in apps.GetSubKeyNames())
                {
                    uint id;
                    if (!uint.TryParse(key, out id) || !Games.Active(id)) continue;
                    using (var app = apps.OpenSubKey(key))
                    {
                        if (app == null) throw new InvalidOperationException();
                        if (Running(app)) return "Пауза — игра Steam";
                    }
                }
            }
            object current = root.GetValue("RunningAppID");
            if (!(current is int)) return "Пауза — нет RunningAppID";
            return Games.Active(unchecked((uint)(int)current)) ? "Пауза — игра Steam" : null;
        }
    }

    public IntPtr MainWindow()
    {
        IntPtr h = GetForegroundWindow();
        int pid;
        var title = new StringBuilder(128);
        var cls = new StringBuilder(128);
        if (h == IntPtr.Zero || !IsWindowVisible(h) || IsIconic(h) || GetWindow(h,4) != IntPtr.Zero ||
            GetWindowThreadProcessId(h,out pid) == 0 || GetWindowText(h,title,128) == 0 ||
            title.ToString() != "Steam" || GetClassName(h,cls,128) == 0) return IntPtr.Zero;
        string c = cls.ToString();
        if (c != "SDL_app" && c != "SDL_Window" && c != "Chrome_WidgetWin_1" &&
            c != "Chrome_WidgetWin_0" && c != "vguiPopupWindow") return IntPtr.Zero;
        Entry e;
        if (!processes.TryGetValue(pid, out e)) return IntPtr.Zero;
        if (pid != steamPid && (e.parent != steamPid ||
            !e.name.Equals("steamwebhelper.exe", StringComparison.OrdinalIgnoreCase))) return IntPtr.Zero;
        string path = ImagePath(pid);
        if (pid == steamPid ? !path.Equals(steamPath, StringComparison.OrdinalIgnoreCase) :
            !path.Equals(helperPath + @"64\steamwebhelper.exe", StringComparison.OrdinalIgnoreCase) &&
            !path.Equals(helperPath + @"7x64\steamwebhelper.exe", StringComparison.OrdinalIgnoreCase) &&
            !path.Equals(helperPath + @"7\steamwebhelper.exe", StringComparison.OrdinalIgnoreCase))
            return IntPtr.Zero;
        return GetForegroundWindow() == h ? h : IntPtr.Zero;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct LastInput { public uint Size, Time; }
    [DllImport("user32")] static extern bool GetLastInputInfo(ref LastInput info);

    public Activity Signals()
    {
        var result = new Activity();
        var info = new LastInput { Size = 8 };
        if (GetLastInputInfo(ref info)) result.Input = info.Time;
        try
        {
            // Metadata only. File absence and rotation are normal.
            var log = new FileInfo(Path.Combine(Path.GetDirectoryName(steamPath), "logs", "webhelper_js.txt"));
            if (log.Exists) result.LogTime = log.LastWriteTimeUtc.Ticks;
        }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
        catch (System.Security.SecurityException) { }
        return result;
    }

    // A single outstanding MTA worker reads UIA. Use the Windows UIA COM API
    // because the .NET Framework wrapper lacks LegacyIAccessible.Value.
    IUIAutomation automation;
    sealed class Node : INode
    {
        readonly IUIAutomationElement element;
        readonly IUIAutomationTreeWalker walker;
        public Node(IUIAutomationElement e, IUIAutomationTreeWalker w)
        {
            element = e;
            walker = w;
        }
        public bool IsDocument => element.CurrentControlType == 50030; // UIA_DocumentControlTypeId
        public bool Visible
        {
            get
            {
                if (element.CurrentIsOffscreen != 0) return false;
                var rect = element.CurrentBoundingRectangle;
                return rect.right > rect.left && rect.bottom > rect.top;
            }
        }
        // Ignore default values. Unsupported properties return a non-string sentinel.
        public string Value => element.GetCurrentPropertyValueEx(30045, 1) as string;
        public string LegacyValue => element.GetCurrentPropertyValueEx(30093, 1) as string;
        public IEnumerable<INode> Children()
        {
            for (var child = walker.GetFirstChildElement(element); child != null;
                 child = walker.GetNextSiblingElement(child))
                yield return new Node(child, walker);
        }
    }

    public Task<Page> Document(IntPtr window, CancellationToken token)
    {
        return Task.Run(() => {
            token.ThrowIfCancellationRequested();
            if (GetForegroundWindow() != window) return new Page(null, "Смена окна");
            if (automation == null) automation = new CUIAutomation();
            return Page.Select(new Node(automation.ElementFromHandle(window), automation.RawViewWalker), token);
        }, token);
    }

    public void Open(IntPtr window, string target)
    {
        var start = new ProcessStartInfo(steamPath, "\"" + target + "\"") { UseShellExecute = false };
        if (!Interactive() || !ImagePath(steamPid).Equals(steamPath, StringComparison.OrdinalIgnoreCase) ||
            (window != IntPtr.Zero && GetForegroundWindow() != window)) throw new InvalidOperationException();
        using (Process p = Process.Start(start)) { }
    }
}
