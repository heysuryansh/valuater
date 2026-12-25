# Valuater

<a href="https://valuater.vercel.app/"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/banner-dark.png"><img src="docs/banner.png" alt="Valuater: scan an item and see what it is worth"></picture></a>

**[Try it now →](https://valuater.vercel.app/)** Opens in your browser, on a phone or a computer. Nothing to install. Browse freely, and sign in with Google to scan.

The same app is also at [heysuryansh.github.io/valuater](https://heysuryansh.github.io/valuater/). Scans are stored per address, so history saved on one does not appear on the other.

Point your camera at a collectible, an artwork or any product. Valuater names it, estimates what it is worth today, and shows the price range, the trend, similar items and the sources behind the figure. It is a camera-first scanner in the spirit of Google Lens, built for people who collect, and for galleries that price work.

## What works today

| | What you can do | Needs |
|---|---|---|
| **Sample results** | Open real saved scans of an art print, a watch, a coin and an old trading card: identity, value, range, trend, similar items. They open from the sign-in screen too | Nothing |
| **Scan** | Use the camera or upload a photo, then identify it | Google sign-in |
| **Market evidence** | Under the value, see what backs it: what the artist's works sold for at auction, sales reported in the press, live prices for five card games, and your own price records. Every price names its source and links to it | Nothing |
| **Explore** | Browse 18 kinds of collectibles on Home: five card games with live market prices, the highest auction prices for paintings, prints, photographs, sculpture, watches, handbags, jewellery and whisky, and AI estimates for sneakers, coins, comics, LEGO and vinyl. Every item shows a price and links to its source. Each kind offers a next step: scan one like it, or ask about it | Nothing |
| **Price records** | Import a price list or past sales as CSV. Matching rows appear first on a result and can set its value | A CSV file |
| **Barcode check** | A barcode in the photo is read on your device and checked against open product databases | Nothing extra |
| **AI chat** | Describe an item or attach a photo and ask about it | Google sign-in |
| **My Assets** | Save scans, group them into collections, set your own valuation, see the total | Nothing |
| **Insurance record** | Add what you paid, the date and a photo of the receipt to a saved item. Then make a page to print or save as a PDF: photo, value, the prices behind it, your name and address. One item, or a whole collection with its total | A saved item |
| **Share a result** | Copy a link that opens the result for anyone. The details travel inside the link; the photo and your private notes stay out | A scan |
| **Install** | Add it to the home screen on Android or iPhone and it opens like an app | Nothing |
| **Currency and language** | Rupees or dollars, English or Hindi | Nothing |

The samples are real saved results, not mock data. The art print is *The Starry Night* (public domain), scanned on 17 Dec 2026 with the note "museum-shop poster print, 60 x 90 cm, unframed". The other three were scanned on 25 Dec 2026. The AI twice named the wrong version of the baseball card, so it was corrected once with the note "portrait card, he is not wearing a cap", the way an owner would. Their photos are public domain and credited in [public/data/README.md](public/data/README.md#sample-photos).

## Scan your own items

Open **Scan**, point and capture. The result opens by itself, and **Retake** cancels a scan in progress. Sign in with Google first. There is no key to set up: the site uses a small hosted function that holds one.

That shared key has a daily free quota. If scans stop working late in the day, add your own free key from [aistudio.google.com](https://aistudio.google.com/app/apikey) under **Settings**, **Your own Gemini key**.

## For art collectors and galleries

- **At the gallery desk.** Export your inventory or past sales from your gallery software as CSV and import it under **Settings**, **Import price records**. A scan of a work by an artist in that list shows your own figures first. The import reads a sold price before an asking price, never a purchase cost, and converts currencies.
- **At a fair or a studio.** A scan names the artist only when the work is signed, labelled or named in your note. The result then shows what that artist's works of the same kind sold for, with a link to each lot, and moves the estimate toward those prices.
- **Original, edition or reproduction?** A photo rarely settles it, so without clear evidence the scan assumes a reproduction, and shows that under the value. Tap **Original**, **Edition** or **Reproduction** and the work is valued again as that, with an undo. Prices of originals never move the estimate of a reproduction.
- **For insurance.** Save the result, set your own valuation, add what you paid and the receipt, then tap **Make insurance record**. It is a record of what you own, not a formal appraisal.
- **What it cannot do yet.** The sold lots are from May to November 2026, mostly European and American sales. Indian auction houses do not publish their results as open data, so for many Indian artists you see reported sales, not a full list.

## Where the prices come from

| Source | What it adds | Terms |
|---|---|---|
| [PandorLabs](https://huggingface.co/datasets/pandorlabs/art-auction-results) | 24,429 lots by 8,337 makers, sold from May to November 2026 at Christie's, Sotheby's, Phillips, Bonhams and others: art, watches, bags, bottles | CC BY-NC-ND 4.0, non-commercial |
| Newspapers, art magazines and auction houses | 68 reported sales by 55 artists, mostly Indian, each linked to the page it was read on | Facts, with links |
| Wikipedia | Sentences about sales in the artist's own article | CC BY-SA 4.0 |
| TCGdex, Scryfall, YGOPRODeck, Lorcast, OPTCG API | Market prices of Pokémon, Magic, Yu-Gi-Oh!, Lorcana and One Piece cards | Free public APIs |
| Google Gemini | Explore only: estimates for sneakers, coins, comics, LEGO and vinyl, made once in December 2026 and marked "AI estimate". Each links to sold listings on eBay so you can check it | Estimates, not sales |
| Wikimedia Commons | Explore only: free pictures of the work, the model, the maker or the same brand, each labelled | Public domain, CC0, CC BY, CC BY-SA, credited in the data README |
| [Timepiece Hunter](https://timepiecehunter.com) | Median asking price of 159 Rolex references | CC BY 4.0 |
| Your CSV | Your price list or past sales | Stays in your browser |

Details, and how to add a reported sale, are in [public/data/README.md](public/data/README.md).

**How they change the estimate**

- **Art:** three parts the median sold price of the artist's works of the same kind, one part the AI's reading of your photo. When the same work has sold, its own price takes the place of the median. The scan knows its other names, so "The Great Wave" finds "La Grande Vague".
- **Famous and major works:** when the AI puts a work at $25,000 or more and at least 5 times the artist's usual price, the weights swap, the range gets wider and the result says why.
- **Watches, bags and bottles:** half and half.
- **A card that matches exactly one printing:** its market price.
- **No match:** the AI's guess alone, and the result says so.

Reported sales and asking prices never change the estimate. The press writes about the highest prices, not the usual ones.

## How good is the estimate

The sale price of each lot was hidden, the estimate made, and the two compared. These lots played no part in setting the rules above.

| | AI alone | Valuater |
|---|---|---|
| **228 ordinary works of art** | | |
| Typical error | 2.6 times too high or too low | 1.9 times |
| Real price inside the range shown | 21% | 55% |
| **60 watches, bags, bottles and the like** | | |
| Typical error | 1.8 times | 1.6 times |
| Real price inside the range shown | 33% | 48% |
| **60 works that sold for 8 times the artist's usual price or more** | | |
| Typical error | 4.2 times | 7.1 times |
| Real price inside the range shown | 3% | 23% |

- For most works it is a much better guide than the AI alone. The real price still falls outside the range almost half the time.
- For an artist's very best works it is usually far too low. When the result says that the AI sees a major work, look up sales of that very work before you rely on it.
- The AI was given the artist, title, medium and size as text, not a photo, and the lots come from the same sales season as the prices they are compared with. Expect less from a poor photo or an older sale.

## Design decisions

- **Camera first.** Scan is the one yellow action on Home and the centre tab. The camera opens on entry once you have allowed it, and a capture goes straight to the answer.
- **Value first.** A result opens on the value and its range, next to the photo. Save and Scan another stay pinned at the bottom.
- **Undo, not confirm.** Deleting a scan takes one tap and can be undone for six seconds.
- **A result before a sign-in.** Skip the sign-in and you can still browse everything. The sample scan shows the whole report, so you know what you get before you sign in. AI scan and chat need Google Sign-In.
- **Say that it is an estimate, and show the evidence.** Where a public source or your own records hold a price, the result lists it with the source's name, says how it moved the estimate and what the AI said on its own. It says plainly when nothing matched.
- **Never change a saved value on its own.** A scan you saved earlier keeps its estimate. When new prices match it, a button offers to update it.
- **Verify what can be verified.** A barcode is read on the device and matched against open product databases, and the match is shown as verified. Everything else is marked as the model's best reading, with a confidence figure.
- **Fast answer first, detail after.** Identity and value arrive first. The price trend and similar items load after the result is already on screen.
- **Your collection stays with you.** Scans and collections live in your browser, signed in or not. No server keeps an account of you, and the only server is a function that checks your sign-in and passes a scan to Gemini, storing neither.

## What leaves your browser

The app carries the same list on its own [privacy page](https://valuater.vercel.app/privacy.html), linked from Scan and Settings.

- **The photo you scan and your questions** go to Google's Gemini API, through a function on Vercel that adds the key and stores nothing.
- **A barcode number**, when one is found, goes to open product databases.
- **Names of similar items** go to Wikipedia, Wikimedia Commons and Openverse to fetch a photo. An item with no photo is left out.
- **Trading card names** go to TCGdex, Scryfall, YGOPRODeck, Lorcast or OPTCG API for market prices, and **artist names** go to Wikipedia for reported sales. Sold lots, press reports and Rolex prices are files on Valuater's own address, so that lookup tells no one else. Price records you import (CSV) stay in this browser.
- **Nothing else.** History, collections, settings and the key are stored only in your browser. The exchange rate, the Inter Tight font and what Explore shows on Home (card prices and pictures) are fetched without any of your data.

## Known limits

- Values are AI estimates, not appraisals. Do not buy, sell or insure on them alone.
- The sold prices are for other works by the same artist, not for the one in your photo. Size, date, condition and provenance can move a price far outside the range.
- Card prices cover Pokémon, Magic, Yu-Gi-Oh!, Lorcana and One Piece, for ungraded cards.
- In Explore, sneakers, coins, comics, LEGO and vinyl show AI estimates, not sale prices. Coins and vinyl can move to real prices from Numista and Discogs once free keys for them are added.
- In Explore, no picture for auction and estimate items shows the exact item priced. The label says what it does show: Illustration (the same work or model), Artist, Creator, Same artist or Same brand. Most modern artworks are in copyright, so their cards show the artist. Yu-Gi-Oh! cards show a name card with no picture.
- Scans share one free Gemini quota. When it runs out for the day, scans fail until it resets or you add your own key.
- Checked in Chrome. Safari and Firefox are not yet tested.
- The camera needs a secure (https) page and your permission. Uploading a photo always works.

## Run it yourself

There is no build step. Serve the `public` folder:

```
npx serve public
```

**With a shared key, so visitors need none.** `api/gemini.js` (Vercel) and `netlify/functions/gemini.js` (Netlify) forward requests to Gemini and keep the key on the server. They answer only people who signed in with Google: the app sends Google's token once, `lib/session.mjs` checks Google's signature, and the visitor gets a pass for 30 days. The live site uses the Vercel one. To run your own:

1. Deploy this repo and set `GEMINI_API_KEY` in the environment. Changing it later signs everyone out.
2. Create a Google OAuth client (web application) with your address as an authorised JavaScript origin. Put its ID in `GOOGLE_CLIENT_ID`, both in the environment and in `public/app.js`.
3. In `public/app.js`, set `PROXY_URL` and add your address to `GATED`, so visitors are asked to sign in.
4. If the app is hosted on another address than the function, add that address to `ALLOWED_ORIGINS` in the environment.

## Licence

Code: MIT. See [LICENSE](LICENSE).

The files in `public/data` keep the terms of their sources, listed in [public/data/README.md](public/data/README.md). The sold lots are for non-commercial use: remove `public/data/lots` if you charge for the app or run ads on it. It works without them.
