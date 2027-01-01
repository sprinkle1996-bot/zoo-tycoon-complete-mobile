/** The script this page was started with. Its name changes with every release. */
const scriptOf = (html: string): string | null => html.match(/assets\/index-[\w-]+\.js/)?.[0] ?? null;
function firstTry(release: string): boolean {
  try {
    if (sessionStorage.getItem('zt-update') === release) return false;
    sessionStorage.setItem('zt-update', release);
    return true;
  } catch {
    return false;
  }
}

const CHECK_EVERY = 5 * 60_000;

interface Game {
  isPlaying: () => boolean;
  atTitle: () => boolean;
  save: () => void;
}

/**
 * On a phone, the app usually wakes up where it was left instead of loading again, so a new release would go
 * unnoticed for days. This looks for one whenever the app comes back, and offers it.
 */
export function watchForUpdates(game: Game): void {
  const mine = scriptOf(document.documentElement.innerHTML);
  if (!mine) return;
  let last = performance.now();
  let found = false;

  const load = () => {
    try {
      if (game.isPlaying()) game.save();
    } catch {
      // No room to save: the last autosave has to do
    }
    window.location.reload();
  };

  const offer = () => {
    const bar = document.createElement('div');
    bar.className = 'zt-update-bar';
    bar.id = 'update-bar';
    bar.setAttribute('role', 'status');
    const text = document.createElement('span');
    text.textContent = 'A new version is ready. Your zoo will be saved.';
    const now = document.createElement('button');
    now.type = 'button';
    now.id = 'btn-update-now';
    now.textContent = 'Update';
    now.addEventListener('click', load);
    const later = document.createElement('button');
    later.type = 'button';
    later.className = 'later';
    later.textContent = 'Later';
    later.addEventListener('click', () => bar.remove());
    bar.append(text, now, later);
    document.body.append(bar);
  };

  const look = async () => {
    if (found || document.hidden) return;
    last = performance.now();
    try {
      const page = await fetch(`./index.html?now=${Date.now()}`, { cache: 'no-store' });
      const theirs = page.ok ? scriptOf(await page.text()) : null;
      if (!theirs || theirs === mine || found) return;
      found = true;
      // Nothing to lose on the title screen. Only try once, in case the old page keeps coming back
      if (game.atTitle() && firstTry(theirs)) load();
      else offer();
    } catch {
      // Offline
    }
  };

  const woke = () => {
    if (!document.hidden && performance.now() - last > 20_000) void look();
  };
  document.addEventListener('visibilitychange', woke);
  window.addEventListener('pageshow', woke);
  window.setTimeout(look, 4000);
  window.setInterval(look, CHECK_EVERY);
}
