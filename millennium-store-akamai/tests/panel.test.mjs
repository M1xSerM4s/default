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
