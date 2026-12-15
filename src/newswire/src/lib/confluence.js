import api, { route } from "@forge/api";

function client(asApp) {
  return asApp ? api.asApp() : api.asUser();
}

export async function listSpaces() {
  const response = await api.asUser().requestConfluence(
    route`/wiki/api/v2/spaces?limit=100&type=global&status=current`
  );
  if (!response.ok) throw new Error(`Could not list Confluence spaces: ${response.status} ${await response.text()}`);
  const data = await response.json();
  return (data.results || []).map((space) => ({ key: space.key, name: space.name, id: String(space.id) }));
}

export async function resolveSpaceId(spaceKey, { asApp = false } = {}) {
  const response = await client(asApp).requestConfluence(
    route`/wiki/api/v2/spaces?keys=${spaceKey}&limit=1`
  );
  if (!response.ok) throw new Error(`Could not resolve space ${spaceKey}: ${response.status}`);
  const data = await response.json();
  const space = data.results?.[0];
  if (!space) throw new Error(`Confluence space ${spaceKey} was not found.`);
  return String(space.id);
}

export async function ensureSpace({ key, name, asApp = false }) {
  const confluence = client(asApp);
  const existing = await confluence.requestConfluence(route`/wiki/api/v2/spaces?keys=${key}&limit=1`);
  if (existing.ok) {
    const data = await existing.json();
    if (data.results?.[0]) return { key, id: String(data.results[0].id), created: false };
  }

  const created = await confluence.requestConfluence(route`/wiki/api/v2/spaces`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    // No description: the v2 API wants { plain: "..." } and omitting it is
    // safest (the v1 {value, representation} shape is rejected with
    // "Representation cannot be null" on fresh sites).
    body: JSON.stringify({ key, name }),
  });
  if (!created.ok) throw new Error(`Could not create space ${key}: ${created.status} ${await created.text()}`);
  const space = await created.json();
  return { key, id: String(space.id), created: true };
}

export async function findPageByTitle({ spaceId, title, asApp = false }) {
  const response = await client(asApp).requestConfluence(
    route`/wiki/api/v2/pages?space-id=${spaceId}&title=${title}&body-format=storage&limit=1`
  );
  if (!response.ok) return null;
  const data = await response.json();
  return data.results?.[0] || null;
}

export async function createPage({ spaceId, title, storage, parentId, asApp = false }) {
  const payload = {
    spaceId,
    status: "current",
    title,
    body: { representation: "storage", value: storage },
  };
  if (parentId) payload.parentId = String(parentId);

  const response = await client(asApp).requestConfluence(route`/wiki/api/v2/pages`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) throw new Error(`Could not create page "${title}": ${response.status} ${await response.text()}`);
  return response.json();
}

export async function getPage(pageId, { asApp = false } = {}) {
  const response = await client(asApp).requestConfluence(
    route`/wiki/api/v2/pages/${pageId}?body-format=storage`
  );
  if (!response.ok) throw new Error(`Could not read page ${pageId}: ${response.status} ${await response.text()}`);
  return response.json();
}

export async function updatePage({ pageId, title, storage, version, asApp = false }) {
  const response = await client(asApp).requestConfluence(route`/wiki/api/v2/pages/${pageId}`, {
    method: "PUT",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({
      id: String(pageId),
      status: "current",
      title,
      version: { number: version },
      body: { representation: "storage", value: storage },
    }),
  });
  if (!response.ok) throw new Error(`Could not update page ${pageId}: ${response.status} ${await response.text()}`);
  return response.json();
}

export async function appendToPage(pageId, storageSnippet, { asApp = false } = {}) {
  const page = await getPage(pageId, { asApp });
  const current = page.body?.storage?.value || "";
  return updatePage({
    pageId,
    title: page.title,
    storage: `${current}\n${storageSnippet}`,
    version: page.version.number + 1,
    asApp,
  });
}

export async function upsertPage({ spaceId, title, storage, parentId, asApp = false }) {
  const existing = await findPageByTitle({ spaceId, title, asApp });
  if (!existing) return createPage({ spaceId, title, storage, parentId, asApp });
  return updatePage({
    pageId: existing.id,
    title,
    storage,
    version: existing.version.number + 1,
    asApp,
  });
}
