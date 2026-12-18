import { test } from "node:test";
import assert from "node:assert/strict";
import { completedIncome } from "../src/core/driver-income.ts";

test("доход водителя: учитываются только завершённые поездки", () => {
  assert.equal(
    completedIncome([
      { status: "completed", price: 25000 },
      { status: "cancelled", price: 19000 },
      { status: "completed", price: 31000 },
    ]),
    56000,
  );
  assert.equal(completedIncome([{ status: "cancelled", price: 15000 }]), 0);
  assert.equal(completedIncome([]), 0);
});
