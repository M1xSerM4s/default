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
async function fixture(t){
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
    const c=await client(),view=manager(c);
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
            if(method==='Page.createIsolatedWorld')assert.equal(args.worldName,'com.m1xserm4s.storeakamai.graphics.v3');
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
    assert.equal(await p.evaluate(()=>window[Symbol.for("com.m1xserm4s.storeakamai.graphics.v3")]),undefined);
    assert.equal(await p.locator('a').getAttribute('href'),'/app/123/?_cdn=akamai');
    await tick();
    assert.deepEqual(results.at(-1).slice(0,4),[0,1,1,1]);
    assert.equal(calls.filter(x=>x==='Target.getTargets').length,1);
    assert.equal(calls.filter(x=>x==='Page.createIsolatedWorld').length,1);
    await p.setViewportSize({width:270,height:430});
    await p.keyboard.press('Control+Shift+KeyK');
    assert.ok(await p.locator('aside').evaluate(el=>el.scrollWidth<=el.clientWidth && el.scrollHeight>el.clientHeight));
    assert.match(await p.locator('aside').innerText(),/Ожидаются\s*1/);
    assert.match(c.summary(),/Магазин/);
    assert.doesNotMatch(c.logs.join(' '),/http|appid|\/app/);
    const panel=await browser.newPage({viewport:{width:240,height:500}});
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
        }
        mount(node,document.body);
        const root=document.body.firstChild;
        const buttons=root.querySelectorAll('button');
        root.querySelector('details').open=true;
        return [root.clientWidth>=root.scrollWidth,root.scrollHeight>root.clientHeight,
            buttons[0].getBoundingClientRect().bottom<buttons[1].getBoundingClientRect().top];
    },JSON.parse(JSON.stringify(c.panel.content.type())));
    assert.deepEqual(result,[true,true,true]);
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
    assert.ok(results.at(-1).at(-1)>=2,"document counter retained across pause");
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
    for(const path of ['login/','account/','?token=test','wishlist/','app/1/?signature=x']){
        m.m_URL=shop+path;await tick();assert.match(c.summary(),/B3/);
    }
    m.m_URL=shop;view.IsOverlayWindow=()=>true;await tick();
    assert.match(c.summary(),/B2/);view.IsOverlayWindow=()=>false;
    m.m_lastLocation.pathname='/library/home';await tick();assert.match(c.summary(),/B1/);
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
    await p.locator('aside button').click();
    assert.equal(await p.locator('aside').count(),0);
});
