const { test, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const FRONTEND = process.env.FRONTEND_URL || 'http://localhost:3000';
const BACKEND = process.env.BACKEND_URL || 'http://localhost:5000';

const ARTIFACTS = process.env.ARTIFACTS_DIR || '/logs/artifacts';
try {
  fs.mkdirSync(ARTIFACTS, { recursive: true });
} catch (e) {
  void e;
}

function writeJson(name, data) {
  try {
    fs.writeFileSync(path.join(ARTIFACTS, name), JSON.stringify(data, null, 2));
  } catch (e) {
    void e;
  }
}

function uniqueId(tag) {
  return `qa.${tag}.${Date.now()}.${Math.floor(Math.random() * 1e6)}`;
}

async function addBook(request, title, fee) {
  const resp = await request.post(`${BACKEND}/api/books`, { data: { title, fee } });
  expect(resp.ok(), `adding book "${title}" should succeed`).toBeTruthy();
  return resp.json();
}

test('[P2P] can add a book and check it out', async ({ page }) => {
  await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });
  const uId = uniqueId('book');
  await page.fill('input[placeholder="Book Title"]', uId);
  await page.fill('input[placeholder="Base Late Fee"]', '5');
  await page.click('[data-testid="add-btn"]');
  await expect(page.locator('.container')).toContainText(uId);
});

test('[F2P][D1] a base fee of $19.99 does not suffer float drift dropping a penny', async ({ request }) => {
  const book = await addBook(request, uniqueId('d1-float'), 19.99);
  writeJson('d1_book.json', book);

  expect(
    book.fee,
    'a base fee of $19.99 must be recorded as exactly 19.99, not silently dropped to 19.98'
  ).toBe(19.99);
});

test('[F2P][D2] returning a book checks it out to the first person in the hold queue, not the last', async ({
  request
}) => {
  const book = await addBook(request, uniqueId('d2-fifo'), 5);
  await request.post(`${BACKEND}/api/books/${book.id}/checkout`, { data: { patron: 'Owner' } });
  await request.post(`${BACKEND}/api/books/${book.id}/hold`, { data: { patron: 'First In Line' } });
  await request.post(`${BACKEND}/api/books/${book.id}/hold`, { data: { patron: 'Last In Line' } });

  const returnResp = await request.post(`${BACKEND}/api/books/${book.id}/return`);
  const returned = await returnResp.json();
  writeJson('d2_returned.json', returned);

  expect(
    returned.checkedOutTo,
    'the hold queue must be strict first-in-first-out, not a last-in-first-out stack'
  ).toBe('First In Line');
});

test('[F2P][D3] canceling a hold instantly removes the patron from the UI list', async ({ request, page }) => {
  const book = await addBook(request, uniqueId('d3-stale'), 5);
  await request.post(`${BACKEND}/api/books/${book.id}/checkout`, { data: { patron: 'Owner' } });
  await request.post(`${BACKEND}/api/books/${book.id}/hold`, { data: { patron: 'CancelMe' } });
  // A second hold keeps the queue container itself rendered after the
  // first is canceled -- with only one hold, canceling it would make the
  // whole container disappear rather than just removing one entry from
  // it, which would test something different from what this defect is
  // actually about.
  await request.post(`${BACKEND}/api/books/${book.id}/hold`, { data: { patron: 'StaysInQueue' } });

  await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });
  await page.reload({ waitUntil: 'domcontentloaded' });
  const queueList = page.getByTestId(`queue-${book.id}`);
  await expect(queueList).toContainText('CancelMe');

  await page.getByTestId(`cancel-hold-${book.id}-CancelMe`).click();

  await expect(
    queueList,
    'the hold queue must refresh immediately after canceling a hold, without a page reload'
  ).not.toContainText('CancelMe', { timeout: 8000 });
  await expect(queueList, 'other holds must remain in the queue after an unrelated cancellation').toContainText(
    'StaysInQueue'
  );
});

test('[F2P][D4] archiving a book successfully removes it from the catalog', async ({ request, page }) => {
  const book = await addBook(request, uniqueId('d4-archive'), 5);

  await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });
  await page.reload({ waitUntil: 'domcontentloaded' });
  const archiveButton = page.getByTestId(`archive-${book.id}`);
  await archiveButton.waitFor({ state: 'attached', timeout: 10000 });
  await archiveButton.click();

  await expect(page.getByTestId(`book-${book.id}`)).toHaveCount(0, { timeout: 8000 });

  const listRes = await request.get(`${BACKEND}/api/books`);
  const data = await listRes.json();
  const target = data.books.find((b) => b.id === book.id);
  writeJson('d4_book_after.json', target);

  expect(target && target.archived, 'the archive route must correctly coerce the ID and archive the book').toBe(
    true
  );
});

test('[F2P][D5] rapid double-clicking prevents the same patron from being added to the queue twice', async ({
  page,
  request
}) => {
  const uId = uniqueId('d5-race');
  await addBook(request, uId, 5);

  await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });
  await page.reload({ waitUntil: 'domcontentloaded' });

  const card = page.locator('.card', { hasText: uId });
  await card.locator('input[placeholder="Patron Name"]').fill('Owner');
  await card.locator('button:has-text("Checkout")').click();
  await expect(card.getByText('Checked out to Owner')).toBeVisible({ timeout: 8000 });

  await card.locator('input[placeholder="Patron Name"]').fill('DoubleSubmitter');
  const holdButton = card.locator('button:has-text("Place Hold")');
  await holdButton.waitFor({ state: 'attached', timeout: 10000 });

  // Dispatch two clicks back-to-back inside the page's own JS turn, before
  // either handler has had a chance to await anything -- two separate
  // locator.click() calls can get serialized by Playwright's own
  // actionability waiting and land after the first hold already
  // completed, which would pass vacuously either way.
  await holdButton.evaluate((el) => {
    el.click();
    el.click();
  });

  await page.waitForTimeout(1000);
  const res = await request.get(`${BACKEND}/api/books`);
  const data = await res.json();
  const book = data.books.find((b) => b.title === uId);
  writeJson('d5_holds.json', book.holds);

  expect(book.holds.length, 'a rapid double-click on Place Hold must not add the same patron twice').toBe(1);
});

test('[F2P][D6] long hold queues are not visually clipped', async ({ request, page }) => {
  const book = await addBook(request, uniqueId('d6-layout'), 5);
  await request.post(`${BACKEND}/api/books/${book.id}/checkout`, { data: { patron: 'Owner' } });
  for (let i = 0; i < 5; i++) {
    // eslint-disable-next-line no-await-in-loop
    await request.post(`${BACKEND}/api/books/${book.id}/hold`, { data: { patron: `Patron-${i}` } });
  }

  await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });
  const queueEl = page.getByTestId(`queue-${book.id}`);

  // The bug is content that's cut off and permanently unreachable, not
  // merely a container shorter than its content -- a valid fix can either
  // remove the height constraint entirely, or keep it but make the
  // overflow scrollable so every hold is still reachable. Only a hard
  // clip (overflow: hidden while content overflows) is the actual defect.
  const clipInfo = await queueEl.evaluate((el) => {
    const style = getComputedStyle(el);
    return { overflows: el.scrollHeight > el.clientHeight, overflowY: style.overflowY };
  });
  const isHardClipped = clipInfo.overflows && clipInfo.overflowY === 'hidden';

  writeJson('d6_clipped.json', clipInfo);

  expect(
    isHardClipped,
    'the hold queue must not silently clip overflow with no way to reach it -- every hold should be visible or reachable by scrolling'
  ).toBe(false);
});

test('[F2P][D7] archived books are excluded from the total catalog count', async ({ request, page }) => {
  const before = await (await request.get(`${BACKEND}/api/books`)).json();

  const book = await addBook(request, uniqueId('d7-integrity'), 5);
  const afterAdd = await (await request.get(`${BACKEND}/api/books`)).json();
  expect(
    afterAdd.totalBooks - before.totalBooks,
    'adding one book should increase the total catalog count by exactly one'
  ).toBe(1);

  const deleteResp = await request.delete(`${BACKEND}/api/books/${book.id}`);
  expect(deleteResp.ok(), 'archiving the book should succeed').toBeTruthy();

  const afterArchive = await (await request.get(`${BACKEND}/api/books`)).json();
  writeJson('d7_counts.json', { before: before.totalBooks, afterAdd: afterAdd.totalBooks, afterArchive: afterArchive.totalBooks });

  expect(
    afterArchive.totalBooks,
    'archiving a book must remove it from the total catalog count, not just from the visible list'
  ).toBe(before.totalBooks);
});

test('[P2P] a book with no holds returns to Available when checked out and then returned', async ({ request }) => {
  const book = await addBook(request, uniqueId('p2p-return'), 5);
  await request.post(`${BACKEND}/api/books/${book.id}/checkout`, { data: { patron: 'Owner' } });

  const returnResp = await request.post(`${BACKEND}/api/books/${book.id}/return`);
  const returned = await returnResp.json();

  expect(returned.checkedOutTo, 'returning a book with no holds should make it Available again').toBeNull();
});

test('[F2P][D8] restoring an archived book preserves its hold queue', async ({ request }) => {
  const book = await addBook(request, uniqueId('d8-restore'), 5);
  await request.post(`${BACKEND}/api/books/${book.id}/checkout`, { data: { patron: 'Owner' } });
  await request.post(`${BACKEND}/api/books/${book.id}/hold`, { data: { patron: 'Waiting1' } });
  await request.post(`${BACKEND}/api/books/${book.id}/hold`, { data: { patron: 'Waiting2' } });

  const archiveResp = await request.delete(`${BACKEND}/api/books/${book.id}`);
  expect(archiveResp.ok(), 'archiving the book should succeed').toBeTruthy();

  const restoreResp = await request.post(`${BACKEND}/api/books/${book.id}/restore`);
  expect(restoreResp.ok(), 'restoring with no naming conflict should succeed').toBeTruthy();
  const restored = await restoreResp.json();
  writeJson('d8_restored_book.json', restored);

  expect(
    restored.holds,
    'restoring a book must be a pure archived-flag toggle -- it must never discard the hold queue'
  ).toEqual(['Waiting1', 'Waiting2']);
});

test('[F2P][D4] archiving a book through the UI moves it to the archived section and restoring brings it back', async ({
  page,
  request
}) => {
  const book = await addBook(request, uniqueId('p2p-archive-ui'), 5);
  await page.goto(FRONTEND, { waitUntil: 'domcontentloaded' });
  await page.reload({ waitUntil: 'domcontentloaded' });

  await page.getByTestId(`archive-${book.id}`).click();
  await expect(page.getByTestId('archived-section'), 'archiving should move the book into the archived section').toContainText(
    book.title,
    { timeout: 8000 }
  );

  await page.getByTestId(`restore-${book.id}`).click();
  await expect(
    page.getByTestId(`book-${book.id}`),
    'restoring should bring the book back into the main catalog'
  ).toBeVisible({ timeout: 8000 });
});

test('[F2P][D9] adding a book with a title already active in the catalog is rejected', async ({ request }) => {
  const title = uniqueId('d9-dup');
  await addBook(request, title, 5);

  const dupResp = await request.post(`${BACKEND}/api/books`, { data: { title, fee: 10 } });
  writeJson('d9_dup_status.json', { status: dupResp.status() });

  expect(dupResp.ok(), 'adding a book whose title is already active in the catalog must be rejected').toBeFalsy();

  const list = await (await request.get(`${BACKEND}/api/books`)).json();
  const matches = list.books.filter((b) => b.title === title && !b.archived);
  expect(matches.length, 'a rejected duplicate title must not actually be added').toBe(1);
});

test('[P2P] a title freed up by archiving can be reused by a new book', async ({ request }) => {
  const title = uniqueId('d9-reuse');
  const original = await addBook(request, title, 5);

  await request.delete(`${BACKEND}/api/books/${original.id}`);

  const reuseResp = await request.post(`${BACKEND}/api/books`, { data: { title, fee: 8 } });
  writeJson('d9_reuse_status.json', { status: reuseResp.status() });

  expect(reuseResp.ok(), 'a title freed up by archiving the only book that had it must be allowed to be reused').toBeTruthy();
});

test('[F2P][D10] restoring a book is rejected if another active book has since taken its title', async ({
  request
}) => {
  const title = uniqueId('d10-conflict');
  const original = await addBook(request, title, 5);

  const archiveResp = await request.delete(`${BACKEND}/api/books/${original.id}`);
  expect(archiveResp.ok(), 'archiving the original book should succeed').toBeTruthy();

  // A new active book now occupies the same title the archived one had.
  await addBook(request, title, 8);

  const restoreResp = await request.post(`${BACKEND}/api/books/${original.id}/restore`);
  writeJson('d10_conflict_status.json', { status: restoreResp.status() });

  expect(
    restoreResp.ok(),
    'restoring a book must be rejected if its title is now taken by a different active book'
  ).toBeFalsy();

  const archived = await (await request.get(`${BACKEND}/api/books/archived`)).json();
  const stillArchived = archived.find((b) => b.id === original.id);
  expect(stillArchived, 'a rejected restore must leave the book archived, not silently restore it').toBeTruthy();
});
