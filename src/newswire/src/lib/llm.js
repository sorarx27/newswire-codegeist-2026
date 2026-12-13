import { chat } from "@forge/llm";
import { MODEL_SMART } from "./constants";
import { extractJson } from "./text";

function contentToText(content) {
  if (Array.isArray(content)) return content.map((part) => part.text || "").join("\n");
  return content || "";
}

export async function ask({ system, user, model = MODEL_SMART, maxTokens = 2200 }) {
  const response = await chat({
    model,
    messages: [
      ...(system ? [{ role: "system", content: system }] : []),
      { role: "user", content: user },
    ],
    max_completion_tokens: maxTokens,
  });
  return contentToText(response.choices?.[0]?.message?.content);
}

export async function askJson(options) {
  const opts = { maxTokens: 4000, ...options };
  let lastError;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const text = await ask(opts);
    try {
      return extractJson(text);
    } catch (error) {
      lastError = error;
      console.log(`LLM JSON parse failed (attempt ${attempt + 1}): ${String(error).slice(0, 200)} :: ${String(text).slice(0, 400)}`);
      if (attempt === 0) {
        opts.user = `${options.user}\n\nIMPORTANT: Your previous reply was not valid JSON. Return ONLY the JSON object, no prose, no code fences.`;
      }
    }
  }
  throw lastError;
}
