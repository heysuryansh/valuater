# Valuater

<a href="https://heysuryansh.github.io/valuater/"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/banner-dark.png"><img src="docs/banner.png" alt="Valuater: point, capture, know its value"></picture></a>

**[Try it now →](https://heysuryansh.github.io/valuater/)** Opens in your browser, on a phone or a computer. Nothing to install and no account.

Point your camera at a collectible, an artwork or any product. Valuater names it, estimates what it is worth today, and shows the price range, the trend and similar items. It is a camera-first scanner in the spirit of Google Lens, built for people who collect.

## What works today

| | What you can do | Needs |
|---|---|---|
| **Sample scan** | Open a complete saved result: identity, value, range, trend, similar items | Nothing |
| **Scan** | Use the camera or upload a photo, then identify it | A free Gemini key |
| **Barcode check** | A barcode in the photo is read on your device and checked against open product databases | Nothing extra |
| **AI chat** | Describe an item or attach a photo and ask about it | A free Gemini key |
| **My Assets** | Save scans, group them into portfolios, set your own valuation, see the total | Nothing |
| **Currency and language** | Rupees or dollars, English or Hindi | Nothing |

The sample is a real saved result, not mock data: a photo of *The Starry Night* (public domain) scanned on 17 Dec 2026 with the note "museum-shop poster print, 60 x 90 cm, unframed".

## Scan your own items

1. Get a free key at [aistudio.google.com](https://aistudio.google.com/app/apikey). It takes about a minute.
2. In Valuater, open **Settings**, paste it under **Recognition engine** and save.
3. Open **Scan**, point, capture, and press **Identify product**.

## Design decisions

- **Camera first.** The scan screen is one viewfinder and one button. Everything else waits until there is a result.
- **A result before a sign-up.** The sample scan shows the whole report with no key and no account, so you know what you get before you set anything up.
- **Say that it is an estimate.** Values come from an AI model, not from sales records. The app labels them as estimates and lets you replace any value with your own.
- **Verify what can be verified.** A barcode is read on the device and matched against open product databases, and the match is shown as verified. Everything else is marked as the model's best reading, with a confidence figure.
- **Fast answer first, detail after.** Identity and value arrive first. The price trend and similar items load after the result is already on screen.
- **Your collection stays with you.** Scans, portfolios and your key live in your browser. There is no server and no account behind this site.

## What leaves your browser

- **The photo you scan and your questions** go to Google's Gemini API, using your own key.
- **A barcode number**, when one is found, goes to open product databases.
- **Names of similar items** go to Wikipedia to fetch a picture.
- **Nothing else.** History, portfolios, settings and the key are stored only in your browser. The exchange rate and the Inter Tight font are fetched without any of your data.

## Known limits

- Values are AI estimates, not appraisals. Do not buy, sell or insure on them alone.
- A scan needs your own Gemini key on this site. The sample scan works without one.
- Checked in Chrome. Safari and Firefox are not yet tested.
- The camera needs a secure (https) page and your permission. Uploading a photo always works.

## Run it yourself

There is no build step. Serve the `public` folder:

```
npx serve public
```

**With a shared key, so visitors need none.** `netlify/functions/gemini.js` forwards requests to Gemini and keeps the key on the server. Deploy this repo to Netlify, set `GEMINI_API_KEY` in the site's environment, and the app uses the function on that site. To let another site use it, such as a GitHub Pages copy, add that site to `ALLOWED_ORIGINS` and set `PROXY_URL` in `public/app.js`.

## Licence

MIT. See [LICENSE](LICENSE).
