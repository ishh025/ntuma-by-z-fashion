# NTUMA Z-Fashion

## Deploy from GitHub

1. In Cloudflare Workers & Pages, create a Worker from the GitHub repository ishh025/ntuma-by-z-fashion. Select the branch containing this update and use the repository root.
2. Use the Worker name ntuma-by-z-fashion. Leave the build command empty and use npx wrangler deploy as the deploy command. The configuration provisions one SQLite Durable Object. No D1 ID is required.
3. Under the Worker's Settings, add OWNER_SETUP_KEY as an encrypted secret with a new random value of at least 32 bytes. Deploy the change. Never commit that value. Without the secret, new owner registration is blocked.
4. Open /admin at the deployed URL. Enter the secret, choose a lowercase username and a strong password, and create the owner account. Remove the setup secret after registration. Use Branches, Stock and Team to configure locations, quantities and individual staff accounts.
5. Verify prices, sample images and delivery information before accepting orders. Test staff access and order handling on the deployed domain. Review Cloudflare CPU limits, backups and request rate limits before launch.

The deployment starts with the bundled catalog. Preview accounts, orders, private keys and databases are not included. GitHub Pages alone cannot run the API.

## Local development

With Node 24, run npm ci. Put a separate temporary OWNER_SETUP_KEY in .dev.vars, then run npm run dev. Local data stays under .wrangler. Use npm run build to verify the deploy bundle without publishing.

## Operations

Inventory is pooled across sizes and colours for each branch and SKU. The bundled catalog.json defines seven existing SKUs. Stock and prices are seeded once, and managed in SQLite thereafter. Keep SKUs stable. The initial branch uses the original Nyanza stock snapshot. The app does not write to Google Sheets or import historical orders. Verify stock, test listings, sample photos, addresses, shared WhatsApp number and delivery fees before opening to customers. All branches share a 1,000 RWF local delivery fee waived from 35,000 RWF.

Orders are saved as pending before WhatsApp opens. Confirm with the customer before marking confirmed. This deducts stock atomically. Mark completed only after payment and fulfillment. Sales include delivery, exclude returns and are not payment processor confirmations. Cancelled confirmed orders and full returns restock items. Pending orders do not reserve stock. Refresh the dashboard to see new orders. Activity shows the latest 200 staff events within your access.

