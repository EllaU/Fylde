import { describe, expect, it } from "vitest";
import { nextDispatchDate } from "../src/lib/dispatch";

const XMAS = [
  "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27", "2026-12-28",
  "2026-12-31", "2027-01-01", "2027-01-02",
];

describe("nextDispatchDate (Part 2)", () => {
  it("same day when approved on a weekday morning (winter, GMT)", () => {
    expect(nextDispatchDate(new Date("2027-01-11T09:00:00Z"))).toBe("2027-01-11");
  });
  it("next day when approved in the afternoon", () => {
    expect(nextDispatchDate(new Date("2027-01-11T12:30:00Z"))).toBe("2027-01-12");
  });
  it("Friday afternoon goes out on Monday", () => {
    expect(nextDispatchDate(new Date("2027-01-15T13:00:00Z"))).toBe("2027-01-18");
  });
  it("weekend approvals go out on Monday", () => {
    expect(nextDispatchDate(new Date("2027-01-16T09:00:00Z"))).toBe("2027-01-18");
  });
  it("skips closure dates", () => {
    expect(nextDispatchDate(new Date("2026-12-22T13:00:00Z"), XMAS)).toBe("2026-12-29");
  });
  // Add your own tests below (summer time, exactly 12:00, ...).

  describe("the 12:00 cut-off", () => {
    it("exactly 12:00 UK time goes out the next day", () => {
      expect(nextDispatchDate(new Date("2027-01-11T12:00:00Z"))).toBe("2027-01-12");
    });
    it("one millisecond before 12:00 goes out the same day", () => {
      expect(nextDispatchDate(new Date("2027-01-11T11:59:59.999Z"))).toBe("2027-01-11");
    });
  });

  describe("summer time (BST = UTC+1)", () => {
    it("11:30 BST (10:30 UTC) goes out the same day", () => {
      expect(nextDispatchDate(new Date("2027-07-12T10:30:00Z"))).toBe("2027-07-12");
    });
    it("12:00 BST is only 11:00 UTC but still misses the cut-off", () => {
      expect(nextDispatchDate(new Date("2027-07-12T11:00:00Z"))).toBe("2027-07-13");
    });
    it("uses the UK date, not the UTC date, around midnight", () => {
      // Sunday 23:30 UTC is already Monday 00:30 in London
      expect(nextDispatchDate(new Date("2027-06-13T23:30:00Z"))).toBe("2027-06-14");
    });
  });

  describe("clock changes", () => {
    it("handles the first BST weekday after clocks go forward", () => {
      // Mon 29 Mar 2027, 11:30 UTC = 12:30 BST
      expect(nextDispatchDate(new Date("2027-03-29T11:30:00Z"))).toBe("2027-03-30");
    });
    it("handles the first GMT weekday after clocks go back", () => {
      // Mon 1 Nov 2027, 11:30 UTC = 11:30 GMT
      expect(nextDispatchDate(new Date("2027-11-01T11:30:00Z"))).toBe("2027-11-01");
    });
    it("Friday afternoon over the clocks-forward weekend goes out on Monday", () => {
      expect(nextDispatchDate(new Date("2027-03-26T15:00:00Z"))).toBe("2027-03-29");
    });
  });

  describe("closures", () => {
    it("a morning approval on a closed weekday waits for the next open day", () => {
      expect(nextDispatchDate(new Date("2026-12-24T09:00:00Z"), XMAS)).toBe("2026-12-29");
    });
    it("a weekend approval skips a Monday bank holiday", () => {
      expect(nextDispatchDate(new Date("2027-05-01T10:00:00Z"), ["2027-05-03"])).toBe(
        "2027-05-04",
      );
    });
    it("runs of closures across the new year", () => {
      // Tue 29 Dec, afternoon -> 30 Dec is open
      expect(nextDispatchDate(new Date("2026-12-29T14:00:00Z"), XMAS)).toBe("2026-12-30");
      // Wed 30 Dec, afternoon -> 31, 1, 2 closed, 3 is Sunday -> Mon 4 Jan
      expect(nextDispatchDate(new Date("2026-12-30T14:00:00Z"), XMAS)).toBe("2027-01-04");
    });
  });

  it("rejects an invalid date", () => {
    expect(() => nextDispatchDate(new Date("not a date"))).toThrow(RangeError);
  });
});
