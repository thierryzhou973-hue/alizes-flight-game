export class EventBus {
  constructor() {
    this.listeners = new Map();
  }

  on(type, listener) {
    const group = this.listeners.get(type) ?? new Set();
    group.add(listener);
    this.listeners.set(type, group);
    return () => group.delete(listener);
  }

  emit(type, payload) {
    const group = this.listeners.get(type);
    if (!group) return;
    for (const listener of group) listener(payload);
  }
}
