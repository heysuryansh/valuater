# Data in this folder

The MIT licence of this repo covers the code. These files keep the terms of their sources.

## `lots/`: sold lots, by maker

- **Source:** [Art and Collectibles Auction Results, May to November 2026](https://huggingface.co/datasets/pandorlabs/art-auction-results), by **PandorLabs ([pandorlabs.com](https://www.pandorlabs.com))**.
- **Licence:** [CC BY-NC-ND 4.0](https://creativecommons.org/licenses/by-nc-nd/4.0/). Credit PandorLabs, no commercial use, no changed versions. The dataset was published under CC BY 4.0 on 11 November 2026 and moved to this licence on 14 December 2026. This repo follows the newer, stricter one.
- **What is here:** an excerpt, 24,429 of the 68,467 lots, those with a clearly named maker. Rows and columns are left out and long texts end in "…". Every other value is as published. The name lists (`n`, `k`) are an index to the rows, added for this app.
- **Rebuild:** `python3 scripts/build-lots.py auction_results_2026h1.parquet public/data/lots`
- **Remove it** if you charge for the app or run ads on it, or ask PandorLabs for a licence. The app works without this folder: it falls back to the other sources and says that no sold price matched.

### `lots/top.json`: the highest prices, for Explore

- **What is here:** the 12 highest-priced lots of each of eight kinds (paintings, prints, photographs, sculpture, watches, handbags, jewellery, whisky), taken from the same PandorLabs file, with at most one lot per artist and three per brand. 96 rows. Every value is as published. The app shows the price in your currency and writes all-capital titles in ordinary case; the file keeps the published text.
- **Same licence as the rest of `lots/`.** It sits in this folder so that removing `lots/` removes it too. Explore then shows the other ten categories.
- **Rebuild:** `node scripts/build-explore.mjs`

## `reported.json`: sales reported in the press

68 sales by 55 artists, mostly Indian. Each line is a fact read on the page it links to, last checked on 25 December 2026.

To add one, open the page, read the price there, then add a line:

```
["Artist", ["other spelling"], "Work, year", "painting", "₹2.16 crore", "2026-12", "Auction house", "Publisher", "https://…"]
```

Give the price as the page gives it. Leave a field empty when the page does not say.

## `rolex.json`: median asking prices of 159 Rolex references

- **Source:** Used Rolex Asking Prices by Country, by [Timepiece Hunter](https://timepiecehunter.com), 13 December 2026.
- **Licence:** [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Listings are added up over the countries. The median is the published worldwide one.

## `explore.json`: AI estimates and pictures for Explore

**Estimates** (`estimates`): 40 items in five kinds: sneakers, coins, comics, LEGO, vinyl.

- **Source:** Google Gemini, asked once in December 2026 for well-known items of each kind with a typical price for a stated condition. They are estimates, not sale prices, and the app marks each one "AI estimate".
- **Checked by hand:** items whose identity or price could not be trusted were left out, and one wrong detail was removed. The prices were not checked against sales. Each item links to sold listings on eBay so that a reader can.
- **Not updated on its own.** `when` holds the month they were made. To refresh, ask again and replace the rows.
- **Later:** coins can take real prices from Numista and vinyl from Discogs. Both need a free key.

### Pictures

`pictures` and `lot_pictures`: 21 pictures from Wikimedia Commons, loaded from Wikimedia when a category is opened. Each shows the model or the work in general, not the item that was sold, and the app marks it "Illustration". `lot_pictures` maps a word in a lot title to a picture.

| Picture of | Author | Licence | Source |
|---|---|---|---|
| Adam and Eve (Dürer) | Albrecht Dürer | Public domain | [file page](https://commons.wikimedia.org/wiki/File:Albrecht_D%C3%BCrer,_Adam_and_Eve,_1504,_Engraving.jpg) |
| Adidas Yeezy | Isaiah979 | CC BY-SA 4.0 | [file page](https://commons.wikimedia.org/wiki/File:Adidas_Yeezy_Boost_%22Oxford_Tan%22.jpg) |
| Anna (coin) | AKS.9955 | CC BY-SA 4.0 | [file page](https://commons.wikimedia.org/wiki/File:1_Indian_Anna.jpg) |
| Audemars Piguet Royal Oak | EMore98 | CC BY-SA 4.0 | [file page](https://commons.wikimedia.org/wiki/File:Audemars_Piguet_Royal_Oak_Tradition_d%27Excellence_4,_ref._25969,_risalente_al_2004.jpg) |
| Birkin bag | Yvette Religioso-Ilagan from Philippines | CC BY 2.0 | [file page](https://commons.wikimedia.org/wiki/File:Pink_Birkin_bag.jpg) |
| Flowing Hair dollar | United States Mint, Smithsonian Institution | Public domain | [file page](https://commons.wikimedia.org/wiki/File:Flowing_hair_dollar.jpeg) |
| Indian 1-rupee coin | FlagKBwiki | CC0 | [file page](https://commons.wikimedia.org/wiki/File:Indian_1_rupee_coin_(observe).png) |
| Lincoln cent | United States Mint | Public domain | [file page](https://commons.wikimedia.org/wiki/File:US_One_Cent_Obv.png) |
| Morgan dollar | Brandon Grossardt for the coin image. George T. Morgan for the coin design. | Public domain | [file page](https://commons.wikimedia.org/wiki/File:1879S_Morgan_Dollar_NGC_MS67plus_Obverse.png) |
| Nike Air Force 1 | HI 622 | CC BY-SA 4.0 | [file page](https://commons.wikimedia.org/wiki/File:Nike_air_Force_1_white_on_white.jpg) |
| Nike Air Yeezy | Ian M. Hundiak | CC BY-SA 3.0 | [file page](https://commons.wikimedia.org/wiki/File:Yeezy_Samples.jpg) |
| Nike Dunk | LeDroider | CC0 | [file page](https://commons.wikimedia.org/wiki/File:Panda_Nike_Dunk.jpg) |
| Nike Mag | Phillip Pessar | CC BY 2.0 | [file page](https://commons.wikimedia.org/wiki/File:Nike_mag_flight_club.jpg) |
| Patek Philippe Nautilus | Patek Philippe SA | CC BY-SA 4.0 | [file page](https://commons.wikimedia.org/wiki/File:Patek-Philippe-Nautilus-5711-1A-010-1.jpg) |
| Peace dollar | US Mint (coin), National Numismatic Collection (photograph by Jaclyn Nash) | Public domain | [file page](https://commons.wikimedia.org/wiki/File:NNC-US-1921-1$-Peace_dollar.jpg) |
| Puma Suede | LeDroider | CC0 | [file page](https://commons.wikimedia.org/wiki/File:Puma_Suede.jpg) |
| Rolex Sea-Dweller | John Torcasio | CC BY-SA 3.0 | [file page](https://commons.wikimedia.org/wiki/File:Rolex_Sea_Dweller_16600.jpg) |
| Rolex Submariner | FrankWilliams | Public domain | [file page](https://commons.wikimedia.org/wiki/File:Rolex-Submariner.jpg) |
| Saint-Gaudens double eagle | US Mint (coin), National Numismatic Collection (photograph by Jaclyn Nash) | Public domain | [file page](https://commons.wikimedia.org/wiki/File:NNC-US-1907-G$20-Saint_Gaudens_(Arabic).jpg) |
| The Great Wave off Kanagawa | Katsushika Hokusai | Public domain | [file page](https://commons.wikimedia.org/wiki/File:Tsunami_by_hokusai_19th_century.jpg) |
| The Three Trees | Rembrandt | Public domain | [file page](https://commons.wikimedia.org/wiki/File:The_Three_Trees_by_Rembrandt_Rijksmuseum_Amsterdam_RP-P-OB-444.jpg) |

Cards for Yu-Gi-Oh! show no picture: YGOPRODeck asks that its images are not linked to from other sites.

## Sample photos

The photos in `public/samples`, shown with the saved sample results. Resized; nothing else was changed.

| Sample | Photo | Author | Licence |
|---|---|---|---|
| Art print | *The Starry Night*, 1889 | Vincent van Gogh | Public domain |
| Watch | [Rolex Submariner](https://commons.wikimedia.org/wiki/File:Rolex-Submariner.jpg) | FrankWilliams | Public domain |
| Coin | [1879-S Morgan dollar](https://commons.wikimedia.org/wiki/File:1879S_Morgan_Dollar_NGC_MS67plus_Obverse.png) | Brandon Grossardt (photo), George T. Morgan (coin) | Public domain |
| Trading card | [Christy Mathewson, T206, about 1910](https://commons.wikimedia.org/wiki/File:Christy_Mathewson,_New_York_Giants,_ca._1910.jpg) | American Tobacco Company, Library of Congress | Public domain in the United States |
