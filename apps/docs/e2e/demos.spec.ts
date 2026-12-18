import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { expect, test } from "@playwright/test";

const DIST = join(import.meta.dirname, "..", "dist");
const DEPLOYED = Boolean(process.env.BASE_URL);

const DEMO_ATTRIBUTE = /<[^>]*\sdata-demo[=\s>]/;
const UNKNOWN_VIEWPORT_KEY = 'Viewport argument key "interactive-widget" not recognized and ignored.';

const pages = (dir: string): string[] =>
	readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) return pages(path);
		return entry.name === "index.html" ? [path] : [];
	});

const demoPages = DEPLOYED
	? []
	: pages(DIST)
			.filter((path) => DEMO_ATTRIBUTE.test(readFileSync(path, "utf8")))
			.map(
				(path) =>
					`/${relative(DIST, path)
						.replaceAll("\\", "/")
						.replace(/index\.html$/, "")}`,
			)
			.sort();

test("discovers the demo pages from what was built, so this suite cannot silently shrink", () => {
	test.skip(DEPLOYED, "the page list comes from a local build, which a run against a deployed site has none of");
	expect(demoPages.length).toBeGreaterThanOrEqual(60);
});

for (const path of demoPages) {
	test(`demos hydrate without throwing on ${path}`, async ({ page }) => {
		const failures: string[] = [];
		page.on("pageerror", (error) => failures.push(`pageerror: ${error.message}`));
		page.on("console", (message) => {
			if (message.type() === "error" && message.text() !== UNKNOWN_VIEWPORT_KEY) {
				failures.push(`console.error: ${message.text()}`);
			}
		});

		const response = await page.goto(path);
		expect(response?.status(), path).toBe(200);

		const demos = page.locator("[data-demo]");
		const count = await demos.count();
		expect(count, `${path} serves data-demo but renders none`).toBeGreaterThan(0);

		for (let index = 0; index < count; index += 1) {
			const demo = demos.nth(index);
			await demo.scrollIntoViewIfNeeded();
			await expect
				.poll(() => demo.evaluate((element) => element.childElementCount), {
					timeout: 5_000,
					message: `${path} demo #${index} is an empty frame`,
				})
				.toBeGreaterThan(0);
		}

		await expect(page.locator("astro-island[ssr]"), `${path} has an island that never hydrated`).toHaveCount(0, {
			timeout: 10_000,
		});
		await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));

		expect(failures, path).toEqual([]);
	});
}
