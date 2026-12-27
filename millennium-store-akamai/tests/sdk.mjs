// Integration check against an external Millennium v3.10.0 source tree.
// The SDK's transport endpoint is a local test double, never a Steam client.
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import ts from 'typescript';
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {client,id,query} from './package.mjs';
const root=process.argv[2];
assert.ok(root,'Pass Millennium v3.10.0 checkout as first argument');
const read=path=>readFileSync(join(root,'src',path),'utf8');
const modules=new Map();
for(const mod of ['index','millennium-api','sharedjscontext/logger','localization','browser-init']){
    const source=read('typescript/sdk/src/'+mod+'.ts').replace(/process\.env\.MILLENNIUM_\w+/g,'"test"');
    modules.set('/'+mod,ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2020}}).outputText);
}
const manager=read('engine/plugin_webkit_world_mgr.cc');
const native=manager.split('std::string webkit_world_mgr::compile_star_shim(')[1];
const shim=native.split('R"(')[1].split(')";')[0];
const host='https://sdk.test';
const guard='["steampowered.com","steamcommunity.com"].some(domain=>location.hostname===domain||location.hostname.endsWith("."+domain)) && location.hostname!=="checkout.steampowered.com"';
const script=shim.replace(/\{(\d)\}/g,(_,n)=>[host+'/index',host,host+'/webkit',id,guard][n]).replaceAll('{{','{').replaceAll('}}','}');
const mainTemplate=manager.split('std::string webkit_world_mgr::compile_api_shim(')[1].split('R"(')[1].split(')";')[0];
const pageScript=mainTemplate.replace(/\{(\d)\}/g,(_,n)=>['test',host+'/index',JSON.stringify(id),'','',host,guard,''][n]).replaceAll('{{','{').replaceAll('}}','}');
modules.set('/webkit',query('webkit:bundle.js'));
const c=await client();
await c.advance(8);
const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',headless:true});
try {
    const p=await browser.newPage({userAgent:'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Valve Steam Client/SteamUI Chrome/138.0.0.0 Safari/537.36'});
    p.on('pageerror',e=>console.error(e.message));
    p.on('console',msg=>{if(msg.type()==='error')console.error(msg.text().slice(0,200))});
    let delayed=false, documents=0, sdkStarts=0, bundles=0, unblock;
    const stalled=new Promise(resolve=>unblock=resolve);
    p.on('console',msg=>{if(msg.text().includes('Loading Millennium Software Development Kit'))sdkStarts++});
    await p.route('**/*',async r=>{
        const u=new URL(r.request().url());
        if(u.origin===host && u.pathname==='/webkit') bundles++;
        if(delayed && u.pathname==='/hold.js'){
            await stalled;
            return r.fulfill({contentType:'text/javascript',body:'void 0'});
        }
        if(delayed && u.pathname==='/waiting.png')return;
        if(u.origin===host && modules.has(u.pathname))
            return r.fulfill({headers:{'Access-Control-Allow-Origin':'*'},contentType:'text/javascript',body:modules.get(u.pathname)});
        if(r.request().resourceType()==='document')documents++;
        if(delayed && r.request().resourceType()==='document')return r.fulfill({contentType:'text/html',body:'<!doctype html><head><script src="/hold.js"></script></head><body><a href="/app/620/">Game</a><img src="/waiting.png"></body>'});
        if(r.request().resourceType()==='document')return r.fulfill({contentType:'text/html',body:'<!doctype html><body><a href="/app/620/">Game</a><img data-delayed-image="https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/620/header.jpg"></body>'});
        return r.abort();
    });
    const session=await p.context().newCDPSession(p);
    const worldName='test-isolated-plugin';
    const calls=[];
    await session.send('Runtime.enable');
    await session.send('Page.enable');
    await session.send('Runtime.addBinding',{name:'__private_millennium_ffi_do_not_use__'});
    session.on('Runtime.bindingCalled',async e=>{
        const {id:op,call_id,data}=JSON.parse(e.payload);
        let result;
        if(op===0) result=data.methodName==='Core_GetSystemColors'?{}:'';
        else {
            assert.equal(op,2);assert.equal(data.pluginName,id);
            assert.ok(['mayPrepare','pageReport'].includes(data.methodName));
            calls.push(data.methodName);
            result={type:'boolean',value:c.ctx.PLUGIN_LIST[id][data.methodName](...data.argumentList)};
        }
        const response=JSON.stringify({success:true,returnJson:result});
        await session.send('Runtime.evaluate',{contextId:e.executionContextId,
            expression:'window.MILLENNIUM_PRIVATE_INTERNAL_FOREIGN_FUNCTION_INTERFACE_DO_NOT_USE.__handleResponse('+call_id+','+response+')'}).catch(()=>{});
    });
    await session.send('Page.addScriptToEvaluateOnNewDocument',{source:pageScript});
    await session.send('Page.addScriptToEvaluateOnNewDocument',{source:script,worldName});
    delayed=true;
    await p.goto('https://store.steampowered.com/app/2373990/Solo_Leveling_ARISE_OVERDRIVE/',{waitUntil:'commit'});
    await p.waitForTimeout(1800);
    assert.deepEqual(await p.evaluate(()=>[document.readyState,!!document.body]),['loading',false]);
    assert.equal(sdkStarts,2);
    assert.deepEqual([documents,bundles,calls.length],[1,0,0]);
    console.log('OK reproduced two SDK starts and no bundle while blocked before DOMContentLoaded');
    unblock();
    await p.waitForFunction(()=>document.links[0]?.href.includes('akamai'),null,{timeout:5000});
    assert.equal(await p.evaluate(()=>document.readyState),'interactive');
    assert.deepEqual([documents,bundles],[1,1]);
    console.log('OK first document, one STAR, interactive before load, original URL, no reload');
    delayed=false;
    await c.advance(4);
    for(const url of ['https://steamcommunity.com/workshop/browse/?appid=294100','https://store.steampowered.com/']){
        await p.goto(url);
        await p.waitForFunction(()=>document.images[0].dataset.delayedImage.includes('akamai'),null,{timeout:5000});
        assert.equal(await p.evaluate(()=>typeof window.PLUGIN_LIST),'undefined');
        assert.equal(await p.evaluate(()=>document.links[0].href.includes('akamai')),url.includes('store.'));
        await p.keyboard.press('Control+Shift+KeyK');
        await p.getByText('Store Akamai 0.2.2',{exact:false}).waitFor({timeout:1500});
        assert.match(c.summary(),url.includes('store.')?/Магазин/:/Мастерская/);
        assert.match(c.summary(),/отложенные 1/);
        console.log('OK SDK isolated startup, permissions, edits, report and Ctrl+Shift+K',url.includes('store.')?'store':'workshop');
        await c.advance(4);
    }
    c.toggle(true);
    await p.goto('https://steamcommunity.com/workshop/browse/?appid=294100');
    const badge=p.getByText('Store Akamai 0.2.2',{exact:false});
    await badge.waitFor({timeout:3000});
    await badge.waitFor({state:'detached',timeout:6300});
    const key={key:'Л',code:'KeyK',windowsVirtualKeyCode:75,modifiers:10};
    await session.send('Input.dispatchKeyEvent',{type:'keyDown',...key});
    await session.send('Input.dispatchKeyEvent',{type:'keyUp',...key});
    await badge.waitFor({timeout:1500});
    c.manual(true);
    await badge.waitFor({state:'detached',timeout:1500});
    const reports=calls.filter(x=>x==='pageReport').length;
    await p.keyboard.press('Alt+Shift+KeyK');
    assert.equal(await badge.count(),0);
    assert.equal(calls.filter(x=>x==='pageReport').length,reports);
    console.log('OK SDK opt-in auto display, Russian key and manual pause');
    await p.goto('https://steamcommunity.com/chat/');
    const n=calls.length;
    await p.waitForTimeout(750);
    assert.equal(calls.length,n);
    console.log('OK no plugin RPC on chat route');
} finally {await browser.close()}
