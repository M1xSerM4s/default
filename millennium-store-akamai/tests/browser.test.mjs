import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {driven,query,id,client} from './package.mjs';

const code=await driven();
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
            if(options.hang && url.includes('akamai')) return;
            if(options.fail && url.includes('akamai'))return r.fulfill({status:404,body:''});
            return r.fulfill({contentType:'image/png',body:pixel});
        }
        return r.abort();
    });
    await page.addInitScript(({id,code})=>{
        window.calls=0;window.mode='allow';
        (0,eval)(code);
    },{id,code});
    await page.goto(options.url||origin+'/');
    t.after(()=>assert.deepEqual(errors,[]));
    return {page,visits,assets};
}
const link=p=>p.locator('#game').getAttribute('href');
const plain='/app/620/Portal_2/',prepared=plain+'?_cdn=akamai';
const waitHref=(p,href)=>p.waitForFunction(v=>document.querySelector('#game').getAttribute('href')===v,href,{timeout:7000});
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
test('packed graphics with test leases from STAR gate, game start, last exit and manual pause',async t=>{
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
    checkout:{url:origin+'/checkout/'},age:{url:origin+'/agecheck/app/123/'},community:{url:'https://steamcommunity.com/chat/'},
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
const solo='/app/2373990/Solo_Leveling_ARISE_OVERDRIVE/?snr=1_4_seasonalsale__646';
const art='https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/1808500/542a243d39bd7ed791359be9e96c82f419b81475/capsule_231x87.jpg?t=1796894673';
const hash='6e2f1aa804ce7e85757117e976c22ca0e7f90036';
const shot=size=>'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/2373990/'+hash+'/ss_'+hash+'.'+size+'.jpg?t=1781758887';
const alt=s=>s.replace('fastly','akamai');

test('trusted click repairs a reverted sale card, one native navigation',async t=>{
    const {page:p,visits}=await fixture(t);await waitHref(p,prepared);
    await p.evaluate(h=>{
        const a=document.querySelector('#game');
        a.href=h;
        a.addEventListener('pointerdown',()=>a.href=h);
    },solo);
    await waitHref(p,solo+'&_cdn=akamai');
    await p.evaluate(h=>document.querySelector('#game').href=h,solo);
    await waitHref(p,solo);
    await p.locator('#game').click();
    await p.waitForURL(origin+solo+'&_cdn=akamai',{timeout:3500});
    assert.equal(visits.length,2);
});
test('paused capture removed and diagnostics only from a trusted shortcut',async t=>{
    const {page:p}=await fixture(t);await waitHref(p,prepared);
    const badge=p.getByText('Store Akamai 0.4.1',{exact:false});
    await p.keyboard.press('Alt+Shift+KeyK');
    assert.match(await p.locator('aside').innerText({timeout:1500}),/Ссылки подготовлены\s*1/);
    await p.evaluate(()=>window.mode='deny');await waitHref(p,plain);
    await p.keyboard.press('Alt+Shift+KeyK');assert.equal(await badge.count(),0);
    await p.locator('#game').hover();await p.mouse.down();
    assert.equal(await link(p),plain);await p.mouse.move(600,400);await p.mouse.up();
});
test('non-persisted pagehide, lost visibility events, restricted SPA and return',async t=>{
    const {page:p}=await fixture(t);await waitHref(p,prepared);
    await p.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide')));
    assert.equal(await link(p),plain);
    await waitHref(p,prepared);
    await p.evaluate(()=>Object.defineProperty(document,'hidden',{configurable:true,value:true}) && true);
    await waitHref(p,plain);
    await p.evaluate(()=>delete document.hidden);await waitHref(p,prepared);
    await p.evaluate(()=>history.pushState({},'','/checkout/'));await waitHref(p,plain);
    const n=await p.evaluate(()=>window.calls);await p.waitForTimeout(650);
    assert.equal(await p.evaluate(()=>window.calls),n);
    await p.evaluate(()=>history.back());await waitHref(p,prepared);
});
test('three missed leases, no late grant, then recovery',async t=>{
    const {page:p}=await fixture(t);await waitHref(p,prepared);
    await p.evaluate(()=>{window.baseline=window.calls;window.mode='hung'});
    await waitHref(p,plain);
    await p.waitForFunction(()=>window.attempts>=3,null,{timeout:5500});
    await p.waitForTimeout(750);
    await p.evaluate(()=>{window.mode='deny';window.release(true)});
    assert.equal(await link(p),plain);
    await p.evaluate(()=>window.mode='allow');await waitHref(p,prepared);
});
test('direct app, delayed card, CSS, gallery picture and mixed descriptors',async t=>{
    const {page:p,assets}=await fixture(t,{url:origin+solo});await waitHref(p,prepared);
    await p.evaluate(([src,small,large])=>{
        document.querySelector('#cards').innerHTML=`
        <img id="lazy" data-delayed-image="${src}">
        <a id="bg" style="display:block;height:55px;background-image:url('${src}')"></a>
        <div id="mixed" style="background-image:url('${src}'),url('${large}')"></div>
        <picture><source srcset="${small} 116w, ${large} 1920w"><img id="full" src="${large}"></picture>
        <img id="preview" src="${small}">`;
    },[art,shot('116x65'),shot('1920x1080')]);
    await p.waitForFunction(()=>document.querySelector('#bg').style.backgroundImage.includes('akamai'),null,{timeout:7000});
    assert.equal(await p.locator('#lazy').getAttribute('data-delayed-image'),alt(art));
    assert.doesNotMatch(await p.locator('#mixed').getAttribute('style'),/akamai/);
    assert.equal(await p.locator('#preview').getAttribute('src'),alt(shot('116x65')));
    assert.match(await p.locator('source').getAttribute('srcset'),/akamai.*116w, .*akamai.*1920w/);
    assert.ok(assets.includes(alt(shot('1920x1080'))));
    assert.equal(p.url(),origin+solo);
});
test('lazy copy failure falls back once and CSS failure preserves original',async t=>{
    const {page:p,assets}=await fixture(t,{fail:true});await waitHref(p,prepared);
    await p.evaluate(src=>{
        document.querySelector('#cards').innerHTML=`<img data-delayed-image="${src}"><div style="height:50px;background-image:url('${src}')"></div>`;
    },art);
    await p.evaluate(()=>{const i=document.querySelector('img');i.src=i.dataset.delayedImage;delete i.dataset.delayedImage});
    await p.waitForFunction(src=>document.querySelector('img').src===src,art,{timeout:2500});
    await p.waitForTimeout(900);
    assert.doesNotMatch(await p.locator('#cards div').getAttribute('style'),/akamai/);
    assert.ok(assets.filter(x=>x===alt(art)).length<=2);
});
test('visible stalled asset restores once, offscreen asset and newer site changes untouched',async t=>{
    const {page:p,assets}=await fixture(t,{hang:true});await waitHref(p,prepared);
    await p.evaluate(src=>{
        document.querySelector('#cards').innerHTML=`<img id="visible" width="120" height="60" src="${src}"><img id="changed" width="100" height="50" src="${src}"><img id="far" width="90" height="50" style="position:absolute;top:5000px" src="${src}">`;
    },art);
    await p.evaluate(()=>document.querySelector('#changed').src='https://invalid.test/untouched.png');
    await p.waitForFunction(src=>document.querySelector('#visible').src===src,art,{timeout:10000});
    assert.equal(await p.locator('#far').getAttribute('src'),alt(art));
    assert.equal(await p.locator('#changed').getAttribute('src'),'https://invalid.test/untouched.png');
    assert.equal(assets.filter(x=>x===alt(art)).length,1);
});
test('large dynamic rows settle without rewrite loops',async t=>{
    const {page:p}=await fixture(t);await waitHref(p,prepared);
    await p.evaluate(src=>{
        document.querySelector('#cards').innerHTML=`<a href="/app/1808500/"><img data-delayed-image="${src}"></a>`.repeat(1200);
    },art);
    assert.equal(await p.locator('#cards a[href*="akamai"] img[data-delayed-image*="akamai"]').count(),1200);
    await p.evaluate(()=>{
        window.writes=0;
        new MutationObserver(records=>window.writes+=records.length).observe(document.querySelector('#cards'),{attributes:true,subtree:true});
    });
    await p.waitForTimeout(1000);
    assert.equal(await p.evaluate(()=>window.writes),0);
});
test('pause undoes prepared lazy attributes and cancels CSS work without replacing a loaded cover',async t=>{
    const {page:p}=await fixture(t,{hang:true});await waitHref(p,prepared);
    await p.evaluate(async src=>{
        const cover=new Image();
        cover.src=src;
        await cover.decode();
        document.body.append(cover);
        document.querySelector('#cards').innerHTML=`<img data-delayed-image="${src}"><div style="height:80px;background-image:url('${src}')"></div>`;
    },art);
    assert.equal(await p.locator('body > img').getAttribute('src'),art);
    assert.equal(await p.locator('#cards img').getAttribute('data-delayed-image'),alt(art));
    await p.evaluate(()=>window.mode='deny');await waitHref(p,plain);
    assert.equal(await p.locator('#cards img').getAttribute('data-delayed-image'),art);
    assert.doesNotMatch(await p.locator('#cards div').getAttribute('style'),/akamai/);
    await p.evaluate(()=>window.mode='allow');await waitHref(p,prepared);
    assert.equal(await p.locator('#cards img').getAttribute('data-delayed-image'),alt(art));
});
test('trusted Ctrl and Alt shortcuts leave default behavior alone and avoid fields',async t=>{
    const {page:p}=await fixture(t);await waitHref(p,prepared);
    await p.evaluate(()=>{
        window.prevented=[];
        window.addEventListener('keydown',e=>{if(e.code==='KeyK')window.prevented.push(e.defaultPrevented)});
        document.body.insertAdjacentHTML('beforeend','<input>');
    });
    const badge=p.getByText('Store Akamai 0.4.1',{exact:false});
    await p.locator('input').focus();await p.keyboard.press('Control+Shift+KeyK');
    assert.equal(await badge.count(),0);
    await p.locator('input').blur();
    await p.keyboard.press('Control+Shift+KeyK');
    assert.equal(await badge.count(),1);
    await p.keyboard.press('Alt+Shift+KeyK');
    assert.equal(await badge.count(),1);
    assert.deepEqual(await p.evaluate(()=>window.prevented),[false,false,false]);
    await p.evaluate(()=>window.mode='deny');await waitHref(p,plain);
    await p.keyboard.press('Control+Shift+KeyK');assert.equal(await badge.count(),0);
});
test('dormant webview recovers on focus only after new checks, hidden security forms still block',async t=>{
    const {page:p}=await fixture(t);await waitHref(p,prepared);
    await p.evaluate(()=>{
        Object.defineProperty(document,'hidden',{value:true,configurable:true});
        document.dispatchEvent(new Event('visibilitychange'));
    });
    await p.waitForTimeout(2100);assert.equal(await link(p),plain);
    await p.evaluate(()=>{delete document.hidden;window.dispatchEvent(new Event('focus'))});
    await waitHref(p,prepared);
    await p.evaluate(()=>document.body.insertAdjacentHTML('beforeend','<input hidden type=password>'));
    await waitHref(p,plain);
    await p.evaluate(()=>window.dispatchEvent(new Event('focus')));
    await p.waitForTimeout(450);assert.equal(await link(p),plain);
    await p.evaluate(()=>{document.querySelector('input').remove();window.dispatchEvent(new Event('focus'))});
    await waitHref(p,prepared);
});
test('STAR delayed currentSrc, same node rescanned, cached and restored image counts',async t=>{
    const {page:p}=await fixture(t);await waitHref(p,prepared);
    await p.evaluate(src=>{
        const im=new Image();
        window.im=im;
        Object.defineProperty(im,'currentSrc',{configurable:true,get:()=>''});
        im.src=src;document.body.append(im);
    },image);
    await p.waitForFunction(()=>im.complete && im.naturalWidth && im.src.includes('akamai'));
    assert.equal(await p.evaluate(()=>counts[5]),0);
    await p.evaluate(()=>delete im.currentSrc);
    await p.waitForFunction(()=>counts[5]===1,null,{timeout:1700});
    await p.evaluate(()=>{im.setAttribute('style','display:block');im.dispatchEvent(new Event('load'));document.body.append(im);});
    await p.waitForTimeout(700);
    assert.deepEqual(await p.evaluate(()=>[counts[1],counts[4],counts[5],counts[14],counts[15],counts[19],counts[20]]),[1,1,1,1,0,0,1]);
    await p.evaluate(()=>im.remove());await p.waitForTimeout(400);
    assert.deepEqual(await p.evaluate(()=>[counts[1],counts[5],counts[14],counts[20]]),[0,1,0,0]);
});
test('STAR failed substitute restores exactly once, counters persist on normal heartbeat',async t=>{
    const {page:p}=await fixture(t,{fail:true});await waitHref(p,prepared);
    await p.evaluate(src=>{const im=new Image();im.src=src;document.body.append(im);},image);
    await p.waitForFunction(()=>counts[9]===1 && counts[1]===1,null,{timeout:2500});
    await p.waitForTimeout(700);
    assert.deepEqual(await p.evaluate(()=>[counts[4],counts[5],counts[9],counts[15],counts[20]]),[1,0,1,1,1]);
});
