// Site check for CI: every inline script parses, every translated key has an Arabic string, and the booking form's
// phone and email rules accept what the Dew platform accepts and refuse what it refuses (cases mirror the platform's
// rules: phone = +?7-15 digits after clean-up, email = zod's z.email()). No packages, no network.
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

let failures = 0
const fail = (msg) => { failures++; console.error('FAIL ' + msg) }

const pages = ['index.html', 'compare.html', 'presentation/index.html']
const scripts = {}
for (const page of pages) {
  const html = readFileSync(page, 'utf8')
  const blocks = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1])
  scripts[page] = { html, blocks }
  blocks.forEach((code, i) => { try { new vm.Script(code, { filename: `${page}#script${i + 1}` }) } catch (e) { fail(`${page} script ${i + 1} does not parse: ${e.message}`) } })
}

// Every data-i key in the page has an Arabic string in the page's AR table.
for (const page of ['index.html', 'presentation/index.html']) {
  const { html, blocks } = scripts[page]
  const code = blocks.join('\n')
  const arStart = code.indexOf('const AR = {')
  if (arStart < 0) { fail(`${page}: no AR table`); continue }
  const ar = code.slice(arStart, code.indexOf('\n  };', arStart))
  const keys = new Set([...html.matchAll(/data-i="([^"]+)"/g)].map((m) => m[1]))
  for (const k of keys) if (!new RegExp(`[\\s{,]${k}\\s*:`).test(ar)) fail(`${page}: data-i key "${k}" has no Arabic string`)
  // Messages the script sets at run time (const EN = { ... } on one line) need an Arabic string too.
  const en = code.match(/const EN = \{(.*)\};/)
  if (en) for (const m of en[1].matchAll(/(?:^|,)\s*(\w+)\s*:/g)) if (!new RegExp(`[\\s{,]${m[1]}\\s*:`).test(ar)) fail(`${page}: message key "${m[1]}" has no Arabic string`)
}

// The form's rules, taken from index.html itself.
const code = scripts['index.html'].blocks.join('\n')
const pick = (name) => { const m = code.match(new RegExp(`  const ${name} = .*?;\\n`)); if (!m) throw new Error(`index.html: const ${name} not found`); return m[0] }
const ctx = {}
vm.runInNewContext(pick('latin') + pick('cleanPhone') + pick('phoneOk') + pick('EMAIL') + 'this.r = { cleanPhone, phoneOk, EMAIL };', ctx)
const { cleanPhone, phoneOk, EMAIL } = ctx.r
const platformPhone = (v) => /^\+?\d{7,15}$/.test(v)
const phones = {
  accept: ['0501234567', '050 123 4567', '00966 (0) 50 123 4567', '\u061c0501234567', '+966 12 654 3210', '٠٥٠١٢٣٤٥٦٧', '۰۵۰۱۲۳۴۵۶۷', '+966501234567', '966501234567', '00966 50 123 4567', '+966 050 123 4567', '‎+966 50 123 4567‏', '012 654 3210', '+44 7911 123456', '+1 (415) 555-2671', '0041791234567'],
  refuse: ['', '12345', '050123', '050123456', '+96650123456', '05012345678', '012654321', '+9661265432', '05012345678901234', 'abc', '+9665012345678901', '971501234567']
}
for (const p of phones.accept) { const c = cleanPhone(p); if (!phoneOk(c)) fail(`phone should be accepted: ${JSON.stringify(p)}`); if (!platformPhone(c)) fail(`phone sent but the platform refuses it: ${JSON.stringify(p)} -> ${c}`) }
for (const p of phones.refuse) if (phoneOk(cleanPhone(p))) fail(`phone should be refused: ${JSON.stringify(p)}`)
const emails = {
  accept: ['ahmed@gmail.com', "o'neil@x.sa", 'a+b@x.co.uk', 'a_b@sub.domain.com', 'A@B.CO', 'a-@x.com', 'a.b.c@d.ef'],
  refuse: ['ahmed@gmail', 'ahmed@hotmail', 'ahmed@gmail.c', 'test@test', 'ahmed..ali@gmail.com', '.ahmed@x.com', 'ahmed.@x.com', 'x@-a.com', 'x y@a.com', 'x@a..com', "'@x.com"]
}
for (const e of emails.accept) if (!EMAIL.test(e)) fail(`email should be accepted: ${e}`)
for (const e of emails.refuse) if (EMAIL.test(e)) fail(`email should be refused: ${e}`)

if (failures) { console.error(`${failures} check(s) failed`); process.exit(1) }
console.log(`site check ok: ${pages.length} pages parse, Arabic strings complete, ${phones.accept.length + phones.refuse.length} phone and ${emails.accept.length + emails.refuse.length} email cases`)
