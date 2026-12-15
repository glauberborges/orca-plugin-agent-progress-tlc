// Leitura estrutural de Markdown: linhas, seções, tabelas e campos `**Nome**: valor`.
// Nunca interpreta o texto como comando; só devolve dados.

export function normalize(text: string): string[] {
  return text.replace(/^﻿/, '').split(/\r\n|\r|\n/)
}

/** Remove blocos cercados (``` ou ~~~): um template colado não vira dado. */
export function stripFences(lines: string[]): string[] {
  const out: string[] = []
  let fence: string | null = null
  for (const ln of lines) {
    const m = /^\s*(`{3,}|~{3,})/.exec(ln)
    if (m) {
      if (fence === null) fence = m[1][0]
      else if (m[1][0] === fence) fence = null
      continue
    }
    if (fence === null) out.push(ln)
  }
  return out
}

/** Remove comentários HTML de linha inteira ou trechos `<!-- -->` numa linha. */
export function stripComments(lines: string[]): string[] {
  const out: string[] = []
  let inside = false
  for (const ln of lines) {
    let s = ln
    if (inside) {
      const end = s.indexOf('-->')
      if (end < 0) continue
      s = s.slice(end + 3)
      inside = false
    }
    s = s.replace(/<!--.*?-->/g, '')
    const start = s.indexOf('<!--')
    if (start >= 0) {
      s = s.slice(0, start)
      inside = true
    }
    out.push(s)
  }
  return out
}

/** Linhas prontas para leitura: sem cercas, sem comentários, sem citações. */
export function content(text: string): string[] {
  return stripComments(stripFences(normalize(text))).filter((ln) => !/^\s*>/.test(ln))
}

function headingLevel(ln: string): number {
  const m = /^\s{0,3}(#{1,6})\s+\S/.exec(ln)
  return m ? m[1].length : 0
}

export function headingText(ln: string): string {
  return ln.replace(/^\s{0,3}#{1,6}\s+/, '').replace(/\s+#+\s*$/, '').trim()
}

/** Linhas sob o cabeçalho `name` (qualquer nível) até o próximo de nível igual ou maior. */
export function section(lines: string[], name: string): string[] {
  const re = new RegExp('^' + escapeRe(name) + '\\b', 'i')
  const out: string[] = []
  let level = 0
  for (const ln of lines) {
    const lv = headingLevel(ln)
    if (level) {
      if (lv && lv <= level) break
      out.push(ln)
    } else if (lv && re.test(headingText(ln))) {
      level = lv
    }
  }
  return out
}

export function hasSection(lines: string[], name: string): boolean {
  const re = new RegExp('^' + escapeRe(name) + '\\b', 'i')
  return lines.some((ln) => headingLevel(ln) > 0 && re.test(headingText(ln)))
}

export function splitRow(line: string): string[] {
  const s = line.trim().replace(/^\|/, '').replace(/\|$/, '')
  const cells: string[] = []
  let cur = ''
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (c === '\\' && s[i + 1] === '|') {
      cur += '|'
      i++
    } else if (c === '|') {
      cells.push(cur.trim())
      cur = ''
    } else cur += c
  }
  cells.push(cur.trim())
  return cells
}

export type Table = { header: string[]; rows: string[][]; line: number }

export function tables(lines: string[]): Table[] {
  const out: Table[] = []
  let buf: { text: string; line: number }[] = []
  const flush = () => {
    const rows = buf.filter((r) => !/^\s*\|?[\s:|-]+\|?\s*$/.test(r.text) || !r.text.includes('-'))
    if (rows.length >= 2) {
      out.push({
        header: splitRow(rows[0].text).map((c) => c.toLowerCase()),
        rows: rows.slice(1).map((r) => splitRow(r.text)),
        line: buf[0].line
      })
    }
    buf = []
  }
  lines.forEach((ln, i) => {
    if (ln.trim().startsWith('|')) buf.push({ text: ln, line: i + 1 })
    else if (buf.length) flush()
  })
  if (buf.length) flush()
  return out
}

export function column(t: Table, ...names: string[]): number {
  for (const n of names) {
    const i = t.header.findIndex((h) => h.includes(n))
    if (i >= 0) return i
  }
  return -1
}

/** `**Nome**: valor`, `Nome: valor` em lista ou `- **Nome**: valor`; null quando ausente. */
export function field(lines: string[], name: string): string | null {
  const re = new RegExp('^\\s*(?:[-*]\\s+)?\\**\\s*' + escapeRe(name) + '\\s*\\**\\s*:\\s*\\**\\s*(.*?)\\s*$', 'i')
  for (const ln of lines) {
    const m = re.exec(ln)
    if (m) return m[1].replace(/\*+$/, '').trim()
  }
  return null
}

const APPROVED_RE =
  /^\s*\**\s*Approved\s*\**\s*:\s*\**\s*(\d{4}-\d{2}-\d{2})\b.*\buser\s*:\s*["“][^"”]*\S[^"”]*["”]/i

/** Aprovação no formato da TLC: data e as palavras do usuário. Status "Approved" não conta. */
export function approvalLine(lines: string[]): { date: string; line: number } | null {
  const clean = stripFences(lines)
  for (let i = 0; i < lines.length; i++) {
    const m = APPROVED_RE.exec(lines[i])
    if (m && clean.includes(lines[i])) return { date: m[1], line: i + 1 }
  }
  return null
}

export function isApproved(lines: string[]): boolean {
  const clean = stripFences(lines)
  return clean.some((ln) => APPROVED_RE.test(ln))
}

/** Valor de template (`[...]`), vazio ou só traço: não prova nada. */
export function isPlaceholder(value: string | null | undefined): boolean {
  if (value == null) return true
  const v = value.trim()
  return v === '' || /^[-–—]+$/.test(v) || /^\[[^\]]*\]$/.test(v) || /^<[^>]*>$/.test(v) || /^(tbd|todo)$/i.test(v)
}

export function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

const ID_IN_TEXT_RE = /(?<![\w-])([A-Z][A-Z0-9]*)-(\d+)(?:\s*(?:\.\.|–|to)\s*(?:\1-)?(\d+))?/g

/** IDs de requisito citados; `X-04..06` e `X-04..X-06` expandem o intervalo (como a TLC). */
export function idsIn(text: string): { ids: string[]; badRanges: string[] } {
  const ids: string[] = []
  const badRanges: string[] = []
  for (const m of text.matchAll(ID_IN_TEXT_RE)) {
    const [whole, prefix, a, b] = m
    const width = a.length
    if (b !== undefined && Number(b) < Number(a)) {
      badRanges.push(whole)
      continue
    }
    const end = b !== undefined ? Number(b) : Number(a)
    if (end - Number(a) > 500) {
      badRanges.push(whole)
      continue
    }
    for (let n = Number(a); n <= end; n++) ids.push(`${prefix}-${String(n).padStart(width, '0')}`)
  }
  return { ids, badRanges }
}

export function namesId(text: string, id: string): boolean {
  return new RegExp('(?<![\\w-])' + escapeRe(id) + '(?!\\d)').test(text)
}
