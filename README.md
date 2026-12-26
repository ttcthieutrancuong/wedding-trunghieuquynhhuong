# Trương Trung Hiếu & Nguyễn Quỳnh Hương wedding invitation

The app shell uses React, TypeScript, Vite, and Tailwind CSS. The invitation itself is generated from the authorized local Playwright capture in `original-capture/` and displayed full-screen so the reference Ladi layout, typography, animations, gallery, and interactions stay intact. Couple and family names, wedding dates, venue, and address are customized from `src/data/invitation.json`. The reference envelope cover art is retained with the new date. Photos can be replaced later.

The page builder runtime is bundled locally for its scroll reveals and gallery controls. The original remote music track and wish/form endpoints are not bundled. The RSVP form is kept frontend-only.

## Commands

- `npm install` installs React, Vite, TypeScript, Tailwind CSS, and the capture tooling.
- `npm run dev` prepares the captured invitation and starts Vite at `http://localhost:5173`.
- `npm run build` prepares the captured invitation and creates the production build in `dist/`.
- `npm run preview` serves the production build at `http://localhost:4173`.

`src/App.tsx` owns the responsive React shell; the generated `public/invitation.html` preserves the original invitation document. Source asset inventory is written to `public/assets/asset-inventory.json`. Original capture screenshots and metadata remain in `original-capture/` for reference.

Replacement photos belong in `public/assets/img-primary/`. The current five photos are mapped into the reference envelope, couple-photo frames, thank-you photo, and all five gallery slots. The mapping is recorded in `public/assets/image-replacements.json`.
# wedding-trunghieuquynhhuong
