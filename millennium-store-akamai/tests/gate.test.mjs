import {test} from 'node:test';
import assert from 'node:assert/strict';
import {client,id,query} from './package.mjs';

test('STAR: expected metadata, lifecycle and two bundles',()=>{
    const meta=JSON.parse(query('metadata'));
    assert.equal(meta.id,id);
    assert.equal(meta.version,'0.2.1');
    assert.equal(meta.entry,'backend/main.lua');
    assert.match(query('backend:backend/main.lua'),/ready/);
    for(const key of ['frontend','webkit']) {
        assert.deepEqual(JSON.parse(query(key)).map(x=>x.name),['bundle.js']);
        assert.doesNotMatch(query(key+':bundle.js'),/\/workspace\/|\/tmp\/|sourceMappingURL/);
    }
});
test('initial hold and minimum information',async()=>{
    const c=await client();
    assert.equal(c.allowed(),false);
    await c.advance(7);
    assert.equal(c.allowed(),false);
    await c.step();
    assert.equal(c.status(),'Активен');
    assert.equal(c.allowed(),true);
    assert.deepEqual([...c.handlers.keys()],['life','start','end']);
    assert.deepEqual(Object.keys(c.ctx.PLUGIN_LIST[id]).filter(k=>!k.startsWith('__') && k!=='default'),['mayPrepare','pageReport']);
    await c.advance(10);
    assert.deepEqual(c.logs,['Ожидание — 4 с','Активен']);
});
test('game already running, minimized, multiple apps, incomplete overview',async()=>{
    const c=await client();
    c.running=[{},{}]; await c.advance(10);
    assert.equal(c.status(),'Пауза — игра');
    c.running.pop(); await c.advance(9); assert.equal(c.allowed(),false);
    c.running=[];c.any=true;await c.advance(9);assert.equal(c.allowed(),false);
    c.any=false;await c.advance(8); assert.equal(c.allowed(),false);
    await c.step();assert.equal(c.allowed(),true);
    c.running=[{}];assert.equal(c.allowed(),false);
});
test('two shortcuts with unAppID zero and different instance handles',async()=>{
    const c=await client();await c.advance(8);
    for(const n of [11111,22222]) c.emit('life',{unAppID:0,nInstanceID:n,bRunning:true});
    assert.equal(c.allowed(),false);
    c.emit('life',{unAppID:0,nInstanceID:22222,bRunning:false});
    await c.advance(10);assert.equal(c.allowed(),false);
    c.emit('life',{unAppID:0,nInstanceID:11111,bRunning:false});
    await c.advance(9);assert.equal(c.allowed(),true);
    assert.doesNotMatch(c.logs.join(' '),/11111|22222/);
});
test('launch snapshot, cancellation, handover and immediate event',async()=>{
    const c=await client();
    c.actions=[{strActionName:'LaunchApp'}];await c.advance(10); assert.equal(c.allowed(),false);
    c.actions=[];await c.advance(9);assert.equal(c.allowed(),true);
    c.emit('start',7,'0','LaunchApp');assert.equal(c.allowed(),false);
    await c.advance(10);assert.equal(c.allowed(),false);
    c.emit('end',7);await c.advance(7); c.running=[{}];await c.advance(5);assert.equal(c.allowed(),false);
    c.running=[];await c.advance(9);assert.equal(c.allowed(),true);
});
test('manual toggle does not override game state and cleanup removes subscriptions',async()=>{
    const c=await client();await c.advance(8);c.manual(true);
    assert.equal(c.allowed(),false);assert.equal(c.status(),'Ручная пауза');
    c.ctx.PLUGIN_LIST[id].default();assert.equal(c.allowed(),false);assert.equal(c.handlers.size,3);
    c.running=[{}];await c.step();c.manual(false);assert.equal(c.allowed(),false);
    c.running=[];await c.advance(9);assert.equal(c.allowed(),true);
    c.panel.onDismount();assert.equal(c.handlers.size,0);assert.equal(c.allowed(),false);
});
test('uninitialized, missing and malformed signals deny access',async()=>{
    const c=await client();c.ready=false;await c.advance(9);
    assert.equal(c.status(),'Нет сигнала');
    c.ready=true;c.actions=[{}];await c.advance(9);assert.equal(c.allowed(),false);
    c.actions=[];await c.advance(9);assert.equal(c.allowed(),true);
    c.ctx.SteamClient.Apps.GetActiveGameActions=()=>Promise.reject(new Error());
    await c.step();assert.equal(c.allowed(),false);
    c.ctx.SteamClient.Apps.GetActiveGameActions=()=>[];await c.advance(9);
    assert.equal(c.allowed(),true);
    delete c.ctx.SteamClient.GameSessions;assert.equal(c.allowed(),false);
    c.panel.onDismount();c.ctx.PLUGIN_LIST[id].default();await c.advance(10);assert.equal(c.allowed(),false);
});
test('stale async result cannot override game event or stalled signal',async()=>{
    const c=await client();await c.advance(8);
    let resolve;c.actions=new Promise(r=>resolve=r);await c.step();
    c.emit('life',{bRunning:true,nInstanceID:8});resolve([]);await c.step();
    assert.equal(c.allowed(),false);
    c.emit('life',{bRunning:false,nInstanceID:8});c.actions=[];await c.advance(9);assert.equal(c.allowed(),true);
    c.actions=new Promise(r=>resolve=r);await c.advance(4);assert.equal(c.allowed(),false);
    assert.equal(c.status(),'Нет сигнала');
    c.actions=[];await c.step();resolve([{strActionName:'LaunchApp'}]);await c.advance(8);
    assert.equal(c.allowed(),true);
    c.now+=1600;assert.equal(c.allowed(),false);
});
test('invalid lifetime event or subscription cannot grant permission',async()=>{
    const c=await client();await c.advance(8);
    c.emit('life',{bRunning:true});assert.equal(c.allowed(),false);
    assert.equal(c.handlers.size,0);c.panel.onDismount();
    let n=0;
    c.ctx.SteamClient.GameSessions.RegisterForAppLifetimeNotifications=()=>{n++};
    c.ctx.PLUGIN_LIST[id].default();await c.advance(12);
    assert.equal(c.allowed(),false);assert.equal(n,1);
});
test('client cache lifecycle keeps manual pause, subscriptions and restart delay',async()=>{
    const c=await client();await c.advance(8);c.manual(true);
    c.pagehide();c.pageshow();assert.equal(c.handlers.size,3);
    assert.equal(c.status(),'Ручная пауза');
    c.manual(false);await c.advance(8);assert.equal(c.allowed(),false);
    await c.step();assert.equal(c.allowed(),true);
    c.panel.onDismount();assert.equal(c.pagehide,undefined);assert.equal(c.pageshow,undefined);
});
test('volatile diagnostics distinguish requests, last report, staleness and shutdown',async()=>{
    const c=await client();
    const numbers=[2,4,3,2,1,0,6,1,2];
    assert.match(c.summary(),/нет запросов/);
    assert.equal(c.report(...numbers),false);
    assert.equal(c.allowed(),false);assert.match(c.summary(),/отказ/);
    await c.advance(8);assert.equal(c.allowed(),true);
    assert.match(c.summary(),/Сводки от страницы ещё нет/);
    assert.equal(c.report(...numbers),false);
    assert.match(c.summary(),/Мастерская.*\nСсылки 4 · IMG 3/);
    c.toggle(true);
    assert.equal(c.report(...numbers),false);
    await c.advance(2);c.allowed();assert.equal(c.report(...numbers),true);
    c.emit('start',100,0,'LaunchApp');assert.equal(c.report(...numbers),false);
    c.now+=9000;assert.match(c.summary(),/нет свежей связи.*9 с назад/);
    c.panel.onDismount();assert.match(c.summary(),/нет запросов/);
});
test('reject malformed, excessive, stale and manual-pause reports',async()=>{
    const c=await client();await c.advance(8);c.allowed();c.toggle(true);
    const values=[0,1,2,3,4,5,6,7,8];
    for (const bad of [[...values,9],values.slice(0,8),[7,...values.slice(1)],
        ...[-1,1.5,NaN,Infinity,65536,'4',false,null,{},[]].map(n=>[0,n,...values.slice(2)])]){
        assert.equal(c.report(...bad),false);
    }
    assert.match(c.summary(),/Сводки от страницы ещё нет/);
    await c.advance(2);assert.equal(c.report(...values),false);
    c.allowed();c.manual(true);assert.equal(c.report(...values),false);
    assert.match(c.summary(),/Сводки от страницы ещё нет/);
});
