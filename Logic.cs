using System.Threading;
using System.Threading.Tasks;
using System.Runtime.InteropServices;
using System;
using System.Collections.Generic;
using System.Text.RegularExpressions;

internal static class Store
{
    const string Prefix = "https://store.steampowered.com/app/";
    public static string Rewrite(string url, out uint id)
    {
        id = 0;
        if (url == null || url.Length > 8192 || !url.StartsWith(Prefix, StringComparison.Ordinal)
            || Regex.IsMatch(url, @"[\s\p{C}""\\<>]|%(?![0-9a-fA-F]{2})|%(?:00|0[aAdD]|22|5[cC])"))
            return null;
        int slash = url.IndexOf('/', Prefix.Length);
        if (slash < 0) return null;
        string number = url.Substring(Prefix.Length, slash - Prefix.Length);
        if (!Regex.IsMatch(number, "^[0-9]+$") || !uint.TryParse(number, out id) || id == 0)
            return null;

        int hash = url.IndexOf('#');
        string fragment = hash < 0 ? "" : url.Substring(hash);
        string body = hash < 0 ? url : url.Substring(0, hash);
        int q = body.IndexOf('?');
        string path = q < 0 ? body : body.Substring(0, q);
        foreach (string segment in path.Substring(slash).Split('/'))
        {
            string decoded = Uri.UnescapeDataString(segment);
            if (decoded == "." || decoded == ".." || decoded.IndexOfAny(new[]{'/', '\\', '%'}) >= 0)
                return null;
        }
        var parts = new List<string>();
        bool found = false;
        if (q >= 0 && q + 1 < body.Length)
        {
            foreach (string part in body.Substring(q + 1).Split('&'))
            {
                string key = Uri.UnescapeDataString(part.Split('=')[0]);
                if (key != "_cdn") parts.Add(part);
                else if (!found)
                {
                    parts.Add("_cdn=akamai");
                    found = true;
                }
            }
        }
        if (!found) parts.Add("_cdn=akamai");
        return path + "?" + string.Join("&", parts) + fragment;
    }
}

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
    uint handled;
    long? awaySince;
    uint awayId;
    readonly Schedule schedule = new Schedule();
    string lastStatus = "Ожидание страницы игры";
    CancellationTokenSource active;
    Task<Page> pending;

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
                    if (system.MainWindow() != window) return new Page(null, Suspend("Смена окна"));
                    if (system.Now - started >= 2700) return new Page(null, "Долгий ответ UIA");
                }
                if (version != revision || paused) return new Page(null, "Ручная пауза");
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

    bool SameVisit(string url, uint id)
    {
        if (handled == 0) return false;
        if (id == handled) { awaySince = null; return true; }
        // Only a confirmed Steam page counts as leaving. Ignore redirects and blank frames.
        if (!url.StartsWith("https://store.steampowered.com/", StringComparison.Ordinal) &&
            !url.StartsWith("https://steamcommunity.com/", StringComparison.Ordinal))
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
        handled = 0;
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
    public string Tick() => lastStatus = Poll();

    string Poll()
    {
        try
        {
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
            if (pending != null)
            {
                if (!pending.IsCompleted) return "Долгий ответ UIA";
                _ = pending.Exception;
                pending = null;
            }
            IntPtr window = system.MainWindow();
            if (window == IntPtr.Zero) return Suspend("Ожидание главного окна Steam");
            if (!schedule.Due(system.Now, window, system.Signals())) return lastStatus;
            Page page = Read(window, version);
            string url = page.Url;
            if (url == null) { awaySince = null; return page.Status; }
            uint id;
            string target = Store.Rewrite(url, out id);
            if (SameVisit(url, id)) return id == handled ? "Страница уже проверена" : "Смена страницы";
            if (target == null) return "Ожидание страницы игры";
            if (target == url) { handled = id; return "Akamai уже указан"; }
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
            stop = Check(version);
            if (stop != null) return Suspend(stop);
            lock (sync)
            {
                if (paused || revision != version) return "Ручная пауза";
                if (system.MainWindow() != window) return "Смена окна";
                handled = id;
                try { system.Open(window, "steam://openurl/" + target); }
                finally { schedule.Dispatched(system.Now); }
            }
            return "Запрос Akamai отправлен";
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
