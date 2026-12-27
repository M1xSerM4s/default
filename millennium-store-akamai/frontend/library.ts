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
const selector = 'img[src^="https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/"]:not([srcset])';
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

export function library(permitted:()=>boolean) {
    let root:HTMLElement | undefined, win:Desktop | undefined;
    let observer:MutationObserver | undefined, viewport:IntersectionObserver | undefined;
    let badge:HTMLElement | undefined, timer:number | undefined, total=0;
    let lastSeen:number | undefined, lastState="нет подтверждения";
    function status() {
        const age=lastSeen===undefined ? "" : " · "+Math.max(0,Math.floor((Date.now()-lastSeen)/1000))+" с назад";
        return "Библиотека · "+lastState+age+" · замен IMG "+total;
    }
    const edits=new WeakMap<Element,{before:string;after:string}>();
    function clear() { win?.clearTimeout(timer); badge?.remove(); badge=undefined; }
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
        badge=win!.document.createElement("div");
        badge.textContent="Store Akamai 0.2.2 · Библиотека · IMG "+total;
        badge.style.cssText="position:fixed;top:12px;right:12px;z-index:2147483647;pointer-events:none;color:white;background:#14263b;padding:12px;font:14px sans-serif";
        root!.append(badge);
        timer=win!.setTimeout(clear,5000);
    }
    function error(e:Event) {
        if (!valid() || !(e.target instanceof win!.HTMLImageElement)) return;
        const old=edits.get(e.target);
        if (old && e.target.getAttribute("src")===old.after) e.target.src=old.before;
    }
    function scan(node:Element) {
        if (node.matches(selector)) viewport?.observe(node);
        node.querySelectorAll(selector).forEach(el=>viewport?.observe(el));
    }
    function tick() {
        try {
            if (!permitted()) { stop(); return; }
            if (win && valid()) { lastSeen=Date.now(); return; }
            const target=focused();
            if (!target) return;
            const {w,wrapper}=target;
            const containers=w.document.querySelectorAll<HTMLElement>(rootClass);
            if (containers.length!==1 || !visible(containers[0],wrapper)) {
                if (lastSeen===undefined) lastState="видимый корень не подтверждён";
                return;
            }
            const container=containers[0];
            win=w;
            root=container;
            viewport=new w.IntersectionObserver(entries=>{
                if (!valid()) return;
                for (const e of entries) {
                    const img=e.target as HTMLImageElement;
                    if (!e.isIntersecting || !e.intersectionRect.width || !e.intersectionRect.height ||
                        !visible(img,false) || !root?.contains(img) || edits.has(img) || !img.matches(selector) ||
                        img.closest("form,button,[contenteditable],[role=dialog],dialog,video,audio,picture") ||
                        img.complete && img.naturalWidth) continue;
                    const before=img.getAttribute("src")!;
                    const after=picture(before,false);
                    if (!after) continue;
                    edits.set(img,{before,after});
                    img.src=after;
                    total++;
                    viewport?.unobserve(img);
                }
            });
            observer=new w.MutationObserver(records=>{
                if (!valid()) return;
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
            lastState="распознана";
            lastSeen=Date.now();
        } catch { stop(); }
    }
    return {tick,stop,status};
}
