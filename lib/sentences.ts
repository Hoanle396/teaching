/** Gom chữ stream thành từng câu để đọc ngay, không cắt giữa công thức $...$. */
export class SentenceSplitter {
  private buffer = "";

  push(chunk: string): string[] {
    this.buffer += chunk;
    const out: string[] = [];
    let inMath = false;
    let start = 0;
    for (let i = 0; i < this.buffer.length - 1; i++) {
      const c = this.buffer[i];
      if (c === "$") inMath = !inMath;
      if (inMath) continue;
      if (c === "\n" || (/[.?!:]/.test(c) && /\s/.test(this.buffer[i + 1]))) {
        const sentence = this.buffer.slice(start, i + 1).trim();
        if (sentence) out.push(sentence);
        start = i + 1;
      }
    }
    this.buffer = this.buffer.slice(start);
    return out;
  }

  flush(): string[] {
    const rest = this.buffer.trim();
    this.buffer = "";
    return rest ? [rest] : [];
  }
}
