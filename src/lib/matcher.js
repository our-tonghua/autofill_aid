import { currentJob, totalYearsExperience } from './profile.js';

const STOP = new Set(['a', 'an', 'the', 'to', 'in', 'of', 'for', 'and', 'or', 'you', 'your', 'are', 'do', 'does', 'did', 'is', 'be', 'on', 'at', 'this', 'that', 'with', 'please', 'any', 'if', 'we', 'our', 'i', 'me', 'my', 'from', 'it', 'as', 'will', 'would', 'can']);

const AUTOCOMPLETE = {
  'given-name': 'firstName',
  'family-name': 'lastName',
  name: 'fullName',
  email: 'email',
  tel: 'phone',
  'tel-national': 'phone',
  url: 'website',
  organization: 'currentCompany',
  'organization-title': 'currentTitle',
  'street-address': 'location',
  'address-line1': 'location',
  'address-level1': 'state',
  'address-level2': 'city',
  'postal-code': 'postalCode',
  country: 'country',
  'country-name': 'country'
};

const US_STATE_CODES = new Set('AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(' '));

const CALLING_CODES = {
  'united states': '1',
  'united states of america': '1',
  canada: '1',
  'united kingdom': '44',
  ireland: '353',
  australia: '61',
  'new zealand': '64',
  india: '91',
  germany: '49',
  france: '33',
  netherlands: '31',
  singapore: '65',
  mexico: '52',
  brazil: '55',
  spain: '34',
  italy: '39',
  japan: '81',
  china: '86',
  'south korea': '82',
  philippines: '63'
};

const COUNTRY_ALIASES = {
  'united states': ['united states', 'united states of america', 'usa', 'u.s.a.', 'u.s.'],
  'united kingdom': ['united kingdom', 'uk', 'great britain', 'britain', 'england']
};

const RULES = [
  { key: 'email', test: /\be-?mail\b|\bemail address\b/i },
  { key: 'phoneExtension', test: /\bphone extension\b|\bextension\b|\bext\b/i },
  { key: 'phoneDevice', test: /phone device|device type|phone type/i },
  { key: 'phoneCode', test: /country phone code|country code|dial(?:ing|ling) code|phone code/i },
  { key: 'phoneNumber', test: /\b(phone|mobile|cell|telephone) number\b/i },
  { key: 'referral', test: /how did you hear|where did you hear|how did you find|how did you learn/i },
  { key: 'phone', test: /\b(phone|mobile|cell|telephone)\b/i, reject: /device|extension|\bext\b|country code|phone code|\bnumber\b/i },
  { key: 'linkedin', test: /linkedin/i },
  { key: 'github', test: /github/i },
  { key: 'portfolio', test: /\bportfolio\b|\bpersonal site\b|\bpersonal website\b/i },
  { key: 'website', test: /\b(website|web site|homepage|personal url)\b/i, reject: /linkedin|github/i },
  { key: 'firstName', test: /\bfirst name\b|\bgiven name\b|\bfname\b|\bforename\b/i },
  { key: 'lastName', test: /\blast name\b|\bfamily name\b|\bsurname\b|\blname\b/i },
  { key: 'fullName', test: /\bfull name\b|\byour name\b|\bcandidate name\b|\blegal name\b|\bname\b/i, reject: /user\s?name|company|file name|school|first|last|display name|preferred name/i },
  { key: 'city', test: /\bcity\b|\btown\b/i, reject: /capacity|citizenship/i },
  { key: 'state', test: /\bstate\b|\bprovince\b|\bregion\b/i, reject: /statement|united states|estate/i },
  { key: 'postalCode', test: /\bzip\b|\bpostal\b/i },
  { key: 'country', test: /\bcountry\b/i, reject: /country code|phone code|country phone/i },
  { key: 'currentTitle', test: /\bjob title\b|\bcurrent title\b|\bposition\b|\brole\b|\btitle\b/i, reject: /description|honorific|salutation/i },
  { key: 'currentCompany', test: /\bcurrent company\b|\bcompany name\b|\bemployer\b|\borgani[sz]ation\b|\bcompany\b/i },
  { key: 'school', test: /\bschool\b|\buniversity\b|\bcollege\b/i, reject: /\bhigh school diploma\b/i },
  { key: 'degree', test: /\bdegree\b|\bfield of study\b|\bmajor\b/i },
  { key: 'skills', test: /\bskills\b|\btechnologies\b/i },
  { key: 'summary', test: /\bsummary\b|\babout you\b|\bprofessional profile\b|\bobjective\b/i },
  { key: 'yearsExperience', test: /years of (professional |work |relevant )?experience|experience in years|\byears\b/i, reject: /describe|tell us|why/i },
  { key: 'sponsorship', test: /\bsponsor|\bvisa\b|immigration/i },
  { key: 'workAuthorization', test: /authori[sz]ed to work|work authori[sz]ation|legally authori[sz]ed|eligible to work|right to work/i },
  { key: 'willingToRelocate', test: /relocat/i },
  { key: 'desiredSalary', test: /\bsalary\b|\bcompensation\b|\bpay expectation\b/i, reject: /history/i },
  { key: 'earliestStart', test: /start date|available to start|earliest|when can you start/i },
  { key: 'location', test: /\blocation\b|\bwhere are you\b|\bcurrent location\b|\baddress\b/i, reject: /email address|ip address|web address/i }
];

export function normalizeLabel(value) {
  return String(value || '')
    .replace(/[*]/g, '')
    .replace(/[_./-]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function tokens(value) {
  return new Set(
    normalizeLabel(value)
      .split(/[^a-z0-9+#.]+/)
      .filter((token) => token && !STOP.has(token) && token.length > 1)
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

export function isBlankValue(value) {
  const text = String(value || '').trim();
  return !text || /^(please select|please choose|select(?: one)?|choose(?: one)?|none|n\/a|--+|—+)$/i.test(text);
}

export function inferredCountry(profile) {
  const explicit = String(profile?.country || '').trim();
  if (explicit) return explicit;
  const state = String(profile?.state || '').trim();
  if (US_STATE_CODES.has(state.toUpperCase())) return 'United States';
  const place = `${profile?.location || ''} ${profile?.city || ''}`;
  if (/\b(united states|u\.s\.a\.|u\.s\.|usa)\b/i.test(place)) return 'United States';
  if (/\b(united kingdom|great britain|england|scotland|wales)\b/i.test(place)) return 'United Kingdom';
  const phone = String(profile?.phone || '').replace(/[^\d+]/g, '');
  if (phone.startsWith('+44')) return 'United Kingdom';
  if (phone.startsWith('+91')) return 'India';
  if (phone.startsWith('+61')) return 'Australia';
  if (phone.startsWith('+49')) return 'Germany';
  return '';
}

function phoneWithoutExtension(phone) {
  return String(phone || '').replace(/\s*(?:,|;)?\s*(?:ext\.?|extension|\bx)\s*#?\s*\d{1,6}\b.*$/i, '').trim();
}

function extensionFrom(profile) {
  const stored = String(profile?.phoneExtension || '').trim();
  if (stored) return stored.replace(/^\D+|\D+$/g, '') || stored;
  const match = String(profile?.phone || '').match(/(?:ext\.?|extension|\bx)\s*#?\s*(\d{1,6})\b/i);
  return match ? match[1] : '';
}

function callingDigits(country) {
  const key = String(country || '').trim().toLowerCase();
  return CALLING_CODES[key] || '';
}

export function nationalNumber(phone, country) {
  const raw = String(phone || '').trim();
  const code = callingDigits(country);
  if (!raw || !code) return raw;
  const digits = raw.replace(/\D/g, '');
  if (digits.length > 10 && digits.startsWith(code)) return digits.slice(code.length);
  return raw;
}

export function valueFor(key, profile) {
  const job = currentJob(profile);
  const education = profile?.education?.[0];
  const country = inferredCountry(profile);
  switch (key) {
    case 'firstName': return profile.firstName || '';
    case 'lastName': return profile.lastName || '';
    case 'fullName': return profile.fullName || [profile.firstName, profile.lastName].filter(Boolean).join(' ');
    case 'email': return profile.email || '';
    case 'phone':
    case 'phoneNumber': {
      const body = phoneWithoutExtension(profile.phone);
      return key === 'phoneNumber' ? nationalNumber(body, country) : body;
    }
    case 'phoneDevice': return profile.phone ? 'Mobile' : '';
    case 'phoneCode': return country;
    case 'phoneExtension': return extensionFrom(profile);
    case 'referral': return profile.linkedin ? 'LinkedIn' : '';
    case 'linkedin': return profile.linkedin || '';
    case 'github': return profile.github || '';
    case 'website': return profile.website || profile.portfolio || '';
    case 'portfolio': return profile.portfolio || profile.website || '';
    case 'city': return profile.city || '';
    case 'state': return profile.state || '';
    case 'postalCode': return profile.postalCode || '';
    case 'country': return country;
    case 'location': return profile.location || [profile.city, profile.state || profile.country].filter(Boolean).join(', ');
    case 'currentTitle': return job?.title || profile.headline || '';
    case 'currentCompany': return job?.company || '';
    case 'school': return education?.school || '';
    case 'degree': return [education?.degree, education?.field].filter(Boolean).join(', ');
    case 'skills': return (profile.skills || []).map((skill) => skill.trim()).filter(Boolean).join(', ');
    case 'summary': return profile.summary || '';
    case 'yearsExperience': {
      const years = totalYearsExperience(profile);
      return years == null ? '' : String(years);
    }
    case 'workAuthorization': return profile.workAuthorization || '';
    case 'sponsorship': return profile.sponsorshipNeeded || '';
    case 'willingToRelocate': return profile.willingToRelocate || '';
    case 'desiredSalary': return profile.desiredSalary || '';
    case 'earliestStart': return profile.earliestStart || '';
    default: return '';
  }
}

function matchSaved(descriptor, savedAnswers) {
  const label = descriptor.label || '';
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
    key: 'saved',
    value: best.answer,
    source: 'saved',
    confidence: bestScore,
    needsAI: false,
    reason: 'Saved answer'
  };
}

function questionLike(descriptor) {
  const label = (descriptor.label || '').trim();
  if (!label || label.length < 8) return false;
  if (descriptor.tag === 'textarea' || descriptor.multiline) return true;
  if (label.includes('?')) return true;
  return label.split(/\s+/).length >= 8;
}

export function matchDescriptor(descriptor, profile) {
  const haystack = normalizeLabel([
    descriptor.label,
    descriptor.name,
    descriptor.id,
    descriptor.placeholder
  ].filter(Boolean).join(' '));
  const saved = matchSaved(descriptor, profile?.savedAnswers);
  let ruled = null;
  const auto = AUTOCOMPLETE[descriptor.autocomplete || ''];
  if (auto) {
    ruled = {
      key: auto,
      value: valueFor(auto, profile),
      source: 'profile',
      confidence: 0.99,
      needsAI: false,
      reason: `autocomplete ${descriptor.autocomplete}`
    };
  } else {
    for (const rule of RULES) {
      if (rule.key === 'currentTitle' && honorificOptions(descriptor)) continue;
      if (!rule.test.test(haystack)) continue;
      if (rule.reject && rule.reject.test(haystack)) continue;
      ruled = {
        key: rule.key,
        value: valueFor(rule.key, profile),
        source: 'profile',
        confidence: rule.test.test(` ${haystack} `) ? 0.9 : 0.84,
      needsAI: false,
      reason: rule.key,
      country: valueFor('country', profile)
    };
      break;
    }
  }
  if (ruled) ruled.country = ruled.country || valueFor('country', profile);
  if (ruled && descriptor.multiline && !['summary', 'skills'].includes(ruled.key)) {
    const words = (descriptor.label || '').trim().split(/\s+/).length;
    if (words > 8) ruled = null;
  }
  if (ruled?.value) return ruled;
  if (saved) return saved;
  if (ruled && !ruled.value && (ruled.key === 'yearsExperience' || descriptor.tag === 'select' || descriptor.tag === 'radio')) {
    return { ...ruled, needsAI: true, reason: 'Needs an answer' };
  }
  return {
    key: ruled?.key || null,
    value: '',
    source: null,
    confidence: 0,
    needsAI: questionLike(descriptor),
    reason: questionLike(descriptor) ? 'Open question' : 'No match'
  };
}

const YES = /^(yes|y|true)$/i;
const NO = /^(no|n|false)$/i;

function usableOptions(options) {
  return (options || []).filter((option) => {
    const label = String(option.label || option.value || '').trim();
    return label && !isBlankValue(label) && !/^(-+|select|choose|please select)/i.test(label);
  });
}

function countryNames(country) {
  const name = String(country || '').trim().toLowerCase();
  if (!name) return [];
  return COUNTRY_ALIASES[name] || [name];
}

function countryScore(label, names) {
  const text = String(label || '').trim().toLowerCase();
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
  const hits = options.filter((option) => pattern.test(String(option.label || option.value || '')));
  return hits.length === 1 ? hits[0] : null;
}

function bestDevice(options) {
  return options.find((option) => {
    const label = String(option.label || option.value || '');
    return /\b(mobile|cell|cellular)\b/i.test(label) && !/\b(landline|fax)\b/i.test(label);
  }) || null;
}

export function bestOption(options, value, hint = {}) {
  const usable = usableOptions(options);
  if (hint.key === 'phoneDevice') return bestDevice(usable);
  if (hint.key === 'phoneCode') return bestCallingCode(usable, hint.country || value);
  if (hint.key === 'country') return bestCountryOption(usable, value);
  const wanted = String(value || '').trim();
  if (!wanted) return null;
  const exact = usable.find((option) => {
    const label = String(option.label || '').trim().toLowerCase();
    const stored = String(option.value || '').trim().toLowerCase();
    const needle = wanted.toLowerCase();
    return label === needle || stored === needle;
  });
  if (exact) return exact;
  if (YES.test(wanted) || NO.test(wanted)) {
    const affirmative = YES.test(wanted);
    return usable.find((option) => {
      const label = String(option.label || option.value || '').toLowerCase();
      if (affirmative) return /\byes\b/.test(label) && !/\bno\b/.test(label);
      return /\bno\b/.test(label) && !/\byes\b/.test(label);
    }) || null;
  }
  if (wanted.length >= 4) {
    const needle = wanted.toLowerCase();
    return usable.find((option) => String(option.label || '').toLowerCase().includes(needle)) || null;
  }
  return null;
}
