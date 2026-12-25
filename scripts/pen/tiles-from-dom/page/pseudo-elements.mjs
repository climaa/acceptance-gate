// @ts-nocheck — a part of extractPage (../extract-page.mjs), which runs in the browser:
// it may close over nothing outside itself, and takes the parts it uses as arguments.
//
// Swaps each ::before and ::after under `layers` for a real span wearing its style, so
// that its box can be measured, and turns the originals off.
export function materializePseudoElements(layers) {
  const hide = document.createElement('style');
  hide.textContent =
    '[data-pz-before]::before,[data-pz-after]::after{content:none!important}';
  const swaps = [];
  layers
    .flatMap((layer) => [...layer.querySelectorAll('*')])
    .forEach((el) => {
      if (el instanceof SVGElement) return;
      for (const p of ['before', 'after']) {
        const s = getComputedStyle(el, `::${p}`);
        if (
          !s.content ||
          s.content === 'none' ||
          s.content === 'normal' ||
          s.display === 'none'
        )
          continue;
        const span = document.createElement('span');
        for (const prop of s) span.style.setProperty(prop, s.getPropertyValue(prop));
        const lit = s.content.match(/^"(.*)"$/);
        if (lit)
          span.textContent = lit[1].replace(/\\([0-9a-f]{1,6}) ?/gi, (_, h) =>
            String.fromCodePoint(parseInt(h, 16)),
          );
        swaps.push([el, p, span]);
      }
    });
  for (const [el, p, span] of swaps) {
    el.setAttribute(`data-pz-${p}`, '');
    if (p === 'before') el.prepend(span);
    else el.append(span);
  }
  document.head.append(hide);
}
