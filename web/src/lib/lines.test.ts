import { expect, it, vi } from "vitest";

import { readLines } from "./lines";

function body(chunks: Uint8Array[], cancel = () => {}) {
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      const chunk = chunks.shift();
      if (chunk) controller.enqueue(chunk);
      else controller.close();
    },
    cancel,
  });
}

it("puts lines together however they were cut, also inside a character", async () => {
  const bytes = new TextEncoder().encode("first é\r\n\nsecond 🎬\nlast");
  const lines = [];
  for await (const line of readLines(body([...bytes].map((byte) => Uint8Array.of(byte))))) lines.push(line);
  expect(lines).toEqual(["first é", "second 🎬", "last"]);
});

it("tells the sender when the reader stops early", async () => {
  const cancel = vi.fn();
  const bytes = new TextEncoder().encode("one\ntwo\n");
  for await (const line of readLines(body([bytes, bytes, bytes], cancel))) if (line === "one") break;
  expect(cancel).toHaveBeenCalledOnce();
});
