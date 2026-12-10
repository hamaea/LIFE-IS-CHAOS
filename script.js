"use strict";

const sections = {
  1: "Begin with the earliest years",
  2: "Move through life one year at a time",
  3: "Follow up when a story opens up",
  4: "Arrive at the present",
  5: "Look ahead",
};

const questions = {
  1: [
    ["", "Where does your story begin? Where were you born, and who was part of your life in those first years?"],
    ["", "What have you been told about your life before you can remember it? Which stories or details have stayed with you?"],
    ["", "What is your earliest memory? About how old were you? What do you remember seeing, hearing, or feeling?"],
  ],
  2: [
    ["Set the scene.", "When you were about [age], where were you living? Who was around you? What did an ordinary day look like?"],
    ["Notice what changed.", "What, if anything, was different from the year before? What stayed the same?"],
    ["Choose a memory.", "Is there one moment from that year you can still picture? What happened, where were you, and who was there? What were you thinking or feeling at the time?"],
    ["Look back.", "Why does that memory stand out now? Does it tell you anything about who you were then or who you were becoming?"],
    ["Move forward.", "What was carrying over into the next year? When you think of yourself at [next age], what’s the first thing that comes to mind?"],
  ],
  3: [
    ["High point.", "What made that moment especially good for you?"],
    ["Low point or challenge.", "What made that period hard? How did you respond, and what helped you get through it?"],
    ["Turning point.", "What was different afterward? Did you recognize the change at the time, or did it become clear later?"],
    ["Loss, health, or regret.", "How did the experience unfold? How did it affect your life in the years that followed?"],
    ["Wisdom, belief, or awe.", "Was there a choice, realization, or experience that changed what you believed or how you acted?"],
  ],
  4: [
    ["", "What does life look like at your current age? What feels new, and what has been part of your life for a long time?"],
    ["", "Looking back over the years you’ve just described, where would you put the chapter breaks? What would you call each chapter?"],
    ["", "Which beliefs or values have stayed with you? Which changed, and when did you begin to notice?"],
    ["", "Is there a theme that connects moments from different ages? Are there parts of your story that pull in another direction?"],
  ],
  5: [
    ["", "What do you imagine the next year of your life might look like?"],
    ["", "What hopes, plans, or commitments do you want to carry into the next chapter?"],
    ["", "Is there a year, period, or memory you’d like to return to before we finish?"],
  ],
};

const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const $ = (id) => document.getElementById(id);
const storageKey = "life-is-chaos.interview.v1";
const setupKey = "setup";
const doneKey = "done";
const freshState = () => ({
  profile: null, answers: {}, followUps: {}, groups: {}, entries: [], step: "1.1", followUp: null, revisit: false, lastPasses: {},
  jobs: {}, removed: {},
});

function loadState() {
  try {
    return JSON.parse(localStorage.getItem(storageKey)) || freshState();
  } catch {
    return freshState();
  }
}

const state = loadState();
state.jobs ??= {};
state.removed ??= {};
let editor = null;
let analyzing = false;
let analysisRequest = null;
let latestMapChanges = new Map();
let storageUnavailable = false;

function persist() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(state));
  } catch {
    storageUnavailable = true;
    $("save-status").textContent = "Browser storage is unavailable. Changes are kept until you close or reload this page.";
  }
}

function status(message) {
  if (!storageUnavailable) $("save-status").textContent = message;
}

$("reset-interview").addEventListener("click", () => {
  if (!window.confirm("Reset this interview? This clears all saved answers, map entries, and notes.")) return;
  analysisRequest?.abort();
  Object.assign(state, freshState());
  latestMapChanges.clear();
  $("map-update").textContent = "";
  $("map-update").hidden = true;
  goTo("1.1", "Interview reset.");
});

function option(text, value) {
  return new Option(text, value);
}

for (const id of ["birth-month", "start-month", "end-month"]) {
  $(id).replaceChildren(option("Unknown", ""), ...monthNames.map((name, index) => option(name, index + 1)));
}

function sectionSteps(section) {
  return questions[section].map((_, index) => ({ section, index, key: `${section}.${index + 1}` }));
}

function route() {
  const steps = [...sectionSteps(1), { key: setupKey }];
  if (state.profile) {
    const { firstAge, currentAge } = state.profile;
    for (let age = firstAge; age <= currentAge;) {
      const end = Math.min(state.groups[age] ?? age, currentAge);
      const count = end === currentAge ? 4 : 5;
      for (let index = 0; index < count; index++) {
        steps.push({ section: 2, index, age, end, key: `2.${index + 1}:${age}` });
      }
      age = end + 1;
    }
    steps.push(...sectionSteps(4), ...sectionSteps(5), { key: doneKey });
  }
  return steps;
}

function currentStep() {
  return route().find((step) => step.key === state.step) ?? { key: setupKey };
}

function followUpChoices() {
  return questions[3].map(([label], index) => option(`3.${index + 1} ${label}`, index));
}

function ageOptions(from, to) {
  return Array.from({ length: to - from + 1 }, (_, index) => option(from + index, from + index));
}

function renderQuestion(focus = false) {
  const step = currentStep();
  const comingFromSetup = step.key === setupKey;
  const finished = step.key === doneKey;
  const following = state.followUp !== null;
  const isAge = step.section === 2;
  const section = following ? 3 : step.section;
  const index = following ? state.followUp : step.index;
  const heading = $("question");

  $("interview-error").hidden = true;
  $("setup").hidden = !comingFromSetup;
  $("response").hidden = comingFromSetup || finished;
  $("back").disabled = step.key === "1.1" && !following;
  $("skip").hidden = comingFromSetup || finished;
  $("next").hidden = finished;
  $("age-tools").hidden = !isAge || following;
  $("follow-up-label").hidden = following || comingFromSetup || finished || section === 5;
  $("revisit-tools").hidden = step.key !== "5.3";
  $("finish-return").hidden = !state.revisit || !isAge;
  $("section-intro").hidden = true;

  if (comingFromSetup || finished) {
    $("section-name").textContent = "";
    heading.textContent = finished ? "Interview complete" : "Place your story in time";
    if (comingFromSetup) {
      $("current-age").value = state.profile?.currentAge ?? "";
      $("first-age").value = state.profile?.firstAge ?? "";
      $("birth-month").value = state.profile?.month ?? "";
      $("birth-day").value = state.profile?.day ?? "";
      syncDay("birth");
    }
  } else {
    const ageLabel = isAge ? (step.age === step.end ? `Age ${step.age}` : `Ages ${step.age}–${step.end}`) : "";
    $("section-name").textContent = `${sections[section]}${ageLabel ? ` · ${ageLabel}` : ""}`;
    const [label, wording] = questions[section][index];
    heading.replaceChildren(`${section}.${index + 1} `);
    if (label) {
      const strong = document.createElement("strong");
      strong.textContent = label;
      heading.append(strong, " ");
    }
    heading.append(wording.replace("[age]", step.age).replace("[next age]", step.end + 1));
    $("response").value = following
      ? state.followUps[step.key]?.[index] ?? ""
      : state.answers[step.key] ?? "";
    if (isAge && index === 0 && !following) {
      $("section-intro").hidden = false;
      $("section-intro").textContent = "Repeat these questions for each age, starting with the earliest age you can place. A year can take one sentence or a longer story. You can skip a year, group years that blur together, or place a memory between two ages.";
    }
    if (following) {
      $("section-intro").hidden = false;
      $("section-intro").textContent = "Use whichever follow-up fits the memory. If one experience spans several years, ask how it began and revisit it when something changes.";
    }
  }

  if (isAge && !following) {
    $("group-end").replaceChildren(...ageOptions(step.age, state.profile.currentAge));
    $("group-end").value = step.end;
    $("skip-year").textContent = step.age === step.end ? "Skip year" : "Skip these years";
  }
  if (!$("follow-up-label").hidden) {
    $("follow-up").replaceChildren(option("Choose a follow-up", ""), ...followUpChoices());
  }
  if (step.key === "5.3") {
    const ages = route().filter((item) => item.section === 2 && item.index === 0);
    $("revisit-age").replaceChildren(...ages.map(({ age, end, key }) =>
      option(age === end ? `Age ${age}` : `Ages ${age}–${end}`, key)));
  }
  if (focus) heading.focus();
}

function syncDay(prefix) {
  const month = Number($(`${prefix}-month`).value);
  const day = $(`${prefix}-day`);
  day.disabled = !month;
  day.max = month ? daysInMonth(month) : 31;
  if (!month) day.value = "";
}

function readNumber(id) {
  return $(id).value === "" ? null : $(id).valueAsNumber;
}

function validInteger(number, min, max) {
  return Number.isInteger(number) && number >= min && number <= max;
}

function saveProfile() {
  const currentAge = readNumber("current-age");
  const firstAge = readNumber("first-age");
  const month = Number($("birth-month").value) || null;
  const day = readNumber("birth-day");
  if (!validInteger(currentAge, 0, 150) || !validInteger(firstAge, 0, currentAge) ||
      (day !== null && !validInteger(day, 1, daysInMonth(month)))) {
    $("interview-error").textContent = "Enter both ages as whole numbers (0–150), starting at or before your current age. If you enter a birth day, use a day in the selected month.";
    $("interview-error").hidden = false;
    return false;
  }
  const now = new Date();
  const asOf = [now.getFullYear(), now.getMonth() + 1, now.getDate()];
  state.profile = { currentAge, firstAge, month, day, asOf };
  return true;
}

function saveResponse() {
  if ($("response").hidden) return;
  const step = currentStep();
  const answer = $("response").value;
  const followUp = state.followUp;
  if (followUp === null) {
    state.answers[state.step] = answer;
  } else {
    state.followUps[state.step] ??= {};
    state.followUps[state.step][followUp] = answer;
  }
  if (step.section === 5) return;

  const source = followUp === null ? step.key : `${step.key}/${followUp}`;
  const previous = state.jobs[source];
  if (!answer.trim() && !previous) return;
  const question = $("question").textContent.trim();
  const ageRange = step.age !== undefined ? { start: step.age, end: step.end } :
    step.key === "4.1" ? { start: state.profile.currentAge, end: state.profile.currentAge } : null;
  if (previous?.answer === answer && previous.question === question &&
      previous.ageRange?.start === ageRange?.start && previous.ageRange?.end === ageRange?.end) return;
  state.jobs[source] = {
    answer, question, ageRange, parent: step.key,
    followUp: followUp !== null || (step.section === 2 && step.index === 3),
    status: "queued",
  };
  queueMicrotask(processAnalysis);
}

function goTo(key, message = "") {
  closeEditor(false);
  state.step = key;
  state.followUp = null;
  if (key === "5.3" || key === doneKey) state.revisit = false;
  persist();
  renderQuestion(true);
  renderMap();
  status(message);
}

function advance({ skip = false, year = false } = {}) {
  const step = currentStep();
  if (step.key === setupKey && !saveProfile()) return;
  if (!skip) saveResponse();
  if (state.followUp !== null) state.lastPasses[step.key] = state.followUp;
  const steps = route();
  const index = steps.findIndex((item) => item.key === step.key);
  const next = year
    ? steps.slice(index + 1).find((item) => item.age !== step.age)
    : steps[index + 1];
  if (!next) return;
  if (state.revisit && next.age !== step.age) {
    goTo("5.3", skip ? "" : "Answer saved.");
    return;
  }
  goTo(next.key, skip || step.key === setupKey ? "" : "Answer saved.");
}

$("interview-form").noValidate = true;
$("interview-form").addEventListener("submit", (event) => {
  event.preventDefault();
  advance();
});
$("birth-month").addEventListener("change", () => syncDay("birth"));
$("skip").addEventListener("click", () => advance({ skip: true }));
$("skip-year").addEventListener("click", () => advance({ skip: true, year: true }));
$("back").addEventListener("click", () => {
  const step = currentStep();
  if (state.followUp !== null) {
    goTo(step.key);
    return;
  }
  const steps = route();
  const index = steps.findIndex((item) => item.key === step.key);
  if (index <= 0) return;
  if (state.revisit && steps[index - 1].age !== step.age) {
    goTo("5.3");
    return;
  }
  const previous = steps[index - 1].key;
  goTo(previous);
  if (Object.hasOwn(state.lastPasses, previous)) showFollowUp(state.lastPasses[previous]);
});

$("group-end").addEventListener("change", () => {
  const step = currentStep();
  const draft = $("response").value;
  const end = Number($("group-end").value);
  if (end === step.age) delete state.groups[step.age];
  else state.groups[step.age] = end;
  const key = end === state.profile.currentAge && step.index === 4 ? `2.4:${step.age}` : step.key;
  if (key !== step.key) saveResponse();
  goTo(key);
  if (key === step.key) $("response").value = draft;
});

function showFollowUp(index) {
  state.followUp = index;
  persist();
  renderQuestion(true);
  renderMap();
}

$("follow-up").addEventListener("change", () => {
  if ($("follow-up").value === "") return;
  if ($("response").value.trim()) saveResponse();
  closeEditor(false);
  showFollowUp(Number($("follow-up").value));
});

$("revisit").addEventListener("click", () => {
  saveResponse();
  state.revisit = true;
  goTo($("revisit-age").value);
});

$("finish-return").addEventListener("click", () => {
  saveResponse();
  goTo("5.3");
});

function entryView(entry) {
  const updates = Object.values(entry.updates ?? {});
  const correction = updates.findLast((update) => update.timing !== "unknown" && update.start.age !== null);
  const corrected = correction ? {
    ...entry, type: correction.type, timing: correction.timing, start: correction.start,
    end: correction.end, ongoing: correction.ongoing,
  } : entry;
  const passage = entry.manual?.excerpt ?? entry.excerpt;
  const legacyFollowUp = entry.followUp?.split("/") ?? [];
  const legacyText = state.followUps[legacyFollowUp[0]]?.[legacyFollowUp[1]];
  let significance = !entry.readings || passage !== entry.excerpt
    ? lifeAnalysis.readSignificance([passage, legacyText].filter(Boolean).join(" "))
    : lifeAnalysis.significanceOf(entry.readings);
  for (const update of updates) {
    const reading = lifeAnalysis.significanceOf(update);
    if (reading.value > significance.value) significance = reading;
  }
  return { ...corrected, ...entry.manual, significance };
}

function relatedEntries(source, job) {
  if (!job.followUp) return [];
  return state.entries
    .filter((entry) => entry.source !== source && (
      entry.source === job.parent ||
      (job.ageRange && entry.ageRange?.start === job.ageRange.start) ||
      (!entry.source && job.ageRange && entry.start.age === job.ageRange.start)
    ))
    .sort((a, b) => Number(b.source === job.parent) - Number(a.source === job.parent) ||
      Number(b.source?.startsWith("2.3:")) - Number(a.source?.startsWith("2.3:")))
    .slice(0, 3)
    .map((entry) => {
      const view = entryView(entry);
      return {
        id: view.id, label: view.label, quote: view.excerpt.slice(0, 500), type: view.type,
        timing: view.timing, start: view.start, end: view.end, ongoing: view.ongoing,
      };
    });
}

function applyProposals(source, job, proposals) {
  const originals = state.entries.filter((entry) => entry.source === source);
  const retained = new Set();
  const changes = [];
  for (const entry of state.entries) {
    if (entry.updates) delete entry.updates[source];
  }
  for (const proposal of proposals) {
    const { existingId, label, quote, type, timing, start, end, ongoing, significance } = proposal;
    if (existingId) {
      const target = state.entries.find((entry) => entry.id === existingId);
      if (target) {
        target.updates ??= {};
        const earlier = target.updates[source];
        target.updates[source] = earlier ? {
          ...(timing === "unknown" ? earlier : proposal),
          significance: significance.value > earlier.significance.value ? significance : earlier.significance,
        } : proposal;
        changes.push({ action: "Updated", entry: target });
      }
      continue;
    }
    if (state.removed[source]?.some((item) => item.quote === quote || item.label === label)) continue;
    const match = originals.find((entry) => !retained.has(entry.id) && (entry.excerpt === quote || entry.label === label));
    if (changes.some(({ entry }) => entry.source === source && (entry.excerpt === quote || entry.label === label))) continue;
    const payload = {
      source, ageRange: job.ageRange, label, excerpt: quote, type, timing, start, end, ongoing,
      readings: { significance },
    };
    const entry = match ? Object.assign(match, payload) : { id: globalThis.crypto.randomUUID(), ...payload };
    if (!match) state.entries.push(entry);
    retained.add(entry.id);
    changes.push({ action: match ? "Updated" : "Added", entry });
  }
  state.entries = state.entries.filter((entry) => entry.source !== source || retained.has(entry.id) || entry.manual);
  return changes.filter(({ entry }, index) => changes.findIndex((item) => item.entry.id === entry.id) === index);
}

async function requestEntries(context, signal) {
  if (!context.answer.trim()) return [];
  if (window.location.protocol === "file:") {
    return lifeAnalysis.validateProposals(lifeAnalysis.inferLocally(context), context);
  }
  const response = await fetch("/api/entries", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(context),
    signal: AbortSignal.any([signal, AbortSignal.timeout(35000)]),
  });
  if (!response.ok) throw new Error("Analysis failed");
  const { entries } = await response.json();
  return lifeAnalysis.validateProposals(entries, context);
}

async function processAnalysis() {
  if (analyzing) return;
  analyzing = true;
  try {
    let pending;
    while ((pending = Object.entries(state.jobs).find(([, job]) => job.status === "queued"))) {
      const [source, job] = pending;
      analysisRequest = new AbortController();
      showAnalysisStatus();
      try {
        const context = {
          question: job.question, answer: job.answer, ageRange: job.ageRange,
          followUp: job.followUp, related: relatedEntries(source, job),
        };
        const proposals = await requestEntries(context, analysisRequest.signal);
        if (state.jobs[source] !== job) continue;
        const changes = applyProposals(source, job, proposals);
        job.status = "done";
        const message = changes.map(({ action, entry }) => {
          const view = entryView(entry);
          return `${action}: ${view.label} · ${entryTiming(view)}`;
        }).join("\n");
        if (message) {
          latestMapChanges = new Map(changes.map(({ action, entry }) => [entry.id, action]));
          $("map-update").textContent = message;
          $("map-update").hidden = false;
        }
      } catch {
        if (state.jobs[source] !== job) continue;
        job.status = "error";
      }
      persist();
      renderMap();
    }
  } finally {
    analysisRequest = null;
    analyzing = false;
    showAnalysisStatus();
  }
}

function showAnalysisStatus() {
  const issues = $("analysis-issues");
  const rows = [];
  if (Object.values(state.jobs).some(({ status }) => status === "queued")) {
    const row = document.createElement("li");
    row.textContent = "Updating the map…";
    rows.push(row);
  }
  for (const [source, job] of Object.entries(state.jobs)) {
    if (job.status !== "error") continue;
    const row = document.createElement("li");
    const age = job.ageRange?.start;
    const context = `${job.question.split(" ")[0]}${age === undefined ? "" : ` · age ${age}`}`;
    row.append(`Answer ${context} saved. Map analysis failed. `, listButton("Retry", `analysis for answer ${context}`, () => {
      job.status = "queued";
      persist();
      processAnalysis();
    }));
    rows.push(row);
  }
  issues.replaceChildren(...rows);
  issues.hidden = rows.length === 0;
}

function daysInMonth(month, year) {
  if (month === 2 && year !== undefined) {
    return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28;
  }
  return [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
}

const turn = 2 * Math.PI;
const modulo = (value, base = 1) => ((value % base) + base) % base;
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

function calendarPhase(month, day = 1) {
  return (month + (day - 1) / daysInMonth(month)) / 12;
}

function calendar() {
  const profile = state.profile;
  if (!profile) return null;
  const now = new Date();
  const [year, month, day] = profile.asOf ?? [now.getFullYear(), now.getMonth() + 1, now.getDate()];
  const birthMonth = profile.month ?? 12;
  const birthDay = profile.month ? profile.day ?? 1 : 1;
  const birthYear = year - profile.currentAge - Number(month < birthMonth || (month === birthMonth && day < birthDay));
  const birthPhase = calendarPhase(birthMonth, birthDay);
  const present = now.getFullYear() - birthYear + (calendarPhase(now.getMonth() + 1, now.getDate()) - birthPhase);
  return { birthAngle: modulo(birthPhase), birthYear, birthMonth, birthDay, present: Math.max(0, present) };
}

function dateAt(date, clock) {
  if (!date.month) return date.age;
  return date.age + modulo(modulo(calendarPhase(date.month, date.day ?? 1)) - clock.birthAngle);
}

function spanFor(entry, clock) {
  if (!clock || isUndated(entry)) return null;
  const start = dateAt(entry.start, clock);
  if (entry.type === "moment") {
    const midpoint = entry.start.month ? start : (start + Math.min(start + 1, clock.present)) / 2;
    return { start: midpoint, end: midpoint, point: true };
  }
  const last = entry.end;
  const end = entry.ongoing ? clock.present : dateAt(last, clock) + Number(Boolean(last.month && !last.day)) / 12;
  const lastVisible = Math.min(end, clock.present);
  return { start, end: lastVisible, point: lastVisible === start, ongoing: entry.ongoing };
}

const dateFromForm = (prefix) => ({
  age: readNumber(`${prefix}-age`),
  month: Number($(`${prefix}-month`).value) || null,
  day: readNumber(`${prefix}-day`),
});

function readEntry() {
  return {
    id: editor.id,
    excerpt: $("excerpt").value.trim(),
    label: $("entry-label").value.trim(),
    type: $("entry-type").value,
    timing: $("timing").value,
    start: dateFromForm("start"),
    end: dateFromForm("end"),
    ongoing: $("entry-type").value === "period" && $("ongoing").checked,
  };
}

function fillDate(prefix, date) {
  $(`${prefix}-age`).value = date?.age ?? "";
  $(`${prefix}-month`).value = date?.month ?? "";
  $(`${prefix}-day`).value = date?.day ?? "";
  syncDay(prefix);
}

function openEditor(entry) {
  editor = { id: entry.id };
  $("excerpt").value = entry.excerpt;
  $("entry-label").value = entry.label;
  $("entry-type").value = entry.type;
  $("timing").value = entry.timing;
  fillDate("start", entry.start);
  fillDate("end", entry.end);
  $("ongoing").checked = entry.ongoing;
  $("entry-form").hidden = false;
  updatePreview();
  $("entry-label").focus();
}

function closeEditor(refresh = true) {
  editor = null;
  $("entry-form").hidden = true;
  if (refresh) renderMap();
}

function dateError(date, clock) {
  if (date.age !== null && !validInteger(date.age, 0, clock ? Math.floor(clock.present) : 150)) {
    return "Use a whole age from birth through the current age.";
  }
  if (date.day !== null) {
    const year = clock && date.age !== null
      ? clock.birthYear + date.age + Number(date.month < clock.birthMonth ||
        (date.month === clock.birthMonth && date.day < clock.birthDay))
      : undefined;
    if (!validInteger(date.day, 1, daysInMonth(date.month, year))) {
      return "Use a day that exists in the selected calendar month.";
    }
  }
  return "";
}

function entryError(entry, clock) {
  if (entry.timing === "unknown") return "";
  if (entry.type === "period" && entry.start.age !== null && !entry.ongoing && entry.end.age === null) {
    return "Enter an end age, mark this period ongoing, or mark timing unknown.";
  }
  const dateIssue = dateError(entry.start, clock) ||
    (entry.type === "period" && !entry.ongoing ? dateError(entry.end, clock) : "");
  if (dateIssue) return dateIssue;
  if (!clock || entry.start.age === null) return "";
  const span = spanFor(entry, clock);
  if (span.start > clock.present) return "Choose a start on or before the present.";
  if (entry.type === "period" && !entry.ongoing &&
      (entry.end.age < entry.start.age || span.end < span.start)) {
    return "Choose an end on or after the start.";
  }
  if (entry.type === "period" && !entry.ongoing && dateAt(entry.end, clock) > clock.present) {
    return "Choose an end on or before the present, or mark this period ongoing.";
  }
  return "";
}

function updatePreview() {
  if (!editor) return;
  const entry = readEntry();
  const period = entry.type === "period";
  const unknown = entry.timing === "unknown";
  $("start-legend").textContent = period ? "Start" : "When it happened";
  $("start-fields").hidden = unknown;
  $("ongoing-label").hidden = unknown || !period;
  $("end-fields").hidden = unknown || !period || entry.ongoing;
  const stored = state.entries.find(({ id }) => id === entry.id);
  const { significance } = entryView({ ...stored, manual: entry });
  const width = `Line width · ${lifeAnalysis.strokeWidth(significance.value).toFixed(2)} units`;
  $("entry-evidence").textContent = significance.quote ? `${width} · “${significance.quote}”` : `${width} · baseline`;
  $("entry-evidence").hidden = false;
  $("entry-error").textContent = entryError(entry, calendar());
  $("save-entry").disabled = Boolean($("entry-error").textContent);
  renderSpiral();
}

$("cancel-entry").addEventListener("click", () => {
  closeEditor();
  $("map-title").focus();
});
$("entry-form").addEventListener("input", (event) => {
  if (event.target.id === "start-month") syncDay("start");
  if (event.target.id === "end-month") syncDay("end");
  updatePreview();
});
$("entry-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const draft = readEntry();
  if (!draft.excerpt || !draft.label) {
    $("entry-error").textContent = "Enter some wording and a short label.";
    return;
  }
  if (entryError(draft, calendar())) return;
  const entry = state.entries.find(({ id }) => id === draft.id);
  if (!entry) return;
  const { id, ...fields } = draft;
  entry.manual = fields;
  persist();
  closeEditor();
  $("map-title").focus();
  status("Map entry saved.");
});

function smooth(value) {
  const t = clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
}

const momentRadius = 1 / 24;
const initialRadius = 1;
const pitch = 2;

function edgeEase(span) {
  return span.point ? momentRadius : Math.min(1 / 12, (span.end - span.start) / 3);
}

function strengthAt(span, time) {
  const easing = edgeEase(span);
  if (span.point) return smooth(1 - Math.abs(time - span.start) / easing);
  if (time < span.start || time > span.end || easing <= 0) return 0;
  const inStrength = smooth((time - span.start) / easing);
  return span.ongoing ? inStrength : Math.min(inStrength, smooth((span.end - time) / easing));
}

function widthAt(entries, time) {
  let rating = 0;
  for (const { span, significance } of entries) {
    rating = Math.max(rating, strengthAt(span, time) * significance);
  }
  return lifeAnalysis.strokeWidth(rating);
}

function boundaries(time, birthAngle, width) {
  const angle = turn * (time + birthAngle);
  const radius = initialRadius + pitch * time;
  const sine = Math.sin(angle);
  const cosine = Math.cos(angle);
  const x = radius * sine;
  const y = -radius * cosine;
  const dx = pitch * sine + turn * radius * cosine;
  const dy = -pitch * cosine + turn * radius * sine;
  const scale = width / (2 * Math.hypot(dx, dy));
  return [[x - dy * scale, y + dx * scale], [x + dy * scale, y - dx * scale]];
}

function pair([x, y]) {
  return `${x.toFixed(6)} ${y.toFixed(6)}`;
}

function samplesFor(end, entries) {
  const count = Math.ceil(end * 120);
  const times = new Set(Array.from({ length: count + 1 }, (_, index) => end * index / count));
  for (const { span } of entries) {
    const easing = edgeEase(span);
    const edges = span.point ? [span.start - easing, span.start, span.start + easing]
      : [span.start, span.start + easing, span.end - easing, span.end];
    for (const time of edges) {
      if (time > 0 && time < end) times.add(time);
    }
  }
  return [...times].sort((first, second) => first - second);
}

function curveControls(from, firstThird, secondThird, to) {
  const first = firstThird.map((coordinate, axis) => 27 * coordinate - 8 * from[axis] - to[axis]);
  const second = secondThird.map((coordinate, axis) => 27 * coordinate - from[axis] - 8 * to[axis]);
  return [
    first.map((coordinate, axis) => (2 * coordinate - second[axis]) / 18),
    second.map((coordinate, axis) => (2 * coordinate - first[axis]) / 18),
  ];
}

function ribbon(clock, entries) {
  if (clock.present <= 0) return "";
  const times = samplesFor(clock.present, entries);
  const at = (time) => boundaries(time, clock.birthAngle, widthAt(entries, time));
  const birth = at(0);
  let previous = birth;
  const outer = [];
  const inner = [];
  for (let index = 1; index < times.length; index += 1) {
    const start = times[index - 1];
    const end = times[index];
    const third = (end - start) / 3;
    const first = at(start + third);
    const second = at(end - third);
    const next = at(end);
    const outside = curveControls(previous[0], first[0], second[0], next[0]);
    const inside = curveControls(next[1], second[1], first[1], previous[1]);
    outer.push(`C${pair(outside[0])} ${pair(outside[1])} ${pair(next[0])}`);
    inner.push(`C${pair(inside[0])} ${pair(inside[1])} ${pair(previous[1])}`);
    previous = next;
  }
  return `M${pair(birth[0])}${outer.join("")}L${pair(previous[1])}${inner.reverse().join("")}Z`;
}
const svgNamespace = "http://www.w3.org/2000/svg";
function svgElement(name, attributes, content = "") {
  const element = document.createElementNS(svgNamespace, name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  if (content) element.textContent = content;
  return element;
}

function drawMonthLabels(extent) {
  const radius = extent * 0.85;
  $("month-labels").replaceChildren(...months.map((month, index) => {
    const angle = (index + 1) / 12 * turn;
    return svgElement("text", {
      x: radius * Math.sin(angle), y: -radius * Math.cos(angle),
      "text-anchor": "middle", "dominant-baseline": "central", "font-size": extent * 0.07,
    }, month);
  }));
}

function formatDate(date) {
  if (date.age === null) return "Unknown age";
  return `Age ${date.age}${date.month ? `, ${months[date.month - 1]}${date.day ? ` ${date.day}` : ""}` : ""}`;
}

function entryTiming(entry) {
  if (isUndated(entry)) return "Undated";
  if (entry.type === "moment" && !entry.start.month) return `around age ${entry.start.age} · month unknown`;
  const start = formatDate(entry.start);
  const end = entry.type === "period" ? ` – ${entry.ongoing ? "ongoing" : formatDate(entry.end)}` : "";
  return `${start}${end}${entry.timing === "approximate" ? " (approx.)" : ""}`;
}

function isUndated(entry) {
  return entry.timing === "unknown" || entry.start.age === null;
}

function listButton(text, label, action) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = text;
  button.setAttribute("aria-label", `${text} ${label}`);
  button.addEventListener("click", action);
  return button;
}

function displayEntries(id, entries, clock) {
  const container = $(id);
  container.hidden = entries.length === 0;
  container.querySelector("ul").replaceChildren(...entries.map((entry) => {
    const item = document.createElement("li");
    const name = document.createElement("strong");
    const action = latestMapChanges.get(entry.id);
    name.textContent = action ? `${action}: ${entry.label}` : entry.label;
    const canInspect = Boolean(drawable(entry, clock));
    const location = canInspect || isUndated(entry) ? "" : clock ? " · Check timing" : " · Awaiting age setup";
    item.append(name, ` · ${entryTiming(entry)}${location}`, document.createElement("br"));
    item.append(
      listButton("Edit", entry.label, () => openEditor(entry)),
      listButton("Remove", entry.label, () => {
        if (!window.confirm(`Remove “${entry.label}” from the map?`)) return;
        if (entry.source) {
          const stored = state.entries.find(({ id }) => id === entry.id);
          state.removed[entry.source] ??= [];
          state.removed[entry.source].push({ quote: stored.excerpt, label: stored.label });
        }
        state.entries = state.entries.filter(({ id }) => id !== entry.id);
        latestMapChanges.delete(entry.id);
        if (editor?.id === entry.id) closeEditor(false);
        persist();
        renderMap();
        $("map-title").focus();
        status("Map entry removed.");
      }),
    );
    return item;
  }));
}

function drawable(entry, clock) {
  return !entryError(entry, clock) && spanFor(entry, clock);
}

function renderSpiral() {
  const clock = calendar();
  const draft = editor ? readEntry() : null;
  const draftValid = draft && !entryError(draft, clock);
  const draftHasSpan = draft && drawable(draft, clock);
  const entries = state.entries.map((entry) =>
    draftValid && entry.id === draft.id ? entryView({ ...entry, manual: draft }) : entryView(entry));
  const drawing = entries.flatMap((entry) => {
    const span = drawable(entry, clock);
    if (!span || span.start > clock.present) return [];
    return [{ span, significance: entry.significance.value }];
  });
  const extent = Math.max(5, (initialRadius + pitch * (clock?.present ?? 0) + 1.8) / 0.74);
  $("spiral").setAttribute("viewBox", `${-extent} ${-extent} ${2 * extent} ${2 * extent}`);
  drawMonthLabels(extent);
  const shaped = drawing.filter(({ significance }) => significance > 0);
  $("spiral-line").setAttribute("d", clock ? ribbon(clock, shaped) : "");
  $("map-caption").textContent = !clock
    ? "The spiral starts after you enter your age and birth timing."
    : state.profile.month
      ? `Birth begins in ${monthNames[state.profile.month - 1]}${state.profile.day ? ` on day ${state.profile.day}.` : " at the start of the month (approx.)."} The line ends at the present.`
      : "Birth starts at 12 o’clock (approx.). The line ends at the present.";
  $("spiral-description").textContent = `Calendar months arranged clockwise. ${$("map-caption").textContent} ${drawing.length} visible map ${drawing.length === 1 ? "entry" : "entries"}.`;
  $("preview-status").hidden = !draft;
  if (draft) {
    $("preview-status").textContent = $("entry-error").textContent
      ? "Preview unavailable until the timing is complete."
      : draftHasSpan
        ? `Preview · ${draft.label || "Map entry"} · ${entryTiming(draft)}`
        : draft.timing === "unknown" || draft.start.age === null
          ? "Preview · This entry will appear in Undated entries."
          : "Preview · This entry will appear on the spiral after age setup.";
  }
}

function renderMap() {
  const clock = calendar();
  const entries = state.entries.map(entryView);
  displayEntries("dated-entries", entries.filter((entry) => !isUndated(entry)), clock);
  displayEntries("undated-entries", entries.filter(isUndated), null);
  showAnalysisStatus();
  const notes = ["5.1", "5.2", "5.3"].map((key) => state.answers[key]?.trim()).filter(Boolean);
  $("future-notes").hidden = notes.length === 0;
  $("future-notes").querySelector("ul").replaceChildren(...notes.map((note) => {
    const item = document.createElement("li");
    item.textContent = note;
    return item;
  }));
  renderSpiral();
}

renderQuestion();
renderMap();
processAnalysis();
