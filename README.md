# Scentory

Keep a private perfume inventory, look up bottles by photo or text, and share selected perfumes at a separate catalog price.

## Deploy to Vercel

1. Create a dedicated [Supabase project](https://supabase.com/dashboard). In its SQL Editor, run [the Scentory migration](supabase/migrations/20261218000100_scentory.sql) once. This creates the inventory tables, owner policies and catalog functions.
2. In Supabase Auth, enable the email provider and password sign-up. Turn off **Confirm email** for this dedicated project. Users enter a username and password. Scentory derives an internal, non-deliverable alias for the password provider, so there is no verification email or email password reset.
3. In [Vercel](https://vercel.com/new), import this GitHub repository. Select **Other** as the framework and keep the repository root as the project directory. The included `vercel.json` runs `npm run build` and serves `dist`. The server function is `api/scentory.ts`.
4. Set the two environment variables below in Vercel before deploying. Get both values from the Supabase project's Connect panel. Use the publishable key, never the service-role key.
5. Deploy, create a user on the HTTPS site, and check a catalog link in a signed-out window. For a private family deployment, turn off new sign-ups in Supabase after creating the intended accounts.

| Vercel variable | Value |
| --- | --- |
| `SUPABASE_URL` | Project URL, for example `https://PROJECT.supabase.co` |
| `SUPABASE_PUBLISHABLE_KEY` | Project publishable key starting with `sb_publishable_` |

The function uses each signed-in user's session for database access. Public catalog requests go through restricted functions. Local SQLite accounts, inventory and pictures stay on the local machine and do not transfer to Supabase automatically.

## Run locally

Use Node.js 24 or later. A fresh checkout needs `npm ci` once.

```sh
npm run dev
```

Open [localhost:3000](http://localhost:3000), choose **Create account** and enter a username and a password of at least eight characters. Usernames are case-insensitive and support Khmer. Use up to 32 characters, starting with a letter or number. Dots, underscores and hyphens are also allowed. The default server listens on this computer only. To change the port, run `PORT=3100 npm run dev`.

With no Supabase settings, accounts, photos and inventory persist in `.data/scentory.sqlite`. This mode needs no Docker, cloud account or paid API key. Stop the server before backing up the database and its companion files. Local accounts and data are separate from any Supabase project.

The first startup after switching from email sign-in converts old SQLite accounts automatically. The part before `@` becomes the username, with numeric suffixes such as `_2` for duplicates. Your password, session, inventory and catalog link carry over. There is no email-based password reset.

## Try the main workflows

1. Choose **Add perfume** and take or select a photo. You can use the existing test photos in `public/samples`. Check the brand and name, enter the size and concentration, and record any prices. Prices are per bottle. Choose USD or EUR independently for the purchase, suggested retail and catalog prices. Each accepts up to two decimal places. Scentory does no currency conversion.
2. Add the same brand, name, concentration and size again. The quantity increases. Any new purchase or retail price replaces the previous price. A duplicate keeps the original listing, notes, description and existing photo. Editing an entry sets its absolute count.
3. Search by any combination of words, including notes, size, price and currency. **Find by photo** ranks up to eight pictures by color and layout. A clear front view with similar framing works best. Check the result before acting on it.
4. To share a bottle, edit it, enable **Show in public catalog**, and enter a catalog price. **Share catalog** gives a stable link that works without a login. A localhost link works on this computer only. Anyone with a deployed link can see the listed name, brand, size, concentration, description, photo and catalog price. Quantity, cost, suggested retail and private notes stay private. Unlisting also withdraws access to the photo on subsequent requests.
5. Use the account initial in the top bar to sign out. A second account opens a separate inventory.

## Photo search

Enter the perfume details manually. For each saved photo, the browser creates a small 12 × 12 color thumbnail alongside the resized photo. A search photo is compared to those thumbnails in the browser and stays on the device. Similar lighting, framing and background improve the ranking. Check the matches before making changes.

## Test the hosted database locally

For local testing against Supabase, copy `.env.example` to `.env.local`, set the URL and publishable key, and restart. Vercel always uses Supabase. The SQLite database, personal environment files and sample photos are excluded from deployment.

## Checks

- `npm test` builds and tests authentication, session revocation, database persistence, account isolation, duplicate handling, editing, catalog access, photo matching, rendered screens and the Node HTTP adapter. Supabase integration tests use simulated responses.
- `npm run check` type-checks the project.
- `npm run build` writes the browser assets to `dist` and compiled server code to `build`. Run `npm start` to serve an existing build. Rerun the build after source changes.
