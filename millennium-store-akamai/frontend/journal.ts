import {validCDN,type CDN} from "../cdn";
import {labels,type Counts} from "../stats";

type Identity={App:{BHasCurrentUser():boolean;LoginState:number;GetCurrentUser():{strSteamID:string}};
    SteamUIStore:{GetShowingLockScreen():boolean}};
const codes=["A0","A1","T0","T1","T2","C0","C1","C2","D2"];
type Group={section:number;mode:CDN;last:number[];peak:number[];actions:number[];ugc:boolean;ms:number;pending:number};
type Base={document:object;group:Group;actions:number[];at:number};
type Run={owner:string;since:number;wall:number;groups:Map<string,Group>;issues:Map<string,number>;
    library?:WeakSet<object>;size:number;base?:Base;recording:boolean};
const titles=[...labels,"Библиотека"];
const zeros=(n:number)=>Array<number>(n).fill(0);
const bounded=(n:number)=>Number.isSafeInteger(n) && n>=0 && n<=1000000;
export function journal(allowed:()=>boolean,onLogin:()=>void) {
    let subscription:{unregister():void}|undefined,login:number|undefined,closed=false;
    let run:Run|undefined, timer:number|undefined,preview:HTMLTextAreaElement|null=null;
    let summary:HTMLElement|null=null;
    let epoch=0,operation=0,shown=false,copyState="";
    const busy="Копирование…";
    function hide(){
        ++operation;shown=false;copyState="";
        if(preview)preview.value="";
    }
    function erase(){
        if(!run)return;
        epoch++;hide();
        if(summary)summary.style.display="none";
        run.groups.clear();run.issues.clear();run.owner="";run.base=undefined;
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
            epoch++;erase();onLogin();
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
    function start(version:number){
        if(version!==epoch || run)return false;
        epoch++;
        const owner=identity();
        if(!owner || !allowed())return false;
        run={owner,since:performance.now(),wall:Date.now(),groups:new Map(),issues:new Map(),size:0,recording:true};
        const current=run;
        timer=window.setTimeout(()=>{if(run===current)erase();},600000);
        return true;
    }
    function stop(version=epoch){
        if(version!==epoch)return;
        const r=check();
        if(r){epoch++;r.recording=false;r.base=undefined;r.library=undefined;}
    }
    function status(){
        const r=check();
        if(!r)return undefined;
        const cards=[...r.groups.keys()].sort().map(key=>{
            const g=r.groups.get(key)!;
            return {title:titles[g.section],mode:g.mode,last:g.last.slice(),ugc:g.ugc,changes:g.actions[0],returns:g.actions[2]};
        });
        return {cards,shown,sections:new Set(cards.map(card=>card.title)).size,version:epoch,copyState,canCopy:shown && !!r.size && copyState!==busy && canCopy(epoch),recording:r.recording,left:Math.ceil((600000-elapsed(r))/1000),size:r.size,groups:r.groups.size,errors:r.issues.size};
    }
    // Called before the first await. The ticket carries no account or page data.
    function ticket(){return check()?.recording?epoch:undefined;}
    function consume(r:Run){
        if(++r.size>=120)stop();
    }
    // Transport failures carry no location, even if no document could be confirmed.
    function fault(token:number,mode:CDN,issue:string){
        if(token!==epoch || !validCDN(mode) || !codes.includes(issue))return;
        const r=check();
        if(!r?.recording)return;
        const key=mode+" "+issue;
        r.base=undefined;
        r.issues.set(key,(r.issues.get(key)??0)+1);
        consume(r);
    }
    // An opaque document marker never references a window, URL or DOM object.
    function record(token:number,doc:object,mode:CDN,section:number,c:Counts,ugc:number[]=[]){
        if(token!==epoch || !validCDN(mode) || !Number.isInteger(section) || section<0 || section>=titles.length)return;
        const r=check();
        if(!r?.recording)return;
        const covers=section===5 || section===7 || section===9;
        const preview=section===2 || section===3 || section===8;
        if(ugc.length!==0 && (!preview || ugc.length!==3))return;
        const state=[c.okStatic,c.waitStatic,c.errStatic,...(ugc.length?ugc:zeros(3))];
        const actions=[c.images,c.confirmed,c.restored,...(covers?zeros(3):[c.sets,c.lazy,c.backgrounds]),
            ...(preview?[c.priority,c.tried,c.rescued]:zeros(3)),section===0?c.links:0];
        if(!state.every(bounded) || !actions.every(bounded))return;
        const key=section+" "+mode;
        let group=r.groups.get(key);
        if(!group){
            group={section,mode,ugc:false,last:zeros(6),peak:zeros(6),actions:zeros(10),ms:0,pending:0};
            r.groups.set(key,group);
        }
        if(ugc.length)group.ugc=true;
        const old=r.base,at=performance.now();
        let changed=state.some((v,i)=>v!==group!.last[i]);
        if(old && old.document===doc && old.group===group && at>=old.at && at-old.at<1500 &&
            actions.every((v,i)=>v>=old.actions[i])){
            group.ms+=at-old.at;
            if((group.last[1] && state[1]) || (group.last[4] && state[4]))group.pending+=at-old.at;
            actions.forEach((v,i)=>{
                const diff=v-old.actions[i];
                if(diff){group!.actions[i]+=diff;changed=true;}
            });
        }else changed=true;
        group.last=state;
        group.peak=state.map((n,i)=>Math.max(n,group!.peak[i]));
        r.base={document:doc,group,actions,at};
        if(changed)consume(r);
    }
    // Count only visible eligible edits made while this run owns the library.
    function libraryAction(token:number,marker:object,mode:CDN,edit:object,restore:boolean){
        if(token!==epoch || !validCDN(mode))return;
        const r=check(),base=r?.base;
        if(!r?.recording || !base || base.document!==marker || base.group.section!==9 || base.group.mode!==mode)return;
        const tracked=r.library??=new WeakSet<object>();
        if(restore?!tracked.delete(edit):tracked.has(edit))return;
        if(!restore)tracked.add(edit);
        base.group.actions[restore?2:0]++;
        consume(r);
    }
    function text(){
        const r=check();
        if(!r || r.recording)return "";
        const lines=["Store Akamai 0.4.1","Снимки и пики · готово/ожидание/сбой. Действия после первого снимка."];
        for(const key of [...r.groups.keys()].sort()){
            const g=r.groups.get(key)!;
            const triple=(values:number[],i:number)=>values.slice(i,i+3).join("/");
            const parts=[titles[g.section],g.mode,"сек="+(g.ms/1000).toFixed(1),"ожидание_с="+(g.pending/1000).toFixed(1),
                "снимок="+triple(g.last,0),"пик="+triple(g.peak,0)];
            if(g.ugc)parts.push("превью="+triple(g.last,3),"пик_превью="+triple(g.peak,3));
            if(!g.last.some(Boolean))parts.push("нет подходящих изображений в снимке");
            const keys=["замены","подтверждено","возвраты","наборы","отложено","фоны","приоритет","пробы","резерв","ссылки"];
            keys.forEach((label,i)=>{
                if(i===1 && g.section===9 || i>=3 && [5,7,9].includes(g.section) ||
                    i>=6 && i<=8 && ![2,3,8].includes(g.section) || i===9 && g.section!==0)return;
                parts.push(label+"="+g.actions[i]);
            });
            lines.push(parts.join(" "));
        }
        for(const key of [...r.issues.keys()].sort())lines.push("Сбой "+key+" ×"+r.issues.get(key));
        if(!r.size)lines.push("Нет подтверждённых данных. Откройте поддерживаемый раздел в активном окне.");
        return lines.join("\n");
    }
    function show(version:number){
        if(version!==epoch || !preview || copyState===busy)return;
        hide();
        const value=text();
        if(value && version===epoch){preview.value=value;shown=true;}
    }
    function canCopy(version:number){
        const r=check();
        return version===epoch && !!r?.size && !r.recording && shown && !!preview && preview.value===text();
    }
    function copy(version:number){
        if(!canCopy(version) || copyState===busy || !preview)return;
        const id=++operation;
        copyState=busy;
        function finish(success:boolean){
            if(id!==operation || !canCopy(version) || !preview)return;
            if(!preview.isConnected || !preview.ownerDocument.hasFocus()){copyState="Проверьте буфер обмена";return;}
            if(success){copyState="Отчёт скопирован";return;}
            copyState="Копирование недоступно. Выделите отчёт и нажмите Ctrl+C.";
            try{
                preview.focus();preview.select();
                if(preview.selectionStart===0 && preview.selectionEnd===preview.value.length)
                    copyState="Отчёт выделен. Нажмите Ctrl+C.";
            }catch{/* manual selection remains available */}
        }
        try{
            const doc=preview.ownerDocument;
            if(!preview.isConnected || doc.hidden || !doc.hasFocus()){
                copyState="Вернитесь в окно настроек и повторите копирование.";
                return;
            }
            const task=doc.defaultView!.navigator.clipboard.writeText(preview.value);
            task.then(()=>finish(true),()=>finish(false));
        }catch{finish(false);}
    }
    return {start,stop,identity,erase,status,ticket,record,fault,libraryAction,show,copy,canCopy,
        version:()=>epoch,available:()=>!!identity(),
        guard:()=>{if(run)check();},
        summaryRef:(el:HTMLElement|null)=>{summary=el;},
        ref:(el:HTMLTextAreaElement|null)=>{hide();preview=el;},
        close(){closed=true;erase();preview=null;summary=null;login=undefined;try{subscription?.unregister();}catch{}subscription=undefined;}};
}
