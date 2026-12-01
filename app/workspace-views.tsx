"use client";
import { useEffect, useId, useRef, useState } from "react";

/** One task on screen; URL anchors still open the correct panel from search and shortcuts. */
export function WorkspaceViews({ panels, initial = "vat" }: { panels: { id: string; label: string; content: React.ReactNode }[]; initial?: string }) {
  const id=useId();
  const [active,setActive]=useState(initial);
  const buttons=useRef<(HTMLButtonElement|null)[]>([]);
  const selectPanel=(panel:string)=>{
    setActive(panel);
    const hash=panel==='receipts'?'year-end':panel==='checks'?'tax-health':panel==='records'?'mydata-records':'tax-forecast';
    window.history.replaceState(null,'',`#${hash}`);
  };
  useEffect(()=>{
    const reveal=()=>{
      const hash=window.location.hash.slice(1);
      if(!hash)return;
      const panel=hash==='year-end'?'receipts':hash==='tax-health'?'checks':(hash==='vat-workspace'||hash==='tax-forecast')?'vat':hash==='mydata-records'||hash.startsWith('document-')?'records':null;
      if(panel){setActive(panel);requestAnimationFrame(()=>{const target=document.getElementById(hash);let parent=target?.parentElement;while(parent){if(parent instanceof HTMLDetailsElement)parent.open=true;parent=parent.parentElement;}target?.scrollIntoView({block:'start',behavior:'instant'});});}
    };
    reveal();window.addEventListener('hashchange',reveal);return()=>window.removeEventListener('hashchange',reveal);
  },[]);
  return <div className="task-workspace">
    <div className="workspace-tabs" role="tablist" aria-label="Tax tasks">{panels.map((panel,index)=><button key={panel.id} ref={(element)=>{buttons.current[index]=element;}} id={`${id}-${panel.id}-tab`} type="button" role="tab" aria-selected={active===panel.id} aria-controls={`${id}-${panel.id}-panel`} tabIndex={active===panel.id?0:-1} onClick={()=>selectPanel(panel.id)} onKeyDown={(event)=>{
      let next=index;if(event.key==='ArrowRight')next=(index+1)%panels.length;else if(event.key==='ArrowLeft')next=(index+panels.length-1)%panels.length;else if(event.key==='Home')next=0;else if(event.key==='End')next=panels.length-1;else return;
      event.preventDefault();selectPanel(panels[next].id);buttons.current[next]?.focus();
    }}>{panel.label}</button>)}</div>
    {panels.map((panel)=><div key={panel.id} role="tabpanel" id={`${id}-${panel.id}-panel`} aria-labelledby={`${id}-${panel.id}-tab`} hidden={active!==panel.id}>{panel.content}</div>)}
  </div>;
}
