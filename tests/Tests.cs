using System;
using System.Collections.Generic;
using System.Linq;

sealed class Tests : ISystem
{
    const string Game = "https://store.steampowered.com/app/383870/Firewatch/";
    public long Now { get; set; }
    readonly HashSet<uint> running = new HashSet<uint>();
    string page = Game, opened;
    int reads, checks, opens, windows;
    int startAt, changeAt, loseAt, failAt, pauseAt;
    bool process;
    uint current;
    readonly MonitorLoop monitor;
    Tests() { monitor = new MonitorLoop(this); }
    public string BlockReason()
    {
        checks++;
        if (checks == failAt) throw new UnauthorizedAccessException();
        if (checks == startAt) current = 123;
        if (checks == pauseAt) monitor.Pause(true);
        return Games.Active(current) || running.Any(Games.Active) || process ? "game" : null;
    }
    public IntPtr MainWindow() => ++windows == loseAt ? IntPtr.Zero : new IntPtr(2);
    public string Document(IntPtr h) => ++reads == changeAt ? Game+"?new" : page;
    public void Open(IntPtr h, string target) { opens++; opened = target; }
    void At(long t) { Now = t; monitor.Tick(); }
    static int passed;
    static void Verify(bool ok,string name)
    {
        if (!ok) throw new Exception(name);
        Console.WriteLine("OK " + name);
        passed++;
    }
    static string Url(string s) => Store.Rewrite(s, out _);
    static void Main()
    {
        Verify(Url(Game) == Game+"?_cdn=akamai","append");
        Verify(Url(Game+"?x=%20&%5Fcdn=abc&x=z&_cdn=a#t?x") ==
            Game+"?x=%20&_cdn=akamai&x=z#t?x","preserve, deduplicate");
        Verify(Url(Game+"#x") == Game+"?_cdn=akamai#x","fragment");
        Verify(Url(Url(Game)) == Url(Game),"idempotence");
        foreach (var bad in new[]{"http://store.steampowered.com/app/1/",
            "https://store.steampowered.com.bad/app/1/", "https://store.steampowered.com@bad/app/1/",
            "https://store.steampowered.com/cart/", "https://store.steampowered.com/checkout/",
            "https://steamcommunity.com/id/user", "steam://openurl/"+Game,Game+"\" -flag",
            Game+"../cart",Game+"%2e./",Game+"%2f",Game+"\\",Game+"%00",Game+"\r",
            Game.Replace("383870","1a"),Game.Replace("383870","0"),Game.Replace("383870","１")})
            Verify(Url(bad)==null,"reject "+(passed-3));
        var f = new Tests();
        f.At(0); f.At(3999);
        Verify(f.reads==0,"startup cooldown");
        f.At(4000);
        Verify(f.opened=="steam://openurl/"+Url(Game),"Steam target");
        f.page=Url(Game); f.At(4500); f.page=Game; f.At(5000); f.At(60000);
        Verify(f.opens==1,"Back");
        f.page="https://store.steampowered.com/"; f.At(61000); f.page=Game; f.At(61500);
        Verify(f.opens==1,"brief redirect");
        f.page="https://store.steampowered.com/"; f.At(62000); f.At(63000); f.page=Game; f.At(64000);
        Verify(f.opens==2,"new visit");
        f = new Tests { page=Url(Game) }; f.At(0); f.At(4000); f.page=Game; f.At(5000);
        Verify(f.opens==0,"already Akamai and Back");
        f = new Tests { current=431960 };
        f.running.UnionWith(new uint[]{431960,1,2});
        f.At(0); f.At(5000); f.running.Remove(1); f.At(10000);
        Verify(f.reads==0 && f.windows==0,"start during game and multiple games");
        f.running.Remove(2); f.At(11000); f.process=true; f.At(14500);
        f.process=false; f.At(15000); f.At(18999);
        Verify(f.reads==0,"launcher handover");
        f.At(19000); Verify(f.opens==1,"resume with Wallpaper Engine");
        Verify(!Games.IsGame("Wallpaper64.exe",false,true,true),"wallpaper process");
        Verify(Games.IsGame("test.exe",true,false,false),"configured minimized");
        Verify(Games.IsGame("test.exe",false,false,true),"fullscreen");
        foreach(int step in new[]{3,4})
        {
            f = new Tests{startAt=step}; f.At(0); f.At(4000); f.At(9000);
            Verify(f.opens==0 && f.reads==step-2,"game race "+step);
        }
        f = new Tests{failAt=4}; f.At(0); f.At(4000); f.At(5000); f.At(8999);
        Verify(f.opens==0,"read failure");
        f.At(9000); Verify(f.opens==1,"recovery");
        f = new Tests{changeAt=2}; f.At(0); f.At(4000); Verify(f.opens==0,"changed document");
        foreach(int step in new[]{1,2,3})
        {
            f = new Tests{loseAt=step}; f.At(0); f.At(4000);
            Verify(f.opens==0,"lost focus "+step);
        }
        f = new Tests{pauseAt=4}; f.At(0); f.At(4000); f.At(9000);
        Verify(f.opens==0 && f.checks==4,"manual pause race and persistence");
        f.monitor.Pause(false); f.At(10000); f.At(14000);
        Verify(f.opens==1,"manual resume");
        var tracker = new ProcessTracker();
        var list = new Dictionary<int,ProcessTracker.Entry>();
        bool Scan(int full=-1) => tracker.Update(list,10,full,new HashSet<string>());
        list[10]=new ProcessTracker.Entry{pid=10,name="steam.exe"};
        list[11]=new ProcessTracker.Entry{pid=11,parent=10,name="steamwebhelper.exe"};
        list[12]=new ProcessTracker.Entry{pid=12,parent=10,name="wallpaper64.exe"};
        Verify(!Scan(12),"Steam helpers and Wallpaper Engine");
        list[13]=new ProcessTracker.Entry{pid=13,parent=10,name="launcher.exe"};
        Verify(Scan(),"launcher");
        list.Remove(13);
        list[14]=new ProcessTracker.Entry{pid=14,parent=13,name="game.exe"};
        Verify(Scan() && Scan(),"launcher replaced and game minimized");
        list.Remove(14);
        Verify(!Scan(),"last process ended");
        list[15]=new ProcessTracker.Entry{pid=15,name="external.exe"};
        Verify(Scan(15) && Scan(),"external fullscreen then minimized");
        list[15]=new ProcessTracker.Entry{pid=15,name="other.exe"};
        Verify(!Scan(),"PID reused by another program");
        Console.WriteLine(passed+" passed");
    }
}
