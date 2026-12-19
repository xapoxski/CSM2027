import test from "node:test";
import assert from "node:assert/strict";
import { normalizeRepairs, parseMatrixModels } from "./repair-matrix.js";

test("læser modeller fra bookingmodulets Next-data", () => {
  const html = `<script>self.__next_f.push([1,"{\\"brands\\":[\\"Apple\\"],\\"models\\":[{\\"name\\":\\"iPhone 16 Plus\\",\\"slug\\":\\"iphone-16-plus\\",\\"brand\\":\\"Apple\\",\\"category\\":\\"iPhone\\"},{\\"name\\":\\"iPad Air 6 (2024)\\",\\"slug\\":\\"ipad-air-6\\",\\"brand\\":\\"Apple\\",\\"category\\":\\"iPad\\"}]}"])</script>`;
  assert.deepEqual(parseMatrixModels(html), [
    { name: "iPhone 16 Plus", slug: "iphone-16-plus", brand: "Apple", category: "iPhone" },
    { name: "iPad Air 6 (2024)", slug: "ipad-air-6", brand: "Apple", category: "iPad" },
  ]);
});

test("filtrerer ugyldige reparationspriser", () => {
  assert.deepEqual(normalizeRepairs([
    { name: "Skærmskift, Original", price: 1995 },
    { name: "", price: 100 },
    { name: "Ugyldig", price: "ikke en pris" },
  ]), [{ name: "Skærmskift, Original", price: 1995 }]);
});
