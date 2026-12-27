import {hostNote,type CDN} from "../cdn";
import type {journal} from "./journal";
import {coverSelector,isCover} from "../webview/covers";
import { covers,popup,metrics } from "../stats";
import { Router } from "millennium";
import { shortcut } from "../shortcut";
import { picture } from "../webview/rules";

// SharedJSContext and the desktop popup are different realms. Never inspect
// the general client document or use a fallback to arbitrary focused windows.
type Desktop = Window & typeof globalThis;
type Instance = {
    BrowserWindow:Desktop;
    LocationPathName:string;
    BIsOverlayPath():boolean;
    IsMainDesktopWindow?():boolean;
    IsOverlayWindow?():boolean;
};
const selector = ["fastly","akamai"].map(s=>'img[src^="https://shared.'+s+'.steamstatic.com/store_item_assets/steam/apps/"]:not([srcset])').join(",");
const rootClass="div.vkanknXlxnc-";
// Steam keeps a hidden library mounted under other tabs. Only the wrapper
// for the active library route receives this additional class.
const activeWrapper=".Bxv-rzq11qA-";

function focused():{w:Desktop;wrapper:boolean} | undefined {
    let instance = window.SteamUIStore?.GetFocusedWindowInstance?.() as unknown as Instance | undefined;
    if (!instance) {
        // SDK Router uses the desktop instance when the navigation manager
        // has no active context. Never override a different focused window.
        const windows = Router?.WindowStore?.SteamUIWindows;
        const matches = windows?.filter(item=>item.BrowserWindow?.name==="SP Desktop_uid0");
        if (matches?.length!==1) return undefined;
        instance=matches[0] as unknown as Instance;
        if (instance.IsMainDesktopWindow?.()!==true || instance.IsOverlayWindow?.()!==false) return undefined;
    }
    const w=instance.BrowserWindow;
    if (w?.name!=="SP Desktop_uid0" || instance.BIsOverlayPath()!==false ||
        (instance.IsMainDesktopWindow && instance.IsMainDesktopWindow()!==true) ||
        (instance.IsOverlayWindow && instance.IsOverlayWindow()!==false) ||
        w.document.hidden || !w.document.hasFocus()) return undefined;
    const path=instance.LocationPathName;
    if (/^\/library\/(home|app\/\d+|collections)\/?$/.test(path)) return {w,wrapper:false};
    if ((path==="/library" || path==="/index.html") &&
        instance.IsMainDesktopWindow?.()===true && instance.IsOverlayWindow?.()===false)
        return {w,wrapper:true};
    return undefined;
}

function visible(el:HTMLElement,wrapper:boolean) {
    if (!el.isConnected || !el.getClientRects().length || (wrapper && !el.closest(activeWrapper))) return false;
    return typeof el.checkVisibility!=="function" || el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true});
}

export function library(permitted:()=>boolean,choice:()=>CDN,log:ReturnType<typeof journal>) {
    let root:HTMLElement | undefined, win:Desktop | undefined;
    let observer:MutationObserver | undefined, viewport:IntersectionObserver | undefined;
    let badge:ReturnType<typeof popup> | undefined, total=0, restored=0, nextScan=0;
    let lastSeen:number | undefined, lastState="нет подтверждения";
    let marker={};
    function eligible(img:HTMLImageElement) {
        if(!win || !root?.contains(img) || !isCover(img) || !visible(img,false))return false;
        const b=img.getBoundingClientRect();
        if(b.width<=0 || b.height<=0 || b.right<=0 || b.bottom<=0 || b.top>=win.innerHeight || b.left>=win.innerWidth)return false;
        const x=(Math.max(0,b.left)+Math.min(win.innerWidth,b.right))/2;
        const y=(Math.max(0,b.top)+Math.min(win.innerHeight,b.bottom))/2;
        return win.document.elementFromPoint(x,y)===img;
    }
    function snapshot(){
        const token=log.ticket();
        if(token===undefined || !root || !valid())return;
        const c=metrics();
        for(const img of root.querySelectorAll<HTMLImageElement>(coverSelector)){
            if(!eligible(img))continue;
            c[!img.complete?"waitStatic":img.naturalWidth?"okStatic":"errStatic"]++;
        }
        if(valid())log.record(token,marker,choice(),9,c);
    }
    function action(img:HTMLImageElement,edit:object,restore:boolean){
        const token=log.ticket();
        if(token!==undefined && eligible(img))log.libraryAction(token,marker,choice(),edit,restore);
    }
    function status() {
        return {lastSeen,lastState,total,restored};
    }
    const edits=new WeakMap<Element,{before:string;after:string;mode:CDN}>();
    function switchMode(){
        stop();
    }
    function detail(){
        let a=0,f=0;
        root?.querySelectorAll<HTMLImageElement>(selector).forEach(img=>{
            const src=img.currentSrc || img.src;
            if(picture(src,false,false,"akamai"))f++;
            if(picture(src,false,false,"fastly"))a++;
        });
        return hostNote(choice(),a,f);
    }
    function clear() { badge?.el.remove(); badge=undefined; }
    function stop() {
        if (!win) return;
        observer?.disconnect();
        viewport?.disconnect();
        clear();
        win.removeEventListener("blur",stop);
        win.document.removeEventListener("visibilitychange",stop);
        win.removeEventListener("keydown",diagnose,true);
        root?.removeEventListener("error",error,true);
        win=undefined;
        root=undefined;
    }
    function valid() {
        try {
            const target=win && permitted() ? focused() : undefined;
            if (target && win===target.w && root && visible(root,target.wrapper)) return true;
        } catch { /* fail closed on client API changes */ }
        stop();
        return false;
    }
    function diagnose(e:KeyboardEvent) {
        if (!shortcut(e) || !valid()) return;
        clear();
        badge=popup(win!.document,"Библиотека · распознана",[covers(total,restored)],
            detail(),clear);
        root!.append(badge.el);
        badge.focus();
    }
    function error(e:Event) {
        if (!valid() || !(e.target instanceof win!.HTMLImageElement)) return;
        const old=edits.get(e.target);
        if (old && e.target.getAttribute("src")===old.after) {
            action(e.target,old,true);
            e.target.src=old.before;restored++;
        }
    }
    function scan(node:Element) {
        function watch(el:Element) {
            const img=el as HTMLImageElement;
            const old=edits.get(img);
            if(old && old.mode!==choice()){
                if(!(img.complete && img.naturalWidth) && img.src===old.after) img.src=old.before;
                edits.delete(img);
            }
            viewport?.observe(el);
        }
        if(node.matches(selector))watch(node);
        node.querySelectorAll(selector).forEach(watch);
    }
    function tick() {
        try {
            if (!permitted()) { stop(); return; }
            if (win && valid()) { snapshot();lastSeen=Date.now(); badge?.update([covers(total,restored)],detail()); return; }
            const target=focused();
            if (!target) return;
            const {w,wrapper}=target;
            if(Date.now()<nextScan) return;
            nextScan=Date.now()+2000;
            const containers=w.document.querySelectorAll<HTMLElement>(rootClass);
            if (containers.length!==1 || !visible(containers[0],wrapper)) {
                if (lastSeen===undefined) lastState="видимый корень не подтверждён";
                return;
            }
            const container=containers[0];
            nextScan=0;
            marker={};
            const active=marker;
            win=w;
            root=container;
            viewport=new w.IntersectionObserver(entries=>{
                if (marker!==active || !valid()) return;
                for (const e of entries) {
                    const img=e.target as HTMLImageElement;
                    if (!e.isIntersecting || !e.intersectionRect.width || !e.intersectionRect.height ||
                        !visible(img,false) || !root?.contains(img) || edits.has(img) || !img.matches(selector) ||
                        img.closest("form,button,[contenteditable],[role=dialog],dialog,video,audio,picture") ||
                        img.complete && img.naturalWidth) continue;
                    const before=img.getAttribute("src")!;
                    const after=picture(before,false,false,choice());
                    if (!after) continue;
                    const edit={before,after,mode:choice()};
                    edits.set(img,edit);
                    action(img,edit,false);
                    img.src=after;
                    total++;
                    viewport?.unobserve(img);
                }
            });
            observer=new w.MutationObserver(records=>{
                if (marker!==active || !valid()) return;
                for (const record of records) {
                    if (record.type==="attributes" && record.target instanceof w.HTMLImageElement) {
                        viewport?.unobserve(record.target);
                        const old=edits.get(record.target);
                        const src=record.target.getAttribute("src");
                        if (old && src!==old.after && src!==old.before) edits.delete(record.target);
                        if (!edits.has(record.target)) scan(record.target);
                    }
                    record.addedNodes.forEach(node=>{if(node instanceof w.Element) scan(node);});
                    record.removedNodes.forEach(node=>{
                        if (node instanceof w.Element && !node.isConnected) {
                            viewport?.unobserve(node);
                            node.querySelectorAll(selector).forEach(el=>viewport?.unobserve(el));
                        }
                    });
                }
            });
            w.addEventListener("blur",stop);
            w.document.addEventListener("visibilitychange",stop);
            w.addEventListener("keydown",diagnose,true);
            root.addEventListener("error",error,true);
            observer.observe(root,{subtree:true,childList:true,attributes:true,attributeFilter:["src"]});
            scan(root);
            snapshot();
            lastState="распознана";
            lastSeen=Date.now();
        } catch { stop(); }
    }
    return {tick,stop,status,switchMode};
}
