/**
 * Updates an element's contents to match new markup by changing only what differs. Buttons keep their
 * identity, so taps aren't lost, lists keep their place, and pictures aren't decoded again.
 */
export function morphInto(target: Element, html: string): void {
  const next = document.createElement('template');
  next.innerHTML = html;
  syncChildren(target, next.content);
}

function nextElement(n: ChildNode | null): ChildNode | null {
  while (n && n.nodeType !== Node.ELEMENT_NODE) n = n.nextSibling;
  return n;
}

function syncChildren(from: Node, to: Node): void {
  let old = from.firstChild;
  let fresh = to.firstChild;
  while (fresh) {
    const after = fresh.nextSibling;
    if (!old) {
      from.appendChild(fresh);
      fresh = after;
      continue;
    }
    if (!alike(old, fresh)) {
      // Something was inserted or removed: look a little ahead for the element we want
      const match = findAhead(old, fresh);
      if (match) {
        while (old && old !== match) {
          const gone: ChildNode = old;
          old = old.nextSibling;
          gone.remove();
        }
      } else {
        from.insertBefore(fresh, old);
        // An element that is replaced outright gives up its place; one that was only pushed along keeps it
        const following = nextElement(after);
        if (fresh.nodeType === Node.ELEMENT_NODE && (!following || !findAhead(old, following))) {
          const gone: ChildNode = old;
          old = old.nextSibling;
          gone.remove();
        }
        fresh = after;
        continue;
      }
    }
    syncNode(old!, fresh);
    old = old!.nextSibling;
    fresh = after;
  }
  while (old) {
    const gone: ChildNode = old;
    old = old.nextSibling;
    gone.remove();
  }
}

function alike(a: Node, b: Node): boolean {
  if (a.nodeType !== b.nodeType || a.nodeName !== b.nodeName) return false;
  if (!(a instanceof Element) || !(b instanceof Element)) return true;
  return a.id === b.id && (a.classList[0] ?? '') === (b.classList[0] ?? '');
}

function findAhead(old: ChildNode, wanted: Node): ChildNode | null {
  let n: ChildNode | null = old;
  for (let i = 0; n && i < 40; i++, n = n.nextSibling) {
    if (n.nodeType === Node.ELEMENT_NODE && alike(n, wanted)) return n;
  }
  return null;
}

function syncNode(a: Node, b: Node): void {
  if (a.nodeType !== Node.ELEMENT_NODE) {
    if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue;
    return;
  }
  const from = a as Element;
  const to = b as Element;
  for (const { name, value } of [...to.attributes]) if (from.getAttribute(name) !== value) from.setAttribute(name, value);
  for (const { name } of [...from.attributes]) if (!to.hasAttribute(name)) from.removeAttribute(name);
  if (from instanceof HTMLInputElement && to instanceof HTMLInputElement) {
    // Leave whatever is being typed or dragged alone
    if (document.activeElement !== from && from.value !== to.value) from.value = to.value;
    if (from.checked !== to.checked) from.checked = to.checked;
  }
  syncChildren(from, to);
}
