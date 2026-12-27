// Public static fixtures, independent of the active page and the account.
const covers=[
    "1245620","261550","433340","668580","105600","250900","400",
    "2373990/018068a74847b3953278efacca07cfbe537a46c7",
    "294100/76e0613b8197327299d5dbabb0a7fd7828a689a2",
    "1808500/04baafaf64a5aa5f46ecda5d71889a4848dc0628",
    "1326470",
    "2887580/ffeee86b2364baad0261f63f612002d671dc653a"
];
const clips=[
    "171da6127cbaaca54dcd32257b2ed5c5",
    "4ad79f172a3515f06d80e862ff8bc368","9878ed369367d87cae554789e33dbeb6",
    "a66b232bd5165838c60adfdcae683d28"
];
const fragment=131072;
export const pairs={images:covers.length,video:clips.length};
export const requests=(pairs.images+pairs.video)*2;
type Provider="akamai"|"fastly";
export function median(sample:number[]) {
    const a=[...sample].sort((x,y)=>x-y),n=a.length;
    return n?Math.round((a[Math.floor((n-1)/2)]+a[Math.floor(n/2)])/2):undefined;
}
export function verdict(a:number[],f:number[]) {
    const none="Нет явного лидера";
    if(Math.min(a.length,f.length)<3)return "Недостаточно данных";
    const [best,other,name]=a.length>f.length || a.length===f.length && median(a)!<median(f)!
        ?[a,f,"Akamai"] as const:[f,a,"Fastly"] as const;
    const m=median(best)!;
    if(Math.max(...best)>Math.max(m*2.5,m+200))return none+" · нестабильно";
    const gap=median(other)!-m;
    return gap>=Math.max(20,m*.2)?"Рекомендация · "+name:none;
}
function series(){
    return {akamai:[] as number[],fastly:[] as number[],success:{akamai:0,fastly:0},timeout:{akamai:0,fastly:0}};
}
function describe(data:ReturnType<typeof series>,total:number){
    const {akamai:a,fastly:f,success,timeout}=data;
    function info(host:Provider){
        return (median(data[host])??"—")+" мс · успешно "+success[host]+" · ошибок "+
            (total-success[host]-timeout[host])+" · таймаутов "+timeout[host];
    }
    let note=a.length<Math.ceil(total/2)?"Недостаточно данных":verdict(a,f);
    let winner="";
    if(note.startsWith("Рекомендация")){
        const faster=median(a)!<median(f)!?"akamai":"fastly";
        const wins=a.filter((v,i)=>faster==="akamai"?v<f[i]:v>f[i]).length;
        if(success[faster]<Math.max(success.akamai,success.fastly) || wins<=a.length/2)
            note="Нет явного лидера · нестабильно";
        else winner=faster;
    }
    return {a:info("akamai"),f:info("fastly"),matched:a.length,note,winner};
}
export function comparison(owner:()=>string|undefined,allowed:()=>boolean){
    let active:AbortController|undefined,epoch=0,account="",done=0,running=false;
    let images=series(),video=series();
    function cancel(){
        if(!account && !active)return;
        epoch++;active?.abort();active=undefined;account="";done=0;running=false;
        images=series();video=series();
    }
    function guard(){
        if(!account)return false;
        if(owner()!==account || !allowed()){cancel();return false;}
        return true;
    }
    function view(){
        if(!guard())return undefined;
        if(running)return {running,done};
        const covers=describe(images,pairs.images),clips=describe(video,pairs.video);
        const note=covers.winner && clips.winner
            ?covers.winner===clips.winner?"Оба теста совпали":"Результаты расходятся. Общего лидера нет."
            :covers.matched<pairs.images/2 || clips.matched<3?"Недостаточно данных для общего вывода":"Нет явного лидера в обоих тестах";
        return {running,done,covers,clips,note};
    }
    async function measure(host:Provider,path:string,clip:boolean,token:number,controller:AbortController){
        const timer=window.setTimeout(()=>controller.abort(),2000);
        try{
            const url="https://shared."+host+".steamstatic.com/store_item_assets/steam/apps/"+path;
            const start=performance.now();
            const response=await fetch(url,{mode:"cors",cache:"no-store",credentials:"omit",redirect:"error",
                referrerPolicy:"no-referrer",signal:controller.signal,headers:clip?{Range:"bytes=0-131071"}:undefined});
            if(token!==epoch || !guard() || response.redirected || !response.body)return null;
            const limit=clip?fragment:65536;
            const type=response.headers.get("content-type")?.split(";")[0];
            const length=response.headers.get("content-length");
            if(length!==null && (!/^\d+$/.test(length) || Number(length)>limit))return null;
            if(clip){
                const range=response.headers.get("content-range");
                if(response.status!==206 || type!=="video/webm" ||
                    range!==null && (!/^bytes 0-131071\/[0-9]+$/.test(range) || Number(range.split("/")[1])<limit))return null;
            }else if(response.status!==200 || type!=="image/jpeg")return null;
            const reader=response.body.getReader();
            let size=0,first=0,last=0;
            while(true){
                const chunk=await reader.read();
                if(token!==epoch || !guard() || controller.signal.aborted)return null;
                if(chunk.done)break;
                const bytes=chunk.value;
                if(size+bytes.length>limit)return null;
                for(let i=0;i<Math.min(bytes.length,4-size);i++)first=first*256+bytes[i];
                for(let i=Math.max(0,bytes.length-2);i<bytes.length;i++)last=((last<<8)|bytes[i])&65535;
                size+=bytes.length;
            }
            const ms=performance.now()-start;
            if(length!==null && Number(length)!==size)return null;
            if(clip?size!==fragment || first!==0x1a45dfa3:size<257 || (first>>>16)!==0xffd8 || last!==0xffd9)return null;
            if(ms>=2000)controller.abort();
            return ms>=0 && ms<2000?{ms,size}:null;
        }catch{return null;}
        finally{clearTimeout(timer);if(active===controller)active=undefined;}
    }
    async function start(){
        if(running)return;
        cancel();
        const id=owner();
        if(!id || !allowed())return;
        account=id;running=true;
        const token=epoch;
        let swap=Math.random()<.5;
        const plan=covers.map(id=>({path:id+"/header.jpg",clip:false}));
        clips.forEach((hash,i)=>plan.splice(3*i+2,0,{path:"2373990/extras/"+hash+".webm",clip:true}));
        for(const {path,clip} of plan){
            const order:Provider[]=swap?["fastly","akamai"]:["akamai","fastly"];
            swap=!swap;
            const batch=clip?video:images;
            const pair:Partial<Record<Provider,{ms:number;size:number}>>={};
            for(const host of order){
                if(token!==epoch || !guard())return;
                const controller=active=new AbortController();
                const sample=await measure(host,path,clip,token,controller);
                const aborted=controller.signal.aborted;
                controller.abort();
                if(token!==epoch || !guard())return;
                if(sample){pair[host]=sample;batch.success[host]++;}
                else if(aborted)batch.timeout[host]++;
                done++;
            }
            if(pair.akamai && pair.fastly && pair.akamai.size===pair.fastly.size){
                batch.akamai.push(pair.akamai.ms);
                batch.fastly.push(pair.fastly.ms);
            }
        }
        running=false;
    }
    return {cancel,view,guard,start};
}
