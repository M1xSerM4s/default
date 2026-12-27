import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {client,manager,query} from './package.mjs';
import {protocol} from './sdk.mjs';
import {chromium} from 'playwright-core';
const shop='https://store.steampowered.com/', workshop='https://steamcommunity.com/workshop/browse/?appid=10';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let browser;
before(async()=>browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',headless:true}));
after(()=>browser.close());
async function fixture(t,identity={},config){
    const p=await browser.newPage({userAgent:'Valve Steam Client/SteamUI'});
    let visits=0;
    const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');
    await p.route('**/*',r=>{
        if(r.request().resourceType()==='document'){
            visits++;
            return r.fulfill({contentType:'text/html',body:'<!doctype html><body><a href="/app/123/">A</a><img src="/fine"><img src="/hang"><img src="/bad"><img data-src="https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/620/header.jpg"><form><img src="/bad"></form></body>'});
        }
        if(r.request().url().endsWith('hang'))return;
        if(r.request().url().endsWith('fine'))return r.fulfill({contentType:'image/png',body:png});
        return r.abort();
    });
    await p.goto(shop,{waitUntil:'domcontentloaded'});
    const host=await browser.newBrowserCDPSession();
    const c=await client(config,identity),view=manager(c);
    c.ctx.Date=Date;await c.step(0);
    const m=c.ctx.MainWindowBrowserManager;
    const sessions=new Map(),calls=[],results=[],faults=[];
    const send=async(method,args,sid)=>{
        calls.push(method);
        try{
            if(method==='Target.getTargets')return await host.send(method,args);
            if(method==='Target.attachToTarget'){
                // Playwright routes flattened commands via the corresponding
                // CDPSession. Assert that this is the selected fixture page.
                const ch=await p.context().newCDPSession(p);
                assert.equal(args.flatten,true);
                assert.equal((await ch.send('Target.getTargetInfo')).targetInfo.targetId,args.targetId);
                sessions.set(args.targetId,ch);
                return {sessionId:args.targetId};
            }
            if(method==='Target.detachFromTarget'){
                const ch=sessions.get(args.sessionId);sessions.delete(args.sessionId);
                await ch?.detach();return {};
            }
            assert.ok(['Page.createIsolatedWorld','Runtime.callFunctionOn'].includes(method));
            if(method==='Page.createIsolatedWorld')assert.equal(args.worldName,'com.m1xserm4s.storeakamai.graphics.v41');
            if(method==='Runtime.callFunctionOn')assert.ok(args.executionContextId>0 || args.objectId);
            const result=await sessions.get(sid).send(method,args);
            if(args.objectId)results.push(result.result.value);
            return result;
        }catch(e){faults.push(e.message);throw e}
    };
    c.ctx.MILLENNIUM_API.MillenniumChromeDevToolsProtocol=protocol(send);
    t.after(async()=>{c.panel.onDismount();await host.detach();await p.close()});
    const tick=async()=>{await c.step();await sleep(90)};
    async function connect(){
        for(let i=0;i<9;i++){
            await tick();
            if(c.summary().includes('Подключена'))return;
        }
        assert.fail(c.logs.join(',')+faults.join(','));
    }
    await c.advance(7);
    assert.deepEqual(calls,[]);
    return {p,c,view,m,results,calls,sessions,connect,tick,visits:()=>visits};
}
test('STAR standalone client, no WebKit, isolated first document, image states and narrow panel',async t=>{
    const {p,c,connect,tick,calls,visits,results}=await fixture(t);
    await connect();
    assert.equal(visits(),1);
    assert.equal(await p.evaluate(()=>typeof window.MILLENNIUM_API),'undefined');
    assert.equal(await p.evaluate(()=>window[Symbol.for("com.m1xserm4s.storeakamai.graphics.v41")]),undefined);
    assert.equal(await p.locator('a').getAttribute('href'),'/app/123/?_cdn=akamai');
    await tick();
    assert.deepEqual(results.at(-1).slice(0,4),[0,1,1,1]);
    assert.equal(calls.filter(x=>x==='Target.getTargets').length,1);
    assert.equal(calls.filter(x=>x==='Page.createIsolatedWorld').length,1);
    await p.setViewportSize({width:270,height:430});
    await p.keyboard.press('Control+Shift+KeyK');
    assert.ok(await p.locator('aside').evaluate(el=>el.scrollWidth<=el.clientWidth && el.scrollHeight>el.clientHeight));
    assert.match(await p.locator('aside').innerText(),/Ожидают\s*1/);
    assert.match(c.summary(),/Магазин/);
    assert.doesNotMatch(c.logs.join(' '),/http|appid|\/app/);
    c.ctx.MainWindowBrowserManager.m_lastLocation.pathname="/settings/";
    await tick();
    const panel=await browser.newPage({viewport:{width:272,height:750}});
    t.after(()=>panel.close());
    // Render the packed JSX tree with its own style objects at minimum width.
    const result=await panel.evaluate(node=>{
        function mount(n,parent){
            if(Array.isArray(n))return n.forEach(x=>mount(x,parent));
            if(n==null || typeof n==='boolean')return;
            if(!n.props){parent.append(String(n));return;}
            const el=document.createElement(n.type);parent.append(el);
            for(const [k,v] of Object.entries(n.props.style||{}))el.style[k]=typeof v==='number'&&!['fontWeight','lineHeight'].includes(k)?v+'px':v;
            mount(n.props.children,el);
            if(n.props.value!==undefined)el.value=n.props.value;
            if(n.props.disabled)el.disabled=true;
        }
        mount(node,document.body);
        document.body.style.cssText="margin:0;background:#102033";
        const root=document.body.firstChild;
        const buttons=root.querySelectorAll('button');
        const top=[...buttons].find(el=>el.textContent.includes('Загружено'));
        const below=[...root.querySelectorAll('div')].find(el=>el.textContent==='Библиотека');
        if(top.getBoundingClientRect().bottom>670 || below.getBoundingClientRect().top<top.getBoundingClientRect().bottom)throw Error('order');
        if(root.innerText.includes('B1') || !root.innerText.includes('Прошлая сводка'))throw Error('inactive settings');
        return [root.clientWidth>=root.scrollWidth,root.scrollHeight>=root.clientHeight,
            buttons[0].getBoundingClientRect().bottom<buttons[1].getBoundingClientRect().top];
    },JSON.parse(JSON.stringify(c.panel.content.type())));
    assert.deepEqual(result,[true,true,true]);
    if(process.env.PANEL_DIR)await panel.screenshot({path:process.env.PANEL_DIR+'/settings.png'});
    await panel.setViewportSize({width:240,height:500});
    assert.ok(await panel.evaluate(()=>document.body.firstChild.scrollWidth<=document.body.firstChild.clientWidth));
});
test('same URL replacement, workshop, quick Back/Forward, cache events, no history edits',async t=>{
    const {p,c,m,connect,tick,visits}=await fixture(t);
    await connect();
    await p.reload({waitUntil:'domcontentloaded'});
    await connect();
    assert.equal(await p.locator('a').getAttribute('href'),'/app/123/?_cdn=akamai');
    await p.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})));
    assert.equal(await p.locator('a').getAttribute('href'),'/app/123/');
    await p.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
    await tick();
    assert.equal(await p.locator('a').getAttribute('href'),'/app/123/?_cdn=akamai');
    m.DisplayURL=workshop;m.m_bLoading=true;
    await p.goto(workshop,{waitUntil:'domcontentloaded'});
    await connect();
    assert.match(c.summary(),/Мастерская/);
    assert.match(await p.locator('img').nth(3).getAttribute('data-src'),/akamai/);
    assert.equal(visits(),3);
    const n=await p.evaluate(()=>history.length);
    await p.goBack({waitUntil:'domcontentloaded'});m.DisplayURL=shop;await c.step();
    await p.goForward({waitUntil:'domcontentloaded'});m.DisplayURL=workshop;
    await connect();
    assert.equal(await p.evaluate(()=>history.length),n);
    assert.match(c.summary(),/Мастерская/);
});
test('manual, game, signal loss, TTL removes leases and no further commands',async t=>{
    const {p,c,connect,tick,calls,sessions,results}=await fixture(t);
    await connect();c.manual(true);
    const n=calls.length;await c.advance(12);await sleep(920);
    assert.equal(calls.length,n);assert.equal(sessions.size,0);
    assert.equal(await p.locator('a').getAttribute('href'),'/app/123/');
    assert.match(c.summary(),/Прошлая сводка/);
    c.manual(false);await connect();
    assert.ok(results.at(-1)[13]>=2,"document counter retained across pause");
    c.emit('life',{nInstanceID:7,bRunning:true});
    const paused=calls.length;await c.advance(10);assert.equal(calls.length,paused);
    c.emit('life',{nInstanceID:7,bRunning:false});await c.advance(8);assert.equal(calls.length,paused);
    await connect();c.ready=false;await tick();
    const lost=calls.length;await c.advance(10);assert.equal(calls.length,lost);
});
test('manager, inactive window, privacy, duplicate targets, SDK loss and recovery',async t=>{
    const {p,c,m,view,tick,calls,connect}=await fixture(t);
    const api=c.ctx.MILLENNIUM_API;
    const sdk=api.MillenniumChromeDevToolsProtocol;
    delete api.MillenniumChromeDevToolsProtocol;
    await tick();assert.match(c.summary(),/A0/);
    api.MillenniumChromeDevToolsProtocol=sdk;await sleep(300);
    for(const path of ['login/','account/','?token=test','wishlist/id/example/edit/','app/1/?signature=x']){
        m.m_URL=shop+path;await tick();assert.match(c.summary(),/B3/);
    }
    m.m_URL=shop;view.IsOverlayWindow=()=>true;await tick();
    assert.match(c.summary(),/Главное окно не подтверждено/);view.IsOverlayWindow=()=>false;
    m.m_lastLocation.pathname='/library/home';await tick();assert.match(c.summary(),/Вкладка не активна/);
    assert.deepEqual(calls,[]);m.m_lastLocation.pathname='/browser/';
    const other=await browser.newPage();await other.route('**/*',r=>r.fulfill({body:'<body>second</body>',contentType:'text/html'}));
    await other.goto(shop);await tick();assert.match(c.summary(),/T1/);
    assert.deepEqual(calls,['Target.getTargets']);await other.close();
    await connect();
});
test('no unsafe entry points in shipped package',()=>{
    const code=query('frontend:bundle.js');
    assert.doesNotMatch(code,/__millennium_cdp|__private_|Runtime\.evaluate|Page\.(reload|navigate|setBypassCSP)|Network\.|WebSocket|\.prototype\.[a-z]+\s*=(?!=)/);
});
test('active address replacement, successful load, counter stability and auto panel',async t=>{
    const {p,c,connect,tick,results}=await fixture(t);
    c.toggle(true);
    await p.route('https://shared.fastly.steamstatic.com/**',()=>{});
    await p.route('https://shared.akamai.steamstatic.com/**',r=>r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/>'}));
    await connect();
    assert.equal(await p.locator('aside').count(),1);
    await p.evaluate(()=>{
        const img=document.createElement('img');
        img.src='https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/620/header.jpg';
        document.body.append(img);
    });
    await p.waitForFunction(()=>document.images[5]?.naturalWidth===8,null,{timeout:2000});
    await tick();await tick();
    assert.deepEqual(results.at(-1).slice(1,6),[2,1,1,1,1]);
    await p.evaluate(()=>document.images[5].remove());await tick();
    assert.deepEqual(results.at(-1).slice(1,6),[1,1,1,1,1]);
    await p.getByRole('button',{name:'Закрыть статистику'}).click();
    assert.equal(await p.locator('aside').count(),0);
});
test('guides first open, Back and Forward with different scroll fragments and no reload',async t=>{
    const {m,p,c,calls,connect,visits,tick}=await fixture(t);
    const guides='https://steamcommunity.com/app/10/guides/';
    m.DisplayURL=workshop+'#scrollTop=17';
    await p.goto(workshop,{waitUntil:'domcontentloaded'});await connect();
    assert.match(c.summary(),/Мастерская/);
    m.DisplayURL=guides;
    await p.goto(guides+'#scrollTop=0',{waitUntil:'domcontentloaded'});await connect();
    assert.match(c.summary(),/Руководства/);
    await p.goBack({waitUntil:'domcontentloaded'});m.DisplayURL=workshop;await connect();
    assert.match(c.summary(),/Мастерская/);
    await p.goForward({waitUntil:'domcontentloaded'});m.DisplayURL=guides+'#scrollTop=902';await connect();
    assert.match(c.summary(),/Руководства/);
    assert.equal(p.url(),guides+'#scrollTop=0');
    await p.keyboard.press('Alt+Shift+KeyK');
    const n=calls.length,loaded=visits();
    await p.evaluate(()=>location.hash='scrollTop=23');
    await tick();await p.goBack({waitUntil:'commit',timeout:3000});await tick();await p.goForward({waitUntil:'commit',timeout:3000});await tick();
    assert.equal(visits(),loaded);assert.equal(p.url(),guides+'#scrollTop=23');
    assert.equal(await p.locator('aside').count(),1);
    assert.deepEqual(calls.slice(n),Array(3).fill('Runtime.callFunctionOn'));
    await p.evaluate(()=>location.hash='scrollTop=7&token=x');await tick();
    assert.equal(await p.locator('aside').count(),0);
    assert.doesNotMatch(c.summary(),/Подключена/);
});
test('store live panel at 900p, keyboard help, scroll, changes without more calls',async t=>{
    const {p,c,m,connect,tick,calls}=await fixture(t);
    m.m_URL=shop+'?_cdn=akamai#scrollTop=15';
    await p.goto(shop+'?_cdn=akamai#scrollTop=1',{waitUntil:'domcontentloaded'});
    await p.setViewportSize({width:1600,height:900});
    await connect();await p.keyboard.press('Control+Shift+KeyK');
    const panel=p.locator('aside');
    assert.match(await panel.innerText(),/запрошен Akamai/);
    assert.ok(await panel.evaluate(el=>el.scrollHeight<=el.clientHeight && el.scrollWidth<=el.clientWidth));
    if(process.env.PANEL_DIR)await panel.screenshot({path:process.env.PANEL_DIR+'/live.png',timeout:1500});
    await p.keyboard.press('Tab');await p.keyboard.press('Enter');
    assert.match(await panel.innerText(),/из кэша/);
    assert.ok(await p.evaluate(()=>getComputedStyle(document.activeElement).outlineStyle==='solid'));
    await p.setViewportSize({width:360,height:420});
    const pos=await panel.evaluate(el=>{window.saved=el.querySelector('b');el.scrollTop=116;return el.scrollTop});
    const n=calls.length;
    await p.evaluate(()=>{document.images[1].src='/fine'});
    await p.waitForFunction(()=>document.images[1].naturalWidth);
    await tick();
    assert.equal(calls.length,n+1);
    assert.deepEqual(await panel.evaluate(el=>[el.scrollTop,window.saved===el.querySelector('b'),window.saved.textContent]),[pos,true,'2']);
    await p.keyboard.press('Escape');assert.equal(await panel.count(),0);
    m.m_lastLocation.pathname='/settings/';await tick();
    assert.match(c.summary(),/Прошлая сводка/);assert.doesNotMatch(c.summary(),/Подключена|B1|Последняя проблема/);
});
test('protected document and hidden desktop are dormant until route or visibility changes',async t=>{
    const {p,c,m,view,calls,connect,tick}=await fixture(t);
    await p.evaluate(()=>document.body.insertAdjacentHTML('afterbegin','<input type=password>'));
    await tick();assert.match(c.summary(),/D1/);
    const start=calls.length;
    await sleep(350);await c.advance(30);assert.equal(calls.length,start);
    await p.evaluate(()=>document.querySelector('input').remove());
    m.m_lastLocation={pathname:'/browser/'};
    await connect();
    view.BrowserWindow.document.hidden=true;
    await tick();const stopped=calls.length;await c.advance(30);assert.equal(calls.length,stopped);
    view.BrowserWindow.document.hidden=false;await connect();
});
for(const [name,url] of [['Профиль','https://steamcommunity.com/id/example/'],['Список желаемого',shop+'wishlist/']]){
    test(name+' only official cover images with no referrer or extra probes',async t=>{
        const {p,c,m,connect,tick,results}=await fixture(t);
        const cover='https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/620/header.jpg';
        const other=cover.replace('header','ss_not_a_cover');
        const requests=[];
        await p.route('https://shared.fastly.steamstatic.com/**',()=>{});
        await p.route('https://shared.akamai.steamstatic.com/**',r=>{
            requests.push([r.request().url(),r.request().headers().referer]);
            return r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/>'});
        });
        await p.goto(url+'#scrollTop=2',{waitUntil:'domcontentloaded'});
        await p.evaluate(({cover,other})=>{
            document.head.innerHTML="<style>img{width:80px;height:50px}</style>";
            document.body.innerHTML='<a href="/app/123/">A</a><img src="'+cover+'">'+
                '<img src="'+other+'"><img src="'+cover+'?sig=123"><img data-src="'+cover+'">'+
                '<img src="https://avatars.steamstatic.com/test.jpg"><form><img src="'+cover+'"></form>'+
                '<img src="'+cover+'" srcset="'+cover+' 1x"><div style="background:url('+cover+')"></div>'+
                '<img class="avatar" src="'+cover+'"><img src="'+cover.replace('shared.fastly','shared.fastly.evil')+'">';
        },{cover,other});
        m.m_URL=url;
        await connect();
        await p.waitForFunction(()=>document.images[0]?.naturalWidth===8,null,{timeout:2500});
        await tick();
        assert.deepEqual(requests,[[cover.replace('fastly','akamai'),undefined]]);
        assert.deepEqual(results.at(-1).slice(1,14),[1,0,0,1,1,0,0,0,0,0,0,0,0]);
        assert.equal(await p.locator('a').getAttribute('href'),'/app/123/');
        assert.equal(await p.locator('[src*="akamai"],[srcset*="akamai"],[data-src*="akamai"],[style*="akamai"]').count(),1);
        await p.keyboard.press('Alt+Shift+KeyK');
        const text=await p.locator('aside').innerText();
        assert.ok(text.includes(name));assert.doesNotMatch(text,/Резерв|Ссылки|Фоны|Приоритет|example|620/);
        assert.doesNotMatch(c.logs.join(' ')+c.summary(),/https:|example|steamcommunity|header.jpg/);
    });
}
test('STAR applies live CDN switches to pending media, leaves successful loads and history intact',async t=>{
    const {p,c,connect,tick,visits}=await fixture(t);
    const choose=async value=>{
        c.settings()[3].props.children[3].props.children[1].props.onChange({currentTarget:{value}});
        await connect();
    };
    const aka='https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1/header.jpg';
    const fast=aka.replace('akamai','fastly');
    const requests=[];
    await p.route('https://shared.*.steamstatic.com/**',r=>{
        requests.push(r.request().url());
        if(r.request().url().endsWith('?t=1'))return r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="3" height="3"/>'});
    });
    await connect();await choose('steam');
    await p.evaluate(src=>{
        for(const id of ['direct','ready','lazy','set']){
            const img=new Image();img.id=id;
            img.setAttribute(id==='lazy'?'data-src':id==='set'?'srcset':'src',src+(id==='ready'?'?t=1':id==='set'?' 1x':''));
            document.body.append(img);
        }
    },aka);
    await p.waitForFunction(()=>document.querySelector('#ready').naturalWidth>0,null,{timeout:2000});
    assert.equal(await p.locator('a').getAttribute('href'),'/app/123/');
    await choose('fastly');await tick();
    assert.equal(await p.locator('#direct').getAttribute('src'),fast);
    assert.equal(await p.locator('#set').getAttribute('srcset'),fast+' 1x');
    assert.equal(await p.locator('#lazy').getAttribute('data-src'),fast);
    assert.match(c.summary(),/Выбрано · Fastly/);
    assert.equal(await p.locator('a').getAttribute('href'),'/app/123/?_cdn=fastly');
    await choose('steam');await tick();
    assert.equal(await p.locator('a').getAttribute('href'),'/app/123/');
    assert.equal(await p.locator('#direct').getAttribute('src'),aka);
    assert.equal(await p.locator('#lazy').getAttribute('data-src'),aka);
    await choose('akamai');await tick();
    assert.equal(await p.locator('a').getAttribute('href'),'/app/123/?_cdn=akamai');
    assert.equal(requests.filter(s=>s.endsWith('?t=1')).length,1);
    assert.equal(visits(),1);
});
test('STAR real public URL forms, cache, srcset, lazy, CSS and live stats remain in sync',async t=>{
    const {p,c,connect,tick,results}=await fixture(t);
    const pic='https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/294100/76e0613b8197327299d5dbabb0a7fd7828a689a2/header.jpg';
    const ok=r=>r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="5" height="5"/>'});
    let finish;
    await p.route('https://shared.fastly.steamstatic.com/**',r=>{if(r.request().url().endsWith('?t=1'))return ok(r)});
    await p.route('https://shared.akamai.steamstatic.com/**',r=>{
        if(r.request().url().endsWith('?t=4'))finish=()=>ok(r);else return ok(r);
    });
    await p.evaluate(src=>{
        for(const url of [src+'?t=1',src.replace('fastly','akamai')+'?t=1']){
            const im=new Image();im.src=url;document.body.append(im);
        }
    },pic);
    await p.waitForFunction(()=>[...document.images].slice(-2).every(im=>im.naturalWidth));
    await connect();await tick();
    assert.deepEqual(results.at(-1).slice(14),[1,1,2,0,0,1,1]);
    assert.equal(results.at(-1)[4],0);
    await p.keyboard.press('Control+Shift+KeyK');
    await p.evaluate(src=>{
        const wrap=document.createElement('div');
        wrap.innerHTML='<img srcset="'+src+'?t=2 1x"><img data-src="'+src+'?t=3"><img src="'+src+'?t=4"><div style="width:55px;height:55px;background-image:url('+src+'?t=5)"></div>';
        document.body.append(wrap);
    },pic);
    for(let i=0;i<5;i++)await tick();
    const counts=results.at(-1);
    assert.deepEqual(counts.slice(4,10),[1,0,1,2,1,0]);
    assert.equal(counts[13],1);
    assert.equal(counts[18],1);
    await p.evaluate(()=>{const im=document.querySelector('img[data-src*="t=3"]');im.src=im.dataset.src;im.removeAttribute('data-src');});
    await finish();await tick();await tick();
    const report=results.at(-1);
    assert.equal(report[5],2);
    assert.deepEqual(report.slice(1,4),[6,1,1]);
    assert.equal(report[14]+report[15],5);
    const panel=await p.locator('aside').innerText();
    assert.match(panel,/Загрузка подтверждена\s*2/);
    assert.match(panel,/Загруженные фоны\s*1/);
    assert.match(panel,/Загружено\s*6/);
    assert.match(c.summary(),/Загрузка подтверждена/);
    await p.evaluate(()=>history.pushState({},'','/app/42/'));
    c.ctx.MainWindowBrowserManager.m_URL=shop+'app/42/';
    await connect();
    assert.equal(results.at(-1)[5],0);
    assert.equal(results.at(-1)[1],6);
});

const domains=['https://store.steampowered.com','https://steamcommunity.com'];
const cases=[
    ['Магазин',0,'/app/42/'],
    ['Каталог',0,'/explore/'],
    ['Мастерская',1,'/workshop/browse/?appid=42'],
    ['Сообщество',1,'/app/42/discussions/'],
    ['Площадка',1,'/market/'],
    ['Профиль',1,'/id/SyntheticMarker/'],
    ['Новости',0,'/news/'],
    ['Список желаемого',0,'/wishlist/id/SyntheticMarker/'],
    ['Руководства',1,'/app/42/guides/']
];
function lookup(node,type,label){
    if(Array.isArray(node))return node.map(n=>lookup(n,type,label)).find(Boolean);
    if(!node?.props)return;
    if(node.type===type && (!label || node.props.children===label))return node.props;
    return lookup(node.props.children,type,label);
}
async function logged(t,mode='steam'){
    let login;
    const id={app:{LoginState:5,BHasCurrentUser:()=>true,GetCurrentUser:()=>({strSteamID:'76561'+'1'.repeat(12)})},
        user:{RegisterForLoginStateChange(cb){login=cb;return {unregister(){}}}}};
    const env=await fixture(t,id,{get:async()=>mode,set:async()=>{}});
    const {c}=env;
    login('private-marker',5);
    const clipboard=[];
    c.ctx.navigator={clipboard:{writeText:()=>assert.fail('shared context')}};
    const ownerDocument={hasFocus:()=>true,defaultView:{navigator:{clipboard:{writeText:async v=>clipboard.push(v)}}}};
    const get=(type,label)=>lookup(c.settings(),type,label);
    function press(label){
        const b=get('button',label);assert.ok(b&&!b.disabled,label);b.onClick();
    }
    const start=()=>press('Начать сбор');
    async function exportLog(empty=false){
        press('Остановить для просмотра');
        const field={ownerDocument,isConnected:true,value:''};
        get('textarea').ref(field);
        assert.ok(get('button','Копировать отчёт').disabled);
        press('Показать отчёт');
        if(empty){assert.ok(get('button','Копировать отчёт').disabled);return field.value;}
        press('Копировать отчёт');await sleep(1);
        assert.equal(clipboard.at(-1),field.value);assert.match(c.summary(),/Отчёт скопирован/);
        assert.doesNotMatch(field.value,/SyntheticMarker|private-marker|steamstatic|https?:|steamcommunity|\.jpg|76561|token|header|example|\/app\//i);
        assert.deepEqual(c.logs,[]);
        return field.value;
    }
    return {...env,start,exportLog,get,press};
}
const staticArt='https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/42/header.jpg';
const okArt=r=>r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12"/>'});
for(const [name,host,path] of cases){
    test('STAR report, actual isolated page to preview and owner clipboard · '+name,async t=>{
        const {m,p,connect,tick,start,exportLog}=await logged(t);
        m.m_URL=domains[host]+path;
        await p.goto(m.m_URL,{waitUntil:'domcontentloaded'});
        let pending;
        await p.route('https://shared.fastly.steamstatic.com/**',r=>{
            const src=r.request().url();
            if(src.endsWith('?t=2')){pending=r;return;}
            if(src.endsWith('?t=3'))return r.abort();
            return okArt(r);
        });
        await connect();
        await p.evaluate(src=>{
            document.body.innerHTML='<div class="avatar">private-marker<img src="/avatar"></div><form><img src="'+src+'?t=90"></form><div data-chat><img src="'+src+'?t=91"></div>';
            for(let i=1;i<=3;i++){const im=new Image(50,50);im.src=src+'?t='+i;document.body.append(im);}
        },staticArt);
        await p.waitForFunction(()=>document.images[3].naturalWidth && document.images[5].complete);
        await tick();start();await tick();await tick();
        assert.ok(pending);await okArt(pending);
        await p.waitForFunction(()=>document.images[4].naturalWidth);
        await tick();await tick();
        const out=await exportLog();
        assert.equal(out.split('\n').length,3);
        assert.ok(out.includes(name+' steam '),out);
        assert.match(out,/ожидание_с=0\.5 снимок=2\/0\/1 пик=2\/1\/1/);
        assert.match(out,/замены=0 подтверждено=0 возвраты=0/);
        if(name==='Профиль'||name==='Список желаемого')assert.doesNotMatch(out,/наборы|ссылки|пробы|превью|приоритет/);
    });
}
test('STAR grouped report covers switches, baseline, no history, inactive and unsupported pages',async t=>{
    const {m,p,connect,tick,start,exportLog,get,press,view}=await logged(t);
    await connect();start();await tick();
    for(const path of ['/app/1/','/app/2/','/explore/','/app/1/']){
        m.m_URL=shop+path.slice(1);
        await p.evaluate(url=>history.pushState({},'',url),m.m_URL);
        await connect();
    }
    for(const value of ['fastly','akamai','steam']){
        get('select').onChange({currentTarget:{value}});await connect();await tick();
    }
    for(const path of ['/login/','/chat/','/checkout/','/account/','/tradeoffer/','/?token=SyntheticMarker']){
        m.m_URL=shop+path.slice(1);await tick();
    }
    m.m_URL=shop+'news/';view.BrowserWindow.document.hidden=true;await tick();
    const report=await exportLog();
    assert.deepEqual(report.split('\n').slice(2).map(s=>s.split(' ').slice(0,2).join(' ')),
        ['Магазин akamai','Магазин fastly','Магазин steam','Каталог steam']);
    assert.doesNotMatch(report,/ссылки=[1-9]|Сбой|Новости/);
    press('Стереть');start();await tick();
    const empty=await exportLog(true);assert.match(empty,/Нет подтверждённых данных/);
});
for(const route of [workshop,domains[1]+'/app/42/guides/',domains[1]+'/app/42/screenshots/'])test('STAR normal, stalled, failed and rescued previews · '+route.split('/').at(-2),async t=>{
    const {m,p,connect,tick,start,exportLog,results}=await logged(t,'akamai');
    const base='https://images.steamusercontent.com/ugc/1/'+'B'.repeat(40)+'/?ima=fit&impolicy=Letterbox&imcolor=%23000000&imw=';
    const urls=[];
    await p.route('https://images.steamusercontent.com/**',r=>{
        const u=r.request().url();urls.push(u);
        if(u.includes('=321&'))return;
        if(u.includes('=322&'))return r.abort();
        return okArt(r);
    });
    await p.route('https://images.akamai.steamusercontent.com/**',okArt);
    m.m_URL=route;await p.goto(route,{waitUntil:'domcontentloaded'});await connect();
    assert.equal(results.at(-1).length,21);
    start();await tick();
    await p.evaluate(base=>{
        document.body.replaceChildren();
        for(const w of [320,321,322]){
            const im=new Image(90,80);im.src=base+w+'&imh=181&letterbox=true';document.body.append(im);
        }
    },base);
    await p.waitForFunction(()=>document.images[0].naturalWidth && document.images[2].complete);
    await tick();assert.deepEqual(results.at(-1).slice(-3),[1,1,1]);
    for(let i=0;i<6;i++){await sleep(210);await tick();}
    assert.deepEqual(results.at(-1).slice(-3),[2,1,0]);
    const out=await exportLog();
    assert.match(out,/превью=2\/1\/0 пик_превью=2\/1\/1/);
    assert.match(out,/приоритет=[1-3] пробы=1 резерв=1/);
    assert.equal(urls.length,3);assert.doesNotMatch(out,/ugc|BBBB|steamusercontent/);
    await tick();assert.equal(results.at(-1).length,21);
});
test('STAR unchanged first snapshot, no counters from prior consent, no errors on normal exit',async t=>{
    const {c,p,m,start,exportLog,connect,tick,press}=await logged(t,'akamai');
    await connect();start();await tick();await tick();
    const text=await exportLog();
    assert.match(text,/Магазин akamai сек=0.5 .*нет подходящих изображений в снимке/);
    assert.match(text,/ссылки=0/);
    press('Стереть');start();
    await p.goto(shop,{waitUntil:'domcontentloaded'});await tick();
    m.m_lastLocation.pathname='/settings/';await tick();
    const out=await exportLog(true);
    assert.doesNotMatch(out,/C3|Магазин/);
    assert.deepEqual(c.logs,[]);
});

for(const form of ['id','profiles'])test('STAR canonical wishlist · '+form+' · cover, private report, unchanged sort',async t=>{
    const {m,p,connect,tick,start,exportLog,results,visits,c}=await logged(t,'akamai');
    const suffix=form==='id'?'id/SyntheticMarker':'profiles/'+'0'.repeat(17);
    const root=shop+'wishlist/',canonical=root+suffix+'/?sort=releasedate';
    m.m_URL=root;await p.goto(root,{waitUntil:'domcontentloaded'});await connect();start();await tick();
    // Simulate Steam canonicalizing the current document or replacing it.
    m.m_URL=canonical;
    if(form==='id')await p.evaluate(url=>history.replaceState({},'',url),canonical);
    else await p.goto(canonical,{waitUntil:'domcontentloaded'});
    const before=visits(),historyLength=await p.evaluate(()=>history.length);
    await connect();await tick();
    assert.equal(results.at(-1)[0],7);
    const requests=[];
    await p.route('https://shared.fastly.steamstatic.com/**',()=>{});
    await p.route('https://shared.akamai.steamstatic.com/**',r=>{
        requests.push([r.request().url(),r.request().headers().referer]);return okArt(r);
    });
    await p.evaluate(src=>{
        document.body.innerHTML='<a href="/app/42/">SyntheticMarker</a><img width="60" height="50" src="'+src+'"><div class="avatar"><img src="'+src+'?t=9"></div>';
    },staticArt);
    await p.waitForFunction(()=>document.images[0].naturalWidth>0,null,{timeout:3000});
    await tick();await tick();
    assert.deepEqual(requests,[[staticArt.replace('fastly','akamai'),undefined]]);
    assert.equal(await p.locator('a').getAttribute('href'),'/app/42/');
    assert.equal(p.url(),canonical);assert.equal(visits(),before);
    assert.equal(await p.evaluate(()=>history.length),historyLength);
    const out=await exportLog();
    assert.match(out,/Store Akamai 0\.4\.2/);
    assert.match(out,/Список желаемого akamai .*снимок=1\/0\/0 .*замены=1 подтверждено=1/);
    assert.doesNotMatch(out+c.summary(),/releasedate|sort=|SyntheticMarker|0{17}|wishlist\/|\/profiles\//i);
});
test('STAR rejects invalid wishlist sorting and sorted profiles before any page command or group',async t=>{
    const {m,calls,connect,tick,start,exportLog}=await logged(t);
    await connect();m.m_URL=shop+'wishlist/?sort=unknown';await tick();start();
    const n=calls.length;
    for(const url of [shop+'wishlist/?sort=other',shop+'wishlist/id/Fixture/?sort=releasedate&sort=releasedate',
        shop+'wishlist/?sort=releasedate&token=secret',domains[1]+'/id/Fixture/?sort=releasedate']){
        m.m_URL=url;await tick();
    }
    assert.equal(calls.length,n);
    assert.match(await exportLog(true),/Нет подтверждённых данных/);
});
