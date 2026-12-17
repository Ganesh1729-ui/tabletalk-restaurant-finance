import {useState,useEffect} from "react";
import { ArrowRight, ArrowUpRight, Bookmark, Check, CheckCheck, ChevronDown, ChevronLeft, ChevronRight, Copy, Download, FileCheck2, FileSpreadsheet, LoaderCircle, Search, ShieldCheck, Sparkles, Table2, Plus, X, Zap, RotateCcw } from "lucide-react";
import { MessageText } from "./MessageText";
import "./message-text.css";
import type { Answer, RawRow } from "../server/types";
import { api, download } from "./api";
import { Brand, type Meta } from "./WorkspaceUI";
const amount = (n: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(n / 100);
const compact = (n: number) =>
  Math.abs(n) >= 10000000 ? `₹${(n / 10000000).toFixed(2)}L` : amount(n);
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
                <th key={c.key} className={c.type && c.type !== "text" ? "numeric" : ""}>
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
                    className={c.type && c.type !== "text" ? "numeric" : ""}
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
export function AnswerCard({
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
  const [method, setMethod] = useState(a.kind === "analysis");
  const [cashBuffer, setCashBuffer] = useState("18000000");

  const partial = a.notes.find((n) =>
    /could not be evaluated|excluded; total is based on available/.test(n),
  );
  const copy = async () => {
    try {
      if(a.kind==="chat"){
        await navigator.clipboard.writeText(a.summary);
        onToast("Answer copied");
        return;
      }
      const sections = [
        { title: a.title, columns: a.columns, rows: a.rows },
        ...(a.sections || []),
      ];
      await navigator.clipboard.writeText(
        `${a.question}\n${a.period}\n${a.sourceFilename || ""}\n\n${a.summary}\n\n` +
          (a.commentary ? `AI commentary\n${a.commentary}\n\n` : "") +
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
  if (a.kind === "chat") return (
    <article className="answer-card chat-reply">
      <div className="answer-heading">
        <div className="assistant-label"><Brand small/><span>TableTalk</span></div>
        <div className="answer-actions">
          {a.ai && <>
            <button className={saved?"icon-btn is-saved":"icon-btn"} aria-label={saved?"Unsave answer":"Save answer"} title={saved?"Unsave answer":"Save answer"} onClick={onSave}>
              <Bookmark size={16} fill={saved?"currentColor":"none"}/>
            </button>
            <button className="icon-btn" aria-label="Copy answer" title="Copy answer" onClick={()=>void copy()}><Copy size={16}/></button>
          </>}
        </div>
      </div>
      <div className="answer-summary"><MessageText text={a.summary}/></div>
      {a.ai ? <div className="model-label"><Sparkles size={13}/> {a.ai.provider} · {a.ai.model}</div> :
        <button className="retry" onClick={()=>onFollowUp(a.question)} disabled={disabled}><RotateCcw size={14}/> Try again</button>}
      {a.followUps.length > 0 && (
        <div className="chat-follow-ups">
          {a.followUps.map((q) => (
            <button disabled={disabled} key={q} onClick={() => onFollowUp(q)}>
              {q}
              <ArrowUpRight size={12} />
            </button>
          ))}
        </div>
      )}
    </article>
  );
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
                  : a.sources.length ? "Source rows available" : "Workbook analysis"}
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
          {!a.plan.unsupported && <><button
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
          </button></>}
        </div>
      </div>
      {!a.plan.unsupported && <div className="answer-period">{a.period}</div>}
      <h2>{a.title}</h2>
      {a.commentary && <div className="commentary">
          <div className="model-label"><Sparkles size={14}/>AI insight · {a.ai?.model}</div>
          <MessageText text={a.commentary}/>
        </div>}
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
      {a.rows.length > 0 && <>
        {a.plan.analysis && <h3 className="table-title">{a.plan.analysis.queries[0].title}</h3>}
        <ResultTable columns={a.columns} rows={a.rows}/>
      </>}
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

export function Sources({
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
  useEffect(()=>{
    const close = (e:KeyboardEvent)=>{if(e.key==="Escape")setSelected(null)};
    window.addEventListener("keydown",close);
    return ()=>window.removeEventListener("keydown",close);
  },[]);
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
        <a href="/samples/restaurant-year-end-sample.xlsx" download>Download year-end sample</a>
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
                  aria-label="Previous page"
                  disabled={offset === 0}
                  onClick={() => setOffset(Math.max(0, offset - 50))}
                >
                  <ChevronLeft size={16} />
                </button>
                <button
                  aria-label="Next page"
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
export function Evidence({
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
