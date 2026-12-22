/**
 * Least-recently-used map. It holds at most `limit` entries, whose weights add
 * up to at most `room`. A limit of 0 turns caching off.
 */
export class LruCache<V> {
  readonly #limit: number;
  readonly #room: number;
  readonly #map = new Map<string, { value: V; weight: number }>();
  #weight = 0;

  constructor(limit: number, room: number) {
    this.#limit = limit;
    this.#room = room;
  }

  get(key: string): V | undefined {
    const entry = this.#map.get(key);
    if (!entry) return undefined;
    this.#map.delete(key);
    this.#map.set(key, entry);
    return entry.value;
  }

  set(key: string, value: V, weight: number): void {
    // Something large is seldom needed twice, and would push out everything else.
    if (this.#limit <= 0 || weight > this.#room / 2) return;
    this.#map.set(key, { value, weight });
    this.#weight += weight;
    for (const [oldest, entry] of this.#map) {
      if (this.#map.size <= this.#limit && this.#weight <= this.#room) break;
      this.#map.delete(oldest);
      this.#weight -= entry.weight;
    }
  }

  clear(): void {
    this.#map.clear();
    this.#weight = 0;
  }
}
