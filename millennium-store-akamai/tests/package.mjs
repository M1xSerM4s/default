import {execFileSync} from 'node:child_process';
import vm from 'node:vm';
import assert from 'node:assert/strict';
export const id='com.m1xserm4s.storeakamai';
export const query=(q,file='build/'+id+'.star')=>execFileSync(process.execPath,[
    'node_modules/@steambrew/starlight/bin/starlight.js','-i',file,'-q',q
],{encoding:'utf8'});

export async function client(config={get:async()=>undefined,set:async()=>{}},identity={}) {
    const handlers=new Map(), logs=[];
    const state={now:0,running:[],actions:[],any:false,ready:true, handlers, logs};
    const register=key=>fn=>{
        assert.equal(handlers.has(key),false);
        handlers.set(key,fn);
        return {unregister(){ handlers.delete(key); }};
    };
    const jsx=(type,props)=>({type,props});
    const ctx={URL,AbortController,setTimeout,clearTimeout,
        performance:{now:()=>state.now},Date:{now:()=>state.now},
        App:identity.app,SteamClient:{User:identity.user,
            GameSessions:{RegisterForAppLifetimeNotifications:register('life')},
            Apps:{GetActiveGameActions:()=>state.actions, RegisterForGameActionStart:register('start'),
                RegisterForGameActionEnd:register('end')}
        },
        appStore:{get m_bIsInitialized(){return state.ready;}},
        SteamUIStore:{GetShowingLockScreen:()=>identity.locked??false,get RunningApps(){return state.running;},IsAnyAppRunning:()=>state.any},
        __millennium_plugin_console_binding__:s=>logs.push(JSON.parse(s).message),
        setInterval(fn,ms){ if(ms===500)state.poll=fn; return 1; }, clearInterval(){},
        addEventListener(type,fn){state[type]=fn;},
        removeEventListener(type){delete state[type];},
        SP_REACT:{useState:v=>[v,()=>{}],useEffect(){}},SP_JSX_FACTORY:{jsx,jsxs:jsx},
        MILLENNIUM_API:{pluginConfig:config,definePlugin:fn=>fn, Field:'field',ToggleField:'toggle'},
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
    state.status=()=>state.settings()[1].props.children[0].props.children[1].props.children;
    function toggle(i,value){
        const button=state.settings()[3].props.children[i];
        if(button.props['aria-checked']!==value)button.props.onClick();
    }
    state.manual=value=>toggle(0,value);
    state.summary=()=>JSON.stringify(state.settings());
    state.toggle=value=>toggle(1,value);
    state.allowed=()=>state.status()==='Активен';
    return state;
}

export function manager(c,url="https://store.steampowered.com/"){
    c.ctx.MainWindowBrowserManager={m_lastLocation:{pathname:'/browser/'},m_URL:url};
    const view={BrowserWindow:{name:'SP Desktop_uid0',document:{hidden:false}},
        IsMainDesktopWindow:()=>true,IsOverlayWindow:()=>false,BIsOverlayPath:()=>false};
    c.ctx.SteamUIStore.GetFocusedWindowInstance=()=>view;
    return view;
}
export async function worker(){
    const c=await client();manager(c);
    let code;
    c.ctx.MILLENNIUM_API.MillenniumChromeDevToolsProtocol=class {
        async send(method,args){
            if(method==='Target.getTargets')return {targetInfos:[{type:'page',targetId:'a',url:c.ctx.MainWindowBrowserManager.m_URL}]};
            if(method==='Target.attachToTarget')return {sessionId:'s'};
            if(method==='Page.createIsolatedWorld')return {executionContextId:7};
            if(method==='Runtime.callFunctionOn')code=args.functionDeclaration;
            return {};
        }
    };
    await c.advance(8);
    assert.ok(code?.startsWith('function(){var graphics'),c.summary());
    return code;
}
// Test-only lease clock. The real controller and isolated context are exercised
// separately in connection.test.mjs. No page calls into the production client.
export async function driven(){
    return '('+function drive(install){
        const renew=install();
        let order=0;
        async function tick(){
            const request=++order;
            const url=location.href,sent=Date.now();
            try{
                let ok=window.access??(window.mode==='bridge'?window.gate:
                    window.mode==='hung'?()=>new Promise(r=>{window.release??=r;window.attempts=(window.attempts||0)+1}):
                    window.mode==='bad'?{type:'string',value:true}:window.mode!=='deny'&&window.mode!=='error');
                if(typeof ok==='function')ok=await ok();
                if(request!==order || !ok || ok!==true)return;
                const result=renew(url,sent,false,window.cdn);
                if(Array.isArray(result)){window.calls++;window.counts=result;}
            }catch{}
        }
        setInterval(tick,300);tick();
        document.addEventListener('DOMContentLoaded',tick);
    }.toString()+')('+await worker()+')';
}
