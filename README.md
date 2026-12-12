# CraftNDetail — studio & wardrobe

CraftNDetail is a tailoring and clothing studio app for Bakersfield, California. It includes a service catalog, fitting appointments, measurement records, and a personal wardrobe. An offline build is available for class presentations.

## Run the account app

Use Node.js 24 and npm.

```sh
npm ci
npm run dev
```

Open the local address printed by Vite. Customers choose **Create customer account** and use their own email and password to sign in. Each customer can access their own profile, requests, appointments, measurements, orders, and wardrobe across browsers. Employees choose **Employee sign in** and use the shared password. They can select registered customers in **Customer fitting** and manage studio quotes.

Set `CND_EMPLOYEE_PASSWORD` to a shared password of at least 12 characters in `.env.local` or the server environment, then restart the app. Customer accounts work while the employee password is unset.

For hosting, run `npm run build` and `npm start` on a Node server behind HTTPS. Set `CND_ORIGIN` to the public origin (for example, `https://studio.example.com`) and `CND_SECURE_COOKIES=1`. The server listens on `127.0.0.1:4173` by default. Use `CND_HOST` and `CND_PORT` to match your hosting environment.

The server stores accounts and records in SQLite at `.data/craftndetail.sqlite`. Set `CND_DATABASE` to a location on persistent storage for hosting. Use a private directory outside the build and public directories. The offline demo keeps its existing browser records. New accounts start with empty records.

## Try the account preview

Download and extract the [interactive account preview](https://github.com/jaw6027/MGMT-3400-Team-5/raw/refs/heads/main/downloads/CraftNDetail-account-preview.zip). Open `CraftNDetail-account-preview.html` in a browser and choose **Try as a customer** to explore a fictional account with an appointment and measurements. To practice employee sign-in, use the preview password shown on the sign-in screen.

Use fictional details. The preview keeps accounts and changes in your browser. Run `npm run export:account-preview` to regenerate the download.

## Service catalog (Priority 1 — Oshea)

Open **Services** to browse 48 potential services across fit adjustments, silhouette changes, repairs, personalization, thrift transformations, and custom clothing. Search matches words in any order and combines with category filters. Each card includes options and garment-review considerations. The `#services` URL fragment opens the catalog directly.

Choose **Describe my idea** on a card to preselect the service, or **Describe my own idea** for an unlisted project. Answer two questions about the garment and the change you want, then review and save. **Add optional details** lets you change the service or add garment notes, fit preferences, inspiration references, budget, a requested date, and leftover fabric preferences. References are stored as text. Saved requests appear in **My requests**. Unsaved fields remain while browsing but reset on reload. Storage failures keep the review open so you can try again.

After saving, choose **Download request summary** on the confirmation screen or in **My requests**. You can attach the text file to a message yourself. The file omits profile contact details and the fit and measurements field. Review any free text before sharing and use fictional details for the demo.

Every garment requires assessment for availability, price, and timing. In the account app, employees can review saved requests in Customer fitting. The demo saves requests in the browser and lets customers share a copy manually.

Catalog content is in `src/catalog-data.js` and the service request flow is in `src/catalog.js`. Validate with the browser suite and regenerate the Pages site and committed demo ZIP after catalog changes.

## Open the classroom demo

If a chat file preview says **Couldn't load this file**, download the [offline demo ZIP from GitHub](https://github.com/jaw6027/MGMT-3400-Team-5/raw/refs/heads/main/downloads/CraftNDetail-demo.zip) instead. Extract the ZIP, then open `CraftNDetail-demo.html` with a desktop web browser. Do not open the HTML inside the ZIP or a document preview. The archive contains the self-contained app and a short instruction file; it does not require installation. Download a new ZIP for updates. To refresh this archive after source changes, run `npm run package:demo` (Node.js and Python 3 are needed only to build/package, not to view it).

The repository includes a prebuilt static demo for GitHub Pages in `docs/`. A repository administrator can enable hosting once:

1. In GitHub, open **Settings → Pages**.
2. Under **Build and deployment**, choose **Deploy from a branch**.
3. Select **main** and **/docs**, then click **Save**.
4. Wait for GitHub to finish deployment. Open the site address GitHub displays on that page.

The expected address is `https://jaw6027.github.io/MGMT-3400-Team-5/`, but it is not live until Pages has been enabled and deployment succeeds. GitHub may restrict Pages based on repository visibility, account plan, or organization settings; do not change repository visibility just to enable hosting.

After UI changes, run `npm run build:pages` and commit the updated `docs/` alongside the source so Pages serves the latest version. `docs/` is generated output, not a separate application to edit. Relative asset paths support the repository URL.

For a version that opens without hosting, run `npm run export:demo`. Download `exports/CraftNDetail-demo.html` and open it in Chrome, Edge, Firefox, or Safari. No installation or account is needed to view it. After an update, download a new copy: an existing downloaded file does not update automatically. Browser storage for downloaded files is browser-specific and separate from the hosted website. Use fictional data. Regenerate this file after UI changes; the export is intentionally not committed.

## Presentation walkthrough

Run `npm run dev:demo` to use the following walkthrough locally.

1. In **Design studio**, compare the terracotta skirt before and after shortening on neutral dressmaker mannequins. Switch between original and knee length, and side-by-side and proposed look.
2. Open **Jamie's profile** to edit fictional contact details. Its measurements link opens **Customer fitting → Measurements**, with units, a home guide, and explicit storage permission. Measurements do not reshape the mannequin.
3. Add alteration notes, review a fitting request, and save it. **My requests** shows the saved request. Nothing is sent or booked; prices and timing require a fitting.
4. Open **My wardrobe**. Four realistic AI-generated sample product photos are included. Add several garment photos, select their type and activity, and edit items individually afterward.
5. Filter by lounge, athletic, work, or everyday use. Drag garment photos onto the mannequin outfit board, or use the accessible **Add to outfit** buttons. A piece automatically goes into its top, bottom, or shoes slot; adding another of the same type replaces it. Name and save a look, or clear the current board without deleting saved outfits. Reload to demonstrate persistence.

## Classroom demo features

- Working: browser navigation, original/proposed view selection, editable sample profile, saved demo requests, batch photo upload, wardrobe inventory edits/deletion, activity filtering, mouse/touch drag-and-drop mannequin outfit arrangement, outfit saving/loading/deletion, responsive layout.
- Prepared AI sample: `public/images/skirt-comparison.png` is a generated before/after illustration inspired by the user's mannequin reference. Changing notes does not generate a new image. Original/short toggles select prepared imagery; no fabricated generation progress is displayed.
- Wardrobe preview: the four built-in garments use prepared AI images of dressed mannequins, with separate previews for single garments and all four top/bottom combinations. This is not live AI generation or a calculated fit. Uploaded/custom combinations use transparent-margin trimming and adjustable size/height placement. Opaque backgrounds are preserved; background removal, physical garment draping and body-measurement simulation are not implemented. Placement settings are saved with each outfit.
- Storage: measurements and requests use localStorage; garment images and outfits use IndexedDB. Data is specific to this browser/site and does not synchronize between customers, devices or teammates. Use fictional data only. Clearing browser site data deletes everything. This is customer wardrobe inventory, not a business stock or production management system.
- Future work: live AI generation through a server-side service, photo consent and retention controls, additional services, staff intake for phone/email/in-person requests, optional measurement-based mannequins. Never put AI service credentials in browser code.

## Service Quote Calculator V2 (Priority 3)

Open **Service quotes** to estimate an alteration or repair, record job costs, and compare profitability. Starting values and the flat material allowance are hypothetical. Existing saved quotes open with their original values and approval records.

- Add one row per material under **Estimated materials**. Enter the supplier, package price, package quantity, unit of measure, and quantity used in the same units. The calculator divides package price by package quantity and multiplies by quantity used. Estimated rows replace the flat allowance. Label a price source-backed only when you can supply its recorded date and a reference such as an invoice, receipt, or supplier listing.
- Save or confirm a quote to enter dated job durations or use the separate labor and fitting timers under **Time observation**. A single timer runs at a time. Record hands-on labor and fitting as separate totals, and enter zero when no fitting occurred. Each saved job observation contributes to the average for its service name. **Use observed average** copies that average into an estimate for tailor review.
- Under **Actual job records**, enter actual material usage with source-backed prices or mark the job as using no materials. Enter the actual labor rate and overhead allocation. Missing or unverified costs leave the relevant totals and profit pending. The confirmed comparison uses the same fixed customer price for both columns, and its baseline is captured once the quote is confirmed and actuals are saved. Cost variance is actual total cost minus estimated total cost.
- Confirming a quote requires the reviewing tailor's name and approval checkbox. Editing or reopening an estimate requires fresh approval before reconfirming it. Saving the estimate as a draft replaces its previous confirmation. Saving actual job records preserves the confirmed estimate, approval, and price used by Customer fitting.

Total cost includes materials, overhead, and time at the hourly labor rate. The suggested price divides estimated cost by one minus the target margin and rounds up to cents. **Use suggested price as fixed quote** copies that value explicitly. Profit is price minus cost, and margin is profit divided by price. A zero price has undefined margin. Include overhead and other applicable costs when recording the job.

Employees save quotes and observations to the studio database. In the classroom demo, quote records stay in the browser under `cnd-service-quotes`.

## Customer fitting

The **Customer fitting** section connects profiles, requests, and service quotes. It has Appointments, Measurements, and Orders and fit checks tabs. In the account app, customers see their own fitting records and employees select a registered customer to manage. Customers can book a final fitting when their order is ready for review. The classroom demo uses fictional customer and staff views and previews a reminder email.

- **Appointments:** book an initial, adjustment, or final fitting against the studio’s shared Tuesday–Saturday calendar in Pacific time. Availability is checked across customers. Rescheduling keeps the same appointment. Canceling an appointment leaves the clothing order active. Final checks require that customer's order to be ready for check up.
- **Measurements:** use the existing customer identity, illustrated tape-placement guides, inches/centimeters (2.54 cm per inch), measurement date, and who measured. Neither storage-permission answer is preselected. Declined measurements stay with the current job and are removed on completion or cancellation, including structured legacy request copies; another active job's measurements and contact details remain. Staff must record permission too, and can manually check studio measurements. New requests copy contact details only, not body measurements. Old unconsented profile measurements are not automatically reused.
- **Orders:** save a fitting request first. Employees accept the work and attach a confirmed quote from Service quotes. The customer explicitly agrees to the offered service and price to create an order. Work statuses are exactly `on going`, `ready for check up`, and `complete`. Cancellation is separate. The accepted price reference stays fixed if a quote is later edited.
- **Fit checks and pickup:** completion is rejected by the persistence logic until all required checks pass, all fit problems are resolved, and customer fit approval is recorded. A new problem reopens work and clears approval; resolution does not supply approval. Pickup and its date are recorded separately, only after completion.
- **Questions:** link questions to appointments or orders; staff reply and record next steps. A general question does not block completion. Staff can explicitly record a question about poor fit as a linked open fit problem.

Linked requests remain available while needed for fitting history. In the classroom demo, workflow records use `cnd-fitting-v1`, and profile and request changes update the browser's `cnd-profile` and `cnd-requests` records. Existing sample requests retain their original customer associations.

After changing this section, run `npm run build:pages` and `npm run package:demo` to refresh the checked-in Pages site and downloadable demo. `npm run export:demo` embeds the fitting module, styles, diagrams, and existing images into the single offline HTML file.

## Validation

```sh
npm run build
npm test
npm run test:accounts
```

Browser tests use Playwright with `/usr/bin/chromium` in this cloud environment. Set `CHROMIUM_PATH` to a compatible local Chromium executable elsewhere. Tests cover preview choices, sample profile/request persistence, photo upload, wardrobe filters and editing, saved outfits and removal, phone layout, real Chromium touch input, cancellation, dressed preview selection, and saved placement controls. Quote tests additionally cover multiple pricing examples, fitting-time losses, zero costs/prices, invalid inputs, local draft persistence, approval requirements/reset, and navigation at phone, tablet and desktop widths.

Customer fitting tests also exercise overlapping appointments, cross-customer restrictions, consent and measurement deletion across active jobs and reloads, unit conversion, quote agreement, invalid completion attempts, reopened fit problems, and separate pickup. Export tests check that the bundled HTML starts without module imports or external assets.

## Team integration

Services, Design studio, My requests, My wardrobe, Service quotes, and Customer fitting share the app navigation. Customer fitting receives current profiles, requests, and confirmed quotes through the bridge in `src/main.js`.

Prototype imagery, including the four transparent sample garment product photos, was generated with OpenAI image generation. The lighter interface uses white cards, charcoal text, and muted teal accents. Existing built-in sample items receive the new imagery without changing their names, tags, or saved outfit references; uploaded clothing and deleted samples are preserved.

Mouse/pen/touch dragging uses Pointer Events and pointer capture rather than native HTML drag-and-drop. A floating mannequin drop target appears for touch layouts or when the board is off-screen. Release outside the target or press Escape to cancel. Button controls remain available for keyboard access.

## Retailer Referral Tracker (Priority 2 — Zenden)

The standalone tracker is included under `public/referral-tracker/`. It does not replace the existing CraftNDetail application. It records retailer referrals, tracks lead status through completed paid work, and compares retailer referral costs.

- Run the main project with `npm run dev`, then open `http://localhost:5173/referral-tracker/`.
- The static files in `public/referral-tracker/` are copied into `docs/referral-tracker/` by the Pages build. Once GitHub Pages is enabled for `main` and `/docs`, the tracker is available at `https://jaw6027.github.io/MGMT-3400-Team-5/referral-tracker/`.
- Referral data stays in that browser’s local storage under its own key; it does not sync with teammates or devices. Use fictional details. The contact field is disabled until the user confirms the customer agreed to be contacted; this remains a classroom reminder, not verified legal consent.
- Run its data tests from the repository root with `node --test tests/referral-tracker/core.test.cjs`.

The tracker is a classroom customer discovery tool, not evidence that demand has been verified. Revenue figures do not include labor, materials, taxes, or overhead and are not profit.
