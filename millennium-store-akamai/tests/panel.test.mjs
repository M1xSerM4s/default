// Starlight JSX rendered in a compact desktop fixture. All data is synthetic.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {client,manager} from './package.mjs';
import {metrics} from '../stats.ts';

test('STAR report panel 272 × 750 · off, empty, active, ready, preview and keyboard',async t=>{
    const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium'});
    t.after(()=>browser.close());
    const page=await browser.newPage({viewport:{width:272,height:750}});
    await page.route('**/*',r=>r.abort());
    let login,section=2;
    const c=await client(undefined,{user:{RegisterForLoginStateChange(fn){login=fn;return {unregister(){}}}},
        app:{BHasCurrentUser:()=>true,LoginState:5,GetCurrentUser:()=>({strSteamID:'76561'+'4'.repeat(12)})}});
    t.after(()=>c.panel.onDismount());
    manager(c,'https://steamcommunity.com/workshop/');
    const m=c.ctx.MainWindowBrowserManager;
    c.ctx.MILLENNIUM_API.MillenniumChromeDevToolsProtocol=class {
        async send(method,args){
            if(method==='Target.getTargets')return {targetInfos:[{type:'page',targetId:'a',url:m.m_URL}]};
            if(method==='Target.attachToTarget')return {sessionId:'s'};
            if(method==='Page.createIsolatedWorld')return {executionContextId:1};
            if(method!=='Runtime.callFunctionOn')return {};
            if(!args.objectId)return {result:{type:'function',objectId:'h'}};
            const v=metrics();v.loaded=v.okStatic=v.aka=section===2?18:42;
            v.pending=v.waitStatic=v.fast=3;v.errors=v.errStatic=1;v.aka++;
            if(args.arguments[4].value){v.loaded+=31;v.pending+=4;v.errors+=1;}
            v.images=c.now/500;
            return {result:{value:[section,...Object.values(v),...(args.arguments[4].value?[31,4,1]:[])]}};
        }
    };
    login('fixture',5);await c.advance(9);
    function find(n,label){
        if(Array.isArray(n))return n.map(x=>find(x,label)).find(Boolean);
        if(!n?.props)return;
        if(n.type==='textarea'&&!label||n.type==='button'&&n.props.children===label)return n.props;
        return find(n.props.children,label);
    }
    const click=label=>find(c.settings(),label).onClick();
    const field={value:''};
    async function render(state,open=true){
        await page.evaluate(({tree,value,open})=>{
            document.body.replaceChildren();document.body.style.cssText='margin:0;background:#102033';
            function mount(n,parent){
                if(Array.isArray(n))return n.forEach(v=>mount(v,parent));
                if(n==null||typeof n==='boolean')return;
                if(!n.props){parent.append(String(n));return;}
                const el=document.createElement(n.type);parent.append(el);
                for(const [k,v] of Object.entries(n.props.style||{}))
                    el.style[k]=typeof v==='number'&&!['fontWeight','lineHeight','opacity'].includes(k)?v+'px':v;
                if(n.props['data-report'])el.dataset.report='true';
                if(n.props.disabled)el.disabled=true;
                mount(n.props.children,el);
                if(n.props.value!==undefined)el.value=n.props.value;
                if(el.tagName==='TEXTAREA'){el.rows=9;el.value=value;}
            }
            mount(tree,document.body);
            const d=document.querySelector('[data-report]');d.open=open;
            if(open)d.scrollIntoView({block:'start'});
            else if(d.getBoundingClientRect().bottom>550)throw Error('disclosure below fold');
            const root=document.body.firstChild;
            for(const el of [root,d,...d.querySelectorAll('button,textarea,div')]){
                if(el.clientWidth && el.scrollWidth>el.clientWidth+1)throw Error(el.tagName+' horizontal overflow');
            }
            if(open){
                const first=d.querySelector('button:not(:disabled)');
                if(!first || first.getBoundingClientRect().bottom>750)throw Error('missing primary control');
            }
        },{tree:JSON.parse(JSON.stringify(c.panel.content.type())),value:field.value,open});
        if(process.env.PANEL_DIR)await page.screenshot({path:process.env.PANEL_DIR+'/report-'+state+'.png'});
    }
    await render('closed',false);
    await page.locator('[data-report] summary').first().focus();await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');assert.equal(await page.evaluate(()=>document.activeElement.innerText),'Начать сбор');
    await render('off');click('Начать сбор');await render('empty');
    await c.advance(4);
    section=7;m.m_URL='https://store.steampowered.com/wishlist/';await c.advance(3);
    section=8;m.m_URL='https://steamcommunity.com/app/2/guides/';await c.advance(3);
    assert.match(c.summary(),/Список желаемого/);await render('recording');
    click('Остановить для просмотра');await render('ready');
    find(c.settings()).ref(field);click('Показать отчёт');await render('preview');
    assert.match(field.value,/Список желаемого/);
    await page.locator('textarea').focus();await page.keyboard.press('Control+End');
    assert.ok(await page.locator('textarea').evaluate(e=>e.scrollTop>0));
    login('',0);assert.equal(field.value,'');assert.doesNotMatch(JSON.stringify(c.settings()[4]),/Список желаемого/);
});

// Optional real React fixture, kept out of the plugin and the production dependency tree.
// Install react and react-dom 18.3.1 under build/react-test and set REACT_FIXTURE=1.
if(process.env.REACT_FIXTURE)test('STAR React keeps settings mounted through erase, expiry and restart',async t=>{
    const {build}=await import('esbuild');
    const {query,id}=await import('./package.mjs');
    const react=await build({stdin:{resolveDir:process.cwd()+'/build/react-test',contents:
        'window.SP_REACT=require("react");window.SP_JSX_FACTORY=require("react/jsx-runtime");window.createRoot=require("react-dom/client").createRoot;'},
        define:{'process.env.NODE_ENV':'"production"'},bundle:true,write:false,platform:'browser'});
    const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium'});
    t.after(()=>browser.close());
    const page=await browser.newPage({viewport:{width:272,height:750}});
    await page.route('**/*',r=>r.abort());
    page.setDefaultTimeout(9000);
    await page.setContent('<div id="panel"></div>');
    await page.addScriptTag({content:react.outputFiles[0].text});
    await page.evaluate(()=>{
        const register=()=>({unregister(){}});
        window.App={LoginState:5,BHasCurrentUser:()=>true,GetCurrentUser:()=>({strSteamID:'76561'+'3'.repeat(12)})};
        window.SteamClient={User:{RegisterForLoginStateChange(fn){fn('fixture',5);return register()}},
            Apps:{GetActiveGameActions:async()=>[],RegisterForGameActionStart:register,RegisterForGameActionEnd:register},
            GameSessions:{RegisterForAppLifetimeNotifications:register}};
        window.SteamUIStore={RunningApps:[],IsAnyAppRunning:()=>false,GetShowingLockScreen:()=>false};
        window.appStore={m_bIsInitialized:true};
        window.MILLENNIUM_API={definePlugin:fn=>fn,pluginConfig:{get:async()=>undefined}};
        window.Millennium={exposeObj(){}};
        window.MILLENNIUM_BACKEND_IPC={postMessage(){}};
        window.__millennium_plugin_console_binding__=()=>{};
        const timeout=window.setTimeout.bind(window);
        window.setTimeout=(fn,ms,...args)=>{
            if(ms===600000)window.expire=fn;
            return timeout(fn,ms,...args);
        };
    });
    await page.addScriptTag({content:query('frontend:bundle.js')});
    await page.evaluate(id=>window.createRoot(document.querySelector('#panel')).render(
        window.MILLENNIUM_SIDEBAR_NAVIGATION_PANELS[id].content),id);
    const summary=page.locator('details[data-report] > summary');
    const button=name=>page.getByRole('button',{name,exact:true});
    await summary.click();
    await button('Начать сбор').click();
    await page.evaluate(()=>window.drawer=document.querySelector('details[data-report]'));
    for(const end of ['erase','expiry']){
        await button('Остановить для просмотра').click();
        await button('Показать отчёт').click();
        await page.locator('textarea').waitFor({state:'visible'});
        assert.match(await page.locator('textarea').inputValue(),/Нет подтверждённых данных/);
        if(end==='erase')await button('Стереть').click();
        else await page.evaluate(()=>{
            const old=document.querySelector('textarea');
            window.expire();
            if(old.value || old.getClientRects().length)throw Error('preview not hidden immediately');
        });
        await summary.getByText('Выкл',{exact:true}).waitFor();
        await summary.click();await summary.click();
        assert.ok(await page.evaluate(()=>window.drawer===document.querySelector('details[data-report]')));
        await button('Начать сбор').click({timeout:2500});
        await button('Остановить для просмотра').waitFor({state:'visible'});
    }
});
