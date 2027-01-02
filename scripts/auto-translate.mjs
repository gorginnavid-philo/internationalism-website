#!/usr/bin/env node
/**
 * Config-driven auto-translator for src/content/posts/ and src/content/papers/.
 *
 * Features:
 *   - Reads active target languages dynamically from src/data/languages.json
 *   - Resilient Gemini model fallback chain (override primary via GEMINI_MODEL)
 *   - Graceful retry without Google Search grounding if a model rejects tools (HTTP 400)
 *   - Dynamic model discovery via /v1beta/models if all prioritized models fail
 *   - Typo detection & proper-noun verification notes for the Draft PR summary
 *
 * Zero external dependencies (requires Node.js 20+).
 */

import fs from 'node:fs';
import path from 'node:path';

const LANGUAGES_CONFIG_URL = new URL('../src/data/languages.json', import.meta.url);
const API_KEY = process.env.GEMINI_API_KEY;
const REPORT_PATH = process.env.REPORT_PATH || '';
const LABELS_PATH = process.env.LABELS_PATH || '';
const MANIFEST_PATH = process.env.MANIFEST_PATH || '';

const FALLBACK_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-2.5-flash-lite',
  'gemini-helium',
];

const RETRYABLE_HTTP_STATUSES = new Set([404, 429, 500, 503]);
const EXCLUDED_MODEL_RE = /(embedding|imagen|image|veo|tts|audio|live|aqa|robotics|computer-use|decision|transcribe|lyria|nano-banana)/i;

function getPrioritizedModels() {
  const candidates = [process.env.GEMINI_MODEL?.trim(), ...FALLBACK_MODELS].filter(Boolean);
  return [...new Set(candidates)];
}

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

function parseModelVersion(modelId) {
  const match = modelId.match(/gemini-(\d+)(?:\.(\d+))?/i);
  if (!match) return 0;
  return Number(match[1]) * 100 + Number(match[2] || 0);
}

function rankDiscoveredModel(modelId) {
  const tier = /flash-lite/i.test(modelId)
    ? 3
    : /flash/i.test(modelId)
      ? 2
      : 1;
  return { tier, version: parseModelVersion(modelId) };
}

async function discoverFallbackModels(alreadyTried) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(API_KEY)}`;
  console.warn('All prioritized Gemini models failed. Discovering available models dynamically...');

  const res = await fetch(url);
  if (!res.ok) {
    const errText = await res.text();
    console.warn(`Dynamic model discovery failed (HTTP ${res.status}): ${errText.slice(0, 300)}`);
    return [];
  }

  const data = await res.json();
  const models = Array.isArray(data?.models) ? data.models : [];

  const filtered = models
    .filter((m) => Array.isArray(m?.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
    .map((m) => String(m.name || '').replace(/^models\//, ''))
    .filter((id) => id && !EXCLUDED_MODEL_RE.test(id) && !alreadyTried.has(id));

  filtered.sort((a, b) => {
    const ra = rankDiscoveredModel(a);
    const rb = rankDiscoveredModel(b);
    if (rb.tier !== ra.tier) return rb.tier - ra.tier;
    if (rb.version !== ra.version) return rb.version - ra.version;
    return a.localeCompare(b);
  });

  const top = filtered.slice(0, 4);
  console.log(`Discovered fallback candidate(s): ${top.length > 0 ? top.join(', ') : 'none'}`);
  return top;
}

async function invokeGeminiModel(model, prompt, useGrounding) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const payload = {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: 0.2,
    },
  };

  if (useGrounding) {
    payload.tools = [{ google_search: {} }];
  }

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': API_KEY,
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const errText = await response.text();
    const error = new Error(`Model ${model} HTTP ${response.status}: ${errText.slice(0, 500)}`);
    error.status = response.status;
    error.bodyText = errText;
    throw error;
  }

  const data = await response.json();
  const candidate = data?.candidates?.[0];
  const rawText = (candidate?.content?.parts ?? [])
    .map((p) => p.text ?? '')
    .join('\n')
    .trim();

  if (!rawText) {
    throw new Error(`Model ${model} returned an empty response.`);
  }

  return rawText;
}

function isToolRejectionError(err) {
  if (err?.status !== 400) return false;
  const msg = String(err?.bodyText || err?.message || '').toLowerCase();
  return (
    msg.includes('google_search') ||
    msg.includes('tool') ||
    msg.includes('grounding') ||
    msg.includes('search')
  );
}

async function generateWithFallback(prompt, targetCode) {
  const tried = new Set();
  const prioritized = getPrioritizedModels();
  const errors = [];

  async function tryModel(model) {
    tried.add(model);
    try {
      const rawText = await invokeGeminiModel(model, prompt, true);
      console.log(`✓ [${targetCode}] Succeeded with ${model} (Google Search grounding enabled)`);
      return { rawText, modelUsed: model, groundingSkipped: false };
    } catch (err) {
      if (isToolRejectionError(err) || err?.status === 429) {
        const reason =
          err?.status === 429
            ? 'HTTP 429 (Search grounding free-tier quota may be 0)'
            : 'HTTP 400 (rejected google_search tool)';
        console.warn(`⚠ [${targetCode}] Model ${model} failed with ${reason}. Retrying same model without tools...`);
        try {
          const rawText = await invokeGeminiModel(model, prompt, false);
          console.log(`✓ [${targetCode}] Succeeded with ${model} (Search grounding skipped due to tool quota)`);
          return { rawText, modelUsed: model, groundingSkipped: true };
        } catch (retryErr) {
          if (RETRYABLE_HTTP_STATUSES.has(retryErr?.status)) {
            console.warn(`⚠ [${targetCode}] Model ${model} (without tools) also failed with HTTP ${retryErr.status}. Trying next fallback...`);
            errors.push(retryErr.message);
            return null;
          }
          throw retryErr;
        }
      }

      if (RETRYABLE_HTTP_STATUSES.has(err?.status)) {
        console.warn(`⚠ [${targetCode}] Model ${model} failed with HTTP ${err.status}. Trying next fallback...`);
        errors.push(err.message);
        return null;
      }

      throw err;
    }
  }

  for (const model of prioritized) {
    const result = await tryModel(model);
    if (result) return result;
  }

  const discovered = await discoverFallbackModels(tried);
  for (const model of discovered) {
    try {
      const result = await tryModel(model);
      if (result) return result;
    } catch (err) {
      console.warn(`⚠ [${targetCode}] Discovered model ${model} failed: ${err.message}`);
      errors.push(err.message);
    }
  }

  throw new Error(
    `All Gemini models failed for target "${targetCode}". Attempts:\n- ${errors.join('\n- ')}`,
  );
}

async function callGeminiTranslate({
  sourceMeta,
  sourceCode,
  targetMeta,
  targetCode,
  title,
  description,
  body,
}) {
  const prompt = `You are a senior academic translator specializing in political philosophy, critical theory, history, and internationalism.

Translate the following scholarly document from ${describeLanguage(sourceMeta, sourceCode)} into ${describeLanguage(targetMeta, targetCode)}.

STRICT RULES:
1. First check the source text for any typos, OCR artifacts, or spelling errors. Do NOT translate typos literally — translate the intended academic meaning, and list every detected typo in "typos".
2. Use Google Search (when available) to verify the exact standard spelling and established transliteration of proper nouns (scholars, institutions, places, journals, and key philosophical/political terms), especially in non-Latin scripts (such as fa, ar, and zh). List the key verified names/terms in "verified_terms".
3. Preserve ALL Markdown structure (headings, emphasis, lists, blockquotes), image links, video URLs, and inline links verbatim.
4. Maintain natural academic register for the target language (for Persian/fa: proper ZWNJ half-spaces / نیم‌فاصله and standard orthography; for Arabic/ar: Modern Standard Arabic / الفصحى الأكاديمية).
5. Return ONLY a single valid JSON block wrapped in \`\`\`json ... \`\`\` with these exact keys:
   - "title": translated title string
   - "description": translated description/summary string (empty string if source description is empty)
   - "body": translated Markdown body string
   - "typos": array of short strings describing source typos found and how you corrected their meaning (empty array if none)
   - "verified_terms": array of short strings noting key proper nouns or philosophical terms verified via search

TITLE:
${title}

DESCRIPTION:
${description || ''}

BODY:
${body}`;

  const { rawText, modelUsed, groundingSkipped } = await generateWithFallback(prompt, targetCode);
  const parsed = extractJsonBlock(rawText);

  return {
    title: typeof parsed.title === 'string' && parsed.title.trim() ? parsed.title.trim() : title,
    description:
      typeof parsed.description === 'string'
        ? parsed.description.trim()
        : typeof parsed.summary === 'string'
          ? parsed.summary.trim()
          : description || '',
    body: typeof parsed.body === 'string' && parsed.body.trim() ? parsed.body.trim() : body,
    typos: Array.isArray(parsed.typos) ? parsed.typos.map(String) : [],
    verifiedTerms: Array.isArray(parsed.verified_terms)
      ? parsed.verified_terms.map(String)
      : [],
    modelUsed,
    groundingSkipped,
  };
}

function getBaseStem(filePath, knownCodes) {
  const stem = path.basename(filePath, '.md');
  const escaped = knownCodes.map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  if (!escaped) return stem;
  return stem.replace(new RegExp(`-(${escaped})$`, 'i'), '');
}

async function processFile(filePath, langConfig, reportLines, createdFiles, labelsSet, manifestEntries) {
  if (!filePath.endsWith('.md') || !fs.existsSync(filePath)) {
    return;
  }

  const raw = fs.readFileSync(filePath, 'utf8');
  const { frontmatter, body, keyOrder } = parseFrontmatter(raw);

  if (frontmatter.translated_from) {
    console.log(`Skipping translated file: ${filePath}`);
    return;
  }

  // Opt-in translation: skip Gemini API completely unless auto_translate is explicitly true
  if (String(frontmatter.auto_translate ?? '').trim().toLowerCase() !== 'true') {
    console.log(`Skipping ${filePath}: auto_translate is not enabled (0 Gemini tokens used).`);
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
  let anyGroundingSkipped = false;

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
      description: frontmatter.description || frontmatter.summary || '',
      body,
    });

    result.typos.forEach((t) => fileTypos.add(t));
    result.verifiedTerms.forEach((t) => fileTerms.add(t));
    if (result.groundingSkipped) anyGroundingSkipped = true;

    const newFrontmatter = {
      ...frontmatter,
      title: result.title,
      language: targetCode,
      status: 'draft',
      auto_translate: false,
      translated_from: sourceBasename,
    };

    if ('description' in frontmatter) {
      newFrontmatter.description = result.description;
    } else if ('summary' in frontmatter || result.description) {
      newFrontmatter.summary = result.description;
    }

    const preferredOrder = [...new Set([...keyOrder, 'status', 'translated_from'])];

    fs.writeFileSync(
      outPath,
      serializeFrontmatter(newFrontmatter, result.body, preferredOrder),
      'utf8',
    );

    const posixPath = outPath.split(path.sep).join('/');
    const collection = posixPath.includes('/papers/') ? 'papers' : 'posts';
    const slug = `${baseStem}-${targetCode}`;
    const branch = `cms/${collection}/${slug}`;
    createdFiles.push(posixPath);
    manifestEntries.push({
      file: posixPath,
      collection,
      slug,
      branch,
      lang: targetCode,
      nativeName: targetMeta.nativeName || targetCode.toUpperCase(),
      sourceFile: filePath.split(path.sep).join('/'),
      sourceLang: sourceCode,
      title: result.title,
      modelUsed: result.modelUsed,
      groundingSkipped: Boolean(result.groundingSkipped),
      typos: result.typos,
      verifiedTerms: result.verifiedTerms,
    });
    const groundingNote = result.groundingSkipped ? ' · *search grounding skipped*' : '';
    generatedForFile.push(
      `\`${posixPath}\` (${targetMeta.nativeName || targetCode.toUpperCase()}) — model: \`${result.modelUsed}\`${groundingNote}`,
    );
    labelsSet.add(targetMeta.reviewer_label || `lang:${targetCode}`);
  }

  if (generatedForFile.length > 0) {
    labelsSet.add('auto-translation');
    reportLines.push(`### Source: \`${filePath.split(path.sep).join('/')}\` (${sourceCode.toUpperCase()})`);
    reportLines.push('');
    if (anyGroundingSkipped) {
      reportLines.push('> **Note:** Google Search grounding was skipped for one or more languages because the fallback model rejected the `google_search` tool.');
      reportLines.push('');
    }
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
      reportLines.push('**Verified proper nouns & terminology:**');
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
    'This **Draft Pull Request** contains machine-assisted academic translations generated from `src/data/languages.json` via Gemini.',
    'All generated files are marked `status: draft` and require editorial review before merging into `main`.',
    '',
  ];
  const createdFiles = [];
  const labelsSet = new Set();
  const manifestEntries = [];

  for (const filePath of inputFiles) {
    await processFile(filePath, langConfig, reportLines, createdFiles, labelsSet, manifestEntries);
  }

  if (REPORT_PATH) {
    fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
    fs.writeFileSync(REPORT_PATH, reportLines.join('\n'), 'utf8');
  }

  if (LABELS_PATH) {
    fs.mkdirSync(path.dirname(LABELS_PATH), { recursive: true });
    fs.writeFileSync(LABELS_PATH, [...labelsSet].join('\n'), 'utf8');
  }

  if (MANIFEST_PATH) {
    fs.mkdirSync(path.dirname(MANIFEST_PATH), { recursive: true });
    fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifestEntries, null, 2), 'utf8');
  }

  console.log(`Created ${createdFiles.length} translation draft file(s).`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
