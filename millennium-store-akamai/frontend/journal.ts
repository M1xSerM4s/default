import type {CDN} from "../cdn";
import type {Counts} from "../stats";

type Identity={App:{BHasCurrentUser():boolean;LoginState:number;GetCurrentUser():{strSteamID:string}};
    SteamUIStore:{GetShowingLockScreen():boolean}};
const codes=["A0","A1","T0","T1","T2","C0","C1","C2","C3","D2"];
type Base={document:object;counts:number[]};
type Run={owner:string;since:number;wall:number;rows:string[];base?:Base;recording:boolean};
export function journal(allowed:()=>boolean,onLogin:()=>void) {
    let subscription:{unregister():void}|undefined,login:number|undefined,closed=false;
    let run:Run|undefined, timer:number|undefined,preview:HTMLTextAreaElement|null=null;
    let epoch=0;
    function hide(){ if(preview)preview.value=""; }
    function erase(){
        if(!run)return;
        epoch++;hide();
        if(run){run.rows.length=0;run.owner="";run.base=undefined;}
        run=undefined;
        if(timer!==undefined)window.clearTimeout(timer);
        timer=undefined;
    }
    function identity():string|undefined{
        try{
            const {App,SteamUIStore}=window as unknown as Identity;
            if(closed || login===undefined || !subscription || App.BHasCurrentUser()!==true ||
                App.LoginState!==login || SteamUIStore.GetShowingLockScreen()!==false)return undefined;
            const id=App.GetCurrentUser().strSteamID;
            if(typeof id==="string" && /^76561[0-9]{12}$/.test(id))return id;
        }catch{/* no verified session */}
        return undefined;
    }
    try {
        const sub=window.SteamClient.User.RegisterForLoginStateChange((name,state)=>{
            if(closed)return;
            erase();onLogin();
            login=typeof name==="string" && !!name && Number.isSafeInteger(state) && state>0?state:undefined;
        });
        if(typeof sub?.unregister==="function")subscription=sub;
    } catch {login=undefined;}
    function elapsed(r:Run){return Math.max(performance.now()-r.since,Date.now()-r.wall);}
    function check():Run|undefined{
        if(!run)return undefined;
        if(identity()!==run.owner || performance.now()<run.since || Date.now()<run.wall ||
            !(elapsed(run)<600000) || !allowed()){erase();return undefined;}
        return run;
    }
    function start(){
        erase();
        const owner=identity();
        if(!owner || !allowed())return false;
        run={owner,since:performance.now(),wall:Date.now(),rows:[],recording:true};
        timer=window.setTimeout(erase,600000);
        return true;
    }
    function stop(){
        const r=check();
        if(r){epoch++;r.recording=false;r.base=undefined;}
    }
    function status(){
        const r=check();
        return r?{recording:r.recording,left:Math.ceil((600000-elapsed(r))/1000),size:r.rows.length}:undefined;
    }
    // Called before the first await. The ticket carries no account or page data.
    function ticket(){return check()?.recording?epoch:undefined;}
    function record(token:number,doc:object|undefined,mode:CDN,c?:Counts,issue?:string){
        if(token!==epoch)return;
        const r=check();
        if(!r?.recording || !["akamai","fastly","steam"].includes(mode))return;
        let line="";
        if(c && doc){
            const values=[c.okStatic,c.errStatic,c.waitStatic,c.images,c.sets,c.lazy,c.backgrounds,c.restored];
            if(!values.every(n=>Number.isSafeInteger(n)&&n>=0&&n<=2147483647))return;
            const old=r.base;
            r.base={document:doc,counts:values};
            if(old?.document!==doc)return;
            const delta=values.map((n,i)=>n-old.counts[i]);
            if(!delta.some(Boolean) || delta.slice(3).some(n=>n<0))return;
            line="DELTA "+delta.join(" ");
        }else if(issue && codes.includes(issue)){
            r.base=undefined;line=issue;
        }else return;
        r.rows.push(Math.floor(elapsed(r)/1000)+" "+mode+" "+line);
        if(r.rows.length>=120)stop();
    }
    function text(){
        const r=check();
        if(!r || r.recording)return "";
        return ["Store Akamai 0.4.0","seconds cdn code loaded errors pending src sets lazy backgrounds restores",...r.rows].join("\n");
    }
    function show(){if(preview)preview.value=text();}
    function copy(){
        const value=text();
        if(value && preview?.value===value){
            try{void navigator.clipboard.writeText(value).catch(()=>{});}catch{/* manual copy */}
        }
    }
    return {start,stop,identity,erase,status,ticket,record,show,copy,
        available:()=>!!identity(),guard:()=>{if(run)check();},
        ref:(el:HTMLTextAreaElement|null)=>{hide();preview=el;},
        canCopy:()=>!!preview?.value && preview.value===text(),
        close(){closed=true;erase();preview=null;login=undefined;try{subscription?.unregister();}catch{}subscription=undefined;}};
}
