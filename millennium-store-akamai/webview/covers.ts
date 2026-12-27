import type {CDN} from "../cdn";
import type {Counts} from "../stats";

// Both the CSS prefilter and the whole-address check must pass before a
// cover can be measured. No fallback to scanning other image attributes.
const path=".steamstatic.com/store_item_assets/steam/apps/";
export const coverSelector=["fastly","akamai"].map(server=>
    'img[src^="https://shared.'+server+path+'"]:not([srcset])').join(",");
const cover=/^https:\/\/shared\.(?:fastly|akamai)\.steamstatic\.com\/store_item_assets\/steam\/apps\/[1-9]\d{0,9}\/(?:[a-f0-9]{40}\/)?(?:header|capsule|library)(?:_\d{2,4}x\d{2,4})?(?:_[a-z]{2,16})?(?:_2x)?\.(?:jpg|jpeg|webp|png|avif)(?:\?t=\d{1,16})?$/;
export function isCover(img:HTMLImageElement) {
    return img.isConnected && img.matches(coverSelector) &&
        !img.closest("picture,form,button,dialog,[role=dialog],[contenteditable],video,audio,[onclick],[data-chat],.playerAvatar,.avatar") &&
        cover.test(img.getAttribute("src")!);
}
export function coverMode(counts:Counts,allowed:()=>boolean,mode:CDN) {
    const edits=new WeakMap<HTMLImageElement,{before:string;after:string;done:boolean}>();
    const visible=new IntersectionObserver(entries=>{
        if(!allowed()) return;
        for(const entry of entries) {
            const img=entry.target as HTMLImageElement;
            if(!entry.isIntersecting || !entry.intersectionRect.width || !entry.intersectionRect.height ||
                !isCover(img) || img.complete && img.naturalWidth || edits.has(img)) continue;
            const before=img.getAttribute("src")!;
            const after=mode==="steam"?before:before.replace(/^https:\/\/shared\.(fastly|akamai)\./,"https://shared."+mode+".");
            if(before===after){visible.unobserve(img);continue;}
            visible.unobserve(img);
            edits.set(img,{before,after,done:false});
            // Don't send the profile or wishlist address with our request.
            img.referrerPolicy="no-referrer";
            img.src=after;
            counts.images++;
        }
    });
    function edit(img:HTMLImageElement) {
        const prior=edits.get(img);
        if(prior && [prior.before,prior.after].includes(img.getAttribute("src")!))return;
        edits.delete(img);
        if((!img.complete || !img.naturalWidth) && mode!=="steam")visible.observe(img);
    }
    function result(img:HTMLImageElement,success:boolean) {
        const change=edits.get(img);
        if(!change || change.done || img.getAttribute("src")!==change.after || img.currentSrc!==change.after)return;
        change.done=true;
        if(success && img.naturalWidth)counts.confirmed++;
        else {img.src=change.before;counts.restored++;}
    }
    function switchTo(next:CDN) {
        mode=next;
        document.querySelectorAll<HTMLImageElement>(coverSelector).forEach(img=>{
            const e=edits.get(img);
            if(e && !e.done && isCover(img) && !(img.complete && img.naturalWidth) && img.getAttribute("src")===e.after)
                img.src=e.before;
            edits.delete(img);
        });
    }
    return {switchTo,edit,result,detach:(el:Element)=>visible.unobserve(el),reset:()=>visible.disconnect()};
}
