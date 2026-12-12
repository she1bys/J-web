import { describe, expect, it } from "vitest";
import { mergeSynced, type SyncedData } from "../src/deviceSync";

const cloud = (keys: SyncedData["keys"]): SyncedData => ({ v: 1, keys });

describe("mergeSynced", () => {
  it("a first sign-in sends a guest's data up to an empty account", () => {
    const r = mergeSynced({ a: "1", b: "2" }, {}, null, false);
    expect(r.apply).toEqual({});
    expect(r.changedCloud).toBe(true);
    expect(Object.keys(r.data.keys).sort()).toEqual(["a", "b"]);
    expect(r.data.keys.a.value).toBe("1");
  });

  it("the account's newer value comes to this device", () => {
    const r = mergeSynced({ a: "old" }, { a: 100 }, cloud({ a: { value: "new", at: 200 } }), true);
    expect(r.apply).toEqual({ a: "new" });
    expect(r.changedCloud).toBe(false);
  });

  it("this device's newer value goes to the account", () => {
    const r = mergeSynced({ a: "mine" }, { a: 300 }, cloud({ a: { value: "theirs", at: 200 } }), true);
    expect(r.apply).toEqual({});
    expect(r.changedCloud).toBe(true);
    expect(r.data.keys.a).toEqual({ value: "mine", at: 300 });
  });

  it("keys only the account has arrive; keys only this device has go up", () => {
    const r = mergeSynced({ mine: "x" }, { mine: 50 }, cloud({ theirs: { value: "y", at: 10 } }), true);
    expect(r.apply).toEqual({ theirs: "y" });
    expect(r.data.keys.mine.value).toBe("x");
    expect(r.data.keys.theirs.value).toBe("y");
  });

  it("a deletion here wins over an older value in the account, and the other way round", () => {
    const gone = mergeSynced({}, { a: 500 }, cloud({ a: { value: "v", at: 100 } }), true);
    expect(gone.data.keys.a).toEqual({ value: null, at: 500 });
    expect(gone.changedCloud).toBe(true);
    const goneThere = mergeSynced({ a: "v" }, { a: 100 }, cloud({ a: { value: null, at: 500 } }), true);
    expect(goneThere.apply).toEqual({ a: null });
  });

  it("another account's data on this device never goes into this account", () => {
    const r = mergeSynced({ a: "someone else's", b: "theirs too" }, { a: 900, b: 900 }, cloud({ a: { value: "mine", at: 5 } }), false);
    expect(r.apply).toEqual({ a: "mine" });
    expect(r.changedCloud).toBe(false);
    expect(r.data.keys.b).toBeUndefined();
  });

  it("nothing to do when both sides agree", () => {
    const r = mergeSynced({ a: "same" }, { a: 100 }, cloud({ a: { value: "same", at: 100 } }), true);
    expect(r.apply).toEqual({});
    expect(r.changedCloud).toBe(false);
  });

  it("a value too big for the account stays on this device", () => {
    const big = "x".repeat(1_000_001);
    const r = mergeSynced({ big }, { big: 10 }, null, true);
    expect(r.data.keys.big).toBeUndefined();
    expect(r.changedCloud).toBe(false);
  });
});
