# Accessibility

nusawilayah is used in address forms, which everyone has to be able to fill in. The goal is **WCAG 2.1 level AA** for the React components and the docs site.

## What we do

- **`<WilayahPicker>` cascade mode** uses native `<select>` elements with visible labels, so it works with every screen reader, keyboard and mobile picker the browser supports.
- **Search mode** follows the ARIA 1.2 combobox pattern: arrow keys move through the list, Enter selects, Escape closes. "Loading" and "no results" are announced through a status region.
- **Errors** are announced (`role="alert"`) and come with a Retry button, so a failed load can be retried from the keyboard.
- **The optional theme** (`@nusawilayah/react/style.css`) has visible focus rings and 44 px touch targets. Without it, the components use the browser's own styles.
- **`<PetaIndonesia>`**: when the map is selectable (`onSelect`), its regions can be reached and selected with the keyboard (Tab, Enter, Space). A map should never be the only way to choose a region: pair it with the picker.
- **The address parser** (`@nusawilayah/alamat`) has no interface of its own. Its demo page lets people correct any result in the picker.

## How it is tested

On every pull request, CI runs:

- [axe-core](https://github.com/dequelabs/axe-core) with the WCAG 2.0/2.1 A and AA rules in a real Chrome, through Playwright, on the example app, the docs playground, the map download page, the address page and the map example. Any violation fails the build.
- Component tests with Testing Library for keyboard use, form submission, loading and errors.

## Known limitations

- Automated tests find only part of all accessibility problems. The components have not been audited by hand with each screen reader (NVDA, JAWS, VoiceOver, TalkBack), and the Lighthouse score has not been measured.
- Region names come from the official decree and are not translated. Labels default to Indonesian; English labels are built in, and any other language can be passed through the `labels` prop.
- On the map, small regions (many kecamatan, islands) can be hard to hit with a pointer. Use the picker or the search for those.

## Reporting a barrier

If something does not work with your assistive technology, keyboard or settings, please [open an issue](https://github.com/cuikww/nusawilayah/issues/new). Tell us what you tried to do, what happened, and what you use (browser, screen reader or other tool, and their versions). Accessibility bugs are treated like any other bug that stops someone from using the product.
