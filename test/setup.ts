/** Every test starts at the same moment: the fixture and the code under test read the system clock. */
import { beforeEach, vi } from "vitest";
import { START } from "./fixture.ts";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: START * 1000 });
});
