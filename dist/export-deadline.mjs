export function exportStage(work,signal,ms,message) {
  signal.throwIfAborted();
  let timer;
  let cancel;
  const interruption = new Promise((_,reject) => {
    timer = setTimeout(() => reject(new Error(message)),ms);
    cancel = () => reject(signal.reason);
    signal.addEventListener('abort',cancel,{once:true});
  });
  // The caller may need to start Web Audio while the click is still active.
  return Promise.race([interruption,Promise.resolve().then(() => {
    signal.throwIfAborted();
    return work();
  })]).finally(() => {
    clearTimeout(timer);
    signal.removeEventListener('abort',cancel);
  });
}
