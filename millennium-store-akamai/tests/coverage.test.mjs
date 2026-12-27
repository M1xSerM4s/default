import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {driven,client,query} from './package.mjs';
import {picture} from '../webview/rules.ts';
const origin='https://steamcommunity.com';
const base='https://images.steamusercontent.com/ugc/13560700900787530535/139A6CCE68392396887103518E0361D86E6B4391/';
const art=base+'?ima=fit&impolicy=Letterbox&imcolor=%23000000&imw=322&imh=181&letterbox=true';
const bg=base+'?imw=200&&ima=fit&impolicy=Letterbox&imcolor=%23000000&letterbox=false';
const img='https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/730/library_600x900.jpg?t=1793054556';
const code=await driven();
const alt=s=>s.replace('images.','images.akamai.');
const pixel=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');
let browser;
before(async()=>browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',headless:true,args:["--force-effective-connection-type=4G"]}));
after(async()=>browser?.close());

async function page(t,path,body='',mode='ok') {
    const p=await browser.newPage({userAgent:'Valve Steam Client/1',viewport:{width:900,height:600}});
    const errors=[],urls=[],waiting=[];
    t.after(async()=>{await p.close();assert.deepEqual(errors,[])});
    p.on('pageerror',e=>errors.push(e.message));
    await p.route('**/*',async r=>{
        const u=r.request().url();
        if(r.request().resourceType()==='document')return r.fulfill({contentType:'text/html',body:'<body><a href="/app/620/">A</a>'+body+'</body>'});
        urls.push(u);
        if(u.startsWith(base)){
            if(mode==='hang')return;
            if(mode==='error'||mode==='slowAlt')return r.abort();
        }
        if(u.startsWith('https://images.akamai.') && mode==='slowAlt') {
            waiting.push(()=>r.fulfill({contentType:'image/png',body:pixel}).catch(()=>{}));return;
        }
        if(u.includes('shared.fastly.'))return;
        return r.fulfill({contentType:'image/png',body:pixel,headers:{'cache-control':'max-age=600'}});
    });
    await p.addInitScript(({code})=>{
        window.calls=0;window.access=true;window.reads=0;
        for(const proto of [Document.prototype,Element.prototype])for(const key of ['querySelectorAll','querySelector']){
            const old=proto[key];proto[key]=function(...args){window.reads++;return old.apply(this,args)};
        }
        (0,eval)(code);
    },{code});
    await p.goto(path.startsWith('https:')?path:origin+path,{waitUntil:'domcontentloaded'});
    return {p,urls,waiting};
}
const ready=p=>p.waitForFunction(()=>window.calls>0,null,{timeout:2500});
test('Workshop visible original timeout and CSS fallback keep exact queries, no offscreen or signed request',async t=>{
    const {p,urls}=await page(t,'/workshop/?l=russian',`<img width=322 height=181 src="${art}">
        <div class="itemPreviewHolder" onclick="void 0" style="background:url('${bg}') center center no-repeat;width:200px;height:160px"></div>
        <img width=40 height=40 src="${art}&sig=123"><img width=100 height=60 style="position:absolute;top:5000px" src="${art.replace('322','200')}">`,'hang');
    await ready(p);
    await p.waitForFunction(()=>document.images[0].fetchPriority==='high');
    assert.equal(await p.evaluate(()=>document.images[0].src),art);
    assert.ok(!urls.some(x=>x.includes('akamai')));
    await p.waitForFunction(()=>document.images[0].src.includes('akamai') && document.querySelector('div').style.backgroundImage.includes('akamai'),null,{timeout:14500});
    assert.equal(await p.evaluate(()=>document.images[0].src),alt(art));
    assert.match(await p.locator('div').getAttribute('style'),/200&&ima=fit/);
    assert.deepEqual([...new Set(urls.filter(x=>x.includes('akamai')))].sort(),[alt(art),alt(bg)].sort());
    assert.equal(await p.locator('a').getAttribute('href'),'/app/620/');
    await p.keyboard.press('Alt+Shift+KeyK');
    assert.match(await p.locator('body').innerText(),/Резерв применён\s*2/);
    await p.waitForFunction(()=>counts[12]===2,null,{timeout:1500});
    assert.deepEqual(await p.evaluate(()=>counts.slice(10,13)),[1,2,2]);
});
test('healthy CSS and IMG have no alternative traffic after deadline',async t=>{
    const {p,urls}=await page(t,'/workshop/',`<img width=80 height=80 src="${art}"><div class="itemPreviewHolder" style="width:80px;height:80px;background:url('${bg}')"></div>`);
    await ready(p);await p.waitForTimeout(9000);
    assert.deepEqual(urls.sort(),[art,bg].sort());
});
test('Workshop lazy priority affects browser scheduling before request, no forced eager fetch',async t=>{
    const {p,urls}=await page(t,'/workshop/browse/?appid=294100&l=russian');
    await ready(p);
    const session=await p.context().newCDPSession(p);
    const priorities=[];
    session.on('Network.requestWillBeSent',e=>{if(e.request.url===art)priorities.push(e.request.initialPriority)});
    await session.send('Network.enable');
    await p.evaluate(src=>{document.body.innerHTML=`<img width=320 height=181 style="position:absolute;top:2100px" loading="lazy" src="${src}">`},art);
    await p.waitForFunction(()=>document.images[0].fetchPriority==='high',null,{timeout:2500});
    assert.equal(urls.length,0);
    await p.evaluate(()=>window.scrollTo(0,1900));
    await p.waitForFunction(()=>document.images[0].naturalWidth>0);
    assert.deepEqual(priorities,['High']);
    assert.deepEqual(urls,[art]);
});
test('pause aborts delayed rescue, no writes from a late probe',async t=>{
    const {p,waiting}=await page(t,'/app/294100/guides/',`<img width=100 height=100 src="${art}" role="button">`,'slowAlt');
    await ready(p);await p.waitForTimeout(2000);assert.equal(waiting.length,1);
    await p.evaluate(()=>window.access=false);await p.waitForTimeout(1100);
    await waiting[0]();await p.waitForTimeout(150);
    assert.equal(await p.evaluate(()=>document.images[0].src),art);
});
test('game event: 4000 new cards during pause, no scans or loads, no leases, resume after last exit',async t=>{
    const c=await client();await c.advance(8);
    const {p,urls}=await page(t,'/workshop/');
    await p.exposeFunction('permit',()=>c.allowed());
    await p.evaluate(()=>window.access=()=>window.permit());
    await ready(p);c.emit('life',{nInstanceID:1,bRunning:true});
    await p.waitForTimeout(1150);
    const start=await p.evaluate(src=>{
        const start=[window.calls,window.reads];
        document.body.insertAdjacentHTML('beforeend',`<img data-delayed-image="${src}">`.repeat(4000));
        return start;
    },img);
    await p.waitForTimeout(5350);
    const [calls,reads,plain]=await p.evaluate(()=>[window.calls,window.reads,document.images[0].dataset.delayedImage]);
    assert.equal(calls-start[0],0);assert.equal(reads,start[1]);assert.equal(plain,img);assert.equal(urls.length,0);
    c.emit('life',{nInstanceID:1,bRunning:false});await c.advance(9);
    await p.waitForFunction(()=>document.images[0].dataset.delayedImage.includes('akamai'),null,{timeout:6500});
});
test('hidden tab stops its wakeups, fresh visible grant and lease loss',async t=>{
    const {p}=await page(t,'/app/620/screenshots/',`<img data-src="${img}">`);await ready(p);
    await p.evaluate(()=>{
        window.ticks=0;
        const schedule=window.setTimeout;
        window.setTimeout=(fn,ms)=>schedule(()=>{window.ticks++;fn()},ms);
        Object.defineProperty(document,'hidden',{configurable:true,value:true});
        document.dispatchEvent(new Event('visibilitychange'));
    });
    await p.waitForTimeout(2100);
    const a=await p.evaluate(()=>[window.calls,window.ticks]);
    await p.waitForTimeout(2000);
    assert.deepEqual(await p.evaluate(()=>[window.calls,window.ticks]),a);
    await p.evaluate(()=>{delete document.hidden;document.dispatchEvent(new Event('visibilitychange'))});
    await p.waitForFunction(()=>document.images[0].dataset.src.includes('akamai'));
    await p.evaluate(()=>window.access=()=>Promise.reject(new Error()));
    await p.waitForFunction(src=>document.images[0].dataset.src===src,img,{timeout:1500});
});
for(const route of ['/chat/','/id/example/edit/','https://store.steampowered.com/wishlist/?token=1','/id/sample/inventory/','/market/myhistory/','/tradeoffer/new/','/my/','/workshop/?token=1','/account/','/login/','/profiles/12345678901234567/edit/','/workshop/browse/?browsefilter=mysubscriptions']){
    test('no activation '+route,async t=>{
        const {p}=await page(t,route);await p.waitForTimeout(350);
        assert.equal(await p.evaluate(()=>window.calls),0);
    });
}
test('community, news, market: graphics only, sensitive and foreign attributes skipped',async t=>{
    const {p}=await page(t,'/app/620/');
    for(const url of ['/discussions/','/app/620/reviews/','/app/620/guides/','/market/','https://store.steampowered.com/news/app/620']){
        await p.goto(url.startsWith('https:')?url:origin+url);await ready(p);
        await p.evaluate(src=>document.body.innerHTML=`<a href="/app/620/">A</a><img data-src="${src}"><form><img data-src="${src}"></form><img data-src="${src}&token=1">`,img);
        assert.deepEqual(await p.evaluate(()=>[document.links[0].getAttribute('href'),...Array.from(document.images,i=>i.dataset.src)]),['/app/620/',picture(img,false),img,img+'&token=1']);
    }
});
async function desktop(t) {
    const {p}=await page(t,'https://steamloopback.host/',`<div class="vkanknXlxnc-"><img width=100 height=100 src="${img}"><img width=90 height=90 src="https://steamloopback.host/local.jpg"></div><img src="${img}">`);
    await p.evaluate(source=>{
        window.name="SP Desktop_uid0";
        const handler=fn=>({unregister(){}});
        const view=window.view={BrowserWindow:window,LocationPathName:'/browser',BIsOverlayPath:()=>false};
        window.App={LoginState:5,BHasCurrentUser:()=>true,GetCurrentUser:()=>({strSteamID:"76561"+"2".repeat(12)})};
        window.SteamClient={User:{RegisterForLoginStateChange:fn=>{window.syntheticLogin=fn;return handler(fn)}},GameSessions:{RegisterForAppLifetimeNotifications:fn=>{window.life=fn;return handler(fn)}},
            Apps:{GetActiveGameActions:async()=>[],RegisterForGameActionStart:handler,RegisterForGameActionEnd:handler}};
        window.appStore={m_bIsInitialized:true};
        window.SteamUIStore={GetShowingLockScreen:()=>false,RunningApps:[],IsAnyAppRunning:()=>false,GetFocusedWindowInstance:()=>view};
        window.__millennium_plugin_console_binding__=()=>{};
        const jsx=(type,props)=>({type,props});
        window.SP_REACT={useState:v=>[v,()=>{}],useEffect(){}};
        window.SP_JSX_FACTORY={jsx,jsxs:jsx};
        window.MILLENNIUM_API={pluginConfig:{get:async()=>undefined},definePlugin:fn=>fn,Field:'field',ToggleField:'toggle',
            Router:{WindowStore:{SteamUIWindows:[view]}}};
        window.Millennium={exposeObj(){}};
        window.MILLENNIUM_BACKEND_IPC={postMessage(){}};
        (0,eval)(source);
    },query('frontend:bundle.js'));
    return p;
}
function libraryLabel() {
    return JSON.stringify(Object.values(window.MILLENNIUM_SIDEBAR_NAVIGATION_PANELS)[0].content.type().props.children.slice(8,11));
}
test('desktop SDK fallback requires unique focused main window, non-overlay, active and visible root',async t=>{
    const p=await desktop(t);
    await p.evaluate(()=>{
        window.SteamUIStore.GetFocusedWindowInstance=()=>null;
        window.view.LocationPathName='/index.html';
        window.view.IsMainDesktopWindow=()=>true;
        window.view.IsOverlayWindow=()=>false;
    });
    await p.waitForTimeout(4900);
    assert.equal(await p.evaluate(()=>document.images[0].src),img);
    assert.doesNotMatch(await p.evaluate(libraryLabel),/Распознана/);
    await p.evaluate(()=>{
        window.view.IsOverlayWindow=()=>true;
        document.body.classList.add('Bxv-rzq11qA-');
    });
    await p.waitForTimeout(700);
    assert.equal(await p.evaluate(()=>document.images[0].src),img);
    await p.evaluate(()=>{
        window.view.IsOverlayWindow=()=>false;
        document.querySelector('div').style.display='none';
    });
    await p.waitForTimeout(700);
    assert.equal(await p.evaluate(()=>document.images[0].src),img);
    await p.evaluate(()=>{
        window.MILLENNIUM_API.Router.WindowStore.SteamUIWindows.push(window.view);
        document.querySelector('div').style.display='';
    });
    await p.waitForTimeout(700);
    assert.equal(await p.evaluate(()=>document.images[0].src),img);
    await p.evaluate(()=>window.MILLENNIUM_API.Router.WindowStore.SteamUIWindows.pop() && true);
    await p.waitForFunction(()=>document.images[0].src.includes('akamai'),null,{timeout:3000});
    await p.keyboard.press('Control+Shift+KeyK');
    assert.match(await p.locator('body').innerText(),/Замены обложек\s*1/);
    await p.evaluate(()=>window.view.LocationPathName='/browser');
    await p.waitForTimeout(650);
    const status=await p.evaluate(libraryLabel);
    assert.match(status,/Распознана.*"children":1.*Замены обложек/);
    assert.doesNotMatch(status,/https|Desktop|index|730|browser/);
});
test('built client library: desktop and route guards, visible online cover, game shutdown',async t=>{
    const p=await desktop(t);
    await p.waitForTimeout(4900);
    assert.equal(await p.evaluate(()=>document.images[0].src),img);
    await p.evaluate(()=>window.view.LocationPathName='/library/home');
    await p.waitForFunction(()=>document.images[0].src.includes('akamai'),null,{timeout:3000});
    assert.deepEqual(await p.evaluate(()=>Array.from(document.images,i=>i.src)),[picture(img,false),'https://steamloopback.host/local.jpg',img]);
    await p.keyboard.press('Alt+Shift+KeyK');
    assert.match(await p.locator('body').innerText(),/Замены обложек\s*1/);
    const n=await p.evaluate(src=>{
        window.life({bRunning:true,nInstanceID:1});
        const start=window.reads;
        document.body.firstElementChild.nextElementSibling.insertAdjacentHTML('afterbegin',`<img width=50 height=50 src="${src}">`.repeat(1000));
        return start;
    },img);
    await p.waitForTimeout(1000);
    assert.equal(await p.evaluate(()=>window.reads),n);
    assert.equal(await p.evaluate(()=>document.images[0].src),img);
});
test('economy artwork requires market and exact path, no tokens, signatures, avatars or video',()=>{
    const url='https://community.fastly.steamstatic.com/economy/image/'+'A'.repeat(150);
    assert.equal(picture(url,false),null);
    assert.equal(picture(url,false,true),url.replace('fastly','akamai'));
    for(const u of [url+'?signature=1',url+'/../other',url.replace('.com/','.com.evil/'),url.replace('community','avatars'),art,art+'&sig=1',img+'.mpd',img+'&token=1'])
        assert.equal(picture(u,false,true),null);
});
for(const mode of ['steam','fastly'])test('Workshop never invents or forces a backup in '+mode,async t=>{
    const {p,urls}=await page(t,'/workshop/','','error');
    await ready(p);await p.evaluate(cdn=>window.cdn=cdn,mode);await p.waitForTimeout(500);
    await p.evaluate(src=>{const im=new Image(100,60);im.src=src;document.body.append(im);},art);
    await p.waitForTimeout(1750);
    assert.deepEqual(urls,[art]);
    assert.deepEqual(await p.evaluate(()=>counts.slice(11,13)),[0,0]);
    await p.keyboard.press('Control+Shift+KeyK');
    assert.match(await p.locator('aside').innerText(),/Проверки резерва\s*—/);
});
test('library failure restored only once and live panel reflects both actions',async t=>{
    const p=await desktop(t);
    await p.route('https://shared.akamai.steamstatic.com/**',r=>r.abort());
    await p.evaluate(()=>window.view.LocationPathName='/library/home');
    await p.waitForTimeout(5100);
    await p.keyboard.press('Control+Shift+KeyK');
    await p.waitForTimeout(650);
    assert.equal(await p.evaluate(()=>document.images[0].src),img);
    assert.match(await p.locator('aside').innerText(),/Замены обложек\s*1\s*Возвраты обложек\s*1/);
});
test('STAR visible library aggregates and real clipboard in a separate focused Chromium window',async t=>{
    const p=await desktop(t);
    await p.context().grantPermissions(['clipboard-read','clipboard-write'],{origin:'https://steamloopback.host'});
    await p.evaluate(()=>{
        syntheticLogin('marker-private',5);
        window.view.LocationPathName='/library/home';
        function find(n,type,label){
            if(Array.isArray(n))return n.map(v=>find(v,type,label)).find(Boolean);
            if(!n?.props)return;
            if(n.type===type && (!label||n.props.children===label))return n.props;
            return find(n.props.children,type,label);
        }
        window.field=(label,type='button')=>find(Object.values(window.MILLENNIUM_SIDEBAR_NAVIGATION_PANELS)[0].content.type(),type,label);
        window.press=label=>{const b=field(label);if(!b||b.disabled)throw Error(label);b.onClick();};
        window.summaryText=()=>JSON.stringify(Object.values(window.MILLENNIUM_SIDEBAR_NAVIGATION_PANELS)[0].content.type());
    });
    await p.waitForFunction(()=>!field('Начать сбор').disabled,null,{timeout:8000});
    await p.evaluate(()=>{field(null,'select').onChange({currentTarget:{value:'steam'}});press('Начать сбор')});
    const base=img.replace('fastly','akamai').split('?')[0];
    let pending;
    await p.route('https://shared.akamai.steamstatic.com/**',r=>{
        const u=r.request().url();
        if(u.endsWith('=2')){pending=r;return;}
        if(u.endsWith('=3'))return r.abort();
        return r.fulfill({contentType:'image/png',body:pixel});
    });
    await p.evaluate(src=>{
        const root=document.querySelector('div.vkanknXlxnc-');
        root.replaceChildren();
        for(let i=1;i<=6;i++){
            const im=new Image(40,40);im.src=src+'?t='+i;
            if(i===4)im.hidden=true;
            if(i===5)im.style.cssText='position:absolute;top:4000px';
            if(i===6)im.style.visibility='hidden';
            root.append(im);
        }
        const local=new Image(40,40);local.src='/private-marker.jpg';root.append(local);
    },base);
    await p.waitForFunction(()=>document.images[0].naturalWidth && document.images[2].complete);
    await p.waitForTimeout(1350);
    await pending.fulfill({contentType:'image/png',body:pixel});
    await p.waitForFunction(()=>document.images[1].naturalWidth);await p.waitForTimeout(700);
    await p.evaluate(()=>press('Остановить для просмотра'));
    const opened=p.waitForEvent('popup');
    await p.evaluate(()=>{window.settingsPopup=window.open('about:blank','settings')});
    const popup=await opened;
    await popup.bringToFront();
    await p.evaluate(()=>{
        const doc=settingsPopup.document;
        const area=doc.createElement('textarea');doc.body.append(area);
        field(null,'textarea').ref(area);
        const copy=doc.createElement('button');copy.textContent='Копировать отчёт';
        copy.onclick=()=>press('Копировать отчёт');doc.body.append(copy);
        if(!field('Копировать отчёт').disabled)throw Error('copy available before preview');
        press('Показать отчёт');
        Object.defineProperty(navigator,'clipboard',{value:{writeText(){window.wrongRealm=true;throw Error()}}});
    });
    const preview=await popup.locator('textarea').inputValue();
    assert.match(preview,/Библиотека steam .*снимок=2\/0\/1 пик=2\/1\/1 замены=0 возвраты=0/);
    assert.doesNotMatch(preview,/marker|jpg|https|730|76561|library_/);
    await popup.locator('button').click();
    await p.waitForFunction(()=>summaryText().includes('Отчёт скопирован'),null,{timeout:2500});
    assert.equal(await popup.evaluate(()=>navigator.clipboard.readText()),preview);
    assert.equal(await p.evaluate(()=>!!window.wrongRealm),false);
    for(const denied of [true,false]){
        await popup.evaluate(denied=>{
            Object.defineProperty(navigator,'clipboard',{configurable:true,value:denied?{writeText:async()=>{throw Error('no')}}:undefined});
        },denied);
        await popup.locator('button').click();
        await p.waitForFunction(()=>summaryText().includes('Отчёт выделен'),null,{timeout:1500});
        assert.equal(await popup.locator('textarea').evaluate(el=>el.value.slice(el.selectionStart,el.selectionEnd)),preview);
        assert.doesNotMatch(await p.evaluate(()=>summaryText()),/Отчёт скопирован/);
    }
    await p.evaluate(()=>syntheticLogin('',0));
    assert.equal(await popup.locator('textarea').inputValue(),'');
    await popup.close();
});
