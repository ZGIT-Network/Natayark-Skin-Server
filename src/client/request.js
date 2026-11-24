export async function requestJson(method, url, body) {
  const hasBody = method !== 'GET' && method !== 'HEAD';
  const response = await fetch(url, {
    method,
    credentials: 'same-origin',
    headers: hasBody ? { 'Content-Type': 'application/json' } : { Accept: 'application/json' },
    body: hasBody ? JSON.stringify({ csrf: window.__CSRF || '', ...body }) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.code === 1) throw new Error(data.message || '请求失败 (' + response.status + ')');
  return data;
}
