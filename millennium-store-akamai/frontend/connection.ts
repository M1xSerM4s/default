import type {CDN} from "../cdn";
import type {journal} from "./journal";
import {MillenniumChromeDevToolsProtocol,Router} from "millennium";
import {surface,sections,rescueRoute} from "../webview/surfaces";
import {pageKey,requested} from "../webview/address";
import worker from "../build/worker";
import {decode,Sample,Stage} from "./diagnostics";

type Manager={DisplayURL?:string;m_URL?:string;m_bLoading?:boolean;m_URLRequested?:string;
    m_lastLocation?:{pathname:string}};
type Desktop={BrowserWindow:Window;BIsOverlayPath():boolean;IsMainDesktopWindow():boolean;IsOverlayWindow():boolean};
type Match={url:string;desktop:Window;loading:boolean;route:object};
type Session=Match & {id:string;handle?:string;marker:object};
type Target={type:string;targetId:string;url:string;urlFragment?:string;subtype?:string;openerId?:string};
function targetMatches(item:Target,expected:string) {
    if(item.type!=="page" || item.subtype || item.openerId || !item.targetId || typeof item.url!=="string") return false;
    const fragment=item.urlFragment??"";
    if(fragment && (!fragment.startsWith("#") || item.url.includes("#") && !item.url.endsWith(fragment)))return false;
    return pageKey(item.url+(item.url.includes("#")?"":fragment))===expected;
}
function select():Match|Stage {
    try {
        const m=(window as Window & {MainWindowBrowserManager?:Manager}).MainWindowBrowserManager;
        if (!m) return "B0";
        if (!/^\/browser\//.test(m.m_lastLocation?.pathname??"")) return "B1";
        const url=m.DisplayURL ?? (m.m_bLoading?m.m_URLRequested:m.m_URL);
        if(!url) return "B0";
        const parsed=new URL(url);
        if(parsed.href!==url || !surface(parsed)) return "B3";
        let main=window.SteamUIStore?.GetFocusedWindowInstance?.() as unknown as Desktop|undefined;
        if(!main) {
            const list=Router?.WindowStore?.SteamUIWindows?.filter(w=>w.BrowserWindow?.name==="SP Desktop_uid0");
            if(list?.length===1) main=list[0] as unknown as Desktop;
        }
        const desktop=main?.BrowserWindow;
        if(!main || !desktop || desktop.name!=="SP Desktop_uid0" || desktop.closed ||
            desktop.document.hidden!==false || main.IsMainDesktopWindow?.()!==true ||
            main.IsOverlayWindow?.()!==false || main.BIsOverlayPath?.()!==false) return "B2";
        return {url:pageKey(url),desktop,loading:m.m_bLoading===true,route:m.m_lastLocation!};
    } catch {return "B2";}
}

let api:MillenniumChromeDevToolsProtocol|undefined;
export function connection(permitted:()=>boolean,auto:()=>boolean,choice:()=>CDN,log:ReturnType<typeof journal>) {
    let session:Session|undefined, sample:Sample|undefined;
    let idle:Match|undefined;
    let lastIssue:Stage|undefined;
    let stage:Stage="P0", revision=0, pending=false, until=0, failures=0, stopped=false;
    const mark=(next:Stage)=>{
        if(next==="OK") lastIssue=undefined;
        else if(!["P0","B1","B2","B3"].includes(next)) lastIssue=next;
        stage=next;
    };
    const detach=(id:string)=>{
        // Teardown only. No page command is needed for expiry.
        try {void api?.send("Target.detachFromTarget",{sessionId:id}).catch(()=>{});} catch { /* client closed */ }
    };
    function drop() {
        const old=session;
        session=undefined;
        if(old) detach(old.id);
    }
    function pause() {
        revision++;idle=undefined;until=failures=0;
        drop();mark("P0");
    }
    async function tick() {
        if(stopped || !permitted()) return;
        if(pending) return;
        const match=select();
        if(typeof match==="string") {idle=undefined;until=failures=0;drop();mark(match);return;}
        if(idle && idle.url===match.url && idle.desktop===match.desktop &&
            idle.route===match.route && idle.loading===match.loading) return;
        if(idle) {idle=undefined;until=failures=0;}
        if(Date.now()<until) return;
        if(session && (session.url!==match.url || session.desktop!==match.desktop)) drop();
        const generation=revision,mode=choice();
        const section=sections[surface(new URL(match.url))!];
        const token=log.ticket();
        const sameRoute=()=>{const current=select();return typeof current!=="string" && current.route===match.route;};
        const live=()=>{
            if(stopped || generation!==revision || !permitted()) return false;
            const current=select();
            return typeof current!=="string" && current.url===match.url && current.desktop===match.desktop;
        };
        pending=true;
        let error:Stage="A0";
        async function wait<T>(task:Promise<T>,attachment=false):Promise<T> {
            let timer:number|undefined;
            let expired=false;
            try {
                const timeout=new Promise<never>((_,reject)=>{
                    timer=window.setTimeout(()=>{expired=true;error="A1";reject(new Error());},1600);
                });
                const value=await Promise.race([task.then(v=>{
                    if(attachment && (expired || !live())) {
                        const id=(v as {sessionId?:string})?.sessionId;
                        if(id) detach(id);
                    }
                    return v;
                }),timeout]);
                if(!live()) throw new Error();
                return value;
            } finally {window.clearTimeout(timer);}
        }
        try {
            if(!api) api=new MillenniumChromeDevToolsProtocol("com.m1xserm4s.storeakamai");
            if(typeof api.send!=="function" || !live()) throw new Error();
            if(!session) {
                error="T2";
                // Only match metadata. Never visit other targets or retain the list.
                const {targetInfos}=await wait(api.send("Target.getTargets",{filter:[{type:"page"}]}));
                const matches=targetInfos.filter((item:Target)=>targetMatches(item,match.url));
                if(matches.length!==1){error=matches.length?"T1":"T0";throw new Error();}
                error="C0";
                const targetId=matches[0].targetId;
                const result=await wait(api.send("Target.attachToTarget",{targetId,flatten:true}),true);
                if(!result.sessionId) throw new Error();
                session={...match,id:result.sessionId,marker:{}};
                error="C1";
                // Chromium uses the top-level page target id as the main frame id.
                // A mismatch fails closed. Do not enumerate child frames.
                const world=await wait(api.send("Page.createIsolatedWorld",{
                    frameId:targetId,worldName:"com.m1xserm4s.storeakamai.graphics.v41"
                },session.id));
                if(!Number.isSafeInteger(world.executionContextId) || world.executionContextId<=0) throw new Error();
                error="C2";
                const installed=await wait(api.send("Runtime.callFunctionOn",{
                    executionContextId:world.executionContextId,functionDeclaration:worker,
                    returnByValue:false,silent:true
                },session.id));
                if(installed.exceptionDetails || installed.result?.type!=="function" || !installed.result.objectId) throw new Error();
                session.handle=installed.result.objectId;
            }
            error="C3";
            if(!live() || !session?.handle) throw new Error();
            // The function handle is bound to the document. Never fall back to
            // the default context, even when the next URL is identical.
            const sent=Date.now();
            const observe=rescueRoute(new URL(match.url)) && token!==undefined && token===log.ticket();
            const reply=await wait(api.send("Runtime.callFunctionOn",{
                objectId:session.handle,functionDeclaration:"function(url,time,show,cdn,observe){return this(url,time,show,cdn,observe)}",
                arguments:[{value:match.url},{value:sent},{value:auto()},{value:mode},{value:observe}],returnByValue:true,silent:true
            },session.id));
            if(reply.exceptionDetails || Date.now()<sent || Date.now()-sent>=850) throw new Error();
            const value=reply.result?.value;
            if(typeof value==="number") {
                error=value===1 || value===4?"D0":value===2?"D1":"D2";
                // Stay dormant until Steam changes the route, loading state or focused window.
                if(value===2 || value===4 || (value===1 && failures>=5)) idle=match;
                throw new Error();
            }
            const data=decode(observe && Array.isArray(value)?value.slice(0,-3):value);
            if(!data || value[0]!==section){error="D1";throw new Error();}
            if(token!==undefined && sameRoute()){
                if(session.route!==match.route){session.marker={};session.route=match.route;}
                const c=data.counts;
                const ugc:number[]=observe?Array.from(value.slice(-3)):[];
                if((!observe || (ugc[0]<=c.loaded && ugc[1]<=c.pending && ugc[2]<=c.errors)) &&
                    c.okStatic+c.waitStatic+c.errStatic===c.aka+c.fast &&
                    c.okStatic<=c.loaded && c.waitStatic<=c.pending && c.errStatic<=c.errors &&
                    c.rescued<=c.tried && (![5,7].includes(section) ||
                    c.okStatic+c.waitStatic+c.errStatic===c.loaded+c.pending+c.errors))
                    log.record(token,session.marker,mode,section,c,ugc);
            }
            sample={...data,time:sent,mode,fastly:new URL(match.url).searchParams.get("_cdn")==="fastly",akamai:requested(match.url)};
            failures=0;mark("OK");
        } catch {
            drop();
            if(generation===revision && !stopped) {
                if(token!==undefined && live() && sameRoute())log.fault(token,mode,error);
                mark(error);
                failures++;
                until=Date.now()+Math.min(5000,250*2**Math.min(5,failures-1));
            }
        } finally {pending=false;}
    }
    function view() {
        const elapsed=sample ? Date.now()-sample.time:Infinity;
        const selected=stage==="OK" && session && permitted()?select():undefined;
        const fresh=!!session && !!selected && typeof selected!=="string" && selected.desktop===session.desktop &&
            selected.url===session.url && elapsed>=0 && elapsed<850;
        return {lastIssue,stage:stage==="OK" && !fresh?"B1" as Stage:stage,sample,fresh};
    }
    return {tick,view,pause,stop(){stopped=true;pause();sample=undefined;}};
}
