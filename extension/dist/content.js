(() => {
  // src/lib/util.js
  function uid() {
    if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
    return `id-${Date.now().toString(36)}-${Math.random().toString(16).slice(2)}`;
  }
  function clip(value, max) {
    const text = String(value || "").trim();
    if (!max || text.length <= max) return text;
    return text.slice(0, max);
  }

  // src/lib/profile.js
  function emptyProfile() {
    return {
      fullName: "",
      firstName: "",
      lastName: "",
      email: "",
      phone: "",
      phoneExtension: "",
      linkedin: "",
      github: "",
      website: "",
      portfolio: "",
      location: "",
      city: "",
      state: "",
      postalCode: "",
      country: "",
      headline: "",
      summary: "",
      skills: [],
      experience: [],
      education: [],
      projects: [],
      certifications: [],
      languages: [],
      savedAnswers: [],
      workAuthorization: "",
      sponsorshipNeeded: "",
      willingToRelocate: "",
      desiredSalary: "",
      earliestStart: ""
    };
  }
  function currentJob(profile) {
    const jobs = profile?.experience || [];
    return jobs.find((job) => job.current) || jobs[0] || null;
  }
  var MONTHS = {
    jan: 0,
    january: 0,
    feb: 1,
    february: 1,
    mar: 2,
    march: 2,
    apr: 3,
    april: 3,
    may: 4,
    jun: 5,
    june: 5,
    jul: 6,
    july: 6,
    aug: 7,
    august: 7,
    sep: 8,
    sept: 8,
    september: 8,
    oct: 9,
    october: 9,
    nov: 10,
    november: 10,
    dec: 11,
    december: 11
  };
  function parseLooseDate(value) {
    const text = String(value || "").trim();
    if (!text || /^(present|current|now|ongoing)$/i.test(text)) return null;
    const monthFirst = text.match(/([A-Za-z]+)\.?\s+(\d{4})/);
    if (monthFirst && MONTHS[monthFirst[1].toLowerCase()] != null) {
      return new Date(Date.UTC(Number(monthFirst[2]), MONTHS[monthFirst[1].toLowerCase()], 1));
    }
    const numeric = text.match(/(\d{1,2})\/(\d{4})/);
    if (numeric) {
      const month = Number(numeric[1]) - 1;
      if (month >= 0 && month <= 11) return new Date(Date.UTC(Number(numeric[2]), month, 1));
    }
    const year = text.match(/\b(19|20)\d{2}\b/);
    if (year) return new Date(Date.UTC(Number(year[0]), 0, 1));
    return null;
  }
  function totalYearsExperience(profile) {
    const spans = [];
    for (const job of profile?.experience || []) {
      const start = parseLooseDate(job.start);
      const end = job.current || !job.end ? /* @__PURE__ */ new Date() : parseLooseDate(job.end);
      if (!start || !end || end < start) continue;
      spans.push([start.getTime(), end.getTime()]);
    }
    if (!spans.length) return null;
    spans.sort((a, b) => a[0] - b[0]);
    const merged = [];
    for (const span of spans) {
      const last = merged[merged.length - 1];
      if (!last || span[0] > last[1]) merged.push([...span]);
      else last[1] = Math.max(last[1], span[1]);
    }
    const ms = merged.reduce((sum, [start, end]) => sum + (end - start), 0);
    const years = ms / (365.25 * 24 * 60 * 60 * 1e3);
    if (!Number.isFinite(years) || years < 0 || years > 70) return null;
    return Math.round(years * 10) / 10;
  }

  // src/lib/matcher.js
  var STOP = /* @__PURE__ */ new Set(["a", "an", "the", "to", "in", "of", "for", "and", "or", "you", "your", "are", "do", "does", "did", "is", "be", "on", "at", "this", "that", "with", "please", "any", "if", "we", "our", "i", "me", "my", "from", "it", "as", "will", "would", "can"]);
  var AUTOCOMPLETE = {
    "given-name": "firstName",
    "family-name": "lastName",
    name: "fullName",
    email: "email",
    tel: "phone",
    "tel-national": "phone",
    url: "website",
    organization: "currentCompany",
    "organization-title": "currentTitle",
    "street-address": "location",
    "address-line1": "location",
    "address-level1": "state",
    "address-level2": "city",
    "postal-code": "postalCode",
    country: "country",
    "country-name": "country"
  };
  var US_STATE_CODES = new Set("AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY".split(" "));
  var CALLING_CODES = {
    "united states": "1",
    "united states of america": "1",
    canada: "1",
    "united kingdom": "44",
    ireland: "353",
    australia: "61",
    "new zealand": "64",
    india: "91",
    germany: "49",
    france: "33",
    netherlands: "31",
    singapore: "65",
    mexico: "52",
    brazil: "55",
    spain: "34",
    italy: "39",
    japan: "81",
    china: "86",
    "south korea": "82",
    philippines: "63"
  };
  var COUNTRY_ALIASES = {
    "united states": ["united states", "united states of america", "usa", "u.s.a.", "u.s."],
    "united kingdom": ["united kingdom", "uk", "great britain", "britain", "england"]
  };
  var RULES = [
    { key: "email", test: /\be-?mail\b|\bemail address\b/i },
    { key: "phoneExtension", test: /\bphone extension\b|\bextension\b|\bext\b/i },
    { key: "phoneDevice", test: /phone device|device type|phone type/i },
    { key: "phoneCode", test: /country phone code|country code|dial(?:ing|ling) code|phone code/i },
    { key: "phoneNumber", test: /\b(phone|mobile|cell|telephone) number\b/i },
    { key: "referral", test: /how did you hear|where did you hear|how did you find|how did you learn/i },
    { key: "phone", test: /\b(phone|mobile|cell|telephone)\b/i, reject: /device|extension|\bext\b|country code|phone code|\bnumber\b/i },
    { key: "linkedin", test: /linkedin/i },
    { key: "github", test: /github/i },
    { key: "portfolio", test: /\bportfolio\b|\bpersonal site\b|\bpersonal website\b/i },
    { key: "website", test: /\b(website|web site|homepage|personal url)\b/i, reject: /linkedin|github/i },
    { key: "firstName", test: /\bfirst name\b|\bgiven name\b|\bfname\b|\bforename\b/i },
    { key: "lastName", test: /\blast name\b|\bfamily name\b|\bsurname\b|\blname\b/i },
    { key: "fullName", test: /\bfull name\b|\byour name\b|\bcandidate name\b|\blegal name\b|\bname\b/i, reject: /user\s?name|company|file name|school|first|last|display name|preferred name/i },
    { key: "city", test: /\bcity\b|\btown\b/i, reject: /capacity|citizenship/i },
    { key: "state", test: /\bstate\b|\bprovince\b|\bregion\b/i, reject: /statement|united states|estate/i },
    { key: "postalCode", test: /\bzip\b|\bpostal\b/i },
    { key: "country", test: /\bcountry\b/i, reject: /country code|phone code|country phone/i },
    { key: "currentTitle", test: /\bjob title\b|\bcurrent title\b|\bposition\b|\brole\b|\btitle\b/i, reject: /description|honorific|salutation/i },
    { key: "currentCompany", test: /\bcurrent company\b|\bcompany name\b|\bemployer\b|\borgani[sz]ation\b|\bcompany\b/i },
    { key: "school", test: /\bschool\b|\buniversity\b|\bcollege\b/i, reject: /\bhigh school diploma\b/i },
    { key: "degree", test: /\bdegree\b|\bfield of study\b|\bmajor\b/i },
    { key: "skills", test: /\bskills\b|\btechnologies\b/i },
    { key: "summary", test: /\bsummary\b|\babout you\b|\bprofessional profile\b|\bobjective\b/i },
    { key: "yearsExperience", test: /years of (professional |work |relevant )?experience|experience in years|\byears\b/i, reject: /describe|tell us|why/i },
    { key: "sponsorship", test: /\bsponsor|\bvisa\b|immigration/i },
    { key: "workAuthorization", test: /authori[sz]ed to work|work authori[sz]ation|legally authori[sz]ed|eligible to work|right to work/i },
    { key: "willingToRelocate", test: /relocat/i },
    { key: "desiredSalary", test: /\bsalary\b|\bcompensation\b|\bpay expectation\b/i, reject: /history/i },
    { key: "earliestStart", test: /start date|available to start|earliest|when can you start/i },
    { key: "location", test: /\blocation\b|\bwhere are you\b|\bcurrent location\b|\baddress\b/i, reject: /email address|ip address|web address/i }
  ];
  function normalizeLabel(value) {
    return String(value || "").replace(/[*]/g, "").replace(/[_./-]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/\s+/g, " ").trim().toLowerCase();
  }
  function tokens(value) {
    return new Set(
      normalizeLabel(value).split(/[^a-z0-9+#.]+/).filter((token) => token && !STOP.has(token) && token.length > 1)
    );
  }
  function similarity(a, b) {
    const left = tokens(a);
    const right = tokens(b);
    if (!left.size || !right.size) return 0;
    let shared = 0;
    for (const token of left) if (right.has(token)) shared += 1;
    if (shared < 2 && shared / Math.max(left.size, right.size) < 0.8) return 0;
    return shared / (left.size + right.size - shared);
  }
  function honorificOptions(descriptor) {
    const options = descriptor.options || [];
    if (!options.length) return false;
    const hits = options.filter((option) => /^(mr|mrs|ms|mx|dr|miss)\.?$/i.test(option.label.trim())).length;
    return hits >= 2;
  }
  function isBlankValue(value) {
    const text = String(value || "").trim();
    return !text || /^(please select|please choose|select(?: one)?|choose(?: one)?|none|n\/a|--+|—+)$/i.test(text);
  }
  function inferredCountry(profile) {
    const explicit = String(profile?.country || "").trim();
    if (explicit) return explicit;
    const state = String(profile?.state || "").trim();
    if (US_STATE_CODES.has(state.toUpperCase())) return "United States";
    const place = `${profile?.location || ""} ${profile?.city || ""}`;
    if (/\b(united states|u\.s\.a\.|u\.s\.|usa)\b/i.test(place)) return "United States";
    if (/\b(united kingdom|great britain|england|scotland|wales)\b/i.test(place)) return "United Kingdom";
    const phone = String(profile?.phone || "").replace(/[^\d+]/g, "");
    if (phone.startsWith("+44")) return "United Kingdom";
    if (phone.startsWith("+91")) return "India";
    if (phone.startsWith("+61")) return "Australia";
    if (phone.startsWith("+49")) return "Germany";
    return "";
  }
  function phoneWithoutExtension(phone) {
    return String(phone || "").replace(/\s*(?:,|;)?\s*(?:ext\.?|extension|\bx)\s*#?\s*\d{1,6}\b.*$/i, "").trim();
  }
  function extensionFrom(profile) {
    const stored = String(profile?.phoneExtension || "").trim();
    if (stored) return stored.replace(/^\D+|\D+$/g, "") || stored;
    const match = String(profile?.phone || "").match(/(?:ext\.?|extension|\bx)\s*#?\s*(\d{1,6})\b/i);
    return match ? match[1] : "";
  }
  function callingDigits(country) {
    const key = String(country || "").trim().toLowerCase();
    return CALLING_CODES[key] || "";
  }
  function nationalNumber(phone, country) {
    const raw = String(phone || "").trim();
    const code = callingDigits(country);
    if (!raw || !code) return raw;
    const digits = raw.replace(/\D/g, "");
    if (digits.length > 10 && digits.startsWith(code)) return digits.slice(code.length);
    return raw;
  }
  function valueFor(key, profile) {
    const job = currentJob(profile);
    const education = profile?.education?.[0];
    const country = inferredCountry(profile);
    switch (key) {
      case "firstName":
        return profile.firstName || "";
      case "lastName":
        return profile.lastName || "";
      case "fullName":
        return profile.fullName || [profile.firstName, profile.lastName].filter(Boolean).join(" ");
      case "email":
        return profile.email || "";
      case "phone":
      case "phoneNumber": {
        const body = phoneWithoutExtension(profile.phone);
        return key === "phoneNumber" ? nationalNumber(body, country) : body;
      }
      case "phoneDevice":
        return profile.phone ? "Mobile" : "";
      case "phoneCode":
        return country;
      case "phoneExtension":
        return extensionFrom(profile);
      case "referral":
        return profile.linkedin ? "LinkedIn" : "";
      case "linkedin":
        return profile.linkedin || "";
      case "github":
        return profile.github || "";
      case "website":
        return profile.website || profile.portfolio || "";
      case "portfolio":
        return profile.portfolio || profile.website || "";
      case "city":
        return profile.city || "";
      case "state":
        return profile.state || "";
      case "postalCode":
        return profile.postalCode || "";
      case "country":
        return country;
      case "location":
        return profile.location || [profile.city, profile.state || profile.country].filter(Boolean).join(", ");
      case "currentTitle":
        return job?.title || profile.headline || "";
      case "currentCompany":
        return job?.company || "";
      case "school":
        return education?.school || "";
      case "degree":
        return [education?.degree, education?.field].filter(Boolean).join(", ");
      case "skills":
        return (profile.skills || []).map((skill) => skill.trim()).filter(Boolean).join(", ");
      case "summary":
        return profile.summary || "";
      case "yearsExperience": {
        const years = totalYearsExperience(profile);
        return years == null ? "" : String(years);
      }
      case "workAuthorization":
        return profile.workAuthorization || "";
      case "sponsorship":
        return profile.sponsorshipNeeded || "";
      case "willingToRelocate":
        return profile.willingToRelocate || "";
      case "desiredSalary":
        return profile.desiredSalary || "";
      case "earliestStart":
        return profile.earliestStart || "";
      default:
        return "";
    }
  }
  function matchSaved(descriptor, savedAnswers) {
    const label = descriptor.label || "";
    let best = null;
    let bestScore = 0;
    for (const answer of savedAnswers || []) {
      if (!answer?.question || !answer?.answer) continue;
      const score = similarity(label, answer.question);
      if (score > bestScore) {
        bestScore = score;
        best = answer;
      }
    }
    if (!best || bestScore < 0.72) return null;
    return {
      key: "saved",
      value: best.answer,
      source: "saved",
      confidence: bestScore,
      needsAI: false,
      reason: "Saved answer"
    };
  }
  function questionLike(descriptor) {
    const label = (descriptor.label || "").trim();
    if (!label || label.length < 8) return false;
    if (descriptor.tag === "textarea" || descriptor.multiline) return true;
    if (label.includes("?")) return true;
    return label.split(/\s+/).length >= 8;
  }
  function matchDescriptor(descriptor, profile) {
    const haystack = normalizeLabel([
      descriptor.label,
      descriptor.name,
      descriptor.id,
      descriptor.placeholder
    ].filter(Boolean).join(" "));
    const saved = matchSaved(descriptor, profile?.savedAnswers);
    let ruled = null;
    const auto = AUTOCOMPLETE[descriptor.autocomplete || ""];
    if (auto) {
      ruled = {
        key: auto,
        value: valueFor(auto, profile),
        source: "profile",
        confidence: 0.99,
        needsAI: false,
        reason: `autocomplete ${descriptor.autocomplete}`
      };
    } else {
      for (const rule of RULES) {
        if (rule.key === "currentTitle" && honorificOptions(descriptor)) continue;
        if (!rule.test.test(haystack)) continue;
        if (rule.reject && rule.reject.test(haystack)) continue;
        ruled = {
          key: rule.key,
          value: valueFor(rule.key, profile),
          source: "profile",
          confidence: rule.test.test(` ${haystack} `) ? 0.9 : 0.84,
          needsAI: false,
          reason: rule.key,
          country: valueFor("country", profile)
        };
        break;
      }
    }
    if (ruled) ruled.country = ruled.country || valueFor("country", profile);
    if (ruled && descriptor.multiline && !["summary", "skills"].includes(ruled.key)) {
      const words = (descriptor.label || "").trim().split(/\s+/).length;
      if (words > 8) ruled = null;
    }
    if (ruled?.value) return ruled;
    if (saved) return saved;
    if (ruled && !ruled.value && (ruled.key === "yearsExperience" || descriptor.tag === "select" || descriptor.tag === "radio")) {
      return { ...ruled, needsAI: true, reason: "Needs an answer" };
    }
    return {
      key: ruled?.key || null,
      value: "",
      source: null,
      confidence: 0,
      needsAI: questionLike(descriptor),
      reason: questionLike(descriptor) ? "Open question" : "No match"
    };
  }
  var YES = /^(yes|y|true)$/i;
  var NO = /^(no|n|false)$/i;
  function usableOptions(options) {
    return (options || []).filter((option) => {
      const label = String(option.label || option.value || "").trim();
      return label && !isBlankValue(label) && !/^(-+|select|choose|please select)/i.test(label);
    });
  }
  function countryNames(country) {
    const name = String(country || "").trim().toLowerCase();
    if (!name) return [];
    return COUNTRY_ALIASES[name] || [name];
  }
  function countryScore(label, names) {
    const text = String(label || "").trim().toLowerCase();
    let best = 0;
    for (const name of names) {
      if (text === name) best = Math.max(best, 100);
      else if (text.startsWith(name)) best = Math.max(best, 90 - Math.min(30, text.length - name.length));
      else if (text.includes(name)) best = Math.max(best, 70);
    }
    return best;
  }
  function bestCountryOption(options, country) {
    const names = countryNames(country);
    if (!names.length) return null;
    let winner = null;
    let score = 0;
    for (const option of options) {
      const next = countryScore(option.label || option.value, names);
      if (next > score) {
        score = next;
        winner = option;
      }
    }
    return score >= 70 ? winner : null;
  }
  function bestCallingCode(options, country) {
    const named = bestCountryOption(options, country);
    if (named) return named;
    const digits = callingDigits(country);
    if (!digits) return null;
    const pattern = new RegExp(`(?:\\+|\\()\\s*${digits}\\b`);
    const hits = options.filter((option) => pattern.test(String(option.label || option.value || "")));
    return hits.length === 1 ? hits[0] : null;
  }
  function bestDevice(options) {
    return options.find((option) => {
      const label = String(option.label || option.value || "");
      return /\b(mobile|cell|cellular)\b/i.test(label) && !/\b(landline|fax)\b/i.test(label);
    }) || null;
  }
  function bestOption(options, value, hint = {}) {
    const usable = usableOptions(options);
    if (hint.key === "phoneDevice") return bestDevice(usable);
    if (hint.key === "phoneCode") return bestCallingCode(usable, hint.country || value);
    if (hint.key === "country") return bestCountryOption(usable, value);
    const wanted = String(value || "").trim();
    if (!wanted) return null;
    const exact = usable.find((option) => {
      const label = String(option.label || "").trim().toLowerCase();
      const stored = String(option.value || "").trim().toLowerCase();
      const needle = wanted.toLowerCase();
      return label === needle || stored === needle;
    });
    if (exact) return exact;
    if (YES.test(wanted) || NO.test(wanted)) {
      const affirmative = YES.test(wanted);
      return usable.find((option) => {
        const label = String(option.label || option.value || "").toLowerCase();
        if (affirmative) return /\byes\b/.test(label) && !/\bno\b/.test(label);
        return /\bno\b/.test(label) && !/\byes\b/.test(label);
      }) || null;
    }
    if (wanted.length >= 4) {
      const needle = wanted.toLowerCase();
      return usable.find((option) => String(option.label || "").toLowerCase().includes(needle)) || null;
    }
    return null;
  }

  // src/lib/resume-file.js
  var RESUME = /\b(résumé|resume|curriculum vitae|\bcv\b)\b/i;
  var REJECT = /\b(cover[\s_-]?letter|photo|headshot|portrait|transcript|passport|driver'?s[\s-]?licen[cs]e|driving licen[cs]e|portfolio|certificate|writing sample|additional document|other document|supplemental)\b/i;
  var DOCUMENT = /pdf|msword|wordprocessing|officedocument|\.docx?|\.rtf|\.txt/;
  function fieldText(element) {
    const parts = [
      element.getAttribute?.("aria-label") || "",
      element.getAttribute?.("name") || "",
      element.id || "",
      element.getAttribute?.("placeholder") || ""
    ];
    const doc = element.ownerDocument;
    if (element.id && doc?.querySelector) {
      try {
        const escaped = globalThis.CSS?.escape ? CSS.escape(element.id) : String(element.id).replace(/"/g, "");
        const label = doc.querySelector(`label[for="${escaped}"]`);
        if (label) parts.push(label.textContent || "");
      } catch {
      }
    }
    const wrapping = element.closest?.("label");
    if (wrapping) parts.push(wrapping.textContent || "");
    const previous = element.previousElementSibling;
    if (previous && !previous.querySelector?.("input, textarea, select")) {
      const text = String(previous.textContent || "").replace(/\s+/g, " ").trim();
      if (text.length < 180) parts.push(text);
    }
    return parts.join(" ").replace(/\s+/g, " ").trim();
  }
  function scoreFileInput(element) {
    const accept = String(element.getAttribute?.("accept") || "").toLowerCase();
    const text = fieldText(element);
    const imageOnly = accept && /image|\.png|\.jpe?g|\.gif|\.webp|\.heic/.test(accept) && !DOCUMENT.test(accept);
    if (imageOnly) return -1;
    if (REJECT.test(text) && !RESUME.test(text)) return -1;
    let score = 0;
    if (RESUME.test(text)) score += 8;
    if (/\b(upload|attach|attachment|document)\b/i.test(text)) score += 1;
    if (DOCUMENT.test(accept)) score += 3;
    return score;
  }
  function collectFileInputs(root) {
    const found = [];
    const visit = (node) => {
      if (!node?.querySelectorAll) return;
      node.querySelectorAll("input").forEach((element) => {
        if ((element.getAttribute?.("type") || "").toLowerCase() !== "file") return;
        if (element.disabled || element.closest?.("[data-application-desk]")) return;
        found.push(element);
      });
      node.querySelectorAll("*").forEach((element) => {
        if (element.shadowRoot) visit(element.shadowRoot);
      });
    };
    visit(root);
    return found;
  }
  function pickResumeInput(root) {
    const inputs = collectFileInputs(root);
    const ranked = inputs.map((element) => ({ element, score: scoreFileInput(element) })).filter((item) => item.score >= 3).sort((a, b) => b.score - a.score);
    if (ranked.length) {
      const top = ranked[0].score;
      const best = ranked.filter((item) => item.score === top);
      if (best.length === 1 || best.every((item) => RESUME.test(fieldText(item.element)))) return best[0].element;
    }
    const documents = inputs.filter((element) => {
      if (scoreFileInput(element) < 0) return false;
      return DOCUMENT.test(String(element.getAttribute?.("accept") || "").toLowerCase());
    });
    return documents.length === 1 ? documents[0] : null;
  }
  function acceptAllows(accept, file) {
    const raw = String(accept || "").trim().toLowerCase();
    if (!raw || raw === "*/*") return true;
    const name = String(file?.name || "").toLowerCase();
    const type = String(file?.type || "").toLowerCase();
    return raw.split(",").some((part) => {
      const token = part.trim();
      if (!token || token === "*/*") return true;
      if (token.endsWith("/*")) return type.startsWith(token.slice(0, -1));
      if (token.startsWith(".")) return name.endsWith(token);
      return type === token;
    });
  }
  function assignFiles(input, files) {
    try {
      const view = input.ownerDocument?.defaultView || globalThis;
      const Transfer = view.DataTransfer || globalThis.DataTransfer;
      if (typeof Transfer !== "function") return false;
      const transfer = new Transfer();
      for (const file of files) transfer.items.add(file);
      const prototype = view.HTMLInputElement?.prototype;
      const description = prototype ? Object.getOwnPropertyDescriptor(prototype, "files") : null;
      if (description?.set) description.set.call(input, transfer.files);
      else input.files = transfer.files;
      const selected = input.files?.[0]?.name || "";
      if (files.length && selected !== files[0].name) return false;
      if (!files.length && input.files?.length) return false;
      return true;
    } catch {
      return false;
    }
  }

  // src/lib/fill.js
  var batches = [];
  function fire(element) {
    const view = element.ownerDocument?.defaultView;
    for (const type of ["input", "change"]) {
      const constructors = type === "input" ? [view?.InputEvent, view?.Event, globalThis.Event] : [view?.Event, globalThis.Event];
      for (const Ctor of constructors) {
        if (typeof Ctor !== "function") continue;
        try {
          element.dispatchEvent(new Ctor(type, { bubbles: true }));
          break;
        } catch {
        }
      }
    }
  }
  function setValue(element, value) {
    const prototype = Object.getPrototypeOf(element);
    const description = Object.getOwnPropertyDescriptor(prototype, "value") || Object.getOwnPropertyDescriptor(Object.getPrototypeOf(prototype) || {}, "value");
    try {
      if (description?.set) description.set.call(element, value);
      else element.value = value;
    } catch {
      try {
        element.value = value;
      } catch {
      }
    }
    fire(element);
  }
  function mark(elements, source) {
    const className = source === "ai" ? "application-desk-ai" : "application-desk-filled";
    for (const element of elements) {
      element.classList?.remove("application-desk-filled", "application-desk-ai");
      element.classList?.add(className);
    }
  }
  function unmark(elements) {
    for (const element of elements || []) {
      element.classList?.remove("application-desk-filled", "application-desk-ai");
    }
  }
  function limit(item, value) {
    const max = item.descriptor.maxLength;
    return clip(value, max > 0 ? max : 0);
  }
  function snapshot(item) {
    const element = item.elements[0];
    if (item.descriptor.tag === "radio") {
      const checked = item.elements.find((radio) => radio.checked);
      return checked ? checked.value : "";
    }
    if (item.descriptor.tag === "contenteditable") return element.textContent || "";
    return element.value || "";
  }
  function restore(item, previous) {
    const element = item.elements[0];
    if (item.kind === "file") {
      assignFiles(element, previous || []);
      fire(element);
      return;
    }
    if (item.descriptor.tag === "radio") {
      for (const radio of item.elements) radio.checked = radio.value === previous;
      if (previous) fire(item.elements.find((radio) => radio.checked) || element);
      return;
    }
    if (item.descriptor.tag === "contenteditable") {
      element.textContent = previous;
      fire(element);
      return;
    }
    setValue(element, previous);
  }
  function checkpoint() {
    batches.push([]);
  }
  function undoLastBatch() {
    const batch = batches.pop();
    if (!batch) return 0;
    for (let index = batch.length - 1; index >= 0; index -= 1) {
      restore(batch[index].item, batch[index].previous);
      unmark(batch[index].item.elements);
    }
    return batch.length;
  }
  function writeControl(item, rawValue, source = "profile") {
    const value = limit(item, rawValue);
    if (!value) return false;
    const element = item.elements[0];
    if (!element) return false;
    const previous = snapshot(item);
    let wrote = false;
    if (item.descriptor.tag === "select") {
      const picked = bestOption(item.descriptor.options, value, { key: item.match?.key, country: item.match?.country });
      if (!picked) return false;
      const option = [...element.options].find((candidate) => candidate.value === picked.value && (candidate.textContent || "").trim() === picked.label) || [...element.options].find((candidate) => candidate.value === picked.value);
      if (!option) return false;
      option.selected = true;
      setValue(element, option.value);
      wrote = true;
    } else if (item.descriptor.tag === "radio") {
      const picked = bestOption(item.descriptor.options, value, { key: item.match?.key, country: item.match?.country });
      if (!picked) return false;
      const index = item.descriptor.options.indexOf(picked);
      const radio = item.elements[index];
      if (!radio) return false;
      for (const candidate of item.elements) candidate.checked = false;
      radio.checked = true;
      fire(radio);
      wrote = true;
    } else if (item.descriptor.tag === "contenteditable") {
      element.textContent = value;
      fire(element);
      wrote = true;
    } else {
      setValue(element, value);
      wrote = true;
    }
    if (!wrote) return false;
    mark(item.elements, source);
    const batch = batches[batches.length - 1];
    if (batch) batch.push({ item, previous });
    return true;
  }
  function rememberFile(input, previous) {
    mark([input], "profile");
    const entry = { item: { kind: "file", elements: [input] }, previous };
    const batch = batches[batches.length - 1];
    if (batch) batch.push(entry);
    else batches.push([entry]);
  }
  function rememberFileUndo(input, previous = []) {
    if (!input) return;
    rememberFile(input, previous);
  }
  function applyResumeFile(root, file, settings = {}) {
    const input = pickResumeInput(root);
    if (!input) return { report: [] };
    const label = "Resume file";
    if (!file) return { report: [{ status: "file-missing", label, id: input.id || "" }] };
    if (!acceptAllows(input.getAttribute?.("accept") || "", file)) {
      return { report: [{ status: "file-type", label, id: input.id || "" }] };
    }
    const existing = typeof input.files?.length === "number" ? input.files.length : 0;
    if (existing && !settings.overwrite) return { report: [{ status: "kept", label, id: input.id || "" }] };
    const previous = existing ? [...input.files] : [];
    if (!assignFiles(input, [file])) {
      const token = uid();
      input.setAttribute("data-desk-file-target", token);
      return { report: [], fileToken: token, previous };
    }
    fire(input);
    rememberFile(input, previous);
    return { report: [{ status: "filled", label, id: input.id || "", source: "profile" }] };
  }
  function applyScan(results, settings = {}, extra = null) {
    checkpoint();
    const report = [];
    for (const item of results) {
      const label = item.descriptor.label || item.descriptor.name || "Field";
      const proposed = String(item.match?.value || "").trim();
      const current = String(item.descriptor.currentValue || "").trim();
      if (item.match?.needsAI && !proposed) {
        report.push({ status: "needs-ai", label, id: item.id });
        continue;
      }
      if (!proposed) {
        report.push({ status: "empty", label, id: item.id });
        continue;
      }
      if (current && !isBlankValue(current) && !settings.overwrite) {
        report.push({ status: "kept", label, id: item.id });
        continue;
      }
      const ok = writeControl(item, proposed, item.match?.source || "profile");
      report.push({
        status: ok ? "filled" : "needs-ai",
        label,
        id: item.id,
        source: item.match?.source || "profile"
      });
    }
    if (extra?.root) {
      const fileResult = applyResumeFile(extra.root, extra.file || null, settings);
      report.push(...fileResult.report || []);
      if (fileResult.fileToken) {
        report.fileToken = fileResult.fileToken;
        report.filePrevious = fileResult.previous || [];
      }
    }
    return report;
  }
  function applyAssignments(results, assignments = []) {
    checkpoint();
    const byId = new Map(results.map((item) => [item.id, item]));
    const report = [];
    for (const assignment of assignments) {
      const item = byId.get(assignment.id);
      if (!item) continue;
      const value = String(assignment.value || "").trim();
      if (!value) continue;
      const current = String(item.descriptor.currentValue || "").trim();
      if (current && assignment.respectExisting) {
        report.push({ status: "kept", label: item.descriptor.label, id: item.id });
        continue;
      }
      const ok = writeControl(item, value, assignment.source || "ai");
      report.push({
        status: ok ? "filled" : "unsupported",
        label: item.descriptor.label || "Field",
        id: item.id,
        source: assignment.source || "ai"
      });
    }
    return report;
  }

  // src/lib/scan.js
  var SKIP_TYPES = /* @__PURE__ */ new Set(["hidden", "password", "file", "submit", "button", "reset", "image", "color", "range", "checkbox", "search"]);
  var SENSITIVE = /\b(password|passwd|csrf|authenticity token|otp|one[- ]time|pin code|\bssn\b|social security|credit card|card number|\bcvv\b|\bcvc\b|routing number)\b/i;
  var sequence = 0;
  var scopeToken = Math.random().toString(36).slice(2, 8);
  function textOf(node) {
    if (!node) return "";
    return String(node.innerText || node.textContent || "").replace(/\s+/g, " ").trim();
  }
  function isHidden(element) {
    if (!element || element.disabled) return true;
    const type = (element.getAttribute?.("type") || "").toLowerCase();
    if (type === "hidden") return true;
    if (element.getAttribute?.("aria-hidden") === "true") return true;
    try {
      const style = element.ownerDocument?.defaultView?.getComputedStyle?.(element);
      if (style && (style.display === "none" || style.visibility === "hidden")) return true;
    } catch {
    }
    return false;
  }
  function labelForId(doc, id) {
    if (!doc || !id) return "";
    try {
      const escaped = globalThis.CSS?.escape ? CSS.escape(id) : String(id).replace(/"/g, "");
      return textOf(doc.querySelector(`label[for="${escaped}"]`));
    } catch {
      return "";
    }
  }
  function isLabelNode(node) {
    return node?.tagName === "LABEL" || node?.tagName === "LEGEND" || node?.classList?.contains("label") || node?.getAttribute?.("data-automation-id") === "formField-label";
  }
  function controlCount(node) {
    if (!node?.querySelectorAll) return 0;
    return node.querySelectorAll('input:not([type="hidden"]), select, textarea, [aria-haspopup="listbox"], [role="combobox"]').length;
  }
  function nearbyLabel(element) {
    const previous = element.previousElementSibling;
    if (previous && !previous.querySelector?.("input, textarea, select")) {
      const text = textOf(previous);
      if (text && text.length < 180) return text;
    }
    let parent = element.parentElement;
    for (let depth = 0; parent && depth < 7; depth += 1, parent = parent.parentElement) {
      if (parent.tagName === "BODY" || parent.tagName === "FORM" || parent.tagName === "HTML") break;
      if (controlCount(parent) !== 1) continue;
      const labels = [...parent.children].filter((child) => isLabelNode(child) && !child.contains(element));
      if (labels.length === 1) {
        const text = textOf(labels[0]);
        if (text && text.length < 220) return text;
      }
      const sibling = parent.previousElementSibling;
      if (sibling && controlCount(sibling) === 0) {
        const text = textOf(sibling);
        if (text && text.length < 160) return text;
      }
    }
    return "";
  }
  function describeLabel(element) {
    const bits = [];
    const labelledBy = element.getAttribute?.("aria-labelledby");
    if (labelledBy) {
      for (const id of labelledBy.split(/\s+/)) bits.push(textOf(element.ownerDocument?.getElementById(id)));
    }
    bits.push(element.getAttribute?.("aria-label") || "");
    bits.push(labelForId(element.ownerDocument, element.id));
    const wrapping = element.closest?.("label");
    if (wrapping) bits.push(textOf(wrapping));
    bits.push(nearbyLabel(element));
    const seen = /* @__PURE__ */ new Set();
    const parts = [];
    for (const bit of bits) {
      const text = String(bit || "").replace(/\s+/g, " ").trim();
      const key = text.toLowerCase();
      if (!text || seen.has(key)) continue;
      seen.add(key);
      parts.push(text);
    }
    return parts.join(" ").slice(0, 400);
  }
  function baseDescriptor(element, type) {
    const autocomplete = (element.getAttribute?.("autocomplete") || "").trim().toLowerCase().split(/\s+/).pop() || "";
    return {
      tag: "input",
      type,
      label: describeLabel(element),
      name: element.getAttribute?.("name") || "",
      id: element.id || "",
      placeholder: element.getAttribute?.("placeholder") || "",
      autocomplete: autocomplete === "off" ? "" : autocomplete,
      options: [],
      currentValue: "",
      multiline: false,
      maxLength: typeof element.maxLength === "number" && element.maxLength > 0 ? element.maxLength : null
    };
  }
  function sensitive(descriptor) {
    return SENSITIVE.test(`${descriptor.label} ${descriptor.name} ${descriptor.id} ${descriptor.placeholder}`);
  }
  function describeControl(element) {
    if (!element || element.tagName === "BODY" || element.tagName === "HTML") return null;
    const tag = element.tagName;
    const type = (element.getAttribute?.("type") || (tag === "TEXTAREA" ? "textarea" : tag === "SELECT" ? "select" : "text")).toLowerCase();
    if (tag === "INPUT" && SKIP_TYPES.has(type)) return null;
    if (element.disabled || element.readOnly) return null;
    if (isHidden(element)) return null;
    const descriptor = baseDescriptor(element, type);
    if (sensitive(descriptor)) return null;
    if (tag === "SELECT") {
      descriptor.tag = "select";
      descriptor.options = [...element.options || []].map((option) => ({
        value: option.value,
        label: String(option.textContent || "").trim()
      }));
      const selected = element.selectedOptions?.[0] || [...element.options || []].find((option) => option.selected);
      const selectedText = String(selected?.textContent || element.value || "").trim();
      descriptor.currentValue = isBlankValue(selectedText) ? "" : selectedText;
    } else if (tag === "TEXTAREA" || element.isContentEditable || element.getAttribute?.("contenteditable") === "true") {
      descriptor.tag = tag === "TEXTAREA" ? "textarea" : "contenteditable";
      descriptor.multiline = true;
      descriptor.currentValue = String(element.value ?? element.textContent ?? "").trim();
    } else {
      descriptor.tag = "input";
      descriptor.currentValue = element.value || "";
    }
    if (!descriptor.label && !descriptor.name && !descriptor.id && !descriptor.placeholder && !descriptor.autocomplete) return null;
    return { descriptor, elements: [element] };
  }
  function describeRadio(radios) {
    const usable = radios.filter((radio) => !radio.disabled && !isHidden(radio));
    if (!usable.length) return null;
    const legend = textOf(usable[0].closest?.("fieldset")?.querySelector("legend"));
    const options = usable.map((radio) => ({
      value: radio.value,
      label: textOf(radio.closest?.("label")) || radio.value || ""
    }));
    const descriptor = {
      ...baseDescriptor(usable[0], "radio"),
      tag: "radio",
      label: legend || describeLabel(usable[0]),
      options,
      multiline: false
    };
    if (sensitive(descriptor)) return null;
    const checked = usable.find((radio) => radio.checked);
    descriptor.currentValue = checked ? textOf(checked.closest?.("label")) || checked.value || "" : "";
    return { descriptor, elements: usable };
  }
  function walkFields(root, visit) {
    if (!root?.querySelectorAll) return;
    root.querySelectorAll('input, textarea, select, [contenteditable="true"]').forEach((element) => {
      if (element.closest?.("[data-application-desk]")) return;
      visit(element);
    });
    root.querySelectorAll("*").forEach((element) => {
      if (element.shadowRoot) walkFields(element.shadowRoot, visit);
    });
  }
  function scanRoot(root, profile = emptyProfile()) {
    const controls = [];
    const radios = /* @__PURE__ */ new Map();
    const scopes = /* @__PURE__ */ new WeakMap();
    let scopeSequence = 0;
    walkFields(root, (element) => {
      if ((element.getAttribute?.("type") || "").toLowerCase() === "radio") {
        const scope = element.closest?.("fieldset") || element.form || root;
        if (!scopes.has(scope)) scopes.set(scope, `s${scopeSequence += 1}`);
        const key = `${scopes.get(scope)}:${element.name || element.id || `solo-${radios.size}`}`;
        if (!radios.has(key)) radios.set(key, []);
        radios.get(key).push(element);
        return;
      }
      const described = describeControl(element);
      if (described) controls.push(described);
    });
    for (const group of radios.values()) {
      const described = describeRadio(group);
      if (described) controls.push(described);
    }
    return controls.map((item) => ({
      ...item,
      id: `${scopeToken}-${sequence += 1}`,
      match: matchDescriptor(item.descriptor, profile || emptyProfile())
    }));
  }
  function summarize(item) {
    return {
      id: item.id,
      label: item.descriptor.label || item.descriptor.placeholder || item.descriptor.name || "Untitled field",
      tag: item.descriptor.tag,
      type: item.descriptor.type || "",
      currentValue: String(item.descriptor.currentValue || "").slice(0, 500),
      proposed: String(item.match?.value || "").slice(0, 2e3),
      source: item.match?.source || null,
      needsAI: Boolean(item.match?.needsAI),
      confidence: item.match?.confidence || 0,
      options: (item.descriptor.options || []).map((option) => option.label).filter(Boolean).slice(0, 15),
      maxLength: item.descriptor.maxLength || null
    };
  }
  function readPageContext(doc = globalThis.document) {
    const heading = doc?.querySelector?.("h1");
    let host = "";
    try {
      host = doc?.location?.host || globalThis.location?.host || "";
    } catch {
      host = "";
    }
    return {
      title: String(doc?.title || "").slice(0, 180),
      heading: textOf(heading).slice(0, 180),
      host
    };
  }

  // src/lib/prompts.js
  function textOf2(node) {
    return String(node?.innerText || node?.textContent || "").replace(/\s+/g, " ").trim();
  }
  function wait(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
  async function waitFor(read, timeout = 1200) {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      const found = read();
      if (found) return found;
      await wait(40);
    }
    return null;
  }
  function setNative(element, value) {
    const prototype = Object.getPrototypeOf(element);
    const description = Object.getOwnPropertyDescriptor(prototype, "value") || Object.getOwnPropertyDescriptor(Object.getPrototypeOf(prototype) || {}, "value");
    if (description?.set) description.set.call(element, value);
    else element.value = value;
    element.dispatchEvent(new Event("input", { bubbles: true }));
  }
  function optionNodes(doc) {
    return [...doc?.querySelectorAll?.('[role="option"], [data-automation-id="promptOption"]') || []].filter((node) => !node.closest?.("[data-application-desk]"));
  }
  function collectPrompts(root) {
    if (!root?.querySelectorAll) return [];
    const found = [];
    root.querySelectorAll('[aria-haspopup="listbox"], [role="combobox"], [data-automation-id="selectWidget"]').forEach((element) => {
      if (element.closest?.("[data-application-desk]")) return;
      if (element.disabled || element.tagName === "SELECT" || element.tagName === "INPUT") return;
      const field = element.closest?.('[data-automation-id^="formField"]') || element.parentElement;
      if (field?.querySelector?.("select")) return;
      const label = describeLabel(element);
      if (!label) return;
      found.push({ element, label, current: textOf2(element) });
    });
    return found;
  }
  async function choosePrompt(element, value, hint = {}) {
    const doc = element.ownerDocument;
    element.click();
    await waitFor(() => optionNodes(doc).length || doc?.querySelector?.('[data-automation-id="searchBox"]'));
    const search = doc?.querySelector?.('[data-automation-id="searchBox"]');
    if (search && !optionNodes(doc).length) {
      setNative(search, value);
      await waitFor(() => optionNodes(doc).length);
    }
    const options = optionNodes(doc).map((node) => ({
      value: node.getAttribute?.("data-value") || textOf2(node),
      label: textOf2(node),
      element: node
    }));
    const picked = bestOption(options, value, hint);
    if (!picked?.element) {
      doc?.dispatchEvent?.(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      return false;
    }
    picked.element.click();
    return true;
  }
  async function fillPrompts(root, profile, settings = {}) {
    const report = [];
    for (const prompt of collectPrompts(root)) {
      const current = isBlankValue(prompt.current) ? "" : prompt.current;
      const match = matchDescriptor({
        tag: "select",
        type: "select",
        label: prompt.label,
        name: "",
        id: prompt.element.id || "",
        placeholder: "",
        autocomplete: "",
        options: [],
        currentValue: current,
        multiline: false
      }, profile);
      const value = String(match.value || "").trim();
      if (!value) {
        if (match.needsAI) report.push({ status: "needs-ai", label: prompt.label });
        continue;
      }
      if (current && !settings.overwrite) {
        report.push({ status: "kept", label: prompt.label });
        continue;
      }
      const ok = await choosePrompt(prompt.element, value, { key: match.key, country: match.country || value });
      if (ok) prompt.element.classList?.add("application-desk-filled");
      report.push({ status: ok ? "filled" : "empty", label: prompt.label });
    }
    return report;
  }

  // src/lib/storage.js
  var STATE_KEY = "deskState";
  var HIDDEN_KEY = "deskHiddenHosts";

  // src/content/content.js
  if (!globalThis.__APPLICATION_DESK__) {
    globalThis.__APPLICATION_DESK__ = true;
    boot();
  }
  function boot() {
    let port;
    try {
      port = chrome.runtime.connect({ name: "desk" });
    } catch {
      return;
    }
    let frameScan = [];
    let scanToken = "";
    let root = null;
    let drafts = [];
    let draftToken = "";
    const pendingFiles = /* @__PURE__ */ new Map();
    function fileFromPayload(payload) {
      if (!payload?.name || payload.bytes == null) return null;
      try {
        return new File([payload.bytes], payload.name, { type: payload.type || "application/octet-stream" });
      } catch {
        return null;
      }
    }
    function claimFileToken(report) {
      const fileToken = report?.fileToken || "";
      const previous = report?.filePrevious || [];
      if (report) {
        delete report.fileToken;
        delete report.filePrevious;
      }
      if (fileToken) pendingFiles.set(fileToken, previous);
      return fileToken;
    }
    port.onMessage.addListener((message) => {
      if (message?.type === "SHOW_REPORT") {
        if (window === window.top) showToast(message.text || "");
        return;
      }
      if (message?.type === "FILE_DONE" || message?.type === "FILE_CANCEL") {
        const token = message.token || "";
        const input = token ? document.querySelector(`[data-desk-file-target="${token}"]`) : null;
        const previous = pendingFiles.get(token) || [];
        pendingFiles.delete(token);
        if (input) input.removeAttribute("data-desk-file-target");
        if (message.type === "FILE_DONE" && input) rememberFileUndo(input, previous);
        return;
      }
      if (message?.type === "OPEN_DRAFT" && window === window.top) {
        refresh().then(() => {
          const panel = root?.shadowRoot?.querySelector(".panel");
          const pill = root?.shadowRoot?.querySelector(".pill");
          if (panel) panel.hidden = false;
          pill?.setAttribute("aria-expanded", "true");
          root?.shadowRoot?.querySelector('[data-action="draft"]')?.click();
        });
        return;
      }
      if (!message?.requestId) return;
      handle(message).then((result) => {
        try {
          port.postMessage({ requestId: message.requestId, ...result });
        } catch {
        }
      }).catch((error) => {
        try {
          port.postMessage({ requestId: message.requestId, error: error.message });
        } catch {
        }
      });
    });
    async function handle(message) {
      if (message.type === "SCAN" || message.type === "FILL_PROFILE") {
        frameScan = scanRoot(document, message.profile || {});
        scanToken = message.token || "";
        if (message.type === "SCAN") {
          return {
            fields: frameScan.map(summarize),
            page: window === window.top ? readPageContext(document) : null
          };
        }
        const report = applyScan(frameScan, message.settings || {}, {
          root: document,
          file: fileFromPayload(message.resumeFile)
        });
        const fileToken = claimFileToken(report);
        report.push(...await fillPrompts(document, message.profile || {}, message.settings || {}));
        return { report, fileToken };
      }
      if (message.type === "APPLY") {
        if (message.token && scanToken && message.token !== scanToken) return { stale: true, report: [] };
        const report = applyAssignments(frameScan, message.assignments || []);
        let fileToken = "";
        if (message.resumeFile) {
          const fileResult = applyResumeFile(document, fileFromPayload(message.resumeFile), message.settings || {});
          report.push(...fileResult.report || []);
          if (fileResult.fileToken) {
            pendingFiles.set(fileResult.fileToken, fileResult.previous || []);
            fileToken = fileResult.fileToken;
          }
        }
        return { report, fileToken };
      }
      if (message.type === "UNDO") {
        undoLastBatch();
        return { ok: true };
      }
      return {};
    }
    async function readPrefs() {
      const bag = await chrome.storage.local.get([STATE_KEY, HIDDEN_KEY]);
      const state = bag[STATE_KEY];
      const hidden = Array.isArray(bag[HIDDEN_KEY]) ? bag[HIDDEN_KEY] : [];
      const resume = state?.resumes?.find((item) => item.id === state.activeResumeId);
      return {
        show: state?.settings?.showButton !== false && !hidden.includes(location.host),
        name: resume?.profile?.fullName || "No resume selected"
      };
    }
    function showToast(text) {
      if (!root || !text) return;
      const toast = root.shadowRoot.querySelector(".toast");
      toast.hidden = false;
      toast.textContent = text;
    }
    function setStatus(text) {
      const status = root?.shadowRoot?.querySelector(".status");
      if (status) status.textContent = text || "";
    }
    function renderDrafts() {
      const slot = root?.shadowRoot?.querySelector(".drafts");
      if (!slot) return;
      if (!drafts.length) {
        slot.innerHTML = "";
        return;
      }
      slot.innerHTML = drafts.map((draft) => `
      <label class="draft">
        <span>${escapeHtml(draft.label)}</span>
        <textarea data-draft="${escapeHtml(draft.id)}" rows="3">${escapeHtml(draft.answer)}</textarea>
        <small>${draft.answer ? escapeHtml(draft.confidence) + " confidence" : "No grounded answer"}</small>
      </label>
    `).join("") + '<button class="btn primary" data-action="apply-drafts" type="button">Apply drafts</button>';
    }
    function mount(name) {
      const host = document.createElement("div");
      host.setAttribute("data-application-desk", "");
      host.style.cssText = "position:fixed;z-index:2147483646;right:16px;bottom:16px;";
      const shadow = host.attachShadow({ mode: "open" });
      shadow.innerHTML = `
      <style>${PANEL_CSS}</style>
      <div class="desk">
        <button class="pill" type="button" data-action="toggle" aria-expanded="false">
          <span class="mark" aria-hidden="true"></span>
          Desk
        </button>
        <section class="panel" hidden>
          <header>
            <div>
              <p class="eyebrow">Application desk</p>
              <strong class="who"></strong>
            </div>
            <button class="icon" type="button" data-action="close" aria-label="Close">\xD7</button>
          </header>
          <p class="status"></p>
          <div class="actions">
            <button class="btn primary" type="button" data-action="fill">Fill from resume</button>
            <button class="btn" type="button" data-action="draft">Draft written answers</button>
          </div>
          <div class="drafts"></div>
          <p class="toast" role="status" hidden></p>
          <footer>
            <button type="button" data-action="undo">Undo last fill</button>
            <button type="button" data-action="hide">Hide on this site</button>
            <button type="button" data-action="open">Open desk</button>
          </footer>
        </section>
      </div>
    `;
      shadow.querySelector(".who").textContent = name;
      shadow.addEventListener("click", onClick);
      shadow.addEventListener("input", (event) => {
        const id = event.target?.dataset?.draft;
        if (!id) return;
        const draft = drafts.find((item) => item.id === id);
        if (draft) draft.answer = event.target.value;
      });
      ["click", "keydown", "keyup", "mousedown", "pointerdown"].forEach((type) => {
        host.addEventListener(type, (event) => event.stopPropagation());
      });
      document.documentElement.appendChild(host);
      return host;
    }
    async function onClick(event) {
      const button = event.target.closest("[data-action]");
      if (!button || !root) return;
      const action = button.dataset.action;
      const panel = root.shadowRoot.querySelector(".panel");
      const pill = root.shadowRoot.querySelector(".pill");
      if (action === "toggle" || action === "close") {
        const open = action === "toggle" ? panel.hidden : false;
        panel.hidden = !open;
        pill.setAttribute("aria-expanded", open ? "true" : "false");
        return;
      }
      if (action === "fill" || action === "draft" || action === "apply-drafts" || action === "undo" || action === "open") {
        button.disabled = true;
        setStatus(action === "draft" ? "Drafting from the resume\u2026" : "");
        try {
          if (action === "apply-drafts") {
            const assignments = drafts.filter((draft) => draft.answer.trim()).map((draft) => ({ id: draft.id, value: draft.answer, source: "ai" }));
            const response = await chrome.runtime.sendMessage({
              type: "APPLY_FIELDS",
              token: draftToken,
              assignments
            });
            setStatus(response?.error || response?.text || "Applied.");
            if (response?.ok) drafts = [];
          } else if (action === "draft") {
            const response = await chrome.runtime.sendMessage({ type: "PREPARE_DRAFTS" });
            if (!response?.ok) setStatus(response?.error || "Could not draft answers.");
            else {
              draftToken = response.token;
              drafts = response.drafts || [];
              setStatus(drafts.length ? `${response.truncated ? "Drafted the first 12 questions. " : ""}Review them before applying.` : response.note || "No open questions on this page.");
            }
          } else if (action === "fill") {
            const response = await chrome.runtime.sendMessage({ type: "FILL_TAB" });
            setStatus(response?.error || response?.text || "");
          } else if (action === "undo") {
            const response = await chrome.runtime.sendMessage({ type: "UNDO_TAB" });
            setStatus(response?.error || "Restored the last fill.");
          } else if (action === "open") {
            const response = await chrome.runtime.sendMessage({ type: "OPEN_DESK" });
            if (!response?.ok) setStatus(response?.error || "Open Application Desk from the toolbar.");
          }
        } finally {
          button.disabled = false;
          renderDrafts();
        }
        return;
      }
      if (action === "hide") {
        await chrome.runtime.sendMessage({ type: "ADD_HIDDEN_HOST", host: location.host });
        root.remove();
        root = null;
      }
    }
    async function refresh() {
      if (window !== window.top) return;
      const prefs = await readPrefs();
      if (!prefs.show) {
        root?.remove();
        root = null;
        return;
      }
      if (!root) root = mount(prefs.name);
      else {
        const who = root.shadowRoot.querySelector(".who");
        if (who) who.textContent = prefs.name;
      }
    }
    chrome.storage.onChanged.addListener(() => {
      refresh();
    });
    refresh();
  }
  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[char]);
  }
  var PANEL_CSS = `
  :host { all: initial; }
  .desk { font: 13px/1.4 "Segoe UI", "Helvetica Neue", sans-serif; color: #1a1714; }
  .pill, .btn, .icon, footer button {
    font: inherit; cursor: pointer;
  }
  .pill {
    display: flex; align-items: center; gap: 8px;
    border: 0; border-radius: 999px; padding: 10px 14px;
    background: #1a1714; color: #f6f1e7;
    box-shadow: 0 10px 30px rgba(28, 25, 21, 0.28);
  }
  .mark {
    width: 16px; height: 18px; border-radius: 2px; background:
      linear-gradient(135deg, transparent 50%, #e25b2a 50%) top right / 7px 7px no-repeat,
      #f6f1e7;
  }
  .panel {
    position: fixed; right: 16px; bottom: 68px; width: min(360px, calc(100vw - 24px));
    max-height: min(540px, calc(100vh - 96px)); overflow: auto;
    background: #f7f4ee; color: #1a1714; border-radius: 18px;
    border: 1px solid rgba(28, 25, 21, 0.14);
    box-shadow: 0 24px 60px rgba(48, 32, 16, 0.2); padding: 14px;
  }
  header { display: flex; justify-content: space-between; gap: 12px; align-items: start; }
  .eyebrow { margin: 0; letter-spacing: 0.14em; text-transform: uppercase; font-size: 10px; color: #6b645b; }
  .who { display: block; font: 600 20px/1.15 Palatino, Georgia, serif; }
  .icon { border: 0; background: transparent; font-size: 22px; line-height: 1; color: #1a1714; }
  .status, .toast { color: #6b645b; min-height: 1.2em; }
  .toast { color: #1d5c45; }
  .actions, footer { display: flex; flex-wrap: wrap; gap: 8px; }
  .btn, footer button {
    border-radius: 999px; border: 1px solid rgba(28, 25, 21, 0.16);
    background: transparent; color: #1a1714; padding: 8px 12px;
  }
  .btn.primary { background: #c2410c; border-color: #c2410c; color: white; }
  .btn:disabled { opacity: 0.6; cursor: wait; }
  .draft { display: flex; flex-direction: column; gap: 4px; margin: 10px 0; }
  textarea {
    width: 100%; box-sizing: border-box; border-radius: 10px; border: 1px solid rgba(28, 25, 21, 0.16);
    background: white; color: #1a1714; font: inherit; padding: 8px;
  }
  small { color: #8a5a12; text-transform: capitalize; }
  footer { margin-top: 8px; }
  footer button { padding: 6px 10px; color: #6b645b; }
`;
})();
