# UI guidelines

## Layout
- Pages use `<Page width="narrow | form | content | full">` with one `<PageHeader>`. Never centre a page with `mx-auto`; titles must start at the same x.
- Titles have no icon and no subtitle line. Put the description in `info`, small status in `badge`, buttons in `actions`.
- There is no top header. Account, notifications, sync and theme live in `components/layout/SidebarFooter.tsx`.
- A page without a `PageHeader` must render `<MobileMenuButton />`, or phones cannot open the menu.

## Sizes
- Control height and text come from `--control-h` and `--control-text` (28px / 13px with a mouse, 40px / 14px on touch). Do not set `h-7` to `h-10` on buttons, inputs, selects or tabs.
- `size="xs"` is only for dense strips. Smallest text is `text-xs`.

## Colour and motion
- Use tokens (`text-warning`, `text-info`, `bg-success`), not raw palette classes.
- Motion answers an action and respects `prefers-reduced-motion`.

## Document reader
- On large screens wrap the viewer in `.reader-fill` and mark its scrolling area `data-reader-body`; do not add viewport `calc()` heights.
