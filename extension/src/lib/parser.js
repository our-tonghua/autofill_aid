import { emptyProfile, parsePlace, splitName } from './profile.js';

const SECTION_ALIASES = {
  summary: ['summary', 'professional summary', 'profile', 'about me', 'about', 'objective', 'professional profile'],
  experience: ['experience', 'work experience', 'professional experience', 'relevant experience', 'employment', 'employment history', 'work history'],
  education: ['education', 'academic background', 'academics'],
  skills: ['skills', 'technical skills', 'core skills', 'core competencies', 'competencies', 'expertise', 'technologies', 'skills tools'],
  projects: ['projects', 'selected projects', 'personal projects'],
  certifications: ['certifications', 'certificates', 'licenses', 'certification'],
  languages: ['languages', 'language']
};

const TITLE_RE = /\b(engineer|developer|designer|manager|director|analyst|lead|intern|internship|consultant|scientist|researcher|writer|founder|officer|specialist|coordinator|associate|assistant|architect|recruiter|accountant|nurse|teacher|professor|student|president|partner|programmer|administrator|representative|advisor|adviser|counselor|counsellor|technician|editor|producer|artist|lawyer|attorney|paralegal|executive|supervisor|principal|vp|ceo|cto|cfo|coo|owner|sre|devops|copywriter|product|marketing|sales)\b/i;
const ORG_RE = /\b(inc\.?|llc|ltd\.?|limited|corp\.?|corporation|gmbh|university|college|labs?|laboratories|company|group|systems|solutions|studio|bank|hospital|school|institute|foundation|agency|&\s*co\.?)\b/i;
const DEGREE_RE = /\b(ph\.?d\.?|m\.?d\.?|mba|m\.?sc|b\.?sc|m\.?s\.?|b\.?s\.?|m\.?a\.?|b\.?a\.?|bachelor|master|associate|diploma|doctorate|doctor of)\b/i;
const MONTH = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
const DATE_TOKEN = `(?:(?:${MONTH})\\.?\\s+\\d{4}|\\d{1,2}\\/\\d{4}|\\d{4})`;
const PRESENT = 'present|current|now|ongoing';
const DASH = '[\\u2010-\\u2015-]';
const RANGE = new RegExp(`\\b(${DATE_TOKEN})\\s*(?:${DASH}|\\bto\\b|\\buntil\\b)\\s*(${PRESENT}|${DATE_TOKEN})\\b`, 'i');
const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const PHONE_RE = /(?:\+\d{1,3}[\s.-]?)?(?:\(?\d{2,4}\)?[\s.-])\d{3,4}[\s.-]\d{3,4}(?:[\s.-]\d{3,4})?/g;
const URL_RE = /\b(?:https?:\/\/)?(?:www\.)?(?:linkedin\.com\/(?:in|pub)\/[A-Za-z0-9\-_%]+|github\.com\/[A-Za-z0-9\-]+|https?:\/\/[^\s<>)]+)/gi;

export function normalizeResumeText(raw) {
  return String(raw || '')
    .replace(/\u0000/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\f/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/(\w)-\n(\w)/g, '$1$2')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function canonicalSection(line) {
  const name = String(line || '')
    .toLowerCase()
    .replace(/&/g, ' ')
    .replace(/[^a-z ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!name || name.length > 40) return null;
  for (const [key, aliases] of Object.entries(SECTION_ALIASES)) {
    if (aliases.includes(name)) return key;
  }
  return null;
}

function stripCredentials(line) {
  return line.replace(/,?\s*(ph\.?d\.?|m\.?d\.?|mba|cpa|pmp|rn|esq\.?|pe|cfa)$/i, '').trim();
}

function looksLikeName(line) {
  if (!line || line.length > 48 || /[@\d|•]/.test(line) || canonicalSection(line)) return false;
  const words = line.split(/\s+/);
  if (words.length < 2 || words.length > 5) return false;
  return words.every((word) => /^[A-Z][A-Za-z.''-]*$/.test(word) || /^[A-Z]\.$/.test(word));
}

function looksLikePlace(line) {
  const value = String(line || '').trim();
  if (/^(remote|hybrid|on-?site)$/i.test(value)) return true;
  return /^[A-Za-z .'-]+,\s*[A-Za-z .'-]{2,}(?:\s+\d{5}(?:-\d{4})?)?$/.test(value);
}

function isBullet(line) {
  return /^([•●▪◦*\-–—]|\d+[.)])\s+\S/.test(line || '');
}

function cleanBullet(line) {
  return String(line || '').replace(/^([•●▪◦*\-–—]|\d+[.)])\s+/, '').trim();
}

function uniqueStrings(list, limit = 40) {
  const out = [];
  const seen = new Set();
  for (const item of list) {
    const value = String(item || '').trim();
    const key = value.toLowerCase();
    if (!value || seen.has(key)) continue;
    seen.add(key);
    out.push(value);
    if (out.length >= limit) break;
  }
  return out;
}

function dateMatch(line) {
  if (!line || isBullet(line)) return null;
  const match = line.match(RANGE);
  if (!match) return null;
  const rest = line.replace(match[0], '').replace(/[|·•,/-]/g, '').trim();
  if (rest.length > 60) return null;
  return match;
}

function titleScore(line) {
  return TITLE_RE.test(line || '') ? 2 : 0;
}

function orgScore(line) {
  return ORG_RE.test(line || '') ? 2 : 0;
}

function splitRoleLine(line) {
  const parts = String(line || '').split(/\s*(?:\||\/|—|–| - )\s*/).map((part) => part.trim()).filter(Boolean);
  if (parts.length >= 2 && looksLikePlace(parts[parts.length - 1])) {
    return { parts: parts.slice(0, -1), location: parts[parts.length - 1] };
  }
  if (parts.length >= 2) return { parts, location: '' };
  return { parts: line ? [line] : [], location: '' };
}

function leftover(line) {
  if (!line) return '';
  return line.replace(RANGE, ' ').replace(/[|·•]/g, ' ').replace(/\s+/g, ' ').trim();
}

function assignWork(lines, dateLine) {
  const candidates = [];
  let location = '';
  for (const line of [...lines, leftover(dateLine)].filter(Boolean)) {
    const split = splitRoleLine(line);
    if (split.location && !location) location = split.location;
    for (const part of split.parts) {
      if (looksLikePlace(part)) {
        if (!location) location = part;
        continue;
      }
      candidates.push(part);
    }
  }
  const unique = uniqueStrings(candidates, 6);
  if (!unique.length) return { company: '', title: '', location };
  let bestIndex = 0;
  let bestScore = -Infinity;
  unique.forEach((candidate, index) => {
    const score = titleScore(candidate) * 3 - orgScore(candidate);
    if (score > bestScore) {
      bestScore = score;
      bestIndex = index;
    }
  });
  return {
    title: unique[bestIndex] || '',
    company: unique.find((_, index) => index !== bestIndex) || '',
    location
  };
}

function assignEducation(lines, dateLine) {
  const bits = [];
  let gpa = '';
  for (const line of [...lines, leftover(dateLine)].filter(Boolean)) {
    const gpaMatch = line.match(/\bGPA\b[:\s]*([0-9.]+(?:\s*\/\s*[0-9.]+)?)/i);
    if (gpaMatch) {
      gpa = gpaMatch[1];
      if (line.trim().length < 24) continue;
    }
    const split = splitRoleLine(line);
    for (const part of split.parts) {
      if (part && !looksLikePlace(part)) bits.push(part);
    }
  }
  const unique = uniqueStrings(bits, 6);
  const degree = unique.find((bit) => DEGREE_RE.test(bit)) || '';
  const school = unique.find((bit) => bit !== degree) || '';
  const fieldMatch = degree.match(/\b(?:in|of)\s+(.+)$/i);
  return {
    school,
    degree,
    field: fieldMatch ? fieldMatch[1].trim() : '',
    gpa,
    location: ''
  };
}

function collectAbove(lines, index, previous) {
  const above = [];
  for (let cursor = index - 1; cursor > previous; cursor -= 1) {
    const line = lines[cursor];
    if (!line) {
      if (above.length) break;
      continue;
    }
    if (isBullet(line)) {
      if (above.length) break;
      continue;
    }
    above.unshift(line);
    if (above.length === 4) break;
  }
  return above;
}

function parseDatedEntries(lines, kind) {
  const indexes = [];
  const matches = [];
  lines.forEach((line, index) => {
    const match = dateMatch(line);
    if (match) {
      indexes.push(index);
      matches.push(match);
    }
  });
  if (!indexes.length) return [];
  return indexes.map((index, ordinal) => {
    const previous = ordinal === 0 ? -1 : indexes[ordinal - 1];
    const next = ordinal + 1 < indexes.length ? indexes[ordinal + 1] : lines.length;
    const above = collectAbove(lines, index, previous);
    const bullets = [];
    const extras = [];
    for (let cursor = index + 1; cursor < next; cursor += 1) {
      const line = lines[cursor];
      if (!line) continue;
      if (isBullet(line)) {
        bullets.push(cleanBullet(line));
        continue;
      }
      if (bullets.length && /^[a-z(“"]/.test(line)) {
        bullets[bullets.length - 1] += ` ${line}`;
        continue;
      }
      if (kind === 'edu' && (DEGREE_RE.test(line) || /\bgpa\b/i.test(line))) {
        extras.push(line);
        continue;
      }
      if (kind === 'work' && looksLikePlace(line) && extras.length === 0) {
        extras.push(line);
        continue;
      }
      break;
    }
    const role = kind === 'edu'
      ? assignEducation(above.concat(extras), lines[index])
      : assignWork(above.concat(extras), lines[index]);
    const endRaw = matches[ordinal][2];
    const current = /^(present|current|now|ongoing)$/i.test(endRaw);
    return {
      ...role,
      start: matches[ordinal][1],
      end: current ? '' : endRaw,
      current,
      bullets
    };
  });
}

function splitBlocks(lines) {
  const blocks = [];
  let current = [];
  for (const line of lines) {
    if (!line) {
      if (current.length) blocks.push(current);
      current = [];
    } else current.push(line);
  }
  if (current.length) blocks.push(current);
  return blocks;
}

function parseExperience(lines) {
  const dated = parseDatedEntries(lines, 'work');
  const source = dated.length ? dated : splitBlocks(lines).map((block) => {
    const bullets = block.filter(isBullet).map(cleanBullet);
    const headers = block.filter((line) => !isBullet(line));
    return { ...assignWork(headers, ''), start: '', end: '', current: false, bullets };
  });
  return source
    .map((job) => ({
      company: job.company || '',
      title: job.title || '',
      location: job.location || '',
      start: job.start || '',
      end: job.end || '',
      current: Boolean(job.current),
      bullets: (job.bullets || []).map((bullet) => bullet.trim()).filter(Boolean)
    }))
    .filter((job) => job.company || job.title || job.bullets.length);
}

function parseEducation(lines) {
  const dated = parseDatedEntries(lines, 'edu');
  const source = dated.length ? dated : splitBlocks(lines).map((block) => ({
    ...assignEducation(block.filter((line) => !isBullet(line)), ''),
    start: '',
    end: ''
  }));
  return source
    .map((school) => ({
      school: school.school || '',
      degree: school.degree || '',
      field: school.field || '',
      start: school.start || '',
      end: school.end || '',
      gpa: school.gpa || ''
    }))
    .filter((school) => school.school || school.degree);
}

function parseProjects(lines) {
  return splitBlocks(lines).map((block) => {
    const bullets = block.filter(isBullet).map(cleanBullet);
    const prose = block.filter((line) => !isBullet(line));
    return {
      name: prose[0] || '',
      description: prose.slice(1).join(' '),
      bullets
    };
  }).filter((project) => project.name);
}

function parseList(lines, limit) {
  const items = [];
  for (const line of lines) {
    if (!line) continue;
    const cleaned = isBullet(line) ? cleanBullet(line) : line;
    for (const part of cleaned.split(',')) items.push(part);
  }
  return uniqueStrings(items.filter((item) => item.trim().length <= 80), limit);
}

function classifyUrl(raw) {
  const cleaned = String(raw || '').replace(/[),.;]+$/, '');
  const withProtocol = /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`;
  let url;
  try {
    url = new URL(withProtocol);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^www\./, '').toLowerCase();
  const path = url.pathname.replace(/\/$/, '');
  if (host === 'linkedin.com') {
    if (!/^\/(in|pub)\//i.test(`${path}/`)) return null;
    return { kind: 'linkedin', url: `https://www.linkedin.com${path}` };
  }
  if (host === 'github.com') {
    const [name] = path.split('/').filter(Boolean);
    if (!name || ['features', 'topics', 'about', 'marketplace', 'settings', 'orgs'].includes(name.toLowerCase())) return null;
    return { kind: 'github', url: `https://github.com/${name}` };
  }
  if (/\.(pdf|docx?)$/i.test(path)) return null;
  return { kind: 'website', url: `${url.origin}${path}` };
}

function absorbContact(profile, text) {
  const email = text.match(EMAIL_RE);
  if (email) profile.email = email[0];
  PHONE_RE.lastIndex = 0;
  for (const match of text.matchAll(PHONE_RE)) {
    const digits = match[0].replace(/\D/g, '');
    if (digits.length >= 10 && digits.length <= 15) {
      profile.phone = match[0].replace(/\s+/g, ' ').trim();
      const tail = text.slice(match.index, match.index + match[0].length + 24);
      const extension = tail.match(/(?:ext\.?|extension|\bx)\s*#?\s*(\d{1,6})\b/i);
      if (extension) profile.phoneExtension = extension[1];
      break;
    }
  }
  for (const match of text.matchAll(URL_RE)) {
    const classified = classifyUrl(match[0]);
    if (!classified) continue;
    if (classified.kind === 'linkedin' && !profile.linkedin) profile.linkedin = classified.url;
    else if (classified.kind === 'github' && !profile.github) profile.github = classified.url;
    else if (classified.kind === 'website' && !profile.website) profile.website = classified.url;
    else if (classified.kind === 'website' && !profile.portfolio) profile.portfolio = classified.url;
  }
}

function isContactPiece(piece, profile) {
  if (!piece) return true;
  if (profile.email && piece.includes(profile.email)) return true;
  if (/@/.test(piece) || /https?:\/\//i.test(piece) || /linkedin\.com|github\.com/i.test(piece)) return true;
  const phone = piece.match(PHONE_RE);
  if (phone && phone[0].replace(/\D/g, '').length >= 10 && phone[0].length > piece.length * 0.6) return true;
  return false;
}

function parsePreamble(profile, lines) {
  const nameLine = lines.map(stripCredentials).find(looksLikeName) || '';
  if (nameLine) {
    profile.fullName = nameLine;
    const parts = splitName(nameLine);
    profile.firstName = parts.firstName;
    profile.lastName = parts.lastName;
  }
  const pieces = [];
  for (const line of lines) {
    for (const piece of line.split(/\s*(?:·|•|\|)\s*/)) {
      const value = stripCredentials(piece.trim());
      if (value) pieces.push(value);
    }
  }
  for (const piece of pieces) {
    if (piece === nameLine || isContactPiece(piece, profile)) continue;
    if (!profile.location && looksLikePlace(piece)) {
      profile.location = piece;
      Object.assign(profile, parsePlace(piece));
      continue;
    }
    if (!profile.headline && piece.length <= 90 && piece.split(/\s+/).length <= 14) {
      profile.headline = piece;
    }
  }
}

function splitSections(lines) {
  const sections = { preamble: [] };
  let current = 'preamble';
  for (const line of lines) {
    const key = line ? canonicalSection(line) : null;
    if (key) {
      current = key;
      if (!sections[current]) sections[current] = [];
      continue;
    }
    if (!sections[current]) sections[current] = [];
    sections[current].push(line);
  }
  return sections;
}

export function parseResumeText(raw) {
  const text = normalizeResumeText(raw);
  const profile = emptyProfile();
  if (!text) return profile;
  const lines = text.split('\n').map((line) => line.replace(/\s+/g, ' ').trim());
  absorbContact(profile, text);
  const sections = splitSections(lines);
  const preambleEnd = lines.findIndex((line) => canonicalSection(line));
  const preamble = (preambleEnd === -1 ? lines.slice(0, 14) : lines.slice(0, preambleEnd)).filter(Boolean);
  parsePreamble(profile, preamble);
  profile.summary = (sections.summary || []).map((line) => (isBullet(line) ? cleanBullet(line) : line)).filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
  profile.experience = parseExperience(sections.experience || []);
  profile.education = parseEducation(sections.education || []);
  profile.projects = parseProjects(sections.projects || []);
  profile.skills = parseList(sections.skills || [], 40);
  profile.certifications = parseList(sections.certifications || [], 20);
  profile.languages = parseList(sections.languages || [], 12);
  if (!profile.headline && profile.experience[0]?.title) profile.headline = profile.experience[0].title;
  return profile;
}
