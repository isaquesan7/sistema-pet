import {useEffect,useRef} from "react";
import { X } from "lucide-react";

// Shared stack: keyboard focus stays with the top dialog, including nested
// dialogs. CSS locks page scrolling for as long as any dialog is mounted.
const openDialogs=[];
function focusable(card){
 return [...card.querySelectorAll('button:not([disabled]),[href],input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')].filter(el=>el.tabIndex>=0&&el.getClientRects().length>0&&!el.closest("[inert]"));
}
export default function Modal({ open, title, subtitle, children, onClose, footer, size = "md", drawer = false, icon: Icon }) {
 const cardRef=useRef(null);
 useEffect(()=>{
  if(!open||!cardRef.current)return;
  const card=cardRef.current,previous=document.activeElement;
  openDialogs.push(card);
  const top=()=>openDialogs.at(-1)===card;
  if(!card.contains(document.activeElement))card.focus({preventScroll:true});
  function onKey(event){
   if(!top()||event.key!=="Tab")return;
   const items=focusable(card),first=items[0],last=items.at(-1),active=document.activeElement;
   if(!first){event.preventDefault();card.focus({preventScroll:true});return;}
   if(!card.contains(active)||active===card||(event.shiftKey&&active===first)||(!event.shiftKey&&active===last)){
    event.preventDefault();(event.shiftKey?last:first).focus({preventScroll:true});
   }
  }
  function onFocus(event){if(top()&&!card.contains(event.target))card.focus({preventScroll:true});}
  document.addEventListener("keydown",onKey,true);
  document.addEventListener("focusin",onFocus,true);
  return ()=>{
   const wasTop=top(),index=openDialogs.indexOf(card);
   if(index>=0)openDialogs.splice(index,1);
   document.removeEventListener("keydown",onKey,true);
   document.removeEventListener("focusin",onFocus,true);
   if(wasTop&&previous?.isConnected&&(!openDialogs.length||openDialogs.at(-1).contains(previous)))previous.focus?.({preventScroll:true});
  };
 },[open]);
 if (!open) return null;

 return (
  <div className="modal-layer" role="presentation" onMouseDown={(event) => {
    if (event.target === event.currentTarget) onClose?.();
  }}>
    <section ref={cardRef} tabIndex={-1} className={`modal-card modal-card--${size} ${drawer ? "pv-drawer" : ""}`} role="dialog" aria-modal="true" aria-label={title}>
      <header className="modal-card__header">
        {Icon?<div className="pv-care-modal-heading"><span className="pv-care-modal-icon"><Icon size={24}/></span><div><h2>{title}</h2>{subtitle ? <p>{subtitle}</p> : null}</div></div>:<div><h2>{title}</h2>{subtitle ? <p>{subtitle}</p> : null}</div>}
        <button type="button" className="icon-button" onClick={onClose} aria-label="Fechar"><X size={19}/></button>
      </header>
      <div className="modal-card__body">{children}</div>
      {footer ? <footer className="modal-card__footer">{footer}</footer> : null}
    </section>
  </div>
 );
}

