import { thumbnail } from "./surfaces";
import { privateArea } from "./media";

// Small near-viewport lead lets Chromium see the hint before scheduling a
// lazy image. Never change loading, src, dimensions or an explicit priority.
export function priorities(allowed:()=>boolean,count:()=>void) {
    const boosted = new Set<HTMLImageElement>();
    const nearby = new Set<HTMLImageElement>();
    function release(img:HTMLImageElement) {
        if (boosted.delete(img) && img.getAttribute("fetchpriority")==="high")
            img.removeAttribute("fetchpriority");
    }
    function eligible(img:HTMLImageElement) {
        return !img.complete && img.isConnected && !img.closest(privateArea+",picture") &&
            !img.hasAttribute("srcset") && thumbnail(img.getAttribute("src") ?? "");
    }
    function fill() {
        if (!allowed()) return;
        for (const img of nearby) {
            if (boosted.size >= 6) break;
            if (!eligible(img) || img.hasAttribute("fetchpriority")) continue;
            img.setAttribute("fetchpriority","high");
            boosted.add(img);
            count();
        }
    }
    const io = new IntersectionObserver(entries=>{
        if (!allowed()) return;
        for (const e of entries) {
            const img = e.target as HTMLImageElement;
            if (e.isIntersecting && eligible(img)) nearby.add(img);
            else { nearby.delete(img); release(img); }
        }
        fill();
    },{rootMargin:"1600px 0px"});
    function detach(el:Element) {
        if (!(el instanceof HTMLImageElement)) return;
        io.unobserve(el);
        nearby.delete(el);
        release(el);
    }
    function done(e:Event) {
        if (!(e.target instanceof HTMLImageElement) || !nearby.has(e.target) || !allowed()) return;
        detach(e.target);
        fill();
    }
    return {
        start() {
            document.addEventListener("load",done,true);
            document.addEventListener("error",done,true);
        },
        edit(el:Element) {
            if (!(el instanceof HTMLImageElement)) return;
            if (eligible(el)) io.observe(el);
            else detach(el);
        },
        detach,
        reset() {
            document.removeEventListener("load",done,true);
            document.removeEventListener("error",done,true);
            io.disconnect();
            nearby.clear();
            boosted.forEach(release);
        }
    };
}
