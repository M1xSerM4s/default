import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {query,id} from './package.mjs';
const old=query('webkit:bundle.js','dist/0.2.1/'+id+'.star');
const packed=query('webkit:bundle.js');
const shop='https://store.steampowered.com/';
const app=shop+'app/2373990/Solo_Leveling_ARISE_OVERDRIVE/';
const workshop='https://steamcommunity.com/workshop/browse/?appid=294100';
let browser;
before(async()=>browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',headless:true}));
after(async()=>browser.close());

async function first(t,url,kind,code=packed){
    const p=await browser.newPage({userAgent:'Mozilla/5.0 Valve Steam Client/SteamUI'});
    const errors=[],logs=[],documents=[];
    p.on('pageerror',e=>errors.push(e.message));
    p.on('console',e=>{if(e.text().startsWith('[Store Akamai]'))logs.push(e.text())});
    t.after(async()=>{await p.close();assert.deepEqual(errors,[])});
    let open;
    const hold=new Promise(resolve=>open=resolve);
    await p.route('**/*',async r=>{
        if(r.request().resourceType()==='document'){
            documents.push(r.request().url());
            return r.fulfill({contentType:'text/html',body:'<!doctype html><head>'+
                (kind==='slow'?'<script src="/block.js"></script>':'')+
                '</head><body><a href="/app/620/">A</a><img src="/pending.png" data-src="https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/620/header.jpg"></body>'});
        }
        if(r.request().url().endsWith('/block.js')){
            await hold;return r.fulfill({contentType:'text/javascript',body:'void 0'});
        }
        if(kind==='slow')return; // keep load pending while interactive
        return r.abort();
    });
    await p.addInitScript(({kind,code})=>{
        window.calls=0;
        window.MILLENNIUM_API={ffi:(_,name)=>async()=>{
            if(name==='frontend:pageReport')return false;
            window.calls++;return true;
        }};
        if(kind==='opener')Object.defineProperty(window,'opener',{value:window,configurable:true});
        if(kind==='hidden')Object.defineProperty(document,'hidden',{value:true,configurable:true});
        if(kind==='client')Object.defineProperty(navigator,'userAgent',{value:'pending',configurable:true});
        if(kind==='name')window.name='OverlayTab';
        if(kind!=='late') (0,eval)(code);
    },{kind,code});
    await p.goto(url,{waitUntil:kind==='slow'?'commit':'load'});
    if(kind==='late')await p.evaluate(source=>(0,eval)(source),code);
    return {p,logs,documents,open};
}
async function active(p){
    await p.waitForFunction(()=>window.calls>0 && document.images[0]?.dataset.src.includes('akamai'),null,{timeout:5000});
}
test('actual STAR before body, 1.3 s parser stall, interactive with unfinished resource',async t=>{
    const {p,open,logs,documents}=await first(t,app,'slow');
    await p.waitForTimeout(1300);
    assert.deepEqual(await p.evaluate(()=>[document.readyState,!!document.body,window.calls]),['loading',false,0]);
    open();await active(p);
    assert.equal(await p.evaluate(()=>document.readyState),'interactive');
    assert.equal(logs[0],'[Store Akamai] Модуль · loading');
    assert.ok(logs[1].endsWith('Вход main'));
    assert.equal(logs.filter(s=>s.endsWith('Ожидание · документ')).length,1);
    assert.equal(logs.filter(s=>s.endsWith('Страница готова')).length,1);
    assert.equal(documents.length,1);
});
for(const [url,kind] of [[shop,'opener'],[workshop+'&initial=unknown','query'],[app,'name'],[workshop,'hidden']]){
    test('first navigation regression vs 0.2.1: '+kind,async t=>{
        const prior=await first(t,url,kind,old);
        const now=await first(t,url,kind);
        await now.p.waitForTimeout(kind==='hidden'?2300:450);
        for(const {p} of [prior,now]){
            assert.equal(await p.evaluate(()=>window.calls),0);
            await p.evaluate(k=>{
                if(k==='opener')Object.defineProperty(window,'opener',{value:null});
                if(k==='query')history.replaceState(null,'',location.pathname+'?appid=294100');
                if(k==='name')window.name='';
                if(k==='hidden')delete document.hidden;
            },kind);
        }
        await active(now.p);
        assert.equal(await prior.p.evaluate(()=>window.calls),0);
        assert.equal(now.documents.length,1);
        assert.equal(await now.p.evaluate(()=>history.length),2);
        assert.doesNotMatch(now.logs.join(' '),/https|294100|2373990|OVERDRIVE|initial|unknown/);
    });
}
for(const kind of ['fast','late','client'])test('start '+kind+' without any reload',async t=>{
    const {p,documents}=await first(t,shop,kind);
    if(kind==='client'){
        assert.equal(await p.evaluate(()=>window.calls),0);
        await p.evaluate(()=>delete navigator.userAgent);
    }
    await active(p);
    assert.deepEqual(documents,[shop]);
});
for(const url of [shop+'login/',shop+'account/',shop+'?token=private','https://steamcommunity.com/chat/','https://example.org/']){
    test('no trace or RPC on excluded document '+new URL(url).pathname,async t=>{
        const {p,logs}=await first(t,url,'fast');
        await p.waitForTimeout(400);
        assert.deepEqual(logs,[]);assert.equal(await p.evaluate(()=>window.calls),0);
    });
}
