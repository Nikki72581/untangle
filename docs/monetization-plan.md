# Making money from Untangle without ads

_Draft plan, December 2026. Nothing here charges anyone yet: payment wiring waits until a provider is chosen._

## Principles

1. **Never sell an easier puzzle.** Paying should never make a level easier or let someone skip one. The fun is in the untangling, and the Daily puzzle has to stay fair for everyone.
2. **Earn it, or buy the look.** Gameplay rewards (bonus hearts, streaks) are earned by playing well. Money buys looks and supports the game.
3. **Calm, not pushy.** No countdown timers, no "only 2 hours left!", no pop-ups after a loss. One quiet "Support Untangle" place in the menu.
4. **Works offline.** Unlocks are stored on the device and checked online when possible, so a paid player on a plane keeps everything.

## Options

| # | Option | What the player gets | Price idea | Fairness |
|---|---|---|---|---|
| 1 | **Perfect-level hearts** (built in this PR) | Clear a level with no blocked taps and get a bonus heart for the next level. Unused bonus hearts carry over, up to 2 (5 hearts max). | Free, earned | Earned only. Never for sale, so it rewards skill. |
| 2 | **Perfect streaks** (built in this PR) | Every 3 perfect levels in a row adds 1 extra undo for the next level. Best streak is tracked. | Free, earned | Same as above. Later: streak milestones can unlock a premium theme for free, so every paid look is also earnable. |
| 3 | **Premium themes** | New themes in the same style as the six existing ones (for example Ocean, Lantern Night, Desert Sunset, Stained Glass). Each has its own pieces, surface, backdrop and palette. | $1.99 each, or a bundle | Cosmetic only. The six current themes stay free forever. |
| 4 | **Supporter unlock** (recommended first) | One payment unlocks every current and future premium theme, a supporter badge on the menu, and a thank-you note. | $4.99 to $6.99 once | Cosmetic only. Simple to explain, and it feels like buying the game rather than paying to win. |
| 5 | **Theme of the month** | A free seasonal theme is available to everyone for one month, then joins the Supporter set. | Free while live | Keeps free players happy and shows off what supporters get. |
| 6 | **Puzzle packs** (later) | Hand-built themed level sets, such as 30 "Spiral" levels. | $1.99 per pack | Extra content, not an advantage. The main Challenge and Daily stay free. |
| 7 | **Tip jar** | "Buy the maker a coffee" with 3 sizes. | $1, $3, $5 | Purely optional. Good as a first step before the full store. |

**What to avoid:** selling hearts, hints or undos; paid continues after running out of hearts; loot boxes or random rewards for money; energy timers. These earn more in the short run but break the calm feel and invite "pay to win" reviews, and random paid rewards are restricted in some countries.

## How payment would work

**On the web (today's Vercel site and the installed web app)**

- Use a "merchant of record" like Lemon Squeezy or Paddle. They handle sales tax and VAT worldwide, which matters for a one-person game. Fees are about 5% plus 50¢ per sale. Stripe alone is cheaper (about 2.9% plus 30¢) but leaves sales tax to you.
- After checkout the player gets a license key or a magic link. The game stores the unlock locally and re-checks it with a tiny Vercel function when online. "Restore purchase" in Settings takes an email or key.
- A determined player could unlock themes by editing local storage. For cosmetics on a $5 game that is an acceptable trade for keeping the game offline-first and account-free.

**On the App Store (issue #13)**

- Digital unlocks inside an iPhone app must use Apple's in-app purchase in most countries. With the Small Business Program, Apple takes 15% instead of 30%.
- In the US, apps can now link out to a web checkout, but Apple has asked the court to let it charge up to 15% on those sales too, and that was not settled when this was written. In the EU the rules differ again. So the simplest plan is: Apple in-app purchase inside the iPhone app, and web checkout on the website, both unlocking the same items.
- A "non-consumable" purchase (Supporter unlock, each theme) restores itself on any of the player's Apple devices, which suits this game.
- Web and Apple purchases cannot easily be shared unless we add accounts. Suggest we don't add accounts at first, and offer a "Restore purchase" path on each platform.

**Google Play** (if we package for Android too) works the same as Apple: Play Billing, 15% for small developers.

## Suggested order

1. **This PR:** perfect-level hearts and streak bonus (free, earned). Makes clean play feel rewarding, which gives people a reason to keep coming back.
2. **Next:** a "Supporter" menu screen and an entitlement layer (`isUnlocked(themeId)`) with locked premium themes shown as previews. Still no payment: a dev switch unlocks everything for testing.
3. **Then:** design 2 or 3 premium themes, and let a long perfect streak (for example 10) unlock one for free.
4. **Once Nicole picks a provider:** wire web checkout (Lemon Squeezy or Paddle) plus a restore flow.
5. **With the App Store build (#13):** add Apple in-app purchase for the same items.

## Decisions for Nicole

- Which web payment provider: Lemon Squeezy, Paddle or Stripe.
- Supporter price: $4.99 or $6.99.
- Whether streak milestones should unlock a premium theme for free.
- Whether bonus hearts should also apply in Practice (they do in this PR, with a separate bank per difficulty).
