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

Orders are saved as pending before WhatsApp opens. Confirm with the customer before marking confirmed. This deducts stock atomically. Mark completed only after payment and fulfillment. Sales include delivery, exclude returns and are not payment processor confirmations. Cancelled confirmed orders and full returns restock items. Pending orders do not reserve stock. Refresh the dashboard to see new orders. Activity shows the latest 200 staff events within your access.

