import { rescueRoute, thumbnail } from "./surfaces";
import { privateArea } from "./media";

function source(el:HTMLElement) {
    if (!el.isConnected || el.closest(privateArea+",picture")) return null;
    if (el instanceof HTMLImageElement) {
        if (el.hasAttribute("srcset") || el.complete && el.naturalWidth>0) return null;
        const src = el.getAttribute("src") ?? "";
        return thumbnail(src) ? src : null;
    }
    if (!el.matches("div.itemPreviewHolder")) return null;
    const src = /^url\("([^"]+)"\)$/.exec(el.style.backgroundImage)?.[1];
    return src && thumbnail(src) ? src : null;
}

// A single spare slot for stalled public thumbnails. Never change a healthy
// original. No on-page resource enumeration or access to response bodies.
export function rescue(allowed:()=>boolean, count:()=>void, attempt:()=>void) {
    const pending = new Map<HTMLElement,{src:string; since:number}>();
    const attempted = new Set<string>();
    let active:HTMLImageElement | undefined, timeout:number, next=0;
    const visible = new IntersectionObserver(entries=>{
        if (!allowed()) return;
        for (const e of entries) {
            const el = e.target as HTMLElement;
            const src = e.isIntersecting && e.intersectionRect.width && e.intersectionRect.height && source(el);
            if (src && !attempted.has(src)) pending.set(el,{src,since:performance.now()});
            else pending.delete(el);
        }
    });
    function detach(el:Element) {
        visible.unobserve(el);
        pending.delete(el as HTMLElement);
    }
    function edit(el:Element) {
        if (!(el instanceof HTMLElement) || !rescueRoute(location) ||
            !(el instanceof HTMLImageElement || el.matches("div.itemPreviewHolder"))) return;
        const src=source(el);
        if (pending.get(el)?.src !== src) detach(el);
        if (src && !attempted.has(src)) visible.observe(el);
    }
    function stop() {
        clearTimeout(timeout);
        if (active) {
            active.onload = active.onerror = null;
            active.removeAttribute("src");
            active = undefined;
        }
    }
    function finished(el:HTMLElement, src:string) {
        return el instanceof HTMLImageElement ? el.complete && el.naturalWidth>0 :
            performance.getEntriesByName(src,"resource").length>0;
    }
    function sweep() {
        const now = performance.now();
        if (active || now<next || attempted.size>=6 || !rescueRoute(location)) return;
        for (const [el,{src,since}] of pending) {
            if (attempted.has(src) || source(el)!==src || finished(el,src)) { detach(el); continue; }
            const broken = el instanceof HTMLImageElement && el.complete && !el.naturalWidth;
            if (now-since < (broken ? 1000 : 8000)) continue;
            if (el.getClientRects().length===0 || getComputedStyle(el).visibility!=="visible") continue;
            const alt = src.replace("https://images.","https://images.akamai.");
            next=now+2000;
            attempted.add(src);
            attempt();
            const probe = active = new Image();
            probe.referrerPolicy="no-referrer";
            probe.onerror=stop;
            probe.onload=()=>{
                if (probe.naturalWidth && allowed() && rescueRoute(location) && pending.has(el) &&
                    source(el)===src && !finished(el,src)) {
                    if (el instanceof HTMLImageElement) el.setAttribute("src",alt);
                    else el.style.setProperty("background-image",'url("'+alt+'")',el.style.getPropertyPriority("background-image"));
                    count();
                }
                stop();
            };
            timeout=window.setTimeout(stop,5000);
            probe.src=alt;
            break;
        }
    }
    return {edit,detach,sweep,reset(){stop();visible.disconnect();pending.clear();}};
}
