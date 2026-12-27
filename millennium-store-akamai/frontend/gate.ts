// The only retained identifiers are transient session/action handles, not AppIDs.
type Subscription = { unregister(): void };
type UI = { RunningApps: unknown[]; IsAnyAppRunning(): boolean };
type Library = { m_bIsInitialized: boolean };
export const ACTIVE = "Активен";
export const UNKNOWN = "Нет сигнала";
export const GAME = "Пауза — игра";
const WAIT = "Ожидание — 4 с";
const MANUAL = "Ручная пауза";
const TTL = 1500;

export class Gate {
    private sessions = new Set<number>();
    private launches = new Set<number>();
    private subscriptions: Subscription[] = [];
    private epoch = 0;
    private last = -Infinity;
    private quiet = Infinity;
    private busy = false;
    private stopped = false;
    private ticket = 0;
    private request: number | null = null;
    private previous = "";
    private lastWall = 0;
    manual = false;
    onPause?:()=>void;

    private current(): UI | null {
        const library = window.appStore as typeof window.appStore & Library;
        const ui = window.SteamUIStore as typeof window.SteamUIStore & UI;
        if (typeof window.SteamClient?.Apps?.GetActiveGameActions !== "function" ||
            typeof window.SteamClient?.GameSessions?.RegisterForAppLifetimeNotifications !== "function" ||
            typeof window.SteamClient?.Apps?.RegisterForGameActionStart !== "function" ||
            typeof window.SteamClient?.Apps?.RegisterForGameActionEnd !== "function") return null;
        if (library?.m_bIsInitialized !== true || !Array.isArray(ui?.RunningApps) ||
            typeof ui.IsAnyAppRunning !== "function") return null;
        return ui;
    }

    private snapshot(): boolean {
        const ui = this.current();
        if (!ui) throw new Error();
        const any = ui.IsAnyAppRunning();
        if (typeof any !== "boolean") throw new Error();
        return any || ui.RunningApps.length !== 0;
    }

    invalidate() {
        ++this.epoch;
        this.quiet = Infinity;
        this.last = -Infinity;
        this.busy = false;
        this.onPause?.();
    }

    private event(set: Set<number>, id: number, start: boolean) {
        if (this.stopped) return;
        this.invalidate();
        if (!Number.isSafeInteger(id) || id < 0 || typeof start !== "boolean") {
            this.stop(); // A changed event schema cannot be trusted.
            return;
        }
        if (start) set.add(id);
        else set.delete(id);
        this.report();
    }

    private listen() {
        if (typeof window.SteamClient?.Apps?.RegisterForGameActionStart !== "function" ||
            typeof window.SteamClient?.Apps?.RegisterForGameActionEnd !== "function" ||
            typeof window.SteamClient?.GameSessions?.RegisterForAppLifetimeNotifications !== "function") return;
        const add = (s: Subscription) => {
            if (typeof s?.unregister !== "function") {
                // A listener might already be live. Never register duplicates.
                this.stopped = true;
                throw new Error();
            }
            this.subscriptions.push(s);
        };
        try {
            add(SteamClient.GameSessions.RegisterForAppLifetimeNotifications(
                e => this.event(this.sessions, e?.nInstanceID, e?.bRunning)));
            add(SteamClient.Apps.RegisterForGameActionStart((id, _app, kind) => {
                if (kind === "LaunchApp") this.event(this.launches, id, true);
                else if (typeof kind !== "string") this.stop();
            }));
            add(SteamClient.Apps.RegisterForGameActionEnd(id => {
                if (this.launches.has(id)) this.event(this.launches, id, false);
            }));
        } catch {
            this.disconnect();
            this.invalidate();
        }
    }

    private disconnect() {
        for (const handle of this.subscriptions.splice(0)) {
            try { handle.unregister(); } catch { this.stopped = true; }
        }
    }

    private fresh(now: number) {
        const age = Date.now() - this.lastWall;
        return age >= 0 && age < TTL && now - this.last < TTL;
    }

    async sample() {
        if (this.stopped) return;
        if (!this.subscriptions.length) this.listen();
        if (this.stopped || this.subscriptions.length !== 3) { this.report(); return; }
        const now = performance.now();
        if (!this.fresh(now)) this.quiet = Infinity;
        if (this.request !== null && now - this.request < 2000) { this.report(); return; }
        const serial = ++this.ticket;
        const epoch = this.epoch;
        this.request = now;
        try {
            const running = this.snapshot();
            if (running) { this.busy = true; this.quiet = Infinity; this.report(); }
            const actions = await SteamClient.Apps.GetActiveGameActions();
            if (this.stopped || epoch !== this.epoch || serial !== this.ticket) return;
            const end = performance.now();
            if (end - now > 1000 || !Array.isArray(actions) ||
                actions.some(a => !a || typeof a.strActionName !== "string")) throw new Error();
            if (!this.fresh(end)) this.quiet = Infinity;
            this.busy = this.snapshot() || running || actions.some(a => a.strActionName === "LaunchApp");
            this.last = now;
            this.lastWall = Date.now();
            if (this.busy || this.sessions.size || this.launches.size) this.quiet = Infinity;
            else this.quiet = Math.min(this.quiet, end);
        } catch {
            if (serial === this.ticket && epoch === this.epoch) this.invalidate();
        } finally {
            if (serial === this.ticket) this.request = null;
            this.report();
        }
    }

    status(): string {
        if (this.stopped || this.subscriptions.length !== 3) return UNKNOWN;
        if (this.manual) return MANUAL;
        if (this.sessions.size || this.launches.size) return GAME;
        const now = performance.now();
        if (!this.fresh(now)) return UNKNOWN;
        if (this.busy) return GAME;
        return now - this.quiet >= 4000 ? ACTIVE : WAIT;
    }

    allowed() {
        if (this.status() !== ACTIVE) return false;
        try {
            if (!this.snapshot()) return true;
            this.busy = true;
            this.quiet = Infinity;
        } catch { this.invalidate(); }
        return false;
    }

    report() {
        const state = this.status();
        if (state !== ACTIVE) this.onPause?.();
        if (state !== this.previous) {
            this.previous = state;
            console.log(state);
        }
    }

    stop() {
        this.stopped = true;
        this.invalidate();
        this.disconnect();
        this.sessions.clear();
        this.launches.clear();
    }
}
