# CraftNDetail — studio & wardrobe

CraftNDetail is a tailoring and clothing studio app for Bakersfield, California. It includes a service catalog, fitting appointments, measurement records, and a personal wardrobe. An offline build is available for class presentations.

## One-Click Offline Demo

Use the offline demo to walk through the customer and employee workflows with fictional accounts. Download [CraftNDetail-demo.zip from GitHub](https://github.com/jaw6027/MGMT-3400-Team-5/raw/refs/heads/main/downloads/CraftNDetail-demo.zip).

1. Extract the ZIP to a folder on your computer.
2. Double-click `CraftNDetail-demo.html` in the extracted folder to open it in a desktop browser.
3. Choose **Customer sign in** or **Employee sign in**. Demo credentials are listed on the sign-in screen and below. Choose **Sign out** to switch accounts.

The finished demo works without an installation, Node.js, npm, a terminal, an internet connection, or a server. Open the extracted file directly in your browser. The ZIP also includes a short sign-in guide.

### Demo Customer Accounts

Customers 1–5 have sample records across different stages of the studio workflow. Customers 6–10 start with a basic profile and an empty set of business records so you can try the new-customer experience.

| Customer | Fictional name | Email | Password | Starting records |
| --- | --- | --- | --- | --- |
| 1 | Avery Threadwell | `customer1@example.com` | `customer@1` | Alteration in progress |
| 2 | Rowan Stitchley | `customer2@example.com` | `customer@2` | Upcoming blazer fitting |
| 3 | Mira Cottonbrook | `customer3@example.com` | `customer@3` | Dress ready for check-up |
| 4 | Ellis Seamford | `customer4@example.com` | `customer@4` | Jacket repair completed and picked up |
| 5 | Nina Hemsworth | `customer5@example.com` | `customer@5` | Skirt proposal awaiting agreement |
| 6 | Luca Linenvale | `customer6@example.com` | `customer@6` | Profile only |
| 7 | Sloane Thimbleton | `customer7@example.com` | `customer@7` | Profile only |
| 8 | Tessa Bobbinwood | `customer8@example.com` | `customer@8` | Profile only |
| 9 | Theo Weftley | `customer9@example.com` | `customer@9` | Profile only |
| 10 | Ivy Spooler | `customer10@example.com` | `customer@10` | Profile only |

### Staff Login

Choose **Employee sign in** and enter the shared demo password `staffmgmt3400`. The form asks for the password only. Open **Customer fitting** to select any of the ten customers and manage their fitting records. Customer and employee changes to those records are visible to both account views.

Employees can preview alterations in **Design studio**, browse and filter **Services**, calculate and save **Service quotes**, and use the **Referrals** tracker. Review customer requests and contact details through the customer selector in **Customer fitting**.

### Important Offline Limitation

These classroom accounts use simulated sign-in and browser-local storage. Use fictional details. Each browser profile on each computer keeps its own data. Reopen the HTML from the same location in the same browser profile to resume work, and allow local file storage. Clearing browser storage removes saved changes. Earlier guest-demo records remain in their original storage, separate from the offline accounts.

For real account authentication and the SQLite database, use the full server version below.

To regenerate the download after source changes, run `npm run package:demo` with Node.js and Python 3 installed. This updates `downloads/CraftNDetail-demo.zip`. To build only the HTML file, run `npm run export:demo` and open `exports/CraftNDetail-demo.html`. Download an updated ZIP when you need a newer build.

## Full/Server Version

Use Node.js 24 and npm.

```sh
npm ci
npm run dev
```

Open the local address printed by Vite. Customers choose **Create customer account** and use their own email and password to sign in. Each customer can access their own profile, requests, appointments, measurements, orders, and wardrobe across browsers. Employees choose **Employee sign in** and use the shared password. They can select registered customers in **Customer fitting**, browse **Design studio** and **Services**, and manage **Service quotes**. **Referrals** opens the standalone browser-local tracker in a new tab.

Set `CND_EMPLOYEE_PASSWORD` to a shared password of at least 12 characters in `.env.local` or the server environment, then restart the app. Customer accounts work while the employee password is unset.

For hosting, run `npm run build` and `npm start` on a Node server behind HTTPS. Set `CND_ORIGIN` to the public origin (for example, `https://studio.example.com`) and `CND_SECURE_COOKIES=1`. The server listens on `127.0.0.1:4173` by default. Use `CND_HOST` and `CND_PORT` to match your hosting environment.

The server stores accounts and records in SQLite at `.data/craftndetail.sqlite`. Set `CND_DATABASE` to a location on persistent storage for hosting. Use a private directory outside the build and public directories. New server accounts start with empty records.

## Service catalog (Priority 1 — Oshea)

Open **Services** to browse 48 potential services across fit adjustments, silhouette changes, repairs, personalization, thrift transformations, and custom clothing. Search matches words in any order and combines with category filters. Each card includes options and garment-review considerations. The `#services` URL fragment opens the catalog directly.

Choose **Describe my idea** on a card to preselect the service, or **Describe my own idea** for an unlisted project. Answer two questions about the garment and the change you want, then review and save. **Add optional details** lets you change the service or add garment notes, fit preferences, inspiration references, budget, a requested date, and leftover fabric preferences. References are stored as text. Saved requests appear in **My requests**. Unsaved fields remain while browsing but reset on reload. Storage failures keep the review open so you can try again.

After saving, choose **Download request summary** on the confirmation screen or in **My requests**. You can attach the text file to a message yourself. The file omits profile contact details and the fit and measurements field. Review any free text before sharing and use fictional details for the demo.

Every garment requires assessment for availability, price, and timing. In the server and offline account versions, employees can review saved requests in **Customer fitting**. Offline requests are stored in the browser and customers can share a copy manually.

Catalog content is in `src/catalog-data.js` and the service request flow is in `src/catalog.js`. Validate with the browser suite and regenerate the Pages site and committed demo ZIP after catalog changes.

## GitHub Pages guest demo

The repository includes a prebuilt guest demo for GitHub Pages in `docs/`. For local development of this guest demo, run `npm run dev:demo`. To enable Pages hosting, a repository administrator can follow these steps.

1. In GitHub, open **Settings → Pages**.
2. Under **Build and deployment**, choose **Deploy from a branch**.
3. Select **main** and **/docs**, then click **Save**.
4. Wait for GitHub to finish deployment. Open the site address GitHub displays on that page.

The expected address is `https://jaw6027.github.io/MGMT-3400-Team-5/`, but it is not live until Pages has been enabled and deployment succeeds. GitHub may restrict Pages based on repository visibility, account plan, or organization settings; do not change repository visibility just to enable hosting.

After UI changes, run `npm run build:pages` and commit the updated `docs/` alongside the source so Pages serves the latest version. `docs/` is generated output, not a separate application to edit. Relative asset paths support the repository URL.

## Presentation walkthrough

Open the offline HTML and sign in as Avery Threadwell (`customer1@example.com`), or open the Pages guest demo for a walkthrough using Jamie's sample profile.

1. In **Design studio**, compare the terracotta skirt before and after shortening on neutral dressmaker mannequins. Switch between original and knee length, and side-by-side and proposed look.
2. Open the profile button to edit fictional contact details. Its measurements link opens **Customer fitting → Measurements**, with units, a home guide, and explicit storage permission. Measurements do not reshape the mannequin.
3. Add alteration notes, review a fitting request, and save it. **My requests** shows the saved request. To book a sample appointment, choose **Schedule a fitting for this request** and pick a time.
4. Open **My wardrobe** to try the sample garment photos, upload more, select their type and activity, and edit items individually afterward.
5. Filter by lounge, athletic, work, or everyday use. Drag garment photos onto the mannequin outfit board, or use the accessible **Add to outfit** buttons. A piece automatically goes into its top, bottom, or shoes slot; adding another of the same type replaces it. Name and save a look, or clear the current board without deleting saved outfits. Reload to demonstrate persistence.
6. In the offline demo, sign out and use **Employee sign in** to review that customer's request in **Customer fitting**. Select another customer to see a different stage of the workflow.

## Classroom demo features

- Working: browser navigation, original/proposed view selection, editable sample profile, saved demo requests, batch photo upload, wardrobe inventory edits/deletion, activity filtering, mouse/touch drag-and-drop mannequin outfit arrangement, outfit saving/loading/deletion, responsive layout.
- Prepared AI sample: `public/images/skirt-comparison.png` is a generated before/after illustration inspired by the user's mannequin reference. Changing notes does not generate a new image. Original/short toggles select prepared imagery; no fabricated generation progress is displayed.
- Wardrobe preview: the four built-in garments use prepared AI images of dressed mannequins, with separate previews for single garments and all four top/bottom combinations. This is not live AI generation or a calculated fit. Uploaded/custom combinations use transparent-margin trimming and adjustable size/height placement. Opaque backgrounds are preserved; background removal, physical garment draping and body-measurement simulation are not implemented. Placement settings are saved with each outfit.
- Storage for offline accounts, including measurements, requests, garment photos, and outfits, uses IndexedDB. The Pages guest demo uses localStorage for studio records and IndexedDB for wardrobe data.
- Future work: live AI generation through a server-side service, photo consent and retention controls, additional services, staff intake for phone/email/in-person requests, optional measurement-based mannequins. Never put AI service credentials in browser code.

## Service Quote Calculator V2 (Priority 3)

Open **Service quotes** to estimate an alteration or repair, record job costs, and compare profitability. Starting values and the flat material allowance are hypothetical. Existing saved quotes open with their original values and approval records.

- Add one row per material under **Estimated materials**. Enter the supplier, package price, package quantity, unit of measure, and quantity used in the same units. The calculator divides package price by package quantity and multiplies by quantity used. Estimated rows replace the flat allowance. Label a price source-backed only when you can supply its recorded date and a reference such as an invoice, receipt, or supplier listing.
- Save or confirm a quote to enter dated job durations or use the separate labor and fitting timers under **Time observation**. A single timer runs at a time. Record hands-on labor and fitting as separate totals, and enter zero when no fitting occurred. Each saved job observation contributes to the average for its service name. **Use observed average** copies that average into an estimate for tailor review.
- Under **Actual job records**, enter actual material usage with source-backed prices or mark the job as using no materials. Enter the actual labor rate and overhead allocation. Missing or unverified costs leave the relevant totals and profit pending. The confirmed comparison uses the same fixed customer price for both columns, and its baseline is captured once the quote is confirmed and actuals are saved. Cost variance is actual total cost minus estimated total cost.
- Confirming a quote requires the reviewing tailor's name and approval checkbox. Editing or reopening an estimate requires fresh approval before reconfirming it. Saving the estimate as a draft replaces its previous confirmation. Saving actual job records preserves the confirmed estimate, approval, and price used by Customer fitting.

Total cost includes materials, overhead, and time at the hourly labor rate. The suggested price divides estimated cost by one minus the target margin and rounds up to cents. **Use suggested price as fixed quote** copies that value explicitly. Profit is price minus cost, and margin is profit divided by price. A zero price has undefined margin. Include overhead and other applicable costs when recording the job.

Employees save quotes and observations to SQLite in the server app and to browser storage in the offline demo. In the Pages guest demo, quote records use the `cnd-service-quotes` browser storage key.

## Customer fitting

The **Customer fitting** section connects profiles, requests, and service quotes. It has Appointments, Measurements, and Orders and fit checks tabs. In the server and offline account versions, customers see their own fitting records and employees select a customer to manage. Customers can book a final fitting when their order is ready for review. Both classroom demos show a sample reminder email for orders ready for a fit check.

- **Appointments:** book an initial, adjustment, or final fitting against the studio’s shared Tuesday–Saturday calendar in Pacific time. Availability is checked across customers. Rescheduling keeps the same appointment. Canceling an appointment leaves the clothing order active. Final checks require that customer's order to be ready for check up.
- **Measurements:** use the existing customer identity, illustrated tape-placement guides, inches/centimeters (2.54 cm per inch), measurement date, and who measured. Neither storage-permission answer is preselected. Declined measurements stay with the current job and are removed on completion or cancellation, including structured legacy request copies; another active job's measurements and contact details remain. Staff must record permission too, and can manually check studio measurements. New requests copy contact details only, not body measurements. Old unconsented profile measurements are not automatically reused.
- **Orders:** save a fitting request first. Employees accept the work and attach a confirmed quote from Service quotes. The customer explicitly agrees to the offered service and price to create an order. Work statuses are exactly `on going`, `ready for check up`, and `complete`. Cancellation is separate. The accepted price reference stays fixed if a quote is later edited.
- **Fit checks and pickup:** completion is rejected by the persistence logic until all required checks pass, all fit problems are resolved, and customer fit approval is recorded. A new problem reopens work and clears approval; resolution does not supply approval. Pickup and its date are recorded separately, only after completion.
- **Questions:** link questions to appointments or orders; staff reply and record next steps. A general question does not block completion. Staff can explicitly record a question about poor fit as a linked open fit problem.

Linked requests remain available while needed for fitting history. In the Pages guest demo, workflow records use `cnd-fitting-v1`, and profile and request changes update the browser's `cnd-profile` and `cnd-requests` records. Existing sample requests retain their original customer associations.

After changing this section, run `npm run build:pages` and `npm run package:demo` to refresh the checked-in Pages site and downloadable demo. `npm run export:demo` embeds the fitting module, styles, diagrams, and existing images into the single offline HTML file.

## Validation

```sh
npm run build
npm test
npm run test:accounts
npm run build:pages
npm run package:demo
```

Browser tests use Playwright with `/usr/bin/chromium` in this cloud environment. Set `CHROMIUM_PATH` to a compatible local Chromium executable elsewhere. Tests cover preview choices, sample profile/request persistence, photo upload, wardrobe filters and editing, saved outfits and removal, phone layout, real Chromium touch input, cancellation, dressed preview selection, and saved placement controls. Quote tests additionally cover multiple pricing examples, fitting-time losses, zero costs/prices, invalid inputs, local draft persistence, approval requirements/reset, and navigation at phone, tablet and desktop widths.

Customer fitting tests also exercise overlapping appointments, cross-customer restrictions, consent and measurement deletion across active jobs and reloads, unit conversion, quote agreement, invalid completion attempts, reopened fit problems, and separate pickup. Export tests open the bundled HTML as a local file and check offline sign-in, record isolation, persistence, and operation without external assets.

## Team integration

Services, Design studio, My requests, My wardrobe, Service quotes, and Customer fitting share the app navigation. Customer fitting receives current profiles, requests, and confirmed quotes through the bridge in `src/main.js`.

Prototype imagery, including the four transparent sample garment product photos, was generated with OpenAI image generation. The lighter interface uses white cards, charcoal text, and muted teal accents. Existing built-in sample items receive the new imagery without changing their names, tags, or saved outfit references; uploaded clothing and deleted samples are preserved.

Mouse/pen/touch dragging uses Pointer Events and pointer capture rather than native HTML drag-and-drop. A floating mannequin drop target appears for touch layouts or when the board is off-screen. Release outside the target or press Escape to cancel. Button controls remain available for keyboard access.

## Retailer Referral Tracker (Priority 2 — Zenden)

The tracker records retailer referrals, tracks lead status through completed paid work, and compares retailer referral costs. In the one-click offline demo, use **Employee sign in** and open **Referrals**. A standalone version is also included under `public/referral-tracker/`.

- Run the main project with `npm run dev`, then open `http://localhost:5173/referral-tracker/index.html`.
- The static files in `public/referral-tracker/` are copied into `docs/referral-tracker/` by the Pages build. Once GitHub Pages is enabled for `main` and `/docs`, the tracker is available at `https://jaw6027.github.io/MGMT-3400-Team-5/referral-tracker/`.
- Referral data stays in that browser’s local storage under its own key; it does not sync with teammates or devices. Use fictional details. The contact field is disabled until the user confirms the customer agreed to be contacted; this remains a classroom reminder, not verified legal consent.
- Run its data tests from the repository root with `node --test tests/referral-tracker/core.test.cjs`.

The tracker is a classroom customer discovery tool, not evidence that demand has been verified. Revenue figures do not include labor, materials, taxes, or overhead and are not profit.
