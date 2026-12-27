import { prepare, picture } from "./rules";

const mark = Symbol.for("com.m1xserm4s.storeakamai.cleanup");
const scope = window as Window & { [mark]?: () => void };
const attrs = ["srcset", "data-src", "src"] as const;
const selector = "a[href],img[src],img[data-src],img[srcset],picture > source[srcset]";
const excluded = "form,video,audio,[onclick],[download],[data-method],[contenteditable],button,[role=button]";
type Edit = { before: string; after: string };

function eligible() {
    return window === window.top && !window.opener && location.origin === "https://store.steampowered.com" &&
        /Valve Steam Client\b/i.test(navigator.userAgent) && !/overlay|gamepad/i.test(navigator.userAgent) &&
        !/^OverlayTab/i.test(window.name) && prepare(location.href) !== null &&
        !document.querySelector("#agecheck_form, #age_gate, form[action*='/agecheck/'], form[action*='/checkout/'], form[action*='/login/'] input[type='password']");
}

// Starlight declares Promise<boolean>. In v3.10.0 core_ipc can return
// the typed result envelope through ffi's raw response path.
function permitted(reply: unknown): boolean {
    if (reply === true) return true;
    if (reply === null || typeof reply !== "object") return false;
    const value = reply as { type?: unknown; value?: unknown };
    return Object.prototype.hasOwnProperty.call(value,"type") &&
        Object.prototype.hasOwnProperty.call(value,"value") &&
        value.type === "boolean" && value.value === true;
}

export default async function main() {
    if (!eligible()) return;
    scope[mark]?.();
    const links = new Map<HTMLAnchorElement,Edit>();
    const media = new WeakMap<Element,Map<string,Edit>>();
    const failed = new WeakSet<Element>();
    const declined = new WeakSet<HTMLAnchorElement>();
    let observer: MutationObserver | undefined;
    let timer: number | undefined, expiry: number | undefined;
    let serial = 0, last = -Infinity, wall = 0, pending = false, suspended = false, dead = false;
    let began = -Infinity, outstanding = 0;
    const valid = () => !dead && !suspended && !document.hidden &&
        performance.now() - last < 850 && Date.now() >= wall && Date.now() - wall < 850;

    function restore(a: HTMLAnchorElement) {
        const edit = links.get(a);
        if (edit && a.getAttribute("href") === edit.after) a.setAttribute("href",edit.before);
        links.delete(a);
    }

    function reset() {
        clearTimeout(expiry);
        observer?.disconnect();
        observer = undefined;
        document.removeEventListener("error", error, true);
        links.forEach((_v,a) => restore(a));
        last = -Infinity;
    }

    // Never re-request loaded images on pause. On error, restore only our own
    // attributes once. A failed element is excluded until the document dies.
    function fallback(el: Element) {
        failed.add(el);
        media.get(el)?.forEach(({before,after},attr) => {
            if (el.getAttribute(attr) === after) el.setAttribute(attr,before);
        });
        media.delete(el);
    }
    function error(e: Event) {
        if (!valid() || !eligible() || !(e.target instanceof HTMLImageElement)) return;
        const img = e.target;
        if (img.parentElement instanceof HTMLPictureElement)
            img.parentElement.querySelectorAll("source").forEach(fallback);
        fallback(img);
    }

    function edit(el: Element) {
        if (!valid() || !el.isConnected || el.ownerDocument !== document) return;
        if (el.closest(excluded)) {
            if (el instanceof HTMLAnchorElement) restore(el);
            return;
        }
        if (el instanceof HTMLAnchorElement) {
            const before = el.getAttribute("href");
            const previous = links.get(el);
            if (previous?.after === before) return;
            // If the store reverts our write, yield ownership to it.
            if (previous?.before === before) declined.add(el);
            links.delete(el);
            if (declined.has(el) || !before || (el.target && el.target !== "_self") ||
                (before.startsWith("/") && new URL(document.baseURI).origin !== location.origin)) return;
            const after = prepare(before);
            if (!after || before === after) return;
            links.set(el,{before,after});
            el.setAttribute("href",after);
            return;
        }
        if (failed.has(el) || !(el instanceof HTMLImageElement ||
            (el instanceof HTMLSourceElement && el.parentElement instanceof HTMLPictureElement))) return;
        for (const attr of attrs) {
            if (el instanceof HTMLSourceElement && attr !== "srcset") continue;
            const before = el.getAttribute(attr);
            if (!before || media.get(el)?.get(attr)?.after === before) continue;
            if (media.get(el)?.get(attr)?.before === before) {
                failed.add(el);
                return;
            }
            media.get(el)?.delete(attr);
            const after = picture(before,attr === "srcset");
            if (!after) continue;
            if (!media.has(el)) media.set(el,new Map());
            media.get(el)!.set(attr,{before,after});
            el.setAttribute(attr,after);
        }
    }

    function start() {
        if (observer || !valid()) return;
        observer = new MutationObserver(records => {
            if (!eligible()) { close(); return; }
            if (!valid()) { reset(); return; }
            const changed = new Set<Element>();
            for (const r of records) {
                if (r.type === "attributes" && r.target instanceof Element) changed.add(r.target);
                r.addedNodes.forEach(node => {
                    if (node instanceof Element) {
                        if (node.matches(selector)) changed.add(node);
                        node.querySelectorAll(selector).forEach(el => changed.add(el));
                    }
                });
                r.removedNodes.forEach(node => {
                    if (!(node instanceof Element) || node.isConnected) return;
                    if (node instanceof HTMLAnchorElement) restore(node);
                    node.querySelectorAll<HTMLAnchorElement>("a[href]").forEach(restore);
                });
            }
            changed.forEach(edit);
        });
        document.addEventListener("error",error,true);
        document.querySelectorAll(selector).forEach(edit);
        observer.observe(document,{subtree:true,childList:true,attributes:true,
            attributeFilter:["href","src","data-src","srcset","target","download","onclick","data-method","role"]});
    }

    function suspend() {
        suspended = true;
        ++serial;
        pending = false;
        clearInterval(timer);
        reset();
    }
    function close() {
        dead = true;
        suspend();
        window.removeEventListener("pagehide",hide);
        window.removeEventListener("pageshow",resume);
        document.removeEventListener("visibilitychange",resume);
        window.removeEventListener("popstate",resume);
        window.removeEventListener("hashchange",resume);
        navigationAPI?.removeEventListener("currententrychange",resume);
        if (scope[mark] === close) delete scope[mark];
    }
    function hide(e: PageTransitionEvent) {
        if (e.persisted) suspend();
        else close();
    }
    async function check() {
        if (dead || suspended) return;
        if (!eligible()) { close(); return; }
        if (document.hidden) { suspend(); return; }
        if (observer && !valid()) reset();
        // Fail closed on a stalled call. Permit one bounded recovery probe
        // without accumulating an unbounded queue in the framework.
        if ((pending && performance.now()-began < 1800) || outstanding >= 2) return;
        const request = ++serial;
        pending = true;
        outstanding++;
        began = performance.now();
        const sent = performance.now(), time = Date.now();
        try {
            const ok = await frontend.mayPrepare();
            if (request !== serial) return;
            if (!eligible()) { close(); return; }
            if (!permitted(ok) || document.hidden || performance.now()-sent >= 600 ||
                Date.now()<time || Date.now()-time >= 600) { reset(); return; }
            last = sent;
            wall = time;
            clearTimeout(expiry);
            expiry = window.setTimeout(reset, Math.max(0,850 - (performance.now()-sent)));
            start();
        } catch {
            if (request === serial) reset();
        } finally {
            outstanding--;
            if (request === serial) pending = false;
        }
    }
    function resume() {
        if (dead) return;
        suspend();
        if (!eligible()) { close(); return; }
        if (document.hidden) return;
        suspended = false;
        timer = window.setInterval(() => { void check(); }, 300);
        void check();
    }
    const navigationAPI = (window as Window & { navigation?: EventTarget }).navigation;
    scope[mark] = close;
    window.addEventListener("pagehide",hide);
    window.addEventListener("pageshow",resume);
    document.addEventListener("visibilitychange",resume);
    window.addEventListener("popstate",resume);
    window.addEventListener("hashchange",resume);
    navigationAPI?.addEventListener("currententrychange",resume);
    resume();
}
