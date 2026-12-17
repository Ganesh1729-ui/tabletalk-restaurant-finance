import { useEffect, useRef, useState } from "react";
import { ArrowUp, ArrowUpRight, ArrowRight, AudioLines, Bookmark, Check, ChevronDown, FileSpreadsheet, LoaderCircle, Mic, Paperclip, Plus, Send, Settings2, Sparkles, Square, Store, X } from "lucide-react";
import { setWorkspace, loadWorkspace, currentWorkspace } from "./workspace";
import { api, download } from "./api";
import type { Answer } from "../server/types";
import { remember, localConversations, localHistory, forget } from "./history";
import { Brand, Sidebar, Header, Welcome, type Meta, type Conversation } from "./WorkspaceUI";
import { AnswerCard, Sources, Evidence } from "./Views";

function App() {
  const [meta, setMeta] = useState<Meta | null>(null),
    [error, setError] = useState(""),
    [toast, setToast] = useState(""),
    [view, setView] = useState<"chat" | "sources" | "saved">("chat"),
    [menu, setMenu] = useState(false),
    [convos, setConvos] = useState<Conversation[]>([]),
    [answers, setAnswers] = useState<Answer[]>([]),
    [conversation, setConversation] = useState<string | null>(null),
    [loading, setLoading] = useState(false),
    [pending, setPending] = useState(""),
    [question, setQuestion] = useState(""),
    [collapsed, setCollapsed] = useState(false),
    [outlet, setOutlet] = useState(""),
    [outletMenu, setOutletMenu] = useState(false),
    [modal, setModal] = useState<"channels" | "settings" | "help" | "workbook" | null>(null),
    [evidence, setEvidence] = useState<Answer | null>(null),
    [saved, setSaved] = useState<string[]>(() =>
      JSON.parse(localStorage.getItem("tabletalk-saved") || "[]"),
    ),
    [savedAnswers, setSavedAnswers] = useState<Answer[]>([]),
    [recording, setRecording] = useState(false),
    [transcribing, setTranscribing] = useState(false),
    [key, setKey] = useState(localStorage.getItem("tabletalk-key") || "");
  const thread = useRef<HTMLDivElement>(null),
    activeRequest = useRef<AbortController | null>(null),
    input = useRef<HTMLTextAreaElement>(null),
    file = useRef<HTMLInputElement>(null),
    excelFile = useRef<HTMLInputElement>(null),
    recorder = useRef<MediaRecorder | null>(null),
    chunks = useRef<Blob[]>([]),
    sourceGeneration = useRef(0);
  const changing = loading || transcribing || recording;
  const refresh = () => {
    const generation = sourceGeneration.current;
    api<Meta>("/api/meta")
      .then((m) => {
        if (generation === sourceGeneration.current) setMeta(m);
      })
      .catch((e) => setError(e.message));
    api<Conversation[]>("/api/conversations")
      .then(
        (remote) =>
          generation === sourceGeneration.current &&
          setConvos(
            [
              ...new Map(
                [...remote, ...localConversations()].map((c) => [c.id, c]),
              ).values(),
            ].sort((a, b) => b.updated.localeCompare(a.updated)),
          ),
      )
      .catch(() => setConvos(localConversations()));
  };
  useEffect(() => {
    void loadWorkspace().then(refresh);
  }, []);
  useEffect(() => {
    if (toast) {
      const t = setTimeout(() => setToast(""), 3500);
      return () => clearTimeout(t);
    }
  }, [toast]);
  useEffect(() => {
    if (view !== "chat") return;
    const last = thread.current?.lastElementChild;
    if (last) last.scrollIntoView({block:"start"});
    else window.scrollTo(0,0);
  }, [answers, pending, view]);
  useEffect(()=>{
    if(!input.current) return;
    input.current.style.height = "auto";
    input.current.style.height = input.current.scrollHeight + "px";
  },[question,view,loading]);
  const navigate = (next:typeof view) => {
    setView(next);
    setMenu(false);
    setModal(null);
    setOutletMenu(false);
    window.scrollTo(0,0);
  };
  const newChat = () => {
    if (changing) return;
    setAnswers([]);
    setConversation(null);
    setQuestion("");
    setOutlet("");
    navigate("chat");
    setError("");
    setToast("");
    requestAnimationFrame(() => input.current?.focus({preventScroll:true}));
  };
  useEffect(() => {
    const fn = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setModal(null);
        setEvidence(null);
        setMenu(false);
        setOutletMenu(false);
      }
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        if (!modal && !evidence) newChat();
      }
    };
    window.addEventListener("keydown", fn);
    return () => window.removeEventListener("keydown", fn);
  }, [changing,modal,evidence]);
  useEffect(() => {
    if (view !== "saved") return;
    let current = true;
    const local = convos.flatMap(c => localHistory(c.id)).filter(a => saved.includes(a.id));
    setSavedAnswers(local);
    if (local.length < saved.length && !meta?.generic) {
      api<Answer[]>("/api/saved", {method:"POST",body:JSON.stringify({ids:saved.slice(-100)})})
        .then(remote => {
          if (current) setSavedAnswers([...new Map([...remote,...local].map(a=>[a.id,a])).values()].sort((a,b)=>b.createdAt.localeCompare(a.createdAt)));
        }).catch(e=>{if(current)setError(e.message)});
    }
    return ()=>{current=false};
  }, [view, saved, convos, meta]);
  const removeChat = async (c:Conversation) => {
    if(changing) return;
    try {
      await api("/api/conversations/"+encodeURIComponent(c.id), {method:"DELETE"});
      forget(c.id);
      setConvos(list=>list.filter(row=>row.id!==c.id));
      if(conversation===c.id) newChat();
      setToast("Conversation deleted");
    }catch(e){ setError((e as Error).message) }
  };
  const openChat = async (c: Conversation) => {
    if (changing) return;
    setLoading(true);
    try {
      setAnswers(
        localHistory(c.id).length
          ? localHistory(c.id)
          : await api<Answer[]>(`/api/conversations/${c.id}`),
      );
      setConversation(c.id);
      setQuestion("");
      setOutlet("");
      navigate("chat");
      setError("");
    } catch (e) {
      setError((e as Error).message);
    } finally { setLoading(false) }
  };
  const ask = async (text = question, from?:Answer) => {
    if (changing || !text.trim() || !meta) return;
    const message = text.trim();
    const controller = new AbortController();
    activeRequest.current = controller;
    const context = from ? [from] : answers;
    const id = from ? undefined : conversation;
    const receipt = context.slice().reverse().find(a => a.receipt && !a.plan.unsupported && a.sourceHash === meta.hash)?.receipt;
    const turns = context.filter(a => a.sourceHash === meta.hash && (a.kind!=="chat" || a.ai))
      .slice(-6).map(a=>({kind:a.kind,question:a.question.slice(0,2000),summary:a.kind==="chat"?a.summary.slice(0,1800):""}));
    setQuestion("");
    setError("");
    setOutletMenu(false);
    if(from){setAnswers([]); setConversation(null)}
    navigate("chat");
    setPending(message);
    setLoading(true);
    try {
      const r = await api<{ answer: Answer; conversationId: string }>(
        "/api/chat", {
          method: "POST", signal:controller.signal,
          body: JSON.stringify({
            message, conversationId:id || undefined, contextReceipt:receipt, turns,
            outlet:outlet || undefined,
          }),
        },
      );
      remember(r.conversationId, r.answer);
      setAnswers((a) => [...a, r.answer]);
      setConversation(r.conversationId);
      setConvos(list => [{id:r.conversationId, title:list.find(c=>c.id===r.conversationId)?.title || message.slice(0,85),updated:r.answer.createdAt},...list.filter(c=>c.id!==r.conversationId)]);
    } catch (e) {
      if (!controller.signal.aborted) setError((e as Error).message);
      setQuestion(value=>value||message);
    } finally {
      activeRequest.current=null;
      setLoading(false);
      setPending("");
      requestAnimationFrame(()=>input.current?.focus({preventScroll:true}));
    }
  };
  const changeWorkbook = async (file: File | null) => {
    if (loading || transcribing || recording) return;
    const former = currentWorkspace();
    setModal(null);
    setMenu(false);
    sourceGeneration.current++;
    setLoading(true);
    setError("");
    try {
      if (file) {
        const body = new FormData();
        body.append("workbook", file);
        const r = await api<{
          sourceToken: string;
          hash: string;
          filename: string;
        }>("/api/workspaces/upload", { method: "POST", body });
        await setWorkspace(r);
      } else await setWorkspace(null);
      const next = await api<Meta>("/api/meta");
      setAnswers([]);
      setConversation(null);
      setSavedAnswers([]);
      navigate("chat");
      setOutlet("");
      setQuestion("");
      setPending("");
      setMeta(next);
      setConvos(localConversations());
      if(!file) refresh();
      setToast(
        file
          ? "Workbook imported. Ask a question about its sheets."
          : "Original workbook selected.",
      );
    } catch (e) {
      if (currentWorkspace() !== former) await setWorkspace(former);
      setError((e as Error).message);
    } finally {
      setLoading(false);
      if (excelFile.current) excelFile.current.value = "";
    }
  };
  const toggleSave = (id: string) => {
    const next = saved.includes(id)
      ? saved.filter((v) => v !== id)
      : [...saved, id];
    setSaved(next);
    localStorage.setItem("tabletalk-saved", JSON.stringify(next));
    setToast(
      next.includes(id)
        ? "Answer saved to your collection"
        : "Answer removed from saved",
    );
  };
  const exportAnswer = async (a: Answer) => {
    try {
      await download(`/api/answers/${a.id}/pdf`, `TableTalk-${a.kind}.pdf`);
      setToast("Your answer is ready as a PDF");
    } catch (e) {
      setToast((e as Error).message);
    }
  };
  const audioUpload = async (blob: Blob, name = "question.webm") => {
    setTranscribing(true);
    try {
      const f = new FormData();
      f.append("audio", blob, name);
      const r = await api<{ text: string }>("/api/transcribe", {
        method: "POST",
        body: f,
      });
      setQuestion(r.text);
      input.current?.focus();
      setToast("Voice note transcribed. Review it, then send.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setTranscribing(false);
    }
  };
  const mic = async () => {
    if (recording) {
      recorder.current?.stop();
      setRecording(false);
      return;
    }
    if (!meta?.capabilities.voice) {
      setModal("channels");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      recorder.current = rec;
      chunks.current = [];
      rec.ondataavailable = (e) => {
        if (e.data.size) chunks.current.push(e.data);
      };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        void audioUpload(
          new Blob(chunks.current, { type: rec.mimeType }),
          "question." + (rec.mimeType.includes("mp4") ? "m4a" : "webm"),
        );
      };
      rec.start();
      setRecording(true);
      setTimeout(() => {
        if (rec.state === "recording") {
          rec.stop();
          setRecording(false);
        }
      }, 60000);
    } catch {
      setError(
        "Microphone access is unavailable. You can attach an audio file or type your question.",
      );
    }
  };
  const composer = (hero = false) => (
    <div className={`composer-wrap ${hero ? "hero-composer" : ""}`}>
      <div className={`composer ${recording ? "is-recording" : ""}`}>
        <textarea
          ref={input}
          aria-label="Ask a question"
          placeholder={
            recording
              ? "Listening… tap stop when you’re ready."
              : transcribing ? "Transcribing your voice note…" : hero ? "Ask me anything…" : "Ask a follow-up or start a new topic…"
          }
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void ask();
            }
          }}
          rows={1}
          maxLength={2000}
          disabled={recording || transcribing || !meta}
        />
        <div className="composer-tools">
          <div className="composer-left">
            <button
              disabled={changing}
              className="icon-btn attach"
              title="Attach a voice note"
              aria-label="Attach a voice note"
              onClick={() => {
                if (!meta?.capabilities.voice) setModal("channels");
                else file.current?.click();
              }}
            >
              <Paperclip size={19} />
            </button>
            <span className="tool-divider"/>
            {meta?.generic ? <button className="scope-button file-chip" onClick={()=>setModal("workbook")}><FileSpreadsheet size={15}/><span>{meta.filename}</span><ChevronDown size={13}/></button> :
            <div className="scope-wrap" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setOutletMenu(false)}}>
              <button className="scope-button" disabled={!meta || changing} aria-expanded={outletMenu} onClick={()=>setOutletMenu(!outletMenu)}>
                <Store size={16}/>{outlet || "All "+(meta?.outlets.length||8)+" outlets"}<ChevronDown size={14}/>
              </button>
              {outletMenu && <div className="outlet-menu">
                {["",...meta?.outlets.map(o=>o.name)||[]].map(name=><button key={name} onClick={()=>{setOutlet(name);setOutletMenu(false);input.current?.focus({preventScroll:true})}}>
                  {name||"All "+meta?.outlets.length+" outlets"}
                  {outlet===name && <Check size={14}/>}
                </button>)}
              </div>}
            </div>}
          </div>
          <div className="composer-right">
            {question.length>=1800 && <span className="char-count">{question.length}/2000</span>}
            {transcribing ? (
              <LoaderCircle size={19} className="spin" />
            ) : (
              <button
                disabled={loading}
                className={`icon-btn mic ${recording ? "active" : ""}`}
                title={recording ? "Stop recording" : "Ask with your voice"}
                aria-label={
                  recording ? "Stop recording" : "Ask with your voice"
                }
                onClick={() => void mic()}
              >
                {recording ? <Square size={16} /> : <Mic size={19} />}
              </button>
            )}
            {pending ? <button className="send-btn" aria-label="Stop response" title="Stop response" onClick={()=>activeRequest.current?.abort()}><Square size={15} fill="currentColor"/></button> :
            <button className="send-btn" aria-label="Send question" title="Send question (Enter)" disabled={!question.trim() || changing || !meta} onClick={()=>void ask()}>
              <ArrowUp size={22} strokeWidth={2.3}/>
            </button>}
          </div>
        </div>
      </div>
    </div>
  );
  const workbook = () => { setMenu(false); setModal("workbook") };
  return (
    <div className={collapsed ? "app-shell collapsed" : "app-shell"}>
      <Sidebar key={meta?.hash} menu={menu} collapse={()=>setCollapsed(true)} close={()=>setMenu(false)} changing={changing} view={view}
        navigate={navigate} newChat={newChat} selected={conversation} conversations={convos} openChat={openChat} remove={removeChat}
        channels={()=>{setMenu(false);setModal("channels")}} settings={()=>{setMenu(false);setModal("settings");refresh()}} workbook={workbook} meta={meta}/>
      <div className="main-panel">
        <Header meta={meta} view={view} expand={()=>setCollapsed(false)} menu={()=>setMenu(true)} workbook={workbook} upload={()=>excelFile.current?.click()} help={()=>setModal("help")} changing={changing}/>
        <input ref={excelFile} type="file" accept=".xlsx" hidden aria-label="Upload Excel file"
          onChange={e=>{const f=e.target.files?.[0];if(f) void changeWorkbook(f)}} />
        <main
          className={
            view === "chat"
              ? answers.length || pending
                ? "chat-main"
                : "welcome-main"
              : "utility-main"
          }
        >
          {error && (
            <div className="error-banner" role="alert">
              <span>{error}</span>
              <button onClick={() => setError("")} aria-label="Dismiss error">
                <X size={16} />
              </button>
            </div>
          )}
          {view === "chat" &&
            (!answers.length && !pending ? (
              <Welcome meta={meta} ask={ask} reset={()=>void changeWorkbook(null)} disabled={changing}>
                {composer(true)}
              </Welcome>
            ) : (
              <>
                <div className="chat-thread" ref={thread}>
                  {answers.map((a) => (
                    <div className="exchange" key={a.id}>
                      <div className="user-message">
                        <span className="user-avatar">RP</span>
                        <div>
                          <div className="message-meta">
                            You
                            <span>
                              {new Date(a.createdAt).toLocaleTimeString(
                                "en-IN",
                                { hour: "2-digit", minute: "2-digit" },
                              )}
                            </span>
                          </div>
                          <p>{a.question}</p>
                        </div>
                      </div>
                      <AnswerCard
                        answer={a}
                        saved={saved.includes(a.id)}
                        onSave={() => toggleSave(a.id)}
                        onExport={() => void exportAnswer(a)}
                        onEvidence={() => setEvidence(a)}
                        onFollowUp={(q) =>
                          q === "Show the source rows"
                            ? setEvidence(a)
                            : void ask(q)
                        }
                        disabled={loading}
                        onToast={setToast}
                      />
                    </div>
                  ))}
                  {pending && (
                    <div className="exchange pending">
                      <div className="user-message">
                        <span className="user-avatar">RP</span>
                        <div>
                          <div className="message-meta">You</div>
                          <p>{pending}</p>
                        </div>
                      </div>
                      <div className="thinking" role="status">
                        <Brand small />
                        <span>Thinking</span><span className="dots"><i/><i/><i/></span>
                      </div>
                    </div>
                  )}
                </div>
                <div className="sticky-composer">{composer()}</div>
              </>
            ))}
          {view === "sources" && (
            <Sources
              key={meta?.hash}
              meta={meta}
              onUpload={() => excelFile.current?.click()}
              onReset={() => void changeWorkbook(null)}
              onDownload={() =>
                download(
                  "/api/workbook",
                  meta?.filename || "source.xlsx",
                ).catch((e) => setToast(e.message))
              }
              onAsk={(q) => void ask(q)}
            />
          )}
          {view === "saved" && (
            <div className="saved-view">
              <div className="page-eyebrow">
                <Bookmark size={15} />
                YOUR COLLECTION
              </div>
              <h1>Saved answers</h1>
              <p className="page-description">Answers saved on this device.</p>
              {savedAnswers.length ? (
                savedAnswers.map((a) => (
                  <AnswerCard
                    key={a.id}
                    answer={a}
                    saved
                    onSave={() => toggleSave(a.id)}
                    onExport={() => void exportAnswer(a)}
                    onEvidence={() => setEvidence(a)}
                    onFollowUp={(q) =>
                      q === "Show the source rows"
                        ? setEvidence(a)
                        : void ask(q, a)
                    }
                    disabled={loading}
                    onToast={setToast}
                  />
                ))
              ) : (
                <div className="empty-state">
                  <Bookmark size={30} />
                  <h3>No saved answers yet.</h3>
                  <p>
                    Save any answer using the bookmark icon.
                    <br />
                    It will be right here when you need it.
                  </p>
                  <button className="primary-button" onClick={newChat}>
                    Ask your first question
                    <ArrowRight size={15} />
                  </button>
                </div>
              )}
            </div>
          )}
        </main>
        <footer className="app-footer">
          <span>{meta && !meta.capabilities.aiPlanner ? "AI chat is off. Workbook calculations are available." : "TableTalk can make mistakes. Check important details."}</span>
          <a href="/documentation.md" download="TableTalk-Documentation.md">Documentation</a>
        </footer>
      </div>
      <input
        ref={file}
        type="file"
        accept="audio/*"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void audioUpload(f, f.name);
          e.target.value = "";
        }}
      />
      {toast && (
        <div className="toast" role="status">
          <Check size={16} />
          {toast}
        </div>
      )}
      {evidence && (
        <Evidence
          answer={evidence}
          onClose={() => setEvidence(null)}
          onToast={setToast}
        />
      )}
      {modal && (
        <div className="modal-backdrop" onClick={() => setModal(null)}>
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-label={
              modal === "workbook" ? "Active workbook" : modal === "channels"
                ? "Connect your channels"
                : modal === "settings"
                  ? "Workspace settings"
                  : "About TableTalk"
            }
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="modal-close icon-btn"
              onClick={() => setModal(null)}
              aria-label="Close dialog"
            >
              <X size={20} />
            </button>
            {modal === "workbook" ? <>
              <div className="modal-icon"><FileSpreadsheet size={24}/></div>
              <h2>Active workbook</h2>
              <p>{meta?.filename||currentWorkspace()?.filename||"No workbook loaded"}</p>
              {meta&&<div className="settings-row"><span>{meta.sheets.length} worksheets</span><b>Through {meta.asOf}</b></div>}
              <button className="primary-button full" onClick={()=>{setModal(null);excelFile.current?.click()}} disabled={changing}><Plus size={18}/>Upload Excel</button>
              <div className="workbook-links">
                <small>.xlsx · Up to 2 MB · One table per sheet</small>
                <button onClick={()=>navigate("sources")}>Browse worksheets and checks <ArrowRight size={14}/></button>
                {currentWorkspace() && <button disabled={changing} onClick={()=>void changeWorkbook(null)}>Use original restaurant data</button>}
                <a href="/samples/restaurant-finance-sample.xlsx" download>Download sample Excel</a>
                <a href="/samples/restaurant-year-end-sample.xlsx" download>Download year-end sample</a>
              </div>
            </> : modal === "channels" ? (
              <>
                <div className="modal-icon">
                  <Send size={25} />
                </div>
                <div className="page-eyebrow">CONNECTIONS</div>
                <h2>Telegram and voice</h2>
                <p>
                  Ask in the web app, or connect Telegram to get the same
                  source-backed answers where you already talk.
                </p>
                <div className="channel-option">
                  <span className="telegram-icon">
                    <Send size={23} />
                  </span>
                  <div>
                    <b>Telegram</b>
                    <span>Text questions, voice notes, and PDF replies</span>
                  </div>
                  <span
                    className={`pill ${meta?.capabilities.telegram ? "green" : "neutral"}`}
                  >
                    {meta?.capabilities.telegram
                      ? "Configured"
                      : "Setup needed"}
                  </span>
                </div>
                {meta?.capabilities.telegramUsername ? (
                  <a
                    className="primary-button full"
                    target="_blank"
                    rel="noreferrer"
                    href={`https://t.me/${meta.capabilities.telegramUsername}`}
                  >
                    Open your bot
                    <ArrowUpRight size={15} />
                  </a>
                ) : (
                  <div className="setup-note">
                    <b>Connect your bot</b>
                    <p>
                      Create a bot with Telegram’s @BotFather, add{" "}
                      <code>TELEGRAM_BOT_TOKEN</code> and your allowed chat IDs
                      to <code>.env</code>, then run{" "}
                      <code>npm run telegram</code>. Download Documentation
                      below for the exact steps.
                    </p>
                  </div>
                )}
                <div className="voice-info">
                  <AudioLines size={20} />
                  <div>
                    <b>
                      {meta?.capabilities.voice
                        ? "Voice notes are ready"
                        : "Prefer to talk?"}
                    </b>
                    <p>
                      {meta?.capabilities.voice
                        ? "Use the mic or attach an audio note. You can review the transcript before asking."
                        : "Add a Gemini or Groq API key to enable voice transcription. Text questions work immediately without a key."}
                    </p>
                  </div>
                </div>
              </>
            ) : modal === "settings" ? (
              <>
                <div className="modal-icon">
                  <Settings2 size={24} />
                </div>
                <h2>Your workspace</h2>
                <p>
                  {meta?.generic
                    ? meta.filename
                    : "Namma Oota Kitchens · Bengaluru"}{" "}
                  · INR
                </p>
                <div className="settings-row">
                  <span>Source period</span>
                  <b>{meta?.generic ? "Through "+meta.asOf : "1 Sep – 30 Nov 2026"}</b>
                </div>
                <div className="settings-row">
                  <span>Question engine</span>
                  <b>
                    {meta?.capabilities.aiPlanner
                      ? "AI chat and workbook analysis"
                      : "Workbook calculations only"}
                  </b>
                </div>
                <div className="settings-row">
                  <span>Calculation engine</span>
                  <b>Deterministic · integer paise</b>
                </div>
                {meta?.ai?.configured.map((p) => (
                  <div className="settings-row" key={p.provider}>
                    <span>
                      {p.provider === "gemini"
                        ? "Gemini"
                        : p.provider === "groq"
                          ? "Groq"
                          : "OpenRouter"}
                    </span>
                    <b>
                      {p.model}
                      <small className="provider-status">
                        {p.status === "ok"
                          ? "Verified connection"
                          : p.status === "ready"
                            ? "Configured"
                            : p.status.replaceAll("_"," ")}
                      </small>
                    </b>
                  </div>
                ))}
                <label className="key-label">
                  Workspace access key
                  <input
                    type="password"
                    value={key}
                    onChange={(e) => setKey(e.target.value)}
                    placeholder="Only needed if configured on the server"
                  />
                </label>
                <button
                  className="primary-button full"
                  onClick={() => {
                    localStorage.setItem("tabletalk-key", key);
                    setError("");
                    refresh();
                    setModal(null);
                    setToast("Workspace settings saved");
                  }}
                >
                  Save settings
                  <Check size={15} />
                </button>
              </>
            ) : (
              <>
                <div className="modal-icon">
                  <Sparkles size={24} />
                </div>
                <h2>Using TableTalk</h2>
                <p>
                  Ask anything from a quick hello to a question about growing your restaurant. AI replies show the model that wrote them. Workbook reports use calculations you can check.
                </p>
                <div className="help-step">
                  <span>01</span>
                  <div>
                    <b>Ask naturally</b>
                    <p>
                      Try “What is cash flow?” for an explanation or “Tell me about my finances” for a review of the active workbook.
                    </p>
                  </div>
                </div>
                <div className="help-step">
                  <span>02</span>
                  <div>
                    <b>Keep the conversation going</b>
                    <p>
                      “What about Swiggy?” or “And the previous month?”
                      remembers the last question’s scope.
                    </p>
                  </div>
                </div>
                <div className="help-step">
                  <span>03</span>
                  <div>
                    <b>See where it came from</b>
                    <p>
                      For workbook figures, open the source rows or download the report. AI suggestions are separate from calculated results.
                    </p>
                  </div>
                </div>
                <p className="privacy-note">AI providers may receive your question, relevant chat context and workbook details needed for analysis. Avoid sharing sensitive information.</p>
                <button
                  className="primary-button full"
                  onClick={() => {
                    setModal(null);
                    newChat();
                  }}
                >
                  Start a question
                  <ArrowRight size={15} />
                </button>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

export default App;
