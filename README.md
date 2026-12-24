# Valuater

<a href="https://valuater.vercel.app/"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/banner-dark.png"><img src="docs/banner.png" alt="Valuater: scan an item and see what it is worth"></picture></a>

**[Try it now →](https://valuater.vercel.app/)** Opens in your browser, on a phone or a computer. Nothing to install and no account.

The same app is also at [heysuryansh.github.io/valuater](https://heysuryansh.github.io/valuater/). Scans are stored per address, so history saved on one does not appear on the other.

Point your camera at a collectible, an artwork or any product. Valuater names it, estimates what it is worth today, and shows the price range, the trend, similar items and the sources behind the figure. It is a camera-first scanner in the spirit of Google Lens, built for people who collect, and for galleries that price work.

## What works today

| | What you can do | Needs |
|---|---|---|
| **Sample result** | Open a complete saved result: identity, value, range, trend, similar items | Nothing |
| **Scan** | Use the camera or upload a photo, then identify it | Nothing |
| **Market evidence** | Under the value, see what backs it: live market prices for Pokémon, Magic and Yu-Gi-Oh! cards, an artist's public record, and your own price records. Each result names the sources it checked | Nothing |
| **Card prices on Home** | Browse well-known trading cards with current market prices | Nothing |
| **Price records** | Import a price list or past sales as CSV. Matching rows appear first on a result and can set its value | A CSV file |
| **Barcode check** | A barcode in the photo is read on your device and checked against open product databases | Nothing extra |
| **AI chat** | Describe an item or attach a photo and ask about it | Nothing |
| **My Assets** | Save scans, group them into collections, set your own valuation, see the total | Nothing |
| **Currency and language** | Rupees or dollars, English or Hindi | Nothing |

The sample is a real saved result, not mock data: a photo of *The Starry Night* (public domain) scanned on 17 Dec 2026 with the note "museum-shop poster print, 60 x 90 cm, unframed".

## Scan your own items

Open **Scan**, point and capture. The result opens by itself, and **Retake** cancels a scan in progress. There is no key to set up: the site uses a small hosted function that holds one.

That shared key has a daily free quota. If scans stop working late in the day, add your own free key from [aistudio.google.com](https://aistudio.google.com/app/apikey) under **Settings**, **Your own Gemini key**.

## For art collectors and galleries

- **At the gallery desk.** Export your inventory or past sales from your gallery software as CSV and import it under **Settings**, **Import price records**. A scan of a work by an artist in that list shows your own figures first. The import reads a sold price before an asking price, never a purchase cost, and converts currencies.
- **At a fair or a studio.** A scan names the artist only when the work is signed, labelled or named in your note. The result then shows the artist's Wikidata record and links to Christie's sold lots and Artsy for that artist.
- **What it cannot do yet.** There is no free, open database of art sale prices. For most artists the range is an AI estimate, and the result says so.

## Design decisions

- **Camera first.** Scan is the one yellow action on Home and the centre tab. The camera opens on entry once you have allowed it, and a capture goes straight to the answer.
- **Value first.** A result opens on the value and its range, next to the photo. Save and Scan another stay pinned at the bottom.
- **Undo, not confirm.** Deleting a scan takes one tap and can be undone for six seconds.
- **A result before a sign-up.** The sample scan shows the whole report with no key and no account, so you know what you get before you set anything up.
- **Say that it is an estimate, and show the evidence.** Values come from an AI model. Where a public source or your own records hold a price, the result lists it with the source's name, and says plainly when nothing matched. A market price can replace the estimate only when exactly one printing of a card, or your own records, match.
- **Verify what can be verified.** A barcode is read on the device and matched against open product databases, and the match is shown as verified. Everything else is marked as the model's best reading, with a confidence figure.
- **Fast answer first, detail after.** Identity and value arrive first. The price trend and similar items load after the result is already on screen.
- **Your collection stays with you.** Scans and collections live in your browser. There is no account, and the only server is a function that passes a scan to Gemini without storing it.

## What leaves your browser

The app carries the same list on its own [privacy page](https://valuater.vercel.app/privacy.html), linked from Scan and Settings.

- **The photo you scan and your questions** go to Google's Gemini API, through a function on Vercel that adds the key and stores nothing.
- **A barcode number**, when one is found, goes to open product databases.
- **Names of similar items** go to Wikipedia, Wikimedia Commons and Openverse to fetch a photo. An item with no photo is left out.
- **Trading card names** go to TCGdex, Scryfall and YGOPRODeck for market prices, and **artist names** go to Wikidata for the artist's public record. Each result lists the sources it checked under Market evidence. Price records you import (CSV) stay in this browser.
- **Nothing else.** History, collections, settings and the key are stored only in your browser. The exchange rate and the Inter Tight font are fetched without any of your data.

## Known limits

- Values are AI estimates, not appraisals. Do not buy, sell or insure on them alone.
- Card prices cover Pokémon, Magic and Yu-Gi-Oh!. Recorded art sales exist in open data for only a few famous artists, and those are sales of other works, shown as context.
- Scans share one free Gemini quota. When it runs out for the day, scans fail until it resets or you add your own key.
- Checked in Chrome. Safari and Firefox are not yet tested.
- The camera needs a secure (https) page and your permission. Uploading a photo always works.

## Run it yourself

There is no build step. Serve the `public` folder:

```
npx serve public
```

**With a shared key, so visitors need none.** `api/gemini.js` (Vercel) and `netlify/functions/gemini.js` (Netlify) forward requests to Gemini and keep the key on the server. Deploy this repo to either, set `GEMINI_API_KEY` in the environment, add the site that hosts the app to `ALLOWED_ORIGINS`, and set `PROXY_URL` in `public/app.js`. The live site uses the Vercel one.

## Licence

MIT. See [LICENSE](LICENSE).
