export function createCutHistory(limit = 30) {
  const previous = [];
  const next = [];
  return {
    get canUndo() { return previous.length > 0; },
    get canRedo() { return next.length > 0; },
    record(shots,playhead) {
      previous.push(structuredClone({shots,playhead}));
      if (previous.length > limit) previous.shift();
      next.length = 0;
    },
    move(direction,shots,playhead) {
      const [from,to] = direction === 'undo' ? [previous,next] : [next,previous];
      if (!from.length) return undefined;
      to.push(structuredClone({shots,playhead}));
      return from.pop();
    },
    clear() {
      previous.length = 0;
      next.length = 0;
    }
  };
}
