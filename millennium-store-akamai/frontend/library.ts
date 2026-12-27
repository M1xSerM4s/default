import { picture } from "../webview/rules";

// SharedJSContext and the desktop popup are different realms. Never inspect
// the general client document or use a fallback to arbitrary focused windows.
type Desktop = Window & typeof globalThis;
type Instance = {BrowserWindow:Desktop; LocationPathName:string; BIsOverlayPath():boolean};
const selector = 'img[src^="https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/"]:not([srcset])';
function focused():Desktop | undefined {
    const instance = window.SteamUIStore?.GetFocusedWindowInstance?.() as unknown as Instance | undefined;
    const w = instance?.BrowserWindow;
    if (w?.name==="SP Desktop_uid0" && instance.BIsOverlayPath()===false &&
        /^\/library\/(home|app\/\d+|collections)$/.test(instance.LocationPathName) &&
        !w.document.hidden && w.document.hasFocus()) return w;
    return undefined;
}

export function library(permitted:()=>boolean) {
    let root:HTMLElement | undefined, win:Desktop | undefined;
    let observer:MutationObserver | undefined, viewport:IntersectionObserver | undefined;
    let badge:HTMLElement | undefined, timer:number | undefined, total=0;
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
            if (win && permitted() && win===focused() && root?.isConnected && root.getClientRects().length) return true;
        } catch { /* fail closed on client API changes */ }
        stop();
        return false;
    }
    function diagnose(e:KeyboardEvent) {
        if (!e.isTrusted || e.repeat || !e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey ||
            e.code!=="KeyK" || !valid() || (e.target as Element)?.closest?.("form,input,textarea,[contenteditable]")) return;
        clear();
        badge=win!.document.createElement("div");
        badge.textContent="Store Akamai 0.2.0 · Библиотека · IMG "+total;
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
            if (win && valid()) return;
            const w=focused();
            if (!w) return;
            // Pinned desktop library class. Unknown builds are skipped.
            const container=w.document.querySelector<HTMLElement>("div.vkanknXlxnc-");
            if (!container?.getClientRects().length) return;
            win=w;
            root=container;
            viewport=new w.IntersectionObserver(entries=>{
                if (!valid()) return;
                for (const e of entries) {
                    const img=e.target as HTMLImageElement;
                    if (!e.isIntersecting || !root?.contains(img) || edits.has(img) || !img.matches(selector) ||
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
        } catch { stop(); }
    }
    return {tick,stop};
}
