import { useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  ArrowUpRight,
  ArrowRight,
  AudioLines,
  Banknote,
  Bookmark,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Copy,
  Download,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  History,
  Link2,
  LoaderCircle,
  Menu,
  MessageCircle,
  Mic,
  MoreHorizontal,
  Plus,
  Search,
  Send,
  Settings2,
  ShieldCheck,
  Sparkles,
  Square,
  Table2,
  Trash2,
  TrendingUp,
  Wallet,
  X,
  Zap,
} from "lucide-react";
import { setWorkspace, loadWorkspace } from "./workspace";
import { workbookQuestions } from "./suggestions";
import { api, download } from "./api";
import type { Answer, RawRow } from "../server/types";
import { remember, localConversations, localHistory, forget } from "./history";

type Meta = {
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
type Conversation = { id: string; title: string; updated: string };
const questions = [
  {
    category: "Payouts",
    tag: "FOLLOW THE MONEY",
    icon: Wallet,
    tone: "peach",
    title: "Did Zomato pay us what they should have?",
    description: "Reconcile October payouts with your sales.",
    prompt:
      "How much did Zomato pay us in October, and does it match our sales?",
  },
  {
    category: "Vendors & cash",
    tag: "STAY ON TOP OF DUES",
    icon: Banknote,
    tone: "sage",
    title: "Who do we owe, and how much?",
    description: "See unpaid vendors and outstanding balances.",
    prompt: "Which vendors haven’t we paid, and how much do we owe them?",
  },
  {
    category: "Sales & growth",
    tag: "FIND YOUR BRIGHT SPOTS",
    icon: TrendingUp,
    tone: "blue",
    title: "Which outlet did best last month?",
    description: "Compare net sales across all eight outlets.",
    prompt: "Which outlet did best last month?",
  },
  {
    category: "Vendors & cash",
    tag: "PLAN YOUR NEXT MOVE",
    icon: Zap,
    tone: "yellow",
    title: "Can we clear our overdue vendor bills?",
    description: "Understand what that means for bank cash.",
    prompt:
      "Which vendors are overdue, and what happens to cash if we pay them all this week?",
  },
];
const amount = (n: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(n / 100);
const compact = (n: number) =>
  Math.abs(n) >= 10000000 ? `₹${(n / 10000000).toFixed(2)}L` : amount(n);
function Brand({ small = false }: { small?: boolean }) {
  return (
    <div className={`brand ${small ? "small" : ""}`}>
      <span className="brand-mark">
        <i />
        <i />
        <i />
        <b />
      </span>
      {!small && (
        <span>
          tabletalk<span className="brand-dot">.</span>
        </span>
      )}
    </div>
  );
}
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
    [category, setCategory] = useState("All questions"),
    [outlet, setOutlet] = useState("All 8 outlets"),
    [outletMenu, setOutletMenu] = useState(false),
    [modal, setModal] = useState<"channels" | "settings" | "help" | null>(null),
    [evidence, setEvidence] = useState<Answer | null>(null),
    [saved, setSaved] = useState<string[]>(() =>
      JSON.parse(localStorage.getItem("tabletalk-saved") || "[]"),
    ),
    [savedAnswers, setSavedAnswers] = useState<Answer[]>([]),
    [recording, setRecording] = useState(false),
    [transcribing, setTranscribing] = useState(false),
    [key, setKey] = useState(localStorage.getItem("tabletalk-key") || "");
  const bottom = useRef<HTMLDivElement>(null),
    input = useRef<HTMLTextAreaElement>(null),
    file = useRef<HTMLInputElement>(null),
    excelFile = useRef<HTMLInputElement>(null),
    recorder = useRef<MediaRecorder | null>(null),
    chunks = useRef<Blob[]>([]),
    sourceGeneration = useRef(0);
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
    bottom.current?.scrollIntoView({ behavior: "auto", block: "end" });
  }, [answers, loading]);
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
        setView("chat");
        input.current?.focus();
      }
    };
    window.addEventListener("keydown", fn);
    return () => window.removeEventListener("keydown", fn);
  }, []);
  useEffect(() => {
    if (view === "saved")
      Promise.all(
        convos.map((c) =>
          localHistory(c.id).length
            ? Promise.resolve(localHistory(c.id))
            : api<Answer[]>(`/api/conversations/${c.id}`),
        ),
      )
        .then((h) =>
          setSavedAnswers(h.flat().filter((a) => saved.includes(a.id))),
        )
        .catch((e) => setError(e.message));
  }, [view, saved, convos]);
  const newChat = () => {
    if (loading) return;
    setAnswers([]);
    setConversation(null);
    setQuestion("");
    setView("chat");
    setMenu(false);
    setError("");
    setToast("");
    setTimeout(() => input.current?.focus(), 50);
  };
  const openChat = async (c: Conversation) => {
    if (loading) return;
    try {
      setAnswers(
        localHistory(c.id).length
          ? localHistory(c.id)
          : await api<Answer[]>(`/api/conversations/${c.id}`),
      );
      setConversation(c.id);
      setView("chat");
      setMenu(false);
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const ask = async (text = question) => {
    if (loading || !text.trim()) return;
    const original = text.trim();
    const message =
      outlet === "All 8 outlets" ||
      meta?.outlets.some((o) =>
        original.toLowerCase().includes(o.name.toLowerCase()),
      )
        ? original
        : `${original} For ${outlet}.`;
    setQuestion("");
    setError("");
    setView("chat");
    setPending(original);
    setLoading(true);
    try {
      const r = await api<{ answer: Answer; conversationId: string }>(
        "/api/chat",
        {
          method: "POST",
          body: JSON.stringify({
            message,
            conversationId: conversation || undefined,
            contextReceipt: answers.at(-1)?.receipt,
          }),
        },
      );
      remember(r.conversationId, r.answer);
      setAnswers((a) => [...a, r.answer]);
      setConversation(r.conversationId);
      refresh();
    } catch (e) {
      setError((e as Error).message);
      setQuestion(original);
    } finally {
      setLoading(false);
      setPending("");
    }
  };
  const changeWorkbook = async (file: File | null) => {
    if (loading || transcribing || recording) return;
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
      setAnswers([]);
      setConversation(null);
      setSavedAnswers([]);
      setView("chat");
      setOutlet("All 8 outlets");
      setQuestion("");
      setPending("");
      const next = await api<Meta>("/api/meta");
      setMeta(next);
      setConvos(localConversations());
      setToast(
        file
          ? "Workbook imported. Ask a question about its sheets."
          : "Original workbook selected.",
      );
    } catch (e) {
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
  const filtered = questions.filter(
    (q) => category === "All questions" || q.category === category,
  );
  const composer = (hero = false) => (
    <div className={`composer-wrap ${hero ? "hero-composer" : ""}`}>
      <div className={`composer ${recording ? "is-recording" : ""}`}>
        <textarea
          ref={input}
          aria-label="Ask a question"
          placeholder={
            recording
              ? "Listening… tap stop when you’re ready."
              : "Ask a question about your business…"
          }
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void ask();
            }
          }}
          rows={hero ? 2 : 1}
          maxLength={2000}
          disabled={loading || recording || transcribing}
        />
        <div className="composer-tools">
          <div className="composer-left">
            <button
              className="icon-btn attach"
              title="Attach a voice note"
              aria-label="Attach a voice note"
              onClick={() => {
                if (!meta?.capabilities.voice) setModal("channels");
                else file.current?.click();
              }}
            >
              <Plus size={19} />
            </button>
            <span className="tool-divider" />
            <div className="scope-wrap">
              <button
                className="scope-button"
                onClick={() => !meta?.generic && setOutletMenu(!outletMenu)}
              >
                <span className="outlet-grid">▦</span>
                {meta?.generic ? "All workbook rows" : outlet}
                <ChevronDown size={12} />
              </button>
              {outletMenu && (
                <div className="outlet-menu">
                  <button
                    onClick={() => {
                      setOutlet("All 8 outlets");
                      setOutletMenu(false);
                    }}
                  >
                    All 8 outlets
                    {outlet === "All 8 outlets" && <Check size={14} />}
                  </button>
                  {meta?.outlets.map((o) => (
                    <button
                      key={o.code}
                      onClick={() => {
                        setOutlet(o.name);
                        setOutletMenu(false);
                      }}
                    >
                      {o.name}
                      {outlet === o.name && <Check size={14} />}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <span className="active-workbook" title={meta?.filename}>
              <FileSpreadsheet size={12} />
              {meta?.generic ? meta.filename : "Original restaurant workbook"}
            </span>
            <span className="period-tool">
              {meta?.generic ? meta.asOf : "Sep – Nov 2026"}
            </span>
          </div>
          <div className="composer-right">
            {transcribing ? (
              <LoaderCircle size={19} className="spin" />
            ) : (
              <button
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
            <button
              className="send-btn"
              aria-label="Send question"
              disabled={
                !question.trim() || loading || recording || transcribing
              }
              onClick={() => void ask()}
            >
              {loading ? (
                <LoaderCircle size={18} className="spin" />
              ) : (
                <ArrowUp size={20} />
              )}
            </button>
          </div>
        </div>
      </div>
      <div className="composer-caption">
        <span>
          <ShieldCheck size={12} /> Amounts in INR · Source rows are attached to
          each answer.
        </span>
        <span className="enter-hint">
          Enter <span>↵</span> to ask
        </span>
      </div>
    </div>
  );
  return (
    <div className="app-shell">
      <aside className={`sidebar ${menu ? "open" : ""}`}>
        <div className="sidebar-top">
          <Brand />
          <button
            className="icon-btn mobile-close"
            onClick={() => setMenu(false)}
            aria-label="Close navigation"
          >
            <X size={19} />
          </button>
        </div>
        <button
          className="workspace-switch"
          onClick={() => setModal("settings")}
        >
          <span className="workspace-logo">
            {meta?.generic ? "U" : "N"}
            <span>↗</span>
          </span>
          <span>
            <b>{meta?.company || "Namma Oota Kitchens"}</b>
            <small>Finance workspace</small>
          </span>
          <ChevronDown size={14} />
        </button>
        <button className="new-chat" onClick={newChat} disabled={loading}>
          <Plus size={17} />
          New conversation<span>⌘ K</span>
        </button>
        <div className="nav-label">WORKSPACE</div>
        <nav>
          <button
            className={view === "chat" ? "selected" : ""}
            onClick={() => {
              setView("chat");
              setMenu(false);
            }}
          >
            <MessageCircle size={18} />
            Ask TableTalk
            <span className="nav-live" />
          </button>
          <button
            className={view === "saved" ? "selected" : ""}
            onClick={() => {
              setView("saved");
              setMenu(false);
            }}
          >
            <Bookmark size={18} />
            Saved answers
            {saved.length > 0 && (
              <span className="nav-count">{saved.length}</span>
            )}
          </button>
          <button
            className={view === "sources" ? "selected" : ""}
            onClick={() => {
              setView("sources");
              setMenu(false);
            }}
          >
            <FileSpreadsheet size={18} />
            Data sources<span className="nav-count">1</span>
          </button>
        </nav>
        <div className="recent-head">
          <span className="nav-label">RECENT CONVERSATIONS</span>
          <History size={13} />
        </div>
        <div className="recent-list">
          {convos.length ? (
            convos.slice(0, 6).map((c) => (
              <div
                className={`recent-row ${conversation === c.id ? "current" : ""}`}
                key={c.id}
              >
                <button onClick={() => void openChat(c)} title={c.title}>
                  <MessageCircle size={14} />
                  <span>{c.title}</span>
                </button>
                <button
                  className="delete-chat"
                  title="Delete conversation"
                  aria-label={`Delete ${c.title}`}
                  onClick={async () => {
                    await api(`/api/conversations/${c.id}`, {
                      method: "DELETE",
                    });
                    forget(c.id);
                    if (conversation === c.id) newChat();
                    refresh();
                  }}
                >
                  <Trash2 size={12} />
                </button>
              </div>
            ))
          ) : (
            <div className="recent-empty">
              Your recent conversations will appear here.
            </div>
          )}
        </div>
        <div className="sidebar-bottom">
          <button className="channel-nav" onClick={() => setModal("channels")}>
            <span>
              <Send size={15} />
            </span>
            <div>
              <b>Telegram connection</b>
              <small>Ask right from Telegram</small>
            </div>
            <ArrowUpRight size={15} />
          </button>
          <button
            className="connected-card"
            onClick={() => {
              setView("sources");
              setMenu(false);
            }}
          >
            <span className="connected-heading">
              <span className={`status-dot ${meta ? "" : "offline"}`} />
              {meta ? "Workbook connected" : "Connecting workbook…"}
              <Link2 size={13} />
            </span>
            <span className="connected-file">
              <FileSpreadsheet size={15} />
              {meta?.generic ? meta.filename : "Restaurant finance data"}
            </span>
            <span className="connected-period">
              {meta?.generic
                ? `${meta.sheets.length} sheets · ${meta.asOf}`
                : `Sep – Nov 2026 · ${meta?.outlets.length || 8} outlets`}
            </span>
          </button>
          <div className="profile">
            <span className="avatar">RP</span>
            <span>
              <b>My finance project</b>
              <small>Restaurant assignment</small>
            </span>
            <button
              className="icon-btn"
              title="Workspace settings"
              aria-label="Workspace settings"
              onClick={() => setModal("settings")}
            >
              <Settings2 size={17} />
            </button>
          </div>
        </div>
      </aside>
      {menu && (
        <div className="sidebar-backdrop" onClick={() => setMenu(false)} />
      )}
      <div className="main-panel">
        <header className="topbar">
          <div className="breadcrumb">
            <button
              className="icon-btn mobile-nav"
              onClick={() => setMenu(true)}
              aria-label="Open navigation"
            >
              <Menu size={21} />
            </button>
            <span className="breadcrumb-icon">
              <MessageCircle size={15} />
            </span>
            <span>Workspace</span>
            <ChevronRight size={13} />
            <strong>
              {view === "chat"
                ? "Ask TableTalk"
                : view === "sources"
                  ? "Data sources"
                  : "Saved answers"}
            </strong>
          </div>
          <input
            ref={excelFile}
            type="file"
            accept=".xlsx"
            hidden
            aria-label="Upload Excel file"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void changeWorkbook(f);
            }}
          />
          <div className="header-actions">
            <button
              className="secondary-button upload-header"
              disabled={loading}
              onClick={() => excelFile.current?.click()}
            >
              <FileSpreadsheet size={15} />
              Upload Excel
            </button>
            <span className="data-badge">
              <span className="status-dot" />
              Data through {meta?.asOf || "…"}
            </span>
            <button
              className="icon-btn help-button"
              aria-label="Help"
              title="How TableTalk works"
              onClick={() => setModal("help")}
            >
              <CircleHelp size={18} />
            </button>
          </div>
        </header>
        <main
          className={
            view === "chat"
              ? answers.length || loading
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
            (!answers.length && !loading ? (
              <div className="welcome-content">
                <section className="hero">
                  <div className="hero-copy">
                    <div className="eyebrow">
                      <span>
                        <Sparkles size={13} />
                      </span>
                      RESTAURANT FINANCE
                    </div>
                    <h1>
                      Ask about your
                      <br />
                      <span>restaurant’s numbers.</span>
                    </h1>
                    <p>
                      Payouts, unpaid bills, sales and cash — calculated from
                      your Excel file, with source rows attached.
                    </p>
                  </div>
                  <aside className="workbook-panel">
                    <FileSpreadsheet size={24} />
                    <strong>Active workbook</strong>
                    <span>{meta?.filename || "Loading workbook…"}</span>
                    <p>
                      {meta?.sheets.length || 0} sheets · Through{" "}
                      {meta?.asOf || "…"}
                    </p>
                    <button
                      className="secondary-button"
                      onClick={() => excelFile.current?.click()}
                      disabled={loading}
                    >
                      <Plus size={16} />
                      Upload Excel
                    </button>
                    <a href="/samples/restaurant-year-end-sample.xlsx" download>
                      Download year-end sample
                    </a>
                    <a href="/samples/restaurant-finance-sample.xlsx" download>
                      Download sample Excel
                    </a>
                    {meta?.generic && (
                      <button
                        className="text-button"
                        onClick={() => void changeWorkbook(null)}
                      >
                        Use original restaurant data
                      </button>
                    )}
                    <small>.xlsx · Up to 2 MB · One table per sheet</small>
                  </aside>
                </section>
                {composer(true)}
                <section className="suggestions">
                  <div className="section-heading">
                    <h2>Try a question</h2>
                    <span>
                      Calculated from the active workbook{" "}
                      <ArrowRight size={13} />
                    </span>
                  </div>
                  <div className="category-tabs" hidden={meta?.generic}>
                    {[
                      "All questions",
                      "Sales & growth",
                      "Payouts",
                      "Vendors & cash",
                    ].map((c) => (
                      <button
                        className={category === c ? "active" : ""}
                        onClick={() => setCategory(c)}
                        key={c}
                      >
                        {c}
                      </button>
                    ))}
                  </div>
                  <div className="question-grid">
                    {(meta?.generic
                      ? workbookQuestions(meta).map((q) => ({
                          ...q,
                          category: "All questions",
                          tag: "",
                          icon:
                            q.kind === "sales"
                              ? TrendingUp
                              : q.kind === "invoices"
                                ? Banknote
                                : FileSpreadsheet,
                          tone: q.kind === "sales" ? "blue" : "sage",
                        }))
                      : filtered
                    ).map((q) => (
                      <button
                        className="question-card"
                        key={q.title}
                        onClick={() => void ask(q.prompt)}
                        disabled={!meta}
                      >
                        <div className="question-card-top">
                          <span className={`question-icon ${q.tone}`}>
                            <q.icon size={20} strokeWidth={1.7} />
                          </span>
                          <ArrowUpRight size={18} className="card-arrow" />
                        </div>
                        <h3>{q.title}</h3>
                        <p>{q.description}</p>
                        <span className="question-tag">{q.tag}</span>
                      </button>
                    ))}
                  </div>
                </section>
                <div className="welcome-foot">
                  <span className="tiny-star">✧</span>
                  <p>
                    Answers use the selected workbook.{" "}
                    <span>Open the source rows to check the calculation.</span>
                  </p>
                </div>
              </div>
            ) : (
              <>
                <div className="chat-thread">
                  <div className="thread-heading">
                    <span>
                      <MessageCircle size={15} />
                      Your conversation
                    </span>
                    <button onClick={newChat}>
                      <Plus size={14} />
                      New chat
                    </button>
                  </div>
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
                  {loading && (
                    <div className="exchange pending">
                      <div className="user-message">
                        <span className="user-avatar">RP</span>
                        <div>
                          <div className="message-meta">You</div>
                          <p>{pending}</p>
                        </div>
                      </div>
                      <div className="thinking">
                        <Brand small />
                        <div>
                          <b>
                            Reading the workbook
                            <span className="dots">…</span>
                          </b>
                          <span>
                            Checking source rows and calculating your answer
                          </span>
                        </div>
                        <LoaderCircle size={17} className="spin" />
                      </div>
                    </div>
                  )}
                  <div ref={bottom} />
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
                        : void ask(q)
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
          <span>Student project · Excel source rows included</span>
          <a href="/documentation.md" download="TableTalk-Documentation.md">
            Documentation
          </a>
          <span>
            {meta?.generic ? meta.filename : "Namma Oota Kitchens"}{" "}
            <span>·</span> TableTalk
          </span>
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
              modal === "channels"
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
            {modal === "channels" ? (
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
                  <b>1 Sep – 30 Nov 2026</b>
                </div>
                <div className="settings-row">
                  <span>Question engine</span>
                  <b>
                    {meta?.capabilities.aiPlanner
                      ? "AI-assisted query planning"
                      : "Local query planning"}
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
                            : "Local fallback available"}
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
                  TableTalk reads the supplied Excel workbook and calculates an
                  answer when you ask. Every result has exact source rows,
                  downloadable evidence, and a PDF.
                </p>
                <div className="help-step">
                  <span>01</span>
                  <div>
                    <b>Ask naturally</b>
                    <p>
                      Try sales, payouts, unpaid vendors, cash, catering or
                      purchases. Add a month or an outlet.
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
                      Open the sources under any answer. All amounts are INR.
                      The active workbook is dated {meta?.asOf}.
                    </p>
                  </div>
                </div>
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

function ResultTable({
  columns,
  rows,
}: {
  columns: Answer["columns"];
  rows: Answer["rows"];
}) {
  const [all, setAll] = useState(false);
  return (
    <>
      <div className="answer-table-wrap">
        <table className="answer-table">
          <thead>
            <tr>
              {columns.map((c) => (
                <th key={c.key} className={c.type !== "text" ? "numeric" : ""}>
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {(all ? rows : rows.slice(0, 8)).map((r, i) => (
              <tr key={i}>
                {columns.map((c) => (
                  <td
                    key={c.key}
                    className={c.type !== "text" ? "numeric" : ""}
                  >
                    {r[c.key] === "—"
                      ? "—"
                      : c.type === "money"
                        ? amount(Number(r[c.key]))
                        : c.type === "percent"
                          ? Number(r[c.key]).toFixed(2) + "%"
                          : r[c.key]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > 8 && (
        <button className="show-all" onClick={() => setAll(!all)}>
          {all ? "Show less" : `Show all ${rows.length} rows`}
        </button>
      )}
      {!rows.length && <p>No matching rows.</p>}
    </>
  );
}
function AnswerCard({
  answer: a,
  saved,
  onSave,
  onExport,
  onEvidence,
  onFollowUp,
  disabled,
  onToast,
}: {
  answer: Answer;
  saved: boolean;
  onSave: () => void;
  onExport: () => void;
  onEvidence: () => void;
  onFollowUp: (s: string) => void;
  disabled: boolean;
  onToast: (s: string) => void;
}) {
  const [expanded, setExpanded] = useState(false),
    [method, setMethod] = useState(a.kind === "analysis");
  const [cashBuffer, setCashBuffer] = useState("18000000");
  const visible = expanded ? a.rows : a.rows.slice(0, 8);
  const partial = a.notes.find((n) =>
    /could not be evaluated|excluded; total is based on available/.test(n),
  );
  const copy = async () => {
    try {
      const sections = [
        { title: a.title, columns: a.columns, rows: a.rows },
        ...(a.sections || []),
      ];
      await navigator.clipboard.writeText(
        `${a.question}\n${a.period}\n${a.sourceFilename || ""}\n\n${a.summary}\n\n` +
          sections
            .map(
              (s) =>
                s.title +
                "\n" +
                s.rows
                  .map((r) =>
                    s.columns
                      .map(
                        (c) =>
                          `${c.label}: ${r[c.key] === "—" ? "unavailable" : c.type === "money" ? amount(Number(r[c.key])) : c.type === "percent" ? Number(r[c.key]).toFixed(2) + "%" : r[c.key]}`,
                      )
                      .join(" · "),
                  )
                  .join("\n"),
            )
            .join("\n\n") +
          "\n\n" +
          a.notes.join("\n\n"),
      );

      onToast("Answer copied");
    } catch {
      onToast("Your browser could not copy the answer");
    }
  };
  return (
    <article className="answer-card">
      <div className="answer-heading">
        <div className="assistant-label">
          <Brand small />
          <span>
            TableTalk
            <span className="answer-verified">
              <ShieldCheck size={11} />
              {a.plan.unsupported
                ? "Needs clarification"
                : partial
                  ? "Partial data"
                  : "Source rows available"}
            </span>
          </span>
        </div>
        <div className="answer-actions">
          <button
            className={`icon-btn ${saved ? "is-saved" : ""}`}
            aria-label={saved ? "Unsave answer" : "Save answer"}
            title={saved ? "Unsave answer" : "Save answer"}
            onClick={onSave}
          >
            <Bookmark size={16} fill={saved ? "currentColor" : "none"} />
          </button>
          <button
            className="icon-btn"
            aria-label="Copy answer"
            title="Copy answer"
            onClick={() => void copy()}
          >
            <Copy size={16} />
          </button>
          <button
            className="icon-btn"
            aria-label="Download result CSV"
            title="Download result CSV"
            onClick={() =>
              void download(
                `/api/answers/${a.id}/result.csv`,
                "TableTalk-result.csv",
              )
                .then(() => onToast("Result CSV downloaded"))
                .catch((e) => onToast(e.message))
            }
          >
            <Table2 size={16} />
          </button>
          <button
            className="icon-btn"
            aria-label="Download PDF"
            title="Download PDF"
            onClick={onExport}
          >
            <Download size={16} />
          </button>
        </div>
      </div>
      <div className="answer-period">{a.period}</div>
      <h2>{a.title}</h2>
      <p className="answer-summary">{a.summary}</p>
      {partial && (
        <div className="partial-data" role="note">
          <b>Some values are unavailable</b>
          <p>{partial}</p>
        </div>
      )}
      {a.metrics.length > 0 && (
        <div className="metrics">
          {a.metrics.map((m) => (
            <div className="metric" key={m.label}>
              <span>{m.label}</span>
              <b
                className={
                  m.label === "Unreceived / short" && m.value > 0 ? "amber" : ""
                }
              >
                {m.type === "money"
                  ? amount(m.value)
                  : m.type === "percent"
                    ? `${m.value > 0 ? "+" : ""}${m.value.toFixed(2)}%`
                    : m.value.toLocaleString("en-IN")}
              </b>
              {m.detail && <small>{m.detail}</small>}
            </div>
          ))}
        </div>
      )}
      {a.chart && a.chart.length > 1 && (
        <div className="answer-chart">
          <div className="chart-header">
            <b>Net sales by outlet</b>
            <span>
              <i />
              Selected period
              {a.chart[0].previous !== undefined && (
                <>
                  <i className="previous" />
                  Prior month
                </>
              )}
            </span>
          </div>
          {a.chart.map((bar, i) => {
            const max = Math.max(
              ...a.chart!.flatMap((b) => [b.value, b.previous || 0]),
            );
            return (
              <div className="bar-row" key={bar.label}>
                <span>{bar.label}</span>
                <div className="bar-track">
                  {bar.previous !== undefined && (
                    <div
                      className="bar previous"
                      style={{
                        width: `${max ? (bar.previous / max) * 100 : 0}%`,
                      }}
                    />
                  )}
                  <div
                    className={`bar ${i === 0 ? "first" : ""}`}
                    style={{ width: `${max ? (bar.value / max) * 100 : 0}%` }}
                  />
                </div>
                <b>{compact(bar.value)}</b>
              </div>
            );
          })}
        </div>
      )}
      {a.rows.length > 0 && (
        <>
          <div className="answer-table-wrap">
            <table className="answer-table">
              <thead>
                <tr>
                  {a.columns.map((c) => (
                    <th
                      className={c.type && c.type !== "text" ? "numeric" : ""}
                      key={c.key}
                    >
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visible.map((r, i) => (
                  <tr key={i}>
                    {a.columns.map((c) => (
                      <td
                        key={c.key}
                        className={c.type && c.type !== "text" ? "numeric" : ""}
                      >
                        {r[c.key] === "—"
                          ? "—"
                          : c.type === "money"
                            ? amount(Number(r[c.key]))
                            : c.type === "percent"
                              ? `${Number(r[c.key]) > 0 ? "+" : ""}${Number(r[c.key]).toFixed(2)}%`
                              : r[c.key]}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {a.rows.length > 8 && (
            <button className="show-all" onClick={() => setExpanded(!expanded)}>
              {expanded ? "Show less" : `Show all ${a.rows.length} rows`}
              <ChevronDown size={13} className={expanded ? "rotated" : ""} />
            </button>
          )}
        </>
      )}
      {a.sections?.map((section, i) => (
        <section className="analysis-section" key={i}>
          <h3>{section.title}</h3>
          <ResultTable columns={section.columns} rows={section.rows} />
          <details>
            <summary>Filters and calculation</summary>
            {section.notes.map((n, j) => (
              <p key={j}>{n}</p>
            ))}
          </details>
        </section>
      ))}
      {a.notes.length > 0 && (
        <div className="method-section">
          <button onClick={() => setMethod(!method)}>
            <FileCheck2 size={15} />
            <span>How this was calculated & what to know</span>
            <ChevronDown size={15} className={method ? "rotated" : ""} />
          </button>
          {method && (
            <div className="method-notes">
              {a.notes.map((note, i) => (
                <p key={i}>{note}</p>
              ))}
            </div>
          )}
        </div>
      )}
      {a.sources.length > 0 && (
        <button className="sources-strip" onClick={onEvidence}>
          <span>
            <FileSpreadsheet size={15} />
            <b>
              {a.sources.length} source{" "}
              {a.sources.length === 1 ? "sheet" : "sheets"}
            </b>
            <span>·</span>
            {a.refs.length.toLocaleString("en-IN")} exact rows
          </span>
          <span>
            View sources
            <ArrowUpRight size={14} />
          </span>
        </button>
      )}
      {a.kind === "vendors" && a.metrics.length > 0 && (
        <form
          className="cash-planner"
          onSubmit={(e) => {
            e.preventDefault();
            const value = Number(cashBuffer.replaceAll(",", ""));
            if (Number.isFinite(value) && value >= 0)
              onFollowUp(
                `Plan ${a.plan.overdue ? "overdue " : ""}vendor payments but keep ₹${value} in bank`,
              );
          }}
        >
          <div>
            <Zap size={17} />
            <b>Try a cash-buffer plan</b>
            <span>
              Choose what to keep in bank. I’ll work out which complete bills
              fit.
            </span>
          </div>
          <label>
            Minimum bank balance (₹)
            <input
              aria-label="Minimum bank balance in rupees"
              inputMode="decimal"
              value={cashBuffer}
              onChange={(e) => setCashBuffer(e.target.value)}
              placeholder="e.g. 18000000"
              maxLength={14}
            />
          </label>
          <button
            type="submit"
            className="secondary-button"
            disabled={
              disabled ||
              !cashBuffer.trim() ||
              !Number.isFinite(Number(cashBuffer.replaceAll(",", ""))) ||
              Number(cashBuffer.replaceAll(",", "")) < 0
            }
          >
            Calculate payment plan
            <ArrowRight size={13} />
          </button>
          <small>
            Uses the 30 Nov snapshot. This does not send any payment.
          </small>
        </form>
      )}
      {a.followUps.length > 0 && (
        <div className="follow-ups">
          <span>FOLLOW-UP QUESTIONS</span>
          <div>
            {a.followUps.map((q) => (
              <button disabled={disabled} key={q} onClick={() => onFollowUp(q)}>
                {q}
                <ArrowUpRight size={12} />
              </button>
            ))}
          </div>
        </div>
      )}
    </article>
  );
}

function Sources({
  meta,
  onDownload,
  onUpload,
  onReset,
  onAsk,
}: {
  meta: Meta | null;
  onDownload: () => void;
  onUpload: () => void;
  onReset: () => void;
  onAsk: (s: string) => void;
}) {
  const [tab, setTab] = useState<"overview" | "validation" | "issues">(
      "overview",
    ),
    [selected, setSelected] = useState<string | null>(null),
    [rows, setRows] = useState<RawRow[]>([]),
    [offset, setOffset] = useState(0),
    [query, setQuery] = useState(""),
    [sourceError, setSourceError] = useState("");
  useEffect(() => {
    if (selected)
      api<{ rows: RawRow[] }>(
        `/api/sources/${encodeURIComponent(selected)}?offset=${offset}`,
      )
        .then((r) => {
          setRows(r.rows);
          setSourceError("");
        })
        .catch((e) => setSourceError(e.message));
  }, [selected, offset]);
  if (!meta)
    return (
      <div className="loading-state">
        <LoaderCircle className="spin" />
        Reading your workbook…
      </div>
    );
  return (
    <>
      <div className="page-eyebrow">
        <FileSpreadsheet size={15} />
        EXCEL DATA
      </div>
      <div className="page-title-row">
        <div>
          <h1>Workbook and sources</h1>
          <p className="page-description">
            Browse the sheets and inspect the imported rows.
          </p>
        </div>
        <button className="secondary-button" onClick={onDownload}>
          <Download size={16} />
          Download Excel
        </button>
      </div>
      <div className="workbook-tools">
        <button className="secondary-button" onClick={onUpload}>
          <Plus size={16} />
          Upload Excel
        </button>
        <a href="/samples/restaurant-finance-sample.xlsx" download>
          Download sample
        </a>
        {meta.generic && (
          <button className="text-button" onClick={onReset}>
            Use original data
          </button>
        )}
      </div>
      <section className="source-file-card">
        <span className="excel-large">
          <FileSpreadsheet size={29} />
        </span>
        <div>
          <h3>{meta.filename}</h3>
          <p>
            {meta.sheets.length} worksheets <span>·</span> Through {meta.asOf}{" "}
            <span>·</span> INR
          </p>
          <span className="source-status">
            <CheckCheck size={13} />
            {meta.generic
              ? "Imported from your Excel file"
              : "Original workbook · 36 reconciliation controls"}
          </span>
        </div>
        <span className="pill green">Connected</span>
      </section>
      {meta.generic ? (
        <div className="import-details">
          <b>
            {meta.sheets.reduce((n, s) => n + s.rows, 0)} imported rows across{" "}
            {meta.sheets.length} sheets
          </b>
          <p>
            Headers, values and Excel row numbers are read from this file.
            Import validation does not certify the bookkeeping. Check the source
            rows and filters in each answer.
          </p>
        </div>
      ) : (
        <div className="source-stats">
          <div>
            <b>{meta.counts.sales.toLocaleString("en-IN")}</b>
            <span>sales records</span>
          </div>
          <div>
            <b>{meta.counts.payouts}</b>
            <span>settlements</span>
          </div>
          <div>
            <b>{meta.counts.invoices}</b>
            <span>purchase invoices</span>
          </div>
          <div>
            <b>
              {meta.checks.filter((c) => c.passed).length}/{meta.checks.length}
            </b>
            <span>checks passed</span>
          </div>
        </div>
      )}
      <div className="source-tabs">
        {(["overview", "validation", "issues"] as const).map((t) => (
          <button
            key={t}
            className={t === tab ? "active" : ""}
            onClick={() => setTab(t)}
          >
            {t === "overview"
              ? "Worksheets"
              : t === "validation"
                ? "Validation checks"
                : `Data notes (${meta.issues.length})`}
          </button>
        ))}
      </div>
      {tab === "overview" ? (
        <>
          <div className="source-search">
            <Search size={16} />
            <input
              placeholder="Find a worksheet…"
              aria-label="Find a worksheet"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div className="sheet-list">
            {meta.sheets
              .filter((s) => s.name.toLowerCase().includes(query.toLowerCase()))
              .map((s) => (
                <button
                  key={s.name}
                  onClick={() => {
                    setSelected(s.name);
                    setOffset(0);
                    setRows([]);
                  }}
                >
                  <span>
                    <Table2 size={18} />
                    <b>{s.name}</b>
                  </span>
                  <span>
                    {s.rows.toLocaleString("en-IN")} rows
                    <ChevronRight size={15} />
                  </span>
                </button>
              ))}
          </div>
        </>
      ) : tab === "validation" ? (
        <div className="checks-list">
          <p>
            {meta.generic
              ? "Import checks confirm that tables were read. They do not establish a financial reconciliation for a new workbook."
              : "Independent controls compare raw-row totals with the workbook Summary, plus arithmetic and bank-reference checks."}
          </p>
          {meta.checks.map((c, i) => (
            <div key={i}>
              <span className={`check-circle ${c.passed ? "" : "failed"}`}>
                <Check size={13} />
              </span>
              <span>{c.label}</span>
              <b className={c.passed ? "" : "failed"}>
                {c.passed ? "Passed" : "Review needed"}
              </b>
            </div>
          ))}
        </div>
      ) : (
        <div className="issues-list">
          {meta.issues.map((i) => (
            <div key={i.code}>
              <div>
                <span
                  className={`pill ${i.severity === "warning" ? "amber-bg" : "green"}`}
                >
                  {i.count} rows
                </span>
                <h3>{i.title}</h3>
              </div>
              <p>{i.detail}</p>
            </div>
          ))}
        </div>
      )}
      <div className="source-note">
        <ShieldCheck size={19} />
        <div>
          <b>Original rows, preserved.</b>
          <p>
            Names and dates are normalized in memory. The source Excel stays
            untouched. Monetary calculations use decimal arithmetic and are
            displayed to the nearest paise.
          </p>
          <small>SHA-256 · {meta.hash}</small>
        </div>
      </div>
      <button
        className="text-link"
        onClick={() =>
          onAsk(
            "What data quality issues and reconciliation checks are in the workbook?",
          )
        }
      >
        Ask TableTalk about data quality
        <ArrowUpRight size={14} />
      </button>
      {selected && (
        <div className="modal-backdrop" onClick={() => setSelected(null)}>
          <section
            className="data-modal"
            role="dialog"
            aria-label={`${selected} source rows`}
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="data-modal-head">
              <div>
                <span className="page-eyebrow">ORIGINAL WORKBOOK ROWS</span>
                <h2>{selected}</h2>
              </div>
              <button
                className="icon-btn"
                onClick={() => setSelected(null)}
                aria-label="Close worksheet"
              >
                <X size={20} />
              </button>
            </div>
            {sourceError ? (
              <div className="error-banner">{sourceError}</div>
            ) : (
              <RawTable rows={rows} />
            )}
            <div className="data-pagination">
              <span>
                Showing {offset + 1}–
                {Math.min(
                  offset + 50,
                  meta.sheets.find((s) => s.name === selected)!.rows,
                )}{" "}
                of {meta.sheets.find((s) => s.name === selected)!.rows} records
              </span>
              <div>
                <button
                  disabled={offset === 0}
                  onClick={() => setOffset(Math.max(0, offset - 50))}
                >
                  <ChevronLeft size={16} />
                </button>
                <button
                  disabled={
                    offset + 50 >=
                    meta.sheets.find((s) => s.name === selected)!.rows
                  }
                  onClick={() => setOffset(offset + 50)}
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>
          </section>
        </div>
      )}
    </>
  );
}
function RawTable({ rows }: { rows: RawRow[] }) {
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r.values)))];
  return (
    <div className="raw-table-wrap">
      <table>
        <thead>
          <tr>
            <th>Excel row</th>
            {cols.map((c) => (
              <th key={c}>{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.row}>
              <td>{r.row}</td>
              {cols.map((c) => (
                <td key={c}>
                  {r.values[c] === null ? "—" : String(r.values[c] ?? "—")}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && (
        <div className="loading-state">
          <LoaderCircle className="spin" />
          Reading rows…
        </div>
      )}
    </div>
  );
}
function Evidence({
  answer,
  onClose,
  onToast,
}: {
  answer: Answer;
  onClose: () => void;
  onToast: (s: string) => void;
}) {
  const [data, setData] = useState<{
      hash: string;
      sources: { sheet: string; rows: RawRow[] }[];
    } | null>(null),
    [selected, setSelected] = useState(answer.sources[0]?.sheet),
    [limit, setLimit] = useState(50),
    [error, setError] = useState("");
  useEffect(() => {
    api(`/api/answers/${answer.id}/evidence`)
      .then(setData)
      .catch((e) => setError(e.message));
  }, [answer.id]);
  const source = data?.sources.find((s) => s.sheet === selected);
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <section
        className="data-modal evidence-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Answer sources"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="data-modal-head">
          <div>
            <span className="page-eyebrow">
              <ShieldCheck size={13} />
              EXCEL EVIDENCE
            </span>
            <h2>Source rows</h2>
            <p>
              {answer.refs.length} exact source rows · original Excel row
              numbers
            </p>
          </div>
          <button
            className="icon-btn"
            onClick={onClose}
            aria-label="Close sources"
          >
            <X size={20} />
          </button>
        </div>
        <div className="evidence-tabs">
          {answer.sources.map((s) => (
            <button
              className={selected === s.sheet ? "active" : ""}
              key={s.sheet}
              onClick={() => {
                setSelected(s.sheet);
                setLimit(50);
              }}
            >
              {s.sheet}
              <span>{s.count}</span>
            </button>
          ))}
        </div>
        {error ? (
          <div className="error-banner">{error}</div>
        ) : source ? (
          <RawTable rows={source.rows.slice(0, limit)} />
        ) : (
          <div className="loading-state">
            <LoaderCircle className="spin" />
            Loading source evidence…
          </div>
        )}
        <div className="evidence-footer">
          <span>
            {source
              ? `${Math.min(limit, source.rows.length)} of ${source.rows.length} matching rows`
              : "Loading…"}
            {source && limit < source.rows.length && (
              <button
                className="text-link"
                onClick={() => setLimit(limit + 100)}
              >
                Show more
              </button>
            )}
          </span>
          <button
            className="secondary-button"
            onClick={() =>
              download(
                `/api/answers/${answer.id}/csv`,
                "TableTalk-source-evidence.csv",
              )
                .then(() => onToast("Exact source rows downloaded"))
                .catch((e) => onToast(e.message))
            }
          >
            <Download size={15} />
            Export all evidence
          </button>
        </div>
        <div className="evidence-hash">
          Workbook SHA-256: {data?.hash || "…"}
        </div>
      </section>
    </div>
  );
}
export default App;
