import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {query,id,client} from './package.mjs';

const code=query('webkit:bundle.js');
const origin='https://store.steampowered.com';
const image='https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/620/header.jpg';
const pixel=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');
let browser;
before(async()=>{
    browser=await chromium.launch({executablePath:process.env.CHROMIUM || '/usr/bin/chromium',headless:true});
    console.log('Chromium',browser.version());
});
after(async()=>await browser?.close());
async function fixture(t,options={}) {
    const context=await browser.newContext({userAgent:options.ua || 'Mozilla/5.0 Valve Steam Client/1'});
    t.after(()=>context.close());
    const errors=[],visits=[],assets=[];
    const page=await context.newPage();
    page.on('pageerror',e=>errors.push(e.message));
    // Local, synthetic documents only. No request reaches Steam or any CDN.
    await context.route('**/*',async r=>{
        const request=r.request(), url=request.url();
        if(request.resourceType()==='document'){
            visits.push(url);
            return r.fulfill({contentType:'text/html',body:'<!doctype html><html><body><a id="game" href="/app/620/Portal_2/">Portal</a><a id="cart" href="/cart/">Cart</a><form><a id="form" href="/app/1/">Buy</a></form><div id="cards"></div></body></html>'});
        }
        if(request.resourceType()==='image'){
            assets.push(url);
            if(options.fail && url.includes('akamai'))return r.fulfill({status:404,body:''});
            return r.fulfill({contentType:'image/png',body:pixel});
        }
        return r.abort();
    });
    await page.addInitScript(({id,code})=>{
        window.calls=0;window.mode='allow';
        window.MILLENNIUM_API={ffi:(plugin,method)=>(...args)=>{
            if (plugin!==id || method!=='frontend:mayPrepare' || args.length) throw Error('Unexpected RPC');
            window.calls++;
            if(window.mode==='error')return Promise.reject(new Error());
            if(window.mode==='hung')return new Promise(resolve=>window.release=resolve);
            if(window.mode==='bridge')return window.gate();
            if(window.mode==='typed')return Promise.resolve({type:'boolean',value:true});
            if(window.mode==='bad')return Promise.resolve({type:'string',value:'true'});
            return Promise.resolve(window.mode==='allow');
        }};
        (0,eval)(code);
    },{id,code});
    await page.goto(options.url||origin+'/');
    t.after(()=>assert.deepEqual(errors,[]));
    return {page,visits,assets};
}
const link=p=>p.locator('#game').getAttribute('href');
const plain='/app/620/Portal_2/',prepared=plain+'?_cdn=akamai';
const waitHref=(p,href)=>p.waitForFunction(v=>document.querySelector('#game').getAttribute('href')===v,href,{timeout:3000});
test('single native navigation, real browser Back and Forward',async t=>{
    const {page:p,visits}=await fixture(t);
    await waitHref(p,prepared);
    assert.equal(await p.locator('#cart').getAttribute('href'),'/cart/');
    assert.equal(await p.locator('#form').getAttribute('href'),'/app/1/');
    const size=await p.evaluate(()=>history.length);
    await p.locator('#game').click();
    await p.waitForURL(origin+prepared);
    assert.deepEqual(visits,[origin+'/',origin+prepared]);
    assert.equal(await p.evaluate(()=>history.length),size+1);
    await p.goBack();assert.equal(p.url(),origin+'/');await waitHref(p,prepared);
    await p.goForward();assert.equal(p.url(),origin+prepared);
});
test('dynamic cards and media, no video or manifest writes',async t=>{
    const {page:p}=await fixture(t);
    await waitHref(p,prepared);
    await p.evaluate(src=>{
        document.querySelector('#cards').innerHTML='<a href="/bundle/12/">New</a><img id="art"><picture><source id="wide"><img></picture><video id="v"><source id="movie"></video>';
        const art=document.querySelector('#art');
        art.src=src; art.setAttribute('data-src',src+'?t=123');
        document.querySelector('#wide').srcset=src+' 1x, '+src+' 2x';
        document.querySelector('#movie').src=src+'.mpd';
        document.querySelector('#v').poster=src;
    },image);
    const result=await p.evaluate(()=>['#cards a','#art','#wide','#movie','#v'].map(q=>document.querySelector(q).outerHTML));
    assert.match(result[0],/\/bundle\/12\/\?_cdn=akamai/);
    assert.equal(result[1].split('.akamai.').length,3);
    assert.equal(result[2].split('.akamai.').length,3);
    assert.doesNotMatch(result[3]+result[4],/akamai/);
});
test('image errors restore once without loops',async t=>{
    const {page:p,assets}=await fixture(t,{fail:true});
    await waitHref(p,prepared);
    await p.evaluate(src=>{const img=document.createElement('img');img.src=src;document.body.append(img)},image);
    await p.waitForTimeout(1000);
    assert.equal(assets.filter(x=>x.includes('akamai')).length,1);
    assert.equal(await p.locator('img').getAttribute('src'),image);
});
test('permission errors, timeout and stale replies restore links without overwriting page edits',async t=>{
    const {page:p}=await fixture(t);
    await waitHref(p,prepared);
    await p.evaluate(()=>{window.mode='hung'});
    await waitHref(p,plain);
    await p.evaluate(()=>{window.mode='bad';window.release(true)});
    await p.waitForTimeout(400);assert.equal(await link(p),plain);
    await p.evaluate(()=>window.mode='typed');await waitHref(p,prepared);
    await p.evaluate(()=>window.mode='error');await waitHref(p,plain);
    await p.evaluate(()=>window.mode='allow');await waitHref(p,prepared);
    await p.evaluate(()=>{window.mode='deny';document.querySelector('#game').setAttribute('href','/checkout/')});
    await p.waitForTimeout(500);assert.equal(await link(p),'/checkout/');
});
test('real STAR frontend and webkit through simulated FFI, game start, last exit and manual pause',async t=>{
    const c=await client();await c.advance(8);
    const {page:p}=await fixture(t);await p.exposeFunction('gate',()=>c.allowed());
    await p.evaluate(()=>window.mode='bridge');await waitHref(p,prepared);
    c.emit('start',17,'0','LaunchApp');await waitHref(p,plain);
    await p.evaluate(()=>document.querySelector('#cards').innerHTML='<a href="/search/">New</a>');
    assert.equal(await p.locator('#cards a').getAttribute('href'),'/search/');
    c.emit('end',17);await c.advance(8);await p.waitForTimeout(400);assert.equal(await link(p),plain);
    await c.step();await waitHref(p,prepared);
    c.manual(true);await waitHref(p,plain);
    c.manual(false);await waitHref(p,prepared);
    c.panel.onDismount();await waitHref(p,plain);
});
test('SPA, stale tabs, restore and shutdown on restricted route',async t=>{
    const {page:p}=await fixture(t);await waitHref(p,prepared);
    await p.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})));
    assert.equal(await link(p),plain);
    await p.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
    await waitHref(p,prepared);
    await p.evaluate(()=>history.pushState({},'', '/search/?term=Portal'));await waitHref(p,prepared);
    await p.evaluate(()=>history.pushState({},'', '/account/'));await waitHref(p,plain);
    const n=await p.evaluate(()=>window.calls);await p.waitForTimeout(500);
    assert.equal(await p.evaluate(()=>window.calls),n);
});
for (const [name,options] of Object.entries({
    checkout:{url:origin+'/checkout/'},age:{url:origin+'/agecheck/app/123/'},community:{url:'https://steamcommunity.com/'},
    overlay:{ua:'Valve Steam GameOverlay'},library:{url:'https://steamloopback.host/'},other:{url:'https://invalid.test/'},
    unknown:{ua:'Generic browser'},account:{url:origin+'/account/'}
}))test(name+': no calls or edits',async t=>{
    const {page:p}=await fixture(t,options);
    assert.equal(await p.evaluate(()=>window.calls),0);
    assert.equal(await link(p),plain);
});
test('subframe has no RPC or prepared links',async t=>{
    const {page:p}=await fixture(t);
    await p.evaluate(()=>{let f=document.createElement('iframe');f.src='/app/620/';document.body.append(f)});
    await p.frameLocator('iframe').locator('#game').waitFor();
    const child=p.frames()[1];assert.equal(await child.evaluate(()=>window.calls),0);
    assert.equal(await link(child),plain);
});
test('store reverts edits without a mutation loop',async t=>{
    const {page:p}=await fixture(t);await waitHref(p,prepared);
    await p.evaluate(href=>document.querySelector('#game').setAttribute('href',href),plain);
    await p.waitForTimeout(450);assert.equal(await link(p),plain);
});
test('stalled permission expires and recovery ignores old answers',async t=>{
    const {page:p}=await fixture(t);await waitHref(p,prepared);
    await p.evaluate(()=>window.mode='hung');
    await waitHref(p,plain);
    await p.evaluate(()=>window.mode='allow');
    await waitHref(p,prepared);
    await p.evaluate(()=>window.release(false));
    assert.equal(await link(p),prepared);
});
test('late permit cannot edit a restricted SPA route',async t=>{
    const {page:p}=await fixture(t);await waitHref(p,prepared);
    await p.evaluate(()=>window.mode='hung');
    await p.waitForFunction(()=>!!window.release);
    await p.evaluate(()=>{history.pushState({},'', '/login/');window.release(true)});
    await waitHref(p,plain);
    await p.waitForTimeout(400);assert.equal(await link(p),plain);
});
test('age check appearing inside a catalog document stops preparation',async t=>{
    const {page:p}=await fixture(t);await waitHref(p,prepared);
    await p.evaluate(()=>{const form=document.createElement('form');form.id='agecheck_form';document.body.append(form)});
    await waitHref(p,plain);
    const n=await p.evaluate(()=>window.calls);await p.waitForTimeout(450);
    assert.equal(await p.evaluate(()=>window.calls),n);
});
