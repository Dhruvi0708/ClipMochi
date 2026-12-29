// Query active clips without scanning a long cut on every frame.
export function indexClipIntervals(clips) {
  if (clips.length < 96) return () => clips;
  const order = clips.map((clip,index) => ({clip,index})).sort((a,b) => a.clip.start-b.clip.start);
  const capacity = 2**Math.ceil(Math.log2(order.length));
  const ends = new Float64Array(capacity*2);
  for (const [index,{clip}] of order.entries()) ends[capacity+index] = clip.start+clip.length;
  for (let node = capacity-1; node > 0; node--) ends[node] = Math.max(ends[2*node],ends[2*node+1]);
  return time => {
    const found = [];
    function visit(node,from,to) {
      if (ends[node]+1e-9 < time || from >= order.length || order[from].clip.start > time) return;
      if (to-from === 1) {
        found.push(order[from]);
        return;
      }
      const middle = (from+to)/2;
      visit(node*2,from,middle);
      visit(node*2+1,middle,to);
    }
    visit(1,0,capacity);
    return found.sort((a,b) => a.index-b.index).map(({clip}) => clip);
  };
}
