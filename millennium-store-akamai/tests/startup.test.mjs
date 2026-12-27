import vm from 'node:vm';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {query} from './package.mjs';

const code=query('webkit:bundle.js');
for(const url of ['about:blank','data:text/html,']) test('provisional '+url+' waits for public interactive document',async()=>{
    let calls=0,listeners=0,reads=0,tick;
    const ctx={
        performance:{now:()=>0},location:new URL(url),name:'',
        navigator:{userAgent:'Valve Steam Client'},
        document:{readyState:'loading',body:{},querySelector(){reads++;return null;},
            addEventListener(){listeners++},removeEventListener(){listeners--}},
        IntersectionObserver:class {},addEventListener(){listeners++},removeEventListener(){listeners--},
        setInterval(fn){tick=fn;return 1},clearInterval(){},setTimeout,clearTimeout,
        MILLENNIUM_API:{ffi:()=>async()=>{calls++;return false}},
        __millennium_plugin_console_binding__(){}
    };
    ctx.window=ctx.top=ctx;
    await vm.runInNewContext(code,ctx);
    tick();
    ctx.location=new URL('https://store.steampowered.com/');tick();
    assert.deepEqual([listeners,reads,calls],[0,0,0]);
    ctx.document.readyState='interactive';tick();
    await new Promise(resolve=>setImmediate(resolve));
    assert.ok(listeners>0);assert.equal(calls,1);
    ctx.location=new URL('https://store.steampowered.com/account/');
    const n=reads;tick();tick();
    assert.deepEqual([listeners,reads,calls],[0,n,1]);
});
