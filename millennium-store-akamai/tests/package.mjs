import {execFileSync} from 'node:child_process';
import vm from 'node:vm';
import assert from 'node:assert/strict';
export const id='com.m1xserm4s.storeakamai';
export const query=(q,file='build/'+id+'.star')=>execFileSync(process.execPath,[
    'node_modules/@steambrew/starlight/bin/starlight.js','-i',file,'-q',q
],{encoding:'utf8'});

export async function client() {
    const handlers=new Map(), logs=[];
    const state={now:0,running:[],actions:[],any:false,ready:true, handlers, logs};
    const register=key=>fn=>{
        assert.equal(handlers.has(key),false);
        handlers.set(key,fn);
        return {unregister(){ handlers.delete(key); }};
    };
    const jsx=(type,props)=>({type,props});
    const ctx={
        performance:{now:()=>state.now},Date:{now:()=>state.now},
        SteamClient:{
            GameSessions:{RegisterForAppLifetimeNotifications:register('life')},
            Apps:{GetActiveGameActions:()=>state.actions, RegisterForGameActionStart:register('start'),
                RegisterForGameActionEnd:register('end')}
        },
        appStore:{get m_bIsInitialized(){return state.ready;}},
        SteamUIStore:{get RunningApps(){return state.running;},IsAnyAppRunning:()=>state.any},
        __millennium_plugin_console_binding__:s=>logs.push(JSON.parse(s).message),
        setInterval(fn,ms){ if(ms===500)state.poll=fn; return 1; }, clearInterval(){},
        addEventListener(type,fn){state[type]=fn;},
        removeEventListener(type){delete state[type];},
        SP_REACT:{useState:v=>[v,()=>{}],useEffect(){}},SP_JSX_FACTORY:{jsx,jsxs:jsx},
        MILLENNIUM_API:{definePlugin:fn=>fn, Field:'field',ToggleField:'toggle'},
        Millennium:{exposeObj(){}},MILLENNIUM_BACKEND_IPC:{postMessage(){}}
    };
    ctx.window=ctx;
    vm.runInNewContext(query('frontend:bundle.js'),ctx);
    const flush=()=>new Promise(resolve=>setImmediate(resolve));
    await flush();
    state.ctx=ctx;
    state.emit=(key,...args)=>handlers.get(key)(...args);
    state.step=async(ms=500)=>{state.now+=ms;state.poll();await flush()};
    state.advance=async n=>{for(let i=0;i<n;i++)await state.step()};
    state.panel=ctx.MILLENNIUM_SIDEBAR_NAVIGATION_PANELS[id];
    state.settings=()=>state.panel.content.type().props.children;
    state.status=()=>state.settings()[0].props.children;
    state.manual=value=>state.settings()[2].props.onChange(value);
    state.summary=()=>state.settings()[1].props.children;
    state.toggle=v=>state.settings()[3].props.onChange(v);
    state.report=(...args)=>ctx.PLUGIN_LIST[id].pageReport(...args);
    state.allowed=()=>ctx.PLUGIN_LIST[id].mayPrepare();
    return state;
}
