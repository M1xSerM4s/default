using System.Threading;
using System.Threading.Tasks;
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
    int switchAt;
    bool process;
    string block;
    uint current;
    readonly MonitorLoop monitor;
    Tests() { monitor = new MonitorLoop(this); }
    public string BlockReason()
    {
        checks++;
        if (checks==switchAt) monitor.SetAutomatic(false);
        if (block != null) return block;
        if (checks == failAt) throw new UnauthorizedAccessException();
        if (checks == startAt) current = 123;
        if (checks == pauseAt) monitor.Pause(true);
        return Games.Active(current) || running.Any(Games.Active) || process ? "game" : null;
    }
    public IntPtr MainWindow() => ++windows == loseAt ? IntPtr.Zero : new IntPtr(2);
    sealed class Node : INode
    {
        public bool IsDocument { get; set; }
        public bool Visible { get; set; } = true;
        public string Value { get; set; }
        public string Fallback;
        public string LegacyValue => string.IsNullOrWhiteSpace(Value) ? Fallback : throw new Exception("Unexpected fallback");
        public INode[] Items;
        public IEnumerable<INode> Children() => IsDocument ? throw new Exception("Entered frame") : Items;
    }
    static Node Group(params INode[] items) => new Node { Items = items };
    static Node Doc(string url) => new Node { IsDocument=true, Value=url };
    Node tree, second;
    public Activity hints;
    public Activity Signals() => hints;
    public TaskCompletionSource<Page> slow;
    public CancellationToken lastToken;
    public Task<Page> Document(IntPtr h, CancellationToken token)
    {
        lastToken = token;
        if (slow != null) { reads++; return slow.Task; }
        return Task.FromResult(FakePage(h));
    }
    Page FakePage(IntPtr h)
    {
        reads++;
        if (reads == 2 && second != null) return Page.Select(second);
        return tree == null ? new Page(reads == changeAt ? Game+"?new" : page) : Page.Select(tree);
    }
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
        f.page="https://steamcommunity.com/"; f.hints.Input=1; f.At(61000); f.At(62300); f.page=Game; f.At(63200);
        Verify(f.opens==1,"brief redirect");
        f.page="https://steamcommunity.com/"; f.hints.Input=2; f.At(64200); f.At(65600); f.At(66500); f.page=Game; f.hints.Input=3; f.At(67000); f.At(68800);
        Verify(f.opens==1,"early return via community guarded");
        f.page="https://steamcommunity.com/"; f.At(155000); f.At(155900); f.page=Game; f.At(170000);
        Verify(f.opens==2,"new visit after guard expires");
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
        const string portal = "https://store.steampowered.com/app/620/Portal_2/";
        var shell = Doc("https://steamloopback.host");
        var store = Doc(portal);
        foreach(var pair in new[]{Group(store,shell),Group(shell,store)})
        {
            f = new Tests{tree=Group(pair)};
            f.At(0); f.At(4000); f.At(4800);
            Verify(f.opened=="steam://openurl/"+portal+"?_cdn=akamai" && f.opens==1,
                   "Portal 2 plus Steam shell in either order");
        }
        Verify(Page.Select(Group()).Status==Page.Absent,"no document");
        Verify(Page.Select(Group(shell)).Status==Page.Other,"shell alone");
        Verify(Page.Select(Group(shell,Doc(null))).Status==Page.NoValue,"missing Value");
        Verify(Page.Select(Group(store,Doc(null))).Url==null,"unreadable sibling");
        Verify(Page.Select(Group(store,Doc(Game))).Status==Page.Multiple,"two stores");
        Verify(Page.Select(Group(store,store)).Status==Page.Multiple,"duplicate visible stores");
        Verify(Page.Select(Group(Doc("https://store.steampowered.com.evil/app/1/"),shell)).Status==Page.Other,"exact store host");
        Verify(Page.Select(Group(Doc("https://steamcommunity.com/id/example"))).Url!=null,"community reset");
        var hidden = Doc(Game); hidden.Visible=false;
        Verify(Page.Select(Group(hidden,store)).Url==portal,"hidden store ignored");
        shell.Items = new INode[]{ store };
        Verify(Page.Select(Group(shell)).Status==Page.Other,"never descend into frames");
        var legacy = Doc(null); legacy.Fallback=portal;
        Verify(Page.Select(Group(shell,legacy)).Url==portal,"LegacyIAccessible fallback");
        var conflict = Group(store,Doc(Game));
        f = new Tests{tree=Group(store,shell),second=conflict};
        f.At(0); f.Now=4000;
        Verify(f.monitor.Tick()==Page.Multiple && f.opens==0,"ambiguity on recheck");
        f = new Tests{tree=Group(shell,Doc(""))};
        f.At(0); f.Now=4000;
        Verify(f.monitor.Tick()==Page.NoValue && f.opens==0,"status without URL");
        // Use a non-target document for the original idle and signal fixtures.
        const string home = "https://steamcommunity.com/";
        f = new Tests { page=Url(Game) };
        f.At(0);
        for(int t=4000;t<64000;t+=450) f.At(t);
        Verify(f.reads==5 && f.checks==135 && f.opens==0,"idle minute: 5 document scans / 134 active ticks");
        f = new Tests { page=home };
        f.At(0);
        for(int t=4000;t<64000;t+=450)
        {
            f.hints.Input=(uint)t;
            f.hints.LogTime=t;
            f.At(t);
        }
        Verify(f.reads<=27 && f.reads>=20,"continuous activity capped at 27 scans per minute");
        f = new Tests();
        f.At(0); f.At(4000);
        int prior=f.checks;
        for(int t=4450;t<14000;t+=450)
        {
            f.hints.Input=(uint)t;
            f.hints.LogTime=t;
            f.At(t);
        }
        f.At(13999);
        Verify(f.checks-prior==23 && f.reads==2 && f.opens==1,"10 seconds silent even with signals, game checks continue");
        f.At(14000);
        Verify(f.reads==3 && f.opens==1,"read after cooldown without duplicate");
        f = new Tests();
        f.At(0); f.At(4000); f.current=620; f.Now=4450;
        Verify(f.monitor.Tick()=="game" && f.reads==2,"game detected inside silence");
        f.current=0; f.At(4900); f.At(8900); f.At(13999);
        Verify(f.reads==2,"short game cannot shorten silence");
        f.At(14000); Verify(f.reads==3 && f.opens==1,"resume after silence and short game");
        f = new Tests();
        f.At(0); f.At(4000); f.current=620; f.At(4450); f.At(19000);
        f.page=portal; f.current=0; f.At(20000); f.At(23999);
        Verify(f.reads==2,"long game outlasts silence");
        f.At(24000); f.At(24900);
        Verify(f.opens==2 && f.opened=="steam://openurl/"+Url(portal),"resume after long game and confirm new visit");
        f = new Tests { page=home };
        f.At(0); f.At(4000); f.page=portal; f.At(15999);
        Verify(f.reads==1,"no signal does not trigger busy polling");
        f.At(16000);
        Verify(f.opens==1 && f.reads==3,"direct openurl without either signal");
        foreach(bool input in new[]{true,false})
        {
            f = new Tests { page=home };
            f.At(0); f.At(4000); f.page=portal;
            if (input) f.hints.Input=42; else f.hints.LogTime=42;
            for(int t=4450;t<=6250;t+=450) f.At(t);
            Verify(f.opens==1 && f.reads==3,input ? "input triggers read within 2.25 s" : "log metadata alone triggers direct URL");
        }
        f = new Tests { page=home };
        f.At(0); f.At(4000); f.page=portal; f.hints.Input=1; f.At(7000);
        f.page=Game; f.hints.Input=2; f.At(7450); f.At(7900);
        Verify(f.opens==1 && f.opened=="steam://openurl/"+Url(Game),"rapid hints coalesced to latest document");
        f = new Tests { page=Url(Game) };
        f.At(0); f.At(4000); f.page=portal; f.hints.Input=1; f.At(7000); f.At(7450);
        f.page=Game; f.At(8350); f.At(22000);
        Verify(f.opens==0,"brief visit and Back remain suppressed");
        f = new Tests { page=Url(Game) };
        f.At(0); f.At(4000); f.page=portal; f.hints.Input=1; f.At(7000); f.At(7450);
        f.page="https://store.steampowered.com/app/1/"; f.At(8350);
        Verify(f.opens==0,"different destination restarts visit confirmation");
        f.At(9250); Verify(f.opens==1 && f.opened=="steam://openurl/"+Url(f.page),"stable final destination confirmed");
        f = new Tests { page=home, loseAt=2 };
        f.At(0); f.At(4000); f.At(4450); f.page=portal; f.At(4900);
        Verify(f.opens==1,"focus return reads direct openurl without hint");
        f = new Tests { slow=new TaskCompletionSource<Page>(), startAt=3 };
        f.At(0); f.Now=4000;
        Verify(f.monitor.Tick()=="game" && f.lastToken.IsCancellationRequested,"game interrupts pending UIA after 450 ms");
        f.current=0; f.At(5000); f.At(9000);
        Verify(f.reads==1 && f.opens==0,"no overlapping requests while discarded read is pending");
        f.slow.SetResult(new Page(portal)); f.slow=null; f.page=Game; f.At(9450);
        Verify(f.opens==1 && f.opened=="steam://openurl/"+Url(Game),"late result discarded, fresh page revalidated");
        f = new Tests { page=home };
        f.At(0); f.At(4000); f.monitor.Pause(true); f.hints.Input=1; f.At(19000);
        Verify(f.reads==1,"manual pause suppresses fallback");
        f.monitor.Pause(false); f.At(19500); f.At(23500);
        Verify(f.reads==2,"manual resume resets schedule");
        const string root = Store.Home;
        int seq = 0;
        foreach (var route in new[]{"","search","search/","specials","specials/","sale/event_2026",
            "category/action/","tags/ru/%D0%A0%D0%9F%D0%93/","tags/en/Role%20Playing",
            "tags/pt-BR/Simulador/","genre/Free%20to%20Play","charts/","charts/topselling/RU/",
            "charts/mostplayed","bundle/12/Pack/","sub/1","app/620","app/620/Portal_2/"})
        {
            string address=root+route+"?l=russian&snr=1_4_4__125#top";
            string rewritten=Url(address);
            Verify(rewritten==root+route+"?l=russian&snr=1_4_4__125&_cdn=akamai#top" &&
                   Url(rewritten)==rewritten,"public route "+(++seq));
        }
        Verify(Url(root)==root+"?_cdn=akamai","exact home");
        Verify(Url(root+"?_cdn=one&l=english&%5fcdn=two#top")==root+"?_cdn=akamai&l=english#top","single marker");
        Verify(Url(root+"?%5Fcdn=akamai")==root+"?%5Fcdn=akamai","effective marker no reload");
        Verify(Url(root+"search/?term=Portal%202&tags=1%2C2#games")==root+"search/?term=Portal%202&tags=1%2C2&_cdn=akamai#games","search encoding preserved");
        foreach (var path in new[]{"account/","login/","profiles/123/","wishlist/","explore/","checkout/",
            "cart/","oauth/","agecheck/app/620/","app/620/ajaxgetdetails","sub/5/addfreelicense/",
            "search/ajax","sale/redirect","charts/login","licenses/","bundle/0/","category/../account",
            "search//","tags/en/%2E%2E","genre/test%252fcart","sale/a%2fb","sale/a%5Cb","sale/test%00",
            "app/123/foo/bar","?redirect=https%3A%2F%2Fevil.test","?access_token=test","?%74oken=x",
            "?sessionid=x","?key=test","?openid.return_to=x","?ticket=x","?returnurl=x","?auth=x",
            "?snr=%0d%0a","?l=test%2522","?x=foo%26token%3Dsecret","?term=steam%3A%2F%2Frun%2F1",
            "?term=https%3A%2F%2Fexample.org","?term=%22%20-run","#access_token=abc","#https://example.org",
            "search/?term=x;sessionid=y","?term=abcdefabcdefabcdefabcdefabcdefab","?unknown=x"})
            Verify(Url(root+path)==null && Store.FromInput(root+path)==null,"blocked catalog input "+(++seq));
        Verify(Store.FromInput("620")==root+"app/620/?_cdn=akamai","tray AppID");
        Verify(Store.FromInput("  Portal 2  ")==root+"search/?term=Portal%202&_cdn=akamai","tray search");
        Verify(Store.FromInput("Кот & Пёс")==root+"search/?term="+Uri.EscapeDataString("Кот & Пёс")+"&_cdn=akamai","unicode and ampersand");
        Verify(Store.FromInput(portal)==Url(portal),"tray catalog link");
        foreach(var bad in new[]{"","0","4294967296","steam://run/1","http://store.steampowered.com/","https://example.org",
            "https://store.steampowered.com.evil/","example.org","javascript:alert(1)","abc\nxyz","--foo \"test\""})
            Verify(Store.FromInput(bad)==null,"blocked tray input "+(++seq));
        string Key(string a) { Store.Rewrite(a,out var key); return key; }
        string one=root+"search/?term=Portal+2&tags=1";
        string two=root+"search/?term=Portal&tags=1";
        Verify(Key(one)==Key(root+"search?tags=1&term=Portal%202&snr=3&_cdn=akamai#top"),"canonical search");
        Verify(Key(one)!=Key(two) && Key(root)!=Key(root+"specials"),"distinct catalog visits");
        Verify(Key(portal)==Key(root+"app/620") && Key(portal)!=Key(root+"sub/620"),"ID scope");
        f = new Tests{page=root}; f.At(0); f.At(4000);
        Verify(f.opens==1 && f.opened=="steam://openurl/"+Url(root) && f.reads==2,"automatic home rechecked");
        f.page=Url(root); f.At(14000); f.page=root+"?snr=1"; f.At(27000);
        Verify(f.opens==1,"home marker stripped or Back");
        f = new Tests{page=Url(one)}; f.At(0); f.At(4000); f.At(18000);
        Verify(f.opens==0 && f.reads==2,"marked search no repeat");
        f.page=two; f.At(31000); f.page=one; f.At(31900);
        Verify(f.opens==0,"quick Back to search");
        f.page=two; f.At(45000); f.At(45900);
        Verify(f.opens==1 && f.opened=="steam://openurl/"+Url(two),"stable new search");
        f.page=one; f.At(56000); f.At(56900);
        Verify(f.opens==1,"recent search history guarded");
        f.page=home; f.At(160000); f.At(160900); f.page=one; f.At(175000);
        Verify(f.opens==2,"confirmed search revisit after expiry");
        Tests Ready()
        {
            var ready = new Tests { loseAt=1 };
            ready.At(0); ready.At(4000);
            return ready;
        }
        f=Ready();
        Verify(f.monitor.Home()==MonitorLoop.Sent && f.reads==0 && f.windows==1 &&
            f.opened=="steam://openurl/https://store.steampowered.com/?_cdn=akamai" && f.opens==1,"one direct home command without focus or UIA");
        f.monitor.Home(); f.monitor.Direct(Store.Specials); f.At(13999);
        Verify(f.opens==1 && f.reads==0,"double click and simultaneous automatic poll suppressed");
        f.page=root; f.At(14000); f.At(27000);
        Verify(f.opens==1,"manual visit protected after marker dropped");
        f=Ready(); f.monitor.Direct(Store.Specials);
        Verify(f.opened=="steam://openurl/"+Url(Store.Specials) && f.opens==1,"one direct specials");
        f=Ready(); f.monitor.Direct(Store.FromInput("Portal 2"));
        Verify(f.opens==1 && f.opened=="steam://openurl/"+Store.FromInput("Portal 2"),"one direct search");
        f=Ready(); f.monitor.Direct(root+"account/"); f.monitor.Direct(root+"?token=blocked");
        Verify(f.opens==0,"manual caller cannot bypass allowlist");
        f=new Tests(); f.At(0); f.Now=3999; f.monitor.Home();
        Verify(f.opens==0,"manual startup hold");
        f=Ready(); f.monitor.Pause(true); f.monitor.Home(); f.monitor.Pause(false); f.monitor.Home();
        Verify(f.opens==0,"manual pause and immediate unpause");
        f=Ready(); f.current=620; f.monitor.Home(); f.current=0; f.Now=5000; f.monitor.Home(); f.Now=8999; f.monitor.Home();
        Verify(f.opens==0,"manual game pause and recovery hold");
        f.page=home; f.At(9000);
        Verify(f.opens==0,"blocked home never queued");
        f=Ready(); f.startAt=f.checks+2; f.monitor.Home();
        Verify(f.opens==0,"game starts before manual dispatch");
        f=Ready(); f.pauseAt=f.checks+2; f.monitor.Home();
        Verify(f.opens==0,"manual pause before dispatch");
        f=Ready(); f.failAt=f.checks+2; f.monitor.Home();
        Verify(f.opens==0,"manual recheck error");
        foreach(string reason in new[]{"no Steam","desktop locked","unconfirmed path","unknown games"})
        {
            f=Ready(); f.block=reason; f.monitor.Home();
            Verify(f.opens==0,"direct blocked: "+reason);
        }
        f=new Tests(); f.At(0); f.At(4000); f.monitor.Home();
        Verify(f.opens==1 && f.opened=="steam://openurl/"+Url(Game),"auto wins simultaneous click only once");
        f=Ready();
        Parallel.For(0,12,i=>f.monitor.Home());
        Verify(f.opens==1,"concurrent home commands serialized");
        Verify(Key(Store.Specials)==Key(root+"search/?specials=1&snr=3"),"discount alias visit");
        f=new Tests{page=root}; f.At(0); f.At(4000); f.page=root+"agecheck/app/1/";
        f.At(15000); f.At(28000); f.page=root; f.At(42000);
        Verify(f.opens==1,"age gate cannot re-arm catalog redirect");
        f=Ready(); f.monitor.Direct(Store.FromInput("Portal 2"));
        f.page=root+"search/?term=Portal+2&displayterm=Portal%202&l=english";
        f.At(15000); f.At(16500);
        Verify(f.opens==1,"manual search normalized by Steam has no automatic reload");
        f=Ready(); f.monitor.Home(); f.page=Url(root); f.At(14000); f.At(28000);
        Verify(f.opens==1 && f.reads==2,"direct home remains single on marked page");
        const string rv = root+"app/3949040/RV_There_Yet/";
        Tests StartHistory()
        {
            var t = new Tests { page=Url(root) };
            t.At(0); t.At(4000);
            t.page=rv; t.At(17000); t.At(17900);
            return t;
        }
        f=StartHistory();
        Verify(f.opens==1 && f.opened=="steam://openurl/"+Url(rv),"marked home to RV sends one command");
        f.page=Url(rv); f.At(30000);
        f.page=rv; f.At(43000);
        f.page=Url(root); f.At(56000); f.At(56900);
        int beforeForward=f.reads;
        f.page=rv; f.At(70000); f.At(70900); f.At(84000);
        Verify(f.opens==1 && f.reads==beforeForward+3,"Back twice, Forward, wait over 10 seconds without redirect");
        f.page=Url(rv); f.At(97000); f.page=rv; f.At(110000);
        f.page=root; f.At(123000); f.At(123900);
        Verify(f.opens==1,"both directions protected even when home marker disappears");
        f.page=rv; f.At(167000); f.At(167900);
        Verify(f.opens==2,"RV new visit at 150 seconds, scans never extend lifetime");
        f=StartHistory();
        int beforeSilent=f.reads;
        f.page=Url(rv); f.At(18200); f.page=rv; f.At(20000); f.page=Url(root); f.At(27000);
        Verify(f.reads==beforeSilent,"fast Back transitions inside silence do not poll");
        f.At(28000); f.At(28900);
        f.page=rv+"?snr=2#media"; f.hints.Input=10; f.At(30500); f.At(31200); f.At(32100);
        Verify(f.reads==beforeSilent+4 && f.opens==1,"missed Back still protects Forward with different tracking");
        f.page=portal; f.At(46000); f.At(46900);
        Verify(f.opens==2 && f.opened=="steam://openurl/"+Url(portal),"unseen game still opens during history guard");
        f.page=rv; f.At(60000); f.At(60900); f.At(190000);
        Verify(f.opens==2,"no delayed navigation if user stays after expiry");
        f=StartHistory();
        f.current=123; f.At(30000); f.page=Url(root); f.At(44000);
        f.current=0; f.At(45000); f.At(49000); f.At(49900);
        f.page=rv; f.At(63000); f.At(63900);
        Verify(f.opens==1,"game pause preserves recent history protection");
        f.monitor.Pause(true); f.monitor.Direct(rv); f.At(70000);
        Verify(f.opens==1,"manual pause still blocks explicit history reopen");
        f.monitor.Pause(false); f.At(71000); f.At(75000);
        Verify(f.monitor.Direct(rv)==MonitorLoop.Sent && f.opens==2,"explicit tray reopen bypasses recent guard");
        f=Ready();
        string Item(int i) => root+"app/"+i+"/";
        for(int i=1;i<=9;++i) { f.Now+=2000; f.monitor.Direct(Item(i)); }
        f.page=Item(2); f.At(34000); f.At(34900);
        Verify(f.opens==9,"eight most recent visits retained");
        f.page=Item(1); f.At(48000); f.At(48900);
        Verify(f.opens==10 && f.opened=="steam://openurl/"+Url(Item(1)),"ninth entry evicts oldest");
        f=new Tests();
        f.monitor.SetAutomatic(false); f.At(0); f.At(4000); f.At(18000);
        Verify(f.windows==0 && f.reads==0 && f.checks==3,"manual-only mode monitors games without UIA");
        Verify(f.monitor.Home()==MonitorLoop.Sent && f.opens==1,"manual-only --home remains available");
        f.current=1; f.At(19000); f.monitor.Direct(portal); f.At(30000);
        Verify(f.opens==1 && f.reads==0,"manual-only mode blocks games");
        f.current=0; f.At(31000); f.At(34999); f.monitor.Direct(portal);
        Verify(f.opens==1,"manual-only game recovery delay preserved");
        f.At(35000); f.monitor.Direct(portal); f.At(47000);
        Verify(f.opens==2 && f.reads==0,"manual-only resumes without document reads");
        f.monitor.SetAutomatic(true); f.At(47500); f.At(48400);
        Verify(f.opens==3 && f.reads==3,"session switch re-enables automatic mode");
        f=new Tests { switchAt=4 }; f.At(0); f.At(4000); f.At(19000);
        Verify(f.reads==2 && f.opens==0,"switch off immediately before dispatch");
        f=new Tests { switchAt=3, slow=new TaskCompletionSource<Page>() };
        f.At(0); f.At(4000);
        Verify(f.lastToken.IsCancellationRequested && f.opens==0,"switch cancels outstanding UIA");
        f.slow.SetResult(new Page(rv)); f.slow=null; f.At(5000);
        Verify(f.reads==1 && f.monitor.Home()==MonitorLoop.Sent && f.opens==1,"cancelled result discarded, manual command allowed");
        f=StartHistory(); f.monitor.SetAutomatic(false); f.At(20000);
        f.monitor.SetAutomatic(true); f.At(26000);
        Verify(f.reads==4 && f.opens==1,"mode changes do not shorten 10 second UIA silence");
        Console.WriteLine(passed+" passed");
    }
}
