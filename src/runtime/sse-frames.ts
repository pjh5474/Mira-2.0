/** Dispatch only complete SSE events. An EOF does not delimit the last event. */
export class SseFrames {
  #decoder = new TextDecoder();
  #line = "";
  #afterCr = false;
  #data: string[] = [];
  #event = "";

  push(bytes: Uint8Array, dispatch: (data: string, event: string) => void) {
    for (const char of this.#decoder.decode(bytes, { stream: true })) {
      if (char === "\n" && this.#afterCr) { this.#afterCr = false; continue; }
      this.#afterCr = char === "\r";
      if (char !== "\r" && char !== "\n") { this.#line += char; continue; }
      const line = this.#line;
      this.#line = "";
      if (line === "") {
        if (this.#data.length) dispatch(this.#data.join("\n"), this.#event);
        this.#data = [];
        this.#event = "";
      } else if (line.startsWith("data:") || line === "data") {
        this.#data.push(line.slice(5).replace(/^ /, ""));
      } else if (line.startsWith("event:") || line === "event") {
        this.#event = line.slice(6).replace(/^ /, "");
      }
    }
  }
}
