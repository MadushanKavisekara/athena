import * as React from "react"
import { cx } from "@/lib/utils"
import { scoreBand, SEVERITY_LABEL, type ScoreBand } from "@/lib/audit/score"
import type { Severity } from "@/lib/audit/types"
import { tagSizeClasses } from "../tagStyle"

/** One clear status colour per score band (theme variables, see styles.css). */
export const BAND_COLOR: Record<ScoreBand, string> = {
  good: "var(--good)",
  fair: "var(--fair)",
  weak: "var(--warn)",
  poor: "var(--bad)",
}

export const bandColor = (value: number) => BAND_COLOR[scoreBand(value)]

export function ScoreRing({ value, size = 36 }: { value: number; size?: number }) {
  const stroke = size > 50 ? 4 : 2.5
  const r = size / 2 - stroke - 0.5
  const circumference = 2 * Math.PI * r
  const color = bandColor(value)
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={`Score ${value} of 100`}
      className="shrink-0"
    >
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--raised)" strokeWidth={stroke} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke={color}
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={`${(circumference * value) / 100} ${circumference}`}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
      <text
        x="50%"
        y="50%"
        dy=".35em"
        textAnchor="middle"
        className="fill-(--fg) font-medium tabular-nums"
        fontSize={size > 50 ? size * 0.28 : 11}
      >
        {value}
      </text>
    </svg>
  )
}

export function ScoreBar({ value, label }: { value: number; label: string }) {
  return (
    <div className="flex items-center gap-2" title={`${label}: ${value}`}>
      <div className="h-1.5 w-full min-w-10 overflow-hidden rounded-full bg-(--raised)">
        <div className="h-full rounded-full" style={{ width: `${value}%`, background: bandColor(value) }} />
      </div>
      <span className="w-6 text-right text-xs tabular-nums text-(--fg-3)">{value}</span>
    </div>
  )
}

export const SEVERITY_CLASS: Record<Severity, string> = {
  crit: "border border-(--bad)/30 bg-(--bad)/10 text-(--bad-text)",
  high: "border border-(--chart-6)/30 bg-(--chart-6)/10 text-(--chart-6-text)",
  med: "border border-(--warn)/30 bg-(--warn)/10 text-(--warn-text)",
  low: "border border-(--line-strong) bg-(--ink)/[0.04] text-(--fg-3)",
}

export const SEVERITY_DOT: Record<Severity, string> = {
  crit: "bg-(--bad)",
  high: "bg-(--chart-6)",
  med: "bg-(--warn)",
  low: "bg-(--dim)",
}

export function SeverityTag({ sev, count }: { sev: Severity; count?: number }) {
  return (
    <span className={cx(tagSizeClasses, "gap-1.5", SEVERITY_CLASS[sev])}>
      <span className={cx("size-1.5 rounded-full", SEVERITY_DOT[sev])} aria-hidden />
      {count != null ? `${count} ${SEVERITY_LABEL[sev].toLowerCase()}` : SEVERITY_LABEL[sev]}
    </span>
  )
}

export function Tag({ children, tone = "neutral", className }: {
  children: React.ReactNode
  tone?: "neutral" | "good" | "warn"
  className?: string
}) {
  return (
    <span
      className={cx(
        tagSizeClasses,
        tone === "good" && "border border-(--good)/30 bg-(--good)/10 text-(--good-text)",
        tone === "warn" && "border border-(--warn)/30 bg-(--warn)/10 text-(--warn-text)",
        tone === "neutral" && "border border-(--line-strong) bg-(--ink)/[0.04] text-(--fg-3)",
        className,
      )}
    >
      {children}
    </span>
  )
}

const ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#x27;": "'",
  "&#39;": "'",
}
const decode = (text: string) => text.replace(/&(amp|lt|gt|quot|#x27|#39);/g, (m) => ENTITIES[m] ?? m)

/**
 * Renders report text that may contain <code> and <b>. Everything else is
 * shown as plain text, so an imported file can't inject markup.
 */
export function SafeMarkup({ html }: { html: string }) {
  const parts = html.split(/(<\/?(?:code|b)>)/g)
  const out: React.ReactNode[] = []
  let mode: "code" | "b" | null = null
  parts.forEach((part, index) => {
    if (part === "<code>") mode = "code"
    else if (part === "<b>") mode = "b"
    else if (part === "</code>" || part === "</b>") mode = null
    else if (part) {
      const text = decode(part.replace(/<[^>]*>/g, ""))
      if (mode === "code") {
        out.push(
          <code key={index} className="rounded bg-(--ink)/[0.06] px-1 py-0.5 font-mono text-[0.85em] text-(--fg-2)">
            {text}
          </code>,
        )
      } else if (mode === "b") {
        out.push(<strong key={index} className="font-medium text-(--fg)">{text}</strong>)
      } else {
        out.push(text)
      }
    }
  })
  return <>{out}</>
}
