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

    // Message-only window. The sender can request only the fixed home action.
    // A synchronous, time-limited message cannot leave a queued URL behind.
    sealed class HomeWindow : NativeWindow, IDisposable
    {
        const string Title = "SteamStoreAkamai.Home.020";
        const int Request = 0x8000 + 123;
        static readonly IntPtr MessageOnly = new IntPtr(-3);
        readonly Func<string> home;

        [DllImport("user32", CharSet=CharSet.Unicode)]
        static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string cls, string title);
        [DllImport("user32", CharSet=CharSet.Unicode)]
        static extern IntPtr SendMessageTimeout(IntPtr h, int msg, IntPtr w, IntPtr l, uint flags, uint ms, out IntPtr result);

        public HomeWindow(Func<string> action)
        {
            home = action;
            CreateHandle(new CreateParams { Caption=Title, Parent=MessageOnly });
        }
        public static void Send()
        {
            IntPtr h = FindWindowEx(MessageOnly, IntPtr.Zero, null, Title);
            if (h != IntPtr.Zero)
                SendMessageTimeout(h, Request, new IntPtr(Environment.TickCount), IntPtr.Zero, 2, 800, out _);
        }
        protected override void WndProc(ref Message m)
        {
            if (m.Msg != Request) { base.WndProc(ref m); return; }
            uint elapsed = unchecked((uint)(Environment.TickCount - m.WParam.ToInt64()));
            if (elapsed <= 300 && !closing)
                m.Result = home() == MonitorLoop.Sent ? new IntPtr(1) : IntPtr.Zero;
        }
        public void Dispose() => DestroyHandle();
    }

    static string Ask()
    {
        using (var form = new Form {
            Text="Открыть игру или поиск через Akamai", ClientSize=new Size(460,130),
            StartPosition=FormStartPosition.CenterScreen, FormBorderStyle=FormBorderStyle.FixedDialog,
            MinimizeBox=false, MaximizeBox=false, AutoScaleMode=AutoScaleMode.Font })
        {
            var prompt = new Label { Text="AppID, ссылка на каталог Steam или название игры", AutoSize=true, Left=16, Top=16 };
            var input = new TextBox { Left=16, Top=41, Width=428, MaxLength=2048 };
            var open = new Button { Text="Открыть", Left=238, Top=84, Width=98, Height=30 };
            var cancel = new Button { Text="Отмена", Left=346, Top=84, Width=98, Height=30, DialogResult=DialogResult.Cancel };
            string target = null;
            open.Click += (s,e) => {
                target = Store.FromInput(input.Text);
                if (target == null)
                {
                    MessageBox.Show(form,"Укажите номер игры, название или публичную ссылку магазина без лишних параметров.","Проверьте ввод");
                    return;
                }
                form.DialogResult = DialogResult.OK;
            };
            form.Controls.AddRange(new Control[]{input,prompt,open,cancel});
            form.AcceptButton = open;
            form.CancelButton = cancel;
            return form.ShowDialog() == DialogResult.OK ? target : null;
        }
    }

    [STAThread]
    static void Main(string[] args)
    {
        if (args.Length != 0)
        {
            if (args.Length == 1 && args[0] == "--status") Report();
            else if (args.Length == 1 && args[0] == "--exit") RequestExit();
            else if (args.Length == 1 && args[0] == "--home") HomeWindow.Send();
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
            using (var home = new HomeWindow(loop.Home))
            using (var exit = new EventWaitHandle(false, EventResetMode.AutoReset, Name+"Exit"))
            using (var file = MemoryMappedFile.CreateNew(Name+"Status",512))
            using (var view = file.CreateViewAccessor())
            using (var menu = new ContextMenuStrip())
            using (var icon = new NotifyIcon())
            using (var timer = new System.Windows.Forms.Timer())
            {
                var label = new ToolStripMenuItem { Enabled = false };
                menu.Items.Add(label);
                Action<string> feedback = result => {
                    if (result != MonitorLoop.Sent)
                        icon.ShowBalloonTip(2500, "Переход не выполнен", result, ToolTipIcon.Info);
                };
                menu.Items.Add("Открыть магазин через Akamai", null, (s,e) => feedback(loop.Home()));
                menu.Items.Add("Открыть скидки", null, (s,e) => feedback(loop.Direct(Store.Specials)));
                menu.Items.Add("Открыть игру или поиск…", null, (s,e) => {
                    string target = Ask();
                    if (!closing && target != null) feedback(loop.Direct(target));
                });
                menu.Items.Add(new ToolStripSeparator());
                var automatic = new ToolStripMenuItem("Автопереходы") { CheckOnClick = true, Checked = true };
                automatic.CheckedChanged += (s,e) => loop.SetAutomatic(automatic.Checked);
                menu.Items.Add(automatic);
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
