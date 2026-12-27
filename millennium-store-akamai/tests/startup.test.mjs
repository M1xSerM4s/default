import {test} from 'node:test';
import assert from 'node:assert/strict';
import {client,manager} from './package.mjs';
import {decode} from '../frontend/diagnostics.ts';

test('only a bounded numeric report can reach settings',()=>{
    const good=[2,...Array(13).fill(1)];
    assert.equal(decode(good).section,'Мастерская');
    for(const item of [null,[],{},good.slice(1),[...good,1],[7,...good.slice(1)],
        ...[null,NaN,Infinity,-1,1.5,'secret',false,{},[]].map(n=>[2,n,...good.slice(2)])])
        assert.equal(decode(item),undefined);
});
for(const stage of ['Target.getTargets','Target.attachToTarget','Page.createIsolatedWorld','Runtime.callFunctionOn']){
    test('game during '+stage+' invalidates result, only teardown permitted',async()=>{
        const c=await client();
        manager(c);
        const calls=[];
        let release;
        c.ctx.MILLENNIUM_API.MillenniumChromeDevToolsProtocol=class {
            async send(method){
                calls.push(method);
                if(method===stage)await new Promise(r=>release=r);
                return {targetInfos:[{url:c.ctx.MainWindowBrowserManager.m_URL,type:'page',targetId:'t'}],
                    sessionId:'s',executionContextId:5,result:{type:'function',objectId:'r'}};
            }
        };
        await c.advance(8);assert.equal(calls.at(-1),stage);
        c.emit('life',{nInstanceID:10,bRunning:true});
        release();await c.advance(10);
        assert.equal(calls.filter(m=>m!=='Target.detachFromTarget').at(-1),stage);
        assert.equal(calls.filter(m=>m==='Runtime.callFunctionOn').length,stage==='Runtime.callFunctionOn'?1:0);
        assert.equal(calls.filter(m=>m==='Target.detachFromTarget').length,stage==='Target.getTargets'?0:1);
        assert.match(c.summary(),/Пауза — игра/);
    });
}
test('early manager address, stalled SDK, reject late attach and recover after navigation',async()=>{
    const c=await client();manager(c);
    const m=c.ctx.MainWindowBrowserManager;
    m.m_bLoading=true;m.m_URLRequested='https://steamcommunity.com/workshop/';
    const calls=[];let resolve;
    c.ctx.MILLENNIUM_API.MillenniumChromeDevToolsProtocol=class {
        async send(method){
            calls.push(method);
            if(method==='Target.getTargets')return {targetInfos:[{url:m.m_URLRequested,type:'page',targetId:'t'}]};
            if(method==='Target.attachToTarget')return new Promise(r=>resolve=r);
            return {};
        }
    };
    await c.advance(8);await new Promise(r=>setTimeout(r,1700));
    assert.match(c.summary(),/A1/);
    m.m_URLRequested='https://steamcommunity.com/chat/';
    resolve({sessionId:'expired'});await c.step();
    assert.deepEqual(calls,['Target.getTargets','Target.attachToTarget','Target.detachFromTarget']);
    assert.match(c.summary(),/B3/);
});
