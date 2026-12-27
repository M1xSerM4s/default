import {test} from 'node:test';
import assert from 'node:assert/strict';
import {client,manager,id} from './package.mjs';
import {metrics} from '../stats.ts';
import {prepare,picture,background} from '../webview/rules.ts';
import {readFileSync,readdirSync} from 'node:fs';
const a='https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1/header.jpg',f=a.replace('akamai','fastly');
test('bidirectional static CDN pairs and Steam opt-out',()=>{
    for(const s of [a,'https://community.akamai.steamstatic.com/economy/image/'+'x'.repeat(110),
        'https://clan.akamai.steamstatic.com/images/7/'+'a'.repeat(40)+'.png',
        'https://store.akamai.steamstatic.com/public/images/loyalty/reactions/still/1.png?v=2']){
        const t=s.replace('akamai','fastly');
        assert.equal(picture(s,false,true,'fastly'),t);
        assert.equal(picture(t,false,true,'akamai'),s);
        assert.equal(picture(t,false,true,'steam'),null);
        assert.equal(picture(t,false,true,'invalid'),null);
        assert.equal(picture(t,false,true,'fastly'),null);
        assert.equal(background('url("'+s+'")',true,'fastly'),t);
        assert.equal(picture(s+' 1x, '+t+' 2x',true,true,'fastly'),t+' 1x, '+t+' 2x');
    }
    assert.equal(prepare('/app/1/?_cdn=akamai&l=en&_cdn=test#top','fastly'),'/app/1/?_cdn=fastly&l=en#top');
    assert.equal(prepare('/app/1/','steam'),null);
    for(const s of [a+'?secret=abc',a.replace('shared','untrusted'),a.replace('.com/','.com.invalid/'),'https://images.steamusercontent.com/ugc/1'])assert.equal(picture(s,false,false,'fastly'),null);
});
test('production sources never log to console',()=>{
    for(const dir of ['frontend','webview','backend'])for(const file of readdirSync(dir))
        assert.doesNotMatch(readFileSync(dir+'/'+file,'utf8'),/\bconsole\b|\bprint\s*\(/);
});
function find(tree,type,label){
    if(Array.isArray(tree))return tree.map(n=>find(n,type,label)).find(Boolean);
    if(!tree?.props)return;
    if(tree.type===type && (!label||tree.props.children===label))return tree.props;
    return find(tree.props.children,type,label);
}
const flush=()=>new Promise(r=>setImmediate(r));
async function fixture(t,config){
    let login,number=1,late;
    const auth={user:{RegisterForLoginStateChange(fn){login=fn;return {unregister(){login=undefined;}}}},
        app:{LoginState:5,BHasCurrentUser:()=>true,GetCurrentUser:()=>({strSteamID:'76561'+String(number).padStart(12,'0')})}};
    const c=await client(config,auth);
    const app=auth.app;
    manager(c);
    const m=c.ctx.MainWindowBrowserManager;
    const sent=[],copied=[];
    c.ctx.navigator={clipboard:{writeText:async()=>assert.fail("hidden context")}};
    const popup={navigator:{clipboard:{writeText:async text=>copied.push(text)}}};
    let seq=0;
    c.ctx.MILLENNIUM_API.MillenniumChromeDevToolsProtocol=class{
        async send(method,args){
            if(method==='Target.getTargets')return {targetInfos:[{type:'page',targetId:'a',url:m.m_URL}]};
            if(method==='Target.attachToTarget')return {sessionId:'s'};
            if(method==='Page.createIsolatedWorld')return {executionContextId:42};
            if(method==='Runtime.callFunctionOn'){
                if(!args.objectId)return {result:{type:'function',objectId:'handle'}};
                sent.push(args.arguments[3].value);
                if(late)await new Promise(r=>late=r);
                const v=metrics();v.images=++seq;v.okStatic=v.loaded=v.aka=seq;v.restored=seq;
                return {result:{value:[0,...Object.values(v)]}};
            }
        }
    };
    const get=(type,label)=>find(c.settings(),type,label);
    const click=label=>{const b=get('button',label);assert.ok(b&&!b.disabled,label);b.onClick();};
    const preview={value:'',isConnected:true,ownerDocument:{hasFocus:()=>true,defaultView:popup}};
    const show=()=>{click('Остановить для просмотра');get('textarea').ref(preview);click('Показать отчёт');return preview.value;};
    t.after(()=>{c.panel.onDismount();assert.deepEqual(c.logs,[]);});
    await c.advance(9);
    return {c,login,app,auth,get,click,show,preview,sent,copied,m,switchTo:n=>number=n,
        hold:()=>late=true,release:()=>{late();late=null;}};
}
test('STAR waits for preference, serializes saves and stores only CDN',async t=>{
    let read,write;
    const saves=[];
    const {c,get,sent}=await fixture(t,{get:()=>new Promise(r=>read=r),set:(...args)=>{saves.push(args);return new Promise(r=>write=r);}});
    assert.deepEqual(sent,[]);read('fastly');await flush();await c.step();
    assert.deepEqual(sent,['fastly']);
    const set=value=>get('select').onChange({currentTarget:{value}});
    set('bad');set('steam');set('akamai');await c.step();
    assert.deepEqual(saves,[[id,'cdn','steam']]);assert.equal(sent.at(-1),'steam');
    write();await flush();assert.equal(get('select').disabled,false);
});
test('STAR unreadable configuration cannot silently enable Akamai',async t=>{
    const {sent}=await fixture(t,{get:async()=>{throw Error('secret');}});
    assert.deepEqual(sent,['steam','steam']);
});
test('STAR requires live login state, matching App and unlocked owner, not fixed enum',async t=>{
    const {get,login,app,auth,c,click,show,copied}=await fixture(t);
    const disabled=()=>get('button','Начать сбор').disabled;
    assert.ok(disabled());login('synthetic',7);assert.ok(disabled());
    login('synthetic',5);auth.locked=true;assert.ok(disabled());auth.locked=false;
    app.BHasCurrentUser=()=>false;assert.ok(disabled());app.BHasCurrentUser=()=>true;
    assert.equal(disabled(),false);
    await c.advance(5);click('Начать сбор');await c.advance(3);
    const text=show();assert.equal(text.split('\n').length,3);
    assert.match(text,/снимок=10\/0\/0 .*замены=2 .*возвраты=2/);
    assert.doesNotMatch(text,/76561|synthetic|http|secret|appid|@|:\/\//);
    click('Копировать отчёт');assert.deepEqual(copied,[text]);
    click('Стереть');assert.ok(get('button','Начать сбор'));
});
for(const reason of ['logout','same account again','A to B','locked','missing owner','game','manual','expiry','unload']){
    test('STAR wipes preview and denies stale copy · '+reason,async t=>{
        const {c,click,show,login,get,app,switchTo,preview,copied,auth}=await fixture(t);
        login('synthetic',5);click('Начать сбор');await c.advance(3);assert.match(show(),/снимок=/);
        const copy=get('button','Копировать отчёт').onClick;
        if(reason==='logout')login('',0);
        if(reason==='same account again')login('synthetic',5);
        if(reason==='A to B')switchTo(2);
        if(reason==='locked')auth.locked=true;
        if(reason==='missing owner')app.GetCurrentUser=()=>null;
        if(reason==='game')c.emit('life',{nInstanceID:2,bRunning:true});
        if(reason==='manual')c.manual(true);
        if(reason==='expiry')c.now+=600001;
        if(reason==='unload')c.panel.onDismount();
        copy();assert.equal(preview.value,'');assert.deepEqual(copied,[]);
    });
}
test('STAR rejects pending results before consent and across re-login and private route',async t=>{
    const {c,click,show,login,hold,release,m}=await fixture(t);
    login('synthetic',5);hold();await c.step();click('Начать сбор');release();await flush();
    await c.step();hold();await c.step();login('',0);login('synthetic',5);click('Начать сбор');release();await flush();
    await c.step();
    for(const url of ['https://steamcommunity.com/id/synthetic/','https://store.steampowered.com/wishlist/','https://steamcommunity.com/workshop/','https://store.steampowered.com/?token=secret']){
        m.m_URL=url;await c.advance(3);
    }
    const text=show();assert.equal(text.split('\n').length,3);assert.match(text,/Магазин .*замены=0/);
});
test('STAR caps at 120 and stops',async t=>{
    const {c,click,login,get}=await fixture(t);
    login('synthetic',5);click('Начать сбор');await c.advance(130);
    const area={value:''};get('textarea').ref(area);click('Показать отчёт');
    assert.equal(area.value.split('\n').length,3);assert.match(area.value,/замены=119 /);assert.match(c.summary(),/120/);
});
import {median,verdict} from '../frontend/compare.ts';
test('median, either winner, small gap, outliers, insufficient samples',()=>{
    assert.equal(median([4,2,3,1]),3);
    assert.match(verdict([100,101,102],[300,301,302]),/Akamai/);
    assert.match(verdict([300,301,302],[100,101,102]),/Fastly/);
    assert.match(verdict([90,100,110],[110,112,115]),/Нет явного/);
    assert.match(verdict([90,95,520],[300,310,320]),/нестабильно/);
    assert.match(verdict([],[]),/Недостаточно/);
});
for(const kind of ['akamai','fastly','errors','mismatch','oversize','unreliable']){
    test('STAR manual no-store comparison · '+kind,async t=>{
        const {c,login,click,get}=await fixture(t);login('synthetic',5);
        const calls=[];
        c.ctx.fetch=async (url,opts)=>{
            calls.push({url,opts});
            if(kind==='errors'||kind==='unreliable'&&url.includes('akamai')&&calls.length<3)throw Error('private');
            const video=url.endsWith('.webm');
            if(video){
                if(kind==='oversize'||kind==='mismatch')throw Error();
                const bytes=new Uint8Array(131072);bytes.set([26,69,223,163]);
                c.now+=url.includes(kind)?15:35;
                return new Response(bytes,{status:206,headers:{'content-type':'video/webm'}});
            }
            const jpeg=new Uint8Array(kind==='oversize'?65537:kind==='mismatch'&&url.includes('akamai')?510:512);
            jpeg.set([255,216]);jpeg.set([255,217],jpeg.length-2);
            const stream=new ReadableStream({start(ctrl){
                ctrl.enqueue(jpeg.slice(0,5));ctrl.enqueue(jpeg.slice(5));ctrl.close();
            }});
            c.now+=url.includes(kind==='unreliable'?'akamai':kind)?10:35;
            return new Response(stream,{headers:{'content-type':'image/jpeg'}});
        };
        await c.step();assert.equal(calls.length,0);
        click('Сравнить CDN');await flush();assert.equal(calls.length,32);
        for(let i=0;i<calls.length;i++){
            const {url,opts}=calls[i];
            if(url.endsWith('.webm')){
                assert.match(url,/^https:\/\/shared\.(akamai|fastly)\.steamstatic\.com\/store_item_assets\/steam\/apps\/2373990\/extras\/[a-f0-9]{32}\.webm$/);
                assert.equal(opts.headers.Range,'bytes=0-131071');
            }else assert.match(url,/^https:\/\/shared\.(akamai|fastly)\.steamstatic\.com\/store_item_assets\/steam\/apps\/[0-9]+\/(?:[a-f0-9]{40}\/)?header.jpg$/);
            assert.equal(opts.credentials,'omit');assert.equal(opts.redirect,'error');
            assert.equal(opts.mode,'cors');assert.equal(opts.referrerPolicy,'no-referrer');assert.equal(opts.cache,'no-store');
            if(i%2)assert.equal(new URL(url).pathname,new URL(calls[i-1].url).pathname);
            if(i>=2)assert.notEqual(new URL(url).host,new URL(calls[i-2].url).host);
        }
        assert.match(c.summary(),kind==='akamai'?/Рекомендация · Akamai/:kind==='fastly'?/Рекомендация · Fastly/:kind==='unreliable'?/Нет явного/:/Недостаточно данных/);
        assert.ok(get('button','Начать сбор'));assert.equal(get('select').value,'akamai');
    });
}
for(const reason of ['cancel','game','login','manual','unload']){
    test('STAR aborts benchmark and drops late result · '+reason,async t=>{
        const {c,login,get}=await fixture(t);login('synthetic',5);
        let signal,finish,n=0;
        c.ctx.fetch=(_url,opts)=>{n++;signal=opts.signal;return new Promise(r=>finish=r);};
        const start=get('button','Сравнить CDN').onClick;start();start();assert.equal(n,1);
        if(reason==='cancel')get('button','Отменить · 0/32').onClick();
        if(reason==='game')c.emit('life',{nInstanceID:7,bRunning:true});
        if(reason==='manual')c.manual(true);
        if(reason==='login')login('synthetic',5);
        if(reason==='unload')c.panel.onDismount();
        assert.ok(signal.aborted);finish(new Response());await flush();assert.equal(n,1);
        assert.doesNotMatch(c.summary(),/Медиана полной/);
    });
}
import {groups,covers} from '../stats.ts';
test('statistics map every counter to its correct row and use dashes when unavailable',()=>{
    const sample=metrics();
    Object.keys(sample).forEach((key,index)=>sample[key]=index+1);
    const table=(section,mode='akamai',data=sample)=>groups(data,section,mode).flatMap(s=>s.rows.map(r=>r[1]));
    assert.deepEqual(table('Магазин'),[1,2,3,4,5,6,7,8,9,19,20,16,18,17,13]);
    assert.deepEqual(table('Мастерская'),[1,2,3,4,5,6,7,8,10,11,12,9,19,20,16,18,17]);
    assert.deepEqual(table('Профиль'),[1,2,3,4,5,9,19,20,16,18,17]);
    assert.deepEqual(covers(3,1).rows.map(r=>r[1]),[3,1]);
    assert.ok(table('Магазин','steam',metrics()).every(n=>n==='—'));
    assert.deepEqual(table('Мастерская','fastly',metrics()).slice(8,11),[0,'—','—']);
});
test('STAR display values in settings follow each sample including stale status',async t=>{
    const {c}=await fixture(t);
    const rows=()=>c.settings()[7].props.children[0][1].props.children[1].props.children[1].props.children;
    function value(i){return rows()[i].props.children[0].props.children[0].props.children;}
    assert.equal(value(0),2);
    await c.advance(3);assert.equal(value(0),5);
    assert.equal(value(5),5);
    c.ctx.MainWindowBrowserManager.m_lastLocation.pathname='/settings/';
    await c.advance(3);assert.equal(value(0),5);assert.match(c.summary(),/Прошлая сводка/);
});
test('STAR reports only allowed fault codes, never exception messages',async t=>{
    const {c,login,click,show,m}=await fixture(t);login('test',5);
    click('Начать сбор');
    m.m_URL='https://store.steampowered.com/app/1/';
    c.ctx.MILLENNIUM_API.MillenniumChromeDevToolsProtocol.prototype.send=async()=>{throw Error('private exception 127.0.0.1')};
    await c.advance(2);
    const report=show();
    assert.match(report,/akamai T2/);
    assert.doesNotMatch(report,/private|exception|http|127\.0|app/);
});
test('STAR report requires preview and rejects tampering, no focus and empty runs',async t=>{
    const {c,get,click,login,preview,copied}=await fixture(t);
    login('sample',5);click('Начать сбор');click('Остановить для просмотра');
    const button=()=>get('button','Копировать отчёт');
    get('textarea').ref(preview);assert.ok(button().disabled);click('Показать отчёт');
    assert.ok(button().disabled);button().onClick();assert.deepEqual(copied,[]);
    click('Стереть');click('Начать сбор');await c.step();click('Остановить для просмотра');
    get('textarea').ref(preview);assert.ok(button().disabled);click('Показать отчёт');
    assert.equal(button().disabled,false);
    const stale=button().onClick;
    const original=preview.value;preview.value+='secret';stale();assert.deepEqual(copied,[]);
    preview.value=original;preview.ownerDocument.hasFocus=()=>false;
    stale();assert.deepEqual(copied,[]);
    preview.ownerDocument.hasFocus=()=>true;
    click('Стереть');click('Начать сбор');await c.step();click('Остановить для просмотра');
    get('textarea').ref(preview);click('Показать отчёт');stale();assert.deepEqual(copied,[]);
});
for(const reason of ['erase','login','pause','expiry','repeat','unload']){
    test('STAR late clipboard acknowledgement cannot revive state · '+reason,async t=>{
        const {c,login,click,preview,show}=await fixture(t);
        login('sample',5);click('Начать сбор');await c.step();show();
        let finish;
        preview.ownerDocument.defaultView.navigator.clipboard.writeText=()=>new Promise(r=>finish=r);
        click('Копировать отчёт');assert.match(c.summary(),/Копирование…/);
        if(reason==='erase')click('Стереть');
        if(reason==='login')login('sample',5);
        if(reason==='pause')c.manual(true);
        if(reason==='expiry')c.now+=600001;
        if(reason==='repeat'){click('Стереть');click('Начать сбор');await c.step();}
        if(reason==='unload')c.panel.onDismount();
        finish();await flush();assert.equal(preview.value,'');
        assert.doesNotMatch(c.summary(),/Отчёт скопирован|Копирование…/);
    });
}
test('STAR mismatched sections, private markers and invalid numbers are not exported',async t=>{
    const {c,login,click,show}=await fixture(t);
    const proto=c.ctx.MILLENNIUM_API.MillenniumChromeDevToolsProtocol.prototype,send=proto.send;
    let bad;
    proto.send=async function(method,args){
        const value=await send(method,args);
        if(args.objectId)bad(value.result.value);
        return value;
    };
    login('sample',5);click('Начать сбор');
    for(const mutate of [v=>v[0]=7,v=>v[4]='secret',v=>v[4]=-1,v=>v[4]=76561198000000000,
        v=>v[4]=Infinity,v=>v[1]=0,v=>v[12]=50,v=>delete v[5],v=>v.push('hidden')]){
        bad=mutate;await c.step();
    }
    const out=show();assert.match(out,/Нет подтверждённых данных/);
    assert.doesNotMatch(out,/secret|hidden|Магазин|желаемого/);
});
for(const kind of ['disagree','timeout','short','bad-range','wrong-mime','not-ebml','full-response','hidden-range','cancel-video']){
    test('STAR video fragment and separate image results · '+kind,async t=>{
        const {c,login,get,click}=await fixture(t);
        login('test',5);
        let active=0,video=0,n=0,signal;
        const abortTimer=c.ctx.setTimeout;
        if(kind==='timeout')c.ctx.setTimeout=(fn,ms)=>abortTimer(fn,ms===2000?5:ms);
        c.ctx.fetch=async(url,opts)=>{
            assert.equal(++active,1);
            n++;
            try{
                const clip=url.endsWith('.webm');
                if(clip)video++;
                const fast=url.includes('.fastly.');
                c.now+=fast===clip?5:32;
                if(!clip){
                    const body=new Uint8Array(300);body.set([255,216]);body.set([255,217],298);
                    return new Response(body,{headers:{'content-type':'image/jpeg'}});
                }
                signal=opts.signal;
                if(kind==='timeout'||kind==='cancel-video')return await new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(Error())));
                const data=new Uint8Array(kind==='short'?9597:131072);
                if(kind!=='not-ebml')data.set([26,69,223,163]);
                const headers={'content-type':kind==='wrong-mime'?'text/plain':'video/webm'};
                if(kind!=='hidden-range')headers['content-range']=kind==='bad-range'?'bytes 2-131073/300000':'bytes 0-131071/300000';
                return new Response(new ReadableStream({start(ctrl){ctrl.enqueue(data.slice(0,1));ctrl.enqueue(data.slice(1));ctrl.close();}}),
                    {status:kind==='full-response'?200:206,headers});
            }finally{active--;}
        };
        click('Сравнить CDN');await flush();
        if(kind==='cancel-video'){
            click('Отменить · 4/32');await flush();assert.equal(n,5);assert.ok(signal.aborted);return;
        }
        if(kind==='timeout')await new Promise(r=>setTimeout(r,160));
        assert.equal(n,32);assert.equal(video,8);assert.equal(active,0);
        assert.match(c.summary(),/Рекомендация · Akamai/);
        if(['disagree','hidden-range'].includes(kind)){
            assert.match(c.summary(),/Рекомендация · Fastly/);assert.match(c.summary(),/Результаты расходятся/);
        }else{
            assert.match(c.summary(),/Недостаточно данных для общего вывода/);
            assert.match(c.summary(),kind==='timeout'?/таймаутов 4/:/ошибок 4/);
        }
        assert.equal(get('select').value,'akamai');
    });
}
