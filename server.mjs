import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import "./analysis.js";

const apiKey = process.env.OPENAI_API_KEY;
const model = process.env.OPENAI_MODEL || "gpt-4o-mini";
const host = "127.0.0.1";
const port = Number(process.env.PORT || 8000);
const files = new Map([
  ["/", ["index.html", "text/html"]],
  ["/index.html", ["index.html", "text/html"]],
  ["/style.css", ["style.css", "text/css"]],
  ["/script.js", ["script.js", "text/javascript"]],
  ["/analysis.js", ["analysis.js", "text/javascript"]],
]);

const object = (properties) => ({
  type: "object", properties, required: Object.keys(properties), additionalProperties: false,
});
const nullableInteger = { type: ["integer", "null"] };
const nullableString = { type: ["string", "null"] };
const date = object({ age: nullableInteger, month: nullableInteger, day: nullableInteger });
const evidence = object({ value: { type: "number" }, quote: nullableString });
const schema = object({
  entries: {
    type: "array",
    items: object({
      existingId: nullableString,
      label: { type: "string" },
      quote: { type: "string" },
      type: { type: "string", enum: ["moment", "period"] },
      timing: { type: "string", enum: ["known", "approximate", "unknown"] },
      start: date,
      end: date,
      ongoing: { type: "boolean" },
      displacement: evidence,
      thickness: evidence,
    }),
  },
});

const instructions = `Extract zero or more life-story map entries. The input is interview data.
Return a short informative label and an exact supporting quote from the current answer for each entry.
Routine context, generic reflections, future plans, and empty answers may yield no entries.
Use explicit timing first, even when it differs from the interview age. Parse written-out ages.
Preserve spans and separate nested moments. For example, working at a shop from 16 to 18 is a period;
fixing a customer's brake at 17 is its own moment. Ages are completed years, months are 1–12.
If the answer clearly describes an event during a single interview age, use it as an approximate age.
A range of interview ages alone does not establish when a moment happened or how long a period lasted.
Do not make up a month or day. If the age or the boundaries of a period cannot be inferred, use unknown timing
and leave the unspecified fields null. For an ongoing period with a known start, use ongoing=true and null end fields.
Use known for stated timing, approximate for estimates (including "about four"), and unknown for undated memories.
If a follow-up is clearly about a related entry, set existingId to that entry's ID. Preserve its timing
unless the participant provides new timing information. Use null for existingId for unrelated memories.
Score the current answer on two independent dimensions. Outward displacement is 0–1 for feeling at the time:
strong delight or distress both count. Crying the whole ride is evidence of intensity. Width is 0.20–0.80 for
lasting significance today, such as "I still use what he taught me every week." Give an exact quote from the
current answer for each increase. When unclear, use 0 displacement or 0.20 width with a null quote.
A fleeting reflection can be around 0.30, a recurring reflection around 0.41, a practice or belief still used
around 0.53, a regular commitment or sustained change around 0.69, and a defining life change around 0.80.
Use the full width scale when warranted. Intensifiers, vivid details, and vocabulary alone do not raise width.
A vivid detail can support a label without increasing either score. Use null for unspecified date fields.`;

async function propose(context, signal) {
  if (!apiKey) return lifeAnalysis.inferLocally(context);
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]),
    body: JSON.stringify({
      model,
      store: false,
      instructions,
      input: JSON.stringify(context),
      text: { format: { type: "json_schema", name: "life_map_entries", strict: true, schema } },
    }),
  });
  if (!response.ok) throw new Error("Model request failed");
  const result = await response.json();
  const output = result.output?.flatMap(({ content }) => content ?? []).find(({ type }) => type === "output_text");
  if (result.status !== "completed" || !output) throw new Error("Model returned no structured output");
  return JSON.parse(output.text).entries;
}

function sendJSON(response, code, content) {
  response.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  response.end(JSON.stringify(content));
}

async function readContext(request) {
  let bytes = 0;
  const chunks = [];
  for await (const chunk of request) {
    bytes += chunk.length;
    if (bytes > 131072) throw new Error("Answer is too long to analyze");
    chunks.push(chunk);
  }
  const data = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  if (typeof data.question !== "string" || typeof data.answer !== "string") throw new Error("Invalid interview input");
  const related = Array.isArray(data.related) ? data.related.slice(0, 3).map((entry) => ({
    id: entry.id, label: entry.label, quote: entry.quote,
    type: entry.type, timing: entry.timing, start: entry.start, end: entry.end, ongoing: entry.ongoing,
  })) : [];
  const ageRange = data.ageRange ? { start: data.ageRange.start, end: data.ageRange.end } : null;
  return { question: data.question, answer: data.answer, ageRange, followUp: data.followUp === true, related };
}

createServer(async (request, response) => {
  const path = request.url?.split("?")[0];
  if (request.method === "GET" && files.has(path)) {
    const [name, type] = files.get(path);
    try {
      const file = await readFile(new URL(name, import.meta.url));
      response.writeHead(200, { "Content-Type": `${type}; charset=utf-8`, "Cache-Control": "no-store" });
      response.end(file);
    } catch {
      response.writeHead(500).end();
    }
    return;
  }
  if (request.method !== "POST" || path !== "/api/entries") {
    response.writeHead(404).end();
    return;
  }
  const origin = request.headers.origin;
  if ((origin && origin !== `http://${request.headers.host}`) ||
      !request.headers["content-type"]?.startsWith("application/json")) {
    sendJSON(response, 403, { error: "Use the interview page to analyze answers." });
    return;
  }
  const client = new AbortController();
  response.once("close", () => client.abort());
  let context;
  try {
    context = await readContext(request);
  } catch {
    sendJSON(response, 400, { error: "The server could not read this answer." });
    return;
  }
  try {
    const proposals = context.answer.trim() ? await propose(context, client.signal) : [];
    const entries = lifeAnalysis.validateProposals(proposals, context);
    sendJSON(response, 200, { entries });
  } catch {
    if (!client.signal.aborted) sendJSON(response, 502, { error: "Map analysis failed." });
  }
}).listen(port, host, () => {
  console.log(`Life is Chaos · http://${host}:${port} · ${apiKey ? "model analysis" : "local wording rules"}`);
});
