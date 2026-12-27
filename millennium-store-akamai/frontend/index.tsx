import { library } from "./library";
import { definePlugin } from "millennium";
import { useState, useEffect } from "react";
import { Gate, UNKNOWN, ACTIVE } from "./gate";
import {connection} from "./connection";
import {age,stages} from "./diagnostics";
import {groups,Section,covers,palette as p,scopeNote,hintText,akamaiNote} from "../stats";

let desktop:ReturnType<typeof library>|undefined;
let browser:ReturnType<typeof connection>|undefined;
let showStats=false;
let gate:Gate|undefined;
let dispose:(()=>void)|undefined;

const hint={color:p.muted,fontSize:13,lineHeight:1.35};
const heading={color:p.accent,fontWeight:650,fontSize:14,margin:"10px 0 4px"};
const grid={display:"grid",gap:4,gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,110px),1fr))"};
const focus={
    onFocus:(e:React.FocusEvent<HTMLElement>)=>{e.currentTarget.style.outline="2px solid #84e2ff";},
    onBlur:(e:React.FocusEvent<HTMLElement>)=>{e.currentTarget.style.outline="";}
};
function group(section:Section) {
    return <div key={section.title}><div style={heading}>{section.title}</div>
        <div style={{display:"grid",gap:3,gridTemplateColumns:"minmax(0,1fr)"}}>
        {section.rows.map(([label,value,desc])=>
            <details key={label} style={{background:p.card,borderRadius:6,minWidth:0}}>
                <summary {...focus} style={{cursor:"pointer",lineHeight:1.3,listStyle:"none",padding:"5px 8px",
                    display:"flex",flexDirection:"row-reverse",alignItems:"center",justifyContent:"space-between",gap:2}}>
                    <strong style={{fontSize:16,color:p.accent,fontVariantNumeric:"tabular-nums"}}>{value}</strong>
                    <span style={{fontSize:14}}>{label}</span>
                </summary>
                <div style={{...hint,padding:"4px 6px 7px"}}>{desc}</div>
            </details>)}</div></div>;
}
function Settings() {
    const [,refresh]=useState(0);
    const update=()=>refresh(v=>v+1);
    useEffect(()=>{
        const timer=window.setInterval(update,500);
        return ()=>window.clearInterval(timer);
    },[]);
    const [help,explain]=useState("");
    const state=gate?.status()??UNKNOWN;
    const {stage,sample,fresh,lastIssue}=browser?.view()??{stage:"P0",lastIssue:undefined,sample:undefined,fresh:false};
    const live=fresh && state===ACTIVE;
    const lib=desktop?.status();
    const ordinary=["OK","B1","B2","P0","D0"].includes(stage);
    const toggle=(label:string,enabled:boolean,change:(v:boolean)=>void)=>
        <button {...focus} type="button" role="switch" aria-checked={enabled}
            style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:8,
                textAlign:"left",width:"100%",boxSizing:"border-box",padding:"6px 8px",
                borderRadius:8,border:"1px solid #52728b",color:p.text,background:p.card,
                font:"inherit",whiteSpace:"normal",cursor:"pointer"}}
            onClick={()=>{change(!enabled);update();}}>
            <span>{label}</span><strong style={{color:enabled?p.accent:p.muted}}>{enabled?"Вкл":"Выкл"}</strong>
        </button>;
    return <div style={{background:p.base,color:p.text,font:"15px/1.45 'Segoe UI',sans-serif",
        padding:9,borderRadius:12,maxHeight:"min(750px, 94vh)",overflowY:"auto",boxSizing:"border-box",
        minWidth:0,width:"100%",overflowWrap:"anywhere",whiteSpace:"normal"}}>
        <div style={{...hint,letterSpacing:1}}>STORE AKAMAI · 0.3.1</div>
        <div style={{...grid,margin:"4px 0 6px"}}>
            <div><div style={hint}>Плагин</div><b style={{color:state===ACTIVE?"#87efc0":"#ffcf81"}}>{state}</b></div>
            <div><div style={hint}>Страница{ordinary?"":" · "+stage}</div><b style={{color:live?"#87efc0":ordinary?p.muted:"#ffcf81"}}>{stages[stage]}</b></div>
        </div>
        {sample?<div style={{marginBottom:6}}>
            <b>{live?"Сейчас":"Прошлая сводка"} · {sample.section}</b>
            <div style={hint}>Обновлено {age(sample.time)}</div>
        </div>:<p style={hint}>Сводки ещё нет. Откройте поддерживаемый раздел в главном окне Steam.</p>}
        <div style={{display:"grid",gap:7}}>
            {toggle("Ручная пауза",gate?.manual??false,value=>{if(gate){gate.manual=value;gate.report();}})}
            {toggle("Автопоказ на 5 секунд",showStats,value=>{showStats=value;})}
        </div>
        <div style={{...hint,color:"#ffe0a1",fontWeight:600,marginTop:8}}>{hintText}</div>
        {lastIssue && lastIssue!==stage && !["C3","D0"].includes(lastIssue) &&
            <div style={hint}>Последняя проверка · {lastIssue} · {stages[lastIssue]}</div>}
        {sample && <div>
            {groups(sample.counts,sample.section).map(section=>{
                if(!section.lead)return group(section);
                const active=section.rows.find(([label])=>help===label);
                return <div key="state">
                    <div style={heading}>{live?section.title:section.title.replace("сейчас","при последнем ответе")}</div>
                    <div style={{display:"grid",gridTemplateColumns:"repeat(3,minmax(0,1fr))",gap:3}}>
                        {section.rows.map(([label,value])=>
                            <button key={label} {...focus} type="button" aria-expanded={help===label}
                                onClick={()=>explain(help===label?"":label)}
                                style={{font:"inherit",textAlign:"center",whiteSpace:"normal",border:0,cursor:"pointer",
                                    background:p.card,borderRadius:6,color:p.text,minWidth:0,padding:"6px 1px"}}>
                                <strong style={{color:p.accent,fontSize:22,display:"block",fontVariantNumeric:"tabular-nums"}}>{value}</strong>
                                <span style={{fontSize:12}}>{label}</span>
                            </button>)}
                    </div>
                    {active && <div style={{...hint,marginTop:5}}>{active[2]}</div>}
                </div>;
            })}
            {sample.akamai && <div style={{color:p.accent,fontSize:14,marginTop:6}}>{akamaiNote}</div>}
            <div style={{...hint,marginTop:6}}>{scopeNote}</div>
        </div>}
        <div style={heading}>Библиотека</div>
        <div style={hint}>{lib?.lastSeen!==undefined?"Распознана · "+age(lib.lastSeen):lib?.lastState??"Нет подтверждения"}</div>
        {lib && lib.lastSeen!==undefined && group(covers(lib.total,lib.restored))}
        <div style={{...hint,marginTop:8}}>На странице · Ctrl+Shift+K или Alt+Shift+K</div>
    </div>;
}

export default definePlugin(()=>{
    const panel=()=>({title:"Store Akamai",icon:<span>A</span>,content:<Settings/>,onDismount:dispose!});
    if(gate && dispose) return panel();
    const monitor=gate=new Gate();
    const local=desktop=library(()=>monitor.allowed());
    const page=browser=connection(()=>monitor.allowed(),()=>showStats);
    monitor.onPause=()=>{page.pause();try{local.stop();}catch{/* destroyed popup */}};
    const timer=window.setInterval(()=>{void monitor.sample().then(()=>{
        if(monitor.allowed()){local.tick();void page.tick();}
    });},500);
    void monitor.sample();
    const invalidate=()=>monitor.invalidate();
    window.addEventListener("pagehide",invalidate);
    window.addEventListener("pageshow",invalidate);
    dispose=()=>{
        clearInterval(timer);
        page.stop();monitor.stop();
        if(gate===monitor){gate=undefined;desktop=undefined;browser=undefined;showStats=false;}
        window.removeEventListener("pagehide",invalidate);
        window.removeEventListener("pageshow",invalidate);
    };
    return panel();
});
