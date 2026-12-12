// Requests to the API (C-001).

// Resolves to the response, or null when there is no answer.
export async function call(path, options) {
  try {
    return await fetch(path, options);
  } catch {
    return null;
  }
}

export function postJson(path, body, method = 'POST') {
  return call(path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}
