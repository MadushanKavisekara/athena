/**
 * How a blog's notes read on screen. The saved text never changes: this only
 * finds the links in it, so they can be opened, and puts a list of links on
 * lines of its own.
 */
export type NotePart = string | { href: string }

export type NoteBlock =
  | { kind: "text"; parts: NotePart[] }
  | { kind: "heading"; text: string }
  | { kind: "links"; hrefs: string[] }

const URL_START = /https?:\/\/\S+/g
/** Punctuation around an address that belongs to the sentence, not the link. */
const TRAILING = /[.,;:!?'"”’\])}>]+$/
/** What may sit between two links for them to count as one list. */
const SEPARATOR = /^\s*(?:[;,|]|and)?\s*$/
const BULLET = /^\s*(?:[-*•–]|\d+[.)])?\s*$/
/** A short label at the end of the text before a list, such as "Competitor pages:". */
const LABEL = /(?:^|[.!?\n]\s*)([^.!?\n]{1,60}):\s*$/

type Found = { href: string; start: number; end: number }

function findLinks(line: string): Found[] {
  return [...line.matchAll(URL_START)].flatMap((match) => {
    let href = match[0].replace(TRAILING, "")
    // Keep a closing bracket that was opened inside the address.
    if (href.includes("(") && match[0][href.length] === ")") href += ")"
    if (!URL.canParse(href)) return []
    return [{ href, start: match.index, end: match.index + href.length }]
  })
}

/** Links next to each other, with only a separator between them. */
function groupLinks(line: string, links: Found[]) {
  const groups: Found[][] = []
  for (const link of links) {
    const group = groups.at(-1)
    if (group && SEPARATOR.test(line.slice(group.at(-1)!.end, link.start))) group.push(link)
    else groups.push([link])
  }
  return groups
}

export function parseNotes(text: string): NoteBlock[] {
  const blocks: NoteBlock[] = []
  // A blank line starts a new paragraph; other line breaks stay inside one.
  let fresh = true

  function addText(parts: NotePart[]) {
    if (!parts.some((part) => typeof part !== "string" || part.trim())) return
    const last = blocks.at(-1)
    if (!fresh && last?.kind === "text") last.parts.push("\n", ...parts)
    else blocks.push({ kind: "text", parts })
    fresh = false
  }

  function addLinks(hrefs: string[]) {
    const last = blocks.at(-1)
    if (!fresh && last?.kind === "links") {
      last.hrefs.push(...hrefs)
      return
    }
    const tail = last?.kind === "text" ? last.parts.at(-1) : undefined
    const label = typeof tail === "string" ? LABEL.exec(tail) : null
    if (last?.kind === "text" && typeof tail === "string" && label) {
      const kept = tail.slice(0, label.index + label[0].indexOf(label[1])).trimEnd()
      last.parts.splice(-1, 1, ...(kept ? [kept] : []))
      if (!last.parts.some((part) => typeof part !== "string" || part.trim())) blocks.pop()
      blocks.push({ kind: "heading", text: label[1].trim() })
    }
    blocks.push({ kind: "links", hrefs })
    fresh = false
  }

  for (const line of text.trim().split(/\r?\n/)) {
    if (!line.trim()) {
      fresh = true
      continue
    }
    let parts: NotePart[] = []
    let at = 0
    for (const group of groupLinks(line, findLinks(line))) {
      const start = group[0].start
      const end = group.at(-1)!.end
      const before = line.slice(at, start)
      const alone = BULLET.test(before) || before.trimEnd().endsWith(":")
      const listed = group.length > 1 || (alone && /^[\s.;,]*$/.test(line.slice(end)))
      if (listed) {
        if (!BULLET.test(before)) parts.push(at ? before.replace(/^[;,.]\s*/, "") : before)
        addText(parts)
        parts = []
        addLinks(group.map((link) => link.href))
        // What follows the list starts a line of its own.
        at = end + (/^\s*[;,.]?\s*/.exec(line.slice(end))?.[0].length ?? 0)
      } else {
        parts.push(before, { href: group[0].href })
        at = end
      }
    }
    if (at < line.length) parts.push(line.slice(at))
    addText(parts)
  }
  return blocks
}

/** An address as people read it, without the parts every address has. */
export function readableUrl(url: string) {
  return url.replace(/^https?:\/\/(?:www\.)?/i, "").replace(/\/$/, "")
}
