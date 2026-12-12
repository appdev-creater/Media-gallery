type BackHandler = () => boolean;

interface BackEntry {
  id: number;
  handler: BackHandler;
}

let nextId = 1;
const stack: BackEntry[] = [];
const listeners = new Set<() => void>();

function notifyListeners() {
  for (const listener of listeners) {
    listener();
  }
}

export function pushBackHandler(handler: BackHandler): () => void {
  const id = nextId++;
  stack.push({ id, handler });
  notifyListeners();

  return () => {
    const idx = stack.findIndex((entry) => entry.id === id);
    if (idx !== -1) {
      stack.splice(idx, 1);
      notifyListeners();
    }
  };
}

export function dispatchBackHandler(): boolean {
  for (let i = stack.length - 1; i >= 0; i--) {
    const entry = stack[i];
    if (entry.handler()) {
      return true;
    }
  }
  return false;
}

export function hasActiveBackHandlers(): boolean {
  return stack.length > 0;
}

export function subscribeBackHandlers(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
