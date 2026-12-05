(() => {
  if (location.hash === '#studio') {
    location.replace('studio.html');
    return;
  }
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  if (location.hash || reducedMotion.matches) return;
  const root = document.documentElement;
  try {
    if (sessionStorage.getItem('clipmochi-opening-shown')) return;
    sessionStorage.setItem('clipmochi-opening-shown','1');
  } catch {
    // The opening still works when storage is unavailable.
  }

  root.setAttribute('data-opening','');
  document.addEventListener('readystatechange',() => {
    const screen = document.querySelector('.opening-screen');
    const skip = screen.querySelector('.opening-skip');
    const timeout = setTimeout(finish,2450);

    function finish() {
      clearTimeout(timeout);
      const restoreFocus = screen.contains(document.activeElement);
      root.removeAttribute('data-opening');
      screen.remove();
      document.removeEventListener('keydown',onKey);
      document.removeEventListener('focusin',onFocus);
      reducedMotion.removeEventListener('change',onPreference);
      dispatchEvent(new Event('clipmochi:opening-finished'));
      if (restoreFocus) document.querySelector('header .brand').focus({preventScroll:true});
    }
    function onKey(event) {
      if (event.key === 'Escape') finish();
    }
    function onFocus(event) {
      if (!screen.contains(event.target)) finish();
    }
    function onPreference(event) {
      if (event.matches) finish();
    }
    skip.addEventListener('click',finish);
    screen.addEventListener('animationend',event => {
      if (event.target === screen && event.animationName === 'opening-exit') finish();
    });
    document.addEventListener('keydown',onKey);
    document.addEventListener('focusin',onFocus);
    reducedMotion.addEventListener('change',onPreference);
  },{once:true});
})();
