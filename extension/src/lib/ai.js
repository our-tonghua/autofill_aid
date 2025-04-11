import { profileForAI } from './profile.js';
import { clip } from './util.js';

const DRAFT_SYSTEM = `You draft short answers for one person's job application.
Use only the candidate profile, saved answers, and the job title or company in the page context.
Write in the first person, plainly and specifically.
Never invent employers, titles, dates, degrees, metrics, or credentials.
For motivation or fit questions, connect the candidate's real experience to the role in the page context. Stay under 120 words.
If options are provided, the answer must be one option exactly, or an empty string.
If a factual question is not covered by the profile or a saved answer, return an empty string.
Do not mention that you are a model.
Return JSON only: {"answers":[{"id":"string","answer":"string","confidence":"high"|"medium"|"low"}]}`;

const REFINE_SYSTEM = `Convert resume text into JSON. Extract only facts present in the text. Do not invent anything. Use empty strings and empty arrays when unknown. Keep dates as written. Remove bullet characters from bullets.
Return JSON only with keys: fullName, firstName, lastName, email, phone, linkedin, github, website, portfolio, location, city, state, postalCode, country, headline, summary, skills, experience, education, projects, certifications, languages, workAuthorization, sponsorshipNeeded, willingToRelocate, desiredSalary, earliestStart.
experience items use company, title, location, start, end, current, bullets.
education items use school, degree, field, start, end, gpa.
projects items use name, description, bullets.`;

export function parseModelJson(text) {
  const trimmed = String(text || '').trim().replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start >= 0 && end > start) return JSON.parse(trimmed.slice(start, end + 1));
    throw new Error('The model did not return JSON.');
  }
}

async function postJson(url, headers, body) {
  let response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(60000)
    });
  } catch (error) {
    if (error?.name === 'TimeoutError' || error?.name === 'AbortError') throw new Error('The AI request timed out.');
    throw new Error('Could not reach the AI provider. Check the endpoint and your connection.');
  }
  const raw = await response.text();
  let data = null;
  try {
    data = raw ? JSON.parse(raw) : null;
  } catch {
    data = null;
  }
  if (!response.ok) {
    const message = data?.error?.message || data?.message || raw.slice(0, 280) || response.statusText;
    if (response.status === 401 || response.status === 403) throw new Error(`The API key was rejected. ${message}`);
    const failure = new Error(message || `Request failed (${response.status}).`);
    failure.status = response.status;
    throw failure;
  }
  return data;
}

function textFromChat(data) {
  const message = data?.choices?.[0]?.message;
  const content = message?.content;
  const text = typeof content === 'string'
    ? content
    : Array.isArray(content)
      ? content.map((part) => part?.text || part?.content || '').join('\n')
      : '';
  if (!text.trim()) throw new Error(message?.refusal || 'The model returned an empty answer.');
  return text.trim();
}

async function openaiChat({ apiKey, baseUrl, model, system, user, jsonMode, reasoningNone, temperature }) {
  const base = String(baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const url = /\/chat\/completions$/i.test(base) ? base : `${base}/chat/completions`;
  const body = {
    model,
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: user }
    ]
  };
  if (jsonMode) body.response_format = { type: 'json_object' };
  if (reasoningNone) body.reasoning_effort = 'none';
  if (temperature != null) body.temperature = temperature;
  body.max_completion_tokens = 4096;
  let lastError;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      const data = await postJson(url, {
        'content-type': 'application/json',
        authorization: `Bearer ${apiKey}`
      }, body);
      return textFromChat(data);
    } catch (error) {
      lastError = error;
      const message = error.message || '';
      if (body.reasoning_effort && /reasoning[_ ]effort|unknown parameter|unrecognized|unsupported/i.test(message)) {
        delete body.reasoning_effort;
        continue;
      }
      if (body.response_format && /response_format|json_object|unsupported/i.test(message)) {
        delete body.response_format;
        continue;
      }
      if (body.max_completion_tokens && /max_completion_tokens|unsupported|unrecognized/i.test(message)) {
        delete body.max_completion_tokens;
        body.max_tokens = 4096;
        continue;
      }
      if (body.temperature != null && /temperature/i.test(message)) {
        delete body.temperature;
        continue;
      }
      throw error;
    }
  }
  throw lastError;
}

async function anthropicChat({ apiKey, model, system, user }) {
  const data = await postJson('https://api.anthropic.com/v1/messages', {
    'content-type': 'application/json',
    'x-api-key': apiKey,
    'anthropic-version': '2023-06-01',
    'anthropic-dangerous-direct-browser-access': 'true'
  }, {
    model,
    max_tokens: 4096,
    system,
    messages: [{ role: 'user', content: user }]
  });
  const text = (data?.content || []).filter((block) => block.type === 'text').map((block) => block.text).join('\n').trim();
  if (!text) throw new Error('Claude returned an empty answer.');
  return text;
}

function requireSettings(settings) {
  if (!settings?.apiKey) throw new Error('Add an API key in Settings first.');
  if (!settings.model) throw new Error('Choose a model in Settings.');
}

export async function completeText({ settings, system, user, jsonMode = true }) {
  requireSettings(settings);
  if (settings.provider === 'anthropic') {
    return anthropicChat({
      apiKey: settings.apiKey.trim(),
      model: settings.model.trim(),
      system,
      user
    });
  }
  return openaiChat({
    apiKey: settings.apiKey.trim(),
    baseUrl: settings.provider === 'compatible' ? settings.baseUrl : 'https://api.openai.com/v1',
    model: settings.model.trim(),
    system,
    user,
    jsonMode,
    reasoningNone: settings.provider === 'openai',
    temperature: settings.provider === 'compatible' ? 0.2 : null
  });
}

function alignOption(answer, options) {
  if (!answer || !options?.length) return answer || '';
  const match = options.find((option) => option.trim().toLowerCase() === answer.trim().toLowerCase());
  return match || answer;
}

export async function draftAnswers({ settings, profile, questions, page }) {
  const batch = (questions || []).slice(0, 12).map((question) => ({
    id: question.id,
    label: String(question.label || '').slice(0, 500),
    options: (question.options || []).slice(0, 15),
    maxLength: question.maxLength || null
  }));
  if (!batch.length) return [];
  const text = await completeText({
    settings,
    system: DRAFT_SYSTEM,
    user: JSON.stringify({
      page: page || {},
      candidate: profileForAI(profile),
      questions: batch
    })
  });
  const parsed = parseModelJson(text);
  const answers = Array.isArray(parsed.answers) ? parsed.answers : [];
  return batch.map((question) => {
    const found = answers.find((answer) => answer?.id === question.id) || {};
    const confidence = ['high', 'medium', 'low'].includes(found.confidence) ? found.confidence : 'low';
    return {
      id: question.id,
      answer: clip(alignOption(String(found.answer || ''), question.options), question.maxLength),
      confidence
    };
  });
}

export async function refineProfile({ settings, rawText }) {
  const text = await completeText({
    settings,
    system: REFINE_SYSTEM,
    user: `Resume text:\n${String(rawText || '').slice(0, 24000)}`
  });
  return parseModelJson(text);
}

export async function testConnection(settings) {
  const text = await completeText({
    settings,
    system: 'Return JSON only.',
    user: 'Return {"ok":true}.'
  });
  const parsed = parseModelJson(text);
  if (!parsed?.ok) throw new Error('The model answered, but not in the expected shape.');
  return 'Connected.';
}
