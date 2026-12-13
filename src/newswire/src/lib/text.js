// Small text helpers. No external dependencies so the bundle stays light.

export function normalize(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9%\s.-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function truncate(value, max = 4000) {
  const text = String(value || "");
  return text.length <= max ? text : `${text.slice(0, max)}\n...[truncated]`;
}

export function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// Parses the first JSON object/array in a model response, tolerating code
// fences, trailing prose, and trailing commas. Scans for a balanced structure
// so nested objects and strings containing braces parse correctly.
export function extractJson(text) {
  const raw = String(text || "").replace(/```(?:json)?/gi, "").trim();
  const firstObj = raw.indexOf("{");
  const firstArr = raw.indexOf("[");
  let start = -1;
  if (firstObj === -1) start = firstArr;
  else if (firstArr === -1) start = firstObj;
  else start = Math.min(firstObj, firstArr);
  if (start === -1) throw new Error("Model response contained no JSON.");

  let depth = 0;
  let inString = false;
  let escaped = false;
  let end = -1;
  for (let i = start; i < raw.length; i += 1) {
    const ch = raw[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === "{" || ch === "[") depth += 1;
    else if (ch === "}" || ch === "]") {
      depth -= 1;
      if (depth === 0) {
        end = i;
        break;
      }
    }
  }
  if (end === -1) throw new Error("Model response contained incomplete JSON.");

  const candidate = raw
    .slice(start, end + 1)
    .replace(/,(\s*[}\]])/g, "$1"); // tolerate trailing commas
  return JSON.parse(candidate);
}

// Minimal markdown -> HTML for the WordPress package.
export function markdownToHtml(markdown) {
  const lines = String(markdown || "").split(/\r?\n/);
  const out = [];
  let inList = false;
  let inCode = false;

  const inline = (text) =>
    escapeHtml(text)
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2">$1</a>')
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/\*([^*]+)\*/g, "<em>$1</em>")
      .replace(/`([^`]+)`/g, "<code>$1</code>");

  for (const line of lines) {
    if (line.trim().startsWith("```")) {
      if (inCode) out.push("</pre>");
      else out.push("<pre>");
      inCode = !inCode;
      continue;
    }
    if (inCode) {
      out.push(escapeHtml(line));
      continue;
    }
    const trimmed = line.trim();
    if (!trimmed) {
      if (inList) {
        out.push("</ul>");
        inList = false;
      }
      continue;
    }
    const heading = trimmed.match(/^(#{1,4})\s+(.*)$/);
    if (heading) {
      if (inList) {
        out.push("</ul>");
        inList = false;
      }
      const level = heading[1].length;
      out.push(`<h${level}>${inline(heading[2])}</h${level}>`);
      continue;
    }
    const bullet = trimmed.match(/^[-*]\s+(.*)$/);
    if (bullet) {
      if (!inList) {
        out.push("<ul>");
        inList = true;
      }
      out.push(`<li>${inline(bullet[1])}</li>`);
      continue;
    }
    if (inList) {
      out.push("</ul>");
      inList = false;
    }
    out.push(`<p>${inline(trimmed)}</p>`);
  }
  if (inList) out.push("</ul>");
  if (inCode) out.push("</pre>");
  return out.join("\n");
}

// Minimal markdown -> Confluence storage format (XHTML).
export function markdownToStorage(markdown) {
  return markdownToHtml(markdown)
    .replace(/<h1>/g, "<h1>")
    .replace(/<pre>/g, '<ac:structured-macro ac:name="code"><ac:plain-text-body><![CDATA[')
    .replace(/<\/pre>/g, "]]></ac:plain-text-body></ac:structured-macro>");
}

export function tokenSet(value) {
  return new Set(
    normalize(value)
      .split(" ")
      .filter((word) => word.length > 3)
  );
}

export function jaccard(a, b) {
  const left = a instanceof Set ? a : tokenSet(a);
  const right = b instanceof Set ? b : tokenSet(b);
  if (!left.size || !right.size) return 0;
  let intersection = 0;
  for (const item of left) if (right.has(item)) intersection += 1;
  return intersection / (left.size + right.size - intersection);
}

export function slugify(value) {
  return normalize(value).replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, "").slice(0, 60) || "story";
}
