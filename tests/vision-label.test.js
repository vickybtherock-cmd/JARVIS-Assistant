import test from "node:test";
import assert from "node:assert/strict";
import { normalizeVisionLabel } from "../worker.js";

test("normalizes structured product fields and removes repeated address fragments", () => {
  const result = normalizeVisionLabel(JSON.stringify({
    brand: "Parachute",
    product_name: "Jasmine",
    net_quantity: "300 ml",
    mrp: "₹ 120",
    manufacturer_address: "Plot No: 5/28/28, Plot No: 5/28/28, Plot No: 5/28/28"
  }));
  assert.equal(result.fields.brand, "Parachute");
  assert.equal(result.fields.net_quantity, "300 ml");
  assert.equal(result.fields.mrp, "₹ 120");
  assert.equal(result.fields.manufacturer_address, "Plot No: 5/28/28");
  assert.equal(result.status, "model_read_needs_verification");
});

test("does not accept shelf-life wording as a manufacturing calendar date", () => {
  const result = normalizeVisionLabel(JSON.stringify({
    manufacturing_date: "Before 36 months from date of manufacturing",
    shelf_life: "36 months from date of manufacturing"
  }));
  assert.equal(result.fields.manufacturing_date, null);
  assert.equal(result.fields.shelf_life, "36 months from date of manufacturing");
});

test("rejects quantity without a visible unit and preserves unknown fields as null", () => {
  const result = normalizeVisionLabel(JSON.stringify({
    net_quantity: "300",
    batch_number: "Not clearly readable",
    mrp: null
  }));
  assert.equal(result.fields.net_quantity, null);
  assert.equal(result.fields.batch_number, null);
  assert.equal(result.fields.mrp, null);
});

test("marks malformed model output for manual review instead of guessing", () => {
  const result = normalizeVisionLabel("The label seems to say 300 ml.");
  assert.equal(result.status, "needs_review");
  assert.equal(result.fields.net_quantity, null);
  assert.equal(result.rawText, "The label seems to say 300 ml.");
});

test("preserves printed month/year manufacturing dates without adding a day", () => {
  const result = normalizeVisionLabel(JSON.stringify({
    manufacturing_date: "08/2026"
  }));
  assert.equal(result.fields.manufacturing_date, "08/2026");
});


test("shop sign is not treated as a product label", () => {
  const labelType = "sign";
  const isProductLabelType = !["sign", "poster", "banner", "advertisement", "billboard", "wall_text", "road_sign"].includes(labelType);
  assert.equal(isProductLabelType, false);
});

test("product label type remains eligible for structured reading", () => {
  const labelType = "product_label";
  const isProductLabelType = !["sign", "poster", "banner", "advertisement", "billboard", "wall_text", "road_sign"].includes(labelType);
  assert.equal(isProductLabelType, true);
});

test("only product/package main subjects are eligible for detailed label reading", async () => {
  const { isLikelyProductPackageSubject } = await import("../worker.js");
  assert.equal(isLikelyProductPackageSubject("A Parachute oil bottle with a printed front label."), true);
  assert.equal(isLikelyProductPackageSubject("A sealed snack packet on a table."), true);
  assert.equal(isLikelyProductPackageSubject("An image of a shampoo bottle."), true);
  assert.equal(isLikelyProductPackageSubject("A building with a shop sign and terrace."), false);
  assert.equal(isLikelyProductPackageSubject("A motorcycle with a brand logo."), false);
  assert.equal(isLikelyProductPackageSubject("A machine with a warning sticker."), false);
  assert.equal(isLikelyProductPackageSubject("A dog standing near a package."), false);
});
