import { prepare } from "./rules";
import { createMedia, attributes, excluded } from "./media";

const mark = Symbol.for("com.m1xserm4s.storeakamai.cleanup");
const scope = window as Window & { [mark]?: () => void };
const selector = "a[href],img,picture > source,[style*='background' i]";
type Edit = { before: string; after: string };

function publicStore() {
    return window === window.top && !window.opener && location.origin === "https://store.steampowered.com" &&
        /Valve Steam Client\b/i.test(navigator.userAgent) && !/overlay|gamepad/i.test(navigator.userAgent) &&
        !/overlay|gamepad/i.test(window.name) && prepare(location.href) !== null;
}
function eligible() { return publicStore() && ready(); }
function ready() {
    return !!document.body && document.readyState !== "loading" &&
        !document.querySelector("#agecheck_form, #age_gate, form[action*='/agecheck/'], form[action*='/checkout/'], input[type='password'], #agecheck_wrap, #app_agegate");
}

// Starlight declares Promise<boolean>. In v3.10.0 core_ipc can return
// the typed result envelope through ffi's raw response path.
function permission(reply: unknown): boolean | undefined {
    if (typeof reply === "boolean") return reply;
    if (reply === null || typeof reply !== "object") return undefined;
    const value = reply as { type?: unknown; value?: unknown };
    return Object.prototype.hasOwnProperty.call(value,"type") &&
        Object.prototype.hasOwnProperty.call(value,"value") &&
        value.type === "boolean" && typeof value.value === "boolean" ? value.value : undefined;
}

export default function main() {
    // The injected module may run in a provisional document. Never attach
    // listeners, query the DOM or contact the client while its URL is unknown.
    if (window !== window.top || window.opener) return;
    const provisional = () => location.href === "about:blank" || location.protocol === "data:" &&
        location.href.startsWith("data:text/");
    if (!publicStore() && !provisional()) return;
    scope[mark]?.();
    const boot = performance.now();
    const links = new Map<HTMLAnchorElement,Edit>();
    const declined = new WeakSet<HTMLAnchorElement>();
    const counts = {links:0,images:0,sets:0,lazy:0,backgrounds:0,restored:0};
    let badge: HTMLElement | undefined, badgeTimer:number;
    let announced = false, first = false, lost = false, retries = 0;
    let observer: MutationObserver | undefined;
    let expiry:number, timer:number, watchdog:number;
    let attached = false, dead = false, pending = false, serial = 0;
    let last = -Infinity, wall = 0, next = 0;
    const navigationAPI = (window as Window & { navigation?: EventTarget }).navigation;
    const valid = () => !dead && attached && !document.hidden &&
        performance.now()-last < 850 && Date.now() >= wall && Date.now()-wall < 850;
    const allowed = () => valid() && eligible();
    const media = createMedia(allowed,count);
    const summary = () => 'Ссылки '+counts.links+' · IMG '+counts.images+' · srcset '+counts.sets+
        ' · отложенные '+counts.lazy+' · фоны '+counts.backgrounds+' · возвраты '+counts.restored;
    function log(message:string) {
        try { console.info("[Store Akamai] "+message); } catch { /* optional console */ }
    }
    function count(kind:keyof typeof counts) {
        counts[kind]++;
        if (!first) {
            first = true;
            queueMicrotask(()=>{ if (allowed()) log(summary()); });
        }
    }
    function clearBadge() {
        clearTimeout(badgeTimer);
        badge?.remove();
        badge = undefined;
    }
    function diagnose(e:KeyboardEvent) {
        if (!e.isTrusted || e.repeat || !e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey ||
            e.code !== "KeyK" || !allowed() ||
            (e.target instanceof Element && e.target.closest("input,textarea,select,[contenteditable],form"))) return;
        clearBadge();
        badge = document.createElement("div");
        badge.textContent = "Store Akamai 0.1.1 · "+summary();
        badge.style.cssText = "position:fixed;top:12px;right:12px;z-index:2147483647;pointer-events:none;color:white;background:#14263b;padding:12px;font:14px sans-serif";
        document.body.append(badge);
        badgeTimer = window.setTimeout(clearBadge,5000);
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
        const after = prepare(before);
        if (!after || before === after) return;
        links.set(a,{before,after});
        a.setAttribute("href",after);
        count("links");
    }
    function capture(e:MouseEvent) {
        if (!e.isTrusted || e.button !== 0 || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey ||
            !(e.target instanceof Element) || !allowed() || e.target.closest(excluded)) return;
        const a = e.target.closest("a");
        if (a instanceof HTMLAnchorElement && a.isConnected &&
            /^(?:https:\/\/store\.steampowered\.com)?\/app\//.test(a.getAttribute("href") ?? "")) link(a,true);
    }
    function edit(el:Element) {
        if (!valid() || !el.isConnected || el.ownerDocument !== document) return;
        if (el instanceof HTMLAnchorElement) link(el);
        if (!el.closest(excluded)) media.edit(el);
    }
    function reset() {
        clearTimeout(expiry);
        last = -Infinity;
        if (!observer) return;
        observer.disconnect();
        observer = undefined;
        document.removeEventListener("error",media.error,true);
        window.removeEventListener("pointerdown",capture,true);
        window.removeEventListener("click",capture,true);
        window.removeEventListener("keydown",diagnose,true);
        clearBadge();
        media.reset();
        links.forEach((_v,a)=>restore(a));
    }
    function start() {
        if (observer || !valid()) return;
        observer = new MutationObserver(records=>{
            if (!allowed()) { reset(); return; }
            const changed = new Set<Element>();
            for (const r of records) {
                if (r.type === "attributes" && r.target instanceof Element &&
                    (r.attributeName !== "style" || (r.target instanceof HTMLElement && r.target.style.backgroundImage)))
                    changed.add(r.target);
                r.addedNodes.forEach(node=>{
                    if (!(node instanceof Element)) return;
                    if (node.matches(selector)) changed.add(node);
                    node.querySelectorAll(selector).forEach(el=>changed.add(el));
                });
                r.removedNodes.forEach(node=>{
                    if (!(node instanceof Element) || node.isConnected) return;
                    if (node instanceof HTMLAnchorElement) restore(node);
                    node.querySelectorAll<HTMLAnchorElement>("a").forEach(restore);
                    if (node instanceof HTMLElement) media.detach(node);
                    node.querySelectorAll<HTMLElement>(selector).forEach(media.detach);
                });
            }
            changed.forEach(edit);
        });
        document.addEventListener("error",media.error,true);
        window.addEventListener("pointerdown",capture,true);
        window.addEventListener("click",capture,true);
        window.addEventListener("keydown",diagnose,true);
        document.querySelectorAll(selector).forEach(edit);
        observer.observe(document,{subtree:true,childList:true,attributes:true,
            attributeFilter:["href",...attributes,"style","target","download","onclick","data-method","role","id","action"]});
    }
    function interrupt() {
        ++serial;
        pending = false;
        clearTimeout(watchdog);
        reset();
    }
    function hide() {
        interrupt();
        next = performance.now()+1200;
    }
    function resume() {
        interrupt();
        next = 0;
        tick();
    }
    function attach(on:boolean) {
        if (attached === on) return;
        attached = on;
        const method = on ? "addEventListener" : "removeEventListener";
        window[method]("pagehide",hide);
        window[method]("pageshow",resume);
        document[method]("visibilitychange",resume);
        window[method]("popstate",resume);
        window[method]("hashchange",resume);
        navigationAPI?.[method]("currententrychange",resume);
    }
    function close() {
        dead = true;
        clearInterval(timer);
        interrupt();
        attach(false);
        if (scope[mark] === close) delete scope[mark];
    }
    function failure() {
        interrupt();
        retries++;
        next = performance.now()+Math.min(30000,300*2**Math.min(7,retries-1));
        if (retries >= 3 && !lost && eligible()) {
            log("Нет ответа. Обработка приостановлена");
            lost = true;
        }
    }
    async function check() {
        const request = ++serial;
        pending = true;
        const sent = performance.now(), time = Date.now();
        // A timed-out RPC has no cancellation API. Invalidate its generation,
        // back off and allow a new probe even after several lost replies.
        watchdog = window.setTimeout(()=>{ if (request === serial) failure(); },600);
        try {
            const ok = await frontend.mayPrepare();
            if (request !== serial) return;
            clearTimeout(watchdog);
            pending = false;
            if (!eligible() || document.hidden) { interrupt(); return; }
            if (performance.now()-sent >= 600 || Date.now()<time || Date.now()-time >= 600) {
                failure(); return;
            }
            const grant = permission(ok);
            if (grant === undefined) { failure(); return; }
            retries = 0;
            if (lost) { log("Связь восстановлена"); lost = false; }
            if (!grant) { reset(); return; }
            last = sent;
            wall = time;
            clearTimeout(expiry);
            expiry = window.setTimeout(reset, Math.max(0,850-Math.max(performance.now()-sent,Date.now()-time)));
            start();
            if (allowed()) media.sweep();
        } catch { if (request === serial) failure(); }
    }
    function tick() {
        if (dead) return;
        if (!publicStore()) {
            if (!announced && (!provisional() || performance.now()-boot > 15000)) { close(); return; }
            if (attached) { interrupt(); attach(false); }
            return;
        }
        if (!ready()) {
            if (attached) { interrupt(); attach(false); }
            return;
        }
        attach(true);
        if (document.hidden) { if (pending || observer) interrupt(); return; }
        if (!announced) { announced = true; log("Каталог готов"); }
        if (observer && !valid()) reset();
        if (!pending && performance.now() >= next) void check();
    }
    scope[mark] = close;
    timer = window.setInterval(tick,300);
    tick();
}
