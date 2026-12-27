import {MillenniumChromeDevToolsProtocol,Router} from "millennium";
import {surface} from "../webview/surfaces";
import worker from "../build/worker";
import {decode,Sample,Stage} from "./diagnostics";

type Manager={DisplayURL?:string;m_URL?:string;m_bLoading?:boolean;m_URLRequested?:string;
    m_lastLocation?:{pathname:string}};
type Desktop={BrowserWindow:Window;BIsOverlayPath():boolean;IsMainDesktopWindow():boolean;IsOverlayWindow():boolean};
type Match={url:string;desktop:Window};
type Session=Match & {id:string;handle?:string};
type Target={type:string;targetId:string;url:string;subtype?:string;openerId?:string};
function select():Match|Stage {
    try {
        const m=(window as Window & {MainWindowBrowserManager?:Manager}).MainWindowBrowserManager;
        if (!m) return "B0";
        if (!/^\/browser\//.test(m.m_lastLocation?.pathname??"")) return "B1";
        const url=m.DisplayURL ?? (m.m_bLoading?m.m_URLRequested:m.m_URL);
        if(!url) return "B0";
        const parsed=new URL(url);
        if(parsed.href!==url || !surface(parsed) || /^\/(?:wishlist|id|profiles)(?:\/|$)/i.test(parsed.pathname)) return "B3";
        let main=window.SteamUIStore?.GetFocusedWindowInstance?.() as unknown as Desktop|undefined;
        if(!main) {
            const list=Router?.WindowStore?.SteamUIWindows?.filter(w=>w.BrowserWindow?.name==="SP Desktop_uid0");
            if(list?.length===1) main=list[0] as unknown as Desktop;
        }
        const desktop=main?.BrowserWindow;
        if(!main || !desktop || desktop.name!=="SP Desktop_uid0" || desktop.closed ||
            desktop.document.hidden!==false || main.IsMainDesktopWindow?.()!==true ||
            main.IsOverlayWindow?.()!==false || main.BIsOverlayPath?.()!==false) return "B2";
        return {url,desktop};
    } catch {return "B2";}
}

let api:MillenniumChromeDevToolsProtocol|undefined;
export function connection(permitted:()=>boolean,auto:()=>boolean) {
    let session:Session|undefined, sample:Sample|undefined;
    let lastIssue:Stage|undefined;
    let stage:Stage="P0", revision=0, pending=false, until=0, failures=0, stopped=false;
    const mark=(next:Stage)=>{
        if(next==="OK") lastIssue=undefined;
        else if(!["P0","B1","B2","B3"].includes(next)) lastIssue=next;
        if(stage!==next) {stage=next; console.log("[Store Akamai] "+next);}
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
        revision++;until=failures=0;
        drop();mark("P0");
    }
    async function tick() {
        if(stopped || !permitted()) return;
        if(pending || Date.now()<until) return;
        const match=select();
        if(typeof match==="string") {drop();mark(match);return;}
        if(session && (session.url!==match.url || session.desktop!==match.desktop)) drop();
        const generation=revision;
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
                const matches=targetInfos.filter((item:Target)=>item.type==="page" && !item.subtype &&
                    !item.openerId && item.url===match.url && item.targetId);
                if(matches.length!==1){error=matches.length?"T1":"T0";throw new Error();}
                error="C0";
                const targetId=matches[0].targetId;
                const result=await wait(api.send("Target.attachToTarget",{targetId,flatten:true}),true);
                if(!result.sessionId) throw new Error();
                session={...match,id:result.sessionId};
                error="C1";
                // Chromium uses the top-level page target id as the main frame id.
                // A mismatch fails closed. Do not enumerate child frames.
                const world=await wait(api.send("Page.createIsolatedWorld",{
                    frameId:targetId,worldName:"com.m1xserm4s.storeakamai.graphics.v3"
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
            const reply=await wait(api.send("Runtime.callFunctionOn",{
                objectId:session.handle,functionDeclaration:"function(url,time,show){return this(url,time,show)}",
                arguments:[{value:match.url},{value:sent},{value:auto()}],returnByValue:true,silent:true
            },session.id));
            if(reply.exceptionDetails || Date.now()<sent || Date.now()-sent>=850) throw new Error();
            const value=reply.result?.value;
            if(typeof value==="number") {
                error=value===1?"D0":value===2?"D1":"D2";
                throw new Error();
            }
            const data=decode(value);
            if(!data) throw new Error();
            sample={...data,time:sent};
            failures=0;mark("OK");
        } catch {
            drop();
            if(generation===revision && !stopped) {
                mark(error);
                failures++;
                until=Date.now()+Math.min(5000,250*2**Math.min(5,failures-1));
            }
        } finally {pending=false;}
    }
    function view() {
        const elapsed=sample ? Date.now()-sample.time:Infinity;
        const fresh=stage==="OK" && elapsed>=0 && elapsed<850;
        return {lastIssue,stage:stage==="OK" && !fresh?"C3" as Stage:stage,sample,fresh};
    }
    return {tick,view,pause,stop(){stopped=true;pause();sample=undefined;}};
}
