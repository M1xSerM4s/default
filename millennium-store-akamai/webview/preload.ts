import { shortcut } from "../shortcut";
import { Surface } from "./surfaces";
import { canWait, current, moduleMarker, ready, route, trace } from "./startup";
import { priorities } from "./priority";
import { rescue } from "./rescue";
import { prepare } from "./rules";
import { createMedia, attributes, excluded } from "./media";

const mark = Symbol.for("com.m1xserm4s.storeakamai.cleanup");
const scope = window as Window & { [mark]?: () => void };
const graphics = "img,picture > source,[style*='background' i],[style*='--bg-image']";
type Edit = { before: string; after: string };

moduleMarker();

function sensitive() {
    return !!document.querySelector("#agecheck_form, #age_gate, form[action*='/agecheck/'], form[action*='/checkout/'], input[type='password'], #agecheck_wrap, #app_agegate");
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

export default async function main() {
    // Starlight calls this once. A transient rejection must not consume that
    // only chance to start. All checks are repeated before any activation.
    trace("Вход main");
    let area = current();
    if (!area && !canWait()) return;
    let waitingForRoute = !route();
    scope[mark]?.();
    const boot = performance.now();
    const links = new Map<HTMLAnchorElement,Edit>();
    const declined = new WeakSet<HTMLAnchorElement>();
    const counts = {links:0,images:0,sets:0,lazy:0,backgrounds:0,restored:0,priority:0,rescued:0};
    let badge: HTMLElement | undefined, badgeTimer:number;
    let blocked = false;
    let announced = false, first = false, lost = false, retries = 0;
    let observer: MutationObserver | undefined;
    let expiry:number, timer:number, watchdog:number;
    let attached = false, dead = false, pending = false, serial = 0;
    let last = -Infinity, wall = 0, hiddenCheck = false;
    const navigationAPI = (window as Window & { navigation?: EventTarget }).navigation;
    const valid = () => !dead && attached && !document.hidden &&
        performance.now()-last < 850 && Date.now() >= wall && Date.now()-wall < 850;
    const eligible = () => area !== null && area === current() && ready();
    const allowed = () => valid() && eligible() && !sensitive();
    const sections:Record<Surface,number> = {store:0,catalog:1,workshop:2,community:3,market:4,profile:5,news:6};
    let nextReport=0, shown=false;
    async function report() {
        if (!area || performance.now()<nextReport || !allowed()) return;
        nextReport=performance.now()+2000;
        const generation=serial;
        const cap=(n:number)=>Math.min(65535,n);
        try {
            const show = await frontend.pageReport(sections[area],cap(counts.links),cap(counts.images),
                cap(counts.sets),cap(counts.lazy),cap(counts.backgrounds),cap(counts.priority),
                cap(counts.rescued),cap(counts.restored));
            if (generation!==serial || !allowed() || permission(show)!==true || shown) return;
            shown=true;
            showBadge();
        } catch { /* A diagnostic reply never grants or extends a lease. */ }
    }
    // No observers during bootstrap or a denied first request.
    let priority:ReturnType<typeof priorities>;
    let recovery:ReturnType<typeof rescue>;
    let media:ReturnType<typeof createMedia>;
    const summary = () => 'Ссылки '+counts.links+' · IMG '+counts.images+' · srcset '+counts.sets+
        ' · отложенные '+counts.lazy+' · фоны '+counts.backgrounds+' · возвраты '+counts.restored+
        ' · приоритет '+counts.priority+' · резерв '+counts.rescued;
    function log(message:string) {
        try { if (current()) console.info("[Store Akamai] "+message); } catch { /* optional console */ }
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
        if (shortcut(e) && allowed()) showBadge();
    }
    function showBadge() {
        clearBadge();
        badge = document.createElement("div");
        badge.textContent = "Store Akamai 0.2.2 · "+summary();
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
        if (area!=="store" || !e.isTrusted || e.button !== 0 || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey ||
            !(e.target instanceof Element) || !allowed() || e.target.closest(excluded)) return;
        const a = e.target.closest("a");
        if (a instanceof HTMLAnchorElement && a.isConnected &&
            /^(?:https:\/\/store\.steampowered\.com)?\/app\//.test(a.getAttribute("href") ?? "")) link(a,true);
    }
    function edit(el:Element) {
        if (!valid() || !el.isConnected || el.ownerDocument !== document) return;
        if (area==="store" && el instanceof HTMLAnchorElement) link(el);
        if (area==="community" || area==="workshop" || area==="profile") {
            priority.edit(el);
            recovery.edit(el);
        }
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
        priority.reset();
        recovery.reset();
        links.forEach((_v,a)=>restore(a));
    }
    function detach(el:HTMLElement) {
        media.detach(el);
        priority.detach(el);
        recovery.detach(el);
    }
    function start() {
        if (observer || !valid()) return;
        priority ??= priorities(allowed,()=>count("priority"));
        recovery ??= rescue(allowed,()=>count("rescued"));
        media ??= createMedia(allowed,count,()=>area==="market");
        const selector = (area==="store" ? "a[href]," : "")+graphics;
        observer = new MutationObserver(records=>{
            if (!allowed()) {
                if (valid() && eligible() && sensitive()) { blocked=true; clearTimeout(timer); interrupt(); }
                else reset();
                return;
            }
            const changed = new Set<Element>();
            for (const r of records) {
                if (r.type === "attributes" && r.target instanceof Element &&
                    (r.attributeName !== "style" || (r.target instanceof HTMLElement && (r.target.style.backgroundImage || r.target.style.getPropertyValue("--bg-image")))))
                    changed.add(r.target);
                r.addedNodes.forEach(node=>{
                    if (!(node instanceof Element)) return;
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
        document.addEventListener("error",media.error,true);
        if (area==="store") {
            window.addEventListener("pointerdown",capture,true);
            window.addEventListener("click",capture,true);
        }
        if (area==="community" || area==="workshop" || area==="profile") priority.start();
        window.addEventListener("keydown",diagnose,true);
        document.querySelectorAll(selector).forEach(edit);
        observer.observe(document,{subtree:true,childList:true,attributes:true,
            attributeFilter:[...(area==="store" ? ["href"] : []),...attributes,"style","target","download","onclick","data-method","role","id","action"]});
    }
    function interrupt() {
        ++serial;
        pending = false;
        clearTimeout(watchdog);
        reset();
    }
    function hide() {
        interrupt();
        schedule(1200);
    }
    function resume() {
        interrupt();
        hiddenCheck = false;
        tick();
    }
    function focus() {
        // CEF may return focus without a visibilitychange. Retry the full
        // permission and document checks, never reuse an earlier lease.
        if ((hiddenCheck || blocked) && !document.hidden && !pending && eligible()) resume();
    }
    function attach(on:boolean) {
        if (attached === on) return;
        attached = on;
        const method = on ? "addEventListener" : "removeEventListener";
        window[method]("focus",focus);
        window[method]("pagehide",hide);
        window[method]("pageshow",resume);
        document[method]("visibilitychange",resume);
        window[method]("popstate",resume);
        window[method]("hashchange",resume);
        navigationAPI?.[method]("currententrychange",resume);
    }
    function close() {
        dead = true;
        clearTimeout(timer);
        interrupt();
        attach(false);
        if (scope[mark] === close) delete scope[mark];
    }
    function failure() {
        interrupt();
        trace("Ошибка связи");
        retries++;
        schedule(Math.min(30000,300*2**Math.min(7,retries-1)));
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
            if (!eligible() || document.hidden) { interrupt(); schedule(300); return; }
            if (performance.now()-sent >= 600 || Date.now()<time || Date.now()-time >= 600) {
                failure(); return;
            }
            const grant = permission(ok);
            if (grant === undefined) { failure(); return; }
            retries = 0;
            if (lost) { log("Связь восстановлена"); lost = false; }
            // No DOM queries during a denied lease, including on first boot.
            blocked=false;
            if (!grant) { trace("Защитная пауза"); reset(); schedule(5000); return; }
            if (sensitive()) { blocked=true; interrupt(); return; }
            trace("Разрешение получено");
            schedule(300);
            last = sent;
            wall = time;
            clearTimeout(expiry);
            expiry = window.setTimeout(reset, Math.max(0,850-Math.max(performance.now()-sent,Date.now()-time)));
            start();
            if (allowed()) { media.sweep(); recovery.sweep(); void report(); }
        } catch { if (request === serial) failure(); }
    }
    function schedule(delay:number) {
        clearTimeout(timer);
        if (!dead) timer = window.setTimeout(tick,delay);
    }
    function tick() {
        if (dead) return;
        try { step(); }
        catch {
            interrupt();
            trace("Ошибка запуска");
            if (performance.now()-boot < 60000) schedule(1000);
            else close();
        }
    }
    function step() {
        clearTimeout(timer);
        const nextArea = current();
        if (area !== nextArea) {
            interrupt();
            attach(false);
            area = nextArea;
            shown=false;
        }
        const age = performance.now()-boot;
        if (!area) {
            if (!announced) {
                if (!canWait() || age>=60000) { trace("Выход · ожидание завершено"); close(); return; }
                if (!route()) waitingForRoute=true;
                schedule(age<3000 ? 150 : age<15000 ? 500 : 2000);
            } else if (!document.hidden) schedule(1800);
            return;
        }
        if (waitingForRoute) {
            moduleMarker();
            trace("Вход main");
            trace("Маршрут подтверждён");
            waitingForRoute=false;
        }
        if (!ready()) {
            interrupt();
            trace("Ожидание · документ");
            schedule(age<3000 ? 100 : 500);
            return;
        }
        attach(true);
        if (document.hidden) {
            interrupt();
            trace("Ожидание · видимость");
            // During first navigation CEF may miss both focus and visibility
            // events. Use bounded probes only until the first visible check.
            if (!announced && age<60000) schedule(age<3000 ? 300 : age<15000 ? 1000 : 5000);
            else if (!hiddenCheck) schedule(1800);
            hiddenCheck=true;
            return;
        }
        hiddenCheck=false;
        if (!announced) { announced = true; trace("Страница готова"); }
        if (observer && !valid()) reset();
        if (!pending) void check();
    }
    scope[mark] = close;
    tick();
}
