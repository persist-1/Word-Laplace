import assert from "node:assert/strict";

export async function assertIconCenters(page) {
  const offsets = await page.locator("button:visible").evaluateAll((buttons) =>
    buttons.flatMap((button) => {
      const icons = button.querySelectorAll(":scope > svg");
      if (button.innerText.trim() || icons.length !== 1) return [];
      const box = button.getBoundingClientRect();
      const icon = icons[0].getBoundingClientRect();
      return [{
        label: button.getAttribute("aria-label") || button.className,
        x: Math.abs(icon.x + icon.width / 2 - box.x - box.width / 2),
        y: Math.abs(icon.y + icon.height / 2 - box.y - box.height / 2),
      }];
    }),
  );
  assert.deepEqual(offsets.filter(({ x, y }) => x > 0.55 || y > 0.55), []);
}
