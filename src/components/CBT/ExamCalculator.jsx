import React, { useState } from "react";
import { Calculator, Check, Copy, Delete, X } from "lucide-react";

function formatCalcNum(n) {
  if (!Number.isFinite(n)) return "Error";
  const rounded = Number(n.toPrecision(12));
  const str = String(rounded);
  return str.length > 14 ? rounded.toExponential(7) : str;
}

function runBinaryOp(a, b, op) {
  switch (op) {
    case "+":
      return a + b;
    case "-":
      return a - b;
    case "*":
      return a * b;
    case "/":
      return b === 0 ? NaN : a / b;
    default:
      return b;
  }
}

export default function ExamCalculator({ onClose }) {
  const [display, setDisplay] = useState("0");
  const [exprLine, setExprLine] = useState("");
  const [prevVal, setPrevVal] = useState(null);
  const [pendingOp, setPendingOp] = useState(null);
  const [waitingNext, setWaitingNext] = useState(false);
  const [memory, setMemory] = useState(0);
  const [copied, setCopied] = useState(false);

  const isErr = display === "Error";

  const clearAll = () => {
    setDisplay("0");
    setExprLine("");
    setPrevVal(null);
    setPendingOp(null);
    setWaitingNext(false);
  };

  const clearEntry = () => {
    setDisplay("0");
    setWaitingNext(false);
  };

  const pressDigit = (d) => {
    if (isErr || waitingNext) {
      setDisplay(d === "." ? "0." : d);
      setWaitingNext(false);
      return;
    }
    if (d === ".") {
      if (!display.includes(".")) setDisplay(`${display}.`);
      return;
    }
    setDisplay(display === "0" ? d : display.length < 14 ? `${display}${d}` : display);
  };

  const pressBackspace = () => {
    if (isErr || waitingNext) {
      setDisplay("0");
      setWaitingNext(false);
      return;
    }
    if (display.length <= 1 || (display.length === 2 && display.startsWith("-"))) {
      setDisplay("0");
    } else {
      setDisplay(display.slice(0, -1));
    }
  };

  const opSymbol = (op) => (op === "*" ? "×" : op === "/" ? "÷" : op === "-" ? "−" : op);

  const pressOp = (nextOp) => {
    if (isErr) {
      clearAll();
      return;
    }
    const cur = Number(display);
    if (prevVal !== null && pendingOp && !waitingNext) {
      const result = runBinaryOp(prevVal, cur, pendingOp);
      const formatted = formatCalcNum(result);
      setDisplay(formatted);
      if (formatted === "Error") {
        setPrevVal(null);
        setPendingOp(null);
        setExprLine("Invalid operation");
        setWaitingNext(true);
        return;
      }
      setPrevVal(Number(formatted));
      setExprLine(`${formatted} ${opSymbol(nextOp)}`);
    } else {
      setPrevVal(cur);
      setExprLine(`${formatCalcNum(cur)} ${opSymbol(nextOp)}`);
    }
    setPendingOp(nextOp);
    setWaitingNext(true);
  };

  const pressEquals = () => {
    if (isErr || pendingOp === null || prevVal === null) return;
    const cur = Number(display);
    const result = runBinaryOp(prevVal, cur, pendingOp);
    const formatted = formatCalcNum(result);
    setExprLine(`${formatCalcNum(prevVal)} ${opSymbol(pendingOp)} ${formatCalcNum(cur)} =`);
    setDisplay(formatted);
    setPrevVal(null);
    setPendingOp(null);
    setWaitingNext(true);
  };

  const pressUnary = (kind) => {
    if (isErr) return;
    const cur = Number(display);
    if (kind === "sign") {
      if (cur !== 0) setDisplay(formatCalcNum(-cur));
      return;
    }
    if (kind === "pct") {
      const val = prevVal !== null && (pendingOp === "+" || pendingOp === "-") ? (prevVal * cur) / 100 : cur / 100;
      setDisplay(formatCalcNum(val));
      setWaitingNext(true);
      return;
    }
    if (kind === "sqrt") {
      const val = cur < 0 ? NaN : Math.sqrt(cur);
      setExprLine(`√(${formatCalcNum(cur)})`);
      setDisplay(formatCalcNum(val));
      setWaitingNext(true);
      return;
    }
    if (kind === "sq") {
      setExprLine(`sqr(${formatCalcNum(cur)})`);
      setDisplay(formatCalcNum(cur * cur));
      setWaitingNext(true);
      return;
    }
    if (kind === "inv") {
      const val = cur === 0 ? NaN : 1 / cur;
      setExprLine(`1/(${formatCalcNum(cur)})`);
      setDisplay(formatCalcNum(val));
      setWaitingNext(true);
    }
  };

  const handleMemory = (cmd) => {
    const cur = Number(display);
    if (cmd === "MC") setMemory(0);
    if (cmd === "MR") {
      setDisplay(formatCalcNum(memory));
      setWaitingNext(true);
    }
    if (cmd === "M+" && Number.isFinite(cur)) setMemory((m) => m + cur);
    if (cmd === "M-" && Number.isFinite(cur)) setMemory((m) => m - cur);
  };

  const copyResult = () => {
    if (isErr) return;
    navigator.clipboard?.writeText(display).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  };

  return (
    <aside className="cbt-calc-dock" aria-label="On-Screen Simple Calculator">
      <div className="cbt-calc-head">
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <Calculator size={14} color="#93c5fd" />
          <span>Simple Calculator</span>
        </span>
        <div style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
          <button
            type="button"
            className="cbt-calc-mini-btn"
            onClick={copyResult}
            title="Copy display value"
          >
            {copied ? <Check size={12} /> : <Copy size={12} />}
            <span>{copied ? "Copied" : "Copy"}</span>
          </button>
          <button
            type="button"
            className="cbt-calc-close-btn"
            onClick={onClose}
            aria-label="Close calculator"
            title="Close calculator"
          >
            <X size={15} />
          </button>
        </div>
      </div>

      <div className="cbt-calc-body">
        {/* Dual-line Calculator Screen */}
        <div className="cbt-calc-screen">
          <div className="cbt-calc-expr-row">
            <span className="cbt-calc-mem-badge">{memory !== 0 ? "M" : ""}</span>
            <span className="cbt-calc-expr-text">{exprLine || "\u00A0"}</span>
          </div>
          <div className="cbt-calc-display" title={display}>
            {display}
          </div>
        </div>

        {/* Memory Row (5 cols) */}
        <div className="cbt-calc-grid-5">
          <button type="button" className="cbt-calc-btn cbt-calc-btn--mem" onClick={() => handleMemory("MC")}>MC</button>
          <button type="button" className="cbt-calc-btn cbt-calc-btn--mem" onClick={() => handleMemory("MR")}>MR</button>
          <button type="button" className="cbt-calc-btn cbt-calc-btn--mem" onClick={() => handleMemory("M+")}>M+</button>
          <button type="button" className="cbt-calc-btn cbt-calc-btn--mem" onClick={() => handleMemory("M-")}>M-</button>
          <button type="button" className="cbt-calc-btn cbt-calc-btn--fn" onClick={pressBackspace} title="Backspace">
            <Delete size={13} />
          </button>
        </div>

        {/* Main Scientific-Lite Arithmetic Keypad (5 cols) */}
        <div className="cbt-calc-grid-5">
          <button type="button" className="cbt-calc-btn cbt-calc-btn--clear" onClick={clearAll}>C</button>
          <button type="button" className="cbt-calc-btn cbt-calc-btn--fn" onClick={clearEntry}>CE</button>
          <button type="button" className="cbt-calc-btn cbt-calc-btn--fn" onClick={() => pressUnary("sign")}>±</button>
          <button type="button" className="cbt-calc-btn cbt-calc-btn--fn" onClick={() => pressUnary("pct")}>%</button>
          <button type="button" className="cbt-calc-btn cbt-calc-btn--op" onClick={() => pressOp("/")}>÷</button>

          <button type="button" className="cbt-calc-btn" onClick={() => pressDigit("7")}>7</button>
          <button type="button" className="cbt-calc-btn" onClick={() => pressDigit("8")}>8</button>
          <button type="button" className="cbt-calc-btn" onClick={() => pressDigit("9")}>9</button>
          <button type="button" className="cbt-calc-btn cbt-calc-btn--op" onClick={() => pressOp("*")}>×</button>
          <button type="button" className="cbt-calc-btn cbt-calc-btn--fn" onClick={() => pressUnary("sqrt")}>√</button>

          <button type="button" className="cbt-calc-btn" onClick={() => pressDigit("4")}>4</button>
          <button type="button" className="cbt-calc-btn" onClick={() => pressDigit("5")}>5</button>
          <button type="button" className="cbt-calc-btn" onClick={() => pressDigit("6")}>6</button>
          <button type="button" className="cbt-calc-btn cbt-calc-btn--op" onClick={() => pressOp("-")}>−</button>
          <button type="button" className="cbt-calc-btn cbt-calc-btn--fn" onClick={() => pressUnary("sq")}>x²</button>

          <button type="button" className="cbt-calc-btn" onClick={() => pressDigit("1")}>1</button>
          <button type="button" className="cbt-calc-btn" onClick={() => pressDigit("2")}>2</button>
          <button type="button" className="cbt-calc-btn" onClick={() => pressDigit("3")}>3</button>
          <button type="button" className="cbt-calc-btn cbt-calc-btn--op" onClick={() => pressOp("+")}>+</button>
          <button type="button" className="cbt-calc-btn cbt-calc-btn--fn" onClick={() => pressUnary("inv")}>1/x</button>

          <button type="button" className="cbt-calc-btn" onClick={() => pressDigit("0")} style={{ gridColumn: "span 2" }}>0</button>
          <button type="button" className="cbt-calc-btn" onClick={() => pressDigit(".")}>.</button>
          <button type="button" className="cbt-calc-btn cbt-calc-btn--eq" onClick={pressEquals} style={{ gridColumn: "span 2" }}>=</button>
        </div>

        <div className="cbt-calc-foot-note">
          Docked beside question panel · Desktop view only
        </div>
      </div>
    </aside>
  );
}
