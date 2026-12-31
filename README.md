# NTUMA Z-Fashion

## Deploy from GitHub

1. Connect Cloudflare Pages to ishh025/ntuma-by-z-fashion on cloudflare-store. Set the project name to ntuma, framework None, build command empty and output directory public. Keep the repository root. Save and deploy.
2. In the same Cloudflare account, create a separate Worker from the same repository and branch. Name it ntuma-by-z-fashion. Leave the build command empty and use `npm run deploy` for deployment. This uses wrangler.worker.jsonc to provision the SQLite Durable Object. Alternatively, run npm ci, npx wrangler login and npm run deploy from a local checkout of cloudflare-store.
3. In the Pages project, open Settings → Bindings → Add → Service binding for Production. Set the variable name to STORE_API and choose ntuma-by-z-fashion. Save and retry the latest production deployment. Keep previews disconnected from production data. Until connected the shop shows the saved catalog and checkout is disabled.
4. In Worker Settings → Variables and Secrets, create a runtime Secret named OWNER_PASSWORD. Generate a unique 16–128 character password in your password manager. Deploy the secret. Rotating it invalidates owner sessions.
5. Sign in at /admin with the designated owner email and this store password. The email is an identifier only. Never use your email provider password. Branch managers use usernames and their own passwords.
6. Verify prices, sample images and delivery information before accepting orders. Test staff access and order handling on the deployed domain. Review Cloudflare CPU limits, backups and request rate limits before launch.

The deployment starts with the bundled catalog. Preview accounts, orders, private keys and databases are not included. GitHub Pages alone cannot run the API.

## Local development

With Node 24, run npm ci. Put a development OWNER_PASSWORD in .dev.vars, then run npm run dev. Local data stays under .wrangler. Use npm run build to verify the deploy bundle without publishing.

## Operations

Inventory is pooled across sizes and colours for each branch and SKU. The bundled catalog.json defines seven existing SKUs. Stock and prices are seeded once, and managed in SQLite thereafter. Keep SKUs stable. The initial branch uses the original Nyanza stock snapshot. The app does not write to Google Sheets or import historical orders. Verify stock, test listings, sample photos, addresses, shared WhatsApp number and delivery fees before opening to customers. All branches share a 1,000 RWF local delivery fee waived from 35,000 RWF.

Orders are saved as pending in the dashboard. WhatsApp opens only when an order number is configured. Confirm with the customer before marking confirmed. This deducts stock atomically. Mark completed only after payment and fulfillment. Sales include delivery, exclude returns and are not payment processor confirmations. Cancelled confirmed orders and full returns restock items. Pending orders do not reserve stock. Refresh the dashboard to see new orders. Activity shows the latest 200 staff events within your access.


## Catalog management

Open Products as the owner or a branch manager. Managers can publish products, edit pictures, stock and prices, manage categories and customize their own storefront. Only the owner manages Team and Branches. Owners can select one branch or use All branches to edit shared defaults. Editing a listing or storefront locally saves a branch copy that takes precedence over later shared edits. Stock and sale prices are always per branch.

Each shop can use WhatsApp, email, phone, a custom HTTPS contact page or turn off negotiations. Custom platforms use a copyable offer. Offers do not create orders or change checkout prices.

Add a unique SKU or leave it blank for automatic assignment. A SKU stays fixed to preserve stock and order history. Choose a category or create one inline, add up to five pictures and select a cover. Browser uploads are resized to WebP and stored in the Worker database. HTTPS image links stay on their original host. Enter sizes and colours as comma-separated lists. Publish to list the product or leave it hidden to save a draft. Unpublishing preserves previous orders. Previously viewed pictures can remain cached.

Base prices apply to new branches. Changes to the base price also update matching branch prices in the editor. Review all branch rows before saving. Branches start with zero units for new products unless you specify quantities. Branch managers retain their existing stock controls. Categories can be renamed or removed when empty. Storefront controls announcement, headline, subtitle, small heading and accent colour.

The original catalog.json is used only on initial import. Product changes are persistent database records. The local integration test tests/catalog.mjs creates test data. Run only against an isolated Wrangler development instance using TEST_OWNER, TEST_PASSWORD and TEST_PORT.

## Shop administration

The root storefront opens each selection in a new tab at /?branch=ID. Dedicated links lock the picker by default. Only the platform owner can enable switching per shop in Shop settings. Public links remain directly accessible. The picker controls navigation, while server permissions protect private data.

New shops default to independent catalogs, dashboard-only orders and negotiations off. Existing locations keep their prior contacts and shared catalog inheritance. The owner can use Make catalog independent to snapshot existing listings, categories and design without changing stock or orders. This is a one-way operation. Delivery rates remain platform-wide.

Team grants rights per account for one shop. Manager includes products, inventory, storefront and orders. Manager + shop profile adds public identity, contact and order routing. Shop super admin also manages local managers and their profile rights. Only the platform owner grants or removes shop super admin. Test with tests/shops.mjs on disposable local data only.
