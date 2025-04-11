import { uid } from './util.js';

export const STRING_KEYS = [
  'fullName', 'firstName', 'lastName', 'email', 'phone', 'phoneExtension', 'linkedin', 'github',
  'website', 'portfolio', 'location', 'city', 'state', 'postalCode', 'country',
  'headline', 'summary', 'workAuthorization', 'sponsorshipNeeded',
  'willingToRelocate', 'desiredSalary', 'earliestStart'
];

const COUNTRY_MAP = {
  uk: 'United Kingdom',
  'united kingdom': 'United Kingdom',
  us: 'United States',
  usa: 'United States',
  'united states': 'United States',
  canada: 'Canada',
  australia: 'Australia',
  germany: 'Germany',
  france: 'France',
  india: 'India',
  ireland: 'Ireland',
  netherlands: 'Netherlands',
  singapore: 'Singapore',
  'new zealand': 'New Zealand'
};

export function emptyProfile() {
  return {
    fullName: '',
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    phoneExtension: '',
    linkedin: '',
    github: '',
    website: '',
    portfolio: '',
    location: '',
    city: '',
    state: '',
    postalCode: '',
    country: '',
    headline: '',
    summary: '',
    skills: [],
    experience: [],
    education: [],
    projects: [],
    certifications: [],
    languages: [],
    savedAnswers: [],
    workAuthorization: '',
    sponsorshipNeeded: '',
    willingToRelocate: '',
    desiredSalary: '',
    earliestStart: ''
  };
}

export function blankJob() {
  return { company: '', title: '', location: '', start: '', end: '', current: false, bullets: [] };
}

export function blankEducation() {
  return { school: '', degree: '', field: '', start: '', end: '', gpa: '' };
}

export function blankProject() {
  return { name: '', description: '', bullets: [] };
}

export function blankAnswer() {
  return { id: uid(), question: '', answer: '' };
}

export function splitName(fullName) {
  const parts = String(fullName || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return { firstName: '', lastName: '' };
  if (parts.length === 1) return { firstName: parts[0], lastName: '' };
  return { firstName: parts[0].replace(/\.$/, ''), lastName: parts[parts.length - 1] };
}

export function parsePlace(input) {
  const value = String(input || '').trim();
  const match = value.match(/^(.+),\s*([A-Za-z][A-Za-z .'-]*?)(?:\s+(\d{5}(?:-\d{4})?))?$/);
  const place = { city: '', state: '', postalCode: '', country: '' };
  if (!match) return place;
  place.city = match[1].trim();
  place.postalCode = match[3] || '';
  const region = match[2].trim();
  const country = COUNTRY_MAP[region.toLowerCase()];
  if (country) place.country = country;
  else place.state = region;
  return place;
}

function str(value, max = 500) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

export function sanitizeProfile(input) {
  const profile = emptyProfile();
  const source = input && typeof input === 'object' ? input : {};
  for (const key of STRING_KEYS) profile[key] = str(source[key], key === 'summary' ? 4000 : 300);
  profile.skills = asArray(source.skills).map((item) => str(item, 80)).filter(Boolean).slice(0, 60);
  profile.languages = asArray(source.languages).map((item) => str(item, 80)).filter(Boolean).slice(0, 20);
  profile.certifications = asArray(source.certifications).map((item) => str(item, 160)).filter(Boolean).slice(0, 30);
  profile.experience = asArray(source.experience).slice(0, 30).map((item) => {
    const end = str(item?.end, 40);
    const current = item?.current === true || /^(present|current|now|ongoing)$/i.test(end);
    return {
      company: str(item?.company, 160),
      title: str(item?.title, 160),
      location: str(item?.location, 160),
      start: str(item?.start, 40),
      end: current ? '' : end,
      current,
      bullets: asArray(item?.bullets).map((bullet) => str(bullet, 400)).slice(0, 12)
    };
  });
  profile.education = asArray(source.education).slice(0, 15).map((item) => ({
    school: str(item?.school, 160),
    degree: str(item?.degree, 160),
    field: str(item?.field, 160),
    start: str(item?.start, 40),
    end: str(item?.end, 40),
    gpa: str(item?.gpa, 20)
  }));
  profile.projects = asArray(source.projects).slice(0, 20).map((item) => ({
    name: str(item?.name, 160),
    description: str(item?.description, 600),
    bullets: asArray(item?.bullets).map((bullet) => str(bullet, 300)).slice(0, 8)
  }));
  profile.savedAnswers = asArray(source.savedAnswers).slice(0, 40).map((item) => ({
    id: str(item?.id, 80) || uid(),
    question: str(item?.question, 300),
    answer: str(item?.answer, 2000)
  }));
  if (profile.fullName && (!profile.firstName || !profile.lastName)) {
    const parts = splitName(profile.fullName);
    profile.firstName = profile.firstName || parts.firstName;
    profile.lastName = profile.lastName || parts.lastName;
  }
  return profile;
}

export function mergeRefined(previous, incoming) {
  const clean = sanitizeProfile(incoming);
  const merged = sanitizeProfile(previous);
  for (const key of STRING_KEYS) {
    if (clean[key]) merged[key] = clean[key];
  }
  for (const key of ['skills', 'experience', 'education', 'projects', 'certifications', 'languages']) {
    if (clean[key].length) merged[key] = clean[key];
  }
  merged.savedAnswers = sanitizeProfile(previous).savedAnswers;
  return merged;
}

export function currentJob(profile) {
  const jobs = profile?.experience || [];
  return jobs.find((job) => job.current) || jobs[0] || null;
}

export function roleLine(profile) {
  const job = currentJob(profile);
  if (!job) return profile?.headline || '';
  if (job.title && job.company) return `${job.title} at ${job.company}`;
  return job.title || job.company || profile?.headline || '';
}

const MONTHS = {
  jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2, apr: 3, april: 3,
  may: 4, jun: 5, june: 5, jul: 6, july: 6, aug: 7, august: 7, sep: 8, sept: 8,
  september: 8, oct: 9, october: 9, nov: 10, november: 10, dec: 11, december: 11
};

export function parseLooseDate(value) {
  const text = String(value || '').trim();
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

export function totalYearsExperience(profile) {
  const spans = [];
  for (const job of profile?.experience || []) {
    const start = parseLooseDate(job.start);
    const end = job.current || !job.end ? new Date() : parseLooseDate(job.end);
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
  const years = ms / (365.25 * 24 * 60 * 60 * 1000);
  if (!Number.isFinite(years) || years < 0 || years > 70) return null;
  return Math.round(years * 10) / 10;
}

export function profileForAI(profile) {
  const source = sanitizeProfile(profile);
  return {
    name: source.fullName,
    contact: {
      email: source.email,
      phone: source.phone,
      extension: source.phoneExtension,
      location: source.location,
      linkedin: source.linkedin,
      github: source.github,
      website: source.website
    },
    headline: source.headline,
    summary: source.summary.slice(0, 1200),
    skills: source.skills.slice(0, 40),
    experience: source.experience.slice(0, 8).map((job) => ({
      company: job.company,
      title: job.title,
      location: job.location,
      start: job.start,
      end: job.current ? 'Present' : job.end,
      bullets: job.bullets.slice(0, 6)
    })),
    education: source.education.slice(0, 6),
    projects: source.projects.slice(0, 6),
    certifications: source.certifications.slice(0, 15),
    languages: source.languages,
    savedAnswers: source.savedAnswers.filter((item) => item.question && item.answer).slice(0, 20),
    workAuthorization: source.workAuthorization,
    sponsorshipNeeded: source.sponsorshipNeeded,
    willingToRelocate: source.willingToRelocate,
    desiredSalary: source.desiredSalary,
    earliestStart: source.earliestStart
  };
}
