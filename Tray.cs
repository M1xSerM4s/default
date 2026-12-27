using System;
using System.Drawing;
using System.IO.MemoryMappedFiles;
using System.Threading;
using System.Windows.Forms;
using System.Runtime.InteropServices;
using System.Text;

internal static class Tray
{
    const string Name = @"Local\SteamStoreAkamai_v1";
    static volatile string state = "Запуск";
    static volatile bool closing;
    [DllImport("kernel32")] static extern IntPtr GetStdHandle(int id);
    [DllImport("kernel32")] static extern uint GetFileType(IntPtr h);

    static void Report()
    {
        string message = "Утилита не запущена";
        try
        {
            using (var file = MemoryMappedFile.OpenExisting(Name+"Status",MemoryMappedFileRights.Read))
            using (var view = file.CreateViewAccessor(0, 512, MemoryMappedFileAccess.Read))
            {
                byte[] data = new byte[512];
                view.ReadArray(0, data, 0, data.Length);
                message = Encoding.Unicode.GetString(data).TrimEnd('\0');
            }
        }
        catch (System.IO.FileNotFoundException) { }
        catch (Exception) { message = "Статус недоступен"; }
        uint type = GetFileType(GetStdHandle(-11));
        if (type == 1 || type == 3)
        {
            byte[] bytes = Encoding.UTF8.GetBytes(message + Environment.NewLine);
            using (var output = Console.OpenStandardOutput()) output.Write(bytes,0,bytes.Length);
        }
        else MessageBox.Show(message, "Steam Store Akamai");
    }

    static void RequestExit()
    {
        EventWaitHandle signal;
        if (EventWaitHandle.TryOpenExisting(Name+"Exit", out signal))
            using (signal) signal.Set();
    }

    [STAThread]
    static void Main(string[] args)
    {
        if (args.Length != 0)
        {
            if (args.Length == 1 && args[0] == "--status") Report();
            else if (args.Length == 1 && args[0] == "--exit") RequestExit();
            return;
        }
        bool first;
        using (var mutex = new Mutex(true,Name,out first))
        {
            if (!first) { Report(); return; }
            Application.EnableVisualStyles();
            MonitorLoop loop;
            try { loop = new MonitorLoop(new WindowsSystem()); }
            catch (Exception) { MessageBox.Show("Проверьте games.txt и повторите запуск.", "Steam Store Akamai"); return; }
            using (var exit = new EventWaitHandle(false, EventResetMode.AutoReset, Name+"Exit"))
            using (var file = MemoryMappedFile.CreateNew(Name+"Status",512))
            using (var view = file.CreateViewAccessor())
            using (var menu = new ContextMenuStrip())
            using (var icon = new NotifyIcon())
            using (var timer = new System.Windows.Forms.Timer())
            {
                var label = new ToolStripMenuItem { Enabled = false };
                menu.Items.Add(label);
                var pause = new ToolStripMenuItem("Ручная пауза") { CheckOnClick = true };
                menu.Items.Add(pause);
                Action shutdown = () => { closing = true; loop.Pause(true); Application.ExitThread(); };
                menu.Items.Add("Выход", null, (s,e) => shutdown());
                icon.ContextMenuStrip = menu;
                string last = null;
                Action refresh = () => {
                    string current = pause.Checked ? "Ручная пауза" : state;
                    if (last == current) return;
                    last = current;
                    label.Text = current;
                    icon.Text = "Steam Store Akamai\n" + current;
                    icon.Icon = current.Contains("пауза") || current.Contains("Пауза") ?
                        SystemIcons.Warning : SystemIcons.Information;
                    byte[] bytes = Encoding.Unicode.GetBytes(current.PadRight(256,'\0'));
                    view.WriteArray(0,bytes,0,bytes.Length);
                };
                pause.CheckedChanged += (s,e) => { loop.Pause(pause.Checked); state = "Проверка"; refresh(); };
                refresh();
                icon.Visible = true;
                timer.Interval = 150;
                timer.Tick += (s,e) => { if (exit.WaitOne(0)) shutdown(); else refresh(); };
                timer.Start();
                var worker = new Thread(() => {
                    while (!closing) { state = loop.Tick(); Thread.Sleep(450); }
                }) { IsBackground = true };
                worker.SetApartmentState(ApartmentState.MTA);
                worker.Start();
                Application.Run();
                icon.Visible = false;
            }
        }
    }
}
