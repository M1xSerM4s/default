import type {CDN} from "../cdn";
import { picture, background } from "./rules";

export const attributes = ["srcset","data-srcset","data-src","data-lazy-src","data-delayed-image","src"];
type Edit = { before:string; after:string };
type Kind = "images" | "sets" | "lazy" | "backgrounds" | "restored" | "confirmed";
// Workshop holders are inside div[onclick] and role=button cards. Their
// thumbnails can be prioritized independently of link/navigation policy.
export const privateArea = "form,video,audio,[download],[data-method],[contenteditable],button,[role=dialog],dialog,#chat,[data-chat],.chatWindow,.tradeoffer,.inventory_page,.market_listing_buy_button";
export const excluded = privateArea+",[onclick],[role=button]";

export function createMedia(allowed:()=>boolean, count:(kind:Kind)=>void, market:()=>boolean, mode:CDN) {
    const changes = new WeakMap<Element, Map<string,Edit>>();
    const lazy = new Set<HTMLElement>();
    const failed = new WeakSet<Element>();
    const applied=new WeakMap<HTMLElement,string>();
    const tried = new WeakMap<HTMLElement,string>();
    const visible = new Set<HTMLElement>();
    const waiting = new Map<HTMLImageElement,number>();
    const probes = new Map<HTMLImageElement,number>();
    const viewport = new IntersectionObserver(entries => {
        if (!allowed()) return;
        for (const e of entries) {
            if (!(e.target instanceof HTMLElement)) continue;
            if (e.isIntersecting && e.target.isConnected) visible.add(e.target);
            else forget(e.target,false);
        }
    });

    function forget(el: HTMLElement, detach=true) {
        visible.delete(el);
        if (el instanceof HTMLImageElement) waiting.delete(el);
        if (detach) viewport.unobserve(el);
    }

    // Pending lazy URLs are instructions for future requests. Undo them on
    // pause, without changing currentSrc or reloading an already shown cover.
    function undoLazy(el:HTMLElement) {
        if (!lazy.delete(el)) return;
        const edits = changes.get(el);
        edits?.forEach(({before,after},attr)=>{
            if (!attr.startsWith("data-")) return;
            if (el.getAttribute(attr) === after) el.setAttribute(attr,before);
            edits.delete(attr);
        });
    }
    function detach(el:HTMLElement) {
        forget(el);
        undoLazy(el);
    }
    function stopProbe(probe:HTMLImageElement) {
        probe.onload = probe.onerror = null;
        clearTimeout(probes.get(probe));
        probes.delete(probe);
        probe.removeAttribute("src");
    }
    // CSS has no load/error event. Test at most four visible backgrounds
    // concurrently, keeping the original until the replacement decodes.
    function checkBackground(el:HTMLElement) {
        const property = market() && el.style.getPropertyValue("--bg-image") ? "--bg-image" : "background-image";
        const before = el.style.getPropertyValue(property).trim();
        const after = background(before,market(),mode);
        if (applied.get(el)===before || !after || tried.get(el) === after || probes.size >= 4) return;
        // Do not replace an already fetched background when switching providers.
        const src=/^url\("([^"]+)"\)$/.exec(before)?.[1];
        if(src && performance.getEntriesByName(src,"resource").some(entry=>
            (entry as PerformanceResourceTiming).responseStatus===200))return;
        tried.set(el,after);
        const probe = new Image();
        probes.set(probe,window.setTimeout(()=>stopProbe(probe),7000));
        probe.onerror = () => stopProbe(probe);
        probe.onload = () => {
            if (probe.naturalWidth && allowed() && el.isConnected && !el.closest(excluded) &&
                el.style.getPropertyValue(property).trim() === before) {
                el.style.setProperty(property,'url("'+after+'")',el.style.getPropertyPriority(property));
                applied.set(el,el.style.getPropertyValue(property).trim());
                count("backgrounds");
            }
            stopProbe(probe);
        };
        probe.src = after;
    }
    function restore(el:Element) {
        const edits = changes.get(el);
        if (!edits) return;
        failed.add(el);
        for (const [attr,{before,after}] of edits) {
            if (el.getAttribute(attr) === after) {
                el.setAttribute(attr,before);
                count("restored");
            }
        }
        changes.delete(el);
    }
    function sources(img:HTMLImageElement) {
        return img.parentElement instanceof HTMLPictureElement ?
            Array.from(img.parentElement.querySelectorAll(":scope > source")) : [];
    }
    function recover(img:HTMLImageElement) {
        if (!img.isConnected || img.closest(excluded)) return;
        const family = [...sources(img),img];
        if (!family.some(el=>["src","srcset"].some(attr=>{
            const edit = changes.get(el)?.get(attr);
            return edit && el.getAttribute(attr) === edit.after;
        }))) return;
        family.forEach(restore);
        forget(img);
    }
    const confirmed=new WeakSet<Edit>();
    function loaded(img:HTMLImageElement) {
        const replacement=changes.get(img)?.get("src");
        if (!replacement || confirmed.has(replacement) || !img.naturalWidth || !img.isConnected ||
            img.closest(excluded+",picture") || img.hasAttribute("srcset") ||
            img.getAttribute("src")!==replacement.after || img.currentSrc!==replacement.after) return;
        confirmed.add(replacement);
        count("confirmed");
    }
    function error(e:Event) {
        if (e.target instanceof HTMLImageElement && allowed()) recover(e.target);
    }
    function edit(el:Element) {
        if (!(el instanceof HTMLElement)) return;
        if (background(el.style.backgroundImage,market(),mode) || (market() && background(el.style.getPropertyValue("--bg-image").trim(),true,mode))) viewport.observe(el);
        if (failed.has(el) || !(el instanceof HTMLImageElement ||
            (el instanceof HTMLSourceElement && el.parentElement instanceof HTMLPictureElement))) return;
        const img = el instanceof HTMLImageElement ? el : el.parentElement?.querySelector("img");
        const edits = changes.get(el) ?? new Map<string,Edit>();
        for (const attr of attributes) {
            if (el instanceof HTMLSourceElement && !attr.endsWith("srcset")) continue;
            const before = el.getAttribute(attr);
            const old = edits.get(attr);
            if (!before || old?.after === before) continue;
            if (old?.before === before) { failed.add(el); break; }
            edits.delete(attr);
            const active = attr === "src" || attr === "srcset";
            // Steam may copy a prepared lazy attribute to src and remove it.
            const copied = active && [...edits.values()].find(e=>e.after === before);
            if (copied) { edits.set(attr,copied); continue; }
            if (active && img?.complete && img.naturalWidth > 0) continue;
            const after = picture(before,attr.endsWith("srcset"),market(),mode);
            if (!after) continue;
            if (!active) lazy.add(el);
            edits.set(attr,{before,after});
            changes.set(el,edits);
            el.setAttribute(attr,after);
            if (img) waiting.delete(img);
            count(!active ? "lazy" : attr === "src" ? "images" : "sets");
        }
        if (img && (edits.size || sources(img).some(s=>changes.has(s)))) viewport.observe(img);
    }
    // Called only on a fresh positive grant. No per-card polling timers.
    function sweep() {
        const now = performance.now();
        let restored = 0;
        for (const el of visible) {
            if (!el.isConnected || el.closest(excluded)) { forget(el); continue; }
            if (el.style.backgroundImage || market()) checkBackground(el);
            if (!(el instanceof HTMLImageElement)) continue;
            if (el.complete && el.naturalWidth) { waiting.delete(el); continue; }
            if (!waiting.has(el)) waiting.set(el,now);
            if (now - waiting.get(el)! >= 7000 && restored < 4) {
                recover(el);
                waiting.delete(el);
                restored++;
            }
        }
    }
    function reset() {
        lazy.forEach(undoLazy);
        viewport.disconnect();
        visible.clear();
        waiting.clear();
        for (const probe of probes.keys()) stopProbe(probe);
    }
    function switchTo(next:CDN) {
        mode=next;
        for(const el of document.querySelectorAll("img,picture > source")) {
            const img=el instanceof HTMLImageElement?el:el.parentElement?.querySelector("img");
            if(img?.complete && img.naturalWidth) continue;
            changes.get(el)?.forEach(({before,after},attr)=>{
                if(el.getAttribute(attr)===after) el.setAttribute(attr,before);
            });
            changes.delete(el);
        }
    }
    return {switchTo,edit,error,loaded,sweep,reset,detach};
}
