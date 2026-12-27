import { library } from "./library";
import { definePlugin, Field, ToggleField } from "millennium";
import { useState, useEffect } from "react";
import { Gate, UNKNOWN } from "./gate";

import { asked, diagnostics, forget, record } from "./diagnostics";

let libraryStatus: (()=>string) | undefined;
const overview=()=>diagnostics()+"\n"+(libraryStatus?.() ?? "Библиотека · нет подтверждения");
let showStats=false;
let gate: Gate | undefined;
let dispose: (() => void) | undefined;

/** @ffi */
export function mayPrepare(): boolean {
    const ok=gate?.allowed() === true;
    if (gate) asked(ok);
    return ok;
}

// Diagnostics can only enable a visual hint, never authorize processing.
/** @ffi */
export function pageReport(area:number,links:number,images:number,sets:number,lazy:number,
    backgrounds:number,priority:number,rescued:number,restored:number):boolean {
    if (arguments.length!==9 || !gate?.allowed()) return false;
    return record([area,links,images,sets,lazy,backgrounds,priority,rescued,restored]) && showStats;
}

function Settings() {
    const [state, refresh] = useState(gate?.status() ?? UNKNOWN);
    const [paused, setPaused] = useState(gate?.manual ?? false);
    const [summary,update] = useState(overview());
    const [visible,setVisible] = useState(showStats);
    const toggle = (value:boolean) => { showStats=value===true; setVisible(showStats); };
    useEffect(() => {
        const timer = window.setInterval(() => {
            refresh(gate?.status() ?? UNKNOWN);
            update(overview());
        }, 500);
        return () => window.clearInterval(timer);
    }, []);
    const change = (checked: boolean) => {
        if (!gate) return;
        gate.manual = checked;
        gate.report();
        setPaused(checked);
        refresh(gate.status());
    };
    return <div>
        {Field ? <Field label="Store Akamai" description="Разрешение на обработку графики Steam">{state}</Field>
            : <p>Store Akamai — {state}</p>}
        <div style={{whiteSpace:"pre-line",padding:"8px 0",lineHeight:1.5}}>{summary}</div>
        {ToggleField ? <ToggleField label="Ручная пауза" checked={paused} onChange={change}/>
            : <button type="button" onClick={() => change(!paused)}>{paused ? "Снять паузу" : "Ручная пауза"}</button>}
        {ToggleField ? <ToggleField label="Показывать статистику на странице" checked={visible} onChange={toggle}/>
            : <button type="button" onClick={() => toggle(!visible)}>{visible ? "Скрыть статистику" : "Показывать статистику на странице"}</button>}
        <p>На пять секунд при открытии страницы. До перезапуска плагина. Также доступны Ctrl+Shift+K и Alt+Shift+K.</p>
    </div>;
}

export default definePlugin(() => {
    if (gate && dispose) return { title: "Store Akamai", icon: <span>A</span>, content: <Settings/>, onDismount: dispose };
    const monitor = gate = new Gate();
    const desktop = library(()=>monitor.allowed());
    libraryStatus=desktop.status;
    monitor.onPause = () => { try { desktop.stop(); } catch { /* destroyed popup */ } };
    const timer = window.setInterval(() => { void monitor.sample().then(desktop.tick); }, 500);
    void monitor.sample();
    // A cached client document keeps its event subscriptions and manual switch.
    // Require a new stable snapshot after every lifecycle interruption.
    const invalidate = () => monitor.invalidate();
    window.addEventListener("pagehide", invalidate);
    window.addEventListener("pageshow", invalidate);
    const stop = () => {
        clearInterval(timer);
        monitor.stop();
        if (gate === monitor) { gate = undefined; libraryStatus=undefined; showStats=false; forget(); }
        window.removeEventListener("pagehide", invalidate);
        window.removeEventListener("pageshow", invalidate);
    };
    dispose = stop;
    return { title: "Store Akamai", icon: <span>A</span>, content: <Settings/>, onDismount: stop };
});
