import { test } from "node:test";
import assert from "node:assert/strict";

import { EDIT_ALPHABET, cleanCode, codeKind, codeRemaining, formatCode } from "@/lib/code-format";
import { accessFor, generateCode, generateEditCode } from "@/lib/codes";
import { Limiter } from "@/lib/limiter";
import { accessCodeSchema } from "@/lib/validation";

test("share codes are 6 digits, edit codes a letter plus seven characters from the safe alphabet", () => {
  for (let i = 0; i < 2000; i++) {
    assert.match(generateCode(), /^\d{6}$/);
    const e = generateEditCode();
    assert.equal(codeKind(e), "edit", e);
    assert.ok(![...e].some((c) => "01OIL".includes(c)), e);
  }
  assert.ok(!/[01OIL]/.test(EDIT_ALPHABET));
});

test("typed codes are cleaned: case, dashes and spaces don't matter", () => {
  assert.equal(cleanCode("k7mq-4qxz"), "K7MQ4QXZ");
  assert.equal(cleanCode(" K7MQ 4QXZ "), "K7MQ4QXZ");
  assert.equal(cleanCode("482 913"), "482913");
  assert.equal(cleanCode("4829135"), "482913");
  assert.equal(cleanCode("K7MQ4QXZ99"), "K7MQ4QXZ");
  assert.equal(cleanCode(""), "");
});

test("only complete, valid codes count", () => {
  assert.equal(codeKind("482913"), "digits");
  assert.equal(codeKind("K7MQ4QXZ"), "edit");
  assert.equal(codeKind("48291"), null);
  assert.equal(codeKind("K7MQ4QX"), null);
  assert.equal(codeKind("K7MQ4QX0"), null, "0 isn't in the alphabet");
  assert.equal(codeKind("27MQ4QXZ"), null, "edit codes start with a letter");
});

test("edit codes are shown in two groups, also while typing", () => {
  assert.equal(formatCode("K7MQ4QXZ"), "K7MQ-4QXZ");
  assert.equal(formatCode("K7MQ4"), "K7MQ-4");
  assert.equal(formatCode("K7MQ"), "K7MQ");
  assert.equal(formatCode("482913"), "482913");
  assert.equal(codeRemaining(""), 6);
  assert.equal(codeRemaining("48"), 4);
  assert.equal(codeRemaining("K7M"), 5);
});

test("access: new edit codes, old 6-digit edit codes and share codes", () => {
  const fresh = { shareCode: "482913", editCode: "K7MQ4QXZ" };
  assert.equal(accessFor(fresh, "k7mq-4qxz"), "edit");
  assert.equal(accessFor(fresh, "482913"), "view");
  assert.equal(accessFor(fresh, "482914"), null);
  assert.equal(accessFor(fresh, "K7MQ4QXY"), null);
  assert.equal(accessFor(fresh, "K7MQ"), null);

  const older = { shareCode: "482913", editCode: "731046" };
  assert.equal(accessFor(older, "731046"), "edit");
  assert.equal(accessFor(older, "482913"), "view");
});

test("the code schema accepts both formats and returns the cleaned code", () => {
  assert.equal(accessCodeSchema.parse(" k7mq-4qxz"), "K7MQ4QXZ");
  assert.equal(accessCodeSchema.parse("731046"), "731046");
  assert.equal(accessCodeSchema.safeParse("12345").success, false);
});

test("attempt limiter blocks after the limit and frees up after the window", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const l = new Limiter(3, 60_000);
  for (let i = 0; i < 3; i++) {
    assert.equal(l.blockedFor("a"), 0);
    l.fail("a");
  }
  assert.ok(l.blockedFor("a") > 0);
  assert.equal(l.blockedFor("b"), 0, "other visitors aren't affected");
  t.mock.timers.tick(60_001);
  assert.equal(l.blockedFor("a"), 0);
  l.fail("a");
  l.clear("a");
  assert.equal(l.blockedFor("a"), 0);
});
