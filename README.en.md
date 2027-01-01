# Anbarak | Simple Inventory Management

[فارسی](README.md) · [Live demo](https://nobellabsaveh-maker.github.io/anbarak/) · [Changelog](CHANGELOG.md)

Anbarak is an open-source, Persian-first, right-to-left inventory tool for small shops and light warehouses. It is built for places that do not need an expensive or complex inventory platform, but still need accurate stock records, low-stock warnings, and portable data.

The current version works without an account or a server. Data stays in the browser on the user's device, and the full inventory can be exported as CSV or backed up and restored as JSON.

> Anbarak is a young project under active development. Its goal is to become a practical, trustworthy tool for Persian-speaking small businesses. Real feedback and contributions are welcome.

## The problem

Many small businesses track stock in notebooks, scattered spreadsheets, or memory. That often leads to unexpected stockouts, unclear inventory value, and difficulty moving product lists between devices or tools. Anbarak provides a focused Persian interface for this everyday job without requiring a complex installation.

## Features

- Create, edit, and delete products with SKU, category, unit, quantity, low-stock threshold, purchase price, and notes
- Duplicate-SKU protection
- Quick stock increment and decrement controls
- Search across name, SKU, category, and notes
- Category and stock-status filters
- Sorting by name, recent changes, quantity, inventory value, or restocking priority
- Dashboard for product count, total units, approximate inventory value, and low-stock items
- CSV import and export with Persian text, Persian digits, and Persian or English headers
- Complete JSON backup and restore for moving data between browsers and devices
- Sample data for a quick product tour
- Copyable low-stock restocking list
- Printable inventory report
- Light and dark themes
- Responsive RTL interface for mobile and desktop
- Installable PWA with offline use after the first online load
- Keyboard shortcuts: `/` for search and `N` for a new product
- Stock movement history for creation, stock-in, stock-out, edits, and deletion, with time, quantity change, optional reason, search, filtering, and CSV export
- Camera barcode scanning in browsers that support `BarcodeDetector`, with manual code entry as a fallback
- Weekly JSON backup reminder and undo for product deletion

## Quick start

1. Open the [live demo](https://nobellabsaveh-maker.github.io/anbarak/).
2. Add the sample data or create your first product.
3. Set a low-stock threshold for each product.
4. When the backup reminder appears, download a JSON backup and keep it somewhere safe.

## Run locally

Anbarak has no runtime dependencies:

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000`.

Development checks:

```bash
npm run check
npm test
```

## Data and limitations

- Inventory data is stored in the browser's `localStorage` and is not sent to a server.
- Data does not automatically sync between devices or browsers.
- Clearing site data may remove the inventory, so JSON backups matter.
- Restoring a JSON backup replaces the current browser inventory after user confirmation.
- Multi-user access, authentication, and a central database are not part of the current version; there is no automatic sync, and JSON backup is the transfer mechanism.
- Camera scanning depends on browser support for `BarcodeDetector` and camera permission; manual code entry remains available.
- History stays on the same device, keeps the latest 1,000 changes, and is included in schema-version-2 JSON backups.

## Architecture

- `index.html` — Persian RTL user interface
- `styles.css` — themes, responsive layout, accessibility, and print styles
- `inventory-core.js` — testable inventory logic, validation, filtering, sorting, CSV, and JSON backup handling
- `app.js` — browser UI and `localStorage` integration
- `service-worker.js` — offline app-shell caching
- `tests/` — automated core-logic and project-integrity tests

## Roadmap

- [x] Stock movement history
- [x] Barcode and camera scanning
- [ ] Periodic reports and inventory trend charts
- [ ] Optional, user-controlled sync between devices
- [ ] Small-team roles and permissions
- [ ] Accessibility improvements driven by real user feedback

## Contributing

Issues, feature proposals, and pull requests are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) and do not include real business data in public reports or screenshots.

## License

MIT. See [LICENSE](LICENSE).
