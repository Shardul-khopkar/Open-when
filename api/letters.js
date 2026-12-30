import { readFile } from 'node:fs/promises';

const BIRTHDAY_RELEASE = Date.parse('2027-01-27T00:00:00+05:30');
const LOCAL_CONTENT_URL = new URL('../private/letters.json', import.meta.url);
const PLACEHOLDER_COPY = /\b(?:TODO|REPLACE|WRITE YOUR)\b|\[[^\]]+\]/i;

function sendJson(response, status, payload) {
  response.statusCode = status;
  response.setHeader('Content-Type', 'application/json; charset=utf-8');
  response.setHeader('Cache-Control', 'no-store, private');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.end(JSON.stringify(payload));
}

async function loadContent() {
  if (process.env.LETTER_CONTENT_JSON) {
    return JSON.parse(process.env.LETTER_CONTENT_JSON);
  }

  if (process.env.NODE_ENV === 'production') {
    throw new Error('LETTER_CONTENT_JSON is not configured.');
  }

  return JSON.parse(await readFile(LOCAL_CONTENT_URL, 'utf8'));
}

function hasUnfinishedCopy(track) {
  return !track.message || PLACEHOLDER_COPY.test(track.message);
}

function releaseBirthdayContent(content) {
  const released = Date.now() >= BIRTHDAY_RELEASE;
  return {
    ...content,
    cassettes: content.cassettes.map((cassette) => {
      if (cassette.id !== 'bday' || released) {
        return {
          ...cassette,
          locked: Boolean(cassette.unlockAt && !released),
          tracks: cassette.tracks.filter((track) => !hasUnfinishedCopy(track)),
        };
      }

      return {
        id: cassette.id,
        title: cassette.title,
        prompt: cassette.prompt,
        situation: cassette.situation,
        unlockAt: cassette.unlockAt,
        locked: true,
        alwaysOpen: false,
        tracks: [],
      };
    }),
  };
}

export default async function handler(request, response) {
  response.setHeader('Cache-Control', 'no-store, private');
  response.setHeader('Vary', 'Content-Type');

  if (request.method !== 'GET') {
    response.setHeader('Allow', 'GET');
    sendJson(response, 405, { error: 'Method not allowed.' });
    return;
  }

  let content;
  try {
    content = await loadContent();
  } catch (error) {
    console.error('Could not load private letter content.', error);
    sendJson(response, 503, { error: 'Private letter content is unavailable.' });
    return;
  }

  if (!content || !Array.isArray(content.cassettes)) {
    console.error('Private letter content has an invalid shape.');
    sendJson(response, 500, { error: 'Private letter content is invalid.' });
    return;
  }

  sendJson(response, 200, releaseBirthdayContent(content));
}
