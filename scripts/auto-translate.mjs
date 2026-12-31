#!/usr/bin/env node
/**
 * Config-driven auto-translator for src/content/posts/ and src/content/papers/.
 *
 * Reads active target languages dynamically from src/data/languages.json
 * (`enabled: true`, excluding the entry's source language), calls Gemini with
 * Google Search grounding (`tools: [{ google_search: {} }]`), detects source
 * typos instead of translating them literally, and verifies proper-noun
 * transliterations (especially in non-Latin scripts such as fa, ar, and zh).
 *
 * Outputs:
 *   - Draft Markdown files (<base>-<lang>.md) marked `status: draft`
 *   - Optional PR summary report written to process.env.REPORT_PATH
 *   - Optional comma/newline-separated PR labels written to process.env.LABELS_PATH
 *
 * Zero external dependencies (requires Node.js 20+).
 */

import fs from 'node:fs';
import path from 'node:path';

const LANGUAGES_CONFIG_URL = new URL('../src/data/languages.json', import.meta.url);
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
const API_KEY = process.env.GEMINI_API_KEY;
const REPORT_PATH = process.env.REPORT_PATH || '';
const LABELS_PATH = process.env.LABELS_PATH || '';

function loadLanguages() {
  const raw = fs.readFileSync(LANGUAGES_CONFIG_URL, 'utf8');
  const parsed = JSON.parse(raw);
  const all = Array.isArray(parsed.languages) ? parsed.languages : [];
  const enabled = all.filter((entry) => entry && entry.enabled === true && entry.code);
  const byCode = new Map(all.map((entry) => [String(entry.code).toLowerCase(), entry]));
  return { all, enabled, byCode };
}

function parseFrontmatter(raw) {
  const normalized = raw.replace(/\r\n/g, '\n');
  if (!normalized.startsWith('---\n')) {
    return { frontmatter: {}, body: normalized, keyOrder: [] };
  }

  const endIndex = normalized.indexOf('\n---\n', 4);
  if (endIndex === -1) {
    return { frontmatter: {}, body: normalized, keyOrder: [] };
  }

  const fmBlock = normalized.slice(4, endIndex);
  const body = normalized.slice(endIndex + 5).replace(/^\n+/, '');
  const frontmatter = {};
  const keyOrder = [];

  for (const line of fmBlock.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) continue;

    const key = line.slice(0, colonIdx).trim();
    let value = line.slice(colonIdx + 1).trim();

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
      if (line.slice(colonIdx + 1).trim().startsWith('"')) {
        value = value.replace(/\\"/g, '"').replace(/\\\\/g, '\\');
      }
    }

    frontmatter[key] = value;
    keyOrder.push(key);
  }

  return { frontmatter, body, keyOrder };
}

function yamlScalar(value) {
  const str = String(value ?? '');
  if (str === '') return '""';
  const needsQuotes =
    /[:#\[\]{}&*!|>'"%@`]/.test(str) ||
    /^\s|\s$/.test(str) ||
    str.includes('\n');
  if (!needsQuotes) return str;
  const escaped = str.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, ' ');
  return `"${escaped}"`;
}

function serializeFrontmatter(frontmatter, body, preferredOrder = []) {
  const keys = [...new Set([...preferredOrder, ...Object.keys(frontmatter)])];
  const lines = keys
    .filter((k) => frontmatter[k] !== undefined && frontmatter[k] !== null)
    .map((k) => `${k}: ${yamlScalar(frontmatter[k])}`);
  return `---\n${lines.join('\n')}\n---\n\n${body.trim()}\n`;
}

function extractJsonBlock(text) {
  const fencedMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fencedMatch ? fencedMatch[1].trim() : text.trim();

  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start !== -1 && end > start) {
      return JSON.parse(candidate.slice(start, end + 1));
    }
    throw new Error('Could not parse JSON from Gemini response.');
  }
}

function describeLanguage(langMeta, fallbackCode) {
  if (!langMeta) return fallbackCode.toUpperCase();
  return langMeta.academicPrompt || `${langMeta.name} (${langMeta.nativeName || langMeta.code})`;
}

async function callGeminiTranslate({
  sourceMeta,
  sourceCode,
  targetMeta,
  targetCode,
  title,
  summary,
  body,
}) {
  const prompt = `You are a senior academic translator specializing in political philosophy, critical theory, history, and internationalism.

Translate the following scholarly document from ${describeLanguage(sourceMeta, sourceCode)} into ${describeLanguage(targetMeta, targetCode)}.

STRICT RULES:
1. First check the source text for any typos, OCR artifacts, or spelling errors. Do NOT translate typos literally — translate the intended academic meaning, and list every detected typo in "typos".
2. Use Google Search to verify the exact standard spelling and established transliteration of proper nouns (scholars, institutions, places, journals, and key philosophical/political terms), especially in non-Latin scripts (such as fa, ar, and zh). List the key verified names/terms in "verified_terms".
3. Preserve ALL Markdown structure (headings, emphasis, lists, blockquotes), image links, video URLs, and inline links verbatim.
4. Maintain natural academic register for the target language (for Persian/fa: proper ZWNJ half-spaces / نیم‌فاصله and standard orthography; for Arabic/ar: Modern Standard Arabic / الفصحى الأكاديمية).
5. Return ONLY a single valid JSON block wrapped in \`\`\`json ... \`\`\` with these exact keys:
   - "title": translated title string
   - "summary": translated summary string (empty string if source summary is empty)
   - "body": translated Markdown body string
   - "typos": array of short strings describing source typos found and how you corrected their meaning (empty array if none)
   - "verified_terms": array of short strings noting key proper nouns or philosophical terms verified via search

SOURCE TITLE:
${title}

SOURCE SUMMARY:
${summary || ''}

SOURCE BODY (Markdown):
${body}`;

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(GEMINI_MODEL)}:generateContent`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': API_KEY,
    },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      tools: [{ google_search: {} }],
      generationConfig: {
        temperature: 0.2,
      },
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Gemini API HTTP ${response.status}: ${errText.slice(0, 500)}`);
  }

  const data = await response.json();
  const candidate = data?.candidates?.[0];
  const rawText = (candidate?.content?.parts ?? [])
    .map((p) => p.text ?? '')
    .join('\n')
    .trim();

  if (!rawText) {
    throw new Error(`Gemini returned an empty response for target language "${targetCode}".`);
  }

  const parsed = extractJsonBlock(rawText);

  return {
    title: typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title.trim() : title,
    summary: typeof parsed.summary === 'string' ? parsed.summary.trim() : summary || '',
    body: typeof parsed.body === 'string' && parsed.body.trim() ? parsed.body.trim() : body,
    typos: Array.isArray(parsed.typos) ? parsed.typos.map(String) : [],
    verifiedTerms: Array.isArray(parsed.verified_terms)
      ? parsed.verified_terms.map(String)
      : [],
  };
}

function getBaseStem(filePath, knownCodes) {
  const stem = path.basename(filePath, '.md');
  const escaped = knownCodes.map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  if (!escaped) return stem;
  return stem.replace(new RegExp(`-(${escaped})$`, 'i'), '');
}

async function processFile(filePath, langConfig, reportLines, createdFiles, labelsSet) {
  if (!filePath.endsWith('.md') || !fs.existsSync(filePath)) {
    return;
  }

  const raw = fs.readFileSync(filePath, 'utf8');
  const { frontmatter, body, keyOrder } = parseFrontmatter(raw);

  if (frontmatter.translated_from) {
    console.log(`Skipping translated file: ${filePath}`);
    return;
  }

  const sourceCode = String(frontmatter.language || 'fr').toLowerCase();
  const sourceMeta = langConfig.byCode.get(sourceCode);
  if (!sourceMeta) {
    console.log(`Skipping ${filePath}: language "${sourceCode}" not found in languages.json.`);
    return;
  }

  const knownCodes = langConfig.all.map((l) => String(l.code).toLowerCase());
  const targets = langConfig.enabled.filter(
    (entry) => String(entry.code).toLowerCase() !== sourceCode,
  );

  if (targets.length === 0) {
    console.log(`No enabled target languages for ${filePath}.`);
    return;
  }

  const dir = path.dirname(filePath);
  const baseStem = getBaseStem(filePath, knownCodes);
  const sourceBasename = path.basename(filePath);

  const fileTypos = new Set();
  const fileTerms = new Set();
  const generatedForFile = [];

  for (const targetMeta of targets) {
    const targetCode = String(targetMeta.code).toLowerCase();
    const outPath = path.join(dir, `${baseStem}-${targetCode}.md`);
    if (fs.existsSync(outPath)) {
      console.log(`Skipping existing translation: ${outPath}`);
      continue;
    }

    console.log(`Translating ${filePath} (${sourceCode} -> ${targetCode})...`);
    const result = await callGeminiTranslate({
      sourceMeta,
      sourceCode,
      targetMeta,
      targetCode,
      title: frontmatter.title || baseStem,
      summary: frontmatter.summary || '',
      body,
    });

    result.typos.forEach((t) => fileTypos.add(t));
    result.verifiedTerms.forEach((t) => fileTerms.add(t));

    const newFrontmatter = {
      ...frontmatter,
      title: result.title,
      language: targetCode,
      status: 'draft',
      translated_from: sourceBasename,
    };

    if ('summary' in frontmatter || result.summary) {
      newFrontmatter.summary = result.summary;
    }

    const preferredOrder = [...new Set([...keyOrder, 'status', 'translated_from'])];

    fs.writeFileSync(
      outPath,
      serializeFrontmatter(newFrontmatter, result.body, preferredOrder),
      'utf8',
    );

    const posixPath = outPath.split(path.sep).join('/');
    createdFiles.push(posixPath);
    generatedForFile.push(`\`${posixPath}\` (${targetMeta.nativeName || targetCode.toUpperCase()})`);
    labelsSet.add(targetMeta.reviewer_label || `lang:${targetCode}`);
  }

  if (generatedForFile.length > 0) {
    labelsSet.add('auto-translation');
    reportLines.push(`### Source: \`${filePath.split(path.sep).join('/')}\` (${sourceCode.toUpperCase()})`);
    reportLines.push('');
    if (fileTypos.size > 0) {
      reportLines.push('**Detected source typos (meaning translated, not literal typo):**');
      for (const typo of fileTypos) {
        reportLines.push(`- ${typo}`);
      }
      reportLines.push('');
    } else {
      reportLines.push('**Source typos detected:** None reported.');
      reportLines.push('');
    }

    reportLines.push('**Suggested draft translations:**');
    for (const item of generatedForFile) {
      reportLines.push(`- ${item}`);
    }
    reportLines.push('');

    if (fileTerms.size > 0) {
      reportLines.push('**Verified proper nouns & terminology (Google Search grounding):**');
      for (const term of fileTerms) {
        reportLines.push(`- ${term}`);
      }
      reportLines.push('');
    }
  }
}

async function main() {
  const inputFiles = process.argv.slice(2).filter(Boolean);
  if (inputFiles.length === 0) {
    console.log('No input files provided. Nothing to translate.');
    return;
  }

  if (!API_KEY) {
    console.error('Error: GEMINI_API_KEY environment variable is not set.');
    process.exit(1);
  }

  const langConfig = loadLanguages();
  const reportLines = [
    '## Automated Academic Translation Suggestions',
    '',
    'This **Draft Pull Request** contains machine-assisted academic translations generated from `src/data/languages.json` via Gemini with Google Search grounding.',
    'All generated files are marked `status: draft` and require editorial review before merging into `main`.',
    '',
  ];
  const createdFiles = [];
  const labelsSet = new Set();

  for (const filePath of inputFiles) {
    await processFile(filePath, langConfig, reportLines, createdFiles, labelsSet);
  }

  if (REPORT_PATH) {
    fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
    fs.writeFileSync(REPORT_PATH, reportLines.join('\n'), 'utf8');
  }

  if (LABELS_PATH) {
    fs.mkdirSync(path.dirname(LABELS_PATH), { recursive: true });
    fs.writeFileSync(LABELS_PATH, [...labelsSet].join('\n'), 'utf8');
  }

  console.log(`Created ${createdFiles.length} translation draft file(s).`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
