"use strict";

// Shared by the local server and the standalone browser preview.
(() => {
  const emptyDate = () => ({ age: null, month: null, day: null });
  const normalize = (text) => text.trim().replace(/[’‘]/g, "'").replace(/\s+/g, " ");
  const monthNames = "january february march april may june july august september october november december".split(" ");
  const smallNumbers = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
  const tens = "twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
  const numberPattern = `(?:\\d{1,3}|${tens.join("|")})(?:[- ](?:${smallNumbers.slice(1, 10).join("|")}))?|${smallNumbers.join("|")}`;
  const agePattern = `(?:${numberPattern})\\b`;
  const rangePattern = new RegExp(`\\b(?:from|between)\\s+(?:age[s]?\\s+)?(${agePattern})\\s+(?:to|through|and|until|–|-)\\s+(?:age\\s+)?(${agePattern})`, "i");
  const singlePattern = new RegExp(`\\b(?:at(?: age)?|age[d]?|about age|when I was|when we were|I was|I turned|I had just turned)\\s+(?:(?:about|around|almost|roughly|only)\\s+)?(${agePattern})`, "i");
  const monthPattern = new RegExp(`\\b(?:in|on|around|during|that|last|the following)\\s+(${monthNames.join("|")})(?:\\s+(\\d{1,2})(?:st|nd|rd|th)?)?\\b`, "i");
  const intense = /\b(?:(?:I (?:was|felt)|I [^.!?;]{1,95}?\band (?:was|felt)) (?:absolutely |utterly |completely |so |ridiculously |incredibly )?(?:terrified|devastated|ecstatic|overjoyed|elated|heartbroken|overwhelmed(?: with joy| by grief)|proud)|I (?:couldn't|could not) stop (?:crying|laughing)|I (?:cried|sobbed) (?:the whole|all the way|all the way through|for hours|all night)[^.!?;]*)\b/i;
  const feeling = /\bI (?:was|felt) (?:really |very |so )?(?:scared|sad|happy|delighted|excited|relieved|angry|ashamed|anxious)\b/i;
  const significanceLevels = [
    [10, /\b(?:changed (?:the course of my life|my life|who I am)|shaped who I am|made me who I am|(?:it|that|this) is the reason I (?:became|chose|devoted my life to)|I still (?:live|make decisions) by (?:that|this|it))\b[^.!?;]*/i],
    [8, /\b(?:I still (?:use|practice|do|follow|teach|apply) [^.!?;]{1,100}\b(?:every (?:day|week|month)|whenever|all the time)\b|I (?:use|practice|do|follow|teach|apply) [^.!?;]{1,100}\b(?:every (?:day|week|month)|whenever)\b|changed (?:what I wanted to do|how I (?:live|think|act|teach|see myself|approach)|what I believe)|I have carried it with me ever since)\b[^.!?;]*/i],
    [6, /\b(?:I still (?:use|practice|believe|live by|teach|apply|rely on|turn to) (?!never\b)[^.!?;]+|(?:it|that|this|the experience) still (?:matters to me|guides me|helps me)|I (?:still )?(?:value|hold on to) (?:that|this) (?:lesson|habit|practice|belief))\b[^.!?;]*/i],
    [4, /\b(?:I still think about (?:it|that|this|the (?:moment|experience))\b(?![^.!?;]*\b(?:rarely|occasionally|sometimes|once in a while|now and then)\b)|(?:it|that|this) still reminds me of|I still (?:go back|return) to (?:it|that|this) when)\b[^.!?;]*/i],
    [2, /\b(?:I (?:still )?(?:occasionally|sometimes) think about [^.!?;]+|I still think about [^.!?;]+\b(?:occasionally|sometimes|once in a while|now and then)|(?:it|that|this) means a little more to me now)\b[^.!?;]*/i],
  ];
  const memory = /\b(?:remember|recall|can still (?:see|picture|hear)|still use|died|passed away|moved away|moved out|moved to|lost|broke|got married|graduated|first time|carried|fixed|cried|sobbed|met|won|started|quit|left|taught|gave birth|felt|terrified)\b/i;
  const recurring = /\b(?:lived|worked|stayed|studied|attended|trained|practiced|volunteered|for (?:years|months)|every day|ever since|still work|still live)\b/i;
  const future = /\b(?:I (?:hope|plan|want|intend) to|I (?:will|'ll) |next year I)\b/i;

  function parseAge(text) {
    const lower = text.toLowerCase();
    if (/^\d+$/.test(lower)) return Number(lower);
    if (smallNumbers.includes(lower)) return smallNumbers.indexOf(lower);
    const [decade, digit] = lower.split(/[- ]/);
    return (tens.indexOf(decade) + 2) * 10 + (digit ? smallNumbers.indexOf(digit) : 0);
  }

  function explicitTiming(text) {
    const range = text.match(rangePattern);
    const age = text.match(singlePattern);
    const month = text.match(monthPattern);
    const start = emptyDate();
    const end = emptyDate();
    if (range) {
      start.age = parseAge(range[1]);
      end.age = parseAge(range[2]);
    } else if (age) start.age = parseAge(age[1]);
    if (month) {
      start.month = monthNames.indexOf(month[1].toLowerCase()) + 1;
      if (month[2]) start.day = Number(month[2]);
    }
    return { start, end, stated: Boolean(range || age || month), range: Boolean(range) };
  }

  function readSignificance(text) {
    const clean = text.replace(/[’‘]/g, "'");
    const clauses = clean.split(/[.!?;\n]+|\b(?:but|although|whereas)\b/i);
    for (const [value, pattern] of significanceLevels) {
      const quote = clauses.flatMap((clause) => {
        if (/\b(?:never|no longer|rarely|hardly ever)\b/i.test(clause) ||
            /\b(?:didn't|did not|doesn't|does not|don't|do not)\s+(?:really\s+)?(?:change|shape|think about|use|matter)\b/i.test(clause)) return [];
        const candidate = clause.match(pattern)?.[0].trim();
        return candidate ? [candidate] : [];
      })[0];
      if (quote) {
        return { value, quote };
      }
    }
    return { value: 0, quote: null };
  }

  function significanceOf(entry) {
    if (entry?.significance) return entry.significance;
    const legacy = entry?.thickness;
    return legacy?.quote
      ? { value: Math.min(10, Math.max(0, (legacy.value - 0.2) / 0.6 * 10)), quote: legacy.quote }
      : { value: 0, quote: null };
  }

  const strokeWidth = (rating) => 0.1 + 1.8 * Math.pow(Math.min(10, Math.max(0, rating)) / 10, 1.55);

  function labelFor(text) {
    const trimmed = text
      .replace(/^(?:when (?:I|we) was [^,]+,\s*|at [^,]+,\s*)/i, "")
      .replace(/^(?:I remember |I recall |I can still picture |I |We )/i, "")
      .replace(/[.!?]+$/, "");
    const words = trimmed.split(/\s+/);
    const label = words.slice(0, 9).join(" ");
    return label.charAt(0).toUpperCase() + label.slice(1) + (words.length > 9 ? "…" : "");
  }

  function inferLocally({ answer, ageRange, related, followUp }) {
    const pieces = answer.match(/[^.!?]+[.!?]*/g)?.map((part) => part.trim()).filter(Boolean) ?? [];
    const candidates = related ?? [];
    const relatedEntry = candidates.length === 1 ? candidates[0] : null;
    const groups = [];
    for (const piece of pieces) {
      const last = groups.at(-1);
      const dates = explicitTiming(piece);
      if (last && !dates.stated && /^(?:I (?:still|felt|cried|sobbed|was)|It |That |But )/i.test(piece)) {
        last.push(piece);
      } else groups.push([piece]);
    }
    return groups.flatMap((parts) => {
      const passage = parts.join(" ");
      const first = parts[0];
      const dates = explicitTiming(passage);
      const significance = readSignificance(passage);
      const hasCue = significance.quote || intense.test(passage) || feeling.test(passage);
      const existing = followUp && relatedEntry && (hasCue || /\b(?:it|that|he|she|then|afterward)\b/i.test(first))
        ? relatedEntry : null;
      if (future.test(first.replace(/[’‘]/g, "'")) && !dates.stated) return [];
      if (!existing && !dates.range && !memory.test(passage) && !hasCue) return [];
      const unclear = /\b(?:I (?:don't|do not|can't|cannot) remember when|no idea (?:how old|when)|not sure when|years? (?:earlier|later)|long before|some other year)\b/i.test(passage.replace(/[’‘]/g, "'"));
      const age = ageRange?.start === ageRange?.end ? ageRange?.start : null;
      const contextualAge = !unclear && !existing && age !== undefined ? age : null;
      const start = { ...dates.start, age: dates.start.age ?? contextualAge ?? null };
      const ongoing = /\b(?:ever since|still work|still live)\b/i.test(first) && recurring.test(first);
      const type = dates.range || ongoing || (existing && !dates.stated) ? existing && !dates.stated ? existing.type : "period" : "moment";
      return [{
        existingId: existing?.id ?? null,
        label: existing?.label || labelFor(first),
        quote: first,
        type,
        timing: dates.stated && start.age !== null
          ? (/\b(?:about|around|almost|roughly)\b/i.test(passage) || dates.start.age === null ? "approximate" : "known")
          : start.age !== null ? "approximate" : "unknown",
        start,
        end: dates.end,
        ongoing,
        significance,
      }];
    });
  }

  function cleanDate(date) {
    if (!date || typeof date !== "object") return emptyDate();
    const valid = (n, low, high) => Number.isInteger(n) && n >= low && n <= high ? n : null;
    const month = valid(date.month, 1, 12);
    const days = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    return { age: valid(date.age, 0, 150), month, day: valid(date.day, 1, days[month - 1]) };
  }

  function validateProposals(proposals, { answer, related = [] }) {
    if (!Array.isArray(proposals)) throw new Error("Invalid map response");
    const quoted = (quote) => typeof quote === "string" && normalize(quote) &&
      normalize(answer).includes(normalize(quote)) ? quote.trim() : null;
    function value(reading, baseline, max) {
      const quote = quoted(reading?.quote);
      const number = quote && Number.isFinite(reading?.value) ? Math.min(max, Math.max(baseline, reading.value)) : baseline;
      return { value: number, quote: number > baseline ? quote : null };
    }
    return proposals.slice(0, 12).flatMap((entry) => {
      if (!entry || typeof entry.label !== "string" || !entry.label.trim()) return [];
      const quote = quoted(entry.quote);
      if (!quote) return [];
      const existingId = related.some(({ id }) => id === entry.existingId) ? entry.existingId : null;
      const type = entry.type === "period" ? "period" : "moment";
      const start = cleanDate(entry.start);
      const end = cleanDate(entry.end);
      const ongoing = type === "period" && entry.ongoing === true;
      const known = start.age !== null && (type === "moment" || ongoing || (end.age !== null && end.age >= start.age));
      const timing = !known || entry.timing === "unknown" ? "unknown" : entry.timing === "known" ? "known" : "approximate";
      return [{
        label: entry.label.trim().slice(0, 100), existingId, quote, type, timing, start, end, ongoing,
        significance: value(significanceOf(entry), 0, 10),
      }];
    });
  }

  globalThis.lifeAnalysis = { inferLocally, validateProposals, readSignificance, significanceOf, strokeWidth };
})();
