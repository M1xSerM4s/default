import { definePlugin, Field, ToggleField } from "millennium";
import { useState, useEffect } from "react";
import { Gate, UNKNOWN } from "./gate";

let gate: Gate | undefined;
let dispose: (() => void) | undefined;

/** @ffi */
export function mayPrepare(): boolean {
    return gate?.allowed() === true;
}

function Settings() {
    const [state, refresh] = useState(gate?.status() ?? UNKNOWN);
    const [paused, setPaused] = useState(gate?.manual ?? false);
    useEffect(() => {
        const timer = window.setInterval(() => refresh(gate?.status() ?? UNKNOWN), 300);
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
        {Field ? <Field label="Store Akamai" description="Разрешение на обработку публичного каталога">{state}</Field>
            : <p>Store Akamai — {state}</p>}
        {ToggleField ? <ToggleField label="Ручная пауза" checked={paused} onChange={change}/>
            : <button type="button" onClick={() => change(!paused)}>{paused ? "Снять паузу" : "Ручная пауза"}</button>}
    </div>;
}

export default definePlugin(() => {
    if (gate && dispose) return { title: "Store Akamai", icon: <span>A</span>, content: <Settings/>, onDismount: dispose };
    const monitor = gate = new Gate();
    const timer = window.setInterval(() => { void monitor.sample(); }, 500);
    void monitor.sample();
    // A cached client document keeps its event subscriptions and manual switch.
    // Require a new stable snapshot after every lifecycle interruption.
    const invalidate = () => monitor.invalidate();
    window.addEventListener("pagehide", invalidate);
    window.addEventListener("pageshow", invalidate);
    const stop = () => {
        clearInterval(timer);
        monitor.stop();
        if (gate === monitor) gate = undefined;
        window.removeEventListener("pagehide", invalidate);
        window.removeEventListener("pageshow", invalidate);
    };
    dispose = stop;
    return { title: "Store Akamai", icon: <span>A</span>, content: <Settings/>, onDismount: stop };
});
