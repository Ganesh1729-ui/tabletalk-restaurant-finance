import { useState, type ReactNode } from "react";
import { ArrowUpRight, Banknote, Bookmark, ChartNoAxesCombined, ChevronDown, ChevronRight, CircleHelp, FileSpreadsheet, History, Landmark, Lightbulb, Menu, MessageSquare, PanelLeft, Plus, RefreshCw, Search, Send, Settings, Store, Trash2, Upload, Users, Wallet, X } from "lucide-react";
import {workbookQuestions} from "./suggestions";
export type Meta = {
  generic?: boolean;
  tables?: { name: string; rows: number; columns: Record<string, string> }[];
  company: string;
  filename: string;
  hash: string;
  asOf: string;
  loadedAt: string;
  counts: Record<string, number>;
  outlets: { name: string; code: string }[];
  sheets: { name: string; rows: number }[];
  checks: {
    label: string;
    passed: boolean;
    actual: number;
    expected: number;
  }[];
  issues: {
    code: string;
    title: string;
    detail: string;
    count: number;
    severity: string;
  }[];
  capabilities: {
    voice: boolean;
    aiPlanner: boolean;
    telegram: boolean;
    telegramUsername: string | null;
  };
  ai?: {
    configured: { provider: string; model: string; status: string }[];
    lastUsed: string | null;
  };
};
export type Conversation = { id: string; title: string; updated: string };

export function Brand({small = false}: {small?: boolean}) {
  return <span className={small ? "brand small" : "brand"}>
    <img aria-hidden alt="" src="/favicon.svg" width={small ? 29 : 36} height={small ? 29 : 36} />
    {!small && "TableTalk"}
  </span>
}
type Page = "chat" | "sources" | "saved";
type Action = () => void;
interface SidebarProps {
  menu: boolean;
  collapse: Action;
  close: Action;
  changing: boolean;
  view: Page;
  navigate: (view:Page) => void;
  newChat: Action;
  selected: string | null;
  conversations: Conversation[];
  openChat: (conversation: Conversation) => void;
  remove: (conversation: Conversation) => void;
  channels: Action;
  settings: Action;
  workbook: Action;
  meta: Meta | null;
}
export function Sidebar({menu, collapse, close, changing, view, navigate, newChat, selected, conversations, openChat, remove, channels, settings, workbook, meta}: SidebarProps) {
  const [search,setSearch] = useState<string|null>(null);
  const matches = conversations.filter(c=>!search || c.title.toLowerCase().includes(search.trim().toLowerCase()));
  const [removeId,setRemoveId] = useState<string|null>(null);
  return <>
    <aside aria-label="Workspace" className={menu ? "sidebar open" : "sidebar"} onKeyDown={e=>{ if(e.key==="Escape"){setSearch(null);setRemoveId(null);} }}>
      <div className="sidebar-top">
        <button className="brand-button" onClick={()=>navigate('chat')} aria-label="Ask TableTalk"><Brand/></button>
        <button className="icon-btn collapse" onClick={collapse} title="Collapse sidebar" aria-label="Collapse sidebar"><PanelLeft size={18}/></button>
        <button className="icon-btn mobile-nav" onClick={close} aria-label="Close navigation"><X size={20}/></button>
      </div>
      <button className="new-chat" onClick={newChat} disabled={changing}>
        <Plus size={19}/> New conversation <kbd>{/Mac/.test(navigator.platform) ? "⌘ K" : "Ctrl K"}</kbd>
      </button>
      <nav aria-label="Workspace navigation">
        <button className={view==="saved" ? "selected":""} onClick={()=>navigate("saved")}><Bookmark size={18}/> Saved answers</button>
        <button className={view==="sources" ? "selected":""} onClick={()=>navigate("sources")}><FileSpreadsheet size={18}/> Data sources</button>
      </nav>
      <div className="recent-head">
        {search===null ? <>
          <h2>Recent chats</h2>
          <button className="icon-btn" title="Search chats" aria-label="Search chats" onClick={()=>setSearch("")}><Search size={16}/></button>
        </> : <div className="find-chat">
          <Search size={16}/>
          <input autoFocus aria-label="Search chats" placeholder="Search chats…" value={search} onChange={e=>setSearch(e.target.value)}/>
          <button className="icon-btn" aria-label="Close search" onClick={()=>setSearch(null)}><X size={15}/></button>
        </div>}
      </div>
      <div className="recent-list">
        {matches.length ? matches.map(c=>
          <div key={c.id} className={selected===c.id && view==="chat"?"recent-row current":"recent-row"}>
            {c.id===removeId ? <div className="confirm-remove"><span>Delete chat?</span><button onClick={()=>setRemoveId(null)}>Cancel</button><button onClick={()=>{remove(c);setRemoveId(null)}} disabled={changing}>Delete</button></div>:<>
              <button title={c.title} disabled={changing} onClick={()=>openChat(c)}>
                <MessageSquare size={15}/><span>{c.title}</span>
              </button>
              <button className="icon-btn delete-chat" disabled={changing} aria-label={"Delete "+c.title} title="Delete conversation" onClick={()=>setRemoveId(c.id)}><Trash2 size={14}/></button>
            </>}
          </div>
        ) : <div className="recent-empty">{search?"No matching chats":"Your chats will appear here."}</div>}
      </div>
      <div className="sidebar-bottom">
        <button className="workbook-panel" onClick={workbook} title={meta?.filename}>
          <span className="workbook-state"><span className={meta?"status-dot":"status-dot offline"}/>{meta?"Workbook connected":"Workbook offline"}</span>
          <span className="workbook-line"><FileSpreadsheet size={16}/><span>{meta?.generic ? meta.filename : "Restaurant finance"}</span><ChevronRight size={14}/></span>
          <span className="workbook-dates">{meta ? (meta.generic ? meta.sheets.length+" sheets · "+meta.asOf : "Sep – Nov 2026 · "+meta.outlets.length+" outlets") : "Check your data source"}</span>
        </button>
        <button onClick={channels}><Send size={17}/>Telegram <ArrowUpRight className="nav-end" size={15}/></button>
        <button onClick={settings} title="Workspace settings" aria-label="Workspace settings"><Settings size={18}/>Settings</button>
      </div>
    </aside>
    {menu&&<div className="sidebar-backdrop" onClick={close}/>}
  </>
}

export function Header({meta,view,expand,menu,workbook,help,upload,changing}:{
  meta:Meta|null;view:Page;expand:Action;menu:Action;workbook:Action;help:Action;upload:Action;changing:boolean;
}) {
  return <header className="topbar">
    <div className="header-start">
      <button className="icon-btn mobile-nav" onClick={menu} aria-label="Open navigation"><Menu size={21}/></button>
      <button className="icon-btn expand" onClick={expand} title="Show sidebar" aria-label="Show sidebar"><PanelLeft size={18}/></button>
      <button className="workspace-switch" onClick={workbook} title="Manage workbook">
        <Store size={18}/><span>{meta?.generic ? meta.filename : meta?.company || "TableTalk"}</span><ChevronDown size={15}/>
      </button>
      {view!=="chat" && <span className="view-crumb"><ChevronRight size={15}/>{view==="saved" ? "Saved answers" : "Data sources"}</span>}
    </div>
    <div className="header-actions">
      <button className="upload-header" onClick={upload} disabled={changing}><Upload size={16}/>Upload Excel</button>
      <button className="icon-btn" onClick={help} aria-label="Help" title="How TableTalk works"><CircleHelp size={20}/></button>
    </div>
  </header>
}

const questions = [
  {title:"How are my finances looking?", icon:ChartNoAxesCombined, tone:"mint", prompt:"Tell me about my finances."},
  {title:"How can I attract more customers?", icon:Users, tone:"purple"},
  {title:"Who do we owe, and how much?", icon:Wallet, tone:"orange",prompt:"Which vendors haven’t we paid, and how much do we owe them?"},
  {title:"Which outlet did best last month?", icon:Store, tone:"blue"},
  {title:"Did Zomato pay us in full?", icon:Wallet, tone:"orange",prompt:"How much did Zomato pay us in October, and does it match our sales?"},
  {title:"Can we clear our overdue bills?", icon:Banknote, tone:"mint",prompt:"Which vendors are overdue, and what happens to cash if we pay them all this week?"},
  {title:"What is cash flow?", icon:Lightbulb, tone:"blue"},
  {title:"Suggest a new lunch promotion", icon:Users, tone:"purple"},
  {title:"Show my latest bank balance", icon:Landmark, tone:"blue",prompt:"Show bank balance"},
  {title:"How can I reduce food waste?", icon:Lightbulb, tone:"orange"},
  {title:"Compare October sales by outlet", icon:ChartNoAxesCombined, tone:"purple"},
  {title:"Explain profit vs. revenue", icon:Banknote, tone:"mint"},
]
export function Welcome({meta,ask,children,reset,disabled}:{
  meta:Meta|null;ask:(q:string)=>void;children:ReactNode;reset:Action;disabled:boolean
}) {
  const [page,setPage]=useState(0);
  const prompts = meta?.generic && page===0 ?
    workbookQuestions(meta).map((q,i)=>({
      title:q.title, prompt:q.prompt, detail:q.description,
      icon:q.kind==="sales"?ChartNoAxesCombined:q.kind==="invoices"?Banknote:FileSpreadsheet,
      tone:["mint","purple","orange","blue"][i],
    })):meta?.generic ? [questions[0],questions[1],questions[6],questions[7]] : questions.slice(page*4,page*4+4);
  return <div className="welcome-content">
    <section className="hero">
      <img src="/restaurant.svg" alt="" className="restaurant-art" width="350" height="158"/>
      <h1>How can I help <em>today?</em></h1>
      <p>{meta?.generic ? "Ask about your workbook, get advice, or just chat." : "Explore your finances, find ways to grow, or just chat."}</p>
    </section>
    {children}
    {meta?.generic && <div className="uploaded-notice">
      <span><FileSpreadsheet size={15}/>{meta.filename}</span>
      <button className="text-button" onClick={reset} disabled={disabled}>Use original restaurant data</button>
    </div>}
    <section className="suggestions" aria-label="Suggested questions">
      <div className="section-heading">
        <h2>Suggested questions</h2>
        <button onClick={()=>setPage((page+1)%(meta?.generic ? 2 : 3))}><RefreshCw size={14}/>More ideas</button>
      </div>
      <div className="question-grid">
        {prompts.map(q=><button className="question-card" key={q.title} onClick={()=>ask(q.prompt||q.title)} disabled={!meta||disabled}>
          <span className="card-top"><span className={"question-icon "+q.tone}><q.icon size={19}/></span><ArrowUpRight size={16}/></span>
          <span>{q.title}</span>
          {"detail" in q && <small>{String(q.detail)}</small>}
        </button>)}
      </div>
    </section>
  </div>
}
