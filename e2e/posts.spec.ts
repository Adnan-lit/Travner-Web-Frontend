import { expect, test } from '@playwright/test';
import { mockApi, regularUser } from './mocks';

test.describe('community posts', () => {
  test.beforeEach(async ({ page }) => {
    await mockApi(page, { authenticated: true, user: regularUser });
  });

  test('the post list renders API results', async ({ page }) => {
    await page.route(/\/api\/posts(?:\?|$)/, async (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: [
            {
              id: 'p1',
              title: 'Weekend in Lisbon',
              content: 'A long enough story about Lisbon.',
              authorName: 'alice',
              location: 'Lisbon',
              tags: ['food'],
              createdAt: '2026-11-20T10:00:00Z',
            },
          ],
          pagination: { page: 0, size: 10, totalElements: 1, totalPages: 1, first: true, last: true },
        }),
      }),
    );

    await page.goto('/community');
    await expect(page.locator('.post-card')).toHaveCount(1);
    await expect(page.getByText('Weekend in Lisbon')).toBeVisible();
  });

  test('trending posts come from the ranked endpoint and link to the post', async ({ page }) => {
    let trendingQuery = '';
    await page.route('**/api/posts/trending**', async (route) => {
      trendingQuery = new URL(route.request().url()).search;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: [
            { id: 't1', title: 'Sajek Valley sunrise', upvotes: 12, downvotes: 2, commentCount: 4, location: 'Sajek' },
            { id: 't2', title: 'Sylhet tea gardens', upvotes: 5, downvotes: 0, commentCount: 1 },
          ],
        }),
      });
    });

    await page.goto('/community');
    const trending = page.getByRole('region', { name: 'Trending this week' });
    await expect(trending.getByRole('link')).toHaveCount(2);
    await expect(trending).toContainText('10 votes · 4 comments · Sajek');
    expect(trendingQuery).toBe('?days=7&limit=5');

    await trending.getByRole('link', { name: /Sajek Valley sunrise/ }).click();
    await expect(page).toHaveURL(/\/community\/t1$/);
  });

  test('the trending section stays hidden when there is nothing trending', async ({ page }) => {
    await page.route('**/api/posts/trending**', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: [] }),
      }),
    );

    await page.goto('/community');
    await expect(page.getByRole('heading', { name: 'No stories yet' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Trending this week' })).toHaveCount(0);
  });

  test('a signed-in traveler can create a post', async ({ page }) => {
    let created = false;
    await page.route(/\/api\/posts(?:\?|$)/, async (route) => {
      if (route.request().method() === 'POST') {
        created = true;
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ success: true, data: { id: 'p2', title: 'My new post' } }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: [] }),
      });
    });

    await page.goto('/community/new');
    await page.locator('#title').fill('My new post');
    await page.locator('#content').fill('This is a detailed travel story about my trip.');
    await page.locator('button[type=submit]').click();

    await expect(page).toHaveURL(/\/community$/);
    expect(created).toBe(true);
  });

  test('tabs and search query the server instead of re-sorting the loaded page', async ({ page }) => {
    const requests: string[] = [];
    const empty = JSON.stringify({
      success: true,
      data: [],
      pagination: { page: 0, size: 12, totalElements: 0, totalPages: 0, first: true, last: true },
    });
    await page.route(/\/api\/posts(\/(search|feed))?(\?|$)/, async (route) => {
      const url = new URL(route.request().url());
      requests.push(url.pathname + url.search);
      await route.fulfill({ status: 200, contentType: 'application/json', body: empty });
    });

    await page.goto('/community');
    await expect(page.getByRole('heading', { name: 'No stories yet' })).toBeVisible();

    await page.getByRole('button', { name: 'Popular' }).click();
    await expect.poll(() => requests.some((r) => r.includes('sortBy=upvotes'))).toBe(true);

    await page.getByRole('button', { name: 'Following' }).click();
    await expect.poll(() => requests.some((r) => r.startsWith('/api/posts/feed'))).toBe(true);
    await expect(page.getByText('Stories from travellers you follow will show up here.')).toBeVisible();

    await page
      .getByPlaceholder(/search/i)
      .first()
      .fill('sajek');
    await expect
      .poll(() => requests.some((r) => r.startsWith('/api/posts/search') && r.includes('query=sajek')))
      .toBe(true);
  });
});
