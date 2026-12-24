# Valuater

<a href="https://heysuryansh.github.io/valuater/"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/banner-dark.png"><img src="docs/banner.png" alt="Valuater: point, capture, know its value"></picture></a>

**[Try it now →](https://heysuryansh.github.io/valuater/)** Opens in your browser, on a phone or a computer. Nothing to install and no account.

Point your camera at a collectible, an artwork or any product. Valuater names it, estimates what it is worth today, and shows the price range, the trend and similar items. It is a camera-first scanner in the spirit of Google Lens, built for people who collect.

## What works today

| | What you can do | Needs |
|---|---|---|
| **Sample result** | Open a complete saved result: identity, value, range, trend, similar items | Nothing |
| **Scan** | Use the camera or upload a photo, then identify it | Nothing |
| **Barcode check** | A barcode in the photo is read on your device and checked against open product databases | Nothing extra |
| **AI chat** | Describe an item or attach a photo and ask about it | Nothing |
| **My Assets** | Save scans, group them into collections, set your own valuation, see the total | Nothing |
| **Currency and language** | Rupees or dollars, English or Hindi | Nothing |

The sample is a real saved result, not mock data: a photo of *The Starry Night* (public domain) scanned on 17 Dec 2026 with the note "museum-shop poster print, 60 x 90 cm, unframed".

## Scan your own items

Open **Scan**, point and capture. The result opens by itself, and **Retake** cancels a scan in progress. There is no key to set up: the site uses a small hosted function that holds one.

That shared key has a daily free quota. If scans stop working late in the day, add your own free key from [aistudio.google.com](https://aistudio.google.com/app/apikey) under **Settings**, **Your own Gemini key**.

## Design decisions

- **Camera first.** Scan is the one yellow action on Home and the centre tab. The camera opens on entry once you have allowed it, and a capture goes straight to the answer.
- **Value first.** A result opens on the value and its range, next to the photo. Save and Scan another stay pinned at the bottom.
- **Undo, not confirm.** Deleting a scan takes one tap and can be undone for six seconds.
- **A result before a sign-up.** The sample scan shows the whole report with no key and no account, so you know what you get before you set anything up.
- **Say that it is an estimate.** Values come from an AI model, not from sales records. The app labels them as estimates and lets you replace any value with your own.
- **Verify what can be verified.** A barcode is read on the device and matched against open product databases, and the match is shown as verified. Everything else is marked as the model's best reading, with a confidence figure.
- **Fast answer first, detail after.** Identity and value arrive first. The price trend and similar items load after the result is already on screen.
- **Your collection stays with you.** Scans and collections live in your browser. There is no account, and the only server is a function that passes a scan to Gemini without storing it.

## What leaves your browser

- **The photo you scan and your questions** go to Google's Gemini API, through a function on Vercel that adds the key and stores nothing.
- **A barcode number**, when one is found, goes to open product databases.
- **Names of similar items** go to Wikipedia, Wikimedia Commons and Openverse to fetch a photo. An item with no photo is left out.
- **Trading card names** go to TCGdex, Scryfall and YGOPRODeck for market prices, and **artist names** go to Wikidata for the artist's public record. Each result lists the sources it checked under Market evidence. Price records you import (CSV) stay in this browser.
- **Nothing else.** History, collections, settings and the key are stored only in your browser. The exchange rate and the Inter Tight font are fetched without any of your data.

## Known limits

- Values are AI estimates, not appraisals. Do not buy, sell or insure on them alone.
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
