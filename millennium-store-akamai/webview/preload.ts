import {hostNote,validCDN,type CDN} from "../cdn";
import { shortcut } from "../shortcut";
import { Surface,sections,thumbnail,rescueRoute } from "./surfaces";
import { current } from "./startup";
import { priorities } from "./priority";
import { rescue } from "./rescue";
import { prepare,picture } from "./rules";
import { createMedia, attributes, excluded, privateArea } from "./media";

import {samePage,requested} from "./address";
import {coverMode,coverSelector,isCover} from "./covers";
import {groups,labels,metrics,popup,akamaiNote} from "../stats";

const graphics = "img,picture > source,[style*='background' i],[style*='--bg-image']";
const protectedSelector="#agecheck_form,#age_gate,form[action*='/agecheck/'],form[action*='/checkout/'],input[type='password'],#agecheck_wrap,#app_agegate";
type Edit = { before: string; after: string };

const key=Symbol.for("com.m1xserm4s.storeakamai.graphics.v41");

// Only the client holds the remote object handle. This world has no SDK,
// message listeners or page-callable bridge. Reuse the document on BFCache.
export default function install() {
    const scope=window as Window & {[key]?:ReturnType<typeof create>};
    return scope[key] ??= create();
}
function create() {
    let area:Surface|null=null, address="", last=-Infinity, wall=0;
    let expiry:number, badgeTimer:number, shown=false;
    let counts=metrics(),mode:CDN="akamai";
    let restricted=false;
    let covers:ReturnType<typeof coverMode>|undefined;
    const section=()=>labels[sections[area!]];
    const preview=()=>area==="community" || area==="workshop" || area==="guides";
    const links=new Map<HTMLAnchorElement,Edit>();
    const declined=new WeakSet<HTMLAnchorElement>();
    let observer:MutationObserver|undefined, badge:ReturnType<typeof popup>|undefined;
    let priority:ReturnType<typeof priorities>, recovery:ReturnType<typeof rescue>, media:ReturnType<typeof createMedia>;
    const navigationAPI = (window as Window & { navigation?: EventTarget }).navigation;
    const valid=()=>!document.hidden && samePage(location.href,address) && performance.now()-last<850 &&
        Date.now()>=wall && Date.now()-wall<850;
    const allowed=()=>valid() && area!==null && current()===area;
    type State="loaded"|"errors"|"pending";
    let states=new WeakMap<HTMLImageElement,State>();
    // First supported address per DOM node, never an address history.
    let initialHost=new WeakMap<HTMLImageElement,"initialA"|"initialF">();
    const settle=new Map<HTMLImageElement,number>();
    let observed=new WeakMap<HTMLImageElement,["aka"|"fast", "okStatic"|"errStatic"|"waitStatic"]>();
    function untrack(img:HTMLImageElement) {
        const prior=states.get(img);
        if(prior) {
            counts[prior]--;states.delete(img);
            const host=observed.get(img);
            const original=initialHost.get(img);
            if(original)counts[original]--;
            if(host){counts[host[0]]--;counts[host[1]]--;observed.delete(img);}
        }
    }
    function measure(img:HTMLImageElement) {
        untrack(img);
        if(!restricted && (!img.isConnected || !(img.getAttribute("src") || img.getAttribute("srcset")) ||
            img.closest(privateArea))) return;
        const state=!img.complete?"pending":img.naturalWidth?"loaded":"errors";
        states.set(img,state);
        counts[state]++;
        const src=img.currentSrc || img.getAttribute("src") || "";
        const host=img.closest(".avatar,.playerAvatar,[data-avatar]")?null:picture(src,false,area==="market","fastly")?"aka":picture(src,false,area==="market","akamai")?"fast":null;
        if(host && !initialHost.has(img))initialHost.set(img,host==="aka"?"initialA":"initialF");
        const original=initialHost.get(img);
        if(original)counts[original]++;
        if(host){
            const key=state==="loaded"?"okStatic":state==="errors"?"errStatic":"waitStatic";
            observed.set(img,[host,key]);counts[host]++;counts[key]++;
        }
    }
    function confirm(img:HTMLImageElement){
        if(!img.complete || !img.naturalWidth)return;
        if(restricted)covers?.result(img,true);
        else media.loaded(img);
        // Cached loads and picture selection can finish before currentSrc settles.
        if((!img.currentSrc || img.currentSrc!==img.src && !img.hasAttribute("srcset") && !img.closest("picture")) &&
            !settle.has(img) && settle.size<128)settle.set(img,4);
    }
    function reconcile(){
        for(const [img,left] of settle){
            if(!img.isConnected || (restricted?!isCover(img):img.closest(privateArea))){
                settle.delete(img);untrack(img);continue;
            }
            measure(img);
            confirm(img);
            if(left<=1 || img.currentSrc && img.currentSrc===img.src)settle.delete(img);
            else settle.set(img,left-1);
        }
    }
    function result(e:Event) {
        if (e.target instanceof HTMLImageElement && allowed()) {
            if(restricted && !isCover(e.target)) return;
            measure(e.target);
            if(e.type==="load")confirm(e.target);
            else if(restricted)covers?.result(e.target,false);
        }
    }
    function count(kind:keyof typeof counts) { counts[kind]++; }
    function clearBadge() {clearTimeout(badgeTimer);badge?.el.remove();badge=undefined;}
    function diagnose(e:KeyboardEvent) {
        if(shortcut(e) && allowed() && !document.querySelector(protectedSelector)) showBadge(false);
    }
    const detail=()=>hostNote(mode,counts.aka,counts.fast)+" · Плагин активен"+(restricted?" · только обложки":"")+(requested(address)?" · "+akamaiNote:new URL(address).searchParams.get("_cdn")==="fastly"?" · В ссылке запрошен Fastly.":"");
    function showBadge(auto:boolean) {
        clearBadge();
        badge=popup(document,section()+" · подключено",groups(counts,section(),mode),
            detail(),clearBadge);
        document.body.append(badge.el);
        if(auto) badgeTimer=window.setTimeout(clearBadge,5000);
        else badge.focus();
    }
    function navigate() {
        if(!samePage(location.href,address)){reset();area=null;}else if(!allowed()) reset();
    }
    function restore(a:HTMLAnchorElement) {
        const edit = links.get(a);
        if (edit && a.getAttribute("href") === edit.after) a.setAttribute("href",edit.before);
        links.delete(a);
    }
    function link(a:HTMLAnchorElement, trusted=false) {
        const before = a.getAttribute("href");
        if (!before || a.closest(excluded) || (a.target && a.target !== "_self") ||
            (before.startsWith("/") && new URL(document.baseURI).origin !== location.origin)) {
            restore(a);
            return;
        }
        const previous = links.get(a);
        if (previous?.after === before) return;
        if (previous?.before === before) declined.add(a);
        links.delete(a);
        if (declined.has(a) && !trusted) return;
        const after = prepare(before,mode);
        if (!after || before === after) return;
        links.set(a,{before,after});
        a.setAttribute("href",after);
        count("links");
    }
    function capture(e:MouseEvent) {
        if (area!=="store" || !e.isTrusted || e.button !== 0 || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey ||
            !(e.target instanceof Element) || !allowed() || e.target.closest(excluded)) return;
        const a = e.target.closest("a");
        if (a instanceof HTMLAnchorElement && a.isConnected &&
            /^(?:https:\/\/store\.steampowered\.com)?\/app\//.test(a.getAttribute("href") ?? "")) link(a,true);
    }
    function edit(el:Element) {
        if (!valid() || !el.isConnected || el.ownerDocument !== document) return;
        if (restricted) {
            if (el instanceof HTMLImageElement) {
                if(isCover(el)) {measure(el);covers!.edit(el);confirm(el);}
                else {untrack(el);covers!.detach(el);}
            }
            return;
        }
        if (el instanceof HTMLImageElement) measure(el);
        if (area==="store" && el instanceof HTMLAnchorElement) link(el);
        if (preview()) {
            priority.edit(el);
            if(mode==="akamai") recovery.edit(el);
        }
        if (!el.closest(excluded)){media.edit(el);if(el instanceof HTMLImageElement)confirm(el);}
    }
    function reset() {
        clearTimeout(expiry);
        last = -Infinity;
        address="";
        window.removeEventListener("pagehide",reset);
        window.removeEventListener("popstate",navigate);
        window.removeEventListener("hashchange",navigate);
        navigationAPI?.removeEventListener("currententrychange",navigate);
        document.removeEventListener("visibilitychange",reset);
        document.removeEventListener("load",result,true);
        document.removeEventListener("error",result,true);
        settle.clear();
        states=new WeakMap();observed=new WeakMap();
        counts.initialA=counts.initialF=0;
        counts.aka=counts.fast=counts.okStatic=counts.errStatic=counts.waitStatic=counts.pending=counts.loaded=counts.errors=0;
        if (!observer) return;
        observer.disconnect();
        observer = undefined;
        clearBadge();
        window.removeEventListener("keydown",diagnose,true);
        if (restricted) {covers?.reset();return;}
        document.removeEventListener("error",media.error,true);
        window.removeEventListener("pointerdown",capture,true);
        window.removeEventListener("click",capture,true);
        media.reset();
        priority.reset();
        recovery.reset();
        links.forEach((_v,a)=>restore(a));
    }
    function detach(el:HTMLElement) {
        if (el instanceof HTMLImageElement){untrack(el);settle.delete(el);}
        if(restricted) {covers?.detach(el);return;}
        media.detach(el);
        priority.detach(el);
        recovery.detach(el);
    }
    function start() {
        if (observer || !valid()) return;
        if(restricted) covers??=coverMode(counts,allowed,mode);
        else {
            priority ??= priorities(allowed,()=>count("priority"));
            recovery ??= rescue(allowed,()=>count("rescued"),()=>count("tried"));
            media ??= createMedia(allowed,count,()=>area==="market",mode);
        }
        const selector = restricted?coverSelector:(area==="store" ? "a[href]," : "")+graphics;
        observer = new MutationObserver(records=>{
            if (!allowed() || records.some(r=>r.type==="childList" ?
                Array.from(r.addedNodes).some(n=>n instanceof Element &&
                    (n.matches(protectedSelector) || n.querySelector(protectedSelector))) :
                r.target instanceof Element && r.target.matches(protectedSelector))) { reset(); return; }
            const changed = new Set<Element>();
            for (const r of records) {
                if(badge?.el.contains(r.target)) continue;
                if (r.type === "attributes" && r.target instanceof Element &&
                    (r.attributeName !== "style" || (r.target instanceof HTMLElement && (r.target.style.backgroundImage || r.target.style.getPropertyValue("--bg-image")))))
                    changed.add(r.target);
                r.addedNodes.forEach(node=>{
                    if (!(node instanceof Element) || node===badge?.el) return;
                    if (node.matches(selector)) changed.add(node);
                    node.querySelectorAll(selector).forEach(el=>changed.add(el));
                });
                r.removedNodes.forEach(node=>{
                    if (!(node instanceof Element) || node.isConnected) return;
                    if (area==="store" && node instanceof HTMLAnchorElement) restore(node);
                    if (area==="store") node.querySelectorAll<HTMLAnchorElement>("a").forEach(restore);
                    if (node instanceof HTMLElement) detach(node);
                    node.querySelectorAll<HTMLElement>(selector).forEach(detach);
                });
            }
            changed.forEach(edit);
        });
        document.addEventListener("load",result,true);
        document.addEventListener("error",result,true);
        if(!restricted) document.addEventListener("error",media.error,true);
        window.addEventListener("pagehide",reset);
        window.addEventListener("popstate",navigate);
        window.addEventListener("hashchange",navigate);
        navigationAPI?.addEventListener("currententrychange",navigate);
        document.addEventListener("visibilitychange",reset);
        if (area==="store") {
            window.addEventListener("pointerdown",capture,true);
            window.addEventListener("click",capture,true);
        }
        if (preview()) priority.start();
        window.addEventListener("keydown",diagnose,true);
        const initial=document.querySelectorAll(selector);
        for (const el of initial) {
            if (!valid()) { reset(); return; }
            edit(el);
        }
        observer.observe(document,{subtree:true,childList:true,attributes:true,
            attributeFilter:restricted?["src","srcset","type","action","id"]: [...(area==="store" ? ["href"] : []),...attributes,"style","target","download","onclick","data-method","role","id","action","type"]});
    }

    return function renew(expected:string,sent:number,auto:boolean,choice:CDN="akamai",observe=false) {
        if(!validCDN(choice))return 3;
        const now=Date.now();
        if(sent<wall) return 1;
        if (document.hidden) {reset();return 4;}
        const next=current();
        if (!next || !samePage(expected,location.href) || !Number.isSafeInteger(sent) || now<sent || now-sent>=850) {
            reset(); return 1;
        }
        if(document.querySelector(protectedSelector)){reset();return 2;}
        if(choice!==mode){
            reset();
            mode=choice;
            if(next===area){if(restricted)covers?.switchTo(mode);else media?.switchTo(mode);}
            else {media=undefined!;covers=undefined;}
        }
        if (observer && (!valid() || area!==next)) reset();
        if(area!==next) {
            counts=metrics();
            initialHost=new WeakMap();
            media=undefined!;
            covers=undefined;
            shown=false;
        }
        restricted=next==="profile" || next==="wishlist";
        address=expected;area=next;
        wall=sent;last=performance.now()-(now-sent);
        clearTimeout(expiry);
        expiry=window.setTimeout(reset,850-(now-sent));
        try {
            start();
            if (!observer || !allowed()) {reset();return 1;}
            reconcile();
            if(!restricted){media.sweep();if(mode==="akamai")recovery.sweep();}
            if (!allowed()) {reset();return 1;}
            if(badge && !badge.el.isConnected) clearBadge();
            if(badge) badge.update(groups(counts,section(),mode),detail());
            if (auto && !shown && !badge) {shown=true;showBadge(true);}
            const reply=[sections[next],...Object.values(counts)];
            // A transient snapshot only for an authorised preview heartbeat.
            // Reuse the existing thumbnail policy. No URL leaves this world.
            if(observe===true && preview()){
                const ugc=[0,0,0];
                if(rescueRoute(location)){
                    const selector='img[src^="https://images.steamusercontent.com/ugc/"],img[src^="https://images.akamai.steamusercontent.com/ugc/"]';
                    for(const img of document.querySelectorAll<HTMLImageElement>(selector)){
                        if(img.hasAttribute("srcset") || img.closest(privateArea+",picture,.avatar,.playerAvatar,[data-avatar]"))continue;
                        const src=img.getAttribute("src")!.replace("https://images.akamai.","https://images.");
                        if(thumbnail(src))ugc[!img.complete?1:img.naturalWidth?0:2]++;
                    }
                }
                if(!allowed())return 1;
                reply.push(...ugc);
            }
            return reply;
        } catch {reset();return 3;}
    };
}
