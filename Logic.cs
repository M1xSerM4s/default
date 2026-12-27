using System.Threading;
using System.Threading.Tasks;
using System.Runtime.InteropServices;
using System;
using System.Collections.Generic;
using System.Text.RegularExpressions;


internal static class Games
{
    public static bool Active(uint id) => id != 0 && id != 431960;
    public static bool Wallpaper(string name) =>
        Regex.IsMatch(name, @"^(wallpaper32|wallpaper64|wallpaper_engine|webwallpaper32|webwallpaper64)\.exe$",
            RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
    public static bool IsGame(string name, bool configured, bool steamGame, bool full)
        => !Wallpaper(name) && (configured || steamGame || full);
}

internal interface ISystem
{
    string BlockReason();
    IntPtr MainWindow();
    Activity Signals();
    Task<Page> Document(IntPtr window, CancellationToken token);
    void Open(IntPtr window, string target);
    long Now { get; }
}

internal sealed class MonitorLoop
{
    readonly ISystem system;
    // History buttons and ordinary visits look identical to UIA. A short
    // fixed lifetime covers missed Back steps without extending on each scan.
    const int Limit = 8;
    const long Lifetime = 150000;
    readonly List<KeyValuePair<string,long>> recent = new List<KeyValuePair<string,long>>(Limit);
    void Expire()
    {
        long now = system.Now;
        while (recent.Count > 0 && now - recent[0].Value >= Lifetime) recent.RemoveAt(0);
    }
    void Remember(string id)
    {
        Expire();
        recent.RemoveAll(entry => entry.Key == id);
        if (recent.Count == Limit) recent.RemoveAt(0);
        recent.Add(new KeyValuePair<string,long>(id, system.Now));
    }

    readonly System.Security.Cryptography.HMACSHA256 visits = new System.Security.Cryptography.HMACSHA256();
    string Visit(string key) => key == null ? null :
        Convert.ToBase64String(visits.ComputeHash(System.Text.Encoding.UTF8.GetBytes(key)));
    string handled;
    readonly object operation = new object();
    long lastDispatch = -10000;
    long? awaySince;
    string awayId;
    readonly Schedule schedule = new Schedule();
    string lastStatus = "Ожидание страницы каталога";
    CancellationTokenSource active;
    Task<Page> pending;

    // Even generations enable automatic reads. A rapid off/on also invalidates
    // an outstanding read, without resetting the independent game monitor.
    volatile int mode;
    int observedMode;
    const string ManualOnly = "Автопереходы выключены";
    bool CanRead => (observedMode & 1) == 0 && observedMode == mode;
    public void SetAutomatic(bool enabled)
    {
        lock (sync)
        {
            if (((mode & 1) == 0) == enabled) return;
            mode++;
            active?.Cancel();
        }
    }

    string Suspend(string status)
    {
        awaySince = null;
        schedule.Reset();
        return status;
    }

    // Keep game checks running even if a cross-process COM call is slow.
    // An abandoned call must finish before another UIA task can be started.
    Page Read(IntPtr window, int version)
    {
        using (var source = new CancellationTokenSource())
        {
            lock (sync)
            {
                if (paused || version != revision) return new Page(null, "Ручная пауза");
                if (!CanRead) return new Page(null, ManualOnly);
                active = source;
            }
            try
            {
                long started = system.Now;
                pending = system.Document(window, source.Token);
                while (!pending.IsCompleted && Task.WaitAny(new Task[]{pending}, 450) < 0)
                {
                    string stop = Check(version);
                    if (stop != null) return new Page(null, Suspend(stop));
                    if (!CanRead) return new Page(null, ManualOnly);
                    if (system.MainWindow() != window) return new Page(null, Suspend("Смена окна"));
                    if (system.Now - started >= 2700) return new Page(null, "Долгий ответ UIA");
                }
                if (version != revision || paused) return new Page(null, "Ручная пауза");
                if (!CanRead) return new Page(null, ManualOnly);
                Page result = pending.GetAwaiter().GetResult();
                pending = null;
                return system.Now - started >= 2700 ? new Page(null, "Долгий ответ UIA") : result;
            }
            finally
            {
                lock (sync) active = null;
                source.Cancel();
            }
        }
    }

    bool SameVisit(string url, string id)
    {
        if (handled == null) return false;
        if (id == handled) { awaySince = null; return true; }
        // Only a confirmed Steam page counts as leaving. Ignore redirects and blank frames.
        // A login, age gate or unsupported redirect must not re-arm navigation.
        if (id == null && !url.StartsWith("https://steamcommunity.com/", StringComparison.Ordinal))
        {
            awaySince = null;
            return false;
        }
        if (!awaySince.HasValue || awayId != id)
        {
            awaySince = system.Now;
            awayId = id;
            schedule.ConfirmLater(system.Now);
        }
        if (system.Now - awaySince.Value < 900) return true;
        handled = null;
        awaySince = null;
        return false;
    }
    readonly object sync = new object();
    long? quietSince;
    int checkedRevision;
    volatile int revision;
    volatile bool paused;
    public MonitorLoop(ISystem s) { system = s; }
    public void Pause(bool value)
    {
        lock (sync) { paused = value; revision++; active?.Cancel(); }
    }
    string Check(int version)
    {
        if (paused || revision != version) return "Ручная пауза";
        string reason = system.BlockReason();
        if (reason != null) { quietSince = null; return reason; }
        if (!quietSince.HasValue) quietSince = system.Now;
        if (system.Now - quietSince.Value < 4000) return "Ожидание 4 с после проверки";
        return paused || revision != version ? "Ручная пауза" : null;
    }
    public string Tick()
    {
        lock (operation) return lastStatus = Poll();
    }

    public const string Sent = "Запрос Akamai отправлен";
    public string Home() => Direct(Store.Home);

    // A click is never enqueued behind a slow UIA read. All navigation uses
    // the same game monitor and dispatch lock, including --home.
    public string Direct(string url)
    {
        int version = revision;
        if (paused) return "Ручная пауза";
        if (!Monitor.TryEnter(operation, 60)) return "Занято — повторите запрос";
        try
        {
            if (version != checkedRevision || version != revision || paused) return "Пауза — ожидание проверки";
            string target = Store.Rewrite(url, out var key);
            if (target == null) return "Недопустимый адрес";
            string id = Visit(key);
            if (system.Now - lastDispatch < 1200 || (schedule.Silent(system.Now) && handled == id))
                return "Запрос уже отправлен";
            if (pending != null) return "Ожидание завершения UIA";
            string stop = Check(version);
            if (stop != null) return Suspend(stop);
            return Dispatch(version, IntPtr.Zero, id, target);
        }
        catch (Exception)
        {
            quietSince = null;
            return Suspend("Пауза — ошибка проверки или запуска");
        }
        finally { Monitor.Exit(operation); }
    }

    string Dispatch(int version, IntPtr window, string id, string target)
    {
        string stop = Check(version);
        if (stop != null) return Suspend(stop);
        lock (sync)
        {
            if (paused || revision != version) return "Ручная пауза";
            if (window != IntPtr.Zero && !CanRead) return ManualOnly;
            if (window != IntPtr.Zero && system.MainWindow() != window) return "Смена окна";
            handled = id;
            awaySince = null;
            try
            {
                system.Open(window, "steam://openurl/" + target);
                Remember(id);
            }
            finally
            {
                lastDispatch = system.Now;
                schedule.Dispatched(lastDispatch);
            }
        }
        return Sent;
    }

    string Poll()
    {
        try
        {
            Expire();
            if (pending != null && pending.IsCompleted)
            {
                _ = pending.Exception;
                pending = null;
            }
            if (observedMode != mode)
            {
                observedMode = mode;
                awaySince = null;
                schedule.Reset();
            }
            int version = revision;
            if (checkedRevision != version)
            {
                checkedRevision = version;
                schedule.Reset();
                awaySince = quietSince = null;
            }
            string stop = Check(version);
            if (stop != null) return Suspend(stop);
            if (schedule.Silent(system.Now)) return "Запрос отправлен — ожидание Steam";
            if (!CanRead) return ManualOnly;
            if (pending != null) return "Долгий ответ UIA";
            IntPtr window = system.MainWindow();
            if (window == IntPtr.Zero) return Suspend("Ожидание главного окна Steam");
            if (!schedule.Due(system.Now, window, system.Signals())) return lastStatus;
            Page page = Read(window, version);
            string url = page.Url;
            if (url == null) { awaySince = null; return page.Status; }
            string target = Store.Rewrite(url, out var key);
            string id = Visit(key);
            if (SameVisit(url, id)) return id == handled ? "Страница уже проверена" : "Смена страницы";
            if (target == null) return "Ожидание страницы каталога";
            Expire();
            if (recent.Exists(entry => entry.Key == id))
            {
                // Keep the current visit stable even if its timer expires while
                // the user stays on the original, unmarked history entry.
                handled = id;
                return "Недавняя страница — без перехода";
            }
            if (target == url) { handled = id; Remember(id); return "Akamai уже указан"; }
            stop = Check(version);
            if (stop != null) return Suspend(stop);
            if (system.MainWindow() != window) return "Смена окна";
            Page confirmed = Read(window, version);
            if (confirmed.Url == null) return confirmed.Status;
            if (confirmed.Url != url)
            {
                schedule.ConfirmLater(system.Now);
                return "Окно или страница изменились";
            }
            return Dispatch(version, window, id, target);
        }
        catch (Exception)
        {
            awaySince = quietSince = null;
            return Suspend("Пауза — ошибка проверки или запуска");
        }
    }
}

internal sealed class ProcessTracker
{
    [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
    internal struct Entry
    {
        public int size, usage, pid;
        public IntPtr heap;
        public int module, threads, parent, priority, flags;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst=260)] public string name;
    }

    readonly Dictionary<int,string> tracked = new Dictionary<int,string>();
    public bool Update(Dictionary<int,Entry> processes, int steamPid, int full, HashSet<string> extra)
    {
        var next = new Dictionary<int,string>();
        var candidates = new List<Entry>();
        foreach (Entry e in processes.Values)
        {
            string name = e.name.ToLowerInvariant();
            bool client = name == "steam.exe" || name == "steamwebhelper.exe" ||
                name == "steamservice.exe" || name == "steamerrorreporter.exe" ||
                name == "steamerrorreporter64.exe" || name == "gameoverlayui.exe" ||
                name == "steam_monitor.exe" || name == "streaming_client.exe";
            if (client || name == "explorer.exe" || name == "shellexperiencehost.exe") continue;
            candidates.Add(e);
            string old;
            bool known = tracked.TryGetValue(e.pid, out old) && old == name;
            bool child = e.parent == steamPid && steamPid > 0;
            // A launcher can terminate between snapshots, leaving only its child.
            if (!processes.ContainsKey(e.parent) && tracked.ContainsKey(e.parent)) child = true;
            if (Games.IsGame(name, extra.Contains(name), child || known, e.pid == full))
                next[e.pid] = name;
        }
        // Keep descendants when a launcher closes.
        int count;
        do
        {
            count = next.Count;
            foreach (Entry e in candidates)
                if (next.ContainsKey(e.parent) && !Games.Wallpaper(e.name))
                    next[e.pid] = e.name.ToLowerInvariant();
        } while (count != next.Count);
        tracked.Clear();
        foreach (var pair in next) tracked.Add(pair.Key, pair.Value);
        return tracked.Count > 0;
    }
}
